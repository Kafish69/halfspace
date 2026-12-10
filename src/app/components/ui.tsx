import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { flag as flagEmoji } from '../../core/catalog';
import type { Coverage, ProviderId } from '../../core/model';
import { ago, initials } from '../lib/format';
import { isFollowing, toggleFollow, usePrefs, type Follow } from '../lib/store';
import { IconInfo, IconStar } from './icons';

export function Crest({ src, name, code, size = 'sm' }: { src?: string; name: string; code?: string; size?: 'sm' | 'md' | 'lg' }) {
  const [broken, setBroken] = useState(false);
  const cls = `crest ${size === 'sm' ? '' : size}`;
  if (src && !broken) return <img className={cls} src={src} alt="" loading="lazy" onError={() => setBroken(true)} />;
  return <span className={`${cls} ph`} aria-hidden>{code ? code.slice(0, 3).toUpperCase() : initials(name)}</span>;
}

export function Flag({ cc }: { cc?: string }) {
  const f = flagEmoji(cc);
  return f ? <span className="flag" aria-hidden>{f}</span> : null;
}

export function Freshness({ at, label = 'Updated', offline }: { at?: number | string | null; label?: string; offline?: boolean }) {
  const [, force] = useState(0);
  useEffect(() => {
    const id = setInterval(() => force((x) => x + 1), 30000);
    return () => clearInterval(id);
  }, []);
  if (!at) return null;
  const t = typeof at === 'number' ? at : Date.parse(at);
  const age = Date.now() - t;
  const cls = offline ? 'off' : age > 3 * 3600_000 ? 'stale' : '';
  return (
    <span className={`fresh ${cls}`} title={new Date(t).toLocaleString()}>
      <i /> {offline ? 'Offline · last saved ' : label + ' '}{ago(t)}
    </span>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty fade-in">
      <div className="big">{title}</div>
      {children && <p>{children}</p>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

export function Notice({ children, warn }: { children: ReactNode; warn?: boolean }) {
  return (
    <div className={`notice ${warn ? 'warn' : ''}`}>
      <IconInfo />
      <div>{children}</div>
    </div>
  );
}

export function Skeleton({ rows = 6, h = 48 }: { rows?: number; h?: number }) {
  return (
    <div className="stack" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skel" style={{ height: h, opacity: 1 - i * 0.1 }} />
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; hidden?: boolean }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.filter((t) => !t.hidden).map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={`tab ${value === t.id ? 'on' : ''}`} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function FollowButton({ kind, item, compact }: { kind: 'teams' | 'players' | 'comps'; item: Follow; compact?: boolean }) {
  usePrefs();
  const on = isFollowing(kind, item.id);
  return (
    <button
      className={`btn ${compact ? 'sm' : ''} follow ${on ? 'on' : ''}`}
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFollow(kind, item);
        toast(on ? `Unfollowed ${item.name}` : `Following ${item.name}`);
        try { navigator.vibrate?.(8); } catch { /* ignore */ }
      }}
    >
      <IconStar /> {on ? 'Following' : 'Follow'}
    </button>
  );
}

const PROVIDER_NAMES: Record<ProviderId, string> = {
  openfootball: 'openfootball',
  openligadb: 'OpenLigaDB',
  thesportsdb: 'TheSportsDB',
  footballdata: 'football-data.org',
  apifootball: 'API-Football',
  sportmonks: 'Sportmonks',
  rss: 'RSS',
};
export const providerName = (p: ProviderId) => PROVIDER_NAMES[p] ?? p;

export function SourceLine({ providers, at, extra }: { providers: ProviderId[]; at?: string | number | null; extra?: ReactNode }) {
  const uniq = [...new Set(providers)];
  return (
    <div className="row wrap xs muted" style={{ marginTop: 12, gap: 8 }}>
      <span>Source: {uniq.map(providerName).join(' + ')}</span>
      {at && <Freshness at={at} label="Synced" />}
      {extra}
      <Link to="/sources" className="link xs">About our data</Link>
    </div>
  );
}

export function CoverageBadges({ c }: { c: Coverage }) {
  const items: [keyof Coverage, string][] = [
    ['fixtures', 'Fixtures'], ['results', 'Results'], ['live', 'Live'], ['standings', 'Table'], ['events', 'Events'],
    ['lineups', 'Lineups'], ['statistics', 'Match stats'], ['topScorers', 'Scorers'], ['assists', 'Assists'], ['history', 'History'],
  ];
  return (
    <div className="row wrap" style={{ gap: 5 }}>
      {items.map(([k, l]) => (
        <span key={k} className={`badge ${c[k] ? 'ok' : 'off'}`} title={c[k] ? 'Available' : 'Not available from current free sources'}>
          {c[k] ? '✓' : '–'} {l}
        </span>
      ))}
    </div>
  );
}

export function Form({ s }: { s?: string }) {
  if (!s) return null;
  return (
    <span className="form" aria-label={`Form ${s}`}>
      {s.split('').map((c, i) => (
        <i key={i} className={c}>{c}</i>
      ))}
    </span>
  );
}

// ---- toast ----
let setToastExt: ((s: string | null) => void) | null = null;
export function toast(msg: string) {
  setToastExt?.(msg);
}
export function ToastHost() {
  const [msg, set] = useState<string | null>(null);
  setToastExt = set;
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => set(null), 2200);
    return () => clearTimeout(id);
  }, [msg]);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

export function Section({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function useTitle(t: string) {
  useEffect(() => {
    document.title = t ? `${t} · Halfspace` : 'Halfspace — football, between the lines';
  }, [t]);
}
