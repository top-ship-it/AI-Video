// Turns ElevenLabs "with timestamps" output (per-character timings)
// into per-word timings that the captions use.

export type Word = { text: string; start: number; end: number; key?: boolean };

export type ElevenLabsAlignment = {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
};

export function alignmentToWords(a: ElevenLabsAlignment): Word[] {
  const words: Word[] = [];
  let cur = "";
  let start = 0;
  let end = 0;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) words.push({ text: cur, start, end });
      cur = "";
      return;
    }
    if (!cur) start = a.character_start_times_seconds[i];
    cur += ch;
    end = a.character_end_times_seconds[i];
  });
  if (cur) words.push({ text: cur, start, end });
  // ElevenLabs audio tags like [excited] are not spoken: drop them from captions
  return words.filter((w) => !/^\[.*\]$/.test(w.text));
}

// Words wrapped in *stars* in the script are key words (shown in a different colour).
export function markKeyWords(words: Word[], keyWords: string[]): Word[] {
  const set = new Set(keyWords.map((k) => k.toLowerCase()));
  return words.map((w) => ({
    ...w,
    key: set.has(w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")),
  }));
}
