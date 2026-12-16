//! The control channel an AI agent uses to drive the browser's tabs.
//!
//! It is off until the person turns it on in Settings. While on, the browser listens
//! on a local endpoint that only this account can write to: a named pipe on Windows
//! (remote clients refused), a socket file on macOS. The endpoint's name and a token
//! made for this run are written to `agent.json` in the data folder, which the
//! `labeeb-browser agent` command reads. Nothing listens on the network.
//!
//! A request can only reach web pages in tabs. The shell (`main`), the password vault
//! and the settings have no command here.

use crate::agent_cli::CHANNEL_FILE;
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Mutex, time::Duration};
use tauri::{AppHandle, Manager, Webview};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader};

type Result<T> = std::result::Result<T, String>;

#[derive(Default)]
pub struct Channel { task: Mutex<Option<tauri::async_runtime::JoinHandle<()>>> }

fn channel_file(app: &AppHandle) -> Option<PathBuf> { app.path().app_data_dir().ok().map(|dir| dir.join(CHANNEL_FILE)) }

/// Starts listening. Any earlier listener is replaced, with a new token.
pub fn start(app: &AppHandle) {
    if crate::desktop::is_private(app) { return; }
    stop(app);
    let server = app.clone();
    let task = tauri::async_runtime::spawn(async move {
        if let Err(code) = serve(server.clone()).await { crate::desktop::agent_trace(&server, code); }
        if let Some(file) = channel_file(&server) { let _ = std::fs::remove_file(file); }
    });
    if let Ok(mut slot) = app.state::<Channel>().task.lock() { *slot = Some(task); }
}

/// Stops listening and forgets the token. Requests already running finish on their own.
pub fn stop(app: &AppHandle) {
    if crate::desktop::is_private(app) { return; }
    if let Ok(mut slot) = app.state::<Channel>().task.lock() { if let Some(task) = slot.take() { task.abort(); } }
    if let Some(file) = channel_file(app) { let _ = std::fs::remove_file(file); }
    #[cfg(unix)]
    if let Ok(dir) = app.path().app_data_dir() { let _ = std::fs::remove_file(dir.join("agent.sock")); }
}

fn announce(app: &AppHandle, endpoint: &str, token: &str) -> std::result::Result<(), &'static str> {
    let file = channel_file(app).ok_or("agent_no_folder")?;
    let body = json!({"endpoint": endpoint, "token": token}).to_string();
    #[cfg(unix)]
    {
        use std::{io::Write, os::unix::fs::OpenOptionsExt};
        let _ = std::fs::remove_file(&file);
        let mut out = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&file).map_err(|_| "agent_announce_failed")?;
        out.write_all(body.as_bytes()).map_err(|_| "agent_announce_failed")?;
    }
    #[cfg(not(unix))]
    std::fs::write(&file, body).map_err(|_| "agent_announce_failed")?;
    Ok(())
}

fn new_token() -> String { format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple()) }

#[cfg(windows)]
async fn serve(app: AppHandle) -> std::result::Result<(), &'static str> {
    use tokio::net::windows::named_pipe::ServerOptions;
    let token = new_token();
    let name = format!("\\\\.\\pipe\\{}.agent.{}", env!("LABEEB_IDENTIFIER"), uuid::Uuid::new_v4().simple());
    let mut server = ServerOptions::new().first_pipe_instance(true).reject_remote_clients(true).create(&name).map_err(|_| "agent_listen_failed")?;
    announce(&app, &name, &token)?;
    loop {
        server.connect().await.map_err(|_| "agent_listen_failed")?;
        let next = ServerOptions::new().reject_remote_clients(true).create(&name).map_err(|_| "agent_listen_failed")?;
        let pipe = std::mem::replace(&mut server, next);
        tauri::async_runtime::spawn(answer(app.clone(), token.clone(), pipe));
    }
}

