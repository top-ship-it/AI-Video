#!/usr/bin/env node
// Reel scorecard: a viewer's-eye score out of 5 for a finished reel, in the shape of a Creedom reel analysis
// (timeline sections scored /5 with times, diagnostics, overall score + label, the ONE thing to fix first,
// and the change since the last render). It judges retention, the thing the other checks don't:
//   Hook  (0–3 s)   does the first second move, does the voice start at once, does the first line promise a payoff
//                   (a number or a *key word*) instead of a generic opener ("Kya aap…", "Hello", "In this video")?
//   Body            does any scene drag (> 7 s), does the voice stop for > 1.5 s, does the picture freeze?
//   Close (outro)   is the end card silent (the voice stopped long before the end), does the last line ask the
//                   viewer something they can answer in a comment?
// Built from what Creedom flagged on @topgrillsindia's reels (11 Dec 2026): a generic opening question (hook 3/5) and a
// silent contact card at the end (close 2/5). These are the factory's own rules, not Creedom's formula.
//
//   node factory/scorecard.mjs <reel id | reel folder> [--video file.mp4]   → writes <reel>/scorecard.json, prints it
// run.mjs calls scoreReel() at the end of the export stage and scriptHints() inside `validate`.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HOOK_S = 3;            // viewers decide to stay or scroll in the first ~3 s
const LONG_SCENE_S = 7;      // a scene that holds longer than this drags
const VOICE_GAP_S = 1.5;     // a pause longer than this in the middle loses people
const SILENT_TAIL_S = 2.5;   // the voice may stop this long before the end (logo sting), not more
const WEIGHTS = { Hook: 0.35, Body: 0.3, Close: 0.2, diagnostics: 0.15 };

const readJson = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fb; } };
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;
const clamp = (x) => Math.max(1, Math.min(5, Math.round(x * 2) / 2));
const overlap = (spans, a, b) => spans.reduce((n, s) => n + Math.max(0, Math.min(s.end, b) - Math.max(s.start, a)), 0);

// ------------------------------------------------------------------ words of the script
// generic openers: a question everyone asks, a greeting, "in this video" — they don't say why to keep watching
const GENERIC_OPENER = /^(are you|do you|did you|have you|want to|kya aap|kya aapko|kya tum|kya aapne|hello|hi\b|hey\b|namaste|namaskar|welcome|dosto|in this video|is video mein|aaj hum|aaj ke|શું તમે|શું આપ|નમસ્તે|નમસ્કાર|મિત્રો|આજે આપણે)/i;
// an ask the viewer can answer in a comment (best) …
const COMMENT_ASK = /\?|comment|kament|batao|bataiye|bataye|likho|likhiye|reply|tell us|dm\b|કોમેન્ટ|જણાવો|કહો|લખો/i;
// … or at least an action (fine, but a question gets more replies and more reach)
const ACTION_ASK = /call|phone|whatsapp|visit|follow|save|share|message|contact|website|dot in|કૉલ|કોલ|ફોન|વોટ્સએપ|સંપર્ક|ફોલો/i;
const NUMBER = /[0-9૦-૯०-९]|\b(ek|do|teen|chaar|char|paanch|panch|chhe|saat|aath|nau|das|bees|tees|chaalis|pachaas|sau|hazaar|hazar|lakh|crore|point|percent|guna|one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand)\b|એક|બે|ત્રણ|ચાર|પાંચ|સાત|આઠ|નવ|દસ|વીસ|ત્રીસ|સો|હજાર|લાખ|ટકા/i;

