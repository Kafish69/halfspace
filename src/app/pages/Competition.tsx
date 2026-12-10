import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { byId } from '../../core/catalog';
import type { CompetitionBundle, Match } from '../../core/model';
import { computeTable, isPlayed } from '../../core/stats';
import { slug } from '../../core/util';
import { MatchRow } from '../components/matches';
import { NoData, PlayerBoard, Standings, TeamBoard } from '../components/tables';
import { CoverageBadges, Empty, Flag, FollowButton, Freshness, Notice, Section, Skeleton, SourceLine, Tabs, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import { isLive, shortDate } from '../lib/format';

type Bundle = CompetitionBundle & { seasonSummaries: SeasonSummary[]; previousSeasons: string[] };
interface SeasonSummary { season: string; matches: number; played: number; goals: number; goalsPerMatch: number; homeWinPct: number; drawPct: number; leader?: string; leaderLabel: string; complete: boolean }
type Tab = 'overview' | 'table' | 'fixtures' | 'results' | 'stats' | 'teams' | 'seasons' | 'coverage';

export default function CompetitionPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const seasonSlug = params.get('season');
  const path = seasonSlug ? `comp/${id}/${seasonSlug}.json` : `comp/${id}.json`;
  const { data: b, error, notFound, at, offline } = useData<Bundle>(path, { refreshMs: 120_000 });
  const { data: cur } = useData<Bundle>(seasonSlug ? `comp/${id}.json` : null);
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'overview');
  const [tableKind, setTableKind] = useState<'total' | 'home' | 'away' | 'form'>('total');
  useTitle(b?.competition.name ?? byId.get(id)?.name ?? 'Competition');

  const matches = b?.matches ?? [];
  const results = useMemo(() => matches.filter(isPlayed).reverse(), [matches]);
  const fixtures = useMemo(() => matches.filter((m) => !isPlayed(m) && m.status !== 'UNKNOWN'), [matches]);
  const unknown = matches.filter((m) => m.status === 'UNKNOWN');
  const formTable = useFormTable(matches);

  if (notFound) return <Empty title="Competition not available" action={<Link to="/explore" className="btn">Explore competitions</Link>}>We don’t have data for this competition from our free sources right now.</Empty>;
  if (error && !b) return <Empty title="Could not load">{error}</Empty>;
  if (!b) return <Skeleton rows={8} />;

  const c = b.competition;
  const seasons = cur?.seasons ?? b.seasons;
  const currentSeason = (cur ?? b).season;
  const groups = b.standings.filter((t) => t.kind === 'total');
  const homeT = b.standings.find((t) => t.kind === 'home' && !t.group);
  const awayT = b.standings.find((t) => t.kind === 'away' && !t.group);
  const latest = results[0]?.date;
  const stale = latest && Date.now() - Date.parse(latest) > 120 * 86400000 && fixtures.length === 0;
  const lagging = c.sources.every((s) => s.provider === 'openfootball') && latest && fixtures.length > 0 && Date.now() - Date.parse(latest) > 14 * 86400000;

  return (
    <div className="fade-in">
      <div className="row wrap" style={{ gap: 14, alignItems: 'flex-start' }}>
        <div className="grow">
          <div className="small muted row" style={{ gap: 6 }}><Flag cc={byId.get(c.id)?.cc ?? c.countryCode} /> {c.country} · {c.gender === 'women' ? 'Women' : 'Men'}</div>
          <h1 className="page-title">{c.name}</h1>
          <div className="row wrap" style={{ gap: 10 }}>
            <select className="sel" value={seasonSlug ?? ''} onChange={(e) => { const p = new URLSearchParams(params); if (e.target.value) p.set('season', e.target.value); else p.delete('season'); setParams(p); }} aria-label="Season">
              {seasons.map((s) => <option key={s} value={s === currentSeason ? '' : slug(s)}>{s}{s === currentSeason ? ' (latest)' : ''}</option>)}
            </select>
            <Freshness at={at} label="Loaded" offline={offline} />
          </div>
        </div>
        <FollowButton kind="comps" item={{ id: c.id, name: c.name, sub: c.country }} />
      </div>
      {stale && <div style={{ marginTop: 12 }}><Notice warn>The newest season our free sources hold for {c.name} is {b.season}. This is shown as an archive — current fixtures for this league are not available without a paid data plan or a new open source.</Notice></div>}
      {lagging && <div style={{ marginTop: 12 }}><Notice warn>Results for this league come from a community dataset and were last updated with matches from {shortDate(latest!, true)}. Matches after that date show as “no result” until volunteers add them.</Notice></div>}

      <Tabs<Tab>
        value={tab}
        onChange={(t) => { setTab(t); const p = new URLSearchParams(params); p.set('tab', t); setParams(p, { replace: true }); }}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'table', label: groups.length > 1 ? 'Groups' : 'Table', hidden: !b.standings.length },
          { id: 'fixtures', label: 'Fixtures' },
          { id: 'results', label: 'Results' },
          { id: 'stats', label: 'Player stats' },
          { id: 'teams', label: 'Team stats' },
          { id: 'seasons', label: 'Seasons' },
          { id: 'coverage', label: 'Coverage' },
        ]}
      />

      {tab === 'overview' && (
        <div className="cols">
          <div>
            {matches.some(isLive) && <Section title="Live now"><div className="card comp-block">{matches.filter(isLive).map((m) => <MatchRow key={m.id} m={m} />)}</div></Section>}
            <Section title="Next up" action={fixtures.length > 6 ? <button className="link" onClick={() => setTab('fixtures')}>All fixtures</button> : undefined}>
              {fixtures.length ? <div className="card comp-block">{fixtures.slice(0, 6).map((m) => <MatchRow key={m.id} m={m} />)}</div> : <Notice>No upcoming fixtures in our sources for this season.</Notice>}
            </Section>
            <Section title="Latest results" action={results.length > 6 ? <button className="link" onClick={() => setTab('results')}>All results</button> : undefined}>
              {results.length ? <div className="card comp-block">{results.slice(0, 6).map((m) => <MatchRow key={m.id} m={m} />)}</div> : <Notice>No results yet.</Notice>}
            </Section>
          </div>
          <div className="aside">
            {groups[0] && <div className="card card-pad"><div className="section-head"><b>{groups.length > 1 ? groups[0].group : 'Table'}</b><button className="link" onClick={() => setTab('table')}>Full table</button></div><Standings table={{ ...groups[0], rows: groups[0].rows.slice(0, 8) }} compact /></div>}
            {b.leaderboards.find((l) => l.key === 'goals') && <div className="card card-pad"><div className="section-head"><b>Top scorers</b><button className="link" onClick={() => setTab('stats')}>More</button></div><PlayerBoard board={b.leaderboards.find((l) => l.key === 'goals')!} limit={5} showMeta={false} /></div>}
          </div>
        </div>
      )}

      {tab === 'table' && (
        <div>
          {groups.length === 1 && (homeT || awayT || formTable) && (
            <div className="pill-tabs" style={{ marginBottom: 12 }}>
              {(['total', 'home', 'away', 'form'] as const).map((k) => <button key={k} className={tableKind === k ? 'on' : ''} onClick={() => setTableKind(k)}>{k === 'total' ? 'Overall' : k === 'form' ? 'Form (last 5)' : k[0].toUpperCase() + k.slice(1)}</button>)}
            </div>
          )}
          {tableKind === 'total' || groups.length > 1 ? (
            groups.map((t, i) => <div key={i} className="card card-pad" style={{ marginBottom: 12 }}>{t.group && <div className="h2" style={{ marginBottom: 8 }}>{t.group}</div>}<Standings table={t} /></div>)
          ) : tableKind === 'form' ? (
            formTable ? <div className="card card-pad"><Standings table={formTable} /></div> : <NoData what="A form table" />
          ) : (
            (tableKind === 'home' ? homeT : awayT) ? <div className="card card-pad"><Standings table={(tableKind === 'home' ? homeT : awayT)!} /></div> : <div className="card card-pad"><Standings table={computeTable(matches, { kind: tableKind, source: 'openfootball' })} /></div>
          )}
        </div>
      )}

      {tab === 'fixtures' && <RoundList matches={[...fixtures, ...unknown]} empty="No upcoming fixtures in our sources." />}
      {tab === 'results' && <RoundList matches={results} empty="No results yet this season." />}

      {tab === 'stats' && (
        <div className="grid-2">
          {b.leaderboards.length ? b.leaderboards.map((l) => <div key={l.key} className="card card-pad"><div className="h2" style={{ marginBottom: 6 }}>{l.label}</div><PlayerBoard board={l} /></div>) : <NoData what="Player statistics" />}
          {!b.leaderboards.some((l) => l.key === 'assists') && <div className="card card-pad"><div className="h2">Assists</div><p className="small muted">Assist data is not in our free sources for this competition. It appears automatically when a provider supplies it.</p></div>}
          <div className="card card-pad"><div className="h2">Ratings, xG & advanced metrics</div><p className="small muted">Player ratings, expected goals, tackles, interceptions, key passes and dribbles require licensed event data that no free source offers for this competition. Halfspace shows them only when a provider supplies real numbers.</p></div>
        </div>
      )}

      {tab === 'teams' && (b.teamLeaderboards.length ? <div className="grid-2">{b.teamLeaderboards.map((t) => <div key={t.key} className="card card-pad"><div className="h2" style={{ marginBottom: 6 }}>{t.label}</div><TeamBoard board={t} /></div>)}</div> : <NoData what="Team statistics" />)}

      {tab === 'seasons' && <Seasons rows={b.seasonSummaries ?? []} id={c.id} current={currentSeason} />}

      {tab === 'coverage' && (
        <div className="stack">
          <div className="card card-pad"><b>What we have for {c.name}</b><div style={{ marginTop: 10 }}><CoverageBadges c={c.coverage} /></div></div>
          {c.sources.map((s) => (
            <div key={s.provider} className="card card-pad">
              <div className="row"><b className="grow">{s.provider}</b><span className="xs muted">Seasons: {s.seasons.join(', ')}</span></div>
              <div style={{ marginTop: 8 }}><CoverageBadges c={s.coverage} /></div>
              {s.note && <p className="small muted" style={{ marginBottom: 0 }}>{s.note}</p>}
              {s.latestResult && <p className="xs muted" style={{ margin: '6px 0 0' }}>Latest result in this source: {shortDate(s.latestResult, true)}</p>}
            </div>
          ))}
        </div>
      )}
      <SourceLine providers={c.sources.map((s) => s.provider)} at={b.generatedAt} />
    </div>
  );
}

