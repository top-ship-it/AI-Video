// Usage: node scripts/list_voices.mjs  -> lists voices in the user's own ElevenLabs account (key never printed)
import dotenv from "dotenv";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
dotenv.config({ path: ".env.local", quiet: true });
const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });
const res = await client.voices.getAll();
const current = process.env.ELEVENLABS_VOICE_ID;
for (const v of res.voices) {
  const l = v.labels || {};
  console.log(
    `${v.voiceId === current ? "*" : " "} ${v.voiceId} | ${v.name} | ${v.category} | ${l.accent || ""} ${l.language || ""} ${l.gender || ""} ${l.age || ""} ${l.description || l.descriptive || ""} ${l.use_case || ""}`
  );
}
