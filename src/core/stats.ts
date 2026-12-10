import type { Leaderboard, Match, PlayerLeader, ProviderId, StandingRow, StandingTable, TeamLeaderboard, TeamRef } from './model';
import { finalScore, playerKey, prettyPerson } from './util';

const PLAYED = new Set(['FT', 'AET', 'PEN']);
export const isPlayed = (m: Match) => PLAYED.has(m.status) && !!m.score.ft;

/** Result for standings: uses the result after extra time; shootouts do not count as wins in league tables. */
function resultGoals(m: Match): [number, number] | null {
  return finalScore(m.score);
}

/**
 * Compute a table from results. Used ONLY when a provider does not supply an official table.
 * Method: 3 points win, 1 draw; sorted by points, goal difference, goals scored, then name.
 * Real competitions use other tie-breakers (head-to-head, disciplinary), so the UI labels this as computed.
 */
export function computeTable(matches: Match[], opts: { kind?: 'total' | 'home' | 'away'; group?: string; source: ProviderId; teams?: TeamRef[] } = { source: 'openfootball' }): StandingTable {
  const kind = opts.kind ?? 'total';
  const rows = new Map<string, StandingRow & { seq: string[] }>();
  const ensure = (t: TeamRef) => {
    if (!rows.has(t.id))
      rows.set(t.id, { position: 0, team: t, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0, seq: [] });
    return rows.get(t.id)!;
  };
  opts.teams?.forEach(ensure);
  const sorted = [...matches].filter(isPlayed).sort((a, b) => (a.kickoff ?? a.date).localeCompare(b.kickoff ?? b.date));
  for (const m of sorted) {
    const g = resultGoals(m);
    if (!g) continue;
    const sides: Array<['home' | 'away', TeamRef, number, number]> = [
      ['home', m.home, g[0], g[1]],
      ['away', m.away, g[1], g[0]],
    ];
    for (const [side, team, gf, ga] of sides) {
      if (kind !== 'total' && kind !== side) continue;
      const r = ensure(team);
      r.played++;
      r.goalsFor += gf;
      r.goalsAgainst += ga;
      if (gf > ga) { r.won++; r.points += 3; r.seq.push('W'); }
      else if (gf === ga) { r.drawn++; r.points += 1; r.seq.push('D'); }
      else { r.lost++; r.seq.push('L'); }
    }
  }
  const list = [...rows.values()].map((r) => ({ ...r, goalDifference: r.goalsFor - r.goalsAgainst }));
  list.sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.team.name.localeCompare(b.team.name));
  return {
    kind,
    group: opts.group,
    source: opts.source,
    computed: true,
    note: 'Calculated by Halfspace from results (3 pts per win; sorted by points, goal difference, goals scored). Official tie-breakers may differ.',
    rows: list.map(({ seq, ...r }, i) => ({ ...r, position: i + 1, form: seq.slice(-5).join('') })),
  };
}

/** Form guide: last n results per team, most recent last. */
export function formGuide(matches: Match[], teamId: string, n = 5): Array<{ r: 'W' | 'D' | 'L'; m: Match }> {
  return matches
    .filter((m) => isPlayed(m) && (m.home.id === teamId || m.away.id === teamId))
    .sort((a, b) => (a.kickoff ?? a.date).localeCompare(b.kickoff ?? b.date))
    .slice(-n)
    .map((m) => {
      const g = finalScore(m.score)!;
      const [f, a] = m.home.id === teamId ? g : [g[1], g[0]];
      let r: 'W' | 'D' | 'L' = f > a ? 'W' : f < a ? 'L' : 'D';
      if (f === a && m.score.pen) {
        const [pf, pa] = m.home.id === teamId ? m.score.pen : [m.score.pen[1], m.score.pen[0]];
        r = pf > pa ? 'W' : 'L';
      }
      return { r, m };
    });
}

