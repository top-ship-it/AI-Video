# How Top Grills Gujarati voiceovers are written

Learned from the owner's 46 Gujarati voiceovers (`scripts/*.txt`, audio in `audio/*.mp3`, made with ElevenLabs
eleven_v4). Write new Gujarati reels the same way. Read 2–3 examples close to your topic before writing.

## Shape (4–5 short paragraphs = 4–5 lines in `## Voice`, 75–95 words, 30–46 s)
1. **Hook from Gujarati family life** (1–2 sentences), one of:
   - a home moment: "રસોઈમાં ગેસ પર દૂધ મૂક્યું છે, પણ કાન તો બાળકના અવાજ પર જ છે."
   - a question to the viewer: "તમે કયા માળે રહો છો?", "પઝેશન મળ્યું?"
   - an objection in the customer's own words: "અમે તો બીજા માળે રહીએ છીએ, અમારે ગ્રીલની શું જરૂર?"
   - a festival or season: ઉત્તરાયણ ("કાઈપો છે!"), હોળી, દિવાળી, ચોમાસું, વેકેશન, રથયાત્રા
   - a "what if" shock: "જો હાઈ-રાઈઝ ફ્લેટમાં અચાનક આગ લાગી જાય..."
   - a playful quiz or POV: "એક સવાલ!", "તમે અઢારમા માળે રહો છો."
2. **The worry**, felt and not lectured: the child, the parents, the pigeons, the fall. Use "..." before the turn.
3. **The answer, always with the same name:** "ટોપ ગ્રીલ્સની પ્રીમિયમ ઈન્વિઝિબલ ગ્રીલ", plus 2–3 facts
   (only facts from `factory/brand/facts.json`), numbers written as Gujarati words.
4. **The payoff picture**: what life looks like now ("બાળકો હીંચકે ઝૂલે, દાદા-દાદી છાપું વાંચે...").
5. **Call to action with a comment keyword** (one English word in CAPITALS that matches the topic):
   "કોમેન્ટમાં SAFE લખો, અને ફ્રી સાઈટ વિઝિટ બુક કરો!" (most common), or "...કોમેન્ટમાં MAA લખો!",
   or "આ વિડિયો ... સુધી પહોંચાડો". Past keywords: SAFE, TEST, BIRD, FLAT, KITE, HICHKO, PARENTS, OPEN,
   WINDOW, CHECK, RENT, PEACE, GUESS, BABY, SHIFT, FLOOR, PARTY, HOLI, DIWALI, RAIN, YOGA, GARDEN … pick a new one.

## Facts: use only these (owner, 4 Dec 2026)
Confirmed: **ચારસો ત્રીસ kgf per line**, **સાત વર્ષની વોરંટી**, **બે ઇંચનો ગેપ** between the cables (a child's head
cannot pass), plus the other facts in `factory/brand/facts.json` (ત્રણસો સોળ મરીન-ગ્રેડ સ્ટીલ, બે પોઈન્ટ પાંચ mm cable).
Many of the owner's recordings also say things that are NOT confirmed. Copy their style, never these claims:
"ચારસો કિલો" (it is ચારસો ત્રીસ kgf), "દસ વર્ષની વોરંટી" (it is સાત), "દસ સેકન્ડમાં કપાઈ", "નાયલોન કોટિંગ", "સો ટકા".
They are in the banned words, so a script that says them is stopped.

## Language
- Gujarati script only. Everyday Gujarati, like a neighbour talking, not a brochure.
- English home words stay English but are written in Gujarati script: ફ્લેટ, બાલ્કની, પઝેશન, ઈન્ટિરિયર,
  સાઈટ વિઝિટ, પ્રીમિયમ, સેફ્ટી, વર્ક ફ્રોમ હોમ. Only the comment keyword is in Latin capitals.
- Numbers as Gujarati words: ચારસો ત્રીસ, ત્રણસો સોળ, બે પોઈન્ટ પાંચ, સાત વર્ષ, બારમા માળે. Add each to
  spec.json `numbers` (`{ "say": "ચારસો ત્રીસ", "show": "430" }`) so captions show digits.
- Places and culture are welcome (owner, 4 Dec 2026): ગુજરાતી ઘર, અમદાવાદ, પોળ, હીંચકો, ઉત્તરાયણ.
  Comparing with old iron grills is allowed. Never the office street address.

## Delivery tags (ElevenLabs v3 / v4 perform them; they are not spoken)
- Every paragraph starts with 1–2 tags; 6–9 tags per reel; the feeling changes through the reel.
- Typical arc: hook `[curious][energetic]` / `[soft][emotional]` / `[urgent][serious]` / `[playful][curious]` →
  worry `[concerned]` / `[serious]` / `[empathetic]` → answer `[confident][reassuring]` → payoff `[warm]` /
  `[soft][happy]` → CTA `[upbeat][clear]`.
- Most used: [upbeat][clear] (CTA), [confident][reassuring] (the answer), [conversational], [concerned], [warm].

## Key words for captions
Star 6–10 words: the hook word, the worry, ટોપ ગ્રીલ્સ, each number, the payoff word and the comment keyword.
They become the big cyan words of the `keyword-stack` captions.
