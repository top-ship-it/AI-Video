// Usage: node scripts/voice.mjs reels/<slug>/script.md [--dry-run]
// Reads the script, sends it to ElevenLabs "with timestamps", and saves
//   reels/<slug>/voice.mp3, reels/<slug>/alignment.json
//   public/reels/<slug>/voice.mp3  (copy Remotion can load with staticFile)
// The API key is read from .env.local and is never printed.

import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { logUsage } from "./usage_log.mjs";

dotenv.config({ path: ".env.local", quiet: true });

const scriptPath = process.argv[2];
const dryRun = process.argv.includes("--dry-run");
if (!scriptPath) {
  console.error("Usage: node scripts/voice.mjs reels/<slug>/script.md [--dry-run]");
  process.exit(1);
}

const raw = fs.readFileSync(scriptPath, "utf8");
// Only lines under a "## Voice" heading are spoken (if present); otherwise the whole file
// minus markdown headings/comments.
const voiceSection = raw.split(/^## Voice\s*$/m)[1]?.split(/^## /m)[0] ?? raw;
const lines = voiceSection
  .split(/\r?\n/)
  .filter((l) => l.trim() && !l.startsWith("#") && !l.startsWith("<!--"));
const starred = lines.join(" ");
const keyWords = [...starred.matchAll(/\*([^*]+)\*/g)].flatMap((m) => m[1].split(/\s+/));
const text = starred.replace(/\*/g, "").replace(/\s+/g, " ").trim();

console.log(`Characters to generate: ${text.length} (about ${text.length} ElevenLabs credits)`);
if (dryRun) process.exit(0);

// --key-env=<NAME>: a voice that lives in another ElevenLabs account uses that account's key (.env.local NAME=)
const keyEnv = (process.argv.find((a) => a.startsWith("--key-env=")) ?? "").split("=")[1] || "ELEVENLABS_API_KEY";
const apiKey = process.env[keyEnv];
if (!apiKey || apiKey.includes("paste")) {
  console.error(`No ElevenLabs key found. Open .env.local and paste your key after ${keyEnv}=`);
  process.exit(1);
}
// --voice=<id> overrides the default voice (must be a voice in the user's own account)
const voiceArg = process.argv.find((a) => a.startsWith("--voice="));
const voiceId = voiceArg ? voiceArg.split("=")[1] : process.env.ELEVENLABS_VOICE_ID;
if (!voiceId || voiceId.includes("paste")) {
  console.error("No voice chosen. Put a voice ID from your ElevenLabs account in .env.local (ELEVENLABS_VOICE_ID=)");
  process.exit(1);
}
const modelArg = process.argv.find((a) => a.startsWith("--model="));
const modelId = (modelArg ? modelArg.split("=")[1] : "") || process.env.ELEVENLABS_MODEL_ID || "eleven_v3";

// Expressiveness. eleven_v3 takes stability 0 / 0.5 / 1 (Creative / Natural / Robust): lower = more emotion and
// reaction to the [tags], higher = steadier. Older models get settings tuned for a lively, human read.
const stabArg = (process.argv.find((a) => a.startsWith("--stability=")) ?? "").split("=")[1] || "natural";
const V3_STAB = { creative: 0, natural: 0.5, robust: 1 };
const voiceSettings = modelId === "eleven_v3"
  ? { stability: V3_STAB[stabArg] ?? 0.5 }
  : { stability: stabArg === "creative" ? 0.25 : stabArg === "robust" ? 0.6 : 0.38, similarityBoost: 0.8, style: stabArg === "robust" ? 0.2 : 0.45, useSpeakerBoost: true };

const client = new ElevenLabsClient({ apiKey });
const reqDir = path.dirname(scriptPath), outputFormat = process.env.ELEVENLABS_OUTPUT_FORMAT || "mp3_44100_128";
// the exact request, kept with the reel (dashboard → Usage & logs → Prompts)
fs.writeFileSync(path.join(reqDir, "voice-request.json"), JSON.stringify({ at: new Date().toISOString(), service: "ElevenLabs text to speech", voiceId, modelId, voiceSettings, outputFormat, chars: text.length, text }, null, 2));
let res;
try {
  res = await client.textToSpeech.convertWithTimestamps(voiceId, {
    text,
    modelId,
    voiceSettings,
    // 192 kbps needs Creator tier; 128 kbps works on every plan. Override with ELEVENLABS_OUTPUT_FORMAT.
    outputFormat,
  });
} catch (e) {
  logUsage({ service: "elevenlabs", kind: "voice", reel: path.basename(reqDir), chars: text.length, voiceId, modelId, ok: false, error: String(e?.message ?? e).slice(0, 300) });
  throw e;
}

const dir = path.dirname(scriptPath);
const slug = path.basename(dir);
const audio = Buffer.from(res.audioBase64, "base64");
fs.writeFileSync(path.join(dir, "voice.mp3"), audio);

const a = res.alignment;
const alignment = {
  characters: a.characters,
  character_start_times_seconds: a.characterStartTimesSeconds,
  character_end_times_seconds: a.characterEndTimesSeconds,
  key_words: keyWords,
};
fs.writeFileSync(path.join(dir, "alignment.json"), JSON.stringify(alignment, null, 2));

// the public/ copy is only for the older Remotion reels (staticFile); factory reels don't need it
if (!/[\\/]factory[\\/]reels[\\/]/.test(path.resolve(dir))) {
  const pub = path.join("public", "reels", slug);
  fs.mkdirSync(pub, { recursive: true });
  fs.copyFileSync(path.join(dir, "voice.mp3"), path.join(pub, "voice.mp3"));
}

const dur = a.characterEndTimesSeconds.at(-1) ?? 0;
logUsage({ service: "elevenlabs", kind: "voice", reel: slug, chars: text.length, voiceId, modelId, ok: true, seconds: +dur.toFixed(1) });
console.log(`Saved voice.mp3 (${dur.toFixed(1)} s) and alignment.json in ${dir}`);
