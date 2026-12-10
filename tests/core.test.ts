import { describe, expect, it } from 'vitest';
import type { Match } from '../src/core/model';
import { computeTable, formGuide, headToHead, playerLeaderboards, teamLeaderboards } from '../src/core/stats';
import { finalScore, fold, openKickoff, parseMinute, parseOpenScore, playerKey, prettyPerson, similarity, teamKey, winnerSide, zonedToUtc } from '../src/core/util';
import { convert as olConvert, olStatus } from '../src/core/openliga';
import { mergeLists, mergeMatch } from '../sync/merge';
import { convert as fdConvert } from '../sync/providers/footballdata';
import { convertMatch } from '../sync/providers/openfootball';

const m = (id: string, h: string, a: string, ft: [number, number] | null, date = '2026-01-01', extra: Partial<Match> = {}): Match => ({
  id, compId: 't', compName: 'Test', date, kickoff: `${date}T15:00:00.000Z`, status: ft ? 'FT' : 'SCHEDULED',
  home: { id: teamKey(h), name: h }, away: { id: teamKey(a), name: a }, score: { ft }, sources: [{ provider: 'openfootball' }], updatedAt: '2026-01-01T00:00:00Z', ...extra,
});

describe('normalization', () => {
  it('matches team names across providers', () => {
    expect(teamKey('Arsenal FC')).toBe(teamKey('Arsenal'));
    expect(teamKey('FC Bayern München')).toBe(teamKey('Bayern Munchen'));
    expect(fold('Atlético Madrid')).toBe('atletico madrid');
  });
  it('pretty-prints uppercase surnames', () => {
    expect(prettyPerson('Julian QUINONES')).toBe('Julian Quinones');
    expect(prettyPerson("N'Golo KANTÉ")).toBe("N'Golo Kanté");
    expect(playerKey('Kylian MBAPPE')).toBe(playerKey('Kylian Mbappe'));
  });
  it('parses minutes with added time', () => {
    expect(parseMinute('90+4')).toEqual({ minute: 90, added: 4, label: "90+4'" });
    expect(parseMinute(67).label).toBe("67'");
  });
  it('parses openfootball score formats', () => {
    expect(parseOpenScore([2, 1]).ft).toEqual([2, 1]);
    const s = parseOpenScore({ ft: [1, 1], et: [3, 3], p: [4, 2] });
    expect(finalScore(s)).toEqual([3, 3]);
    expect(winnerSide(s)).toBe('home');
  });
  it('fuzzy search tolerates accents and typos', () => {
    expect(similarity('muller', 'Thomas Müller')).toBeGreaterThan(0.8);
    expect(similarity('barcelna', 'Barcelona')).toBeGreaterThan(0.5);
    expect(similarity('zzz', 'Arsenal')).toBe(0);
  });
});

describe('time zones', () => {
  it('converts explicit UTC offsets', () => {
    expect(openKickoff('2026-06-11', '13:00 UTC-6')).toBe('2026-06-11T19:00:00.000Z');
  });
  it('handles daylight saving for zone fallbacks', () => {
    expect(zonedToUtc('2026-07-01', '15:00', 'Europe/London')).toBe('2026-07-01T14:00:00.000Z');
    expect(zonedToUtc('2026-12-01', '15:00', 'Europe/London')).toBe('2026-12-01T15:00:00.000Z');
    expect(openKickoff('2026-03-29', '20:45 CET')).toBe('2026-03-29T18:45:00.000Z'); // after EU DST switch
  });
  it('returns null when no zone is known', () => {
    expect(openKickoff('2026-01-01', '20:00')).toBeNull();
  });
});

describe('statistics', () => {
  const ms = [m('1', 'A', 'B', [2, 0]), m('2', 'B', 'C', [1, 1], '2026-01-02'), m('3', 'C', 'A', [0, 3], '2026-01-03'), m('4', 'A', 'C', null, '2026-01-10')];
  it('computes tables from results and labels them computed', () => {
    const t = computeTable(ms, { source: 'openfootball' });
    expect(t.computed).toBe(true);
    expect(t.rows[0].team.name).toBe('A');
    expect(t.rows[0].points).toBe(6);
    expect(t.rows[0].form).toBe('WW');
    expect(t.rows.find((r) => r.team.name === 'B')!.points).toBe(1);
  });
  it('home/away split', () => {
    expect(computeTable(ms, { kind: 'home', source: 'openfootball' }).rows.find((r) => r.team.name === 'A')!.played).toBe(1);
  });
  it('form guide counts shoot-out wins', () => {
    const pens = m('5', 'A', 'B', [1, 1], '2026-02-01', { status: 'PEN', score: { ft: [1, 1], pen: [3, 4] } });
    expect(formGuide([pens], teamKey('B'))[0].r).toBe('W');
  });
  it('head to head', () => {
    const h = headToHead(ms, teamKey('A'), teamKey('C'));
    expect(h.aWins).toBe(1);
    expect(h.matches.length).toBe(1);
  });
  it('team leaderboards only use played matches', () => {
    const tl = teamLeaderboards(ms);
    expect(tl.find((b) => b.key === 'cleanSheets')!.rows[0].team.name).toBe('A');
  });
  it('player leaderboards exclude own goals and count penalties', () => {
    const x = m('9', 'A', 'B', [2, 1], '2026-01-05', {
      events: [
        { minute: 10, label: "10'", type: 'penalty-goal', side: 'home', player: 'Striker' },
        { minute: 20, label: "20'", type: 'own-goal', side: 'home', player: 'Unlucky' },
        { minute: 30, label: "30'", type: 'goal', side: 'away', player: 'Other' },
        { minute: 40, label: "40'", type: 'yellow', side: 'away', player: 'Other' },
      ],
    });
    const b = playerLeaderboards([x], 'openfootball');
    const goals = b.find((l) => l.key === 'goals')!;
    expect(goals.rows.map((r) => r.player)).not.toContain('Unlucky');
    expect(goals.rows.find((r) => r.player === 'Striker')!.penalties).toBe(1);
    expect(b.find((l) => l.key === 'yellow')!.rows[0].player).toBe('Other');
  });
});