/** Player leaderboards from match events and lineups (only from data actually present). */
export function playerLeaderboards(matches: Match[], source: ProviderId): Leaderboard[] {
  type Acc = { name: string; team: string; teamId: string; goals: number; pens: number; yellow: number; red: number; apps: number; starts: number; misses: number };
  const acc = new Map<string, Acc>();
  const get = (name: string, team: TeamRef) => {
    const key = playerKey(name);
    if (!acc.has(key)) acc.set(key, { name: prettyPerson(name), team: team.name, teamId: team.id, goals: 0, pens: 0, yellow: 0, red: 0, apps: 0, starts: 0, misses: 0 });
    return acc.get(key)!;
  };
  let withEvents = 0;
  let withLineups = 0;
  for (const m of matches) {
    if (!isPlayed(m)) continue;
    if (m.events?.length) withEvents++;
    for (const e of m.events ?? []) {
      if (!e.player || e.side === 'none') continue;
      const team = e.side === 'home' ? m.home : m.away;
      if (e.type === 'goal' || e.type === 'penalty-goal') {
        const a = get(e.player, team);
        a.goals++;
        if (e.type === 'penalty-goal') a.pens++;
      } else if (e.type === 'penalty-miss') get(e.player, team).misses++;
      else if (e.type === 'yellow') get(e.player, team).yellow++;
      else if (e.type === 'red' || e.type === 'second-yellow') get(e.player, team).red++;
    }
    if (m.lineups) {
      withLineups++;
      for (const side of ['home', 'away'] as const) {
        const team = side === 'home' ? m.home : m.away;
        const lu = m.lineups[side];
        for (const p of lu.starters) { const a = get(p.name, team); a.apps++; a.starts++; }
        const subsOn = new Set((m.events ?? []).filter((e) => e.type === 'sub' && e.side === side && e.player).map((e) => playerKey(e.player!)));
        for (const p of lu.bench) if (subsOn.has(playerKey(p.name))) get(p.name, team).apps++;
      }
    }
  }
  const all = [...acc.entries()];
  const mk = (key: string, label: string, pick: (a: Acc) => number, method: string, extra?: (a: Acc) => Partial<PlayerLeader>): Leaderboard => ({
    key, label, source, computed: true, method,
    rows: all
      .filter(([, a]) => pick(a) > 0)
      .sort((x, y) => pick(y[1]) - pick(x[1]) || x[1].name.localeCompare(y[1].name))
      .slice(0, 50)
      .map(([id, a]) => ({ player: a.name, playerId: id, team: a.team, teamId: a.teamId, value: pick(a), appearances: a.apps || undefined, ...(extra?.(a) ?? {}) })),
  });
  const boards: Leaderboard[] = [];
  if (withEvents) {
    boards.push(
      mk('goals', 'Top scorers', (a) => a.goals, 'Counted from goal events (own goals excluded).', (a) => ({ penalties: a.pens, goals: a.goals, perMatch: a.apps ? +(a.goals / a.apps).toFixed(2) : undefined })),
      mk('penalties', 'Penalties scored', (a) => a.pens, 'Counted from goal events marked as penalties.'),
      mk('yellow', 'Yellow cards', (a) => a.yellow, 'Counted from booking events.'),
      mk('red', 'Red cards', (a) => a.red, 'Counted from booking events (straight red or second yellow).'),
    );
    const misses = mk('penaltyMisses', 'Penalties missed', (a) => a.misses, 'Counted from missed-penalty events.');
    if (misses.rows.length) boards.push(misses);
  }
  if (withLineups) boards.push(mk('appearances', 'Most appearances', (a) => a.apps, 'Starts plus substitute appearances from lineups.'));
  return boards.filter((b) => b.rows.length);
}

