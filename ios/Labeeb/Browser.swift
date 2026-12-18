import SwiftUI
import WebKit

/// A login the page reported, held until the site moves on from its sign-in page.
struct Offer: Identifiable {
    let id = UUID()
    let origin: String
    let pageURL: String
    let username: String
    let password: String
    let time: Date
    var isUpdate = false
}

struct Article: Identifiable {
    struct Block: Identifiable {
        let id: Int
        let kind: String
        let text: String
    }
    let id = UUID()
    let title: String
    let site: String
    let chars: Int
    let blocks: [Block]
}

@Observable
final class Tab: Identifiable {
    let id = UUID()
    let isPrivate: Bool
    /// True while the tab shows Labeeb's home screen instead of a page.
    var home = true
    var url = ""
    var title = ""
    var progress = 0.0
    var loading = false
    var loadError: String?
    var slowLoad = false
    var canGoBack = false
    var canGoForward = false
    var desktop = false
    var thumb: UIImage?
    /// Saved logins that can be filled into the page now showing.
    var fill: [Credential] = []
    @ObservationIgnored var webView: WKWebView?
    @ObservationIgnored var observers: [NSKeyValueObservation] = []
    @ObservationIgnored var offer: Offer?
    @ObservationIgnored var navigation: WKNavigation?
    @ObservationIgnored var requestedURL: String?
    @ObservationIgnored var loadID = UUID()
    @ObservationIgnored var loadWatchdog: DispatchWorkItem?
    @ObservationIgnored var needsReload = false
    @ObservationIgnored var recoveryAttempts = 0
    @ObservationIgnored var snapshotInFlight = false
    var blocksAds = true

    init(isPrivate: Bool) { self.isPrivate = isPrivate }

    var displayTitle: String { home ? t("home_tab") : (title.isEmpty ? Web.host(url) : title) }
}

/// The browser's state and its dealings with WebKit: tabs, navigation, downloads, and what pages may ask for.
@Observable
final class BrowserModel: NSObject {
    static let shared = BrowserModel()

    var tabs: [Tab] = []
    var current: Tab?
    /// The bar tucks away while reading down a page.
    var barHidden = false
    var toast: String?
    var pendingSave: Offer?
    var article: Article?
    var siteApp: SiteApp?
    /// Bumped when bookmarks, history or site apps change, so the home screen redraws.
    var libraryRevision = 0

    @ObservationIgnored private var privateStore: WKWebsiteDataStore?
    @ObservationIgnored private var downloadTargets: [ObjectIdentifier: URL] = [:]

    static var downloadsFolder: URL {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Downloads", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    init(restoringSession: Bool = true) {
        super.init()
        ContentBlocker.shared.prepare { _ in }
        if restoringSession { restoreSession() }
    }

    // MARK: Tabs

    @discardableResult
    func newTab(private isPrivate: Bool) -> Tab {
        let tab = Tab(isPrivate: isPrivate)
        tabs.append(tab)
        return tab
    }

    func select(_ tab: Tab) {
        current = tab
        barHidden = false
        if !tab.home, tab.webView == nil, let url = URL(string: tab.url) {
            loadRequest(URLRequest(url: url), in: tab)
        } else if tab.needsReload, !tab.home {
            reload(tab)
        }
    }

    func navigate(_ tab: Tab, to address: String) {
        if address.isEmpty {
            stop(tab)
            tab.home = true
        } else if let url = URL(string: address) {
            stop(tab)
            tab.home = false
            tab.url = address
            tab.recoveryAttempts = 0
            loadRequest(URLRequest(url: url), in: tab)
        }
        barHidden = false
    }

    func load(_ input: String, newTab inNewTab: Bool = false) {
        let tab: Tab
        if inNewTab || current == nil {
            tab = newTab(private: current?.isPrivate ?? false)
            current = tab
        } else {
            tab = current!
        }
        navigate(tab, to: Web.resolve(input))
    }

