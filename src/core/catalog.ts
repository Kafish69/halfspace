import type { CompetitionType, Gender, Region } from './model';

/**
 * Metadata used to label and cross-link competitions across providers.
 * The list of competitions shown in the app is NOT taken from here: it is
 * discovered from what each provider actually returns during sync. This table
 * only adds names, regions and time zones, and maps provider codes to one internal id.
 */
export interface CatalogEntry {
  id: string;
  name: string;
  short?: string;
  country: string;
  cc?: string; // ISO 3166 alpha-2 for flag emoji (or 'eu', 'world')
  region: Region;
  tz?: string; // home time zone used when a source gives a local time without zone
  gender?: Gender;
  type?: CompetitionType;
  fd?: string; // football-data.org code
  oldb?: string; // OpenLigaDB shortcut
  tsdb?: string; // TheSportsDB league id
  of?: string; // openfootball code
  tier?: number; // ordering inside a country
}

export const CATALOG: CatalogEntry[] = [
  // Europe — England
  { id: 'eng.1', name: 'Premier League', country: 'England', cc: 'gb-eng', region: 'Europe', tz: 'Europe/London', fd: 'PL', tsdb: '4328', of: 'en.1', tier: 1 },
  { id: 'eng.2', name: 'Championship', country: 'England', cc: 'gb-eng', region: 'Europe', tz: 'Europe/London', fd: 'ELC', tsdb: '4329', of: 'en.2', tier: 2 },
  { id: 'eng.3', name: 'League One', country: 'England', cc: 'gb-eng', region: 'Europe', tz: 'Europe/London', tsdb: '4396', of: 'en.3', tier: 3 },
  { id: 'eng.4', name: 'League Two', country: 'England', cc: 'gb-eng', region: 'Europe', tz: 'Europe/London', tsdb: '4397', of: 'en.4', tier: 4 },
  { id: 'sco.1', name: 'Scottish Premiership', country: 'Scotland', cc: 'gb-sct', region: 'Europe', tz: 'Europe/London', tsdb: '4330', of: 'sco.1', tier: 1 },
  // Spain
  { id: 'esp.1', name: 'LaLiga', country: 'Spain', cc: 'es', region: 'Europe', tz: 'Europe/Madrid', fd: 'PD', tsdb: '4335', of: 'es.1', tier: 1 },
  { id: 'esp.2', name: 'Segunda División', country: 'Spain', cc: 'es', region: 'Europe', tz: 'Europe/Madrid', tsdb: '4400', of: 'es.2', tier: 2 },
  // Germany
  { id: 'ger.1', name: 'Bundesliga', country: 'Germany', cc: 'de', region: 'Europe', tz: 'Europe/Berlin', fd: 'BL1', oldb: 'bl1', tsdb: '4331', of: 'de.1', tier: 1 },
  { id: 'ger.2', name: '2. Bundesliga', country: 'Germany', cc: 'de', region: 'Europe', tz: 'Europe/Berlin', oldb: 'bl2', tsdb: '4399', of: 'de.2', tier: 2 },
  { id: 'ger.3', name: '3. Liga', country: 'Germany', cc: 'de', region: 'Europe', tz: 'Europe/Berlin', oldb: 'bl3', of: 'de.3', tier: 3 },
  { id: 'ger.cup', name: 'DFB-Pokal', country: 'Germany', cc: 'de', region: 'Europe', tz: 'Europe/Berlin', type: 'cup', oldb: 'dfb', of: 'de.cup', tier: 5 },
  { id: 'ger.w1', name: 'Frauen-Bundesliga', country: 'Germany', cc: 'de', region: 'Europe', tz: 'Europe/Berlin', gender: 'women', oldb: 'ffb1', tier: 6 },
  // Italy
  { id: 'ita.1', name: 'Serie A', country: 'Italy', cc: 'it', region: 'Europe', tz: 'Europe/Rome', fd: 'SA', tsdb: '4332', of: 'it.1', tier: 1 },
  { id: 'ita.2', name: 'Serie B', country: 'Italy', cc: 'it', region: 'Europe', tz: 'Europe/Rome', tsdb: '4394', of: 'it.2', tier: 2 },
  // France
  { id: 'fra.1', name: 'Ligue 1', country: 'France', cc: 'fr', region: 'Europe', tz: 'Europe/Paris', fd: 'FL1', tsdb: '4334', of: 'fr.1', tier: 1 },
  { id: 'fra.2', name: 'Ligue 2', country: 'France', cc: 'fr', region: 'Europe', tz: 'Europe/Paris', tsdb: '4401', of: 'fr.2', tier: 2 },
  // Others Europe
  { id: 'ned.1', name: 'Eredivisie', country: 'Netherlands', cc: 'nl', region: 'Europe', tz: 'Europe/Amsterdam', fd: 'DED', tsdb: '4337', of: 'nl.1', tier: 1 },
  { id: 'por.1', name: 'Primeira Liga', country: 'Portugal', cc: 'pt', region: 'Europe', tz: 'Europe/Lisbon', fd: 'PPL', tsdb: '4344', of: 'pt.1', tier: 1 },
  { id: 'bel.1', name: 'Belgian Pro League', country: 'Belgium', cc: 'be', region: 'Europe', tz: 'Europe/Brussels', tsdb: '4338', of: 'be.1', tier: 1 },
  { id: 'tur.1', name: 'Süper Lig', country: 'Türkiye', cc: 'tr', region: 'Europe', tz: 'Europe/Istanbul', tsdb: '4339', of: 'tr.1', tier: 1 },
  { id: 'tur.2', name: '1. Lig', country: 'Türkiye', cc: 'tr', region: 'Europe', tz: 'Europe/Istanbul', of: 'tr.2', tier: 2 },
  { id: 'gre.1', name: 'Super League Greece', country: 'Greece', cc: 'gr', region: 'Europe', tz: 'Europe/Athens', tsdb: '4336', of: 'gr.1', tier: 1 },
  { id: 'aut.1', name: 'Austrian Bundesliga', country: 'Austria', cc: 'at', region: 'Europe', tz: 'Europe/Vienna', tsdb: '4621', of: 'at.1', tier: 1 },
  { id: 'aut.2', name: '2. Liga', country: 'Austria', cc: 'at', region: 'Europe', tz: 'Europe/Vienna', of: 'at.2', tier: 2 },
  { id: 'aut.cup', name: 'ÖFB Cup', country: 'Austria', cc: 'at', region: 'Europe', tz: 'Europe/Vienna', type: 'cup', of: 'at.cup', tier: 5 },
  { id: 'sui.1', name: 'Swiss Super League', country: 'Switzerland', cc: 'ch', region: 'Europe', tz: 'Europe/Zurich', tsdb: '4675', of: 'ch.1', tier: 1 },
  { id: 'sui.2', name: 'Challenge League', country: 'Switzerland', cc: 'ch', region: 'Europe', tz: 'Europe/Zurich', of: 'ch.2', tier: 2 },
  { id: 'rus.1', name: 'Russian Premier League', country: 'Russia', cc: 'ru', region: 'Europe', tz: 'Europe/Moscow', of: 'ru.1', tier: 1 },
  { id: 'rus.2', name: 'Russian First League', country: 'Russia', cc: 'ru', region: 'Europe', tz: 'Europe/Moscow', of: 'ru.2', tier: 2 },
  { id: 'hun.1', name: 'NB I', country: 'Hungary', cc: 'hu', region: 'Europe', tz: 'Europe/Budapest', of: 'hu.1', tier: 1 },
  { id: 'cze.1', name: 'Czech First League', country: 'Czechia', cc: 'cz', region: 'Europe', tz: 'Europe/Prague', of: 'cz.1', tier: 1 },
  { id: 'den.1', name: 'Danish Superliga', country: 'Denmark', cc: 'dk', region: 'Europe', tz: 'Europe/Copenhagen', tsdb: '4340', tier: 1 },
  // UEFA
  { id: 'uefa.cl', name: 'UEFA Champions League', short: 'Champions League', country: 'Europe', cc: 'eu', region: 'Europe', tz: 'Europe/Paris', type: 'club-international', fd: 'CL', oldb: 'ucl', tsdb: '4480', of: 'uefa.cl', tier: 0 },
  { id: 'uefa.el', name: 'UEFA Europa League', short: 'Europa League', country: 'Europe', cc: 'eu', region: 'Europe', type: 'club-international', tsdb: '4481', tier: 0 },
  { id: 'uefa.euro', name: 'UEFA European Championship', short: 'EURO', country: 'Europe', cc: 'eu', region: 'International', type: 'international', fd: 'EC', tier: 0 },
  // South America
  { id: 'bra.1', name: 'Brasileirão Série A', country: 'Brazil', cc: 'br', region: 'South America', tz: 'America/Sao_Paulo', fd: 'BSA', tsdb: '4351', of: 'br.1', tier: 1 },
  { id: 'bra.2', name: 'Brasileirão Série B', country: 'Brazil', cc: 'br', region: 'South America', tz: 'America/Sao_Paulo', tsdb: '4404', of: 'br.2', tier: 2 },
  { id: 'arg.1', name: 'Liga Profesional', country: 'Argentina', cc: 'ar', region: 'South America', tz: 'America/Argentina/Buenos_Aires', tsdb: '4406', of: 'ar.1', tier: 1 },
  { id: 'col.1', name: 'Primera A', country: 'Colombia', cc: 'co', region: 'South America', tz: 'America/Bogota', of: 'co.1', tier: 1 },
  { id: 'conmebol.lib', name: 'Copa Libertadores', country: 'South America', cc: 'world', region: 'South America', tz: 'America/Sao_Paulo', type: 'club-international', of: 'copa.l', tsdb: '4501', tier: 0 },
  // North & Central America
  { id: 'usa.1', name: 'Major League Soccer', short: 'MLS', country: 'USA', cc: 'us', region: 'North & Central America', tz: 'America/New_York', of: 'mls', tsdb: '4346', tier: 1 },
  { id: 'mex.1', name: 'Liga MX', country: 'Mexico', cc: 'mx', region: 'North & Central America', tz: 'America/Mexico_City', of: 'mx.1', tsdb: '4350', tier: 1 },
  // Asia & Oceania
  { id: 'jpn.1', name: 'J1 League', country: 'Japan', cc: 'jp', region: 'Asia', tz: 'Asia/Tokyo', of: 'jp.1', tsdb: '4633', tier: 1 },
  { id: 'chn.1', name: 'Chinese Super League', country: 'China', cc: 'cn', region: 'Asia', tz: 'Asia/Shanghai', of: 'cn.1', tier: 1 },
  { id: 'aus.1', name: 'A-League Men', country: 'Australia', cc: 'au', region: 'Oceania', tz: 'Australia/Sydney', of: 'au.1', tsdb: '4356', tier: 1 },
  { id: 'ksa.1', name: 'Saudi Pro League', country: 'Saudi Arabia', cc: 'sa', region: 'Asia', tz: 'Asia/Riyadh', tsdb: '4668', tier: 1 },
  // Africa
  { id: 'egy.1', name: 'Egyptian Premier League', country: 'Egypt', cc: 'eg', region: 'Africa', tz: 'Africa/Cairo', of: 'eg.1', tier: 1 },
  { id: 'alg.1', name: 'Ligue Professionnelle 1', country: 'Algeria', cc: 'dz', region: 'Africa', tz: 'Africa/Algiers', of: 'dz.1', tier: 1 },
  { id: 'mar.1', name: 'Botola Pro', country: 'Morocco', cc: 'ma', region: 'Africa', tz: 'Africa/Casablanca', of: 'ma.1', tier: 1 },
  // FIFA
  { id: 'fifa.wc', name: 'FIFA World Cup', short: 'World Cup', country: 'World', cc: 'world', region: 'International', type: 'international', fd: 'WC', tier: 0 },
  { id: 'fifa.cwc', name: 'FIFA Club World Cup', short: 'Club World Cup', country: 'World', cc: 'world', region: 'International', type: 'club-international', tier: 0 },
  { id: 'fifa.wwc', name: "FIFA Women's World Cup", short: "Women's World Cup", country: 'World', cc: 'world', region: 'International', gender: 'women', type: 'international', tier: 0 },
  { id: 'uefa.nl', name: 'UEFA Nations League', country: 'Europe', cc: 'eu', region: 'International', type: 'international', oldb: 'unl', tier: 0 },
];

