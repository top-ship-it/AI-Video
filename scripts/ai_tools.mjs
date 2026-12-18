// Free local AI tools for the factory (owner, 16 Dec 2026: "free tools that fully combine with the reel factory and
// run on the VPS too"). One place finds each tool on a Windows PC or a Linux VPS, picks the fastest device it has
// (NVIDIA card > Intel graphics > processor) and runs it. Nothing here calls a paid service.
//
//   denoise    DeepFilterNet (MIT/Apache): removes fan, traffic and room noise from a voice. Never cuts a word.
//   separate   Demucs (MIT): splits any audio into voice and music.
//   cutout     BiRefNet lite (MIT): a clean person matte video, for the words-behind-the-person edit.
//   smooth     RIFE (MIT, ncnn + Vulkan): smooth slow motion / more frames; falls back to FFmpeg minterpolate.
//   faces      deface (MIT): finds and blurs every face (a second opinion next to our own face blur).
//   transcribe IndicConformer (AI4Bharat, MIT): Gujarati / Hindi speech to text with word times, free and offline.
//   speak      Indic Parler-TTS (AI4Bharat, Apache-2.0): a Gujarati / Hindi voice described in words (a woman, a child).
//   blender    Blender: renders a factory/blender shot to a 1080x1920 clip (EEVEE with graphics, Cycles on a VPS).
//   hdri       Poly Haven (CC0): downloads a sky / room light for the Blender shots, once.
//   doctor     which of these are ready on this machine, and why not.
//
// Where things live (tools/ is not in git; deploy/setup-ubuntu.sh builds it on a VPS):
//   tools/ai-venv            Python 3.12 + torch, demucs, deface, transformers, onnxruntime (deploy/requirements-ai.txt)
//   tools/parler-venv        Python 3.12 + parler-tts, for `speak` only (deploy/requirements-voice.txt)
//   tools/bin/deep-filter    DeepFilterNet program;  tools/bin/rife/  RIFE program + the rife-v4.6 model
//   Blender                  BLENDER_EXE, else the usual install folders, else `blender` on the PATH
//   Indic models             need HF_TOKEN in .env.local (a free Hugging Face account that accepted the two models' terms)
//
// Usage: node scripts/ai_tools.mjs <tool> ...   (node scripts/ai_tools.mjs help)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(ROOT, ".env.local"), quiet: true });
const WIN = process.platform === "win32";
const exe = (p) => (WIN ? `${p}.exe` : p);
const exists = (p) => !!p && fs.existsSync(p);
const onPath = (name) => {
  const r = spawnSync(WIN ? "where" : "which", [name], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() : null;
};

/** The AI Python (tools/ai-venv), or null. */
export function aiPython() {
  return [path.join(ROOT, "tools", "ai-venv", "Scripts", "python.exe"), path.join(ROOT, "tools", "ai-venv", "bin", "python")].find(exists) ?? null;
}
/** A program in tools/bin (or on the PATH). */
export function bin(name) {
  const local = { "deep-filter": path.join(ROOT, "tools", "bin", exe("deep-filter")), rife: path.join(ROOT, "tools", "bin", "rife", exe("rife-ncnn-vulkan")) }[name];
  return exists(local) ? local : onPath(name === "rife" ? "rife-ncnn-vulkan" : name);
}
/** Blender: BLENDER_EXE, the usual install folders (newest first), else the PATH. */
export function blenderExe() {
  if (exists(process.env.BLENDER_EXE)) return process.env.BLENDER_EXE;
  const roots = WIN ? ["C:/Program Files/Blender Foundation"] : ["/opt", "/usr/local"];
  for (const r of roots) {
    if (!exists(r)) continue;
    const dirs = fs.readdirSync(r).filter((d) => /^blender/i.test(d)).sort().reverse();
    for (const d of dirs) {
      const p = path.join(r, d, exe("blender"));
      if (exists(p)) return p;
    }
  }
  return onPath("blender");
}

function run(cmd, args, what, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28, cwd: ROOT, ...opts, env: { ...process.env, PYTHONIOENCODING: "utf-8", ...(opts.env ?? {}) } });
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${what} failed: ${((r.stderr || "") + (r.stdout || "")).trim().split("\n").slice(-6).join(" | ")}`);
  return r.stdout ?? "";
}
const py = (script, args, what, env) => {
  const p = aiPython();
  if (!p) throw new Error(`${what}: no tools/ai-venv (see deploy/requirements-ai.txt)`);
  return run(p, ["-I", path.join(ROOT, "scripts", "ai", script), ...args], what, { env });
};
const ff = (args, what) => run("ffmpeg", ["-hide_banner", "-v", "error", "-y", ...args], what);
const tmpDir = (tag) => fs.mkdtempSync(path.join(os.tmpdir(), `rf-${tag}-`));
const hasVideo = (f) => /video/.test(spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_type", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout ?? "");
const lastJson = (s) => JSON.parse(String(s).trim().split("\n").filter((l) => l.trim().startsWith("{")).pop() ?? "{}");

/** Which tools are ready here. { device, tools: { name: { ready, why? } } } */
export function doctor() {
  const p = aiPython();
  let info = {};
  if (p) { try { info = lastJson(run(p, ["-I", path.join(ROOT, "scripts", "ai", "doctor.py")], "doctor")); } catch (e) { info = { error: e.message }; } }
  const mods = info.modules ?? {};
  const need = (ok, why) => (ok ? { ready: true } : { ready: false, why });
  const hf = !!(process.env.HF_TOKEN || info.hfToken);
  const rife = bin("rife");
  return {
    device: info.device ?? "none",
    python: p,
    tools: {
      denoise: need(!!bin("deep-filter"), "no tools/bin/deep-filter (DeepFilterNet release program)"),
      separate: need(mods.demucs, p ? "pip install demucs in tools/ai-venv" : "no tools/ai-venv"),
      cutout: need(mods.transformers && mods.timm && mods.kornia, p ? "pip install transformers timm kornia einops in tools/ai-venv" : "no tools/ai-venv"),
      smooth: rife ? { ready: true, engine: "rife" } : { ready: true, engine: "ffmpeg minterpolate (slower, softer: add tools/bin/rife)" },
      faces: need(mods.deface, p ? "pip install deface in tools/ai-venv" : "no tools/ai-venv"),
      transcribe: need(mods.onnxruntime && mods.torchaudio && hf, !hf ? "needs HF_TOKEN in .env.local (free Hugging Face account; accept ai4bharat/indic-conformer-600m-multilingual)" : "pip install onnxruntime torchaudio in tools/ai-venv"),
      speak: need(!!parlerPython() && hf, !hf ? "needs HF_TOKEN in .env.local (accept ai4bharat/indic-parler-tts)" : "no tools/parler-venv (deploy/requirements-voice.txt)"),
      blender: need(!!blenderExe(), "no Blender (set BLENDER_EXE or install Blender 4.2+)"),
      hdri: { ready: true },
    },
    info,
  };
}

/** Remove background noise from a voice (audio or video). Writes outFile (.wav, or the same video with clean sound).
 *  atten: how many dB of noise to remove at most (default 100 = all it can; 20-30 keeps a little room). */
export function denoise(inFile, outFile, { atten = null } = {}) {
  const df = bin("deep-filter");
  if (!df) throw new Error("denoise: no tools/bin/deep-filter");
  const t = tmpDir("dn"), wav = path.join(t, "voice.wav"), outDir = path.join(t, "out");
  fs.mkdirSync(outDir);
  ff(["-i", inFile, "-vn", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", wav], "denoise: read audio");
  run(df, [...(atten ? ["--atten-lim-db", String(atten)] : []), "-o", outDir, wav], "denoise");
  const clean = path.join(outDir, "voice.wav");
  if (hasVideo(inFile) && !/\.(wav|mp3|m4a|flac|ogg)$/i.test(outFile)) ff(["-i", inFile, "-i", clean, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", outFile], "denoise: put sound back");
  else ff(["-i", clean, ...(/\.mp3$/i.test(outFile) ? ["-c:a", "libmp3lame", "-q:a", "2"] : []), outFile], "denoise: write");
  fs.rmSync(t, { recursive: true, force: true });
  return { file: outFile };
}

/** Split audio into voice and everything else. Returns { vocals, music } (wav files in outDir). */
export function separate(inFile, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const t = tmpDir("sep"), wav = path.join(t, "in.wav");
  ff(["-i", inFile, "-vn", "-ac", "2", "-ar", "44100", wav], "separate: read audio");
  py("separate.py", [wav, outDir], "separate");
  fs.rmSync(t, { recursive: true, force: true });
  return { vocals: path.join(outDir, "vocals.wav"), music: path.join(outDir, "music.wav") };
}

/** A grey person matte (white = person) with the same frames as the video. Returns { file, frames, seconds }. */
export function cutout(inVideo, outMatte, { size = 0 } = {}) {
  return lastJson(py("cutout.py", [inVideo, outMatte, "--size", String(size)], "cutout"));
}

/** Smooth motion: `factor` x the frames (2 = 60 fps from 30, or 2x slow motion with slow:true). */
export function smooth(inVideo, outVideo, { factor = 2, slow = false } = {}) {
  const fps = (() => { const [a, b] = (spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", inVideo], { encoding: "utf8" }).stdout.trim() || "30/1").split("/"); return +a / (+b || 1); })();
  const outFps = slow ? fps : fps * factor;
  const rife = bin("rife");
  if (!rife) {
    const vf = slow ? `minterpolate=fps=${fps * factor}:mi_mode=mci:mc_mode=aobmc:vsbmc=1,setpts=${factor}*PTS,fps=${fps}` : `minterpolate=fps=${outFps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1`;
    ff(["-i", inVideo, "-an", "-vf", vf, "-c:v", "libx264", "-crf", "14", "-preset", "veryfast", "-pix_fmt", "yuv420p", outVideo], "smooth (ffmpeg)");
    return { file: outVideo, engine: "ffmpeg" };
  }
  const t = tmpDir("rife"), a = path.join(t, "in"), b = path.join(t, "out");
  fs.mkdirSync(a); fs.mkdirSync(b);
  ff(["-i", inVideo, "-an", path.join(a, "%06d.png")], "smooth: frames");
  const n = fs.readdirSync(a).length;
  const model = path.join(path.dirname(rife), "rife-v4.6");
  run(rife, ["-i", a, "-o", b, "-n", String(n * factor), ...(exists(model) ? ["-m", model] : []), "-f", "%06d.png"], "smooth (rife)");
  ff(["-framerate", String(slow ? fps : outFps), "-i", path.join(b, "%06d.png"), "-c:v", "libx264", "-crf", "14", "-preset", "veryfast", "-pix_fmt", "yuv420p", outVideo], "smooth: encode");
  fs.rmSync(t, { recursive: true, force: true });
  return { file: outVideo, engine: "rife", frames: n * factor };
}

/** Blur every face (deface). mode: blur | mosaic | solid. Keeps the sound. */
export function faces(inVideo, outVideo, { mode = "blur", thresh = 0.2 } = {}) {
  const p = aiPython();
  if (!p) throw new Error("faces: no tools/ai-venv");
  run(p, ["-I", "-c", "import sys; from deface.deface import main; sys.argv[0] = 'deface'; main()", inVideo, "-o", outVideo, "--replacewith", mode, "--thresh", String(thresh), "--keep-audio", "--ffmpeg-config", '{"codec": "libx264", "quality": 8}'], "faces");
  return { file: outVideo };
}

/** Gujarati / Hindi speech to text with word times (IndicConformer, free). Returns { text, words: [{text,start,end}] }. */
export function transcribeLocal(file, { language = "gujarati" } = {}) {
  if (/^(english|eng|en)$/i.test(language)) throw new Error("transcribe: IndicConformer has no English model");
  const code = { gujarati: "gu", guj: "gu", hindi: "hi", hin: "hi", hinglish: "hi" }[language] ?? language;
  const t = tmpDir("asr"), wav = path.join(t, "voice.wav");
  ff(["-i", file, "-vn", "-ac", "1", "-ar", "16000", wav], "transcribe: read audio");
  const out = lastJson(py("transcribe.py", [wav, code], "transcribe"));
  fs.rmSync(t, { recursive: true, force: true });
  return out;
}

/** The voice Python (tools/parler-venv: parler-tts needs an older transformers than tools/ai-venv), or null. */
export function parlerPython() {
  return [path.join(ROOT, "tools", "parler-venv", "Scripts", "python.exe"), path.join(ROOT, "tools", "parler-venv", "bin", "python")].find(exists) ?? null;
}

/** A free Gujarati / Hindi voice (Indic Parler-TTS). describe = the voice in words, e.g. "A young woman speaks warmly
 *  and clearly, close to the microphone, no background noise." Writes outFile (.wav or .mp3). */
export function speak(text, outFile, { describe = "A man speaks clearly and warmly at a moderate pace, close to the microphone, with no background noise." } = {}) {
  const t = tmpDir("tts"), wav = path.join(t, "voice.wav");
  const textFile = path.join(t, "text.json");
  fs.writeFileSync(textFile, JSON.stringify({ text, describe }));
  const pp = parlerPython();
  if (!pp) throw new Error("speak: no tools/parler-venv (see deploy/requirements-voice.txt)");
  run(pp, ["-I", path.join(ROOT, "scripts", "ai", "speak.py"), textFile, wav], "speak");
  ff(["-i", wav, ...(/\.mp3$/i.test(outFile) ? ["-c:a", "libmp3lame", "-q:a", "2"] : []), outFile], "speak: write");
  fs.rmSync(t, { recursive: true, force: true });
  return { file: outFile };
}

/** Download a Poly Haven HDRI (CC0) once into factory/blender/assets/hdri/<id>_<res>.hdr. */
export async function hdri(id, { res = "2k" } = {}) {
  const dir = path.join(ROOT, "factory", "blender", "assets", "hdri");
  const file = path.join(dir, `${id}_${res}.hdr`);
  if (exists(file)) return { file, cached: true };
  const r = await fetch(`https://api.polyhaven.com/files/${encodeURIComponent(id)}`, { headers: { "User-Agent": "reel-factory" } });
  if (!r.ok) throw new Error(`hdri: Poly Haven has no "${id}" (${r.status})`);
  const url = (await r.json())?.hdri?.[res]?.hdr?.url;
  if (!url) throw new Error(`hdri: no ${res} .hdr for "${id}"`);
  const d = await fetch(url, { headers: { "User-Agent": "reel-factory" } });
  if (!d.ok) throw new Error(`hdri: download failed (${d.status})`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, Buffer.from(await d.arrayBuffer()));
  return { file, cached: false, licence: "CC0 (polyhaven.com)" };
}

