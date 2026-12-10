import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { TOURNAMENT_CENTRES } from '../../core/catalog';
import type { Leaderboard, Match, StandingTable, TeamRef } from '../../core/model';
import { isPlayed } from '../../core/stats';
import { finalScore, playerKey, winnerSide } from '../../core/util';
import { matchHref, MatchRow } from '../components/matches';
import { NoData, PlayerBoard, Standings } from '../components/tables';
import { Crest, Empty, Notice, Section, Skeleton, SourceLine, Tabs, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import { dayLabel, isLive, plural, shortDate } from '../lib/format';

interface Edition { year: number; name: string; hosts: string[]; start?: string; end?: string; teams: number; matches: number; played: number; goals: number; winner?: string; runnerUp?: string; third?: string; fourth?: string; topScorers?: { player: string; team?: string; goals: number }[]; finalScore?: string; status: string; stage?: string; format?: string; hasLineups: boolean; hasEvents: boolean }
interface TBundle {
  tournamentId: string; edition: Edition; stage: string; format: string;
  teams: (TeamRef & { group?: string; confed?: string; flag?: string })[];
  stadiums: { name: string; city: string; capacity?: number; country?: string }[];
  groups: { name: string; table: StandingTable; matchIds: string[] }[];
  knockout: { round: string; matchIds: string[] }[];
  otherRounds: { round: string; matchIds: string[] }[];
  matches: Match[]; leaderboards: Leaderboard[];
  teamLeaders: { key: string; label: string; rows: { team: TeamRef; value: number }[] }[];
  attendance?: { total: number; average: number; matches: number; top: { matchId: string; value: number }[] };
  squads?: { team: string; players: { name: string; number?: number; pos?: string; club?: string; dob?: string }[] }[];
  qualifiers?: { name: string; matches: Match[] };
  source: { provider: 'openfootball'; url: string }; generatedAt: string;
}
interface History {
  editions: Edition[]; titles: { team: string; titles: number; years: number[] }[];
  participation: { id: string; team: string; editions: number[]; matches: number; wins: number; draws: number; losses: number; gf: number; ga: number; best: string }[];
  allTimeScorers: { id: string; player: string; team?: string; goals: number; editions: number[] }[];
  memorable: { matchId: string; year: number; text: string; reason: string; goals: number }[]; note: string;
}
export interface TIndex { id: string; name: string; editions: (Edition & { stage: string; format: string })[] }

export function TournamentHub() {
  const { tid = 'fifa.wc' } = useParams();
  const { data, error } = useData<TIndex[]>('tournaments.json');
  if (error && !data) return <Empty title="Could not load tournaments">{error}</Empty>;
  if (!data) return <Skeleton />;
  const t = data.find((x) => x.id === tid);
  if (!t) return <MissingTournament tid={tid} />;
  // Prefer an in-progress edition, else the latest completed one, else the next upcoming.
  const eds = [...t.editions].sort((a, b) => b.year - a.year);
  const pick = eds.find((e) => e.status === 'in-progress') ?? eds.find((e) => e.status === 'complete') ?? eds[0];
  return <Navigate to={`/tournament/${tid}/${pick.year}`} replace />;
}

function MissingTournament({ tid }: { tid: string }) {
  const def = TOURNAMENT_CENTRES.find((t) => t.id === tid);
  useTitle(def?.name ?? 'Tournament');
  return (
    <div className="fade-in">
      <h1 className="page-title">{def?.name ?? 'Tournament'}</h1>
      <p className="page-sub">Dedicated centre</p>
      <Notice warn>
        None of our current free, open data sources publish fixtures, results or squads for the {def?.name ?? 'this tournament'}. The centre is built and ready —
        the overview, groups, bracket, statistics and history screens fill in automatically as soon as a provider (for example a football-data.org paid tier or a new open dataset) supplies it.
        We don’t invent data to fill the gap.
      </Notice>
      <div style={{ marginTop: 16 }}><Link to="/international" className="btn">Back to international football</Link></div>
    </div>
  );
}

type Tab = 'overview' | 'groups' | 'bracket' | 'matches' | 'stats' | 'history' | 'squads' | 'qualifiers';

export default function TournamentPage() {
  const { tid = 'fifa.wc', year = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const { data: index } = useData<TIndex[]>('tournaments.json');
  const { data: t, error, notFound } = useData<TBundle>(`tournament/${tid}/${year}.json`, { refreshMs: 300_000 });
  const { data: hist } = useData<History>(`tournament/${tid}/history.json`);
  const tab = (params.get('tab') as Tab) || 'overview';
  const setTab = (x: Tab) => { const p = new URLSearchParams(params); p.set('tab', x); setParams(p, { replace: true }); };
  const byId = useMemo(() => new Map((t?.matches ?? []).map((m) => [m.id, m])), [t]);
  useTitle(t?.edition.name ?? 'Tournament');
  const editions = index?.find((x) => x.id === tid)?.editions ?? [];

  if (notFound) return <Empty title="Edition not found" action={<Link to={`/tournament/${tid}`} className="btn">Latest edition</Link>} />;
  if (error && !t) return <Empty title="Could not load">{error}</Empty>;
  if (!t) return <Skeleton rows={8} />;
  const e = t.edition;
  const live = t.matches.filter(isLive);
  const upcoming = t.matches.filter((m) => m.status === 'SCHEDULED').slice(0, 6);

  return (
    <div className="fade-in">
      <div className="row wrap" style={{ alignItems: 'flex-end', gap: 12 }}>
        <div className="grow">
          <div className="small muted">{e.hosts.length ? `Hosted by ${e.hosts.join(', ')}` : 'Tournament'}</div>
          <h1 className="page-title">{e.name}</h1>
          <div className="small muted">{e.start && e.end ? `${shortDate(e.start, true)} – ${shortDate(e.end, true)}` : ''} · {t.stage}</div>
        </div>
        <select className="sel" value={year} onChange={(ev) => nav(`/tournament/${tid}/${ev.target.value}`)} aria-label="Edition">
          {[...editions].sort((a, b) => b.year - a.year).map((x) => <option key={x.year} value={x.year}>{x.year}{x.status === 'upcoming' ? ' (upcoming)' : x.status === 'in-progress' ? ' (live)' : ''}</option>)}
        </select>
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'groups', label: 'Groups', hidden: !t.groups.length },
          { id: 'bracket', label: 'Bracket', hidden: !t.knockout.length },
          { id: 'matches', label: 'Matches' },
          { id: 'stats', label: 'Stats' },
          { id: 'history', label: 'History' },
          { id: 'squads', label: 'Squads', hidden: !t.squads?.length },
          { id: 'qualifiers', label: 'Qualifiers' },
        ]}
      />

      {tab === 'overview' && (
        <div className="cols">
          <div>
            {e.winner && (
              <div className="card brief" style={{ marginBottom: 14 }}>
                <div className="xs muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}>Champions</div>
                <h3 style={{ fontSize: 30 }}>{e.winner}</h3>
                {e.finalScore && <p>Final: {e.finalScore}</p>}
              </div>
            )}
            {live.length > 0 && <Section title="Live now"><div className="card comp-block">{live.map((m) => <MatchRow key={m.id} m={m} />)}</div></Section>}
            {upcoming.length > 0 && <Section title="Coming up"><div className="card comp-block">{upcoming.map((m) => <MatchRow key={m.id} m={m} />)}</div></Section>}
            <div className="grid-3" style={{ marginTop: 14 }}>
              {[
                ['Teams', e.teams], ['Matches', `${e.played}/${e.matches}`], ['Goals', e.goals], ['Goals per match', e.played ? (e.goals / e.played).toFixed(2) : '–'],
                ...(t.attendance ? [['Total attendance', t.attendance.total.toLocaleString()], ['Average attendance', t.attendance.average.toLocaleString()]] : []),
              ].map(([k, v]) => <div key={String(k)} className="card stat-tile"><b>{v}</b><span>{k}</span></div>)}
            </div>
            <Section title="Format"><div className="card card-pad"><p style={{ margin: 0 }}>{t.format}</p>
              {(e.runnerUp || e.third) && <dl className="kv" style={{ marginTop: 12 }}>{e.winner && <><dt>Winner</dt><dd>{e.winner}</dd></>}{e.runnerUp && <><dt>Runner-up</dt><dd>{e.runnerUp}</dd></>}{e.third && <><dt>Third place</dt><dd>{e.third}</dd></>}{e.fourth && <><dt>Fourth place</dt><dd>{e.fourth}</dd></>}</dl>}
            </div></Section>
            <Section title={`Stadiums & host cities (${t.stadiums.length})`}>
              <div className="card">{t.stadiums.map((s) => <div key={s.name} className="list-link"><span className="grow"><b>{s.name}</b><div className="xs muted">{s.city}{s.country ? ` · ${s.country}` : ''}</div></span>{s.capacity && <span className="xs muted num">{s.capacity.toLocaleString()} seats</span>}</div>)}</div>
            </Section>
          </div>
          <div className="aside">
            {e.topScorers?.length ? <div className="card card-pad"><b>{tid === 'fifa.wc' ? 'Golden Boot' : 'Top scorer'}{e.status !== 'complete' ? ' race' : ''}</b>{t.leaderboards.find((l) => l.key === 'goals') && <div style={{ marginTop: 6 }}><PlayerBoard board={t.leaderboards.find((l) => l.key === 'goals')!} limit={5} showMeta /></div>}</div> : null}
            <div className="card card-pad"><b>Participating nations</b><div className="row wrap" style={{ gap: 6, marginTop: 10 }}>{t.teams.map((x) => <Link key={x.id} to={`/team/${x.id}`} className="chip">{x.flag ? x.flag + ' ' : ''}{x.name}</Link>)}</div></div>
          </div>
        </div>
      )}

      {tab === 'groups' && <div className="grid-2">{t.groups.map((g) => (
        <div key={g.name} className="card card-pad"><div className="h2" style={{ marginBottom: 6 }}>{g.name}</div><Standings table={g.table} compact />
          <details style={{ marginTop: 10 }}><summary className="small link" style={{ cursor: 'pointer' }}>Matches</summary><div style={{ marginTop: 8 }}>{g.matchIds.map((id) => byId.get(id)).filter(Boolean).map((m) => <MatchRow key={m!.id} m={m!} />)}</div></details>
        </div>))}
        <div className="xs muted">Group tables are calculated from results. Qualification for the knockout rounds also used tie-breakers and best-placed third rules that our data does not encode, so check the bracket for who actually progressed.</div>
      </div>}

      {tab === 'bracket' && <Bracket rounds={t.knockout} byId={byId} />}

      {tab === 'matches' && <TMatches t={t} />}

      {tab === 'stats' && (
        <div className="grid-2">
          {t.leaderboards.map((l) => <div key={l.key} className="card card-pad"><div className="h2" style={{ marginBottom: 6 }}>{l.key === 'goals' && tid === 'fifa.wc' ? 'Golden Boot' : l.label}</div><PlayerBoard board={l} /></div>)}
          {t.teamLeaders.map((b) => (
            <div key={b.key} className="card card-pad"><div className="h2" style={{ marginBottom: 6 }}>{b.label} (nations)</div>
              {b.rows.slice(0, 8).map((r, i) => <div key={r.team.id} className="lb-row"><span className="rk">{i + 1}</span><Link to={`/team/${r.team.id}`} className="ellipsis" style={{ fontWeight: 600 }}>{r.team.name}</Link><span className="v">{r.value}</span></div>)}
            </div>
          ))}
          {t.attendance && <div className="card card-pad"><div className="h2" style={{ marginBottom: 6 }}>Biggest crowds</div>{t.attendance.top.map((a, i) => { const m = byId.get(a.matchId)!; return <Link key={a.matchId} to={matchHref(m)} className="lb-row"><span className="rk">{i + 1}</span><span className="ellipsis">{m.home.name} v {m.away.name}<div className="meta">{m.venue}</div></span><span className="v" style={{ fontSize: 15 }}>{a.value.toLocaleString()}</span></Link>; })}</div>}
          {!e.hasEvents && <NoData what="Goal and card details" />}
          <div className="card card-pad"><div className="h2">Assists, saves & ratings</div><p className="small muted">The open World Cup dataset records goals, cards, substitutions and lineups, but not assists, saves, minutes or player ratings, so those leaderboards are not shown rather than estimated.</p></div>
        </div>
      )}

      {tab === 'history' && (hist ? <TournamentHistory h={hist} tid={tid} /> : <Skeleton />)}

      {tab === 'squads' && t.squads && <Squads squads={t.squads} />}

      {tab === 'qualifiers' && (t.qualifiers ? (
        <div>
          <Notice>Shown: {t.qualifiers.name}. Full confederation qualifying tables (UEFA, CONMEBOL, AFC, CAF, CONCACAF, OFC) are not published by our free sources; the play-off matches below are.</Notice>
          <div className="card comp-block" style={{ marginTop: 12 }}>{t.qualifiers.matches.map((m) => <MatchRow key={m.id} m={m} showComp />)}</div>
        </div>
      ) : <Notice>Qualification data for this edition is not available from our free sources. Qualifying standings for UEFA, CONMEBOL, AFC, CAF, CONCACAF and OFC need a data provider that publishes them; the screen is ready for it.</Notice>)}

      <SourceLine providers={['openfootball']} at={t.generatedAt} extra={<a className="link xs" href={t.source.url} target="_blank" rel="noopener noreferrer">Dataset</a>} />
    </div>
  );
}