#[cfg(unix)]
async fn serve(app: AppHandle) -> std::result::Result<(), &'static str> {
    use std::os::unix::fs::PermissionsExt;
    let token = new_token();
    let path = app.path().app_data_dir().map_err(|_| "agent_no_folder")?.join("agent.sock");
    let _ = std::fs::remove_file(&path);
    let listener = tokio::net::UnixListener::bind(&path).map_err(|_| "agent_listen_failed")?;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600)).map_err(|_| "agent_listen_failed")?;
    announce(&app, &path.to_string_lossy(), &token)?;
    loop {
        let (stream, _) = listener.accept().await.map_err(|_| "agent_listen_failed")?;
        tauri::async_runtime::spawn(answer(app.clone(), token.clone(), stream));
    }
}

#[cfg(not(any(windows, unix)))]
async fn serve(_app: AppHandle) -> std::result::Result<(), &'static str> { Err("agent_unsupported") }

fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |difference, (x, y)| difference | (x ^ y)) == 0
}

/// One connection carries one request line and one answer line.
async fn answer<S: AsyncRead + AsyncWrite + Unpin>(app: AppHandle, token: String, stream: S) {
    let (reader, mut writer) = tokio::io::split(stream);
    let mut line = String::new();
    let read = tokio::time::timeout(Duration::from_secs(5), BufReader::new(reader.take(2 << 20)).read_line(&mut line)).await;
    let reply = match read {
        Ok(Ok(_)) => match serde_json::from_str::<Value>(&line) {
            Ok(request) if request["token"].as_str().is_some_and(|given| same(given, &token)) => {
                let command = request["command"].as_str().unwrap_or_default().to_owned();
                let args: Vec<String> = request["args"].as_array().map(|list| list.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect()).unwrap_or_default();
                match dispatch(&app, &command, &args).await {
                    Ok(result) => json!({"ok": true, "result": result}),
                    Err(error) => json!({"ok": false, "error": error}),
                }
            }
            _ => json!({"ok": false, "error": "Request refused."}),
        },
        _ => json!({"ok": false, "error": "Request refused."}),
    };
    let _ = writer.write_all(format!("{reply}\n").as_bytes()).await;
    let _ = writer.flush().await;
    let _ = writer.shutdown().await;
}

fn arg<'a>(args: &'a [String], index: usize, what: &str) -> Result<&'a str> {
    args.get(index).map(String::as_str).filter(|v| !v.is_empty()).ok_or_else(|| format!("Missing {what}. The skill command prints the guide."))
}

async fn dispatch(app: &AppHandle, command: &str, args: &[String]) -> Result<Value> {
    use crate::desktop as browser;
    if !browser::agent_enabled(app) { return Err("Agent control is off.".into()); }
    if command == "tabs" { return browser::agent_tabs(app); }
    if command == "open" {
        let id = browser::agent_open(app, arg(args, 0, "the address")?).await?;
        return Ok(settled(app, &id).await);
    }
    const COMMANDS: [&str; 16] = ["goto", "back", "forward", "reload", "select", "close", "snapshot", "text", "click", "fill", "choose", "press", "scroll", "wait", "eval", "screenshot"];
    if !COMMANDS.contains(&command) { return Err(format!("Unknown command: {command}. The help command lists the commands.")); }
    let id = browser::agent_tab(app, arg(args, 0, "the tab")?)?;
    let result = match command {
        "goto" => { browser::agent_navigate(app, &id, arg(args, 1, "the address")?).await?; settled(app, &id).await }
        "back" | "forward" | "reload" => { browser::agent_action(app, &id, command).await?; settled(app, &id).await }
        "select" => { browser::agent_select(app, &id).await?; browser::agent_tab_info(app, &id) }
        "close" => { browser::agent_close(app, &id).await?; json!("closed") }
        "snapshot" | "text" => page(app, &id, json!({"action": command})).await?,
        "click" => click(app, &id, arg(args, 1, "the element reference")?).await?,
        "fill" => fill(app, &id, arg(args, 1, "the element reference")?, args.get(2).map(String::as_str).unwrap_or_default()).await?,
        "choose" => page(app, &id, json!({"action": "choose", "ref": arg(args, 1, "the element reference")?, "value": arg(args, 2, "the option")?})).await?,
        "press" => press(app, &id, arg(args, 1, "the key")?, args.get(2).map(String::as_str)).await?,
        "scroll" => page(app, &id, json!({"action": "scroll", "to": args.get(1).map(String::as_str).unwrap_or("down")})).await?,
        "wait" => wait(app, &id, arg(args, 1, "a time in milliseconds or the text to wait for")?).await?,
        "eval" => evaluate(app, &id, arg(args, 1, "the JavaScript expression")?).await?,
        "screenshot" => screenshot(app, &id).await?,
        _ => unreachable!("the command list above names every arm"),
    };
    browser::agent_tab(app, &id).ok();
    Ok(result)
}

