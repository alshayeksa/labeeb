# macOS 0.1.57 — 2026-12-16

Both native macOS jobs completed successfully in [Signed macOS release
49716421427](https://github.com/alshayeksa/labeeb/actions/runs/49716421427).
They checked out source commit `55da4620f7821a1bfe0f874b82a4fa5bb572e610`
from `release/desktop-0.1.57`.

| Target | Runner | Final DMG | Bytes | SHA-256 |
| --- | --- | --- | --- | --- |
| Apple Silicon | macos-15 | `Labeeb_0.1.57_aarch64.dmg` | 7,599,717 | `6ee15b24c23d842ca8c7917bc045b7ef39a489ec4cb7e30e1acdeb99c45c0928` |
| Intel | macos-15-intel | `Labeeb_0.1.57_x64.dmg` | 7,988,460 | `becb73a3fbd97335a410a68e371d16f6e0731ed077bdf4e3b4d0ebabe90d123d` |

For **each architecture**:

- TypeScript/frontend tests: **194 passed, 1 skipped**.
- Rust clippy completed successfully; Rust tests: **74 passed, 4 ignored**.
- Native optimized application and DMG build: passed.
- Developer ID signing: passed.
- Apple notarization: **Accepted**.
- Ticket stapling and `xcrun stapler validate`: passed.
- `codesign --verify` and Gatekeeper `spctl --assess` for both the application and
  DMG: passed, with **Notarized Developer ID** reported.
- The final `signed-notarized` artifacts were downloaded, and the DMG hashes
  matched the workflow's `.sha256` files before copying into website downloads.
  The intermediate `pending-notarization` artifacts were not published.

The existing minimum macOS version remains **12.0**. This is the configured
deployment target, not evidence of a macOS 12 device test. Interactive application
testing, private-window lifecycle tests under WKWebView, and install/upgrade tests
were not performed on physical Macs in this task. Signing and notarization are
not substitutes for those functional tests.

Local copies and Apple submission receipts are under
`artifacts/macos-0.1.57/arm/` and `artifacts/macos-0.1.57/intel/`.
