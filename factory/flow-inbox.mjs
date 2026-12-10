// Free Google Flow pickup (owner, 10 Dec 2026: "i don't want to pay anywhere"). The owner (or Claude in their own
// Chrome, factory/FLOW-CHROME.md) makes the clips on the Flow website and downloads them to the normal Downloads
// folder. The factory copies each new download into the waiting Flow reel as clips/NN<take>-<name>.mp4:
//   1. a file named for its shot ("03.mp4", "shot 3.mp4") keeps that number;
//   2. else Flow's own file name, a short title of the prompt ("Man_turning_key_in_lock_89c04dec.mp4"), is matched to
//      the shot whose words it shares most;
//   3. else it goes to the shot marked "making now" in the dashboard;
//   4. else it waits in the inbox list until the owner picks the shot.
// Downloads are copied, never moved or deleted. A file seen once (same bytes) is never taken twice.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

export const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv)$/i;
const STOP = new Set("a an the of in on at to and or with into from by for its his her their is are be this that over under up down near off out very slowly slow camera shot video vertical seconds".split(" "));

/** The Downloads folder (settings.flowInbox.dir wins). */
export function inboxDir(cfg = {}) {
  return cfg.dir ? path.resolve(cfg.dir.replace(/^~/, os.homedir())) : path.join(os.homedir(), "Downloads");
}

const stem = (w) => w.replace(/(ing|ed|es|s)$/, "").replace(/(.)\1$/, "$1");
/** Content words of a text, stemmed. */
export function words(text) {
  return String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)).map(stem);
}

/** The title words of a Flow download: "Man_turning_key_in_lock_89c04dec.mp4" → man, turn, key, lock. */
export function fileWords(name) {
  const base = path.parse(name).name.replace(/^\d{1,2}[a-z]?-/, "").replace(/[_ -][0-9a-f]{8}$/i, "").replace(/\s*\(\d+\)$/, "");
  return words(base.replace(/[_…-]+/g, " "));
}

/** Shot number written in the file name ("03.mp4", "shot_3.mp4", "03b.mp4"), or 0. */
export function namedShot(name, count) {
  const n = parseInt(path.parse(name).name.match(/^(?:shot|clip)?[\s_-]*(\d{1,2})(?!\d)[a-z]?(?:$|[\s_.-])/i)?.[1] ?? "", 10);
  return n > 0 && n <= count ? n : 0;
}

/**
 * Which shot a Flow download belongs to by its title words: { n, score, margin } or null when unsure.
 * score = share of the title's words found in the shot (subject, action, must, beat, prompt start).
 */
export function matchShot(name, shots) {
  const fw = [...new Set(fileWords(name))];
  if (fw.length < 2) return null;
  const scored = shots.map((s) => {
    const main = new Set(words(`${s.subject ?? ""} ${s.action ?? ""} ${(s.must ?? []).join(" ")} ${s.camera ?? ""} ${s.theme ?? ""}`));
    const all = new Set([...main, ...words(s.prompt)]);
    const score = fw.reduce((t, w) => t + (main.has(w) ? 1 : all.has(w) ? 0.5 : 0), 0) / fw.length;
    return { n: s.n, score };
  }).sort((a, b) => b.score - a.score);
  const [best, next] = scored;
  if (!best) return null;
  const margin = best.score - (next?.score ?? 0);
  return best.score >= 0.5 && margin >= 0.15 ? { n: best.n, score: +best.score.toFixed(2), margin: +margin.toFixed(2) } : null;
}

export const sha1 = (file) => createHash("sha1").update(fs.readFileSync(file)).digest("hex");

/** The next free take name for shot n: 03a-…, 03b-… */
export function takeName(cdir, n, name) {
  const pre = String(n).padStart(2, "0");
  const used = new Set((fs.existsSync(cdir) ? fs.readdirSync(cdir) : []).filter((f) => f.startsWith(pre)).map((f) => f.slice(2, 3)));
  const letter = [..."abcdefghijklmnopqrstuvwxyz"].find((l) => !used.has(l)) ?? "z";
  return `${pre}${letter}-${path.parse(name).name.replace(/^\d{1,2}[a-z]?-/, "").replace(/[^\w.-]+/g, "_").slice(0, 60)}${path.extname(name).toLowerCase()}`;
}

/**
 * One pass over the inbox for one reel. `state` is flow.json "inbox" ({ since, active, seen: {sha: shot}, waiting });
 * returns { added: [{file, n, how}], waiting: [names], state }. Files still downloading (.crdownload, or changed in
 * the last `settleMs`) are left for the next pass.
 */
export function scanInbox({ dir, cdir, shots, state = {}, now = Date.now(), settleMs = 4000, assign = {} }) {
  const st = { seen: {}, waiting: [], ...state };
  const since = st.since ? Date.parse(st.since) : 0;
  const added = [], waiting = [];
  if (!fs.existsSync(dir)) return { added, waiting, state: st, error: `no folder ${dir}` };
  fs.mkdirSync(cdir, { recursive: true });
  const have = new Set(fs.readdirSync(cdir).filter((f) => VIDEO_EXT.test(f)).map((f) => st.clipSha?.[f]).filter(Boolean));
  for (const name of fs.readdirSync(dir)) {
    if (!VIDEO_EXT.test(name)) continue;
    const file = path.join(dir, name);
    let stat; try { stat = fs.statSync(file); } catch { continue; }
    if (!stat.isFile() || stat.mtimeMs < since || now - stat.mtimeMs < settleMs || stat.size < 10000) continue;
    const key = `${name}|${stat.size}|${Math.round(stat.mtimeMs)}`;
    if (st.seenKeys?.includes(key)) continue;
    const sha = sha1(file);
    if (st.seen[sha] || have.has(sha)) { st.seenKeys = [...(st.seenKeys ?? []), key].slice(-500); continue; }
    let n = Number(assign[name]) || 0, how = n ? "picked" : "";
    if (!n) { n = namedShot(name, shots.length); how = n ? "name" : ""; }
    if (!n) { const m = matchShot(name, shots); if (m) { n = m.n; how = `title (${m.score})`; } }
    if (!n && st.active) { n = st.active; how = "making now"; }
    if (!n) { waiting.push(name); continue; }
    const out = takeName(cdir, n, name);
    fs.copyFileSync(file, path.join(cdir, out));
    st.seen[sha] = n;
    st.clipSha = { ...(st.clipSha ?? {}), [out]: sha };
    st.seenKeys = [...(st.seenKeys ?? []), key].slice(-500);
    added.push({ file: name, clip: out, n, how });
  }
  st.waiting = waiting;
  if (added.length) st.lastAdded = new Date(now).toISOString();
  return { added, waiting, state: st };
}

/** Shots that have no clip yet. */
export function missingShots(cdir, shots) {
  const files = fs.existsSync(cdir) ? fs.readdirSync(cdir).filter((f) => VIDEO_EXT.test(f)) : [];
  return shots.filter((s) => !files.some((f) => parseInt(f, 10) === s.n)).map((s) => s.n);
}
