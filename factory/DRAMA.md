# Drama reels: acted stories with feelings in the voices (17 Dec 2026)

Owner, 16 Dec 2026, sharing five reels: "learn this skills and hear the voice there are many things to learn from
these all reels there are new motion graphics new concept, new style, new voice with emotions i want my reel factory
to learn this kind of reel generation with any AI i use." This page is that skill. Any AI that runs the factory
(Claude, Codex, Gemini, Antigravity, OpenCode, Copilot) writes `drama.json`; `scripts/drama.mjs` acts the voices,
listens to them, draws the motion graphics and mixes the sound the same way every time.
What each reel does, measured frame by frame and line by line: `factory/drama/LEARNED.md` (boards in
`factory/drama/references/`, numbers in `factory/drama/style.json`). Test: `node factory/tests/drama.test.mjs`.

**Every new reel is a drama** (owner, 18 Dec 2026, sending the five drama references and the two Astra film reels
of FILM.md again: "this type of reels i want my reel factory to create with any AI choosen"; asked how, "Drama
every time"). The nightly plan's `new-reel` task is `drama-new` (it picks the next topic: a buyer topic after a story
reel, in season, unused) followed by every drama step below, for whichever AI runs the factory; a drama still being
made holds the next new reel back. Clip reels are made only from clips the owner uploads or asks for.

## The formula (all five reels follow it)
1. **A character speaks, in the first person.** A wife, a brother and sister, a father, a homeowner: never a brand
   narrator explaining. 1–3 characters; a different, deeper voice says only the brand tag at the end.
2. **An everyday object carries the grill's quality** (the metaphor): a glass prism (light, clarity, "a rainbow
   without rain"), a wedding music box ("every pin in its place makes the tune" = precision), an empty-looking gift
   box ("the gift is in the balcony" = invisible), a yellow kite (freedom). Pick an object a family owns and loves.
3. **The hook is a line said to someone**, in the first second: a question or a call. "ભાઈ, વાસ્તુની ગિફ્ટમાં ખાલી
   બોક્સ?" / "મીરા, બેટા, અંદર આવ." / "वर्षा बगैर मेघधनुष देख लिया है?"
4. **The bridge**: "that's why, when we chose the grill, I looked at the cable…" → **the proof is the printed cable**:
   "read the name printed on it… Top Grills." Every reel has this shot (the diagonal cable with
   "TopGrills 2.5 MM SS Wire 316", a pause before the name). Then two short proof lines: equal gap between every
   cable; tight fitting in both tracks (top and bottom). The long reel adds the written quotation and the warranty card.
5. **The callback ending**: the last line answers the first. "અંદર આવ" (come in) → "બહાર આવ… જો, તારી પીળી પતંગ"
   (come out, look, your yellow kite); "the music box tune" → "the same tune, and the two of us"; "a rainbow" →
   "seven colours, one address… my home"; "an empty box?" → "peace of mind, from me".
6. **The brand tag** (said, quiet and warm), then the **end card**: logo, tagline, the ask, phone, website.
   The end card is one of the ten **animated end cards** (factory/house/endcards.json, the clip reels' rotation:
   owner, 12 Dec 2026, "use all one by one as a rotate"): `render` / `stills` pin the next one in `end.style`; the
   end lasts at least the card (6.5 s), the ask shows below its contacts. Keep the end voice under ~5 s (a longer
   one falls back to the drawn card); `"style": "classic"` asks for the drawn card.
