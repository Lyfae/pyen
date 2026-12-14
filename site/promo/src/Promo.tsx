import { Audio } from "@remotion/media";
import { Series, staticFile } from "remotion";
import { Cost } from "./scenes/Cost";
import { End } from "./scenes/End";
import { Open } from "./scenes/Open";
import { Pauses } from "./scenes/Pauses";
import { Screens } from "./scenes/Screens";
import { Studio } from "./scenes/Studio";

export const Promo: React.FC = () => (
  <>
    <Series>
      <Series.Sequence name="Open" durationInFrames={210}>
        <Open />
      </Series.Sequence>
      <Series.Sequence name="Screens" durationInFrames={360}>
        <Screens />
      </Series.Sequence>
      <Series.Sequence name="Studio" durationInFrames={420}>
        <Studio />
      </Series.Sequence>
      <Series.Sequence name="Pauses" durationInFrames={330}>
        <Pauses />
      </Series.Sequence>
      <Series.Sequence name="Cost" durationInFrames={390}>
        <Cost />
      </Series.Sequence>
      <Series.Sequence name="End" durationInFrames={270}>
        <End />
      </Series.Sequence>
    </Series>
    <Audio src={staticFile("soundtrack.wav")} />
  </>
);