/** Render a factory/blender shot (shot_<name>.py) to an mp4. engine: auto | eevee | cycles. hdri: a Poly Haven id. */
export async function blender(name, outVideo, { engine = "auto", samples = null, preview = false, hdriId = null } = {}) {
  const b = blenderExe();
  if (!b) throw new Error("blender: not installed (set BLENDER_EXE)");
  const script = path.join(ROOT, "factory", "blender", `shot_${name.replace(/-/g, "_")}.py`);
  if (!exists(script)) throw new Error(`blender: no factory/blender/shot_${name.replace(/-/g, "_")}.py (shots: ${fs.readdirSync(path.join(ROOT, "factory", "blender")).filter((f) => /^shot_(?!common)/.test(f)).map((f) => f.slice(5, -3).replace(/_/g, "-")).join(", ")})`);
  name = name.replace(/_/g, "-"); // the shot writes to factory/blender/out/<name with dashes>/
  // EEVEE needs a real graphics card: a PC / Mac has one; on Linux only an NVIDIA card counts (the VPS's virtual
  // screen, DISPLAY=:99, has none, and EEVEE there is minutes a frame), so a VPS renders with Cycles on the processor
  const gpu = WIN || process.platform === "darwin" || exists("/dev/nvidia0");
  const eng = engine === "auto" ? (gpu ? "eevee" : "cycles") : engine;
  const env = { RF_ENGINE: eng, ...(samples ? { RF_SAMPLES: String(samples) } : {}) };
  if (hdriId) env.RF_HDRI = (await hdri(hdriId)).file;
  const out = path.join(ROOT, "factory", "blender", "out", name, "frames");
  // a full shot takes 5 min (EEVEE) to 50 min (Cycles on a processor): each finished shot is kept and reused until a
  // Blender script, the engine, the sky or the samples change
  const bdir = path.join(ROOT, "factory", "blender");
  const stamp = fs.readdirSync(bdir).filter((f) => f.endsWith(".py")).map((f) => `${f}:${Math.round(fs.statSync(path.join(bdir, f)).mtimeMs)}`).join("|");
  const key = [...`${stamp}|${eng}|${env.RF_HDRI ?? ""}|${samples ?? ""}`].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36);
  const kept = path.join(bdir, "out", name, `${name}-${eng}-${key}.mp4`);
  if (!preview && exists(kept)) { fs.copyFileSync(kept, outVideo); return { file: outVideo, engine: eng, cached: true }; }
  if (!preview) fs.rmSync(out, { recursive: true, force: true });
  run(b, ["-b", "--factory-startup", "-P", script, "--", preview ? "--preview" : "--final", ...(samples ? ["--samples", String(samples)] : [])], "blender", { env });
  if (preview) return { dir: path.dirname(out), engine: eng };
  ff(["-framerate", "30", "-i", path.join(out, "%04d.png"), "-c:v", "libx264", "-crf", "14", "-preset", "slow", "-pix_fmt", "yuv420p", kept], "blender: encode");
  fs.rmSync(out, { recursive: true, force: true }); // the PNG frames are 1-2 GB; the kept mp4 is all that is needed
  fs.copyFileSync(kept, outVideo);
  return { file: outVideo, engine: eng, cached: false };
}