function useFormTable(matches: Match[]) {
  return useMemo(() => {
    const played = matches.filter(isPlayed);
    if (played.length < 10) return null;
    const teams = new Set(played.flatMap((m) => [m.home.id, m.away.id]));
    const recent: Match[] = [];
    for (const t of teams) recent.push(...played.filter((m) => m.home.id === t || m.away.id === t).slice(-5));
    const uniq = [...new Map(recent.map((m) => [m.id, m])).values()];
    const tbl = computeTable(uniq, { source: 'openfootball' });
    return { ...tbl, note: 'Form table: each team’s last 5 matches only (some fixtures count for both teams). Calculated by Halfspace.' };
  }, [matches]);
}

function RoundList({ matches, empty }: { matches: Match[]; empty: string }) {
  const [limit, setLimit] = useState(8);
  if (!matches.length) return <Notice>{empty}</Notice>;
  const rounds: [string, Match[]][] = [];
  for (const m of matches) {
    const k = m.round ?? shortDate(m.date);
    const last = rounds[rounds.length - 1];
    if (last && last[0] === k) last[1].push(m); else rounds.push([k, [m]]);
  }
  return (
    <div>
      {rounds.slice(0, limit).map(([r, ms], i) => (
        <div key={r + i} className="card comp-block">
          <div className="comp-head"><span>{r}</span><small>{ms[0].group ?? ''}</small></div>
          {ms.map((m) => <MatchRow key={m.id} m={m} />)}
        </div>
      ))}
      {rounds.length > limit && <button className="btn" onClick={() => setLimit(limit + 10)}>Show more</button>}
    </div>
  );
}

function Seasons({ rows, id, current }: { rows: SeasonSummary[]; id: string; current: string }) {
  if (!rows.length) return <NoData what="Season history" />;
  return (
    <div className="card card-pad">
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th className="l" style={{ textAlign: 'left' }}>Season</th><th>Played</th><th>Goals</th><th>Goals/match</th><th>Home wins</th><th>Draws</th><th className="l">Top of table</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.season}>
                <td className="l" style={{ textAlign: 'left', color: 'var(--text)' }}><Link to={r.season === current ? `/competition/${id}` : `/competition/${id}?season=${slug(r.season)}`} className="link">{r.season}</Link></td>
                <td>{r.played}/{r.matches}</td><td>{r.goals}</td><td>{r.goalsPerMatch}</td><td>{r.homeWinPct}%</td><td>{r.drawPct}%</td>
                <td className="l">{r.leader ?? '–'} {r.leader && <span className="xs muted">({r.complete ? 'final, calculated' : 'incomplete'})</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="xs muted" style={{ marginTop: 10 }}>Season comparison uses the same source and method for every season (results-based table, 3 points per win), so seasons are comparable. Official champions can differ where play-offs or point deductions applied.</div>
    </div>
  );
}