/** Team leaderboards computed from results. */
export function teamLeaderboards(matches: Match[]): TeamLeaderboard[] {
  const played = matches.filter(isPlayed).sort((a, b) => (a.kickoff ?? a.date).localeCompare(b.kickoff ?? b.date));
  if (!played.length) return [];
  type T = { team: TeamRef; gf: number; ga: number; cs: number; w: number; p: number; hw: number; hp: number; hpts: number; aw: number; ap: number; apts: number; run: number; bestRun: number };
  const t = new Map<string, T>();
  const g = (x: TeamRef) => {
    if (!t.has(x.id)) t.set(x.id, { team: x, gf: 0, ga: 0, cs: 0, w: 0, p: 0, hw: 0, hp: 0, hpts: 0, aw: 0, ap: 0, apts: 0, run: 0, bestRun: 0 });
    return t.get(x.id)!;
  };
  for (const m of played) {
    const s = finalScore(m.score)!;
    for (const [team, f, a, home] of [[m.home, s[0], s[1], true], [m.away, s[1], s[0], false]] as const) {
      const r = g(team);
      r.p++; r.gf += f; r.ga += a;
      if (a === 0) r.cs++;
      const pts = f > a ? 3 : f === a ? 1 : 0;
      if (f > a) { r.w++; r.run++; r.bestRun = Math.max(r.bestRun, r.run); } else r.run = 0;
      if (home) { r.hp++; r.hpts += pts; if (f > a) r.hw++; } else { r.ap++; r.apts += pts; if (f > a) r.aw++; }
    }
  }
  const list = [...t.values()];
  const board = (key: string, label: string, val: (x: T) => number, method: string, asc = false, display?: (x: T) => string): TeamLeaderboard => ({
    key, label, method,
    rows: list
      .filter((x) => x.p > 0)
      .sort((a, b) => (asc ? val(a) - val(b) : val(b) - val(a)) || a.team.name.localeCompare(b.team.name))
      .slice(0, 20)
      .map((x) => ({ team: x.team, value: +val(x).toFixed(2), display: display?.(x) })),
  });
  return [
    board('goalsFor', 'Most goals scored', (x) => x.gf, 'Goals scored in results available to Halfspace.'),
    board('goalsAgainst', 'Fewest goals conceded', (x) => x.ga, 'Goals conceded in results available to Halfspace.', true),
    board('cleanSheets', 'Most clean sheets', (x) => x.cs, 'Matches without conceding.'),
    board('wins', 'Most wins', (x) => x.w, 'Wins after extra time; shoot-outs not counted as wins.'),
    board('streak', 'Longest winning run', (x) => x.bestRun, 'Consecutive wins within these results.'),
    board('home', 'Best home record', (x) => (x.hp ? x.hpts / x.hp : 0), 'Points per home match (3/1/0).', false, (x) => `${x.hw}W in ${x.hp} · ${(x.hp ? x.hpts / x.hp : 0).toFixed(2)} ppg`),
    board('away', 'Best away record', (x) => (x.ap ? x.apts / x.ap : 0), 'Points per away match (3/1/0).', false, (x) => `${x.aw}W in ${x.ap} · ${(x.ap ? x.apts / x.ap : 0).toFixed(2)} ppg`),
    board('attack', 'Best attack (goals per match)', (x) => x.gf / x.p, 'Goals scored per match played.'),
    board('defence', 'Best defence (conceded per match)', (x) => x.ga / x.p, 'Goals conceded per match played.', true),
  ];
}

/** Head-to-head between two teams across a set of matches. */
export function headToHead(matches: Match[], a: string, b: string) {
  const list = matches
    .filter(isPlayed)
    .filter((m) => (m.home.id === a && m.away.id === b) || (m.home.id === b && m.away.id === a))
    .sort((x, y) => (y.kickoff ?? y.date).localeCompare(x.kickoff ?? x.date));
  let aw = 0, bw = 0, d = 0, ag = 0, bg = 0;
  for (const m of list) {
    const s = finalScore(m.score)!;
    const [fa, fb] = m.home.id === a ? s : [s[1], s[0]];
    ag += fa; bg += fb;
    if (fa > fb) aw++; else if (fb > fa) bw++; else d++;
  }
  return { matches: list, aWins: aw, bWins: bw, draws: d, aGoals: ag, bGoals: bg };
}
