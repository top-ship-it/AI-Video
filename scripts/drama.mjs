// Drama reels: short acted stories with real feelings in the voices (factory/DRAMA.md).
// Learned from five reels the owner shared on 16 Dec 2026 (prism, music box, gift box ×2, yellow kite): a character
// speaks in the first person (no brand narrator), an everyday object carries the grill's quality (a metaphor), the
// printed cable is the proof, and the last line calls back to the first. Any AI that runs the factory (Claude, Codex,
// Gemini, Antigravity, OpenCode, Copilot) writes drama.json; this file does the rest the same way every time:
//   check   facts, the drama formula, the acting directions, length              node scripts/drama.mjs check  <dir>
//   draw    missing pictures, by the AI that can draw (Antigravity / Codex)      node scripts/drama.mjs draw   <dir>
//   voice   every line acted on its own (ElevenLabs eleven_v3 + emotion tags), joined with the written pauses,
//           listened back: pitch, range and pace per line against the reference reels, and the transcript is
//           checked for claims the brand never makes                             node scripts/drama.mjs voice  <dir>
//   stills  one still per beat → <dir>/stills (look at every one)               node scripts/drama.mjs stills <dir>
//   render  → <dir>/drama.mp4: pictures that move, two-line captions on the spoken words, the new motion graphics
//           (cables, cable-print, gap, quote, warranty, polaroid), the end card, piano bed ducked under the voice
//                                                                                 node scripts/drama.mjs render <dir> [--draft]
// Data (facts, music, sound effects, fonts, logo, the HyperFrames engine) comes from the factory folder; set
// FACTORY_ROOT to use another checkout's data. The ElevenLabs key is read from .env.local and never printed.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chatBeats, chatTexts } from "./chat_shot.mjs";
import { add as addHouseFilm, film as houseFilm, films } from "./house_film.mjs";

const CODE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = process.env.FACTORY_ROOT ? path.resolve(process.env.FACTORY_ROOT) : CODE;
const W = 1080, H = 1920, FPS = 30;
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const r3 = (x) => Math.round(x * 1000) / 1000;
const factsOf = () => readJson(path.join(ROOT, "factory", "brand", "facts.json"), {});

export const DRAMA_TRANSITIONS = { cut: 0, fade: 0.5, focus: 0.6, zoom: 0.5, cables: 0.7, flash: 0, white: 0.6 };
/** Camera moves: [scale from, to, xPercent from, to, yPercent from, to]. Bigger and steadier since 17 Dec 2026 (owner: the
 *  first two dramas were "like 5/10", the references measured 3–4× more motion). */
export const DRAMA_MOVES = { in: [1, 1.28, 0, 0, 0, 0], out: [1.28, 1, 0, 0, 0, 0], left: [1.18, 1.22, 5.5, -5.5, 0, 0], right: [1.18, 1.22, -5.5, 5.5, 0, 0], up: [1.18, 1.22, 0, 0, 5.5, -5.5], down: [1.18, 1.22, 0, 0, -5.5, 5.5], still: [1.05, 1.1, 0, 0, 0, 0] };
/** The least motion among the five references (frame-to-frame change at 180×320, 15 fps: median, share of frames
 *  over 2); a drama under it reads as a slideshow. */
export const DRAMA_MOTION_MIN = { median: 1.4, strong: 0.35 };
export const DRAMA_BLOCKS = ["cables", "cable-print", "gap", "quote", "warranty", "polaroid"];
export const DRAMA_BGS = ["navy", "cream", "carbon", "desk", "beige"];
/** Living pictures (owner, 17 Dec 2026: "factory should create motion graphics instead of just images"): light rays,
 *  floating dust in the sun, steam from a cup. Depth layers (the subject moving in front of its background) are automatic. */
export const DRAMA_FX = ["rays", "dust", "steam"];
/** What the five reference reels measured (16 Dec 2026, factory/styles/2026-12-16-drama-voice): per spoken line the
 *  pitch moves 10–15 semitones (p10→p90), letters per second 5.5–9 on feeling lines (12–15 only on the brand tag),
 *  each line sits at its own pitch (line-to-line spread 2–4 st), 0.4–0.8 s pauses before a reveal; the voice sits
 *  12–13 dB over the music, which comes up 3–5 dB in the gaps, drops to near silence on the serious question and
 *  swells on the payoff. */
export const REFERENCE_ACTING = { rangeSt: 8, rate: [5, 10], spreadSt: 1.5, voiceOverMusicDb: 12 };
const SFX_ON = { cables: "shine", flash: "hit", zoom: "whoosh", focus: "swoosh", white: "swoosh", fade: null, cut: null };
const TAG = /\[([^\]]+)\]/g;
const plain = (s) => String(s ?? "").replace(TAG, "").replace(/\s+/g, " ").trim();
const letters = (s) => (plain(s).match(/\p{L}/gu) ?? []).length;
const tagsOf = (s) => [...String(s ?? "").matchAll(TAG)].map((m) => m[1].trim().toLowerCase()).filter((t) => !/^(pause|short pause|long pause|breath|inhales?|exhales?)$/.test(t));
const LANG_CODE = { gujarati: "guj", hindi: "hin", hinglish: "hin", english: "eng" };

// ------------------------------------------------------------------ plan: every line and beat on one timeline
/** All spoken lines in order: { key, beat (index or "end"), k, who, line, pause }. */
export function dramaLines(d) {
  const out = [];
  (d.beats ?? []).forEach((b, i) => [].concat(b.say ?? []).forEach((s, k) => out.push({ key: `b${i}-${k}`, beat: i, k, who: s.who, line: s.line, pause: s.pause })));
  [].concat(d.end?.say ?? []).forEach((s, k) => out.push({ key: `end-${k}`, beat: "end", k, who: s.who, line: s.line, pause: s.pause }));
  return out;
}
/** Seconds a line takes: the acted take's length when the voice exists, else an estimate (7 letters a second, the
 *  reference reels' pace). */
const lineDur = (l, timing) => timing?.[l.key]?.dur ?? r3(letters(l.line) / 7 + 0.3);
/** The animated cards need this long to play out, whatever is said over them. */
const BLOCK_MIN = { warranty: 4.6, quote: 4.4, "cable-print": 4, gap: 3.6, polaroid: 4, cables: 3.4 };

/** Beat starts and lengths from the voice: a beat lasts its lines + pauses + a short hold (the picture breathes). */
export function dramaPlan(d, timing = null) {
  const lines = dramaLines(d), beats = [];
  let t = 0;
  (d.beats ?? []).forEach((b, i) => {
    const mine = lines.filter((l) => l.beat === i), tr = i ? (b.transition ?? "fade") : (b.transition ?? "focus");
    let c = t + (mine.length ? (+b.lead || 0.3) : 0);
    const said = mine.map((l, k) => { const s = k ? c + (l.pause ?? 0.35) : c + (+l.pause || 0); const e = s + lineDur(l, timing); c = e; return { ...l, start: r3(s), end: r3(e) }; });
    const dur = r3(Math.max(+b.dur || 0, BLOCK_MIN[b.block?.type] ?? 0, mine.length ? c - t + (b.hold ?? 0.8) : (+b.dur || 3), 2.6));
    beats.push({ ...b, i, tr, start: r3(t), dur, said });
    t = r3(t + dur);
  });
  let end = null;
  if (d.end) {
    const mine = lines.filter((l) => l.beat === "end");
    let c = t + 0.5;
    const said = mine.map((l, k) => { const s = c + (k ? (l.pause ?? 0.3) : 0); const e = s + lineDur(l, timing); c = e; return { ...l, start: r3(s), end: r3(e) }; });
    const card = dramaEndCard(null, d);
    const dur = r3(Math.max(+d.end.dur || 4.5, c - t + 1.4, card?.seconds ?? 0));
    end = { ...d.end, start: t, dur, tr: d.end.transition ?? "white", said };
    t = r3(t + dur);
  }
  return { beats, end, total: r3(t), lines: [...beats.flatMap((b) => b.said), ...(end?.said ?? [])] };
}

/** The animated end cards (factory/house/endcards.json; owner, 12 Dec 2026: "I like all, use all one by one as a
 *  rotate"), the same ten the clip reels use. A drama takes the next card after the newest other reel's (edit.json
 *  house.endStyle or drama.json end.style) and pins it in drama.json end.style; "classic" keeps the drawn card. The
 *  end lasts at least the card (6.5 s); its contacts come in during its last seconds, the ask sits below them.
 *  With pin false (planning) nothing is written: only the length counts. */
export function dramaEndCard(dir, d, { pin = false, log = () => {} } = {}) {
  const m = readJson(path.join(ROOT, "factory", "house", "endcards.json"), null), st = readJson(path.join(ROOT, "factory", "settings.json"), {});
  if (!d?.end || d.end.style === "classic" || !m?.cards?.length || st.endCards?.rotate === false) return null;
  let id = d.end.style;
  if (!m.cards.some((c) => c.id === id)) {
    if (!pin) return { id: null, seconds: +(m.seconds ?? 6.5) };
    const reels = path.join(ROOT, "factory", "reels");
    const used = fs.readdirSync(reels).filter((r) => !r.startsWith("_") && path.resolve(reels, r) !== path.resolve(dir)).sort()
      .map((r) => readJson(path.join(reels, r, "edit.json"), null)?.house?.endStyle ?? readJson(path.join(reels, r, "drama.json"), null)?.end?.style)
      .filter((x) => m.cards.some((c) => c.id === x));
    const i = used.length ? m.cards.findIndex((c) => c.id === used.at(-1)) : -1;
    id = m.cards[(i + 1) % m.cards.length].id;
    d.end.style = id;
    const f = path.join(dir, "drama.json"), raw = readJson(f, {});
    raw.end = { ...(raw.end ?? {}), style: id };
    fs.writeFileSync(f, JSON.stringify(raw, null, 2));
    log(`drama: end card "${id}" (the next in the rotation)`);
  }
  const c = m.cards.find((x) => x.id === id), file = path.join(ROOT, "factory", "house", "endcards", `${id}.mp4`);
  if (pin && !fs.existsSync(file)) { // rendered once, then shared by every reel that gets this card
    const py = [path.join(ROOT, "tools", "effects-venv", "Scripts", "python.exe"), path.join(ROOT, "tools", "effects-venv", "bin", "python")].find((x) => fs.existsSync(x)) ?? "python";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    log(`drama: rendering the end card "${id}" once`);
    const r = spawnSync(py, ["-I", path.join(ROOT, "scripts", "endcards", "render.py"), id, file], { encoding: "utf8", maxBuffer: 1 << 26, cwd: ROOT });
    if (r.status !== 0 || !fs.existsSync(file)) { log(`drama: end card ${id} failed, the drawn card is used: ${(r.stderr || r.stdout || "").trim().split("\n").pop()}`); return null; }
  }
  return { id, file, seconds: +(c.seconds ?? m.seconds ?? 6.5), askY: +(m.askY ?? 0.8), dark: c.bg !== "cream" };
}

/** The written warranty's years, from facts.json only: 7 years on the cable. Top Grills gives no separate track /
 *  hardware or installation warranty (owner, 18 Dec 2026: the 3 and 1 years were an AI's mistake), so a card shows one
 *  ring and a voice may say only these years. */
export function warrantyYears(facts) {
  const y = Number(facts?.product?.warrantyTerms?.cableYears ?? facts?.product?.warrantyYears ?? 7);
  return [Number.isFinite(y) ? y : 7];
}

/** Every word that goes on screen (fresh-words rule) and every word that is said. */
export function dramaTexts(d) {
  const screen = [], spoken = dramaLines(d).map((l) => plain(l.line));
  for (const b of d.beats ?? []) {
    if (b.caption) screen.push(b.caption.a, b.caption.b);
    const k = b.block ?? {};
    screen.push(k.title, k.sub, k.note, k.big, k.small, ...(k.rows ?? []).flatMap((r) => [r.k, r.v]), ...(k.labels ?? []));
    if (b.chat) screen.push(...chatTexts(process.cwd(), b.chat)); // a phone chat's messages are on-screen words too
  }
  if (d.end) screen.push(d.end.ask, d.end.tagline);
  return { screen: screen.filter(Boolean).map(String), spoken };
}

