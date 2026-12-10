import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { byId, REGIONS, TOURNAMENT_CENTRES } from '../../core/catalog';
import type { Competition, Region } from '../../core/model';
import { fold } from '../../core/util';
import { IconChevron, IconSearch } from '../components/icons';
import { CoverageBadges, Empty, Flag, FollowButton, Notice, Section, Skeleton, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import { shortDate } from '../lib/format';
import type { TIndex } from './Tournament';

type C = Competition & { teams: number; matches: number; played: number; latest?: string };
interface Disc { id: string; name: string; alt?: string; country: string; gender: string; season?: string; badge?: string; formed?: string; website?: string; linked?: string }

const COUNTRY_REGION: Record<string, Region> = {};
const SA = ['Brazil', 'Argentina', 'Uruguay', 'Chile', 'Colombia', 'Ecuador', 'Paraguay', 'Peru', 'Bolivia', 'Venezuela'];
const NA = ['USA', 'Mexico', 'Canada', 'Costa Rica', 'Honduras', 'Guatemala', 'Jamaica', 'El Salvador', 'Panama'];
const AS = ['Saudi Arabia', 'United Arab Emirates', 'Qatar', 'Iran', 'Iraq', 'Japan', 'South Korea', 'China', 'India', 'Indonesia', 'Thailand', 'Vietnam', 'Malaysia', 'Singapore', 'Uzbekistan', 'Kuwait', 'Bahrain', 'Oman', 'Jordan', 'Pakistan', 'Bangladesh'];
const AF = ['Egypt', 'South Africa', 'Morocco', 'Tunisia', 'Nigeria', 'Algeria', 'Ghana', 'Kenya', 'Cameroon', 'Senegal', 'Ivory Coast', 'Tanzania', 'Uganda', 'Zambia', 'DR Congo'];
const OC = ['Australia', 'New Zealand'];
SA.forEach((c) => (COUNTRY_REGION[c] = 'South America'));
NA.forEach((c) => (COUNTRY_REGION[c] = 'North & Central America'));
AS.forEach((c) => (COUNTRY_REGION[c] = 'Asia'));
AF.forEach((c) => (COUNTRY_REGION[c] = 'Africa'));
OC.forEach((c) => (COUNTRY_REGION[c] = 'Oceania'));
const regionOf = (country: string): Region => (country === 'World' ? 'International' : COUNTRY_REGION[country] ?? 'Europe');

export default function Explore() {
  const { data: comps, error } = useData<C[]>('competitions.json');
  const { data: disc } = useData<Disc[]>('discovery.json');
  const { data: tours } = useData<TIndex[]>('tournaments.json');
  const [params, setParams] = useSearchParams();
  const region = (params.get('region') as Region | 'All') ?? 'All';
  const gender = params.get('gender') ?? 'all';
  const [q, setQ] = useState('');
  const league = params.get('league');
  useTitle('Explore');

  const filtered = useMemo(() => (comps ?? []).filter((c) => (region === 'All' || c.region === region) && (gender === 'all' || c.gender === gender) && (!q || fold(c.name + ' ' + c.country).includes(fold(q)))), [comps, region, gender, q]);
  const byCountry = useMemo(() => {
    const m = new Map<string, C[]>();
    for (const c of filtered) m.set(c.country, [...(m.get(c.country) ?? []), c]);
    return [...m.entries()].sort((a, b) => (a[0] === 'Europe' || a[0] === 'World' || a[0] === 'South America' ? -1 : 0) - (b[0] === 'Europe' || b[0] === 'World' ? -1 : 0) || a[0].localeCompare(b[0]));
  }, [filtered]);
  const listed = useMemo(() => (disc ?? []).filter((d) => !d.linked && (region === 'All' || regionOf(d.country) === region) && (gender === 'all' || (gender === 'women') === /female/i.test(d.gender)) && (!q || fold(d.name + ' ' + d.country + ' ' + (d.alt ?? '')).includes(fold(q)))), [disc, region, gender, q]);
  const set = (k: string, v: string | null) => { const p = new URLSearchParams(params); if (!v || v === 'All' || v === 'all') p.delete(k); else p.set(k, v); setParams(p, { replace: true }); };

  if (league) return <LeagueListing id={league} disc={disc} />;
  if (error && !comps) return <Empty title="Could not load competitions">{error}</Empty>;

  return (
    <div className="fade-in">
      <h1 className="page-title">Explore</h1>
      <p className="page-sub">Football everywhere — every competition our free sources cover, plus every league they list.</p>
      <div className="searchbox" style={{ marginBottom: 12 }}><IconSearch /><input placeholder="Filter competitions or countries" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter" /></div>
      <div className="chips" style={{ marginBottom: 6 }}>{(['All', ...REGIONS] as const).map((r) => <button key={r} className={`chip ${region === r ? 'on' : ''}`} onClick={() => set('region', r)}>{r}</button>)}</div>
      <div className="chips" style={{ marginBottom: 14 }}>{[['all', 'Men & women'], ['men', 'Men'], ['women', 'Women']].map(([g, l]) => <button key={g} className={`chip ${gender === g ? 'on' : ''}`} onClick={() => set('gender', g)}>{l}</button>)}</div>

      {(region === 'All' || region === 'International') && !q && (
        <Section title="Tournament centres">
          <div className="grid-3">
            {TOURNAMENT_CENTRES.filter((t) => gender === 'all' || t.gender === gender).map((t) => {
              const have = tours?.find((x) => x.id === t.id);
              return (
                <Link key={t.id} to={`/tournament/${t.id}`} className="card card-pad">
                  <b>{t.name}</b>
                  <div className="xs muted" style={{ marginTop: 4 }}>{have ? `${have.editions.length} editions · ${Math.min(...have.editions.map((e) => e.year))}–${Math.max(...have.editions.map((e) => e.year))}` : 'Awaiting a data source'}</div>
                </Link>
              );
            })}
          </div>
        </Section>
      )}

      <Section title={`Competitions with data (${filtered.length})`}>
        {!comps ? <Skeleton rows={6} /> : !filtered.length ? <Notice>No competitions with match data match these filters.</Notice> : byCountry.map(([country, list]) => (
          <div key={country} className="card comp-block">
            <div className="comp-head"><Flag cc={byId.get(list[0].id)?.cc ?? list[0].countryCode} /> {country}</div>
            {list.map((c) => {
              const archive = c.latest && Date.now() - Date.parse(c.latest) > 300 * 86400000;
              return (
                <Link key={c.id} to={`/competition/${c.id}`} className="list-link">
                  <span className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis" style={{ fontWeight: 600 }}>{c.name} {c.gender === 'women' && <span className="badge">Women</span>}</div>
                    <div className="xs muted ellipsis">{c.season} · {c.teams} teams · {c.played}/{c.matches} played{c.latest ? ` · latest result ${shortDate(c.latest, true)}` : ''}</div>
                  </span>
                  {c.coverage.live && <span className="badge live">Live</span>}
                  {archive && <span className="badge warn">Archive</span>}
                  <FollowButton kind="comps" item={{ id: c.id, name: c.name, sub: c.country }} compact />
                  <IconChevron width={16} className="muted" />
                </Link>
              );
            })}
          </div>
        ))}
      </Section>

      <Section title={`More leagues listed worldwide (${listed.length})`}>
        <Notice>These competitions are listed by TheSportsDB. Its free tier gives their names, seasons and badges, but not full fixtures or tables, so they open as a profile with a clear coverage note instead of an empty table.</Notice>
        <div className="card" style={{ marginTop: 12 }}>
          {listed.slice(0, 400).map((d) => (
            <Link key={d.id} to={`/explore?league=tsdb.${d.id}`} className="list-link">
              {d.badge ? <img src={d.badge + '/tiny'} alt="" className="crest" loading="lazy" /> : <span className="crest ph">{d.name.slice(0, 2)}</span>}
              <span className="grow ellipsis"><b>{d.name}</b><span className="xs muted"> · {d.country}{/female/i.test(d.gender) ? ' · Women' : ''}</span></span>
              <IconChevron width={16} className="muted" />
            </Link>
          ))}
          {!disc && <div className="card-pad"><Skeleton rows={4} /></div>}
          {disc && !listed.length && <div className="card-pad muted small">Nothing listed for these filters.</div>}
        </div>
      </Section>
    </div>
  );
}

function LeagueListing({ id, disc }: { id: string; disc: Disc[] | null }) {
  const d = disc?.find((x) => `tsdb.${x.id}` === id);
  useTitle(d?.name ?? 'League');
  if (!disc) return <Skeleton />;
  if (!d) return <Empty title="League not found" action={<Link to="/explore" className="btn">Explore</Link>} />;
  return (
    <div className="fade-in" style={{ maxWidth: 680 }}>
      <Link to="/explore" className="small muted">← Explore</Link>
      <div className="row" style={{ marginTop: 10, gap: 14 }}>
        {d.badge && <img src={d.badge + '/small'} alt="" style={{ width: 64, height: 64, objectFit: 'contain' }} />}
        <div><h1 className="page-title">{d.name}</h1><div className="muted small">{d.country} · {/female/i.test(d.gender) ? 'Women' : 'Men'}{d.season ? ` · season ${d.season}` : ''}{d.formed ? ` · founded ${d.formed}` : ''}</div></div>
      </div>
      <div className="card card-pad" style={{ marginTop: 16 }}>
        <b>Coverage</b>
        <div style={{ marginTop: 8 }}><CoverageBadges c={{ fixtures: false, results: false, live: false, events: false, lineups: false, statistics: false, standings: false, topScorers: false, assists: false, history: false }} /></div>
        <p className="small muted" style={{ marginBottom: 0 }}>Listed by TheSportsDB. Fixtures, results and tables for this league aren’t available on its free tier, and no other free source we use covers it yet. Matches from this league still appear on the Today screen whenever a provider’s daily feed includes them.</p>
        {d.website && <p className="small" style={{ marginBottom: 0 }}><a className="link" href={/^https?:/.test(d.website) ? d.website : 'https://' + d.website} target="_blank" rel="noopener noreferrer">Official website</a></p>}
      </div>
    </div>
  );
}
