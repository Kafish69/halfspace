# Halfspace

**Football, between the lines.** A calm, global football companion with live scores, match centres, tables, a statistics centre, a full World Cup centre (1930–2026), international football, transfers and news. It runs entirely on free, attributable data sources and costs €0 a month.

- **Website:** https://kafish69.github.io/halfspace/
- **Android APK:** [Releases → android-latest → `Halfspace-debug.apk`](https://github.com/Kafish69/halfspace/releases/tag/android-latest)

> Less clutter. More football. Better information. Every number on screen shows where it came from and when it was updated. When a free source doesn't have something, Halfspace says so and doesn't estimate it.

---

## What's inside

| Area | What it does |
|---|---|
| **Today** | Date strip (±7 days), All / Live / Upcoming / Finished / Favourites filters, "For you" vs "Everything" feed, *My football day* briefing, matches grouped by competition and favourites first, live goals overlay, freshness badges |
| **Match centre** | Score, status, goal list, chronological timeline (goals, pens, OGs, cards, subs), lineups, stats when a source has them, form before the match, head-to-head across seasons and editions, referee, attendance, kick-off reminder, shareable 1080×1350 result card |
| **Competitions** | Dynamic discovery by region, country and gender. Official tables when a provider supplies them, otherwise calculated and labelled as such. Home / away / form tables, fixtures and results by round, player and team leaderboards, season comparison, per-source coverage registry |
| **Statistics centre** | Top scorers, assists, appearances, penalties scored and missed, cards; team boards for goals, defence, clean sheets, wins, streaks, home and away records. Incomparable data is never mixed. |
| **World Cup centre** | Every edition from 1930 to 2026: overview (hosts, dates, teams, stadiums, format, stage), group tables, an interactive bracket (extra time and shoot-outs), all matches, Golden Boot race, nation leaders, attendance, 2026 squads, qualification play-offs, roll of honour, nation records, all-time scorers, memorable matches. The same centre handles EURO and the Club World Cup. |
| **International** | Centres for every tournament asked for. The ones without an open data source are marked "awaiting data" instead of showing empty tables. National team pages include squad, results, form and tournament history. |
| **Transfers** | Confirmed moves (API-Football, when a key is added) kept strictly apart from transfer *reports*, which are labelled headlines. Fees are shown only when the provider verifies them. |
| **News** | Headlines with links from BBC Sport, The Guardian and ESPN RSS feeds, grouped by region and topic, with a personal feed matched to what you follow. Full articles are never reproduced. |
| **Search** | Teams, national teams, players, competitions, tournaments and stadiums, tolerant of accents and typos |
| **Following & alerts** | Follow and reorder teams, players and competitions; mute competitions. Alerts for kick-off, 15-minute reminder, goals, half-time, full-time, red cards and postponements, with quiet hours, sound and a test button. Preferences move between devices with a sync code (no account needed). |
| **Also** | Dark and light themes, time-zone picker, offline mode (last data kept, clearly marked), installable PWA, match calendar, data sources page, system status page, privacy and terms |

## Architecture (zero budget)

```
GitHub Actions (every 20 min, free for public repos)
  └─ sync/run.ts ──► provider adapters ──► normalised model ──► dedupe/merge ──► static JSON
        openfootball (git clone)  OpenLigaDB  TheSportsDB  football-data.org*  API-Football*  Sportmonks*  RSS
        * only when a free key is added as a repository secret
  └─ vite build ──► gh-pages branch ──► GitHub Pages (website + /data/*.json)

Website / Android app (React + TypeScript; Capacitor for Android)
  ├─ reads /data/*.json (cached on the device for offline use)
  └─ polls OpenLigaDB directly for live goals (keyless, CORS-enabled) while matches are live
```

- **One data model** (`src/core/model.ts`) for every provider. Each provider has its own adapter (`sync/providers/*`). Records keep the original provider ID next to the Halfspace ID.
- **Request manager** (`sync/http.ts`): per-provider rate limits, a daily quota with a reserve for live matches (saved between runs), a TTL disk cache so historical data isn't fetched again, ETag / If-Modified-Since, exponential backoff with jitter, in-flight de-duplication, a circuit breaker, and stale-if-error fallback.
- **Merge** (`sync/merge.ts`): the same fixture from two providers becomes one record. The most advanced status wins and the richer event list is kept.
- **Coverage registry**: each competition records, per provider, which of fixtures, results, live, events, lineups, statistics, standings, scorers, assists and history are available. The app only advertises those.

## Data providers & cost

| Provider | Key? | What it gives Halfspace | Cost |
|---|---|---|---|
| [openfootball](https://github.com/openfootball) | No | World Cups 1930–2026 (lineups, goals, cards), EURO, Club World Cup, 40+ leagues worldwide incl. Brazil, Argentina, MLS, Liga MX, J1, Egypt, Morocco. Community data, so some leagues lag. | Free, public domain |
| [OpenLigaDB](https://www.openligadb.de) | No | Live goals with scorers: Bundesliga, 2. BL, 3. Liga, DFB-Pokal, Frauen-Bundesliga, UCL | Free |
| [TheSportsDB](https://www.thesportsdb.com) | Public key `123` | League discovery for ~100 countries (men's and women's), small daily fixture sample | Free |
| [football-data.org](https://www.football-data.org) | **Free token** | Current season, delayed scores, official tables, top scorers + assists for 12 competitions | Free forever |
| [API-Football](https://www.api-football.com) | Free key (optional) | Confirmed transfers. Its free plan doesn't serve the current season. | Free plan, 100 req/day |
| [Sportmonks](https://www.sportmonks.com) | Free token (optional) | Danish Superliga and Scottish Premiership | Free plan |
| BBC Sport, The Guardian, ESPN RSS | No | Headlines and links | Free |
| GitHub Pages and Actions | – | Hosting, scheduled sync, APK builds | Free for public repos |

**Nothing needs a credit card.** No paid plan or trial is used anywhere. Optional paid upgrades (only if you decide to later): football-data.org tiers for more competitions and live scores, API-Football Pro for current-season global fixtures, Firebase is free but needs a Google account for server push.

## Add the free API keys (about 5 minutes)

1. **football-data.org** (recommended): register at https://www.football-data.org/client/register. The token arrives by email.
2. Optional: **API-Football** at https://dashboard.api-football.com/register → *Account → My Access* → copy the API key.
3. Optional: **Sportmonks** at https://my.sportmonks.com/register → *API → Tokens*.
4. In this repo, go to **Settings → Secrets and variables → Actions → New repository secret** and add `FOOTBALL_DATA_TOKEN` (and optionally `API_FOOTBALL_KEY`, `SPORTMONKS_TOKEN`).
5. **Actions → "Sync data & deploy website" → Run workflow.** The *Data sources* page in the app then shows the provider as "ok".

Keys exist only as GitHub secrets for the sync job. They never reach the website, the APK or git history. See `.env.example`.

## Install on Android

1. On your phone, open the [android-latest release](https://github.com/Kafish69/halfspace/releases/tag/android-latest) and download **Halfspace-debug.apk**.
2. Open it. If Android asks, allow your browser to *install unknown apps*.
3. Open Halfspace → *More → Settings* → turn on notifications.

Every push to `main` builds a new APK with a higher version number, and it installs over the old one. `Halfspace-release.aab` is the Play Store bundle; to publish it, sign it with your own key (see `.env.example`).

## iOS

Not built yet (the current scope is web + Android). The Capacitor setup supports it: on a Mac with Xcode, run `npx cap add ios && npx cap open ios`. Installing on an iPhone needs an Apple Developer account. A free Apple ID can sideload to your own phone for 7 days; TestFlight or the App Store needs the paid programme. In the meantime, the website installs on iPhone as a web app via *Share → Add to Home Screen*.

## Notifications: what works where

| | Website | Android app |
|---|---|---|
| Kick-off reminder (15 min) | while open | **even when closed** (scheduled with the OS) |
| Goals / HT / FT / red cards / postponed | while open | while the app is open |
| Server push when fully closed | needs Firebase Cloud Messaging + a small push worker (free tiers, needs a Google account). Not set up, because it requires your account. | same |

Alerts come only from data a provider has confirmed, are de-duplicated by key, follow quiet hours, and the first time a match is seen it never triggers alerts (so old events are never replayed).

## Develop locally

```bash
npm ci
OPENFOOTBALL_DIR=.cache/openfootball npx tsx sync/run.ts   # builds public/data
npm run dev                                                   # http://localhost:5173
npm test                                                      # unit tests
```

Android locally needs Android Studio and Node 24: `HS_OUT=dist-app npx vite build && npx cap sync android && npx cap open android`.

## Known limitations (honest list)

- **Live global scores**: no free, legitimate source offers real-time global coverage. Live goals are real-time for German competitions and the UCL (OpenLigaDB). With a football-data.org token, 12 major competitions are near-live (delayed). Many other leagues show fixtures and results from community data, which can lag.
- **Not available from any free source used**: player ratings, xG, momentum, shot maps, heat maps, possession and shot statistics, minutes played, assists outside football-data's competitions, managers, FIFA rankings, Golden Ball, transfer fees beyond what API-Football verifies, women's World Cup data. The screens for these are built and say what's missing.
- **Accounts**: preferences live on the device and sync through a code. A real account system needs a backend (for example Supabase's free tier); the store in `src/app/lib/store.ts` is the single place to plug it in.
- **Scheduled syncs**: GitHub pauses cron schedules after 60 days with no repo activity. Re-enable them from the Actions tab.
- Free hosting tiers are not guaranteed to stay free. Everything here can move to any static host.

## Brand

See [`docs/BRAND.md`](docs/BRAND.md).

## Licence

Code: MIT. Data belongs to its providers and is used under their terms (see the in-app *About* page).
