import { useEffect, useRef, useState } from 'react';

/**
 * Data access for the static JSON produced by the sync job.
 * - memory cache + localStorage copy (so previously seen screens work offline)
 * - request de-duplication
 * - every response carries the time it was fetched, so screens can show freshness
 */
const BASE: string = (import.meta.env.VITE_DATA_BASE as string | undefined) || `${import.meta.env.BASE_URL}data/`;

type Entry = { at: number; data: unknown; offline?: boolean };
const mem = new Map<string, Entry>();
const inflight = new Map<string, Promise<Entry>>();
const LS_PREFIX = 'hs:d:';
const PERSIST_MAX = 350_000; // bytes; large files stay memory-only

function readLS(path: string): Entry | null {
  try {
    const raw = localStorage.getItem(LS_PREFIX + path);
    return raw ? (JSON.parse(raw) as Entry) : null;
  } catch {
    return null;
  }
}
function writeLS(path: string, e: Entry, size: number) {
  if (size > PERSIST_MAX) return;
  try {
    localStorage.setItem(LS_PREFIX + path, JSON.stringify(e));
  } catch {
    // Storage full: drop old data copies and carry on.
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(LS_PREFIX)).slice(0, 40).forEach((k) => localStorage.removeItem(k));
    } catch { /* ignore */ }
  }
}

export class NotFound extends Error {
  name = 'NotFound';
}

export async function load<T>(path: string, maxAgeMs = 60_000): Promise<{ data: T; at: number; offline: boolean }> {
  const m = mem.get(path);
  if (m && Date.now() - m.at < maxAgeMs) return { data: m.data as T, at: m.at, offline: !!m.offline };
  if (inflight.has(path)) {
    const e = await inflight.get(path)!;
    return { data: e.data as T, at: e.at, offline: !!e.offline };
  }
  const p = (async (): Promise<Entry> => {
    try {
      const res = await fetch(BASE + path, { cache: 'no-cache' });
      if (res.status === 404) throw new NotFound(path);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const e: Entry = { at: Date.now(), data: JSON.parse(text) };
      mem.set(path, e);
      writeLS(path, e, text.length);
      return e;
    } catch (err) {
      if (err instanceof NotFound) throw err;
      const cached = mem.get(path) ?? readLS(path);
      if (cached) {
        const e = { ...cached, offline: true };
        mem.set(path, e);
        return e;
      }
      throw err;
    } finally {
      inflight.delete(path);
    }
  })();
  inflight.set(path, p);
  const e = await p;
  return { data: e.data as T, at: e.at, offline: !!e.offline };
}

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  notFound: boolean;
  loading: boolean;
  at: number | null;
  offline: boolean;
  reload: () => void;
}

/** React hook around load(). Optional polling interval. */
export function useData<T>(path: string | null, opts: { refreshMs?: number; maxAgeMs?: number } = {}): Loaded<T> {
  const [state, set] = useState<Omit<Loaded<T>, 'reload'>>({ data: null, error: null, notFound: false, loading: !!path, at: null, offline: false });
  const [tick, setTick] = useState(0);
  const pathRef = useRef(path);
  pathRef.current = path;
  useEffect(() => {
    if (!path) return;
    let alive = true;
    set((s) => ({ ...s, loading: s.data === null || pathRef.current !== path }));
    load<T>(path, tick ? 0 : opts.maxAgeMs ?? 60_000)
      .then((r) => alive && set({ data: r.data, at: r.at, offline: r.offline, loading: false, error: null, notFound: false }))
      .catch((e) => alive && set((s) => ({ ...s, loading: false, error: String(e?.message ?? e), notFound: e instanceof NotFound })));
    return () => {
      alive = false;
    };
  }, [path, tick]);
  useEffect(() => {
    if (!opts.refreshMs || !path) return;
    const id = setInterval(() => document.visibilityState === 'visible' && setTick((t) => t + 1), opts.refreshMs);
    return () => clearInterval(id);
  }, [opts.refreshMs, path]);
  // Reset when path changes
  useEffect(() => {
    set({ data: null, error: null, notFound: false, loading: !!path, at: null, offline: false });
  }, [path]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

export function useOnline() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    addEventListener('online', a);
    addEventListener('offline', b);
    return () => {
      removeEventListener('online', a);
      removeEventListener('offline', b);
    };
  }, []);
  return on;
}

export const dataBase = BASE;