// ---------------------------------------------------------------------------------------------------------------- CLI
const HELP = `node scripts/ai_tools.mjs <tool> ...
  doctor                                   which tools are ready here
  denoise <in> <out> [--atten 30]          clean a voice (audio or video)
  separate <in> <outDir>                   voice.wav + music.wav
  cutout <in.mp4> <matte.mkv> [--size 512] person matte (white = person)
  smooth <in.mp4> <out.mp4> [--factor 2] [--slow]
  faces <in.mp4> <out.mp4> [--mode blur|mosaic|solid]
  transcribe <voice> [--lang gujarati|hindi]
  speak "<text>" <out.wav|mp3> [--describe "A young woman speaks warmly ..."]
  blender <shot name> <out.mp4> [--engine auto|eevee|cycles] [--samples 16] [--preview] [--hdri <polyhaven id>]
  hdri <polyhaven id> [--res 2k]`;

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [tool, ...rest] = process.argv.slice(2);
  const flag = (n, d = null) => (rest.includes(`--${n}`) ? rest[rest.indexOf(`--${n}`) + 1] : d);
  const has = (n) => rest.includes(`--${n}`);
  const pos = rest.filter((a, i) => !a.startsWith("--") && !(i > 0 && rest[i - 1].startsWith("--") && !["--slow", "--preview"].includes(rest[i - 1])));
  const t0 = Date.now();
  const jobs = {
    doctor: () => doctor(),
    denoise: () => denoise(pos[0], pos[1], { atten: flag("atten") }),
    separate: () => separate(pos[0], pos[1]),
    cutout: () => cutout(pos[0], pos[1], { size: +flag("size", 0) }),
    smooth: () => smooth(pos[0], pos[1], { factor: +flag("factor", 2), slow: has("slow") }),
    faces: () => faces(pos[0], pos[1], { mode: flag("mode", "blur") }),
    transcribe: () => transcribeLocal(pos[0], { language: flag("lang", "gujarati") }),
    speak: () => speak(pos[0], pos[1], flag("describe") ? { describe: flag("describe") } : {}),
    blender: () => blender(pos[0], pos[1], { engine: flag("engine", "auto"), samples: flag("samples"), preview: has("preview"), hdriId: flag("hdri") }),
    hdri: () => hdri(pos[0], { res: flag("res", "2k") }),
  };
  if (!jobs[tool]) { console.log(HELP); process.exit(tool && tool !== "help" ? 1 : 0); }
  Promise.resolve().then(jobs[tool])
    .then((r) => { console.log(JSON.stringify({ ...r, seconds: Math.round((Date.now() - t0) / 100) / 10 }, null, 1)); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
