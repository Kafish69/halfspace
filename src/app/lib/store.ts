import { useSyncExternalStore } from 'react';

/** User preferences. Stored on the device; can be moved to another device with a sync code. */
export interface Follow { id: string; name: string; crest?: string; sub?: string }
export interface NotifPrefs {
  kickoff: boolean;
  goals: boolean;
  halfTime: boolean;
  fullTime: boolean;
  redCards: boolean;
  postponed: boolean;
  reminder15: boolean;
  quietFrom: string; // "23:00"
  quietTo: string; // "07:00"
  quiet: boolean;
  sound: boolean;
}
export interface Prefs {
  v: 1;
  theme: 'dark' | 'light' | 'system';
  timeZone: string; // 'auto' or IANA
  feed: 'personal' | 'global';
  teams: Follow[];
  players: Follow[];
  comps: Follow[];
  muted: string[]; // competition ids
  reminders: { matchId: string; href: string; title: string; kickoff: string }[];
  notif: NotifPrefs;
  notifEnabled: boolean;
  newsRegion: string;
}

const DEFAULT: Prefs = {
  v: 1,
  theme: 'dark',
  timeZone: 'auto',
  feed: 'personal',
  teams: [],
  players: [],
  comps: [],
  muted: [],
  reminders: [],
  notif: { kickoff: true, goals: true, halfTime: false, fullTime: true, redCards: true, postponed: true, reminder15: true, quietFrom: '23:00', quietTo: '07:00', quiet: false, sound: true },
  notifEnabled: false,
  newsRegion: 'global',
};

const KEY = 'hs:prefs';
let state: Prefs = load();
const subs = new Set<() => void>();

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT;
    const p = JSON.parse(raw);
    return { ...DEFAULT, ...p, notif: { ...DEFAULT.notif, ...(p.notif ?? {}) } };
  } catch {
    return DEFAULT;
  }
}

export function getPrefs() {
  return state;
}
export function setPrefs(fn: (p: Prefs) => Prefs) {
  state = fn(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch { /* storage full */ }
  subs.forEach((s) => s());
}
export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
  );
}

type Kind = 'teams' | 'players' | 'comps';
export function isFollowing(kind: Kind, id: string) {
  return state[kind].some((f) => f.id === id);
}
export function toggleFollow(kind: Kind, f: Follow) {
  setPrefs((p) => ({ ...p, [kind]: p[kind].some((x) => x.id === f.id) ? p[kind].filter((x) => x.id !== f.id) : [...p[kind], f] }));
}
export function moveFollow(kind: Kind, id: string, dir: -1 | 1) {
  setPrefs((p) => {
    const list = [...p[kind]];
    const i = list.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return p;
    [list[i], list[j]] = [list[j], list[i]];
    return { ...p, [kind]: list };
  });
}

/** Sync code: preferences encoded in a short text the user can paste on another device. No server involved. */
export function exportCode(): string {
  const { teams, players, comps, muted, notif, theme, timeZone, feed } = state;
  const json = JSON.stringify({ teams, players, comps, muted, notif, theme, timeZone, feed });
  return 'HS1.' + btoa(unescape(encodeURIComponent(json)));
}
export function importCode(code: string): boolean {
  try {
    const t = code.trim();
    if (!t.startsWith('HS1.')) return false;
    const data = JSON.parse(decodeURIComponent(escape(atob(t.slice(4)))));
    setPrefs((p) => ({ ...p, ...data, notif: { ...p.notif, ...(data.notif ?? {}) } }));
    return true;
  } catch {
    return false;
  }
}

export function applyTheme(theme: Prefs['theme']) {
  const t = theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : theme;
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f6f4ef' : '#0c0d0f');
}
