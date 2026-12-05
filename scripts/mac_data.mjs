// Usage (from D:\AI Video): node scripts/mac_data.mjs reels/<slug> [track.mp3]
// Turns our ElevenLabs alignment (reels/<slug>/alignment.json + script.md "## Voice" lines) into the
// Motion-as-Code engine's data files:
//   motion-as-code/data/lyrics.json  one line per script line, word timings
//   motion-as-code/data/audio.json   voice loudness envelope (100 fps), word onsets, a nominal 120 bpm grid
//   motion-as-code/audio/track.mp3   the soundtrack the preview plays and the render muxes
//                                    (the voice, or the mixed track passed as 2nd argument)
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const dir = process.argv[2];
if (!dir) { console.error("Usage: node scripts/mac_data.mjs reels/<slug> [track.mp3]"); process.exit(1); }
const MAC = "motion-as-code";

// ---- script lines (same cleaning as align.mjs)
const raw = fs.readFileSync(path.join(dir, "script.md"), "utf8");
const section = raw.split(/^## Voice\s*$/m)[1]?.split(/^## /m)[0] ?? raw;
// starred = key words (*like this*): keep a per-word flag so captions can colour them
const starredLines = section.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"))
  .map((l) => l.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim()).filter((l) => l.replace(/\*/g, "").trim());
const keyFlags = starredLines.map((l) => {
  let inside = false;
  return l.split(" ").filter((t) => t.replace(/\*/g, "")).map((t) => {
    const starts = t.startsWith("*"), ends = t.replace(/[.,?!…:]+$/, "").endsWith("*");
    const flag = inside || starts;
    if (starts && !ends) inside = true;
    if (ends) inside = false;
    return flag;
  });
});
const scriptLines = starredLines.map((l) => l.replace(/\*/g, "").replace(/\s+/g, " ").trim());

// ---- aligned words
const al = JSON.parse(fs.readFileSync(path.join(dir, "alignment.json"), "utf8"));
// alignment.json from align.mjs (website voice) has `words`; from voice.mjs (API voice) only characters:
// rebuild words from the characters, skipping ElevenLabs audio tags like [excited] / [short pause].
function wordsFromChars(a) {
  const out = []; let cur = "", s = 0, e = 0, inTag = false;
  a.characters.forEach((ch, i) => {
    if (ch === "[") { inTag = true; return; }
    if (inTag) { if (ch === "]") inTag = false; return; }
    if (/\s/.test(ch)) { if (cur) out.push({ text: cur, start: s, end: e }); cur = ""; return; }
    if (!cur) s = a.character_start_times_seconds[i];
    cur += ch; e = a.character_end_times_seconds[i];
  });
  if (cur) out.push({ text: cur, start: s, end: e });
  return out;
}
const rawWords = al.words ?? wordsFromChars(al);
const words = rawWords.filter((w) => w.text.trim() && w.text.replace(/\*/g, "").trim()).map((w) => ({ w: w.text.replace(/\*/g, "").trim(), start: +w.start.toFixed(3), end: +w.end.toFixed(3), conf: 1 }));

let k = 0;
const lines = scriptLines.map((text, i) => {
  const n = text.split(" ").length;
  const ws = words.slice(k, k + n);
  k += n;
  if (ws.length !== n) throw new Error(`line ${i} "${text}" expected ${n} words, got ${ws.length}`);
  ws.forEach((w, j) => { if (keyFlags[i]?.[j]) w.key = true; });
  return { i, text, start: ws[0].start, end: ws.at(-1).end, words: ws };
});
if (k !== words.length) throw new Error(`script has ${k} words but alignment has ${words.length}`);

// ---- soundtrack + envelope
const track = process.argv[3] ?? path.join(dir, "voice.mp3");
// MAC_DATA_OUT=<folder> (HyperFrames engine): write lyrics/audio.json there and leave the shared engine copies alone
const OUT = process.env.MAC_DATA_OUT ? path.resolve(process.env.MAC_DATA_OUT) : path.join(MAC, "data");
if (!process.env.MAC_DATA_OUT) {
  fs.mkdirSync(path.join(MAC, "audio"), { recursive: true });
  fs.copyFileSync(track, path.join(MAC, "audio", "track.mp3"));
}

const voice = path.join(dir, "voice.mp3");
const pcm = spawnSync("ffmpeg", ["-v", "error", "-i", voice, "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1"], { maxBuffer: 1 << 28 }).stdout;
const s = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 1);
const hop = 160; // 10 ms
const rms = [];
for (let i = 0; i + hop <= s.length; i += hop) {
  let a = 0;
  for (let j = 0; j < hop; j++) a += (s[i + j] / 32768) ** 2;
  rms.push(Math.sqrt(a / hop));
}
const sorted = [...rms].sort((a, b) => a - b);
const ref = sorted[Math.floor(sorted.length * 0.97)] || 1;
const env = rms.map((v) => +Math.min(1, v / ref).toFixed(4));
// light smoothing
const sm = env.map((_, i) => +((env[i - 1] ?? env[i]) * 0.25 + env[i] * 0.5 + (env[i + 1] ?? env[i]) * 0.25).toFixed(4));
const duration = +(s.length / 16000 + 1.2).toFixed(3); // +1.2 s tail so the outro holds

const bpm = 120, beats = [], downbeats = [];
for (let t = 0, b = 0; t <= duration + 1; t += 60 / bpm, b++) { beats.push(+t.toFixed(3)); if (b % 4 === 0) downbeats.push(+t.toFixed(3)); }
const zeros = sm.map(() => 0);
const audio = {
  duration, bpm, fps: 100, beats, downbeats,
  sections: [{ name: "main", start: 0, end: duration }],
  features: { rms: sm, vocal: sm, low: zeros, mid: sm, high: zeros, drums: zeros, bass: zeros, other: zeros },
  onsets: { vocal: words.map((w) => [w.start, 1]), kick: [], snare: [], hat: [] },
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "lyrics.json"), JSON.stringify({ lines }, null, 1));
fs.writeFileSync(path.join(OUT, "audio.json"), JSON.stringify(audio));
console.log(`${lines.length} lines, ${words.length} words, ${duration} s → ${MAC}/data/{lyrics,audio}.json + audio/track.mp3`);
