# Clip edits: the owner's own footage, cut like a real editor

The owner uploads 2–40 video clips in the dashboard (**Reels → Edit my clips**) with a note, a style (music only /
music + text / voice-over + music), a length and optionally a music track. Or from the command line:

```
node factory/run.mjs clips-new --from <folder of clips> --title "Install day" --note "..." --mode music --length 15-30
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
| export | the usual exports: logo in the corner (hidden on the outro), instagram.mp4, youtube.mp4, poster, post.md |

## edit.json

```json
{
  "mode": "music",                       // music | text | voice | voice+music
  "music": "audio/mixkit/trap-electro-vibes.mp3",   // from factory/music/library.json
  "musicStart": 0, "musicDb": -9,        // optional
  "beatSync": true, "cutEvery": "2",     // cuts snap to the beat; "half" | "1" | "2" beats
  "keepAudio": 0.2,                      // the clips' own sound under the music (0–1), per shot too
  "captions": "bold-stroke",             // voice edits: bold-stroke | clean | boxed | giant | word | none
                                         // word = ONE small white word at chest height (the pro look; use it with
                                         // lockups below; "captionY": 0.56 moves it). Words a lockup shows are skipped.
  "numbers": [{ "say": "baarah", "show": "12" }],
  "length": [15, 30],
  "hook": { "text": "Shoot day", "until": 1.5 },
  "grade": "natural",                    // default grade
  "shots": [
    {
      "clip": "clips/01-6504.mov", "in": 0.5, "out": 2.0,   // seconds in the clip (see the sheets)
      "speed": 1,                        // 0.4–3 (60 fps clips slow down smoothly)
      "ramp": "slow-end",                // or "slow-start": an editor's speed ramp
      "move": "punch",                   // none | push | pull | punch | drift-left | drift-right | beat | shake
      "grade": "cinematic",              // natural warm cool vivid cinematic golden dramatic muted fresh sunset mono noir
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

Sound is designed automatically: music (ducked under a voice), the voice with the mic polish, the clips' own sound,
a sound on each transition (whoosh, impact on a flash …), a hit and sub on the hook, the `big` moment layers, `sfx`
per shot, a shine on the outro; everything normalised to -14 LUFS.
