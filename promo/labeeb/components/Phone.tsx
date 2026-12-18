import type { ReactNode } from "react";
import { C } from "./theme";

// The device the screenshots sit in: a plain dark frame, no brand of phone. Children are laid out in the
// screenshot's own pixels (1080 x 1730: the app below the status bar, above the system bar).
export const SCREEN_W = 1080;
export const SCREEN_H = 1730;

export function Phone({ scale, x, y, children }: { scale: number; x: number; y: number; children: ReactNode }) {
  const bezel = 22;
  return (
    <div style={{
      position: "absolute", left: x - (SCREEN_W / 2 + bezel) * scale, top: y - bezel * scale,
      width: (SCREEN_W + bezel * 2) * scale, height: (SCREEN_H + bezel * 2) * scale,
      borderRadius: 92 * scale, background: "#05090F", border: `${3 * scale}px solid ${C.line}`,
      boxShadow: "0 40px 90px rgba(0,0,0,0.55)", overflow: "hidden",
    }}>
      <div style={{
        position: "absolute", left: bezel * scale, top: bezel * scale, width: SCREEN_W, height: SCREEN_H,
        transform: `scale(${scale})`, transformOrigin: "0 0", borderRadius: 72, overflow: "hidden", background: C.canvas,
      }}>{children}</div>
    </div>
  );
}