7. **Length**: the references are 16–60 s; ours are 45–60 s (owner's rule). One shot per spoken phrase: a cut every
   2.5–4 s (0.2–0.3 cuts a second), every picture slowly moving.

## Like the references, not like a product FAQ (owner, 17 Dec 2026: "still it is not as improved as the reference reels")
The plants drama was measured against the five references, part by part. What was missing, and what the factory now
does about it:

| part | the references | the plants drama | the factory now |
|---|---|---|---|
| light | people shots 0.31–0.37 bright, 25–30 % deep shadow, 0.4–1.5 % burnt white, warm | 0.47–0.61, 0–6 % shadow, 7–17 % burnt white: daylight stock photos | every drawing asks for low golden film light (`DRAMA_LIGHT`), is measured and drawn again once if it comes back flat; every picture, layer and clip is graded toward the references (graded/, a soft film shoulder so nothing burns white, a little warmth) with dark edges; `look.json`; a reel still over 0.43 or 3 % burnt white after the grade is **invalid** (redraw that beat) |
| story | one question after the hook; the object meets the grill in one line; one quiet heart line; numbers on cards | three spec questions in a row (gap? water?), the voice said 3 numbers | `drama check` refuses more than 2 questions after the hook ("reads like an interview"), needs `concept.bridge` (that spoken line) and a heart line ([softly], [tender], [whispers]); warns when more than 2 lines speak numbers; refuses prompts that ask for noon / daylight / overcast |
| sound | loudness range 1.7–2.0 LU: dense and even | 5.7 LU: lines jump, the music pumps | every line is levelled (a slow leveller and a compressor) and the music only steps back a little under the voice: the plants mix 5.6 → 3.1 LU; the render logs the range (`SOUND.maxLra` 3.5) |
| the polaroid | lies in a scene: a table with keys, a diya, silk | on a plain beige card | `block.scenePrompt` is drawn (`pictures/bNN-scene.png`) and the polaroid lands on it |

| music | piano and strings that rise and fall with the story | the same lo-fi track twice (the library had no score) | music pack 4 (`scripts/import_mixkit_music4.mjs`, owner said yes 17 Dec 2026): 8 human-drama piano / strings tracks from Mixkit (free licence: social media and online ads), family `cinematic`; a drama with no `"music"` takes the least-used one |

| the cable proof | a cinematic macro of the real printed cable (rim light, dark bokeh) | the cable drawn by code on navy | the cable shot (below) |

### The cable shot (owner, 17 Dec 2026: "do the cable shot")
`drama draw` makes every `cable-print` block a film shot of the real cable: the AI chosen in the dashboard draws a
macro of ONE light-grey sheathed cable with the dotted print "TopGrills 2.5 MM SS Wire 316" (the owner's cable photos
from factory/house/material attached; `block.prompt` changes the scene, `"shot": false` keeps the code card). Then
the same AI **reads the print back**: a misspelt print is drawn once more (the brand is spelt to it letter by letter).
AIs misspell it (the first two came back "TopGrils"), so after two misprints the AI draws **the same macro with a
plain sheath**; the code finds the cable in it (`cableAxis`: the straight bright band across the frame, never a bokeh
light) and **lays the exact dotted print along it** (`block.printAxis`), moving with the picture's slow push. That
shot stays a still (a clip would move the cable away from the print). Only when no clear cable is found does the reel
keep the code-drawn card. A misprint never reaches a reel (pictures/bNN-cable-misprint*.png are kept to look at; a
re-run counts them and does not draw them again). `drama clips` moves an AI-printed shot
(camera and light only, the letters must not move) and reads the print again from the clip; a clip whose print
changed is refused. The reel plays it full-frame under the "2.5 mm · SS 316" lettering (`block.picture`,
`block.clip`).

## The voice (what makes it sound like people, measured on the five reels)
- **Pace**: 5.5–9 letters a second on feeling lines; only the brand tag is fast (12–15). Our old narrator reads 9–10.
- **Pitch moves** 10–15 semitones inside a line, and every line sits at its own pitch (2–4 st line to line): a call
  is high and loud ("મીરા, બેટા!" 230–270 Hz for a man), a memory is low and slow (140 Hz, 5.6 letters/s), the heart
  line drops low and soft ("નિરાંત… મારા તરફથી" 109–114 Hz, quieter).
- **Pauses** of 0.4–0.8 s split a line before the key word: "उसके ऊपर छपा नाम … Top Grills", "સાત રંગોનું એક જ
  સરનામું … મારું ઘર". A breath of silence before the reveal is the most-used trick.
- **Feelings change every line or two**: wonder → a small laugh → fondness → matter-of-fact → proud reveal → assured
  proof → tender close (prism reel); teasing surprise → calm confidence → warm pride → a direct question to the viewer
  (gift box); worried call → nostalgic memory → doubt → the mother's serious question → relief → joyful call (kite).
- **Two or three people** talk to each other (sister/brother, father/mother); the second voice answers the first.
- The voice sits 12–13 dB over the music; the music comes up 3–5 dB in the gaps.
- Language: Gujarati or Hindi voice; the on-screen words can be Gujarati even under a Hindi voice (the prism reel).

How the factory gets this from ElevenLabs: every line is **acted on its own** with `eleven_v3` at stability 0
("creative") and an emotion tag at the start of the line (`[worried]`, `[teasing]`, `[whispers]`, `[laughs]`,
`[proud]`, `[relieved]`, `[softly, content]`), then the takes are joined with the written pauses, so each line gets
exactly its feeling and pause. `eleven_v4` ignores tags and reads flat: never for a drama. Then the factory
**listens**: pitch, range and pace of every line against the reference numbers (`voice/acting.json`), and every line
is transcribed and compared with what was written; a line not heard as written (v3 sometimes garbles a line under a
heavy tag) gets a new take automatically, once (`voice/heard.json`).

Voices (ElevenLabs, our account; the cast names a voice id per role): men: Ravi Bhai `WpKsBgE0IsxYU0Nt3HiW`
(Gujarati, lively), Chinmay `3L29IUUN61xcyvsKscMy` (Gujarati, deep: good for the brand tag), Raju
`8re6K5bW5keUyIP58qVH` (Hinglish); women: Hetalben `1wX3DrX9Q7x2fkeiljyg` (Gujarati, young, warm), Rinkal
`EeS3BjuyIhHYwSmblUu8` (Gujarati). No child voice yet: a child is seen, not heard.

## The look and the new motion graphics (`"block"` on a beat)
- **Captions are the condensed line, two tiers**: a small white lead line, then the gold punch (bold) when it is
  said: `"caption": { "a": "નજારો પણ રહે...", "b": "ને નિરાંત પણ." }`. Low third by default; `"at": "top"` or `"mid"`
  when the low third would cover a face (faces are never covered: look at the stills).
- **`cables`**: the grill drawn over a view: thin light-grey cables fall in one by one between two slim tracks, then a
  light sheen runs across ("the view stays, the grill appears"). Also a transition: `"transition": "cables"`.
- **`cable-print`**: the macro of the printed cable on navy with soft gold bokeh and a faint prism light: the twisted
  strands, the dotted print running along it, "2.5 mm / SS 316" in serif (from facts.json).
- **`gap`**: evenly spaced cables, a gold measure appears in every gap left to right, a glow runs across: "equal gap".
- **`quote`**: the written quotation on a desk in window light; rows write in (cable SS 316, thickness 2.5 mm,
  warranty written; or your own `rows`, facts only).
- **`warranty`**: navy card, one gold ring draws itself around the cable's 7 years (always from facts.json: the AI never
  writes the years), labels, the phone, "limited warranty, conditions apply".