/// Waits for a navigation to finish, then describes the tab.
async fn settled(app: &AppHandle, id: &str) -> Value {
    tokio::time::sleep(Duration::from_millis(350)).await;
    for _ in 0..120 {
        if crate::desktop::agent_tab_info(app, id)["loading"].as_bool() != Some(true) { break; }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    crate::desktop::agent_tab_info(app, id)
}

fn view(app: &AppHandle, id: &str) -> Result<Webview> {
    if !id.starts_with("tab-") { return Err("Unknown tab".into()); }
    app.get_webview(id).ok_or_else(|| "This tab has no page loaded yet. Use goto to load one.".into())
}

/// Runs a script that answers with a JSON string, and returns the decoded answer.
async fn run_script(view: &Webview, script: String) -> Result<Value> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let tx = Mutex::new(Some(tx));
    view.eval_with_callback(script, move |result| { if let Ok(mut sender) = tx.lock() { if let Some(sender) = sender.take() { let _ = sender.send(result); } } })
        .map_err(|_| "The page is not available.")?;
    let raw = tokio::time::timeout(Duration::from_secs(10), rx).await.map_err(|_| "The page did not answer in time.")?.map_err(|_| "The page is not available.")?;
    match serde_json::from_str::<Value>(&raw) {
        Ok(Value::String(inner)) => serde_json::from_str(&inner).map_err(|_| "The page gave an unreadable answer.".into()),
        _ => Err("The script did not run. The page may still be loading, or the JavaScript has a syntax error.".into()),
    }
}

async fn page(app: &AppHandle, id: &str, request: Value) -> Result<Value> {
    let script = include_str!("agent-page.js").replace("/*AGENT_REQUEST*/", &request.to_string());
    let answer = run_script(&view(app, id)?, script).await?;
    if let Some(error) = answer["error"].as_str() { return Err(error.to_owned()); }
    Ok(answer.get("text").cloned().unwrap_or(answer))
}

// On Windows the engine is Chromium (WebView2), which takes input through its DevTools
// protocol: the page receives the same trusted pointer and key events as from a person's
// mouse and keyboard. Where that is not possible (macOS, a tab in the background, an
// element under a banner) the page is sent scripted events instead.

/// True when the tab is the one shown; only a shown page takes real input.
fn in_front(app: &AppHandle, id: &str) -> bool {
    cfg!(windows) && crate::desktop::agent_tab_shown(app, id)
}

