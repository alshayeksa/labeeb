# Windows 0.1.57 — 2026-12-16

Source commit: `55da462` on `release/desktop-0.1.57`.

This release includes private windows (Ctrl+Shift+N), address selection on first
focus, hard reload, navigation/loading-state corrections, bounded background
work and the lightweight Windows advertising-host filter. The earlier Apple
login investigation does not establish a permanent fix for intermittent network
or CDN failures; see `apple-loading-2026-12-16.md`.

## Build and verification

- Windows x64 MSVC release build and NSIS packaging: passed.
- Executable FileVersion and ProductVersion: **0.1.57**.
- `npm.cmd run check`: **194 passed, 1 skipped**.
- `cargo test --manifest-path src-tauri/Cargo.toml --locked`:
  **76 passed, 7 ignored**. Ignored tests require special fixtures or intentionally
  interact with OS settings; they are not counted as passing.
- Core-only library test (`--no-default-features --lib`): **46 passed, 1 ignored**.
  The broader `--no-default-features` command fails to compile the pre-existing
  `ai_connection_probe`, `reader_probe`, and `site_data_probe` examples because
  those examples require the disabled desktop dependencies. This does not affect
  the desktop release configuration; the failure is not counted as a passing
  check or hidden by the narrower library result.
- Opt-in native WebView2 private-session integration test: **1 passed** on this
  release build's source. Synthetic cookies and localStorage were isolated from
  the regular profile and absent after closing/reopening InPrivate; regular data
  remained intact. The test uses hidden owned windows and a local offline fixture.
- Portable archive integrity and executable-byte comparison: passed.
- MSIX MakeAppx schema validation, archive integrity, application identity,
  version **0.1.57.0** and executable hash comparison: passed.
- Toolchain: Node **22.23.2**, Rust **1.100.0**, Cargo **1.100.0**;
  Windows SDK MakeAppx **10.0.26100.0**.

SHA-256 of the local build lockfiles (Windows working-tree line endings):

- `package-lock.json`: `9605DEB81A7618765CF92DEA5ED08230507311899F031EBB06BD4331DA02276A`
- `src-tauri/Cargo.lock`: `CB632DF12EB119C4536680F2F5D8013AECDCD7A940514A5BC8F6CDD1905D92E2`

## Artifacts

| File | SHA-256 |
| --- | --- |
| `artifacts/Labeeb-0.1.57-Windows-x64-setup.exe` | `ab70deae570b9e0f85517c1a5a05743b056dd14b4343b87ee27519490d3cd657` |
| `artifacts/Labeeb-0.1.57-Windows-x64-portable.zip` | `128b3f7329910c3553d6ba3444201437526f1a5236e2ad6977d79cbf5bf4adf2` |
| `artifacts/Labeeb-0.1.57-Windows-x64-store.msix` | `523ade3ce8d97ddcf629f72450f51268c08b87f759dcf04825ac27b2267596c9` |

The installer is **5,377,540 bytes**, and the MSIX is **8,506,961 bytes**.
Machine-readable evidence is in `windows-0.1.57-artifacts.json` and
`windows-0.1.57-msix.json`; the MakeAppx transcript is in
`windows-0.1.57-msix.log`.

## Limits

Windows packages are unsigned. The direct installer is labeled accordingly on
the website. The MSIX is for Partner Center submission and has not been submitted
or certified. The Microsoft Store product URL is unchanged; the website does not
claim that the Store is already distributing 0.1.57.

No installation, upgrade, uninstall, Windows App Certification Kit run or complete
interactive native application test was performed for this release. The user's
installed browser was not replaced or terminated. The isolated native WebView2
privacy test's implementation and scope are recorded in
`private-window-2026-12-16.md`; it was also run successfully for this release.
