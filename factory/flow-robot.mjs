// Flow robot (owner, 10 Dec 2026: "factory should automatically generate clips from flow and make a complete reel").
// Google has no Flow API, so the factory drives the Flow website itself in its OWN Chrome window (a separate profile in
// factory/.flow-chrome, never the owner's everyday Chrome). The owner signs in to Google there once (`login`); the
// login stays in that profile. Free: no third-party service, only the owner's own Flow credits.
// It never types a password and never solves a captcha: if Google asks for either, the robot stops, shows the window
// and tells the owner, and the reel waits (clips can still come in by hand through flow-inbox).
//
//   node factory/flow-robot.mjs login            open the robot's Chrome on Flow; sign in, then close the window
//   node factory/flow-robot.mjs inspect [--new]  save a screenshot + page map of Flow (for fixing the robot's steps)
//   node factory/flow-robot.mjs status           check the sign-in, write factory/runs/flow-robot/login.json
//   node factory/flow-robot.mjs show             bring the robot's Chrome on screen (it works off-screen; settings flowRobot.background)
//   node factory/flow-robot.mjs make <reel>      make every missing shot's takes (the dashboard runs this by itself)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { notify } from "./notify.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PROFILE = path.join(ROOT, "factory", ".flow-chrome");
export const FLOW_URL = "https://flow.google.com/";
const OUT = path.join(ROOT, "factory", "runs", "flow-robot");
/** The owner's real material photos (14 Dec 2026): material.jpg goes into every invisible-grill shot with room. */
const HOUSE_MATERIAL = path.join(ROOT, "factory", "house", "material");
const CHROME = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe", `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`].find((p) => fs.existsSync(p));

const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Starts the robot's own Chrome as a normal Chrome (its own profile), optionally with a local debugging port. */
export function startChrome({ debug = true, url = FLOW_URL } = {}) {
  if (!CHROME) throw new Error("Google Chrome is not installed (the robot uses the installed Chrome)");
  fs.mkdirSync(PROFILE, { recursive: true });
  // robot runs (debug port) work off-screen so the owner can use the PC; Chrome is told not to slow a hidden window down
  const bg = debug && background();
  const args = [`--user-data-dir=${PROFILE}`, "--no-first-run", "--no-default-browser-check",
    ...(bg ? ["--window-position=-32000,-32000", "--window-size=1400,1000", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] : ["--start-maximized"]),
    ...(debug ? [`--remote-debugging-port=${PORT}`, "--remote-debugging-address=127.0.0.1"] : []), url];
  return spawn(CHROME, args, { stdio: "ignore", detached: false });
}

/** Opens Flow in the robot's Chrome and attaches to it: { browser, ctx, page, proc }. */
export async function openFlow() {
  let browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null), proc = null;
  if (!browser) {
    proc = startChrome();
    for (let i = 0; i < 40 && !browser; i++) { await sleep(500); browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null); }
    if (!browser) throw new Error("the robot's Chrome did not start (is another copy of it open without the robot?)");
  }
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => /flow\.google\.com|labs\.google/.test(p.url())) ?? ctx.pages()[0] ?? await ctx.newPage();
  if (background()) await placeWindow(browser, page, false); // also hides a robot Chrome that was left on screen
  if (!/flow\.google\.com\/(?!about)/.test(page.url())) await page.goto(FLOW_URL, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  return { browser, ctx, page, proc };
}

/** settings.flowRobot.background (default true): the robot's Chrome works off-screen, out of the owner's way. */
function background() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, "factory", "settings.json"), "utf8")).flowRobot?.background !== false; } catch { return true; }
}

/** Moves the robot's Chrome window off-screen (show=false) or back on screen, maximized and in front (show=true). */
export async function placeWindow(browser, page, show) {
  const s = await browser.newBrowserCDPSession().catch(() => null);
  if (!s) return;
  try {
    const t = await page.context().newCDPSession(page);
    const { targetInfo } = await t.send("Target.getTargetInfo");
    const { windowId } = await s.send("Browser.getWindowForTarget", { targetId: targetInfo.targetId });
    await s.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
    if (show) {
      await s.send("Browser.setWindowBounds", { windowId, bounds: { left: 0, top: 0, width: 1400, height: 1000 } });
      await s.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "maximized" } });
      await page.bringToFront();
    } else await s.send("Browser.setWindowBounds", { windowId, bounds: { left: -32000, top: -32000, width: 1400, height: 1000 } });
  } catch { /* the window stays where it is */ }
}

