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
import os from 'node:os';
import { logUsage } from '../../scripts/usage_log.mjs';
import { notify } from '../notify.mjs';
import { AGENTS, AGENT_IDS, LIMIT_RE, PLAIN_LIMIT_RE, adapterNote, agentCommands, flushFeed, readAgentStatus, resolveBin, runSpec, parseLine, loginSpec, geminiAccountEnv, geminiCheckArgv, geminiCredsFile, readGeminiCheck, type AccountCheck, type AgentId, type RunFacts } from './agents';

const ROOT = path.resolve(import.meta.dir, '..', '..');
const F = (...p: string[]) => path.join(ROOT, 'factory', ...p);
const DIR = F('runs', 'engine');
// a new install has no reels yet (the folder is not in git): every reel scan below expects it
try { fs.mkdirSync(F('reels'), { recursive: true }); fs.mkdirSync(F('queue'), { recursive: true }); } catch {}
const NOT_RUNS = ['scheduler.json', 'heartbeat.json', 'control.json', 'agent-logins.json'];
fs.mkdirSync(DIR, { recursive: true });
const readJson = <T = any>(p: string, fb: T): T => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fb; } };
const writeJson = (p: string, d: unknown) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}-${Math.random().toString(36).slice(2, 8)}.tmp`; // whole file or nothing: run.mjs reads it meanwhile
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  try { fs.renameSync(tmp, p); } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
};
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
/** How long a sign-in check is trusted. The sign-in files are also watched (watchSignIns), so a sign-out shows within seconds. */
const STATUS_TTL = 15_000;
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
/** Is Claude Code installed and logged in, and with which account (email, org; owner asked to see it, 15 Dec 2026). */
export async function claudeStatus(force = false): Promise<any> {
  if (!force && statusCache && Date.now() - statusCache.at < STATUS_TTL) return statusCache.data;
  if (statusPending) return statusPending; // one check at a time, shared by every caller
  statusPending = checkClaude().finally(() => { statusPending = null; });
  return statusPending;
}
/** The last Claude check at once (a stale one starts a fresh check in the background); waits only when there is none yet. */
export async function claudeStatusNow(): Promise<any> {
  if (!statusCache) return claudeStatus();
  if (Date.now() - statusCache.at > STATUS_TTL) claudeStatus().catch(() => {});
  return statusCache.data;
}
async function checkClaude() {
  const bin = claudeBin();
  let data: any = { installed: !!bin };
  if (bin) {
    const { version: v, auth: a } = await askClaude(bin);
    data.version = v.trim().split(/\s/)[0] || null;
    try {
      const s = JSON.parse(a);
      data = { ...data, loggedIn: !!s.loggedIn, authMethod: s.authMethod ?? null, plan: s.subscriptionType ?? s.subscription ?? null, loginExpiresAt: s.loginExpiresAt ?? null,
        who: s.loggedIn ? s.email ?? null : null, org: s.loggedIn ? s.orgName ?? null : null };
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

// ------------------------------------------------------------------ the other AIs: status, sign-in, sign-out, install
const agentCache = new Map<AgentId, { at: number; data: any }>();
const markerFile = path.join(DIR, 'agent-logins.json');
const setMarker = (id: AgentId, on: boolean) => { const m = readJson<any>(markerFile, {}); if (on) m[id] = nowIso(); else delete m[id]; writeJson(markerFile, m); };
const agentPending = new Map<AgentId, Promise<any>>();
/** Run short commands in a worker thread (starting a CLI blocks a thread for 1–3 s on Windows). */
function inWorker(cmds: string[][], env?: Record<string, string | undefined>, timeoutMs = 25_000): Promise<{ code: number; out: string; err: string }[]> {
  return new Promise((resolve) => {
    const w = new Worker(new URL('./agent-check.ts', import.meta.url).href);
    const done = (r: any) => { clearTimeout(t); w.terminate(); resolve(r); };
    const t = setTimeout(() => done(cmds.map(() => ({ code: -1, out: '', err: 'timed out' }))), timeoutMs);
    w.onmessage = (e) => done(e.data);
    w.onerror = () => done(cmds.map(() => ({ code: -1, out: '', err: 'worker failed' })));
    w.postMessage({ cmds, cwd: ROOT, env, timeoutMs: timeoutMs - 2000 });
  });
}
/** Installed? Version? Signed in, and with which account (email / username, plan)? For any AI (Claude answers from claudeStatus). */
// Gemini's account check (one tiny prompt): kept until the sign-in file or the Cloud project changes, or "Check again".
const geminiChecks = new Map<string, AccountCheck & { at?: string }>();
const geminiCheckKey = (project?: string) => { try { return `${fs.statSync(geminiCredsFile()).mtimeMs}|${project ?? ''}`; } catch { return ''; } };
async function checkGeminiAccount(bin: string[], env: Record<string, string | undefined>, verify: boolean): Promise<AccountCheck & { at?: string }> {
  const project = agentCfg('gemini').project || undefined, key = geminiCheckKey(project);
  if (!key) return { ok: null };
  const hit = geminiChecks.get(key);
  if (hit && !verify && hit.ok !== null) return hit;
  // the design preview never uses the real Google sign-in; it checks only a test Gemini home (GEMINI_CLI_HOME)
  if (PREVIEW && !process.env.GEMINI_CLI_HOME) return { ok: null, message: 'The design preview does not check the Google account.' };
  geminiAccountEnv(env, project); env.GEMINI_CLI_TRUST_WORKSPACE = 'true';
  const [r] = await inWorker([geminiCheckArgv(bin)], env, 90_000);
  const res = { ...readGeminiCheck(r!), at: nowIso() };
  geminiChecks.clear(); geminiChecks.set(key, res);
  return res;
}
export async function agentStatus(id: AgentId, force = false, verify = false): Promise<any> {
  if (id === 'claude') {
    const c = await claudeStatus(force), keyMode = settings().engine?.auth === 'api-key';
    return { checked: true, installed: !!c.installed, version: c.version, loggedIn: c.loggedIn, method: c.authMethod, who: c.who ?? undefined, plan: c.plan ?? undefined, ready: !!c.installed && (keyMode ? !!envValue('ANTHROPIC_API_KEY') : c.loggedIn !== false && !c.usesApiKey) };
  }
  const hit = agentCache.get(id);
  if (!force && hit && Date.now() - hit.at < STATUS_TTL) return hit.data;
  if (agentPending.has(id) && !verify) return agentPending.get(id);
  const p = (async () => {
    const bin = resolveBin(id, agentCfg(id).bin);
    let data: any = { checked: true, installed: !!bin };
    if (bin) {
      const env: Record<string, string | undefined> = { ...process.env };
      for (const a of AGENT_IDS) for (const k of AGENTS[a].keyEnv) delete env[k]; // the account login, not a key from the environment
      const res = await inWorker(agentCommands(id, bin), env);
      data = { ...data, ...readAgentStatus(id, res) };
      // CLIs without a status command (Copilot): a sign-in finished from the dashboard counts
      if (data.loggedIn === null && readJson<any>(markerFile, {})[id]) data = { ...data, loggedIn: true, method: data.method ?? 'signed in from the dashboard' };
      // signed out outside the dashboard: forget the dashboard's own sign-in note too
      if (data.loggedIn === false && readJson<any>(markerFile, {})[id]) setMarker(id, false);
      // Gemini: a saved Google sign-in is not enough; ask Gemini whether this account may use it
      if (id === 'gemini' && data.loggedIn === true && agentCfg(id).auth !== 'api-key') data.account = await checkGeminiAccount(bin, { ...env }, verify);
    }
    const keyMode = agentCfg(id).auth === 'api-key';
    data.ready = !!data.installed && (keyMode ? !!agentKey(id) : data.loggedIn === true && data.account?.ok !== false);
    agentCache.set(id, { at: Date.now(), data });
    if (data.loggedIn && agentLogin.agent === id && agentLogin.status === 'failed' && !agentLoginProc) agentLogin = { status: 'idle' };
    return data;
  })().finally(() => agentPending.delete(id));
  agentPending.set(id, p);
  return p;
}
/** Status of every AI for the picker: cached values at once, stale ones refreshed in the background. */
export function allAgentStatus(): Record<string, any> {
  const out: Record<string, any> = {};
  for (const id of AGENT_IDS) {
    if (id === 'claude') { out[id] = statusCache ? agentStatusSync('claude') : { checked: false }; if (!statusCache) claudeStatus().catch(() => {}); continue; }
    const hit = agentCache.get(id);
    out[id] = hit?.data ?? { checked: false };
    if (!hit || Date.now() - hit.at > STATUS_TTL) agentStatus(id).catch(() => {});
  }
  if (statusCache && Date.now() - statusCache.at > STATUS_TTL) claudeStatus().catch(() => {});
  return out;
}

// ------------------------------------------------------------------ sign-in / sign-out outside the dashboard
// Where each CLI keeps its login. When one of these files changes (signing out deletes or rewrites it), the dashboard
// checks that AI again at once instead of trusting its last check (owner, 11 Dec 2026: "logout must show immediately").
const SIGN_IN_FILES: Record<AgentId, string[]> = {
  claude: ['.claude.json', '.claude/.credentials.json'],
  codex: ['.codex/auth.json'],
  gemini: ['.gemini/oauth_creds.json', '.gemini/google_accounts.json'],
  opencode: ['.local/share/opencode/auth.json'],
  copilot: ['.copilot/config.json'],
  antigravity: [], // agy keeps its sign-in in the OS key store (Windows Credential Manager): checked with "agy login --status"
};
const recheckAt = new Map<AgentId, ReturnType<typeof setTimeout>>();
const lastRecheck = new Map<AgentId, number>();
function recheckSoon(id: AgentId) {
  if (recheckAt.has(id)) return;
  // Claude Code rewrites ~/.claude.json often while it works: check it at most every 10 s, the others after 1.5 s
  const gap = id === 'claude' ? Math.max(1500, 10_000 - (Date.now() - (lastRecheck.get(id) ?? 0))) : 1500;
  recheckAt.set(id, setTimeout(() => {
    recheckAt.delete(id); lastRecheck.set(id, Date.now());
    (id === 'claude' ? claudeStatus(true) : agentStatus(id, true)).catch(() => {});
  }, gap));
}
function watchSignIns() {
  const home = os.homedir(); const dirs = new Map<string, { id: AgentId; name: string }[]>();
  for (const id of AGENT_IDS) for (const rel of SIGN_IN_FILES[id] ?? []) {
    const full = path.join(home, rel), dir = path.dirname(full);
    dirs.set(dir, [...(dirs.get(dir) ?? []), { id, name: path.basename(full) }]);
  }
  for (const [dir, files] of dirs) {
    if (!fs.existsSync(dir)) continue; // not installed yet: the 15 s check covers it
    try {
      fs.watch(dir, { persistent: false }, (_ev, name) => {
        for (const f of files) if (!name || String(name) === f.name) recheckSoon(f.id);
      }).on('error', () => {});
    } catch {}
  }
}
watchSignIns();
function agentStatusSync(id: 'claude') {
  const c = statusCache!.data, keyMode = settings().engine?.auth === 'api-key';
  return { checked: true, installed: !!c.installed, version: c.version, loggedIn: c.loggedIn, method: c.authMethod, who: c.who ?? undefined, plan: c.plan ?? undefined, ready: !!c.installed && (keyMode ? !!envValue('ANTHROPIC_API_KEY') : c.loggedIn !== false && !c.usesApiKey) };
}

type AgentLogin = { agent?: AgentId; status: 'idle' | 'waiting' | 'done' | 'failed'; mode?: 'device' | 'window'; url?: string; code?: string; message?: string; startedAt?: string };
let agentLogin: AgentLogin = { status: 'idle' };
let agentLoginProc: ReturnType<typeof Bun.spawn> | null = null, agentLoginTimer: ReturnType<typeof setTimeout> | null = null, agentLoginPoll: ReturnType<typeof setInterval> | null = null;
export const agentLoginState = () => agentLogin;
/** Sign in to Codex / Gemini / OpenCode / Copilot with the owner's account: a link + code shown in the dashboard,
 *  or a sign-in window opened on this computer (for CLIs that only sign in interactively). */
export async function startAgentLogin(id: AgentId) {
  if (id === 'claude') return startLogin();
  const bin = resolveBin(id, agentCfg(id).bin);
  if (!bin) throw new Error(`${AGENTS[id].label} is not installed on this computer.`);
  cancelAgentLogin();
  const ls = loginSpec(id, bin, ROOT);
  const env: Record<string, string | undefined> = { ...process.env };
  for (const a of AGENT_IDS) for (const k of AGENTS[a].keyEnv) delete env[k];
  if (id === 'gemini' && agentCfg(id).project) env.GOOGLE_CLOUD_PROJECT = agentCfg(id).project; // a work or school account signs in with its Cloud project
  agentLogin = { agent: id, status: 'waiting', mode: ls.mode, startedAt: nowIso(), message: ls.message };
  const finish = async (code?: number) => {
    if (agentLoginTimer) clearTimeout(agentLoginTimer); if (agentLoginPoll) clearInterval(agentLoginPoll);
    agentLoginTimer = agentLoginPoll = null;
    if (ls.mode === 'device' && code === 0) setMarker(id, true); // the CLI said the sign-in worked
    const st = await agentStatus(id, true);
    agentLogin = st.loggedIn && st.account?.ok === false ? { agent: id, status: 'failed', message: `Signed in, but ${st.account.message ?? 'Gemini cannot use this account.'}` }
      : st.loggedIn ? { agent: id, status: 'done', message: st.account?.ok ? 'Signed in. Gemini answered with this account.' : 'Signed in.' }
      : { agent: id, status: 'failed', message: ls.mode === 'window' ? 'The sign-in window closed before the sign-in finished. Try again.' : `Sign-in did not finish${code ? ` (exit code ${code})` : ''}.` };
  };
  const proc = Bun.spawn(ls.argv, { cwd: ROOT, stdin: 'pipe', stdout: ls.mode === 'device' ? 'pipe' : 'ignore', stderr: ls.mode === 'device' ? 'pipe' : 'ignore', env });
  agentLoginProc = proc;
  if (ls.mode === 'device') {
    let out = '';
    const read = async (s: ReadableStream) => {
      const dec = new TextDecoder();
      for await (const ch of s as any) {
        out += dec.decode(ch, { stream: true }).replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''); // without terminal colours
        const f = ls.find!(out);
        if (agentLoginProc === proc && (f.url && !agentLogin.url || f.code && !agentLogin.code)) agentLogin = { ...agentLogin, ...f };
      }
    };
    read(proc.stdout as ReadableStream); read(proc.stderr as ReadableStream);
  } else {
    // a window: the CLI keeps running after the sign-in, so watch the login status and close it once signed in
    agentLoginPoll = setInterval(async () => {
      if (agentLoginProc !== proc) return;
      const st = await agentStatus(id, true);
      if (st.loggedIn) { const p = agentLoginProc; agentLoginProc = null; killTree(p); finish(); }
    }, 5_000);
  }
  agentLoginTimer = setTimeout(() => { if (agentLoginProc === proc) { cancelAgentLogin(); agentLogin = { agent: id, status: 'failed', message: 'The sign-in took too long (10 min). Try again.' }; } }, 10 * 60_000);
  proc.exited.then((code) => { if (agentLoginProc !== proc) return; agentLoginProc = null; finish(code ?? undefined); });
  for (let i = 0; i < 40 && ls.mode === 'device' && !agentLogin.url && agentLoginProc === proc; i++) await Bun.sleep(250);
  return agentLogin;
}
const killTree = (p: ReturnType<typeof Bun.spawn> | null) => { if (p) try { process.platform === 'win32' ? Bun.spawnSync(['taskkill', '/PID', String(p.pid), '/T', '/F']) : p.kill(); } catch {} };
export function cancelAgentLogin() {
  const p = agentLoginProc; agentLoginProc = null;
  if (agentLoginTimer) clearTimeout(agentLoginTimer); if (agentLoginPoll) clearInterval(agentLoginPoll);
  agentLoginTimer = agentLoginPoll = null;
  killTree(p);
  agentLogin = { status: 'idle' };
  return agentLogin;
}
export async function agentLogout(id: AgentId) {
  if (id === 'claude') return logout();
  if (current?.run.kind === 'claude' && current.run.agent === id) throw new Error(`${AGENTS[id].short} is working right now. Stop the run first.`);
  const bin = resolveBin(id, agentCfg(id).bin);
  if (!bin) throw new Error(`${AGENTS[id].label} is not installed.`);
  const ls = loginSpec(id, bin, ROOT);
  if (!ls.logout) throw new Error(`${AGENTS[id].short} has no sign-out command. ${ls.logoutHelp ?? ''}`.trim());
  await inWorker([ls.logout]);
  setMarker(id, false); agentCache.delete(id); agentLogin = { status: 'idle' };
  return agentStatus(id, true);
}

/** Install an AI's CLI with npm (global), from its official package. One at a time. */
let install: { agent?: AgentId; status: 'idle' | 'running' | 'done' | 'failed'; message?: string } = { status: 'idle' };
export const installState = () => install;
export function installAgent(id: AgentId) {
  if (install.status === 'running') throw new Error(`Already installing ${AGENTS[install.agent!].short}.`);
  let argv: string[];
  if (AGENTS[id].installCmd) {
    // the vendor's own installer (Antigravity: Google's script, which checks the download's SHA-512 before installing)
    if (process.platform !== 'win32') argv = ['sh', '-c', 'curl -fsSL https://antigravity.google/cli/install.sh | bash'];
    else argv = ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', AGENTS[id].installCmd!];
  } else {
    const npm = Bun.which('npm');
    if (!npm) throw new Error('npm (Node.js) is not installed on this computer.');
    argv = /\.(cmd|bat)$/i.test(npm) ? ['cmd', '/d', '/s', '/c', `npm install -g ${AGENTS[id].npm}`] : [npm, 'install', '-g', AGENTS[id].npm];
  }
  install = { agent: id, status: 'running' };
  const proc = Bun.spawn(argv, { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  let err = ''; (async () => { err = await new Response(proc.stderr).text(); })(); (async () => { await new Response(proc.stdout).text(); })();
  proc.exited.then((code) => {
    agentCache.delete(id); if (id === 'claude') statusCache = null;
    install = code === 0 ? { agent: id, status: 'done', message: `${AGENTS[id].label} is installed.` }
      : { agent: id, status: 'failed', message: (err.trim().split('\n').filter((l) => /ERR|error/i.test(l)).slice(-2).join(' ') || `npm exited with code ${code}`).slice(0, 300) };
  });
  return install;
}

// ------------------------------------------------------------------ runs
type Progress = { stage: string; frames?: number; total?: number; fps?: number; etaSec?: number; at: string };
type Run = { progress?: Progress; id: string; kind: 'claude' | 'render'; agent?: AgentId; reel?: string; trigger: string; status: string; startedAt: string; endedAt?: string; pid?: number; summary?: string; error?: string; turns?: number; durationMs?: number; tools?: number };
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
export const redact = (s: string) => {
  let t = String(s ?? '')
    .replace(/(sk[-_][A-Za-z0-9_-]{8})[A-Za-z0-9_-]+/g, '$1…')                       // OpenAI / Anthropic / ElevenLabs sk_…
    .replace(/\b(AIza[0-9A-Za-z_-]{6})[0-9A-Za-z_-]{20,}/g, '$1…')                  // Google / Gemini
    .replace(/\b((?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9]{4})[A-Za-z0-9_]{16,}/g, '$1…') // GitHub
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, '$1••••')
    .replace(/((?:KEY|TOKEN|SECRET|PASSWORD|AUTH)[A-Z_]*["']?\s*[=:]\s*["']?)[^\s"',}]+/gi, '$1••••')
    .replace(/(xi-api-key["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1••••');
  for (const v of envSecrets()) if (t.includes(v)) t = t.split(v).join(`${v.slice(0, 4)}…`); // any saved key, whatever its shape
  return t;
};
/** The values saved in .env.local (8+ characters), to hide them anywhere in the feed. Re-read at most every 30 s. */
let secretsCache: { at: number; values: string[] } = { at: 0, values: [] };
function envSecrets() {
  if (Date.now() - secretsCache.at < 30_000) return secretsCache.values;
  const values: string[] = [];
  try {
    for (const l of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
      const m = l.match(/^\s*[A-Z][A-Z0-9_]*\s*=\s*["']?([^"'\s#]+)/i);
      if (m && m[1]!.length >= 8) values.push(m[1]!);
    }
  } catch {}
  secretsCache = { at: Date.now(), values };
  return values;
}
/** The names in .env.local. Bun loads that file into the dashboard's own environment, so every program it starts
 *  would inherit every key; the factory's scripts read .env.local themselves, so the keys are taken out. */
function envNames(): string[] {
  try { return fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*([A-Z][A-Z0-9_]*)\s*=/i)?.[1]).filter(Boolean) as string[]; } catch { return []; }
}
export function childEnv(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env };
  for (const k of envNames()) delete env[k];
  for (const a of AGENT_IDS) for (const k of AGENTS[a].keyEnv) delete env[k];
  return env;
}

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
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.json') && !NOT_RUNS.includes(f))) {
  const r = readJson<Run>(path.join(DIR, f), null as any);
  if (r?.status === 'running' && !alive(r.pid)) { r.status = 'interrupted'; r.endedAt = r.endedAt ?? nowIso(); r.error = 'The dashboard was closed while this ran.'; save(r); }
  // an AI run still going from before the restart: nobody reads its output any more and the next run would overlap
  // it, so it is stopped (the work it finished is kept; the next run carries on). A render finishes by itself (run.mjs
  // holds the factory lock and sets the reel's status).
  else if (r?.status === 'running' && r.kind === 'claude' && r.pid) {
    try { process.platform === 'win32' ? Bun.spawnSync(['taskkill', '/PID', String(r.pid), '/T', '/F']) : process.kill(r.pid); } catch {}
    r.status = 'interrupted'; r.endedAt = nowIso(); r.error = 'The dashboard restarted while this ran, so it was stopped. The next run carries on.'; save(r);
  }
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
  } else if (current?.run.kind === 'claude') push(current.run, { kind: 'warn', text: `Pause asked: ${AGENTS[current.run.agent ?? 'claude'].short} finishes this run, then nothing new starts until you press Start.` });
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
  const ps = `Add-Type -Name P -Namespace W -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'; while (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue) { [W.P]::SetThreadExecutionState([uint32]${flags}) | Out-Null; Start-Sleep -Seconds 20 }`;
  awake = Bun.spawn(['powershell', '-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps], { stdout: 'ignore', stderr: 'ignore' });
}
process.on('exit', () => { try { awake?.kill(); } catch {} });
export const keepAwakeOn = () => awakeLevel;

/** The AI chosen to make the reels (one at a time). */
export const agentId = (): AgentId => { const a = settings().engine?.agent; return AGENT_IDS.includes(a) ? a : 'claude'; };
const agentCfg = (id: AgentId) => settings().engine?.agents?.[id] ?? {};
/** The first saved key an agent can use in API-key mode. */
function agentKey(id: AgentId): { name: string; value: string } | null {
  for (const name of AGENTS[id].keyEnv) { const value = envValue(name); if (value) return { name, value }; }
  return null;
}
export const agentKeyName = (id: AgentId) => agentKey(id)?.name ?? null;

/** Is the chosen AI ready to run? (installed + signed in, or an API key saved.) Throws a plain-English reason. */
async function checkReady(id: AgentId) {
  if (id === 'claude') {
    if (!claudeBin()) throw new Error('Claude Code is not installed on this computer.');
    const useKey = settings().engine?.auth === 'api-key';
    if (useKey && !envValue('ANTHROPIC_API_KEY')) throw new Error('"Claude API key" is chosen, but no ANTHROPIC_API_KEY is saved on the API keys page.');
    if (!useKey) {
      let st = await claudeStatus(true);
      // one "not logged in" answer can be a blip (the login was being refreshed): ask once more before giving up
      if (st.loggedIn === false) { await Bun.sleep(8000); st = await claudeStatus(true); }
      if (st.loggedIn === false) throw new Error('Claude Code is not logged in. Log in first (AI engine page).');
      if (st.usesApiKey) throw new Error('Claude Code is logged in with an API key. Choose "Claude API key" on the AI engine page, or log in with your Claude account.');
    }
    return;
  }
  const st = await agentStatus(id, true);
  if (!st.installed) throw new Error(`${AGENTS[id].label} is not installed on this computer (AI engine page → Install).`);
  if (agentCfg(id).auth === 'api-key') { if (!agentKey(id)) throw new Error(`"API key" is chosen for ${AGENTS[id].short}, but none of ${AGENTS[id].keyEnv.join(', ')} is saved on the API keys page.`); }
  else if (st.loggedIn === false) throw new Error(`${AGENTS[id].short} is not signed in. Sign in first (AI engine page).`);
  else if (st.account?.ok === false) throw new Error(`${AGENTS[id].short}: ${st.account.message ?? 'this account cannot be used.'} ${st.account.fix ?? ''}`.trim());
}

export async function startAgent(trigger = 'manual'): Promise<Run> {
  if (paused && trigger !== 'manual') throw new Error('The factory is paused.');
  if (PREVIEW) throw new Error('This is the design preview: it never runs the AI.');
  const busyMsg = () => `Already running: ${current!.run.kind === 'claude' ? AGENTS[current!.run.agent ?? 'claude'].short : `render of ${current!.run.reel}`}. Wait or press Stop.`;
  if (current) throw new Error(busyMsg());
  const id = agentId(), def = AGENTS[id];
  await checkReady(id);
  // checked again after the login check's await: another start (or the render worker) may have begun meanwhile;
  // from here to `current = …` everything is synchronous, so two runs can no longer start at once
  if (current) throw new Error(busyMsg());
  const prompt = adapterNote(id) + fs.readFileSync(F('prompts', 'factory-run.md'), 'utf8');
  const env = childEnv(); // no .env.local keys; and a login never falls back to a key by accident
  env.REEL_FACTORY_ENGINE = 'dashboard'; // tells run.mjs plan that this run comes from the dashboard
  let spec: { argv: string[]; stdin?: string; how: string; model?: string };
  let keyUsed = false;
  if (id === 'claude') {
    const useKey = settings().engine?.auth === 'api-key';
    const apiKey = useKey ? envValue('ANTHROPIC_API_KEY') : undefined;
    if (apiKey) { env.ANTHROPIC_API_KEY = apiKey; keyUsed = true; } // API-key mode: Claude Code bills this key
    const { allowed, denied } = toolRules();
    const model = settings().engine?.model, effort = settings().engine?.effort ?? 'high'; // think harder about editing decisions (low … max)
    spec = { argv: [claudeBin()!, '-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits',
      '--allowedTools', ...allowed, '--disallowedTools', ...denied, ...(model ? ['--model', model] : []), '--effort', effort],
      stdin: prompt, how: `${apiKey ? 'Claude API key' : 'Claude plan login'} · effort ${effort}`, model };
  } else {
    const cfg = agentCfg(id), key = cfg.auth === 'api-key' ? agentKey(id) : null;
    if (key) { env[key.name] = key.value; keyUsed = true; }
    const bin = resolveBin(id, cfg.bin)!;
    spec = runSpec(id, { bin, prompt, model: cfg.model || undefined, key, root: ROOT, env, access: cfg.access === 'full' ? 'full' : 'sandbox', project: cfg.project || undefined });
    spec.how = `${key ? `API key ${key.name}` : 'account login'}${spec.how ? ` · ${spec.how}` : ''}`;
  }
  const run = newRun('claude', trigger); run.agent = id;
  // the exact prompt and settings, kept with the run (dashboard → Usage & logs → Prompts)
  fs.writeFileSync(path.join(DIR, `${run.id}.prompt.md`), `<!-- ${def.label} · ${run.trigger} · ${spec.how}${spec.model ? ` · model ${spec.model}` : ''} · ${nowIso()} -->\n${prompt}`);
  const proc = Bun.spawn(spec.argv, { cwd: ROOT, stdin: spec.stdin !== undefined ? new Blob([spec.stdin]) : 'ignore', stdout: 'pipe', stderr: 'pipe', env });
  run.pid = proc.pid; save(run);
  current = { run, proc };
  push(run, { kind: 'info', text: `${def.label} started (${trigger === 'schedule' ? 'scheduled run' : trigger === 'retry' ? 'retry after the usage limit' : trigger === 'manual' ? 'Run now' : trigger}).` });
  startWatchdog(run, settings().engine?.maxClaudeMinutes ?? 90);
  const reportFile = F('runs', 'reports', `${new Date().toLocaleDateString('en-CA')}.md`);
  const reportBefore = fs.existsSync(reportFile) ? fs.statSync(reportFile).size : 0;
  const facts: RunFacts & { tools: number; seen: string } = { tools: 0, seen: '' };
  let err = '', errSeen = '';
  const handle = (line: string) => {
    line = line.trim(); if (!line) return;
    for (const ev of parseLine(id, line, facts)) { push(run, ev); if (ev.kind === 'text' || ev.kind === 'error') facts.seen += ` ${ev.text}`; if (ev.kind === 'error') errSeen += ` ${ev.text}`; }
  };
  const reading = (async () => {
    const dec = new TextDecoder(); let buf = '';
    for await (const chunk of proc.stdout as any) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); handle(line); }
    }
    handle(buf);
  })();
  const errDone = (async () => { err = await new Response(proc.stderr).text(); })();
  proc.exited.then(async (code) => {
    await Promise.race([Promise.all([reading, errDone]), Bun.sleep(3000)]); // the last output reaches the parser first
    for (const ev of flushFeed(id, facts)) { push(run, ev); facts.seen += ` ${ev.text}`; if (ev.kind === 'error') errSeen += ` ${ev.text}`; }
    Object.assign(run, { tools: facts.tools, endedAt: nowIso(), summary: facts.summary, turns: facts.turns, durationMs: facts.durationMs ?? (Date.now() - Date.parse(run.startedAt)) });
    Object.assign(run as any, { tokens: facts.tokens, costUsd: facts.costUsd, model: facts.model });
    if (facts.error && !run.error) run.error = facts.error;
    if (run.status === 'running') run.status = code === 0 && !run.error ? 'done' : 'failed';
    if (code !== 0 && !run.error) run.error = (redact(err).trim().split('\n').filter(Boolean).pop() || `${def.label} exited with code ${code}`).slice(0, 400);
    if (run.status === 'failed') push(run, { kind: 'error', text: run.error ?? 'Failed.' });
    if (run.status === 'done' && !facts.finished) push(run, { kind: 'done', text: run.summary ?? 'Finished.' });
    if (watchdog) { clearTimeout(watchdog); watchdog = null; }
    // the owner always gets a report line, also when the AI couldn't write one
    if (run.status === 'failed' || run.status === 'stopped') {
      // the AI's own words often mention "quota" or "429" (an ElevenLabs quota, a web page): only errors count, or the
      // last thing it said when that is a plain usage-limit message
      if (LIMIT_RE.test(`${errSeen} ${err} ${run.error ?? ''}`) || PLAIN_LIMIT_RE.test(facts.seen.slice(-400))) {
        // the AI may say when the limit resets ("resets 3:20pm", Codex: "Try again at 3:20 PM"): try again 5 minutes after that, else in an hour
        const m = `${facts.seen} ${err} ${run.summary ?? ''}`.match(/(?:resets?|try again)\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
        let wait = 60;
        if (m) {
          const d = new Date(); const h = Number(m[1]) % 12 + (m[3]!.toLowerCase() === 'pm' ? 12 : 0);
          d.setHours(h, Number(m[2] ?? 0) + 5, 0, 0); if (+d < Date.now()) d.setDate(d.getDate() + 1);
          wait = Math.max(5, Math.round((+d - Date.now()) / 60e3));
        }
        const at = scheduleRetry(wait);
        run.error = `${def.short}'s usage limit was reached.${at ? ` Trying again at ${hhmm(at)}.` : ' No more retries today.'}`;
        report(`${def.short} couldn't work: the usage limit of your ${keyUsed ? 'API key' : 'plan'} was reached. ${at ? `The dashboard tries again at ${hhmm(at)}.` : 'It tries again at the next scheduled run.'} Nothing is lost: the work waits.`);
      } else {
        report(`The ${def.short} run ${run.status === 'stopped' ? 'was stopped' : 'failed'}: ${run.error ?? 'unknown error'}. It is tried again at the next scheduled run. Details: dashboard → AI engine → Runs.`);
        if (run.status !== 'stopped') notify('failed', `The ${def.short} run failed: ${String(run.error ?? 'unknown error').slice(0, 300)}. It is tried again at the next scheduled run (dashboard: AI engine, Runs).`, { key: `run-failed:${String(run.error ?? '').slice(0, 40)}` });
      }
    } else if (!(fs.existsSync(reportFile) && fs.statSync(reportFile).size > reportBefore)) {
      report(`${def.short} finished but wrote no report. Its last words: ${run.summary ?? '(none)'}`);
    }
    logUsage({ service: 'claude', agent: id, kind: 'run', id: run.id, trigger: run.trigger, ok: run.status === 'done', status: run.status, turns: run.turns ?? 0, tools: facts.tools,
      durationSec: run.durationMs ? Math.round(run.durationMs / 1000) : undefined, tokens: (run as any).tokens, costUsd: (run as any).costUsd, auth: keyUsed ? 'api-key' : 'plan', ...(run.error ? { error: run.error } : {}) });
    save(run); current = null; statusCache = null; agentCache.delete(id);
    setTimeout(tick, 2000); // a render may now be waiting
  });
  return run;
}
/** Older name, kept for callers. */
export const startClaude = startAgent;

