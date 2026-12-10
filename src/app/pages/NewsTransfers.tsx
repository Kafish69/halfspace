import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { NewsItem, TransferItem } from '../../core/model';
import { fold } from '../../core/util';
import { Empty, Notice, Section, Skeleton, SourceLine, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import { ago, shortDate } from '../lib/format';
import { usePrefs } from '../lib/store';

const CATS: [string, string][] = [
  ['for-you', 'For you'], ['global', 'Global'], ['europe', 'Europe'], ['asia', 'Asia'], ['africa', 'Africa'], ['south-america', 'South America'],
  ['north-america', 'North America'], ['international', 'International'], ['women', "Women's"], ['transfers', 'Transfers'], ['world-cup', 'World Cup'], ['champions-league', 'Champions League'],
];

export function NewsPage() {
  const { data, error, at } = useData<NewsItem[]>('news.json', { refreshMs: 300_000 });
  const [params, setParams] = useSearchParams();
  const prefs = usePrefs();
  const cat = params.get('c') ?? (prefs.teams.length ? 'for-you' : 'global');
  useTitle('News');
  const names = [...prefs.teams, ...prefs.players, ...prefs.comps].map((f) => fold(f.name).replace(/\b(fc|afc|cf)\b/g, '').trim()).filter((n) => n.length > 2);
  const list = useMemo(() => (data ?? []).filter((n) => {
    if (cat === 'for-you') return names.some((x) => fold(n.title + ' ' + (n.summary ?? '')).includes(x));
    if (cat === 'global') return true;
    return n.categories.includes(cat);
  }), [data, cat, names.join('|')]);
  return (
    <div className="fade-in" style={{ maxWidth: 760 }}>
      <h1 className="page-title">News</h1>
      <p className="page-sub">Headlines from publishers’ public feeds. Tap to read the full story on their site.</p>
      <div className="chips" style={{ marginBottom: 12 }}>{CATS.map(([k, l]) => <button key={k} className={`chip ${cat === k ? 'on' : ''}`} onClick={() => setParams({ c: k }, { replace: true })}>{l}</button>)}</div>
      {!data ? (error ? <Empty title="News unavailable">{error}</Empty> : <Skeleton rows={6} h={70} />) : !list.length ? (
        cat === 'for-you' ? <Empty title="Nothing about your teams yet">We match headlines to the clubs, players and leagues you follow. Follow more, or browse all headlines.</Empty> : <Empty title="No headlines in this category right now" />
      ) : (
        <div className="card card-pad">
          {list.slice(0, 120).map((n) => (
            <a key={n.id} href={n.url} target="_blank" rel="noopener noreferrer" className="news-item">
              <h3>{n.title}</h3>
              {n.summary && <p>{n.summary}</p>}
              <span className="xs muted">{n.source} · {ago(n.publishedAt)}{n.categories.includes('transfers') ? ' · Transfer news' : ''}</span>
            </a>
          ))}
        </div>
      )}
      <SourceLine providers={['rss']} at={at} extra={<span className="xs muted">Publishers: BBC Sport, The Guardian, ESPN</span>} />
    </div>
  );
}

export function TransfersPage() {
  const { data: tr } = useData<TransferItem[]>('transfers.json');
  const { data: news } = useData<NewsItem[]>('news.json');
  const [params, setParams] = useSearchParams();
  const tab = params.get('t') ?? 'confirmed';
  const type = params.get('type') ?? 'all';
  useTitle('Transfers');
  const rumours = (news ?? []).filter((n) => n.categories.includes('transfers'));
  const list = (tr ?? []).filter((t) => type === 'all' || t.type === type);
  return (
    <div className="fade-in" style={{ maxWidth: 820 }}>
      <h1 className="page-title">Transfer centre</h1>
      <p className="page-sub">Confirmed moves are kept apart from reports. Fees are shown only when a data provider verifies them.</p>
      <div className="pill-tabs" style={{ marginBottom: 14 }}>
        {[['confirmed', 'Confirmed'], ['reports', 'Reports & rumours']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setParams({ t: k }, { replace: true })}>{l}</button>)}
      </div>
      {tab === 'confirmed' ? (
        !tr ? <Skeleton /> : !tr.length ? (
          <div className="stack">
            <Notice warn>No confirmed transfer records yet. Confirmed transfers come from API-Football’s transfers data, which needs a free API key (see <a className="link" href="#/sources">data sources</a>). Once the key is added, Halfspace fetches a few clubs per day to stay within the free quota of 100 requests.</Notice>
            <div className="card card-pad"><b>What will appear here</b><p className="small muted" style={{ marginBottom: 0 }}>Player · previous club · new club · type (permanent, loan, free) · announcement date · source, plus club incoming/outgoing lists. Spending totals are shown only when every fee in the total is verified.</p></div>
          </div>
        ) : (
          <>
            <div className="chips" style={{ marginBottom: 10 }}>{['all', 'permanent', 'loan', 'free', 'end-of-loan'].map((t) => <button key={t} className={`chip ${type === t ? 'on' : ''}`} onClick={() => { const p = new URLSearchParams(params); p.set('type', t); setParams(p, { replace: true }); }}>{t === 'all' ? 'All' : t.replace(/-/g, ' ')}</button>)}</div>
            <div className="card">
              <div className="table-wrap"><table className="t"><thead><tr><th></th><th className="l">Player</th><th className="l">From</th><th className="l">To</th><th className="l">Type</th><th className="l">Fee</th><th>Date</th></tr></thead><tbody>
                {list.slice(0, 300).map((t, i) => <tr key={t.id + i}><td>{i + 1}</td><td className="l"><b>{t.player}</b></td><td className="l">{t.from ?? '—'}</td><td className="l">{t.to ?? '—'}</td><td className="l">{t.type.replace(/-/g, ' ')}</td><td className="l">{t.fee ?? <span className="muted">Undisclosed</span>}</td><td>{t.date ? shortDate(t.date, true) : ''}</td></tr>)}
              </tbody></table></div>
            </div>
            <div className="xs muted" style={{ marginTop: 8 }}>Source: API-Football transfer records. “Undisclosed” means the provider has no verified fee.</div>
          </>
        )
      ) : (
        <Section title="Transfer reports">
          <Notice>These are news headlines about transfers, including rumours. They are <b>not</b> confirmed moves — read the publisher’s story for details.</Notice>
          <div className="card card-pad" style={{ marginTop: 12 }}>
            {!news ? <Skeleton /> : !rumours.length ? <div className="muted small">No transfer headlines right now.</div> : rumours.map((n) => (
              <a key={n.id} href={n.url} target="_blank" rel="noopener noreferrer" className="news-item"><span className="badge warn" style={{ marginBottom: 6 }}>Report</span><h3>{n.title}</h3><span className="xs muted">{n.source} · {ago(n.publishedAt)}</span></a>
            ))}
          </div>
        </Section>
      )}
      <div className="card card-pad" style={{ marginTop: 16 }}>
        <b>Transfer windows, contracts & club spending</b>
        <p className="small muted" style={{ marginBottom: 0 }}>Window dates, contract extensions/expiries and verified spending totals aren’t published by any free source we use. Instead of estimating them, this section stays empty until a provider supplies real figures.</p>
      </div>
    </div>
  );
}
