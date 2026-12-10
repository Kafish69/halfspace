/**
 * Optional providers. Each one only runs when its key is present, and records
 * exactly what the plan allowed, so the coverage registry stays honest.
 */
import type { Match, MatchStatus, NewsItem, TransferItem } from '../../src/core/model';
import { hash, prettyPerson, teamKey } from '../../src/core/util';
import { get, isFresh, peek, QuotaError, remainingQuota } from '../http';
import { XMLParser } from 'fast-xml-parser';

// ---------------- API-Football (api-sports.io) ----------------
const AF = 'https://v3.football.api-sports.io';
const afKey = () => process.env.API_FOOTBALL_KEY || '';
export const afConfigured = () => !!afKey();
const afh = () => ({ 'x-apisports-key': afKey() });

const AF_STATUS: Record<string, MatchStatus> = {
  TBD: 'SCHEDULED', NS: 'SCHEDULED', '1H': 'LIVE', HT: 'HT', '2H': 'LIVE', ET: 'LIVE', BT: 'LIVE', P: 'LIVE', SUSP: 'SUSPENDED', INT: 'SUSPENDED',
  FT: 'FT', AET: 'AET', PEN: 'PEN', PST: 'POSTPONED', CANC: 'CANCELLED', ABD: 'CANCELLED', AWD: 'FT', WO: 'FT', LIVE: 'LIVE',
};

export interface AfResult { matches: Match[]; transfers: TransferItem[]; message?: string; planBlocked?: boolean }

function afConvert(f: any, now: string): Match {
  const st = AF_STATUS[f.fixture?.status?.short] ?? 'UNKNOWN';
  const p = (x: any): [number, number] | null => (x && x.home != null && x.away != null ? [x.home, x.away] : null);
  const ft = p(f.score?.fulltime) ?? (st === 'LIVE' || st === 'HT' ? p(f.goals) : null);
  const ext = p(f.score?.extratime);
  return {
    id: `af-${f.fixture.id}`,
    compId: `af.${f.league.id}`,
    compName: f.league.name,
    season: String(f.league.season),
    round: f.league.round,
    date: String(f.fixture.date).slice(0, 10),
    kickoff: new Date(f.fixture.date).toISOString(),
    status: st,
    minute: f.fixture.status?.elapsed ? `${f.fixture.status.elapsed}'` : undefined,
    home: { id: teamKey(f.teams.home.name), name: f.teams.home.name, crest: f.teams.home.logo },
    away: { id: teamKey(f.teams.away.name), name: f.teams.away.name, crest: f.teams.away.logo },
    score: { ft, ht: p(f.score?.halftime), et: ft && ext ? [ft[0] + ext[0], ft[1] + ext[1]] : null, pen: p(f.score?.penalty) },
    venue: f.fixture.venue?.name ?? undefined,
    city: f.fixture.venue?.city ?? undefined,
    referee: f.fixture.referee ?? undefined,
    sources: [{ provider: 'apifootball', id: String(f.fixture.id) }],
    updatedAt: now,
  };
}

// Clubs whose transfer lists we rotate through (API-Football team ids), two per day to protect the budget.
const TRANSFER_CLUBS = [541, 529, 50, 33, 40, 42, 49, 157, 85, 496, 505, 489, 165, 530, 47, 492];

