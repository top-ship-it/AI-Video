// The factory listens to its own voice (owner, 12 Dec 2026: "reel factory should check voiceover also").
// Every voice file (the owner's recordings and ElevenLabs voices) is transcribed with ElevenLabs speech-to-text
// (scribe_v1, good at Gujarati, Hindi and English; the local Whisper model cannot read Gujarati) and the transcript is
// checked for claims the brand never makes: the banned words of factory/brand/facts.json and any warranty that is
// not the confirmed number of years. The transcript is cached next to the voice (voice-transcript.json, keyed by the
// file's size and time), so a reel is only transcribed again when its voice changes.
// Usage: node scripts/voice_check.mjs <voice.mp3> [--lang guj|hin|eng]   (prints the JSON result)
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import dotenv from "dotenv";
import { logUsage } from "./usage_log.mjs";
dotenv.config({ path: ".env.local", quiet: true });

const LANG = { gujarati: "guj", hinglish: "hin", hindi: "hin", english: "eng" };
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// spoken digits come back as digits or words: "10 વર્ષ", "દસ વર્ષ", "das saal", "ten years"
const YEAR_WORDS = { 7: ["7", "સાત", "सात", "saat", "sat", "seven"] };
const WARRANTY = /([\p{L}\p{M}\p{N}]+)[\s-]+(?:વર્ષ|વરસ|સાલ|वर्ष|साल|years?|yr|saal|sal|varsh)[\p{L}\p{M}]*[\s-]*(?:ની|નો|નું|की|का|ki|ka|ke|of)?[\s-]*(?:(?:સર્વિસ|सर्विस|service)[\s-]*)?(?:વોરંટી|વૉરંટી|ગેરંટી|ગેરેંટી|वारंटी|गारंटी|warranty|guarantee)/giu;

/** A transcript's claims: banned words (whole words, any script) and wrong warranty years. */
export function claimProblems(text, { banned = [], warrantyYears = 7 } = {}) {
  const t = String(text ?? "").replace(/[‐-―]/g, "-");
  const flat = t.replace(/-/g, " ");
  const out = [];
  if (banned.length) {
    // Gujarati / Hindi glue case endings onto the word ("ચારસો કિલોની" = "of 400 kilo"): words in those scripts match
    // with any ending (14 Dec 2026: recording 14 said ચારસો કિલોની and passed as clean); Latin words keep both edges
    const indic = (w) => /[\u0900-\u0AFF]$/.test(w);
    const alt = banned.map((w) => String(w).toLowerCase()).map((w) => `${reEsc(w)}${indic(w) ? "" : "(?![\\p{L}\\p{M}\\p{N}])"}`);
    const re = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${alt.join("|")})`, "giu");
    for (const s of [t, flat]) for (const m of s.toLowerCase().matchAll(re)) out.push(`says "${m[1]}" (banned)`);
  }
  const ok = new Set((YEAR_WORDS[warrantyYears] ?? [String(warrantyYears)]).map((x) => x.toLowerCase()));
  for (const m of t.matchAll(WARRANTY)) if (!ok.has(m[1].toLowerCase())) out.push(`says "${m[0].trim()}": the warranty is ${warrantyYears} years`);
  return [...new Set(out)];
}

/** Did speech-to-text hear the brand name? ("Top Grills" in any script; 14 Dec 2026: an AI voice said it so softly
 *  that it was heard as "Top Grace … Invisible Rail".) */
export function brandHeard(text) {
  return /top\s*-?\s*grill|ટોપ\s*ગ્ર[ીિ]લ|टॉप\s*ग्रिल|टॉप\s*ग्रील/i.test(String(text ?? ""));
}

/** Transcribe a voice file (cached in <dir>/voice-transcript.json). Returns { text, words, cached }. */
export async function transcribe(file, { language = "gujarati", cache = path.join(path.dirname(file), "voice-transcript.json") } = {}) {
  const st = fs.statSync(file), key = `${path.basename(file)}:${st.size}:${Math.round(st.mtimeMs)}`;
  const old = fs.existsSync(cache) ? JSON.parse(fs.readFileSync(cache, "utf8")) : null;
  if (old?.key === key && old.text) return { ...old, cached: true };
  const key2 = process.env.ELEVENLABS_API_KEY;
  if (!key2) throw new Error("no ELEVENLABS_API_KEY in .env.local: the voice cannot be checked");
  const fd = new FormData();
  fd.append("model_id", "scribe_v1");
  if (LANG[language]) fd.append("language_code", LANG[language]);
  fd.append("tag_audio_events", "false");
  fd.append("file", new Blob([fs.readFileSync(file)]), path.basename(file));
  const r = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": key2 }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || typeof j.text !== "string") throw new Error(`speech-to-text failed (${r.status}): ${JSON.stringify(j).slice(0, 200)}`);
  try { logUsage?.({ service: "elevenlabs", kind: "speech-to-text", seconds: j.words?.at?.(-1)?.end ?? null }); } catch {}
  const out = { key, at: new Date().toISOString(), language, text: j.text, words: (j.words ?? []).filter((w) => w.type === "word").map((w) => ({ text: w.text, start: w.start, end: w.end })) };
  fs.writeFileSync(cache, JSON.stringify(out, null, 1));
  return { ...out, cached: false };
}

/** Transcribe + check. Returns { ok, problems, text, cached }. */
export async function checkVoice(file, { language = "gujarati", banned = [], warrantyYears = 7, cache } = {}) {
  const tr = await transcribe(file, { language, ...(cache ? { cache } : {}) });
  const problems = claimProblems(tr.text, { banned, warrantyYears });
  return { ok: !problems.length, problems, text: tr.text, cached: tr.cached };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const file = process.argv[2];
  const lang = process.argv.includes("--lang") ? process.argv[process.argv.indexOf("--lang") + 1] : "gujarati";
  const facts = JSON.parse(fs.readFileSync("factory/brand/facts.json", "utf8"));
  checkVoice(file, { language: lang, banned: facts.bannedWords ?? [], warrantyYears: facts.product?.warrantyYears ?? 7 })
    .then((r) => { console.log(JSON.stringify(r, null, 2)); process.exit(r.ok ? 0 : 3); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
