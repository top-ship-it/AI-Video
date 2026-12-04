// Usage (from D:\AI Video):
//   node scripts/variety.mjs suggest [--seed N]      → a fresh recipe (JSON): the least-used topic, theme, caption style,
//                                                      transitions, music, format, hook and a scene plan
//   node scripts/variety.mjs check <spec.json>        → overlap with recent reels; exit code 1 if too similar
// Rules come from factory/settings.json → variety: topicCooldownDays, maxOverlapWithRecent, recentWindow.
// A reel's "ingredients" = theme, caption style, music, format, hook, each transition used and each scene template
// used. Overlap between two reels = shared ingredients / all ingredients (Jaccard).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// absolute, so it also works when imported by factory/run.mjs from another folder
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "factory");
const settings = JSON.parse(fs.readFileSync(path.join(ROOT, "settings.json"), "utf8"));
const V = { topicCooldownDays: 30, maxOverlapWithRecent: 0.5, recentWindow: 14, ...(settings.variety ?? {}) };

export const THEMES = ["ink-signal", "royal-gold", "blueprint", "crimson", "emerald", "violet-neon"];
export const CAPTIONS = ["orange-tile", "glass-pill", "underline", "giant", "typewriter", "glow", "bold-stroke", "highlight", "cascade", "keyword-stack"];
export const TRANSITIONS = ["sweep", "iris", "slats", "flash", "glitch", "shutter", "whip", "zoom", "leak"];
export const FORMATS = ["explainer", "myth-fact", "tips", "countdown", "compare", "story", "process", "qa"];
// Scene plans per format (template names). The script writer fills texts and cue words.
export const PLANS = {
  explainer: ["hook", "blueprint", "rope", "gauge", "lines", "reveal", "cards", "outro"],
  "myth-fact": ["statement", "myth", "stats", "compare", "gallery", "outro"],
  tips: ["statement", "checklist", "stats", "cards", "reveal", "outro"],
  countdown: ["hook", "stats", "gauge", "timeline", "seal", "outro"],
  compare: ["statement", "compare", "rope", "stats", "reveal", "outro"],
  story: ["statement", "gallery", "chat", "steps", "seal", "outro"],
  process: ["hook", "steps", "blueprint", "lines", "timeline", "outro"],
  qa: ["chat", "statement", "stats", "checklist", "price", "outro"], // "hubs" not in rotation (needs a real city list)
};
// Font pairs (files in motion-as-code/app/public/fonts/extra). "base" = the engine's own Archivo.
const fp = (family, file, extra = {}) => ({ family, file, ...extra });
export const FONT_PAIRS = {
  base: null,
  "unbounded-caps": { caption: fp("Unbounded", "Unbounded-VF.ttf", { upper: true }) }, // the caption look you approved (Unbounded caps)
  "bebas-inter": { display: fp("Bebas Neue", "BebasNeue-Regular.ttf", { upper: true, tracking: 1 }), caption: fp("Inter", "Inter-VF.ttf") },
  "anton-poppins": { display: fp("Anton", "Anton-Regular.ttf", { upper: true }), caption: fp("Poppins", "Poppins-ExtraBold.ttf") },
  "playfair-montserrat": { display: fp("Playfair Display", "PlayfairDisplay-VF.ttf"), caption: fp("Montserrat", "Montserrat-VF.ttf") },
  "oswald-montserrat": { display: fp("Oswald", "Oswald-VF.ttf", { upper: true }), caption: fp("Montserrat", "Montserrat-VF.ttf") },
  "grotesk": { display: fp("Space Grotesk", "SpaceGrotesk-VF.ttf"), caption: fp("Space Grotesk", "SpaceGrotesk-VF.ttf") },
  "syne-inter": { display: fp("Syne", "Syne-VF.ttf"), caption: fp("Inter", "Inter-VF.ttf") },
  "bricolage-inter": { display: fp("Bricolage Grotesque", "BricolageGrotesque-VF.ttf"), caption: fp("Inter", "Inter-VF.ttf") },
  "archivo-black": { display: fp("Archivo Black", "ArchivoBlack-Regular.ttf", { upper: true }), caption: fp("Poppins", "Poppins-Bold.ttf") },
};
// Looks (photo grade + post effects), from the references you gave: clean, film grain, warm gold, cinematic, B&W, glow, punchy.
export const LOOKS = {
  clean: { look: {} },
  film: { look: { grain: 0.07, vignette: 0.4 } },
  warm: { look: { photoFilter: "sepia(0.15) saturate(1.15) contrast(1.05)", grain: 0.04, bloom: 0.45 } },
  cinematic: { look: { photoFilter: "contrast(1.12) saturate(0.92)", vignette: 0.5, halation: 0.2, grain: 0.05 } },
  mono: { look: { photoFilter: "grayscale(1) contrast(1.15) brightness(1.05)", grain: 0.08, vignette: 0.45, photoDark: 0.8 } },
  glow: { look: { bloom: 0.7, halation: 0.3 } },
  punchy: { look: { ca: 1.2, bloom: 0.5 }, punch: 0.09 },
};
/**
 * The library track closest to a style pack's sound profile (factory/styles/<id>/sound.json): tempo (half / double
 * tempo counts as a match) and energy; among equally close tracks the least used one. null without a profile.
 */
