// Usage (from D:\AI Video): node scripts/mac_mix.mjs <reel dir>      e.g. factory/reels/2026-11-24-safety-jo-dikhti-nahi
// Builds <reel dir>/mix.wav = voice + music bed (ducked under the voice) + SFX, normalised to -14 LUFS, writes
// <reel dir>/cues.json and copies the mix to motion-as-code/audio/track.mp3 for the preview / render.
// Everything is derived from <reel dir>/spec.json + motion-as-code/data/lyrics.json (run mac_data.mjs first):
//  - music: spec.music (a file from factory/music/library.json), level from factory/settings.json audio.musicDb
//  - a transition sound at every cut, matching the scene's transition
//  - hits / pops / clicks / ticks on the cue words in each scene's params.at and on list items' `at`
// Each SFX's own peak is measured so the loudest moment lands exactly on its cue.
// Sound design on top (settings.audio.design, on by default), like a real editor's session:
//  - the voice gets a "recorded on a good mic" chain (clean low end, presence, gentle compression, de-ess, tiny room)
//  - a quiet ambience bed (room tone / air) runs under the whole reel, ducked by the voice: no dead digital silence
//  - the biggest moments get a reverse swell INTO the hit plus a sub-bass boom under it
//  - the music dips just before the main reveal and comes back on it (a "drop")
//  - whooshes travel across the stereo field, small UI sounds sit slightly left / right
//  - when a scene is too quiet, the script's *key words* get accents (at least ~4 sounds per 10 s)
//  - foley from real recordings where the words call for it: a metal clink on cable / anchor / track / steel / tight,
//    a tool sound (drill, screwer, tape measure) on fitting / drilling / step words and on the steps scene's items
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const dir = process.argv[2];
if (!dir) { console.error("Usage: node scripts/mac_mix.mjs <reel dir>"); process.exit(1); }
const spec = JSON.parse(fs.readFileSync(path.join(dir, "spec.json"), "utf8"));
const settings = fs.existsSync("factory/settings.json") ? JSON.parse(fs.readFileSync("factory/settings.json", "utf8")) : {};
const MUSIC = spec.music ?? "audio/mixkit/doc/curiosity.mp3";
// Style Clone sound profile (factory/styles/<id>/sound.json): the reference's music level, sound-effect pattern and
// beat cutting are copied as rules, never its audio
const readJsonSafe = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const PROFILE = spec.style ? readJsonSafe(path.join("factory", "styles", spec.style, "sound.json")) : null;
const DESIGN = { voicePolish: true, ambience: true, subs: true, swells: true, musicDrop: true, stereo: true, foley: true, minPerTen: 4, ambienceDb: -17, ...(settings.audio?.design ?? {}) };
const MUSIC_DB = Number.isFinite(spec.musicDb) ? spec.musicDb : // spec.musicDb: e.g. -60 when the voice recording already carries its own music
  PROFILE ? Math.max(-24, Math.min(-14, PROFILE.musicLevelDb ?? -21)) : settings.audio?.musicDb ?? -21;
// The sound for each role is picked from factory/sfx/library.json (all packs), least used in recent reels first,
// so every reel sounds different; each file is levelled to the role's peak. LEGACY = what older reels used.
const LEGACY = {
  hit: ["audio/sfx-drive/03_Grand_Hit_A.wav", -9],
  impact: ["audio/mixkit/v2/impact.mp3", -10],
  whoosh: ["audio/sfx-drive/17._Whoosh_Swoosh.wav", -14],
  swoosh: ["audio/mixkit/v2/swoosh.mp3", -12],
  riser: ["audio/sfx-drive/Cinematic_riser.mp3", -14],
  pop: ["audio/mixkit/pop.mp3", -13],
  click: ["audio/sfx-drive/Click_Digital_01.wav", -12],
  tick: ["audio/mixkit/v2/tick.mp3", -16],
  shutter: ["audio/mixkit/v2/shutter.mp3", -12],
  glitch: ["audio/mixkit/v2/glitch.mp3", -14],
};