/** `flow-robot show`: brings the robot's Chrome on screen to watch it (the next robot run hides it again). */
async function show() {
  const b = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null);
  if (!b) { console.log("The robot's Chrome is not open right now."); return; }
  const page = b.contexts()[0]?.pages().find((p) => /flow\.google\.com/.test(p.url())) ?? b.contexts()[0]?.pages()[0];
  if (page) await placeWindow(b, page, true);
  await b.close().catch(() => {});
  console.log("The robot's Chrome is on screen.");
}

/** Signed in? Flow sends signed-out visitors to /about or Google's sign-in page. */
export async function signedIn(page) {
  if (/accounts\.google\.com|flow\.google\.com\/about/.test(page.url())) return false;
  return !(await page.getByRole("button", { name: /create with google flow|sign in/i }).first().isVisible().catch(() => false));
}

// Sign-in status for the dashboard: factory/runs/flow-robot/login.json (local only, gitignored)
export const STATUS_FILE = path.join(OUT, "login.json");
/** "Google Account: Name (mail@x.com), Google membership" → { name, email } from Flow's account button. */
export function accountFrom(label) {
  const m = String(label ?? "").match(/^Google Account:\s*(.+?)\s*\(([^)]+)\)/);
  return m ? { name: m[1], email: m[2] } : null;
}
export async function saveStatus(page, extra = {}) {
  const ok = await signedIn(page);
  const label = ok ? await page.getByRole("button", { name: /^Google Account:/ }).first().getAttribute("aria-label").catch(() => null) : null;
  const st = { signedIn: ok, account: accountFrom(label), checkedAt: new Date().toISOString(), ...extra };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(STATUS_FILE, JSON.stringify(st, null, 2));
  return st;
}

/** Closes the robot's own Chrome if the robot started it (debugging port open); the owner's Chrome is never touched. */
async function closeRobotChrome() {
  const b = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null);
  if (!b) return;
  const s = await b.newBrowserCDPSession().catch(() => null);
  await s?.send("Browser.close").catch(() => {});
  for (let i = 0; i < 20 && await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).then((x) => { x.close(); return true; }).catch(() => false); i++) await sleep(500);
  await sleep(1500);
}

/** Opens Flow, checks the sign-in, writes login.json and leaves the robot's Chrome as it found it. */
async function status() {
  const { browser, page, proc } = await openFlow();
  await sleep(2500);
  const st = await saveStatus(page);
  if (proc) { await browser.newBrowserCDPSession().then((s) => s.send("Browser.close")).catch(() => {}); }
  await browser.close().catch(() => {});
  return st;
}

async function login() {
  console.log("The robot's own Chrome is opening on Google Flow. Sign in with the Google account that has your Flow\ncredits (press 'Create with Google Flow'), wait for Flow's projects page, then close that Chrome window.");
  await closeRobotChrome();
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(STATUS_FILE, JSON.stringify({ ...(fs.existsSync(STATUS_FILE) ? JSON.parse(fs.readFileSync(STATUS_FILE, "utf8")) : {}), loginOpenSince: new Date().toISOString() }, null, 2));
  const proc = startChrome({ debug: false });
  await new Promise((r) => proc.on("exit", r));
  // Chrome may hand the window to a copy already running with this profile: wait until the profile is free
  for (let i = 0; i < 3600 && await profileInUse(); i++) await sleep(2000);
  const st = await status();
  console.log(st.signedIn ? `Signed in${st.account ? ` as ${st.account.email}` : ""}: the robot can use Flow now.` : "Not signed in yet: run login again.");
  process.exit(st.signedIn ? 0 : 1);
}

/** Is a Chrome window open on the robot's profile (e.g. the sign-in window)? Chrome's lock file says so. */
async function profileInUse() {
  if (process.platform !== "win32") return fs.existsSync(path.join(PROFILE, "SingletonLock"));
  const lock = path.join(PROFILE, "lockfile");
  if (!fs.existsSync(lock)) return false;
  try { fs.rmSync(lock); return false; } catch { return true; } // Chrome holds it open while it runs
}

async function inspect() {
  fs.mkdirSync(OUT, { recursive: true });
  const { browser, page, proc } = await openFlow();
  await page.waitForTimeout(5000);
  const tag = process.argv.includes("--new") ? "new" : "home";
  if (tag === "new") {
    await page.getByRole("button", { name: /new project/i }).first().click().catch((e) => console.log("no New project button:", e.message));
    await page.waitForTimeout(6000);
  }
  await page.screenshot({ path: path.join(OUT, `${tag}.png`) });
  fs.writeFileSync(path.join(OUT, `${tag}.aria.yml`), await page.locator("body").ariaSnapshot().catch((e) => `aria failed: ${e.message}`));
  console.log(JSON.stringify({ url: page.url(), signedIn: await signedIn(page), files: [`factory/runs/flow-robot/${tag}.png`, `factory/runs/flow-robot/${tag}.aria.yml`] }));
  if (proc) { await browser.close().catch(() => {}); proc.kill(); }
}

