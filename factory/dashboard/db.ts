// The factory's activity database: every reel, step, job, Claude run, ElevenLabs call, prompt, topic, style, report
// and settings change, in one place you can query.
//
// Where it lives
//  - No DATABASE_URL: a SQLite file, factory/data/factory.db, on this laptop. Nothing to install.
//  - DATABASE_URL=postgres://user:password@host:5432/reelfactory (in .env.local, or the API keys page): a PostgreSQL
//    database, e.g. on a VPS. The same tables and queries are used for both (Bun's SQL client speaks both).
//
// How it is filled
//  The factory keeps writing its normal files (they stay the source of truth, so nothing is lost if the database is
//  away). Every 2 minutes the dashboard reads those files and writes whatever is new or changed into the database
//  (upserts keyed by id, compared by a hash, so it is cheap and can be re-run any time). If the VPS can't be
//  reached, the sync is tried again next time and catches up.
import { SQL } from 'bun';
import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { explain, jobs, promptText, prompts, usage } from './logs';

const ROOT = path.resolve(import.meta.dir, '..', '..');
const F = (...p: string[]) => path.join(ROOT, 'factory', ...p);
const readJson = <T = any>(p: string, fb: T): T => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fb; } };
const readText = (p: string) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);
const ls = (d: string) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
const hash = (v: unknown) => createHash('sha1').update(JSON.stringify(v)).digest('hex');
const js = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v));
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const b = (v: unknown) => (v === true ? 1 : v === false ? 0 : null);

export const SQLITE_FILE = F('data', 'factory.db');

/** DATABASE_URL from the environment or .env.local (read fresh, so a new value applies on the next sync). */
function dbUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const env = readText(path.join(ROOT, '.env.local')) ?? '';
  const m = env.match(/^\s*DATABASE_URL\s*=\s*["']?([^"'\r\n]+)["']?\s*$/m);
  return m && !/paste|xxxx/i.test(m[1]!) ? m[1]!.trim() : null;
}
/** Where the data goes, with the password hidden. */
export const describeUrl = (u: string | null) => (u ? u.replace(/\/\/([^:@/]+):[^@/]*@/, '//$1:••••@') : `SQLite file ${path.relative(ROOT, SQLITE_FILE)}`);

// ------------------------------------------------------------------ tables (portable SQL: SQLite and PostgreSQL)
type Col = [name: string, type: string];
const T = (cols: string): Col[] => cols.trim().split(/\s*,\s*/).map((c) => c.split(/\s+/) as Col);
export const TABLES: Record<string, { about: string; cols: Col[] }> = {
  reels: { about: 'Every reel: topic, recipe, status, length, script, voice text, caption, files', cols: T(`id TEXT, title TEXT, topic TEXT, category TEXT, format TEXT, theme TEXT, caption_style TEXT, hook TEXT, style TEXT, music TEXT, scenes TEXT, status TEXT, stage TEXT, created_at TEXT, updated_at TEXT, duration_sec DOUBLE_PRECISION, render_minutes DOUBLE_PRECISION, script_words INTEGER, problems TEXT, warnings TEXT, error TEXT, script TEXT, voice_text TEXT, post_text TEXT, files TEXT, recipe TEXT, meta TEXT`) },
  reel_status_history: { about: 'Each status change of each reel, with time and note', cols: T(`id TEXT, reel_id TEXT, at TEXT, status TEXT, note TEXT`) },
  reel_steps: { about: 'Each step of each factory pass over a reel (script, check, voice, timing, mix, stills, render, export)', cols: T(`id TEXT, run_id TEXT, reel_id TEXT, step_no INTEGER, name TEXT, stage TEXT, status TEXT, note TEXT, at TEXT`) },
  jobs: { about: 'Every job (Claude run, final render, reel steps, Style Clone) with when, where and why it failed', cols: T(`id TEXT, kind TEXT, what TEXT, reel_id TEXT, status TEXT, started_at TEXT, ended_at TEXT, duration_sec INTEGER, failed_step TEXT, failed_at TEXT, error TEXT, cause TEXT, summary TEXT`) },
  claude_runs: { about: 'Every Claude Code run: trigger, turns, tools, tokens, cost, outcome, the full prompt', cols: T(`id TEXT, trigger_type TEXT, status TEXT, started_at TEXT, ended_at TEXT, duration_sec INTEGER, turns INTEGER, tools INTEGER, tokens_in BIGINT, tokens_out BIGINT, cache_read BIGINT, cache_write BIGINT, cost_usd DOUBLE_PRECISION, model TEXT, summary TEXT, error TEXT, cause TEXT, prompt TEXT`) },
  api_calls: { about: 'Every call to ElevenLabs (voice, word timing, credit check) and Claude', cols: T(`id TEXT, at TEXT, service TEXT, kind TEXT, reel_id TEXT, chars INTEGER, ok INTEGER, error TEXT, cause TEXT, turns INTEGER, duration_sec INTEGER, tokens_in BIGINT, tokens_out BIGINT, cost_usd DOUBLE_PRECISION, recovered INTEGER, details TEXT`) },
  prompts: { about: 'Every prompt sent: voice text to ElevenLabs, briefs and run instructions to Claude (full text)', cols: T(`id TEXT, to_service TEXT, kind TEXT, reel_id TEXT, at TEXT, chars INTEGER, title TEXT, body TEXT`) },
  topics: { about: 'The topic bank and which topics were used when', cols: T(`id TEXT, title TEXT, category TEXT, angle TEXT, hook TEXT, status TEXT, used_on TEXT, data TEXT`) },
  styles: { about: 'Style Clone looks', cols: T(`id TEXT, name TEXT, status TEXT, created_at TEXT, updated_at TEXT, summary TEXT, meta TEXT`) },
  queue: { about: 'Requests in the work queue (new reel, style clone)', cols: T(`id TEXT, type TEXT, reel_id TEXT, status TEXT, requested_at TEXT, started_at TEXT, data TEXT`) },
  reports: { about: 'The daily reports the factory writes', cols: T(`id TEXT, day TEXT, body TEXT`) },
  config_history: { about: 'Each version of settings.json and brand facts, kept when they change', cols: T(`id TEXT, name TEXT, seen_at TEXT, body TEXT`) },
};
const SYNC_TABLE = `CREATE TABLE IF NOT EXISTS sync_runs (id TEXT PRIMARY KEY, at TEXT, ok INTEGER, rows_written INTEGER, duration_ms INTEGER, error TEXT)`;
const ddl = (name: string, cols: Col[]) =>
  `CREATE TABLE IF NOT EXISTS ${name} (${cols.map(([c, t]) => `${c} ${t.replace('_', ' ')}${c === 'id' ? ' PRIMARY KEY' : ''}`).join(', ')}, row_hash TEXT)`;
