// The AI coding agents the reel factory can run on (owner, 11 Dec 2026: "any AI's login access"). ONE is used at a
// time: settings.engine.agent (default "claude"). Each agent runs headless in the project folder with the same
// factory prompt (prompts/factory-run.md), edits files and runs the factory's commands; the dashboard turns its
// output into the live feed.
//
// Per agent: how to find it, install it, check its login, sign in from the dashboard, run it, and read its output.
// Settings per agent: settings.engine.agents.<id> = { auth: 'account' | 'api-key', model?: string, access?: 'sandbox' | 'full' }.
// Claude keeps its older settings (engine.auth 'plan' | 'api-key', engine.model, engine.effort).
// CLI facts checked against each CLI's source and docs on 11 Dec 2026 (Codex 0.177, Gemini CLI 0.73,
// OpenCode 2.5 = @opencode/cli, Copilot CLI 1.0.124). Unknown output is never fatal: it shows as a log line.
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

export type AgentId = 'claude' | 'codex' | 'gemini' | 'antigravity' | 'opencode' | 'copilot';
export const AGENT_IDS: AgentId[] = ['claude', 'codex', 'gemini', 'antigravity', 'opencode', 'copilot'];

/** One line of the live feed, plus what a run learns about itself from the agent's output. */
export type FeedEv = { kind: 'info' | 'text' | 'tool' | 'log' | 'warn' | 'error' | 'done'; text: string };
export type RunFacts = { summary?: string; error?: string; turns?: number; durationMs?: number; tokens?: Record<string, number>; costUsd?: number; model?: string; finished?: boolean };

export type AgentDef = {
  id: AgentId;
  label: string;          // "ChatGPT (Codex CLI)"
  short: string;          // "Codex" (used in "Codex is working")
  vendor: string;
  npm: string;            // npm package ('' when it installs another way: see installCmd)
  /** Install command shown (and run) instead of npm, for CLIs that ship their own installer. */
  installCmd?: string;
  bin: string;            // program name
  /** How the account login works from the dashboard:
   *  'claude'  = the existing claude.ai link + code box
   *  'device'  = the CLI prints a link and a one-time code; the owner opens the link and types the code there
   *  'window'  = the CLI only signs in interactively: the dashboard opens a window on this computer */
  accountLogin: 'claude' | 'device' | 'window';
  accountName: string;
  /** Keys (names in .env.local) that API-key mode can use; the first saved one is passed to the agent. */
  keyEnv: string[];
  keyHelp: string;
  modelHelp: string;
  note: string;
};

export const AGENTS: Record<AgentId, AgentDef> = {
  claude: {
    id: 'claude', label: 'Claude Code', short: 'Claude', vendor: 'Anthropic', npm: '@anthropic-ai/claude-code', bin: 'claude',
    accountLogin: 'claude', accountName: 'Claude account (Pro or Max)', keyEnv: ['ANTHROPIC_API_KEY'],
    keyHelp: 'ANTHROPIC_API_KEY from console.anthropic.com (pay per use).', modelHelp: 'e.g. claude-opus-5-5, claude-sonnet-5-5',
    note: 'The factory was built and tested with Claude. Only Claude Code is fully kept away from .env.local.',
  },
  codex: {
    id: 'codex', label: 'ChatGPT (Codex CLI)', short: 'Codex', vendor: 'OpenAI', npm: '@openai/codex', bin: 'codex',
    accountLogin: 'device', accountName: 'ChatGPT account (Plus, Pro, Business)', keyEnv: ['OPENAI_API_KEY'],
    keyHelp: 'add OPENAI_API_KEY (platform.openai.com, pay per use) on the API keys page.', modelHelp: 'empty = Codex default, or a model name',
    note: "Uses your ChatGPT plan's Codex allowance. Runs in Codex's own sandbox (this folder, network on); choose Full access if the sandbox fails on this computer.",
  },
  gemini: {
    id: 'gemini', label: 'Google Gemini CLI', short: 'Gemini', vendor: 'Google', npm: '@google/gemini-cli', bin: 'gemini',
    accountLogin: 'window', accountName: 'Google account', keyEnv: ['GEMINI_API_KEY', 'GOOGLE_GEMINI_API_KEY'],
    keyHelp: 'add GEMINI_API_KEY (aistudio.google.com; the same key as the AI images) on the API keys page.', modelHelp: 'empty = auto; or pro, flash, or a full model name',
    note: 'A Google account login has a free daily allowance. Google sign-in opens a window on this computer once; on a server, use an API key.',
  },
  // Google's replacement for Gemini CLI on personal Google accounts (Google AI Pro / Ultra / free) since mid-2026:
  // Gemini CLI now answers those accounts "no longer supported for Gemini Code Assist for individuals". Facts from
  // antigravity.google/docs (cli/headless, cli/reference, install), read 15 Dec 2026.
  antigravity: {
    id: 'antigravity', label: 'Google Antigravity CLI (agy)', short: 'Antigravity', vendor: 'Google', npm: '', bin: 'agy',
    installCmd: 'irm https://antigravity.google/cli/install.ps1 | iex',
    accountLogin: 'window', accountName: 'Google account (Google AI Pro, Ultra or free)', keyEnv: ['GEMINI_API_KEY', 'GOOGLE_GEMINI_API_KEY'],
    keyHelp: 'add GEMINI_API_KEY (aistudio.google.com, the same key as the AI images) on the API keys page.', modelHelp: 'empty = your Antigravity default; or flash, pro, or a model name from "agy models"',
    note: "Google's own CLI for Gemini on a personal Google account: it uses your Google AI Pro plan, like the Gemini app. It signs in once (shared with the Antigravity app) and then runs headless.",
  },
  opencode: {
    id: 'opencode', label: 'OpenCode (any provider)', short: 'OpenCode', vendor: 'open source', npm: '@opencode/cli', bin: 'opencode',
    accountLogin: 'window', accountName: 'provider account (OpenCode asks which)',
    keyEnv: ['OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'DEEPSEEK_API_KEY'],
    keyHelp: 'save any provider key on the API keys page (OpenRouter, OpenAI, Anthropic, Gemini, Groq or DeepSeek) and set the model as provider/model.',
    modelHelp: 'provider/model, e.g. openrouter/deepseek/deepseek-chat',
    note: 'One agent for many providers, including local models. Set the model, or it uses its own default.',
  },
  copilot: {
    id: 'copilot', label: 'GitHub Copilot CLI', short: 'Copilot', vendor: 'GitHub', npm: '@github/copilot', bin: 'copilot',
    accountLogin: 'device', accountName: 'GitHub account with Copilot', keyEnv: ['COPILOT_GITHUB_TOKEN'],
    keyHelp: 'add COPILOT_GITHUB_TOKEN (a fine-grained GitHub token with the "Copilot Requests" permission) on the API keys page.', modelHelp: 'empty = Copilot default; or auto, or a model name',
    note: "Uses your Copilot plan's premium requests. Copilot has no sign-in check: after signing in here it shows as signed in.",
  },
};

// ------------------------------------------------------------------ finding the program
/** The program to start, as an argv prefix. On Windows npm installs a .cmd shim, which Bun can't start without a shell:
 *  read the shim and start what it points at (an .exe directly, a .js file with node). */
export function resolveBin(id: AgentId, custom?: string): string[] | null {
  if (custom && fs.existsSync(custom)) return /\.(c|m)?js$/i.test(custom) ? ['node', custom] : [custom];
  const w = Bun.which(AGENTS[id].bin, { PATH: process.env.PATH ?? process.env.Path ?? '' }) ?? (id === 'antigravity' ? agyHomeBin() : null);
  if (!w) return null;
  if (!/\.(cmd|bat)$/i.test(w)) return [w];
  try {
    const shim = fs.readFileSync(w, 'utf8');
    const targets = [...shim.matchAll(/"%~?dp0%\\([^"]+)"/gi)].map((m) => path.join(path.dirname(w), m[1]!)).filter((p) => !/\\node(\.exe)?$/i.test(p));
    const t = targets.reverse().find((p) => fs.existsSync(p));
    if (t) return /\.(c|m)?js$/i.test(t) ? ['node', t] : [t];
  } catch {}
  return null;
}

/** Where Google's installer puts agy, for a dashboard started before the install changed PATH. */
function agyHomeBin(): string | null {
  const c = process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'agy', 'bin', 'agy.exe')
    : path.join(os.homedir(), '.local', 'bin', 'agy');
  return fs.existsSync(c) ? c : null;
}

