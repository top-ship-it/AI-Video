// "Claude engine" page: Claude Code login check, Run now / Stop, live activity, render queue, built-in schedule.
import React, { useEffect, useRef, useState } from 'react';
import { api, copy, fmtDate, I, refreshAll, RenderProgress, Spinner, Status, useApi, useConfirm, useToast } from './ui';
import { Head } from './pages';

/** Start / Pause / Stop for the whole factory, with its state. Used on the Overview and the Claude engine page. */
export function ControlBar() {
  const { data, reload } = useApi<any>('/engine', 4000);
  const toast = useToast(); const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const cur = data.current, paused = data.paused;
  const who = (data.agents ?? []).find((a: any) => a.id === (cur?.agent ?? data.agent))?.short ?? 'Claude';
  const act = async (fn: () => Promise<any>, ok: string) => { setBusy(true); try { await fn(); toast(ok); refreshAll(); } catch (e) { toast((e as Error).message, 'err'); } setBusy(false); reload(); };
  const state = paused ? (paused.frozen ? `Paused · render of ${paused.reel} frozen` : cur ? `Pausing after this ${who} run` : 'Paused')
    : cur ? (cur.kind === 'claude' ? `Running · ${who} is working` : `Running · rendering ${cur.reel}`) : data.enabled ? 'Idle · waiting for the next run' : 'Automation off';
  const cls = paused ? 'warn' : cur ? 'ok' : data.enabled ? 'info' : 'bad';
  const start = () => paused ? act(() => api('/engine/resume', { body: {} }), 'Resumed') : act(() => api('/engine/run', { body: {} }), `${who} started`);
  const pause = async () => {
    if (cur?.kind === 'claude' && !(await confirm({ title: 'Pause the factory?', text: `${who} finishes the step it is on (it cannot be frozen mid-conversation). After that nothing new starts until you press Start.`, ok: 'Pause' }))) return;
    act(() => api('/engine/pause', { body: {} }), cur?.kind === 'render' ? 'Render frozen. Press Start to continue.' : 'Factory paused');
  };
  const stop = async () => { if (await confirm({ title: 'Stop the current run?', text: cur?.kind === 'render' ? 'The render stops and has to start again from the beginning later. Use Pause to keep its progress.' : `${who} stops now. Finished work is kept.`, ok: 'Stop', danger: true })) act(() => api('/engine/stop', { body: {} }), 'Stopped'); };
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
  if (!data || !settings) return <div className="row" style={{ padding: 40 }}><Spinner /> <span className="muted">Checking the AI engine…</span></div>;
  const c = data.claude ?? {}, cur = data.current;
  const agentId: string = data.agent ?? 'claude';
  const agent = (data.agents ?? []).find((a: any) => a.id === agentId) ?? { id: 'claude', short: 'Claude', label: 'Claude Code' };
  const keyMode = agentId === 'claude' ? data.auth === 'api-key' : agent.settings?.auth === 'api-key';
  const ready = agentId === 'claude' ? c.installed && (keyMode ? data.hasApiKey : c.loggedIn !== false && !c.usesApiKey) : !!agent.status?.ready;
  const setAuth = async (mode: string) => { try { await api('/settings', { method: 'PUT', body: { engine: { auth: mode } } }); toast(mode === 'api-key' ? 'Claude now runs on your API key' : 'Claude now runs on your Claude plan'); reload(); } catch (e) { toast((e as Error).message, 'err'); } };
  const shown = view ?? cur?.id ?? data.history?.[0]?.id ?? null;
  const shownRun = cur?.id === shown ? cur : data.history?.find((h: any) => h.id === shown);
  const act = async (fn: () => Promise<any>, ok: string) => { setBusy(true); try { await fn(); toast(ok); setView(null); await reload(); } catch (e) { toast((e as Error).message, 'err'); } setBusy(false); };
  const runNow = () => act(() => api('/engine/run', { body: {} }), `${agent.short} started`);
  const stop = async () => { if (await confirm({ title: 'Stop this run?', text: `${agent.short} (or the render) stops now. Finished work is kept; the rest runs next time.`, ok: 'Stop', danger: true })) act(() => api('/engine/stop', { body: {} }), 'Stopped'); };
  const render = (reel: string) => act(() => api('/engine/render', { body: { reel } }), `Rendering ${reel}`);
  const setRunner = async (runner: string) => {
    try { await api('/settings', { method: 'PUT', body: { automation: { runner } } }); toast(runner === 'dashboard' ? 'The dashboard now runs the schedule' : 'The Claude app runs the schedule'); rs(); reload(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <>
      <Head title="AI engine" sub={`${agent.label} works for you in the background, signed in with your own account or an API key. One AI at a time.`}
        right={<ControlBar />} />
      <EngineStatusLine data={data} agent={agent} ready={!!ready} keyMode={!!keyMode} />
      <AgentPicker data={data} reload={reload} busy={!!cur} />
      <div className="grid g3">
        {agentId !== 'claude' ? <AgentCard key={agent.id} a={agent} data={data} reload={reload} busy={!!cur} /> :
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
            {c.loggedIn && c.who && <div className="row between"><span className="muted">Account</span><span className="mono" style={{ overflowWrap: 'anywhere', textAlign: 'right' }}>{c.who}{c.org ? <span className="dim"> · {c.org}</span> : null}</span></div>}
            {c.plan && <div className="row between"><span className="muted">Plan</span><b style={{ textTransform: 'capitalize' }}>{c.plan}</b></div>}
            {c.authMethod && <div className="row between"><span className="muted">Method</span><span className="mono">{c.authMethod}</span></div>}
            {c.usesApiKey && <div className="note warn">Claude Code is using an API key. Log out and log in with your Claude account, so it runs on your plan.</div>}
            {(c.loggedIn === false || c.usesApiKey || data.login?.status !== 'idle') && <LoginBox login={data.login ?? { status: 'idle' }} reload={reload} />}
            <div className="row">
              <button className="btn sm ghost" onClick={() => api('/engine?refresh').then(reload).catch((e) => toast((e as Error).message, 'err'))}><I.refresh /> Check again</button>
              {c.loggedIn && <button className="btn sm ghost" disabled={!!cur} onClick={async () => { if (await confirm({ title: 'Log out of Claude?', text: 'The factory stops working until you log in again.', ok: 'Log out', danger: true })) act(() => api('/engine/logout', { body: {} }), 'Logged out'); }}>Log out</button>}
            </div>
          </div>}
        </div>}

        <div className="card">
          <h3><I.clock /> Schedule</h3>
          <div className="stack" style={{ gap: 12 }}>
            <div className="seg">
              <button className={data.runner !== 'dashboard' ? 'on' : ''} disabled={agentId !== 'claude'} title={agentId !== 'claude' ? 'The Claude desktop app can only run Claude' : ''} onClick={() => setRunner('claude-app')}>Claude desktop app</button>
              <button className={data.runner === 'dashboard' ? 'on' : ''} disabled={!ready && data.runner !== 'dashboard'} title={ready ? '' : `Sign in to ${agent.short} first`} onClick={() => setRunner('dashboard')}>This dashboard</button>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>
              {data.runner === 'dashboard'
                ? <>The dashboard starts {agent.short} at <b>{settings.automation?.runTime}</b> and 12 hours later. It must stay running (on a server it runs all the time).</>
                : <>The scheduled task in the Claude desktop app runs the factory. Choose <b>This dashboard</b> on a server or a client's computer.</>}
            </p>
            {agentId !== 'claude' && data.runner !== 'dashboard' && <div className="note warn" style={{ fontSize: 12.5 }}>{agent.short} is chosen, but the Claude app still runs the schedule. Choose <b>This dashboard</b> so {agent.short} makes the reels.</div>}
            <div className="row between"><span className="muted">Automation</span>{data.enabled ? <span className="chip ok">On</span> : <span className="chip warn">Paused</span>}</div>
            {data.nextRun && <div className="row between"><span className="muted">Next run</span><b>{fmtDate(data.nextRun)}</b></div>}
            {data.runner === 'dashboard' && <div className="note" style={{ fontSize: 12.5 }}>The Claude app's scheduled task now skips its runs by itself, so the factory never runs twice.</div>}
            {!ready && <p className="dim" style={{ margin: 0, fontSize: 12.5 }}>"This dashboard" unlocks after you sign in to {agent.short}.</p>}
          </div>
        </div>

        <div className="card">
          <h3><I.film /> Render queue <small>{data.renderQueue.length}</small></h3>
          <p className="muted" style={{ marginTop: 0, fontSize: 13.5 }}>When {agent.short} approves a reel's stills, the dashboard renders the final video by itself. This takes 1–3 hours.</p>
          {data.renderQueue.length ? <div className="stack">{data.renderQueue.map((r: string) => (
            <div key={r} className="row between"><span className="mono" style={{ fontSize: 12.5 }}>{r}</span><button className="btn sm" disabled={!!cur || busy} onClick={() => render(r)}><I.play /> Render now</button></div>
          ))}</div> : <p className="dim" style={{ margin: 0 }}>Nothing waiting.</p>}
          {data.factoryBusy && !cur && <div className="note warn" style={{ marginTop: 12 }}>A factory run started outside the dashboard is still going.</div>}
        </div>

        <div className="card span2">
          <h3>{cur ? <><span className="pulse" /> Live: {cur.kind === 'claude' ? `${runName(cur, data)} is working` : `rendering ${cur.reel}`}</> : <><I.eye /> Activity</>}
            <small>{shownRun ? `${shownRun.kind === 'claude' ? runName(shownRun, data) : 'Render'} · ${fmtDate(shownRun.startedAt)} · ${dur(shownRun.startedAt, shownRun.endedAt)}` : ''}</small></h3>
          {cur?.kind === 'render' && <div style={{ marginBottom: 12 }}><RenderProgress p={cur.progress} title={`Rendering ${cur.reel}`} paused={!!data.paused?.frozen} /></div>}
          {shown ? <Feed key={shown} id={shown} live={cur?.id === shown} /> : <EmptyEngine ready={ready} name={agent.short} />}
          {shownRun?.summary && !cur && <div className="note" style={{ marginTop: 12 }}>{shownRun.summary}</div>}
          {shownRun?.error && !cur && <div className="note warn" style={{ marginTop: 12 }}>{shownRun.error}</div>}
        </div>

        <div className="card">
          <h3><I.refresh /> Runs</h3>
          {data.history?.length ? <div className="stack" style={{ gap: 6 }}>{data.history.map((h: any) => (
            <button key={h.id} className={`run-row ${h.id === shown ? 'on' : ''}`} onClick={() => setView(h.id)}>
              <span><b>{h.kind === 'claude' ? runName(h, data) : `Render ${h.reel ?? ''}`}</b><br /><span className="dim" style={{ fontSize: 12 }}>{fmtDate(h.startedAt)} · {h.trigger === 'schedule' ? 'scheduled' : h.trigger === 'worker' ? 'automatic' : 'Run now'} · {dur(h.startedAt, h.endedAt)}</span></span>
              <Status s={h.status} />
            </button>
          ))}</div> : <p className="dim" style={{ margin: 0 }}>No runs yet.</p>}
        </div>
      </div>
    </>
  );
}

/** The AI that made a run (older runs have no `agent`: they were Claude). */
const runName = (r: any, data: any) => (data.agents ?? []).find((a: any) => a.id === (r.agent ?? 'claude'))?.short ?? 'Claude';

/** One line that says it all: working, ready (and when the next run is), paused, or what is missing. */
function EngineStatusLine({ data, agent, ready, keyMode }: { data: any; agent: any; ready: boolean; keyMode: boolean }) {
  const c = data.claude ?? {}, cur = data.current, isClaude = (data.agent ?? 'claude') === 'claude';
  const name = agent.short ?? 'Claude';
  const why = isClaude
    ? !c.installed ? 'Claude Code is not installed on this computer.'
      : keyMode && !data.hasApiKey ? '"Claude API key" is chosen, but no ANTHROPIC_API_KEY is saved.'
      : c.usesApiKey ? 'Claude Code is signed in with an API key instead of your Claude account.'
      : c.loggedIn === false ? 'Claude Code is not signed in. Sign in below.' : 'Its sign-in could not be checked yet.'
    : agent.status?.installed === false ? `${agent.label ?? name} is not installed on this computer.`
      : agent.status?.loggedIn === false ? `${name} is not signed in. Sign in below.`
      : agent.status?.account?.ok === false ? `${name} is signed in, but ${agent.status.account.message ?? 'Google does not let this account use it.'} See its card below.` : `${name} is not ready yet.`;
  const schedule = data.runner === 'dashboard' && data.enabled
    ? data.nextRun ? `Next scheduled run: ${fmtDate(data.nextRun)}.` : 'The schedule is on.'
    : data.runner === 'dashboard' ? 'Automation is off: it runs only when you press Run now.' : 'The Claude app runs the schedule.';
  const [cls, text] = cur ? ['', <><b>Working now:</b> {cur.kind === 'render' ? `rendering ${cur.reel}` : `${name} is making reels`}{data.paused ? ' (paused)' : ''}.</>]
    : data.paused ? ['warn', <><b>Paused.</b> Nothing new starts until you press Start.</>]
    : !ready ? ['warn', <><b>Not ready:</b> {why} Scheduled runs can't start.</>]
    : ['', <><b>Ready:</b> {name} is signed in{keyMode ? ' with your API key' : ''}. {schedule}{data.retryAt ? ` After a usage limit it tries again at ${fmtDate(data.retryAt)}.` : ''}</>];
  return <div className={`note ${cls}`} role="status" style={{ marginBottom: 16 }}>{text}</div>;
}
function EmptyEngine({ ready, name }: { ready: boolean; name: string }) {
  return <div className="muted" style={{ padding: '18px 4px', lineHeight: 1.6 }}>{ready
    ? <>Press <b>Start</b> and watch {name} work here: it checks what's due, writes scripts, reviews stills and queues renders, then writes a report for you.</>
    : <>Sign in to {name} first (left card). Then press <b>Start</b>.</>}</div>;
}

/** Which AI makes the reels: one tile per agent with its state; one is used at a time. */
function AgentPicker({ data, reload, busy }: { data: any; reload: () => void; busy: boolean }) {
  const toast = useToast();
  const [saving, setSaving] = useState('');
  const pick = async (id: string) => {
    setSaving(id);
    try { await api('/settings', { method: 'PUT', body: { engine: { agent: id } } }); toast(`${(data.agents ?? []).find((a: any) => a.id === id)?.short ?? id} now makes the reels`); reload(); }
    catch (e) { toast((e as Error).message, 'err'); }
    setSaving('');
  };
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <h3><I.bolt /> Which AI makes the reels <small>one at a time</small></h3>
      <div className="agent-tiles">
        {(data.agents ?? []).map((a: any) => {
          const on = a.id === data.agent, st = a.status ?? {};
          const chip = !st.checked ? <span className="chip">Checking…</span> : !st.installed ? <span className="chip">Not installed</span>
            : st.ready ? <span className="chip ok">Ready</span> : <span className="chip warn">Not signed in</span>;
          return (
            <button key={a.id} className={`agent-tile ${on ? 'on' : ''}`} disabled={busy || !!saving || on} onClick={() => pick(a.id)} title={on ? 'In use' : busy ? 'Wait until the current run ends' : `Use ${a.short}`}>
              <span className="row between" style={{ width: '100%' }}><b>{a.label}</b>{saving === a.id ? <Spinner /> : on ? <span className="chip acc">In use</span> : null}</span>
              <span className="dim" style={{ fontSize: 12 }}>{a.vendor}</span>
              <span>{chip}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Sign-in, API key and model for an AI other than Claude Code. */
function AgentCard({ a, data, reload, busy }: { a: any; data: any; reload: () => void; busy: boolean }) {
  const toast = useToast(); const confirm = useConfirm();
  const [working, setWorking] = useState(false);
  const [model, setModel] = useState<string | null>(null);
  const st = a.status ?? {}, cfg = a.settings ?? {}, keyMode = cfg.auth === 'api-key';
  const login = data.agentLogin?.agent === a.id ? data.agentLogin : { status: 'idle' };
  const install = data.install?.agent === a.id ? data.install : null;
  const call = async (path: string, body: any, ok?: string) => {
    setWorking(true);
    try { const r = await api<any>(path, { body }); if (ok) toast(ok); await reload(); return r; } catch (e) { toast((e as Error).message, 'err'); } finally { setWorking(false); }
  };
  const save = async (patch: any, ok: string) => {
    try { await api('/settings', { method: 'PUT', body: { engine: { agents: { [a.id]: patch } } } }); toast(ok); reload(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  const signIn = async () => { const r = await call('/engine/agent-login', { agent: a.id }); if (r?.url) window.open(r.url, '_blank', 'noopener'); };
  const [project, setProject] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  // install + sign-in again; for Gemini also asks it one tiny question to see whether Google lets this account use it
  const checkAgain = async () => {
    setChecking(true);
    try { const r = await api<any>('/engine/agent-check', { body: { agent: a.id } }); await reload();
      if (r?.account?.ok === false) toast(`${a.short}: ${r.account.message}`, 'err'); else if (r?.account?.ok) toast(`${a.short} works with this account`); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setChecking(false); }
  };
  return (
    <div className="card">
      <h3><I.shield /> {a.label}</h3>
      <div className="seg" style={{ marginBottom: 12 }}>
        <button className={!keyMode ? 'on' : ''} onClick={() => save({ auth: 'account' }, `${a.short} now runs on your account`)}>My account</button>
        <button className={keyMode ? 'on' : ''} disabled={!a.hasKey && !keyMode} title={a.hasKey ? '' : `Add ${a.keyEnv[0]} on the API keys page first`} onClick={() => save({ auth: 'api-key' }, `${a.short} now runs on your API key`)}>API key</button>
      </div>
      {keyMode ? <div className="note" style={{ marginBottom: 12, fontSize: 12.5 }}>{a.short} runs on your <b>API key</b> ({a.usedKey ?? a.keyEnv[0]}, pay per use). The account login is not used.</div>
        : !a.hasKey && <p className="dim" style={{ margin: '0 0 10px', fontSize: 12.5 }}>To run on an API key instead: {a.keyHelp}</p>}
      {!st.installed ? <div className="stack">
        <div className="row"><span className="chip bad">Not installed</span></div>
        <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>Install {a.label} on this computer{a.installCmd ? ' (Google\'s own installer, in PowerShell)' : ' (needs Node.js)'}:</p>
        <CopyLine text={a.installCmd ?? `npm install -g ${a.npm}`} />
        <button className="btn primary sm" disabled={working || install?.status === 'running'} onClick={() => call('/engine/install', { agent: a.id }, 'Installing…')}>{install?.status === 'running' ? <><Spinner /> Installing…</> : 'Install now'}</button>
        {install?.status === 'failed' && <div className="note warn" style={{ fontSize: 12.5 }}>{install.message}</div>}
      </div> : <div className="stack">
        <div className="row between"><span className="muted">Installed</span><span className="mono">{st.version ? `v${st.version}` : 'yes'}</span></div>
        {!keyMode && <div className="row between"><span className="muted">Sign-in</span>{st.loggedIn ? <span className="chip ok">Signed in</span> : st.loggedIn === false ? <span className="chip bad">Not signed in</span> : <span className="chip warn">Unknown</span>}</div>}
        {st.who && st.loggedIn && !keyMode && <div className="row between"><span className="muted">Account</span><span className="mono" style={{ overflowWrap: 'anywhere', textAlign: 'right' }}>{st.who}</span></div>}
        {st.plan && st.loggedIn && !keyMode && <div className="row between"><span className="muted">Plan</span><b style={{ textTransform: 'capitalize' }}>{st.plan}</b></div>}
        {st.method && !keyMode && <div className="row between"><span className="muted">Method</span><span className="mono">{st.method}</span></div>}
        {!keyMode && !st.loggedIn && <AgentLoginBox a={a} login={login} working={working} signIn={signIn} cancel={() => call('/engine/login/cancel', {})} />}
        {a.id === 'gemini' && !keyMode && st.loggedIn && <GeminiAccount account={st.account} checking={checking} />}
        {a.id === 'gemini' && !keyMode && <label className="stack" style={{ gap: 4 }}><span className="muted" style={{ fontSize: 12.5 }}>Google Cloud project <span className="dim">(only for a work or school Google account; leave empty for a personal Gmail)</span></span>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="input mono" value={project ?? cfg.project ?? ''} placeholder="e.g. my-project-123" onChange={(e) => setProject(e.target.value.trim())} spellCheck={false} autoCapitalize="off" style={{ minWidth: 0 }} aria-label="Google Cloud project ID" />
            <button className="btn sm" disabled={project === null || project === (cfg.project ?? '')} onClick={async () => { await save({ project: project ?? '' }, project ? 'Project saved. Checking the account…' : 'Project removed'); setProject(null); if (st.loggedIn) checkAgain(); }}>Save</button>
          </div>
        </label>}
        {a.id === 'codex' && <div className="stack" style={{ gap: 4 }}><span className="muted" style={{ fontSize: 12.5 }}>Access</span>
          <div className="seg">
            <button className={cfg.access !== 'full' ? 'on' : ''} onClick={() => save({ access: 'sandbox' }, 'Codex runs in its sandbox')}>Sandbox (safer)</button>
            <button className={cfg.access === 'full' ? 'on' : ''} onClick={async () => { if (await confirm({ title: 'Give Codex full access?', text: 'Codex then runs without its sandbox and can change any file this Windows user can. Use it only if the sandbox fails on this computer.', ok: 'Full access', danger: true })) save({ access: 'full' }, 'Codex runs with full access'); }}>Full access</button>
          </div></div>}
        <label className="stack" style={{ gap: 4 }}><span className="muted" style={{ fontSize: 12.5 }}>Model <span className="dim">({a.modelHelp})</span></span>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="input mono" value={model ?? cfg.model ?? ''} placeholder="default" onChange={(e) => setModel(e.target.value)} spellCheck={false} style={{ minWidth: 0 }} />
            <button className="btn sm" disabled={model === null || model === (cfg.model ?? '')} onClick={() => { save({ model: (model ?? '').trim() }, 'Model saved'); setModel(null); }}>Save</button>
          </div>
        </label>
        <div className="row">
          <button className="btn sm ghost" disabled={checking} onClick={checkAgain}>{checking ? <Spinner /> : <I.refresh />} {checking ? 'Checking…' : 'Check again'}</button>
          {st.loggedIn && !keyMode && <button className="btn sm ghost" disabled={busy || working} onClick={async () => { if (await confirm({ title: `Sign out of ${a.short}?`, text: 'The factory stops working until you sign in again.', ok: 'Sign out', danger: true })) call('/engine/agent-logout', { agent: a.id }, 'Signed out'); }}>Sign out</button>}
        </div>
      </div>}
      <p className="dim" style={{ margin: '12px 0 0', fontSize: 12 }}>{a.note}</p>
    </div>
  );
}

/** Gemini after a Google sign-in: may this account use Gemini CLI? (A work or school account needs a Cloud project.) */
function GeminiAccount({ account, checking }: { account: any; checking: boolean }) {
  const ac = account ?? { ok: null };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row between"><span className="muted">Account check</span>
        {checking ? <span className="chip"><Spinner /> Checking…</span>
          : ac.ok === true && ac.problem !== 'limit' ? <span className="chip ok">Gemini works</span>
          : ac.ok === true ? <span className="chip warn">Limit used up</span>
          : ac.ok === false ? <span className="chip bad">Not allowed</span> : <span className="chip warn">Not checked yet</span>}</div>
      {ac.ok === false && <div className="note warn" role="alert" style={{ fontSize: 13 }}>
        <b>{ac.message}</b>{ac.fix && <div style={{ marginTop: 6 }}>{ac.fix}</div>}
        {ac.link && <div style={{ marginTop: 6 }}><a href={ac.link} target="_blank" rel="noopener noreferrer">How to fix this</a></div>}</div>}
      {ac.ok === true && ac.problem === 'limit' && <div className="note" style={{ fontSize: 13 }}>{ac.message}</div>}
      {ac.ok === null && ac.message && <p className="dim" style={{ margin: 0, fontSize: 12.5 }}>{ac.message}</p>}
      {ac.ok === null && !ac.message && !checking && <p className="dim" style={{ margin: 0, fontSize: 12.5 }}>Press <b>Check again</b>: Gemini answers one tiny question to show this Google account can use it.</p>}
    </div>
  );
}

/** Account sign-in for Codex / Gemini / OpenCode / Copilot: a link + one-time code, or a sign-in window on this computer. */
function AgentLoginBox({ a, login, working, signIn, cancel }: { a: any; login: any; working: boolean; signIn: () => void; cancel: () => void }) {
  const toast = useToast();
  if (login.status === 'idle' || login.status === 'failed' || login.status === 'done') return (
    <div className="stack" style={{ gap: 10 }}>
      <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>Sign in once with <b>your own</b> {a.accountName}. It stays signed in.
        {a.accountLogin === 'window' && <> A sign-in window opens on <b>this computer</b>: finish there, then press <b>Check again</b>.</>}</p>
      {login.status === 'failed' && <div className="note warn" style={{ fontSize: 12.5 }}>{login.message}</div>}
      {login.status === 'done' && login.message && <div className="note" style={{ fontSize: 12.5 }}>{login.message}</div>}
      <button className="btn primary" disabled={working} onClick={signIn}><I.key /> Sign in to {a.short}</button>
    </div>
  );
  return (
    <div className="login-box stack" style={{ gap: 10 }}>
      {login.mode === 'window' ? <div className="login-step"><b>1</b><span>{login.message ?? 'A sign-in window is open on this computer. Follow it, then close it.'} <Spinner /></span></div> : <>
        <div className="login-step"><b>1</b><span>Open the sign-in page and sign in with your {a.accountName}. {login.url ? '' : <Spinner />}</span></div>
        {login.url && <a className="btn sm" href={login.url} target="_blank" rel="noopener noreferrer"><I.eye /> Open sign-in page</a>}
        {login.code && <><div className="login-step"><b>2</b><span>Type this one-time code on that page:</span></div>
          <div className="copy-line"><span className="mono" style={{ fontSize: 20, letterSpacing: 2 }}>{login.code}</span><button className="btn sm ghost" onClick={() => copy(login.code, toast, 'Copied')}><I.copy /></button></div></>}
        <div className="row"><Spinner /> <span className="dim" style={{ fontSize: 12.5 }}>Waiting for you to finish signing in…</span></div>
      </>}
      <button className="btn sm ghost" disabled={working} onClick={cancel}>Cancel</button>
    </div>
  );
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
