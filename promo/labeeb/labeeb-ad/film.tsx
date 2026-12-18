// Labeeb: a launch film for TikTok and Reels (BOARD.md). One component reads the frame; everything else is a plain
// function of it. `offset` (frames) lets `vd render --from A --to B` draw only a stretch.
//
// One world, one camera: the article page sits at world y PAGE_Y, the assistant panel below it at ASSIST_Y. The words
// and the star are drawn on the frame itself, over the world. Every beat is sound.py's (kit/times.gen.ts).
import { AbsoluteFill, staticFile, useCurrentFrame } from "raea";
import score from "./score.json" with { type: "json" };
import { CLOCK, TIMES as TM } from "./kit/times.gen";
import { C, FB, FONT, FONTS, arr, clamp01, glide, inOutCubic, inOutSine, lerp, on, outCubic, ramp, rnd } from "./kit/core";
import { MOODS, field, grain, type Mood } from "./kit/field";
import { SCREEN, ASSIST, TAB_CARDS, TABS_H } from "./screens";

const S = score as unknown as { width: number; height: number };
export const FPS = CLOCK.FPS, W = S.width, H = S.height, FRAMES = CLOCK.BEATS * CLOCK.FB;

// ---- the world
const PAGE_Y = 560;                                   // the page's top edge, world = frame at the start
const SH = SCREEN.h;                                  // a screen capture's height (it is drawn 1080 wide, its own size)
const AS = 0.86;                                      // the assistant panel's scale (its capture is 1013 wide)
const ASSIST_X = (W - ASSIST.w * AS) / 2, ASSIST_Y = PAGE_Y + SH + 260;
const ASSIST_H = ASSIST.h * AS;

/** the framings: [beat, world y held at the frame's y `ay`, ay, zoom, frames the move takes] */
const PAGE_MID = PAGE_Y + SH / 2;
const ALL_MID = (PAGE_Y + ASSIST_Y + ASSIST_H) / 2;
const CAM: number[][] = [
  [0, PAGE_MID, PAGE_MID, 1.0, 1],
  [0.2, PAGE_MID, PAGE_MID, 1.035, 150],                                  // the racing page, pressing in
  [TM.DROP, PAGE_MID, PAGE_MID, 1.0, 50],                                 // the same page, held still for the hint
  [TM.AGO, ASSIST_Y + ASSIST_H / 2, 560 + ASSIST_H / 2, 1.0, 54],          // carried down to the assistant
  [TM.ASK - 0.6, ASSIST_Y + (ASSIST.bubble.top + 420) * AS, 1060, 1.14, 60],   // closer as the question is asked
  [TM.ANSWER + 0.3, ASSIST_Y + (ASSIST.answer.top + 330) * AS, 1080, 1.1, 180],   // in on the answer as it arrives
  [TM.PGO, ALL_MID, 1170, 0.3, 72],                                        // back: every screen of the film, small
  [TM.END, ALL_MID, 1170, 0.24, 80],
];
const CREEP = 0.016;                                  // a held frame keeps pressing in a little: it breathes, it never stops
function camera(f: number) {
  let c = CAM[0].slice(1, 4), since = 0;
  for (let i = 1; i < CAM.length; i++) {
    const start = CAM[i][0] * FB;
    if (f < start - 1) break;
    c[2] *= 1 + (CREEP * (start - since)) / 60;         // the creep gathered so far is where the next move starts from
    const k = inOutCubic(clamp01((f - start + 1) / CAM[i][4]));
    c = [lerp(c[0], CAM[i][1], k), lerp(c[1], CAM[i][2], k), lerp(c[2], CAM[i][3], k)];
    since = start;
  }
  return { cy: c[0], ay: c[1], z: c[2] * (1 + (CREEP * Math.max(0, f - since)) / 60) };
}

