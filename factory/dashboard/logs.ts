// "Usage & logs": every call to ElevenLabs and Claude, every prompt that was sent, and every job with when / why it failed.
// Sources: factory/runs/usage.jsonl (calls, from 27 Nov 2026), runs/engine/* (Claude runs + renders), runs/*.json
// (reel steps), reels/*/ (voice requests, briefs, run.log), styles/*/meta.json. Older calls are recovered from the logs.
import { AGENTS, type AgentId } from './agents';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(import.meta.dir, '..', '..');
const F = (...p: string[]) => path.join(ROOT, 'factory', ...p);
const readJson = <T = any>(p: string, fb: T): T => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fb; } };
const ls = (d: string) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
const reelIds = () => ls(F('reels')).filter((d) => !d.startsWith('_') && fs.statSync(F('reels', d)).isDirectory());

/** Plain-English cause for an error message. */
export function explain(err?: string): string {
  const e = String(err ?? '');
  const R: [RegExp, string][] = [
    [/usage limit|5-hour limit|weekly limit|limit will reset|rate.?limit|429/i, "Claude's plan usage limit was reached (it is shared with your chats in Claude). The run is tried again after the reset."],
    [/not logged in/i, 'Claude Code was not logged in. Log in on the Claude engine page.'],
    [/websocket closed|Target.*closed|Browser has been closed|socket hang up/i, 'The laptop slept (or the screen turned off) during the render, which cut the renderer off. Keep the laptop open and plugged in.'],
    [/fence wait|CONTEXT_LOST|context lost/i, "The laptop's graphics chip reset during the render (a known glitch on this laptop)."],
    [/interrupted|dashboard was closed|stopped unexpectedly/i, 'The dashboard or laptop shut down while this ran (closed app, crash or power cut).'],
    [/Stopped from the dashboard/i, 'You pressed Stop.'],
    [/took longer than/i, 'It ran longer than the time limit, so it was stopped automatically.'],
    [/credit|quota|402|insufficient/i, 'Not enough ElevenLabs credits for the voice or word timing.'],
    [/401|rejected|invalid api key/i, 'A key was rejected (ElevenLabs or Anthropic): check it on the API keys page.'],
    [/too similar/i, 'The reel was too similar to a recent one (variety check); Claude changes the recipe.'],
    [/banned words|places are not allowed|gujarat/i, 'The script broke a brand rule (banned word or a place); Claude rewrites it.'],
    [/voice script has \d+ words/i, 'The script was too long or too short for the reel length in Brand facts.'],
    [/scene failed to load|unknown template|photo .* does not exist/i, 'A scene in the spec was broken (template, photo or font missing).'],
    [/only [\d.]+ GB free/i, 'Not enough disk space to render.'],
    [/Another run is active/i, 'Another run was still going; one run at a time.'],
  ];
  return R.find(([re]) => re.test(e))?.[1] ?? (e ? 'See the error text.' : '');
}

