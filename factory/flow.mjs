// Google Flow shot lists (owner, 5 Dec 2026: "I have Flow credit in my Gmail account").
// Flow (labs.google/flow, Veo) has no API, and its credits only work on the Flow website. So the factory writes the
// prompts, the owner pastes them into Flow and downloads the clips, and the clip-edit pipeline cuts the reel
// (with the owner's own recorded voice when the topic has one, so ElevenLabs makes no voice).
// Pure functions: run.mjs (`flow-plan`) and the dashboard use them.

/** What the product looks like, so Veo draws an invisible grill and not a cage or a net. Since 14 Dec 2026 it is
 *  written from the owner's real installation photos (factory/house/material, MATERIAL below). */
export const GRILL = "an invisible grill: many thin light silver-grey stainless-steel cables, straight and vertical, evenly 2 inches apart across the balcony opening, from one slim dark-grey track under the edge of the ceiling down to a matching slim track on the low balcony wall, almost invisible against the sky";

const STYLE = "Photorealistic, natural light, shallow depth of field. Setting: a modern apartment in Gujarat, India. No text, no captions, no logos, no watermark. No close-up faces: people only from behind, far away, or as hands.";

// first match wins; each theme is used once per reel when possible. [name, words in the line, what Veo shows, camera]
const THEMES = [
  ["cta", /કોમેન્ટ|comment|બુક કરો|વિઝિટ/i, `golden-hour wide shot of a high-rise balcony with ${GRILL}, the city skyline behind, calm empty space in the top half of the frame`, "very slow push-in"],
  ["fire", /આગ|ધુમાડ|fire|smoke/i, "night view of a tall apartment tower with one window glowing orange and thin smoke drifting out, seen from the street far below (no flames close-up, no people)", "slow tilt up"],
  ["iron", /લોખંડ|પિંજર|પાંજર|જેલ|iron|cage|jail/i, "an old dark rusty iron grill covering a balcony like a cage, flaking paint, the city view chopped into small boxes behind the bars", "slow sideways dolly"],
  ["net", /જાળી|નેટ|\bnet\b/i, "a torn, dusty, sagging plastic pigeon net hanging across an apartment balcony, holes in it, grey dust on the mesh", "slow push-in"],
  ["dust", /ધૂળ|dust/i, "fine dust and dry leaves blowing across a balcony floor in afternoon light, dust specks floating in the sunbeams", "slow push-in"],
  ["pigeon", /કબૂતર|pigeon|kabootar|bird/i, "two grey pigeons landing on an apartment balcony railing, a few feathers on the floor below", "static shot, slight handheld feel"],
  ["kite", /પતંગ|ઉત્તરાયણ|kite|uttarayan/i, "colourful kites flying over Gujarat rooftops in a bright blue sky during the Uttarayan festival, kite string glinting", "slow tilt up"],
  ["rain", /વરસાદ|ચોમાસ|rain|monsoon/i, `monsoon rain falling past a balcony with ${GRILL}, raindrops beading and sliding down the steel cables, grey sky and wet city behind`, "slow push-in, macro focus on the drops"],
  ["diwali", /દિવાળી|દીવ|રંગોળી|diwali|diya/i, `small clay diyas glowing in a row on a balcony ledge at dusk with ${GRILL} behind them, warm city lights in the background`, "slow sideways dolly"],
  ["holi", /હોળી|holi/i, `clouds of bright Holi colour powder in a housing-society courtyard seen from a balcony above with ${GRILL}`, "slow tilt down"],
  ["yoga", /યોગ|yoga/i, `a person seen from behind doing yoga on a mat at sunrise on a balcony with ${GRILL}, soft orange sky`, "slow push-in"],
  ["swing", /હીંચક|hichko|swing/i, `a traditional wooden hichko swing gently swinging on a balcony with ${GRILL}, evening breeze`, "static shot"],
  ["elders", /દાદા|દાદી|બાપુજી|વડીલ|ઘરડ|parents|elder|(^|\s)બા(\s|,)/i, `an elderly Gujarati couple seen from behind sitting together on a balcony with ${GRILL}, cups of chai, the city at sunset`, "slow push-in"],
  ["child", /બાળક|દીકર|બચ્ચ|બેબી|kids|child|baby|toddler/i, `a small child seen from behind playing with a ball on a balcony with ${GRILL}, a parent's hand resting nearby`, "low-angle slow dolly"],
  ["pet", /ડોગ|કૂતર|બિલાડ|પેટ્સ|dog|cat|pet/i, `a happy dog sitting on a balcony with ${GRILL}, tail wagging, looking out at the city`, "low-angle static shot"],
  ["plants", /છોડ|ગાર્ડન|વેલ|plant|garden/i, `a lush balcony garden full of potted plants and hanging vines, ${GRILL} behind them, morning sun`, "slow sideways dolly"],
  ["laptop", /વર્ક ફ્રોમ|લેપટોપ|ઓફિસ|laptop|office|wfh/i, `a laptop and a cup of coffee on a small desk on a balcony with ${GRILL}, open city view behind, hands typing`, "slow push-in"],
  ["photo", /ઈન્સ્ટાગ્રામ|ફોટો|instagram|photo|selfie/i, `hands holding a phone and taking a photo of a sunset city view through ${GRILL}, the phone screen showing the photo`, "over-the-shoulder static shot"],
  ["install", /ઈન્સ્ટોલ|ફિટિંગ|ડ્રિલ|ટીમ|install|drill|fitting/i, `close-up of an installer's gloved hands tightening a stainless-steel cable on ${GRILL} with a tool, the city behind`, "macro slow push-in"],
  ["bungalow", /બંગલ|villa|bungalow|ટેરેસ|terrace|પેન્ટહાઉસ/i, `a modern bungalow terrace with ${GRILL} along the edge, garden below, golden hour`, "slow aerial-style glide"],
  ["tea", /(^|\s)ચા(\s|,|\.|$)|chai|\btea\b/i, `a cup of masala chai steaming on a balcony ledge with ${GRILL} behind it, soft morning light`, "macro slow push-in"],
  ["night", /રાત|પવન|night|breeze/i, `night city lights seen through ${GRILL} from inside a flat, sheer curtains moving in the breeze`, "slow push-in"],
  ["height", /માળ|ઊંચ|ટાવર|floor|high-rise|tower/i, "looking straight down from a very high apartment balcony, the street and cars tiny far below, a feeling of height", "slow tilt down"],
  ["cable", /કેબલ|સ્ટીલ|મજબૂત|વજન|cable|steel|strong|kgf|વોરંટી|warranty/i, "extreme macro close-up of one thin light-grey stainless-steel cable under a clear coating, the twisted strands clearly visible inside it, catching soft sunlight", "slow macro slide along the cable"],
  ["view", /વ્યૂ|શહેર|નજારો|view|skyline|city/i, `a wide open city skyline seen through ${GRILL} from a high balcony, no bars blocking the view`, "slow sideways dolly"],
  ["sunset", /સાંજ|sunset|evening/i, `golden-hour sunset over the city seen through ${GRILL}, warm light glinting on the cables`, "slow push-in"],
  ["safe", /સેફ્ટી|સુરક્ષ|શાંત|ચિંતા|નિશ્ચિંત|safe|peace/i, `a family seen from behind relaxing on a balcony with ${GRILL}, soft evening light, calm mood`, "slow pull-out"],
  ["hero", /ટોપ ગ્રીલ્સ|ઈન્વિઝિબલ|top grills|invisible/i, `a beautiful high-rise balcony with ${GRILL}, the city wide open behind, sunlight glinting along the cables`, "slow push-in toward the cables"],
];
const FALLBACK = ["hero", "view", "sunset", "safe", "cable"];

/** The spoken text of a recording / script: tags and *stars* removed, one entry per sentence. */
export function sentences(text) {
  const clean = String(text).replace(/\[[^\]]*\]/g, " ").replace(/\*/g, "").replace(/\s+/g, " ").trim();
  return clean.split(/(?<=[.?!।])\s+|(?<=\.\.\.)\s*|(?<=—)\s*/).map((s) => s.trim()).filter((s) => s.replace(/[^\p{L}\p{M}\p{N}]/gu, "").length > 1); // keeps short Gujarati lines ("છે.", "હા!")
}

