// Flow download pickup: shot numbers in names, Flow's title matching, take names. Run: node factory/tests/flow-inbox.test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { namedShot, fileWords, matchShot, takeName, scanInbox, missingShots } from "../flow-inbox.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const shots = [
  { n: 1, subject: "the man's hand holding the new key in the lock of a fresh wooden front door", action: "his hand slowly turns the key in the lock" },
  { n: 2, subject: "gloved hands holding a heavy black iron grill panel up at the open balcony", action: "the panel is lowered" },
  { n: 3, subject: "one stainless-steel cable of the invisible grill against the sky", action: "sunlight slowly travels up the twisted strands" },
  { n: 4, subject: "the girl and the pug on the balcony floor far from the camera", action: "the girl slowly walks along the balcony" },
];
ok(namedShot("03.mp4", 8) === 3 && namedShot("shot_2.mp4", 8) === 2 && namedShot("03b.mp4", 8) === 3 && namedShot("Man_x.mp4", 8) === 0 && namedShot("12.mp4", 8) === 0, "shot number in the name");
ok(fileWords("Man_turning_key_in_lock_89c04dec.mp4").join(" ") === "man turn key lock", "Flow title words");
ok(matchShot("Man_turning_key_in_lock_89c04dec.mp4", shots)?.n === 1, "key → shot 1");
ok(matchShot("Worker_lowering_iron_grill_panel_eaf91382.mp4", shots)?.n === 2, "iron panel → shot 2");
ok(matchShot("Sunlight_traveling_up_steel_cable_622a9078.mp4", shots)?.n === 3, "sunlight cable → shot 3");
ok(matchShot("Girl_and_pug_walking_balcony_d502adca (1).mp4", shots)?.n === 4, "girl and pug → shot 4");
ok(matchShot("video_1234abcd.mp4", shots) === null, "unsure → null");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inbox-")), dl = path.join(tmp, "dl"), cdir = path.join(tmp, "clips");
fs.mkdirSync(dl);
const put = (name, b) => { fs.writeFileSync(path.join(dl, name), Buffer.alloc(20000, b)); const t = new Date(Date.now() - 30000); fs.utimesSync(path.join(dl, name), t, t); };
put("Man_turning_key_in_lock_aaaaaaaa.mp4", 1); put("Man_turning_key_in_lock_aaaaaaaa (1).mp4", 1); put("video_bbbbbbbb.mp4", 2); put("04.mp4", 3); put("half.mp4.crdownload", 4);
let r = scanInbox({ dir: dl, cdir, shots, state: { since: new Date(Date.now() - 60000).toISOString() } });
ok(r.added.length === 2 && r.added.some((a) => a.n === 1) && r.added.some((a) => a.n === 4 && a.how === "name"), "two taken, duplicate skipped");
ok(r.waiting.length === 1 && r.waiting[0] === "video_bbbbbbbb.mp4", "unknown waits");
r = scanInbox({ dir: dl, cdir, shots, state: { ...r.state, active: 2 } });
ok(r.added.length === 1 && r.added[0].n === 2 && r.added[0].how === "making now", "making-now shot gets the unknown");
ok(takeName(cdir, 1, "x.mp4").startsWith("01b-"), "next take letter");
ok(missingShots(cdir, shots).join() === "3", "shot 3 still missing");
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
