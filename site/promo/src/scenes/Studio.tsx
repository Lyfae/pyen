import {
  AbsoluteFill,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { Headline, Steel } from "../Parts";
import { CLAMP, EASE } from "../theme";
import { Wallpaper } from "../Wallpaper";

const PICK = 130;
const APPLY = 270;
// Real captures of Pyen Studio at 1480 x 900; the demo wallpapers move again on top of them.
const W = 1480;
const H = 900;

const Live: React.FC<{
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  start: number;
}> = ({ id, x, y, w, h, start }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: h,
      overflow: "hidden",
    }}
  >
    <Wallpaper
      id={id}
      width={Math.round(w)}
      height={Math.round(h)}
      start={start}
    />
  </div>
);

export const Studio: React.FC = () => {
  const frame = useCurrentFrame();
  const shot = frame < PICK + 6 ? "a" : frame < APPLY + 6 ? "b" : "c";
  const press = Math.max(
    interpolate(frame, [PICK - 6, PICK, PICK + 10], [0, 1, 0], CLAMP),
    interpolate(frame, [APPLY - 6, APPLY, APPLY + 10], [0, 1, 0], CLAMP),
  );
  const x = interpolate(
    frame,
    [50, PICK - 12, PICK + 45, APPLY - 12, APPLY + 50, APPLY + 100],
    [980, 1335, 1335, 128, 128, 420],
    { ...CLAMP, easing: EASE },
  );
  const y = interpolate(
    frame,
    [50, PICK - 12, PICK + 45, APPLY - 12, APPLY + 50, APPLY + 100],
    [560, 822, 822, 684, 684, 740],
    { ...CLAMP, easing: EASE },
  );
  return (
    <Steel>
      <div
        style={{
          position: "absolute",
          left: 120,
          top: 84,
          display: "flex",
          gap: 44,
        }}
      >
        <Headline at={6}>Pick.</Headline>
        <Headline at={PICK}>Preview.</Headline>
        <Headline at={APPLY}>Apply.</Headline>
      </div>
      <AbsoluteFill
        style={{
          left: (1920 - W) / 2,
          top: 250,
          width: W,
          height: H,
          borderRadius: 14,
          overflow: "hidden",
          boxShadow: "0 0 0 2px #50555c, 0 60px 120px -30px rgba(0,0,0,.85)",
          transformOrigin: "50% 0%",
          opacity: interpolate(frame, [0, 20], [0, 1], CLAMP),
          translate: interpolate(frame, [0, 60], ["0px 160px", "0px 0px"], {
            ...CLAMP,
            easing: EASE,
          }),
          scale: "0.9",
        }}
      >
        {["a", "b", "c"].map((s) => (
          <Img
            key={s}
            src={staticFile(`studio/studio-${s}.png`)}
            style={{
              position: "absolute",
              width: W,
              height: H,
              visibility: s === shot ? "visible" : "hidden",
            }}
          />
        ))}
        {shot === "a" ? (
          <Live id="dusk" x={52} y={105.8} w={810} h={438} start={10} />
        ) : (
          <Live id="tide" x={52} y={105.8} w={810} h={438} start={10} />
        )}
        <Live id="aurora" x={902} y={131.8} w={526} h={279} start={10} />
        <svg
          width={44}
          height={44}
          viewBox="0 0 24 24"
          style={{
            position: "absolute",
            left: x - 6,
            top: y - 4,
            scale: String(1 - press * 0.22),
            transformOrigin: "20% 10%",
            filter: "drop-shadow(0 4px 6px rgba(0,0,0,.6))",
          }}
        >
          <path
            d="M4 2l15 11.2-6.6 1L16 21l-3 1.4-3.5-7L4.600 19.500z"
            fill="#fff"
            stroke="#111"
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
        </svg>
      </AbsoluteFill>
    </Steel>
  );
};
