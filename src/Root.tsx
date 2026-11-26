import React from "react";
import { Composition } from "remotion";
import { VIDEO } from "./theme";
import { TestReel } from "./TestReel";
import { CHAI_DURATION_S, ChaiInTheRain } from "./reels/ChaiInTheRain";
import { TOP_GRILLS_FRAMES, TopGrillsBts } from "./reels/TopGrillsBts";
import { TOP_GRILLS_V2_FRAMES, TopGrillsBtsV2 } from "./reels/TopGrillsBtsV2";
import { TOP_GRILLS_FX_FRAMES, TopGrillsFx } from "./reels/TopGrillsFx";
import { TOP_GRILLS_24_FRAMES, TopGrills24 } from "./reels/TopGrills24";
import { TOP_GRILLS_MAKING_FRAMES, TopGrillsMaking } from "./reels/TopGrillsMaking";
import { TOP_GRILLS_MAKING_V3_FRAMES, TopGrillsMakingV3 } from "./reels/TopGrillsMakingV3";
import { TOP_GRILLS_MAKING_V4_FRAMES, TopGrillsMakingV4 } from "./reels/TopGrillsMakingV4";
import { BTS_REELS } from "./reels/BtsReels";
import { BTS_REELS_V2 } from "./reels/BtsReelsV2";
import { BTS_REELS_V3 } from "./reels/BtsReelsV3";
import { TOP_GRILLS_INVISIBLE_FRAMES, TopGrillsInvisible } from "./reels/TopGrillsInvisible";
import { TOP_GRILLS_HINGLISH_FRAMES, TopGrillsHinglish } from "./reels/TopGrillsHinglish";
import { TOP_GRILLS_HINGLISH_V3_FRAMES, TopGrillsHinglishV3 } from "./reels/TopGrillsHinglishV3";
import { TOP_GRILLS_INSTALL_FRAMES, TopGrillsInstall } from "./reels/TopGrillsInstall";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="TestReel"
        component={TestReel}
        durationInFrames={7 * VIDEO.fps}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="ChaiInTheRain"
        component={ChaiInTheRain}
        durationInFrames={Math.round(CHAI_DURATION_S * VIDEO.fps)}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrillsBts"
        component={TopGrillsBts}
        durationInFrames={TOP_GRILLS_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrillsBtsV2"
        component={TopGrillsBtsV2}
        durationInFrames={TOP_GRILLS_V2_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrillsFx"
        component={TopGrillsFx}
        durationInFrames={TOP_GRILLS_FX_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrills24"
        component={TopGrills24}
        durationInFrames={TOP_GRILLS_24_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrillsMaking"
        component={TopGrillsMaking}
        durationInFrames={TOP_GRILLS_MAKING_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrillsMakingV3"
        component={TopGrillsMakingV3}
        durationInFrames={TOP_GRILLS_MAKING_V3_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrillsMakingV4"
        component={TopGrillsMakingV4}
        durationInFrames={TOP_GRILLS_MAKING_V4_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      {[...BTS_REELS, ...BTS_REELS_V2, ...BTS_REELS_V3].map((r) => (
        <Composition key={r.id} id={r.id} component={r.C} durationInFrames={r.frames} fps={VIDEO.fps} width={VIDEO.width} height={VIDEO.height} />
      ))}
      <Composition
        id="TopGrillsInvisible"
        component={TopGrillsInvisible}
        durationInFrames={TOP_GRILLS_INVISIBLE_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrillsHinglish"
        component={TopGrillsHinglish}
        durationInFrames={TOP_GRILLS_HINGLISH_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrillsHinglishV3"
        component={TopGrillsHinglishV3}
        durationInFrames={TOP_GRILLS_HINGLISH_V3_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="TopGrillsInstall"
        component={TopGrillsInstall}
        durationInFrames={TOP_GRILLS_INSTALL_FRAMES}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
      />
    </>
  );
};
