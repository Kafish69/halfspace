import type { Match } from '../../core/model';
import { finalScore } from '../../core/util';
import { getPrefs } from './store';

export function tz(): string {
  const p = getPrefs().timeZone;
  return p && p !== 'auto' ? p : Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Local calendar date (YYYY-MM-DD) in the user's zone. */
export function localDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function matchLocalDate(m: Match): string {
  return m.kickoff ? localDate(new Date(m.kickoff)) : m.date;
}

export function time(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone: tz(), hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function dayLabel(date: string, style: 'long' | 'short' = 'long'): string {
  const today = localDate();
  const d = new Date(date + 'T12:00:00Z');
  const diff = Math.round((d.getTime() - new Date(today + 'T12:00:00Z').getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return new Intl.DateTimeFormat(undefined, style === 'long' ? { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' } : { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d);
}

export function shortDate(date: string, withYear = false): string {
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: withYear ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'));
}

export function ago(at: number | string): string {
  const t = typeof at === 'number' ? at : Date.parse(at);
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 60) return `${d} days ago`;
  return shortDate(new Date(t).toISOString().slice(0, 10), true);
}

export function until(iso: string): string {
  const m = Math.round((Date.parse(iso) - Date.now()) / 60000);
  if (m <= 0) return 'now';
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `in ${h} h ${m % 60 ? (m % 60) + ' min' : ''}`.trim();
  return `in ${Math.round(h / 24)} days`;
}

export const isLive = (m: Match) => m.status === 'LIVE' || m.status === 'HT';
export const isDone = (m: Match) => m.status === 'FT' || m.status === 'AET' || m.status === 'PEN';

export function statusText(m: Match): string {
  switch (m.status) {
    case 'LIVE': return m.minute ?? 'Live';
    case 'HT': return 'HT';
    case 'FT': return 'FT';
    case 'AET': return 'AET';
    case 'PEN': return 'Pens';
    case 'POSTPONED': return 'Postp.';
    case 'CANCELLED': return 'Canc.';
    case 'SUSPENDED': return 'Susp.';
    case 'SCHEDULED': return m.kickoff ? time(m.kickoff) : 'TBC';
    default: return m.kickoff && Date.parse(m.kickoff) < Date.now() ? 'No result' : m.kickoff ? time(m.kickoff) : 'TBC';
  }
}

export function longStatus(m: Match): string {
  switch (m.status) {
    case 'LIVE': return m.minute ? `Live · ${m.minute}` : 'In play (this source gives no match clock)';
    case 'HT': return 'Half-time';
    case 'FT': return 'Full-time';
    case 'AET': return 'After extra time';
    case 'PEN': return m.score.pen ? `Penalties ${m.score.pen[0]}–${m.score.pen[1]}` : 'After penalties';
    case 'POSTPONED': return 'Postponed';
    case 'CANCELLED': return 'Cancelled';
    case 'SUSPENDED': return 'Suspended';
    case 'SCHEDULED': return m.kickoff ? `Kick-off ${dayLabel(matchLocalDate(m))} ${time(m.kickoff)}` : `${dayLabel(m.date)} · time to be confirmed`;
    default: return 'No result available from our sources yet';
  }
}

export function scoreOf(m: Match): [number, number] | null {
  return finalScore(m.score);
}

export function initials(name: string): string {
  const w = name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  if (w.length === 1) return w[0].slice(0, 3).toUpperCase();
  return (w[0][0] + w[1][0] + (w[2]?.[0] ?? '')).toUpperCase();
}

export function plural(n: number, s: string, p = s + 's') {
  return `${n} ${n === 1 ? s : p}`;
}
