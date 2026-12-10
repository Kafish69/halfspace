/**
 * Halfspace sync — runs in GitHub Actions on a schedule (free for public repos).
 * Fetches every provider through the budgeted request manager, normalizes,
 * merges duplicates, and writes static JSON into public/data for the apps.
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { byFootballData, byId, byOpenfootball, CATALOG, type CatalogEntry } from '../src/core/catalog';
import type {
  Competition, CompetitionBundle, CompetitionSource, Coverage, Leaderboard, Match, NewsItem, ProviderStatus, SearchEntry, StandingTable, SyncMeta, TransferItem,
} from '../src/core/model';
import { NO_COVERAGE } from '../src/core/model';
import { computeTable, isPlayed, playerLeaderboards, teamLeaderboards } from '../src/core/stats';
import { addDays, finalScore, isoDate, playerKey, slug, teamKey } from '../src/core/util';
import { saveQuota, usage } from './http';
import * as FD from './providers/footballdata';
import * as OL from './providers/openligadb';
import { afConfigured, apiFootball, news as fetchNews, smConfigured, sportmonks, tsdbDay, tsdbDiscovery, type DiscoveredLeague } from './providers/extra';
import { convertMatch, discoverLeagues, OF_DIR, OF_REPOS, rawUrl, readJson } from './providers/openfootball';
import { buildAllTournaments, buildHistory, type TournamentBundle } from './tournaments';
import { aliasTeams, mergeLists, mergeMatch } from './merge';

const OUT = process.env.HALFSPACE_OUT || 'public/data';
const NOW = new Date().toISOString();
const TODAY = isoDate(new Date());
const started = Date.now();
const log = (...a: unknown[]) => console.log('[sync]', ...a);

function write(rel: string, data: unknown) {
  const p = join(OUT, rel);
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, JSON.stringify(data));
}

function ensureOpenfootball() {
  mkdirSync(OF_DIR, { recursive: true });
  for (const r of OF_REPOS) {
    const d = join(OF_DIR, r);
    try {
      if (existsSync(join(d, '.git'))) execSync(`git -C ${d} fetch -q --depth 1 origin && git -C ${d} reset -q --hard FETCH_HEAD`, { stdio: 'ignore', timeout: 120000 });
      else execSync(`git clone -q --depth 1 https://github.com/openfootball/${r}.git ${d}`, { stdio: 'ignore', timeout: 300000 });
    } catch (e) {
      log('openfootball clone/pull failed for', r, String(e).slice(0, 120));
    }
  }
}

// ---------- Competition assembly ----------
interface Work {
  entry: CatalogEntry;
  sources: CompetitionSource[];
  season: string;
  seasons: { season: string; matches: Match[]; provider: 'openfootball' }[];
  current: Match[];
  standings: StandingTable[];
  boards: Leaderboard[];
  emblem?: string;
}
const works = new Map<string, Work>();

const OF_COUNTRY: Record<string, [string, string, CatalogEntry['region']]> = {
  en: ['England', 'gb-eng', 'Europe'], es: ['Spain', 'es', 'Europe'], de: ['Germany', 'de', 'Europe'], it: ['Italy', 'it', 'Europe'], fr: ['France', 'fr', 'Europe'],
};

function entryFor(code: string, name: string): CatalogEntry {
  const known = byOpenfootball.get(code);
  if (known) return known;
  const [cc] = code.split('.');
  const c = OF_COUNTRY[cc];
  return { id: code, name: name.replace(/\s*\d{4}(\/\d{2,4})?$/, ''), country: c?.[0] ?? cc.toUpperCase(), cc: c?.[1] ?? cc, region: c?.[2] ?? 'Europe', of: code };
}

function work(entry: CatalogEntry): Work {
  if (!works.has(entry.id)) works.set(entry.id, { entry, sources: [], season: '', seasons: [], current: [], standings: [], boards: [] });
  return works.get(entry.id)!;
}

function coverageOf(ms: Match[], extra: Partial<Coverage> = {}): Coverage {
  return {
    ...NO_COVERAGE,
    fixtures: ms.length > 0,
    results: ms.some(isPlayed),
    events: ms.some((m) => m.events?.some((e) => e.type !== 'sub')),
    lineups: ms.some((m) => m.lineups),
    statistics: ms.some((m) => m.stats?.length),
    ...extra,
  };
}

function seasonLabel(s: string) {
  return s.replace(/^(\d{4})-(\d{2})$/, '$1/$2');
}

function loadOpenfootballLeagues() {
  const found = discoverLeagues();
  for (const [code, list] of found) {
    const recent = list.slice(0, 4);
    const first = readJson(recent[0].file);
    if (!first?.matches) continue;
    const entry = entryFor(code, String(first.name ?? code));
    const w = work(entry);
    for (const [i, s] of recent.entries()) {
      const raw = i === 0 ? first : readJson(s.file);
      if (!raw?.matches) continue;
      const ms: Match[] = (raw.matches as any[]).map((m, j) => convertMatch(m, j, { compId: entry.id, compName: entry.name, season: seasonLabel(s.season), tz: entry.tz, sourceUrl: rawUrl(s.file), updatedAt: NOW }));
      w.seasons.push({ season: seasonLabel(s.season), matches: ms, provider: 'openfootball' });
    }
    const cur = w.seasons[0];
    const playedDates = cur.matches.filter(isPlayed).map((m) => m.date).sort();
    w.sources.push({
      provider: 'openfootball', url: `https://github.com/openfootball/football.json`, seasons: w.seasons.map((x) => x.season),
      coverage: coverageOf(cur.matches, { standings: true, topScorers: cur.matches.some((m) => m.events?.length), history: w.seasons.length > 1 }),
      syncedAt: NOW, latestResult: playedDates[playedDates.length - 1],
      note: 'Community-maintained open data. Results are added by volunteers and can lag behind real time. Tables are calculated by Halfspace.',
    });
  }
  log('openfootball leagues:', found.size);
}

async function loadOpenLiga() {
  for (const e of CATALOG.filter((c) => c.oldb)) {
    try {
      const r = await OL.fetchLeague(e.oldb!, e.id, e.name, NOW);
      if (!r) continue;
      const w = work(e);
      w.sources.push({
        provider: 'openligadb', id: e.oldb, url: 'https://www.openligadb.de/', seasons: [r.season],
        coverage: { ...coverageOf(r.matches, { live: true, standings: r.standings.length > 0, topScorers: r.scorers.length > 0 }) },
        syncedAt: NOW, note: 'Community-run, keyless. Live goals with scorers; match clock not provided.',
      });
      (w as any).ol = r;
    } catch (err) {
      log('openligadb failed', e.oldb, String(err).slice(0, 120));
    }
  }
}

async function loadFootballData() {
  if (!FD.fdConfigured()) return;
  try {
    const comps = await FD.listCompetitions();
    const today = new Date();
    for (const c of comps) {
      const entry = byFootballData.get(c.code) ?? { id: `fd.${c.code}`, name: c.name, country: c.area?.name ?? 'World', region: 'International', fd: c.code } as CatalogEntry;
      const live = true;
      try {
        const r = await FD.competitionData(c.code, entry.id, entry.name, NOW, live);
        const w = work(entry);
        w.emblem ??= c.emblem;
        w.sources.push({
          provider: 'footballdata', id: c.code, url: `https://www.football-data.org/`, seasons: [String(r.season ?? today.getUTCFullYear())],
          coverage: coverageOf(r.matches, { live: true, standings: r.standings.length > 0, topScorers: r.scorers.length > 0, assists: r.scorers.some((s) => s.assists != null) }),
          syncedAt: NOW, note: 'Free plan: scores are delayed and in-match events are not included.',
        });
        (w as any).fd = r;
      } catch (err) {
        log('football-data comp failed', c.code, String(err).slice(0, 160));
      }
    }
  } catch (err) {
    log('football-data failed', String(err).slice(0, 200));
  }
}

function seasonStartYear(ms: Match[]): number {
  const d = ms.map((m) => m.date).sort()[0];
  return d ? +d.slice(0, 4) + (+d.slice(5, 7) >= 7 ? 0.5 : 0) : 0;
}

function assemble(): CompetitionBundle[] {
  const bundles: CompetitionBundle[] = [];
  for (const w of works.values()) {
    const fd = (w as any).fd as Awaited<ReturnType<typeof FD.competitionData>> | undefined;
    const ol = (w as any).ol as Awaited<ReturnType<typeof OL.fetchLeague>> | undefined;
    const of = w.seasons[0];
    // Decide the current season: the newest one any provider has.
    const candidates = [fd && { ms: fd.matches, p: 'fd' }, ol && { ms: ol.matches, p: 'ol' }, of && { ms: of.matches, p: 'of' }].filter(Boolean) as { ms: Match[]; p: string }[];
    if (!candidates.length) continue;
    const newest = Math.max(...candidates.map((c) => seasonStartYear(c.ms)));
    const inSeason = candidates.filter((c) => Math.abs(seasonStartYear(c.ms) - newest) < 0.6);
    const order = ['fd', 'ol', 'of'];
    inSeason.sort((a, b) => order.indexOf(a.p) - order.indexOf(b.p));
    let current: Match[] = inSeason[0].ms.map((m) => ({ ...m }));
    for (const c of inSeason.slice(1)) current = mergeLists(current, c.ms.map((m) => ({ ...m })));
    current.sort((a, b) => (a.kickoff ?? a.date + 'T12').localeCompare(b.kickoff ?? b.date + 'T12'));
    const seasonName = of && inSeason.some((c) => c.p === 'of') ? of.season : fd?.season ? `${fd.season}${fd.matches.some((m) => m.date.slice(0, 4) !== String(fd.season)) ? '/' + String(+fd.season + 1).slice(2) : ''}` : ol ? `${ol.season}/${String(+ol.season + 1).slice(2)}` : of?.season ?? '';

    // Standings: official provider tables first, otherwise computed.
    let standings: StandingTable[] = [];
    if (fd?.standings.length && inSeason.some((c) => c.p === 'fd')) standings = fd.standings;
    else if (ol?.standings.length && inSeason.some((c) => c.p === 'ol')) standings = ol.standings;
    else if (current.some(isPlayed) && w.entry.type !== 'cup') {
      const groups = [...new Set(current.filter((m) => m.group).map((m) => m.group!))];
      standings = groups.length
        ? groups.map((g) => computeTable(current.filter((m) => m.group === g), { group: g, source: 'openfootball' }))
        : [computeTable(current, { source: 'openfootball' }), computeTable(current, { kind: 'home', source: 'openfootball' }), computeTable(current, { kind: 'away', source: 'openfootball' })];
    }
    // Leaderboards: official scorer lists first, then counts from events.
    const boards: Leaderboard[] = [];
    if (fd?.scorers.length && inSeason.some((c) => c.p === 'fd')) {
      boards.push({ key: 'goals', label: 'Top scorers', source: 'footballdata', computed: false, rows: fd.scorers });
      const withA = fd.scorers.filter((s) => (s.assists ?? 0) > 0);
      if (withA.length) boards.push({ key: 'assists', label: 'Assists', source: 'footballdata', computed: false, method: 'Among the top-50 scorers list supplied by football-data.org; players outside that list are not included.', rows: [...withA].sort((a, b) => (b.assists ?? 0) - (a.assists ?? 0)).map((s) => ({ ...s, value: s.assists ?? 0, perMatch: s.appearances ? +((s.assists ?? 0) / s.appearances).toFixed(2) : undefined })) });
    } else if (ol?.scorers.length && inSeason.some((c) => c.p === 'ol')) {
      boards.push({ key: 'goals', label: 'Top scorers', source: 'openligadb', computed: false, rows: ol.scorers });
    }
    for (const b of playerLeaderboards(current, inSeason.some((c) => c.p === 'of') ? 'openfootball' : 'openligadb')) if (!boards.some((x) => x.key === b.key)) boards.push(b);

    const merged: Coverage = { ...NO_COVERAGE };
    for (const s of w.sources) for (const k of Object.keys(merged) as (keyof Coverage)[]) merged[k] ||= s.coverage[k];
    merged.standings ||= standings.length > 0;
    merged.topScorers ||= boards.some((b) => b.key === 'goals');
    merged.history ||= w.seasons.length > 1;
    const e = w.entry;
    const comp: Competition = {
      id: e.id, name: e.name, shortName: e.short, country: e.country, countryCode: e.cc, region: e.region, gender: e.gender ?? 'men',
      type: e.type ?? 'league', season: seasonName, emblem: w.emblem, sources: w.sources, coverage: merged,
    };
    bundles.push({
      competition: comp, season: seasonName, seasons: [...new Set([seasonName, ...w.seasons.map((s) => s.season)])],
      matches: current, standings, leaderboards: boards, teamLeaderboards: teamLeaderboards(current), generatedAt: NOW,
    });
    // Previous seasons (openfootball) for season comparisons and history pages.
    (comp as any)._previous = w.seasons.filter((s) => s.season !== seasonName);
  }
  return bundles;
}

function seasonSummary(season: string, ms: Match[], computedTable: boolean) {
  const played = ms.filter(isPlayed);
  const goals = played.reduce((s, m) => s + (finalScore(m.score)?.reduce((a, b) => a + b, 0) ?? 0), 0);
  const table = computedTable && played.length ? computeTable(ms, { source: 'openfootball' }) : null;
  const complete = ms.length > 0 && played.length === ms.length;
  const homeW = played.filter((m) => { const f = finalScore(m.score)!; return f[0] > f[1]; }).length;
  const draws = played.filter((m) => { const f = finalScore(m.score)!; return f[0] === f[1]; }).length;
  return {
    season, matches: ms.length, played: played.length, goals, goalsPerMatch: played.length ? +(goals / played.length).toFixed(2) : 0,
    homeWinPct: played.length ? Math.round((homeW / played.length) * 100) : 0, drawPct: played.length ? Math.round((draws / played.length) * 100) : 0,
    leader: table?.rows[0]?.team.name, leaderLabel: complete ? 'Top of calculated table' : 'Leader (incomplete data)', complete,
  };
}

// ---------- Players & teams ----------
interface PlayerAgg { id: string; name: string; teams: Set<string>; nation?: string; dob?: string; pos?: string; club?: string; number?: number; rows: Map<string, { comp: string; compId: string; season: string; apps: number; goals: number; pens: number; yellow: number; red: number; href: string }> }
const players = new Map<string, PlayerAgg>();
function pa(name: string) {
  const id = playerKey(name);
  if (!id) return null;
  if (!players.has(id)) players.set(id, { id, name, teams: new Set(), rows: new Map() });
  return players.get(id)!;
}
function collectPlayers(ms: Match[], comp: string, compId: string, season: string, href: string) {
  for (const m of ms) {
    if (!isPlayed(m)) continue;
    const touch = (name: string, team: string) => {
      const p = pa(name);
      if (!p) return null;
      p.teams.add(team);
      const k = compId + season;
      if (!p.rows.has(k)) p.rows.set(k, { comp, compId, season, apps: 0, goals: 0, pens: 0, yellow: 0, red: 0, href });
      return p.rows.get(k)!;
    };
    if (m.lineups) for (const side of ['home', 'away'] as const) {
      const team = side === 'home' ? m.home.name : m.away.name;
      for (const pl of m.lineups[side].starters) touch(pl.name, team)!.apps++;
      const on = new Set((m.events ?? []).filter((e) => e.type === 'sub' && e.side === side).map((e) => playerKey(e.player ?? '')));
      for (const pl of m.lineups[side].bench) if (on.has(playerKey(pl.name))) touch(pl.name, team)!.apps++;
    }
    for (const e of m.events ?? []) {
      if (!e.player || e.type === 'sub' || e.type === 'own-goal' || e.side === 'none') continue;
      const r = touch(e.player, e.side === 'home' ? m.home.name : m.away.name);
      if (!r) continue;
      if (e.type === 'goal' || e.type === 'penalty-goal') { r.goals++; if (e.type === 'penalty-goal') r.pens++; }
      else if (e.type === 'yellow') r.yellow++;
      else if (e.type === 'red' || e.type === 'second-yellow') r.red++;
    }
  }
}

interface TeamAgg { id: string; name: string; crest?: string; national: boolean; country?: string; comps: Map<string, { id: string; name: string; season: string; href: string }>; matches: { id: string; href: string; date: string; comp: string; home: string; away: string; hs?: number; as?: number; status: string; pen?: string }[]; venues: Map<string, number>; flag?: string; code?: string; confed?: string }
const teams = new Map<string, TeamAgg>();
function ta(t: { id: string; name: string; crest?: string }, national: boolean) {
  if (!teams.has(t.id)) teams.set(t.id, { id: t.id, name: t.name, crest: t.crest, national, comps: new Map(), matches: [], venues: new Map() });
  const x = teams.get(t.id)!;
  x.crest ??= t.crest;
  if (national) x.national = true;
  return x;
}
function collectTeams(ms: Match[], compName: string, compId: string, season: string, national: boolean, matchHref: (m: Match) => string, compHref: string, country?: string) {
  for (const m of ms) for (const [t, home] of [[m.home, true], [m.away, false]] as const) {
    if (/^(W|L)\d+$|^[123][A-L]$|^[123][A-L](\/[A-L])+$|winner|loser|tbd|runner-up/i.test(t.name)) continue;
    const x = ta(t, national);
    if (!national && country) x.country ??= country;
    x.comps.set(compId + season, { id: compId, name: compName, season, href: compHref });
    const f = finalScore(m.score);
    x.matches.push({ id: m.id, href: matchHref(m), date: m.date, comp: `${compName}`, home: m.home.name, away: m.away.name, hs: f?.[0], as: f?.[1], status: m.status, pen: m.score.pen ? `${m.score.pen[0]}-${m.score.pen[1]}` : undefined });
    if (home && m.venue) x.venues.set(m.venue, (x.venues.get(m.venue) ?? 0) + 1);
  }
}

// ---------- Main ----------
async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  ensureOpenfootball();
  loadOpenfootballLeagues();
  await loadOpenLiga();
  await loadFootballData();

  const bundles = assemble();
  log('competitions:', bundles.length);

  // Extra day feeds
  const extraMatches: Match[] = [];
  const transfers: TransferItem[] = [];
  const messages: Record<string, string | undefined> = {};
  if (afConfigured()) {
    const r = await apiFootball(TODAY, addDays(TODAY, 1), NOW);
    extraMatches.push(...r.matches);
    transfers.push(...r.transfers);
    messages.apifootball = r.message ?? `${r.matches.length} fixtures today/tomorrow, ${r.transfers.length} transfer records.`;
  }
  if (smConfigured()) {
    const r = await sportmonks(addDays(TODAY, -3), addDays(TODAY, 7), NOW);
    extraMatches.push(...r.matches);
    messages.sportmonks = r.message ?? `${r.matches.length} fixtures (free plan covers only the leagues its plan includes).`;
  }
  for (const d of [addDays(TODAY, -1), TODAY, addDays(TODAY, 1)]) extraMatches.push(...(await tsdbDay(d, NOW)));
  const disc = await tsdbDiscovery();
  messages.thesportsdb = disc.message ?? `${disc.leagues.length} leagues discovered across ${new Set(disc.leagues.map((l) => l.country)).size} countries; free key limits fixtures to a small daily sample.`;

  // Tournaments
  const tours = buildAllTournaments(NOW);
  log('tournament editions:', tours.length);
  const ns = await fetchNews();
  messages.rss = ns.failed.length ? `${ns.failed.length} feeds failed: ${ns.failed.join(', ').slice(0, 200)}` : `${ns.items.length} headlines from ${new Set(ns.items.map((i) => i.source)).size} publishers.`;

  // ---------- Write competitions ----------
  const compIndex: (Competition & { teams: number; matches: number; played: number; latest?: string })[] = [];
  const dayMap = new Map<string, Match[]>();
  const windowStart = addDays(TODAY, -10), windowEnd = addDays(TODAY, 21);
  const slim = (m: Match): Match => ({ ...m, lineups: undefined });
  const search: SearchEntry[] = [];

  for (const b of bundles) {
    const c = b.competition;
    const prev: { season: string; matches: Match[] }[] = (c as any)._previous ?? [];
    delete (c as any)._previous;
    const lineups = Object.fromEntries(b.matches.filter((m) => m.lineups).map((m) => [m.id, m.lineups]));
    const href = `/competition/${c.id}`;
    const summary = [seasonSummary(b.season, b.matches, true), ...prev.map((p) => seasonSummary(p.season, p.matches, true))];
    write(`comp/${c.id}.json`, { ...b, matches: b.matches.map(slim), seasonSummaries: summary, previousSeasons: prev.map((p) => p.season) });
    if (Object.keys(lineups).length) write(`comp/${c.id}.lineups.json`, lineups);
    for (const p of prev) {
      const groups = [...new Set(p.matches.filter((m) => m.group).map((m) => m.group!))];
      const standings = c.type === 'cup' ? [] : groups.length ? groups.map((g) => computeTable(p.matches.filter((m) => m.group === g), { group: g, source: 'openfootball' })) : [computeTable(p.matches, { source: 'openfootball' })];
      const pl = Object.fromEntries(p.matches.filter((m) => m.lineups).map((m) => [m.id, m.lineups]));
      write(`comp/${c.id}/${slug(p.season)}.json`, { competition: c, season: p.season, seasons: b.seasons, matches: p.matches.map(slim), standings, leaderboards: playerLeaderboards(p.matches, 'openfootball'), teamLeaderboards: teamLeaderboards(p.matches), generatedAt: NOW, seasonSummaries: summary, previousSeasons: [] });
      if (Object.keys(pl).length) write(`comp/${c.id}/${slug(p.season)}.lineups.json`, pl);
      collectPlayers(p.matches, c.name, c.id, p.season, `${href}?season=${slug(p.season)}`);
    }
    const played = b.matches.filter(isPlayed).map((m) => m.date).sort();
    compIndex.push({ ...c, teams: new Set(b.matches.flatMap((m) => [m.home.id, m.away.id])).size, matches: b.matches.length, played: played.length, latest: played[played.length - 1] });
    for (const m of b.matches) if (m.date >= windowStart && m.date <= windowEnd) dayMap.set(m.date, [...(dayMap.get(m.date) ?? []), slim(m)]);
    collectPlayers(b.matches, c.name, c.id, b.season, href);
    collectTeams(b.matches, c.name, c.id, b.season, false, (m) => `/match/${c.id}/${slug(b.season)}/${m.id}`, href, c.country);
    search.push({ t: 'competition', id: c.id, name: c.name, sub: `${c.country} · ${b.season}`, href, alt: [c.shortName ?? '', c.country] });
  }

  // Extra (provider-day) matches: dedupe against competition matches and between themselves.
  for (const m of extraMatches) {
    if (m.date < windowStart || m.date > windowEnd) continue;
    const list = dayMap.get(m.date) ?? [];
    aliasTeams(list, [m]);
    const i = list.findIndex((x) => x.home.id === m.home.id && x.away.id === m.away.id);
    if (i >= 0) list[i] = mergeMatch(list[i], m);
    else list.push(m);
    dayMap.set(m.date, list);
  }

  // ---------- Tournaments ----------
  const tIndex: Record<string, { id: string; name: string; editions: unknown[] }> = {};
  for (const t of tours) {
    const id = t.tournamentId;
    write(`tournament/${id}/${t.edition.year}.json`, t);
    (tIndex[id] ??= { id, name: t.edition.name.replace(/\s\d{4}$/, ''), editions: [] }).editions.push({ ...t.edition, stage: t.stage, format: t.format });
    const href = `/tournament/${id}/${t.edition.year}`;
    const national = id !== 'fifa.cwc';
    collectPlayers(t.matches, t.edition.name, id, String(t.edition.year), href);
    collectTeams(t.matches, t.edition.name, id, String(t.edition.year), national, (m) => `/match/t.${id}/${t.edition.year}/${m.id}`, href);
    for (const tm of t.teams) {
      const x = teams.get(tm.id);
      if (x) { x.flag ??= tm.flag; x.code ??= tm.code; x.confed ??= tm.confed; }
    }
    for (const s of t.squads ?? []) for (const p of s.players) {
      const a = pa(p.name);
      if (!a) continue;
      a.nation ??= s.team; a.dob ??= p.dob; a.pos ??= p.pos; a.club ??= p.club; a.number ??= p.number;
    }
    for (const m of t.matches) if (m.date >= windowStart && m.date <= windowEnd) dayMap.set(m.date, [...(dayMap.get(m.date) ?? []), slim(m)]);
    for (const st of t.stadiums) search.push({ t: 'stadium', id: slug(st.name), name: st.name, sub: `${st.city} · ${t.edition.name}`, href });
    search.push({ t: 'tournament', id: `${id}-${t.edition.year}`, name: t.edition.name, sub: t.edition.hosts.join(', ') || 'Tournament', href });
  }
  for (const id of Object.keys(tIndex)) write(`tournament/${id}/history.json`, buildHistory(id, tours));
  write('tournaments.json', Object.values(tIndex));

  // ---------- Days ----------
  const days: { date: string; count: number }[] = [];
  for (const [d, list] of [...dayMap.entries()].sort()) {
    list.sort((a, b) => (a.kickoff ?? a.date + 'T23').localeCompare(b.kickoff ?? b.date + 'T23'));
    write(`days/${d}.json`, list);
    days.push({ date: d, count: list.length });
  }

  // ---------- Players / teams ----------
  const playerShards = new Map<string, unknown[]>();
  for (const p of players.values()) {
    const rows = [...p.rows.values()].sort((a, b) => b.season.localeCompare(a.season));
    if (!rows.some((r) => r.apps || r.goals || r.yellow || r.red) && !p.nation) continue;
    const shard = p.id.slice(0, 2);
    playerShards.set(shard, [...(playerShards.get(shard) ?? []), { id: p.id, name: p.name, teams: [...p.teams], nation: p.nation, dob: p.dob, pos: p.pos, club: p.club, number: p.number, rows }]);
    search.push({ t: 'player', id: p.id, name: p.name, sub: [p.nation, p.club ?? [...p.teams][0]].filter(Boolean).join(' · '), href: `/player/${p.id}` });
  }
  for (const [k, v] of playerShards) write(`players/${k}.json`, v);
  for (const t of teams.values()) {
    t.matches.sort((a, b) => b.date.localeCompare(a.date));
    const venue = [...t.venues.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    write(`teams/${t.id}.json`, { id: t.id, name: t.name, crest: t.crest, national: t.national, flag: t.flag, code: t.code, confed: t.confed, country: t.country, venue, competitions: [...t.comps.values()], matches: t.matches.slice(0, 400) });
    search.push({ t: t.national ? 'nation' : 'team', id: t.id, name: t.name, sub: t.national ? [t.confed, 'National team'].filter(Boolean).join(' · ') : [t.country, [...t.comps.values()][0]?.name].filter(Boolean).join(' · '), href: `/team/${t.id}` });
  }
  // Referees ("managers" are not in any free dataset; we say so in the UI).
  const refs = new Set<string>();
  for (const b of bundles) for (const m of b.matches) if (m.referee) refs.add(m.referee);

  // ---------- Discovery & coverage ----------
  const discovered = disc.leagues.map((l) => ({ ...l, linked: bundles.find((b) => b.competition.sources.some((s) => s.provider === 'thesportsdb' && s.id === l.id) || (byId.get(b.competition.id)?.tsdb === l.id))?.competition.id }));
  write('discovery.json', discovered);
  for (const l of discovered) if (!l.linked) search.push({ t: 'competition', id: `tsdb.${l.id}`, name: l.name, sub: `${l.country} · listed by TheSportsDB`, href: `/explore?league=tsdb.${l.id}` });
  compIndex.sort((a, b) => (byId.get(a.id)?.tier ?? 9) - (byId.get(b.id)?.tier ?? 9) || a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
  write('competitions.json', compIndex);
  write('news.json', ns.items);
  write('transfers.json', transfers.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')));
  write('search.json', dedupeSearch(search));
  write('days.json', days);

  const providers: ProviderStatus[] = [
    pstat('openfootball', 'openfootball (public domain)', 'https://github.com/openfootball', false, true, 'Git clone — no request quota', `${bundles.filter((b) => b.competition.sources.some((s) => s.provider === 'openfootball')).length} competitions, ${tours.length} tournament editions.`),
    pstat('openligadb', 'OpenLigaDB', 'https://www.openligadb.de', false, true, 'No published quota (be gentle)', undefined),
    pstat('thesportsdb', 'TheSportsDB (free key)', 'https://www.thesportsdb.com', false, true, '30 requests/minute', messages.thesportsdb),
    pstat('footballdata', 'football-data.org', 'https://www.football-data.org', true, FD.fdConfigured(), '10 requests/minute', FD.fdConfigured() ? undefined : 'Add a free token as the FOOTBALL_DATA_TOKEN repository secret to unlock 12 competitions.'),
    pstat('apifootball', 'API-Football', 'https://www.api-football.com', true, afConfigured(), '100 requests/day (20 kept for live)', afConfigured() ? messages.apifootball : 'Optional. Free plan covers past seasons; add API_FOOTBALL_KEY to enable.'),
    pstat('sportmonks', 'Sportmonks', 'https://www.sportmonks.com', true, smConfigured(), 'Free plan: Danish Superliga + Scottish Premiership', smConfigured() ? messages.sportmonks : 'Optional. Add SPORTMONKS_TOKEN to enable.'),
    pstat('rss', 'Publisher RSS feeds', 'https://www.bbc.co.uk/sport/football', false, true, 'Polite polling (20 min cache)', messages.rss),
  ];
  const meta: SyncMeta & { refereeCount: number; windows: { from: string; to: string } } = {
    generatedAt: NOW, durationMs: Date.now() - started, providers, competitions: bundles.length,
    matches: bundles.reduce((s, b) => s + b.matches.length, 0) + tours.reduce((s, t) => s + t.matches.length, 0), days: days.map((d) => d.date), refereeCount: refs.size,
    windows: { from: windowStart, to: windowEnd },
  };
  write('meta.json', meta);
  saveQuota();
  log('done in', Math.round((Date.now() - started) / 1000), 's;', JSON.stringify(usage));
}

function pstat(id: ProviderStatus['id'], name: string, website: string, requiresKey: boolean, configured: boolean, quota: string, message?: string): ProviderStatus {
  const u = usage[id];
  const status: ProviderStatus['status'] = !configured ? 'not-configured' : u?.errors && !u.lastSuccess && !u.cacheHits ? 'error' : u?.errors ? 'partial' : 'ok';
  return { id, name, website, requiresKey, configured, status, requestsUsed: u?.requests ?? 0, quota, lastSuccess: u?.lastSuccess ?? (configured && id === 'openfootball' ? NOW : undefined), message: message ?? (u?.lastError ? `Last error: ${u.lastError}` : undefined) };
}

function dedupeSearch(list: SearchEntry[]) {
  const seen = new Set<string>();
  return list.filter((e) => {
    const k = e.t + e.href;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

export { teamKey };
