import AppIntents
#if !WIDGET_EXTENSION
import UIKit
#endif

/// Runs in the containing app process and waits for iOS to finish handing the URL to its owner.
@available(iOS 17.0, *)
struct LaunchExternalAppIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "開啟應用程式"
    static var openAppWhenRun: Bool = false

    @Parameter(title: "目標網址")
    var urlString: String

    init() {}

    init(urlString: String) {
        self.urlString = urlString
    }

    func perform() async throws -> some IntentResult {
        guard let destination = URL(string: urlString),
              let scheme = destination.scheme?.lowercased(),
              ["https", "http", "googleapp", "spotify", "line", "comgooglemaps", "chatgpt", "mihome", "notion", "photos-redirect", "pikminbloom", "calshow"].contains(scheme) else {
            throw LaunchExternalAppError.invalidDestination
        }
        #if !WIDGET_EXTENSION
        let didOpen = await UIApplication.shared.open(destination, options: [:])
        guard didOpen else { throw LaunchExternalAppError.openFailed(destination.absoluteString) }
        return .result()
        #else
        return .result()
        #endif
    }
}

private enum LaunchExternalAppError: LocalizedError {
    case invalidDestination
    case openFailed(String)

    var errorDescription: String? {
        switch self {
        case .invalidDestination:
            return "無效的 App 開啟網址。"
        case .openFailed(let url):
            return "iOS 無法開啟目標 App：\(url)"
        }
    }
}
