// Clips from Antigravity pictures when Flow has no credits (picture-clips.mjs, 15 Dec 2026).
// Run: node factory/tests/picture-clips.test.mjs   (no AI call: the drawing is not run; ffmpeg animates a test picture)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { animate, cameraMove, moveFilter, pickPictures, pictureDrawer, pictureRequest, pictureSize, wantsPictures } from "../picture-clips.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log(`ok    ${m}`); } else { fail++; console.log(`FAIL  ${m}`); } };

// the camera line picks the move
ok(cameraMove("very slow push-in toward the cables") === "in", "push-in → in");
ok(cameraMove("static shot, slight handheld feel") === "in", "static → a slow push-in keeps it alive");
ok(cameraMove("slow pull back to reveal the whole balcony") === "out", "pull back / reveal → out");
ok(cameraMove("slow tilt up from the floor") === "up", "tilt up → up");
ok(cameraMove("slow tilt down") === "down", "tilt down → down");
ok(cameraMove("slow pan left across the room") === "left", "pan left → left");
ok(cameraMove("gentle pan across the skyline") === "right", "a pan with no side → right");
ok(cameraMove(undefined) === "in", "no camera line → in");

// the filter: 9:16 cover crop at 2× and an eased zoompan to 1080×1920
const f = moveFilter("in", 8, 30);
ok(/crop=2160:3840/.test(f) && /s=1080x1920/.test(f) && /d=240/.test(f), "filter crops 9:16 at 2× and outputs 240 frames of 1080×1920");
ok(/cos\(PI\*on\/240\)/.test(f), "the move is eased");
ok(/x='\(iw-iw\/zoom\)\*/.test(moveFilter("right")), "pan right moves x");
ok(/y='\(ih-ih\/zoom\)\*\(1-/.test(moveFilter("up")), "tilt up moves y");

// what Antigravity is asked
const req = pictureRequest("A bungalow balcony at golden hour.", "D:/x/pictures/shot-01.png", ["D:/house/material/material.jpg"]);
ok(/image-generator/.test(req) && /VERTICAL 9:16/.test(req), "asks the image-generator for a vertical 9:16 picture");
ok(req.includes("D:/x/pictures/shot-01.png") && req.includes("A bungalow balcony at golden hour."), "carries the shot prompt and where to save");
ok(req.includes("D:/house/material/material.jpg") && /reference photos/.test(req), "passes the reference photos");
ok(!/reference photos/.test(pictureRequest("x", "y.png", [])), "no reference line without photos");
// the chosen AI draws when it can (owner, 15 Dec 2026: "everything done by that AI, not another")
ok(pictureDrawer({ engine: { agent: "codex" } }) === "codex", "Codex chosen: Codex draws");
ok(pictureDrawer({ engine: { agent: "antigravity" } }) === "antigravity", "Antigravity chosen: Antigravity draws");
ok(pictureDrawer({ engine: { agent: "claude" } }) === "claude", "Claude chosen: Claude draws (owner, 17 Dec 2026: only the chosen AI)");
ok(pictureDrawer({ engine: { agent: "gemini" } }) === "gemini", "Gemini chosen: Gemini draws");
ok(pictureDrawer({}) === "claude", "no engine chosen: Claude, as the dashboard");
ok(pictureDrawer({ engine: { agent: "codex" }, pictureClips: { drawer: "antigravity" } }) === "codex", "no pin: another AI never draws for the chosen one");
ok(/image-generation tool you have/.test(pictureRequest("x", "y.png", [], "claude")), "another engine is asked for whatever image tool it has");
const creq = pictureRequest("A bungalow balcony.", "D:/x/pictures/shot-01.png", ["D:/house/material/material.jpg"], "codex");
ok(/image generation tool/.test(creq) && !/Nano Banana/.test(creq), "Codex is asked for its own image tool");
ok(/attached to this message/.test(creq), "Codex gets the reference photos attached");
ok(/No text, captions, logos/.test(req), "no text in the picture");

// when Antigravity draws instead of Flow
ok(wantsPictures({ clipMaker: "pictures" }, {}), "settings.clipMaker pictures → Antigravity draws");
ok(!wantsPictures({}, {}), "Flow by default");
ok(wantsPictures({}, { robot: { state: "stopped", error: "shot 1: Flow credits too low for Veo 3.1 - Lite: …" } }), "the Flow robot ran out of credits → Antigravity draws");
ok(!wantsPictures({}, { robot: { state: "stopped", error: "locator.click: Timeout 30000ms exceeded" } }), "a Flow page glitch stays with Flow (it retries itself)");
ok(!wantsPictures({ clipMaker: "pictures", pictureClips: { enabled: false } }, {}), "pictureClips.enabled false turns it off");

const now = Date.parse("2026-12-15T10:00:00Z");
ok(pickPictures({}, () => false, now), "a new reel is picked");
ok(!pickPictures({ pictures: { state: "done" } }, () => false, now), "a done reel is not");
ok(!pickPictures({ pictures: { state: "running", pid: 5 } }, () => true, now), "a reel being drawn is not");
ok(pickPictures({ pictures: { state: "running", pid: 5 } }, () => false, now), "a drawing that died is picked up again");
ok(!pickPictures({ pictures: { state: "stopped", retryable: true, stoppedAt: "2026-12-15T09:59:00Z" } }, () => false, now), "a retryable stop waits 3 minutes");
ok(pickPictures({ pictures: { state: "stopped", retryable: true, stoppedAt: "2026-12-15T09:50:00Z" } }, () => false, now), "…then it is tried again");
ok(!pickPictures({ pictures: { state: "stopped", retryable: true, restarts: 2, stoppedAt: "2026-12-15T09:00:00Z" } }, () => false, now), "at most 2 restarts");
ok(!pickPictures({ pictures: { state: "stopped", retryable: false, stoppedAt: "2026-12-15T09:00:00Z" } }, () => false, now), "not signed in waits for the owner");

// a real picture → clip with ffmpeg (a square test picture is cropped to 9:16)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "picclips-"));
const pic = path.join(tmp, "p.png"), out = path.join(tmp, "c.mp4");
spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=800x800", "-frames:v", "1", pic]);
ok(pictureSize(pic)?.w === 800, "pictureSize reads the picture");
animate(pic, out, { move: "left", seconds: 2 });
const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=width,height,nb_read_frames,codec_name", "-of", "csv=p=0", out], { encoding: "utf8" }).stdout.trim();
ok(probe === "h264,1080,1920,60", `the clip is H.264 1080×1920, 2 s at 30 fps (${probe})`);
ok(!fs.existsSync(`${out}.part.mp4`), "no half-written file left behind");
fs.rmSync(tmp, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
