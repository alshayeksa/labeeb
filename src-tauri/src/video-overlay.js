(() => {
  if (!/^https?:$/.test(location.protocol) || window.__labeebVideoOverlay) return;
  window.__labeebVideoOverlay = true;
  const start = () => {
    const host = document.createElement('div');
    host.setAttribute('data-labeeb-video-buttons', '');
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646';
    const shadow = host.attachShadow({mode:'closed'});
    const style = document.createElement('style');
    style.textContent = 'button{position:fixed;pointer-events:auto;display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 14px 0 11px;background:#0e2a25e6;color:#fff;border:1px solid #7be0c8;border-radius:999px;font:600 13px/1 system-ui,sans-serif;box-shadow:0 4px 16px #0006;cursor:pointer;white-space:nowrap;backdrop-filter:blur(8px);transition:background-color .15s ease,transform .15s ease,opacity .15s ease;opacity:.94}button[hidden]{display:none}button:hover,button:focus-visible{background:#1f6657;opacity:1;transform:translateY(-1px);outline:2px solid #b7f7e7;outline-offset:1px}button:active{transform:none}button:disabled{background:#414750e6;border-color:#8b939e;cursor:help;opacity:.8;transform:none}svg{width:17px;height:17px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}@media (prefers-reduced-motion:reduce){button{transition:none}}';
    shadow.append(style); document.documentElement.append(host);
    const arabic = /^ar\b/i.test(navigator.language || '') || /^ar\b/i.test(document.documentElement.lang || '');
    const words = arabic
      ? {get:'تحميل', none:'غير متاح', by:'تحميل هذا الفيديو بواسطة لبيب', no:'افتح الفيديو في صفحته الخاصة على اتصال آمن (https) ليتاح تحميله'}
      : {get:'Download', none:'Unavailable', by:'Download this video with Labeeb', no:'Open the video on its own secure (https) page to download it'};
    const entries = new Map(); let scheduled = false; let scanTimer;
    // Sites whose players stream from a script or a signed address: only the page of the
    // video can be downloaded there, never the address the player happens to hold.
    const platforms = /(^|\.)(tiktok\.com|snapchat\.com|instagram\.com|facebook\.com|fb\.watch|x\.com|twitter\.com|threads\.net|threads\.com|reddit\.com|twitch\.tv|vimeo\.com|dailymotion\.com|pinterest\.com|linkedin\.com|bilibili\.com|vk\.com|ok\.ru|rumble\.com|kick\.com|likee\.video|kwai\.com)$/i;
    const videoLinks = 'a[href*="/video/"],a[href*="/reel/"],a[href*="/reels/"],a[href*="/status/"],a[href*="/shorts/"],a[href*="/spotlight/"],a[href*="/watch?"],a[href*="/p/"],a[href*="/clip/"]';
    const ownPage = path => /\/(video|videos|reel|reels|status|shorts|spotlight|p|clip|clips|watch|tv|v)\/[^/]+|\/watch$/i.test(path);
    const secure = value => { try { const u = new URL(value, location.href); return u.protocol === 'https:' && !u.username && !u.password ? u : null; } catch { return null; } };
    // In a feed the page address names no video. The clip's own link is the one shared by
    // the nearest block that holds it and nothing else.
    const nearby = video => {
      let node = video.parentElement;
      for (let depth = 0; node && depth < 10 && node !== document.body; depth++, node = node.parentElement) {
        const wrapper = /^xgwrapper-\d+-(\d{8,})$/.exec(node.id || '');
        if (wrapper && /(^|\.)tiktok\.com$/i.test(location.hostname)) return 'https://www.tiktok.com/@/video/' + wrapper[1];
        const found = [];
        for (const link of node.querySelectorAll(videoLinks)) {
          const u = secure(link.getAttribute('href') || '');
          if (!u) continue;
          const plain = u.origin + u.pathname + (u.pathname === '/watch' ? u.search : '');
          if (!found.includes(plain)) found.push(plain);
          if (found.length > 6) return '';
        }
        if (!found.length) continue;
        found.sort((a, b) => a.length - b.length);
        return found.every(item => item.startsWith(found[0])) ? found[0] : '';
      }
      return '';
    };
    const source = video => {
      const local = new URL(location.href);
      if (['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','www.youtube-nocookie.com'].includes(local.hostname)) {
        const parts = local.pathname.split('/').filter(Boolean);
        const id = local.searchParams.get('v') || (['shorts','embed','live'].includes(parts[0]) ? parts[1] : '');
        if (/^[\w-]{11}$/.test(id || '')) return 'https://www.youtube.com/watch?v=' + id;
      }
      const platform = platforms.test(local.hostname);
      if (!platform) {
        const file = secure(video.currentSrc || video.src || video.querySelector('source')?.src || '');
        if (file && /\.(mp4|webm|ogv|mov|m4v)$/i.test(file.pathname)) return file.href;
      }
      if (!ownPage(local.pathname)) { const link = nearby(video); if (link) return link; }
      const page = secure(location.href);
      if (!page || !page.hostname.includes('.')) return '';
      page.hash = '';
      return page.href;
    };
    const place = () => {
      scheduled = false;
      if (document.hidden) return;
      for (const [video, button] of entries) {
        const r = video.getBoundingClientRect();
        const visible = video.isConnected && r.width >= 160 && r.height >= 90 && r.bottom > 45 && r.top < innerHeight - 30 && r.right > 120 && r.left < innerWidth - 30;
        button.hidden = !visible;
        if (visible) {
          // Kept on the button, inside the closed shadow root, so what a click will offer can be checked.
          const offer = source(video); const available = !!offer;
          button.dataset.offer = offer;
          button.disabled = !available;
          button.lastChild.textContent = available ? words.get : words.none;
          button.title = available ? words.by : words.no;
          const width = button.offsetWidth || 112;
          button.style.top = Math.max(8, r.top + 10) + 'px';
          button.style.left = Math.max(8, Math.min(innerWidth - width - 8, r.right - width - 10)) + 'px';
        }
      }
    };
    const schedule = () => { if (!scheduled && !document.hidden) { scheduled = true; requestAnimationFrame(place); } };
    const resize = new ResizeObserver(schedule);
    const arrow = () => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M12 3v12m-4-4 4 4 4-4M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3');
      svg.append(path); return svg;
    };
    const scan = () => {
      scanTimer = undefined;
      if (document.hidden) return;
      for (const [video, button] of entries) if (!video.isConnected) { resize.unobserve(video); button.remove(); entries.delete(video); }
      for (const video of document.querySelectorAll('video')) {
        if (entries.has(video) || entries.size >= 40) continue;
        const button = document.createElement('button'); button.type = 'button';
        if (arabic) button.dir = 'rtl';
        button.append(arrow(), document.createElement('span'));
        button.addEventListener('click', event => {
          if (!event.isTrusted) return;
          event.preventDefault(); event.stopPropagation();
          const url = source(video);
          if (url) location.href = 'labeeb-video://request?url=' + encodeURIComponent(url);
        });
        shadow.append(button); entries.set(video, button); resize.observe(video);
      }
      schedule();
    };
    new MutationObserver(records => {
      if (document.hidden) return;
      if (records.every(r => r.target === host)) return;
      if (scanTimer === undefined) scanTimer = setTimeout(scan, 180);
    }).observe(document.documentElement, {childList:true, subtree:true});
    document.addEventListener('loadedmetadata', schedule, true);
    document.addEventListener('play', schedule, true);
    document.addEventListener('visibilitychange', () => {
      clearTimeout(scanTimer); scanTimer = undefined;
      if (!document.hidden) scan();
    });
    document.addEventListener('yt-navigate-finish', scan);
    window.addEventListener('popstate', scan);
    window.addEventListener('hashchange', schedule);
    window.addEventListener('scroll', schedule, {capture:true, passive:true});
    window.addEventListener('resize', schedule, {passive:true});
    scan();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true}); else start();
})();
