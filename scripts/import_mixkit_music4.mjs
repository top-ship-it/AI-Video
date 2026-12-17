// Usage (from D:\AI Video): node scripts/import_mixkit_music4.mjs
// Music pack 4, the drama score (owner, 17 Dec 2026, yes to downloading free cinematic tracks): the five drama
// references play piano and strings that rise and fall with the story; the library had none, so the dramas kept
// picking the same lo-fi track. 8 human-drama tracks from mixkit.co/free-stock-music/mood/emotional/ (read 17 Dec
// 2026; Mixkit Stock Music Free License: social media videos and online ads allowed, no attribution required; not
// for TV, radio, CDs, games or music-only remixes). Family "cinematic": scripts/drama.mjs picks from it first.
// Downloads into audio/mixkit/music4/, adds them to factory/music/library.json, then measures tempo and energy
// (scripts/music_analyze.mjs). Safe to re-run.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

// [mixkit id, title, artist, genre, moods, energy 1-3, family]
const SET = [
  [614, "Silent Descent", "Eugenio Mininni", "Cinematic", ["cinematic", "reflective", "melancholic", "drama", "piano"], 1, "cinematic"],
  [22, "Piano Reflections", "Ahjay Stelino", "Piano", ["piano", "reflective", "tender", "memory", "emotional"], 1, "cinematic"],
  [601, "Skyline", "Eugenio Mininni", "Human Drama", ["cinematic", "romantic", "reflective", "drama", "strings"], 2, "cinematic"],
  [599, "Possible Dreams", "Eugenio Mininni", "Human Drama", ["cinematic", "hopeful", "reflective", "drama"], 2, "cinematic"],
  [592, "Miss You", "Eugenio Mininni", "Human Drama", ["cinematic", "hopeful", "memory", "tender", "emotional"], 1, "cinematic"],
  [714, "Classical 7", "Jonny S.", "Human Drama", ["strings", "melancholic", "soft", "drama", "emotional"], 1, "cinematic"],
  [683, "Classical vibes 3", "Grigoriy Nuzhny", "Human Drama", ["strings", "hopeful", "melodic", "drama", "family"], 2, "cinematic"],
  [322, "Life's a Movie", "Arulo", "Epic Drama", ["cinematic", "hopeful", "uplifting", "payoff", "drama"], 2, "cinematic"],
];

const DIR = "audio/mixkit/music4";
fs.mkdirSync(DIR, { recursive: true });
const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const LIB = "factory/music/library.json", lib = JSON.parse(fs.readFileSync(LIB, "utf8"));
const added = [], failed = [];
for (const [id, title, artist, genre, mood, energy, family] of SET) {
  const file = path.posix.join(DIR, `${id}-${slug(title)}.mp3`);
  if (!fs.existsSync(file)) {
    const r = spawnSync("curl", ["-sSfL", "-A", "Mozilla/5.0", "-o", file, `https://assets.mixkit.co/music/${id}/${id}.mp3`], { encoding: "utf8" });
    if (r.status !== 0 || !fs.existsSync(file) || fs.statSync(file).size < 50_000) { failed.push(`${id} ${title}: ${r.stderr.trim() || "empty"}`); fs.rmSync(file, { force: true }); continue; }
  }
  const have = lib.tracks.find((t) => t.mixkitId === id || t.file === file);
  if (!have) {
    let tid = slug(title);
    if (lib.tracks.some((t) => t.id === tid)) tid = `${tid}-${id}`;
    lib.tracks.push({ id: tid, file, title, artist, genre, mixkitId: id, mood, energy, family, license: "Mixkit Stock Music Free License" });
    added.push(title);
  } else have.family ??= family;
}
fs.writeFileSync(LIB, JSON.stringify(lib, null, 2) + "\n");
const credits = "audio/CREDITS.txt", mark = "Music pack 4, drama score (audio/mixkit/music4/";
if (fs.existsSync(credits) && !fs.readFileSync(credits, "utf8").includes(mark))
  fs.appendFileSync(credits, `\n${mark}, downloaded ${new Date().toISOString().slice(0, 10)}, Mixkit Stock Music Free License, no attribution required):\n` +
    SET.map(([id, title, artist]) => `  ${String(id).padEnd(5)} "${title}" by ${artist}  https://mixkit.co/free-stock-music/ (music id ${id})`).join("\n") + "\n");
console.log(`added ${added.length} tracks${failed.length ? `; FAILED:\n${failed.join("\n")}` : ""}`);
const m = spawnSync("node", ["scripts/music_analyze.mjs"], { encoding: "utf8" });
console.log(m.stdout.trim().split("\n").slice(-40).join("\n"));