export function musicFor(styleId, tracks, mUse = {}) {
  let prof = null; try { prof = JSON.parse(fs.readFileSync(path.join(ROOT, "styles", styleId, "sound.json"), "utf8")); } catch {}
  if (!prof?.bpm) return null;
  const tempoGap = (b) => Math.min(...[b, b * 2, b / 2].map((x) => Math.abs(x - prof.bpm) / prof.bpm));
  // close in sound, but a track used recently loses to the next-closest one (so a style pack doesn't pin one song)
  const score = (t) => (t.sound ? tempoGap(t.sound.bpm) + Math.abs((t.sound.energy ?? 0.5) - (prof.energy ?? 0.5)) : 9) + 0.3 * (mUse[path.basename(t.file)] ?? 0);
  return tracks.slice().sort((a, b) => score(a) - score(b))[0] ?? null;
}
/** How many of the recent reels (motion reels and clip edits) used each music file, by file name. */
export function musicUse(window = V.recentWindow) {
  const dir = path.join(ROOT, "reels"), u = {};
  const rj = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  for (const d of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => !x.startsWith("_")).sort().reverse().slice(0, window) : []) {
    const m = rj(path.join(dir, d, "edit.json"))?.music ?? rj(path.join(dir, d, "spec.json"))?.music;
    if (m) u[path.basename(m)] = (u[path.basename(m)] ?? 0) + 1;
  }
  return u;
}
/** Style packs made with Style Clone that are ready to use. */
export function stylePacks() {
  const d = path.join(ROOT, "styles");
  return fs.existsSync(d) ? fs.readdirSync(d).filter((x) => fs.existsSync(path.join(d, x, "style.json")) && JSON.parse(fs.readFileSync(path.join(d, x, "meta.json"), "utf8")).status === "ready") : [];
}
const HOOK_FOR_TOPIC = { question: "hook", number: "stats", myth: "myth", "stop-scroll": "statement", story: "statement", list: "checklist" };

function recentSpecs() {
  const dir = path.join(ROOT, "reels");
  return fs.readdirSync(dir).filter((d) => !d.startsWith("_") && fs.existsSync(path.join(dir, d, "spec.json")))
    .map((d) => ({ id: d, spec: JSON.parse(fs.readFileSync(path.join(dir, d, "spec.json"), "utf8")), meta: fs.existsSync(path.join(dir, d, "meta.json")) ? JSON.parse(fs.readFileSync(path.join(dir, d, "meta.json"), "utf8")) : {} }))
    .filter((r) => r.meta.status !== "rejected" && r.meta.kind !== "clips" && Array.isArray(r.spec.scenes)) // clip edits have no scenes / recipe
    .sort((a, b) => b.id.localeCompare(a.id))
    .slice(0, V.recentWindow);
}
function transitionsOf(spec) {
  return spec.scenes.map((s, i) => s.transition ?? (spec.transitions?.length ? spec.transitions[i % spec.transitions.length] : "sweep"));
}
export function ingredients(spec) {
  const set = new Set([`theme:${typeof spec.theme === "string" ? spec.theme : "custom"}`, `caption:${spec.captionStyle ?? "orange-tile"}`,
    `music:${path.basename(spec.music ?? "")}`, `format:${spec.format ?? ""}`, `hook:${spec.hook ?? ""}`]);
  for (const t of transitionsOf(spec)) set.add(`transition:${t}`);
  for (const s of spec.scenes) set.add(`plate:${s.plate}`);
  if (spec.style) set.add(`style:${spec.style}`);
  else { set.add(`font:${spec.fontPair ?? "base"}`); set.add(`look:${typeof spec.look === "string" ? spec.look : "clean"}`); }
  return set;
}
const jaccard = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };

/** Count how often each value was used in the recent window (more recent = heavier). */
function usage(recent, get) {
  const m = {};
  recent.forEach((r, i) => { for (const v of [].concat(get(r.spec))) m[v] = (m[v] ?? 0) + (V.recentWindow - i); });
  return m;
}
function rng(seed) {
  let s = Math.imul(seed >>> 0 ^ 0x9e3779b9, 2654435761) >>> 0; // mix small seeds
  return () => { s = (s + 0x6d2b79f5) >>> 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32; };
}
const leastUsed = (options, use, rand) => {
  const min = Math.min(...options.map((o) => use[o] ?? 0));
  const best = options.filter((o) => (use[o] ?? 0) === min);
  return best[Math.floor(rand() * best.length)];
};

