// Clips from pictures, for when Google Flow has no credits (owner, 15 Dec 2026: "i do not have flow credits right now
// so flow can't make clips engine have to use gemini or antigravity for clips generations").
//
// Google Antigravity (agy, signed in with the owner's Google AI Pro plan) draws one vertical 9:16 picture per Flow shot
// with its image-generator helper (Nano Banana), from the shot's own Flow prompt and the same reference photos the
// Flow robot attaches (main character, real grill material). The factory then moves a camera over each picture
// (ffmpeg: push-in, pull-out, pan or tilt from the shot's "camera" line) and saves it as clips/NN<a>-antigravity.mp4,
// exactly where the Flow robot puts its takes. When every shot has a clip the reel becomes clips-uploaded and the
// normal clip reel goes on (clip check → edit → render → self-check).
//
// Free: no Flow credits, no API key, no paid service. Antigravity has no video tool (asked 15 Dec 2026) and the Gemini
// CLI has no picture tool, so pictures are drawn by Antigravity whichever AI runs the factory. People in the pictures
// stand still (a picture, not a video): Flow stays first choice when it has credits (owner, 14 Dec 2026).
//
//   node factory/picture-clips.mjs make <reel> [--shots 1,2] [--seconds 8] [--redraw]
//   node factory/picture-clips.mjs animate <picture> <out.mp4> [--move in|out|left|right|up|down] [--seconds 8]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const writeJson = (f, v) => { const t = `${f}.tmp`; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, f); };
const nowIso = () => new Date().toISOString();

export const PICTURE_DEFAULTS = { seconds: 8, timeoutMinutes: 10, attempts: 3, effort: "low", busyWaitSeconds: 60 };
// Google's picture model was full for a minute (15 Dec 2026: "No capacity available for model gemini-nano-banana-3 …
// HTTP 503"): a busy server is waited out, not counted as a bad shot
export const BUSY = /no capacity|503|unavailable|overloaded|try again later|resource.?exhausted/i;
const PIC_EXT = /\.(png|jpe?g|webp)$/i;

/**
 * Does Antigravity draw this reel's clips? settings.clipMaker "pictures" (the owner has no Flow credits), or the Flow
 * robot stopped because the Flow account has too few credits. settings.pictureClips.enabled false turns it off.
 */
export function wantsPictures(s, f) {
  if (s?.pictureClips?.enabled === false) return false;
  if (s?.clipMaker === "pictures") return true;
  const r = f?.robot ?? {};
  return r.state === "stopped" && /credits too low/i.test(String(r.error ?? ""));
}

/** Should the dashboard (re)start the drawing? A new reel, one whose drawing died, or a retryable stop after 3 minutes (twice). */
export function pickPictures(f, alive, now = Date.now()) {
  const p = f?.pictures ?? {};
  if (!p.state) return true;
  if (p.state === "done") return false;
  if (p.state === "running") return !(p.pid && alive(p.pid));
  const retry = p.state === "partial" || (p.state === "stopped" && p.retryable);
  return retry && (p.restarts ?? 0) < 2 && now - Date.parse(p.stoppedAt ?? p.at ?? 0) >= 3 * 60000;
}

/** Where the agy binary is: settings.engine.agents.antigravity.bin, PATH, then Google's installer folder. */
export function agyBin(settings = {}) {
  const custom = settings.engine?.agents?.antigravity?.bin;
  if (custom && fs.existsSync(custom)) return custom;
  const exe = process.platform === "win32" ? "agy.exe" : "agy";
  for (const d of String(process.env.PATH ?? process.env.Path ?? "").split(path.delimiter)) {
    if (d && fs.existsSync(path.join(d, exe))) return path.join(d, exe);
  }
  const home = process.platform === "win32"
    ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "agy", "bin", exe)
    : path.join(os.homedir(), ".local", "bin", exe);
  return fs.existsSync(home) ? home : null;
}

/** The camera move for a shot, read from its "camera" line (a picture can only push, pull, pan or tilt). */
export function cameraMove(camera = "") {
  const c = String(camera).toLowerCase();
  if (/pull(s|ing)? (back|out)|zoom(s|ing)? out|dolly(ing)? out|reveal|widen/.test(c)) return "out";
  if (/tilt(s|ing)? up|crane(s|ing)? up|rise|rising/.test(c)) return "up";
  if (/tilt(s|ing)? down|crane(s|ing)? down|looking down/.test(c)) return "down";
  if (/(pan|track|truck|slide|orbit)\w* (to the )?left/.test(c)) return "left";
  if (/(pan|track|truck|slide|orbit)\w* (to the )?right|\bpan|\btrack|orbit/.test(c)) return "right";
  return "in"; // push-in, static, handheld: a slow push-in keeps a picture alive
}