- **`polaroid`**: the picture shrinks into a tilted polaroid on a beige table with a handwritten line ("નિરાંત, મારા
  તરફથી."): a memory, a gift.
- The small lion badge in the top-right corner all through (`"bug": "logo"`, or `"wordmark"`, or `"none"`).
- Transitions: `focus` (first shot), `zoom` (through the picture into the next), `cables`, `fade`, `flash`, `white`
  (into the end card or a happy payoff), `cut`. `"leak": true` adds a warm light leak.
- **End card**: navy, the logo blurs in with a light sweep, tagline, gold rule, the ask (gold), phone, website,
  Instagram (facts.json).

## Living pictures (owner, 17 Dec 2026: "factory should create motion graphics instead of just images")
Nothing sits still. The people and homes stay real-looking; the code makes them move:
- **Depth (automatic)**: `drama layers` (it runs by itself before stills and render) cuts every picture with a clear
  subject into the person or object and a filled background (scripts/drama_layers.py, BiRefNet, about 10 s a picture
  on CPU, cached in pictures/layers/). The subject drifts 1.7× faster than the room, so the camera feels like it moves
  through it (2.5D parallax). `"depth": false` on a beat keeps it flat. No tools/ai-venv: the pictures stay flat.
- **`"behind": "ખુશ"`**: one big word behind the person (the words-behind-person edit). It goes where the picture is
  free of them, below the logo, sized so the whole word reads; only its edge may tuck behind them. One short word.
- **`"fx"`**: `"rays"` (slow-turning sun rays; `"light": [x, y]` says where the light comes from, 0–1, may sit just
  outside the picture), `"dust"` (glowing motes drifting up in the sun), `"steam"` (from a cup: `"steam": [x, y]`
  where the cup is). Rays and dust float behind the person, never as a speck on a face. Dust comes by itself when the
  prompt says sun / golden / morning / window light; rays when it says rays / streaming / sunbeam.
- A drawer sometimes pads a picture with a flat band (a beige floor over the bottom fifth): `drama layers` cuts it away
  and keeps the drawn one in pictures/orig/. A band over 40 % says "draw it again".
- `drama stills` also keeps `stills/draft.mp4`: living pictures only show in motion, so watch it.
- **Motion like the references (owner, 17 Dec 2026: the first two dramas were "like 5/10")**: the five references are AI
  video and measured a middle frame change of 1.5–5.7 with 37–84 % strong-motion frames; our first dramas measured
  0.8–1.3 and 20–26 %. Without Flow credits, code closes the gap:
  - steady camera moves (no slow-down at the ends), about twice as big as before;
  - with depth layers, the room drifts against the person (a camera circling them);
  - a hard cut to a close-up on the person on each new spoken line (on a long single line, halfway through);
  - drifting gold lights behind every navy card, a slow 3D turn on the gap and warranty cards;
  - the polaroid keeps swaying after it lands.
  `drama render` measures the finished reel (motion.json) the same way. Under the stillest reference (median 1.4,
  35 % strong) the reel is **invalid, not ready**: add moves, cuts, words and light, then render again.
- **A word on every shot, as in the references**: `"behind"` on a beat with a person (a big 3D word that swings in and
  stays put through the close-up cut); `"title"` on an object or a view (like the references' "પહેલી ભેટ" and "પીળી
  પતંગ": one short white title, a gold rule with a dot, TOP GRILLS under it; it takes the gold punch's place).
  `drama check` warns when a picture beat has neither.

## Clips by Astra (owner, 17 Dec 2026: "factory should make them in astra")
The five references are moving film; animated stills stayed "like 5/10". So every picture beat becomes a moving
clip made by **the AI chosen in the dashboard's AI engine**, no other (owner, 17 Dec 2026). On Codex that is **Astra**
(model `gpt-6.3-astra`, the owner's ChatGPT plan) unless the engine names another model:
```
node factory/run.mjs drama clips <id>              # every picture beat without a clip (minutes per shot)
node factory/run.mjs drama clips <id> --beat=3     # one shot; --redo makes it again
```
- Astra gets the drawn picture and a brief (`clips/bNN.brief.md`): a film shot, things IN the scene move (hands, hair,
  leaves, light, steam, kites) and the camera moves; faces kept exactly; the grill's cables sharp and straight; no
  text, logo or sound; exact length, 1080x1920, 30 fps. It may use its image tool, Python (BiRefNet), Blender, ffmpeg.
  How it made each one is saved in `clips/bNN.how.txt`.
- The factory refuses a clip that is missing, too short, not 9:16 or as still as a photo; a refused beat keeps its
  picture (living picture). A clip that works goes into the beat as `"clip"`; the picture stays for a redo.
- On a clip beat a `"behind"` word becomes the shot's title (a filmed person has no cut-out layer); captions, titles,
  the cards, the voices and the end card are added by the factory as before. Settings: `dramaClips.model`,
  `dramaClips.timeoutMinutes` (30).
- Look at every clip (start, middle, end) before the render: faces, hands, cables.

## A phone chat beat (18 Dec 2026, factory/CHAT.md)
A beat can be a phone chat instead of a picture: `"chat": { "messages": [...], "chat": {...}, "lock": {...} }` (the
spec in factory/CHAT.md; a file path relative to the reel works too). `render` and `stills` draw it as a clip as long as
the beat the voice gives it (`clips/bNN-chat-<hash>.mp4`, redrawn only when the chat changes; `node scripts/drama.mjs
chats <dir>` does it alone). The chat is not graded or vignetted (it is a phone screen), the caption moves to the top
(the composer is at the bottom), and its own sounds (a click per letter typed, the send, the pop, the ding) go into the
mix from the moment the clip plays. No `"behind"` word on a chat beat. Use it where a message IS the story: the
neighbour texting the question, the family group, the site-visit booking. Facts as everywhere: facts.json only.

## The grill going together: a film beat (18 Dec 2026, factory/house/films.json)
A beat can show the owner-approved Blender close-up of the grill being assembled instead of a picture:
`"film": "grill-assembly-dusk", "in": 5.6`. `"in"` is where in the 13.3 s film the beat starts. Its moments:
- 0–2.6: the top track rises to the ceiling and the screws drive in.
- 2.63–5.5: the cables drop one by one to the ledge.
- 5.53–8.17: macro up the printed cable "TopGrills 2.5 MM SS Wire 316", then a pluck that rings taut.
- 8.2–10.17: the cross cable zips across and the T-clips close.
- 10.2–13.33: pull back to the finished grill.

`render` and `stills` cut the beat's own stretch (as long as the voice gives the beat) into `clips/film-…mp4`. It is
graded on its own frames like any clip, and the film's foley (drill, ticks, a steel twang, clicks) plays under the voice
at `"filmSound"` (default 0.6, 0 = off). `node scripts/drama.mjs films <dir>` does the cutting alone. A drama takes the
dusk film only: the sunlit `grill-assembly` graded down to the dramas' light turned the light-grey cables black, so the
check refuses it. The beat must not run past the film's end, and it carries no picture, prompt, clip, chat or block. A
`"behind"` word shows as the title (a film has no cut-out layer). Use it where the story says "this is how it goes in"
or "just a 2.5 mm wire": the pluck at about 7.1 s lands on that line.

## The sound
A piano / strings score under the voice (`"music"`, else the least-used track of the `cinematic` family, music pack 4),
ducked under every line (sidechain) and up in the gaps; `"music": "drop"` on a beat takes it to almost nothing (the
mother's serious question), `"music": "swell"` lifts it (the payoff, the end card); a shimmer on `cables`, a whoosh on
`zoom`, a hit on `flash`, a shine on the logo; -14 LUFS.

## What we do NOT copy (facts follow topgrills.in: owner, 16 Dec 2026, "Follow the website")
`drama check` refuses each of these; the reference reels said them:
- "E35 nylon coating": a coating code the website does not publish.
- A steel test sheet with percentages (Cr 16.24 %, Ni 10.32 %, Mo 2.41 %, "T 175"): only facts.json numbers
  (2–3 % molybdenum, written as words).
- "પચીસ વર્ષ પછી પણ…" (25 years later, the same tune): reads as a lifespan promise; the website promises none.
- "Made in India": not on the website.
- Load numbers, "100 %", "child-proof", any warranty other than 7 years on the cable (no track, hardware or installation warranty: owner, 18 Dec 2026), the banned words of facts.json.
- "Extra safety for children" is said carefully: a family feels at peace; never a promise that a child is safe.

## Making one (every step is a command; any AI)
```
node factory/run.mjs drama-new --topic <topic id>          # → factory/reels/<date>-drama-<topic>, status needs-drama
# write factory/reels/<id>/drama.json (below) + script.md (## Caption, ## Hashtags, ## YouTube title, ## YouTube tags, ## Alt text)
node factory/run.mjs drama check  <id>    # the formula, the acting directions, facts, length, fresh words
node factory/run.mjs drama draw   <id>    # beats with "prompt": drawn by the AI chosen in the dashboard, no other
node factory/run.mjs drama clips  <id>    # Astra turns every picture into a moving shot (Clips by Astra)
node factory/run.mjs drama voice  <id>    # acts every line, joins, listens; read actingNotes + misheard and fix
node factory/run.mjs drama stills <id>    # depth layers, then one still per beat + draft.mp4 in stills/: LOOK at every one (faces, captions, text, the word behind)
node factory/run.mjs drama render <id>    # → drama.mp4 → master.mp4 → instagram.mp4, youtube.mp4, post.md, ready
# outside a reel folder (a test): node scripts/drama.mjs check|layers|voice|stills|render <folder>
```
Pictures: a beat with `"prompt"` is drawn by the AI chosen in the dashboard's AI engine, and only by it, with the drama
look and, with `"grill": true`, our real material photo attached. When the running AI cannot draw and those are out,
use the owner's photos, Flow clips (`"clip"`), Blender renders (factory/blender) or a code-drawn block. People: premium
modern homes, never looking into the lens (premium-cast rules).

## drama.json
```jsonc
{
  "title": "…", "lang": "gujarati",               // voice language: gujarati | hindi | hinglish (captionLang: words on screen)
  "concept": { "object": "a yellow kite", "virtue": "freedom", "hook": "…", "callback": "અંદર આવ → બહાર આવ",
               "bridge": "…" },                     // the spoken line where the object meets the grill (required)
  "cast": {
    "papa":  { "voice": "WpKsBgE0IsxYU0Nt3HiW", "name": "Ravi Bhai", "note": "father, 30s, warm, quick to worry" },
    "mummy": { "voice": "1wX3DrX9Q7x2fkeiljyg", "name": "Hetalben" },
    "brand": { "voice": "3L29IUUN61xcyvsKscMy", "name": "Chinmay", "announcer": true }   // says only the brand tag
  },
  "model": "eleven_v3", "stability": "creative",   // creative = most feeling (the references); natural = steadier
  "bug": "logo", "music": "audio/…mp3",            // optional
  "beats": [                                        // 6–14 beats; a beat lasts its lines + pauses + "hold" (0.8 s)
    { "picture": "pictures/b01.png" | "clip": "clips/x.mp4" | "film": "grill-assembly-dusk" (+ "in": 5.6) | "bg": "navy|cream|carbon|desk|beige", "prompt": "…",
      "move": "in|out|left|right|up|down|still", "transition": "focus|zoom|cables|fade|flash|white|cut",
      "say": [ { "who": "papa", "line": "[worried, calling out] બેટા... ગાડી ત્યાં નહીં!" },
               { "who": "mummy", "line": "[gently] …", "pause": 0.5 } ],          // pause = silence before the line
      "caption": { "a": "small white lead", "b": "gold punch", "at": "low|mid|top" },
      "block": { "type": "cables|cable-print|gap|quote|warranty|polaroid", … },  // quote: title, rows; polaroid: picture, note, scenePrompt (the table it lies on)
      "music": "drop|swell", "leak": true, "hold": 0.8, "tag": "ILLUSTRATIVE VIEW",
      "behind": "ખુશ", "title": "પહેલી ભેટ", "fx": ["rays", "dust", "steam"], "light": [0.1, 0], "steam": [0.6, 0.7], "depth": false }  // living pictures
  ],
  "end": { "ask": "ફ્રી સાઈટ વિઝિટ માટે કૉલ કરો", "tagline": "Premium Invisible Grills",
           "say": [ { "who": "brand", "line": "[warm] ટોપ ગ્રિલ્સ. પ્રીમિયમ ઇન્વિઝિબલ ગ્રિલ્સ." } ] }
}
```
Writing rules: one phrase per line (≤ 70 letters), an emotion tag on every acted line and at least 3 different
feelings, "..." or a `pause` before the reveal, the brand said by a character (read off the cable), captions ≤ 34
characters (gold line ≤ 26), fresh words every reel, the end ask on the card. A full worked example:
`factory/drama/example.drama.json` (the toy-car test, 17 Dec 2026).
