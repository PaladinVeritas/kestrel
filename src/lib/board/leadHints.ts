import type { ConnectionReason, SearchRecord, TrailStep } from '@/types/search';
import { normalizeEntityKey, recordIdentifiers } from '@/lib/connections';
import { normalizeUrlForDedup } from '@/lib/recordMerge';
import { describeConnection } from './linkReason';

export interface LeadHint {
  stepId: string;
  /** 0-based hop the other lead belongs to. */
  hopIndex: number;
  record: SearchRecord;
  /** Why they might be related, in plain words. */
  why: string;
  strength: number;
}

function describe(reasons: ConnectionReason[]): string {
  return reasons.slice(0, 3).map(describeConnection).join(' · ');
}

// An identifier on more records than this in one hop is boilerplate, not a link
// (matches buildConnectionGraph).
const MAX_IDENTIFIER_FANOUT = 12;
// A hub name shared with many records in another hop would crowd out every slot.
const ENTITY_TARGETS_PER_HOP = 2;

const valueOf = (key: string) => key.slice(key.indexOf(':') + 1);

/** Identifier key -> record ids in one hop, minus prompt values and boilerplate. */
function hopIdentifierIndex(step: TrailStep): Map<string, string[]> {
  const prompt = normalizeEntityKey(step.response.queryPlan.originalPrompt || step.prompt);
  const index = new Map<string, string[]>();
  for (const r of step.response.records) {
    for (const key of recordIdentifiers(r).keys()) {
      if (prompt.includes(valueOf(key))) continue;
      index.set(key, [...(index.get(key) ?? []), r.id]);
    }
  }
  for (const [key, ids] of index) if (ids.length > MAX_IDENTIFIER_FANOUT) index.delete(key);
  return index;
}

/**
 * Leads that might belong with this one: the same document found by other
 * hops, records the hop's graph ties to it (shared names, identifiers,
 * citations), and records in other hops sharing a structured identifier or a
 * corroborated name. These are suggestions only; the board draws a line once
 * the user accepts one.
 */
export function leadHints(
  trail: TrailStep[],
  stepId: string,
  recordId: string,
  limit = 6,
): LeadHint[] {
  const hopIndex = trail.findIndex((s) => s.id === stepId);
  const step = trail[hopIndex];
  const self = step?.response.records.find((r) => r.id === recordId);
  if (!step || !self) return [];

  const hints = new Map<string, LeadHint>();
  const offer = (hint: LeadHint) => {
    if (hint.stepId === stepId && hint.record.id === recordId) return;
    const key = `${hint.stepId}:${hint.record.id}`;
    const prev = hints.get(key);
    if (!prev) hints.set(key, hint);
    else if (hint.strength > prev.strength) hints.set(key, hint);
  };

  // 1. Same document in another hop.
  const urlKey = normalizeUrlForDedup(self.url);
  if (urlKey) {
    trail.forEach((s, i) => {
      if (s.id === stepId) return;
      const same = s.response.records.find((r) => normalizeUrlForDedup(r.url) === urlKey);
      if (same) {
        offer({
          stepId: s.id,
          hopIndex: i,
          record: same,
          why: `same document, also found in hop ${i + 1}`,
          strength: Infinity,
        });
      }
    });
  }

  // 2. Same-hop graph edges.
  const byId = new Map(step.response.records.map((r) => [r.id, r]));
  for (const e of step.response.graph.edges) {
    if (e.from !== recordId && e.to !== recordId) continue;
    const other = byId.get(e.from === recordId ? e.to : e.from);
    if (!other) continue;
    const reasons =
      e.reasons ?? e.sharedEntities.map((value) => ({ kind: 'entity' as const, value }));
    offer({
      stepId,
      hopIndex,
      record: other,
      why: describe(reasons),
      strength: e.strength ?? e.weight,
    });
  }

  // 3. Cross-hop shared structured identifiers.
  const selfIndex = hopIdentifierIndex(step);
  const selfIds = Array.from(recordIdentifiers(self)).filter(([key]) => selfIndex.has(key));
  // 4. Cross-hop shared bridge entities.
  const selfEntities = step.response.graph.entities.filter((e) => e.recordIds.includes(recordId));

  trail.forEach((s, i) => {
    if (s.id === stepId) return;
    const otherById = new Map(s.response.records.map((r) => [r.id, r]));

    if (selfIds.length > 0) {
      const otherIndex = hopIdentifierIndex(s);
      const shared = new Map<string, { strength: number; displays: string[] }>();
      for (const [key, display] of selfIds) {
        for (const id of otherIndex.get(key) ?? []) {
          const entry = shared.get(id) ?? { strength: 0, displays: [] };
          entry.strength += 3;
          entry.displays.push(display);
          shared.set(id, entry);
        }
      }
      for (const [id, { strength, displays }] of shared) {
        const record = otherById.get(id);
        if (!record) continue;
        offer({
          stepId: s.id,
          hopIndex: i,
          record,
          why: displays
            .slice(0, 3)
            .map((value) => describeConnection({ kind: 'identifier', value }))
            .join(' · '),
          strength,
        });
      }
    }

    for (const entity of selfEntities) {
      const match = s.response.graph.entities.find((e) => e.normalized === entity.normalized);
      if (!match) continue;
      for (const id of match.recordIds.slice(0, ENTITY_TARGETS_PER_HOP)) {
        const record = otherById.get(id);
        if (!record) continue;
        offer({
          stepId: s.id,
          hopIndex: i,
          record,
          why: describeConnection({ kind: 'entity', value: entity.name }),
          strength: 2,
        });
      }
    }
  });

  return Array.from(hints.values())
    .sort((a, b) => b.strength - a.strength)
    .slice(0, limit);
}
