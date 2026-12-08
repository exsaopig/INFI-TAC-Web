# INFI-TAC · Infinity N5.3 Courtesy List & Marker Solver (Global Web)

[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)
[![Infinity N5.3](https://img.shields.io/badge/Infinity-N5.3%20%2B%20ITS18-0ea5e9.svg)](#)
[![Zero Backend](https://img.shields.io/badge/Privacy-100%25%20Client--Side-34d399.svg)](#)
[![Live Web App](https://img.shields.io/badge/Live%20Web%20App-infitac.pages.dev-f59e0b.svg)](https://infitac.pages.dev)

> 🚀 **Launch Live Web App:** **https://infitac.pages.dev** (Free, installable PWA — works offline on phone, iPad & desktop)

**100% deterministic, offline-capable Infinity N5.3 + ITS Season 18 (Overheat) Courtesy List analyzer, Lieutenant shell-game auditor, and camo/mine/decoy marker solver — plus an optional Multi-API BYOK tactical co-pilot.**

Built for mobile table-side play (iOS / Android PWA), iPad tournaments, and desktop / Tabletop Simulator (TTS) split-view prep.

> **Core Philosophy:** Zero AI fluff. All budget math, loadout-based Lieutenant deduction, AVA limits, and Camo / Minelayer / Decoy / HoloMask / Airborne possibilities are calculated deterministically against all **45 playable N5.3 vanilla factions & sectorials** locally in your browser — with **zero account, zero server, and zero API key required**.

---

## Key Capabilities

1. **Instant Zero-API Roster Import**
   - **Official Infinity Army Courtesy PDFs**: Parsed locally via `pdf.js` in `<100ms` at zero cost (drag-and-drop anywhere on desktop or pick on mobile).
   - **Official Corvus Belli Army Codes**: Lossless client-side binary decoding.
   - **Plain Text & Shorthand**: Paste copied Courtesy Lists directly from Infinity Army Web/Mobile.
   - **1-Click ITS18 Demos**: Try full O-12 and Hassassin Bahram Courtesy Lists immediately without hunting for a PDF.
2. **Deterministic Intel Dashboard**
   - Live **Remaining Hidden PTS / SWC**, **Combat Group Order Gap**, and **ITS 15-Trooper Slot** ledger.
   - **Weapon-Verified Lieutenant & CoC Audit**: Automatically flags weapon-locked Lieutenants, eliminates impossible candidates, tracks Shell Games, and warns about **HoloMask budget slack**, **Chain of Command**, **Counterintelligence**, and **NCO**.
   - **Going-First Turn-1 Blind Safe**: Never assumes unrecorded Order Pools mean zero hidden models, and respects Deployment-Phase Combat Jump beacons (`NETRODS` / `ÍMETRON`).
   - **Self-Audit Mode**: Simulates an opponent's Courtesy List view of your own list to spot accidental Lt tells before a tournament.
   - **Live Reveal Log**: Log revealed Camo markers or dropped Airborne units mid-game (exact or fuzzy PTS range) to tighten remaining threats live.
3. **1-Tap Marker Solver & Combo Breakdown**
   - Pick Deployment Zone (`0–12" DZ`, `12–16" FD+4"`, `16–20" FD+8"`, `20–24" Infil`, `12–24" Midfield`, `>24"`, `Airborne`), Silhouette, Discover Mimetism (`0` / `-3` / `-6` — automatically eliminates `-3` Mines on `0` or `-6`!), marker count (`1–12`), and unmeasured 8" ZoC spacing.
   - Outputs both **Minelayer / Decoy pairings** and **Stacked Independent Camo Bodies** side by side, plus eyeballing boundary warnings and your own list's anti-stealth counters (`MSV`, `Sensor`, `Biometric Visor`, `Intuitive Templates`).
4. **Optional Multi-API BYOK Co-Pilot (Browser-Direct)**
   - Connect your own API key strictly inside browser storage (`localStorage` or **Session-only** `sessionStorage`) — direct browser fetch with zero backend relay:
     - **Google Gemini (AI Studio)** — *Recommended starter (generous free tier + Vision)*
     - **OpenRouter** — *1 key unlocks 200+ models (Claude, GPT, Gemini, DeepSeek, Llama)*
     - **OpenAI** (`gpt-4.1-mini` / `gpt-4o` / `o4-mini` / `gpt-5-mini`)
     - **Anthropic Claude** (Native Messages API with direct browser CORS)
     - **DeepSeek Official** (`deepseek-flash` V4.1 Flash with `none/low/high/max` thinking, plus `deepseek-chat` / `deepseek-reasoner`)
     - **Groq**, **Local Ollama / LM Studio**, and **Custom OpenAI-Compatible** endpoints
   - Includes a **Built-In Two-Layer Red-Team Adversarial Auditor** that verifies every AI response against exact per-option database ground truth to eliminate hallucinated loadouts, AVA violations, and N5.3 rules traps.
5. **Offline N5.3 Rules & ITS Season 18 (Overheat) Quick Reference**
   - Built-in searchable N5.3 rules cheatsheets (including 2026-09 patch updates) and all **20 ITS Season 18 missions**.

---

## Deploying to Cloudflare Pages (Free Global Hosting)

This project uses zero-build ES Modules and includes a production `_headers` file (strict CSP + immutable vendor/data caching):

1. Push this directory to a GitHub repository.
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, select the repository.
3. Leave **Build command** empty and set **Build output directory** to `/`.
4. Deploy — live worldwide on Cloudflare's edge CDN at `$0/month`!

---

## Local Development & Testing

```bash
# Run full automated test suite (engines, parsers, multi-API adapters, English NLU, zero-CJK leak checks)
node --test tests/*.test.mjs

# Serve locally on http://localhost:8088
python -m http.server 8088 --bind 0.0.0.0

# Rebuild all 45 playable army datasets directly from Corvus Belli's public Army N5 data
python scripts/build_dataset.py --sync-live
```

---

## Tournament Etiquette & Legal Disclaimer

- **Fair Play**: Everything INFI-TAC computes is strictly derived from official public N5.3 unit profiles and your opponent's legal Courtesy List — the exact same open facts available in Infinity Army or Human Sphere. Ideal for tournament prep, TTS, and learning hidden-info matchups; during timed ITS rounds, always confirm with your opponent and TO before using live table assistants.
- **License**: Released under the [MIT License](./LICENSE).
- **Author & Contact**: **Valentine** · `1531349142@qq.com`
- **Unofficial Community Tool Disclaimer**: Infinity, Infinity N5, ITS, and all related faction, unit, and rule names/data are trademarks and copyrights of **Corvus Belli S.L.** This is a free, non-commercial fan project not affiliated with or endorsed by Corvus Belli.
