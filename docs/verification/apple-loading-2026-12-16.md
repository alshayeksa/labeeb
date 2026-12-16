# Apple loading investigation and address selection — 2026-12-16

The reported URL was inspected in the installed Labeeb browser using its agent
interface. The initial failure was inside the web application, not a stuck native
loading flag: the main document had completed successfully (HTTP 200, about 1.2 s),
but the page still displayed Apple's spinner and had no sign-in iframe.

The page's resource timing ended at the public login asset manifest on
`unpkg.apple.com`. A separate fetch of that manifest in the page failed with
`TypeError: Failed to fetch`. A subsequent command-line HTTPS request also failed
with a connection reset. Later page fetches succeeded with all three cache modes
(`default`, `reload`, `no-store`). After an ordinary native reload, the sign-in
iframe appeared and a screenshot confirmed Apple's sign-in form was visible.
No credentials were entered or submitted. Screenshots containing account details
were not copied into this repository.

These observations establish an intermittent resource-load failure and recovery;
they do **not** establish whether the cause was a network device, CDN, local cache,
or other transient condition. The successful form load happened in the already
installed version, before installing the changes below. It must not be attributed
to the new build or described as a permanent fix.

## Changes

- The first primary click in the address field selects its entire value. A later
  click permits caret placement. Keyboard focus also selects the address.
- Losing focus to a native page view re-arms selection, even if the shell's
  `document.activeElement` still points at the address input.
- Added **Hard reload / تحديث كامل** in More tools. Ctrl+Shift+R, Ctrl+F5 and
  Shift+F5 invoke it; F5 and Ctrl+R retain ordinary reload behavior.
- On Windows, hard reload stops pending work and calls `Page.reload` with
  `ignoreCache: true`. The command waits for the engine acknowledgement with a
  five-second bound and propagates failure. This affects the requested reload;
  it does not clear profile cookies, local storage or browsing history.
- The macOS branch uses `stopLoading` and `reloadFromOrigin`; it has not been
  compiled or tested on macOS in this session.
- The local navigation fixture now includes a cached JSON application response
  and synthetic session markers for manually verifying cache recovery.

References: Microsoft's [WebView2 API](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2)
and Chromium's [Page.reload protocol](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-reload).

## Verification and limits

- `npm.cmd run check`: **191 passed, 1 skipped**, including address selection,
  repeated editing, native-window focus loss, shortcut routing and hard reload
  availability while a page is loading.
- `cargo test --manifest-path src-tauri/Cargo.toml --locked --lib`:
  **73 passed, 6 ignored**.
- Windows debug application compiled successfully.
- `python -m py_compile scripts/navigation-fixture.py`: passed.
- `git diff --check`: passed.
- Automatic approval review rejected launching the rebuilt debug application:
  **blocked by policy**, with no more specific reason. Therefore the new native
  hard reload and selection behavior were not visually tested. The cache fixture
  was prepared but its native recovery scenario was not executed.
- No automatic page retries, cache-wide clearing, security-policy exceptions,
  ad-blocker changes or Apple-specific script injection were introduced in this
  follow-up. A hard reload cannot guarantee recovery from an ongoing network or
  server outage.

The running installed browser was not replaced or terminated.

## Windows preview artifact

- Release NSIS build succeeded with `npm.cmd run tauri -- build --target
  x86_64-pc-windows-msvc --config src-tauri/tauri.bundle.conf.json --bundles nsis`.
- Installer: `artifacts/Labeeb-reload-address-preview-2026-12-16-setup.exe`
- Size: 5,353,580 bytes.
- SHA-256: `F55818647BFD357BF0D82C474904AC58ED29F40F4A78D9C7BC65753822870C51`
- Authenticode: NotSigned. This is a local preview, still carrying version 0.1.56.
- The earlier `Labeeb-navigation-preview-2026-12-16-setup.exe` was preserved.