/** Voice lines of script.md (raw: [tags] removed, *stars* kept). */
export function voiceLines(scriptMd) {
  const voice = scriptMd.split(/^## Voice\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  return voice.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => l.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim()).filter((l) => l.replace(/\*/g, "").trim());
}

/** Before the voice and render: what the words alone already tell about the hook and the close. → [warning] */
export function scriptHints(scriptMd, { wps = 2.2 } = {}) {
  const lines = voiceLines(scriptMd), out = [];
  if (!lines.length) return out;
  const plain = (s) => s.replace(/\*/g, "").trim();
  const words = lines.join(" ").split(" ").filter(Boolean);
  const hookWords = words.slice(0, Math.max(5, Math.round(HOOK_S * wps)));
  const hook = plain(hookWords.join(" "));
  const specific = (l) => NUMBER.test(plain(l)) || l.includes("*"); // "Kya aapki balcony *chaar sau tees* kgf …?" is fine
  if (GENERIC_OPENER.test(plain(lines[0])) && !specific(lines[0]))
    out.push(`hook: the first line opens with a generic opener ("${plain(lines[0]).slice(0, 50)}"): open with the payoff instead, a number, price or result (e.g. "Do point paanch mm steel, hazaar meter rolls")`);
  else if (!NUMBER.test(hook) && !hookWords.some((w) => w.includes("*")))
    out.push(`hook: the first ~${HOOK_S} s ("${hook.slice(0, 60)}") have no number and no *key word*: say the payoff in the first sentence`);
  const last = plain(lines.at(-1));
  if (!COMMENT_ASK.test(last))
    out.push(ACTION_ASK.test(last)
      ? `close: the last line only asks for a call / visit ("${last.slice(0, 50)}"): end on one question viewers can answer in a comment (e.g. "Aapka shehar comment karo, rate bhejenge")`
      : `close: the last line asks the viewer nothing ("${last.slice(0, 50)}"): end on one question viewers can answer in a comment`);
  return out;
}

// ------------------------------------------------------------------ measuring the real video
function words(dir) {
  const al = readJson(path.join(dir, "alignment.json"), null);
  if (!al) return null;
  if (al.words) return al.words.filter((w) => String(w.text ?? "").replace(/\*/g, "").trim()).map((w) => ({ text: w.text, start: +w.start, end: +w.end }));
  if (!al.characters) return null;
  const out = []; let cur = "", s = 0, e = 0, inTag = false; // same as scripts/mac_data.mjs
  al.characters.forEach((ch, i) => {
    if (ch === "[") { inTag = true; return; }
    if (inTag) { if (ch === "]") inTag = false; return; }
    if (/\s/.test(ch)) { if (cur) out.push({ text: cur, start: s, end: e }); cur = ""; return; }
    if (!cur) s = al.character_start_times_seconds[i];
    cur += ch; e = al.character_end_times_seconds[i];
  });
  if (cur) out.push({ text: cur, start: s, end: e });
  return out;
}

function measure(file) {
  const pr = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file], { encoding: "utf8" });
  let j = {}; try { j = JSON.parse(pr.stdout); } catch { /* no streams: reported below */ }
  const v = (j.streams ?? []).find((s) => s.codec_type === "video"), a = (j.streams ?? []).find((s) => s.codec_type === "audio");
  if (!v) throw new Error(`${path.basename(file)} has no video stream`);
  const duration = +(+(j.format?.duration ?? 0)).toFixed(2);
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file,
    "-vf", "blackdetect=d=0.3:pix_th=0.06,freezedetect=n=0.002:d=1.2,select='gt(scene,0.15)',showinfo",
    ...(a ? ["-af", "ebur128=framelog=quiet"] : []), "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 27 });
  const err = r.stderr || "";
  const black = [...err.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => ({ start: +m[1], end: +m[2] }));
  const fs0 = [...err.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]), fe = [...err.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => +m[1]);
  const freezes = fs0.map((s, i) => ({ start: s, end: fe[i] ?? duration }));
  const cuts = [...err.matchAll(/showinfo.*?pts_time:([\d.]+)/g)].map((m) => +m[1]);
  const lufs = +(err.match(/Integrated loudness:\s*[\r\n]+\s*I:\s*(-?[\d.]+) LUFS/)?.[1] ?? NaN);
  return { width: v.width, height: v.height, duration, audio: !!a, black, freezes, cuts, lufs: Number.isFinite(lufs) ? lufs : null };
}

// ------------------------------------------------------------------ the scorecard
/**
 * Score a finished reel folder. → the scorecard (also written to <dir>/scorecard.json).
 * opts: { video, targetLufs }
 */
