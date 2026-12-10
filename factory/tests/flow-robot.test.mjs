// The Flow robot's pure parts (no Chrome, no Flow, no credits). Run: node factory/tests/flow-robot.test.mjs
import { askedCredits, needsOwner, ROBOT_DEFAULTS } from "../flow-robot.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
ok(askedCredits("Would you like me to kick off this 1 video generation, costing 10 credits?") === 10, "10 credits");
ok(askedCredits("…these 4 video generations, costing 1,200 credits?") === 1200, "comma number");
ok(askedCredits("Both video generations have started.") === null, "no cost said");
ok(needsOwner("https://accounts.google.com/v3/signin", "") && needsOwner("https://flow.google.com/about", ""), "signed out");
ok(/captcha/.test(needsOwner("https://flow.google.com/project/x", "Our systems have detected unusual traffic") ?? ""), "captcha");
ok(needsOwner("https://flow.google.com/project/x", "Video generation has started.") === null, "normal page");
ok(ROBOT_DEFAULTS.takes === 4 && ROBOT_DEFAULTS.model === "Veo 3.1 - Lite", "defaults");
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
