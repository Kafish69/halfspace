/**
 * openfootball adapter — public-domain datasets from github.com/openfootball.
 * Read from a shallow git clone (fast, no per-file HTTP requests) at OPENFOOTBALL_DIR.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Lineup, LineupPlayer, Match, MatchEvent, TeamRef } from '../../src/core/model';
import { openKickoff, parseMinute, parseOpenScore, prettyPerson, slug, statusFromScore, teamKey, displayTeam, hash } from '../../src/core/util';

export const OF_DIR = process.env.OPENFOOTBALL_DIR || '.cache/openfootball';
export const OF_REPOS = ['football.json', 'worldcup.json', 'euro.json'];

type Raw = Record<string, any>;

export function team(name: string, extra: Partial<TeamRef> = {}): TeamRef {
  return { id: teamKey(name), name: displayTeam(name), ...extra };
}

function events(raw: Raw): MatchEvent[] {
  const ev: MatchEvent[] = [];
  const goals = (list: Raw[] | undefined, side: 'home' | 'away') => {
    for (const g of list ?? []) {
      const m = parseMinute(g.minute ?? g.min);
      const own = !!g.owngoal;
      ev.push({
        minute: m.minute + (g.offset ? 0 : 0),
        addedTime: m.added ?? (g.offset ? Number(g.offset) : undefined),
        label: m.added || g.offset ? `${m.minute}+${m.added ?? g.offset}'` : m.label,
        // goals1/goals2 are goals credited to team1/team2. For an own goal the scorer
        // plays for the other team; we keep the side of the team that benefits (shown as OG).
        type: own ? 'own-goal' : g.penalty ? 'penalty-goal' : 'goal',
        side,
        player: prettyPerson(String(g.name ?? '')),
      });
    }
  };
  goals(raw.goals1, 'home');
  goals(raw.goals2, 'away');
  const books = raw.bookings as Raw[][] | undefined;
  if (Array.isArray(books)) {
    books.forEach((list, i) => {
      for (const b of list ?? []) {
        const m = parseMinute(b.minute);
        const type = b.type === 'R' ? 'red' : b.type === 'YR' || b.type === 'Y/R' ? 'second-yellow' : 'yellow';
        ev.push({ minute: m.minute, addedTime: m.added, label: m.label, type, side: i === 0 ? 'home' : 'away', player: prettyPerson(String(b.name ?? '')) });
      }
    });
  }
  const lu = raw.lineup as Raw[] | undefined;
  if (Array.isArray(lu)) {
    lu.forEach((l, i) => {
      for (const s of l?.subs ?? []) {
        const m = parseMinute(s.minute);
        ev.push({ minute: m.minute, addedTime: m.added, label: m.label, type: 'sub', side: i === 0 ? 'home' : 'away', player: prettyPerson(String(s.on ?? '')), detail: s.off ? `for ${prettyPerson(String(s.off))}` : undefined });
      }
    });
  }
  // Penalty shoot-out kicks (2022 format) are not timeline events; misses during play are not in the dataset.
  return ev.sort((a, b) => a.minute - b.minute || (a.addedTime ?? 0) - (b.addedTime ?? 0));
}

function lineups(raw: Raw): Match['lineups'] | undefined {
  const lu = raw.lineup as Raw[] | undefined;
  if (!Array.isArray(lu) || lu.length !== 2) return undefined;
  const p = (x: Raw): LineupPlayer => ({ name: prettyPerson(String(x.name)), captain: x.captain || undefined, number: x.number, position: x.pos });
  const one = (l: Raw): Lineup => ({ starters: (l?.starter ?? []).map(p), bench: (l?.bench ?? []).map(p), coach: l?.coach ? prettyPerson(l.coach) : undefined, formation: l?.formation });
  const res = { home: one(lu[0]), away: one(lu[1]) };
  return res.home.starters.length || res.away.starters.length ? res : undefined;
}

export interface ConvertCtx {
  compId: string;
  compName: string;
  season: string;
  tz?: string;
  sourceUrl: string;
  updatedAt: string;
  teamExtra?: (name: string) => Partial<TeamRef>;
}

export function convertMatch(raw: Raw, idx: number, ctx: ConvertCtx): Match {
  const score = parseOpenScore(raw.score);
  const date = String(raw.date);
  const kickoff = openKickoff(date, raw.time, ctx.tz);
  const round: string = raw.round ?? '';
  const groupM = round.match(/Group\s+([A-Z0-9]+)/i) || (raw.group ? [0, String(raw.group).replace(/^Group\s+/i, '')] : null);
  const [venue, city] = String(raw.ground ?? '').split(/,\s*/);
  const home = team(String(raw.team1), ctx.teamExtra?.(raw.team1));
  const away = team(String(raw.team2), ctx.teamExtra?.(raw.team2));
  const ev = events(raw);
  const ref = Array.isArray(raw.referees) && raw.referees[0]?.name ? prettyPerson(raw.referees[0].name) : undefined;
  const status = raw.status === 'postponed' ? 'POSTPONED' : raw.status === 'cancelled' || raw.status === 'abandoned' ? 'CANCELLED' : statusFromScore(score, kickoff, date);
  return {
    id: `of-${ctx.compId}-${ctx.season}-${hash(date + home.id + away.id + idx)}`.replace(/[^a-z0-9.-]/gi, '-'),
    compId: ctx.compId,
    compName: ctx.compName,
    season: ctx.season,
    round: round || undefined,
    group: groupM ? `Group ${groupM[1]}` : undefined,
    stage: groupM ? 'Group stage' : round || undefined,
    date,
    kickoff,
    status,
    home,
    away,
    score,
    venue: venue || undefined,
    city: city || undefined,
    attendance: typeof raw.attendance === 'number' ? raw.attendance : undefined,
    referee: ref,
    events: ev.length ? ev : undefined,
    lineups: lineups(raw),
    sources: [{ provider: 'openfootball', url: ctx.sourceUrl }],
    updatedAt: ctx.updatedAt,
  };
}

export function readJson(path: string): Raw | null {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; }
}

/** Discover every league file: code -> season dirs (newest first). */
export function discoverLeagues(): Map<string, { season: string; file: string; full: boolean }[]> {
  const base = join(OF_DIR, 'football.json');
  const out = new Map<string, { season: string; file: string; full: boolean }[]>();
  if (!existsSync(base)) return out;
  const seasons = readdirSync(base).filter((d) => /^\d{4}(-\d{2})?$/.test(d));
  for (const s of seasons) {
    for (const f of readdirSync(join(base, s))) {
      const m = f.match(/^(.+?)(-full)?\.json$/);
      if (!m) continue;
      const code = m[1];
      const list = out.get(code) ?? [];
      const existing = list.find((x) => x.season === s);
      if (existing) { if (m[2]) { existing.file = join(base, s, f); existing.full = true; } }
      else list.push({ season: s, file: join(base, s, f), full: !!m[2] });
      out.set(code, list);
    }
  }
  // Newest season = latest start year; "2026-27" > "2026" > "2025-26".
  for (const list of out.values()) list.sort((a, b) => seasonOrder(b.season) - seasonOrder(a.season));
  return out;
}

export function seasonOrder(s: string): number {
  const [y, y2] = s.split('-');
  return parseInt(y, 10) * 10 + (y2 ? 5 : 0);
}

export function rawUrl(path: string): string {
  const rel = path.split(OF_DIR + '/')[1] ?? path;
  const [repo, ...rest] = rel.split('/');
  return `https://github.com/openfootball/${repo}/blob/master/${rest.join('/')}`;
}

export const ofSlug = slug;
