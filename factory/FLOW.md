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
- **Real shoot, real people (owner, 10 Dec 2026):** "i want it like real shooting videos not AI generated so human
  body and structure should be in there like face, body, hands, legs, fingers, walking, running, playing, enjoying,
  laughing, worrying". People are shown like a phone camera filmed a real family: faces, bodies, hands and feet, at
  every shot size. The old "no faces" rule is gone; §3b is what keeps them looking real. Never the red-kurta presenter.
- **Modern premium customers (owner, 14 Dec 2026):** "all created characters look very desi village people; we have
  to make them modern and premium as our customers are". Top Grills' buyers live in new high-rise flats, so every
  person looks like an affluent, stylish city family:
  - men: a neat modern haircut, clean-shaven or a short trimmed beard / moustache, a crisp linen or cotton shirt or a
    fitted polo, tailored chinos or dark jeans, a smart watch or a slim steel watch, clean loafers or sneakers;
  - women: styled open hair or a sleek ponytail / bun, minimal makeup, small studs, a solid-colour knit top, a
    tailored shirt, a chic co-ord set or a simple modern dress in refined colours (white, beige, sage, navy, blush);
  - children: neat branded casual wear (a polo or graphic t-shirt, shorts or joggers, a simple modern dress), clean
    sneakers or soft home slippers;
  - the Top Grills installer: a clean branded navy polo or work shirt, tidy trousers, safety gloves: professional.
  flow-check refuses village cues in a look: printed cotton kurtis / dupattas / saris (allowed only in a festival
  concept, and then as designer festive wear), bindi, sindoor, bangles, anklets, frocks, barefoot, chappals, faded or
  worn clothes, a thick moustache, a gold chain. Every prompt with people also says they look modern, well-groomed and
  confident, and the home is "a stylish family's premium high-rise apartment".
- **The place is premium too:** large-format marble or porcelain tiles or a wooden-deck balcony, designer planters,
  lounge chairs or a swing chair, glass sliding doors, warm cove lights, a skyline of modern glass towers. flow-check
  refuses terracotta / kota / mosaic floors, plastic chairs, clotheslines, charpai, tube lights, coolers, "cream
  towers", peeling or damp walls, old societies.
- Each human's `look` is at least 16 words and names the skin tone and one face feature (flow-check refuses it
  otherwise): "a Gujarati man about 38, wheatish-brown skin, a neat short modern haircut, a short trimmed beard, slim
  athletic build, a crisp white linen shirt with the sleeves rolled, navy tailored chinos, a slim steel watch". It is copied word for word into every
  prompt, the same way every time; Flow keeps a person only as well as the words and the reference images agree.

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
- `emotion` (shots with a visible face): the feeling as a small physical action, "her brows draw together and she
  presses her lips"; see §3b.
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
- Close shots of a face are fine for one person (`close`); two people share a shot only from `medium` outward.

### 3b. Real-shoot rules (10 Dec 2026, flow-check refuses or warns each of these)
Owner: "mistake chances should be only 1% in clips", and now: people must look filmed, not generated. Most bad takes
come from the shot design, so these are checked before a credit is spent. Sources: Google's Veo prompt guide (shot
size, camera, light and a fixed character description in every prompt; ingredients for identity), and the clip checks
of the 8–10 Dec reels.

**Framing** (every shot with people; the prompt opens with it): `close` (face and shoulders, one person only),
`medium` (waist up), `full` (head to feet), `wide` (people in their place), `hands`, `feet`, `back`, `far`,
`silhouette`; `product` for no people. Pick the size the line needs: an emotion → `close` / `medium`; walking,
running, playing → `full` / `wide`; holding or fitting something → `hands`.

**Faces** - the face is where viewers spot AI first:
- Nobody looks into the lens, takes a selfie or vlogs (refused): eyes stay on what they are doing or on each other.
- No talking (refused): moving lips without the voice look dubbed. The reel's voice tells the story.
- Emotion as a small physical action, never a label (a bare "happy" / "worried" is refused): "her brows draw together
  and she presses her lips", "a wide-eyed smile with his lips closed", "he lets out a slow breath and his shoulders
  drop". A `close` / `medium` shot without an `emotion` is warned.
