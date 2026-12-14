import { loadFont } from "@remotion/fonts";
import { Easing, staticFile } from "remotion";

loadFont({
  family: "Barlow Condensed",
  url: staticFile("fonts/barlow-condensed-700-latin.woff2"),
  weight: "700",
});
loadFont({
  family: "Barlow",
  url: staticFile("fonts/barlow-600-latin.woff2"),
  weight: "600",
});

export const FPS = 60;
export const CONDENSED = '"Barlow Condensed", sans-serif';
export const BODY = "Barlow, sans-serif";
export const C = {
  steel: "#2b2e33",
  edge: "#50555c",
  panel: "#0a0a0b",
  letter: "#f3f2ee",
  text2: "#b9bcc2",
  amber: "#ffb000",
  green: "#5fd38d",
};
export const EASE = Easing.bezier(0.22, 1, 0.36, 1);
export const CLAMP = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;
