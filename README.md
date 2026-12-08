# Kestrel

Zero-account federated investigative search across **25 public archives & registries** on an interactive **3-ring Orbit evidence board**.

**[sudokestrel.com](https://sudokestrel.com)** · [Self-Hosting](SELF_HOSTING.md) · [Deploy](DEPLOY.md) · [AGPL-3.0](LICENSE) · [Ko-fi](https://ko-fi.com/artemisunchained)

![Kestrel Showcase](public/demo/kestrel-showcase.gif)

## Highlights

- **4 Specialized Modes:** `General Research`, `OSINT & Recon`, `FOIA & Corporate`, and `Deleted & Deep Web` — auto-detecting domains (`cloudflare.com`) and `@handles`.
- **3-Ring Constellation Orbit:** Inquiry Hub surrounded by Tier Medallions, Source Orbs with inline Quick-Peek, Ring-3 Lead Stars, Ghost Link previews, and multi-hop branching.
- **Unified Bottom Dock:** Switch constellation depth (`Icons / Sources / Stars`), drop analyst notes, or open hideable **File Organizer**, **Chronology Timeline**, **Evidence Digest**, and **Deep Vaults** sheets.
- **Local-First & Zero Accounts:** Case files, board layout, notes, and `.md`/`.json` exports stay in browser `localStorage`; 13 CORS-open sources fetch directly from the browser.
- **Optional BYOK:** Works out of the box with a zero-AI deterministic Evidence Digest; optionally plug in your own AI or Search keys in-app.

## 25 Connectors

| Tier | Sources |
| :--- | :--- |
| **Primary Records** | DocumentCloud, Federal Register, ProPublica 990s, SEC EDGAR, CourtListener, LittleSis, GLEIF LEI, Domain Recon |
| **Rare Archives** | Wikipedia, Wikidata, Internet Archive, Open Library, Wikisource |
| **Scholarship** | OpenAlex, CrossRef, ORCID |
| **Community** | Reddit, Hacker News, Stack Exchange, Handle Pivot |
| **Open & Deep Web** | Live Web (SearXNG / BYOK), Google News Press, GDELT, Wiby, Wayback CDX |

## Quick Start

```bash
git clone https://github.com/PaladinVeritas/kestrel.git
cd kestrel
npm ci
npm run dev
```

Open `http://localhost:3000` (Gateway) or `http://localhost:3000/app` (Whiteboard). See [SELF_HOSTING.md](SELF_HOSTING.md) for local SearXNG & VPS setup, or [DEPLOY.md](DEPLOY.md) for production Docker Compose + Caddy deployment.
