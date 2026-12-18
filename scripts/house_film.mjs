// Ready-made 3D product films for reels (factory/house/films.json; owner, 18 Dec 2026: the Blender close-up grill
// assembly, "Yes, use it", after the grill drawn over balcony footage was refused as "disgusting").
//
// Usage (from D:\AI Video):
//   node scripts/house_film.mjs list
//   node scripts/house_film.mjs make <id> [--force] [--samples 16]   render in Blender (about 10 min) + lay its foley
//   node scripts/house_film.mjs sound <id>                            lay the foley again on frames already rendered
//   node scripts/house_film.mjs add <reel dir> <id>                   copy it into the reel as clips/house-<id>.mp4
//
// The film carries its own sound (drill on the screws, ticks as cables land, a steel twang on the pluck, clicks on
// the T-clips, soft whooshes on its cuts), from factory/sfx/library.json; in a reel give the shot "keepAudio" to hear
// it under the music. Blender: $BLENDER, else the Windows install, else "blender" on the PATH.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CWD = process.cwd(); // the factory folder (audio/ and the sound library are resolved from here)
// the registry and the Blender scripts come with this script; sounds and made films may live only in the factory folder
const at = (p) => (fs.existsSync(path.join(ROOT, p)) ? path.join(ROOT, p) : path.join(CWD, p));
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };

export function films() { return readJson(at("factory/house/films.json"), { films: [] }).films; }
export function film(id) {
  const f = films().find((x) => x.id === id);
  if (!f) throw new Error(`no house film "${id}" (have: ${films().map((x) => x.id).join(", ") || "none"})`);
  return f;
}
export const filmFile = (id) => path.join(CWD, "factory", "house", "films", `${id}.mp4`);

function blender() {
  for (const b of [process.env.BLENDER, "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"]) if (b && fs.existsSync(b)) return b;
  return "blender";
}
const outDir = (f) => path.join(path.dirname(at(f.script)), "out", f.out);

/** Render the film's frames in Blender (kept unless force), then encode them with the foley. */
export function make(id, { force = false, samples = 16, log = console.log } = {}) {
  const f = film(id), dir = outDir(f), frames = path.join(dir, "frames");
  const cues = readJson(path.join(dir, "cues.json"), null);
  const have = fs.existsSync(frames) ? fs.readdirSync(frames).filter((x) => /^\d{4}\.png$/.test(x)).length : 0;
  if (force || !cues || have < cues.frames) {
    log(`${id}: rendering in Blender (about 10 min on this PC)…`);
    const r = spawnSync(blender(), ["-b", "--factory-startup", "-P", at(f.script), "--", "--final", "--samples", String(samples)], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...(f.env ?? {}) } });
    if (r.status !== 0) throw new Error(`Blender failed: ${(r.stderr || r.stdout || "").trim().split("\n").slice(-3).join(" | ")}`);
  } else log(`${id}: ${have} frames already rendered, kept`);
  return sound(id, { log });
}

/** The film's own foley, on the cue frames the Blender shot wrote (out/<shot>/cues.json). */
function foley(c) {
  const lib = readJson(at("factory/sfx/library.json"), { roles: {} }).roles;
  const file = (role, name) => (lib[role]?.files ?? []).find((x) => x.includes(name) && fs.existsSync(at(x)));
  const s = (fr) => fr / c.fps, list = [];
  const put = (t, f, db, len = null) => { if (f) list.push({ t: Math.max(0, t), f: at(f), db, len }); };
  for (const k of c.cuts) put(s(k) - 0.12, file("whoosh", "2607-fast-air-woosh") ?? file("whoosh", ""), -16, 0.6);
  put(s(c.rail + 22), file("metal", "2858-gear-metallic-lock"), -12, 0.8);
  put(s(c.cover + 12), file("metal", "2857-gear-fast-lock-tap"), -10, 0.6);
  put(s(c.screws[0] - 10), file("tool", "817-garage-pneumatic-screwer") ?? file("tool", "drill"), -11, s(c.screws.at(-1) - c.screws[0] + 14));
  put(s(c.screws.at(-1) + 4), file("tool", "1131-mechanical-tool-click"), -8, 0.5);
  c.lands.forEach((fr, i) => { if (i % 3 === 0) put(s(fr), file("metal", "2177-metal-grill-quick-hit"), -20 - (i % 2) * 3, 0.35); });
  put(s(c.zip[0]), file("whoosh", "2632-whoosh-wind-sweep") ?? file("whoosh", ""), -14, 1.6);
  c.clips.forEach((fr, i) => { if (i % 5 === 0) put(s(fr), file("tool", "1131-mechanical-tool-click"), -15, 0.3); });
  put(s(c.reveal + 8), file("shine", ""), -12, 2.5);
  return list;
}

