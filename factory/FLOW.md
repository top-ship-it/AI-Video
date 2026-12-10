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
- `cast`: 1–3 people, each `{ "id": "boy", "look": "...", "hands": "...", "feet": "..." }` (hands / feet: only what a
  hands-only or feet-only shot shows). The look is concrete and never changes: age, build, hair,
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
  "covers": ["ફુગ્ગા", "રેલિંગ"], "must": ["red water balloons rolling to the open railing"],
  "cast": ["mother"], "framing": "feet", "props": ["balloon"],
  "subject": "a red water balloon on the balcony tiles near the open railing",
  "action": "the balloon slowly rolls across the wet tiles to the gap under the low railing while the mother's bare feet step in from the room side",
  "camera": "low shot at floor level from inside the balcony, static",
  "light": "bright late-morning sun, hard shadows",
  "grill": "none",
  "details": "pink Holi colour splashes on the floor tiles" }
```
- `lines`: which voice lines (1-based, from `lines` in flow.json) this shot plays under.
- `covers`: the words of its own voice line this shot pictures, copied exactly (e.g. `["ફૂટબોલની", "માથા"]`). Every
  *starred* key word of the voice must be covered by some shot: flow-check stops a plan that leaves one out, so no
  beat drifts off topic.
- `must`: 1–3 things that have to be visible ("the white-and-black football pressed against two cables", "the ball
  stays on the room side"). The clip check after Flow (§6) tests every clip against them.
- `props`: ids from the plan's `props` list (below) that appear in the shot. Their exact look is copied into the
  prompt with "exactly the same in every frame".
- `avoid` (optional): what went wrong last time for this shot ("the arm reaching through the cables").
- `beat`: hook · worry · turn · fix · proof · cta. Story order: hook (the fun) → worry (the danger, in the words' own
  picture) → turn (Top Grills named) → fix (the same moment, now safe) → proof (product detail) → cta.
- `action`: what HAPPENS during 8 s, start → end, with real verbs. One action per shot. No "showing", "depicting".
- `camera`: shot size (wide / medium / close / macro / POV / top-down), angle, ONE movement (static, slow push-in,
  pull-out, pan, tilt, dolly, handheld). Vary them through the reel.
- `light`: time of day and quality; keep the day consistent (morning → noon is fine, not night → noon).
- `grill`: `none` (open railing) on worry shots before the line that names Top Grills; `invisible` from then on (a
  process reel, e.g. installation, may show the grill earlier); `iron` only for an
  old-cage comparison; `glass` only for a glass-closed-balcony comparison (sliding glass panels, shut). flow-check
  adds the exact product description for `invisible`.
- **Never a child in danger.** Flow refuses it ("harmful content related to minors", owner's Holi shot, 5 Dec 2026):
  no child leaning over, climbing, standing on a stool, slipping, falling or at the edge. Show the risk WITHOUT the
  child: the empty stool pushed against the open railing, balloons or toys rolling to the edge, small footprints leading
  to the railing, a parent rushing towards the balcony (from behind), the long drop seen from the railing. Children
  appear only in the fun and the safe shots (playing, behind the cables). flow-check stops a child + danger shot.

- `props` (plan level, like `cast`): every object that appears in 2+ shots, `{ "id": "ball", "look": "a small
  size-2 football, white with black pentagons, slightly worn" }`. Without it Flow draws a new ball every clip
  (owner's team, 9 Dec 2026: the ball turned yellow-black in one clip).
- One continuous action per shot: no "then / later / again / suddenly", no ";", ONE sentence of at most 35 words
  (flow-check refuses them: Flow turns two actions into a hidden cut inside the clip).
- Never write that something goes "through / between / into" the cables unless the same sentence says it is stopped:
  Flow draws it passing (9 Dec 2026: the cables bent apart and the ball dropped out).
- Close shots frame hands, feet or the product, never a person's head.

### 3b. The 1 % rules (10 Dec 2026, flow-check refuses each of these)
Owner: "mistake chances should be only 1% in clips". On 9 Dec, 5 of 9 clips showed a face, 1 had a hidden cut, 1 a
hand jump, 1 a ball that changed colour and 1 cables that bent apart. Every one of those came from the shot design,
so these designs are now refused before a credit is spent:
- `framing` (every shot with people): `hands` (cropped below the shoulders), `feet` (cropped at the waist), `back`
  (camera directly behind, they look straight ahead) or `far` (small, under a quarter of the frame). A shot without
  people is `product`. The prompt opens with the framing, so a face cannot be in the picture at all.
- Back / far shots: no head turns, looking at someone, talking, nodding, smiling, comparing (the face turns to the
  camera). A back shot's camera is behind, never "side" or "front".
- Two people in one shot only as `hands` or `far` (together they turn to each other); never 3+.
- A `hands` shot needs the cast's `hands` look ("light-brown skin, navy-blue sleeves, a steel watch"), a `feet` shot
  its `feet` look: the prompt then never mentions hair, which invites a head.
- No force on the cables at all: no push, press, pull, kick, throw, bounce, lean on. The object RESTS still against
  them ("the hands hold the ball firmly against two straight cables; it stays still on the room side"). Strength is
  for the voice and the product shots, not for Flow physics.
- Slow and steady: no quick / fast / sudden / rush / jump / throw / spin; the camera has ONE movement, never shaky or
  whip. A `light` for every shot (the same time of day).
- At most 1 prop per shot; props and clothes name their colours. Nothing with writing (screens, newspapers, labels).
- The prompt stays under 2,000 characters (under 1,700 is followed best).
- `avoid` is written as what must happen instead ("the ball stays on the room side"), never the mistake itself:
  naming a mistake puts it into the video.

### 3c. Ingredients and takes (the owner's page explains both)
- flow-check lists **ingredient images**: each cast member from BEHIND on a plain background, each prop on white, and
  the empty place. The owner makes them first and attaches them to every shot (Flow *Ingredients to Video*, at most 3
  per shot, listed under each prompt), so people and props look the same in every clip.
- **4 takes per shot** (outputs per prompt), every good-looking take uploaded as `03a.mp4`, `03b.mp4` …: if one take in
  three has a mistake, four takes leave about a 1 % chance that none is clean, and the clip check keeps only clean
  seconds.

### 3d. How the clips are made: automatically and free (10 Dec 2026)
- **Flow robot** (`factory/flow-robot.mjs`, settings `flowRobot`): Google has no Flow API, so the factory drives the
  Flow website in its OWN Chrome (profile `factory/.flow-chrome`, signed in once: dashboard → API keys → Google Flow →
  **Sign in**, or `node factory/flow-robot.mjs
  login`). For each Flow reel in "uploading" the dashboard runs `flow-robot make <reel>`: one Flow project per reel,
  video defaults Veo 3.1 Lite · 9:16 · x4, prompt pasted word for word, the agent's "costing N credits?" approved only
  inside the reel's cap (`maxCreditsPerReel`, 400 ≈ 10 shots × 4 takes × 10), takes downloaded at 720p original as
  `clips/NN<a-d>-<Flow title>.mp4`. Then clips-uploaded → Claude runs the clip check, edit, render, self-check.
  It never types a password or solves a captcha: it stops (`flow.json` robot.needsOwner) and the dashboard shows
  "Try again". A shot already sent is collected, never paid twice (`robot.pending`). No third-party service.
  **Failures retry by themselves:** a take that shows "Failed" gets Flow's Retry button (up to `takeRetries` 3 per shot,
  10 credits each, inside the cap; failed takes are refunded); a shot with no usable take is sent again (up to
  `shotAttempts` 3); a stopped robot is restarted by the dashboard after `restartAfterMinutes` 3, up to `autoRestarts` 3
  times (a crashed one at once). Sign-in, captcha and the credit cap never auto-restart: they wait for the owner.
  **Works in the background:** the robot's Chrome sits off-screen (settings `flowRobot.background`, default true) with
  Chrome's background slow-down switched off, so the PC stays free. It comes on screen by itself only when Google
  wants the owner; to watch it, `node factory/flow-robot.mjs show` (the next run hides it again).
- **Downloads pickup** (`node factory/run.mjs flow-inbox`, every 15 s from the dashboard): clips made by hand and
  downloaded from Flow go into the waiting reel by themselves; a file named "03.mp4" keeps its number, else Flow's file
  name (a short title of the prompt) is matched to the shot's words, else the "making now" shot (`--shot N`). Downloads
  are copied, never moved. All shots in + 90 s quiet → clips-uploaded.
- If Flow changes its page, the robot fails with a clear step name; remap with `node factory/flow-robot.mjs inspect`.

## 4. Product truth (flow-check adds this; never contradict it)
The invisible grill = thin (2.5 mm) vertical stainless-steel (SS 316) cables about 2 inches apart, floor to ceiling
(or rail to ceiling), held in slim silver aluminium tracks, almost invisible against the sky. Never a net, mesh, cage,
thick rope, horizontal wires or glass. Facts on screen only from factory/brand/facts.json.

## 5. What flow-check adds to every prompt
"Vertical 9:16 video, 8 seconds, photorealistic, shot on a phone-like cinema camera …", the cast looks, the place, the
grill text, and the rules: no text, captions, logos or watermarks; no close-up faces; no dialogue and no music
(ambient sound only, the reel has its own voice). Keep each field short and concrete; the whole prompt stays under
~1,600 characters.

## 6. The clip check (after Flow, before the edit)
When the clips are in, `continue` stops at **needs-qc**. First a **machine scan** (scripts/flow_clip_scan.py →
clip-scan.json) marks every moment with a face (MediaPipe, also turned profiles), a hidden cut (PySceneDetect) or a
sudden jump; on the 9 Dec clips it found all 5 clips with a face, the hidden cut, and one face the eye-check had
missed. Then it writes `qc-request.md` with those flags. A `use` window never crosses a cut flag, and overlaps a face
or jump flag only with a `machine` note saying why it is a false alarm (the back of a head). Claude looks at every sheet
(`sheets/clip_NN.jpg`, a frame every 0.5 s) and writes `qc.json`: per clip the shot it belongs to (go by what it
shows, not the file number), a verdict (`ok` · `partial` · `reject`), the clean seconds in `use`, every check
(must, topic, face, cut, props, cast, physics, grill, hands, text, child) as true/false, and the `problems`. Then
`node factory/run.mjs flow-qc <reel>`:
- a shot with no clean clip → `regenerate.md`: the prompt is CHANGED where the takes failed (a face → hands-only
  framing, a cut or a jump → a static camera) plus the positive version of each failed check, never the mistake in
  words; when must / topic / child failed, Claude rewrites the shot in flow.json first. The reel goes back to
  **uploading** for a new clip; `--accept` edits with what is there instead.
- validate then refuses any edit shot from a rejected clip or outside its `use` windows.
Be strict: the team rejects a reel for one wrong frame (a face, a different ball, an arm through the cables).
