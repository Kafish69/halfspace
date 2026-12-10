/** OpenLigaDB -> Halfspace match conversion (shared by the sync job and the live overlay in the app). */
import type { Match, MatchEvent, MatchStatus } from './model';
import { prettyPerson, teamKey } from './util';

export function olStatus(m: any, now = Date.now()): { status: MatchStatus; minute?: string } {
  if (m.matchIsFinished) return { status: 'FT' };
  const t = Date.parse(m.matchDateTimeUTC);
  if (t > now) return { status: 'SCHEDULED' };
  if (now - t < 2.5 * 3600 * 1000) return { status: 'LIVE' }; // provider gives no clock; UI says "in play"
  return { status: 'UNKNOWN' };
}

export function convert(m: any, compId: string, compName: string, now: string): Match {
  const end = (m.matchResults ?? []).find((r: any) => r.resultTypeID === 2);
  const half = (m.matchResults ?? []).find((r: any) => r.resultTypeID === 1);
  const goals = (m.goals ?? []) as any[];
  const st = olStatus(m);
  let ft: [number, number] | null = end ? [end.pointsTeam1, end.pointsTeam2] : null;
  if (!ft && st.status === 'LIVE') {
    const last = goals[goals.length - 1];
    ft = last ? [last.scoreTeam1, last.scoreTeam2] : [0, 0];
  }
  let prev: [number, number] = [0, 0];
  const events: MatchEvent[] = goals.map((g) => {
    const side = g.scoreTeam1 > prev[0] ? 'home' : 'away';
    prev = [g.scoreTeam1, g.scoreTeam2];
    const minute = typeof g.matchMinute === 'number' ? g.matchMinute : 0;
    return {
      minute, label: g.matchMinute != null ? `${minute}'` : '',
      type: g.isOwnGoal ? 'own-goal' : g.isPenalty ? 'penalty-goal' : 'goal',
      side, player: g.goalGetterName ? prettyPerson(g.goalGetterName) : undefined,
    } as MatchEvent;
  });
  const t = (x: any) => ({ id: teamKey(x.teamName), name: x.teamName, crest: x.teamIconUrl || undefined });
  return {
    id: `oldb-${m.matchID}`,
    compId, compName,
    season: String(m.leagueSeason),
    round: m.group?.groupName,
    date: String(m.matchDateTimeUTC).slice(0, 10),
    kickoff: m.matchDateTimeUTC ? new Date(m.matchDateTimeUTC).toISOString() : null,
    status: st.status,
    home: t(m.team1),
    away: t(m.team2),
    score: { ft: st.status === 'SCHEDULED' ? null : ft, ht: half ? [half.pointsTeam1, half.pointsTeam2] : null },
    venue: m.location?.locationStadium || undefined,
    city: m.location?.locationCity || undefined,
    attendance: m.numberOfViewers || undefined,
    events: events.length ? events : undefined,
    sources: [{ provider: 'openligadb', id: String(m.matchID), url: `https://www.openligadb.de/` }],
    updatedAt: m.lastUpdateDateTime ? new Date(m.lastUpdateDateTime + (m.lastUpdateDateTime.endsWith('Z') ? '' : 'Z')).toISOString() : now,
  };
}

