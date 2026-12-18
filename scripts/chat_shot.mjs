// A phone chat as one shot of a reel (factory/CHAT.md). Drama and film beats can carry
//   "chat": { ...the chat_phone spec... }   or   "chat": "chat/family.json"   (relative to the reel folder)
// and this renders it to clips/bNN-chat-<hash>.mp4 (silent picture, sized to the beat) plus a .wav with its typing,
// send, pop and ding sounds, which the reel's own mix lays in at the beat's start. A changed chat gets a new file
// (the hash), an unchanged one is reused. Top Grills defaults: the TG avatar, gold sent bubbles, warm-white page,
// and a slow camera on the bottom of the chat when the spec has none.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CODE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const py = process.platform === "win32" ? "python" : "python3";

export const CHAT_DEFAULTS = {
  size: [1080, 1920], fps: 30, bg: "#F4F1EA", accent: "#C8A96A", accentInk: "#18191B",
  brand: { name: "Top Grills", mark: "TG", colour: "#18191B" },
};

/** The full chat spec of a beat (its own file or inline object), with the defaults and a length of at least `dur`. */
export function chatSpec(dir, chat, dur) {
  const own = typeof chat === "string" ? JSON.parse(fs.readFileSync(path.resolve(dir, chat), "utf8")) : { ...chat };
  const spec = { ...CHAT_DEFAULTS, ...own, brand: { ...CHAT_DEFAULTS.brand, ...(own.brand ?? {}) } };
  spec.dur = Math.max(+own.dur || 0, +dur || 0);
  if (!spec.camera?.length) {
    spec.autoCamera = true; // chatBeats puts in the living camera once the message times are known (liveCamera)
    /* that camera never shows the phone above ~480 px down the frame, under the caption in the top third: older
       messages scroll out below it */
    if (spec.viewTop == null) spec.viewTop = 360;
  }
  return spec;
}

/** The living chat camera (owner's motion rule, 17 Dec 2026: a drama moves like the reference reels, median frame
 *  change 1.4+). The phone's bottom (the composer) stays put and it never leaves the frame sideways, so both sides'
 *  bubbles stay whole: a push in (scale 1.27) as each message lands, then a drift out (1.10, a little to one side),
 *  and in gaps longer than ~1.3 s more legs of about 1.1 s, so the shot never holds still. */
export function liveCamera(messages, dur) {
  const at = (t, scale, x = 0) => ({ t: +t.toFixed(3), scale, x, y: Math.round(930 - 933 * scale) });
  const lands = (messages ?? []).map((m) => m.at).filter((t) => t >= 0 && t < dur).sort((a, b) => a - b);
  const keys = [at(0, 1.2)];
  let side = 1;
  const fill = (from, to) => { // slow legs between two moments
    const n = Math.floor((to - from) / 1.1);
    for (let k = 1; k <= n; k++) { side = -side; keys.push(at(from + ((to - from) * k) / n, k % 2 ? 1.1 : 1.22, side * (k % 2 ? 40 : 20))); }
  };
  for (const t of lands) {
    const last = keys.at(-1);
    if (t - 0.05 - last.t > 1.3) fill(last.t, t - 0.05);
    else if (t - 0.05 > last.t + 0.15) { side = -side; keys.push(last.scale > 1.2 ? at(t - 0.05, 1.16, side * 24) : { ...last, t: +(t - 0.05).toFixed(3) }); }
    if (t + 0.5 <= keys.at(-1).t) continue; // two messages at once: one push
    keys.push(at(t + 0.45, 1.27));
  }
  const last = keys.at(-1);
  if (dur - last.t > 0.3) fill(last.t, dur);
  if (keys.at(-1).t < dur) keys.push({ ...keys.at(-1), t: +dur.toFixed(3) });
  return keys;
}

/** Every word a chat puts on screen (for the facts, banned-words and fresh-words checks). */
export function chatTexts(dir, chat) {
  try {
    const s = typeof chat === "string" ? JSON.parse(fs.readFileSync(path.resolve(dir, chat), "utf8")) : chat ?? {};
    return [s.chat?.title, s.lock?.text, ...(s.messages ?? []).map((m) => m.text)].filter(Boolean).map(String);
  } catch { return []; }
}

/** Render one chat: { clip, sound } paths relative to `dir`. */
export function renderChatClip(dir, name, spec, { log = console.log } = {}) {
  const hash = crypto.createHash("sha1").update(JSON.stringify(spec)).digest("hex").slice(0, 8);
  const base = path.join(dir, "clips", `${name}-${hash}`);
  const clip = `${base}.mp4`, sound = `${base}.wav`;
  if (!fs.existsSync(clip) || !fs.existsSync(sound)) {
    fs.mkdirSync(path.dirname(base), { recursive: true });
    const specFile = `${base}.json`;
    fs.writeFileSync(specFile, JSON.stringify(spec, null, 1));
    const r = spawnSync(process.execPath, [path.join(CODE, "scripts", "chat_phone.mjs"), specFile, "--out", clip, "--no-sound"], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`chat shot ${name}: ${(r.stderr || r.stdout || "").trim().split("\n").pop()}`);
    const s = spawnSync(py, ["-I", path.join(CODE, "scripts", "chat_sfx.py"), `${base}.events.json`, sound, String(spec.dur)], { encoding: "utf8" });
    if (s.status !== 0) throw new Error(`chat sounds ${name}: ${(s.stderr || "").trim().split("\n").pop()}`);
    log(`chat: ${path.relative(dir, clip)} (${spec.dur.toFixed(1)} s, ${(spec.messages ?? []).length} messages)`);
  }
  const rel = (f) => path.relative(dir, f).replace(/\\/g, "/");
  return { clip: rel(clip), sound: rel(sound) };
}

/** Renders every beat with a "chat" (durations from the reel's plan: beat i lasts durs[i] s) and writes the clip and
 *  its sound into the reel's json (beat.clip, beat.chatSound), as the other clip makers do. */
export function chatBeats(dir, jsonName, durs, { log = console.log, prepare = null } = {}) {
  const file = path.join(dir, jsonName);
  const d = JSON.parse(fs.readFileSync(file, "utf8"));
  let changed = 0;
  const history = new Map(); // chat title -> the messages shown so far: a chat that goes on in a later beat keeps them
  (d.beats ?? []).forEach((b, i) => {
    if (!b.chat) return;
    let spec = chatSpec(dir, b.chat, (durs[i] ?? 4) + 0.7); // a little longer than the beat: transitions overlap
    if (prepare) spec = prepare(i, spec);
    const title = spec.chat?.title ?? "";
    const before = spec.carry === false ? [] : history.get(title) ?? [];
    const own = (spec.messages ?? []).map((m) => ({ ...m }));
    spec.messages = [...before.map((m, k) => ({ ...m, at: -2 + k * 0.001, type: false })), ...own];
    history.set(title, [...before, ...own.map(({ at, line, ...m }) => m)]);
    if (spec.autoCamera) { spec.camera = liveCamera(own, spec.dur); spec.cameraEase ??= "sine"; spec.sway ??= { x: 22, period: 2.7 }; delete spec.autoCamera; }
    const { clip, sound } = renderChatClip(dir, `b${String(i + 1).padStart(2, "0")}-chat`, spec, { log });
    if (b.clip !== clip || b.chatSound !== sound) { b.clip = clip; b.chatSound = sound; changed++; }
  });
  if (changed) fs.writeFileSync(file, JSON.stringify(d, null, 2));
  return changed;
}
