// «لبيب | Labeeb» launch ad: 1080 x 1920, 30 fps, 24 s (720 frames), for TikTok and Reels.
// Real interface only: the three screens are the Arabic Google Play screenshots (home, tabs, a page), cropped
// below the status bar and above the system bar. Nothing the app doesn't do is shown or said.
//
//   0–4 s    close on the search bar, its caret blinking; «كل فكرة تبدأ بسؤال» types on above it
//   4–9 s    «كيف أبدأ مشروعي؟» types into the bar; the camera pulls back to the whole home screen
//   9–17 s   tap the tabs button → the tabs screen; tap a tab → its page, push in on the address bar;
//            «من البحث إلى الفكرة»
//   17–24 s  the logo, «لبيب | Labeeb», «متصفح لبيب» and the question gather; still from 20.8 s to the end
import {
  AbsoluteFill, Audio, Composition, Easing, Img, Mix, Sequence, interpolate, registerRoot, staticFile, useCurrentFrame,
} from "raea";
import { Fonts } from "./components/Fonts";
import { Phone, SCREEN_H, SCREEN_W } from "./components/Phone";
import { SearchText } from "./components/SearchText";
import { TapCursor } from "./components/TapCursor";
import { C, FONT, clamp, keyFrames, typed } from "./components/theme";

const FPS = 30;
const FRAMES = 24 * FPS;

const HOME = staticFile("home.png");
const TABS = staticFile("tabs.png");
const PAGE = staticFile("page.png");
const ICON = staticFile("icon.png");
const KEYS = [1, 2, 3, 4].map((k) => staticFile(`sfx-key-${k}.wav`));
const TAP = staticFile("sfx-tap.wav");
const WHOOSH = staticFile("sfx-whoosh.wav");

// each effect's Sequence is exactly as long as its file (tools/make-sfx.py): 45 ms, 120 ms, 700 ms
const SFX_FRAMES: Record<string, number> = { ...Object.fromEntries(KEYS.map((k) => [k, 1])), [TAP]: 3, [WHOOSH]: 21 };

const OUT = Easing.out(Easing.cubic);
const INOUT = Easing.inOut(Easing.cubic);

// ---- the words, and when they're typed ----
const LINE_1 = "كل فكرة تبدأ بسؤال";
const LINE_1_AT = 12, LINE_1_RATE = 3;
const QUERY = "كيف أبدأ مشروعي؟";
const QUERY_AT = 140, QUERY_RATE = 4;
const LINE_2 = "من البحث إلى الفكرة";

// ---- where the phone sits: K is the screenshot's scale on the canvas, PHONE_TOP the screen's top edge ----
const K = 0.56;
const PHONE_TOP = 480;
const canvasY = (sy: number) => PHONE_TOP + sy * K;
const BAR_Y = 1625;                 // the search / address bar's middle, in screenshot pixels
const PHONE_MID = canvasY(SCREEN_H / 2);

// ---- the taps (frames) and what they open ----
const TAP_TABS = 278, TAP_TAB = 362, TAP_BAR = 452;

// ---- the camera: the canvas point (540, fy) is shown at (540, ty), magnified z times; one continuous move ----
const CAM_F = [0, 120, 172, 256, 296, 386, 412, 428, 486, 514, 578];
const CAM_Z = [1.70, 1.76, 1.76, 1.0, 1.0, 1.18, 1.0, 1.0, 1.55, 1.55, 0.86];
const CAM_FY = [canvasY(BAR_Y), canvasY(BAR_Y), canvasY(BAR_Y), PHONE_MID, PHONE_MID, PHONE_MID - 80, PHONE_MID, PHONE_MID, canvasY(BAR_Y), canvasY(BAR_Y), PHONE_MID];
const CAM_TY = [990, 990, 990, PHONE_MID, PHONE_MID, PHONE_MID - 20, PHONE_MID, PHONE_MID, 1080, 1080, 960];
const cam = (f: number, v: number[]) => interpolate(f, CAM_F, v, { ...clamp, easing: INOUT });

// ---- the touch point, in screenshot pixels ----
const CUR_F = [250, 258, 276, 300, 350, 396, 446];
const CUR_X = [660, 660, 100, 100, 790, 790, 560];
const CUR_Y = [1625, 1625, 1624, 1624, 540, 540, 1625];

