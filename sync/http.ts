/**
 * Centralised request manager for every provider.
 * - per-provider rate limiting (min gap between calls)
 * - daily quota tracking persisted between runs (.cache/quota.json, kept by actions/cache)
 * - TTL cache on disk so old/historical data is not refetched
 * - conditional requests (ETag / Last-Modified) where the server supports them
 * - exponential backoff with jitter on 429/5xx/network errors
 * - in-flight de-duplication
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProviderId } from '../src/core/model';

const CACHE_DIR = process.env.HALFSPACE_CACHE || '.cache';
mkdirSync(join(CACHE_DIR, 'http'), { recursive: true });

export interface ProviderBudget {
  minGapMs: number;
  dailyQuota?: number; // hard stop; we keep a safety margin
  reserve?: number; // requests kept back for live matches
}

export const BUDGETS: Record<ProviderId, ProviderBudget> = {
  openfootball: { minGapMs: 0 },
  openligadb: { minGapMs: 250 },
  thesportsdb: { minGapMs: 3000 }, // free key: 30 req/min (kept well under)
  footballdata: { minGapMs: 6500 }, // free: 10 req/min
  apifootball: { minGapMs: 6500, dailyQuota: 100, reserve: 20 }, // free: 100/day, 10/min
  sportmonks: { minGapMs: 1500, dailyQuota: 2500 },
  rss: { minGapMs: 300 },
};

type QuotaFile = Record<string, { day: string; used: number }>;
const quotaPath = join(CACHE_DIR, 'quota.json');
const quota: QuotaFile = existsSync(quotaPath) ? JSON.parse(readFileSync(quotaPath, 'utf8')) : {};
const today = () => new Date().toISOString().slice(0, 10);

export const usage: Record<string, { requests: number; cacheHits: number; notModified: number; errors: number; lastError?: string; lastSuccess?: string }> = {};
const u = (p: string) => (usage[p] ??= { requests: 0, cacheHits: 0, notModified: 0, errors: 0 });

function quotaUsed(p: ProviderId): number {
  const q = quota[p];
  return q && q.day === today() ? q.used : 0;
}
function bumpQuota(p: ProviderId) {
  const q = quota[p];
  if (!q || q.day !== today()) quota[p] = { day: today(), used: 1 };
  else q.used++;
}
export function remainingQuota(p: ProviderId): number {
  const b = BUDGETS[p];
  if (!b.dailyQuota) return Infinity;
  return b.dailyQuota - quotaUsed(p);
}
export function saveQuota() {
  writeFileSync(quotaPath, JSON.stringify(quota, null, 1));
}

const lastCall: Record<string, number> = {};
const queue: Record<string, Promise<unknown>> = {};
const inflight = new Map<string, Promise<unknown>>();

async function gate(p: ProviderId) {
  const prev = queue[p] ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  queue[p] = prev.then(() => mine);
  await prev;
  const wait = (lastCall[p] ?? 0) + BUDGETS[p].minGapMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall[p] = Date.now();
  return release;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class QuotaError extends Error {}

export interface FetchOpts {
  headers?: Record<string, string>;
  /** Seconds a cached copy stays valid without even asking the server. */
  ttl: number;
  /** Use reserved quota (live matches only). */
  priority?: 'live' | 'normal';
  as?: 'json' | 'text';
  retries?: number;
}

interface CacheEntry { at: number; etag?: string; lastModified?: string; body: string; status: number }

function cacheFile(url: string) {
  return join(CACHE_DIR, 'http', createHash('sha1').update(url).digest('hex') + '.json');
}

