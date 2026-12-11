#!/usr/bin/env node
// HyperFrames engine for the reel factory (fast 2D engine, Apache-2.0, installed in engines/hyperframes).
// Turns a factory reel (spec.json + word timings + mix.wav) into a HyperFrames composition and renders it.
//
//   node scripts/hf_build.mjs <reel dir>                       build <reel>/hf/index.html (+ assets)
//   node scripts/hf_build.mjs <reel dir> --stills t1,t2,...    build, then render PNG stills at those times → <reel>/stills_raw
//   node scripts/hf_build.mjs <reel dir> --render <out.mp4> [--draft]   build, render video, mux mix.wav → out.mp4
//
// Same spec as the motion-as-code engine: the same 19 scene templates (hook … outro), `at` words, cues, themes,
// style packs, grades, transitions and caption styles, drawn as flat 2D motion graphics (no 3D, no bloom).
// Word timings: scripts/mac_data.mjs with MAC_DATA_OUT=<reel>/hf-data (never the 3D engine's shared data/).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUB = path.join(ROOT, "motion-as-code", "app", "public");
const HF_DIR = path.join(ROOT, "engines", "hyperframes");
const W = 1080, H = 1920, FPS = 30;

const args = process.argv.slice(2);
const reelDir = path.resolve(ROOT, args[0] ?? "");
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (k) => args.includes(`--${k}`);
if (!args[0] || !fs.existsSync(path.join(reelDir, "spec.json"))) { console.error("usage: node scripts/hf_build.mjs <reel dir> [--stills t,..] [--render out.mp4] [--draft]"); process.exit(2); }

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { if (d !== undefined) return d; throw new Error(`cannot read ${f}`); } };
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const bare = (s) => String(s ?? "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}\p{M}]/gu, "");
const r2 = (n) => Math.round(n * 1000) / 1000;
const latin = (s) => !/[^\u0000-ɏ -⃿✓✗✅…·•→]/.test(String(s ?? ""));

// ------------------------------------------------------------------ inputs
const spec = readJson(path.join(reelDir, "spec.json"));
// word timings into the reel's own folder (MAC_DATA_OUT): the 3D engine's shared data/ is never touched, so this
// can run while the other engine renders a different reel
const DATA = path.join(reelDir, "hf-data");
const dataR = spawnSync("node", ["scripts/mac_data.mjs", path.relative(ROOT, reelDir)], { cwd: ROOT, encoding: "utf8", env: { ...process.env, MAC_DATA_OUT: DATA } });
if (dataR.status !== 0) throw new Error(`mac_data failed: ${(dataR.stderr || dataR.stdout).trim().split("\n").pop()}`);
const lyrics = readJson(path.join(DATA, "lyrics.json"));
const words = lyrics.lines.flatMap((l, li) => l.words.map((w, wi) => ({ ...w, line: li, last: wi === l.words.length - 1 })));
const audioFile = ["mix.wav", "voice.mp3"].map((f) => path.join(reelDir, f)).find((f) => fs.existsSync(f));
const probe = (f) => +spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout.trim() || 0;
const DUR = r2(Math.max(audioFile ? probe(audioFile) : 0, readJson(path.join(DATA, "audio.json"), {}).duration ?? 0, (words.at(-1)?.end ?? 0) + 1.5));

// ------------------------------------------------------------------ look: theme, fonts, style pack
const THEMES = {
  "ink-signal": { ink: "#0B0B0D", ink2: "#17171B", graphite: "#4A4A52", ash: "#A0A0A8", bone: "#F2EFE8", signal: "#FF6A1A", ember: "#FFB36B" },
  "royal-gold": { ink: "#070B1A", ink2: "#111833", graphite: "#4A5272", ash: "#9AA3C0", bone: "#F4EFE2", signal: "#E8B04A", ember: "#FFD27A" },
  blueprint: { ink: "#04101F", ink2: "#0A1D36", graphite: "#3F6187", ash: "#8FB3D9", bone: "#EAF4FF", signal: "#39C6FF", ember: "#9BE7FF" },
  crimson: { ink: "#0F0609", ink2: "#1D0C12", graphite: "#5E3A44", ash: "#B08C95", bone: "#FBEFF1", signal: "#FF3D5A", ember: "#FF8A9B" },
  emerald: { ink: "#05100C", ink2: "#0B1D16", graphite: "#3D5E51", ash: "#94B5A7", bone: "#ECF7F1", signal: "#2EE59D", ember: "#B4FF6A" },
  "violet-neon": { ink: "#0A0614", ink2: "#160D29", graphite: "#4D3D6E", ash: "#A596C7", bone: "#F3EEFF", signal: "#B46CFF", ember: "#FF6CD9" },
};
// the engine's own ink-signal tokens win when they can be read from tg-kit.ts
try {
  const kit = fs.readFileSync(path.join(ROOT, "motion-as-code", "app", "src", "scenes", "tg-kit.ts"), "utf8");
  for (const m of kit.matchAll(/'?([\w-]+)'?\s*:\s*\{\s*ink:\s*'(#\w+)',\s*ink2:\s*'(#\w+)',\s*graphite:\s*'(#\w+)',\s*ash:\s*'(#\w+)',\s*bone:\s*'(#\w+)',\s*signal:\s*'(#\w+)',\s*ember:\s*'(#\w+)'/g))
    THEMES[m[1]] = { ink: m[2], ink2: m[3], graphite: m[4], ash: m[5], bone: m[6], signal: m[7], ember: m[8] };
} catch {}
const style = spec.style ? readJson(path.join(ROOT, "factory", "styles", spec.style, "style.json"), {}) : {};
const T = { ...THEMES["ink-signal"], ...(THEMES[spec.theme] ?? {}), ...(typeof spec.theme === "object" ? spec.theme : {}), ...(style.theme ?? {}) };
const look = { photoDark: 0.55, photoFilter: "", vignette: 0.5, ...(typeof spec.look === "object" ? spec.look : {}), ...(style.look ?? {}) };
const captionStyle = style.captionStyle ?? spec.captionStyle ?? "glass-pill";
const transitions = (spec.transitions?.length ? spec.transitions : style.transitions?.length ? style.transitions : ["sweep", "flash", "iris"]);

// ------------------------------------------------------------------ project folder + assets
const HF = path.join(reelDir, "hf");
fs.rmSync(HF, { recursive: true, force: true });
fs.mkdirSync(path.join(HF, "assets", "img"), { recursive: true });
fs.mkdirSync(path.join(HF, "assets", "fonts"), { recursive: true });
const assetCache = new Map();
function img(src) {
  if (!src) return null;
  const s = typeof src === "object" ? src.src : src;
  if (assetCache.has(s)) return assetCache.get(s);
  const cands = [path.join(PUB, s), path.resolve(reelDir, s), path.resolve(ROOT, s), path.join(ROOT, "factory", s)];
  const f = cands.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
  if (!f) { console.warn(`warning: photo not found: ${s}`); assetCache.set(s, null); return null; }
  const name = `${assetCache.size}-${path.basename(f)}`;
  fs.copyFileSync(f, path.join(HF, "assets", "img", name));
  assetCache.set(s, `assets/img/${name}`);
  return `assets/img/${name}`;
}
const fontFaces = [];
function font(family, file) {
  const f = [path.join(PUB, "fonts", file), path.join(PUB, "fonts", "extra", file), path.resolve(PUB, file)].find((c) => fs.existsSync(c));
  if (!f) return false;
  fs.copyFileSync(f, path.join(HF, "assets", "fonts", path.basename(f)));
  fontFaces.push(`@font-face{font-family:'${family}';src:url('assets/fonts/${path.basename(f)}');font-display:block}`);
  return true;
}
let DISPLAY = "Archivo Black", SERIF = "Playfair Display";
if (font("TG Display", style.fonts?.display?.file ?? spec.fonts?.display?.file ?? "Archivo-w1000-900.ttf")) DISPLAY = "TG Display";
if (font("TG Serif", "CormorantItalic-600.ttf")) SERIF = "TG Serif";
let CAPTION = "Inter";
if (style.fonts?.caption?.file && font("TG Caption", style.fonts.caption.file)) CAPTION = "TG Caption";
const upperCaptions = style.fonts?.caption?.upper ?? false;
const logo = img("tg/logo.png") ?? img("factory/brand/logo.png");

// ------------------------------------------------------------------ timing
const cueStart = (cue, from) => {
  const q = String(cue ?? "").split(/\s+/).map(bare).filter(Boolean);
  for (let i = 0; i < words.length; i++) { if (words[i].start < from) continue; if (q.every((t, j) => words[i + j] && bare(words[i + j].w) === t)) return words[i].start; }
  return null;
};
const starts = []; let from = 0;
spec.scenes.forEach((s, i) => {
  if (i === 0) return starts.push(0);
  const w = cueStart(s.cue, from);
  if (w == null) throw new Error(`scene ${i + 1} (${s.plate}): cue "${s.cue}" is not in the voice`);
  starts.push(Math.max(0, w - 0.18)); from = w + 0.01;
});
const WIN = spec.scenes.map((s, i) => ({ start: r2(starts[i]), end: r2(starts[i + 1] ?? DUR) }));

/** time of the word `w` inside scene i (exact match first, then prefix), else fallback */
function at(i, w, fallback) {
  const { start, end } = WIN[i];
  const lo = start - 0.25, clamp = (t) => r2(Math.min(Math.max(t, start + 0.05), Math.max(start + 0.05, end - 0.35)));
  if (w != null && w !== "") {
    const b = bare(w);
    const inWin = words.filter((x) => x.start >= lo && x.start < end);
    const hit = inWin.find((x) => bare(x.w) === b) ?? inWin.find((x) => b && (bare(x.w).startsWith(b) || b.startsWith(bare(x.w)) && bare(x.w).length >= 2));
    if (hit) return clamp(hit.start);
  }
  return clamp(fallback ?? start + 0.2);
}

// ------------------------------------------------------------------ animation list (compiled to GSAP)
const JS = [];
const S = (o) => JSON.stringify(o);
const A = {
  pop: (sel, t, d = 0.42) => JS.push(`tl.fromTo(${S(sel)},{opacity:0,scale:0.72,y:36},{opacity:1,scale:1,y:0,duration:${d},ease:"back.out(2.2)"},${t});`),
  rise: (sel, t, d = 0.5) => JS.push(`tl.fromTo(${S(sel)},{opacity:0,y:48},{opacity:1,y:0,duration:${d},ease:"power3.out"},${t});`),
  fade: (sel, t, d = 0.4) => JS.push(`tl.fromTo(${S(sel)},{opacity:0},{opacity:1,duration:${d},ease:"none"},${t});`),
  slam: (sel, t) => JS.push(`tl.fromTo(${S(sel)},{opacity:0,scale:2.4},{opacity:1,scale:1,duration:0.3,ease:"power4.in"},${t});tl.fromTo(${S(sel)},{x:-10},{x:0,duration:0.35,ease:"elastic.out(1,0.3)"},${r2(t + 0.3)});`),
  stamp: (sel, t) => JS.push(`tl.fromTo(${S(sel)},{opacity:0,scale:3,rotation:-24},{opacity:1,scale:1,rotation:-8,duration:0.28,ease:"power4.in"},${t});`),
  wipe: (sel, t, d = 0.55) => JS.push(`tl.fromTo(${S(sel)},{clipPath:"inset(0% 100% 0% 0%)"},{clipPath:"inset(0% 0% 0% 0%)",duration:${d},ease:"power3.inOut"},${t});`),
  drawX: (sel, t, d = 0.6) => JS.push(`tl.fromTo(${S(sel)},{scaleX:0},{scaleX:1,duration:${d},ease:"power2.inOut",transformOrigin:"left center"},${t});`),
  drawY: (sel, t, d = 0.6) => JS.push(`tl.fromTo(${S(sel)},{scaleY:0},{scaleY:1,duration:${d},ease:"power2.inOut",transformOrigin:"center top"},${t});`),
  to: (sel, vars, t) => JS.push(`tl.to(${S(sel)},${S(vars)},${t});`),
  set: (sel, vars, t) => JS.push(`tl.set(${S(sel)},${S(vars)},${t});`),
  // counters as frame-by-frame text sets: identical at every seek (no onUpdate state)
  count: (sel, t, d, value, { decimals = 0, prefix = "", suffix = "", from = 0 } = {}) => {
    const n = Math.max(2, Math.round(d * FPS));
    const fmt = (v) => `${prefix}${decimals ? v.toFixed(decimals) : Math.round(v).toLocaleString("en-IN")}${suffix}`;
    A.set(sel, { textContent: fmt(from) }, 0);
    for (let k = 1; k <= n; k++) { const p = 1 - Math.pow(1 - k / n, 3); A.set(sel, { textContent: fmt(from + (value - from) * p) }, r2(t + (d * k) / n)); }
  },
};

// ------------------------------------------------------------------ scene templates (2D versions of tg-*.ts)
// font size that fits the longest word / line in `width` px (wide display caps ≈ 0.82 em per letter)
const big = (txt, max = 200, min = 54, width = 920) => {
  const t = String(txt ?? ""), n = Math.max(...t.split(/\s+/).map((w) => w.length), 1), whole = t.length || 1;
  const fit = Math.min(width / (n * 0.82), whole > n ? Math.max(width / (whole * 0.82), (width / (n * 0.82)) * 0.9) : 1e9);
  return Math.round(Math.max(min, Math.min(max, fit)));
};
const lt = (s) => (latin(s) ? "" : " nl"); // non-Latin text: no letter spacing, no uppercase
const tx = (s) => esc(s);

const PLATES = {
  hook(p, i, id) {
    const a = p.at ?? {};
    const tTitle = at(i, a.title, WIN[i].start + 0.35);
    A.fade(`#${id}-kick`, at(i, a.line, WIN[i].start + 0.1));
    A.drawX(`#${id}-line`, at(i, a.line, WIN[i].start + 0.1), 0.5);
    A.slam(`#${id}-title`, tTitle);
    if (p.ghost) { const tf = at(i, a.fade, tTitle + 0.8); JS.push(`tl.to("#${id}-title",{opacity:0.22,duration:${r2(Math.max(0.3, at(i, a.fadeEnd, tf + 0.6) - tf))},ease:"none"},${tf});`); }
    if (p.sub1) A.rise(`#${id}-sub1`, at(i, a.fade, tTitle + 0.6));
    if (p.sub2) A.rise(`#${id}-sub2`, at(i, a.sub2, tTitle + 1.2));
    return `<div class="col">
      <div class="kicker${lt(p.kicker)}" id="${id}-kick">${tx(p.kicker)}</div><div class="rule" id="${id}-line"></div>
      <div class="display${lt(p.title)}" id="${id}-title" style="font-size:${big(p.title, 260)}px">${tx(p.title)}</div>
      ${p.sub1 ? `<div class="sub${lt(p.sub1)}" id="${id}-sub1">${tx(p.sub1)}</div>` : ""}
      ${p.sub2 ? `<div class="sub accent${lt(p.sub2)}" id="${id}-sub2">${tx(p.sub2)}</div>` : ""}</div>`;
  },
  statement(p, i, id) {
    const lines = p.lines ?? [];
    if (p.kicker) A.fade(`#${id}-kick`, WIN[i].start + 0.1);
    lines.forEach((l, k) => A.pop(`#${id}-l${k}`, at(i, l.at, WIN[i].start + 0.3 + k * 0.45)));
    const fs_ = Math.min(...lines.map((l) => big(l.text, 170, 60)));
    return `<div class="col" style="align-items:${p.align === "left" ? "flex-start" : "center"}">
      ${p.kicker ? `<div class="kicker${lt(p.kicker)}" id="${id}-kick">${tx(p.kicker)}</div>` : ""}
      ${lines.map((l, k) => `<div class="display${l.accent ? " sig" : ""}${lt(l.text)}" id="${id}-l${k}" style="font-size:${fs_}px">${tx(l.text)}</div>`).join("")}</div>`;
  },
  blueprint(p, i, id) {
    const a = p.at ?? {}, ph = img(p.photo);
    A.drawX(`#${id}-frame`, WIN[i].start + 0.1, 0.8);
    if (ph) A.wipe(`#${id}-ph`, WIN[i].start + 0.5, 0.8);
    if (p.label) A.fade(`#${id}-label`, WIN[i].start + 0.9);
    A.pop(`#${id}-title`, at(i, a.title, WIN[i].start + 0.6));
    if (p.chip) A.pop(`#${id}-chip`, at(i, a.chip, WIN[i].start + 1.2));
    return `<div class="grid"></div><div class="col">
      <div class="bp-frame"><div class="bp-border" id="${id}-frame"></div>${ph ? `<img class="bp-photo" id="${id}-ph" src="${ph}">` : ""}</div>
      ${p.label ? `<div class="mono small${lt(p.label)}" id="${id}-label">${tx(p.label)}</div>` : ""}
      <div class="display${lt(p.title)}" id="${id}-title" style="font-size:${big(p.title, 140)}px">${tx(p.title)}</div>
      ${p.chip ? `<div class="chip${lt(p.chip)}" id="${id}-chip">${tx(p.chip)}</div>` : ""}</div>`;
  },
  rope(p, i, id) {
    const a = p.at ?? {}, ph = img(p.photo);
    A.pop(`#${id}-lens`, at(i, a.grow, WIN[i].start + 0.1), 0.6);
    JS.push(`tl.fromTo("#${id}-lensimg",{scale:1.0},{scale:1.35,duration:${r2(Math.max(1, WIN[i].end - WIN[i].start))},ease:"none"},${WIN[i].start});`);
    A.slam(`#${id}-big`, at(i, a.big, WIN[i].start + 0.5));
    if (p.bigSub) A.rise(`#${id}-bsub`, at(i, a.bigSub, WIN[i].start + 0.9));
    if (p.dim) A.pop(`#${id}-dim`, at(i, a.dim, WIN[i].start + 1.2));
    if (p.chip) A.pop(`#${id}-chip`, at(i, a.chip, WIN[i].start + 1.5));
    if (p.stamp) A.stamp(`#${id}-stamp`, at(i, a.stamp, WIN[i].start + 1.9));
    return `<div class="col">
      <div class="lens" id="${id}-lens">${ph ? `<img id="${id}-lensimg" src="${ph}">` : `<div class="rope"></div>`}<span class="mono small lens-tag">${tx(p.lens ?? "CLOSE-UP")}</span></div>
      <div class="display sig${lt(p.big)}" id="${id}-big" style="font-size:${big(p.big, 190)}px">${tx(p.big)}</div>
      ${p.bigSub ? `<div class="mono${lt(p.bigSub)}" id="${id}-bsub">${tx(p.bigSub)}</div>` : ""}
      <div class="row">${p.dim ? `<div class="chip ghost${lt(p.dim)}" id="${id}-dim">↔ ${tx(p.dim)}</div>` : ""}${p.chip ? `<div class="chip${lt(p.chip)}" id="${id}-chip">${tx(p.chip)}</div>` : ""}</div>
      ${p.stamp ? `<div class="stamp${lt(p.stamp)}" id="${id}-stamp">${tx(p.stamp)}</div>` : ""}</div>`;
  },
  gauge(p, i, id) {
    const a = p.at ?? {}, val = +p.value || 0, max = +p.max || Math.max(val, 1);
    const t0 = at(i, a.count0, WIN[i].start + 0.4), t1 = Math.max(t0 + 0.8, at(i, a.count1, t0 + 1.6));
    const C = 2 * Math.PI * 300 * 0.75;
    if (p.chip) A.pop(`#${id}-chip`, at(i, a.chip, WIN[i].start + 0.1));
    A.fade(`#${id}-dial`, WIN[i].start + 0.05, 0.3);
    JS.push(`tl.fromTo("#${id}-arc",{strokeDashoffset:${r2(C)}},{strokeDashoffset:${r2(C * (1 - Math.min(1, val / max)))},duration:${r2(t1 - t0)},ease:"power3.out"},${t0});`);
    A.count(`#${id}-num`, t0, r2(t1 - t0), val, { suffix: p.plus ? "+" : "" });
    if (p.slam) A.stamp(`#${id}-slam`, at(i, a.slam, t1 + 0.3));
    return `<div class="col">
      ${p.chip ? `<div class="chip${lt(p.chip)}" id="${id}-chip">${tx(p.chip)}</div>` : ""}
      <div class="dial" id="${id}-dial"><svg viewBox="0 0 700 700" width="700" height="700"><g transform="rotate(135 350 350)">
        <circle cx="350" cy="350" r="300" fill="none" stroke="${T.graphite}" stroke-width="26" stroke-dasharray="${r2(C)} 9999" stroke-linecap="round"/>
        <circle id="${id}-arc" cx="350" cy="350" r="300" fill="none" stroke="${T.signal}" stroke-width="26" stroke-dasharray="${r2(C)} 9999" stroke-linecap="round"/></g></svg>
        <div class="dial-in"><div class="display sig" id="${id}-num" style="font-size:200px">0</div><div class="mono${lt(p.unit)}">${tx(p.unit)}</div>
        ${p.showWeight ? `<div class="mono small">≈ ${tx(val)} ${tx(p.weightUnit ?? "KG")}</div>` : ""}</div></div>
      ${p.slam ? `<div class="stamp${lt(p.slam)}" id="${id}-slam">${tx(p.slam)}</div>` : ""}</div>`;
  },
  stats(p, i, id) {
    const tiles = p.tiles ?? [];
    if (p.title) A.pop(`#${id}-title`, at(i, p.at?.title, WIN[i].start + 0.1));
    tiles.forEach((t, k) => { const tt = at(i, t.at, WIN[i].start + 0.5 + k * 0.6); A.pop(`#${id}-t${k}`, tt); A.count(`#${id}-v${k}`, tt, 1.1, +t.value || 0, { decimals: t.decimals ?? 0, prefix: t.prefix ?? "", suffix: t.suffix ?? "" }); });
    return `<div class="col">${p.title ? `<div class="display${lt(p.title)}" id="${id}-title" style="font-size:${big(p.title, 120)}px">${tx(p.title)}</div>` : ""}
      <div class="tiles">${tiles.map((t, k) => `<div class="card tile" id="${id}-t${k}"><div class="display sig" id="${id}-v${k}" style="font-size:${tiles.length > 2 ? 110 : 140}px">0</div><div class="mono small${lt(t.label)}">${tx(t.label)}</div></div>`).join("")}</div></div>`;
  },
  lines(p, i, id) {
    const a = p.at ?? {}, ph = img(p.photo), n = Math.min(14, Math.max(3, +p.n || 9));
    const tEnd = at(i, a.end, WIN[i].start + 1.4), t0 = WIN[i].start + 0.2;
    if (ph) A.fade(`#${id}-ph`, WIN[i].start + 0.05, 0.4);
    for (let k = 0; k < n; k++) A.drawY(`#${id}-c${k}`, r2(t0 + ((tEnd - t0) * k) / n), 0.45);
    if (p.dimLabel) A.pop(`#${id}-dim`, at(i, a.dim, tEnd + 0.2));
    if (a.hot) { const th = at(i, a.hot, tEnd + 0.6); JS.push(`tl.to("#${id} .cable",{backgroundColor:"${T.signal}",boxShadow:"0 0 24px ${T.signal}",duration:0.2,stagger:0.03},${th});`); }
    if (p.chip) A.pop(`#${id}-chip`, at(i, a.hot, tEnd + 0.6));
    if (p.stamp) A.stamp(`#${id}-stamp`, at(i, a.stamp, tEnd + 1.2));
    return `<div class="col"><div class="opening">${ph ? `<img id="${id}-ph" src="${ph}">` : ""}
      ${Array.from({ length: n }, (_, k) => `<div class="cable" id="${id}-c${k}" style="left:${r2(((k + 1) * 100) / (n + 1))}%"></div>`).join("")}</div>
      ${p.dimLabel ? `<div class="mono${lt(p.dimLabel)}" id="${id}-dim">|← ${tx(p.dimLabel)} →|</div>` : ""}
      ${p.chip ? `<div class="chip${lt(p.chip)}" id="${id}-chip">${tx(p.chip)}</div>` : ""}
      ${p.stamp ? `<div class="stamp${lt(p.stamp)}" id="${id}-stamp">${tx(p.stamp)}</div>` : ""}</div>`;
  },
  myth(p, i, id) {
    const a = p.at ?? {};
    const tm = at(i, a.myth, WIN[i].start + 0.1), tb = at(i, a.busted, tm + 1.2), tf = Math.max(tb + 0.3, at(i, a.fact, tb + 0.8));
    A.pop(`#${id}-myth`, tm);
    A.stamp(`#${id}-busted`, tb);
    A.drawX(`#${id}-strike`, tb, 0.3);
    A.to(`#${id}-myth`, { opacity: 0.45, duration: 0.3 }, tb + 0.15);
    A.rise(`#${id}-fact`, tf);
    return `<div class="col">
      <div class="card myth" id="${id}-myth"><div class="mono small">${tx(p.mythLabel ?? "MYTH")}</div><div class="say${lt(p.myth)}">${tx(p.myth)}</div><div class="strike" id="${id}-strike"></div>
        <div class="stamp red${lt(p.bustedStamp)}" id="${id}-busted">${tx(p.bustedStamp ?? "BUSTED")}</div></div>
      <div class="card fact" id="${id}-fact"><div class="mono small sig">${tx(p.factLabel ?? "FACT")}</div><div class="say${lt(p.fact)}">${tx(p.fact)}</div></div></div>`;
  },
  compare(p, i, id) {
    const rows = p.rows ?? [], L = p.left ?? {}, R = p.right ?? {};
    const side = (s, k) => { const ph = img(s.photo); return `<div class="card side${p.winner === k ? " win" : ""}" id="${id}-${k}">${ph ? `<img src="${ph}">` : ""}<div class="display${p.winner === k ? " sig" : ""}" style="font-size:${big(s.title, 92, 50, 380)}px">${tx(s.title)}</div><div class="mono small${lt(s.sub)}">${tx(s.sub)}</div></div>`; };
    A.pop(`#${id}-left`, WIN[i].start + 0.1); A.pop(`#${id}-vs`, WIN[i].start + 0.3); A.pop(`#${id}-right`, WIN[i].start + 0.45);
    rows.forEach((r, k) => A.rise(`#${id}-r${k}`, at(i, r.at, WIN[i].start + 0.9 + k * 0.5)));
    if (p.winner) { const tw = at(i, p.at?.win, WIN[i].end - 1); JS.push(`tl.to("#${id}-${p.winner}",{boxShadow:"0 0 60px ${T.signal}",scale:1.05,duration:0.3,ease:"back.out(2)"},${tw});`); if (p.winLabel) A.stamp(`#${id}-win`, tw); }
    const cell = (v) => v === "✓" ? `<span class="ok">✓</span>` : v === "✗" ? `<span class="no">✗</span>` : tx(v);
    return `<div class="col"><div class="vs-row">${side(L, "left")}<div class="vs" id="${id}-vs">VS</div>${side(R, "right")}</div>
      <div class="rows">${rows.map((r, k) => `<div class="cmp-row" id="${id}-r${k}"><div class="a">${cell(r.a)}</div><div class="mono small${lt(r.label)}">${tx(r.label)}</div><div class="b">${cell(r.b)}</div></div>`).join("")}</div>
      ${p.winLabel ? `<div class="stamp${lt(p.winLabel)}" id="${id}-win">${tx(p.winLabel)}</div>` : ""}</div>`;
  },
  checklist(p, i, id) {
    const items = p.items ?? [];
    if (p.title) A.pop(`#${id}-title`, at(i, p.at?.title, WIN[i].start + 0.1));
    items.forEach((it, k) => { const t = at(i, it.at, WIN[i].start + 0.5 + k * 0.5); A.rise(`#${id}-i${k}`, t); A.pop(`#${id}-k${k}`, r2(t + 0.15), 0.3); });
    return `<div class="col">${p.title ? `<div class="display${lt(p.title)}" id="${id}-title" style="font-size:${big(p.title, 120)}px">${tx(p.title)}</div>` : ""}
      <div class="list">${items.map((it, k) => `<div class="card item" id="${id}-i${k}"><span class="tick" id="${id}-k${k}">✓</span><span class="${lt(it.text)}">${tx(it.text)}</span></div>`).join("")}</div></div>`;
  },
  reveal(p, i, id) {
    const a = p.at ?? {}, ph = img(p.photo), cd = img(p.card);
    if (ph) A.wipe(`#${id}-full`, WIN[i].start + 0.05, 0.7);
    if (cd) A.pop(`#${id}-card`, WIN[i].start + 0.6);
    if (p.chip) A.pop(`#${id}-chip`, WIN[i].start + 0.9);
    A.slam(`#${id}-w1`, at(i, a.word1, WIN[i].start + 0.8));
    if (p.word2) A.slam(`#${id}-w2`, at(i, a.word2, WIN[i].start + 1.4));
    return `${ph ? `<img class="full" id="${id}-full" src="${ph}">` : ""}<div class="shade"></div><div class="col">
      ${cd ? `<img class="polaroid" id="${id}-card" src="${cd}">` : ""}
      <div class="display${lt(p.word1)}" id="${id}-w1" style="font-size:${big(p.word1, 230)}px">${tx(p.word1)}</div>
      ${p.word2 ? `<div class="display sig${lt(p.word2)}" id="${id}-w2" style="font-size:${big(p.word2, 230)}px">${tx(p.word2)}</div>` : ""}
      ${p.chip ? `<div class="chip${lt(p.chip)}" id="${id}-chip">${tx(p.chip)}</div>` : ""}</div>`;
  },
  gallery(p, i, id) {
    const ph = (p.photos ?? []).slice(0, 4);
    if (p.title) A.pop(`#${id}-title`, at(i, p.at?.title, WIN[i].start + 0.1));
    ph.forEach((x, k) => A.pop(`#${id}-p${k}`, at(i, x.at, WIN[i].start + 0.3 + k * 0.5), 0.5));
    return `<div class="col">${p.title ? `<div class="display${lt(p.title)}" id="${id}-title" style="font-size:${big(p.title, 120)}px">${tx(p.title)}</div>` : ""}
      <div class="gallery">${ph.map((x, k) => `<div class="gph" id="${id}-p${k}" style="--r:${[-4, 3, -2, 5][k]}deg"><img src="${img(x.src) ?? ""}"><div class="mono small${lt(x.label)}">${tx(x.label)}</div></div>`).join("")}</div></div>`;
  },
  cards(p, i, id) {
    const cs = (p.cards ?? []).slice(0, 4);
    cs.forEach((c, k) => A.pop(`#${id}-c${k}`, at(i, c.at, WIN[i].start + 0.2 + k * 0.5), 0.5));
    if (p.stamp) A.stamp(`#${id}-stamp`, at(i, p.at?.stamp, WIN[i].end - 0.9));
    const draw = (d) => `<svg viewBox="0 0 200 140" width="100%" height="100%"><g fill="none" stroke="${T.bone}" stroke-width="4">${d === "stair" ? `<path d="M10 130 H50 V100 H90 V70 H130 V40 H170 V10"/>` : `<rect x="20" y="10" width="160" height="120"/>`}${Array.from({ length: 7 }, (_, k) => `<line x1="${35 + k * 22}" y1="10" x2="${35 + k * 22}" y2="130" stroke="${T.signal}" stroke-width="2"/>`).join("")}</g></svg>`;
    return `<div class="col"><div class="stack">${cs.map((c, k) => `<div class="card scard" id="${id}-c${k}" style="--r:${[-3, 2, -1.5, 3][k]}deg">${c.photo ? `<img src="${img(c.photo) ?? ""}">` : `<div class="draw">${draw(c.draw)}</div>`}<div class="display small-d${lt(c.label)}">${tx(c.label)}</div></div>`).join("")}</div>
      ${p.stamp ? `<div class="stamp${lt(p.stamp)}" id="${id}-stamp">${tx(p.stamp)}</div>` : ""}</div>`;
  },
  chat(p, i, id) {
    const bs = p.bubbles ?? [];
    A.pop(`#${id}-phone`, WIN[i].start + 0.05, 0.5);
    bs.forEach((b, k) => { const t = at(i, b.at, WIN[i].start + 0.5 + k * 0.8); if (b.from === "them") { A.fade(`#${id}-d${k}`, r2(Math.max(WIN[i].start + 0.1, t - 0.5)), 0.15); A.to(`#${id}-d${k}`, { opacity: 0, duration: 0.1 }, r2(t - 0.05)); } A.pop(`#${id}-b${k}`, t, 0.35); });
    return `<div class="col"><div class="phone" id="${id}-phone"><div class="ph-head">${logo ? `<img src="${logo}">` : ""}<div><div class="ph-name">${tx(p.name ?? "Top Grills")}</div><div class="mono small">${tx(p.status ?? "online")}</div></div></div>
      <div class="ph-body">${bs.map((b, k) => `${b.from === "them" ? `<div class="typing" id="${id}-d${k}">• • •</div>` : ""}<div class="bubble ${b.from === "me" ? "me" : "them"}${lt(b.text)}" id="${id}-b${k}">${tx(b.text)}</div>`).join("")}</div></div></div>`;
  },
  steps(p, i, id) {
    const st = (p.steps ?? []).slice(0, 4);
    if (p.title) A.pop(`#${id}-title`, at(i, p.at?.title, WIN[i].start + 0.1));
    st.forEach((s, k) => A.rise(`#${id}-s${k}`, at(i, s.at, WIN[i].start + 0.5 + k * 0.6)));
    return `<div class="col">${p.title ? `<div class="display${lt(p.title)}" id="${id}-title" style="font-size:${big(p.title, 110)}px">${tx(p.title)}</div>` : ""}
      <div class="list">${st.map((s, k) => `<div class="card step" id="${id}-s${k}"><div class="num">${tx(s.n ?? String(k + 1).padStart(2, "0"))}</div>
        <div class="st-text"><div class="display small-d${lt(s.a)}"><span class="sig">${tx(s.a)}</span> ${tx(s.b)}</div><div class="mono small${lt(s.sub)}">${tx(s.sub)}</div></div>
        ${s.thumb ? `<img class="thumb" src="${img(s.thumb) ?? ""}">` : s.tape ? `<div class="thumb tape"></div>` : ""}</div>`).join("")}</div></div>`;
  },
  timeline(p, i, id) {
    const ms = (p.milestones ?? []).slice(0, 5);
    if (p.title) A.pop(`#${id}-title`, at(i, p.at?.title, WIN[i].start + 0.1));
    A.drawY(`#${id}-spine`, WIN[i].start + 0.3, Math.max(0.6, WIN[i].end - WIN[i].start - 1));
    ms.forEach((m, k) => A.rise(`#${id}-m${k}`, at(i, m.at, WIN[i].start + 0.5 + k * 0.6)));
    return `<div class="col">${p.title ? `<div class="display${lt(p.title)}" id="${id}-title" style="font-size:${big(p.title, 110)}px">${tx(p.title)}</div>` : ""}
      <div class="tl"><div class="spine" id="${id}-spine"></div>${ms.map((m, k) => `<div class="ms" id="${id}-m${k}"><div class="dot"></div><div><div class="display small-d sig${lt(m.value)}">${tx(m.value)}</div><div class="mono small${lt(m.label)}">${tx(m.label)}</div></div></div>`).join("")}</div></div>`;
  },
  price(p, i, id) {
    if (p.kicker) A.fade(`#${id}-kick`, WIN[i].start + 0.1);
    A.slam(`#${id}-price`, at(i, p.at?.price, WIN[i].start + 0.4));
    if (p.unit) A.rise(`#${id}-unit`, at(i, p.at?.price, WIN[i].start + 0.4) + 0.35);
    if (p.note) A.fade(`#${id}-note`, WIN[i].start + 1);
    (p.chips ?? []).forEach((c, k) => A.pop(`#${id}-c${k}`, at(i, c.at, WIN[i].start + 1 + k * 0.4)));
    return `<div class="col">${p.kicker ? `<div class="kicker${lt(p.kicker)}" id="${id}-kick">${tx(p.kicker)}</div>` : ""}
      <div class="display sig${lt(p.price)}" id="${id}-price" style="font-size:${big(p.price, 240)}px">${tx(p.price)}</div>
      ${p.unit ? `<div class="display${lt(p.unit)}" id="${id}-unit" style="font-size:${big(p.unit, 110)}px">${tx(p.unit)}</div>` : ""}
      ${p.note ? `<div class="mono${lt(p.note)}" id="${id}-note">${tx(p.note)}</div>` : ""}
      <div class="row">${(p.chips ?? []).map((c, k) => `<div class="chip${lt(c.text)}" id="${id}-c${k}">${tx(c.text)}</div>`).join("")}</div></div>`;
  },
  seal(p, i, id) {
    if (p.kicker) A.fade(`#${id}-kick`, WIN[i].start + 0.1);
    A.pop(`#${id}-ring`, WIN[i].start + 0.15, 0.6);
    JS.push(`tl.fromTo("#${id}-dash",{rotation:0},{rotation:90,duration:${r2(Math.max(1, WIN[i].end - WIN[i].start))},ease:"none",transformOrigin:"50% 50%"},${WIN[i].start});`);
    A.slam(`#${id}-big`, at(i, p.at?.big, WIN[i].start + 0.5));
    if (p.sub) A.rise(`#${id}-sub`, at(i, p.at?.sub, WIN[i].start + 1.1));
    return `<div class="col">${p.kicker ? `<div class="kicker${lt(p.kicker)}" id="${id}-kick">${tx(p.kicker)}</div>` : ""}
      <div class="ring" id="${id}-ring"><svg viewBox="0 0 720 720" width="720" height="720"><circle cx="360" cy="360" r="300" fill="${T.ink}" fill-opacity="0.55" stroke="${T.bone}" stroke-width="5"/>
        <g id="${id}-dash"><circle cx="360" cy="360" r="340" fill="none" stroke="${T.signal}" stroke-width="3" stroke-dasharray="8 14"/></g>
        ${Array.from({ length: 60 }, (_, k) => { const an = (k / 60) * 2 * Math.PI, r1 = 280, r2_ = k % 5 ? 268 : 255; return `<line x1="${r2(360 + r1 * Math.cos(an))}" y1="${r2(360 + r1 * Math.sin(an))}" x2="${r2(360 + r2_ * Math.cos(an))}" y2="${r2(360 + r2_ * Math.sin(an))}" stroke="${T.ash}" stroke-width="2"/>`; }).join("")}</svg>
        <div class="ring-in"><div class="display sig${lt(p.big)}" id="${id}-big" style="font-size:${big(p.big, 220, 70, 520)}px">${tx(p.big)}</div></div></div>
      ${p.sub ? `<div class="serif${lt(p.sub)}" id="${id}-sub">${tx(p.sub)}</div>` : ""}</div>`;
  },
  outro(p, i, id) {
    const a = p.at ?? {}, c = spec.contact ?? {};
    const tl0 = at(i, a.logo, WIN[i].start + 0.15);
    A.pop(`#${id}-logo`, tl0, 0.6);
    A.rise(`#${id}-name`, tl0 + 0.25);
    if (p.tag1) A.rise(`#${id}-t1`, at(i, a.tag1, tl0 + 0.6));
    if (p.tag2) A.rise(`#${id}-t2`, at(i, a.tag2, tl0 + 1.1));
    if (p.chip) A.pop(`#${id}-chip`, at(i, a.chip, tl0 + 1.4));
    [["ph", a.phone], ["ig", a.insta], ["url", a.url]].forEach(([k, w], n) => A.rise(`#${id}-${k}`, at(i, w, tl0 + 1.6 + n * 0.3)));
    return `<div class="col outro">${logo ? `<img class="logo" id="${id}-logo" src="${logo}">` : `<div id="${id}-logo"></div>`}
      <div class="display" id="${id}-name" style="font-size:110px">${tx(p.title ?? "TOP GRILLS")}</div>
      ${p.tag1 ? `<div class="serif${lt(p.tag1)}" id="${id}-t1">${tx(p.tag1)}</div>` : ""}${p.tag2 ? `<div class="serif sig${lt(p.tag2)}" id="${id}-t2">${tx(p.tag2)}</div>` : ""}
      ${p.chip ? `<div class="chip${lt(p.chip)}" id="${id}-chip">${tx(p.chip)}</div>` : ""}
      <div class="contact"><div id="${id}-ph"><span class="mono small">${tx(c.phoneLabel ?? "Call / WhatsApp")}</span><b class="sig">${tx(c.phone)}</b></div>
        <div id="${id}-ig"><span class="mono small">INSTAGRAM</span><b>${tx(c.instagram)}</b></div><div id="${id}-url"><span class="mono small">WEBSITE</span><b class="sig">${tx(c.website)}</b></div></div></div>`;
  },
  generic(p, i, id) { // hubs or anything new: show its text fields in order
    const keys = ["kicker", "title", "big", "word1", "word2", "sub", "chip", "stamp"].filter((k) => typeof p[k] === "string");
    const list = (p.items ?? p.hubs ?? p.cities ?? []).map((x) => (typeof x === "string" ? { text: x } : { text: x.text ?? x.label ?? x.name, at: x.at }));
    keys.forEach((k, n) => A.pop(`#${id}-${k}`, at(i, p.at?.[k], WIN[i].start + 0.15 + n * 0.4)));
    list.forEach((x, n) => A.pop(`#${id}-x${n}`, at(i, x.at, WIN[i].start + 0.6 + n * 0.35)));
    return `<div class="col">${keys.map((k) => `<div class="${k === "title" || k === "big" ? "display" : k === "chip" ? "chip" : k === "stamp" ? "stamp" : "kicker"}${lt(p[k])}" id="${id}-${k}" ${k === "title" || k === "big" ? `style="font-size:${big(p[k], 170)}px"` : ""}>${tx(p[k])}</div>`).join("")}
      <div class="row wrap">${list.map((x, n) => `<div class="chip${lt(x.text)}" id="${id}-x${n}">${tx(x.text)}</div>`).join("")}</div></div>`;
  },
};

// ------------------------------------------------------------------ grades, backgrounds, camera, transitions
const GRADES = { natural: "", colour: "", color: "", vivid: "saturate(1.3) contrast(1.05)", warm: "sepia(0.2) saturate(1.2)", golden: "sepia(0.35) saturate(1.3) brightness(1.05)", cool: "hue-rotate(-12deg) saturate(0.9) brightness(1.02)", muted: "saturate(0.6)", cinematic: "contrast(1.15) saturate(0.85)", fresh: "saturate(1.15) brightness(1.08)", dramatic: "contrast(1.3) brightness(0.9)", sunset: "sepia(0.3) hue-rotate(-15deg) saturate(1.4)", mono: "grayscale(1) contrast(1.1)", noir: "grayscale(1) contrast(1.4) brightness(0.85)" };
const gradeOf = (p) => (p.grade === "style" || p.grade == null ? look.photoFilter || "" : GRADES[p.grade] ?? "");
const keyWords = words.filter((w) => w.key);

const sections = spec.scenes.map((s, i) => {
  const id = `s${i + 1}`, p = s.params ?? {}, { start, end } = WIN[i];
  const fn = PLATES[s.plate] ?? PLATES.generic;
  const inner = fn(p, i, id);
  const bgSrc = p.bg ?? (s.plate === "outro" ? null : null);
  const bg = img(bgSrc);
  const dark = typeof p.bg === "object" && p.bg.dark != null ? p.bg.dark : s.plate === "outro" ? Math.max(0.72, look.photoDark) : look.photoDark;
  const filter = gradeOf(p);
  if (bg) JS.push(`tl.fromTo("#${id}-bgimg",{scale:1.04},{scale:1.14,duration:${r2(Math.max(0.5, end - start))},ease:"none"},${start});`);
  // camera punch-in on starred key words inside this scene
  keyWords.filter((w) => w.start >= start + 0.3 && w.start < end - 0.3).forEach((w) =>
    JS.push(`tl.fromTo("#${id}-cam",{scale:1.045},{scale:1,duration:0.45,ease:"power2.out"},${r2(w.start)});`));
  // transition into this scene
  if (i > 0) {
    const tr = s.transition ?? p.transition ?? transitions[(i - 1) % transitions.length];
    transition(tr, id, start);
  }
  const chap = String(p.chapter ?? "").split("/");
  return `<section id="${id}" class="clip scene${s.plate === "outro" ? " tg-end" : ""}" data-start="${start}" data-duration="${r2(end - start)}" data-track-index="0">
    <div class="bg" style="${filter ? `filter:${filter};` : ""}">${bg ? `<img id="${id}-bgimg" src="${bg}">` : `<div class="bg-plain"></div>`}<div class="bg-dark" style="opacity:${dark}"></div></div>
    <div class="stage" id="${id}-stage"><div class="cam" id="${id}-cam">${inner}</div></div>
    <div class="chrome-top"><span><span class="ash">${tx((chap[0] ?? "").trim())}</span>${chap[1] ? ` / ${tx(chap[1].trim())}` : ""}</span><span class="sig">${tx(spec.brand ?? "TOP GRILLS")}</span></div>
  </section>`;
});

// Shared fx layers (#fx-sweep, #fx-slats…) move in and back out at every cut. Both halves are fromTo with
// immediateRender:false so each tween knows its own start: a still seeked straight to a late time (stills, review
// frames) used to leave the layer stuck over the frame, e.g. a full orange frame on the end card.
function transition(tr, id, t) {
  const st = `#${id}-stage`;
  switch (tr) {
    case "flash": A.set("#fx-flash", { opacity: 0 }, 0); JS.push(`tl.fromTo("#fx-flash",{opacity:0.95},{opacity:0,duration:0.3,ease:"power2.out"},${t});`); break;
    case "leak": JS.push(`tl.fromTo("#fx-leak",{opacity:0,x:-200},{immediateRender:false,opacity:0.85,x:0,duration:0.25,ease:"power2.out"},${r2(t - 0.12)});tl.fromTo("#fx-leak",{opacity:0.85,x:0},{immediateRender:false,opacity:0,x:200,duration:0.45,ease:"power2.in"},${r2(t + 0.13)});`); break;
    case "sweep": JS.push(`tl.fromTo("#fx-sweep",{xPercent:-110},{immediateRender:false,xPercent:0,duration:0.22,ease:"power3.in"},${r2(t - 0.22)});tl.fromTo("#fx-sweep",{xPercent:0},{immediateRender:false,xPercent:110,duration:0.26,ease:"power3.out"},${t});`); break;
    case "slats": JS.push(`tl.fromTo("#fx-slats .slat",{scaleX:0},{immediateRender:false,scaleX:1,duration:0.18,stagger:0.025,ease:"power2.in",transformOrigin:"left center"},${r2(t - 0.3)});tl.fromTo("#fx-slats .slat",{scaleX:1},{immediateRender:false,scaleX:0,duration:0.2,stagger:0.025,ease:"power2.out",transformOrigin:"right center"},${t});`); break;
    case "shutter": JS.push(`tl.fromTo("#fx-sh-a",{yPercent:-100},{immediateRender:false,yPercent:0,duration:0.16,ease:"power3.in"},${r2(t - 0.16)});tl.fromTo("#fx-sh-b",{yPercent:100},{immediateRender:false,yPercent:0,duration:0.16,ease:"power3.in"},${r2(t - 0.16)});tl.fromTo("#fx-sh-a",{yPercent:0},{immediateRender:false,yPercent:-100,duration:0.22,ease:"power3.out"},${r2(t + 0.04)});tl.fromTo("#fx-sh-b",{yPercent:0},{immediateRender:false,yPercent:100,duration:0.22,ease:"power3.out"},${r2(t + 0.04)});`); break;
    case "iris": JS.push(`tl.fromTo("${st}",{clipPath:"circle(0% at 50% 45%)"},{clipPath:"circle(80% at 50% 45%)",duration:0.5,ease:"power3.out"},${t});`); break;
    case "zoom": JS.push(`tl.fromTo("${st}",{scale:1.4,opacity:0.3},{scale:1,opacity:1,duration:0.4,ease:"power3.out"},${t});`); break;
    case "whip": JS.push(`tl.fromTo("${st}",{x:420,filter:"blur(24px)"},{x:0,filter:"blur(0px)",duration:0.32,ease:"power3.out"},${t});`); break;
    case "glitch": [0, 0.04, 0.08, 0.12, 0.16].forEach((d, k) => A.set(st, { x: [18, -24, 12, -8, 0][k], filter: k < 4 ? `hue-rotate(${[90, -60, 180, 30][k]}deg) saturate(2)` : "none" }, r2(t + d))); break;
    default: JS.push(`tl.fromTo("${st}",{opacity:0},{opacity:1,duration:0.25},${t});`);
  }
}

// ------------------------------------------------------------------ captions (karaoke pages of up to 4 words)
const pages = [];
{
  let cur = [];
  words.forEach((w, k) => {
    cur.push(w);
    const gap = words[k + 1] ? words[k + 1].start - w.end : 9;
    if (cur.length >= 4 || w.last || gap > 0.45 || /[.?!…,]$/.test(w.w)) { pages.push(cur); cur = []; }
  });
  if (cur.length) pages.push(cur);
}
// captions spoken over the end card wear the Top Grills palette like the card itself (graphite box, gold word)
const outroIdx = spec.scenes.findLastIndex((x) => x.plate === "outro");
const OUTRO_AT = outroIdx >= 0 ? WIN[outroIdx].start : Infinity;
const capHtml = pages.map((pg, n) => {
  const t0 = r2(Math.max(0, pg[0].start - 0.05)), t1 = r2(pages[n + 1] ? Math.min(pages[n + 1][0].start - 0.05, pg.at(-1).end + 0.9) : Math.min(DUR, pg.at(-1).end + 1));
  if (t1 <= t0) return "";
  const endCap = pg[0].start >= OUTRO_AT - 0.05;
  const SAY = endCap ? "#C5A572" : T.signal, REST = endCap ? "#F2EFE9" : captionStyle === "orange-tile" ? T.ink : T.bone;
  JS.push(`tl.fromTo("#cap${n} .cw",{opacity:1},{opacity:1,duration:0.001},${t0});`);
  if (captionStyle === "giant" || captionStyle === "keyword-stack") JS.push(`tl.fromTo("#cap${n} .cbox",{scale:0.85,opacity:0},{scale:1,opacity:1,duration:0.18,ease:"back.out(2)"},${t0});`);
  else JS.push(`tl.fromTo("#cap${n} .cbox",{y:16,opacity:0},{y:0,opacity:1,duration:0.15,ease:"power2.out"},${t0});`);
  pg.forEach((w, k) => { JS.push(`tl.set("#cap${n}-w${k}",{color:"${SAY}"},${r2(w.start)});`); if (!w.key) JS.push(`tl.set("#cap${n}-w${k}",{color:"${REST}"},${r2(Math.max(w.end, w.start + 0.12))});`); });
  const txt = (w) => { const s = w.w.replace(/\*/g, ""); return upperCaptions && latin(s) ? s.toUpperCase() : s; };
  return `<div id="cap${n}" class="clip cap" data-start="${t0}" data-duration="${r2(t1 - t0)}" data-track-index="2"><div class="cbox ${captionStyle}${endCap ? " tg-end-cap" : ""}">${pg.map((w, k) => `<span class="cw${w.key ? " key" : ""}${lt(w.w)}" id="cap${n}-w${k}">${esc(txt(w))}</span>`).join(" ")}</div></div>`;
}).join("\n");

// ------------------------------------------------------------------ page
const ticker = spec.ticker ? esc(spec.ticker.repeat(6)) : "";
if (ticker) JS.push(`tl.fromTo("#ticker-run",{x:0},{x:${-Math.round(DUR * 60)},duration:${DUR},ease:"none"},0);`);
const css = `${fontFaces.join("\n")}
@font-face{font-family:'TG Gujarati';src:local('Nirmala UI'),local('Noto Sans Gujarati'),local('Shruti')}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;background:${T.ink};overflow:hidden}
#root{position:absolute;inset:0;background:${T.ink};color:${T.bone};font-family:Inter,'TG Gujarati',sans-serif}
.scene{position:absolute;inset:0;overflow:hidden}
.bg,.bg img,.bg-plain,.bg-dark{position:absolute;inset:0;width:100%;height:100%}
.bg img{object-fit:cover}
.bg-plain{background:radial-gradient(120% 80% at 50% 30%,${T.ink2},${T.ink})}
.bg-dark{background:linear-gradient(180deg,${T.ink} 0%,${T.ink}cc 35%,${T.ink}aa 65%,${T.ink} 100%)}
.stage{position:absolute;inset:0}
.cam{position:absolute;left:70px;right:70px;top:330px;height:1020px;display:flex;align-items:center;justify-content:center}
.col{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px;width:100%;text-align:center}
.row{display:flex;gap:22px;justify-content:center;align-items:center}.row.wrap{flex-wrap:wrap}
.display{font-family:'${DISPLAY}','TG Gujarati',sans-serif;font-weight:900;line-height:0.98;text-transform:uppercase;letter-spacing:-0.01em;text-shadow:0 6px 30px rgba(0,0,0,.55)}
.display.small-d{font-size:46px;line-height:1.05}
.sig{color:${T.signal}}.ash{color:${T.ash}}
.kicker{font-family:'JetBrains Mono',monospace;font-size:34px;letter-spacing:0.32em;color:${T.bone};text-transform:uppercase}
.mono{font-family:'JetBrains Mono','TG Gujarati',monospace;font-size:34px;letter-spacing:0.14em;color:${T.ash};text-transform:uppercase}
.mono.small{font-size:24px}
.sub{font-family:'${DISPLAY}','TG Gujarati',sans-serif;font-size:50px;text-transform:uppercase;color:${T.bone}}.sub.accent{color:${T.signal}}
.serif{font-family:'${SERIF}','TG Gujarati',serif;font-style:italic;font-size:76px;color:${T.bone}}
.rule{width:420px;height:4px;background:${T.signal}}
.chip{font-family:'JetBrains Mono','TG Gujarati',monospace;font-size:28px;letter-spacing:0.12em;padding:14px 26px;border-radius:999px;background:${T.signal};color:${T.ink};font-weight:700;text-transform:uppercase}
.chip.ghost{background:transparent;color:${T.bone};border:2px solid ${T.ash}}
.stamp{font-family:'${DISPLAY}','TG Gujarati',sans-serif;font-size:76px;padding:12px 34px;border:7px solid ${T.signal};color:${T.signal};text-transform:uppercase;border-radius:12px;background:${T.ink}aa}
.stamp.red{position:absolute;right:-30px;top:-40px;font-size:64px;border-color:#FF3B3B;color:#FF3B3B}
.card{background:${T.ink2}e6;border:2px solid ${T.graphite};border-radius:26px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.nl{letter-spacing:0!important;text-transform:none!important}
.grid{position:absolute;inset:-300px -70px;background-image:linear-gradient(${T.graphite}55 2px,transparent 2px),linear-gradient(90deg,${T.graphite}55 2px,transparent 2px);background-size:60px 60px}
.bp-frame{position:relative;width:900px;height:560px}.bp-border{position:absolute;inset:0;border:4px solid ${T.bone}}
.bp-photo{position:absolute;inset:14px;width:calc(100% - 28px);height:calc(100% - 28px);object-fit:cover}
.lens{position:relative;width:520px;height:520px;border-radius:50%;overflow:hidden;border:8px solid ${T.signal};box-shadow:0 0 70px ${T.signal}66}
.lens img{width:100%;height:100%;object-fit:cover}.lens-tag{position:absolute;bottom:40px;left:0;right:0;color:${T.bone}}
.rope{position:absolute;inset:0;background:repeating-linear-gradient(60deg,${T.ash} 0 18px,${T.bone} 18px 30px,${T.graphite} 30px 40px)}
.dial{position:relative;width:700px;height:700px}.dial-in{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px}
.tiles{display:flex;flex-wrap:wrap;gap:30px;justify-content:center}.tile{padding:40px 44px;min-width:440px;display:flex;flex-direction:column;gap:12px;align-items:center}
.opening{position:relative;width:880px;height:760px;border:6px solid ${T.bone};overflow:hidden;background:${T.ink2}}
.opening img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.8}
.cable{position:absolute;top:0;bottom:0;width:5px;margin-left:-2px;background:${T.bone};box-shadow:0 0 8px rgba(0,0,0,.6)}
.myth,.fact{position:relative;width:900px;padding:50px 50px;text-align:left;display:flex;flex-direction:column;gap:18px}
.fact{border-color:${T.signal}}.say{font-family:'${DISPLAY}','TG Gujarati',sans-serif;font-size:62px;line-height:1.08}
.strike{position:absolute;left:40px;right:40px;top:58%;height:8px;background:#FF3B3B}
.vs-row{display:flex;align-items:center;gap:20px}.side{width:410px;padding:24px;display:flex;flex-direction:column;align-items:center;gap:10px}
.side img{width:100%;height:220px;object-fit:cover;border-radius:16px}.side.win{border-color:${T.signal}}
.vs{width:120px;height:120px;border-radius:50%;background:${T.signal};color:${T.ink};display:flex;align-items:center;justify-content:center;font-family:'${DISPLAY}';font-size:48px}
.rows{display:flex;flex-direction:column;gap:18px;width:940px}.cmp-row{display:grid;grid-template-columns:1fr 1.4fr 1fr;align-items:center;padding:20px 26px;background:${T.ink2}d0;border-radius:20px;font-family:'${DISPLAY}','TG Gujarati';font-size:44px}
.cmp-row .a{color:${T.signal}}.ok{color:#2EE59D}.no{color:#FF4D4D}
.list{display:flex;flex-direction:column;gap:24px;width:100%}.item{display:flex;align-items:center;gap:30px;padding:30px 40px;font-family:'${DISPLAY}','TG Gujarati';font-size:52px;text-transform:uppercase;text-align:left}
.tick{flex:0 0 76px;height:76px;border-radius:18px;background:${T.signal};color:${T.ink};display:flex;align-items:center;justify-content:center;font-size:50px}
.full{position:absolute;inset:-300px -70px -560px;width:calc(100% + 140px);height:1920px;object-fit:cover}.shade{position:absolute;inset:-300px -70px -560px;background:linear-gradient(180deg,transparent 30%,${T.ink}dd 80%)}
.polaroid{width:560px;height:400px;object-fit:cover;border:16px solid #fff;border-bottom-width:50px;transform:rotate(-4deg);box-shadow:0 30px 70px rgba(0,0,0,.6)}
.gallery{display:flex;flex-wrap:wrap;gap:26px;justify-content:center}.gph{width:430px;padding:14px 14px 18px;background:#fff;color:#111;transform:rotate(var(--r));box-shadow:0 24px 60px rgba(0,0,0,.6)}
.gph img{width:100%;height:330px;object-fit:cover}.gph .mono{color:#222;margin-top:10px}
.stack{display:flex;flex-direction:column;gap:26px;align-items:center}.scard{width:820px;height:300px;display:flex;align-items:center;gap:30px;padding:20px;transform:rotate(var(--r))}
.scard img,.scard .draw{width:380px;height:260px;object-fit:cover;border-radius:16px;flex:0 0 auto}.draw{background:${T.ink};padding:20px}
.phone{width:780px;height:1040px;border-radius:60px;background:${T.ink};border:6px solid ${T.graphite};overflow:hidden;display:flex;flex-direction:column}
.ph-head{display:flex;align-items:center;gap:22px;padding:34px;background:${T.ink2};text-align:left}.ph-head img{width:84px;height:84px;object-fit:contain;border-radius:50%;background:#fff}
.ph-name{font-size:40px;font-weight:700}.ph-body{flex:1;display:flex;flex-direction:column;gap:20px;padding:34px;justify-content:flex-end}
.bubble{max-width:82%;padding:24px 30px;border-radius:30px;font-size:40px;line-height:1.25;text-align:left}.bubble.me{align-self:flex-end;background:${T.signal};color:${T.ink};border-bottom-right-radius:8px}
.bubble.them{align-self:flex-start;background:${T.ink2};border:2px solid ${T.graphite};border-bottom-left-radius:8px}.typing{align-self:flex-start;opacity:0;font-size:40px;color:${T.ash};padding:10px 26px;background:${T.ink2};border-radius:30px}
.step{display:flex;align-items:center;gap:26px;padding:26px 30px;text-align:left}.num{flex:0 0 96px;height:96px;border-radius:22px;background:${T.signal};color:${T.ink};font-family:'${DISPLAY}';font-size:46px;display:flex;align-items:center;justify-content:center}
.st-text{flex:1;display:flex;flex-direction:column;gap:8px}.thumb{width:160px;height:120px;object-fit:cover;border-radius:14px}.tape{background:repeating-linear-gradient(90deg,#F7C948 0 18px,#111 18px 20px)}
.tl{position:relative;width:860px;display:flex;flex-direction:column;gap:60px;padding-left:90px;text-align:left}.spine{position:absolute;left:30px;top:10px;bottom:10px;width:6px;background:${T.signal}}
.ms{position:relative;display:flex;align-items:center;gap:30px}.dot{position:absolute;left:-76px;width:40px;height:40px;border-radius:50%;background:${T.ink};border:6px solid ${T.signal}}
.ring{position:relative;width:720px;height:720px}.ring-in{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.logo{width:230px;height:230px;object-fit:contain;filter:drop-shadow(0 10px 40px rgba(0,0,0,.6))}
/* the end card always wears the Top Grills palette (owner, 11 Dec 2026): carbon #18191B, graphite #282A2D,
   warm white #F2EFE9, brushed steel #87969F, champagne gold #C5A572, whatever the reel's theme */
.tg-end .bg-plain{background:radial-gradient(110% 70% at 50% 32%,#282A2D,#18191B)}
.tg-end .bg-dark{background:linear-gradient(180deg,#18191Bcc,#18191Bee)}
.tg-end .bg::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 79px,rgba(135,150,159,.07) 79px 81px)}
.tg-end .display{color:#F2EFE9;-webkit-text-fill-color:#F2EFE9;background:none;text-shadow:0 6px 30px rgba(0,0,0,.5)}
.tg-end .serif{color:#87969F}.tg-end .serif.sig,.tg-end .sig{color:#C5A572;-webkit-text-fill-color:#C5A572}
.tg-end .chip{background:#C5A572;color:#18191B;border:none}
.tg-end .contact b{color:#F2EFE9}.tg-end .contact b.sig{color:#C5A572;-webkit-text-fill-color:#C5A572}.tg-end .mono,.tg-end .kicker,.tg-end .ash{color:#87969F}
.tg-end .chrome-top{color:#87969F}
.tg-end .logo{filter:drop-shadow(0 18px 40px rgba(0,0,0,.6))}
.col.outro{gap:16px;margin-top:-90px}.outro .serif{font-size:62px}.outro .contact{margin-top:6px;gap:10px}.outro .contact b{font-size:42px}.outro .mono{color:${T.bone};opacity:.85}
.contact{display:flex;flex-direction:column;gap:18px;margin-top:20px}.contact>div{display:flex;flex-direction:column;align-items:center;gap:4px}.contact b{font-size:50px;font-weight:800}
.chrome-top{position:absolute;left:60px;right:60px;top:200px;display:flex;justify-content:space-between;font-family:'JetBrains Mono',monospace;font-size:26px;letter-spacing:0.2em;text-transform:uppercase;color:${T.bone}}
#chrome{position:absolute;inset:0;pointer-events:none;z-index:5}
.ticker{position:absolute;left:0;right:0;top:250px;height:46px;overflow:hidden;border-top:1px solid ${T.graphite};border-bottom:1px solid ${T.graphite};background:${T.ink}b0}
#ticker-run{white-space:nowrap;font-family:'JetBrains Mono',monospace;font-size:22px;letter-spacing:0.18em;color:${T.ash};line-height:44px}
.br{position:absolute;width:56px;height:56px;border-color:${T.bone}aa;border-style:solid}.br.tl_{left:40px;top:320px;border-width:3px 0 0 3px}.br.tr_{right:40px;top:320px;border-width:3px 3px 0 0}
.br.bl_{left:40px;bottom:520px;border-width:0 0 3px 3px}.br.brr{right:40px;bottom:520px;border-width:0 3px 3px 0}
.vig{position:absolute;inset:0;background:radial-gradient(130% 95% at 50% 45%,transparent 55%,rgba(0,0,0,${look.vignette ?? 0.5}) 100%)}
.cap{position:absolute;left:0;right:0;top:1360px;display:flex;justify-content:center;z-index:6}
.cbox{max-width:940px;text-align:center;font-family:'${CAPTION}','TG Gujarati',sans-serif;font-weight:800;font-size:56px;line-height:1.2;padding:18px 36px;border-radius:999px}
.cbox.glass-pill,.cbox.underline,.cbox.typewriter,.cbox.glow,.cbox.cascade{background:${T.ink}b8;border:2px solid ${T.signal}66;color:${T.bone}}
.cbox.orange-tile,.cbox.highlight{background:${T.signal};color:${T.ink};border-radius:18px}
.cbox.giant,.cbox.keyword-stack,.cbox.bold-stroke{font-size:82px;color:${T.bone};-webkit-text-stroke:2px ${T.ink};text-shadow:0 6px 24px rgba(0,0,0,.8);text-transform:uppercase}
.cw.key{color:${T.signal}}.cbox.orange-tile .cw.key{color:${T.bone}}
.cbox.tg-end-cap{background:#282A2Df0;border:2px solid #C5A57299;color:#F2EFE9;-webkit-text-stroke:0;border-radius:18px}.cbox.tg-end-cap .cw.key{color:#C5A572}
#fx-flash{position:absolute;inset:0;background:#fff;opacity:0;z-index:8}#fx-leak{position:absolute;inset:-200px;opacity:0;z-index:8;mix-blend-mode:screen;background:radial-gradient(50% 40% at 30% 40%,${T.ember},${T.signal}88 40%,transparent 70%)}
#fx-sweep{position:absolute;inset:0;background:${T.signal};z-index:8}
#fx-slats{position:absolute;inset:0;z-index:8;display:flex;flex-direction:column}#fx-slats .slat{flex:1;background:${T.ink};transform:scaleX(0)}
.sh{position:absolute;left:0;right:0;height:50%;background:#000;z-index:8}#fx-sh-a{top:0}#fx-sh-b{bottom:0}`;

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>${esc(spec.title ?? spec.id)}</title>
<!-- built by scripts/hf_build.mjs from ${esc(path.relative(ROOT, reelDir))}/spec.json — edit the spec, not this file -->
<style>${css}</style></head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${DUR}" data-width="${W}" data-height="${H}" data-fps="${FPS}">
${sections.join("\n")}
<div id="chrome">
  ${ticker ? `<div class="ticker"><div id="ticker-run">${ticker}</div></div>` : ""}
  <div class="br tl_"></div><div class="br tr_"></div><div class="br bl_"></div><div class="br brr"></div><div class="vig"></div>
  <div id="fx-flash"></div><div id="fx-leak"></div><div id="fx-sweep"></div><div id="fx-slats">${'<div class="slat"></div>'.repeat(7)}</div><div class="sh" id="fx-sh-a"></div><div class="sh" id="fx-sh-b"></div>
</div>
${capHtml}
</div>
<script src="assets/gsap.min.js"></script>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
// rest positions of the shared fx layers, set by GSAP (a CSS translate(%) would be read as pixels and add up)
gsap.set("#fx-sweep", { xPercent: -110 }); gsap.set("#fx-sh-a", { yPercent: -100 }); gsap.set("#fx-sh-b", { yPercent: 100 });
${JS.join("\n")}
tl.set({}, {}, ${DUR});
window.__timelines["main"] = tl;
</script>
</body></html>`;

// GSAP ships with HyperFrames' install (engines/hyperframes/node_modules/gsap); a local copy keeps renders offline
const gsapSrc = [path.join(HF_DIR, "node_modules", "gsap", "dist", "gsap.min.js"), path.join(ROOT, "node_modules", "gsap", "dist", "gsap.min.js")].find((f) => fs.existsSync(f));
if (!gsapSrc) throw new Error("gsap is missing: run `npm install` in engines/hyperframes");
fs.copyFileSync(gsapSrc, path.join(HF, "assets", "gsap.min.js"));
fs.writeFileSync(path.join(HF, "index.html"), html);
console.log(`hf: built ${path.relative(ROOT, path.join(HF, "index.html"))} · ${spec.scenes.length} scenes · ${pages.length} caption pages · ${DUR.toFixed(1)} s`);

// ------------------------------------------------------------------ render
const HF_BIN = path.join(HF_DIR, "node_modules", "hyperframes", "dist", "cli.js");
const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1", HYPERFRAMES_NO_UPDATE_CHECK: "1", HYPERFRAMES_NO_AUTO_INSTALL: "1" };
function hf(argv) {
  // npx runs through the shell, which splits on spaces: every argument is quoted there (the folder is "D:\AI Video")
  const q = (a) => (/[\s"&|<>^()]/.test(a) ? `"${String(a).replace(/"/g, '\\"')}"` : a);
  const bin = fs.existsSync(HF_BIN) ? ["node", [HF_BIN, ...argv]] : ["npx", ["--prefix", HF_DIR, "hyperframes", ...argv].map(q)];
  const r = spawnSync(bin[0], bin[1], { cwd: HF, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: bin[0] === "npx", maxBuffer: 1 << 26 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  if (r.status !== 0) throw new Error(`hyperframes ${argv[0]} failed: ${out.trim().split("\n").filter((l) => /error|fail/i.test(l)).slice(-3).join(" | ") || out.trim().split("\n").slice(-3).join(" | ")}`);
  return out;
}

const stillsArg = opt("stills");
if (stillsArg) {
  const out = path.join(reelDir, "stills_raw");
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const times = stillsArg.split(",").map(Number).filter((t) => t >= 0);
  // render the reel once in draft quality, then pull a frame at every time (fast: one pass)
  const tmp = path.join(HF, "stills.mp4");
  hf(["render", ".", "-o", tmp, "--quality", "draft", "--fps", "15", "--quiet"]);
  const missing = [];
  times.forEach((t, k) => {
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-i", tmp, "-frames:v", "1", path.join(out, `${String(k + 1).padStart(2, "0")}.png`)], { encoding: "utf8" });
    if (r.status !== 0) missing.push(`${t}s`);
  });
  if (missing.length) console.warn(`hf: could not grab stills at ${missing.join(", ")}`);
  fs.rmSync(tmp, { force: true });
  console.log(`hf: ${times.length} stills → ${path.relative(ROOT, out)}`);
}

const outArg = opt("render");
if (outArg) {
  const out = path.resolve(ROOT, outArg), silent = path.join(HF, "video.mp4");
  const t0 = Date.now();
  hf(["render", ".", "-o", silent, "--fps", flag("draft") ? "30" : "60", "--quality", flag("draft") ? "draft" : "high", ...(opt("workers") ? ["--workers", opt("workers")] : []), "--quiet"]);
  // the factory's own mix (voice + music + SFX at -14 LUFS) goes on unchanged
  const mux = audioFile
    ? ["-v", "error", "-y", "-i", silent, "-i", audioFile, "-map", "0:v", "-map", "1:a", "-af", "apad", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", out]
    : ["-v", "error", "-y", "-i", silent, "-c", "copy", out];
  const m = spawnSync("ffmpeg", mux, { encoding: "utf8" });
  if (m.status !== 0) throw new Error(`mux failed: ${(m.stderr ?? "").trim().split("\n").pop()}`);
  fs.rmSync(silent, { force: true });
  console.log(`hf: rendered ${path.relative(ROOT, out)} in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
}
