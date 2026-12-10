// The dashboard's own engine: runs Claude Code in the background with the OWNER'S OWN Claude login (no API key), runs
// the long final renders itself, and has a built-in scheduler, so no Claude desktop app, cron or terminal is needed.
//
//   Claude run  : `claude -p` (prompt = factory/prompts/factory-run.md, sent on stdin), stream-json events → live feed
//   Render run  : `node factory/run.mjs continue <reel>` for reels Claude approved (status "render-queued")
//   Scheduler   : settings.automation.runner === "dashboard" → a Claude run at runTime and 12 h later
//
// Files: factory/runs/engine/<id>.json (run info), <id>.log (feed, one JSON event per line), scheduler.json.
import path from 'node:path';
import fs from 'node:fs';
import { logUsage } from '../../scripts/usage_log.mjs';

const ROOT = path.resolve(import.meta.dir, '..', '..');
const F = (...p: string[]) => path.join(ROOT, 'factory', ...p);
const DIR = F('runs', 'engine');
fs.mkdirSync(DIR, { recursive: true });
const readJson = <T = any>(p: string, fb: T): T => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fb; } };
const writeJson = (p: string, d: unknown) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(d, null, 2)); };
const nowIso = () => new Date().toISOString();
const settings = () => readJson<any>(F('settings.json'), {});

