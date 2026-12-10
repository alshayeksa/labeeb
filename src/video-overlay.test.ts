import { afterEach, expect, it, vi } from "vitest";
import overlay from "../src-tauri/src/video-overlay.js?raw";
const box = {x:10,y:10,top:10,left:10,right:650,bottom:370,width:640,height:360,toJSON:()=>({})};
/** Runs the page script in the test document and returns the buttons it draws. */
async function mount(html: string) {
  vi.stubGlobal('ResizeObserver', class {observe() {} unobserve() {} disconnect() {}});
  const roots: ShadowRoot[] = [];
  const original = HTMLElement.prototype.attachShadow;
  vi.spyOn(HTMLElement.prototype, "attachShadow").mockImplementation(function(this:HTMLElement, options) {
    const root = original.call(this, options); roots.push(root); return root;
  });
  vi.spyOn(HTMLVideoElement.prototype, "getBoundingClientRect").mockReturnValue(box);
  delete (window as {__labeebVideoOverlay?: boolean}).__labeebVideoOverlay;
  document.body.innerHTML = html;
  window.eval(overlay);
  document.dispatchEvent(new Event("DOMContentLoaded"));
  await new Promise(resolve=>setTimeout(resolve,50));
  return () => Array.from(roots[0].querySelectorAll('button'));
}
/** The address a click on a button would offer to the shell. */
const offered = (button: HTMLButtonElement) => button.dataset.offer || null;
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.querySelector('[data-labeeb-video-buttons]')?.remove(); });

it("puts a download mark on a video and on a player inserted later", async () => {
  const buttons = await mount('<video src="https://example.org/sample.mp4"></video>');
  expect(buttons()).toHaveLength(1);
  expect(buttons()[0].disabled).toBe(false);
  expect(buttons()[0].querySelector('svg')).not.toBeNull();
  expect(buttons()[0].textContent).toMatch(/Download|تحميل/);
  // A streamed player on an insecure test page has nothing safe to offer.
  const video = document.createElement('video'); video.src = 'blob:unsupported'; document.body.append(video);
  await new Promise(resolve=>setTimeout(resolve,250));
  expect(buttons()).toHaveLength(2);
  expect(buttons()[1].disabled).toBe(true);
});
it("offers the media file itself on ordinary sites", async () => {
  const buttons = await mount('<video src="https://example.org/sample.mp4"></video>');
  expect(offered(buttons()[0])).toBe("https://example.org/sample.mp4");
});
it("offers a streamed clip by the link of its own block in a feed", async () => {
  const buttons = await mount(`
    <article><div><video src="blob:one"></video></div><a href="https://www.tiktok.com/@a/video/111">clip</a><a href="https://www.tiktok.com/@a/video/111?lang=ar">again</a></article>
    <article><div><video src="blob:two"></video></div><a href="https://www.tiktok.com/@b/video/222">clip</a></article>`);
  expect(buttons().map(button => button.disabled)).toEqual([false, false]);
  expect(offered(buttons()[0])).toBe("https://www.tiktok.com/@a/video/111");
  expect(offered(buttons()[1])).toBe("https://www.tiktok.com/@b/video/222");
});
it("does not guess between several clips that share a block", async () => {
  const buttons = await mount('<section><video src="blob:x"></video><a href="https://x.com/a/status/1">one</a><a href="https://x.com/b/status/2">two</a></section>');
  expect(buttons()[0].disabled).toBe(true);
});