- Small expressions only: no yelling, sobbing, wailing (refused); a laugh is warned unless soft ("a quiet laugh, lips
  parted"): open-mouth laughs give AI teeth.
- The prompt adds: faces natural and steady, blinking and breathing normally, eyes on the task.

**Bodies and motion**:
- One person per shot is best; at most 2 (refused above that); 2 people never `close`.
- Walking, stepping, dancing: the prompt adds that each step lands flat and firm with the weight moving foot to foot
  (no sliding feet).
- Running only as a gentle jog / small running steps (refused otherwise), filmed `full` / `wide` from the side or
  behind, never toward the camera and never `close` / `medium` (refused): fast limbs break first.
- Hugs, holding hands, a child in arms (touching bodies merge) and eating / drinking are warned: if the line needs
  them, keep them still and brief. No mirrors (refused: the reflection never matches).
- No detailed finger work (counting, pointing, thumbs up, typing, knots): refused. Hands keep a simple relaxed grip;
  the prompt adds five fingers and real weight in arms and legs.
- A child close-up is warned: Google's filter may refuse it (no credits lost, but the shot must be written again).
  A child is never in danger on screen (leaning out, climbing, at the edge): refused.

**Camera and light** - a real phone shoot:
- The camera says how it moves (refused otherwise): `static`, `handheld` (a slight natural sway), `slowly follows`,
  `slow push-in`: ONE move, never shaky or whip. Handheld at eye level reads most like a real phone.
- A `light` for every shot from a real source (window daylight, late-afternoon sun, a warm ceiling bulb), the same
  time of day in every shot.
- The prompt opens with "Real phone-camera footage in a stylish family's premium high-rise apartment … true skin tones with visible skin texture",
  which keeps Veo away from the glossy "AI" look.

**Still true from before:**
- One continuous action per shot, ONE sentence of at most 35 words, no "then / later / again / suddenly" (hidden cuts).
- No force on the cables: objects REST still against them. Nothing goes "through / between" unless stopped.
- At most 1 prop per shot with its colours; nothing with writing. A big object moving (a door, a panel) is warned.
- The prompt adds by itself: objects, walls and buildings keep their shape; every cable equally hair-thin; a curtain
  only sways gently on the room side; a pet stays whole with the same markings.
- `avoid` is written as what must happen instead, never the mistake itself: naming a mistake puts it into the video.
- The prompt stays under 2,000 characters.

### 3c. Ingredients and takes (the owner's page explains both)
- flow-check lists **ingredient images** in `ingredients/`: per person a front **face** reference (`mother-face.png`:
  head and shoulders, facing the camera, neutral, mouth closed) and a **full-body** reference (`mother.png`: head to
  feet, front, the story's clothes), both on a plain light-grey background in soft daylight; each prop on white; the
  empty place when the grill is invisible (made with `factory/house/material/material.jpg` as a reference, so its
  cables are the real ones), plus the ready **material** photo itself on every grill shot with room. The robot attaches them (Flow *Ingredients to Video*, at most 3 per shot):
  a `close` / `medium` / `full` shot of one person gets the face and the body reference, so the same face comes back
  in every clip; `hands` / `feet` shots skip the person.
- **No reference pictures of children** (14 Dec 2026): Flow silently refuses an uploaded photo of a child (the upload
  vanishes, "might violate our policies"). flow-check lists none for a child and the robot never attaches one; the
  child's fixed look in every prompt is what keeps them the same. If Flow refuses any other picture, the robot sends
  the shot without it. The adults' pictures can be made with the ChatGPT image tool (`codex exec`, image_gen).
- **4 takes per shot**, every good-looking take uploaded as `03a.mp4`, `03b.mp4` …: if one take in three has a
  mistake, four takes leave about a 1 % chance that none is clean, and the clip check keeps only clean seconds.

### 3d. How the clips are made: automatically and free (10 Dec 2026)
- **Flow robot** (`factory/flow-robot.mjs`, settings `flowRobot`): Google has no Flow API, so the factory drives the
  Flow website in its OWN Chrome (profile `factory/.flow-chrome`, signed in once: dashboard → API keys → Google Flow →
  **Sign in**, or `node factory/flow-robot.mjs
  login`). For each Flow reel in "uploading" the dashboard runs `flow-robot make <reel>`: one Flow project per reel,
  video defaults Veo 3.1 Lite · 9:16 · x4, prompt pasted word for word, the agent's "costing N credits?" approved only
  inside the reel's cap (`maxCreditsPerReel`, 400 ≈ 10 shots × 4 takes × 10; one reel can get its own cap with a
  top-level `"maxCredits"` in its flow.json, and its own takes with `"takes"`; a run started with `--takes` /
  `--max-credits` writes both there, so the dashboard's restarts keep them), takes downloaded at 720p original as
  `clips/NN<a-d>-<Flow title>.mp4`. Then clips-uploaded → Claude runs the clip check, edit, render, self-check.
  It never types a password or solves a captcha: it stops (`flow.json` robot.needsOwner) and the dashboard shows
  "Try again". A shot already sent is collected, never paid twice (`robot.pending`). No third-party service.
  **Failures retry by themselves:** a take that shows "Failed" gets Flow's Retry button (up to `takeRetries` 3 per shot,
  10 credits each, inside the cap; failed takes are refunded); a shot with no usable take is sent again (up to
  `shotAttempts` 3); a stopped robot is restarted by the dashboard after `restartAfterMinutes` 3, up to `autoRestarts` 3
  times (a crashed one at once). Sign-in, captcha and the credit cap never auto-restart: they wait for the owner.
  **Finding new takes:** Flow keeps only about 32 tiles on the page, so the robot never counts tiles; it notes the titles
  on top of the grid before sending a shot and takes every tile above them, still-generating ones included.
  **Works in the background:** the robot's Chrome sits off-screen (settings `flowRobot.background`, default true) with
  Chrome's background slow-down switched off, so the PC stays free. It comes on screen by itself only when Google
  wants the owner; to watch it, `node factory/flow-robot.mjs show` (the next run hides it again).
- **Downloads pickup** (`node factory/run.mjs flow-inbox`, every 15 s from the dashboard): clips made by hand and
  downloaded from Flow go into the waiting reel by themselves; a file named "03.mp4" keeps its number, else Flow's file
  name (a short title of the prompt) is matched to the shot's words, else the "making now" shot (`--shot N`). Downloads
  are copied, never moved. All shots in + 90 s quiet → clips-uploaded.
- If Flow changes its page, the robot fails with a clear step name; remap with `node factory/flow-robot.mjs inspect`.

## 4. Product truth: the REAL material (flow-check adds this; never contradict it)
Owner, 14 Dec 2026: Flow clips showed a different material than the real one, which confuses viewers. The real grill,
from the owner's photos and videos in **`factory/house/material/`** (`material-board.jpg` = the real look,
`material-details.jpg` = tracks, T-clips and the demo frame close up, `wrong-looks.jpg` = what Flow drew instead):
- many identical thin (2.5 mm) vertical stainless-steel (SS 316) cables, **light grey under a clear coating** (the
  twisted strands visible close up), evenly 2 inches apart in one even row;