export async function apiFootball(today: string, tomorrow: string, now: string): Promise<AfResult> {
  const out: AfResult = { matches: [], transfers: [] };
  const errs = (r: any) => (r?.errors && (Array.isArray(r.errors) ? r.errors.length : Object.keys(r.errors).length) ? JSON.stringify(r.errors) : '');
  try {
    const day = await get<any>('apifootball', `${AF}/fixtures?date=${today}`, { ttl: 90 * 60, headers: afh() });
    const e = errs(day);
    if (e) {
      out.message = `API-Football refused today's fixtures: ${e.slice(0, 160)}`;
      out.planBlocked = /plan|season/i.test(e);
      return out;
    }
    out.matches.push(...(day.response ?? []).map((f: any) => afConvert(f, now)));
    if (out.matches.some((m) => m.status === 'LIVE' || m.status === 'HT')) {
      const live = await get<any>('apifootball', `${AF}/fixtures?live=all`, { ttl: 10 * 60, headers: afh(), priority: 'live' }).catch(() => null);
      for (const f of live?.response ?? []) {
        const m = afConvert(f, now);
        const i = out.matches.findIndex((x) => x.id === m.id);
        if (i >= 0) out.matches[i] = m; else out.matches.push(m);
      }
    }
    const tm = await get<any>('apifootball', `${AF}/fixtures?date=${tomorrow}`, { ttl: 6 * 3600, headers: afh() }).catch(() => null);
    out.matches.push(...(tm?.response ?? []).map((f: any) => afConvert(f, now)));
    if (remainingQuota('apifootball') > 40) {
      const dayN = Math.floor(Date.now() / 86400000);
      for (const id of [TRANSFER_CLUBS[(dayN * 2) % TRANSFER_CLUBS.length], TRANSFER_CLUBS[(dayN * 2 + 1) % TRANSFER_CLUBS.length]]) {
        const tr = await get<any>('apifootball', `${AF}/transfers?team=${id}`, { ttl: 7 * 86400, headers: afh() }).catch(() => null);
        for (const p of tr?.response ?? []) {
          for (const t of (p.transfers ?? []).slice(0, 8)) {
            const typ = String(t.type ?? '');
            const fee = /€|\$|£|\d+\s*M/i.test(typ) ? typ : undefined;
            out.transfers.push({
              id: `af-${p.player?.id}-${t.date}`, player: p.player?.name, from: t.teams?.out?.name, to: t.teams?.in?.name, date: t.date,
              type: /loan/i.test(typ) ? 'loan' : /free/i.test(typ) ? 'free' : /back from loan|return/i.test(typ) ? 'end-of-loan' : fee ? 'permanent' : 'unknown',
              fee, status: 'confirmed', source: 'API-Football', url: 'https://www.api-football.com/',
            });
          }
        }
      }
    }
  } catch (e) {
    out.message = e instanceof QuotaError ? 'Daily request budget reached; using cached data.' : String((e as Error).message).slice(0, 200);
  }
  return out;
}

// ---------------- Sportmonks (free plan: Danish Superliga, Scottish Premiership) ----------------
const SM = 'https://api.sportmonks.com/v3/football';
const smKey = () => process.env.SPORTMONKS_TOKEN || '';
export const smConfigured = () => !!smKey();

const SM_STATE: Record<string, MatchStatus> = {
  NS: 'SCHEDULED', INPLAY_1ST_HALF: 'LIVE', HT: 'HT', INPLAY_2ND_HALF: 'LIVE', INPLAY_ET: 'LIVE', INPLAY_PENALTIES: 'LIVE', BREAK: 'LIVE',
  FT: 'FT', AET: 'AET', FT_PEN: 'PEN', POSTPONED: 'POSTPONED', CANCELLED: 'CANCELLED', SUSPENDED: 'SUSPENDED', ABANDONED: 'CANCELLED', DELAYED: 'SCHEDULED', TBA: 'SCHEDULED', WO: 'FT', AWARDED: 'FT',
};

