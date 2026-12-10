/**
 * Halfspace normalized football data model.
 * Every provider adapter converts its own response shape into these types,
 * so the UI never depends on a single provider.
 */

export type ProviderId =
  | 'openfootball'
  | 'openligadb'
  | 'thesportsdb'
  | 'footballdata'
  | 'apifootball'
  | 'sportmonks'
  | 'rss';

export interface SourceRef {
  provider: ProviderId;
  /** Original provider ID for this record (as a string). */
  id?: string;
  /** Link to the original record or page where one exists. */
  url?: string;
}

export type Region =
  | 'Europe'
  | 'South America'
  | 'North & Central America'
  | 'Asia'
  | 'Africa'
  | 'Oceania'
  | 'International';

export type CompetitionType = 'league' | 'cup' | 'international' | 'club-international' | 'friendly';
export type Gender = 'men' | 'women';

/** What a provider actually gives us for one competition. Never advertise more than this. */
export interface Coverage {
  fixtures: boolean;
  results: boolean;
  live: boolean;
  events: boolean;
  lineups: boolean;
  statistics: boolean;
  standings: boolean;
  topScorers: boolean;
  assists: boolean;
  history: boolean;
}

export const NO_COVERAGE: Coverage = {
  fixtures: false, results: false, live: false, events: false, lineups: false,
  statistics: false, standings: false, topScorers: false, assists: false, history: false,
};

export interface CompetitionSource extends SourceRef {
  coverage: Coverage;
  seasons: string[];
  /** ISO timestamp of last successful sync for this competition/provider. */
  syncedAt?: string;
  /** Latest match date with a result in this source (to expose lag in community datasets). */
  latestResult?: string;
  note?: string;
}

export interface Competition {
  id: string; // internal stable id, e.g. "eng.1"
  name: string;
  shortName?: string;
  country: string; // country name or "World"/"Europe" etc.
  countryCode?: string; // ISO-ish code for flag
  region: Region;
  gender: Gender;
  type: CompetitionType;
  season: string; // current/latest season label
  emblem?: string;
  sources: CompetitionSource[];
  /** Merged coverage across sources. */
  coverage: Coverage;
}

export type MatchStatus =
  | 'SCHEDULED'
  | 'LIVE'
  | 'HT'
  | 'FT'
  | 'AET'
  | 'PEN'
  | 'POSTPONED'
  | 'CANCELLED'
  | 'SUSPENDED'
  | 'UNKNOWN';

export interface TeamRef {
  id: string; // internal slug
  name: string;
  crest?: string;
  code?: string; // e.g. FIFA code
}

export type EventType =
  | 'goal'
  | 'penalty-goal'
  | 'own-goal'
  | 'penalty-miss'
  | 'yellow'
  | 'second-yellow'
  | 'red'
  | 'sub'
  | 'var'
  | 'period';

export interface MatchEvent {
  minute: number;
  addedTime?: number;
  label: string; // e.g. 90+4'
  type: EventType;
  side: 'home' | 'away' | 'none';
  player?: string;
  detail?: string; // assist, player off, VAR decision, period name
}

export interface LineupPlayer {
  name: string;
  number?: number;
  position?: string;
  captain?: boolean;
}

export interface Lineup {
  formation?: string;
  coach?: string;
  starters: LineupPlayer[];
  bench: LineupPlayer[];
}

export interface MatchStat {
  key: string;
  label: string;
  home: number | null;
  away: number | null;
  unit?: '%';
}

export interface Score {
  ft: [number, number] | null;
  ht?: [number, number] | null;
  et?: [number, number] | null;
  pen?: [number, number] | null;
}

export interface Match {
  id: string;
  compId: string;
  compName: string;
  season?: string;
  round?: string;
  group?: string;
  stage?: string;
  /** Local calendar date of the match (YYYY-MM-DD) as given by source. */
  date: string;
  /** ISO UTC kickoff. Null when the source gives no reliable time. */
  kickoff: string | null;
  status: MatchStatus;
  minute?: string;
  home: TeamRef;
  away: TeamRef;
  score: Score;
  venue?: string;
  city?: string;
  attendance?: number;
  referee?: string;
  events?: MatchEvent[];
  lineups?: { home: Lineup; away: Lineup };
  stats?: MatchStat[];
  sources: SourceRef[];
  /** When the data for this match was last fetched from its provider. */
  updatedAt: string;
  /** True if the provider's free tier delays scores. */
  delayed?: boolean;
}

export interface StandingRow {
  position: number;
  team: TeamRef;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  form?: string; // e.g. "WWDLW" most recent last
  /** Zone description only when the provider supplies one. */
  zone?: string;
}

export interface StandingTable {
  group?: string;
  kind: 'total' | 'home' | 'away';
  rows: StandingRow[];
  source: ProviderId;
  /** True when Halfspace computed it from match results instead of an official provider table. */
  computed: boolean;
  note?: string;
}

export interface PlayerLeader {
  player: string;
  playerId: string;
  team?: string;
  teamId?: string;
  nationality?: string;
  photo?: string;
  value: number;
  appearances?: number;
  minutes?: number;
  penalties?: number;
  assists?: number;
  goals?: number;
  perMatch?: number;
}

export interface Leaderboard {
  key: string;
  label: string;
  unit?: string;
  source: ProviderId;
  computed: boolean;
  method?: string;
  rows: PlayerLeader[];
}

export interface TeamLeaderRow {
  team: TeamRef;
  value: number;
  display?: string;
}

export interface TeamLeaderboard {
  key: string;
  label: string;
  rows: TeamLeaderRow[];
  method: string;
}

export interface CompetitionBundle {
  competition: Competition;
  season: string;
  seasons: string[];
  matches: Match[];
  standings: StandingTable[];
  leaderboards: Leaderboard[];
  teamLeaderboards: TeamLeaderboard[];
  generatedAt: string;
}

export interface NewsItem {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  categories: string[];
  summary?: string; // provider-supplied short description, trimmed; never the full article
}

export interface TransferItem {
  id: string;
  player: string;
  from?: string;
  to?: string;
  date?: string;
  type: 'permanent' | 'loan' | 'free' | 'end-of-loan' | 'unknown';
  fee?: string; // only if verified by provider
  status: 'confirmed' | 'reported';
  source: string;
  url?: string;
}

export interface ProviderStatus {
  id: ProviderId;
  name: string;
  website: string;
  requiresKey: boolean;
  configured: boolean;
  status: 'ok' | 'partial' | 'error' | 'not-configured' | 'skipped';
  requestsUsed: number;
  quota?: string;
  lastSuccess?: string;
  message?: string;
}

export interface SyncMeta {
  generatedAt: string;
  durationMs: number;
  providers: ProviderStatus[];
  competitions: number;
  matches: number;
  days: string[];
}

export interface SearchEntry {
  t: 'team' | 'nation' | 'player' | 'competition' | 'stadium' | 'match' | 'manager' | 'tournament';
  id: string;
  name: string;
  sub?: string;
  href: string;
  alt?: string[];
}
