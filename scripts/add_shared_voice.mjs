// Usage: node scripts/add_shared_voice.mjs <voice_id> "<search text>"
// Adds a Voice Library voice to the user's own "My Voices" (key never printed).
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", quiet: true });
const [voiceId, search] = process.argv.slice(2);
const H = { "xi-api-key": process.env.ELEVENLABS_API_KEY, "Content-Type": "application/json" };
const s = await (await fetch(`https://api.elevenlabs.io/v1/shared-voices?page_size=30&search=${encodeURIComponent(search)}`, { headers: H })).json();
const v = s.voices.find((x) => x.voice_id === voiceId);
if (!v) {
  console.error("Voice not found in library search");
  process.exit(1);
}
const r = await fetch(`https://api.elevenlabs.io/v1/voices/add/${v.public_owner_id}/${voiceId}`, {
  method: "POST",
  headers: H,
  body: JSON.stringify({ new_name: v.name }),
});
const j = await r.json();
console.log(r.status, r.ok ? `added "${v.name}" as ${j.voice_id}` : JSON.stringify(j).slice(0, 300));
