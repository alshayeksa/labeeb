# iPhone browser 0.1.3 verification

Date: 2026-12-16. Source branch: `improve/ios-browser-0.1.3`.

## Scope

Native Swift/SwiftUI/WKWebView app in `ios/`; independent of the Windows/macOS desktop release.

- Bottom address field and separate back/forward/share/bookmarks/tabs controls, native materials, system theme default, and purple private-browsing indication.
- Full URL selection on entering address editing, while preserving subsequent caret editing.
- Stop/reload generation invalidation, real completion-driven refresh state, visible retry after failures, and recovery controls after 25 seconds of loading.
- Lazy recovery of terminated background tabs and one automatic foreground recovery before manual retry.
- Compiled WebKit content rules for 15 common third-party ad domains; global and per-tab controls. This is a small built-in filter, not a comprehensive subscription.
- Bounded idle Arabic repair and bounded automatic page extraction; generation guards prevent stale asynchronous work.
- Immediate tab-grid presentation, small asynchronous previews, no private previews, thumbnail-only memory-pressure cleanup, and batch close without eager restored-tab loads.
- Private data-store isolation; no automatic history, password capture, memory extraction, or site-app installation in private tabs.

## Evidence

**Final result: PASS.** Run [49749675588](https://github.com/alshayeksa/labeeb/actions/runs/49749675588), source `c5b1bcc9e3def7f8318d783f7e4d25a76f6df098`, completed successfully after the test-only timing fixes: all 8 integration tests and both UI scenarios passed. Stable portrait, landscape, tab-grid, private-mode, and error-recovery screenshots were reviewed. Production application code is unchanged from the first fully passing run below.

`node --test ios/TestsSupport/verify-scripts.cjs`: 2 tests passed locally, covering extraction bounds/exclusions and deferred incremental Arabic repair.

Native verification uses macOS 15, Xcode 16.4, iPhone 16 simulator / iOS 18.5, and loopback-only fixture pages. Run [49727824661](https://github.com/alshayeksa/labeeb/actions/runs/49727824661) built successfully and passed all 8 WebKit integration tests plus the Arabic private/recovery UI scenario. The English UI scenario exposed a navigation-button accessibility issue; the controls were changed to direct buttons with long-press history in commit `e76d888`.

Verification run [49746186515](https://github.com/alshayeksa/labeeb/actions/runs/49746186515) **passed** on application commit `e76d8885b361f08f706fe2cb1f1dda97095d7b2f`: 8 WebKit integration tests and 2 UI scenarios, zero failures. Combined with the two local script checks, all 12 checks passed. Native integration tests took 6.7 seconds; the UI scenarios took 89.7 seconds. These durations describe tests, not browsing-speed benchmarks.

Screenshots and the unsigned simulator app are in the `ios-browser-verification` artifact. Local evidence: `artifacts/ios-0.1.3/49746186515/`; named preview images: `artifacts/ios-0.1.3/preview/`. The first landscape screenshot caught UIKit's rotation animation; test-only commit `d3ff1a0` waits for a settled landscape frame before capture. Application code is unchanged. Run [49747821656](https://github.com/alshayeksa/labeeb/actions/runs/49747821656) passed both UI scenarios and produced the stable landscape image, which was visually inspected. Its first integration test exceeded the 10-second deadline during cold WebKit process startup (logs report 12.2–12.7 seconds for WebContent/GPU/Networking startup); the other seven integration tests passed. Test-only commit `c5b1bcc` allows 30 seconds for hosted simulator startup.

Earlier native verification caught unsupported regex alternation and inherited accessibility identifiers; both were corrected before the final run. Screenshots of English/light and Arabic/dark home and page states were visually inspected.

## Limits and release state

No physical-iPhone battery, memory, or speed benchmark against Safari was performed. No signed device IPA was produced by this verification workflow. Real Apple/Microsoft account sign-in flows were not exercised; network and login compatibility require device testing.

No TestFlight upload, App Store submission, or public iPhone download-link update was performed. The verification artifact contains an unsigned simulator app, test results, logs, and screenshots.

Implementation reference for supported filter syntax: [WebKit content blockers](https://webkit.org/blog/3476/content-blockers-first-look/) and [Apple content blocker documentation](https://developer.apple.com/documentation/safariservices/creating-a-content-blocker).
