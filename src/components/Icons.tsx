import React from "react";
import { ACCENTS, COLORS } from "../theme";

// Flat-vector icons in the style kit: navy outlines, soft fills.
// Every icon uses a 200x200 viewBox (cup uses 200x240) and takes a pixel size.

const S = { stroke: COLORS.ink, strokeWidth: 8, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

type P = { size: number; frame?: number; style?: React.CSSProperties };

const Svg: React.FC<{ size: number; vb?: string; children: React.ReactNode; style?: React.CSSProperties }> = ({
  size,
  vb = "0 0 200 200",
  children,
  style,
}) => {
  const [, , w, h] = vb.split(" ").map(Number);
  return (
    <svg width={size} height={(size * h) / w} viewBox={vb} style={{ overflow: "visible", ...style }}>
      {children}
    </svg>
  );
};

export const Cloud: React.FC<P & { fill?: string }> = ({ size, fill = COLORS.lavender, style }) => (
  <Svg size={size} style={style}>
    <path
      d="M55 150 H150 A35 35 0 0 0 150 80 A45 45 0 0 0 68 70 A40 40 0 0 0 55 150 Z"
      fill={fill}
      {...S}
    />
  </Svg>
);

export const Drop: React.FC<P & { fill?: string }> = ({ size, fill = ACCENTS.sky, style }) => (
  <Svg size={size} style={style}>
    <path d="M100 15 C100 15 45 95 45 130 A55 55 0 0 0 155 130 C155 95 100 15 100 15 Z" fill={fill} {...S} />
    <path d="M75 130 Q75 150 92 160" fill="none" stroke={COLORS.white} strokeWidth={8} strokeLinecap="round" />
  </Svg>
);

// Cutting-chai glass with animated steam
export const ChaiCup: React.FC<P & { steam?: boolean }> = ({ size, frame = 0, steam = true, style }) => (
  <Svg size={size} vb="0 0 200 240" style={style}>
    {steam &&
      [70, 100, 130].map((x, i) => {
        const ph = (frame / 40 + i * 0.33) % 1;
        return (
          <path
            key={i}
            d={`M${x} 78 q-14 -16 0 -32 q14 -16 0 -32`}
            fill="none"
            stroke={COLORS.indigo}
            strokeWidth={7}
            strokeLinecap="round"
            opacity={Math.sin(ph * Math.PI) * 0.9}
            transform={`translate(0 ${-ph * 18})`}
          />
        );
      })}
    <path d="M45 90 L155 90 L140 222 Q138 230 130 230 L70 230 Q62 230 60 222 Z" fill={ACCENTS.glass} />
    <path d="M49 118 L151 118 L140 222 Q138 230 130 230 L70 230 Q62 230 60 222 Z" fill={ACCENTS.chai} />
    <path d="M49 118 L151 118" stroke={ACCENTS.chaiDark} strokeWidth={6} />
    {[78, 100, 122].map((x) => (
      <path key={x} d={`M${x} 130 L${x + (x - 100) * 0.06} 215`} stroke={COLORS.white} strokeWidth={5} opacity={0.35} />
    ))}
    <path d="M45 90 L155 90 L140 222 Q138 230 130 230 L70 230 Q62 230 60 222 Z" fill="none" {...S} />
  </Svg>
);

export const Nose: React.FC<P> = ({ size, frame = 0, style }) => (
  <Svg size={size} style={style}>
    {[0, 1, 2].map((i) => {
      const ph = (frame / 30 + i * 0.33) % 1;
      return (
        <path
          key={i}
          d={`M${175 - ph * 30} ${60 + i * 30} q-10 -8 -20 0 q-10 8 -20 0`}
          fill="none"
          stroke={ACCENTS.leafDark}
          strokeWidth={6}
          strokeLinecap="round"
          opacity={Math.sin(ph * Math.PI)}
        />
      );
    })}
    <path
      d="M70 20 C75 70 85 100 115 128 C138 148 128 174 103 170 C93 182 68 180 62 164"
      fill="#F3D2B8"
      {...S}
    />
    <path d="M90 158 Q100 150 110 158" fill="none" {...S} strokeWidth={6} />
  </Svg>
);

export const Leaf: React.FC<P & { fill?: string }> = ({ size, fill = ACCENTS.leaf, style }) => (
  <Svg size={size} style={style}>
    <path d="M30 170 C30 80 90 30 175 30 C175 115 125 170 30 170 Z" fill={fill} {...S} />
    <path d="M45 155 L150 55" fill="none" {...S} strokeWidth={6} />
  </Svg>
);

export const SoilRain: React.FC<P> = ({ size, frame = 0, style }) => (
  <Svg size={size} style={style}>
    {[50, 100, 150].map((x, i) => {
      const ph = (frame / 22 + i * 0.37) % 1;
      return (
        <g key={x}>
          <path
            d={`M${x} ${20 + ph * 90} l-9 16 a10 10 0 0 0 18 0 z`}
            fill={ACCENTS.sky}
            stroke={COLORS.ink}
            strokeWidth={4}
            opacity={ph < 0.92 ? 1 : 0}
          />
          <path
            d={`M${x - 18} 128 q-6 -14 -12 -4 M${x + 18} 128 q6 -14 12 -4`}
            fill="none"
            stroke={ACCENTS.sky}
            strokeWidth={5}
            strokeLinecap="round"
            opacity={ph > 0.85 ? 1 : 0.15}
          />
        </g>
      );
    })}
    <path d="M15 140 Q100 125 185 140 L185 180 Q100 190 15 180 Z" fill={ACCENTS.chaiDark} {...S} />
    <path d="M100 135 L100 112 M100 120 Q86 104 76 112 M100 116 Q114 100 126 108" fill="none" stroke={ACCENTS.leafDark} strokeWidth={6} strokeLinecap="round" />
  </Svg>
);

export const Ginger: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <path
      d="M30 120 C30 90 70 85 85 100 C90 70 120 60 135 85 C150 70 180 85 170 115 C175 140 140 150 120 140 C100 160 60 160 50 145 C35 145 30 135 30 120 Z"
      fill="#E3B873"
      {...S}
    />
    <path d="M70 118 q8 6 16 0 M120 110 q8 6 16 0 M98 132 q8 6 16 0" fill="none" stroke={ACCENTS.chaiDark} strokeWidth={5} strokeLinecap="round" />
  </Svg>
);

