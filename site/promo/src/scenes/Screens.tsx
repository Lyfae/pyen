import { interpolate, useCurrentFrame } from "remotion";
import { Flap } from "../Flap";
import { Headline, Monitor, Steel } from "../Parts";
import { CLAMP, EASE } from "../theme";
import { Wallpaper } from "../Wallpaper";

const DISPLAYS = [
  {
    x: 120,
    y: 448,
    w: 860,
    h: 360,
    work: "aurora",
    next: "dusk",
    kind: "VIDEO",
    at: 20,
    change: 190,
  },
  {
    x: 1036,
    y: 529,
    w: 496,
    h: 279,
    work: "dunes",
    next: "dunes",
    kind: "GIF",
    at: 50,
    change: 0,
  },
  {
    x: 1588,
    y: 431,
    w: 212,
    h: 377,
    work: "rain",
    next: "slides",
    kind: "IMAGE",
    at: 80,
    change: 225,
  },
];
const NEXT_KIND = ["VIDEO", "GIF", "SLIDES"];

export const Screens: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <Steel>
      <Headline style={{ position: "absolute", left: 120, top: 120 }}>
        Each one shows its own
      </Headline>
      {DISPLAYS.map((d, i) => (
        <div
          key={d.kind}
          style={{
            position: "absolute",
            left: d.x - 12,
            top: d.y - 12,
            opacity: interpolate(frame, [d.at, d.at + 20], [0, 1], CLAMP),
            translate: interpolate(
              frame,
              [d.at, d.at + 50],
              ["0px 80px", "0px 0px"],
              { ...CLAMP, easing: EASE },
            ),
          }}
        >
          <Monitor width={d.w} height={d.h}>
            <div
              style={{
                opacity: interpolate(
                  frame,
                  [d.at + 14, d.at + 40],
                  [0, 1],
                  CLAMP,
                ),
              }}
            >
              {/* The still image really is still. */}
              <Wallpaper
                id={d.work}
                width={d.w}
                height={d.h}
                start={16 + i * 7}
                time={d.kind === "IMAGE" ? () => 0 : undefined}
              />
            </div>
            {d.change ? (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  opacity: interpolate(
                    frame,
                    [d.change, d.change + 30],
                    [0, 1],
                    CLAMP,
                  ),
                }}
              >
                <Wallpaper
                  id={d.next}
                  width={d.w}
                  height={d.h}
                  start={d.next === "slides" ? 0 : 12}
                />
              </div>
            ) : null}
          </Monitor>
          <div style={{ marginTop: 36, marginLeft: 12 }}>
            <Flap
              length={i === 2 ? 6 : i === 0 ? 5 : 3}
              cell={i === 2 ? 33 : 60}
              cues={[
                { at: d.at + 24, text: d.kind },
                ...(i === 2 ? [{ at: d.change, text: NEXT_KIND[i] }] : []),
              ]}
            />
          </div>
        </div>
      ))}
    </Steel>
  );
};
