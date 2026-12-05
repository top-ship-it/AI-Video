// Flow concept shots (FLOW.md): the checker catches thin or wrong shots, the builder keeps cast and grill text.
// Run: node factory/tests/flow-plan.test.mjs   (pure: no files written, no network)
import { buildPrompt, checkPlan, voiceLines } from "../flow.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };

const lines = voiceLines("હોળી આવી! બાળક રેલિંગ પર ઝૂકે છે. આ હોળી પહેલા લગાવો ટોપ ગ્રીલ્સની ઈન્વિઝિબલ ગ્રીલ. કોમેન્ટમાં HOLI લખો!", 12);
ok(lines.length === 4 && lines[3].to === 12, "voice lines with timing");

const boy = { id: "boy", look: "an 8-year-old boy with short black hair in a white kurta splashed with pink colour" };
const shot = (o) => ({ cast: ["boy"], subject: "the boy at the balcony railing", action: "he throws a red water balloon down to his friends and jumps with joy", camera: "medium shot from behind, slow push-in", light: "morning sun", grill: "none", ...o });
const good = {
  concept: "A family balcony on Holi: the son leans over the railing to throw balloons; after the invisible grill he plays safely.",
  place: "a 9th-floor balcony in Ahmedabad with a waist-high railing above a society courtyard",
  cast: [boy], lines,
  shots: [shot({ lines: [1], beat: "hook" }), shot({ lines: [2], beat: "worry" }),
    shot({ lines: [3], beat: "turn", grill: "invisible" }), shot({ lines: [4], beat: "cta", grill: "invisible", camera: "wide shot from inside the flat, static" })],
};
let r = checkPlan(good);
ok(r.errors.length === 0, `good plan passes: ${r.errors.join(" | ")}`);

const p = buildPrompt(good.shots[2], good);
ok(p.includes(boy.look) && /vertical stainless-steel cables/.test(p) && /9:16/.test(p) && /No close-up faces/.test(p), "prompt has cast look, grill, format, rules");
ok(/no grill above it/.test(buildPrompt(good.shots[0], good)), "worry shot: open railing");

// what the checker must catch
const bad = structuredClone(good);
bad.concept = "Holi";
bad.shots[1].grill = "invisible";                       // grill before Top Grills is named
bad.shots[0].action = "a child plays";                  // too thin
bad.shots[2].details = "a close-up of his face smiling at the camera";
bad.shots[3].lines = [];                                // line 4 uncovered
bad.shots[3].details = "a banner with text";
r = checkPlan(bad, ["10-year warranty"]);
const has = (re) => r.errors.some((e) => re.test(e));
ok(has(/concept/), "thin concept");
ok(has(/open balcony/), "grill on a worry shot before the turn");
ok(has(/start to end/), "thin action");
ok(has(/close-up faces/), "face close-up");
ok(has(/voice line 4 has no shot/), "uncovered line");
ok(has(/no text/), "text in picture");
const banned = structuredClone(good); banned.shots[3].details = "a 10-year warranty card";
ok(checkPlan(banned, ["10-year warranty"]).errors.some((e) => /banned/.test(e)), "banned claim");
const net = structuredClone(good); net.shots[2].details = "a pigeon net across the balcony";
ok(checkPlan(net).errors.some((e) => /never a net/.test(e)), "net instead of cables");

const kid = structuredClone(good); kid.shots[1].action = "he climbs on a stool and leans his chest far over the railing to throw a balloon down";
ok(checkPlan(kid).errors.some((e) => /child in danger/.test(e)), "child in danger is stopped");
const safe = structuredClone(good); safe.shots[1] = { ...safe.shots[1], cast: [], subject: "an empty red stool pushed against the open railing", action: "water balloons roll across the wet tiles towards the open railing and one stops right there" };
ok(!checkPlan(safe).errors.some((e) => /child in danger/.test(e)), "the risk shown without a child passes");
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
