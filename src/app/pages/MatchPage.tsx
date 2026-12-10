import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { CompetitionBundle, Lineup, Match, MatchEvent } from '../../core/model';
import { formGuide, headToHead } from '../../core/stats';
import { playerKey, slug } from '../../core/util';
import { IconBack, IconBall, IconBell, IconShare, IconSub } from '../components/icons';
import { compHref, matchHref, MatchRow } from '../components/matches';
import { Crest, Empty, FollowButton, Form, Notice, Skeleton, SourceLine, Tabs, toast, useTitle } from '../components/ui';
import { load, NotFound } from '../lib/data';
import { dayLabel, isDone, isLive, longStatus, matchLocalDate, scoreOf, shortDate } from '../lib/format';
import { applyOverlay, useLiveOverlay } from '../lib/live';
import { addReminder, removeReminder } from '../lib/notify';
import { usePrefs } from '../lib/store';
import { shareResultCard } from '../lib/share';

interface Ctx { match: Match; siblings: Match[]; history: Match[]; lineups?: Match['lineups']; at: number }

async function resolve(comp: string, season: string, id: string): Promise<Ctx> {
  if (comp === 'day') {
    const r = await load<Match[]>(`days/${season}.json`);
    const m = r.data.find((x) => x.id === id);
    if (!m) throw new NotFound(id);
    return { match: m, siblings: r.data, history: r.data, at: r.at };
  }
  if (comp.startsWith('t.')) {
    const tid = comp.slice(2);
    const r = await load<{ matches: Match[] }>(`tournament/${tid}/${season}.json`, 10 * 60_000);
    const m = r.data.matches.find((x) => x.id === id);
    if (!m) throw new NotFound(id);
    // History across all editions for head-to-head.
    const hist = await load<{ editions: { year: number }[] }>(`tournament/${tid}/history.json`, 10 * 60_000).catch(() => null);
    let history: Match[] = r.data.matches;
    if (hist) {
      const years = hist.data.editions.map((e) => e.year).filter((y) => String(y) !== season);
      const others = await Promise.all(years.map((y) => load<{ matches: Match[] }>(`tournament/${tid}/${y}.json`, 10 * 60_000).then((x) => x.data.matches).catch(() => [])));
      history = [...history, ...others.flat()];
    }
    return { match: m, siblings: r.data.matches, history, lineups: m.lineups, at: r.at };
  }
  const cur = await load<CompetitionBundle & { previousSeasons: string[] }>(`comp/${comp}.json`, 60_000);
  let bundle = cur.data, at = cur.at, path = `comp/${comp}`;
  let m = bundle.matches.find((x) => x.id === id);
  if (!m && slug(cur.data.season) !== season) {
    const r = await load<CompetitionBundle>(`comp/${comp}/${season}.json`, 10 * 60_000);
    bundle = r.data as any; at = r.at; path = `comp/${comp}/${season}`;
    m = bundle.matches.find((x) => x.id === id);
  }
  if (!m) throw new NotFound(id);
  const lu = await load<Record<string, Match['lineups']>>(`${path}.lineups.json`, 10 * 60_000).then((r) => r.data[id]).catch(() => undefined);
  // Older seasons help head-to-head.
  const prev = await Promise.all((cur.data.previousSeasons ?? []).map((s) => load<CompetitionBundle>(`comp/${comp}/${slug(s)}.json`, 10 * 60_000).then((r) => r.data.matches).catch(() => [])));
  return { match: m, siblings: bundle.matches, history: [...cur.data.matches, ...prev.flat()], lineups: lu, at };
}

type Tab = 'summary' | 'lineups' | 'stats' | 'h2h' | 'table';

