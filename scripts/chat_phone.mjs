#!/usr/bin/env node
// Phone chat shot: a family / customer chat on a phone, drawn in code and rendered frame by frame.
// Learned from the "launch film build spec" (factory/CHAT.md): renderAt(t) is a pure function of time,
// sounds come from the same timings as the pictures (a click per letter that appears), stills and a
// 0.5 s contact sheet with frame numbers are checked before the full render.
//
//   node scripts/chat_phone.mjs <chat.json> [--out <file.mp4>] [--stills 1,3.5,7] [--sheet] [--no-sound]
//                                           [--music <cut.wav>] [--frames-only]
//
// --stills  only these times, as <out>-s<t>.jpg (fast check before the full render)
// --sheet   after the render, <out>-sheet.jpg: one frame every 0.5 s, time and frame number under each
// --music   mix this (already cut, see scripts/hit_cut.py) under the chat sounds, then -14 LUFS / -1 dBTP
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const VALUED = ["--out", "--stills", "--music"];
const specPath = args.find((a, i) => !a.startsWith("--") && !VALUED.includes(args[i - 1]));
if (!specPath) { console.error("usage: node scripts/chat_phone.mjs <chat.json> [--out f.mp4] [--stills 1,3.5] [--sheet] [--no-sound] [--music cut.wav]"); process.exit(2); }
const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
const out = path.resolve(opt("out") ?? specPath.replace(/\.json$/i, "") + ".mp4");
const base = out.replace(/\.mp4$/i, "");
const fps = spec.fps ?? 30;
const [W, H] = spec.size ?? [1080, 1920];

function findFont(name) {
  const dirs = [path.join(ROOT, "motion-as-code/app/public/fonts/extra")];
  try { // a worktree has no submodule checkout: use the main checkout's copy
    const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: ROOT, encoding: "utf8" }).trim();
    dirs.push(path.join(path.dirname(common), "motion-as-code/app/public/fonts/extra"));
  } catch {}
  for (const d of dirs) if (fs.existsSync(path.join(d, name))) return path.join(d, name);
  throw new Error(`font ${name} not found in ${dirs.join(" or ")}`);
}

async function launch() {
  const { chromium } = await import("playwright-core");
  const tries = [{}, { channel: "chrome" }, { channel: "msedge" }];
  const pw = path.join(process.env.LOCALAPPDATA ?? path.join(process.env.HOME ?? "", ".cache"), "ms-playwright");
  try { for (const d of fs.readdirSync(pw).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) for (const exe of ["chrome-win64/chrome.exe", "chrome-win/chrome.exe", "chrome-linux/chrome", "chrome-linux64/chrome"]) if (fs.existsSync(path.join(pw, d, exe))) tries.push({ executablePath: path.join(pw, d, exe) }); } catch {}
  let last;
  for (const o of tries) { try { return await chromium.launch({ headless: true, ...o }); } catch (e) { last = e; } }
  throw new Error(`no browser for the chat shot (tried playwright's Chromium, Chrome, Edge): ${String(last?.message ?? last).split("\n")[0]}`);
}

const ff = (a) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...a], { stdio: "inherit" });
const py = (a) => execFileSync(process.platform === "win32" ? "python" : "python3", ["-I", ...a], { encoding: "utf8" });

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "chat-"));
  const html = fs.readFileSync(path.join(HERE, "chat_phone/chat.html"), "utf8")
    .replace("__FONT_INTER__", pathToFileURL(findFont("Inter-VF.ttf")).href)
    .replace("__FONT_GUJ__", pathToFileURL(findFont("AnekGujarati-VF.ttf")).href);
  const page_ = path.join(tmp, "chat.html");
  fs.writeFileSync(page_, html);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.addInitScript((s) => { window.SPEC = s; }, spec);
    await page.goto(pathToFileURL(page_).href);
    await page.evaluate(() => window.READY);
    if (errors.length) throw new Error(errors.join("\n"));
    const dur = await page.evaluate(() => window.DURATION);
    const events = await page.evaluate(() => window.EVENTS);
    const shot = async (t, file) => { await page.evaluate((x) => window.renderAt(x), t); await page.screenshot({ path: file, type: "jpeg", quality: 95 }); };

    const stills = opt("stills");
    if (stills) {
      for (const t of stills.split(",").map(Number)) { const f = `${base}-s${t}.jpg`; await shot(t, f); console.log(f); }
      return;
    }
    const n = Math.round(dur * fps);
    const frames = path.join(tmp, "frames"); fs.mkdirSync(frames);
    const t0 = Date.now();
    for (let f = 0; f < n; f++) await shot(f / fps, path.join(frames, `f${String(f).padStart(5, "0")}.jpg`));
    console.log(`${n} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    fs.writeFileSync(`${base}.events.json`, JSON.stringify(events, null, 1));
    if (flag("frames-only")) { console.log(frames); return; }
    const picture = path.join(tmp, "picture.mp4");
    ff(["-framerate", String(fps), "-i", path.join(frames, "f%05d.jpg"), "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", picture]);
    if (flag("no-sound")) fs.copyFileSync(picture, out);
    else {
      const sfx = path.join(tmp, "sfx.wav");
      process.stdout.write(py([path.join(HERE, "chat_sfx.py"), `${base}.events.json`, sfx, String(dur)]));
      const music = opt("music");
      const mix = music
        ? ["-i", path.resolve(music), "-filter_complex", "[1:a][2:a]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-14:TP=-1:LRA=11,aresample=48000[a]", "-map", "0:v", "-map", "[a]"]
        : ["-map", "0:v", "-map", "1:a"];
      ff(["-i", picture, "-i", sfx, ...mix, "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", out]);
    }
    console.log(out);
    if (flag("sheet")) {
      const sheet = `${base}-sheet.jpg`;
      py(["-c", SHEET, frames, sheet, String(fps)]);
      console.log(sheet);
    }
  } finally {
    await browser.close();
    if (!flag("frames-only")) fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// one frame every 0.5 s, film time and frame number under each (the spec's reference-sheet format)
const SHEET = `
import sys, glob
from PIL import Image, ImageDraw, ImageFont
d, out, fps = sys.argv[1], sys.argv[2], int(sys.argv[3])
files = sorted(glob.glob(d + "/f*.jpg"))
step = max(1, fps // 2)
pick = list(range(0, len(files), step))
tw = 180; im0 = Image.open(files[0]); th = int(im0.height * tw / im0.width); lab = 22; cols = 8
rows = (len(pick) + cols - 1) // cols
sheet = Image.new("RGB", (cols * (tw + 6) + 6, rows * (th + lab + 6) + 6), "white")
try: font = ImageFont.truetype("arialbd.ttf", 13)
except OSError: font = ImageFont.load_default()
dr = ImageDraw.Draw(sheet)
for k, f in enumerate(pick):
    x = 6 + (k % cols) * (tw + 6); y = 6 + (k // cols) * (th + lab + 6)
    sheet.paste(Image.open(files[f]).resize((tw, th)), (x, y))
    dr.text((x + 2, y + th + 4), f"{f / fps:.2f}s (frame {f})", fill="black", font=font)
sheet.save(out, quality=90)
`;

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