    /// Closing the last tab from the tabs screen really removes it; [ensureTab] opens a fresh one on leaving.
    func close(_ tab: Tab, allowEmpty: Bool = false) {
        guard let index = tabs.firstIndex(where: { $0 === tab }) else { return }
        stop(tab)
        tab.observers.forEach { $0.invalidate() }
        tab.observers = []
        tab.webView?.stopLoading()
        tab.webView?.removeFromSuperview()
        tab.webView?.navigationDelegate = nil
        tab.webView?.uiDelegate = nil
        tab.webView?.scrollView.delegate = nil
        tab.webView = nil
        tab.thumb = nil
        tab.offer = nil
        tabs.remove(at: index)
        // The private store goes with its last tab, and its cookies and storage with it.
        if tab.isPrivate, !tabs.contains(where: { $0.isPrivate }) { privateStore = nil }
        if tab === current {
            if let next = tabs.last(where: { $0.isPrivate == tab.isPrivate }) ?? tabs.last { select(next) }
            else if allowEmpty { current = nil }
            else { select(newTab(private: false)) }
        }
    }

    func ensureTab() {
        if current == nil { select(tabs.last ?? newTab(private: false)) }
    }

    func closeAll(private isPrivate: Bool) {
        // Avoid selecting (and loading) every restored tab while closing a group.
        if current?.isPrivate == isPrivate { current = nil }
        for tab in tabs.filter({ $0.isPrivate == isPrivate }) { close(tab, allowEmpty: true) }
    }

    func releaseThumbnails() {
        for tab in tabs { tab.thumb = nil }
    }

    func neighbour(of tab: Tab, step: Int) -> Tab? {
        let peers = tabs.filter { $0.isPrivate == tab.isPrivate }
        guard let i = peers.firstIndex(where: { $0 === tab }), peers.indices.contains(i + step) else { return nil }
        return peers[i + step]
    }

    // MARK: Navigation

    private func loadRequest(_ request: URLRequest, in tab: Tab) {
        let w = tab.webView ?? makeWebView(for: tab)
        let id = UUID()
        tab.loadID = id
        tab.loadError = nil
        tab.slowLoad = false
        tab.loading = true
        tab.needsReload = false
        ContentBlocker.shared.prepare { [weak self, weak tab, weak w] rules in
            guard let self, let tab, let w, tab.loadID == id,
                  self.tabs.contains(where: { $0 === tab }), tab.webView === w else { return }
            self.applyContentRules(to: tab, rules: rules)
            tab.navigation = w.load(request)
        }
    }

    func stop(_ tab: Tab) {
        tab.loadID = UUID()
        tab.navigation = nil
        tab.loadWatchdog?.cancel()
        tab.loadWatchdog = nil
        tab.webView?.stopLoading()
        tab.webView?.scrollView.refreshControl?.endRefreshing()
        tab.loading = false
        tab.slowLoad = false
    }

    func reload(_ tab: Tab, fromOrigin: Bool = false) {
        guard !tab.home else { return }
        let failed = tab.loadError != nil
        stop(tab)
        tab.loadError = nil
        tab.recoveryAttempts = 0
        tab.needsReload = false
        barHidden = false
        guard !failed, let w = tab.webView, w.url != nil else {
            if let url = URL(string: tab.url) { loadRequest(URLRequest(url: url), in: tab) }
            return
        }
        applyContentRules(to: tab, rules: ContentBlocker.shared.rules)
        tab.navigation = fromOrigin ? w.reloadFromOrigin() : w.reload()
        tab.loading = tab.navigation != nil
    }

    func applyContentRules(to tab: Tab, rules: WKContentRuleList?) {
        guard let content = tab.webView?.configuration.userContentController else { return }
        content.removeAllContentRuleLists()
        if AppSettings.shared.adBlocking, tab.blocksAds, let rules { content.add(rules) }
    }

    func updateContentBlocking() {
        for tab in tabs { applyContentRules(to: tab, rules: ContentBlocker.shared.rules) }
    }

    func goBack(_ tab: Tab) {
        stop(tab)
        tab.loadError = nil
        if let w = tab.webView, w.canGoBack { w.goBack() }
        else { tab.home = true }   // the first page of a tab goes back to home; Forward returns to it
        barHidden = false
    }

