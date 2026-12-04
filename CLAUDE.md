# Kestrel: agent guide

Kestrel is a federated investigative search app: one prompt sweeps 26 public sources, then the results are merged, ranked, digested and laid out on an infinite evidence board. Product overview: [README.md](README.md). Deployment: [DEPLOY.md](DEPLOY.md).

## Commands

- `npm run dev`: dev server at http://localhost:3000 (`/` welcome tour, `/app` board).
- `npm run typecheck`: `tsc --noEmit`, the main correctness gate. There is no linter and no test suite.
- `npm run build`: production build. Run it after touching anything imported by both client and server (it catches server-only imports leaking into the client bundle).

Stack: Next.js 15 App Router, React 19, TypeScript strict, Tailwind 3. Not a git repo.

## Search flow

1. `EvidenceBoardWorkspace.executeSearchBoard` (client) builds the request from the active **mode**. Modes map 1:1 to lenses (`src/lib/modes.ts`): general→`all`, osint→`osint`, foia→`primary`, forensics→`deep`. Use `normalizeLens()` for any lens from storage, URLs or request bodies (legacy `esoteric` maps to `deep`).
2. In parallel:
   - `runClientDirectConnectors` (`src/lib/clientSearch.ts`) queries the 13 CORS-open sources straight from the browser, unless the user has disabled Direct Browser Fetch.
   - `POST /api/search` (`src/app/api/search/route.ts` → `runFederatedSearch` in `src/lib/connectors/index.ts`) runs the rest on the server, with caching, single-flight, circuit breakers and per-upstream slots.
   - **Local relay (optional):** when the user runs `public/relay/kestrel-relay.mjs` (127.0.0.1:47823, `src/lib/relay.ts`), the browser sweep also runs the server's tasks, plus WHOIS and custom sources, through it. `setUpstreamTransport` (`connectors/http.ts`) routes non-CORS hosts via the relay. The server skips whatever `clientHandledSourceIds` lists. CourtListener and free_web move only when the user has their own key.
3. `mergeClientAndServerInvestigation` (`clientSearch.ts`) → `finalizeMergedRecords` (`recordMerge.ts`) → `buildConnectionGraph` (`connections.ts`) → `buildDeterministicDigest` (`digest.ts`).
4. The optional AI brief is `POST /api/synthesize` (`src/lib/nanogpt.ts`), using the user's own key only. The server holds no AI keys.
5. The board layout comes from `src/lib/board/boardLayout.ts`, rendered by `EvidenceBoardWorkspace` (which owns the state) and its child components in `src/components/`.

## Adding or changing a connector

- **Routing rule:** General searches every source that needs no target. Each specialist mode asks one question and runs only the sources that answer it. Target tools run whenever their target (domain or handle) is in the prompt. One table drives it: each entry in `ALL_SOURCES` (`src/lib/sourcesMeta.ts`) declares `modes` (which specialist questions it answers) and optional `triggers`, and `sourceRunsInLens` applies the rule. Sweeps, skip messages and the mode picker all read that table, so never hard-code per-source lens lists.
- Add new source ids to `SourceId` in `src/types/search.ts` and an entry to `ALL_SOURCES` (name, tier, `modes`, plain-language `shortDesc`).
- The browser-direct sources (shared by both sweeps) live in `src/lib/connectors/browserDirectTasks.ts`: cache key parts and a `run` per task. Settings, routing and handle gating is in `gateConnectorTask`. That file must stay isomorphic: no `node:` imports.
- Server sources are in `buildRelayTasks` (`src/lib/connectors/relayTasks.ts`), shared by the server and the relay-mode browser sweep. That file must also stay isomorphic.
- Browser-direct hosts go in `BROWSER_DIRECT_ORIGINS` (`src/lib/connectors/browserOrigins.ts`). It feeds both the CSP `connect-src` in `next.config.ts` and the relay transport's direct-fetch list.
- Relay-only sources: `whois` (`connectors/whois.ts`) and `custom` (`src/lib/customSources.ts`; user definitions in localStorage, all reported under the one `custom` id). Custom sources never run on our server: that would make it an open proxy.
- Per-source health (`src/lib/sourceHealth.ts`) counts only live runs. Cached results, skips and early-exit "Deferred" results are left out.
- Fragile HTML scraping is avoided. Platforms without a keyless API get launcher links in `src/lib/deepLinks.ts` instead.

## Security notes

- Outbound URLs supplied by users (custom AI base URL, SearXNG header) go through `validateSafeOutboundUrl` / `isDisallowedHostname` (`src/lib/security.ts`). Custom AI hosts are also DNS-resolved and rejected if any address is private, and redirects are not followed.
- Per-IP rate limits are in `src/lib/rateLimit.ts`, keyed only on `X-Real-IP`, which Caddy overwrites with the resolved client IP (it trusts `CF-Connecting-IP` from Cloudflare's ranges only; see `Caddyfile`). Without Caddy in front, all requests share one bucket. Env vars are documented in `.env.example` and `.env.production.example`.
- `/api/search` always uses the caches. Only `/api/synthesize` accepts `bypassCache` (brief regeneration).
- Accepted risks:
  - DNS rebinding between the custom-AI-host check and the request. It's blind (no response body is echoed) and scoped to the caller's own key.
  - `script-src 'unsafe-inline'` in the production CSP. Nonces would force dynamic rendering. BYOK keys in `localStorage` are what an XSS bug would expose, so never render user or upstream HTML unsanitized.
  - Single instance by design: caches and rate limits are in memory and reset on restart.
  - BYOK keys are stored in plain text in `localStorage` (no encryption, by decision).
  - The relay is a fetcher for the Kestrel page: an XSS could use it to fetch public URLs from the user's IP. Its guards (Host and Origin checks, private and loopback targets blocked on every redirect, a header allowlist, size caps) keep it from becoming a LAN pivot or an open proxy for other sites. Keep them when editing it.
- Everything per-user (cases, notes, BYOK keys, board state) lives in browser `localStorage`. Don't add server-side user storage.
