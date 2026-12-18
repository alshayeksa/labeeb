// The kit, kept from Plus One and set for this film: the clock (sound.py's), the colours (the app's own night), the
// curves, and the plain parts. Everything is a function of the frame number. Arrivals decelerate into place, the
// camera eases in and out, and only a tap is instant.
import { staticFile } from "raea";
import { CLOCK } from "./times.gen";

export const W = 1080, H = 1920, FPS = CLOCK.FPS, FB = CLOCK.FB;
/** Labeeb's dark theme (android/app/src/main/res/values/colors.xml; the iPhone app uses the same) */
export const C = {
  night: "#0C131D", panel: "#111B27", surface: "#162231", line: "#2C3E52", hairline: "#1E2C3B",
  text: "#DDE9EE", muted: "#A9BBC8", mint: "#5CDBC1", mintSoft: "#12302D", white: "#F4F8FA",
};
export const FONT = "Tajawal Film";
export const FONTS = [["tajawal-regular.ttf", 400], ["tajawal-medium.ttf", 500], ["tajawal-bold.ttf", 700]]
  .map(([file, w]) => `@font-face { font-family: "${FONT}"; src: url("${staticFile("fonts/" + file)}"); font-weight: ${w}; font-style: normal; }`).join(" ");

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);
export const outQuint = (x: number) => 1 - Math.pow(1 - x, 5);
export const inCubic = (x: number) => x * x * x;
export const inOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const inOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;
/** an arrival you can watch: 0 to 1 from beat b, decelerating into place over n frames */
export const arr = (f: number, b: number, n = 22) => outCubic(clamp01((f - b * FB + 1) / n));
/** a move with weight: eases in and out over n frames from beat b */
export const glide = (f: number, b: number, n = 36) => inOutCubic(clamp01((f - b * FB + 1) / n));
/** 0 to 1, straight, from beat b over n frames: for fades */
export const ramp = (f: number, b: number, n = 14) => clamp01((f - b * FB + 1) / n);
export const on = (f: number, b: number) => f >= b * FB;
export const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

type St = Record<string, any>;
/** a picture from media/ in a box */
export const pic = (key: string, file: string, x: number, y: number, w: number, h: number, st: St = {}) => (
  <img key={key} src={staticFile(file)} style={{ position: "absolute", left: x, top: y, width: w, height: h, ...st }} />
);
