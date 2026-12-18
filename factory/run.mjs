#!/usr/bin/env node
// Top Grills reel factory runner.  Run from anywhere:  node factory/run.mjs <command>
//
//   new [--topic <id>] [--style '<json>']   pick a fresh recipe (scripts/variety.mjs), create factory/reels/<date>-<topic>/
//                                           with recipe.json + brief.md, status "needs-script". Claude then writes
//                                           script.md + spec.json (see .claude/skills/reel-factory/SKILL.md).
//   continue <id> [--pause-after-stills] [--quality draft|final] [--from <stage>] [--force]
//                                           run the remaining stages: validate → voice → align → data → mix → stills →
//                                           render → export → done. Stops (exit 0) when it needs a person (voice in
//                                           "manual-website" mode) or Claude (stills review with --pause-after-stills).
//   validate <id>                           only check script.md + spec.json (exit 1 on errors)
//   queue                                   take the next job from factory/queue and run it (prints a JSON summary)
//   status [<id>]                           show a reel's stage, or the last runs
//
// Progress for the dashboard: factory/runs/current.json (live), factory/runs/<stamp>-<id>.json (history),
// factory/reels/<id>/run.log (full log). Only one run at a time (factory/runs/lock).
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { CAPTIONS, FONT_PAIRS, LOOKS, TRANSITIONS, HOOK_FOR_TOPIC, musicFor, musicUse, musicFamily, recentMusicFamilies, MUSIC_FAMILIES, inSeason, topicGroup, recentGroups, nextGroupRule } from "../scripts/variety.mjs";
import { flowShots, voiceLines, buildPrompt, checkPlan, conceptMarkdown, regenPrompt, shotIngredients } from "./flow.mjs";
import { makeClip, omniCost, OMNI_DEFAULTS } from "./omni.mjs";
import * as ELEVEN from "./eleven-video.mjs";
import { notify } from "./notify.mjs";
import { scoreReel, scoreSummary, scriptHints, predictReel, SILENT_TAIL_S, SHARE_ASK } from "./scorecard.mjs";
import { scanInbox, inboxDir, missingShots } from "./flow-inbox.mjs";
import * as CLIP from "../scripts/clip_spec.mjs";
import { validateMotion, motionTexts } from "../scripts/motion_cards.mjs";
import { soundProfile } from "../scripts/audio_profile.mjs";
import { logUsage } from "../scripts/usage_log.mjs";
import { checkVoice, claimProblems, brandHeard } from "../scripts/voice_check.mjs";
import { HOOK_TYPES, isSceneHook, hookBriefBlock, speakers } from "./hooks.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);
const F = (...p) => path.join(ROOT, "factory", ...p);
const APP = path.join(ROOT, "motion-as-code", "app");
// bun: BUN_EXE, else the winget install of whoever runs this (not one PC's user folder), else bun on the PATH
const WINGET_BUN = process.platform === "win32" && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Packages", "Oven-sh.Bun_Microsoft.Winget.Source_8wekyb3d8bbwe", "bun-windows-x64", "bun.exe") : "";
const BUN = process.env.BUN_EXE ?? (WINGET_BUN && fs.existsSync(WINGET_BUN) ? WINGET_BUN : "bun");
const PORT = Number(process.env.FACTORY_RENDER_PORT ?? 5195);
const STAGES = ["script", "validate", "images", "voice", "align", "data", "mix", "stills", "render", "export", "done"];
const LABEL = { analyze: "Look at the clips", qc: "Clip check (AI)", edit: "Edit plan (AI)", script: "Script + spec", validate: "Check facts & spec", images: "AI images", voice: "Voice", align: "Word timing", data: "Timing data", mix: "Music + SFX", stills: "QA stills", render: "Render", check: "Final check (factory)", export: "Exports + caption", done: "Ready for review" };

// ------------------------------------------------------------------ small helpers
const readJson = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fb; } };
const writeJson = (p, d) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}-${Math.random().toString(36).slice(2, 8)}.tmp`; // own name: the dashboard writes the same files
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2) + "\n");
  try { fs.renameSync(tmp, p); } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
};
const now = () => new Date().toISOString();
const today = () => new Date().toLocaleDateString("en-CA"); // local date (India), YYYY-MM-DD
const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || `reel-${Date.now().toString(36)}`; // e.g. an all-Gujarati title
// letters of any script (Gujarati, Devanagari …) count: only spaces and punctuation are dropped
const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
let APPROVED_RERUN = false; // set by continue: an approved reel's data is rebuilt before its render (no score gate then)
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const settings = () => readJson(F("settings.json"), {});
/** The AI that runs the factory (dashboard → AI engine), named in the notes the owner reads (owner, 15 Dec 2026). */
const AI_NAMES = { claude: "Claude", codex: "Codex", gemini: "Gemini", antigravity: "Antigravity", opencode: "OpenCode", copilot: "Copilot" };
const ai = () => AI_NAMES[settings().engine?.agent] ?? "Claude";
/** Reel score rules (settings.json "scorecard"): target 5 = every hook / body / close rule met before the render. */
// REEL_SCORECARD_ENFORCE=0: tests that use a sample reel turn the gate off (real runs never set it)
const scoreCfg = () => ({ enforce: true, target: 5, maxRounds: 3, improveRounds: 1, creedom: false, ...(settings().scorecard ?? {}), ...(process.env.REEL_SCORECARD_ENFORCE === "0" ? { enforce: false } : {}) });
/** Brand facts (REEL_FACTS_FILE lets tests use a copy). */
const FACTS_FILE = process.env.REEL_FACTS_FILE || F("brand", "facts.json");
const brandFacts = () => readJson(FACTS_FILE, {});
const DEFAULT_BANNED = []; // since 4 Dec 2026 iron-grill comparisons and places are allowed (owner); facts.json bannedWords still applies
/** Languages reels can be made in (facts.json voice.languages), e.g. hinglish, gujarati. */
function languages() {
  const v = brandFacts().voice ?? {};
  return v.languages && Object.keys(v.languages).length ? v.languages : { hinglish: { label: "Hinglish", language: v.language, tone: v.tone, lengthSeconds: v.lengthSeconds, wordsPerSecond: 2.2 } };
}
/** The language a reel is written in: spec.language, else the recipe's, else hinglish. */
function reelLang(id) {
  const spec = readJson(path.join(reelDir(id), "spec.json"), {}), meta = readJson(path.join(reelDir(id), "meta.json"), {});
  return spec.language ?? meta.recipe?.language ?? readJson(path.join(reelDir(id), "recipe.json"), {}).language ?? "hinglish";
}
/** Wrong claims in a script's words (banned words, a warranty that is not the confirmed one). */
const scriptClaims = (text) => claimProblems(String(text ?? "").replace(/\[[^\]]*\]/g, " ").replace(/\*/g, ""), { banned: brand().banned, warrantyYears: brandFacts().product?.warrantyYears ?? 7 });
/** The right words for wrong claims (facts.json "corrections": [{ say, fix }]), e.g. દસ વર્ષની વોરંટી → સાત વર્ષની સર્વિસ વોરંટી. */
function fixClaims(text) {
  let t = String(text ?? "");
  for (const c of brandFacts().corrections ?? []) if (c?.say && typeof c.fix === "string") t = t.split(c.say).join(c.fix);
  return t;
}
/** Everything a reel takes from the brand facts, with safe defaults (lang = a key of voice.languages). */
function brand(lang = "hinglish") {
  const f = brandFacts(), c = f.company ?? {}, v = f.voice ?? {};
  const L = languages()[lang] ?? {};
  const len = Array.isArray(L.lengthSeconds) ? L.lengthSeconds : v.lengthSeconds;
  const [secMin, secMax] = Array.isArray(len) && len.length === 2 ? len.map(Number) : [40, 60];
  // spoken words per second (Hinglish with Raju 2.2, measured; Gujarati 2.33 on the owner's 46 voiceovers)
  const wps = Number(L.wordsPerSecond) || 2.2;
  return {
    facts: f, company: c, name: c.name || "Top Grills", website: c.website || "",
    cta: (c.website || "").toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/\./g, " dot "), // "topgrills dot in"
    lang, langLabel: L.label ?? lang, language: L.language || v.language || "Hinglish (Roman script)", tone: L.tone ?? v.tone ?? "",
    numbersAs: L.numbers ?? "Hindi words (chaar sau tees, do point paanch, saat saal)", wps,
    secMin, secMax, words: [Math.round(secMin * wps * 1.1), Math.round(secMax * wps)], // sweet spot
    banned: [...new Set([...(Array.isArray(f.bannedWords) ? f.bannedWords : DEFAULT_BANNED)].map((x) => String(x).trim().toLowerCase()).filter(Boolean))],
    ticker: Array.isArray(f.ticker) && f.ticker.length ? f.ticker.map((x) => String(x).toUpperCase()).join("   ·   ") + "   ·   " : null,
  };
}
/** Who the reels speak to (brand facts "audience", from Creedom's profile of the account): a brief section. Seasons
 *  ("MM-DD to MM-DD: what") are listed only while they are on (and 10 days before), so festivals stay in season. */
function audienceBlock(B) {
  const a = B.facts.audience;
  if (!a || typeof a !== "object") return "";
  const md = (d) => d.getMonth() * 100 + d.getDate() + 100; // MMDD
  const today = md(new Date()), soon = md(new Date(Date.now() + 10 * 864e5));
  const inSeason = (Array.isArray(a.seasons) ? a.seasons : []).filter((x) => {
    const m = String(x).match(/^(\d{2})-(\d{2}) to (\d{2})-(\d{2})/); if (!m) return false;
    const from = +m[1] * 100 + +m[2], to = +m[3] * 100 + +m[4];
    const on = (t) => (from <= to ? t >= from && t <= to : t >= from || t <= to);
    return on(today) || on(soon);
  }).map((x) => String(x).replace(/^[\d-]+ to [\d-]+:\s*/, ""));
  const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => `  - ${x}`).join("\n");
  return `
## Who is watching (brand facts → audience; strategy only, never facts to state)
- **Viewer:** ${a.viewer ?? "(not set)"}
${a.hooks ? `- **Hooks that work here:** ${a.hooks}\n` : ""}${a.doMore ? `- **Do more of:**\n${list(a.doMore)}\n` : ""}${a.doLess ? `- **Do less of:**\n${list(a.doLess)}\n` : ""}${a.formats ? `- **Formats that work:**\n${list(a.formats)}\n` : ""}${a.pillars ? `- **Content mix:**\n${list(a.pillars)}\n` : ""}${a.opportunity ? `- **Biggest opportunity:** ${a.opportunity}\n` : ""}${inSeason.length ? `- **In season now** (use it when it fits the topic):\n${list(inSeason)}\n` : ""}`;
}
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// banned words / phrases, matched whole in any script (Gujarati letters are not \w, so \b does not work for them)
const bannedRegex = (list) => (list.length ? new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${list.map(reEsc).join("|")})(?![\\p{L}\\p{M}\\p{N}])`, "giu") : null);
const reelDir = (id) => F("reels", id);

function log(id, msg) {
  const line = `[${new Date().toLocaleTimeString("en-IN")}] ${msg}`;
  console.log(line);
  if (id) fs.appendFileSync(path.join(reelDir(id), "run.log"), line + "\n");
}
/** meta.json, read safely: a file that exists but can't be read right now (Windows locks it for a moment while the
 *  dashboard replaces it) is read again, never treated as empty — that would wipe the title, recipe and history. */
function readMetaSafe(p, id) {
  if (!fs.existsSync(p)) return { id };
  for (let k = 0; k < 8; k++) {
    try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60); }
  }
  throw new Error(`could not read ${path.relative(ROOT, p)}: not saving over it`);
}
function setMeta(id, patch, note) {
  const p = path.join(reelDir(id), "meta.json");
  const m = readMetaSafe(p, id), was = m.status;
  Object.assign(m, patch);
  // a reel that moved on is no longer failed: drop the old error (it stays in statusHistory and the run files)
  if (patch.status && !["failed", "interrupted", "invalid"].includes(patch.status) && !("error" in patch)) delete m.error;
  if (patch.status) m.statusHistory = [...(m.statusHistory ?? []), { at: now(), status: patch.status, note: note ?? "" }];
  writeJson(p, m);
  // the owner hears about it on Telegram (factory/notify.mjs): a reel waits for approval
  if (patch.status === "ready" && was !== "ready" && !id.startsWith("_")) {
    const sc = m.selfCheck, score = m.scorecard?.overall ?? m.scorecard?.overall_score;
    notify("ready", `"${m.title ?? id}" is ready for your approval${score ? ` (score ${score}/5)` : ""}.${sc?.gaveUp ? ` Open points the factory could not fix: ${(sc.open ?? []).slice(0, 3).join(" · ")}` : ""}`, { reel: id, key: `ready:${id}:${m.statusHistory.length}` });
  }
  return m;
}
/** Run a command, streaming output to the reel log. Resolves { code, out }. */
function run(id, cmd, argv, opts = {}) {
  return new Promise((resolve) => {
    log(id, `$ ${path.basename(cmd)} ${argv.join(" ")}`);
    const p = spawn(cmd, argv, { cwd: opts.cwd ?? ROOT, env: { ...process.env, ...(opts.env ?? {}) }, windowsHide: true });
    let out = "";
    const onData = (d) => { const s = d.toString(); out += s; opts.onData?.(s); if (id) fs.appendFileSync(path.join(reelDir(id), "run.log"), s.replace(/\r(?!\n)/g, "\n")); };
    p.stdout.on("data", onData); p.stderr.on("data", onData);
    p.on("close", (code) => resolve({ code, out }));
    p.on("error", (e) => resolve({ code: -1, out: String(e) }));
  });
}

// ------------------------------------------------------------------ progress (dashboard) + lock
let progress = null;
function startProgress(id, stages = STAGES) {
  progress = { reel: id, startedAt: now(), status: "running", steps: stages.map((s) => ({ name: LABEL[s], stage: s, status: "pending", note: "" })) };
  writeJson(F("runs", "current.json"), progress);
}
function step(stage, status, note = "") {
  if (!progress) return;
  const s = progress.steps.find((x) => x.stage === stage);
  if (s) { s.status = status; s.note = note; s.at = now(); }
  writeJson(F("runs", "current.json"), progress);
}
function endProgress(status, note = "") {
  if (!progress) return;
  progress.status = status; progress.note = note; progress.endedAt = now();
  writeJson(F("runs", `${progress.startedAt.replace(/[:.]/g, "-")}-${progress.reel}.json`), progress);
  try { fs.unlinkSync(F("runs", "current.json")); } catch {}
  progress = null;
}
let locked = false;
/** Is this process still running? (signal 0 only checks; works on Windows, macOS and Linux) */
const pidAlive = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
/** Is this pid still a node process? After a force-kill Windows can give the pid to any other program. */
function isNode(pid) {
  const r = process.platform === "win32"
    ? spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8" })
    : spawnSync("ps", ["-p", String(pid), "-o", "comm="], { encoding: "utf8" });
  return r.status !== 0 || !r.stdout ? true : /node|bun/i.test(r.stdout); // can't tell: assume it is
}
// a lock counts while its process is alive, is node, and is younger than 12 h (a final render takes 1–3 h)
const lockLive = (l) => pidAlive(l.pid) && isNode(l.pid) && !(Date.now() - Date.parse(l.at ?? "") > 12 * 3600e3);
function lock() {
  if (locked) return; // already held by this process (queue → continue)
  const p = F("runs", "lock");
  fs.mkdirSync(F("runs"), { recursive: true });
  const data = JSON.stringify({ pid: process.pid, at: now(), reel: args[1] ?? null });
  // "wx" creates the file only if it doesn't exist: two runs started at the same moment can't both get the lock
  for (let attempt = 0; attempt < 3 && !locked; attempt++) {
    try { fs.writeFileSync(p, data, { flag: "wx" }); locked = true; }
    catch (e) {
      if (e.code !== "EEXIST") throw e;
      const seen = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "", l = (() => { try { return JSON.parse(seen); } catch { return {}; } })();
      if (lockLive(l)) throw new Error(`Another run is active (pid ${l.pid}, reel ${l.reel}). Wait for it to finish.`);
      // left behind by a crashed or force-killed run: move it aside atomically (only one process can), and if what
      // we moved is not the stale lock we read (another run took it in between), put it back and stop
      const aside = `${p}.stale-${process.pid}`;
      try { fs.renameSync(p, aside); } catch { continue; }
      const moved = fs.readFileSync(aside, "utf8");
      if (moved !== seen) { try { fs.linkSync(aside, p); } catch {} try { fs.unlinkSync(aside); } catch {} throw new Error("Another run just started. Wait for it to finish."); }
      try { fs.unlinkSync(aside); } catch {}
    }
  }
  if (!locked) throw new Error("could not take the run lock");
  const release = () => { try { fs.unlinkSync(p); } catch {} };
  process.on("exit", release);
  process.on("SIGINT", () => { release(); process.exit(130); });
  process.on("SIGTERM", () => { release(); process.exit(143); });
}

// ------------------------------------------------------------------ recovery + disk
/**
 * After a crash, power cut or closed laptop: when no run is really going on, reels left "rendering" go back to
 * "stills ready" (so they are rendered again) and the stale live progress is closed. Safe to call any time.
 */
function recover() {
  const lp = F("runs", "lock"), l = readJson(lp, null);
  if (l?.pid && lockLive(l)) return { recovered: [], note: "a run is going on" };
  if (l) try { fs.unlinkSync(lp); } catch {}
  const cur = readJson(F("runs", "current.json"), null);
  if (cur) {
    Object.assign(cur, { status: "interrupted", note: "The run stopped unexpectedly (crash, power cut or closed laptop).", endedAt: now() });
    writeJson(F("runs", `${String(cur.startedAt ?? now()).replace(/[:.]/g, "-")}-${cur.reel ?? "run"}.json`), cur);
    try { fs.unlinkSync(F("runs", "current.json")); } catch {}
  }
  const recovered = [];
  for (const d of fs.readdirSync(F("reels")).filter((x) => !x.startsWith("_"))) {
    const m0 = readJson(path.join(reelDir(d), "meta.json"), {});
    if (m0.status !== "rendering") continue;
    const wasQueued = (m0.statusHistory ?? []).slice(-4).some((h) => h.status === "render-queued");
    setMeta(d, { status: wasQueued ? "render-queued" : "stills-ready", stage: "render" }, "The render was interrupted (crash, power cut or closed laptop): it will be rendered again");
    try { fs.rmSync(path.join(reelDir(d), "master.new.mp4"), { force: true }); } catch {}
    recovered.push(d);
  }
  return { recovered, closedProgress: !!cur };
}
const freeGB = () => { try { const st = fs.statfsSync(ROOT); return (st.bavail * st.bsize) / 1e9; } catch { return Infinity; } };
function dirBytes(p) {
  let n = 0;
  try { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const q = path.join(p, e.name); n += e.isDirectory() ? dirBytes(q) : fs.statSync(q).size; } } catch {}
  return n;
}

// ------------------------------------------------------------------ voice script parsing (same rules as align.mjs / mac_data.mjs)
/** The spoken words of ## Voice, as a short hash: *key word* stars, punctuation, case and spacing don't count, so a
 *  caption or punctuation tweak (e.g. a score round adding "?") doesn't pay ElevenLabs for a new voice or new timings. */