function Headline({ text, frame, typedFrom, rate, riseFrom, outFrom }: {
  text: string; frame: number; typedFrom?: number; rate?: number; riseFrom?: number; outFrom: number;
}) {
  // the last word in the accent, the rest in the text colour
  const words = text.split(" ");
  const last = words.pop()!;
  const head = words.join(" ") + " ";
  let shownHead = head, shownLast = last, opacity = 1, y = 0;
  if (typedFrom !== undefined) {
    const s = typed(text, frame, typedFrom, rate!);
    shownHead = s.slice(0, head.length);
    shownLast = s.length > head.length ? s.slice(head.length) : "";
  }
  if (riseFrom !== undefined) {
    opacity = interpolate(frame, [riseFrom, riseFrom + 14], [0, 1], clamp);
    y = interpolate(frame, [riseFrom, riseFrom + 18], [26, 0], { ...clamp, easing: OUT });
  }
  opacity *= interpolate(frame, [outFrom, outFrom + 12], [1, 0], clamp);
  y += interpolate(frame, [outFrom, outFrom + 12], [0, -18], { ...clamp, easing: Easing.in(Easing.cubic) });
  return (
    <div style={{
      position: "absolute", left: 90, right: 90, top: 292, height: 130, display: "flex", justifyContent: "center",
      alignItems: "center", direction: "rtl", opacity, transform: `translateY(${y}px)`,
    }}>
      <span style={{ fontFamily: FONT, fontWeight: 700, fontSize: 82, lineHeight: 1.2, color: C.text, whiteSpace: "pre" }}>
        {shownHead}<span style={{ color: C.accent }}>{shownLast}</span>
      </span>
    </div>
  );
}

function Screens({ f }: { f: number }) {
  // home → tabs at the first tap, tabs → page at the second: a short crossfade with a slight settle
  const tabsIn = interpolate(f, [TAP_TABS + 4, TAP_TABS + 16], [0, 1], { ...clamp, easing: OUT });
  const pageIn = interpolate(f, [TAP_TAB + 6, TAP_TAB + 20], [0, 1], { ...clamp, easing: OUT });
  const full = { position: "absolute" as const, left: 0, top: 0, width: SCREEN_W, height: SCREEN_H };
  // the close-up: everything but the search bar is held down under a scrim until the camera pulls back
  const scrim = interpolate(f, [176, 236], [0.86, 0], { ...clamp, easing: INOUT });
  const caretOn = (f >= QUERY_AT - 6 && f < QUERY_AT + Array.from(QUERY).length * QUERY_RATE + 8) || Math.floor(f / 15) % 2 === 0;
  return (
    <>
      <Img src={HOME} style={full} />
      <div style={{ ...full, background: C.canvas, opacity: scrim }} />
      <div style={{ position: "absolute", left: 160, top: 1530, width: 760, height: 190, overflow: "hidden" }}>
        <Img src={HOME} style={{ position: "absolute", left: -160, top: -1530, width: SCREEN_W, height: SCREEN_H }} />
      </div>
      <SearchText text={typed(QUERY, f, QUERY_AT, QUERY_RATE)} caretOn={f < CUR_F[0] + 10 && caretOn} />
      <Img src={TABS} style={{ ...full, opacity: tabsIn, transform: `scale(${1.04 - 0.04 * tabsIn})` }} />
      <Img src={PAGE} style={{ ...full, opacity: pageIn, transform: `scale(${1.04 - 0.04 * pageIn})` }} />
      <div style={{ position: "absolute", left: 179, top: 1549, width: 722, height: 151, borderRadius: 76, border: `5px solid ${C.accent}`, opacity: interpolate(f, [TAP_BAR + 2, TAP_BAR + 14, 500, 512], [0, 0.9, 0.9, 0], clamp) }} />
      <TapCursor
        x={interpolate(f, CUR_F, CUR_X, { ...clamp, easing: INOUT })}
        y={interpolate(f, CUR_F, CUR_Y, { ...clamp, easing: INOUT })}
        opacity={interpolate(f, [CUR_F[0], CUR_F[0] + 8, TAP_BAR + 8, TAP_BAR + 18], [0, 1, 1, 0], clamp)}
        tapAge={f >= TAP_BAR ? f - TAP_BAR : f >= TAP_TAB ? f - TAP_TAB : f >= TAP_TABS ? f - TAP_TABS : -1}
      />
    </>
  );
}