/**
 * A shot list for a voice of `seconds` length: about one Flow clip per 4–5 s (each Flow clip is 8 s; the editor uses
 * the best 3–5 s of it). Lines are merged to fit, and every shot gets the picture its words call for.
 */
export function flowShots(text, seconds = 30, want = null) {
  let lines = sentences(text);
  const n = Math.max(4, Math.min(10, want ?? Math.round(seconds / 4.5)));
  while (lines.length > n) { // merge the shortest neighbour pair
    let k = 0, best = Infinity;
    for (let i = 0; i < lines.length - 1; i++) { const l = lines[i].length + lines[i + 1].length; if (l < best) { best = l; k = i; } }
    lines.splice(k, 2, `${lines[k]} ${lines[k + 1]}`);
  }
  let prev = null;
  const used = new Set(), total = lines.reduce((a, l) => a + l.length, 0) || 1;
  // before Top Grills is named, the story is the worry: the balcony is open (no grill) in those shots
  const turn = lines.findIndex((l) => THEMES.find((t) => t[0] === "hero")[1].test(l));
  const open = (txt, i) => (turn > 0 && i < turn ? txt.split(`with ${GRILL}`).join("with only a low open railing and no grill").split(GRILL).join("an open balcony with no grill") : txt);
  const shots = lines.map((line, i) => {
    const last = i === lines.length - 1;
    let th = last ? THEMES.find((t) => t[0] === "cta" && t[1].test(line)) : null;
    th ??= THEMES.find((t) => t[0] !== "cta" && !used.has(t[0]) && t[1].test(line));
    // its own picture was used already: repeat it (Flow gives a new take) unless the shot before showed the same
    th ??= THEMES.find((t) => t[0] !== "cta" && t[0] !== prev && t[1].test(line));
    const fb = FALLBACK.find((f) => !used.has(f) && f !== prev) ?? FALLBACK.find((f) => f !== prev) ?? "hero";
    th ??= THEMES.find((t) => t[0] === fb);
    used.add(th[0]); prev = th[0];
    return { n: i + 1, line, theme: th[0], seconds: +(seconds * (line.length / total)).toFixed(1), prompt: open(`Vertical 9:16 video, 8 seconds. ${th[2][0].toUpperCase()}${th[2].slice(1)}. Camera: ${th[3]}. ${STYLE}`, i) };
  });
  // fewer lines than clips wanted: add calm product shots at the end (the editor uses them as cutaways)
  for (const name of FALLBACK) { if (shots.length >= n) break; if (used.has(name)) continue; const th = THEMES.find((t) => t[0] === name); used.add(name); shots.push({ n: shots.length + 1, line: "(cutaway)", theme: name, seconds: 0, prompt: `Vertical 9:16 video, 8 seconds. ${th[2][0].toUpperCase()}${th[2].slice(1)}. Camera: ${th[3]}. ${STYLE}` }); }
  return shots;
}

