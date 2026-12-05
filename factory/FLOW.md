# Google Flow reels: writing the shots (Claude)

Owner, 5 Dec 2026: "the clips are not complete because the scripts are not complete … there is no child with a balloon
… make a conceptual and realistic script so Google Flow can understand it". So a Flow reel's prompts are WRITTEN by
Claude as a film: one concept, one cast, one place, one shot per story beat. Never word-matched templates.

`node factory/run.mjs flow-plan` makes the reel (status **needs-flow-prompts**) with the voice lines and their timing
in `flow.json` (`lines`). Claude then writes `flow.json` → `concept`, `cast`, `place`, `shots` (below) and runs
`node factory/run.mjs flow-check <reel>` until it has no errors. flow-check builds every prompt from the fields,
writes `flow-prompts.md` and moves the reel to **uploading** (the owner makes the clips in Flow, or presses Generate).

## 1. The concept first
Read the voice (script.md `## Voice`, the owner's recording: its words never change) and answer in `concept`, one or
two sentences: who, where, what goes wrong, what changes after the invisible grill. Example (Holi): "A Gujarati family
on their 9th-floor balcony on Holi. The 8-year-old son throws water balloons down at friends and leans far over the
low railing; after the invisible grill he plays the same game safely behind thin steel cables."

## 2. One cast, one place (continuity)
- `cast`: 1–3 people, each `{ "id": "boy", "look": "..." }`. The look is concrete and never changes: age, build, hair,
  clothes and their colours, what changes during the story (e.g. Holi colour on the clothes). flow-check copies the
  look word for word into every prompt the person appears in, so Flow draws the same person each time.
- `place`: the one setting, concrete: floor, balcony size, railing type and height, floor tiles, plants, what is below
  (society courtyard, street), city view, time of day.
- People are always seen from behind, from the side at a distance, or as hands / feet. **No close-up faces** (AI
  faces look fake and change between clips). Never the red-kurta presenter.

## 3. One shot per beat (4–10 shots, each an 8 s Flow clip; the editor uses its best 2–5 s)
Every voice line gets at least one shot that shows **exactly what the words say**. Every concrete thing in the line
appears in the shot: ફુગ્ગા → water balloons, પિચકારી → a pichkari water gun, રેલિંગ પર ઝૂકે → the child leaning over the
railing, ઊંચાઈ → the long drop to the courtyard, કાટ-પ્રૂફ → coloured water running off shiny steel. If a line holds two
pictures, write two shots.

Each shot in `flow.json`:
```json
{ "n": 3, "lines": [2], "beat": "worry",
  "cast": ["boy", "mother"],
  "subject": "the boy, standing on tiptoe on a small plastic stool",
  "action": "he leans his chest far over the waist-high railing and swings his arm to throw a red water balloon down; at the end the mother's hand grabs the back of his kurta",
  "camera": "medium side shot from inside the balcony, waist height, slow push-in",
  "light": "bright late-morning sun, hard shadows",
  "grill": "none",
  "details": "a bucket of water balloons by his feet, pink colour splashes on the floor tiles" }
```
- `lines`: which voice lines (1-based, from `lines` in flow.json) this shot plays under.
- `beat`: hook · worry · turn · fix · proof · cta. Story order: hook (the fun) → worry (the danger, in the words' own
  picture) → turn (Top Grills named) → fix (the same moment, now safe) → proof (product detail) → cta.
- `action`: what HAPPENS during 8 s, start → end, with real verbs. One action per shot. No "showing", "depicting".
- `camera`: shot size (wide / medium / close / macro / POV / top-down), angle, ONE movement (static, slow push-in,
  pull-out, pan, tilt, dolly, handheld). Vary them through the reel.
- `light`: time of day and quality; keep the day consistent (morning → noon is fine, not night → noon).
- `grill`: `none` (open railing) on worry shots before the line that names Top Grills; `invisible` from then on (a
  process reel, e.g. installation, may show the grill earlier); `iron` only for an
  old-cage comparison. flow-check adds the exact product description for `invisible`.
- **Never a child in danger.** Flow refuses it ("harmful content related to minors", owner's Holi shot, 5 Dec 2026):
  no child leaning over, climbing, standing on a stool, slipping, falling or at the edge. Show the risk WITHOUT the
  child: the empty stool pushed against the open railing, balloons or toys rolling to the edge, small footprints leading
  to the railing, a parent rushing towards the balcony (from behind), the long drop seen from the railing. Children
  appear only in the fun and the safe shots (playing, behind the cables). flow-check stops a child + danger shot.

## 4. Product truth (flow-check adds this; never contradict it)
The invisible grill = thin (2.5 mm) vertical stainless-steel (SS 316) cables about 2 inches apart, floor to ceiling
(or rail to ceiling), held in slim silver aluminium tracks, almost invisible against the sky. Never a net, mesh, cage,
thick rope, horizontal wires or glass. Facts on screen only from factory/brand/facts.json.

## 5. What flow-check adds to every prompt
"Vertical 9:16 video, 8 seconds, photorealistic, shot on a phone-like cinema camera …", the cast looks, the place, the
grill text, and the rules: no text, captions, logos or watermarks; no close-up faces; no dialogue and no music
(ambient sound only, the reel has its own voice). Keep each field short and concrete; the whole prompt stays under
~1,600 characters.