export function scoreReel(dir, opts = {}) {
  const meta = readJson(path.join(dir, "meta.json"), {});
  const video = opts.video ?? ["instagram.mp4", "master.mp4"].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  if (!video || !fs.existsSync(video)) throw new Error("no instagram.mp4 or master.mp4 to score");
  const m = measure(video), D = m.duration || meta.durationSec || 1;
  const script = fs.existsSync(path.join(dir, "script.md")) ? fs.readFileSync(path.join(dir, "script.md"), "utf8") : "";
  const lines = voiceLines(script), W = words(dir);
  const scenes = (meta.scenes ?? []).filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end));
  const hookEnd = Math.min(HOOK_S, D / 3);
  const outro = scenes.findLast?.((s) => s.plate === "outro") ?? [...scenes].reverse().find((s) => s.plate === "outro");
  // never past the end: a very short video would otherwise get a negative close and false "still end card" notes
  const closeStart = Math.min(D, Math.max(hookEnd + 1, outro && outro.start < D - 1 ? Math.min(outro.start, D - 3) : D - Math.max(5, 0.15 * D)));
  const plain = (s) => String(s).replace(/\*/g, "").trim();
  const sections = [];
  const add = (name, a, b, s, why, act) => sections.push({ name, start: fmt(a), end: fmt(b), s, why, act });

  // ---- Hook
  { let s = 5; const why = [], act = [];
    if (overlap(m.freezes, 0, hookEnd) > 0.5 * hookEnd) { s -= 1.5; why.push(`the picture stands still for most of 0:00–${fmt(hookEnd)}`); act.push("start on movement: a slam, a zoom or the hero shot on frame 1"); }
    if (m.black.some((x) => x.start < 0.1 && x.end > 0.4)) { s -= 1; why.push(`it opens on ${(m.black[0].end).toFixed(1)} s of black`); act.push("no fade-in from black: the first frame must already show something"); }
    if (W?.length) {
      if (W[0].start > 0.8) { s -= 0.5; why.push(`the voice starts only at ${W[0].start.toFixed(1)} s`); act.push("start the voice within the first half second"); }
      const hookTxt = W.filter((w) => w.start < hookEnd).map((w) => plain(w.text)).join(" ");
      const first = lines[0] ? plain(lines[0]) : hookTxt;
      if (GENERIC_OPENER.test(first) && !NUMBER.test(first) && !(lines[0] ?? "").includes("*")) { s -= 1.5; why.push(`the first line is a generic opener ("${first.slice(0, 50)}")`); act.push("open with the payoff: a number, price or result"); }
      else if (!NUMBER.test(hookTxt) && !(lines[0] ?? "").includes("*")) { s -= 0.5; why.push(`no number or key word in the first ${fmt(hookEnd)} ("${hookTxt.slice(0, 50)}")`); act.push("put a concrete number or result in the first sentence"); }
    }
    add("Hook", 0, hookEnd, s, why, act); }

  // ---- Body
  { let s = 5; const why = [], act = [];
    const inBody = (a, b) => (a + b) / 2 >= hookEnd && (a + b) / 2 < closeStart;
    const long = scenes.filter((x) => x.plate !== "outro" && inBody(x.start, x.end) && x.end - x.start > LONG_SCENE_S);
    if (long.length) { s -= Math.min(1.5, 0.5 * long.length); why.push(`${long.map((x) => `${x.plate} holds ${(x.end - x.start).toFixed(1)} s (${fmt(x.start)})`).join(", ")}`); act.push(`split scenes longer than ${LONG_SCENE_S} s or add a sync point (\`at\`) every 2–3 s`); }
    if (W?.length > 1) {
      const gaps = [];
      for (let i = 1; i < W.length; i++) if (W[i].start - W[i - 1].end > VOICE_GAP_S && inBody(W[i - 1].end, W[i].start)) gaps.push({ start: W[i - 1].end, end: W[i].start });
      if (gaps.length) { s -= Math.min(1.5, 0.5 * gaps.length); why.push(`the voice pauses ${gaps.map((g) => `${(g.end - g.start).toFixed(1)} s at ${fmt(g.start)}`).join(", ")}`); act.push("tighten pauses longer than 1.5 s (or fill them with a hit + motion)"); }
    }
    const fr = m.freezes.filter((x) => inBody(x.start, x.end) && x.end - x.start > 2.4);
    if (fr.length) { s -= Math.min(1.5, 0.5 * fr.length); why.push(`the picture stands still at ${fr.map((x) => `${fmt(x.start)}–${fmt(x.end)}`).join(", ")}`); act.push("keep something moving in every shot (camera drift, counter, text build)"); }
    const bl = m.black.filter((x) => inBody(x.start, x.end) && x.end - x.start >= 0.6);
    if (bl.length) { s -= 1; why.push(`black frames at ${bl.map((x) => fmt(x.start)).join(", ")}`); act.push("remove black gaps between scenes"); }
    const rate = m.cuts.filter((c) => c >= hookEnd && c < closeStart).length / Math.max(1, closeStart - hookEnd) * 10;
    if (rate < 1 && !scenes.length) { s -= 1; why.push(`only ${rate.toFixed(1)} visual changes per 10 s`); act.push("change the picture every 2–4 s"); }
    add("Body", hookEnd, closeStart, s, why, act); }

  // ---- Close
  let silentTail = null;
  { let s = 5; const why = [], act = [];
    if (W?.length) {
      silentTail = +(D - W.at(-1).end).toFixed(1);
      if (silentTail > SILENT_TAIL_S) { s -= 1.5; why.push(`the voice stops at ${fmt(W.at(-1).end)}: the last ${silentTail} s (the end card) are silent`); act.push("keep talking over the end card: say the ask while the contact details are on screen"); }
    }
    const last = lines.length ? plain(lines.at(-1)) : "";
    if (last) {
      if (!COMMENT_ASK.test(last)) {
        if (ACTION_ASK.test(last)) { s -= 0.5; why.push(`the last line asks for a call / visit, not a comment ("${last.slice(0, 50)}")`); }
        else { s -= 1.5; why.push(`the last line asks the viewer nothing ("${last.slice(0, 50)}")`); }
        act.push('end on one question viewers can answer in a comment (e.g. "Aapka shehar comment karo, rate bhejenge")');
      }
    }
    if (overlap(m.freezes, closeStart, D) > 0.6 * (D - closeStart)) { s -= 1; why.push("the end card is a still picture"); act.push("animate the end card (logo build, contact lines in on the voice)"); }
    add("Close", closeStart, D, s, why, act); }

  const timeline = sections.map((x) => {
    const score = clamp(x.s);
    return { name: x.name, start: x.start, end: x.end, score, max_score: 5, status: score >= 4 ? "good" : score >= 3 ? "keep" : "improve",
      summary: x.why.join("; ") || "nothing to fix", action: [...new Set(x.act)].join("; ") };
  });
  const sec = Object.fromEntries(timeline.map((x) => [x.name, x.score]));

  // ---- diagnostics
  const sceneLens = scenes.filter((x) => x.plate !== "outro").map((x) => x.end - x.start);
  const avgScene = sceneLens.length ? sceneLens.reduce((a, b) => a + b, 0) / sceneLens.length : null;
  const pacing = 5 - (avgScene && avgScene > 6 ? 1 : 0) - (sec.Body < 4 ? (4 - sec.Body) * 0.5 : 0);
  const frozen = overlap(m.freezes, 0, D) / D;
  const visuals = 5 - (m.width !== 1080 || m.height !== 1920 ? 1.5 : 0) - (frozen > 0.35 ? 2 : frozen > 0.2 ? 1 : 0) - (m.black.some((x) => x.end - x.start >= 0.6 && x.start > 0.1) ? 1 : 0);
  const target = opts.targetLufs ?? -14;
  const audio = !m.audio ? 1 : 5 - (m.lufs !== null && Math.abs(m.lufs - target) > 3 ? 1 : m.lufs !== null && Math.abs(m.lufs - target) > 1.5 ? 0.5 : 0) - (silentTail && silentTail > SILENT_TAIL_S ? 0.5 : 0);
  const diagnostics = [["Pacing", pacing], ["Hook", sec.Hook], ["Ending", sec.Close], ["Visuals", visuals], ["Audio", audio]].map(([parameter, v]) => ({ parameter, score: clamp(v), max_score: 5 }));
  const diagAvg = diagnostics.reduce((a, d) => a + d.score, 0) / diagnostics.length;
  const overall = +(WEIGHTS.Hook * sec.Hook + WEIGHTS.Body * sec.Body + WEIGHTS.Close * sec.Close + WEIGHTS.diagnostics * diagAvg).toFixed(1);
  const label = overall >= 4.2 ? "Great" : overall >= 3.3 ? "Good" : overall >= 2.5 ? "Needs work" : "Weak";
  const worst = [...timeline].sort((a, b) => a.score - b.score || ["Close", "Hook", "Body"].indexOf(a.name) - ["Close", "Hook", "Body"].indexOf(b.name))[0];
  const verdict = worst.score >= 4.5 ? "Nothing important to fix." : `Fix the ${worst.name.toLowerCase()} first (${worst.start}–${worst.end}): it scored ${worst.score}/5. ${(worst.action || worst.summary).replace(/^./, (c) => c.toUpperCase())}.`;

  // ---- versions: compare with the last scorecard of this reel
  const file = path.join(dir, "scorecard.json"), prev = readJson(file, null);
  let version = 1, version_comparison = null;
  const history = prev ? [...(prev.history ?? []), { at: prev.at, overall: prev.overall_score, sections: Object.fromEntries((prev.timeline ?? []).map((x) => [x.name, x.score])) }].slice(-10) : [];
  if (prev && prev.videoMtime !== Math.round(fs.statSync(video).mtimeMs)) {
    version = (prev.version ?? 1) + 1;
    const old = Object.fromEntries((prev.timeline ?? []).map((x) => [x.name, x.score]));
    for (const t of timeline) if (t.name in old) t.improved_from_previous = t.score > old[t.name] ? true : t.score < old[t.name] ? false : null;
    version_comparison = { overall: `${prev.overall_score} → ${overall}`, sections: timeline.filter((t) => t.name in old).map((t) => `${t.name} ${old[t.name]} → ${t.score}`) };
  } else if (prev) { version = prev.version ?? 1; version_comparison = prev.version_comparison ?? null; }

  const card = {
    at: new Date().toISOString(), video: path.basename(video), videoMtime: Math.round(fs.statSync(video).mtimeMs), version,
    duration_seconds: +D.toFixed(1), overall_score: overall, overall_label: label, verdict, timeline, diagnostics,
    action_items: [...timeline].sort((a, b) => a.score - b.score).filter((t) => t.action && t.score < 5).map((t) => `${t.name}: ${t.action}`),
    measurements: { size: `${m.width}x${m.height}`, loudness_lufs: m.lufs, frozen_share: +frozen.toFixed(2), visual_changes: m.cuts.length,
      voice_starts_s: W?.[0]?.start ?? null, voice_ends_s: W?.at(-1)?.end ?? null, average_scene_s: avgScene ? +avgScene.toFixed(1) : null },
    version_comparison, history: prev && version !== (prev.version ?? 1) ? history : prev?.history ?? [],
    rules: "factory/scorecard.mjs (the factory's own rules, modelled on Creedom's reel analysis; not Creedom's formula)",
  };
  fs.writeFileSync(file, JSON.stringify(card, null, 2) + "\n");
  return card;
}

