// Usage (from D:\AI Video): node scripts/el_status.mjs
// Read-only ElevenLabs account check for the reel factory (uses no credits, never prints the key):
// plan, credits used / left, reset date, and which voices this key can use by API.
import dotenv from "dotenv";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";

dotenv.config({ path: ".env.local", quiet: true });
const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });

const s = await client.user.subscription.get();
const left = s.characterLimit - s.characterCount;
console.log(JSON.stringify({
  tier: s.tier,
  status: s.status,
  creditsUsed: s.characterCount,
  creditsLimit: s.characterLimit,
  creditsLeft: left,
  resetsOn: s.nextCharacterCountResetUnix ? new Date(s.nextCharacterCountResetUnix * 1000).toISOString().slice(0, 10) : null,
  reelsLeftApprox: Math.floor(left / 750),
  canUseInstantVoiceCloning: s.canUseInstantVoiceCloning,
}, null, 2));

const v = await client.voices.search({ pageSize: 100 });
console.log(`\nVoices on this account (${v.voices.length}):`);
for (const x of v.voices) console.log(`- ${x.name}  [${x.category}]  id=${x.voiceId}  lang=${x.labels?.language ?? x.labels?.accent ?? ""}`);
