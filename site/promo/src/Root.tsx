import { Composition, Folder } from "remotion";
import { Promo } from "./Promo";
import { Cost } from "./scenes/Cost";
import { End } from "./scenes/End";
import { Open } from "./scenes/Open";
import { Pauses } from "./scenes/Pauses";
import { Screens } from "./scenes/Screens";
import { Studio } from "./scenes/Studio";
import { FPS } from "./theme";
import { Wallpaper } from "./Wallpaper";
import { WORKS } from "../../docs/js/works.js";

const HD = { width: 1920, height: 1080, fps: FPS } as const;

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Promo" component={Promo} {...HD} durationInFrames={1980} />
    <Folder name="Scenes">
      <Composition id="Open" component={Open} {...HD} durationInFrames={210} />
      <Composition
        id="Screens"
        component={Screens}
        {...HD}
        durationInFrames={360}
      />
      <Composition
        id="Studio"
        component={Studio}
        {...HD}
        durationInFrames={420}
      />
      <Composition
        id="Pauses"
        component={Pauses}
        {...HD}
        durationInFrames={330}
      />
      <Composition id="Cost" component={Cost} {...HD} durationInFrames={390} />
      <Composition id="End" component={End} {...HD} durationInFrames={270} />
    </Folder>
    <Folder name="Demo-wallpapers">
      {WORKS.map((work) => (
        <Composition
          key={work.id}
          id={`demo-${work.id}`}
          component={Wallpaper}
          width={1920}
          height={1080}
          fps={30}
          durationInFrames={240}
          defaultProps={{ id: work.id, width: 1920, height: 1080 }}
        />
      ))}
    </Folder>
  </>
);
