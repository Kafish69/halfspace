import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { SearchEntry } from '../../core/model';
import { similarity } from '../../core/util';
import { IconSearch } from '../components/icons';
import { Empty, Notice, Skeleton, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import { usePrefs } from '../lib/store';

const LABEL: Record<SearchEntry['t'], string> = { team: 'Clubs', nation: 'National teams', player: 'Players', competition: 'Competitions', tournament: 'Tournaments', stadium: 'Stadiums', match: 'Matches', manager: 'Managers' };
const ORDER: SearchEntry['t'][] = ['team', 'nation', 'competition', 'tournament', 'player', 'stadium', 'match', 'manager'];

export default function Search() {
  const { data, error } = useData<SearchEntry[]>('search.json', { maxAgeMs: 30 * 60_000 });
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [type, setType] = useState<SearchEntry['t'] | 'all'>('all');
  const ref = useRef<HTMLInputElement>(null);
  const prefs = usePrefs();
  useTitle('Search');
  useEffect(() => {
    ref.current?.focus();
  }, []);
  useEffect(() => {
    const id = setTimeout(() => setParams(q ? { q } : {}, { replace: true }), 300);
    return () => clearTimeout(id);
  }, [q]);

  const results = useMemo(() => {
    if (!data || q.trim().length < 2) return [];
    const scored: [SearchEntry, number][] = [];
    for (const e of data) {
      if (type !== 'all' && e.t !== type) continue;
      const s = Math.max(similarity(q, e.name), ...(e.alt ?? []).filter(Boolean).map((a) => similarity(q, a) * 0.9));
      if (s > 0.5) scored.push([e, s + (e.t === 'team' || e.t === 'competition' || e.t === 'nation' ? 0.03 : 0)]);
    }
    return scored.sort((a, b) => b[1] - a[1]).slice(0, 120).map(([e]) => e);
  }, [data, q, type]);

  const grouped = ORDER.map((t) => [t, results.filter((r) => r.t === t)] as const).filter(([, l]) => l.length);
  const suggestions = [...prefs.teams.map((t) => t.name), 'Real Madrid', 'Flamengo', 'Premier League', 'World Cup 2026', 'Messi', 'Al Ahly'].slice(0, 8);

  return (
    <div className="fade-in" style={{ maxWidth: 760 }}>
      <h1 className="page-title">Search</h1>
      <div className="searchbox"><IconSearch /><input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Teams, players, leagues, tournaments, stadiums…" aria-label="Search" type="search" /></div>
      <div className="chips" style={{ margin: '10px 0' }}>
        {(['all', ...ORDER.filter((t) => t !== 'match' && t !== 'manager')] as const).map((t) => <button key={t} className={`chip ${type === t ? 'on' : ''}`} onClick={() => setType(t)}>{t === 'all' ? 'All' : LABEL[t]}</button>)}
      </div>
      {!data ? (error ? <Empty title="Search index unavailable">{error}</Empty> : <Skeleton rows={4} />) : q.trim().length < 2 ? (
        <div>
          <div className="small muted" style={{ marginBottom: 8 }}>Try</div>
          <div className="row wrap" style={{ gap: 6 }}>{suggestions.map((s) => <button key={s} className="chip" onClick={() => setQ(s)}>{s}</button>)}</div>
          <div style={{ marginTop: 16 }}><Notice>Search covers {data.length.toLocaleString()} teams, players, competitions, tournaments and stadiums from our sources. Spelling variations and accents are handled (try “muller” or “atletico”). Managers aren’t searchable: no free source publishes them.</Notice></div>
        </div>
      ) : !results.length ? (
        <Empty title={`Nothing for “${q}”`}>Check the spelling, or the team may not be covered by our free sources yet.</Empty>
      ) : (
        grouped.map(([t, list]) => (
          <div key={t} style={{ marginBottom: 14 }}>
            <div className="small muted" style={{ margin: '8px 0' }}>{LABEL[t]}</div>
            <div className="card">{list.slice(0, 12).map((r) => <Link key={r.t + r.id} to={r.href} className="list-link"><span className="grow ellipsis"><b>{r.name}</b>{r.sub && <span className="xs muted"> · {r.sub}</span>}</span></Link>)}</div>
          </div>
        ))
      )}
    </div>
  );
}