- **two slim angle tracks**, one flush under the edge of the ceiling slab and one on top of the low balcony wall
  (parapet). They are **dark grey** (most installs, the default) or **white** (`"track": "white"` on the plan); close
  up a track shows a row of bolt heads on black washers, one per cable, under a flat screwed-on cover strip
  (`material-tracks.jpg`, `material-track-top.jpg`, `material-track-bottom.jpg`);
- close up there may be **one** thin horizontal support cable joined to each vertical cable by a **small silver
  T-clip**, and small crimped loops at the cable ends (`material-tclip.jpg`, `material-demo.jpg`);
- no rail, no posts; from a few steps away it almost disappears: the view stays open.
Never: a net, mesh, cage, horizontal wires, glass, a handrail or posts on the cables, brass / gold / round swivel
fittings, a chunky open C-channel, golden or coloured cables, thick twisted chrome wire rope, big chrome deck-railing
end fittings or turnbuckles, more than one horizontal cable.
The prompt only describes the real look (positive words); flow-check refuses those wrong words in a grill shot's
fields and in the place. Each grill shot also gets the real photo `material.jpg` as an ingredient when it has room
(the robot takes it from `factory/house/material/`), and the clip check fails `grill` on any other material.
Facts on screen only from factory/brand/facts.json.