function voiceHash(id) {
  const words = scriptParts(id).voice.replace(/\*/g, "").toLowerCase().replace(/[.,!?;:"'“”‘’…–—()-]/g, " ").replace(/\s+/g, " ").trim();
  return createHash("sha1").update(words).digest("hex").slice(0, 12);
}
/** The hash voices made before 11 Dec 2026 were saved with (stars and spacing only). */
const voiceHashOld = (id) => createHash("sha1").update(scriptParts(id).voice.replace(/\*/g, "").replace(/\s+/g, " ").trim()).digest("hex").slice(0, 12);
function scriptParts(id) {
  const raw = fs.readFileSync(path.join(reelDir(id), "script.md"), "utf8");
  const sec = (name) => raw.split(new RegExp(`^## ${name}\\s*$`, "m"))[1]?.split(/^## /m)[0]?.trim() ?? "";
  const voice = sec("Voice");
  const lines = voice.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.replace(/\[[^\]]*\]/g, "").replace(/\*/g, "").replace(/\s+/g, " ").trim()).filter(Boolean);
  const words = lines.join(" ").split(" ").filter(Boolean);
  return { raw, voice, lines, words, caption: sec("Caption"), hashtags: sec("Hashtags"), ytTitle: sec("YouTube title"), ytTags: sec("YouTube tags"), alt: sec("Alt text"), editPlan: sec("Edit plan") };
}

// ------------------------------------------------------------------ scene ↔ script matching
// The drawn icons the `icons` scene knows (engine scenes/_icons.ts), read from the engine so new icons count at once.
let ICON_CACHE = null;
function iconNames() {
  if (ICON_CACHE) return ICON_CACHE;
  try {
    const src = fs.readFileSync(path.join(APP, "src", "scenes", "_icons.ts"), "utf8");
    const body = src.slice(src.indexOf("export const ICONS"));
    ICON_CACHE = [...body.matchAll(/^ {2}([a-z]+): \{/gm)].map((m) => m[1]);
  } catch { ICON_CACHE = []; }
  return ICON_CACHE;
}
// a number in the voice: digits (also Gujarati / Devanagari digits) or spoken number words (Hinglish, Gujarati, English)
const NUMBER_WORDS = /[0-9૦-૯०-९]|\b(ek|do|teen|chaar|char|paanch|panch|chhe|cheh|saat|aath|nau|das|bees|tees|chaalis|pachaas|sau|hazaar|hazar|lakh|crore|karod|percent|guna|one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand)\b|એક|બે|ત્રણ|ચાર|પાંચ|સાત|આઠ|નવ|દસ|વીસ|ત્રીસ|સો|હજાર|લાખ|કરોડ|ટકા|ગણું|ગણી/i;
const COMPARE_WORDS = /\b(vs|versus|ya|ki jagah|ke mukable|mukable|se behtar|se zyada|se kam|than|compared|better|instead|jabki)\b|કરતાં|સામે|બદલે|જ્યારે|કે પછી|વધુ|ઓછ/i;

// ------------------------------------------------------------------ validation
/** The voice is the owner's own finalised recording (owner, 5 Dec 2026: "don't cut anything from my audio or script"):
 *  its words are never cut, changed or flagged; brand rules apply only to text added on screen. */
const ownerVoice = (id) => !!readJson(path.join(reelDir(id), "recipe.json"), {}).voiceover?.audio;

/** Clip reels: where the last spoken word ends in the reel (s). alignment.json times are voice-relative; the voice
 *  starts at edit.json voiceStart (0.35 s). Without alignment: the voice file's length. null when there is no voice. */
function voiceEndInReel(id, e) {
  const dir = reelDir(id), at = +(e.voiceStart ?? 0.35);
  const w = (readJson(path.join(dir, "alignment.json"), {})?.words ?? []).filter((x) => String(x.text ?? "").replace(/\*/g, "").trim());
  if (w.length) return +w.at(-1).end + at;
  const vfile = path.join(dir, "voice.mp3");
  if (!fs.existsSync(vfile)) return null;
  const d = +spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", vfile], { encoding: "utf8" }).stdout.trim();
  return d > 0 ? d + at : null;
}

function validate(id) {
  const dir = reelDir(id), errors = [], warnings = [];
  const B = brand(reelLang(id)), facts = B.facts;
  if (!fs.existsSync(path.join(dir, "script.md"))) errors.push("script.md is missing");
  if (!fs.existsSync(path.join(dir, "spec.json"))) errors.push("spec.json is missing");
  if (errors.length) return { errors, warnings };
  const sp = scriptParts(id);
  const n = sp.words.length;
  if (!sp.voice) errors.push('script.md needs a "## Voice" section');
  const story = isStory(readJson(path.join(dir, "spec.json"), {}));
  const [wMin, wMax] = story ? [Math.round(45 * B.wps), Math.round(90 * B.wps)] : B.words;
  const [sMin, sMax] = story ? [45, 90] : [B.secMin, B.secMax];
  if (n < Math.round(wMin * 0.65) || n > Math.round(wMax * 1.1)) errors.push(`voice script has ${n} words: aim for ${wMin}–${wMax} (${sMin}–${sMax} s${story ? " for a story reel" : ", from brand facts"})`);
  else if (n < Math.round(wMin * 0.88) || n > wMax) warnings.push(`voice script has ${n} words (≈ ${Math.round(n / B.wps)} s); ${wMin}–${wMax} is the sweet spot`);
  // words the brand never says (Brand facts → "Words reels must never say"), in the voice AND on screen
  const bannedRe = bannedRegex(B.banned);
  const screenText = fs.existsSync(path.join(dir, "spec.json")) ? JSON.stringify(readJson(path.join(dir, "spec.json"), {}).scenes ?? []) : "";
  const banned = bannedRe ? [...(sp.voice.match(bannedRe) ?? []), ...(screenText.match(bannedRe) ?? [])] : null;
  if (banned?.length) errors.push(`banned words in the script: ${[...new Set(banned.map((x) => x.toLowerCase()))].join(", ")} (see brand rules)${ownerVoice(id) ? `: the recording says it, run: node factory/run.mjs revoice ${id}` : ""}`);
  for (const w of scriptClaims(sp.voice)) if (!/banned/.test(w)) errors.push(`the voice ${w}`);
  // places (Gujarat, cities) are allowed since 4 Dec 2026 (owner); only the office street address stays out of reels
  const addr = String(B.company.address ?? "").split(",")[0].trim();
  if (addr && [sp.voice, screenText].some((t) => t.toLowerCase().includes(addr.toLowerCase()))) errors.push(`the office address ("${addr}") is in the reel: the contact block is phone, Instagram and website only`);
  const digits = sp.voice.replace(/SS\s?3[01][46]/gi, "").match(/[\d૦-૯][\d૦-૯.,]*/g);
  if (digits) warnings.push(`digits in the voice script (${digits.join(", ")}): write numbers as ${B.numbersAs} so the voice says them the Indian way`);
  const nameSaid = [B.name, ...(B.lang === "gujarati" ? ["ટોપ ગ્રીલ્સ", "ટોપ ગ્રિલ્સ"] : [])].some((x) => bare(sp.voice).includes(bare(x)));
  if (!nameSaid) warnings.push(`the voice never says “${B.name}”`);
  if (!sp.caption) warnings.push('no "## Caption" section: post.md will have no caption text');
  if (!sp.ytTitle) warnings.push('no "## YouTube title" section (YouTube Shorts title)');
  if (!sp.alt) warnings.push('no "## Alt text" section (Instagram accessibility text)');
  // retention: a generic opener loses viewers in the first 3 s, a close without a question gets no comments
  // (what Creedom flagged on our posted reels; factory/scorecard.mjs). Not for the owner's own recording.
  // With settings scorecard.enforce (default) they are errors: fixing words now costs nothing, after the voice it costs credits.
  if (!ownerVoice(id)) (scoreCfg().enforce ? errors : warnings).push(...scriptHints(sp.raw, { wps: B.wps, hook: reelHook(id) }));
  // ---- delivery: emotion tags, questions, pauses (eleven_v3 / v4 perform the [tags]; without them it reads flat)
  // (not for a real recording: tags only steer an AI voice, and a recording is used exactly as it is)
  if (!ownerVoice(id) && /^eleven_v[34]/.test(voiceModel(id)) && sp.voice) {
    const vLines = sp.voice.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
    const tags = [...sp.voice.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim().toLowerCase());
    const emo = tags.filter((t) => !/pause|breath|inhale|exhale|^voice\b/.test(t));
    // two voices (scene hooks): every extra speaker needs spec.json "voice2"; at most two people talk
    const who = [...new Set(speakers(vLines).map((x) => x.speaker))];
    if (who.length > 2) errors.push(`${who.length} speakers in the voice (${who.join(", ")}): at most two people talk ([voice A] and one [voice B] / [voice child])`);
    else if (who.length === 2 && !readJson(path.join(reelDir(id), "spec.json"), {}).voice2) errors.push(`the voice has a second speaker ([voice ${who.find((x) => x !== "a")}]) but spec.json has no "voice2": pick a library voice that fits that person`);
    if (emo.length < 4) errors.push(`only ${emo.length} emotion tag(s) in the voice: a real person changes feeling as they talk. Use 5–9 tags like [curious] [surprised] [serious] [confident] [excited] [warmly] [chuckles] [sighs], at each change of feeling`);
    else if (new Set(emo).size < 3) errors.push(`the voice uses only ${new Set(emo).size} different emotion tag(s) (${[...new Set(emo)].join(", ")}): use at least 3 different feelings (hook → tension → proof → warm close)`);
    let run = 1;
    for (let i = 1; i < vLines.length; i++) {
      const feel = (l) => l.replace(/^\s*\[voice\s+[^\]]*\]\s*/i, "").match(/^\s*\[([^\]]+)\]/)?.[1]; // the speaker tag is not a feeling
      const a = feel(vLines[i - 1]), b = feel(vLines[i]);
      run = a && b && a.toLowerCase() === b.toLowerCase() ? run + 1 : 1;
      if (run >= 3) { warnings.push(`three lines in a row start with [${b}]: a person doesn't hold one feeling that long`); break; }
    }
    if (emo.length > vLines.length + 2) warnings.push(`${emo.length} tags for ${vLines.length} lines: too many tags make the read jumpy, keep about one per change of feeling`);
    if (!/\?/.test(sp.voice)) warnings.push("no question in the voice: one real question (to the viewer) makes it sound like talking, not reading");
    if (!/\.\.\.|…|\[(short |long )?pause\]/.test(sp.voice)) warnings.push('no pause in the voice: add "..." or [short pause] before the key reveal');
    const lens = vLines.map((l) => l.replace(/\[[^\]]*\]|\*/g, "").trim().split(/\s+/).length);
    if (lens.length >= 6 && Math.max(...lens) - Math.min(...lens) < 4) warnings.push("every line has about the same length: mix very short punches (2–3 words) with longer lines, like real speech");
    const caps = (sp.voice.replace(/\[[^\]]*\]/g, "").match(/\b[A-Z]{3,}\b/g) ?? []).filter((w) => !/^(SS|TOP|GRILLS|KN|MM|KGF)$/.test(w));
    if (caps.length > 3) warnings.push(`${caps.length} words in CAPITALS: stress at most 3 words, or the voice shouts`);
  }

  let spec;
  try { spec = JSON.parse(fs.readFileSync(path.join(dir, "spec.json"), "utf8")); } catch (e) { errors.push(`spec.json is not valid JSON: ${e.message}`); return { errors, warnings }; }
  // spoken numbers the captions would show as words ("baarah kilonewton"): each needs a `numbers` entry in spec.json
  if (B.lang === "hinglish") {
    const NUM = "ek|do|teen|chaar|char|paanch|panch|chhe|chheh|saat|aath|nau|das|gyarah|baarah|barah|terah|chaudah|pandrah|solah|satrah|atharah|unnis|bees|pachchees|tees|chaalis|chalis|pachaas|pachas|saath|sattar|assi|nabbe|sau|hazaar|hazar|lakh|point|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand";
    const UNIT = "kgf|kg|kilo|mm|kn|kilonewton|kilonewtons|saal|sal|years?|feet|foot|fit|meters?|metres?|percent|pratishat|rupaye|rupees|sq|square|minute|minutes|ghante|din|t";
    const re = new RegExp(`\\b((?:(?:${NUM})[\\s-]+)*(?:${NUM}))[\\s-]+(?:${UNIT})\\b`, "gi");
    const plain = sp.voice.replace(/\*/g, "").replace(/\[[^\]]*\]/g, "").toLowerCase();
    const covered = ["do point paanch", "chaar sau tees", "saat saal", "ek sau pachaas", "bees saal", "das saal", "pachchees sau", "assi", "aath", ...(spec.numbers ?? []).map((n) => String(n.say).toLowerCase())];
    const missing = [...new Set([...plain.matchAll(re)].map((m) => m[1].trim()).filter((p) => !covered.some((c) => c.includes(p) || p.includes(c))))];
    if (missing.length) warnings.push(`spoken numbers would show as words in the captions: ${missing.map((x) => `"${x}"`).join(", ")}: add each to spec.json "numbers" (e.g. { "say": "baarah", "show": "12" })`);
  }
  if (!Array.isArray(spec.scenes) || spec.scenes.length < 3) errors.push("spec needs at least 3 scenes");
  if (Array.isArray(spec.scenes) && spec.scenes.length >= 3) {
    // ---- the edit plan: every scene's purpose and look decided on purpose, not one style everywhere
    const planLines = sp.editPlan.split(/\r?\n/).filter((l) => /^\s*(\d+|[-*])/.test(l));
    if (!sp.editPlan) errors.push('script.md needs a "## Edit plan" section: one line per scene (purpose · grade · transition · sound moment · why)');
    else if (planLines.length < spec.scenes.length) errors.push(`the edit plan has ${planLines.length} scene lines for ${spec.scenes.length} scenes: plan every scene`);
    // ---- colour: black-and-white only where it means something, never the whole reel
    const MONO = /grayscale\(\s*(0?\.[5-9]\d*|1(\.0+)?)\s*\)/;
    const styleFilter = spec.style ? readJson(F("styles", spec.style, "style.json"), {}).look?.photoFilter ?? "" : "";
    const NAMED = { natural: "", vivid: "", warm: "", golden: "", cool: "", muted: "", cinematic: "", fresh: "", dramatic: "", sunset: "", mono: "grayscale(1)", noir: "grayscale(1)" };
    const eff = (g) => (typeof g === "string" && g ? (g === "style" ? styleFilter : g in NAMED ? NAMED[g] : g) : spec.gradeAll ? styleFilter : "");
    const monoN = spec.scenes.filter((x) => MONO.test(eff(x.params?.grade))).length;
    const maxMono = Math.max(1, Math.floor(spec.scenes.length / 3));
    if (spec.gradeAll && MONO.test(styleFilter)) errors.push('"gradeAll" with a black-and-white style turns the whole reel black-and-white: remove it and give "mono" / "noir" / "style" to at most ' + maxMono + " scene(s)");
    else if (monoN > maxMono) errors.push(`${monoN} of ${spec.scenes.length} scenes are black-and-white: use it for at most ${maxMono} scene(s) where it means something (a myth, the "before", a flashback)`);
    if (MONO.test(eff(spec.scenes.at(-1)?.params?.grade))) errors.push("the outro must be in colour (logo and contact)");
    const unknown = spec.scenes.map((x) => x.params?.grade).filter((g) => typeof g === "string" && g && g !== "style" && !(g in NAMED) && !/\(/.test(g));
    if (unknown.length) errors.push(`unknown grade(s) ${[...new Set(unknown)].join(", ")}: use ${Object.keys(NAMED).join(", ")}, "style" or a CSS filter`);
    if (!isStory(spec) && spec.scenes.length >= 5 && new Set(spec.scenes.map((x) => x.params?.grade ?? "natural")).size < 2) warnings.push("every scene has the same grade: vary it with the story (warm for home / family, vivid for product proof, cool for engineering, mono for a myth)");
  }
  if (Array.isArray(spec.scenes) && spec.scenes.length >= 3) {
    if (isStory(spec) && !spec.story?.title) warnings.push('story reel without "story": { "title" }: the top bar stays empty');
    if (spec.scenes.at(-1).plate !== "outro") warnings.push("the last scene is not the outro (contact block)");
    const W = sp.words.map(bare);
    const WP = sp.words.map((w) => w.split(/[-‐–]/).map(bare)); // the word timing splits "મરીન-ગ્રેડ" into two words
    const findSeq = (q, from) => { const t = q.split(/\s+/).map(bare).filter(Boolean); for (let i = from; i < W.length; i++) if (t.every((x, j) => W[i + j] === x)) return i; return -1; };
    const starts = [];
    let from = 0;
    spec.scenes.forEach((s, i) => {
      if (!fs.existsSync(path.join(APP, "src", "scenes", `tg-${s.plate}.ts`))) errors.push(`scene ${i + 1}: unknown template "${s.plate}"`);
      if (i === 0) { starts.push(0); return; }
      if (!s.cue) { errors.push(`scene ${i + 1} (${s.plate}): missing "cue"`); starts.push(from); return; }
      const k = findSeq(s.cue, from);
      if (k < 0) { errors.push(`scene ${i + 1} (${s.plate}): cue "${s.cue}" is not in the script after the previous cue`); starts.push(from); return; }
      starts.push(k); from = k + 1;
    });
    spec.scenes.forEach((s, i) => {
      const a = starts[i], b = starts[i + 1] ?? W.length;
      const inScene = (w) => { const q = bare(w); for (let j = Math.max(0, a - 1); j < b; j++) if (W[j] === q || WP[j].includes(q)) return true; return false; };
      const cues = [...Object.entries(s.params?.at ?? {}).map(([k, w]) => [`at.${k}`, w])];
      for (const [k, v] of Object.entries(s.params ?? {})) if (Array.isArray(v)) v.forEach((it, j) => { if (it?.at) cues.push([`${k}[${j}].at`, it.at]); });
      for (const [k, w] of cues) if (typeof w === "string" && w && !inScene(w)) errors.push(`scene ${i + 1} (${s.plate}): ${k} = "${w}" is not spoken during this scene`);
      // the scene must SHOW what is being said (owner, 4 Dec 2026: "motion graphics or animation suited to the script")
      const said = sp.words.slice(a, b).join(" ");
      if (s.plate === "story") {
        const q = s.params ?? {}, bad = (k, v, list) => { if (v !== undefined && !list.includes(v)) errors.push(`scene ${i + 1} (story): ${k} "${v}" is not one of ${list.join(", ")}`); };
        bad("set", q.set, STORY.sets); bad("time", q.time, STORY.times); bad("grill", q.grill, STORY.grills); bad("fx", q.fx, STORY.fx); bad("camera", q.camera, STORY.cameras);
        const cast = Array.isArray(q.cast) ? q.cast : [];
        if (cast.length > 5) errors.push(`scene ${i + 1} (story): at most 5 people (${cast.length})`);
        cast.forEach((k, j) => {
          bad(`cast[${j}].who`, k?.who, STORY.who); bad(`cast[${j}].pose`, k?.pose, STORY.poses); bad(`cast[${j}].face`, k?.face, STORY.faces); bad(`cast[${j}].hold`, k?.hold, STORY.props);
          if (!k?.who) errors.push(`scene ${i + 1} (story): cast[${j}] needs "who"`);
          (k?.changes ?? []).forEach((ch, m) => { bad(`cast[${j}].changes[${m}].pose`, ch.pose, STORY.poses); bad(`cast[${j}].changes[${m}].face`, ch.face, STORY.faces); if (ch.at && !inScene(ch.at)) errors.push(`scene ${i + 1} (story): cast[${j}].changes[${m}].at = "${ch.at}" is not spoken during this scene`); });
        });
        (q.props ?? []).forEach((pr, j) => bad(`props[${j}].prop`, pr?.prop, STORY.props));
        if (q.bubble?.at && !inScene(q.bubble.at)) errors.push(`scene ${i + 1} (story): bubble.at = "${q.bubble.at}" is not spoken during this scene`);
        (q.bubble?.icons ?? []).forEach((nm) => { if (!iconNames().includes(nm)) errors.push(`scene ${i + 1} (story): bubble icon "${nm}" is not in the icon library`); });
        const secs = (b - a) / B.wps;
        if (secs > 6.5) warnings.push(`scene ${i + 1} (story): this picture holds about ${secs.toFixed(1)} s: split the phrase into two pictures (2–4 s each)`);
      }
      if (s.plate === "icons") {
        const items = s.params?.items;
        if (!Array.isArray(items) || !items.length || items.length > 4) errors.push(`scene ${i + 1} (icons): needs 1–4 items [{ icon, label, at }]`);
        else items.forEach((it, j) => {
          if (!iconNames().includes(it?.icon)) errors.push(`scene ${i + 1} (icons): items[${j}].icon "${it?.icon}" is not a drawn icon. Use one of: ${iconNames().join(", ")}`);
          if (!it?.at) warnings.push(`scene ${i + 1} (icons): items[${j}] has no "at": draw each icon on the word that names it`);
        });
      }
      if (["stats", "gauge", "price"].includes(s.plate) && !NUMBER_WORDS.test(said))
        warnings.push(`scene ${i + 1} (${s.plate}): no number is spoken during this scene, so a counter shows nothing the voice says. Move it to the line with the number, or use icons / statement`);
      if (s.plate === "compare" && !COMPARE_WORDS.test(said))
        warnings.push(`scene ${i + 1} (compare): nothing is compared in these words ("vs", "ke mukable", "કરતાં" …). Use compare only where the script compares two things`);
      const photos = JSON.stringify(s.params ?? {}).match(/"tg\/[^"]+\.(?:jpe?g|png)"/g) ?? [];
      for (const ph of photos) if (!fs.existsSync(path.join(APP, "public", ph.slice(1, -1)))) errors.push(`scene ${i + 1}: photo ${ph} does not exist`);
      // AI images: gen/<this reel>/<name>.jpg, each with a prompt in spec.images
      for (const g of JSON.stringify(s.params ?? {}).match(/"gen\/[^"]+"/g) ?? []) {
        const m = g.slice(1, -1).match(/^gen\/([^/]+)\/([a-z0-9-]+)\.jpg$/);
        if (!m || m[1] !== id) errors.push(`scene ${i + 1}: AI image ${g} must be "gen/${id}/<name>.jpg"`);
        else if (!spec.images?.[m[2]]) errors.push(`scene ${i + 1}: AI image "${m[2]}" has no prompt in spec.images`);
      }
    });
    // the same real photos again and again bore viewers: a photo used in 2 of the last 4 reels is not allowed
    const recentTexts = fs.readdirSync(F("reels")).filter((d) => !d.startsWith("_") && d !== id).sort().reverse().slice(0, 4)
      .map((d) => { try { return fs.readFileSync(path.join(reelDir(d), "spec.json"), "utf8"); } catch { return ""; } });
    const mine = [...new Set(JSON.stringify(spec.scenes ?? []).match(/tg\/[a-z0-9-]+\.(?:jpe?g|png)/g) ?? [])].filter((p) => p !== "tg/logo.png");
    const tired = mine.filter((p) => recentTexts.filter((t) => t.includes(`"${p}"`)).length >= 2);
    if (tired.length && !mgOnly()) (flag("force") ? warnings : errors).push(`photos used in 2+ of the last 4 reels: ${tired.join(", ")}. Use an AI image (spec.images) or an infographic scene instead`);
    if (mgOnly()) { // motion graphics only: no picture of any kind
      const text = JSON.stringify(spec.scenes ?? []);
      const pics = [...new Set(text.match(/"(?:tg|gen)\/[^"]+\.(?:jpe?g|png|webp)"/g) ?? [])].filter((x) => x !== '"tg/logo.png"');
      if (pics.length) errors.push(`motion graphics only (settings visuals): remove every photo / AI image: ${pics.join(", ")}. Use "bg": "none" and drawn scenes`);
      if (Object.keys(spec.images ?? {}).length) errors.push('motion graphics only: remove "images" from spec.json (no AI images)');
      spec.scenes.forEach((s, i) => {
        if (PHOTO_ONLY_PLATES.includes(s.plate)) errors.push(`scene ${i + 1}: "${s.plate}" needs photos; motion graphics only: use seal, stats, statement, checklist or timeline instead`);
        if (s.plate === "cards" && (s.params?.cards ?? []).some((c) => !c.draw)) errors.push(`scene ${i + 1}: every card needs "draw": "stair" | "window" (no photos)`);
        if (s.params?.bg !== undefined && s.params.bg !== "none") warnings.push(`scene ${i + 1}: bg is set to "none" (motion graphics only)`);
      });
    }
    const imgs = Object.keys(spec.images ?? {}).length, maxImgs = settings().images?.maxPerReel ?? 6;
    if (imgs > maxImgs) errors.push(`${imgs} AI images: at most ${maxImgs} per reel (settings images.maxPerReel)`);
  }
  // ---- the editor's choices: known styles, a camera, sync points, big moments, key words
  if (spec.captionStyle && !CAPTIONS.includes(spec.captionStyle) && !spec.style) errors.push(`unknown captionStyle "${spec.captionStyle}" (use one of: ${CAPTIONS.join(", ")})`);
  const badTr = [...(spec.transitions ?? []), ...(spec.scenes ?? []).map((x) => x.transition).filter(Boolean)].filter((x) => !TRANSITIONS.includes(x) && x !== "none");
  if (badTr.length) errors.push(`unknown transition(s) ${[...new Set(badTr)].join(", ")} (use: ${TRANSITIONS.join(", ")})`);
  if (spec.camera !== undefined && !["calm", "normal", "energetic", "off"].includes(spec.camera)) errors.push('camera must be "calm", "normal", "energetic" or "off"');
  if (spec.voice !== undefined && !voiceLibrary().some((x) => x.id === spec.voice)) errors.push(`voice "${spec.voice}" is not in the voice library (dashboard → Automation → Voice library)`);
  else if (spec.voice !== undefined && !voiceLibrary(B.lang).some((x) => x.id === spec.voice)) errors.push(`voice "${spec.voice}" does not speak ${B.langLabel}: pick one of ${voiceLibrary(B.lang).map((x) => x.id).join(", ")}`);
  if (Array.isArray(spec.scenes) && spec.scenes.length >= 3) {
    const keyN = [...sp.voice.matchAll(/\*([^*]+)\*/g)].length;
    if (keyN < 4) warnings.push(`only ${keyN} *key words*: mark 5–10 (they get the camera punch-ins, accent sounds and accent colour in the captions)`);
    else if (keyN > 16) warnings.push(`${keyN} *key words*: too many punches feel nervous, keep 5–12`);
    const atN = spec.scenes.reduce((a, x) => a + Object.keys(x.params?.at ?? {}).length + Object.values(x.params ?? {}).filter(Array.isArray).reduce((b, arr) => b + arr.filter((it) => it?.at).length, 0), 0);
    const secs = n / B.wps;
    if (!isStory(spec) && atN < secs / 4) warnings.push(`only ${atN} sync points (\`at\` cues) for ~${Math.round(secs)} s: give every number, list item and key moment an \`at\` word so motion and sound land on the voice (about one per 2–3 s)`);
    const IMPACT = ["title", "big", "slam", "stamp", "busted", "value", "win", "price"];
    if (!isStory(spec) && !spec.scenes.some((x) => Object.keys(x.params?.at ?? {}).some((k) => IMPACT.includes(k)))) warnings.push(`no big moment: give the main reveal an impact cue (at.${IMPACT.slice(0, 5).join(" / at.")}) so it gets the swell, sub-bass, shake and the music drop`);
    const trs = spec.scenes.slice(1).map((x, i) => x.transition ?? spec.transitions?.[(i + 1) % (spec.transitions?.length || 1)] ?? "sweep");
    if (!isStory(spec) && spec.scenes.length >= 5 && !spec.scenes.some((x) => x.plate === "icons")) warnings.push(`no icons scene: when the voice names a thing, a person or a situation (balcony, pigeon, child, drill, kite …), SHOW it with an animated "icons" scene instead of another heading`);
    if (!isStory(spec) && trs.length >= 4 && new Set(trs).size < 3) warnings.push("fewer than 3 different transitions: choose each cut by meaning (whip = change of topic, zoom = into a detail, leak = warm moment, flash = reveal, glitch = myth / problem)");
  }
  if (spec.fontPair || typeof spec.look === "string") {
    if (spec.fontPair && !(spec.fontPair in FONT_PAIRS)) errors.push(`unknown fontPair "${spec.fontPair}" (use one of: ${Object.keys(FONT_PAIRS).join(", ")})`);
    if (typeof spec.look === "string" && !(spec.look in LOOKS)) errors.push(`unknown look "${spec.look}" (use one of: ${Object.keys(LOOKS).join(", ")})`);
  }
  if (spec.style) {
    const sp2 = F("styles", spec.style, "style.json");
    if (!fs.existsSync(sp2)) errors.push(`style pack "${spec.style}" has no style.json (factory/styles/${spec.style}/)`);
    else {
      const st = readJson(sp2, {});
      for (const role of ["display", "caption"]) { const fr = st.fonts?.[role]; if (fr?.file && !fs.existsSync(path.join(APP, "public", "fonts", "extra", fr.file))) errors.push(`style font ${fr.file} is missing`); if (fr?.indic && !fs.existsSync(path.join(APP, "public", "fonts", "extra", fr.indic))) errors.push(`style Gujarati font ${fr.indic} is missing (motion-as-code/app/public/fonts/extra)`); }
    }
  }
  // contact block always from brand facts
  const c = B.company;
  const contact = { phone: c.phone, phoneLabel: c.phoneLabel, instagram: c.instagram, website: c.website };
  if (JSON.stringify(spec.contact) !== JSON.stringify(contact)) { spec.contact = contact; writeJson(path.join(dir, "spec.json"), spec); warnings.push("contact block set from brand facts"); }
  // variety
  const v = spawnSync("node", ["scripts/variety.mjs", "check", path.join(dir, "spec.json")], { cwd: ROOT, encoding: "utf8" });
  let vr = null; try { vr = JSON.parse(v.stdout); } catch {}
  if (vr && !vr.ok) (flag("force") ? warnings : errors).push(`too similar to a recent reel (${Math.round(vr.worst * 100)}% shared ingredients, limit ${Math.round(vr.limit * 100)}%)`);
  return { errors, warnings, words: n, scenes: spec.scenes?.length ?? 0 };
}

// ------------------------------------------------------------------ render server (no live reload)
let server = null;
async function ensureServer(id) {
  const url = `http://localhost:${PORT}`;
  const up = async () => { try { return (await fetch(url)).ok; } catch { return false; } };
  if (await up()) return url;
  log(id, `starting render server on ${url}`);
  server = spawn(BUN, ["x", "vite", "--port", String(PORT), "--strictPort"], { cwd: APP, env: { ...process.env, PDOOM_NO_HMR: "1" }, windowsHide: true });
  server.stdout.on("data", () => {}); server.stderr.on("data", () => {});
  for (let i = 0; i < 90; i++) { if (await up()) return url; await new Promise((r) => setTimeout(r, 1000)); }
  throw new Error("render server did not start");
}
function stopServer() {
  if (!server) return;
  spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { windowsHide: true });
  server = null;
}
process.on("exit", stopServer);

// ------------------------------------------------------------------ scene times (same rules as timeline.ts)
function sceneWindows(spec) {
  const words = readJson(path.join(ROOT, "motion-as-code", "data", "lyrics.json"), { lines: [] }).lines.flatMap((l) => l.words);
  const dur = readJson(path.join(ROOT, "motion-as-code", "data", "audio.json"), {}).duration;
  // matched letters only, joined (NFC): "મરીન-ગ્રેડ" matches whether the timing split it into one word or two
  const nb = (x) => bare(String(x).normalize("NFC"));
  const cueStart = (cue, from) => {
    const target = nb(cue); if (!target) return null;
    for (let i = 0; i < words.length; i++) {
      if (words[i].start < from) continue;
      let acc = "";
      for (let k = i; k < words.length && acc.length < target.length; k++) acc += nb(words[k].w);
      if (acc === target || (acc.startsWith(target) && nb(words[i].w).length <= target.length)) return words[i].start;
    }
    return null;
  };
  const st = []; let from = 0;
  // a cue that is not found (validate should have caught it) keeps the scene order instead of a negative start
  spec.scenes.forEach((s, i) => { if (i === 0) return st.push(0); const w = cueStart(s.cue ?? "", from) ?? Math.max(from, st[i - 1] + 0.8); st.push(Math.max(0, w - 0.18)); from = w + 0.01; });
  return spec.scenes.map((s, i) => ({ plate: s.plate, start: st[i], end: st[i + 1] ?? dur }));
}

// ------------------------------------------------------------------ engine choice
/** "motion-as-code" (3D WebGL, cinematic, slow) or "hyperframes" (flat 2D motion graphics, renders in minutes).
 *  spec.engine wins, then the recipe, then settings.engine. */
function reelEngine(id) {
  const e = readJson(path.join(reelDir(id), "spec.json"), {}).engine ?? readJson(path.join(reelDir(id), "recipe.json"), {}).engine ?? settings().engine ?? "motion-as-code";
  return e === "hyperframes" ? "hyperframes" : "motion-as-code";
}

// ------------------------------------------------------------------ visuals: motion graphics only
/** settings.visuals: "motion-graphics" (owner, 4 Dec 2026: the AI pictures had broken faces and the same few folder
 *  photos kept coming back) = no photos and no AI images at all: text, numbers, shapes, icons and drawings only.
 *  "mixed" (or unset) = the older rules (a few real photos + AI images). */
const mgOnly = () => (settings().visuals ?? "mixed") === "motion-graphics";
const PHOTO_ONLY_PLATES = ["reveal", "gallery"];
/** The engine's copy of a spec with every picture removed: drawn backgrounds, drawn foregrounds, no thumbnails.
 *  A safety net under the validator, so no template ever falls back to its default photo. */
function mgSanitize(spec) {
  delete spec.images;
  (spec.scenes ?? []).forEach((s) => {
    const p = (s.params ??= {});
    p.bg = "none";
    if (["blueprint", "lines", "rope"].includes(s.plate)) p.photo = "none";
    delete p.card;
    if (Array.isArray(p.cards)) p.cards.forEach((c, k) => { delete c.photo; c.draw ??= k % 2 ? "stair" : "window"; });
    if (Array.isArray(p.steps)) p.steps.forEach((x) => { delete x.thumb; });
    for (const side of [p.left, p.right]) if (side) delete side.photo;
  });
  return spec;
}

// ------------------------------------------------------------------ logo
/** settings.logo → ffmpeg overlay graph for the upper corner ([v] + logo input 1 → [out]); null when off or missing. */
function logoOverlay(id) {
  const L = { enabled: true, file: "factory/brand/logo.png", corner: "top-right", height: 150, margin: 44, top: 70, opacity: 1, hideOnOutro: true, backdrop: false, shadow: true, ...(settings().logo ?? {}) };
  const file = path.resolve(ROOT, L.file);
  if (!L.enabled || !fs.existsSync(file)) return null;
  if (readJson(path.join(reelDir(id), "meta.json"), {}).kind === "drama") return null; // a drama draws its own corner badge (scripts/drama.mjs)
  // a house clip edit draws its own lion + wordmark top-right (scripts/house_overlay.py): never a second logo
  const ed = readJson(path.join(reelDir(id), "edit.json"), null);
  if (ed && (ed.captions === "house" || ed.house) && ed.house?.logo !== false) return null;
  const x = L.corner === "top-left" ? `${L.margin}` : `W-w-${L.margin}`;
  let until = null;
  if (L.hideOnOutro) { // the outro already shows the big logo
    const meta = readJson(path.join(reelDir(id), "meta.json"), {});
    until = meta.scenes?.find((s) => s.plate === "outro")?.start ?? null;
    // a wrong time (cue not found → negative, or past the end) would hide the logo for the whole reel
    if (!(typeof until === "number" && until > 1 && (!meta.durationSec || until < meta.durationSec))) until = null;
  }
  const en = until ? `:enable='lt(t,${until.toFixed(2)})'` : "";
  const h = Math.round(L.height);
  let graph;
  if (L.backdrop) { // dark rounded glass badge behind the logo: readable on bright photos, hides the old corner label
    const bw = Math.round(h * 1.75), bh = Math.round(h * 1.24), r = Math.round(h * 0.22), bm = Math.max(16, L.margin - 20);
    const a = `242*clip((${r}-hypot(max(abs(X-W/2)-(W/2-${r})\,0)\,max(abs(Y-H/2)-(H/2-${r})\,0)))/1.5\,0\,1)`;
    const bx = L.corner === "top-left" ? `${bm}` : `W-w-${bm}`;
    graph = `color=c=black:s=${bw}x${bh}:d=1,format=rgba,geq=r=10:g=10:b=12:a='${a}'[bd];[1:v]scale=-1:${h},format=rgba,colorchannelmixer=aa=${L.opacity}[lg];[bd][lg]overlay=(W-w)/2:(H-h)/2:format=auto[badge];[v][badge]overlay=${bx}:${Math.max(0, L.top - Math.round((bh - h) / 2))}:format=auto${en},format=yuv420p[out]`;
  } else if (L.shadow) {
    // transparent logo (no box) with a soft shadow made from its own shape, so it stays readable on bright photos
    const pad = 24;
    const sx = L.corner === "top-left" ? `${L.margin - pad + 3}` : `W-w-${L.margin - pad - 3}`;
    graph = `[1:v]scale=-1:${h},format=rgba,colorchannelmixer=aa=${L.opacity},split[lg][sh0];` +
      `[sh0]pad=iw+${pad * 2}:ih+${pad * 2}:${pad}:${pad}:color=black@0,colorchannelmixer=rr=0:gg=0:bb=0:aa=0.6,boxblur=10:2[sh];` +
      `[v][sh]overlay=${sx}:${L.top - pad + 6}:format=auto${en}[v2];[v2][lg]overlay=${x}:${L.top}:format=auto${en},format=yuv420p[out]`;
  } else graph = `[1:v]scale=-1:${h},format=rgba,colorchannelmixer=aa=${L.opacity}[lg];[v][lg]overlay=${x}:${L.top}:format=auto${en},format=yuv420p[out]`;
  return { file, graph, corner: L.corner, until: until ? +until.toFixed(2) : null };
}

// ------------------------------------------------------------------ stages
const STAGE_FN = {
  async script(id) {
    const dir = reelDir(id);
    if (!fs.existsSync(path.join(dir, "script.md")) || !fs.existsSync(path.join(dir, "spec.json"))) {
      setMeta(id, { status: "needs-script", stage: "script" }, `waiting for ${ai()} to write script.md + spec.json`);
      return { stop: "needs-script", note: `${ai()} writes script.md + spec.json from brief.md` };
    }
  },
  async validate(id) {
    const r = validate(id);
    for (const w of r.warnings) log(id, `warning: ${w}`);
    if (r.errors.length) {
      for (const e of r.errors) log(id, `ERROR: ${e}`);
      setMeta(id, { status: "invalid", stage: "validate", problems: r.errors }, r.errors[0]);
      return { stop: "invalid", note: r.errors.join(" · ") };
    }
    setMeta(id, { problems: [], warnings: r.warnings });
    return { note: `${r.words} words, ${r.scenes} scenes${r.warnings.length ? `, ${r.warnings.length} warnings` : ""}` };
  },
  /** AI images the spec asks for (spec.images: name → prompt, used as gen/<reel>/<name>.jpg). Without a key, or when
   *  one fails, the least-used real photo takes its place, so a reel never stops for an image. */
  async images(id) {
    const p = path.join(reelDir(id), "spec.json"), spec = readJson(p, {});
    if (mgOnly()) return { note: "motion graphics only: no AI images" };
    const want = Object.entries(spec.images ?? {});
    if (!want.length) return { note: "no AI images" };
    const made = [], fell = [];
    let noKey = settings().images?.enabled === false;
    for (const [name, prompt] of want) {
      const rel = `gen/${id}/${name}.jpg`, file = path.join(APP, "public", rel);
      if (fs.existsSync(file)) { made.push(name); continue; }
      if (!noKey) {
        const r = await run(id, "node", ["scripts/gen_image.mjs", "--prompt", String(prompt), "--out", file, "--reel", id]);
        if (r.code === 0 && fs.existsSync(file)) { made.push(name); continue; }
        if (r.code === 2) noKey = true;
      }
      fell.push(name);
    }
    if (fell.length) { // swap each missing image for a real photo this reel does not use yet, least used first
      let text = JSON.stringify(spec);
      const free = photosByUse(readJson(F("templates", "catalog.json"), { photos: [] }).photos ?? []).filter((x) => !text.includes(`"${x.src}"`));
      for (const [k, name] of fell.entries()) { const ph = free[k % Math.max(1, free.length)]?.src ?? "tg/view.jpg"; text = text.split(`"gen/${id}/${name}.jpg"`).join(`"${ph}"`); }
      const next = JSON.parse(text); for (const name of fell) delete next.images[name];
      writeJson(p, next);
      log(id, `warning: ${fell.length} AI image(s) replaced by real photos (${noKey ? "AI images are off or no image service could be used" : "the image service failed"}): ${fell.join(", ")}`);
    }
    return { note: `${made.length} AI image(s)${fell.length ? `, ${fell.length} replaced by photos` : ""}` };
  },
  async voice(id) {
    const dir = reelDir(id);
    // the words the voice was made from: if Claude rewrites ## Voice later (e.g. on "changes requested"), the old
    // ElevenLabs voice no longer says them, so it is moved aside and made again. The owner's own recording and an
    // uploaded voice (no hash) are never replaced.
    const textHash = voiceHash(id);
    const vfile = ["voice.mp3", "voice.wav"].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
    const madeFrom = readJson(path.join(dir, "meta.json"), {}).voice?.textHash;
    if (vfile && (ownerVoice(id) || !madeFrom || madeFrom === textHash || madeFrom === voiceHashOld(id))) {
      if (madeFrom && madeFrom !== textHash && !ownerVoice(id)) setMeta(id, { voice: { ...readJson(path.join(dir, "meta.json"), {}).voice, textHash } });
      return { note: "voice file present" };
    }
    if (vfile) {
      const old = path.join(dir, `voice.old-${Date.now()}${path.extname(vfile)}`);
      fs.renameSync(vfile, old);
      log(id, `the script's voice text changed since the voice was made: old voice moved to ${path.basename(old)}, making it again`);
    }
    const s = settings();
    if (s.voice?.mode !== "api") {
      setMeta(id, { status: "needs-voice", stage: "voice" }, "record the voice on the ElevenLabs website and upload it in the dashboard");
      return { stop: "needs-voice", note: "upload the voice MP3 in the dashboard" };
    }
    const chars = scriptParts(id).voice.replace(/\*/g, "").length;
    const vc = reelVoice(id) ?? { id: s.voice.voiceId, name: s.voice.voiceName };
    // a voice from another ElevenLabs account (e.g. Himanshu) names its key in .env.local: voices[].keyEnv
    const keyEnv = vc.keyEnv ?? libraryVoice(vc.id)?.keyEnv;
    if (keyEnv && !envKey(keyEnv)) {
      setMeta(id, { status: "needs-voice", stage: "voice" }, `the voice ${vc.name ?? vc.id} needs its account's key: add ${keyEnv}= to .env.local`);
      return { stop: "needs-voice", note: `add ${keyEnv} to .env.local` };
    }
    const el = await elevenCredits(keyEnv);
    if (el && el.left < chars + (s.voice.minCreditsToRun ?? 0)) {
      setMeta(id, { status: "needs-voice", stage: "voice" }, `not enough ElevenLabs credits (${el.left} left, need ~${chars})`);
      return { stop: "needs-voice", note: `only ${el.left} credits left` };
    }
    const r = await run(id, "node", ["scripts/voice.mjs", path.join("factory", "reels", id, "script.md"), `--voice=${vc.id}`, ...(keyEnv ? [`--key-env=${keyEnv}`] : []), ...((vc.model ?? s.voice.model) ? [`--model=${vc.model ?? s.voice.model}`] : []), `--stability=${s.voice.stability ?? "natural"}`, ...(readJson(path.join(dir, "spec.json"), {}).voice2 ? [`--voice2=${readJson(path.join(dir, "spec.json"), {}).voice2}`] : [])]);
    if (r.code !== 0) throw new Error(`ElevenLabs voice failed: ${r.out.trim().split("\n").pop()}`);
    setMeta(id, { voice: { id: vc.id, name: vc.name, textHash } });
    return { note: `${chars} characters, voice ${vc.name}` };
  },
  async align(id) {
    const dir = reelDir(id), wordsHash = voiceHash(id);
    const al = path.join(dir, "alignment.json"), vo = fs.existsSync(path.join(dir, "voice.mp3")) ? path.join(dir, "voice.mp3") : path.join(dir, "voice.wav");
    // the factory listens to the voice itself (owner, 12 Dec 2026): speech-to-text, then the claim check. A voice
    // that says a banned word or a wrong warranty never goes on: the owner's recording is re-voiced (revoice <id>),
    // an ElevenLabs voice is made again from the fixed script.
    const heard = await voiceCheckStep(id, vo);
    if (heard.stop) return heard;
    // timings are stale when the voice OR the script changed after them (the captions come from script.md's words)
    const sm = path.join(dir, "script.md"), newest = Math.max(fs.statSync(vo).mtimeMs, fs.existsSync(sm) ? fs.statSync(sm).mtimeMs : 0);
    if (fs.existsSync(al) && fs.statSync(al).mtimeMs >= newest && !flag("realign")) return { note: "timings already match the voice and script" };
    // script.md changed, but not the spoken words (a caption, a *key word*, the spec notes): the timings still fit, so
    // ElevenLabs is not paid again. Only when the voice file is older than the timings.
    const meta0 = readJson(path.join(dir, "meta.json"), {});
    if (fs.existsSync(al) && fs.statSync(al).mtimeMs >= fs.statSync(vo).mtimeMs && meta0.alignHash === wordsHash && !flag("realign")) {
      fs.utimesSync(al, new Date(), new Date());
      return { note: "the spoken words did not change: timings kept (no credits used)" };
    }
    if (vo.endsWith(".wav")) { const r0 = await run(id, "ffmpeg", ["-v", "error", "-y", "-i", vo, "-b:a", "192k", path.join(dir, "voice.mp3")]); if (r0.code) throw new Error("could not convert voice.wav"); }
    const el = await elevenCredits();
    if (el) log(id, `ElevenLabs credits left before word timing: ${el.left}`);
    const r = await run(id, "node", ["scripts/align.mjs", path.join("factory", "reels", id, "script.md")]);
    if (r.code !== 0) {
      const last = r.out.trim().split("\n").pop();
      if (/quota|credit|\b402\b|insufficient|character limit|limit exceeded/i.test(r.out)) throw new Error(`not enough ElevenLabs credits for word timing${el ? ` (${el.left} left)` : ""}: wait for the monthly reset or upgrade the plan`);
      throw new Error(`forced alignment failed: ${last}`);
    }
    setMeta(id, { alignHash: wordsHash });
    return { note: r.out.trim().split("\n").pop() };
  },
  async data(id) {
    const r = await run(id, "node", ["scripts/mac_data.mjs", path.join("factory", "reels", id)]);
    if (r.code !== 0) throw new Error(`timing data failed: ${r.out.trim().split("\n").pop()}`);
    const engSpec = readJson(path.join(reelDir(id), "spec.json"), {});
    if (mgOnly()) mgSanitize(engSpec);
    const B = brand();
    engSpec.brand = logoOverlay(id) ? "" : B.name.toUpperCase(); // the logo sits in that corner instead of the brand text
    if (!engSpec.ticker && B.ticker) engSpec.ticker = B.ticker;     // scrolling facts line from Brand facts → Ticker
    // the last screen always shows the CURRENT contact details (also when a run skips the check step)
    engSpec.contact = { phone: B.company.phone, phoneLabel: B.company.phoneLabel, instagram: B.company.instagram, website: B.company.website };
    for (const sc of engSpec.scenes ?? []) if (sc.plate === "outro") sc.params = { title: B.name.toUpperCase(), ...(sc.params ?? {}) };
    // variety picks from recipe.json if the spec didn't copy them: style pack, or font pair + look
    const recipe = readJson(path.join(reelDir(id), "recipe.json"), {});
    if (engSpec.style === undefined && recipe.style) engSpec.style = recipe.style;
    if (!engSpec.style) {
      const fpId = engSpec.fontPair ?? recipe.fontPair, lookId = typeof engSpec.look === "string" ? engSpec.look : recipe.look;
      if (fpId && FONT_PAIRS[fpId]) engSpec.fonts = FONT_PAIRS[fpId];
      const L = lookId && LOOKS[lookId];
      if (L) { engSpec.look = L.look; if (typeof L.punch === "number") engSpec.punch = L.punch; } else if (typeof engSpec.look === "string") delete engSpec.look;
      log(id, `look: font pair ${fpId ?? "base"}, look ${lookId ?? "clean"}`);
    } else log(id, `look: style pack ${engSpec.style}`);
    writeJson(path.join(ROOT, "motion-as-code", "data", "spec.json"), engSpec);
    const st = engSpec.style;
    if (st) fs.copyFileSync(F("styles", st, "style.json"), path.join(ROOT, "motion-as-code", "data", "style.json"));
    const dur = readJson(path.join(ROOT, "motion-as-code", "data", "audio.json"), {}).duration;
    let scenes = null; try { scenes = sceneWindows(readJson(path.join(reelDir(id), "spec.json"), {})).map((w) => ({ plate: w.plate, start: +w.start.toFixed(2), end: +w.end.toFixed(2) })); } catch {}
    setMeta(id, { durationSec: dur, ...(scenes ? { scenes } : {}) });
    // predicted score: the hook / body / close rules on the plan, before mix, stills and the long render
    if (scenes) {
      const cfg = scoreCfg(), pred = predictReel(reelDir(id), { scenes, spec: readJson(path.join(reelDir(id), "spec.json"), {}), duration: dur });
      // the owner's own recording is never changed: only what the spec can fix counts for it
      const fixable = ownerVoice(id) ? pred.issues.filter((x) => !x.needsVoice) : pred.issues;
      const rounds = readJson(path.join(reelDir(id), "meta.json"), {}).scoreRounds ?? 0;
      setMeta(id, { predicted: { overall: pred.overall, label: pred.label, sections: pred.sections.map((x) => ({ name: x.name, score: x.score })), issues: pred.issues, at: now() } });
      log(id, `predicted score ${pred.overall}/5 (${pred.sections.map((x) => `${x.name} ${x.score}`).join(", ")})${pred.issues.length ? `: ${pred.issues.map((x) => x.text).join("; ")}` : ""}`);
      if (cfg.enforce && fixable.length && pred.overall < cfg.target && !APPROVED_RERUN) {
        if (rounds < cfg.maxRounds) {
          const problems = fixable.map((x) => `${x.section}: ${x.text} → ${x.fix}${x.needsVoice ? " (changes the voice)" : ""}`);
          setMeta(id, { status: "invalid", stage: "data", problems, scoreRounds: rounds + 1 }, `predicted score ${pred.overall}/5, target ${cfg.target}: ${problems[0]}`);
          return { stop: "invalid", note: `predicted ${pred.overall}/5 (round ${rounds + 1} of ${cfg.maxRounds}): fix script.md / spec.json, then continue` };
        }
        log(id, `predicted score still ${pred.overall}/5 after ${rounds} rounds: going on, the open points are in meta.predicted`);
      } else if (rounds) setMeta(id, { scoreRounds: 0 });
    }
    const maxS = brand(reelLang(id)).secMax;
    if (dur > maxS * 1.1) { log(id, `warning: the reel is ${dur.toFixed(0)} s long (brand facts: up to ${maxS} s); shorten the script`); setMeta(id, { warnings: [...(readJson(path.join(reelDir(id), "meta.json"), {}).warnings ?? []), `The voice is ${dur.toFixed(0)} s, longer than the ${maxS} s in brand facts: shorten the script.`] }); }
    return { note: `${dur?.toFixed(1)} s` };
  },
  async mix(id) {
    const r = await run(id, "node", ["scripts/mac_mix.mjs", path.join("factory", "reels", id)]);
    if (r.code !== 0) throw new Error(`mix failed: ${r.out.trim().split("\n").pop()}`);
    return { note: r.out.trim().split("\n").pop().replace(/ → .*/, "") };
  },
  async stills(id) {
    const dir = reelDir(id);
    const spec = readJson(path.join(dir, "spec.json"));
    const wins = sceneWindows(spec);
    // near the end of each scene, when every element of the scene is on screen (but before the next cut)
    const times = wins.map((w) => +Math.max(w.start + 0.8, w.end - 0.35).toFixed(2));
    const raw = path.join(dir, "stills_raw");
    if (reelEngine(id) === "hyperframes") {
      const r = await run(id, "node", ["scripts/hf_build.mjs", path.join("factory", "reels", id), "--stills", times.join(",")]);
      if (r.code !== 0) throw new Error(`stills failed (HyperFrames): ${r.out.trim().split("\n").filter((l) => !/^\s+at /.test(l)).pop()}`);
    } else {
      const url = await ensureServer(id);
      fs.rmSync(raw, { recursive: true, force: true });
      const r = await run(id, BUN, ["scripts/render.ts", "stills", "--url", url, "--t", times.join(","), "--out", raw], { cwd: APP });
      if (r.code !== 0) throw new Error(`stills failed: ${r.out.trim().split("\n").slice(-3).join(" ")}`);
      if (/SCENE ERRORS/.test(r.out)) throw new Error(`a scene failed to load: ${(r.out.split("SCENE ERRORS:")[1] ?? "").trim().split("\n")[0]}`);
    }
    const out = path.join(dir, "stills");
    fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
    const files = fs.readdirSync(raw).filter((f) => f.endsWith(".png")).sort();
    files.forEach((f, i) => spawnSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(raw, f), "-vf", "scale=360:640", "-q:v", "4", path.join(out, `${String(i + 1).padStart(2, "0")}-${wins[i]?.plate ?? "scene"}.jpg`)]));
    setMeta(id, { stills: times });
    if (flag("pause-after-stills")) {
      setMeta(id, { status: "stills-ready", stage: "render" }, "QA stills ready for review");
      return { stop: "stills-ready", note: `${files.length} stills in ${path.relative(ROOT, raw)}` };
    }
    return { note: `${files.length} stills` };
  },
  async render(id) {
    const q = opt("quality", settings().automation?.quality ?? "final");
    setMeta(id, { status: "rendering" }, `${q} render`);
    const master = path.join(reelDir(id), "master.mp4"), fresh = path.join(reelDir(id), "master.new.mp4");
    const minFree = settings().storage?.minFreeGB ?? 5;
    if (freeGB() < minFree) throw new Error(`only ${freeGB().toFixed(1)} GB free on the disk (need ${minFree} GB): free up space in the dashboard (Overview → Disk), then try again`);
    if (reelEngine(id) === "hyperframes") {
      const t0 = Date.now();
      step("render", "running", "HyperFrames render (a few minutes)");
      try { fs.rmSync(fresh, { force: true }); } catch {}
      const r = await run(id, "node", ["scripts/hf_build.mjs", path.join("factory", "reels", id), "--render", path.relative(ROOT, fresh), ...(q === "draft" ? ["--draft"] : [])]);
      if (r.code !== 0 || !fs.existsSync(fresh)) throw new Error(`render failed (HyperFrames): ${r.out.trim().split("\n").filter((l) => !/^\s+at /.test(l)).pop()}`);
      fs.renameSync(fresh, master);
      const mins = (Date.now() - t0) / 60000;
      setMeta(id, { renderMinutes: +mins.toFixed(1), quality: q, engine: "hyperframes" });
      return { note: `${q}, HyperFrames, ${mins.toFixed(1)} min` };
    }
    const url = await ensureServer(id);
    const extra = q === "draft" ? ["--samples", "4", "--preset", "veryfast"] : ["--samples", "auto", "--shutter", "0.2"];
    const t0 = Date.now();
    // This laptop's GPU sometimes resets at the very start of a headless render ("fence wait failed",
    // CONTEXT_LOST_WEBGL). It is transient: wait and try again (up to 3 tries) before giving up.
    let r;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try { fs.rmSync(fresh, { force: true }); } catch {}
      // render into master.new.mp4: the old master is replaced only when the new one is complete
      // live frame count + time left for the dashboard (the render prints "780/2680 frames  1.1 fps  eta 1683s")
      let lastNote = 0;
      const onData = (s) => {
        const m = [...s.matchAll(/(\d+)\/(\d+) frames[^\n\r]*?eta (\d+)s/g)].pop();
        if (!m || Date.now() - lastNote < 5000) return;
        lastNote = Date.now();
        const [done, all, eta] = [Number(m[1]), Number(m[2]), Number(m[3])];
        step("render", "running", `${Math.round((100 * done) / all)}% · ${done}/${all} frames · about ${Math.max(1, Math.round(eta / 60))} min left`);
        const fps = Number(s.match(/([\d.]+) fps/)?.[1] ?? 0);
        setMeta(id, { renderProgress: { stage: "Rendering", frames: done, total: all, etaSec: eta, fps, at: now() } });
      };
      r = await run(id, BUN, ["scripts/render.ts", "video", "--url", url, "--workers", "1", ...extra, "--out", fresh], { cwd: APP, onData });
      if (/SCENE ERRORS/.test(r.out)) { try { fs.rmSync(fresh, { force: true }); } catch {} throw new Error(`a scene failed to load: ${(r.out.split("SCENE ERRORS:")[1] ?? "").trim().split("\n")[0]}`); }
      if (r.code === 0 && fs.existsSync(fresh)) { fs.renameSync(fresh, master); break; }
      // GPU resets, and the browser connection dropping when the laptop slept, are transient: try again
      const gpu = /fence wait failed|CONTEXT_LOST|context lost|websocket closed|Target (page, context or browser )?closed|Browser has been closed|socket hang up/i.test(r.out);
      log(id, `render attempt ${attempt} failed${gpu ? " (GPU reset or sleep, retrying)" : ""}`);
      if (!gpu || attempt === 3) {
        const why = r.out.split("\n").map((l) => l.trim()).filter((l) => /error|failed/i.test(l) && !/Failed to load resource/.test(l)).pop() ?? r.out.trim().split("\n").slice(-3).join(" ");
        throw new Error(`render failed: ${why}`);
      }
      await new Promise((res) => setTimeout(res, 15000));
    }
    const mins = (Date.now() - t0) / 60000;
    setMeta(id, { renderMinutes: +mins.toFixed(1), quality: q });
    return { note: `${q}, ${mins.toFixed(0)} min` };
  },
  async export(id) {
    const dir = reelDir(id), master = path.join(dir, "master.mp4");
    if (!fs.existsSync(master)) throw new Error("master.mp4 is missing: render the reel again");
    // each file is made under a .tmp name and only replaces the old one when ffmpeg succeeded,
    // so a failed export never leaves an old (e.g. logo-less) video looking finished
    const ff = (a, label) => {
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...a], { windowsHide: true, encoding: "utf8" });
      if (r.status !== 0) throw new Error(`export failed (${label}): ${(r.stderr ?? "").trim().split("\n").pop() || "ffmpeg error"}`);
    };
    const tmp = (f) => path.join(dir, f.replace(/(\.\w+)$/, ".tmp$1"));
    const color = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"];
    const dur = readJson(path.join(dir, "meta.json"), {}).durationSec ?? 30;
    // brand logo in the upper corner of every export (settings.logo; master.mp4 stays clean for re-exports)
    const lg = logoOverlay(id);
    const vf = (pre) => (lg ? ["-i", lg.file, "-filter_complex", `[0:v]${pre}[v];${lg.graph}`, "-map", "[out]", "-map", "0:a?"] : ["-vf", pre]);
    ff(["-i", master, ...vf("fps=30"), "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "18", "-maxrate", "20M", "-bufsize", "40M", "-pix_fmt", "yuv420p", ...color, "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-movflags", "+faststart", tmp("instagram.mp4")], "Instagram file");
    ff(["-i", master, ...vf("null"), "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "17", "-maxrate", "40M", "-bufsize", "80M", "-pix_fmt", "yuv420p", ...color, "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-movflags", "+faststart", tmp("youtube.mp4")], "YouTube file");
    const at = (dur * 0.45).toFixed(2);
    ff(lg ? ["-ss", at, "-i", master, "-i", lg.file, "-filter_complex", `[0:v]null[v];${lg.graph.replace(/:enable='[^']*'/, "")};[out]scale=540:960[o]`, "-map", "[o]", "-frames:v", "1", "-q:v", "3", tmp("poster.jpg")]
      : ["-ss", at, "-i", master, "-frames:v", "1", "-vf", "scale=540:960", "-q:v", "3", tmp("poster.jpg")], "cover image");
    if (lg) log(id, `logo: ${path.relative(ROOT, lg.file)} ${lg.corner}${lg.until ? `, hidden from ${lg.until}s (outro)` : ""}`);
    for (const f of ["instagram.mp4", "youtube.mp4", "poster.jpg"]) {
      if (!fs.existsSync(tmp(f)) || fs.statSync(tmp(f)).size < 1000) throw new Error(`export failed: ${f} was not made`);
    }
    for (const f of ["instagram.mp4", "youtube.mp4", "poster.jpg"]) fs.renameSync(tmp(f), path.join(dir, f));
    // post.md: caption from the script + contact + hashtags + credits
    const sp = scriptParts(id), B = brand(reelLang(id)), facts = B.facts, c = B.company;
    const spec = readJson(path.join(dir, "spec.json"), {});
    const track = readJson(F("music", "library.json"), { tracks: [] }).tracks.find((t) => t.file === spec.music);
    const tags = (sp.hashtags.match(/#[\p{L}\p{M}\p{N}_]+/gu) ?? ["#invisiblegrill", "#balconysafety", "#ss316", "#homesafety", `#${bare(B.name)}`]).slice(0, 5);
    const post = [`# ${spec.title ?? id}`, "", "## Instagram caption", (sp.caption || spec.title || "").trim(), "",
      `📞 ${c.phone} (${c.phoneLabel ?? "Call / WhatsApp"})`, `🌐 ${c.website}`, `📸 ${c.instagram}`, "", tags.join(" "), "",
      "## Instagram alt text", (sp.alt || `${spec.title ?? id}: ${c.name ?? ""} invisible grills, explained.`).trim(), "",
      "## YouTube Shorts title", (sp.ytTitle || `${spec.title ?? id} #shorts`).trim().slice(0, 100), "",
      "## YouTube tags", (sp.ytTags || tags.map((x) => x.replace(/^#/, "")).join(", ")).trim(), "",
      ...(facts.audience?.onlineHours ? ["## When to post", `${facts.audience.onlineHours}: when your viewers are online.`, ""] : []),
      "## Files", "- instagram.mp4: upload to Instagram Reels (30 fps)", "- youtube.mp4: YouTube Shorts (60 fps)", "- master.mp4: full-quality master", "",
      "## Credits", `Music: ${track ? `"${track.title}"${track.artist ? ` by ${track.artist}` : ""} (Mixkit, Mixkit Music Free License)` : spec.music}`,
      ...(spec.kind === "clips" && readJson(path.join(dir, "meta.json"), {}).flow ? [readJson(path.join(dir, "flow.json"), {}).recording ? "Voice: Top Grills' own recording" : "", "Footage: AI video made with Google Flow (Veo); sound effects: Mixkit (free licence)"].filter(Boolean)
        : spec.kind === "clips" ? [ownerVoice(id) ? "Voice: Top Grills' own recording" : fs.existsSync(path.join(dir, "voice.mp3")) ? `Voice: ElevenLabs (${readJson(path.join(dir, "meta.json"), {}).voice?.name ?? settings().voice?.voiceName ?? "your account"})` : "", "Footage: your own clips; sound effects: Mixkit (free licence)"].filter(Boolean)
        : [ownerVoice(id) ? "Voice: Top Grills' own recording" : `Voice: ElevenLabs (${readJson(path.join(dir, "meta.json"), {}).voice?.name ?? readJson(path.join(dir, "recipe.json"), {}).voice?.name ?? settings().voice?.voiceName ?? "your account"})`, "Visual engine: pdoom-video by mexicat (MIT)"]), ""].join("\n");
    fs.writeFileSync(path.join(dir, "post.md"), post);
    setMeta(id, { files: { instagram: `factory/reels/${id}/instagram.mp4`, youtube: `factory/reels/${id}/youtube.mp4`, master: `factory/reels/${id}/master.mp4`, poster: `factory/reels/${id}/poster.jpg`, voice: `factory/reels/${id}/voice.mp3` } });
    fs.rmSync(path.join(dir, "stills_raw"), { recursive: true, force: true });
    // the reel's score out of 5 (hook / body / close + the one thing to fix first), shown in the dashboard.
    // It never blocks the reel: the owner decides, the score only tells them (and the next script) where viewers drop.
    let scored = "";
    try {
      const card = scoreReel(dir, { targetLufs: settings().audio?.targetLufs });
      setMeta(id, { scorecard: scoreSummary(card) });
      log(id, `score: ${card.overall_score}/5 ${card.overall_label}. ${card.verdict}`);
      scored = `, score ${card.overall_score}/5`;
    } catch (e) { log(id, `warning: scorecard failed: ${e.message}`); }
    return { note: `instagram.mp4, youtube.mp4, poster, post.md${scored}` };
  },
  async done(id) {
    const sc = readJson(path.join(reelDir(id), "meta.json"), {}).selfCheck;
    const meta = setMeta(id, { status: "ready", stage: "done" }, sc?.passed ? `passed the factory's own check (${sc.rounds} round${sc.rounds === 1 ? "" : "s"}): ready for your approval${sc.voiceOnly?.length ? `; only the recording itself holds the score back: ${sc.voiceOnly.join(" · ")}` : ""}`
      : sc?.gaveUp ? `ready for your review: the factory could not fix everything in ${sc.rounds} rounds, still open: ${(sc.open ?? []).join(" · ")}` : "ready for your review");
    if (meta.topic && !id.startsWith("_")) {
      const tp = F("topics", "topics.json"), doc = readJson(tp, { topics: [] });
      const t = doc.topics.find((x) => x.id === meta.topic);
      if (t) { t.status = "used"; t.usedOn = today(); writeJson(tp, doc); }
    }
    return { note: "open it in the dashboard" };
  },
};

/** A key from .env.local by name (never printed). */
function envKey(name) {
  const env = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
  const v = env.match(new RegExp(`^${reEsc(name)}=(.+)$`, "m"))?.[1]?.trim();
  return v && !v.includes("paste") ? v : null;
}
const libraryVoice = (vid) => (settings().voice?.voices ?? []).find((x) => x.id === vid);

async function elevenCredits(keyEnv = "ELEVENLABS_API_KEY") {
  const key = envKey(keyEnv);
  if (!key) return null;
  try {
    const r = await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": key } });
    logUsage({ service: "elevenlabs", kind: "credit-check", source: "factory", ok: r.ok, ...(r.ok ? {} : { error: `HTTP ${r.status}` }) });
    if (!r.ok) return null; const s = await r.json(); return { left: s.character_limit - s.character_count };
  } catch (e) { logUsage({ service: "elevenlabs", kind: "credit-check", source: "factory", ok: false, error: String(e?.message ?? e) }); return null; }
}

// ------------------------------------------------------------------ commands
async function cmdContinue(id) {
  if (!id || !fs.existsSync(reelDir(id))) throw new Error(`no reel "${id}" in factory/reels`);
  lock();
  const meta = readJson(path.join(reelDir(id), "meta.json"), {});
  if (meta.kind === "drama") throw new Error(`"${id}" is a drama: node factory/run.mjs drama check|draw|layers|clips|voice|stills|render ${id} (factory/DRAMA.md)`);
  // a clip edit (your own footage) has its own steps; a motion-graphics reel the usual ones
  const STAGES = meta.kind === "clips" ? CLIP_STAGES : STAGES_MOTION, STAGE_FN = meta.kind === "clips" ? CLIP_FN : STAGE_FN_MOTION;
  const fromStage = opt("from", meta.stage && meta.stage !== "done" ? meta.stage : STAGES[0]);
  let i = STAGES.indexOf(fromStage === "render" && ["stills-ready", "render-queued"].includes(meta.status) ? "render" : fromStage);
  if (i < 0) throw new Error(`unknown stage "${fromStage}"`);
  // a fresh run always re-checks the script and spec first
  // ...except the final render of a reel whose stills were already approved: re-checking it against reels made since
  // could mark an approved reel "invalid" (the similarity check is symmetric)
  const approvedRender = STAGES[i] === "render" && meta.status === "render-queued";
  // a reel at the final check resumes there (no new render), unless Claude is re-making it after a "fix" review
  const atCheck = STAGES[i] === "check" && meta.status === "needs-final-check" && !flag("pause-after-stills")
    && mtime(path.join(reelDir(id), "edit.json")) <= mtime(path.join(reelDir(id), "master.mp4"));
  if (i > STAGES.indexOf("validate") && !flag("skip-validate") && !approvedRender && !atCheck) i = STAGES.indexOf("validate");
  // the motion engine keeps ONE reel's spec, word timings and music in motion-as-code/: if another reel was prepared after
  // this one was approved, rendering now would show that reel. Data + mix run again first (no voice, no credits used).
  if (approvedRender && meta.kind !== "clips" && STAGES.includes("data")) { i = STAGES.indexOf("data"); APPROVED_RERUN = true; }
  startProgress(id, STAGES);
  STAGES.slice(0, i).forEach((s) => step(s, "done"));
  log(id, `=== continue ${id} from "${STAGES[i]}" ===`);
  for (; i < STAGES.length; i++) {
    const s = STAGES[i];
    // the final render waits until the stills match the reference style (style-check + Claude's style-review.json)
    if (s === "render" && !flag("skip-style-check")) {
      const g = styleCheck(id, { quiet: true });
      if (!g.ok) {
        setMeta(id, { status: "stills-ready", stage: "render", problems: g.errors }, `style check: ${g.errors[0]}`);
        step(s, "waiting", g.errors[0]); endProgress("stills-ready", g.errors[0]); stopServer();
        return { reel: id, status: "stills-ready", note: "style check failed", errors: g.errors, board: g.board };
      }
    }
    setMeta(id, { stage: s });
    step(s, "running");
    try {
      const res = (await STAGE_FN[s](id)) ?? {};
      if (res.stop) { step(s, "waiting", res.note); endProgress(res.stop, res.note); stopServer(); return { reel: id, status: res.stop, note: res.note }; }
      step(s, "done", res.note ?? "");
      log(id, `✓ ${LABEL[s]}${res.note ? `: ${res.note}` : ""}`);
    } catch (e) {
      log(id, `✗ ${LABEL[s]} failed: ${e.message}`);
      step(s, "failed", e.message);
      setMeta(id, { status: "failed", stage: s, error: e.message }, e.message);
      endProgress("failed", e.message); stopServer();
      return { reel: id, status: "failed", stage: s, error: e.message };
    }
  }
  endProgress("ready"); stopServer();
  return { reel: id, status: "ready" };
}

const STAGES_MOTION = STAGES;
const STAGE_FN_MOTION = STAGE_FN;

// ------------------------------------------------------------------ clip edits: real footage cut like an editor (factory/CLIPS.md)
const CLIP_STAGES = ["analyze", "qc", "edit", "validate", "voice", "align", "stills", "render", "check", "export", "done"];
const VIDEO_RE = /\.(mov|mp4|m4v|mkv|webm|avi)$/i;
const clipEdit = (id) => readJson(path.join(reelDir(id), "edit.json"), null);
const clipHasVoice = (id) => { const e = clipEdit(id); return !!e && /voice/.test(e.mode ?? "") && fs.existsSync(path.join(reelDir(id), "script.md")) && !!scriptParts(id).voice; };
const CLIP_FN = {
  async analyze(id) {
    const dir = reelDir(id), cdir = path.join(dir, "clips");
    const clips = fs.existsSync(cdir) ? fs.readdirSync(cdir).filter((f) => VIDEO_RE.test(f)) : [];
    if (!clips.length) throw new Error("no clips uploaded (factory/reels/<id>/clips/ is empty)");
    const an = path.join(dir, "analysis.json"), newest = Math.max(...clips.map((f) => fs.statSync(path.join(cdir, f)).mtimeMs));
    if (!fs.existsSync(an) || fs.statSync(an).mtimeMs < newest || flag("reanalyze")) {
      const r = await run(id, "node", ["scripts/clip_analyze.mjs", path.join("factory", "reels", id)]);
      if (r.code !== 0) throw new Error(`clip analysis failed: ${r.out.trim().split("\n").pop()}`);
    }
    const a = readJson(an, { clips: [] });
    if (!fs.existsSync(path.join(dir, "brief.md")) || flag("rebrief")) fs.writeFileSync(path.join(dir, "brief.md"), clipBrief(id));
    return { note: `${a.clips.length} clips, ${a.clips.reduce((x, c) => x + (c.duration ?? 0), 0).toFixed(0)} s of footage` };
  },
  // Flow reels only: every AI clip is checked against its shot before the edit may use it (FLOW.md §6, flow-qc)
  async qc(id) {
    const dir = reelDir(id), meta = readJson(path.join(dir, "meta.json"), {});
    if (!meta.flow || !fs.existsSync(path.join(dir, "flow.json"))) return { note: "not a Flow reel" };
    const q = flowQc(id);
    if (!q.ok) {
      clipScan(id);
      fs.writeFileSync(path.join(dir, "qc-request.md"), qcRequest(id));
      setMeta(id, { status: "needs-qc", stage: "qc" }, q.why);
      return { stop: "needs-qc", note: `${ai()} checks every clip: factory/reels/${id}/qc-request.md` };
    }
    return { note: q.note };
  },
  async edit(id) {
    if (!clipEdit(id)) {
      setMeta(id, { status: "needs-edit", stage: "edit" }, `clips analysed: waiting for ${ai()} to write the edit`);
      return { stop: "needs-edit", note: `${ai()} writes edit.json + script.md from brief.md` };
    }
    return { note: "edit.json present" };
  },
  async validate(id) {
    const r = validateClips(id);
    for (const w of r.warnings) log(id, `warning: ${w}`);
    if (r.errors.length) {
      for (const e of r.errors) log(id, `ERROR: ${e}`);
      setMeta(id, { status: "invalid", stage: "validate", problems: r.errors }, r.errors[0]);
      return { stop: "invalid", note: r.errors.join(" · ") };
    }
    setMeta(id, { problems: [], warnings: r.warnings });
    return { note: `${r.shots} shots, about ${r.seconds} s${r.warnings.length ? `, ${r.warnings.length} warnings` : ""}` };
  },
  async voice(id) { return clipHasVoice(id) ? STAGE_FN_MOTION.voice(id) : { note: "no voice (music-led edit)" }; },
  async align(id) { return clipHasVoice(id) ? STAGE_FN_MOTION.align(id) : { note: "no voice" }; },
  async stills(id) {
    const r = await run(id, "node", ["scripts/clip_render.mjs", path.join("factory", "reels", id), "--draft", "--stills"]);
    if (r.code !== 0) throw new Error(`draft failed: ${r.out.trim().split("\n").filter((l) => !/^\s+at /.test(l)).pop()}`);
    const n = fs.readdirSync(path.join(reelDir(id), "stills")).length;
    if (flag("pause-after-stills")) {
      setMeta(id, { status: "stills-ready", stage: "render" }, "draft + stills ready for review");
      return { stop: "stills-ready", note: `${n} stills + draft.mp4` };
    }
    return { note: `${n} stills` };
  },
  async render(id) {
    const t0 = Date.now();
    setMeta(id, { status: "rendering" }, "final render");
    const r = await run(id, "node", ["scripts/clip_render.mjs", path.join("factory", "reels", id)]);
    if (r.code !== 0) throw new Error(`render failed: ${r.out.trim().split("\n").filter((l) => !/^\s+at /.test(l)).pop()}`);
    const info = readJson(path.join(reelDir(id), "render.json"), {}), e = clipEdit(id) ?? {};
    const scenes = [...(info.shots ?? []).map((x) => ({ plate: "shot", start: x.start, end: x.end })), ...(info.outroStart !== null && info.outroStart !== undefined ? [{ plate: "outro", start: info.outroStart, end: info.duration }] : [])];
    setMeta(id, { durationSec: info.duration, scenes, renderMinutes: +((Date.now() - t0) / 60000).toFixed(1) });
    // the export step reads the title and music from spec.json
    writeJson(path.join(reelDir(id), "spec.json"), { title: readJson(path.join(reelDir(id), "meta.json"), {}).title ?? id, music: e.music ?? null, kind: "clips" });
    return { note: `${info.duration} s, ${(info.shots ?? []).length} shots` };
  },
  async check(id) { return checkStage(id); }, // the factory's own final check (owner, 9 Dec 2026)
  async export(id) { return STAGE_FN_MOTION.export(id); },
  async done(id) { return STAGE_FN_MOTION.done(id); },
};

// ------------------------------------------------------------------ the factory's own final check (self-check loop)
// Owner, 9 Dec 2026: "i want factory to check by it self and if there is any mistake it should be fixed by factory and
// again check the reel and when it becomes as final as i like then it should be come to me for approval."
// After the final render the reel is NOT handed over. First a machine check of master.mp4 (size, length, letters
// hidden by the person, repeated words, black / frozen frames, loudness, end card), then contact sheets of the real
// render, then Claude reviews them item by item in final-review.json against the owner's own rules and notes.
// "fix" → Claude fixes edit.json, re-renders (stills → approve-render → the dashboard renders) and the check runs again.
// Only "pass" (or the round limit, with the open problems listed) exports the reel and puts it in front of the owner.
const FINAL_REVIEW = {
  hook: "the very first second already grabs attention (movement, a strong word, the main character), no slow or empty start",
  mainCharacter: "the main character (moustache, short wavy hair, dark checked shirt) leads the reel: the opener, most hero moments and any name / freeze moment are him",
  presenter: "the red-kurta / maroon printed-kurta presenter is in NO frame, not even for a moment or in a grid / bubble",
  facesClear: "no card, callout, label, caption or logo covers any part of a person's face at any moment (owner, 12 Dec 2026); the machine's face check is in the errors above",
  realMaterial: "every grill, cable and track on screen looks like OUR real material (factory/house/material/material-board.jpg + material-details.jpg): thin light-grey clear-coated cables between two slim dark-grey or white tracks, at most one support cable with small silver T-clips; no brass / gold fittings, handrail or posts, thick chrome rope or golden cables (owner, 14 Dec 2026)",
  wordsClear: "every word behind or in front of a person is fully readable: no letter is cut or covered by a head, hair, arm or body, also while the word enters and leaves (a word falling down through the person is a mistake)",
  spelling: "every on-screen word is spelled right, makes sense where it appears and is not used in the other recent reels",
  textSafe: "no text is cut off at the frame edge or overlaps other text, and nothing important sits in Instagram's top ~180 px, bottom ~280 px or right ~120 px",
  effects: "many effects and motions, and different ones: no stretch over ~6 s without an effect, title or camera move, and no effect repeated so often that it gets boring",
  colour: "colour changes with the story (not one look over the whole reel); nothing too dark, blown out or muddy",
  pacing: "cuts land on the beat, no shot drags, no jump that looks like a mistake, no black, frozen or broken frames",
  endCard: "the end card shows the logo, phone, @topgrillsindia and topgrills.in clearly, and no office / street address appears anywhere",
  ownerNotes: "everything the owner asked for (this reel's change requests and the standing notes listed in final-check.md) is done",
};
// what the owner has told the factory over time (dashboard notes + the owner's chats with Claude)
const OWNER_RULES = [
  "BTS / clip reels star the main character (settings.mainCharacter, factory/house/main-character.png).",
  "Never the red-kurta or maroon printed-kurta presenter in any frame.",
  "The grill is always our real material (factory/house/material): thin light-grey clear-coated cables between two slim dark-grey or white tracks, small silver T-clips on one support cable; no brass fittings, handrail, posts or thick chrome rope.",
  "Nothing covers a person's face: no card, label, caption, callout or logo on any face (the stepper card is retired).",
  "Words behind the person: every letter readable; if the person would cover any letter the word goes in front (no 'ACT ON', 'SFT').",
  "Fresh words in every reel: never the same on-screen words as the reels of the last 3 weeks.",
  "45–60 seconds, with room for many effects and motions (the reference reels are busy, never plain cuts only).",
  "Colour per scene, never one look (e.g. all black-and-white) over the whole reel.",
  "No office street address. The end card carries the phone, @topgrillsindia and topgrills.in.",
  "Only confirmed facts (factory/brand/facts.json).",
];
const LETTER_MAX_CHECK = 0.06; // the same rule as scripts/behind_text.py LETTER_MAX
const finalCfg = () => ({ maxRounds: 3, ...(settings().selfCheck ?? {}) });
/** The scorecard on the final render, as part of the self-check (owner, 12 Dec 2026: "what is it checking in self
 *  check of 2 rounds if in the end the score card is not giving the full score?"). Every beat or diagnostic under the
 *  target is a problem to fix, except what only a new voice could fix on the owner's own recording (listed for the
 *  owner instead). → { overall, target, open: [string], voiceOnly: [string] } */
function scoreForCheck(id, video) {
  const target = scoreCfg().target, card = scoreReel(reelDir(id), { video, targetLufs: settings().audio?.targetLufs });
  setMeta(id, { scorecard: scoreSummary(card) });
  const open = [], voiceOnly = [];
  for (const t of card.timeline) if (t.score < target) (t.voice_only ? voiceOnly : open).push(`${t.name} ${t.start}–${t.end} is ${t.score}/5: ${t.summary}${t.action ? ` → ${t.action}` : ""}`);
  for (const d of card.diagnostics) if (["Pacing", "Visuals", "Audio"].includes(d.parameter) && d.score < target) open.push(`${d.parameter} is ${d.score}/5${d.why ? `: ${d.why}` : ""}`);
  voiceOnly.push(...(card.voice_only ?? []).filter((w) => !voiceOnly.some((x) => x.includes(w))).map((w) => `(owner recording) ${w}`));
  return { overall: card.overall_score, target, open, voiceOnly };
}
const mtime = (f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0);

/** ffprobe + one ffmpeg pass (black frames, frozen frames, loudness) over master.mp4. */
function probeMaster(file) {
  const pr = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file], { encoding: "utf8" });
  let j = {}; try { j = JSON.parse(pr.stdout); } catch { /* reported by the caller */ }
  const v = (j.streams ?? []).find((s) => s.codec_type === "video"), a = (j.streams ?? []).find((s) => s.codec_type === "audio");
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vf", "blackdetect=d=0.3:pix_th=0.06,freezedetect=n=0.002:d=1.6", "-af", "ebur128=framelog=quiet", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const err = r.stderr || "";
  const black = [...err.matchAll(/black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)/g)].map((m) => ({ start: +m[1], end: +m[2], dur: +m[3] }));
  const freezeStarts = [...err.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]), freezeDur = [...err.matchAll(/freeze_duration: ([\d.]+)/g)].map((m) => +m[1]);
  const lufs = +(err.match(/Integrated loudness:\s*[\r\n]+\s*I:\s*(-?[\d.]+) LUFS/)?.[1] ?? NaN);
  return { width: v?.width, height: v?.height, duration: +(+(j.format?.duration ?? 0)).toFixed(2), audio: !!a, black, freezes: freezeStarts.map((s, i) => ({ start: s, dur: freezeDur[i] ?? null })), lufs };
}

/** Everything a machine can check on the real render. → { errors, warnings, probe } */
function machineCheck(id) {
  const dir = reelDir(id), errors = [], warnings = [], meta = readJson(path.join(dir, "meta.json"), {});
  const e = clipEdit(id) ?? {}, info = readJson(path.join(dir, "render.json"), {}), master = path.join(dir, "master.mp4");
  if (!fs.existsSync(master)) return { errors: ["master.mp4 is missing: the final render did not finish"], warnings, probe: null };
  const p = probeMaster(master);
  if (p.width !== 1080 || p.height !== 1920) errors.push(`the video is ${p.width}x${p.height}, not 1080x1920`);
  const [lo, hi] = meta.request?.length ?? [45, 60];
  if (p.duration < lo - 0.5) errors.push(`the reel is ${p.duration} s, shorter than the ${lo}–${hi} s asked for: add shots or effects`);
  else if (p.duration > hi + 5) warnings.push(`the reel is ${p.duration} s, longer than the ${lo}–${hi} s asked for`);
  if (e.outro !== false && (info.outroStart === null || info.outroStart === undefined)) errors.push("no end card (logo + phone + @topgrillsindia + topgrills.in)");
  const target = settings().audio?.targetLufs ?? -14;
  if (!p.audio) errors.push("the video has no sound");
  else if (Number.isFinite(p.lufs) && Math.abs(p.lufs - target) > 3) warnings.push(`loudness ${p.lufs} LUFS, target ${target}`);
  const end = info.outroStart ?? p.duration;
  for (const b of p.black) {
    if (b.start < 0.05 && b.dur < 0.6) continue; // a fade in from black at the very start
    if (b.end > p.duration - 0.1) continue; // the last frame
    (b.dur >= 0.6 ? errors : warnings).push(`black frames ${b.start.toFixed(1)}–${b.end.toFixed(1)} s (${b.dur.toFixed(1)} s)`);
  }
  for (const f of p.freezes) if (f.start < end - 0.5 && (f.dur ?? 9) > 2.4) warnings.push(`the picture stands still at ${f.start.toFixed(1)} s for ${f.dur ?? "?"} s: a freeze effect is fine, a stuck clip is not`);
  // words behind the person: the renderer's own report of where each word landed
  const bf = path.join(dir, "behind.json"), bj = readJson(bf, null), wanted = (e.shots ?? []).some((s) => [].concat(s.behind ?? []).length);
  if (wanted && (!bj || mtime(bf) < mtime(master) - 3600e3)) warnings.push("behind.json is missing or old: the letters behind the person could not be machine-checked (look at the word frames closely)");
  for (const s of bj?.shots ?? []) {
    if (!s.ok) { errors.push(`shot ${s.shot}: the words behind the person failed to render (${s.error ?? "unknown"}), the shot has no words`); continue; }
    for (const w of s.placed ?? []) if (!w.front && (w.letter ?? 0) > LETTER_MAX_CHECK) errors.push(`shot ${s.shot}: the person covers ${Math.round(w.letter * 100)}% of a letter of "${w.text}": move it (cy) or put it in front`);
  }
  for (const r of repeatedWords(id, e)) errors.push(`on-screen words repeat reel ${r.id}: ${r.shared.slice(0, 8).join(", ")}`);
  (e.shots ?? []).forEach((x, k) => { for (const b of [].concat(x.behind ?? [])) if (b.leave === "fall" && !b.front) errors.push(`shot ${k + 1}: "leave": "fall" drops the words down through the person (letters cut on the way out): leave it out (they smear out sideways) or put them in front`); });
  if (/kurta/i.test(JSON.stringify(e))) warnings.push("edit.json mentions a kurta: make sure that presenter is in no frame");
  const fc = faceCover(id, false);
  if (fc.error) warnings.push(`the face check did not run (${fc.error}): look at every face in the sheets for cards, labels or captions on it`);
  for (const h of fc.hits ?? []) errors.push(faceHitText(h));
  return { errors, warnings, probe: p };
}

/** Nothing drawn may cover a person's face (owner, 12 Dec 2026: the stepper card sat on the main character's face):
 *  scripts/face_cover_check.py finds the faces in the edited shots and compares them with the overlay and text layers.
 *  → { hits: [{ from, to, shot, share, by, picture }] } or { error } */
function faceCover(id, draft) {
  const dir = reelDir(id);
  if (!fs.existsSync(path.join(dir, draft ? "render_draft.json" : "render.json"))) return { error: "no render yet" };
  const r = spawnSync(PY_FX(), ["-I", path.join(ROOT, "scripts", "face_cover_check.py"), dir, ...(draft ? ["--draft"] : [])], { encoding: "utf8", timeout: 900_000, maxBuffer: 1 << 26 });
  if (r.status !== 0) return { error: (r.stderr || "").trim().split("\n").slice(-2).join(" | ") || `exit ${r.status}` };
  return readJson(path.join(dir, draft ? "face-cover_draft.json" : "face-cover.json"), { error: "no face-cover.json" });
}
const faceHitText = (h) => `${h.by.join(" + ")} covers ${Math.round(h.share * 100)}% of a face at ${h.from}–${h.to} s (shot ${h.shot}${h.picture ? `, see ${h.picture}` : ""}): move it off the face (card x / y, callout lx / ly, text y) or take it out`;

/** Contact sheets of the real render (1 frame a second, 20 a page) and a frame of every word moment. */
function finalSheets(id) {
  const dir = reelDir(id), out = path.join(dir, "final-check"), master = path.join(dir, "master.mp4");
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  spawnSync("ffmpeg", ["-v", "error", "-y", "-i", master, "-vf", "fps=1,scale=216:384,tile=5x4:padding=4:color=black" /* no drawtext: it crashes without fontconfig on Windows */, "-q:v", "3", path.join(out, "sheet_%02d.jpg")]);
  // every moment with words behind / in front of a person, big enough to read each letter
  const info = readJson(path.join(dir, "render.json"), {}), e = clipEdit(id) ?? {}, times = [];
  (e.shots ?? []).forEach((s, i) => {
    const st = info.shots?.[i]?.start; if (st === undefined) return;
    const dur = (info.shots[i].end ?? st) - st;
    for (const b of [].concat(s.behind ?? [])) {
      const a = +(b.at ?? 0), u = Math.min(+(b.until ?? dur), dur);
      times.push({ t: st + a + Math.max(0.35, (u - a) * 0.6), what: `shot ${i + 1}: ${b.text ?? (b.lines ?? []).map((l) => l.t).join(" / ")}` });
    }
  });
  const words = [];
  times.slice(0, 24).forEach((x, k) => {
    const f = path.join(out, `w_${String(k + 1).padStart(2, "0")}.jpg`);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", x.t.toFixed(2), "-i", master, "-frames:v", "1", "-vf", "scale=360:640", "-q:v", "3", f]);
    if (fs.existsSync(f)) words.push({ file: `factory/reels/${id}/final-check/${path.basename(f)}`, t: +x.t.toFixed(2), what: x.what });
  });
  const sheets = fs.readdirSync(out).filter((f) => f.startsWith("sheet_")).sort().map((f) => `factory/reels/${id}/final-check/${f}`);
  return { sheets, words };
}

/** The owner's notes on this reel (change requests) and the latest notes they sent on other reels. */
function ownerNotes(id) {
  const mine = [], others = [];
  for (const r of fs.readdirSync(F("reels"))) {
    const m = readJson(path.join(reelDir(r), "meta.json"), {});
    for (const h of m.statusHistory ?? []) if (h.status === "changes-requested" && h.note) (r === id ? mine : others).push({ reel: r, at: h.at, note: h.note });
  }
  return { mine, others: others.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 8) };
}

function finalRequest(id, mc, sh, rounds, score = null) {
  const notes = ownerNotes(id), max = finalCfg().maxRounds;
  const example = { verdict: "pass | fix", ...Object.fromEntries(Object.keys(FINAL_REVIEW).map((k) => [k, { ok: true, note: "what you saw (times)" }])), fixes: ["what you change in edit.json, one line each (only for fix)"] };
  return [`# Final check: ${id} (round ${rounds} of ${max})`, "",
    "The final render is done. Before the owner sees it, look at the REAL render like the owner would and judge it item by",
    `item. Write \`final-review.json\` in this folder, then run \`node factory/run.mjs final-check ${id}\`.`, "",
    "## Machine check", ...(mc.errors.length ? mc.errors.map((x) => `- ERROR: ${x}`) : ["- no errors"]), ...mc.warnings.map((x) => `- warning: ${x}`),
    `- ${mc.probe ? `${mc.probe.width}x${mc.probe.height}, ${mc.probe.duration} s, ${Number.isFinite(mc.probe.lufs) ? `${mc.probe.lufs} LUFS` : "loudness unknown"}` : "no probe"}`, "",
    ...(score ? [`## Score: ${score.overall}/5 (target ${score.target}, scorecard.json)`,
      "Every line below blocks the pass: fix it in edit.json like any other problem (hook proof as on-screen text, a short",
      "end card ending on the last word, a save / send ask on screen, loudness, moving shots).",
      ...(score.open.length ? score.open.map((x) => `- ${x}`) : ["- nothing under the target"]),
      ...(score.voiceOnly.length ? ["", "Only a new voice could fix these (the owner's recording stays as it is): they don't block, the owner sees them.", ...score.voiceOnly.map((x) => `- ${x}`)] : []), ""] : []),
    "## Look at every one of these images (Read tool)", ...sh.sheets.map((f, k) => `- ${f}: 20 frames, one a second, left to right then down: ${k * 20}–${k * 20 + 19} s`),
    ...(sh.words.length ? ["", "### Every word moment (check every letter against the person)", ...sh.words.map((w) => `- ${w.file}: ${w.what} at ${w.t} s`)] : []),
    `- stills/ and draft.mp4 are the older draft: judge the final images above, not those`, "",
    "## What the owner asked for", ...(notes.mine.length ? notes.mine.map((n) => `- on THIS reel (${String(n.at).slice(0, 10)}): ${n.note}`) : ["- nothing on this reel yet"]),
    ...notes.others.map((n) => `- before, on ${n.reel}: ${n.note}`), "", "### Standing rules from the owner", ...OWNER_RULES.map((x) => `- ${x}`), "",
    "## final-review.json", "```json", JSON.stringify(example, null, 2), "```",
    ...Object.entries(FINAL_REVIEW).map(([k, v]) => `- **${k}**: ${v}`), "",
    "Be the strict owner: when in doubt it is NOT ok. `pass` only when every item is ok, the machine check has no errors and the score has nothing open.", "",
    "## If something is wrong (verdict fix)",
    "1. Fix edit.json (and script.md if the plan changes). Words the person covers: another `cy`, a shorter word, or `\"front\": true`.",
    `2. \`node factory/run.mjs final-check ${id}\` records your review (it says what is still open).`,
    `3. \`node factory/run.mjs validate ${id}\` until no errors, then \`node factory/run.mjs continue ${id} --pause-after-stills\`.`,
    "4. Look at the new stills, write style-review.json again (it must be newer than the stills).",
    `5. \`node factory/run.mjs approve-render ${id}\`. The dashboard renders it and this check runs again on the new render.`,
    `After round ${max} the reel goes to the owner anyway, with the problems that are still open listed for them.`, ""].join("\n");
}

/** Has this render passed? → { ok, why, problems, review, giveUp, open } */
function finalGate(id) {
  const dir = reelDir(id), master = path.join(dir, "master.mp4"), fc = readJson(path.join(dir, "final-check.json"), {});
  const rf = path.join(dir, "final-review.json"), rv = readJson(rf, null), problems = [];
  const machine = fc.machine ?? { errors: [], warnings: [] };
  if (!rv) return { ok: false, why: `waiting for ${ai()}'s final review (factory/reels/${id}/final-check.md)` };
  if (mtime(rf) < mtime(master)) return { ok: false, why: "final-review.json is older than the new render: review the new render" };
  const malformed = [];
  if (!["pass", "fix"].includes(rv.verdict)) malformed.push('final-review.json: "verdict" must be "pass" or "fix"');
  for (const k of Object.keys(FINAL_REVIEW)) {
    const it = rv[k];
    if (!it || typeof it.ok !== "boolean") malformed.push(`final-review.json: "${k}" { "ok": true|false, "note": "..." } is missing (${FINAL_REVIEW[k]})`);
    else if (!it.ok) problems.push(`${k}: ${it.note ?? "not ok"}`);
  }
  for (const x of machine.errors ?? []) problems.push(`machine check: ${x}`);
  // the score is part of the check: a reel the scorecard gives less than the target is not finished
  if (fc.score && fc.score.overall < fc.score.target) for (const x of fc.score.open ?? []) problems.push(`score ${fc.score.overall}/5: ${x}`);
  if (malformed.length) return { ok: false, why: malformed[0], problems: malformed, review: rv };
  if (!problems.length && rv.verdict === "pass") return { ok: true, review: rv };
  if (!problems.length) problems.push(...[].concat(rv.fixes ?? ["the review asks for fixes"]));
  if ((fc.rounds ?? 1) >= finalCfg().maxRounds) return { ok: false, giveUp: true, open: problems, review: rv };
  return { ok: false, why: `${rv.verdict === "pass" ? 'verdict "pass" but not ok: ' : ""}${problems[0]}`, problems, review: rv };
}

/** The check stage: machine check + sheets once per new render, then the gate. */
async function checkStage(id) {
  const dir = reelDir(id), master = path.join(dir, "master.mp4"), fcp = path.join(dir, "final-check.json");
  const fc = readJson(fcp, {}), at = mtime(master);
  if (fc.renderAt !== at) {
    const meta = readJson(path.join(dir, "meta.json"), {});
    const rounds = (meta.selfCheck?.rounds ?? 0) + 1;
    log(id, `final check round ${rounds}: machine check + contact sheets of master.mp4`);
    const mc = machineCheck(id), sh = finalSheets(id);
    let score = null;
    try { score = scoreForCheck(id, master); log(id, `final check score: ${score.overall}/5 (target ${score.target})${score.open.length ? `: ${score.open.join(" · ")}` : ""}`); }
    catch (err) { log(id, `warning: scorecard on the final render failed: ${err.message}`); }
    writeJson(fcp, { renderAt: at, rounds, machine: { errors: mc.errors, warnings: mc.warnings }, probe: mc.probe, score, ...sh, checkedAt: now() });
    fs.writeFileSync(path.join(dir, "final-check.md"), finalRequest(id, mc, sh, rounds, score));
    setMeta(id, { selfCheck: { rounds, at: now(), machineErrors: mc.errors, machineWarnings: mc.warnings, passed: false } });
    for (const x of mc.errors) log(id, `final check ERROR: ${x}`);
    for (const x of mc.warnings) log(id, `final check warning: ${x}`);
  }
  const g = finalGate(id), rounds = readJson(fcp, {}).rounds ?? 1, sc = readJson(path.join(dir, "meta.json"), {}).selfCheck ?? {};
  if (g.ok) {
    setMeta(id, { problems: [], selfCheck: { ...sc, passed: true, gaveUp: false, rounds, open: [], voiceOnly: readJson(fcp, {}).score?.voiceOnly ?? [], at: now() } });
    return { note: `passed the factory's own check (round ${rounds})` };
  }
  if (g.giveUp) {
    setMeta(id, { selfCheck: { ...sc, passed: false, gaveUp: true, rounds, open: g.open, at: now() } });
    log(id, `final check: round limit reached, handing it to the owner with ${g.open.length} open problem(s)`);
    return { note: `round limit: ${g.open.length} problem(s) left for the owner` };
  }
  setMeta(id, { status: "needs-final-check", stage: "check", problems: g.problems ?? [] }, g.why);
  return { stop: "needs-final-check", note: g.why };
}

/** `final-check <id>`: Claude recorded its review → pass: export and hand to the owner; fix: record the round. */
async function cmdFinalCheck(id) {
  if (!id || !fs.existsSync(reelDir(id))) throw new Error(`no reel "${id}" in factory/reels`);
  const dir = reelDir(id), meta = readJson(path.join(dir, "meta.json"), {});
  if (!fs.existsSync(path.join(dir, "final-check.json"))) throw new Error(`reel "${id}" has no final check yet (it runs after the final render)`);
  const g = finalGate(id), rf = path.join(dir, "final-review.json"), rv = readJson(rf, null);
  // every review is kept, so the owner can see what the factory found and fixed in each round
  const hp = path.join(dir, "final-reviews.json"), hist = readJson(hp, { rounds: [] });
  if (rv && !hist.rounds.some((r) => r.reviewedAt === mtime(rf))) { hist.rounds.push({ round: readJson(path.join(dir, "final-check.json"), {}).rounds, reviewedAt: mtime(rf), ...rv }); writeJson(hp, hist); }
  if (g.ok || g.giveUp) {
    if (meta.status !== "needs-final-check") return { reel: id, status: meta.status, ok: !!g.ok, note: "already past the check" };
    return { ...(await cmdContinue(id)), selfCheck: g.ok ? "passed" : "round limit reached: handed to the owner with the open problems", open: g.open ?? [] };
  }
  return { reel: id, status: meta.status, ok: false, note: g.why, problems: g.problems ?? [],
    next: g.review?.verdict === "fix" || g.problems?.length ? `fix edit.json → validate ${id} → continue ${id} --pause-after-stills → style-review.json → approve-render ${id}` : "write final-review.json (see final-check.md)" };
}

// ------------------------------------------------------------------ Flow clip check (FLOW.md §6)
// Owner + team, 9 Dec 2026: Flow clips reached the edit with a football that changed design, a hidden cut, a face
// close-up and an arm reaching through the cables. Now every clip is looked at frame by frame (its sheet) against
// these checks and its shot's "must" list BEFORE the edit; the edit may only use the windows the check passed.
const QC_CHECKS = {
  must: "shows every item of the shot's \"must\" list, clearly",
  topic: "matches the meaning of its voice line (not just the same objects)",
  // 10 Dec 2026, owner: "real shooting videos, not AI generated": people with faces, bodies and hands are wanted now,
  // so these checks ask whether they look like a real shoot, not whether they are hidden
  face: "faces look like real people (skin texture, steady eyes and teeth, no warping, melting or plastic skin) and stay the same person as the cast references for the whole take; nobody looks into the lens; no talking lips",
  body: "bodies whole and in proportion: no extra, missing or merging arms and legs, joints bend the right way, feet planted (no sliding or floating), movement has real weight and a natural pace",
  cut: "one continuous take: no hidden cut, jump, teleport or morph",
  props: "props keep the same design, colour and size as in the other clips",
  cast: "people keep the same clothes, build and hair as the cast looks",
  physics: "nothing passes between / through the cables; the cables do not bend, vanish or move",
  // 14 Dec 2026, owner: Flow showed a different material than the real one (brass swivel fittings on a chunky channel,
  // golden cables, a deck railing with a handrail and posts); compare with factory/house/material/material-board.jpg
  grill: "the grill is OUR real material (factory/house/material/material-board.jpg + material-details.jpg): many thin light-grey cables under a clear coating, evenly 2 inches apart, between two slim tracks (dark grey or white; top under the ceiling, bottom on the low wall). Close up, ONE thin horizontal support cable with small silver T-clips and small crimped end loops are real. Fails on a net, mesh, cage, several horizontal wires, glass, a handrail or posts on the cables, brass / gold / round swivel fittings, a chunky open C-channel, thick twisted chrome rope, big chrome deck-railing end fittings or golden / coloured cables (factory/house/material/wrong-looks.jpg)",
  hands: "hands and fingers look real: 5 fingers, natural grip, nothing passes through a hand, no melting",
  text: "no garbled text, logos or watermarks",
  child: "no child in danger (leaning, climbing, at the edge)",
};
const qcFile = (id) => path.join(reelDir(id), "qc.json");
// 10 Dec 2026, "mistake chances should be only 1%": a machine scan (scripts/flow_clip_scan.py: faces with MediaPipe,
// hidden cuts with PySceneDetect, sudden jumps) runs on every clip before Claude looks. On the 9 Dec clips it found all
// 5 clips with a face and the hidden cut, with no false alarm on the clean clips. Its flags bind the edit: a "use"
// window may never cross a cut flag, and may overlap a jump flag only when the check explains why in "machine".
// Since the real-shoot rule (10 Dec 2026) faces are wanted: face flags only point at the seconds to look at closest.
const scanFile = (id) => path.join(reelDir(id), "clip-scan.json");
function clipScan(id) {
  const dir = reelDir(id), out = scanFile(id), clips = clipList(id);
  if (!clips.length) return null;
  const newest = Math.max(...clips.map((c) => fs.statSync(path.join(dir, "clips", c)).mtimeMs));
  const have = readJson(out, null);
  if (have && fs.statSync(out).mtimeMs >= newest && clips.every((c) => have.clips?.some((x) => sameClip(x.file, c)))) return have;
  log(id, `machine scan of ${clips.length} clip(s): faces, hidden cuts, jumps`);
  const r = spawnSync(PY_FX(), ["-I", path.join(ROOT, "scripts", "flow_clip_scan.py"), path.join(dir, "clips"), out], { encoding: "utf8", timeout: 900_000 });
  if (r.status !== 0) { log(id, `machine scan failed: ${(r.stderr || "").trim().split("\n").pop()}`); return null; }
  return readJson(out, null);
}
const overlaps = (w, f) => w[0] < f.to && w[1] > f.from;
function clipList(id) {
  const cdir = path.join(reelDir(id), "clips");
  return fs.existsSync(cdir) ? fs.readdirSync(cdir).filter((f) => VIDEO_RE.test(f)).sort() : [];
}
const sameClip = (a, b) => String(a).replace(/^clips\//, "") === String(b).replace(/^clips\//, "");
// clips the factory drew itself (phone screens, counters: clips/drawn-*.mp4, 12 Dec 2026) are
// graphics, not AI footage: the Flow clip check (qc.json) does not apply to them
const isDrawn = (f) => /^drawn-/i.test(path.basename(String(f)));
/** Is qc.json complete and newer than every clip? → { ok, why | note, errors } */
function flowQc(id) {
  const dir = reelDir(id), f = qcFile(id), clips = clipList(id).filter((c) => !isDrawn(c));
  if (!fs.existsSync(f)) return { ok: false, why: `clips uploaded: waiting for ${ai()} to check every clip (qc.json)` };
  const newest = Math.max(0, ...clips.map((c) => fs.statSync(path.join(dir, "clips", c)).mtimeMs));
  if (fs.statSync(f).mtimeMs < newest) return { ok: false, why: "new clips since the last check: checking them again" };
  const r = checkQc(id);
  if (r.errors.length) return { ok: false, why: `clip check incomplete: ${r.errors[0]}`, errors: r.errors };
  return { ok: true, note: `${r.usable}/${clips.length} clips usable${r.missing.length ? `, shots without a clip: ${r.missing.join(", ")}` : ""}` };
}
function checkQc(id) {
  const dir = reelDir(id), q = readJson(qcFile(id), null), errors = [];
  if (!q || !Array.isArray(q.clips)) return { errors: ["qc.json is missing or has no clips list"], usable: 0, missing: [] };
  const plan = readJson(path.join(dir, "flow.json"), { shots: [] }), a = readJson(path.join(dir, "analysis.json"), { clips: [] });
  const scan = readJson(scanFile(id), null);
  for (const file of clipList(id).filter((c) => !isDrawn(c))) {
    const c = q.clips.find((x) => sameClip(x.file, file));
    const tag = `clip ${file}`;
    if (!c) { errors.push(`${tag} is not checked`); continue; }
    if (!["ok", "partial", "reject"].includes(c.verdict)) errors.push(`${tag}: verdict must be ok, partial or reject`);
    if (c.verdict !== "reject" && !plan.shots.some((sh) => sh.n === c.shot)) errors.push(`${tag}: "shot" must be the flow.json shot number it was made for`);
    for (const k of Object.keys(QC_CHECKS)) if (typeof c.checks?.[k] !== "boolean") errors.push(`${tag}: checks.${k} (true = passed) is missing`);
    const failed = Object.keys(QC_CHECKS).filter((k) => c.checks?.[k] === false);
    if (failed.length && c.verdict === "ok") errors.push(`${tag}: ${failed.join(", ")} failed, so it cannot be "ok": "partial" with clean windows in "use", or "reject"`);
    if (c.verdict !== "ok" && !(c.problems ?? []).length) errors.push(`${tag}: say what is wrong in "problems" (it goes into the regenerate prompt)`);
    const dur = a.clips.find((k) => sameClip(k.file, file))?.duration ?? 8;
    if (c.verdict !== "reject") {
      if (!Array.isArray(c.use) || !c.use.length) errors.push(`${tag}: "use": [[in, out]] the clean seconds the edit may use`);
      for (const w of c.use ?? []) if (!(Array.isArray(w) && w[0] >= 0 && w[1] > w[0] + 0.3 && w[1] <= dur + 0.05)) errors.push(`${tag}: use window ${JSON.stringify(w)} must be [in, out] inside 0–${dur} s`);
      // a real shoot never shows the first and last frames of an AI take: they warp and settle there
      for (const w of (c.use ?? []).filter(Array.isArray)) if (w[0] < 0.3 || w[1] > dur - 0.3) errors.push(`${tag}: use window ${JSON.stringify(w)} must leave out the first and last 0.3 s of the take (${0.3}–${+(dur - 0.3).toFixed(2)} s)`);
      // the machine scan's flags (clip-scan.json) bind the edit windows
      const flags = scan?.clips?.find((k) => sameClip(k.file, file))?.flags ?? [];
      for (const w of (c.use ?? []).filter(Array.isArray)) for (const f of flags.filter((x) => x.kind !== "face" && overlaps(w, x))) {
        if (f.kind === "cut") errors.push(`${tag}: use window ${JSON.stringify(w)} crosses the ${f.note} (machine scan): split the window around it`);
        else if (!String(c.machine ?? "").trim()) errors.push(`${tag}: use window ${JSON.stringify(w)} overlaps a machine flag (${f.kind} ${f.from}–${f.to} s: ${f.note}). Cut it out of "use", or say in "machine" why it is a false alarm (look at that moment in the clip first)`);
      }
    }
  }
  const usable = q.clips.filter((c) => c.verdict !== "reject");
  const missing = plan.shots.filter((sh) => !usable.some((c) => c.shot === sh.n)).map((sh) => sh.n);
  return { errors, usable: usable.length, missing };
}
/** The page Claude reads to check the clips. */
function qcRequest(id) {
  const dir = reelDir(id), plan = readJson(path.join(dir, "flow.json"), { shots: [] });
  const fence = "```", scan = readJson(scanFile(id), null);
  const scanMd = scan ? `## Machine scan (clip-scan.json): look at every flagged moment first
${scan.clips.map((c) => `- ${c.file}: ${c.flags.length ? c.flags.map((f) => `${f.kind} ${f.from}–${f.to} s (${f.note})`).join("; ") : "no flags"}`).join("\n")}

A "use" window may never cross a cut flag. It may overlap a jump flag only when you looked and it is a false alarm:
then say so in the clip's "machine" note. Faces are wanted (real-shoot reels): a face flag only marks the seconds to
look at closest. Step through them frame by frame: the face must stay the same person as the cast reference, with
steady eyes, teeth and skin, no warping. One bad frame fails the face check for that window.
` : "## Machine scan\nThe scan did not run: be extra careful with faces, bodies and hidden cuts.\n";
  return `# Clip check: ${id}

Look at EVERY sheet in sheets/ (one frame every 0.5 s) and, for a doubtful moment, the clip itself. Write qc.json,
then run: node factory/run.mjs flow-qc ${id}

${fence}json
{ "clips": [ { "file": "clips/01-....mp4", "shot": 7, "verdict": "ok | partial | reject",
  "use": [[0.0, 5.5]], "checks": { ${Object.keys(QC_CHECKS).map((k) => `"${k}": true`).join(", ")} },
  "problems": ["the ball turns yellow-black at 4 s", "hidden cut at 6.0 s"], "machine": "" } ] }
${fence}

${scanMd}
- shot: the flow.json shot it was made for (file numbers may not match shot numbers: go by what it shows).
- use: only the seconds where every check passes, never the first or last 0.3 s of a take; the edit can use nothing else.
- Real material: open factory/house/material/material-board.jpg + material-details.jpg (our real cables, tracks and
  T-clips) and wrong-looks.jpg (what
  Flow drew instead on 12 Dec 2026) first; a clip whose grill does not look like the real one fails \`grill\`.
- Real shoot test: would a viewer believe a phone filmed this? Faces, bodies, hands, feet and their motion are checked
  as strictly as the grill: an extra finger, a sliding foot, a face that changes, a too-smooth "AI" glide all fail.
- reject when no clean 1.5 s is left, or the clip shows the opposite of the claim (something passing the cables).
- Be strict: the team rejects reels for one wrong frame.

Checks (true = passed):
${Object.entries(QC_CHECKS).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

## Shots
${plan.shots.map((sh) => `### Shot ${sh.n} · ${sh.beat} · voice line(s) ${JSON.stringify(sh.lines)}
- Covers: ${(sh.covers ?? []).join(", ") || "-"}
- Must show: ${(sh.must ?? []).join("; ") || "-"}
- Action: ${sh.action}`).join("\n")}
`;
}
/** flow-qc <id>: checks qc.json; shots left without a clean clip get a regenerate prompt (regenerate.md). */
function cmdFlowQc(id) {
  const dir = reelDir(id ?? "");
  if (!id || !fs.existsSync(dir)) throw new Error(`no reel "${id}" in factory/reels`);
  clipScan(id);
  const r = checkQc(id);
  if (r.errors.length) return { reel: id, ok: false, errors: r.errors };
  const plan = readJson(path.join(dir, "flow.json"), { shots: [] }), q = readJson(qcFile(id), { clips: [] });
  const fence = "```";
  if (r.missing.length) {
    const md = `# Make these clips again: ${id}\n\nThe clip check found no clean take for ${r.missing.length} shot(s). Each prompt below is changed where the last takes went wrong (for example a broken face → one shot size wider on a still camera) and says what must happen instead. Make 4 takes of each (same ingredients), upload every take that looks right (\`05a.mp4\`, \`05b.mp4\` …), and the reel continues.\n\n${r.missing.map((n) => {
      const sh = plan.shots.find((x) => x.n === n), mine = q.clips.filter((c) => c.shot === n);
      const failed = [...new Set(mine.flatMap((c) => Object.keys(c.checks ?? {}).filter((k) => c.checks[k] === false)))];
      const probs = mine.flatMap((c) => c.problems ?? []);
      const g = regenPrompt(sh, plan, failed);
      return `## Shot ${n} · ${sh.beat}\n\nLast takes: ${probs.join("; ") || "no clean seconds"}\n${g.rewrite ? "\n**Claude: the takes showed the wrong thing (must / topic / child failed), so the shot itself is rewritten in flow.json before it is made again.**\n" : ""}Ingredients: ${shotIngredients(g.shot, plan).join(", ") || "none (Text to Video)"}\n\n${fence}\n${g.prompt}\n${fence}`;
    }).join("\n\n")}\n`;
    fs.writeFileSync(path.join(dir, "regenerate.md"), md);
    if (!flag("accept")) {
      setMeta(id, { status: "uploading", stage: "analyze" }, `clip check: ${r.missing.length} shot(s) need a new clip (regenerate.md)`);
      return { reel: id, ok: true, usable: r.usable, missing: r.missing, regenerate: `factory/reels/${id}/regenerate.md`, status: "uploading", note: "make these clips again, or run flow-qc --accept to edit with what is there" };
    }
  }
  setMeta(id, { status: "needs-edit", stage: "edit" }, `clip check passed: ${r.usable} usable clip(s)`);
  return { reel: id, ok: true, usable: r.usable, missing: r.missing, status: "needs-edit" };
}

// ------------------------------------------------------------------ style check (reference fidelity)
// Owner + team, 9 Dec 2026: "factory still can not acquire 100% theme, style, font, font style, animation, effects of
// given reference videos". Before the final render the stills are measured against the reference frames
// (scripts/style_check.py: brightness, saturation, contrast, dark share, main colours, a side-by-side board) and the
// spec is checked against the style pack. Then Claude reviews the board item by item in style-review.json; every
// item must match. continue stops before the render until both pass (--skip-style-check overrides, owner only).
const STYLE_REVIEW = {
  background: "the background / footage has the reference's brightness and look (bright footage stays bright, dark stays dark)",
  fonts: "the same font family and weight for display words and captions (Gujarati in the style's matching Gujarati font)",
  textSize: "hero words and captions are the reference's size relative to the frame",
  textPlacement: "text sits where the reference puts it (height, alignment, behind / in front of people)",
  colours: "the same colour roles: the reference's accent colour on the same kind of word, same text colours",
  captions: "the caption system works like the reference (words per line, highlight, case, stroke / shadow)",
  animation: "text and elements enter and leave like the reference (pop / slide / blur / typewriter, speed)",
  transitions: "the same kinds of cuts and transitions, at the same rhythm",
  effects: "the reference's effects are there (glow, grain, light leaks, shake, motion blur) and nothing it does not use",
  pacing: "shot length and cut rhythm close to the reference",
};
const STYLE_TOL = { brightness: 0.12, saturation: 0.1, darkShare: 0.25, warmth: 0.08 };
const PY_FX = () => [path.join(ROOT, "tools", "effects-venv", "Scripts", "python.exe"), path.join(ROOT, "tools", "effects-venv", "bin", "python"), process.platform === "win32" ? "python" : "python3"].find((p) => !p.includes(path.sep) || fs.existsSync(p));
function reelStyle(id) {
  const dir = reelDir(id), spec = readJson(path.join(dir, "spec.json"), {}), edit = readJson(path.join(dir, "edit.json"), {});
  const sid = spec.kind === "clips" ? edit.style ?? null : spec.style ?? edit.style ?? null;
  // the house edit (captions "house" / edit.house) is checked against the account's newest reel unless the edit names one
  // owner, 10 Dec 2026: only the full house template (house captions) is held to the warehouse reference; a reel that
  // just borrows the house layer (logo, leaks, cards, callouts) keeps its own look and captions
  const houseRef = edit.captions === "house" ? "factory/house/refs/Dgrp_PhmUTo.mp4" : null;
  return { sid, reference: edit.reference ?? spec.reference ?? (houseRef && fs.existsSync(path.join(ROOT, houseRef)) ? houseRef : null), spec, edit, kind: spec.kind === "clips" || fs.existsSync(path.join(dir, "edit.json")) ? "clips" : "motion" };
}
/** Frames of a reference video (a reel the owner sent, not a style pack): 1 frame every 2 s, cached. */
function referenceFrames(id, file) {
  // cached per reference: a reel whose reference changes must not be measured against the old one
  const out = path.join(reelDir(id), "ref-frames", path.basename(file).replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_"));
  if (!fs.existsSync(out) || !fs.readdirSync(out).length) {
    fs.mkdirSync(out, { recursive: true });
    spawnSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-vf", "fps=0.5,scale=540:-2", "-q:v", "3", path.join(out, "ref_%02d.jpg")]);
  }
  return out;
}
function styleCheck(id, { quiet = false } = {}) {
  const dir = reelDir(id ?? "");
  if (!id || !fs.existsSync(dir)) throw new Error(`no reel "${id}" in factory/reels`);
  // the owner pressed "Render it anyway" in the dashboard: the style match is waived for this reel (its render too)
  const waived = readJson(path.join(dir, "meta.json"), {}).styleWaived;
  if (waived) return { ok: true, waived: true, note: `style match waived by the owner (${waived.at ?? "dashboard"})` };
  const { sid, reference, spec, edit, kind } = reelStyle(id);
  if (!sid && !reference) return { ok: true, note: "no style or reference set: nothing to match" };
  const errors = [], warnings = [];
  const st = sid ? readJson(F("styles", sid, "style.json"), null) : null;
  if (sid && !st) errors.push(`style ${sid} has no style.json`);
  const refDir = reference ? referenceFrames(id, path.isAbsolute(reference) ? reference : path.join(ROOT, reference)) : F("styles", sid, "shots");
  const ours = path.join(dir, "stills");
  if (!fs.existsSync(ours) || !fs.readdirSync(ours).length) return { ok: false, errors: ["no stills yet: run continue with --pause-after-stills first"] };
  const board = path.join(dir, "style-board.jpg");
  const r = spawnSync(PY_FX(), ["-I", path.join(ROOT, "scripts", "style_check.py"), refDir, ours, board], { encoding: "utf8" });
  let m = null;
  try { m = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { /* reported below */ }
  if (!m || m.error) errors.push(`style measure failed: ${m?.error ?? (r.stderr || "").trim().split("\n").pop()}`);
  else {
    const say = { brightness: ["darker", "brighter"], saturation: ["greyer", "more colourful"], darkShare: ["less dark area", "more dark area"], warmth: ["cooler", "warmer"] };
    for (const [k, tol] of Object.entries(STYLE_TOL)) {
      const d = m.ours[k] - m.reference[k];
      if (Math.abs(d) > tol) errors.push(`${k}: ours ${m.ours[k]} vs reference ${m.reference[k]}: the reel is ${say[k][d > 0 ? 1 : 0]} than the reference (allowed ±${tol})`);
    }
  }
  // the spec against the pack (motion reels)
  if (st && kind === "motion") {
    if (st.captionStyle && spec.captionStyle && spec.captionStyle !== st.captionStyle) errors.push(`captionStyle "${spec.captionStyle}" but the style uses "${st.captionStyle}"`);
    const allowed = new Set([...(st.transitions ?? []), "none", "cut"]);
    for (const t of spec.transitions ?? []) if (!allowed.has(t)) errors.push(`transition "${t}" is not in the style (${[...allowed].join(", ")})`);
    for (const [k, sc] of (spec.scenes ?? []).entries()) if (sc.transition && !allowed.has(sc.transition)) errors.push(`scene ${k + 1}: transition "${sc.transition}" is not in the style`);
    if ((st.measured?.brightness ?? 0) > 0.42 && (m?.ours?.darkShare ?? 0) > 0.45) errors.push(`the reference is bright footage (brightness ${st.measured.brightness}) but our frames are mostly dark: use a light / daylight background, not the dark ink theme`);
    if (reelLang(id) !== "english" && st.fonts?.display && !st.fonts.display.indic) warnings.push(`style ${sid} has no matching Gujarati / Hindi font (fonts.display.indic): Indian words fall back to a system font`);
  }
  // Claude's item-by-item review of the board
  const rf = path.join(dir, "style-review.json"), rv = readJson(rf, null);
  if (!rv) errors.push(`style-review.json is missing: look at style-board.jpg (reference left, ours right) and judge every item: ${Object.keys(STYLE_REVIEW).join(", ")}`);
  else {
    if (fs.statSync(rf).mtimeMs < Math.max(...fs.readdirSync(ours).map((f) => fs.statSync(path.join(ours, f)).mtimeMs))) errors.push("style-review.json is older than the stills: review the new board again");
    for (const k of Object.keys(STYLE_REVIEW)) {
      const it = rv[k];
      if (!it || typeof it.match !== "boolean") errors.push(`style-review.json: "${k}" { "match": true|false, "note": "..." } is missing (${STYLE_REVIEW[k]})`);
      else if (!it.match) errors.push(`style review: ${k} does not match yet: ${it.note ?? ""}`);
    }
  }
  const out = { ok: errors.length === 0, style: sid, reference, errors, warnings, measured: m ? { reference: m.reference, ours: m.ours, paletteReference: m.paletteReference, paletteOurs: m.paletteOurs } : null, board: `factory/reels/${id}/style-board.jpg`, checkedAt: now() };
  writeJson(path.join(dir, "style-check.json"), out);
  if (!quiet) log(id, `style check: ${out.ok ? "passed" : `${errors.length} problem(s): ${errors[0]}`}`);
  return out;
}

/** Check a clip edit: every shot cut from a real clip moment, known effects, brand rules, a sensible length. */
/** The words a clip edit puts on screen (titles, words behind the person, bars, freeze tags, layout titles, panel
 *  text), upper-cased, small words dropped. Used so two reels never say the same thing (owner, 2026-12-09: "most of
 *  the words are same as first one, it is not acceptable"). */
const SCREEN_STOP = new Set(["THE", "AND", "FOR", "OUR", "THAT", "THAT'S", "THATS", "THIS", "WITH", "YOUR", "YOU", "ARE", "IS", "IT'S", "ITS", "OF", "ON", "IN", "AT", "TO", "A", "AN", "&", "BY", "ONLY", "TODAY'S", "MEET", "TOP", "GRILLS", "TOPGRILLS"]); // the brand may repeat
function screenWords(e) {
  const out = [], add = (t) => String(t ?? "").toUpperCase().replace(/[^A-Z0-9' ]/g, " ").split(/\s+/).forEach((w) => { if (w.length >= 2 && !SCREEN_STOP.has(w)) out.push(w); });
  for (const t of [].concat(e?.house?.titles ?? [])) { add(t.hero); add(t.script); }
  for (const x of [].concat(e?.shots ?? [])) {
    add(x.text);
    for (const b of [].concat(x.behind ?? [])) { add(b.text); (b.lines ?? []).forEach((l) => add(l.t)); }
    for (const f of [].concat(x.fx ?? [])) { add(f.tag); (f.items ?? []).forEach((i) => add(i.t)); }
    if (x.layout) { add(x.layout.title); (x.layout.items ?? []).forEach((i) => add(i.text)); }
  }
  for (const m of [].concat(e?.motion ?? [])) motionTexts(m).forEach(add); // motion cards (scripts/motion_cards.mjs)
  return [...new Set(out)];
}
/** Other reels from the last `days` days whose on-screen words overlap this edit's: [{ id, shared }] */
function repeatedWords(id, e, days = 21) {
  const mine = screenWords(e);
  if (mine.length < 4) return [];
  const since = Date.now() - days * 864e5, hits = [];
  for (const other of fs.readdirSync(F("reels"))) {
    if (other === id) continue;
    const f = path.join(reelDir(other), "edit.json");
    if (!fs.existsSync(f) || fs.statSync(f).mtimeMs < since) continue;
    const theirs = new Set(screenWords(readJson(f, {})));
    if (theirs.size < 4) continue;
    const shared = mine.filter((w) => theirs.has(w));
    // the same rule both ways: reel A repeating reel B is judged like B repeating A (the shorter list decides)
    if (shared.length >= 3 && shared.length / Math.min(mine.length, theirs.size) > 0.25) hits.push({ id: other, shared });
  }
  return hits;
}
/** The animated end card a clip reel gets (factory/house/endcards.json; clip_render.mjs picks the next in the rotation
 * and pins it in house.endStyle), or null for the drawn card. Its length replaces outroSeconds. */
function animEndCard(e) {
  const house = e.captions === "house" || !!e.house, ho = typeof e.house === "object" && e.house ? e.house : {};
  const m = readJson(F("house", "endcards.json"), null);
  if (!house || ho.endCard === false || e.outro === false || e.brand || !m?.cards?.length || ho.endStyle === "classic" || settings().endCards?.rotate === false) return null;
  const c = m.cards.find((x) => x.id === ho.endStyle);
  return { id: c?.id ?? "next in the rotation", seconds: +(c?.seconds ?? m.seconds ?? 6.5) };
}

function validateClips(id) {
  const dir = reelDir(id), errors = [], warnings = [], B = brand();
  const e = clipEdit(id);
  if (!e) return { errors: ["edit.json is missing or not valid JSON"], warnings, shots: 0, seconds: 0 };
  const a = readJson(path.join(dir, "analysis.json"), { clips: [] });
  const qc = readJson(path.join(dir, "meta.json"), {}).flow ? readJson(qcFile(id), null) : null;
  const shots = (Array.isArray(e.shots) ? e.shots : []).map(CLIP.expandLayout);
  if (shots.length < 3) errors.push("the edit needs at least 3 shots");
  // BTS layouts (panels / grid / collage / card) and per-shot effects (scripts/bts_fx.py)
  shots.forEach((x, i) => {
    const n = `shot ${i + 1}`;
    if (x.layout) {
      if (!CLIP.LAYOUTS.includes(x.layout.kind)) errors.push(`${n}: layout kind must be ${CLIP.LAYOUTS.join(", ")}`);
      (x.layout.items ?? []).forEach((it, k) => {
        const c = a.clips.find((q) => q.file === it.clip);
        if (!c) errors.push(`${n}: layout item ${k + 1} clip "${it.clip}" is not one of the uploaded clips`);
        else if ((+it.in || 0) + (+x.dur || 2) * (+(it.speed ?? 1) || 1) - (+it.at || 0) * (+(it.speed ?? 1) || 1) > c.duration + 0.05) errors.push(`${n}: layout item ${k + 1} runs past the end of ${it.clip}`);
        if (it.grade && !(it.grade in CLIP.GRADES)) errors.push(`${n}: layout item ${k + 1} unknown grade "${it.grade}"`);
      });
      if (x.layout.kind === "grid" && (x.layout.items ?? []).length > 6) errors.push(`${n}: a grid holds 2–6 clips`);
    }
    for (const f of [].concat(x.fx ?? [])) if (!CLIP.SHOT_FX.includes(f?.type)) errors.push(`${n}: unknown effect "${f?.type}" (use: ${CLIP.SHOT_FX.join(", ")})`);
    for (const f of [].concat(x.fx ?? [])) for (const w of [].concat(f?.items ?? [])) if (f?.type === "words" && w?.anim && !CLIP.WORD_ANIMS.includes(w.anim)) errors.push(`${n}: words "${w.t}": unknown anim "${w.anim}" (use: ${CLIP.WORD_ANIMS.join(", ")})`);
  });
  if (e.mode && !["music", "voice", "voice+music", "text"].includes(e.mode)) errors.push('mode must be "music", "voice", "voice+music" or "text"');
  if (e.captions && !CLIP.CAPTION_STYLES.includes(e.captions)) errors.push(`unknown captions "${e.captions}" (use: ${CLIP.CAPTION_STYLES.join(", ")})`);
  if (e.music && !fs.existsSync(path.join(ROOT, e.music))) errors.push(`music file ${e.music} does not exist (use a file from factory/music/library.json)`);
  // owner, 10 Dec 2026: "there is only warm and smooth musics": the mood family changes from reel to reel. The
  // owner's own choice (request.music) is never refused.
  if (e.music && !readJson(path.join(dir, "meta.json"), {}).request?.music) {
    const lib = readJson(F("music", "library.json"), { tracks: [] }).tracks;
    const fam = musicFamily(lib.find((t) => path.basename(t.file) === path.basename(e.music)));
    const prev = recentMusicFamilies(id, lib, 2);
    const clash = prev.find((p) => p.family === fam);
    if (fam && clash) errors.push(`music "${path.basename(e.music)}" is ${fam} (${MUSIC_FAMILIES[fam]}), the same family as reel ${clash.reel} (${clash.music}): the last reels were ${prev.map((p) => p.family).join(", ")}; pick another family so the reels stop sounding alike`);
  }
  if (e.grade && !(e.grade in CLIP.GRADES)) errors.push(`unknown grade "${e.grade}"`);
  let secs = 0;
  shots.forEach((x, i) => {
    const n = `shot ${i + 1}`, c = a.clips.find((k) => k.file === x.clip);
    if (!c) { errors.push(`${n}: clip "${x.clip}" is not one of the uploaded clips (${a.clips.map((k) => k.file).join(", ")})`); return; }
    const inT = +x.in, outT = +x.out;
    if (!(inT >= 0) || !(outT > inT)) errors.push(`${n}: "in" and "out" must be seconds with out > in`);
    if (qc && !isDrawn(x.clip)) {
      const qcl = qc.clips.find((k) => sameClip(k.file, x.clip));
      if (!qcl) errors.push(`${n}: ${x.clip} was not checked (qc.json)`);
      else if (qcl.verdict === "reject") errors.push(`${n}: ${x.clip} failed the clip check (${(qcl.problems ?? []).join("; ")})`);
      else if (!(qcl.use ?? []).some(([u0, u1]) => inT >= u0 - 0.15 && outT <= u1 + 0.15)) errors.push(`${n}: ${inT}–${outT} s is outside the clean windows of ${x.clip} (${JSON.stringify(qcl.use)}): ${(qcl.problems ?? []).join("; ")}`);
    }
    else if (outT > c.duration + 0.05) errors.push(`${n}: out ${outT}s is past the end of ${x.clip} (${c.duration}s)`);
    else if (outT - inT < 0.3) errors.push(`${n}: shorter than 0.3 s of the clip`);
    const sp = x.speed ?? 1;
    if (!(sp >= 0.4 && sp <= 3)) errors.push(`${n}: speed must be 0.4–3`);
    if (x.move && !CLIP.MOVES.includes(x.move)) errors.push(`${n}: unknown move "${x.move}" (use: ${CLIP.MOVES.join(", ")})`);
    if (x.grade && !(x.grade in CLIP.GRADES)) errors.push(`${n}: unknown grade "${x.grade}" (use: ${Object.keys(CLIP.GRADES).join(", ")})`);
    if (x.transition && !(x.transition in CLIP.TRANSITIONS)) errors.push(`${n}: unknown transition "${x.transition}" (use: ${Object.keys(CLIP.TRANSITIONS).join(", ")})`);
    if (x.ramp && !CLIP.RAMPS.includes(x.ramp)) errors.push(`${n}: ramp must be ${CLIP.RAMPS.join(" or ")}`);
    if (x.fit && !CLIP.FITS.includes(x.fit)) errors.push(`${n}: fit must be ${CLIP.FITS.join(" or ")}`);
    for (const r of [].concat(x.sfx ?? [])) if (!CLIP.SFX_ROLES.includes(r)) errors.push(`${n}: unknown sound "${r}" (use: ${CLIP.SFX_ROLES.join(", ")})`);
    for (const t of [].concat(x.text ?? [])) { const o = typeof t === "string" ? { text: t } : t; if (o?.style && !CLIP.TEXT_STYLES.includes(o.style)) errors.push(`${n}: text style must be ${CLIP.TEXT_STYLES.join(", ")}`); if (o?.text && o.text.length > 42) warnings.push(`${n}: on-screen text "${o.text}" is long; keep it under ~30 characters`); }
    if (x.stabilize === undefined && (c.shaky ?? 0) > 0.3) warnings.push(`${n}: ${x.clip} is shaky (${Math.round(c.shaky * 100)}% of it): add "stabilize": true or pick a steadier moment`);
    secs += (outT - inT) / sp - (i ? (CLIP.TRANSITIONS[x.transition ?? "cut"]?.[1] ?? 0) : 0);
  });
  const shotSecs = secs; // the footage before the logo card: the voice has to end inside it
  const ANIM = animEndCard(e); // an animated end card: the last voice line is said over its reveal
  secs += e.outro === false ? 0 : ANIM ? ANIM.seconds : +(e.outroSeconds ?? 3.2);
  const [lo, hi] = Array.isArray(e.length) && e.length.length === 2 ? e.length : [8, 75];
  if (secs < Math.min(lo, 8)) errors.push(`the edit is only ${secs.toFixed(1)} s long`);
  if (secs > 90) errors.push(`the edit is ${secs.toFixed(0)} s long: reels this long lose viewers, keep it under 60 s`);
  // the owner wants reels of 30 s or more (2026-12-09): a 30 s+ request may not come out short
  // a voice reel is as long as its voice: padding a short recording to the asked length only adds a silent end
  // (Windows Not Balcony, 12 Dec 2026: voice ends 0:39, reel 0:43, close 3/5)
  else if (lo >= 30 && secs < lo && !(/voice/.test(e.mode ?? "") && (voiceEndInReel(id, e) ?? 1e9) + SILENT_TAIL_S < lo)) errors.push(`the edit is only ${secs.toFixed(1)} s with the outro; the request is ${lo}–${hi} s: add shots`);
  else if (secs > hi + 3 || secs < lo - 3) warnings.push(`the edit is about ${secs.toFixed(0)} s; the request was ${lo}–${hi} s`);
  const firstShot = shots[0] ? (+shots[0].out - +shots[0].in) / (shots[0].speed ?? 1) : 0;
  if (firstShot > 2.5) warnings.push(`the first shot lasts ${firstShot.toFixed(1)} s: open faster (under ~1.5 s) with the strongest moment`);
  // the house edit (factory/IG-EFFECTS.md): cards, callouts, face bubbles
  const HOUSE_E = e.captions === "house" || !!e.house;
  if (e.house?.theme && !["mint", "cyan"].includes(e.house.theme)) errors.push('house.theme must be "mint" or "cyan"');
  if (e.house?.entry && !["wipe", "letters", "pop", "slide"].includes(e.house.entry)) errors.push('house.entry must be wipe, letters, pop or slide');
  (e.cards ?? []).forEach((c, k) => {
    // owner, 12 Dec 2026: "you can skip this effect for upcoming all next reels" (the ticked "NOT JUST BALCONIES" card)
    if ((c.kind ?? "checklist") === "checklist") errors.push(`card ${k + 1}: the checklist card is retired (owner, 12 Dec 2026): show the list another way (callouts, words behind the person, a house title, or an equation / status card)`);
    // owner, 12 Dec 2026: the "4 ANSWERS" stepper sat on the main character's face: "factory should not use this kind of cards"
    else if (c.kind === "stepper") errors.push(`card ${k + 1}: the stepper card is retired (owner, 12 Dec 2026: it covered the main character's face): show the steps another way (callouts, a house title on each step, words behind the person)`);
    else if (!["equation", "status"].includes(c.kind)) errors.push(`card ${k + 1}: kind must be equation or status`);
    if (!Array.isArray(c.items) || !c.items.length) errors.push(`card ${k + 1}: needs items`);
    if (c.kind === "stepper" && (c.items?.length ?? 0) > 5) errors.push(`card ${k + 1}: a stepper holds 3–5 steps`);
    if (c.at === undefined && c.say === undefined) errors.push(`card ${k + 1}: needs "at" (seconds) or "say" (the spoken word it appears on)`);
  });
  // motion cards (Creator Motion 70 designs, CLIPS.md "Motion cards"): known designs, no retired looks, no invented proof
  const MV = validateMotion(e.motion);
  errors.push(...MV.errors); warnings.push(...MV.warnings);
  for (const r of repeatedWords(id, e)) errors.push(`on-screen words repeat reel ${r.id}: ${r.shared.join(", ")} (${r.shared.length} of ${screenWords(e).length}). Every reel needs its own words: write fresh ones for this footage`);
  // the "glitch" cut is a pixel mosaic: more than two read as a broken video (final check, reel H, 2026-12-09)
  { const g = (e.shots ?? []).filter((x) => x.transition === "glitch").length; if (g > 2) errors.push(`${g} "glitch" transitions: the pixel mosaic reads as a broken video, use at most 2 (whip, slice, flash or an RGB hit instead)`); }
  (e.shots ?? []).forEach((x, k) => { for (const b of [].concat(x.behind ?? [])) if (b.leave === "fall" && !b.front) errors.push(`shot ${k + 1}: "leave": "fall" drops the words down through the person (letters cut on the way out): leave it out (they smear out sideways) or put them in front`); });
  [].concat(e.house?.titles ?? []).forEach((t, k) => {
    if ((typeof t.at !== "number" && !t.shot) || !t.hero) errors.push(`house title ${k + 1}: needs "at" (reel seconds) or "shot" (1-based shot it holds), and "hero" (the big word)`);
    if (t.shot && !(Number.isInteger(t.shot) && t.shot >= 1 && t.shot <= (e.shots?.length ?? 0))) errors.push(`house title ${k + 1}: "shot" ${t.shot} is not a shot of this edit`);
    if (t.entry && !["wipe", "letters", "pop", "slide"].includes(t.entry)) errors.push(`house title ${k + 1}: entry must be wipe, letters, pop or slide`);
    if (String(t.hero ?? "").length > 14) warnings.push(`house title ${k + 1}: hero "${t.hero}" is long; the big word fits ~12 letters`);
  });
  (e.bubbles ?? []).forEach((b, k) => {
    if (!a.clips.some((c) => c.file === b.clip)) errors.push(`bubble ${k + 1}: clip "${b.clip}" is not one of the uploaded clips`);
    if (!(Array.isArray(b.shots) && b.shots.length) && (b.from === undefined || b.to === undefined)) errors.push(`bubble ${k + 1}: needs "shots" (shot numbers it sits over) or from/to`);
  });
  if (HOUSE_E && (e.cards ?? []).length && !e.house?.theme) warnings.push('house edit: set house.theme ("mint" like the newest reels, or "cyan")');
  // 10 Dec 2026, owner: "clips are not having much effects … very simple". A plain cut is refused: every reel layers
  // effects (CLIPS.md), counted once each, across enough kinds.
  {
    const kinds = new Set(); let n = 0;
    const count = (k, c = 1) => { if (c > 0) { n += c; kinds.add(k); } };
    (e.shots ?? []).forEach((x) => {
      for (const f of [].concat(x.fx ?? [])) count(`fx:${f?.type}`);
      count("callout", [].concat(x.callouts ?? []).length); count("behind", [].concat(x.behind ?? []).length);
      if (x.layout) count(`layout:${x.layout.kind}`); if (x.big) count("big");
    });
    count("card", (e.cards ?? []).length); count("title", [].concat(e.house?.titles ?? []).length); count("bubble", (e.bubbles ?? []).length);
    MV.kinds.forEach((k) => count(`motion:${k}`)); // each motion card is a moment; its family (charts, paper, kinetic text …) a kind
    const needN = lo >= 30 ? 8 : 4, needK = lo >= 30 ? 4 : 3;
    if (n < needN || kinds.size < needK) errors.push(`only ${n} effect moment(s) of ${kinds.size} kind(s) (${[...kinds].join(", ") || "none"}): a ${lo >= 30 ? "30 s+" : "short"} reel needs ${needN}+ of ${needK}+ kinds (fx, cards, callouts, house titles, words behind, layouts, motion cards, big moments: brief "Effects")`);
    // the house layer and the fx are drawn with PIL, which cannot join Indian letters (no text shaping here)
    const IND = /[ऀ-෿]/, bad = [];
    (e.cards ?? []).forEach((c) => [c.title, ...(c.items ?? []).flatMap((i) => [i.text, i.pill])].forEach((t) => IND.test(t ?? "") && bad.push(t)));
    (e.shots ?? []).forEach((x) => { [].concat(x.callouts ?? []).forEach((c) => IND.test(c?.label ?? "") && bad.push(c.label)); for (const f of [].concat(x.fx ?? [])) [f?.tag, f?.name, ...(f?.items ?? []).map((i) => i.t)].forEach((t) => IND.test(t ?? "") && bad.push(t)); });
    [].concat(e.house?.titles ?? []).forEach((t) => [t.lead, t.hero, t.tail].forEach((w) => IND.test(w ?? "") && bad.push(w)));
    if (bad.length) errors.push(`cards, callouts, house titles and fx words are drawn without Indian-letter shaping: write them in English or digits (${bad.slice(0, 4).join(", ")})`);
  }
  if (!HOUSE_E && !e.hook?.text && !shots[0]?.text) warnings.push("no hook text on the first shot: a short line in the first second stops the scroll");
  const trs = shots.slice(1).map((x) => x.transition ?? "cut");
  if (trs.length >= 5 && new Set(trs).size < 3) warnings.push("fewer than 3 different transitions: mix hard cuts with a few chosen transitions");
  if (shots.length >= 5 && new Set(shots.map((x) => x.move ?? "none")).size < 3) warnings.push("fewer than 3 different camera moves: vary push / punch / drift / beat / shake");
  if (!shots.some((x) => x.big)) warnings.push('no big moment: mark the strongest shot with "big": true (swell + sub-bass + impact)');
  if (/voice/.test(e.mode ?? "")) {
    if (!fs.existsSync(path.join(dir, "script.md")) || !scriptParts(id).voice) errors.push('a voice edit needs script.md with a "## Voice" section');
    else {
      // a real recording (voice.mp3 already there): its true length, not a guess from the word count
      const vfile = path.join(dir, "voice.mp3");
      const real = fs.existsSync(vfile) ? +spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", vfile], { encoding: "utf8" }).stdout.trim() : 0;
      const sp = scriptParts(id), words = sp.words.length, vsec = real > 0 ? real : words / 2.2;
      // it starts 0.35 s in (voiceStart) and must end before the logo card, or those words lose their captions
      const vEnd = vsec + +(e.voiceStart ?? 0.35);
      // the close (scorecard / Creedom): the voice runs until ≤ 2.5 s before the end. Captions stop at the end card,
      // so the last shot ends on the last word and the end card stays short
      const lastWord = voiceEndInReel(id, e) ?? vEnd;
      if (secs - lastWord > SILENT_TAIL_S) errors.push(ANIM
        ? `the last word is said at ${lastWord.toFixed(1)} s but the reel runs to ${secs.toFixed(1)} s: the animated end card (${ANIM.id}, ${ANIM.seconds} s) would sit silent for ${(secs - lastWord).toFixed(1)} s. End the footage about ${(ANIM.seconds - SILENT_TAIL_S + 0.1).toFixed(1)} s before the last word (at ~${(lastWord - ANIM.seconds + SILENT_TAIL_S - 0.1).toFixed(1)} s) so the last line (the ask) is said over the card's reveal`
        : `the last word is said at ${lastWord.toFixed(1)} s but the reel runs to ${secs.toFixed(1)} s: the last ${(secs - lastWord).toFixed(1)} s (end card) are silent and lose the last viewers (close 3/5). End the last shot ≤ 0.3 s after the last word${e.outro === false ? "" : ` and set "outroSeconds" to ${Math.max(1.6, Math.min(2.2, SILENT_TAIL_S - Math.max(0, shotSecs - lastWord))).toFixed(1)}`}; the voice decides the length, never pad it`);
      // a save / send ask: sends are Instagram's strongest signal for new viewers. The owner's recording is never
      // changed, so for it the ask goes on screen in the last two shots
      if (!sp.lines.slice(-3).some((l) => SHARE_ASK.test(l))) {
        const lastTexts = shots.slice(-2).flatMap((x) => [].concat(x.text ?? []).map((t) => (typeof t === "string" ? t : t?.text ?? "")));
        if (!lastTexts.some((t) => SHARE_ASK.test(t))) errors.push(ownerVoice(id)
          ? 'no save / send ask: the recording has none and cannot change, so put one on screen in one of the last two shots ("text", e.g. "નવું ઘર લેનાર મિત્રને મોકલો" / "Save karo, kaam aayega"): sends reach new people'
          : 'no line asks viewers to save or send the reel: add one before the last line of the voice (e.g. "Yeh video us dost ko bhejo jo naya ghar le raha hai"), or on screen in the last two shots');
      }
      // an animated card carries the last line (its captions stop, the ask label stays on the card), never more than that
      const over = ANIM ? ANIM.seconds - 1 : 0;
      if (vEnd > shotSecs + over) errors.push(`the voice ends at ~${vEnd.toFixed(1)} s but the footage ends at ${shotSecs.toFixed(1)} s (then the logo card${ANIM ? `, which may carry only the last ${over.toFixed(1)} s` : ""}): ${real > 0 ? "lengthen the last shots" : "cut words or add shots"}`);
      const tags = [...sp.voice.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].toLowerCase()).filter((t) => !/pause|breath/.test(t));
      if ((settings().voice?.model ?? "eleven_v3") === "eleven_v3" && words > 25 && (tags.length < 3 || new Set(tags).size < 2)) errors.push(`only ${tags.length} emotion tag(s) in the voice: use the brief's voice rules (an emotion arc with audio tags)`);
    }
  }
  if (!fs.existsSync(path.join(dir, "script.md"))) warnings.push("no script.md: the post caption, hashtags and YouTube title will be generic");
  // brand rules on every word that appears or is spoken
  // (house / fx text too: callouts, cards, words, freeze tags, words behind the person)
  const drawn = [
    ...shots.flatMap((x) => [
      ...(x.callouts ?? []).map((c) => c?.label),
      ...(x.fx ?? []).flatMap((f) => [f?.tag, f?.name, ...(f?.items ?? []).map((it) => it?.t)]),
      ...(x.behind ?? []).flatMap((b) => [b?.text, b?.sub, ...(b?.lines ?? []).map((l) => l?.t)]),
    ]),
    ...(e.cards ?? []).flatMap((c) => [c?.title, ...(c?.items ?? []).flatMap((it) => [it?.text, it?.pill])]),
    ...(e.house?.titles ?? []).flatMap((t) => [t?.lead, t?.hero]),
    ...MV.texts,
  ];
  const said = [e.hook?.text, ...shots.flatMap((x) => [].concat(x.text ?? []).map((t) => (typeof t === "string" ? t : t?.text))), ...drawn, fs.existsSync(path.join(dir, "script.md")) && !ownerVoice(id) ? scriptParts(id).voice : ""].filter(Boolean).join(" \n ");
  const bannedRe = bannedRegex(B.banned);
  const bad = bannedRe ? said.match(bannedRe) : null;
  if (bad?.length) errors.push(`banned words: ${[...new Set(bad.map((x) => x.toLowerCase()))].join(", ")}`);
  // the owner's recording may say a wrong claim (a banned word, a 10-year warranty): hiding it in the captions is not
  // enough, the voice says it (owner, 12 Dec 2026). Such a reel is re-voiced from the corrected script.
  if (fs.existsSync(path.join(dir, "script.md")) && scriptParts(id).voice) {
    const wrong = scriptClaims(scriptParts(id).voice);
    if (wrong.length) errors.push(ownerVoice(id) ? `the owner's recording ${wrong.join("; ")}: the voice may not say it. Run: node factory/run.mjs revoice ${id}` : `the voice ${wrong.join("; ")}: fix ## Voice`);
  }
  if (e.checked !== true) warnings.push('set "checked": true in edit.json once you have looked at every shot\'s frames for brand rules (no red-kurta presenter, no private address, nothing embarrassing)');
  return { errors, warnings, shots: shots.length, seconds: +secs.toFixed(1) };
}

