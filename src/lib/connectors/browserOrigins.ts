// Hosts the browser may call directly (CORS-open, no key). next.config.ts builds
// the CSP connect-src from this list, and the relay transport fetches these
// directly instead of queueing them behind the relay.
export const BROWSER_DIRECT_ORIGINS = [
  'https://en.wikipedia.org',
  'https://en.wikisource.org',
  'https://www.wikidata.org',
  'https://query.wikidata.org',
  'https://api.openalex.org',
  'https://api.crossref.org',
  'https://archive.org',
  'https://openlibrary.org',
  'https://www.federalregister.gov',
  'https://hn.algolia.com',
  'https://api.stackexchange.com',
  'https://api.gleif.org',
  'https://api.www.documentcloud.org',
  'https://pub.orcid.org',
  'https://api.github.com',
  'https://public.api.bsky.app',
  'https://hacker-news.firebaseio.com',
  'https://dev.to',
  'https://api.fxtwitter.com',
] as const;

// The optional local relay (src/lib/relay.ts). Must match PORT in
// public/relay/kestrel-relay.mjs; the CSP allows it via next.config.ts.
export const RELAY_ORIGIN = 'http://127.0.0.1:47823';
