import {
  AbsoluteFill,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { Flap } from "../Flap";
import { Board, Headline, Steel } from "../Parts";
import { CLAMP, EASE } from "../theme";

export const End: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <Steel>
      <AbsoluteFill
        style={{ justifyContent: "center", alignItems: "center", gap: 64 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 64 }}>
          <Img
            src={staticFile("icon.svg")}
            style={{
              width: 300,
              height: 300,
              filter: "drop-shadow(0 40px 40px rgba(0,0,0,.55))",
              opacity: interpolate(frame, [4, 20], [0, 1], CLAMP),
              scale: interpolate(frame, [4, 50], [0.8, 1], {
                ...CLAMP,
                easing: EASE,
              }),
            }}
          />
          <Board style={{ padding: 44 }}>
            <Flap
              length={8}
              cell={118}
              cues={[
                { at: 18, text: "PYEN" },
                { at: 92, text: "PYEN.APP" },
              ]}
            />
          </Board>
        </div>
        <Headline at={50} style={{ fontSize: 84 }}>
          Free for Mac and Windows
        </Headline>
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          background: "#000",
          opacity: interpolate(frame, [246, 269], [0, 1], CLAMP),
        }}
      />
    </Steel>
  );
};