## 5. What flow-check adds to every prompt
"Vertical 9:16 video, 8 seconds. Real phone-camera footage …", the framing, the cast looks (word for word, tied to the
reference images), the emotion, the place, the grill text, the walk / curtain / animal locks when needed, and the
rules: one unbroken take at a natural pace, the same clothes and objects throughout, no writing, ambient sound only
(no speech, no music: the reel has its own voice), and for people: natural steady faces, eyes off the lens, five
fingers, planted feet.

## 6. The clip check (after Flow, before the edit)
When the clips are in, `continue` stops at **needs-qc**. First a **machine scan** (scripts/flow_clip_scan.py →
clip-scan.json) marks every face (MediaPipe), hidden cut (PySceneDetect) and sudden jump. Then it writes
`qc-request.md` with those flags. A `use` window never crosses a cut flag and overlaps a jump flag only with a
`machine` note saying why it is a false alarm. Faces are wanted now, so a face flag only marks the seconds to step
through closest. Claude looks at every sheet (`sheets/clip_NN.jpg`, a frame every 0.5 s) and writes `qc.json`: per
clip the shot it belongs to (go by what it shows), a verdict (`ok` · `partial` · `reject`), the clean seconds in `use`
(never the first or last 0.3 s of a take: AI takes warp as they start and settle), every check as true/false and the
`problems`. The checks:
- must, topic, cut, props, physics, text, child: as before;
- **grill**: thin cables AND our real material: compare with `factory/house/material/material-board.jpg` and
  `material-details.jpg` (§4); brass fittings, golden cables, a handrail, posts or thick chrome rope fail it (one
  support cable with small silver T-clips is real and passes);
- **face**: real people (skin texture, steady eyes and teeth, no warping or plastic skin), the same person as the
  references for the whole take, nobody looking into the lens, no talking lips;
- **body**: whole and in proportion, no extra / merging limbs, joints bend right, feet planted (no sliding or
  floating), real weight and a natural pace;
- **hands**: 5 fingers, a natural grip, nothing through a hand;
- **cast**: same clothes, build and hair as the cast looks.
The test for each: would a viewer believe a phone filmed this? Then `node factory/run.mjs flow-qc <reel>`:
- a shot with no clean clip → `regenerate.md`: the prompt is CHANGED where the takes failed (a broken face or body →
  one shot size wider on a still camera; a cut or jump → a still camera) plus the positive version of each failed
  check; when must / topic / child failed, Claude rewrites the shot in flow.json first. The reel goes back to
  **uploading**; `--accept` edits with what is there instead.
- validate then refuses any edit shot from a rejected clip or outside its `use` windows.
Be strict: the team rejects a reel for one wrong frame (a changing face, an extra finger, a sliding foot).

## 7. Editing like a real shoot
The edit hides what is left of the AI look:
- Only `use` windows, **2–4 s per take**: AI people drift the longer a take runs.
- **Cut on an action** (a step lands, a head turns, a hand reaches): the cut hides in the movement, like a real edit.
- **100 % speed** on people: no slow motion or speed ramps (slowed AI motion looks floaty). Ramps only on product shots.
- **One grade over the whole reel** (the same white balance and contrast) plus light film grain: clips from different
  takes then look like one camera; grain also hides smooth AI skin. Per-scene looks stay subtle (reel-editing-colour).
- **No punch-in past 110 % on a face**: zooming shows the AI skin. Punch in on hands, products and cables instead.
- Mix in the owner's real footage and product shots where the story allows: real frames next to generated ones make the
  generated ones read as real.
- Captions and words never cover a face's eyes and mouth.
