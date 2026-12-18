// The 3D layer of clip reels (owner, 16 Dec 2026: "can we implement threeJs in reel factory"): a shot's "3d" list in
// edit.json puts real 3D on the footage, drawn with three.js in a headless Chrome (scripts/three3d/stage.js) as
// see-through PNG frames: 3D words, a counting 3D number, a spinning metal badge, the real grill's cables with a
// measure, and the steel wire rope. scripts/clip_render.mjs lays them over the shot, or with "behind": true hands
// them to scripts/behind_text.py, which puts the person back in front (the BiRefNet cut-out in final renders).
// Rules and examples: factory/CLIPS.md "3D layer". Free (three.js is MIT), runs on a processor (VPS) too.
//
//   node scripts/three_layer.mjs demo <out.mp4> [--bg <picture or clip>]   one of every kind, to look at
//   node scripts/three_layer.mjs render <spec.json>                       { W, fps, outDir, items } → JSON
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { launch } from "./motion_cards.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAGE = path.join(ROOT, "scripts", "three3d", "stage.js");
const FONTS = path.join(ROOT, "motion-as-code", "app", "public", "fonts", "extra");
/** three.js: the factory's own copy (package.json), else the 3D engine's. */
export function threeDir() {
  return [path.join(ROOT, "node_modules", "three"), path.join(ROOT, "motion-as-code", "app", "node_modules", "three")]
    .find((d) => fs.existsSync(path.join(d, "build", "three.module.js"))) ?? null;
}

export const THREE_KINDS = {
  word: "extruded 3D letters (text, sub)",
  counter: "a 3D number counting up (to, from, unit, label, count)",
  badge: "a metal coin spinning in (text, sub)",
  cables: "the real grill: thin steel cables between two slim dark tracks, then a gold measure (label, count)",
  rope: "the steel wire rope rolling across the frame (label)",
};
export const THREE_MATERIALS = ["steel", "gold", "white", "chrome", "carbon"];
export const THREE_ENTERS = ["flip", "drop", "spin", "zoom"];
const SIZES = ["xs", "s", "m", "l", "xl"];
const TEXT_KEYS = ["text", "sub", "label", "unit"];

/** Every word a 3D item shows (for the banned-word and fresh-word checks). */
export function threeTexts(it) {
  const out = TEXT_KEYS.map((k) => it?.[k]).filter((v) => typeof v === "string" && v.trim());
  if (it?.kind === "counter" && Number.isFinite(+it.to)) out.push(String(+it.to));
  return out;
}

/** How long an item is on screen in its shot (seconds), given the shot's length. */
export function threeSpan(it, shotDur = 1e9) {
  const a = Math.max(0, +it.at || 0);
  const b = Math.min(shotDur, typeof it.until === "number" ? it.until : a + (+it.dur || 2.5));
  return { a, b, dur: b - a };
}

