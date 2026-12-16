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

The verification artifact contains an unsigned simulator app, test results, logs, and screenshots. A separate signed release was subsequently uploaded as recorded below. The later App Store review submission is recorded below. No public iPhone download-link update was performed.

## Signed release upload

On 2026-12-16, workflow [49780446165](https://github.com/alshayeksa/labeeb/actions/runs/49780446165) successfully built, signed, and uploaded version **0.1.3**, build **202612161057**, bundle `ai.alshaye.labeeb`, from source `51ebccb358454e4313acc64835e721956fe32f26` on `improve/ios-browser-0.1.3`.

Apple upload acknowledgement at 11:01:56 UTC: `No errors uploading archive at 'ios/build/ios/ipa/Labeeb.ipa'.` The TestFlight job completed successfully. This confirmed upload acceptance at the time. A later API inspection confirmed processingState VALID and APP_STORE_ELIGIBLE before the review submission below; distribution to TestFlight tester groups was not changed. The workflow was dispatched with `testflight=true` and `appstore=false`; it did not submit the app for review or publish it publicly.

Signed artifact: `Labeeb-iOS-ipa` (artifact ID `16988978454`). Local copy: `artifacts/ios-0.1.3/release-49780446165/Labeeb.ipa` (1,550,615 bytes). Its embedded Info.plist was checked for version, build, and bundle ID. SHA-256: `47a63619893552369b87f996a093bc05dec16d2ebd83c1de13e0c960618b0b6f`.

Implementation reference for supported filter syntax: [WebKit content blockers](https://webkit.org/blog/3476/content-blockers-first-look/) and [Apple content blocker documentation](https://developer.apple.com/documentation/safariservices/creating-a-content-blocker).


## App Review submission

On 2026-12-16 at **12:33:20 UTC**, Apple accepted version **0.1.3**, build **202612161057**, into **WAITING_FOR_REVIEW**. Submission workflow [49797453696](https://github.com/alshayeksa/labeeb/actions/runs/49797453696) completed successfully and read back both the version and submission in that state. Release type is **MANUAL**; approval will not automatically publish the update.

- App ID: `6837645517`; bundle: `ai.alshaye.labeeb`.
- Version ID: `dd80acc7-5518-4579-beec-e83058886931`.
- Build ID: `9352f272-ca38-4611-b4f0-11ffee037ed9`.
- Review submission ID: `2c2ec26f-01df-4495-98f8-c790009529e8`.
- [App Store Connect](https://appstoreconnect.apple.com/apps/6837645517/distribution/ios/version/inflight).

Store metadata and new Arabic/English screenshots were uploaded by [49794716716](https://github.com/alshayeksa/labeeb/actions/runs/49794716716). Twelve 1320x2868 screenshots were visually reviewed locally at `artifacts/ios-0.1.3/store-49794716716/`. The Arabic `02_page.png` captured a blank page before rendering and was removed before submission; five Arabic and six English screenshots remain. Apple reported COMPLETE processing for all uploaded screenshots. Arabic and English release notes describe the browsing, reload, tab, privacy, and ad-filter improvements. Existing review contact details and account declarations were preserved.

The first screenshot run was canceled after slow simulator startup; the replacement succeeded on macOS 15 / Xcode 16.4. The first submission preflight required independent screenshots for every inherited locale and stopped without submitting. The check was corrected to require the two maintained store locales, allowing existing fallback behavior for other locales. The subsequent submission succeeded.
