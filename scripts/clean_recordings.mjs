// Make the owner's recordings usable: cut the unconfirmed words out of the audio (owner, 5 Dec 2026: "there are so
// many voices and scripts in the folder, I want to use them one by one for Flow videos").
// Usage (from the project folder):
//   node scripts/clean_recordings.mjs [--only 14_falling_objects] [--dry]
// Reads factory/voiceovers/gujarati/clean/cuts.json ({ cuts: { "<name>": ["exact words to remove", ...] } }),
// word-times each original with ElevenLabs forced alignment (cheap), cuts those words at word boundaries (keeping
// the natural pause before or after), and writes clean/audio/<name>.mp3 + clean/scripts/<name>.txt. The originals
// are never changed. Then it word-times the cleaned copy again and keeps it only if the words still line up.
// Results: clean/report.json.
// NOT USED since 5 Dec 2026: the owner finalised every recording ("don't cut anything from my audio or script"), so
// topics point at the originals again and this script stays only for reference. Do not run it for reels.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import dotenv from "dotenv";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { logUsage } from "./usage_log.mjs";
dotenv.config({ path: ".env.local", quiet: true });

const BASE = "factory/voiceovers/gujarati";
const CLEAN = path.join(BASE, "clean");
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const dry = args.includes("--dry");
const plan = JSON.parse(fs.readFileSync(path.join(CLEAN, "cuts.json"), "utf8")).cuts;
const reportFile = path.join(CLEAN, "report.json");
const report = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, "utf8")) : {};
const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });
fs.mkdirSync(path.join(CLEAN, "audio"), { recursive: true });
fs.mkdirSync(path.join(CLEAN, "scripts"), { recursive: true });

