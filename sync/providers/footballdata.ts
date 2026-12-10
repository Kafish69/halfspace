/** football-data.org v4 adapter (free plan: 12 competitions, 10 req/min, delayed scores). Needs FOOTBALL_DATA_TOKEN. */
import type { Match, MatchStatus, PlayerLeader, StandingTable } from '../../src/core/model';
import { playerKey, teamKey } from '../../src/core/util';
import { get } from '../http';

const BASE = 'https://api.football-data.org/v4';
const token = () => process.env.FOOTBALL_DATA_TOKEN || '';
export const fdConfigured = () => !!token();
const h = () => ({ 'X-Auth-Token': token() });

const STATUS: Record<string, MatchStatus> = {
  SCHEDULED: 'SCHEDULED', TIMED: 'SCHEDULED', IN_PLAY: 'LIVE', PAUSED: 'HT', FINISHED: 'FT', POSTPONED: 'POSTPONED',
  SUSPENDED: 'SUSPENDED', CANCELLED: 'CANCELLED', AWARDED: 'FT', LIVE: 'LIVE',
};

const pair = (x: any): [number, number] | null => (x && x.home != null && x.away != null ? [x.home, x.away] : null);

export function convert(m: any, compId: string, compName: string, now: string): Match {
  let status = STATUS[m.status] ?? 'UNKNOWN';
  const s = m.score ?? {};
  const dur = s.duration;
  let ft = pair(s.fullTime);
  let et: [number, number] | null = null;
  let pen: [number, number] | null = null;
  if (dur === 'EXTRA_TIME' || dur === 'PENALTY_SHOOTOUT') {
    const reg = pair(s.regularTime);
    const ex = pair(s.extraTime);
    pen = pair(s.penalties);
    if (reg) {
      et = ex ? [reg[0] + ex[0], reg[1] + ex[1]] : reg;
      ft = reg;
    }
    if (status === 'FT') status = dur === 'PENALTY_SHOOTOUT' ? 'PEN' : 'AET';
  }
  const team = (t: any) => ({ id: teamKey(t.name ?? t.shortName ?? 'TBD'), name: t.shortName && t.name && t.name.length > 24 ? t.shortName : t.name ?? 'TBD', crest: t.crest || undefined, code: t.tla || undefined });
  return {
    id: `fd-${m.id}`,
    compId, compName,
    season: m.season?.startDate?.slice(0, 4),
    round: m.matchday ? `Matchday ${m.matchday}` : m.stage?.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c: string) => c.toUpperCase()),
    group: m.group ? m.group.replace('GROUP_', 'Group ') : undefined,
    stage: m.stage,
    date: String(m.utcDate).slice(0, 10),
    kickoff: m.utcDate,
    status,
    home: team(m.homeTeam ?? {}),
    away: team(m.awayTeam ?? {}),
    score: { ft: status === 'SCHEDULED' ? null : ft, ht: pair(s.halfTime), et, pen },
    referee: m.referees?.find((r: any) => r.type === 'REFEREE')?.name,
    sources: [{ provider: 'footballdata', id: String(m.id) }],
    updatedAt: m.lastUpdated ?? now,
    delayed: true,
  };
}

export async function listCompetitions(): Promise<any[]> {
  const r = await get<any>('footballdata', `${BASE}/competitions`, { ttl: 24 * 3600, headers: h() });
  return r.competitions ?? [];
}

export async function matchesBetween(from: string, to: string, ttl: number): Promise<any[]> {
  const r = await get<any>('footballdata', `${BASE}/matches?dateFrom=${from}&dateTo=${to}`, { ttl, headers: h() });
  return r.matches ?? [];
}

export async function competitionData(code: string, compId: string, compName: string, now: string, live: boolean) {
  const [ms, st, sc] = await Promise.all([
    get<any>('footballdata', `${BASE}/competitions/${code}/matches`, { ttl: live ? 300 : 3 * 3600, headers: h() }),
    get<any>('footballdata', `${BASE}/competitions/${code}/standings`, { ttl: live ? 600 : 3600, headers: h() }).catch(() => null),
    get<any>('footballdata', `${BASE}/competitions/${code}/scorers?limit=50`, { ttl: 6 * 3600, headers: h() }).catch(() => null),
  ]);
  const matches: Match[] = (ms.matches ?? []).map((m: any) => convert(m, compId, compName, now));
  const standings: StandingTable[] = (st?.standings ?? []).map((t: any) => ({
    kind: (t.type ?? 'TOTAL').toLowerCase(),
    group: t.group ? t.group.replace('GROUP_', 'Group ') : undefined,
    source: 'footballdata', computed: false,
    rows: (t.table ?? []).map((r: any) => ({
      position: r.position, team: { id: teamKey(r.team.name), name: r.team.shortName ?? r.team.name, crest: r.team.crest },
      played: r.playedGames, won: r.won, drawn: r.draw, lost: r.lost, goalsFor: r.goalsFor, goalsAgainst: r.goalsAgainst,
      goalDifference: r.goalDifference, points: r.points, form: r.form ? String(r.form).replace(/,/g, '').split('').reverse().join('') : undefined,
    })),
  }));
  const scorers: PlayerLeader[] = (sc?.scorers ?? []).map((s: any) => ({
    player: s.player.name, playerId: playerKey(s.player.name), nationality: s.player.nationality,
    team: s.team?.shortName ?? s.team?.name, teamId: s.team ? teamKey(s.team.name) : undefined,
    value: s.goals ?? 0, goals: s.goals ?? 0, assists: s.assists ?? undefined, penalties: s.penalties ?? undefined,
    appearances: s.playedMatches ?? undefined, perMatch: s.playedMatches ? +((s.goals ?? 0) / s.playedMatches).toFixed(2) : undefined,
  }));
  return { season: ms.filters?.season ?? st?.season?.startDate?.slice(0, 4), seasonStart: st?.season?.startDate ?? ms.matches?.[0]?.season?.startDate, matches, standings, scorers };
}