const INDEXES = ['reels(created_at)', 'reel_status_history(reel_id)', 'reel_steps(reel_id)', 'jobs(started_at)', 'jobs(status)', 'claude_runs(started_at)', 'api_calls(at)', 'api_calls(service)', 'prompts(at)'];

// ------------------------------------------------------------------ collect rows from the factory's files
type Row = Record<string, unknown> & { id: string };
const voiceOf = (script: string | null) => (script ? ((script.split(/^## Voice\s*$/m)[1] ?? '').split(/^## /m)[0] ?? '').trim() || null : null);

export function collect(): Record<string, Row[]> {
  const out: Record<string, Row[]> = Object.fromEntries(Object.keys(TABLES).map((t) => [t, []]));
  const reelIds = ls(F('reels')).filter((d) => !d.startsWith('_') && fs.existsSync(F('reels', d, 'meta.json')));

  for (const id of reelIds) {
    const d = F('reels', id), m = readJson<any>(path.join(d, 'meta.json'), {}), r = m.recipe ?? readJson<any>(path.join(d, 'recipe.json'), {});
    const script = readText(path.join(d, 'script.md')), voice = voiceOf(script);
    const hist: any[] = m.statusHistory ?? [];
    out.reels.push({ id, title: m.title, topic: m.topic ?? r.topic, category: r.category, format: r.format, theme: r.theme, caption_style: r.captionStyle, hook: r.hook,
      style: r.style, music: r.musicTitle ?? r.music ?? m.music, scenes: js(m.scenes ?? r.scenes), status: m.status, stage: m.stage, created_at: m.createdAt,
      updated_at: hist.at(-1)?.at ?? m.createdAt, duration_sec: n(m.durationSec), render_minutes: n(m.renderMinutes), script_words: voice ? voice.split(/\s+/).length : null,
      problems: js(m.problems), warnings: js(m.warnings), error: m.error ?? null, script, voice_text: voice, post_text: readText(path.join(d, 'post.md')),
      files: js(m.files ?? ls(d).filter((f) => /\.(mp4|mp3|wav|jpg|png)$/i.test(f))), recipe: js(r), meta: js(m) });
    hist.forEach((h, i) => out.reel_status_history.push({ id: `${id}#${i}`, reel_id: id, at: h.at, status: h.status, note: h.note ?? null }));
  }

  for (const f of ls(F('runs')).filter((x) => x.endsWith('.json') && x !== 'state.json' && x !== 'current.json')) {
    const r = readJson<any>(F('runs', f), null); if (!r?.reel) continue;
    const runId = f.replace('.json', '');
    (r.steps ?? []).forEach((s: any, i: number) => out.reel_steps.push({ id: `${runId}#${i}`, run_id: runId, reel_id: r.reel, step_no: i + 1, name: s.name, stage: s.stage, status: s.status, note: s.note || null, at: s.at }));
  }

  for (const j of jobs()) out.jobs.push({ id: j.id, kind: j.kind, what: j.what, reel_id: j.reel ?? null, status: j.status, started_at: j.at, ended_at: j.endedAt ?? null, duration_sec: n(j.durationSec),
    failed_step: j.failedStep ?? null, failed_at: j.failedAt ?? null, error: j.error ?? null, cause: j.cause ?? null, summary: j.summary ?? null });

  const logged = new Map(usage().filter((u) => u.service === 'claude' && u.id).map((u) => [u.id!, u]));
  for (const f of ls(F('runs', 'engine')).filter((x) => /-claude\.json$/.test(x))) {
    const r = readJson<any>(F('runs', 'engine', f), null); if (!r) continue;
    const u = logged.get(r.id), t = r.tokens ?? u?.tokens ?? {};
    out.claude_runs.push({ id: r.id, trigger_type: r.trigger, status: r.status, started_at: r.startedAt, ended_at: r.endedAt ?? null, duration_sec: r.durationMs ? Math.round(r.durationMs / 1000) : null,
      turns: n(r.turns), tools: n(r.tools), tokens_in: n(t.input), tokens_out: n(t.output), cache_read: n(t.cacheRead), cache_write: n(t.cacheWrite), cost_usd: n(r.costUsd ?? u?.costUsd),
      model: r.model ?? null, summary: r.summary ?? null, error: r.error ?? null, cause: r.error ? explain(r.error) : null, prompt: readText(F('runs', 'engine', `${r.id}.prompt.md`)) });
  }

  for (const u of usage()) {
    const { at, service, kind, reel, chars, ok, error, turns, durationSec, tokens, costUsd, recovered, ...rest } = u as any;
    out.api_calls.push({ id: hash([at, service, kind, reel, rest.id ?? null, recovered ? 'r' : '']).slice(0, 20), at, service, kind, reel_id: reel ?? null, chars: n(chars), ok: b(ok), error: error ?? null,
      cause: ok === false ? explain(error) : null, turns: n(turns), duration_sec: n(durationSec), tokens_in: n(tokens?.input), tokens_out: n(tokens?.output), cost_usd: n(costUsd), recovered: b(!!recovered), details: js(rest) });
  }

  for (const p of prompts()) out.prompts.push({ id: p.id, to_service: p.to, kind: p.kind, reel_id: p.reel ?? null, at: p.at, chars: n(p.chars), title: p.title, body: promptText(p.id) });

  const tb = readJson<any>(F('topics', 'topics.json'), {});
  for (const t of (Array.isArray(tb) ? tb : tb.topics) ?? []) out.topics.push({ id: t.id, title: t.title, category: t.category, angle: t.angle, hook: t.hook, status: t.status ?? null, used_on: t.usedOn ?? null, data: js(t) });

  for (const d of ls(F('styles'))) {
    const m = readJson<any>(F('styles', d, 'meta.json'), null); if (!m) continue;
    out.styles.push({ id: d, name: m.name ?? d, status: m.status, created_at: m.createdAt, updated_at: m.updatedAt ?? null, summary: typeof m.summary === 'string' ? m.summary : js(m.summary), meta: js(m) });
  }

  for (const f of ls(F('queue')).filter((x) => x.endsWith('.json'))) {
    const q = readJson<any>(F('queue', f), null); if (!q) continue;
    out.queue.push({ id: f.replace('.json', ''), type: q.type, reel_id: q.reel ?? null, status: q.status ?? null, requested_at: q.requestedAt ?? null, started_at: q.startedAt ?? null, data: js(q) });
  }

  for (const f of ls(F('runs', 'reports')).filter((x) => x.endsWith('.md'))) out.reports.push({ id: f.replace('.md', ''), day: f.replace('.md', ''), body: readText(F('runs', 'reports', f)) });

  // settings and brand facts: one row per distinct version (secrets are never in these files; keys live in .env.local)
  for (const [name, file] of [['settings', F('settings.json')], ['brand-facts', F('brand', 'facts.json')]] as const) {
    const body = readText(file); if (!body) continue;
    out.config_history.push({ id: `${name}:${hash(body).slice(0, 16)}`, name, seen_at: new Date(fs.statSync(file).mtimeMs).toISOString(), body });
  }
  return out;
}

// ------------------------------------------------------------------ the connection and the sync
let sql: SQL | null = null, sqlUrl: string | null | undefined; // undefined = not opened yet
const known = new Map<string, Map<string, string>>(); // table -> id -> row_hash already in the database
export const dbState = { kind: 'sqlite' as 'sqlite' | 'postgres', where: '', lastSync: null as null | { at: string; ok: boolean; rowsWritten: number; ms: number; error?: string }, syncing: false };

async function open() {
  const url = dbUrl();
  if (sql && url === sqlUrl) return sql;
  if (sql) { try { await sql.close(); } catch {} sql = null; known.clear(); }
  if (url && !/^postgres(ql)?:\/\//i.test(url)) throw new Error('DATABASE_URL must start with postgres:// (or leave it empty to use the SQLite file).');
  if (!url) fs.mkdirSync(path.dirname(SQLITE_FILE), { recursive: true });
  const s = new SQL(url ?? `sqlite://${SQLITE_FILE.split(path.sep).join('/')}`, url ? { max: 3, idleTimeout: 60, connectionTimeout: 15 } : {});
  dbState.kind = url ? 'postgres' : 'sqlite'; dbState.where = describeUrl(url);
  for (const [name, t] of Object.entries(TABLES)) await s.unsafe(ddl(name, t.cols));
  await s.unsafe(SYNC_TABLE);
  for (const ix of INDEXES) await s.unsafe(`CREATE INDEX IF NOT EXISTS ix_${ix.replace(/\W+/g, '_').replace(/_$/, '')} ON ${ix}`);
  // what's already there, so only new or changed rows are written
  for (const name of Object.keys(TABLES)) known.set(name, new Map((await s.unsafe(`SELECT id, row_hash FROM ${name}`)).map((r: any) => [r.id, r.row_hash])));
  sql = s; sqlUrl = url;
  return s;
}

/** Write new and changed rows. Safe to run any time; returns how many rows were written. */
export async function syncDb(): Promise<NonNullable<typeof dbState.lastSync>> {
  if (dbState.syncing) return dbState.lastSync ?? { at: new Date().toISOString(), ok: false, rowsWritten: 0, ms: 0, error: 'A sync is already running.' };
  dbState.syncing = true;
  const t0 = Date.now(), at = new Date().toISOString();
  let written = 0;
  try {
    const s = await open();
    const data = collect();
    await s.begin(async (tx) => {
      for (const [name, rows] of Object.entries(data)) {
        const cols = TABLES[name]!.cols.map(([c]) => c), have = known.get(name)!;
        const upsert = `INSERT INTO ${name} (${cols.join(', ')}, row_hash) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}, $${cols.length + 1})
          ON CONFLICT (id) DO UPDATE SET ${[...cols.slice(1), 'row_hash'].map((c) => `${c} = excluded.${c}`).join(', ')}`;
        for (const r of rows) {
          const h = hash(r);
          if (have.get(r.id) === h) continue;
          await tx.unsafe(upsert, [...cols.map((c) => (r[c] === undefined ? null : r[c])), h]);
          have.set(r.id, h); written++;
        }
      }
    });
    dbState.lastSync = { at, ok: true, rowsWritten: written, ms: Date.now() - t0 };
  } catch (e) {
    known.clear(); if (sql) { try { await sql.close(); } catch {} sql = null; } // re-read what's there on the next try
    dbState.lastSync = { at, ok: false, rowsWritten: 0, ms: Date.now() - t0, error: String((e as Error).message ?? e).slice(0, 400) };
  } finally { dbState.syncing = false; }
  try { if (sql) await sql.unsafe('INSERT INTO sync_runs (id, at, ok, rows_written, duration_ms, error) VALUES ($1, $2, $3, $4, $5, $6)', [at, at, dbState.lastSync.ok ? 1 : 0, written, dbState.lastSync.ms, dbState.lastSync.error ?? null]); } catch {}
  return dbState.lastSync;
}

/** For the dashboard: where the data is, how many rows each table has, the last sync. */
export async function dbStatus() {
  const counts: Record<string, number | null> = {};
  try {
    const s = await open();
    for (const name of Object.keys(TABLES)) counts[name] = Number((await s.unsafe(`SELECT count(*) AS c FROM ${name}`))[0]?.c ?? 0);
  } catch (e) { return { kind: dbState.kind, where: describeUrl(dbUrl()), ok: false, error: String((e as Error).message ?? e), lastSync: dbState.lastSync, tables: [] }; }
  return { kind: dbState.kind, where: dbState.where, ok: true, lastSync: dbState.lastSync, syncing: dbState.syncing,
    sizeMb: dbState.kind === 'sqlite' && fs.existsSync(SQLITE_FILE) ? +(fs.statSync(SQLITE_FILE).size / 1048576).toFixed(2) : null,
    tables: Object.entries(TABLES).map(([name, t]) => ({ name, about: t.about, rows: counts[name] })) };
}

let timer: ReturnType<typeof setInterval> | null = null;
/** Sync now and every 2 minutes. */
export function startDbSync(everyMs = 120_000) {
  if (timer) return;
  setTimeout(() => void syncDb(), 3000);
  timer = setInterval(() => void syncDb(), everyMs);
}