// ------------------------------------------------------------------ the adapter note for agents other than Claude Code
/** The factory prompt and skill were written for Claude Code. Other agents get this note in front of it. */
export function adapterNote(id: AgentId): string {
  if (id === 'claude') return '';
  return `<!-- Note from the dashboard for ${AGENTS[id].label} -->
You are ${AGENTS[id].label}, not Claude Code. The instructions below were written for Claude Code; use your own tools for the same jobs:
- "Skill X" or ".claude/skills/X/SKILL.md": there is no Skill tool. Open and read the file .claude/skills/X/SKILL.md yourself, then follow it.
- "Read / Glob / Grep / Edit / Write tools": use your own file tools (read, search, edit, write files). Run commands with your shell tool.
- Looking at images (stills, contact sheets, final-check images) is required: open each image file with your image-viewing tool and really look at it. If you cannot see images, say so in the report and do NOT approve renders or pass final checks.
- Never read, print or change .env.local, and never send its contents anywhere.

`;
}

// ------------------------------------------------------------------ usage-limit text (all agents)
export const LIMIT_RE = /usage limit|limit reached|limit will reset|rate.?limit|5-hour limit|weekly limit|overloaded|\b429\b|quota|RESOURCE_EXHAUSTED|too many requests|premium request|out of credits|insufficient.?(credits|balance|quota)/i;
/** A plain "you hit your usage limit" message, safe to look for in the AI's own words (no "quota" or "429"). */
export const PLAIN_LIMIT_RE = /usage limit|limit reached|limit will reset|5-hour limit|weekly limit|hit your (?:usage )?limit|resets? (?:at )?\d{1,2}(?::\d{2})?\s*(?:am|pm)/i;

// ------------------------------------------------------------------ status: commands to run, and what they mean
const HOME = os.homedir();
const ghome = () => process.env.GEMINI_CLI_HOME ? path.join(process.env.GEMINI_CLI_HOME, '.gemini') : path.join(HOME, '.gemini');
const chome = () => process.env.COPILOT_HOME || path.join(HOME, '.copilot');
const xhome = () => process.env.CODEX_HOME || path.join(HOME, '.codex');
const readJsonFile = (file: string): any => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
/** Which account an AI is signed in with (owner, 15 Dec 2026: "which AI account the factory uses: name or mail or id").
 *  Only the email / username and plan are read; tokens never leave this function. */
