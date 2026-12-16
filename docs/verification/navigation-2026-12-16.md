# Desktop navigation and lightweight ad blocking — 2026-12-16

The reported long-lived-tab reload delay was investigated in the native navigation
path and shell state synchronization. A days-long real-site reproduction and a Brave
benchmark have **not** been performed; this is not a claim of equivalent performance.

Changes:

- Reload stops outstanding navigation/resource work before requesting a native reload.
  Both operations run on the native UI thread, with a bounded command acknowledgement.
- Navigation actions are independent of the shell's general command busy flag. A
  stalled snapshot expires after five seconds and polling recovers; late results are
  ignored. Continuous state notifications no longer postpone updates indefinitely.
- Windows loading state has one native owner. Stale/duplicate completion events do
  not finish a newer navigation or write duplicate history. Stop clears loading state.
- The address tracks the committed document, including after cancelling a request.
- Back/forward availability follows native history. Navigation stays physically on
  the left in Arabic and English, with a rounded address field matching the reference.
- Windows enables a bundled 15-domain network ad filter by default, with a persistent
  Settings switch. Filters run in WebView2 first; matching callbacks use an atomic
  flag and parsed hostname checks without a database lock or network list lookup.
- Background tabs do not repeatedly scan for video overlays. Discovery resumes when
  they become visible; active-page mutations are coalesced without starvation.

The ad filter is intentionally limited: no EasyList engine, cosmetic filtering,
automatic list updates, first-party/video ad coverage, or macOS network blocking.
Document requests (including frames) remain navigable. Its Settings description
states that it does not remove all advertisements. Installation failure is logged
without preventing ordinary navigation.

Implementation reference: Microsoft's [WebView2 native navigation API](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2)
documents the Stop/Reload behavior; [request interception](https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/webresourcerequested)
documents the native resource filtering mechanism.

Native verification used a separately built identifier `app.labeeb.navigation-qa`,
an empty test profile, and `scripts/navigation-fixture.py` on loopback port 18771.
The installed browser and its profile were not replaced.

Observed results:

- Back then forward loaded the expected documents and disabled the appropriate
  unavailable history button.
- `/reload` deliberately held its first image for 30 seconds. F5 cancelled the old
  navigation (WebView2 error 9); the replacement document completed in **16 ms**.
  The spinner returned to Reload. This measures native navigation on a local fixture,
  not total browser responsiveness or internet performance.
- The Stop button cancelled a separate slow document request before its response.
- A delayed iframe navigation preserved the main document address and idle indicator.
- A subsequent reload of the frame fixture completed in **26 ms**.
- Reload after maximizing through the Windows system menu completed in **11 ms**.
- After the final address correction, cancelling `/delay` kept `/one` visible and
  restored `/one` in the address field immediately. The Arabic blocker setting
  was also inspected in the rebuilt native application.
- `/ads`, using test-process host resolver mappings to loopback, showed `AD BLOCKED`
  and `LOOKALIKE ALLOWED`. The fixture received `/allowed.js` from
  `notdoubleclick.net`, and received no `/blocked.js` request from `ads.doubleclick.net`.

Validation: TypeScript; **184 frontend tests passed, one skipped**; **73 Windows
Rust library tests passed, six ignored**; native debug QA build; optimized Windows
x64 build and NSIS installer generation. Native macOS compilation/testing,
signed release installation, and prolonged real-site performance remain release gates.

Review artifact (existing product version 0.1.56; no release publication or installed
profile replacement): `artifacts/Labeeb-navigation-preview-2026-12-16-setup.exe`.
Size: 5,341,101 bytes. Authenticode: `NotSigned`.
SHA-256: `9c5b64ee74f7a7a31073908846806e1b7f9d45fe60f588c7ff29a3c7c2e6cd18`.
