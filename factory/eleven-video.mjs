// Flow clips made by ElevenLabs video models (owner, 18 Dec 2026: "eleven labs can also generate video clips, so we can
// implement it in reel factory"). A second provider next to Gemini Omni (omni.mjs) for `run.mjs flow-auto`.
// REST: POST /v1/flows/video starts a generation ({ id, status: "pending" }); GET /v1/flows/video/{id} answers
// pending / generating / completed (content_url) / failed (failure_reason, error_message). Key: ELEVENLABS_API_KEY
// (.env.local), the same key as the voice. It is never printed.
// Video needs a paid ElevenLabs plan and is billed in credits. The price per second was not known when this was written
// (the plan was free), so settings.flowAuto.eleven.creditsPerSecond is filled in after the first real clip; until then
// the factory stops before the account falls under reserveCredits, which keeps the voices of the next reels paid for.
// HappyWan (the default) prompts like Wan 3.0 and invents voice lines and music unless told not to: the prompt says so.

import fs from "node:fs";
import path from "node:path";

const BASE = "https://api.elevenlabs.io/v1";
export const ELEVEN_VIDEO_DEFAULTS = {
  model: "happy-wan", resolution: "720p", seconds: 6, maxClips: 10,
  creditsPerSecond: null,   // fill in after the first clip (the dashboard shows what it cost)
  maxCreditsPerReel: null,  // a cap once the price is known
  reserveCredits: 800,      // never spend the credits the next reels' voices need (settings.voice.minCreditsToRun)
  materialRef: true,        // send factory/house/material/material.jpg with every grill shot
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Credits for `clips` clips of `seconds` each, or null while the price per second is unknown. */
export function elevenCost(clips, seconds, cfg = ELEVEN_VIDEO_DEFAULTS) {
  const rate = Number(cfg.creditsPerSecond);
  return Number.isFinite(rate) && rate > 0 ? Math.round(clips * seconds * rate) : null;
}

/** A Flow prompt made for an ElevenLabs model: one continuous take, no invented voices, music, text or logos. */
export function elevenPrompt(prompt, { reference = false } = {}) {
  const p = String(prompt).replace(/^Vertical 9:16 video, \d+ seconds\.\s*/, "").trim();
  return [
    reference ? "@Image1 is a photo of the real invisible grill: the cables and tracks must look exactly like it." : "",
    p,
    "One continuous take. No voice lines, no dialogue, no background music. No text, captions or logos on screen.",
  ].filter(Boolean).join(" ");
}

/** The request body (pure, tested). `images`: [{ mime, base64 }] reference pictures. */
export function elevenBody(prompt, cfg = ELEVEN_VIDEO_DEFAULTS, images = []) {
  const body = {
    model_id: cfg.model,
    prompt: elevenPrompt(prompt, { reference: images.length > 0 }),
    aspect_ratio: "9:16",
    resolution: cfg.resolution,
    duration_secs: Math.max(2, Math.min(15, Math.round(cfg.seconds))),
    generate_audio: false, // the factory mutes AI clip sound anyway: the reel's voice and music carry it
  };
  if (images.length) body.images = images.map((i) => ({ type: "inline_base64", content_base64: i.base64, mime_type: i.mime }));
  return body;
}

/** The reference picture of the real grill for a shot, or none. */
export function referenceImages(file, cfg = ELEVEN_VIDEO_DEFAULTS) {
  if (!cfg.materialRef || !file || !fs.existsSync(file)) return [];
  return [{ mime: /\.png$/i.test(file) ? "image/png" : "image/jpeg", base64: fs.readFileSync(file).toString("base64") }];
}

function failure(j, status, errFile) {
  if (errFile) fs.writeFileSync(errFile, JSON.stringify({ at: new Date().toISOString(), status, reply: j }, null, 2));
  const d = j?.detail;
  const m = (typeof d === "string" ? d : d?.message) ?? j?.error_message ?? j?.failure_reason ?? j?.note ?? (status ? `ElevenLabs answered ${status}` : "no video in the reply");
  if (/paid plan|subscription|upgrade|quota|credits|insufficient/i.test(String(m)) || status === 402) return new Error(`ElevenLabs: not enough plan or credits for video (${m})`);
  if (status === 401 || status === 403) return new Error(`ElevenLabs: the API key was refused (${status}): check ELEVENLABS_API_KEY`);
  return new Error(`ElevenLabs: ${typeof m === "string" ? m : JSON.stringify(m)}`);
}

/** Credits left on the key's account (character_limit − character_count), or null when unknown. */
export async function creditsLeft({ key, fetchImpl = fetch }) {
  try {
    const r = await fetchImpl(`${BASE}/user/subscription`, { headers: { "xi-api-key": key } });
    if (!r.ok) return null;
    const s = await r.json();
    return Number.isFinite(s.character_limit) && Number.isFinite(s.character_count) ? s.character_limit - s.character_count : null;
  } catch { return null; }
}

/**
 * Makes one 9:16 clip and writes it to `out`. Returns { id, bytes, seconds, polls }.
 * Throws an Error with a plain message (no paid plan, no credits, refused prompt) when ElevenLabs says no.
 */
export async function makeClip({ key, prompt, out, cfg = ELEVEN_VIDEO_DEFAULTS, images = [], fetchImpl = fetch, log = () => {}, pollMs = 10000, maxWaitMs = 15 * 60 * 1000, errFile = null }) {
  const headers = { "Content-Type": "application/json", "xi-api-key": key };
  const res = await fetchImpl(`${BASE}/flows/video`, { method: "POST", headers, body: JSON.stringify(elevenBody(prompt, cfg, images)) });
  let j = await res.json().catch(() => ({}));
  if (!res.ok || !j?.id) throw failure(j, res.status, errFile);
  const id = j.id;
  let polls = 0;
  const t0 = Date.now();
  while (!/completed|failed/.test(j.status ?? "")) {
    if (Date.now() - t0 > maxWaitMs) throw new Error(`ElevenLabs took more than ${Math.round(maxWaitMs / 60000)} minutes for one clip (generation ${id}: it may still finish and be billed)`);
    await sleep(pollMs); polls++;
    const r = await fetchImpl(`${BASE}/flows/video/${encodeURIComponent(id)}`, { headers: { "xi-api-key": key } });
    j = await r.json().catch(() => ({}));
    if (!r.ok) throw failure(j, r.status, errFile);
    log(`waiting for ElevenLabs (${polls}, ${j.status ?? "?"})`);
  }
  if (j.status === "failed" || !j.content_url) throw failure(j, null, errFile);
  const r = await fetchImpl(j.content_url, /^https:\/\/api\.(us\.)?elevenlabs\.io\//.test(j.content_url) ? { headers: { "xi-api-key": key } } : {});
  if (!r.ok) throw failure({ note: "download failed" }, r.status, errFile);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 10000) throw failure({ note: `video only ${buf.length} bytes` }, null, errFile);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buf);
  return { id, bytes: buf.length, seconds: cfg.seconds, polls };
}
