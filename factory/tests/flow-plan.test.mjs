// Flow concept shots (FLOW.md): the checker catches thin or wrong shots, the builder keeps cast and grill text.
// Since 10 Dec 2026 (owner: "like real shooting videos, not AI generated") people are filmed like a real shoot:
// faces, bodies, emotions and motion, with the rules that keep them looking real.
// Run: node factory/tests/flow-plan.test.mjs   (pure: no files written, no network)
import { buildPrompt, checkPlan, ingredients, regenPrompt, shotIngredients, voiceLines } from "../flow.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };

const lines = voiceLines("હોળી આવી! બાળક રેલિંગ પર ઝૂકે છે. આ હોળી પહેલા લગાવો ટોપ ગ્રીલ્સની ઈન્વિઝિબલ ગ્રીલ. કોમેન્ટમાં HOLI લખો!", 12);
ok(lines.length === 4 && lines[3].to === 12, "voice lines with timing");

// a plan that follows today's rules: real-shoot framing, a face in each look, emotions as small actions
const boy = { id: "boy", look: "an 8-year-old Indian boy, slim, wheatish skin, round face with big dark eyes, short black hair, white cotton kurta splashed with pink colour",
  hands: "a boy's small hands with pink colour powder on the fingers, white kurta sleeves" };
const father = { id: "father", look: "Indian man in his late 30s, medium build, wheatish-brown skin, oval face, thick black moustache, short black hair, plain navy-blue cotton shirt, grey trousers",
  hands: "a man's hands, medium-brown skin, navy-blue shirt cuffs, a steel watch on the left wrist" };
const good = {
  concept: "A family balcony on Holi: the son stands at the open railing with balloons; after the invisible grill he plays safely.",
  place: "a 9th-floor balcony in Ahmedabad with a waist-high railing above a society courtyard, grey floor tiles, potted plants",
  cast: [boy, father], lines,
  shots: [
    { n: 1, beat: "hook", lines: [1], covers: ["હોળી"], must: ["bowls of colour powder"], grill: "none",
      subject: "pink and green colour powder in steel bowls on the balcony floor", action: "a soft breeze lifts a little pink powder from the bowls and it drifts slowly across the warm floor tiles",
      camera: "close shot at floor level, static", light: "warm morning sun" },
    { n: 2, beat: "worry", lines: [2], covers: ["રેલિંગ"], must: ["the open railing", "the father's worried face"], grill: "none",
      cast: ["father"], framing: "medium", subject: "the father in the balcony doorway", action: "the father stops in the doorway and stares at the open railing with a red water balloon in his hand",
      emotion: "his brow tightens and he presses his lips together", camera: "handheld at eye level, slight natural sway", light: "warm morning sun" },
    { n: 3, beat: "turn", lines: [3], covers: ["ગ્રીલ"], must: ["thin vertical cables"], grill: "invisible",
      subject: "the invisible grill cables across the balcony opening", action: "warm sunlight slides slowly down the thin vertical steel cables while the courtyard far below stays soft and out of focus",
      camera: "slow push-in from the balcony doorway", light: "warm morning sun" },
    { n: 4, beat: "cta", lines: [4], covers: ["HOLI"], must: ["the boy playing", "the cables"], grill: "invisible",
      cast: ["boy"], framing: "full", subject: "the boy on the safe balcony", action: "the boy skips in playful small running steps across the balcony tiles beside the thin steel cables",
      emotion: "a wide-eyed happy smile with his lips closed", camera: "handheld, slowly follows him from the side", light: "warm morning sun" },
  ],
};
let r = checkPlan(good);
ok(r.errors.length === 0, `good plan passes: ${r.errors.join(" | ")}`);

const p2 = buildPrompt(good.shots[1], good);
ok(p2.includes(father.look) && /9:16/.test(p2) && /medium shot of the father/.test(p2), "prompt has the look word for word and the shot size");
ok(/Real phone-camera footage/.test(p2) && /visible skin texture/.test(p2), "real-footage opening");
ok(/brow tightens/.test(p2) && /never on the lens/.test(p2) && /blinking/.test(p2), "emotion as an action; natural eyes; nobody looks into the lens");
ok(/same person as in the reference images/.test(p2), "a face shot ties the person to the reference images");
const p4 = buildPrompt(good.shots[3], good);
ok(/feet planted on every step/.test(p4) && /flat and firm/.test(p4), "walking / running: planted feet");
ok(/vertical stainless-steel cables/.test(p4) && /equally thin/.test(p4) && /exact shape and size/.test(p4), "grill and shape locks");
const p1 = buildPrompt(good.shots[0], good);
ok(!/Faces stay natural/.test(p1) && /exact shape and size/.test(p1), "people rules only when people are in the shot");
ok(/only its low open railing/.test(p1), "worry shot: open railing");
for (const s of good.shots) ok(buildPrompt(s, good).length < 2000, `shot ${s.n} prompt under 2,000 characters (${buildPrompt(s, good).length})`);