/**
 * The ffmpeg filter that moves a camera over a picture: cover-crop to 9:16 at twice the size (so the move is smooth,
 * no half-pixel jumps), then zoompan with an eased move to 1080×1920 at `fps`.
 */
export function moveFilter(move = "in", seconds = 8, fps = 30) {
  const n = Math.round(seconds * fps), t = `((1-cos(PI*on/${n}))/2)`; // eased 0 → 1
  const Z = 1.12;
  const z = { in: `1+${(Z - 1).toFixed(2)}*${t}`, out: `${Z}-${(Z - 1).toFixed(2)}*${t}` }[move] ?? `${Z}`;
  const cx = "iw/2-(iw/zoom/2)", cy = "ih/2-(ih/zoom/2)";
  const x = { left: `(iw-iw/zoom)*(1-${t})`, right: `(iw-iw/zoom)*${t}` }[move] ?? cx;
  const y = { up: `(ih-ih/zoom)*(1-${t})`, down: `(ih-ih/zoom)*${t}` }[move] ?? cy;
  return `scale=2160:3840:force_original_aspect_ratio=increase:flags=lanczos,crop=2160:3840,setsar=1,`
    + `zoompan=z='${z}':x='${x}':y='${y}':d=${n}:s=1080x1920:fps=${fps},format=yuv420p`;
}

/** Picture → clip (H.264, 1080×1920, no sound). Throws with ffmpeg's last line when it fails. */
export function animate(picture, out, { move = "in", seconds = PICTURE_DEFAULTS.seconds, fps = 30 } = {}) {
  const tmp = `${out}.part.mp4`;
  const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-loop", "1", "-framerate", String(fps), "-i", picture,
    "-vf", moveFilter(move, seconds, fps), "-frames:v", String(Math.round(seconds * fps)), "-an",
    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", tmp], { encoding: "utf8" });
  if (r.status !== 0) { fs.rmSync(tmp, { force: true }); throw new Error(`ffmpeg: ${(r.stderr || r.error?.message || "failed").trim().split("\n").pop()}`); }
  fs.renameSync(tmp, out);
  return out;
}

/** Width × height of a picture (ffprobe), or null. */
export function pictureSize(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" });
  const [w, h] = String(r.stdout ?? "").trim().split(",").map(Number);
  return w && h ? { w, h } : null;
}

/** What Antigravity is asked: one picture from the shot's Flow prompt, saved at `out`, with the reference photos. */
export function pictureRequest(prompt, out, refs = []) {
  return [
    "Make ONE picture with your image-generator subagent (Nano Banana). Do nothing else: no code, no other files.",
    "It must be a photorealistic VERTICAL 9:16 picture (portrait, taller than wide), like one sharp frame of a real phone video: natural light, true colours, real skin texture, nothing glossy or painted.",
    "No text, captions, logos, signs or watermark anywhere in the picture.",
    refs.length ? `Give the image-generator these reference photos as image inputs and keep what they show exactly (the same person's face and clothes; the real grill: thin light-grey stainless cables in a slim track): ${refs.join(" ; ")}` : "",
    "", "The shot (written for a video: draw its single best moment):", prompt, "",
    `Save the finished picture exactly at: ${out}  (copy it there if the subagent saves it somewhere else).`,
    "Then reply with one line only: SAVED <path> <width>x<height>, or FAILED <reason>.",
  ].filter((l) => l !== null).join("\n");
}

