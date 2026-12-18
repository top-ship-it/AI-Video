// The 3D layer of clip reels (scripts/three_layer.mjs + scripts/three3d/stage.js, 16 Dec 2026; the 3D scenes of
// scripts/three3d/scenes.js and the tracking of scripts/three_pin.py, 18 Dec 2026): the edit.json checks, a real
// three.js render of every kind in a headless Chrome (skipped when three.js or a browser is missing) and a grill
// pinned onto a moving test picture (skipped without ffmpeg or the effects Python).
// Run: node factory/tests/three-layer.test.mjs
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { THREE_KINDS, renderThree, threeDir, threeSpan, threeTexts, validateThree, isFullFrame, isPinned, pinThree } from "../../scripts/three_layer.mjs";

let pass = 0, fail = 0, skip = 0;
const ok = (c, m) => { if (c) { pass++; console.log(`ok    ${m}`); } else { fail++; console.log(`FAIL  ${m}`); } };
const skipped = (m, why) => { skip++; console.log(`skip  ${m} (${why})`); };
const has = (list, re) => list.some((x) => re.test(x));

// ---- checks
const good = validateThree([
  { "3d": [{ kind: "word", text: "સુરક્ષિત", sub: "INVISIBLE GRILL", at: 0.2, until: 2.4, material: "gold", behind: true }] },
  { "3d": [{ kind: "counter", to: 430, unit: "KG", at: 0.1, until: 2.6 }, { kind: "badge", text: "7", sub: "YEARS", at: 2.8, until: 4.5 }] },
  {},
]);
ok(good.errors.length === 0, `a good 3D plan passes (${good.errors.join("; ")})`);
ok(good.count === 3, "counts the 3D items");
ok(good.texts.includes("સુરક્ષિત") && good.texts.includes("430") && good.texts.includes("KG"), "collects the words a 3D item shows (banned / fresh-word checks)");

const bad = (it) => validateThree([{ "3d": [it] }]).errors;
ok(has(bad({ kind: "sparkle", text: "x" }), /kind must be/), "refuses an unknown kind");
ok(has(bad({ kind: "word", at: 0, until: 2 }), /needs "text"/), "a word needs text");
ok(has(bad({ kind: "word", text: "one two three four", until: 2 }), /at most 3 words/), "a word is at most 3 words");
ok(has(bad({ kind: "counter", until: 2 }), /needs "to"/), "a counter needs a number");
ok(has(bad({ kind: "badge", text: "WARRANTY", until: 2 }), /short mark/), "a badge holds a short mark");
ok(has(bad({ kind: "word", text: "SAFE", at: 0, until: 0.4 }), /0\.8–8 s/), "too short is refused");
ok(has(bad({ kind: "word", text: "SAFE", at: 0, until: 9.5 }), /0\.8–8 s/), "too long is refused");
ok(has(bad({ kind: "word", text: "SAFE", until: 2, material: "neon" }), /material must be/), "refuses an unknown material");
ok(has(bad({ kind: "word", text: "SAFE", until: 2, enter: "explode" }), /enter must be/), "refuses an unknown entrance");
ok(has(bad({ kind: "word", text: "SAFE", until: 2, cy: 1.4 }), /share of the frame/), "cx / cy are shares of the frame");
ok(has(bad({ kind: "word", text: "SAFE", until: 2, behind: "yes" }), /"behind" is true/), "behind is true or false");
ok(has(bad({ kind: "cables", until: 3, count: 30 }), /3–12 cables/), "cables: 3–12");
ok(!bad({ kind: "word", text: "SAFE", until: 2, material: "#C5A572" }).length, "a #rrggbb material is fine");
ok(has(validateThree([{ "3d": [{ kind: "rope", until: 2, behind: true }] }]).warnings, /rarely reads/), "warns: rope behind the person");
ok(has(validateThree([{ "3d": [{ kind: "word", text: "A", until: 2 }, { kind: "word", text: "B", at: 1, until: 3 }] }]).warnings, /together/), "warns: two 3D items at once");
ok(has(validateThree([{ "3d": [{ kind: "word", text: "A", until: 2, cy: 0.9 }] }]).warnings, /feed crop/), "warns: outside the feed crop");
ok(has(validateThree(Array.from({ length: 7 }, () => ({ "3d": [{ kind: "word", text: "A", until: 2 }] }))).errors, /at most 6/), "at most 6 a reel");
ok(has(validateThree([{ "3d": { kind: "word" } }]).errors, /must be a list/), '"3d" must be a list');

