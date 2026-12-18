import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emptySnapshot } from "./bridge";
import { useBrowser } from "./useBrowser";
const mocks = vi.hoisted(() => ({command:vi.fn(), event:()=>{}}));
vi.mock("./bridge", async original => ({...await original<typeof import("./bridge")>(),native:()=>true,command:mocks.command}));
vi.mock("@tauri-apps/api/event", () => ({listen:vi.fn(async (_name, fn) => {mocks.event=fn; return ()=>{};})}));
beforeEach(() => {vi.useFakeTimers(); mocks.command.mockResolvedValue({...structuredClone(emptySnapshot),libraryRevision:1}); vi.spyOn(document,"visibilityState","get").mockReturnValue("visible");});
afterEach(() => {cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks();});
it("reduces idle snapshot polling to six calls per minute and stops when hidden", async () => {
  renderHook(useBrowser);
  await act(async () => {await vi.advanceTimersByTimeAsync(100);});
  mocks.command.mockClear();
  await act(async () => {await vi.advanceTimersByTimeAsync(60_000);});
  expect(mocks.command).toHaveBeenCalledTimes(6);
  expect(mocks.command).toHaveBeenLastCalledWith("app_snapshot",{libraryRevision:1});
  vi.spyOn(document,"visibilityState","get").mockReturnValue("hidden");
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  mocks.command.mockClear();
  await act(async () => {await vi.advanceTimersByTimeAsync(60_000);});
  expect(mocks.command).not.toHaveBeenCalled();
});
it("coalesces native events and preserves the library when the server omits unchanged lists", async () => {
  const history = [{id:1,title:"page",url:"https://example.com"}];
  mocks.command.mockResolvedValue({...structuredClone(emptySnapshot),history,libraryRevision:3});
  const {result} = renderHook(useBrowser);
  await act(async () => {await vi.advanceTimersByTimeAsync(100);});
  const originalHistory = result.current.snapshot.history;
  const {history:_h, bookmarks:_b, ...delta} = {...structuredClone(emptySnapshot),libraryRevision:3};
  mocks.command.mockResolvedValue(delta); mocks.command.mockClear();
  act(() => {for (let i=0;i<30;i++) mocks.event();});
  await act(async () => {await vi.advanceTimersByTimeAsync(100);});
  expect(mocks.command).toHaveBeenCalledTimes(1);
  expect(result.current.snapshot.history).toBe(originalHistory);
  expect(result.current.snapshot.history[0].url).toBe("https://example.com");
});
it("refreshes state when switching sections without requesting automation frames", async () => {
  const {result} = renderHook(useBrowser);
  await act(async () => {await vi.advanceTimersByTimeAsync(100);});
  act(() => result.current.setSection("downloads"));
  await act(async () => {});
  expect(mocks.command).toHaveBeenLastCalledWith("app_snapshot",{libraryRevision:1});
  act(() => result.current.setSection("browser"));
  await act(async () => {});
  expect(mocks.command).toHaveBeenLastCalledWith("app_snapshot",{libraryRevision:1});
});

it("keeps stop and reload available while a normal command is waiting for a snapshot", async () => {
  const {result} = renderHook(useBrowser);
  await act(async () => {await vi.advanceTimersByTimeAsync(100);});
  let release!: (value: typeof emptySnapshot) => void;
  const blocked = new Promise<typeof emptySnapshot>(resolve => { release = resolve; });
  mocks.command.mockImplementation(name => name === "app_snapshot" ? blocked : Promise.resolve());
  let pending!: Promise<boolean>;
  await act(async () => {pending = result.current.run("bookmark_add", {url:"https://example.org"});});
  expect(result.current.busy).toBe(true);
  await act(async () => {
    expect(await result.current.run("tab_action", {id:"tab-test",action:"stop"})).toBe(true);
    expect(await result.current.run("tab_action", {id:"tab-test",action:"reload"})).toBe(true);
  });
  expect(mocks.command).toHaveBeenCalledWith("tab_action", {id:"tab-test",action:"stop"});
  await act(async () => {release(structuredClone(emptySnapshot)); await pending;});
  expect(result.current.busy).toBe(false);
});

it("recovers polling after an unresponsive snapshot and ignores its late result", async () => {
  let release!: (value: typeof emptySnapshot) => void;
  mocks.command.mockImplementationOnce(() => new Promise(resolve => {release = resolve;}));
  const {result} = renderHook(useBrowser);
  await act(async () => {await vi.advanceTimersByTimeAsync(5001);});
  expect(result.current.connectionError).toBe(true);
  const recovered = {...structuredClone(emptySnapshot),settings:{...emptySnapshot.settings,locale:"en" as const}};
  mocks.command.mockResolvedValue(recovered);
  await act(async () => {await vi.advanceTimersByTimeAsync(10_000);});
  expect(result.current.connectionError).toBe(false);
  expect(result.current.locale).toBe("en");
  await act(async () => {release(structuredClone(emptySnapshot));});
  expect(result.current.locale).toBe("en");
});

it("refreshes during a continuous stream of state events", async () => {
  renderHook(useBrowser);
  await act(async () => {await vi.advanceTimersByTimeAsync(100);});
  mocks.command.mockClear();
  await act(async () => {
    for (let i=0;i<20;i++) { mocks.event(); await vi.advanceTimersByTimeAsync(25); }
  });
  expect(mocks.command.mock.calls.length).toBeGreaterThanOrEqual(4);
  expect(mocks.command.mock.calls.length).toBeLessThanOrEqual(6);
});
