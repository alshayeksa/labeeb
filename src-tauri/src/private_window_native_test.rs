//! Opt-in test against the installed WebView2 runtime. Uses only hidden, owned
//! windows and synthetic cookies; does not visit the network or a user profile.
use std::{path::Path, sync::mpsc, time::{Duration, Instant}};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, CreateCoreWebView2EnvironmentCompletedHandler,
    CreateCoreWebView2ControllerCompletedHandler, GetCookiesCompletedHandler, NavigationCompletedEventHandler,
    ExecuteScriptCompletedHandler};
use windows::{core::{w, HSTRING, Interface, PCWSTR, PWSTR}, Win32::{Foundation::HWND,
    System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
    UI::WindowsAndMessaging::*}};

fn wait<T>(rx: mpsc::Receiver<windows::core::Result<T>>) -> T {
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        if let Ok(result) = rx.try_recv() { return result.expect("WebView2 operation failed"); }
        assert!(Instant::now() < deadline, "WebView2 operation timed out");
        unsafe {
            let mut message = MSG::default();
            while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                let _ = TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}
struct Engine {
    controller: ICoreWebView2Controller,
    web: ICoreWebView2,
    _environment: ICoreWebView2Environment,
    window: HWND,
}
impl Engine {
    unsafe fn new(folder: &Path, private: bool) -> Self {
        let window = CreateWindowExW(WINDOW_EX_STYLE::default(), w!("STATIC"), w!("Labeeb private mode test"),
            WS_OVERLAPPED, 0, 0, 10, 10, None, None, None, None).unwrap();
        let (tx, rx) = mpsc::channel();
        CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &HSTRING::from(folder.as_os_str()), None,
            &CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |status, environment| {
                let _ = tx.send(status.map(|_| environment.unwrap())); Ok(())
            }))).unwrap();
        let environment = wait(rx);
        let modern = environment.cast::<ICoreWebView2Environment10>().unwrap();
        let options = modern.CreateCoreWebView2ControllerOptions().unwrap();
        options.SetIsInPrivateModeEnabled(private).unwrap();
        let (tx, rx) = mpsc::channel();
        modern.CreateCoreWebView2ControllerWithOptions(window, &options,
            &CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |status, controller| {
                let _ = tx.send(status.map(|_| controller.unwrap())); Ok(())
            }))).unwrap();
        let controller = wait(rx);
        controller.SetIsVisible(false).unwrap();
        let web = controller.CoreWebView2().unwrap();
        Self { controller, web, _environment: environment, window }
    }
    unsafe fn put_cookie(&self, value: &str) {
        let manager = self.web.cast::<ICoreWebView2_2>().unwrap().CookieManager().unwrap();
        let cookie = manager.CreateCookie(w!("labeeb_qa"), &HSTRING::from(value), w!("private-qa.example"), w!("/")).unwrap();
        cookie.SetExpires(4_000_000_000.0).unwrap(); // Persistent in regular mode.
        manager.AddOrUpdateCookie(&cookie).unwrap();
    }
    unsafe fn open_fixture(&self, folder: &Path) {
        self.web.cast::<ICoreWebView2_3>().unwrap().SetVirtualHostNameToFolderMapping(
            w!("private-qa.example"), &HSTRING::from(folder.as_os_str()), COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY_CORS).unwrap();
        let (tx, rx) = mpsc::channel();
        let mut token = 0;
        self.web.add_NavigationCompleted(&NavigationCompletedEventHandler::create(Box::new(move |sender, args| {
            let mut source = PWSTR::null();
            sender.unwrap().Source(&mut source)?;
            if webview2_com::take_pwstr(source) == "https://private-qa.example/index.html" {
                let mut success = Default::default(); args.unwrap().IsSuccess(&mut success)?;
                let _ = tx.send(Ok(success.as_bool()));
            }
            Ok(())
        })), &mut token).unwrap();
        self.web.Navigate(w!("https://private-qa.example/index.html")).unwrap();
        assert!(wait(rx));
        self.web.remove_NavigationCompleted(token).unwrap();
    }
    unsafe fn script(&self, source: &str) -> serde_json::Value {
        let (tx, rx) = mpsc::channel();
        self.web.ExecuteScript(&HSTRING::from(source), &ExecuteScriptCompletedHandler::create(Box::new(move |status, value| {
            let _ = tx.send(status.map(|_| value)); Ok(())
        }))).unwrap();
        serde_json::from_str(&wait(rx)).unwrap()
    }
    unsafe fn cookies(&self) -> Vec<String> {
        let manager = self.web.cast::<ICoreWebView2_2>().unwrap().CookieManager().unwrap();
        let (tx, rx) = mpsc::channel();
        manager.GetCookies(w!("https://private-qa.example/"), &GetCookiesCompletedHandler::create(Box::new(move |status, list| {
            let result = (|| -> windows::core::Result<Vec<String>> {
                status?;
                let list = list.unwrap(); let mut count = 0; list.Count(&mut count)?;
                let mut values = Vec::new();
                for index in 0..count {
                    let cookie = list.GetValueAtIndex(index)?; let mut value = PWSTR::null();
                    cookie.Value(&mut value)?; values.push(webview2_com::take_pwstr(value));
                }
                Ok(values)
            })();
            let _ = tx.send(result); Ok(())
        }))).unwrap();
        wait(rx)
    }
}
impl Drop for Engine {
    fn drop(&mut self) { unsafe { let _ = self.controller.Close(); let _ = DestroyWindow(self.window); } }
}

#[test]
#[ignore = "Requires installed WebView2; creates hidden windows with disposable test profiles"]
fn webview2_private_cookies_are_isolated_and_not_restored() {
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok().unwrap();
        let root = tempfile::tempdir().unwrap();
        let profile = root.path().join("profile");
        let content = root.path().join("content");
        std::fs::create_dir(&content).unwrap();
        std::fs::write(content.join("index.html"), "<!doctype html><title>Private QA</title><link rel='icon' href='data:,'>Offline storage test").unwrap();
        let normal = Engine::new(&profile, false);
        assert!(crate::private_window::verify(&normal.web).is_err());
        normal.put_cookie("normal-session");
        normal.open_fixture(&content);
        normal.script("localStorage.setItem('labeeb_qa', 'normal-storage')");
        {
            // Even in the same user-data directory the native InPrivate profile
            // must not read or overwrite the regular profile's cookies.
            let private = Engine::new(&profile, true);
            crate::private_window::verify(&private.web).unwrap();
            assert!(private.cookies().is_empty());
            private.put_cookie("private-session");
            private.open_fixture(&content);
            assert!(private.script("localStorage.getItem('labeeb_qa')").is_null());
            private.script("localStorage.setItem('labeeb_qa', 'private-storage')");
            assert_eq!(private.script("localStorage.getItem('labeeb_qa')"), "private-storage");
            assert_eq!(normal.script("localStorage.getItem('labeeb_qa')"), "normal-storage");
            assert_eq!(private.cookies(), vec!["private-session"]);
            assert_eq!(normal.cookies(), vec!["normal-session"]);
        }
        {
            let reopened = Engine::new(&profile, true);
            crate::private_window::verify(&reopened.web).unwrap();
            reopened.open_fixture(&content);
            assert!(reopened.script("localStorage.getItem('labeeb_qa')").is_null());
            assert!(reopened.cookies().is_empty(), "private cookies survived the last private view closing");
            assert_eq!(normal.cookies(), vec!["normal-session"]);
            assert_eq!(normal.script("localStorage.getItem('labeeb_qa')"), "normal-storage");
        }
        drop(normal);
        CoUninitialize();
    }
}
