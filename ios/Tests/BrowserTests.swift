import XCTest
import WebKit
@testable import Labeeb

@MainActor
final class BrowserTests: XCTestCase {
    private var browser: BrowserModel!
    private let base = "http://127.0.0.1:8765"

    override func setUp() async throws {
        browser = BrowserModel(restoringSession: false)
        await withCheckedContinuation { continuation in
            ContentBlocker.shared.prepare { _ in continuation.resume() }
        }
    }

    override func tearDown() async throws {
        browser.closeAll(private: true)
        browser.closeAll(private: false)
        browser = nil
    }

    private func waitUntil(file: StaticString = #filePath, line: UInt = #line, _ predicate: @escaping () -> Bool) async throws {
        // Cold WebKit/GPU processes on hosted simulators can take over 12 seconds to start.
        for _ in 0..<600 {
            if predicate() { return }
            try await Task.sleep(for: .milliseconds(50))
        }
        XCTFail("Timed out waiting for WebKit", file: file, line: line)
    }

    func testNewNavigationReplacesSlowRequestAndIgnoresCancellation() async throws {
        let tab = browser.newTab(private: false)
        browser.select(tab)
        browser.navigate(tab, to: base + "/delayed")
        try await waitUntil { tab.loading }
        browser.navigate(tab, to: base + "/page")
        try await waitUntil { tab.title == "Labeeb test page" && !tab.loading }
        XCTAssertNil(tab.loadError)
        XCTAssertFalse(tab.slowLoad)
        XCTAssertEqual(tab.url, base + "/page")
    }

    func testFailureEndsRefreshAndRetryRecovers() async throws {
        let tab = browser.newTab(private: false)
        browser.select(tab)
        browser.navigate(tab, to: base + "/page")
        try await waitUntil { tab.title == "Labeeb test page" && !tab.loading }
        browser.navigate(tab, to: base + "/disconnect")
        tab.webView?.scrollView.refreshControl?.beginRefreshing()
        try await waitUntil { tab.loadError != nil }
        XCTAssertFalse(tab.loading)
        XCTAssertFalse(tab.webView!.scrollView.refreshControl!.isRefreshing)
        XCTAssertEqual(tab.url, base + "/disconnect")
        browser.reload(tab)
        try await waitUntil { tab.loadError != nil }
        XCTAssertEqual(tab.url, base + "/disconnect", "Retry must not reload the previously committed page")
        browser.navigate(tab, to: base + "/page")
        try await waitUntil { tab.title == "Labeeb test page" && !tab.loading }
        XCTAssertNil(tab.loadError)
    }

    func testStopInvalidatesPendingWorkAndReloadCompletes() async throws {
        let tab = browser.newTab(private: false)
        browser.select(tab)
        browser.navigate(tab, to: base + "/delayed")
        let id = tab.loadID
        browser.stop(tab)
        XCTAssertNotEqual(tab.loadID, id)
        XCTAssertFalse(tab.loading)
        XCTAssertNil(tab.loadWatchdog)
        browser.navigate(tab, to: base + "/page")
        try await waitUntil { tab.title == "Labeeb test page" && !tab.loading }
        browser.reload(tab, fromOrigin: true)
        try await waitUntil { !tab.loading && tab.progress == 1 }
        XCTAssertNil(tab.loadError)
    }

    func testBackgroundProcessTerminationWaitsUntilSelected() async throws {
        let tab = browser.newTab(private: false)
        browser.select(tab)
        browser.navigate(tab, to: base + "/page")
        try await waitUntil { tab.title == "Labeeb test page" && !tab.loading }
        browser.select(browser.newTab(private: false))
        browser.webViewWebContentProcessDidTerminate(tab.webView!)
        XCTAssertTrue(tab.needsReload)
        XCTAssertFalse(tab.loading)
        browser.select(tab)
        XCTAssertFalse(tab.needsReload)
        try await waitUntil { !tab.loading }
    }