export function agentWho(id: AgentId, res: Res[] = []): { who?: string; plan?: string } {
  if (id === 'codex') {
    const tok = readJsonFile(path.join(xhome(), 'auth.json'))?.tokens?.id_token;
    if (typeof tok !== 'string') return {};
    try {
      const c = JSON.parse(Buffer.from(tok.split('.')[1] ?? '', 'base64url').toString('utf8'));
      const plan = c?.['https://api.openai.com/auth']?.chatgpt_plan_type;
      return { who: c?.email || c?.name || undefined, plan: plan ? `ChatGPT ${plan}` : undefined };
    } catch { return {}; }
  }
  if (id === 'gemini') { const a = readJsonFile(path.join(ghome(), 'google_accounts.json'))?.active; return typeof a === 'string' && a ? { who: a } : {}; }
  if (id === 'antigravity') { const m = `${res[1]?.out ?? ''}\n${res[1]?.err ?? ''}`.match(/Signed in as\s+(\S+?)(?:\s|\(|$)/i); return m ? { who: m[1] } : {}; }
  if (id === 'copilot') {
    const c = readJsonFile(path.join(chome(), 'config.json')), u = (c?.logged_in_users ?? c?.loggedInUsers)?.[0];
    const login = typeof u === 'string' ? u : u?.login ?? u?.user ?? u?.name;
    return login ? { who: `${login}${u?.host && !/github\.com/.test(u.host) ? ` (${u.host})` : ''}` } : {};
  }
  return {};
}
/** Where Gemini CLI keeps the Google sign-in. */
export const geminiCredsFile = () => path.join(ghome(), 'oauth_creds.json');

/** Short commands for the status check (run in a worker): [version, login status?]. */
export function agentCommands(id: AgentId, bin: string[]): string[][] {
  const v = [...bin, '--version'];
  if (id === 'codex') return [v, [...bin, 'login', 'status']];
  if (id === 'opencode') return [v, [...bin, 'auth', 'list', '--format', 'json']];
  if (id === 'antigravity') return [v, [...bin, 'login', '--status']]; // exits 0 when signed in, 1 when not
  return [v];
}
type Res = { code: number; out: string; err: string };
const firstVersion = (r?: Res) => (`${r?.out ?? ''} ${r?.err ?? ''}`.match(/\d+\.\d+\.\d+[\w.-]*/)?.[0]) ?? null;
/** Installed + signed in? `loggedIn` is true, false, or null when the CLI can't tell. */
export function readAgentStatus(id: AgentId, res: Res[]): { version: string | null; loggedIn: boolean | null; method?: string; error?: string; who?: string; plan?: string } {
  const st = readLogin(id, res);
  return st.loggedIn ? { ...st, ...agentWho(id, res) } : st;
}
function readLogin(id: AgentId, res: Res[]): { version: string | null; loggedIn: boolean | null; method?: string; error?: string } {
  const version = firstVersion(res[0]);
  if (id === 'codex') {
    const t = `${res[1]?.out ?? ''}\n${res[1]?.err ?? ''}`;
    if (/Logged in using ChatGPT/i.test(t)) return { version, loggedIn: true, method: 'ChatGPT account' };
    if (/API key configured/i.test(t)) return { version, loggedIn: true, method: 'API key saved in Codex' };
    if (/Not logged in/i.test(t) || res[1]?.code === 1) return { version, loggedIn: false };
    return { version, loggedIn: null, error: 'Could not read the login status.' };
  }
  if (id === 'gemini') {
    // no status command: the Google login is cached in ~/.gemini/oauth_creds.json
    const has = fs.existsSync(path.join(ghome(), 'oauth_creds.json'));
    let sel = ''; try { sel = JSON.parse(fs.readFileSync(path.join(ghome(), 'settings.json'), 'utf8'))?.security?.auth?.selectedType ?? ''; } catch {}
    return { version, loggedIn: has, method: has ? 'Google account' : sel || undefined };
  }
  if (id === 'antigravity') {
    const r = res[1];
    if (r?.code === 0) return { version, loggedIn: true, method: 'Google account' };
    if (r?.code === 1) return { version, loggedIn: false };
    return { version, loggedIn: null, error: 'Could not read the sign-in status.' };
  }
  if (id === 'opencode') {
    try {
      const list = JSON.parse(res[1]?.out || '[]');
      const names = (Array.isArray(list) ? list : []).map((x: any) => x?.name ?? x?.id).filter(Boolean);
      return { version, loggedIn: names.length > 0, method: names.length ? names.slice(0, 3).join(', ') : undefined };
    } catch { return { version, loggedIn: /No authenticated/i.test(res[1]?.out ?? '') ? false : null }; }
  }
  if (id === 'copilot') {
    // no status command: the sign-in is noted in ~/.copilot/config.json (the token itself sits in the OS key store)
    try {
      const c = JSON.parse(fs.readFileSync(path.join(chome(), 'config.json'), 'utf8'));
      const users = c?.logged_in_users ?? c?.loggedInUsers;
      if (Array.isArray(users) && users.length) return { version, loggedIn: true, method: 'GitHub account' };
      // "last_logged_in_user" stays after a sign-out: only the list of signed-in users counts
      if (Array.isArray(users) || c?.last_logged_in_user || c?.lastLoggedInUser) return { version, loggedIn: false };
    } catch {}
    return { version, loggedIn: null };
  }
  return { version, loggedIn: null };
}

// ------------------------------------------------------------------ sign-in and sign-out
export type LoginSpec = { mode: 'device' | 'window'; argv: string[]; message?: string; find?: (out: string) => { url?: string; code?: string }; logout?: string[]; logoutHelp?: string };
/** A link and a one-time code in the CLI's output ("Enter this one-time code", GitHub's XXXX-XXXX). */
const findDevice = (out: string) => {
  const url = out.match(/https:\/\/[^\s"'<>]+/g)?.find((u) => /device|login|auth/i.test(u));
  const code = out.match(/one-time code[^\n]*\n\s*([A-Z0-9]{3,6}-[A-Z0-9]{3,6}|[A-Z0-9]{6,10})\b/i)?.[1]
    ?? out.match(/\b([A-Z0-9]{4}-[A-Z0-9]{4,5})\b/)?.[1];
  return { url, code };
};
/** Opens a console window on this computer that runs the CLI (Windows); the dashboard waits until it closes. */
function windowArgv(bin: string[], args: string[], title: string): string[] {
  if (process.platform !== 'win32') throw new Error(`${title}: this sign-in needs a window on the computer itself. On a server, use an API key instead.`);
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const list = [...bin.slice(1), ...args].map((a) => q(/\s/.test(a) ? `"${a}"` : a)).join(',');
  return ['powershell', '-NoProfile', '-Command', `$Host.UI.RawUI.WindowTitle = ${q(title)}; Start-Process -FilePath ${q(bin[0]!)}${list ? ` -ArgumentList @(${list})` : ''} -Wait`];
}
const nodeRm = (file: string) => ['node', '-e', `require('fs').rmSync(${JSON.stringify(file)}, { force: true })`];

export function loginSpec(id: AgentId, bin: string[], _root: string): LoginSpec {
  if (id === 'codex') return { mode: 'device', argv: [...bin, 'login', '--device-auth'], find: findDevice, logout: [...bin, 'logout'] };
  if (id === 'copilot') return { mode: 'device', argv: [...bin, 'login', '--device-code'], find: findDevice,
    logoutHelp: 'Copilot signs out only inside its own window: run `copilot`, then type /logout.' };
  if (id === 'gemini') return { mode: 'window', argv: windowArgv(bin, [], 'Gemini sign-in'),
    message: 'A Gemini window is open on this computer: choose "Login with Google", sign in in the browser, then close the window.',
    logout: nodeRm(path.join(ghome(), 'oauth_creds.json')) };
  if (id === 'antigravity') return { mode: 'window', argv: windowArgv(bin, ['login'], 'Antigravity sign-in'),
    message: 'An Antigravity window is open on this computer: sign in with your Google account in the browser that opens (the one with Google AI Pro), then close the window.',
    logout: [...bin, 'logout'] };
  if (id === 'opencode') return { mode: 'window', argv: windowArgv(bin, ['auth', 'login'], 'OpenCode sign-in'),
    message: 'An OpenCode window is open on this computer: pick your provider, sign in, then close the window.',
    logoutHelp: 'Run `opencode auth logout <provider>` in a terminal.' };
  throw new Error('Claude uses its own sign-in.');
}

// ------------------------------------------------------------------ how to run each agent headless
// ------------------------------------------------------------------ Gemini: is this Google account allowed to use Gemini CLI?
// Signing in only saves ~/.gemini/oauth_creds.json. Gemini then asks Google which plan the account may use (Code Assist
// "setupUser"). A work or school (Google Workspace) account gets no free / Google AI Pro plan there and needs a Google
// Cloud project (GOOGLE_CLOUD_PROJECT); without it every run fails right after a "successful" sign-in (owner, 15 Dec 2026).
// So after a sign-in, and on "Check again", the dashboard asks Gemini one tiny question and reads the answer.

/** A Google Cloud project ID as Gemini wants it: letters first, 6–30 of a-z 0-9 -, not the numeric project number. */
export function geminiProjectError(p: unknown): string | null {
  if (p === undefined || p === '') return null;
  if (typeof p !== 'string') return 'The Google Cloud project must be text.';
  if (/^\d+$/.test(p)) return 'Enter the project ID (like my-project-123), not the project number.';
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(p)) return 'A Google Cloud project ID is 6–30 small letters, digits or dashes, starting with a letter.';
  return null;
}
/** Environment for a Gemini run on the Google login (with the owner's Cloud project, when one is set). */
export function geminiAccountEnv(env: Record<string, string | undefined>, project?: string) {
  env.GOOGLE_GENAI_USE_GCA = 'true';
  delete env.GOOGLE_CLOUD_PROJECT; delete env.GOOGLE_CLOUD_PROJECT_ID;
  if (project) env.GOOGLE_CLOUD_PROJECT = project;
  return env;
}
/** The account check: one tiny prompt, plain JSON out. Uses the account's own allowance (no money). */
export const geminiCheckArgv = (bin: string[]) => [...bin, '-p', 'Reply with the single word OK.', '--output-format', 'json'];

export type AccountCheck = { ok: boolean | null; problem?: string; message?: string; fix?: string; link?: string };
const firstLink = (t: string) => t.match(/https:\/\/[^\s"'<>)\]]+/)?.[0];
/** Gemini CLI's account errors, in plain words with what to do. Null when the text holds none of them. */
export function geminiAccountError(text: string): AccountCheck | null {
  const t = text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
  if (/Invalid Google Cloud Project ID/i.test(t)) return { ok: false, problem: 'project-number',
    message: 'The Google Cloud project is set to a project number.', fix: 'Enter the project ID instead (letters, like my-project-123). It is on the Google Cloud console home page.' };
  if (/requires setting the GOOGLE_CLOUD_PROJECT/i.test(t)) return { ok: false, problem: 'project-needed',
    message: 'Google accepted the sign-in, but this account has no Gemini plan of its own. This happens with work or school (Google Workspace) accounts.',
    fix: 'Sign out and sign in again with the personal Google account (…@gmail.com) that has Gemini / Google AI Pro. Or, for a work or school account, enter a Google Cloud project ID below. Or switch to "API key".',
    link: 'https://geminicli.com/docs/get-started/authentication/#set-gcp' };
  // Google ended Gemini CLI's personal-account sign-in (free / Google AI Pro) in Dec 2026: every personal Google
  // account now gets this answer, so signing in again or with another Gmail cannot fix it (seen 15 Dec 2026, CLI 0.73.0)
  if (/no longer supported for Gemini Code Assist for individuals|migrate to the Antigravity/i.test(t)) return { ok: false, problem: 'personal-login-ended',
    message: 'Google no longer lets Gemini CLI run on a personal Google account (free or Google AI Pro). It moved that to its Antigravity apps. This is not a ban, and signing in again will not change it.',
    fix: 'Choose "Google Antigravity CLI" on this page instead: it is Google\'s replacement and runs on your Google AI Pro plan with the same Google sign-in. Or switch Gemini to "API key" (aistudio.google.com).',
    link: 'https://geminicli.com/docs/get-started/authentication/' };
  if (/If you are using a Google Cloud or Enterprise account/i.test(t) || /not eligible|ineligible/i.test(t)) {
    const reason = t.split(/If you are using a Google Cloud or Enterprise account/i)[0]!.split('\n').map((l) => l.trim()).filter((l) => l && !/^\s*at\s/.test(l) && !/^[{}[\]]/.test(l)).pop()?.replace(/^(Error|IneligibleTierError):\s*/, '').slice(0, 300);
    const workspace = /workspace|dasher|organi[sz]ation|administrator/i.test(t);
    return { ok: false, problem: 'not-eligible',
      message: `Google says this account cannot use Gemini CLI${reason ? `: “${reason}”` : '.'}`,
      fix: workspace
        ? 'This is a work or school (Google Workspace) account. Sign in with the personal Google account (…@gmail.com) that has Gemini / Google AI Pro, or enter a Google Cloud project ID below, or switch to "API key".'
        : 'Sign in with another Google account (the one with Gemini / Google AI Pro), or switch to "API key".',
      link: firstLink(t) };
  }
  if (/VALIDATION_REQUIRED|verify your account|account validation/i.test(t)) return { ok: false, problem: 'verify',
    message: 'Google wants you to confirm this account before Gemini can use it.', fix: 'Open the link, confirm the account, then press Check again.', link: firstLink(t) };
  if (/invalid_grant|token has been expired or revoked|re-?authenticate|reauth/i.test(t)) return { ok: false, problem: 'expired',
    message: 'The Google sign-in has expired.', fix: 'Sign out, then sign in to Gemini again.' };
  if (/Please set an Auth method/i.test(t)) return { ok: false, problem: 'no-auth',
    message: 'Gemini has no sign-in method saved.', fix: 'Sign in to Gemini again and choose "Sign in with Google".' };
  if (/PERMISSION_DENIED|cloudaicompanion|Gemini for Google Cloud API|has not been used in project/i.test(t)) return { ok: false, problem: 'project-api',
    message: 'The Google Cloud project does not allow Gemini yet.', fix: 'In the Google Cloud console, turn on the "Gemini for Google Cloud API" for this project (and give your account access), then press Check again.', link: firstLink(t) };
  if (/RESOURCE_EXHAUSTED|\b429\b|quota|rate limit/i.test(t)) return { ok: true, problem: 'limit',
    message: 'The account works, but its Gemini limit is used up for now. It resets on its own.' };
  return null;
}
/** Reads the account check's answer: ok, a known problem, or the last line of an unknown error. */
export function readGeminiCheck(r: { code: number; out: string; err: string }): AccountCheck {
  const all = `${r.out}\n${r.err}`;
  const known = geminiAccountError(all);
  if (known) return known;
  let resp: any = null; try { resp = JSON.parse(r.out.slice(r.out.indexOf('{'))); } catch {}
  if (r.code === 0 && (resp?.response !== undefined || /\bOK\b/.test(r.out))) return { ok: true };
  if (r.code === -1 && /timed out/.test(r.err)) return { ok: null, message: 'Gemini did not answer in time. Press Check again.' };
  const msg = resp?.error?.message ?? all.split('\n').map((l) => l.trim()).filter((l) => l && !/^\s*at\s/.test(l)).pop();
  return { ok: false, problem: 'unknown', message: `Gemini could not use this account: ${String(msg ?? `exit code ${r.code}`).slice(0, 300)}`, fix: 'Press Check again. If it stays, sign out and sign in again, or switch to "API key".' };
}

export type RunOpts = { bin: string[]; prompt: string; model?: string; key: { name: string; value: string } | null; root: string; env: Record<string, string | undefined>; access?: 'sandbox' | 'full'; project?: string };
export function runSpec(id: AgentId, o: RunOpts): { argv: string[]; stdin?: string; how: string; model?: string } {
  const m = o.model;
  if (id === 'codex') {
    if (o.key) o.env.CODEX_API_KEY = o.key.value; // an API key for this one run (the saved login is not touched)
    const access = o.access === 'full' ? ['--dangerously-bypass-approvals-and-sandbox'] : ['--sandbox', 'workspace-write', '-c', 'sandbox_workspace_write.network_access=true'];
    return { argv: [...o.bin, 'exec', '--json', '--skip-git-repo-check', ...access, ...(m ? ['-m', m] : []), '-c', 'model_reasoning_effort="high"', '-'],
      stdin: o.prompt, how: `${o.access === 'full' ? 'full access' : 'sandbox'} · effort high`, model: m };
  }
  if (id === 'gemini') {
    if (o.key) o.env.GEMINI_API_KEY = o.key.value; else geminiAccountEnv(o.env, o.project); // the Google login (+ Cloud project)
    o.env.GEMINI_CLI_TRUST_WORKSPACE = 'true';
    return { argv: [...o.bin, '--output-format', 'stream-json', '--approval-mode', 'yolo', ...(m ? ['-m', m] : [])], stdin: o.prompt, how: 'auto-approve', model: m };
  }
  if (id === 'antigravity') {
    // the long factory prompt goes in on stdin as one stream-json user event; the live feed comes back as stream-json
    // (cli/headless docs). An API key needs modelProvider "gemini" for this run only (--settings is never saved).
    if (o.key) o.env.GEMINI_API_KEY = o.key.value;
    return { argv: [...o.bin, '--input-format', 'stream-json', '--output-format', 'stream-json', '--dangerously-skip-permissions',
      ...(o.key ? ['--settings', '{"modelProvider":"gemini"}'] : []), ...(m ? ['--model', m] : []), '--effort', 'high'],
      stdin: JSON.stringify({ event: 'user', message: { content: o.prompt } }) + '\n', how: 'auto-approve · effort high', model: m };
  }
  if (id === 'opencode') return { argv: [...o.bin, 'run', '--format', 'json', '--auto', ...(m ? ['-m', m] : [])], stdin: o.prompt, how: 'auto-approve', model: m };
  if (id === 'copilot') {
    if (o.key) o.env.COPILOT_GITHUB_TOKEN = o.key.value;
    return { argv: [...o.bin, '--allow-all', '--no-ask-user', '--no-auto-update', '--output-format', 'json', '--deny-tool', 'read(.env.local)',
      ...(m ? ['--model', m] : []), '--effort', 'high'], stdin: o.prompt, how: 'allow all tools · effort high', model: m };
  }
  throw new Error('Claude is started by the engine itself.');
}

// ------------------------------------------------------------------ the live feed: one line of output → feed events
const ROOT_FOR_PATHS = path.resolve(import.meta.dir, '..', '..');
const rel = (p: unknown) => { const s = String(p ?? ''); return (path.isAbsolute(s) ? path.relative(ROOT_FOR_PATHS, s) : s) || s; };
const short = (s: unknown, n = 220) => String(s ?? '').split('\n')[0]!.slice(0, n);
const lastLine = (s: string) => s.trim().split('\n').map((l) => l.trim()).filter(Boolean).pop()?.slice(0, 400);
type Facts = RunFacts & { tools: number; _buf?: string };
const addTokens = (f: Facts, t: Record<string, number | undefined>) => { f.tokens = f.tokens ?? {}; for (const [k, v] of Object.entries(t)) if (typeof v === 'number') f.tokens[k] = (f.tokens[k] ?? 0) + v; };
/** Streamed text pieces are collected and shown as one line when something else happens. */
function flushText(f: Facts): FeedEv[] {
  const t = (f._buf ?? '').trim(); f._buf = '';
  if (!t) return [];
  f.summary = lastLine(t);
  return [{ kind: 'text', text: t }];
}
/** Text still waiting when the run ends. */
export function flushFeed(_id: AgentId, f: RunFacts): FeedEv[] { return flushText(f as Facts); }

/** Claude Code's stream-json (unchanged from the first engine). */
function describeClaudeTool(name: string, input: any): string {
  if (!input) return name;
  if (name === 'Bash') return `$ ${short(input.command)}`;
  if (['Read', 'Write', 'Edit'].includes(name)) return `${name} ${rel(input.file_path)}`;
  if (name === 'Glob' || name === 'Grep') return `${name} ${input.pattern ?? ''}`;
  if (name === 'Skill') return `Skill ${input.skill ?? ''}`;
  return name;
}
function parseClaude(ev: any, f: Facts): FeedEv[] {
  const out: FeedEv[] = [];
  if (ev.type === 'system' && ev.subtype === 'init') out.push({ kind: 'info', text: `Model ${ev.model ?? '?'} · working in ${path.basename(ev.cwd ?? ROOT_FOR_PATHS)}` });
  else if (ev.type === 'assistant') for (const c of ev.message?.content ?? []) {
    if (c.type === 'text' && c.text?.trim()) out.push({ kind: 'text', text: c.text.trim() });
    else if (c.type === 'tool_use') { f.tools++; out.push({ kind: 'tool', text: describeClaudeTool(c.name, c.input) }); }
  }
  else if (ev.type === 'user') for (const c of ev.message?.content ?? []) {
    if (c.type === 'tool_result' && c.is_error) out.push({ kind: 'warn', text: (Array.isArray(c.content) ? c.content.map((x: any) => x.text ?? '').join(' ') : String(c.content ?? '')).slice(0, 400) });
  }
  else if (ev.type === 'result') {
    f.summary = String(ev.result ?? '').trim().split('\n').filter(Boolean).pop()?.slice(0, 400);
    f.turns = ev.num_turns; f.durationMs = ev.duration_ms;
    const u = ev.usage ?? {};
    f.tokens = { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
    f.costUsd = typeof ev.total_cost_usd === 'number' ? +ev.total_cost_usd.toFixed(4) : undefined;
    f.model = ev.modelUsage ? Object.keys(ev.modelUsage).join(', ') : undefined;
    if (ev.is_error || ev.subtype !== 'success') f.error = `Claude stopped: ${ev.subtype ?? 'error'}`;
    f.finished = true;
    out.push({ kind: ev.is_error ? 'error' : 'done', text: f.error ?? f.summary ?? 'Finished.' });
  }
  return out;
}

/** Codex `exec --json`: thread / turn / item events. */
function parseCodex(ev: any, f: Facts): FeedEv[] {
  const it = ev.item ?? {};
  if (ev.type === 'thread.started') return [{ kind: 'info', text: 'Codex session started' }];
  if (ev.type === 'item.started' && it.type === 'command_execution') { f.tools++; return [{ kind: 'tool', text: `$ ${short(it.command)}` }]; }
  if (ev.type === 'item.completed') {
    if (it.type === 'agent_message' && String(it.text ?? '').trim()) { f.summary = lastLine(it.text); return [{ kind: 'text', text: it.text.trim() }]; }
    if (it.type === 'command_execution' && (it.status === 'failed' || it.status === 'declined' || (typeof it.exit_code === 'number' && it.exit_code !== 0)))
      return [{ kind: 'warn', text: `${short(it.command, 120)} → ${it.status === 'declined' ? 'not allowed' : `exit ${it.exit_code ?? '?'}`}: ${lastLine(String(it.aggregated_output ?? '')) ?? ''}`.slice(0, 400) }];
    if (it.type === 'file_change') { f.tools++; return [{ kind: 'tool', text: `Edit ${(it.changes ?? []).map((c: any) => `${rel(c.path)}${c.kind === 'add' ? ' (new)' : c.kind === 'delete' ? ' (deleted)' : ''}`).join(', ')}` }]; }
    if (it.type === 'mcp_tool_call') { f.tools++; return [{ kind: it.error ? 'warn' : 'tool', text: `${it.server ?? ''}.${it.tool ?? ''}${it.error ? `: ${it.error.message}` : ''}` }]; }
    if (it.type === 'web_search') { f.tools++; return [{ kind: 'tool', text: `Web search: ${short(it.query)}` }]; }
    if (it.type === 'error') return [{ kind: 'warn', text: String(it.message ?? '').slice(0, 400) }];
    return [];
  }
  if (ev.type === 'turn.completed') {
    f.turns = (f.turns ?? 0) + 1;
    const u = ev.usage ?? {};
    addTokens(f, { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cached_input_tokens, cacheWrite: u.cache_write_input_tokens, reasoning: u.reasoning_output_tokens });
    return [];
  }
  if (ev.type === 'turn.failed' || ev.type === 'error') {
    const msg = String(ev.error?.message ?? ev.message ?? 'Codex stopped with an error').slice(0, 400);
    if (ev.type === 'turn.failed' || !/reconnect|retrying/i.test(msg)) f.error = msg;
    return [{ kind: ev.type === 'error' && /reconnect|retrying/i.test(msg) ? 'warn' : 'error', text: msg }];
  }
  return [];
}

/** Gemini CLI `--output-format stream-json`: init / message / tool_use / tool_result / error / result. */
const describeGeminiTool = (name: string, p: any) => {
  if (/shell/i.test(name)) return `$ ${short(p?.command)}`;
  const file = p?.file_path ?? p?.absolute_path ?? p?.path ?? p?.dir_path;
  if (file) return `${name} ${rel(file)}`;
  if (p?.pattern) return `${name} ${p.pattern}`;
  return name;
};
function parseGemini(ev: any, f: Facts): FeedEv[] {
  if (ev.type === 'message') {
    if (ev.role !== 'assistant') return [];
    if (ev.delta) { f._buf = (f._buf ?? '') + String(ev.content ?? ''); return []; }
    return [...flushText(f), ...(String(ev.content ?? '').trim() ? [{ kind: 'text' as const, text: String(ev.content).trim() }] : [])];
  }
  const out = flushText(f);
  if (ev.type === 'init') { f.model = ev.model; out.push({ kind: 'info', text: `Model ${ev.model ?? '?'}` }); }
  else if (ev.type === 'tool_use') { f.tools++; out.push({ kind: 'tool', text: describeGeminiTool(String(ev.tool_name ?? 'tool'), ev.parameters) }); }
  else if (ev.type === 'tool_result' && ev.status === 'error') out.push({ kind: 'warn', text: String(ev.error?.message ?? ev.output ?? 'tool failed').slice(0, 400) });
  else if (ev.type === 'error') {
    const msg = String(ev.message ?? 'error').slice(0, 400);
    if (ev.severity !== 'warning') f.error = msg;
    out.push({ kind: ev.severity === 'warning' ? 'warn' : 'error', text: msg });
  }
  else if (ev.type === 'result') {
    const st = ev.stats ?? {};
    addTokens(f, { input: st.input_tokens, output: st.output_tokens, cacheRead: st.cached });
    if (typeof st.duration_ms === 'number') f.durationMs = st.duration_ms;
    if (st.models) f.model = Object.keys(st.models).join(', ') || f.model;
    if (ev.status === 'error') f.error = String(ev.error?.message ?? 'Gemini stopped with an error').slice(0, 400);
  }
  return out;
}

/** Antigravity CLI `--output-format stream-json`: init / step_update (agent_response text, tool steps) / result. */
const describeAgyTool = (name: string, p: any) => {
  if (/run_command|shell|terminal/i.test(name)) return `$ ${short(p?.CommandLine ?? p?.command)}`;
  const file = p?.TargetFile ?? p?.AbsolutePath ?? p?.Path ?? p?.file_path ?? p?.path ?? p?.FilePath;
  return file ? `${name} ${rel(file)}` : name;
};
function parseAntigravity(ev: any, f: Facts): FeedEv[] {
  if (ev.event === 'init') { const i = ev.init ?? {}; if (i.model) f.model = i.model; return [{ kind: 'info', text: `Antigravity session started${i.model ? ` · model ${i.model}` : ''}${i.permission_mode ? ` · ${i.permission_mode}` : ''}` }]; }
  if (ev.event === 'step_update') {
    const s = ev.step_update ?? {};
    if (s.step_type === 'agent_response') {
      f._buf = (f._buf ?? '') + String(s.text_delta ?? '');
      return s.state === 'DONE' ? flushText(f) : [];
    }
    if (s.step_type === 'tool' && s.state === 'DONE') {
      const out = flushText(f); const t = s.tool_info ?? {}; f.tools++;
      out.push({ kind: 'tool', text: describeAgyTool(String(t.name ?? s.tool_name ?? 'tool'), t.parameters) });
      if (t.error) out.push({ kind: 'warn', text: String(t.error.message ?? t.error.type ?? 'tool failed').slice(0, 400) });
      return out;
    }
    return [];
  }
  if (ev.event === 'result') {
    const r = ev.result ?? {}, u = r.usage ?? {}, out = flushText(f);
    addTokens(f, { input: u.input_tokens, output: u.output_tokens, reasoning: u.thinking_tokens, cacheRead: u.cache_read_tokens });
    if (typeof r.duration_seconds === 'number') f.durationMs = Math.round(r.duration_seconds * 1000);
    if (typeof r.num_turns === 'number') f.turns = r.num_turns;
    if (r.response && !f.summary) f.summary = lastLine(String(r.response));
    if (r.status && r.status !== 'SUCCESS') { f.error = String(r.error ?? `Antigravity stopped (${r.status})`).slice(0, 400); out.push({ kind: 'error', text: f.error }); }
    f.finished = true; // one turn: the run is complete (stdin may still be open)
    return out;
  }
  return [];
}

/** OpenCode `run --format json`: text / tool_use / step_finish / error / retry. */
function parseOpencode(ev: any, f: Facts): FeedEv[] {
  const part = ev.part ?? {};
  if (ev.type === 'text') { f._buf = (f._buf ?? '') + String(part.text ?? ''); return part.time?.end ? flushText(f) : []; }
  if (ev.type === 'reasoning') return [];
  const out = flushText(f);
  if (ev.type === 'tool_use') {
    const st = part.state ?? {}, inp = st.input ?? {}, tool = String(part.tool ?? 'tool');
    f.tools++;
    out.push({ kind: 'tool', text: /bash|shell/i.test(tool) ? `$ ${short(inp.command)}` : inp.filePath || inp.file_path || inp.path ? `${tool} ${rel(inp.filePath ?? inp.file_path ?? inp.path)}` : st.title ? `${tool}: ${short(st.title, 160)}` : tool });
    if (st.status === 'error') out.push({ kind: 'warn', text: String(st.error ?? 'tool failed').slice(0, 400) });
  } else if (ev.type === 'step_finish') {
    f.turns = (f.turns ?? 0) + 1;
    const t = part.tokens ?? {};
    addTokens(f, { input: t.input, output: t.output, reasoning: t.reasoning, cacheRead: t.cache?.read, cacheWrite: t.cache?.write });
    if (typeof part.cost === 'number') f.costUsd = +((f.costUsd ?? 0) + part.cost).toFixed(4);
  } else if (ev.type === 'error') {
    f.error = String(ev.error?.message ?? ev.error?.data?.message ?? ev.error?.type ?? 'error').slice(0, 400);
    out.push({ kind: 'error', text: f.error });
  } else if (ev.type === 'retry') out.push({ kind: 'warn', text: `Retrying (${ev.attempt ?? '?'}): ${String(ev.error?.message ?? ev.error ?? '').slice(0, 300)}` });
  return out;
}

/** Copilot CLI `--output-format json` (not officially documented: read defensively). */
function parseCopilot(ev: any, f: Facts): FeedEv[] {
  const d = ev.data ?? {};
  if (ev.type === 'assistant.message_delta' || ev.type === 'assistant.reasoning_delta') return [];
  if (ev.type === 'assistant.message') {
    const t = String(d.content ?? '').trim();
    if (!t) return [];
    f.summary = lastLine(t); return [{ kind: 'text', text: t }];
  }
  if (ev.type === 'assistant.turn_end') { f.turns = (f.turns ?? 0) + 1; return []; }
  if (ev.type === 'tool.execution_start') {
    f.tools++;
    const a = d.arguments ?? {}, n = String(d.toolName ?? 'tool');
    return [{ kind: 'tool', text: /bash|shell|powershell/i.test(n) ? `$ ${short(a.command)}` : a.path || a.file_path ? `${n} ${rel(a.path ?? a.file_path)}` : n }];
  }
  if (ev.type === 'tool.execution_complete' && d.success === false) return [{ kind: 'warn', text: String(d.error?.message ?? 'tool failed').slice(0, 400) }];
  if (ev.type === 'result') {
    if (typeof ev.usage?.sessionDurationMs === 'number') f.durationMs = ev.usage.sessionDurationMs;
    if (typeof ev.exitCode === 'number' && ev.exitCode !== 0) f.error = f.error ?? `Copilot stopped (exit ${ev.exitCode})`;
    return [];
  }
  if (ev.type === 'error' || /error$/.test(String(ev.type ?? ''))) {
    const msg = String(d.message ?? ev.message ?? ev.error?.message ?? 'error').slice(0, 400);
    f.error = msg; return [{ kind: 'error', text: msg }];
  }
  return [];
}

/** One line of an agent's stdout → feed events (and facts about the run). Lines that are not JSON show as log lines. */
export function parseLine(id: AgentId, line: string, f: RunFacts & { tools: number }): FeedEv[] {
  let ev: any;
  try { ev = JSON.parse(line); } catch { return id === 'claude' ? [] : [{ kind: 'log', text: line.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').slice(0, 300) }]; }
  if (!ev || typeof ev !== 'object') return [];
  const fx = f as Facts;
  if (id === 'claude') return parseClaude(ev, fx);
  if (id === 'codex') return parseCodex(ev, fx);
  if (id === 'gemini') return parseGemini(ev, fx);
  if (id === 'antigravity') return parseAntigravity(ev, fx);
  if (id === 'opencode') return parseOpencode(ev, fx);
  return parseCopilot(ev, fx);
}
