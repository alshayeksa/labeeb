//! Each private window owns a separate process, an ephemeral engine profile and
//! an in-memory application store. No normal profile path is passed to its views.
use std::path::Path;

pub fn requested(args: &[String]) -> bool { args.iter().any(|arg| arg == "--private-window") }
pub fn locale(args: &[String]) -> &'static str {
    if args.iter().any(|arg| arg == "--private-locale=en") { "en" } else { "ar" }
}
pub fn launch(executable: &Path, locale: &str) -> std::io::Result<()> {
    let mut command = std::process::Command::new(executable);
    command.arg("--private-window").arg(if locale == "en" { "--private-locale=en" } else { "--private-locale=ar" });
    #[cfg(windows)] {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000); // No console window for the child.
    }
    command.spawn().map(|_| ())
}

/// Wry silently ignores incognito on old runtimes. Refuse to navigate in that case.
#[cfg(windows)]
pub unsafe fn verify(web: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2) -> windows::core::Result<()> {
    use windows::core::Interface;
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_13;
    let mut enabled = Default::default();
    web.cast::<ICoreWebView2_13>()?.Profile()?.IsInPrivateModeEnabled(&mut enabled)?;
    if enabled.as_bool() { Ok(()) } else { Err(windows::core::Error::from_hresult(windows::core::HRESULT(0x80004005u32 as i32))) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn private_mode_requires_the_exact_flag() {
        assert!(requested(&["--private-window".into()]));
        assert!(!requested(&["https://example.org/--private-window".into()]));
        assert!(!requested(&["--private-window=false".into()]));
        assert_eq!(locale(&["--private-locale=en".into()]), "en");
        assert_eq!(locale(&["--private-locale=unknown".into()]), "ar");
    }
}
