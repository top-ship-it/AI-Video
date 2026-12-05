// The automatic Flow clip maker, against a fake Google (no key, no network, no cost). Run: node factory/tests/omni.test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeClip, omniBody, omniCost, omniPrompt, findVideo, OMNI_DEFAULTS } from "../omni.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "omni-"));
const video = Buffer.alloc(20000, 7).toString("base64");
const reply = (status, j) => ({ ok: status < 300, status, json: async () => j, arrayBuffer: async () => Buffer.alloc(30000, 1) });
const cfg = { ...OMNI_DEFAULTS };

// the request
const b = omniBody("Vertical 9:16 video, 8 seconds. A balcony at sunset. Camera: slow push-in.", cfg);
ok(b.model === "gemini-omni-1.2-flash" && b.response_format.aspect_ratio === "9:16" && b.response_format.duration === "6s" && b.response_format.type === "video", "body shape");
ok(!b.input.startsWith("Vertical") && /close-up face/.test(b.input), "prompt rewritten for Omni");
ok(omniPrompt("x").includes("No music"), "no music asked");
ok(omniCost(7, 6, "720p") === 2.94, "cost 7 × 6 s × $0.07");

// 1) inline base64 reply
let calls = [];
let f = async (u, o) => { calls.push([u, o]); return reply(200, { id: "v1_a", status: "completed", steps: [{ type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: video }] }] }); };
let out = path.join(tmp, "01.mp4");
let r = await makeClip({ key: "k", prompt: "p", out, cfg, fetchImpl: f });
ok(fs.statSync(out).size === 20000 && calls.length === 1 && calls[0][1].headers["x-goog-api-key"] === "k" && /\/v1beta\/interactions$/.test(calls[0][0]), "inline video saved");

// 2) background job, polled, then a file URI
calls = []; let n = 0;
f = async (u, o) => { calls.push(u); if (o?.method === "POST") return reply(200, { id: "v1_b", status: "in_progress" }); if (/interactions\/v1_b$/.test(u)) return reply(200, ++n < 2 ? { id: "v1_b", status: "in_progress" } : { id: "v1_b", status: "completed", steps: [{ type: "model_output", content: [{ type: "video", uri: "files/abc" }] }] }); return reply(200, {}); };
out = path.join(tmp, "02.mp4");
r = await makeClip({ key: "k", prompt: "p", out, cfg, fetchImpl: f, pollMs: 1 });
ok(r.polls === 2 && fs.statSync(out).size === 30000 && calls.some((u) => /files\/abc:download\?alt=media/.test(u)), "polled job + uri download");

// 3) billing refusal: plain message, reply kept for debugging, no file
const errFile = path.join(tmp, "err.json");
f = async () => reply(400, { error: { message: "This model is only available on the paid tier. Enable billing." } });
let msg = "";
try { await makeClip({ key: "k", prompt: "p", out: path.join(tmp, "03.mp4"), cfg, fetchImpl: f, errFile }); } catch (e) { msg = e.message; }
ok(/billing/.test(msg) && fs.existsSync(errFile) && !fs.existsSync(path.join(tmp, "03.mp4")), "billing error");

// 4) a reply with no video
f = async () => reply(200, { id: "v1_c", status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: "blocked" }] }] });
msg = ""; try { await makeClip({ key: "k", prompt: "p", out: path.join(tmp, "04.mp4"), cfg, fetchImpl: f }); } catch (e) { msg = e.message; }
ok(/no video/.test(msg), "no video → error");
ok(findVideo({ outputs: [{ type: "video", data: "x" }] })?.data === "x", "outputs shape too");

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
