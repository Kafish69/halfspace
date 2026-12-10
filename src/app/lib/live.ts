import { useEffect, useState } from 'react';
import { byOpenLiga } from '../../core/catalog';
import type { Match } from '../../core/model';
import { convert } from '../../core/openliga';

/**
 * Live overlay: OpenLigaDB is keyless and allows browser requests (CORS), so the
 * app polls it directly for goals in German competitions and the Champions League.
 * Polling only happens while the screen is visible and only when a match is live
 * or about to start, and each league is fetched at most once per interval.
 */
const SHORTCUTS = ['bl1', 'bl2', 'bl3', 'dfb', 'ffb1', 'ucl'];
const cache = new Map<string, { at: number; matches: Match[] }>();

async function fetchLeague(shortcut: string): Promise<Match[]> {
  const c = cache.get(shortcut);
  if (c && Date.now() - c.at < 55_000) return c.matches;
  const entry = byOpenLiga.get(shortcut);
  const res = await fetch(`https://api.openligadb.de/getmatchdata/${shortcut}`);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const raw = (await res.json()) as any[];
  const now = new Date().toISOString();
  const matches = raw.map((m) => convert(m, entry?.id ?? shortcut, entry?.name ?? m.leagueName, now));
  cache.set(shortcut, { at: Date.now(), matches });
  return matches;
}

/** Returns live replacements keyed by "compId|home|away". */
export function useLiveOverlay(matches: Match[] | null, enabled: boolean) {
  const [overlay, setOverlay] = useState<Map<string, Match>>(new Map());
  const [lastAt, setLastAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const relevant = (matches ?? []).filter((m) => SHORTCUTS.some((s) => byOpenLiga.get(s)?.id === m.compId));
  const needs = enabled && relevant.some((m) => {
    if (m.status === 'LIVE' || m.status === 'HT') return true;
    if (!m.kickoff) return false;
    const d = Date.parse(m.kickoff) - Date.now();
    return d < 15 * 60_000 && d > -3 * 3600_000 && m.status !== 'FT';
  });
  const comps = [...new Set(relevant.map((m) => m.compId))];
  useEffect(() => {
    if (!needs) return;
    let alive = true;
    const run = async () => {
      if (document.visibilityState !== 'visible') return;
      const map = new Map<string, Match>();
      try {
        for (const s of SHORTCUTS) {
          const id = byOpenLiga.get(s)?.id;
          if (!id || !comps.includes(id)) continue;
          for (const m of await fetchLeague(s)) map.set(`${m.compId}|${m.home.id}|${m.away.id}`, m);
        }
        if (alive) { setOverlay(map); setLastAt(Date.now()); setError(null); }
      } catch (e) {
        if (alive) setError(String((e as Error).message));
      }
    };
    run();
    const id = setInterval(run, 60_000);
    return () => { alive = false; clearInterval(id); };
  }, [needs, comps.join(',')]);
  return { overlay, lastAt, error, active: needs };
}

export function applyOverlay(list: Match[], overlay: Map<string, Match>): Match[] {
  if (!overlay.size) return list;
  return list.map((m) => {
    const o = overlay.get(`${m.compId}|${m.home.id}|${m.away.id}`);
    if (!o) return m;
    const advanced = o.status !== 'SCHEDULED' || m.status === 'SCHEDULED';
    return advanced ? { ...m, status: o.status, score: o.score.ft ? o.score : m.score, events: o.events ?? m.events, updatedAt: o.updatedAt, sources: [...m.sources, ...o.sources.filter((s) => !m.sources.some((x) => x.provider === s.provider))] } : m;
  });
}
