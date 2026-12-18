// Top Grills Reel Factory dashboard server (local only).
// Run from D:\AI Video:  bun factory/dashboard/server.ts      → http://localhost:4321
// - Serves the React dashboard (Bun bundles index.html + app.tsx on the fly).
// - JSON API over the factory files (settings, topics, brand facts, reels, queue, runs, styles).
// - API keys live in D:\AI Video\.env.local. They are never sent to the browser in full (masked to the last 4).
// - Binds to 127.0.0.1 and rejects state-changing requests from other origins.
import path from 'node:path';
import fs from 'node:fs';
import dashboard from './index.html';
import * as auth from './auth';
import { logUsage } from '../../scripts/usage_log.mjs';
import { logsApi } from './logs';
import { musicUse, musicFamily } from '../../scripts/variety.mjs';
import { omniCost, OMNI_DEFAULTS } from '../omni.mjs';
import { elevenCost, ELEVEN_VIDEO_DEFAULTS } from '../eleven-video.mjs';
import { send as sendNotice } from '../notify.mjs';
import { dbStatus, startDbSync, syncDb } from './db';
import { wantsPictures, pickPictures, pictureDrawer, DRAWERS } from '../picture-clips.mjs';
import { agentId, agentKeyName, childEnv, agentLogout, agentStatus, allAgentStatus, cancelAgentLogin, cancelLogin, claudeStatus, claudeStatusNow, engineState, feed, installAgent, loginState, logout, pauseFactory, resumeFactory, startAgentLogin, startClaude, startLogin, startRender, stopRun, submitLoginCode } from './engine';
import { AGENTS, AGENT_IDS, geminiProjectError, type AgentId } from './agents';
import { reelListView } from './reel-lists';

const ROOT = path.resolve(import.meta.dir, '..', '..'); // D:\AI Video
const F = (...p: string[]) => path.join(ROOT, 'factory', ...p);
const ENV = path.join(ROOT, '.env.local');
const PORT = Number(process.env.DASHBOARD_PORT ?? 4321);
// on a server behind nginx the dashboard is opened at its own address: DASHBOARD_ORIGINS=https://factory.example.com (comma list)
const ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, ...(process.env.DASHBOARD_ORIGINS ?? '').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)]);

// ------------------------------------------------------------------ helpers
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const bad = (msg: string, status = 400) => json({ error: msg }, status);
const readJson = <T = any>(p: string, fallback: T): T => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } };
/** Queue files, oldest first. A "New reel" job whose reel has moved past the script (or was deleted) is finished:
 *  its file is removed so it stops showing as "Writing script" forever (owner, 5 Dec 2026). */