// ------------------------------------------------------------------ check
/** Words of 3+ letters in any script, the brand left out. */
export function screenTokens(texts) {
  const out = new Set();
  for (const t of texts) for (const w of String(t ?? "").replace(new RegExp(BRAND_SAID.source, "gi"), " ").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)) if ((w.match(/\p{L}/gu) ?? []).length >= 3 && !/^(topgrills|grills?|premium|invisible)$/.test(w)) out.add(w);
  return [...out];
}
/** Other reels (drama, film, clip edits) of the last `days` days whose on-screen words overlap these. */
export function repeatedScreenWords(dir, screen, days = 21) {
  const mine = screenTokens(screen), hits = [], since = Date.now() - days * 864e5, reels = path.dirname(dir);
  if (mine.length < 4) return hits;
  const strings = (o) => (typeof o === "string" ? [o] : Array.isArray(o) ? o.flatMap(strings) : o && typeof o === "object" ? Object.entries(o).filter(([k]) => !/^(file|picture|clip|prompt|voice|music|src|path|note|request)$/i.test(k)).flatMap(([, v]) => strings(v)) : []);
  for (const other of fs.readdirSync(reels)) {
    if (other === path.basename(dir) || other.startsWith("_")) continue;
    const f = ["drama.json", "film.json", "edit.json"].map((n) => path.join(reels, other, n)).find((p) => fs.existsSync(p));
    if (!f || fs.statSync(f).mtimeMs < since) continue;
    const j = readJson(f, {}), theirs = new Set(screenTokens(f.endsWith("drama.json") ? dramaTexts(j).screen : strings(j)));
    if (theirs.size < 4) continue;
    const shared = mine.filter((w) => theirs.has(w));
    if (shared.length >= 4 && shared.length / Math.min(mine.length, theirs.size) > 0.25) hits.push({ id: other, shared });
  }
  return hits;
}
const BRAND_SAID = /top\s*grills?|ટોપ\s*ગ્રી?િ?લ્સ|टॉप\s*ग्रिल्स|टॉप\s*ग्रील्स/i;
/** Claims these reels made that the website does not (owner, 16 Dec 2026: "Follow the website"). */
const NOT_ON_WEBSITE = [
  [/\bE\s?-?35\b/i, "a coating code (E35) the website does not publish"],
  [/\d+(?:[.,]\d+)?\s?%/, "a percentage (a steel test sheet like Cr 16.24 % / Ni 10.32 %): only the website's numbers (2–3 % molybdenum)"],
  [/(?:\b\d{1,2}\b|પચીસ|વીસ|દસ|પંદર|ત્રીસ|पच्चीस|बीस|दस|पंद्रह|तीस|ten|fifteen|twenty|thirty)\s*(?:વર્ષ|વરસ|साल|वर्ष|years?)\s*(?:પછી|बाद|later|on|after)/i, "a time jump in years (\"25 years later the same tune\") reads as a lifespan promise: the website promises none"],
  [/\bkgf\b|\bkn\b|\d\s?kg\b|કિલો|किलो/i, "a load number (the website publishes no load rating)"],
  [/made in india|મેડ ઇન ઇન્ડિયા|मेड इन इंडिया/i, "\"Made in India\" is not on the website (facts.json)"],
  [/child.?proof|100\s?%|સો ટકા|सौ प्रतिशत/i, "a 100 % / child-proof promise"],
];
export function validateDrama(d, { facts = factsOf(), dir = null, timing = null } = {}) {
  const errors = [], warnings = [];
  if (!d || typeof d !== "object") return { errors: ["drama.json is missing or not JSON"], warnings, texts: [] };
  const beats = d.beats ?? [], lines = dramaLines(d), plan = dramaPlan(d, timing), { screen, spoken } = dramaTexts(d);
  // the formula: an object that carries the grill's quality, a hook, the cable proof, a callback, the brand said
  const c = d.concept ?? {};
  if (!c.object) errors.push("concept.object is missing: name the everyday object that carries the grill's quality (a prism, a music box, a gift box, a kite…)");
  if (!c.callback) errors.push("concept.callback is missing: the last line answers the first (\"andar aav\" → \"bahar aav\")");
  if (beats.length < 6 || beats.length > 14) errors.push(`${beats.length} beats: a drama has 6–14 beats (one per spoken line or two)`);
  const first = lines[0];
  if (!first || first.beat !== 0) errors.push("the first beat has no line: the hook is spoken in the first second");
  else if (!/[?!？]/.test(plain(first.line))) warnings.push("the first line is not a question or a call (\"…?\" or \"…!\"): the hook should be one");
  if (!beats.some((b) => b.block?.type === "cable-print" || b.proof)) errors.push("no cable proof: one beat shows the printed cable (block cable-print, or \"proof\": true on a cable picture)");
  if (!spoken.some((s) => BRAND_SAID.test(s))) errors.push(`nobody says the brand: a character reads it off the cable ("${facts.company?.name ?? "Top Grills"}")`);
  if (!d.end?.ask) errors.push("end.ask is missing: the end card asks for something (free site visit, call)");
  // cast and acting directions
  const cast = d.cast ?? {}, roles = [...new Set(lines.map((l) => l.who))];
  for (const r of roles) if (!cast[r]?.voice) errors.push(`"${r}" speaks but cast.${r}.voice (an ElevenLabs voice id) is missing`);
  const actors = roles.filter((r) => !cast[r]?.announcer);
  if (actors.length > 3) errors.push(`${actors.length} characters speak (${actors.join(", ")}): at most 3, plus one announcer for the brand tag`);
  const model = d.model ?? "eleven_v3";
  if (model !== "eleven_v3") warnings.push(`model ${model}: only eleven_v3 acts the [emotion] tags (eleven_v4 reads them flat)`);
  const acted = lines.filter((l) => !cast[l.who]?.announcer);
  const untagged = acted.filter((l) => !tagsOf(l.line).length);
  if (untagged.length) errors.push(`${untagged.length} line(s) have no emotion tag (${untagged.slice(0, 2).map((l) => `"${plain(l.line).slice(0, 24)}"`).join(", ")}): start every line with how it is felt, e.g. [worried] [teasing] [whispers] [laughs] [proud] [relieved]`);
  const feel = [...new Set(acted.flatMap((l) => tagsOf(l.line)))];
  if (acted.length >= 4 && feel.length < 3) errors.push(`only ${feel.length} feeling(s) (${feel.join(", ")}): a story moves through at least 3 (worry → curiosity → pride → relief)`);
  for (let i = 2; i < acted.length; i++) { const t = (l) => tagsOf(l.line)[0]; if (t(acted[i]) && t(acted[i]) === t(acted[i - 1]) && t(acted[i]) === t(acted[i - 2])) { warnings.push(`three lines in a row are [${t(acted[i])}]: change the feeling`); break; } }
  if (!lines.some((l) => /\.\.\.|…/.test(l.line) || (+l.pause || 0) >= 0.5 || /\[(short |long )?pause\]/i.test(l.line))) errors.push("no pause anywhere: put \"...\" or \"pause\": 0.6 before the reveal (\"the name printed on it... Top Grills\")");
  // the story, not an interview (the plants drama asked three spec questions in a row and read like a product FAQ):
  // the references ask one question after the hook, tie the object to the grill in one line, and have one quiet heart line
  const asks = acted.filter((l) => l.beat > 0 && /[?？]/.test(plain(l.line)));
  if (asks.length > 2) errors.push(`${asks.length} questions after the hook (${asks.slice(0, 3).map((l) => `"${plain(l.line).slice(0, 22)}"`).join(", ")}): it reads like an interview. The references ask one (the mother: "who comes when we need them?") and the pictures and the proof answer it; say the rest as story`);
  if (!c.bridge) errors.push("concept.bridge is missing: the one spoken line where the object meets the grill (\"every pin in its place… the same in the grill\")");
  else if (!lines.some((l) => plain(l.line).includes(plain(c.bridge)) || plain(c.bridge).includes(plain(l.line)))) errors.push(`concept.bridge "${plain(c.bridge).slice(0, 30)}" is not a spoken line: copy the line where the object meets the grill`);
  if (acted.length >= 4 && !acted.some((l) => tagsOf(l.line).some((t) => /soft|tender|whisper|quiet|gentl|heart|low/.test(t)))) errors.push("no heart line: one line is said low and quiet ([softly], [tender], [whispers]): the references' brother drops 5–6 semitones on \"peace of mind, from me\"");
  const nums = acted.filter((l) => /\d|મિલીમીટર|ઇંચ|વર્ષ|મીમી|इंच|साल|मिलीमीटर/.test(plain(l.line)));
  if (nums.length > 2) warnings.push(`${nums.length} spoken lines carry numbers: the references show the numbers (cards, the cable print) and speak the feeling; keep at most 2 in the voice`);
  for (const l of lines) if (letters(l.line) > 70) warnings.push(`a long line (${letters(l.line)} letters): "${plain(l.line).slice(0, 30)}…" split it; the reels speak in short phrases`);
  // captions: the condensed line, two tiers
  beats.forEach((b, i) => {
    if ([].concat(b.say ?? []).length && !b.caption && !b.block) warnings.push(`beat ${i + 1} speaks but has no caption: { "a": small white lead, "b": the gold punch }`);
    if (b.caption?.a && String(b.caption.a).length > 34) warnings.push(`beat ${i + 1}: caption line "${b.caption.a}" is over 34 characters`);
    if (b.caption?.b && String(b.caption.b).length > 26) warnings.push(`beat ${i + 1}: gold line "${b.caption.b}" is over 26 characters`);
    if (b.block && !DRAMA_BLOCKS.includes(b.block.type)) errors.push(`beat ${i + 1}: block "${b.block.type}" is not one of ${DRAMA_BLOCKS.join(", ")}`);
    if (b.transition && !(b.transition in DRAMA_TRANSITIONS)) errors.push(`beat ${i + 1}: transition "${b.transition}" is not one of ${Object.keys(DRAMA_TRANSITIONS).join(", ")}`);
    if (b.move && !(b.move in DRAMA_MOVES)) errors.push(`beat ${i + 1}: move "${b.move}"?`);
    if (b.bg && !DRAMA_BGS.includes(b.bg)) errors.push(`beat ${i + 1}: bg "${b.bg}" is not one of ${DRAMA_BGS.join(", ")}`);
    for (const x of [].concat(b.fx ?? [])) if (!DRAMA_FX.includes(x)) errors.push(`beat ${i + 1}: fx "${x}" is not one of ${DRAMA_FX.join(", ")}`);
    if ([].concat(b.fx ?? []).includes("steam") && !(Array.isArray(b.steam) && b.steam.length === 2 && b.steam.every((v) => v >= 0 && v <= 1))) errors.push(`beat ${i + 1}: fx steam needs "steam": [x, y] (0–1, where the cup is in the picture)`);
    if (b.light != null && !(Array.isArray(b.light) && b.light.length === 2 && b.light.every((v) => v >= -0.5 && v <= 1.5))) errors.push(`beat ${i + 1}: "light" is [x, y], where the light comes from (0–1, may sit just outside the picture)`);
    if (b.title && [...String(b.title)].length > 16) warnings.push(`beat ${i + 1}: title "${b.title}" is long: the references use two short words`);
    if (b.title && b.caption?.b) warnings.push(`beat ${i + 1}: the title takes the gold punch's place (caption.b is not shown)`);
    if ((b.picture || b.prompt) && !b.block && !b.clip && !b.film && !b.behind && !b.title) warnings.push(`beat ${i + 1}: give the shot a word, as the references do: "behind" (a person in it) or "title" (an object or a view)`);
    for (const n of [].concat(b.like ?? [])) if (!Number.isInteger(n) || n < 1 || n >= i + 1) errors.push(`beat ${i + 1}: "like": ${n} must be an earlier beat (its picture is drawn first)`);
    if (b.prompt && FLAT_LIGHT.test(b.prompt)) errors.push(`beat ${i + 1}: the picture asks for "${b.prompt.match(FLAT_LIGHT)[0]}": the references are lit low and golden (dusk, golden hour, warm lamps); flat daylight reads as a stock photo`);
    const bw = typeof b.behind === "object" ? b.behind?.text : b.behind;
    if (bw && String(bw).length > 10) warnings.push(`beat ${i + 1}: the word behind the person "${bw}" is long: one short word reads best`);
    if (bw && b.chat) warnings.push(`beat ${i + 1}: a phone chat has no person to stand behind: drop "behind" (the caption sits at the top)`);
    if (bw && !b.clip && !b.film && !b.chat && !(b.picture ?? b.block?.picture ?? b.prompt)) errors.push(`beat ${i + 1}: a word behind the person needs a picture with a person or object in it`);
    if (bw && (b.clip || b.film) && !b.title) warnings.push(`beat ${i + 1}: a clip has no layers, so the word behind ("${bw}") shows as the title`);
    if (b.film !== undefined) {
      // a house film (factory/house/films.json): the owner's Blender close-up of the grill going together
      let f = null; try { f = houseFilm(b.film); } catch (e) { errors.push(`beat ${i + 1}: ${e.message}`); }
      const a = +(b.in ?? 0), len = plan.beats[i]?.dur ?? 0;
      if (f && !(a >= 0 && a <= f.dur - 1.5)) errors.push(`beat ${i + 1}: "in" ${b.in} is where the beat starts in the ${f.dur} s film: 0–${r3(f.dur - 1.5)} (its beats: ${f.beats.map((x) => `${x.at}–${x.to} ${x.what}`).join("; ")})`);
      else if (f && a + len > f.dur + 0.05) errors.push(`beat ${i + 1}: the beat lasts ${len} s from ${a} s, past the film's end (${f.dur} s): start earlier or say less on this beat`);
      // the sunlit film graded down to the dramas' light turned the light-grey cables black (18 Dec 2026): dusk only
      if (f && f.look !== "dusk") errors.push(`beat ${i + 1}: "${b.film}" is lit for clip reels (${f.look ?? "bright"}): a drama takes the dusk film, ${films().filter((x) => x.look === "dusk").map((x) => `"${x.id}"`).join(" or ") || "none made yet"}`);
      if (b.clip || b.picture || b.prompt || b.chat || b.block) errors.push(`beat ${i + 1}: a film beat shows the film: no picture, prompt, clip, chat or block on it`);
      if (b.filmSound != null && !(+b.filmSound >= 0 && +b.filmSound <= 1.5)) errors.push(`beat ${i + 1}: "filmSound" is the film's own sound level, 0 (off) – 1.5 (default 0.6)`);
    }
    const needsPic = !b.bg && !b.clip && !b.film && !b.chat && !["cable-print", "gap", "quote", "warranty"].includes(b.block?.type);
    const pic = b.picture ?? b.block?.picture;
    if (needsPic && !pic && !b.prompt) errors.push(`beat ${i + 1} has nothing to show: a "picture", a "clip", a "prompt" for the drawing AI, a "bg" or a block`);
    if (dir && pic && !fs.existsSync(path.resolve(dir, pic)) && !fs.existsSync(path.join(ROOT, pic)) && !b.prompt) errors.push(`beat ${i + 1}: ${pic} is missing`);
    if (dir && b.clip && !fs.existsSync(path.resolve(dir, b.clip)) && !fs.existsSync(path.join(ROOT, b.clip))) errors.push(`beat ${i + 1}: ${b.clip} is missing`);
    if (dir && b.block?.clip && !fs.existsSync(path.resolve(dir, b.block.clip))) errors.push(`beat ${i + 1}: ${b.block.clip} is missing`);
    if (b.block?.type === "polaroid" && !b.block.scene && !b.block.scenePrompt) warnings.push(`beat ${i + 1}: the polaroid lies on a plain card; the references lay it in a scene: "scenePrompt" (a table with keys, a diya, silk…)`);
    if (dir && b.block?.scene && !b.block.scenePrompt && !fs.existsSync(path.resolve(dir, b.block.scene))) errors.push(`beat ${i + 1}: ${b.block.scene} is missing`);
    if (b.block?.type === "warranty" && (b.block.years || b.block.numbers)) errors.push(`beat ${i + 1}: the warranty years come from facts.json, never from drama.json`);
  });
  // facts: what the reference reels said that the website does not
  const all = [...spoken, ...screen].join(" \n ");
  const allBut = all.replace(/\b2\s?[-–]\s?3\s?%/g, ""); // the website's "2–3 % molybdenum" is the one percentage we may show
  for (const [re, why] of NOT_ON_WEBSITE) { const m = allBut.match(re); if (m) errors.push(`"${m[0]}": ${why}`); }
  const banned = facts.bannedWords ?? [];
  const lc = all.toLowerCase();
  for (const w of banned) if (lc.includes(String(w).toLowerCase())) errors.push(`"${w}" is a banned word (factory/brand/facts.json)`);
  const years = warrantyYears(facts);
  const wy = [...all.matchAll(/(\d{1,2})\s*(?:વર્ષ|વરસ|साल|वर्ष|years?)[^\n]{0,14}(?:વોરંટી|વૉરંટી|ગેરંટી|वारंटी|गारंटी|warranty)/giu)].map((m) => +m[1]).filter((y) => !years.includes(y));
  if (wy.length) errors.push(`a ${wy[0]}-year warranty: the written warranty is ${years.join(" / ")} years`);
  // fresh words every reel (owner, 9 Dec 2026): the on-screen words may not repeat a reel of the last 3 weeks
  if (dir && path.basename(path.dirname(path.resolve(dir))) === "reels") for (const x of repeatedScreenWords(path.resolve(dir), screen)) errors.push(`on-screen words repeat reel ${x.id}: ${x.shared.slice(0, 8).join(", ")}. Every reel needs its own words`);
  // length (owner: 45–60 s)
  if (timing) { if (plan.total < 45 || plan.total > 60.5) errors.push(`${plan.total} s with the acted voice: a drama is 45–60 s (owner). Add or trim a beat, or change "hold"`); }
  else if (plan.total < 40 || plan.total > 64) errors.push(`about ${plan.total} s (estimated before the voice): aim for 45–60 s`);
  return { errors, warnings, seconds: plan.total, lines: lines.length, feelings: feel, texts: screen };
}

// ------------------------------------------------------------------ voice: every line acted, then listened to
function envKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY;
  for (const f of [path.join(ROOT, ".env.local"), path.join(process.cwd(), ".env.local"), path.join(CODE, ".env.local")]) {
    try { const m = fs.readFileSync(f, "utf8").match(/^ELEVENLABS_API_KEY\s*=\s*"?([^"\r\n]+)/m); if (m) return m[1].trim(); } catch {}
  }
  return null;
}
const probeDur = (f) => +(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout || 0);

/** Pitch track of a voice file (autocorrelation, 8 kHz): one value per 10 ms of voiced sound. */
export function pitchTrack(file) {
  const sr = 8000, r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(sr), "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
  const b = r.stdout ?? Buffer.alloc(0), n = Math.floor(b.length / 2), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = b.readInt16LE(i * 2) / 32768;
  const win = 320, hop = 80, lo = Math.floor(sr / 450), hi = Math.floor(sr / 70), f = [];
  let e2 = 0, cnt = 0;
  for (let i = 0; i + win < n; i += hop) {
    let e = 0; for (let k = 0; k < win; k++) e += x[i + k] * x[i + k];
    if (Math.sqrt(e / win) < 0.01) continue;
    e2 += e / win; cnt++;
    let best = 0, bk = 0;
    for (let lag = lo; lag <= hi; lag++) { let s = 0; for (let k = 0; k < win - lag; k++) s += x[i + k] * x[i + k + lag]; if (s > best) { best = s; bk = lag; } }
    if (bk && best / e > 0.45) f.push(sr / bk);
  }
  return { f0: f, rmsDb: cnt ? +(10 * Math.log10(e2 / cnt)).toFixed(1) : null };
}
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
/** How a take is acted: pitch, range and pace per line, and whether the read is flat. */
export function actingReport(takes) {
  const rows = takes.map((t) => {
    const { f0, rmsDb } = pitchTrack(t.file);
    const med = pct(f0, 0.5), range = f0.length > 5 ? 12 * Math.log2(pct(f0, 0.9) / pct(f0, 0.1)) : 0;
    return { key: t.key, who: t.who, pitchHz: Math.round(med), rangeSt: +range.toFixed(1), rate: +(letters(t.line) / Math.max(0.3, t.dur)).toFixed(1), loudDb: rmsDb, line: plain(t.line).slice(0, 60), announcer: !!t.announcer };
  });
  const acted = rows.filter((r) => !r.announcer && r.pitchHz);
  const byWho = {};
  for (const r of acted) (byWho[r.who] ??= []).push(r);
  // how far each line's pitch sits from that speaker's usual pitch (st): the reference voices move 2–4 st line to line
  const spreadOf = (a) => { const med = pct(a.map((q) => q.pitchHz), 0.5), st = a.map((r) => 12 * Math.log2(r.pitchHz / med)), m = st.reduce((x, y) => x + y, 0) / st.length; return +Math.sqrt(st.reduce((x, y) => x + (y - m) ** 2, 0) / st.length).toFixed(1); };
  const perWho = Object.fromEntries(Object.entries(byWho).map(([w, a]) => [w, { lines: a.length, pitchHz: Math.round(pct(a.map((q) => q.pitchHz), 0.5)), spreadSt: a.length > 2 ? spreadOf(a) : null }]));
  const lead = Object.entries(perWho).sort((a, b) => b[1].lines - a[1].lines)[0];
  const sum = { rangeSt: +pct(acted.map((r) => r.rangeSt), 0.5).toFixed(1), rate: +pct(acted.map((r) => r.rate), 0.5).toFixed(1), spreadSt: lead?.[1].spreadSt ?? null, speakers: perWho };
  const notes = [];
  if (sum.rangeSt < REFERENCE_ACTING.rangeSt) notes.push(`the lines read flat (pitch moves ${sum.rangeSt} st per line; the reference reels move 10–15): use stronger tags ([excited], [whispers], [laughs]) and stability "creative"`);
  if (sum.rate > REFERENCE_ACTING.rate[1]) notes.push(`fast (${sum.rate} letters/s; the reference reels speak 5.5–9): add "..." and shorter phrases`);
  if (sum.rate && sum.rate < REFERENCE_ACTING.rate[0]) notes.push(`slow (${sum.rate} letters/s): cut words`);
  for (const [w, s] of Object.entries(perWho)) if (s.lines >= 4 && s.spreadSt != null && s.spreadSt < REFERENCE_ACTING.spreadSt) notes.push(`${w}: every line sits at the same pitch (spread ${s.spreadSt} st; the reference voices move 2–4): give each line its own feeling`);
  return { lines: rows, summary: sum, reference: REFERENCE_ACTING, notes };
}

