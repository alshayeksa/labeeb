// Labeeb's own palette: the dark theme of the app (android/app/src/main/res/values/colors.xml).
export const C = {
  canvas: "#0C131D",
  panel: "#111B27",
  surface: "#162231",
  line: "#2C3E52",
  hairline: "#1E2C3B",
  muted: "#A9BBC8",
  text: "#DDE9EE",
  accent: "#5CDBC1",
  accentSoft: "#12302D",
} as const;

export const FONT = "TajawalLocal";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Arabic text typed one character at a time; Array.from keeps each code point whole. */
export function typed(text: string, frame: number, start: number, framesPerChar: number): string {
  const chars = Array.from(text);
  const n = Math.max(0, Math.min(chars.length, Math.floor((frame - start) / framesPerChar) + 1));
  return frame < start ? "" : chars.slice(0, n).join("");
}

/** The frame each character of `text` lands on, for its key tick. */
export function keyFrames(text: string, start: number, framesPerChar: number): number[] {
  return Array.from(text).map((ch, i) => (ch === " " ? -1 : start + i * framesPerChar)).filter((f) => f >= 0);
}