export async function sportmonks(from: string, to: string, now: string): Promise<{ matches: Match[]; message?: string }> {
  try {
    const url = `${SM}/fixtures/between/${from}/${to}?api_token=${smKey()}&include=participants;scores;league;state&per_page=50`;
    const r = await get<any>('sportmonks', url, { ttl: 15 * 60 });
    const matches: Match[] = (r.data ?? []).map((f: any) => {
      const home = f.participants?.find((p: any) => p.meta?.location === 'home') ?? {};
      const away = f.participants?.find((p: any) => p.meta?.location === 'away') ?? {};
      const cur = (desc: string) => {
        const h = f.scores?.find((s: any) => s.description === desc && s.score?.participant === 'home')?.score?.goals;
        const a = f.scores?.find((s: any) => s.description === desc && s.score?.participant === 'away')?.score?.goals;
        return h != null && a != null ? ([h, a] as [number, number]) : null;
      };
      const st = SM_STATE[f.state?.developer_name ?? f.state?.state] ?? 'UNKNOWN';
      return {
        id: `sm-${f.id}`, compId: `sm.${f.league_id}`, compName: f.league?.name ?? 'League', date: String(f.starting_at).slice(0, 10),
        kickoff: f.starting_at_timestamp ? new Date(f.starting_at_timestamp * 1000).toISOString() : null, status: st,
        home: { id: teamKey(home.name ?? 'Home'), name: home.name ?? 'Home', crest: home.image_path },
        away: { id: teamKey(away.name ?? 'Away'), name: away.name ?? 'Away', crest: away.image_path },
        score: { ft: st === 'SCHEDULED' ? null : cur('CURRENT'), ht: cur('1ST_HALF') },
        sources: [{ provider: 'sportmonks', id: String(f.id) }], updatedAt: now,
      } as Match;
    });
    return { matches };
  } catch (e) {
    return { matches: [], message: String((e as Error).message).slice(0, 200) };
  }
}

// ---------------- TheSportsDB (free public key "123") ----------------
const TS = 'https://www.thesportsdb.com/api/v1/json/123';

/** Countries queried for competition discovery (league lists come from the provider, not from us). */
export const DISCOVERY_COUNTRIES = [
  'England', 'Scotland', 'Wales', 'Northern Ireland', 'Ireland', 'Spain', 'Germany', 'Italy', 'France', 'Netherlands', 'Portugal', 'Belgium', 'Turkey',
  'Greece', 'Austria', 'Switzerland', 'Denmark', 'Sweden', 'Norway', 'Finland', 'Iceland', 'Poland', 'Czech Republic', 'Slovakia', 'Hungary', 'Romania',
  'Bulgaria', 'Serbia', 'Croatia', 'Slovenia', 'Bosnia-Herzegovina', 'Ukraine', 'Russia', 'Israel', 'Cyprus', 'Kazakhstan', 'Azerbaijan', 'Georgia',
  'Brazil', 'Argentina', 'Uruguay', 'Chile', 'Colombia', 'Ecuador', 'Paraguay', 'Peru', 'Bolivia', 'Venezuela',
  'USA', 'Mexico', 'Canada', 'Costa Rica', 'Honduras', 'Guatemala', 'Jamaica', 'El Salvador', 'Panama',
  'Saudi Arabia', 'United Arab Emirates', 'Qatar', 'Iran', 'Iraq', 'Japan', 'South Korea', 'China', 'India', 'Indonesia', 'Thailand', 'Vietnam',
  'Malaysia', 'Singapore', 'Australia', 'New Zealand', 'Uzbekistan', 'Kuwait', 'Bahrain', 'Oman', 'Jordan', 'Pakistan', 'Bangladesh',
  'Egypt', 'South Africa', 'Morocco', 'Tunisia', 'Nigeria', 'Algeria', 'Ghana', 'Kenya', 'Cameroon', 'Senegal', 'Ivory Coast', 'Tanzania', 'Uganda', 'Zambia', 'DR Congo',
  'World',
];

export interface DiscoveredLeague { id: string; name: string; alt?: string; country: string; gender: string; season?: string; badge?: string; formed?: string; website?: string }

