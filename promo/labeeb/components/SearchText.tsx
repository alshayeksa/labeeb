import { C, FONT } from "./theme";

// What the person types into the real search bar of the home screenshot. It covers the bar's placeholder
// ("ابحث أو اكتب عنوانًا") and leaves the bar's own icons, border and fill as they are in the screenshot.
// Coordinates are the screenshot's pixels.
export function SearchText({ text, caretOn }: { text: string; caretOn: boolean }) {
  return (
    <>
      <div style={{ position: "absolute", left: 300, top: 1578, width: 486, height: 94, background: C.surface }} />
      <div style={{
        position: "absolute", right: 1080 - 782, top: 1578, height: 94, display: "flex", flexDirection: "row",
        direction: "rtl", alignItems: "center", gap: 6,
      }}>
        <span style={{ fontFamily: FONT, fontWeight: 500, fontSize: 46, color: C.text, whiteSpace: "nowrap", lineHeight: 1 }}>{text}</span>
        <div style={{ width: 4, height: 58, borderRadius: 2, background: C.accent, opacity: caretOn ? 1 : 0 }} />
      </div>
    </>
  );
}
