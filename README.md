# Kestrel — Investigative & Archive Search Engine

**Live Workspace:** [https://sudokestrel.com](https://sudokestrel.com)

A calm, zero-account research workspace for journalists, OSINT analysts, historians, and deep-web investigators. Instead of SEO clutter or generic chat summaries, **Kestrel** sweeps natural prompts across **26 specialized primary-record, archival, scholarly, corporate, community, and deleted-web sources**—surfacing **cross-source Bridge Entities**, a **deterministic Evidence Digest**, curated **Deep Vault Launchers**, and an interactive **Infinite Evidence Whiteboard**.

Built to run without accounts, tracking, or subscriptions — sustained voluntarily via [Ko-fi](https://ko-fi.com/artemisunchained).

---

## Core Experience

- **Welcome Tour (`/`) & Live Whiteboard (`/app`)**: Watch the 40-second interactive walkthrough video at `/` or launch directly into the infinite pan-and-zoom Evidence Whiteboard at `/app` (with responsive Compact Mobile Mode below `768px`).
- **4 Investigative Modes, one question each**: General searches every source. Each specialist mode asks one question and runs only the sources that answer it, plus Wikipedia and Wikidata as reference anchors. Domain and `@handle` tools join any mode as soon as you type a domain or handle.
  - **General Research** — *What is known about this?* Every source.
  - **OSINT & Recon** — *Who or what is behind this name, handle or domain?* Live web and social dorks, press, Reddit and Hacker News profiles, GLEIF, SEC EDGAR, IRS 990s, LittleSis, ORCID, Handle Pivot. Detects domains (`bellingcat.com`), handles (`@handle`) and names (`Petar Bačić photography Neum`).
  - **FOIA & Corporate** — *What does the official record say?* DocumentCloud, Federal Register, CourtListener, SEC EDGAR, IRS 990s, GLEIF, LittleSis.
  - **Deleted & Deep Web** — *What used to exist, or was never indexed?* Wayback CDX, Internet Archive, Open Library, Wikisource, GDELT, Wiby, Reddit's deleted-post archives. Old `esoteric` links and snapshots open in this mode.
- **Instant Deterministic Evidence Digest**: Runs on every sweep at zero AI cost—computing a corroboration score (`High` / `Moderate` / `Sparse`), source-tier breakdown, earliest-to-latest chronology span, top cross-source Bridge Entities, and mode-specific insights.
- **Infinite Evidence Whiteboard**: Switch anytime between **Flow** (top-to-bottom hierarchy), **Zones**, and **Chronological Timeline** (`Pre-1950` → `2020–Present`) across **Dark Slate** and **Clean Paper** surfaces. Drag cards, add sticky **Notes**, draw manual **Links**, filter with Spotlight, and follow multi-hop rabbit holes across branches.
- **Browser-Local Case Files & Exports**: Pin records and Bridge Entities into persistent browser-local Case Files with analyst notes and one-click **Markdown (`.md`)** and **JSON (`.json`)** dossier exports.
- **Curated Deep Vault Launchers**: Pre-loaded queries for OCCRP Aleph, ICIJ Offshore Leaks, OpenSanctions, OpenCorporates, FEC Campaign Finance, CIA Reading Room, FBI Vault, The Black Vault, MuckRock FOIA, Sacred-Texts, WorldCat, and regional/social Web dorks. For an `@handle`, one-click profile launchers (WhatsMyName, X, Instagram, TikTok, Telegram, Linktree, Medium, Flickr, SoundCloud) cover platforms Kestrel doesn't query directly.

---

## 26 Federated Connectors

| Tier | Connectors |
| :--- | :--- |
| **Primary Records & Registries** | DocumentCloud, Federal Register, ProPublica 990s, SEC EDGAR, CourtListener *(optional free token)*, LittleSis Power Map, GLEIF Corporate LEI, Domain Recon *(RDAP, DNS & CertSpotter CT)* |
| **Rare Archives & Entities** | Wikipedia, Internet Archive, Open Library, Wikisource, Wikidata Entities |
| **Scholarship** | OpenAlex, CrossRef, ORCID Researchers |
| **Community & Forums** | Reddit *(PullPush, Arctic Shift fallback)*, Hacker News *(Algolia)*, Stack Exchange *(Security, Law, History, Skeptics)*, Handle Pivot *(GitHub, Bluesky, Mastodon, GitLab, Keybase proofs, DEV, X via FxTwitter & HN)* |
| **Open Web, Video & Deep Snapshots** | Live Web API *(self-hosted SearXNG, or BYOK Tavily, Brave or Serper + 2/3-pass social dorking)*, Google News Press, YouTube, Wiby Indie Web, GDELT Global Press, Wayback Machine CDX *(Deleted & Deep mode, any domain query, or on-demand per card)* |

---

## Optional Bring-Your-Own-Key (BYOK)

Kestrel works completely out of the box without any API keys. If you want AI-assisted query strategy, citation-grounded synthesis briefs, or expanded web/court search, you can enter your own keys in-app (stored locally in your browser's `localStorage` and forwarded only on your own requests):

- **AI Providers:** OpenRouter, OpenAI, DeepSeek, Groq, NanoGPT, or any SSRF-guarded Custom OpenAI-compatible URL.
- **Optional Web & Legal Engines:** Tavily, Serper, Brave Search, and CourtListener tokens.

---

## Optional Local Relay

A single Node 20+ script with no dependencies (`public/relay/kestrel-relay.mjs`, downloadable from **Sources → Local relay**) that runs on `127.0.0.1:47823`. While it runs, the page fetches every source except the server's SearXNG itself, from your own IP, so the shared server does less work and its rate limits stop mattering. It also adds:

- **WHOIS:** raw port-43 lookups (IANA → registry → registrar) on domain queries.
- **Custom sources:** up to 10 of your own archive search APIs (JSON, mapped with dot paths) or RSS/Atom feeds, each with an optional Tor/SOCKS5 route (`--socks socks5h://127.0.0.1:9050`; required for `.onion`).

```bash
node kestrel-relay.mjs --origin https://your-kestrel-site
```

The relay answers only that origin and refuses private, loopback and link-local targets. CourtListener and Live Web keys go straight from the relay to the provider and never reach the server. **Sources → Source connectors** shows where each source runs right now (Browser, Relay, Server) and whether it has been answering reliably. Use **Test now** to check them on demand.

---

## Performance, Privacy & Rate-Limit Architecture

- **Hybrid Browser-Direct Fetch (13 Public APIs):** Empirically CORS-open, zero-key endpoints (`Wikipedia`, `Wikisource`, `Wikidata`, `OpenAlex`, `CrossRef`, `Internet Archive`, `Open Library`, `Federal Register`, `Hacker News`, `Stack Exchange`, `GLEIF`, `DocumentCloud`, and `ORCID`) fetch directly from your browser by default under a strict CSP `connect-src` allowlist—distributing upstream rate limits naturally across visitor IPs (toggleable anytime in Settings under **Direct Browser Fetch**).
- **On-Demand Wayback Machine CDX:** Automated Wayback CDX sweeps run in **Deleted & Deep** mode or when you search a domain, while individual **Check Wayback** buttons on Card Details and Evidence List cards let you probe historical HTTP `200` snapshots for any specific URL on demand.
- **Tiered In-Memory Caching & Stampede Protection:** Server connectors use tiered 15–60 minute RAM caches (`60m` archives/registries, `20m` community/recon, `15m` live web), a 15-minute full-sweep response cache, single-flight in-flight request coalescing, adaptive circuit breakers, and proactive per-upstream rate caps.

---

## Self-Hosting

Run Kestrel on your own computer or your own server: see **[SELF_HOSTING.md](SELF_HOSTING.md)** for a step-by-step guide.

Kestrel is licensed under the **[GNU AGPL-3.0](LICENSE)**. You can run, modify and share it freely; if you run a modified version as a public service, you must publish your changes under the same license.

---

## Support Kestrel

Kestrel is maintained independently with zero user tracking. If it helps your research or investigations, voluntary support goes directly toward hosting and maintenance:

**[https://ko-fi.com/artemisunchained](https://ko-fi.com/artemisunchained)**
