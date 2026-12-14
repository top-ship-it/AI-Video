// Hook types. Besides the narrator hooks (one voice tells the viewer something), the factory has four SCENE hooks
// (owner, 14 Dec 2026, after the reels ChatGPT Astra made): the reel opens on a small moment between people, the
// viewer plays along, and the proof follows a few seconds later.
//   bet        "શરત લગાવીએ? જે હારે એ ચા બનાવે."      a small bet between two people about the grill
//   quiz       "ગ્રીલ કઈ બાલ્કનીમાં છે? A કે B?"       the viewer answers by looking; payoff "બંનેમાં!"
//   dialogue   "TV બંધ કર. Show શરૂ થઈ ગયો."          two voices mid-conversation, the balcony is the answer
//   child-line "પપ્પા, પેલો લાલવાળો!"                 a child's excited line, the parent tells the rest
// They still follow the brand rules: the brand name said clearly once, the proof (a number from facts.json) by
// PROOF_BY_S, no banned words even as slang ("સો ટકા B" = "definitely B" is still સો ટકા), a comment question to close.

export const NARRATOR_HOOKS = ["question", "myth", "number", "stop-scroll", "list", "story"];

export const SCENE_HOOKS = {
  bet: {
    name: "Bet",
    voices: "one or two",
    line1: "two people make a small, friendly bet about the grill in the first line (who makes the tea, who pays for dinner)",
    then: "the challenge the viewer can play too (which balcony has the grill? can you see it?), the answer by ~6 s, the proof number by 10 s; the loser pays the bet off warmly near the end",
    screen: "show the bet as a big hook text and the two choices (A / B) on screen while they are said",
    example: { gujarati: "[voice A][playful] શરત લગાવીએ? જે હારે એ *ચા* બનાવે.", hinglish: "[voice A][playful] Shart lagayein? Jo haare woh *chai* banayega." },
  },
  quiz: {
    name: "Quiz",
    voices: "one or two",
    line1: "a question the viewer answers by looking at the screen, with two choices",
    then: "the surprising answer by ~6 s (\"both!\": the grill is there, you just can't see it), the proof number by 10 s, the close asks viewers to comment the answer they picked",
    screen: "the two choices labelled big (A / B) from the first frame, a tick on the right one when the answer is said",
    example: { gujarati: "[curious] ગ્રીલ કઈ *બાલ્કનીમાં* છે? A કે B?", hinglish: "[curious] Grill kaunsi *balcony* mein hai? A ya B?" },
  },
  dialogue: {
    name: "Dialogue",
    voices: "two ([voice A] and [voice B])",
    line1: "a line from the middle of a conversation with a tiny conflict (\"switch the TV off\", \"where are you going?\"), never a greeting",
    then: "the second voice answers, the balcony is the answer; the brand and the proof number come by 10 s (said by voice A); the conversation closes on a warm line and a comment question",
    screen: "who speaks is clear from the picture (cut to the person who talks); captions follow both voices",
    example: { gujarati: "[voice A][annoyed] TV બંધ કર! *Show* શરૂ થઈ ગયો.\n[voice B][puzzled] TV બંધ? તો show ક્યાં જોઈશું?", hinglish: "[voice A][annoyed] TV band karo! *Show* shuru ho gaya.\n[voice B][puzzled] TV band? Toh show kahan dekhenge?" },
  },
  "child-line": {
    name: "Child's line",
    voices: "two ([voice child] for the child's line, [voice A] for the parent)",
    line1: "a child's short, excited line about something they see from the balcony (a kite, a bird, the rain)",
    then: "the parent tells the rest as a memory (why they wanted the view AND the child safe), the brand and the proof number by 10 s, the child's voice may come back once at the end",
    screen: "the child is always on the room side, never leaning, climbing or at an open edge (FLOW.md)",
    example: { gujarati: "[voice child][excited] પપ્પા, પેલો *લાલવાળો!*\n[voice A][warmly] નવા ઘરની બાલ્કનીમાંથી આખું અમદાવાદ દેખાય.", hinglish: "[voice child][excited] Papa, woh *laal wala!*\n[voice A][warmly] Naye ghar ki balcony se poora shehar dikhta hai." },
  },
};

export const HOOK_TYPES = [...NARRATOR_HOOKS, ...Object.keys(SCENE_HOOKS)];
/** A scene hook may open without a number, but its proof (a number) must be said by this second. */
export const PROOF_BY_S = 10;
export const isSceneHook = (h) => Object.hasOwn(SCENE_HOOKS, String(h ?? ""));

/** "[voice B] text" → who says the line. Lines without a tag keep the speaker of the line before (first: "a"). */
export const SPEAKER_TAG = /^\s*\[voice\s+([a-z0-9-]+)\]\s*/i;
export function speakers(lines) {
  let cur = "a";
  return lines.map((l) => { const m = String(l).match(SPEAKER_TAG); if (m) cur = m[1].toLowerCase(); return { speaker: cur, text: String(l).replace(SPEAKER_TAG, "") }; });
}

/** The brief's part for a scene hook (empty for a narrator hook). */
export function hookBriefBlock(hook, language = "hinglish") {
  const h = SCENE_HOOKS[hook];
  if (!h) return "";
  const ex = h.example[language] ?? h.example.hinglish;
  return `
## Hook type: ${h.name} (a scene hook)
The reel opens on a small moment between people instead of a narrator (owner, 14 Dec 2026). Voices: ${h.voices}.
- **Line 1:** ${h.line1}.
- **Then:** ${h.then}.
- **On screen:** ${h.screen}.
- Example opening:
\`\`\`
${ex}
\`\`\`
- **Proof by ${PROOF_BY_S} s:** this hook may open without a number, but a confirmed number (facts.json) must be said
  within the first ${PROOF_BY_S} s, or the score drops the hook.
- **Two voices:** start a line with \`[voice B]\` (or \`[voice child]\`) for the second person; lines without a tag keep
  the speaker before them; \`[voice A]\` switches back. Put the second voice's id in spec.json \`"voice2"\` (a voice
  from the library that fits: a woman / man / child). The main voice (A) says the brand name, in full and clearly,
  once: "Top Grills" / "ટોપ ગ્રીલ્સ" (Astra's reels said it so softly that speech-to-text heard "Top Grace").
- Never a banned word, not even as slang ("સો ટકા B" for "definitely B" is still banned). Close as always: one comment
  question + a save / send ask.
`;
}