type Usage = { at: string; agent?: string; service: 'elevenlabs' | 'claude'; kind: string; reel?: string; chars?: number; ok?: boolean; error?: string; turns?: number; tokens?: any; costUsd?: number; durationSec?: number; recovered?: boolean; id?: string; trigger?: string };
/** All calls: the usage log, plus older ones recovered from reel logs and Claude run files. */
export function usage(): Usage[] {
  const log: Usage[] = fs.existsSync(F('runs', 'usage.jsonl')) ? fs.readFileSync(F('runs', 'usage.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
  const since = log[0]?.at ?? '9999';
  const out = [...log];
  // Claude runs before the usage log started
  for (const f of ls(F('runs', 'engine')).filter((x) => /-claude\.json$/.test(x))) {
    const r = readJson<any>(F('runs', 'engine', f), null);
    if (!r || r.startedAt >= since) continue;
    out.push({ at: r.startedAt, service: 'claude', agent: r.agent ?? 'claude', kind: 'run', id: r.id, trigger: r.trigger, ok: r.status === 'done', turns: r.turns ?? 0, durationSec: r.durationMs ? Math.round(r.durationMs / 1000) : undefined, error: r.error, recovered: true });
  }
  // ElevenLabs voices / word timings before the usage log started (from each reel's run.log)
  for (const id of reelIds()) {
    const logF = F('reels', id, 'run.log'); if (!fs.existsSync(logF)) continue;
    const created = readJson<any>(F('reels', id, 'meta.json'), {}).createdAt ?? `${id.slice(0, 10)}T12:00:00Z`;
    if (created >= since) continue;
    const txt = fs.readFileSync(logF, 'utf8');
    for (const m of txt.matchAll(/✓ Voice: (\d+) characters/g)) out.push({ at: created, service: 'elevenlabs', kind: 'voice', reel: id, chars: +m[1]!, ok: true, recovered: true });
    for (const m of txt.matchAll(/✓ Word timing: (?!timings already)/g)) out.push({ at: created, service: 'elevenlabs', kind: 'word-timing', reel: id, ok: true, recovered: true });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

function summary(days: number) {
  const from = new Date(Date.now() - days * 864e5).toISOString();
  const u = usage().filter((x) => x.at >= from);
  const el = u.filter((x) => x.service === 'elevenlabs'), cl = u.filter((x) => x.service === 'claude');
  const by = (arr: Usage[], kind: string) => arr.filter((x) => x.kind === kind);
  const sum = (arr: Usage[], f: (x: Usage) => number) => arr.reduce((a, x) => a + (f(x) || 0), 0);
  const jobsAll = jobs().filter((j) => j.at >= from);
  return {
    days, from,
    elevenlabs: {
      calls: el.length, failed: el.filter((x) => x.ok === false).length,
      voices: by(el, 'voice').length, wordTimings: by(el, 'word-timing').length, creditChecks: by(el, 'credit-check').length,
      charactersSent: sum(el.filter((x) => x.kind !== 'credit-check'), (x) => x.chars ?? 0),
    },
    claude: {
      runs: cl.length, failed: cl.filter((x) => x.ok === false).length, turns: sum(cl, (x) => x.turns ?? 0),
      minutes: Math.round(sum(cl, (x) => x.durationSec ?? 0) / 6) / 10,
      tokensIn: sum(cl, (x) => (x.tokens?.input ?? 0) + (x.tokens?.cacheRead ?? 0) + (x.tokens?.cacheWrite ?? 0)), tokensOut: sum(cl, (x) => x.tokens?.output ?? 0),
      costUsd: +sum(cl, (x) => x.costUsd ?? 0).toFixed(2),
    },
    jobs: { total: jobsAll.length, failed: jobsAll.filter((j) => ['failed', 'interrupted', 'stopped'].includes(j.status)).length },
    recent: u.slice(0, 60),
  };
}

type Prompt = { id: string; to: 'ElevenLabs' | 'Claude'; kind: string; at: string; reel?: string; chars: number; title: string };
export function prompts(): Prompt[] {
  const out: Prompt[] = [];
  for (const id of reelIds()) {
    const d = F('reels', id), meta = readJson<any>(path.join(d, 'meta.json'), {}), at = meta.createdAt ?? `${id.slice(0, 10)}T12:00:00Z`;
    const vr = readJson<any>(path.join(d, 'voice-request.json'), null);
    if (vr) out.push({ id: `voice:${id}`, to: 'ElevenLabs', kind: 'Voice (text to speech)', at: vr.at, reel: id, chars: vr.chars, title: meta.title ?? id });
    else if (fs.existsSync(path.join(d, 'script.md')) && fs.existsSync(path.join(d, 'voice.mp3')))
      out.push({ id: `script-voice:${id}`, to: 'ElevenLabs', kind: /✓ Voice: \d+ characters/.test(fs.existsSync(path.join(d, 'run.log')) ? fs.readFileSync(path.join(d, 'run.log'), 'utf8') : '') ? 'Voice (text to speech, from the script)' : 'Voice text (recorded on the website)', at, reel: id, chars: 0, title: meta.title ?? id });
    const ar = readJson<any>(path.join(d, 'alignment-request.json'), null);
    if (ar) out.push({ id: `align:${id}`, to: 'ElevenLabs', kind: 'Word timing', at: ar.at, reel: id, chars: ar.chars, title: meta.title ?? id });
    if (fs.existsSync(path.join(d, 'brief.md'))) out.push({ id: `brief:${id}`, to: 'Claude', kind: 'Reel brief (what to write)', at, reel: id, chars: fs.statSync(path.join(d, 'brief.md')).size, title: meta.title ?? id });
  }
  for (const f of ls(F('runs', 'engine')).filter((x) => x.endsWith('.prompt.md'))) {
    const id = f.replace('.prompt.md', ''), r = readJson<any>(F('runs', 'engine', `${id}.json`), {});
    out.push({ id: `run:${id}`, to: AGENTS[(r.agent ?? 'claude') as AgentId]?.short ?? 'Claude', kind: `Factory run (${r.trigger === 'schedule' ? 'scheduled' : r.trigger === 'retry' ? 'retry' : 'Run now'})`, at: r.startedAt ?? '', chars: fs.statSync(F('runs', 'engine', f)).size, title: r.summary ?? id });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
export function promptText(id: string) {
  const [type, key] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  if (!/^[\w.-]+$/.test(key)) return null;
  const d = F('reels', key);
  if (type === 'voice') { const r = readJson<any>(path.join(d, 'voice-request.json'), null); return r && `Sent to ElevenLabs (voice ${r.voiceId}, model ${r.modelId}, ${r.outputFormat}), ${r.chars} characters:\n\n${r.text}`; }
  if (type === 'align') { const r = readJson<any>(path.join(d, 'alignment-request.json'), null); return r && `Sent to ElevenLabs word timing with voice.mp3, ${r.chars} characters:\n\n${r.text}`; }
  if (type === 'script-voice') { const s = fs.existsSync(path.join(d, 'script.md')) ? fs.readFileSync(path.join(d, 'script.md'), 'utf8') : ''; return `Voice text of this reel (from script.md):\n\n${(s.split(/^## Voice\s*$/m)[1] ?? '').split(/^## /m)[0]!.trim()}`; }
  if (type === 'brief') return fs.existsSync(path.join(d, 'brief.md')) ? fs.readFileSync(path.join(d, 'brief.md'), 'utf8') : null;
  if (type === 'run') { const p = F('runs', 'engine', `${key}.prompt.md`); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; }
  return null;
}

export type Job = { id: string; reel?: string; endedAt?: string; at: string; kind: string; what: string; status: string; durationSec?: number; failedStep?: string; failedAt?: string; error?: string; cause?: string; summary?: string };
export function jobs(): Job[] {
  const out: Job[] = [];
  const dur = (a?: string, b?: string) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 1000) : undefined);
  for (const f of ls(F('runs', 'engine')).filter((x) => /^\d{8}-\d{6}-(claude|render)\.json$/.test(x))) {
    const r = readJson<any>(F('runs', 'engine', f), null); if (!r) continue;
    out.push({ id: r.id ?? f.replace('.json', ''), reel: r.reel, endedAt: r.endedAt, at: r.startedAt, kind: r.kind === 'claude' ? `${AGENTS[(r.agent ?? 'claude') as AgentId]?.short ?? 'Claude'} run` : 'Final render', what: r.kind === 'claude' ? `${r.trigger === 'schedule' ? 'Scheduled' : r.trigger === 'retry' ? 'Retry' : 'Run now'}${r.turns ? ` · ${r.turns} turns` : ''}` : r.reel,
      status: r.status, durationSec: dur(r.startedAt, r.endedAt), failedAt: r.status !== 'done' && r.status !== 'running' ? r.endedAt : undefined, error: r.error, cause: r.error ? explain(r.error) : undefined, summary: r.summary });
  }
  for (const f of ls(F('runs')).filter((x) => x.endsWith('.json') && x !== 'state.json' && x !== 'current.json')) {
    const r = readJson<any>(F('runs', f), null); if (!r?.reel || r.reel.startsWith('_')) continue;
    const bad = (r.steps ?? []).find((s: any) => s.status === 'failed');
    out.push({ id: `steps:${f.replace('.json', '')}`, reel: r.reel, endedAt: r.endedAt, at: r.startedAt, kind: 'Reel steps', what: r.reel, status: r.status, durationSec: dur(r.startedAt, r.endedAt),
      failedStep: bad?.name, failedAt: bad?.at ?? (r.status === 'failed' || r.status === 'interrupted' ? r.endedAt : undefined),
      error: bad?.note || (r.status === 'interrupted' || r.status === 'failed' ? r.note : undefined), cause: bad?.note || r.status === 'interrupted' ? explain(bad?.note || r.note) : undefined,
      summary: (r.steps ?? []).filter((s: any) => s.status === 'done').map((s: any) => s.name).join(' → ') });
  }
  for (const d of ls(F('styles'))) {
    const m = readJson<any>(F('styles', d, 'meta.json'), null); if (!m) continue;
    out.push({ id: `style:${d}`, endedAt: m.updatedAt, at: m.createdAt, kind: 'Style Clone', what: m.name ?? d, status: m.status, error: m.error, cause: m.error ? explain(m.error) : undefined, failedAt: m.status === 'failed' ? m.updatedAt : undefined });
  }
  return out.filter((j) => j.at).sort((a, b) => b.at.localeCompare(a.at));
}

export function logsApi(p: string, url: URL): unknown {
  if (p === 'summary') return summary(Math.min(365, Math.max(1, (Number(url.searchParams.get('days')) || 7))));
  if (p === 'prompts') return prompts();
  if (p === 'prompt') return { text: promptText(url.searchParams.get('id') ?? '') };
  if (p === 'jobs') return jobs().slice(0, 300);
  if (p === 'calls') return usage().slice(0, 500);
  return { error: 'unknown' };
}
