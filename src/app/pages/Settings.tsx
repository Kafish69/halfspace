import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SyncMeta } from '../../core/model';
import { IconChevron } from '../components/icons';
import { CoverageBadges, Crest, Empty, Freshness, Notice, Section, Skeleton, toast, useTitle } from '../components/ui';
import { useData } from '../lib/data';
import { ago, shortDate } from '../lib/format';
import { permission, requestPermission, testNotification } from '../lib/notify';
import { exportCode, importCode, moveFollow, setPrefs, toggleFollow, usePrefs, type NotifPrefs } from '../lib/store';
import type { Competition } from '../../core/model';

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={`toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Following() {
  const p = usePrefs();
  useTitle('Following');
  const section = (kind: 'teams' | 'players' | 'comps', title: string, hrefOf: (id: string) => string) => (
    <Section title={`${title} (${p[kind].length})`}>
      {!p[kind].length ? <Notice>Nothing yet. Tap “Follow” on any {kind === 'comps' ? 'competition' : kind === 'teams' ? 'club or national team' : 'player'} page.</Notice> : (
        <div className="card">
          {p[kind].map((f, i) => (
            <div key={f.id} className="list-link">
              <Crest src={f.crest} name={f.name} />
              <Link to={hrefOf(f.id)} className="grow ellipsis"><b>{f.name}</b>{f.sub && <span className="xs muted"> · {f.sub}</span>}</Link>
              <button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => moveFollow(kind, f.id, -1)}>↑</button>
              <button className="icon-btn" aria-label="Move down" disabled={i === p[kind].length - 1} onClick={() => moveFollow(kind, f.id, 1)}>↓</button>
              {kind === 'comps' && <button className="btn sm" onClick={() => setPrefs((x) => ({ ...x, muted: x.muted.includes(f.id) ? x.muted.filter((m) => m !== f.id) : [...x.muted, f.id] }))}>{p.muted.includes(f.id) ? 'Unmute' : 'Mute'}</button>}
              <button className="btn sm ghost" onClick={() => toggleFollow(kind, f)}>Remove</button>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
  return (
    <div className="fade-in" style={{ maxWidth: 760 }}>
      <h1 className="page-title">Following</h1>
      <p className="page-sub">Your teams come first on Today, in news and in notifications. Reorder to set priority.</p>
      {section('teams', 'Teams', (id) => `/team/${id}`)}
      {section('comps', 'Competitions', (id) => `/competition/${id}`)}
      {section('players', 'Players', (id) => `/player/${id}`)}
      {p.reminders.length > 0 && (
        <Section title="Match reminders">
          <div className="card">{p.reminders.map((r) => <Link key={r.matchId} to={r.href} className="list-link"><span className="grow">{r.title}</span><span className="xs muted">{r.kickoff.length > 10 ? new Date(r.kickoff).toLocaleString() : r.kickoff}</span></Link>)}</div>
        </Section>
      )}
      {p.muted.length > 0 && <Section title="Muted competitions"><div className="row wrap" style={{ gap: 6 }}>{p.muted.map((m) => <button key={m} className="chip" onClick={() => setPrefs((x) => ({ ...x, muted: x.muted.filter((y) => y !== m) }))}>{m} ✕</button>)}</div></Section>}
    </div>
  );
}

export function Settings() {
  const p = usePrefs();
  const [perm, setPerm] = useState<string>('…');
  const [code, setCode] = useState('');
  useTitle('Settings');
  useEffect(() => { permission().then(setPerm); }, [p.notifEnabled]);
  const n = (k: keyof NotifPrefs, v: any) => setPrefs((x) => ({ ...x, notif: { ...x.notif, [k]: v } }));
  const zones = (Intl as any).supportedValuesOf ? ((Intl as any).supportedValuesOf('timeZone') as string[]) : [];
  return (
    <div className="fade-in" style={{ maxWidth: 760 }}>
      <h1 className="page-title">Settings</h1>

      <Section title="Appearance">
        <div className="card">
          <div className="setting"><span className="grow">Theme</span>
            <div className="pill-tabs">{(['dark', 'light', 'system'] as const).map((t) => <button key={t} className={p.theme === t ? 'on' : ''} onClick={() => setPrefs((x) => ({ ...x, theme: t }))}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
          </div>
          <div className="setting"><span className="grow">Time zone<small>Kick-off times are shown in this zone (daylight saving handled).</small></span>
            <select className="sel" value={p.timeZone} onChange={(e) => setPrefs((x) => ({ ...x, timeZone: e.target.value }))} style={{ maxWidth: 200 }}>
              <option value="auto">Automatic ({Intl.DateTimeFormat().resolvedOptions().timeZone})</option>
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </div>
        </div>
      </Section>

      <Section title="Notifications">
        <div className="card">
          <div className="setting">
            <span className="grow">Notifications<small>{perm === 'granted' ? 'Allowed on this device.' : perm === 'denied' ? 'Blocked in your device settings.' : perm === 'unsupported' ? 'Not supported in this browser.' : 'Not allowed yet.'}</small></span>
            <Toggle label="Notifications" on={p.notifEnabled && perm === 'granted'} onChange={async (v) => {
              if (v) { const ok = await requestPermission(); setPerm(await permission()); setPrefs((x) => ({ ...x, notifEnabled: ok })); if (ok) toast('Notifications on'); else toast('Permission was not granted'); }
              else setPrefs((x) => ({ ...x, notifEnabled: false }));
            }} />
          </div>
          {([
            ['kickoff', 'Kick-off', 'When a followed team’s match starts'],
            ['reminder15', '15-minute reminder', 'Before kick-off (Android app: works even when closed)'],
            ['goals', 'Goals', 'Only goals confirmed by our data source'],
            ['halfTime', 'Half-time', ''],
            ['fullTime', 'Full-time result', ''],
            ['redCards', 'Red cards', 'Where the source reports cards'],
            ['postponed', 'Postponed or cancelled', ''],
            ['sound', 'Sound', ''],
          ] as [keyof NotifPrefs, string, string][]).map(([k, l, s]) => (
            <div key={k} className="setting"><span className="grow">{l}{s && <small>{s}</small>}</span><Toggle label={l} on={!!p.notif[k]} onChange={(v) => n(k, v)} /></div>
          ))}
          <div className="setting"><span className="grow">Quiet hours<small>No alerts between these times.</small></span>
            <input className="inp" type="time" value={p.notif.quietFrom} onChange={(e) => n('quietFrom', e.target.value)} aria-label="Quiet from" />
            <input className="inp" type="time" value={p.notif.quietTo} onChange={(e) => n('quietTo', e.target.value)} aria-label="Quiet to" />
            <Toggle label="Quiet hours" on={p.notif.quiet} onChange={(v) => n('quiet', v)} />
          </div>
          <div className="setting"><span className="grow">Send a test notification</span><button className="btn sm" onClick={() => testNotification().then(() => toast(p.notifEnabled ? 'Sent' : 'Turn notifications on first'))}>Test</button></div>
        </div>
        <div style={{ marginTop: 10 }}><Notice>Alerts are only about the teams, competitions and matches you follow, and only for events our data source has confirmed. On the website they work while Halfspace is open. In the Android app, kick-off reminders are scheduled with your phone, so they arrive even when the app is closed; goal, half-time and full-time alerts arrive while the app is open. Fully server-pushed goal alerts need a Firebase project (free tier) — see the README.</Notice></div>
      </Section>

      <Section title="Sync between devices">
        <div className="card card-pad">
          <p className="small muted" style={{ marginTop: 0 }}>Halfspace doesn’t need an account. Copy your sync code here and paste it on your other device to bring your teams, leagues and alert settings across.</p>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn sm" onClick={async () => { const c = exportCode(); try { await navigator.clipboard.writeText(c); toast('Sync code copied'); } catch { setCode(c); } }}>Copy my sync code</button>
            <input className="inp grow" placeholder="Paste a sync code (HS1.…)" value={code} onChange={(e) => setCode(e.target.value)} />
            <button className="btn sm primary" onClick={() => toast(importCode(code) ? 'Preferences imported' : 'That code isn’t valid')}>Import</button>
          </div>
        </div>
      </Section>

      <Section title="About">
        <div className="card">
          <Link to="/sources" className="list-link"><span className="grow">Data sources & coverage</span><IconChevron width={16} /></Link>
          <Link to="/status" className="list-link"><span className="grow">System status</span><IconChevron width={16} /></Link>
          <Link to="/about" className="list-link"><span className="grow">About Halfspace, privacy & terms</span><IconChevron width={16} /></Link>
          <button className="list-link" style={{ width: '100%', textAlign: 'left' }} onClick={() => { if (confirm('Clear cached data on this device? Your follows stay.')) { Object.keys(localStorage).filter((k) => k.startsWith('hs:d:')).forEach((k) => localStorage.removeItem(k)); toast('Cache cleared'); } }}><span className="grow">Clear cached data</span></button>
        </div>
      </Section>
    </div>
  );
}

type C = Competition & { teams: number; matches: number; played: number; latest?: string };

export function Sources() {
  const { data: meta } = useData<SyncMeta>('meta.json');
  const { data: comps } = useData<C[]>('competitions.json');
  useTitle('Data sources');
  return (
    <div className="fade-in">
      <h1 className="page-title">Data sources & coverage</h1>
      <p className="page-sub">Everything in Halfspace comes from these legitimate free sources. Nothing is invented. Where a source doesn’t provide something, we say so.</p>
      {!meta ? <Skeleton /> : <ProviderCards meta={meta} />}
      <Section title="Coverage registry">
        {!comps ? <Skeleton /> : (
          <div className="card"><div className="table-wrap"><table className="t">
            <thead><tr><th></th><th className="l">Competition</th><th className="l">Season</th><th className="l">Providers</th><th className="l">Available</th><th>Latest result</th></tr></thead>
            <tbody>{comps.map((c, i) => <tr key={c.id}><td>{i + 1}</td><td className="l"><Link to={`/competition/${c.id}`}>{c.name}</Link><div className="xs muted">{c.country}</div></td><td className="l">{c.season}</td><td className="l">{c.sources.map((s) => s.provider).join(', ')}</td><td className="l" style={{ whiteSpace: 'normal', minWidth: 280 }}><CoverageBadges c={c.coverage} /></td><td>{c.latest ? shortDate(c.latest, true) : '–'}</td></tr>)}</tbody>
          </table></div></div>
        )}
      </Section>
    </div>
  );
}

function ProviderCards({ meta }: { meta: SyncMeta }) {
  return (
    <div className="grid-2">
      {meta.providers.map((p) => (
        <div key={p.id} className="card card-pad">
          <div className="row"><b className="grow">{p.name}</b><span className={`badge ${p.status === 'ok' ? 'ok' : p.status === 'not-configured' ? 'off' : 'warn'}`}>{p.status === 'not-configured' ? (p.requiresKey ? 'Needs free key' : 'Off') : p.status}</span></div>
          <div className="xs muted" style={{ marginTop: 6 }}>{p.quota}{p.requiresKey ? ' · key required' : ' · no key needed'}</div>
          {p.message && <p className="small muted" style={{ margin: '8px 0 0' }}>{p.message}</p>}
          <div className="row xs muted" style={{ marginTop: 8, gap: 12 }}><span>Requests last sync: {p.requestsUsed}</span>{p.lastSuccess && <span>Last OK {ago(p.lastSuccess)}</span>}<a className="link xs" href={p.website} target="_blank" rel="noopener noreferrer">Website</a></div>
        </div>
      ))}
    </div>
  );
}

export function Status() {
  const { data: meta, error } = useData<SyncMeta & { refereeCount: number; windows: { from: string; to: string } }>('meta.json', { refreshMs: 60_000 });
  useTitle('System status');
  if (error && !meta) return <Empty title="Status unavailable">{error}</Empty>;
  if (!meta) return <Skeleton />;
  const age = Date.now() - Date.parse(meta.generatedAt);
  return (
    <div className="fade-in">
      <h1 className="page-title">System status</h1>
      <p className="page-sub">Health of the data pipeline (runs on GitHub Actions every 20 minutes).</p>
      <div className="grid-3">
        {[['Last sync', ago(meta.generatedAt)], ['Sync duration', `${Math.round(meta.durationMs / 1000)} s`], ['Competitions', meta.competitions], ['Matches held', meta.matches.toLocaleString()], ['Days with fixtures', meta.days.length], ['Window', `${meta.windows.from} → ${meta.windows.to}`]].map(([k, v]) => <div key={String(k)} className="card stat-tile"><b style={{ fontSize: 20 }}>{v}</b><span>{k}</span></div>)}
      </div>
      {age > 2 * 3600_000 && <div style={{ marginTop: 12 }}><Notice warn>The last successful sync was {ago(meta.generatedAt)}. Scheduled runs may be paused (GitHub pauses schedules on inactive repos) — see the README.</Notice></div>}
      <Section title="Providers"><ProviderCards meta={meta} /></Section>
      <div className="xs muted"><Freshness at={meta.generatedAt} label="Generated" /></div>
    </div>
  );
}

export function About() {
  useTitle('About');
  return (
    <div className="fade-in" style={{ maxWidth: 720 }}>
      <h1 className="page-title">About Halfspace</h1>
      <p>Halfspace is a football companion built around one idea: <b>less clutter, more football, better information.</b> The half-space is the channel between the wing and the centre where the best players find room — this app tries to find that room for you.</p>
      <Section title="How the data works">
        <p className="small">A scheduled job collects data from open and free sources, normalises it into one format, removes duplicates, and publishes it. The app also checks OpenLigaDB directly for live goals. Every screen shows where its numbers came from and when they were last updated. If something isn’t available, we say so — we never estimate scores, statistics, ratings, fees or transfers.</p>
      </Section>
      <Section title="Privacy">
        <p className="small">Halfspace has no accounts, no tracking and no adverts. Your followed teams, settings and reminders are stored only on your device. The sync code is generated on your device and never sent to us. When you open the app, your device downloads public data files from GitHub Pages and, for live goals, from api.openligadb.de; those services see a normal web request (IP address, browser). Images (club crests) may load from football-data.org, OpenLigaDB or TheSportsDB. Notifications are generated on your device. GDPR: we don’t process personal data on a server; to erase everything, clear the app’s storage or use “Clear cached data” and remove your follows.</p>
      </Section>
      <Section title="Terms">
        <p className="small">Halfspace is provided free, as is, for personal use. Data belongs to its providers and is used under their terms: openfootball (public domain), OpenLigaDB (free community API), TheSportsDB (free tier), football-data.org (free tier, attribution), API-Football and Sportmonks (only when an owner adds their own free key). News headlines link to the publishers’ own sites; we don’t reproduce articles. Crests and names are the property of their clubs and competitions. Halfspace is not affiliated with any league, club, FIFA or UEFA. Scores may be delayed or incomplete — don’t rely on them for betting or anything time-critical.</p>
      </Section>
      <p className="xs muted">Version 1.0 · Open source on GitHub.</p>
    </div>
  );
}