/** The brief for a clip edit: what the owner asked, what is in each clip, and how to cut it like a real editor. */
function clipBrief(id) {
  const dir = reelDir(id), meta = readJson(path.join(dir, "meta.json"), {}), q = meta.request ?? {}, B = brand();
  const a = readJson(path.join(dir, "analysis.json"), { clips: [] });
  const mu = musicUse();
  const tracks = readJson(F("music", "library.json"), { tracks: [] }).tracks.filter((t) => t.enabled !== false && fs.existsSync(path.join(ROOT, t.file)))
    .sort((x, y) => (mu[path.basename(x.file)] ?? 0) - (mu[path.basename(y.file)] ?? 0));
  const mode = q.mode ?? "music";
  const [lo, hi] = q.length ?? [45, 60];
  return `# Clip edit brief: ${meta.title ?? id}  (reel ${id})

The owner uploaded ${a.clips.length} clips and wants a **trending Instagram reel** cut from them.
- Request: ${q.note ? `"${q.note}"` : "(no note)"}
- Mode: **${mode}** (${mode === "music" ? "music-led, cut on the beat, short text on screen, no voice" : mode === "text" ? "music + on-screen text that tells the story" : "a voice-over carries the story, music under it"})
- Length: **${lo}–${hi} s** (plus a ~3 s outro with logo and contact, added automatically)
${q.music ? `- Music chosen by the owner: \`${q.music}\`` : "- Music: choose the track that fits the footage and the mood (list below)"}
${q.captions ? `- Captions: ${q.captions}` : ""}

