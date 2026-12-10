import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { IconBell, IconExplore, IconMoon, IconMore, IconSearch, IconStats, IconSun, IconToday, IconTrophy, Logo } from './components/icons';
import { Skeleton, ToastHost } from './components/ui';
import { useOnline } from './lib/data';
import { applyTheme, setPrefs, usePrefs } from './lib/store';
import Today from './pages/Today';

const MatchPage = lazy(() => import('./pages/MatchPage'));
const CompetitionPage = lazy(() => import('./pages/Competition'));
const Explore = lazy(() => import('./pages/Explore'));
const StatsCentre = lazy(() => import('./pages/StatsCentre'));
const International = lazy(() => import('./pages/International'));
const Search = lazy(() => import('./pages/Search'));
const TournamentPage = lazy(() => import('./pages/Tournament'));
const TournamentHub = lazy(() => import('./pages/Tournament').then((m) => ({ default: m.TournamentHub })));
const NewsPage = lazy(() => import('./pages/NewsTransfers').then((m) => ({ default: m.NewsPage })));
const TransfersPage = lazy(() => import('./pages/NewsTransfers').then((m) => ({ default: m.TransfersPage })));
const TeamPage = lazy(() => import('./pages/TeamPlayer').then((m) => ({ default: m.TeamPage })));
const PlayerPage = lazy(() => import('./pages/TeamPlayer').then((m) => ({ default: m.PlayerPage })));
const Following = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Following })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));
const Sources = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Sources })));
const Status = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Status })));
const About = lazy(() => import('./pages/Settings').then((m) => ({ default: m.About })));
const More = lazy(() => import('./pages/More'));
const Calendar = lazy(() => import('./pages/More').then((m) => ({ default: m.Calendar })));

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** Android: open notification targets and handle the hardware back button. */
function NativeBridge() {
  const nav = useNavigate();
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    (async () => {
      const { Capacitor } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform()) return;
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const { App: CapApp } = await import('@capacitor/app');
      const a = await LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
        const url = e.notification.extra?.url;
        if (url) nav(url);
      });
      const b = await CapApp.addListener('backButton', ({ canGoBack }) => (canGoBack ? history.back() : CapApp.exitApp()));
      const c = await CapApp.addListener('resume', () => window.dispatchEvent(new Event('focus')));
      cleanup = () => { a.remove(); b.remove(); c.remove(); };
    })();
    return () => cleanup?.();
  }, [nav]);
  return null;
}

function Shell() {
  const prefs = usePrefs();
  const online = useOnline();
  useEffect(() => {
    applyTheme(prefs.theme);
    if (prefs.theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: light)');
    const h = () => applyTheme('system');
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [prefs.theme]);
  const dark = document.documentElement.dataset.theme !== 'light';
  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-in">
          <Link to="/" className="brand" aria-label="Halfspace home"><Logo /> Halfspace</Link>
          <nav className="topnav" aria-label="Main">
            <NavLink to="/" end>Today</NavLink>
            <NavLink to="/explore">Explore</NavLink>
            <NavLink to="/stats">Stats</NavLink>
            <NavLink to="/tournament/fifa.wc">World Cup</NavLink>
            <NavLink to="/international">International</NavLink>
            <NavLink to="/transfers">Transfers</NavLink>
            <NavLink to="/news">News</NavLink>
          </nav>
          <div className="top-actions">
            <Link to="/search" className="icon-btn" aria-label="Search"><IconSearch /></Link>
            <Link to="/settings" className="icon-btn" aria-label="Notifications">{<IconBell />}{prefs.notifEnabled && <span className="dot" />}</Link>
            <button className="icon-btn" aria-label="Toggle theme" onClick={() => setPrefs((p) => ({ ...p, theme: dark ? 'light' : 'dark' }))}>{dark ? <IconSun /> : <IconMoon />}</button>
            <Link to="/more" className="icon-btn" aria-label="Profile and more"><IconMore /></Link>
          </div>
        </div>
      </header>
      {!online && <div className="offline-bar" role="status">You’re offline — showing the last saved data. Scores won’t update until you reconnect.</div>}
      <main>
        <ScrollTop />
        <Suspense fallback={<Skeleton rows={6} />}>
          <Routes>
            <Route path="/" element={<Today />} />
            <Route path="/match/:comp/:season/:id" element={<MatchPage />} />
            <Route path="/competition/:id" element={<CompetitionPage />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/stats" element={<StatsCentre />} />
            <Route path="/worldcup" element={<TournamentHub />} />
            <Route path="/tournament/:tid" element={<TournamentHub />} />
            <Route path="/tournament/:tid/:year" element={<TournamentPage />} />
            <Route path="/international" element={<International />} />
            <Route path="/transfers" element={<TransfersPage />} />
            <Route path="/news" element={<NewsPage />} />
            <Route path="/search" element={<Search />} />
            <Route path="/team/:id" element={<TeamPage />} />
            <Route path="/player/:id" element={<PlayerPage />} />
            <Route path="/following" element={<Following />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/sources" element={<Sources />} />
            <Route path="/status" element={<Status />} />
            <Route path="/about" element={<About />} />
            <Route path="/more" element={<More />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="*" element={<div className="empty"><div className="big">Page not found</div><Link to="/" className="btn">Go to today</Link></div>} />
          </Routes>
        </Suspense>
        <footer className="footer">
          Halfspace · Data from <Link to="/sources">openfootball, OpenLigaDB, TheSportsDB, football-data.org</Link> and publisher RSS feeds. Not affiliated with any league or club. <Link to="/about">Privacy & terms</Link>
        </footer>
      </main>
      <nav className="bottomnav" aria-label="Main">
        <NavLink to="/" end><IconToday />Today</NavLink>
        <NavLink to="/explore"><IconExplore />Explore</NavLink>
        <NavLink to="/stats"><IconStats />Stats</NavLink>
        <NavLink to="/tournament/fifa.wc"><IconTrophy />World Cup</NavLink>
        <NavLink to="/more"><IconMore />More</NavLink>
      </nav>
      <ToastHost />
      <NativeBridge />
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <div className="splash" aria-hidden><Logo /></div>
      <Shell />
    </HashRouter>
  );
}