export default function MatchPage() {
  const { comp = '', season = '', id = '' } = useParams();
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('summary');
  const prefs = usePrefs();
  useEffect(() => {
    setCtx(null); setErr(null); setTab('summary');
    resolve(comp, season, id).then(setCtx).catch((e) => setErr(e instanceof NotFound ? 'notfound' : String(e.message)));
  }, [comp, season, id]);
  const live = useLiveOverlay(ctx ? [ctx.match] : null, true);
  const m = useMemo(() => (ctx ? applyOverlay([ctx.match], live.overlay)[0] : null), [ctx, live.overlay]);
  useTitle(m ? `${m.home.name} v ${m.away.name}` : 'Match');

  if (err) return <Empty title={err === 'notfound' ? 'Match not found' : 'Could not load this match'} action={<Link to="/" className="btn">Back to today</Link>}>{err === 'notfound' ? 'It may have moved after the latest data sync.' : err}</Empty>;
  if (!ctx || !m) return <Skeleton rows={5} h={80} />;

  const s = scoreOf(m);
  const lineups = ctx.lineups ?? m.lineups;
  const h2h = headToHead(ctx.history.filter((x) => x.id !== m.id), m.home.id, m.away.id);
  const pastH2H = h2h.matches;
  const formH = formGuide(ctx.history.filter((x) => (x.kickoff ?? x.date) < (m.kickoff ?? m.date)), m.home.id);
  const formA = formGuide(ctx.history.filter((x) => (x.kickoff ?? x.date) < (m.kickoff ?? m.date)), m.away.id);
  const reminder = prefs.reminders.some((r) => r.matchId === m.id);
  const goals = (m.events ?? []).filter((e) => e.type === 'goal' || e.type === 'penalty-goal' || e.type === 'own-goal');
  const hasTimeline = (m.events ?? []).length > 0;
  const showScore = s && (isDone(m) || isLive(m));

  return (
    <div className="fade-in" style={{ maxWidth: 760, margin: '0 auto' }}>
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="icon-btn" onClick={() => history.back()} aria-label="Back"><IconBack /></button>
        <Link to={compHref(m.compId, m.season)} className="small muted grow ellipsis">{m.compName}{m.round ? ` · ${m.round}` : ''}</Link>
        {m.status === 'SCHEDULED' && m.kickoff && (
          <button className={`btn sm ${reminder ? 'follow on' : ''}`} onClick={() => { if (reminder) { removeReminder(m.id); toast('Reminder removed'); } else { addReminder(m, matchHref(m)); toast(prefs.notifEnabled ? 'We’ll remind you 15 minutes before kick-off' : 'Reminder saved — turn on notifications in Settings'); } }}>
            <IconBell /> {reminder ? 'Reminder on' : 'Remind me'}
          </button>
        )}
        {isDone(m) && <button className="btn sm" onClick={() => shareResultCard(m).then((r) => r && toast(r))}><IconShare /> Share</button>}
      </div>

      <div className="card hero">
        <div className="hero-comp">{dayLabel(matchLocalDate(m))}{m.venue ? ` · ${m.venue}` : ''}{m.city ? `, ${m.city}` : ''}</div>
        <div className="hero-grid">
          <Link to={`/team/${m.home.id}`} className="hero-team"><Crest src={m.home.crest} name={m.home.name} code={m.home.code} size="lg" />{m.home.name}</Link>
          <div>
            <div className="hero-score">{showScore ? `${s![0]} – ${s![1]}` : 'vs'}</div>
            {m.score.pen && <div className="small muted">Penalties {m.score.pen[0]}–{m.score.pen[1]}</div>}
          </div>
          <Link to={`/team/${m.away.id}`} className="hero-team"><Crest src={m.away.crest} name={m.away.name} code={m.away.code} size="lg" />{m.away.name}</Link>
        </div>
        <div className="hero-status">
          {isLive(m) && <span className="badge live" style={{ marginRight: 6 }}><span className="live-dot" /> Live</span>}
          {longStatus(m)}
          {m.score.ht && isDone(m) ? ` · HT ${m.score.ht[0]}–${m.score.ht[1]}` : ''}
        </div>
        {goals.length > 0 && (
          <div className="goal-list">
            <div className="h">{goals.filter((g) => g.side === 'home').map((g, i) => <div key={i}>{g.player} {g.label}{g.type === 'penalty-goal' ? ' (pen)' : g.type === 'own-goal' ? ' (OG)' : ''}</div>)}</div>
            <div className="a">{goals.filter((g) => g.side === 'away').map((g, i) => <div key={i}>{g.player} {g.label}{g.type === 'penalty-goal' ? ' (pen)' : g.type === 'own-goal' ? ' (OG)' : ''}</div>)}</div>
          </div>
        )}
        <div className="row" style={{ justifyContent: 'center', gap: 8, marginTop: 16 }}>
          <FollowButton kind="teams" item={{ id: m.home.id, name: m.home.name, crest: m.home.crest }} compact />
          <FollowButton kind="teams" item={{ id: m.away.id, name: m.away.name, crest: m.away.crest }} compact />
        </div>
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'summary', label: 'Summary' },
          { id: 'lineups', label: 'Lineups' },
          { id: 'stats', label: 'Stats' },
          { id: 'h2h', label: 'Head-to-head' },
          { id: 'table', label: 'Same round' },
        ]}
      />

      {tab === 'summary' && (
        <div className="stack">
          {hasTimeline ? <Timeline m={m} /> : (
            <Notice>{m.status === 'SCHEDULED' ? 'The match timeline appears here once the game starts, if our sources cover this competition’s events.' : 'Our sources have no minute-by-minute events for this match. Only the result is available.'}</Notice>
          )}
          {(formH.length > 0 || formA.length > 0) && (
            <div className="card card-pad">
              <b>Form before this match</b>
              {[[m.home, formH], [m.away, formA]].map(([t, f]: any) => (
                <div key={t.id} className="row" style={{ marginTop: 10 }}>
                  <Crest src={t.crest} name={t.name} code={t.code} /><span className="grow ellipsis">{t.name}</span>
                  <Form s={f.map((x: any) => x.r).join('')} />
                </div>
              ))}
              <div className="xs muted" style={{ marginTop: 8 }}>Last results in this competition available to Halfspace.</div>
            </div>
          )}
          {(m.referee || m.attendance) && (
            <div className="card card-pad">
              <dl className="kv">
                {m.referee && <><dt>Referee</dt><dd>{m.referee}</dd></>}
                {m.attendance && <><dt>Attendance</dt><dd className="num">{m.attendance.toLocaleString()}</dd></>}
                {m.venue && <><dt>Venue</dt><dd>{m.venue}{m.city ? `, ${m.city}` : ''}</dd></>}
              </dl>
            </div>
          )}
        </div>
      )}
      {tab === 'lineups' && (lineups ? <Lineups l={lineups} m={m} /> : <Notice>Lineups for this match are not in our current free sources{m.status === 'SCHEDULED' ? ' yet' : ''}.</Notice>)}
      {tab === 'stats' && (m.stats?.length ? <Stats m={m} /> : (
        <Notice>Match statistics (possession, shots, xG…) are not provided for this competition by our free sources. We don’t estimate them.</Notice>
      ))}
      {tab === 'h2h' && (
        <div className="stack">
          {pastH2H.length ? (
            <>
              <div className="card card-pad">
                <div className="row" style={{ justifyContent: 'space-around', textAlign: 'center' }}>
                  <div><div className="hero-score" style={{ fontSize: 34 }}>{h2h.aWins}</div><div className="xs muted">{m.home.name}</div></div>
                  <div><div className="hero-score" style={{ fontSize: 34, color: 'var(--muted)' }}>{h2h.draws}</div><div className="xs muted">Draws</div></div>
                  <div><div className="hero-score" style={{ fontSize: 34 }}>{h2h.bWins}</div><div className="xs muted">{m.away.name}</div></div>
                </div>
                <div className="xs muted" style={{ marginTop: 10, textAlign: 'center' }}>Previous meetings in the data Halfspace holds for this competition (results after extra time; shoot-outs counted as draws).</div>
              </div>
              <div className="card comp-block">{pastH2H.slice(0, 20).map((x) => <MatchRow key={x.id} m={x} showComp />)}</div>
            </>
          ) : <Notice>No earlier meetings between these teams in the data available for this competition.</Notice>}
        </div>
      )}
      {tab === 'table' && (
        <div className="card comp-block">
          {ctx.siblings.filter((x) => x.round === m.round && x.group === m.group).map((x) => <MatchRow key={x.id} m={x} />)}
        </div>
      )}
      <SourceLine providers={m.sources.map((x) => x.provider)} at={m.updatedAt} extra={m.delayed ? <span className="badge warn">Delayed source</span> : null} />
      {m.sources.find((x) => x.url) && <div className="xs muted" style={{ marginTop: 4 }}>Original record: <a className="link xs" href={m.sources.find((x) => x.url)!.url} target="_blank" rel="noopener noreferrer">{new URL(m.sources.find((x) => x.url)!.url!).hostname}</a></div>}
    </div>
  );
}

