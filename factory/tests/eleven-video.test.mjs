// ElevenLabs video clips (factory/eleven-video.mjs) against a fake ElevenLabs: no key, no network, no credits.
// Run: node factory/tests/eleven-video.test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeClip, elevenBody, elevenCost, elevenPrompt, creditsLeft, referenceImages, ELEVEN_VIDEO_DEFAULTS } from "../eleven-video.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "eleven-video-"));
const reply = (status, j, bytes = 30000) => ({ ok: status < 300, status, json: async () => j, arrayBuffer: async () => Buffer.alloc(bytes, 1) });
const cfg = { ...ELEVEN_VIDEO_DEFAULTS };

// the request
const b = elevenBody("Vertical 9:16 video, 8 seconds. A balcony at sunset. Camera: slow push-in.", cfg);
ok(b.model_id === "happy-wan" && b.aspect_ratio === "9:16" && b.duration_secs === 6 && b.resolution === "720p" && b.generate_audio === false, "body shape");
ok(!b.prompt.startsWith("Vertical") && /No voice lines/.test(b.prompt) && /no background music/.test(b.prompt) && /No text, captions or logos/.test(b.prompt), "prompt: no invented voice, music or text");
ok(!("images" in b), "no reference without a picture");
ok(elevenBody("p", { ...cfg, seconds: 60 }).duration_secs === 15 && elevenBody("p", { ...cfg, seconds: 1 }).duration_secs === 2, "length clamped 2–15 s");
const withRef = elevenBody("p", cfg, [{ mime: "image/jpeg", base64: "AAAA" }]);
ok(withRef.images?.[0]?.type === "inline_base64" && withRef.images[0].content_base64 === "AAAA" && withRef.images[0].mime_type === "image/jpeg", "reference picture sent inline");
ok(/^@Image1 is a photo of the real invisible grill/.test(withRef.prompt), "prompt names the reference picture");
ok(!elevenPrompt("x").includes("@Image1"), "no @Image1 without a picture");
ok(elevenCost(7, 6, cfg) === null, "cost unknown until creditsPerSecond is set");
ok(elevenCost(7, 6, { ...cfg, creditsPerSecond: 100 }) === 4200, "cost 7 × 6 s × 100 credits");

// the real grill photo: only when the setting is on and the file exists
const pic = path.join(tmp, "material.jpg"); fs.writeFileSync(pic, Buffer.from([1, 2, 3]));
ok(referenceImages(pic, cfg).length === 1 && referenceImages(pic, { ...cfg, materialRef: false }).length === 0 && referenceImages(path.join(tmp, "none.jpg"), cfg).length === 0, "material reference picture");

// 1) start, poll pending → generating → completed, download (the key goes only to ElevenLabs hosts)
let calls = [], n = 0;
let f = async (u, o) => {
  calls.push([u, o]);
  if (o?.method === "POST") return reply(200, { id: "gen_1", status: "pending" });
  if (/\/v1\/flows\/video\/gen_1$/.test(u)) return reply(200, ++n < 2 ? { id: "gen_1", status: "generating" } : { id: "gen_1", status: "completed", content_url: "https://cdn.example.com/gen_1.mp4", content_mime_type: "video/mp4" });
  return reply(200, {});
};
let out = path.join(tmp, "01-eleven.mp4");
let r = await makeClip({ key: "k", prompt: "p", out, cfg, fetchImpl: f, pollMs: 1 });
const post = calls[0];
ok(post[0] === "https://api.elevenlabs.io/v1/flows/video" && post[1].headers["xi-api-key"] === "k" && JSON.parse(post[1].body).model_id === "happy-wan", "POST /v1/flows/video with the key");
ok(r.id === "gen_1" && r.polls === 2 && fs.statSync(out).size === 30000, "polled until completed, video saved");
const dl = calls.find(([u]) => u.startsWith("https://cdn.example.com"));
ok(dl && !dl[1]?.headers?.["xi-api-key"], "the key is not sent to the download host");

// 2) failed generation: plain message, reply kept, no file
const errFile = path.join(tmp, "err.json");
f = async (u, o) => (o?.method === "POST" ? reply(200, { id: "gen_2", status: "pending" }) : reply(200, { id: "gen_2", status: "failed", failure_reason: "content_policy", error_message: "The prompt was refused" }));
let msg = "";
try { await makeClip({ key: "k", prompt: "p", out: path.join(tmp, "02.mp4"), cfg, fetchImpl: f, pollMs: 1, errFile }); } catch (e) { msg = e.message; }
ok(/refused/.test(msg) && fs.existsSync(errFile) && !fs.existsSync(path.join(tmp, "02.mp4")), "failed generation");

// 3) free plan: the run stops with a plan / credits message (run.mjs stops the whole reel on it)
f = async () => reply(403, { detail: { status: "payment_required", message: "Video generation needs a paid plan." } });
msg = ""; try { await makeClip({ key: "k", prompt: "p", out: path.join(tmp, "03.mp4"), cfg, fetchImpl: f }); } catch (e) { msg = e.message; }
ok(/not enough plan or credits/.test(msg), "paid-plan refusal");
f = async () => reply(401, { detail: { status: "invalid_api_key", message: "Invalid API key" } });
msg = ""; try { await makeClip({ key: "k", prompt: "p", out: path.join(tmp, "04.mp4"), cfg, fetchImpl: f }); } catch (e) { msg = e.message; }
ok(/key was refused/.test(msg) && !msg.includes("k\""), "bad key message, key not echoed");

// 4) a tiny file is not a video
f = async (u, o) => (o?.method === "POST" ? reply(200, { id: "g", status: "completed", content_url: "https://cdn.example.com/g.mp4" }) : reply(200, {}, 100));
msg = ""; try { await makeClip({ key: "k", prompt: "p", out: path.join(tmp, "05.mp4"), cfg, fetchImpl: f }); } catch (e) { msg = e.message; }
ok(/only 100 bytes/.test(msg) && !fs.existsSync(path.join(tmp, "05.mp4")), "tiny download refused");

// 5) time limit: a clip that never finishes stops the wait (and says it may still be billed)
f = async (u, o) => (o?.method === "POST" ? reply(200, { id: "g3", status: "pending" }) : reply(200, { id: "g3", status: "generating" }));
msg = ""; try { await makeClip({ key: "k", prompt: "p", out: path.join(tmp, "06.mp4"), cfg, fetchImpl: f, pollMs: 1, maxWaitMs: 20 }); } catch (e) { msg = e.message; }
ok(/may still finish and be billed/.test(msg), "time limit");

// 6) credits left on the account
ok(await creditsLeft({ key: "k", fetchImpl: async () => reply(200, { character_limit: 10000, character_count: 7326 }) }) === 2674, "credits left");
ok(await creditsLeft({ key: "k", fetchImpl: async () => reply(500, {}) }) === null, "credits unknown on an error");

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
