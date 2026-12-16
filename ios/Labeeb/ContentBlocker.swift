import WebKit

/// WebKit compiles these rules once; filtering does not run JavaScript on every request.
final class ContentBlocker {
    static let shared = ContentBlocker()
    private(set) var rules: WKContentRuleList?
    private var preparing = false
    private var completed = false
    private var waiting: [(WKContentRuleList?) -> Void] = []
    private let identifier = "labeeb-ads-v2"

    static let hosts = [
        "doubleclick.net", "googlesyndication.com", "googleadservices.com",
        "adnxs.com", "adsrvr.org", "adform.net", "criteo.com", "criteo.net",
        "taboola.com", "outbrain.com", "pubmatic.com", "rubiconproject.com",
        "openx.net", "casalemedia.com", "advertising.com"
    ]

    static var encodedRules: String {
        // WebKit's regex subset does not accept alternation; compile one rule per domain.
        let rules: [[String: Any]] = hosts.map { host in [
            "trigger": [
                "url-filter": "^https?://([^/]+\\.)?" + host.replacingOccurrences(of: ".", with: "\\.") + "[:/]",
                "load-type": ["third-party"],
                "resource-type": ["image", "style-sheet", "script", "font", "raw", "media"]
            ],
            "action": ["type": "block"]
        ] }
        return String(data: try! JSONSerialization.data(withJSONObject: rules), encoding: .utf8)!
    }

    func prepare(_ completion: @escaping (WKContentRuleList?) -> Void) {
        if completed { completion(rules); return }
        waiting.append(completion)
        guard !preparing else { return }
        preparing = true
        // A rule-store failure must never prevent ordinary browsing.
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
            guard let self, !self.completed else { return }
            self.finish(nil)
        }
        WKContentRuleListStore.default().lookUpContentRuleList(forIdentifier: identifier) { [weak self] rules, _ in
            guard let self, !self.completed else { return }
            if let rules { self.finish(rules); return }
            WKContentRuleListStore.default().compileContentRuleList(forIdentifier: self.identifier,
                                                                    encodedContentRuleList: Self.encodedRules) { [weak self] rules, _ in
                self?.finish(rules)
            }
        }
    }

    private func finish(_ result: WKContentRuleList?) {
        if let result { rules = result }
        completed = true
        preparing = false
        let callbacks = waiting
        waiting.removeAll()
        callbacks.forEach { $0(rules) }
    }
}
