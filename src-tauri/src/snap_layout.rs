//! Windows 11 Snap Layouts for the shell's own maximize button.
//!
//! Without the system frame, Windows shows the snap flyout only over a window that
//! answers hit tests with `HTMAXBUTTON`. The shell's buttons are drawn in a WebView,
//! so a transparent native child window is laid over the maximize button: it answers
//! `HTMAXBUTTON`, reports hover to the shell and toggles maximize on click.
//!
//! Adapted from tauri-plugin-frame (MIT, © 2024 Siddharth, © 2024 clarifei).
//! The shell supplies the button's rectangle, so the button can sit on either side
//! of the window (left in Arabic, right in English).

use std::sync::Mutex;
use windows::core::w;
use windows::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    Graphics::Gdi::{GetStockObject, HBRUSH, NULL_BRUSH},
    System::LibraryLoader::GetModuleHandleW,
    UI::{
        Input::KeyboardAndMouse::{ReleaseCapture, SetCapture, TrackMouseEvent, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT},
        WindowsAndMessaging::*,
    },
};

/// The overlay and the callback that reports hover to the shell.
struct Overlay {
    window: isize,
    parent: isize,
    hovering: bool,
    pressing: bool,
    hover: Box<dyn Fn(bool) + Send>,
}

static OVERLAY: Mutex<Option<Overlay>> = Mutex::new(None);

/// Creates the overlay as a child of `parent`. Call on the UI thread, once.
pub unsafe fn install(parent: isize, hover: Box<dyn Fn(bool) + Send>) {
    let Ok(module) = GetModuleHandleW(None) else { return };
    let class = WNDCLASSEXW {
        cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
        lpfnWndProc: Some(overlay_proc),
        hInstance: module.into(),
        hbrBackground: HBRUSH(GetStockObject(NULL_BRUSH).0),
        lpszClassName: w!("LabeebSnapOverlay"),
        ..Default::default()
    };
    RegisterClassExW(&class);
    let Ok(window) = CreateWindowExW(
        WINDOW_EX_STYLE::default(),
        w!("LabeebSnapOverlay"),
        w!(""),
        WS_CHILD | WS_CLIPSIBLINGS,
        0, 0, 0, 0,
        Some(HWND(parent as _)),
        None,
        Some(module.into()),
        None,
    ) else { return };
    *OVERLAY.lock().unwrap_or_else(|e| e.into_inner()) =
        Some(Overlay { window: window.0 as isize, parent, hovering: false, pressing: false, hover });
}

/// Moves the overlay over the maximize button, in physical pixels of the window's
/// client area. An empty rectangle hides it (full screen, or no buttons shown).
pub unsafe fn place(x: i32, y: i32, width: i32, height: i32) {
    let Some(window) = OVERLAY.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|o| o.window) else { return };
    let window = HWND(window as _);
    if width <= 0 || height <= 0 {
        let _ = ShowWindow(window, SW_HIDE);
        return;
    }
    // Above the shell's WebView, which fills the client area under it.
    let _ = SetWindowPos(window, Some(HWND_TOP), x, y, width, height, SWP_NOACTIVATE | SWP_SHOWWINDOW);
}

fn report(hovering: bool) {
    let mut guard = OVERLAY.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(overlay) = guard.as_mut() {
        if overlay.hovering != hovering {
            overlay.hovering = hovering;
            if !hovering { overlay.pressing = false; }
            (overlay.hover)(hovering);
        }
    }
}

unsafe extern "system" fn overlay_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        WM_NCHITTEST => return LRESULT(HTMAXBUTTON as isize),
        WM_NCMOUSEMOVE => {
            let first = OVERLAY.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|o| !o.hovering);
            if first {
                report(true);
                let mut track = TRACKMOUSEEVENT {
                    cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                    dwFlags: TME_LEAVE | TME_NONCLIENT,
                    hwndTrack: hwnd,
                    dwHoverTime: 0,
                };
                let _ = TrackMouseEvent(&mut track);
            }
            return LRESULT(0);
        }
        WM_NCMOUSELEAVE => { report(false); return LRESULT(0); }
        // Windows does not reliably send WM_NCLBUTTONUP after a press on a non-client
        // area, so the press captures the mouse and the release arrives as WM_LBUTTONUP.
        WM_NCLBUTTONDOWN | WM_NCLBUTTONDBLCLK => {
            if let Some(o) = OVERLAY.lock().unwrap_or_else(|e| e.into_inner()).as_mut() { o.pressing = true; }
            SetCapture(hwnd);
            return LRESULT(0);
        }
        WM_LBUTTONUP | WM_NCLBUTTONUP => {
            // Released over the button, as with a real one; dragging off it cancels.
            let mut client = windows::Win32::Foundation::RECT::default();
            let mut cursor = windows::Win32::Foundation::POINT::default();
            let inside = GetClientRect(hwnd, &mut client).is_ok() && GetCursorPos(&mut cursor).is_ok()
                && windows::Win32::Graphics::Gdi::ScreenToClient(hwnd, &mut cursor).as_bool()
                && cursor.x >= client.left && cursor.x < client.right && cursor.y >= client.top && cursor.y < client.bottom;
            let parent = {
                let mut guard = OVERLAY.lock().unwrap_or_else(|e| e.into_inner());
                guard.as_mut().and_then(|o| (std::mem::take(&mut o.pressing) && inside).then_some(o.parent))
            };
            // After reading the press: releasing sends WM_CAPTURECHANGED, which clears it.
            let _ = ReleaseCapture();
            if let Some(parent) = parent {
                let parent = HWND(parent as _);
                let _ = ShowWindow(parent, if IsZoomed(parent).as_bool() { SW_RESTORE } else { SW_MAXIMIZE });
            }
            return LRESULT(0);
        }
        WM_CAPTURECHANGED => {
            if let Some(o) = OVERLAY.lock().unwrap_or_else(|e| e.into_inner()).as_mut() { o.pressing = false; }
        }
        _ => {}
    }
    DefWindowProcW(hwnd, msg, wparam, lparam)
}
