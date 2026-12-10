import type { MatchStatus, Score } from './model';

/** Remove diacritics and lowercase. */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/ı/g, 'i')
    .toLowerCase();
}

export function slug(s: string): string {
  return fold(s).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const CLUB_NOISE = /\b(fc|cf|afc|sc|ac|ssc|sv|vfl|vfb|tsg|fk|sk|cd|ud|rcd|ca|ec|se|cr|club|calcio|1\.|1)\b/g;

/** Key used to match the same team across providers ("Arsenal FC" == "Arsenal"). */
export function teamKey(name: string): string {
  const base = fold(name)
    .replace(/\./g, ' ')
    .replace(/[''`]/g, '')
    .replace(CLUB_NOISE, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return (base || fold(name)).replace(/\s+/g, '-');
}

/** Clean display name: drops trailing "FC"/"AFC" style suffixes that add noise. */
export function displayTeam(name: string): string {
  return name.replace(/\s+(FC|AFC|CF)$/i, '').trim();
}

/** "MOKOENA" style uppercase surnames -> "Mokoena". Leaves mixed-case names alone. */
export function prettyPerson(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => (w.length > 1 && w === w.toUpperCase() && /[A-ZÀ-Þ]/.test(w) ? titleWord(w) : w))
    .join(' ');
}
function titleWord(w: string) {
  return w
    .toLowerCase()
    .replace(/(^|[-'’])(\p{L})/gu, (_m, p, c) => p + c.toUpperCase());
}

export function playerKey(name: string): string {
  return slug(prettyPerson(name));
}

/** Parse "90+4", "45", 67, "120+1" into minute + added time. */
export function parseMinute(m: string | number | undefined | null): { minute: number; added?: number; label: string } {
  if (m === undefined || m === null || m === '') return { minute: 0, label: '' };
  const s = String(m).replace(/['’]/g, '').trim();
  const mm = s.match(/^(\d+)\s*(?:\+\s*(\d+))?/);
  if (!mm) return { minute: 0, label: s };
  const minute = parseInt(mm[1], 10);
  const added = mm[2] ? parseInt(mm[2], 10) : undefined;
  return { minute, added, label: added ? `${minute}+${added}'` : `${minute}'` };
}

/**
 * openfootball scores come either as [a,b] or {ft,ht,et,p}.
 * In their dict form "ft" is the 90-minute score and "et" the score after extra time.
 */
export function parseOpenScore(raw: unknown): Score {
  if (Array.isArray(raw) && raw.length === 2) return { ft: [Number(raw[0]), Number(raw[1])] };
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, [number, number]>;
    const pair = (x?: [number, number]) => (Array.isArray(x) && x.length === 2 ? ([Number(x[0]), Number(x[1])] as [number, number]) : null);
    return { ft: pair(r.ft) ?? pair(r.et), ht: pair(r.ht), et: pair(r.et), pen: pair(r.p) };
  }
  return { ft: null };
}

/** Final score to display (after extra time if played). */
export function finalScore(s: Score): [number, number] | null {
  return s.et ?? s.ft ?? null;
}

/** Winner side using ET and penalties. */
export function winnerSide(s: Score): 'home' | 'away' | 'draw' | null {
  const f = finalScore(s);
  if (!f) return null;
  if (f[0] !== f[1]) return f[0] > f[1] ? 'home' : 'away';
  if (s.pen) return s.pen[0] > s.pen[1] ? 'home' : 'away';
  return 'draw';
}

export function statusFromScore(s: Score, kickoffISO: string | null, date: string, now = Date.now()): MatchStatus {
  if (s.ft) return s.pen ? 'PEN' : s.et ? 'AET' : 'FT';
  const t = kickoffISO ? Date.parse(kickoffISO) : Date.parse(date + 'T23:59:00Z');
  if (t > now) return 'SCHEDULED';
  // Past, but no result in this source. We do not know what happened.
  return 'UNKNOWN';
}

/** Offset (minutes) of an IANA time zone at a given UTC instant. */
export function tzOffsetMinutes(timeZone: string, utc: Date): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = Object.fromEntries(dtf.formatToParts(utc).map((x) => [x.type, x.value]));
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUTC - utc.getTime()) / 60000);
}

/** Convert a wall-clock time in a zone to a UTC ISO string (DST-safe). */
export function zonedToUtc(date: string, time: string, timeZone: string): string {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let off = tzOffsetMinutes(timeZone, new Date(guess));
  let ts = guess - off * 60000;
  const off2 = tzOffsetMinutes(timeZone, new Date(ts));
  if (off2 !== off) ts = guess - off2 * 60000;
  return new Date(ts).toISOString();
}

/**
 * openfootball times: "13:00 UTC-6", "21:00", "20:45 CET", "16:00 UTC+1".
 * When no zone is given we fall back to the league's home zone (if known).
 */
export function openKickoff(date: string, time: string | undefined, fallbackZone?: string): string | null {
  if (!time) return null;
  const m = time.match(/^(\d{1,2}):(\d{2})(?:\s*(.*))?$/);
  if (!m) return null;
  const hhmm = `${m[1].padStart(2, '0')}:${m[2]}`;
  const zone = (m[3] || '').trim();
  const off = zone.match(/^UTC\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i);
  if (off) {
    const sign = off[1] === '-' ? -1 : 1;
    const mins = sign * (parseInt(off[2], 10) * 60 + (off[3] ? parseInt(off[3], 10) : 0));
    const [y, mo, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, mo - 1, d, +m[1], +m[2]) - mins * 60000).toISOString();
  }
  const named: Record<string, string> = {
    CET: 'Europe/Berlin', CEST: 'Europe/Berlin', BST: 'Europe/London', GMT: 'Europe/London', WET: 'Europe/Lisbon',
    EET: 'Europe/Athens', MSK: 'Europe/Moscow', UTC: 'UTC',
  };
  const tz = named[zone.toUpperCase()] || (zone ? undefined : fallbackZone);
  if (!tz) return null;
  try {
    return zonedToUtc(date, hhmm, tz);
  } catch {
    return null;
  }
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return isoDate(d);
}

export function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/** Simple similarity for search: 0..1 */
export function similarity(a: string, b: string): number {
  a = fold(a);
  b = fold(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (b.startsWith(a)) return 0.95;
  if (b.split(/[\s-]+/).some((w) => w.startsWith(a))) return 0.9;
  if (b.includes(a)) return 0.8;
  // Damerau-free Levenshtein on the shorter prefix window
  const n = a.length;
  const target = b.slice(0, Math.max(n + 2, 1));
  const d = lev(a, target);
  const sc = 1 - d / Math.max(n, target.length);
  return sc > 0.6 ? sc * 0.75 : 0;
}

function lev(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}
