import { DeepLink } from '@/types/search';
import { extractDomainFromQuery } from '@/lib/connectors/gdeltWayback';
import {
  buildNameOrClause,
  detectOsintTarget,
  isTwoWordEntityQuery,
} from '@/lib/osintDetect';
import { parseQueryOperators } from '@/lib/queryOperators';

export function buildDeepLinks(query: string, lens?: string): DeepLink[] {
  const clean = query.trim();
  const target = detectOsintTarget(clean, { lens });
  const cleanedFallback =
    parseQueryOperators(clean).cleanedPrompt.replace(/"/g, '').trim() || clean;

  const entityQuery =
    target?.kind === 'domain'
      ? target.rootLabel
      : target?.kind === 'handle'
        ? target.value
        : target?.kind === 'person'
          ? target.asciiValue || target.value
          : cleanedFallback;

  const encoded = encodeURIComponent(cleanedFallback);
  const encodedEntity = encodeURIComponent(entityQuery);
  const domain =
    (target?.kind === 'domain' ? target.value : null) ??
    extractDomainFromQuery(cleanedFallback);
  const handle = target?.kind === 'handle' ? target.value : null;
  const waybackTarget = domain
    ? `${domain}/*`
    : cleanedFallback.replace(/\s+/g, '');

  const peopleDorkLinks: DeepLink[] = [];
  if (target?.kind === 'person' || (lens === 'osint' && !target)) {
    const personVal = target?.kind === 'person' ? target.value : cleanedFallback;
    const nameClause =
      target?.kind === 'person' || isTwoWordEntityQuery(clean)
        ? buildNameOrClause(personVal)
        : personVal;
    const ctx =
      target?.kind === 'person' ? (target.contextTerms ?? []).join(' ') : '';
    const fullCtxQuery = `${nameClause}${ctx ? ` ${ctx}` : ''}`;

    peopleDorkLinks.push(
      {
        id: 'people_linkedin',
        name: 'LinkedIn Profiles',
        category: 'osint',
        description: `Direct LinkedIn profile search for ${personVal}${ctx ? ` (${ctx})` : ''}.`,
        url: `https://www.google.com/search?q=${encodeURIComponent(
          `site:linkedin.com/in ${fullCtxQuery}`,
        )}`,
      },
      {
        id: 'people_socials',
        name: 'Instagram, Facebook & X',
        category: 'osint',
        description: `Search public Instagram, Facebook, and X profiles for ${personVal}.`,
        url: `https://www.google.com/search?q=${encodeURIComponent(
          `(site:instagram.com OR site:facebook.com OR site:x.com) ${fullCtxQuery}`,
        )}`,
      },
      {
        id: 'people_portfolios',
        name: 'Photo & Creative Portfolios',
        category: 'osint',
        description: `Behance, 500px, Flickr, Linktree, Vimeo & Dribbble search for ${personVal}.`,
        url: `https://www.google.com/search?q=${encodeURIComponent(
          `(site:behance.net OR site:500px.com OR site:flickr.com OR site:linktr.ee OR site:vimeo.com OR site:dribbble.com) ${nameClause}`,
        )}`,
      },
      {
        id: 'people_google_exact',
        name: 'Google Exact-Name Web Dork',
        category: 'osint',
        description: `Web & diacritic-variant search (${nameClause}) with context.`,
        url: `https://www.google.com/search?q=${encodeURIComponent(fullCtxQuery)}`,
      },
      {
        id: 'people_yandex',
        name: 'Yandex People & Regional Web',
        category: 'osint',
        description:
          'Often surfaces European/Balkan web pages, blogs & portfolios missed elsewhere.',
        url: `https://yandex.com/search/?text=${encodeURIComponent(
          target?.kind === 'person' || isTwoWordEntityQuery(clean)
            ? `"${personVal}"${ctx ? ` ${ctx}` : ''}`
            : personVal,
        )}`,
      },
      {
        id: 'people_ddg',
        name: 'DuckDuckGo People Web',
        category: 'osint',
        description: `Clean web search across independent pages for ${personVal}.`,
        url: `https://duckduckgo.com/?q=${encodeURIComponent(fullCtxQuery)}`,
      },
    );
  }

  // Direct profile links for platforms that have no stable keyless API.
  // Handle Pivot no longer scrapes these; the analyst opens them directly.
  const handleLaunchers: DeepLink[] = handle
    ? [
        {
          id: 'handle_whatsmyname',
          name: 'WhatsMyName (700+ sites)',
          category: 'osint',
          description: `Check @${handle} across hundreds of platforms at once.`,
          url: `https://whatsmyname.app/?q=${encodeURIComponent(handle)}`,
        },
        ...(
          [
            ['x', 'X / Twitter', `https://x.com/${encodeURIComponent(handle)}`],
            ['instagram', 'Instagram', `https://www.instagram.com/${encodeURIComponent(handle)}/`],
            ['tiktok', 'TikTok', `https://www.tiktok.com/@${encodeURIComponent(handle)}`],
            ['youtube', 'YouTube Channel', `https://www.youtube.com/@${encodeURIComponent(handle)}`],
            ['telegram', 'Telegram', `https://t.me/${encodeURIComponent(handle)}`],
            ['linktree', 'Linktree', `https://linktr.ee/${encodeURIComponent(handle)}`],
            ['medium', 'Medium', `https://medium.com/@${encodeURIComponent(handle)}`],
            ['flickr', 'Flickr', `https://www.flickr.com/photos/${encodeURIComponent(handle)}/`],
            ['soundcloud', 'SoundCloud', `https://soundcloud.com/${encodeURIComponent(handle)}`],
          ] as const
        ).map(([id, name, url]) => ({
          id: `handle_${id}`,
          name: `${name} @${handle}`,
          category: 'osint' as const,
          description: `Open the public ${name} profile for @${handle}, if it exists.`,
          url,
        })),
      ]
    : [];

  return [
    ...handleLaunchers,
    ...peopleDorkLinks,
    {
      id: 'occrp_aleph',
      name: 'OCCRP Aleph',
      category: 'osint',
      description:
        'Cross-border investigative journalism leaks, gazettes & corporate registry graphs.',
      url: `https://aleph.occrp.org/search?q=${encodedEntity}`,
    },
    {
      id: 'icij_offshore',
      name: 'ICIJ Offshore Leaks',
      category: 'osint',
      description:
        'Panama, Paradise & Pandora Papers offshore entities, officers, and intermediaries.',
      url: `https://offshoreleaks.icij.org/search?q=${encodedEntity}`,
    },
    {
      id: 'opensanctions',
      name: 'OpenSanctions',
      category: 'osint',
      description:
        'Global sanctions lists, politically exposed persons (PEPs), and watchlist entities.',
      url: `https://www.opensanctions.org/search/?q=${encodedEntity}`,
    },
    {
      id: 'opencorporates',
      name: 'OpenCorporates',
      category: 'osint',
      description:
        'World’s largest open database of registered companies, directors, and corporate filings.',
      url: `https://opencorporates.com/companies?q=${encodedEntity}`,
    },
    {
      id: 'littlesis_web',
      name: 'LittleSis Network Graph',
      category: 'osint',
      description:
        'Interactive relationship graphs of executives, board interlocks, lobbyists & donors.',
      url: `https://littlesis.org/search?q=${encodedEntity}`,
    },
    {
      id: 'fec_gov',
      name: 'FEC Campaign Finance',
      category: 'osint',
      description:
        'Official US Federal Election Commission contributor, PAC & committee disclosures.',
      url: `https://www.fec.gov/data/receipts/individual-contributions/?contributor_name=${encodedEntity}`,
    },
    {
      id: 'crtsh_web',
      name: 'crt.sh Certificate Logs',
      category: 'osint',
      description: domain
        ? `Inspect full SSL/TLS Certificate Transparency subdomain history for ${domain}.`
        : 'Search public Certificate Transparency logs for domains and organization certs.',
      url: `https://crt.sh/?q=${encodeURIComponent(domain ?? entityQuery)}`,
    },
    {
      id: 'shodan_search',
      name: 'Shodan Infrastructure',
      category: 'osint',
      description: domain
        ? `Public internet hosts, open services, and banners indexed for ${domain}.`
        : 'Public internet host, certificate, and network banner search.',
      url: `https://www.shodan.io/search?query=${encodeURIComponent(
        domain ? `hostname:${domain}` : entityQuery,
      )}`,
    },
    {
      id: 'github_osint',
      name: 'GitHub Public Recon',
      category: 'osint',
      description: handle
        ? `Public profile, repositories, gists, and commit trails for @${handle}.`
        : 'Search public repositories, organizations, issues, and users on GitHub.',
      url: handle
        ? `https://github.com/${encodeURIComponent(handle)}`
        : `https://github.com/search?q=${encodedEntity}&type=users`,
    },
    {
      id: 'cia_reading_room',
      name: 'CIA FOIA Reading Room',
      category: 'foia',
      description:
        'Declassified CIA intelligence memos, Stargate, MKUltra & Cold War files.',
      url: `https://www.cia.gov/readingroom/search/site/${encoded}`,
    },
    {
      id: 'fbi_vault',
      name: 'FBI Vault',
      category: 'foia',
      description:
        'Scanned FBI Freedom of Information Act case files and historical investigations.',
      url: `https://vault.fbi.gov/search?SearchableText=${encoded}`,
    },
    {
      id: 'black_vault',
      name: 'The Black Vault',
      category: 'foia',
      description:
        'Large civilian-curated FOIA archive covering UAPs, black budgets, and classified programs.',
      url: `https://www.theblackvault.com/?s=${encoded}`,
    },
    {
      id: 'muckrock_foia',
      name: 'MuckRock FOIA Archive',
      category: 'foia',
      description:
        'Public Freedom of Information requests, agency correspondence & released files.',
      url: `https://www.muckrock.com/foi/list/?q=${encoded}`,
    },
    {
      id: 'courtlistener_web',
      name: 'CourtListener Dockets',
      category: 'legal',
      description:
        'Federal and state court filings, RECAP archives, and judicial opinions.',
      url: `https://www.courtlistener.com/?q=${encoded}`,
    },
    {
      id: 'sacred_texts',
      name: 'Sacred-Texts Archive',
      category: 'esoteric',
      description:
        'Classic esoteric, occult, Gnostic, Hermetic, alchemy & comparative religion texts.',
      url: `https://duckduckgo.com/?q=${encodeURIComponent(
        `site:sacred-texts.com ${clean}`,
      )}`,
    },
    {
      id: 'reddit_deep',
      name: 'Reddit Communities',
      category: 'archive',
      description:
        'Live Reddit search across subreddits, open discussions, theories & thread archives.',
      url: handle
        ? `https://www.reddit.com/user/${encodeURIComponent(handle)}`
        : `https://www.reddit.com/search/?q=${encodedEntity}`,
    },
    {
      id: 'bluesky_search',
      name: 'Bluesky Public Posts',
      category: 'archive',
      description:
        'Live decentralized social posts, OSINT researchers & public commentary on Bluesky.',
      url: `https://bsky.app/search?q=${encodedEntity}`,
    },
    {
      id: 'youtube_direct',
      name: 'YouTube Video Investigations',
      category: 'archive',
      description:
        'Video essays, niche commentary, podcast deep dives & visual breakdowns on YouTube.',
      url: `https://www.youtube.com/results?search_query=${encoded}`,
    },
    {
      id: 'ia_inside_books',
      name: 'Archive.org Inside-Book Text',
      category: 'archive',
      description:
        'Searches OCR full text INSIDE millions of digitized rare books & pamphlets.',
      url: `https://archive.org/search?query=${encoded}&sin=TXT`,
    },
    {
      id: 'wayback_explorer',
      name: 'Wayback Machine Explorer',
      category: 'archive',
      description:
        domain
          ? `Browse archived snapshots of ${domain}`
          : 'Inspect deleted or edited website URLs archived since 1996.',
      url: `https://web.archive.org/web/*/${encodeURIComponent(waybackTarget)}`,
    },
    {
      id: 'loc_search',
      name: 'Library of Congress',
      category: 'archive',
      description:
        'Historic newspapers, manuscripts, folklore archives & rare digitized pamphlets.',
      url: `https://www.loc.gov/search/?q=${encoded}`,
    },
    {
      id: 'worldcat',
      name: 'WorldCat Rare Holdings',
      category: 'archive',
      description:
        'Locate obscure manuscripts, out-of-print editions, and physical library holdings.',
      url: `https://search.worldcat.org/search?q=${encoded}`,
    },
  ];
}
