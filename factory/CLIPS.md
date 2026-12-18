# Clip edits: the owner's own footage, cut like a real editor

The owner uploads 2–40 video clips in the dashboard (**Reels → Edit my clips**) with a note, a style (music only /
music + text / voice-over + music), a length and optionally a music track. Or from the command line:

```
node factory/run.mjs clips-new --from <folder of clips> --title "Install day" --note "..." --mode music --length 45-60
```

## Steps (`node factory/run.mjs continue <reel>`)

| Step | What happens |
|---|---|
| analyze | `scripts/clip_analyze.mjs`: length, size, orientation, fps, sound; motion / sharpness / brightness / loudness every 0.5 s; a contact sheet per clip (`sheets/clip_NN.jpg`, a frame every 0.5 s with its time); `brief.md` |
| edit | stops at **needs-edit** until Claude writes `edit.json` (+ `script.md`) |
| validate | `validateClips`: real clip moments, known effects, brand rules (banned words, places), length, voice fits |
| voice, align | only for voice-over edits (`## Voice` in script.md, ElevenLabs + word timing, same rules as other reels) |
| stills | `scripts/clip_render.mjs --draft --stills`: draft.mp4 (half size, seconds) + one still per shot; with `--pause-after-stills` it stops at **stills-ready** |
| render | `scripts/clip_render.mjs`: master.mp4 1080x1920 30 fps (about 1 minute) |
| check | **the factory's own final check** (owner, 9 Dec 2026): machine checks on master.mp4 (size, length asked for, end card, sound, loudness, black / frozen frames, letters the person covers from `behind.json`, words repeated from recent reels, and the **scorecard** on the render: every beat or Pacing / Visuals / Audio under `scorecard.target` (5) blocks the pass, except what only a new voice could fix on the owner's own recording, which the owner is shown) + contact sheets in `final-check/` → stops at **needs-final-check** until Claude's `final-review.json` (verdict pass / fix, items hook, mainCharacter, presenter, wordsClear, spelling, textSafe, effects, colour, pacing, endCard, ownerNotes) passes `final-check <reel>`. fix → Claude fixes edit.json and the reel is re-rendered and checked again; after `settings.selfCheck.maxRounds` (3) it goes to the owner with the open problems |
| export | the usual exports: logo in the corner (hidden on the outro), instagram.mp4, youtube.mp4, poster, post.md |

## edit.json