// ---- the ground: which mood the night is in
function moods(f: number): [Mood, number][] {
  const noise = 1 - glide(f, TM.HUSH, 30);
  const lit = Math.max(0, ...[TM.RCLEAR, TM.ANSWER, TM.LOGO].map((b) => on(f, b) ? Math.exp(-(f - b * FB) / 140) * glide(f, b, 20) : 0));
  return [[MOODS.noise, noise], [MOODS.night, (1 - noise) * (1 - lit * 0.8)], [MOODS.lit, (1 - noise) * lit * 0.8]];
}

// ---- the words: a line arrives a word at a time on its beats, Arabic words kept whole (never split by letter)
function line(key: string, f: number, words: string[], beats: number[], y: number, size: number, out: number,
  opts: { mint?: number[]; color?: string; weight?: number } = {}) {
  if (f < beats[0] * FB - 2) return null;
  const leave = glide(f, out, 18);
  if (leave >= 1) return null;
  return (
    <div key={key} style={{ position: "absolute", left: 140, right: 140, top: y, height: size * 1.4, display: "flex", flexDirection: "row",
      direction: "rtl", justifyContent: "center", alignItems: "center", gap: Math.round(size * 0.26), opacity: 1 - leave,
      transform: `translateY(${(-26 * leave).toFixed(2)}px)` }}>
      {words.map((w, i) => {
        const k = arr(f, beats[Math.min(i, beats.length - 1)], 22);
        return <span key={i} style={{ fontFamily: FONT, fontWeight: opts.weight ?? 700, fontSize: size, lineHeight: 1.25, whiteSpace: "nowrap",
          color: opts.mint?.includes(i) ? C.mint : (opts.color ?? C.white), opacity: k, transform: `translateY(${((1 - k) * 30).toFixed(2)}px)` }}>{w}</span>;
      })}
    </div>
  );
}

// ---- the star: one point of mint light. Its path is [beat, x, y, frames to get there]; positions on the frame
const LOGO = { x: 390, y: 600, s: 300 };                                  // the mark at the end; its eye's star is at (0.505, 0.395) of it
const EYE = { x: LOGO.x + LOGO.s * 0.505, y: LOGO.y + LOGO.s * 0.395 };
function starPath(f: number, cam: ReturnType<typeof camera>) {
  const toFrame = (wx: number, wy: number) => ({ x: 540 + (wx - 540) * cam.z, y: cam.ay + (wy - cam.cy) * cam.z });
  const reader = toFrame(SCREEN.reader.x, PAGE_Y + SCREEN.reader.y);
  const send = toFrame(ASSIST_X + ASSIST.send.x * AS, ASSIST_Y + ASSIST.send.y * AS);
  const P: [number, number, number, number][] = [
    [TM.STAR, 540, 760, 1],
    [TM.DROP, 540, 640, 40],                                 // lifts off the name, under the words
    [TM.RTAP - 1.0, reader.x, reader.y, 50],                // down to the reading button
    [TM.AGO + 0.2, 540, 500, 46],                           // carried down with the camera
    [TM.ASK - 0.9, send.x, send.y, 44],                     // to the send button
  ];
  let x = P[0][1], y = P[0][2];
  for (let i = 1; i < P.length; i++) {
    const s = P[i][0] * FB; if (f < s - 1) break;
    const k = inOutCubic(clamp01((f - s + 1) / P[i][3]));
    x = lerp(x, P[i][1], k); y = lerp(y, P[i][2], k);
  }
  // held on the reading button / send button while the camera moves under it: follow the world
  if (on(f, TM.RTAP - 1.0 + P[2][3] / FB) && f < TM.AGO * FB) { const r = toFrame(SCREEN.reader.x, PAGE_Y + SCREEN.reader.y); x = r.x; y = r.y; }
  if (on(f, TM.ASK - 0.9 + P[4][3] / FB) && f < TM.PGO * FB) { x = send.x; y = send.y; }
  // privacy: the star circles the screens once, drawing the orbit
  if (on(f, TM.PGO + 0.3)) {
    const k = orbitK(f), e = ellipse(k);
    const lead = glide(f, TM.PGO + 0.3, 40);
    x = lerp(x, e.x, lead); y = lerp(y, e.y, lead);
  }
  // home: into the eye of the mark
  if (on(f, TM.END)) { const k = glide(f, TM.END + 0.15, 44); x = lerp(x, EYE.x, k); y = lerp(y, EYE.y, k); }
  return { x, y };
}
const ORBIT = { cx: 540, cy: 1170, rx: 380, ry: 560 };
const orbitK = (f: number) => inOutSine(clamp01((f - (TM.PGO + 0.3) * FB) / ((TM.END - TM.PGO - 0.5) * FB)));
const ellipse = (k: number) => { const a = -Math.PI / 2 - k * Math.PI * 2; return { x: ORBIT.cx + ORBIT.rx * Math.cos(a), y: ORBIT.cy + ORBIT.ry * Math.sin(a) }; };