const LIB = fs.existsSync("factory/sfx/library.json") ? JSON.parse(fs.readFileSync("factory/sfx/library.json", "utf8")).roles : {};
const reelId = path.basename(path.resolve(dir));
const fileUse = {}; // in how many recent reels each file was used
for (const d of fs.existsSync("factory/reels") ? fs.readdirSync("factory/reels").filter((x) => !x.startsWith("_") && x !== reelId) : []) {
  let c = null; try { c = JSON.parse(fs.readFileSync(path.join("factory", "reels", d, "cues.json"), "utf8")); } catch {}
  for (const f of new Set((c?.cues ?? []).map((q) => q.file ?? LEGACY[q.sfx]?.[0]).filter(Boolean))) fileUse[f] = (fileUse[f] ?? 0) + 1;
}
const hash = (str) => [...str].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7);
/** The file for a role in this reel: least used recently, ties broken by the reel id (stable for re-runs). */
function pickFile(role) {
  const files = (LIB[role]?.files ?? []).filter((f) => fs.existsSync(f));
  if (!files.length) return LEGACY[role]?.[0] ?? LEGACY.pop[0];
  const min = Math.min(...files.map((f) => fileUse[f] ?? 0));
  const best = files.filter((f) => (fileUse[f] ?? 0) === min);
  return best[hash(`${reelId}:${role}`) % best.length];
}
/** n-th file for a role (variants like "metal_2" rotate through different recordings within one reel). */
function pickFileN(role, n) {
  const files = (LIB[role]?.files ?? []).filter((f) => fs.existsSync(f));
  if (!files.length) return pickFile(role);
  const order = files.slice().sort((a, b) => (fileUse[a] ?? 0) - (fileUse[b] ?? 0) || (hash(`${reelId}:${a}`) % 997) - (hash(`${reelId}:${b}`) % 997));
  return order[n % order.length];
}
const baseRole = (k) => k.replace(/_\d+$/, "");
const TARGET_PEAK = (r) => { const role = baseRole(r); return LIB[role]?.peakDb ?? (LEGACY[role] ? LEGACY[role][1] + 3 : -12); };

// ---- timing (same rules as motion-as-code/app/src/timeline.ts and tg-kit wordAt)
const words = JSON.parse(fs.readFileSync("motion-as-code/data/lyrics.json", "utf8")).lines.flatMap((l) => l.words);
const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ""); // any script (Gujarati too)
function cueStart(cue, from) {
  const q = cue.split(/\s+/).map(bare).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    if (words[i].start < from) continue;
    if (q.every((t, j) => words[i + j] && bare(words[i + j].w) === t)) return words[i].start;
  }
  throw new Error(`cue not found: "${cue}"`);
}
const wordAt = (q, from) => {
  const w = words.find((x) => x.start >= from - 0.25 && bare(x.w) === bare(q));
  return w ? w.start : null;
};

const starts = [];
let from = 0;
spec.scenes.forEach((s, i) => {
  if (i === 0) { starts.push(0); return; }
  const w = cueStart(s.cue ?? "", from);
  starts.push(w - 0.18); from = w + 0.01;
});
const transitionFor = (i) => spec.scenes[i].transition ?? (spec.transitions?.length ? spec.transitions[i % spec.transitions.length] : "sweep");

// ---- cues: [time the sound should PEAK, sound, extra dB, priority]
const TRANSITION_SFX = { sweep: ["whoosh", 0.22], slats: ["whoosh", 0.25], iris: ["swoosh", 0.2], shutter: ["shutter", 0.15], flash: ["impact", 0.05], glitch: ["glitch", 0.08], whip: ["whoosh", 0.12], zoom: ["impact", 0.04], leak: ["swoosh", 0.3] };
const KEY_SFX = { title: ["hit", 0, 3], big: ["impact", -2, 3], slam: ["hit", -2, 3], word1: ["impact", -6, 2], word2: ["impact", -6, 2], stamp: ["impact", -4, 2],
  logo: ["shine", 0, 3], url: ["pop", 0, 2], chip: ["click", 0, 1], dim: ["click", 0, 1], phone: ["click", 0, 1], insta: ["click", 0, 1], hot: ["swoosh", 0, 1],
  myth: ["impact", -6, 2], busted: ["hit", -4, 3], fact: ["pop", 0, 2], price: ["kaching", 0, 3], win: ["impact", -4, 2], value: ["hit", -4, 3] };