function Bracket({ rounds, byId }: { rounds: { round: string; matchIds: string[] }[]; byId: Map<string, Match> }) {
  const main = rounds.filter((r) => !/third|bronze|3rd/i.test(r.round));
  const third = rounds.find((r) => /third|bronze|3rd/i.test(r.round));
  const cell = (m: Match) => {
    const s = finalScore(m.score);
    const w = isPlayed(m) ? winnerSide(m.score) : null;
    return (
      <Link key={m.id} to={matchHref(m)} className="b-match">
        {(['home', 'away'] as const).map((side, i) => (
          <div key={side} className={`b-team ${w === side ? 'w' : w && w !== 'draw' ? 'l' : ''}`}>
            <Crest src={m[side].crest} name={m[side].name} code={m[side].code} />
            <span className="nm">{m[side].name}</span>
            <span className="s">{s && isPlayed(m) ? s[i] : ''}{m.score.pen && <span className="p">({m.score.pen[i]})</span>}</span>
          </div>
        ))}
      </Link>
    );
  };
  return (
    <div>
      <div className="bracket" role="list">
        {main.map((r) => (
          <div key={r.round} className="b-round" role="listitem">
            <h4>{r.round}</h4>
            <div className="b-col">{r.matchIds.map((id) => byId.get(id)).filter(Boolean).map((m) => cell(m!))}</div>
          </div>
        ))}
      </div>
      {third && <Section title={third.round}><div style={{ maxWidth: 240 }}>{third.matchIds.map((id) => byId.get(id)).filter(Boolean).map((m) => cell(m!))}</div></Section>}
      <div className="xs muted">Scroll sideways to follow the draw. Numbers in brackets are penalty shoot-out scores; “a.e.t.” results include extra time.</div>
    </div>
  );
}