function star(f: number, cam: ReturnType<typeof camera>) {
  if (f < TM.STAR * FB) return null;
  const { x, y } = starPath(f, cam);
  const born = arr(f, TM.STAR, 30);
  const taps = [TM.RTAP, TM.ASK].map((b) => f - b * FB);
  const press = taps.reduce((m, t) => (t >= 0 && t < 14 ? Math.min(m, 1 - 0.35 * Math.sin((Math.PI * t) / 14)) : m), 1);
  const merge = glide(f, TM.LOGO + 0.4, 30);                      // it becomes the eye's own star
  const tw = 1 + 0.08 * Math.sin(f / 9) + 0.05 * Math.sin(f / 4.3);  // a star twinkles a little
  const r = 13 * born * press;
  const out: any[] = [];
  for (const t of taps) if (t >= 0 && t < 30) {
    const k = outCubic(t / 30);
    out.push(<div key={`ring${t}`} style={{ position: "absolute", left: x - 20 - 70 * k, top: y - 20 - 70 * k, width: 40 + 140 * k, height: 40 + 140 * k,
      borderRadius: "50%", border: `4px solid ${C.mint}`, opacity: 1 - k }} />);
  }
  out.push(<div key="halo" style={{ position: "absolute", left: x - 90 * tw, top: y - 90 * tw, width: 180 * tw, height: 180 * tw, borderRadius: "50%",
    background: "radial-gradient(closest-side, rgba(92,219,193,0.55), rgba(92,219,193,0.18) 45%, rgba(92,219,193,0) 100%)", opacity: born * (1 - merge * 0.6) }} />);
  out.push(<div key="core" style={{ position: "absolute", left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: "50%",
    background: "radial-gradient(closest-side, #FFFFFF, #CFFBF0 45%, #5CDBC1 100%)", opacity: 1 - merge }} />);
  return out;
}

// ---- a screen: a real capture, drawn at its own size, rounded, with a hairline
function screenBox(key: string, x: number, y: number, w: number, h: number, children: any, st: Record<string, any> = {}) {
  return (
    <div key={key} style={{ position: "absolute", left: x, top: y, width: w, height: h, borderRadius: 56, overflow: "hidden",
      border: `2px solid ${C.line}`, background: C.night, boxShadow: "0 40px 120px rgba(0,0,0,0.55)", ...st }}>{children}</div>
  );
}
const img = (file: string, x: number, y: number, w: number, h: number, st: Record<string, any> = {}) =>
  <img src={staticFile(file)} style={{ position: "absolute", left: x, top: y, width: w, height: h, ...st }} />;

