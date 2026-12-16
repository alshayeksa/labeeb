fn main() {
    // The command-line side of the agent channel finds the running browser through its
    // data folder, which is named after the application identifier.
    let config: serde_json::Value = serde_json::from_str(&std::fs::read_to_string("tauri.conf.json").expect("tauri.conf.json"))
        .expect("Invalid tauri.conf.json");
    let mut identifier = config["identifier"].as_str().expect("identifier").to_owned();
    if let Ok(merged) = std::env::var("TAURI_CONFIG") {
        if let Some(other) = serde_json::from_str::<serde_json::Value>(&merged).ok().and_then(|v| v["identifier"].as_str().map(str::to_owned)) { identifier = other; }
    }
    println!("cargo:rustc-env=LABEEB_IDENTIFIER={identifier}");
    println!("cargo:rerun-if-env-changed=TAURI_CONFIG");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    #[cfg(feature = "desktop")]
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "app_snapshot",
            "vault_unlock", "vault_status", "vault_list", "vault_add", "vault_reveal", "vault_delete",
            "password_offer_dismiss", "password_offer_save", "password_fill_choices", "password_fill",
            "tab_find",
            "download_retry",
            "download_reveal",
            "download_dismiss",
            "downloads_clear",
            "download_open",
            "download_delete",
            "media_delete",
            "site_data_clear",
            "video_start",
            "video_direct",
            "media_list",
            "media_thumbnail",
            "media_open",
            "video_cancel",
            "video_choose_folder",
            "diagnostics_snapshot",
            "tab_create",
            "private_window_open",
            "tab_select",
            "tab_close",
            "tab_navigate",
            "tab_action",
            "tab_zoom",
            "tab_reopen",
            "browser_bounds",
            "bookmark_add",
            "bookmark_remove",
            "bookmark_unstar",
            "history_clear",
            "download_cancel",
            "settings_update",
            "window_fullscreen_toggle",
            "window_drag",
            "window_close", "window_minimize", "window_controls_place",
            "favicon",
            "tab_move",
            "ai_key_save",
            "ai_key_delete",
            "ai_ask", "ai_cancel",
            "page_context", "reader_export",
            "default_browser_set", "agent_set_enabled", "agent_skill_install",
            "browser_import_sources", "browser_import_run",
        ]),
    ))
    .expect("Invalid Tauri configuration");
}