export function sound(id, { log = console.log } = {}) {
  const f = film(id), dir = outDir(f), cues = readJson(path.join(dir, "cues.json"), null);
  if (!cues) throw new Error(`${id}: no cues.json in ${dir}: make the film first`);
  const dur = cues.frames / cues.fps, out = filmFile(id), tmp = path.join(dir, "twang.wav");
  // the plucked 2.5 mm cable: a short steel twang (fundamental + partials, a fast decay and a little beat)
  const tw = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i",
    "aevalsrc='0.5*exp(-2.6*t)*(sin(2*PI*196*t)+0.55*sin(2*PI*393.5*t)*exp(-1.5*t)+0.3*sin(2*PI*589*t)*exp(-3*t)+0.15*sin(2*PI*1187*t)*exp(-6*t))*(1+0.08*sin(2*PI*5*t))':s=48000:d=2.2",
    "-ac", "2", tmp], { encoding: "utf8" });
  const cuesList = foley(cues);
  if (tw.status === 0) cuesList.push({ t: cues.pluck / cues.fps, f: tmp, db: -9, len: null });
  const amb = readJson(at("factory/sfx/library.json"), { roles: {} }).roles.ambience?.files?.map(at).find((x) => fs.existsSync(x));
  const args = ["-hide_banner", "-v", "error", "-y", "-framerate", String(cues.fps), "-i", path.join(dir, "frames", "%04d.png")];
  const parts = [];
  cuesList.forEach((x, k) => {
    args.push("-i", x.f);
    const ms = Math.round(x.t * 1000);
    parts.push(`[${k + 1}:a]aresample=48000,aformat=channel_layouts=stereo${x.len ? `,atrim=0:${x.len.toFixed(3)},afade=t=out:st=${Math.max(0, x.len - 0.12).toFixed(3)}:d=0.12` : ""},volume=${x.db}dB,adelay=${ms}|${ms}[a${k}]`);
  });
  if (amb) { args.push("-i", amb); parts.push(`[${cuesList.length + 1}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${dur.toFixed(3)},volume=-26dB[bed]`); }
  const n = cuesList.length + (amb ? 1 : 0);
  const labels = cuesList.map((_, k) => `[a${k}]`).join("") + (amb ? "[bed]" : "");
  const graph = `${parts.join(";")};${labels}amix=inputs=${n}:normalize=0:duration=longest,atrim=0:${dur.toFixed(3)},afade=t=out:st=${(dur - 0.4).toFixed(3)}:d=0.4,alimiter=limit=0.89,loudnorm=I=-18:TP=-1.5[mix]`;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  args.push("-filter_complex", graph, "-map", "0:v", "-map", "[mix]", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out);
  const r = spawnSync("ffmpeg", args, { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${id}: encoding failed: ${(r.stderr || "").trim().split("\n").slice(-2).join(" | ")}`);
  log(`${id}: ${out} (${dur.toFixed(2)} s, ${cuesList.length} sound cues${amb ? " + ambience" : ""})`);
  return out;
}

/** Copy a house film into a reel's clips/ folder (making it first if this machine has none). */
export function add(reelDir, id, opts = {}) {
  const f = film(id);
  let src = filmFile(id);
  if (!fs.existsSync(src)) src = make(id, opts);
  const dst = path.join(reelDir, "clips", `house-${id}.mp4`);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  return { clip: `clips/house-${id}.mp4`, dur: f.dur, beats: f.beats };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, a, b] = process.argv.slice(2);
  const opt = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
  try {
    if (cmd === "list") for (const f of films()) console.log(`${f.id}  ${f.dur} s  ${fs.existsSync(filmFile(f.id)) ? "made" : "not made yet"}  ${f.what}`);
    else if (cmd === "make") make(a, { force: process.argv.includes("--force"), samples: +(opt("samples") ?? 16) });
    else if (cmd === "sound") sound(a);
    else if (cmd === "add") {
      const r = add(a, b);
      console.log(`"clip": "${r.clip}" (${r.dur} s). Beats:`);
      for (const x of r.beats) console.log(`  ${x.at.toFixed(2)}–${x.to.toFixed(2)} s  ${x.what}`);
    } else { console.error("Usage: node scripts/house_film.mjs list | make <id> [--force] | sound <id> | add <reel dir> <id>"); process.exit(1); }
  } catch (e) { console.error(String(e.message ?? e)); process.exit(1); }
}