async function ttsLine(key, voice, model, text, stability, out) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
    method: "POST", headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: model, voice_settings: model === "eleven_v3" ? { stability } : { stability: 0.3, similarity_boost: 0.8, style: 0.5, use_speaker_boost: true } }),
  });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200)}`);
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
}

/** Each planned line next to what speech-to-text heard in its time slot; score = how alike they are (0–1, letter pairs).
 *  The brand counts as the same word in any script ("ટોપ ગ્રિલ્સ" heard as "Top grills"). */
export function heardLines(lines, words) {
  const norm = (s) => plain(s).replace(new RegExp(BRAND_SAID.source, "gi"), "§").toLowerCase().replace(/[^\p{L}\p{M}\p{N}§]/gu, "");
  const pairs = (s0) => { const s = `^${s0}$`, m = new Map(); for (let i = 0; i < s.length - 1; i++) { const p = s.slice(i, i + 2); m.set(p, (m.get(p) ?? 0) + 1); } return m; };
  return lines.map((l) => {
    const got = words.filter((w) => (w.start + w.end) / 2 >= l.start - 0.2 && (w.start + w.end) / 2 <= l.end + 0.2).map((w) => w.text).join(" ");
    // speech-to-text may write an English phrase in Latin letters ("Premium Invisible Grills"): another script is not a garble
    const latin = (s) => { const t = plain(s).replace(new RegExp(BRAND_SAID.source, "gi"), ""), n = (t.match(/\p{L}/gu) ?? []).length; return n ? (t.match(/[A-Za-z]/g) ?? []).length / n : 0; };
    if (got && Math.abs(latin(l.line) - latin(got)) > 0.5) return { key: l.key, who: l.who, said: plain(l.line), heard: got, score: null, note: "heard in another script" };
    // a Hinglish line (Roman letters) comes back half in Devanagari ("Invisible grill बहुत महंगा होगा यार", 18 Dec 2026):
    // not a garble either; the claims check on the whole transcript still runs
    if (got && latin(l.line) > 0.8 && /[\u0900-\u0DFF]/u.test(got)) return { key: l.key, who: l.who, said: plain(l.line), heard: got, score: null, note: "heard in another script" };
    const dice = (x, y) => { const a = pairs(x), b = pairs(y); let both = 0, na = 0, nb = 0; for (const [p, n] of a) { na += n; both += Math.min(n, b.get(p) ?? 0); } for (const n of b.values()) nb += n; return na + nb ? (2 * both) / (na + nb) : 0; };
    // a whole word can go missing while the line still scores well (v3 dropped "આકાશ" from "આકાશ એવું જ ખુલ્લું…", 0.87):
    // every written word of 3+ letters must be heard, near enough (લેસર ~ લેઝર, માગ્યું ~ માંગ્યું)
    const toks = (s) => plain(s).replace(new RegExp(BRAND_SAID.source, "gi"), " ").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => (w.match(/\p{L}/gu) ?? []).length >= 3);
    const hw = toks(got), cand = [...hw, ...hw.slice(1).map((w, i) => hw[i] + w)];
    // a number said in words comes back in digits ("ek sau pachaas" → "150"): its words are not missing
    const NUMW = /^(ek|do|teen|tin|char|chaar|paanch|panch|chhe|cheh|saat|aath|nau|das|bees|tees|chalis|pachaas|pachas|sau|so|hazaar|hazar|lakh|point|dedh|dhai|sava|saade)$/i;
    const missing = got ? toks(l.line).filter((w) => !cand.some((h) => dice(w, h) >= 0.5) && !(/\d/.test(got) && NUMW.test(w))) : [];
    return { key: l.key, who: l.who, said: plain(l.line), heard: got, score: +dice(norm(l.line), norm(got)).toFixed(2), ...(missing.length ? { missing } : {}) };
  });
}

export async function dramaVoice(dir, { listen = true, retakes = 1, log = console.log } = {}) {
  const d = readJson(path.join(dir, "drama.json"));
  const facts = factsOf(), cast = d.cast ?? {}, model = d.model ?? "eleven_v3", stab = { creative: 0, natural: 0.5, robust: 1 }[d.stability ?? "creative"] ?? 0;
  const lines = dramaLines(d), vdir = path.join(dir, "voice"), ldir = path.join(vdir, "lines");
  fs.mkdirSync(ldir, { recursive: true });
  const key = envKey();
  if (key && !process.env.ELEVENLABS_API_KEY) process.env.ELEVENLABS_API_KEY = key; // the listen-back (voice_check) uses it too
  const takes = [];
  let spent = 0;
  for (const l of lines) {
    const c = cast[l.who] ?? {}, voice = c.voice, text = String(l.line).trim();
    if (!voice) throw new Error(`cast.${l.who}.voice is missing`);
    const m = c.model ?? model;
    const h = crypto.createHash("sha1").update(`${voice}|${m}|${stab}|${text}`).digest("hex").slice(0, 12);
    const raw = path.join(ldir, `${l.key}-${h}.mp3`), wav = path.join(ldir, `${l.key}-${h}.wav`);
    if (!fs.existsSync(raw)) {
      if (!key) throw new Error("no ELEVENLABS_API_KEY in .env.local");
      await ttsLine(key, voice, m, text, stab, raw);
      spent += text.length;
      log(`voice: ${l.key} ${c.name ?? l.who}: ${plain(text).slice(0, 50)}`);
    }
    if (!fs.existsSync(wav)) { // trim the silence ElevenLabs leaves around a take, so the written pauses are exact
      const tr = "silenceremove=start_periods=1:start_silence=0.03:start_threshold=-48dB";
      const f = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-af", `${tr},areverse,${tr},areverse,apad=pad_dur=0.03`, "-ar", "44100", "-ac", "1", wav], { encoding: "utf8" });
      if (f.status !== 0) throw new Error(`trim failed: ${f.stderr}`);
    }
    takes.push({ ...l, file: wav, dur: r3(probeDur(wav)), announcer: !!c.announcer });
  }
  if (spent) try { (await import(pathToFileURL(path.join(CODE, "scripts", "usage_log.mjs")).href)).logUsage?.({ service: "elevenlabs", kind: "voice", reel: path.basename(dir), chars: spent, modelId: model, ok: true }); } catch {}
  // old takes of changed lines are not kept
  const keep = new Set(takes.flatMap((t) => [path.basename(t.file), path.basename(t.file).replace(/\.wav$/, ".mp3")]));
  for (const f of fs.readdirSync(ldir)) if (!keep.has(f)) fs.rmSync(path.join(ldir, f), { force: true });
  const timing = Object.fromEntries(takes.map((t) => [t.key, { dur: t.dur, file: path.relative(dir, t.file).replace(/\\/g, "/"), who: t.who }]));
  const plan = dramaPlan(d, timing);
  // one voice track: every take at its place on the timeline
  const ins = [], fx = [];
  plan.lines.forEach((l, k) => { ins.push("-i", path.join(dir, timing[l.key].file)); fx.push(`[${k}:a]adelay=${Math.round(l.start * 1000)}:all=1[v${k}]`); });
  fx.push(`${plan.lines.map((_, k) => `[v${k}]`).join("")}amix=inputs=${plan.lines.length}:normalize=0:duration=longest,apad=whole_dur=${plan.total}[a]`);
  const out = path.join(dir, "voice.mp3");
  const m = spawnSync("ffmpeg", ["-v", "error", "-y", ...ins, "-filter_complex", fx.join(";"), "-map", "[a]", "-ar", "44100", "-b:a", "192k", out], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (m.status !== 0) throw new Error(`voice join failed: ${(m.stderr ?? "").trim().split("\n").pop()}`);
  const acting = actingReport(takes);
  const res = { voice: path.relative(ROOT, out).replace(/\\/g, "/"), seconds: plan.total, lines: takes.length, creditsSpent: spent, acting: acting.summary, actingNotes: acting.notes };
  // listen back: every line must be heard as written (eleven_v3 sometimes garbles a line under a heavy tag: 17 Dec
  // 2026, "કેબલ પર છાપેલું નામ વાંચો" came out as nonsense), and the transcript must not say what the brand never says
  if (listen) {
    try {
      const vc = await import(pathToFileURL(path.join(CODE, "scripts", "voice_check.mjs")).href);
      const years = warrantyYears(facts);
      const tr = await vc.transcribe(out, { language: d.lang ?? "gujarati", cache: path.join(vdir, "transcript.json") });
      res.heard = tr.text; res.claimProblems = vc.claimProblems(tr.text, { banned: facts.bannedWords ?? [], warrantyYears: years });
      res.brandHeard = vc.brandHeard ? vc.brandHeard(tr.text) : undefined;
      const heard = heardLines(plan.lines, tr.words ?? []);
      res.misheard = heard.filter((h) => h.score != null && (h.score < 0.5 || h.missing?.length));
      fs.writeFileSync(path.join(vdir, "heard.json"), JSON.stringify(heard, null, 1));
      if (res.misheard.length && retakes > 0) {
        for (const h of res.misheard) { const f = path.join(dir, timing[h.key].file); fs.rmSync(f, { force: true }); fs.rmSync(f.replace(/\.wav$/, ".mp3"), { force: true }); }
        log(`drama voice: ${res.misheard.length} line(s) not heard as written (${res.misheard.map((h) => `${h.key}: "${h.heard}"`).join("; ")}): a new take`);
        const again = await dramaVoice(dir, { listen, log, retakes: retakes - 1 });
        return { ...again, creditsSpent: again.creditsSpent + spent, retaken: res.misheard.map((h) => h.key) };
      }
    } catch (e) { res.listenError = e.message; }
  }
  fs.writeFileSync(path.join(vdir, "lines.json"), JSON.stringify({ model, stability: d.stability ?? "creative", timing, plan: plan.lines.map((l) => ({ key: l.key, who: l.who, start: l.start, end: l.end, line: plain(l.line) })) }, null, 1));
  fs.writeFileSync(path.join(vdir, "acting.json"), JSON.stringify(acting, null, 1));
  log(`drama voice: ${res.seconds} s, ${res.lines} lines, ${spent} new characters; acting ${JSON.stringify(acting.summary)}${acting.notes.length ? ` · ${acting.notes.join(" · ")}` : ""}`);
  return res;
}
export const dramaTiming = (dir) => readJson(path.join(dir, "voice", "lines.json"), null)?.timing ?? null;

// ------------------------------------------------------------------ draw: missing pictures by the AI that can draw
// ------------------------------------------------------------------ clips: Astra turns each picture into a moving shot
/** The brief Astra (Codex, GPT-6.3-Astra, the owner's ChatGPT plan) gets for one shot. Owner, 17 Dec 2026: "factory
 *  should make them in astra" (the five references are moving film; our animated stills were "like 5/10"). */
export function clipBrief({ picture, out, seconds, prompt = "", lines = [], grill = false, print = "", blender = "" }) {
  return [
    `Make one short film shot from this picture: a real-looking moving video clip, as if a camera filmed this moment.`,
    `The picture (start from it, keep it exactly: the same people, faces, clothes, home and light): ${picture}`,
    prompt ? `What the picture shows: ${prompt}` : "",
    lines.length ? `What is said over this shot (for the feeling only; put NO words in the video): ${lines.join(" / ")}` : "",
    `Make it move like film, not a slideshow: things in the scene move as they would (a hand turns, hair and leaves stir in the breeze, light flickers through leaves, steam rises, kites and birds drift, water drops roll), and the camera moves too (a slow push-in, a small orbit with parallax, a rack focus). Just panning or zooming the still is not enough: something IN the scene must move.`,
    `Faces: keep every face exactly as in the picture and natural; never warp, morph or re-draw a face, eyes or hands (if moving a face would look wrong, keep the face still and move the camera, hair, light and background instead).`,
    print ? `The dotted print on the cable reads exactly "${print}": it must stay sharp, readable and unchanged in every frame. Move the camera (a slow push along the cable, a rack focus) and the light (a warm glint sliding along the sheath, the bokeh drifting); never re-draw, warp, blur or animate the letters.` : "",
    grill ? `The grill is our product: thin light-grey stainless cables, evenly spaced, perfectly straight and sharp from end to end; never blurred, bent, doubled or smeared.` : "",
    `Use whatever works on this computer: your image tool (extra frames, layers, a second angle of the same scene), Python (D:/AI Video/tools/ai-venv/Scripts/python.exe has torch, OpenCV and transformers; BiRefNet ZhengPeng7/BiRefNet_lite is cached for cutting a person out), ${blender ? `Blender (${blender}, run with -b --factory-startup -P script.py), ` : ""}ffmpeg, Node.`,
    `Output: exactly ${seconds} seconds, 1080x1920, 30 fps, H.264 mp4, no sound, no text, letters, logo or watermark. Save it at: ${out}`,
    `Motion target (the owner's reference reels): measure your clip with  node "${path.join(CODE, "scripts", "drama.mjs")}" motion "${out}"  : the median must be at least ${DRAMA_MOTION_MIN.median} and strong at least ${DRAMA_MOTION_MIN.strong} (a slow push-in on a still measures about 1.0 and 0). Make more of the scene move until it passes; never by shaking, flashing or warping.`,
    `Keep the picture's low, warm light: never brighten it or wash it out (the reels are graded darker afterwards). Keep your scripts, frames and other working files in ${path.join(path.dirname(out), "work")}, not next to the reel.`,
    `Then look at frames from the start, middle and end of your clip and fix anything wrong (warped faces, blurred cables, seams, flicker) before you finish. Reply with one line: how you made it, and its motion numbers.`,
  ].filter(Boolean).join("\n\n");
}

/** Each picture beat becomes a moving clip made by the AI chosen in the dashboard (Codex: the Astra model); beats with a block stay code graphics. A clip
 *  must be long enough, 9:16, and move at least as much as the stillest reference; then the beat plays it ("clip"). */
export async function dramaClips(dir, { log = console.log, only = null, redo = false } = {}) {
  const d = readJson(path.join(dir, "drama.json"));
  const pc = await import(pathToFileURL(path.join(CODE, "factory", "picture-clips.mjs")).href);
  const settings = readJson(path.join(ROOT, "factory", "settings.json"), {});
  /* the AI chosen in the dashboard makes them, no other (owner, 17 Dec 2026); on Codex the Astra model unless the engine names one */
  const agent = pc.engineAgent(settings), cfg = { timeoutMinutes: 30, ...(settings.dramaClips ?? {}) };
  cfg.model = settings.engine?.agents?.[agent]?.model || (agent === "codex" ? cfg.model ?? "gpt-6.3-astra" : undefined);
  const blender = ["C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"].find((p) => fs.existsSync(p)) ?? "";
  const P = dramaPlan(d, dramaTiming(dir));
  fs.mkdirSync(path.join(dir, "clips"), { recursive: true });
  const done = [], failed = [];
  for (const b of P.beats) {
    const src = d.beats[b.i];
    if (only != null && b.i + 1 !== +only) continue;
    const cable = src.block?.type === "cable-print" && src.block.picture;
    if (cable && src.block.printAxis) { if (only != null) log(`clips: beat ${b.i + 1} has the print laid by code: it stays a still with a slow push`); continue; }
    if (cable ? src.block.clip && !redo : src.block || !src.picture || (src.clip && !redo)) continue;
    const pic = path.resolve(dir, cable || src.picture), rel = `clips/b${String(b.i + 1).padStart(2, "0")}.mp4`, out = path.resolve(dir, rel);
    if (!fs.existsSync(pic)) { failed.push([b.i, "no picture"]); continue; }
    const seconds = Math.min(12, Math.ceil(b.dur + 1.2));
    const brief = clipBrief({ picture: pic, out, seconds, prompt: src.prompt, lines: b.said.map((l) => plain(l.line ?? l.text ?? "")), grill: !!(cable || src.grill || /cable|grill|wire|તાર/i.test(src.prompt ?? "")), print: cable ? CABLE_PRINT : "", blender });
    fs.writeFileSync(out.replace(/\.mp4$/, ".brief.md"), brief);
    log(`clips: beat ${b.i + 1} → ${pc.DRAWERS[agent]}${cfg.model ? ` (${cfg.model})` : ""}, ${seconds} s`);
    const t0 = Date.now();
    const r = await pc.askAgent(agent, brief, { cwd: dir, timeoutMs: cfg.timeoutMinutes * 60000, model: cfg.model, refs: [pic], settings });
    const why = clipProblem(out, seconds - 1);
    if (why) { failed.push([b.i, why, r.error ?? ""]); log(`clips: beat ${b.i + 1} failed: ${why}${r.error ? ` (${String(r.error).slice(0, 160)})` : ""}`); continue; }
    if (cable) { const rp = await readPrint(out, { pc, settings, agent }); if (!rp.ok) { fs.renameSync(out, out.replace(/\.mp4$/, "-misprint.mp4")); failed.push([b.i, `the print moved or changed (reads "${rp.text}")`]); log(`clips: beat ${b.i + 1} refused: the print reads "${rp.text}"`); continue; } }
    fs.writeFileSync(out.replace(/\.mp4$/, ".how.txt"), `${r.text ?? ""}\n`);
    done.push([b.i, rel, cable]);
    log(`clips: beat ${b.i + 1} ready in ${Math.round((Date.now() - t0) / 60000)} min: ${String(r.text ?? "").split("\n")[0].slice(0, 160)}`);
  }
  // making clips takes long: write them into drama.json as it is NOW
  if (done.length) { const now = readJson(path.join(dir, "drama.json")); for (const [i, rel, cable] of done) { const nb = now.beats?.[i]; if (!nb) continue; if (cable && nb.block) nb.block.clip = rel; else nb.clip = rel; } fs.writeFileSync(path.join(dir, "drama.json"), JSON.stringify(now, null, 2)); }
  return { made: done.length, failed: failed.map(([i, why]) => `beat ${i + 1}: ${why}`) };
}

/** Why a clip cannot be used (null when it can): missing, too short, not 9:16, or as still as a photo. */
export function clipProblem(file, minSeconds) {
  if (!fs.existsSync(file)) return "no clip was saved";
  const pr = String(spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout).trim().split(/\s+/).join(",").split(",").map(Number);
  const [w, h, secs] = [pr[0], pr[1], pr.at(-1)];
  if (!(secs >= minSeconds)) return `too short (${secs || 0} s, needs ${minSeconds})`;
  if (!(w && h && Math.abs(w / h - 9 / 16) < 0.02)) return `not 9:16 (${w}x${h})`;
  const mo = dramaMotion(file);
  if (mo && mo.median < DRAMA_MOTION_MIN.median) return `too still (motion ${mo.median}, strong ${Math.round(mo.strong * 100)} %; needs ${DRAMA_MOTION_MIN.median})`;
  return null;
}

/** The house light for every drawing: the references' low-key film light (DRAMA_LOOK has their numbers). */
export const DRAMA_LIGHT = "Photoreal cinematic film still, vertical 9:16, lit low-key like a feature film: golden hour, dusk or warm lamps indoors, never midday; deep soft shadows over about a third of the frame, a warm rim light on hair and shoulders, the sky exposed for its colour (never white), shallow depth of field, 35 mm, rich warm natural colour. This light wins over any other light named above. A modern premium Indian home; one calm subject; leave quiet space in the lower third for two lines of text; no text, letters or logos in the picture; people never look into the lens.";
export const DRAMA_DRAW_MAX = { bright: 0.5, light: 0.08 };
/** The cable shot: the references show the real printed cable as a cinematic macro (gold rim light, dark bokeh), not a
 *  drawing. The AI draws it from the owner's cable photos, then reads the print back: a misprint is drawn once more.
 *  AIs misspell the brand (both first tries came back "TopGrils"), so after two misprints the AI draws the same macro
 *  with a plain sheath, the code finds the cable in it (cableAxis) and lays the exact dotted print along it; only when
 *  no cable can be found does the reel keep the code-drawn cable card. */
export const CABLE_PRINT = "TopGrills 2.5 MM SS Wire 316";
export const CABLE_SHOT = "An extreme close-up macro film shot of ONE real Top Grills cable: a light-grey stainless wire rope in a smooth clear sheath, running diagonally across the frame from lower left to upper right, sharp along its whole length, its twisted strands visible under the clear sheath. Behind it, a balcony at dusk far out of focus: warm golden bokeh lights and a deep blue-violet sky; a warm rim light runs along the top edge of the cable; deep soft shadows; 100 mm macro lens, vertical 9:16, photoreal film still.";
const CABLE_SHOT_PRINT = `Printed on the sheath in small dark dot-matrix letters (like the attached photo of the real cable), repeated along the cable and sharp in the middle of the frame, exactly: "${CABLE_PRINT}". Spell the brand letter by letter: T-o-p-G-r-i-l-l-s (G R I L L S, two L's, then s), then a space, then "2.5 MM SS Wire 316". These letters are the only text in the picture. No hands, no logos, no other words.`;
const CABLE_SHOT_PLAIN = "The sheath is plain and clean: no letters, numbers, print or marks anywhere on the cable or in the picture. The cable crosses the whole frame from edge to edge. No hands, no logos, no words.";
const PRINT_ASK = "Look at the attached picture. Read the small dotted letters printed on the grey cable. Reply with only those letters, exactly as printed (one repeat is enough), on one line. If you cannot read any letters, reply NONE.";
export const printOk = (text, want = CABLE_PRINT) => { const n = (x) => String(x ?? "").toUpperCase().replace(/[^A-Z0-9]/g, ""); return n(text).includes(n(want)); };
/** The AI chosen in the dashboard reads the print on a picture (or the middle frame of a clip). */
export async function readPrint(file, { pc, settings, agent }) {
  let img = file;
  if (/\.mp4$/i.test(file)) { img = file.replace(/\.mp4$/i, "-print.png"); const du = probeDur(file); spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(r3(du / 2)), "-i", file, "-frames:v", "1", img]); }
  const r = await pc.askAgent(agent, PRINT_ASK, { cwd: path.dirname(file), timeoutMs: 600000, refs: [img], settings });
  const text = String(r.text ?? "").trim().split(/\r?\n/).filter(Boolean).pop() ?? "";
  return { text, ok: printOk(text) };
}
/** Where the cable lies in a macro picture: the straight bright band that crosses the frame (a line whose lower quarter
 *  stays bright along its whole length, so round bokeh lights never win). Returns its centre and width as fractions of
 *  the frame and its angle above the horizontal (rising to the right), or null when no clear cable is there. */