function evIcon(e: MatchEvent) {
  if (e.type === 'goal' || e.type === 'penalty-goal' || e.type === 'own-goal') return <IconBall width={16} style={{ color: e.type === 'own-goal' ? 'var(--loss)' : 'var(--text)' }} />;
  if (e.type === 'yellow') return <span className="card-y" />;
  if (e.type === 'red') return <span className="card-r" />;
  if (e.type === 'second-yellow') return <span><span className="card-y" /><span className="card-r" style={{ marginLeft: -4 }} /></span>;
  if (e.type === 'sub') return <IconSub width={16} />;
  return null;
}

function Timeline({ m }: { m: Match }) {
  const ev = [...(m.events ?? [])].sort((a, b) => a.minute - b.minute || (a.addedTime ?? 0) - (b.addedTime ?? 0));
  const rows: (MatchEvent | string)[] = [];
  let ht = false, ft = false;
  for (const e of ev) {
    if (!ht && e.minute > 45) { rows.push('Half-time'); ht = true; }
    if (!ft && e.minute > 90 && (m.status === 'AET' || m.status === 'PEN' || m.score.et)) { rows.push('Extra time'); ft = true; }
    rows.push(e);
  }
  const label = (e: MatchEvent) => (e.type === 'penalty-goal' ? 'Penalty' : e.type === 'own-goal' ? 'Own goal' : e.type === 'penalty-miss' ? 'Missed penalty' : e.type === 'sub' ? e.detail : e.type === 'second-yellow' ? 'Second yellow' : e.detail);
  return (
    <div className="card card-pad timeline">
      <div className="period">Kick-off</div>
      {rows.map((e, i) =>
        typeof e === 'string' ? <div key={i} className="period">{e}</div> : (
          <div key={i} className="ev">
            <div className="h">{e.side === 'home' && <>{e.player} <span className="ico">{evIcon(e)}</span>{label(e) && <small>{label(e)}</small>}</>}</div>
            <div className="min">{e.label}</div>
            <div className="a">{e.side === 'away' && <><span className="ico">{evIcon(e)}</span> {e.player}{label(e) && <small>{label(e)}</small>}</>}</div>
          </div>
        ),
      )}
      {isDone(m) && <div className="period">Full-time</div>}
    </div>
  );
}

