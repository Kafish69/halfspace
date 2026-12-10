import { Link } from 'react-router-dom';
import { byId } from '../../core/catalog';
import type { Match } from '../../core/model';
import { slug } from '../../core/util';
import { isDone, isLive, scoreOf, statusText } from '../lib/format';
import { usePrefs } from '../lib/store';
import { IconChevron, IconStar } from './icons';
import { Crest, Flag } from './ui';

const TOURNAMENTS = new Set(['fifa.wc', 'uefa.euro', 'fifa.cwc']);

export function matchHref(m: Match): string {
  if (/^(tsdb|af|sm)-/.test(m.id)) return `/match/day/${m.date}/${m.id}`;
  if (TOURNAMENTS.has(m.compId) && /^\d{4}$/.test(m.season ?? '')) return `/match/t.${m.compId}/${m.season}/${m.id}`;
  return `/match/${m.compId}/${slug(m.season ?? 'current')}/${m.id}`;
}

export function compHref(compId: string, season?: string): string {
  if (TOURNAMENTS.has(compId) && season && /^\d{4}$/.test(season)) return `/tournament/${compId}/${season}`;
  if (/^(tsdb|af|sm)\./.test(compId)) return `/explore?league=${compId}`;
  return `/competition/${compId}`;
}

export function MatchRow({ m, showComp }: { m: Match; showComp?: boolean }) {
  const prefs = usePrefs();
  const s = scoreOf(m);
  const live = isLive(m);
  const done = isDone(m);
  const w = done && s ? (s[0] > s[1] ? 'h' : s[1] > s[0] ? 'a' : m.score.pen ? (m.score.pen[0] > m.score.pen[1] ? 'h' : 'a') : '') : '';
  const fav = prefs.teams.some((t) => t.id === m.home.id || t.id === m.away.id);
  const showScore = s && (done || live);
  return (
    <Link to={matchHref(m)} className="match" aria-label={`${m.home.name} ${showScore ? s![0] : ''} ${m.away.name} ${showScore ? s![1] : ''} ${statusText(m)}`}>
      <div className={`m-time ${live ? 'live' : done ? 'ft' : ''}`}>
        {live && <><span className="live-dot" /><br /></>}
        {statusText(m)}
        {m.status === 'PEN' && m.score.pen && <div className="xs muted">{m.score.pen[0]}–{m.score.pen[1]}</div>}
      </div>
      <div className="m-teams">
        {showComp && <div className="xs muted ellipsis">{m.compName}{m.round ? ` · ${m.round}` : ''}</div>}
        <div className={`m-team ${w === 'h' ? 'win' : w === 'a' ? 'lose' : ''}`}>
          <Crest src={m.home.crest} name={m.home.name} code={m.home.code} />
          <span className="nm">{m.home.name}</span>
          {showScore && <span className="sc">{s![0]}</span>}
        </div>
        <div className={`m-team ${w === 'a' ? 'win' : w === 'h' ? 'lose' : ''}`}>
          <Crest src={m.away.crest} name={m.away.name} code={m.away.code} />
          <span className="nm">{m.away.name}</span>
          {showScore && <span className="sc">{s![1]}</span>}
        </div>
      </div>
      <div className="m-side">{fav ? <IconStar width={15} style={{ color: 'var(--accent)', fill: 'var(--accent)' }} /> : m.delayed && live ? <span className="xs muted" title="Delayed source">⏱</span> : null}</div>
    </Link>
  );
}

export function CompBlock({ compId, name, matches, sub }: { compId: string; name: string; matches: Match[]; sub?: string }) {
  const meta = byId.get(compId);
  const liveCount = matches.filter(isLive).length;
  return (
    <div className="card comp-block fade-in">
      <Link to={compHref(compId, matches[0]?.season)} className="comp-head">
        <Flag cc={meta?.cc} />
        <span className="ellipsis">{meta?.name ?? name}</span>
        {sub && <small>{sub}</small>}
        {liveCount > 0 && <span className="badge live">{liveCount} live</span>}
        <IconChevron className="chev" width={16} />
      </Link>
      {matches.map((m) => (
        <MatchRow key={m.id} m={m} />
      ))}
    </div>
  );
}

/** Group a flat match list by competition, favourites first, then by catalog tier. */
export function groupByComp(list: Match[], favComps: string[], favTeams: string[]) {
  const groups = new Map<string, Match[]>();
  for (const m of list) groups.set(m.compId, [...(groups.get(m.compId) ?? []), m]);
  const score = (id: string, ms: Match[]) => {
    let s = 0;
    if (ms.some((m) => favTeams.includes(m.home.id) || favTeams.includes(m.away.id))) s -= 1000;
    if (favComps.includes(id)) s -= 500;
    if (ms.some(isLive)) s -= 200;
    const t = byId.get(id)?.tier;
    s += t === undefined ? 50 : t * 10;
    return s;
  };
  return [...groups.entries()].sort((a, b) => score(a[0], a[1]) - score(b[0], b[1]) || a[1][0].compName.localeCompare(b[1][0].compName));
}

export function MiniMatch({ m }: { m: Match }) {
  const s = scoreOf(m);
  return (
    <Link to={matchHref(m)} className="card mini-match">
      <div className="xs muted ellipsis" style={{ marginBottom: 8 }}>{m.compName}</div>
      {[m.home, m.away].map((t, i) => (
        <div key={t.id} className="row" style={{ marginBottom: 5 }}>
          <Crest src={t.crest} name={t.name} code={t.code} />
          <span className="grow ellipsis">{t.name}</span>
          <b className="num">{s && (isDone(m) || isLive(m)) ? s[i] : ''}</b>
        </div>
      ))}
      <div className={`xs ${isLive(m) ? '' : 'muted'}`} style={{ color: isLive(m) ? 'var(--accent)' : undefined }}>{statusText(m)}</div>
    </Link>
  );
}
