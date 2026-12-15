import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Flap } from "../Flap";
import { Board, Steel } from "../Parts";
import { CLAMP, EASE } from "../theme";

export const Open: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <Steel>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div
          style={{
            scale: interpolate(frame, [0, 210], [1.06, 1], {
              ...CLAMP,
              easing: EASE,
            }),
          }}
        >
          <Board style={{ padding: 56, display: "grid", gap: 22 }}>
            <Flap
              length={15}
              cell={102}
              cues={[{ at: 16, text: "LIVE WALLPAPERS" }]}
            />
            <Flap
              length={15}
              cell={102}
              cues={[{ at: 52, text: "ON EVERY SCREEN" }]}
            />
          </Board>
        </div>
      </AbsoluteFill>
    </Steel>
  );
};