function Lineups({ l, m }: { l: NonNullable<Match['lineups']>; m: Match }) {
  const col = (lu: Lineup, name: string) => (
    <div className="lineup">
      <h4>{name}{lu.formation ? ` · ${lu.formation}` : ''}</h4>
      <ul>{lu.starters.map((p, i) => <li key={i}><span className="no">{p.number ?? ''}</span><Link to={`/player/${playerKey(p.name)}`} className="grow ellipsis">{p.name}{p.captain ? ' (C)' : ''}</Link><span className="xs muted">{p.position ?? ''}</span></li>)}</ul>
      {lu.bench.length > 0 && <><div className="xs muted" style={{ margin: '12px 0 4px' }}>Substitutes</div><ul>{lu.bench.map((p, i) => <li key={i} className="muted"><span className="no">{p.number ?? ''}</span><Link to={`/player/${playerKey(p.name)}`} className="grow ellipsis">{p.name}</Link></li>)}</ul></>}
      {lu.coach && <div className="xs muted" style={{ marginTop: 8 }}>Coach: {lu.coach}</div>}
    </div>
  );
  return <div className="card card-pad lineups">{col(l.home, m.home.name)}{col(l.away, m.away.name)}</div>;
}

function Stats({ m }: { m: Match }) {
  return (
    <div className="card card-pad">
      {m.stats!.map((st) => {
        const h = st.home ?? 0, a = st.away ?? 0, t = h + a || 1;
        return (
          <div key={st.key} className="statbar">
            <div className="lbl"><b>{st.home ?? '–'}{st.unit ?? ''}</b><span>{st.label}</span><b>{st.away ?? '–'}{st.unit ?? ''}</b></div>
            <div className="bars"><div><i style={{ width: `${(h / t) * 100}%` }} /></div><div><i style={{ width: `${(a / t) * 100}%` }} /></div></div>
          </div>
        );
      })}
    </div>
  );
}

export { shortDate };