const ROLE_OK = (r) => !!r && (r in LIB || r in LEGACY);
const P_TRANS = ROLE_OK(PROFILE?.sfx?.transitionSound) ? PROFILE.sfx.transitionSound : null; // the reference's cut sound
const P_ACCENT = ROLE_OK(PROFILE?.sfx?.accentSound) ? PROFILE.sfx.accentSound : null;      // its accent sound
const P_CUTS = PROFILE?.sfx?.onCutsShare ?? null;                                          // share of cuts with a sound
if (P_ACCENT) for (const k of Object.keys(KEY_SFX)) if (["hit", "impact"].includes(KEY_SFX[k][0])) KEY_SFX[k] = [P_ACCENT, KEY_SFX[k][1], KEY_SFX[k][2]];
let cutAcc = 0;
const cues = [];
spec.scenes.forEach((s, i) => {
  const t0 = starts[i], end = starts[i + 1] ?? 1e9;
  if (i > 0) {
    // like the reference: its kind of cut sound, on the same share of cuts
    cutAcc += P_CUTS === null ? 1 : Math.max(0.2, P_CUTS);
    if (cutAcc >= 1) {
      cutAcc -= 1;
      const [k, lead] = TRANSITION_SFX[transitionFor(i)] ?? ["whoosh", 0.2];
      cues.push([t0 + lead, P_TRANS ?? k, 0, 1]);
    }
  }
  const at = s.params?.at ?? {};
  for (const [key, word] of Object.entries(at)) {
    const t = wordAt(word, t0);
    if (t === null || t >= end) continue;
    if (key === "grow") cues.push([t + 0.4, "riser", -4, 1]);
    else if (KEY_SFX[key]) { const [k, db, pr] = KEY_SFX[key]; cues.push([t, k, db, pr]); }
  }
  // counting numbers: ticks between count0 and count1
  if (at.count0 && at.count1) {
    const a = wordAt(at.count0, t0), b = wordAt(at.count1, t0);
    if (a !== null && b !== null && b > a) for (let k = 0; k < 8; k++) cues.push([a + (k * (b - a)) / 8, "tick", -4, 0]);
  }
  // list items with their own cue words (cards, steps, items, tiles, photos, bubbles, milestones, lines …)
  for (const v of Object.values(s.params ?? {})) {
    if (!Array.isArray(v)) continue;
    let f = t0;
    for (const item of v) {
      if (!item || typeof item !== "object" || !item.at) continue;
      const t = wordAt(item.at, f);
      if (t === null || t >= end) continue;
      f = t + 0.01;
      cues.push([t, item.photo || item.src ? "shutter" : s.plate === "steps" ? (DESIGN.foley && (LIB.tool?.files ?? []).some((f) => fs.existsSync(f)) ? `tool_${(v.indexOf(item) % 3)}` : "click") : "pop", 0, 1]);
    }
  }
});
// de-clutter: within 0.25 s keep only the strongest sound
cues.sort((a, b) => a[0] - b[0] || b[3] - a[3]);
const kept = [];
for (const c of cues) {
  if (c[1] === "tick") { if (!kept.some((k) => k[1] !== "tick" && Math.abs(k[0] - c[0]) < 0.1)) kept.push(c); continue; } // ticks are meant to be rapid
  const near = kept.find((k) => k[1] !== "tick" && Math.abs(k[0] - c[0]) < 0.25);
  if (!near) kept.push(c); else if (c[3] > near[3]) kept.splice(kept.indexOf(near), 1, c);
}
// density like the reference (sounds per 10 s, kept between 2 and 8 so the voice always stays clear)
if (PROFILE?.sfx?.perTenSeconds) {
  const reelDur = words.at(-1)?.end ?? 30;
  const target = Math.round((Math.max(2, Math.min(8, PROFILE.sfx.perTenSeconds)) * reelDur) / 10);
  // too busy: drop the least important sounds first (ticks, then list pops), never the big moments
  while (kept.length > target * 1.25) {
    let w = -1;
    for (let i = 0; i < kept.length; i++) if (kept[i][3] < 3 && (w < 0 || kept[i][3] < kept[w][3])) w = i;
    if (w < 0) break;
    kept.splice(w, 1);
  }
  // too quiet: add accents on the script's key words (*stars*) that have no sound yet
  if (kept.length < target * 0.75) {
    const keys = words.filter((w) => w.key && !kept.some((c) => Math.abs(c[0] - w.start) < 0.4));
    for (const w of keys) { if (kept.length >= target) break; kept.push([w.start, P_ACCENT && P_ACCENT !== "riser" ? P_ACCENT : "pop", -3, 1]); }
    kept.sort((a, b) => a[0] - b[0]);
  }
}

