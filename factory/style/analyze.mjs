// Usage (from D:\AI Video): node factory/style/analyze.mjs <reference video> <out dir>
// Measures a reference reel so a style pack can copy its look:
//   - format: size, fps, duration
//   - pacing: every cut (scene-change detection), shot lengths, cuts per second
//   - colour: 8-colour palette (k-means) with shares, brightness, saturation, contrast
//   - motion: frame-to-frame change (how busy / calm the camera and graphics are)
//   - audio: loudness, tempo (BPM) estimate, how "punchy" the soundtrack is
//   - images for Claude to look at: contact sheets every 0.5 s and one frame from the middle of every shot
// Writes <out>/analysis.json, <out>/sheets/sheet_N.jpg, <out>/shots/shot_NN.jpg
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { soundProfile } from "../../scripts/audio_profile.mjs";

const [video, out] = process.argv.slice(2);
if (!video || !out) { console.error("Usage: node factory/style/analyze.mjs <video> <out dir>"); process.exit(2); }
fs.mkdirSync(path.join(out, "sheets"), { recursive: true });
fs.mkdirSync(path.join(out, "shots"), { recursive: true });
const ff = (args, opts = {}) => spawnSync("ffmpeg", ["-hide_banner", "-v", "error", ...args], { maxBuffer: 1 << 30, ...opts });