export async function tsdbDiscovery(): Promise<{ leagues: DiscoveredLeague[]; message?: string }> {
  // League lists change rarely: each country is refreshed weekly, at most 20 lookups per run,
  // so the free key's rate limit is never hit and the rest of the run stays fast.
  const leagues: DiscoveredLeague[] = [];
  const TTL = 7 * 86400;
  let budget = 20, failures = 0, pending = 0;
  for (const c of DISCOVERY_COUNTRIES) {
    const url = `${TS}/search_all_leagues.php?c=${encodeURIComponent(c)}&s=Soccer`;
    let r: any = null;
    if (isFresh(url, TTL) || budget <= 0) {
      r = peek<any>(url);
      if (!r && budget <= 0) pending++;
    } else {
      budget--;
      try { r = await get<any>('thesportsdb', url, { ttl: TTL, retries: 1 }); } catch { failures++; r = peek<any>(url); }
    }
    for (const l of r?.countries ?? r?.leagues ?? []) {
      leagues.push({ id: l.idLeague, name: l.strLeague, alt: l.strLeagueAlternate || undefined, country: l.strCountry || c, gender: l.strGender || 'Male', season: l.strCurrentSeason || undefined, badge: l.strBadge || undefined, formed: l.intFormedYear || undefined, website: l.strWebsite || undefined });
    }
  }
  const notes = [failures ? `${failures} lookups failed this run` : '', pending ? `${pending} countries queued for the next runs` : ''].filter(Boolean).join('; ');
  return { leagues, message: notes ? notes + '.' : undefined };
}

export async function tsdbDay(date: string, now: string): Promise<Match[]> {
  try {
    const r = await get<any>('thesportsdb', `${TS}/eventsday.php?d=${date}&s=Soccer`, { ttl: 15 * 60 });
    return (r.events ?? []).map((e: any): Match => {
      const hs = e.intHomeScore, as = e.intAwayScore;
      const fin = /^(FT|AET|PEN|Match Finished)$/i.test(e.strStatus ?? '');
      const st: MatchStatus = e.strPostponed === 'yes' ? 'POSTPONED' : fin ? (e.strStatus === 'AET' ? 'AET' : e.strStatus === 'PEN' ? 'PEN' : 'FT') : /NS|Not Started/i.test(e.strStatus ?? 'NS') ? 'SCHEDULED' : /HT/i.test(e.strStatus) ? 'HT' : /1H|2H|ET|LIVE/i.test(e.strStatus) ? 'LIVE' : 'UNKNOWN';
      return {
        id: `tsdb-${e.idEvent}`, compId: `tsdb.${e.idLeague}`, compName: e.strLeague, season: e.strSeason, round: e.intRound && e.intRound !== '0' ? `Round ${e.intRound}` : undefined,
        date: e.dateEvent, kickoff: e.strTimestamp ? new Date(e.strTimestamp + (e.strTimestamp.endsWith('Z') ? '' : 'Z')).toISOString() : null, status: st,
        home: { id: teamKey(e.strHomeTeam), name: e.strHomeTeam, crest: e.strHomeTeamBadge ? e.strHomeTeamBadge + '/tiny' : undefined },
        away: { id: teamKey(e.strAwayTeam), name: e.strAwayTeam, crest: e.strAwayTeamBadge ? e.strAwayTeamBadge + '/tiny' : undefined },
        score: { ft: hs != null && as != null && hs !== '' && st !== 'SCHEDULED' ? [+hs, +as] : null },
        venue: e.strVenue || undefined, city: e.strCity || undefined, attendance: e.intSpectators ? +e.intSpectators : undefined,
        sources: [{ provider: 'thesportsdb', id: e.idEvent, url: `https://www.thesportsdb.com/event/${e.idEvent}` }], updatedAt: now,
      };
    });
  } catch { return []; }
}

