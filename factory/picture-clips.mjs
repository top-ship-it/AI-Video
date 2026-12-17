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
// Free: no Flow credits, no API key, no paid service. The AI that runs the factory draws the pictures when it can
// (owner, 15 Dec 2026: "everything done by that AI, not another"): Antigravity (Nano Banana) or ChatGPT/Codex (its
// image tool). Claude, the Gemini CLI, OpenCode and Copilot cannot draw, so with them Antigravity draws. People in the pictures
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

/** Which AI draws the pictures: the chosen AI when it can draw, else Antigravity. settings.pictureClips.drawer pins one. */
/** Every engine the dashboard offers. Owner, 17 Dec 2026: "when AI is selected from AI engine all the factory work
 *  should be completed by that AI only": the topic, the script, the pictures, the clips when Flow has no credits. */
export const DRAWERS = { claude: "Claude", codex: "Codex", gemini: "Gemini", antigravity: "Antigravity", opencode: "OpenCode", copilot: "Copilot" };
/** The AI chosen in the dashboard (settings.engine.agent; Claude when none, as the dashboard). */
export const engineAgent = (s) => (DRAWERS[s?.engine?.agent] ? s.engine.agent : "claude");
export function pictureDrawer(s) {
  return engineAgent(s); // no other AI draws for it, and no pin (settings.pictureClips.drawer is ignored)
}

/** What the AI is asked: one picture from the shot's Flow prompt, saved at `out`, with the reference photos. */
export function pictureRequest(prompt, out, refs = [], drawer = "antigravity") {
  return [
    drawer === "codex"
      ? "Make ONE picture with your built-in image generation tool (the imagegen skill), one generation. Do nothing else: no code, no other files."
      : drawer === "antigravity"
        ? "Make ONE picture with your image-generator subagent (Nano Banana). Do nothing else: no code, no other files."
        : "Make ONE picture with the image-generation tool you have (a built-in image tool, an MCP server or a skill), one generation. If you have none, make it as photoreal as you can with the tools on this computer (Blender, Python, ffmpeg). No other files.",
    "It must be a photorealistic VERTICAL 9:16 picture (portrait, taller than wide), like one sharp frame of a real phone video: natural light, true colours, real skin texture, nothing glossy or painted.",
    "No text, captions, logos, signs or watermark anywhere in the picture.",
    refs.length && drawer === "codex" ? `The reference photos are attached to this message (also on disk: ${refs.join(" ; ")}). Keep what they show exactly (the same person's face and clothes; the real grill: thin light-grey stainless cables in a slim track).` : "",
    refs.length && drawer !== "codex" ? `Give the image generator these reference photos as image inputs and keep what they show exactly (the same person's face and clothes; the real grill: thin light-grey stainless cables in a slim track): ${refs.join(" ; ")}` : "",
    "", "The shot (written for a video: draw its single best moment):", prompt, "",
    `Save the finished picture exactly at: ${out}  (copy it there if the ${drawer === "codex" ? "tool" : "subagent"} saves it somewhere else).`,
    "Then reply with one line only: SAVED <path> <width>x<height>, or FAILED <reason>.",
  ].filter((l) => l !== null).join("\n");
}

/** Runs the chosen engine once, headless in `cwd`, with the same switches as the dashboard's runs (agents.ts runSpec),
 *  and returns { ok, text, error }. Codex gets `refs` attached; the others read them from disk (named in the message). */