function TMatches({ t }: { t: TBundle }) {
  const days = new Map<string, Match[]>();
  for (const m of t.matches) days.set(m.date, [...(days.get(m.date) ?? []), m]);
  return <div>{[...days.entries()].map(([d, ms]) => <div key={d} className="card comp-block"><div className="comp-head">{dayLabel(d, 'short')}<small>{new Date(d).getUTCFullYear()}</small></div>{ms.map((m) => <MatchRow key={m.id} m={m} showComp={false} />)}</div>)}</div>;
}

function Squads({ squads }: { squads: NonNullable<TBundle['squads']> }) {
  const [team, setTeam] = useState(squads[0]?.team);
  const sq = squads.find((s) => s.team === team);
  return (
    <div>
      <select className="sel" value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Team">{squads.map((s) => <option key={s.team}>{s.team}</option>)}</select>
      {sq && <div className="card" style={{ marginTop: 12 }}><div className="table-wrap"><table className="t"><thead><tr><th>#</th><th className="l">Player</th><th className="l">Pos</th><th className="l">Club</th><th>Born</th></tr></thead><tbody>
        {sq.players.map((p) => <tr key={p.name}><td>{p.number}</td><td className="l"><Link to={`/player/${playerKey(p.name)}`}>{p.name}</Link></td><td className="l">{p.pos}</td><td className="l">{p.club}</td><td>{p.dob ? shortDate(p.dob, true) : ''}</td></tr>)}
      </tbody></table></div></div>}
    </div>
  );
}