export const Cardamom: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <g transform="rotate(35 100 100)">
      <ellipse cx={100} cy={105} rx={42} ry={75} fill="#A9CF8F" {...S} />
      <path d="M100 32 Q115 105 100 178 M78 45 Q85 105 78 165 M122 45 Q115 105 122 165" fill="none" stroke={ACCENTS.leafDark} strokeWidth={5} />
      <path d="M100 30 L100 12" {...S} />
    </g>
  </Svg>
);

export const TeaLeaves: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <g transform="translate(-10 20) scale(0.75)">
      <path d="M30 170 C30 80 90 30 175 30 C175 115 125 170 30 170 Z" fill={ACCENTS.leafDark} {...S} strokeWidth={10} />
      <path d="M45 155 L150 55" fill="none" {...S} strokeWidth={7} />
    </g>
    <g transform="translate(200 40) scale(-0.7 0.7)">
      <path d="M30 170 C30 80 90 30 175 30 C175 115 125 170 30 170 Z" fill={ACCENTS.leaf} {...S} strokeWidth={11} />
      <path d="M45 155 L150 55" fill="none" {...S} strokeWidth={8} />
    </g>
  </Svg>
);

export const Thermometer: React.FC<P & { level?: number }> = ({ size, level = 0.7, style }) => {
  const top = 130 - level * 100;
  return (
    <Svg size={size} style={style}>
      <rect x={82} y={18} width={36} height={130} rx={18} fill={COLORS.white} {...S} />
      <rect x={93} y={top} width={14} height={150 - top} rx={7} fill={ACCENTS.hot} />
      <circle cx={100} cy={160} r={28} fill={ACCENTS.hot} {...S} />
      {[45, 70, 95].map((y) => (
        <path key={y} d={`M126 ${y} H142`} {...S} strokeWidth={6} />
      ))}
    </Svg>
  );
};