// ---- sound design: never too quiet, and the big moments get weight
const reelDur = words.at(-1)?.end ?? 30;
if (DESIGN.minPerTen > 0) {
  const floor = Math.round((Math.min(8, DESIGN.minPerTen) * reelDur) / 10);
  if (kept.length < floor) {
    const keys = words.filter((w) => w.key && !kept.some((c) => Math.abs(c[0] - w.start) < 0.45));
    for (const w of keys) { if (kept.length >= floor) break; kept.push([w.start, P_ACCENT && P_ACCENT !== "riser" ? P_ACCENT : "pop", -4, 1]); }
    kept.sort((a, b) => a[0] - b[0]);
  }
}
// the big moments: priority-3 cues (title, slam, stamp, busted, value, price, logo …), at most one per 9 s, never in the first 1.2 s
const big = [];
for (const c of kept.filter((c) => c[3] >= 3 && c[1] !== "shine" && c[0] > 1.2)) if (!big.some((b) => Math.abs(b[0] - c[0]) < 9)) big.push(c);
if (!big.length) { const k = kept.filter((c) => c[0] > 1.2).sort((a, b) => b[3] - a[3])[0]; if (k) big.push(k); }
const ROLE_HAS = (r) => (LIB[r]?.files ?? []).some((f) => fs.existsSync(f));
for (const b of big) {
  if (DESIGN.swells && ROLE_HAS("reverse") && !kept.some((c) => c[1] === "riser" && Math.abs(c[0] - b[0]) < 1)) kept.push([b[0] - 0.02, "reverse", -3, 2]);
  if (DESIGN.subs && ROLE_HAS("sub")) kept.push([b[0] + 0.01, "sub", -5, 2]);
}
// foley on the words that name the hardware or the work (key words and cue words): at most 6, 4 s apart, 3 recordings rotating
if (DESIGN.foley) {
  const METAL = /^(cable|cables|wire|wires|anchor|anchors|track|tracks|steel|ss316|ss304|metal|aluminium|aluminum|lock|tight|mazboot|strength|grill|grills|bolt|bolts)$/;
  const TOOL = /^(fitting|fit|install|installation|drill|drilling|screw|screws|naap|measure|measurement|lagta|lagti|lagate|lagaya|baithta|kasa|kasi)$/;
  const cueWords = new Set(spec.scenes.flatMap((sc) => [...Object.values(sc.params?.at ?? {}), ...Object.values(sc.params ?? {}).filter(Array.isArray).flat().map((it) => it?.at)]).filter((x) => typeof x === "string").flatMap((x) => x.split(/\s+/).map(bare)));
  let last = -9, nFoley = 0;
  const variant = { metal: 0, tool: 1 }; // tool starts at 1: the steps scene already uses the first one
  for (const w of words) {
    const b = bare(w.w);
    const role = METAL.test(b) ? "metal" : TOOL.test(b) ? "tool" : null;
    if (!role || !(w.key || cueWords.has(b)) || w.start - last < 4 || nFoley >= 6 || !ROLE_HAS(role)) continue;
    if (kept.some((c) => /^(metal|tool)/.test(c[1]) && Math.abs(c[0] - w.start) < 1.5)) continue;
    kept.push([w.start + 0.02, `${role}_${variant[role]++ % 3}`, -4, 1]); last = w.start; nFoley++;
  }
}
kept.sort((a, b) => a[0] - b[0]);
// the main reveal = the biggest moment after the first third: the music dips 0.7 s before it and comes back on it
const reveal = big.find((b) => b[0] > reelDur * 0.3) ?? null;

