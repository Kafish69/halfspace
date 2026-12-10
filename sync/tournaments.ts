/** World Cup / EURO / Club World Cup centres built from openfootball tournament datasets. */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Leaderboard, Match, StandingTable, TeamRef } from '../src/core/model';
import { computeTable, isPlayed, playerLeaderboards, teamLeaderboards } from '../src/core/stats';
import { finalScore, teamKey, winnerSide } from '../src/core/util';
import { convertMatch, OF_DIR, rawUrl, readJson, team } from './providers/openfootball';

/** Historical facts that are not in the dataset files (host nations). Stable and public. */
const HOSTS: Record<string, Record<string, string[]>> = {
  'fifa.wc': {
    1930: ['Uruguay'], 1934: ['Italy'], 1938: ['France'], 1950: ['Brazil'], 1954: ['Switzerland'], 1958: ['Sweden'], 1962: ['Chile'],
    1966: ['England'], 1970: ['Mexico'], 1974: ['West Germany'], 1978: ['Argentina'], 1982: ['Spain'], 1986: ['Mexico'], 1990: ['Italy'],
    1994: ['United States'], 1998: ['France'], 2002: ['South Korea', 'Japan'], 2006: ['Germany'], 2010: ['South Africa'], 2014: ['Brazil'],
    2018: ['Russia'], 2022: ['Qatar'], 2026: ['Canada', 'Mexico', 'United States'],
  },
  'uefa.euro': { 2020: ['Pan-European (11 host cities)'], 2024: ['Germany'], 2028: ['England', 'Scotland', 'Wales', 'Republic of Ireland'] },
  'fifa.cwc': { 2025: ['United States'] },
};

export interface Edition {
  year: number;
  name: string;
  hosts: string[];
  start?: string;
  end?: string;
  teams: number;
  matches: number;
  played: number;
  goals: number;
  winner?: string;
  runnerUp?: string;
  third?: string;
  fourth?: string;
  topScorers?: { player: string; team?: string; goals: number }[];
  finalScore?: string;
  status: 'complete' | 'in-progress' | 'upcoming';
  hasLineups: boolean;
  hasEvents: boolean;
}

export interface TournamentBundle {
  tournamentId: string;
  edition: Edition;
  stage: string;
  format: string;
  teams: (TeamRef & { group?: string; confed?: string; flag?: string })[];
  stadiums: { name: string; city: string; capacity?: number; country?: string }[];
  groups: { name: string; table: StandingTable; matchIds: string[] }[];
  knockout: { round: string; matchIds: string[] }[];
  otherRounds: { round: string; matchIds: string[] }[];
  matches: Match[];
  leaderboards: Leaderboard[];
  teamLeaders: { key: string; label: string; rows: { team: TeamRef; value: number }[] }[];
  attendance?: { total: number; average: number; matches: number; top: { matchId: string; value: number }[] };
  squads?: { team: string; players: { name: string; number?: number; pos?: string; club?: string; dob?: string }[] }[];
  qualifiers?: { name: string; matches: Match[] };
  source: { provider: 'openfootball'; url: string };
  generatedAt: string;
}

const KO = [/round of 32/i, /round of 16|eighth/i, /quarter/i, /semi/i, /third|bronze|3rd/i, /^final$/i];
const koIndex = (r: string) => KO.findIndex((re) => re.test(r.trim()));

function tournamentFiles(tid: string): { year: number; dir: string; file: string }[] {
  const repo = tid === 'uefa.euro' ? 'euro.json' : 'worldcup.json';
  const base = join(OF_DIR, repo);
  if (!existsSync(base)) return [];
  const out: { year: number; dir: string; file: string }[] = [];
  for (const y of readdirSync(base).filter((d) => /^\d{4}$/.test(d))) {
    const dir = join(base, y);
    const files = readdirSync(dir);
    let file: string | undefined;
    if (tid === 'fifa.wc') file = files.includes('worldcup-full.json') ? 'worldcup-full.json' : files.includes('worldcup.json') ? 'worldcup.json' : undefined;
    else if (tid === 'fifa.cwc') file = files.find((f) => /^clubworldcup(-full)?\.json$/.test(f) && f.includes('full')) ?? files.find((f) => f === 'clubworldcup.json');
    else if (tid === 'uefa.euro') file = files.includes('euro-full.json') ? 'euro-full.json' : files.includes('euro.json') ? 'euro.json' : undefined;
    if (file) out.push({ year: +y, dir, file: join(dir, file) });
  }
  return out.sort((a, b) => a.year - b.year);
}

