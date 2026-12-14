// Scene hooks (bet, quiz, dialogue, child's line): brief text, speakers, scoring. Run: node factory/tests/hooks.test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HOOK_TYPES, isSceneHook, hookBriefBlock, speakers, PROOF_BY_S } from "../hooks.mjs";
import { scriptHints, predictReel } from "../scorecard.mjs";
import { brandHeard, claimProblems } from "../../scripts/voice_check.mjs";
import { HOOK_FOR_TOPIC } from "../../scripts/variety.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };

ok(["bet", "quiz", "dialogue", "child-line", "question", "story"].every((h) => HOOK_TYPES.includes(h)), "all hook types");
ok(isSceneHook("quiz") && !isSceneHook("question") && !isSceneHook(undefined), "scene vs narrator");
ok(["bet", "quiz", "dialogue", "child-line"].every((h) => HOOK_FOR_TOPIC[h]), "each scene hook has a first scene");
ok(/Hook type: Quiz/.test(hookBriefBlock("quiz", "gujarati")) && /ગ્રીલ કઈ/.test(hookBriefBlock("quiz", "gujarati")), "quiz brief in Gujarati");
ok(/voice2/.test(hookBriefBlock("dialogue")) && hookBriefBlock("number") === "", "dialogue brief / none for narrator");

const sp = speakers(["[voice A][annoyed] TV band karo!", "[voice B][puzzled] TV band?", "Toh show kahan?", "[voice A] Balcony mein."]);
ok(sp.map((x) => x.speaker).join() === "a,b,b,a", "speakers carry over untagged lines");
ok(sp[1].text === "[puzzled] TV band?", "speaker tag removed, feeling kept");

const md = (voice) => `## Voice\n${voice}\n## Caption\nx\n`;
const quizNum = md("[curious] Grill kaunsi *balcony* mein hai? A ya B?\nDono mein!\nSirf do point paanch mm ka steel cable.\nYeh video us dost ko bhejo.\nAapka shehar comment karo?");
const quizNo = md("[curious] Grill kaunsi *balcony* mein hai? A ya B?\nDono mein! Dikhti hi nahi, bilkul saaf view, shaam ki chai aur hawa, sab kuch waise ka waisa rehta hai yahan pe.\nYeh video us dost ko bhejo.\nAapka shehar comment karo?");
const hookWarn = (h) => h.filter((x) => x.startsWith("hook:"));
ok(hookWarn(scriptHints(quizNum, { hook: "quiz" })).length === 0, "quiz with a number by 10 s: no hook hint");
ok(hookWarn(scriptHints(quizNo, { hook: "quiz" })).some((x) => /first ~10 s/.test(x)), "quiz with no number: hint");
ok(hookWarn(scriptHints(md("Grill kaunsi balcony mein hai? A ya B?\nDono mein.\nbhejo\ncomment karo?"), { hook: "question" })).length === 1, "narrator question still needs a number in 3 s");

// predicted score: a quiz whose number comes at 6 s passes the hook; at 14 s it does not
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hooks-"));
const words = (list) => list.map(([text, start]) => ({ text, start, end: start + 0.3 }));
fs.writeFileSync(path.join(dir, "recipe.json"), JSON.stringify({ hook: "quiz" }));
fs.writeFileSync(path.join(dir, "script.md"), md("[curious] Grill kaunsi balcony mein hai? A ya B?\nDono mein!\nSirf do point paanch mm.\nbhejo\ncomment karo?"));
const base = [["Grill", 0.1], ["kaunsi", 0.4], ["balcony", 0.7], ["mein", 1.0], ["hai?", 1.3], ["A", 1.7], ["ya", 2.0], ["B?", 2.3], ["Dono", 3.5], ["mein!", 3.8]];
fs.writeFileSync(path.join(dir, "alignment.json"), JSON.stringify({ words: words([...base, ["Sirf", 5.6], ["do", 6.0], ["point", 6.3], ["paanch", 6.6], ["mm.", 7.0], ["bhejo", 20], ["comment", 22], ["karo?", 22.4]]) }));
const hookIssues = (p) => (p.issues ?? p.sections?.flatMap?.((s) => s.issues ?? []) ?? []).filter((i) => (i.section ?? i.sec ?? "Hook") === "Hook" && /hook|proof|number/i.test(i.text ?? ""));
const p1 = predictReel(dir, { duration: 25 });
ok(!JSON.stringify(p1).includes("question with no proof") && !JSON.stringify(p1).includes(`no proof by ${PROOF_BY_S}`), "quiz, number at 6 s: no hook issue");
fs.writeFileSync(path.join(dir, "alignment.json"), JSON.stringify({ words: words([...base, ["Sirf", 13.6], ["do", 14.0], ["point", 14.3], ["paanch", 14.6], ["mm.", 15.0], ["bhejo", 20], ["comment", 22], ["karo?", 22.4]]) }));
ok(JSON.stringify(predictReel(dir, { duration: 25 })).includes(`no proof by ${PROOF_BY_S}`), "quiz, number at 14 s: hook issue");
fs.writeFileSync(path.join(dir, "recipe.json"), JSON.stringify({ hook: "question" }));
ok(JSON.stringify(predictReel(dir, { duration: 25 })).includes("question with no proof"), "narrator question keeps the old rule");
fs.rmSync(dir, { recursive: true, force: true });

// brand name heard; banned words even as slang
ok(brandHeard("Top Grillsની Premium Invisible Grill") && brandHeard("ટોપ ગ્રીલ્સની") && !brandHeard("Top Graceની Premium Invisible Rail"), "brand heard");
ok(claimProblems("B સો ટકા B", { banned: ["સો ટકા"] }).length === 1, "સો ટકા as slang is still banned");
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
