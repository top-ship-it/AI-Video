import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CAPTION, COLORS, FONT_FAMILY, SAFE } from "../theme";
import { Word } from "../lib/alignment";

// Word-synced captions: shows a short group of words; the word being spoken
// gets a navy pill, key words are indigo. Stays above the bottom 35%.

function groupWords(words: Word[], max: number): Word[][] {
  const groups: Word[][] = [];
  let g: Word[] = [];
  for (const w of words) {
    g.push(w);
    const endsSentence = /[.!?,]$/.test(w.text);
    if (g.length >= max || endsSentence) {
      groups.push(g);
      g = [];
    }
  }
  if (g.length) groups.push(g);
  return groups;
}

export const Captions: React.FC<{ words: Word[]; bottomOffset?: number }> = ({
  words,
  bottomOffset = SAFE.bottom + 40,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const groups = groupWords(words, CAPTION.maxWordsPerLine);
  const group = groups.find((g, i) => {
    const next = groups[i + 1];
    return t >= g[0].start && (next ? t < next[0].start : t <= g[g.length - 1].end + 0.6);
  });
  if (!group) return null;

  const groupStartFrame = Math.round(group[0].start * fps);
  const pop = spring({ frame: frame - groupStartFrame, fps, config: { damping: 14, mass: 0.6 } });

  return (
    <div
      style={{
        position: "absolute",
        left: SAFE.side,
        right: SAFE.side,
        bottom: bottomOffset,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: "10px 18px",
        transform: `scale(${0.85 + 0.15 * pop})`,
        fontFamily: FONT_FAMILY,
        fontSize: CAPTION.fontSize,
        fontWeight: CAPTION.fontWeight,
        lineHeight: 1.15,
        textTransform: "uppercase",
      }}
    >
      {group.map((w, i) => {
        // Only ONE word is active: the latest word that has started (until shortly after it ends)
        const next = group[i + 1];
        const active = t >= w.start && (next ? t < next.start : t < w.end + 0.3);
        return (
          <span
            key={i}
            style={{
              padding: "4px 18px",
              borderRadius: 18,
              background: active ? CAPTION.activeBg : "transparent",
              color: active ? CAPTION.activeColor : w.key ? CAPTION.keyWordColor : CAPTION.color,
              boxShadow: active ? `0 8px 0 ${COLORS.indigo}` : "none",
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};