// ---------------- News via publishers' public RSS feeds (headlines + links only) ----------------
export const FEEDS: { url: string; source: string; cats: string[] }[] = [
  { url: 'https://feeds.bbci.co.uk/sport/football/rss.xml', source: 'BBC Sport', cats: ['global'] },
  { url: 'https://feeds.bbci.co.uk/sport/football/european/rss.xml', source: 'BBC Sport', cats: ['europe'] },
  { url: 'https://feeds.bbci.co.uk/sport/football/womens/rss.xml', source: 'BBC Sport', cats: ['women'] },
  { url: 'https://www.theguardian.com/football/rss', source: 'The Guardian', cats: ['global'] },
  { url: 'https://www.theguardian.com/football/transfer-window/rss', source: 'The Guardian', cats: ['transfers'] },
  { url: 'https://www.theguardian.com/football/womensfootball/rss', source: 'The Guardian', cats: ['women'] },
  { url: 'https://www.theguardian.com/football/championsleague/rss', source: 'The Guardian', cats: ['champions-league', 'europe'] },
  { url: 'https://www.theguardian.com/football/world-cup-2026/rss', source: 'The Guardian', cats: ['world-cup', 'international'] },
  { url: 'https://www.theguardian.com/football/mls/rss', source: 'The Guardian', cats: ['north-america'] },
  { url: 'https://www.espn.com/espn/rss/soccer/news', source: 'ESPN', cats: ['global'] },
];

const KEYWORDS: [string, RegExp][] = [
  ['transfers', /\btransfer|signs?\b|signing|joins?\b|loan\b|bid\b|deal\b|contract/i],
  ['world-cup', /world cup/i],
  ['champions-league', /champions league/i],
  ['women', /\bwomen|wsl\b|lionesses|nwsl/i],
  ['international', /national team|friendl(y|ies)|qualif|nations league|euro 20\d\d|copa am[eé]rica|afcon|asian cup|gold cup/i],
  ['africa', /\bafrica|afcon|caf\b|egypt|nigeria|morocco|senegal|ghana/i],
  ['asia', /\basia|saudi|j-?league|k-?league|\bafc\b|qatar|japan|korea|india|china/i],
  ['south-america', /brazil|argentin|libertadores|uruguay|colombia|chile|sudamericana|conmebol/i],
  ['north-america', /\bmls\b|liga mx|mexico|concacaf|usmnt|canada/i],
  ['europe', /premier league|la ?liga|bundesliga|serie a|ligue 1|eredivisie|europa league|conference league|uefa/i],
];

export async function news(): Promise<{ items: NewsItem[]; failed: string[] }> {
  const parser = new XMLParser({ ignoreAttributes: false });
  const items = new Map<string, NewsItem>();
  const failed: string[] = [];
  for (const f of FEEDS) {
    try {
      const xml = await get<string>('rss', f.url, { ttl: 20 * 60, as: 'text', retries: 1 });
      const doc = parser.parse(xml);
      const list = doc?.rss?.channel?.item ?? doc?.feed?.entry ?? [];
      for (const it of (Array.isArray(list) ? list : [list]).slice(0, 40)) {
        const title = String(it.title?.['#text'] ?? it.title ?? '').trim();
        const url = String(it.link?.['@_href'] ?? it.link ?? it.guid?.['#text'] ?? '').trim();
        if (!title || !/^https?:/.test(url)) continue;
        const date = it.pubDate ?? it.updated ?? it['dc:date'];
        const descRaw = String(it.description ?? it.summary ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const cats = new Set(f.cats);
        for (const [c, re] of KEYWORDS) if (re.test(title)) cats.add(c);
        const key = url.split('?')[0];
        const prev = items.get(key);
        if (prev) { f.cats.forEach((c) => prev.categories.push(c)); continue; }
        items.set(key, {
          id: hash(key), title: decode(title), url, source: f.source,
          publishedAt: date ? new Date(date).toISOString() : new Date().toISOString(),
          categories: [...cats],
          // Publisher's own one-line standfirst, cut short; the full article stays on the publisher's site.
          summary: descRaw ? decode(descRaw).slice(0, 180) + (descRaw.length > 180 ? '…' : '') : undefined,
        });
      }
    } catch {
      failed.push(f.source + ' ' + f.url);
    }
  }
  const all = [...items.values()].filter((i) => !isNaN(Date.parse(i.publishedAt))).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  all.forEach((i) => (i.categories = [...new Set(i.categories)]));
  return { items: all.slice(0, 400), failed };
}

function decode(s: string) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n));
}

export const _test = { afConvert, prettyPerson };