## The clips (look at EVERY sheet before choosing: \`${path.relative(ROOT, dir).replace(/\\/g, "/")}/sheets/clip_NN.jpg\`, a frame every 0.5 s with its time)
${a.clips.map((c) => `- \`${c.file}\`: ${c.duration} s, ${c.orientation}${c.audio ? ", has sound" : ""}${c.shaky > 0.3 ? `, **shaky** (${Math.round(c.shaky * 100)}%: use "stabilize": true or steadier parts)` : ""} · strongest moments around ${c.bestMoments?.join(" s, ")} s · sheet \`${c.sheet}\``).join("\n")}
\`analysis.json\` has per-0.5 s motion, sharpness, brightness and loudness for each clip.

## The main character
${settings().mainCharacter ? `Look at \`${settings().mainCharacter.image}\` first: **${settings().mainCharacter.looks}**. ${settings().mainCharacter.rule}
Raw clips he is in: ${(settings().mainCharacter.clips ?? []).join(", ")} (check the sheets: other people share some of them).` : "(none set: settings.mainCharacter)"}

## Fresh words every reel
Never reuse the on-screen words of another reel (owner, 2026-12-09). Words used in the last 3 weeks: ${(() => { const u = new Set(); for (const o of fs.readdirSync(F("reels"))) { const f = path.join(reelDir(o), "edit.json"); if (o !== id && fs.existsSync(f) && fs.statSync(f).mtimeMs > Date.now() - 21 * 864e5) screenWords(readJson(f, {})).forEach((w) => u.add(w)); } return [...u].sort().join(", ") || "(none)"; })()}.
Pick new words that fit what each shot shows; validate fails when over a quarter of this reel's words were used before (the brand name may repeat).