export const Snowflake: React.FC<P> = ({ size, frame = 0, style }) => (
  <Svg size={size} style={style}>
    <g transform={`rotate(${frame * 0.8} 100 100)`}>
      {[0, 60, 120].map((a) => (
        <g key={a} transform={`rotate(${a} 100 100)`}>
          <path d="M100 25 V175 M100 50 L82 34 M100 50 L118 34 M100 150 L82 166 M100 150 L118 166" fill="none" stroke={ACCENTS.sky} strokeWidth={12} strokeLinecap="round" />
          <path d="M100 25 V175 M100 50 L82 34 M100 50 L118 34 M100 150 L82 166 M100 150 L118 166" fill="none" stroke={COLORS.ink} strokeWidth={4} strokeLinecap="round" />
        </g>
      ))}
    </g>
  </Svg>
);

export const Flame: React.FC<P> = ({ size, frame = 0, style }) => {
  const f = Math.sin(frame / 4) * 4;
  return (
    <Svg size={size} style={style}>
      <path
        d={`M100 ${20 + f} C130 60 160 90 150 135 C142 172 115 185 100 185 C80 185 50 172 50 135 C50 105 75 90 80 60 C95 80 100 90 100 ${20 + f} Z`}
        fill={ACCENTS.hot}
        {...S}
      />
      <path d={`M100 ${95 - f} C120 120 125 140 118 158 C112 172 88 172 82 158 C76 140 90 125 100 ${95 - f} Z`} fill={ACCENTS.gold} />
    </Svg>
  );
};

export const Brain: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <path
      d="M100 40 C70 25 35 45 40 80 C20 95 25 135 50 140 C55 165 90 170 100 150 C110 170 145 165 150 140 C175 135 180 95 160 80 C165 45 130 25 100 40 Z"
      fill="#F2B8C6"
      {...S}
    />
    <path d="M100 42 V150 M60 85 q15 -10 25 5 M58 118 q18 5 28 -8 M140 85 q-15 -10 -25 5 M142 118 q-18 5 -28 -8" fill="none" {...S} strokeWidth={6} />
  </Svg>
);

export const Heart: React.FC<P & { fill?: string }> = ({ size, frame = 0, fill = ACCENTS.rose, style }) => {
  const beat = 1 + Math.max(0, Math.sin(frame / 5)) * 0.06;
  return (
    <Svg size={size} style={style}>
      <path
        d="M100 170 C40 125 20 95 35 65 C50 35 90 40 100 70 C110 40 150 35 165 65 C180 95 160 125 100 170 Z"
        fill={fill}
        {...S}
        transform={`translate(100 105) scale(${beat}) translate(-100 -105)`}
      />
    </Svg>
  );
};

export const Sun: React.FC<P> = ({ size, frame = 0, style }) => (
  <Svg size={size} style={style}>
    <g transform={`rotate(${frame * 0.5} 100 100)`}>
      {Array.from({ length: 8 }).map((_, i) => (
        <path key={i} d="M100 12 V38" {...S} transform={`rotate(${i * 45} 100 100)`} />
      ))}
    </g>
    <circle cx={100} cy={100} r={48} fill={ACCENTS.gold} {...S} />
  </Svg>
);

