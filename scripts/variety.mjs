// Usage (from D:\AI Video):
//   node scripts/variety.mjs suggest [--seed N]      → a fresh recipe (JSON): the least-used topic, theme, caption style,
//                                                      transitions, music, format, hook and a scene plan
//   node scripts/variety.mjs check <spec.json>        → overlap with recent reels; exit code 1 if too similar
// Rules come from factory/settings.json → variety: topicCooldownDays, maxOverlapWithRecent, recentWindow.
// A reel's "ingredients" = theme, caption style, music, format, hook, each transition used and each scene template
// used. Overlap between two reels = shared ingredients / all ingredients (Jaccard).
import fs from "node:fs";
import path from "node:path";

const ROOT = "factory";
const settings = JSON.parse(fs.readFileSync(path.join(ROOT, "settings.json"), "utf8"));
const V = { topicCooldownDays: 30, maxOverlapWithRecent: 0.5, recentWindow: 14, ...(settings.variety ?? {}) };

export const THEMES = ["ink-signal", "royal-gold", "blueprint", "crimson", "emerald", "violet-neon"];
export const CAPTIONS = ["orange-tile", "glass-pill", "underline", "giant", "typewriter", "glow"];
export const TRANSITIONS = ["sweep", "iris", "slats", "flash", "glitch", "shutter"];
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
  qa: ["chat", "statement", "stats", "hubs", "price", "outro"],
};
const HOOK_FOR_TOPIC = { question: "hook", number: "stats", myth: "myth", "stop-scroll": "statement", story: "statement", list: "checklist" };

function recentSpecs() {
  const dir = path.join(ROOT, "reels");
  return fs.readdirSync(dir).filter((d) => !d.startsWith("_") && fs.existsSync(path.join(dir, d, "spec.json")))
    .map((d) => ({ id: d, spec: JSON.parse(fs.readFileSync(path.join(dir, d, "spec.json"), "utf8")), meta: fs.existsSync(path.join(dir, d, "meta.json")) ? JSON.parse(fs.readFileSync(path.join(dir, d, "meta.json"), "utf8")) : {} }))
    .filter((r) => r.meta.status !== "rejected")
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

export function suggest(seed = Date.now()) {
  const rand = rng(seed);
  const recent = recentSpecs();
  const topicsDoc = JSON.parse(fs.readFileSync(path.join(ROOT, "topics", "topics.json"), "utf8"));
  const music = JSON.parse(fs.readFileSync(path.join(ROOT, "music", "library.json"), "utf8")).tracks;
  const now = Date.now();
  const fresh = topicsDoc.topics.filter((t) => t.status !== "off" && (!t.usedOn || (now - Date.parse(t.usedOn)) / 864e5 >= V.topicCooldownDays));
  const pinned = fresh.filter((t) => t.status === "pinned");
  const catUse = usage(recent, (s) => topicsDoc.topics.find((t) => t.id === s.topic)?.category ?? "");
  const pool = pinned.length ? pinned : fresh.filter((t) => t.status === "new").sort((a, b) => (catUse[a.category] ?? 0) - (catUse[b.category] ?? 0));
  const topic = pool[0] ?? fresh[0];
  if (!topic) throw new Error("No fresh topics left: add topics or lower topicCooldownDays");

  const theme = leastUsed(THEMES, usage(recent, (s) => s.theme), rand);
  const captionStyle = leastUsed(CAPTIONS, usage(recent, (s) => s.captionStyle ?? "orange-tile"), rand);
  const tUse = usage(recent, (s) => transitionsOf(s));
  const transitions = [...TRANSITIONS].sort((a, b) => (tUse[a] ?? 0) - (tUse[b] ?? 0) || rand() - 0.5).slice(0, 3);
  const mUse = usage(recent, (s) => path.basename(s.music ?? ""));
  const track = music.slice().sort((a, b) => (mUse[path.basename(a.file)] ?? 0) - (mUse[path.basename(b.file)] ?? 0) || rand() - 0.5)[0];
  const format = leastUsed(FORMATS, usage(recent, (s) => s.format ?? ""), rand);
  const plan = [...PLANS[format]];
  const opener = HOOK_FOR_TOPIC[topic.hook];
  if (opener && plan[0] !== opener) {
    const at = plan.indexOf(opener);
    if (at > 0) plan.splice(at, 1); // move it to the front instead of using it twice
    plan[0] = opener;
  }

  const recipe = { topic: topic.id, topicTitle: topic.title, angle: topic.angle, category: topic.category, hook: topic.hook, format, theme, captionStyle, transitions, music: track.file, musicTitle: track.title, scenes: plan };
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

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/").replace(/^([A-Za-z]):/, "/$1:")}` || process.argv[1]?.endsWith("variety.mjs")) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === "suggest") {
    const seedArg = process.argv.indexOf("--seed");
    console.log(JSON.stringify(suggest(seedArg > 0 ? Number(process.argv[seedArg + 1]) : Date.now()), null, 2));
  } else if (cmd === "check" && arg) {
    const res = check(JSON.parse(fs.readFileSync(arg, "utf8")), path.basename(path.dirname(path.resolve(arg))));
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  } else {
    console.error("Usage: node scripts/variety.mjs suggest [--seed N] | check <spec.json>");
    process.exit(2);
  }
}
