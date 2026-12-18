import XCTest

final class BrowserUITests: XCTestCase {
    override func setUpWithError() throws { continueAfterFailure = false }
    private func launch(_ language: String = "en", theme: String = "light") -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-ui-testing", "-language", language, "-theme", theme]
        app.launch()
        return app
    }

    private func shot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func enter(_ url: String, in app: XCUIApplication) {
        app.buttons["address-bar"].tap()
        let field = app.textFields["address-input"]
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.typeText(url + "\n")
    }

    func testAddressSelectionNavigationAndTabs() {
        let app = launch()
        shot("english-home-light")
        enter("http://127.0.0.1:8765/page", in: app)
        XCTAssertTrue(app.webViews.staticTexts["A calmer place to browse"].waitForExistence(timeout: 15))
        shot("english-page-light")
        // Entering a second URL without deleting tests full selection of the previous URL.
        enter("http://127.0.0.1:8765/second", in: app)
        XCTAssertTrue(app.webViews.staticTexts["Second page"].waitForExistence(timeout: 10))
        app.buttons["Back"].tap()
        XCTAssertTrue(app.webViews.staticTexts["A calmer place to browse"].waitForExistence(timeout: 10))
        app.buttons["tabs-button"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 3))
        shot("english-tabs")
        app.buttons["Done"].tap()
        XCUIDevice.shared.orientation = .landscapeLeft
        let landscape = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            app.frame.width > app.frame.height
        }, object: app)
        XCTAssertEqual(XCTWaiter.wait(for: [landscape], timeout: 5), .completed)
        // Screen capture otherwise catches UIKit midway through its rotation animation.
        let settled = expectation(description: "Rotation animation settled")
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { settled.fulfill() }
        wait(for: [settled], timeout: 3)
        shot("english-page-landscape")
        XCUIDevice.shared.orientation = .portrait
    }

    func testArabicPrivateModeAndFailureRecovery() {
        let app = launch("ar", theme: "dark")
        shot("arabic-home-dark")
        app.buttons["page-menu"].tap()
        app.buttons["تبويب خاص جديد"].tap()
        XCTAssertTrue(app.staticTexts["تصفح خاص"].waitForExistence(timeout: 5))
        shot("arabic-private-home")
        enter("http://127.0.0.1:8765/disconnect", in: app)
        XCTAssertTrue(app.buttons["retry-load"].waitForExistence(timeout: 15))
        shot("arabic-load-error")
        enter("http://127.0.0.1:8765/page", in: app)
        XCTAssertTrue(app.webViews.staticTexts["A calmer place to browse"].waitForExistence(timeout: 15))
        shot("arabic-private-page")
    }
}
