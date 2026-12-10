// Runs inside a tab when an AI agent drives it through the control channel.
// Takes one request, answers with one JSON string. It keeps the elements of the last
// snapshot so that a later request can name one by its reference.
(() => {
  const request = /*AGENT_REQUEST*/;
  const state = window.__labeebAgent || (window.__labeebAgent = { refs: [] });
  const answer = value => JSON.stringify(value);
  const fail = message => answer({ error: message });
  const clean = (value, limit) => String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, limit);

  const visible = element => {
    if (!element.isConnected || !element.getClientRects().length) return false;
    const style = getComputedStyle(element);
    return style.visibility !== "hidden" && style.display !== "none";
  };

  const roleOf = element => {
    const given = element.getAttribute("role");
    if (given) return given;
    const tag = element.tagName.toLowerCase();
    if (tag === "a") return "link";
    if (tag === "button" || tag === "summary") return "button";
    if (tag === "select") return "select";
    if (tag === "textarea") return "textbox";
    if (tag === "input") {
      const type = (element.getAttribute("type") || "text").toLowerCase();
      if (["button", "submit", "reset", "image"].includes(type)) return "button";
      if (["checkbox", "radio", "range", "file", "color", "date", "time"].includes(type)) return type;
      return "textbox";
    }
    if (element.isContentEditable) return "textbox";
    return "clickable";
  };

  const nameOf = element => {
    const labelled = element.getAttribute("aria-labelledby");
    if (labelled) {
      const text = labelled.split(/\s+/).map(id => document.getElementById(id)).filter(Boolean).map(node => node.textContent).join(" ");
      if (clean(text, 1)) return clean(text, 100);
    }
    const label = element.labels && element.labels[0] ? element.labels[0].textContent : "";
    const image = element.querySelector ? element.querySelector("img[alt]") : null;
    const tag = element.tagName.toLowerCase();
    const own = tag === "select" || tag === "textarea" || tag === "input" ? "" : element.innerText || element.textContent;
    for (const candidate of [element.getAttribute("aria-label"), label, own, element.getAttribute("placeholder"), element.getAttribute("alt"),
      image && image.getAttribute("alt"), element.getAttribute("title"), tag === "input" ? element.value && ["button", "submit", "reset"].includes(element.type) ? element.value : "" : "", element.getAttribute("name")]) {
      if (clean(candidate, 1)) return clean(candidate, 100);
    }
    return "";
  };

  const interactive = "a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=checkbox],[role=radio],[role=switch],[role=option],[role=combobox],[role=textbox],[role=searchbox],[contenteditable=''],[contenteditable=true],[onclick],[tabindex]:not([tabindex='-1'])";
  const headings = "h1,h2,h3,h4,h5,h6";

  const collect = (root, found) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.matches(interactive) || node.matches(headings)) found.push(node);
      if (node.shadowRoot) collect(node.shadowRoot, found);
    }
    return found;
  };

  const snapshot = () => {
    state.refs = [];
    const lines = [];
    let skipped = 0;
    for (const element of collect(document, [])) {
      if (!visible(element)) continue;
      if (element.matches(headings)) {
        const text = clean(element.innerText, 120);
        if (text) lines.push(`${"#".repeat(Number(element.tagName[1]))} ${text}`);
        continue;
      }
      if (element.disabled || element.getAttribute("aria-disabled") === "true") continue;
      if (state.refs.length >= 400) { skipped += 1; continue; }
      const role = roleOf(element);
      state.refs.push(element);
      let line = `e${state.refs.length} ${role} ${JSON.stringify(nameOf(element))}`;
      if (role === "link") {
        let target = element.getAttribute("href") || "";
        // Readable addresses: Arabic and other scripts are shown as written, not percent-encoded.
        try { target = decodeURI(target); } catch (error) { /* keep the address as it is */ }
        if (target && !target.startsWith("javascript:")) line += ` -> ${target.slice(0, 160)}`;
      } else if (role === "textbox" && !element.isContentEditable) {
        const type = (element.getAttribute("type") || "").toLowerCase();
        if (type === "password") line += element.value ? " value=(hidden)" : "";
        else if (element.value) line += ` value=${JSON.stringify(clean(element.value, 80))}`;
        if (type && type !== "text") line += ` type=${type}`;
      } else if (role === "select" && element.options) {
        const chosen = element.selectedOptions && element.selectedOptions[0];
        line += ` value=${JSON.stringify(clean(chosen ? chosen.textContent : "", 60))} options=${JSON.stringify(Array.from(element.options).slice(0, 30).map(option => clean(option.textContent, 40)))}`;
      } else if (role === "checkbox" || role === "radio" || role === "switch") {
        const on = "checked" in element ? element.checked : element.getAttribute("aria-checked") === "true";
        line += on ? " checked" : " unchecked";
      }
      if (element.getAttribute("aria-expanded")) line += ` expanded=${element.getAttribute("aria-expanded")}`;
      lines.push(line);
    }
    if (skipped) lines.push(`(${skipped} more elements not listed; scroll or use text to read the rest)`);
    const scroll = document.scrollingElement || document.documentElement;
    return answer({ text: [`page: ${clean(document.title, 200)}`, `url: ${location.href}`,
      `scroll: ${Math.round(scroll.scrollTop)} of ${Math.max(0, Math.round(scroll.scrollHeight - innerHeight))}`, "", ...lines].join("\n") });
  };

  const element = () => {
    const match = /^e(\d+)$/.exec(String(request.ref || ""));
    const found = match && state.refs[Number(match[1]) - 1];
    if (!found) throw new Error("Unknown element reference. Take a snapshot first and use a reference from it, such as e3.");
    if (!found.isConnected) throw new Error("That element is no longer on the page. Take a new snapshot.");
    return found;
  };

  const setValue = (field, value) => {
    const owner = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(owner, "value");
    if (setter && setter.set) setter.set.call(field, value); else field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const keyCodes = { Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36, End: 35, PageUp: 33, PageDown: 34, " ": 32 };

  try {
    switch (request.action) {
      case "snapshot": return snapshot();
      case "text": {
        const text = (document.body ? document.body.innerText : "").replace(/\n{3,}/g, "\n\n").trim();
        const limit = 60000;
        return answer({ text: `page: ${clean(document.title, 200)}\nurl: ${location.href}\n\n${text.slice(0, limit)}${text.length > limit ? `\n\n(${text.length - limit} more characters not shown)` : ""}` });
      }
      // Where a real pointer would have to land to click the element, and whether the
      // element is what lies there (a banner or dialog may cover it).
      case "locate": {
        const target = element();
        target.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
        const box = target.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        const hit = document.elementFromPoint(x, y);
        const clear = Boolean(hit) && (hit === target || target.contains(hit) || hit.contains(target)) && x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight;
        // Note where the next press of the pointer lands, to confirm it reached this element.
        state.landed = null;
        document.addEventListener("mousedown", event => {
          const path = event.composedPath();
          state.landed = path.includes(target) || target.contains(event.target);
        }, { capture: true, once: true });
        return answer({ x, y, clear, label: `${request.ref} ${roleOf(target)} ${JSON.stringify(nameOf(target))}` });
      }
      // A new document has no record of the click that brought it: the page moved on.
      case "landed": return answer("landed" in state ? { landed: state.landed === true } : { moved: true });
      // Puts the caret in a field with its content selected, ready for typed text to replace it.
      case "focus": {
        const target = element();
        if (target instanceof HTMLSelectElement) throw new Error("This is a list of options. Use choose instead of fill.");
        target.scrollIntoView({ block: "center", behavior: "instant" });
        target.focus({ preventScroll: true });
        if (request.select) {
          if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) { try { target.select(); } catch (error) { return answer({ typed: false }); } }
          else if (target.isContentEditable) getSelection().selectAllChildren(target);
          else throw new Error("That element does not take text.");
        }
        const active = document.activeElement;
        return answer({ typed: active === target || target.contains(active) });
      }
      case "click": {
        const target = element();
        target.scrollIntoView({ block: "center", inline: "center" });
        const box = target.getBoundingClientRect();
        const point = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
        for (const [type, Kind] of [["pointerdown", PointerEvent], ["mousedown", MouseEvent], ["pointerup", PointerEvent], ["mouseup", MouseEvent]]) {
          target.dispatchEvent(new Kind(type, { ...point, buttons: type.endsWith("down") ? 1 : 0, pointerType: "mouse", isPrimary: true }));
        }
        if (typeof target.focus === "function") target.focus({ preventScroll: true });
        target.click();
        return answer({ text: `clicked ${request.ref} ${roleOf(target)} ${JSON.stringify(nameOf(target))}` });
      }
      case "fill": {
        const target = element();
        const value = String(request.value == null ? "" : request.value);
        target.scrollIntoView({ block: "center" });
        target.focus({ preventScroll: true });
        if (target instanceof HTMLSelectElement) throw new Error("This is a list of options. Use choose instead of fill.");
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) setValue(target, value);
        else if (target.isContentEditable) {
          const selection = getSelection();
          selection.selectAllChildren(target);
          if (!document.execCommand("insertText", false, value)) target.textContent = value;
          target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
        } else throw new Error("That element does not take text.");
        return answer({ text: `filled ${request.ref}` });
      }
      case "choose": {
        const target = element();
        if (!(target instanceof HTMLSelectElement)) throw new Error("That element is not a list of options. Click it instead, take a snapshot, then click the option.");
        const wanted = clean(request.value, 200).toLowerCase();
        const options = Array.from(target.options);
        const option = options.find(o => o.value === request.value) || options.find(o => clean(o.textContent, 200).toLowerCase() === wanted) || options.find(o => clean(o.textContent, 200).toLowerCase().includes(wanted));
        if (!option) throw new Error(`No such option. Options: ${options.slice(0, 30).map(o => clean(o.textContent, 40)).join(" | ")}`);
        setValue(target, option.value);
        return answer({ text: `chose ${JSON.stringify(clean(option.textContent, 80))}` });
      }
      case "press": {
        const target = request.ref ? element() : document.activeElement || document.body;
        if (request.ref && typeof target.focus === "function") target.focus({ preventScroll: true });
        const key = String(request.key || "");
        if (!key) throw new Error("Name a key, such as Enter, Tab, Escape or ArrowDown.");
        const code = keyCodes[key] || (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
        const detail = { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, keyCode: code, which: code, bubbles: true, cancelable: true, composed: true, view: window };
        const proceeded = target.dispatchEvent(new KeyboardEvent("keydown", detail));
        if (proceeded) target.dispatchEvent(new KeyboardEvent("keypress", detail));
        target.dispatchEvent(new KeyboardEvent("keyup", detail));
        // A page receives the key but a scripted key does not trigger the browser's own
        // action, so the two that matter most are carried out here.
        if (proceeded && key === "Enter" && target instanceof HTMLInputElement && target.form) {
          if (typeof target.form.requestSubmit === "function") target.form.requestSubmit(); else target.form.submit();
        } else if (proceeded && key === "Enter" && (target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement)) target.click();
        return answer({ text: `pressed ${key}` });
      }
      case "scroll": {
        const scroll = document.scrollingElement || document.documentElement;
        const to = String(request.to || "down");
        if (/^e\d+$/.test(to)) { request.ref = to; element().scrollIntoView({ block: "center" }); }
        else if (to === "top") scroll.scrollTop = 0;
        else if (to === "bottom") scroll.scrollTop = scroll.scrollHeight;
        else if (to === "up") scroll.scrollTop -= innerHeight * 0.85;
        else if (to === "down") scroll.scrollTop += innerHeight * 0.85;
        else throw new Error("Scroll takes down, up, top, bottom or an element reference.");
        return answer({ text: `scroll: ${Math.round(scroll.scrollTop)} of ${Math.max(0, Math.round(scroll.scrollHeight - innerHeight))}` });
      }
      case "has-text":
        return answer({ found: Boolean(document.body) && document.body.innerText.toLowerCase().includes(String(request.value || "").toLowerCase()) });
      default: return fail("Unknown action");
    }
  } catch (error) {
    return fail(String(error && error.message ? error.message : error));
  }
})()