export async function get<T = unknown>(provider: ProviderId, url: string, opts: FetchOpts): Promise<T> {
  const key = provider + ' ' + url;
  if (inflight.has(key)) return inflight.get(key) as Promise<T>;
  const p = doGet<T>(provider, url, opts).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Circuit breaker: after N consecutive network failures a provider is skipped for the rest of the run. */
const consecutiveFails: Record<string, number> = {};
const BREAKER = 3;
const OFFLINE = process.env.SYNC_OFFLINE === '1';

async function doGet<T>(provider: ProviderId, url: string, opts: FetchOpts): Promise<T> {
  const file = cacheFile(url);
  if (OFFLINE || (consecutiveFails[provider] ?? 0) >= BREAKER) {
    if (existsSync(file)) { u(provider).cacheHits++; return (opts.as === 'text' ? JSON.parse(readFileSync(file, 'utf8')).body : JSON.parse(JSON.parse(readFileSync(file, 'utf8')).body)) as T; }
    u(provider).lastError ??= OFFLINE ? 'offline mode' : 'provider unreachable; skipped after repeated failures';
    throw new Error(`${provider} skipped (circuit open)`);
  }
  try {
    const v = await doGetInner<T>(provider, url, opts, file);
    consecutiveFails[provider] = 0;
    return v;
  } catch (e) {
    if (!(e instanceof QuotaError) && !/HTTP 4\d\d/.test(String((e as Error).message))) consecutiveFails[provider] = (consecutiveFails[provider] ?? 0) + 1;
    throw e;
  }
}

async function doGetInner<T>(provider: ProviderId, url: string, opts: FetchOpts, file: string): Promise<T> {
  let cached: CacheEntry | undefined;
  if (existsSync(file)) {
    try { cached = JSON.parse(readFileSync(file, 'utf8')); } catch { /* ignore */ }
  }
  const parse = (body: string) => (opts.as === 'text' ? body : JSON.parse(body)) as T;
  if (cached && Date.now() - cached.at < opts.ttl * 1000) {
    u(provider).cacheHits++;
    return parse(cached.body);
  }
  const b = BUDGETS[provider];
  if (b.dailyQuota) {
    const left = remainingQuota(provider) - (opts.priority === 'live' ? 0 : b.reserve ?? 0);
    if (left <= 0) {
      if (cached) { u(provider).cacheHits++; return parse(cached.body); }
      throw new QuotaError(`${provider}: daily request budget reached`);
    }
  }
  const retries = opts.retries ?? 2;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const release = await gate(provider);
    try {
      const headers: Record<string, string> = { 'user-agent': 'Halfspace/1.0 (+https://github.com/Kafish69/halfspace)', ...(opts.headers ?? {}) };
      if (cached?.etag) headers['if-none-match'] = cached.etag;
      if (cached?.lastModified) headers['if-modified-since'] = cached.lastModified;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 20000);
      const res = await fetch(url, { headers, signal: ctl.signal }).finally(() => clearTimeout(timer));
      u(provider).requests++;
      if (b.dailyQuota) bumpQuota(provider);
      if (res.status === 304 && cached) {
        u(provider).notModified++;
        cached.at = Date.now();
        writeFileSync(file, JSON.stringify(cached));
        return parse(cached.body);
      }
      if (res.status === 429 || res.status >= 500) throw new RetryableError(`HTTP ${res.status}`);
      const body = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 160)}`);
      const value = parse(body); // validate before caching
      writeFileSync(file, JSON.stringify({ at: Date.now(), etag: res.headers.get('etag') ?? undefined, lastModified: res.headers.get('last-modified') ?? undefined, body, status: res.status } satisfies CacheEntry));
      u(provider).lastSuccess = new Date().toISOString();
      return value;
    } catch (e) {
      lastErr = e;
      const retryable = e instanceof RetryableError || (e as Error).name === 'AbortError' || (e as Error).name === 'TypeError';
      if (!retryable || attempt === retries) break;
      await sleep(Math.min(30000, 1000 * 2 ** attempt) + Math.random() * 500);
    } finally {
      release();
    }
  }
  u(provider).errors++;
  u(provider).lastError = String((lastErr as Error)?.message ?? lastErr).slice(0, 200);
  if (cached) { u(provider).cacheHits++; return parse(cached.body); } // stale-if-error
  throw lastErr;
}

class RetryableError extends Error {}

/** True when a cached copy of url exists and is younger than ttl seconds (no request needed). */
export function isFresh(url: string, ttl: number): boolean {
  const f = cacheFile(url);
  if (!existsSync(f)) return false;
  try { return Date.now() - JSON.parse(readFileSync(f, 'utf8')).at < ttl * 1000; } catch { return false; }
}
/** Last cached body for url regardless of age (null if never fetched). */
export function peek<T>(url: string): T | null {
  const f = cacheFile(url);
  if (!existsSync(f)) return null;
  try { return JSON.parse(JSON.parse(readFileSync(f, 'utf8')).body) as T; } catch { return null; }
}
