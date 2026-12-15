declare module "*/docs/js/works.js" {
  export type Work = {
    id: string;
    title: string;
    kind: string;
    draw: (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      t: number,
    ) => void;
  };
  export const WORKS: Work[];
  export const workById: (id: string) => Work;
}