/** The short form kept in meta.json (the dashboard shows it). */
export const scoreSummary = (c) => ({ overall: c.overall_score, label: c.overall_label, verdict: c.verdict, version: c.version, at: c.at,
  sections: c.timeline.map((t) => ({ name: t.name, start: t.start, end: t.end, score: t.score, status: t.status, summary: t.summary, action: t.action, improved: t.improved_from_previous ?? null })),
  diagnostics: c.diagnostics.map((d) => ({ name: d.parameter, score: d.score })), comparison: c.version_comparison });

// ------------------------------------------------------------------ predicted score (before the render)
// The same Hook / Body / Close rules, judged from the plan alone: the aligned voice (alignment.json), the scene
// windows and the `at` cues. Runs after the "data" stage, so a reel that cannot reach the target is fixed before the
// 80-minute render, not after. Every issue names what to change in script.md / spec.json.
const bareW = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const DEAD_STRETCH_S = 4;   // longest time with no new scene and no `at` moment (motion, title, number landing)
const OUTRO_MIN_WORDS = 4;  // words the voice must still say while the end card is up

/**
 * dir: the reel folder (alignment.json, script.md); scenes: [{ plate, start, end }] (run.mjs sceneWindows);
 * spec: spec.json; duration: the reel's length in seconds (audio.json).
 * → { overall, label, sections: [{ name, score, issues: [{ text, fix, needsVoice }] }], issues, needsVoice }
 */