export function askAgent(id, message, { cwd, timeoutMs = 1800000, model, refs = [], settings = {} } = {}) {
  const bin = settings.engine?.agents?.[id]?.bin;
  if (id === "codex") return askCodex(message, { cwd, timeoutMs, model, refs, bin: bin || "codex" });
  if (id === "antigravity") {
    const b = bin || agyBin(settings);
    if (!b) return Promise.resolve({ ok: false, error: "Google Antigravity (agy) is not installed: dashboard → Engine → Antigravity → Install, then sign in" });
    return askAntigravity(b, message, { cwd, timeoutMs, effort: "high", model });
  }
  const env = { ...process.env }, m = model ? [id === "gemini" || id === "opencode" ? "-m" : "--model", model] : [];
  const spec = {
    claude: () => { delete env.ANTHROPIC_API_KEY; return [bin || "claude", ["-p", "--output-format", "text", "--dangerously-skip-permissions", ...m]]; },
    gemini: () => { env.GOOGLE_GENAI_USE_GCA = "true"; env.GEMINI_CLI_TRUST_WORKSPACE = "true"; return [bin || "gemini", ["--approval-mode", "yolo", ...m]]; },
    opencode: () => [bin || "opencode", ["run", "--auto", ...m]],
    copilot: () => [bin || "copilot", ["--allow-all", "--no-ask-user", "--no-auto-update", "--deny-tool", "read(.env.local)", ...m]],
  }[id];
  if (!spec) return Promise.resolve({ ok: false, error: `unknown AI engine "${id}"` });
  const [cmd, args] = spec();
  return new Promise((resolve) => {
    const win = process.platform === "win32", q = (a) => (win && /[\s&()^]/.test(a) ? `"${a}"` : a);
    const p = spawn(cmd, win ? args.map(q) : args, { cwd, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: win });
    let out = "", err = "";
    const timer = setTimeout(() => { try { p.kill(); } catch {} }, timeoutMs);
    p.stdout.on("data", (c) => { out += c; });
    p.stderr.on("data", (c) => { err += c; });
    p.on("error", (e) => { clearTimeout(timer); resolve({ ok: false, error: e.message }); });
    p.on("close", (code) => {
      clearTimeout(timer);
      const text = out.trim().split("\n").slice(-20).join("\n");
      resolve({ ok: code === 0, text, error: code === 0 ? null : (err.trim().split("\n").pop() || text.split("\n").pop() || `${cmd} exited ${code}`) });
    });
    p.stdin.end(refs.length && id !== "codex" ? `${message}\n\nFiles to look at (on disk): ${refs.join(" ; ")}` : message);
  });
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

/** Runs `codex exec` once (headless, signed in with the owner's ChatGPT plan) and returns { ok, text, error }. */
export function askCodex(message, { cwd, timeoutMs, model, refs = [], bin = "codex" } = {}) {
  return new Promise((resolve) => {
    const last = path.join(os.tmpdir(), `codex-picture-${process.pid}-${Date.now()}.txt`);
    // the prompt (stdin, "-") comes before -i: -i takes every value after it
    const args = ["exec", "--skip-git-repo-check", "-s", "workspace-write", "-c", "approval_policy=never", "-C", cwd, "-o", last,
      ...(model ? ["-m", model] : []), "-", ...(refs.length ? ["-i", ...refs] : [])];
    const win = process.platform === "win32", q = (a) => (win && /[\s&()^]/.test(a) ? `"${a}"` : a);
    const p = spawn(bin, win ? args.map(q) : args, { cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: win });
    let out = "", err = "";
    const timer = setTimeout(() => { try { p.kill(); } catch {} }, timeoutMs);
    p.stdout.on("data", (c) => { out += c; });
    p.stderr.on("data", (c) => { err += c; });
    p.on("error", (e) => { clearTimeout(timer); resolve({ ok: false, error: e.message }); });
    p.on("close", (code) => {
      clearTimeout(timer);
      let text = ""; try { text = fs.readFileSync(last, "utf8").trim(); fs.rmSync(last, { force: true }); } catch {}
      const lines = `${err}\n${out}`.trim().split("\n").filter(Boolean);
      const tail = lines.find((l) => /^ERROR:/.test(l.trim())) ?? lines.slice(-3).join(" ");
      resolve({ ok: code === 0, text, error: code === 0 ? null : (text || tail || `codex exited ${code}`) });
    });
    p.stdin.end(message);
  });
}
/** The newest picture Codex's image tool saved since `since` (it keeps them in ~/.codex/generated_images). */
function newestCodexPicture(since) {
  const root = path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "generated_images");
  let best = null;
  const walk = (d) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f); else if (PIC_EXT.test(e.name)) { const t = fs.statSync(f).mtimeMs; if (t >= since && (!best || t > best.t)) best = { f, t }; }
  } };
  walk(root);
  return best?.f ?? null;
}

