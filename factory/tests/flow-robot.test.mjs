// The Flow robot's pure parts (no Chrome, no Flow, no credits). Run: node factory/tests/flow-robot.test.mjs
import { askedCredits, needsOwner, newSince, ROBOT_DEFAULTS } from "../flow-robot.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
ok(askedCredits("Would you like me to kick off this 1 video generation, costing 10 credits?") === 10, "10 credits");
ok(askedCredits("…these 4 video generations, costing 1,200 credits?") === 1200, "comma number");
ok(askedCredits("Both video generations have started.") === null, "no cost said");
ok(needsOwner("https://accounts.google.com/v3/signin", "") && needsOwner("https://flow.google.com/about", ""), "signed out");
ok(/captcha/.test(needsOwner("https://flow.google.com/project/x", "Our systems have detected unusual traffic") ?? ""), "captcha");
ok(needsOwner("https://flow.google.com/project/x", "Video generation has started.") === null, "normal page");
ok(ROBOT_DEFAULTS.takes === 4 && ROBOT_DEFAULTS.model === "Veo 3.1 - Lite", "defaults");
// new takes = tiles above the titles that were on top before sending (Flow keeps ~32 tiles on the page)
const top = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"];
ok(newSince(["n1", "n2", "n3", "n4", ...top].slice(0, 32), top) === 4, "4 new above the mark");
ok(newSince([...Array(24).fill("n"), ...top], top) === 24, "full page still counted");
ok(newSince(top, top) === 0 && newSince(["n1", "c1", "c2", "c3"], top) === 1, "none / one new, mark cut off at the bottom");
ok(newSince(["a", "b"], []) === 2, "empty project: all new");
ok(newSince(["x", "y"], top) === null, "mark gone from the page");
ok(newSince(Array(32).fill("z"), 32) === 0, "old-style count");
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