export function cableAxis(file) {
  const w = 180, h = 320;
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `scale=${w}:${h},format=gray`, "-frames:v", "1", "-f", "rawvideo", "-"], { maxBuffer: 1 << 24 });
  const g = r.stdout; if (!g?.length || g.length < w * h) return null;
  const at = (x, y) => { const xi = Math.round(x), yi = Math.round(y); return xi < 0 || yi < 0 || xi >= w || yi >= h ? -1 : g[yi * w + xi] / 255; };
  const line = (a, o) => { const t = (a * Math.PI) / 180, dx = Math.cos(t), dy = -Math.sin(t), cx = w / 2 + Math.sin(t) * o, cy = h / 2 + Math.cos(t) * o, v = [];
    for (let s = -400; s <= 400; s += 2) { const p = at(cx + dx * s, cy + dy * s); if (p >= 0) v.push(p); } return v; };
  const pct = (v, q) => { if (v.length < 20) return 0; const s = [...v].sort((x, y) => x - y); return s[Math.floor(q * (s.length - 1))]; };
  let best = null;
  for (let a = 25; a <= 88; a++) for (let o = -110; o <= 110; o++) { const v = line(a, o); if (v.length < 120) continue; const sc = pct(v, 0.25); if (!best || sc > best.sc) best = { a, o, sc }; }
  if (!best) return null;
  const bg = pct([...line(best.a, best.o - 28), ...line(best.a, best.o + 28)], 0.5), half = (best.sc + bg) / 2;
  let lo = best.o, hi = best.o;
  while (lo > best.o - 40 && pct(line(best.a, lo - 1), 0.5) > half) lo--;
  while (hi < best.o + 40 && pct(line(best.a, hi + 1), 0.5) > half) hi++;
  const t = (best.a * Math.PI) / 180, mid = (lo + hi) / 2, f = (x) => +x.toFixed(4);
  const ax = { angle: best.a, cx: f((w / 2 + Math.sin(t) * mid) / w), cy: f((h / 2 + Math.cos(t) * mid) / h), width: f((hi - lo + 1) / w), contrast: f(best.sc - bg) };
  return ax.contrast >= 0.12 && ax.width >= 0.04 && ax.width <= 0.3 ? ax : null;
}
const FLAT_LIGHT = /\b(noon|midday|mid-day|harsh (sun|light)|bright (day|sun|daylight)|daylight|overcast|flat light|white sky|high[- ]key)\b/i;
export async function dramaDraw(dir, { log = console.log } = {}) {
  const d = readJson(path.join(dir, "drama.json"));
  const pc = await import(pathToFileURL(path.join(CODE, "factory", "picture-clips.mjs")).href);
  const settings = readJson(path.join(ROOT, "factory", "settings.json"), {});
  const drawer = pc.pictureDrawer ? pc.pictureDrawer(settings) : "antigravity";
  const look = DRAMA_LIGHT;
  const grill = "The balcony grill, if visible: many thin light-grey stainless cables in a smooth clear sheath, evenly spaced, between two slim anodised aluminium tracks (one under the ceiling edge, one on the low wall). Never thick bars or a mesh.";
  let made = 0;
  const drawn = [];
  for (const [i, b] of (d.beats ?? []).entries()) {
    if (!b.prompt) continue;
    const rel = b.picture ?? b.block?.picture ?? `pictures/b${String(i + 1).padStart(2, "0")}.png`, out = path.resolve(dir, rel);
    if (fs.existsSync(out)) continue;
    const refs = b.grill ? fs.readdirSync(path.join(ROOT, "factory", "house", "material")).filter((f) => /material(-cable)?\.jpg$/.test(f)).map((f) => path.join(ROOT, "factory", "house", "material", f)) : [];
    // the same person in every shot: "like": [1, 3] lays those beats' pictures beside the prompt (faces, clothes, home)
    const pad = (n) => String(n).padStart(2, "0"), like = [].concat(b.like ?? []).map((n) => { const bb = d.beats[n - 1]; return bb && path.resolve(dir, bb.picture ?? bb.block?.picture ?? `pictures/b${pad(n)}.png`); }).filter((f) => f && fs.existsSync(f));
    if (like.length) { refs.push(...like); b.prompt = `${b.prompt}\nThe attached picture(s) show the same people and home: keep every face, hair, clothes and the room exactly the same.`; }
    log(`draw: beat ${i + 1} (${drawer})${like.length ? ` like beat ${[].concat(b.like).join(", ")}` : ""}`);
    await pc.drawPicture(`${b.prompt}\n\n${look}${b.grill ? `\n${grill}` : ""}`, out, refs, { drawer, settings });
    // the first dramas came back as flat bright daylight (0.47–0.61, 7–17 % burnt white): measured, redrawn once
    const st = fs.existsSync(out) ? lookStats(out) : null;
    if (st && (st.bright > DRAMA_DRAW_MAX.bright || st.light > DRAMA_DRAW_MAX.light)) {
      log(`draw: beat ${i + 1} came back too bright (brightness ${st.bright}, burnt white ${Math.round(st.light * 100)} %): drawing it again in low light`);
      fs.renameSync(out, out.replace(/(\.\w+)$/, "-bright$1"));
      await pc.drawPicture(`${b.prompt}\n\n${look}${b.grill ? `\n${grill}` : ""}\n\nYOUR LAST DRAWING OF THIS WAS TOO BRIGHT AND FLAT (like a daytime stock photo, brightness ${st.bright}, ${Math.round(st.light * 100)} % burnt white). Draw it again as a dim, moody film frame: the light low and golden or from warm lamps, a third of the frame in deep shadow, nothing white except small highlights.`, out, refs, { drawer, settings });
    }
    drawn.push([i, rel]);
    made++;
  }
  // the polaroid lies in a real scene (the references: on a table with keys, a diya, silk), not on a plain card
  for (const [i, b] of (d.beats ?? []).entries()) {
    const k = b.block; if (k?.type !== "polaroid" || !k.scenePrompt) continue;
    const rel = k.scene ?? `pictures/b${String(i + 1).padStart(2, "0")}-scene.png`, out = path.resolve(dir, rel);
    if (fs.existsSync(out)) continue;
    log(`draw: beat ${i + 1} scene for the polaroid (${drawer})`);
    await pc.drawPicture(`${k.scenePrompt}\n\nSeen from above or at a low angle, a calm empty space in the middle of the frame (a photograph will be laid there later); nothing else in that space.\n${look}`, out, [], { drawer, settings });
    drawn.push([i, rel, "scene"]); made++;
  }
  // the cable shot: drawn from the owner's cable photos, its print read back (a misprint never reaches a reel)
  for (const [i, b] of (d.beats ?? []).entries()) {
    const k = b.block; if (k?.type !== "cable-print" || k.shot === false) continue;
    const rel = k.picture ?? `pictures/b${String(i + 1).padStart(2, "0")}-cable.png`, out = path.resolve(dir, rel);
    if (fs.existsSync(out)) continue;
    const mat = path.join(ROOT, "factory", "house", "material"), refs = ["material-cable.jpg", "material.jpg"].map((x) => path.join(mat, x)).filter((x) => fs.existsSync(x));
    const ask = `${k.prompt ?? CABLE_SHOT}\n\n${CABLE_SHOT_PRINT}`;
    // a re-run counts the misprints already drawn (each drawing costs minutes): two misprints go straight to the plain sheath
    const tried = (fs.existsSync(path.dirname(out)) ? fs.readdirSync(path.dirname(out)) : []).filter((f) => f.startsWith(path.basename(out, ".png") + "-misprint")).length;
    for (let t = tried; t < 2 && !fs.existsSync(out); t++) {
      log(`draw: beat ${i + 1} the cable shot (${drawer})${t ? ", again" : ""}`);
      await pc.drawPicture(t ? `${ask}\n\nYOUR LAST DRAWING MISSPELT THE PRINT. Spell it exactly: ${CABLE_PRINT}` : ask, out, refs, { drawer, settings });
      if (!fs.existsSync(out)) break;
      const rp = await readPrint(out, { pc, settings, agent: drawer });
      log(`draw: beat ${i + 1} print reads "${rp.text}"${rp.ok ? "" : ` (not "${CABLE_PRINT}")`}`);
      if (rp.ok) { drawn.push([i, rel, "cable"]); made++; } else fs.renameSync(out, out.replace(/\.png$/, `-misprint${t + 1}.png`));
    }
    if (!fs.existsSync(out)) {
      // the AI cannot spell it: the same macro with a plain sheath, and the code lays the exact print along the cable
      log(`draw: beat ${i + 1} the cable shot with a plain sheath (${drawer}); the code will print on it`);
      await pc.drawPicture(`${k.prompt ?? CABLE_SHOT}\n\n${CABLE_SHOT_PLAIN}`, out, refs, { drawer, settings });
      const rp = fs.existsSync(out) ? await readPrint(out, { pc, settings, agent: drawer }) : null;
      const ax = rp && /^(NONE)?$/i.test(rp.text.replace(/[^A-Za-z]/g, "")) ? cableAxis(out) : null;
      if (ax) { drawn.push([i, rel, "cable", ax]); made++; log(`draw: beat ${i + 1} plain cable found at ${ax.angle}°, ${Math.round(ax.width * 100)} % wide: the code prints "${CABLE_PRINT}" on it`); }
      else { if (fs.existsSync(out)) fs.renameSync(out, out.replace(/\.png$/, "-plain-refused.png")); log(`draw: beat ${i + 1}: ${rp && !ax && rp.text && !/^none$/i.test(rp.text) ? `the plain cable has letters on it ("${rp.text}")` : "no clear cable in the plain drawing"}; the code-drawn cable card stays`); }
    }
  }
  // drawing takes minutes: write the picture paths into drama.json as it is NOW (it may have been edited meanwhile)
  if (made) {
    const now = readJson(path.join(dir, "drama.json"));
    for (const [i, rel, what, ax] of drawn) { const b = now.beats?.[i]; if (!b) continue; if (what === "scene") { if (b.block) b.block.scene = rel; continue; } if (what === "cable") { if (b.block) { b.block.picture = rel; if (ax) b.block.printAxis = ax; else delete b.block.printAxis; } continue; } if (b.block && !b.block.picture) b.block.picture = rel; else if (!b.block && !b.picture) b.picture = rel; }
    fs.writeFileSync(path.join(dir, "drama.json"), JSON.stringify(now, null, 2));
  }
  return { drawn: made, drawer };
}

// ------------------------------------------------------------------ depth: the subject and its background as two layers
/** Splits every picture with a clear subject into a subject layer and a filled background (scripts/drama_layers.py,
 *  BiRefNet) so the reel can move them at different depths. Cached in pictures/layers/ (layers.json). Without the AI
 *  Python (tools/ai-venv) the pictures stay flat; nothing fails. */
/** A drawer sometimes pads a picture to 9:16 with a flat band (the plants reel's b01: a beige floor over its bottom
 *  fifth). Finds a sharp edge with a textured picture above it and a flat run below (or the same at the top);
 *  returns [keepFrom, keepTo] as shares of the height, or null. Soft bokeh has no edge, so it is kept. */
export function flatBand(file) {
  const W = 72, H = 128, r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 22 });
  const b = r.stdout; if (!b || b.length < W * H) return null;
  const sd = [], ed = [];
  for (let y = 0; y < H; y++) { let m = 0, v = 0, e = 0; for (let x = 0; x < W; x++) m += b[y * W + x]; m /= W; for (let x = 0; x < W; x++) { v += (b[y * W + x] - m) ** 2; if (y) e += Math.abs(b[y * W + x] - b[(y - 1) * W + x]); } sd.push(Math.sqrt(v / W)); ed.push(e / W); }
  const flat = (a, z) => sd.slice(a, z).every((v) => v <= 8), busy = (a, z) => sd.slice(a, z).reduce((p, v) => p + v, 0) / (z - a) >= 14;
  for (let y = Math.round(H * 0.55); y < H - 12; y++) if (ed[y] >= 12 && flat(y + 4, H) && busy(y - 12, y)) return [0, y / H];
  for (let y = Math.round(H * 0.45); y > 12; y--) if (ed[y] >= 12 && flat(0, y - 3) && busy(y, y + 12)) return [y / H, 1];
  return null;
}

/** Cuts a flat band away and fills the frame again from the rest (centre crop to the picture's own shape). The
 *  drawn picture is kept in pictures/orig/. */
export function trimFlatBand(file, { log = console.log } = {}) {
  const band = flatBand(file); if (!band) return false;
  const [w, h] = String(spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout).trim().split(",").map(Number);
  const y0 = Math.round(band[0] * h), kh = Math.round((band[1] - band[0]) * h) - 4, kw = Math.round(kh * w / h);
  if (kh < h * 0.6) { log(`drama: ${path.basename(file)} has a flat band over ${Math.round((1 - kh / h) * 100)}% of it: draw it again`); return false; }
  const orig = path.join(path.dirname(file), "orig"); fs.mkdirSync(orig, { recursive: true });
  const keep = path.join(orig, path.basename(file)); if (!fs.existsSync(keep)) fs.copyFileSync(file, keep);
  const tmp = file.replace(/(\.\w+)$/, ".trim$1");
  spawnSync("ffmpeg", ["-v", "error", "-y", "-i", keep, "-vf", `crop=${kw}:${kh}:${Math.round((w - kw) / 2)}:${y0},scale=${w}:${h}:flags=lanczos`, tmp]);
  if (!fs.existsSync(tmp)) return false;
  fs.renameSync(tmp, file);
  log(`drama: ${path.basename(file)} had a flat band (${Math.round((1 - kh / h) * 100)}% of it): cut away, the drawn picture is in pictures/orig/`);
  return true;
}

