// Usage: node scripts/design_voice.mjs <outDir>          -> makes 3 voice previews (mp3) + previews.json
//        node scripts/design_voice.mjs <outDir> --create=<n> "<name>"  -> saves preview n as a voice in the user's account
// Uses ElevenLabs Voice Design (works on the free plan). Key never printed.
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
dotenv.config({ path: ".env.local", quiet: true });
const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });
const outDir = process.argv[2];
const createArg = process.argv.find((a) => a.startsWith("--create="));
fs.mkdirSync(outDir, { recursive: true });

const description =
  "Indian male voice artist in his early 30s from Delhi, warm, confident and friendly TV-ad narrator. " +
  "Speaks natural Hinglish (Hindi mixed with English words) with a completely Indian accent, clear diction, " +
  "energetic but trustworthy, studio quality recording.";
const text =
  "Apni balcony ko jail bana rakha hai? Bhaari lohe ki grill, jung lagti hai, view chhup jaata hai. " +
  "Ab dekhiye Top Grills ki invisible grill. Wahi balcony, wahi safety, par view poora open! " +
  "Free site visit ke liye abhi call kijiye.";

if (!createArg) {
  const res = await client.textToVoice.design({ voiceDescription: description, modelId: "eleven_ttv_v3", text });
  const list = res.previews.map((p, i) => {
    const f = path.join(outDir, `preview_${i + 1}.mp3`);
    fs.writeFileSync(f, Buffer.from(p.audioBase64, "base64"));
    return { n: i + 1, generatedVoiceId: p.generatedVoiceId, file: f };
  });
  fs.writeFileSync(path.join(outDir, "previews.json"), JSON.stringify({ description, list }, null, 2));
  console.log(`Saved ${list.length} previews in ${outDir}`);
} else {
  const n = Number(createArg.split("=")[1]);
  const name = process.argv[process.argv.indexOf(createArg) + 1] || "Top Grills Hinglish";
  const { list } = JSON.parse(fs.readFileSync(path.join(outDir, "previews.json"), "utf8"));
  const v = await client.textToVoice.create({ voiceName: name, voiceDescription: description, generatedVoiceId: list[n - 1].generatedVoiceId });
  console.log(`Created voice "${name}": ${v.voiceId}`);
}