/** The page the owner works from: how to make the clips in Flow, then one prompt per shot. */
export function flowMarkdown({ id, title, shots, recording }) {
  return `# Google Flow shots: ${title}

Reel: \`${id}\` · ${shots.length} clips · ${recording ? "voice: your own recording (no ElevenLabs voice)" : "music-led edit"}

## How
1. Open https://labs.google/flow, start a new project, choose **Text to Video** and set the frame to **9:16 (portrait)**.
2. Paste each prompt below, generate, and download the best take (MP4). Name the files \`01.mp4\`, \`02.mp4\` … in this order.
3. Dashboard → Reels → this reel → **Upload Flow clips** (or put them in \`factory/reels/${id}/clips/\`), then **Done**.
4. Claude checks every clip (a bad face, hand or text gets cut), edits them to the voice and shows you the stills.

Tips: if a take shows a face close up, text, a cage instead of thin cables, or a grill unlike the real one (factory/house/material), generate again. Each clip is 8 s; the
editor uses the best 3–5 s.

## Shots
${shots.map((s) => `### ${String(s.n).padStart(2, "0")} · ${s.theme}${s.seconds ? ` · about ${s.seconds} s of voice` : ""}
Voice: ${s.line}

\`\`\`
${s.prompt}
\`\`\`
`).join("\n")}`;
}

// ------------------------------------------------------------------ concept shots (FLOW.md), written by Claude
// Owner, 5 Dec 2026: the word-matched prompts above missed the story (no child with a balloon on a Holi reel). Since
// then Claude writes each shot's fields (cast, action, camera …) and these functions turn them into Flow prompts.

/** The voice lines with rough timing (by length), for flow.json `lines`. */
export function voiceLines(text, seconds) {
  const ls = sentences(text), total = ls.reduce((a, l) => a + l.length, 0) || 1;
  let t = 0;
  return ls.map((line, i) => { const d = seconds * (line.length / total); const o = { n: i + 1, line, from: +t.toFixed(1), to: +(t + d).toFixed(1) }; t += d; return o; });
}

// History. 9 Dec 2026: Flow clips came back with a football that changed design, a hidden cut, an arm reaching THROUGH
// the cables (the opposite of the reel's claim) and cable spacing that changed between clips: each has its own
// sentence in every prompt. 10 Dec 2026 morning ("mistake chances should be only 1%"): one action, slow, one camera
// move, positive words only (a list of "no net, no cage" puts nets and cages into the model's head).
//
// 10 Dec 2026 evening, the owner: "I want it like real shooting videos, not AI generated: face, body, hands, legs,
// fingers, walking, running, playing, enjoying, laughing, worrying". The no-faces rule is gone. People are shown like
// a real phone / camera shoot, and every prompt is written the way Google's Veo guide and practitioners make people
// read as real (FLOW.md §3b, sources there):
//  - the SAME person in every clip: a fixed description pasted word for word + reference images of the face and the
//    full body from the front (Flow "Ingredients"), and the prompt says the person is the one in those images;
//  - real-camera language: a named shot size, an eye-level or handheld camera with one slow move or none, real light
//    sources, a lived-in home, visible skin texture (not "ultra realistic", which gives plastic skin);
//  - emotions as small physical actions ("her brow tightens, she pulls him closer"), never big ones (screams, big
//    laughs: teeth and faces break); natural blinking and breathing; nobody looks into the lens (it is not a vlog);
//  - motion at a natural pace with weight: feet planted on every step, a gentle jog at most, filmed from the side;
//  - every object, wall and building keeps its shape; hands in a simple relaxed grip; quiet ambience, no speech.
// 14 Dec 2026, owner: "all created characters look very desi village people; we have to make them modern and premium
// as our customers are". Top Grills' buyers live in new high-rise flats: the home, the people and their clothes in
// every prompt read as an affluent modern city family (FLOW.md §2, "Modern premium customers"); checkPlan refuses the
// village cues (printed cotton kurtis, dupattas, bindi and bangles, frocks, barefoot children, faded clothes …).
// the opening names the reel's own kind of home: a bungalow reel opened with "high-rise apartment" and told Flow
// two different places in one prompt (15 Dec 2026). A flat stays the default.
const HOME_KIND = /\b(twin bungalow|bungalow|villa|row ?house|duplex|penthouse|farmhouse)\b/i;
const homeOf = (place) => { const m = HOME_KIND.exec(place ?? ""); return m ? `premium modern ${m[1].toLowerCase()}` : "premium high-rise apartment"; };
const REAL = (place) => `Real phone-camera footage in a stylish family's ${homeOf(place)}: natural light from the windows and sky, true skin tones with visible skin texture.`;
const REAL_PLACE = (place) => `Real phone-camera footage in a ${homeOf(place).replace("premium high-rise", "premium modern high-rise")}: natural light from the windows and sky.`;
/** only when people are in the shot: how the family carries itself */
const PREMIUM_PEOPLE = "Everyone looks modern, well-groomed and well-dressed";
const RULES = "One unbroken 8-second take at a natural pace; the same clothes and objects throughout, every object, wall, door and building keeping its exact shape and size. A clean picture without writing. Sound: quiet natural ambience, no speech or music.";
/** only when people are in the shot: what makes a filmed person read as real */
const PEOPLE_RULES = "Faces stay natural and steady, blinking and breathing normally, eyes on what they are doing, never on the lens. Natural hands with five fingers in a relaxed grip; arms and legs move with real weight, feet planted on every step.";
const PHYSICS = "The cables are fixed, taut and perfectly straight and never move; every hand and object stays on the room side of them";
// 14 Dec 2026, owner: "there are different material showed in flow clips and we use different material in reality so
// viewers could be confused". Flow drew a chunky open C-channel with round brass swivel fittings and golden cables, and
// a deck railing (steel handrail, square posts, thick twisted chrome rope, chrome ferrules). The real grill, from the
// owner's photos and videos (factory/house/material): many identical thin light-grey cables under a clear coating
// (the twist visible close up) in one even row, between two slim angle tracks, one tight under the edge of the ceiling
// slab and one on top of the low balcony wall. The tracks are dark grey (most installs) or white, with a row of bolt
// heads on black washers (one per cable) under a flat cover strip. Close up there may be ONE thin horizontal support
// cable joined to each vertical cable by a small silver T-clip, and small crimped loops at the cable ends; no rail,
// posts or big fittings. From a few steps away it almost disappears. Written in positive words only (naming brass or
// a handrail puts them into the video); checkPlan refuses those words instead. plan.track "white" switches the colour.
/** The real Top Grills material: the words every grill prompt uses. */
export const MATERIAL = "many identical straight vertical stainless-steel cables, light grey under a clear coating, each equally thin as a pencil lead, evenly 2 inches apart, from a slim dark-grey track under the ceiling edge down to a matching slim track on the low balcony wall, open air between them, almost invisible against the sky";
const INVISIBLE = `The invisible grill: ${MATERIAL}`;
/** Said only when the real material photo (factory/house/material/material.jpg) is attached to the shot. */
export const MATERIAL_REF = "The cables and their ceiling track look exactly like the real grill in the reference photo";
/** Words that draw the wrong material (the 12 Dec 2026 clips): refused in a grill shot's text. */
export const WRONG_MATERIAL = /\b(hand ?rails?|top ?rails?|(steel|metal|railing|square|round) (posts?|pillars?|frames?)|brass|copper|bronze|gold(en)? (cables?|wires?|fittings?|tracks?|parts?)|(tan|beige|black|white|chrome|shiny) (cables?|wires?|ropes?)|(chrome|big|large) ferrules?|turnbuckles?|swage\w*|eye ?bolts?|swivels?|c-?channel|thick (cables?|wires?|ropes?)|twisted (wire )?ropes?|wire ropes?|deck railing|cable railing|aluminium|aluminum)\b/i;
/** Locks for things Flow changes on its own: added only when the shot shows them. */
const CURTAIN = "The curtain only sways gently on the room side, keeping its folds";
const WALK = "Each step lands flat and firm, with the body's weight moving naturally from foot to foot";
const ANIMAL = /\b(cat|dog|puppy|kitten|bird|parrot|pigeon|sparrow|rabbit|tortoise|pet)\b/i;
const GRILL_TEXT = {
  none: "The balcony has only its low open railing, with open air above it",
  invisible: INVISIBLE,
  iron: "The balcony is covered by an old heavy rusty iron grill like a cage, flaking dark paint, the view chopped into small boxes",
  // 10 Dec 2026, "glass vs invisible" reel: the before-picture is a balcony sealed with glass, not an open railing
  glass: "The balcony opening is fully closed from the wall up to the ceiling by tall clear sliding glass panels in slim dark-grey aluminium frames, shut tight",
};
/** Shot sizes, like a real shoot. Faces are welcome; the size decides how much of the person Flow has to draw. */
export const FRAMING = {
  close: "Framing: a close-up of {who}'s face and shoulders at eye level, the face sharp and natural",
  medium: "Framing: a medium shot of {who} from the waist up at eye level",
  full: "Framing: a full shot of {who} from head to feet, with the floor under the feet in the frame",
  wide: "Framing: a wide shot of {who} in the whole space, with room around {who}",
  hands: "Framing: a close insert shot of the hands, forearms and what they touch",
  feet: "Framing: a low shot at floor level of the legs and feet",
  back: "Framing: the camera stays behind {who}, looking past {who} toward the view",
  far: "Framing: a wide shot; {who} are small and far from the camera (under a quarter of the frame height)",
  silhouette: "Framing: {who} are between the camera and the bright sky, lit from behind, so {who} read as a dark silhouette",
  product: "Framing: the product and the place only, with no people in the picture",
};
const PEOPLE_FRAMINGS = ["close", "medium", "full", "wide", "hands", "feet", "back", "far", "silhouette"];
/** shot sizes that show a face: these attach the person's face reference */
const FACE_FRAMINGS = ["close", "medium", "full"];
const cap = (s) => String(s ?? "").trim().replace(/^./, (c) => c.toUpperCase()).replace(/[.;,\s]+$/, "");
const whoText = (ids) => (ids.length > 1 ? `the ${ids.slice(0, -1).join(", the ")} and the ${ids.at(-1)}` : ids.length ? `the ${ids[0]}` : "the people");
const framingText = (shot) => {
  const f = shot.framing ?? ((shot.cast ?? []).length ? null : "product");
  if (!f || !FRAMING[f]) return "";
  const ids = shot.cast ?? [];
  let t = FRAMING[f].split("{who}").join(whoText(ids));
  // "the father are small" reads wrong for one person: one person gets singular verbs
  if (ids.length === 1) t = t.replace(" are small", " is small").replace(" are between", " is between").replace(" read as", " reads as");
  return t;
};
/** A child in the cast (an age under 16, or child words in the id / look): Flow takes no reference photo of one. */
export const isChild = (c) => {
  if (!c) return false;
  const t = `${c.id ?? ""} ${c.look ?? ""}`, m = t.match(/\b(\d{1,2})[- ]years?[- ]old\b/i);
  return m ? Number(m[1]) < 16 : /\b(child|kid|boy|girl|baby|toddler|infant|son|daughter)\b/i.test(t);
};
const isAnimal = (c) => ANIMAL.test(`${c?.id ?? ""} ${c?.look ?? ""}`);

/** One shot's Flow prompt: real-footage opening, framing, the shot's own fields, the cast looks word for word (the
 *  same person as the reference images), the emotion as a small action, place, grill, camera, light, rules. */
