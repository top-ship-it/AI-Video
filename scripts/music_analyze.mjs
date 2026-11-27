// Measure every track in factory/music/library.json (tempo, beat grid, energy) so Style Clone reels can pick the
// track closest to a reference's sound and line the beats up with the cuts. Run after adding music:
//   node scripts/music_analyze.mjs [--force]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { soundProfile } from "./audio_profile.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIB = path.join(ROOT, "factory", "music", "library.json");
const lib = JSON.parse(fs.readFileSync(LIB, "utf8"));
const force = process.argv.includes("--force");
let n = 0;
for (const t of lib.tracks) {
  if (t.sound && !force) continue;
  const f = path.join(ROOT, t.file);
  if (!fs.existsSync(f)) { console.error(`missing: ${t.file}`); continue; }
  const s = soundProfile(f);
  if (!s) continue;
  t.sound = { bpm: s.bpm, beatPhase: s.beatPhase, energy: s.energy, feel: s.feel, duration: s.duration };
  console.log(`${t.title}: ${s.bpm} BPM, ${s.feel} (${s.energy})`);
  n++;
}
fs.writeFileSync(LIB, JSON.stringify(lib, null, 2) + "\n");
console.log(`${n} track(s) measured`);