/** Check the "3d" lists of a reel's shots. Returns { errors, warnings, texts, count }. */
export function validateThree(shots = []) {
  const errors = [], warnings = [], texts = [];
  let count = 0;
  (Array.isArray(shots) ? shots : []).forEach((s, i) => {
    const list = s?.["3d"];
    if (list === undefined || list === null) return;
    if (!Array.isArray(list)) { errors.push(`shot ${i + 1}: "3d" must be a list`); return; }
    const spans = [];
    list.forEach((it, j) => {
      const n = `shot ${i + 1} 3D item ${j + 1}${it?.kind ? ` (${it.kind})` : ""}`;
      if (!it || typeof it !== "object") { errors.push(`${n}: must be an object`); return; }
      count++;
      if (!THREE_KINDS[it.kind]) { errors.push(`${n}: kind must be ${Object.keys(THREE_KINDS).join(", ")}`); return; }
      if (it.at !== undefined && !(typeof it.at === "number" && it.at >= 0)) errors.push(`${n}: "at" is seconds inside the shot`);
      if (it.until !== undefined && typeof it.until !== "number") errors.push(`${n}: "until" is seconds inside the shot`);
      const { a, b, dur } = threeSpan(it);
      if (!(dur >= 0.8 && dur <= 8)) errors.push(`${n}: on screen ${Number.isFinite(dur) ? dur.toFixed(1) : "?"} s: keep a 3D item 0.8–8 s (until − at, or "dur")`);
      if (it.kind === "word" && !String(it.text ?? "").trim()) errors.push(`${n}: needs "text"`);
      if (it.kind === "badge" && !String(it.text ?? "").trim()) errors.push(`${n}: needs "text" (what the coin says, e.g. "7")`);
      if (it.kind === "counter" && !Number.isFinite(+it.to)) errors.push(`${n}: needs "to" (the number it counts up to)`);
      if (it.kind === "word" && String(it.text ?? "").trim().split(/\s+/).length > 3) errors.push(`${n}: at most 3 words: one big word reads in a second`);
      if (it.kind === "badge" && String(it.text ?? "").length > 6) errors.push(`${n}: a badge holds a short mark (≤ 6 letters, e.g. "7" with sub "YEARS")`);
      for (const k of TEXT_KEYS) if (it[k] !== undefined && typeof it[k] === "string" && it[k].length > 28) errors.push(`${n}: "${k}" is too long for 3D letters (≤ 28 characters)`);
      if (it.material !== undefined && !THREE_MATERIALS.includes(it.material) && !/^#[0-9a-f]{6}$/i.test(String(it.material))) errors.push(`${n}: material must be ${THREE_MATERIALS.join(", ")} or a #rrggbb colour`);
      if (it.enter !== undefined && !THREE_ENTERS.includes(it.enter)) errors.push(`${n}: enter must be ${THREE_ENTERS.join(", ")}`);
      if (it.size !== undefined && !SIZES.includes(it.size)) errors.push(`${n}: size must be ${SIZES.join(", ")}`);
      if (it.behind !== undefined && typeof it.behind !== "boolean") errors.push(`${n}: "behind" is true (the person stays in front) or false`);
      for (const k of ["cx", "cy"]) if (it[k] !== undefined && !(typeof it[k] === "number" && it[k] >= 0 && it[k] <= 1)) errors.push(`${n}: "${k}" is a share of the frame (0–1)`);
      const cy = it.cy ?? (it.kind === "badge" ? 0.4 : it.kind === "word" || it.kind === "counter" ? 0.42 : 0.5);
      if (cy < 0.18 || cy > 0.8) warnings.push(`${n}: cy ${cy} sits outside Instagram's 4:5 feed crop and the caption area: keep it between 0.18 and 0.8`);
      if (it.kind === "cables" && it.count !== undefined && !(+it.count >= 3 && +it.count <= 12)) errors.push(`${n}: count is 3–12 cables`);
      if ((it.kind === "cables" || it.kind === "rope") && it.behind) warnings.push(`${n}: cables / rope behind the person rarely reads: keep them in front, away from faces`);
      texts.push(...threeTexts(it));
      spans.push({ j, a, b });
    });
    for (let p = 0; p < spans.length; p++) for (let q = p + 1; q < spans.length; q++)
      if (spans[p].a < spans[q].b && spans[q].a < spans[p].b) warnings.push(`shot ${i + 1}: 3D items ${spans[p].j + 1} and ${spans[q].j + 1} are on screen together: one 3D moment at a time reads best`);
  });
  if (count > 6) errors.push(`${count} 3D items: use at most 6 a reel, on the key moments (the hook, the fact, the proof)`);
  return { errors, warnings, texts, count };
}

const MIME = { ".js": "text/javascript", ".mjs": "text/javascript", ".ttf": "font/ttf", ".html": "text/html", ".json": "application/json" };
const PAGE = (K) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent}canvas{display:block;width:1080px;height:1920px}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script></head>
<body><canvas id="c"></canvas><script type="module" src="/stage.js?k=${K}"></script></body></html>`;

/** The cache key of one item's frames: the item, the size, the frame rate and the stage code. */
function itemKey(it, W, fps) {
  const { id, ...rest } = it;
  return createHash("sha1").update(JSON.stringify(rest)).update(`|${W}|${fps}|`).update(fs.readFileSync(STAGE)).digest("hex").slice(0, 12);
}

/**
 * Draw the items. items: [{ id, kind, dur, ...props }] (dur in seconds). W = render width (1080; 540 for the draft).
 * Writes <outDir>/<id>/f_0001.png … (full frames, see-through) and keeps them while the item does not change.
 * Returns [{ id, dir, frames, box: [x, y, w, h] shares of the frame or null, kept }].
 */
export async function renderThree(items, { W = 1080, fps = 30, outDir, log = () => {} } = {}) {
  if (!items.length) return [];
  const three = threeDir();
  if (!three) throw new Error("three.js is not installed (npm install in the factory folder)");
  fs.mkdirSync(outDir, { recursive: true });
  const K = W / 1080, out = [], todo = [];
  for (const it of items) {
    const dir = path.join(outDir, it.id), key = itemKey(it, W, fps), meta = path.join(dir, "item.json");
    let m = null; try { m = JSON.parse(fs.readFileSync(meta, "utf8")); } catch { /* new */ }
    if (m?.key === key && fs.existsSync(path.join(dir, `f_${String(m.frames).padStart(4, "0")}.png`))) out.push({ id: it.id, dir, frames: m.frames, box: m.box, kept: true });
    else todo.push({ it, dir, key, meta });
  }
  if (todo.length) {
    // the graphics card where there is one (Windows: Direct3D 11, as the 3D engine uses), else SwiftShader on a VPS
    const gl = process.platform === "win32" ? "d3d11" : process.platform === "darwin" ? "metal" : "default";
    const browser = await launch([`--use-angle=${gl}`, "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", "--enable-gpu-rasterization"]);
    try {
      const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
      const errs = [];
      page.on("pageerror", (e) => errs.push(e.message));
      page.on("console", (msg) => { if (msg.type() === "error") errs.push(msg.text()); });
      await page.route("http://three.local/**", (route) => {
        const u = new URL(route.request().url()), p = decodeURIComponent(u.pathname);
        let file = null;
        if (p === "/" || p === "/stage.html") return route.fulfill({ status: 200, contentType: "text/html", body: PAGE(K) });
        if (p === "/stage.js") file = STAGE;
        else if (p.startsWith("/three/")) file = path.join(three, p.slice(7));
        else if (p.startsWith("/fonts/")) file = path.join(FONTS, path.basename(p));
        if (!file || !fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ status: 200, contentType: MIME[path.extname(file)] ?? "application/octet-stream", body: fs.readFileSync(file) });
      });
      await page.goto("http://three.local/stage.html");
      await page.waitForFunction(() => window.__three?.ready || window.__three?.error, null, { timeout: 60000 }).catch(() => {});
      const bad = await page.evaluate(() => window.__three?.error ?? (window.__three ? null : "the 3D page did not start"));
      if (bad || errs.length) throw new Error(`3D layer: ${bad ?? errs[0]}`);
      for (const { it, dir, key, meta } of todo) {
        fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
        const n = Math.max(1, Math.round(it.dur * fps)), t0 = Date.now();
        await page.evaluate((x) => window.__three.mount(x), it);
        for (let f = 0; f < n; f++) {
          const url = await page.evaluate((t) => window.__three.frame(t), f / fps);
          fs.writeFileSync(path.join(dir, `f_${String(f + 1).padStart(4, "0")}.png`), Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
        }
        if (errs.length) throw new Error(`3D layer (${it.id}): ${errs[0]}`);
        const box = await page.evaluate(() => window.__three.box());
        fs.writeFileSync(meta, JSON.stringify({ key, frames: n, box, kind: it.kind }));
        out.push({ id: it.id, dir, frames: n, box, kept: false });
        log(`3D ${it.id}: ${it.kind}${it.text ? ` "${it.text}"` : it.to !== undefined ? ` ${it.to}` : it.label ? ` "${it.label}"` : ""}, ${n} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      }
    } finally { await browser.close(); }
  }
  for (const o of out) if (o.kept) log(`3D ${o.id}: kept from the last render (${o.frames} frames)`);
  return items.map((it) => out.find((o) => o.id === it.id));
}

