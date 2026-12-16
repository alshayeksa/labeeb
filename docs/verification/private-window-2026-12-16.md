# Private windows — 2026-12-16

Added a desktop private window, opened from More tools or Ctrl+Shift+N. Each
window starts a separate application process with a fresh temporary profile,
native incognito webviews and an in-memory application database. Tabs within a
private window belong to its private session; separate private windows have
separate profiles. Closing the last tab closes that private window.

## Privacy boundaries

- Visits and tab sessions are not persisted or restored. Private settings live
  only in memory. The regular profile is not opened by the private process.
- Password saving, autofill, vault access, bookmark writes, AI credentials and
  requests, media-library writes, browser import, and agent control are disabled
  in private mode. Backend guards enforce the restrictions as well as the UI.
- Diagnostics do not collect private navigation events. The private process
  does not start or stop the normal browser's agent endpoint.
- On Windows, navigation is held until WebView2 reports that InPrivate mode is
  enabled. Unsupported runtimes fail closed and show an error.
- Normal file downloads remain available. Downloaded files remain on disk; the
  private download list exists only for that session.
- The purple badge and private start page explain that this mode does not hide
  activity from websites, an employer, or an internet provider.
- Shutdown uses Tauri's returning event loop so the generated temporary profile
  can be removed after native teardown. Cleanup retries for up to two seconds;
  abrupt termination or files still held by Windows can leave temporary engine
  infrastructure. This feature does not promise secure erasure or zero OS traces.

## Verification

- `npm.cmd run check`: **194 passed, 1 skipped**, including private UI, command
  routing, shortcuts, and hiding persistent features.
- Rust library suite after the application changes: **76 passed, 6 ignored**.
- `cargo check --manifest-path src-tauri/Cargo.toml --locked`: passed after the
  shutdown lifecycle change.
- An additional opt-in native WebView2 integration test passed against the
  installed runtime (**1 passed**). It uses disposable profiles, hidden owned
  windows and a local virtual-host fixture, with no external requests or user
  credentials. It verifies both cookies and localStorage:
  - Private views cannot read or overwrite regular data, even when the test
    deliberately uses the same user-data directory for both modes.
  - After the last private view closes, reopening InPrivate restores neither
    private cookies nor private localStorage.
  - Regular cookies and localStorage remain unchanged throughout.
  - The runtime verification helper rejects a regular view and accepts a
    private view.
- Native test command:
  `cargo test --manifest-path src-tauri/Cargo.toml --locked --lib private_window_native_test -- --ignored --nocapture`.
- Ego browser DOM/accessibility inspection confirmed the Arabic private start
  page, purple badge and menu command using a mocked Tauri bridge. The command
  was recorded once. This verifies the frontend, not native process launching.
- Screenshot capture timed out twice; no visual screenshot verification is
  claimed. The new complete application and installer were not launched or
  installed during this task. The earlier automatic review block on launching
  a debug application was not retried; the isolated engine test above supplied
  bounded native privacy validation instead.
- Windows release build and NSIS packaging succeeded. macOS was not built or
  tested. Existing installed browser windows were not terminated or replaced.
- `git diff --check`: passed.

## Windows preview artifact

- Installer: `artifacts/Labeeb-private-preview-2026-12-16-setup.exe`
- Size: **5,380,307 bytes**.
- SHA-256: `A1B0623A656ACEB342436F7DBDDCECBE33BAEC2497F36DA52A21A9E25F025F06`
- Authenticode: **NotSigned**. Local preview, version **0.1.56**.
- Earlier navigation and reload/address preview installers were preserved.
- Build command:
  `npm.cmd run tauri -- build --target x86_64-pc-windows-msvc --config src-tauri/tauri.bundle.conf.json --bundles nsis`.
