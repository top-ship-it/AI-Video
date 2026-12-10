// Usage (from D:\AI Video): node scripts/import_mixkit_music3.mjs
// Music pack 3 (owner, 10 Dec 2026: "there is only warm and smooth musics, add new tracks also"). 35 tracks in moods
// the library did not have: desi / world percussion, street trap, rock, EDM and house, tension, funk and disco, cheerful
// acoustic. Ids read from mixkit.co genre pages on 10 Dec 2026 (Mixkit Stock Music Free License: free for videos incl.
// Instagram / YouTube, no attribution required). Downloads into audio/mixkit/music3/, adds the tracks to
// factory/music/library.json with moods and a mood "family" (the factory rotates families so reels stop sounding alike),
// then measures tempo / beat grid / energy (scripts/music_analyze.mjs). Safe to re-run.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

// [mixkit id, title, artist, genre, moods, energy 1-3, family]
const SET = [
  // desi / world: percussion and an Indian-flavoured house track
  [205, "India", "Arulo", "EDM House", ["desi", "energetic", "festive", "bold"], 3, "desi"],
  [1104, "Lazy Camel", "Michael Ramir C.", "World", ["desi", "lively", "positive", "groove"], 2, "desi"],
  [1084, "Let's Play Africa", "Michael Ramir C.", "World", ["percussion", "happy", "lively", "family"], 2, "desi"],
  [736, "Percussions 04", "Lily J", "World", ["percussion", "drums", "insistent", "bts"], 2, "desi"],
  [858, "Too Hot", "Michael Ramir C.", "World Funk", ["hot", "groove", "festive", "summer"], 2, "desi"],
  // street / trap beats
  [318, "Thunder", "Arulo", "Trap", ["street", "dark", "bold", "bts"], 3, "street"],
  [370, "Sparta", "Arulo", "Trap", ["street", "serious", "strength", "proof"], 3, "street"],
  [293, "Lord Knows", "Arulo", "Trap", ["street", "determined", "bts", "cool"], 2, "street"],
  [357, "Head Bang", "Arulo", "Hip Hop", ["street", "beat", "bold", "action"], 3, "street"],
  [400, "C.B.P.D", "Arulo", "Hip Hop", ["street", "beat", "cool", "bts"], 2, "street"],
  // rock
  [1091, "Carry On", "Michael Ramir C.", "Classic Rock", ["rock", "confident", "action", "bts"], 3, "rock"],
  [47, "Punked Up Fun", "Ahjay Stelino", "Punk Rock", ["rock", "fast", "fun", "energetic"], 3, "rock"],
  [1116, "Pick it Up", "Michael Ramir C.", "Rock", ["rock", "propulsive", "work", "action"], 3, "rock"],
  [1004, "Lets Paint the Town Red!", "Michael Ramir C.", "Rock", ["rock", "propulsive", "party", "bold"], 3, "rock"],
  [49, "Rock the Game", "Ahjay Stelino", "Classic Rock", ["rock", "sport", "strength", "energetic"], 3, "rock"],
  // EDM / house
  [124, "Techno Fest Vibes", "Alejandro Magaña (A. M.)", "EDM", ["edm", "powerful", "festival", "reveal"], 3, "dance"],
  [113, "House Fest", "Alejandro Magaña (A. M.)", "EDM House", ["edm", "powerful", "party", "bts"], 3, "dance"],
  [836, "Let's Move", "Michael Ramir C.", "EDM", ["edm", "driving", "action", "tips"], 3, "dance"],
  [1062, "Friday Routine", "Michael Ramir C.", "EDM", ["edm", "driving", "lifestyle", "positive"], 2, "dance"],
  [199, "Loner", "Arulo", "EDM", ["edm", "powerful", "dark", "tech"], 3, "dance"],
  // tension / danger
  [871, "Fright Night", "Michael Ramir C.", "Film Score", ["tension", "danger", "mysterious", "worry"], 2, "tension"],
  [846, "I Won't Surrender", "Michael Ramir C.", "Film Score", ["tension", "dramatic", "determined", "proof"], 3, "tension"],
  [679, "Epical Drums 04", "Grigoriy Nuzhny", "Orchestral Hybrid", ["tension", "drums", "restless", "danger"], 3, "tension"],
  [270, "Shark Thank", "Arulo", "Orchestral Hybrid", ["tension", "suspense", "danger", "worry"], 2, "tension"],
  // funk / disco
  [1140, "Funkee Monkeee", "Michael Ramir C.", "Disco", ["funk", "disco", "confident", "fun"], 3, "funk"],
  [872, "Gimme that Groove!", "Michael Ramir C.", "Funk", ["funk", "groove", "insistent", "bts"], 2, "funk"],
  [1029, "Funky Martian", "Michael Ramir C.", "Jazz Funk", ["funk", "lively", "motivating", "fun"], 2, "funk"],
  [1042, "Simon Says", "Michael Ramir C.", "Funk", ["funk", "lively", "positive", "playful"], 2, "funk"],
  [1188, "On Parole", "Michael Ramir C.", "Funk Rock", ["funk", "rock", "cool", "bts"], 3, "funk"],
  // cheerful acoustic (ukulele / folk), not soft piano
  [840, "That's the Way of Life", "Michael Ramir C.", "Folk Pop", ["acoustic", "happy", "driving", "family"], 2, "acoustic"],
  [529, "Walking in the Park", "Diego Nava", "Folk Pop", ["acoustic", "ukulele", "happy", "lifestyle"], 2, "acoustic"],
  [87, "Holiday Fun", "Ahjay Stelino", "Contemporary Folk", ["acoustic", "holiday", "cheerful", "family"], 2, "acoustic"],
  [5, "Feeling Happy", "Ahjay Stelino", "Children Pop", ["acoustic", "ukulele", "happy", "kids"], 2, "acoustic"],
  [1069, "My Pride and Joy", "Michael Ramir C.", "Children", ["acoustic", "ukulele", "kids", "warm"], 2, "acoustic"],
  [1052, "Baby Yohan", "Michael Ramir C.", "Folk Pop", ["acoustic", "playful", "kids", "light"], 2, "acoustic"],
];

const DIR = "audio/mixkit/music3";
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
const credits = "audio/CREDITS.txt", mark = "Music pack 3 (audio/mixkit/music3/";
if (fs.existsSync(credits) && !fs.readFileSync(credits, "utf8").includes(mark))
  fs.appendFileSync(credits, `\n${mark}, downloaded ${new Date().toISOString().slice(0, 10)}, Mixkit Stock Music Free License, no attribution required):\n` +
    SET.map(([id, title, artist]) => `  ${String(id).padEnd(5)} "${title}" by ${artist}  https://mixkit.co/free-stock-music/ (music id ${id})`).join("\n") + "\n");
console.log(`added ${added.length} tracks${failed.length ? `; FAILED:\n${failed.join("\n")}` : ""}`);
const m = spawnSync("node", ["scripts/music_analyze.mjs"], { encoding: "utf8" });
console.log(m.stdout.trim().split("\n").slice(-40).join("\n"));