describe('provider adapters', () => {
  it('openfootball: own goals credited to the benefiting side, bookings & subs parsed', () => {
    const raw = { date: '2026-06-11', time: '13:00 UTC-6', team1: 'Mexico', team2: 'South Africa', score: { ft: [2, 0], ht: [1, 0] }, goals1: [{ name: 'X OWN', minute: '9', owngoal: true }], goals2: [], bookings: [[{ minute: '23', name: 'A B', type: 'Y' }], [{ minute: '49', name: 'C D', type: 'R' }]], lineup: [{ starter: [{ name: 'GK ONE' }], bench: [], subs: [{ minute: '60', on: 'Sub ON', off: 'GK ONE' }] }, { starter: [], bench: [], subs: [] }], ground: 'Azteca, Mexico City' };
    const r = convertMatch(raw, 0, { compId: 'fifa.wc', compName: 'WC', season: '2026', sourceUrl: 'x', updatedAt: 'now' });
    expect(r.kickoff).toBe('2026-06-11T19:00:00.000Z');
    expect(r.status).toBe('FT');
    expect(r.events!.find((e) => e.type === 'own-goal')!.side).toBe('home');
    expect(r.events!.find((e) => e.type === 'red')!.side).toBe('away');
    expect(r.events!.find((e) => e.type === 'sub')!.detail).toBe('for Gk One');
    expect(r.venue).toBe('Azteca');
  });
  it('football-data: penalty shoot-outs split into regular, extra time and penalties', () => {
    const fm = { id: 1, utcDate: '2026-07-19T19:00:00Z', status: 'FINISHED', homeTeam: { name: 'Spain' }, awayTeam: { name: 'Argentina' }, score: { duration: 'PENALTY_SHOOTOUT', fullTime: { home: 5, away: 4 }, regularTime: { home: 1, away: 1 }, extraTime: { home: 0, away: 0 }, penalties: { home: 4, away: 3 }, halfTime: { home: 0, away: 1 } } };
    const r = fdConvert(fm, 'fifa.wc', 'WC', 'now');
    expect(r.status).toBe('PEN');
    expect(r.score.ft).toEqual([1, 1]);
    expect(r.score.pen).toEqual([4, 3]);
    expect(r.delayed).toBe(true);
  });
  it('openligadb: live status without a clock and scorers', () => {
    const now = Date.now();
    const om = { matchID: 7, matchDateTimeUTC: new Date(now - 30 * 60000).toISOString(), leagueSeason: 2026, matchIsFinished: false, team1: { teamName: 'FC Bayern München' }, team2: { teamName: 'Borussia Dortmund' }, matchResults: [], goals: [{ scoreTeam1: 1, scoreTeam2: 0, matchMinute: 12, goalGetterName: 'Kane', isPenalty: true }] };
    expect(olStatus(om).status).toBe('LIVE');
    const r = olConvert(om, 'ger.1', 'Bundesliga', 'now');
    expect(r.score.ft).toEqual([1, 0]);
    expect(r.events![0].type).toBe('penalty-goal');
    expect(r.minute).toBeUndefined();
  });
});

describe('deduplication across providers', () => {
  it('merges the same fixture from two providers and keeps the most advanced status', () => {
    const a = m('of-1', 'Arsenal FC', 'Chelsea FC', null, '2026-03-01');
    const b = m('fd-9', 'Arsenal', 'Chelsea', [2, 1], '2026-03-01', { sources: [{ provider: 'footballdata', id: '9' }], updatedAt: '2026-03-01T17:00:00Z' });
    const out = mergeLists([a], [b]);
    expect(out).toHaveLength(1);
    expect(out[0].status).toBe('FT');
    expect(out[0].score.ft).toEqual([2, 1]);
    expect(out[0].sources.map((s) => s.provider).sort()).toEqual(['footballdata', 'openfootball']);
  });
  it('does not merge different fixtures', () => {
    expect(mergeLists([m('1', 'A', 'B', null, '2026-03-01')], [m('2', 'A', 'B', null, '2026-04-20')])).toHaveLength(2);
  });
  it('keeps richer events when merging', () => {
    const a = m('1', 'A', 'B', [1, 0], '2026-03-01', { events: [{ minute: 5, label: "5'", type: 'goal', side: 'home', player: 'P' }, { minute: 9, label: "9'", type: 'yellow', side: 'away', player: 'Q' }] });
    const b = m('2', 'A', 'B', [1, 0], '2026-03-01', { events: [{ minute: 5, label: "5'", type: 'goal', side: 'home', player: 'P' }] });
    expect(mergeMatch(b, a).events).toHaveLength(2);
  });
});
