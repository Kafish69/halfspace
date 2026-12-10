import { Capacitor } from '@capacitor/core';
import type { Match } from '../../core/model';
import { finalScore } from '../../core/util';
import { getPrefs, setPrefs } from './store';
import { time } from './format';

/**
 * Notification engine.
 * Alerts are generated ONLY from changes in verified provider data (a score or status we
 * actually received), never guessed. Each alert has a stable key and is sent once.
 *
 * Delivery:
 *  - Android app: local notifications. Kick-off reminders are scheduled with the OS so they
 *    fire even when the app is closed. Goal/half-time/full-time alerts are produced while the app
 *    is open (or resumed); true background goal pushes need a push server (Firebase), see README.
 *  - Web: the Notifications API while the site is open.
 */
const SENT_KEY = 'hs:sent';
const SNAP_KEY = 'hs:snap';
const native = () => Capacitor.isNativePlatform();

function sent(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SENT_KEY) || '{}'); } catch { return {}; }
}
function markSent(k: string) {
  const s = sent();
  s[k] = Date.now();
  // keep 7 days
  for (const [key, t] of Object.entries(s)) if (Date.now() - t > 7 * 86400000) delete s[key];
  localStorage.setItem(SENT_KEY, JSON.stringify(s));
}

export async function permission(): Promise<'granted' | 'denied' | 'default' | 'unsupported'> {
  if (native()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const p = await LocalNotifications.checkPermissions();
    return p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'default';
  }
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestPermission(): Promise<boolean> {
  if (native()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const p = await LocalNotifications.requestPermissions();
    return p.display === 'granted';
  }
  if (!('Notification' in window)) return false;
  return (await Notification.requestPermission()) === 'granted';
}

function inQuietHours(): boolean {
  const n = getPrefs().notif;
  if (!n.quiet) return false;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const [fh, fm] = n.quietFrom.split(':').map(Number);
  const [th, tm] = n.quietTo.split(':').map(Number);
  const from = fh * 60 + fm, to = th * 60 + tm;
  return from <= to ? mins >= from && mins < to : mins >= from || mins < to;
}

let idSeq = Math.floor(Date.now() / 1000) % 1_000_000;
export async function deliver(key: string, title: string, body: string, url?: string) {
  const p = getPrefs();
  if (!p.notifEnabled || sent()[key] || inQuietHours()) return;
  markSent(key);
  if (native()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.schedule({ notifications: [{ id: ++idSeq, title, body, extra: { url }, sound: p.notif.sound ? undefined : 'silent' }] });
  } else if ('Notification' in window && Notification.permission === 'granted') {
    const n = new Notification(title, { body, tag: key, icon: `${import.meta.env.BASE_URL}icons/icon-192.png`, silent: !p.notif.sound });
    if (url) n.onclick = () => { window.focus(); location.hash = '#' + url; };
  }
}

type Snap = Record<string, { s: string; h: number; a: number; r: number }>;
function snap(): Snap {
  try { return JSON.parse(sessionStorage.getItem(SNAP_KEY) || localStorage.getItem(SNAP_KEY) || '{}'); } catch { return {}; }
}

/** Compare the newest data with what we saw last time and send the alerts the user asked for. */
export function processMatches(matches: Match[], hrefOf: (m: Match) => string) {
  const p = getPrefs();
  if (!p.notifEnabled) return;
  const teamIds = new Set(p.teams.map((t) => t.id));
  const compIds = new Set(p.comps.map((c) => c.id));
  const reminderIds = new Set(p.reminders.map((r) => r.matchId));
  const prev = snap();
  const next: Snap = { ...prev };
  for (const m of matches) {
    const mine = teamIds.has(m.home.id) || teamIds.has(m.away.id) || compIds.has(m.compId) || reminderIds.has(m.id);
    if (!mine || p.muted.includes(m.compId)) continue;
    const f = finalScore(m.score) ?? [0, 0];
    const reds = (m.events ?? []).filter((e) => e.type === 'red' || e.type === 'second-yellow').length;
    const cur = { s: m.status, h: f[0], a: f[1], r: reds };
    const was = prev[m.id];
    next[m.id] = cur;
    if (!was) continue; // first sighting: no alerts, avoids replaying old events
    const title = `${m.home.name} ${f[0]}–${f[1]} ${m.away.name}`;
    const href = hrefOf(m);
    const n = p.notif;
    if (n.kickoff && was.s === 'SCHEDULED' && (m.status === 'LIVE' || m.status === 'HT')) deliver(`ko:${m.id}`, 'Kick-off', `${m.home.name} v ${m.away.name} has started.`, href);
    if (n.goals && (cur.h > was.h || cur.a > was.a) && m.status !== 'SCHEDULED') {
      const scorer = [...(m.events ?? [])].reverse().find((e) => e.type.includes('goal'));
      const who = scorer?.player ? ` ${scorer.player}${scorer.type === 'own-goal' ? ' (OG)' : scorer.type === 'penalty-goal' ? ' (pen)' : ''}${scorer.label ? ' ' + scorer.label : ''}.` : '';
      const teamName = cur.h > was.h ? m.home.name : m.away.name;
      const fav = teamIds.has(cur.h > was.h ? m.home.id : m.away.id);
      deliver(`g:${m.id}:${cur.h}-${cur.a}`, fav ? `${teamName} scored!` : 'Goal', `${title}.${who}`, href);
    }
    if (n.redCards && cur.r > was.r) deliver(`r:${m.id}:${cur.r}`, 'Red card', `${title}`, href);
    if (n.halfTime && was.s !== 'HT' && m.status === 'HT') deliver(`ht:${m.id}`, 'Half-time', title, href);
    if (n.fullTime && !['FT', 'AET', 'PEN'].includes(was.s) && ['FT', 'AET', 'PEN'].includes(m.status)) deliver(`ft:${m.id}`, 'Full-time', title + (m.score.pen ? ` (${m.score.pen[0]}–${m.score.pen[1]} pens)` : ''), href);
    if (n.postponed && was.s !== m.status && (m.status === 'POSTPONED' || m.status === 'CANCELLED')) deliver(`pp:${m.id}`, m.status === 'POSTPONED' ? 'Match postponed' : 'Match cancelled', `${m.home.name} v ${m.away.name}`, href);
  }
  const json = JSON.stringify(next);
  try { sessionStorage.setItem(SNAP_KEY, json); localStorage.setItem(SNAP_KEY, json); } catch { /* ignore */ }
}

/**
 * Schedule OS-level kick-off reminders (Android) for followed teams' upcoming matches and
 * user-set match reminders. These fire even if the app is closed.
 */
export async function scheduleReminders(matches: Match[], hrefOf: (m: Match) => string) {
  const p = getPrefs();
  if (!p.notifEnabled || !native() || !p.notif.reminder15) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const teamIds = new Set(p.teams.map((t) => t.id));
  const want = matches.filter((m) => m.kickoff && m.status === 'SCHEDULED' && Date.parse(m.kickoff) - 15 * 60000 > Date.now() && (teamIds.has(m.home.id) || teamIds.has(m.away.id) || p.reminders.some((r) => r.matchId === m.id)));
  const pending = await LocalNotifications.getPending();
  const have = new Set(pending.notifications.map((n) => String(n.extra?.key)));
  const list = want
    .filter((m) => !have.has('rem:' + m.id))
    .slice(0, 40)
    .map((m) => ({
      id: Math.abs(hashInt('rem:' + m.id)),
      title: 'Kick-off in 15 minutes',
      body: `${m.home.name} v ${m.away.name} · ${time(m.kickoff!)}`,
      schedule: { at: new Date(Date.parse(m.kickoff!) - 15 * 60000), allowWhileIdle: true },
      extra: { key: 'rem:' + m.id, url: hrefOf(m) },
    }));
  if (list.length) await LocalNotifications.schedule({ notifications: list });
}

function hashInt(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h % 2_000_000_000;
}

export function addReminder(m: Match, href: string) {
  setPrefs((p) => ({ ...p, reminders: [...p.reminders.filter((r) => r.matchId !== m.id), { matchId: m.id, href, title: `${m.home.name} v ${m.away.name}`, kickoff: m.kickoff ?? m.date }] }));
}
export function removeReminder(id: string) {
  setPrefs((p) => ({ ...p, reminders: p.reminders.filter((r) => r.matchId !== id) }));
}

export async function testNotification() {
  const key = 'test:' + Date.now();
  await deliver(key, 'Halfspace', 'Notifications are on. We will only ping you about what you follow.');
}
