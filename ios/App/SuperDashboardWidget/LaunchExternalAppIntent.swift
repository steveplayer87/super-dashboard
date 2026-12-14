import AppIntents
#if !WIDGET_EXTENSION
import UIKit
#endif

/// Runs from the containing app process so UIApplication can hand the URL to its owning app.
@available(iOS 17.0, *)
struct LaunchExternalAppIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "開啟應用程式"

    @Parameter(title: "目標網址")
    var urlString: String

    init() {}

    init(urlString: String) {
        self.urlString = urlString
    }

    func perform() async throws -> some IntentResult {
        guard let destination = URL(string: urlString),
              let scheme = destination.scheme?.lowercased(),
              ["https", "http", "x-safari-https", "googleapp", "spotify", "line", "comgooglemaps", "chatgpt", "mihome", "notion", "photos-redirect", "pikminbloom"].contains(scheme) else {
            return .result()
        }
        #if !WIDGET_EXTENSION
        await MainActor.run {
            UIApplication.shared.open(destination, options: [:], completionHandler: nil)
        }
        #endif
        return .result()
    }
}
