// Usage (from D:\AI Video): node scripts/clip_render.mjs <reel dir> [--draft] [--stills]
// Edits real video clips into a 9:16 reel from <reel dir>/edit.json (written by Claude, see factory/CLIPS.md):
//   1. every shot is cut from its clip (in/out), sped up / slowed down, fitted to 1080x1920, optionally stabilised,
//      given a camera move (push, pull, punch, drift, beat pulses, shake) and a colour grade      → shots/NN.mp4
//   2. cut points can snap to the music's beats; shots are joined with editor transitions (xfade)
//   3. captions (from the voice's word timings), hook text and on-screen texts are drawn with libass (real fonts,
//      outline, the spoken word highlighted), and an outro with the logo and contact block is added
//   4. sound: music (ducked under a voice), the voice (mic polish), the clips' own sound, and sound effects on the
//      cuts and big moments (from factory/sfx/library.json), normalised to -14 LUFS
// Writes master.mp4 (or draft.mp4 with --draft, half size, fast), mix.wav, render.json, and stills/ with --stills.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { aiPython, cutout as aiCutout } from "./ai_tools.mjs";

const dir = process.argv[2];
if (!dir) { console.error("Usage: node scripts/clip_render.mjs <reel dir> [--draft] [--stills]"); process.exit(1); }
const DRAFT = process.argv.includes("--draft"), STILLS = process.argv.includes("--stills");
const W = DRAFT ? 540 : 1080, H = DRAFT ? 960 : 1920, FPS = 30, K = W / 1080; // K: sizes are written for 1080 wide
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return fb; } };
const E = readJson(path.join(dir, "edit.json"), null);
if (!E) { console.error(`no edit.json in ${dir}`); process.exit(1); }
const A = readJson(path.join(dir, "analysis.json"), { clips: [] });
const settings = readJson("factory/settings.json", {});
const facts = readJson("factory/brand/facts.json", {});
const LIB = readJson("factory/sfx/library.json", { roles: {} }).roles;
const MUSIC_LIB = readJson("factory/music/library.json", { tracks: [] }).tracks;
const SHOTS = path.join(dir, DRAFT ? "shots_draft" : "shots");
fs.mkdirSync(SHOTS, { recursive: true });
const FONTS = path.resolve("motion-as-code/app/public/fonts/extra");
// the effects Python: tools/effects-venv on Windows (Scripts/python.exe) and Linux / macOS (bin/python)
const PYFX = ["tools/effects-venv/Scripts/python.exe", "tools/effects-venv/bin/python"].map((p) => path.resolve(p)).find((p) => fs.existsSync(p)) ?? "python3";
const esc = (p) => path.resolve(p).replace(/\\/g, "/").replace(/^([A-Za-z]):/, "$1\\:"); // for filter arguments
const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
const log = (...a) => console.log(...a);
function ff(args, what) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${what}: ${(r.stderr || "").trim().split("\n").filter((l) => !/Task finished|Terminating thread|Nothing was written/.test(l)).slice(-4).join(" | ")}`);
}
/** Integrated loudness (LUFS) of a file, optionally through a filter chain and from a start for a length. */
function lufsOf(f, chain = "", ss = 0, t = 0) {
  const args = ["-hide_banner", "-nostats", ...(ss ? ["-ss", String(ss)] : []), ...(t ? ["-t", String(t)] : []), "-i", f, "-af", `${chain ? `${chain},` : ""}ebur128`, "-f", "null", "-"];
  const out = spawnSync("ffmpeg", args, { encoding: "utf8", maxBuffer: 1 << 26 }).stderr ?? "";
  const m = [...out.matchAll(/\bI:\s+(-?[\d.]+) LUFS/g)].pop();
  return m ? +m[1] : NaN;
}
const probeDur = (f) => +spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout.trim() || 0;

import { GRADES, TRANSITIONS, CANVA_CUTS, expandLayout } from "./clip_spec.mjs";
import { renderMotion, loudnessEnvelope } from "./motion_cards.mjs";
import { renderThree, threeSpan, pinThree, isPinned, isFullFrame } from "./three_layer.mjs";

const ACCENT = (E.accent ?? facts.brand?.accent ?? "#F5B83D").replace("#", "");
const assColor = (hex, a = 0) => `&H${a.toString(16).padStart(2, "0").toUpperCase()}${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`.toUpperCase();

// ------------------------------------------------------------------ the timeline
const clipInfo = (f) => A.clips.find((c) => c.file === f) ?? { duration: probeDur(path.join(dir, f)) };
let shots = [];
for (const s0 of E.shots) {
  const s = expandLayout(s0);
  const ci = clipInfo(s.clip);
  const inT = Math.max(0, +s.in || 0), outT = Math.min(ci.duration || 1e9, +s.out || inT + 1.5);
  const speed = Math.max(0.4, Math.min(3, +s.speed || 1));
  if (s.ramp === "slow-end" || s.ramp === "slow-start") { // an editor's speed ramp: one part at normal speed, the other slowed down
    const cut = s.ramp === "slow-end" ? inT + (outT - inT) * 0.55 : inT + (outT - inT) * 0.4;
    const a = { ...s, in: inT, out: cut, speed: s.ramp === "slow-end" ? speed : 0.45, ramp: null };
    const b = { ...s, in: cut, out: outT, speed: s.ramp === "slow-end" ? 0.45 : speed, ramp: null, transition: "cut", text: null, sfx: [], big: false, fx: null, layout: null, behind: null, "3d": null };
    shots.push(a, b);
  } else shots.push({ ...s, in: inT, out: outT, speed });
}
shots.forEach((s) => { s.dur = (s.out - s.in) / s.speed; });

// music and its beat grid (cuts snap to beats when the track's tempo is known)
const track = E.music ? MUSIC_LIB.find((t) => t.file === E.music) : null;
const musicFile = E.music && fs.existsSync(E.music) ? E.music : null;
const musicStart = +E.musicStart || 0;
const bpm = E.bpm ?? track?.sound?.bpm ?? null, phase = (track?.sound?.beatPhase ?? 0) - musicStart;
const beatLen = bpm ? 60 / bpm : null;
if (beatLen && E.beatSync !== false) {
  // a shot's own "cutEvery" overrides the reel's (a flash-cut intro on half beats inside a 2-beat edit)
  const unitOf = (c) => beatLen * (c === "half" ? 0.5 : c === "2" ? 2 : 1);
  let t = 0;
  shots.forEach((s, i) => {
    const unit = unitOf(s.cutEvery ?? E.cutEvery), minLen = Math.min(0.35, unit * 0.9);
    const tr = TRANSITIONS[s.transition ?? "cut"] ?? TRANSITIONS.cut;
    const start = t - (i ? tr[1] : 0);
    const want = start + s.dur, k = Math.round((want - phase) / unit);
    let end = phase + k * unit;
    if (end - start < minLen) end += unit;
    if (end > start + ((clipInfo(s.clip).duration || 1e9) - s.in) / s.speed) end -= unit;
    if (end - start >= minLen) { s.dur = end - start; s.out = s.in + s.dur * s.speed; }
    t = start + s.dur;
  });
}

// ------------------------------------------------------------------ 1. shots
function moveFilter(s) {
  const D = s.dur.toFixed(3), mv = s.move ?? "none";
  let z = "1", x = "(iw-ow)/2", y = "(ih-oh)/2";
  if (mv === "push") z = `1+0.08*t/${D}`;
  else if (mv === "pull") z = `1.08-0.08*t/${D}`;
  else if (mv === "punch") z = "1+0.1*(1-exp(-t*14))";
  else if (mv === "drift-left" || mv === "drift-right") { z = "1.1"; x = mv === "drift-left" ? `(iw-ow)*(1-t/${D})` : `(iw-ow)*t/${D}`; }
  else if (mv === "beat" && beatLen) z = `1+0.05*exp(-mod(t+${(s.beatOffset ?? 0).toFixed(3)},${beatLen.toFixed(4)})*9)`;
  else if (mv === "shake") { z = "1.06"; x = `(iw-ow)/2+${(18 * K).toFixed(1)}*sin(t*70)*exp(-t*7)`; y = `(ih-oh)/2+${(12 * K).toFixed(1)}*cos(t*55)*exp(-t*7)`; }
  if (z === "1") return "";
  // never below 1: the shot decodes a few frames past its end, and a "pull" there went under 1, the frame got
  // smaller than the crop and ffmpeg crashed (segfault, empty error) on 2026-12-08-clips-bts-big-words shot 8
  return `,scale=w='trunc(${W}*max(1,${z})/2)*2':h=-2:eval=frame,crop=${W}:${H}:x='${x}':y='${y}'`;
}
// AI clips (Google Flow / Veo) carry a small sparkle mark: edit.json "unmark": [x, y, w, h] in the clip's own pixels
// (or per shot) paints it out with delogo before anything else; false on a shot turns it off
function unmarkFilter(s, ci) {
  const m = s.unmark === false ? null : (s.unmark ?? E.unmark);
  if (!Array.isArray(m) || m.length !== 4 || !ci.width) return "";
  const [x, y, w, h] = m.map((v) => Math.round(v));
  if (x < 1 || y < 1 || x + w >= ci.width || y + h >= ci.height) return "";
  return `delogo=x=${x}:y=${y}:w=${w}:h=${h},`;
}
function fitFilter(s, ci) {
  const um = unmarkFilter(s, ci);
  return um + fitFilterBase(s, ci);
}
function fitFilterBase(s, ci) {
  const horizontal = ci.width && ci.height && ci.width > ci.height * 1.1;
  if (horizontal && s.fit === "blur") return `split[bg][fg];[bg]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=${(40 * K).toFixed(0)},eq=brightness=-0.15[bgb];[fg]scale=${W}:-2[fgs];[bgb][fgs]overlay=(W-w)/2:(H-h)/2`;
  const fx = Math.max(0, Math.min(1, s.focus ?? 0.5));
  return `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}:x='(iw-ow)*${fx}':y='(ih-oh)/2'`;
}
// the house cuts (smear, blur-cut): blur on the last frames of the outgoing shot and the first of the incoming one,
// stepped frame by frame like the account's editor (factory/IG-EFFECTS.md §5)
function cutBlur(s, i) {
  const fr = 1 / FPS, D = s.dur, out = [];
  const win = (a, b, f) => out.push(`${f}:enable='between(t,${Math.max(0, a).toFixed(4)},${(b - 0.001).toFixed(4)})'`);
  const dir = (tr, steps, at) => steps.forEach(([k0, k1, r]) => win(at + k0 * fr, at + k1 * fr, tr === "blur-cut" ? `gblur=sigma=${(r * K).toFixed(1)}` : `dblur=angle=${tr === "smear-v" ? 90 : 0}:radius=${(r * K).toFixed(0)}`));
  const inT = s.transition, outT = i + 1 < shots.length ? shots[i + 1].transition : (OUTRO_TR ?? null);
  if (inT === "smear" || inT === "smear-v") dir(inT, [[0, 2, 70], [2, 4, 38], [4, 6, 14]], 0);
  if (inT === "blur-cut") dir(inT, [[0, 1, 24], [1, 2, 15], [2, 3, 8], [3, 4, 3]], 0);
  if (outT === "smear" || outT === "smear-v") dir(outT, [[-2, -1, 30], [-1, 0, 60]], D);
  if (outT === "blur-cut") dir(outT, [[-3, -2, 6], [-2, -1, 14], [-1, 0, 24]], D);
  return out.length ? "," + out.join(",") : "";
}
const HOUSE = (E.captions === "house") || !!E.house;
const HO = typeof E.house === "object" && E.house ? E.house : {};
// another brand than Top Grills (edit.json "brand", 12 Dec 2026): its own corner
// logo, end-card logo, wordmark ("" = the logo already carries the name), palette and contact lines
const BR = typeof E.brand === "object" && E.brand ? E.brand : null;
const END_CARD = HOUSE && HO.endCard !== false && E.outro !== false;
const OUTRO_TR = E.outroTransition ?? (END_CARD ? "leak" : "fade");
// animated end cards (factory/house/endcards.json, owner 12 Dec 2026: "use all one by one as a rotate"): a Top Grills
// house reel takes the next card after the one the newest other reel used and pins it in edit.json house.endStyle, so
// the draft, the stills and every re-render keep it; "classic" (or settings.endCards.rotate false) = the drawn card
const ECM = readJson("factory/house/endcards.json", null);
const END_ANIM = (() => {
  if (!END_CARD || BR || !ECM?.cards?.length || HO.endStyle === "classic" || settings.endCards?.rotate === false) return null;
  let id = HO.endStyle;
  if (!ECM.cards.some((c) => c.id === id)) {
    const used = fs.readdirSync("factory/reels").filter((r) => path.resolve("factory/reels", r) !== path.resolve(dir)).sort()
      .map((r) => readJson(path.join("factory/reels", r, "edit.json"), null)?.house?.endStyle).filter((x) => ECM.cards.some((c) => c.id === x));
    const i = used.length ? ECM.cards.findIndex((c) => c.id === used.at(-1)) : -1;
    id = ECM.cards[(i + 1) % ECM.cards.length].id;
    const ef = path.join(dir, "edit.json"), raw = readJson(ef, {});
    raw.house = { ...(typeof raw.house === "object" && raw.house ? raw.house : {}), endStyle: id };
    fs.writeFileSync(ef, JSON.stringify(raw, null, 2));
  }
  const c = ECM.cards.find((x) => x.id === id), file = path.resolve("factory/house/endcards", `${id}.mp4`);
  if (!fs.existsSync(file)) { // rendered once, then reused by every reel that gets this card
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const r = spawnSync(PYFX, ["-I", path.resolve("scripts/endcards/render.py"), id, file], { encoding: "utf8", maxBuffer: 1 << 26 });
    if (r.status !== 0 || !fs.existsSync(file)) throw new Error(`end card ${id}: ${(r.stderr || r.stdout || "").trim().split("\n").slice(-3).join(" | ")}`);
  }
  return { id, file, seconds: +(c.seconds ?? ECM.seconds ?? 6.5), askY: +(ECM.askY ?? 0.8) };
})();
// the 3D layer (scripts/three_layer.mjs, factory/CLIPS.md "3D layer"): every shot's "3d" items drawn once with three.js
// as see-through frames (kept between renders while an item does not change); laid over the shot below, or behind the
// person with "behind": true (scripts/behind_text.py puts the person back in front)
const THREE_ITEMS = [];
shots.forEach((s, i) => (Array.isArray(s["3d"]) ? s["3d"] : []).forEach((it, j) => {
  if (!it || typeof it !== "object") return;
  const { a, b, dur } = threeSpan(it, s.dur);
  if (!(dur >= 0.3)) { log(`shot ${i + 1}: 3D item ${j + 1} (${it.kind}) starts after the shot ends: left out`); return; }
  const { at, until, behind, dur: _d, ...look } = it;
  THREE_ITEMS.push({ shot: i, a, b, behind: !!behind, item: { ...look, id: `s${String(i + 1).padStart(2, "0")}_${j + 1}`, dur: +dur.toFixed(3) } });
}));
if (THREE_ITEMS.length) {
  try {
    const res = await renderThree(THREE_ITEMS.map((x) => x.item), { W, fps: FPS, outDir: path.join(SHOTS, "three"), log });
    THREE_ITEMS.forEach((x, k) => { x.r = res[k] ?? null; });
  } catch (e) { log(`3D layer failed, the reel is made without it: ${String(e.message ?? e).split("\n")[0]}`); }
}
const threeName = (x) => `${x.item.kind}${x.item.text ? ` "${x.item.text}"` : x.item.to !== undefined ? ` ${x.item.to}` : x.item.label ? ` "${x.item.label}"` : ""}`;
const THREE_CARDS = []; // 3D items in front of the picture, for the face check (shots/motion.json)
let t0 = 0;
const BEHIND_LOG = []; // per shot: the words behind the person and where they landed (saved as behind.json)
for (const [i, s] of shots.entries()) {
  const ci = clipInfo(s.clip), src = path.join(dir, s.clip);
  const tr = TRANSITIONS[s.transition ?? "cut"] ?? TRANSITIONS.cut;
  s.start = i ? t0 - tr[1] : 0; // where this shot begins in the final reel (transitions overlap the previous shot)
  if (beatLen) s.beatOffset = ((s.start - phase) % beatLen + beatLen) % beatLen;
  t0 = s.start + s.dur;
  const out = path.join(SHOTS, `${String(i + 1).padStart(2, "0")}.mp4`);
  const srcDur = s.out - s.in + 0.05;
  const pre = `${fitFilter(s, ci)}`;
  let stab = "";
  if (s.stabilize) {
    const trf = `stab_${i + 1}.trf`;
    const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-hwaccel", "auto", "-ss", String(s.in), "-t", String(srcDur), "-i", path.resolve(src), "-an", "-vf", `${pre},vidstabdetect=shakiness=6:accuracy=9:result=${trf}`, "-f", "null", "-"], { cwd: SHOTS, encoding: "utf8" });
    if (r.status === 0) stab = `,vidstabtransform=input=${trf}:smoothing=18:zoom=3:optzoom=0`;
    else log(`shot ${i + 1}: stabilising failed, using the clip as it is (${(r.stderr || "").trim().split("\n").pop()})`);
  }
  const grade = GRADES[s.grade ?? E.grade ?? "natural"] ?? GRADES.natural;
  const vf = `${pre}${stab},setpts=(PTS-STARTPTS)/${s.speed},fps=${FPS}${moveFilter(s)},${grade}${cutBlur(s, i)},unsharp=5:5:0.4,format=yuv420p,trim=duration=${s.dur.toFixed(3)},setpts=PTS-STARTPTS`;
  const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-hwaccel", "auto", "-ss", String(s.in), "-t", String(srcDur), "-i", path.resolve(src), "-an", "-vf", vf,
    "-c:v", "libx264", "-preset", DRAFT ? "ultrafast" : "veryfast", "-crf", DRAFT ? "24" : "14", "-r", String(FPS), path.resolve(out)], { cwd: SHOTS, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`shot ${i + 1} (${s.clip} ${s.in}-${s.out}s): ${(r.stderr || "").trim().split("\n").slice(-2).join(" | ") || `ffmpeg crashed (exit ${r.status ?? r.signal})`}`);
  s.file = out;
  // BTS layouts (reference/BTS_STYLE_GUIDE.md): several clips in one frame — panels, a 2x2 grid, a scrapbook
  // collage, or the frame shrinking into a card — drawn by scripts/bts_fx.py in place of the plain shot
  const btsFx = (extra, what) => {
    const spec = path.join(SHOTS, `fx_${i + 1}.json`), tmp = out.replace(/\.mp4$/, "_fx.mp4");
    fs.writeFileSync(spec, JSON.stringify({ W, H, fps: FPS, dur: +s.dur.toFixed(3), preset: DRAFT ? "ultrafast" : "veryfast", crf: DRAFT ? 24 : 15, ...extra }));
    const r = spawnSync(PYFX, ["-I", path.resolve("scripts/bts_fx.py"), path.resolve(spec), path.resolve(tmp)], { encoding: "utf8", maxBuffer: 1 << 26 });
    if (r.status === 0 && fs.existsSync(tmp)) { fs.renameSync(tmp, out); log(`shot ${i + 1}: ${what}`); }
    else throw new Error(`shot ${i + 1}: ${what} failed: ${(r.stderr || "").trim().split("\n").slice(-3).join(" | ")}`);
  };
  if (s.layout) {
    const items = s.layout.items.map((it) => ({ ...it, src: path.resolve(dir, it.clip), vf: GRADES[it.grade ?? s.grade ?? E.grade ?? "natural"] ?? GRADES.natural }));
    btsFx({ layout: { ...s.layout, items }, fx: [] }, `${s.layout.kind} layout (${items.length} clips)`);
  }
  // giant words BEHIND the person (the trending "text behind subject" edit): scripts/behind_text.py cuts the person
  // out with a segmentation mask and puts them back in front of the word. "behind": [{text, at, until, color, cy,
  // font, style, sub}] with at/until in seconds inside this shot as it plays in the reel.
  // pinned 3D items (an "install" grill on the balcony opening, an arrow with "pin"): warped onto this shot's picture
  // and tracked with the camera (scripts/three_pin.py) before anything is drawn over it
  for (const x of THREE_ITEMS.filter((y) => y.shot === i && y.r && isPinned(y.item) && !y.r.pinned)) {
    try { x.r = await pinThree(x.r, x.item, { clip: out, at: x.a, W, fps: FPS, log }); }
    catch (e) { log(`shot ${i + 1}: pinning 3D ${threeName(x)} failed, left out: ${String(e.message ?? e).split("\n")[0].slice(0, 160)}`); x.r = null; }
  }
  const b3 = THREE_ITEMS.filter((x) => x.shot === i && x.behind && x.r);
  if ((Array.isArray(s.behind) && s.behind.length) || b3.length) {
    const spec = path.join(SHOTS, `behind_${i + 1}.json`), tmp = out.replace(/\.mp4$/, "_b.mp4");
    // the person matte: BiRefNet (free, scripts/ai_tools.mjs cutout, 16 Dec 2026) is far cleaner than the selfie model
    // (legs, shoulders, hair) but takes 1-4 min a shot on a processor, so "auto" uses it for final renders only.
    // "behindMatte": "auto" | "birefnet" | "selfie" on the shot, in edit.json or in factory/settings.json ai.behindMatte
    const mode = s.behindMatte ?? E.behindMatte ?? settings.ai?.behindMatte ?? "auto";
    let matte = null;
    if (mode === "birefnet" || (mode === "auto" && !DRAFT && aiPython())) {
      // kept per shot picture: a self-check re-render of an unchanged shot reuses its matte (26 vs 3 min a reel)
      const sum = createHash("sha1").update(fs.readFileSync(out)).update(String(settings.ai?.cutoutSize ?? 0)).digest("hex").slice(0, 10);
      const mf = path.join(SHOTS, `matte_${i + 1}_${sum}.mkv`);
      if (fs.existsSync(mf)) { matte = mf; log(`shot ${i + 1}: person matte by BiRefNet (kept from the last render)`); }
      else {
        for (const f of fs.readdirSync(SHOTS)) if (f.startsWith(`matte_${i + 1}_`) || f === `matte_${i + 1}.mkv`) fs.rmSync(path.join(SHOTS, f), { force: true });
        try { const r = aiCutout(out, mf, { size: settings.ai?.cutoutSize ?? 0 }); matte = mf; log(`shot ${i + 1}: person matte by BiRefNet (${r.frames} frames, ${r.secondsPerFrame} s each, ${r.device})`); }
        catch (e) { log(`shot ${i + 1}: BiRefNet matte failed, using the selfie model (${String(e.message).slice(0, 160)})`); }
      }
    }
    const items = [...(Array.isArray(s.behind) ? s.behind : []).map((b) => ({ until: s.dur, ...b })),
      ...b3.map((x) => ({ frames: path.resolve(x.r.dir), at: x.a, until: x.b, fps: FPS, name: threeName(x) }))];
    fs.writeFileSync(spec, JSON.stringify({ items, dim: s.behindDim ?? 0.8, preset: DRAFT ? "ultrafast" : "veryfast", crf: DRAFT ? 24 : 14, ...(matte ? { matte: path.resolve(matte) } : {}) }));
    const py = PYFX;
    const br = spawnSync(py, ["-I", path.resolve("scripts/behind_text.py"), path.resolve(out), path.resolve(tmp), path.resolve(spec)], { encoding: "utf8" });
    // where every word landed (height, share of a letter the person covers, front or behind): the factory's final check reads it
    let placed = null; try { placed = JSON.parse((br.stdout || "").trim().split("\n").pop()).placed ?? null; } catch { /* no report */ }
    BEHIND_LOG.push({ shot: i + 1, ok: br.status === 0 && fs.existsSync(tmp), placed, error: br.status === 0 ? null : (br.stderr || "").trim().split("\n").pop() });
    if (br.status === 0 && fs.existsSync(tmp)) { fs.renameSync(tmp, out); log(`shot ${i + 1}: words behind the person: ${[...(s.behind ?? []).map((b) => b.text ?? (b.lines ?? []).map((l) => l.t ?? "picture").join(" ")), ...b3.map((x) => `3D ${threeName(x)}`)].join(" / ")}`); }
    else log(`shot ${i + 1}: words-behind failed, shot kept without them (${(br.stderr || "").trim().split("\n").pop()})`);
  }
  // 3D items in front of the picture (shot "3d"): their see-through frames over the shot, each from its "at"
  const f3 = THREE_ITEMS.filter((x) => x.shot === i && !x.behind && x.r);
  if (f3.length) {
    const tmp = out.replace(/\.mp4$/, "_3d.mp4"), ins = ["-i", path.resolve(out)];
    let g = "", last = "0:v";
    f3.forEach((x, k) => {
      ins.push("-framerate", String(FPS), "-i", path.resolve(x.r.dir, "f_%04d.png"));
      g += `${g ? ";" : ""}[${k + 1}:v]format=rgba,setpts=PTS-STARTPTS+${x.a.toFixed(3)}/TB[t${k}];[${last}][t${k}]overlay=format=auto:eof_action=pass:enable='between(t,${x.a.toFixed(3)},${x.b.toFixed(3)})'[o${k}]`;
      last = `o${k}`;
      // a full-frame 3D scene (kit, balcony, demo) hides the footage: there is no face under it to keep clear
      if (!isFullFrame(x.item)) THREE_CARDS.push({ id: `3d_${x.item.id}`, design: `3D ${threeName(x)}`, label: `3D ${threeName(x)} (move it: "cx" / "cy", or "behind": true)`, a: s.start + x.a, b: s.start + x.b,
        x: 0, y: 0, w: 1, h: 1, box: x.r.box, dir: path.relative(SHOTS, x.r.dir).replace(/\\/g, "/"), frames: x.r.frames });
    });
    ff([...ins, "-filter_complex", `${g};[${last}]format=yuv420p[v]`, "-map", "[v]", "-c:v", "libx264", "-preset", DRAFT ? "ultrafast" : "veryfast", "-crf", DRAFT ? "24" : "14", "-r", String(FPS), path.resolve(tmp)], `shot ${i + 1} 3D layer`);
    fs.renameSync(tmp, out);
    log(`shot ${i + 1}: 3D ${f3.map(threeName).join(" / ")}`);
  }
  // per-shot BTS effects: REC viewfinder, neon frame, iris, B&W→colour pop, RGB shake, light burst, zoom/spin, freeze tag, words
  // Canva-style cuts (factory/CANVA-EFFECTS.md): drawn on this shot's first frames (cut in) and last frames (the next
  // shot's cut out); chop / brush paint the new shot over the previous shot's last frame
  const cutFx = [];
  const cin = CANVA_CUTS[s.transition], nextT = i + 1 < shots.length ? shots[i + 1].transition : null, cout = CANVA_CUTS[nextT];
  if (i && cin?.in) {
    let under = null;
    if (s.transition === "chop" || s.transition === "brush") {
      under = path.join(SHOTS, `under_${i + 1}.png`);
      const ur = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-sseof", "-0.05", "-i", path.resolve(shots[i - 1].file), "-frames:v", "1", "-update", "1", path.resolve(under)], { encoding: "utf8" });
      if (ur.status !== 0) under = null;
    }
    cutFx.push({ type: "cut-in", kind: s.transition, dur: Math.min(cin.in, s.dur / 2), ...(under ? { under: path.resolve(under) } : {}) });
  }
  if (cout?.out) cutFx.push({ type: "cut-out", kind: nextT, dur: Math.min(cout.out, s.dur / 2) });
  const allFx = [...(Array.isArray(s.fx) ? s.fx : []), ...cutFx];
  if (allFx.length) btsFx({ base: path.resolve(out), fx: allFx }, `effects ${allFx.map((f) => f.kind ?? f.type).join(", ")}`);
  // the clip's own sound (natural sound: drilling, tools, voices) at the editor's level
  if ((s.keepAudio ?? E.keepAudio ?? 0) > 0 && ci.audio !== false) {
    const tempo = [];
    let sp = s.speed; while (sp < 0.5) { tempo.push("atempo=0.5"); sp /= 0.5; } while (sp > 2) { tempo.push("atempo=2"); sp /= 2; } tempo.push(`atempo=${sp.toFixed(4)}`);
    const wav = out.replace(/\.mp4$/, ".wav");
    const ar = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-ss", String(s.in), "-t", String(srcDur), "-i", path.resolve(src), "-vn", "-af", `${tempo.join(",")},atrim=0:${s.dur.toFixed(3)},afade=t=in:d=0.04,afade=t=out:st=${Math.max(0, s.dur - 0.08).toFixed(3)}:d=0.08`, "-ar", "48000", "-ac", "2", path.resolve(wav)], { encoding: "utf8" });
    if (ar.status === 0) s.wav = wav;
    else log(`shot ${i + 1}: the clip's own sound could not be read, left out (${(ar.stderr || "").trim().split("\n").pop()})`);
  }
  log(`shot ${i + 1}/${shots.length}: ${s.clip} ${s.in.toFixed(2)}–${s.out.toFixed(2)}s ×${s.speed} → ${s.dur.toFixed(2)}s ${s.move ?? "none"} ${s.grade ?? E.grade ?? "natural"}${s.stabilize ? " stabilised" : ""}`);
}

