# Phone chat shots, typing sounds and music cut to the hits

Learned from a "launch film build spec" PDF the owner shared (18 Dec 2026): a 34 s launch film made entirely in code,
mostly a group chat on a phone, cut to music. Three of its tools are now in the factory. We never copy that film
(its brand, copy, frames or sounds); we use its methods for Top Grills.

## 1. Phone chat shot: `scripts/chat_phone.mjs`

A chat on a phone drawn in code: an optional lock-screen notification, then a group or 1:1 chat. Bubbles pop in on a
spring, the list scrolls so the newest bubble sits just above the composer, your own messages type into the composer
letter by letter and are sent, and a camera moves in and out. Gujarati, English and emoji all work (Inter + Anek
Gujarati). People are initials in colour circles: no faces. The Top Grills avatar is the "TG" mark.

```
node scripts/chat_phone.mjs factory/chat/sample-family.json --stills 1,4.6,9.8   # check stills first
node scripts/chat_phone.mjs factory/chat/sample-family.json --sheet               # 12 s in about 20 s
node scripts/chat_phone.mjs <chat.json> --music <cut.wav>                         # with music (section 3)
```

Output: `<name>.mp4` (1080x1920, 30 fps, chat sounds on the audio track), `<name>.events.json` (every sound's time),
and with `--sheet` a contact sheet: one frame every 0.5 s with the time and frame number under each.

The spec (`factory/chat/sample-family.json` is a full example):
- `people` (name → colour), `brand` (the Top Grills avatar), `chat` (title, members, a date label, the placeholder).
- `lock`: `{ at, until, clock, date, from, text }`: the notification drops in at `at` (with a ding); the chat
  starts at `until`.
- `messages`: `{ at, from, text }` for messages that arrive, `{ at, me: true, text, type: 1.7 }` for your own: it
  types for `type` seconds (default one letter every 2 frames) and is sent at `at`.
- `camera`: keys `{ t, scale, x, y }`, eased in and out between keys. Scale 1.2 is the largest that still shows both
  sides of the phone in a 1080-wide frame (your gold bubbles sit at the right edge); `y` about -190 puts the
  composer near the bottom. The empty top of the frame is where the reel's hook or caption goes.
- `viewTop`: phone pixels from the top of the screen where messages scroll out of view, fading softly (default 124,
  under the chat header). With the reels' living camera, 360 keeps every bubble below a caption in the frame's top third.

**In a drama or film reel** a beat takes `"chat": { ...this spec... }` instead of a picture (see DRAMA.md / FILM.md):
`render` and `stills` make the clip as long as the beat (`scripts/chat_shot.mjs`: Top Grills defaults, and, when no camera is given,
the living camera with `viewTop` 360, redrawn only when the chat changes), keep it sharp and ungraded, and lay its
sounds into the reel's mix. Message times are seconds from the start of the beat.

**The living camera** (`liveCamera` in chat_shot.mjs; the owner's motion rule for dramas, 17 Dec 2026: a reel must
move like the reference reels, median frame change 1.4 or more, and a chat that holds still measures 0.2-0.4): the
phone's bottom (the composer) stays put and the phone never slides out sideways, so both sides' bubbles stay whole.
It pushes in (scale 1.27) as each message lands, drifts out (1.10, a little to one side) after it, and fills every
gap longer than ~1.3 s with legs of about 1.1 s (slower legs left a whole chat reel at 0.8).
It also sets `"cameraEase": "sine"` (gentler stops than the default cubic ease, whose flat ends left a third of each leg
still) and `"sway": { "x": 22, "period": 2.7 }`, a slow sideways float on top of the keys, so the shot never stops. Give your own `camera`
only for a special shot (the lock screen): then nothing moves unless your keys say so.

Use it as **one shot inside a clip, film or drama reel** (a family chat, a customer asking the price, the site-visit
booking), never as a whole reel on its own: template-only reels are retired (owner, 14 Dec 2026). Only facts from
`brand/facts.json` go into the chat text, like everywhere else.

## 2. Typing sounds: `scripts/chat_sfx.py`

`chat_phone.mjs` calls it by itself. Every letter that appears gets a key click at exactly that frame (4 clicks in
rotation, pitch ±3 %, level ±2 dB, fixed seed, high-passed at 800 Hz); a send click with a small shimmer; a soft pop
when a message arrives; a two-note ding for the notification. All of them are made from numbers in the script, so
there is no licence to check. Its rule, kept from the spec: **sounds only for things you see happen**, no whooshes on
every cut and no risers.

## 3. Music cut to the hits: `scripts/hit_cut.py`

Cuts a track so that a strong downbeat lands exactly on each moment you name (the cut to the chat, the reveal, the
big line), with a silent gap if you want one before a drop:

```
python scripts/hit_cut.py audio/mixkit/music2/34-raising-me-higher.mp3 out/cut.wav \
       --hits 0,2.0,6.8,11.7 --dur 12.5 --silence 1.85-2.0 --big 6.8
```

It finds the tempo and the bar downbeats, then places one piece of the song per hit: the music continues from where
it stopped when it can, `--big` gets the strongest bar in the song, the last piece is the song's own ending
(`--ending tail`, the default, unless the song ends in a fade-out) or its strongest bar (`--ending strong`).
6 ms fade-in and 20 ms fade-out on every piece, -14 LUFS / -1 dBTP, 48 kHz stereo. It prints which second of the
song went where and writes the same table to `<out>.json`. Only music we have the rights to (the Mixkit packs).

## 4. Working rules from the spec, for any code-drawn shot

- **Every frame is a pure function of time**: `renderAt(t)` draws frame t with no CSS animations, timers or
  unseeded randomness, so a re-render gives the same frames and a sound can be timed to a frame.
- **Sounds come from the picture's own timings** (the letters ↔ clicks rule), never placed by ear.
- **Check stills before the full render**, then a 0.5 s contact sheet with frame numbers, set next to the
  reference's sheet when there is one; fix every frame that differs in place, size, timing or text.
- **Rights**: a reference film is for timing and method only. Never its frames, logo, music or sounds.
