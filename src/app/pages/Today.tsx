import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Match, NewsItem, SyncMeta } from '../../core/model';
import { addDays } from '../../core/util';
import { CompBlock, groupByComp, matchHref, MatchRow } from '../components/matches';
import { Empty, Freshness, Notice, Section, Skeleton, useTitle } from '../components/ui';
import { load, useData } from '../lib/data';
import { dayLabel, isDone, isLive, localDate, matchLocalDate, plural, time, until } from '../lib/format';
import { applyOverlay, useLiveOverlay } from '../lib/live';
import { processMatches, scheduleReminders } from '../lib/notify';
import { setPrefs, usePrefs } from '../lib/store';

type Filter = 'all' | 'live' | 'upcoming' | 'finished' | 'favourites';

function useDay(date: string) {
  const [state, set] = useState<{ matches: Match[] | null; at: number | null; offline: boolean; error: string | null }>({ matches: null, at: null, offline: false, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const files = [addDays(date, -1), date, addDays(date, 1)];
    Promise.all(files.map((f) => load<Match[]>(`days/${f}.json`, 60_000).catch((e) => (e?.name === 'NotFound' || /NotFound|days\//.test(String(e)) ? { data: [] as Match[], at: Date.now(), offline: false } : Promise.reject(e)))))
      .then((rs) => {
        if (!alive) return;
        const seen = new Set<string>();
        const all = rs.flatMap((r) => r.data).filter((m) => matchLocalDate(m) === date && !seen.has(m.id) && seen.add(m.id) !== undefined);
        set({ matches: all, at: Math.min(...rs.map((r) => r.at)), offline: rs.some((r) => r.offline), error: null });
      })
      .catch((e) => alive && set((s) => ({ ...s, error: String(e?.message ?? e), matches: s.matches ?? [] })));
    return () => { alive = false; };
  }, [date, tick]);
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === 'visible' && setTick((t) => t + 1), 120_000);
    return () => clearInterval(id);
  }, []);
  return state;
}

export default function Today() {
  const prefs = usePrefs();
  const [params, setParams] = useSearchParams();
  const today = localDate();
  const date = params.get('d') ?? today;
  const filter = (params.get('f') as Filter) ?? 'all';
  const { data: meta } = useData<SyncMeta>('meta.json', { refreshMs: 300_000 });
  const { data: news } = useData<NewsItem[]>('news.json');
  const day = useDay(date);
  const live = useLiveOverlay(day.matches, date === today);
  const matches = useMemo(() => (day.matches ? applyOverlay(day.matches, live.overlay) : null), [day.matches, live.overlay]);
  useTitle(date === today ? 'Today' : dayLabel(date));

  useEffect(() => {
    if (matches) {
      processMatches(matches, matchHref);
      scheduleReminders(matches, matchHref);
    }
  }, [matches]);

  const favTeams = prefs.teams.map((t) => t.id);
  const favComps = prefs.comps.map((c) => c.id);
  const isFav = (m: Match) => favTeams.includes(m.home.id) || favTeams.includes(m.away.id) || favComps.includes(m.compId);
  const visible = (matches ?? []).filter((m) => !prefs.muted.includes(m.compId) || isFav(m));
  const filtered = visible.filter((m) =>
    filter === 'live' ? isLive(m) : filter === 'upcoming' ? m.status === 'SCHEDULED' : filter === 'finished' ? isDone(m) : filter === 'favourites' ? isFav(m) : true,
  );
  const personal = prefs.feed === 'personal' && (favTeams.length > 0 || favComps.length > 0);
  const groups = groupByComp(filtered, favComps, favTeams);
  const counts = {
    all: visible.length, live: visible.filter(isLive).length, upcoming: visible.filter((m) => m.status === 'SCHEDULED').length,
    finished: visible.filter(isDone).length, favourites: visible.filter(isFav).length,
  };
  const setQ = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v === null) p.delete(k); else p.set(k, v);
    setParams(p, { replace: true });
  };

  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pr = stripRef.current;
    const el = pr?.querySelector<HTMLElement>('.day.on');
    if (pr && el) pr.scrollLeft = el.offsetLeft - pr.clientWidth / 2 + el.clientWidth / 2;
  }, [date]);
  const dates = Array.from({ length: 15 }, (_, i) => addDays(today, i - 7));
  const available = new Set(meta?.days ?? []);

  return (
    <div className="cols">
      <div>
        <h1 className="page-title">{date === today ? 'Today' : dayLabel(date)}</h1>
        <div className="row wrap" style={{ gap: 12, marginBottom: 6 }}>
          <span className="muted small">{matches ? `${plural(visible.length, 'match', 'matches')}${counts.live ? ` · ${counts.live} live` : ''}` : 'Loading…'}</span>
          <Freshness at={meta?.generatedAt} label="Data synced" offline={day.offline} />
          {live.active && live.lastAt && <span className="badge live"><span className="live-dot" /> Live goals on</span>}
        </div>

        <div className="datestrip" role="tablist" aria-label="Choose date" ref={stripRef}>
          {dates.map((d) => {
            const dt = new Date(d + 'T12:00:00Z');
            return (
              <button key={d} className={`day ${d === date ? 'on' : ''}`} onClick={() => setQ('d', d === today ? null : d)} aria-selected={d === date}>
                <span>{d === today ? 'Today' : new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(dt)}</span>
                <b>{dt.getUTCDate()}</b>
                {available.has(d) && <div className="pip" />}
              </button>
            );
          })}
        </div>

        <div className="row" style={{ justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
          <div className="chips">
            {(['all', 'live', 'upcoming', 'finished', 'favourites'] as Filter[]).map((f) => (
              <button key={f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setQ('f', f === 'all' ? null : f)}>
                {f[0].toUpperCase() + f.slice(1)}
                <span className="count">{counts[f]}</span>
              </button>
            ))}
          </div>
        </div>

        {date === today && personal && <Brief matches={visible.filter(isFav)} />}

        {!matches ? (
          <Skeleton rows={7} h={58} />
        ) : day.error && !matches.length ? (
          <Empty title="We couldn't load matches">Check your connection. {day.error}</Empty>
        ) : !filtered.length ? (
          <EmptyDay filter={filter} date={date} total={visible.length} />
        ) : (
          <>
            {personal && filter === 'all' && prefs.feed === 'personal' ? (
              <PersonalFeed groups={groups} isFav={isFav} />
            ) : (
              groups.map(([id, ms]) => <CompBlock key={id} compId={id} name={ms[0].compName} matches={ms} sub={ms[0].round} />)
            )}
          </>
        )}
        {matches && matches.some((m) => m.delayed) && (
          <div style={{ marginTop: 10 }}><Notice>Some scores come from a free data plan that is delayed by several minutes. Live goals for German competitions and the Champions League come straight from OpenLigaDB.</Notice></div>
        )}
      </div>

      <aside className="aside">
        <div className="card card-pad">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <b>Your feed</b>
            <div className="pill-tabs">
              <button className={prefs.feed === 'personal' ? 'on' : ''} onClick={() => setPrefs((p) => ({ ...p, feed: 'personal' }))}>For you</button>
              <button className={prefs.feed === 'global' ? 'on' : ''} onClick={() => setPrefs((p) => ({ ...p, feed: 'global' }))}>Everything</button>
            </div>
          </div>
          {prefs.teams.length === 0 && prefs.comps.length === 0 ? (
            <p className="small muted" style={{ marginBottom: 0 }}>Follow a club, national team or league and Halfspace puts their matches first and tells you when something happens. <Link to="/explore" className="link">Find teams</Link></p>
          ) : (
            <div className="row wrap" style={{ gap: 6, marginTop: 12 }}>
              {[...prefs.teams, ...prefs.comps].slice(0, 12).map((f) => (
                <Link key={f.id} to={prefs.teams.includes(f as any) ? `/team/${f.id}` : `/competition/${f.id}`} className="chip">{f.name}</Link>
              ))}
              <Link to="/following" className="chip">Manage</Link>
            </div>
          )}
        </div>
        {news && news.length > 0 && (
          <div className="card card-pad">
            <div className="section-head"><b>Headlines</b><Link to="/news" className="link">All news</Link></div>
            {news.slice(0, 5).map((n) => (
              <a key={n.id} href={n.url} target="_blank" rel="noopener noreferrer" className="news-item" style={{ padding: '10px 0' }}>
                <h3 style={{ fontSize: 14 }}>{n.title}</h3>
                <span className="xs muted">{n.source}</span>
              </a>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}

function PersonalFeed({ groups, isFav }: { groups: [string, Match[]][]; isFav: (m: Match) => boolean }) {
  const mine = groups.flatMap(([, ms]) => ms).filter(isFav);
  const rest = groups.map(([id, ms]) => [id, ms.filter((m) => !isFav(m))] as [string, Match[]]).filter(([, ms]) => ms.length);
  return (
    <>
      {mine.length > 0 && (
        <Section title="Your matches">
          <div className="card comp-block">{mine.map((m) => <MatchRow key={m.id} m={m} showComp />)}</div>
        </Section>
      )}
      {rest.length > 0 && (
        <Section title="Around the world">
          {rest.map(([id, ms]) => <CompBlock key={id} compId={id} name={ms[0].compName} matches={ms} sub={ms[0].round} />)}
        </Section>
      )}
    </>
  );
}

function Brief({ matches }: { matches: Match[] }) {
  const liveNow = matches.filter(isLive);
  const next = matches.filter((m) => m.status === 'SCHEDULED' && m.kickoff).sort((a, b) => a.kickoff!.localeCompare(b.kickoff!));
  const done = matches.filter(isDone);
  let headline = 'A quiet day for your teams.';
  let sub = 'Nothing from the teams you follow today. Here is everything else going on.';
  if (liveNow.length) { headline = liveNow.length === 1 ? 'Your team is playing right now.' : `${liveNow.length} of your matches are live.`; sub = 'Tap in for goals as they land.'; }
  else if (next.length) {
    const soon = Date.parse(next[0].kickoff!) - Date.now() < 3600_000;
    headline = soon ? `Kick-off ${until(next[0].kickoff!)}.` : next.length === 1 ? 'Your team plays today.' : `${next.length} matches for you today.`;
    sub = `${next[0].home.name} v ${next[0].away.name} at ${time(next[0].kickoff!)}.`;
  } else if (done.length) { headline = 'That’s a wrap for today.'; sub = 'Here’s how your teams got on.'; }
  return (
    <div className="card brief fade-in" style={{ marginBottom: 14 }}>
      <div className="xs muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>My football day</div>
      <h3>{headline}</h3>
      <p>{sub}</p>
      {matches.length > 0 && (
        <ul>
          {[...liveNow, ...next, ...done].slice(0, 4).map((m) => (
            <li key={m.id}><Link to={matchHref(m)} className="row grow"><span className="grow ellipsis">{m.home.name} v {m.away.name}</span><span className="xs muted">{isLive(m) ? 'Live' : isDone(m) ? 'FT' : m.kickoff ? time(m.kickoff) : ''}</span></Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmptyDay({ filter, date, total }: { filter: Filter; date: string; total: number }) {
  if (filter === 'live') return <Empty title="Nothing live right now">{total ? 'Matches on this day are either finished or still to come.' : 'No matches in our sources for this day.'}</Empty>;
  if (filter === 'favourites') return <Empty title="None of your teams play" action={<Link to="/explore" className="btn">Follow more teams</Link>}>Follow clubs, national teams or leagues to see them here first.</Empty>;
  return (
    <Empty title={`No matches ${date === localDate() ? 'today' : 'on this day'}`}>
      Our free sources have no fixtures for {dayLabel(date).toLowerCase()}. Coverage depends on what each provider offers — see <Link to="/sources" className="link">data coverage</Link>.
    </Empty>
  );
}