function page(f: number) {
  // the trouble: it scrolls too fast; on the hush it goes; at the drop it comes back, still, for the hint
  const scroll = -340 * inOutSine(clamp01(f / (TM.HUSH * FB))) * (1 - glide(f, TM.DROP - 0.6, 40));
  const vis = (1 - glide(f, TM.HUSH, 20)) + arr(f, TM.DROP - 0.2, 40);
  const rise = 60 * (1 - arr(f, TM.DROP - 0.2, 40)) * (on(f, TM.HUSH + 1) ? 1 : 0);
  // reading mode: from the star's touch the page opens into its reading view, in place
  const t = f - TM.RCLEAR * FB;
  const R = t <= 0 ? 0 : 2300 * outCubic(clamp01(t / 46));
  const rx = SCREEN.reader.x, ry = SCREEN.reader.y;
  const readScroll = -260 * inOutSine(clamp01((f - TM.RREAD * FB) / ((TM.AGO - TM.RREAD) * FB)));
  return screenBox("page", 0, PAGE_Y + rise, W, SH, <>
    {img("app/screen-page.png", 0, scroll, W, SH)}
    {/* the menu: the page dims and the sheet rises, as the app draws it */}
    {on(f, TM.MENU) ? <>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: SH, background: "#000", opacity: SCREEN.dim * ramp(f, TM.MENU, 20) }} />
      <div style={{ position: "absolute", left: 0, top: SCREEN.sheetTop + (SH - SCREEN.sheetTop) * (1 - arr(f, TM.MENU, 30)), width: W, height: SH - SCREEN.sheetTop, overflow: "hidden" }}>
        {img("app/screen-menu.png", 0, -SCREEN.sheetTop, W, SH)}
      </div>
    </> : null}
    {R > 0 ? <div style={{ position: "absolute", left: rx - R, top: ry - R, width: 2 * R, height: 2 * R, borderRadius: "50%", overflow: "hidden" }}>
      {img("app/screen-reader.png", R - rx, R - ry + readScroll, W, SH)}
    </div> : null}
  </>, { opacity: clamp01(vis) * (1 - glide(f, TM.AGO, 30) + glide(f, TM.PGO, 40)) });
}

function tabs(f: number) {
  // real tab cards from the tabs screen, piling up over the page; gone on the hush
  const gone = glide(f, TM.HUSH, 16);
  if (gone >= 1) return null;
  const spots = [[150, 760, -7], [610, 700, 6], [330, 1040, 4], [700, 1110, -5], [470, 880, -2]];
  return TAB_CARDS.slice(0, TM.TABS.length).map((c, i) => {
    const b = TM.TABS[i], k = arr(f, b, 18);
    if (k <= 0) return null;
    const [x, y, r] = spots[i], s = 0.74;
    return (
      <div key={`tab${i}`} style={{ position: "absolute", left: x - (c.w * s) / 2, top: y + (1 - k) * 700, width: c.w * s, height: c.h * s,
        borderRadius: 26, overflow: "hidden", border: `2px solid ${C.line}`, boxShadow: "0 30px 80px rgba(0,0,0,0.6)",
        transform: `rotate(${(r * k).toFixed(2)}deg) scale(${(0.9 + 0.1 * k).toFixed(3)})`, opacity: k * (1 - gone) }}>
        {img("app/screen-tabs.png", -c.x * s, -c.y * s, W * s, TABS_H * s)}
      </div>
    );
  });
}

function assistant(f: number) {
  // the panel: its chrome from the carry, the question on the tap, the answer a line at a time
  if (f < (TM.AGO - 0.5) * FB) return null;
  const w = ASSIST.w * AS, h = ASSIST_H;
  const qk = arr(f, TM.ASK + 0.1, 24);
  const ans = clamp01((f - TM.ANSWER * FB) / ((TM.ASAY2[0] - TM.ANSWER + 1.2) * FB));
  const revealTo = ASSIST.answer.top + (ASSIST.answer.bottom - ASSIST.answer.top) * inOutSine(ans);
  const band = (top: number, bottom: number, st: Record<string, any> = {}) => (
    <div style={{ position: "absolute", left: 0, top: top * AS, width: w, height: (bottom - top) * AS, overflow: "hidden", ...st }}>
      {img("app/assistant-panel.png", 0, -top * AS, w, ASSIST.h * AS)}
    </div>
  );
  return screenBox("assist", ASSIST_X, ASSIST_Y, w, h, <>
    <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, background: "#17181C" }} />
    {band(0, ASSIST.bubble.top)}
    {band(ASSIST.bubble.top, ASSIST.bubble.bottom, { opacity: qk, transform: `translateY(${((1 - qk) * 40).toFixed(1)}px)` })}
    {revealTo > ASSIST.answer.top ? band(ASSIST.answer.top, revealTo) : null}
    {band(ASSIST.input.top, ASSIST.h)}
  </>);
}