// ------------------------------------------------------------------ command line
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, a1] = process.argv.slice(2);
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
  (async () => {
    if (cmd === "render" && a1) {
      const spec = JSON.parse(fs.readFileSync(a1, "utf8"));
      const res = await renderThree(spec.items, { W: spec.W ?? 1080, fps: spec.fps ?? 30, outDir: spec.outDir, log: (m) => console.error(m) });
      console.log(JSON.stringify(res));
    } else if (cmd === "demo" && a1) {
      // one of every kind back to back over a dark backdrop (or --bg <picture or clip>), to look at the 3D layer
      const W = Number(arg("width") ?? 1080), H = Math.round(W * 16 / 9), fps = 30;
      const items = [
        { id: "d1_word", kind: "word", text: "સુરક્ષિત", sub: "INVISIBLE GRILL", material: "gold", dur: 2.6 },
        { id: "d2_counter", kind: "counter", to: 150, unit: "₹", label: "PER SQ FT + TAX", dur: 2.6 },
        { id: "d3_badge", kind: "badge", text: "7", sub: "YEARS", material: "gold", dur: 2.6 },
        { id: "d4_cables", kind: "cables", label: "2 INCH", dur: 3.2 },
        { id: "d5_rope", kind: "rope", label: "SS 316", dur: 2.6 },
        { id: "d6_word", kind: "word", text: "SAFE", material: "steel", enter: "drop", dur: 2.2 },
      ];
      const tmp = path.join(path.dirname(path.resolve(a1)), `.three-demo`);
      const res = await renderThree(items, { W, fps, outDir: tmp, log: (m) => console.error(m) });
      const bg = arg("bg");
      const parts = [];
      res.forEach((r, k) => {
        const seg = path.join(tmp, `seg${k}.mp4`), dur = items[k].dur.toFixed(3);
        const base = bg ? (/\.(png|jpe?g|webp)$/i.test(bg) ? ["-loop", "1", "-t", dur, "-i", bg] : ["-stream_loop", "-1", "-t", dur, "-i", bg])
          : ["-f", "lavfi", "-t", dur, "-i", `gradients=s=${W}x${H}:c0=0x18191B:c1=0x3A3D42:x0=0:y0=0:x1=${W}:y1=${H}:d=${dur}`];
        const r2 = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", ...base, "-framerate", String(fps), "-i", path.join(r.dir, "f_%04d.png"),
          "-filter_complex", `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${fps},format=yuv420p[b];[b][1:v]overlay=format=auto:eof_action=pass,format=yuv420p`,
          "-t", dur, "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", seg], { encoding: "utf8" });
        if (r2.status !== 0) throw new Error(`demo segment ${k}: ${(r2.stderr || "").trim().split("\n").pop()}`);
        parts.push(seg);
      });
      fs.writeFileSync(path.join(tmp, "list.txt"), parts.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n"));
      const r3 = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(tmp, "list.txt"), "-c", "copy", path.resolve(a1)], { encoding: "utf8" });
      if (r3.status !== 0) throw new Error(`demo: ${(r3.stderr || "").trim()}`);
      console.log(JSON.stringify({ file: path.resolve(a1), items: res.map((r) => ({ id: r.id, frames: r.frames, box: r.box })) }, null, 1));
    } else {
      console.log("usage: node scripts/three_layer.mjs demo <out.mp4> [--bg <picture or clip>] [--width 1080] | render <spec.json>");
      process.exit(1);
    }
  })().catch((e) => { console.error(e.message ?? e); process.exit(1); });
}
