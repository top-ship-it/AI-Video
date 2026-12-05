// Generate one photo-style image from a prompt (for reel scenes).
// Usage: node scripts/gen_image.mjs --prompt "..." --out motion-as-code/app/public/gen/<reel>/<name>.jpg [--reel <id>]
// Providers (settings.json images.provider, default "auto"):
//   gemini        Google Gemini image model, needs GEMINI_API_KEY in .env.local (best quality, pay per image)
//   pollinations  free, no key (Flux): lower resolution, 1 image per 45 s, its corner mark is cropped off
//   auto          gemini when the key is there, else pollinations
// Saved as a 1080x1920 JPEG (9:16, cropped to fill). Exit code 2 = no provider could be used (the caller falls back).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { logUsage } from "./usage_log.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)) /* a space in the folder name stayed %20 */, "..");
dotenv.config({ path: path.join(ROOT, ".env.local"), quiet: true });
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const prompt = arg("prompt"), out = arg("out"), reel = arg("reel");
if (!prompt || !out) { console.error('Usage: node scripts/gen_image.mjs --prompt "..." --out <file.jpg>'); process.exit(1); }

let settings = {};
try { settings = JSON.parse(fs.readFileSync(path.join(ROOT, "factory", "settings.json"), "utf8")); } catch {}
const S = settings.images ?? {};
const geminiRaw = process.env.GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY;
const geminiKey = geminiRaw && !geminiRaw.includes("paste") ? geminiRaw : null;
const want = S.provider || "auto";
const provider = want === "auto" ? (geminiKey ? "gemini" : "pollinations") : want;
if (provider === "off") { console.error("AI images are off (settings images.provider)"); process.exit(2); }
if (provider === "gemini" && !geminiKey) { console.error("No image key: add GEMINI_API_KEY in the dashboard (API keys)"); process.exit(2); }

// every image: a real-looking photo of Indian homes, no text, no logos, no product claims
const style = S.style ||
  "Photorealistic vertical photo, natural light, shot on a phone camera, Indian (Gujarati) home and people, warm and real, " +
  "no text, no words, no letters, no logos, no watermarks, no brand names.";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const fail = (why, code = 1) => {
  logUsage({ service: provider, kind: "image", source: "factory", reel, ok: false, error: String(why).slice(0, 200) });
  console.error(`no image (${provider}): ${why}`); process.exit(code);
};

async function gemini() {
  const model = S.model || "gemini-2.5-flash-image";
  const body = { contents: [{ parts: [{ text: `${prompt}\n\n${style}` }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "9:16" } } };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": geminiKey, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  const part = j?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!res.ok || !part) fail(j?.error?.message ?? j?.candidates?.[0]?.finishReason ?? `HTTP ${res.status}`);
  return { buf: Buffer.from(part.inlineData.data, "base64"), crop: 0, model };
}

async function pollinations() {
  // free tier: one image per 45 s per computer, so wait and try again when it says so
  const seed = [...`${reel}:${out}`].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) % 100000;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(`${prompt}. ${style}`)}?width=1080&height=1920&nologo=true&seed=${seed}`;
  for (let attempt = 1; attempt <= 8; attempt++) {
    const res = await fetch(url).catch((e) => ({ ok: false, status: 0, e }));
    const type = res.headers?.get?.("content-type") ?? "";
    if (res.ok && type.startsWith("image/")) return { buf: Buffer.from(await res.arrayBuffer()), crop: 0.07, model: "pollinations-flux" };
    const j = res.json ? await res.json().catch(() => ({})) : {};
    const wait = Number(String(j?.error?.message ?? "").match(/after (\d+)\s*s/)?.[1] ?? 0);
    if (![402, 429, 503, 0].includes(res.status) || attempt === 8) fail(j?.error?.message ?? `HTTP ${res.status}`);
    console.log(`waiting for the free image service (${wait || 20} s)…`);
    await sleep(((wait || 20) + 2) * 1000);
  }
}

const img = provider === "gemini" ? await gemini() : provider === "pollinations" ? await pollinations() : fail(`unknown provider "${provider}"`, 2);
fs.mkdirSync(path.dirname(out), { recursive: true });
const raw = out.replace(/\.jpe?g$/i, "") + ".raw";
fs.writeFileSync(raw, img.buf);
// crop the bottom strip (the free service's corner mark), then fill 1080x1920
const vf = `${img.crop ? `crop=iw:ih*${1 - img.crop}:0:0,` : ""}scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920`;
const ff = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-vf", vf, "-q:v", "3", out]);
fs.rmSync(raw, { force: true });
if (ff.status !== 0) fail(`could not convert the image: ${ff.stderr}`);
logUsage({ service: provider, kind: "image", source: "factory", reel, model: img.model, ok: true, ms: Date.now() - t0 });
console.log(`saved ${path.relative(ROOT, out)} (${img.model}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
