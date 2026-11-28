// Usage (from D:\AI Video): node scripts/import_mixkit_music.mjs
// Downloads a curated set of background music from Mixkit (Mixkit Stock Music Free License: free for videos incl.
// Instagram / YouTube, no attribution required) into audio/mixkit/music2/, adds them to factory/music/library.json
// with moods, then measures tempo / beat grid / energy (scripts/music_analyze.mjs). Safe to re-run.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

// [mixkit id, title, artist, genre, moods, energy 1-3]
const SET = [
  [136, "Infected Mushroom Vibes", "Alejandro Magaña (A. M.)", "EDM", ["energetic", "bold", "tech", "reveal"], 3],
  [1103, "K.O. Games", "Michael Ramir C.", "Breakbeat", ["energetic", "fast", "bts", "action"], 3],
  [738, "Hip Hop 02", "Lily J", "Hip Hop", ["beat", "street", "bts", "cool"], 2],
  [970, "Night Sky Hip Hop", "Michael Ramir C.", "Hip Hop", ["chill", "evening", "beat", "lifestyle"], 2],
  [474, "What About Action?", "Diego Nava", "Dance-Pop", ["upbeat", "action", "tips", "positive"], 3],
  [173, "Better Times are Coming", "Alejandro Magaña (A. M.)", "Synthpop", ["inspiring", "positive", "story"], 2],
  [158, "Happy Times", "Alejandro Magaña (A. M.)", "Pop", ["happy", "family", "bright"], 2],
  [801, "Happy Home", "Michael Ramir C.", "Pop", ["home", "family", "warm", "happy"], 2],
  [34, "Raising Me Higher", "Ahjay Stelino", "Corporate", ["motivational", "inspiring", "explainer"], 2],
  [834, "It's Love", "Michael Ramir C.", "Corporate", ["warm", "home", "trust"], 1],
  [32, "Driving Ambition", "Ahjay Stelino", "Film Score", ["inspiring", "cinematic", "build-up"], 2],
  [79, "The Journey", "Ahjay Stelino", "Film Score", ["cinematic", "story", "journey"], 2],
  [76, "Epic Games", "Ahjay Stelino", "Film Score", ["epic", "dramatic", "proof"], 3],
  [680, "Epical Drums 05", "Grigoriy Nuzhny", "Orchestral Hybrid", ["epic", "drums", "proof", "strength"], 3],
  [677, "Epical Drums 02", "Grigoriy Nuzhny", "Percussion Trailer", ["drums", "myth-busting", "trailer"], 3],
  [706, "Games Music", "Grigoriy Nuzhny", "Trailer", ["energetic", "trailer", "countdown"], 3],
  [489, "Golden Beach", "Diego Nava", "R&B", ["chill", "calm", "lifestyle", "evening"], 1],
  [493, "Beautiful Dream", "Diego Nava", "Jazz", ["calm", "evening", "soft", "home"], 1],
  [953, "Feel Alive", "Michael Ramir C.", "Soul", ["positive", "upbeat", "happy"], 2],
  [1077, "Sounds Good", "Michael Ramir C.", "Funk", ["groovy", "upbeat", "fun"], 2],
  [989, "Dirty Thinkin'", "Michael Ramir C.", "Funk", ["groovy", "cool", "bts"], 2],
  [137, "Goa Trance Mantra", "Alejandro Magaña (A. M.)", "Trance", ["energetic", "tech", "fast"], 3],
  [466, "Games Worldbeat", "Bernardo R.", "World", ["percussion", "upbeat", "energetic"], 2],
  [594, "River Flow", "Eugenio Mininni", "Electronica", ["calm", "tech", "explainer"], 1],
  [606, "Drawing the Sky", "Eugenio Mininni", "Orchestral Pop", ["emotional", "family", "cinematic"], 2],
  [51, "Sports Highlights", "Ahjay Stelino", "Rock", ["energetic", "action", "bts"], 3],
  [1000, "I Can Hear Your Heartbeat", "Michael Ramir C.", "Pop", ["warm", "emotional", "story"], 2],
];

const DIR = "audio/mixkit/music2";
fs.mkdirSync(DIR, { recursive: true });
const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const LIB = "factory/music/library.json", lib = JSON.parse(fs.readFileSync(LIB, "utf8"));
const added = [], failed = [];
for (const [id, title, artist, genre, mood, energy] of SET) {
  const file = path.posix.join(DIR, `${id}-${slug(title)}.mp3`);
  if (!fs.existsSync(file)) {
    const r = spawnSync("curl", ["-sSfL", "-A", "Mozilla/5.0", "-o", file, `https://assets.mixkit.co/music/${id}/${id}.mp3`], { encoding: "utf8" });
    if (r.status !== 0 || !fs.existsSync(file) || fs.statSync(file).size < 50_000) { failed.push(`${id} ${title}: ${r.stderr.trim() || "empty"}`); fs.rmSync(file, { force: true }); continue; }
  }
  if (!lib.tracks.some((t) => t.mixkitId === id || t.file === file)) {
    lib.tracks.push({ id: slug(title), file, title, artist, genre, mixkitId: id, mood, energy, license: "Mixkit Stock Music Free License" });
    added.push(title);
  }
}
fs.writeFileSync(LIB, JSON.stringify(lib, null, 2) + "\n");
const credits = "audio/CREDITS.txt", mark = "Music pack 2 (audio/mixkit/music2/";
if (!fs.readFileSync(credits, "utf8").includes(mark))
  fs.appendFileSync(credits, `\n${mark}, downloaded ${new Date().toISOString().slice(0, 10)}, Mixkit Stock Music Free License, no attribution required):\n` +
    SET.map(([id, title, artist]) => `  ${String(id).padEnd(5)} "${title}" by ${artist}  https://mixkit.co/free-stock-music/ (music id ${id})`).join("\n") + "\n");
console.log(`added ${added.length} tracks${failed.length ? `; FAILED:\n${failed.join("\n")}` : ""}`);
const m = spawnSync("node", ["scripts/music_analyze.mjs"], { encoding: "utf8" });
console.log(m.stdout.trim().split("\n").slice(-30).join("\n"));