// ---- mix
function pcm(file) {
  const out = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"], { maxBuffer: 1 << 28 }).stdout;
  return new Int16Array(out.buffer, out.byteOffset, out.byteLength >> 1);
}
const used = [...new Set(kept.map((c) => c[1]))];
const S = {}, peak = {};
for (const k of used) {
  const vm = k.match(/^(.*)_(\d+)$/);
  const file = vm ? pickFileN(vm[1], Number(vm[2])) : pickFile(k);
  const s = pcm(file); let m = 0, at = 0;
  for (let i = 0; i < s.length; i++) if (Math.abs(s[i]) > m) { m = Math.abs(s[i]); at = i; }
  peak[k] = at / 8000;
  const peakDb = m > 0 ? 20 * Math.log10(m / 32768) : -20;
  S[k] = [file, +(TARGET_PEAK(k) - peakDb).toFixed(1), s.length / 8000]; // gain that brings this file's peak to the role's level; length
}
const voice = fs.existsSync(path.join(dir, "voice.mp3")) ? path.join(dir, "voice.mp3") : path.join(dir, "voice.wav");
const dur = +spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", voice]).stdout.toString();
const total = dur + 1.2;
// beat cutting like the reference: start the music at the point where its beats land on our scene cuts
let musicStart = 0, cutsOnBeat = null;
const track = (readJsonSafe("factory/music/library.json")?.tracks ?? []).find((t) => t.file === MUSIC);
if (PROFILE?.beatSync && track?.sound?.bpm) {
  const period = 60 / track.sound.bpm, phase = track.sound.beatPhase ?? 0, cutsT = starts.slice(1).map((x) => x + 0.18);
  const hits = (o) => cutsT.filter((t) => { const d = ((((t + o - phase) % period) + period) % period); return Math.min(d, period - d) < 0.08; }).length;
  let best = -1;
  for (let o = 0; o < period; o += 0.01) { const h = hits(o); if (h > best) { best = h; musicStart = +o.toFixed(2); } }
  cutsOnBeat = `${best}/${cutsT.length}`;
}
// the music loops: a track shorter than the reel would otherwise stop mid-reel (clip_render.mjs loops it too)
const args = ["-v", "error", "-y", "-i", voice, "-stream_loop", "-1", "-i", MUSIC];
for (const k of used) args.push("-i", S[k][0]);
// real ambience recordings (levelled to -20 LUFS) sit at DESIGN.ambienceDb; the synthetic room tone is the fallback
const AMB_REAL = DESIGN.ambience && ROLE_HAS("ambience");
const AMB = AMB_REAL ? pickFile("ambience") : DESIGN.ambience && ROLE_HAS("roomtone") ? pickFile("roomtone") : null;
const ambIdx = AMB ? used.length + 2 : -1;
if (AMB) args.push("-stream_loop", "-1", "-i", AMB);
// voice: as if recorded on a good microphone in a treated room (not the dry, too-perfect TTS sound)
const VOICE_CHAIN = DESIGN.voicePolish
  ? "highpass=f=80,equalizer=f=220:t=q:w=1.1:g=-2,equalizer=f=3400:t=q:w=1.3:g=2.2,equalizer=f=10500:t=q:w=1:g=-1.2,acompressor=threshold=0.09:ratio=2.8:attack=6:release=140:makeup=1.5,deesser=i=0.35,aecho=0.85:0.6:13|21:0.07|0.045,"
  : "";
