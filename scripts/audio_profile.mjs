// Sound profile of an audio / video file (used by Style Clone and the music library):
//   node scripts/audio_profile.mjs <file> [cutTimes comma-separated]
// Measures (no audio is copied, only numbers):
//   - tempo (BPM) and where the beats fall (beatPhase), energy 0–1, loudness
//   - sound effects: strong hits, classified by shape (hit / impact / whoosh / riser / click / pop), how many per
//     10 s, how many cuts have a sound on them, which sound is used on cuts and which as accents
//   - beat cutting: share of cuts that land on the beat
import { spawnSync } from "node:child_process";

const FPS = 100, SR = 16000, HOP = SR / FPS;

function decode(file, filter) {
  const args = ["-hide_banner", "-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", String(SR), ...(filter ? ["-af", filter] : []), "-f", "s16le", "-"];
  const out = spawnSync("ffmpeg", args, { maxBuffer: 1 << 30 }).stdout;
  return new Int16Array(out.buffer, out.byteOffset, out.byteLength >> 1);
}
/** RMS envelope at 100 Hz. */
function envelope(s) {
  const env = new Float64Array(Math.floor(s.length / HOP));
  for (let k = 0; k < env.length; k++) { let a = 0; for (let j = 0; j < HOP; j++) { const v = s[k * HOP + j] / 32768; a += v * v; } env[k] = Math.sqrt(a / HOP); }
  return env;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function soundProfile(file, cutTimes = []) {
  const low = envelope(decode(file, "lowpass=f=200")), mid = envelope(decode(file, "highpass=f=250,lowpass=f=3800")), high = envelope(decode(file, "highpass=f=4000"));
  const n = Math.min(low.length, mid.length, high.length);
  if (n < FPS) return null; // shorter than a second, or no audio
  const tot = Array.from({ length: n }, (_, i) => low[i] + mid[i] + high[i]);
  const duration = n / FPS;
  // onset strength: positive change of each band (spectral-flux-like)
  const onset = Array.from({ length: n }, (_, i) => i ? Math.max(0, low[i] - low[i - 1]) + Math.max(0, mid[i] - mid[i - 1]) + Math.max(0, high[i] - high[i - 1]) : 0);

  // tempo: autocorrelation of the onset curve, 70–180 BPM, preferring 85–160 (half / double tempo ambiguity)
  let bpm = 0, best = -1;
  for (let b = 70; b <= 180; b++) {
    const lag = Math.round((60 * FPS) / b); let c = 0;
    for (let i = lag; i < n; i++) c += onset[i] * onset[i - lag];
    c /= n - lag; if (b < 85 || b > 160) c *= 0.85;
    if (c > best) { best = c; bpm = b; }
  }
  const P = (60 * FPS) / bpm;
  // beat phase: the offset where onsets line up best with a grid of period P
  let phase = 0, pb = -1;
  for (let o = 0; o < P; o++) { let c = 0; for (let t = o; t < n; t += P) c += onset[Math.round(t)] ?? 0; if (c > pb) { pb = c; phase = o; } }
  const beatPhase = +(phase / FPS).toFixed(3), beatPeriod = 60 / bpm;
  const onBeat = (t) => { const d = (((t - beatPhase) % beatPeriod) + beatPeriod) % beatPeriod; return Math.min(d, beatPeriod - d) < 0.07; };

  // strong events: onsets above mean + 2.5 std, at least 150 ms apart
  const om = mean(onset), sd = Math.sqrt(mean(onset.map((v) => (v - om) ** 2)));
  const peaks = []; let last = -99;
  onset.forEach((v, i) => { if (v > om + 2.5 * sd && i - last >= 15) { peaks.push(i); last = i; } });
  const events = peaks.map((i) => {
    let pk = i; for (let j = i; j < Math.min(n, i + 30); j++) if (tot[j] > tot[pk]) pk = j; // peak within 300 ms
    const top = tot[pk];
    let dec = pk; while (dec < Math.min(n - 1, pk + 200) && tot[dec] > top * 0.3) dec++;
    const before = tot[Math.max(0, pk - 100)];
    let rising = true; for (let j = Math.max(1, pk - 80); j <= pk; j += 10) if (tot[j] < tot[j - 10] * 0.9) { rising = false; break; }
    const sum = low[pk] + mid[pk] + high[pk] || 1, lo = low[pk] / sum, hi = high[pk] / sum;
    const decay = (dec - pk) / FPS, attack = (pk - i) / FPS;
    let type;
    if (rising && before < top * 0.35 && pk - i > 3) type = "riser";
    else if (lo > 0.45) type = decay > 0.25 ? "hit" : "impact";
    else if (decay < 0.12) type = hi > 0.35 ? "click" : "pop";
    else if (attack > 0.06 || (decay > 0.15 && decay < 0.9)) type = "whoosh";
    else type = "impact";
    return { t: +(i / FPS).toFixed(2), type, onBeat: onBeat(i / FPS) };
  });

  // which events are sound design (on cuts or off the beat) rather than the music's own drums
  const nearCut = (t) => cutTimes.some((c) => Math.abs(c - t) < 0.15);
  const designed = events.filter((e) => nearCut(e.t) || !e.onBeat);
  const count = (arr) => arr.reduce((m2, e) => ((m2[e.type] = (m2[e.type] ?? 0) + 1), m2), {});
  const top = (m2) => Object.entries(m2).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const cutEvents = events.filter((e) => nearCut(e.t));
  const accents = designed.filter((e) => !nearCut(e.t));
  const onCutsShare = cutTimes.length ? +(cutTimes.filter((c) => events.some((e) => Math.abs(e.t - c) < 0.15)).length / cutTimes.length).toFixed(2) : null;
  const beatCutShare = cutTimes.length ? +(cutTimes.filter(onBeat).length / cutTimes.length).toFixed(2) : null;

  const punches = events.length / duration;
  const energy = +clamp(0.5 * clamp(punches / 3, 0, 1) + 0.5 * clamp((bpm - 70) / 110, 0, 1), 0, 1).toFixed(2);
  return {
    duration: +duration.toFixed(2), bpm, beatPhase, energy,
    feel: energy > 0.66 ? "energetic" : energy > 0.4 ? "steady" : "calm",
    // how loud our music bed sits under the voice: louder for energetic references (−21 … −16 dB)
    musicLevelDb: Math.round(-21 + 5 * energy),
    sfx: {
      perTenSeconds: +((designed.length / duration) * 10).toFixed(1),
      types: count(designed),
      onCutsShare, transitionSound: top(count(cutEvents)), accentSound: top(count(accents)),
    },
    beatCutShare, beatSync: beatCutShare !== null ? beatCutShare >= 0.5 : null,
  };
}

const self = process.argv[1]?.replace(/\\/g, "/");
if (self && import.meta.url.endsWith(self.split("/").pop()) && process.argv[2]) {
  console.log(JSON.stringify(soundProfile(process.argv[2], (process.argv[3] ?? "").split(",").filter(Boolean).map(Number)), null, 2));
}
