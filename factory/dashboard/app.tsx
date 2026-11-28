// Top Grills Reel Factory dashboard: shell + hash routing.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfirmHost, I, ToastHost, useApi } from './ui';
import './liquid';
import { startGlass } from './glass';
startGlass(); // real refractive glass (falls back to the CSS glass without WebGL2)
import { Engine } from './engine-page';
import { AccountMenu, AuthGate } from './auth-page';
import { Facts } from './facts-page';
import { Logs } from './logs-page';
import { Music } from './music-page';
import { Automation, Keys, Library, Overview, ReelPage, StyleClone, Templates, Topics, Variety } from './pages';

const NAV: { id: string; label: string; icon: keyof typeof I }[] = [
  { id: 'overview', label: 'Overview', icon: 'home' },
  { id: 'reels', label: 'Reels', icon: 'film' },
  { id: 'topics', label: 'Topic bank', icon: 'list' },
  { id: 'styles', label: 'Style Clone', icon: 'wand' },
  { id: 'variety', label: 'Variety map', icon: 'chart' },
  { id: 'templates', label: 'Templates & looks', icon: 'layers' },
  { id: 'music', label: 'Music', icon: 'play' },
  { id: 'facts', label: 'Brand facts', icon: 'shield' },
  { id: 'engine', label: 'Claude engine', icon: 'bolt' },
  { id: 'automation', label: 'Automation', icon: 'gear' },
  { id: 'logs', label: 'Usage & logs', icon: 'clock' },
  { id: 'keys', label: 'API keys', icon: 'key' },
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
  const [section, arg] = route.split('/') as [string, string | undefined];
  const page = (() => {
    switch (section) {
      case 'reel': return arg ? <ReelPage key={arg} id={arg} go={go} /> : <Library go={go} />;
      case 'reels': return <Library go={go} />;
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
  const active = section === 'reel' ? 'reels' : section;
  // phone: the menu is a sideways strip; keep the current page's icon in view
  useEffect(() => { document.querySelector('.nav.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [active]);
  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><div className="brand-mark">TG</div><div><b>Reel Factory</b><span>Top Grills</span></div></div>
        {NAV.map((n) => {
          const Icon = I[n.icon];
          return (
            <button key={n.id} className={`nav ${active === n.id ? 'on' : ''}`} onClick={() => go(n.id)}>
              <Icon /><span className="lbl">{n.label}</span>{n.id === 'reels' && waiting > 0 && <span className="badge">{waiting}</span>}
            </button>
          );
        })}
        <AccountMenu />
        <div className="side-foot">Runs on this laptop only<br />localhost · v1</div>
      </aside>
      <main className="main">{page}</main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<ToastHost><ConfirmHost><AuthGate><App /></AuthGate></ConfirmHost></ToastHost>);
