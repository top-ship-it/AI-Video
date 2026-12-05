// Automatic Flow clips through the Gemini API (owner, 5 Dec 2026: "build it").
// Veo left the Gemini API on 22 Oct 2026; its replacement there is Gemini Omni Flash, called through the
// Interactions API (POST /v1beta/interactions). Paid tier only (about $0.07 per second at 720p, Dec 2026).
// The key is GEMINI_API_KEY from .env.local, the same key as the AI images. It is never printed.
// The reply shape is handled loosely (inline base64, a file URI, or a background job to poll), because the
// docs were read in part only: every unknown reply is saved to omni-last-error.json for the next fix.

import fs from "node:fs";
import path from "node:path";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
export const OMNI_DEFAULTS = { model: "gemini-omni-1.2-flash", resolution: "720p", seconds: 6, maxClips: 10, pricePerSecond: { "360p": 0.023, "720p": 0.07, "1080p": 0.104 } };

/** Dollars for `clips` clips of `seconds` each. */
export function omniCost(clips, seconds, resolution, cfg = OMNI_DEFAULTS) {
  const rate = (cfg.pricePerSecond ?? OMNI_DEFAULTS.pricePerSecond)[resolution] ?? OMNI_DEFAULTS.pricePerSecond["720p"];
  return +(clips * seconds * rate).toFixed(2);
}

/** A Flow prompt made for Omni: the length lives in response_format, and the don'ts are said in words. */
export function omniPrompt(prompt) {
  return `${String(prompt).replace(/^Vertical 9:16 video, \d+ seconds\.\s*/, "")} Do not show any close-up face, any text or any logo. No music, no speech.`;
}

/** The request body (pure, tested). */
export function omniBody(prompt, { model, seconds, resolution } = OMNI_DEFAULTS) {
  return { model, input: omniPrompt(prompt), response_format: { type: "video", aspect_ratio: "9:16", duration: `${Math.max(3, Math.min(15, Math.round(seconds)))}s`, resolution } };
}

/** Finds the video in any reply shape we know of: { data } (base64) or { uri }. */
export function findVideo(j) {
  const parts = [];
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach(walk);
    if ((o.type === "video" || /^video\//.test(o.mime_type ?? o.mimeType ?? "")) && (o.data || o.uri)) parts.push(o);
    for (const v of Object.values(o)) if (v && typeof v === "object") walk(v);
  };
  walk(j?.steps ?? j?.outputs ?? j);
  return parts.find((p) => p.data) ?? parts.find((p) => p.uri) ?? null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Makes one 9:16 clip and writes it to `out`. Returns { bytes, seconds, polls }.
 * Throws an Error with a plain message (blocked prompt, no billing, quota) when Google refuses.
 */
export async function makeClip({ key, prompt, out, cfg = OMNI_DEFAULTS, fetchImpl = fetch, log = () => {}, pollMs = 10000, maxWaitMs = 10 * 60 * 1000, errFile = null }) {
  const headers = { "Content-Type": "application/json", "x-goog-api-key": key };
  const fail = (j, status) => {
    if (errFile) fs.writeFileSync(errFile, JSON.stringify({ at: new Date().toISOString(), status, reply: j }, null, 2));
    const m = j?.error?.message ?? j?.error ?? (status ? `Google answered ${status}` : "no video in Google's reply");
    if (/billing|free tier|paid/i.test(String(m))) return new Error(`Google: video needs billing on the key's project (${m})`);
    return new Error(`Google: ${typeof m === "string" ? m : JSON.stringify(m)}`);
  };
  const res = await fetchImpl(`${BASE}/interactions`, { method: "POST", headers, body: JSON.stringify(omniBody(prompt, cfg)) });
  let j = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(j, res.status);
  // a background job: poll it until it is done
  let polls = 0;
  const t0 = Date.now();
  while (!findVideo(j) && j?.id && !/completed|failed|cancel/i.test(j.status ?? "") && !j.done) {
    if (Date.now() - t0 > maxWaitMs) throw new Error("Google took more than 10 minutes for one clip");
    await sleep(pollMs); polls++;
    const name = String(j.name ?? j.id).replace(/^interactions\//, "");
    const r = await fetchImpl(`${BASE}/interactions/${encodeURIComponent(name)}`, { headers });
    j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(j, r.status);
    log(`waiting for Google (${polls})`);
  }
  if (/failed|cancel/i.test(j?.status ?? "")) throw fail(j);
  const v = findVideo(j);
  if (!v) throw fail(j);
  let buf;
  if (v.data) buf = Buffer.from(v.data, "base64");
  else {
    const u = /^https?:/.test(v.uri) ? v.uri : `${BASE}/${String(v.uri).replace(/^\/+/, "")}:download?alt=media`;
    const r = await fetchImpl(u, { headers: { "x-goog-api-key": key }, redirect: "follow" });
    if (!r.ok) throw fail({}, r.status);
    buf = Buffer.from(await r.arrayBuffer());
  }
  if (buf.length < 10000) throw fail({ note: `video only ${buf.length} bytes` });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buf);
  return { bytes: buf.length, seconds: cfg.seconds, polls };
}