const dropExpr = DESIGN.musicDrop && reveal ? `,volume='if(between(t,${(reveal[0] - 0.7).toFixed(2)},${reveal[0].toFixed(2)}),0.35,1)':eval=frame` : "";
const fx = [
  `[0:a]aresample=48000,${VOICE_CHAIN}pan=stereo|c0=c0|c1=c0,apad=pad_dur=1.2[v]`,
  AMB ? `[v]asplit=3[vmix][vkey][vkey2]` : `[v]asplit=2[vmix][vkey]`,
  `[1:a]aresample=48000,atrim=${musicStart}:${(musicStart + total).toFixed(3)},asetpts=PTS-STARTPTS,volume=${MUSIC_DB}dB${dropExpr},afade=t=in:d=0.8,afade=t=out:st=${Math.max(0, total - 2.5)}:d=2.5[m0]`,
  `[m0][vkey]sidechaincompress=threshold=0.04:ratio=4:attack=20:release=400[m]`,
];
const counts = {};
for (const c of kept) counts[c[1]] = (counts[c[1]] ?? 0) + 1;
for (const k of used) { const idx = used.indexOf(k) + 2, n = counts[k]; fx.push(`[${idx}:a]asplit=${n}${Array.from({ length: n }, (_, j) => `[${k}${j}]`).join("")}`); }
const nextIdx = {};
const labels = ["[vmix]", "[m]"];
if (AMB) {
  // the bed sits ~26 dB under the voice peak and ducks further while someone speaks; fades in and out with the reel
  fx.push(`[${ambIdx}:a]aresample=48000,pan=stereo|c0=c0|c1=c0,atrim=0:${total.toFixed(3)},asetpts=PTS-STARTPTS,volume=${AMB_REAL ? DESIGN.ambienceDb : (TARGET_PEAK("roomtone") + 9).toFixed(1)}dB,afade=t=in:d=1.2,afade=t=out:st=${Math.max(0, total - 1.5)}:d=1.5[a0]`);
  fx.push(`[a0][vkey2]sidechaincompress=threshold=0.05:ratio=3:attack=40:release=600[amb]`);
  labels.push("[amb]");
}
kept.forEach(([t, k, db], i) => {
  const j = (nextIdx[k] = (nextIdx[k] ?? -1) + 1);
  const start = Math.max(0, t - peak[k]);
  // stereo: whooshes travel across (direction alternates per cut), small UI sounds sit a little left or right, hits / subs stay centred
  let pan = "pan=stereo|c0=c0|c1=c0";
  if (DESIGN.stereo && ["whoosh", "swoosh", "reverse"].includes(k)) {
    const d = Math.max(0.3, Math.min(1.2, (S[k][2] ?? 0.6))), lr = i % 2 ? 1 : -1;
    pan += `,aeval=exprs='val(0)*(0.55-${0.45 * lr}*(2*min(t/${d.toFixed(2)},1)-1))|val(1)*(0.55+${0.45 * lr}*(2*min(t/${d.toFixed(2)},1)-1))':c=stereo`;
  } else if (DESIGN.stereo && ["pop", "click", "tick", "shutter", "metal", "tool"].includes(baseRole(k))) {
    const x = ((Math.imul(i + 1, 2654435761) >>> 0) % 1000) / 1000 * 0.5 - 0.25; // -0.25 … 0.25
    pan = `pan=stereo|c0=${(1 - x).toFixed(2)}*c0|c1=${(1 + x).toFixed(2)}*c0`;
  }
  const trim = ["metal", "tool"].includes(baseRole(k)) ? `atrim=0:${(peak[k] + 0.9).toFixed(2)},afade=t=out:st=${(peak[k] + 0.55).toFixed(2)}:d=0.35,` : "";
  fx.push(`[${k}${j}]aresample=48000,${trim}${pan},volume=${S[k][1] + db}dB,adelay=${Math.round(start * 1000)}:all=1[s${i}]`);
  labels.push(`[s${i}]`);
});
fx.push(`${labels.join("")}amix=inputs=${labels.length}:normalize=0:duration=longest,atrim=0:${total},acompressor=threshold=0.25:ratio=2:attack=10:release=200,alimiter=limit=0.5:attack=4:release=80:level=false,loudnorm=I=${settings.audio?.targetLufs ?? -14}:TP=-1.5:LRA=11,alimiter=limit=0.84:attack=2:release=50:level=false,aresample=48000[out]`);
args.push("-filter_complex", fx.join(";"), "-map", "[out]", "-c:a", "pcm_s16le", path.join(dir, "mix.wav"));
const r = spawnSync("ffmpeg", args, { stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);
// the engine renders whatever track.mp3 holds: if this copy fails, stop (else the last reel's sound would be used)
const r2 = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(dir, "mix.wav"), "-c:a", "libmp3lame", "-b:a", "320k", "motion-as-code/audio/track.mp3"], { stdio: "inherit" });
if (r2.status !== 0) { console.error("could not write motion-as-code/audio/track.mp3"); process.exit(r2.status ?? 1); }
fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify({ design: { ...DESIGN, ambience: AMB, bigMoments: big.map((b) => +b[0].toFixed(2)), musicDropAt: reveal ? +reveal[0].toFixed(2) : null }, music: MUSIC, musicDb: MUSIC_DB, musicStart, cutsOnBeat, soundProfile: spec.style && PROFILE ? spec.style : null, sounds: Object.fromEntries(used.map((k) => [k, S[k][0]])), cues: kept.map(([t, k, db]) => ({ t: +t.toFixed(3), sfx: baseRole(k), file: S[k][0], db })) }, null, 1));
console.log(`mix.wav: ${total.toFixed(2)} s, music ${path.basename(MUSIC)} at ${MUSIC_DB} dB${PROFILE ? ` (sound profile of ${spec.style}${cutsOnBeat ? `, music from ${musicStart}s: ${cutsOnBeat} cuts on the beat` : ""})` : ""}, ${kept.length} SFX cues (${(kept.length / reelDur * 10).toFixed(1)} per 10 s; ${big.length} big moment(s)${AMB ? `, ambience ${path.basename(AMB)}` : ""}${reveal ? `, music drop at ${reveal[0].toFixed(1)}s` : ""}${DESIGN.voicePolish ? ", voice polished" : ""}) (${used.map((k) => `${k}=${path.basename(S[k][0])}`).join(", ")}) → motion-as-code/audio/track.mp3`);