export function buildTournament(tid: string, name: string, year: number, dir: string, file: string, now: string): TournamentBundle | null {
  const raw = readJson(file);
  if (!raw?.matches?.length) return null;
  const tf = readJson(join(dir, 'worldcup.teams.json')) as any;
  const teamsFile: any[] = Array.isArray(tf) ? tf : Array.isArray(tf?.teams) ? tf.teams : [];
  const teamMeta = new Map<string, any>(teamsFile.map((t) => [teamKey(t.name), t]));
  const ctx = {
    compId: tid, compName: `${name} ${year}`, season: String(year), sourceUrl: rawUrl(file), updatedAt: now,
    teamExtra: (n: string) => { const t = teamMeta.get(teamKey(n)); return t ? { code: t.fifa_code } : {}; },
  };
  const matches: Match[] = (raw.matches as any[]).map((m, i) => convertMatch(m, i, ctx));
  const played = matches.filter(isPlayed);

  // Groups
  const groupsFile = readJson(join(dir, tid === 'uefa.euro' ? 'euro.groups.json' : 'worldcup.groups.json'));
  const groupNames = [...new Set(matches.filter((m) => m.group).map((m) => m.group!))].sort();
  const groups = groupNames.map((g) => {
    const gm = matches.filter((m) => m.group === g);
    const declared = (groupsFile?.groups as any[] | undefined)?.find((x) => `Group ${String(x.name).replace(/^Group\s+/i, '')}` === g);
    const teams = declared ? (declared.teams as any[]).map((t) => team(typeof t === 'string' ? t : String(t.name ?? t.team ?? t))) : undefined;
    // Seed declared teams (so a group shows before kick-off) only when the spelling matches the fixtures.
    const ids = new Set(gm.flatMap((m) => [m.home.id, m.away.id]));
    const seed = gm.length ? teams?.filter((t) => ids.has(t.id)) : teams;
    return { name: g, table: computeTable(gm, { group: g, source: 'openfootball', teams: seed }), matchIds: gm.map((m) => m.id) };
  });

  // Knockout and other rounds
  const nonGroup = matches.filter((m) => !m.group);
  const roundOrder: string[] = [];
  for (const m of nonGroup) if (m.round && !roundOrder.includes(m.round)) roundOrder.push(m.round);
  const knockout = roundOrder.filter((r) => koIndex(r) >= 0).sort((a, b) => koIndex(a) - koIndex(b)).map((r) => ({ round: r, matchIds: nonGroup.filter((m) => m.round === r).map((m) => m.id) }));
  const otherRounds = roundOrder.filter((r) => koIndex(r) < 0).map((r) => ({ round: r, matchIds: nonGroup.filter((m) => m.round === r).map((m) => m.id) }));

  // Places
  const finalMatch = matches.find((m) => /^final$/i.test((m.round ?? '').trim()));
  const thirdMatch = matches.find((m) => /third|bronze|3rd/i.test(m.round ?? ''));
  const side = (m: Match | undefined, w: boolean) => {
    if (!m || !isPlayed(m)) return undefined;
    const s = winnerSide(m.score);
    if (!s || s === 'draw') return undefined;
    return (s === 'home') === w ? m.home.name : m.away.name;
  };
  let winner = side(finalMatch, true), runnerUp = side(finalMatch, false);
  // 1950 had a final group instead of a final.
  if (!finalMatch && otherRounds.length) {
    const last = otherRounds[otherRounds.length - 1];
    const lm = matches.filter((m) => last.matchIds.includes(m.id));
    if (lm.every(isPlayed) && /final/i.test(last.round)) {
      const t = computeTable(lm, { source: 'openfootball' });
      winner = t.rows[0]?.team.name; runnerUp = t.rows[1]?.team.name;
    }
  }
  const third = side(thirdMatch, true), fourth = side(thirdMatch, false);

  const leaderboards = playerLeaderboards(matches, 'openfootball');
  const scorers = leaderboards.find((l) => l.key === 'goals');
  const top = scorers?.rows.length ? scorers.rows.filter((r) => r.value === scorers.rows[0].value).map((r) => ({ player: r.player, team: r.team, goals: r.value })) : undefined;

  // Team leaders
  const tl = teamLeaderboards(matches).filter((b) => ['goalsFor', 'cleanSheets', 'wins', 'goalsAgainst'].includes(b.key));
  // Attendance
  const att = played.filter((m) => m.attendance);
  const attendance = att.length
    ? { total: att.reduce((s, m) => s + m.attendance!, 0), average: Math.round(att.reduce((s, m) => s + m.attendance!, 0) / att.length), matches: att.length, top: [...att].sort((a, b) => b.attendance! - a.attendance!).slice(0, 5).map((m) => ({ matchId: m.id, value: m.attendance! })) }
    : undefined;

  const teamSet = new Map<string, TeamRef & { group?: string; confed?: string; flag?: string }>();
  for (const g of groups) for (const r of g.table.rows) teamSet.set(r.team.id, { ...r.team, group: g.name });
  if (!groups.length) for (const m of matches) for (const t of [m.home, m.away]) if (!teamSet.has(t.id) && !/^(W|L|[0-9])\d|winner|loser|runner|^[123][A-L]/i.test(t.name)) teamSet.set(t.id, t);
  for (const [k, t] of teamSet) { const meta = teamMeta.get(k); if (meta) Object.assign(t, { confed: meta.confed, flag: meta.flag_icon, code: meta.fifa_code }); }

  const stadiumsFile = readJson(join(dir, 'worldcup.stadiums.json'));
  const stadiums = stadiumsFile?.stadiums
    ? (stadiumsFile.stadiums as any[]).map((s) => ({ name: s.name, city: s.city, capacity: s.capacity, country: s.cc?.toUpperCase() }))
    : [...new Map(matches.filter((m) => m.venue).map((m) => [m.venue!, { name: m.venue!, city: m.city ?? '' }])).values()];

  const sf = readJson(join(dir, 'worldcup.squads.json')) as any;
  const squadsFile: any[] | null = Array.isArray(sf) ? sf : Array.isArray(sf?.squads) ? sf.squads : null;
  const squads = squadsFile?.map((s) => ({ team: s.name, players: (s.players ?? []).map((p: any) => ({ name: p.name, number: p.number, pos: p.pos, club: p.club?.name, dob: p.date_of_birth })) }));

  const qFile = readJson(join(dir, 'worldcup.quali_playoffs.json'));
  const qualifiers = qFile?.matches ? { name: qFile.name ?? 'Qualification play-offs', matches: (qFile.matches as any[]).map((m, i) => convertMatch(m, i, { ...ctx, compName: qFile.name ?? 'Qualification play-offs' })) } : undefined;

  const dates = matches.map((m) => m.date).sort();
  const complete = matches.length > 0 && matches.every((m) => isPlayed(m) || m.status === 'CANCELLED');
  const started = played.length > 0;
  const currentStage = complete ? 'Completed' : !started ? 'Not started' : (() => {
    const next = matches.filter((m) => !isPlayed(m)).sort((a, b) => a.date.localeCompare(b.date))[0];
    return next?.group ? 'Group stage' : next?.round ?? 'In progress';
  })();
  const nGroups = groups.length;
  const format = nGroups
    ? `${teamSet.size} teams · ${nGroups} groups${knockout.length ? ` · knockout from ${knockout[0].round}` : ''}`
    : otherRounds.length ? `${teamSet.size} teams · ${otherRounds.map((r) => r.round).join(' → ')}` : `${teamSet.size} teams · knockout`;

  const edition: Edition = {
    year, name: `${name} ${year}`, hosts: HOSTS[tid]?.[year] ?? [], start: dates[0], end: dates[dates.length - 1],
    teams: teamSet.size, matches: matches.length, played: played.length,
    goals: played.reduce((s, m) => s + (finalScore(m.score)?.reduce((a, b) => a + b, 0) ?? 0), 0),
    winner, runnerUp, third, fourth, topScorers: top,
    finalScore: finalMatch && isPlayed(finalMatch) ? scoreText(finalMatch) : undefined,
    status: complete ? 'complete' : started ? 'in-progress' : 'upcoming',
    hasLineups: matches.some((m) => m.lineups), hasEvents: matches.some((m) => m.events?.length),
  };
  return {
    tournamentId: tid, edition, stage: currentStage, format, teams: [...teamSet.values()], stadiums, groups, knockout, otherRounds, matches,
    leaderboards, teamLeaders: tl.map((b) => ({ key: b.key, label: b.label, rows: b.rows.map((r) => ({ team: r.team, value: r.value })) })),
    attendance, squads, qualifiers, source: { provider: 'openfootball', url: rawUrl(file) }, generatedAt: now,
  };
}

