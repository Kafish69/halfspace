import { Link } from 'react-router-dom';
import { TOURNAMENT_CENTRES } from '../../core/catalog';
import { IconChevron } from '../components/icons';
import { Notice, Section, Skeleton, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import type { TIndex } from './Tournament';

interface Hist { participation: { id: string; team: string; editions: number[]; best: string }[] }

export default function International() {
  const { data: tours } = useData<TIndex[]>('tournaments.json');
  const { data: wc } = useData<Hist>('tournament/fifa.wc/history.json');
  useTitle('International');
  const wc26 = tours?.find((t) => t.id === 'fifa.wc')?.editions.find((e) => e.year === 2026);
  return (
    <div className="fade-in">
      <h1 className="page-title">International football</h1>
      <p className="page-sub">National teams, tournaments and their history.</p>
      <Section title="Tournaments">
        <div className="card">
          {TOURNAMENT_CENTRES.map((t) => {
            const have = tours?.find((x) => x.id === t.id);
            return (
              <Link key={t.id} to={`/tournament/${t.id}`} className="list-link">
                <span className="grow"><b>{t.name}</b><div className="xs muted">{have ? `${have.editions.length} editions with data · latest ${Math.max(...have.editions.map((e) => e.year))}` : 'Centre ready — no free data source publishes it yet'}</div></span>
                {have ? <span className="badge ok">Data</span> : <span className="badge off">Awaiting data</span>}
                <IconChevron width={16} className="muted" />
              </Link>
            );
          })}
        </div>
      </Section>
      <Section title="National teams">
        <Notice>FIFA rankings are licensed data and aren’t included. Each national team page shows its squad (where published), results, form and full tournament history from our sources.</Notice>
        {!wc ? <Skeleton rows={5} /> : (
          <div className="grid-3" style={{ marginTop: 12 }}>
            {wc.participation.map((p) => (
              <Link key={p.id} to={`/team/${p.id}`} className="card card-pad">
                <b>{p.team}</b>
                <div className="xs muted">{p.editions.length} World Cups · best: {p.best || '—'}</div>
                {wc26 && p.editions.includes(2026) && <span className="badge" style={{ marginTop: 6 }}>2026</span>}
              </Link>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
