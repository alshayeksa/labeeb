# Website 0.1.57 deployment — 2026-12-16

- Production: https://labeeb.alshaye.ai/
- English: https://labeeb.alshaye.ai/en/
- Deployment: https://d6348cef.labeeb-4ry.pages.dev
- Website source commit: `02c2dd737bf596bc4421d4c1ebd8ebdb305b1a43`.
- Application source commit: `55da4620f7821a1bfe0f874b82a4fa5bb572e610`.
- Previous production deployment: `6f2ee24c-7c40-40ec-875a-cdd1e5dd9f82`.

## Published changes

The Arabic and English pages now link to the Windows x64 installer and both
signed/notarized macOS 0.1.57 DMGs. Each download appears in the hero and final
download section. The direct Windows installer is explicitly labeled unsigned;
Microsoft Store updates are identified as separate. The Microsoft Store product
URL and the language-specific iPhone App Store URLs remain unchanged. No Store
submission was made in this task.

The existing 0.1.54 and 0.1.56 DMG files remain in the deployment so earlier direct
links continue to resolve. The complete website upload ZIP was regenerated and
passed archive integrity validation. Every deployed file is below 25 MiB.

## Verification

- Local production build: passed. Six direct download links per language resolve
  to the three intended versioned filenames. Store IDs and language parameters
  match the existing links.
- All three packaged website download files match the original release hashes.
- Browser DOM/layout checks: Arabic and English at **1440 px and 390 px**. Correct
  document language/direction, all download links present, no horizontal overflow
  and no clipped download buttons.
- Those layout checks used a layout-only preview while Intel was building. The
  final production HTML, CSS and JavaScript were byte-for-byte identical to the
  checked preview before deployment. The preview contained no installer files
  and was not deployed.
- Cloudflare Pages production deployment completed successfully: **5 files
  uploaded, 28 already uploaded**.
- The live Arabic page displayed 0.1.57 links. The actual language control opened
  the English page, which also displayed all six correct download links and
  preserved the Store links.
- The three live download buttons were clicked in a real browser. Each complete
  download was saved and SHA-256 checked against its original build artifact:

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `Labeeb-0.1.57-Windows-x64-setup.exe` | 5,377,540 | `ab70deae570b9e0f85517c1a5a05743b056dd14b4343b87ee27519490d3cd657` |
| `Labeeb_0.1.57_aarch64.dmg` | 7,599,717 | `6ee15b24c23d842ca8c7917bc045b7ef39a489ec4cb7e30e1acdeb99c45c0928` |
| `Labeeb_0.1.57_x64.dmg` | 7,988,460 | `becb73a3fbd97335a410a68e371d16f6e0731ed077bdf4e3b4d0ebabe90d123d` |

An initial Python HTTPS verification request encountered a TLS connection reset.
The browser checks and complete downloads above succeeded afterward; the reset
does not establish a server-side cause. Screenshot capture timed out on both
allowed attempts in Ego Lite, so no screenshot-based visual verification is
claimed. DOM geometry checks, live navigation and exact download hashes are the
recorded evidence.

QA scripts and machine-readable results are in
`artifacts/release-0.1.57-qa/`. Browser task space and local preview server were
closed after verification. See `windows-0.1.57.md` and `macos-0.1.57.md` for build,
signing and native-testing limits.
