// Motion cards in clip reels: edit.json "motion": [...] (factory/CLIPS.md, "Motion cards").
// The designs come from the Creator Motion 70 skill in .agents/skills/creator_motion_70 (77 animated cards: stats,
// counters, charts, quotes, notes, stamps, tickers, CTAs …, drawn with HTML + GSAP). This file checks a reel's
// motion cards (validateMotion, used by factory/run.mjs) and draws them as transparent PNG frames (renderMotion,
// used by scripts/clip_render.mjs, which lays them over the cut and mixes their sound effects).
// The skill's own Python renderer (render_motion.py) is not used: this draws the same pages with the factory's
// playwright-core and the Chrome / Edge already on the PC, so no extra Python packages are needed.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

export const MOTION_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".agents", "skills", "creator_motion_70");
const A = (...p) => path.join(MOTION_DIR, ...p);

let REG = null;
/** The 77 designs: { id: { id, meta: { category, name, desc, defaultSize: [w, h], defaultY, sfx, sfxCues }, defaults } } */
export function motionRegistry() {
  if (REG) return REG;
  try { REG = JSON.parse(fs.readFileSync(A("assets", "design_registry.json"), "utf8")); } catch { REG = {}; }
  return REG;
}

/** top_grills = the owner's palette (carbon, graphite, warm white, brushed steel, champagne gold): the default. */
export const MOTION_THEMES = ["top_grills", "luxury_noir", "clean_apple", "warm_editorial", "mint_ugc", "finance_pro", "sunset_pop", "lavender_soft", "neon_cyber"];
export const MOTION_DEFAULT_THEME = "top_grills";
/** Named heights (top edge, px on 1080x1920) inside Instagram's 4:5 feed crop (y 285–1635). */
export const MOTION_ZONES = { top_bar: 295, upper_card: 320, upper_headline_clear: 415, lower_card: 1120, bottom_banner: 1220, fullscreen: 0 };
/** Looks the owner retired for clip reels (no-checklist-card, 12 Dec 2026; the stepper that covered a face). */
export const MOTION_RETIRED = {
  DC06_checklist_ticks: "the ticked checklist card is retired (owner, 12 Dec 2026)",
  ML05_clean_roadmap_steps: "a step tracker, like the stepper card the owner retired (12 Dec 2026: it covered the main character's face)",
};
/** Cards that look like proof from other people (chats, comments, tweets, follower counts, a verified seal): only
 *  with real words from a real source, named in "source" (e.g. "customer WhatsApp, 3 Dec"). Never invented. */
export const MOTION_REAL_ONLY = ["SC01_whatsapp_chat_duo", "SC02_ig_dm_notification", "SC03_yt_subscribe_pill", "SC04_ig_comment_pop", "SC05_like_save_bar", "SC07_story_poll_card", "PE01_viral_tweet_highlight", "BC06_verified_trust_seal"];
/** Made for tech / AI creator reels: they rarely fit a grill brand. */
const OFF_TOPIC = /^(TC0\d|AI0[12467])_/;
/** Designs that pulse with the voice (they read the reel's loudness, frame by frame). */
const AUDIO_REACTIVE = /^(SM01|SM03|SM04|SM06|AI03|CN05)_/;

