import type { Match } from '../src/core/model';

// ---------- Merging ----------
export function matchKey(m: Match) {
  return `${m.home.id}|${m.away.id}`;
}

/** Merge b into a (same fixture from two providers). Fresher live info wins; richer detail is kept. */
export function mergeMatch(a: Match, b: Match): Match {
  const rank = (m: Match) => ({ UNKNOWN: 0, SCHEDULED: 1, POSTPONED: 1, LIVE: 2, HT: 2, SUSPENDED: 2, FT: 3, AET: 3, PEN: 3, CANCELLED: 3 }[m.status]);
  const scoreFrom = rank(b) > rank(a) || (rank(b) === rank(a) && b.updatedAt > a.updatedAt && rank(b) === 2) ? b : a;
  const events = (a.events?.length ?? 0) >= (b.events?.length ?? 0) ? a.events : b.events;
  return {
    ...a,
    kickoff: a.kickoff ?? b.kickoff,
    status: scoreFrom.status,
    minute: scoreFrom.minute,
    score: { ...b.score, ...a.score, ...(scoreFrom === b ? b.score : {}) },
    venue: a.venue ?? b.venue, city: a.city ?? b.city, attendance: a.attendance ?? b.attendance, referee: a.referee ?? b.referee,
    home: { ...b.home, ...a.home, crest: a.home.crest ?? b.home.crest },
    away: { ...b.away, ...a.away, crest: a.away.crest ?? b.away.crest },
    events, lineups: a.lineups ?? b.lineups, stats: a.stats ?? b.stats,
    sources: [...a.sources, ...b.sources.filter((s) => !a.sources.some((x) => x.provider === s.provider && x.id === s.id))],
    updatedAt: a.updatedAt > b.updatedAt ? a.updatedAt : b.updatedAt,
    delayed: a.delayed && b.delayed,
  };
}

/** Team names differ by provider; map b's team ids onto a's where the names are close enough. */
export function aliasTeams(base: Match[], other: Match[]) {
  const ids = new Set(base.flatMap((m) => [m.home.id, m.away.id]));
  const map = new Map<string, string>();
  const norm = (s: string) => s.replace(/-/g, '');
  for (const m of other) for (const t of [m.home, m.away]) {
    if (ids.has(t.id) || map.has(t.id)) continue;
    const cand = [...ids].find((id) => norm(id).includes(norm(t.id)) || norm(t.id).includes(norm(id)));
    if (cand) map.set(t.id, cand);
  }
  for (const m of other) {
    if (map.has(m.home.id)) m.home = { ...m.home, id: map.get(m.home.id)! };
    if (map.has(m.away.id)) m.away = { ...m.away, id: map.get(m.away.id)! };
  }
}

export function mergeLists(primary: Match[], secondary: Match[]): Match[] {
  aliasTeams(primary, secondary);
  const out = [...primary];
  const idx = new Map<string, number[]>();
  out.forEach((m, i) => idx.set(matchKey(m), [...(idx.get(matchKey(m)) ?? []), i]));
  for (const m of secondary) {
    const cands = idx.get(matchKey(m)) ?? [];
    const hit = cands.find((i) => Math.abs(Date.parse(out[i].date) - Date.parse(m.date)) <= 2 * 86400000);
    if (hit !== undefined) out[hit] = mergeMatch(out[hit], m);
    else out.push(m);
  }
  return out;
}

