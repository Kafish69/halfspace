import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { isPlayed } from '../../core/stats';
import { Crest, Empty, FollowButton, Form, Notice, Section, Skeleton, Tabs, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import { shortDate } from '../lib/format';

interface TeamData {
  id: string; name: string; crest?: string; national: boolean; flag?: string; code?: string; confed?: string; country?: string; venue?: string;
  competitions: { id: string; name: string; season: string; href: string }[];
  matches: { id: string; href: string; date: string; comp: string; home: string; away: string; hs?: number; as?: number; status: string; pen?: string }[];
}
interface WCSquad { squads?: { team: string; players: { name: string; number?: number; pos?: string; club?: string; dob?: string }[] }[]; edition: { year: number } }
interface Hist { participation: { id: string; team: string; editions: number[]; matches: number; wins: number; draws: number; losses: number; gf: number; ga: number; best: string }[] }

export function TeamPage() {
  const { id = '' } = useParams();
  const { data: t, notFound, error } = useData<TeamData>(`teams/${id}.json`);
  const { data: wc } = useData<Hist>(t?.national ? 'tournament/fifa.wc/history.json' : null);
  const { data: euro } = useData<Hist>(t?.national ? 'tournament/uefa.euro/history.json' : null);
  const { data: wc26 } = useData<WCSquad>(t?.national ? 'tournament/fifa.wc/2026.json' : null);
  const [tab, setTab] = useState<'overview' | 'fixtures' | 'results' | 'squad' | 'history'>('overview');
  useTitle(t?.name ?? 'Team');
  const now = new Date().toISOString().slice(0, 10);
  const results = useMemo(() => (t?.matches ?? []).filter((m) => m.hs != null && ['FT', 'AET', 'PEN'].includes(m.status)), [t]);
  const fixtures = useMemo(() => (t?.matches ?? []).filter((m) => m.status === 'SCHEDULED' && m.date >= now).reverse(), [t]);
  if (notFound) return <Empty title="Team not found" action={<Link to="/search" className="btn">Search</Link>}>We don’t have data for this team in our current sources.</Empty>;
  if (error && !t) return <Empty title="Could not load">{error}</Empty>;
  if (!t) return <Skeleton rows={6} />;
  const form = results.slice(0, 5).reverse().map((m) => {
    const home = m.home === t.name;
    const [f, a] = home ? [m.hs!, m.as!] : [m.as!, m.hs!];
    if (f !== a) return f > a ? 'W' : 'L';
    if (m.pen) { const [ph, pa] = m.pen.split('-').map(Number); return (home ? ph > pa : pa > ph) ? 'W' : 'L'; }
    return 'D';
  }).join('');
  const squad = wc26?.squads?.find((s) => s.team === t.name);
  const wcRec = wc?.participation.find((p) => p.id === t.id);
  const euroRec = euro?.participation.find((p) => p.id === t.id);
  const latestComps = [...new Map(t.competitions.map((c) => [c.id, c])).values()].slice(0, 12);
  const row = (m: TeamData['matches'][number]) => (
    <Link key={m.id} to={m.href} className="list-link">
      <span className="xs muted" style={{ width: 70 }}>{shortDate(m.date, true)}</span>
      <span className="grow ellipsis"><span style={{ fontWeight: m.home === t.name ? 650 : 400 }}>{m.home}</span> <b className="num">{m.hs != null && m.status !== 'SCHEDULED' ? `${m.hs}–${m.as}` : 'v'}</b> <span style={{ fontWeight: m.away === t.name ? 650 : 400 }}>{m.away}</span>{m.pen && <span className="xs muted"> ({m.pen} pens)</span>}<div className="xs muted ellipsis">{m.comp}</div></span>
    </Link>
  );
  return (
    <div className="fade-in">
      <div className="row" style={{ gap: 16 }}>
        <Crest src={t.crest} name={t.name} code={t.code} size="lg" />
        <div className="grow">
          <div className="small muted">{t.national ? `${t.flag ?? ''} National team${t.confed ? ' · ' + t.confed : ''}` : t.country ?? 'Club'}</div>
          <h1 className="page-title">{t.name}</h1>
          {form && <Form s={form} />}
        </div>
        <FollowButton kind="teams" item={{ id: t.id, name: t.name, crest: t.crest, sub: t.national ? 'National team' : t.country }} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'fixtures', label: 'Fixtures' }, { id: 'results', label: 'Results' }, { id: 'squad', label: 'Squad' }, { id: 'history', label: 'History', hidden: !t.national }]} />
      {tab === 'overview' && (
        <div className="cols">
          <div>
            <Section title="Next match">{fixtures[0] ? <div className="card">{row(fixtures[0])}</div> : <Notice>No upcoming match in our sources.</Notice>}</Section>
            <Section title="Recent results">{results.length ? <div className="card">{results.slice(0, 6).map(row)}</div> : <Notice>No results in our sources.</Notice>}</Section>
          </div>
          <div className="aside">
            <div className="card card-pad">
              <dl className="kv">
                {t.venue && <><dt>Home ground</dt><dd>{t.venue}</dd></>}
                {t.code && <><dt>Code</dt><dd>{t.code}</dd></>}
                {wcRec && <><dt>World Cups</dt><dd>{wcRec.editions.length} · best {wcRec.best}</dd></>}
                {euroRec && <><dt>EUROs</dt><dd>{euroRec.editions.length} · best {euroRec.best}</dd></>}
                <dt>Matches held</dt><dd>{t.matches.length}</dd>
              </dl>
              <div className="xs muted" style={{ marginTop: 10 }}>Founded year, manager and honours aren’t in our free sources, so they’re left out rather than guessed.</div>
            </div>
            <div className="card card-pad"><b>Competitions</b>{latestComps.map((c) => <Link key={c.id + c.season} to={c.href} className="list-link" style={{ padding: '8px 0' }}><span className="grow ellipsis">{c.name}</span><span className="xs muted">{c.season}</span></Link>)}</div>
          </div>
        </div>
      )}
      {tab === 'fixtures' && (fixtures.length ? <div className="card">{fixtures.map(row)}</div> : <Notice>No upcoming fixtures in our sources.</Notice>)}
      {tab === 'results' && (results.length ? <div className="card">{results.slice(0, 200).map(row)}</div> : <Notice>No results in our sources.</Notice>)}
      {tab === 'squad' && (squad ? (
        <div className="card"><div className="xs muted card-pad">World Cup 2026 squad</div><div className="table-wrap"><table className="t"><thead><tr><th>#</th><th className="l">Player</th><th className="l">Pos</th><th className="l">Club</th></tr></thead><tbody>{squad.players.map((p) => <tr key={p.name}><td>{p.number}</td><td className="l">{p.name}</td><td className="l">{p.pos}</td><td className="l">{p.club}</td></tr>)}</tbody></table></div></div>
      ) : <Notice>A current squad list for {t.name} isn’t published by our free sources. Players who appeared in recorded lineups are searchable and have their own pages.</Notice>)}
      {tab === 'history' && (
        <div className="grid-2">
          {[['FIFA World Cup', wcRec, 'fifa.wc'], ['UEFA EURO', euroRec, 'uefa.euro']].filter(([, r]) => r).map(([name, r, tid]: any) => (
            <div key={tid} className="card card-pad"><div className="h2">{name}</div>
              <dl className="kv" style={{ marginTop: 10 }}><dt>Appearances</dt><dd>{r.editions.length}</dd><dt>Best finish</dt><dd>{r.best}</dd><dt>Record</dt><dd>P{r.matches} W{r.wins} D{r.draws} L{r.losses} · {r.gf}:{r.ga}</dd></dl>
              <div className="row wrap" style={{ gap: 5, marginTop: 10 }}>{r.editions.map((y: number) => <Link key={y} to={`/tournament/${tid}/${y}`} className="chip">{y}</Link>)}</div>
            </div>
          ))}
          {!wcRec && !euroRec && <Notice>No tournament history in our sources for this team.</Notice>}
        </div>
      )}
    </div>
  );
}