// ------------------------------------------------------------------ outro (logo + contact on the last frame, blurred)
const company = facts.company ?? {};
const OUTRO = E.outro === false ? 0 : END_ANIM ? END_ANIM.seconds : +(E.outroSeconds ?? 3.2);
let outro = null;
if (OUTRO && END_ANIM) { // the animated card is the outro clip itself
  outro = path.join(SHOTS, "outro.mp4");
  ff(["-i", END_ANIM.file, "-vf", `scale=${W}:${H},fps=${FPS},format=yuv420p`, "-t", String(OUTRO), "-an", "-c:v", "libx264", "-preset", DRAFT ? "ultrafast" : "veryfast", "-crf", DRAFT ? "24" : "16", "-r", String(FPS), outro], `end card ${END_ANIM.id}`);
} else if (OUTRO) {
  const last = shots.at(-1).file, png = path.join(SHOTS, "last.png");
  ff(["-sseof", "-0.2", "-i", last, "-frames:v", "1", "-update", "1", png], "outro background");
  const logo = path.resolve(settings.logo?.file ?? "factory/brand/logo.png");
  const lw = Math.round(380 * K);
  const inputs = ["-loop", "1", "-t", String(OUTRO), "-i", png], hasLogo = fs.existsSync(logo);
  if (hasLogo) inputs.push("-loop", "1", "-t", String(OUTRO), "-i", logo);
  const g = `[0:v]scale=${W}:${H},gblur=sigma=${Math.round(30 * K)},eq=brightness=-0.32:saturation=0.8,fps=${FPS},format=yuv420p[bg]` +
    (hasLogo ? `;[1:v]scale=${lw}:-1,format=rgba,fade=t=in:st=0.15:d=0.35:alpha=1[lg];[bg][lg]overlay=(W-w)/2:${Math.round(H * 0.2)}:format=auto,format=yuv420p[o]` : ";[bg]null[o]");
  outro = path.join(SHOTS, "outro.mp4");
  ff([...inputs, "-filter_complex", g, "-map", "[o]", "-c:v", "libx264", "-preset", DRAFT ? "ultrafast" : "veryfast", "-crf", DRAFT ? "24" : "16", "-r", String(FPS), "-t", String(OUTRO), outro], "outro");
}

