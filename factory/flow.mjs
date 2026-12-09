// Google Flow shot lists (owner, 5 Dec 2026: "I have Flow credit in my Gmail account").
// Flow (labs.google/flow, Veo) has no API, and its credits only work on the Flow website. So the factory writes the
// prompts, the owner pastes them into Flow and downloads the clips, and the clip-edit pipeline cuts the reel
// (with the owner's own recorded voice when the topic has one, so ElevenLabs makes no voice).
// Pure functions: run.mjs (`flow-plan`) and the dashboard use them.

/** What the product looks like, so Veo draws an invisible grill and not a cage or a net. */
export const GRILL = "an invisible grill: thin vertical stainless-steel cables about 2 inches apart across the balcony opening, almost invisible against the sky, held by slim silver aluminium tracks at the top and bottom";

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
  ["cable", /કેબલ|સ્ટીલ|મજબૂત|વજન|cable|steel|strong|kgf|વોરંટી|warranty/i, "extreme macro close-up of a stainless-steel wire rope cable, the twisted strands catching a sharp glint of sunlight", "slow macro slide along the cable"],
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

Tips: if a take shows a face close up, text or a cage instead of thin cables, generate again. Each clip is 8 s; the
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

// Owner + team, 9 Dec 2026: Flow clips came back with a football that changed design between clips, a hidden cut inside
// a clip, a side close-up of the father's face, an arm reaching THROUGH the cables (the opposite of the reel's claim)
// and cable spacing that changed from clip to clip. Each of those now has its own sentence in every prompt.
const RULES = "One continuous take: no cuts, no scene changes, no jump in time, the same people and objects from the first to the last frame. No text, captions, subtitles, logos or watermarks anywhere. No close-up faces: people only from behind, from the side at a distance with the face turned away, or as hands and feet; a face never fills the frame. Hands have five normal fingers. No dialogue and no music: natural ambient sound only.";
const PHYSICS = "The steel cables are fixed and stay perfectly straight and evenly spaced; hands, arms and objects stay on the room side of the cables and never pass between them";
const INVISIBLE = "Invisible grill on the balcony: thin vertical stainless-steel cables exactly 2 inches apart (the same spacing everywhere, about 20 cables across a 1-metre width) from railing to ceiling in slim silver tracks, almost invisible against the sky (no net, no mesh, no cage, no horizontal wires, no glass)";
const GRILL_TEXT = {
  none: "The balcony has only its low open railing and no grill above it",
  invisible: INVISIBLE,
  iron: "The balcony is covered by an old heavy rusty iron grill like a cage, flaking dark paint, the view chopped into small boxes",
};
const cap = (s) => String(s ?? "").trim().replace(/^./, (c) => c.toUpperCase()).replace(/[.;,\s]+$/, "");

/** One shot's Flow prompt: fixed opening, the shot's own fields, the cast looks word for word, place, grill, rules. */
export function buildPrompt(shot, plan) {
  const who = (shot.cast ?? []).map((id) => plan.cast?.find((c) => c.id === id)).filter(Boolean);
  const things = (shot.props ?? []).map((id) => plan.props?.find((c) => c.id === id)).filter(Boolean);
  const parts = [
    "Vertical 9:16 video, 8 seconds, photorealistic, natural colours, real-life documentary feel.",
    `${cap(shot.subject)}. ${cap(shot.action)}.`,
    who.length ? `${who.map((c) => `The ${c.id} is ${String(c.look ?? "").replace(/[.\s]+$/, "")}`).join(". ")}.` : "",
    things.length ? `${things.map((c) => `The ${c.id} is ${String(c.look ?? "").replace(/[.\s]+$/, "")}, exactly the same in every frame`).join(". ")}.` : "",
    shot.details ? `${cap(shot.details)}.` : "",
    plan.place ? `Setting: ${cap(plan.place)}.` : "",
    shot.grill && GRILL_TEXT[shot.grill] ? `${GRILL_TEXT[shot.grill]}.` : "",
    shot.grill === "invisible" ? `${PHYSICS}.` : "",
    (shot.avoid ?? []).length ? `Avoid: ${[].concat(shot.avoid).join("; ")}.` : "",
    `Camera: ${cap(shot.camera)}.`,
    shot.light ? `Light: ${cap(shot.light)}.` : "",
    RULES,
  ];
  return parts.filter(Boolean).join(" ");
}

const BEATS = ["hook", "worry", "turn", "fix", "proof", "cta"];
const FACE = /close[- ]?up (of|on) (the |his |her |a )?(face|eyes)|portrait|looks? (in)?to (the )?camera|smil(es|ing) at (the )?camera/i;
const TEXTY = /\b(text|caption|logo|sign(board)?|banner|subtitle|watermark|written)\b/i;
const WRONG_GRILL = /\b(net|mesh|cage|glass|horizontal wires?)\b/i;
// Flow refuses "harmful content related to minors" (owner's Holi shot, 5 Dec 2026): a child may never be shown in
// danger (leaning over, climbing, on a stool at the railing, slipping, falling, at the edge)
const CHILDISH = /\b(child|kid|boy|girl|baby|toddler|son|daughter|infant)\b|\b\d{1,2}-year-old\b/i;
const DANGER = /\blean(s|ing)? (his |her |their )?(chest |body )?(far )?(over|out)|\bclimb|tiptoe|\b(stands?|standing) on (a|the) .{0,20}stool|slip(s|ping)?\b|\bfall(s|ing)? (off|over|down)|over the railing|\bsteps? (up )?onto (the )?(lowest |bottom )?(bar|rail)|chest (forward |out )?over|onto (his|her|their) toes|dangl|hang(s|ing)? (over|from)/i;

