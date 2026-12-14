import {
  AbsoluteFill,
  Interactive,
  interpolate,
  useCurrentFrame,
} from "remotion";
import { C, CLAMP, CONDENSED, EASE } from "./theme";

/** Ribbed station steel, with a soft light from above. */
export const Steel: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(120% 90% at 50% -10%, rgba(255,255,255,.10), transparent 60%), repeating-linear-gradient(90deg, rgba(255,255,255,.022) 0 2px, transparent 2px 8px), ${C.steel}`,
    }}
  >
    {children}
  </AbsoluteFill>
);

export const Headline: React.FC<{
  children: string;
  at?: number;
  style?: React.CSSProperties;
}> = ({ children, at = 0, style }) => {
  const frame = useCurrentFrame();
  return (
    <Interactive.Div
      name="Headline"
      style={{
        color: C.letter,
        font: `700 118px/1 ${CONDENSED}`,
        letterSpacing: "0.02em",
        textTransform: "uppercase",
        opacity: interpolate(frame, [at, at + 24], [0, 1], {
          ...CLAMP,
          easing: EASE,
        }),
        translate: interpolate(frame, [at, at + 40], ["0px 40px", "0px 0px"], {
          ...CLAMP,
          easing: EASE,
        }),
        ...style,
      }}
    >
      {children}
    </Interactive.Div>
  );
};

export const Board: React.FC<{
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ children, style }) => (
  <div
    style={{
      background: C.panel,
      border: `2px solid ${C.edge}`,
      borderRadius: 10,
      boxShadow:
        "0 50px 80px -40px rgba(0,0,0,.75), inset 0 2px 0 rgba(255,255,255,.05)",
      padding: 40,
      ...style,
    }}
  >
    {children}
  </div>
);

/** A monitor hung in the hall. */
export const Monitor: React.FC<{
  width: number;
  height: number;
  children: React.ReactNode;
}> = ({ width, height, children }) => (
  <div
    style={{
      width: width + 24,
      height: height + 24,
      padding: 12,
      background: "#08090a",
      borderRadius: 10,
      boxShadow: "0 60px 70px -40px rgba(0,0,0,.8), 0 0 0 2px #4a4e55",
    }}
  >
    <div
      style={{
        position: "relative",
        width,
        height,
        overflow: "hidden",
        borderRadius: 3,
        background: "#000",
      }}
    >
      {children}
    </div>
  </div>
);
