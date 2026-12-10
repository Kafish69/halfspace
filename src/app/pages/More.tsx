import { Link } from 'react-router-dom';
import type { Match } from '../../core/model';
import { addDays } from '../../core/util';
import { IconBell, IconCalendar, IconChevron, IconGlobe, IconInfo, IconNews, IconSearch, IconStar, IconSwap, IconTrophy } from '../components/icons';
import { matchHref } from '../components/matches';
import { Notice, Section, Skeleton, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import { localDate, time } from '../lib/format';
import { usePrefs } from '../lib/store';
import { useEffect, useState, type ReactElement } from 'react';
import { load } from '../lib/data';

export default function More() {
  const p = usePrefs();
  useTitle('More');
  const items: [string, string, ReactElement, string?][] = [
    ['/following', 'Following', <IconStar />, `${p.teams.length + p.comps.length + p.players.length} followed`],
    ['/calendar', 'Match calendar', <IconCalendar />],
    ['/search', 'Search', <IconSearch />],
    ['/international', 'International football', <IconGlobe />],
    ['/tournament/fifa.wc', 'World Cup centre', <IconTrophy />],
    ['/transfers', 'Transfer centre', <IconSwap />],
    ['/news', 'News', <IconNews />],
    ['/settings', 'Settings & notifications', <IconBell />, p.notifEnabled ? 'Notifications on' : 'Notifications off'],
    ['/sources', 'Data sources & coverage', <IconInfo />],
    ['/about', 'About, privacy & terms', <IconInfo />],
  ];
  return (
    <div className="fade-in" style={{ maxWidth: 640 }}>
      <h1 className="page-title">More</h1>
      <div className="card" style={{ marginTop: 12 }}>
        {items.map(([to, l, icon, sub]) => (
          <Link key={to} to={to} className="list-link">
            <span className="muted" style={{ width: 22, display: 'inline-flex' }}>{icon}</span>
            <span className="grow">{l}{sub && <div className="xs muted">{sub}</div>}</span>
            <IconChevron width={16} className="muted" />
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Calendar of upcoming fixtures, with followed teams highlighted. */
export function Calendar() {
  const { data: days } = useData<{ date: string; count: number }[]>('days.json');
  const p = usePrefs();
  const [mine, setMine] = useState<Match[] | null>(null);
  useTitle('Calendar');
  const today = localDate();
  useEffect(() => {
    if (!days) return;
    const ids = new Set(p.teams.map((t) => t.id));
    const future = days.filter((d) => d.date >= addDays(today, -1));
    Promise.all(future.map((d) => load<Match[]>(`days/${d.date}.json`).then((r) => r.data).catch(() => [] as Match[]))).then((all) =>
      setMine(all.flat().filter((m) => (ids.has(m.home.id) || ids.has(m.away.id)) && m.status === 'SCHEDULED')),
    );
  }, [days, p.teams.length]);
  const max = Math.max(1, ...(days ?? []).map((d) => d.count));
  return (
    <div className="fade-in" style={{ maxWidth: 820 }}>
      <h1 className="page-title">Match calendar</h1>
      <p className="page-sub">Fixture volume by day across all our sources. Tap a day to open it.</p>
      {!days ? <Skeleton /> : (
        <div className="grid-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))' }}>
          {days.map((d) => (
            <Link key={d.date} to={`/?d=${d.date}`} className="card stat-tile" style={{ borderColor: d.date === today ? 'var(--accent)' : undefined }}>
              <span>{new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d.date + 'T12:00:00Z'))}</span>
              <b style={{ fontSize: 22 }}>{d.count}</b>
              <div style={{ height: 4, background: 'var(--surface-2)', borderRadius: 4, marginTop: 6 }}><div style={{ width: `${(d.count / max) * 100}%`, height: '100%', background: 'var(--accent)', borderRadius: 4 }} /></div>
            </Link>
          ))}
        </div>
      )}
      <Section title="Your upcoming matches">
        {!p.teams.length ? <Notice>Follow teams to see their fixtures here.</Notice> : !mine ? <Skeleton rows={3} /> : !mine.length ? <Notice>No upcoming fixtures for your teams in the next three weeks of data.</Notice> : (
          <div className="card">{mine.sort((a, b) => (a.kickoff ?? a.date).localeCompare(b.kickoff ?? b.date)).map((m) => <Link key={m.id} to={matchHref(m)} className="list-link"><span className="xs muted" style={{ width: 90 }}>{new Date(m.kickoff ?? m.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}{m.kickoff ? ' ' + time(m.kickoff) : ''}</span><span className="grow ellipsis">{m.home.name} v {m.away.name}<div className="xs muted">{m.compName}</div></span></Link>)}</div>
        )}
      </Section>
    </div>
  );
}
