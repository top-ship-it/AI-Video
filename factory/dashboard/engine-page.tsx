// "Claude engine" page: Claude Code login check, Run now / Stop, live activity, render queue, built-in schedule.
import React, { useEffect, useRef, useState } from 'react';
import { api, copy, fmtDate, I, RenderProgress, Spinner, Status, useApi, useConfirm, useToast } from './ui';
import { Head } from './pages';

/** Start / Pause / Stop for the whole factory, with its state. Used on the Overview and the Claude engine page. */
export function ControlBar() {
  const { data, reload } = useApi<any>('/engine', 4000);
  const toast = useToast(); const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const cur = data.current, paused = data.paused;
  const act = async (fn: () => Promise<any>, ok: string) => { setBusy(true); try { await fn(); toast(ok); } catch (e) { toast((e as Error).message, 'err'); } setBusy(false); reload(); };
  const state = paused ? (paused.frozen ? `Paused · render of ${paused.reel} frozen` : cur ? 'Pausing after this Claude run' : 'Paused')
    : cur ? (cur.kind === 'claude' ? 'Running · Claude is working' : `Running · rendering ${cur.reel}`) : data.enabled ? 'Idle · waiting for the next run' : 'Automation off';
  const cls = paused ? 'warn' : cur ? 'ok' : data.enabled ? 'info' : 'bad';
  const start = () => paused ? act(() => api('/engine/resume', { body: {} }), 'Resumed') : act(() => api('/engine/run', { body: {} }), 'Claude started');
  const pause = async () => {
    if (cur?.kind === 'claude' && !(await confirm({ title: 'Pause the factory?', text: 'Claude finishes the step it is on (it cannot be frozen mid-conversation). After that nothing new starts until you press Start.', ok: 'Pause' }))) return;
    act(() => api('/engine/pause', { body: {} }), cur?.kind === 'render' ? 'Render frozen. Press Start to continue.' : 'Factory paused');
  };
  const stop = async () => { if (await confirm({ title: 'Stop the current run?', text: cur?.kind === 'render' ? 'The render stops and has to start again from the beginning later. Use Pause to keep its progress.' : 'Claude stops now. Finished work is kept.', ok: 'Stop', danger: true })) act(() => api('/engine/stop', { body: {} }), 'Stopped'); };
  return (
    <div className="control-bar">
      <span className={`chip ${cls}`}>{state}</span>
      <button className="btn sm primary" disabled={busy || (!paused && !!cur)} onClick={start} title={paused ? 'Resume' : 'Start the factory now'}><I.play /> {paused ? 'Resume' : 'Start'}</button>
      <button className="btn sm" disabled={busy || !!paused} onClick={pause} title="Pause"><span style={{ fontWeight: 900 }}>❚❚</span> Pause</button>
      <button className="btn sm danger" disabled={busy || !cur} onClick={stop} title="Stop the current run"><span style={{ fontWeight: 900 }}>■</span> Stop</button>
    </div>
  );
}

