import React from "react";
import { COLORS } from "../theme";

// Original flat-vector mascots. Each one has a head object + a navy suit.
// Toaster = main host (hook + explainer scenes)
// Lightbulb = ideas, tips, "yaad rakhiye" scenes
// Monitor = analytics, tech, numbers

export type Expression = "happy" | "excited" | "thinking" | "surprised" | "wink";
export type MascotKind = "toaster" | "lightbulb" | "monitor";

const STROKE = COLORS.ink;
const SW = 5;

// ----- Face (eyes + mouth), drawn around (cx, cy) -----
const Face: React.FC<{ cx: number; cy: number; expression: Expression; blink?: boolean }> = ({
  cx,
  cy,
  expression,
  blink = false,
}) => {
  const eyeDX = 22;
  const eyeY = cy - 8;
  const eye = (x: number, closed: boolean) =>
    closed ? (
      <path d={`M ${x - 9} ${eyeY} Q ${x} ${eyeY + 7} ${x + 9} ${eyeY}`} stroke={STROKE} strokeWidth={SW} fill="none" strokeLinecap="round" />
    ) : (
      <circle cx={x} cy={eyeY} r={expression === "surprised" ? 9 : 7} fill={STROKE} />
    );

  let leftEye = eye(cx - eyeDX, blink);
  let rightEye = eye(cx + eyeDX, blink);
  let mouth: React.ReactNode;
  let extras: React.ReactNode = null;

  switch (expression) {
    case "happy":
      mouth = <path d={`M ${cx - 16} ${cy + 12} Q ${cx} ${cy + 28} ${cx + 16} ${cy + 12}`} stroke={STROKE} strokeWidth={SW} fill="none" strokeLinecap="round" />;
      break;
    case "excited":
      leftEye = <path d={`M ${cx - eyeDX - 9} ${eyeY + 4} Q ${cx - eyeDX} ${eyeY - 8} ${cx - eyeDX + 9} ${eyeY + 4}`} stroke={STROKE} strokeWidth={SW} fill="none" strokeLinecap="round" />;
      rightEye = <path d={`M ${cx + eyeDX - 9} ${eyeY + 4} Q ${cx + eyeDX} ${eyeY - 8} ${cx + eyeDX + 9} ${eyeY + 4}`} stroke={STROKE} strokeWidth={SW} fill="none" strokeLinecap="round" />;
      mouth = <path d={`M ${cx - 20} ${cy + 8} Q ${cx} ${cy + 40} ${cx + 20} ${cy + 8} Z`} fill={STROKE} />;
      extras = (
        <>
          <circle cx={cx - 38} cy={cy + 10} r={7} fill="#F2A7B5" opacity={0.8} />
          <circle cx={cx + 38} cy={cy + 10} r={7} fill="#F2A7B5" opacity={0.8} />
        </>
      );
      break;
    case "thinking":
      mouth = <path d={`M ${cx - 12} ${cy + 18} L ${cx + 14} ${cy + 14}`} stroke={STROKE} strokeWidth={SW} strokeLinecap="round" />;
      extras = <path d={`M ${cx + eyeDX - 10} ${eyeY - 18} L ${cx + eyeDX + 10} ${eyeY - 22}`} stroke={STROKE} strokeWidth={SW} strokeLinecap="round" />;
      break;
    case "surprised":
      mouth = <ellipse cx={cx} cy={cy + 20} rx={9} ry={12} fill={STROKE} />;
      break;
    case "wink":
      rightEye = <path d={`M ${cx + eyeDX - 9} ${eyeY} L ${cx + eyeDX + 9} ${eyeY}`} stroke={STROKE} strokeWidth={SW} strokeLinecap="round" />;
      mouth = <path d={`M ${cx - 16} ${cy + 12} Q ${cx + 4} ${cy + 30} ${cx + 18} ${cy + 8}`} stroke={STROKE} strokeWidth={SW} fill="none" strokeLinecap="round" />;
      break;
  }

  return (
    <g>
      {leftEye}
      {rightEye}
      {mouth}
      {extras}
    </g>
  );
};