// ------------------------------------------------------------------ 2. join with transitions
const parts = [...shots.map((s) => ({ file: s.file, dur: s.dur, transition: s.transition ?? "cut" })), ...(outro ? [{ file: outro, dur: OUTRO, transition: OUTRO_TR }] : [])];
let graph = parts.map((p, i) => `[${i}:v]fps=${FPS},settb=1/${FPS},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[v${i}]`).join(";");
let prev = "v0", acc = parts[0].dur;
const outroStart = outro ? (() => { let a = parts[0].dur; for (let i = 1; i < parts.length; i++) { const d = (TRANSITIONS[parts[i].transition] ?? TRANSITIONS.cut)[1]; if (i === parts.length - 1) return a - d; a += parts[i].dur - d; } return a; })() : null;
for (let i = 1; i < parts.length; i++) {
  const [name, d] = TRANSITIONS[parts[i].transition] ?? TRANSITIONS.cut;
  const nx = `x${i}`;
  graph += name ? `;[${prev}][v${i}]xfade=transition=${name}:duration=${d}:offset=${(acc - d).toFixed(3)},settb=1/${FPS}[${nx}]` : `;[${prev}][v${i}]concat=n=2:v=1:a=0,settb=1/${FPS}[${nx}]`;
  acc += parts[i].dur - (name ? d : 0); prev = nx;
}
const TOTAL = acc;