function orbit(f: number) {
  // the line the star draws round every screen of the film: the orbit of the mark
  if (f < (TM.PGO + 0.3) * FB) return null;
  const k = orbitK(f), n = 90, gone = glide(f, TM.END, 40);
  const dots: any[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / n; if (u > k) break;
    const e = ellipse(u), pull = gone;                                        // at the end they gather into the eye
    const x = lerp(e.x, EYE.x, pull), y = lerp(e.y, EYE.y, pull);
    dots.push(<div key={`o${i}`} style={{ position: "absolute", left: x - 4, top: y - 4, width: 8, height: 8, borderRadius: "50%", background: C.mint, opacity: 0.75 * (1 - gone) }} />);
  }
  return dots;
}

function name(f: number) {
  // the name, under the star, with the first chord
  if (f < TM.NAME * FB - 2 || f > (TM.DROP + 1) * FB) return null;
  const k = arr(f, TM.NAME, 30), sk = arr(f, TM.SUB, 24), out = glide(f, TM.DROP - 0.9, 22);
  const breathe = 1 + 0.035 * clamp01((f - TM.NAME * FB) / (3 * FB));
  return (
    <div key="name" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, opacity: 1 - out, transformOrigin: "540px 900px", transform: `scale(${breathe.toFixed(5)})` }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 830, textAlign: "center", fontFamily: FONT, fontWeight: 700, fontSize: 230, lineHeight: 1.2,
        color: C.white, opacity: k, transform: `translateY(${((1 - k) * 40).toFixed(1)}px)` }}>لبيب</div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1130, textAlign: "center", fontFamily: FONT, fontWeight: 500, fontSize: 56, lineHeight: 1.3,
        color: C.muted, opacity: sk, transform: `translateY(${((1 - sk) * 24).toFixed(1)}px)` }}>متصفح عربي بمساعد ذكي</div>
    </div>
  );
}

const endDrift = (f: number) => 1 + 0.045 * clamp01((f - TM.LOGO * FB) / ((CLOCK.BEATS - TM.LOGO) * FB));
function endCard(f: number) {
  if (f < TM.LOGO * FB - 2) return null;
  const k = arr(f, TM.LOGO, 36);
  const glow = 0.5 + 0.5 * Math.sin((f - TM.LOGO * FB) / 22);            // the eye stays alive in the hold
  return (
    <div key="end" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "540px 960px", transform: `scale(${endDrift(f).toFixed(5)})` }}>
      <div style={{ position: "absolute", left: LOGO.x, top: LOGO.y, width: LOGO.s, height: LOGO.s, borderRadius: 68, overflow: "hidden",
        opacity: k, transform: `scale(${(0.86 + 0.14 * k).toFixed(4)})`, boxShadow: "0 30px 90px rgba(0,0,0,0.6)" }}>
        {img("app/icon.png", 0, 0, LOGO.s, LOGO.s)}
      </div>
      <div style={{ position: "absolute", left: EYE.x - 60, top: EYE.y - 60, width: 120, height: 120, borderRadius: "50%",
        background: "radial-gradient(closest-side, rgba(160,255,235,0.55), rgba(92,219,193,0) 100%)", opacity: k * (0.35 + 0.35 * glow) }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 952, display: "flex", flexDirection: "row", direction: "rtl", justifyContent: "center",
        alignItems: "center", gap: 34, opacity: arr(f, TM.TITLE, 26), transform: `translateY(${((1 - arr(f, TM.TITLE, 26)) * 30).toFixed(1)}px)` }}>
        <span style={{ fontFamily: FONT, fontWeight: 700, fontSize: 124, lineHeight: 1.2, color: C.white }}>لبيب</span>
        <span style={{ fontFamily: FONT, fontWeight: 400, fontSize: 104, lineHeight: 1.2, color: C.muted }}>|</span>
        <span style={{ fontFamily: FONT, fontWeight: 700, fontSize: 116, lineHeight: 1.2, color: C.white, direction: "ltr" }}>Labeeb</span>
      </div>
    </div>
  );
}

