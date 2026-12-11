// Does every brand fact really reach the reel? Run:  node factory/tests/facts-flow.test.mjs [--render]
// Never touches the real facts or real reels: it uses a COPY of facts.json (REEL_FACTS_FILE) and a hidden test reel
// (factory/reels/_test-facts, ignored by the nightly plan and the dashboard), and deletes both at the end.
// --render also renders stills + exports, to look at the result (takes a few minutes).
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const F = (...p) => path.join(ROOT, "factory", ...p);
const REAL_FACTS = F("brand", "facts.json");
const realHash = crypto.createHash("sha256").update(fs.readFileSync(REAL_FACTS)).digest("hex");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "facts-test-"));
const FACTS = path.join(TMP, "facts.json");
const BASE = JSON.parse(fs.readFileSync(REAL_FACTS, "utf8"));
const ID = "_test-facts", DIR = F("reels", ID), SRC = F("reels", "2026-11-26-ss316-vs-ss304");
const render = process.argv.includes("--render");
const results = [];
const ok = (name, cond, detail = "") => { results.push({ name, pass: !!cond, detail }); console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && detail ? `\n      ${detail}` : ""}`); };

// ---- helpers
const setFacts = (mut) => { const f = structuredClone(BASE); mut(f); fs.writeFileSync(FACTS, JSON.stringify(f, null, 2)); };
const run = (...args) => {
  const r = spawnSync("node", ["factory/run.mjs", ...args], { cwd: ROOT, encoding: "utf8", env: { ...process.env, REEL_FACTS_FILE: FACTS, REEL_SCORECARD_ENFORCE: "0" }, maxBuffer: 1 << 26 });
  let json = null; try { json = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch {}
  return { code: r.status, out: r.stdout + r.stderr, json };
};
// --force: the test reel is a copy of a real reel, so it is always "too similar" to it
const validate = () => run("validate", ID, "--force").json ?? {};
const brief = (topic) => run("brief-preview", "--topic", topic).out;
const engineSpec = () => JSON.parse(fs.readFileSync(path.join(ROOT, "motion-as-code", "data", "spec.json"), "utf8"));
const topics = JSON.parse(fs.readFileSync(F("topics", "topics.json"), "utf8")).topics;
const topicWith = (k) => topics.find((t) => (t.facts ?? []).includes(k))?.id;

// ---- hidden test reel: a copy of "SS 316 vs SS 304" without the Gujarat line
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
for (const f of ["script.md", "alignment.json", "voice.mp3", "recipe.json"]) fs.copyFileSync(path.join(SRC, f), path.join(DIR, f));
fs.writeFileSync(path.join(DIR, "script.md"), fs.readFileSync(path.join(DIR, "script.md"), "utf8").replace(/Gujarat ka/g, "Baarish ka"));
// the check now needs an emotional read (5+ audio tags, 3+ different feelings): tag the first voice lines
{
  const raw = fs.readFileSync(path.join(DIR, "script.md"), "utf8"), [head, rest] = [raw.split(/^## Voice\s*$/m)[0], raw.split(/^## Voice\s*$/m)[1]];
  const [voice, ...after] = rest.split(/^(?=## )/m), TAGS = ["[curious]", "[serious]", "[confident]", "[excited]", "[warmly]"];
  let k = 0;
  const tagged = voice.split("\n").map((l) => (l.trim() && !l.trim().startsWith("[") && k < TAGS.length ? `${TAGS[k++]} ${l}` : l)).join("\n");
  fs.writeFileSync(path.join(DIR, "script.md"), `${head}## Voice${tagged}${after.join("")}`);
}
// the check now needs an edit plan (one line per scene)
fs.appendFileSync(path.join(DIR, "script.md"), "\n## Edit plan\n" + Array.from({ length: 6 }, (_, i) => `${i + 1}. scene ${i + 1} · natural · cut · hit · test plan`).join("\n") + "\n");
const spec0 = JSON.parse(fs.readFileSync(path.join(SRC, "spec.json"), "utf8"));
spec0.id = ID; delete spec0.ticker;
for (const s of spec0.scenes) if (s.cue) s.cue = s.cue.replace(/Gujarat ka/g, "Baarish ka");
// motion-graphics-only factories (settings visuals): the test reel follows the same rule (no photos, drawn scenes)
if ((JSON.parse(fs.readFileSync(path.join(ROOT, "factory", "settings.json"), "utf8")).visuals ?? "mixed") === "motion-graphics") {
  delete spec0.images;
  spec0.scenes.forEach((s) => {
    const p = (s.params ??= {});
    if (s.plate === "reveal" || s.plate === "gallery") {
      const a = p.at ?? {};
      s.plate = "statement";
      s.params = { chapter: p.chapter, kicker: p.chip ?? "", lines: [{ text: p.word1 ?? "SAFE", at: a.word1 }, { text: p.word2 ?? "", at: a.word2, accent: true }].filter((l) => l.text) };
    }
    s.params.bg = "none";
    for (const side of [s.params.left, s.params.right]) if (side) delete side.photo;
    for (const k of ["photo", "card"]) if (s.params[k]) s.params[k] = "none";
  });
}
fs.writeFileSync(path.join(DIR, "spec.json"), JSON.stringify(spec0, null, 1));
fs.writeFileSync(path.join(DIR, "meta.json"), JSON.stringify({ id: ID, title: "Facts test", status: "draft" }));
const writeAlign = () => { // the alignment must match the edited script word for word
  const a = JSON.parse(fs.readFileSync(path.join(SRC, "alignment.json"), "utf8"));
  if (a.words) for (const w of a.words) if (/gujarat/i.test(w.text)) w.text = w.text.replace(/gujarat/i, "Baarish");
  fs.writeFileSync(path.join(DIR, "alignment.json"), JSON.stringify(a));
};
writeAlign();