// Semicircle mood/humidity gauge; value 0..1
export const Gauge: React.FC<P & { value: number }> = ({ size, value, style }) => {
  const pt = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return `${100 + r * Math.cos(a)} ${105 - r * Math.sin(a)}`;
  };
  const theta = 180 - 180 * Math.max(0, Math.min(1, value));
  return (
    <Svg size={size} vb="0 0 200 125" style={style}>
      <path d={`M${pt(180, 75)} A75 75 0 0 1 ${pt(120, 75)}`} fill="none" stroke={ACCENTS.rose} strokeWidth={24} />
      <path d={`M${pt(120, 75)} A75 75 0 0 1 ${pt(60, 75)}`} fill="none" stroke={COLORS.lavender} strokeWidth={24} />
      <path d={`M${pt(60, 75)} A75 75 0 0 1 ${pt(0, 75)}`} fill="none" stroke={ACCENTS.leaf} strokeWidth={24} />
      <path d={`M${pt(180, 89)} A89 89 0 0 1 ${pt(0, 89)}`} fill="none" stroke={COLORS.ink} strokeWidth={6} />
      <path d={`M${pt(180, 61)} A61 61 0 0 1 ${pt(0, 61)}`} fill="none" stroke={COLORS.ink} strokeWidth={6} />
      <path d={`M100 105 L${pt(theta, 66)}`} stroke={COLORS.ink} strokeWidth={9} strokeLinecap="round" />
      <circle cx={100} cy={105} r={12} fill={COLORS.ink} />
    </Svg>
  );
};

export const Pakoras: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <ellipse cx={100} cy={140} rx={88} ry={36} fill={COLORS.white} {...S} />
    {[
      [60, 115, 32],
      [105, 108, 36],
      [145, 120, 30],
      [85, 140, 30],
      [128, 142, 28],
    ].map(([x, y, r], i) => (
      <g key={i}>
        <path
          d={`M${x - r} ${y} C${x - r} ${y - r * 0.9} ${x - r * 0.2} ${y - r * 1.1} ${x + r * 0.3} ${y - r * 0.85} C${x + r * 1.05} ${y - r * 0.7} ${x + r * 1.1} ${y + r * 0.4} ${x + r * 0.4} ${y + r * 0.7} C${x - r * 0.3} ${y + r} ${x - r} ${y + r * 0.6} ${x - r} ${y} Z`}
          fill={ACCENTS.gold}
          {...S}
          strokeWidth={6}
        />
        <circle cx={x - r * 0.2} cy={y - r * 0.2} r={4} fill={ACCENTS.chaiDark} />
        <circle cx={x + r * 0.3} cy={y + r * 0.15} r={3.5} fill={ACCENTS.leafDark} />
      </g>
    ))}
    <path d="M150 70 q25 -10 30 -40" fill="none" stroke={ACCENTS.leafDark} strokeWidth={12} strokeLinecap="round" />
  </Svg>
);

export const SaltShaker: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <path d="M65 80 Q65 40 100 40 Q135 40 135 80 L145 170 Q145 180 135 180 H65 Q55 180 55 170 Z" fill={COLORS.white} {...S} />
    <path d="M62 95 H138" {...S} strokeWidth={6} />
    {[[88, 58], [100, 52], [112, 58], [94, 70], [106, 70]].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r={4} fill={COLORS.ink} />
    ))}
  </Svg>
);

export const SugarCube: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <path d="M100 30 L165 65 L165 140 L100 175 L35 140 L35 65 Z" fill={COLORS.white} {...S} />
    <path d="M35 65 L100 100 L165 65 M100 100 V175" fill="none" {...S} />
    <path d="M100 30 L165 65 L100 100 L35 65 Z" fill={COLORS.pale} {...S} />
  </Svg>
);

export const Calendar: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <rect x={28} y={40} width={144} height={136} rx={18} fill={COLORS.white} {...S} />
    <path d="M28 58 Q28 40 46 40 H154 Q172 40 172 58 V80 H28 Z" fill={ACCENTS.hot} {...S} />
    <path d="M65 25 V55 M135 25 V55" {...S} strokeWidth={10} />
    {[105, 130, 155].map((y, i) => (
      <path key={y} d={`M50 ${y} H${i === 1 ? 120 : 150}`} stroke={COLORS.lavender} strokeWidth={10} strokeLinecap="round" />
    ))}
  </Svg>
);

