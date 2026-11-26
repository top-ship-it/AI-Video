import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../theme";
import { Expression, Mascot, MascotKind } from "./Mascots";

// A collage of mascots inside arch and circle tiles.
// Sits under every scene (the guide's signature look).

type Tile = { kind: MascotKind; shape: "arch" | "circle"; bg: string };

const TILES: Tile[] = [
  { kind: "lightbulb", shape: "circle", bg: COLORS.pale },
  { kind: "toaster", shape: "arch", bg: COLORS.lavender },
  { kind: "monitor", shape: "circle", bg: COLORS.pale },
];

export const MascotTiles: React.FC<{
  expressions?: Partial<Record<MascotKind, Expression>>;
  highlight?: MascotKind; // the mascot who is "talking" gets bigger
  top: number;
}> = ({ expressions = {}, highlight = "toaster", top }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <div
      style={{
        position: "absolute",
        top,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-end",
        gap: 28,
      }}
    >
      {TILES.map((t, i) => {
        const pop = spring({ frame: frame - i * 4, fps, config: { damping: 12 } });
        const isHost = t.kind === highlight;
        const w = isHost ? 330 : 250;
        const h = t.shape === "arch" ? w * 1.25 : w;
        const bob = Math.sin((frame + i * 20) / 12) * 6;
        const blink = (frame + i * 37) % 90 < 4;
        return (
          <div
            key={t.kind}
            style={{
              width: w,
              height: h,
              background: t.bg,
              border: `6px solid ${COLORS.ink}`,
              borderRadius: t.shape === "arch" ? `${w / 2}px ${w / 2}px 28px 28px` : "50%",
              overflow: "hidden",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              transform: `scale(${interpolate(pop, [0, 1], [0.4, 1])}) translateY(${bob}px)`,
              opacity: pop,
            }}
          >
            <Mascot
              kind={t.kind}
              expression={expressions[t.kind] ?? "happy"}
              size={w * 0.95}
              blink={blink}
              style={{ marginBottom: -w * 0.04 }}
            />
          </div>
        );
      })}
    </div>
  );
};