## Brand rules (they apply to footage too)
${(B.facts.rules ?? []).map((x) => `- ${x}`).join("\n")}
- **Never use a moment that shows the red-kurta presenter**, a private address, or anything embarrassing
  (someone eating, a mess, a phone screen with private info). Check the sheets frame by frame; if a clip is mostly him,
  skip it. Then put \`"checked": true\` in edit.json.
- Never use these words: ${B.banned.join(", ") || "(none)"}.
${audienceBlock(B)}

## How a real editor cuts a trending reel
- **Second 0–1.5: the hook.** The single strongest, most surprising moment first (action, a close-up, motion), with a
  short hook text (2–4 words) or a big number. No slow establishing shot first.
- **Cut on the beat.** Most shots 0.6–1.6 s (\`"beatSync": true\` snaps cuts to the music; \`"cutEvery": "half" | "1" | "2"\` beats).
  Let 1–2 key shots breathe longer (2–3 s), often with a speed ramp.
- **Every shot earns its place:** choose the 1–2 s inside a clip where something happens (a hand, a tool, a reveal, a
  smile, the finished result). Never the start of a clip just because it is the start.
- **Story:** hook → the work / the problem → the craft (details, hands, tools, close-ups) → the result / reveal → outro.
- **Movement on every shot:** \`move\` = push (slow zoom in) · pull · punch (fast zoom in, great on a hit) · drift-left /
  drift-right · beat (pulses with the music) · shake (impact). Vary them; static footage needs a push or drift.
- **Speed:** \`speed\` 0.5–0.7 for detail / beauty shots (60 fps clips slow down smoothly), 1.5–2 for boring walking parts;
  \`"ramp": "slow-end"\` (normal then slow motion) on the big moment.
- **Transitions by meaning:** mostly hard \`cut\`s on the beat; then a few chosen: \`whip\` / \`whip-right\` (energy, change
  of place) · \`flash\` (reveal, beat drop) · \`zoom\` (into a detail) · \`glitch\` (fast, techy) · \`fade\` / \`dip\` (time
  passes, calm) · \`slide\` · \`iris\` · \`blur\`. At least 3 different.
- **Colour:** a grade per shot that fits its mood: natural, warm, golden, sunset, fresh, vivid, cool, cinematic,
  dramatic, muted, mono / noir (only as an accent). Keep neighbouring shots coherent; the reel should feel like one film.
- **Big moments (1–2):** \`"big": true\` on the strongest shot (reverse swell + sub-bass + impact). Extra sounds per shot
  with \`sfx\`: ${CLIP.SFX_ROLES.join(", ")} (e.g. "tool" when someone drills, "metal" on cables, "shutter" on a camera).
- **The clips' own sound:** \`keepAudio\` 0–1 (0.2 = a bit of real atmosphere under the music; 0 when it is noise or speech
  you don't want). Per shot to override.
- **Text on screen:** \`text\` per shot: a string (big title) or \`{ "text": "...", "style": "title" | "label" | "number",
  "at": 0.1, "until": 1.5 }\`. Short (2–5 words), in the reel's language or English.
- Horizontal clips: \`"fit": "crop"\` with \`"focus": 0–1\` (where to crop) or \`"fit": "blur"\` (blurred background).

## Effects: required (owner, 10 Dec 2026: "clips are not having much effects … made them very simple")
A cut with only push / drift, grades and a few titles looks plain next to the reels the team sends. Every reel layers
effects on top of the cut (factory/CLIPS.md has every field). validate refuses an edit with fewer than
**${lo >= 30 ? 8 : 4} effect moments of at least ${lo >= 30 ? 4 : 3} kinds** (each \`fx\` entry, card, callout, house title, \`behind\` word group,
\`layout\` shot, motion card and \`big\` moment counts once).
- **The house layer** \`"house": { "theme": "mint" }\`${q.house ? " (this request asks for it)" : ""}: the TOPGRILLS logo, light-leak cuts
  (\`"transition": "leak"\`, 2–4 a reel), the cream end card with phone and address, plus:
  - \`cards\`: dark glass cards that build item by item on the spoken words (\`equation\`, \`status\`):
    glass vs grill. 0–2 a reel. NO \`checklist\` or \`stepper\` card: the owner retired both (12 Dec 2026), validate refuses them.
    Never on a face: no card, callout or text may cover any part of a person's face (approve-render and the final check refuse it).
  - \`callouts\` per shot: a line from a point in the frame to a label ("AISI 316", "2 INCH", "430 KGF") on the cable,
    the panel, the detail.
- **Per-shot \`fx\`** (\`[{ "type", "at", "until" }]\`, seconds inside the shot): \`rgb\` (split + shake on a hit) · \`burst\`
  (light reveal) · \`bw-pop\` (B&W, then a flash into colour: before → after) · \`freeze\` (freeze frame + tag) ·
  \`zoom-in\` / \`spin-in\` (energy) · \`iris-in\` / \`iris-out\` · \`defocus\` (opens from a blur) · \`neon\` (a glowing box around
  a detail) · \`rec\` (viewfinder) · \`words\` (big words placed in the frame) · \`bars\` (highlight bars) · \`grain\`.
- **Canva-style effects** (factory/CANVA-EFFECTS.md, use 2–3 a reel): cuts \`"transition"\`: \`flow\` (liquid melt) ·
  \`spin-blur\` · \`flip\` (3D card turn) · \`chop\` (tiles fly in) · \`brush\` (painted in); fx \`shake-zoom\` ·
  \`chroma-wave\` · \`old-tv\` (before / flashback); \`words\` items with \`"anim"\`: typewriter · stomp · rise · tumble ·
  block, and \`"card": "#333333"\` for a flat colour text intro on the hook. Never \`flip\` / \`chop\` on a face close-up.
- **Motion cards** (\`"motion"\`, CLIPS.md "Motion cards"): 77 animated cards from the Creator Motion 70 skill
  (.agents/skills/creator_motion_70; designs + props in its references/catalog.md, pictures in assets/catalog/):
  split-flap counters and bar charts for numbers (\`DC01\`, \`DC02\`, \`DC04\`), before / after (\`DC05\`), a torn note or a red
  stamp for a claim (\`PE02\`, \`PE05\`), a blueprint for a size (\`PE07\`), a kinetic word slam (\`KT01\`), a gold title
  (\`CN01\`), a comment CTA pill at the end (\`BC02\`) … \`{ "design", "at" | "say", "until" | "dur", "zone", "props" }\`,
  in the brand theme (\`top_grills\`) by default, with its own sound effect. 2–5 a reel, one at a time, never on a face.
  Words in any language (Gujarati too: the cards are drawn by a browser). Chat / comment / follower / seal cards only
  with real words and a \`"source"\`; no \`DC06\` checklist or \`ML05\` step tracker (retired looks).
- **Words behind the person** (\`behind\` on a shot, CLIPS.md): one or two key words standing behind a person, the
  trending look; only on shots with a clear person in front.
- **Reel look:** \`"letterbox": 0.06\` (cinema bars) on story reels, \`"grain": 8–14\`, \`"shade": 0.35\` under captions.
- Spread them: one effect every 4–6 s, the strongest on the hook, the reveal and the proof; never the same effect twice
  in a row. Text drawn by the house layer and \`fx\` (cards, callouts, titles, words, freeze tags) is **English or
  digits only**: that layer cannot join Gujarati or Hindi letters (captions, \`text\` and the hook can).

${/voice/.test(mode) ? `
## Voice-over (mode ${mode})
Write script.md \`## Voice\` (it must fit inside the video, ~2.2 words per second) and add \`"captions"\`
(${CLIP.CAPTION_STYLES.join(", ")}). Cut the footage to the voice: the shot changes when the voice moves on.
${voiceBriefBlock({})}
` : ""}
## Music (\`"music"\` in edit.json; bpm is used for beat cutting). Least used first: prefer a track that has NOT been
used in recent reels (the same song again makes the page feel repetitive), unless the owner chose one.
**Mood family rule** (owner, 10 Dec 2026: "only warm and smooth musics"): the last reels used
${recentMusicFamilies(id, tracks, 2).map((p) => `**${p.family}**`).join(" and ") || "nothing yet"}: pick a track of ANOTHER family (validate refuses the same one).
Fit it to the footage: street / rock / dance for busy BTS and work, desi for festive, tension for danger, acoustic for kids.
${tracks.map((t) => `- \`${t.file}\`: "${t.title}"${t.genre ? ` (${t.genre})` : ""} · family **${musicFamily(t)}** · ${t.sound?.bpm ? `${Math.round(t.sound.bpm)} bpm` : ""} · ${t.sound?.feel ?? ""} · ${(t.mood ?? []).join(", ")}${t.own ? " · the owner's own track" : ""} · ${mu[path.basename(t.file)] ? `used in ${mu[path.basename(t.file)]} recent reel(s)` : "not used recently"}`).join("\n")}

## What to write (in this folder)
1. **edit.json**, for example:
\`\`\`json
{
  "mode": "${mode}", "music": "${q.music ?? tracks[0]?.file ?? ""}", "beatSync": true, "cutEvery": "2", "keepAudio": 0.2,
  "captions": "${/voice/.test(mode) ? "pop" : "none"}", "length": [${lo}, ${hi}],
  "hook": { "text": "Shoot day", "until": 1.5 },
  "shots": [
    { "clip": "clips/01-xxxx.mov", "in": 0.5, "out": 2.0, "move": "punch", "grade": "cinematic" },
    { "clip": "clips/03-xxxx.mov", "in": 10.5, "out": 12.0, "move": "push", "grade": "warm", "transition": "whip", "sfx": ["tool"] },
    { "clip": "clips/05-xxxx.mov", "in": 1.0, "out": 3.2, "ramp": "slow-end", "grade": "golden", "transition": "flash", "big": true, "text": "Action!" }
  ],
  "checked": true
}
\`\`\`
2. **script.md** with \`## Caption\`, \`## Hashtags\` (5), \`## YouTube title\`, \`## YouTube tags\`, \`## Alt text\`, \`## Edit plan\`
   (one line per shot: why this moment, move, grade, transition)${/voice/.test(mode) ? " and `## Voice`" : ""}.
3. \`node factory/run.mjs validate ${id}\` until there are no errors (fix warnings too), then
   \`node factory/run.mjs continue ${id} --pause-after-stills\` (renders draft.mp4 in seconds + one still per shot).
4. Look at every still in \`stills/\` (and the presenter / brand rules once more), fix edit.json if needed and re-run
   \`continue ${id} --from stills --pause-after-stills\`; when it is right: \`node factory/run.mjs approve-render ${id}\`.
`;
}

/** A new clip edit from a folder of clips (CLI); the dashboard uploads into the same layout. */
/**
 * A Google Flow reel (owner, 5 Dec 2026): the factory writes one Flow prompt per voice line (flow-prompts.md), the
 * owner makes the clips on the Flow website with their own Flow credits and uploads them, then the clip-edit pipeline
 * cuts the reel. A topic with the owner's own recording (used exactly as recorded) is picked first, and that recording is the voice
 * (copied to voice.mp3), so ElevenLabs makes no voice (only the cheap word timing).
 */
