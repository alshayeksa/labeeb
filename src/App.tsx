import labeebLogo from "./assets/labeeb-logo.png";
import labeebMark from "./assets/labeeb-mark.png";
import VideoDownloads from "./VideoDownloads";
import DownloadsList from "./DownloadsList";
import { isVideoSite, videoKind } from "./video";
import VideoOffer from "./VideoOffer";
import PasswordPrompts from "./PasswordPrompts";
import WindowControls from "./WindowControls";
import { Bot, Info, KeyRound, Maximize, MoreHorizontal, Settings } from "./icons";
import type { Section } from "./useBrowser";
import type { VideoOfferData } from "./VideoOffer";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  CircleHelp,
  Clock3,
  Globe2,
  LockKeyhole,
  Plus,
  Minus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
} from "./icons";
import { listen } from "@tauri-apps/api/event";
import { completeAddress, displayAddress, nextZoom, command } from "./bridge";
import { useBrowser } from "./useBrowser";
import TabStrip from "./TabStrip";
import { addressSuggestions } from "./addressSuggestions";
import { IconButton } from "./components";
import AssistantPanel from "./AssistantPanel";
import SettingsPanel from "./SettingsPanel";
import AboutPanel from "./AboutPanel";
import SavedLibrary from "./SavedLibrary";
import { Moon, Sun } from "./icons";
import { useTheme } from "./theme";
import { activeDownloadCount, useDownloadFlash } from "./downloadFlash";
/** The pages that used to live in the side rail, now a compact group in the toolbar. */
const topNav = [{key:"bookmarks", icon:Star}, {key:"history", icon:Clock3}, {key:"downloads", icon:ArrowDownToLine}, {key:"settings", icon:Settings}, {key:"about", icon:Info}] as const;
export default function App() {
  const theme = useTheme();
  const [videoOffer, setVideoOffer] = useState<VideoOfferData | null>(null);
  const lastVideoOffer = useRef(0);
  const [passwordModal, setPasswordModal] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState(false);
  const [passwordFillTab, setPasswordFillTab] = useState<string | null>(null);
  const closePasswordFill = useCallback(() => setPasswordFillTab(null), []);
  useEffect(() => {
    let disposed = false; let stop: (()=>void) | undefined;
    void listen<VideoOfferData>("video-offer", event => {
      const offer = event.payload;
      if (Date.now() - lastVideoOffer.current < 1500) return;
      try { const url = new URL(offer.url); if (url.protocol !== "https:" || !["youtube", "direct", "page"].includes(offer.kind)) return; } catch { return; }
      lastVideoOffer.current = Date.now(); setVideoOffer(current => current ?? offer);
    }).then(fn=>{if(disposed) fn(); else stop=fn;}).catch(()=>{});
    return ()=>{disposed=true;stop?.();};
  }, []);
  const m = useBrowser(),
    { t, snapshot, activeTab } = m;
  const privateWindow = snapshot.privateWindow === true;
  const [fullscreenControls, setFullscreenControls] = useState(false);
  // On macOS the green window button enters full screen, so people use it to enlarge the
  // window: tabs and controls stay visible there. Elsewhere F11 gives the page the screen.
  const immersive = !!snapshot.fullscreen && snapshot.settings.fullscreenImmersive !== false && m.section === "browser" && !fullscreenControls;
  // Finish resetting before paint, so a following Ctrl+L isn't undone by a late effect.
  useLayoutEffect(() => { setFullscreenControls(false); }, [snapshot.fullscreen]);
  const crashNotice = useRef(() => {});
  crashNotice.current = () => m.notify(m.locale === "ar" ? "توقفت هذه الصفحة عن العمل. أعد تحميلها للمتابعة (F5)." : "This page stopped working. Reload it to continue (F5).", true);
  useEffect(() => {
    if (!m.isNative) return;
    let disposed = false; let stop: (()=>void) | undefined;
    void listen("tab-crashed", () => crashNotice.current()).then(fn=>{if(disposed) fn(); else stop=fn;}).catch(()=>{});
    return ()=>{disposed=true;stop?.();};
  }, [m.isNative]);
  // A link opened from another program arrives in a new tab; show the page, not a panel.
  const showBrowser = useRef(() => {});
  showBrowser.current = () => m.setSection("browser");
  useEffect(() => {
    if (!m.isNative) return;
    let disposed = false; let stop: (()=>void) | undefined;
    void listen("browser-open-request", () => showBrowser.current()).then(fn=>{if(disposed) fn(); else stop=fn;}).catch(()=>{});
    return ()=>{disposed=true;stop?.();};
  }, [m.isNative]);
  const assistantTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!m.isNative) return;
    let disposed = false; let stop: (()=>void) | undefined;
    void listen("private-mode-error", () => m.notify(m.locale === "ar"
      ? "تعذر تشغيل الصفحة بوضع خفي آمن. حدّث WebView2 ثم أعد المحاولة."
      : "The page could not start in private mode. Update WebView2 and try again.", true))
      .then(fn => { if (disposed) fn(); else stop = fn; }).catch(() => {});
    return () => { disposed = true; stop?.(); };
  }, [m.isNative, m.locale, m.notify]);
  const [assistantOpen, setAssistantOpen] = useState(false),
    [address, setAddress] = useState(""),
    [homeAddress, setHomeAddress] = useState(""),
    [confirmHistory, setConfirmHistory] = useState(false),
    [shortcutsOpen, setShortcutsOpen] = useState(false),
    [toolsOpen, setToolsOpen] = useState(false),
    [suggestionsOpen, setSuggestionsOpen] = useState(false),
    [selectedSuggestion, setSelectedSuggestion] = useState(-1);
  const assistantModel = useMemo(() => ({ t:m.t, notify:m.notify, isNative:m.isNative, refresh:m.refresh, locale:m.locale, aiConfigured:snapshot.settings.aiConfigured }), [m.t,m.notify,m.isNative,m.refresh,m.locale,snapshot.settings.aiConfigured]);
  const closeAssistant = useCallback(() => { setAssistantOpen(false); assistantTrigger.current?.focus(); }, []);
  const openAssistantSettings = useCallback(() => m.setSection("settings"), [m.setSection]);
  const openAssistantLink = useCallback(async (url: string) => {
    if (await m.run('tab_create', {url})) m.setSection('browser');
  }, [m.run, m.setSection]);
  const suggestionRef = useRef<HTMLDivElement>(null);
  const suggestions = useMemo(() => addressSuggestions(address, snapshot.history, snapshot.bookmarks), [address, snapshot.history, snapshot.bookmarks]);
  const showSuggestions = suggestionsOpen && suggestions.length > 0;
  const navigateAddress = (value: string) => { setFullscreenControls(false); setSuggestionsOpen(false); setSelectedSuggestion(-1); void m.navigate(value); };
  const addressRef = useRef<HTMLInputElement>(null),
    selectAddressOnMouseUp = useRef(false),
    addressLostWindowFocus = useRef(false),
    browserRef = useRef<HTMLDivElement>(null),
    modalRef = useRef<HTMLElement>(null),
    toastRef = useRef<HTMLDivElement>(null),
    lastAddressContext = useRef({ id: null as string | null, url: "", loading: false });
  const emptyBrowser = !activeTab || activeTab.url === "about:blank";
  useEffect(() => {
    // Native page webviews can take focus while this document still reports the
    // address as its activeElement. The next address click must select it again.
    const blur = () => { addressLostWindowFocus.current = true; };
    window.addEventListener("blur", blur);
    return () => window.removeEventListener("blur", blur);
  }, []);
  // The star is filled while the page being viewed is in Bookmarks.
  const bookmark = useMemo(() => {
    if (!activeTab || activeTab.url === "about:blank") return undefined;
    const same = (a: string, b: string) => { if (a === b) return true; try { return new URL(a).href === new URL(b).href; } catch { return false; } };
    return snapshot.bookmarks.find(page => same(page.url, activeTab.url));
  }, [snapshot.bookmarks, activeTab?.url]);
  const ar = m.locale === "ar";
  const agentTabs = snapshot.tabs.filter(tab => tab.agent).length;
  // A page's button opens it; pressing it again returns to the website.
  const openSection = (key: Section) => m.setSection(m.section === key ? "browser" : key);
  const activeDownloads = activeDownloadCount(snapshot);
  const downloadFlash = useDownloadFlash(activeDownloads);
  const connectionKind = activeTab?.url.startsWith("https://")
    ? "httpsConnection"
    : activeTab?.url.startsWith("http://")
      ? "httpConnection"
      : "noConnection";
  useEffect(() => {
    document.title = `${m.section === "browser" ? activeTab?.title || t("newTab") : t(m.section)} · ${t("brand")}`;
  }, [t, activeTab?.title, m.section]);
  useEffect(() => {
    const url = activeTab?.url || "";
    const finished = lastAddressContext.current.loading && !activeTab?.loading;
    if (
      finished ||
      lastAddressContext.current.url !== url ||
      lastAddressContext.current.id !== snapshot.activeTabId
    ) {
      setAddress(url === "about:blank" ? "" : displayAddress(url));
      setSuggestionsOpen(false);
      setSelectedSuggestion(-1);
    }
    lastAddressContext.current = { id: snapshot.activeTabId, url, loading: !!activeTab?.loading };
  }, [activeTab?.url, activeTab?.loading, snapshot.activeTabId]);
  useEffect(() => {
    if (selectedSuggestion >= suggestions.length) setSelectedSuggestion(-1);
  }, [suggestions.length, selectedSuggestion]);
  useEffect(() => {
    if (selectedSuggestion >= 0) document.getElementById(`address-option-${selectedSuggestion}`)?.scrollIntoView?.({block:"nearest"});
  }, [selectedSuggestion]);
  const focusAddress = useCallback(() => {
    setFullscreenControls(true);
    requestAnimationFrame(() => { addressRef.current?.focus(); addressRef.current?.select(); });
  }, []);
  const newTab = useCallback(async () => { await m.createTab(); focusAddress(); }, [m.createTab, focusAddress]);
  // Opens Settings at one of its cards; the panel mounts after the section changes.
  const openSetting = useCallback((id: string) => {
    m.setSection("settings");
    let tries = 0;
    const find = () => {
      const card = document.getElementById(id);
      if (card) { card.scrollIntoView?.({ block: "start" }); card.focus({ preventScroll: true }); }
      else if (++tries < 20) window.setTimeout(find, 50);
    };
    window.setTimeout(find, 0);
  }, [m.setSection]);
  const selectTab = useCallback((id: string) => { setFullscreenControls(false); m.setSection("browser"); void m.run("tab_select", {id}); }, [m.setSection, m.run]);
  const closeTab = useCallback((id: string) => { void m.run("tab_close", {id}); }, [m.run]);
  const moveTab = useCallback((id: string, index: number) => { void m.run("tab_move", {id, index}); }, [m.run]);
  // On macOS the tab strip is the window's title bar, so its empty areas move the window.
  const overlay = !!snapshot.settings.titlebarOverlay;
  // On Windows the strip is the title bar too, and the shell draws the window buttons.
  const windowControls = !!snapshot.settings.windowControls && m.isNative;
  const dragWindow = (event: React.MouseEvent<HTMLElement>) => {
    if (!(overlay || windowControls) || event.button !== 0 || snapshot.fullscreen) return;
    const target = event.target as HTMLElement;
    if (target !== event.currentTarget && !target.classList.contains("tab-strip")) return;
    event.preventDefault();
    void command("window_drag", {zoom: event.detail === 2}).catch(() => {});
  };
  // Nothing announces entering or leaving macOS full screen, so ask once the window settles.
  useEffect(() => {
    if (!m.isNative || !overlay) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => { clearTimeout(timer); timer = setTimeout(() => void m.refresh(), 700); };
    window.addEventListener("resize", settle);
    return () => { clearTimeout(timer); window.removeEventListener("resize", settle); };
  }, [m.isNative, overlay, m.refresh]);
  const zoom = (direction: number) => {
    if (activeTab) void m.run("tab_zoom", { id: activeTab.id,
      scale: direction === 0 ? 1 : nextZoom(activeTab.zoom ?? 1, direction) });
  };
  const handleKey = (key: string, ctrl: boolean, shift: boolean, alt: boolean) => {
    key = key.toLowerCase();
    if (key === "escape" && snapshot.fullscreen && fullscreenControls) { setFullscreenControls(false); return true; }
    if (key === "escape" && toolsOpen && !ctrl && !shift && !alt) { setToolsOpen(false); return true; }
    if (key === "f11" && !ctrl && !shift && !alt) { void m.run("window_fullscreen_toggle"); return true; }
    if ((ctrl && !alt && key === "l") || (alt && key === "d") || key === "f6") { focusAddress(); return true; }
    if (ctrl && !alt) {
      if (key === "n" && shift) { void m.run("private_window_open"); return true; }
      if (privateWindow && (key === "h" || key === "d" || (key === "t" && shift))) return true;
      if (key === "t") { if (shift) { m.setSection("browser"); void m.run("tab_reopen"); } else void newTab(); return true; }
      if (key === "w") { if (activeTab) void m.run("tab_close", { id: activeTab.id }); return true; }
      if (key === "tab" || /^[1-9]$/.test(key)) {
        const tabs = snapshot.tabs;
        const index = key === "tab" ? (tabs.findIndex(t => t.id === activeTab?.id) + (shift ? -1 : 1) + tabs.length) % tabs.length
          : key === "9" ? tabs.length - 1 : Number(key) - 1;
        if (tabs[index]) { m.setSection("browser"); void m.run("tab_select", { id: tabs[index].id }); }
        return true;
      }
      if (key === "h" || key === "j") { m.setSection(key === "h" ? "history" : "downloads"); return true; }
      if (key === "f") { if (activeTab && !emptyBrowser) { m.setSection("browser"); void m.run("tab_find", {id:activeTab.id}); } return true; }
      if (key === "d") { if (activeTab && !emptyBrowser) void m.run("bookmark_add", { url: activeTab.url, title: activeTab.title }); return true; }
      if (["+", "=", "-", "0"].includes(key)) { zoom(key === "0" ? 0 : key === "-" ? -1 : 1); return true; }
    }
    const reloadKey = !alt && ((ctrl && key === "r") || key === "f5");
    const action = reloadKey ? (shift || (ctrl && key === "f5") ? "reload-hard" : "reload")
      : alt && key === "arrowleft" ? "back" : alt && key === "arrowright" ? "forward" : null;
    if (action) { if (activeTab) void m.run("tab_action", { id: activeTab.id, action }); return true; }
    return false;
  };
  const keyHandler = useRef(handleKey);
  keyHandler.current = handleKey;
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      if (event.key === "F11" && event.repeat && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); return; }
      if (keyHandler.current(event.key, event.ctrlKey || event.metaKey, event.shiftKey, event.altKey)) event.preventDefault();
    };
    document.addEventListener("keydown", handler);
    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (m.isNative) void listen<{code: number; ctrlKey: boolean; shiftKey: boolean; altKey: boolean}>("browser-key", ({payload: e}) => {
      const key = ({9:"Tab",37:"ArrowLeft",39:"ArrowRight",116:"F5",117:"F6",122:"F11"} as Record<number,string>)[e.code] ?? String.fromCharCode(e.code);
      keyHandler.current(key, e.ctrlKey, e.shiftKey, e.altKey);
    }).then(fn => { if (disposed) fn(); else unlisten = fn; }).catch(() => {});
    return () => { disposed = true; unlisten?.(); document.removeEventListener("keydown", handler); };
  }, [m.isNative]);
  // A native child WebView paints above the shell. Hide it for non-browser pages and overlays.
  useEffect(() => {
    if (!m.isNative) return;
    const update = () => {
      const rect = browserRef.current?.getBoundingClientRect();
      // Child WebView2 surfaces paint above HTML. Reserve the suggestion panel's
      // overlap so it stays clickable while the rest of the website remains visible.
      const panelBottom = showSuggestions ? suggestionRef.current?.getBoundingClientRect().bottom ?? 0 : 0;
      const offset = rect ? Math.min(Math.max(0, panelBottom + (panelBottom ? 8 : 0) - rect.y), Math.max(0, rect.height - 1)) : 0;
      // A notice keeps the page on screen: only the strip it covers is given up.
      const noticeTop = passwordNotice ? document.querySelector('.password-save-notice')?.getBoundingClientRect().top : undefined;
      const toastTop = Math.min(m.toast ? toastRef.current?.getBoundingClientRect().top ?? Infinity : Infinity, noticeTop ?? Infinity);
      const cut = rect && toastTop !== undefined ? Math.min(Math.max(0, rect.bottom - toastTop + 8), Math.max(0, rect.height - offset - 1)) : 0;
      const visible =
        m.section === "browser" &&
        !confirmHistory &&
        !shortcutsOpen &&
        !videoOffer &&
        !passwordModal &&
        !emptyBrowser &&
        !!rect;
      void command("browser_bounds", {
        x: rect?.x ?? 0,
        y: (rect?.y ?? 0) + offset,
        width: Math.max(1, rect?.width ?? 1),
        height: Math.max(1, (rect?.height ?? 1) - offset - cut),
        visible,
      }).catch(() => {});
    };
    update();
    const observer = new ResizeObserver(update);
    if (browserRef.current) observer.observe(browserRef.current);
    const notice = document.querySelector(".password-save-notice");
    if (notice) observer.observe(notice);
    if (suggestionRef.current) observer.observe(suggestionRef.current);
    // The macOS title bar inset changes only once the full-screen animation ends.
    let settle: ReturnType<typeof setTimeout> | undefined;
    const resized = () => { update(); clearTimeout(settle); settle = setTimeout(update, 800); };
    window.addEventListener("resize", resized);
    return () => {
      observer.disconnect();
      clearTimeout(settle);
      window.removeEventListener("resize", resized);
    };
  }, [
    m.isNative,
    m.section,
    m.toast,
    // RTL/LTR moves the native surface without changing its size; ResizeObserver
    // alone cannot detect that position change.
    m.locale,
    assistantOpen,
    immersive,
    snapshot.fullscreen,
    confirmHistory,
    shortcutsOpen,
    videoOffer,
    passwordModal,
    passwordNotice,
    emptyBrowser,
    activeTab?.id,
    showSuggestions,
    suggestions.length,
    toolsOpen,
  ]);
  useEffect(() => {
    if (!confirmHistory && !shortcutsOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setConfirmHistory(false);
        setShortcutsOpen(false);
      }
      if (event.key === "Tab") {
        const buttons =
          modalRef.current?.querySelectorAll<HTMLButtonElement>("button");
        if (!buttons?.length) return;
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      previous?.focus();
    };
  }, [confirmHistory, shortcutsOpen]);
  const nav = (action: string) => {
    if (activeTab) void m.run("tab_action", { id: activeTab.id, action });
  };
  return (
    <div className={`app-shell ${immersive ? "immersive" : ""}${privateWindow ? " private-window" : ""}${overlay ? " window-buttons" : ""}${windowControls && !snapshot.fullscreen ? " window-controls-shown" : ""}`} dir={m.locale === "ar" ? "rtl" : "ltr"}>
      {/* The tab bar keeps one arrangement in every language: mark, tabs, then the window buttons on the right. */}
      <header className="titlebar" dir="ltr" hidden={immersive} onMouseDown={dragWindow}>
        {/* macOS hides its window buttons in full screen, so the shell draws them there. */}
        {overlay && snapshot.fullscreen && <div className="own-window-buttons" dir="ltr">
          <button type="button" className="close" title={t("closeWindow")} aria-label={t("closeWindow")} onClick={() => void command("window_close").catch(() => {})}/>
          <span aria-hidden="true"/>
          <button type="button" className="restore" title={t("exitFullscreen")} aria-label={t("exitFullscreen")} onClick={() => void m.run("window_fullscreen_toggle")}/>
        </div>}
        <span className="brand-symbol" aria-hidden="true">
          <img src={labeebMark} alt="" width={24} height={24} draggable={false} />
        </span>
        <TabStrip tabs={snapshot.tabs} activeId={snapshot.activeTabId} locale={m.locale} t={t} onSelect={selectTab} onClose={closeTab} onMove={moveTab} onNew={newTab} showingBrowser={m.section === "browser"}/>
        {privateWindow && <span className="private-badge" dir={ar ? "rtl" : "ltr"}><Moon size={15}/>{ar ? "تصفح خفي" : "Private"}</span>}
        {windowControls && <WindowControls maximized={!!snapshot.maximized} hidden={immersive || !!snapshot.fullscreen} t={t}/>}
      </header>
      <div className="toolbar" hidden={immersive}>
        {activeTab?.loading && m.section === "browser" && <span className="load-line" aria-hidden="true"/>}
        <div className="navigation-buttons">
          <IconButton
            label={t("back")}
            disabled={!activeTab || activeTab.canGoBack === false}
            onClick={() => nav("back")}
          >
            <ArrowLeft size={18} />
          </IconButton>
          <IconButton
            label={t("forward")}
            disabled={!activeTab || activeTab.canGoForward === false}
            onClick={() => nav("forward")}
          >
            <ArrowRight size={18} />
          </IconButton>
          <IconButton
            label={t(activeTab?.loading ? "stop" : "reload")}
            disabled={!activeTab}
            onClick={() => nav(activeTab?.loading ? "stop" : "reload")}
          >
            {activeTab?.loading ? <X size={17} /> : <RefreshCw size={16} />}
          </IconButton>
        </div>
        <form
          className="address-bar"
          onSubmit={(event) => {
            event.preventDefault();
            navigateAddress(selectedSuggestion >= 0 && showSuggestions ? suggestions[selectedSuggestion].url : address);
          }}
        >
          <span role="img" aria-label={t(connectionKind)} title={t(connectionKind)}>
            {connectionKind === "httpsConnection" ? (
              <LockKeyhole size={15} aria-hidden="true" />
            ) : (
              <Globe2 size={15} aria-hidden="true" />
            )}
          </span>
          <input
            ref={addressRef}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault(); navigateAddress(completeAddress(address));
              } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && suggestions.length) {
                event.preventDefault(); setSuggestionsOpen(true);
                setSelectedSuggestion(index => event.key === "ArrowDown" ? (index + 1) % suggestions.length : (index <= 0 ? suggestions.length - 1 : index - 1));
              } else if (event.key === "Enter" && showSuggestions && selectedSuggestion >= 0) {
                event.preventDefault(); navigateAddress(suggestions[selectedSuggestion].url);
              } else if (event.key === "Escape") {
                event.preventDefault();
                if (showSuggestions) { setSuggestionsOpen(false); setSelectedSuggestion(-1); }
                else { setAddress(activeTab?.url === "about:blank" ? "" : displayAddress(activeTab?.url ?? "")); addressRef.current?.select(); }
              } else if (event.key === "Tab") {
                setSuggestionsOpen(false);
              }
            }}
            value={address}
            onMouseDown={(event) => {
              selectAddressOnMouseUp.current = event.button === 0 &&
                (addressLostWindowFocus.current || document.activeElement !== event.currentTarget);
            }}
            onMouseUp={(event) => {
              if (selectAddressOnMouseUp.current && event.button === 0) {
                event.preventDefault();
                event.currentTarget.select();
              }
              selectAddressOnMouseUp.current = false;
              addressLostWindowFocus.current = false;
            }}
            onChange={(event) => { setAddress(event.target.value); setSuggestionsOpen(true); setSelectedSuggestion(-1); }}
            onFocus={(event) => { event.currentTarget.select(); setSuggestionsOpen(true); setSelectedSuggestion(-1); }}
            onBlur={() => { selectAddressOnMouseUp.current = false; setSuggestionsOpen(false); }}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showSuggestions}
            aria-controls={showSuggestions ? "address-suggestions" : undefined}
            aria-activedescendant={showSuggestions && selectedSuggestion >= 0 ? `address-option-${selectedSuggestion}` : undefined}
            aria-label={t("address")}
            placeholder={t("address")}
            dir="auto"
            spellCheck={false}
            autoComplete="off"
          />
          <button
            type="submit"
            title={t("go")}
            aria-label={t("go")}
            disabled={m.busy}
          >
            <ChevronRight size={16} />
          </button>
          {activeTab && !emptyBrowser && Math.round((activeTab.zoom ?? 1) * 100) !== 100 && <button type="button" className="zoom-chip" dir="ltr" disabled={m.busy} onClick={() => zoom(0)}
            title={ar ? "أعد الصفحة إلى حجمها الأصلي (Ctrl+0)" : "Reset the page to its original size (Ctrl+0)"}>{Math.round((activeTab.zoom ?? 1) * 100)}%</button>}
          {!privateWindow && <span className={`bookmark-star ${bookmark ? "saved" : ""}`}>
            <IconButton
              label={bookmark ? (m.locale === "ar" ? "في المفضلة — اضغط للإزالة" : "Bookmarked — click to remove") : t("addBookmark")}
              disabled={!activeTab || emptyBrowser || m.busy}
              active={!!bookmark}
              onClick={() => {
                if (!activeTab) return;
                if (bookmark) void m.run("bookmark_unstar", { id: bookmark.id }, m.locale === "ar" ? "أُزيلت الصفحة من المفضلة." : "Removed from bookmarks.");
                else void m.run("bookmark_add", { url: activeTab.url, title: activeTab.title }, m.locale === "ar" ? "أُضيفت الصفحة إلى المفضلة." : "Added to bookmarks.");
              }}
            >
              <Star size={16} fill={bookmark ? "currentColor" : "none"} />
            </IconButton>
          </span>}
          {showSuggestions && <div className="address-suggestions" ref={suggestionRef}>
            <div className="suggestions-heading">{m.locale === "ar" ? "من سجلك ومفضلتك" : "From your history and bookmarks"}<span>↑ ↓ · Enter</span></div>
            <div role="listbox" id="address-suggestions" aria-label={m.locale === "ar" ? "اقتراحات العنوان" : "Address suggestions"}>
              {suggestions.map((item, index) => <div key={item.url} id={`address-option-${index}`} role="option" aria-selected={selectedSuggestion === index}
                className={`address-option ${selectedSuggestion === index ? "selected" : ""}`}
                onMouseDown={event => event.preventDefault()} onClick={() => { setAddress(item.url); navigateAddress(item.url); }}>
                {item.bookmarked ? <Star size={17} aria-label={t("bookmarks")}/> : <Clock3 size={17} aria-label={t("history")}/>}
                <div><strong dir="auto">{item.title}</strong><span dir="ltr">{item.url}</span></div>
                <ChevronRight size={15}/>
              </div>)}
            </div>
          </div>}
        </form>
        {agentTabs > 0 && <button type="button" className="agent-chip" disabled={m.busy}
          title={ar ? "وكيل ذكي يتحكم الآن في تبويب. اضغط لإيقاف تحكم الوكلاء." : "An AI agent is driving a tab. Click to stop agent control."}
          onClick={() => void m.run("agent_set_enabled", { enabled: false }, ar ? "أُوقف تحكم الوكلاء في المتصفح." : "Agent control of the browser was stopped.")}>
          <Bot size={16}/><span>{ar ? "وكيل يتصفح · إيقاف" : "Agent browsing · Stop"}</span>
        </button>}
        {!privateWindow && activeTab && m.section === "browser" && isVideoSite(activeTab.url) && <button type="button" className="video-get" disabled={m.busy}
          title={ar ? "تحميل الفيديو المعروض في هذه الصفحة" : "Download the video on this page"}
          aria-label={ar ? "تحميل الفيديو" : "Download video"}
          onClick={() => { const kind = videoKind(activeTab.url); if (kind) setVideoOffer({ url: activeTab.url, kind, tabId: activeTab.id }); }}>
          <ArrowDownToLine size={16}/><span>{ar ? "تحميل الفيديو" : "Get video"}</span>
        </button>}
        {!privateWindow && snapshot.settings.passwordSaveSupported && <IconButton label={ar ? "تعبئة من خزنة لبيب" : "Fill from Labeeb’s vault"} disabled={!m.isNative || !activeTab?.url.startsWith("https://") || m.section !== "browser"} onClick={() => setPasswordFillTab(activeTab?.id ?? null)}><KeyRound size={18}/></IconButton>}
        <nav className="top-nav" aria-label={ar ? "صفحات لبيب" : "Labeeb pages"}>
          {topNav.filter(({key}) => !privateWindow || key === "downloads" || key === "about").map(({key, icon: Icon}) => {
            const current = m.section === key;
            return <button key={key} type="button" title={t(key)} aria-label={t(key)} aria-current={current ? "page" : undefined}
              className={`icon-button nav-button${current ? " selected" : ""}${key === "downloads" && downloadFlash ? " download-flash" : ""}`}
              onClick={() => openSection(key)}>
              <Icon size={18}/>
              {key === "downloads" && activeDownloads > 0 && <span className="count-dot" aria-hidden="true">{activeDownloads}</span>}
            </button>;
          })}
        </nav>
        <IconButton label={ar ? "أدوات إضافية" : "More tools"} active={toolsOpen} onClick={() => setToolsOpen(!toolsOpen)}><MoreHorizontal size={18}/></IconButton>
        {!privateWindow && <button
          ref={assistantTrigger}
          className={`assistant-toggle ${assistantOpen ? "active" : ""}`}
          aria-expanded={assistantOpen}
          aria-controls={assistantOpen ? "assistant-panel" : undefined}
          onClick={() => setAssistantOpen(!assistantOpen)}
        >
          <Sparkles size={17} />
          <span>{t("assistant")}</span>
        </button>}
      </div>
      {toolsOpen && !immersive && <div className="tools-strip" role="toolbar" aria-label={ar ? "أدوات إضافية" : "More tools"}>
        <button type="button" className="tool-button" disabled={!m.isNative || m.busy} onClick={() => void m.run("private_window_open")}
          aria-label={ar ? "نافذة خفية جديدة" : "New private window"} title="Ctrl+Shift+N"><Moon size={16}/><span>{ar ? "نافذة خفية جديدة" : "New private window"}</span></button>
        <button type="button" className="tool-button" disabled={emptyBrowser} onClick={() => nav("reload-hard")}
          title={ar ? "إعادة تنزيل ملفات الصفحة (Ctrl+Shift+R)" : "Fetch fresh page files (Ctrl+Shift+R)"}><RefreshCw size={16}/><span>{ar ? "تحديث كامل" : "Hard reload"}</span></button>
        <button type="button" className="tool-button" disabled={emptyBrowser} onClick={() => { if (activeTab) { m.setSection("browser"); void m.run("tab_find", {id:activeTab.id}); } }}
          title={ar ? "بحث داخل الصفحة (Ctrl+F)" : "Find in page (Ctrl+F)"}><Search size={16}/><span>{ar ? "بحث في الصفحة" : "Find in page"}</span></button>
        <div className="zoom-controls" dir="ltr" role="group" aria-label={ar ? "تكبير الصفحة" : "Page zoom"}>
          <IconButton label={ar ? "تصغير (Ctrl−)" : "Zoom out (Ctrl−)"} disabled={emptyBrowser || m.busy || (activeTab?.zoom ?? 1) <= 0.25} onClick={() => zoom(-1)}><Minus size={14} /></IconButton>
          <button type="button" className="zoom-reset" disabled={emptyBrowser || m.busy} onClick={() => zoom(0)} title={ar ? "الحجم الأصلي (Ctrl+0)" : "Reset zoom (Ctrl+0)"}>{Math.round((activeTab?.zoom ?? 1) * 100)}%</button>
          <IconButton label={ar ? "تكبير (Ctrl+)" : "Zoom in (Ctrl+)"} disabled={emptyBrowser || m.busy || (activeTab?.zoom ?? 1) >= 5} onClick={() => zoom(1)}><Plus size={14} /></IconButton>
        </div>
        <button type="button" className="tool-button" onClick={() => theme.change(theme.resolved === "dark" ? "light" : "dark")}
          aria-label={ar ? (theme.resolved === "dark" ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي") : (theme.resolved === "dark" ? "Switch to light mode" : "Switch to dark mode")}>
          {theme.resolved === "dark" ? <Sun size={16}/> : <Moon size={16}/>}<span>{ar ? (theme.resolved === "dark" ? "الوضع النهاري" : "الوضع الليلي") : (theme.resolved === "dark" ? "Light mode" : "Dark mode")}</span>
        </button>
        <button type="button" className="tool-button" disabled={!m.isNative} onClick={() => void m.run("window_fullscreen_toggle")}
          title="F11"><Maximize size={16}/><span>{ar ? "ملء الشاشة" : "Full screen"}</span></button>
        <button type="button" className="tool-button" aria-label={ar ? "اختصارات لوحة المفاتيح" : "Keyboard shortcuts"} onClick={() => setShortcutsOpen(!shortcutsOpen)}>
          <CircleHelp size={16}/><span>{ar ? "الاختصارات" : "Shortcuts"}</span></button>
        <div className="brand-language" role="group" aria-label={t("language")} dir="ltr">
          <button type="button" lang="ar" aria-pressed={m.locale === "ar"} disabled={m.busy} onClick={() => void m.switchLocale("ar")}>عربي</button>
          <span aria-hidden="true">/</span>
          <button type="button" lang="en" aria-pressed={m.locale === "en"} disabled={m.busy} onClick={() => void m.switchLocale("en")}>English</button>
        </div>
        <span className="tools-spacer"/>
        <IconButton label={t("close")} onClick={() => setToolsOpen(false)}><X size={15}/></IconButton>
      </div>}
      <div className={`workspace ${assistantOpen && !immersive ? "assistant-open" : "assistant-closed"}`}>
        <main key={m.section} className={`main-content${m.section !== "browser" ? " internal-page-scroll" : ""}`}>
          {m.connectionError && (
            <div className="connection-banner" role="alert">
              <CircleHelp size={16} />
              {t("updateFailed")}
              <button onClick={() => void m.refresh()}>{t("retry")}</button>
            </div>
          )}
          {m.section === "browser" && (
            <div
              className="browser-area"
              id="browser-content"
              role={activeTab ? "tabpanel" : undefined}
              aria-labelledby={activeTab && !immersive ? `tab-label-${activeTab.id}` : undefined}
              ref={browserRef}
              aria-label={t("webContent")}
            >
              {(emptyBrowser || !m.isNative) && (
                <div className="start-page">
                  {privateWindow ? <>
                    <div className="private-start-mark"><Moon size={36}/></div>
                    <h1>{ar ? "أنت تتصفح في الوضع الخفي" : "You’re browsing privately"}</h1>
                    <p className="hero-description">{ar
                      ? "جلسة مستقلة عن نوافذك العادية. لا يُحفظ سجل التصفح، وتنتهي ملفات الارتباط وبيانات المواقع عند إغلاق هذه النافذة."
                      : "A separate session from your regular windows. Browsing history is not saved, and cookies and site data are discarded when you close this window."}</p>
                    <form className="home-search" onSubmit={event => { event.preventDefault(); void m.navigate(homeAddress); }}>
                      <Search size={20}/>
                      <input value={homeAddress} onChange={event => setHomeAddress(event.target.value)} placeholder={t("searchPlaceholder")} aria-label={t("searchPlaceholder")} dir="auto"/>
                      <button disabled={m.busy} title={t("go")} aria-label={t("go")}><ArrowLeft size={18} className="rtl-icon"/></button>
                    </form>
                    <p className="private-explanation">{ar
                      ? "الملفات التي تنزّلها تبقى على الجهاز. الوضع الخفي لا يخفي نشاطك عن المواقع أو جهة العمل أو مزوّد الإنترنت."
                      : "Files you download stay on your device. Private browsing does not hide your activity from websites, your employer or your internet provider."}</p>
                  </> : <>
                  <div className="eyebrow">
                    <span />
                    {t("tagline")}
                  </div>
                  <div className="hero-mark">
                    <img src={labeebLogo} alt={t("brand")} width={112} height={112} />
                  </div>
                  <h1>{t("welcome")}</h1>
                  <p className="hero-description">{t("welcomeDetail")}</p>
                  <form
                    className="home-search"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void m.navigate(homeAddress);
                    }}
                  >
                    <Search size={20} />
                    <input
                      value={homeAddress}
                      onChange={(event) => setHomeAddress(event.target.value)}
                      placeholder={t("searchPlaceholder")}
                      aria-label={t("searchPlaceholder")}
                      dir="auto"
                    />
                    <button
                      disabled={m.busy}
                      title={t("go")}
                      aria-label={t("go")}
                    >
                      <ArrowLeft size={20} className="rtl-icon" />
                    </button>
                  </form>
                  <div className="feature-cards">
                    <article className="featured">
                      <Bot size={21} />
                      <h3>{t("agentCard")}</h3>
                      <p>{t("agentCardDetail")}</p>
                      <button type="button" className="card-action" onClick={() => openSetting("settings-agent")}>
                        {t("agentCardAction")}
                        <ArrowLeft size={14} className="rtl-icon" aria-hidden="true" />
                      </button>
                    </article>
                    <article className="featured">
                      <ArrowDownToLine size={21} />
                      <h3>{t("importCard")}</h3>
                      <p>{t("importCardDetail")}</p>
                      <button type="button" className="card-action" onClick={() => openSetting("settings-import")}>
                        {t("importCardAction")}
                        <ArrowLeft size={14} className="rtl-icon" aria-hidden="true" />
                      </button>
                    </article>
                    <article>
                      <ShieldCheck size={21} />
                      <h3>{t("secure")}</h3>
                      <p>{t("secureDetail")}</p>
                    </article>
                  </div>
                  {!m.isNative && (
                    <div className="native-notice">
                      <LockKeyhole size={19} />
                      <div>
                        <strong>{t("nativeOnly")}</strong>
                        <p>{t("nativeDetail")}</p>
                      </div>
                    </div>
                  )}
                  <div className="start-footer">
                    <LockKeyhole size={13} />
                    {t("browserNotice")}
                  </div>
                  </>}
                </div>
              )}
            </div>
          )}
          {(m.section === "history" || m.section === "bookmarks") && (
            <div className="content-page">
              <div className="page-heading">
                <div>
                  <p className="eyebrow">
                    {t(
                      m.section === "history"
                        ? "recentlyVisited"
                        : "savedPages",
                    )}
                  </p>
                  <h1>{t(m.section)}</h1>
                </div>
                {m.section === "history" && snapshot.history.length > 0 && (
                  <button
                    className="button danger subtle"
                    onClick={() => setConfirmHistory(true)}
                  >
                    <Trash2 size={16} />
                    {t("clearHistory")}
                  </button>
                )}
              </div>
              <SavedLibrary key={m.section} model={m} history={m.section === "history"} />
            </div>
          )}
          {m.section === "downloads" && (
            <div className="content-page">
              <div className="page-heading">
                <div>
                  <p className="eyebrow">{t("localStorage")}</p>
                  <h1>{t("downloads")}</h1>
                </div>
              </div>
              {privateWindow ? <><p className="field-hint">{ar ? "تُمسح هذه القائمة عند إغلاق النافذة. الملفات المنزّلة تبقى على جهازك." : "This list is cleared when the window closes. Downloaded files stay on your device."}</p><DownloadsList m={m}/></> : <VideoDownloads m={m} initialUrl="" />}
            </div>
          )}
          {m.section === "settings" && <SettingsPanel model={m} theme={theme} />}
          {m.section === "about" && <AboutPanel model={m} />}
        </main>
        {!privateWindow && <AssistantPanel model={assistantModel} tabs={snapshot.tabs} activeId={snapshot.activeTabId} open={assistantOpen && !immersive} onClose={closeAssistant} onOpenSettings={openAssistantSettings} onOpenLink={openAssistantLink} />}
      </div>
      {m.toast && (
        <div
          ref={toastRef}
          className={`toast ${m.toast.error ? "error" : ""}`}
          role={m.toast.error ? "alert" : "status"}
        >
          <span>{m.toast.text}</span>
          <IconButton label={t("dismiss")} onClick={() => m.setToast(null)}>
            <X size={15} />
          </IconButton>
        </div>
      )}
      {!privateWindow && videoOffer && <VideoOffer offer={videoOffer} ar={m.locale === "ar"} busy={m.busy} close={()=>setVideoOffer(null)} download={async quality => {
        const ok = await m.run(quality === "direct" ? "video_direct" : "video_start", quality === "direct" ? {url:videoOffer.url} : {url:videoOffer.url,quality,folder:null},
          m.locale === "ar" ? "بدأ تحميل الفيديو. تابعه من زر التحميل في الشريط أو من «التنزيلات»." : "Video download started. Follow it from the toolbar download button or in Downloads.");
        if(ok) setVideoOffer(null);
      }}/>}
      {!privateWindow && <PasswordPrompts ar={m.locale === "ar"} native={m.isNative} activeTab={snapshot.activeTabId} fillTab={passwordFillTab} closeFill={closePasswordFill} onOpenChange={setPasswordModal} onOfferChange={setPasswordNotice} notify={m.notify}/>}
      {shortcutsOpen && (
        <div className="modal-backdrop">
          <section ref={modalRef} className="modal shortcuts-modal" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
            <h2 id="shortcuts-title">{m.locale === "ar" ? "اختصارات لوحة المفاتيح" : "Keyboard shortcuts"}</h2>
            <table><tbody>{[
              ["Ctrl+F", "البحث داخل الصفحة", "Find in page"],
              ["Ctrl+L / Alt+D / F6", "تحديد شريط العنوان وإظهاره أثناء ملء الشاشة", "Focus address / reveal controls in full screen"],
              ["Ctrl+Enter", "إكمال الاسم بـ www. و.com", "Complete a name with www. and .com"],
              ["Ctrl+T", "تبويب جديد", "New tab"],
              ["Ctrl+Shift+N", "نافذة خفية جديدة", "New private window"],
              ["Ctrl+W", "إغلاق التبويب", "Close tab"],
              ["Ctrl+Shift+T", "إعادة فتح آخر تبويب مغلق", "Reopen last closed tab"],
              ["Ctrl+Tab / Ctrl+Shift+Tab", "التبويب التالي / السابق", "Next / previous tab"],
              ["Ctrl+1 … Ctrl+8 / Ctrl+9", "اختيار تبويب / آخر تبويب", "Select tab / last tab"],
              ["Ctrl+R / F5", "إعادة تحميل الصفحة", "Reload page"],
              ["Ctrl+Shift+R / Ctrl+F5", "تحديث كامل للصفحة", "Hard reload page"],
              ["F11", "عرض الصفحة بملء الشاشة / العودة", "Full-screen page / return to window"],
              ["Escape", "إخفاء الأدوات الظاهرة أثناء ملء الشاشة", "Hide revealed controls in full screen"],
              ["Alt+← / Alt+→", "رجوع / تقدم", "Back / forward"],
              ["Ctrl+ + / Ctrl+ − / Ctrl+0", "تكبير / تصغير / الحجم الأصلي", "Zoom in / out / reset"],
              ["Ctrl+H / Ctrl+J", "السجل / التنزيلات", "History / downloads"],
              ["Ctrl+D", "إضافة إلى المفضلة", "Bookmark page"],
            ].map(([keys, ar, en]) => <tr key={keys}><td>{m.locale === "ar" ? ar : en}</td><td dir="ltr"><kbd>{keys}</kbd></td></tr>)}</tbody></table>
            <button autoFocus className="button" onClick={() => setShortcutsOpen(false)}>{t("dismiss")}</button>
          </section>
        </div>
      )}
      {confirmHistory && (
        <div className="modal-backdrop">
          <section
            ref={modalRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            className="modal"
          >
            <Trash2 size={24} />
            <h2 id="confirm-title">{t("clearHistory")}</h2>
            <p>{t("clearHistoryConfirm")}</p>
            <div className="button-row">
              <button
                className="button danger"
                onClick={() => {
                  setConfirmHistory(false);
                  void m.run("history_clear");
                }}
              >
                {t("confirm")}
              </button>
              <button
                className="button"
                autoFocus
                onClick={() => setConfirmHistory(false)}
              >
                {t("cancel")}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
