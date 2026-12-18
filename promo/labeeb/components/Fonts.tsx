import { staticFile } from "raea";
import { FONT } from "./theme";

// Tajawal from the app's own font files (media/, OFL), so the render never depends on what the machine has installed.
export function Fonts() {
  const face = (file: string, weight: number) =>
    `@font-face{font-family:"${FONT}";src:url("${staticFile(file)}");font-weight:${weight};font-style:normal}`;
  return <style>{[face("tajawal-regular.ttf", 400), face("tajawal-medium.ttf", 500), face("tajawal-bold.ttf", 700)].join("")}</style>;
}