#[cfg(windows)]
async fn devtools(view: &Webview, method: &'static str, parameters: Value) -> Result<()> {
    use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
    use windows::core::HSTRING;
    let (tx, rx) = tokio::sync::oneshot::channel::<bool>();
    view.with_webview(move |native| unsafe {
        let tx = std::sync::Arc::new(Mutex::new(Some(tx)));
        let done = tx.clone();
        let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |result, _| {
            if let Ok(mut slot) = done.lock() { if let Some(sender) = slot.take() { let _ = sender.send(result.is_ok()); } }
            Ok(())
        }));
        let started = native.controller().CoreWebView2().and_then(|web| web.CallDevToolsProtocolMethod(&HSTRING::from(method), &HSTRING::from(parameters.to_string()), &handler));
        if started.is_err() { if let Ok(mut slot) = tx.lock() { if let Some(sender) = slot.take() { let _ = sender.send(false); } } }
    }).map_err(|_| "The page is not available.")?;
    match tokio::time::timeout(Duration::from_secs(5), rx).await { Ok(Ok(true)) => Ok(()), _ => Err("The engine refused the input.".into()) }
}
#[cfg(not(windows))]
async fn devtools(_view: &Webview, _method: &'static str, _parameters: Value) -> Result<()> { Err("Not available on this system.".into()) }

async fn click(app: &AppHandle, id: &str, reference: &str) -> Result<Value> {
    if in_front(app, id) {
        let place = page(app, id, json!({"action": "locate", "ref": reference})).await?;
        if place["clear"].as_bool() == Some(true) {
            let view = view(app, id)?;
            let at = |kind: &str, buttons: u8| json!({"type": kind, "x": place["x"], "y": place["y"], "button": if kind == "mouseMoved" { "none" } else { "left" }, "buttons": buttons, "clickCount": if kind == "mouseMoved" { 0 } else { 1 }, "pointerType": "mouse"});
            let sent = async {
                devtools(&view, "Input.dispatchMouseEvent", at("mouseMoved", 0)).await?;
                devtools(&view, "Input.dispatchMouseEvent", at("mousePressed", 1)).await?;
                devtools(&view, "Input.dispatchMouseEvent", at("mouseReleased", 0)).await
            }.await;
            // A page that has already moved on cannot answer, which is itself a click that worked.
            // Only a pointer that verifiably landed elsewhere falls back to the scripted click.
            let missed = sent.is_err() || matches!(page(app, id, json!({"action": "landed"})).await, Ok(report) if report["moved"].as_bool() != Some(true) && report["landed"].as_bool() != Some(true));
            if !missed { return Ok(json!(format!("clicked {}", place["label"].as_str().unwrap_or(reference)))); }
        }
    }
    page(app, id, json!({"action": "click", "ref": reference})).await
}

async fn fill(app: &AppHandle, id: &str, reference: &str, value: &str) -> Result<Value> {
    // An empty value only clears the field, which typing cannot do.
    if in_front(app, id) && !value.is_empty() {
        let ready = page(app, id, json!({"action": "focus", "ref": reference, "select": true})).await?;
        if ready["typed"].as_bool() == Some(true) && devtools(&view(app, id)?, "Input.insertText", json!({"text": value})).await.is_ok() {
            return Ok(json!(format!("filled {reference}")));
        }
    }
    page(app, id, json!({"action": "fill", "ref": reference, "value": value})).await
}

/// A key as the engine names it: key, code, Windows virtual key, and the text it types.
fn key_event(key: &str) -> Option<(String, String, u32, Option<String>)> {
    let named = |code: &str, vk: u32, text: Option<&str>| Some((key.to_owned(), code.to_owned(), vk, text.map(str::to_owned)));
    match key {
        "Enter" => named("Enter", 13, Some("\r")),
        "Tab" => named("Tab", 9, None),
        "Escape" => named("Escape", 27, None),
        "Backspace" => named("Backspace", 8, None),
        "Delete" => named("Delete", 46, None),
        "ArrowLeft" => named("ArrowLeft", 37, None),
        "ArrowUp" => named("ArrowUp", 38, None),
        "ArrowRight" => named("ArrowRight", 39, None),
        "ArrowDown" => named("ArrowDown", 40, None),
        "Home" => named("Home", 36, None),
        "End" => named("End", 35, None),
        "PageUp" => named("PageUp", 33, None),
        "PageDown" => named("PageDown", 34, None),
        " " | "Space" => Some((" ".into(), "Space".into(), 32, Some(" ".into()))),
        _ => {
            let mut letters = key.chars();
            let (first, rest) = (letters.next()?, letters.next());
            if rest.is_some() { return None; }
            let upper = first.to_ascii_uppercase();
            let (code, vk) = if upper.is_ascii_alphabetic() { (format!("Key{upper}"), upper as u32) } else if upper.is_ascii_digit() { (format!("Digit{upper}"), upper as u32) } else { (String::new(), 0) };
            Some((key.to_owned(), code, vk, Some(key.to_owned())))
        }
    }
}

async fn press(app: &AppHandle, id: &str, key: &str, reference: Option<&str>) -> Result<Value> {
    if in_front(app, id) {
        if let Some((name, code, vk, text)) = key_event(key) {
            let focused = match reference {
                Some(reference) => page(app, id, json!({"action": "focus", "ref": reference})).await?["typed"].as_bool() == Some(true),
                None => true,
            };
            if focused {
                let view = view(app, id)?;
                let mut down = json!({"type": if text.is_some() { "keyDown" } else { "rawKeyDown" }, "key": name, "code": code, "windowsVirtualKeyCode": vk, "nativeVirtualKeyCode": vk});
                if let Some(text) = &text { down["text"] = json!(text); down["unmodifiedText"] = json!(text); }
                let up = json!({"type": "keyUp", "key": name, "code": code, "windowsVirtualKeyCode": vk, "nativeVirtualKeyCode": vk});
                let sent = async { devtools(&view, "Input.dispatchKeyEvent", down).await?; devtools(&view, "Input.dispatchKeyEvent", up).await }.await;
                if sent.is_ok() { return Ok(json!(format!("pressed {key}"))); }
            }
        }
    }
    page(app, id, json!({"action": "press", "key": key, "ref": reference})).await
}

async fn wait(app: &AppHandle, id: &str, what: &str) -> Result<Value> {
    if let Ok(milliseconds) = what.trim().parse::<u64>() {
        tokio::time::sleep(Duration::from_millis(milliseconds.min(30_000))).await;
        return Ok(json!("waited"));
    }
    for _ in 0..80 {
        // A page that is between two documents cannot answer; keep waiting for the next one.
        if let Ok(found) = page(app, id, json!({"action": "has-text", "value": what})).await {
            if found["found"].as_bool() == Some(true) { return Ok(json!("found")); }
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    Err(format!("The text did not appear within 20 seconds: {what}"))
}

async fn evaluate(app: &AppHandle, id: &str, code: &str) -> Result<Value> {
    let view = view(app, id)?;
    let job = uuid::Uuid::new_v4().simple().to_string();
    // The expression is placed in the script itself: pages that forbid eval() still run it.
    let script = format!(r#"(() => {{
  const jobs = window.__labeebAgentJobs || (window.__labeebAgentJobs = {{}});
  const encode = value => {{ try {{ const text = JSON.stringify(value === undefined ? null : value); return text === undefined ? JSON.stringify(String(value)) : text; }} catch (error) {{ return JSON.stringify(String(value)); }} }};
  try {{
    const value = (
{code}
);
    if (value && typeof value.then === "function") {{
      jobs["{job}"] = {{ done: false }};
      value.then(result => {{ jobs["{job}"] = {{ done: true, value: encode(result) }}; }}, error => {{ jobs["{job}"] = {{ done: true, error: String(error && error.message ? error.message : error) }}; }});
      return JSON.stringify({{ pending: true }});
    }}
    return JSON.stringify({{ value: encode(value) }});
  }} catch (error) {{ return JSON.stringify({{ error: String(error && error.message ? error.message : error) }}); }}
}})()"#);
    let mut answer = run_script(&view, script).await?;
    if answer["pending"].as_bool() == Some(true) {
        let poll = format!(r#"(() => {{ const jobs = window.__labeebAgentJobs || {{}}; const job = jobs["{job}"]; if (!job) return JSON.stringify({{ error: "The page changed before the promise settled." }}); if (!job.done) return JSON.stringify({{ pending: true }}); delete jobs["{job}"]; return JSON.stringify(job); }})()"#);
        for _ in 0..120 {
            tokio::time::sleep(Duration::from_millis(250)).await;
            answer = run_script(&view, poll.clone()).await?;
            if answer["pending"].as_bool() != Some(true) { break; }
        }
        if answer["pending"].as_bool() == Some(true) { return Err("The promise did not settle within 30 seconds.".into()); }
    }
    if let Some(error) = answer["error"].as_str() { return Err(format!("JavaScript error: {error}")); }
    let text = answer["value"].as_str().unwrap_or("null");
    if text.len() > 400_000 { return Err("The value is too large. Return a smaller part of it.".into()); }
    Ok(serde_json::from_str(text).unwrap_or(Value::Null))
}

#[cfg(windows)]
async fn screenshot(app: &AppHandle, id: &str) -> Result<Value> {
    use webview2_com::{CapturePreviewCompletedHandler, Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG};
    use windows::{core::HSTRING, Win32::UI::Shell::SHCreateStreamOnFileEx};
    let view = view(app, id)?;
    let folder = std::env::temp_dir().join("labeeb-agent");
    std::fs::create_dir_all(&folder).map_err(|_| "Could not create the folder for screenshots.")?;
    let path = folder.join(format!("page-{}.png", uuid::Uuid::new_v4().simple()));
    let target = path.clone();
    let (tx, rx) = tokio::sync::oneshot::channel::<Result<()>>();
    view.with_webview(move |native| unsafe {
        const STGM_WRITE_CREATE: u32 = 0x0000_0001 | 0x0000_1000 | 0x0000_0020; // write, create, others may read
        let tx = std::sync::Arc::new(Mutex::new(Some(tx)));
        let send = |tx: &std::sync::Arc<Mutex<Option<tokio::sync::oneshot::Sender<Result<()>>>>>, result: Result<()>| {
            if let Ok(mut slot) = tx.lock() { if let Some(sender) = slot.take() { let _ = sender.send(result); } }
        };
        let stream = match SHCreateStreamOnFileEx(&HSTRING::from(target.as_os_str()), STGM_WRITE_CREATE, 0x80, true, None) {
            Ok(stream) => stream,
            Err(_) => return send(&tx, Err("Could not create the screenshot file.".into())),
        };
        let done = tx.clone();
        let keep = stream.clone();
        let handler = CapturePreviewCompletedHandler::create(Box::new(move |result| {
            // The file is complete once the stream is released.
            drop(keep);
            send(&done, result.map_err(|_| "The page could not be captured. Bring the tab to the front with select, then try again.".to_owned()));
            Ok(())
        }));
        let started = native.controller().CoreWebView2().and_then(|web| web.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &stream, &handler));
        if started.is_err() { send(&tx, Err("The page could not be captured.".into())); }
    }).map_err(|_| "The page is not available.")?;
    let outcome = tokio::time::timeout(Duration::from_secs(15), rx).await.map_err(|_| "The screenshot timed out.")?.map_err(|_| "The page is not available.")?;
    if outcome.is_err() || std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0) == 0 {
        let _ = std::fs::remove_file(&path);
        return Err(outcome.err().unwrap_or_else(|| "The page could not be captured. Bring the tab to the front with select, then try again.".into()));
    }
    Ok(json!(path.to_string_lossy().replace('\\', "/")))
}