const sp = threeSpan({ at: 1, until: 9 }, 4);
ok(sp.a === 1 && sp.b === 4 && sp.dur === 3, "an item ends with its shot");
ok(threeSpan({ at: 0.5 }).dur === 2.5, "default length 2.5 s");
ok(threeTexts({ kind: "cables", label: "2 INCH" }).join() === "2 INCH", "cable label is on-screen text");
ok(Object.keys(THREE_KINDS).join() === "word,counter,badge,cables,rope,kit,balcony,demo,install,arrow", "ten kinds: five 3D words / objects, five 3D scenes");

// ---- the 3D scenes (18 Dec 2026)
const QUAD = [[0.12, 0.3], [0.88, 0.28], [0.9, 0.7], [0.1, 0.72]];
const scenes = validateThree([
  { "3d": [{ kind: "kit", show: "print", until: 4 }] },
  { "3d": [{ kind: "balcony", home: "bungalow", time: "golden", until: 6 }] },
  { "3d": [{ kind: "demo", test: "ball", until: 4 }] },
  { "3d": [{ kind: "install", quad: QUAD, at: 0.5, until: 5.5, track: "white" }] },
  { "3d": [{ kind: "arrow", cx: 0.5, cy: 0.5, pin: true, until: 2 }] },
]);
ok(scenes.errors.length === 0 && scenes.warnings.length === 0, `a good 3D scene plan passes (${[...scenes.errors, ...scenes.warnings].join("; ")})`);
ok(has(bad({ kind: "kit", show: "explode", until: 3 }), /show must be/), "kit: show is assemble, turn or print");
ok(has(bad({ kind: "balcony", home: "hut", until: 4 }), /home must be/), "balcony: highrise or bungalow");
ok(has(bad({ kind: "balcony", until: 2 }), /at least 3 s/), "balcony: the fly-in needs 3 s");
ok(has(bad({ kind: "demo", until: 4 }), /test must be/), "demo: needs a test");
ok(has(bad({ kind: "demo", test: "ball", until: 2 }), /at least 2\.5 s/), "demo: needs 2.5 s");
ok(has(bad({ kind: "install", until: 3 }), /needs "quad"/), "install: needs the opening's corners");
ok(validateThree([{ "3d": [{ kind: "install", quad: QUAD, until: 2.5 }] }]).warnings.some((w) => /4–8 s/.test(w)), "install: a squeezed assembly is warned about");
ok(has(bad({ kind: "install", quad: QUAD, until: 6, real: "yes" }), /"real" is true/), "install: real is true or false");
ok(has(bad({ kind: "install", quad: [[0, 0], [1, 0], [1, 1]], until: 3 }), /needs "quad"/), "install: four corners");
ok(has(bad({ kind: "kit", until: 3, track: "gold" }), /track must be/), "track: dark or white");
ok(has(bad({ kind: "balcony", until: 4, behind: true }), /cannot sit behind/), "a full-frame scene cannot sit behind the person");
ok(isFullFrame({ kind: "kit" }) && !isFullFrame({ kind: "kit", backdrop: "none" }) && isFullFrame({ kind: "demo" }) && !isFullFrame({ kind: "arrow" }), "full-frame kinds (a kit without its backdrop is not)");
ok(isPinned({ kind: "install" }) && isPinned({ kind: "arrow", pin: true }) && !isPinned({ kind: "arrow" }), "pinned kinds");
ok(!has(validateThree([{ "3d": [{ kind: "balcony", until: 4 }] }]).warnings, /feed crop/), "a full-frame scene is not warned about the feed crop");

