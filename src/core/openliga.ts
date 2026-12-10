/** OpenLigaDB -> Halfspace match conversion (shared by the sync job and the live overlay in the app). */
import type { Match, MatchEvent, MatchStatus } from './model';
import { prettyPerson, teamKey } from './util';

/** OpenLigaDB is German-language; map common German exonyms and round labels to English. */
const EXONYMS: Record<string, string> = {
  'FC Arsenal': 'Arsenal', 'FC Liverpool': 'Liverpool', 'FC Chelsea': 'Chelsea', 'FC Everton': 'Everton', 'FC Porto': 'Porto',
  'Inter Mailand': 'Inter', 'AC Mailand': 'AC Milan', 'SSC Neapel': 'Napoli', 'AS Rom': 'Roma', 'Lazio Rom': 'Lazio', 'Juventus Turin': 'Juventus',
  'Benfica Lissabon': 'Benfica', 'Sporting Lissabon': 'Sporting CP', 'Galatasaray Istanbul': 'Galatasaray', 'Fenerbahce Istanbul': 'Fenerbahçe',
  'Olympique Marseille': 'Marseille', 'Atalanta Bergamo': 'Atalanta', 'FC Brügge': 'Club Brugge', 'FK Bodö/Glimt': 'Bodø/Glimt', 'Slavia Prag': 'Slavia Prague',
  'Sparta Prag': 'Sparta Prague', 'Roter Stern Belgrad': 'Red Star Belgrade', 'Dinamo Zagreb': 'Dinamo Zagreb', 'Schachtar Donezk': 'Shakhtar Donetsk',
  'Paris Saint-Germain': 'Paris Saint-Germain', 'Real Madrid': 'Real Madrid', 'Tottenham Hotspur': 'Tottenham', 'Manchester City': 'Manchester City',
};
export const olName = (n: string) => EXONYMS[n] ?? n;
export function olRound(r?: string) {
  if (!r) return r;
  const m = r.match(/^(\d+)\.\s*Spieltag$/i);
  if (m) return `Matchday ${m[1]}`;
  return r.replace(/Achtelfinale/i, 'Round of 16').replace(/Viertelfinale/i, 'Quarter-final').replace(/Halbfinale/i, 'Semi-final').replace(/^Finale$/i, 'Final').replace(/(\d+)\.\s*Runde/i, 'Round $1');
}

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
  const t = (x: any) => ({ id: teamKey(olName(x.teamName)), name: olName(x.teamName), crest: x.teamIconUrl || undefined });
  return {
    id: `oldb-${m.matchID}`,
    compId, compName,
    season: String(m.leagueSeason),
    round: olRound(m.group?.groupName),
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