export const Armchair: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <rect x={50} y={35} width={100} height={95} rx={26} fill={COLORS.lavender} {...S} />
    <rect x={55} y={110} width={90} height={38} rx={12} fill={COLORS.pale} {...S} />
    <rect x={22} y={85} width={38} height={75} rx={16} fill={COLORS.lavender} {...S} />
    <rect x={140} y={85} width={38} height={75} rx={16} fill={COLORS.lavender} {...S} />
    <path d="M45 160 V182 M155 160 V182" {...S} strokeWidth={10} />
  </Svg>
);

export const YumFace: React.FC<P> = ({ size, frame = 0, style }) => (
  <Svg size={size} style={style}>
    <circle cx={100} cy={100} r={78} fill={ACCENTS.gold} {...S} />
    <path d="M60 82 q12 -14 24 0 M116 82 q12 -14 24 0" fill="none" {...S} />
    <path d="M62 112 Q100 150 138 112" fill="none" {...S} />
    <path
      d={`M108 125 q16 ${22 + Math.sin(frame / 5) * 5} 30 -2`}
      fill={ACCENTS.rose}
      {...S}
      strokeWidth={6}
    />
  </Svg>
);

export const Snail: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <path d="M20 165 Q20 145 45 145 H160 Q185 145 188 120 L188 112 Q170 112 168 128 Q160 165 120 165 Z" fill="#CFE3A8" {...S} />
    <path d="M176 115 L168 80 M186 114 L192 82" {...S} strokeWidth={6} />
    <circle cx={168} cy={78} r={7} fill={COLORS.ink} />
    <circle cx={192} cy={80} r={7} fill={COLORS.ink} />
    <circle cx={95} cy={102} r={58} fill={ACCENTS.gold} {...S} />
    <path d="M95 102 m0 -8 a8 8 0 1 1 -8 8 a18 18 0 1 1 18 18 a30 30 0 1 1 -30 -30" fill="none" {...S} strokeWidth={7} />
  </Svg>
);

export const Flask: React.FC<P> = ({ size, frame = 0, style }) => (
  <Svg size={size} style={style}>
    <path d="M86 25 V82 L42 165 Q36 180 52 180 H148 Q164 180 158 165 L114 82 V25 Z" fill={ACCENTS.glass} {...S} />
    <path d="M64 125 H136 L156 168 Q160 178 148 178 H52 Q40 178 44 168 Z" fill={COLORS.lavender} />
    {[0, 1, 2].map((i) => {
      const ph = (frame / 25 + i * 0.33) % 1;
      return <circle key={i} cx={85 + i * 15} cy={165 - ph * 70} r={6 - ph * 2} fill={COLORS.white} stroke={COLORS.ink} strokeWidth={3} opacity={1 - ph} />;
    })}
    <path d="M86 25 V82 L42 165 Q36 180 52 180 H148 Q164 180 158 165 L114 82 V25 Z" fill="none" {...S} />
    <path d="M76 25 H124" {...S} strokeWidth={10} />
  </Svg>
);

export const Cursor: React.FC<P> = ({ size, style }) => (
  <Svg size={size} style={style}>
    <path d="M40 20 L40 160 L75 128 L100 182 L125 170 L100 118 L145 118 Z" fill={COLORS.white} {...S} />
  </Svg>
);

export const Bell: React.FC<P> = ({ size, frame = 0, style }) => (
  <Svg size={size} style={style}>
    <g transform={`rotate(${Math.sin(frame / 2.5) * 14} 100 30)`}>
      <path d="M100 30 C60 30 52 70 52 105 L38 145 H162 L148 105 C148 70 140 30 100 30 Z" fill={ACCENTS.gold} {...S} />
      <circle cx={100} cy={160} r={16} fill={ACCENTS.gold} {...S} />
      <circle cx={100} cy={24} r={8} fill={COLORS.ink} />
    </g>
  </Svg>
);