// ---------------------------------------------------------------- format
const probe = JSON.parse(spawnSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", video], { encoding: "utf8" }).stdout);
const vs = probe.streams.find((s) => s.codec_type === "video");
const as = probe.streams.find((s) => s.codec_type === "audio");
const duration = +probe.format.duration;
const [fn, fd] = (vs.avg_frame_rate || vs.r_frame_rate).split("/").map(Number);
const fmt = { width: vs.width, height: vs.height, fps: +(fn / (fd || 1)).toFixed(2), duration: +duration.toFixed(2), aspect: vs.width > vs.height ? "landscape" : vs.width === vs.height ? "square" : "vertical", hasAudio: !!as };

// ---------------------------------------------------------------- cuts / pacing
// PySceneDetect (scripts/scene_cuts.py, tools/effects-venv) finds the cuts under light leaks, whips and in very bright
// footage that ffmpeg's single scene threshold misses (10 of 21 checked cuts vs 20 of 21); ffmpeg is the fallback
function findCuts() {
  const py = path.resolve("tools/effects-venv/Scripts/python.exe");
  if (fs.existsSync(py)) {
    const r = spawnSync(py, ["-I", path.resolve("scripts/scene_cuts.py"), path.resolve(video)], { encoding: "utf8", maxBuffer: 1 << 26 });
    try { if (r.status === 0) return { by: "pyscenedetect", cuts: JSON.parse(r.stdout.trim().split("\n").pop()).filter((t) => t > 0.15) }; } catch {}
  }
  const sc = spawnSync("ffmpeg", ["-hide_banner", "-i", video, "-an", "-vf", "select='gt(scene,0.30)',showinfo", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  return { by: "ffmpeg", cuts: [...sc.stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => +(+m[1]).toFixed(2)).filter((t, i, a) => t > 0.15 && (i === 0 || t - a[i - 1] > 0.12)) };
}
const { by: cutsBy, cuts } = findCuts();
const bounds = [0, ...cuts, duration];
const shots = bounds.slice(0, -1).map((s, i) => ({ start: s, end: bounds[i + 1], len: +(bounds[i + 1] - s).toFixed(2) }));
const lens = shots.map((s) => s.len).sort((a, b) => a - b);
const pct = (arr, p) => arr.length ? arr[Math.min(arr.length - 1, Math.floor(p * arr.length))] : 0;
const pacing = { cutsBy, cuts: cuts.length, cutsPerSecond: +(cuts.length / duration).toFixed(2), medianShot: pct(lens, 0.5), shortestShot: lens[0] ?? duration, longestShot: lens.at(-1) ?? duration, cutTimes: cuts,
  feel: cuts.length / duration > 1.2 ? "very fast (beat-cut)" : cuts.length / duration > 0.5 ? "fast" : cuts.length / duration > 0.2 ? "medium" : "slow / few cuts (motion graphics or long takes)" };

// ---------------------------------------------------------------- images for review
const W = 64, H = Math.round((64 * vs.height) / vs.width);
const step = duration > 40 ? 1 : 0.5;
const nSheetFrames = Math.floor(duration / step);
const tile = vs.width > vs.height ? "5x5" : "6x4";
const per = tile === "5x5" ? 25 : 24;
const tw = vs.width > vs.height ? 384 : 180, th = Math.round((tw * vs.height) / vs.width);
for (let s = 0; s * per < nSheetFrames; s++) {
  ff(["-ss", String(s * per * step), "-i", video, "-frames:v", "1", "-vf", `fps=1/${step},scale=${tw}:${th},drawtext=text='%{pts\\:hms}':x=4:y=4:fontsize=12:fontcolor=yellow:box=1:boxcolor=black@0.6,tile=${tile}`, "-q:v", "4", "-y", path.join(out, "sheets", `sheet_${s + 1}.jpg`)]);
}
const shotFrames = shots.slice(0, 30).map((s, i) => {
  const t = s.start + s.len / 2, f = path.join(out, "shots", `shot_${String(i + 1).padStart(2, "0")}.jpg`);
  ff(["-ss", t.toFixed(2), "-i", video, "-frames:v", "1", "-vf", `scale=-2:${Math.min(960, vs.height)}`, "-q:v", "3", "-y", f]);
  return { shot: i + 1, t: +t.toFixed(2), file: path.relative(out, f).replace(/\\/g, "/") };
});

// ---------------------------------------------------------------- colour (k-means on 2 fps thumbnails)
const rgb = ff(["-i", video, "-vf", `fps=2,scale=${W}:${H}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout;
const px = [];
for (let i = 0; i + 2 < rgb.length; i += 3 * 3) px.push([rgb[i], rgb[i + 1], rgb[i + 2]]);
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
const sample = px.length > 30000 ? Array.from({ length: 30000 }, () => px[Math.floor(rnd() * px.length)]) : px;
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
let cent = [sample[Math.floor(rnd() * sample.length)]];
while (cent.length < 8) { // k-means++ seeding
  const ds = sample.map((p) => Math.min(...cent.map((c) => d2(p, c)))); const tot = ds.reduce((a, b) => a + b, 0);
  let r = rnd() * tot, k = 0; while (r > ds[k] && k < ds.length - 1) r -= ds[k++]; cent.push(sample[k]);
}
let assign = [];
for (let it = 0; it < 14; it++) {
  assign = sample.map((p) => { let b = 0, bd = Infinity; cent.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; b = j; } }); return b; });
  cent = cent.map((c, j) => { const m = sample.filter((_, i) => assign[i] === j); return m.length ? [0, 1, 2].map((k) => m.reduce((a, p) => a + p[k], 0) / m.length) : c; });
}
const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
const lum = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
const sat = (c) => { const mx = Math.max(...c), mn = Math.min(...c); return mx ? (mx - mn) / mx : 0; };
const palette = cent.map((c, j) => ({ hex: hex(c), share: +(assign.filter((a) => a === j).length / sample.length).toFixed(3), lum: +lum(c).toFixed(2), sat: +sat(c).toFixed(2) })).sort((a, b) => b.share - a.share);
const L = sample.map(lum);
const color = {
  palette,
  brightness: +(L.reduce((a, b) => a + b, 0) / L.length).toFixed(2),
  darkShare: +(L.filter((v) => v < 0.2).length / L.length).toFixed(2),
  saturation: +(sample.map(sat).reduce((a, b) => a + b, 0) / sample.length).toFixed(2),
  contrast: +(pct([...L].sort((a, b) => a - b), 0.95) - pct([...L].sort((a, b) => a - b), 0.05)).toFixed(2),
  accentCandidates: palette.filter((p) => p.sat > 0.45 && p.lum > 0.25).map((p) => p.hex),
};
color.mood = color.brightness < 0.25 ? "dark" : color.brightness > 0.6 ? "bright" : "mid";

// ---------------------------------------------------------------- motion (10 fps grey thumbnails)
const g = ff(["-i", video, "-vf", `fps=10,scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"]).stdout;
const fsz = W * H, diffs = [];
for (let f = fsz; f + fsz <= g.length; f += fsz) { let s = 0; for (let i = 0; i < fsz; i++) s += Math.abs(g[f + i] - g[f - fsz + i]); diffs.push(s / fsz / 255); }
const ds = [...diffs].sort((a, b) => a - b);
const motion = { mean: +(diffs.reduce((a, b) => a + b, 0) / (diffs.length || 1)).toFixed(3), p90: +pct(ds, 0.9).toFixed(3), still: +(diffs.filter((d) => d < 0.01).length / (diffs.length || 1)).toFixed(2) };
motion.feel = motion.mean > 0.08 ? "very busy" : motion.mean > 0.04 ? "lively" : motion.mean > 0.015 ? "smooth" : "calm";

// ---------------------------------------------------------------- audio: loudness, tempo, punch
let audio = null;
if (as) {
  const lu = spawnSync("ffmpeg", ["-hide_banner", "-i", video, "-vn", "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 }).stderr;
  const I = +(lu.match(/I:\s+(-?[\d.]+) LUFS/g)?.pop()?.match(/-?[\d.]+/)?.[0] ?? NaN);
  const pcm = ff(["-i", video, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"]).stdout;
  const s = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 1);
  const hop = 80, env = []; // 100 Hz energy envelope
  for (let i = 0; i + hop <= s.length; i += hop) { let a = 0; for (let j = 0; j < hop; j++) a += (s[i + j] / 32768) ** 2; env.push(Math.sqrt(a / hop)); }
  const onset = env.map((v, i) => Math.max(0, v - (env[i - 1] ?? v)));
  let best = 0, bpm = 0;
  for (let b = 70; b <= 180; b++) { const lag = Math.round(6000 / b); let c = 0; for (let i = lag; i < onset.length; i++) c += onset[i] * onset[i - lag]; if (c > best) { best = c; bpm = b; } }
  // strong onsets: above mean + 2.5 std, at least 120 ms apart
  const mean = onset.reduce((a, b) => a + b, 0) / onset.length, sd = Math.sqrt(onset.reduce((a, b) => a + (b - mean) ** 2, 0) / onset.length);
  let peaks = 0, last = -99; onset.forEach((v, i) => { if (v > mean + 2.5 * sd && i - last >= 12) { peaks++; last = i; } });
  audio = { loudnessLufs: I, bpm, punchesPerSecond: +(peaks / duration).toFixed(2), silenceShare: +(env.filter((v) => v < 0.01).length / env.length).toFixed(2) };
}

// sound profile (tempo, beats, energy, sound-effect pattern): copied as numbers, never the audio itself
const sound = as ? soundProfile(video, cuts) : null;
if (sound) fs.writeFileSync(path.join(out, "sound.json"), JSON.stringify(sound, null, 2));

const analysis = { video: path.resolve(video), analysedAt: new Date().toISOString(), format: fmt, pacing, color, motion, audio, sound,
  shots: shots.map((s, i) => ({ ...s, frame: shotFrames[i]?.file ?? null })),
  sheets: fs.readdirSync(path.join(out, "sheets")).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/))).map((f) => `sheets/${f}`), sheetStep: step };
fs.writeFileSync(path.join(out, "analysis.json"), JSON.stringify(analysis, null, 2));
console.log(JSON.stringify({ format: fmt, pacing: { ...pacing, cutTimes: undefined }, color: { ...color, palette: palette.slice(0, 5).map((p) => `${p.hex} ${Math.round(p.share * 100)}%`) }, motion, audio, sheets: analysis.sheets.length, shots: shotFrames.length }, null, 2));