function queueFiles(): string[] {
  if (!fs.existsSync(F('queue'))) return [];
  return fs.readdirSync(F('queue')).filter((f) => f.endsWith('.json')).sort().filter((f) => {
    const j = readJson<any>(F('queue', f), {});
    // a finished job (the factory marks it "done") is history, not waiting: it moves to queue/done (owner, 11 Dec 2026)
    if (j.status === 'done') {
      try { fs.mkdirSync(F('queue', 'done'), { recursive: true }); fs.renameSync(F('queue', f), F('queue', 'done', f)); } catch {}
      return false;
    }
    if (j.type === 'reel' && j.reel && j.status === 'needs-script') {
      const st = readJson<any>(F('reels', j.reel, 'meta.json'), null)?.status;
      if (!st || st !== 'needs-script') { try { fs.unlinkSync(F('queue', f)); } catch {} return false; }
    }
    return true;
  });
}
/** Queue jobs for the dashboard, with the reel's title so the owner sees names, not folder ids. */
function queueJobs() {
  return queueFiles().map((f) => {
    const j = readJson<any>(F('queue', f), {});
    const reelTitle = j.reel ? readJson<any>(F('reels', j.reel, 'meta.json'), null)?.title : undefined;
    return { file: f, ...j, ...(reelTitle ? { reelTitle } : {}) };
  });
}
function writeJson(p: string, data: unknown) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}-${Math.random().toString(36).slice(2, 8)}.tmp`; // own name: the runner writes the same files
  // keep the file's own line endings (a CRLF file saved as LF shows every line as changed in git)
  let crlf = false; try { crlf = fs.readFileSync(p, 'utf8').slice(0, 4096).includes('\r\n'); } catch {}
  const text = JSON.stringify(data, null, 2) + '\n';
  fs.writeFileSync(tmp, crlf ? text.replace(/\n/g, '\r\n') : text);
  try { fs.renameSync(tmp, p); } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
}
const isObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
function deepMerge(a: any, b: any): any {
  const o = { ...(a ?? {}) };
  for (const k of Object.keys(b ?? {})) o[k] = isObj(b[k]) && isObj(a?.[k]) ? deepMerge(a[k], b[k]) : b[k];
  return o;
}
/** Plain-English problem with a settings object, or null when it is fine. */
function checkSettings(s: any): string | null {
  const a = s.automation ?? {}, v = s.voice ?? {}, L = s.logo ?? {}, va = s.variety ?? {}, au = s.audio ?? {};
  const num = (x: any, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
  if (typeof a.enabled !== 'boolean') return '"Automation on" must be on or off.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(a.runTime ?? ''))) return 'Run time must look like 01:00.';
  if (!['daily', 'every-2-days', 'every-3-days', 'weekly'].includes(a.frequency)) return 'Unknown "how often" value.';
  if (!['final', 'draft'].includes(a.quality)) return 'Render quality must be Final or Draft.';
  if (a.runner !== undefined && !['claude-app', 'dashboard'].includes(a.runner)) return 'Unknown schedule runner.';
  if (!['manual-website', 'api'].includes(v.mode)) return 'Unknown voice mode.';
  if (v.minCreditsToRun !== undefined && !num(v.minCreditsToRun, 0, 1e7)) return 'Credits limit must be 0 or more.';
  if (v.pick !== undefined && !['rotate', 'fixed', 'match'].includes(v.pick)) return 'Unknown voice choice.';
  if (v.stability !== undefined && !['creative', 'natural', 'robust'].includes(v.stability)) return 'Unknown voice expressiveness.';
  const langs = s.languages?.enabled;
  if (langs !== undefined && (!Array.isArray(langs) || !langs.length || langs.some((x: any) => !['hinglish', 'gujarati'].includes(x)))) return 'Pick at least one language (Hinglish or Gujarati).';
  if (v.voices !== undefined) {
    if (!Array.isArray(v.voices) || v.voices.length > 30) return 'The voice list must have at most 30 voices.';
    for (const x of v.voices) if (!x || !/^[A-Za-z0-9]{10,40}$/.test(String(x.id ?? '')) || typeof x.name !== 'string' || !x.name.trim()) return 'Every voice needs a valid ElevenLabs voice ID and a name.';
    if (v.mode === 'api' && !v.voices.some((x: any) => x.enabled !== false)) return 'Turn on at least one voice.';
  }
  if (va.topicCooldownDays !== undefined && !num(va.topicCooldownDays, 1, 365)) return 'Topic pause must be 1 to 365 days.';
  if (va.maxOverlapWithRecent !== undefined && !num(va.maxOverlapWithRecent, 0.1, 1)) return 'Max overlap must be between 0.1 and 1.';
  if (au.musicDb !== undefined && !num(au.musicDb, -40, 0)) return 'Music level must be between -40 and 0 dB.';
  if (au.design !== undefined) { const d = au.design; if (typeof d !== 'object' || !d) return 'Sound design settings are broken.'; for (const k of ['voicePolish', 'ambience', 'subs', 'swells', 'musicDrop', 'stereo', 'foley']) if (d[k] !== undefined && typeof d[k] !== 'boolean') return 'Sound design switches must be on or off.'; if (d.minPerTen !== undefined && !num(d.minPerTen, 0, 8)) return 'Sounds per 10 s must be 0 to 8.'; }
  if (L.height !== undefined && !num(L.height, 60, 400)) return 'Logo size must be 60 to 400 pixels.';
  if (L.corner !== undefined && !['top-right', 'top-left'].includes(L.corner)) return 'Logo corner must be top right or top left.';
  if (s.engine?.auth !== undefined && !['plan', 'api-key'].includes(s.engine.auth)) return 'Claude must run on your plan login or on an API key.';
  if (s.engine?.auth === 'api-key' && !getEnv('ANTHROPIC_API_KEY')) return 'Add your Claude API key on the API keys page first.';
  const ag = s.engine?.agent ?? 'claude';
  if (!AGENT_IDS.includes(ag)) return 'Unknown AI.';
  if (ag !== 'claude' && a.runner === 'claude-app') return `The Claude desktop app can only run Claude. Choose "This dashboard" to run the schedule with ${AGENTS[ag as AgentId].short}.`;
  for (const [id, c] of Object.entries<any>(s.engine?.agents ?? {})) {
    if (!AGENT_IDS.includes(id as AgentId) || id === 'claude') return 'Unknown AI in the engine settings.';
    if (c?.auth !== undefined && !['account', 'api-key'].includes(c.auth)) return 'An AI must run on your account or on an API key.';
    if (c?.auth === 'api-key' && !AGENTS[id as AgentId].keyEnv.some((k) => getEnv(k))) return `Add ${AGENTS[id as AgentId].keyEnv[0]} on the API keys page first.`;
    if (c?.model !== undefined && (typeof c.model !== 'string' || !/^[A-Za-z0-9._:/@-]{0,120}$/.test(c.model))) return 'A model name may use letters, digits and . _ : / @ - only.';
    if (c?.bin !== undefined && typeof c.bin !== 'string') return 'The program path must be text.';
    if (c?.access !== undefined && !['sandbox', 'full'].includes(c.access)) return 'Access must be sandbox or full.';
    if (c?.project !== undefined) { if (id !== 'gemini') return 'Only Gemini uses a Google Cloud project.'; const e = geminiProjectError(c.project); if (e) return e; }
  }
  const sto = s.storage ?? {};
  if (sto.keepMasterDays !== undefined && !num(sto.keepMasterDays, 1, 3650)) return 'Keep masters for 1 day or more.';
  if (sto.minFreeGB !== undefined && !num(sto.minFreeGB, 1, 500)) return 'Minimum free space must be 1 to 500 GB.';
  return null;
}
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const nowIso = () => new Date().toISOString();
const safeId = (id: string) => /^[a-z0-9][a-z0-9-]{0,80}$/.test(id);

// ------------------------------------------------------------------ Flow reels
const flowAutoRunning = new Set<string>();
/** flow.json plus what making the remaining clips automatically would cost. */
const flowAutoAlive = (f: any) => { const pid = f?.auto?.pid; if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return (e as any).code === 'EPERM'; } };
function flowSummary(d: string) {
  const f = readJson<any>(path.join(d, 'flow.json'), null); if (!f) return null;
  const cfg = { ...OMNI_DEFAULTS, ...(readJson<any>(F('settings.json'), {}).flowAuto ?? {}) };
  const cdir = path.join(d, 'clips'), files = fs.existsSync(cdir) ? fs.readdirSync(cdir) : [];
  const missing = (f.shots ?? []).filter((s: any) => !files.some((x) => x.startsWith(String(s.n).padStart(2, '0')))).length;
  const left = Math.min(missing, cfg.maxClips ?? 10); // one run makes at most maxClips: the estimate is for those
  // the dashboard restarted mid-run: still "running" only while that flow-auto process is alive
  if (f.auto?.state === 'running' && !flowAutoRunning.has(path.basename(d)) && !flowAutoAlive(f)) f.auto.state = 'stopped';
  // the second provider (owner, 18 Dec 2026): ElevenLabs video models, paid in credits (factory/eleven-video.mjs)
  const ecfg = { ...ELEVEN_VIDEO_DEFAULTS, ...(readJson<any>(F('settings.json'), {}).flowAuto?.eleven ?? {}) };
  const eleven = { left: Math.min(missing, ecfg.maxClips ?? 10), seconds: ecfg.seconds, resolution: ecfg.resolution, model: ecfg.model, reserve: ecfg.reserveCredits ?? 800, cap: ecfg.maxCreditsPerReel ?? null, key: !!getEnv('ELEVENLABS_API_KEY') };
  return { ...f, autoPlan: { left, seconds: cfg.seconds, resolution: cfg.resolution, model: cfg.model, estimate: omniCost(left, cfg.seconds, cfg.resolution, cfg), cap: cfg.maxDollarsPerReel ?? 5, key: !!(getEnv('GEMINI_API_KEY') || getEnv('GOOGLE_GEMINI_API_KEY')), eleven: { ...eleven, estimate: elevenCost(eleven.left, ecfg.seconds, ecfg) } } };
}

// Free Flow automation (10 Dec 2026), checked every 15 s while the dashboard runs:
//  1. the Flow robot (factory/flow-robot.mjs, settings.flowRobot.enabled) makes the clips of a waiting Flow reel in
//     the factory's own signed-in Chrome; one reel at a time;
//  2. flow-inbox picks up Flow downloads from the Downloads folder (clips made by hand) and names them by shot;
// when every shot has a clip the reel is clips-uploaded and Claude checks the takes, edits and renders it.
let flowRobotProc: ReturnType<typeof Bun.spawn> | null = null, flowLoginProc: ReturnType<typeof Bun.spawn> | null = null, flowTickBusy = false;
let picturesProc: ReturnType<typeof Bun.spawn> | null = null;
//  1b. no Flow credits (owner, 15 Dec 2026): settings.clipMaker "pictures", or the Flow robot stopped because the
//      account has too few credits → Google Antigravity draws one picture per shot and the factory moves a camera over
//      it (factory/picture-clips.mjs). Free: the owner's Google AI Pro sign-in, no Flow credits, no API key.
async function flowTick() {
  if (flowTickBusy || process.env.REEL_DASHBOARD_PREVIEW) return; flowTickBusy = true; // the design preview never starts the robot
  try {
    const s = readJson<any>(F('settings.json'), {});
    const waiting = fs.readdirSync(F('reels')).filter((id) => { const m = readJson<any>(F('reels', id, 'meta.json'), {}); return m.flow && m.status === 'uploading'; });
    if (!waiting.length) return;
    const alivePid = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as any).code === 'EPERM'; } };
    const pics = waiting.filter((x) => wantsPictures(s, readJson<any>(F('reels', x, 'flow.json'), {})));
    if (pics.length && !picturesProc && !flowRobotProc) {
      const id = pics.find((x) => pickPictures(readJson<any>(F('reels', x, 'flow.json'), {}), alivePid));
      if (id) {
        const fp = F('reels', id, 'flow.json'), f = readJson<any>(fp, {});
        if (f.pictures?.state && f.pictures.state !== 'running') { f.pictures = { ...f.pictures, state: null, restarts: (f.pictures.restarts ?? 0) + 1 }; writeJson(fp, f); }
        picturesProc = Bun.spawn(['node', 'factory/picture-clips.mjs', 'make', id], { cwd: ROOT, env: childEnv(), stdout: 'ignore', stderr: 'pipe' });
        picturesProc.exited.then(async () => {
          picturesProc = null;
          if (readJson<any>(F('reels', id, 'meta.json'), {}).status === 'clips-uploaded') await startClaude('picture-clips').catch((e) => console.error(`picture-clips ${id}: ${(e as Error).message}`));
        }).catch(() => { picturesProc = null; });
      }
    }
    if (s.flowRobot?.enabled && !flowRobotProc && !flowLoginProc && !picturesProc) { // never while the sign-in window is open (same Chrome profile)
      // which reel the robot works on: a new one; a robot that died mid-run; or one that stopped for a reason it can
      // retry itself (a Flow error, a page glitch, shots still missing): restarted after restartAfterMinutes, at most
      // autoRestarts times (owner, 10 Dec 2026: "if it failed it should automatically restart"). Sign-in, captcha and
      // the credit cap wait for the owner.
      const rc = { autoRestarts: 3, restartAfterMinutes: 3, ...(s.flowRobot ?? {}) };
      const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as any).code === 'EPERM'; } };
      const pick = (x: string) => {
        const fp = F('reels', x, 'flow.json'), f = readJson<any>(fp, {}), r = f.robot ?? {};
        if (wantsPictures(s, f)) return false; // Antigravity draws this one (no Flow credits)
        if (!r.state) return true;
        if (r.state === 'done') return false;
        if (r.state === 'running') return !(r.pid && alive(r.pid)); // a robot that died: carry on (sent shots are collected, not paid again)
        const retry = r.state === 'partial' || (r.state === 'stopped' && r.retryable);
        if (!retry || (r.restarts ?? 0) >= rc.autoRestarts) return false;
        if (Date.now() - Date.parse(r.stoppedAt ?? r.at ?? 0) < rc.restartAfterMinutes * 60000) return false;
        f.robot = { ...r, state: null, restarts: (r.restarts ?? 0) + 1, note: `restarted by itself (${(r.restarts ?? 0) + 1} of ${rc.autoRestarts}) after: ${r.error ?? r.note ?? ''}` };
        writeJson(fp, f);
        return true;
      };
      const id = waiting.find(pick);
      if (id) {
        flowRobotProc = Bun.spawn(['node', 'factory/flow-robot.mjs', 'make', id], { cwd: ROOT, env: childEnv(), stdout: 'ignore', stderr: 'pipe' });
        flowRobotProc.exited.then(async () => {
          flowRobotProc = null;
          if (readJson<any>(F('reels', id, 'meta.json'), {}).status === 'clips-uploaded') await startClaude('flow-robot').catch((e) => console.error(`flow-robot ${id}: ${(e as Error).message}`));
        }).catch(() => { flowRobotProc = null; });
      }
    }
    if (s.flowInbox?.enabled !== false) {
      const r = await runCmd(['node', 'factory/run.mjs', 'flow-inbox'], { cwd: ROOT });
      let o: any = null; try { o = JSON.parse(r.stdout.toString()); } catch {}
      if (o?.completed) await startClaude('flow-inbox').catch((e) => console.error(`flow-inbox: ${(e as Error).message}`));
    }
  } catch (e) { console.error(`flow tick: ${(e as Error).message}`); } finally { flowTickBusy = false; }
}
setInterval(flowTick, 15000);

/** Run a factory script without blocking the dashboard (a sync call froze every page until it ended): the same
 *  shape as Bun.spawnSync's result, with stdout/stderr as text. Killed after `timeout` ms (default 10 min). */
async function runCmd(argv: string[], o: { cwd?: string; timeout?: number } = {}) {
  const proc = Bun.spawn(argv, { cwd: o.cwd ?? ROOT, stdout: 'pipe', stderr: 'pipe', env: childEnv() });
  const timer = setTimeout(() => { try { proc.kill(); } catch {} }, o.timeout ?? 600_000);
  const [stdout, stderr, exitCode] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  clearTimeout(timer);
  return { stdout, stderr, exitCode };
}

/** Size of a folder and everything in it, in bytes. */
function dirBytes(d: string): number {
  let n = 0;
  try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); n += e.isDirectory() ? dirBytes(p) : fs.statSync(p).size; } } catch {}
  return n;
}

// ------------------------------------------------------------------ .env.local (API keys)
const SECRET_RE = /(KEY|TOKEN|SECRET|PASSWORD|DATABASE_URL)/;
type EnvLine = { kind: 'kv'; name: string; value: string } | { kind: 'raw'; text: string };
function readEnv(): EnvLine[] {
  if (!fs.existsSync(ENV)) return [];
  return fs.readFileSync(ENV, 'utf8').split(/\r?\n/).map((text) => {
    const m = text.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) return { kind: 'raw', text } as EnvLine;
    let v = m[2]!;
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    return { kind: 'kv', name: m[1]!, value: v } as EnvLine;
  });
}
function writeEnv(lines: EnvLine[]) {
  const q = (v: string) => (/[\s#"']/.test(v) ? (v.includes('"') ? `'${v}'` : `"${v}"`) : v); // quote what dotenv would cut
  const text = lines.map((l) => (l.kind === 'kv' ? `${l.name}=${q(l.value)}` : l.text)).join('\n').replace(/\n+$/, '') + '\n';
  const tmp = `${ENV}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, ENV);
}
const isPlaceholder = (v: string) => !v || /paste|your_key|xxxx/i.test(v);
const KNOWN: Record<string, { label: string; help: string; testable?: boolean }> = {
  ELEVENLABS_API_KEY: { label: 'ElevenLabs API key', help: 'elevenlabs.io → profile → API Keys. Used for voice + word timing.', testable: true },
  ELEVENLABS_VOICE_ID: { label: 'ElevenLabs voice ID', help: 'Voice used when voice mode is "API". Raju = 8re6K5bW5keUyIP58qVH.' },
  ELEVENLABS_MODEL_ID: { label: 'ElevenLabs model', help: 'eleven_v3 understands tags like [excited].' },
  ELEVENLABS_OUTPUT_FORMAT: { label: 'ElevenLabs output format', help: 'mp3_44100_128 works on every plan.' },
  ANTHROPIC_API_KEY: { label: 'Claude API key (Anthropic)', help: 'console.anthropic.com → API keys. Pay per use. Only used if you choose "Claude API key" on the AI engine page (or an Anthropic model in OpenCode).', testable: true },
  OPENAI_API_KEY: { label: 'OpenAI API key (Codex)', help: 'platform.openai.com → API keys. Pay per use. Only used if you choose "API key" for ChatGPT (Codex) or an OpenAI model in OpenCode, on the AI engine page.' },
  OPENROUTER_API_KEY: { label: 'OpenRouter API key (OpenCode)', help: 'openrouter.ai → Keys. One key for hundreds of models (DeepSeek, Qwen, Llama, GPT, Claude…). Used by OpenCode in API-key mode.' },
  GROQ_API_KEY: { label: 'Groq API key (OpenCode)', help: 'console.groq.com → API keys. Used by OpenCode in API-key mode.' },
  DEEPSEEK_API_KEY: { label: 'DeepSeek API key (OpenCode)', help: 'platform.deepseek.com → API keys. Used by OpenCode in API-key mode.' },
  COPILOT_GITHUB_TOKEN: { label: 'GitHub token for Copilot', help: 'github.com → Settings → Developer settings → Fine-grained token with the "Copilot Requests" permission. Used if you choose "API key" for GitHub Copilot on the AI engine page.' },
  INSTAGRAM_ACCESS_TOKEN: { label: 'Instagram access token', help: 'From Meta for Developers (Instagram API). Lets the factory check your account (and post, later). Never your Instagram password.', testable: true },
  INSTAGRAM_BUSINESS_ID: { label: 'Instagram account ID', help: 'The numeric ID of your Instagram professional (Business / Creator) account.' },
  DATABASE_URL: { label: 'Database address (PostgreSQL, optional)', help: 'Leave empty to keep the activity database in a file on this laptop (factory/data/factory.db). For a VPS: postgres://user:password@host:5432/reelfactory?sslmode=require. See factory/DATABASE.md.' },
  GEMINI_API_KEY: { label: 'Google Gemini API key (AI images + Flow clips)', help: 'aistudio.google.com → Get API key. Sharper AI images (a few rupees each) and automatic Flow reel clips with Gemini Omni Flash (about $0.07 per second at 720p; needs billing on its Google project). Without it, a free image service makes the images and you make Flow clips by hand.', testable: true },
  TELEGRAM_BOT_TOKEN: { label: 'Telegram bot token (notifications)', help: 'Telegram → @BotFather → /newbot → copy the token. The factory messages you when a reel is ready or something needs you (deploy/DEPLOY.md, Notifications).', testable: true },
  TELEGRAM_CHAT_ID: { label: 'Telegram chat ID (notifications)', help: 'Send your bot any message, then open api.telegram.org/bot<token>/getUpdates and copy "chat":{"id": …}. Test sends a real message.', testable: true },
  PEXELS_API_KEY: { label: 'Pexels API key', help: 'pexels.com/api: free stock photos and videos.' },
  PIXABAY_API_KEY: { label: 'Pixabay API key', help: 'pixabay.com/api/docs: free photos, videos and music.' },
  FREESOUND_API_KEY: { label: 'Freesound API key', help: 'freesound.org/apiv2/apply: sound effects.' },
};
/** Read-only checks for keys (no cost). */
async function testKey(name: string) {
  const v = getEnv(name);
  if (!v) return { ok: false, error: 'No value saved' };
  try {
    if (name === 'ANTHROPIC_API_KEY') {
      const r = await fetch('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': v, 'anthropic-version': '2023-06-01' } });
      if (!r.ok) return { ok: false, error: r.status === 401 ? 'Key rejected by Anthropic (401)' : `Anthropic answered ${r.status}` };
      const j: any = await r.json();
      return { ok: true, text: `Key works · ${j.data?.length ?? 0} models available` };
    }
    if (name === 'GEMINI_API_KEY') {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': v } });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) return { ok: false, error: j.error?.message ? `Google: ${j.error.message}` : `Google answered ${r.status}` };
      const img = (j.models ?? []).filter((m: any) => /image/i.test(m.name)).length;
      const vid = (j.models ?? []).some((m: any) => /omni/i.test(m.name));
      return { ok: true, text: `Key works · ${img} image model${img === 1 ? '' : 's'}${vid ? ' · video model (Omni Flash) listed' : ' · no video model listed'}` };
    }
    if (name === 'INSTAGRAM_ACCESS_TOKEN') {
      const id = getEnv('INSTAGRAM_BUSINESS_ID');
      // Instagram API with Instagram Login (graph.instagram.com) or with Facebook Login (graph.facebook.com/<id>)
      const u = id ? `https://graph.facebook.com/${encodeURIComponent(id)}?fields=username,followers_count` : 'https://graph.instagram.com/me?fields=username,account_type';
      const r = await fetch(u, { headers: { Authorization: `Bearer ${v}` } });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok || !j.username) return { ok: false, error: j.error?.message ? `Instagram: ${j.error.message}` : `Instagram answered ${r.status}` };
      return { ok: true, text: `Connected to @${j.username}${j.followers_count !== undefined ? ` · ${j.followers_count} followers` : ''}${j.account_type ? ` · ${j.account_type.toLowerCase()} account` : ''}` };
    }
  } catch (e) { return { ok: false, error: `Could not reach the service: ${(e as Error).message}` }; }
  if (name === 'TELEGRAM_BOT_TOKEN' || name === 'TELEGRAM_CHAT_ID') { // a real test message (factory/notify.mjs)
    const r = await sendNotice('Test message: notifications work. You will hear from the factory here when a reel is ready or something needs you.');
    return r.ok ? { ok: true, text: 'Test message sent: check Telegram' } : { ok: false, error: r.error ?? 'Telegram refused the message' };
  }
  return { ok: false, error: 'No test available for this key' };
}
function listKeys() {
  return readEnv().filter((l): l is Extract<EnvLine, { kind: 'kv' }> => l.kind === 'kv').map((l) => {
    const secret = SECRET_RE.test(l.name);
    const placeholder = isPlaceholder(l.value);
    return {
      name: l.name,
      label: KNOWN[l.name]?.label ?? l.name,
      help: KNOWN[l.name]?.help ?? '',
      secret,
      set: !placeholder,
      preview: placeholder ? '' : secret ? `••••${l.value.slice(-4)}` : l.value,
      testable: !!KNOWN[l.name]?.testable,
    };
  });
}
function getEnv(name: string) {
  const l = readEnv().find((x) => x.kind === 'kv' && x.name === name) as Extract<EnvLine, { kind: 'kv' }> | undefined;
  return l && !isPlaceholder(l.value) ? l.value : undefined;
}

