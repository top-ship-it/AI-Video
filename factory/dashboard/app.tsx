// Top Grills Reel Factory dashboard: shell + hash routing.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfirmHost, foldAll, I, Modal, setAI, ToastHost, useApi, useFoldCards } from './ui';
import './liquid';
import { startGlass } from './glass';
startGlass(); // real refractive glass (falls back to the CSS glass without WebGL2)
import { Engine } from './engine-page';
import { AccountMenu, AuthGate } from './auth-page';
import { Facts } from './facts-page';
import { Logs } from './logs-page';
import { Music } from './music-page';
import { Automation, Keys, Library, Overview, ReelPage, StyleClone, Templates, Topics, Variety } from './pages';
import { NAV, TABBAR } from './nav';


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
  const [more, setMore] = useState(false);
  const { data: reels } = useApi<any[]>('/reels?view=ids', 30000); // only id + status: the badges need nothing more
  const { data: chosen } = useApi<any>('/engine/agent', 30000); // which AI runs the factory: every page names it
  setAI(chosen);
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
  const here = NAV.find((n) => n.id === active);
  const badgeOf = (id: string) => (id === 'reels' ? waiting : id === 'reels/approved' ? approved : 0);
  const open = (id: string) => { setMore(false); go(id); };
  return (
    <div className="app">
      {/* phone only: brand + the page you are on, and a shortcut to what waits for you */}
      <header className="topbar">
        <img className="brand-logo" src="/logo-mark.png" alt="" />
        <div className="topbar-title"><b>Reel Factory</b><span>Top Grills{here && here.id !== 'overview' ? ` · ${here.label}` : ''}</span></div>
        {waiting > 0 && <button className="btn sm primary" onClick={() => go('reels/review')}>{waiting} waiting</button>}
      </header>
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
      <nav className="tabbar" aria-label="Main menu">
        {TABBAR.map((id) => {
          const n = NAV.find((x) => x.id === id)!; const Icon = I[n.icon]; const b = badgeOf(id);
          return <button key={id} className={active === id ? 'on' : ''} aria-current={active === id ? 'page' : undefined} onClick={() => open(id)}>
            <Icon />{n.short ?? n.label}{b > 0 && <span className={`badge${id === 'reels/approved' ? ' soft' : ''}`}>{b}</span>}
          </button>;
        })}
        <button className={!TABBAR.includes(active) ? 'on' : ''} aria-haspopup="dialog" aria-expanded={more} onClick={() => setMore(true)}><I.menu />More</button>
      </nav>
      {more && <Modal title="Menu" className="menu-sheet" onClose={() => setMore(false)}>
        {[...new Set(NAV.map((n) => n.group))].map((g) => (
          <div key={g} className="sheet-group">
            <div className="nav-group">{g}</div>
            {NAV.filter((n) => n.group === g).map((n) => { const Icon = I[n.icon]; const b = badgeOf(n.id); return (
              <button key={n.id} className={`nav ${active === n.id ? 'on' : ''}`} aria-current={active === n.id ? 'page' : undefined} onClick={() => open(n.id)}>
                <Icon /><span className="lbl">{n.label}</span>{b > 0 && <span className={`badge${n.id === 'reels/approved' ? ' soft' : ''}`}>{b}</span>}
              </button>); })}
          </div>
        ))}
        <div className="nav-group">Account</div>
        <AccountMenu />
      </Modal>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<ToastHost><ConfirmHost><AuthGate><App /></AuthGate></ConfirmHost></ToastHost>);
