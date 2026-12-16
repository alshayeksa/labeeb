//! Small, local network blocklist. No remote lookup on the request path.
pub const DOMAINS: &[&str] = &[
    "doubleclick.net", "googlesyndication.com", "googleadservices.com",
    "adnxs.com", "adsrvr.org", "criteo.com", "criteo.net", "taboola.com",
    "outbrain.com", "pubmatic.com", "rubiconproject.com", "openx.net",
    "casalemedia.com", "advertising.com", "amazon-adsystem.com",
];

pub fn blocks(raw: &str) -> bool {
    let Ok(url) = url::Url::parse(raw) else { return false; };
    if !matches!(url.scheme(), "http" | "https") { return false; }
    let Some(host) = url.host_str() else { return false; };
    let host = host.trim_end_matches('.');
    DOMAINS.iter().any(|domain| host == *domain || host.strip_suffix(domain).is_some_and(|prefix| prefix.ends_with('.')))
}

#[cfg(all(feature = "desktop", windows))]
pub fn install(
    web: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2,
    environment: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Environment,
    enabled: std::sync::Arc<std::sync::atomic::AtomicBool>,
) -> windows::core::Result<()> {
    use webview2_com::{WebResourceRequestedEventHandler, Microsoft::Web::WebView2::Win32::*};
    use windows::core::{HSTRING, PWSTR};
    unsafe {
        // Native URL filters keep ordinary requests off the application's UI thread.
        // The final host check below excludes lookalikes, credentials and query strings.
        for domain in DOMAINS {
            web.AddWebResourceRequestedFilter(&HSTRING::from(format!("*://*{domain}*/*")), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
        }
        let mut token = 0;
        web.add_WebResourceRequested(&WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
            if !enabled.load(std::sync::atomic::Ordering::Relaxed) { return Ok(()); }
            let Some(args) = args else { return Ok(()); };
            let mut context = COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL;
            args.ResourceContext(&mut context)?;
            // Leave top-level documents and embedded sign-in documents navigable.
            if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT { return Ok(()); }
            let mut uri = PWSTR::null();
            args.Request()?.Uri(&mut uri)?;
            if blocks(&webview2_com::take_pwstr(uri)) {
                let response = environment.CreateWebResourceResponse(None, 204, &HSTRING::from("No Content"), &HSTRING::from("Cache-Control: no-store\r\n"))?;
                args.SetResponse(&response)?;
            }
            Ok(())
        })), &mut token)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matches_hosts_without_blocking_lookalikes_or_url_parameters() {
        assert!(blocks("https://ad.doubleclick.net/a"));
        assert!(blocks("https://DOUBLECLICK.NET./a"));
        assert!(!blocks("https://notdoubleclick.net/a"));
        assert!(!blocks("https://doubleclick.net.example.org/a"));
        assert!(!blocks("https://example.org/?url=https://doubleclick.net/a"));
        assert!(!blocks("data:text/plain,doubleclick.net"));
    }
}