const COLOR_KEYS = /^(theme|accent|accentText|secondary|surface|textColor|bg|leftBg|rightBg|badgeBg|danger|stampColor|pinColor|accentBg|icon)$/;
/** Every word a card shows (for the banned-word and fresh-word checks). */
export function motionTexts(m) {
  const out = [];
  const walk = (v, k = "") => {
    if (typeof v === "string") { if (!COLOR_KEYS.test(k) && !/^#[0-9a-f]{3,8}$/i.test(v)) out.push(v); }
    else if (typeof v === "number") { if (!/At$|^(from|digits|progress|step|total|startSec|endSec|val|peak|pct[AB]|percent)$/.test(k)) out.push(String(v)); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === "object") for (const [kk, vv] of Object.entries(v)) walk(vv, kk);
  };
  walk(m?.props ?? {});
  return out;
}

/** Numbers a card shows (the rest — from, digits, progress, …At — only steer the animation). */
const SHOWN_NUMBERS = new Set(["to", "percent", "likes", "comments", "shares", "saves", "pctA", "pctB", "startSec"]);
/** The design's sample words a card would still show (every text, list and shown number the edit leaves unset):
 *  [[key, sample]]. A reel never shows the skill's sample copy ("Copy-Paste AI Prompts", "1480+ reels"). */
export function motionSamples(m) {
  const d = motionRegistry()[m?.design]?.defaults ?? {}, p = m?.props ?? {}, out = [];
  for (const [k, v] of Object.entries(d)) {
    if (p[k] !== undefined || COLOR_KEYS.test(k) || k === "direction") continue;
    if ((typeof v === "string" && !/^#[0-9a-f]{3,8}$/i.test(v)) || Array.isArray(v) || (typeof v === "number" && SHOWN_NUMBERS.has(k))) out.push([k, typeof v === "string" || typeof v === "number" ? v : JSON.stringify(v).slice(0, 40)]);
  }
  return out;
}

/** Where a card sits: { w, h, x, y } in px on 1080x1920 (x = left edge). */
export function motionBox(m) {
  const meta = motionRegistry()[m?.design]?.meta ?? {};
  const [dw, dh] = meta.defaultSize ?? [1080, 380];
  const w = Math.round(+m?.width || dw), h = Math.round(+m?.height || dh);
  const y = Number.isFinite(+m?.y) && m?.y !== null && m?.y !== undefined ? Math.round(+m.y) : (m?.zone in MOTION_ZONES ? MOTION_ZONES[m.zone] : Math.round(meta.defaultY ?? 405));
  const x = Number.isFinite(+m?.x) && m?.x !== null && m?.x !== undefined ? Math.round(+m.x <= 1 ? +m.x * 1080 - w / 2 : +m.x) : Math.round((1080 - w) / 2);
  return { w, h, x, y };
}

/** Check a reel's "motion" list. Returns { errors, warnings, kinds: [category per card], texts: [every word] }. */
export function validateMotion(list) {
  const errors = [], warnings = [], kinds = [], texts = [];
  if (list === undefined || list === null) return { errors, warnings, kinds, texts };
  if (!Array.isArray(list)) return { errors: ['"motion" must be a list of cards'], warnings, kinds, texts };
  const reg = motionRegistry();
  if (!Object.keys(reg).length) return { errors: [`the motion cards are not installed (${path.relative(process.cwd(), MOTION_DIR)} is missing)`], warnings, kinds, texts };
  const spans = [];
  list.forEach((m, k) => {
    const n = `motion card ${k + 1}${m?.design ? ` (${m.design})` : ""}`;
    if (!m || typeof m !== "object") { errors.push(`motion card ${k + 1}: must be an object`); return; }
    const d = reg[m.design];
    if (!d) { errors.push(`${n}: unknown design (pick an ID from .agents/skills/creator_motion_70/references/catalog.md)`); return; }
    if (MOTION_RETIRED[m.design]) errors.push(`${n}: ${MOTION_RETIRED[m.design]}: pick another card`);
    if (MOTION_REAL_ONLY.includes(m.design) && !String(m.source ?? "").trim()) errors.push(`${n}: looks like proof from other people (a chat, comment, count or seal): only real words, and say where they came from in "source"; never invent them`);
    if (OFF_TOPIC.test(m.design)) warnings.push(`${n}: made for tech / AI reels, it rarely fits a grill reel`);
    if (m.theme !== undefined && !MOTION_THEMES.includes(m.theme)) errors.push(`${n}: theme must be ${MOTION_THEMES.join(", ")}`);
    if (m.zone !== undefined && !(m.zone in MOTION_ZONES)) errors.push(`${n}: zone must be ${Object.keys(MOTION_ZONES).join(", ")}`);
    if (m.at === undefined && m.say === undefined) errors.push(`${n}: needs "at" (reel seconds) or "say" (the spoken words it lands on)`);
    if (m.at !== undefined && !(typeof m.at === "number" && m.at >= 0)) errors.push(`${n}: "at" must be seconds in the reel`);
    if (m.props !== undefined && (typeof m.props !== "object" || Array.isArray(m.props))) errors.push(`${n}: "props" must be an object (keys from the catalog)`);
    else { const left = motionSamples(m); if (left.length) errors.push(`${n}: would show the design's sample words: ${left.map(([k, v]) => `${k} "${v}"`).join(", ")}: set each in "props" (or "" to leave it out)`); }
    if (m.sfx !== undefined && m.sfx !== false && typeof m.sfx !== "string" && !Array.isArray(m.sfx)) errors.push(`${n}: "sfx" is false, a file from the skill's assets/sfx, or a list of { offset, file, gain_db }`);
    for (const f of typeof m.sfx === "string" ? [m.sfx] : Array.isArray(m.sfx) ? m.sfx.map((c) => c?.file) : []) if (f && !fs.existsSync(A("assets", "sfx", f))) errors.push(`${n}: sound "${f}" is not in the skill's assets/sfx`);
    const dur = typeof m.until === "number" && typeof m.at === "number" ? m.until - m.at : +(m.dur ?? 3);
    if (!(dur >= 0.8 && dur <= 8)) errors.push(`${n}: on screen ${Number.isFinite(dur) ? dur.toFixed(1) : "?"} s: keep a card 0.8–8 s (until − at, or "dur")`);
    const b = motionBox(m);
    const full = b.w >= 1080 && b.h >= 1900;
    if (!full && (b.y < 285 || b.y + b.h > 1635)) warnings.push(`${n}: y ${b.y}–${b.y + b.h} leaves Instagram's 4:5 feed crop (285–1635): use a zone`);
    if (!full && b.y < 260) warnings.push(`${n}: the top-right corner holds the logo: keep the card below y 260`);
    texts.push(...motionTexts(m));
    kinds.push(d.meta?.category ?? "motion");
    if (typeof m.at === "number") spans.push({ k, a: m.at, b: m.at + (Number.isFinite(dur) ? dur : 3), y0: full ? 0 : b.y, y1: full ? 1920 : b.y + b.h });
  });
  for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length; j++) {
    const p = spans[i], q = spans[j];
    if (p.a < q.b && q.a < p.b && p.y0 < q.y1 && q.y0 < p.y1) errors.push(`motion cards ${p.k + 1} and ${q.k + 1} are on screen together in the same place: move one in time or to another zone`);
  }
  if (list.length > 8) errors.push(`${list.length} motion cards: use at most 8 a reel, on the key moments`);
  return { errors, warnings, kinds, texts };
}

/** The look's colours on the designs that hard-code lime / pink defaults (the theme does not reach those). */
const BRAND_SWAP = { "#D4FF00": "#C5A572", "#FF5E8A": "#87969F", "#FFE548": "#C5A572", "#FEF08A": "#F2EFE9", "#FF3B5C": "#E05A47" };
export function themedProps(m, theme) {
  const d = motionRegistry()[m.design] ?? {};
  const props = { ...(m.props ?? {}), theme };
  if (theme === "top_grills") for (const [k, v] of Object.entries(d.defaults ?? {})) {
    if (props[k] === undefined && typeof v === "string" && BRAND_SWAP[v.toUpperCase()]) props[k] = BRAND_SWAP[v.toUpperCase()];
  }
  return props;
}

function fontMap() {
  const f = (n) => A("assets", "fonts", n);
  const pick = (...n) => n.map(f).find((p) => fs.existsSync(p));
  const m = { PopBlack: pick("Poppins-Black.ttf"), PopBold: pick("Poppins-Bold.ttf", "Outfit-Bold.ttf"), PopMed: pick("Poppins-Medium.ttf", "Outfit-Medium.ttf"),
    Anton: pick("Anton-Regular.ttf", "ArchivoBlack-Regular.ttf"), Archivo: pick("ArchivoBlack-Regular.ttf"), Montserrat: pick("Montserrat-Variable.ttf"),
    Outfit: pick("Outfit-ExtraBold.ttf", "Outfit-Bold.ttf"), Kalam: pick("Kalam-Bold.ttf"), Rubik: pick("Rubik-Variable.ttf"), Rozha: pick("RozhaOne-Regular.ttf") };
  return Object.fromEntries(Object.entries(m).filter(([, p]) => p).map(([k, p]) => [k, pathToFileURL(p).href]));
}

/** A headless browser: playwright's own Chromium, else the PC's Chrome or Edge (they draw the same pages). `args`: extra
 *  Chrome switches (the 3D layer, scripts/three_layer.mjs, asks for WebGL on the graphics card). */
export async function launch(args = []) {
  const { chromium } = await import("playwright-core");
  const tries = [{}, { channel: "chrome" }, { channel: "msedge" }];
  const pw = path.join(process.env.LOCALAPPDATA ?? path.join(process.env.HOME ?? "", ".cache"), "ms-playwright");
  try { for (const d of fs.readdirSync(pw).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) for (const exe of ["chrome-win64/chrome.exe", "chrome-win/chrome.exe", "chrome-linux/chrome", "chrome-linux64/chrome"]) if (fs.existsSync(path.join(pw, d, exe))) tries.push({ executablePath: path.join(pw, d, exe) }); } catch {}
  let last;
  for (const o of tries) { try { return await chromium.launch({ headless: true, ...(args.length ? { args } : {}), ...o }); } catch (e) { last = e; } }
  throw new Error(`no browser for the motion cards (tried playwright's Chromium, Chrome, Edge): ${String(last?.message ?? last).split("\n")[0]}`);
}

/** The voice's loudness per reel frame, 0..1 (for the cards that pulse with the voice). */
export function loudnessEnvelope(audioFile, { fps = 30, offset = 0, total = 0 } = {}) {
  if (!audioFile || !fs.existsSync(audioFile)) return null;
  const sr = 16000, r = spawnSync("ffmpeg", ["-v", "error", "-i", audioFile, "-vn", "-ac", "1", "-ar", String(sr), "-f", "s16le", "pipe:1"], { maxBuffer: 1 << 28 });
  if (r.status !== 0 || !r.stdout?.length) return null;
  const pcm = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength >> 1), hop = Math.round(sr / fps);
  const n = Math.max(1, Math.ceil(total * fps) || Math.ceil(pcm.length / hop) + Math.ceil(offset * fps)), rms = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s0 = Math.round((i / fps - offset) * sr); if (s0 < 0 || s0 >= pcm.length) continue;
    let acc = 0, c = 0; for (let j = s0; j < Math.min(pcm.length, s0 + hop); j++) { const v = pcm[j] / 32768; acc += v * v; c++; }
    rms[i] = c ? Math.sqrt(acc / c) : 0;
  }
  const sorted = [...rms].sort((a, b) => a - b), peak = Math.max(1e-4, sorted[Math.floor(sorted.length * 0.97)] ?? 1e-4);
  const out = []; let cur = 0;
  for (const v of rms) { const x = Math.min(1, v / peak); cur = x > cur ? x : cur * 0.72 + x * 0.28; out.push(+cur.toFixed(4)); }
  return out;
}

/**
 * Draw the cards. cards: [{ id, design, a, b, theme, props, x, y, zone, width, height, sfx }] with a/b in reel seconds.
 * W = render width (1080, or 540 for the draft: the frames are drawn at that scale). Writes <outDir>/<id>/f_0001.png …
 * Returns [{ id, design, a, b, x, y, w, h (px at W), dir, frames, cues: [{ t (reel s), file, gainDb }] }].
 */
export async function renderMotion(cards, { W = 1080, fps = 30, outDir, envelope = null, log = () => {} } = {}) {
  if (!cards.length) return [];
  const K = W / 1080, reg = motionRegistry(), out = [];
  fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 380 }, deviceScaleFactor: K });
    await page.goto(pathToFileURL(A("scripts", "templates", "engine.html")).href, { waitUntil: "load" });
    const gsap = A("assets", "vendor", "gsap.min.js");
    await page.evaluate(([fm, gs]) => window.initEnvironment(fm, gs), [fontMap(), fs.existsSync(gsap) ? pathToFileURL(gsap).href : null]);
    for (const c of cards) {
      const meta = reg[c.design]?.meta ?? {}, box = motionBox(c), dur = Math.max(0.2, c.b - c.a), n = Math.max(1, Math.round(dur * fps));
      await page.setViewportSize({ width: box.w, height: box.h });
      await page.evaluate(([id, p]) => window.mountBeat(id, p), [c.design, themedProps(c, c.theme ?? MOTION_DEFAULT_THEME)]);
      const dir = path.join(outDir, c.id); fs.mkdirSync(dir, { recursive: true });
      const reactive = AUDIO_REACTIVE.test(c.design) && envelope;
      for (let f = 0; f < n; f++) {
        const t = f / fps, lvl = reactive ? envelope[Math.min(envelope.length - 1, Math.round((c.a + t) * fps))] : null;
        await page.evaluate(([t, d, l]) => window.renderAt(t, d, l), [t, dur, lvl]);
        await page.screenshot({ path: path.join(dir, `f_${String(f + 1).padStart(4, "0")}.png`), omitBackground: true });
      }
      // sound: the card's own cues ("sfx": false = none), else the design's paired effect(s)
      const raw = c.sfx === false ? [] : typeof c.sfx === "string" ? [{ offset: 0, file: c.sfx }] : Array.isArray(c.sfx) ? c.sfx : meta.sfxCues ?? (meta.sfx ? [{ offset: 0, file: meta.sfx }] : []);
      const cues = raw.map((q) => ({ t: c.a + (+q.offset || 0), file: A("assets", "sfx", q.file), gainDb: +(q.gain_db ?? c.sfxGainDb ?? -10) })).filter((q) => q.t <= c.b && fs.existsSync(q.file));
      out.push({ id: c.id, design: c.design, a: c.a, b: c.b, x: Math.round(box.x * K), y: Math.round(box.y * K), w: Math.round(box.w * K), h: Math.round(box.h * K), dir, frames: n, cues });
      log(`motion card ${c.id}: ${c.design} ${c.a.toFixed(2)}–${c.b.toFixed(2)} s, ${n} frames at y=${box.y}${reactive ? ", follows the voice" : ""}`);
    }
  } finally { await browser.close(); }
  return out;
}