    func testClosingGroupDoesNotInstantiateRestoredTabs() {
        let group = (0..<12).map { _ in browser.newTab(private: false) }
        for tab in group { tab.home = false; tab.url = base + "/page" }
        browser.current = group[0]
        browser.closeAll(private: false)
        XCTAssertTrue(browser.tabs.isEmpty)
        XCTAssertNil(browser.current)
        XCTAssertTrue(group.allSatisfy { $0.webView == nil })
    }

    func testRepeatedForegroundProcessTerminationRequiresManualRetry() async throws {
        let tab = browser.newTab(private: false)
        browser.select(tab)
        browser.navigate(tab, to: base + "/page")
        try await waitUntil { tab.title == "Labeeb test page" && !tab.loading }
        XCTAssertEqual(UIApplication.shared.applicationState, .active)
        browser.webViewWebContentProcessDidTerminate(tab.webView!)
        try await waitUntil { !tab.loading }
        XCTAssertEqual(tab.recoveryAttempts, 1)
        browser.webViewWebContentProcessDidTerminate(tab.webView!)
        XCTAssertNotNil(tab.loadError)
        XCTAssertFalse(tab.needsReload, "Returning to the app must not restart a repeated crash loop")
        browser.reload(tab)
        try await waitUntil { !tab.loading }
        XCTAssertNil(tab.loadError)
    }

    private func cookies(_ store: WKHTTPCookieStore) async -> [HTTPCookie] {
        await withCheckedContinuation { continuation in store.getAllCookies { continuation.resume(returning: $0) } }
    }

    func testPrivateCookiesAreSharedWithinSessionIsolatedAndDiscarded() async throws {
        let normal = browser.newTab(private: false)
        let first = browser.newTab(private: true)
        let second = browser.newTab(private: true)
        for tab in [normal, first, second] { browser.navigate(tab, to: base + "/page") }
        let normalStore = normal.webView!.configuration.websiteDataStore
        let privateData = first.webView!.configuration.websiteDataStore
        XCTAssertFalse(privateData.isPersistent)
        XCTAssertTrue(privateData === second.webView!.configuration.websiteDataStore)
        XCTAssertFalse(privateData === normalStore)
        let cookie = HTTPCookie(properties: [.domain: "private-test.invalid", .path: "/", .name: "session", .value: "private-only"])!
        await withCheckedContinuation { continuation in
            privateData.httpCookieStore.setCookie(cookie) { continuation.resume() }
        }
        let visiblePrivate = await cookies(second.webView!.configuration.websiteDataStore.httpCookieStore)
        let visibleNormal = await cookies(normalStore.httpCookieStore)
        XCTAssertTrue(visiblePrivate.contains { $0.value == "private-only" })
        XCTAssertFalse(visibleNormal.contains { $0.value == "private-only" })
        browser.closeAll(private: true)
        let fresh = browser.newTab(private: true)
        browser.navigate(fresh, to: base + "/page")
        let freshCookies = await cookies(fresh.webView!.configuration.websiteDataStore.httpCookieStore)
        XCTAssertFalse(freshCookies.contains { $0.value == "private-only" })
    }

    func testNativeContentRulesCompileAndLimitBlockingToThirdPartyResources() throws {
        XCTAssertNotNil(ContentBlocker.shared.rules)
        let rules = try JSONSerialization.jsonObject(with: Data(ContentBlocker.encodedRules.utf8)) as! [[String: Any]]
        let trigger = rules[0]["trigger"] as! [String: Any]
        XCTAssertEqual(trigger["load-type"] as? [String], ["third-party"])
        XCTAssertFalse((trigger["resource-type"] as! [String]).contains("document"))
        let expression = try NSRegularExpression(pattern: trigger["url-filter"] as! String)
        for url in ["https://ads.doubleclick.net/ad.js", "https://doubleclick.net/ad"] {
            XCTAssertNotNil(expression.firstMatch(in: url, range: NSRange(url.startIndex..., in: url)))
        }
        for url in ["https://apple.com/login", "https://notdoubleclick.net/ad", "https://doubleclick.net.example.com/ad"] {
            XCTAssertNil(expression.firstMatch(in: url, range: NSRange(url.startIndex..., in: url)))
        }
    }
}