    func canGoForward(_ tab: Tab) -> Bool { tab.home ? tab.webView?.url != nil : tab.canGoForward }

    func goForward(_ tab: Tab) {
        guard let w = tab.webView else { return }
        tab.loadError = nil
        if tab.home {
            tab.home = false
            tab.url = w.url?.absoluteString ?? tab.url
        } else { w.goForward() }
    }

    func toggleDesktop(_ tab: Tab) {
        tab.desktop.toggle()
        guard let w = tab.webView else { return }
        w.configuration.defaultWebpagePreferences.preferredContentMode = tab.desktop ? .desktop : .mobile
        reload(tab, fromOrigin: true)
    }

    func toggleBookmark(_ tab: Tab) {
        if Store.shared.isBookmarked(tab.url) { Store.shared.removeBookmark(url: tab.url) }
        else { Store.shared.addBookmark(url: tab.url, title: tab.title) }
        libraryRevision += 1
    }

    func show(_ message: String) {
        toast = message
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.2) { [weak self] in
            if self?.toast == message { self?.toast = nil }
        }
    }

    // MARK: WebKit

    private func makeWebView(for tab: Tab) -> WKWebView {
        let config = WKWebViewConfiguration()
        if tab.isPrivate {
            if privateStore == nil { privateStore = .nonPersistent() }
            config.websiteDataStore = privateStore!
        }
        config.allowsInlineMediaPlayback = true
        // Sites serve a reduced page to embedded web views; this identifies Labeeb as a full mobile browser.
        config.applicationNameForUserAgent = "Version/17.5 Mobile/15E148 Safari/604.1"
        config.defaultWebpagePreferences.preferredContentMode = tab.desktop ? .desktop : .mobile
        let content = config.userContentController
        if AppSettings.shared.fixArabic {
            content.addUserScript(WKUserScript(source: Scripts.fixer, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        if !tab.isPrivate {
            // Pages may report a login for saving. Private tabs are left out entirely.
            content.addUserScript(WKUserScript(source: Scripts.capture, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
            content.add(WeakScriptHandler(self), name: "labeebVault")
        }
        let w = WKWebView(frame: .zero, configuration: config)
        attach(w, to: tab)
        return w
    }

    private func attach(_ w: WKWebView, to tab: Tab) {
        w.navigationDelegate = self
        w.uiDelegate = self
        w.allowsBackForwardNavigationGestures = true
        w.isFindInteractionEnabled = true
        w.scrollView.delegate = self
        w.scrollView.contentInsetAdjustmentBehavior = .never
        w.isOpaque = false
        w.backgroundColor = .clear
        let refresh = UIRefreshControl()
        refresh.addAction(UIAction { [weak self, weak tab] _ in
            guard let tab else { return }
            self?.reload(tab)
        }, for: .valueChanged)
        w.scrollView.refreshControl = refresh
        tab.webView = w
        tab.observers = [
            w.observe(\.title) { [weak tab] w, _ in
                guard let tab else { return }
                tab.title = w.title ?? ""
                if !tab.isPrivate, let url = w.url?.absoluteString, let title = w.title, !title.isEmpty {
                    Store.shared.setHistoryTitle(url: url, title: title)
                }
            },
            w.observe(\.url) { [weak self, weak tab] w, _ in
                guard let tab, let url = w.url?.absoluteString else { return }
                tab.url = url
                tab.fill = []
                self?.settleOffer(tab, url: url)
            },
            w.observe(\.estimatedProgress) { [weak tab] w, _ in tab?.progress = w.estimatedProgress },
            w.observe(\.isLoading) { [weak tab] w, _ in
                tab?.loading = w.isLoading
                if !w.isLoading {
                    tab?.loadWatchdog?.cancel()
                    tab?.slowLoad = false
                    w.scrollView.refreshControl?.endRefreshing()
                }
            },
            w.observe(\.canGoBack) { [weak tab] w, _ in tab?.canGoBack = w.canGoBack },
            w.observe(\.canGoForward) { [weak tab] w, _ in tab?.canGoForward = w.canGoForward },
        ]
    }

    private func tab(for webView: WKWebView) -> Tab? { tabs.first { $0.webView === webView } }

    /// A small picture of the tab for its card in the tabs screen.
    func snapshot(_ tab: Tab, done: @escaping () -> Void) {
        guard !tab.home, !tab.isPrivate, !tab.snapshotInFlight, let w = tab.webView, w.bounds.width > 0 else {
            done()
            return
        }
        let config = WKSnapshotConfiguration()
        config.snapshotWidth = 220
        config.afterScreenUpdates = false
        let id = tab.loadID
        tab.snapshotInFlight = true
        w.takeSnapshot(with: config) { [weak self, weak tab, weak w] image, _ in
            defer { done() }
            guard let self, let tab else { return }
            tab.snapshotInFlight = false
            guard tab.loadID == id, tab.webView === w, self.tabs.contains(where: { $0 === tab }) else { return }
            if let image { tab.thumb = image }
        }
    }

    // MARK: Things the page can be asked

    /// The visible text of the current page, for the assistant; nil when no web page is open.
    func pageText(_ done: @escaping (String?, String?) -> Void) {
        guard let tab = current, !tab.home, let w = tab.webView, Web.isWeb(tab.url) else {
            done(nil, nil)
            return
        }
        w.evaluateJavaScript(Scripts.pageText) { value, _ in
            let text = (value as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            done(text.isEmpty ? nil : text, tab.url)
        }
    }

    func openReader(_ tab: Tab) {
        tab.webView?.evaluateJavaScript(Scripts.reader) { [weak self] value, _ in
            guard let self else { return }
            guard let json = value as? String, let data = json.data(using: .utf8),
                  let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  ((object["chars"] as? NSNumber)?.intValue ?? 0) >= 500, let raw = object["blocks"] as? [[String: Any]] else {
                self.show(t("reader_unavailable"))
                return
            }
            let blocks = raw.enumerated().map { Article.Block(id: $0.offset, kind: $0.element["k"] as? String ?? "p", text: $0.element["t"] as? String ?? "") }
            self.article = Article(title: object["title"] as? String ?? "", site: object["site"] as? String ?? "",
                                   chars: (object["chars"] as? NSNumber)?.intValue ?? 0, blocks: blocks)
        }
    }

    private func remember(_ tab: Tab, url: String) {
        guard AppSettings.shared.memory, !tab.isPrivate, Web.isWeb(url), !Web.isSearch(url) else { return }
        // A little after loading, once the page has drawn its text.
        let id = tab.loadID
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self, weak tab] in
            guard let self, let tab, self.current === tab, !tab.loading, tab.loadID == id,
                  AppSettings.shared.memory, let w = tab.webView, w.url?.absoluteString == url else { return }
            w.evaluateJavaScript(Scripts.memory) { value, _ in
                guard tab.loadID == id, w.url?.absoluteString == url, AppSettings.shared.memory else { return }
                guard let json = value as? String, let data = json.data(using: .utf8),
                      let page = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
                let text = (page["text"] as? String ?? "").split(whereSeparator: \.isWhitespace).joined(separator: " ")
                guard text.count >= 400 else { return }
                let title = (page["title"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? Web.host(url)
                DispatchQueue.global(qos: .utility).async {
                    Store.shared.remember(url: url, title: title, body: text, normalized: ArabicText.normalize(title + " " + text))
                }
            }
        }
    }

    // MARK: Passwords

    /// Once the site leaves its sign-in page the login evidently worked, and saving it is offered.
    private func settleOffer(_ tab: Tab, url: String) {
        guard var offer = tab.offer, url != offer.pageURL else { return }
        tab.offer = nil
        guard Date().timeIntervalSince(offer.time) < 30, Web.origin(url) == offer.origin else { return }
        let existing = Store.shared.credentials(origin: offer.origin).first { $0.username == offer.username }
        if let existing, Vault.password(for: existing) == offer.password { return }
        offer.isUpdate = existing != nil
        pendingSave = offer
    }

    private func checkFill(_ tab: Tab) {
        guard !tab.isPrivate, !tab.home, let origin = Web.origin(tab.url), let w = tab.webView else { return }
        let saved = Store.shared.credentials(origin: origin)
        if saved.isEmpty { return }
        w.evaluateJavaScript(Scripts.hasLogin) { value, _ in
            if (value as? Bool) == true, Web.origin(tab.url) == origin { tab.fill = saved }
        }
    }

    func fill(_ credential: Credential, in tab: Tab) {
        Vault.verify {
            // The page is checked again after Face ID: a fill only ever goes to the site it was saved for.
            guard let w = tab.webView, Web.origin(w.url?.absoluteString) == credential.origin,
                  let password = Vault.password(for: credential) else { return }
            w.evaluateJavaScript(Scripts.fill(username: credential.username, password: password), completionHandler: nil)
            tab.fill = []
        }
    }

    // MARK: Site apps

    func installApp(from tab: Tab) {
        guard !tab.isPrivate, let w = tab.webView, Web.isWeb(tab.url) else { return }
        let pageURL = tab.url
        w.evaluateJavaScript(Scripts.siteProbe) { [weak self] value, _ in
            let info = (value as? String).flatMap { $0.data(using: .utf8) }.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
            let name = String(((info["title"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? Web.host(pageURL)).prefix(40))
            let color = BrowserModel.color(info["color"] as? String) ?? 0x111B27
            let iconURL = (info["icon"] as? String).flatMap { URL(string: $0) }
            Task {
                var icon: Data?
                if let iconURL, let (data, _) = try? await URLSession.shared.data(from: iconURL), data.count < 2_000_000,
                   let image = UIImage(data: data), image.size.width >= 48 { icon = data }
                await MainActor.run {
                    Store.shared.addApp(name: name, url: pageURL, color: color, icon: icon)
                    self?.libraryRevision += 1
                    self?.show(t("your_apps") + ": " + name)
                }
            }
        }
    }

    private static func color(_ css: String?) -> UInt32? {
        guard var hex = css?.trimmingCharacters(in: .whitespaces), hex.hasPrefix("#") else { return nil }
        hex.removeFirst()
        if hex.count == 3 { hex = hex.map { "\($0)\($0)" }.joined() }
        return hex.count == 6 ? UInt32(hex, radix: 16) : nil
    }

    // MARK: Session

    func saveSession() {
        let normal = tabs.filter { !$0.isPrivate }
        let list = normal.map { ["url": $0.home ? "" : $0.url, "title": $0.title] }
        UserDefaults.standard.set(list, forKey: "session")
        UserDefaults.standard.set(normal.firstIndex(where: { $0 === current }) ?? 0, forKey: "session_index")
    }

    private func restoreSession() {
        let list = UserDefaults.standard.array(forKey: "session") as? [[String: String]] ?? []
        for item in list.prefix(50) {
            let tab = newTab(private: false)
            tab.url = item["url"] ?? ""
            tab.home = !Web.isWeb(tab.url)
            tab.title = item["title"] ?? ""
        }
        if tabs.isEmpty { newTab(private: false) }
        // Only the selected tab loads now; the others load when first opened.
        let index = min(max(UserDefaults.standard.integer(forKey: "session_index"), 0), tabs.count - 1)
        select(tabs[index])
    }
}

// MARK: - Navigation

extension BrowserModel: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        guard let tab = tab(for: webView) else { return }
        tab.navigation = navigation
        tab.loadID = UUID()
        tab.loadError = nil
        tab.slowLoad = false
        tab.loading = true
        tab.progress = 0
        tab.loadWatchdog?.cancel()
        let id = tab.loadID
        let watchdog = DispatchWorkItem { [weak tab] in
            guard let tab, tab.loadID == id, tab.loading else { return }
            // Keep genuine long-running requests alive, but expose recovery controls.
            tab.slowLoad = true
        }
        tab.loadWatchdog = watchdog
        DispatchQueue.main.asyncAfter(deadline: .now() + 25, execute: watchdog)
    }

    private func finishLoading(_ tab: Tab) {
        tab.loading = false
        tab.slowLoad = false
        tab.loadWatchdog?.cancel()
        tab.loadWatchdog = nil
        tab.webView?.scrollView.refreshControl?.endRefreshing()
    }

    private func navigationFailed(_ webView: WKWebView, navigation: WKNavigation?, error: Error) {
        guard let tab = tab(for: webView), navigation === tab.navigation else { return }
        // A cancelled old navigation must not clear the new page's loading/error state.
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        finishLoading(tab)
        tab.url = tab.requestedURL ?? tab.url
        tab.loadError = error.localizedDescription
        if tab === current { barHidden = false }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        navigationFailed(webView, navigation: navigation, error: error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        navigationFailed(webView, navigation: navigation, error: error)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else {
            decisionHandler(.cancel)
            return
        }
        let scheme = (url.scheme ?? "").lowercased()
        if ["http", "https", "about", "blob", "data"].contains(scheme) {
            if action.targetFrame?.isMainFrame == true { tab(for: webView)?.requestedURL = url.absoluteString }
            decisionHandler(action.shouldPerformDownload ? .download : .allow)
            return
        }
        // Another app opens only on a tap, never on a page's own initiative.
        if action.navigationType == .linkActivated, action.targetFrame?.isMainFrame != false {
            UIApplication.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        guard let tab = tab(for: webView), let url = webView.url?.absoluteString else { return }
        tab.url = url
        tab.requestedURL = url
        if !tab.isPrivate, Web.isWeb(url) { Store.shared.addHistory(url: url, title: webView.title ?? "") }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let tab = tab(for: webView), navigation === tab.navigation, let url = webView.url?.absoluteString else { return }
        finishLoading(tab)
        tab.loadError = nil
        let id = tab.loadID
        checkFill(tab)
        // Sign-in forms drawn by the page after loading are caught on a second look.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self, weak tab] in
            if let tab, tab.loadID == id, self?.current === tab { self?.checkFill(tab) }
        }
        remember(tab, url: url)
        libraryRevision += 1
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard let tab = tab(for: webView) else { return }
        finishLoading(tab)
        tab.needsReload = true
        // Background tabs wait until selected. Repeated crashes never create a reload loop.
        guard tab === current, !tab.home, UIApplication.shared.applicationState == .active else { return }
        if tab.recoveryAttempts == 0 {
            tab.recoveryAttempts += 1
            tab.needsReload = false
            tab.navigation = webView.reload()
            tab.loading = tab.navigation != nil
        } else {
            tab.needsReload = false
            tab.loadError = t("page_process_ended")
            barHidden = false
        }
    }
}

private final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

// MARK: - What pages may ask for

extension BrowserModel: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        // A link that asks for a new window opens in a new tab, next to the one it came from.
        let parent = tab(for: webView)
        let tab = newTab(private: parent?.isPrivate ?? false)
        tab.home = false
        let w = WKWebView(frame: .zero, configuration: configuration)
        attach(w, to: tab)
        current = tab
        barHidden = false
        return w
    }

    func webViewDidClose(_ webView: WKWebView) {
        if let tab = tab(for: webView) { close(tab) }
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        // The system asks the user, per site, for the camera or microphone. Only secure pages may ask.
        decisionHandler(origin.protocol == "https" ? .prompt : .deny)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        PageDialog(host: frame.securityOrigin.host, message: message, kind: .alert) { _, _ in completionHandler() }.present()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        PageDialog(host: frame.securityOrigin.host, message: message, kind: .confirm) { ok, _ in completionHandler(ok) }.present()
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        PageDialog(host: frame.securityOrigin.host, message: prompt, kind: .prompt(defaultText ?? "")) { ok, text in completionHandler(ok ? text : nil) }.present()
    }
}

/// Something a page says or asks through the browser: its alert, its question or its request for a line
/// of text. The page waits for the answer, so it is given exactly once, whichever way the sheet closes.
final class PageDialog {
    enum Kind {
        case alert, confirm
        case prompt(String)
    }

    let host: String
    let message: String
    let kind: Kind
    private var done: ((Bool, String?) -> Void)?

    init(host: String, message: String, kind: Kind, done: @escaping (Bool, String?) -> Void) {
        self.host = host
        self.message = message
        self.kind = kind
        self.done = done
    }

    func answer(_ ok: Bool, _ text: String? = nil) {
        done?(ok, text)
        done = nil
    }

    func present() {
        guard let top = UIApplication.shared.topController, top.presentedViewController == nil else {
            answer(false)
            return
        }
        let host = UIHostingController(rootView: PageDialogSheet(dialog: self).labeebEnvironment())
        host.view.backgroundColor = UIColor(Palette.panel)
        host.sheetPresentationController?.detents = [.medium()]
        host.sheetPresentationController?.prefersGrabberVisible = true
        top.present(host, animated: true)
    }
}

private struct PageDialogSheet: View {
    let dialog: PageDialog
    @State private var text = ""

    private var asks: Bool { if case .alert = dialog.kind { return false } else { return true } }
    private var wantsText: Bool { if case .prompt = dialog.kind { return true } else { return false } }

    var body: some View {
        MessageSheet(icon: "globe", title: dialog.host, message: dialog.message, primary: asks ? t("ok") : nil) {
            dialog.answer(true, text)
        } extra: {
            if wantsText { SheetField(label: "", text: $text) }
        }
        .onAppear { if case .prompt(let initial) = dialog.kind { text = initial } }
        // Swiped away or cancelled: the page is told no. Nothing happens if it was already answered.
        .onDisappear { dialog.answer(false) }
    }
}

extension BrowserModel: WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        // The message carries no authority of its own: the origin comes from WebKit, and only the top frame counts.
        guard AppSettings.shared.offerSave, message.name == "labeebVault", message.frameInfo.isMainFrame,
              let webView = message.webView, let tab = tab(for: webView), !tab.isPrivate,
              let origin = Web.origin(tab.url), message.frameInfo.securityOrigin.host == URL(string: tab.url)?.host,
              let json = message.body as? String, let data = json.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let password = object["p"] as? String, !password.isEmpty, password.count <= 256 else { return }
        tab.offer = Offer(origin: origin, pageURL: tab.url, username: String((object["u"] as? String ?? "").prefix(256)),
                          password: password, time: Date())
    }
}

// MARK: - Downloads

extension BrowserModel: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = BrowserModel.downloadsFolder
        let name = suggestedFilename.isEmpty ? "download" : suggestedFilename
        var target = folder.appendingPathComponent(name)
        var n = 1
        // An existing file keeps its name; the new one gets a number.
        while FileManager.default.fileExists(atPath: target.path) {
            let base = (name as NSString).deletingPathExtension, ext = (name as NSString).pathExtension
            target = folder.appendingPathComponent(ext.isEmpty ? "\(base) (\(n))" : "\(base) (\(n)).\(ext)")
            n += 1
        }
        downloadTargets[ObjectIdentifier(download)] = target
        completionHandler(target)
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let target = downloadTargets.removeValue(forKey: ObjectIdentifier(download)) {
            show(t("download_done", target.lastPathComponent))
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadTargets.removeValue(forKey: ObjectIdentifier(download))
    }
}

// MARK: - Reading down a page hides the bar

extension BrowserModel: UIScrollViewDelegate {
    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        // Only a scroll the reader is making by touch moves the bar. The bar floats over the page,
        // so hiding it never resizes the page and cannot set off a scroll of its own.
        guard scrollView.isTracking, !UIAccessibility.isVoiceOverRunning,
              current?.webView?.scrollView === scrollView else { return }
        let velocity = scrollView.panGestureRecognizer.velocity(in: scrollView).y
        let scrollable = scrollView.contentSize.height > scrollView.bounds.height * 1.3
        if velocity < -250, scrollView.contentOffset.y > 120, scrollable { if !barHidden { barHidden = true } }
        else if velocity > 250 || scrollView.contentOffset.y <= 0 { if barHidden { barHidden = false } }
    }
}