#[cfg(not(windows))]
async fn screenshot(_app: &AppHandle, _id: &str) -> Result<Value> {
    Err("Screenshots are available on Windows only. Use snapshot or text to read the page.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_are_long_unique_and_compared_whole() {
        let (a, b) = (new_token(), new_token());
        assert_eq!(a.len(), 64);
        assert_ne!(a, b);
        assert!(same(&a, &a.clone()));
        assert!(!same(&a, &b));
        assert!(!same(&a, &a[..63]));
        assert!(!same("", &a));
    }

    #[test]
    fn keys_are_named_as_the_engine_expects() {
        assert_eq!(key_event("Enter").unwrap(), ("Enter".into(), "Enter".into(), 13, Some("\r".into())));
        assert_eq!(key_event("ArrowDown").unwrap(), ("ArrowDown".into(), "ArrowDown".into(), 40, None));
        assert_eq!(key_event("a").unwrap(), ("a".into(), "KeyA".into(), 65, Some("a".into())));
        assert_eq!(key_event("7").unwrap(), ("7".into(), "Digit7".into(), 55, Some("7".into())));
        assert_eq!(key_event("ض").unwrap().3.as_deref(), Some("ض"));
        assert!(key_event("NoSuchKey").is_none() && key_event("").is_none());
    }

    #[test]
    fn the_page_script_takes_one_request() {
        assert_eq!(include_str!("agent-page.js").matches("/*AGENT_REQUEST*/").count(), 1);
    }
}