/** flow.json written by Claude → { errors, warnings } (FLOW.md rules). `banned` = words from facts.json. */
export function checkPlan(plan, banned = []) {
  const errors = [], warnings = [];
  const lines = plan.lines ?? [], shots = plan.shots ?? [], cast = plan.cast ?? [];
  if (!plan.concept || String(plan.concept).split(/\s+/).length < 12) errors.push("concept: write the story in 1–2 full sentences (who, where, what goes wrong, what changes)");
  if (!plan.place || String(plan.place).length < 40) errors.push("place: describe the one setting concretely (floor, balcony, railing, what is below, view, time of day)");
  if (!cast.length) warnings.push("cast: no people (fine for product-only reels, but a story needs its family)");
  for (const c of cast) if (!c.id || !c.look || c.look.split(/\s+/).length < 8) errors.push(`cast ${c.id ?? "?"}: the look needs age, hair, clothes and colours (8+ words)`);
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
    if (/\b(close|macro|extreme)\b/.test(cam) && (s.cast ?? []).length && !/\b(hand|hands|finger|feet|foot|cable|ball|tape)\b/.test(String(s.subject).toLowerCase())) warnings.push(`${tag}: a close shot of a person shows the face: frame hands / feet / the product instead, or go medium from behind`);
    // a hand or object "through / between" the cables shows the grill failing
    if (s.grill === "invisible" && /\b(through|between|into)\b[^.;]{0,30}\b(cables?|wires?|gap)\b/i.test(s.action ?? "") && !/\b(cannot|can't|never|does not|doesn't|fails? to|stops?|blocked|bounces?)\b/i.test(s.action ?? "")) errors.push(`${tag}: the action puts something through/between the cables without saying it is stopped; Flow will draw it passing. Write that it is pushed AGAINST the cables and stays on the room side`);
    if (/\b(then|after that|cut to|next scene|later|meanwhile)\b/i.test(s.action ?? "")) warnings.push(`${tag}: the action reads like two scenes ("then / later"): Flow makes a hidden cut. One continuous action per shot`);
    if (!Array.isArray(s.lines) || !s.lines.length) errors.push(`${tag}: "lines" (which voice lines it plays under) is missing`);
    for (const id of s.cast ?? []) if (!cast.some((c) => c.id === id)) errors.push(`${tag}: cast "${id}" is not in the cast list`);
    if (!["none", "invisible", "iron"].includes(s.grill)) errors.push(`${tag}: grill must be none, invisible or iron`);
    // the worry shows the open balcony; a process reel (installation) may show the grill before the brand is named
    if (turn >= 0 && i < turn && s.grill === "invisible" && s.beat === "worry") errors.push(`${tag}: a worry shot before Top Grills is named shows the open balcony (grill "none")`);
    if (turn >= 0 && i >= turn && s.grill === "none" && s.beat !== "cta") warnings.push(`${tag}: after the turn the balcony should show the invisible grill`);
    const txt = [s.subject, s.action, s.camera, s.light, s.details].join(" ");
    const kids = (s.cast ?? []).some((id) => CHILDISH.test(`${id} ${cast.find((c) => c.id === id)?.look ?? ""}`)) || CHILDISH.test(`${s.subject} ${s.action}`);
    if (kids && DANGER.test(`${s.subject} ${s.action} ${s.details ?? ""}`)) errors.push(`${tag}: Flow refuses a child in danger (leaning over, climbing, standing on a stool, slipping, falling). Show the risk without the child: the empty stool at the railing, toys rolling to the edge, a parent rushing in, the long drop (FLOW.md)`);
    if (FACE.test(txt)) errors.push(`${tag}: no close-up faces or looking into the camera (FLOW.md)`);
    if (TEXTY.test(txt)) errors.push(`${tag}: no text, signs or logos in the picture (the reel adds its own text)`);
    if (s.grill === "invisible" && WRONG_GRILL.test(txt)) errors.push(`${tag}: the invisible grill is thin vertical steel cables: never a net, mesh, cage, glass or horizontal wires`);
    for (const b of banned) if (b && txt.toLowerCase().includes(String(b).toLowerCase())) errors.push(`${tag}: banned claim "${b}"`);
    const p = buildPrompt(s, plan);
    if (p.length > 2400) warnings.push(`${tag}: the prompt is ${p.length} characters; keep fields shorter (under ~2,200)`);
  });
  if (turn < 0) errors.push('no shot has beat "turn" (the moment Top Grills is named)');
  const cams = new Set(shots.map((s) => String(s.camera ?? "").split(/[ ,]/)[0].toLowerCase()));
  if (shots.length >= 5 && cams.size < 3) warnings.push("the camera hardly changes: mix wide, medium, close, macro, POV, top-down");
  return { errors, warnings };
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
1. Open https://labs.google/flow, new project, **Text to Video**, frame **9:16 (portrait)**, quality **1080p** (or 720p).
2. Make shot 01 first. When you like the people in it, use that clip as the start frame / ingredient for the next
   shots (Flow: *Frames to Video* or *Ingredients*), so the family looks the same in every clip.
3. Download the best take of each shot as \`01.mp4\`, \`02.mp4\` … (each file once).
4. Dashboard → Reels → this reel → **Upload Flow clips**, then **Done**. Claude checks every clip and edits them to the voice.

Retake a shot if it shows a face close up, text, a net / cage instead of thin vertical cables, or the wrong action.

## Shots
${shots.map((s) => `### ${String(s.n).padStart(2, "0")} · ${s.beat}
Voice: ${(s.lines ?? []).map((n) => lineOf(n)?.line).filter(Boolean).join(" ")}

${fence}
${s.prompt ?? buildPrompt(s, plan)}
${fence}
`).join("\n")}`;
}