const KIND: Record<string, { ico: string; cls: string }> = {
  info: { ico: '•', cls: 'dim' }, text: { ico: '✦', cls: '' }, tool: { ico: '›', cls: 'mono muted' }, log: { ico: '·', cls: 'mono dim' },
  warn: { ico: '!', cls: 'warn' }, error: { ico: '✕', cls: 'bad' }, done: { ico: '✓', cls: 'ok' },
};
const dur = (a?: string, b?: string) => { if (!a) return ''; const s = Math.round(((b ? Date.parse(b) : Date.now()) - Date.parse(a)) / 1000); return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`; };

function Feed({ id, live }: { id: string; live: boolean }) {
  const [events, setEvents] = useState<any[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    let since = 0, stop = false; setEvents([]);
    const load = async () => {
      try {
        const r = await api<any>(`/engine/feed?id=${id}&since=${since}`);
        if (stop) return;
        if (r.events.length) { since = r.total; setEvents((e) => [...e, ...r.events].slice(-600)); }
      } catch {}
    };
    load();
    const t = live ? setInterval(load, 2000) : undefined;
    return () => { stop = true; if (t) clearInterval(t); };
  }, [id, live]);
  useEffect(() => { const b = box.current; if (b && stick.current) b.scrollTop = b.scrollHeight; }, [events]);
  return (
    <div className="feed" ref={box} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 40; }}>
      {events.length ? events.map((e, i) => { const k = KIND[e.kind] ?? KIND.info; return (
        <div key={i} className={`feed-row ${e.kind}`}><span className="feed-ico">{k.ico}</span><span className={k.cls} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{e.text}</span><span className="feed-t">{new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
      ); }) : <div className="muted" style={{ padding: 12 }}>{live ? <><Spinner /> Waiting for the first step…</> : 'No activity recorded.'}</div>}
      {live && events.length > 0 && <div className="feed-row"><span className="feed-ico"><Spinner /></span><span className="dim">working…</span></div>}
    </div>
  );
}

export function Engine() {
  const { data, reload } = useApi<any>('/engine', 4000);
  const { data: settings, reload: rs } = useApi<any>('/settings');
  const toast = useToast(); const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<string | null>(null);
  if (!data || !settings) return <div className="row" style={{ padding: 40 }}><Spinner /> <span className="muted">Checking Claude Code…</span></div>;
  const c = data.claude ?? {}, cur = data.current;
  const keyMode = data.auth === 'api-key';
  const ready = c.installed && (keyMode ? data.hasApiKey : c.loggedIn !== false && !c.usesApiKey);
  const setAuth = async (mode: string) => { try { await api('/settings', { method: 'PUT', body: { engine: { auth: mode } } }); toast(mode === 'api-key' ? 'Claude now runs on your API key' : 'Claude now runs on your Claude plan'); reload(); } catch (e) { toast((e as Error).message, 'err'); } };
  const shown = view ?? cur?.id ?? data.history?.[0]?.id ?? null;
  const shownRun = cur?.id === shown ? cur : data.history?.find((h: any) => h.id === shown);
  const act = async (fn: () => Promise<any>, ok: string) => { setBusy(true); try { await fn(); toast(ok); setView(null); await reload(); } catch (e) { toast((e as Error).message, 'err'); } setBusy(false); };
  const runNow = () => act(() => api('/engine/run', { body: {} }), 'Claude started');
  const stop = async () => { if (await confirm({ title: 'Stop this run?', text: 'Claude (or the render) stops now. Finished work is kept; the rest runs next time.', ok: 'Stop', danger: true })) act(() => api('/engine/stop', { body: {} }), 'Stopped'); };
  const render = (reel: string) => act(() => api('/engine/render', { body: { reel } }), `Rendering ${reel}`);
  const setRunner = async (runner: string) => {
    try { await api('/settings', { method: 'PUT', body: { automation: { runner } } }); toast(runner === 'dashboard' ? 'The dashboard now runs the schedule' : 'The Claude app runs the schedule'); rs(); reload(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <>
      <Head title="Claude engine" sub="Claude Code works for you in the background, on your own Claude plan. No API key needed."
        right={<ControlBar />} />
      <div className="grid g3">
        <div className="card">
          <h3><I.shield /> Claude Code</h3>
          <div className="seg" style={{ marginBottom: 12 }}>
            <button className={!keyMode ? 'on' : ''} onClick={() => setAuth('plan')}>My Claude plan</button>
            <button className={keyMode ? 'on' : ''} disabled={!data.hasApiKey && !keyMode} title={data.hasApiKey ? '' : 'Add ANTHROPIC_API_KEY on the API keys page first'} onClick={() => setAuth('api-key')}>Claude API key</button>
          </div>
          {keyMode && <div className="note" style={{ marginBottom: 12, fontSize: 12.5 }}>Claude runs on your <b>API key</b> (pay per use, billed by Anthropic). The plan login below is not used.</div>}
          {!keyMode && !data.hasApiKey && <p className="dim" style={{ margin: '0 0 10px', fontSize: 12.5 }}>To run on an API key instead, add <span className="mono">ANTHROPIC_API_KEY</span> on the API keys page.</p>}
          {!c.installed ? <div className="stack">
            <div className="row"><span className="chip bad">Not installed</span></div>
            <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>Install Claude Code on this computer (needs Node.js), then log in:</p>
            <CopyLine text="npm install -g @anthropic-ai/claude-code" />
          </div> : <div className="stack">
            <div className="row between"><span className="muted">Installed</span><span className="mono">v{c.version}</span></div>
            <div className="row between"><span className="muted">Login</span>{c.loggedIn ? <span className="chip ok">Logged in</span> : c.loggedIn === false ? <span className="chip bad">Not logged in</span> : <span className="chip warn">Unknown</span>}</div>
            {c.plan && <div className="row between"><span className="muted">Plan</span><b style={{ textTransform: 'capitalize' }}>{c.plan}</b></div>}
            {c.authMethod && <div className="row between"><span className="muted">Method</span><span className="mono">{c.authMethod}</span></div>}
            {c.usesApiKey && <div className="note warn">Claude Code is using an API key. Log out and log in with your Claude account, so it runs on your plan.</div>}
            {(c.loggedIn === false || c.usesApiKey || data.login?.status !== 'idle') && <LoginBox login={data.login ?? { status: 'idle' }} reload={reload} />}
            <div className="row">
              <button className="btn sm ghost" onClick={() => api('/engine?refresh').then(reload)}><I.refresh /> Check again</button>
              {c.loggedIn && <button className="btn sm ghost" disabled={!!cur} onClick={async () => { if (await confirm({ title: 'Log out of Claude?', text: 'The factory stops working until you log in again.', ok: 'Log out', danger: true })) act(() => api('/engine/logout', { body: {} }), 'Logged out'); }}>Log out</button>}
            </div>
          </div>}
        </div>

        <div className="card">
          <h3><I.clock /> Schedule</h3>
          <div className="stack" style={{ gap: 12 }}>
            <div className="seg">
              <button className={data.runner !== 'dashboard' ? 'on' : ''} onClick={() => setRunner('claude-app')}>Claude desktop app</button>
              <button className={data.runner === 'dashboard' ? 'on' : ''} disabled={!c.loggedIn && data.runner !== 'dashboard'} title={c.loggedIn ? '' : 'Log in to Claude Code first'} onClick={() => setRunner('dashboard')}>This dashboard</button>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>
              {data.runner === 'dashboard'
                ? <>The dashboard starts Claude at <b>{settings.automation?.runTime}</b> and 12 hours later. It must stay running (on a server it runs all the time).</>
                : <>The scheduled task in the Claude desktop app runs the factory. Choose <b>This dashboard</b> on a server or a client's computer.</>}
            </p>
            <div className="row between"><span className="muted">Automation</span>{data.enabled ? <span className="chip ok">On</span> : <span className="chip warn">Paused</span>}</div>
            {data.nextRun && <div className="row between"><span className="muted">Next run</span><b>{fmtDate(data.nextRun)}</b></div>}
            {data.runner === 'dashboard' && <div className="note" style={{ fontSize: 12.5 }}>The Claude app's scheduled task now skips its runs by itself, so the factory never runs twice.</div>}
            {!c.loggedIn && <p className="dim" style={{ margin: 0, fontSize: 12.5 }}>"This dashboard" unlocks after you log in to Claude Code.</p>}
          </div>
        </div>

        <div className="card">
          <h3><I.film /> Render queue <small>{data.renderQueue.length}</small></h3>
          <p className="muted" style={{ marginTop: 0, fontSize: 13.5 }}>When Claude approves a reel's stills, the dashboard renders the final video by itself. This takes 1–3 hours.</p>
          {data.renderQueue.length ? <div className="stack">{data.renderQueue.map((r: string) => (
            <div key={r} className="row between"><span className="mono" style={{ fontSize: 12.5 }}>{r}</span><button className="btn sm" disabled={!!cur || busy} onClick={() => render(r)}><I.play /> Render now</button></div>
          ))}</div> : <p className="dim" style={{ margin: 0 }}>Nothing waiting.</p>}
          {data.factoryBusy && !cur && <div className="note warn" style={{ marginTop: 12 }}>A factory run started outside the dashboard is still going.</div>}
        </div>

        <div className="card span2">
          <h3>{cur ? <><span className="pulse" /> Live: {cur.kind === 'claude' ? 'Claude is working' : `rendering ${cur.reel}`}</> : <><I.eye /> Activity</>}
            <small>{shownRun ? `${shownRun.kind === 'claude' ? 'Claude' : 'Render'} · ${fmtDate(shownRun.startedAt)} · ${dur(shownRun.startedAt, shownRun.endedAt)}` : ''}</small></h3>
          {cur?.kind === 'render' && <div style={{ marginBottom: 12 }}><RenderProgress p={cur.progress} title={`Rendering ${cur.reel}`} paused={!!data.paused?.frozen} /></div>}
          {shown ? <Feed key={shown} id={shown} live={cur?.id === shown} /> : <EmptyEngine ready={ready} />}
          {shownRun?.summary && !cur && <div className="note" style={{ marginTop: 12 }}>{shownRun.summary}</div>}
          {shownRun?.error && !cur && <div className="note warn" style={{ marginTop: 12 }}>{shownRun.error}</div>}
        </div>

        <div className="card">
          <h3><I.refresh /> Runs</h3>
          {data.history?.length ? <div className="stack" style={{ gap: 6 }}>{data.history.map((h: any) => (
            <button key={h.id} className={`run-row ${h.id === shown ? 'on' : ''}`} onClick={() => setView(h.id)}>
              <span><b>{h.kind === 'claude' ? 'Claude' : `Render ${h.reel ?? ''}`}</b><br /><span className="dim" style={{ fontSize: 12 }}>{fmtDate(h.startedAt)} · {h.trigger === 'schedule' ? 'scheduled' : h.trigger === 'worker' ? 'automatic' : 'Run now'} · {dur(h.startedAt, h.endedAt)}</span></span>
              <Status s={h.status} />
            </button>
          ))}</div> : <p className="dim" style={{ margin: 0 }}>No runs yet.</p>}
        </div>
      </div>
    </>
  );
}

function EmptyEngine({ ready }: { ready: boolean }) {
  return <div className="muted" style={{ padding: '18px 4px', lineHeight: 1.6 }}>{ready
    ? <>Press <b>Run now</b> and watch Claude work here: it checks what's due, writes scripts, reviews stills and queues renders, then writes a report for you.</>
    : <>Log in to Claude Code first (left card). Then press <b>Run now</b>.</>}</div>;
}

/** Sign in to Claude Code from the dashboard: link → Claude page → (code back here, if the page shows one). */
function LoginBox({ login, reload }: { login: any; reload: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const call = async (path: string, body: any = {}, ok?: string) => {
    setBusy(true);
    try { const r = await api<any>(path, { body }); if (ok) toast(ok); await reload(); return r; } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  const start = async () => { const r = await call('/engine/login'); if (r?.url) window.open(r.url, '_blank', 'noopener'); };
  if (login.status === 'idle' || login.status === 'failed' || login.status === 'done') return (
    <div className="stack" style={{ gap: 10 }}>
      <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>Log in once with <b>your own</b> Claude account (Pro or Max plan). It stays logged in.</p>
      {login.status === 'failed' && <div className="note warn" style={{ fontSize: 12.5 }}>{login.message}</div>}
      <button className="btn primary" disabled={busy} onClick={start}><I.key /> Log in with Claude</button>
    </div>
  );
  return (
    <div className="login-box stack" style={{ gap: 10 }}>
      {login.status === 'checking' ? <div className="row"><Spinner /> <span>Checking the code…</span></div> : <>
        <div className="login-step"><b>1</b><span>Open the Claude sign-in page and log in with your Claude account. {login.url ? '' : <Spinner />}</span></div>
        {login.url && <a className="btn sm" href={login.url} target="_blank" rel="noopener noreferrer"><I.eye /> Open sign-in page</a>}
        <div className="login-step"><b>2</b><span>Press <b>Authorize</b>. If the page then shows a code, copy it and paste it here:</span></div>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input className="input mono" placeholder="Paste the code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} style={{ minWidth: 0 }} />
          <button className="btn primary sm" disabled={busy || code.trim().length < 6} onClick={async () => { await call('/engine/login/code', { code }, 'Code sent'); setCode(''); }}>Send</button>
        </div>
        <p className="dim" style={{ margin: 0, fontSize: 12 }}>If no code appears, the login finishes by itself in a few seconds.</p>
      </>}
      <button className="btn sm ghost" disabled={busy} onClick={() => call('/engine/login/cancel')}>Cancel</button>
    </div>
  );
}

function CopyLine({ text }: { text: string }) {
  const toast = useToast();
  return <div className="copy-line"><span className="mono">{text}</span><button className="btn sm ghost" onClick={() => copy(text, toast, 'Copied')}><I.copy /></button></div>;
}