function EndCard({ f }: { f: number }) {
  const rise = (at: number) => ({
    opacity: interpolate(f, [at, at + 16], [0, 1], clamp),
    transform: `translateY(${interpolate(f, [at, at + 22], [28, 0], { ...clamp, easing: OUT })}px)`,
  });
  const logoScale = interpolate(f, [560, 592], [0.9, 1], { ...clamp, easing: OUT });
  return (
    <AbsoluteFill style={{ alignItems: "center", direction: "rtl" }}>
      <div style={{
        position: "absolute", top: 520, left: 540 - 140, width: 280, height: 280, borderRadius: 64, overflow: "hidden",
        opacity: interpolate(f, [560, 580], [0, 1], clamp), transform: `scale(${logoScale})`,
        boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
      }}>
        <Img src={ICON} style={{ width: 280, height: 280 }} />
      </div>
      <div style={{ position: "absolute", top: 860, left: 0, right: 0, display: "flex", justifyContent: "center", ...rise(582) }}>
        <div style={{ display: "flex", flexDirection: "row", direction: "rtl", alignItems: "center", gap: 30 }}>
          <span style={{ fontFamily: FONT, fontWeight: 700, fontSize: 108, lineHeight: 1.15, color: C.text }}>لبيب</span>
          <span style={{ fontFamily: FONT, fontWeight: 400, fontSize: 92, lineHeight: 1.15, color: C.muted }}>|</span>
          <span style={{ fontFamily: FONT, fontWeight: 700, fontSize: 100, lineHeight: 1.15, color: C.text, direction: "ltr" }}>Labeeb</span>
        </div>
      </div>
      <div style={{ position: "absolute", top: 1010, left: 0, right: 0, textAlign: "center", ...rise(596) }}>
        <span style={{ fontFamily: FONT, fontWeight: 500, fontSize: 56, lineHeight: 1.2, color: C.accent }}>متصفح لبيب</span>
      </div>
      <div style={{ position: "absolute", top: 1128, left: 0, right: 0, display: "flex", justifyContent: "center", ...rise(606) }}>
        <div style={{
          width: 600, height: 104, borderRadius: 52, background: C.surface, border: `3px solid ${C.line}`,
          display: "flex", flexDirection: "row", direction: "rtl", alignItems: "center", justifyContent: "center", gap: 8,
        }}>
          <span style={{ fontFamily: FONT, fontWeight: 500, fontSize: 42, lineHeight: 1, color: C.muted }}>{QUERY}</span>
          <div style={{ width: 4, height: 50, borderRadius: 2, background: C.accent }} />
        </div>
      </div>
    </AbsoluteFill>
  );
}

function Sfx({ at, src, gainDb, name }: { at: number; src: string; gainDb: number; name: string }) {
  return (
    <Sequence from={at} durationInFrames={SFX_FRAMES[src]} name={name} layout="none">
      <Audio src={src} gainDb={gainDb} />
    </Sequence>
  );
}

export default function LabeebLaunch() {
  const f = useCurrentFrame();
  const z = cam(f, CAM_Z), fy = cam(f, CAM_FY), ty = cam(f, CAM_TY);
  const phoneOpacity = interpolate(f, [540, 578], [1, 0], { ...clamp, easing: INOUT });

  // sounds in time order: line one's keys, the query's keys, then taps and moves
  const cues: { at: number; src: string; gainDb: number; name: string }[] = [
    ...keyFrames(LINE_1, LINE_1_AT, LINE_1_RATE).map((at, i) => ({ at, src: KEYS[i % 4], gainDb: -16, name: `sfx-key-line-${i}` })),
    ...keyFrames(QUERY, QUERY_AT, QUERY_RATE).map((at, i) => ({ at, src: KEYS[(i + 2) % 4], gainDb: -13, name: `sfx-key-query-${i}` })),
    { at: TAP_TABS, src: TAP, gainDb: -8, name: "sfx-tap-tabs" },
    { at: TAP_TABS + 2, src: WHOOSH, gainDb: -12, name: "sfx-whoosh-tabs" },
    { at: TAP_TAB, src: TAP, gainDb: -8, name: "sfx-tap-tab" },
    { at: TAP_TAB + 4, src: WHOOSH, gainDb: -12, name: "sfx-whoosh-page" },
    { at: TAP_BAR, src: TAP, gainDb: -10, name: "sfx-tap-bar" },
    { at: 516, src: WHOOSH, gainDb: -10, name: "sfx-whoosh-end" },
    { at: 562, src: TAP, gainDb: -14, name: "sfx-tap-logo" },
  ].sort((a, b) => a.at - b.at);

  return (
    <AbsoluteFill style={{ fontFamily: FONT, background: `linear-gradient(180deg, ${C.canvas} 0%, ${C.canvas} 55%, #0F1A26 100%)` }}>
      <Fonts />
      <AbsoluteFill style={{ transform: `translate(${540 - 540 * z}px, ${ty - fy * z}px) scale(${z})`, transformOrigin: "0 0", opacity: phoneOpacity }}>
        <Phone scale={K} x={540} y={PHONE_TOP}><Screens f={f} /></Phone>
      </AbsoluteFill>
      {/* keeps the line of type clear of whatever the camera brings up behind it */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 520, background: `linear-gradient(180deg, ${C.canvas} 0%, ${C.canvas} 80%, rgba(12,19,29,0) 100%)` }} />
      <Headline text={LINE_1} frame={f} typedFrom={LINE_1_AT} rate={LINE_1_RATE} outFrom={120} />
      <Headline text={LINE_2} frame={f} riseFrom={300} outFrom={504} />
      <EndCard f={f} />
      {cues.map((c) => <Sfx key={c.name} {...c} />)}
      <Mix lufs={-14} ceiling={-2.2} />
    </AbsoluteFill>
  );
}

registerRoot(() => <Composition id="labeeb-launch" component={LabeebLaunch} width={1080} height={1920} fps={FPS} durationInFrames={FRAMES} />);