export function buildPrompt(shot, plan) {
  const who = (shot.cast ?? []).map((id) => plan.cast?.find((c) => c.id === id)).filter(Boolean);
  const things = (shot.props ?? []).map((id) => plan.props?.find((c) => c.id === id)).filter(Boolean);
  const people = who.filter((c) => !isAnimal(c));
  const refs = shotIngredients(shot, plan);
  const look = (c) => String(c.look ?? "").replace(/[.\s]+$/, "");
  const parts = [
    "Vertical 9:16 video, 8 seconds.",
    people.length ? REAL(plan.place) : REAL_PLACE(plan.place),
    framingText(shot) ? `${framingText(shot)}.` : "",
    `${cap(shot.subject)}. ${cap(shot.action)}.`,
    // emotion: a small physical action of the face and body, not a label ("worried")
    shot.emotion ? `${cap(shot.emotion)}.` : "",
    // the same person in every clip: the fixed look word for word, tied to the reference images when attached
    who.length ? `${who.map((c) => shot.framing === "hands" && c.hands ? `The ${c.id}'s hands: ${String(c.hands).replace(/[.\s]+$/, "")}`
      : shot.framing === "feet" && c.feet ? `The ${c.id}'s legs and feet: ${String(c.feet).replace(/[.\s]+$/, "")}`
      : refs.some((r) => r === c.id || r === `${c.id}-face`) ? `The ${c.id} is the same person as in the reference images: ${look(c)}`
      : `The ${c.id}: ${look(c)}`).join(". ")}.` : "",
    things.length ? `${things.map((c) => `The ${c.id} is ${String(c.look ?? "").replace(/[.\s]+$/, "")}, exactly the same in every frame`).join(". ")}.` : "",
    // animals: same markings, whole body, slow (a pet that grows a leg or changes colour fails the cast check)
    ...who.filter(isAnimal).map((c) => `The ${c.id} moves slowly and stays whole, with the same colours and markings in every frame.`),
    // walking / running: feet that slide over the floor are the clearest sign of an AI clip
    people.length && /\b(walk\w*|step\w*|jog\w*|run\w*|stroll\w*|pac(e|es|ing)|danc\w*)\b/i.test(shot.action ?? "") ? `${WALK}.` : "",
    // a curtain in the picture billows into new shapes, and through the cables, unless it is held still
    /\bcurtain/i.test(`${shot.subject} ${shot.action} ${shot.details ?? ""}`) || (/\bcurtain/i.test(plan.place ?? "") && /\b(doorway|door|inside|room)\b/i.test(shot.camera ?? "")) ? `${CURTAIN}.` : "",
    shot.details ? `${cap(shot.details)}.` : "",
    plan.place ? `Setting: ${cap(plan.place)}.` : "",
    shot.grill && GRILL_TEXT[shot.grill] ? `${GRILL_TEXT[shot.grill]}.` : "",
    shot.grill === "invisible" ? `${PHYSICS}.` : "",
    refs.includes("material") ? `${MATERIAL_REF}.` : "",
    (shot.avoid ?? []).length ? `Important: ${[].concat(shot.avoid).join("; ")}.` : "",
    `Camera: ${cap(shot.camera)}.`,
    shot.light ? `Light: ${cap(shot.light)}.` : "",
    RULES,
    people.length ? PEOPLE_RULES : "",
    people.length ? `${PREMIUM_PEOPLE}.` : "",
  ];
  const out = parts.filter(Boolean).join(" ");
  // the tracks come in dark grey (default) and white (owner's photos, 14 Dec 2026): plan "track": "white"
  return plan.track === "white" ? out.replace(/dark-grey track/g, "white track") : out;
}

const BEATS = ["hook", "worry", "turn", "fix", "proof", "cta"];
// real footage, not a vlog: nobody looks into the lens (the reels are filmed scenes)
const LENS = /looks? (straight )?(in)?to (the )?(camera|lens)|smil(es|ing) (in)?to (the )?(camera|lens)|at the (camera|lens)\b|towards? the (camera|lens)\b|selfie|vlog/i;
const TEXTY = /\b(text|caption|logo|sign(board)?|banner|subtitle|watermark|written)\b/i;
const WRONG_GRILL = /\b(net|mesh|cage|glass|horizontal wires?)\b/i;
// 14 Dec 2026, owner: the cast looked like "desi village people"; customers are modern and premium
const VILLAGE = /\b(village\w*|rural|faded|worn[- ]out|torn|patched|ragged|shabby|old (saree|sari|kurta|shirt)|dhoti|lungi|gamcha|turban|pagdi|chappals?|hawai|rubber slippers|barefoot|bare feet|oiled hair|plait with (a )?(ribbon|flowers?)|gajra|nose ring|nath|mangalsutra|toe rings?|anklets?|payal|(gold |glass |thin |many )?bangles|bindi|sindoor|tilak|cotton frock|frock|vest|banian|baniyan|gold chain|thick moustache|handlebar moustache)\b/i;
const TRADITIONAL = /\b(kurta|kurti|dupatta|saree|sari|salwar|churidar|ghagra|chaniya|lehenga|printed cotton)\b/i;
const FESTIVE = /\b(diwali|navratri|garba|holi|uttarayan|kite festival|janmashtami|raksha ?bandhan|rakhi|wedding|puja|pooja|festival|festive)\b|દિવાળી|નવરાત્રી|ગરબા|હોળી|ઉત્તરાયણ/i;
const VILLAGE_PLACE = /\b(village\w*|rural|chawl|slum|hut|tin roof|asbestos|old building|old society|crumbling|peeling paint|damp walls?|stained walls?|terracotta|red oxide|kota stone|mosaic (floor|tiles)|plastic chairs?|clothes ?lines?|drying clothes|washing line|charpai|khaat|steel almirah|tube ?light|cooler|cream (tower|building)s?|cream society)\b/i;
const PREMIUM_HINT = "say a modern, well-off look, e.g. a crisp linen shirt or a fitted polo with tailored chinos and a smart watch for a man; a solid-colour knit top or a chic co-ord set with styled open hair and small stud earrings for a woman; neat branded casual wear with clean sneakers or soft home slippers for a child";
// Flow refuses "harmful content related to minors" (owner's Holi shot, 5 Dec 2026): a child may never be shown in
// danger (leaning over, climbing, on a stool at the railing, slipping, falling, at the edge)
const CHILDISH = /\b(child|kid|boy|girl|baby|toddler|son|daughter|infant)\b|\b\d{1,2}-year-old\b/i;
const DANGER = /\blean(s|ing)? (his |her |their )?(chest |body )?(far )?(over|out)|\bclimb|tiptoe|\b(stands?|standing) on (a|the) .{0,20}stool|slip(s|ping)?\b|\bfall(s|ing)? (off|over|down)|over the railing|\bsteps? (up )?onto (the )?(lowest |bottom )?(bar|rail)|chest (forward |out )?over|onto (his|her|their) toes|dangl|hang(s|ing)? (over|from)/i;

// talking without a voice: the reel's voice is the recording, so moving lips in a clip look dubbed
const TALK = /\b(talk\w*|speak\w*|say(s|ing)?|chat\w*|sing(s|ing)?|shout\w*|whisper\w*|tells?|telling|explain\w*|argu\w*|call(s|ing) out)\b/i;
// big emotions break faces and teeth in Veo: a soft smile or a quiet laugh, small worried looks (FLOW.md §3b)
const BIG_EMOTION = /\b(scream\w*|shriek\w*|yell(s|ed|ing)?|hysteric\w*|sob(s|bed|bing)?|wail(s|ed|ing)?|bawl\w*|roar\w* with laughter|laugh\w* (loudly|hard|out loud|uncontrollably)|burst\w* (into|out) (laughter|tears|laughing|crying)|belly laugh|crying loudly|tears stream\w*|panic\w*|terrified|horrified|grin\w* widely|big (smile|grin|laugh))\b/i;
const LAUGH = /\blaugh\w*/i;
// two bodies touching: arms and hands merge
const TOUCHING = /\b(hug\w*|embrac\w*|cuddl\w*|kiss\w*|shak\w* hands|handshake|high[- ]five|pass(es|ing)? (the|a|an|his|her) \w+ to|carr(y|ies|ying) (the|his|her|a) (child|son|daughter|boy|girl|baby)|piggy[- ]?back|lift\w* (the|his|her) (child|son|daughter|boy|girl|baby))\b/i;
// mouths and food: cups and food melt into faces
const EATING = /\b(eat\w*|drink\w*|sip\w*|bit(e|es|ing)|chew\w*|lick\w*|brush\w* (his|her|their) teeth)\b/i;
// running is allowed as a gentle jog filmed from the side or behind; never toward the lens or close
const RUN = /\b(run\w*|ran|jog\w*|chas\w*|sprint\w*)\b/i;
const GENTLE = /\b(gentl\w*|light(ly)?|slow(ly)?|easy|easily|relaxed|playful(ly)?|small steps|jog\w*)\b/i;
// a mirror makes Flow draw a second, different person
const MIRROR = /\b(mirror|reflection|reflected)\b/i;
// force on the cables
const FORCE = /\b(push\w*|press\w*|squash\w*|squeez\w*|forc\w*|kick\w*|throw\w*|tosse?s?|hit\w*|punch\w*|pull\w*|tug\w*|shak\w*|lean(s|ing)? (on|against|into)|bend\w*|bounc\w*|strik\w*|slam\w*|yank\w*|rattl\w*|twang\w*|pluck\w*)\b/i;
// two actions in one clip
const HIDDEN_CUT = /\b(then|after that|afterwards|later|meanwhile|again|twice|repeat\w*|suddenly|cut to|moments? later|finally|in the end)\b|\b(at|by) the end,|;/i;
// fast moves
const FAST = /\b(quick(ly)?|fast|rapid(ly)?|sudden(ly)?|rush\w*|jump\w*|throw\w*|toss\w*|spin\w*|whip\w*|dash\w*|snatch\w*|sprint\w*|leap\w*|race[sd]?|racing|hurr(y|ies|ied)|turns? (around )?(sharply|abruptly))\b/i;
const CAM_MOVES = /\b(push[- ]?in|pull[- ]?out|pan(s|ning)?|tilt(s|ing)?|dolly|orbit\w*|crane|zoom\w*|tracking|truck\w*|arc(s|ing)?|rack focus|boom)\b/gi;
// things with writing on them: Flow draws garbled text
const SCREENS = /\b(phone screen|screen showing|laptop screen|tv screen|television|newspaper|magazine|poster|label|price tag|calendar|clock face|number plate|license plate|book cover|packaging|box with print|shop sign|notice)\b/i;
// fingers doing something detailed: extra or melted fingers
const FINGERS = /\bcount\w* on (his |her |their )?fingers|\bpoint(s|ing)? (at|to)\b|\bsnap\w* (his |her |their )?fingers|\bthumbs?[- ]up|\bpeace sign|\btyp(e|es|ing)\b|\bthread\w* (a |the )?needle|\bti(e|es|ing) (a )?knot|\binterlac\w*|\bfingers? (spread|apart|wide)|\bwav(e|es|ing) (his |her |their )?(hand|fingers)/i;
// a big object moved inside the clip changes shape (society reel: a door, an iron panel)
const BIG_MOVE = /\b(door|panel|window|shutter|gate|frame|sheet|board|grill)\b[^.;]{0,25}\b(swing(s|ing)?|opens|opening|closes|closing|lower(s|ed|ing)|rais(es|ed|ing)|lift(s|ed|ing)|slid(es|ing)|moves|moving|carri(es|ed)|carrying|rotat(es|ing)|turns|turning)\b/i;
const COLOURS = /\b(white|black|grey|gray|silver|red|maroon|pink|orange|yellow|gold(en)?|green|olive|teal|turquoise|cyan|blue|navy|indigo|purple|violet|lilac|brown|beige|cream|tan|khaki|ivory|steel|chrome|transparent|clear|multi-?colou?red|colou?rful)\b/i;

/** flow.json written by Claude → { errors, warnings } (FLOW.md rules). `banned` = words from facts.json. */
export function checkPlan(plan, banned = []) {
  const errors = [], warnings = [];
  const festive = FESTIVE.test(`${plan.concept ?? ""} ${plan.place ?? ""}`);
  const vplace = String(plan.place ?? "").match(VILLAGE_PLACE);
  if (vplace) errors.push(`place: "${vplace[0]}" makes the home look old or low-budget. Our customers live in new premium high-rise flats: large-format marble or porcelain tiles, a wooden-deck balcony, designer planters, lounge chairs, glass sliding doors, a skyline of modern towers (FLOW.md §2)`);
  const lines = plan.lines ?? [], shots = plan.shots ?? [], cast = plan.cast ?? [];
  if (!plan.concept || String(plan.concept).split(/\s+/).length < 12) errors.push("concept: write the story in 1–2 full sentences (who, where, what goes wrong, what changes)");
  if (!plan.place || String(plan.place).length < 40) errors.push("place: describe the one setting concretely (floor, balcony, railing, what is below, view, time of day)");
  if (!cast.length) warnings.push("cast: no people (fine for product-only reels, but a story needs its family)");
  if (plan.track != null && !["dark-grey", "white"].includes(plan.track)) errors.push(`track: "${plan.track}" — the real tracks are "dark-grey" (default) or "white"`);
  if (WRONG_MATERIAL.test(plan.place ?? "") && shots.some((s) => s.grill === "invisible")) errors.push(`place: "${String(plan.place).match(WRONG_MATERIAL)[0]}" draws a different grill into every invisible-grill shot. Describe a plain low balcony wall (parapet); the grill's look comes from the prompt and the real material photo`);
  for (const c of cast) if (!c.id || !c.look || c.look.split(/\s+/).length < 8) errors.push(`cast ${c.id ?? "?"}: the look needs age, hair, clothes and colours (8+ words)`);
  // faces are shown now: the same face in every clip needs a fixed, concrete face description (Veo guide)
  for (const c of cast.filter((x) => x.look && !isAnimal(x))) {
    // 14 Dec 2026: modern premium customers, never village-looking people (festival concepts may wear designer festive wear)
    const vil = !isAnimal(c) && String(c.look).match(festive ? VILLAGE : new RegExp(`${VILLAGE.source}|${TRADITIONAL.source}`, "i"));
    if (vil) errors.push(`cast ${c.id}: "${vil[0]}" makes a village / small-town look. Our customers are modern, premium city families: ${PREMIUM_HINT} (FLOW.md §2)`);
    if (!/\b(skin|complexion|wheatish|fair|dusky)\b/i.test(c.look)) errors.push(`cast ${c.id}: say the skin tone (e.g. "wheatish-brown skin"): faces are shown, and the same face in every clip needs it`);
    if (!/\b(face|jaw|cheek\w*|eyes|eyebrows|nose|moustache|beard|stubble|clean-shaven|dimple\w*|freckle\w*|mole|glasses|bindi)\b/i.test(c.look)) errors.push(`cast ${c.id}: describe the face (shape, eyes, moustache / beard / clean-shaven, glasses, a mole or bindi): this exact text goes into every clip so the same person appears`);
    if (c.look.split(/\s+/).length < 16) warnings.push(`cast ${c.id}: the look has ${c.look.split(/\s+/).length} words; 16–35 concrete words (age, build, skin, face, hair, clothes with colours) keep the person the same in every clip`);
  }
  if (shots.length < 4 || shots.length > 10) errors.push(`${shots.length} shots: write 4–10`);
  const covered = new Set(shots.flatMap((s) => s.lines ?? []));
  for (const l of lines) if (!covered.has(l.n)) errors.push(`voice line ${l.n} has no shot: "${l.line.slice(0, 60)}"`);
  const turn = shots.findIndex((s) => s.beat === "turn");
  const props = plan.props ?? [];
  for (const c of props) if (!c.id || !c.look || c.look.split(/\s+/).length < 6) errors.push(`prop ${c.id ?? "?"}: describe it exactly (size, colours, pattern: 6+ words) so Flow draws the same one in every clip`);
  // the topic: every starred key word of the voice must be pictured by a shot ("covers" = the voice's own words)
  const keyWords = (plan.keyWords ?? []).map((w) => String(w).replace(/[*.,?!…:—]/g, "")).filter(Boolean);
  const norm = (w) => String(w).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
  const coveredWords = shots.flatMap((s) => [].concat(s.covers ?? [])).map(norm);
  for (const k of keyWords) if (!coveredWords.some((c) => c && (norm(k).includes(c) || c.includes(norm(k))))) errors.push(`key word "${k}" is not pictured by any shot: add it to a shot's "covers" and show it in that shot's action`);
  shots.forEach((s, i) => {
    const tag = `shot ${s.n ?? i + 1}`;
    for (const f of ["subject", "action", "camera"]) if (!s[f] || String(s[f]).trim().length < 12) errors.push(`${tag}: "${f}" is missing or too short`);
    if (s.action && s.action.split(/\s+/).length < 10) errors.push(`${tag}: the action needs what happens from start to end (10+ words)`);
    if (!BEATS.includes(s.beat)) errors.push(`${tag}: beat must be one of ${BEATS.join(", ")}`);
    // "covers": the words of its voice line this shot pictures, copied from the line (proof the shot is on topic)
    const own = (s.lines ?? []).map((n) => lines.find((l) => l.n === n)?.line ?? "").join(" ");
    if (!Array.isArray(s.covers) || !s.covers.length) errors.push(`${tag}: "covers" is missing: list the words of its voice line that this shot shows (e.g. ["ફૂટબોલની", "માથા"])`);
    else for (const w of s.covers) if (own && !norm(own).includes(norm(w))) errors.push(`${tag}: covers "${w}" is not in its voice line(s) ${JSON.stringify(s.lines)}`);
    // "must": 1–3 things that have to be visible; the clip check after Flow (flow-qc) tests every clip against them
    if (!Array.isArray(s.must) || !s.must.length || s.must.length > 4) errors.push(`${tag}: "must" needs 1–3 things that have to be visible in the clip (what the clip check looks for)`);
    const mention = `${s.subject} ${s.action} ${s.details ?? ""}`.toLowerCase();
    for (const c of props) if (c.id && new RegExp(`\\b${c.id}\\b`, "i").test(mention) && !(s.props ?? []).includes(c.id)) errors.push(`${tag}: it shows the ${c.id}: add "${c.id}" to its "props" so the exact look goes into the prompt`);
    for (const id of s.props ?? []) if (!props.some((c) => c.id === id)) errors.push(`${tag}: prop "${id}" is not in the props list`);
    const cam = String(s.camera ?? "").toLowerCase();
    // a hand or object "through / between" the cables shows the grill failing
    if (s.grill === "invisible" && /\b(through|between|into)\b[^.;]{0,30}\b(cables?|wires?|gap)\b/i.test(s.action ?? "") && !/\b(cannot|can't|never|does not|doesn't|fails? to|stops?|blocked|bounces?)\b/i.test(s.action ?? "")) errors.push(`${tag}: the action puts something through/between the cables without saying it is stopped; Flow will draw it passing. Write that it is pushed AGAINST the cables and stays on the room side`);
    if (!Array.isArray(s.lines) || !s.lines.length) errors.push(`${tag}: "lines" (which voice lines it plays under) is missing`);
    for (const id of s.cast ?? []) if (!cast.some((c) => c.id === id)) errors.push(`${tag}: cast "${id}" is not in the cast list`);
    if (!["none", "invisible", "iron", "glass"].includes(s.grill)) errors.push(`${tag}: grill must be none, invisible, iron or glass`);
    // the worry shows the open balcony; a process reel (installation) may show the grill before the brand is named
    if (turn >= 0 && i < turn && s.grill === "invisible" && s.beat === "worry") errors.push(`${tag}: a worry shot before Top Grills is named shows the open balcony (grill "none")`);
    if (turn >= 0 && i >= turn && s.grill === "none" && s.beat !== "cta") warnings.push(`${tag}: after the turn the balcony should show the invisible grill`);
    const txt = [s.subject, s.action, s.camera, s.light, s.details].join(" ");
    const kids = (s.cast ?? []).some((id) => CHILDISH.test(`${id} ${cast.find((c) => c.id === id)?.look ?? ""}`)) || CHILDISH.test(`${s.subject} ${s.action}`);
    if (kids && DANGER.test(`${s.subject} ${s.action} ${s.details ?? ""}`)) errors.push(`${tag}: Flow refuses a child in danger (leaning over, climbing, standing on a stool, slipping, falling). Show the risk without the child: the empty stool at the railing, toys rolling to the edge, a parent rushing in, the long drop (FLOW.md)`);
    if (LENS.test(txt)) errors.push(`${tag}: "${txt.match(LENS)[0]}": nobody looks into the lens; this is filmed like a real scene, not a vlog (FLOW.md)`);
    if (TEXTY.test(txt)) errors.push(`${tag}: no text, signs or logos in the picture (the reel adds its own text)`);
    if (s.grill === "invisible" && WRONG_GRILL.test(txt)) errors.push(`${tag}: the invisible grill is thin vertical steel cables: never a net, mesh, cage, glass or horizontal wires`);
    // 14 Dec 2026: the real material only (factory/house/material); these words drew a different product
    if (s.grill === "invisible" && WRONG_MATERIAL.test(`${txt} ${(s.must ?? []).join(" ")}`)) errors.push(`${tag}: "${`${txt} ${(s.must ?? []).join(" ")}`.match(WRONG_MATERIAL)[0]}" is not our material. The real grill is only thin light silver-grey cables from one slim dark-grey track under the ceiling into the low wall (factory/house/material); leave the grill's look to the prompt`);
    for (const b of banned) if (b && txt.toLowerCase().includes(String(b).toLowerCase())) errors.push(`${tag}: banned claim "${b}"`);
    // ---- 10 Dec 2026: the shot designs that failed in Flow are refused before a credit is spent
    const act = String(s.action ?? ""), ids = s.cast ?? [];
    // pulling out a measuring tape is not force on the cables
    const body = `${s.subject ?? ""} ${act}`.replace(/\b(pull\w*|draw\w*|stretch\w*) (out )?(the |a |his |her )?(measuring )?tape( out)?/gi, "extends the tape")
      // a camera move ("the camera slowly pushes in / pulls out") is not force on the cables
      .replace(/\b(camera|lens|view)( \w+){0,2} (push(es|ing)?|pull(s|ing)?)[- ](in|out|back|forward)\b/gi, "the camera moves");
    // framing: the shot size, like a real shoot (faces welcome since the owner's "real shooting videos", 10 Dec 2026)
    if (ids.length && !PEOPLE_FRAMINGS.includes(s.framing)) errors.push(`${tag}: "framing" must be one of ${PEOPLE_FRAMINGS.join(", ")} for a shot with people (the shot size: how much of the person Flow draws)`);
    if (!ids.length && s.framing && s.framing !== "product") errors.push(`${tag}: framing "${s.framing}" needs people in "cast" (a shot without people is "product")`);
    if (ids.length > 2) errors.push(`${tag}: ${ids.length} people in one shot: at most 2 (each extra person is another face and body to keep right)`);
    if (ids.length === 2 && s.framing === "close") errors.push(`${tag}: a close-up holds one face: frame two people "medium" or wider`);
    const humans = ids.filter((id) => !isAnimal(cast.find((c) => c.id === id) ?? { id }));
    const kidCast = humans.some((id) => CHILDISH.test(`${id} ${cast.find((c) => c.id === id)?.look ?? ""}`));
    const feel = `${act} ${s.emotion ?? ""}`;
    if (humans.length) {
      if (TALK.test(act)) errors.push(`${tag}: "${act.match(TALK)[0]}": lips moving without the voice look dubbed (the reel's voice is the recording). Show it without speech: a look, a gesture, a small smile`);
      if (BIG_EMOTION.test(feel)) errors.push(`${tag}: "${feel.match(BIG_EMOTION)[0]}": a big emotion breaks faces and teeth in Flow. Play it small: a soft smile, a quiet laugh with lips just parted, brows drawing together, a hand pressed to the chest`);
      else if (LAUGH.test(feel) && !/\b(soft(ly)?|quiet(ly)?|gentl\w*|small|little|lips? (just |slightly )?part\w*|closed)\b/i.test(feel)) warnings.push(`${tag}: a laugh: write it soft ("laughs quietly, lips just parted, eyes creasing"): an open-mouth laugh changes the teeth`);
      if (TOUCHING.test(act)) warnings.push(`${tag}: "${act.match(TOUCHING)[0]}": two bodies touching often merge arms and hands in Flow. Keep it simple and slow, frame it "medium" or "full", and make 4 takes`);
      if (EATING.test(act)) warnings.push(`${tag}: "${act.match(EATING)[0]}": food and cups melt into mouths in Flow; show the moment just before or after`);
      if (MIRROR.test(`${s.subject} ${act} ${s.details ?? ""}`)) errors.push(`${tag}: a mirror or reflection makes Flow draw a second, different person`);
      if (RUN.test(act)) {
        if (/\b(towards?|at|into) the (camera|lens)\b/i.test(act) || ["close", "medium"].includes(s.framing)) errors.push(`${tag}: running in a ${s.framing} shot or toward the camera smears faces and legs: film it "full", "wide", "back" or "far", from the side or behind`);
        if (!GENTLE.test(act)) errors.push(`${tag}: running at full speed smears in Flow: write it as a gentle jog or playful small running steps`);
      }
      if (!s.emotion && ["close", "medium"].includes(s.framing)) warnings.push(`${tag}: a ${s.framing} shot shows the face: add "emotion" as a small physical action (e.g. "her brow tightens and she presses her lips together"), so the face acts like a real person`);
      if (s.emotion && /^\s*(happy|sad|worried|scared|angry|excited|joyful|anxious|relieved|proud|nervous|calm)\s*\.?\s*$/i.test(s.emotion)) errors.push(`${tag}: emotion "${s.emotion}" is a label: write what the face and body do ("her shoulders drop and a small relieved smile spreads")`);
    }
    // children: Google may refuse child content (its policy); a close-up of a child is the most likely refusal
    if (kidCast && s.framing === "close") warnings.push(`${tag}: a close-up of a child is the shot Google's safety filter refuses most: "medium" or wider is safer`);
    if (FINGERS.test(act)) errors.push(`${tag}: detailed finger work ("${act.match(FINGERS)[0]}") comes out with extra or melted fingers: a simple hold, touch or slide`);
    if (BIG_MOVE.test(act)) warnings.push(`${tag}: a big object moves in the clip ("${act.match(BIG_MOVE)[0]}"): Flow changes its shape as it moves (society reel: a door, an iron panel). Keep it still, or move only a small part of it slowly`);
    if (["hands", "feet"].includes(s.framing) && /\b(wide|full[- ]body|establishing)\b/i.test(cam)) errors.push(`${tag}: framing "${s.framing}" is a tight shot, but the camera says wide / full body`);
    // physics: any force on the cables makes Flow bend or open them (9 Dec: the ball dropped through)
    if (s.grill === "invisible" && FORCE.test(body) && /\b(cables?|wires?|grill|gap)\b/i.test(body)) errors.push(`${tag}: force on the cables ("${body.match(FORCE)[0]}"): Flow bends or opens them and the clip shows the opposite of the claim. Let the object rest still against the cables, or show strength with a still product shot`);
    // one action, slow: hidden cuts and jumps come from two actions or fast moves
    if (HIDDEN_CUT.test(act)) errors.push(`${tag}: "${act.match(HIDDEN_CUT)[0]}" makes two actions in one clip and Flow puts a hidden cut between them: one continuous action`);
    if (act.replace(/\b(e\.g|i\.e|approx|no|vs|mr|mrs|dr)\.\s/gi, "").split(/[.!?](\s|$)/).filter((x) => x && x.trim().length > 3).length > 1) errors.push(`${tag}: the action has more than one sentence: write ONE continuous action (start → end)`);
    if (act.split(/\s+/).length > 35) errors.push(`${tag}: the action has ${act.split(/\s+/).length} words: at most 35 (one simple action Flow can follow for 8 s)`);
    if (FAST.test(body)) errors.push(`${tag}: a fast move ("${body.match(FAST)[0]}") smears or jumps in Flow: make it slow and steady`);
    // camera: one movement only
    const moves = (cam.match(CAM_MOVES) ?? []).map((m) => m.toLowerCase().replace(/s$/, ""));
    if (new Set(moves).size > 1) errors.push(`${tag}: the camera has ${new Set(moves).size} movements (${[...new Set(moves)].join(", ")}): one only`);
    if (!/\b(static|still|locked|tripod|handheld|hand-held|follows?|following|tracking|push[- ]?in|pull[- ]?out|pan\w*|tilt\w*|dolly|gimbal|steady)\b/i.test(cam)) errors.push(`${tag}: the camera does not say how it moves: "static", "handheld, slight natural sway", "slowly follows her" or one slow move (a real operator always does one of these)`);
    if (/\b(shak|whip|spin|crash zoom|snap zoom|fast)\w*/i.test(cam)) errors.push(`${tag}: a shaky or fast camera ("${cam.match(/\b(shak|whip|spin|crash zoom|snap zoom|fast)\w*/i)[0]}") makes jumps: a slow, steady camera`);
    if (!s.light || String(s.light).trim().length < 8) errors.push(`${tag}: "light" is missing: the same time of day in every shot keeps the clips matching`);
    if ((s.props ?? []).length > 1) errors.push(`${tag}: ${(s.props ?? []).length} props in one shot: at most 1 (each extra object is a chance to change design)`);
    if (SCREENS.test(body + " " + (s.details ?? ""))) errors.push(`${tag}: "${(body + " " + (s.details ?? "")).match(SCREENS)[0]}" has writing on it and Flow draws garbled text: leave it out`);
    const p = buildPrompt(s, plan);
    if (p.length > 2000) errors.push(`${tag}: the prompt is ${p.length} characters: at most 2,000 (a long prompt makes Flow skip parts); shorten the fields`);
    else if (p.length > 1700) warnings.push(`${tag}: the prompt is ${p.length} characters; under ~1,700 is followed more closely`);
    for (const id of ids) {
      const c = cast.find((x) => x.id === id);
      if (c && s.framing === "hands" && !c.hands) errors.push(`${tag}: frames the ${id}'s hands: give cast ${id} a "hands" look (skin, sleeves, watch, rings: what is in the frame), so the prompt does not describe hair and invite a head`);
      if (c && s.framing === "feet" && !c.feet) errors.push(`${tag}: frames the ${id}'s feet: give cast ${id} a "feet" look (trousers, footwear)`);
    }
  });
  for (const c of props) if (c.look && !COLOURS.test(c.look)) errors.push(`prop ${c.id}: say its colours (e.g. "white with black pentagons"): without colours Flow picks new ones each clip`);
  for (const c of cast) if (c.look && !COLOURS.test(c.look)) errors.push(`cast ${c.id}: say the colours of the clothes`);
  if (turn < 0) errors.push('no shot has beat "turn" (the moment Top Grills is named)');
  const cams = new Set(shots.map((s) => String(s.camera ?? "").split(/[ ,]/)[0].toLowerCase()));
  if (shots.length >= 5 && cams.size < 3) warnings.push("the camera hardly changes: mix wide, medium, close, macro, POV, top-down");
  return { errors, warnings };
}

