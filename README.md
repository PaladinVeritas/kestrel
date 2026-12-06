# Kestrel — Investigative & Archive Search Engine

**Live Workspace:** [https://sudokestrel.com](https://sudokestrel.com)

A calm, zero-account research workspace for journalists, OSINT analysts, historians, and deep-web investigators. Instead of SEO clutter or generic chat summaries, **Kestrel** sweeps natural prompts across **25 specialized primary-record, archival, scholarly, corporate, community, and deleted-web sources**—surfacing **cross-source Bridge Entities**, a **deterministic Evidence Digest**, curated **Deep Vault Launchers**, and an interactive **Infinite Evidence Whiteboard**.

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
- **Infinite Evidence Whiteboard**: A detective board where you decide what goes up and what connects.
  - **Orbit** (default): each search centres on a **Unified Inquiry Hub** orbited by up to five sculpted **Tier-Grouped Radial Pods** (`Primary Record`, `Rare Archive`, `Hidden Scholarship`, `Community & Forums`, `Deep / Fringe Web`). Sources that ran and found nothing collapse cleanly into a **quiet-source footer** inside each tier pod. No leads are placed and no links are drawn for you.
  - **Leads & Quick-Peek**: click any source pill inside a Tier Pod to open an inline **Source Quick-Peek** popover right beside the pod, or click a pod header to open the **flush full-height docked Dossier panel** (segmented pill tabs, glowing filter badges, and scannable lead cards with hover-revealed `Copy`, `Pin`, `Wayback`, and Bridge Entity tools). Strong matches come first, and weaker ones stay one click away. Click **Place** (or drag onto the canvas) to seat a lead into its pod's deterministic outward lane.
  - **Hints & Proposed Links**: click **N links** on a placed lead to preview suggested connections in an aligned **outward ghost column** with **card-docked `+ Link` badges** on already-placed targets (zero crossing pills or toolbars). Kestrel only draws a permanent link when you click **Place & Link**, **+ Link**, or **Link all**. Up to three corroborated names or identifiers appear inside each Inquiry Hub as **Worth pulling**.
  - **Branching**: following a lead grows the new hop's orbit outward along that ray into fixated, non-overlapping lanes, so multi-hop trails stay legible and structured.
  - **Matrix** (names across the top, one row per document, a dot where they meet) and **Timeline** (a scaled date axis with one lane per recurring name, undated leads in a side tray) show the leads you placed, or each hop's top 30. Each document appears once even when several hops found it.
  - Add draggable **Analyst Notes**, draw manual **Links**, and filter with **Spotlight**.
- **Browser-Local Case Files & Exports**: Pin records and Bridge Entities into persistent browser-local Case Files with analyst notes and one-click **Markdown (`.md`)** and **JSON (`.json`)** dossier exports.
- **Curated Deep Vault Launchers**: Pre-loaded queries for OCCRP Aleph, ICIJ Offshore Leaks, OpenSanctions, OpenCorporates, FEC Campaign Finance, CIA Reading Room, FBI Vault, The Black Vault, MuckRock FOIA, Sacred-Texts, WorldCat, and regional/social Web dorks. For an `@handle`, one-click profile launchers (WhatsMyName, X, Instagram, TikTok, Telegram, Linktree, Medium, Flickr, SoundCloud) cover platforms Kestrel doesn't query directly.

---

## 25 Federated Connectors

| Tier | Connectors |
| :--- | :--- |
| **Primary Records & Registries** | DocumentCloud, Federal Register, ProPublica 990s, SEC EDGAR, CourtListener *(optional free token)*, LittleSis Power Map, GLEIF Corporate LEI, Domain Recon *(RDAP, DNS & CertSpotter CT)* |
| **Rare Archives & Entities** | Wikipedia, Internet Archive, Open Library, Wikisource, Wikidata Entities |
| **Scholarship** | OpenAlex, CrossRef, ORCID Researchers |
| **Community & Forums** | Reddit *(PullPush, Arctic Shift fallback)*, Hacker News *(Algolia)*, Stack Exchange *(Security, Law, History, Skeptics)*, Handle Pivot *(GitHub, Bluesky, Mastodon, GitLab, Keybase proofs, DEV, X via FxTwitter & HN)* |
| **Open Web & Deep Snapshots** | Live Web API *(self-hosted SearXNG, or BYOK Tavily, Brave or Serper + 2/3-pass social dorking)*, Google News Press, Wiby Indie Web, GDELT Global Press, Wayback Machine CDX *(Deleted & Deep mode, any domain query, or on-demand per card)* |

---

## Optional Bring-Your-Own-Key (BYOK)

Kestrel works completely out of the box without any API keys. If you want AI-assisted query strategy, citation-grounded synthesis briefs, or expanded web/court search, you can enter your own keys in-app (stored locally in your browser's `localStorage` and forwarded only on your own requests):

- **AI Providers:** OpenRouter, OpenAI, DeepSeek, Groq, NanoGPT, or any SSRF-guarded Custom OpenAI-compatible URL.
- **Optional Web & Legal Engines:** Tavily, Serper, Brave Search, and CourtListener tokens.

---

## Source Health

**Sources → Source connectors** shows where each source runs right now (Browser or Server) and whether it has been answering reliably. Use **Test now** to check them on demand.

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
