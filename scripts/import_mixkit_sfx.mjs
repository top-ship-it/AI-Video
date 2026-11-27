// Usage (from D:\AI Video): node scripts/import_mixkit_sfx.mjs
// Downloads a curated set of real recordings from Mixkit (Mixkit Sound Effects Free License: free for videos incl.
// social media, no attribution required) into audio/mixkit/v3/<role>/, converts them to 48 kHz WAV, levels the
// ambience beds to -20 LUFS, adds them to factory/sfx/library.json and writes the credits to audio/CREDITS.txt.
// Safe to re-run: files already there are kept.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

// [mixkit id, role, title] — chosen for invisible-grill / balcony / installation reels
const SET = [
  // real ambience under the reel (balcony, city by day, breeze, garden)
  [2505, "ambience", "Urban ambience during the day"],
  [2465, "ambience", "Urban ambient sound"],
  [369, "ambience", "Urban city sounds and light car traffic"],
  [2427, "ambience", "Breeze through the trees"],
  [2658, "ambience", "Wind blowing ambience"],
  [2464, "ambience", "Morning sound in a garden"],
  [2467, "ambience", "Morning birds singing"],
  // metal foley: cable, track, anchor, steel
  [833, "metal", "Metal hammer hit"],
  [798, "metal", "Light hammering on metal"],
  [2177, "metal", "Metal grill quick hit"],
  [2858, "metal", "Gear metallic lock sound"],
  [2857, "metal", "Gear fast lock tap"],
  [3158, "metal", "Thin metal plate drop"],
  [2302, "metal", "Spring metal hit"],
  [2980, "metal", "Factory metal hard hit"],
  // tool foley: fitting, drilling, measuring
  [855, "tool", "Electrical drill"],
  [1823, "tool", "Drill on and off"],
  [815, "tool", "Quick drilling machine hum"],
  [817, "tool", "Garage pneumatic screwer"],
  [810, "tool", "Tape measure extend"],
  [839, "tool", "Tape measurement retract"],
  [1131, "tool", "Mechanical tool click"],
  [859, "tool", "Mechanical twist tool"],
  // real low end and impacts
  [2299, "sub", "Short bass hit"],
  [2300, "sub", "Knocking sub bass"],
  [788, "impact", "Big cinematic impact"],
  [2919, "impact", "Movie trailer whoosh hit"],
  [2609, "impact", "Whoosh resonating metallic hit"],
  // air whooshes
  [2607, "whoosh", "Fast air woosh"],
  [2604, "whoosh", "Deep air woosh"],
  [1471, "whoosh", "Cinematic wind swoosh"],
  [2632, "whoosh", "Whoosh wind sweep"],
];

const BASE = "audio/mixkit/v3";
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const lib = JSON.parse(fs.readFileSync("factory/sfx/library.json", "utf8"));
const added = {}, failed = [];
for (const [id, role, title] of SET) {
  const dir = path.posix.join(BASE, role);
  fs.mkdirSync(dir, { recursive: true });
  const out = path.posix.join(dir, `${id}-${slug(title)}.wav`);
  if (!fs.existsSync(out)) {
    const tmp = path.join(dir, `${id}.mp3`);
    const dl = spawnSync("curl", ["-sSfL", "-A", "Mozilla/5.0", "-o", tmp, `https://assets.mixkit.co/active_storage/sfx/${id}/${id}-preview.mp3`], { encoding: "utf8" });
    if (dl.status !== 0 || !fs.existsSync(tmp) || fs.statSync(tmp).size < 2000) { failed.push(`${id} ${title}: ${dl.stderr.trim() || "empty file"}`); fs.rmSync(tmp, { force: true }); continue; }
    // ambience: level to -20 LUFS so every bed sits the same under the voice; one-shots are levelled by the mixer
    const af = role === "ambience" ? ["-af", "loudnorm=I=-20:TP=-3:LRA=11"] : [];
    const cv = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", tmp, ...af, "-ar", "48000", "-ac", "2", out], { encoding: "utf8" });
    fs.rmSync(tmp, { force: true });
    if (cv.status !== 0) { failed.push(`${id} ${title}: ${cv.stderr.trim()}`); continue; }
  }
  (added[role] ??= []).push(out);
}

const ROLE_INFO = {
  ambience: { peakDb: -34, note: "real ambience bed under the whole reel (Mixkit, levelled to -20 LUFS)" },
  metal: { peakDb: -12, note: "metal foley on cable / track / anchor / steel words (Mixkit)" },
  tool: { peakDb: -13, note: "tool foley on fitting / drilling / measuring words and on steps (Mixkit)" },
};
for (const [role, files] of Object.entries(added)) {
  const r = (lib.roles[role] ??= { ...(ROLE_INFO[role] ?? { peakDb: -12 }), files: [] });
  if (role === "ambience") { // real recordings replace the synthetic bed; it stays as "roomtone" for reels without a match
    const synth = (r.files ?? []).filter((f) => f.startsWith("audio/synth/"));
    if (synth.length) lib.roles.roomtone = { peakDb: -34, note: "synthetic room tone (fallback bed)", files: synth };
    r.files = (r.files ?? []).filter((f) => !f.startsWith("audio/synth/"));
    Object.assign(r, ROLE_INFO.ambience);
  }
  r.files = [...new Set([...(r.files ?? []), ...files])];
}
fs.writeFileSync("factory/sfx/library.json", JSON.stringify(lib, null, 2));

const credits = "audio/CREDITS.txt", mark = "Sound design pack v3 (audio/mixkit/v3/";
if (!fs.readFileSync(credits, "utf8").includes(mark)) {
  fs.appendFileSync(credits, `\n${mark}, downloaded ${new Date().toISOString().slice(0, 10)}, Mixkit Sound Effects Free License, no attribution required):\n` +
    SET.map(([id, role, title]) => `  ${role.padEnd(8)} ${String(id).padEnd(5)} "${title}"  https://mixkit.co/free-sound-effects/ (sfx id ${id})`).join("\n") + "\n");
}
console.log(`ok: ${Object.entries(added).map(([k, v]) => `${k} ${v.length}`).join(", ")}${failed.length ? `\nFAILED:\n${failed.join("\n")}` : ""}`);
