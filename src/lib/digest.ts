import {
  ConnectionGraph,
  DeterministicDigest,
  SearchLens,
  SearchRecord,
  SourceStatus,
  SourceTier,
  WorkspaceModeId,
} from '@/types/search';
import { TIER_META } from '@/lib/sourcesMeta';
import { detectOsintTarget } from '@/lib/osintDetect';

const TIER_ORDER: SourceTier[] = [
  'primary',
  'archive',
  'scholarship',
  'community',
  'open_web',
];

function extractYears(records: SearchRecord[]): number[] {
  const years: number[] = [];
  const yearRe = /\b(1[4-9]\d{2}|20[0-3]\d)\b/;
  for (const r of records) {
    if (!r.date) continue;
    const match = r.date.match(yearRe);
    if (match) {
      const yr = Number(match[1]);
      if (yr >= 1400 && yr <= 2030) {
        years.push(yr);
      }
    }
  }
  return years;
}

export function buildDeterministicDigest(options: {
  prompt: string;
  lens: SearchLens;
  mode: WorkspaceModeId;
  records: SearchRecord[];
  graph: ConnectionGraph;
  sourceStatuses: SourceStatus[];
}): DeterministicDigest {
  const { prompt, lens, mode, records, graph, sourceStatuses } = options;
  const sourcesRun = new Set(
    sourceStatuses
      .filter((status) => status.status !== 'skipped')
      .map((status) => status.sourceId),
  ).size;

  const tierMap = new Map<
    SourceTier,
    { count: number; sources: Set<string> }
  >();
  for (const t of TIER_ORDER) {
    tierMap.set(t, { count: 0, sources: new Set<string>() });
  }

  const distinctSources = new Set<string>();
  for (const rec of records) {
    distinctSources.add(rec.sourceId);
    const bucket = tierMap.get(rec.tier);
    if (bucket) {
      bucket.count += 1;
      bucket.sources.add(rec.sourceName);
    }
  }

  const tierBreakdown = TIER_ORDER.map((tier) => {
    const entry = tierMap.get(tier)!;
    return {
      tier,
      label: TIER_META[tier].label,
      count: entry.count,
      sources: Array.from(entry.sources),
    };
  }).filter((t) => t.count > 0);

  const years = extractYears(records);
  const dateSpan =
    years.length > 0
      ? {
          earliest: String(Math.min(...years)),
          latest: String(Math.max(...years)),
          datedCount: years.length,
        }
      : undefined;

  const sortedBridges = [...graph.entities].sort((a, b) => {
    const aMulti = a.sourceCount >= 2 ? 1 : 0;
    const bMulti = b.sourceCount >= 2 ? 1 : 0;
    if (bMulti !== aMulti) return bMulti - aMulti;
    const aDate = a.kind === 'date' ? 1 : 0;
    const bDate = b.kind === 'date' ? 1 : 0;
    if (aDate !== bDate) return aDate - bDate;
    return b.score - a.score;
  });

  const topBridges = sortedBridges.slice(0, 6).map((e) => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    sourceCount: e.sourceCount,
    recordCount: e.recordIds.length,
    recordIds: e.recordIds,
  }));

  const primaryCount = tierMap.get('primary')?.count ?? 0;
  const archiveCount = tierMap.get('archive')?.count ?? 0;
  const multiSourceBridges = graph.entities.filter(
    (e) => e.sourceCount >= 2 && e.kind !== 'date',
  ).length;

  const corroborationScore: DeterministicDigest['corroborationScore'] =
    distinctSources.size >= 5 && (primaryCount >= 2 || multiSourceBridges >= 2)
      ? 'high'
      : distinctSources.size >= 2 && records.length >= 4
        ? 'moderate'
        : 'sparse';

  const headline =
    records.length === 0
      ? `No matching archive records found for "${prompt}".`
      : `${records.length} leads across ${distinctSources.size} independent source${distinctSources.size === 1 ? '' : 's'}${
          primaryCount > 0 ? ` · ${primaryCount} primary` : ''
        }`;

  const summaryParts: string[] = [];
  if (records.length === 0) {
    summaryParts.push(
      `No indexed records matched "${prompt}" in this mode. Try broader keywords, another mode, or the Deep Vault launchers.`,
    );
  } else {
    const dominantTier = [...tierBreakdown].sort((a, b) => b.count - a.count)[0];
    summaryParts.push(
      `Federated sweep surfaced ${records.length} deduplicated leads spanning ${distinctSources.size} sources, led by ${dominantTier ? `${dominantTier.label} (${dominantTier.count})` : 'open records'}${
        primaryCount > 0 && dominantTier?.tier !== 'primary'
          ? ` alongside ${primaryCount} primary/registry hits`
          : ''
      }.`,
    );

    if (dateSpan) {
      summaryParts.push(
        dateSpan.earliest === dateSpan.latest
          ? `Dated records cluster around ${dateSpan.earliest} (${dateSpan.datedCount} timestamped entries).`
          : `Timestamped evidence spans ${dateSpan.earliest}–${dateSpan.latest} across ${dateSpan.datedCount} dated records.`,
      );
    }

    if (topBridges.length > 0) {
      const bridgePreview = topBridges
        .slice(0, 3)
        .map((b) => `${b.name} (${b.sourceCount} src)`)
        .join(', ');
      summaryParts.push(
        `Strongest deterministic cross-source bridges: ${bridgePreview}.`,
      );
    } else if (archiveCount > 0) {
      summaryParts.push(
        `${archiveCount} archival anchor records provide reference context without overlapping multi-source entity hubs yet.`,
      );
    }
  }

  const modeInsights: DeterministicDigest['modeInsights'] = [];
  if (mode === 'osint') {
    const osintTarget = detectOsintTarget(prompt, { lens });
    const infraCount = records.filter(
      (r) => r.sourceId === 'domain_osint' || r.sourceId === 'public_handles',
    ).length;
    const registryCount = records.filter(
      (r) => r.sourceId === 'gleif' || r.sourceId === 'littlesis',
    ).length;
    modeInsights.push(
      {
        label: 'Detected Target',
        value: osintTarget
          ? `${osintTarget.kind.toUpperCase()} · ${osintTarget.value}`
          : 'Keyword / Entity',
        tone: osintTarget ? 'primary' : 'neutral',
      },
      {
        label: 'Infra & Handles',
        value: `${infraCount} hit${infraCount === 1 ? '' : 's'}`,
        tone: infraCount > 0 ? 'primary' : 'neutral',
      },
      {
        label: 'Corporate / Power Map',
        value: `${registryCount} filing${registryCount === 1 ? '' : 's'}`,
        tone: registryCount > 0 ? 'amber' : 'neutral',
      },
    );
  } else if (mode === 'foia') {
    const foiaCount = records.filter(
      (r) =>
        r.sourceId === 'documentcloud' ||
        r.sourceId === 'federal_register' ||
        r.sourceId === 'propublica' ||
        r.sourceId === 'sec_edgar' ||
        r.sourceId === 'courtlistener',
    ).length;
    const orgBridges = graph.entities.filter(
      (e) => e.kind === 'person_or_org' && e.sourceCount >= 2,
    ).length;
    modeInsights.push(
      {
        label: 'Primary Filings',
        value: `${foiaCount} doc${foiaCount === 1 ? '' : 's'}`,
        tone: foiaCount > 0 ? 'primary' : 'neutral',
      },
      {
        label: 'Linked Orgs / People',
        value: `${orgBridges} bridge${orgBridges === 1 ? '' : 's'}`,
        tone: orgBridges > 0 ? 'amber' : 'neutral',
      },
      {
        label: 'Archive Window',
        value: dateSpan ? `${dateSpan.earliest}–${dateSpan.latest}` : 'Undated',
        tone: 'neutral',
      },
    );
  } else if (mode === 'forensics') {
    const snapshotCount = records.filter(
      (r) =>
        r.sourceId === 'wayback' ||
        r.sourceId === 'wiby' ||
        r.sourceId === 'internet_archive',
    ).length;
    const pressCount = records.filter((r) => r.sourceId === 'gdelt').length;
    modeInsights.push(
      {
        label: 'Snapshots & Indie Web',
        value: `${snapshotCount} capture${snapshotCount === 1 ? '' : 's'}`,
        tone: snapshotCount > 0 ? 'violet' : 'neutral',
      },
      {
        label: 'Global Press (GDELT)',
        value: `${pressCount} hit${pressCount === 1 ? '' : 's'}`,
        tone: pressCount > 0 ? 'amber' : 'neutral',
      },
      {
        label: 'Earliest Anchor',
        value: dateSpan ? dateSpan.earliest : 'N/A',
        tone: 'neutral',
      },
    );
  } else {
    modeInsights.push(
      {
        label: 'Sources Active',
        value: `${distinctSources.size} / ${Math.max(sourcesRun, distinctSources.size)}`,
        tone: 'primary',
      },
      {
        label: 'Cross-Source Bridges',
        value: `${multiSourceBridges}`,
        tone: multiSourceBridges > 0 ? 'amber' : 'neutral',
      },
      {
        label: 'Corroboration',
        value:
          corroborationScore === 'high'
            ? 'Strong'
            : corroborationScore === 'moderate'
              ? 'Moderate'
              : 'Early Lead',
        tone: corroborationScore === 'high' ? 'primary' : 'neutral',
      },
    );
  }

  return {
    headline,
    summary: summaryParts.join(' '),
    corroborationScore,
    mode,
    tierBreakdown,
    dateSpan,
    topBridges,
    modeInsights,
  };
}