/** Runs agy once (one turn, headless) and returns { ok, text, error }. */
export function askAntigravity(bin, message, { cwd, timeoutMs, effort = "low", model } = {}) {
  return new Promise((resolve) => {
    const args = ["--input-format", "stream-json", "--output-format", "stream-json", "--dangerously-skip-permissions", "--effort", effort];
    if (model) args.push("--model", model);
    const p = spawn(bin, args, { cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let buf = "", err = "", result = null;
    const timer = setTimeout(() => { try { p.kill(); } catch {} }, timeoutMs);
    p.stdout.on("data", (c) => {
      buf += c; let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        try { const j = JSON.parse(line); if (j.event === "result") result = j.result ?? j; } catch {}
      }
    });
    p.stderr.on("data", (c) => { err += c; });
    p.on("error", (e) => { clearTimeout(timer); resolve({ ok: false, error: e.message }); });
    p.on("close", (code) => {
      clearTimeout(timer);
      try { const j = JSON.parse(buf); if (j.event === "result") result = j.result ?? j; } catch {}
      const text = String(result?.response ?? "").trim();
      const ok = result?.status === "SUCCESS";
      resolve({ ok, text, error: ok ? null : (text || err.trim().split("\n").pop() || `agy exited ${code}`) });
    });
    p.stdin.end(JSON.stringify({ event: "user", message: { content: message } }));
  });
}

/** Asks Antigravity for one picture; returns the picture's path (throws with the reason when there is none). */
export async function drawPicture(prompt, out, refs = [], o = {}) {
  const bin = o.bin ?? agyBin(o.settings);
  if (!bin) throw new Error("Google Antigravity (agy) is not installed: dashboard → Engine → Antigravity → Install, then sign in");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.rmSync(out, { force: true });
  const r = await askAntigravity(bin, pictureRequest(prompt, out, refs), { cwd: path.dirname(out), timeoutMs: (o.timeoutMinutes ?? PICTURE_DEFAULTS.timeoutMinutes) * 60000, effort: o.effort, model: o.model });
  // the picture may have been saved under another extension or name next to `out`: take the newest one
  if (!fs.existsSync(out)) {
    const d = path.dirname(out), stem = path.parse(out).name;
    const alt = fs.readdirSync(d).filter((f) => PIC_EXT.test(f) && f.startsWith(stem)).map((f) => path.join(d, f));
    if (alt.length) fs.renameSync(alt[0], out);
  }
  if (!fs.existsSync(out) || fs.statSync(out).size < 20000) {
    const why = r.error || (/FAILED/i.test(r.text) ? r.text : "no picture was saved");
    if (/sign.?in|log.?in|auth|unauthori[sz]ed|credential/i.test(why)) throw new Error(`Antigravity is not signed in: ${why}`);
    if (BUSY.test(why)) throw new Error(`Google's picture model is busy right now: ${String(why).slice(0, 200)}`);
    if (/quota|rate.?limit|limit reached|too many/i.test(why)) throw new Error(`Antigravity's picture limit is used up for now: ${why}`);
    throw new Error(`Antigravity made no picture: ${String(why).slice(0, 300)}`);
  }
  return out;
}

/**
 * Makes the missing clips of Flow reel `id` from Antigravity pictures. Progress in flow.json "pictures"
 * ({ state: running|done|partial|stopped, done, total, note, error, retryable }). Pictures already drawn
 * (reels/<id>/pictures/shot-NN.png) are reused unless `redraw`.
 */
export async function make(id, opts = {}) {
  const dir = path.join(ROOT, "factory", "reels", id), mp = path.join(dir, "meta.json"), fp = path.join(dir, "flow.json");
  const meta = readJson(mp, {}), flow = readJson(fp, null);
  if (!flow || !meta.flow || meta.status !== "uploading") throw new Error(`reel "${id}" is not a Flow reel waiting for clips (status ${meta.status})`);
  const settings = readJson(path.join(ROOT, "factory", "settings.json"), {});
  const cfg = { ...PICTURE_DEFAULTS, model: settings.engine?.agents?.antigravity?.model || undefined, ...(settings.pictureClips ?? {}), ...opts };
  const { takeName, missingShots } = await import("./flow-inbox.mjs");
  const { ingredientFile, withoutMissingRefs } = await import("./flow-robot.mjs");
  const { shotIngredients } = await import("./flow.mjs");
  const cdir = path.join(dir, "clips"), pdir = path.join(dir, "pictures");
  fs.mkdirSync(cdir, { recursive: true }); fs.mkdirSync(pdir, { recursive: true });
  const p = { ...(flow.pictures ?? {}) };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
  if (p.state === "running" && p.pid && p.pid !== process.pid && alive(p.pid)) throw new Error(`Antigravity is already drawing this reel's pictures (pid ${p.pid})`);
  const save = (patch) => { Object.assign(p, patch, { at: nowIso() }); const f = readJson(fp, flow); f.pictures = p; writeJson(fp, f); };
  const note = (text, status) => { const m = readJson(mp, {}); if (status) m.status = status; m.statusHistory = [...(m.statusHistory ?? []), { at: nowIso(), status: status ?? m.status, note: text }]; writeJson(mp, m); };
  const todo = flow.shots.filter((s) => missingShots(cdir, [s]).length).filter((s) => !opts.shots || opts.shots.includes(s.n));
  if (!todo.length) { save({ state: "done" }); return { reel: id, done: 0, note: "every shot already has a clip" }; }
  save({ state: "running", pid: process.pid, engine: "antigravity", error: null, total: todo.length, done: 0 });
  note(`Flow has no credits: Antigravity draws ${todo.length} pictures and the factory moves a camera over them`);
  let done = 0;
  try {
    for (const s of todo) {
      const pic = path.join(pdir, `shot-${String(s.n).padStart(2, "0")}.png`);
      const names = shotIngredients(s, flow, 4).filter((n) => ingredientFile(dir, n)).slice(0, 3);
      const refs = names.map((n) => ingredientFile(dir, n));
      if (cfg.redraw || !fs.existsSync(pic)) {
        let last;
        for (let a = 1; a <= cfg.attempts; a++) {
          save({ shot: s.n, note: `shot ${s.n}: Antigravity is drawing the picture${a > 1 ? ` (try ${a})` : ""}` });
          try { await drawPicture(withoutMissingRefs(s.prompt, names), pic, refs, { ...cfg, settings }); last = null; break; }
          catch (e) {
            last = e;
            if (/not signed in|not installed|limit is used up/.test(e.message)) break;
            if (a < cfg.attempts) {
              const wait = /is busy/.test(e.message) ? cfg.busyWaitSeconds * a : 10;
              save({ note: `shot ${s.n}: ${e.message.slice(0, 120)} → trying again in ${wait} s` });
              await new Promise((r) => setTimeout(r, wait * 1000));
            }
          }
        }
        if (last) throw last;
      }
      const size = pictureSize(pic);
      const move = cameraMove(s.camera);
      save({ note: `shot ${s.n}: moving the camera (${move}) over the ${size ? `${size.w}×${size.h}` : ""} picture` });
      const out = path.join(cdir, takeName(cdir, s.n, "antigravity.mp4"));
      animate(pic, out, { move, seconds: cfg.seconds });
      done++;
      save({ done, note: `shot ${s.n}: ${path.basename(out)}${size && size.h < size.w * 1.5 ? " (the picture was not 9:16: cropped to fit)" : ""}` });
    }
    const missing = missingShots(cdir, flow.shots);
    if (!missing.length) {
      save({ state: "done", note: `all ${flow.shots.length} shots have a clip` });
      const m = readJson(mp, {}); m.clipSource = "antigravity-pictures"; writeJson(mp, m);
      note(`Antigravity drew every shot (${done} pictures, animated by code; no Flow credits)`, "clips-uploaded");
    } else save({ state: "partial", stoppedAt: nowIso(), note: `shots ${missing.join(", ")} still have no clip` });
    return { reel: id, done, missing, status: missing.length ? "uploading" : "clips-uploaded" };
  } catch (e) {
    const retryable = !/not signed in|not installed|not a Flow reel|already drawing/.test(e.message);
    save({ state: "stopped", stoppedAt: nowIso(), error: e.message, retryable, done });
    note(`Antigravity pictures stopped: ${e.message}`);
    try { const { notify } = await import("./notify.mjs"); notify("flow", `Antigravity stopped drawing reel ${id}: ${e.message}`, { reel: id, key: `pictures:${id}:${e.message.slice(0, 40)}` }); } catch {}
    throw e;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, a1, a2] = process.argv.slice(2);
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const run = async () => {
    if (cmd === "make" && a1) {
      const o = {};
      if (arg("shots")) o.shots = arg("shots").split(",").map(Number);
      if (arg("seconds")) o.seconds = Number(arg("seconds"));
      if (process.argv.includes("--redraw")) o.redraw = true;
      console.log(JSON.stringify(await make(a1, o), null, 2));
    } else if (cmd === "animate" && a1 && a2) {
      console.log(animate(path.resolve(a1), path.resolve(a2), { move: arg("move") ?? "in", seconds: Number(arg("seconds") ?? PICTURE_DEFAULTS.seconds) }));
    } else { console.log("usage: node factory/picture-clips.mjs make <reel> [--shots 1,2] [--seconds 8] [--redraw] | animate <picture> <out.mp4> [--move in|out|left|right|up|down] [--seconds 8]"); process.exit(1); }
  };
  run().catch((e) => { console.error(e.message); process.exit(1); });
}