export const byId = new Map(CATALOG.map((c) => [c.id, c]));
export const byOpenfootball = new Map(CATALOG.filter((c) => c.of).map((c) => [c.of!, c]));
export const byFootballData = new Map(CATALOG.filter((c) => c.fd).map((c) => [c.fd!, c]));
export const byOpenLiga = new Map(CATALOG.filter((c) => c.oldb).map((c) => [c.oldb!, c]));
export const byTsdb = new Map(CATALOG.filter((c) => c.tsdb).map((c) => [c.tsdb!, c]));

export const REGIONS: Region[] = ['Europe', 'South America', 'North & Central America', 'Asia', 'Africa', 'Oceania', 'International'];

/** International tournaments the app has dedicated centres for, with data availability decided at sync time. */
export const TOURNAMENT_CENTRES = [
  { id: 'fifa.wc', name: 'FIFA World Cup', gender: 'men' },
  { id: 'fifa.wwc', name: "FIFA Women's World Cup", gender: 'women' },
  { id: 'uefa.euro', name: 'UEFA European Championship', gender: 'men' },
  { id: 'fifa.cwc', name: 'FIFA Club World Cup', gender: 'men' },
  { id: 'uefa.nl', name: 'UEFA Nations League', gender: 'men' },
  { id: 'conmebol.copa', name: 'Copa América', gender: 'men' },
  { id: 'caf.afcon', name: 'Africa Cup of Nations', gender: 'men' },
  { id: 'afc.asiancup', name: 'AFC Asian Cup', gender: 'men' },
  { id: 'concacaf.gold', name: 'CONCACAF Gold Cup', gender: 'men' },
  { id: 'ofc.nations', name: 'OFC Nations Cup', gender: 'men' },
  { id: 'olympics', name: 'Olympic football', gender: 'men' },
  { id: 'fifa.youth', name: 'FIFA youth tournaments', gender: 'men' },
  { id: 'friendlies', name: 'International friendlies', gender: 'men' },
] as const;

export function flag(cc?: string): string {
  if (!cc) return '';
  if (cc === 'eu') return '🇪🇺';
  if (cc === 'world') return '🌍';
  if (cc === 'gb-eng') return '🏴󠁧󠁢󠁥󠁮󠁧󠁿';
  if (cc === 'gb-sct') return '🏴󠁧󠁢󠁳󠁣󠁴󠁿';
  if (cc === 'gb-wls') return '🏴󠁧󠁢󠁷󠁬󠁳󠁿';
  if (!/^[a-z]{2}$/.test(cc)) return '';
  return String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}