// ------------------------------------------------------------------ 3. captions + texts (libass)
const words = [];
const voiceFile = ["voice.mp3", "voice.wav"].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f)) ?? null;
const VOICE_AT = +(E.voiceStart ?? 0.35);
if (voiceFile && fs.existsSync(path.join(dir, "alignment.json"))) {
  const al = readJson(path.join(dir, "alignment.json"), {});
  // letters of any script (Gujarati, Hindi too): stripping to a-z made every Indian word "" and match everything
  const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
  const keys = new Set((al.key_words ?? []).map(norm).filter(Boolean));
  let cur = "", s0 = 0, e0 = 0, tag = false;
  (al.characters ?? []).forEach((ch, i) => {
    if (ch === "[") { tag = true; return; } if (tag) { if (ch === "]") tag = false; return; }
    if (/\s/.test(ch)) { if (cur) words.push({ w: cur, start: s0, end: e0 }); cur = ""; return; }
    if (!cur) s0 = al.character_start_times_seconds[i];
    cur += ch; e0 = al.character_end_times_seconds[i];
  });
  if (cur) words.push({ w: cur, start: s0, end: e0 });
  words.forEach((w) => { w.start += VOICE_AT; w.end += VOICE_AT; w.key = keys.has(norm(w.w)); });
  // spoken numbers → digits (edit.numbers: [{ say: "baarah", show: "12" }]); show "" leaves the words out of the
  // captions (an owner recording that says a phrase the brand rules ban on screen, e.g. ચારસો કિલો)
  for (const n of E.numbers ?? []) {
    const q = String(n.say).toLowerCase().split(/\s+/);
    for (let i = 0; i + q.length <= words.length; i++) {
      if (q.every((x, j) => norm(x) && norm(words[i + j].w) === norm(x))) {
        if (n.show === "") { words.splice(i, q.length); i--; continue; }
        const tail = words[i + q.length - 1].w.match(/[.,?!…:]+$/)?.[0] ?? "";
        words.splice(i, q.length, { w: n.show + tail, start: words[i].start, end: words[i + q.length - 1].end, key: words.slice(i, i + q.length).some((x) => x.key) });
      }
    }
  }
}
const ts = (t) => { t = Math.max(0, t); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return `${h}:${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`; };
const clean = (s) => String(s).replace(/[{}\\]/g, "").replace(/\n/g, "\\N");
const capStyle = E.captions ?? (words.length ? (HOUSE ? "house" : "pop") : "none");
const accent = assColor(ACCENT), white = "&H00FFFFFF", black = "&H00000000";
const S = (n) => Math.round(n * K);
const styles = [
  `Style: Cap,Poppins Black,${S(84)},${white},${white},${black},&H64000000,0,0,0,0,100,100,0,0,1,${S(9)},${S(3)},2,${S(60)},${S(60)},${S(430)},1`,
  `Style: CapClean,Poppins ExtraBold,${S(70)},${white},${white},${black},&H78000000,0,0,0,0,100,100,0,0,1,${S(4)},${S(3)},2,${S(70)},${S(70)},${S(440)},1`,
  `Style: CapBox,Poppins ExtraBold,${S(64)},${white},${white},&H50000000,&H50000000,0,0,0,0,100,100,0,0,3,${S(14)},0,2,${S(80)},${S(80)},${S(440)},1`,
  `Style: CapWord,Poppins ExtraBold,${S(66)},${white},${white},${black},&H70000000,0,0,0,0,100,100,0,0,1,0,${S(3)},5,${S(40)},${S(40)},0,1`,
  `Style: CapPop,Poppins Black,${S(108)},${white},${white},${black},&H50000000,0,0,0,0,100,100,0,0,1,${S(7)},${S(4)},2,${S(60)},${S(60)},${S(470)},1`,
  `Style: CapGlow,Poppins Black,${S(108)},&HFF000000,&HFF000000,${accent.replace(/^&H00/i, "&H80")},&HFF000000,0,0,0,0,100,100,0,0,1,${S(14)},0,2,${S(60)},${S(60)},${S(470)},1`,
  `Style: CapGiant,Anton,${S(150)},${white},${white},${black},&H64000000,0,0,0,0,100,100,0,0,1,${S(8)},${S(4)},2,${S(40)},${S(40)},${S(520)},1`,
  `Style: Title,Anton,${S(150)},${white},${white},${black},&H64000000,0,0,0,0,100,100,1,0,1,${S(7)},${S(4)},8,${S(60)},${S(60)},${S(330)},1`,
  `Style: Hook,Anton,${S(170)},${white},${white},${black},&H64000000,0,0,0,0,100,100,1,0,1,${S(8)},${S(5)},8,${S(50)},${S(50)},${S(300)},1`,
  `Style: Label,Poppins ExtraBold,${S(60)},${white},${white},&H40000000,&H40000000,0,0,0,0,100,100,1,0,3,${S(16)},0,8,${S(80)},${S(80)},${S(560)},1`,
  `Style: Number,Anton,${S(260)},${accent},${white},${black},&H64000000,0,0,0,0,100,100,0,0,1,${S(10)},${S(6)},5,${S(40)},${S(40)},0,1`,
  `Style: OutroBig,Anton,${S(150)},${white},${white},${black},&H64000000,0,0,0,0,100,100,3,0,1,${S(6)},${S(4)},5,${S(50)},${S(50)},0,1`,
  `Style: OutroText,Poppins ExtraBold,${S(66)},${white},${white},${black},&H64000000,0,0,0,0,100,100,0,0,1,${S(4)},${S(3)},5,${S(50)},${S(50)},0,1`,
];
const ev = [];
// windows where a word group (behind lockup) is on screen, with the words it already shows
const normW = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const lockWins = shots.flatMap((s) => [].concat(s.behind ?? []).filter((b) => Array.isArray(b?.lines)).map((b) => ({
  a: s.start + (b.at ?? 0), b: s.start + (b.until ?? s.dur),
  words: new Set(b.lines.flatMap((l) => String(l.t ?? "").split(/\s+/)).map(normW).filter(Boolean)) })));