export function Film({ offset = 0, finish = true, step = 1 }: { offset?: number; finish?: boolean; step?: number }) {
  const raw = useCurrentFrame(), f = raw * step + offset;      // step 2: the 30 fps delivery draws every other frame of the 60 fps film
  const cam = camera(f);
  const worldGone = glide(f, TM.END + 0.2, 40);
  return (
    <AbsoluteFill style={{ background: C.night, fontFamily: FONT }}>
      <style>{FONTS}</style>
      {field(f, moods(f), W, H, 0, -(cam.cy - PAGE_MID) * 0.04)}
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "0 0", opacity: 1 - worldGone,
        transform: `translate(${(540 - 540 * cam.z).toFixed(3)}px, ${(cam.ay - cam.cy * cam.z).toFixed(3)}px) scale(${cam.z.toFixed(5)})` }}>
        {page(f)}
        {assistant(f)}
      </div>
      {tabs(f)}
      {/* a band of night behind the words, so they read over whatever the camera brings up */}
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: 640, background: `linear-gradient(180deg, rgba(10,17,25,1) 0%, rgba(10,17,25,1) 84%, rgba(10,17,25,0) 100%)`,
        opacity: 1 - glide(f, TM.PGO, 30) }} />
      {orbit(f)}
      {line("say1", f, ["الويب", "يقول", "الكثير."], TM.SAY1, 330, 92, TM.HUSH - 0.3)}
      {name(f)}
      {line("rsay1", f, ["إشارة،"], [TM.RSAY[0]], 300, 88, TM.AGO - 0.4, { mint: [0] })}
      {line("rsay2", f, ["وتهدأ", "الصفحة."], [TM.RSAY[1], TM.RSAY[1] + 0.3], 420, 88, TM.AGO - 0.4)}
      {line("asay", f, ["كل", "فكرة", "تبدأ", "بسؤال"], TM.ASAY, 320, 86, TM.ASAY2[0] - 0.5, { mint: [3] })}
      {line("asay2", f, ["من البحث", "إلى الفكرة"], TM.ASAY2, 320, 86, TM.PGO - 0.3, { mint: [1] })}
      {line("note", f, ["اختياري، بمفتاح API من مزوّدك"], [TM.NOTE], 448, 54, TM.PGO - 0.3, { color: C.muted, weight: 500 })}
      {line("psay", f, ["بياناتك", "في", "جهازك."], [TM.PSAY[0], TM.PSAY[0] + 0.25, TM.PSAY[0] + 0.5], 300, 92, TM.END - 0.2, { mint: [2] })}
      {line("psay2", f, ["لا حساب.", "لا تتبّع."], [TM.PSAY[1], TM.PSAY[2]], 438, 58, TM.END - 0.2, { color: C.muted, weight: 500 })}
      {endCard(f)}
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "540px 960px", transform: `scale(${endDrift(f).toFixed(5)})` }}>
        {line("tag", f, ["اللبيب", "بالإشارة", "يفهم"], [TM.LINE, TM.LINE + 0.5, TM.LINE + 1.0], 1100, 62, 99, { color: C.mint, weight: 500 })}
        {line("avail", f, ["iPhone · Windows · macOS"], [TM.AVAIL], 1196, 54, 99, { color: C.muted, weight: 500 })}
      </div>
      {star(f, cam)}
      {finish ? grain(f, W, H, 0.16) : null}
      {/* a faint plain grain dithers the near-blacks of the ground, so the encode cannot band them into blocks */}
      {finish ? <img src={staticFile(`noise-${raw % 4}.png`)} style={{ position: "absolute", left: 0, top: 0, width: W, height: H, opacity: 0.035 }} /> : null}
    </AbsoluteFill>
  );
}