```json
{
  "mode": "music",                       // music | text | voice | voice+music
  "music": "audio/mixkit/trap-electro-vibes.mp3",   // from factory/music/library.json
  "musicStart": 0, "musicDb": -9,        // optional; music-only reels. Under a voice the level comes from the measured
                                         // loudness: "musicUnder": 4 (LU under the voice before the dip; lower = louder music)
  "beatSync": true, "cutEvery": "2",     // cuts snap to the beat; "half" | "1" | "2" beats
  "keepAudio": 0.2,                      // the clips' own sound under the music (0–1), per shot too
  "captions": "pop",                     // voice edits: pop (default: karaoke pop with glow, Gujarati-safe) | bold-stroke | clean | boxed | giant | word | house | none
                                         // word = ONE small white word at chest height (the pro look; use it with
                                         // lockups below; "captionY": 0.56 moves it). Words a lockup shows are skipped.
  "numbers": [{ "say": "baarah", "show": "12" }],   // "show": "" leaves those spoken words out of the captions
                                         // (an owner recording that says a banned phrase, e.g. ચારસો કિલો, સો ટકા)
  "unmark": [566, 1126, 70, 70],         // AI clips: paint out the Flow/Veo sparkle mark (x, y, w, h in the clip's own
                                         // pixels; this is the spot on 720x1280 Flow clips); per shot, false turns it off
  "length": [45, 60],                    // seconds before the outro; owner wants 45–60 s so there is room for effects
  "hook": { "text": "Shoot day", "until": 1.5 },
  "grade": "natural",                    // default grade
  "shots": [
    {
      "clip": "clips/01-6504.mov", "in": 0.5, "out": 2.0,   // seconds in the clip (see the sheets)
      "speed": 1,                        // 0.4–3 (60 fps clips slow down smoothly)
      "ramp": "slow-end",                // or "slow-start": an editor's speed ramp
      "move": "punch",                   // none | push | pull | punch | drift-left | drift-right | beat | shake
      "grade": "cinematic",              // natural warm cool vivid cinematic golden dramatic muted fresh sunset airy highkey mono noir
      "transition": "whip",              // into this shot: cut flash whip whip-right zoom fade dissolve slide glitch iris blur dip
      "text": "Action!",                 // or { "text": "...", "style": "title" | "label" | "number", "at": 0.1, "until": 1.5 }
      "sfx": ["tool"],                   // impact hit sub reverse riser whoosh swoosh pop click shutter metal tool kaching shine glitch tick
      "big": true,                       // the big moment: reverse swell + sub-bass + impact
      "stabilize": true,                 // for shaky moments (vidstab)
      "behind": [{ "text": "SAFETY", "at": 1.4, "until": 2.9, "color": "#3AF6F6", "cy": 0.21,
                   "font": "anton", "style": "solid" }],  // giant word BEHIND the person (the trending edit):
                                         // at/until = seconds inside this shot; cy = height of the word's centre
                                         // (0 top … 1 bottom), put it at head height so the head covers part of it;
                                         // "TOP\nGRILLS" for two lines; style solid | outline; optional "sub" line;
                                         // fonts anton bebas archivo poppins unbounded oswald marker serif.
                                         // Footage with burned-in captions: keep the word away from them and never
                                         // repeat the caption's own word. Slow: ~2–3 s of render per 1 s of shot.
                                         // cy is a PREFERENCE: the renderer moves the word up/down so the person
                                         // covers ~12% of the letters (never >30%: it must stay readable); "fixed":
                                         // true keeps it exactly. Close-up filling the frame? Put the word in the free
                                         // side: "cx": 0.25 (0 left … 1 right) + "w": 0.44 (max width) + "fixed": true.
                                         // Prefer solid over outline on busy backgrounds.
      // LOCKUPS: the professional version (reference: a real-estate reel the owner sent, 2026-12-08). A group of 2–5
      // lines of different sizes and colours that land ONE BY ONE on the spoken word, behind the person:
      // "behind": [{ "at": 0.3, "until": 2.6, "cy": 0.3, "strike": 2.0, "strikeLines": [1], "lines": [
      //    { "t": "લોકો કહે", "size": "s", "at": 0.3 },                         // small, thin: the lead-in
      //    { "t": "2 ઇંચ", "size": "xl", "role": "no", "at": 0.55, "from": "zoom" }, // giant, heavy: THE word
      //    { "t": "બાળક બહાર?", "size": "m", "at": 0.9, "dx": 0.08 } ] }]           // the tag
      //  size xs | s | m | l | xl (xs/s thin, m+ heavy; "weight": "thin"|"bold" overrides); long lines shrink to fit.
      //  role = colour, the SAME meaning all reel long: no = red (the old way, the fear), our = cyan→blue (our way,
      //  our numbers), result = yellow→orange (the payoff), plain = white. "color": "#hex" only if really needed.
      //  at = seconds in the shot, put each line on its spoken word (alignment); from left | right | up | down | zoom
      //  (default: alternating sides, motion-blurred); dx/dy nudge a line (share of the width).
      //  "count": [0, 316] counts a number up (blurred digits) over "dur" s; "img": "path.png" + "w": 0.6 puts a
      //  picture/logo in the group instead of text; "strike": s draws a red line through strikeLines (the old way);
      //  "front": true puts the group over the person. All lines leave together (smear) at until.
      //  Rules: 6–8 lockups a reel, only on the key phrases; never two lockups at once; Gujarati is shaped (HarfBuzz).
      "fit": "crop", "focus": 0.5,       // horizontal clips: crop (focus 0 = left … 1 = right) or "blur" background
      "keepAudio": 0.4
    }
  ],
  "outro": true, "outroSeconds": 3.2, "outroTransition": "fade",
  "checked": true                        // Claude looked at every shot for the brand rules (no red-kurta presenter, no places)
}
```