function cmdFlowPlan() {
  const topics = readJson(F("topics", "topics.json"), { topics: [] }).topics;
  const used = new Set(fs.readdirSync(F("reels")).flatMap((d) => [readJson(path.join(reelDir(d), "recipe.json"), {}).topic, readJson(path.join(reelDir(d), "meta.json"), {}).request?.topic]).filter(Boolean));
  const hasRec = (t) => !!(t?.voiceover?.audio && t.voiceover.script && t.voiceover.useAudio !== false && fs.existsSync(path.join(ROOT, t.voiceover.audio)) && fs.existsSync(path.join(ROOT, t.voiceover.script)));
  // the owner's recordings one by one (owner, 5 Dec 2026), in season, following the topic mix: a buyer topic after
  // any story / child reel (variety.mjs nextGroupRule), otherwise the next recording in order
  // a recording whose wrong claims have no known correction (e.g. ચારસો કિલો, સો ટકા) cannot be voiced right: skipped
  const fixable = (t) => !scriptClaims(fixClaims(fs.readFileSync(path.join(ROOT, t.voiceover.script), "utf8"))).length;
  const cands = topics.filter((t) => hasRec(t) && fixable(t) && inSeason(t) && t.status !== "off" && t.status !== "used" && !used.has(t.id));
  const must = nextGroupRule(recentGroups(topics));
  const topic = opt("topic") ? topics.find((t) => t.id === opt("topic")) : (must && cands.find((t) => topicGroup(t) === must)) || cands[0];
  if (!topic) throw new Error(opt("topic") ? `no topic "${opt("topic")}"` : "no unused topic with a recording left: pass --topic <id>");
  let rec = hasRec(topic) ? topic.voiceover : null;
  let text = rec ? fs.readFileSync(path.join(ROOT, rec.script), "utf8").trim() : `${topic.title}. ${topic.angle ?? ""}`;
  // a recording that says a wrong claim (10-year warranty, aluminium track …) is not used as audio (owner, 12 Dec
  // 2026): its script is corrected (facts.json corrections) and voiced by the closest library voice instead
  const wrong = rec ? scriptClaims(text) : [];
  let revoice = null;
  if (wrong.length) {
    const fixed = fixClaims(text);
    if (scriptClaims(fixed).length) throw new Error(`the recording of ${topic.id} ${scriptClaims(fixed).join("; ")} and no correction is known: add one to facts.json "corrections" or pick another topic`);
    revoice = { wrong, voice: chooseVoice(`${today()}:${topic.id}`, topic.language ?? "gujarati") }; text = fixed;
  }
  let seconds = 25;
  if (rec) { const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(ROOT, rec.audio)], { encoding: "utf8" }); seconds = +r.stdout.trim() || 30; }
  const fbase = `${today()}-flow-${slug(topic.id)}`.slice(0, 60);
  let id = fbase;
  for (let k = 2; fs.existsSync(reelDir(id)); k++) id = `${fbase}-${k}`; // cut first, then number: the number always shows
  const dir = reelDir(id);
  fs.mkdirSync(path.join(dir, "clips"), { recursive: true });
  const title = `${topic.title.replace(/\s*\(Gujarati\)\s*$/, "")} (Flow)`;
  if (rec) {
    if (!revoice) fs.copyFileSync(path.join(ROOT, rec.audio), path.join(dir, "voice.mp3"));
    // the recording's words, word for word (the word timing is matched to it)
    const voice = text.split(/\n\s*\n/).map((x) => x.replace(/\s*\n\s*/g, " ").trim()).join("\n");
    fs.writeFileSync(path.join(dir, "script.md"), `# ${title}\n\n## Voice\n${voice}\n`);
  }
  // Claude writes the shots as a film (FLOW.md): concept, cast, place, one shot per beat. The old word-matched
  // prompts (flowShots) only stay as a reference for Claude, under "draft".
  const lines = voiceLines(text, seconds);
  const draft = flowShots(text, seconds, opt("shots") ? Number(opt("shots")) : null).map((x) => ({ n: x.n, theme: x.theme, line: x.line }));
  writeJson(path.join(dir, "flow.json"), { topic: topic.id, title, recording: rec?.audio ?? null, script: rec?.script ?? null, seconds: +seconds.toFixed(1), lines, concept: "", cast: [], place: "", shots: [], draft });
  writeJson(path.join(dir, "recipe.json"), { topic: topic.id, topicTitle: topic.title, language: topic.language ?? "hinglish", flow: true,
    ...(rec ? { voiceover: revoice ? { ...rec, recording: rec.audio, audio: undefined, useAudio: false, revoiced: today(), wrong: revoice.wrong } : { ...rec } } : {}),
    ...(revoice?.voice ? { voice: { id: revoice.voice.id, name: revoice.voice.name, ...(revoice.voice.model ? { model: revoice.voice.model } : {}) } } : {}) });
  const note = [`Google Flow reel: the clips in clips/ were made in Google Flow (or automatically by Gemini Omni Flash: clips/NN-omni.mp4) from flow-prompts.md (Omni clips carry their own AI sound: mute it; clip NN = shot NN; the voice line is next to each prompt in flow.json).`,
    rec && revoice ? `The owner's recording ${revoice.wrong.join("; ")}, so it is not used: script.md ## Voice is its script with those claims corrected, and the factory voices it with ${revoice.voice?.name ?? "a library voice"} (ElevenLabs). Keep ## Voice word for word (stars and line splits only). Comment keyword: ${rec.commentKeyword ?? "from the recording"}.` :
    rec ? `The voice is the owner's own recording (voice.mp3, ${seconds.toFixed(0)} s): keep script.md ## Voice word for word (stars and line splits only); the owner finalised it, so never cut, shorten or change the audio or the words, even ones the brand rules ban (those apply only to text added on screen). Comment keyword: ${rec.commentKeyword ?? "from the recording"}.` : "",
    "These clips must look like a real phone shoot (FLOW.md §7): use only each clip's qc.json \"use\" windows, 2–4 s per take, cut on an action (a step, a turn, a hand reaching), 100% speed (no slow motion or speed ramps on people), one grade over the whole reel plus light grain, no punch-in past 110% on a face, no cage / net instead of thin steel cables.",
    "Show each line's own clip while it is spoken. Brand rules and confirmed facts apply to every text on screen."].filter(Boolean).join(" ");
  setMeta(id, { id, kind: "clips", flow: true, topic: topic.id, title, createdAt: now(), stage: "flow-prompts", status: "needs-flow-prompts",
    request: { note, mode: rec ? "voice+music" : "music", length: rec ? [Math.max(8, Math.floor(seconds) - 1), Math.ceil(seconds) + 3] : [45, 60], captions: "pop", house: true, topic: topic.id, flow: true } }, `Flow reel: ${lines.length} voice lines; Claude writes the shots (FLOW.md)`);
  return { reel: id, status: "needs-flow-prompts", topic: topic.id, recording: rec?.audio ?? null, seconds: +seconds.toFixed(1), lines: lines.length, next: `${ai()} writes flow.json shots (factory/FLOW.md), then flow-check ${id}` };
}

/** Claude's Flow shots (FLOW.md) → checked, prompts built, flow-prompts.md written, reel waits for clips. */
function cmdFlowCheck(id) {
  const dir = reelDir(id ?? "");
  if (!id || !fs.existsSync(dir)) throw new Error(`no reel "${id}" in factory/reels`);
  const meta = readJson(path.join(dir, "meta.json"), {});
  if (!meta.flow) throw new Error(`reel "${id}" is not a Flow reel`);
  const fp = path.join(dir, "flow.json"), plan = readJson(fp, {});
  // the starred key words of the voice: every one must be pictured by a shot ("covers"), so no beat drifts off topic
  const voice = fs.existsSync(path.join(dir, "script.md")) ? scriptParts(id).voice ?? "" : "";
  plan.keyWords = [...String(voice).matchAll(/\*([^*\n]+)\*/g)].map((m) => m[1].trim()).filter(Boolean);
  const { errors, warnings } = checkPlan(plan, brand(reelLang(id)).banned);
  if (errors.length) return { reel: id, ok: false, errors, warnings };
  plan.shots = plan.shots.map((s, i) => ({ ...s, n: i + 1, prompt: buildPrompt(s, plan) }));
  writeJson(fp, plan);
  fs.writeFileSync(path.join(dir, "flow-prompts.md"), conceptMarkdown({ id, title: plan.title ?? meta.title ?? id, plan, recording: !!plan.recording }));
  if (meta.status === "needs-flow-prompts") setMeta(id, { status: "uploading", stage: "analyze" }, `${plan.shots.length} Flow prompts written (${plan.concept.slice(0, 80)})`);
  return { reel: id, ok: true, shots: plan.shots.length, warnings, prompts: `factory/reels/${id}/flow-prompts.md`, status: readJson(path.join(dir, "meta.json"), {}).status };
}

/**
 * Flow clips made automatically: each shot of flow.json goes to a video model and lands in clips/NN-<provider>.mp4.
 *  - gemini (default): Gemini Omni Flash with the owner's GEMINI_API_KEY (clips/NN-omni.mp4), paid per second, capped
 *    in dollars per reel (settings.flowAuto.maxDollarsPerReel, default 5).
 *  - elevenlabs (owner, 18 Dec 2026): HappyWan or another ElevenLabs video model with ELEVENLABS_API_KEY
 *    (factory/eleven-video.mjs, clips/NN-eleven.mp4), paid in credits; settings.flowAuto.eleven. It stops before the
 *    account falls under reserveCredits, so the next reels' voices stay paid for.
 * The provider: --provider, else settings.flowAuto.provider. Shots that already have a clip (uploaded from Flow by
 * hand, or an earlier run) are skipped. When 2+ clips are there the reel is "clips-uploaded".
 */
function flowAutoProvider(name, s = settings()) {
  const fa = s.flowAuto ?? {};
  const p = String(name ?? fa.provider ?? "gemini").toLowerCase();
  if (/^(eleven|elevenlabs|11)$/.test(p)) {
    const cfg = { ...ELEVEN.ELEVEN_VIDEO_DEFAULTS, ...(fa.eleven ?? {}) };
    return { id: "elevenlabs", label: "ElevenLabs", suffix: "eleven", keyNames: ["ELEVENLABS_API_KEY"], cfg,
      cost: (n) => ELEVEN.elevenCost(n, cfg.seconds, cfg), unit: "credits", cap: cfg.maxCreditsPerReel ?? null, capName: "settings.flowAuto.eleven.maxCreditsPerReel" };
  }
  if (p !== "gemini" && p !== "omni") throw new Error(`unknown clip provider "${p}" (gemini or elevenlabs)`);
  const cfg = { ...OMNI_DEFAULTS, ...fa };
  return { id: "gemini", label: "Gemini", suffix: "omni", keyNames: ["GEMINI_API_KEY", "GOOGLE_GEMINI_API_KEY"], cfg,
    cost: (n) => omniCost(n, cfg.seconds, cfg.resolution, cfg), unit: "dollars", cap: fa.maxDollarsPerReel ?? 5, capName: "settings.flowAuto.maxDollarsPerReel" };
}
async function cmdFlowAuto(id) {
  const dir = reelDir(id ?? "");
  if (!id || !fs.existsSync(dir)) throw new Error(`no reel "${id}" in factory/reels`);
  const meta = readJson(path.join(dir, "meta.json"), {});
  if (!meta.flow || meta.status !== "uploading") throw new Error(`reel "${id}" is not a Flow reel waiting for clips (status ${meta.status})`);
  const P = flowAutoProvider(opt("provider")), cfg = P.cfg, eleven = P.id === "elevenlabs";
  const key = P.keyNames.map(envKey).find(Boolean);
  if (!key) throw new Error(`no ${P.label} key: add ${P.keyNames[0]} in the dashboard (Settings → API keys)`);
  const fp = path.join(dir, "flow.json"), flow = readJson(fp, { shots: [] });
  if (flow.auto?.state === "running" && flow.auto.pid && flow.auto.pid !== process.pid && pidAlive(flow.auto.pid) && isNode(flow.auto.pid)) throw new Error(`clips are already being made for this reel (pid ${flow.auto.pid})`);
  if (opt("res")) cfg.resolution = opt("res");
  const cdir = path.join(dir, "clips"); fs.mkdirSync(cdir, { recursive: true });
  const has = (n) => fs.readdirSync(cdir).some((f) => f.startsWith(String(n).padStart(2, "0")) && VIDEO_RE.test(f));
  const todo = flow.shots.filter((s) => !has(s.n)).slice(0, cfg.maxClips);
  const cost = P.cost(todo.length);
  const cap = Number(opt(eleven ? "max-credits" : "max-dollars", P.cap ?? NaN));
  const money = (x) => (x === null ? "an unknown number of credits" : P.unit === "dollars" ? `$${x}` : `${x} credits`);
  if (cost !== null && Number.isFinite(cap) && cost > cap) throw new Error(`${todo.length} clips would cost about ${money(cost)}, over the ${money(cap)} cap (${P.capName})`);
  // ElevenLabs: the voice uses the same credits, so never go under the reserve (checked again before every clip)
  const reserve = Number(cfg.reserveCredits ?? 0);
  const leftNow = eleven ? await ELEVEN.creditsLeft({ key }) : null;
  if (eleven && leftNow !== null && leftNow - (cost ?? 0) < reserve) throw new Error(`ElevenLabs has ${leftNow} credits left${cost !== null ? `; these clips need about ${cost}` : ""} and ${reserve} stay for the voices (reserveCredits): add credits or upgrade the plan first`);
  // read flow.json again on every save: the Flow inbox (every 15 s) writes its own part of it meanwhile
  const save = (auto) => { const cur = readJson(fp, flow); cur.auto = { ...cur.auto, ...auto, at: now() }; flow.auto = cur.auto; writeJson(fp, cur); };
  save({ state: "running", pid: process.pid, provider: P.id, model: cfg.model, resolution: cfg.resolution, seconds: cfg.seconds, total: todo.length, done: 0, failed: [], estimate: cost, unit: P.unit, creditsBefore: leftNow, error: null });
  setMeta(id, {}, `Making ${todo.length} clips with ${P.label} ${cfg.model} (about ${money(cost)})`);
  const material = F("house", "material", "material.jpg");
  let done = 0; const failed = [];
  for (const s of todo) {
    const out = path.join(cdir, `${String(s.n).padStart(2, "0")}-${P.suffix}.mp4`);
    let err = null;
    if (eleven) {
      const left = await ELEVEN.creditsLeft({ key });
      const one = ELEVEN.elevenCost(1, cfg.seconds, cfg) ?? 0;
      if (left !== null && left - one < reserve) err = new Error(`ElevenLabs: ${left} credits left, ${reserve} stay for the voices (quota)`);
    }
    // one try by default: a clip that timed out may still have been made and billed (settings.flowAuto.tries to change)
    for (let tryN = 1; !err && tryN <= Math.max(1, Math.min(3, Number(cfg.tries ?? 1))); tryN++) {
      try {
        const log = (m) => save({ note: `shot ${s.n}: ${m}` });
        if (eleven) {
          // the real grill photo with every grill shot that Flow would also get it for (shotIngredients, flow.mjs)
          const images = shotIngredients(s, flow).includes("material") ? ELEVEN.referenceImages(material, cfg) : [];
          await ELEVEN.makeClip({ key, prompt: s.prompt, out, cfg, images, errFile: path.join(dir, "eleven-last-error.json"), log });
        } else await makeClip({ key, prompt: s.prompt, out, cfg, errFile: path.join(dir, "omni-last-error.json"), log });
        err = null; break;
      } catch (e) { err = e; if (/billing|quota|credits|plan|API key|permission|401|403|429/i.test(e.message)) break; }
    }
    if (err) {
      failed.push({ n: s.n, error: err.message });
      save({ failed });
      if (/billing|quota|credits|plan|API key|permission|401|403|429/i.test(err.message)) { save({ state: "stopped", error: err.message }); setMeta(id, {}, `Automatic clips stopped: ${err.message}`); return { reel: id, done, failed, stopped: err.message }; }
      continue;
    }
    done++; save({ done, note: `shot ${s.n} done` });
  }
  const clips = fs.readdirSync(cdir).filter((f) => VIDEO_RE.test(f)).length;
  const missing = flow.shots.filter((s) => !has(s.n)).map((s) => s.n);
  const ready = clips >= 2 && failed.length === 0 && missing.length === 0;
  // ElevenLabs: what the clips really cost, so creditsPerSecond can be set from the first run
  const leftAfter = eleven ? await ELEVEN.creditsLeft({ key }) : null;
  const spent = eleven ? (leftNow !== null && leftAfter !== null ? leftNow - leftAfter : null) : P.cost(done);
  const perSecond = eleven && spent !== null && done ? +(spent / (done * cfg.seconds)).toFixed(1) : null;
  save({ state: ready ? "done" : "partial", spent, ...(perSecond !== null ? { creditsPerSecondSeen: perSecond } : {}) });
  const by = `${P.label} ${cfg.model}${spent !== null ? `, ${money(spent)}` : ""}${perSecond !== null ? ` (${perSecond} credits a second)` : ""}`;
  if (ready) setMeta(id, { status: "clips-uploaded" }, `${clips} clips made with ${by}`);
  else setMeta(id, {}, `${done} of ${todo.length} clips made with ${by}; ${failed.length} failed${missing.length ? `; shots ${missing.join(", ")} still have no clip` : ""} (upload those from Flow or press Generate again)`);
  return { reel: id, provider: P.id, done, failed, clips, spent, creditsPerSecondSeen: perSecond, status: ready ? "clips-uploaded" : "uploading" };
}

/**
 * flow-inbox [id] [--shot N] [--assign <file> --to N] [--folder <dir>]: picks up Google Flow downloads for the
 * waiting Flow reel (factory/flow-inbox.mjs). Without an id it takes the Flow reel in "uploading" whose shot was
 * marked "making now" last, else the newest one. When every shot has a take and nothing new came for
 * settings.flowInbox.quietSeconds (default 90), the reel moves to clips-uploaded and Claude edits it.
 */
function cmdFlowInbox(id) {
  const cfg = settings().flowInbox ?? {};
  const waitingReels = () => fs.readdirSync(F("reels")).filter((r) => { const m = readJson(path.join(reelDir(r), "meta.json"), {}); return m.flow && m.status === "uploading" && fs.existsSync(path.join(reelDir(r), "flow.json")); });
  if (!id) {
    const list = waitingReels().map((r) => ({ r, f: readJson(path.join(reelDir(r), "flow.json"), {}) }))
      .sort((a, b) => String(b.f.inbox?.activeAt ?? b.f.inbox?.since ?? "").localeCompare(String(a.f.inbox?.activeAt ?? a.f.inbox?.since ?? "")) || b.r.localeCompare(a.r));
    if (!list.length) return { ok: true, reel: null, note: "no Flow reel is waiting for clips" };
    id = list[0].r;
  }
  const dir = reelDir(id), meta = readJson(path.join(dir, "meta.json"), {});
  if (!meta.flow || meta.status !== "uploading") throw new Error(`reel "${id}" is not a Flow reel waiting for clips (status ${meta.status})`);
  const fp = path.join(dir, "flow.json"), flow = readJson(fp, { shots: [] });
  const st = { ...(flow.inbox ?? {}) };
  // only downloads made after the reel started waiting for clips count (old Downloads are left alone)
  st.since ??= [...(meta.statusHistory ?? [])].reverse().find((h) => h.status === "uploading")?.at ?? now();
  if (opt("shot") !== undefined) { const n = Number(opt("shot")); st.active = n > 0 && n <= flow.shots.length ? n : null; st.activeAt = now(); }
  const assign = opt("assign") ? { [opt("assign")]: Number(opt("to")) } : {};
  const cdir = path.join(dir, "clips");
  const r = scanInbox({ dir: inboxDir({ dir: opt("folder") ?? cfg.dir }), cdir, shots: flow.shots, state: st, assign });
  flow.inbox = r.state; writeJson(fp, flow);
  for (const a of r.added) setMeta(id, {}, `Flow download ${a.file} → shot ${a.n} (${a.how})`);
  const missing = missingShots(cdir, flow.shots);
  const quiet = (Date.now() - Date.parse(r.state.lastAdded ?? 0)) / 1000;
  let completed = false;
  if (!missing.length && r.state.lastAdded && quiet >= Number(cfg.quietSeconds ?? 90) && !flag("no-finish")) {
    setMeta(id, { status: "clips-uploaded" }, `every shot has a Flow clip (picked up from Downloads)`);
    completed = true;
  }
  return { ok: true, reel: id, added: r.added, waiting: r.waiting, active: r.state.active ?? null, missing, completed, error: r.error ?? null };
}

function cmdClipsNew() {
  const from = opt("from"), title = opt("title", "Clip edit");
  if (from && !fs.existsSync(from)) throw new Error(`no folder ${from}`);
  const cbase = `${today()}-clips-${slug(title)}`.slice(0, 60);
  let id = cbase;
  for (let k = 2; fs.existsSync(reelDir(id)); k++) id = `${cbase}-${k}`; // cut first, then number: the number always shows
  const cdir = path.join(reelDir(id), "clips");
  fs.mkdirSync(cdir, { recursive: true });
  let n = 0;
  if (from) for (const f of fs.readdirSync(from).filter((x) => VIDEO_RE.test(x)).sort()) fs.copyFileSync(path.join(from, f), path.join(cdir, `${String(++n).padStart(2, "0")}-${f.replace(/[^\w.-]+/g, "_")}`));
  const len = String(opt("length", "45-60")).split("-").map(Number).filter((x) => Number.isFinite(x) && x > 0);
  setMeta(id, { id, kind: "clips", title, createdAt: now(), stage: "analyze", status: from ? "clips-uploaded" : "uploading",
    request: { note: opt("note", ""), mode: opt("mode", "music"), length: len.length === 2 ? len : [45, 60], ...(opt("music") ? { music: opt("music") } : {}), ...(opt("captions") ? { captions: opt("captions") } : {}) } }, from ? `${n} clips` : "waiting for uploads");
  return { reel: id, status: from ? "clips-uploaded" : "uploading", clips: n };
}

// ------------------------------------------------------------------ voice library (settings.voice.voices)
/** The voices to choose from: settings.voice.voices (enabled ones), else the single default voice. */
function voiceLibrary(lang) {
  const v = settings().voice ?? {};
  let list = (Array.isArray(v.voices) ? v.voices : []).filter((x) => x && x.id && x.enabled !== false);
  if (!list.length && v.voiceId) list = [{ id: v.voiceId, name: v.voiceName ?? "Default voice", language: "hinglish" }];
  // a voice from another ElevenLabs account (keyEnv) is usable only once its key is in .env.local
  list = list.filter((x) => !x.keyEnv || envKey(x.keyEnv));
  // a voice without a language is a Hinglish voice (all voices before 4 Dec 2026)
  if (lang) list = list.filter((x) => (x.language ?? "hinglish") === lang);
  // a "fallback" voice speaks only when no other voice of its language can (Chinmay until Himanshu's key is added)
  const main = list.filter((x) => !x.fallback);
  return lang && main.length ? main : list;
}
/** The ElevenLabs model a reel's voice uses: the voice's own model, else settings.voice.model. */
function voiceModel(id) {
  const vc = reelVoice(id);
  return vc?.model ?? settings().voice?.model ?? "eleven_v3";
}
/** The language for a new reel: --language, else the least used of settings.languages.enabled in recent reels. */
function chooseLanguage() {
  const want = opt("language");
  const langs = Object.keys(languages());
  if (want) { if (!langs.includes(want)) throw new Error(`unknown language "${want}" (brand facts → voice.languages: ${langs.join(", ")})`); return want; }
  const on = (settings().languages?.enabled ?? ["hinglish"]).filter((l) => langs.includes(l) && voiceLibrary(l).length);
  if (on.length <= 1) return on[0] ?? "hinglish";
  const recent = fs.readdirSync(F("reels")).filter((d) => !d.startsWith("_")).sort().reverse().slice(0, 6)
    .map((d) => readJson(path.join(reelDir(d), "meta.json"), {}).recipe?.language ?? readJson(path.join(reelDir(d), "recipe.json"), {}).language ?? "hinglish"); // Flow / clip reels keep it in recipe.json
  const uses = (l) => recent.filter((x) => x === l).length + (recent[0] === l ? 0.5 : 0); // alternate when equal
  return on.slice().sort((a, b) => uses(a) - uses(b))[0];
}
/** The voice for a new reel: fixed = the default; rotate / match = the least used in recent reels (match lets Claude change it). */
function chooseVoice(seed, lang) {
  const v = settings().voice ?? {}, lib = voiceLibrary(lang);
  if (!lib.length) return null;
  if ((v.pick ?? "rotate") === "fixed") return lib.find((x) => x.id === v.voiceId) ?? lib[0];
  const recent = fs.readdirSync(F("reels")).filter((d) => !d.startsWith("_")).sort().reverse().slice(0, 8)
    .map((d) => { const m = readJson(path.join(reelDir(d), "meta.json"), {}); return m.voice?.id ?? m.recipe?.voice?.id; }).filter(Boolean);
  const uses = (id) => recent.filter((x) => x === id).length + (recent[0] === id ? 0.5 : 0); // not the same voice twice in a row when there is a choice
  const min = Math.min(...lib.map((x) => uses(x.id)));
  const best = lib.filter((x) => uses(x.id) === min);
  return best[[...seed].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) % best.length];
}
/** The voice a reel is spoken in: spec.voice (Claude's pick, must be in the library), else the recipe's, else the default. */
/** The reel's hook type (recipe.json, else meta.recipe). */
function reelHook(id) { return readJson(path.join(reelDir(id), "recipe.json"), {}).hook ?? readJson(path.join(reelDir(id), "meta.json"), {}).recipe?.hook; }

function reelVoice(id) {
  const lib = voiceLibrary(), spec = readJson(path.join(reelDir(id), "spec.json"), {}), meta = readJson(path.join(reelDir(id), "meta.json"), {});
  const want = spec.voice ?? meta.recipe?.voice?.id ?? readJson(path.join(reelDir(id), "recipe.json"), {}).voice?.id;
  return lib.find((x) => x.id === want) ?? (want ? { id: want, name: want } : null) ?? lib[0] ?? null;
}

/** Transcribe the reel's voice (cached) and check its claims; stops the reel when it says something wrong. */
async function voiceCheckStep(id, vo) {
  if (settings().voiceCheck?.enabled === false) return {};
  let r;
  try { r = await checkVoice(vo, { language: reelLang(id), banned: brand().banned, warrantyYears: brandFacts().product?.warrantyYears ?? 7 }); }
  catch (e) { log(id, `warning: voice check could not run: ${e.message}`); return {}; }
  // the brand name must be heard (14 Dec 2026: Astra's AI voice said it so softly that speech-to-text heard "Top Grace")
  const heard = brandHeard(r.text ?? "");
  if (!heard) log(id, `warning: speech-to-text did not hear the brand name in the voice ("${String(r.text ?? "").slice(0, 80)}…"): a viewer may not either; say "Top Grills" clearly once`);
  setMeta(id, { voiceCheck: { ok: r.ok, problems: r.problems, brandHeard: heard, at: now() } });
  if (r.ok) { log(id, `voice check: the voice says nothing wrong${r.cached ? " (cached)" : ""}`); return {}; }
  const fix = ownerVoice(id) ? `run: node factory/run.mjs revoice ${id} (the corrected script is voiced by a library voice)` : "fix the claims in script.md ## Voice (the voice is made again)";
  const note = `the voice ${r.problems.join("; ")}: ${fix}`;
  log(id, `voice check failed: ${note}`);
  setMeta(id, { status: "invalid", stage: "align", error: note }, note);
  return { stop: "invalid", note };
}

/** The owner's recording says something wrong (e.g. a 10-year warranty, an aluminium track) and its voice cannot be
 *  made again: the reel gets the corrected script (facts.json corrections), voiced by the closest library voice. */
function cmdRevoice(id) {
  const dir = reelDir(id ?? "");
  if (!id || !fs.existsSync(dir)) throw new Error("usage: revoice <reel id>");
  const rp = path.join(dir, "recipe.json"), recipe = readJson(rp, {});
  const sm = path.join(dir, "script.md");
  if (!fs.existsSync(sm)) throw new Error("script.md is missing");
  const raw = fs.readFileSync(sm, "utf8");
  const m = raw.match(/(## Voice\s*\n)([\s\S]*?)(\n## |$)/);
  if (!m) throw new Error('script.md has no "## Voice"');
  const fixed = fixClaims(m[2]);
  const still = scriptClaims(fixed);
  if (still.length) throw new Error(`no correction known for: ${still.join("; ")} (add it to facts.json "corrections" or rewrite ## Voice)`);
  fs.writeFileSync(sm, raw.replace(m[0], m[1] + fixed + m[3]));
  const lang = recipe.language ?? reelLang(id);
  const vc = (recipe.voice?.id && voiceLibrary(lang).find((x) => x.id === recipe.voice.id)) || chooseVoice(`${id}:revoice`, lang);
  if (!vc) throw new Error(`no ${lang} voice in the voice library`);
  if (recipe.voiceover?.audio) recipe.voiceover = { ...recipe.voiceover, recording: recipe.voiceover.audio, audio: undefined, useAudio: false, revoiced: today() };
  recipe.voice = { id: vc.id, name: vc.name, ...(vc.model ? { model: vc.model } : {}) };
  writeJson(rp, recipe);
  for (const f of ["voice.mp3", "voice.wav"]) { const p = path.join(dir, f); if (fs.existsSync(p)) fs.renameSync(p, path.join(dir, `voice.recording-${Date.now()}${path.extname(f)}`)); }
  for (const f of ["alignment.json", "voice-transcript.json"]) { const p = path.join(dir, f); if (fs.existsSync(p)) fs.rmSync(p); }
  const meta = readJson(path.join(dir, "meta.json"), {});
  setMeta(id, { voice: undefined, voiceCheck: undefined, recipe: meta.recipe ? { ...meta.recipe, voice: recipe.voice } : meta.recipe, status: meta.kind === "clips" ? "needs-edit" : "needs-script", stage: meta.kind === "clips" ? "edit" : "script" },
    `re-voiced: the recording said wrong claims, the corrected script is voiced by ${vc.name}`);
  return { reel: id, voice: vc.name, changed: m[2] !== fixed, next: `continue ${id} (makes the voice, times it, checks it); then fit edit.json / spec.json to the new timings` };
}

function cmdNew() {
  // owner, 14 Dec 2026: "i don't want that reel or that type of only templet reel any in the future": drawn
  // template / story reels are off; new reels are clip reels (Flow, or Astra pictures animated by code: clips-new)
  if (!flag("template")) throw new Error("Template reels are switched off (owner, 14 Dec 2026: no drawn template-only reels). Make a clip reel instead: flow-plan for a Flow reel, or clips-new with Astra pictures. --template only when the owner asks for a template reel by name.");
  const topics = readJson(F("topics", "topics.json"), { topics: [] }).topics;
  const want = opt("topic");
  const wantTopic = want ? topics.find((x) => x.id === want) : null;
  if (want && !wantTopic) throw new Error(`no topic "${want}"`);
  // the language first (a topic recorded in one language decides it), then a topic that fits it
  const lang = wantTopic?.language ?? chooseLanguage();
  const sug = spawnSync("node", ["scripts/variety.mjs", "suggest", "--language", lang], { cwd: ROOT, encoding: "utf8" });
  if (sug.status !== 0) throw new Error(sug.stderr.trim() || "suggest failed");
  const recipe = JSON.parse(sug.stdout);
  if (wantTopic) Object.assign(recipe, { topic: wantTopic.id, topicTitle: wantTopic.title, angle: wantTopic.angle, category: wantTopic.category, hook: wantTopic.hook });
  // --hook bet | quiz | dialogue | child-line (or a narrator hook): this reel's hook type, whatever the topic says
  const wantHook = opt("hook");
  if (wantHook) {
    if (!HOOK_TYPES.includes(wantHook)) throw new Error(`--hook must be one of: ${HOOK_TYPES.join(" | ")}`);
    recipe.hook = wantHook;
    const opener = HOOK_FOR_TOPIC[wantHook]; // the hook's own first scene
    if (opener && Array.isArray(recipe.scenes) && recipe.scenes[0] !== opener) { const at = recipe.scenes.indexOf(opener); if (at > 0) recipe.scenes.splice(at, 1); recipe.scenes[0] = opener; }
  }
  const style = opt("style");
  if (style) {
    const o = JSON.parse(style);
    // a chosen style pack replaces the font/look pick, and a chosen font/look replaces the style pack
    if (o.style) { delete recipe.fontPair; delete recipe.look; } else if (o.fontPair || o.look) delete recipe.style;
    Object.assign(recipe, o);
    // "Use for next reel" on a style pack: also the music that sounds most like its reference (unless music was chosen)
    if (o.style && !o.music) {
      const t = musicFor(o.style, readJson(F("music", "library.json"), { tracks: [] }).tracks);
      if (t) Object.assign(recipe, { music: t.file, musicTitle: t.title });
    }
  }
  if (flag("story")) { // a cartoon story reel (owner, 5 Dec 2026)
    Object.assign(recipe, { mode: "story", format: "story", captionStyle: "highlight", transitions: ["none"], scenes: ["story", "outro"] });
    delete recipe.style; delete recipe.fontPair; delete recipe.look;
  }
  const topic = topics.find((x) => x.id === recipe.topic) ?? {};
  recipe.language = topic.language ?? lang;
  // a topic with the owner's own recorded voiceover: that recording is the voice (no ElevenLabs voice is made)
  let vo = topic.voiceover?.audio && topic.voiceover.useAudio !== false && fs.existsSync(path.join(ROOT, topic.voiceover.audio)) ? topic.voiceover : null;
  // a recording that says a wrong claim is never the voice (owner, 12 Dec 2026): the reel gets a new script in its
  // style, voiced by a library voice (the voice check would stop the recording anyway)
  if (vo?.script && fs.existsSync(path.join(ROOT, vo.script)) && scriptClaims(fs.readFileSync(path.join(ROOT, vo.script), "utf8")).length) vo = null;
  if (vo) recipe.voiceover = { ...vo };
  const vc = vo ? null : chooseVoice(`${today()}:${recipe.topic}`, recipe.language);
  if (vc) recipe.voice = { id: vc.id, name: vc.name, ...(vc.model ? { model: vc.model } : {}), ...(vc.tone ? { tone: vc.tone } : {}), ...(vc.gender ? { gender: vc.gender } : {}) };
  if (!vo && !vc) throw new Error(`no ${recipe.language} voice in the voice library: add one (dashboard → Automation → Voice library)`);
  let id = `${today()}-${slug(recipe.topic)}`;
  for (let k = 2; fs.existsSync(reelDir(id)); k++) id = `${today()}-${slug(recipe.topic)}-${k}`;
  fs.mkdirSync(reelDir(id), { recursive: true });
  if (vo) fs.copyFileSync(path.join(ROOT, vo.audio), path.join(reelDir(id), "voice.mp3"));
  writeJson(path.join(reelDir(id), "recipe.json"), recipe);
  fs.writeFileSync(path.join(reelDir(id), "brief.md"), brief(id, recipe, topic));
  setMeta(id, { id, title: recipe.topicTitle, topic: recipe.topic, createdAt: now(), stage: "script", status: "needs-script", recipe }, "brief written");
  writeJson(F("runs", "state.json"), { ...readJson(F("runs", "state.json"), {}), lastNewAt: now(), lastNewReel: id });
  return { reel: id, status: "needs-script", brief: `factory/reels/${id}/brief.md`, recipe };
}

/** How to keep every reel's pictures fresh: AI images made for this script + infographic scenes, few real photos. */
function imagesBriefBlock(id) {
  if (mgOnly()) return `## Motion graphics only: NO photos, NO AI images (owner, 4 Dec 2026)
The owner saw AI pictures with broken faces and the same folder photos again and again, and decided: **for now every
reel is pure motion graphics**. Nothing photographic on screen: no \`tg/...\` photos (the outro draws the logo by
itself), no \`gen/...\` AI images, no \`"images"\` in spec.json. The check stops a reel that has any.
- Every scene gets \`"bg": "none"\` (drawn background: theme gradient, slow light, thin glinting cable lines).
- Tell the story with drawn templates: \`hook\`, \`statement\` (kinetic type), \`stats\` / \`gauge\` (counting numbers),
  \`seal\`, \`price\`, \`compare\` (no photos on the sides), \`myth\`, \`checklist\`, \`steps\` (no \`thumb\`; \`tape\` is fine),
  \`timeline\`, \`chat\`, \`blueprint\` / \`lines\` (pen-drawn opening and cables, \`"photo": "none"\`), \`rope\` (drawn steel
  cable close-up, \`"photo": "none"\`), \`icons\` (animated line-art objects: show what the voice names), \`cards\` with \`"draw": "stair" | "window"\` on every card, and \`outro\`.
- Never \`reveal\` or \`gallery\` (photo templates); if the scene plan lists one, swap it for a drawn one.
- Make it move: something lands every 0.5–1 s (key words, numbers counting, lines drawing, stamps), a different
  grade per scene, and big type. People, homes and festivals are said in the voice and shown as words, numbers or
  drawings, never as pictures.`;
  const on = settings().images?.enabled !== false, max = settings().images?.maxPerReel ?? 6;
  return `## Fresh pictures for every reel (owner, 4 Dec 2026: "not the same images again and again")
Only a few real photos exist, so **at most 2–3 real photos per reel**, and never a photo used in 2 of the last 4 reels
(the check stops the reel). Fill the other scenes with:
1. **Infographic scenes drawn in code** (no photo needed, always new): \`stats\`, \`gauge\` (430 kgf), \`seal\` (7 years),
   \`steps\`, \`timeline\`, \`compare\`, \`myth\`, \`blueprint\`, \`checklist\`, \`chat\`, \`price\`, and any infographic template
   in factory/templates/catalog.json. Turn the script's own points (worries, numbers, steps, before/after) into them.
   Give them \`"bg": "none"\`: a drawn background (theme gradient, slow light, thin glinting cable lines) instead of
   a photo. Without \`bg\` a template falls back to its default photo, which is the repetition to avoid.
${on ? `2. **AI images made for this script** (up to ${max}): add \`"images": { "<name>": "<prompt>" }\` to spec.json and use them as
   \`"gen/${id}/<name>.jpg"\` in \`bg\`, \`photo\`, \`card\` or \`photos[]\`. Names: lowercase-with-dashes. The factory makes them
   (9:16, photo-real) before the voice step. Good prompts describe ONE clear moment from the script, in English:
   who, where, light, mood, camera ("a Gujarati mother in a kitchen glancing towards an open balcony door, toddler's
   toys on the floor, warm evening light, medium shot"). Use them for **story and mood**: people, homes, festivals
   (Diwali diyas, Uttarayan kites, Holi), pigeons, monsoon, a city view, decor.
   **Never** let an AI image pretend to be the product or a real installation: no "invisible grill" close-ups, no cable
   details, no "our work" (AI gets the cables wrong, and it would mislead). Product proof stays real photos or
   infographics. No text, logos or brand names in prompts (the image has no words; titles come from the scene).` : "2. AI images are switched off (settings images.enabled): use infographic scenes instead of photos."}`;
}

/** Catalogue photos, least used in the recent reels first (so reels don't keep showing the same photos). */
function photosByUse(photos) {
  const specs = fs.readdirSync(F("reels")).filter((d) => !d.startsWith("_")).sort().reverse().slice(0, 14)
    .map((d) => { try { return fs.readFileSync(path.join(reelDir(d), "spec.json"), "utf8"); } catch { return ""; } });
  return photos.map((p) => ({ ...p, uses: specs.filter((t) => t.includes(p.src)).length })).sort((a, b) => a.uses - b.uses);
}

/** Gujarati: the owner's own voiceovers are the model (factory/voiceovers/gujarati): GUIDE.md + 3 examples. */
function gujaratiBriefBlock(r) {
  const dir = F("voiceovers", "gujarati");
  const guide = fs.existsSync(path.join(dir, "GUIDE.md")) ? fs.readFileSync(path.join(dir, "GUIDE.md"), "utf8").replace(/^# .*\r?\n+/, "") : "";
  const files = fs.existsSync(path.join(dir, "scripts")) ? fs.readdirSync(path.join(dir, "scripts")).filter((f) => f.endsWith(".txt")).sort() : [];
  // 3 examples, rotated by the topic so each reel learns from different ones (the topic's own script first, if it has one)
  const h = [...String(r.topic)].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);
  const own = files.find((f) => r.topic && f.replace(/^\d+_/, "").replace(/\.txt$/, "").replace(/_/g, "-") === String(r.topic).replace(/^gu-/, ""));
  const ex = [...new Set([own, ...[0, 1, 2].map((k) => files[(h + k * 13) % files.length])].filter(Boolean))].slice(0, 3);
  const fence = "```";
  // a style-only topic: its recording says claims that are not confirmed, so the new script must not repeat them
  const avoid = r.voiceover ? [] : (readJson(F("topics", "topics.json"), { topics: [] }).topics.find((t) => t.id === r.topic)?.voiceover?.avoid ?? []);
  return [
    ...(avoid.length ? [`**This topic's own recording (the first example below) says things that are not confirmed: ${avoid.join("; ")}. Write a NEW script in its style and never repeat those claims.**`] : []),
    "**This reel is in Gujarati.** Write it like the owner's own Gujarati voiceovers (`factory/voiceovers/gujarati/`).",
    guide,
    "### The owner's scripts to learn from (do not copy them word for word; all 46 are in factory/voiceovers/gujarati/scripts/)",
    ...ex.map((f) => `**${f.replace(/\.txt$/, "")}**\n${fence}\n${fs.readFileSync(path.join(dir, "scripts", f), "utf8").trim()}\n${fence}`),
  ].join("\n\n");
}

/** The voice part of the brief: who speaks, and how to write a human, emotional read for eleven_v3. */
/** The library voices a scene hook can use as "voice2", and what to do when none fits (14 Dec 2026: all men). */
function secondVoices(r) {
  const lib = voiceLibrary(r.language ?? "hinglish").filter((x) => x.id !== r.voice?.id);
  const list = lib.map((x) => `- \`${x.id}\`: ${x.name}${x.gender ? ` · ${x.gender}` : ""}${x.tone ? ` · ${x.tone}` : ""}`).join("\n");
  const woman = lib.some((x) => /female|woman/i.test(x.gender ?? "")), child = lib.some((x) => /child|kid/i.test(`${x.gender ?? ""} ${x.name}`));
  return `
Second voices in the library (${r.language ?? "hinglish"}):
${list || "- none: the library has only this reel's voice"}
${!woman || !child ? `The library has ${[!woman && "no woman's", !child && "no child's"].filter(Boolean).join(" and ")} voice yet: write the scene for the people the voices can play (two friends,
two neighbours, father and grown-up son), never a man's voice for a woman or a child. The owner adds voices in the
dashboard (Voices).
` : ""}`;
}

function voiceBriefBlock(r) {
  const recorded = r.voiceover ? `**The voice is already recorded** (the owner's own finalised voiceover, copied to \`voice.mp3\`). Do NOT write a new voice, and never cut, shorten or change
the recording or its words (owner, 5 Dec 2026), even where it says something the brand rules ban: those rules apply only
to text you add on screen. Then
copy \`${r.voiceover.script}\` into \`## Voice\` **word for word, in the same order** (the word timing is matched to the
recording, one changed word breaks it). Keep the [tags]. You may only (a) put *stars* around the key words and (b) split
a paragraph into several lines at sentence ends, so scenes can start there. Build the edit, captions and cues around it.${r.voiceover.commentKeyword ? `
The reel's comment keyword is **${r.voiceover.commentKeyword}**: show it big on the last scene before the outro and in the caption.` : ""}
Its numbers come from the recording: on screen, show what the voice says.

` : "";
  const sceneHook = !r.voiceover && isSceneHook(r.hook) ? hookBriefBlock(r.hook, r.language ?? "hinglish") + secondVoices(r) : "";
  if ((r.language ?? "hinglish") === "gujarati") return `${recorded}${sceneHook}${r.voice ? `Voice for this reel: **${r.voice.name}** (Gujarati, model ${r.voice.model ?? settings().voice?.model ?? "eleven_v3"}).\n\n` : ""}${gujaratiBriefBlock(r)}`;
  const v = settings().voice ?? {}, lib = voiceLibrary("hinglish"), pickMode = v.pick ?? "rotate";
  const who = r.voice ? `Voice for this reel: **${r.voice.name}**${r.voice.tone ? ` (${r.voice.tone}${r.voice.gender ? `, ${r.voice.gender}` : ""})` : r.voice.gender ? ` (${r.voice.gender})` : ""}. Write for this person's way of speaking.` : "";
  const choose = pickMode === "match" && lib.length > 1
    ? `\nYou choose the voice: put \`"voice": "<id>"\` in spec.json, the one that suits this topic best:\n${lib.map((x) => `- \`${x.id}\`: ${x.name}${x.tone ? ` · ${x.tone}` : ""}${x.gender ? ` · ${x.gender}` : ""}${x.notes ? ` · ${x.notes}` : ""}`).join("\n")}`
    : "";
  return `${who}${choose}