// ------------------------------------------------------------------ ingredients + takes (10 Dec 2026)
// Flow's "Ingredients to Video" (Veo 3.1, 9:16 since Jan 2026) takes up to 3 reference images per clip and keeps
// people and objects the same between clips: the ball that turned yellow-black on 9 Dec would have stayed white.
// Since the owner asked for real-shoot people with faces (10 Dec 2026 evening), each person gets TWO references from
// the FRONT, made the way Google's Flow help asks (plain background, same outfit, same light): a head-and-shoulders
// face picture and a full-body picture. A shot that shows the face attaches both; a wide one only the full body.
/** The reference images to make first (Flow → image), and which ones each shot attaches (at most 3). */
const withArticle = (t) => { const x = String(t ?? "").trim().replace(/[.\s]+$/, ""); return /^(a|an|the|one|two)\b/i.test(x) ? x : `${/^[aeiou]/i.test(x) ? "an" : "a"} ${x}`; };
const REF_LOOK = "plain light-grey studio background, soft even daylight, natural skin texture, real photograph, vertical 9:16";
export function ingredients(plan) {
  const list = [];
  for (const c of plan.cast ?? []) {
    // 14 Dec 2026: Google Flow silently refuses an uploaded photo of a child (policy), so children get no reference
    // pictures; their fixed look in every prompt keeps them as close as Flow allows
    if (isChild(c)) continue;
    if (isAnimal(c)) { list.push({ id: c.id, kind: "animal", prompt: `Photorealistic photo of ${withArticle(c.look)}, the whole body seen from the side, standing still on a ${REF_LOOK}.` }); continue; }
    list.push({ id: `${c.id}-face`, kind: "face", prompt: `Photorealistic head-and-shoulders portrait of ${withArticle(c.look)}, facing the camera straight on with a calm neutral expression, mouth closed, ${REF_LOOK}.` });
    list.push({ id: c.id, kind: "person", prompt: `Photorealistic full-body photo of ${withArticle(c.look)}, standing straight and facing the camera, arms relaxed at the sides, the same outfit from head to shoes, ${REF_LOOK}.` });
  }
  for (const c of plan.props ?? []) list.push({ id: c.id, kind: "object", prompt: `Photorealistic product photo of ${withArticle(c.look)}, alone in the middle of a plain white background, soft even light, sharp detail.` });
  if (plan.place) list.push({ id: "place", kind: "place", prompt: `Photorealistic empty scene, vertical 9:16: ${cap(plan.place)}. ${INVISIBLE}. Nobody in the picture.` });
  return list;
}
export function shotIngredients(shot, plan, max = 3) {
  // people first (identity matters most), then the prop, then the place; at most 3 images per clip
  const ids = [];
  for (const id of shot.cast ?? []) {
    const c = plan.cast?.find((x) => x.id === id);
    if (["hands", "feet"].includes(shot.framing)) continue; // only hands or legs in the frame: no person picture
    if (isChild(c)) continue; // Flow refuses children's photos (see ingredients)
    if (c && !isAnimal(c) && FACE_FRAMINGS.includes(shot.framing) && (shot.cast ?? []).length === 1) ids.push(`${id}-face`);
    ids.push(id);
  }
  ids.push(...(shot.props ?? []));
  if (plan.place && shot.grill === "invisible") ids.push("place");
  // 14 Dec 2026: the real material photo (factory/house/material/material.jpg) on every grill shot that has room
  if (shot.grill === "invisible" && plan.material !== false) ids.push("material");
  return ids.slice(0, max);
}