**Faces stay clear (owner, 12 Dec 2026: the "4 ANSWERS" stepper card sat on the main character's face).** No card,
callout, label, caption or logo may cover any part of a person's face at any moment. `scripts/face_cover_check.py`
finds the faces in the edited shots (BlazeFace, 4 samples a second) and compares them with the house overlay and the
text layer: `approve-render` refuses a draft with a covered face, and the final check makes every hit a machine error
(a red-boxed frame in `stills/face_NN.jpg` / `final-check/face_NN.jpg`). Fix: move the card (`x` / `y`), the callout
pill (`lx` / `ly`) or the text (`y`) to a part of the frame without a face, or take it out.

**The close (voice edits, refused by `validate` since 12 Dec 2026).** The voice decides the reel's length: the last
shot ends ≤ 0.3 s after the last spoken word and the end card is short (`"outroSeconds": 2`), so the reel never sits
silent for more than 2.5 s at the end (captions stop at the end card; a silent end card scored the close 3/5). With the animated end cards (`factory/house/endcards.json`, 6.5 s, one per reel in rotation, pinned in
`house.endStyle`) the footage ends ~4 s before the last word instead, so the last line is said over the card's
reveal; `house.endAsk` puts the comment ask on the card. Never
pad a short voice up to `length`. One of the last three voice lines asks viewers to save or send the reel; the owner's
own recordings can't take a new line, so for them put the ask on screen as `text` in one of the last two shots
(e.g. "નવું ઘર લેનાર મિત્રને મોકલો", "Save karo, kaam aayega").

### BTS effects (reference/BTS_STYLE_GUIDE.md, drawn by scripts/bts_fx.py)

A plain cut-after-cut edit looks flat next to the reference BTS reels. Use 6+ of these per BTS reel, never the same
one twice in a row. All times are seconds inside the shot. Slow-ish: ~10–20 s of render per 1 s of shot.

```jsonc
// LAYOUT shot: several clips in one frame (replaces "clip/in/out"; "dur" = shot length, beat-snapped)
{ "layout": { "kind": "panels",            // panels: one band per clip, sliding in (B&W "Behind / The / Scenes",
                                           //   CAMERA / ROLLING / ACTION slates) · grid: 2-col rounded cards popping in
                                           //   (≤6) · collage: item 1 full-frame dimmed ("dim": 0.6), the rest as bordered
                                           //   tilted prints · card: the frame shrinks to a rounded card + "label"
    "bg": "#000", "items": [{ "clip": "clips/02-6504.mov", "in": 2, "speed": 1, "grade": "mono", "at": 0,
                              "text": "Behind", "font": "playfair", "size": 0.16, "color": "#FFF", "track": 8 }] },
  "dur": 2.4 }
// fonts: playfair serif anton bebas poppins montserrat caveat mono. card: "shrinkAt", "label", "labelColor".
// PER-SHOT EFFECTS on any shot: "fx": [{ "type": ..., "at", "until" }]
//   rec (viewfinder corners, REC dot, timecode) · neon ("box": [x0,y0,x1,y1], "color", "sweep") · iris-in / iris-out
//   ("dur") · bw-pop (B&W until "pop", then a flash to colour) · rgb (split + shake hit) · burst (light reveal)
//   zoom-in / zoom-out / spin-in / spin-out ("dur", "amount") · freeze ("hold", "tag", "name", "x", "y", "color")
//   words ("items": [{ "t", "at", "until", "x", "y", "size", "font", "color" }]) · grain ("amount")
//   bars (highlight-bar list, the older house reels: "items": [{ "t", "at" }], "x", "y", "size", "gap")
//   defocus (opens from a soft 108 % blur, "dur")
// layout "bokeh": the older house reels' blue scene — the clip on a glowing card over navy/teal bokeh, "title" in a
//   gradient box with a glint, "lead" above it ("titleAt", "titleY", "titleSize", "cardY", "cardW")
// REEL: "letterbox": 0.06 (cinema bars, off on the end card) · "grain": 0–30 · "shade": 0.35 (black gradient over
//   the bottom third, under the captions, like the older house reels)
// WORDS THAT DROP behind the person: a lockup line with "from": "drop" falls in from above the frame and lands with a
//   squash and bounce ~0.3 s after its "at" (start it 0.3 s before the beat); "leave": "fall" on the lockup drops
//   every line out through the bottom. Pair each landing with { "type": "rgb", "at": landing } for the hit.
```

More transitions: slice slice-v radial gray-fade squeeze circle wipe diagonal (plus the house smear / blur-cut / leak).

**Canva-style effects** (factory/CANVA-EFFECTS.md, 12 Dec 2026): transitions `flow` (liquid melt), `spin-blur`
(spinning blur + colour fringe), `flip` (3D card turn with ghost trails), `chop` (tiles fly in), `brush` (Canva Brush
Slide); shot fx `shake-zoom`, `chroma-wave`, `old-tv` (Canva shader animations); `words` items take `"anim"`:
typewriter, stomp, rise, tumble, block (Canva text animations), and `"card": "#333333"` makes a flat colour title card
(the Canva reel's text-only intro). 2–3 Canva cuts a reel at most, never on a face close-up.

### Motion cards (Creator Motion 70, 15 Dec 2026)

77 animated cards from the Creator Motion 70 skill in `.agents/skills/creator_motion_70/` (the Antigravity skill
format; Claude reads it the same way): counters, charts, before / after, notes, stamps, blueprints, tickers, quotes,
gold titles, CTA pills, voice-reactive waves … Pick a design from `references/catalog.md` (its props) and look at
`assets/catalog/samples/<ID>.png`. `scripts/motion_cards.mjs` draws them in a headless browser (playwright-core with
the PC's Chrome / Edge: no Python packages) as transparent frames; `clip_render.mjs` lays them over the cut, **under the
captions and the house layer**, and mixes each card's own sound effect.

```jsonc
"motion": [                                    // reel level, times in reel seconds
  { "design": "DC01_split_flap_counter",       // an ID from references/catalog.md
    "at": 12.4,                                // or "say": "430" (lands on that spoken word; voice edits)
    "until": 15.2,                             // or "dur": 2.8 (0.8–8 s on screen)
    "zone": "upper_card",                      // top_bar 295 · upper_card 320 · upper_headline_clear 415 ·
                                               // lower_card 1120 · bottom_banner 1220 (top edge, px of 1920) · or "y": px
    "theme": "top_grills",                     // default: the owner's palette (carbon, graphite, warm white, steel,
                                               // champagne gold); also luxury_noir clean_apple warm_editorial …
    "props": { "tape": "PULL TEST", "title": "", "label": "KGF EACH CABLE", "from": 0, "to": 430, "suffix": "", "digits": 3 },
    "sfx": "click_mech.wav" }                  // optional: false = silent, a file in assets/sfx, or
]                                              // [{ "offset": 0.4, "file": "sub_impact.wav", "gain_db": -8 }]
```

Rules (validate refuses the first five):
- **Set every word**: a card may not show the design's sample copy. Every text, list and shown number the design has
  (see `defaults` in `assets/design_registry.json`) is set in `props`, or `""` to leave it out.
- **One card in a place at a time**: two cards may overlap in time only in different zones.
- **No invented proof**: chat, DM, comment, tweet, follower / like counts, poll and verified-seal cards (SC01–SC05,
  SC07, PE01, BC06) only with real words, and `"source"` says where they came from.
- **Retired looks**: no `DC06_checklist_ticks` (the ticked checklist) and no `ML05_clean_roadmap_steps` (a step tracker).
- **Brand words**: the card's words pass the banned-word check and the fresh-words-every-reel check like all on-screen text.
- **Never on a face**: the face check (`scripts/face_cover_check.py`) reads `shots/motion.json` and refuses a card that
  covers a face. Talking head? `upper_card` above the head only if there is room; else `lower_card` / `bottom_banner`
  clear of the captions.
- 2–5 a reel, on the key moments (a number, the claim, the before / after, the ask at the end). Each card counts as an
  effect moment; its family (data_charts, paper_editorial, kinetic_text, badges_cta …) as a kind.
- Any language: the cards are drawn by a browser, so Gujarati and Hindi letters join correctly (unlike the house layer).
- The tech designs (terminal / code / AI UI: TC01–TC07, AI01–AI07 except AI03 and AI05) rarely fit; validate warns.

Sound is designed automatically: music (ducked under a voice), the voice with the mic polish, the clips' own sound,
a sound on each transition (whoosh, impact on a flash …), a hit and sub on the hook, the `big` moment layers, `sfx`
per shot, a shine on the outro; everything normalised to -14 LUFS.

## The house edit: the account's own Instagram template (default for Top Grills reels)
All 16 reels on instagram.com/topgrillsindia were studied frame by frame (2026-12-09); every effect, with sizes,
colours and frame timings, is in `factory/IG-EFFECTS.md` and the reels themselves are in `factory/house/refs/`.
`"captions": "house"` (or a `"house": {}` block) switches the reel to that template, drawn by
`scripts/house_overlay.py` as one transparent layer over the cut:

```json
{
  "captions": "house",
  "house": {
    "theme": "mint",                     // mint (newest reels) | cyan
    "entry": "wipe",                     // how the big word lands: wipe (most reels) | letters | pop | slide
    "scripts": [{ "after": "invisible", "text": "Grill" }],  // handwritten word under that hero ("INVISIBLE Grill")
    "heroes": ["installer"],             // extra words that may be the big word (starred words always are)
    "logo": true, "endCard": true,       // lion + TOPGRILLS top-right; cream end card, @handle + website + phone typed on (never the address)
    "titles": [{ "shot": 4, "lead": "camera", "hero": "ROLLING", "entry": "pop", "y": 0.68 }]
                                         // music edits: a three-row title held over shot 4 (or "at"/"until" in reel s)
  },
  "outroTransition": "leak",             // the end card arrives through a warm leak (default in the house edit)
  "cards": [                             // dark glass cards, each item lands on its spoken word ("say"). The ticked
                                         // "checklist" and "stepper" cards are retired (owner, 12 Dec 2026): validate
                                         // refuses them. No card, callout or text may sit on a face (see below)
    { "kind": "equation", "title": "Components", "at": 17.0,
      "items": [{ "text": "Fittings" }, { "text": "Track" }, { "text": "Wire" }, { "text": "Invisible grill", "result": true }] },
    { "kind": "status", "title": "Installation ke waqt",
      "items": [{ "text": "Installation", "pill": "Dikhta hai" }, { "text": "Manufacturing", "pill": "Nahi dikhta", "ok": false }] }
  ],
  "bubbles": [{ "clip": "clips/01-talk.mp4", "shots": [5, 6, 7], "size": 0.35, "x": 0.76, "y": 0.225,
                "crop": { "x": 0.5, "y": 0.33, "size": 0.6 }, "ring": 5 }],  // presenter in a circle over b-roll
  "shots": [{ "transition": "leak",      // leak | leak-long | smear | smear-v | blur-cut (house cuts) or any other
              "caption": "small",        // b-roll: one small white word at a time; "none" hides captions on this shot
              "captionY": 0.2,           // lift the caption block (hands / product fill the lower half)
              "entry": "letters",        // this shot's hero entry
              "callouts": [{ "at": 0.3, "x": 0.55, "y": 0.6, "lx": 0.62, "ly": 0.45, "label": "2 MM" }] }]
}
```

Rules taken from the 16 reels: the three-row caption on every phrase (small white lead, one big gradient hero, small
white tail), one hero per phrase (the starred key word; ki/ka/hai never), logo always on, light leaks are the main
transition (2–4 a reel) with smear and blur-cut for the rest, b-roll inserts as long as the spoken noun, cards build
on the spoken words and the step tracker advances on the cut to the matching b-roll, the end card always. No hook
title, no emoji, no grain. Cards (x/y/w are shares of the frame) sit top-left: keep them clear of the logo (top-right).
The style check compares a house edit with `factory/house/refs/Dgrp_PhmUTo.mp4` unless `reference` names another.

## Matching a reference (style check)
Set `"style": "<style pack id>"` or `"reference": "path/to/reference.mp4"` in edit.json (motion reels: `style` in
spec.json). After the stills, run `node factory/run.mjs style-check <reel>`: it measures our stills against the
reference frames (brightness, saturation, dark area, warmth, main colours), checks captions / transitions against
the pack, and writes `style-board.jpg` (reference left, ours right). Then write `style-review.json`, one entry per
item: background, fonts, textSize, textPlacement, colours, captions, animation, transitions, effects, pacing, each
`{ "match": true|false, "note": "..." }`, judged honestly from the board. The final render (continue, approve-render)
waits until every measure is inside its range and every item matches. Fix the stills, never the review.

## 3D scenes in clip reels (three.js, 18 Dec 2026)
Real 3D motion graphics, not 3D words (owner, 18 Dec 2026): more kinds for a shot's `"3d"` list (the 3D layer:
`scripts/three_layer.mjs`, scenes in `scripts/three3d/scenes.js`). Same rules as the other 3D items (0.8–8 s, one at a
time, at most 6 a reel, only website facts, never a load number or a claim the website does not make).
```jsonc
"3d": [
  { "kind": "kit", "show": "assemble", "at": 0, "until": 5 },     // the grill kit on a studio backdrop: tracks slide
                                                                   // in, cables drop and snap taut, the camera turns;
                                                                   // "turn" = already built, "print" = ends on the
                                                                   // cable print "TopGrills 2.5 MM SS Wire 316"
  { "kind": "balcony", "home": "highrise", "time": "day", "at": 0, "until": 7 },  // a modern balcony built in 3D:
                                                                   // the camera flies in, then the grill is fitted
                                                                   // ("bungalow", "golden"); at least 3 s
  { "kind": "demo", "test": "ball", "at": 0, "until": 4.5 },       // seen from inside a balcony: a ball / phone /
                                                                   // pigeon / heavy sack ("push") meets the cables,
                                                                   // they flex and hold; at least 2.5 s
  { "kind": "arrow", "cx": 0.74, "cy": 0.42, "pin": true, "at": 4, "until": 7 }  // a gold 3D arrow at a spot
]
```
- `kit`, `balcony` and `demo` fill the whole frame with their own world: the footage does not show while they play
  (a 3D cut-away), so they never go `behind` and the face check skips them. `kit` with `"backdrop": "none"` is drawn
  see-through over the footage instead. `track`: `dark` (default) or `white`; `count`: cables of a kit (4–14) or an
  install (4–40).
- `install` (a grill drawn into the balcony footage, flat or built through the footage's camera) is retired: the
  owner called it "2 rupees animation" and then "disgusting" (18 Dec 2026), and validation refuses it. Show the
  assembly with the house film `grill-assembly` instead (next section). `arrow` with `"pin": true` still follows the
  footage by tracking (`scripts/three_pin.py`).
- Draw time on this PC: about 0.1 s a frame for a scene, plus about 0.25 s a frame to pin; kept between renders
  while nothing changes. `node scripts/three_layer.mjs demo out.mp4 --set scenes` renders every scene to look at;
  `node factory/tests/three-layer.test.mjs` checks them.

## House films: the grill assembly (Blender, 18 Dec 2026)

Ready-made, photo-real 3D product films any clip reel (or drama) can cut in like a clip. They are listed in
`factory/house/films.json`. The owner chose the first one ("Yes, use it") to show how the grill goes together:

- **`grill-assembly`** (13.3 s, 1080x1920, golden-hour high-rise balcony, its own foley). Beats:
  - 0–2.6 s: the top track rises to the ceiling and the screws drive in.
  - 2.63–5.5 s: the cables drop one by one to the ledge.
  - 5.53–8.17 s: macro up the printed cable "TopGrills 2.5 MM SS Wire 316", then a pluck that rings taut.
  - 8.2–10.17 s: the cross cable zips across and the T-clips close.
  - 10.2–13.33 s: pull back to the finished, nearly invisible grill.

`node scripts/house_film.mjs add <reel dir> grill-assembly` copies it into the reel as `clips/house-grill-assembly.mp4`
and prints the beats. Cut shots from it like any clip, with `in`/`out` on a beat (cut on its own cuts, e.g.
`"in": 2.9, "out": 5.0` for the cables), and add `"keepAudio": 0.6–0.9` to hear the drill, ticks, twang and clicks
under the music. No faces, no words, no numbers in it: the reel's captions and cards go on top as usual. On a machine
without the mp4, `add` makes it first: `node scripts/house_film.mjs make grill-assembly` renders it in Blender (about
10 min on this PC, `factory/blender/shot_assembly.py`) and lays the foley; `node factory/tests/house-film.test.mjs`
checks it.

A second cut, **`grill-assembly-dusk`**, has the same moments in low dusk light (dim sky, warm room light, a soft key
on the cables) and is made for drama reels (factory/DRAMA.md, `"film"` on a beat). Clip reels use the golden one.