// reference images: a face and a full-body picture from the front for every person
const ing = ingredients(good);
ok(ing.some((g) => g.id === "father-face" && /facing the camera/.test(g.prompt)) && ing.some((g) => g.id === "father" && /full-body/.test(g.prompt)), "face + full-body references from the front");
ok(JSON.stringify(shotIngredients(good.shots[1], good)) === JSON.stringify(["father-face", "father"]), "a medium shot attaches the face and the body");
ok(!ingredients(good).some((g) => /^boy/.test(g.id)) && ingredients(good).some((g) => g.id === "father"), "no reference pictures of a child (Flow refuses them)");
ok(!shotIngredients({ ...good.shots[3], framing: "wide" }, good).includes("boy"), "a child shot attaches no child picture");
ok(JSON.stringify(shotIngredients({ ...good.shots[3], framing: "wide" }, good)) === JSON.stringify(["place", "material"]), "a wide child shot attaches the place and the real material photo");
ok(!shotIngredients(good.shots[0], good).includes("material"), "no material photo on an open-balcony shot");

// the real material (14 Dec 2026): every grill prompt describes our cables and track; wrong looks are refused
ok(/clear coating/.test(p4) && /slim dark-grey track/.test(p4) && /matching slim track/.test(p4) && /2 inches apart/.test(p4), "grill prompt describes the real material (cables + top and bottom tracks)");
ok(/white track/.test(buildPrompt(good.shots[3], { ...good, track: "white" })) && !/dark-grey/.test(buildPrompt(good.shots[3], { ...good, track: "white" })), "a white-track plan gets white tracks");
ok(checkPlan({ ...good, track: "gold" }).errors.some((e) => /real tracks/.test(e)), "only dark-grey or white tracks");
const tc = structuredClone(good); tc.shots[3].details = "small silver T-clips join a thin support cable";
ok(!checkPlan(tc).errors.some((e) => /not our material/.test(e)), "the real T-clips are not refused");
ok(!/brass|handrail|golden cable|ferrule/i.test(p4), "grill prompt names no wrong look (positive words only)");
const pw = buildPrompt({ ...good.shots[3], framing: "wide" }, good);
ok(/real grill in the reference photo/.test(pw), "material photo attached → the prompt ties the cables to it");
for (const w of ["a steel handrail on top of the cables", "brass fittings at the ceiling", "thick twisted wire rope", "golden cables", "chrome ferrules at the bottom"]) {
  const m = structuredClone(good); m.shots[3].details = w;
  ok(checkPlan(m).errors.some((e) => /not our material/.test(e)), `wrong material refused: ${w}`);
}
const gh = structuredClone(good); gh.shots[3].light = "warm golden-hour sun"; gh.shots[3].details = "the pole of a lamp post far below";
ok(!checkPlan(gh).errors.some((e) => /not our material/.test(e)), "golden-hour light is not a wrong material");
const rp = regenPrompt(good.shots[3], good, ["grill"]);
ok(/exactly the real one/.test(rp.prompt), "a failed grill check asks for the real material again");

