import { useLayoutEffect, useRef } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { workById } from "../../docs/js/works.js";

/** One of the website's demo wallpapers. `holdAt` freezes it at that frame. */
export const Wallpaper: React.FC<{
  id: string;
  width: number;
  height: number;
  start?: number;
  time?: (frame: number) => number;
}> = ({ id, width, height, start = 10, time }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = start + (time ? time(frame) : frame) / fps;
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    workById(id).draw(ctx, width, height, t);
  }, [id, width, height, t]);
  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      style={{ display: "block", width: "100%", height: "100%" }}
    />
  );
};