// When a clip fails the check, the same words would fail again, and pasting the failure into the prompt ("the ball
// turned yellow-black") plants the very thing we do not want. The new prompt changes the shot where it can and adds
// the positive version of each failed check.
const FIX_TEXT = {
  face: "The face stays exactly the same person as in the reference images for the whole clip, natural and steady, with a calm, small expression",
  body: "Arms, legs and body stay whole and in proportion, moving slowly with real weight, the feet planted on the floor",
  cut: "The camera keeps rolling in one single unbroken shot from start to end, and every object keeps its exact shape and size",
  props: "Every object keeps exactly the look described above in every frame",
  cast: "The people keep exactly the face, clothes and build described above in every frame",
  physics: "Everything stays still in front of the cables; the cables stay perfectly straight and never bend or open",
  grill: `In the balcony opening the grill is exactly the real one: ${MATERIAL}`,
  hands: "The hands move slowly in a simple relaxed grip, fully in the frame",
  text: "A clean picture without any writing, signs or logos",
};
// one step wider when a face or a body broke: the model draws a smaller face with less to get wrong, and a slower move
const WIDER = { close: "medium", medium: "full", full: "wide" };
/** A shot's prompt for another try, after the clip check failed `failed` (QC check keys). */
export function regenPrompt(shot, plan, failed = []) {
  const s = { ...shot };
  if ((failed.includes("face") || failed.includes("body")) && WIDER[s.framing]) {
    s.framing = WIDER[s.framing];
    s.camera = String(s.camera ?? "").replace(/\b(close[- ]?up|close shot|medium shot|full shot)\b/i, `${s.framing} shot`);
  }
  if (["cut", "hands", "face", "body"].some((k) => failed.includes(k))) {
    // every camera move and the handheld sway go: a still camera gives the model the least to get wrong
    s.camera = String(s.camera ?? "").replace(/,?\s*(slow(ly)? )?(push[- ]?in|pull[- ]?out|pan|tilt|dolly( \w+)?|orbit|zoom|follows?)\b.*$/i, "")
      .replace(/\b(hand-?held|slight (natural )?sway)\b,?\s*/gi, "").replace(/^[\s,]+|[\s,]+$/g, "");
    if (!/\bstatic\b/i.test(s.camera)) s.camera = `${s.camera ? `${s.camera}, ` : ""}static on a tripod`;
  }
  // the fix goes into the shot ("Important: …" before the camera, where the model still reads closely), not at the end;
  // a fix the static camera already makes is left out, so the prompt stays under 2,000 characters
  const skip = new Set([
    ...(s.camera !== shot.camera || /\bstatic\b/i.test(s.camera ?? "") ? ["cut"] : []), // a static camera + the one-take rule
    ...(s.grill === "invisible" ? ["physics"] : []), // the cable sentence is in every invisible-grill prompt
  ]);
  const extra = [...new Set(failed)].filter((k) => !skip.has(k) && FIX_TEXT[k]).map((k) => FIX_TEXT[k].replace(/^./, (c) => c.toLowerCase()));
  if (extra.length) s.avoid = [...[].concat(shot.avoid ?? []), ...extra];
  let prompt = buildPrompt(s, plan);
  // still too long: the optional details go first
  if (prompt.length > 2000 && s.details) { s.details = ""; prompt = buildPrompt(s, plan); }
  return { shot: s, prompt, rewrite: failed.some((k) => ["must", "topic", "child"].includes(k)) };
}

