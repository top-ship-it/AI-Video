// House films (factory/house/films.json + scripts/house_film.mjs, 18 Dec 2026): the Blender close-up grill assembly
// the owner chose ("Yes, use it") in place of a grill drawn over balcony footage. Checks the registry, the shot script
// and its sound cues, and copying a made film into a reel (skipped when this machine has not made it yet).
// Run (from D:\AI Video): node factory/tests/house-film.test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { films, film, filmFile, add } from "../../scripts/house_film.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
let pass = 0, fail = 0, skip = 0;
const ok = (c, m) => { if (c) { pass++; console.log(`ok    ${m}`); } else { fail++; console.log(`FAIL  ${m}`); } };
const skipped = (m, why) => { skip++; console.log(`skip  ${m} (${why})`); };

const all = films();
ok(all.length >= 1 && all.some((f) => f.id === "grill-assembly"), "the grill-assembly film is registered");
for (const f of all) {
  ok(fs.existsSync(path.join(ROOT, f.script)), `${f.id}: its Blender script is in the repo (${f.script})`);
  ok(f.beats?.length && f.beats.every((b, i) => b.at < b.to && b.to <= f.dur + 0.01 && (!i || b.at >= f.beats[i - 1].to - 0.01) && b.what),
    `${f.id}: beats run in order inside the film (${f.dur} s)`);
}
ok(all.some((f) => f.id === "grill-assembly-dusk" && f.look === "dusk" && f.env?.RF_LOOK === "dusk" && f.out === "assembly-dusk"), "the dusk cut for drama reels is registered (RF_LOOK=dusk, its own output)");
ok(all.filter((f) => f.look === "golden").every((f) => !f.env), "the golden cut renders with the shot's defaults");
let threw = false; try { film("nope"); } catch (e) { threw = /no house film/.test(e.message); }
ok(threw, "an unknown film is refused by name");

const src = fs.readFileSync(path.join(ROOT, "factory/blender/shot_assembly.py"), "utf8");
ok(/cues\.json/.test(src) && /"pluck"/.test(src) && /"lands"/.test(src), "the shot writes its sound cues (cuts, screws, landings, pluck, clips, reveal)");
ok(src.includes("build_kit") && src.includes("sunset=True"), "the shot uses the real kit (2.5 mm cables, 50.8 mm pitch, print) in the golden-hour set");
ok(/RF_LOOK/.test(src) && /def dusk\(/.test(src) && /'assembly-dusk'/.test(src), "the shot has the dusk look, written to its own folder");
const kit = fs.readFileSync(path.join(ROOT, "factory/blender/grill_kit.py"), "utf8");
ok(kit.includes('LEGEND = "TopGrills 2.5 MM SS Wire 316"'), "the cable print is the real one");

const made = filmFile("grill-assembly");
if (!fs.existsSync(made)) skipped("copy into a reel", "the film is not made on this machine (node scripts/house_film.mjs make grill-assembly)");
else {
  const p = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height", "-of", "json", made], { encoding: "utf8" });
  const st = JSON.parse(p.stdout || "{}").streams ?? [];
  ok(st.some((s) => s.codec_type === "video" && s.width === 1080 && s.height === 1920), "the film is 1080x1920");
  ok(st.some((s) => s.codec_type === "audio"), "the film carries its own foley");
  const T = fs.mkdtempSync(path.join(os.tmpdir(), "house-film-test-"));
  try {
    const r = add(T, "grill-assembly");
    ok(r.clip === "clips/house-grill-assembly.mp4" && fs.existsSync(path.join(T, r.clip)), "add copies it into the reel's clips/ folder");
    ok(fs.statSync(path.join(T, r.clip)).size === fs.statSync(made).size, "the copy is whole");
  } finally { fs.rmSync(T, { recursive: true, force: true }); }
}

console.log(`\n${pass} passed, ${fail} failed${skip ? `, ${skip} skipped` : ""}`);
process.exit(fail ? 1 : 0);