The model is ElevenLabs **eleven_v3**: it *performs* the text. Flat text = flat, robotic voice. So:
- **Talk, don't announce.** Write how a friendly expert speaks on a phone call: "Dekhiye...", "Sach bataun?", "Arre, yeh toh
  sabse zaroori hai", "na?", "bilkul". At most 2 such words per reel; never sound like a TV ad.
- **Feelings change through the reel** (an emotion arc): hook = [curious] / [surprised] → problem = [serious] / [concerned] →
  proof = [confident] / [excited] → close = [warmly] / [smiling]. Put an audio tag at the START of a line where the
  feeling changes: 5–9 tags, at least 3 different ones, never the same tag 3 lines in a row. Good tags: [curious]
  [surprised] [serious] [concerned] [confident] [excited] [proud] [warmly] [smiling] [chuckles] [laughs softly] [sighs]
  [whispers] [emphatic] [matter-of-fact] [short pause] [long pause] [breathes in]. Tags are not spoken and not shown.
- **Rhythm like speech:** mix 2–3-word punches ("Bas. Itna hi.") with longer lines; one real question to the viewer; "..."
  where a person would stop to think or before a reveal; one word in CAPITALS (max 3 per reel) for real stress.
- **React to your own facts** instead of listing them: "...baarah kilonewton se zyada. [surprised] Haan, BAARAH!"
- A tiny human moment helps: a [chuckles], a [sighs] at the problem, a [whispers] secret. One or two, not more.
- Read it out loud in your head: if it sounds like a brochure, rewrite it.${sceneHook}`;
}

// ------------------------------------------------------------------ story reels (owner, 5 Dec 2026)
// A cartoon story told with the Top Grills family drawn in code (engine scenes/tg-story.ts, _people.ts, _sets.ts):
// a new picture every 2–4 s, title bar on top, captions below, like story reels. `new --story` starts one.
// Keep these lists in step with the engine files.
const STORY = {
  who: ["dad", "mom", "child", "grandpa", "grandma"],
  poses: ["stand", "wave", "point", "cheer", "worry", "think", "shrug", "hold", "walk", "sit", "hug", "stop"],
  faces: ["happy", "smile", "worried", "scared", "surprised", "calm", "sad", "proud", "think"],
  sets: ["balcony", "living", "building", "city", "kitchen"], times: ["day", "sunset", "night"], grills: ["none", "iron", "invisible"],
  props: ["phone", "kite", "ball", "tea", "pigeon", "money", "bag", "toy", "laptop"], fx: ["none", "fire", "rain", "hearts", "sparkle", "shock"],
  cameras: ["push", "pull", "pan", "none"],
};
const isStory = (spec) => spec?.mode === "story";

function storyBrief(id, r, topic) {
  const B = brand(r.language ?? "hinglish"), facts = B.facts;
  const pick = (k) => facts.product?.[k] ?? facts.pricing?.[k] ?? facts.company?.[k] ?? facts[k];
  const allowed = (topic.facts ?? []).map((k) => pick(k) === undefined ? `- ${k}: (MISSING in brand facts: do not use this fact)` : `- ${k}: ${JSON.stringify(pick(k))}`).join("\n");
  const wMin = Math.round(45 * B.wps), wMax = Math.round(90 * B.wps);
  return `# Brief: ${r.topicTitle}  (STORY reel ${id})

Topic: **${r.topicTitle}** (${r.category}) · language: **${B.langLabel}**
Angle: ${r.angle}

## This is a STORY reel (owner, 5 Dec 2026): a cartoon story with the Top Grills family, drawn in code
Like the story reels people binge: a narrator tells a short, true-to-life family story and **the picture changes with
every phrase** (one picture per 2–4 s of voice). A title bar sits on top, captions below. No photos, no AI images:
every picture is drawn by the engine (template \`story\`), so the family looks the same in every reel.

**The cast** (always these five, never anyone else, never the red-kurta presenter):
- \`dad\`: teal shirt, the one who worries and decides · \`mom\`: pink saree · \`child\`: yellow tee, about 6
- \`grandpa\`: white kurta, glasses, moustache · \`grandma\`: maroon saree, glasses

**Story shape** (${wMin}–${wMax} words, 45–90 s):
1. Hook (1–2 pictures): a moment from family life that stops the thumb.
2. The worry (3–6 pictures): what could go wrong, felt through the family's faces (open balcony, old iron grill = cage,
   pigeons, a ball, a kite, fire, monsoon).
3. The turn (2–4 pictures): Top Grills invisible grill, with 1–3 facts from the list below (numbers in words + \`numbers\` entries).
4. The payoff (2–4 pictures): what life looks like now (child plays, grandparents have tea, the view is open).
5. Call to action (last line): one question viewers can answer in a comment, said over the \`outro\` scene (logo + phone / Instagram / website, added automatically).

## Facts you may use (only these, from factory/brand/facts.json)
${allowed || "- (no specific facts listed: use only factory/brand/facts.json)"}

## Brand rules
${(facts.rules ?? []).map((x) => `- ${x}`).join("\n")}
${audienceBlock(B)}
## Voice: write it so nobody can tell it is AI
${voiceBriefBlock(r)}
**Story reels override the length above: ${wMin}–${wMax} words.** Tell it like a story to a friend, short lines, one picture per line.

## The pictures: one \`story\` scene per phrase
Each scene: \`{ "plate": "story", "cue": "<first words of its phrase>", "transition": "none", "params": { … } }\`
- \`set\`: ${STORY.sets.join(" | ")} · \`time\`: ${STORY.times.join(" | ")} · \`grill\` (balcony / window): \`none\` (open, danger),
  \`iron\` (old cage: dark, rusty, traps the family), \`invisible\` (thin glinting steel cables: safe, view open)
- \`cast\`: up to 4 of [{ \`who\`, \`x\` (0..1 across), \`pose\`, \`face\`, \`flip\`, \`talk\`, \`hold\`, \`scale\`, \`at\`, \`enter\` (pop|left|right|none),
  \`changes\`: [{ \`at\`, \`pose\`, \`face\` }], \`walkTo\` }]. Spread people out (x 0.2–0.8, about 0.25 apart; the child next to a parent).
  - poses: ${STORY.poses.join(", ")}
  - faces: ${STORY.faces.join(", ")}
  - \`hold\`: ${STORY.props.join(", ")} (in the right hand) · \`talk: true\` only when that person speaks a line of dialogue
  - \`at\`: the person pops in on that word (without it they are there when the picture cuts in) · \`changes\`: react on a word
- \`props\`: [{ \`prop\`, \`x\`, \`y\` (0..1), \`size\`, \`at\` }] on the floor or in the air (a pigeon on the parapet: y ≈ 0.6)
- \`bubble\`: { \`who\` (cast index), \`kind\` think|say, \`icons\`: 1–3 from the icon library (building, balcony, window, grill, child,
  family, pigeon, kite, drill, anchor, shield, rust, spanner, home, plant, sun, rain, clock, rupee, phone, check, cross, cat, clothes,
  cable, measure, badge, lock, wind, stairs) or \`text\` (2–3 words), \`at\` }: what a person is thinking or worrying about
- \`fx\`: ${STORY.fx.join(" | ")} · \`camera\`: push (default) | pull | pan | none · \`focus\`: 0..1 (where the camera pushes in)
- **Show the phrase.** Each picture shows exactly what its words say. Change something every picture (set, time, who, pose,
  camera); keep the same set for a few pictures while the story stays there (continuity, not repetition).
- 12–25 story scenes, each 2–4 s of voice (the check warns above 6 s), then the \`outro\` scene last.

## spec.json for a story reel
\`"mode": "story"\`, \`"story": { "title": "<3–6 word hook for the top bar, emoji ok>", "accent": ["<1–2 words of it in yellow>"] }\`,
\`"captionStyle": "highlight"\`, \`"camera": "calm"\`, \`"transitions": ["none"]\`, \`"music": "${r.music}"\`, \`"topic": "${r.topic}"\`${B.lang !== "hinglish" ? `, \`"language": "${B.lang}"\`` : ""},
\`numbers\` for every number said in words, and \`scenes\`.

## What to write (in this folder)
1. **script.md**: \`## Voice\` (one phrase per line = one picture, key words in *stars*, never these words: ${B.banned.join(", ") || "(none)"}),
   \`## Caption\`, \`## Hashtags\` (5), \`## YouTube title\` (max 70 chars, ends #shorts), \`## YouTube tags\` (8–12), \`## Alt text\`, and
   \`## Edit plan\`: one numbered line per scene: what the viewer SEES · why.
2. **spec.json** as above.
3. \`node factory/run.mjs continue ${id} --pause-after-stills\`, open every still, fix, then \`node factory/run.mjs continue ${id}\`.
`;
}

function brief(id, r, topic) {
  if (r.mode === "story") return storyBrief(id, r, topic);
  const B = brand(r.language ?? "hinglish"), facts = B.facts;
  const cat = readJson(F("templates", "catalog.json"), { templates: [], photos: [] });
  const pick = (k) => facts.product?.[k] ?? facts.pricing?.[k] ?? facts.company?.[k] ?? facts[k];
  const allowed = (topic.facts ?? []).map((k) => pick(k) === undefined ? `- ${k}: (MISSING in brand facts: do not use this fact)` : `- ${k}: ${JSON.stringify(pick(k))}`).join("\n");
  const plan = r.scenes.map((p, i) => {
    const t = cat.templates.find((x) => x.id === p) ?? {};
    return `${i + 1}. **${p}**: ${t.use ?? ""}\n   params: ${t.params ?? ""}\n   example: \`${JSON.stringify(t.example ?? {})}\``;
  }).join("\n");
  return `# Brief: ${r.topicTitle}  (reel ${id})

Topic: **${r.topicTitle}** (${r.category}) · hook style: **${r.hook}** · language: **${B.langLabel}**
Angle: ${r.angle}

## Recipe (picked for variety, do not change without reason)
- format: **${r.format}** · theme: **${r.theme}** · captions: **${r.captionStyle}**
- transitions: ${r.transitions.join(", ")} · music: ${r.musicTitle} (\`${r.music}\`)${r.fontPair ? `
- fonts: **${r.fontPair}** · look: **${r.look}**: put \`"fontPair": "${r.fontPair}", "look": "${r.look}"\` in spec.json` : ""}${r.style ? `
- **style pack: ${r.style}**: put \`"style": "${r.style}"\` in spec.json. Its fonts, theme, captions, photo grade and
  transitions replace the ones above. Read factory/styles/${r.style}/style.json (pacing + notes) before writing.` : ""}

## Facts you may use (only these, from factory/brand/facts.json)
${allowed || "- (no specific facts listed: use only factory/brand/facts.json)"}
- Contact block is added automatically from brand facts.

## Brand rules
${(facts.rules ?? []).map((x) => `- ${x}`).join("\n")}
${audienceBlock(B)}
## Scenes follow the script (owner, 4 Dec 2026: "motion graphics suited to the script")
Write the voice FIRST. Then split it into beats (one idea each, 2–8 s) and give every beat the scene that SHOWS what
those words say. The plan below is only a starting idea from the variety planner: keep its scenes where they fit,
swap any that does not match its words (as many swaps as the story needs; the outro stays last).
- a thing, a person, an animal or a situation is named (balcony, pigeon, child, kite, drill, home, rain …) → \`icons\`
  (draw THAT object on the word that names it; \`mark\` yes / no for good / bad; \`link\` "vs" or "arrow" for two)
- a number → \`stats\` / \`gauge\` (counting on the spoken number) · a price → \`price\` · a guarantee → \`seal\`
- two things compared → \`compare\` · a myth → \`myth\` · a list → \`checklist\` · how it is done → \`steps\`
- cable / wire rope / SS 316 → \`rope\` (3D steel rope) · drilling, anchors, the opening → \`blueprint\` / \`lines\`
- time, years, before / after → \`timeline\` · a question people ask → \`chat\` · the punchline → \`statement\`
Every reel with 5+ scenes has at least one \`icons\` scene. The check warns when a counter has no spoken number, a
compare scene compares nothing, or an icon has no cue word. In the edit plan, say per scene what the viewer SEES.

Starting idea:
${plan}

All templates you can use (any of them, by meaning):
${cat.templates.filter((t) => !(mgOnly() && ["reveal", "gallery"].includes(t.id))).map((t) => `- **${t.id}**: ${t.use}\n  params: ${t.params}`).join("\n")}

${mgOnly() ? "" : `## Photos you can use (\`bg\`, \`photo\`, \`card\`, \`photos[]\`, \`thumb\`): least used recently first, prefer the top ones
${photosByUse(cat.photos).map((p) => `- \`${p.src}\`: ${p.shows}${p.uses ? ` (in ${p.uses} recent reel${p.uses > 1 ? "s" : ""})` : " (not used recently)"}`).join("\n")}
`}
${imagesBriefBlock(id)}

## Voice: write it so nobody can tell it is AI
${voiceBriefBlock(r)}

## Edit it like a real editor (not a template)
- **First 1.5 s:** movement + a sound + a question or number on screen. Never a still first frame.
- **Something changes every 1.5–3 s** (a new element, a cue, a punch-in, a colour change): that is what keeps people watching.
- **Sync points:** give every number, list item and key moment an \`at\` word (about one per 2–3 s). Motion, sound
  effects and caption accents all land on those words. More sync = more "edited" feel.
- **Key words:** mark 5–10 *words* in the voice: each gets a camera punch-in, an accent sound and the accent colour.
- **Big moments (1–3):** put an impact cue on the main reveal / proof (\`at.title\`, \`at.big\`, \`at.slam\`, \`at.stamp\`,
  \`at.busted\`, \`at.value\`). They get a reverse swell into the hit, a sub-bass boom, a camera shake, and the music
  dips just before the main one and comes back on it.
- **Camera:** \`"camera"\` in spec.json = \`calm\` (story, emotion, home), \`normal\`, or \`energetic\` (myth-busting, numbers, countdown).
- **Transitions by meaning** (\`scene.transition\`): \`whip\` change of topic · \`zoom\` into a detail / proof · \`leak\` warm,
  emotional moment · \`flash\` reveal · \`glitch\` myth / problem · \`iris\` focus on one thing · \`shutter\` photos ·
  \`sweep\` / \`slats\` neutral. At least 3 different ones per reel.
- **Grades by meaning** (\`params.grade\`): \`cinematic\` film look · \`fresh\` bright daytime · \`dramatic\` tension / problem ·
  \`sunset\` evening, family · \`warm\` \`golden\` \`cool\` \`vivid\` \`muted\` \`natural\` · \`mono\` / \`noir\` only as an accent.
- Captions use the recipe's style (${CAPTIONS.join(", ")}); keep it unless the style pack sets one.

## The look (owner, 4 Dec 2026): faceless motion graphics with effects, like the Top Grills website reels
- No face, no presenter, no photos: every scene is drawn motion graphics that keeps moving (punch-ins, pop-ins,
  counters, drawn lines, light sweeps, transitions). Learn from the reference reels (style packs \`site-reel-1\`,
  \`site-reel-5\` = the topgrills.in reels): one idea per scene, the key word as the hero, short text, clean frame.
- **3D only for the important words.** Hero words become real 3D letters by themselves: the hook title, the seal's big
  word, the gauge slam, the reveal words, ONE line per statement scene (the \`accent\` line, else the first), the rope's
  big label and the brand in the outro. Put the scene's single most important word there. Headings, list items,
  chips, stamps and captions stay flat (modern: blur into focus, gradient, soft shadow). Never ask for more 3D text.
- **Cables in 3D:** when the voice talks about the cable / wire rope / SS 316, use the \`rope\` scene (\`"photo": "none"\`):
  it shows a real 3D steel wire rope and a 3D close-up.
- **Captions, modern look:** the website-reel style is \`keyword-stack\` (small lead-in words, the *starred* key word
  huge in a gradient that blurs into focus, small trailing words). Star 1 word in every 3–5 words so most phrases have
  a hero word. Other modern styles: glow, cascade, highlight, bold-stroke, giant. Every caption word blurs into focus
  as it is spoken.
- Sound is designed automatically from your cues (ambience, swells, sub-bass, stereo whooshes, music drop): your job
  is to put the cues on the right words.

## What to write (in this folder)
1. **script.md** with three sections:
   - \`## Voice\`: ${B.language}, ${B.words[0]}–${B.words[1]} words (${B.secMin}–${B.secMax} s), one line per row, the hook in the first
     line = the payoff (a number, price or result, a *key word*) in the first 3 s, never a generic opener ("Kya aap …?", "Hello dosto"), key words in *stars*, numbers as ${B.numbersAs}${B.tone ? `. Tone: ${B.tone}` : ""}.
     **Hook = the reel's biggest proof, said first** (the strongest number, test or sight of the reel goes in line 1, not
     at 0:20). Hook shapes that score well (Creedom's suggestions for our reels): a surprising proof ("Yeh patli si wire
     *chaar sau tees* kilo uthaati hai"), a warning ("Balcony glass se band karne se pehle yeh dekho"), a stop line ("Patli
     grill wire lene se pehle uska *core* check karo"), a why-question with a fact in it ("Luxury flats glass hata ke
     invisible grill kyun lagwa rahe hain?"), a choice the viewer answers in their head ("*Do mm* ya *teen mm* wire?").
     **Body = named beats with proof on screen**: every claim gets a picture that proves it (a checklist, a number
     landing, a test), and the beats answer the buyer's objections (heat, rain, strength, cleaning, price) one by one.
     **Before the last line: one save / share line** ("Yeh video us dost ko bhejo jo naya ghar le raha hai" / "Save kar
     lo, grill lagwane se pehle kaam aayega"): sends are Instagram's strongest signal for reaching new people.
     ${B.lang === "gujarati" ? "Last line: the comment-keyword call to action (see the Gujarati guide below); phone, Instagram and website are on the last screen." : `Last line: ONE question viewers can answer in a comment, ending with "${B.cta}" (e.g. "Aapka shehar comment kijiye, rate bhejenge … aur visit kijiye ${B.cta}"). Keep the voice going over the end card: a silent contact screen loses the comments.`} Never use these words: ${B.banned.join(", ") || "(none listed)"}.
     **It must sound like a real person talking to one friend, not an ad being read** (see "Voice" below).
   - \`## Caption\`: the Instagram caption (2–6 short lines, emojis ok, searchable words in the first line${B.lang === "gujarati" ? "; in Gujarati, and repeat the comment keyword" : ""}).
   - \`## Hashtags\`: exactly 5 hashtags.
   - \`## YouTube title\`: one line, max 70 characters, ends with #shorts.
   - \`## YouTube tags\`: 8–12 search tags, comma-separated.
   - \`## Alt text\`: one plain sentence describing what the reel shows (for Instagram accessibility).
   - \`## Edit plan\` (write it BEFORE spec.json, think like a reel editor): one numbered line per scene:
     purpose (what the viewer should feel / learn) · grade · transition in · the sound moment · why this choice.
     Vary the edit with the story: open strong in the first 2 s, a contrast moment, proof, a calm close.
2. **spec.json**: copy the recipe fields (theme, captionStyle, transitions, music, format, hook, topic${r.style ? ", style" : ", fontPair, look"}), add \`"camera"\`, and write
   \`scenes\` from the plan. Each scene after the first needs \`cue\` = the first words of the line where it starts.
   For every number you write in words, add it to \`numbers\` (e.g. \`{ "say": "${B.lang === "gujarati" ? "પાંચસો" : "paanch sau"}", "show": "500" }\`) so captions show digits.${B.lang !== "hinglish" ? `
   Put \`"language": "${B.lang}"\` in spec.json.` : ""}
   Every \`at\` word must be spoken inside that scene. Last scene = outro.
   Colour per scene with \`params.grade\` (from your edit plan): natural, vivid, warm, golden, cool, muted, mono, noir,
   or "style" (the style pack's own grade). Without a grade a scene stays in colour. Black-and-white (mono / noir / a B&W
   style) only for at most a third of the scenes, where it means something (myth, "before", flashback); the outro
   always in colour.
3. Run \`node factory/run.mjs continue ${id} --pause-after-stills\`, look at every still in \`stills/\`, fix problems,
   then \`node factory/run.mjs continue ${id}\`.
`;
}

async function cmdQueue() {
  const files = fs.existsSync(F("queue")) ? fs.readdirSync(F("queue")).filter((f) => f.endsWith(".json")).sort() : [];
  for (const f of files) {
    const p = F("queue", f), job = readJson(p, {});
    if (job.status && job.status !== "queued") continue;
    if (job.type === "reel") {
      let res;
      try { res = cmdNewWith(job); }
      catch (e) { writeJson(p, { ...job, status: "failed", error: String(e.message ?? e).slice(0, 300), failedAt: now() }); throw e; }
      writeJson(p, { ...job, status: "needs-script", reel: res.reel, startedAt: now() });
      return { job: f, ...res };
    }
    if (job.type === "continue") {
      // the job stays until the run is over: a crash in the middle leaves it marked, not lost
      writeJson(p, { ...job, status: "running", startedAt: now() });
      let res;
      try { res = await cmdContinue(job.reel); }
      catch (e) { writeJson(p, { ...job, status: "failed", error: String(e.message ?? e).slice(0, 300), failedAt: now() }); throw e; }
      writeJson(p, { ...job, status: "done", doneAt: now() });
      return { job: f, ...res };
    }
    if (job.type === "fix") {
      // the fix is edited against today's rules: a clip reel's brief is written again first (effects, captions, music)
      if (readJson(path.join(reelDir(job.reel), "meta.json"), {}).kind === "clips") fs.writeFileSync(path.join(reelDir(job.reel), "brief.md"), clipBrief(job.reel));
      writeJson(p, { ...job, status: "needs-claude" }); setMeta(job.reel, { status: "changes-requested" }, job.note); return { job: f, type: "fix", reel: job.reel, note: job.note, status: "needs-claude" }; }
    if (job.type === "research") {
      const res = cmdResearch(job.query || undefined);
      writeJson(p, { ...job, status: "needs-claude", research: res.research, startedAt: now() });
      return { job: f, type: "research", ...res };
    }
    if (job.type === "style-clone") {
      const res = await cmdStyleAnalyze(job.style);
      writeJson(p, { ...job, status: res.status, startedAt: now() });
      return { job: f, type: "style-clone", ...res };
    }
  }
  return { status: "empty" };
}

// ------------------------------------------------------------------ nightly plan
/** Every step of a drama reel, for whichever AI runs the factory (factory/DRAMA.md). */
const dramaHow = (id) => `read factory/DRAMA.md (and factory/drama/LEARNED.md: what the owner's reference reels do) → write or fix factory/reels/${id}/drama.json + script.md → node factory/run.mjs drama check ${id} → drama draw ${id} (beats with a prompt; look at every picture) → drama clips ${id} (the chosen AI turns each picture into a moving shot; a refused one stays a living picture) → drama voice ${id} (read the acting notes and any line not heard as written; fix and run again) → drama stills ${id} (look at every still and stills/draft.mp4: faces never covered) → drama render ${id}`;
/** New reels are only made in the main run (runTime ± 1 h) once `frequency` days have passed: the date of that run. */
function nextMainRun(a, freqDays, state) {
  const [h, m] = String(a.runTime ?? "01:00").split(":").map(Number);
  const dueAt = (state.lastNewAt ? Date.parse(state.lastNewAt) : 0) + (freqDays - 0.25) * 864e5;
  const d = new Date(); d.setHours(h, m || 0, 0, 0);
  if (+d + 3600e3 < Date.now()) d.setDate(d.getDate() + 1);
  while (+d + 3600e3 < dueAt) d.setDate(d.getDate() + 1);
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}
/**
 * What a scheduled (nightly) run should do now, in order. Read-only. Respects the dashboard's Automation settings:
 * when automation is off, tasks is empty. At most one new reel per run, and only when no reel is still waiting for
 * a script or a voice (so reels don't pile up while the user hasn't recorded the last one).
 */
async function cmdPlan() {
  const s = settings(), a = s.automation ?? {};
  const state = readJson(F("runs", "state.json"), {});
  const freqDays = { daily: 1, "every-2-days": 2, "every-3-days": 3, weekly: 7 }[a.frequency] ?? 2;
  const daysSince = state.lastNewAt ? (Date.now() - Date.parse(state.lastNewAt)) / 864e5 : 99;
  const reels = fs.readdirSync(F("reels")).filter((d) => !d.startsWith("_")).map((d) => ({ id: d, ...readJson(path.join(reelDir(d), "meta.json"), {}) }));
  const by = (...st) => reels.filter((r) => st.includes(r.status)).map((r) => r.id);
  const jobs = fs.existsSync(F("queue")) ? fs.readdirSync(F("queue")).filter((f) => f.endsWith(".json")).sort().map((f) => ({ file: f, ...readJson(F("queue", f), {}) })) : [];
  const styles = fs.existsSync(F("styles")) ? fs.readdirSync(F("styles")).map((d) => ({ id: d, ...readJson(F("styles", d, "meta.json"), {}) })) : [];
  const out = { enabled: !!a.enabled, frequency: a.frequency, quality: a.quality, daysSinceLastNewReel: +daysSince.toFixed(1), waitingForVoice: by("needs-voice"), tasks: [] };
  // clip edits are the owner's own requests (uploaded in the dashboard): they run even while automation is paused
  const flowTasks = by("needs-flow-prompts").map((id) => ({ do: "write-flow-prompts", reel: id, how: `read factory/FLOW.md, then factory/reels/${id}/script.md + flow.json (lines) → write concept, cast, place and shots into flow.json → node factory/run.mjs flow-check ${id} until no errors (it writes flow-prompts.md and moves the reel to uploading)` }));
  const qcTasks = by("needs-qc").map((id) => ({ do: "check-flow-clips", reel: id, how: `read factory/reels/${id}/qc-request.md + every sheet in sheets/ → write qc.json → node factory/run.mjs flow-qc ${id} until ok → continue ${id}` }));
  // rendered reels waiting for the factory's own final check come first: they are nearly done (owner, 9 Dec 2026)
  const finalTasks = by("needs-final-check").map((id) => ({ do: "final-check", reel: id, round: reels.find((r) => r.id === id)?.selfCheck?.rounds ?? 1, how: `read factory/reels/${id}/final-check.md → open EVERY image it lists → write final-review.json → node factory/run.mjs final-check ${id} (pass: it exports the reel for the owner; fix: follow final-check.md, then approve-render ${id})` }));
  const clipTasks = [...finalTasks, ...flowTasks, ...qcTasks, ...by("clips-uploaded", "needs-edit").map((id) => ({ do: "edit-clips", reel: id, how: `continue ${id} (analyses the clips, writes brief.md, stops at needs-edit) → read brief.md + every sheet → write edit.json + script.md → validate → continue ${id} --pause-after-stills → review stills + draft → approve-render ${id}` }))];
  if (!a.enabled) { out.tasks = clipTasks; out.note = clipTasks.length ? "Automation is paused: only the clip edits the owner uploaded." : "Automation is paused in the dashboard: do nothing."; return out; }
  // only one scheduler may run the factory: the Claude app task, or the dashboard's own timer (never both)
  if (a.runner === "dashboard" && process.env.REEL_FACTORY_ENGINE !== "dashboard") {
    out.enabled = false; out.note = "The dashboard runs the schedule now (AI engine page): this run does nothing."; return out;
  }
  const rec = recover(); // crash / power cut leftovers (reels stuck in "rendering" go back to "stills ready")
  if (rec.recovered.length) { out.recovered = rec.recovered; for (const r of reels) if (rec.recovered.includes(r.id)) r.status = "stills-ready"; }
  const T = out.tasks;
  T.push(...clipTasks);
  // reels whose stills Claude approved: the dashboard renders them; if it isn't running, the scheduled run does
  const hb = readJson(F("runs", "engine", "heartbeat.json"), {});
  const dashboardUp = hb.at && Date.now() - Date.parse(hb.at) < 3 * 60e3;
  if (!dashboardUp) for (const id of by("render-queued")) T.push({ do: "render-reel", reel: id, how: `node factory/run.mjs continue ${id} (final render, 1–3 h: run it in the background and wait)` });
  for (const id of by("voice-received")) T.push({ do: "finish-reel", reel: id, how: `continue ${id} --pause-after-stills → review stills → continue ${id}` });
  for (const j of jobs.filter((j) => j.type === "continue" && (!j.status || j.status === "queued"))) if (!T.some((t) => t.reel === j.reel)) T.push({ do: "finish-reel", reel: j.reel, job: j.file, how: `continue ${j.reel} --pause-after-stills → review → continue` });
  for (const id of by("stills-ready")) T.push({ do: "review-stills-and-render", reel: id, how: `look at stills/, fix spec if needed, then continue ${id}` });
  for (const id of by("changes-requested")) T.push({ do: "fix-reel", reel: id, note: reels.find((r) => r.id === id)?.statusHistory?.at(-1)?.note ?? "" });
  // finished reels under the score target get one more round (scorecard.json + Creedom's card when there is one)
  { const sc = scoreCfg();
    for (const r of reels.filter((x) => x.status === "ready" && !["clips", "drama"].includes(x.kind) && (x.improveRounds ?? 0) < sc.improveRounds)) {
      const scores = [r.scorecard?.overall, r.creedom?.overall].filter((v) => typeof v === "number");
      if (scores.length && Math.min(...scores) < sc.target) T.push({ do: "improve-score", reel: r.id, score: Math.min(...scores), verdict: r.creedom?.verdict ?? r.scorecard?.verdict ?? "",
        how: `read factory/reels/${r.id}/scorecard.json (and creedom.json) → fix script.md / spec.json for every action item → node factory/run.mjs improve ${r.id} → continue ${r.id} --pause-after-stills → review stills → continue ${r.id}` });
    } }
  for (const id of by("failed", "invalid")) { const r = reels.find((x) => x.id === id), error = r?.error ?? r?.problems?.[0] ?? "";
    T.push(r?.kind === "drama" ? { do: "repair-drama", reel: id, error, how: `fix what "${error.slice(0, 120)}" asks (factory/DRAMA.md: drama.json, or delete that beat's picture / clip and draw it again), then ${dramaHow(id)}` } : { do: "repair-reel", reel: id, error }); }
  for (const j of jobs.filter((j) => j.type === "style-clone" && (!j.status || j.status === "queued"))) T.push({ do: "analyse-style", style: j.style, how: "node factory/run.mjs queue" });
  for (const st of styles.filter((x) => x.status === "needs-claude")) T.push({ do: "write-style-pack", style: st.id });
  for (const id of by("needs-script")) T.push({ do: "write-script", reel: id });
  for (const id of by("needs-drama", "drama-checked", "drama-voiced")) T.push({ do: "drama-reel", reel: id, how: dramaHow(id) });
  // topic research (last30days): queued from the dashboard, or every research.everyDays days in the main run
  const rc = researchCfg(), rlog = researchLog(), lastR = Math.max(0, ...rlog.runs.map((r) => Date.parse(r.at) || 0));
  const openR = fs.existsSync(F("research")) ? fs.readdirSync(F("research")).filter((d) => readJson(F("research", d, "request.json"), {}).status === "needs-claude") : [];
  for (const d of openR) T.push({ do: "research-topics", research: d, how: "reel-factory skill section 8: last30days brief → brief.md + topics.json → research-add " + d });
  const queuedResearch = jobs.find((j) => j.type === "research" && (!j.status || j.status === "queued"));
  if (!openR.length && queuedResearch) T.push({ do: "research-topics", job: queuedResearch.file, how: "node factory/run.mjs queue → reel-factory skill section 8" });
  const queuedReel = jobs.find((j) => j.type === "reel" && (!j.status || j.status === "queued"));
  // a drama still being made counts too: one new reel at a time (owner, 18 Dec 2026: every new reel is a drama)
  const pending = by("needs-script", "needs-voice", "needs-drama", "drama-checked", "drama-voiced").length + T.filter((t) => t.do === "write-script").length;
  // new reels only in the main (night) run: within 1 h of automation.runTime, or when forced
  const [rh, rm] = String(a.runTime ?? "01:00").split(":").map(Number), d0 = new Date(), mins = d0.getHours() * 60 + d0.getMinutes(), runMins = rh * 60 + (rm || 0);
  // the main run makes new reels; if it was missed (laptop asleep / off) the next run makes up for it once the reel
  // is overdue by half a day
  const overdue = daysSince >= freqDays + 0.25;
  const mainRun = flag("main-run") || overdue || Math.min(Math.abs(mins - runMins), 1440 - Math.abs(mins - runMins)) <= 60;
  out.catchUp = overdue && !flag("main-run");
  out.mainRun = mainRun;
  if (!openR.length && !queuedResearch && rc.enabled && mainRun && (Date.now() - lastR) / 864e5 >= rc.everyDays) T.push({ do: "research-topics", how: "node factory/run.mjs research → reel-factory skill section 8" });
  if (queuedReel && !pending) T.push({ do: "new-reel-from-queue", job: queuedReel.file, how: "node factory/run.mjs queue → write script + spec → continue (stops at needs-voice)" });
  // every new reel is a drama like the owner's seven reference reels (owner, 18 Dec 2026: "Drama every time"):
  // an acted story with an everyday object as the metaphor, made by whichever AI runs the factory (factory/DRAMA.md)
  else if (!pending && mainRun && daysSince >= freqDays - 0.25) T.push({ do: "new-reel", kind: "drama", how: `node factory/run.mjs drama-new (picks the next topic: buyer first, in season; --topic <id> to choose) → then, with the reel id it prints: ${dramaHow("<id>")}` });
  if (s.voice?.mode === "api") { const el = await elevenCredits(); out.elevenCreditsLeft = el?.left ?? null; }
  if (!T.length) out.note = pending ? `Waiting for you: record the voice for ${by("needs-voice").join(", ") || "the reel being written"}.` : `Nothing due. The next new reel is made at the ${a.runTime ?? "01:00"} run on ${nextMainRun(a, freqDays, state)}.`;
  return out;
}