/** The owner's page for concept shots. */
export function conceptMarkdown({ id, title, plan, recording }) {
  const shots = plan.shots ?? [];
  const lineOf = (n) => (plan.lines ?? []).find((l) => l.n === n);
  const fence = "```";
  return `# Google Flow shots: ${title}

Reel: \`${id}\` · ${shots.length} clips · ${recording ? "voice: your own recording (no ElevenLabs voice)" : "music-led edit"}

**The idea:** ${plan.concept}

**Cast (the same in every clip):** ${(plan.cast ?? []).map((c) => `${c.id}: ${c.look}`).join(" · ") || "none"}

## How
1. Open https://labs.google/flow, new project. Frame **9:16 (portrait)**, quality **1080p** (or 720p).
2. **Make the ingredient images first** (below: Flow → create image, one prompt each) and keep the best one of each.
   Each person has a face picture and a full-body picture from the front, in the same clothes: with them, the same
   person appears in every clip. Save them in the reel's \`ingredients/\` folder with the names below (e.g.
   \`mother-face.png\`, \`mother.png\`); the Flow robot attaches them by itself.
3. For each shot choose **Ingredients to Video**, attach the images listed under the shot (at most 3), paste the prompt.
   If your Flow has no Ingredients for that model, use **Text to Video** with the same prompt.
4. Set **outputs per prompt to 4** (at least 2). Download EVERY take that looks right as \`01a.mp4\`, \`01b.mp4\`, \`02a.mp4\` …
   Each take has its own chance of a warped face, a broken hand or a jump; with 4 takes the factory's check almost
   always finds a clean one.
5. Dashboard → Reels → this reel → **Upload Flow clips**, then **Done**. The factory scans every take for hidden cuts
   and jumps, Claude checks each one frame by frame (faces, bodies, hands, motion), and only the clean seconds go in.

## Ingredient images
**material** (ready, nothing to make): \`factory/house/material/material.jpg\`, a real Top Grills installation photo. The
robot attaches it to every grill shot that has room, so Flow draws our real cables and track. When you make the
\`place\` picture below, add this photo as a reference too, so its cables match the real grill.

${ingredients(plan).map((g) => `### ${g.id} (${g.kind})
${fence}
${g.prompt}
${fence}`).join("\n\n")}

## Shots
${shots.map((s) => `### ${String(s.n).padStart(2, "0")} · ${s.beat}
Voice: ${(s.lines ?? []).map((n) => lineOf(n)?.line).filter(Boolean).join(" ")}
Ingredients: ${shotIngredients(s, plan).join(", ") || "none (Text to Video)"}

${fence}
${s.prompt ?? buildPrompt(s, plan)}
${fence}
`).join("\n")}`;
}
