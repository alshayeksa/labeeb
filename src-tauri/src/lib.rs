pub mod accelerator;
pub mod download_security;
pub mod ai_provider;
pub mod ai_stream;
#[cfg(feature = "desktop")]
pub mod page_reader;
pub mod diagnostics;
#[cfg(feature = "desktop")]
pub mod desktop;
#[cfg(all(feature = "desktop", windows))]
mod snap_layout;
#[cfg(feature = "desktop")]
pub mod site_data;
pub mod policy;
pub mod store;
pub mod browser_import;
pub mod password_vault;
#[cfg(feature = "desktop")]
pub mod password_browser;

#[cfg(feature = "desktop")]
pub mod video;

#[cfg(feature = "desktop")]
pub mod media_library;

#[cfg(feature = "desktop")]
pub mod default_browser;
#[cfg(feature = "desktop")]
pub mod agent_cli;
#[cfg(feature = "desktop")]
pub mod agent;

#[cfg(feature = "desktop")]
pub mod favicon;