export const plainOf = (raw) => raw.replace(/\[[^\]]*\]/g, " ").replace(/\*/g, "").replace(/\s+/g, " ").trim();
const PUNCT = /[.,!?;:—…"'‘’“”()-]/;

/** Where each cut sits in the plain text, in order (the same words may be cut twice). */
export function locate(plain, cuts) {
  const out = [], from = new Map();
  for (const c of cuts) {
    const i = plain.indexOf(c, from.get(c) ?? 0);
    if (i < 0) throw new Error(`"${c}" is not in the text`);
    out.push([i, i + c.length]); from.set(c, i + c.length);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Words of the plain text with their character range and time (from per-character timing). */
function words(plain, chars) {
  const ws = [];
  for (const m of plain.matchAll(/\S+/g)) {
    let a = m.index, b = m.index + m[0].length - 1;
    while (a < b && PUNCT.test(plain[a])) a++;
    while (b > a && PUNCT.test(plain[b])) b--;
    ws.push({ from: m.index, to: m.index + m[0].length, start: chars[a]?.start ?? 0, end: chars[b]?.end ?? 0 });
  }
  return ws;
}

/** Time ranges to cut out of the audio for each text range. */
export function cutTimes(plain, ranges, ws) {
  return ranges.map(([a, b]) => {
    const inside = ws.filter((w) => w.from >= a - 1 && w.to <= b + 1 && w.from < b);
    const prev = [...ws].reverse().find((w) => w.to <= a + 1 && !inside.includes(w));
    const next = ws.find((w) => w.from >= b - 1 && !inside.includes(w));
    if (!inside.length) throw new Error(`no words inside "${plain.slice(a, b)}"`);
    const first = inside[0], last = inside[inside.length - 1];
    const after = plain.slice(b).trimStart()[0] ?? "";
    const wholeSentence = /[.!?]\s*$/.test(plain.slice(a, b));
    // the cut ends a sentence ("ગેપ, ચારસો કિલોની મજબૂતી."): keep the pause after it, cut from the word before
    if (!wholeSentence && /[.!?]/.test(after) && prev) return [prev.end + 0.02, last.end + 0.02];
    // otherwise keep the pause before it and cut up to the next kept word
    return [Math.max(prev ? prev.end + 0.02 : 0, first.start - 0.03), next ? next.start - 0.03 : last.end + 0.05];
  });
}

/** The script with the cut words removed (tags kept) and punctuation tidied. */
export function cleanScript(raw, cuts) {
  let s = raw;
  for (const c of cuts) {
    const t = c.trim().replace(/^,\s*/, "");
    const lead = c.trimStart().startsWith(",") ? "," : "";
    const re = new RegExp(`${lead ? ",\\s*" : ""}${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`);
    if (!re.test(s)) throw new Error(`"${c}" is not in the script`);
    s = s.replace(re, (m) => (/\s$/.test(m) && !/[.!?]$/.test(t) ? "" : " "));
  }
  return s.replace(/,\s*([.!?])/g, "$1").replace(/[ \t]+([.,!?])/g, "$1").replace(/[ \t]{2,}/g, " ").replace(/ +\n/g, "\n");
}

async function align(file, text, name) {
  const res = await client.forcedAlignment.create({ file: fs.createReadStream(file), text });
  logUsage({ service: "elevenlabs", kind: "word-timing", reel: `clean:${name}`, chars: text.length, ok: true });
  return res;
}
const dur = (f) => +spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout.trim();

if (/clean_recordings\.mjs$/.test(process.argv[1] ?? "")) {
  for (const [name, cuts] of Object.entries(plan)) {
    if (only && name !== only) continue;
    const src = path.join(BASE, "audio", `${name}.mp3`), txt = path.join(BASE, "scripts", `${name}.txt`);
    const raw = fs.readFileSync(txt, "utf8"), plain = plainOf(raw);
    const ranges = locate(plain, cuts);
    const script = cleanScript(raw, cuts);
    if (dry) { console.log(`${name}\n  ${plainOf(script)}`); continue; }
    try {
      const a = await align(src, plain, name);
      if (a.characters.length !== plain.length) throw new Error(`timing has ${a.characters.length} characters for ${plain.length}`);
      const keep = [], times = cutTimes(plain, ranges, words(plain, a.characters));
      let t = 0;
      for (const [x, y] of times) { if (x > t) keep.push([t, x]); t = Math.max(t, y); }
      const total = dur(src); keep.push([t, total]);
      const out = path.join(CLEAN, "audio", `${name}.mp3`);
      const F = 0.012; // tiny fades at every join, so no clicks
      const parts = keep.map(([x, y], i) => `[0]atrim=${x.toFixed(3)}:${y.toFixed(3)},asetpts=N/SR/TB,afade=t=in:d=${F},afade=t=out:st=${Math.max(0, y - x - F).toFixed(3)}:d=${F}[p${i}]`);
      const fc = `${parts.join(";")};${keep.map((_, i) => `[p${i}]`).join("")}concat=n=${keep.length}:v=0:a=1[o]`;
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-filter_complex", fc, "-map", "[o]", "-ar", "44100", "-c:a", "libmp3lame", "-q:a", "2", out], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(r.stderr.trim().split("\n").pop());
      fs.writeFileSync(path.join(CLEAN, "scripts", `${name}.txt`), script);
      // check: the cleaned words must still line up with the cleaned audio
      const b = await align(out, plainOf(script), name);
      const ok = b.loss <= Math.max(a.loss * 1.6, a.loss + 0.6);
      report[name] = { ok, at: new Date().toISOString(), removed: cuts, cutSeconds: times.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]), before: { seconds: +total.toFixed(2), loss: +a.loss.toFixed(3) }, after: { seconds: +dur(out).toFixed(2), loss: +b.loss.toFixed(3) } };
      console.log(`${ok ? "OK  " : "BAD "} ${name}: ${total.toFixed(1)} s → ${dur(out).toFixed(1)} s, loss ${a.loss.toFixed(2)} → ${b.loss.toFixed(2)}`);
    } catch (e) {
      report[name] = { ok: false, at: new Date().toISOString(), error: String(e.message ?? e).slice(0, 300) };
      console.log(`FAIL ${name}: ${e.message}`);
    }
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
  }
}
