# What the factory learned from the owner's five reels (16 Dec 2026 → 17 Dec 2026)

The owner sent five reels (WhatsApp, 16 Dec 2026) and asked the factory to learn "new motion graphics, new concept,
new style, new voice with emotions … with any AI". All five are Top Grills' own AI-made reels (lion logo, our phone).
Each was cut into shots, every shot's first frame is on a board in `references/`, the voices were separated from the
music (Demucs), transcribed (ElevenLabs Scribe, word times) and measured (pitch, range, pace, pauses, loudness).
The recipe built from this is `factory/DRAMA.md`; the numbers are in `style.json`.

| reel | length | cuts | voice | concept (object → grill quality) |
|---|---|---|---|---|
| r1 prism (`references/r1-prism.jpg`) | 30.2 s, 30 fps | 8 (0.26/s) | Hindi, one man | glass prism → clarity, "a rainbow without rain" |
| r2 music box (`r2-music-box.jpg`) | 32 s | 7 | Gujarati, one woman (~204 Hz) | wedding music box → precision, every pin in place |
| r3 gift view (`r3-gift-view.jpg`) | 16 s, 25 fps | 5 | none: music + words | "where is the grill?" → the view stays |
| r4 gift box (`r4-gift-box.jpg`) | 31.2 s | 6 | Gujarati, sister (315 Hz) + brother (184 Hz) | empty gift box → invisible, the gift is the balcony |
| r5 kite (`r5-kite.jpg`) | 60 s | 19 (0.32/s) | Gujarati, father (155 Hz), mother (286 Hz), deep announcer (104 Hz) | yellow kite → freedom; "come in" → "come out" |

## r1, prism (Hindi voice, Gujarati words on screen)
- Story: a glass prism splits morning light into a rainbow; "seen a rainbow without rain?" → a small laugh → the
  prism on the balcony at sunrise → "so when we chose the grill I looked at the cable" → the printed name, Top Grills
  (pause before the name) → equal gap, precise fitting at both ends → "seven colours, one address … my home" → the
  brand tag; cream card with a sunburst behind the logo.
- Voice: wonder → laugh → fondness → matter-of-fact → proud reveal → assured → tender. 6–8 letters/s, 0.5–0.8 s pause
  before "Top Grills" and before "my home".
- Motion: slow push-ins on every picture, a white flash into the reveal, the diagonal printed cable macro.
- Not copied: it says "E35 nylon coating" (not on the website).

## r2, music box (Gujarati woman)
- Story: macro of a wedding music box: "listen … our first wedding gift … every pin in its place makes the tune" →
  the same precision in the grill → "read the dots on the cable: Top Grills" → equal gap, tight fitting in both tracks
  → "even after 25 years the same tune, and the two of us" → brand tag; cream logo card.
- Voice: soft, close, almost whispered at the start (204 Hz, range 10–14 st a line); fond, then proud on the name.
- Not copied: "25 years later" reads as a lifespan promise (the website gives none).

## r3, gift view (music only, 16 s)
- Words carry it: "ગ્રીલ ક્યાં છે?" over an open view → the printed cable "આ રહી", 2.5 mm SS 316 → cables draw in
  over the view → "નજારો પણ. નિરાંત પણ." → a gift box "for my dear sister" → a polaroid of mother and daughter with
  a handwritten "નિરાંત, મારા તરફથી" → navy card with a satin ribbon, "free site visit", phone.
- New graphics: cables falling in one by one over a view; the polaroid on a table; handwritten note.

## r4, gift box (two voices that talk to each other)
- Story: the sister teases "an empty box for a housewarming gift?" → the brother: "look at the balcony" → "nothing
  is visible" → "that's its speciality" → open view, beauty, peace of mind with children around, fewer pigeons →
  "you decorated the home; peace of mind, from me" (his pitch drops to ~110 Hz, quieter) → a question to the viewer
  → contact.
- Voice: teasing surprise (315 Hz, fast) against calm confidence (184 Hz, slow); the heart line drops 5–6 st.
- Careful: "extra safety for kids" must stay a feeling (peace of mind), never a promise.

## r5, kite (60 s, three voices, the full formula)
- Story: "મીરા, બેટા, અંદર આવ" (worried call, high) → his own childhood kite memory (low, slow, 140 Hz, 5.6 letters/s)
  → "so we decided on an invisible grill" → two quotes, Top Grills slightly dearer → the mother: "anyone will fit a
  grill, but who comes when we need them?" (music drops to about -40 dB) → the answer is in the quotation (cable,
  warranty in writing; quote sheet on a desk) → rope macro gold → steel → a chemistry sheet → the warranty ring (7 years on the cable) →
  "Made in India" → laser measuring → a crayon drawing → callback "મીરા, બેટા, બહાર આવ … જો, તારી પીળી પતંગ"
  (music swells to about -15 dB) → the lion logo assembles → navy end card.
- Voice: worried → nostalgic → doubtful → serious question → relief → joyful. The announcer is a different, deep voice
  that only says the brand.
- Not copied: the chemistry percentages (Cr 16.24 %, Ni 10.32 %, Mo 2.41 %, "T 175") and "Made in India" are not on
  the website.

## Measured across all five (style.json)
- Pitch moves 10–15 semitones inside a line; line to line 2–4 st; a call is high, a memory low, the heart line lowest.
- Pace 5.5–9 letters a second on feeling lines (our old narrator reads 9–10); only the brand tag runs 12–15.
- A 0.4–0.8 s pause before the key word is the most-used trick.
- Voice sits 12–13 dB over the music (music ≈ -28.5 dB under the voice, -24/-26 dB alone). Finished reels: -13 to
  -16 LUFS. A shimmer or whoosh at most cuts.
- One picture per spoken phrase: a cut every 2.5–4 s (0.2–0.32 cuts a second); every picture moves slowly.
- Captions are the condensed line in two tiers: a small white lead, a bigger gold punch (bold) when it is said.
- Ending: the last line answers the first (callback), then the brand tag in a different voice, then a navy or
  cream card: logo, tagline, ask, phone, website.

## What the factory does now (17 Dec 2026)
`drama.json` (written by any AI) → `drama check` (formula, acting directions, website facts, fresh words, length) →
`drama voice` (every line acted alone with eleven_v3 + an emotion tag, joined with the written pauses, then measured
against the numbers above and transcribed; a line not heard as written is re-acted once) → `drama stills` → `drama
render` (HyperFrames: two-tier captions, `cables`, `cable-print`, `gap`, `quote`, `warranty`, `polaroid`, focus/zoom/
cables/white transitions, lion badge, navy end card; music ducked under the voice, dropped or swelled per beat,
-14 LUFS).

## The test (17 Dec 2026): a 52 s toy-car drama
`example.drama.json`: papa (Ravi Bhai) calls his daughter away from the balcony edge; the mother (Hetalben) asks how
to close the balcony without losing the view; the printed cable, equal gap, the written quotation and the 7-year cable
warranty; callback "ગાડી ત્યાં જ રમાડ!"; polaroid "બાલ્કની એની, નિરાંત મારી."; Chinmay says the brand.
Board (1 frame a second): `references/test-toycar-1fps.jpg`. Result: 13 lines acted, one line garbled by v3 on the
first take (heard as nonsense) and re-acted automatically; all lines then heard 0.86–1.0 as written; range 10 st,
5.2 letters/s; 52.1 s, 60 fps, -14.2 LUFS (first mix -15.7: a one-pass loudnorm undershoots, now two passes); no wrong claims; brand heard. ElevenLabs cost ≈ 820 characters.
Pictures were reused from an earlier reel's picture clips (no new drawing in the test).
