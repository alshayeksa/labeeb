// The room: paper with soft colour moving in it. Its job is to say what the card is wearing: the colours are taken
// from the art of the look in front (BOARD.md, the cast). Only gradients, no filters. The same mechanism as the air
// in stet's and onoma's kit/field.tsx, with one palette a look.
import { FPS } from "./core";

export type Mood = { base: string; c: [string, string, string, string]; a: number };
export const MOODS: Record<string, Mood> = {
  // the trouble: the night with its colour drained, cold and grey
  noise: { base: "#0B1017", c: ["#1A2430", "#18202B", "#202A36", "#151D27"], a: 0.8 },
  // the app's own night, teal moving in it: where the hint lives
  night: { base: "#0A1119", c: ["#0F3A3A", "#122C42", "#15324A", "#0E3B37"], a: 0.75 },
  // after a hint lands: the same night, a little lit
  lit: { base: "#0C1620", c: ["#17524A", "#173A55", "#1D4A5C", "#14524A"], a: 0.8 },
};
const rgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (ws: [Mood, number][], pick: (m: Mood) => string) => {
  const o = [0, 0, 0]; let t = 0;
  for (const [m, w] of ws) { const c = rgb(pick(m)); o[0] += c[0] * w; o[1] += c[1] * w; o[2] += c[2] * w; t += w; }
  return o.map((v) => Math.round(v / (t || 1)));
};
/** how dark the room is, 0 (paper) to 1 (night): type that sits on the room reads it to choose its own colour */
export const dark = (ws: [Mood, number][]) => { const b = mix(ws, (m) => m.base); return 1 - Math.min(1, (0.3 * b[0] + 0.59 * b[1] + 0.11 * b[2]) / 235); };
const BLOBS: [number, number, number, number, number, number, number, number, number, number, number][] = [
  [0.22, 0.20, 0.10, 0.06, 1300, 1500, 0.21, 0.17, 0.0, 18, 0],
  [0.85, 0.36, 0.08, 0.07, 1200, 1400, 0.17, 0.23, 1.3, -12, 1],
  [0.70, 0.80, 0.12, 0.05, 1300, 1500, 0.19, 0.15, 2.1, 10, 2],
  [0.15, 0.70, 0.09, 0.06, 1100, 1300, 0.23, 0.20, 3.4, -20, 3],
  [0.50, 0.50, 0.16, 0.08, 1000, 1200, 0.13, 0.11, 4.2, 0, 1],
];
/** the room at frame f. `ws`: how much of each mood is in it; (dx, dy): how far it lags behind the camera */
export function field(f: number, ws: [Mood, number][], w: number, h: number, dx = 0, dy = 0) {
  const t = f / FPS, out: any[] = [];
  const base = mix(ws, (m) => m.base), tot = ws.reduce((a, [, k]) => a + k, 0) || 1, alpha = ws.reduce((a, [m, k]) => a + m.a * k, 0) / tot;
  out.push(<div key="fbase" style={{ position: "absolute", left: 0, top: 0, width: w, height: h, background: `rgb(${base.join(",")})` }} />);
  BLOBS.forEach(([x0, y0, ax, ay, bw, bh, wx, wy, ph, rot, ci], i) => {
    const c = mix(ws, (m) => m.c[ci]).join(","), a = alpha * (i === 4 ? 0.5 : 1);
    const cx = (x0 + ax * Math.sin(wx * t * 2 + ph)) * w + dx, cy = (y0 + ay * Math.cos(wy * t * 2 + ph * 1.7)) * h + dy;
    out.push(<div key={`fb${i}`} style={{ position: "absolute", left: cx - bw / 2, top: cy - bh / 2, width: bw, height: bh, transform: `rotate(${(rot + 8 * Math.sin(0.11 * t * 2 + ph)).toFixed(2)}deg)`,
      background: `radial-gradient(closest-side, rgba(${c},${a.toFixed(3)}) 0%, rgba(${c},${(a * 0.86).toFixed(3)}) 22%, rgba(${c},${(a * 0.5).toFixed(3)}) 50%, rgba(${c},${(a * 0.15).toFixed(3)}) 78%, rgba(${c},0) 100%)` }} />);
  });
  return out;
}
/** grain over everything, new every frame */
export function grain(f: number, w: number, h: number, opacity = 0.2, blend = "overlay") {
  return (
    <svg key="grain" style={{ position: "absolute", left: 0, top: 0, mixBlendMode: blend, opacity }} width={w} height={h}>
      <filter id={`grainF${blend}`}><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={String((f % 97) + 1)} /><feColorMatrix type="saturate" values="0" /></filter>
      <rect width={w} height={h} filter={`url(#grainF${blend})`} />
    </svg>
  );
}