interface PlayerData { id: string; name: string; teams: string[]; nation?: string; dob?: string; pos?: string; club?: string; number?: number; rows: { comp: string; compId: string; season: string; apps: number; goals: number; pens: number; yellow: number; red: number; href: string }[] }

export function PlayerPage() {
  const { id = '' } = useParams();
  const { data, error } = useData<PlayerData[]>(`players/${id.slice(0, 2)}.json`, { maxAgeMs: 10 * 60_000 });
  const p = data?.find((x) => x.id === id);
  useTitle(p?.name ?? 'Player');
  if (error && !data) return <Empty title="Player not found">{error}</Empty>;
  if (!data) return <Skeleton rows={5} />;
  if (!p) return <Empty title="Player not found" action={<Link to="/search" className="btn">Search</Link>}>We have no recorded appearances for this player in our sources.</Empty>;
  const tot = p.rows.reduce((a, r) => ({ apps: a.apps + r.apps, goals: a.goals + r.goals, y: a.y + r.yellow, r: a.r + r.red }), { apps: 0, goals: 0, y: 0, r: 0 });
  const age = p.dob ? Math.floor((Date.now() - Date.parse(p.dob)) / (365.25 * 86400000)) : null;
  return (
    <div className="fade-in" style={{ maxWidth: 820 }}>
      <div className="row" style={{ gap: 16 }}>
        <span className="avatar" style={{ width: 64, height: 64, fontSize: 20 }}>{p.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
        <div className="grow">
          <div className="small muted">{[p.pos && { GK: 'Goalkeeper', DF: 'Defender', MF: 'Midfielder', FW: 'Forward' }[p.pos], p.nation, p.club].filter(Boolean).join(' · ') || p.teams.join(' · ')}</div>
          <h1 className="page-title">{p.name}</h1>
        </div>
        <FollowButton kind="players" item={{ id: p.id, name: p.name, sub: p.club ?? p.teams[0] }} />
      </div>
      <div className="grid-3" style={{ marginTop: 16 }}>
        {[['Appearances', tot.apps], ['Goals', tot.goals], ['Goals per app', tot.apps ? (tot.goals / tot.apps).toFixed(2) : '–'], ['Yellow cards', tot.y], ['Red cards', tot.r], ...(age ? [['Age', age]] : [])].map(([k, v]) => <div key={String(k)} className="card stat-tile"><b>{v}</b><span>{k}</span></div>)}
      </div>
      <Section title="By competition & season">
        <div className="card"><div className="table-wrap"><table className="t"><thead><tr><th></th><th className="l">Competition</th><th className="l">Season</th><th>Apps</th><th>Goals</th><th>Pens</th><th>YC</th><th>RC</th></tr></thead><tbody>
          {p.rows.map((r, i) => <tr key={r.compId + r.season}><td>{i + 1}</td><td className="l"><Link to={r.href} className="link">{r.comp}</Link></td><td className="l">{r.season}</td><td>{r.apps || '–'}</td><td>{r.goals}</td><td>{r.pens}</td><td>{r.yellow}</td><td>{r.red}</td></tr>)}
        </tbody></table></div></div>
      </Section>
      <Notice>Figures are counted from the lineups and match events in our open sources, so they only cover competitions we hold full match details for. “–” appearances means lineups weren’t recorded there. Photos, height, minutes, ratings and transfer history aren’t in our free sources.</Notice>
    </div>
  );
}

export { isPlayed };