// ------------------------------------------------------------------ make: every shot of a Flow reel
// Flow's page as mapped on 10 Dec 2026 (factory/runs/flow-robot/*.aria.yml): a project has an agent panel; its
// "Agent settings → Video defaults" hold model / aspect / outputs for THAT project; the agent repeats the prompt,
// asks "…costing N credits?" with Approve / Always approve in project / Reject, then puts the takes in the grid as
// tiles named by a short title; a tile's More options → Download → "720p Original size" saves the mp4.
export const ROBOT_DEFAULTS = { model: "Veo 3.1 - Lite", takes: 4, maxCreditsPerReel: 400, waitMinutes: 12, takeRetries: 3, shotAttempts: 3, autoRestarts: 3, restartAfterMinutes: 3 };
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
const nowIso = () => new Date().toISOString();

/** The credits the agent asks for: "…costing 40 credits?" → 40 (null if it does not say). */
export function askedCredits(text) {
  const m = String(text).match(/costing\s+([\d,]+)\s+credits?/i);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}
/** Google wants a person (sign-in, "verify it's you", a captcha): the robot must stop and call the owner. */
export function needsOwner(url, text) {
  if (/accounts\.google\.com|flow\.google\.com\/about/.test(url)) return "Google wants you to sign in again";
  if (/unusual traffic|verify it'?s you|i'?m not a robot|captcha/i.test(text)) return "Google is asking to check that a person is there (captcha)";
  return null;
}

class OwnerNeeded extends Error {}

/** Leave the agent settings sub-pages. A "Back" button can show while its panel still slides and not take a click
 *  (14 Dec 2026: the robot waited 30 s and stopped): a short click, else Escape. */
async function backOut(page) {
  for (let i = 0; i < 3 && await page.getByRole("button", { name: "Back" }).first().isVisible().catch(() => false); i++) {
    await page.getByRole("button", { name: "Back" }).first().click({ timeout: 5000 }).catch(() => page.keyboard.press("Escape").catch(() => {}));
    await sleep(600);
  }
}

async function setDefaults(page, takes, model) {
  await backOut(page);
  // a new Flow account starts with the agent panel closed (TriKnot, 11 Dec 2026): open it with the "Flow Agent" button
  if (!(await page.getByRole("button", { name: "Agent settings" }).isVisible().catch(() => false))) {
    await page.getByRole("button", { name: "Flow Agent", exact: true }).click().catch(() => {});
    await page.getByRole("button", { name: "Agent settings" }).waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  }
  await page.getByRole("button", { name: "Agent settings" }).click(); await sleep(800);
  await page.getByRole("button", { name: /^Video defaults/ }).click(); await sleep(800);
  for (const n of [model, "9:16", `x${takes}`]) {
    const radio = page.getByRole("radio", { name: n, exact: true });
    let ok = false;
    for (let i = 0; i < 4 && !ok; i++) {
      if (!(await radio.isChecked().catch(() => false))) await radio.locator("xpath=..").click();
      await sleep(700); // Flow saves the default and redraws the panel
      ok = await radio.isChecked().catch(() => false);
    }
    if (!ok) throw new Error(`could not set Flow's video default "${n}"`);
  }
  await backOut(page);
}

const closeMenus = async (page) => { for (let i = 0; i < 3; i++) { await page.keyboard.press("Escape"); await sleep(250); } };
// video tiles of the project grid, newest first (uploaded ingredient images have no play icon; the agent panel's
// "Media options gallery" is not a grid tile)
const tiles = (page) => page.locator("flow-grid-tile-container").filter({ hasText: /play_circle|Failed/ });
/** The titles of the tiles, newest first. Flow keeps only about 32 tiles on the page, so COUNTING them stops working in
 *  a big project (shot 7 of the glass reel: 4 takes made, robot saw none, sent it again). New takes are found as the
 *  tiles above the titles that were at the top before the shot was sent. */
const tileLabels = (page) => tiles(page).evaluateAll((ts) => ts.map((t) => t.getAttribute("aria-label") ?? ""));
/** How many tiles are newer than `mark` (the top titles before sending); null when the mark left the page. A number
 *  is an old-style tile count (runs before 10 Dec 2026). */
/** A prompt that names "the reference images" while none were attached makes Flow's agent stop and ask for them
 *  (TriKnot account, 11 Dec 2026: no reel had an ingredients/ folder yet). Those words go when the pictures are missing. */
