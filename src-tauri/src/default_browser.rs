//! Being the browser that opens links.
//!
//! Windows lets no program make itself the default: Labeeb registers itself for the
//! current user as a browser that can handle http and https, then opens the system's
//! default apps page where the person chooses it. macOS learns the same from the
//! bundle's Info.plist, and the choice is made in System Settings.
//!
//! Only web links are claimed. Labeeb refuses `file:` addresses, so it does not
//! register for .html files.

use serde_json::{json, Value};

/// The first web address among the launch arguments, as the system passes it when a
/// link is opened with Labeeb.
pub fn launch_url(args: &[String]) -> Option<String> {
    args.iter().find(|a| is_web_link(a)).cloned()
}

fn is_web_link(value: &str) -> bool {
    let lower = value.get(..8).unwrap_or(value).to_ascii_lowercase();
    (lower.starts_with("http://") || lower.starts_with("https://"))
        && crate::policy::navigation_url(value).is_ok()
}

/// The shell asks often; the system is asked at most once every few seconds.
static STATUS: std::sync::Mutex<Option<(std::time::Instant, Value)>> = std::sync::Mutex::new(None);

pub fn status() -> Value {
    let mut cached = STATUS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some((at, value)) = cached.as_ref() { if at.elapsed() < std::time::Duration::from_secs(5) { return value.clone(); } }
    let value = json!({"supported": cfg!(any(windows, target_os = "macos")), "registered": platform::registered(), "isDefault": platform::is_default()});
    *cached = Some((std::time::Instant::now(), value.clone()));
    value
}

/// Forgets the remembered answer: the person may just have changed the system's choice.
pub fn refresh() { *STATUS.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = None; }

/// Registers Labeeb as a browser where the system needs it, then opens the page where
/// the person picks the default browser.
pub fn choose() -> Result<(), String> { let result = platform::choose(); refresh(); result }

/// Removes what `choose` wrote. The Windows uninstaller calls it through
/// `labeeb-browser --unregister-browser`.
pub fn unregister() { platform::unregister(); refresh(); }

#[cfg(windows)]
pub use platform::{forward, listen};

#[cfg(windows)]
mod platform {
    use std::path::Path;
    use windows::{core::{w, HSTRING, PCWSTR}, Win32::{Foundation::ERROR_SUCCESS, System::Registry::*, UI::{Shell::{SHChangeNotify, ShellExecuteW, SHCNE_ASSOCCHANGED, SHCNF_IDLIST}, WindowsAndMessaging::SW_SHOWNORMAL}}};

    const PROG_ID: &str = "LabeebHTML";
    const CLIENT: &str = "Software\\Clients\\StartMenuInternet\\Labeeb";
    const CLASS: &str = "Software\\Classes\\LabeebHTML";
    const REGISTERED: &str = "Software\\RegisteredApplications";

    /// A Store package declares its protocols in its manifest; registry writes from
    /// inside the package are private to it and would register nothing.
    fn packaged(exe: &Path) -> bool { exe.components().any(|c| c.as_os_str().eq_ignore_ascii_case("WindowsApps")) }

    fn set(key: &str, name: &str, value: &str) -> Result<(), String> {
        let data: Vec<u16> = value.encode_utf16().chain(std::iter::once(0)).collect();
        let name = HSTRING::from(name);
        let result = unsafe {
            RegSetKeyValueW(HKEY_CURRENT_USER, &HSTRING::from(key), if name.is_empty() { PCWSTR::null() } else { PCWSTR(name.as_ptr()) },
                REG_SZ.0, Some(data.as_ptr().cast()), (data.len() * 2) as u32)
        };
        if result == ERROR_SUCCESS { Ok(()) } else { Err("Labeeb could not register itself with Windows".into()) }
    }

    fn get(key: &str, name: &str) -> Option<String> {
        let mut buffer = [0u16; 1024];
        let mut size = (buffer.len() * 2) as u32;
        let name = HSTRING::from(name);
        let result = unsafe {
            RegGetValueW(HKEY_CURRENT_USER, &HSTRING::from(key), if name.is_empty() { PCWSTR::null() } else { PCWSTR(name.as_ptr()) },
                RRF_RT_REG_SZ, None, Some(buffer.as_mut_ptr().cast()), Some(&mut size))
        };
        if result != ERROR_SUCCESS { return None; }
        let length = ((size as usize) / 2).min(buffer.len());
        Some(String::from_utf16_lossy(&buffer[..length]).trim_end_matches('\0').to_owned())
    }

    fn open_command(exe: &Path) -> String { format!("\"{}\" \"%1\"", exe.display()) }

    pub fn registered() -> bool {
        let Ok(exe) = std::env::current_exe() else { return false };
        packaged(&exe) || get(&format!("{CLASS}\\shell\\open\\command"), "").is_some_and(|c| c.eq_ignore_ascii_case(&open_command(&exe)))
    }

