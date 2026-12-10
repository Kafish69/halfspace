/** OpenLigaDB adapter — free, keyless, community-run (api.openligadb.de). */
import type { PlayerLeader, StandingTable } from '../../src/core/model';
import { convert, olName } from '../../src/core/openliga';
export { convert, olStatus } from '../../src/core/openliga';
import { prettyPerson, playerKey, teamKey } from '../../src/core/util';
import { get } from '../http';

const BASE = 'https://api.openligadb.de';

export async function currentSeason(shortcut: string): Promise<number | null> {
  const all = await get<any[]>('openligadb', `${BASE}/getavailableleagues`, { ttl: 6 * 3600 });
  const s = all.filter((l) => l.leagueShortcut === shortcut && l.sport?.sportId === 1).map((l) => +l.leagueSeason);
  return s.length ? Math.max(...s) : null;
}

export async function fetchLeague(shortcut: string, compId: string, compName: string, now: string) {
  const season = await currentSeason(shortcut);
  if (!season) return null;
  const [matches, table, scorers] = await Promise.all([
    get<any[]>('openligadb', `${BASE}/getmatchdata/${shortcut}/${season}`, { ttl: 120 }),
    get<any[]>('openligadb', `${BASE}/getbltable/${shortcut}/${season}`, { ttl: 600 }).catch(() => []),
    get<any[]>('openligadb', `${BASE}/getgoalgetters/${shortcut}/${season}`, { ttl: 1800 }).catch(() => []),
  ]);
  const ms = matches.map((m) => convert(m, compId, compName, now));
  const standings: StandingTable[] = table.length
    ? [{
        kind: 'total', source: 'openligadb', computed: false,
        rows: table.map((r, i) => ({
          position: i + 1, team: { id: teamKey(olName(r.teamName)), name: olName(r.teamName), crest: r.teamIconUrl || undefined },
          played: r.matches, won: r.won, drawn: r.draw, lost: r.lost, goalsFor: r.goals, goalsAgainst: r.opponentGoals, goalDifference: r.goalDiff, points: r.points,
        })),
      }]
    : [];
  const sc: PlayerLeader[] = scorers
    .filter((s) => s.goalCount > 0)
    .sort((a, b) => b.goalCount - a.goalCount)
    .slice(0, 50)
    .map((s) => ({ player: prettyPerson(s.goalGetterName), playerId: playerKey(s.goalGetterName), value: s.goalCount, goals: s.goalCount }));
  return { season: String(season), matches: ms, standings, scorers: sc };
}
