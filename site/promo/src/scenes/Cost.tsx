import { interpolate, useCurrentFrame } from "remotion";
import { Flap } from "../Flap";
import { Board, Headline, Steel } from "../Parts";
import { BODY, C, CLAMP, CONDENSED } from "../theme";

// Measured figures; the website's Resources section has the same table and the method.
const ROWS = [
  { at: 24, what: "4K VIDEO", cpu: "5.9%", memory: "171 MB" },
  { at: 136, what: "COVERED", cpu: "0.2%", memory: "26 MB" },
  { at: 236, what: "IDLE", cpu: "0.0%", memory: "2 MB" },
];

const Label: React.FC<{ children: string; note: string }> = ({
  children,
  note,
}) => (
  <div style={{ marginBottom: 20 }}>
    <div
      style={{
        font: `700 52px/1.1 ${CONDENSED}`,
        letterSpacing: "0.06em",
        color: C.letter,
      }}
    >
      {children}
    </div>
    <div style={{ font: `600 32px/1.3 ${BODY}`, color: C.text2 }}>{note}</div>
  </div>
);

export const Cost: React.FC = () => {
  const frame = useCurrentFrame();
  const lit = interpolate(
    frame,
    [32, 62, 144, 170, 244, 262],
    [0, 5.9, 5.9, 0.2, 0.2, 0],
    CLAMP,
  );
  return (
    <Steel>
      <Headline style={{ position: "absolute", left: 120, top: 110 }}>
        What it takes to run
      </Headline>
      <Board
        style={{
          position: "absolute",
          left: 120,
          top: 300,
          width: 1680,
          padding: 56,
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "auto auto auto",
            justifyContent: "space-between",
          }}
        >
          <div>
            <Label note="right now">Playing</Label>
            <Flap
              length={8}
              cell={74}
              color={C.amber}
              cues={ROWS.map((r) => ({ at: r.at, text: r.what }))}
            />
          </div>
          <div>
            <Label note="share of one core">CPU</Label>
            <Flap
              length={4}
              cell={74}
              cues={ROWS.map((r) => ({ at: r.at + 8, text: r.cpu }))}
            />
          </div>
          <div>
            <Label note="all its processes">Memory</Label>
            <Flap
              length={6}
              cell={74}
              cues={ROWS.map((r) => ({ at: r.at + 14, text: r.memory }))}
            />
          </div>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(16, 1fr)",
            gap: 8,
            marginTop: 54,
          }}
        >
          {Array.from({ length: 32 }, (_, i) => (
            <div
              key={i}
              style={{
                height: 44,
                borderRadius: 4,
                background: i
                  ? "#222226"
                  : `linear-gradient(90deg, ${C.amber} ${lit}%, #222226 ${lit}%)`,
              }}
            />
          ))}
        </div>
      </Board>
      <div
        style={{
          position: "absolute",
          left: 120,
          top: 860,
          width: 1680,
          font: `600 34px/1.4 ${BODY}`,
          color: C.text2,
          opacity: interpolate(frame, [30, 60], [0, 1], CLAMP),
        }}
      >
        Measured on one Windows PC: Core i9-14900K, RTX 4090, 4K display.
        <br />
        Each tile is one of its 32 threads; the lit part is Pyen.
      </div>
    </Steel>
  );
};