// ------------------------------------------------------------------ Claude Code CLI
/** Find the Claude Code binary. On Windows npm installs a .cmd shim; use the real claude.exe behind it. */
function claudeBin(): string | null {
  const custom = process.env.CLAUDE_BIN || settings().engine?.claudeBin;
  if (custom && fs.existsSync(custom)) return custom;
  const w = Bun.which('claude');
  if (!w) return null;
  if (/\.cmd$/i.test(w)) {
    const exe = path.join(path.dirname(w), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
    if (fs.existsSync(exe)) return exe;
  }
  return w;
}

let statusCache: { at: number; data: any } | null = null;
let statusPending: Promise<any> | null = null;
/** Ask claude.exe for its version + login in a worker thread: starting it blocks a thread for 1–3 s on Windows. */
function askClaude(bin: string): Promise<{ version: string; auth: string }> {
  return new Promise((resolve) => {
    const w = new Worker(new URL('./claude-check.ts', import.meta.url).href);
    const done = (r: { version: string; auth: string }) => { clearTimeout(t); w.terminate(); resolve(r); };
    const t = setTimeout(() => done({ version: '', auth: '' }), 20_000);
    w.onmessage = (e) => done(e.data);
    w.onerror = () => done({ version: '', auth: '' });
    w.postMessage({ bin, cwd: ROOT });
  });
}
/** Is Claude Code installed and logged in? Personal details (email, org) are never sent to the browser. */
export async function claudeStatus(force = false): Promise<any> {
  if (!force && statusCache && Date.now() - statusCache.at < 60_000) return statusCache.data;
  if (statusPending) return statusPending; // one check at a time, shared by every caller
  statusPending = checkClaude().finally(() => { statusPending = null; });
  return statusPending;
}
async function checkClaude() {
  const bin = claudeBin();
  let data: any = { installed: !!bin };
  if (bin) {
    const { version: v, auth: a } = await askClaude(bin);
    data.version = v.trim().split(/\s/)[0] || null;
    try {
      const s = JSON.parse(a);
      data = { ...data, loggedIn: !!s.loggedIn, authMethod: s.authMethod ?? null, plan: s.subscriptionType ?? s.subscription ?? null, loginExpiresAt: s.loginExpiresAt ?? null };
    } catch { data.loggedIn = null; data.error = 'Could not read the login status.'; }
    // the product runs on a Claude subscription login, never on an Anthropic API key
    data.usesApiKey = data.authMethod ? /api.?key|console/i.test(String(data.authMethod)) : false;
  }
  statusCache = { at: Date.now(), data };
  // an old "Couldn't log in" from an earlier attempt means nothing once Claude Code is logged in (e.g. via a terminal)
  if (data.loggedIn && login.status === 'failed' && !loginProc) login = { status: 'idle' };
  return data;
}

// ------------------------------------------------------------------ login from the dashboard
// `claude auth login --claudeai` prints a claude.ai sign-in link, tries to open a browser, then waits for a code on stdin
// ("Paste code here if prompted"). The dashboard shows the link and a box for the code, so no terminal is needed.
type Login = { status: 'idle' | 'waiting' | 'checking' | 'done' | 'failed'; url?: string; message?: string; startedAt?: string };
let login: Login = { status: 'idle' };
let loginProc: ReturnType<typeof Bun.spawn> | null = null;
let loginTimer: ReturnType<typeof setTimeout> | null = null;

export function loginState() { return login; }

export async function startLogin() {
  const bin = claudeBin();
  if (!bin) throw new Error('Claude Code is not installed on this computer.');
  if (loginProc) cancelLogin();
  login = { status: 'waiting', startedAt: nowIso() };
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  const proc = Bun.spawn([bin, 'auth', 'login', '--claudeai'], { cwd: ROOT, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env });
  loginProc = proc;
  let out = '';
  const read = async (s: ReadableStream) => {
    const dec = new TextDecoder();
    for await (const ch of s as any) {
      out += dec.decode(ch, { stream: true });
      const u = out.match(/https:\/\/claude\.ai\/oauth\/authorize\S+/)?.[0];
      if (u && !login.url && loginProc === proc) login = { ...login, url: u };
    }
  };
  read(proc.stdout as ReadableStream); read(proc.stderr as ReadableStream);
  loginTimer = setTimeout(() => { if (loginProc === proc) { cancelLogin(); login = { status: 'failed', message: 'The sign-in took too long (10 min). Try again.' }; } }, 10 * 60_000);
  proc.exited.then(async (code) => {
    if (loginProc !== proc) return; // cancelled / replaced
    loginProc = null; if (loginTimer) clearTimeout(loginTimer);
    statusCache = null;
    const st = await claudeStatus(true);
    const last = out.replace(/https:\/\/\S+/g, '').trim().split('\n').map((l) => l.trim()).filter(Boolean).pop() ?? '';
    login = st.loggedIn ? { status: 'done', message: 'Logged in.' } : { status: 'failed', message: (code === 0 ? 'Sign-in did not finish.' : last || `Login exited with code ${code}`).slice(0, 300) };
  });
  for (let i = 0; i < 40 && !login.url && loginProc === proc; i++) await Bun.sleep(250); // the link appears within a second or two
  return login;
}

export function submitLoginCode(code: string) {
  const c = String(code ?? '').trim();
  if (!loginProc) throw new Error('No sign-in is in progress. Press "Log in with Claude" first.');
  if (!/^[A-Za-z0-9_\-#.~]{6,400}$/.test(c)) throw new Error('That does not look like the code from the Claude page. Copy it again.');
  (loginProc.stdin as any).write(c + '\n'); (loginProc.stdin as any).flush?.();
  login = { ...login, status: 'checking' };
  return login;
}

export function cancelLogin() {
  const p = loginProc; loginProc = null;
  if (loginTimer) clearTimeout(loginTimer);
  if (p) { try { process.platform === 'win32' ? Bun.spawnSync(['taskkill', '/PID', String(p.pid), '/T', '/F']) : p.kill(); } catch {} }
  login = { status: 'idle' };
  return login;
}

export async function logout() {
  if (current?.run.kind === 'claude') throw new Error('Claude is working right now. Stop the run first.');
  const bin = claudeBin();
  if (!bin) throw new Error('Claude Code is not installed.');
  Bun.spawnSync([bin, 'auth', 'logout'], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  statusCache = null; login = { status: 'idle' };
  return claudeStatus(true);
}

// ------------------------------------------------------------------ runs
type Progress = { stage: string; frames?: number; total?: number; fps?: number; etaSec?: number; at: string };
type Run = { progress?: Progress; id: string; kind: 'claude' | 'render'; reel?: string; trigger: string; status: string; startedAt: string; endedAt?: string; pid?: number; summary?: string; error?: string; turns?: number; durationMs?: number; tools?: number };
let current: { run: Run; proc: ReturnType<typeof Bun.spawn> } | null = null;
const feeds = new Map<string, { n: number; events: any[] }>(); // live feed (also on disk); n = number of the newest event

const runFile = (id: string) => path.join(DIR, `${id}.json`);
const logFile = (id: string) => path.join(DIR, `${id}.log`);
function save(run: Run) { writeJson(runFile(run.id), run); }
function push(run: Run, ev: { kind: string; text: string }) {
  const f = feeds.get(run.id) ?? { n: 0, events: [] };
  const e = { n: ++f.n, t: nowIso(), ...ev, text: redact(ev.text).slice(0, 2000) };
  f.events.push(e); if (f.events.length > 600) f.events.splice(0, f.events.length - 600);
  feeds.set(run.id, f);
  fs.appendFileSync(logFile(run.id), JSON.stringify(e) + '\n');
}
/** Never show keys or tokens in the feed, even if a tool printed one. */
const redact = (s: string) => String(s ?? '')
  .replace(/(sk[-_][A-Za-z0-9_-]{8})[A-Za-z0-9_-]+/g, '$1…')
  .replace(/((?:KEY|TOKEN|SECRET|PASSWORD)[A-Z_]*\s*[=:]\s*)\S+/gi, '$1••••');

/** Change a reel's status the way run.mjs does (meta.json + history). */
function setReelStatus(reel: string, from: string[], status: string, note: string, extra: Record<string, unknown> = {}) {
  const p = F('reels', reel, 'meta.json'); const m = readJson<any>(p, null);
  if (!m || !from.includes(m.status)) return;
  Object.assign(m, { status, ...extra });
  m.statusHistory = [...(m.statusHistory ?? []), { at: nowIso(), status, note }];
  writeJson(p, m);
}
/** After a render was killed: drop run.mjs's lock and live progress, which it could not clean up itself. */
function clearFactoryLeftovers(reel?: string) {
  const l = readJson<any>(F('runs', 'lock'), null);
  if (l?.pid && !alive(l.pid)) try { fs.unlinkSync(F('runs', 'lock')); } catch {}
  const cur = readJson<any>(F('runs', 'current.json'), null);
  if (cur && (!reel || cur.reel === reel)) try { fs.unlinkSync(F('runs', 'current.json')); } catch {}
}
const renderFails = new Map<string, number[]>(); // reel -> failure times, so a broken reel is not retried every 30 s
const alive = (pid?: number) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch { return false; } };
/** A render started by run.mjs from a terminal (or the Claude app) holds factory/runs/lock. */
const factoryBusy = () => { const l = readJson<any>(F('runs', 'lock'), null); return !!(l?.pid && alive(l.pid)); };

// runs left "running" by a dashboard that was closed
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.json') && !['scheduler.json', 'heartbeat.json'].includes(f))) {
  const r = readJson<Run>(path.join(DIR, f), null as any);
  if (r?.status === 'running' && !alive(r.pid)) { r.status = 'interrupted'; r.endedAt = r.endedAt ?? nowIso(); r.error = 'The dashboard was closed while this ran.'; save(r); }
}

function newRun(kind: Run['kind'], trigger: string, reel?: string): Run {
  const d = new Date(), pad = (n: number) => String(n).padStart(2, '0');
  const id = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${kind}`;
  return { id, kind, reel, trigger, status: 'running', startedAt: nowIso() };
}

function describeTool(name: string, input: any): string {
  if (!input) return name;
  if (name === 'Bash') return `$ ${String(input.command ?? '').split('\n')[0].slice(0, 220)}`;
  if (['Read', 'Write', 'Edit'].includes(name)) return `${name} ${path.relative(ROOT, String(input.file_path ?? '')) || input.file_path}`;
  if (name === 'Glob' || name === 'Grep') return `${name} ${input.pattern ?? ''}`;
  if (name === 'Skill') return `Skill ${input.skill ?? ''}`;
  return name;
}

/** Which tools Claude may use without asking (nobody is there to answer). Owners can change this in settings.engine. */
function toolRules() {
  const e = settings().engine ?? {};
  const allowed: string[] = e.allowedTools ?? [
    'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill',
    'Bash(node:*)', 'Bash(bun:*)', 'Bash(ffmpeg:*)', 'Bash(ffprobe:*)', 'Bash(npm run:*)',
    'Bash(ls:*)', 'Bash(cat:*)', 'Bash(head:*)', 'Bash(tail:*)', 'Bash(wc:*)', 'Bash(grep:*)', 'Bash(date:*)',
    'Bash(mkdir:*)', 'Bash(cp:*)', 'Bash(mv:*)',
  ];
  const denied: string[] = e.deniedTools ?? [
    'Read(./.env.local)', 'Edit(./.env.local)', 'Write(./.env.local)', 'Bash(cat .env.local)', 'Bash(cat ./.env.local)',
    'Bash(rm:*)', 'Bash(curl:*)', 'Bash(git push:*)', 'WebFetch', 'WebSearch',
  ];
  return { allowed, denied };
}

/** A value from .env.local (keys stay on the server; never sent to the browser). */
function envValue(name: string): string | undefined {
  try {
    const line = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/).find((l) => l.trim().startsWith(`${name}=`));
    const v = line?.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
    return v && !/paste|your_key|xxxx/i.test(v) ? v : undefined;
  } catch { return undefined; }
}

// ------------------------------------------------------------------ reports + safety nets
/** Add a short section to today's run report (Automation → Run reports), in plain English. */
export function report(text: string) {
  const d = new Date(), pad = (n: number) => String(n).padStart(2, '0');
  const day = d.toLocaleDateString('en-CA'), p = F('runs', 'reports', `${day}.md`);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const head = fs.existsSync(p) ? '' : `# Reel factory report: ${day}\n`;
  fs.appendFileSync(p, `${head}\n## ${pad(d.getHours())}:${pad(d.getMinutes())} (dashboard)\n\n${text}\n`);
}
const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
/** Claude's plan limit (Pro has a 5-hour and a weekly limit), overload or rate limit. */
const LIMIT_RE = /usage limit|limit reached|limit will reset|rate.?limit|5-hour limit|weekly limit|overloaded|\b429\b|quota/i;
/** Try again later (used when Claude's usage limit was reached). At most 3 retries a day. */
function scheduleRetry(minutes: number): number | null {
  const st = readJson<any>(schedFile, {}), today = new Date().toLocaleDateString('en-CA');
  const tries = st.retryDay === today ? st.retries ?? 0 : 0;
  if (tries >= 3) return null;
  const at = Date.now() + minutes * 60e3;
  writeJson(schedFile, { ...st, retryAt: new Date(at).toISOString(), retryDay: today, retries: tries + 1 });
  return at;
}
let watchdog: ReturnType<typeof setTimeout> | null = null;
let watchdogDeadline = 0, watchdogRun: Run | null = null, watchdogMinutes = 0;
/** Stop a run that takes far too long (a hung run would block the factory forever). */
function startWatchdog(run: Run, minutes: number, ms = minutes * 60e3) {
  if (watchdog) clearTimeout(watchdog);
  watchdogDeadline = Date.now() + ms; watchdogRun = run; watchdogMinutes = minutes;
  watchdog = setTimeout(() => {
    if (current?.run.id !== run.id) return;
    push(run, { kind: 'error', text: `Stopped: it took longer than ${minutes} minutes.` });
    stopRun(`Stopped automatically: it took longer than ${minutes} minutes.`);
  }, ms);
}

// ------------------------------------------------------------------ pause / resume
// Pause = hold the factory: nothing new starts (no scheduled run, no render) and a running RENDER is frozen in place
// (Windows: every process of it is suspended, so it continues from the same frame on resume). A Claude run can't be
// frozen safely in the middle of its conversation with Anthropic, so it finishes; nothing starts after it.
const controlFile = path.join(DIR, 'control.json');
type Paused = { at: string; frozen: boolean; pid?: number; reel?: string; watchdogLeft?: number };
let paused: Paused | null = readJson<any>(controlFile, {}).paused ?? null;
const saveControl = () => writeJson(controlFile, { paused });
/** Freeze or unfreeze a process and all its children. */
function freezeTree(pid: number, freeze: boolean): boolean {
  if (process.platform !== 'win32') {
    try { process.kill(-pid, freeze ? 'SIGSTOP' : 'SIGCONT'); return true; } catch { try { process.kill(pid, freeze ? 'SIGSTOP' : 'SIGCONT'); return true; } catch { return false; } }
  }
  const fn = freeze ? 'NtSuspendProcess' : 'NtResumeProcess';
  const ps = `$ErrorActionPreference='SilentlyContinue'
Add-Type -Name N -Namespace W -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h); [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr h);'
$all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId
$ids = [System.Collections.ArrayList]@(${pid}); $i = 0
while ($i -lt $ids.Count) { foreach ($c in ($all | Where-Object { $_.ParentProcessId -eq $ids[$i] })) { [void]$ids.Add($c.ProcessId) }; $i++ }
$n = 0
foreach ($id in $ids) { try { $p = [System.Diagnostics.Process]::GetProcessById([int]$id); [void][W.N]::${fn}($p.Handle); $n++ } catch {} }
"$n"`;
  const r = Bun.spawnSync(['powershell', '-NoProfile', '-Command', ps], { stdout: 'pipe', stderr: 'pipe' });
  return r.exitCode === 0 && Number(r.stdout.toString().trim()) > 0;
}
export function pauseFactory() {
  if (paused) return { paused };
  let frozen = false;
  if (current?.run.kind === 'render' && current.proc.pid) {
    frozen = freezeTree(current.proc.pid, true);
    if (frozen) {
      if (watchdog) { clearTimeout(watchdog); watchdog = null; }
      push(current.run, { kind: 'warn', text: 'Paused: the render is frozen in place. Press Start to continue from the same frame.' });
    }
  } else if (current?.run.kind === 'claude') push(current.run, { kind: 'warn', text: 'Pause asked: Claude finishes this run, then nothing new starts until you press Start.' });
  paused = { at: nowIso(), frozen, pid: frozen ? current?.proc.pid : undefined, reel: current?.run.reel, watchdogLeft: frozen ? Math.max(60e3, watchdogDeadline - Date.now()) : undefined };
  saveControl();
  return { paused };
}
export function resumeFactory() {
  if (!paused) return { paused: null };
  if (paused.frozen && paused.pid) {
    freezeTree(paused.pid, false);
    if (current?.run && current.proc.pid === paused.pid) {
      push(current.run, { kind: 'info', text: 'Resumed.' });
      startWatchdog(current.run, watchdogMinutes || 300, paused.watchdogLeft);
      if (current.run.progress) current.run.progress.at = nowIso(); // the countdown continues from where it stopped
    }
  }
  paused = null; saveControl();
  setTimeout(tick, 500);
  return { paused: null };
}
// a dashboard restart while a render was frozen: let it run on (it finishes by itself and sets the reel's status)
if (paused?.frozen && paused.pid && alive(paused.pid)) { freezeTree(paused.pid, false); paused = { ...paused, frozen: false, pid: undefined }; saveControl(); }

// Keep the laptop awake while the dashboard runs the schedule (a running program asking Windows not to go to sleep,
// like a video player does; it changes no settings and ends when the dashboard closes). Closing the lid still sleeps.
let awake: ReturnType<typeof Bun.spawn> | null = null, awakeLevel = 0;
/** level 0 = nothing, 1 = system stays on (idle), 2 = system + screen stay on (a run is active: on laptops with Modern
 *  Standby the screen turning off would put the laptop to sleep in the middle of a render). Closing the lid still sleeps. */
function keepAwake(level: number) {
  if (process.platform !== 'win32' || level === awakeLevel) return;
  if (awake) { try { awake.kill(); } catch {} awake = null; }
  awakeLevel = level;
  if (!level) return;
  const flags = level === 2 ? 2147483651 : 2147483649; // ES_CONTINUOUS | ES_SYSTEM_REQUIRED (| ES_DISPLAY_REQUIRED)
  const ps = `Add-Type -Name P -Namespace W -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'; while ($true) { [W.P]::SetThreadExecutionState([uint32]${flags}) | Out-Null; Start-Sleep -Seconds 50 }`;
  awake = Bun.spawn(['powershell', '-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps], { stdout: 'ignore', stderr: 'ignore' });
}
process.on('exit', () => { try { awake?.kill(); } catch {} });
export const keepAwakeOn = () => awakeLevel;

export async function startClaude(trigger = 'manual'): Promise<Run> {
  if (paused && trigger !== 'manual') throw new Error('The factory is paused.');
  if (PREVIEW) throw new Error('This is the design preview: it never runs Claude.');
  if (current) throw new Error(`Already running: ${current.run.kind === 'claude' ? 'Claude' : `render of ${current.run.reel}`}. Wait or press Stop.`);
  const bin = claudeBin();
  if (!bin) throw new Error('Claude Code is not installed on this computer.');
  // two ways to run Claude: the owner's Claude plan login (default) or a Claude API key the owner saved (pay per use)
  const useKey = settings().engine?.auth === 'api-key';
  const apiKey = useKey ? envValue('ANTHROPIC_API_KEY') : undefined;
  if (useKey && !apiKey) throw new Error('"Claude API key" is chosen, but no ANTHROPIC_API_KEY is saved on the API keys page.');
  if (!useKey) {
    const st = await claudeStatus(true);
    if (st.loggedIn === false) throw new Error('Claude Code is not logged in. Log in first (see the Claude card).');
    if (st.usesApiKey) throw new Error('Claude Code is logged in with an API key. Choose "Claude API key" on the Claude engine page, or log in with your Claude account.');
  }
  // checked again after the login check's await: another start (or the render worker) may have begun meanwhile;
  // from here to `current = …` everything is synchronous, so two runs can no longer start at once
  if (current) throw new Error(`Already running: ${current.run.kind === 'claude' ? 'Claude' : `render of ${current.run.reel}`}. Wait or press Stop.`);
  const prompt = fs.readFileSync(F('prompts', 'factory-run.md'), 'utf8');
  const { allowed, denied } = toolRules();
  const model = settings().engine?.model;
  const run = newRun('claude', trigger);
  const args = [bin, '-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits',
    '--allowedTools', ...allowed, '--disallowedTools', ...denied, ...(model ? ['--model', model] : []),
    '--effort', settings().engine?.effort ?? 'high']; // think harder about editing decisions (low … max)
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY; // plan mode never falls back to an API key
  if (apiKey) env.ANTHROPIC_API_KEY = apiKey; // API-key mode: Claude Code bills this key
  env.REEL_FACTORY_ENGINE = 'dashboard'; // tells run.mjs plan that this run comes from the dashboard
  // the exact prompt and settings, kept with the run (dashboard → Usage & logs → Prompts)
  const effort = settings().engine?.effort ?? 'high';
  fs.writeFileSync(path.join(DIR, `${run.id}.prompt.md`), `<!-- Claude Code · ${run.trigger} · ${apiKey ? 'Claude API key' : 'Claude plan login'} · effort ${effort}${model ? ` · model ${model}` : ''} · ${nowIso()} -->\n${prompt}`);
  const proc = Bun.spawn(args, { cwd: ROOT, stdin: new Blob([prompt]), stdout: 'pipe', stderr: 'pipe', env });
  run.pid = proc.pid; save(run);
  current = { run, proc };
  push(run, { kind: 'info', text: `Claude Code started (${trigger === 'schedule' ? 'scheduled run' : trigger === 'retry' ? 'retry after the usage limit' : 'Run now'}).` });
  startWatchdog(run, settings().engine?.maxClaudeMinutes ?? 90);
  const reportFile = F('runs', 'reports', `${new Date().toLocaleDateString('en-CA')}.md`);
  const reportBefore = fs.existsSync(reportFile) ? fs.statSync(reportFile).size : 0;
  let tools = 0, err = '', seen = '';
  (async () => {
    const dec = new TextDecoder(); let buf = '';
    for await (const chunk of proc.stdout as any) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        let ev: any; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === 'system' && ev.subtype === 'init') push(run, { kind: 'info', text: `Model ${ev.model ?? '?'} · working in ${path.basename(ev.cwd ?? ROOT)}` });
        else if (ev.type === 'assistant') for (const c of ev.message?.content ?? []) {
          if (c.type === 'text' && c.text?.trim()) { push(run, { kind: 'text', text: c.text.trim() }); seen += ` ${c.text}`; }
          else if (c.type === 'tool_use') { tools++; push(run, { kind: 'tool', text: describeTool(c.name, c.input) }); }
        }
        else if (ev.type === 'user') for (const c of ev.message?.content ?? []) {
          if (c.type === 'tool_result' && c.is_error) push(run, { kind: 'warn', text: (Array.isArray(c.content) ? c.content.map((x: any) => x.text ?? '').join(' ') : String(c.content ?? '')).slice(0, 400) });
        }
        else if (ev.type === 'result') {
          run.summary = String(ev.result ?? '').trim().split('\n').filter(Boolean).pop()?.slice(0, 400); seen += ` ${ev.result ?? ''}`;
          run.turns = ev.num_turns; run.durationMs = ev.duration_ms;
          const u = ev.usage ?? {};
          (run as any).tokens = { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
          (run as any).costUsd = typeof ev.total_cost_usd === 'number' ? +ev.total_cost_usd.toFixed(4) : undefined;
          (run as any).model = ev.modelUsage ? Object.keys(ev.modelUsage).join(', ') : undefined;
          if (ev.is_error || ev.subtype !== 'success') run.error = `Claude stopped: ${ev.subtype ?? 'error'}`;
          push(run, { kind: ev.is_error ? 'error' : 'done', text: run.error ?? run.summary ?? 'Finished.' });
        }
      }
    }
  })();
  (async () => { err = await new Response(proc.stderr).text(); })();
  proc.exited.then((code) => {
    run.tools = tools; run.endedAt = nowIso();
    if (run.status === 'running') run.status = code === 0 && !run.error ? 'done' : 'failed';
    if (code !== 0 && !run.error) run.error = (err.trim().split('\n').pop() || `Claude Code exited with code ${code}`).slice(0, 400);
    if (run.status === 'failed') push(run, { kind: 'error', text: run.error ?? 'Failed.' });
    if (watchdog) { clearTimeout(watchdog); watchdog = null; }
    // the owner always gets a report line, also when Claude couldn't write one
    if (run.status === 'failed' || run.status === 'stopped') {
      if (LIMIT_RE.test(`${seen} ${err} ${run.error ?? ''}`)) {
        // Claude says when the limit resets ("resets 3:20pm"): try again 5 minutes after that, else in an hour
        const m = `${seen} ${err} ${run.summary ?? ''}`.match(/resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
        let wait = 60;
        if (m) {
          const d = new Date(); let h = Number(m[1]) % 12 + (m[3]!.toLowerCase() === 'pm' ? 12 : 0);
          d.setHours(h, Number(m[2] ?? 0) + 5, 0, 0); if (+d < Date.now()) d.setDate(d.getDate() + 1);
          wait = Math.max(5, Math.round((+d - Date.now()) / 60e3));
        }
        const at = scheduleRetry(wait);
        run.error = `Claude's plan usage limit was reached.${at ? ` Trying again at ${hhmm(at)}.` : ' No more retries today.'}`;
        report(`Claude couldn't work: your Claude plan's usage limit was reached. ${at ? `The dashboard tries again at ${hhmm(at)}.` : 'It tries again at the next scheduled run.'} Nothing is lost: the work waits.`);
      } else report(`The Claude run ${run.status === 'stopped' ? 'was stopped' : 'failed'}: ${run.error ?? 'unknown error'}. It is tried again at the next scheduled run. Details: dashboard → Claude engine → Runs.`);
    } else if (!(fs.existsSync(reportFile) && fs.statSync(reportFile).size > reportBefore)) {
      report(`Claude finished but wrote no report. Its last words: ${run.summary ?? '(none)'}`);
    }
    logUsage({ service: 'claude', kind: 'run', id: run.id, trigger: run.trigger, ok: run.status === 'done', status: run.status, turns: run.turns ?? 0, tools,
      durationSec: run.durationMs ? Math.round(run.durationMs / 1000) : undefined, tokens: (run as any).tokens, costUsd: (run as any).costUsd, auth: apiKey ? 'api-key' : 'plan', ...(run.error ? { error: run.error } : {}) });
    save(run); current = null; statusCache = null;
    setTimeout(tick, 2000); // a render may now be waiting
  });
  return run;
}

export function startRender(reel: string, trigger = 'worker'): Run {
  if (PREVIEW) throw new Error('This is the design preview: it never renders.');
  if (current) throw new Error('Something is already running. Wait or press Stop.');
  if (factoryBusy()) throw new Error('A factory run started outside the dashboard is still going.');
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(reel) || !fs.existsSync(F('reels', reel))) throw new Error('No such reel.');
  const quality = settings().automation?.quality ?? 'final';
  const run = newRun('render', trigger, reel);
  const proc = Bun.spawn(['node', 'factory/run.mjs', 'continue', reel, '--quality', quality], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  run.pid = proc.pid; save(run);
  current = { run, proc };
  push(run, { kind: 'info', text: `Rendering ${reel} (${quality}). This takes a long time; you can close this page.` });
  startWatchdog(run, settings().engine?.maxRenderMinutes ?? 300);
  const reelLog = F('reels', reel, 'run.log');
  let seen = fs.existsSync(reelLog) ? fs.statSync(reelLog).size : 0;
  const follow = setInterval(() => { // mirror the runner's own log into the feed
    try {
      const size = fs.statSync(reelLog).size; if (size <= seen) return;
      const fd = fs.openSync(reelLog, 'r'); const b = Buffer.alloc(size - seen); fs.readSync(fd, b, 0, b.length, seen); fs.closeSync(fd); seen = size;
      for (const l of b.toString('utf8').split('\n').map((x) => x.trim()).filter(Boolean)) {
        // live progress for the dashboard: "1320/3658 frames  0.8 fps  eta 2866s" and the step being done
        const fm = l.match(/(\d+)\/(\d+) frames\s+([\d.]+) fps\s+eta (\d+)s/);
        if (fm) run.progress = { stage: 'Rendering the video', frames: +fm[1]!, total: +fm[2]!, fps: +fm[3]!, etaSec: +fm[4]!, at: nowIso() };
        else if (/render\.ts stills/.test(l)) run.progress = { stage: 'Making the preview stills', at: nowIso() };
        else if (/render\.ts video/.test(l)) run.progress = { stage: 'Starting the video render', at: nowIso() };
        else if (/✓ Render/.test(l)) run.progress = { stage: 'Making the Instagram and YouTube files (about 3 min)', at: nowIso() };
        else if (/✓ (Check facts|Timing data|Music)/.test(l)) run.progress = { stage: `Preparing: ${l.replace(/^\[[^\]]*\]\s*✓\s*/, '').split(':')[0]}`, at: nowIso() };
        if (!/frames\s+[\d.]+ fps/i.test(l) || /\b(0|1)\/\d+ frames/.test(l)) push(run, { kind: 'log', text: l });
      }
    } catch {}
  }, 3000);
  let out = '';
  (async () => { out = await new Response(proc.stdout).text(); })();
  (async () => { await new Response(proc.stderr).text(); })();
  proc.exited.then((code) => {
    clearInterval(follow);
    run.endedAt = nowIso();
    let res: any = {}; try { res = JSON.parse(out.slice(out.indexOf('{'))); } catch {}
    if (run.status === 'running') run.status = code === 0 ? 'done' : 'failed';
    run.summary = res.status ? `Reel ${reel}: ${res.status}${res.note ? ` (${res.note})` : ''}` : undefined;
    if (code !== 0) run.error = (res.error ?? res.note ?? `Render exited with code ${code}`).toString().slice(0, 400);
    if (run.status === 'failed') {
      renderFails.set(reel, [...(renderFails.get(reel) ?? []), Date.now()]);
      setReelStatus(reel, ['render-queued', 'rendering'], 'failed', run.error ?? 'Render failed', { error: run.error });
      clearFactoryLeftovers(reel);
    }
    push(run, { kind: run.status === 'done' ? 'done' : 'error', text: run.error ?? run.summary ?? 'Finished.' });
    if (watchdog) { clearTimeout(watchdog); watchdog = null; }
    const title = readJson<any>(F('reels', reel, 'meta.json'), {}).title ?? reel;
    const sc = readJson<any>(F('reels', reel, 'meta.json'), {}).selfCheck;
    if (run.status === 'done' && res.status === 'ready') report(sc?.passed ? `"${title}" passed the factory's own check (${sc.rounds} round${sc.rounds === 1 ? '' : 's'}) and is **ready for your approval** (dashboard → Reels).`
      : sc?.gaveUp ? `"${title}" is **ready for your review**, but the factory could not fix everything in ${sc.rounds} rounds: ${(sc.open ?? []).join(' · ')}`
      : `"${title}" is rendered and **ready for your review** (dashboard → Reels).`);
    else if (run.status === 'done' && res.status === 'needs-final-check') report(`"${title}" is rendered. The factory now checks it itself (round ${sc?.rounds ?? 1}) and fixes what it finds before it comes to you.`);
    else if (run.status === 'failed') report(`The render of "${title}" failed: ${run.error}. Claude looks at it in the next run.`);
    save(run); current = null;
    if (run.status === 'done' && res.status === 'needs-final-check') setTimeout(() => selfCheck(reel), 5_000);
  });
  return run;
}

/** A rendered reel waits at the factory's own final check: start a Claude run that reviews (and fixes) it now,
 *  instead of waiting for the next scheduled slot. At most once every 40 min per reel (owner, 9 Dec 2026). */
function selfCheck(reel: string, why = 'self-check') {
  // 10 Dec 2026, owner: "that process should be automate". The check finishes a reel already made, like the Flow
  // robot's hand-off, so it starts whichever runner the schedule uses (the busy lock keeps runs from overlapping).
  if (paused || current || factoryBusy()) return false;
  const st = readJson<any>(schedFile, {}), last = st.selfCheck?.[reel];
  if (last && Date.now() - Date.parse(last) < 40 * 60e3) return false;
  writeJson(schedFile, { ...st, selfCheck: { ...(st.selfCheck ?? {}), [reel]: nowIso() } });
  startClaude(why).catch((e) => report(`The factory's own check of ${reel} couldn't start: ${(e as Error).message}`));
  return true;
}

export function stopRun(reason = 'Stopped from the dashboard.') {
  if (!current) throw new Error('Nothing is running.');
  const { run, proc } = current;
  if (paused?.frozen && paused.pid === proc.pid) { freezeTree(proc.pid, false); paused = { ...paused, frozen: false, pid: undefined }; saveControl(); }
  run.status = 'stopped'; run.error = reason;
  if (process.platform === 'win32') Bun.spawnSync(['taskkill', '/PID', String(proc.pid), '/T', '/F']); // also its renderer / browser children
  else { try { process.kill(-proc.pid!, 'SIGTERM'); } catch { proc.kill(); } }
  push(run, { kind: 'warn', text: reason });
  if (run.kind === 'render' && run.reel) {
    // back to "stills ready", so it is not picked up again by itself; Claude or the owner can queue it again
    setReelStatus(run.reel, ['rendering', 'render-queued'], 'stills-ready', 'Render stopped from the dashboard', { stage: 'render' });
    setTimeout(() => clearFactoryLeftovers(run.reel), 1500);
  }
  return run;
}

// ------------------------------------------------------------------ scheduler
/** The two daily slots (main run at runTime, check-in 12 h later), the same rhythm as the Claude app task. */
function slots(day: Date) {
  const [h, m] = String(settings().automation?.runTime ?? '01:00').split(':').map(Number);
  const at = (hh: number) => { const d = new Date(day); d.setHours(hh % 24, m || 0, 0, 0); return d; };
  return [at(h), at(h + 12)].sort((a, b) => +a - +b);
}
function nextSlot() {
  const now = new Date(), tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  return [...slots(now), ...slots(tomorrow)].find((d) => +d > +now) ?? null;
}
const schedFile = path.join(DIR, 'scheduler.json');

export function tick() {
  const s = settings(), a = s.automation ?? {};
  try {
    writeJson(path.join(DIR, 'heartbeat.json'), { at: nowIso(), pid: process.pid }); // "the dashboard is up and renders"
    if (s.engine?.keepAwake !== false && current && !paused?.frozen) keepAwake(2);
    if (paused) return; // held: no render, no scheduled run until Start
    // 1. renders Claude approved run even when automation is paused: the owner (or Claude) asked for them
    if (!current && !factoryBusy()) {
      const reels = fs.readdirSync(F('reels')).filter((d) => !d.startsWith('_'));
      const recentFails = (d: string) => (renderFails.get(d) ?? []).filter((t) => Date.now() - t < 6 * 3600e3).length;
      const q = reels.find((d) => readJson<any>(F('reels', d, 'meta.json'), {}).status === 'render-queued' && recentFails(d) < 2);
      if (q) { startRender(q, 'worker'); return; }
      // rendered reels waiting at the final check: Claude reviews them (also after a usage limit or a crash)
      const fc = reels.find((d) => readJson<any>(F('reels', d, 'meta.json'), {}).status === 'needs-final-check');
      if (fc && selfCheck(fc)) return;
      // the owner's "request changes": Claude re-makes the reel now, not at the next scheduled run (10 Dec 2026)
      const fix = fs.existsSync(F('queue')) ? fs.readdirSync(F('queue')).filter((f) => f.endsWith('.json')).map((f) => readJson<any>(F('queue', f), {}))
        .find((j) => j.type === 'fix' && ['queued', 'needs-claude'].includes(j.status) && readJson<any>(F('reels', j.reel, 'meta.json'), {}).status === 'changes-requested') : null;
      if (fix && selfCheck(`fix:${fix.reel}`, 'fix')) return; // its own 40-min window, apart from the reel's self-check
    }
    // 2. the scheduled Claude run
    const want = s.engine?.keepAwake !== false;
    keepAwake(!want ? 0 : current && !(paused?.frozen) ? 2 : a.runner === 'dashboard' && a.enabled ? 1 : 0);
    if (a.runner !== 'dashboard' || !a.enabled || current || factoryBusy()) return;
    const st = readJson<any>(schedFile, {});
    const now = Date.now();
    if (st.retryAt && Date.parse(st.retryAt) <= now) { // after Claude's usage limit
      writeJson(schedFile, { ...st, retryAt: null });
      startClaude('retry').catch((e) => report(`The retry couldn't start: ${(e as Error).message}`));
      return;
    }
    const due = slots(new Date()).filter((d) => +d <= now && now - +d < 3 * 3600e3).map((d) => d.toISOString()).find((k) => !(st.done ?? []).includes(k));
    if (!due) return;
    writeJson(schedFile, { ...st, done: [...(st.done ?? []), due].slice(-20), lastTriggerAt: nowIso() });
    startClaude('schedule').catch((e) => {
      const r = newRun('claude', 'schedule'); r.status = 'failed'; r.endedAt = nowIso(); r.error = (e as Error).message; save(r);
      push(r, { kind: 'error', text: r.error });
      report(`The scheduled run couldn't start: ${r.error}`);
    });
  } catch (e) { console.error('scheduler:', e); }
}
// a preview copy of the dashboard (REEL_DASHBOARD_PREVIEW=1, for checking the design) never runs the factory
const PREVIEW = !!process.env.REEL_DASHBOARD_PREVIEW;
if (!PREVIEW) setInterval(tick, 30_000);
// crash / power-cut leftovers first (reels stuck in "rendering" go back to "stills ready"), then the first tick
if (!PREVIEW) Bun.spawn(['node', 'factory/run.mjs', 'recover'], { cwd: ROOT, stdout: 'ignore', stderr: 'ignore' }).exited.finally(() => setTimeout(tick, 2_000));

// ------------------------------------------------------------------ for the API
export function engineState() {
  const a = settings().automation ?? {};
  const history = fs.readdirSync(DIR).filter((f) => f.endsWith('.json') && !['scheduler.json', 'heartbeat.json'].includes(f)).sort().reverse().slice(0, 25).map((f) => readJson<Run>(path.join(DIR, f), null as any)).filter(Boolean);
  const queued = fs.readdirSync(F('reels')).filter((d) => !d.startsWith('_') && readJson<any>(F('reels', d, 'meta.json'), {}).status === 'render-queued');
  return {
    current: current?.run ?? null,
    runner: a.runner ?? 'claude-app', enabled: !!a.enabled,
    nextRun: a.runner === 'dashboard' && a.enabled ? nextSlot()?.toISOString() ?? null : null,
    renderQueue: queued, factoryBusy: factoryBusy(), history,
    keepAwake: keepAwakeOn(), retryAt: readJson<any>(schedFile, {}).retryAt ?? null, paused,
  };
}
export function feed(id: string, since = 0) {
  if (!/^[0-9]{8}-[0-9]{6}-(claude|render)$/.test(id)) return null;
  let f = feeds.get(id)?.events;
  if (!f) {
    if (!fs.existsSync(logFile(id))) return { events: [], total: 0 };
    f = fs.readFileSync(logFile(id), 'utf8').split('\n').filter(Boolean).map((l, i) => { try { return { n: i + 1, ...JSON.parse(l) }; } catch { return null; } }).filter(Boolean).slice(-600);
  }
  // "total" is the number of the newest event; the page asks again with since = total
  return { events: f.filter((e) => e.n > since), total: f.at(-1)?.n ?? since };
}
