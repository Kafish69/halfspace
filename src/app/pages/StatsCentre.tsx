import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Competition, CompetitionBundle, Leaderboard } from '../../core/model';
import { NoData, PlayerBoard, TeamBoard } from '../components/tables';
import { Empty, Notice, Section, Skeleton, SourceLine, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import type { TIndex } from './Tournament';

type C = Competition & { teams: number; matches: number; played: number; latest?: string };

/**
 * Statistics centre. Leaderboards are always shown per competition and season, because numbers
 * from different providers and leagues are not comparable. Cross-competition views only combine
 * figures from the same provider and method, and say so.
 */
export default function StatsCentre() {
  const { data: comps } = useData<C[]>('competitions.json');
  const { data: tours } = useData<TIndex[]>('tournaments.json');
  const [params, setParams] = useSearchParams();
  const sel = params.get('c') ?? 'eng.1';
  const kind = params.get('k') ?? 'players';
  const isTour = sel.startsWith('t:');
  const [tid, year] = isTour ? sel.slice(2).split('@') : ['', ''];
  const { data: b, error } = useData<CompetitionBundle>(!isTour && sel ? `comp/${sel}.json` : null);
  const { data: tb } = useData<{ leaderboards: Leaderboard[]; teamLeaders: { key: string; label: string; rows: any[] }[]; edition: { name: string }; generatedAt: string }>(isTour ? `tournament/${tid}/${year}.json` : null);
  useTitle('Statistics');
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p, { replace: true }); };
  const boards = isTour ? tb?.leaderboards : b?.leaderboards;
  const teamBoards = isTour ? tb?.teamLeaders.map((x) => ({ ...x, method: 'Calculated from tournament results.', rows: x.rows })) : b?.teamLeaderboards;

  return (
    <div className="fade-in">
      <h1 className="page-title">Statistics</h1>
      <p className="page-sub">Leaders by competition and season. Every number links back to its source.</p>
      <div className="row wrap" style={{ gap: 10, marginBottom: 6 }}>
        <select className="sel" value={sel} onChange={(e) => set('c', e.target.value)} aria-label="Competition">
          <optgroup label="Tournaments">
            {(tours ?? []).flatMap((t) => [...t.editions].sort((a, b) => b.year - a.year).filter((e) => e.played > 0).map((e) => <option key={t.id + e.year} value={`t:${t.id}@${e.year}`}>{e.name}</option>))}
          </optgroup>
          <optgroup label="Leagues & cups">
            {(comps ?? []).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.country}) · {c.season}</option>)}
          </optgroup>
        </select>
        <div className="pill-tabs">
          {[['players', 'Players'], ['teams', 'Teams']].map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => set('k', k)}>{l}</button>)}
        </div>
        {!isTour && <Link to={`/competition/${sel}`} className="link small">Open competition</Link>}
      </div>
      <Global />

      {error && !b && !isTour ? <Empty title="No statistics for this competition">{error}</Empty> : !boards ? <Skeleton rows={6} /> : kind === 'players' ? (
        <div className="grid-2" style={{ marginTop: 14 }}>
          {boards.length ? boards.map((l) => <div key={l.key} className="card card-pad"><div className="h2" style={{ marginBottom: 6 }}>{l.label}</div><PlayerBoard board={l} /></div>) : <NoData what="Player statistics" />}
          <MissingBoards have={boards.map((x) => x.key)} />
        </div>
      ) : (
        <div className="grid-2" style={{ marginTop: 14 }}>
          {teamBoards?.length ? teamBoards.map((t) => <div key={t.key} className="card card-pad"><div className="h2" style={{ marginBottom: 6 }}>{t.label}</div><TeamBoard board={t as any} /></div>) : <NoData what="Team statistics" />}
          <div className="card card-pad"><div className="h2">Possession, shots & xG</div><p className="small muted">Team possession, shots, shots on target and expected goals need per-match statistics that our free sources don’t provide for this competition. They appear when a provider supplies them.</p></div>
        </div>
      )}
      {(b || tb) && <SourceLine providers={(boards ?? []).map((x) => x.source).concat(['openfootball'])} at={(b ?? tb)!.generatedAt} />}
    </div>
  );
}

const ALL_BOARDS: [string, string][] = [
  ['goals', 'Top scorers'], ['assists', 'Assists'], ['appearances', 'Most appearances'], ['penalties', 'Penalties scored'], ['penaltyMisses', 'Penalties missed'],
  ['yellow', 'Yellow cards'], ['red', 'Red cards'], ['minutes', 'Minutes played'], ['cleanSheets', 'Clean sheets (goalkeepers)'], ['saves', 'Saves'],
  ['tackles', 'Successful tackles'], ['interceptions', 'Interceptions'], ['chances', 'Chances created'], ['keyPasses', 'Key passes'], ['dribbles', 'Successful dribbles'],
  ['passes', 'Successful passes'], ['ratings', 'Player ratings'],
];

function MissingBoards({ have }: { have: string[] }) {
  const missing = ALL_BOARDS.filter(([k]) => !have.includes(k));
  if (!missing.length) return null;
  return (
    <div className="card card-pad">
      <div className="h2">Not available here</div>
      <p className="small muted">These leaderboards need data our free sources don’t publish for this competition:</p>
      <div className="row wrap" style={{ gap: 6 }}>{missing.map(([k, l]) => <span key={k} className="badge off">{l}</span>)}</div>
    </div>
  );
}

/** "Global" view: only combines numbers from a single provider and method (openfootball World Cup data). */
function Global() {
  const [open, setOpen] = useState(false);
  const { data } = useData<{ allTimeScorers: { id: string; player: string; team?: string; goals: number; editions: number[] }[]; note: string }>(open ? 'tournament/fifa.wc/history.json' : null);
  return (
    <Section title="All-time" action={<button className="link" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button>}>
      {!open ? <Notice>Global “top scorer in the world” lists mix leagues of very different strength and data quality, so Halfspace doesn’t publish one. The all-time World Cup list below uses one source and one counting method across every edition.</Notice> : !data ? <Skeleton rows={4} /> : (
        <div className="card card-pad">
          <div className="h2" style={{ marginBottom: 6 }}>All-time World Cup scorers</div>
          {data.allTimeScorers.slice(0, 15).map((s, i) => <div key={s.id} className="lb-row"><span className="rk">{i + 1}</span><Link to={`/player/${s.id}`}><b>{s.player}</b><div className="meta">{s.team} · {s.editions.join(', ')}</div></Link><span className="v">{s.goals}</span></div>)}
          <div className="xs muted" style={{ marginTop: 8 }}>{data.note}</div>
        </div>
      )}
    </Section>
  );
}
