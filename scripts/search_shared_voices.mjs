// Usage: node scripts/search_shared_voices.mjs [search] -> searches the public ElevenLabs Voice Library (read-only)
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", quiet: true });
const q = new URLSearchParams({ page_size: "40", language: "hi", sort: "usage_character_count_1y" });
if (process.argv[2]) q.set("search", process.argv[2]);
if (process.argv[3]) q.set("gender", process.argv[3]);
const r = await fetch(`https://api.elevenlabs.io/v1/shared-voices?${q}`, {
  headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY },
});
const j = await r.json();
if (!r.ok) {
  console.error(r.status, JSON.stringify(j).slice(0, 300));
  process.exit(1);
}
for (const v of j.voices) {
  console.log(
    `${v.voice_id} | ${v.public_owner_id} | ${v.name} | ${v.gender} ${v.age} ${v.accent} | ${v.use_case} | ${v.descriptive} | uses1y=${v.usage_character_count_1y} | ${(v.description || "").replace(/\s+/g, " ").slice(0, 90)}`
  );
}