// ------------------------------------------------------------------ Style Clone
function setStyleMeta(sid, patch) {
  const p = F("styles", sid, "meta.json"), m = readJson(p, { id: sid, createdAt: now() });
  Object.assign(m, patch, { updatedAt: now() });
  writeJson(p, m);
  return m;
}
/** Measure the reference video (factory/style/analyze.mjs); then Claude writes style.json (status needs-claude). */
async function cmdStyleAnalyze(sid) {
  const sdir = F("styles", sid);
  if (!sid || !fs.existsSync(sdir)) throw new Error(`no style "${sid}" in factory/styles`);
  const meta = readJson(path.join(sdir, "meta.json"), {});
  const video = meta.file ? path.join(ROOT, meta.file) : fs.readdirSync(sdir).map((f) => path.join(sdir, f)).find((f) => /^reference\.(mp4|mov|webm)$/i.test(path.basename(f)));
  if (!video || !fs.existsSync(video)) throw new Error(`style "${sid}" has no reference video`);
  setStyleMeta(sid, { status: "analysing" });
  const r = spawnSync("node", ["factory/style/analyze.mjs", video, sdir], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) { setStyleMeta(sid, { status: "failed", error: r.stderr.trim().split("\n").pop() }); return { style: sid, status: "failed", error: r.stderr.trim().split("\n").pop() }; }
  const a = readJson(path.join(sdir, "analysis.json"), {});
  setStyleMeta(sid, { status: "needs-claude", sound: soundSummary(a.sound), palette: a.color?.palette?.slice(0, 6).map((p) => p.hex), pacing: a.pacing?.feel, motion: a.motion?.feel, sheets: a.sheets?.map((s) => `factory/styles/${sid}/${s}`) });
  return { style: sid, status: "needs-claude", note: `${ai()}: read analysis.json + sheets/ + shots/, write style.json, then run style-preview`, analysis: `factory/styles/${sid}/analysis.json` };
}
/** One line for the dashboard: what the reference sounds like. */
function soundSummary(s) {
  if (!s) return null;
  const sfx = s.sfx ?? {};
  return [`${s.bpm} BPM`, s.feel, `music ${s.musicLevelDb} dB`, sfx.transitionSound && sfx.onCutsShare !== null ? `${sfx.transitionSound} on ${Math.round(sfx.onCutsShare * 100)}% of cuts` : null,
    sfx.accentSound ? `${sfx.accentSound} accents` : null, s.beatSync ? "cuts on the beat" : null].filter(Boolean).join(" · ");
}
/** (Re)measure a style pack's sound profile from its reference video → styles/<id>/sound.json. */
function cmdStyleSound(sid) {
  const sdir = F("styles", sid), meta = readJson(path.join(sdir, "meta.json"), {});
  const video = meta.file ? path.join(ROOT, meta.file) : fs.readdirSync(sdir).map((f) => path.join(sdir, f)).find((f) => /^reference\.(mp4|mov|webm)$/i.test(path.basename(f)));
  if (!video || !fs.existsSync(video)) throw new Error(`style "${sid}" has no reference video`);
  const cuts = readJson(path.join(sdir, "analysis.json"), {}).pacing?.cutTimes ?? [];
  const s = soundProfile(video, cuts);
  if (!s) throw new Error("the reference has no usable audio");
  writeJson(path.join(sdir, "sound.json"), s);
  setStyleMeta(sid, { sound: soundSummary(s) });
  return { style: sid, sound: soundSummary(s) };
}

/** Render preview stills of a style pack on an existing reel (its voice + spec), into factory/styles/<id>/preview/. */
async function cmdStylePreview(sid) {
  lock();
  const sdir = F("styles", sid);
  if (!fs.existsSync(path.join(sdir, "style.json"))) throw new Error(`style "${sid}" has no style.json yet`);
  const reels = fs.readdirSync(F("reels")).filter((d) => !d.startsWith("_") && fs.existsSync(path.join(reelDir(d), "alignment.json")) && fs.existsSync(path.join(reelDir(d), "spec.json")));
  const base = opt("reel") ?? reels.sort().reverse().find((d) => ["ready", "approved", "posted"].includes(readJson(path.join(reelDir(d), "meta.json"), {}).status));
  if (!base) throw new Error("no finished reel to preview the style on");
  const sid0 = null;
  log(sid0, `style preview of ${sid} on reel ${base}`);
  const r = await run(sid0, "node", ["scripts/mac_data.mjs", path.join("factory", "reels", base)]);
  if (r.code !== 0) throw new Error(`timing data failed: ${r.out.trim().split("\n").pop()}`);
  const spec = { ...readJson(path.join(reelDir(base), "spec.json")), style: sid };
  writeJson(path.join(ROOT, "motion-as-code", "data", "spec.json"), spec);
  fs.copyFileSync(path.join(sdir, "style.json"), path.join(ROOT, "motion-as-code", "data", "style.json"));
  const wins = sceneWindows(spec);
  const times = wins.map((w) => +Math.max(w.start + 0.8, w.end - 0.35).toFixed(2));
  const url = await ensureServer(sid0);
  const raw = path.join(sdir, "preview_raw");
  fs.rmSync(raw, { recursive: true, force: true });
  const rr = await run(sid0, BUN, ["scripts/render.ts", "stills", "--url", url, "--t", times.join(","), "--out", raw], { cwd: APP });
  if (rr.code !== 0 || /SCENE ERRORS/.test(rr.out)) throw new Error(`preview failed: ${(rr.out.split("SCENE ERRORS:")[1] ?? rr.out).trim().split("\n")[0]}`);
  const out = path.join(sdir, "preview");
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const files = fs.readdirSync(raw).filter((f) => f.endsWith(".png")).sort();
  const previews = files.map((f, i) => { const o = path.join(out, `${String(i + 1).padStart(2, "0")}-${wins[i]?.plate ?? "scene"}.jpg`); spawnSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(raw, f), "-vf", "scale=360:640", "-q:v", "4", o]); return `factory/styles/${sid}/preview/${path.basename(o)}`; });
  fs.rmSync(raw, { recursive: true, force: true });
  stopServer();
  const st = readJson(path.join(sdir, "style.json"), {});
  setStyleMeta(sid, { status: "ready", name: st.name ?? sid, previews, previewReel: base, summary: st.summary ?? "" });
  return { style: sid, status: "ready", previews };
}
function cmdNewWith(job) {
  if (job.topic) args.push("--topic", job.topic);
  if (job.style) args.push("--style", JSON.stringify(typeof job.style === "string" ? { style: job.style } : job.style));
  return cmdNew();
}

/**
 * Disk report and clean-up. Removable by the factory: master.mp4 + mix.wav of reels POSTED more than
 * settings.storage.keepMasterDays ago (default 14). Their Instagram / YouTube files and cover stay.
 * Other big folders are only listed (the owner decides). --apply deletes the removable files.
 */
function cmdCleanup() {
  const days = settings().storage?.keepMasterDays ?? 14;
  const removable = [];
  for (const d of fs.readdirSync(F("reels")).filter((x) => !x.startsWith("_"))) {
    const m = readJson(path.join(reelDir(d), "meta.json"), {});
    if (m.status !== "posted") continue;
    const postedAt = Date.parse([...(m.statusHistory ?? [])].reverse().find((h) => h.status === "posted")?.at ?? "");
    if (!postedAt || (Date.now() - postedAt) / 864e5 < days) continue;
    for (const f of ["master.mp4", "mix.wav"]) { const q = path.join(reelDir(d), f); if (fs.existsSync(q)) removable.push({ reel: d, file: `factory/reels/${d}/${f}`, bytes: fs.statSync(q).size }); }
  }
  const GB = (b) => +(b / 1e9).toFixed(2);
  if (flag("apply")) {
    lock();
    for (const it of removable) { fs.rmSync(path.join(ROOT, it.file), { force: true }); if (it.file.endsWith("master.mp4")) setMeta(it.reel, { masterRemoved: now() }); }
  }
  const other = [["motion-as-code/out", "old renders and test videos from the Motion-as-Code skill"], ["public/reels", "voice and media copies of the older Remotion reels"], ["exports", "older exported videos (the first reel's originals are here)"]]
    .map(([p, what]) => ({ folder: p, what, gb: GB(dirBytes(path.join(ROOT, p))) })).filter((x) => x.gb > 0.05);
  return { freeGB: +freeGB().toFixed(1), reelsGB: GB(dirBytes(F("reels"))), keepMasterDays: days, removable, removableGB: GB(removable.reduce((a, b) => a + b.bytes, 0)), applied: flag("apply"), otherFolders: other };
}

/** Re-make the exports of a rendered reel (e.g. after the logo changed). Keeps its status. */
async function cmdExport(id) {
  const dir = reelDir(id);
  if (!id || !fs.existsSync(path.join(dir, "master.mp4"))) throw new Error(`reel "${id}" has no master.mp4 (not rendered yet, or removed by a disk clean-up)`);
  lock();
  const meta = readJson(path.join(dir, "meta.json"), {});
  if (!meta.scenes && fs.existsSync(path.join(dir, "alignment.json"))) { // older reels: work out the scene times once
    const r = await run(id, "node", ["scripts/mac_data.mjs", path.join("factory", "reels", id)]);
    if (r.code === 0) try { setMeta(id, { scenes: sceneWindows(readJson(path.join(dir, "spec.json"), {})).map((w) => ({ plate: w.plate, start: +w.start.toFixed(2), end: +w.end.toFixed(2) })) }); } catch {}
  }
  await STAGE_FN.export(id);
  return { reel: id, status: readJson(path.join(dir, "meta.json"), {}).status, note: "exports re-made" };
}

/** Claude (dashboard mode) approves a reel's stills: the dashboard worker then runs the long final render itself. */
function cmdApproveRender(id) {
  if (!id || !fs.existsSync(reelDir(id))) throw new Error(`no reel "${id}" in factory/reels`);
  const m = readJson(path.join(reelDir(id), "meta.json"), {});
  if (m.status !== "stills-ready") throw new Error(`reel "${id}" is "${m.status}", not "stills-ready": run continue ${id} --pause-after-stills first`);
  if (!flag("skip-style-check")) { const g = styleCheck(id); if (!g.ok) return { reel: id, status: m.status, ok: false, note: "style check failed: fix the stills or style-review.json first", errors: g.errors, board: g.board }; }
  { const fc = faceCover(id, true); // the draft has the same cards, labels and captions as the final render
    if (fc.hits?.length) return { reel: id, status: m.status, ok: false, note: "something covers a face in the draft: fix edit.json, then continue --from stills --pause-after-stills", errors: fc.hits.map(faceHitText) };
    if (fc.error) log(id, `face check on the draft did not run: ${fc.error}`); }
  setMeta(id, { status: "render-queued", stage: "render" }, "Stills approved, final render queued for the dashboard worker");
  return { reel: id, status: "render-queued" };
}

function cmdStatus(id) {
  if (id) { const m = readJson(path.join(reelDir(id), "meta.json"), null); return m ? { reel: id, status: m.status, stage: m.stage, problems: m.problems, error: m.error } : { error: "no such reel" }; }
  const runs = fs.existsSync(F("runs")) ? fs.readdirSync(F("runs")).filter((f) => f.endsWith(".json")).sort().slice(-5).map((f) => readJson(F("runs", f), {})).map((r) => ({ reel: r.reel, status: r.status, note: r.note })) : [];
  return { current: readJson(F("runs", "current.json"), null), recent: runs };
}

// ------------------------------------------------------------------ topic research (last30days skill)
// Claude runs the last30days skill (installed as a Claude Code plugin) on a buyer search, then drafts new topics from
// what real people asked and complained about. They go into the topic bank switched OFF: the owner reads them in the
// dashboard (Topic bank, "research" chip) and switches on the good ones. Facts in scripts still come only from facts.json.
const RESEARCH_DEFAULTS = {
  enabled: true, everyDays: 7, maxTopics: 5,
  queries: [
    "invisible grill balcony safety India", "invisible grill problems rust and cost India", "balcony safety for kids high rise flats India",
    "pigeon problem balcony solution India", "safety net vs invisible grill balcony", "SS 316 vs SS 304 grill rust monsoon",
    "balcony grill design Ahmedabad flats", "window safety grill for high rise apartments India",
  ],
};
const researchCfg = () => ({ ...RESEARCH_DEFAULTS, ...(settings().research ?? {}) });
const researchLog = () => readJson(F("research", "log.json"), { runs: [] });

/** Start a research job: pick the search (the least recently searched one, or --query) and make its folder. */
function cmdResearch(q0) {
  const cfg = researchCfg(), log = researchLog();
  const last = (q) => Math.max(0, ...log.runs.filter((r) => r.query === q).map((r) => Date.parse(r.at) || 0));
  const query = (q0 ?? opt("query") ?? [...cfg.queries].sort((a, b) => last(a) - last(b))[0] ?? "").trim();
  if (!query) throw new Error("no search: pass --query \"...\" or add research.queries in factory/settings.json");
  const folder = `${today()}-${slug(query)}`, dir = F("research", folder);
  writeJson(path.join(dir, "request.json"), { query, maxTopics: cfg.maxTopics, createdAt: now(), status: "needs-claude" });
  return {
    research: folder, query, status: "needs-claude",
    how: [
      `Run the last30days skill on "${query}" (normal depth, --register creator, never read browser cookies, skip any setup questions).`,
      `Save its brief as factory/research/${folder}/brief.md.`,
      `Draft up to ${cfg.maxTopics} new buyer topics into factory/research/${folder}/topics.json (format: reel-factory skill, section 8).`,
      `node factory/run.mjs research-add ${folder}`,
    ],
  };
}

/** Check Claude's drafted topics and add the good ones to the topic bank, switched off for the owner to review. */
function cmdResearchAdd(folder) {
  const dir = F("research", folder ?? "");
  if (!folder || !fs.existsSync(path.join(dir, "request.json"))) throw new Error(`no research "${folder}" in factory/research (run: research)`);
  if (!fs.existsSync(path.join(dir, "brief.md"))) throw new Error(`factory/research/${folder}/brief.md is missing: save the last30days brief first`);
  const req = readJson(path.join(dir, "request.json"), {}), drafts = readJson(path.join(dir, "topics.json"), null);
  const list = Array.isArray(drafts) ? drafts : drafts?.topics;
  if (!Array.isArray(list)) throw new Error(`factory/research/${folder}/topics.json must be a list of topics (or { "topics": [...] })`);
  const tp = F("topics", "topics.json"), doc = readJson(tp, { topics: [] }), facts = brandFacts();
  const pick = (k) => facts.product?.[k] ?? facts.pricing?.[k] ?? facts.company?.[k] ?? facts[k];
  const cats = new Set(doc.topics.map((t) => t.category)), hooks = new Set([...doc.topics.map((t) => t.hook), ...HOOK_TYPES]);
  const banned = (facts.bannedWords ?? []).map((w) => String(w).toLowerCase());
  const seen = new Set(doc.topics.map((t) => bare(t.title)));
  const added = [], rejected = [];
  for (const d of list.slice(0, Math.max(1, req.maxTopics ?? 5))) {
    const why = [];
    const title = String(d?.title ?? "").trim(), angle = String(d?.angle ?? "").trim();
    if (!title || !angle) why.push("needs a title and an angle");
    if (!cats.has(d?.category)) why.push(`category must be one of the topic bank's: ${[...cats].join(" | ")}`);
    if (!hooks.has(d?.hook)) why.push(`hook must be one of: ${[...hooks].join(" | ")}`);
    const missing = (d?.facts ?? []).filter((k) => pick(k) === undefined);
    if (missing.length) why.push(`facts not in brand/facts.json: ${missing.join(", ")}`);
    const text = `${title} ${angle}`.toLowerCase(), hit = banned.find((w) => w && text.includes(w));
    if (hit) why.push(`uses a banned word: "${hit}"`);
    if (seen.has(bare(title))) why.push("the topic bank already has this title");
    const ev = (d?.evidence ?? []).filter((e) => /^https?:\/\//.test(String(e?.url ?? "")));
    if (!ev.length) why.push("needs at least one evidence link from the brief ({ url, said })");
    if (why.length) { rejected.push({ title: title || "(none)", why }); continue; }
    let tid = slug(title); while (doc.topics.some((t) => t.id === tid)) tid = `${slug(title).slice(0, 44)}-${Math.random().toString(36).slice(2, 6)}`;
    const t = {
      id: tid, category: d.category, title, angle, hook: d.hook, facts: d.facts ?? [], status: "off",
      ...(["story", "child", "buyer"].includes(d.group) ? { group: d.group } : {}),
      ...(d.language ? { language: d.language } : {}),
      source: { tool: "last30days", query: req.query, brief: `factory/research/${folder}/brief.md`, addedOn: today(), evidence: ev.slice(0, 4).map((e) => ({ url: e.url, said: String(e.said ?? "").slice(0, 240) })) },
    };
    doc.topics.push(t); seen.add(bare(title)); added.push({ id: tid, title });
  }
  if (added.length) writeJson(tp, doc);
  writeJson(path.join(dir, "request.json"), { ...req, status: "done", doneAt: now(), added: added.map((a) => a.id), rejected });
  const log = researchLog(); log.runs.push({ at: now(), query: req.query, folder, added: added.length }); writeJson(F("research", "log.json"), log);
  return { research: folder, status: rejected.length && !added.length ? "invalid" : "done", added, rejected,
    note: added.length ? `${added.length} topic(s) added switched off: the owner switches the good ones on in the dashboard (Topic bank).` : "Nothing added: fix topics.json and run research-add again." };
}

// ------------------------------------------------------------------ drama reels (factory/DRAMA.md)
/** A new drama reel: drama-new --topic <id> [--title "..."] → factory/reels/<date>-drama-<topic>/ waiting for drama.json. */
/**
 * The next topic for a drama (owner, 18 Dec 2026: every new reel is a drama): an unused topic in season, following
 * the topic mix (a buyer topic after a story / child reel: variety.mjs nextGroupRule). A drama acts its own voices,
 * so a topic needs no recording; one with a recording is still fine (its angle is the story's starting point).
 */
function pickDramaTopic() {
  const topics = readJson(F("topics", "topics.json"), { topics: [] }).topics;
  const used = new Set(fs.readdirSync(F("reels")).flatMap((d) => [readJson(path.join(reelDir(d), "recipe.json"), {}).topic, readJson(path.join(reelDir(d), "meta.json"), {}).topic, readJson(path.join(reelDir(d), "meta.json"), {}).request?.topic]).filter(Boolean));
  const cands = topics.filter((t) => inSeason(t) && t.status !== "off" && t.status !== "used" && !used.has(t.id));
  const must = nextGroupRule(recentGroups(topics));
  return (must && cands.find((t) => topicGroup(t) === must)) || cands[0] || null;
}
function cmdDramaNew() {
  const picked = !opt("topic") && !opt("title") ? pickDramaTopic() : null;
  const topic = opt("topic") ?? picked?.id, title = opt("title") ?? readJson(F("topics", "topics.json"), { topics: [] }).topics.find((t) => t.id === topic)?.title ?? topic;
  if (!topic && !title) throw new Error("no unused topic in season left: drama-new --topic <topic id> [--title \"...\"] (or add topics: research)");
  let rid = `${today()}-drama-${slug(topic ?? title)}`; for (let k = 2; fs.existsSync(reelDir(rid)); k++) rid = `${today()}-drama-${slug(topic ?? title)}-${k}`;
  fs.mkdirSync(path.join(reelDir(rid), "pictures"), { recursive: true });
  writeJson(path.join(reelDir(rid), "meta.json"), { id: rid, kind: "drama", topic: topic ?? null, title, createdAt: now(), stage: "drama",
    request: { note: "Drama reel (factory/DRAMA.md): an acted story with feelings in the voices. Write drama.json (concept, cast, one beat per spoken line, captions, the cable proof, the callback, the end ask) and script.md, then drama check → draw → voice → stills (look at every one) → render." } });
  setMeta(rid, { status: "needs-drama" }, `drama reel: ${ai()} writes drama.json (factory/DRAMA.md)`);
  return { reel: rid, status: "needs-drama", next: `write factory/reels/${rid}/drama.json + script.md, then node factory/run.mjs drama check ${rid}` };
}
/** drama check|draw|layers|clips|voice|stills|render|export <reel id or folder> [--draft] [--no-listen] */
async function cmdDrama() {
  const D = await import("../scripts/drama.mjs"), sub = process.argv[3], arg = process.argv[4];
  const d = arg ? (fs.existsSync(reelDir(arg)) ? reelDir(arg) : path.resolve(arg)) : null;
  if (!d || !fs.existsSync(path.join(d, "drama.json"))) throw new Error("usage: drama check|draw|layers|clips|voice|stills|render|export <reel id or folder with drama.json> [--draft] [--no-listen]");
  const rid = path.basename(d), isReel = readJson(path.join(d, "meta.json"), {}).kind === "drama", drama = readJson(path.join(d, "drama.json"), {});
  const check = () => D.validateDrama(drama, { dir: d, timing: D.dramaTiming(d) });
  if (sub === "check") { const { texts, ...r } = check(); if (isReel) setMeta(rid, { status: r.errors.length ? "invalid" : "drama-checked", stage: "drama", problems: r.errors }, r.errors.length ? r.errors[0] : "drama.json checked: make the voice"); return r; }
  if (sub === "draw") return D.dramaDraw(d);
  if (sub === "layers") return D.dramaLayers(d);
  if (sub === "clips") return D.dramaClips(d, { only: args.find((a) => /^--beat=/.test(a))?.slice(7) ?? null, redo: process.argv.includes("--redo") }); // Astra turns each picture into a moving shot
  if (sub === "voice") {
    const { errors } = check();
    if (errors.filter((e) => !/s with the acted voice|estimated before the voice/.test(e)).length) throw new Error(`fix drama.json first: ${errors.join(" · ")}`);
    const r = await D.dramaVoice(d, { listen: !process.argv.includes("--no-listen") });
    const after = D.validateDrama(drama, { dir: d, timing: D.dramaTiming(d) });
    r.problems = [...(r.claimProblems ?? []), ...(r.misheard ?? []).map((h) => `${h.key} not heard as written: "${h.heard}"`), ...after.errors];
    if (isReel) setMeta(rid, { status: r.problems.length ? "invalid" : "drama-voiced", stage: "drama", voice: { model: drama.model ?? "eleven_v3", cast: Object.fromEntries(Object.entries(drama.cast ?? {}).map(([k, v]) => [k, v.name ?? v.voice])) } }, r.problems.length ? r.problems[0] : `voice acted: ${r.seconds} s`);
    return r;
  }
  if (sub === "stills") return D.dramaStills(d);
  if (sub === "build") { const r = D.buildDrama(d); return { built: path.relative(ROOT, path.join(r.dir, "index.html")), seconds: r.plan.total }; }
  if (sub === "render" || sub === "export") {
    const draft = process.argv.includes("--draft");
    if (!draft) {
      const { errors } = check(), extra = [];
      if (!fs.existsSync(path.join(d, "voice.mp3"))) extra.push("no acted voice yet: drama voice first");
      if (isReel && !fs.existsSync(path.join(d, "script.md"))) extra.push("script.md is missing (## Caption, ## Hashtags, ## YouTube title, ## YouTube tags, ## Alt text)");
      if (errors.length || extra.length) { if (isReel) setMeta(rid, { status: "invalid", stage: "drama", problems: [...errors, ...extra] }, [...errors, ...extra][0]); throw new Error([...errors, ...extra].join(" · ")); }
      if (isReel) setMeta(rid, { problems: [] }); // the drama checks clean now: an earlier refusal no longer stands
    }
    let out = sub === "render" ? await D.renderDrama(d, { draft }) : { path: path.join(d, "drama.mp4") };
    if (isReel && !draft) { // drama.mp4 becomes the reel's master: the usual exports, post.md, then ready for the owner
      if (!fs.existsSync(out.path)) throw new Error("drama.mp4 is missing: drama render first");
      const secs = +(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out.path], { encoding: "utf8" }).stdout || 0);
      fs.copyFileSync(out.path, path.join(d, "master.mp4"));
      writeJson(path.join(d, "spec.json"), { kind: "drama", title: drama.title ?? readJson(path.join(d, "meta.json"), {}).title, music: out.music ?? readJson(path.join(d, "spec.json"), {}).music, language: drama.lang });
      setMeta(rid, { durationSec: +secs.toFixed(2), stage: "export" });
      await STAGE_FN.export(rid);
      // credits: the drama's own makers (export writes the clip / motion credits)
      const pm = path.join(d, "post.md"), cast = Object.values(drama.cast ?? {}).map((c) => c.name).filter(Boolean);
      if (fs.existsSync(pm)) fs.writeFileSync(pm, fs.readFileSync(pm, "utf8").replace(/## Credits\n[\s\S]*$/, (m) => `${m.split("\n").slice(0, 2).join("\n")}\nVoices: ElevenLabs eleven_v3, acted (${cast.join(", ")})\nPictures: drawn by AI or the owner's photos; motion graphics: HyperFrames (factory code); sound effects: Mixkit (free licence)\n`));
      await STAGE_FN.done(rid);
      // too still for the owner (the first two dramas measured 0.8–1.3 against the references' 1.5–5.7): not ready
      if (out.motion && !out.motion.ok) { const why = `too still: motion median ${out.motion.median}, strong ${Math.round(out.motion.strong * 100)} % (the references: at least ${out.motion.min.median} and ${out.motion.min.strong * 100} %): more camera moves, cuts, words and light (DRAMA.md, Living pictures)`; setMeta(rid, { status: "invalid", stage: "drama", problems: [why] }, why); }
      // lit like a stock photo, not like the references (graded and still too bright or burnt white): not ready
      if (out.look && !out.look.ok) { const why = `too bright and flat for the references' film light: ${out.look.bad.join(", ")} (graded and still over ${D.DRAMA_LOOK.maxBright} brightness or ${D.DRAMA_LOOK.maxLight * 100} % burnt white): drama draw again in low golden light (delete the picture and its clip), then render`; const m0 = readJson(path.join(d, "meta.json"), {}); setMeta(rid, { status: "invalid", stage: "drama", problems: [...(m0.status === "invalid" ? m0.problems ?? [] : []), why] }, why); }
      const m = readJson(path.join(d, "meta.json"), {});
      out = { ...out, status: m.status, files: m.files };
    }
    return out;
  }
  throw new Error("drama: check|draw|layers|clips|voice|stills|build|render|export");
}

// ------------------------------------------------------------------ main
const [cmd, id] = args;
try {
  let out;
  if (cmd === "new") out = cmdNew();
  else if (cmd === "continue") out = await cmdContinue(id);
  else if (cmd === "validate") { const kd = readJson(path.join(reelDir(id), "meta.json"), {}).kind; out = kd === "clips" ? validateClips(id) : kd === "drama" ? await import("../scripts/drama.mjs").then((D) => D.validateDrama(readJson(path.join(reelDir(id), "drama.json"), null), { dir: reelDir(id), timing: D.dramaTiming(reelDir(id)) })) : validate(id); if (out.errors.length) { console.log(JSON.stringify(out, null, 2)); process.exit(1); } }
  else if (cmd === "clips-new") out = cmdClipsNew();
  else if (cmd === "flow-plan") out = cmdFlowPlan();
  else if (cmd === "revoice") out = cmdRevoice(id);
  else if (cmd === "flow-auto") out = await cmdFlowAuto(id);
  else if (cmd === "flow-inbox") out = cmdFlowInbox(id);
  else if (cmd === "style-check") { out = styleCheck(id); if (!out.ok) { console.log(JSON.stringify(out, null, 2)); process.exit(1); } }
  else if (cmd === "flow-qc") { out = cmdFlowQc(id); if (!out.ok) { console.log(JSON.stringify(out, null, 2)); process.exit(1); } }
  else if (cmd === "flow-check") { out = cmdFlowCheck(id); if (!out.ok) { console.log(JSON.stringify(out, null, 2)); process.exit(1); } }
  else if (cmd === "queue") { lock(); out = await cmdQueue(); }
  else if (cmd === "status") out = cmdStatus(id);
  else if (cmd === "style-analyze") out = await cmdStyleAnalyze(id);
  else if (cmd === "style-preview") out = await cmdStylePreview(id);
  else if (cmd === "plan") out = await cmdPlan();
  else if (cmd === "approve-render") out = cmdApproveRender(id);
  else if (cmd === "final-check") { out = await cmdFinalCheck(id); if (out.ok === false && out.status === "needs-final-check") { console.log(JSON.stringify(out, null, 2)); process.exit(1); } }
  else if (cmd === "export") out = await cmdExport(id);
  else if (cmd === "improve") { // a finished reel under the score target goes round once more (planner task improve-score)
    if (!id || !fs.existsSync(reelDir(id))) throw new Error(`no reel "${id}" in factory/reels`);
    const m = readJson(path.join(reelDir(id), "meta.json"), {});
    if (["approved", "posted"].includes(m.status)) throw new Error(`reel "${id}" is ${m.status}: the owner decided, it is not re-made`);
    if (!["ready", "failed", "invalid"].includes(m.status)) throw new Error(`reel "${id}" is ${m.status}: only a finished (ready) or stopped reel is improved`);
    // Creedom scored the old video: it is kept as creedomBefore, so it doesn't ask for more rounds after the new render
    setMeta(id, { status: "improving", stage: "validate", improveRounds: (m.improveRounds ?? 0) + 1, scoreRounds: 0, ...(m.creedom ? { creedom: null, creedomBefore: m.creedom } : {}) }, `improving the score (${m.creedom?.overall ?? m.scorecard?.overall ?? "?"}/5)`);
    out = { reel: id, status: "improving", next: `node factory/run.mjs continue ${id} --pause-after-stills` };
  }
  else if (cmd === "creedom") { // record Creedom's analysis of this reel: factory/reels/<id>/creedom.json (the get_artifact result)
    if (!id || !fs.existsSync(reelDir(id))) throw new Error(`no reel "${id}" in factory/reels`);
    const raw = readJson(args[2] ? path.resolve(args[2]) : path.join(reelDir(id), "creedom.json"), null);
    if (!raw) throw new Error(`no creedom.json in factory/reels/${id} (save Creedom's get_artifact result there)`);
    let c = raw.content?.untrusted_text ?? raw.content ?? raw;
    if (typeof c === "string") c = JSON.parse(c);
    if (typeof c.overall_score !== "number") throw new Error("creedom.json has no overall_score: is it a reel analysis card?");
    const creedom = { overall: c.overall_score, label: c.overall_label ?? "", verdict: c.verdict ?? "", artifact: raw.id ?? null, at: now(),
      sections: (c.timeline ?? []).map((t) => ({ name: t.name, start: t.start, end: t.end, score: t.score, summary: t.summary ?? "", action: t.action ?? "" })),
      diagnostics: (c.diagnostics ?? []).map((d) => ({ name: d.parameter, score: d.score })), actions: c.action_items ?? [] };
    setMeta(id, { creedom });
    out = { reel: id, creedom: `${creedom.overall}/5 ${creedom.label}`, verdict: creedom.verdict };
  }
  else if (cmd === "score") { // score a finished reel again (e.g. after a re-export): factory/reels/<id>/scorecard.json
    if (!id || !fs.existsSync(reelDir(id))) throw new Error(`no reel "${id}" in factory/reels`);
    const card = scoreReel(reelDir(id), { targetLufs: settings().audio?.targetLufs });
    setMeta(id, { scorecard: scoreSummary(card) });
    out = { reel: id, score: card.overall_score, label: card.overall_label, verdict: card.verdict, sections: card.timeline.map((t) => `${t.name} ${t.score}/5`), comparison: card.version_comparison };
  }
  else if (cmd === "recover") out = recover();
  else if (cmd === "brief-preview") { // print the brief a new reel would get, without creating anything
    const topics = readJson(F("topics", "topics.json"), { topics: [] }).topics, t = topics.find((x) => x.id === opt("topic")) ?? topics[0];
    const sug = JSON.parse(spawnSync("node", ["scripts/variety.mjs", "suggest", "--seed", String(opt("seed", "1"))], { cwd: ROOT, encoding: "utf8" }).stdout);
    const language = t.language ?? opt("language", "hinglish"), vo = t.voiceover?.audio && t.voiceover.useAudio !== false ? t.voiceover : null;
    const vc = vo ? null : chooseVoice(`preview:${t.id}`, language);
    console.log(brief("preview", { ...sug, topic: t.id, topicTitle: t.title, angle: t.angle, category: t.category, hook: opt("hook") ?? t.hook, language, ...(vo ? { voiceover: vo } : {}), ...(vc ? { voice: { id: vc.id, name: vc.name, model: vc.model } } : {}) }, t)); process.exit(0);
  }
  else if (cmd === "clip-brief") { if (!id || !fs.existsSync(reelDir(id))) throw new Error("usage: clip-brief <reel id>"); fs.writeFileSync(path.join(reelDir(id ?? ""), "brief.md"), clipBrief(id)); out = { reel: id, brief: `factory/reels/${id}/brief.md` }; }
  else if (cmd === "style-sound") out = cmdStyleSound(id);
  else if (cmd === "cleanup") out = cmdCleanup();
  else if (cmd === "research") out = cmdResearch();
  else if (cmd === "research-add") out = cmdResearchAdd(id);
  else if (cmd === "drama-new") out = cmdDramaNew();
  else if (cmd === "drama") out = await cmdDrama();
  else { console.log("Usage: node factory/run.mjs new|continue <id>|validate <id>|queue|status [<id>]|research [--query \"...\"]|research-add <folder>|style-analyze <style>|style-preview <style> [--reel <id>]|plan|approve-render <id>|export <id>|score <id>|improve <id>|creedom <id>|drama-new --topic <id>|drama check|draw|layers|clips|voice|stills|render <id>|recover|cleanup [--apply]"); process.exit(2); }
  console.log(JSON.stringify(out, null, 2));
  process.exit(out?.status === "failed" || out?.status === "invalid" ? 1 : 0);
} catch (e) {
  console.error(`factory: ${e.message}`);
  stopServer();
  process.exit(1);
}
