// Usage (from D:\AI Video): node scripts/clip_analyze.mjs <reel dir>
// Looks at every clip in <reel dir>/clips/ so Claude can choose the moments like an editor:
//   - probe: length, size, orientation (iPhone rotation applied), fps, audio
//   - every 0.5 s: motion (how much changes), sharpness (blur), brightness, loudness of the clip's own sound
//   - a contact sheet per clip: a frame every 0.5 s with its time stamped on it  → <reel dir>/sheets/clip_NN.jpg
// Writes <reel dir>/analysis.json. Uses hardware decoding when the laptop has it (4K HEVC is heavy).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const dir = process.argv[2];
if (!dir) { console.error("Usage: node scripts/clip_analyze.mjs <reel dir>"); process.exit(1); }
const CLIPS = path.join(dir, "clips"), SHEETS = path.join(dir, "sheets");
fs.mkdirSync(SHEETS, { recursive: true });
const FONT = path.resolve("motion-as-code/app/public/fonts/extra/Inter-VF.ttf").replace(/\\/g, "/").replace(/^([A-Za-z]):/, "$1\\:");
const STEP = 0.5;

const sh = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28 });
function probe(file) {
  const r = sh("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate:stream_side_data=rotation:format=duration", "-of", "json", file]);
  const j = JSON.parse(r.stdout || "{}");
  const v = (j.streams ?? []).find((s) => s.codec_type === "video"), a = (j.streams ?? []).find((s) => s.codec_type === "audio");
  if (!v) return null;
  const rot = Math.abs(Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0)) % 180 === 90;
  const [n, d] = String(v.r_frame_rate ?? "30/1").split("/").map(Number);
  const w = rot ? v.height : v.width, h = rot ? v.width : v.height;
  return { duration: +Number(j.format?.duration ?? 0).toFixed(2), width: w, height: h, orientation: h > w * 1.1 ? "vertical" : w > h * 1.1 ? "horizontal" : "square", fps: Math.round(n / (d || 1)), audio: !!a };
}

/** Per 0.5 s: motion (YDIF = mean change from the previous frame), brightness (YAVG), blur — from a small 10 fps copy. */
function videoStats(file) {
  const r = sh("ffmpeg", ["-hide_banner", "-v", "error", "-hwaccel", "auto", "-i", file, "-an", "-vf",
    "fps=10,scale=180:-2,format=gray,blurdetect=block_width=32:block_height=32,signalstats,metadata=print:file=-", "-f", "null", "-"]);
  const motion = [], blur = [], bright = [];
  let slot = 0, first = true;
  for (const line of r.stdout.split(/\r?\n/)) {
    const f = line.match(/^frame:\d+\s+pts:\S+\s+pts_time:([\d.]+)/);
    if (f) { slot = Math.floor(+f[1] / STEP); continue; }
    const m = line.match(/^lavfi\.(blur|signalstats\.YAVG|signalstats\.YDIF)=([-\d.]+)/);
    if (!m) continue;
    if (m[1] === "blur") (blur[slot] ??= []).push(+m[2]);
    else if (m[1].endsWith("YAVG")) (bright[slot] ??= []).push(+m[2]);
    else { if (first) { first = false; continue; } (motion[slot] ??= []).push(+m[2]); }
  }
  const avg = (a) => (a?.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const n = Math.max(motion.length, blur.length, bright.length);
  return Array.from({ length: n }, (_, i) => ({ motion: avg(motion[i]), blur: avg(blur[i]), bright: avg(bright[i]) }));
}

/** Loudness of the clip's own sound per 0.5 s (dB RMS). */
function audioStats(file) {
  const r = sh("ffmpeg", ["-hide_banner", "-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", "16000", "-af", `asetnsamples=n=${16000 * STEP}:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-`, "-f", "null", "-"]);
  return [...r.stdout.matchAll(/RMS_level=([-\d.inf]+)/g)].map((m) => (Number.isFinite(+m[1]) ? Math.round(+m[1]) : -90));
}

function sheet(file, idx, duration) {
  const out = path.join(SHEETS, `clip_${String(idx).padStart(2, "0")}.jpg`);
  const n = Math.max(1, Math.ceil(duration / STEP)), cols = 8, rows = Math.ceil(n / cols);
  const vf = `fps=1/${STEP},scale=200:-2,drawtext=fontfile='${FONT}':text='%{eif\\:trunc(t+0.01)\\:d}.%{eif\\:mod(trunc(t*10+0.1)\\,10)\\:d}s':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4,tile=${cols}x${rows}:padding=4:color=0x111111`;
  const r = sh("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-hwaccel", "auto", "-i", file, "-frames:v", "1", "-vf", vf, "-q:v", "3", out]);
  if (r.status !== 0) throw new Error(`contact sheet for ${file}: ${r.stderr.trim().split("\n").pop()}`);
  return out;
}

const files = fs.readdirSync(CLIPS).filter((f) => /\.(mov|mp4|m4v|mkv|webm|avi)$/i.test(f)).sort();
if (!files.length) { console.error(`no clips in ${CLIPS}`); process.exit(1); }
const clips = [];
files.forEach((f, i) => {
  const file = path.join(CLIPS, f), p = probe(file);
  if (!p) { clips.push({ file: `clips/${f}`, error: "not a video" }); return; }
  const vs = videoStats(file), au = p.audio ? audioStats(file) : [];
  const segs = vs.map((s, k) => ({ t: +(k * STEP).toFixed(1), motion: s.motion === null ? null : +s.motion.toFixed(1), sharp: s.blur === null ? null : +Math.max(0, 10 - s.blur).toFixed(1), bright: s.bright === null ? null : Math.round(s.bright), loud: au[k] ?? null }));
  // the best 1.5 s windows: sharp, well lit, with some (not too much) motion
  const score = (s) => (s.sharp ?? 5) * 1 + (s.bright !== null ? -Math.abs(s.bright - 120) / 30 : 0) + (s.motion !== null ? Math.min(s.motion, 12) / 4 - Math.max(0, s.motion - 25) / 5 : 0);
  const best = segs.map((s, k) => ({ t: s.t, sc: [0, 1, 2].reduce((a, j) => a + (segs[k + j] ? score(segs[k + j]) : -5), 0) })).sort((a, b) => b.sc - a.sc).slice(0, 3).map((x) => x.t);
  const shaky = segs.filter((s) => (s.motion ?? 0) > 22).length / Math.max(1, segs.length);
  clips.push({ n: i + 1, file: `clips/${f}`, ...p, sheet: path.relative(dir, sheet(file, i + 1, p.duration)).replace(/\\/g, "/"), shaky: +shaky.toFixed(2), bestMoments: best, segments: segs });
  console.log(`${f}: ${p.duration}s ${p.width}x${p.height} ${p.orientation} ${p.fps}fps${p.audio ? " +audio" : ""} · best at ${best.join(", ")} s${shaky > 0.3 ? " · shaky" : ""}`);
});
fs.writeFileSync(path.join(dir, "analysis.json"), JSON.stringify({ at: new Date().toISOString(), step: STEP, clips }, null, 1));
console.log(`analysis.json: ${clips.length} clips, ${clips.reduce((a, c) => a + (c.duration ?? 0), 0).toFixed(1)} s of footage`);