export function withoutMissingRefs(prompt, attached = []) {
  const has = (id) => attached.includes(id) || attached.includes(`${id}-face`);
  let out = String(prompt).replace(/\bThe ([\w-]+) is the same person as in the reference images: /g, (m, id) => has(id) ? m : `The ${id}: `);
  if (!attached.length) out = out.replace(/exactly the same person as in the reference images/g, "the same person").replace(/,? ?(as|like) (shown )?in the reference images?/g, "");
  // the real material photo (14 Dec 2026): its sentence only when the photo went in
  if (!attached.includes("material")) out = out.replace(/ ?The cables and their ceiling track look exactly like the real grill in the reference photo\./g, "");
  return out;
}
/** Flow's "…costing N credits?" question: radios in a radiogroup (first account, 10 Dec 2026) or buttons in a group
 *  (TriKnot account, 11 Dec 2026). */
const perms = (page) => page.getByRole("radiogroup", { name: "Permission options" }).or(page.getByRole("group", { name: "Permission options" }));
async function choose(ask, name) {
  const radio = ask.getByRole("radio", { name, exact: true });
  if (await radio.count()) return radio.first().click();
  return ask.getByRole("button", { name, exact: true }).first().click();
}
export function newSince(now, mark) {
  if (typeof mark === "number") return Math.max(0, now.length - mark);
  if (!mark?.length) return now.length;
  const need = Math.min(mark.length, 3);
  for (let k = 0; k < now.length; k++) {
    const m = Math.min(mark.length, now.length - k); if (m < need) break;
    let ok = true; for (let j = 0; j < m && ok; j++) ok = now[k + j] === mark[j];
    if (ok) return k;
  }
  return null;
}
const newTileCount = async (page, mark) => newSince(await tileLabels(page), mark) ?? 0;
const MORE = 'button[aria-label="More options"]', RETRY = 'button[aria-label="Retry"]';
/** State of one video tile: "ready" (has its menu), "failed" (Flow's "Sorry, this video failed…" with Retry), "making". */
async function tileState(tile) {
  if (await tile.locator(MORE).count()) return "ready";
  if (await tile.locator(RETRY).count() || /Failed/.test(await tile.innerText().catch(() => ""))) return "failed";
  return "making";
}

/** An ingredient picture: the reel's own ingredients/<name>.png|jpg|webp, else the house one (the real material photo). */
export function ingredientFile(dir, name) {
  for (const d of [path.join(dir, "ingredients"), HOUSE_MATERIAL]) {
    const f = fs.existsSync(d) && fs.readdirSync(d).find((x) => path.parse(x).name === name && /\.(png|jpe?g|webp)$/i.test(x));
    if (f) return path.join(d, f);
  }
  return null;
}

async function attachIngredient(page, file) {
  await page.getByRole("button", { name: "Add ingredients to the prompt box" }).click(); await sleep(1200);
  const fc = page.waitForEvent("filechooser", { timeout: 15000 });
  await page.getByRole("button", { name: "Upload media" }).click();
  await (await fc).setFiles(file);
  // the uploaded picture's option: "Uploading x.png Image" while it goes up, then "x.png Image" (an "image" icon word
  // may come first for a moment: "image x.png Image"). Found live on 14 Dec 2026, the first reel with ingredients.
  const esc = path.basename(file).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const opt = page.getByRole("listbox", { name: "Asset list" }).getByRole("option", { name: new RegExp(`^(image\\s+)?${esc}\\b`, "i") });
  await opt.first().waitFor({ timeout: 60000 });
  await opt.first().click(); await sleep(600);
  await page.getByRole("button", { name: "Add to prompt" }).click(); await sleep(1000);
}

/**
 * Downloads one take to `out` and returns Flow's file name. Chrome is told where to save right before each download
 * (Playwright's own temp folder vanished when another tool attached to the robot's Chrome: "ENOENT copyfile").
 */
async function downloadTile(page, tile, out) {
  const dir = path.join(OUT, "downloads"); fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().browser().newBrowserCDPSession();
  try {
    await cdp.send("Browser.setDownloadBehavior", { behavior: "allowAndName", downloadPath: dir, eventsEnabled: true });
    let guid = null, name = null, timer;
    const finished = new Promise((res, rej) => {
      cdp.on("Browser.downloadWillBegin", (e) => { if (!guid) { guid = e.guid; name = e.suggestedFilename; } });
      cdp.on("Browser.downloadProgress", (e) => {
        if (e.guid !== guid) return;
        if (e.state === "completed") res(path.join(dir, guid));
        if (e.state === "canceled") rej(new Error("Chrome cancelled the download"));
      });
      timer = setTimeout(() => rej(new Error("the download did not finish in 90 seconds")), 90000); // an 8 s clip takes seconds
    });
    await closeMenus(page);
    await tile.hover(); await sleep(400);
    await tile.getByRole("button", { name: "More options" }).click({ force: true }); await sleep(800);
    await page.getByRole("menuitem", { name: "Download" }).click(); await sleep(800);
    await page.getByRole("menuitem", { name: /720p/ }).click();
    const file = await finished.finally(() => clearTimeout(timer));
    fs.copyFileSync(file, out); fs.rmSync(file, { force: true });
    return name;
  } finally {
    await closeMenus(page);
    await cdp.detach().catch(() => {});
  }
}

