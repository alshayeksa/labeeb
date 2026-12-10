import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { command } from "./bridge";
import type { TranslationKey } from "./i18n";

interface Props { maximized: boolean; hidden: boolean; rtl: boolean; t: (key: TranslationKey) => string }

/**
 * Minimize, maximize and close for the frameless Windows window, drawn with the
 * system's own icon font. They follow the text direction, so close sits at the
 * outer edge: on the left in Arabic and on the right in English, as Windows does.
 *
 * Windows shows Snap Layouts only over a native window, so a transparent one is laid
 * over the maximize button: it receives the pointer there, reports hover back here and
 * toggles maximize itself.
 */
export default function WindowControls({ maximized, hidden, rtl, t }: Props) {
  const maximize = useRef<HTMLButtonElement>(null);
  const [hover, setHover] = useState(false);
  useLayoutEffect(() => {
    const button = maximize.current;
    const none = { x: 0, y: 0, width: 0, height: 0 };
    if (!button || hidden) { void command("window_controls_place", none).catch(() => {}); return; }
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = button.getBoundingClientRect();
        void command("window_controls_place", { x: r.left, y: r.top, width: r.width, height: r.height }).catch(() => {});
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(document.documentElement);
    observer.observe(button);
    window.addEventListener("resize", place);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("resize", place);
      void command("window_controls_place", none).catch(() => {}); };
  }, [hidden, rtl]);
  useEffect(() => {
    let disposed = false, stop: (() => void) | undefined;
    void listen<boolean>("window-max-hover", ({ payload }) => setHover(payload))
      .then(fn => { if (disposed) fn(); else stop = fn; }).catch(() => {});
    return () => { disposed = true; stop?.(); };
  }, []);
  if (hidden) return null;
  return (
    <div className="window-controls">
      <button type="button" title={t("minimizeWindow")} aria-label={t("minimizeWindow")}
        onClick={() => void command("window_minimize").catch(() => {})}>{""}</button>
      <button type="button" ref={maximize} className={hover ? "hover" : undefined}
        title={t(maximized ? "restoreWindow" : "maximizeWindow")} aria-label={t(maximized ? "restoreWindow" : "maximizeWindow")}
        onClick={() => void command("window_drag", { zoom: true }).catch(() => {})}>{maximized ? "" : ""}</button>
      <button type="button" className="close" title={t("closeWindow")} aria-label={t("closeWindow")}
        onClick={() => void command("window_close").catch(() => {})}>{""}</button>
    </div>
  );
}