// modern premium customers (owner, 14 Dec 2026): village cues are refused, festival concepts may wear festive clothes
const vil = structuredClone(good); vil.concept = "A Gujarati family keeps their balcony open for the breeze until their daughter's toys start rolling towards the edge, then they fit the invisible grill.";
vil.cast[1] = { ...father, look: "Indian man in his late 30s, wheatish-brown skin, oval face, short black hair, a gold chain, faded cotton shirt, grey trousers" };
ok(checkPlan(vil).errors.some((e) => /cast father: .*village/.test(e)), "village look refused");
const kurti = structuredClone(vil); kurti.cast[1] = { ...father, id: "father", look: "Indian woman in her mid 30s, wheatish-brown skin, oval face, black hair in a low bun, a mustard printed cotton kurti with a white dupatta" };
ok(checkPlan(kurti).errors.some((e) => /village/.test(e)), "everyday kurti + dupatta refused outside a festival");
ok(!checkPlan(good).errors.some((e) => /village/.test(e)), "festival concept (Holi): a kurta is allowed");
const prem = structuredClone(vil); prem.cast[1] = { ...father, look: "a Gujarati man about 38, wheatish-brown skin, a neat short modern haircut, a short trimmed beard, slim athletic build, a crisp white linen shirt, navy tailored chinos, a slim steel watch" };
ok(!checkPlan(prem).errors.some((e) => /cast father: .*village/.test(e)), "a premium look passes");
ok(checkPlan(prem).errors.some((e) => /cast boy: .*kurta/.test(e)), "the boy's everyday kurta is refused outside the festival");
const oldp = structuredClone(good); oldp.place = "the balcony of an old society flat with terracotta tiles, plastic chairs and a clothesline, a view of cream towers";
ok(checkPlan(oldp).errors.some((e) => /^place: .*low-budget/.test(e)), "old / low-budget place refused");
ok(/premium high-rise apartment/.test(buildPrompt(good.shots[1], good)) && /well-groomed/.test(buildPrompt(good.shots[1], good)), "every prompt says premium home and well-groomed people");
// the opening follows the reel's home: a bungalow reel is not told "high-rise apartment" (15 Dec 2026)
const bung = { ...good, place: "a modern Ahmedabad bungalow balcony with stone walls and a garden below" };
ok(good.shots.every((sh) => { const p = buildPrompt(sh, bung); return /premium modern bungalow/.test(p) && !/high-rise apartment/.test(p); }), "a bungalow reel opens every prompt with a bungalow, not a high-rise flat");
ok(/premium modern villa/.test(buildPrompt(good.shots[1], { ...good, place: "a premium Villa terrace" })), "a villa reel opens with a villa");

// what the checker must catch (the old rules that still hold)
const bad = structuredClone(good);
bad.concept = "Holi";
bad.shots[1].grill = "invisible";                       // grill before Top Grills is named
bad.shots[0].action = "a child plays";                  // too thin
bad.shots[2].details = "the father smiles into the camera";
bad.shots[3].lines = [];                                // line 4 uncovered
bad.shots[3].details = "a banner with text";
r = checkPlan(bad, ["10-year warranty"]);
const has = (re) => r.errors.some((e) => re.test(e));
ok(has(/concept/), "thin concept");
ok(has(/open balcony/), "grill on a worry shot before the turn");
ok(has(/start to end/), "thin action");
ok(has(/into the lens/), "looking into the camera");
ok(has(/voice line 4 has no shot/), "uncovered line");
ok(has(/no text/), "text in picture");
const banned = structuredClone(good); banned.shots[3].details = "a 10-year warranty card";
ok(checkPlan(banned, ["10-year warranty"]).errors.some((e) => /banned/.test(e)), "banned claim");
const net = structuredClone(good); net.shots[2].details = "a pigeon net across the balcony";
ok(checkPlan(net).errors.some((e) => /never a net/.test(e)), "net instead of cables");
const kid = structuredClone(good); kid.shots[3].action = "he climbs on a stool and leans his chest far over the railing to throw a balloon down";
ok(checkPlan(kid).errors.some((e) => /child in danger/.test(e)), "child in danger is stopped");