export function suggest(seed = Date.now(), lang = null) {
  const rand = rng(seed);
  const recent = recentSpecs();
  const topicsDoc = JSON.parse(fs.readFileSync(path.join(ROOT, "topics", "topics.json"), "utf8"));
  const music = JSON.parse(fs.readFileSync(path.join(ROOT, "music", "library.json"), "utf8")).tracks.filter((t) => t.enabled !== false && fs.existsSync(path.join(ROOT, "..", t.file)));
  const now = Date.now();
  // a topic with a language (e.g. the owner's Gujarati voiceovers) only goes to reels in that language
  const fresh = topicsDoc.topics.filter((t) => t.status !== "off" && (!lang || !t.language || t.language === lang) && (!t.usedOn || (now - Date.parse(t.usedOn)) / 864e5 >= V.topicCooldownDays));
  const pinned = fresh.filter((t) => t.status === "pinned");
  const catUse = usage(recent, (s) => topicsDoc.topics.find((t) => t.id === s.topic)?.category ?? "");
  // topics made for this language (the owner's recorded voiceovers) come first, then the least-used category
  const own = (t) => (lang && t.language === lang ? 0 : 1);
  const pool = pinned.length ? pinned : fresh.filter((t) => t.status === "new").sort((a, b) => own(a) - own(b) || (catUse[a.category] ?? 0) - (catUse[b.category] ?? 0));
  const topic = pool[0] ?? fresh[0];
  if (!topic) throw new Error("No fresh topics left: add topics or lower topicCooldownDays");

  const theme = leastUsed(THEMES, usage(recent, (s) => s.theme), rand);
  const captionStyle = leastUsed(CAPTIONS, usage(recent, (s) => s.captionStyle ?? "orange-tile"), rand);
  const tUse = usage(recent, (s) => transitionsOf(s));
  const transitions = [...TRANSITIONS].sort((a, b) => (tUse[a] ?? 0) - (tUse[b] ?? 0) || rand() - 0.5).slice(0, 3);
  const mUse = musicUse(); // motion reels and clip edits
  let track = music.slice().sort((a, b) => (mUse[path.basename(a.file)] ?? 0) - (mUse[path.basename(b.file)] ?? 0) || rand() - 0.5)[0];
  const format = leastUsed(FORMATS, usage(recent, (s) => s.format ?? ""), rand);
  // a style pack (learned from your reference reels) about every third reel; otherwise a font pair + look
  const style = leastUsed(["none", ...stylePacks()], usage(recent, (s) => s.style ?? "none"), rand);
  if (style !== "none") track = musicFor(style, music, mUse) ?? track; // the track that sounds most like the reference
  const fontPair = leastUsed(Object.keys(FONT_PAIRS), usage(recent, (s) => s.fontPair ?? "base"), rand);
  const look = leastUsed(Object.keys(LOOKS), usage(recent, (s) => (typeof s.look === "string" ? s.look : "clean")), rand);
  const plan = [...PLANS[format]];
  const opener = HOOK_FOR_TOPIC[topic.hook];
  if (opener && plan[0] !== opener) {
    const at = plan.indexOf(opener);
    if (at > 0) plan.splice(at, 1); // move it to the front instead of using it twice
    plan[0] = opener;
  }

  const recipe = { topic: topic.id, topicTitle: topic.title, angle: topic.angle, category: topic.category, hook: topic.hook, format, theme, captionStyle, transitions, music: track.file, musicTitle: track.title, scenes: plan,
    ...(style !== "none" ? { style } : { fontPair, look }) };
  const draft = { ...recipe, scenes: plan.map((p) => ({ plate: p })) };
  const worst = Math.max(0, ...recent.map((r) => jaccard(ingredients(draft), ingredients(r.spec))));
  return { ...recipe, overlapWithRecent: +worst.toFixed(2), ok: worst <= V.maxOverlapWithRecent };
}

export function check(spec, selfId) {
  const mine = ingredients(spec);
  // skip the reel itself: by its folder name (selfId) and, if present, by spec.id
  const rows = recentSpecs().filter((r) => r.id !== selfId && !(spec.id && r.spec.id === spec.id)).map((r) => ({ reel: r.id, overlap: +jaccard(mine, ingredients(r.spec)).toFixed(2) }));
  const worst = rows.reduce((m, r) => Math.max(m, r.overlap), 0);
  return { ok: worst <= V.maxOverlapWithRecent, limit: V.maxOverlapWithRecent, worst, compared: rows };
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1].replace(/\\/g, "/").replace(/^([A-Za-z]):/, "/$1:")}` || process.argv[1]?.endsWith("variety.mjs")) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === "suggest") {
    const seedArg = process.argv.indexOf("--seed");
    const langArg = process.argv.indexOf("--language");
    console.log(JSON.stringify(suggest(seedArg > 0 ? Number(process.argv[seedArg + 1]) : Date.now(), langArg > 0 ? process.argv[langArg + 1] : null), null, 2));
  } else if (cmd === "check" && arg) {
    const res = check(JSON.parse(fs.readFileSync(arg, "utf8")), path.basename(path.dirname(path.resolve(arg))));
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  } else {
    console.error("Usage: node scripts/variety.mjs suggest [--seed N] | check <spec.json>");
    process.exit(2);
  }
}