// ------------------------------------------------------------------ ElevenLabs (read-only, no credits)
let elCache: { at: number; data: any } | null = null;
async function elevenStatus(force = false, keyOverride?: string) {
  if (!force && !keyOverride && elCache && Date.now() - elCache.at < 10 * 60_000) return elCache.data;
  const key = keyOverride ?? getEnv('ELEVENLABS_API_KEY');
  if (!key) return { ok: false, error: 'No ElevenLabs key saved' };
  try {
    const r = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': key } });
    logUsage({ service: 'elevenlabs', kind: 'credit-check', source: 'dashboard', ok: r.ok, ...(r.ok ? {} : { error: `HTTP ${r.status}` }) });
    if (!r.ok) return { ok: false, error: r.status === 401 ? 'Key rejected by ElevenLabs (401)' : `ElevenLabs answered ${r.status}` };
    const s: any = await r.json();
    const data = {
      ok: true, tier: s.tier, used: s.character_count, limit: s.character_limit, left: s.character_limit - s.character_count,
      resetsOn: s.next_character_count_reset_unix ? new Date(s.next_character_count_reset_unix * 1000).toISOString().slice(0, 10) : null,
      reelsLeft: Math.floor((s.character_limit - s.character_count) / 750),
      checkedAt: nowIso(),
    };
    if (!keyOverride) elCache = { at: Date.now(), data };
    return data;
  } catch (e) {
    return { ok: false, error: `Could not reach ElevenLabs: ${(e as Error).message}` };
  }
}

/** Voices in the user's ElevenLabs account (free call), or one voice by ID. */
async function elevenVoices(id?: string) {
  const key = getEnv('ELEVENLABS_API_KEY');
  if (!key) return { ok: false, error: 'Add your ElevenLabs key on the API keys page first.' };
  if (id && !/^[A-Za-z0-9]{10,40}$/.test(id)) return { ok: false, error: 'That does not look like an ElevenLabs voice ID.' };
  try {
    const r = await fetch(`https://api.elevenlabs.io/v1/voices${id ? `/${id}` : ''}`, { headers: { 'xi-api-key': key } });
    logUsage({ service: 'elevenlabs', kind: id ? 'voice-lookup' : 'voice-list', source: 'dashboard', ok: r.ok, ...(r.ok ? {} : { error: `HTTP ${r.status}` }) });
    if (!r.ok) return { ok: false, error: r.status === 404 || r.status === 400 ? 'No voice with this ID in your ElevenLabs account. Add it to My Voices on elevenlabs.io first (Voice Library → Add).' : r.status === 401 ? 'Key rejected by ElevenLabs (401)' : `ElevenLabs answered ${r.status}` };
    const j: any = await r.json();
    const one = (x: any) => ({ id: x.voice_id, name: x.name, category: x.category, preview: x.preview_url ?? null, labels: x.labels ?? {}, description: x.description ?? '' });
    return id ? { ok: true, voice: one(j) } : { ok: true, voices: (j.voices ?? []).map(one) };
  } catch (e) { return { ok: false, error: `Could not reach ElevenLabs: ${(e as Error).message}` }; }
}