export function predictReel(dir, { scenes = [], spec = {}, duration } = {}) {
  const W = words(dir) ?? [];
  const script = fs.existsSync(path.join(dir, "script.md")) ? fs.readFileSync(path.join(dir, "script.md"), "utf8") : "";
  const lines = voiceLines(script), plain = (s) => String(s).replace(/\*/g, "").trim();
  const D = duration || (W.length ? W.at(-1).end + 1.2 : 0);
  // no word timings and no length yet: nothing to predict (an empty plan must not fail the gate with made-up issues)
  if (!(D > 0)) return { overall: 5, label: "Not scored yet", sections: [], issues: [], note: "no timings yet" };
  const hookEnd = Math.min(HOOK_S, D / 3);
  const outro = [...scenes].reverse().find((s) => s.plate === "outro");
  const closeStart = Math.max(hookEnd, outro ? outro.start : D - Math.max(5, 0.15 * D));
  const S = { Hook: [], Body: [], Close: [] };
  const issue = (sec, text, fix, needsVoice = false) => S[sec].push({ text, fix, needsVoice });

  // when each `at` word lands: the first time it is spoken inside its scene
  const events = [];
  (spec.scenes ?? []).forEach((sc, i) => {
    const win = scenes[i]; if (!win) return;
    events.push({ t: win.start, what: `scene ${i + 1} (${sc.plate}) starts` });
    const cues = [...Object.entries(sc.params?.at ?? {}).map(([k, w]) => [k, w])];
    for (const [k, v] of Object.entries(sc.params ?? {})) if (Array.isArray(v)) v.forEach((it, j) => { if (it?.at) cues.push([`${k}[${j}]`, it.at]); });
    for (const [k, w] of cues) {
      const q = String(w).split(/\s+/).map(bareW).filter(Boolean)[0];
      const hit = W.find((x) => x.start >= win.start - 0.3 && x.start < win.end && bareW(x.text) === q);
      if (hit) events.push({ t: hit.start, what: `scene ${i + 1} ${k} "${w}"` });
    }
  });
  events.sort((a, b) => a.t - b.t);

  // ---- Hook
  if (W.length && W[0].start > 0.5) issue("Hook", `the voice starts at ${W[0].start.toFixed(1)} s`, "trim the silence before the first word (voice settings / leading pause)", true);
  const first = lines[0] ? plain(lines[0]) : "";
  if (first && GENERIC_OPENER.test(first) && !NUMBER.test(first) && !lines[0].includes("*"))
    issue("Hook", `the first line is a generic opener ("${first.slice(0, 50)}")`, "rewrite line 1 as the payoff: a number, price or result with a *key word*", true);
  else {
    const hookTxt = W.filter((w) => w.start < hookEnd).map((w) => plain(w.text)).join(" ");
    if (W.length && !NUMBER.test(hookTxt) && !(lines[0] ?? "").includes("*"))
      issue("Hook", `no number or *key word* in the first ${hookEnd.toFixed(0)} s ("${hookTxt.slice(0, 50)}")`, "move the number / result into the first sentence and star its key word", true);
  }
  const firstMoment = events.find((e) => !/starts$/.test(e.what));
  if (spec.scenes?.length && (!firstMoment || firstMoment.t > 1.0))
    issue("Hook", firstMoment ? `the first moment lands at ${firstMoment.t.toFixed(1)} s (${firstMoment.what})` : "scene 1 has no `at` moment",
      "give scene 1 an `at` word from the first 2 spoken words (title slam / big word on frame 1)");

  // ---- Body
  scenes.forEach((w, i) => {
    if (w.plate === "outro" || w.end <= hookEnd || w.start >= closeStart) return;
    if (w.end - w.start > LONG_SCENE_S) issue("Body", `scene ${i + 1} (${w.plate}) holds ${(w.end - w.start).toFixed(1)} s`, `split it: start a new scene (another "cue") in the middle, every scene ≤ ${LONG_SCENE_S} s`);
  });
  for (let i = 1; i < W.length; i++) {
    const a = W[i - 1].end, b = W[i].start;
    if (b - a > VOICE_GAP_S && a >= hookEnd && b <= closeStart) issue("Body", `the voice pauses ${(b - a).toFixed(1)} s at ${fmt(a)}`, `shorten the pause before "${plain(W[i].text)}" (drop a "..." / [long pause] there)`, true);
  }
  const ev = events.filter((e) => e.t >= hookEnd - 0.5 && e.t <= closeStart).map((e) => e.t);
  const marks = [hookEnd, ...ev, closeStart].sort((a, b) => a - b);
  for (let i = 1; i < marks.length; i++) if (marks[i] - marks[i - 1] > DEAD_STRETCH_S)
    issue("Body", `nothing new lands ${fmt(marks[i - 1])}–${fmt(marks[i])} (${(marks[i] - marks[i - 1]).toFixed(1)} s)`, "add an `at` moment (number, list item, stamp, icon) on a word in that stretch, or cut to a new scene");

  // ---- Close
  const last = lines.length ? plain(lines.at(-1)) : "";
  if (last && !COMMENT_ASK.test(last))
    issue("Close", `the last line asks no comment question ("${last.slice(0, 50)}")`, 'end on one question viewers can answer in a comment, plus the website ("Aapka shehar comment kijiye … aur visit kijiye topgrills dot in")', true);
  if (W.length && outro) {
    const said = W.filter((w) => w.start >= outro.start).length;
    if (said < OUTRO_MIN_WORDS) issue("Close", `only ${said} word(s) are spoken over the end card`, `put the cue of the outro earlier so the whole last line (the comment question) is said over it`);
  }
  if (W.length && D - W.at(-1).end > SILENT_TAIL_S) issue("Close", `the last ${(D - W.at(-1).end).toFixed(1)} s are silent`, "the voice must run until ~1–2 s before the end", true);

  const sections = Object.entries(S).map(([name, list]) => ({ name, score: clamp(5 - list.reduce((n, x) => n + (/generic opener/.test(x.text) ? 1.5 : 1), 0)), issues: list }));
  const sc = Object.fromEntries(sections.map((x) => [x.name, x.score]));
  const overall = +((WEIGHTS.Hook * sc.Hook + WEIGHTS.Body * sc.Body + WEIGHTS.Close * sc.Close) / (WEIGHTS.Hook + WEIGHTS.Body + WEIGHTS.Close)).toFixed(1);
  const issues = sections.flatMap((x) => x.issues.map((i) => ({ section: x.name, ...i })));
  return { overall, label: overall >= 4.2 ? "Great" : overall >= 3.3 ? "Good" : overall >= 2.5 ? "Needs work" : "Weak", sections, issues, needsVoice: issues.some((i) => i.needsVoice) };
}

// ------------------------------------------------------------------ CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), target = a.find((x) => !x.startsWith("--"));
  if (!target) { console.error("Usage: node factory/scorecard.mjs <reel id | reel folder> [--video file.mp4]"); process.exit(2); }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
  const dir = fs.existsSync(target) ? path.resolve(target) : path.join(root, "reels", target);
  const vi = a.indexOf("--video");
  try {
    const settingsLufs = readJson(path.join(root, "settings.json"), {}).audio?.targetLufs;
    console.log(JSON.stringify(scoreReel(dir, { video: vi >= 0 ? path.resolve(a[vi + 1]) : undefined, targetLufs: settingsLufs }), null, 2));
  } catch (e) { console.error(`scorecard: ${e.message}`); process.exit(1); }
}
