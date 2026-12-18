import { interpolate } from "raea";
import { C, clamp } from "./theme";

// A touch point: a soft dot that glides between targets and rings once when it taps.
// x, y in the screenshot's pixels; `tapAge` is frames since the last tap (negative before it).
export function TapCursor({ x, y, opacity, tapAge }: { x: number; y: number; opacity: number; tapAge: number }) {
  const press = tapAge >= 0 ? interpolate(tapAge, [0, 4, 10], [1, 0.82, 1], clamp) : 1;
  const ring = tapAge >= 0 ? interpolate(tapAge, [0, 16], [0, 1], clamp) : 1;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: 0, height: 0, opacity }}>
      <div style={{
        position: "absolute", left: -60 - 50 * ring, top: -60 - 50 * ring, width: 120 + 100 * ring, height: 120 + 100 * ring,
        borderRadius: 999, border: `5px solid ${C.accent}`, opacity: tapAge >= 0 ? 1 - ring : 0,
      }} />
      <div style={{
        position: "absolute", left: -48, top: -48, width: 96, height: 96, borderRadius: 999,
        background: "rgba(221,233,238,0.32)", border: "4px solid rgba(221,233,238,0.85)",
        transform: `scale(${press})`, boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
      }} />
    </div>
  );
}