/** A take that fails to download is tried again (never a reason to send the shot again and pay twice). */
async function downloadTake(page, tile, out, tries = 3) {
  for (let i = 1; ; i++) {
    try { return await downloadTile(page, tile, out); }
    catch (e) { if (i >= tries) throw e; await sleep(5000); }
  }
}

/**
 * Makes the clips of reel `id` in Google Flow: one Flow project per reel, every shot without a clip gets `takes`
 * takes, each saved as clips/NN<a-d>-<Flow title>.mp4. Progress in flow.json "robot". When every shot has a clip the
 * reel becomes clips-uploaded (the dashboard then starts Claude: clip check, edit, render, self-check).
 */
export async function make(id, opts = {}) {
  const dir = path.join(ROOT, "factory", "reels", id), mp = path.join(dir, "meta.json"), fp = path.join(dir, "flow.json");
  const meta = readJson(mp, {}), flow = readJson(fp, null);
  if (!flow || !meta.flow || meta.status !== "uploading") throw new Error(`reel "${id}" is not a Flow reel waiting for clips (status ${meta.status})`);
  const cfg = { ...ROBOT_DEFAULTS, ...(readJson(path.join(ROOT, "factory", "settings.json"), {}).flowRobot ?? {}), ...opts };
  // one reel may get its own cap: flow.json "maxCredits" (top level, so the robot's own saves never overwrite it)
  if (flow.maxCredits && opts.maxCreditsPerReel == null) cfg.maxCreditsPerReel = flow.maxCredits;
  // and its own takes: flow.json "takes". A run started with --takes / --max-credits pins both on the reel, so the
  // dashboard's own restarts keep them (14 Dec 2026: a restart used settings' 2 takes on a 1-take reel, twice the cost)
  if (flow.takes && opts.takes == null) cfg.takes = flow.takes;
  if (opts.takes != null || opts.maxCreditsPerReel != null) {
    const f = readJson(fp, flow);
    if (opts.takes != null) f.takes = opts.takes;
    if (opts.maxCreditsPerReel != null) f.maxCredits = opts.maxCreditsPerReel;
    writeJson(fp, f);
  }
  const { takeName, missingShots, VIDEO_EXT } = await import("./flow-inbox.mjs");
  const { shotIngredients } = await import("./flow.mjs");
  const cdir = path.join(dir, "clips"); fs.mkdirSync(cdir, { recursive: true });
  const r = { ...(flow.robot ?? {}) };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
  if (r.state === "running" && r.pid && r.pid !== process.pid && alive(r.pid)) throw new Error(`the Flow robot is already making this reel (pid ${r.pid})`);
  const save = (patch) => { Object.assign(r, patch, { at: nowIso() }); const f = readJson(fp, flow); f.robot = r; writeJson(fp, f); };
  const note = (text, status) => { const m = readJson(mp, {}); if (status) m.status = status; m.statusHistory = [...(m.statusHistory ?? []), { at: nowIso(), status: status ?? m.status, note: text }]; writeJson(mp, m); };
  const todo = flow.shots.filter((s) => missingShots(cdir, [s]).length).filter((s) => !opts.shots || opts.shots.includes(s.n));
  if (!todo.length) { save({ state: "done" }); return { reel: id, done: 0, note: "every shot already has a clip" }; }
  r.spent ??= 0;
  save({ state: "running", pid: process.pid, takes: cfg.takes, model: cfg.model, error: null, total: todo.length });
  const { browser, page } = await openFlow();
  try {
    await sleep(3000);
    const who = needsOwner(page.url(), await page.locator("body").innerText().catch(() => ""));
    const st0 = await saveStatus(page).catch(() => ({ signedIn: false }));
    if (who || !st0.signedIn) throw new OwnerNeeded(who ?? "Google wants you to sign in again (dashboard: API keys → Google Flow → Sign in)");
    // one Flow project per reel
    if (r.project) await page.goto(r.project, { waitUntil: "domcontentloaded" });
    else {
      await page.goto(FLOW_URL, { waitUntil: "domcontentloaded" }); await sleep(3000);
      await page.getByRole("button", { name: "New project" }).click();
      await page.waitForURL(/\/project\//, { timeout: 30000 }); await sleep(3000);
      const title = page.getByRole("textbox", { name: "Editable text" });
      if (await title.isVisible().catch(() => false)) { await title.click(); await title.fill(id.slice(0, 60)); await title.press("Enter").catch(() => {}); }
      save({ project: page.url().replace(/\/(tools|trash)$/, "") });
    }
    await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
    await setDefaults(page, cfg.takes, cfg.model);
    let done = 0;
    for (const s of todo) {
      save({ shot: s.n, note: `shot ${s.n}: sending` });
      await closeMenus(page);
      if (await page.getByRole("button", { name: "Clear prompt" }).isVisible().catch(() => false)) await page.getByRole("button", { name: "Clear prompt" }).click();
      // ingredient images the owner made: factory/reels/<id>/ingredients/<name>.png|jpg|webp; the real material photo
      // ("material") comes from factory/house/material/ when the reel has none of its own (14 Dec 2026). At most 3 go
      // in: a picture that is missing makes room for the next one (the material photo is 4th in line).
      const attached = [];
      for (const name of shotIngredients(s, flow, 4)) {
        if (attached.length >= 3) break;
        const f = ingredientFile(dir, name);
        if (!f) continue;
        // Flow drops a picture its policy refuses (a child's photo, 14 Dec 2026): the upload vanishes and the option
        // never shows up. The shot goes on without that picture instead of the robot stopping.
        try { await attachIngredient(page, f); attached.push(name); }
        catch (e) { await page.keyboard.press("Escape").catch(() => {}); await sleep(800); save({ note: `shot ${s.n}: Flow did not take ${path.basename(f)} (${String(e.message).split("\n")[0].slice(0, 80)}); sent without it` }); }
      }
      const prompt = withoutMissingRefs(s.prompt, attached);
      // Failures are retried by the robot itself (owner, 10 Dec 2026: "if it failed it should automatically restart"):
      //  - a take Flow failed ("Sorry, this video failed to generate", refunded) → its Retry button, up to takeRetries;
      //  - a shot with no take at all, or an agent that did not start → the shot is sent again, up to shotAttempts.
      let files = [];
      for (let attempt = 1; attempt <= (cfg.shotAttempts ?? 3) && !files.length; attempt++) {
        try {
        let before;
        // a shot already sent is collected from the reel's own Flow project, however long ago (its takes stay there)
        if (r.pending?.shot === s.n && Date.now() - Date.parse(r.pending.at) < 7 * 24 * 60 * 60000) before = r.pending.before;
        else {
          const est = cfg.takes * (cfg.creditsPerTake ?? 10);
          if (r.spent + est > cfg.maxCreditsPerReel) throw new Error(`shot ${s.n} would use about ${est} credits: over this reel's ${cfg.maxCreditsPerReel}-credit cap (settings.flowRobot.maxCreditsPerReel, or flow.json maxCredits for one reel), ${r.spent} already used`);
          before = (await tileLabels(page)).slice(0, 8); // the titles on top now; new takes come in above them
          // a question left open by an earlier run (the agent waits on it and hides "Start generation"): say no to it
          if (await perms(page).count() && await page.getByRole("button", { name: "Stop" }).isVisible().catch(() => false)) {
            await choose(perms(page).last(), "Reject").catch(() => {}); await sleep(3000);
          }
          const asks0 = await perms(page).count();
          const started = (t) => (t.match(/generations? (has|have) started/gi) ?? []).length;
          const started0 = started(await page.locator("body").innerText());
          // the prompt box's name changes with the panel ("What do you want to create?", agent on: "Describe your goal",
          // after a first message: "What’s next?"); fall back to the last textbox that is not the title or search
          let box = page.getByRole("textbox", { name: /^(What do you want to create\?|Describe your goal|What.s next\?)$/ });
          if (!(await box.first().isVisible().catch(() => false))) box = page.getByRole("textbox").filter({ hasNot: page.locator("[aria-label='Search']") }).last();
          else box = box.first();
          await box.click(); await box.fill(prompt); await sleep(600);
          await page.getByRole("button", { name: "Start generation" }).click();
          save({ pending: { shot: s.n, before, at: nowIso() } });
          // the agent answers with a NEW "…costing N credits?" question, or (when approval is on for the project)
          // just starts: "Video generation(s) has/have started"
          let asked = null, t0 = Date.now();
          for (;;) {
            await sleep(2000);
            const panel = await page.locator("body").innerText();
            const who2 = needsOwner(page.url(), panel); if (who2) throw new OwnerNeeded(who2);
            if (await perms(page).count() > asks0) {
              const ask = perms(page).last();
              asked = askedCredits(panel.slice(Math.max(0, panel.lastIndexOf("costing") - 300))) ?? est;
              if (r.spent + asked > cfg.maxCreditsPerReel) {
                await choose(ask, "Reject"); save({ pending: null });
                throw new Error(`shot ${s.n} would use ${asked} credits: over this reel's ${cfg.maxCreditsPerReel}-credit cap (settings.flowRobot.maxCreditsPerReel, or flow.json maxCredits for one reel), ${r.spent} already used`);
              }
              await choose(ask, "Approve");
              break;
            }
            if (started(panel) > started0) { asked = est; break; }
            const busy = await page.getByRole("button", { name: "Stop" }).isVisible().catch(() => false);
            if (!busy && /get more credits|fits your balance|not enough credits|out of credits/i.test(panel.slice(-600))) { save({ pending: null }); throw new Error(`shot ${s.n}: Flow credits too low for ${cfg.model}: the Flow account does not have enough credits left (nothing was spent). Add credits or wait for them to renew, then Try again.`); }
            if ((!busy && Date.now() - t0 > 15000) || Date.now() - t0 > 180000) { save({ pending: null }); throw new Error(`shot ${s.n}: Flow's agent did not start the video (it said: ${panel.slice(-300).replace(/\s+/g, " ")})`); }
          }
          save({ spent: r.spent + asked, note: `shot ${s.n}: generating ${cfg.takes} takes (about ${asked} credits)` });
        }
          // wait for the takes; failed ones are retried in place
          const t0 = Date.now();
          let retries = 0, lastRetry = 0, last = { ready: 0, making: 0, failed: 0 };
          const states = async () => { const n = await newTileCount(page, before), st = []; for (let i = 0; i < n; i++) st.push(await tileState(tiles(page).nth(i))); return st; };
          for (;;) {
            const st = await states();
            const ready = st.filter((x) => x === "ready").length, making = st.filter((x) => x === "making").length, failed = st.filter((x) => x === "failed").length;
            last = { ready, making, failed };
            save({ note: `shot ${s.n}: waiting for Flow (${Math.round((Date.now() - t0) / 1000)} s, ${ready} take${ready === 1 ? "" : "s"} ready, ${cfg.takes} wanted${failed ? `, ${failed} failed` : ""}${retries ? `, ${retries} retried` : ""})` });
            if (ready >= cfg.takes) break;
            if (failed && retries < (cfg.takeRetries ?? 3) && Date.now() - lastRetry > 20000) {
              const est1 = cfg.creditsPerTake ?? 10;
              if (r.spent + est1 <= cfg.maxCreditsPerReel) {
                const idx = st.indexOf("failed"), asks1 = await perms(page).count();
                await closeMenus(page);
                await tiles(page).nth(idx).hover().catch(() => {});
                await tiles(page).nth(idx).locator(RETRY).first().click({ force: true });
                retries++; lastRetry = Date.now();
                // Flow refunds the failed take and charges the retry: the reel's total does not move (counting each retry
                // made the TriKnot reel look 30 credits dearer than it was, 11 Dec 2026, and would have hit the cap early)
                save({ spent: r.spent, note: `shot ${s.n}: take failed in Flow, retry ${retries}` });
                await sleep(4000);
                if (await perms(page).count() > asks1) await choose(perms(page).last(), "Approve").catch(() => {});
                continue;
              }
            }
            const gaveUp = failed && (retries >= (cfg.takeRetries ?? 3) || r.spent + (cfg.creditsPerTake ?? 10) > cfg.maxCreditsPerReel);
            // a take still generating has no play/failed mark yet, so it is not in `st` at all: wait for every take
            // (shot 6 of the glass reel kept 1 take of 4 because the robot stopped at the first finished one)
            if (!making && ready + failed >= cfg.takes && (!failed || gaveUp)) break; // nothing more will come
            if (Date.now() - t0 > cfg.waitMinutes * 60000) break;
            await sleep(10000);
            const txt = await page.locator("body").innerText().catch(() => "");
            const w = needsOwner(page.url(), txt); if (w) throw new OwnerNeeded(w);
          }
          // takes that stayed failed were refunded by Flow: take them off the reel's total
          if (last.failed) { r.spent = Math.max(0, r.spent - last.failed * (cfg.creditsPerTake ?? 10)); save({ spent: r.spent }); }
          await sleep(3000);
          // the newest tiles come first in the grid; failed tiles are skipped
          const newTiles = await newTileCount(page, before);
          for (let i = 0; i < newTiles; i++) {
            const tile = tiles(page).nth(i);
            if (await tileState(tile) !== "ready") continue;
            save({ note: `shot ${s.n}: downloading take ${i + 1} of ${newTiles} (${files.length} saved)` });
            const tmp = path.join(cdir, `.robot-${s.n}-${i}.mp4`);
            const title = await downloadTake(page, tile, tmp).catch((e) => { save({ note: `shot ${s.n}: take ${i + 1} would not download (${e.message}), skipped` }); return null; });
            if (title === null) continue;
            const out = path.join(cdir, takeName(cdir, s.n, title || `flow-${i}.mp4`));
            fs.renameSync(tmp, out); files.push(path.basename(out));
          }
          // takes still being made, or made but not downloaded: they are paid for. Sending the shot again would pay twice,
          // so the robot stops here and keeps the shot pending; the next robot run collects them.
          if (!files.length && (last.making > 0 || last.ready > 0)) throw new OwnerNeeded(`shot ${s.n}: Flow is still making the takes (or they would not download) after ${cfg.waitMinutes} minutes. Not sending it again (that would pay twice): start the robot again later and it collects them.`);
          if (!files.length) throw new Error(`shot ${s.n}: no take came back from Flow (all failed or ${cfg.waitMinutes} minutes passed)`);
        } catch (e) {
          if (e instanceof OwnerNeeded || /credit cap|over this reel|credits too low/.test(e.message) || attempt >= (cfg.shotAttempts ?? 3)) throw e;
          r.pending = null;
          save({ pending: null, note: `shot ${s.n}: ${e.message} → sending it again (attempt ${attempt + 1} of ${cfg.shotAttempts ?? 3})` });
          note(`Flow robot: shot ${s.n} failed (${e.message}); trying again by itself`);
          await closeMenus(page);
          await sleep(15000);
        }
      }
      done++;
      save({ done, pending: null, restarts: 0, note: `shot ${s.n}: ${files.length} takes saved (${files.join(", ")})` });
      note(`Flow robot: shot ${s.n} → ${files.length} takes`);
    }
    const missing = missingShots(cdir, flow.shots);
    if (!missing.length) { save({ state: "done", note: `all ${flow.shots.length} shots have takes` }); note(`Flow robot made every shot (${r.spent} credits)`, "clips-uploaded"); }
    else save({ state: "partial", stoppedAt: nowIso(), note: `shots ${missing.join(", ")} still have no clip` });
    return { reel: id, done, missing, spent: r.spent, status: missing.length ? "uploading" : "clips-uploaded" };
  } catch (e) {
    const owner = e instanceof OwnerNeeded;
    const retryable = !owner && !/credit cap|over this reel|credits too low|not a Flow reel|already making/.test(e.message);
    save({ state: "stopped", error: e.message, needsOwner: owner, retryable, stoppedAt: nowIso() });
    note(`Flow robot stopped: ${e.message}${owner ? " (sign in from the dashboard, then Try again)" : retryable ? " (the dashboard restarts it by itself in a few minutes)" : ""}`);
    // Google wants the owner, or the credits / cap stop it: the reel waits until the owner acts
    if (owner || !retryable) notify("flow", `The Flow robot stopped on reel ${id}: ${e.message}. ${owner ? "Sign in to Google Flow again (dashboard: API keys page)." : "Top up the Flow credits or upload the clips by hand."}`, { reel: id, key: `flow:${id}:${e.message.slice(0, 40)}` });
    if (owner) await placeWindow(browser, page, true); // Google wants the owner: show the window
    throw e;
  } finally {
    for (const f of fs.readdirSync(cdir).filter((x) => x.startsWith(".robot-"))) fs.rmSync(path.join(cdir, f), { force: true });
    await browser.close().catch(() => {}); // disconnects only: the robot's Chrome stays open for the next reel
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
  if (cmd === "login") await login();
  else if (cmd === "show") await show();
  else if (cmd === "inspect") await inspect();
  else if (cmd === "status") { try { console.log(JSON.stringify(await status())); process.exit(0); } catch (e) { console.error(`flow-robot: ${e.message}`); process.exit(1); } }
  else if (cmd === "make") {
    const o = {}; if (arg("takes")) o.takes = Number(arg("takes")); if (arg("shots")) o.shots = arg("shots").split(",").map(Number); if (arg("max-credits")) o.maxCreditsPerReel = Number(arg("max-credits"));
    try { console.log(JSON.stringify(await make(process.argv[3], o))); process.exit(0); }
    catch (e) { console.error(`flow-robot: ${e.message}`); process.exit(1); }
  }
  else { console.log("usage: node factory/flow-robot.mjs login | status | inspect [--new] | make <reel> [--takes N] [--shots 1,2] [--max-credits N]"); process.exit(1); }
}