export function startRender(reel: string, trigger = 'worker'): Run {
  if (PREVIEW) throw new Error('This is the design preview: it never renders.');
  if (current) throw new Error('Something is already running. Wait or press Stop.');
  if (factoryBusy()) throw new Error('A factory run started outside the dashboard is still going.');
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(reel) || !fs.existsSync(F('reels', reel))) throw new Error('No such reel.');
  const quality = settings().automation?.quality ?? 'final';
  const run = newRun('render', trigger, reel);
  const proc = Bun.spawn(['node', 'factory/run.mjs', 'continue', reel, '--quality', quality], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe', env: childEnv() });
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
  const outDone = (async () => { out = await new Response(proc.stdout).text(); })();
  (async () => { await new Response(proc.stderr).text(); })();
  proc.exited.then(async (code) => {
    await Promise.race([outDone, Bun.sleep(5000)]); // the result JSON is the last thing the render prints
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
    else if (run.status === 'failed') {
      report(`The render of "${title}" failed: ${run.error}. ${AGENTS[agentId()].short} looks at it in the next run.`);
      // the worker retries a failed render once; the owner hears about the second failure
      if ((renderFails.get(reel) ?? []).filter((t) => Date.now() - t < 6 * 3600e3).length >= 2) notify('failed', `The render of "${title}" failed twice: ${String(run.error ?? '').slice(0, 300)}. ${AGENTS[agentId()].short} looks at it in the next run.`, { reel, key: `render-failed:${reel}` });
    }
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
        .find((j) => j.type === 'fix' && typeof j.reel === 'string' && ['queued', 'needs-claude'].includes(j.status) && readJson<any>(F('reels', j.reel, 'meta.json'), {}).status === 'changes-requested') : null;
      if (fix && selfCheck(`fix:${fix.reel}`, 'fix')) return; // its own 40-min window, apart from the reel's self-check
    }
    // 2. the scheduled Claude run
    const want = s.engine?.keepAwake !== false;
    keepAwake(!want ? 0 : current ? 2 : a.runner === 'dashboard' && a.enabled ? 1 : 0);
    if (a.runner !== 'dashboard' || !a.enabled || current || factoryBusy()) return;
    const st = readJson<any>(schedFile, {});
    const now = Date.now();
    if (st.retryAt && Date.parse(st.retryAt) <= now) { // after Claude's usage limit
      writeJson(schedFile, { ...st, retryAt: null });
      startClaude('retry').catch((e) => report(`The retry couldn't start: ${(e as Error).message}`));
      return;
    }
    // yesterday's slots too (a 23:00 slot seen at 00:10), and a slot missed while the laptop slept still runs once,
    // up to 11 h late (the next slot is 12 h after it)
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    const due = [...slots(yesterday), ...slots(new Date())].filter((d) => +d <= now && now - +d < 11 * 3600e3)
      .sort((a, b) => +b - +a).map((d) => d.toISOString()).slice(0, 1).find((k) => !(st.done ?? []).includes(k));
    if (!due) return;
    writeJson(schedFile, { ...st, done: [...(st.done ?? []), due].slice(-20), lastTriggerAt: nowIso() });
    startClaude('schedule').catch((e) => {
      const r = newRun('claude', 'schedule'); r.status = 'failed'; r.endedAt = nowIso(); r.error = (e as Error).message; save(r);
      push(r, { kind: 'error', text: r.error });
      // a missed login is often fixed within minutes (or by the owner): try again in 30 min, not 12 h later
      const at = /not (logged|signed) in/i.test(r.error ?? '') ? scheduleRetry(30) : null;
      report(`The scheduled run couldn't start: ${r.error}${at ? ` The dashboard tries again at ${hhmm(at)}.` : ''}`);
      const loggedOut = /not (logged|signed) in/i.test(r.error ?? '');
      notify(loggedOut ? 'login' : 'failed', `The scheduled run couldn't start: ${String(r.error ?? '').slice(0, 300)}.${loggedOut ? ' Log in to Claude again over SSH (deploy/DEPLOY.md, step 4).' : ''}${at ? ` It tries again at ${hhmm(at)}.` : ''}`, { key: loggedOut ? 'claude-logged-out' : `start-failed:${String(r.error ?? '').slice(0, 40)}` });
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
  const history = fs.readdirSync(DIR).filter((f) => f.endsWith('.json') && !NOT_RUNS.includes(f)).sort().reverse().slice(0, 25).map((f) => readJson<Run>(path.join(DIR, f), null as any)).filter(Boolean);
  const queued = fs.readdirSync(F('reels')).filter((d) => !d.startsWith('_') && readJson<any>(F('reels', d, 'meta.json'), {}).status === 'render-queued');
  return {
    current: current?.run ?? null,
    runner: a.runner ?? 'claude-app', enabled: !!a.enabled,
    nextRun: a.runner === 'dashboard' && a.enabled ? nextSlot()?.toISOString() ?? null : null,
    renderQueue: queued, factoryBusy: factoryBusy(), history,
    keepAwake: keepAwakeOn(), retryAt: readJson<any>(schedFile, {}).retryAt ?? null, paused,
    agent: agentId(), agentLogin: agentLogin, install,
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
