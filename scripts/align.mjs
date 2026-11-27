// Usage: node scripts/align.mjs reels/<slug>/script.md
// For a voice.mp3 made on the ElevenLabs website: forced-aligns it to the "## Voice" text and writes
// alignment.json in the same shape as voice.mjs (per-character times + key_words), plus a public copy.
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { logUsage } from "./usage_log.mjs";
dotenv.config({ path: ".env.local", quiet: true });

const scriptPath = process.argv[2];
const dir = path.dirname(scriptPath);
const raw = fs.readFileSync(scriptPath, "utf8");
const section = raw.split(/^## Voice\s*$/m)[1]?.split(/^## /m)[0] ?? raw;
const starred = section.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#")).join(" ");
const keyWords = [...starred.matchAll(/\*([^*]+)\*/g)].flatMap((m) => m[1].split(/\s+/));
const text = starred.replace(/\*/g, "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();

const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });
fs.writeFileSync(path.join(dir, "alignment-request.json"), JSON.stringify({ at: new Date().toISOString(), service: "ElevenLabs forced alignment (word timing)", audio: "voice.mp3", chars: text.length, text }, null, 2));
let res;
try {
  res = await client.forcedAlignment.create({ file: fs.createReadStream(path.join(dir, "voice.mp3")), text });
} catch (e) {
  logUsage({ service: "elevenlabs", kind: "word-timing", reel: path.basename(dir), chars: text.length, ok: false, error: String(e?.message ?? e).slice(0, 300) });
  throw e;
}
logUsage({ service: "elevenlabs", kind: "word-timing", reel: path.basename(dir), chars: text.length, ok: true });
const chars = res.characters;
const alignment = {
  characters: chars.map((c) => c.text),
  character_start_times_seconds: chars.map((c) => c.start),
  character_end_times_seconds: chars.map((c) => c.end),
  key_words: keyWords,
  words: res.words.map((w) => ({ text: w.text, start: w.start, end: w.end })),
};
fs.writeFileSync(path.join(dir, "alignment.json"), JSON.stringify(alignment, null, 2));
// the public/ copy is only for the older Remotion reels (staticFile); factory reels don't need it
if (!/[\\/]factory[\\/]reels[\\/]/.test(path.resolve(dir))) {
  const pub = path.join("public", "reels", path.basename(dir));
  fs.mkdirSync(pub, { recursive: true });
  fs.copyFileSync(path.join(dir, "voice.mp3"), path.join(pub, "voice.mp3"));
}
console.log(`Aligned ${res.words.length} words, last ends at ${res.words.at(-1).end.toFixed(2)} s, loss ${res.loss?.toFixed?.(3)}`);