export async function dramaLayers(dir, { log = console.log } = {}) {
  const d = readJson(path.join(dir, "drama.json"));
  if (!d) return { layers: 0, made: 0 };
  const out = path.join(dir, "pictures", "layers"), mapFile = path.join(out, "layers.json"), map = readJson(mapFile, {});
  const want = [];
  for (const b of d.beats ?? []) {
    if (b.clip || b.depth === false || b.block?.type === "polaroid" || b.block?.type === "cable-print") continue;
    const rel = b.picture ?? b.block?.picture, f = rel ? path.resolve(dir, rel) : null;
    if (!f || !fs.existsSync(f) || want.some((w) => w[0] === rel)) continue;
    trimFlatBand(f, { log });
    const m = map[rel], fg = m && path.resolve(dir, m.fg), bg = m && path.resolve(dir, m.bg);
    if (m && "word" in m && fs.existsSync(fg) && fs.existsSync(bg) && fs.statSync(fg).mtimeMs >= fs.statSync(f).mtimeMs) continue;
    want.push([rel, f]);
  }
  if (!want.length) return { layers: Object.keys(map).length, made: 0 };
  const py = [path.join(ROOT, "tools", "ai-venv", "Scripts", "python.exe"), path.join(ROOT, "tools", "ai-venv", "bin", "python")].find((p) => fs.existsSync(p));
  if (!py) { log("drama: no tools/ai-venv, so the pictures stay flat (no depth layers)"); return { layers: Object.keys(map).length, made: 0, flat: true }; }
  fs.mkdirSync(out, { recursive: true });
  log(`drama: depth layers for ${want.length} picture(s) (BiRefNet)`);
  const r = spawnSync(py, ["-I", path.join(CODE, "scripts", "drama_layers.py"), out, ...want.map((w) => w[1])], { encoding: "utf8", maxBuffer: 1 << 26, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
  const rows = String(r.stdout ?? "").split(/\r?\n/).filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
  if (r.status !== 0 && !rows.length) { log(`drama: depth layers failed (${String(r.stderr ?? "").trim().split("\n").pop()}), so the pictures stay flat`); return { layers: Object.keys(map).length, made: 0, flat: true }; }
  const rel = (p) => path.relative(dir, p).replace(/\\/g, "/");
  for (const [k, f] of want) { const x = rows.find((y) => path.resolve(y.picture) === path.resolve(f)); if (x && !x.error) map[k] = { fg: rel(x.fg), bg: rel(x.bg), share: x.subjectShare, box: x.box, word: x.word ?? null }; }
  fs.writeFileSync(mapFile, JSON.stringify(map, null, 2));
  return { layers: Object.keys(map).length, made: rows.length };
}

// ------------------------------------------------------------------ build: one HyperFrames composition
const DEF = {
  gujarati: { quote: "બાલ્કનીનું ક્વોટેશન", rows: (f) => [{ k: "કેબલ", v: "SS 316" }, { k: "જાડાઈ", v: `${f.product?.cableDiameterMm ?? 2.5} mm` }, { k: "વોરંટી", v: "લેખિત" }], wTitle: "લેખિત વોરંટી", wLabels: ["કેબલ પર"], unit: "વર્ષ", fine: "મર્યાદિત વોરંટી. શરતો લાગુ." },
  hindi: { quote: "बालकनी का कोटेशन", rows: (f) => [{ k: "केबल", v: "SS 316" }, { k: "मोटाई", v: `${f.product?.cableDiameterMm ?? 2.5} mm` }, { k: "वारंटी", v: "लिखित" }], wTitle: "लिखित वारंटी", wLabels: ["केबल पर"], unit: "साल", fine: "सीमित वारंटी. शर्तें लागू." },
};
/* Hinglish reels read in Roman letters, like their captions and the chats */
DEF.hinglish = { quote: "Balcony ka quotation", rows: (f) => [{ k: "Cable", v: "SS 316" }, { k: "Motai", v: `${f.product?.cableDiameterMm ?? 2.5} mm` }, { k: "Warranty", v: "Likhit" }], wTitle: "Likhit warranty", wLabels: ["Cable pe"], unit: "saal", fine: "Seemit warranty. Sharten laagu." };
export function buildDrama(dir, { draft = false } = {}) {
  const d = readJson(path.join(dir, "drama.json"));
  const card = dramaEndCard(dir, d, { pin: true, log: console.log });
  const facts = factsOf(), timing = dramaTiming(dir), P = dramaPlan(d, timing);
  const L = DEF[d.captionLang ?? d.lang ?? "gujarati"] ?? DEF.gujarati;
  const HF = path.join(dir, "drama-hf");
  fs.rmSync(HF, { recursive: true, force: true });
  for (const x of ["media", "fonts"]) fs.mkdirSync(path.join(HF, "assets", x), { recursive: true });
  const copied = new Map();
  const asset = (p) => {
    if (!p) return null;
    const f = [path.resolve(dir, p), path.join(ROOT, p)].find((c) => fs.existsSync(c));
    if (!f) return null;
    if (!copied.has(f)) { const name = `${copied.size}-${path.basename(f)}`; fs.copyFileSync(f, path.join(HF, "assets", "media", name)); copied.set(f, `assets/media/${name}`); }
    return copied.get(f);
  };
  /* a beat's picture, layer or clip, graded toward the references' light (DRAMA_LOOK); "grade": false keeps it as drawn */
  const shot = (p, parent = p) => {
    const at = (x) => [path.resolve(dir, x), path.join(ROOT, x)].find((c) => fs.existsSync(c));
    const f = p && at(p); if (!f) return null;
    return asset(d.grade === false ? f : gradeMedia(dir, f, at(parent) ?? f));
  };
  const PUB = path.join(ROOT, "motion-as-code", "app", "public", "fonts"), faces = [];
  const font = (fam, file, weight = "100 900") => {
    const f = [path.join(PUB, "extra", file), path.join(PUB, file)].find((c) => fs.existsSync(c));
    if (!f) return;
    fs.copyFileSync(f, path.join(HF, "assets", "fonts", path.basename(f)));
    faces.push(`@font-face{font-family:'${fam}';src:url('assets/fonts/${path.basename(f)}');font-weight:${weight};font-display:block}`);
  };
  font("D Sans", "Inter-VF.ttf"); font("D Guj", "AnekGujarati-VF.ttf"); font("D Serif", "Cormorant-600.ttf", "600"); font("D Hand", "Caveat-VF.ttf");
  const logo = asset(d.end?.logo ?? "factory/brand/logo.png");
  const gold = d.gold ?? "#E9C46A", brand = String(facts.company?.name ?? "").toUpperCase();
  const JS = [], sections = [], wraps = [];
  const LAY = readJson(path.join(dir, "pictures", "layers", "layers.json"), {});
  // a deterministic scatter (the same dust every render)
  /* drifting soft gold lights on the navy cards (a still bokeh measured 0.3: the card read as a slide) */
  const orbs = (id, s0, dur, seed) => {
    const R = rnd(seed); let h = "";
    for (let q = 0; q < 14; q++) {
      const sz = Math.round(50 + R() * 170), x = Math.round(R() * W - sz / 2), y = Math.round(R() * H - sz / 2), a = r3(0.1 + R() * 0.22);
      h += `<i id="${id}-o${q}" style="left:${x}px;top:${y}px;width:${sz}px;height:${sz}px;opacity:${a};filter:blur(${Math.round(3 + R() * 12)}px)"></i>`;
      JS.push(`tl.fromTo("#${id}-o${q}",{x:0,y:0,scale:1},{x:${Math.round((R() - 0.5) * 440)},y:${Math.round((R() - 0.5) * 520)},scale:${r3(0.75 + R() * 0.6)},duration:${dur},ease:"none",immediateRender:false},${s0});`);
    }
    return `<div class="orbs">${h}</div>`;
  };
  const rnd = (seed) => { let x = seed * 9301 + 49297; return () => ((x = (x * 9301 + 49297) % 233280) / 233280); };
  const at = (t) => r3(Math.max(0, t));
  const over = (b) => (b.i === 0 ? 0 : DRAMA_TRANSITIONS[b.tr] ?? 0);
  const blur = (sel, t, extra = "") => `tl.fromTo("${sel}",{opacity:0,y:16,filter:"blur(10px)"},{opacity:1,y:0,filter:"blur(0px)",duration:0.5,ease:"power2.out",immediateRender:false${extra}},${at(t)});`;
  const cableRow = (id, n = 26, top = 170, bottom = 150) => { let s = ""; for (let k = 0; k < n; k++) s += `<span style="left:${Math.round(30 + (k * (W - 60)) / (n - 1))}px;top:${top}px;bottom:${bottom}px"></span>`; return `<div class="cab" id="${id}"><i class="trk" style="top:${top - 16}px"></i>${s}<i class="trk" style="bottom:${bottom - 16}px"></i><div class="sheen"></div></div>`; };

  /* the exact print laid along an AI-drawn plain cable: dark dot-matrix letters, multiplied into the sheath, about a
     third of the cable's width, reading up the cable; it sits inside the picture's box so the push moves both together */
  /* placed in the picture's own box (.bg is 8 % bigger than the frame, inset -4 %), so left/top are percentages of it */
  const printOn = (ax, print) => { const cw = ax.width * W * 1.08, size = Math.round(cw * 0.38), dot = Math.max(3, Math.round(size * 0.095));
    return `<div class="cpo" style="left:${r3(ax.cx * 100)}%;top:${r3(ax.cy * 100)}%;font-size:${size}px;transform:translate(-50%,-50%) rotate(${-ax.angle}deg);-webkit-mask-size:${dot}px ${dot}px">${esc(`${print}\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0`.repeat(5))}</div>`; };
  const specOf = (k) => `<div class="spec t" id="b${k.__i}-spec"><b>${esc(k.big ?? `${facts.product?.cableDiameterMm ?? 2.5} mm`)}</b><small>${esc(k.small ?? "SS 316")}</small></div>`;
  P.beats.forEach((b) => {
    if (b.block) b.block.__i = b.i;
    if ((b.clip || b.film) && b.behind && !b.title) b.title = typeof b.behind === "object" ? b.behind.text : b.behind;
    if (b.chat && b.caption && !b.caption.at) b.caption = { ...b.caption, at: "top" }; /* a phone chat keeps its composer at the bottom: words go in the empty top */
    const id = `b${b.i}`, ov = over(b), s0 = at(b.start - ov), dur = r3(b.dur + ov), k = b.block ?? null, z = 10 + b.i * 2;
    const pic = shot(b.picture ?? k?.picture), clip = b.film ? shot(filmSegment(dir, P, b).rel) : (b.chat && b.clip ? asset(b.clip) : shot(b.clip)) ?? (k?.type === "cable-print" ? shot(k.clip) : null), mv = b.chat ? [1, 1.02, 0, 0, 0, 0] : DRAMA_MOVES[clip ? "still" : b.move ?? "in"] ?? DRAMA_MOVES.in; /* a clip brings its own camera; a chat stays sharp and ungraded, both phone sides in frame */
    let bg = "", layer = "";
    const moveJs = (sel, m = mv) => JS.push(`tl.fromTo("${sel}",{scale:${m[0]},xPercent:${m[2]},yPercent:${m[4]}},{scale:${m[1]},xPercent:${m[3]},yPercent:${m[5]},duration:${dur},ease:"none",immediateRender:false},${s0});`);
    if (clip) {
      wraps.push(`<div class="vw" id="${id}-vw" style="z-index:${z - 1}"><video id="${id}-v" class="clip" src="${clip}" muted playsinline data-start="${s0}" data-duration="${dur}" data-media-start="${b.film ? 0 : r3(+b.in || 0)}" data-track-index="${3 + (b.i % 2)}"></video></div>`);
      JS.push(`tl.fromTo("#${id}-vw",{opacity:0},{opacity:1,duration:${ov ? Math.min(ov, 0.5) : 0.01},ease:"none",immediateRender:false},${s0});tl.set("#${id}-vw",{opacity:0},${r3(b.start + b.dur + (P.beats[b.i + 1] ? over(P.beats[b.i + 1]) : 0.6))});`);
      moveJs(`#${id}-vw`);
      if (k?.type === "cable-print") { layer = specOf(k); JS.push(blur(`#${id}-spec`, s0 + 0.7)); }
    } else if (k?.type === "cable-print" && pic) {
      bg = `<div class="bg" id="${id}-cp" style="background:url('${pic}') center/cover">${k.printAxis ? printOn(k.printAxis, k.print ?? CABLE_PRINT) : ""}</div>`; layer = specOf(k);
      JS.push(`tl.fromTo("#${id}-cp",{scale:1.04,xPercent:-2},{scale:1.22,xPercent:2,duration:${dur},ease:"none",immediateRender:false},${s0});`); JS.push(blur(`#${id}-spec`, s0 + 0.7));
    } else if (k?.type === "polaroid") {
      const scene = shot(k.scene);
      bg = scene ? `<div class="bg" id="${id}-sc" style="background:url('${scene}') center/cover"></div><div class="vig"></div>` : `<div class="bg beige"></div>`;
      if (scene) JS.push(`tl.fromTo("#${id}-sc",{scale:1.04},{scale:1.16,duration:${dur},ease:"none",immediateRender:false},${s0});`);
      layer = `<div class="pol" id="${id}-pol"><div class="ph" style="background-image:url('${pic}')"></div><div class="pn t" id="${id}-pn">${esc(k.note ?? "")}</div></div>`;
      JS.push(`tl.fromTo("#${id}-pol",{left:0,top:0,width:${W},height:${H},padding:0,rotation:0,backgroundColor:"rgba(251,250,246,0)",boxShadow:"0 0 0 rgba(0,0,0,0)"},{left:150,top:300,width:780,height:980,padding:"34px 34px 190px 34px",rotation:-4,backgroundColor:"rgba(251,250,246,1)",boxShadow:"0 40px 90px rgba(0,0,0,.45)",duration:1.1,ease:"power3.inOut",immediateRender:false},${at(s0 + 0.5)});`);
      JS.push(blur(`#${id}-pn`, s0 + 1.5));
      if (dur > 2.2) JS.push(`tl.to("#${id}-pol",{rotation:-1,y:-40,scale:1.07,duration:${r3(dur - 1.6)},ease:"none"},${at(s0 + 1.6)});tl.fromTo("#${id}-pol .ph",{backgroundSize:"110%"},{backgroundSize:"128%",duration:${dur},ease:"none",immediateRender:false},${s0});`);
    } else if (k?.type === "cable-print") {
      const print = k.print ?? "TopGrills 2.5 MM SS Wire 316";
      bg = `<div class="bg navy"></div><div class="bokeh"></div><div class="prism"></div>`;
      layer = `<div class="cpw" id="${id}-cpw"><div class="rope"><div class="strands" id="${id}-st"></div><div class="print" id="${id}-pr">${esc(`${print}       `.repeat(5))}</div><div class="gloss"></div></div></div>
${specOf(k)}`;
      JS.push(`tl.fromTo("#${id}-cpw",{scale:1,rotation:-58},{scale:1.32,rotation:-54,duration:${dur},ease:"sine.inOut",immediateRender:false},${s0});`);
      JS.push(`tl.fromTo("#${id}-pr",{x:300},{x:-900,duration:${dur},ease:"none",immediateRender:false},${s0});tl.fromTo("#${id}-st",{x:0},{x:-260,duration:${dur},ease:"none",immediateRender:false},${s0});`);
      JS.push(blur(`#${id}-spec`, s0 + 0.7));
    } else if (k?.type === "gap") {
      // evenly spaced cables, then one gold measure in every gap, left to right: every gap the same
      bg = `<div class="bg navy"></div><div class="bokeh"></div>`;
      const n = 14, x0 = 85, step = Math.round((W - 2 * x0) / (n - 1));
      let cabs = "", meas = "";
      for (let q = 0; q < n; q++) cabs += `<span style="left:${x0 + q * step}px;top:250px;bottom:420px"></span>`;
      for (let q = 0; q < n - 1; q++) meas += `<i style="left:${x0 + q * step + 6}px;width:${step - 9}px"></i>`;
      layer = `<div class="wall" id="${id}-wall"><div class="cab"><i class="trk" style="top:234px"></i>${cabs}<i class="trk" style="bottom:404px"></i></div><div class="meas" id="${id}-m">${meas}<b id="${id}-scan"></b></div></div>`;
      JS.push(`tl.fromTo("#${id}-wall",{scale:1.22,rotationY:-8,transformPerspective:1400},{scale:1.12,rotationY:6,duration:${dur},ease:"none",immediateRender:false},${s0});`);
      JS.push(`tl.fromTo("#${id}-m i",{scaleX:0,opacity:0},{scaleX:1,opacity:1,duration:0.28,stagger:0.12,ease:"power2.out",immediateRender:false},${at(s0 + 0.6)});`);
      JS.push(`tl.fromTo("#${id}-scan",{x:${x0},opacity:0},{x:${x0 + (n - 1) * step},opacity:1,duration:1.6,ease:"sine.inOut",immediateRender:false},${at(s0 + 0.6)});tl.to("#${id}-scan",{opacity:0,duration:0.3},${at(s0 + 2.2)});`);
    } else if (k?.type === "quote") {
      const rows = k.rows ?? L.rows(facts);
      bg = `<div class="bg desk"></div><div class="light"></div>`;
      layer = `<div class="sheet" id="${id}-sh"><div class="qb">${esc(brand)}</div><div class="ql">${esc(facts.company?.brandLine ?? "")}</div><div class="qr"></div><div class="qt">${esc(k.title ?? L.quote)}</div>
${rows.map((r, q) => `<div class="row" id="${id}-r${q}"><span>${esc(r.k)}</span><b>${esc(r.v)}</b></div>`).join("")}<div class="qw">${esc(facts.company?.website ?? "")}</div></div>`;
      JS.push(`tl.fromTo("#${id}-sh",{scale:0.94,rotation:-1},{scale:1.03,rotation:-3,duration:${dur},ease:"sine.inOut",immediateRender:false},${s0});`);
      rows.forEach((_, q) => JS.push(`tl.fromTo("#${id}-r${q}",{clipPath:"inset(0 100% 0 0)"},{clipPath:"inset(0 0% 0 0)",duration:0.6,ease:"power2.out",immediateRender:false},${at(s0 + 0.7 + q * 0.6)});`));
    } else if (k?.type === "warranty") {
      const ys = warrantyYears(facts), labels = k.labels ?? L.wLabels;
      const phone = String(facts.company?.phone ?? "").replace(/^\+91\s*/, "");
      bg = `<div class="bg navy"></div><div class="bokeh"></div>`;
      layer = `<div class="wbox" id="${id}-wb"><div class="wt t" id="${id}-wt">${esc(k.title ?? L.wTitle)}</div>${k.sub ? `<div class="ws t" id="${id}-ws">${esc(k.sub)}</div>` : ""}
<div class="rings${ys.length === 1 ? " one" : ""}">${ys.map((y, q) => `<div class="ring" id="${id}-g${q}"><svg viewBox="0 0 230 230"><circle cx="115" cy="115" r="104" class="rb"/><circle cx="115" cy="115" r="104" class="ra" id="${id}-a${q}"/></svg><em>${y}</em><u>${esc(k.unit ?? L.unit)}</u><s>${esc(labels[q] ?? "")}</s></div>`).join("")}</div>
<div class="wp t" id="${id}-wp">${esc(phone)}</div><div class="wf t" id="${id}-wf">${esc(k.fine ?? L.fine)}</div></div>`;
      // the title waits for the transition to finish (it showed over the fading quote sheet in the test)
      JS.push(blur(`#${id}-wt`, b.start + 0.1)); if (k.sub) JS.push(blur(`#${id}-ws`, b.start + 0.35));
      ys.forEach((_, q) => { JS.push(`tl.fromTo("#${id}-g${q}",{opacity:0,scale:0.85},{opacity:1,scale:1,duration:0.5,ease:"back.out(1.6)",immediateRender:false},${at(s0 + 0.9 + q * 0.4)});`); JS.push(`tl.fromTo("#${id}-a${q}",{strokeDashoffset:654},{strokeDashoffset:0,duration:1.1,ease:"power2.inOut",immediateRender:false},${at(s0 + 0.9 + q * 0.4)});`); });
      JS.push(blur(`#${id}-wp`, s0 + 2.2)); JS.push(blur(`#${id}-wf`, s0 + 2.5));
      JS.push(`tl.fromTo("#${id}-wb",{scale:1,rotationY:-9,transformPerspective:1600},{scale:1.08,rotationY:7,duration:${dur},ease:"none",immediateRender:false},${s0});`);
    } else {
      // depth: the subject drifts faster than its background (a camera moving through the room, not a flat slide)
      const ly = pic && b.depth !== false ? LAY[b.picture ?? k?.picture] : null, deep = ly && ly.share >= 0.04 && ly.share <= 0.8;
      /* the grill in the picture: thin cables are lost in the cutout and smeared by the fill (owner, 17 Dec 2026: "the cable
       * in image is blurred, that is bug"), so the room stays the original picture and the person moves exactly with it */
      const locked = deep && (b.depth === "locked" || b.grill || b.proof || /cable|grill|wire|\bnet\b|તાર|ગ્રીલ|ગ્રિલ/i.test(`${b.prompt ?? ""}`));
      const bgPic = deep && !locked ? shot(ly.bg, b.picture ?? k?.picture) : pic, fgPic = deep ? shot(ly.fg, b.picture ?? k?.picture) : null;
      const bw = typeof b.behind === "object" ? b.behind?.text : b.behind;
      let behind = "";
      if (bw && deep) { // one big word behind the person (the trending words-behind edit), above them by the subject's box
        /* where the picture is free of the person (drama_layers.py word_spot), sized to that space; it may tuck a little behind them */
        const sp = ly.word ?? { y: Math.max(0.1, (ly.box?.[1] ?? 0.35) - 0.1), x0: 0.05, x1: 0.95 }, room = (sp.x1 - sp.x0 + 0.04) * W; /* the whole word must read: only its edge may tuck behind the person */
        const letters = Math.max(2, String(bw).replace(/\p{Mn}/gu, "").length), em = 0.85; /* marks above or below add no width; "ો" (a spacing sign) does */
        const fsz = Math.max(120, Math.min(300, Math.round(Math.min(room, W - 120) / (letters * em)))), half = (fsz * letters * em) / 2;
        const want = sp.x1 >= 0.98 && sp.x0 > 0.02 ? W : sp.x0 <= 0.02 && sp.x1 < 0.98 ? 0 : ((sp.x0 + sp.x1) / 2) * W; /* free space at a frame edge: the word leans to that edge, away from the person */
        const cx = Math.round(Math.min(W - 60 - half, Math.max(60 + half, want))), y = Math.round(Math.max(320, sp.y * H + 0.06 * H - fsz * 0.5));
        behind = `<div class="bhw" id="${id}-bhw"><div class="behind" id="${id}-bh" style="top:${y}px;left:${cx - 700}px;width:1400px;font-size:${fsz}px">${esc(bw)}</div></div>`;
        JS.push(`tl.fromTo("#${id}-bh",{opacity:0,rotationX:-80,transformPerspective:900,transformOrigin:"50% 100%"},{opacity:1,rotationX:0,duration:0.9,ease:"back.out(1.6)",immediateRender:false},${at(b.start + 0.15)});tl.fromTo("#${id}-bh",{y:0,scale:1},{y:-60,scale:1.08,duration:${dur},ease:"none",immediateRender:false},${s0});`);
      }
      bg = `<div class="pz" id="${id}-pz"><div class="bg${b.bg ? ` ${b.bg}` : ""}" id="${id}-bg" style="${bgPic ? `background-image:url('${bgPic}')` : ""}"></div>${behind}${fgPic ? `<div class="bg" id="${id}-fg" style="background-image:url('${fgPic}')"></div>` : ""}</div>`;
      const g = (a, c) => r3(1 + (a - 1) * c);
      if (pic || b.bg) moveJs(`#${id}-bg`, fgPic && !locked ? [r3(mv[0]), r3(1 + (mv[1] - 1) * 0.85), r3(mv[2] * -0.1), r3(mv[3] * -0.1), r3(mv[4] * -0.1), r3(mv[5] * -0.1)] : mv);
      /* gentle depth: the fill behind the person only ever shows inside its soft edge */
      if (fgPic) moveJs(`#${id}-fg`, locked ? mv : [g(mv[0], 1.15), g(mv[1], 1.15), r3(mv[2] * 1.2), r3(mv[3] * 1.2), r3(mv[4] * 1.2), r3(mv[5] * 1.2)]);
      // living light: drifting rays, dust in the sun, steam from a cup ("fx"; dust and rays come by themselves on sunlit pictures)
      const fx = new Set(b.fx ?? (pic ? [...(/sun|golden|morning|window light|sunlit/i.test(b.prompt ?? "") ? ["dust"] : []), ...(/ray|streaming|sunbeam/i.test(b.prompt ?? "") ? ["rays"] : [])] : []));
      let air = ""; /* light and dust float behind the person when the picture has depth layers: never a speck on a face */
      if (fx.has("rays")) { const L = Array.isArray(b.light) ? b.light : [0.85, 0.04], o = `${r3((L[0] * 100 + 30) / 1.6)}% ${r3((L[1] * 100 + 30) / 1.6)}%`; /* the rays box is 160% of the picture, so they can turn without showing an edge */ air += `<div class="rays" id="${id}-ry" style="transform-origin:${o};background:repeating-conic-gradient(from ${L[0] < 0.5 ? 100 : 190}deg at ${o},rgba(255,226,160,0) 0deg,rgba(255,226,160,.42) 3deg,rgba(255,226,160,0) 7deg,rgba(255,226,160,0) 11deg)"></div>`; JS.push(`tl.fromTo("#${id}-ry",{rotation:-4,opacity:0.45},{rotation:5,opacity:0.85,duration:${dur},ease:"sine.inOut",immediateRender:false},${s0});`); }
      if (fx.has("dust")) {
        const R = rnd(b.i + 7); let dots = "";
        for (let q = 0; q < 28; q++) { const sz = r3(4 + R() * 7); dots += `<i id="${id}-d${q}" style="left:${Math.round(R() * W)}px;top:${Math.round(120 + R() * (H * 0.62))}px;width:${sz}px;height:${sz}px"></i>`; JS.push(`tl.fromTo("#${id}-d${q}",{x:0,y:0,opacity:${r3(0.25 + R() * 0.3)}},{x:${Math.round((R() - 0.5) * 120)},y:${-Math.round(80 + R() * 160)},opacity:${r3(0.6 + R() * 0.4)},duration:${dur},ease:"none",immediateRender:false},${s0});`); }
        air += `<div class="dust">${dots}</div>`;
      }
      if (air) bg = fgPic ? bg.replace(`<div class="bg" id="${id}-fg"`, `${air}<div class="bg" id="${id}-fg"`) : bg + air;
      if (fx.has("steam") && Array.isArray(b.steam)) {
        let wisps = "";
        for (let q = 0; q < 3; q++) { wisps += `<i id="${id}-s${q}"></i>`; for (let t = s0 + q * 0.55; t < s0 + dur - 0.4; t += 1.65) JS.push(`tl.set("#${id}-s${q}",{y:0,x:0,scale:0.6,opacity:0},${at(t)});tl.to("#${id}-s${q}",{keyframes:[{y:-70,x:${q % 2 ? 12 : -10},scale:1.1,opacity:0.32,duration:0.6},{y:-200,x:${q % 2 ? -14 : 16},scale:1.9,opacity:0,duration:1}],ease:"none"},${at(t)});`); }
        bg += `<div class="steam" style="left:${Math.round(b.steam[0] * W)}px;top:${Math.round(b.steam[1] * H)}px">${wisps}</div>`;
      }
      // an editor's jump-zoom on the answer line: a visible change inside a long shot (the references cut every 2.5–4 s;
      // the first real drama scored "only 0.9 visual changes per 10 s" with one picture per beat). "punch": false turns it off
      if (pic && b.punch !== false) {
        const bx = ly?.box, fo = bx ? `${Math.round(Math.min(85, Math.max(15, ((bx[0] + bx[2]) / 2) * 100)))}% ${Math.round(Math.min(70, Math.max(20, (bx[1] + (bx[3] - bx[1]) * 0.22) * 100)))}%` : "50% 38%";
        const cuts = b.said.slice(1).map((l) => l.start - 0.05);
        if (!cuts.length && b.dur >= 4.5) cuts.push(b.start + b.dur * 0.5);
        let last = b.start, k2 = 0;
        for (const t of cuts) { if (t - last < 1.5 || b.start + b.dur - t < 1.2) continue; const sc = k2 % 2 ? 1 : +b.punch || 1.32; JS.push(`tl.set("#${id}-pz",{scale:${sc},transformOrigin:"${fo}"},${at(t)});`); if (behind) JS.push(`tl.set("#${id}-bhw",{scale:${r3(1 / sc)},transformOrigin:"${fo}"},${at(t)});`); /* the word stays where it reads */ last = t; k2++; }
      }
    }
    if (k?.type === "cables") { // the grill drawn over the view: cables fall in one by one, then a light sheen runs across
      layer += cableRow(`${id}-cab`, k.count ?? 26);
      JS.push(`tl.fromTo("#${id}-cab span",{scaleY:0},{scaleY:1,duration:0.75,ease:"power2.out",stagger:${r3(Math.min(0.05, 1 / (k.count ?? 26)))},immediateRender:false},${at(b.start + (+k.at || 0.4))});`);
      JS.push(`tl.fromTo("#${id}-cab .trk",{opacity:0},{opacity:1,duration:0.4,immediateRender:false},${at(b.start + (+k.at || 0.4) - 0.2)});`);
      JS.push(`tl.fromTo("#${id}-cab .sheen",{xPercent:-120},{xPercent:120,duration:1.4,ease:"power2.inOut",immediateRender:false},${at(b.start + (+k.at || 0.4) + 1)});`);
    }
    const target = clip ? `#${id}-vw` : `#${id}`;
    if (b.tr === "focus") JS.push(`tl.fromTo("${clip ? target : `#${id}-bg`}",{filter:"blur(18px)"},{filter:"blur(0px)",duration:0.9,ease:"power2.out",immediateRender:false},${s0});`);
    if (["fade", "white", "zoom", "cables"].includes(b.tr) && !clip) JS.push(`tl.fromTo("#${id}",{opacity:0},{opacity:1,duration:${Math.max(0.3, Math.min(ov, 0.6))},ease:"none",immediateRender:false},${s0});`);
    const nx = P.beats[b.i + 1];
    if (nx?.tr === "zoom") JS.push(`tl.to("${clip ? target : `#${id}-bg`}",{scale:${r3(mv[1] * 1.4)},filter:"blur(8px)",duration:0.5,ease:"power2.in"},${at(nx.start - 0.5)});`);
    // the caption: a small white lead line, then the gold punch when it is said
    let cap = "";
    if (b.caption) {
      const pos = b.caption.at ?? (["gap"].includes(k?.type) ? "top" : "low"), s = b.said;
      const ta = s.length ? s[0].start : b.start + 0.3, tb = b.caption.bAt != null ? b.start + +b.caption.bAt : s.length > 1 ? s.at(-1).start : s.length ? s[0].start + (s[0].end - s[0].start) * 0.5 : b.start + 0.9;
      cap = `<div class="cap ${pos}${k?.type === "cable-print" && pos === "low" ? " side" : ""}">${b.caption.a ? `<div class="ca t" id="${id}-ca">${esc(b.caption.a)}</div>` : ""}${b.caption.b && !b.title ? `<div class="cb t" id="${id}-cb">${esc(b.caption.b)}</div>` : ""}</div>`;
      if (b.caption.a) JS.push(blur(`#${id}-ca`, Math.max(b.start + 0.05, ta - 0.1)));
      if (b.caption.b && !b.title) JS.push(blur(`#${id}-cb`, Math.max(b.start + 0.2, tb - 0.1)));
    }
    if (b.title) { // the references' shot title ("પહેલી ભેટ", "પીળી પતંગ"): it takes the gold punch's place
      const tpos = b.caption?.at === "top" ? "top" : "low";
      cap = cap ? cap.replace(/<\/div>$/, "") : `<div class="cap ${tpos}">`;
      cap += `<div class="ttl t" id="${id}-tt"><b id="${id}-tb">${esc(b.title)}</b><i class="rule" id="${id}-tr"><s></s></i><span>TOP GRILLS</span></div></div>`;
      const t0 = b.start + 0.35;
      JS.push(`tl.fromTo("#${id}-tt",{opacity:0,filter:"blur(12px)",y:24},{opacity:1,filter:"blur(0px)",y:0,duration:0.7,ease:"power2.out",immediateRender:false},${at(t0)});tl.fromTo("#${id}-tb",{letterSpacing:"22px"},{letterSpacing:"1px",duration:1.6,ease:"power3.out",immediateRender:false},${at(t0)});tl.fromTo("#${id}-tr",{scaleX:0},{scaleX:1,duration:0.9,ease:"power2.inOut",immediateRender:false},${at(t0 + 0.3)});tl.fromTo("#${id}-tb",{scale:1},{scale:1.05,duration:${r3(Math.max(1, b.dur - 0.4))},ease:"none",immediateRender:false},${at(t0)});`);
    }
    const shade = (b.caption || b.title) && (pic || clip) && k?.type !== "polaroid" ? `<div class="shade ${b.caption?.at === "top" ? "top" : "low"}"></div>` : "";
    const tag = b.tag ? `<div class="tag">${esc(b.tag)}</div>` : "";
    const vig = (pic || clip) && !b.chat && k?.type !== "polaroid" && d.grade !== false ? `<div class="vig"></div>` : ""; /* the references' dark edges */
    if (bg.includes('<div class="bokeh"></div>')) bg = bg.replace('<div class="bokeh"></div>', orbs(id, s0, dur, b.i + 31));
    sections.push(`<section id="${id}" class="clip beat" data-start="${s0}" data-duration="${dur}" data-track-index="${b.i % 2}" style="z-index:${z}">${bg}${layer}${vig}${shade}${cap}${tag}</section>`);
    if (b.i && b.tr === "flash") JS.push(`tl.fromTo("#fx-flash",{opacity:0},{opacity:0.9,duration:0.08,ease:"none",immediateRender:false},${at(b.start - 0.08)});tl.to("#fx-flash",{opacity:0,duration:0.35,ease:"power2.out"},${at(b.start)});`);
    if (b.i && b.tr === "white") JS.push(`tl.fromTo("#fx-flash",{opacity:0},{opacity:1,duration:0.3,ease:"power1.in",immediateRender:false},${at(b.start - 0.3)});tl.to("#fx-flash",{opacity:0,duration:0.4,ease:"power1.out"},${at(b.start)});`);
    if (b.i && b.tr === "cables") JS.push(`tl.fromTo("#fx-cab span",{scaleY:0,opacity:1},{scaleY:1,duration:0.4,stagger:0.012,ease:"power2.in",immediateRender:false},${at(b.start - 0.55)});tl.to("#fx-cab span",{opacity:0,duration:0.35,ease:"none"},${at(b.start + 0.05)});`);
    if (b.leak) JS.push(`tl.fromTo("#fx-leak",{opacity:0,xPercent:-40},{opacity:0.8,xPercent:30,duration:1.2,ease:"sine.inOut",immediateRender:false},${at(b.start - 0.3)});tl.to("#fx-leak",{opacity:0,duration:0.6},${at(b.start + 0.9)});`);
  });

  // the end card: logo with a light sweep, the tagline, a gold rule, the ask, phone, website, Instagram (facts.json)
  let endHtml = "";
  if (P.end) {
    const e = P.end, ov = DRAMA_TRANSITIONS[e.tr] ?? 0.6, s0 = at(e.start - ov), dur = r3(e.dur + ov), light = e.bg === "cream";
    const phone = String(facts.company?.phone ?? "").replace(/^\+91\s*/, ""), site = facts.company?.website ?? "", ig = facts.company?.instagram ?? "";
    const cardSrc = card && e.dur <= card.seconds + 0.05 ? asset(card.file) : null;
    if (cardSrc) { // the animated card is the end: it brings the logo, the tagline and the contacts; the ask goes below them
      const z = 20 + P.beats.length * 2;
      wraps.push(`<div class="vw" id="end-vw" style="z-index:${z - 1}"><video id="end-v" class="clip" src="${cardSrc}" muted playsinline data-start="${at(e.start)}" data-duration="${r3(e.dur)}" data-media-start="0" data-track-index="6"></video></div>`);
      endHtml = `<section id="end" class="clip beat endc${card.dark ? "" : " light"}" data-start="${s0}" data-duration="${dur}" data-track-index="2" style="z-index:${z}"><div class="t eask cask" id="end-ask" style="top:${Math.round(H * card.askY)}px">${esc(e.ask ?? "")}</div></section>`;
      JS.push(`tl.fromTo("#end-vw",{opacity:0},{opacity:1,duration:0.3,ease:"none",immediateRender:false},${at(e.start)});`); /* the card plays from the end's start (the white flash covers the cut) */
      if (e.tr === "white") JS.push(`tl.fromTo("#fx-flash",{opacity:0},{opacity:1,duration:0.35,ease:"power1.in",immediateRender:false},${at(e.start - 0.35)});tl.to("#fx-flash",{opacity:0,duration:0.5,ease:"power1.out"},${at(e.start)});`);
      if (e.ask) JS.push(blur("#end-ask", e.start + 0.6));
    } else {
    if (card) console.log(`drama: the end voice runs ${e.dur} s, longer than the ${card.seconds} s end card: the drawn card is used`);
    endHtml = `<section id="end" class="clip beat endc${light ? " light" : ""}" data-start="${s0}" data-duration="${dur}" data-track-index="2" style="z-index:${20 + P.beats.length * 2}"><div class="bg ${light ? "cream rays" : "navy"}"></div>${light ? "" : orbs("end", s0, dur, 97)}
<div class="ecol" id="end-col">${logo ? `<div class="elogo"><img id="end-logo" src="${logo}"><div class="shine" id="end-shine"></div></div>` : ""}<div class="t etag" id="end-tag">${esc(e.tagline ?? facts.company?.brandLine ?? "")}</div><div class="erule" id="end-rule"></div>
<div class="t eask" id="end-ask">${esc(e.ask ?? "")}</div><div class="t ephone" id="end-phone">${esc(phone)}</div><div class="t esite" id="end-site">${esc(site)}</div><div class="t eig" id="end-ig">${esc(ig)}</div></div></section>`;
    JS.push(`tl.fromTo("#end",{opacity:0},{opacity:1,duration:${Math.min(ov, 0.6) || 0.3},ease:"none",immediateRender:false},${s0});`);
    if (e.tr === "white") JS.push(`tl.fromTo("#fx-flash",{opacity:0},{opacity:1,duration:0.35,ease:"power1.in",immediateRender:false},${at(e.start - 0.35)});tl.to("#fx-flash",{opacity:0,duration:0.5,ease:"power1.out"},${at(e.start)});`);
    const ls = at(e.start + 0.15);
    if (logo) JS.push(`tl.fromTo("#end-logo",{opacity:0,scale:1.18,filter:"blur(14px)"},{opacity:1,scale:1,filter:"blur(0px)",duration:1,ease:"power3.out",immediateRender:false},${ls});tl.fromTo("#end-shine",{xPercent:-120},{xPercent:120,duration:1.2,ease:"power2.inOut",immediateRender:false},${at(ls + 0.8)});`);
    JS.push(`tl.fromTo("#end-rule",{scaleX:0},{scaleX:1,duration:0.6,ease:"power2.out",immediateRender:false},${at(ls + 0.7)});`);
    ["tag", "ask", "phone", "site", "ig"].forEach((q, j) => JS.push(blur(`#end-${q}`, ls + 0.6 + j * 0.22)));
    JS.push(`tl.fromTo("#end-col",{scale:1},{scale:1.07,duration:${dur},ease:"sine.inOut",immediateRender:false},${s0});`);
    }
  }
  // the small logo badge the reference reels keep in a corner (not on the end card)
  const bugEnd = P.end ? P.end.start : P.total, bugKind = d.bug ?? "logo";
  const bug = bugKind === "none" ? "" : `<section id="bug" class="clip" data-start="0" data-duration="${bugEnd}" data-track-index="8" style="z-index:800">${bugKind === "wordmark" ? `<div class="wm">${esc(brand)}</div>` : logo ? `<div class="bug"><img src="${logo}"></div>` : ""}</section>`;

  const css = `${faces.join("\n")}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;background:#000;overflow:hidden}
#root{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#0d141d;font-family:'D Sans','D Guj','Nirmala UI',sans-serif;-webkit-font-smoothing:antialiased}
.beat{position:absolute;inset:0;overflow:hidden}.vw{position:absolute;inset:0;overflow:hidden;opacity:0}.vw video{width:100%;height:100%;object-fit:cover}
.pz{position:absolute;inset:0;overflow:hidden}.bhw{position:absolute;inset:0}.behind{position:absolute;text-align:center;white-space:nowrap;line-height:1;font-family:'D Guj','D Sans';font-weight:800;color:#FBF7EF;letter-spacing:-2px;text-shadow:1px 1px 0 #E4DACA,2px 2px 0 #D8CCB8,3px 3px 0 #CBBDA6,4px 4px 0 #BEAF95,5px 5px 0 #B1A185,6px 7px 0 #A39377,0 24px 50px rgba(0,0,0,.38)}.rays{position:absolute;inset:-30%;mix-blend-mode:screen;filter:blur(7px);pointer-events:none;-webkit-mask-image:linear-gradient(to bottom,#000 18%,rgba(0,0,0,.55) 50%,transparent 75%);mask-image:linear-gradient(to bottom,#000 18%,rgba(0,0,0,.55) 50%,transparent 75%)}.dust{position:absolute;inset:0;pointer-events:none}.dust i{position:absolute;border-radius:50%;background:radial-gradient(circle,rgba(255,246,225,1) 0%,rgba(255,236,200,.85) 45%,rgba(255,230,180,0) 100%);box-shadow:0 0 10px 2px rgba(255,232,185,.55)}.steam{position:absolute;width:0;height:0;pointer-events:none}.steam i{position:absolute;left:-45px;top:-60px;width:90px;height:120px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,.75),rgba(255,255,255,0));filter:blur(10px)}.bg{position:absolute;inset:-4%;background-size:cover;background-position:center}
.bg.navy{background:radial-gradient(120% 70% at 50% 10%,#1b3149 0%,#0f1c2b 55%,#09111a 100%)}.bg.carbon{background:linear-gradient(180deg,#1d1e21,#111214)}
.bg.cream{background:linear-gradient(160deg,#faf6ee 0%,#efe6d6 100%)}.bg.rays::after{content:"";position:absolute;inset:0;background:repeating-conic-gradient(from 0deg at 50% 32%,rgba(255,255,255,.0) 0deg 6deg,rgba(255,255,255,.38) 6deg 9deg)}
.bg.desk{background:linear-gradient(150deg,#4a2e18 0%,#2a1a0e 60%,#1a0f08 100%)}.bg.beige{background:radial-gradient(90% 60% at 40% 40%,#e5d2b0 0%,#cdb088 70%,#b8976c 100%)}
.bg.desk::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(92deg,rgba(0,0,0,0) 0 22px,rgba(0,0,0,.08) 22px 24px,rgba(255,255,255,.02) 24px 61px);opacity:.8}
.light{position:absolute;inset:0;background:linear-gradient(118deg,rgba(255,196,120,0) 18%,rgba(255,196,120,.16) 26%,rgba(255,196,120,0) 34%,rgba(255,196,120,0) 48%,rgba(255,196,120,.13) 56%,rgba(255,196,120,0) 64%);filter:blur(14px);mix-blend-mode:screen}
.orbs{position:absolute;inset:0;overflow:hidden}.orbs i{position:absolute;border-radius:50%;background:radial-gradient(circle,rgba(240,205,120,1) 0%,rgba(233,196,106,.55) 40%,rgba(233,196,106,0) 70%)}
.bokeh{position:absolute;inset:0;background:radial-gradient(circle at 18% 22%,rgba(233,196,106,.22) 0 22px,transparent 24px),radial-gradient(circle at 78% 30%,rgba(233,196,106,.16) 0 30px,transparent 32px),radial-gradient(circle at 62% 72%,rgba(233,196,106,.14) 0 18px,transparent 20px),radial-gradient(circle at 28% 80%,rgba(233,196,106,.12) 0 26px,transparent 28px),radial-gradient(circle at 88% 86%,rgba(233,196,106,.18) 0 14px,transparent 16px);filter:blur(3px)}
.prism{position:absolute;left:-20%;top:-10%;width:140%;height:40%;transform:rotate(-28deg);background:linear-gradient(180deg,rgba(255,80,80,0),rgba(255,80,80,.12),rgba(255,210,80,.12),rgba(80,220,120,.12),rgba(80,140,255,.12),rgba(160,90,255,.1),rgba(160,90,255,0));filter:blur(18px)}
.vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 88% 72% at 50% 42%,rgba(0,0,0,0) 52%,rgba(5,7,10,.5) 100%)}.shade{position:absolute;inset:0}.shade.low{background:linear-gradient(180deg,rgba(0,0,0,0) 48%,rgba(6,9,12,.55) 66%,rgba(6,9,12,.85) 100%)}.shade.top{background:linear-gradient(180deg,rgba(6,9,12,.7) 0%,rgba(6,9,12,0) 38%)}
.cap{position:absolute;left:70px;right:70px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:14px}.cap.low{top:1330px}.cap.mid{top:900px}.cap.top{top:300px}.cap.side{left:430px;right:40px;top:1400px}
.ttl{display:flex;flex-direction:column;align-items:center;gap:12px}.ttl b{font-weight:700;font-size:96px;color:#FBF7EF;line-height:1.1;text-shadow:0 3px 24px rgba(0,0,0,.55);white-space:nowrap}.ttl .rule{display:block;position:relative;width:300px;height:2px;background:linear-gradient(90deg,transparent,${gold},transparent)}.ttl .rule s{position:absolute;left:144px;top:-5px;width:12px;height:12px;border-radius:50%;background:${gold}}.ttl span{font-family:'D Sans';font-size:22px;letter-spacing:9px;color:rgba(251,247,239,.85)}
.t{opacity:0}.ca{font-weight:500;font-size:46px;color:#F6F2EA;text-shadow:0 2px 18px rgba(0,0,0,.55);line-height:1.25}.cb{font-weight:700;font-size:60px;color:${gold};text-shadow:0 2px 20px rgba(0,0,0,.6);line-height:1.2}
.tag{position:absolute;left:70px;top:1560px;font-weight:600;font-size:16px;letter-spacing:.32em;color:rgba(246,242,234,.7)}
.cab{position:absolute;inset:0;pointer-events:none}.cab span{position:absolute;width:3px;background:linear-gradient(90deg,rgba(140,148,156,.85),rgba(246,248,250,.95) 50%,rgba(140,148,156,.85));box-shadow:0 0 5px rgba(0,0,0,.3);transform-origin:50% 0}
.cab .trk{position:absolute;left:0;right:0;height:16px;background:linear-gradient(180deg,#4a4f56,#22262b);box-shadow:0 4px 12px rgba(0,0,0,.4)}
.cab .sheen{position:absolute;inset:0;background:linear-gradient(100deg,rgba(255,255,255,0) 40%,rgba(255,248,230,.28) 50%,rgba(255,255,255,0) 60%);mix-blend-mode:screen;transform:translateX(-120%)}
.cpw{position:absolute;left:50%;top:50%;width:2800px;height:170px;margin:-85px 0 0 -1400px}.rope{position:absolute;inset:0;border-radius:85px;overflow:hidden;background:#cdd4da;box-shadow:0 40px 70px rgba(0,0,0,.55)}
.strands{position:absolute;left:-300px;right:-300px;top:0;bottom:0;background:repeating-linear-gradient(64deg,#f4f7f9 0 10px,#bcc4cb 10px 17px,#7c868e 17px 20px,#e1e7eb 20px 33px)}
.print{position:absolute;left:0;top:50%;transform:translateY(-50%);white-space:nowrap;font-family:'Courier New',monospace;font-weight:700;font-size:74px;letter-spacing:.04em;color:rgba(18,24,30,.9);-webkit-mask-image:radial-gradient(circle,#000 52%,transparent 58%);-webkit-mask-size:7px 7px}
.cpo{position:absolute;white-space:nowrap;font-family:'Courier New',monospace;font-weight:700;letter-spacing:.04em;color:rgba(20,26,34,.88);mix-blend-mode:multiply;filter:blur(.5px);-webkit-mask-image:radial-gradient(circle,#000 52%,transparent 60%)}
.gloss{position:absolute;inset:0;border-radius:85px;background:linear-gradient(180deg,rgba(255,255,255,.6) 0%,rgba(255,255,255,0) 32%,rgba(0,0,0,0) 62%,rgba(0,0,0,.38) 100%)}
.spec{position:absolute;left:90px;top:420px;color:#F6F2EA;opacity:0}.spec b{display:block;font-family:'D Serif',serif;font-weight:600;font-size:92px;line-height:1}.spec small{display:block;margin-top:12px;font-size:24px;letter-spacing:.3em;color:${gold}}
.wall{position:absolute;inset:0}.meas{position:absolute;left:0;right:0;top:960px;height:30px}
.meas i{position:absolute;top:13px;height:3px;background:${gold};box-shadow:0 0 10px rgba(233,196,106,.8);transform-origin:0 50%}.meas i::before,.meas i::after{content:"";position:absolute;top:-9px;width:3px;height:21px;background:${gold}}.meas i::before{left:0}.meas i::after{right:0}
.meas b{position:absolute;top:-21px;left:-36px;width:72px;height:72px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.95) 0%,rgba(255,236,190,.7) 25%,rgba(255,236,190,0) 65%)}
.sheet{position:absolute;left:150px;top:300px;width:780px;height:1060px;padding:80px 76px;background:linear-gradient(180deg,#f3ecdc,#e7dbc2);box-shadow:0 40px 90px rgba(0,0,0,.6);color:#2a2622}
.qb{text-align:center;font-weight:800;font-size:54px;letter-spacing:.14em}.ql{text-align:center;font-size:17px;letter-spacing:.32em;color:#8b7d68;margin-top:8px;text-transform:uppercase}.qr{height:2px;background:#cdbb98;margin:40px 0}
.qt{text-align:center;font-weight:700;font-size:46px;margin-bottom:40px}.row{display:flex;justify-content:space-between;align-items:baseline;padding:22px 4px;border-bottom:2px solid rgba(42,38,34,.16);font-size:36px}.row span{color:#6f6658}.row b{font-weight:700}
.qw{text-align:center;margin-top:60px;font-weight:600;font-size:28px;color:#6f6658}
.wbox{position:absolute;left:60px;right:60px;top:480px;text-align:center;color:#F6F2EA}.wt{font-weight:700;font-size:76px}.ws{font-weight:600;font-size:38px;color:${gold};margin-top:18px}
.rings{display:flex;justify-content:space-between;margin:80px 10px 0}.ring{position:relative;width:290px;display:flex;flex-direction:column;align-items:center;opacity:0}.ring svg{width:230px;height:230px}.rings.one{justify-content:center}.rings.one .ring{width:440px}.rings.one .ring svg{width:340px;height:340px}.rings.one .ring em{top:66px;font-size:190px}.rings.one .ring u{font-size:42px}.rings.one .ring s{font-size:38px}
.rb{fill:none;stroke:rgba(233,196,106,.22);stroke-width:3}.ra{fill:none;stroke:${gold};stroke-width:4;stroke-dasharray:654;stroke-dashoffset:654;transform:rotate(-90deg);transform-origin:115px 115px}
.ring em{position:absolute;top:44px;left:0;right:0;font-family:'D Serif',serif;font-style:normal;font-size:130px;line-height:1}.ring u{text-decoration:none;font-weight:700;font-size:34px;color:${gold};margin-top:26px}.ring s{text-decoration:none;font-weight:700;font-size:30px;margin-top:22px}
.wp{font-weight:700;font-size:56px;color:${gold};margin-top:80px;opacity:0}.wf{font-size:28px;color:rgba(246,242,234,.6);margin-top:16px;opacity:0}
.pol{position:absolute;overflow:hidden}.pol .ph{width:100%;height:100%;background-size:cover;background-position:center}.pn{position:absolute;left:0;right:0;bottom:44px;text-align:center;font-family:'D Hand','D Guj',cursive;font-weight:700;font-size:58px;color:#7a5a22;opacity:0}
.bug{position:absolute;right:56px;top:140px;width:104px;height:104px;border-radius:20px;background:rgba(250,248,242,.94);box-shadow:0 6px 18px rgba(0,0,0,.28);padding:9px}.bug img{width:100%;height:100%;object-fit:contain}
.wm{position:absolute;left:64px;top:150px;font-weight:600;font-size:22px;letter-spacing:.34em;color:rgba(246,242,234,.85);text-shadow:0 1px 8px rgba(0,0,0,.4)}
.endc .ecol{position:absolute;left:80px;right:80px;top:300px;display:flex;flex-direction:column;align-items:center;text-align:center;color:#F6F2EA}.endc.light .ecol{color:#1c2026}
.elogo{position:relative;width:520px;height:572px;overflow:hidden}.elogo img{width:100%;height:100%;object-fit:contain;opacity:0}
.shine{position:absolute;inset:0;background:linear-gradient(105deg,rgba(255,255,255,0) 35%,rgba(255,250,235,.6) 50%,rgba(255,255,255,0) 65%);mix-blend-mode:screen;transform:translateX(-120%)}
.etag{font-weight:600;font-size:24px;letter-spacing:.3em;text-transform:uppercase;margin-top:30px;color:rgba(246,242,234,.8)}.light .etag{color:#6d6457}
.erule{width:280px;height:2px;background:${gold};margin:40px 0 36px;transform:scaleX(0)}.eask{font-weight:700;font-size:46px;color:${gold}}.light .eask{color:#8a6a2e}.cask{position:absolute;left:70px;right:70px;text-align:center;text-shadow:0 2px 18px rgba(0,0,0,.45)}.light .cask{text-shadow:none}
.ephone{font-weight:700;font-size:88px;margin-top:22px;letter-spacing:.01em}.esite{font-weight:600;font-size:40px;margin-top:12px;opacity:0}.eig{font-weight:500;font-size:32px;margin-top:10px;color:rgba(246,242,234,.65)}.light .eig{color:#6d6457}
#fx-flash{position:absolute;inset:0;background:#fffaf0;opacity:0;z-index:900;pointer-events:none}
#fx-leak{position:absolute;left:-30%;top:-10%;width:160%;height:120%;opacity:0;z-index:890;pointer-events:none;background:radial-gradient(60% 45% at 50% 50%,rgba(255,190,110,.55),rgba(255,140,60,.2) 50%,rgba(255,140,60,0) 75%);mix-blend-mode:screen}
#fx-cab{z-index:880}#fx-cab span{opacity:0}`;
  const html = `<!DOCTYPE html>
<html lang="gu"><head><meta charset="UTF-8"><title>${esc(d.title ?? "drama")}</title>
<!-- built by scripts/drama.mjs from drama.json: edit drama.json, not this file -->
<style>${css}</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${P.total}" data-width="${W}" data-height="${H}" data-fps="${FPS}">
${wraps.join("\n")}
${sections.join("\n")}
${endHtml}
${bug}
<div id="fx-flash"></div><div id="fx-leak"></div>${cableRow("fx-cab", 34, 0, 0).replace('class="cab"', 'class="cab"')}
</div>
<script src="assets/gsap.min.js"></script>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${JS.join("\n")}
tl.set({}, {}, ${P.total});
window.__timelines["main"] = tl;
</script></body></html>`;
  const gsapSrc = [path.join(ROOT, "engines", "hyperframes", "node_modules", "gsap", "dist", "gsap.min.js"), path.join(ROOT, "node_modules", "gsap", "dist", "gsap.min.js"), path.join(CODE, "node_modules", "gsap", "dist", "gsap.min.js")].find((f) => fs.existsSync(f));
  if (!gsapSrc) throw new Error("gsap is missing: run `npm install` in engines/hyperframes");
  fs.copyFileSync(gsapSrc, path.join(HF, "assets", "gsap.min.js"));
  fs.writeFileSync(path.join(HF, "index.html"), html);
  return { dir: HF, plan: P, drama: d, timing };
}

// ------------------------------------------------------------------ render + sound
function hf(cwd, argv) {
  const HF_DIR = [path.join(ROOT, "engines", "hyperframes"), path.join(CODE, "engines", "hyperframes")].find((p) => fs.existsSync(path.join(p, "node_modules"))) ?? path.join(ROOT, "engines", "hyperframes");
  const BIN = path.join(HF_DIR, "node_modules", "hyperframes", "dist", "cli.js");
  const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1", HYPERFRAMES_NO_UPDATE_CHECK: "1", HYPERFRAMES_NO_AUTO_INSTALL: "1" };
  const q = (a) => (/[\s"&|<>^()]/.test(a) ? `"${String(a).replace(/"/g, '\\"')}"` : a);
  const bin = fs.existsSync(BIN) ? ["node", [BIN, ...argv]] : ["npx", ["--prefix", HF_DIR, "hyperframes", ...argv].map(q)];
  const r = spawnSync(bin[0], bin[1], { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: bin[0] === "npx", maxBuffer: 1 << 26 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  if (r.status !== 0) throw new Error(`hyperframes ${argv[0]} failed: ${out.trim().split("\n").filter((l) => /error|fail/i.test(l)).slice(-3).join(" | ") || out.trim().split("\n").slice(-3).join(" | ")}`);
  return out;
}

/** The music: drama.json "music", else the drama score (family "cinematic": piano and strings, as the five references
 *  play; music pack 4) used least lately, else a calm library track (piano / warm / acoustic). Before pack 4 the
 *  dramas kept landing on the same lo-fi track. */
export async function pickMusic(dir, d) {
  if (d.music) return [path.resolve(dir, d.music), path.join(ROOT, d.music)].find((f) => fs.existsSync(f)) ?? null;
  const lib = readJson(path.join(ROOT, "factory", "music", "library.json"), { tracks: [] }).tracks.filter((t) => fs.existsSync(path.join(ROOT, t.file)));
  const v = await import(pathToFileURL(path.join(CODE, "scripts", "variety.mjs")).href).catch(() => null);
  const use = v?.musicUse ? v.musicUse() : {};
  const fam = (t) => t.family ?? v?.musicFamily?.(t);
  const score = lib.filter((t) => fam(t) === "cinematic");
  const soft = lib.filter((t) => ["warm", "acoustic"].includes(fam(t)) || (t.mood ?? []).some((m) => /piano|emotional|tender|calm|warm/.test(m)));
  const pool = (score.length ? score : soft.length ? soft : lib).slice().sort((a, b) => (use[path.basename(a.file)] ?? 0) - (use[path.basename(b.file)] ?? 0) || (a.energy ?? 3) - (b.energy ?? 3));
  return pool.length ? path.join(ROOT, pool[0].file) : null;
}

export const SOUND = {
  voiceChain: "dynaudnorm=f=100:g=9:p=0.9:m=10,acompressor=threshold=-24dB:ratio=4:attack=5:release=120:makeup=3", /* plants drama: 5.6 → 3.1 LU */
  duck: "sidechaincompress=threshold=0.05:ratio=2.5:attack=30:release=500",
  maxLra: 3.5,
  /* the references keep the voice 12–13 dB over the music; at -7 the score sat 8 dB under (the neighbour drama, split
     with Demucs): 3 dB lower */
  musicDb: -10,
};
/** How even the finished sound is (EBU loudness range, LU): the references 1.7–2.0. */
export function loudnessRange(file) {
  const r = spawnSync("ffmpeg", ["-nostats", "-i", file, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const m = String(r.stderr ?? "").split("Summary:").pop().match(/LRA:\s*([\d.]+)\s*LU/); return m ? +m[1] : null;
}
/** Voice on top; the music ducks under it (sidechain), comes up in the gaps, drops to almost nothing on a
 *  "music": "drop" beat (the serious question) and swells on a "swell" beat (the payoff); a shimmer or whoosh on
 *  the cuts, a shine on the logo; -14 LUFS. */
export function soundtrack(dir, plan, d, musicFile, out) {
  const LIB = readJson(path.join(ROOT, "factory", "sfx", "library.json"), { roles: {} }).roles;
  const cues = [];
  plan.beats.forEach((b) => { const r = b.i ? SFX_ON[b.tr] : null; if (r) cues.push([b.start, r]); for (const s of [].concat(b.sfx ?? [])) cues.push([b.start + 0.3, s]); });
  if (plan.end) { cues.push([plan.end.start, SFX_ON[plan.end.tr] ?? "swoosh"]); cues.push([plan.end.start + 1, "shine"]); }
  const voice = path.join(dir, "voice.mp3"), hasVoice = fs.existsSync(voice);
  const ins = [], fx = [], labels = [];
  let k = 0;
  if (musicFile) {
    const need = plan.total + 0.5, mlen = probeDur(musicFile);
    if (mlen > 0 && mlen < need) ins.push("-stream_loop", "-1");
    ins.push("-i", musicFile);
    let g = "1";
    for (const b of plan.beats) if (b.music === "drop" || b.music === "swell") g = `if(between(t,${r3(b.start)},${r3(b.start + b.dur)}),${b.music === "drop" ? 0.12 : 1.9},${g})`;
    if (plan.end?.music === "swell") g = `if(between(t,${r3(plan.end.start)},${r3(plan.total)}),1.9,${g})`;
    fx.push(`[${k}:a]aresample=48000,atrim=${+d.musicStart || 0}:${r3((+d.musicStart || 0) + need)},asetpts=PTS-STARTPTS,volume=${d.musicDb ?? SOUND.musicDb}dB,volume='${g}':eval=frame,afade=t=in:d=0.8,afade=t=out:st=${r3(Math.max(0, plan.total - 2))}:d=2[${hasVoice ? "m0" : "m"}]`);
    labels.push("[m]"); k++;
  }
  if (hasVoice) {
    ins.push("-i", voice);
    /* the references' mix is dense and even (loudness range 1.7–2.0 LU; the first dramas 5.7–6.3): every line levelled
     (a slow leveller, then a compressor), and the music only steps back a few dB under the voice (-28.5 under, -24/-26 alone) */
    fx.push(`[${k}:a]aresample=48000,pan=stereo|c0=c0|c1=c0,${SOUND.voiceChain},volume=${d.voiceDb ?? 0}dB${musicFile ? ",asplit=2[vo][vsc]" : "[vo]"}`);
    if (musicFile) fx.push(`[m0][vsc]${SOUND.duck}[m]`);
    labels.push("[vo]"); k++;
  }
  const n = {};
  for (const [t, role] of cues) {
    const files = (LIB[role]?.files ?? []).map((f) => path.join(ROOT, f)).filter((f) => fs.existsSync(f));
    if (!files.length) continue;
    const f = files[(n[role] = (n[role] ?? -1) + 1) % files.length];
    ins.push("-i", f);
    fx.push(`[${k}:a]aresample=48000,pan=stereo|c0=c0|c1=c0,volume=${(LIB[role]?.peakDb ?? -12) - 2}dB,adelay=${Math.max(0, Math.round((t - 0.15) * 1000))}:all=1[s${k}]`);
    labels.push(`[s${k}]`); k++;
  }
  /* a house film's own foley (drill, cable ticks, twang, clicks) under the voices, from the moment its stretch starts */
  for (const b of plan.beats) {
    if (!b.film || +(b.filmSound ?? 0.6) <= 0) continue;
    const f = filmSegment(dir, plan, b).sound;
    if (!fs.existsSync(f)) continue;
    const t = Math.max(0, b.start - (b.i ? DRAMA_TRANSITIONS[b.tr] ?? 0 : 0));
    ins.push("-i", f);
    fx.push(`[${k}:a]aresample=48000,volume=${r3(+(b.filmSound ?? 0.6))},adelay=${Math.round(t * 1000)}:all=1[f${k}]`);
    labels.push(`[f${k}]`); k++;
  }
  /* a phone chat's own sounds (a click per letter, send, pop, ding), from the moment its clip starts playing */
  for (const b of plan.beats) {
    const f = b.chatSound && path.resolve(dir, b.chatSound);
    if (!f || !fs.existsSync(f)) continue;
    const t = Math.max(0, b.start - (b.i ? DRAMA_TRANSITIONS[b.tr] ?? 0 : 0));
    ins.push("-i", f);
    fx.push(`[${k}:a]aresample=48000,adelay=${Math.round(t * 1000)}:all=1[c${k}]`);
    labels.push(`[c${k}]`); k++;
  }
  if (!labels.length) return null;
  fx.push(`${labels.join("")}amix=inputs=${labels.length}:normalize=0:duration=longest,atrim=0:${plan.total},aresample=48000[a]`);
  const raw = out.replace(/\.wav$/, "_raw.wav");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...ins, "-filter_complex", fx.join(";"), "-map", "[a]", "-ac", "2", raw], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`sound mix failed: ${(r.stderr ?? "").trim().split("\n").pop()}`);
  loudnorm2(raw, out);
  fs.rmSync(raw, { force: true });
  return out;
}

/** Two passes: one loudnorm pass undershoots on a quiet, dynamic drama mix (the test landed at -15.7 LUFS);
 *  measure first, then set the gain and limit the peaks so the reel lands on -14 LUFS like the references. */
function loudnorm2(inp, out, I = -14, TP = -1.5, LRA = 11) {
  const base = `loudnorm=I=${I}:TP=${TP}:LRA=${LRA}`;
  const m = spawnSync("ffmpeg", ["-hide_banner", "-i", inp, "-af", `${base}:print_format=json`, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const j = (() => { try { return JSON.parse(String(m.stderr).match(/\{[^{}]*"input_i"[^{}]*\}/)[0]); } catch { return null; } })();
  // gain to the target, then a peak limiter (loudnorm's linear mode stops short when a shimmer or hit peaks high)
  const af = j && Number.isFinite(+j.input_i) ? `volume=${(I - +j.input_i).toFixed(2)}dB,alimiter=limit=${Math.pow(10, (TP - 0.5) / 20).toFixed(3)}:attack=3:release=60:level=0,aresample=48000` : `${base},aresample=48000`;
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", inp, "-af", af, "-ac", "2", out], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`loudness pass failed: ${(r.stderr ?? "").trim().split("\n").pop()}`);
}

/** How much the picture moves, measured the way the five references were (frame-to-frame change, 180×320, 15 fps;
 *  cuts are left out). */
export function dramaMotion(file) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "fps=15,scale=180:320,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const v = [...String(r.stdout ?? "").matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1]).filter((x) => x < 25).sort((a, b) => a - b);
  if (!v.length) return null;
  const median = r3(v[v.length >> 1]), strong = r3(v.filter((x) => x > 2).length / v.length);
  return { median, strong, ok: median >= DRAMA_MOTION_MIN.median && strong >= DRAMA_MOTION_MIN.strong, min: DRAMA_MOTION_MIN };
}

// ------------------------------------------------------------------ the cinema look (light and grade)
/** The references' people shots measured (2 frames a second, 270×480): brightness 0.31–0.37, 25–30 % of the frame in
 *  deep shadow, 0.4–1.5 % burnt white, warm (red over blue 0.10–0.18). The first dramas' AI shots: 0.47–0.61, 0–6 %
 *  shadow, 7–17 % burnt white: flat daylight stock photos. Every picture and clip is graded toward the references
 *  (a power curve for the mid-tones, a soft film shoulder so nothing burns white, a little warmth) and measured. */
export const DRAMA_LOOK = { bright: 0.37, minBright: 0.25, maxBright: 0.43, maxLight: 0.03, warm: 0.1, maxPower: 1.7, knee: 0.7, white: 0.84 };
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Samples a picture or a clip (up to 8 frames, 90×160) → { bright, dark, light, warm, px } (px: the sampled RGB, 0–1). */
export function lookStats(file, { frames = 8 } = {}) {
  const vid = /\.(mp4|mov|webm|mkv)$/i.test(file);
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `${vid ? "fps=1.5," : ""}scale=90:160`, "-frames:v", String(vid ? frames : 1), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 26 });
  const buf = r.stdout; if (!buf?.length) return null;
  const px = new Float32Array(buf.length); for (let q = 0; q < buf.length; q++) px[q] = buf[q] / 255;
  return { ...lookOf(px), px };
}
function lookOf(px, g = null) {
  let sb = 0, dk = 0, lt = 0, wm = 0; const n = px.length / 3;
  for (let q = 0; q < px.length; q += 3) {
    let r = px[q], gg = px[q + 1], b = px[q + 2];
    if (g) { r = toneOf(r * (1 + g.warm), g); gg = toneOf(gg, g); b = toneOf(b * (1 - g.warm), g); }
    const L = lum(r, gg, b); sb += L; if (L < 0.15) dk++; if (L > 0.85) lt++; wm += r - b;
  }
  return { bright: r3(sb / n), dark: r3(dk / n), light: r3(lt / n), warm: r3(wm / n) };
}
/** The tone curve: x^power, then a soft shoulder from the knee so pure white lands on "white" (0.84), never burnt. */
function toneOf(x, g) {
  const y = Math.pow(Math.min(Math.max(x, 0), 1), g.power), K = g.knee ?? DRAMA_LOOK.knee, M = g.white ?? DRAMA_LOOK.white;
  return y < K ? y : K + ((M - K) * (1 - Math.exp(-(y - K) / (M - K)))) / (1 - Math.exp(-(1 - K) / (M - K)));
}
/** The grade a shot needs: the power that brings its brightness to the references' (a very dark shot is lifted to
 *  minBright, never past 0.7; a bright one is brought down, never past maxPower: a heavy
 *  curve turns faces muddy, so a too-bright picture is better redrawn) and the warmth it lacks. */
export function gradeFor(st) {
  const warm = r3(Math.min(0.06, Math.max(0, (DRAMA_LOOK.warm - st.warm) * 0.8)));
  let lo = 0.85, hi = DRAMA_LOOK.maxPower;
  for (let q = 0; q < 18; q++) { const mid = (lo + hi) / 2; if (lookOf(st.px, { power: mid, warm }).bright > DRAMA_LOOK.bright) lo = mid; else hi = mid; }
  let power = r3(st.bright <= DRAMA_LOOK.bright ? 1 : (lo + hi) / 2);
  // a night shot drawn very dark (the neighbour drama: 0.16–0.20) is lifted a little toward the references' darkest (0.30)
  if (st.bright < DRAMA_LOOK.minBright) { let a = 0.7, z = 1; for (let q = 0; q < 18; q++) { const mid = (a + z) / 2; if (lookOf(st.px, { power: mid, warm }).bright < DRAMA_LOOK.minBright) z = mid; else a = mid; } power = r3((a + z) / 2); }
  return { power, warm, after: lookOf(st.px, { power, warm }) };
}
/** The same curve as an ffmpeg lut (alpha kept, so the subject layer of a picture grades like its room). */
export function gradeFilter(g) {
  const K = g.knee ?? DRAMA_LOOK.knee, M = g.white ?? DRAMA_LOOK.white, den = (1 - Math.exp(-(1 - K) / (M - K))).toFixed(6);
  const ch = (gain) => { const y = `pow(min(val*${(1 + gain).toFixed(4)}/255\,1)\,${g.power})`; return `'255*if(lt(${y}\,${K})\,${y}\,${K}+${(M - K).toFixed(4)}*(1-exp(-(${y}-${K})/${(M - K).toFixed(4)}))/${den})'`; };
  return `lutrgb=r=${ch(g.warm)}:g=${ch(0)}:b=${ch(-g.warm)}`;
}
/** Grades one beat's picture, layer or clip into graded/ (cached by the source's time and the grade); the grade of a
 *  layer is its picture's. Returns the graded file, or the source when ffmpeg fails. */
export function gradeMedia(dir, src, from = src) {
  const out = path.join(dir, "graded"), mapFile = path.join(out, "grade.json"), map = readJson(mapFile, {});
  const key = path.relative(dir, src).replace(/\\/g, "/"), base = path.relative(dir, from).replace(/\\/g, "/");
  let g = map[base]?.grade;
  if (!g || map[base].mtime !== fs.statSync(from).mtimeMs) { const st = lookStats(from); if (!st) return src; const { after, ...gg } = gradeFor(st); g = gg; map[base] = { mtime: fs.statSync(from).mtimeMs, grade: g, before: (({ px, ...x }) => x)(st), after }; }
  const vid = /\.(mp4|mov|webm|mkv)$/i.test(src), name = key.replace(/[\\/]/g, "_"), dst = path.join(out, vid ? name.replace(/\.\w+$/, ".mp4") : name.replace(/\.\w+$/, ".png"));
  const sig = `${fs.statSync(src).mtimeMs}:${g.power}:${g.warm}`;
  if (!(fs.existsSync(dst) && map[key]?.sig === sig)) {
    fs.mkdirSync(out, { recursive: true });
    const args = vid ? ["-v", "error", "-y", "-i", src, "-vf", `${gradeFilter(g)},format=yuv420p`, "-c:v", "libx264", "-crf", "15", "-preset", "medium", "-an", dst]
      : ["-v", "error", "-y", "-i", src, "-vf", `format=rgba,${gradeFilter(g)}`, dst];
    const r = spawnSync("ffmpeg", args, { encoding: "utf8" });
    if (r.status !== 0) return src;
    map[key] = { ...(map[key] ?? {}), sig };
  }
  if (key !== base) map[key] = { ...(map[key] ?? {}), sig };
  fs.writeFileSync(mapFile, JSON.stringify(map, null, 2));
  return dst;
}
/** The look of the graded shots, as the references were measured: ok when no shot is still too bright or burnt. */
export function dramaLook(dir) {
  const map = readJson(path.join(dir, "graded", "grade.json"), {});
  const shots = Object.entries(map).filter(([, v]) => v.after).map(([k, v]) => ({ shot: k, ...v.after, power: v.grade.power }));
  const bad = shots.filter((s) => s.bright > DRAMA_LOOK.maxBright || s.light > DRAMA_LOOK.maxLight);
  return { shots, ok: !bad.length, bad: bad.map((s) => s.shot), target: { bright: DRAMA_LOOK.bright, maxBright: DRAMA_LOOK.maxBright, maxLight: DRAMA_LOOK.maxLight } };
}

export async function renderDrama(dir, { draft = false, log = console.log } = {}) {
  const t0 = Date.now();
  await dramaLayers(dir, { log });
  dramaChats(dir, { log });
  dramaFilms(dir, { log });
  const { dir: HF, plan, drama: d, timing } = buildDrama(dir, { draft });
  if (!timing) log("drama: no acted voice yet (node scripts/drama.mjs voice <dir>): rendering with estimated timings and no voice");
  const silent = path.join(HF, "video.mp4");
  hf(HF, ["render", ".", "-o", silent, "--fps", draft ? "30" : "60", "--quality", draft ? "draft" : "high", "--quiet"]);
  const music = await pickMusic(dir, d);
  const wav = soundtrack(dir, plan, d, music, path.join(dir, draft ? "drama_mix_draft.wav" : "drama_mix.wav"));
  const out = path.join(dir, draft ? "drama_draft.mp4" : "drama.mp4");
  const mux = wav ? ["-v", "error", "-y", "-i", silent, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", out] : ["-v", "error", "-y", "-i", silent, "-c", "copy", out];
  const m = spawnSync("ffmpeg", mux, { encoding: "utf8" });
  if (m.status !== 0) throw new Error(`mux failed: ${(m.stderr ?? "").trim().split("\n").pop()}`);
  fs.rmSync(silent, { force: true });
  const info = { out: path.relative(ROOT, out), path: out, seconds: plan.total, beats: plan.beats.length, music: music ? path.relative(ROOT, music).replace(/\\/g, "/") : null, minutes: +((Date.now() - t0) / 60000).toFixed(1) };
  log(`drama: ${info.out} · ${info.seconds} s · ${info.beats} beats · ${info.minutes} min`);
  if (!draft && wav) { const lra = loudnessRange(wav); info.sound = { lra, ok: lra != null && lra <= SOUND.maxLra }; log(`drama: sound range ${lra} LU (the references 1.7–2.0, at most ${SOUND.maxLra})${info.sound.ok ? "" : ": UNEVEN"}`); }
  if (!draft) { const lk = dramaLook(dir); info.look = { ok: lk.ok, bad: lk.bad }; fs.writeFileSync(path.join(dir, "look.json"), JSON.stringify(lk, null, 2)); log(`drama: look ${lk.ok ? "like the references" : `TOO BRIGHT: ${lk.bad.join(", ")} (redraw in low golden light)`}`); }
  if (!draft) { const mo = dramaMotion(path.join(dir, "drama.mp4")); if (mo) { info.motion = mo; fs.writeFileSync(path.join(dir, "motion.json"), JSON.stringify(mo, null, 2)); log(`drama: motion median ${mo.median}, strong ${Math.round(mo.strong * 100)} % (the references: at least ${DRAMA_MOTION_MIN.median} and ${DRAMA_MOTION_MIN.strong * 100} %)${mo.ok ? "" : ": TOO STILL, more motion before the owner sees it"}`); } }
  return info;
}

/** Beats with a "chat" become phone chat clips (factory/CHAT.md), as long as the beat the voice gives them. */
/** A film beat's own stretch of the house film: from "in", as long as the beat is on screen (with the transitions on
 *  both sides), so it is graded on its own frames and its foley lines up. */
export function filmSegment(dir, P, b) {
  const nb = P.beats[b.i + 1], ov = b.i ? DRAMA_TRANSITIONS[b.tr] ?? 0 : 0;
  const len = r3(ov + b.dur + (nb ? DRAMA_TRANSITIONS[nb.tr] ?? 0 : 0.6) + 0.1), name = `film-${b.film}-${(+(b.in ?? 0)).toFixed(2)}-${len.toFixed(2)}`;
  return { rel: `clips/${name}.mp4`, video: path.join(dir, "clips", `${name}.mp4`), sound: path.join(dir, "clips", `${name}.wav`), len };
}
/** Cuts every film beat's stretch (and its sound) out of the house film, making the film first on a new machine. */
export function dramaFilms(dir, { log = console.log } = {}) {
  const d = readJson(path.join(dir, "drama.json"));
  if (!(d?.beats ?? []).some((b) => b.film)) return 0;
  const P = dramaPlan(d, dramaTiming(dir));
  let n = 0;
  for (const b of P.beats.filter((x) => x.film)) {
    let src = path.join(dir, "clips", `house-${b.film}.mp4`);
    if (!fs.existsSync(src)) src = path.join(dir, addHouseFilm(dir, b.film, { log }).clip);
    const seg = filmSegment(dir, P, b), a = String(+(b.in ?? 0)), when = fs.statSync(src).mtimeMs;
    const fresh = (f) => fs.existsSync(f) && fs.statSync(f).mtimeMs >= when;
    if (!fresh(seg.video)) {
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", a, "-t", String(seg.len), "-i", src, "-an", "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p", seg.video], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`beat ${b.i + 1}: cutting the film failed: ${(r.stderr ?? "").trim().split("\n").pop()}`);
    }
    if (!fresh(seg.sound)) spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", a, "-t", String(seg.len), "-i", src, "-vn", "-ar", "48000", "-ac", "2", seg.sound], { encoding: "utf8" });
    n++;
  }
  log(`drama: ${n} film beat${n === 1 ? "" : "s"} cut from the house film`);
  return n;
}

export function dramaChats(dir, { log = console.log } = {}) {
  const d = readJson(path.join(dir, "drama.json"));
  if (!(d?.beats ?? []).some((b) => b.chat)) return 0;
  const P = dramaPlan(d, dramaTiming(dir));
  /* "line": k on a message (or on "lock") = it lands when line k of the beat starts being said: the voice reads the
     message as it pops in; an own message types during the line before it. Times count from the clip's first frame. */
  const prepare = (i, spec) => {
    const b = P.beats[i], clip0 = b.start - (i ? DRAMA_TRANSITIONS[b.tr] ?? 0 : 0);
    const when = (k) => { const s = b.said[k]; return s ? r3(s.start - clip0 + 0.05) : null; };
    const messages = (spec.messages ?? []).map((m) => (m.line != null && when(m.line) != null ? { ...m, at: when(m.line) } : m));
    const lock = spec.lock && spec.lock.line != null && when(spec.lock.line) != null ? { ...spec.lock, at: when(spec.lock.line) } : spec.lock;
    return { ...spec, messages, ...(lock ? { lock } : {}) };
  };
  return chatBeats(dir, "drama.json", P.beats.map((b) => b.dur), { log, prepare });
}

export async function dramaStills(dir, { log = console.log } = {}) {
  await dramaLayers(dir, { log });
  dramaChats(dir, { log });
  dramaFilms(dir, { log });
  const { dir: HF, plan } = buildDrama(dir, { draft: true });
  const tmp = path.join(HF, "stills.mp4"), out = path.join(dir, "stills");
  hf(HF, ["render", ".", "-o", tmp, "--quality", "draft", "--fps", "15", "--quiet"]);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const times = [...plan.beats.map((b) => r3(b.start + b.dur * 0.8)), ...(plan.end ? [r3(plan.total - 0.3)] : [])];
  times.forEach((t, k) => spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-i", tmp, "-frames:v", "1", "-q:v", "3", path.join(out, `${String(k + 1).padStart(2, "0")}_${t.toFixed(1)}s.jpg`)]));
  fs.renameSync(tmp, path.join(out, "draft.mp4")); // the moving draft too: living pictures only show in motion
  log(`drama: ${times.length} stills + draft.mp4 → ${path.relative(ROOT, out)}`);
  return { stills: times.length, dir: out };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [cmd, dd] = process.argv.slice(2);
  if (cmd === "motion" && dd) { console.log(JSON.stringify(dramaMotion(path.resolve(dd)))); process.exit(0); }
  const dir = dd ? path.resolve(dd) : null;
  if (!cmd || !dir || !fs.existsSync(path.join(dir, "drama.json"))) { console.log("usage: node scripts/drama.mjs check|draw|layers|chats|films|clips|voice|build|stills|render <dir with drama.json> [--beat=N] [--redo] [--draft] [--no-listen]"); process.exit(cmd ? 1 : 0); }
  const run = {
    check: () => { const { texts, ...r } = validateDrama(readJson(path.join(dir, "drama.json")), { dir, timing: dramaTiming(dir) }); return r; },
    draw: () => dramaDraw(dir),
    layers: () => dramaLayers(dir),
    chats: () => dramaChats(dir),
    films: () => dramaFilms(dir),
    clips: () => dramaClips(dir, { only: process.argv.find((a) => /^--beat=/.test(a))?.slice(7) ?? null, redo: process.argv.includes("--redo") }),
    voice: () => dramaVoice(dir, { listen: !process.argv.includes("--no-listen") }),
    build: () => { const r = buildDrama(dir); return { built: path.relative(process.cwd(), path.join(r.dir, "index.html")), seconds: r.plan.total }; },
    stills: () => dramaStills(dir),
    render: () => renderDrama(dir, { draft: process.argv.includes("--draft") }),
  }[cmd];
  if (!run) { console.error(`unknown command ${cmd}`); process.exit(1); }
  Promise.resolve().then(run).then((r) => { console.log(JSON.stringify(r, null, 1)); if (cmd === "check" && r.errors.length) process.exit(1); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