// ------------------------------------------------------------------ reels
function listReels() {
  const dir = F('reels');
  if (!fs.existsSync(dir)) return [];
  // folders starting with "_" are tests (e.g. _showcase): never shown as reels or counted
  return fs.readdirSync(dir).filter((d) => !d.startsWith('_') && fs.statSync(path.join(dir, d)).isDirectory()).map((id) => reelInfo(id)).filter(Boolean)
    .sort((a: any, b: any) => (b.createdAt ?? b.id).localeCompare(a.createdAt ?? a.id));
}
function reelInfo(id: string): any {
  const d = F('reels', id);
  if (!fs.existsSync(d)) return null;
  const meta = readJson<any>(path.join(d, 'meta.json'), { id, title: id, status: 'draft' });
  const spec = readJson<any>(path.join(d, 'spec.json'), null);
  const stillsDir = path.join(d, 'stills');
  const stills = fs.existsSync(stillsDir) ? fs.readdirSync(stillsDir).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort().map((f) => `factory/reels/${id}/stills/${f}`) : [];
  const read = (f: string) => (fs.existsSync(path.join(d, f)) ? fs.readFileSync(path.join(d, f), 'utf8') : '');
  const script = read('script.md');
  const voiceText = (script.split(/^## Voice\s*$/m)[1]?.split(/^## /m)[0] ?? '').trim();
  return {
    ...meta, id,
    // what the factory's own final check found and fixed, round by round
    selfReviews: readJson<any>(path.join(d, 'final-reviews.json'), { rounds: [] }).rounds.map((x: any) => ({ round: x.round, verdict: x.verdict, fixes: x.fixes ?? [] })),
    hasVoice: fs.existsSync(path.join(d, 'voice.mp3')),
    draft: fs.existsSync(path.join(d, 'draft.mp4')) ? `factory/reels/${id}/draft.mp4` : null,
    clipCount: meta.kind === 'clips' && fs.existsSync(path.join(d, 'clips')) ? fs.readdirSync(path.join(d, 'clips')).filter((f) => /\.(mov|mp4|m4v|mkv|webm|avi)$/i.test(f)).length : undefined,
    stills, script, voiceText, post: read('post.md'),
    // the last style check of the stills (run.mjs style-check writes it): a reel it stopped waits for the owner's decision
    styleCheck: (() => { const c = readJson<any>(path.join(d, 'style-check.json'), null); return c ? { ok: !!c.ok, errors: (c.errors ?? []).slice(0, 8), style: c.style ?? null } : null; })(),
    flow: meta.flow ? flowSummary(d) : null,
    spec: spec ? { theme: spec.theme, format: spec.format, hook: spec.hook, plates: (spec.scenes ?? []).map((s: any) => s.plate), music: spec.music, scenes: (spec.scenes ?? []).length, captionStyle: spec.captionStyle ?? 'orange-tile', transitions: spec.transitions ?? ['sweep'], style: spec.style ?? null, fontPair: spec.style ? null : spec.fontPair ?? 'base', look: spec.style ? null : (typeof spec.look === 'string' ? spec.look : 'clean') } : null,
  };
}

/** How many recent reels used each sound effect (from their cues.json). */
function soundUse() {
  const m: Record<string, number> = {};
  for (const d of fs.existsSync(F('reels')) ? fs.readdirSync(F('reels')).filter((x) => !x.startsWith('_')) : []) {
    const c = readJson<any>(F('reels', d, 'cues.json'), null);
    for (const f of new Set<string>(Object.values(c?.sounds ?? {}) as string[])) m[path.basename(f)] = (m[path.basename(f)] ?? 0) + 1;
  }
  return m;
}

// ------------------------------------------------------------------ overview: what the owner should do now
async function todoList(reels: any[]) {
  const s = readJson<any>(F('settings.json'), {}), t: { kind: 'act' | 'warn' | 'info'; text: string; go?: string }[] = [];
  for (const r of reels.filter((r) => r.status === 'needs-voice')) t.push({ kind: 'act', text: `Record the voice for “${r.title}”`, go: `reel/${r.id}` });
  for (const r of reels.filter((r) => r.status === 'ready')) t.push({ kind: 'act', text: `Review “${r.title}”: approve, request changes or reject`, go: `reel/${r.id}` });
  for (const r of reels.filter((r) => ['failed', 'invalid'].includes(r.status))) t.push({ kind: 'info', text: `“${r.title}” hit a problem; ${AGENTS[agentId()].short} repairs it in the next run`, go: `reel/${r.id}` });
  const c = await claudeStatusNow();
  if (s.automation?.runner === 'dashboard' && s.engine?.auth !== 'api-key' && agentId() === 'claude') { // another AI's sign-in shows on its own card
    if (c.loggedIn === false) t.push({ kind: 'warn', text: 'Claude Code is not logged in: scheduled runs can\'t start', go: 'engine' });
    else if (c.loginExpiresAt && Date.parse(c.loginExpiresAt) - Date.now() < 5 * 864e5) t.push({ kind: 'warn', text: `Your Claude login ends on ${new Date(c.loginExpiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}: log in again on the Claude engine page`, go: 'engine' });
  }
  const last = engineState().history[0];
  if (last && last.status === 'failed' && Date.now() - Date.parse(last.startedAt) < 2 * 864e5) t.push({ kind: 'warn', text: `Last ${last.kind === 'claude' ? `${AGENTS[(last.agent ?? 'claude') as AgentId]?.short ?? 'AI'} run` : 'render'} failed: ${last.error ?? 'see details'}`, go: 'engine' });
  try { const st = fs.statfsSync(ROOT), free = (st.bavail * st.bsize) / 1e9; if (free < 15) t.push({ kind: 'warn', text: `Only ${free.toFixed(1)} GB free on the disk`, go: 'overview' }); } catch {}
  return t;
}
/** The newest section of the newest run report. */
function lastReport() {
  const d = F('runs', 'reports');
  if (!fs.existsSync(d)) return null;
  const f = fs.readdirSync(d).filter((x) => x.endsWith('.md')).sort().pop();
  if (!f) return null;
  const parts = fs.readFileSync(path.join(d, f), 'utf8').split(/^## /m);
  const sec = parts.length > 1 ? parts.at(-1)! : parts[0]!;
  const [head, ...body] = sec.split('\n');
  return { date: f.replace(/\.md$/, ''), time: head!.trim(), text: body.join('\n').trim().slice(0, 900) };
}

// ------------------------------------------------------------------ start with Windows (a script in the Startup folder)
const STARTUP = path.join(process.env.APPDATA ?? '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Reel Factory Dashboard.vbs');
function startup(on?: boolean) {
  if (process.platform !== 'win32') return { supported: false, on: false };
  if (on === true) {
    const vbs = `' Starts the Reel Factory dashboard (hidden) when you log in to Windows. Delete this file to stop it.\r\nSet sh = CreateObject("WScript.Shell")\r\nsh.CurrentDirectory = "${ROOT}"\r\nsh.Run """${process.execPath}"" factory\\dashboard\\server.ts", 0, False\r\n`;
    fs.writeFileSync(STARTUP, vbs);
  } else if (on === false) { try { fs.unlinkSync(STARTUP); } catch {} }
  return { supported: true, on: fs.existsSync(STARTUP), file: STARTUP };
}

// ------------------------------------------------------------------ variety
function variety() {
  const s = readJson<any>(F('settings.json'), {});
  const n = s.variety?.recentWindow ?? 14;
  const reels = listReels().slice(0, n);
  const count = (vals: string[]) => vals.reduce<Record<string, number>>((m, v) => ((m[v] = (m[v] ?? 0) + 1), m), {});
  const topics = readJson<any>(F('topics', 'topics.json'), { topics: [] }).topics;
  const cat = (t: string) => topics.find((x: any) => x.id === t)?.category ?? 'Unknown';
  return {
    window: n, reels: reels.length,
    themes: count(reels.map((r: any) => String(r.spec?.theme ?? 'n/a'))),
    formats: count(reels.map((r: any) => r.spec?.format ?? 'n/a')),
    hooks: count(reels.map((r: any) => r.spec?.hook ?? 'n/a')),
    music: count(reels.map((r: any) => path.basename(r.spec?.music ?? 'n/a'))),
    captions: count(reels.map((r: any) => r.spec?.captionStyle ?? 'orange-tile')),
    transitions: count(reels.flatMap((r: any) => r.spec?.transitions ?? ['sweep'])),
    plates: count(reels.flatMap((r: any) => r.spec?.plates ?? [])),
    categories: count(reels.map((r: any) => cat(r.topic))),
    styles: count(reels.map((r: any) => r.spec?.style ?? 'none (font + look)')),
    fonts: count(reels.filter((r: any) => !r.spec?.style).map((r: any) => r.spec?.fontPair ?? 'base')),
    looks: count(reels.filter((r: any) => !r.spec?.style).map((r: any) => r.spec?.look ?? 'clean')),
    sounds: soundUse(),
  };
}

const TEMPLATES = [
  { id: 'hook', name: 'Hook', use: 'Opening: big word slam, spark line, optional ghost fade', params: 'kicker, title, sub1, sub2, ghost' },
  { id: 'statement', name: 'Statement', use: 'Kinetic typography: up to 4 big lines slam in on cue words', params: 'kicker, align, lines[text, at, accent]' },
  { id: 'blueprint', name: 'Blueprint', use: 'Pen-drawn opening, real photo X-rays in', params: 'title, chip, label, photo' },
  { id: 'rope', name: '3D Rope', use: 'Engraved wire rope, magnifier, spec labels', params: 'big, bigSub, dim, chip, stamp, photo' },
  { id: 'gauge', name: 'Gauge', use: 'Any number counting up on a dial', params: 'value, max, unit, slam, chip, showWeight' },
  { id: 'stats', name: 'Stats', use: '1–4 number tiles counting up with progress rings', params: 'title, tiles[value, prefix, suffix, label, at]' },
  { id: 'lines', name: 'Lines', use: 'Lines drawn into the opening, hot flash, stamp', params: 'n, dimLabel, chip, stamp, photo' },
  { id: 'myth', name: 'Myth vs Fact', use: 'Myth card struck out + GALAT! stamp, then the fact', params: 'myth, fact, bustedStamp, at[myth, busted, fact]' },
  { id: 'compare', name: 'Compare', use: 'A vs B cards, rows of ✓ / ✗, winner lights up', params: 'left, right, rows[label, a, b, at], winner' },
  { id: 'checklist', name: 'Checklist', use: 'Up to 6 items ticked on their cue words', params: 'title, items[text, at]' },
  { id: 'reveal', name: 'Reveal', use: 'Full-screen photo wipe + two big words', params: 'photo, card, word1, word2, chip' },
  { id: 'gallery', name: 'Gallery', use: '2–5 real photos drop in as polaroids', params: 'title, photos[src, label, at]' },
  { id: 'cards', name: 'Cards', use: '3 stacked photo / drawing cards', params: 'cards[label, photo|draw, at], stamp' },
  { id: 'hubs', name: 'Hubs map (not used)', use: 'Switched off: reels never show Gujarat or any city', params: 'title, center, cities[], at[start, end]' },
  { id: 'chat', name: 'Chat', use: 'Phone mockup, message bubbles with typing dots', params: 'name, status, bubbles[from, text, at]' },
  { id: 'steps', name: 'Steps', use: '3-step process with thumbnails / tape', params: 'title, steps[n, a, b, sub, at, thumb|tape]' },
  { id: 'timeline', name: 'Timeline', use: 'Vertical spine drawn by the pen, milestones pop', params: 'title, milestones[value, label, at]' },
  { id: 'price', name: 'Price tag', use: 'Swinging price tag + chips', params: 'kicker, price, unit, note, chips[text, at]' },
  { id: 'seal', name: 'Seal', use: 'Ring seal + giant number or word', params: 'kicker, big, sub' },
  { id: 'outro', name: 'Outro', use: 'Logo, tagline, phone / Instagram / website', params: 'tag1, tag2, chip' },
].map((t) => ({ ...t, preview: `factory/templates/previews/${t.id}.jpg` }));

const THEMES = [
  { id: 'ink-signal', name: 'Ink + Signal', caption: 'orange-tile', colors: ['#0A0A0B', '#EEE9DF', '#FF4D12'] },
  { id: 'royal-gold', name: 'Royal Gold', caption: 'glass-pill', colors: ['#070B1A', '#F4EFE2', '#E8B04A'] },
  { id: 'blueprint', name: 'Blueprint', caption: 'underline', colors: ['#04101F', '#EAF4FF', '#39C6FF'] },
  { id: 'crimson', name: 'Crimson', caption: 'giant', colors: ['#0F0609', '#FBEFF1', '#FF3D5A'] },
  { id: 'emerald', name: 'Emerald', caption: 'typewriter', colors: ['#05100C', '#ECF7F1', '#2EE59D'] },
  { id: 'violet-neon', name: 'Violet Neon', caption: 'glow', colors: ['#0A0614', '#F3EEFF', '#B46CFF'] },
].map((t) => ({ ...t, preview: `factory/templates/themes/${t.id}.jpg` }));
const CAPTIONS = [
  { id: 'orange-tile', name: 'Accent tile', use: 'Spoken word sits on a solid accent tile' },
  { id: 'glass-pill', name: 'Glass pill', use: 'Frosted pill behind the line, spoken word in accent' },
  { id: 'underline', name: 'Underline', use: 'Uppercase; a bar slides under the spoken word' },
  { id: 'giant', name: 'Giant word', use: 'One huge word at a time' },
  { id: 'typewriter', name: 'Typewriter', use: 'Mono letters type on with a blinking cursor' },
  { id: 'glow', name: 'Glow', use: 'Spoken word glows in the accent colour' },
];
const TRANSITIONS = [
  { id: 'sweep', use: 'Accent line wipes down' }, { id: 'iris', use: 'Scene opens from a growing circle' },
  { id: 'slats', use: '8 bars retract upwards' }, { id: 'flash', use: 'White flash' },
  { id: 'glitch', use: 'RGB-split slices + shake' }, { id: 'shutter', use: 'Two panels slide apart' },
];

// ------------------------------------------------------------------ media (video seeking needs Range)
const MEDIA_EXT = new Set(['.mp4', '.mp3', '.wav', '.m4a', '.aac', '.jpg', '.jpeg', '.png', '.webp', '.mov']);
async function media(req: Request, rel: string) {
  const abs = path.resolve(ROOT, decodeURIComponent(rel));
  if (!abs.startsWith(ROOT + path.sep) || !MEDIA_EXT.has(path.extname(abs).toLowerCase()) || !fs.existsSync(abs)) return new Response('Not found', { status: 404 });
  const file = Bun.file(abs);
  const size = file.size;
  const range = req.headers.get('range');
  const type = file.type;
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    let start = m?.[1] ? Number(m[1]) : 0, end = m?.[2] ? Number(m[2]) : size - 1;
    if (!m?.[1] && m?.[2]) { start = size - Number(m[2]); end = size - 1; }
    end = Math.min(end, size - 1);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    return new Response(file.slice(start, end + 1), { status: 206, headers: { 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'content-length': String(end - start + 1), 'content-type': type } });
  }
  return new Response(file, { headers: { 'accept-ranges': 'bytes', 'content-type': type } });
}

// ------------------------------------------------------------------ API router
async function api(req: Request, url: URL): Promise<Response> {
  const p = url.pathname.replace(/^\/api/, '');
  const m = req.method;
  // an empty body is {}; a body that is not JSON is refused (it used to count as {} and "save" nothing)
  const body = async () => { const t = await req.text(); if (!t.trim()) return {}; try { return JSON.parse(t); } catch { throw Object.assign(new Error('The request was not valid JSON.'), { status: 400 }); } };

  if (p === '/overview' && m === 'GET') {
    const reels = listReels();
    const topics = readJson<any>(F('topics', 'topics.json'), { topics: [] }).topics;
    const queue = queueJobs();
    const current = readJson<any>(F('runs', 'current.json'), null);
    return json({
      settings: readJson(F('settings.json'), {}),
      latest: reels[0] ?? null,
      counts: {
        reels: reels.length,
        approved: reels.filter((r: any) => r.status === 'approved' || r.status === 'posted').length,
        waiting: reels.filter((r: any) => ['ready', 'needs-voice'].includes(r.status)).length,
        topicsNew: topics.filter((t: any) => t.status === 'new' || t.status === 'pinned').length,
      },
      queue, current, engineCurrent: engineState().current, paused: engineState().paused,
      eleven: await elevenStatus(),
      todo: await todoList(reels),
      lastReport: lastReport(),
    });
  }

  // settings
  if (p === '/settings' && m === 'GET') return json(readJson(F('settings.json'), {}));
  if (p === '/settings' && m === 'PUT') {
    // the page sends only what changed; merge it into the file so two pages never undo each other
    const b = await body(); if (!isObj(b)) return bad('settings must be an object');
    const next = deepMerge(readJson(F('settings.json'), {}), b);
    // choosing another AI moves the schedule to the dashboard (the Claude app can only run Claude)
    if (b.engine?.agent && b.engine.agent !== 'claude' && next.automation?.runner === 'claude-app') next.automation.runner = 'dashboard';
    const problem = checkSettings(next); if (problem) return bad(problem);
    if (next.automation?.runner === 'dashboard' && (b.automation?.runner === 'dashboard' || b.engine?.agent)) {
      const id = (next.engine?.agent ?? 'claude') as AgentId;
      if (AGENT_IDS.includes(id) && b.automation?.runner === 'dashboard') {
        const st = await agentStatus(id, true);
        if (!st.ready) return bad(`Sign in to ${AGENTS[id].short} first (AI engine page).${id === 'claude' ? ' Until then the Claude app runs the schedule.' : ''}`);
      }
    }
    writeJson(F('settings.json'), next); return json(next);
  }

  // brand facts
  const FACTS = process.env.REEL_FACTS_FILE || F('brand', 'facts.json');
  if (p === '/facts' && m === 'GET') return json(readJson(FACTS, {}));
  if (p === '/facts' && m === 'PUT') {
    const b = await body();
    if (!b.company || !b.product) return bad('facts need "company" and "product"');
    if (!String(b.company.name ?? '').trim()) return bad('The company name is needed.');
    if (!String(b.company.phone ?? '').trim()) return bad('The phone number is needed (it is on the last screen of every reel).');
    if (b.voice?.lengthSeconds && !(Array.isArray(b.voice.lengthSeconds) && b.voice.lengthSeconds.length === 2 && b.voice.lengthSeconds[0] >= 10 && b.voice.lengthSeconds[1] <= 180 && b.voice.lengthSeconds[0] < b.voice.lengthSeconds[1])) return bad('Reel length must be "from" less than "to", between 10 and 180 seconds.');
    writeJson(FACTS, b); return json(b);
  }

  // topics
  const topicsFile = F('topics', 'topics.json');
  if (p === '/topics' && m === 'GET') return json(readJson(topicsFile, { topics: [] }));
  if (p === '/topics' && m === 'POST') {
    const b = await body(); const doc = readJson<any>(topicsFile, { topics: [] });
    if (!b.title) return bad('title is required');
    const base = slug(b.id || b.title); let id = base; for (let k = 2; doc.topics.some((t: any) => t.id === id); k++) id = `${base}-${k}`;
    const t = { id, category: b.category ?? 'Invisible Grill Technology', title: b.title, angle: b.angle ?? '', hook: b.hook ?? 'question', facts: b.facts ?? [], status: b.status ?? 'new' };
    doc.topics.unshift(t); writeJson(topicsFile, doc); return json(t, 201);
  }
  let mm = p.match(/^\/topics\/([a-z0-9-]+)$/);
  if (mm && (m === 'PUT' || m === 'DELETE')) {
    const doc = readJson<any>(topicsFile, { topics: [] }); const i = doc.topics.findIndex((t: any) => t.id === mm![1]);
    if (i < 0) return bad('topic not found', 404);
    if (m === 'DELETE') { doc.topics.splice(i, 1); writeJson(topicsFile, doc); return json({ ok: true }); }
    const b = await body(); doc.topics[i] = { ...doc.topics[i], ...b, id: doc.topics[i].id }; writeJson(topicsFile, doc); return json(doc.topics[i]);
  }

  // reels
  if (p === '/reels' && m === 'GET') return json(reelListView(listReels(), url.searchParams.get('view')));
  mm = p.match(/^\/reels\/([a-z0-9-]+)$/);
  if (mm && m === 'GET') { const r = safeId(mm[1]!) && reelInfo(mm[1]!); return r ? json(r) : bad('reel not found', 404); }
  // remove a reel: the folder moves to factory/reels/_removed (never deleted), its waiting jobs leave the queue; restore puts it back
  if (mm && m === 'DELETE') {
    const id = mm[1]!; if (!safeId(id) || !fs.existsSync(F('reels', id))) return bad('reel not found', 404);
    const cur = engineState().current as any;
    if (cur && (cur.reel === id || (cur.kind === 'render' && cur.reel === id))) return bad('The factory is working on this reel right now. Stop it on the AI engine page first, then remove it.', 409);
    let to = F('reels', '_removed', id); for (let k = 2; fs.existsSync(to); k++) to = F('reels', '_removed', `${id}-${k}`);
    fs.mkdirSync(F('reels', '_removed'), { recursive: true });
    const meta = readJson<any>(F('reels', id, 'meta.json'), { id, title: id });
    meta.removedAt = nowIso(); meta.statusHistory = [...(meta.statusHistory ?? []), { at: meta.removedAt, status: 'removed', note: 'Removed from the dashboard' }];
    writeJson(F('reels', id, 'meta.json'), meta);
    try { fs.renameSync(F('reels', id), to); } catch (e) { return bad(`Could not move the reel (is its video open in another program?): ${(e as Error).message}`, 409); }
    for (const f of queueFiles()) { const j = readJson<any>(F('queue', f), {}); if (j.reel === id) { try { fs.unlinkSync(F('queue', f)); } catch {} } }
    return json({ ok: true, removedAs: path.basename(to) });
  }
  if (p === '/reels-removed' && m === 'GET') {
    const dir = F('reels', '_removed');
    const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory()).map((d) => {
      const meta = readJson<any>(path.join(dir, d, 'meta.json'), { title: d });
      const poster = fs.existsSync(path.join(dir, d, 'poster.jpg')) ? `factory/reels/_removed/${d}/poster.jpg` : null;
      return { id: d, title: meta.title ?? d, status: meta.status, createdAt: meta.createdAt, removedAt: meta.removedAt ?? null, poster, bytes: dirBytes(path.join(dir, d)) };
    }).sort((a: any, b: any) => String(b.removedAt ?? '').localeCompare(String(a.removedAt ?? ''))) : [];
    return json(list);
  }
  // delete a removed reel for good (frees its disk space). Only from the Removed list, never a live reel.
  mm = p.match(/^\/reels-removed\/([a-z0-9-]+)$/);
  if (mm && m === 'DELETE') {
    const id = mm[1]!; const dir = F('reels', '_removed', id);
    if (!safeId(id) || !fs.existsSync(dir)) return bad('not found among removed reels', 404);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { return bad(`Could not delete it: ${(e as Error).message}`, 409); }
    return json({ ok: true });
  }
  mm = p.match(/^\/reels-removed\/([a-z0-9-]+)\/restore$/);
  if (mm && m === 'POST') {
    const id = mm[1]!; const from = F('reels', '_removed', id);
    if (!safeId(id) || !fs.existsSync(from)) return bad('not found among removed reels', 404);
    const to = F('reels', id); if (fs.existsSync(to)) return bad('A reel with this name already exists', 409);
    try { fs.renameSync(from, to); } catch (e) { return bad(`Could not move it back: ${(e as Error).message}`, 409); }
    const meta = readJson<any>(path.join(to, 'meta.json'), null);
    if (meta) { delete meta.removedAt; meta.statusHistory = [...(meta.statusHistory ?? []), { at: nowIso(), status: meta.status, note: 'Restored' }]; writeJson(path.join(to, 'meta.json'), meta); }
    return json({ ok: true });
  }
  mm = p.match(/^\/reels\/([a-z0-9-]+)\/status$/);
  if (mm && m === 'POST') {
    const id = mm[1]!; if (!safeId(id) || !fs.existsSync(F('reels', id))) return bad('reel not found', 404);
    const b = await body(); const allowed = ['ready', 'approved', 'changes-requested', 'rejected', 'posted', 'needs-voice'];
    if (!allowed.includes(b.status)) return bad('bad status');
    const mp = F('reels', id, 'meta.json'); const meta = readJson<any>(mp, null);
    if (!meta) return bad('Could not read this reel right now: try again in a moment.', 409);
    const working = ['rendering', 'render-queued', 'needs-final-check', 'improving', 'needs-flow-prompts', 'needs-qc', 'needs-edit', 'needs-script', 'analysing'];
    if (working.includes(meta.status) && b.status !== 'needs-voice') return bad('The factory is working on this reel right now. Wait until it is ready, then decide.', 409);
    if (['approved', 'posted'].includes(b.status) && !(meta.files?.instagram && fs.existsSync(path.join(ROOT, meta.files.instagram)))) return bad('There is no finished video yet.', 409);
    meta.status = b.status; meta.statusHistory = [...(meta.statusHistory ?? []), { at: nowIso(), status: b.status, note: b.note ?? '' }];
    // the owner's change request starts a fresh run of the factory's own final check (its rounds count again)
    if (b.status === 'changes-requested') meta.selfCheck = { ...(meta.selfCheck ?? {}), rounds: 0, passed: false, gaveUp: false };
    if (b.status === 'changes-requested') writeJson(F('queue', `${Date.now()}-fix-${id}.json`), { type: 'fix', reel: id, note: b.note ?? '', requestedAt: nowIso(), status: 'queued' });
    writeJson(mp, meta); return json(meta);
  }
  // the style check stopped a reel at its stills: the owner can render it anyway (the waiver is kept on the reel, so the
  // dashboard's render step does not stop it again). Nothing is waived until the owner presses the button.
  mm = p.match(/^\/reels\/([a-z0-9-]+)\/render-anyway$/);
  if (mm && m === 'POST') {
    const id = mm[1]!; if (!safeId(id) || !fs.existsSync(F('reels', id))) return bad('reel not found', 404);
    const mp = F('reels', id, 'meta.json'), meta = readJson<any>(mp, null);
    if (!meta) return bad('Could not read this reel right now: try again in a moment.', 409);
    if (meta.status !== 'stills-ready') return bad('Only a reel waiting at its preview stills can be sent to render.', 409);
    meta.styleWaived = { at: nowIso(), by: 'owner', problems: meta.problems ?? [] };
    meta.statusHistory = [...(meta.statusHistory ?? []), { at: meta.styleWaived.at, status: 'stills-ready', note: 'Owner: render without the style match' }];
    writeJson(mp, meta);
    const r = await runCmd(['node', 'factory/run.mjs', 'approve-render', id], { cwd: ROOT });
    let o: any = null; try { o = JSON.parse(r.stdout.toString()); } catch {}
    if (o?.status !== 'render-queued') return bad(`Could not queue the render: ${o?.note ?? r.stderr.toString().trim().split('\n').pop() ?? 'no answer'}`, 500);
    return json({ ok: true, status: 'render-queued' });
  }

  // music library: list (with recent use), upload your own, switch tracks on / off, delete your own
  if (p === '/music' && m === 'GET') {
    const lib = readJson<any>(F('music', 'library.json'), { tracks: [] }), use = musicUse();
    return json({ tracks: lib.tracks.filter((t: any) => fs.existsSync(path.join(ROOT, t.file))).map((t: any) => ({ ...t, family: musicFamily(t), uses: use[path.basename(t.file)] ?? 0 })) });
  }
  if (p === '/music' && m === 'POST') {
    const form = await req.formData(); const f = form.get('file');
    if (!(f instanceof File)) return bad('no file');
    const ext = path.extname(f.name).toLowerCase();
    if (!['.mp3', '.wav', '.m4a', '.aac'].includes(ext) || f.size > 80 * 1024 * 1024) return bad('upload an MP3, WAV or M4A under 80 MB');
    const title = String(form.get('title') ?? '').trim().slice(0, 60) || f.name.replace(/\.[^.]+$/, '');
    const mood = String(form.get('mood') ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 8);
    const lib = readJson<any>(F('music', 'library.json'), { tracks: [] });
    let id = `own-${slug(title) || 'track'}`; for (let k = 2; lib.tracks.some((t: any) => t.id === id); k++) id = `own-${slug(title)}-${k}`;
    const rel = `factory/music/uploads/${id}${ext}`;
    fs.mkdirSync(F('music', 'uploads'), { recursive: true });
    await Bun.write(path.join(ROOT, rel), f);
    const track = { id, file: rel, title, mood: mood.length ? mood : ['own'], energy: 2, own: true, license: 'Your own music (you confirmed the right to use it)', addedAt: nowIso() };
    lib.tracks.push(track); writeJson(F('music', 'library.json'), lib);
    await runCmd(['node', 'scripts/music_analyze.mjs'], { cwd: ROOT }); // tempo + beat grid for cutting on the beat
    const after = readJson<any>(F('music', 'library.json'), { tracks: [] }).tracks.find((t: any) => t.id === id) ?? track;
    return json({ ok: true, track: after }, 201);
  }
  mm = p.match(/^\/music\/([\w.-]+)$/);
  if (mm && (m === 'PATCH' || m === 'DELETE')) {
    const lib = readJson<any>(F('music', 'library.json'), { tracks: [] }), t = lib.tracks.find((x: any) => x.id === mm![1]);
    if (!t) return bad('no such track', 404);
    if (m === 'DELETE') {
      if (!t.own) return bad('only your own uploads can be deleted; switch library tracks off instead');
      lib.tracks = lib.tracks.filter((x: any) => x !== t); writeJson(F('music', 'library.json'), lib);
      try { fs.unlinkSync(path.join(ROOT, t.file)); } catch {}
      return json({ ok: true });
    }
    const b = await body();
    if (typeof b.enabled === 'boolean') t.enabled = b.enabled;
    if (typeof b.title === 'string' && b.title.trim()) t.title = b.title.trim().slice(0, 60);
    if (Array.isArray(b.mood)) t.mood = b.mood.map(String).slice(0, 8);
    if (lib.tracks.filter((x: any) => x.enabled !== false).length < 1) return bad('keep at least one track switched on');
    writeJson(F('music', 'library.json'), lib);
    return json({ ok: true, track: t });
  }

  // Google Flow reel: the factory writes the Flow prompts; the owner makes the clips in Flow and uploads them here
  if (p === '/flow/new' && m === 'POST') {
    const b = await body();
    const args = ['node', 'factory/run.mjs', 'flow-plan', ...(typeof b.topic === 'string' && /^[a-z0-9-]+$/.test(b.topic) ? ['--topic', b.topic] : [])];
    const r = await runCmd(args, { cwd: ROOT });
    let o: any;
    try { o = JSON.parse(r.stdout.toString()); } catch { o = null; }
    if (o) { // Claude writes the shots as a film (factory/FLOW.md) right away, or on the next run if it is busy
      let started = false, note = '';
      try { await startClaude('manual'); started = true; } catch (e) { note = (e as Error).message; }
      return json({ ok: true, ...o, started, note });
    }
    return bad(`could not make the Flow shot list: ${r.stderr.toString().trim().split('\n').pop()}`, 500);
  }
  // Flow reel clips made automatically by Gemini Omni Flash (paid per second; capped per reel in run.mjs)
  mm = p.match(/^\/reels\/([a-z0-9-]+)\/flow\/auto$/);
  if (mm && m === 'POST') {
    const id = mm[1]!; if (!safeId(id) || !fs.existsSync(F('reels', id))) return bad('reel not found', 404);
    const meta = readJson<any>(F('reels', id, 'meta.json'), {});
    if (!meta.flow || meta.status !== 'uploading') return bad('this reel is not a Flow reel waiting for clips');
    if (flowAutoRunning.has(id) || (readJson<any>(F('reels', id, 'flow.json'), {}).auto?.state === 'running' && flowAutoAlive(readJson<any>(F('reels', id, 'flow.json'), {})))) return bad('clips are already being made for this reel');
    const prov = String((await body().catch(() => ({})))?.provider ?? readJson<any>(F('settings.json'), {}).flowAuto?.provider ?? 'gemini');
    const elevenProv = /^(eleven|elevenlabs)$/i.test(prov);
    if (elevenProv && !getEnv('ELEVENLABS_API_KEY')) return bad('add your ElevenLabs API key first (Settings → API keys)');
    if (!elevenProv && !getEnv('GEMINI_API_KEY') && !getEnv('GOOGLE_GEMINI_API_KEY')) return bad('add your Gemini API key first (Settings → API keys)');
    flowAutoRunning.add(id);
    const proc = Bun.spawn(['node', 'factory/run.mjs', 'flow-auto', id, '--provider', elevenProv ? 'elevenlabs' : 'gemini'], { cwd: ROOT, env: childEnv(), stdout: 'ignore', stderr: 'pipe' });
    proc.exited.then(async (code) => {
      flowAutoRunning.delete(id);
      const err = code === 0 ? '' : (await new Response(proc.stderr).text()).trim().split('\n').pop() ?? '';
      try {
        if (err) { const fp = F('reels', id, 'flow.json'), f = readJson<any>(fp, {}); f.auto = { ...f.auto, state: 'stopped', error: err.replace(/^(Error|factory):\s*/, '') }; writeJson(fp, f); }
        // not 'manual': nobody pressed a button now, so a paused factory stays paused
        if (readJson<any>(F('reels', id, 'meta.json'), {}).status === 'clips-uploaded') await startClaude('flow-auto');
      } catch (e) { console.error(`flow-auto ${id}: ${(e as Error).message}`); }
    }).catch(() => {});
    return json({ ok: true, started: true });
  }
  // Google Flow sign-in for the robot: the sign-in window opens on THIS computer, in the robot's own Chrome profile;
  // the owner types the password into Google's own page (the dashboard never sees it)
  if (p === '/flow/account' && m === 'GET') {
    const st = readJson<any>(F('runs', 'flow-robot', 'login.json'), {});
    return json({ ...st, loginOpen: !!flowLoginProc, robotBusy: !!flowRobotProc });
  }
  if (p === '/flow/account/check' && m === 'POST') {
    if (flowLoginProc) return bad('the sign-in window is still open: finish signing in and close it');
    if (flowRobotProc) return json({ ...readJson<any>(F('runs', 'flow-robot', 'login.json'), {}), robotBusy: true });
    const r = await runCmd(['node', 'factory/flow-robot.mjs', 'status'], { cwd: ROOT, timeout: 90000 });
    try { return json(JSON.parse(r.stdout.toString())); } catch { return bad(`could not check Flow: ${r.stderr.toString().trim().split('\n').pop() || 'no answer'}`, 500); }
  }
  if (p === '/flow/login' && m === 'POST') {
    if (flowLoginProc) return bad('the sign-in window is already open');
    if (flowRobotProc) return bad('the Flow robot is making clips right now: sign in when it is done');
    flowLoginProc = Bun.spawn(['node', 'factory/flow-robot.mjs', 'login'], { cwd: ROOT, env: childEnv(), stdout: 'ignore', stderr: 'ignore' });
    flowLoginProc.exited.then(() => { flowLoginProc = null; }).catch(() => { flowLoginProc = null; });
    return json({ ok: true });
  }
  // the Flow robot stopped (sign-in, captcha, credit cap, Flow error): "Try again" clears the stop; flowTick restarts it
  mm = p.match(/^\/reels\/([a-z0-9-]+)\/flow\/robot$/);
  if (mm && m === 'POST') {
    const id = mm[1]!; if (!safeId(id) || !fs.existsSync(F('reels', id))) return bad('reel not found', 404);
    const meta = readJson<any>(F('reels', id, 'meta.json'), {});
    if (!meta.flow || meta.status !== 'uploading') return bad('this reel is not a Flow reel waiting for clips');
    if (flowRobotProc) return bad('the Flow robot is already working');
    const fp = F('reels', id, 'flow.json'), f = readJson<any>(fp, {});
    f.robot = { ...(f.robot ?? {}), state: null, error: null, needsOwner: false }; writeJson(fp, f);
    flowTick();
    return json({ ok: true });
  }
  // clip edits: create → upload each clip → done (Claude edits them like a real editor)
  if (p === '/clips/new' && m === 'POST') {
    const b = await body();
    const len = Array.isArray(b.length) && b.length.length === 2 ? b.length.map(Number) : [45, 60];
    const mode = ['music', 'voice', 'voice+music', 'text'].includes(b.mode) ? b.mode : 'music';
    const args = ['node', 'factory/run.mjs', 'clips-new', '--title', String(b.title || 'Clip edit').slice(0, 60), '--note', String(b.note ?? '').slice(0, 800), '--mode', mode, '--length', `${len[0]}-${len[1]}`,
      ...(typeof b.music === 'string' && b.music ? ['--music', b.music] : []), ...(typeof b.captions === 'string' && b.captions ? ['--captions', b.captions] : [])];
    const r = await runCmd(args, { cwd: ROOT });
    try { const o = JSON.parse(r.stdout.toString()); return json({ ok: true, reel: o.reel }); } catch { return bad(`could not create the clip edit: ${r.stderr.toString().trim().split('\n').pop()}`, 500); }
  }
  mm = p.match(/^\/reels\/([a-z0-9-]+)\/clips$/);
  if (mm && m === 'POST') {
    const id = mm[1]!; if (!safeId(id) || !fs.existsSync(F('reels', id))) return bad('reel not found', 404);
    const meta = readJson<any>(F('reels', id, 'meta.json'), {});
    if (meta.kind !== 'clips' || meta.status !== 'uploading') return bad('this reel is not waiting for clips');
    const form = await req.formData(); const f = form.get('file');
    if (!(f instanceof File)) return bad('no file');
    if (!/\.(mov|mp4|m4v|mkv|webm|avi)$/i.test(f.name)) return bad('upload video files (MOV, MP4, M4V, MKV, WEBM)');
    const cdir = F('reels', id, 'clips'); fs.mkdirSync(cdir, { recursive: true });
    // clip NN = shot NN for Flow reels: a file named for its shot ("3.mp4", "shot_03.mp4") keeps that number;
    // anything else goes after the highest number (counting files broke this when a shot was missing or re-uploaded)
    const files = fs.readdirSync(cdir), taken = new Set(files.map((x) => parseInt(x, 10)).filter((x) => x > 0));
    if (files.length >= 40) return bad('at most 40 clips per edit');
    const named = parseInt(f.name.match(/^(?:shot|clip)?[\s_-]*(\d{1,2})(?!\d)/i)?.[1] ?? '', 10);
    // the same shot number uploaded again (a better take) replaces the old file, so later shots keep their numbers
    if (named > 0 && named <= 40 && taken.has(named)) for (const x of files) if (parseInt(x, 10) === named) { try { fs.unlinkSync(path.join(cdir, x)); } catch {} }
    const n = named > 0 && named <= 40 ? named : Math.max(0, ...taken) + 1;
    await Bun.write(path.join(cdir, `${String(n).padStart(2, '0')}-${f.name.replace(/[^\w.-]+/g, '_')}`), f);
    return json({ ok: true, n });
  }
  mm = p.match(/^\/reels\/([a-z0-9-]+)\/clips\/done$/);
  if (mm && m === 'POST') {
    const id = mm[1]!; if (!safeId(id) || !fs.existsSync(F('reels', id))) return bad('reel not found', 404);
    const mp = F('reels', id, 'meta.json'), meta = readJson<any>(mp, {});
    const n = fs.existsSync(F('reels', id, 'clips')) ? fs.readdirSync(F('reels', id, 'clips')).length : 0;
    if (meta.kind !== 'clips') return bad('not a clip edit');
    if (n < 2) return bad('upload at least 2 clips');
    if (flowAutoRunning.has(id)) return bad('The automatic clips (Gemini or ElevenLabs) are still being made for this reel: wait for it to finish');
    meta.status = 'clips-uploaded'; meta.statusHistory = [...(meta.statusHistory ?? []), { at: nowIso(), status: 'clips-uploaded', note: `${n} clips` }]; writeJson(mp, meta);
    let started = false, note = '';
    try { await startClaude('manual'); started = true; } catch (e) { note = (e as Error).message; }
    return json({ ok: true, clips: n, started, note });
  }

  mm = p.match(/^\/reels\/([a-z0-9-]+)\/voice$/);
  if (mm && m === 'POST') {
    const id = mm[1]!; if (!safeId(id) || !fs.existsSync(F('reels', id))) return bad('reel not found', 404);
    const form = await req.formData(); const f = form.get('file');
    if (!(f instanceof File)) return bad('no file');
    if (!/\.(mp3|wav)$/i.test(f.name) || f.size > 50 * 1024 * 1024) return bad('upload an MP3 or WAV under 50 MB');
    const isWav = f.name.toLowerCase().endsWith('.wav');
    // the upload replaces any earlier voice: the other format is moved aside (else the runner keeps using it)
    for (const other of ['voice.mp3', 'voice.wav']) { const o = F('reels', id, other); if (fs.existsSync(o)) { try { fs.renameSync(o, F('reels', id, `voice.old-${Date.now()}${path.extname(other)}`)); } catch {} } }
    await Bun.write(F('reels', id, isWav ? 'voice.wav' : 'voice.mp3'), f);
    const mp = F('reels', id, 'meta.json'); const meta = readJson<any>(mp, { id });
    // the fingerprint of an earlier AI voice would make the runner throw this upload away as "made from old words"
    if (meta.voice) { delete meta.voice; writeJson(mp, meta); }
    if (meta.status === 'needs-voice') { meta.status = 'voice-received'; meta.statusHistory = [...(meta.statusHistory ?? []), { at: nowIso(), status: 'voice-received', note: f.name }]; writeJson(mp, meta); }
    writeJson(F('queue', `${Date.now()}-continue-${id}.json`), { type: 'continue', reel: id, requestedAt: nowIso(), status: 'queued' });
    return json({ ok: true });
  }

  // queue + runs
  if (p === '/queue' && m === 'GET') return json(queueJobs());
  if (p === '/queue' && m === 'POST') {
    const b = await body();
    if (b.topic != null && !readJson<any>(topicsFile, { topics: [] }).topics.some((t: any) => t.id === b.topic)) return bad(`There is no topic "${String(b.topic).slice(0, 60)}" in the topic bank.`);
    const job = { type: 'reel', topic: b.topic ?? null, style: b.style ?? null, note: b.note ?? '', requestedAt: nowIso(), status: 'queued' };
    const file = `${Date.now()}-reel.json`; writeJson(F('queue', file), job); return json({ file, ...job }, 201);
  }
  if (p === '/research' && m === 'POST') { // topic research with the last30days skill: Claude runs it at the next factory run
    const b = await body(); const job = { type: 'research', query: String(b.query ?? '').trim().slice(0, 120) || null, requestedAt: nowIso(), status: 'queued' };
    const file = `${Date.now()}-research.json`; writeJson(F('queue', file), job); return json({ file, ...job }, 201);
  }
  mm = p.match(/^\/queue\/([0-9a-z.-]+\.json)$/);
  if (mm && m === 'DELETE') { const f = F('queue', mm[1]!); if (fs.existsSync(f)) fs.unlinkSync(f); return json({ ok: true }); }
  if (p === '/reports' && m === 'GET') {
    const d = F('runs', 'reports');
    return json(fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.md')).sort().reverse().slice(0, 14).map((f) => ({ date: f.replace(/\.md$/, ''), text: fs.readFileSync(path.join(d, f), 'utf8') })) : []);
  }
  if (p === '/runs' && m === 'GET') return json(fs.existsSync(F('runs')) ? fs.readdirSync(F('runs')).filter((f) => /^\d.*\.json$/.test(f)).sort().reverse().slice(0, 50).map((f) => ({ file: f, ...readJson(F('runs', f), {}) })) : []);

  // style clone
  if (p === '/styles' && m === 'GET') return json(fs.existsSync(F('styles')) ? fs.readdirSync(F('styles')).filter((d) => fs.existsSync(F('styles', d, 'meta.json'))).map((d) => readJson(F('styles', d, 'meta.json'), {})).sort((a: any, b: any) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')) : []);
  if (p === '/styles' && m === 'POST') {
    const form = await req.formData(); const f = form.get('file'); const name = String(form.get('name') ?? '').trim();
    if (!(f instanceof File)) return bad('no file');
    if (!/\.(mp4|mov|webm)$/i.test(f.name) || f.size > 300 * 1024 * 1024) return bad('upload an MP4 / MOV / WEBM under 300 MB');
    const base = `${new Date().toISOString().slice(0, 10)}-${slug(name || f.name.replace(/\.[^.]+$/, '')) || 'style'}`;
    let id = base; for (let n = 2; fs.existsSync(F('styles', id)); n++) id = `${base}-${n}`;
    await Bun.write(F('styles', id, `reference${path.extname(f.name).toLowerCase()}`), f);
    const meta = { id, name: name || f.name, file: `factory/styles/${id}/reference${path.extname(f.name).toLowerCase()}`, status: 'queued', createdAt: nowIso() };
    writeJson(F('styles', id, 'meta.json'), meta);
    writeJson(F('queue', `${Date.now()}-style-${id}.json`), { type: 'style-clone', style: id, requestedAt: nowIso(), status: 'queued' });
    return json(meta, 201);
  }
  mm = p.match(/^\/styles\/([a-z0-9-]+)$/);
  if (mm && m === 'DELETE') {
    const id = mm[1]!, d = F('styles', id); if (safeId(id) && fs.existsSync(d)) fs.rmSync(d, { recursive: true });
    // its waiting "study this style" job goes too (it pointed at a folder that is gone)
    for (const f of queueFiles()) { const j = readJson<any>(F('queue', f), {}); if (j.style === id || j.style?.style === id || f.includes(`-style-${id}.json`)) { try { fs.unlinkSync(F('queue', f)); } catch {} } }
    return json({ ok: true });
  }

  // variety + templates
  if (p === '/variety' && m === 'GET') return json(variety());
  if (p === '/templates' && m === 'GET') return json(TEMPLATES);
  if (p === '/looks' && m === 'GET') return json({ themes: THEMES, captions: CAPTIONS, transitions: TRANSITIONS, music: readJson<any>(F('music', 'library.json'), { tracks: [] }).tracks });
  if (p === '/suggest' && m === 'GET') {
    // the same recipe the factory would pick next (scripts/variety.mjs), run as a separate process
    const r = await runCmd(['node', 'scripts/variety.mjs', 'suggest'], { cwd: ROOT });
    if (r.exitCode !== 0) return bad(r.stderr.toString().trim().split('\n').pop() || 'suggest failed', 500);
    return json(JSON.parse(r.stdout.toString()));
  }

  // API keys
  if (p === '/keys' && m === 'GET') return json(listKeys());
  if (p === '/keys' && (m === 'POST' || m === 'PUT')) {
    const b = await body(); const name = String(b.name ?? '').trim().toUpperCase(); const value = String(b.value ?? '').trim();
    if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(name)) return bad('Name must be LIKE_THIS (letters, numbers, _)');
    if (!value || /[\r\n]/.test(value) || value.length > 512) return bad('Paste a single-line value');
    const lines = readEnv(); const i = lines.findIndex((l) => l.kind === 'kv' && l.name === name);
    if (m === 'POST' && i >= 0 && !isPlaceholder((lines[i] as any).value)) return bad(`${name} already exists. Use Edit to replace it.`, 409);
    if (i >= 0) (lines[i] as any).value = value; else lines.push({ kind: 'kv', name, value });
    writeEnv(lines); if (name.startsWith('ELEVENLABS')) elCache = null;
    return json(listKeys().find((k) => k.name === name));
  }
  mm = p.match(/^\/keys\/([A-Z][A-Z0-9_]*)$/);
  if (mm && m === 'DELETE') {
    const lines = readEnv().filter((l) => !(l.kind === 'kv' && l.name === mm![1]));
    writeEnv(lines); if (mm[1]!.startsWith('ELEVENLABS')) elCache = null; return json({ ok: true });
  }
  mm = p.match(/^\/keys\/([A-Z][A-Z0-9_]*)\/test$/);
  if (mm && m === 'POST') {
    if (mm[1] === 'ELEVENLABS_API_KEY') return json(await elevenStatus(true));
    return json(await testKey(mm[1]!));
  }
  // engine: Claude Code on the owner's own login + renders + built-in scheduler (engine.ts)
  // which AI runs the factory (every page names it) and which AI draws picture clips
  if (p === '/engine/agent' && m === 'GET') {
    const id = agentId(), draws = pictureDrawer(readJson<any>(F('settings.json'), {}));
    return json({ id, name: AGENTS[id].short, label: AGENTS[id].label, draws: (DRAWERS as Record<string, string>)[draws] ?? 'Antigravity' });
  }
  if (p === '/engine' && m === 'GET') {
    const refresh = url.searchParams.has('refresh'), eng = readJson<any>(F('settings.json'), {}).engine ?? {};
    // last known sign-in state at once (sign-in files are watched; a stale check refreshes in the background)
    const claude = refresh ? await claudeStatus(true) : await claudeStatusNow();
    if (refresh) await agentStatus(agentId(), true);
    const st = allAgentStatus();
    const agents = AGENT_IDS.map((id) => ({ ...AGENTS[id], status: st[id], hasKey: AGENTS[id].keyEnv.some((k) => getEnv(k)), usedKey: agentKeyName(id),
      settings: id === 'claude' ? { auth: eng.auth === 'api-key' ? 'api-key' : 'account', model: eng.model } : { auth: 'account', ...(eng.agents?.[id] ?? {}) } }));
    return json({ ...engineState(), claude, agents, login: loginState(), auth: eng.auth ?? 'plan', hasApiKey: !!getEnv('ANTHROPIC_API_KEY') });
  }
  if (p === '/engine/agent-login' && m === 'POST') { const b = await body(); if (!AGENT_IDS.includes(b.agent)) return bad('unknown AI'); try { return json(await startAgentLogin(b.agent)); } catch (e) { return bad((e as Error).message, 409); } }
  // "Check again" on one AI's card: install + sign-in, and for Gemini whether Google lets this account use it
  if (p === '/engine/agent-check' && m === 'POST') { const b = await body(); if (!AGENT_IDS.includes(b.agent) || b.agent === 'claude') return bad('unknown AI'); return json(await agentStatus(b.agent, true, true)); }
  if (p === '/engine/agent-logout' && m === 'POST') { const b = await body(); if (!AGENT_IDS.includes(b.agent)) return bad('unknown AI'); try { return json(await agentLogout(b.agent)); } catch (e) { return bad((e as Error).message, 409); } }
  if (p === '/engine/install' && m === 'POST') { const b = await body(); if (!AGENT_IDS.includes(b.agent)) return bad('unknown AI'); if (process.env.REEL_DASHBOARD_PREVIEW) return bad('The design preview does not install anything.', 409); try { return json(installAgent(b.agent)); } catch (e) { return bad((e as Error).message, 409); } }
  if (p === '/engine/run' && m === 'POST') { try { return json(await startClaude('manual')); } catch (e) { return bad((e as Error).message, 409); } }
  if (p === '/engine/render' && m === 'POST') { const b = await body(); try { return json(startRender(String(b.reel ?? ''), 'manual')); } catch (e) { return bad((e as Error).message, 409); } }
  if (p === '/engine/pause' && m === 'POST') return json(pauseFactory());
  if (p === '/engine/resume' && m === 'POST') return json(resumeFactory());
  if (p === '/engine/stop' && m === 'POST') { try { return json(stopRun()); } catch (e) { return bad((e as Error).message, 409); } }
  if (p === '/engine/login' && m === 'POST') { try { return json(await startLogin()); } catch (e) { return bad((e as Error).message, 409); } }
  if (p === '/engine/login/code' && m === 'POST') { const b = await body(); try { return json(submitLoginCode(b.code)); } catch (e) { return bad((e as Error).message, 400); } }
  if (p === '/engine/login/cancel' && m === 'POST') { cancelAgentLogin(); return json(cancelLogin()); }
  if (p === '/engine/logout' && m === 'POST') { try { return json(await logout()); } catch (e) { return bad((e as Error).message, 409); } }
  if (p === '/engine/feed' && m === 'GET') { const f = feed(url.searchParams.get('id') ?? '', Number(url.searchParams.get('since') ?? 0)); return f ? json(f) : bad('bad run id'); }
  // disk: free space, what the factory may clean up, other big folders (node factory/run.mjs cleanup)
  if (p === '/storage' && (m === 'GET' || m === 'POST')) {
    const proc = Bun.spawn(['node', 'factory/run.mjs', 'cleanup', ...(m === 'POST' ? ['--apply'] : [])], { cwd: ROOT, env: childEnv(), stdout: 'pipe', stderr: 'pipe' });
    const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    try { return json(JSON.parse(out)); } catch { return bad(err.trim().split('\n').pop() || 'disk check failed', 500); }
  }
  if (p === '/startup' && m === 'GET') return json(startup());
  if (p === '/startup' && m === 'POST') { const b = await body(); return json(startup(!!b.on)); }
  if (p === '/eleven/voices' && m === 'GET') return json(await elevenVoices());
  { const mv = p.match(/^\/eleven\/voice\/([A-Za-z0-9]+)$/); if (mv && m === 'GET') return json(await elevenVoices(mv[1])); }
  if (p === '/db' && m === 'GET') return json(await dbStatus());
  if (p === '/db/sync' && m === 'POST') return json(await syncDb());
  if (p.startsWith('/logs/') && m === 'GET') return json(logsApi(p.slice(6), url));
  if (p === '/eleven' && m === 'GET') return json(await elevenStatus(url.searchParams.has('refresh')));

  return bad('Unknown API route', 404);
}

// ------------------------------------------------------------------ login (auth.ts)
async function authApi(req: Request, url: URL): Promise<Response> {
  const p = url.pathname.replace(/^\/api\/auth/, ''), m = req.method;
  const secure = url.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
  const b: any = m === 'POST' ? await req.json().catch(() => ({})) : {};
  const withCookie = (data: unknown, token: string) => { const r = json(data); r.headers.append('set-cookie', auth.cookieFor(token, secure)); return r; };
  try {
    if (p === '/state' && m === 'GET') return json({ setup: auth.isSetUp(), loggedIn: auth.loggedIn(req) });
    // on a public server the first visitor could otherwise choose the password: create it through an SSH tunnel
    // (ssh -L 4321:127.0.0.1:4321 user@server, then http://localhost:4321). Requests through nginx carry X-Forwarded-For.
    if (p === '/setup' && m === 'POST' && req.headers.get('x-forwarded-for') && process.env.DASHBOARD_REMOTE_SETUP !== '1') return bad('Create the first password from the server itself: open an SSH tunnel (ssh -L 4321:127.0.0.1:4321 you@server) and use http://localhost:4321. See deploy/DEPLOY.md.', 403);
    if (p === '/setup' && m === 'POST') { const r = await auth.setup(b.password); return withCookie({ ok: true, recovery: r.recovery }, r.token); }
    if (p === '/login' && m === 'POST') return withCookie({ ok: true }, await auth.login(b.password));
    if (p === '/logout' && m === 'POST') { auth.logout(req); const r = json({ ok: true }); r.headers.append('set-cookie', auth.clearCookie(secure)); return r; }
    if (p === '/reset' && m === 'POST') { const r = await auth.resetWithRecovery(b.code, b.password); return withCookie({ ok: true, recovery: r.recovery }, r.token); }
    if (!auth.loggedIn(req)) return json({ error: 'Please log in.', login: true }, 401);
    if (p === '/change' && m === 'POST') return withCookie({ ok: true }, await auth.changePassword(b.current, b.password));
    if (p === '/recovery' && m === 'POST') return json({ ok: true, recovery: await auth.newRecoveryCode(b.password) });
  } catch (e) { return bad((e as Error).message, (e as any).status ?? 400); }
  return bad('Unknown route', 404);
}

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: PORT,
  development: process.env.NODE_ENV !== 'production', // production on a server: no dev overlay / stack traces in the browser
  maxRequestBodySize: 4 * 1024 ** 3, // 4K phone clips are big
  routes: { '/': dashboard },
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.get('origin');
      if (origin && !ORIGINS.has(origin)) return bad('Blocked: request from another website', 403);
      if (req.headers.get('sec-fetch-site') === 'cross-site') return bad('Blocked: cross-site request', 403);
    }
    try {
      // the brand logo (sidebar + login screen): public, it is on every reel anyway
      if (url.pathname === '/logo-mark.png') return new Response(Bun.file(path.join(import.meta.dir, 'logo-mark.png')), { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=86400' } });
      if (url.pathname.startsWith('/api/auth/')) return await authApi(req, url);
      if ((url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) && !auth.loggedIn(req)) return json({ error: 'Please log in.', login: true }, 401);
      if (url.pathname.startsWith('/api/')) return await api(req, url);
      if (url.pathname.startsWith('/media/')) return await media(req, url.pathname.slice(7));
    } catch (e) {
      const st = (e as any).status; // a plain-English refusal thrown on purpose (e.g. a body that is not JSON)
      if (st >= 400 && st < 500) return bad((e as Error).message, st);
      console.error(e);
      return bad(`Server error: ${(e as Error).message}`, 500);
    }
    return new Response('Not found', { status: 404 });
  },
});
console.log(`Top Grills Reel Factory dashboard → http://localhost:${server.port}`);
// the activity database (a preview copy only reads it, so it never writes to the real one)
if (!process.env.REEL_DASHBOARD_PREVIEW) startDbSync();