try {
  // 1. baseline: the copy of today's facts gives no new errors
  setFacts(() => {});
  let v = validate();
  ok("baseline: test reel passes with today's facts (only the expected variety note)", (v.errors ?? []).every((e) => /too similar/.test(e)), JSON.stringify(v.errors));

  // 2. contact details → spec.contact (last screen)
  setFacts((f) => Object.assign(f.company, { phone: "+91 90000 11111", phoneLabel: "WhatsApp only", instagram: "@test_grills", website: "acme.co.in" }));
  validate();
  const sc = JSON.parse(fs.readFileSync(path.join(DIR, "spec.json"), "utf8")).contact;
  ok("phone / label / Instagram / website copied to the reel's last screen", sc.phone === "+91 90000 11111" && sc.phoneLabel === "WhatsApp only" && sc.instagram === "@test_grills" && sc.website === "acme.co.in", JSON.stringify(sc));

  // 3. website → spoken call to action in the brief
  ok("website → closing line in the brief says “acme dot co dot in”", brief(topics[0].id).includes('ending with "acme dot co dot in"'));

  // 4. company name → voice check
  setFacts((f) => { f.company.name = "Acme Grills"; });
  v = validate();
  ok("company name → check warns when the voice never says it", (v.warnings ?? []).some((w) => w.includes("Acme Grills")), JSON.stringify(v.warnings));

  // 5. product fact change → brief
  const tw = topicWith("warrantyYears") ?? topics[0].id;
  setFacts((f) => { f.product.warrantyYears = 10; });
  ok(`product fact change (warranty 7 → 10) reaches the brief (topic ${tw})`, /warrantyYears: 10\b/.test(brief(tw)));

  // 6. removed fact a topic needs → clearly flagged, not "undefined"
  setFacts((f) => { delete f.product.warrantyYears; });
  const b6 = brief(tw);
  ok("removed fact a topic uses → brief says MISSING (never “undefined”)", b6.includes("warrantyYears: (MISSING") && !b6.includes("undefined"));

  // 7. custom fact → brief (topic that lists it)
  const tc = topicWith("material") ?? topics[0].id;
  setFacts((f) => { f.product.material = "Test-grade steel XYZ"; f.product.installTime = "1 day for a balcony"; });
  ok("edited fact text reaches the brief", brief(tc).includes("Test-grade steel XYZ"));

  // 8. rules → brief
  setFacts((f) => { f.rules = [...f.rules, "TEST RULE: always smile."]; });
  ok("new brand rule appears in the brief", brief(topics[0].id).includes("TEST RULE: always smile."));

  // 9. banned words: voice, screen text, removal
  setFacts((f) => { f.bannedWords = [...f.bannedWords, "molybdenum"]; });
  v = validate();
  ok("new banned word in the voice → reel stopped", (v.errors ?? []).some((e) => e.includes("banned words") && e.includes("molybdenum")), JSON.stringify(v.errors));
  setFacts((f) => { f.bannedWords = ["marine grade"]; });
  v = validate();
  ok("banned phrase only on screen (spec text) → reel stopped", (v.errors ?? []).some((e) => e.includes("marine grade")), JSON.stringify(v.errors));
  setFacts((f) => { f.bannedWords = []; });
  v = validate();
  ok("empty banned list → no banned-word error", !(v.errors ?? []).some((e) => e.includes("banned words")));
  ok("banned words listed in the brief", (setFacts((f) => { f.bannedWords = ["sasta", "cheap"]; }), brief(topics[0].id)).includes("Never use these words: sasta, cheap"));

  // 10. Gujarat and places are allowed since 4 Dec 2026 (owner): no place error
  setFacts((f) => { f.rules = []; f.bannedWords = []; });
  fs.writeFileSync(path.join(DIR, "script.md"), fs.readFileSync(path.join(DIR, "script.md"), "utf8").replace("Baarish ka", "Gujarat ka"));
  v = validate();
  ok("Gujarat is allowed (no place error)", !(v.errors ?? []).some((e) => /gujarat|place|city/i.test(e)), JSON.stringify(v.errors));
  fs.writeFileSync(path.join(DIR, "script.md"), fs.readFileSync(path.join(DIR, "script.md"), "utf8").replace("Gujarat ka", "Baarish ka"));

  // 11. reel length → word limits + brief
  setFacts((f) => { f.voice.lengthSeconds = [20, 30]; });
  v = validate();
  ok("reel length 20–30 s → a 119-word script is too long", (v.errors ?? []).some((e) => /voice script has \d+ words/.test(e)), JSON.stringify(v.errors));
  ok("reel length reaches the brief (55–75 words, 20–30 s)", brief(topics[0].id).includes("48–66 words (20–30 s)"));
  setFacts((f) => { f.voice.lengthSeconds = [40, 60]; });
  v = validate();
  ok("back to 40–60 s → no length error", !(v.errors ?? []).some((e) => /voice script has/.test(e)));

  // 12. language + tone → brief
  setFacts((f) => { f.voice.language = "Hindi (Devanagari)"; f.voice.tone = "TEST TONE playful"; });
  const b12 = brief(topics[0].id);
  ok("language + tone reach the brief", b12.includes("Hindi (Devanagari)") && b12.includes("TEST TONE playful"));

  // 13. process / refusals / uses reach a brief when the topic lists them
  for (const k of ["process", "refusals", "uses"]) {
    const t = topicWith(k);
    if (!t) { ok(`${k}: no topic uses it (skipped)`, true); continue; }
    setFacts((f) => { f[k] = [...f[k], `TEST ${k.toUpperCase()} ITEM`]; });
    ok(`${k} list change reaches the brief (topic ${t})`, brief(t).includes(`TEST ${k.toUpperCase()} ITEM`));
  }

  // 14. engine spec (data stage): ticker, outro title, corner label
  setFacts((f) => { f.company.name = "Acme Grills"; f.company.phone = "+91 90000 22222"; f.ticker = ["Test fact one", "Test fact two"]; });
  const r14 = run("continue", ID, "--from", "data", "--skip-validate", "--pause-after-stills");
  const es = engineSpec();
  ok("ticker from Brand facts → engine (scrolling line)", es.ticker?.startsWith("TEST FACT ONE   ·   TEST FACT TWO"), es.ticker);
  ok("company name → outro title in the engine", es.scenes.find((s) => s.plate === "outro")?.params?.title === "ACME GRILLS");
  ok("corner text empty while the logo is on", es.brand === "");
  ok("last screen uses the current phone even when the check step is skipped", es.contact?.phone === "+91 90000 22222", JSON.stringify(es.contact));
  ok("data + mix + stills ran without errors", r14.json?.status === "stills-ready", r14.out.split("\n").slice(-4).join(" "));

  // 15. post.md (export) uses the new contact + name
  if (render) {
    setFacts((f) => { Object.assign(f.company, { name: "Acme Grills", phone: "+91 90000 11111", instagram: "@test_grills", website: "acme.co.in" }); });
    fs.copyFileSync(path.join(SRC, "master.mp4"), path.join(DIR, "master.mp4"));
    const r15 = run("export", ID);
    const post = fs.existsSync(path.join(DIR, "post.md")) ? fs.readFileSync(path.join(DIR, "post.md"), "utf8") : "";
    ok("post.md: new phone, Instagram, website", post.includes("+91 90000 11111") && post.includes("@test_grills") && post.includes("acme.co.in"), r15.out.slice(-200));
    ok("post.md: alt text falls back to the new company name", post.includes("Acme Grills"));
  }
} finally {
  const keep = process.argv.includes("--keep");
  if (!keep) fs.rmSync(DIR, { recursive: true, force: true });
  for (const f of fs.readdirSync(F("runs")).filter((x) => x.includes(ID))) fs.rmSync(F("runs", f), { force: true });
  fs.rmSync(TMP, { recursive: true, force: true });
  const after = crypto.createHash("sha256").update(fs.readFileSync(REAL_FACTS)).digest("hex");
  ok("your real facts.json was not changed by the test", after === realHash);
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} passed${keep ? ` (test reel kept in factory/reels/${ID})` : ""}`);
  process.exitCode = failed ? 1 : 0;
}