export function scoreText(m: Match): string {
  const f = finalScore(m.score);
  if (!f) return '';
  let s = `${m.home.name} ${f[0]}–${f[1]} ${m.away.name}`;
  if (m.score.et) s += ' (a.e.t.)';
  if (m.score.pen) s += `, ${m.score.pen[0]}–${m.score.pen[1]} pens`;
  return s;
}

export function buildAllTournaments(now: string) {
  const defs = [
    { id: 'fifa.wc', name: 'FIFA World Cup' },
    { id: 'uefa.euro', name: 'UEFA EURO' },
    { id: 'fifa.cwc', name: 'FIFA Club World Cup' },
  ];
  const bundles: TournamentBundle[] = [];
  for (const d of defs) for (const f of tournamentFiles(d.id)) {
    const b = buildTournament(d.id, d.name, f.year, f.dir, f.file, now);
    if (b) bundles.push(b);
  }
  return bundles;
}

/** History across editions of one tournament. */
export function buildHistory(tid: string, bundles: TournamentBundle[]) {
  const eds = bundles.filter((b) => b.tournamentId === tid).sort((a, b) => a.edition.year - b.edition.year);
  const titles = new Map<string, number[]>();
  const participation = new Map<string, { team: string; editions: number[]; matches: number; wins: number; draws: number; losses: number; gf: number; ga: number; best: string; bestRank: number }>();
  const allTimeScorers = new Map<string, { player: string; team?: string; goals: number; editions: Set<number> }>();
  const memorable: { matchId: string; year: number; text: string; reason: string; goals: number }[] = [];
  const rank = (name: string, b: TournamentBundle) => {
    const e = b.edition;
    if (e.winner === name) return [1, 'Champions'] as const;
    if (e.runnerUp === name) return [2, 'Runners-up'] as const;
    if (e.third === name) return [3, 'Third place'] as const;
    if (e.fourth === name) return [4, 'Fourth place'] as const;
    for (let i = b.knockout.length - 1; i >= 0; i--) {
      const r = b.knockout[i];
      if (b.matches.some((m) => r.matchIds.includes(m.id) && (m.home.name === name || m.away.name === name))) return [5 + (b.knockout.length - i), r.round] as const;
    }
    return [20, b.groups.length ? 'Group stage' : 'First round'] as const;
  };
  for (const b of eds) {
    const e = b.edition;
    if (e.winner && e.status === 'complete') titles.set(e.winner, [...(titles.get(e.winner) ?? []), e.year]);
    for (const t of b.teams) {
      const p = participation.get(t.id) ?? { team: t.name, editions: [], matches: 0, wins: 0, draws: 0, losses: 0, gf: 0, ga: 0, best: '', bestRank: 99 };
      p.editions.push(e.year);
      const [r, label] = rank(t.name, b);
      if (e.status === 'complete' && r < p.bestRank) { p.bestRank = r; p.best = `${label} (${e.year})`; }
      participation.set(t.id, p);
    }
    for (const m of b.matches.filter(isPlayed)) {
      const f = finalScore(m.score)!;
      for (const [t, gf, ga] of [[m.home, f[0], f[1]], [m.away, f[1], f[0]]] as const) {
        const p = participation.get(t.id);
        if (!p) continue;
        p.matches++; p.gf += gf; p.ga += ga;
        if (gf > ga) p.wins++; else if (gf < ga) p.losses++; else p.draws++;
      }
      const goals = f[0] + f[1];
      if (/^final$/i.test(m.round ?? '')) memorable.push({ matchId: m.id, year: e.year, text: scoreText(m), reason: 'Final', goals });
      else if (goals >= 7 || Math.abs(f[0] - f[1]) >= 6) memorable.push({ matchId: m.id, year: e.year, text: scoreText(m), reason: goals >= 7 ? `${goals} goals` : `${Math.abs(f[0] - f[1])}-goal margin`, goals });
    }
    for (const r of b.leaderboards.find((l) => l.key === 'goals')?.rows ?? []) {
      const a = allTimeScorers.get(r.playerId) ?? { player: r.player, team: r.team, goals: 0, editions: new Set<number>() };
      a.goals += r.value; a.editions.add(e.year);
      allTimeScorers.set(r.playerId, a);
    }
  }
  return {
    tournamentId: tid,
    editions: eds.map((b) => b.edition),
    titles: [...titles.entries()].map(([team, years]) => ({ team, titles: years.length, years })).sort((a, b) => b.titles - a.titles || a.years[0] - b.years[0]),
    participation: [...participation.entries()].map(([id, p]) => ({ id, ...p })).sort((a, b) => b.editions.length - a.editions.length || a.bestRank - b.bestRank),
    allTimeScorers: [...allTimeScorers.entries()].map(([id, a]) => ({ id, player: a.player, team: a.team, goals: a.goals, editions: [...a.editions] })).sort((a, b) => b.goals - a.goals).slice(0, 50),
    memorable: memorable.sort((a, b) => b.year - a.year),
    note: 'Player names are matched by spelling across editions; the same player spelled differently in different years may appear twice.',
  };
}