// ---- the real-shoot rules
const withShot = (n, o) => { const x = structuredClone(good); x.shots[n] = { ...x.shots[n], ...o }; return checkPlan(x); };
const plain = structuredClone(good); plain.cast[1] = { ...father, look: "Indian man in his late 30s, short black hair, plain navy-blue cotton shirt, grey trousers" };
r = checkPlan(plain);
ok(r.errors.some((e) => /cast father: say the skin tone/.test(e)) && r.errors.some((e) => /cast father: describe the face/.test(e)), "a look without skin tone and face is refused");
ok(withShot(1, { action: "the father talks to his wife in the doorway while holding a red water balloon in his right hand" }).errors.some((e) => /look dubbed/.test(e)), "talking (lips without the voice) is refused");
ok(withShot(1, { emotion: "he screams in panic" }).errors.some((e) => /big emotion/.test(e)), "a big emotion is refused");
ok(withShot(1, { emotion: "worried" }).errors.some((e) => /is a label/.test(e)), "an emotion label is refused");
ok(withShot(1, { emotion: "he laughs" }).warnings.some((w) => /laugh: write it soft/.test(w)), "a plain laugh is warned");
ok(!withShot(1, { emotion: "he laughs quietly, lips just parted, eyes creasing" }).warnings.some((w) => /laugh/.test(w)), "a soft laugh passes");
ok(!withShot(1, { action: "the father picks up the yellow cloth from the floor and folds it slowly over the railing", emotion: "a calm small smile" }).errors.some((e) => /big emotion/.test(e)), "yellow is not yelling");
ok(withShot(3, { framing: "medium" }).errors.some((e) => /running in a medium shot/.test(e)), "running close or medium is refused");
ok(withShot(3, { action: "the boy runs across the balcony tiles beside the thin steel cables towards the open doorway" }).errors.some((e) => /full speed/.test(e)), "full-speed running is refused");
ok(withShot(3, { action: "the boy runs gently towards the camera across the balcony tiles beside the thin steel cables" }).errors.some((e) => /toward the camera|into the lens/.test(e)), "running toward the camera is refused");
ok(withShot(1, { action: "the father hugs his son tightly in the doorway beside the open railing and looks at the courtyard" }).warnings.some((w) => /bodies touching/.test(w)), "a hug is warned");
ok(withShot(1, { action: "the father slowly drinks tea from a steel glass in the doorway beside the open balcony railing" }).warnings.some((w) => /melt into mouths/.test(w)), "eating / drinking is warned");
ok(withShot(1, { details: "his reflection in the glass door" }).errors.some((e) => /mirror or reflection/.test(e)), "a mirror is refused");
ok(withShot(1, { emotion: undefined }).warnings.some((w) => /add "emotion"/.test(w)), "a face shot without an emotion is warned");
ok(withShot(1, { camera: "eye level from the doorway" }).errors.some((e) => /does not say how it moves/.test(e)), "the camera must say how it moves");
ok(withShot(3, { framing: "close" }).warnings.some((w) => /close-up of a child/.test(w)), "a child close-up is warned (Google's filter)");
ok(withShot(3, { action: "the boy slowly counts on his fingers in front of the thin steel cables while the balloon rests by his feet" })
  .errors.some((e) => /finger work/.test(e)), "detailed finger work is refused");
ok(withShot(0, { action: "the balcony door slowly swings shut while the warm morning light falls across the grey floor tiles" })
  .warnings.some((w) => /big object moves/.test(w)), "a big moving object is warned");

// subject locks: added only when the shot shows the thing
const curt = structuredClone(good); curt.place += ", a sheer white curtain in the doorway";
ok(/curtain only sways gently/.test(buildPrompt({ ...curt.shots[1], camera: "handheld from inside the room, slight sway" }, curt)), "curtain lock when the camera is inside the room");
ok(!/curtain only sways/.test(buildPrompt(curt.shots[0], curt)), "no curtain lock for a floor-level shot");
const pet = structuredClone(good); pet.cast.push({ id: "cat", look: "a small grey tabby cat with white paws and a white chest" });
pet.shots[0] = { ...pet.shots[0], cast: ["cat"], framing: "far" };
ok(/same colours and markings/.test(buildPrompt(pet.shots[0], pet)), "a pet keeps its markings");
ok(!checkPlan(pet).errors.some((e) => /cast cat/.test(e)), "a pet needs no skin tone or face description");

// a broken face or body in the take: the retry goes one shot size wider, the camera still, and says what is right
const g = regenPrompt(good.shots[1], good, ["face"]);
ok(g.shot.framing === "full" && /static/.test(g.shot.camera), "medium + broken face → full shot, static camera");
ok(/same person as in the reference images for the whole clip/.test(g.prompt), "the retry says the face stays the same person");
ok(regenPrompt({ ...good.shots[1], framing: "close" }, good, ["body"]).shot.framing === "medium", "close + broken body → medium");
{ const c = regenPrompt(good.shots[2], good, ["cut"]); ok(/static/.test(c.shot.camera) && /exact shape and size/.test(c.prompt), "a cut / morph retry: static camera, objects keep their shape"); }

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
