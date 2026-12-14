import { interpolate, useCurrentFrame } from "remotion";
import { Flap } from "../Flap";
import { Headline, Monitor, Steel } from "../Parts";
import { C, CLAMP, EASE } from "../theme";
import { Wallpaper } from "../Wallpaper";

const COVER = 100;
const OPEN = 225;

export const Pauses: React.FC = () => {
  const frame = useCurrentFrame();
  const paused = frame >= COVER + 26 && frame < OPEN + 14;
  // The wallpaper's own clock stops while the window covers it.
  const time = (f: number) =>
    Math.min(f, COVER + 26) + Math.max(0, f - (OPEN + 14));
  return (
    <Steel>
      <Headline style={{ position: "absolute", left: 120, top: 96 }}>
        Stopped when you can’t see it
      </Headline>
      <div style={{ position: "absolute", left: 108, top: 268 }}>
        <Monitor width={1180} height={664}>
          <Wallpaper
            id="dusk"
            width={1180}
            height={664}
            start={20}
            time={time}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "#f1f1ee",
              translate: interpolate(
                frame,
                [COVER, COVER + 34, OPEN, OPEN + 34],
                ["0px 680px", "0px 0px", "0px 0px", "0px 680px"],
                { ...CLAMP, easing: EASE },
              ),
            }}
          >
            <div
              style={{
                height: 46,
                background: "#d9dad6",
                display: "flex",
                alignItems: "center",
                gap: 12,
                paddingLeft: 22,
              }}
            >
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 8,
                    background: "#a9aba6",
                  }}
                />
              ))}
            </div>
            <div style={{ padding: "56px 110px", display: "grid", gap: 26 }}>
              {[52, 94, 88, 97, 60, 0, 91, 95, 72].map((w, i) => (
                <div
                  key={i}
                  style={{
                    height: i === 0 ? 40 : 18,
                    width: `${w}%`,
                    borderRadius: 4,
                    background: i === 0 ? "#5c5f63" : "#c4c6c1",
                  }}
                />
              ))}
            </div>
          </div>
        </Monitor>
      </div>
      <div
        style={{
          position: "absolute",
          left: 1370,
          top: 560,
          display: "grid",
          gap: 26,
        }}
      >
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            background: paused ? C.amber : C.green,
            boxShadow: `0 0 40px ${paused ? C.amber : C.green}`,
          }}
        />
        <Flap
          length={7}
          cell={58}
          color={paused ? C.amber : C.letter}
          cues={[
            { at: 14, text: "ON VIEW" },
            { at: COVER + 26, text: "PAUSED" },
            { at: OPEN + 14, text: "ON VIEW" },
          ]}
        />
      </div>
    </Steel>
  );
};
