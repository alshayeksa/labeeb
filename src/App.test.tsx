import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { emptySnapshot } from "./bridge";
import type { Snapshot } from "./bridge";
const mocks = vi.hoisted(() => ({ native: vi.fn(), command: vi.fn() }));
vi.mock("./bridge", async (original) => ({
  ...(await original<typeof import("./bridge")>()),
  native: mocks.native,
  command: mocks.command,
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./chatTransport",()=>({askChat:(args:Record<string,unknown>)=>mocks.command("ai_ask",args)}));
let state: Snapshot;
beforeEach(() => {
  localStorage.clear();
  state = structuredClone(emptySnapshot);
  mocks.native.mockReturnValue(false);
  mocks.command.mockImplementation(async (name: string) =>
    name === "app_snapshot" ? state : undefined,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
describe("desktop shell", () => {
  it("opens a private window from More tools and Ctrl+Shift+N", async () => {
    mocks.native.mockReturnValue(true);
    render(<App/>);
    await userEvent.click(screen.getByRole("button", {name:"أدوات إضافية"}));
    await userEvent.click(screen.getByRole("button", {name:"نافذة خفية جديدة"}));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("private_window_open", undefined));
    await waitFor(() => expect(screen.getByRole("button", {name:"نافذة خفية جديدة"})).toBeEnabled());
    mocks.command.mockClear();
    fireEvent.keyDown(document, {key:"N",ctrlKey:true,shiftKey:true});
    expect(mocks.command).toHaveBeenCalledWith("private_window_open", undefined);
  });
  it("marks a private window and explains what stays on the device", async () => {
    mocks.native.mockReturnValue(true);
    state.privateWindow = true;
    state.settings.passwordSaveSupported = true;
    render(<App/>);
    expect(await screen.findByRole("heading", {name:"أنت تتصفح في الوضع الخفي"})).toBeVisible();
    expect(screen.getByText("تصفح خفي")).toBeVisible();
    expect(screen.getByText(/الملفات التي تنزّلها تبقى على الجهاز/)).toBeVisible();
    for (const name of ["السجل", "المفضلة", "الإعدادات", "المساعد الذكي", "تعبئة من خزنة لبيب"]) {
      expect(screen.queryByRole("button", {name})).not.toBeInTheDocument();
    }
    fireEvent.keyDown(document, {key:"d",ctrlKey:true});
    fireEvent.keyDown(document, {key:"t",ctrlKey:true,shiftKey:true});
    expect(mocks.command.mock.calls.some(([name]) => name === "bookmark_add" || name === "tab_reopen")).toBe(false);
    await userEvent.click(screen.getByRole("button", {name:"علامة تبويب جديدة"}));
    expect(mocks.command).toHaveBeenCalledWith("tab_create", {url:"about:blank"});
  });
  it("uses an isolated download list without the persistent media library in private windows", async () => {
    mocks.native.mockReturnValue(true);
    state.privateWindow = true;
    state.settings.locale = "en";
    render(<App/>);
    await screen.findByRole("heading", {name:"You’re browsing privately"});
    await userEvent.click(screen.getByRole("button", {name:"Downloads"}));
    expect(screen.getByText(/Downloaded files stay on your device/)).toBeVisible();
    expect(screen.queryByText("Add a download link")).not.toBeInTheDocument();
    expect(mocks.command.mock.calls.some(([name]) => name === "media_list")).toBe(false);
  });
  it("selects the whole address on the first click and permits editing on the next", async () => {
    mocks.native.mockReturnValue(true);
    state.activeTabId = "tab-address";
    state.tabs = [{id:"tab-address",title:"Page",url:"https://example.org/a?b=c"}];
    render(<App/>);
    const address = screen.getByRole("combobox") as HTMLInputElement;
    await waitFor(() => expect(address).toHaveValue(state.tabs[0].url));
    await userEvent.click(address);
    expect([address.selectionStart, address.selectionEnd]).toEqual([0, address.value.length]);
    // An already-focused address must allow positioning the caret.
    fireEvent.mouseDown(address, {button:0});
    address.setSelectionRange(8, 8);
    fireEvent.mouseUp(address, {button:0});
    expect([address.selectionStart, address.selectionEnd]).toEqual([8, 8]);
    // Native child webviews can take focus without changing activeElement here.
    fireEvent.blur(window);
    fireEvent.mouseDown(address, {button:0});
    address.setSelectionRange(5, 5);
    fireEvent.mouseUp(address, {button:0});
    expect([address.selectionStart, address.selectionEnd]).toEqual([0, address.value.length]);
    await userEvent.click(screen.getByRole("button", {name:"إعادة التحميل"}));
    await userEvent.click(address);
    await userEvent.keyboard("example.net");
    expect(address).toHaveValue("example.net");
  });
  it.each([
    [{key:"r",ctrlKey:true}, "reload"],
    [{key:"F5"}, "reload"],
    [{key:"r",ctrlKey:true,shiftKey:true}, "reload-hard"],
    [{key:"F5",ctrlKey:true}, "reload-hard"],
    [{key:"F5",shiftKey:true}, "reload-hard"],
  ])("routes reload shortcut %j to %s", async (key, action) => {
    mocks.native.mockReturnValue(true);
    state.activeTabId = "tab-reload";
    state.tabs = [{id:"tab-reload",title:"Page",url:"https://example.org"}];
    render(<App/>);
    await screen.findByRole("tab", {name:"Page"});
    fireEvent.keyDown(document, key);
    expect(mocks.command).toHaveBeenCalledWith("tab_action", {id:"tab-reload",action});
  });
  it("offers hard reload while the page is still loading", async () => {
    mocks.native.mockReturnValue(true);
    state.activeTabId = "tab-reload";
    state.tabs = [{id:"tab-reload",title:"Page",url:"https://example.org",loading:true}];
    render(<App/>);
    await userEvent.click(screen.getByRole("button", {name:"أدوات إضافية"}));
    await userEvent.click(screen.getByRole("button", {name:"تحديث كامل"}));
    expect(mocks.command).toHaveBeenCalledWith("tab_action", {id:"tab-reload",action:"reload-hard"});
  });
  it("uses native history availability and keeps stop enabled during loading", async () => {
    mocks.native.mockReturnValue(true);
    state.activeTabId = "tab-history";
    state.tabs = [{id:"tab-history",title:"Page",url:"https://example.org",loading:true,canGoBack:false,canGoForward:true}];
    render(<App/>);
    await waitFor(() => expect(screen.getByRole("button", {name:"إيقاف"})).toBeEnabled());
    expect(screen.getByRole("button", {name:"السابق"})).toBeDisabled();
    expect(screen.getByRole("button", {name:"التالي"})).toBeEnabled();
    await userEvent.click(screen.getByRole("button", {name:"إيقاف"}));
    expect(mocks.command).toHaveBeenCalledWith("tab_action", {id:"tab-history",action:"stop"});
  });
  it("shows and updates the Windows ad blocker setting in Arabic", async () => {
    mocks.native.mockReturnValue(true);
    state.settings.adBlockingSupported = true;
    state.settings.adBlocking = true;
    render(<App/>);
    await userEvent.click(screen.getByRole("button", {name:"الإعدادات"}));
    const blocker = await screen.findByRole("switch", {name:"مانع الإعلانات"});
    expect(blocker).toHaveAttribute("aria-checked", "true");
    await userEvent.click(blocker);
    expect(mocks.command).toHaveBeenCalledWith("settings_update", {locale:"ar",adBlocking:false});
  });
  it("restores the committed address when a navigation is stopped", async () => {
    mocks.native.mockReturnValue(true);
    state.activeTabId = "tab-stop";
    state.tabs = [{id:"tab-stop",title:"Original page",url:"https://example.org/original",loading:true}];
    mocks.command.mockImplementation(async (name: string) => {
      if (name === "tab_action") state.tabs[0].loading = false;
      return name === "app_snapshot" ? structuredClone(state) : undefined;
    });
    render(<App/>);
    const address = screen.getByRole("combobox");
    await waitFor(() => expect(address).toHaveValue("https://example.org/original"));
    fireEvent.change(address, {target:{value:"https://example.org/stalled"}});
    await userEvent.click(screen.getByRole("button", {name:"إيقاف"}));
    await waitFor(() => expect(address).toHaveValue("https://example.org/original"));
  });
  it("offers Claude and a custom endpoint with model and protocol", async () => {
    mocks.native.mockReturnValue(true);
    render(<App/>);
    await userEvent.click(screen.getByRole("button", {name:"الإعدادات"}));
    await userEvent.click(screen.getByRole("radio", {name:"Claude"}));
    expect(screen.getByLabelText("اسم النموذج")).toHaveValue("claude-sonnet-5-5");
    expect(screen.getByLabelText("معرّف مساحة العمل (اختياري)")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("مفتاح API"), "synthetic-claude-key");
    fireEvent.submit(screen.getByLabelText("مفتاح API").closest("form")!);
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("ai_key_save", {key:"synthetic-claude-key",provider:"claude",model:"claude-sonnet-5-5",workspace:""}));
    await userEvent.click(screen.getByRole("radio", {name:"مخصّص"}));
    expect(screen.getByLabelText("مفتاح API")).toHaveValue("");
    await userEvent.type(screen.getByLabelText("اسم النموذج"), "my-model");
    await userEvent.type(screen.getByLabelText("عنوان API الكامل"), "https://example.com/v1/chat/completions");
    await userEvent.type(screen.getByLabelText("مفتاح API"), "synthetic-custom-key");
    fireEvent.submit(screen.getByLabelText("مفتاح API").closest("form")!);
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("ai_key_save", {key:"synthetic-custom-key",provider:"custom",model:"my-model",endpoint:"https://example.com/v1/chat/completions",protocol:"openai"}));
  });
  it("saves a key with the selected provider and clears keys on provider changes", async () => {
    mocks.native.mockReturnValue(true);
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "الإعدادات" }));
    const key = await screen.findByLabelText("مفتاح API");
    await userEvent.type(key, "synthetic-openai-key");
    await userEvent.click(screen.getByRole("radio", { name: "DeepSeek" }));
    expect(key).toHaveValue("");
    await userEvent.type(key, "synthetic-deepseek-key");
    fireEvent.submit(key.closest("form")!);
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("ai_key_save", { key: "synthetic-deepseek-key", provider: "deepseek", model: "deepseek-flash" }));
    await waitFor(() => expect(key).toHaveValue(""));
  });
  it("hides browser controls in fullscreen and restores them on exit", async () => {
    mocks.native.mockReturnValue(true);
    mocks.command.mockImplementation(async (name: string) => {
      if (name === "window_fullscreen_toggle") state.fullscreen = !state.fullscreen;
      return name === "app_snapshot" ? structuredClone(state) : undefined;
    });
    render(<App/>);
    await userEvent.click(screen.getByRole("button", {name:"المساعد الذكي"}));
    fireEvent.keyDown(document, {key:"F11"});
    await waitFor(() => expect(screen.queryByRole("banner")).not.toBeInTheDocument());
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(document.querySelector("#assistant-panel")).toBeNull();
    expect(document.querySelector(".app-shell")).toHaveClass("immersive");
    fireEvent.keyDown(document, {key:"l",ctrlKey:true});
    await waitFor(() => expect(screen.getByRole("banner")).toBeVisible());
    fireEvent.keyDown(document, {key:"Escape"});
    await waitFor(() => expect(screen.queryByRole("banner")).not.toBeInTheDocument());
    fireEvent.keyDown(document, {key:"F11"});
    await waitFor(() => expect(screen.getByRole("banner")).toBeVisible());
    expect(screen.getByRole("navigation")).toBeVisible();
    expect(document.querySelector("#assistant-panel")).not.toBeNull();
  });

  it("keeps tabs and controls in full screen where the platform does not use immersive mode", async () => {
    mocks.native.mockReturnValue(true);
    state.fullscreen = true;
    (state.settings as {fullscreenImmersive?: boolean}).fullscreenImmersive = false;
    render(<App/>);
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("app_snapshot", expect.anything()));
    expect(screen.getByRole("banner")).toBeVisible();
    expect(screen.getByRole("tablist")).toBeVisible();
    expect(document.querySelector(".app-shell")).not.toHaveClass("immersive");
  });

  it("draws its own window buttons in full screen where the tabs are the title bar", async () => {
    mocks.native.mockReturnValue(true);
    (state.settings as {fullscreenImmersive?: boolean; titlebarOverlay?: boolean}).fullscreenImmersive = false;
    (state.settings as {titlebarOverlay?: boolean}).titlebarOverlay = true;
    render(<App/>);
    await waitFor(() => expect(document.querySelector(".app-shell")).toHaveClass("window-buttons"));
    expect(document.querySelector(".own-window-buttons")).toBeNull();
    cleanup();
    state.fullscreen = true;
    render(<App/>);
    fireEvent.click(await screen.findByRole("button", {name:"إغلاق النافذة"}));
    expect(mocks.command).toHaveBeenCalledWith("window_close");
    fireEvent.click(screen.getByRole("button", {name:"الخروج من ملء الشاشة"}));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("window_fullscreen_toggle", undefined));
    expect(document.querySelector(".app-shell")).toHaveClass("window-buttons");
  });

  it("moves the window from empty title bar space only where the tabs are the title bar", async () => {
    mocks.native.mockReturnValue(true);
    render(<App/>);
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("app_snapshot", expect.anything()));
    fireEvent.mouseDown(screen.getByRole("banner"), {button:0});
    expect(mocks.command).not.toHaveBeenCalledWith("window_drag", expect.anything());
    cleanup();
    (state.settings as {titlebarOverlay?: boolean}).titlebarOverlay = true;
    render(<App/>);
    await waitFor(() => expect(document.querySelector(".app-shell")).toHaveClass("window-buttons"));
    fireEvent.mouseDown(screen.getByRole("tablist"), {button:0, detail:1});
    expect(mocks.command).toHaveBeenCalledWith("window_drag", {zoom:false});
    fireEvent.mouseDown(screen.getByRole("banner"), {button:0, detail:2});
    expect(mocks.command).toHaveBeenCalledWith("window_drag", {zoom:true});
    mocks.command.mockClear();
    fireEvent.mouseDown(screen.getByRole("button", {name:"علامة تبويب جديدة"}), {button:0});
    expect(mocks.command).not.toHaveBeenCalledWith("window_drag", expect.anything());
  });

  it("toggles native full screen with F11 and ignores repeats and modified keys", async () => {
    mocks.native.mockReturnValue(true);
    render(<App/>);
    fireEvent.keyDown(document, {key:"F11"});
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("window_fullscreen_toggle", undefined));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("app_snapshot", expect.anything()));
    mocks.command.mockClear();
    fireEvent.keyDown(document, {key:"F11", repeat:true});
    fireEvent.keyDown(document, {key:"F11", ctrlKey:true});
    fireEvent.keyDown(document, {key:"F11", shiftKey:true});
    expect(mocks.command).not.toHaveBeenCalledWith("window_fullscreen_toggle", undefined);
    fireEvent.keyDown(document, {key:"F11"});
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("window_fullscreen_toggle", undefined));
  });

  it("saves the Windows password preference through the native host", async () => {
    mocks.native.mockReturnValue(true);
    state.settings.passwordSaveSupported = true;
    state.settings.passwordSave = false;
    mocks.command.mockImplementation(async (name: string, args?: {passwordSave?: boolean}) => {
      if (name === "settings_update") state.settings.passwordSave = args?.passwordSave;
      return name === "app_snapshot" ? structuredClone(state) : undefined;
    });
    render(<App/>);
    await userEvent.click(screen.getByRole("button", {name:"الإعدادات"}));
    const toggle = await screen.findByRole("switch", {name:"السماح بحفظ كلمات المرور"});
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).toHaveTextContent("غير مفعّل");
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    expect(toggle).toHaveTextContent("— مفعّل");
    expect(screen.getByText("تم تفعيل السماح بحفظ كلمات المرور.")).toBeInTheDocument();
    expect(mocks.command).toHaveBeenCalledWith("settings_update", {locale:"ar",passwordSave:true});
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
  });
  it("does not offer password saving on unsupported platforms", async () => {
    render(<App/>);
    await userEvent.click(screen.getByRole("button", {name:"الإعدادات"}));
    expect(screen.queryByRole("switch", {name:"السماح بحفظ كلمات المرور"})).not.toBeInTheDocument();
  });

  it("routes Ctrl+F to native find for the active page", async () => {
    mocks.native.mockReturnValue(true);
    state.tabs = [{id:"tab-find",title:"Example",url:"https://example.com"}]; state.activeTabId="tab-find";
    render(<App/>);
    await screen.findByRole("tab", {name:"Example"});
    fireEvent.keyDown(document, {key:"f",ctrlKey:true});
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("tab_find",{id:"tab-find"}));
  });
  it("shows a download failure and retries only on an explicit click", async () => {
    mocks.native.mockReturnValue(true);
    state.downloads = [{id:"download-1",name:"file.zip",url:"https://example.com/file.zip",status:"failed",error:"Interrupted download"}];
    render(<App/>);
    await userEvent.click(screen.getByRole("button",{name:"التنزيلات"}));
    expect(await screen.findByText("Interrupted download")).toBeInTheDocument();
    expect(mocks.command.mock.calls.some(([name])=>name==="download_retry")).toBe(false);
    await userEvent.click(screen.getByRole("button",{name:"إعادة المحاولة"}));
    expect(mocks.command).toHaveBeenCalledWith("download_retry",{id:"download-1"});
  });
  it("switches appearance from the toolbar and retains the choice after remount", async () => {
    localStorage.setItem("labeeb.theme", "dark");
    const first = render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "أدوات إضافية" }));
    await userEvent.click(screen.getByRole("button", { name: "تفعيل الوضع النهاري" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("labeeb.theme")).toBe("light");
    first.unmount();
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe("light");
    await userEvent.click(screen.getByRole("button", { name: "الإعدادات" }));
    expect(screen.getByRole("button", { name: "نهاري" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "ليلي" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
  it("keeps the former side menu in the toolbar and leaves the whole width to the page", async () => {
    render(<App />);
    const nav = screen.getByRole("navigation");
    expect(nav.closest(".toolbar")).not.toBeNull();
    expect(within(nav).getAllByRole("button").map(b => b.getAttribute("aria-label"))).toEqual(["المفضلة", "السجل", "التنزيلات", "الإعدادات", "عن لبيب"]);
    expect(document.querySelector(".rail, .statusbar")).toBeNull();
    expect(screen.queryByRole("button", {name:/Viora|توسيع القائمة/})).not.toBeInTheDocument();
    expect(Array.from(screen.getByRole("main").parentElement!.children).map(child => child.tagName)).toEqual(["MAIN"]);
    await userEvent.click(screen.getByRole("button", {name:"عن لبيب"}));
    expect(screen.getByRole("heading", {name:"شايع الشايع"})).toBeInTheDocument();
    expect(screen.getByRole("button", {name:"عن لبيب"})).toHaveAttribute("aria-current", "page");
    await userEvent.click(screen.getByRole("button", {name:"الإعدادات"}));
    expect(within(screen.getByRole("main")).queryByRole("button", {name:"عن لبيب"})).not.toBeInTheDocument();
    // Pressing the open page's button again returns to the website.
    await userEvent.click(screen.getByRole("button", {name:"الإعدادات"}));
    expect(screen.getByRole("button", {name:"الإعدادات"})).not.toHaveAttribute("aria-current");
    expect(document.querySelector("#browser-content")).not.toBeNull();
  });
  it("opens the extra tools in a strip under the toolbar and closes it with Escape", async () => {
    mocks.native.mockReturnValue(true);
    state.tabs = [{ id: "tab-1", title: "Page", url: "https://example.com" }];
    state.activeTabId = "tab-1";
    render(<App />);
    await screen.findByRole("tab", { name: "Page" });
    expect(screen.queryByRole("toolbar", {name:"أدوات إضافية"})).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", {name:"أدوات إضافية"}));
    const tools = screen.getByRole("toolbar", {name:"أدوات إضافية"});
    await userEvent.click(within(tools).getByRole("button", {name:"تكبير (Ctrl+)"}));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("tab_zoom", { id: "tab-1", scale: 1.1 }));
    fireEvent.keyDown(document, {key:"Escape"});
    expect(screen.queryByRole("toolbar", {name:"أدوات إضافية"})).not.toBeInTheDocument();
  });
  it("offers a video download on video sites such as TikTok and Snapchat, not on other pages", async () => {
    mocks.native.mockReturnValue(true);
    state.tabs = [{ id: "tab-1", title: "Clip", url: "https://www.tiktok.com/@user/video/7412345678901234567" }, { id: "tab-2", title: "Docs", url: "https://example.com/docs" }];
    state.activeTabId = "tab-1";
    mocks.command.mockImplementation(async (name: string, args?: { id: string }) => {
      if (name === "tab_select") state = { ...state, activeTabId: args!.id };
      return name === "app_snapshot" ? state : undefined;
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", {name:"تحميل الفيديو"}));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("www.tiktok.com")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", {name:"720p"}));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("video_start", {url:"https://www.tiktok.com/@user/video/7412345678901234567", quality:"720", folder:null}));
    await userEvent.click(screen.getByRole("tab", { name: "Docs" }));
    await waitFor(() => expect(screen.queryByRole("button", {name:"تحميل الفيديو"})).not.toBeInTheDocument());
  });
  it("marks a tab an agent is driving and stops agent control from the toolbar", async () => {
    mocks.native.mockReturnValue(true);
    state.tabs = [{ id: "tab-1", title: "Page", url: "https://example.com", agent: true }];
    state.activeTabId = "tab-1";
    render(<App />);
    expect(await screen.findByLabelText("يتحكم به وكيل ذكي")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", {name:/وكيل يتصفح/}));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("agent_set_enabled", {enabled:false}));
  });
  it("leads the start page with the agent skill and the import, and imports from the chosen browser", async () => {
    mocks.native.mockReturnValue(true);
    state.settings.agent = {enabled:false, command:"labeeb-agent"};
    mocks.command.mockImplementation(async (name: string) => {
      if (name === "browser_import_sources") return [
        {id:"chrome:Default", browser:"chrome", profile:"Me", bookmarks:true, history:true},
        {id:"edge:Default", browser:"edge", profile:"Work", bookmarks:true, history:false},
      ];
      if (name === "browser_import_run") return [12, 340];
      return name === "app_snapshot" ? structuredClone(state) : undefined;
    });
    render(<App />);
    expect(await screen.findByRole("heading", {name:"مهارة تربط لبيب بنماذج الذكاء الاصطناعي"})).toBeInTheDocument();
    expect(screen.getByRole("heading", {name:"استيراد بياناتك من Chrome و Edge"})).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", {name:"استيراد بياناتي"}));
    expect(await screen.findByRole("heading", {name:"استيراد من Chrome و Edge"})).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", {name:/Microsoft Edge/}));
    expect(screen.getByRole("checkbox", {name:/سجل التصفح/})).toBeDisabled();
    await userEvent.click(screen.getByRole("button", {name:"استيراد الآن"}));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("browser_import_run", {source:"edge:Default", bookmarks:true, history:false}));
    expect(await screen.findByText("استُورد من Microsoft Edge: 12 في المفضلة و340 في السجل.")).toBeInTheDocument();
    cleanup();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", {name:"إعداد المهارة"}));
    expect(await screen.findByRole("switch", {name:"السماح للوكلاء الأذكياء بالتحكم في لبيب"})).toBeInTheDocument();
  });
  it("offers default-browser and agent settings only where the native side reports them", async () => {
    mocks.native.mockReturnValue(true);
    render(<App />);
    await userEvent.click(screen.getByRole("button", {name:"الإعدادات"}));
    expect(screen.queryByRole("heading", {name:"المتصفح الافتراضي"})).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", {name:"السماح للوكلاء الأذكياء بالتحكم في لبيب"})).not.toBeInTheDocument();
    cleanup();
    state.settings.defaultBrowser = {supported:true, registered:false, isDefault:false};
    state.settings.agent = {enabled:false, command:'"C:\\Labeeb\\labeeb-browser.exe" agent'};
    mocks.command.mockImplementation(async (name: string, args?: {enabled?: boolean}) => {
      if (name === "agent_set_enabled") state.settings.agent = {...state.settings.agent!, enabled: !!args?.enabled};
      if (name === "agent_skill_install") return "C:\\Users\\me\\.claude\\skills\\labeeb-browser\\SKILL.md";
      return name === "app_snapshot" ? structuredClone(state) : undefined;
    });
    render(<App />);
    await userEvent.click(screen.getByRole("button", {name:"الإعدادات"}));
    await userEvent.click(await screen.findByRole("button", {name:"اجعل لبيب المتصفح الافتراضي"}));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("default_browser_set", undefined));
    const toggle = screen.getByRole("switch", {name:"السماح للوكلاء الأذكياء بالتحكم في لبيب"});
    expect(toggle).toHaveAttribute("aria-checked", "false");
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    expect(mocks.command).toHaveBeenCalledWith("agent_set_enabled", {enabled:true});
    await userEvent.click(screen.getByRole("button", {name:"تثبيت المهارة في Claude"}));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("agent_skill_install", {target:"claude"}));
    await userEvent.click(screen.getByRole("button", {name:"تثبيت المهارة في Codex"}));
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("agent_skill_install", {target:"codex"}));
    expect(await screen.findByText(/حُفظت مهارة التصفح في/)).toBeInTheDocument();
  });
  it("switches languages from the tools strip and removes the closed assistant column", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("button", {name:"أدوات إضافية"}));
    const language = screen.getByRole("group", {name:"لغة الواجهة"});
    await userEvent.click(within(language).getByRole("button", {name:"English"}));
    expect(document.documentElement.dir).toBe("ltr");
    await userEvent.click(within(language).getByRole("button", {name:"عربي"}));
    expect(document.documentElement.dir).toBe("rtl");
    const toggle = screen.getByRole("button", {name:"المساعد الذكي"});
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByRole("complementary");
    await userEvent.click(within(panel).getByRole("button", {name:"إغلاق"}));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.getByRole("main").parentElement).toHaveClass("assistant-closed");
  });
  it("offers local history and bookmarks, then opens the keyboard-selected address", async () => {
    mocks.native.mockReturnValue(true);
    state.history = [{id:1, title:"متجر ريفي", url:"https://reefi.me/"}];
    state.bookmarks = [{id:2, title:"الموقع الشخصي", url:"https://alshaye.ai/"}];
    render(<App />);
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("app_snapshot", expect.any(Object)));
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "reef");
    expect(await screen.findByRole("option", {name:/متجر ريفي/})).toBeInTheDocument();
    expect(mocks.command.mock.calls.some(([name]) => name === "tab_create")).toBe(false);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("tab_create", {url:"https://reefi.me/"}));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
  it("dismisses suggestions with Escape without losing the typed draft", async () => {
    mocks.native.mockReturnValue(true);
    state.history = [{id:1, title:"Reefi", url:"https://reefi.me/"}];
    render(<App />);
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "reef");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Escape}");
    expect(input).toHaveValue("reef");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
  it("completes a bare hostname with Ctrl+Enter without double navigation", async () => {
    mocks.native.mockReturnValue(true);
    state.tabs = [{ id: "tab-1", title: "Page", url: "https://example.com" }];
    state.activeTabId = "tab-1";
    render(<App />);
    const input = screen.getByRole("combobox", { name: "ابحث أو أدخل عنوان موقع" });
    await waitFor(() => expect(input).toHaveValue("https://example.com"));
    fireEvent.change(input, { target: { value: "alshaye" } });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("tab_navigate", { id: "tab-1", url: "https://www.alshaye.com/" }));
    expect(mocks.command.mock.calls.filter(([name]) => name === "tab_navigate")).toHaveLength(1);
  });
  it("zooms the native page and reopens a closed tab with the standard shortcuts", async () => {
    mocks.native.mockReturnValue(true);
    state.tabs = [{ id: "tab-1", title: "Page", url: "https://example.com", zoom: 1.25 }];
    state.activeTabId = "tab-1";
    render(<App />);
    await screen.findByText("125%");
    fireEvent.keyDown(document, { key: "+", ctrlKey: true });
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("tab_zoom", { id: "tab-1", scale: 1.5 }));
    await act(async () => {});
    fireEvent.keyDown(document, { key: "T", ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("tab_reopen", undefined));
  });
  it("opens the developer website in a native tab without navigating the privileged shell", async () => {
    mocks.native.mockReturnValue(true);
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "عن لبيب" }));
    const website = screen.getByRole("link", { name: /alshaye.ai/ });
    expect(website).toHaveAttribute("href", "https://alshaye.ai/");
    await userEvent.click(website);
    await waitFor(() => expect(mocks.command).toHaveBeenCalledWith("tab_create", { url: "https://alshaye.ai/" }));
    expect(screen.queryByRole("heading", { name: "شايع الشايع" })).not.toBeInTheDocument();
  });
  it("restores the actual address when switching tabs with the same URL", async () => {
    mocks.native.mockReturnValue(true);
    state.tabs = [
      { id: "tab-1", title: "One", url: "https://example.com" },
      { id: "tab-2", title: "Two", url: "https://example.com" },
    ];
    state.activeTabId = "tab-1";
    mocks.command.mockImplementation(async (name: string, args?: { id: string }) => {
      if (name === "tab_select") state = { ...state, activeTabId: args!.id };
      return name === "app_snapshot" ? state : undefined;
    });
    render(<App />);
    const input = screen.getByRole("combobox", { name: "ابحث أو أدخل عنوان موقع" });
    await waitFor(() => expect(input).toHaveValue("https://example.com"));
    await userEvent.clear(input);
    await userEvent.type(input, "https://draft.example");
    await userEvent.click(screen.getByRole("tab", { name: "Two" }));
    await waitFor(() => expect(input).toHaveValue("https://example.com"));
  });
  it.each([
    ["http://example.com", "اتصال HTTP غير مشفّر", false],
    ["https://example.com", "اتصال HTTPS", true],
    ["about:blank", "لا يوجد اتصال بصفحة", false],
  ])("shows the appropriate connection indicator for %s", async (url, label, locked) => {
    mocks.native.mockReturnValue(true);
    state.tabs = [{ id: "tab-1", title: "Page", url }];
    state.activeTabId = "tab-1";
    render(<App />);
    await screen.findByRole("tab", { name: "Page" });
    const indicator = screen.getByRole("img", { name: label });
    expect(!!indicator.querySelector(".lucide-lock")).toBe(locked);
  });
  it("is Arabic first and does not fake desktop capabilities", async () => {
    render(<App />);
    expect(document.documentElement.dir).toBe("rtl");
    expect(
      screen.getByText("افتح تطبيق سطح المكتب للتصفح"),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "علامة تبويب جديدة" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "يتطلب هذا الإجراء تطبيق سطح المكتب",
    );
    expect(mocks.command).not.toHaveBeenCalled();
  });
  it("switches to English and LTR without frontend storage", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "أدوات إضافية" }));
    await userEvent.click(screen.getByRole("button", { name: "English" }));
    expect(document.documentElement.dir).toBe("ltr");
    expect(screen.getByText("A calmer way to browse.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByText("AI connection")).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });
  it("sends real navigation to the native backend", async () => {
    mocks.native.mockReturnValue(true);
    state.tabs = [{ id: "tab-1", title: "Page", url: "https://example.com" }];
    state.activeTabId = "tab-1";
    render(<App />);
    const input = screen.getByRole("combobox", {
      name: "ابحث أو أدخل عنوان موقع",
    });
    await waitFor(() => expect(input).toHaveValue("https://example.com"));
    await userEvent.clear(input);
    await userEvent.type(input, "https://openai.com{Enter}");
    await waitFor(() =>
      expect(mocks.command).toHaveBeenCalledWith("tab_navigate", {
        id: "tab-1",
        url: "https://openai.com/",
      }),
    );
  });
  it("does not expose automation or approvals in navigation", async () => {
    render(<App />);
    expect(screen.queryByRole("button", { name: "الموافقات" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "الأتمتة" })).not.toBeInTheDocument();
  });
  it("clears transient secrets after native keychain save", async () => {
    mocks.native.mockReturnValue(true);
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "الإعدادات" }));
    const field = screen.getByLabelText("مفتاح API");
    await userEvent.type(field, "test-not-real-secret");
    await userEvent.click(screen.getByRole("button", { name: "حفظ المفتاح" }));
    await waitFor(() => expect(field).toHaveValue(""));
    expect(mocks.command).toHaveBeenCalledWith("ai_key_save", {
      key: "test-not-real-secret",
      provider: "openai",
      model: "gpt-4.1-mini",
    });
    expect(localStorage.length).toBe(0);
  });
  it("sends only the typed message to AI", async () => {
    mocks.native.mockReturnValue(true);
    state.settings.aiConfigured = true;
    mocks.command.mockImplementation(async (name: string) =>
      name === "app_snapshot"
        ? state
        : name === "ai_ask"
          ? { text: "Response" }
          : undefined,
    );
    render(<App />);
    await userEvent.click(
      screen.getByRole("button", { name: "المساعد الذكي" }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "اسأل المساعد…" }),
      "Help me plan",
    );
    await userEvent.click(screen.getByRole("button", { name: "إرسال" }));
    expect(await screen.findByText("Response")).toBeInTheDocument();
    expect(mocks.command).toHaveBeenCalledWith("ai_ask", {
      prompt: "Help me plan",
      history: [],
    });
  });
  it("opens assistant links in Labeeb without closing the conversation", async () => {
    mocks.native.mockReturnValue(true);
    state.settings.aiConfigured = true;
    mocks.command.mockImplementation(async (name: string) => name === 'app_snapshot' ? state : name === 'ai_ask' ? {text:'[صفحة المثال](https://example.com/guide)'} : undefined);
    render(<App/>);
    await userEvent.click(screen.getByRole('button',{name:'المساعد الذكي'}));
    fireEvent.change(screen.getByRole('textbox',{name:'اسأل المساعد…'}),{target:{value:'أعطني الرابط'}});
    fireEvent.click(screen.getByRole('button',{name:'إرسال'}));
    const link = await screen.findByRole('link',{name:'صفحة المثال'});
    fireEvent.click(link);
    await waitFor(()=>expect(mocks.command).toHaveBeenCalledWith('tab_create',{url:'https://example.com/guide'}));
    expect(screen.getByRole('complementary',{name:'المساعد الذكي'})).toBeInTheDocument();
  });
  it("does not allow an older snapshot to overwrite a newer result", async () => {
    mocks.native.mockReturnValue(true);
    let oldResolve!: (value: Snapshot) => void;
    let calls = 0;
    const old = structuredClone(emptySnapshot);
    old.settings.locale = "en";
    mocks.command.mockImplementation(async (name: string) => {
      if (name === "app_snapshot") {
        calls++;
        if (calls === 1)
          return new Promise<Snapshot>((resolve) => {
            oldResolve = resolve;
          });
        return state;
      }
      return undefined;
    });
    render(<App />);
    await userEvent.click(
      screen.getByRole("button", { name: "علامة تبويب جديدة" }),
    );
    await waitFor(() => expect(calls).toBeGreaterThanOrEqual(2));
    await act(async () => oldResolve(old));
    expect(document.documentElement.lang).toBe("ar");
  });
  it("lets Escape cancel history deletion before executing the command", async () => {
    mocks.native.mockReturnValue(true);
    state.history = [
      {
        id: 1,
        title: "Example",
        url: "https://example.com",
        visitedAt: 1794528000,
      },
    ];
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "السجل" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "مسح السجل" }),
    );
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(mocks.command.mock.calls.some((c) => c[0] === "history_clear")).toBe(
      false,
    );
    await userEvent.click(screen.getByRole("button", { name: "مسح السجل" }));
    await userEvent.click(screen.getByRole("button", { name: "تأكيد" }));
    await waitFor(() =>
      expect(mocks.command).toHaveBeenCalledWith("history_clear", undefined),
    );
  });
  it("removes a bookmark directly and stays on bookmarks", async () => {
    mocks.native.mockReturnValue(true);
    state.bookmarks = [{ id: 8, title: "Example", url: "https://example.com" }];
    mocks.command.mockImplementation(async (name: string) => {
      if (name === "bookmark_remove") state.bookmarks = [];
      if (name === "app_snapshot") return state;
    });
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "المفضلة" }));
    await userEvent.click(await screen.findByRole("button", { name: "إزالة" }));
    await waitFor(() => expect(screen.queryByText("Example")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "المفضلة" })).toBeInTheDocument();
    expect(mocks.command).toHaveBeenCalledWith("bookmark_remove", { id: 8 });
  });
  it("removes the key directly and updates settings", async () => {
    mocks.native.mockReturnValue(true);
    state.settings.aiConfigured = true;
    mocks.command.mockImplementation(async (name: string) => {
      if (name === "ai_key_delete") state.settings.aiConfigured = false;
      if (name === "app_snapshot") return state;
    });
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "الإعدادات" }));
    await userEvent.click(await screen.findByRole("button", { name: "إزالة المفتاح" }));
    expect(await screen.findByText("أُزيل مفتاح الذكاء الاصطناعي.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "إزالة المفتاح" })).not.toBeInTheDocument();
    expect(mocks.command).toHaveBeenCalledWith("ai_key_delete", undefined);
  });
});
it('moves native page bounds when language flips with the assistant open', async () => {
  mocks.native.mockReturnValue(true);
  state.tabs = [{id:'layout',title:'Layout page',url:'https://example.com/'}];
  state.activeTabId = 'layout';
  mocks.command.mockImplementation(async (name: string, args?: {locale?: 'ar' | 'en'}) => {
    if (name === 'settings_update' && args?.locale) state.settings.locale = args.locale;
    return name === 'app_snapshot' ? structuredClone(state) : undefined;
  });
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
    const x = this.closest('.app-shell')?.getAttribute('dir') === 'rtl' ? 380 : 72;
    return {x,y:100,width:700,height:600,top:100,left:x,right:x+700,bottom:700,toJSON:()=>({})};
  });
  try {
    render(<App/>);
    await screen.findByRole('tab',{name:'Layout page'});
    await userEvent.click(screen.getByRole('button',{name:'المساعد الذكي'}));
    await userEvent.click(screen.getByRole('button',{name:'أدوات إضافية'}));
    const panel = document.querySelector('#assistant-panel');
    expect(panel).not.toBeNull();
    for (const [language, x] of [['English',72],['عربي',380]] as const) {
      mocks.command.mockClear();
      await userEvent.click(screen.getByRole('button',{name:language}));
      await waitFor(() => expect(mocks.command).toHaveBeenCalledWith('browser_bounds',expect.objectContaining({x,width:700,visible:true})));
      expect(document.querySelector('#assistant-panel')).toBe(panel);
      expect(document.querySelector('.assistant-toggle')).toHaveAttribute('aria-expanded','true');
    }
  } finally { rect.mockRestore(); }
});
it('removes agent permissions from model settings', async () => {
  mocks.native.mockReturnValue(true);
  render(<App/>);
  await userEvent.click(screen.getByRole('button',{name: '\u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a'}));
  expect(document.querySelector('.agent-consent')).toBeNull();
});