const pop = "{\\fad(70,110)\\fscx70\\fscy70\\t(0,170,\\fscx100\\fscy100)}";
// captions: phrases of 2–4 words; the spoken word highlighted
if (capStyle !== "none" && capStyle !== "house" && words.length) {
  const maxN = capStyle === "bold-stroke" || capStyle === "pop" ? 3 : 4, chunks = [];
  let c = [];
  for (const w of words) { c.push(w); if (c.length >= maxN || /[.,?!…:।—]$/.test(w.w)) { chunks.push(c); c = []; } }
  if (c.length) chunks.push(c);
  chunks.forEach((ch, ci) => {
    // the next chunk appears 0.05 s before its first word (below): end this one there, so two lines never overlap
    const end = Math.min(ch.at(-1).end + 0.25, (chunks[ci + 1]?.[0].start ?? 1e9) - 0.05, outroStart ?? 1e9);
    if (capStyle === "word") {
      // the reference look: ONE white word at chest height, never over the face; quiet while a word group (lockup) is
      // up, unless the word is not in it (then it still shows, small, under the group)
      const y = Math.round(H * +(E.captionY ?? 0.56));
      ch.forEach((w, k) => {
        const a = w.start, b = Math.min(ch[k + 1]?.start ?? end, end);
        if (b <= a) return;
        const n = normW(w.w);
        if (lockWins.some((L) => a < L.b && b > L.a && L.words.has(n))) return;
        ev.push(`Dialogue: 1,${ts(a)},${ts(b)},CapWord,,0,0,0,,{\\an5\\pos(${W / 2},${y})\\fscx88\\fscy88\\t(0,90,\\fscx100\\fscy100)}${clean(w.w.replace(/[,…:]+$/, ""))}`);
      });
      return;
    }
    if (capStyle === "pop") {
      // 10 Dec 2026, owner: "not a stylish captions". The trending karaoke look, drawn by libass so Gujarati and Hindi
      // letters join correctly: 2–3 heavy words slide up into place over a soft accent glow, the spoken word turns the
      // accent colour and pops, starred key words stay coloured once said.
      // a shot's "captionY" (0 top … 1 bottom: the caption's bottom edge) lifts or lowers the line off a number the
      // shot shows (drawn counters, 12 Dec 2026: the caption covered "0 enquiries" and the reach pill)
      const capShot = shots.find((s) => ch[0].start >= s.start && ch[0].start < s.start + s.dur);
      const X = W / 2, Y = capShot?.captionY != null ? Math.round(H * +capShot.captionY) : Math.round(H - S(470)), up =(t) => (/[a-z]/i.test(t) && !/[\u0900-\u0DFF]/.test(t) ? t.toUpperCase() : t);
      const plain = ch.map((x) => clean(up(x.w))).join(" ");
      ev.push(`Dialogue: 0,${ts(ch[0].start - 0.05)},${ts(end)},CapGlow,,0,0,0,,{\\an2\\move(${X},${Y + S(26)},${X},${Y},0,140)\\blur${S(10)}\\fad(120,120)}${plain}`);
      ch.forEach((w, k) => {
        const a = k === 0 ? ch[0].start - 0.05 : w.start, b = Math.min(ch[k + 1]?.start ?? end, end);
        if (b <= a) return;
        const txt = ch.map((x, j) => (j === k ? `{\\c${accent}\\fscx118\\fscy118\\t(0,140,\\fscx106\\fscy106)}${clean(up(x.w))}{\\r}` : x.key && j < k ? `{\\c${accent}}${clean(up(x.w))}{\\r}` : clean(up(x.w)))).join(" ");
        ev.push(`Dialogue: 1,${ts(a)},${ts(b)},CapPop,,0,0,0,,${k === 0 ? `{\\an2\\move(${X},${Y + S(26)},${X},${Y},0,140)\\fad(120,0)}` : `{\\an2\\pos(${X},${Y})}`}${txt}`);
      });
      return;
    }
    if (capStyle === "giant") {
      ch.forEach((w, k) => ev.push(`Dialogue: 1,${ts(w.start)},${ts(Math.min(ch[k + 1]?.start ?? end, end))},CapGiant,,0,0,0,,{\\fscx75\\fscy75\\t(0,120,\\fscx100\\fscy100)}${w.key ? `{\\c${accent}}` : ""}${clean(w.w.replace(/[.,?!…:]+$/, "").toUpperCase())}`));
      return;
    }
    const style = capStyle === "clean" ? "CapClean" : capStyle === "boxed" ? "CapBox" : "Cap";
    const up = (s) => (capStyle === "bold-stroke" ? s.toUpperCase() : s);
    ch.forEach((w, k) => {
      const a = k === 0 ? ch[0].start - 0.05 : w.start, b = Math.min(ch[k + 1]?.start ?? end, end);
      if (b <= a) return;
      const txt = ch.map((x, j) => (j === k ? `{\\c${accent}${capStyle === "bold-stroke" ? "\\fscx110\\fscy110" : ""}}${clean(up(x.w))}{\\r}` : x.key && j < k ? `{\\c${accent}}${clean(up(x.w))}{\\r}` : clean(up(x.w)))).join(" ");
      ev.push(`Dialogue: 1,${ts(a)},${ts(b)},${style},,0,0,0,,${k === 0 ? "{\\fscx92\\fscy92\\t(0,90,\\fscx100\\fscy100)}" : ""}${txt}`);
    });
  });
}
// hook + on-screen texts
// Indian scripts (Gujarati, Devanagari …) break apart with letter spacing: libass then can't join the letters
// Gujarati: Hind Vadodara (fonts/extra, the Poppins captions' partner from the same foundry); Nirmala UI only when
// the file is missing (team, 9 Dec 2026: the system font looked nothing like the reference)
const INDIC_FONT = process.env.REEL_INDIC_FONT || E.indicFont || (fs.existsSync(path.join(FONTS, "HindVadodara-Bold.ttf")) ? "Hind Vadodara" : "Nirmala UI");
const ind = (t) => (/[ऀ-෿]/.test(t) ? "{\\fsp0}" : "");
// hook "y" (optional, 0 top … 1 bottom): the hook's top edge, e.g. under a drawn phone's clock instead of over it
const hookAt = E.hook?.y != null ? `{\\an8\\pos(${Math.round(W / 2)},${Math.round(H * +E.hook.y)})}` : "";
if (E.hook?.text) ev.push(`Dialogue: 2,${ts(0.05)},${ts(E.hook.until ?? Math.min(2.4, shots[0].dur + 0.3))},Hook,,0,0,0,,${pop}${hookAt}${ind(String(E.hook.text))}${clean(String(E.hook.text).toUpperCase())}`);
shots.forEach((s) => {
  for (const tx of [].concat(s.text ?? [])) {
    if (!tx) continue;
    const o = typeof tx === "string" ? { text: tx } : tx, st = o.style ?? "title";
    const a = s.start + (o.at ?? 0.08), b = Math.min(s.start + (o.until ?? s.dur), TOTAL);
    const style = st === "label" ? "Label" : st === "number" ? "Number" : "Title";
    // "y" (0 top … 1 bottom, optional): where the text's top edge sits, e.g. below a face instead of the style's default row
    const at = o.y != null ? `{\\an8\\pos(${Math.round(W / 2)},${Math.round(H * +o.y)})}` : "";
    ev.push(`Dialogue: 2,${ts(a)},${ts(b)},${style},,0,0,0,,${pop}${at}${ind(String(o.text))}${clean(st === "label" ? o.text : String(o.text).toUpperCase())}`);
  }
});
// outro text
if (outroStart !== null && !END_CARD) {
  const a = outroStart + 0.35, b = TOTAL;
  const lines = [[company.name ?? facts.name ?? "", "OutroBig", 0.5], [company.tagline ?? E.tagline ?? "", "OutroText", 0.6], [company.phone ? `📞 ${company.phone}` : "", "OutroText", 0.7], [company.instagram ?? "", "OutroText", 0.77], [company.website ?? "", "OutroText", 0.84]];
  lines.filter(([t]) => t).forEach(([t, st, y], k) => ev.push(`Dialogue: 3,${ts(a + k * 0.12)},${ts(b)},${st},,0,0,0,,{\\an5\\pos(${W / 2},${Math.round(H * y)})\\fad(180,0)}${ind(t) ? `{\\fsp0\\fn${INDIC_FONT}\\b1}` : ""}${clean(t.replace(/📞\s*/, ""))}`));
}
// on an animated end card the last voice line is still being said: the reel's save / comment ask (house.endAsk, else
// the last shot's last text) stays readable at the bottom of the card, clear of the contact lines
if (END_ANIM && outroStart !== null) {
  const ask = HO.endAsk ?? [].concat(shots.at(-1)?.text ?? []).map((t) => (typeof t === "string" ? t : t?.text)).filter(Boolean).at(-1);
  if (ask) ev.push(`Dialogue: 3,${ts(outroStart + 0.6)},${ts(TOTAL)},Label,,0,0,0,,{\\an5\\pos(${Math.round(W / 2)},${Math.round(H * END_ANIM.askY)})\\fad(300,0)}${ind(String(ask))}${clean(ask)}`);
}
const assFile = path.join(SHOTS, "texts.ass");
// Poppins / Anton have no Gujarati or Devanagari letters: libass then fell back to a random system font whose spaces
// almost vanish ("ફક્ત2ઇંચનો"). Indian-script reels use Nirmala UI (bold), which ships with Windows 10/11 and has both.
if (/[ऀ-෿]/.test(ev.join(" "))) styles.forEach((s, i) => {
  const f = s.split(",");
  if (/^Style: Outro/.test(f[0])) return; // the outro card is English (phone, handle, website)
  f[1] = INDIC_FONT; f[7] = "-1"; styles[i] = f.join(",");
});
fs.writeFileSync(assFile, `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n${styles.join("\n")}\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${ev.join("\n")}\n`);
// ------------------------------------------------------------------ 3b. the house edit (factory/IG-EFFECTS.md)
// Face bubbles (the presenter talking in a circle over b-roll) are laid in here; captions, cards, callouts, the logo,
// light leaks and the end card come from scripts/house_overlay.py as one transparent video laid over everything.
const extraIns = []; // inputs after the shots
const shotAt = (t) => shots.find((s) => t >= s.start - 1e-3 && t < s.start + s.dur) ?? shots.at(-1);
const clean2 = (w) => String(w).replace(/^[“"'(]+|[”"')]+$/g, "").replace(/[,.…:;!]+$/g, "");
// a spoken word (or phrase) → its start time in the reel, the first one at or after `after`
function when(v, after = 0, rel = 0) {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "number") return rel + v;
  const q = String(v).split(/\s+/).map(normW).filter(Boolean);
  for (let i = 0; i + q.length <= words.length; i++) {
    if (words[i].start < after - 0.05) continue;
    if (q.every((x, j) => normW(words[i + j].w) === x)) return words[i].start;
  }
  log(`house: "${v}" is not spoken after ${after.toFixed(2)} s: left out`);
  return null;
}
const hev = [];
let bubbleIdx = 0;
for (const b of [].concat(E.bubbles ?? [])) {
  const sh = Array.isArray(b.shots) && b.shots.length ? b.shots.map((n) => shots[n - 1]).filter(Boolean) : null;
  const from = sh ? sh[0].start : when(b.from, 0), to = sh ? sh.at(-1).start + sh.at(-1).dur : when(b.to, from ?? 0);
  const clip = b.clip && fs.existsSync(path.join(dir, b.clip)) ? b.clip : null;
  if (from === null || to === null || !clip || to - from < 0.3) { log(`bubble ${JSON.stringify(b).slice(0, 80)}: needs clip, and shots or from/to: left out`); continue; }
  const twin = shots.find((s) => s.clip === clip);
  const cdur = clipInfo(clip).duration || 0;
  let inT = Math.max(0, b.in ?? (twin ? twin.in + (from - twin.start) * twin.speed : 0));
  if (cdur && inT + (to - from) > cdur) inT = Math.max(0, cdur - (to - from) - 0.05); // never run past the clip's end
  const D = Math.round((W * (b.size ?? 0.35)) / 2) * 2, cx = W * (b.x ?? 0.76), cy = H * (b.y ?? 0.225);
  const x0 = Math.round(cx - D / 2), y0 = Math.round(cy - D / 2), dur = to - from;
  const cr = b.crop ?? {}, cs = cr.size ?? 0.62, ccx = cr.x ?? 0.5, ccy = cr.y ?? 0.33;
  extraIns.push("-ss", inT.toFixed(3), "-t", (dur + 0.2).toFixed(3), "-i", path.resolve(dir, clip));
  const k = parts.length + bubbleIdx++, sz = `min(iw*${cs},ih)`;
  graph += `;[${k}:v]fps=${FPS},crop=w='${sz}':h='${sz}':x='max(0,min(iw-ow,iw*${ccx}-ow/2))':y='max(0,min(ih-oh,ih*${ccy}-oh/2))',scale=${D}:${D},${GRADES[b.grade ?? E.grade ?? "natural"] ?? GRADES.natural},format=yuva444p,` +
    `geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='255*clip(${D / 2}-hypot(X-${D / 2},Y-${D / 2}),0,1)',fade=t=in:st=0:d=0.1:alpha=1,fade=t=out:st=${Math.max(0, dur - 0.1).toFixed(3)}:d=0.1:alpha=1,setpts=PTS-STARTPTS+${from.toFixed(3)}/TB[bb${k}]` +
    `;[${prev}][bb${k}]overlay=x=${x0}:y=${y0}:eof_action=pass:enable='between(t,${from.toFixed(3)},${to.toFixed(3)})'[bo${k}]`;
  prev = `bo${k}`;
  if ((b.ring ?? 5) > 0) hev.push({ type: "ring", a: from, b: to, x: x0, y: y0, d: D, ring: b.ring ?? 5 });
  log(`face bubble: ${clip} from ${inT.toFixed(2)} s, on screen ${from.toFixed(2)}–${to.toFixed(2)} s`);
}
// "shade": 0.35 — the older house reels' black gradient over the bottom of the frame (under the captions), off on the end card
if (+E.shade > 0) {
  const sh = Math.min(0.7, +E.shade), shPng = path.join(SHOTS, "shade.png"), y0 = (1 - sh).toFixed(3);
  ff(["-f", "lavfi", "-i", `color=c=black:s=${W}x${H},format=rgba,geq=r=0:g=0:b=0:a='if(lt(Y,H*${y0}),0,235*pow((Y-H*${y0})/(H*${sh}),1.4))'`, "-frames:v", "1", shPng], "shade");
  const k = parts.length + bubbleIdx++;
  extraIns.push("-loop", "1", "-t", TOTAL.toFixed(2), "-i", path.resolve(shPng));
  graph += `;[${prev}][${k}:v]overlay=format=auto:enable='lt(t,${(outroStart ?? TOTAL).toFixed(2)})'[vsh]`;
  prev = "vsh";
}
// motion cards (factory/CLIPS.md "Motion cards"): Creator Motion 70 designs drawn by scripts/motion_cards.mjs as PNG
// frames and laid over the cut under the captions; { design, at | say, until | dur, zone | y, x, theme, props, sfx }
let motionCards = [];
if (Array.isArray(E.motion) && E.motion.length) {
  const end = (outroStart ?? TOTAL) - 0.05, plan = [];
  E.motion.forEach((m, j) => {
    const a = typeof m.at === "number" ? m.at : when(m.say ?? m.at, 0);
    if (a === null || a === undefined) return;
    const b = Math.min(end, typeof m.until === "number" ? m.until : when(m.until, a) ?? a + (+m.dur || 3));
    if (!(b - a >= 0.5)) { log(`motion card ${j + 1} (${m.design}): ends before it starts or after the footage: left out`); return; }
    plan.push({ ...m, id: `m${String(j + 1).padStart(2, "0")}`, a, b });
  });
  const env = voiceFile ? loudnessEnvelope(voiceFile, { fps: FPS, offset: VOICE_AT, total: TOTAL }) : null;
  motionCards = await renderMotion(plan, { W, fps: FPS, outDir: path.join(SHOTS, "motion"), envelope: env, log });
  for (const c of motionCards) {
    const k = parts.length + extraIns.filter((x) => x === "-i").length;
    extraIns.push("-framerate", String(FPS), "-i", path.resolve(c.dir, "f_%04d.png"));
    graph += `;[${k}:v]format=rgba,setpts=PTS-STARTPTS+${c.a.toFixed(3)}/TB[mc${k}];[${prev}][mc${k}]overlay=x=${c.x}:y=${c.y}:format=auto:eof_action=pass:enable='between(t,${c.a.toFixed(3)},${c.b.toFixed(3)})'[mo${k}]`;
    prev = `mo${k}`;
  }
}
// for the face check (scripts/face_cover_check.py): where each motion card and each 3D item in front is, as shares of the frame
if (motionCards.length || THREE_CARDS.length) fs.writeFileSync(path.join(SHOTS, "motion.json"), JSON.stringify({ W, H, fps: FPS, cards: [
  ...motionCards.map((c) => ({ id: c.id, design: c.design, a: c.a, b: c.b, x: c.x / W, y: c.y / H, w: c.w / W, h: c.h / H, dir: path.relative(SHOTS, c.dir).replace(/\\/g, "/"), frames: c.frames })),
  ...THREE_CARDS] }, null, 1));
else fs.rmSync(path.join(SHOTS, "motion.json"), { force: true });
graph += `;[${prev}]ass=filename='${esc(assFile)}':fontsdir='${esc(FONTS)}'[vass]`;
prev = "vass";
if (HOUSE) {
  const capEnd = outroStart ?? TOTAL;
  const heroes = new Set((HO.heroes ?? []).flatMap((h) => String(h).split(/\s+/)).map(normW));
  const scripts = (HO.scripts ?? []).map((x) => ({ after: normW(x.after), text: x.text }));
  // phrases: up to 5 words, broken at punctuation and pauses; one hero (the starred key word, else the longest word)
  if (capStyle === "house" && words.length) {
    // small joining words (ki, ka, hai …) are never the big word, even when the voice starred them
    const SMALLW = new Set(["ki", "ka", "ke", "ko", "se", "me", "mein", "hai", "hain", "aur", "to", "bhi", "ek", "ya", "na", "the", "a", "an", "of", "and", "is", "in", "on", "for", "ne", "jo"]);
    const isKey = (w) => (w.key || heroes.has(normW(w.w))) && !SMALLW.has(normW(w.w));
    const phrases = []; let c = [];
    words.forEach((w) => {
      if (w.start >= capEnd - 0.05) return;
      if (c.length && w.start - c.at(-1).end > 0.6) { phrases.push(c); c = []; }
      // one hero per phrase: a second key word (not right after the first) starts a new phrase
      if (c.length && isKey(w) && !isKey(c.at(-1)) && c.some(isKey)) { phrases.push(c); c = []; }
      c.push(w);
      if (c.length >= 5 || /[.,?!…:।—]$/.test(w.w)) { phrases.push(c); c = []; }
    });
    if (c.length) phrases.push(c);
    // a leftover of 1–2 plain words ("hai?", "rahe hain") joins the phrase before it instead of becoming a hero
    for (let i = phrases.length - 1; i > 0; i--) {
      const ph = phrases[i], pv = phrases[i - 1];
      if (ph.length <= 2 && !ph.some(isKey) && ph[0].start - pv.at(-1).end < 0.6 && pv.length + ph.length <= 7) { pv.push(...ph); phrases.splice(i, 1); }
    }
    phrases.forEach((ph, pi) => {
      const next = phrases[pi + 1]?.[0].start ?? capEnd;
      const quiet = next - ph.at(-1).end > 0.35;
      const b = Math.min(quiet ? ph.at(-1).end + 0.45 : next - 0.02, next - 0.02, capEnd);
      const a = ph[0].start - 0.03, sh = shotAt(ph[0].start);
      if (b <= a || sh.caption === "none") return;
      if (lockWins.some((L) => a < L.b && b > L.a)) return; // a word group behind the person is up
      if (sh.caption === "small") {
        ph.forEach((w, k) => hev.push({ type: "word", a: w.start - 0.02, b: Math.min(ph[k + 1]?.start ?? b, b), text: clean2(w.w).toLowerCase(), y: sh.captionY ?? 0.6 }));
        return;
      }
      let h = ph.findIndex(isKey);
      if (h < 0) h = ph.reduce((m, w, j) => (normW(w.w).length > normW(ph[m].w).length && !SMALLW.has(normW(w.w)) ? j : m), 0);
      const h2 = ph[h + 1] && isKey(ph[h + 1]) && normW(ph[h].w).length + normW(ph[h + 1].w).length <= 14 ? h + 1 : h;
      const heroText = ph.slice(h, h2 + 1).map((w) => clean2(w.w).replace(/[?]/g, "")).join(" ");
      const sc = scripts.find((x) => x.after === normW(heroText.replace(/\s+/g, "")) || x.after === normW(ph[h2].w));
      hev.push({ type: "cap", a, b, fade: quiet, y: sh.captionY ?? E.captionY ?? 0.66, entry: sh.entry ?? HO.entry ?? "wipe",
        lead: ph.slice(0, h).map((w) => ({ w: clean2(w.w).toLowerCase(), t: w.start })),
        hero: { text: heroText, t: ph[h].start },
        tail: ph.slice(h2 + 1).map((w) => ({ w: clean2(w.w).toLowerCase(), t: w.start })),
        script: sc ? { text: sc.text, t: ph[h2].end + 0.12 } : null });
    });
  }
  // house titles for music edits (no voice to time the captions): { at, until, lead, hero, tail, script, entry, y }
  // in reel seconds; lead/tail words land one by one (every 0.12 s), the hero 0.15 s after the lead
  // or { shot: n } (1-based): the title holds that shot, from 0.12 s after it starts ("at" then counts inside the shot)
  for (const T of [].concat(HO.titles ?? [])) {
    const S = T.shot ? shots[T.shot - 1] : null;
    if (T.shot && !S) continue;
    const a = S ? S.start + 0.12 + (+T.at || 0) : +T.at;
    const b = S ? (T.until != null ? S.start + +T.until : (shots[T.shot]?.start ?? S.start + S.dur) - 0.08) : +(T.until ?? a + 1.6);
    if (!(b > a)) continue;
    const ws = (s) => String(s ?? "").split(/\s+/).filter(Boolean);
    const lead = ws(T.lead).map((w, k) => ({ w: w.toLowerCase(), t: a + k * 0.12 }));
    const ht = a + lead.length * 0.12 + (lead.length ? 0.15 : 0);
    const tail = ws(T.tail).map((w, k) => ({ w: w.toLowerCase(), t: ht + 0.35 + k * 0.12 }));
    hev.push({ type: "cap", a: a - 0.03, b, fade: true, y: T.y ?? E.captionY ?? 0.66, entry: T.entry ?? HO.entry ?? "wipe",
      lead, hero: { text: String(T.hero ?? ""), t: ht }, tail, script: T.script ? { text: T.script, t: ht + 0.3 } : null });
  }
  // glass cards (reel times or spoken words): { kind: equation|status (checklist + stepper retired), title, at, until, items }
  const cards = [].concat(E.cards ?? []).map((c) => ({ ...c, a: when(c.at ?? c.say, 0) })).filter((c) => c.a !== null).sort((x, y) => x.a - y.a);
  cards.forEach((c, j) => {
    const b = when(c.until, c.a) ?? Math.min(cards[j + 1]?.a ?? 1e9, c.a + 5, capEnd);
    const items = (c.items ?? []).map((it) => {
      const t = when(it.at ?? it.say ?? it.text, c.a) ?? c.a + 0.2;
      const t2 = it.then !== undefined ? when(it.then, t) : it.state === "no" ? t : null;
      return { text: it.text, t, t2, state: it.state ?? "done", ok: it.ok !== false, pill: it.pill, result: !!it.result, cta: !!it.cta };
    });
    hev.push({ type: "card", a: c.a, b, kind: c.kind ?? "checklist", title: c.title ?? "", items, ...(c.x !== undefined && { x: c.x }), ...(c.y !== undefined && { y: c.y }), ...(c.w !== undefined && { w: c.w }) });
  });
  // callout pills pinned to a spot in a shot: { at, until (seconds in the shot) or say, x, y (the dot), lx, ly (the pill), label }
  shots.forEach((s) => (s.callouts ?? []).forEach((co) => {
    const a = typeof co.at === "number" ? s.start + co.at : when(co.at ?? co.say ?? co.label, s.start) ?? s.start + 0.2;
    const b = typeof co.until === "number" ? s.start + co.until : s.start + s.dur;
    hev.push({ type: "callout", a, b, x: co.x ?? 0.5, y: co.y ?? 0.5, lx: co.lx, ly: co.ly, label: co.label ?? "" });
  }));
  shots.forEach((s, i) => { if (i && (s.transition === "leak" || s.transition === "leak-long")) hev.push({ type: "leak", t: s.start, long: s.transition === "leak-long" }); });
  if (outroStart !== null && (OUTRO_TR === "leak" || OUTRO_TR === "leak-long")) hev.push({ type: "leak", t: outroStart, long: OUTRO_TR === "leak-long" });
  if (HO.logo !== false) hev.push({ type: "logo", a: 0, b: capEnd });
  if (END_CARD && outroStart !== null && !END_ANIM) {
    // the owner's rule: no office / street address in a reel; the end card carries the handle, the website and the phone
    const addr = HO.lines ?? (BR ? [BR.instagram, BR.website] : [company.instagram, company.website]);
    const phone = HO.phone ?? (BR ? [].concat(BR.phones ?? BR.phone ?? []) : String(company.phone ?? "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, ""));
    hev.push({ type: "end", a: outroStart, b: TOTAL + 0.1, address: addr.filter(Boolean), phone, pin: false });
  }
  if (hev.length) {
    const hs = path.join(SHOTS, "house.json"), hm = path.join(SHOTS, "house.mov");
    fs.writeFileSync(hs, JSON.stringify({ W, H, fps: FPS, total: TOTAL, theme: HO.theme ?? "mint", accent: HO.accent ?? BR?.accent, logo: path.resolve(BR?.logo ?? settings.logo?.file ?? "factory/brand/logo.png"),
    ...(BR ? { endLogo: path.resolve(BR.endLogo ?? BR.logo), wordmark: BR.wordmark ?? "", palette: BR.palette ?? null, endLogoWidth: BR.endLogoWidth ?? null } : {}), topInset: Math.min(0.2, +E.letterbox || 0), events: hev })); // the logo sits below the cinema bar
    const py = PYFX;
    const r = spawnSync(py, ["-I", path.resolve("scripts/house_overlay.py"), path.resolve(hs), path.resolve(hm)], { encoding: "utf8", maxBuffer: 1 << 26 });
    if (r.status !== 0) throw new Error(`house overlay: ${(r.stderr || "").trim().split("\n").slice(-4).join(" | ")}`);
    const k = parts.length + extraIns.filter((x) => x === "-i").length;
    extraIns.push("-i", path.resolve(hm));
    graph += `;[${prev}][${k}:v]overlay=format=auto:eof_action=pass,format=yuv420p[vh]`;
    prev = "vh";
    const n = (ty) => hev.filter((e) => e.type === ty).length;
    log(`house: ${n("cap")} captions, ${n("word")} b-roll words, ${n("card")} cards, ${n("callout")} callouts, ${n("leak")} light leaks, ${n("ring")} bubbles${n("end") ? ", end card" : ""}${n("logo") ? ", logo" : ""}`);
  }
}
// reel-level film look: "letterbox": 0.1 (bar height as a share of the frame, off on the end card) and "grain": 0–30
{
  const lbEnd = outroStart ?? TOTAL;
  const lb = +E.letterbox || 0, gr = Math.min(30, +E.grain || 0);
  if (lb > 0) { const bh = Math.round(H * Math.min(0.2, lb)); graph += `;[${prev}]drawbox=x=0:y=0:w=iw:h=${bh}:color=black:t=fill:enable='lt(t,${lbEnd.toFixed(2)})',drawbox=x=0:y=ih-${bh}:w=iw:h=${bh}:color=black:t=fill:enable='lt(t,${lbEnd.toFixed(2)})'[vlb]`; prev = "vlb"; }
  if (gr > 0) { graph += `;[${prev}]noise=alls=${gr}:allf=t,format=yuv420p[vgr]`; prev = "vgr"; }
}
graph += `;[${prev}]null[vout]`;

// ------------------------------------------------------------------ 4. sound
const fileUse = {};
function pick(role, n = 0) {
  const files = (LIB[role]?.files ?? []).filter((f) => fs.existsSync(f));
  if (!files.length) return null;
  const order = files.slice().sort((a, b) => (hash(`${dir}:${a}`) % 997) - (hash(`${dir}:${b}`) % 997));
  return order[n % order.length];
}
function peakOf(file) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"], { maxBuffer: 1 << 28 });
  const s = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength >> 1);
  let m = 0, at = 0; for (let i = 0; i < s.length; i++) if (Math.abs(s[i]) > m) { m = Math.abs(s[i]); at = i; }
  return { at: at / 8000, db: m > 0 ? 20 * Math.log10(m / 32768) : -20, len: s.length / 8000 };
}
const sfx = []; // [time of the peak, role, extra dB, variant]
const roleCount = {};
const add = (t, role, db = 0) => { if (t < 0 || t > TOTAL) return; sfx.push([t, role, db, roleCount[role] = (roleCount[role] ?? -1) + 1]); };
shots.forEach((s, i) => {
  const tr = TRANSITIONS[s.transition ?? "cut"] ?? TRANSITIONS.cut;
  if (i && tr[2] && E.sfxOnCuts !== false) add(s.start + tr[1] * 0.5, tr[2], -2);
  for (const r of [].concat(s.sfx ?? [])) add(s.start + 0.04, r);
  if (s.big) { add(s.start + 0.02, "reverse", -2); add(s.start + 0.03, "sub", -4); add(s.start + 0.02, "impact", 0); }
});
if (E.hook && E.hookHit !== false) { add(0.06, "impact", 0); add(0.07, "sub", -5); }
if (outroStart !== null) add(outroStart + 0.4, "shine", -3);
const usedFiles = {};
for (const x of sfx) { const f = pick(x[1], x[3]); if (f) { x.push(f); usedFiles[f] ??= peakOf(f); } }
const cues = sfx.filter((x) => x[4]);
// the motion cards' own sound effects: each file starts on its cue (the mix places a cue by its peak, so the peak's
// offset is added), at the card's level (-10 dB in the skill ≈ a peak of -16 dBFS here)
for (const c of motionCards) for (const q of c.cues) { const P = (usedFiles[q.file] ??= peakOf(q.file)); cues.push([q.t + P.at, "motion", q.gainDb + 6, 0, q.file]); }
const ins = [], fx = [], mixLabels = [];
let idx = 0;
const voiceChain = "highpass=f=80,equalizer=f=220:t=q:w=1.1:g=-2,equalizer=f=3400:t=q:w=1.3:g=2.2,acompressor=threshold=0.09:ratio=2.8:attack=6:release=140:makeup=1.5,deesser=i=0.35,aecho=0.85:0.6:13|21:0.07|0.045";
if (voiceFile) {
  ins.push("-i", voiceFile); const v = idx++;
  fx.push(`[${v}:a]aresample=48000,${voiceChain},pan=stereo|c0=c0|c1=c0,adelay=${Math.round(VOICE_AT * 1000)}:all=1,apad=whole_dur=${TOTAL.toFixed(3)},asplit=2[vo][vkey]`);
  mixLabels.push("[vo]");
}
if (musicFile) {
  const needs = musicStart + TOTAL + 0.5, mlen = probeDur(musicFile);
  if (mlen > 0 && mlen < needs) { ins.push("-stream_loop", "-1"); log(`music is ${mlen.toFixed(1)} s, the reel needs ${needs.toFixed(1)} s: looping it`); }
  ins.push("-i", musicFile); const m = idx++;
  // 10 Dec 2026, owner: "no bg music" in the glass reel. A fixed -17 dB on a quiet documentary track put the bed 11 LU
  // under the voice before the ducking took more: on a phone speaker it was gone. Under a voice the level now comes
  // from the measured loudness of both: the music sits "musicUnder" LU under the polished voice before the dip (default 4: about 7 LU under once the
  // ducking dips it while a word is spoken, like the trending reels the team sends).
  let mdb = E.musicDb ?? -9;
  if (voiceFile) {
    const under = +(E.musicUnder ?? settings.audio?.musicUnderVoice ?? 4);
    const vL = lufsOf(voiceFile, voiceChain), mL = lufsOf(musicFile, "", musicStart, Math.min(TOTAL, 60));
    mdb = Number.isFinite(vL) && Number.isFinite(mL) ? Math.max(-30, Math.min(6, vL - under - mL)) : (settings.audio?.musicDb ?? -12);
    log(`music level: voice ${vL?.toFixed?.(1)} LUFS, track ${mL?.toFixed?.(1)} LUFS → ${mdb.toFixed(1)} dB (${under} LU under the voice)${E.musicDb !== undefined ? "; edit.json musicDb is ignored under a voice (use musicUnder)" : ""}`);
  }
  fx.push(`[${m}:a]aresample=48000,atrim=${musicStart}:${(musicStart + TOTAL + 0.5).toFixed(3)},asetpts=PTS-STARTPTS,volume=${mdb}dB,afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, TOTAL - 1.8).toFixed(3)}:d=1.8${voiceFile ? "[m0];[m0][vkey]sidechaincompress=threshold=0.06:ratio=2.5:attack=30:release=500[mu]" : "[mu]"}`);
  mixLabels.push("[mu]");
} else if (voiceFile) fx.push("[vkey]anullsink");
shots.forEach((s) => {
  if (!s.wav) return;
  ins.push("-i", s.wav); const k = idx++;
  const g = s.keepAudio ?? E.keepAudio ?? 0, db = (20 * Math.log10(Math.max(0.01, g))).toFixed(1);
  fx.push(`[${k}:a]volume=${db}dB${voiceFile ? ",volume=-4dB" : ""},adelay=${Math.round(s.start * 1000)}:all=1[ca${k}]`);
  mixLabels.push(`[ca${k}]`);
});
cues.forEach(([t, role, db, , f], j) => {
  ins.push("-i", f); const k = idx++;
  const P = usedFiles[f], target = LIB[role]?.peakDb ?? -12, gain = (target - P.db + db).toFixed(1);
  const start = Math.max(0, t - P.at), trim = ["metal", "tool"].includes(role) ? `atrim=0:${(P.at + 0.9).toFixed(2)},afade=t=out:st=${(P.at + 0.55).toFixed(2)}:d=0.35,` : "";
  const lr = role === "whoosh" || role === "swoosh" ? `,aeval=exprs='val(0)*(0.55-${j % 2 ? 0.45 : -0.45}*(2*min(t/${Math.max(0.3, Math.min(1.2, P.len)).toFixed(2)},1)-1))|val(1)*(0.55+${j % 2 ? 0.45 : -0.45}*(2*min(t/${Math.max(0.3, Math.min(1.2, P.len)).toFixed(2)},1)-1))':c=stereo` : "";
  fx.push(`[${k}:a]aresample=48000,${trim}pan=stereo|c0=c0|c1=c0${lr},volume=${gain}dB,adelay=${Math.round(start * 1000)}:all=1[s${k}]`);
  mixLabels.push(`[s${k}]`);
});
const mixWav = path.join(dir, DRAFT ? "mix_draft.wav" : "mix.wav");
if (mixLabels.length) {
  fx.push(`${mixLabels.join("")}amix=inputs=${mixLabels.length}:normalize=0:duration=longest,atrim=0:${TOTAL.toFixed(3)},acompressor=threshold=0.25:ratio=2:attack=10:release=200,alimiter=limit=0.5:attack=4:release=80:level=false,loudnorm=I=${settings.audio?.targetLufs ?? -14}:TP=-1.5:LRA=11,alimiter=limit=0.84:attack=2:release=50:level=false,aresample=48000[aout]`);
  ff([...ins, "-filter_complex", fx.join(";"), "-map", "[aout]", "-c:a", "pcm_s16le", mixWav], "sound mix");
  // second pass: one-pass loudnorm + the last limiter land ~1.5 LU under the target (Windows Not Balcony: -15.6 LUFS,
  // the scorecard's Audio 4/5). Measure the mix and lift / lower it to the target, a limiter keeping the peaks.
  { const want = settings.audio?.targetLufs ?? -14;
    for (let k = 0; k < 2; k++) {
      const got = lufsOf(mixWav); if (!Number.isFinite(got) || Math.abs(got - want) <= 0.5) break;
      const tmp = mixWav.replace(/\.wav$/, "_lv.wav");
      ff(["-i", mixWav, "-af", `volume=${(want - got).toFixed(2)}dB,alimiter=limit=0.84:attack=2:release=50:level=false`, "-c:a", "pcm_s16le", tmp], "loudness pass");
      fs.renameSync(tmp, mixWav); log(`loudness ${got} LUFS → target ${want}`);
    } }
} else ff(["-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo`, "-t", TOTAL.toFixed(3), mixWav], "silent track");

// ------------------------------------------------------------------ 5. picture + sound → master
const outFile = path.join(dir, DRAFT ? "draft.mp4" : "master.mp4");
const vIns = parts.flatMap((p) => ["-i", p.file]);
ff([...vIns, ...extraIns, "-i", mixWav, "-filter_complex", graph, "-map", "[vout]", "-map", `${parts.length + extraIns.filter((x) => x === "-i").length}:a`, "-c:v", "libx264", "-preset", DRAFT ? "ultrafast" : "medium", "-crf", DRAFT ? "24" : "16",
  "-pix_fmt", "yuv420p", "-r", String(FPS), "-c:a", "aac", "-b:a", "320k", "-t", TOTAL.toFixed(3), "-movflags", "+faststart", outFile], "final picture");
const info = { at: new Date().toISOString(), draft: DRAFT, duration: +TOTAL.toFixed(2), fps: FPS, outroStart: outroStart === null ? null : +outroStart.toFixed(2), bpm, beatSynced: !!(beatLen && E.beatSync !== false),
  shots: shots.map((s) => ({ clip: s.clip, in: +s.in.toFixed(2), out: +s.out.toFixed(2), speed: s.speed, start: +s.start.toFixed(2), end: +(s.start + s.dur).toFixed(2), transition: s.transition ?? "cut", move: s.move ?? "none", grade: s.grade ?? E.grade ?? "natural" })),
  motion: motionCards.map((c) => ({ design: c.design, start: +c.a.toFixed(2), end: +c.b.toFixed(2), y: c.y })),
  three: THREE_ITEMS.map((x) => ({ shot: x.shot + 1, kind: x.item.kind, what: threeName(x), start: +(shots[x.shot].start + x.a).toFixed(2), end: +(shots[x.shot].start + x.b).toFixed(2), behind: x.behind, drawn: !!x.r, box: x.r?.box ?? null })),
  captions: capStyle, words: words.length, sfx: cues.map(([t, r, , , f]) => ({ t: +t.toFixed(2), role: r, file: f })), music: musicFile, voice: !!voiceFile };
fs.writeFileSync(path.join(dir, DRAFT ? "render_draft.json" : "render.json"), JSON.stringify(info, null, 1));
fs.writeFileSync(path.join(dir, DRAFT ? "behind_draft.json" : "behind.json"), JSON.stringify({ at: info.at, shots: BEHIND_LOG }, null, 1));

// ------------------------------------------------------------------ stills for review: the middle of each shot + the outro
if (STILLS) {
  const sd = path.join(dir, "stills");
  fs.rmSync(sd, { recursive: true, force: true }); fs.mkdirSync(sd, { recursive: true });
  // the middle of each shot, each 3D item once it has landed, and the outro
  const times = [...shots.map((s) => s.start + Math.min(s.dur * 0.55, s.dur - 0.1)),
    ...THREE_ITEMS.filter((x) => x.r).map((x) => shots[x.shot].start + Math.min(x.a + 1.1, (x.a + x.b) / 2 + 0.3, x.b - 0.1)),
    ...(outroStart !== null ? [TOTAL - 0.3] : [])].sort((p, q) => p - q).filter((t, k, a) => !k || t - a[k - 1] > 0.25);
  times.forEach((t, k) => ff(["-ss", t.toFixed(3), "-i", outFile, "-frames:v", "1", "-q:v", "3", path.join(sd, `${String(k + 1).padStart(2, "0")}_${t.toFixed(1)}s.jpg`)], `still ${k + 1}`));
  log(`stills: ${times.length} in stills/`);
}
log(`${path.basename(outFile)}: ${TOTAL.toFixed(2)} s, ${shots.length} shots${bpm ? `, ${info.beatSynced ? "cut on the beat" : "not beat-synced"} (${Math.round(bpm)} bpm)` : ""}, captions ${capStyle} (${words.length} words), ${cues.length} sound effects${musicFile ? `, music ${path.basename(musicFile)}` : ""}${voiceFile ? ", voice" : ""}`);
