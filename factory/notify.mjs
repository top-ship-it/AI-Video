// Owner notifications (12 Dec 2026): on a server nobody sits at the dashboard, so the factory tells the owner on
// Telegram when something waits for them: a reel ready for approval, the Flow robot stopped for the owner (Google
// sign-in / captcha, out of credits), a scheduled run that couldn't start (e.g. Claude logged out), a failed render or run.
//
// Opt-in: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env.local (never printed). settings.json "notify":
//   { "enabled": true, "events": { "ready": true, "flow": true, "failed": true, "login": true }, "url": "https://factory.example.com" }
// Missing "notify" = everything on once the two keys exist. "url" (else the first DASHBOARD_ORIGINS) makes the message
// link to the reel page. The same message key is sent at most once in 6 hours, so a stuck problem doesn't spam.
//
//   import { notify } from "./notify.mjs";   notify("ready", "Reel … is ready", { reel: id, key: `ready:${id}` })
//   node factory/notify.mjs test               send a test message (the dashboard's Test button runs this)
//   node factory/notify.mjs send <event> <key> <text> [reel]   (used by notify(): a detached child, so a CLI can exit)
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATE = path.join(ROOT, "factory", "runs", "notify.json");
const QUIET_MS = 6 * 3600e3;
export const NOTIFY_EVENTS = ["ready", "flow", "failed", "login"];

function envValue(name) {
  if (process.env[name]) return process.env[name];
  try {
    const line = fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/).find((l) => l.trim().startsWith(`${name}=`));
    const v = line?.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
    return v && !/paste|your_|xxxx/i.test(v) ? v : undefined;
  } catch { return undefined; }
}
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const cfg = () => readJson(path.join(ROOT, "factory", "settings.json"), {}).notify ?? {};

/** Is a channel set up? → { ok, why } (never the token itself). */
export function notifyReady() {
  if (!envValue("TELEGRAM_BOT_TOKEN") || !envValue("TELEGRAM_CHAT_ID")) return { ok: false, why: "add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID on the API keys page" };
  if (cfg().enabled === false) return { ok: false, why: "notifications are switched off (settings.json notify.enabled)" };
  return { ok: true };
}

function link(reel) {
  const base = (cfg().url || String(process.env.DASHBOARD_ORIGINS ?? "").split(",")[0] || "").trim().replace(/\/+$/, "");
  return base ? `${base}/#/${reel ? `reel/${reel}` : "overview"}` : "";
}

/** Send now (awaits Telegram). Returns { ok, error? }. Never throws. */
export async function send(text, reel) {
  const token = envValue("TELEGRAM_BOT_TOKEN"), chat = envValue("TELEGRAM_CHAT_ID");
  if (!token || !chat) return { ok: false, error: "TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID missing" };
  const url = link(reel);
  const body = { chat_id: chat, text: `Top Grills reel factory\n${text}${url ? `\n${url}` : ""}`.slice(0, 3900), disable_web_page_preview: true };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    return j.ok ? { ok: true } : { ok: false, error: String(j.description ?? `HTTP ${r.status}`).replace(token, "<token>") };
  } catch (e) { return { ok: false, error: String(e?.message ?? e).replace(token, "<token>") }; }
}

/** Fire and forget: checks the switches and the 6-hour quiet window, then sends from a detached child process so the
 *  caller (a short CLI run, the dashboard) never waits or fails because of Telegram. */
export function notify(event, text, { reel, key } = {}) {
  try {
    const c = cfg();
    if (!notifyReady().ok || c.events?.[event] === false) return false;
    const k = key ?? `${event}:${reel ?? text.slice(0, 60)}`;
    const st = readJson(STATE, {}), now = Date.now();
    if (st[k] && now - st[k] < QUIET_MS) return false;
    st[k] = now;
    for (const [x, t] of Object.entries(st)) if (now - t > 7 * 864e5) delete st[x];
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    fs.writeFileSync(STATE, JSON.stringify(st, null, 1));
    const child = spawn(process.execPath.includes("bun") ? "node" : process.execPath, [fileURLToPath(import.meta.url), "send", event, k, text, reel ?? ""],
      { cwd: ROOT, detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch { return false; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...a] = process.argv.slice(2);
  if (cmd === "test") {
    const r = notifyReady().ok ? await send("Test message: notifications work. You will hear from the factory here when a reel is ready or something needs you.") : { ok: false, error: notifyReady().why };
    console.log(JSON.stringify(r));
    process.exit(r.ok ? 0 : 1);
  } else if (cmd === "send") {
    const [event, key, text, reel] = a;
    const r = await send(text, reel || undefined);
    if (!r.ok) {
      const log = path.join(ROOT, "factory", "runs", "notify-errors.log");
      try { fs.appendFileSync(log, `${new Date().toISOString()} ${event} ${key}: ${r.error}\n`); } catch {}
    }
  } else {
    console.log("Usage: node factory/notify.mjs test | send <event> <key> <text> [reel]");
    process.exit(2);
  }
}
