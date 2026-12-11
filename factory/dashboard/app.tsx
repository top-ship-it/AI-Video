// Top Grills Reel Factory dashboard: shell + hash routing.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfirmHost, foldAll, I, ToastHost, useApi, useFoldCards } from './ui';
import './liquid';
import { startGlass } from './glass';
startGlass(); // real refractive glass (falls back to the CSS glass without WebGL2)
import { Engine } from './engine-page';
import { AccountMenu, AuthGate } from './auth-page';
import { Facts } from './facts-page';
import { Logs } from './logs-page';
import { Music } from './music-page';
import { Automation, Keys, Library, Overview, ReelPage, StyleClone, Templates, Topics, Variety } from './pages';

// grouped like the work: what you do daily first, then what you make reels from, then the set-up
const NAV: { id: string; label: string; icon: keyof typeof I; group: string }[] = [
  { id: 'overview', label: 'Overview', icon: 'home', group: 'Daily' },
  { id: 'reels', label: 'Reels', icon: 'film', group: 'Daily' },
  { id: 'reels/approved', label: 'Approved', icon: 'check', group: 'Daily' },
  { id: 'topics', label: 'Topic bank', icon: 'list', group: 'Daily' },
  { id: 'styles', label: 'Style Clone', icon: 'wand', group: 'Make reels' },
  { id: 'templates', label: 'Templates & looks', icon: 'layers', group: 'Make reels' },
  { id: 'music', label: 'Music', icon: 'play', group: 'Make reels' },
  { id: 'variety', label: 'Variety map', icon: 'chart', group: 'Make reels' },
  { id: 'facts', label: 'Brand facts', icon: 'shield', group: 'Set-up' },
  { id: 'engine', label: 'AI engine', icon: 'bolt', group: 'Set-up' },
  { id: 'automation', label: 'Automation', icon: 'gear', group: 'Set-up' },
  { id: 'keys', label: 'API keys', icon: 'key', group: 'Set-up' },
  { id: 'logs', label: 'Usage & logs', icon: 'clock', group: 'Set-up' },
];

function useRoute(): [string, (r: string) => void] {
  const get = () => location.hash.replace(/^#\/?/, '') || 'overview';
  const [r, setR] = useState(get);
  useEffect(() => {
    const on = () => { setR(get()); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [r, (x) => { location.hash = `/${x}`; }];
}

function App() {
  const [route, go] = useRoute();
  const { data: reels } = useApi<any[]>('/reels', 30000);
  const waiting = reels?.filter((r) => r.status === 'ready' || r.status === 'needs-voice').length ?? 0;
  const approved = reels?.filter((r) => r.status === 'approved').length ?? 0;
  const [section, arg] = route.split('/') as [string, string | undefined];
  const page = (() => {
    switch (section) {
      case 'reel': return arg ? <ReelPage key={arg} id={arg} go={go} /> : <Library go={go} />;
      case 'reels': return <Library key={arg ?? 'all'} go={go} tab={arg} />;
      case 'topics': return <Topics />;
      case 'styles': return <StyleClone />;
      case 'variety': return <Variety />;
      case 'templates': return <Templates />;
      case 'music': return <Music />;
      case 'facts': return <Facts />;
      case 'engine': return <Engine />;
      case 'automation': return <Automation />;
      case 'logs': return <Logs />;
      case 'keys': return <Keys />;
      default: return <Overview go={go} />;
    }
  })();
  useFoldCards(section || 'overview'); // card headings open and close (dropdowns), remembered per page
  const active = section === 'reel' ? 'reels' : route === 'reels/approved' ? 'reels/approved' : section;
  // phone: the menu is a sideways strip; keep the current page's icon in view
  useEffect(() => { document.querySelector('.nav.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [active]);
  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><img className="brand-logo" src="/logo-mark.png" alt="Top Grills" /><div><b>Reel Factory</b><span>Top Grills</span></div></div>
        {NAV.map((n, i) => {
          const Icon = I[n.icon];
          const badge = n.id === 'reels' ? waiting : n.id === 'reels/approved' ? approved : 0;
          return (
            <React.Fragment key={n.id}>
              {n.group !== NAV[i - 1]?.group && <div className="nav-group">{n.group}</div>}
              <button className={`nav ${active === n.id ? 'on' : ''}`} onClick={() => go(n.id)} title={n.id === 'reels' && waiting ? `${waiting} waiting for you` : undefined}>
                <Icon /><span className="lbl">{n.label}</span>{badge > 0 && <span className={`badge${n.id === 'reels/approved' ? ' soft' : ''}`}>{badge}</span>}
              </button>
            </React.Fragment>
          );
        })}
        <AccountMenu />
        <div className="side-foot">Runs on this laptop only<br />localhost · v1</div>
      </aside>
      <main className="main">
        {['facts', 'automation', 'engine'].includes(section) && <div className="fold-bar"><button className="btn sm ghost" onClick={() => foldAll(true)}>Open all</button><button className="btn sm ghost" onClick={() => foldAll(false)}>Close all</button></div>}
        {page}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<ToastHost><ConfirmHost><AuthGate><App /></AuthGate></ConfirmHost></ToastHost>);