function TournamentHistory({ h, tid }: { h: History; tid: string }) {
  const [view, setView] = useState<'winners' | 'nations' | 'scorers' | 'matches'>('winners');
  return (
    <div>
      <div className="pill-tabs" style={{ marginBottom: 14 }}>
        {(['winners', 'nations', 'scorers', 'matches'] as const).map((v) => <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v === 'winners' ? 'Roll of honour' : v === 'nations' ? 'Nations' : v === 'scorers' ? 'All-time scorers' : 'Memorable matches'}</button>)}
      </div>
      {view === 'winners' && (
        <div className="stack">
          <div className="grid-3">{h.titles.map((x) => <div key={x.team} className="card stat-tile"><b>{x.titles}× </b><span style={{ color: 'var(--text)', fontWeight: 600 }}>{x.team}</span><div className="xs muted">{x.years.join(', ')}</div></div>)}</div>
          <div className="card"><div className="table-wrap"><table className="t"><thead><tr><th>Year</th><th className="l">Hosts</th><th className="l">Winner</th><th className="l">Runner-up</th><th className="l">Third</th><th className="l">Top scorer</th></tr></thead><tbody>
            {[...h.editions].reverse().map((e) => <tr key={e.year}><td><Link className="link" to={`/tournament/${tid}/${e.year}`}>{e.year}</Link></td><td className="l">{e.hosts.join(', ')}</td><td className="l" style={{ fontWeight: 650 }}>{e.winner ?? (e.status === 'complete' ? '—' : e.status)}</td><td className="l">{e.runnerUp ?? ''}</td><td className="l">{e.third ?? ''}</td><td className="l">{e.topScorers?.map((s) => `${s.player} (${s.goals})`).join(', ') ?? ''}</td></tr>)}
          </tbody></table></div></div>
          <div className="xs muted">Golden Ball and other awards are not in our open sources, so they’re not listed.</div>
        </div>
      )}
      {view === 'nations' && (
        <div className="card"><div className="table-wrap"><table className="t"><thead><tr><th></th><th className="l">Nation</th><th>Apps</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th className="l">Best finish</th></tr></thead><tbody>
          {h.participation.map((p, i) => <tr key={p.id}><td>{i + 1}</td><td className="l"><Link to={`/team/${p.id}`}>{p.team}</Link></td><td>{p.editions.length}</td><td>{p.matches}</td><td>{p.wins}</td><td>{p.draws}</td><td>{p.losses}</td><td>{p.gf}</td><td>{p.ga}</td><td className="l">{p.best}</td></tr>)}
        </tbody></table></div><div className="xs muted card-pad">Results after extra time; penalty shoot-outs count as draws. Historic names (e.g. West Germany) are kept as they appear in the records.</div></div>
      )}
      {view === 'scorers' && (
        <div className="card card-pad">{h.allTimeScorers.map((s, i) => <div key={s.id} className="lb-row"><span className="rk">{i + 1}</span><Link to={`/player/${s.id}`} className="ellipsis"><b>{s.player}</b><div className="meta">{s.team} · {plural(s.editions.length, 'tournament')}: {s.editions.join(', ')}</div></Link><span className="v">{s.goals}</span></div>)}<div className="xs muted" style={{ marginTop: 8 }}>{h.note}</div></div>
      )}
      {view === 'matches' && (
        <div className="card">{h.memorable.map((m) => <Link key={m.matchId} to={`/match/t.${tid}/${m.year}/${m.matchId}`} className="list-link"><span className="badge">{m.year}</span><span className="grow">{m.text}</span><span className="xs muted">{m.reason}</span></Link>)}<div className="xs muted card-pad">Chosen by a fixed rule: every final, plus any match with 7+ goals or a 6+ goal margin.</div></div>
      )}
    </div>
  );
}