// ---- a real render (small, fast): every kind, then the same again from the cache
if (!threeDir()) skipped("three.js render", "three.js is not installed (npm install)");
else {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), "three-layer-test-"));
  const items = [
    { id: "w", kind: "word", text: "સુરક્ષિત", dur: 0.6 },
    { id: "c", kind: "counter", to: 430, unit: "KG", dur: 0.6 },
    { id: "b", kind: "badge", text: "7", sub: "YEARS", dur: 0.6 },
    { id: "g", kind: "cables", label: "2 INCH", dur: 0.6 },
    { id: "r", kind: "rope", dur: 0.6 },
    { id: "k", kind: "kit", show: "assemble", dur: 0.6 },
    { id: "h", kind: "balcony", home: "highrise", dur: 0.6 },
    { id: "d", kind: "demo", test: "phone", dur: 0.6 },
    { id: "i", kind: "install", dur: 0.6 },
    { id: "a", kind: "arrow", dur: 0.6 },
  ];
  try {
    const t0 = Date.now();
    const res = await renderThree(items, { W: 270, fps: 10, outDir: T });
    ok(res.length === 10 && res.every((r) => r && r.frames === 6), `renders every kind (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    for (const r of res.filter((x) => ["k", "h", "d"].includes(x.id))) ok(r.box?.[2] === 1 && r.box?.[3] === 1, `${r.id}: a 3D scene fills the frame`);
    for (const r of res) ok(r.box && r.box[2] > 0.05 && r.box[3] > 0.01, `${r.id}: something was drawn (box ${r.box?.map((v) => v.toFixed(2)).join(", ")})`);
    const png = fs.readFileSync(path.join(res[0].dir, "f_0006.png"));
    ok(png.readUInt32BE(16) === 270 && png.readUInt32BE(20) === 480, "frames are the reel's size at the render scale (270x480)");
    ok(png[25] === 6, "frames keep their see-through alpha (RGBA PNG)");
    const again = await renderThree(items, { W: 270, fps: 10, outDir: T });
    ok(again.every((r) => r.kept), "an unchanged item is kept, not drawn again");
    const changed = await renderThree([{ ...items[0], text: "SAFE" }], { W: 270, fps: 10, outDir: T });
    ok(!changed[0].kept, "a changed item is drawn again");
    // pinning: a grill drawn into INSTALL_RECT, mapped onto a quad and tracked on a picture that pans 60 px right
    const clip = path.join(T, "pan.mp4");
    const ff = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=400x480:r=10:d=1", "-vf", "crop=270:480:x='60-60*t':y=0", "-c:v", "libx264", "-pix_fmt", "yuv420p", clip], { encoding: "utf8" });
    if (ff.status !== 0) skipped("pinning", "ffmpeg could not make the test picture");
    else {
      const it = { id: "i", kind: "install", quad: QUAD };
      try {
        const pin = await pinThree(res.find((r) => r.id === "i"), it, { clip, at: 0, W: 270, fps: 10, log: () => {} });
        ok(pin.pinned && fs.existsSync(path.join(pin.dir, "f_0006.png")), "install: frames pinned onto the footage");
        ok(pin.box && Math.abs(pin.box[0] - 0.1) < 0.12 && pin.box[1] > 0.2 && pin.box[1] < 0.35, `install: the grill sits on the opening (box ${pin.box?.map((v) => v.toFixed(2)).join(", ")})`);
        ok(!pin.weak, "install: every frame tracked on a textured picture");
        ok(pin.real === true, "install: built in true 3D through the camera solved from the footage");
        const flat = await pinThree(res.find((r) => r.id === "i"), { ...it, real: false }, { clip, at: 0, W: 270, fps: 10 });
        ok(flat.pinned && !flat.real, '"real": false pins the drawn grill instead');
        const again2 = await pinThree(res.find((r) => r.id === "i"), it, { clip, at: 0, W: 270, fps: 10 });
        ok(again2.pinned && again2.box?.join() === pin.box?.join(), "pinned frames are kept while nothing changes");
      } catch (e) {
        if (/No module named|cannot open|python/i.test(e.message)) skipped("pinning", e.message.slice(0, 120));
        else ok(false, `pinning failed: ${e.message}`);
      }
    }
  } catch (e) {
    if (/no browser|three\.js is not installed/.test(e.message)) skipped("three.js render", e.message);
    else ok(false, `render failed: ${e.message}`);
  } finally { fs.rmSync(T, { recursive: true, force: true }); }
}

console.log(`\n${pass} passed, ${fail} failed${skip ? `, ${skip} skipped` : ""}`);
process.exit(fail ? 1 : 0);
