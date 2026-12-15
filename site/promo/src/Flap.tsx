import { useCurrentFrame } from "remotion";
import { C, CONDENSED } from "./theme";

const DRUM = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:-/&%";
const STEP = 3; // frames for one flap
const STAGGER = 1.3; // each cell starts a little after the one before

export type Cue = { at: number; text: string };

const at = (text: string, i: number) => {
  const ch = (text[i] ?? " ").toUpperCase();
  return DRUM.includes(ch) ? ch : " ";
};

/** A split-flap row. Every cue flips the cells that change through the drum, as on the website. */
export const Flap: React.FC<{
  cues: Cue[];
  length: number;
  cell: number;
  color?: string;
  gap?: number;
}> = ({ cues, length, cell, color = C.letter, gap = cell * 0.06 }) => {
  const frame = useCurrentFrame();
  let k = -1;
  cues.forEach((cue, i) => {
    if (frame >= cue.at) k = i;
  });
  const now = k < 0 ? "" : cues[k].text;
  const before = k < 1 ? "" : cues[k - 1].text;
  return (
    <div style={{ display: "flex", gap }}>
      {Array.from({ length }, (_, i) => {
        const goal = at(now, i);
        const from = at(before, i);
        let shown = goal;
        let fold = 0;
        if (k >= 0 && goal !== from) {
          const distance =
            (DRUM.indexOf(goal) - DRUM.indexOf(from) + DRUM.length) %
            DRUM.length;
          const steps = Math.min(distance, 11 - (i % 3));
          const t = (frame - cues[k].at - i * STAGGER) / STEP;
          if (t < 0) shown = from;
          else if (t < steps) {
            const done = Math.floor(t) + 1;
            shown =
              DRUM[
                (DRUM.indexOf(goal) - (steps - done) + DRUM.length) %
                  DRUM.length
              ];
            fold = 1 - (t % 1);
          }
        }
        return (
          <div
            key={i}
            style={{
              position: "relative",
              display: "grid",
              placeItems: "center",
              width: cell,
              height: cell * 1.5,
              overflow: "hidden",
              flex: "none",
              borderRadius: cell * 0.07,
              background:
                "linear-gradient(#222226 0 49%, #050506 49% 51.5%, #18181b 51.5%)",
              color,
              font: `700 ${cell * 1.28}px/1 ${CONDENSED}`,
            }}
          >
            <span style={{ translate: "0 -0.03em" }}>{shown}</span>
            {fold > 0 ? (
              <div
                style={{
                  position: "absolute",
                  inset: "0 0 50% 0",
                  background: "linear-gradient(#34343a, #1b1b1f)",
                  transformOrigin: "50% 100%",
                  scale: `1 ${fold}`,
                }}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
};