// ----- Shared suit body (navy jacket, white shirt, tie) -----
const Suit: React.FC<{ tie: string }> = ({ tie }) => (
  <g>
    {/* jacket */}
    <path d="M 40 300 Q 40 205 100 195 L 200 195 Q 260 205 260 300 Z" fill={COLORS.ink} />
    {/* shirt */}
    <path d="M 125 195 L 175 195 L 150 260 Z" fill={COLORS.white} />
    {/* tie */}
    <path d="M 143 200 L 157 200 L 162 250 L 150 265 L 138 250 Z" fill={tie} />
    {/* lapels */}
    <path d="M 125 195 L 150 260 L 112 225 Z" fill={COLORS.indigo} />
    <path d="M 175 195 L 150 260 L 188 225 Z" fill={COLORS.indigo} />
  </g>
);

// ----- Heads -----
const ToasterHead: React.FC<{ expression: Expression; blink?: boolean }> = (p) => (
  <g>
    {/* toast slices */}
    <rect x={95} y={22} width={45} height={40} rx={12} fill="#E8B872" stroke={STROKE} strokeWidth={SW} />
    <rect x={160} y={28} width={45} height={34} rx={12} fill="#E8B872" stroke={STROKE} strokeWidth={SW} />
    {/* body */}
    <rect x={60} y={50} width={180} height={140} rx={34} fill={COLORS.lavender} stroke={STROKE} strokeWidth={SW} />
    {/* lever */}
    <rect x={238} y={95} width={18} height={10} rx={4} fill={STROKE} />
    <Face cx={150} cy={118} {...p} />
  </g>
);

const BulbHead: React.FC<{ expression: Expression; blink?: boolean }> = (p) => (
  <g>
    {/* glow rays */}
    {[-60, -30, 0, 30, 60].map((a) => (
      <line
        key={a}
        x1={150 + Math.sin((a * Math.PI) / 180) * 95}
        y1={95 - Math.cos((a * Math.PI) / 180) * 95}
        x2={150 + Math.sin((a * Math.PI) / 180) * 115}
        y2={95 - Math.cos((a * Math.PI) / 180) * 115}
        stroke={COLORS.indigo}
        strokeWidth={6}
        strokeLinecap="round"
      />
    ))}
    {/* glass */}
    <path d="M 150 10 C 215 10 235 70 215 115 C 200 145 185 150 185 170 L 115 170 C 115 150 100 145 85 115 C 65 70 85 10 150 10 Z" fill="#FFF3B8" stroke={STROKE} strokeWidth={SW} />
    {/* screw base */}
    <rect x={115} y={168} width={70} height={14} rx={4} fill={COLORS.pale} stroke={STROKE} strokeWidth={SW} />
    <rect x={122} y={182} width={56} height={13} rx={4} fill={COLORS.pale} stroke={STROKE} strokeWidth={SW} />
    <Face cx={150} cy={95} {...p} />
  </g>
);

const MonitorHead: React.FC<{ expression: Expression; blink?: boolean }> = (p) => (
  <g>
    {/* stand */}
    <rect x={135} y={165} width={30} height={30} fill={COLORS.indigo} />
    {/* frame */}
    <rect x={45} y={20} width={210} height={150} rx={20} fill={COLORS.ink} />
    {/* screen */}
    <rect x={60} y={33} width={180} height={122} rx={12} fill="#DDF1F0" />
    {/* tiny chart in the corner */}
    <polyline points="200,140 212,128 222,134 232,118" stroke={COLORS.indigo} strokeWidth={4} fill="none" strokeLinecap="round" />
    <Face cx={150} cy={92} {...p} />
  </g>
);

export const Mascot: React.FC<{
  kind: MascotKind;
  expression?: Expression;
  size?: number; // width in px
  blink?: boolean;
  style?: React.CSSProperties;
}> = ({ kind, expression = "happy", size = 300, blink = false, style }) => {
  const tie = kind === "toaster" ? "#E86A5C" : kind === "lightbulb" ? "#F2C14E" : "#5BB5A2";
  return (
    <svg viewBox="0 0 300 300" width={size} height={size} style={style}>
      <Suit tie={tie} />
      {kind === "toaster" && <ToasterHead expression={expression} blink={blink} />}
      {kind === "lightbulb" && <BulbHead expression={expression} blink={blink} />}
      {kind === "monitor" && <MonitorHead expression={expression} blink={blink} />}
    </svg>
  );
};