    pub fn is_default() -> bool {
        let chosen = |scheme: &str| get(&format!("Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\{scheme}\\UserChoice"), "ProgId");
        let ours = |id: Option<String>| id.is_some_and(|id| id == PROG_ID || (id.starts_with("AppX") && package_claims(&id)));
        ours(chosen("https")) && ours(chosen("http"))
    }

    /// A Store package's protocol handler has a generated name; it is ours when its
    /// open command names this package.
    fn package_claims(prog_id: &str) -> bool {
        let Ok(exe) = std::env::current_exe() else { return false };
        if !packaged(&exe) { return false; }
        let Some(package) = exe.components().skip_while(|c| !c.as_os_str().eq_ignore_ascii_case("WindowsApps")).nth(1) else { return false };
        let family = package.as_os_str().to_string_lossy().split('_').next().unwrap_or_default().to_ascii_lowercase();
        !family.is_empty() && get(&format!("Software\\Classes\\{prog_id}\\Application"), "AppUserModelID").is_some_and(|id| id.to_ascii_lowercase().starts_with(&family))
    }

    /// Writes the current user's registration. Returns the settings page to open.
    pub(super) fn register() -> Result<String, String> {
        let exe = std::env::current_exe().map_err(|_| "Labeeb could not find its own program file")?;
        Ok(if packaged(&exe) { "ms-settings:defaultapps".to_owned() } else {
            let icon = format!("{},0", exe.display());
            let capabilities = format!("{CLIENT}\\Capabilities");
            set(CLASS, "", "Labeeb HTML Document")?;
            set(CLASS, "URL Protocol", "")?;
            set(&format!("{CLASS}\\DefaultIcon"), "", &icon)?;
            set(&format!("{CLASS}\\shell\\open\\command"), "", &open_command(&exe))?;
            set(&format!("{CLASS}\\Application"), "ApplicationName", "Labeeb")?;
            set(&format!("{CLASS}\\Application"), "ApplicationIcon", &icon)?;
            set(&format!("{CLASS}\\Application"), "ApplicationDescription", "Labeeb is an Arabic-first web browser with an AI assistant.")?;
            set(CLIENT, "", "Labeeb")?;
            set(&format!("{CLIENT}\\DefaultIcon"), "", &icon)?;
            set(&format!("{CLIENT}\\shell\\open\\command"), "", &format!("\"{}\"", exe.display()))?;
            set(&capabilities, "ApplicationName", "Labeeb")?;
            set(&capabilities, "ApplicationIcon", &icon)?;
            set(&capabilities, "ApplicationDescription", "Labeeb is an Arabic-first web browser with an AI assistant.")?;
            set(&format!("{capabilities}\\StartMenu"), "StartMenuInternet", "Labeeb")?;
            set(&format!("{capabilities}\\URLAssociations"), "http", PROG_ID)?;
            set(&format!("{capabilities}\\URLAssociations"), "https", PROG_ID)?;
            set(REGISTERED, "Labeeb", &capabilities)?;
            unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) };
            "ms-settings:defaultapps?registeredAppUser=Labeeb".to_owned()
        })
    }

    pub fn choose() -> Result<(), String> {
        let page = register()?;
        let opened = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(page), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
        if opened.0 as isize > 32 { Ok(()) } else { Err("Labeeb is registered, but Windows Settings did not open. Open Settings, then Apps, then Default apps, and choose Labeeb.".into()) }
    }

    pub fn unregister() {
        unsafe {
            let _ = RegDeleteTreeW(HKEY_CURRENT_USER, &HSTRING::from(CLIENT));
            let _ = RegDeleteTreeW(HKEY_CURRENT_USER, &HSTRING::from(CLASS));
            let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, &HSTRING::from(REGISTERED), w!("Labeeb"));
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
        }
    }

    /// The pipe a second launch uses to hand its link to the copy that is already
    /// running. Other accounts on the device can only read from it, never write.
    fn pipe_name() -> String {
        let user: String = std::env::var("USERNAME").unwrap_or_default().chars().filter(|c| c.is_alphanumeric()).take(40).collect();
        format!("\\\\.\\pipe\\{}.open.{user}", env!("LABEEB_IDENTIFIER"))
    }

    /// Hands a link to the running copy. False when no copy is listening.
    pub fn forward(url: &str) -> bool {
        use std::io::Write;
        for _ in 0..20 {
            if let Ok(mut pipe) = std::fs::OpenOptions::new().write(true).open(pipe_name()) {
                return pipe.write_all(format!("{url}\n").as_bytes()).is_ok();
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        false
    }

    /// Receives links from later launches for as long as the browser runs.
    pub fn listen(open: impl Fn(String) + Send + Sync + 'static) {
        tauri::async_runtime::spawn(async move {
            use tokio::{io::{AsyncBufReadExt, AsyncReadExt, BufReader}, net::windows::named_pipe::ServerOptions};
            let name = pipe_name();
            let Ok(mut server) = ServerOptions::new().first_pipe_instance(true).reject_remote_clients(true).access_outbound(false).create(&name) else { return };
            loop {
                if server.connect().await.is_err() { tokio::time::sleep(std::time::Duration::from_millis(200)).await; }
                let Ok(next) = ServerOptions::new().reject_remote_clients(true).access_outbound(false).create(&name) else { return };
                let pipe = std::mem::replace(&mut server, next);
                let mut line = String::new();
                let read = tokio::time::timeout(std::time::Duration::from_secs(3), BufReader::new(pipe.take(9000)).read_line(&mut line)).await;
                if matches!(read, Ok(Ok(_))) && super::is_web_link(line.trim()) { open(line.trim().to_owned()); }
            }
        });
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::process::Command;

    /// The bundle's Info.plist declares the http and https schemes; an installed copy
    /// is known to the system without anything written at run time.
    pub fn registered() -> bool { true }

    pub fn is_default() -> bool {
        let Ok(output) = Command::new("/usr/bin/defaults").args(["read", "com.apple.LaunchServices/com.apple.launchservices.secure", "LSHandlers"]).output() else { return false };
        handles_https(&String::from_utf8_lossy(&output.stdout), env!("LABEEB_IDENTIFIER"))
    }

    /// Reads the system's list of chosen handlers, printed as a list of `{ key = value; }` groups.
    pub(super) fn handles_https(list: &str, identifier: &str) -> bool {
        let identifier = identifier.to_ascii_lowercase();
        list.split('}').any(|group| {
            let group = group.to_ascii_lowercase();
            let scheme = group.lines().any(|l| l.contains("lshandlerurlscheme") && l.split('=').nth(1).is_some_and(|v| v.trim().trim_end_matches(';').trim_matches('"') == "https"));
            scheme && group.lines().any(|l| l.contains("lshandlerroleall") && l.contains(&identifier))
        })
    }

    pub fn choose() -> Result<(), String> {
        // The default browser is chosen under Desktop & Dock from macOS 13, and under General before it.
        let opened = ["x-apple.systempreferences:com.apple.Desktop-Settings.extension", "x-apple.systempreferences:com.apple.preference.general"]
            .iter().any(|page| Command::new("/usr/bin/open").arg(page).status().is_ok_and(|s| s.success()));
        if opened { Ok(()) } else { Err("System Settings did not open. Open System Settings, then Desktop & Dock, and choose Labeeb as the default web browser.".into()) }
    }

    pub fn unregister() {}
}

#[cfg(not(any(windows, target_os = "macos")))]
mod platform {
    pub fn registered() -> bool { false }
    pub fn is_default() -> bool { false }
    pub fn choose() -> Result<(), String> { Err("Not supported on this system".into()) }
    pub fn unregister() {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_links_are_taken_from_the_launch_arguments() {
        let args = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(launch_url(&args(&["--flag", "https://example.com/a?b=1"])).as_deref(), Some("https://example.com/a?b=1"));
        assert_eq!(launch_url(&args(&["HTTP://Example.com"])).as_deref(), Some("HTTP://Example.com"));
        for refused in ["file:///C:/secret.html", "C:\\page.html", "javascript:alert(1)", "labeeb-video://request?url=x", "https://user:pass@example.com/", "example.com", "agent"] {
            assert_eq!(launch_url(&args(&[refused])), None, "{refused}");
        }
    }

    /// Writes to and cleans the current user's registry, so it runs only when asked for:
    /// `cargo test -- --ignored registers`.
    #[cfg(windows)]
    #[test]
    #[ignore = "Writes Labeeb's browser registration to the current user's registry, then removes it"]
    fn registers_and_unregisters_for_the_current_user() {
        assert!(!platform::registered(), "a real registration is present; not touching it");
        assert_eq!(platform::register().unwrap(), "ms-settings:defaultapps?registeredAppUser=Labeeb");
        assert!(platform::registered());
        refresh();
        assert_eq!(status()["registered"], true);
        unregister();
        assert!(!platform::registered());
    }

    /// Registers, opens the system's default apps page at Labeeb and waits, so that a
    /// person (or a screen capture) can confirm Windows lists it; then removes the registration.
    #[cfg(windows)]
    #[test]
    #[ignore = "Opens Windows Settings and writes to the current user's registry"]
    fn windows_settings_lists_labeeb() {
        assert!(!platform::registered(), "a real registration is present; not touching it");
        choose().unwrap();
        std::thread::sleep(std::time::Duration::from_secs(12));
        unregister();
        assert!(!platform::registered());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn reads_the_chosen_https_handler() {
        let list = "(\n {\n LSHandlerPreferredVersions = { LSHandlerRoleAll = \"-\"; };\n LSHandlerRoleAll = \"app.labeeb.browser\";\n LSHandlerURLScheme = https;\n },\n {\n LSHandlerRoleAll = \"com.apple.safari\";\n LSHandlerURLScheme = http;\n }\n)";
        assert!(platform::handles_https(list, "app.labeeb.browser"));
        assert!(!platform::handles_https(list, "com.apple.Safari"));
        assert!(!platform::handles_https("(\n)", "app.labeeb.browser"));
    }
}