/** Asks the chosen AI for one picture; returns the picture's path (throws with the reason when there is none). */
export async function drawPicture(prompt, out, refs = [], o = {}) {
  const drawer = o.drawer ?? "antigravity", who = DRAWERS[drawer] ?? drawer;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.rmSync(out, { force: true });
  const timeoutMs = (o.timeoutMinutes ?? PICTURE_DEFAULTS.timeoutMinutes) * 60000, started = Date.now();
  let r;
  if (drawer === "codex") {
    r = await askCodex(pictureRequest(prompt, out, refs, "codex"), { cwd: path.dirname(out), timeoutMs, model: o.codexModel, refs, bin: o.codexBin });
    if (!fs.existsSync(out)) { const made = newestCodexPicture(started); if (made) fs.copyFileSync(made, out); }
  } else if (drawer === "antigravity") {
    const bin = o.bin ?? agyBin(o.settings);
    if (!bin) throw new Error("Google Antigravity (agy) is not installed: dashboard → Engine → Antigravity → Install, then sign in");
    r = await askAntigravity(bin, pictureRequest(prompt, out, refs), { cwd: path.dirname(out), timeoutMs, effort: o.effort, model: o.model });
  } else {
    r = await askAgent(drawer, pictureRequest(prompt, out, refs, drawer), { cwd: path.dirname(out), timeoutMs, model: o.settings?.engine?.agents?.[drawer]?.model || undefined, refs, settings: o.settings ?? {} });
  }
  // the picture may have been saved under another extension or name next to `out`: take the newest one
  if (!fs.existsSync(out)) {
    const d = path.dirname(out), stem = path.parse(out).name;
    const alt = fs.readdirSync(d).filter((f) => PIC_EXT.test(f) && f.startsWith(stem)).map((f) => path.join(d, f));
    if (alt.length) fs.renameSync(alt[0], out);
  }
  if (!fs.existsSync(out) || fs.statSync(out).size < 20000) {
    const why = r.error || (/FAILED/i.test(r.text) ? r.text : "no picture was saved");
    if (/sign.?in|log.?in|auth|unauthori[sz]ed|credential/i.test(why)) throw new Error(`${who} is not signed in: ${why}`);
    if (BUSY.test(why)) throw new Error(`Google's picture model is busy right now: ${String(why).slice(0, 200)}`);
    if (/quota|rate.?limit|limit reached|usage limit|too many/i.test(why)) throw new Error(`${who}'s picture limit is used up for now: ${why}`);
    throw new Error(`${who} made no picture: ${String(why).slice(0, 300)}`);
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
  const drawer = opts.drawer ?? pictureDrawer(settings), who = DRAWERS[drawer];
  const cfg = { ...PICTURE_DEFAULTS, model: settings.engine?.agents?.antigravity?.model || undefined, codexModel: settings.engine?.agents?.codex?.model || undefined,
    codexBin: settings.engine?.agents?.codex?.bin || undefined, ...(settings.pictureClips ?? {}), ...opts, drawer };
  const { takeName, missingShots } = await import("./flow-inbox.mjs");
  const { ingredientFile, withoutMissingRefs } = await import("./flow-robot.mjs");
  const { shotIngredients } = await import("./flow.mjs");
  const cdir = path.join(dir, "clips"), pdir = path.join(dir, "pictures");
  fs.mkdirSync(cdir, { recursive: true }); fs.mkdirSync(pdir, { recursive: true });
  const p = { ...(flow.pictures ?? {}) };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
  if (p.state === "running" && p.pid && p.pid !== process.pid && alive(p.pid)) throw new Error(`${DRAWERS[p.engine] ?? "Antigravity"} is already drawing this reel's pictures (pid ${p.pid})`);
  const save = (patch) => { Object.assign(p, patch, { at: nowIso() }); const f = readJson(fp, flow); f.pictures = p; writeJson(fp, f); };
  const note = (text, status) => { const m = readJson(mp, {}); if (status) m.status = status; m.statusHistory = [...(m.statusHistory ?? []), { at: nowIso(), status: status ?? m.status, note: text }]; writeJson(mp, m); };
  const todo = flow.shots.filter((s) => missingShots(cdir, [s]).length).filter((s) => !opts.shots || opts.shots.includes(s.n));
  if (!todo.length) { save({ state: "done" }); return { reel: id, done: 0, note: "every shot already has a clip" }; }
  save({ state: "running", pid: process.pid, engine: drawer, error: null, total: todo.length, done: 0 });
  note(`Flow has no credits: ${who} draws ${todo.length} pictures and the factory moves a camera over them`);
  let done = 0;
  try {
    for (const s of todo) {
      const pic = path.join(pdir, `shot-${String(s.n).padStart(2, "0")}.png`);
      const names = shotIngredients(s, flow, 4).filter((n) => ingredientFile(dir, n)).slice(0, 3);
      const refs = names.map((n) => ingredientFile(dir, n));
      if (cfg.redraw || !fs.existsSync(pic)) {
        let last;
        for (let a = 1; a <= cfg.attempts; a++) {
          save({ shot: s.n, note: `shot ${s.n}: ${who} is drawing the picture${a > 1 ? ` (try ${a})` : ""}` });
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
      const out = path.join(cdir, takeName(cdir, s.n, `${drawer}.mp4`));
      animate(pic, out, { move, seconds: cfg.seconds });
      done++;
      save({ done, note: `shot ${s.n}: ${path.basename(out)}${size && size.h < size.w * 1.5 ? " (the picture was not 9:16: cropped to fit)" : ""}` });
    }
    const missing = missingShots(cdir, flow.shots);
    if (!missing.length) {
      save({ state: "done", note: `all ${flow.shots.length} shots have a clip` });
      const m = readJson(mp, {}); m.clipSource = `${drawer}-pictures`; writeJson(mp, m);
      note(`${who} drew every shot (${done} pictures, animated by code; no Flow credits)`, "clips-uploaded");
    } else save({ state: "partial", stoppedAt: nowIso(), note: `shots ${missing.join(", ")} still have no clip` });
    return { reel: id, done, missing, status: missing.length ? "uploading" : "clips-uploaded" };
  } catch (e) {
    const retryable = !/not signed in|not installed|not a Flow reel|already drawing/.test(e.message);
    save({ state: "stopped", stoppedAt: nowIso(), error: e.message, retryable, done });
    note(`${who} pictures stopped: ${e.message}`);
    try { const { notify } = await import("./notify.mjs"); notify("flow", `${who} stopped drawing reel ${id}: ${e.message}`, { reel: id, key: `pictures:${id}:${e.message.slice(0, 40)}` }); } catch {}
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
