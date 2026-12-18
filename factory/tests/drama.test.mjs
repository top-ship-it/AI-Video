// Drama reels (factory/DRAMA.md): does the checker hold the formula and the website's facts, and does the page build?
// Run:  node factory/tests/drama.test.mjs
// Offline: no ElevenLabs, no drawing, no render. It uses its own facts (not factory/brand/facts.json) and a
// temporary folder, and deletes it at the end.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { filmSegment, validateDrama, dramaPlan, dramaLines, heardLines, buildDrama, actingReport, DRAMA_BLOCKS, flatBand, dramaMotion, clipProblem, clipBrief, lookStats, gradeFor, gradeMedia, dramaLook, DRAMA_LOOK, loudnessRange, pickMusic, printOk, CABLE_PRINT, cableAxis } from "../../scripts/drama.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLE = JSON.parse(fs.readFileSync(path.join(ROOT, "factory", "drama", "example.drama.json"), "utf8"));
const FACTS = {
  company: { name: "Top Grills", phone: "+91 74879 70605", website: "topgrills.in", instagram: "@topgrillsindia" },
  product: { warrantyTerms: { cableYears: 7 } },
  bannedWords: ["guaranteed for life"],
};
const results = [];
const ok = (name, cond, detail = "") => { results.push(!!cond); console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && detail ? `\n      ${detail}` : ""}`); };
const check = (d) => validateDrama(d, { facts: FACTS });
const withLine = (text, beat = 2) => { const d = structuredClone(EXAMPLE); d.beats[beat].say = [{ who: "papa", line: `[proud] ${text}` }]; return d; };
const refuses = (name, d, re) => { const v = check(d); ok(name, v.errors.some((e) => re.test(e)), JSON.stringify(v.errors)); };

// 1. the worked example passes
const v = check(EXAMPLE);
ok("example.drama.json passes the check", v.errors.length === 0, JSON.stringify(v.errors));
ok("example is 45–60 s estimated", v.seconds >= 45 && v.seconds <= 60.5, `${v.seconds} s`);
ok("example moves through at least 3 feelings", v.feelings.length >= 3, v.feelings.join(", "));
ok("example uses every new block", DRAMA_BLOCKS.every((b) => EXAMPLE.beats.some((x) => x.block?.type === b)), "");

// 2. the formula
{ const d = structuredClone(EXAMPLE); delete d.concept.callback; refuses("refuses a drama without a callback", d, /callback/); }
{ const d = structuredClone(EXAMPLE); d.beats = d.beats.filter((b) => b.block?.type !== "cable-print"); refuses("refuses a drama without the cable proof", d, /cable proof/); }
{ const d = structuredClone(EXAMPLE); for (const b of d.beats) for (const s of [].concat(b.say ?? [])) s.line = s.line.replace(/\[[^\]]+\]\s*/g, ""); refuses("refuses lines with no emotion tag", d, /emotion tag/); }
{ const d = structuredClone(EXAMPLE); for (const b of [...d.beats, d.end]) for (const s of [].concat(b.say ?? [])) s.line = s.line.replace(/\.\.\.|…/g, "."), s.pause = 0; refuses("refuses a drama with no pause before the reveal", d, /no pause/); }
{ const d = structuredClone(EXAMPLE); d.beats[0].say = [{ who: "grandpa", line: "[worried] બેટા!" }]; refuses("refuses a speaker with no voice id", d, /grandpa/); }
{ const d = structuredClone(EXAMPLE); d.beats[3].block = { type: "warranty", years: [10, 5, 2] }; refuses("refuses warranty years written in drama.json", d, /facts\.json, never/); }
{ const d = structuredClone(EXAMPLE); d.beats[3].block = { type: "sparkles" }; refuses("refuses an unknown block", d, /sparkles/); }

// 3. what the reference reels said that the website does not
refuses("refuses E35 nylon coating", withLine("E35 નાયલોન કોટિંગ"), /E35/);
refuses("refuses steel test percentages", withLine("ક્રોમિયમ 16.24% નિકલ 10.32%"), /percentage/);
refuses("refuses a lifespan ('25 years later')", withLine("પચીસ વર્ષ પછી પણ એ જ સૂર"), /lifespan|years/i);
refuses("refuses Made in India", withLine("Made in India"), /Made in India/);
refuses("refuses a load number", withLine("430 kgf ની તાકાત"), /load/);
refuses("refuses a 10-year warranty", withLine("10 વર્ષની વૉરંટી"), /10-year warranty/);
refuses("refuses a 3-year track warranty", withLine("ટ્રેક પર 3 વર્ષની વૉરંટી"), /3-year warranty/);
refuses("refuses a banned word", withLine("guaranteed for life"), /banned/);
ok("allows 2–3 % molybdenum", !check(withLine("2–3 % મોલિબ્ડેનમ")).errors.some((e) => /percentage/.test(e)));

// 4. timing: acted voice timings move the beats
{
  const est = dramaPlan(EXAMPLE), lines = dramaLines(EXAMPLE);
  ok("every line is planned once", lines.length === est.lines.length, `${lines.length}`);
  const timing = Object.fromEntries(lines.map((l) => [l.key, { dur: 3 }]));
  const acted = dramaPlan(EXAMPLE, timing);
  ok("a slower acted voice makes the reel longer", acted.total > est.total, `${est.total} → ${acted.total}`);
  ok("beats follow each other with no gap", acted.beats.every((b, i) => !i || Math.abs(b.start - (acted.beats[i - 1].start + acted.beats[i - 1].dur)) < 0.01));
  const v2 = validateDrama(EXAMPLE, { facts: FACTS, timing: Object.fromEntries(lines.map((l) => [l.key, { dur: 8 }])) });
  ok("refuses an acted voice over 60 s", v2.errors.some((e) => /45–60 s/.test(e)), `${v2.seconds} s`);
}

// 5. listening: what was heard against what was written
{
  const lines = [{ key: "a", who: "papa", line: "[proud] કેબલ પર છાપેલું નામ... ટોપ ગ્રિલ્સ.", start: 0, end: 3 }, { key: "b", who: "mummy", line: "[gently] નજારો પણ રહે.", start: 3, end: 5 }];
  const words = [{ text: "કેબલ", start: 0.1, end: 0.5 }, { text: "પર", start: 0.5, end: 0.7 }, { text: "છાપેલું", start: 0.7, end: 1.2 }, { text: "નામ", start: 1.2, end: 1.5 }, { text: "Top", start: 2, end: 2.3 }, { text: "Grills", start: 2.3, end: 2.8 },
    { text: "નર્સ", start: 3.2, end: 3.6 }, { text: "પેલિકુ", start: 3.6, end: 4.4 }];
  const h = heardLines(lines, words);
  ok("the brand heard in Latin letters counts as said", h[0].score >= 0.85, JSON.stringify(h[0]));
  ok("a garbled line scores low", h[1].score !== null && h[1].score < 0.5, JSON.stringify(h[1]));
  // a dropped word with a good overall score (the first real drama, 17 Dec 2026: "આકાશ" went missing, score 0.87)
  const d2 = heardLines([{ key: "c", who: "papa", line: "[relieved] આકાશ એવું જ ખુલ્લું... ને મન શાંત.", start: 0, end: 3 }, { key: "d", who: "papa", line: "[impressed] ને ફિટિંગ પણ લેસરથી માપીને!", start: 3, end: 6 }],
    [["એવું", 0.1], ["જ", 0.4], ["ખુલ્લું", 0.5], ["ને", 1.6], ["મન", 1.8], ["શાંત", 2.1], ["ને", 3.1], ["ફિટિંગ", 3.3], ["પણ", 3.8], ["લેઝરથી", 4.0], ["માપીને", 4.6]].map(([text, start]) => ({ text, start, end: start + 0.3 })));
  ok("a dropped word is caught even when the line scores well", d2[0].score >= 0.5 && d2[0].missing?.includes("આકાશ"), JSON.stringify(d2[0]));
  ok("a spelling variant (લેસર ~ લેઝર) is not a missing word", !d2[1].missing, JSON.stringify(d2[1]));
}

// 6. acting numbers: a flat reading (one steady pitch) gets a note
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drama-act-"));
  try {
    const takes = [1, 2, 3, 4].map((k) => {
      const file = path.join(tmp, `l${k}.wav`);
      spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=150:duration=2", "-ar", "16000", file]);
      return { key: `l${k}`, who: "papa", line: "[warm] એક બે ત્રણ ચાર પાંચ છ", file, dur: 2 };
    });
    const rep = actingReport(takes);
    ok("measures the pitch of a take (150 Hz)", Math.abs(rep.lines[0].pitchHz - 150) <= 8, JSON.stringify(rep.lines[0]));
    ok("a flat reading gets a note to act it", rep.notes.some((n) => /flat/.test(n)), JSON.stringify(rep.notes));
  } catch (e) { ok("actingReport runs", false, e.stack); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// 7. the page builds (HyperFrames HTML) with every block, captions and the end card, without pictures or voice
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drama-test-"));
  try {
    fs.writeFileSync(path.join(tmp, "drama.json"), JSON.stringify(EXAMPLE));
    const { dir, plan } = buildDrama(tmp, { draft: true });
    const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
    ok("index.html is built", html.length > 5000, `${html.length} bytes`);
    ok("registers the GSAP timeline for HyperFrames", /__timelines/.test(html));
    ok("has one clip per beat and the end card", (html.match(/class="clip beat/g) ?? []).length === plan.beats.length + (plan.end ? 1 : 0), `${(html.match(/class="clip beat/g) ?? []).length}`);
    ok("draws the printed cable", html.includes("TopGrills 2.5 MM SS Wire 316"));
    ok("the warranty card shows only the cable's 7 years (no track / installation years: owner, 18 Dec 2026)", /<em>7<\/em>/.test(html) && !/<em>3<\/em>|<em>1<\/em>/.test(html) && /rings one/.test(html));
    ok("two-tier captions", /class="ca[ "]/.test(html) && /class="cb[ "]/.test(html));
  } catch (e) {
    if (/gsap is missing/.test(e.message)) console.log("SKIP  the page build: engines/hyperframes is not installed here (run with FACTORY_ROOT=<the factory folder>)");
    else ok("buildDrama runs", false, e.stack);
  }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// 8. living pictures: a drawer's flat band is found (soft bokeh is not); depth layers, the word behind, dust, rays
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drama-alive-"));
  try {
    const pic = path.join(tmp, "p.png"), soft = path.join(tmp, "s.png");
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=756x1060", "-f", "lavfi", "-i", "color=c=0xC8B49A:s=756x284", "-filter_complex", "[0][1]vstack", "-frames:v", "1", pic]);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x3A7A3A:s=756x1344", "-vf", "noise=alls=4:allf=t,boxblur=20", "-frames:v", "1", soft]);
    const band = flatBand(pic);
    ok("finds a flat band under a drawn picture", band && band[0] === 0 && Math.abs(band[1] - 1060 / 1344) < 0.04, JSON.stringify(band));
    ok("soft bokeh is not a band", flatBand(soft) === null, JSON.stringify(flatBand(soft)));
    const d = structuredClone(EXAMPLE), i = d.beats.findIndex((b) => b.picture && !b.block);
    d.beats[i] = { ...d.beats[i], picture: "pictures/p.png", behind: "નિરાંત", fx: ["rays", "dust"], light: [0.1, 0] };
    const bad = validateDrama({ ...d, beats: d.beats.map((b, k) => (k === i ? { ...b, fx: ["smoke", "steam"] } : b)) });
    ok("refuses an unknown fx and steam without a place", bad.errors.some((e) => /smoke/.test(e)) && bad.errors.some((e) => /steam needs/.test(e)), JSON.stringify(bad.errors));
    fs.mkdirSync(path.join(tmp, "pictures", "layers"), { recursive: true });
    fs.copyFileSync(pic, path.join(tmp, "pictures", "p.png"));
    for (const n of ["p-fg.png", "p-bg.png"]) fs.copyFileSync(pic, path.join(tmp, "pictures", "layers", n));
    fs.writeFileSync(path.join(tmp, "pictures", "layers", "layers.json"), JSON.stringify({ "pictures/p.png": { fg: "pictures/layers/p-fg.png", bg: "pictures/layers/p-bg.png", share: 0.3, box: [0.3, 0.4, 0.8, 1], word: { y: 0.2, x0: 0, x1: 0.5 } } }));
    fs.writeFileSync(path.join(tmp, "drama.json"), JSON.stringify(d));
    const html = fs.readFileSync(path.join(buildDrama(tmp, { draft: true }).dir, "index.html"), "utf8");
    const id = `b${i}`;
    ok("the subject is its own layer, moving faster than the background", html.includes(`id="${id}-fg"`) && new RegExp(`fromTo\\("#${id}-fg"`).test(html), "");
    ok("the word sits behind the person (between background and subject)", new RegExp(`id="${id}-bg"[\\s\\S]*?id="${id}-bh"[\\s\\S]*?id="${id}-fg"`).test(html), "");
    ok("a picture without the grill uses the filled room behind the person", new RegExp(`id="${id}-bg" style="background-image:url\\('[^']*p-bg`).test(html), "");
    d.beats[i].prompt = "a man holding the thin grill cable between his fingers";
    fs.writeFileSync(path.join(tmp, "drama.json"), JSON.stringify(d));
    const html2 = fs.readFileSync(path.join(buildDrama(tmp, { draft: true }).dir, "index.html"), "utf8");
    ok("a picture with the grill keeps its own sharp room (no fill to smear the cables)", !new RegExp(`id="${id}-bg" style="background-image:url\\('[^']*p-bg`).test(html2) && html2.includes(`id="${id}-fg"`), "");
    // the cable shot: the AI close-up of the real cable under the spec, instead of the code-drawn rope
    const ci = d.beats.findIndex((b) => b.block?.type === "cable-print");
    if (ci >= 0) {
      fs.copyFileSync(pic, path.join(tmp, "pictures", "cable.png"));
      d.beats[ci] = { ...d.beats[ci], block: { ...d.beats[ci].block, picture: "pictures/cable.png" } };
      fs.writeFileSync(path.join(tmp, "drama.json"), JSON.stringify(d));
      const html3 = fs.readFileSync(path.join(buildDrama(tmp, { draft: true }).dir, "index.html"), "utf8");
      ok("a cable shot replaces the drawn rope, the spec stays on top", html3.includes(`id="b${ci}-cp"`) && html3.includes(`id="b${ci}-spec"`) && !html3.includes(`id="b${ci}-cpw"`), "");
      // a plain cable (the AI misspelt the print): the code lays the exact print along it, inside the pushed picture
      d.beats[ci].block.printAxis = { angle: 56, cx: 0.5, cy: 0.5, width: 0.12, contrast: 0.26 };
      fs.writeFileSync(path.join(tmp, "drama.json"), JSON.stringify(d));
      const html4 = fs.readFileSync(path.join(buildDrama(tmp, { draft: true }).dir, "index.html"), "utf8");
      ok("the code prints the exact words along a plain cable, turned to its angle, placed in the picture's own box", new RegExp(`id="b${ci}-cp"[^>]*><div class="cpo" style="left:50%;top:50%;[^>]*rotate\\(-56deg\\)[^>]*>TopGrills 2\\.5 MM SS Wire 316`).test(html4), "");
    }
    ok("dust and rays float behind the person too", new RegExp(`class="rays" id="${id}-ry"[\\s\\S]*?class="dust"[\\s\\S]*?id="${id}-fg"`).test(html), "");
  } catch (e) {
    if (/gsap is missing/.test(e.message)) console.log("SKIP  living pictures build: engines/hyperframes is not installed here");
    else ok("living pictures run", false, e.stack);
  }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// 9. motion is measured like the references: a still picture fails, a moving one passes
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drama-motion-"));
  try {
    const still = path.join(tmp, "still.mp4"), moving = path.join(tmp, "moving.mp4");
    const img = path.join(tmp, "one.png");
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=360x640", "-frames:v", "1", img]);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-framerate", "15", "-t", "3", "-i", img, "-pix_fmt", "yuv420p", still]);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=360x640:r=15:d=3", "-vf", "scroll=h=0.01", moving]);
    const a = dramaMotion(still), b = dramaMotion(moving);
    ok("a still picture is too still", a && !a.ok, JSON.stringify(a));
    ok("a moving picture passes", b && b.ok, JSON.stringify(b));
  } catch (e) { ok("dramaMotion runs", false, e.stack); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// 10. Astra's clips: the brief asks for film, faces kept, sharp cables, no text; a clip is checked before it is used
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drama-clips-"));
  try {
    const brief = clipBrief({ picture: "p.png", out: "c.mp4", seconds: 7, prompt: "a man holds the grill cable", lines: ["આ જો..."], grill: true });
    ok("the clip brief asks for movement in the scene, kept faces, sharp cables and no text", /something IN the scene must move/.test(brief) && /never warp/.test(brief) && /cables/.test(brief) && /no text/.test(brief) && /exactly 7 seconds/.test(brief), brief.slice(0, 200));
    const wide = path.join(tmp, "wide.mp4"), short = path.join(tmp, "short.mp4"), good = path.join(tmp, "good.mp4");
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=7", wide]);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=360x640:r=30:d=2", short]);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=360x640:r=30:d=7", "-vf", "scroll=h=0.01", good]);
    ok("no clip, a short clip and a wide clip are refused", /no clip/.test(clipProblem(path.join(tmp, "none.mp4"), 6)) && /too short/.test(clipProblem(short, 6)) && /9:16/.test(clipProblem(wide, 6)), [clipProblem(short, 6), clipProblem(wide, 6)].join(" | "));
    ok("a moving 9:16 clip of the right length is used", clipProblem(good, 6) === null, String(clipProblem(good, 6)));
    const ci = EXAMPLE.beats.findIndex((b) => b.picture || b.prompt);
    const vc = check({ ...EXAMPLE, beats: EXAMPLE.beats.map((b, k) => (k === ci ? { ...b, clip: "clips/b.mp4", behind: "ખુશ" } : b)) });
    ok("a word behind on a clip beat is kept as the title, not refused", !vc.errors.some((e) => /word behind/.test(e)) && vc.warnings.some((w) => /shows as the title/.test(w)), JSON.stringify(vc.errors));
  } catch (e) { ok("clip checks run", false, e.stack); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// 11. like the references: film light (graded, measured), a story not an interview, an even mix
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drama-look-"));
  try {
    // a bright daylight picture with a burnt-white sky, as the first dramas were drawn
    const bright = path.join(tmp, "bright.png");
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0xF4F1EA:s=360x640,drawbox=x=0:y=320:w=360:h=320:c=0x9C8B70:t=fill", "-frames:v", "1", bright]);
    const st = lookStats(bright), g = gradeFor(st);
    ok("a flat bright picture measures bright with burnt white", st.bright > 0.6 && st.light > 0.3, JSON.stringify({ b: st.bright, l: st.light }));
    ok("the grade darkens it and no white stays burnt", g.power > 1 && g.after.bright < st.bright && g.after.light === 0, JSON.stringify(g));
    const out = gradeMedia(tmp, bright), after = lookStats(out);
    ok("the graded file matches the measured grade", out !== bright && Math.abs(after.bright - g.after.bright) < 0.03 && after.light === 0, JSON.stringify({ file: after.bright, plan: g.after.bright }));
    const dark = path.join(tmp, "dark.png");
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x1E1A18:s=360x640,drawbox=x=0:y=0:w=360:h=200:c=0x8A5A3C:t=fill", "-frames:v", "1", dark]);
    const ds = lookStats(dark), dg = gradeFor(ds);
    ok("a very dark night shot is lifted a little, not left black", dg.power < 1 && dg.after.bright > ds.bright && dg.after.bright <= DRAMA_LOOK.minBright + 0.02, JSON.stringify({ before: ds.bright, ...dg }));
    ok("the look report flags a shot the grade cannot bring down", dramaLook(tmp).ok === (g.after.bright <= DRAMA_LOOK.maxBright), JSON.stringify(dramaLook(tmp)));
    // the story rules
    const ask = (q) => ({ who: Object.keys(EXAMPLE.cast)[0], line: `[curious] ${q}?` });
    const iv = check({ ...EXAMPLE, beats: EXAMPLE.beats.map((b, k) => (k >= 2 && k <= 4 ? { ...b, say: [ask("ને જગ્યા કેટલી"), ...[].concat(b.say ?? [])] } : b)) });
    ok("three questions after the hook read like an interview", iv.errors.some((e) => /interview/.test(e)), JSON.stringify(iv.errors));
    const nb = check({ ...EXAMPLE, concept: { ...EXAMPLE.concept, bridge: undefined } });
    ok("the line where the object meets the grill is required", nb.errors.some((e) => /bridge/.test(e)), JSON.stringify(nb.errors));
    const flat = check({ ...EXAMPLE, beats: EXAMPLE.beats.map((b, k) => (k === 0 ? { ...b, prompt: "A father on a balcony in bright daylight" } : b)) });
    ok("a picture asked in flat daylight is refused", flat.errors.some((e) => /daylight/.test(e)), JSON.stringify(flat.errors));
    const pi = EXAMPLE.beats.findIndex((b) => b.block?.type === "polaroid");
    if (pi >= 0) { const pl = check({ ...EXAMPLE, beats: EXAMPLE.beats.map((b, k) => (k === pi ? { ...b, block: { ...b.block, scene: undefined, scenePrompt: undefined } } : b)) }); ok("a polaroid on a plain card is flagged", pl.warnings.some((w) => /scenePrompt/.test(w)), JSON.stringify(pl.warnings)); }
    // the even mix: a tone that jumps 20 dB has a wide range
    const jumpy = path.join(tmp, "jumpy.wav");
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=300:d=20", "-af", "volume='if(lt(mod(t,8),4),1,0.1)':eval=frame", jumpy]);
    const lra = loudnessRange(jumpy);
    ok("the loudness range is measured (a jumpy tone is uneven)", lra != null && lra > 6, String(lra));
  } catch (e) { ok("look and story checks run", false, e.stack); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// 13. the cable shot's print is read back: only the exact print passes
ok("the exact print passes, even repeated or in other case", printOk("TOPGRILLS 2.5 MM SS WIRE 316 TopGrills") && printOk(CABLE_PRINT), "");
ok("a misprint or no print is refused", !printOk("TopGrils 2.5 MM SS Wire 316") && !printOk("TopGrills 2.5 MM SS Wire 304") && !printOk("NONE"), "");
{
  // a synthetic macro: dark dusk, round bokeh lights, one bright cable rising at 60° a little right of centre
  const f = path.join(os.tmpdir(), `cable-axis-${process.pid}.png`);
  const g = `color=c=0x1a1c2c:s=540x960,format=rgb24,geq=r='if(lt(hypot(X-120,Y-700),40)+lt(hypot(X-420,Y-260),36),230,if(lt(abs((X-300)*sin(PI/3)+(Y-480)*cos(PI/3)),30),205,26))':g='if(lt(hypot(X-120,Y-700),40)+lt(hypot(X-420,Y-260),36),190,if(lt(abs((X-300)*sin(PI/3)+(Y-480)*cos(PI/3)),30),205,28))':b='if(lt(hypot(X-120,Y-700),40)+lt(hypot(X-420,Y-260),36),90,if(lt(abs((X-300)*sin(PI/3)+(Y-480)*cos(PI/3)),30),210,44))'`;
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", g, "-frames:v", "1", f]);
  const ax = fs.existsSync(f) ? cableAxis(f) : null;
  ok("the cable is found in a macro, not the bokeh lights", ax && Math.abs(ax.angle - 60) <= 2 && Math.abs(ax.cx - 300 / 540) < 0.03 && Math.abs(ax.cy - 0.5) < 0.03 && Math.abs(ax.width - 60 / 540) < 0.03, JSON.stringify(ax));
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x1a1c2c:s=540x960", "-frames:v", "1", f]);
  ok("no cable, no axis (the code card stays)", cableAxis(f) === null, "");
  fs.rmSync(f, { force: true });
}
ok("the clip brief keeps the letters still", /never re-draw, warp, blur or animate the letters/.test(clipBrief({ picture: "p.png", out: "c.mp4", seconds: 5, print: CABLE_PRINT })), "");

// 12. the drama score: piano and strings (music pack 4) before any lo-fi or pop track
{
  const lib = JSON.parse(fs.readFileSync(path.join(process.env.FACTORY_ROOT ?? ROOT, "factory", "music", "library.json"), "utf8")).tracks;
  const score = lib.filter((t) => t.family === "cinematic").map((t) => path.basename(t.file));
  if (!score.length) console.log("SKIP  the drama score: no cinematic tracks in this library (node scripts/import_mixkit_music4.mjs)");
  else { const m = await pickMusic(os.tmpdir(), {}); ok("a drama with no music set gets a cinematic piano / strings track", m && score.includes(path.basename(m)), String(m)); }
}

// a film beat: the owner-approved Blender assembly (factory/house/films.json), dusk cut only, inside the film
{
  const film = (k, extra) => { const d = structuredClone(EXAMPLE); const b = d.beats[k]; for (const x of ["picture", "prompt", "clip", "chat", "block", "grill", "move"]) delete b[x]; Object.assign(b, extra); return d; };
  const fv = check(film(2, { film: "grill-assembly-dusk", in: 5.6 }));
  ok("a dusk film beat passes", !fv.errors.some((e) => /beat 3/.test(e)), JSON.stringify(fv.errors));
  refuses("the sunlit film is refused in a drama (graded down, the cables went black)", film(2, { film: "grill-assembly", in: 5.6 }), /lit for clip reels/);
  refuses("an unknown film is refused", film(2, { film: "grill-nope" }), /no house film/);
  refuses("a film beat may not start past its end", film(2, { film: "grill-assembly-dusk", in: 12.9 }), /"in" 12\.9/);
  refuses("a film beat may not run past the film's end", film(2, { film: "grill-assembly-dusk", in: 11.5 }), /past the film's end/);
  refuses("a film beat carries no picture of its own", film(2, { film: "grill-assembly-dusk", in: 2.7, picture: "pictures/b03.png" }), /film beat shows the film/);
  const P = dramaPlan(film(2, { film: "grill-assembly-dusk", in: 5.6 })), b = P.beats[2], seg = filmSegment("/tmp/r", P, b);
  ok("a film beat's stretch covers the beat and both transitions", seg.len >= b.dur && seg.rel.startsWith("clips/film-grill-assembly-dusk-5.60-"), JSON.stringify(seg));
}

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
