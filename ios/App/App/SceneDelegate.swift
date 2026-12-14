import UIKit
import SwiftUI
import Capacitor
import ActivityKit
import UserNotifications
import WebKit
import Photos
import PhotosUI
import Speech
import UniformTypeIdentifiers
import AVFoundation
import AVKit
import MapKit
import CoreLocation
import CoreImage
import CoreImage.CIFilterBuiltins
import ImageIO
import FileProvider
import LocalAuthentication
import AudioToolbox
import CoreMotion
import WidgetKit
import WatchConnectivity
import Security

// MARK: - Taoyuan Metro Live Activity Data Model
public struct TaoyuanMetroAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var currentStation: String
        public var nextStation: String
        public var destination: String
        public var progress: Double
        public var etaMinutes: Int
        public var fare: String
        public var statusText: String
        
        public init(currentStation: String, nextStation: String, destination: String, progress: Double, etaMinutes: Int, fare: String, statusText: String) {
            self.currentStation = currentStation
            self.nextStation = nextStation
            self.destination = destination
            self.progress = progress
            self.etaMinutes = etaMinutes
            self.fare = fare
            self.statusText = statusText
        }
    }

    public var lineName: String
    public var trainType: String
    
    public init(lineName: String, trainType: String) {
        self.lineName = lineName
        self.trainType = trainType
    }
}

// MARK: - Quick Copy Live Activity Data Model
/// 清理來自網頁的字串：重新以 UTF-16 解碼（落單代理字元會被換成 U+FFFD，避免原生 API 取得 NULL 字串而當機）、
/// 移除控制字元、限制長度、空字串時使用備用文字。
func cleanedString(_ s: String, max: Int, fallback: String = "") -> String {
    let rebuilt = String(decoding: Array(s.utf16), as: UTF16.self)
    let filtered = String(String.UnicodeScalarView(rebuilt.unicodeScalars.filter { $0.value >= 0x20 || $0 == "\n" }))
    let limited = String(filtered.prefix(max))
    return limited.isEmpty ? fallback : limited
}

public struct QuickCopyItemData: Codable, Hashable {
    public var id: String
    public var label: String
    public var text: String
    public var isLink: Bool
    
    public init(id: String, label: String, text: String, isLink: Bool = false) {
        self.id = id
        self.label = label
        self.text = text
        self.isLink = isLink
    }

    enum CodingKeys: String, CodingKey {
        case id, label, name, text, isLink
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.id = (try? container.decodeIfPresent(String.self, forKey: .id)) ?? UUID().uuidString
        let textVal = (try? container.decodeIfPresent(String.self, forKey: .text)) ?? ""
        self.text = textVal
        let lbl = (try? container.decodeIfPresent(String.self, forKey: .label))
        let nm = (try? container.decodeIfPresent(String.self, forKey: .name))
        self.label = lbl ?? nm ?? (textVal.isEmpty ? "項目" : String(textVal.prefix(12)))
        self.isLink = (try? container.decodeIfPresent(Bool.self, forKey: .isLink)) ?? false
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        try container.encode(label, forKey: .label)
        try container.encode(text, forKey: .text)
        try container.encode(isLink, forKey: .isLink)
    }
}


public struct LauncherItemData: Codable, Hashable {
    public var id: String
    public var label: String
    public var url: String
    public var iconAsset: String

    public init(id: String, label: String, url: String, iconAsset: String) {
        self.id = id
        self.label = label
        self.url = url
        self.iconAsset = iconAsset
    }
}

public struct QuickCopyAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var items: [QuickCopyItemData]
        public var lastCopiedText: String?
        public var updateTimestamp: Double
        public var mode: String?
        public var launcherItems: [LauncherItemData]?
        public var speechTranscript: String?
        public var speechIsListening: Bool?

        public init(
            items: [QuickCopyItemData],
            lastCopiedText: String? = nil,
            updateTimestamp: Double = Date().timeIntervalSince1970,
            mode: String? = nil,
            launcherItems: [LauncherItemData]? = nil,
            speechTranscript: String? = nil,
            speechIsListening: Bool? = nil
        ) {
            self.items = items
            self.lastCopiedText = lastCopiedText
            self.updateTimestamp = updateTimestamp
            self.mode = mode
            self.launcherItems = launcherItems
            self.speechTranscript = speechTranscript
            self.speechIsListening = speechIsListening
        }
    }

    public var title: String
    
    public init(title: String = "常用速貼庫") {
        self.title = title
    }
}

// MARK: - Live Activity 管理器 (桃園捷運搭乘即時動態)
@available(iOS 16.2, *)
class LiveActivityManager {
    static var currentActivity: Activity<TaoyuanMetroAttributes>?
    static var timer: Timer?
    static var startTime: Date?
    
    // 依據桃園捷運官方行車時刻：A12到A21全程約33分鐘(2000秒)，A12到A18約21分鐘(1260秒)
    // 模擬動態演示：將全程加速為動態循環演示(或真實時間演示)
    static var currentTripSeconds: Double = 900 // 初始在 A16-A17 之間，往 A18 高鐵桃園站前進
    
    static func startTaoyuanMetroActivity() {
        for activity in Activity<TaoyuanMetroAttributes>.activities {
            Task {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
        timer?.invalidate()
        startTime = Date()
        currentTripSeconds = 980 // 距離 A18(1260秒) 還剩約 4.6 分鐘，進度在 49%，指標絕不超前

        let attributes = TaoyuanMetroAttributes(
            lineName: "桃園捷運 機場線",
            trainType: "直達車 112"
        )
        
        let state = calculateMetroState(elapsedSeconds: currentTripSeconds)

        do {
            currentActivity = try Activity.request(
                attributes: attributes,
                content: .init(state: state, staleDate: nil)
            )
            print("[Metro] Started with state: progress=\(state.progress), next=\(state.nextStation)")
            expandMetroIsland()
            
            // 每 2.5 秒更新一次即時動態，使動態島與鎖屏保持流暢即時推進
            DispatchQueue.main.async {
                timer = Timer.scheduledTimer(withTimeInterval: 2.5, repeats: true) { _ in
                    updateMetroProgress()
                }
            }
        } catch {
            print("Failed to start Live Activity: \(error)")
        }
    }
    
    /// 退回主畫面後，以「帶提醒的更新」讓動態島自動展開數秒
    static func expandMetroIsland() {
        guard let activity = currentActivity else { return }
        IslandPresenter.leaveThenRun {
            let state = activity.content.state
            await activity.update(
                ActivityContent(state: state, staleDate: nil),
                alertConfiguration: AlertConfiguration(
                    title: "桃園捷運",
                    body: "已開始追蹤，下一站 \(state.nextStation)",
                    sound: .default
                )
            )
        }
    }

    static func updateMetroProgress() {
        guard let activity = currentActivity else { return }
        currentTripSeconds += 20 // 每次前進20秒里程
        if currentTripSeconds > 2100 {
            currentTripSeconds = 300 // 循環演示
        }
        let newState = calculateMetroState(elapsedSeconds: currentTripSeconds)
        Task {
            await activity.update(.init(state: newState, staleDate: nil))
        }
    }
    
    // 桃捷官方各站累積秒數 (A12出發: A12=0, A13=180s, A14a=420s, A15=600s, A16=780s, A17=960s, A18=1260s, A19=1380s, A20=1680s, A21=2000s)
    static func calculateMetroState(elapsedSeconds: Double) -> TaoyuanMetroAttributes.ContentState {
        let totalTrip: Double = 2000.0 // A12 到 A21
        let a18Arrival: Double = 1260.0 // A18抵達時間
        
        // 進度比例：A18固定在 63.0% (1260/2000)
        let rawProgress = min(max(elapsedSeconds / totalTrip, 0.05), 0.98)
        
        var nextSt = "A18 高鐵桃園站"
        var curSt = "A12 機場一航"
        var etaMin = 0
        var status = "行駛中"
        
        if elapsedSeconds < a18Arrival - 90 {
            // 還在領航站往高鐵桃園站途中
            curSt = "A17 領航"
            nextSt = "A18 高鐵桃園站"
            etaMin = max(1, Int((a18Arrival - elapsedSeconds) / 60))
            status = "準點行駛"
        } else if elapsedSeconds < a18Arrival {
            // 距離 A18 不到 90 秒
            curSt = "A17 領航"
            nextSt = "A18 高鐵桃園站"
            etaMin = 1
            status = "即將進站"
        } else if elapsedSeconds < a18Arrival + 35 {
            // 正停靠在 A18
            curSt = "A18 高鐵桃園"
            nextSt = "A19 體育園區"
            etaMin = 0
            status = "停靠站中"
        } else {
            // 已出發前往 A19 / A21
            curSt = "A18 高鐵桃園"
            nextSt = "A19 體育園區"
            etaMin = max(1, Int((1380 - elapsedSeconds) / 60))
            status = "往中壢延伸"
        }
        
        return TaoyuanMetroAttributes.ContentState(
            currentStation: curSt,
            nextStation: nextSt,
            destination: "A21 環北站",
            progress: rawProgress,
            etaMinutes: etaMin,
            fare: "NT$ 35",
            statusText: status
        )
    }

    static func stopActivity() {
        timer?.invalidate()
        timer = nil
        Task {
            for activity in Activity<TaoyuanMetroAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
    }
}
private enum DashboardAccessTokenKeychain {
    private static let service = "com.steveplayer87.superdashboard.dashboard-access"
    private static let account = "worker-access-token"

    static func save(_ token: String) -> Bool {
        guard !token.isEmpty else { return false }
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        let updateValues: [String: Any] = [kSecValueData as String: Data(token.utf8)]
        let update = SecItemUpdate(query as CFDictionary, updateValues as CFDictionary)
        if update == errSecSuccess { return true }
        if update != errSecItemNotFound { return false }
        var add = query
        add[kSecValueData as String] = Data(token.utf8)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(add as CFDictionary, nil) == errSecSuccess
    }

    static func load() -> String? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
}

// MARK: - QuickCopy Live Activity 管理器 (常用項目動態島)
@available(iOS 16.2, *)
class QuickCopyManager {
    static var currentActivity: Activity<QuickCopyAttributes>?

    static func startOrUpdateQuickCopy(items: [QuickCopyItemData]) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            NotificationManager.evaluateNotificationFeedback("請至 iPhone「設定 > Super Dashboard > 即時動態」開啟權限")
            return
        }

        // 清理所有已存在或過期的第二動態島，保證重新乾淨啟動
        for activity in Activity<QuickCopyAttributes>.activities {
            Task {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }

        var activeItems = items
        if activeItems.isEmpty {
            activeItems = [
                QuickCopyItemData(id: "c1", label: "三山羊長老", text: "三山羊長老", isLink: false),
                QuickCopyItemData(id: "c2", label: "我屁股好痛", text: "我屁股好痛", isLink: false),
                QuickCopyItemData(id: "c3", label: "9879-2456", text: "9879-2456", isLink: false)
            ]
        }
        let attributes = QuickCopyAttributes(title: "常用速貼庫")
        let contentState = QuickCopyAttributes.ContentState(
            items: Array(activeItems.prefix(10)),
            lastCopiedText: nil,
            updateTimestamp: Date().timeIntervalSince1970
        )

        do {
            currentActivity = try Activity.request(
                attributes: attributes,
                content: .init(state: contentState, staleDate: nil)
            )
            DispatchQueue.main.async {
                NotificationManager.evaluateNotificationFeedback("常用速貼動態島已開啟！")
                expandQuickCopyIsland()
            }
        } catch {
            DispatchQueue.main.async {
                NotificationManager.evaluateNotificationFeedback("啟動動態島失敗：\(error.localizedDescription)")
            }
        }
    }

    /// 啟動十格 App 快速啟動器；沿用同一種 Live Activity，避免與速貼動態島爭用版位。
    @MainActor
    static func startAppLauncher() async -> Bool {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            NotificationManager.evaluateNotificationFeedback("請先在 iPhone 設定中允許 Super Dashboard 的即時動態。")
            return false
        }

        for activity in Activity<QuickCopyAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }

        let items = [
            LauncherItemData(id: "gemini", label: "Gemini", url: "https://gemini.google.com/app", iconAsset: "AppLauncherGemini"),
            LauncherItemData(id: "safari", label: "Safari", url: "x-safari-https://www.apple.com", iconAsset: "AppLauncherSafari"),
            LauncherItemData(id: "spotify", label: "Spotify", url: "spotify://", iconAsset: "AppLauncherSpotify"),
            LauncherItemData(id: "line", label: "LINE", url: "line://", iconAsset: "AppLauncherLINE"),
            LauncherItemData(id: "maps", label: "Google 地圖", url: "comgooglemaps://", iconAsset: "AppLauncherMaps"),
            LauncherItemData(id: "chatgpt", label: "ChatGPT", url: "chatgpt://", iconAsset: "AppLauncherChatGPT"),
            LauncherItemData(id: "mihome", label: "米家", url: "mihome://", iconAsset: "AppLauncherMiHome"),
            LauncherItemData(id: "notion", label: "Notion", url: "notion://", iconAsset: "AppLauncherNotion"),
            LauncherItemData(id: "photos", label: "照片", url: "photos-redirect://", iconAsset: "AppLauncherPhotos"),
            LauncherItemData(id: "pikmin", label: "皮克敏", url: "com.nianticlabs.pikmin://", iconAsset: "AppLauncherPikmin")
        ]

        let attributes = QuickCopyAttributes(title: "App 快速啟動器")
        let state = QuickCopyAttributes.ContentState(
            items: [],
            lastCopiedText: nil,
            updateTimestamp: Date().timeIntervalSince1970,
            mode: "launcher",
            launcherItems: items
        )

        do {
            currentActivity = try Activity.request(
                attributes: attributes,
                content: ActivityContent(state: state, staleDate: nil)
            )
            NSLog("[AppLauncher] Live Activity started: %@", currentActivity?.id ?? "unknown")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                expandQuickCopyIsland()
            }
            return true
        } catch {
            NSLog("[AppLauncher] Live Activity start failed: %@", error.localizedDescription)
            NotificationManager.evaluateNotificationFeedback("啟動 App 快速啟動器失敗：\(error.localizedDescription)")
            return false
        }
    }

    @MainActor
    static func updateSpeechActivity(transcript: String, isListening: Bool) {
        let clipped = String(transcript.suffix(90))
        Task {
            if let activity = Activity<QuickCopyAttributes>.activities.first(where: { $0.content.state.mode == "speech" }) {
                var state = activity.content.state
                state.speechTranscript = clipped
                state.speechIsListening = isListening
                state.updateTimestamp = Date().timeIntervalSince1970
                await activity.update(ActivityContent(state: state, staleDate: nil))
                if !isListening {
                    try? await Task.sleep(nanoseconds: 12_000_000_000)
                    await activity.end(nil, dismissalPolicy: .after(Date().addingTimeInterval(1)))
                }
                return
            }
            guard isListening, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
            let state = QuickCopyAttributes.ContentState(items: [], updateTimestamp: Date().timeIntervalSince1970, mode: "speech", speechTranscript: clipped, speechIsListening: true)
            do {
                currentActivity = try Activity.request(attributes: QuickCopyAttributes(title: "語音助理"), content: ActivityContent(state: state, staleDate: nil))
            } catch {
                NSLog("[SpeechActivity] Unable to start Live Activity: %@", error.localizedDescription)
            }
        }
    }

    /// 退回主畫面後，以「帶提醒的更新」讓動態島自動展開數秒
    static func expandQuickCopyIsland() {
        guard let activity = currentActivity else { return }
        IslandPresenter.leaveThenRun {
            let state = activity.content.state
            await activity.update(
                ActivityContent(state: state, staleDate: nil),
                alertConfiguration: AlertConfiguration(
                    title: state.mode == "launcher" ? "App 快速啟動器" : "常用速貼",
                    body: state.mode == "launcher" ? "點選圖示即可開啟 App" : "點選項目即可複製",
                    sound: .default
                )
            )
        }
    }

    static func notifyItemCopied(text: String) {
        if let existing = Activity<QuickCopyAttributes>.activities.first {
            var updatedState = existing.content.state
            updatedState.lastCopiedText = text
            updatedState.updateTimestamp = Date().timeIntervalSince1970
            Task {
                await existing.update(
                    ActivityContent(state: updatedState, staleDate: nil),
                    alertConfiguration: nil
                )
            }
        }
    }
}

// MARK: - 原生真實 Face ID 生物辨識管理器
class BiometricManager {
    static func authenticate(reason: String = "驗證身分以使用卡片", completion: @escaping (Bool, String?) -> Void) {
        let context = LAContext()
        context.localizedCancelTitle = "取消"
        context.localizedFallbackTitle = "使用密碼"
        var error: NSError?

        if context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error) {
            context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason) { success, authError in
                DispatchQueue.main.async {
                    if success {
                        AudioServicesPlaySystemSound(1519) // 輕微成功觸覺震動
                        completion(true, nil)
                    } else {
                        AudioServicesPlaySystemSound(1521) // 錯誤震動
                        completion(false, authError?.localizedDescription ?? "Face ID 認證未通過")
                    }
                }
            }
        } else if context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) {
            context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, authError in
                DispatchQueue.main.async {
                    if success {
                        AudioServicesPlaySystemSound(1519)
                        completion(true, nil)
                    } else {
                        completion(false, authError?.localizedDescription ?? "密碼驗證未通過")
                    }
                }
            }
        } else {
            DispatchQueue.main.async {
                completion(false, error?.localizedDescription ?? "裝置未啟用 Face ID 或密碼保護")
            }
        }
    }
}

// MARK: - Notification Manager (完整支援自訂動作選項、圖片貼圖與文字即時回覆)
// MARK: - App 圖示切換（供網頁訊息與網址連結共用）
enum AppIconManager {
    /// name 為 nil / "" / "default" 時還原成主要圖示（AppIcon，也就是恐龍原廠圖示）
    static func apply(name: String?, completion: @escaping (Bool, String) -> Void) {
        let trimmed = name?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let target: String? = (trimmed.isEmpty || trimmed.lowercased() == "default") ? nil : trimmed
        DispatchQueue.main.async {
            guard UIApplication.shared.supportsAlternateIcons else {
                completion(false, "此裝置不支援更換 App 圖示")
                return
            }
            if UIApplication.shared.alternateIconName == target {
                completion(true, "目前已經是這個圖示")
                return
            }
            UIApplication.shared.setAlternateIconName(target) { err in
                DispatchQueue.main.async {
                    if let err = err {
                        print("[AppIcon] Error setting alternate icon: \(err.localizedDescription)")
                        completion(false, "切換失敗：\(err.localizedDescription)")
                    } else {
                        print("[AppIcon] Successfully set alternate icon to: \(String(describing: target))")
                        completion(true, "已切換 App 圖示")
                    }
                }
            }
        }
    }

    /// 把結果回報給網頁（window.onAppIconResult）
    static func report(success: Bool, message: String) {
        let escaped = message.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "'", with: "\\'")
        NotificationManager.evaluateJS("if(typeof window.onAppIconResult==='function') window.onAppIconResult(\(success), '\(escaped)');")
    }
}

class NotificationManager {

    // 全域待跳轉目標，解決冷啟動時 WebKit 還在加載導致 evaluateJS 丟失
    public static var pendingTarget: String? = nil

    public static func executeTargetJump(target: String) {
        pendingTarget = target
        let kw = (target == "WALLET_HOME") ? "" : target
        let js = "if(typeof window.navigateToWallet==='function'){ window.navigateToWallet('" + kw + "'); }"
        
        // 多階梯重試機制 (立即、0.2秒、0.5秒、1.0秒、2.0秒)，保證網頁任何生命週期均能成功收到
        evaluateJS(js)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { evaluateJS(js) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { evaluateJS(js) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { evaluateJS(js) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { evaluateJS(js) }
    }


    static func parseDelay(_ val: Any?) -> Double {
        if let num = val as? NSNumber {
            return num.doubleValue
        } else if let d = val as? Double {
            return d
        } else if let i = val as? Int {
            return Double(i)
        } else if let s = val as? String, let parsed = Double(s) {
            return parsed
        }
        return 0.0
    }

    // 當收到使用者的文字回覆時，即時派發系統反饋通知
    static func scheduleUpdateNotification(version: String) {
        let defaults = UserDefaults.standard
        let key = "sd-notified-update-version"
        guard defaults.string(forKey: key) != version else { return }
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional || settings.authorizationStatus == .ephemeral else { return }
            let content = UNMutableNotificationContent()
            content.title = "超級儀表板已更新至 \(version)"
            content.body = "相機與相片庫有更新，點擊品牌標題或關於版本可查看更新說明。"
            content.sound = .default
            if #available(iOS 15.0, *) { content.interruptionLevel = .active }
            let request = UNNotificationRequest(identifier: "superdashboard-update-\(version)", content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 2, repeats: false))
            center.add(request) { error in
                if error == nil { defaults.set(version, forKey: key) }
                else { NSLog("[UpdateNotice] schedule failed: %@", error!.localizedDescription) }
            }
        }
    }

    static func scheduleFeedbackNotification(replyText: String) {
        let center = UNUserNotificationCenter.current()
        let content = UNMutableNotificationContent()
        content.badge = NSNumber(value: UIApplication.shared.applicationIconBadgeNumber + 1)
        content.title = "阿鵝管家"
        content.subtitle = "已接收您的指令"
        content.body = "「收到您的回覆：『\(replyText)』！行程與備忘已為您同步記錄。」"
        content.sound = .default
        if #available(iOS 15.0, *) {
            content.interruptionLevel = .active
        }
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 1.0, repeats: false)
        let req = UNNotificationRequest(identifier: "reply_feedback_\(UUID().uuidString)", content: content, trigger: trigger)
        center.add(req, withCompletionHandler: nil)
    }

    static let cardCategoryIdentifier = "CARD_ACTION_CATEGORY"
    static let replyCategoryIdentifier = "MESSAGE_REPLY_CATEGORY"

    static func setupCategories() {
        let center = UNUserNotificationCenter.current()

        // 類型 1：長按展開選項（打開卡片、打開錢包、忽略）
        let openCardAction = UNNotificationAction(
            identifier: "ACTION_OPEN_CARD",
            title: "快速出示悠遊卡",
            options: [.foreground]
        )
        let openWalletAction = UNNotificationAction(
            identifier: "ACTION_OPEN_WALLET",
            title: "開啟超級錢包",
            options: [.foreground]
        )
        let dismissAction = UNNotificationAction(
            identifier: "ACTION_DISMISS",
            title: "✕ 忽略",
            options: [.destructive]
        )
        let cardCategory = UNNotificationCategory(
            identifier: cardCategoryIdentifier,
            actions: [openCardAction, openWalletAction, dismissAction],
            intentIdentifiers: [],
            options: [.customDismissAction]
        )

        // 類型 2：即時輸入回覆 (長按通知直接呼叫打字框)
        let replyAction = UNTextInputNotificationAction(
            identifier: "ACTION_REPLY",
            title: "輸入回覆",
            options: [],
            textInputButtonTitle: "傳送",
            textInputPlaceholder: "在此鍵入回覆阿鵝管家..."
        )
        let replyCategory = UNNotificationCategory(
            identifier: replyCategoryIdentifier,
            actions: [replyAction],
            intentIdentifiers: [],
            options: [.customDismissAction]
        )

        center.setNotificationCategories([cardCategory, replyCategory])
    }

    // MARK: - 通用互動通知引擎
    static func scheduleInteractive(_ payload: [String: Any]) {
        let center = UNUserNotificationCenter.current()
        let workflowID = payload["workflowId"] as? String ?? UUID().uuidString
        let title = payload["title"] as? String ?? "超級儀表板"
        let body = payload["body"] as? String ?? "有一項待處理事項"
        let categoryID = "DASHBOARD_" + UUID().uuidString.replacingOccurrences(of: "-", with: "")
        let rawActions = payload["actions"] as? [[String: Any]] ?? []
        var actions: [UNNotificationAction] = rawActions.prefix(3).compactMap { item in
            guard let id = item["id"] as? String, let label = item["title"] as? String else { return nil }
            return UNNotificationAction(identifier: "DASH_" + id, title: label, options: [.foreground])
        }
        if payload["allowsTextReply"] as? Bool == true {
            actions.append(UNTextInputNotificationAction(identifier: "DASH_TEXT_REPLY", title: "輸入回覆", options: [.foreground], textInputButtonTitle: "傳送", textInputPlaceholder: payload["replyPlaceholder"] as? String ?? "輸入回覆…"))
        }
        let category = UNNotificationCategory(identifier: categoryID, actions: actions, intentIdentifiers: [], options: [.customDismissAction])
        center.getNotificationCategories { existing in
            center.setNotificationCategories(existing.union([category]))
            let content = UNMutableNotificationContent()
        content.badge = NSNumber(value: UIApplication.shared.applicationIconBadgeNumber + 1)
            content.title = title; content.body = body; content.sound = .default; content.categoryIdentifier = categoryID
            var info: [String: Any] = ["workflowId": workflowID, "categoryId": categoryID]
            if let data = try? JSONSerialization.data(withJSONObject: payload), let json = String(data: data, encoding: .utf8) { info["dashboardPayload"] = json }
            content.userInfo = info
            let seconds = max(1, (payload["delay"] as? NSNumber)?.doubleValue ?? 1)
            center.add(UNNotificationRequest(identifier: "dashboard_" + workflowID, content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)))
        }
    }

    static func recordInteraction(_ response: UNNotificationResponse) {
        let info = response.notification.request.content.userInfo
        guard let workflowID = info["workflowId"] as? String else { return }
        var event: [String: Any] = ["id": UUID().uuidString, "workflowId": workflowID, "actionId": response.actionIdentifier, "timestamp": ISO8601DateFormatter().string(from: Date()), "status": "pending"]
        if let text = response as? UNTextInputNotificationResponse { event["text"] = text.userText }
        if let raw = info["dashboardPayload"] { event["payload"] = raw }
        let defaults = UserDefaults(suiteName: "group.com.steveplayer87.superdashboard")
        var queue = defaults?.array(forKey: "dashboardNotificationEvents") as? [[String: Any]] ?? []
        queue.append(event); defaults?.set(queue, forKey: "dashboardNotificationEvents")
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("com.steveplayer87.superdashboard.notification-event" as CFString), nil, nil, true)
    }

    // 檢查通知授權狀態並同步給前端診斷
    static func checkAndReportStatus() {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            print("[Notification] settings.authorizationStatus: \(settings.authorizationStatus.rawValue), alertSetting: \(settings.alertSetting.rawValue)")
            var statusStr = "unknown"
            var desc = ""
            switch settings.authorizationStatus {
            case .authorized:
                statusStr = "authorized"
                desc = "已允許通知 (橫幅狀態: \(settings.alertSetting == .enabled ? "開啟" : "關閉"))"
            case .denied:
                statusStr = "denied"
                desc = "系統權限遭拒，請至 iPhone 設定開啟"
            case .notDetermined:
                statusStr = "notDetermined"
                desc = "尚未請求權限"
            case .provisional:
                statusStr = "provisional"
                desc = "靜音通知模式"
            case .ephemeral:
                statusStr = "ephemeral"
                desc = "臨時授權"
            @unknown default:
                statusStr = "unknown"
                desc = "未知狀態"
            }
            DispatchQueue.main.async {
                evaluateJS("if(typeof window.updateNotificationStatus==='function') window.updateNotificationStatus('\(statusStr)', '\(desc)');")
            }
        }
    }

    // 前往系統設定
    static func openSystemSettings() {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString), UIApplication.shared.canOpenURL(url) {
                UIApplication.shared.open(url, options: [:], completionHandler: nil)
            }
        }
    }

    // 測試 1：長按選項卡片通知
    static func scheduleCardActionNotification(delay: Double = 0.0) {
        print("[Notification] scheduleCardActionNotification requested with delay: \(delay)")
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            let fireNotification = {
                let content = UNMutableNotificationContent()
        content.badge = NSNumber(value: UIApplication.shared.applicationIconBadgeNumber + 1)
                content.title = "場景自動感知 · 靠近高鐵桃園站"
                content.subtitle = "長按此通知可展開快速操作"
                content.body = "偵測到您在 桃園高鐵捷運閘門，請選擇快速操作："
                content.sound = .default
                if #available(iOS 15.0, *) {
                    content.interruptionLevel = .active
                    content.relevanceScore = 1.0
                }
                content.categoryIdentifier = cardCategoryIdentifier
                content.userInfo = ["url": "superdashboard://wallet?card=easycard"]

                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay > 0 ? delay : 1.0, repeats: false)
                let req = UNNotificationRequest(identifier: "card_action_\(UUID().uuidString)", content: content, trigger: trigger)

                center.add(req) { err in
                    print("[Notification] center.add completed for req: \(req.identifier), error: \(String(describing: err))")
                    DispatchQueue.main.async {
                        AudioServicesPlaySystemSound(1007) // 播放提示音響
                        if let err = err {
                            evaluateNotificationFeedback("排程失敗：\(err.localizedDescription)")
                        } else {
                            if delay > 0 {
                                evaluateNotificationFeedback("已排程 \(Int(delay)) 秒後發送！請現在按電源鍵鎖定螢幕或退回桌面觀看！")
                            } else {
                                evaluateNotificationFeedback("長按選項通知已發送！頂部將立即下彈橫幅")
                            }
                        }
                    }
                }
            }

            if settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional {
                fireNotification()
            } else if settings.authorizationStatus == .notDetermined {
                center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                    if granted {
                        fireNotification()
                    } else {
                        DispatchQueue.main.async {
                            evaluateNotificationFeedback("請在系統彈窗點選允許以接收通知")
                        }
                    }
                }
            } else {
                DispatchQueue.main.async {
                    evaluateNotificationFeedback("通知權限遭拒！請至 iPhone「設定 > Super Dashboard > 通知」開啟允許通知。")
                    checkAndReportStatus()
                }
            }
        }
    }

    // 測試 2：帶貼圖圖片 + 可回覆文字通知
    static func scheduleReplyWithStickerNotification(delay: Double = 0.0) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            let fireNotification = {
                let content = UNMutableNotificationContent()
        content.badge = NSNumber(value: UIApplication.shared.applicationIconBadgeNumber + 1)
                content.title = "阿鵝管家"
                content.subtitle = "傳送了一張貼圖給您"
                content.body = "「早安！今天的行程票卡與高鐵憑證已準備好，長按即可直接輸入文字回覆我喔！」"
                content.sound = .default
                if #available(iOS 15.0, *) {
                    content.interruptionLevel = .active
                    content.relevanceScore = 1.0
                }
                content.categoryIdentifier = replyCategoryIdentifier
                content.userInfo = ["type": "chat_reply"]

                if let attachment = createStickerAttachment() {
                    content.attachments = [attachment]
                }

                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay > 0 ? delay : 1.0, repeats: false)
                let req = UNNotificationRequest(identifier: "reply_sticker_\(UUID().uuidString)", content: content, trigger: trigger)

                center.add(req) { err in
                    DispatchQueue.main.async {
                        AudioServicesPlaySystemSound(1007)
                        if let err = err {
                            evaluateNotificationFeedback("排程失敗：\(err.localizedDescription)")
                        } else {
                            if delay > 0 {
                                evaluateNotificationFeedback("已排程 \(Int(delay)) 秒後發送！請現在按電源鍵鎖屏或退回桌面觀看！")
                            } else {
                                evaluateNotificationFeedback("貼圖回覆通知已發送！長按頂部通知條即可直接回覆輸入")
                            }
                        }
                    }
                }
            }

            if settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional {
                fireNotification()
            } else if settings.authorizationStatus == .notDetermined {
                center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                    if granted {
                        fireNotification()
                    }
                }
            } else {
                DispatchQueue.main.async {
                    evaluateNotificationFeedback("通知權限遭拒！請至 iPhone「設定 > Super Dashboard > 通知」開啟允許通知。")
                    checkAndReportStatus()
                }
            }
        }
    }

    private static func createStickerAttachment() -> UNNotificationAttachment? {
        let fileManager = FileManager.default
        let tempDir = fileManager.temporaryDirectory
        let stickerUrl = tempDir.appendingPathComponent("goose_sticker.jpg")

        var sourceUrl: URL? = nil
        let candidates = [
            Bundle.main.url(forResource: "goose_avatar", withExtension: "jpg"),
            Bundle.main.url(forResource: "public/assets/goose_avatar", withExtension: "jpg"),
            Bundle.main.bundleURL.appendingPathComponent("public/assets/goose_avatar.jpg"),
            Bundle.main.bundleURL.appendingPathComponent("assets/goose_avatar.jpg"),
            Bundle.main.bundleURL.appendingPathComponent("goose_avatar.jpg")
        ]
        for candidate in candidates {
            if let candidate = candidate, fileManager.fileExists(atPath: candidate.path) {
                sourceUrl = candidate
                break
            }
        }

        do {
            if let src = sourceUrl, fileManager.fileExists(atPath: src.path) {
                if fileManager.fileExists(atPath: stickerUrl.path) {
                    try? fileManager.removeItem(at: stickerUrl)
                }
                try fileManager.copyItem(at: src, to: stickerUrl)
            } else {
                let renderer = UIGraphicsImageRenderer(size: CGSize(width: 320, height: 320))
                let image = renderer.image { ctx in
                    let bounds = CGRect(x: 0, y: 0, width: 320, height: 320)
                    UIColor(red: 0.12, green: 0.16, blue: 0.22, alpha: 1.0).setFill()
                    ctx.fill(bounds)

                    let circle = UIBezierPath(ovalIn: CGRect(x: 30, y: 30, width: 260, height: 260))
                    UIColor(red: 0.83, green: 0.69, blue: 0.22, alpha: 0.25).setFill()
                    circle.fill()

                    let text = "阿鵝管家"
                    let paragraphStyle = NSMutableParagraphStyle()
                    paragraphStyle.alignment = .center
                    let attrs: [NSAttributedString.Key: Any] = [
                        .font: UIFont.systemFont(ofSize: 52, weight: .bold),
                        .foregroundColor: UIColor.white,
                        .paragraphStyle: paragraphStyle
                    ]
                    (text as NSString).draw(in: CGRect(x: 20, y: 80, width: 280, height: 180), withAttributes: attrs)
                }
                if let data = image.jpegData(compressionQuality: 0.9) {
                    try data.write(to: stickerUrl)
                }
            }

            return try UNNotificationAttachment(identifier: "goose_sticker_attachment", url: stickerUrl, options: nil)
        } catch {
            print("Failed to create sticker attachment: \(error)")
            return nil
        }
    }

    public static func evaluateNotificationFeedback(_ msg: String) {
        DispatchQueue.main.async {
            let escaped = msg.replacingOccurrences(of: "'", with: "\\'").replacingOccurrences(of: "\n", with: " ")
            evaluateJS("if(typeof showToast==='function') showToast('\(escaped)');")
        }
    }

    public static func evaluateJS(_ js: String) {
        DispatchQueue.main.async {
            for scene in UIApplication.shared.connectedScenes {
                if let winScene = scene as? UIWindowScene {
                    for win in winScene.windows {
                        if let bridgeVC = win.rootViewController as? CAPBridgeViewController {
                            bridgeVC.webView?.evaluateJavaScript(js, completionHandler: nil)
                        } else if let mainVC = win.rootViewController as? MainViewController {
                            mainVC.webView?.evaluateJavaScript(js, completionHandler: nil)
                        }
                    }
                }
            }
        }
    }
}

// MARK: - 自訂 Bridge ViewController (支援 JavaScript MessageHandler、URL Scheme 與原生 Face ID)
class MainViewController: CAPBridgeViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, PHPickerViewControllerDelegate {
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersStatusBarHidden: Bool { false }
    override var canBecomeFirstResponder: Bool { true }
    private let shakeMotionManager = CMMotionManager()
    private var lastSensitiveShakeAt: TimeInterval = 0
    private var shakeAboveThreshold = false
    private var lastWebContentRecoveryAt: TimeInterval = 0
    private let nativeSpeechEngine = AVAudioEngine()
    private var nativeSpeechRequest: SFSpeechAudioBufferRecognitionRequest?
    private var nativeSpeechTask: SFSpeechRecognitionTask?
    private var nativeSpeechRecognizer = SFSpeechRecognizer(locale: Locale(identifier: "zh-TW"))
    private var nativeSpeechActive = false
    private var nativePhotoVaultStore: NativePhotoVaultStore?
    private var nativePhotoVaultHost: UIHostingController<NativePhotoVaultView>?
    private var nativePhotoVaultFloatingBall: UIButton?
    private var nativePhotoVaultBallDidDrag = false

    private func startSensitiveShakeDetection() {
        guard shakeMotionManager.isAccelerometerAvailable, !shakeMotionManager.isAccelerometerActive else { return }
        shakeMotionManager.accelerometerUpdateInterval = 0.05
        shakeMotionManager.startAccelerometerUpdates(to: .main) { [weak self] data, _ in
            guard let self, let a = data?.acceleration,
                  UserDefaults.standard.bool(forKey: "shakeReturnsToMore") else { return }
            let magnitude = sqrt(a.x * a.x + a.y * a.y + a.z * a.z)
            let now = ProcessInfo.processInfo.systemUptime
            // 比 UIKit 預設搖晃辨識更靈敏；一次連續晃動只觸發一次，避免連續跳頁。
            if magnitude > 1.8 && !self.shakeAboveThreshold && now - self.lastSensitiveShakeAt > 1.2 {
                self.shakeAboveThreshold = true
                self.lastSensitiveShakeAt = now
                self.webView?.evaluateJavaScript("if(typeof window.switchPage==='function'){window.switchPage('more');if(typeof window.showMoreSubView==='function')window.showMoreSubView('hub');}", completionHandler: nil)
            } else if magnitude < 1.3 {
                self.shakeAboveThreshold = false
            }
        }
    }

    override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        guard motion == .motionShake,
              UserDefaults.standard.bool(forKey: "shakeReturnsToMore") else { return }
        let now = ProcessInfo.processInfo.systemUptime
        guard now - lastSensitiveShakeAt > 1.2 else { return }
        lastSensitiveShakeAt = now
        webView?.evaluateJavaScript("if(typeof window.switchPage==='function'){window.switchPage('more');if(typeof window.showMoreSubView==='function')window.showMoreSubView('hub');}", completionHandler: nil)
    }
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        setupDelegatesAndHandlers()
        hideFormAccessoryBar()
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        setupDelegatesAndHandlers()
        hideFormAccessoryBar()
        // 鍵盤即將出現時再確認一次（網頁內容檢視可能是之後才建立的）
        NotificationCenter.default.addObserver(forName: UIResponder.keyboardWillShowNotification, object: nil, queue: .main) { [weak self] _ in
            self?.hideFormAccessoryBar()
        }
    }

    /// 隱藏鍵盤上方的「上一個／下一個／完成」表單工具列：
    /// 讓 WKWebView 的內容檢視改用一個「沒有 inputAccessoryView」的子類別。
    func hideFormAccessoryBar() {
        guard let content = webView?.scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }) else { return }
        let baseName = String(describing: type(of: content))
        if baseName.hasSuffix("_NoAccessory") { return }
        let subclassName = baseName + "_NoAccessory"
        var subclass: AnyClass? = NSClassFromString(subclassName)
        if subclass == nil {
            guard let base = object_getClass(content),
                  let created = objc_allocateClassPair(base, subclassName, 0) else { return }
            let block: @convention(block) (AnyObject) -> AnyObject? = { _ in nil }
            class_addMethod(created, #selector(getter: UIResponder.inputAccessoryView), imp_implementationWithBlock(block), "@@:")
            objc_registerClassPair(created)
            subclass = created
        }
        if let subclass = subclass {
            object_setClass(content, subclass)
            content.reloadInputViews()
        }
    }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        (UIApplication.shared.connectedScenes.first?.delegate as? SceneDelegate)?.drainDashboardNotificationEvents()
        // WebView 完成載入且資料初始化後，由原生端主動要求同步，避免 JS 啟動時序漏掉。
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
            webView.evaluateJavaScript("(function(){ if(typeof window.syncKeyboardQuickCopy==='function'){ var n=window.syncKeyboardQuickCopy(); console.log('[QuickCopy] native didFinish sync:', n); return n; } return -1; })()", completionHandler: { result, error in
                if let error = error { NSLog("[QuickCopy] didFinish sync JS error: %@", error.localizedDescription) }
                else { NSLog("[QuickCopy] didFinish sync requested: %@", String(describing: result)) }
            })
        }
        if let target = NotificationManager.pendingTarget {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                if target == "WALLET_LAST" {
                    let js = "if(typeof window.navigateToWallet==='function'){ window.navigateToWallet(); setTimeout(function(){ var cards = (typeof visibleCards==='function')?visibleCards():state.cards; if(typeof window.goToCard==='function') window.goToCard(cards.length - 1); }, 350); }"
                    NotificationManager.evaluateJS(js)
                } else if target == "MORE_PAGE" {
                    NotificationManager.evaluateJS("if(typeof window.switchTab==='function') window.switchTab('more');")
                } else if target == "WALLET_ADDCARD" {
                    let js = "if(typeof window.navigateToWallet==='function'){ window.navigateToWallet(); setTimeout(function(){ if(typeof window.openAddModal==='function') window.openAddModal('card'); }, 300); }"
                    NotificationManager.evaluateJS(js)
                } else {
                    NotificationManager.executeTargetJump(target: target)
                }
                NotificationManager.pendingTarget = nil
            }
        }
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if nativePhotoVaultHost != nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
                self?.webView?.evaluateJavaScript("if(window.PhotoVault&&window.PhotoVault.syncNativeGallery)window.PhotoVault.syncNativeGallery();", completionHandler: nil)
            }
        }
        becomeFirstResponder()
        setupDelegatesAndHandlers()
        if let transcript = UserDefaults.standard.string(forKey: "nativeSpeechLatestTranscript"), !transcript.isEmpty {
            let isFinal = UserDefaults.standard.bool(forKey: "nativeSpeechLatestIsFinal")
            let payload = (try? JSONSerialization.data(withJSONObject: ["text": transcript, "isFinal": isFinal])) ?? Data("{}".utf8)
            let json = String(data: payload, encoding: .utf8) ?? "{}"
            webView?.evaluateJavaScript("if(window.onNativeSpeechResult){var r=\(json);window.onNativeSpeechResult(r.text,r.isFinal,null);}")
        }
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--photo-vault-native") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in
                self?.webView?.evaluateJavaScript("if(window.switchPage)window.switchPage('photos');")
            }
        }
        #endif
        if ProcessInfo.processInfo.arguments.contains("--photo-stress") {
            UIApplication.shared.isIdleTimerDisabled = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 18.0) { [weak self] in
                guard let self else { return }
                self.webView?.evaluateJavaScript("if(typeof window.__runPhotoVaultStressTest==='function'){window.__runPhotoVaultStressTest();'triggered'}else{'PhotoVault test function missing'}") { result, error in
                    if let error { NSLog("[PhotoStress] trigger failed: %@", error.localizedDescription) }
                    else { NSLog("[PhotoStress] trigger: %@", String(describing: result)) }
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            self?.webView?.evaluateJavaScript("(function(){if(typeof window.syncKeyboardQuickCopy==='function')return window.syncKeyboardQuickCopy();return -1;})()") { result, error in
                if let error { NSLog("[QuickCopy] foreground sync failed: %@", error.localizedDescription) }
                else { NSLog("[QuickCopy] foreground sync requested: %@", String(describing: result)) }
            }
        }
        NotificationManager.checkAndReportStatus()
        startSensitiveShakeDetection()
        NotificationManager.scheduleUpdateNotification(version: "v33")
    }

    private func evaluateSpeechJS(_ script: String) {
        webView?.evaluateJavaScript(script, completionHandler: nil)
    }

    // MARK: - Apple 原生語音辨識（不經 OpenAI API）
    func startNativeSpeechRecognition() {
        guard !nativeSpeechActive else { return }
        guard let recognizer = nativeSpeechRecognizer, recognizer.isAvailable else {
            evaluateSpeechJS("if(window.onNativeSpeechResult)window.onNativeSpeechResult('',true,'Apple 語音辨識目前不可用');")
            return
        }
        SFSpeechRecognizer.requestAuthorization { [weak self] status in
            guard let self else { return }
            guard status == .authorized else {
                DispatchQueue.main.async { self.evaluateSpeechJS("if(window.onNativeSpeechResult)window.onNativeSpeechResult('',true,'尚未允許語音辨識權限');") }
                return
            }
            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                DispatchQueue.main.async {
                    guard granted else {
                        self.evaluateSpeechJS("if(window.onNativeSpeechResult)window.onNativeSpeechResult('',true,'尚未允許麥克風權限');")
                        return
                    }
                    self.beginNativeSpeechSession(recognizer: recognizer)
                }
            }
        }
    }

    private func beginNativeSpeechSession(recognizer: SFSpeechRecognizer) {
        stopNativeSpeechRecognition()
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetooth, .duckOthers])
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            let request = SFSpeechAudioBufferRecognitionRequest()
            request.shouldReportPartialResults = true
            request.contextualStrings = ["主頁", "資料庫", "相片庫", "超級儀表板", "阿鵝", "中壢", "桃園", "捷運", "台鐵", "高鐵", "行事曆", "提醒", "想法", "虛擬房間"]
            if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
            nativeSpeechRequest = request
            let input = nativeSpeechEngine.inputNode
            let format = input.outputFormat(forBus: 0)
            input.removeTap(onBus: 0)
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in request.append(buffer) }
            nativeSpeechEngine.prepare()
            try nativeSpeechEngine.start()
            nativeSpeechActive = true
            evaluateSpeechJS("if(window.onNativeSpeechStarted)window.onNativeSpeechStarted();")
            nativeSpeechTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
                guard let self else { return }
                if let result {
                    let text = result.bestTranscription.formattedString
                    UserDefaults.standard.set(text, forKey: "nativeSpeechLatestTranscript")
                    UserDefaults.standard.set(result.isFinal, forKey: "nativeSpeechLatestIsFinal")
                    let payload = (try? JSONSerialization.data(withJSONObject: ["text": text, "isFinal": result.isFinal])) ?? Data("{}".utf8)
                    let json = String(data: payload, encoding: .utf8) ?? "{}"
                    DispatchQueue.main.async { self.evaluateSpeechJS("if(window.onNativeSpeechResult){var r=\(json);window.onNativeSpeechResult(r.text, r.isFinal, null);}") }
                    if result.isFinal { self.stopNativeSpeechRecognition() }
                }
                if let error {
                    let message = error.localizedDescription
                    let payload = (try? JSONSerialization.data(withJSONObject: ["message": message])) ?? Data("{}".utf8)
                    let json = String(data: payload, encoding: .utf8) ?? "{}"
                    DispatchQueue.main.async { self.evaluateSpeechJS("if(window.onNativeSpeechResult){var e=\(json);window.onNativeSpeechResult('',true,e.message);}") }
                    self.stopNativeSpeechRecognition()
                }
            }
        } catch {
            nativeSpeechActive = false
            let message = error.localizedDescription
            let payload = (try? JSONSerialization.data(withJSONObject: ["message": message])) ?? Data("{}".utf8)
            let json = String(data: payload, encoding: .utf8) ?? "{}"
            evaluateSpeechJS("if(window.onNativeSpeechResult){var e=\(json);window.onNativeSpeechResult('',true,e.message);}")
            stopNativeSpeechRecognition()
        }
    }

    func stopNativeSpeechRecognition() {
        if nativeSpeechEngine.isRunning { nativeSpeechEngine.stop() }
        nativeSpeechEngine.inputNode.removeTap(onBus: 0)
        nativeSpeechRequest?.endAudio()
        nativeSpeechTask?.cancel()
        nativeSpeechRequest = nil
        nativeSpeechTask = nil
        nativeSpeechActive = false
        let isBackground = UIApplication.shared.applicationState == .background
        if !isBackground {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        evaluateSpeechJS("if(window.onNativeSpeechStopped)window.onNativeSpeechStopped();")
    }

    private func setupDelegatesAndHandlers() {
        guard let wv = self.webView else { return }
        wv.navigationDelegate = self
        wv.uiDelegate = self
        hideKeyboardNavigationAccessory(in: wv)

        let ucc = wv.configuration.userContentController
        let handlers = [
            "startLiveActivity",
            "updateQuickCopyActivity",
            "scheduleSceneNotification",
            "scheduleCardActionNotification",
            "scheduleReplyNotification",
            "openSystemSettings",
            "checkNotificationStatus",
            "authenticateFaceID",
            "syncDynamicShortcuts",
            "syncSuperShortcutOptions",
            "saveImageToPhotos",
            "performHaptic",
            "openExternalUrl",
            "superdashboard",
            "keyboardSettings",
            "spotifyRemote"
        ]
        handlers.forEach { ucc.removeScriptMessageHandler(forName: $0) }
        handlers.forEach { ucc.add(self, name: $0) }
    }

    // 隱藏 WKWebView 輸入時系統自動加入的「上一欄／下一欄／完成」輔助按鈕。
    // 使用 UIKit 公開的 UITextInputAssistantItem，不更動鍵盤本體或文字輸入行為。
    private func hideKeyboardNavigationAccessory(in webView: WKWebView) {
        func visit(_ view: UIView) {
            if NSStringFromClass(type(of: view)).contains("WKContentView") {
                let assistant = (view as UIResponder).inputAssistantItem
                assistant.leadingBarButtonGroups = []
                assistant.trailingBarButtonGroups = []
                assistant.allowsHidingShortcuts = false
            }
            view.subviews.forEach { visit($0) }
        }
        visit(webView)
    }

    // 核心攔截：當 JavaScript 導航或請求 superdashboard:// 時轉發給 handleDeepLink；捷徑 shortcuts:// 與外部連結以系統 Safari 開啟
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url {
            let scheme = url.scheme?.lowercased() ?? ""
            if scheme == "superdashboard" {
                decisionHandler(.cancel)
                DispatchQueue.main.async {
                    (UIApplication.shared.connectedScenes.first?.delegate as? SceneDelegate)?.handleDeepLink(url: url)
                }
                return
            }
            // 捷徑 shortcuts:// 或電話、信箱
            if scheme == "shortcuts" || scheme == "itms-apps" || scheme == "tel" || scheme == "mailto" || scheme == "sms" {
                decisionHandler(.cancel)
                DispatchQueue.main.async {
                    UIApplication.shared.open(url, options: [:], completionHandler: nil)
                }
                return
            }
            // 外部 HTTP/HTTPS 連結點擊時以系統 Safari 開啟，保證連結點擊必有反應
            if navigationAction.navigationType == .linkActivated || navigationAction.targetFrame == nil {
                if scheme == "http" || scheme == "https" {
                    if let host = url.host, host != "localhost" && host != "127.0.0.1" {
                        decisionHandler(.cancel)
                        DispatchQueue.main.async {
                            UIApplication.shared.open(url, options: [:], completionHandler: nil)
                        }
                        return
                    }
                }
            }
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: "超級儀表板", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "確定", style: .destructive) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: "超級儀表板", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "好", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    // 備援通道：攔截 window.prompt("superdashboard:...")
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        if prompt.hasPrefix("superdashboard:") {
            let command = String(prompt.dropFirst("superdashboard:".count))
            DispatchQueue.main.async {
                if let url = URL(string: "superdashboard://" + command) {
                    (UIApplication.shared.connectedScenes.first?.delegate as? SceneDelegate)?.handleDeepLink(url: url)
                }
            }
            completionHandler("OK")
            return
        }
        completionHandler(defaultText)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "spotifyRemote" {
            let body = message.body as? [String: Any] ?? [:]
            let action = body["action"] as? String ?? "status"
            SpotifyRemoteManager.shared.handleJSAction(action, webView: self.webView)
            return
        }
        if message.name == "performHaptic" {
            DispatchQueue.main.async {
                let generator = UINotificationFeedbackGenerator()
                generator.notificationOccurred(.success)
            }
            return
        }
        if message.name == "keyboardSettings" {
            let groupID = "group.com.steveplayer87.superdashboard"
            let shared = UserDefaults(suiteName: groupID)
            let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupID)
            let body = message.body as? [String: Any] ?? [:]
            let action = body["action"] as? String ?? "stats"
            if action == "setEmojiBar" {
                shared?.set(body["enabled"] as? Bool ?? true, forKey: "keyboardEmojiBarEnabled")
                shared?.synchronize()
            } else if action == "clear", let kind = body["kind"] as? String {
                if kind == "clipboard" {
                    let historyData = shared?.data(forKey: "keyboardClipboardHistory")
                    if let container, let data = historyData,
                       let items = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] {
                        for item in items { if let file = item["imageFile"] as? String { try? FileManager.default.removeItem(at: container.appendingPathComponent(file)) } }
                    }
                    shared?.removeObject(forKey: "keyboardClipboardHistory")
                } else if kind == "emoji" {
                    shared?.removeObject(forKey: "keyboardRecentEmojis")
                    if let container { try? FileManager.default.removeItem(at: container.appendingPathComponent("keyboardRecentEmojis.json")) }
                }
                shared?.synchronize()
                self.webView?.evaluateJavaScript("if(typeof showToast==='function')showToast('鍵盤資料已清除');", completionHandler: nil)
            } else {
                let counts = shared?.dictionary(forKey: "keyboardRecentEmojis") as? [String: Int] ?? [:]
                let enabled = shared?.object(forKey: "keyboardEmojiBarEnabled") as? Bool ?? true
                if let data = try? JSONSerialization.data(withJSONObject: counts), let json = String(data: data, encoding: .utf8) {
                    self.webView?.evaluateJavaScript("window.__keyboardEmojiCounts = \(json); var t=document.getElementById('keyboardEmojiBarToggle'); if(t)t.checked=\(enabled ? "true" : "false"); if(typeof window.refreshSuperKeyboardStats==='function')window.refreshSuperKeyboardStats();", completionHandler: nil)
                }
            }
            return
        }

        if message.name == "superdashboard" {
            if let body = message.body as? [String: Any], let action = body["action"] as? String {
                if action.lowercased() == "sync-keyboard-quick-copy" {
                    let groupID = "group.com.steveplayer87.superdashboard"
                    let shared = UserDefaults(suiteName: groupID)
                    shared?.set("收到同步訊息，正在解析資料", forKey: "keyboardQuickCopyDiagnostic")
                    shared?.set(Date().timeIntervalSince1970, forKey: "keyboardQuickCopyDiagnosticAt")
                    shared?.synchronize()
                    NSLog("[QuickCopy] message received; params type: %@", String(describing: type(of: body["params"] ?? NSNull())))
                }
                handleUnifiedAction(action: action, params: body["params"])
            } else {
                let shared = UserDefaults(suiteName: "group.com.steveplayer87.superdashboard")
                shared?.set("收到訊息但格式不符", forKey: "keyboardQuickCopyDiagnostic")
                shared?.synchronize()
            }
            return
        }

        if message.name == "startLiveActivity" {
            handleUnifiedAction(action: "start-mrt", params: nil)
        } else if message.name == "updateQuickCopyActivity" {
            handleUnifiedAction(action: "sync-quick-copy", params: message.body)
        } else if message.name == "scheduleSceneNotification" || message.name == "scheduleCardActionNotification" {
            let delay = (message.body as? [String: Any])?["delay"] as? Double ?? 0.0
            NotificationManager.scheduleCardActionNotification(delay: delay)
        } else if message.name == "scheduleReplyNotification" {
            let delay = (message.body as? [String: Any])?["delay"] as? Double ?? 0.0
            NotificationManager.scheduleReplyWithStickerNotification(delay: delay)
        } else if message.name == "openSystemSettings" {
            NotificationManager.openSystemSettings()
        } else if message.name == "checkNotificationStatus" {
            NotificationManager.checkAndReportStatus()
        } else if message.name == "openExternalUrl" {
            if let body = message.body as? [String: Any], let urlStr = body["url"] as? String, let url = URL(string: urlStr) {
                DispatchQueue.main.async {
                    UIApplication.shared.open(url, options: [:], completionHandler: nil)
                }
            }
        } else if message.name == "authenticateFaceID" {
            handleUnifiedAction(action: "auth-faceid", params: nil)
        } else if message.name == "syncDynamicShortcuts" {
            if let rawList = message.body as? [[String: Any]] {
                let items = rawList.map { dict -> QuickCopyItemData in
                    let id = cleanedString(dict["id"] as? String ?? "", max: 80, fallback: UUID().uuidString)
                    let text = cleanedString(dict["text"] as? String ?? "", max: 2000)
                    let label = cleanedString(dict["label"] as? String ?? dict["name"] as? String ?? "", max: 40, fallback: text.isEmpty ? "項目" : String(text.prefix(12)))
                    let isLink = dict["isLink"] as? Bool ?? false
                    return QuickCopyItemData(id: id, label: label, text: text, isLink: isLink)
                }
                if let sceneDelegate = UIApplication.shared.connectedScenes.first?.delegate as? SceneDelegate {
                    sceneDelegate.updateDynamicQuickActions(items: items)
                }
            }
        } else if message.name == "syncSuperShortcutOptions" {
            let selected = message.body as? String ?? "openDashboard"
            let allOptions = ["openDashboard", "openWallet", "showTransitCard", "copyTopItem", "addQuickText", "startMetroLiveActivity", "openWardrobe", "startVoiceAssistant"]
            if let defaults = UserDefaults(suiteName: "group.com.steveplayer87.superdashboard") {
                defaults.set(selected, forKey: "superShortcutSelectedOption")
                allOptions.forEach { key in
                    defaults.set(key == selected, forKey: "superShortcutEnabled_\(key)")
                }
                defaults.synchronize()
            }
        } else if message.name == "saveImageToPhotos" {
            if let base64Str = message.body as? String {
                saveBase64ToPhotos(base64Str)
            }
        }
    }

    private func sendPhotoMediaPayload(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(
                "if(typeof window.onNativePhotoMediaLoaded==='function')window.onNativePhotoMediaLoaded(\(json));",
                completionHandler: nil
            )
        }
    }

    private func handleUnifiedAction(action: String, params: Any?) {
        let act = action.lowercased()
        if act == "start-app-launcher" {
            if #available(iOS 16.2, *) { Task { _ = await QuickCopyManager.startAppLauncher() } }
            return
        }
        if act == "consume-pending-voice-assistant" {
            let shouldStart = UserDefaults.standard.bool(forKey: "superdashboard.startVoiceAssistantOnLaunch")
            if shouldStart {
                UserDefaults.standard.set(false, forKey: "superdashboard.startVoiceAssistantOnLaunch")
                webView?.evaluateJavaScript("if(window.startSuperBoardVoiceAssistant)window.startSuperBoardVoiceAssistant();", completionHandler: nil)
            }
            return
        }
        if act == "store-dashboard-access-token", let dict = params as? [String: Any], let token = dict["token"] as? String {
            let saved = DashboardAccessTokenKeychain.save(token)
            webView?.evaluateJavaScript("if(window.onDashboardAccessTokenSaved)window.onDashboardAccessTokenSaved(\(saved ? "true" : "false"));", completionHandler: nil)
            return
        }
        if act == "get-dashboard-access-token" {
            let token = DashboardAccessTokenKeychain.load() ?? ""
            if let data = try? JSONSerialization.data(withJSONObject: ["token": token]), let json = String(data: data, encoding: .utf8) {
                webView?.evaluateJavaScript("if(window.onDashboardAccessToken)window.onDashboardAccessToken(\(json).token);", completionHandler: nil)
            }
            return
        }
        if act == "update-speech-live-activity", let dict = params as? [String: Any] {
            if #available(iOS 16.2, *) {
                QuickCopyManager.updateSpeechActivity(transcript: dict["transcript"] as? String ?? "", isListening: dict["listening"] as? Bool ?? true)
            }
            return
        }
        if act == "save-cwa-weather", let dict = params as? [String: Any] {
            let shared = UserDefaults(suiteName: "group.com.steveplayer87.superdashboard")
            shared?.set(String(describing: dict["temperature"] ?? "--"), forKey: "cwaTemperature")
            shared?.set(dict["weather"] as? String ?? "多雲", forKey: "cwaWeather")
            shared?.set(dict["rainProbability"] as? Int ?? 0, forKey: "cwaRainProbability")
            shared?.set(dict["updatedAt"] as? Double ?? Date().timeIntervalSince1970, forKey: "cwaUpdatedAt")
            shared?.synchronize()
            WidgetCenter.shared.reloadTimelines(ofKind: "WeatherLockScreenWidget")
            return
        }
        if act == "sync-wallet-watch", let dict = params as? [String: Any] {
            let cards = dict["cards"] as? [[String: String]] ?? []
            WatchSyncManager.shared.send(cards: cards)
            return
        }
        if act == "save-home-widget-profiles", let dict = params as? [String: Any],
           let incoming = dict["profiles"] as? [[String: Any]],
           let shared = UserDefaults(suiteName: "group.com.steveplayer87.superdashboard"),
           let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.steveplayer87.superdashboard") {
            let mediaDirectory = container.appendingPathComponent("WidgetMedia", isDirectory: true)
            do {
                try FileManager.default.createDirectory(at: mediaDirectory, withIntermediateDirectories: true)
                var savedProfiles: [[String: Any]] = []
                for var profile in incoming {
                    let rawImages = profile["images"] as? [String] ?? []
                    var filenames: [String] = []
                    for raw in rawImages {
                        let payload = raw.components(separatedBy: ",").last ?? raw
                        guard let data = Data(base64Encoded: payload), data.count <= 8 * 1024 * 1024 else { continue }
                        let filename = UUID().uuidString + ".jpg"
                        try data.write(to: mediaDirectory.appendingPathComponent(filename), options: .atomic)
                        filenames.append(filename)
                    }
                    profile.removeValue(forKey: "images")
                    profile["imageFiles"] = filenames
                    savedProfiles.append(profile)
                }
                let retained = Set(savedProfiles.flatMap { $0["imageFiles"] as? [String] ?? [] })
                let oldProfiles = shared.array(forKey: "showcaseProfiles") as? [[String: Any]] ?? []
                let oldFiles = Set(oldProfiles.flatMap { $0["imageFiles"] as? [String] ?? [] })
                shared.set(savedProfiles, forKey: "showcaseProfiles")
                shared.synchronize()
                for filename in oldFiles.subtracting(retained) {
                    try? FileManager.default.removeItem(at: mediaDirectory.appendingPathComponent(filename))
                }
                WidgetCenter.shared.reloadTimelines(ofKind: "SuperDashboardShowcaseWidget")
            } catch {
                NSLog("[ShowcaseWidget] Failed to save profiles: %@", error.localizedDescription)
            }
            return
        }
        if act == "save-home-widget", let dict = params as? [String: Any] {
            let shared = UserDefaults(suiteName: "group.com.steveplayer87.superdashboard")
            shared?.set(dict["slogan"] as? String ?? "", forKey: "homeWidgetSlogan")
            shared?.set(dict["image"] as? String ?? "", forKey: "homeWidgetImage")
            shared?.synchronize()
            WidgetCenter.shared.reloadTimelines(ofKind: "SuperDashboardShowcaseWidget")
            return
        }
        if act == "open-wardrobe" || act == "openwardrobe" {
            DispatchQueue.main.async { [weak self] in
                self?.presentWardrobeMiniApp()
            }
            return
        }
        if act == "present-photo-picker" || act == "request-photo-library-access" || act == "request-photo-library-assets" {
            presentSystemPhotoPicker()
            return
        }
        if act == "present-native-camera" {
            presentNativePhotoVaultCamera()
            return
        }
        if act == "open-native-photo-vault", let dict = params as? [String: Any] {
            showNativePhotoVault(payload: dict)
            return
        }
        if act == "update-native-photo-vault", let dict = params as? [String: Any] {
            updateNativePhotoVault(payload: dict)
            return
        }
        if act == "close-native-photo-vault" {
            hideNativePhotoVault()
            return
        }
        if act == "set-shake-return" {
            let enabled = (params as? [String: Any])?["enabled"] as? Bool ?? false
            UserDefaults.standard.set(enabled, forKey: "shakeReturnsToMore")
            return
        }
        if act == "get-install-expiry-deadline" {
            UNUserNotificationCenter.current().getPendingNotificationRequests { [weak self] requests in
                let stored = UserDefaults.standard.double(forKey: "superdashboard.install-expiry-deadline")
                let hasPending = requests.contains(where: { $0.identifier == "superdashboard.install-expiry-6-5-days" })
                let deadline = stored > 0 ? stored : (hasPending ? 0 : 0)
                DispatchQueue.main.async {
                    self?.webView?.evaluateJavaScript("if(typeof window.onInstallExpiryDeadline==='function')window.onInstallExpiryDeadline(\(deadline), \(hasPending));", completionHandler: nil)
                }
            }
            return
        }
        if act == "load-photo-media", let dict = params as? [String: Any] {
            let requestID = dict["requestId"] as? String ?? ""
            let fileName = dict["fileName"] as? String ?? ""
            let liveVideoFileName = dict["liveVideoFileName"] as? String ?? ""
            var payload: [String: Any] = ["requestId": requestID]
            guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SceneDelegate.sharedGroupID) else {
                payload["error"] = "file_storage_unavailable"
                sendPhotoMediaPayload(payload)
                return
            }
            let folder = container.appendingPathComponent("SuperDashboardFiles", isDirectory: true)
            func safeFileURL(_ rawName: String) -> URL? {
                guard !rawName.isEmpty else { return nil }
                let safeName = URL(fileURLWithPath: rawName).lastPathComponent
                guard safeName == rawName else { return nil }
                return folder.appendingPathComponent(safeName)
            }
            do {
                if let fileURL = safeFileURL(fileName) {
                    let data = try Data(contentsOf: fileURL, options: .mappedIfSafe)
                    let ext = fileURL.pathExtension.lowercased()
                    if ["mov", "mp4", "m4v"].contains(ext) {
                        payload["videoUrl"] = "data:video/quicktime;base64,\(data.base64EncodedString())"
                    } else {
                        let imageData = UIImage(data: data)?.jpegData(compressionQuality: 0.94) ?? data
                        payload["dataUrl"] = "data:image/jpeg;base64,\(imageData.base64EncodedString())"
                    }
                }
                if let movieURL = safeFileURL(liveVideoFileName) {
                    let movieData = try Data(contentsOf: movieURL, options: .mappedIfSafe)
                    payload["liveVideoUrl"] = "data:video/quicktime;base64,\(movieData.base64EncodedString())"
                }
            } catch {
                payload["error"] = error.localizedDescription
            }
            sendPhotoMediaPayload(payload)
            return
        }
        if act == "delete-photo-media", let dict = params as? [String: Any],
           let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SceneDelegate.sharedGroupID) {
            let folder = container.appendingPathComponent("SuperDashboardFiles", isDirectory: true)
            for rawName in [dict["fileName"] as? String, dict["liveVideoFileName"] as? String].compactMap({ $0 }) where !rawName.isEmpty {
                let safeName = URL(fileURLWithPath: rawName).lastPathComponent
                guard safeName == rawName else { continue }
                try? FileManager.default.removeItem(at: folder.appendingPathComponent(safeName))
            }
            return
        }
        if act == "store-file-provider-photo", let dict = params as? [String: Any],
           let dataURL = dict["dataUrl"] as? String, let filename = dict["filename"] as? String {
            let payload = dataURL.components(separatedBy: ",").last ?? dataURL
            let domain = NSFileProviderDomain(identifier: NSFileProviderDomainIdentifier("superdashboard.photos"), displayName: "超級儀表板", pathRelativeToDocumentStorage: "SuperDashboardFiles")
            if let data = Data(base64Encoded: payload),
               let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SceneDelegate.sharedGroupID) {
                let folder = container.appendingPathComponent("SuperDashboardFiles", isDirectory: true)
                try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let manager = NSFileProviderManager(for: domain)
                let safeName = URL(fileURLWithPath: filename).lastPathComponent
                do {
                    try data.write(to: folder.appendingPathComponent(safeName), options: .atomic)
                    manager?.signalEnumerator(for: .rootContainer) { error in
                        if let error { NSLog("[FileProvider] refresh after write: %@", error.localizedDescription) }
                    }
                } catch { NSLog("[FileProvider] write failed: %@", error.localizedDescription) }
            }
            return
        }
        if act == "copy-to-clipboard" {
            let dict = params as? [String: Any]
            let text = dict?["text"] as? String ?? ""
            guard !text.isEmpty else { return }
            DispatchQueue.main.async {
                UIPasteboard.general.string = text
                self.webView?.evaluateJavaScript("if(typeof showToast==='function') showToast('已複製到系統剪貼簿');", completionHandler: nil)
            }
            return
        }
        if act == "auth-faceid" || act == "authfaceid" {
            BiometricManager.authenticate(reason: "驗證身分以使用卡片") { [weak self] success, err in
                if success {
                    self?.webView?.evaluateJavaScript("if(typeof window.onFaceIDSuccess==='function') window.onFaceIDSuccess();", completionHandler: nil)
                } else {
                    let msg = (err ?? "驗證未通過").replacingOccurrences(of: "'", with: "\'")
                    self?.webView?.evaluateJavaScript("if(typeof window.onFaceIDFailure==='function') window.onFaceIDFailure('\(msg)');", completionHandler: nil)
                }
            }
            return
        }

        if act == "start-mrt" || act == "startmrt" {
            if #available(iOS 16.2, *) {
                LiveActivityManager.startTaoyuanMetroActivity()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                    // Suspend removed
                }
            }
            return
        }

        if act == "sync-keyboard-quick-copy" {
            guard let dict = params as? [String: Any],
                  let raw = dict["items"] as? [[String: Any]] else {
                NSLog("[QuickCopy] rejected sync: invalid payload")
                return
            }
            let keyboardItems: [[String: String]] = raw.compactMap { item in
                guard let text = item["text"] as? String, !text.isEmpty else { return nil }
                return ["id": item["id"] as? String ?? UUID().uuidString,
                        "label": item["label"] as? String ?? item["name"] as? String ?? String(text.prefix(24)),
                        "text": text,
                        "category": item["category"] as? String ?? "未分類",
                        "type": item["type"] as? String ?? (text.hasPrefix("data:image") ? "image" : "text")]
            }
            let groupID = "group.com.steveplayer87.superdashboard"
            guard let shared = UserDefaults(suiteName: groupID),
                  let data = try? JSONSerialization.data(withJSONObject: keyboardItems) else {
                NSLog("[QuickCopy] failed to access App Group or encode items")
                return
            }

            // UserDefaults Data is the canonical keyboard source; file is legacy compatibility only.
            shared.set(data, forKey: "keyboardQuickCopyItems")
            shared.set(keyboardItems.count, forKey: "keyboardQuickCopyCount")
            shared.set(Date().timeIntervalSince1970, forKey: "keyboardQuickCopyUpdatedAt")
            shared.set("已同步：\(keyboardItems.count) 筆", forKey: "keyboardQuickCopyDiagnostic")
            shared.set(Date().timeIntervalSince1970, forKey: "keyboardQuickCopyDiagnosticAt")
            shared.synchronize()

            if let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupID) {
                do {
                    try data.write(to: container.appendingPathComponent("keyboardQuick_copy.json"), options: .atomic)
                } catch {
                    NSLog("[QuickCopy] legacy file mirror failed: %@", error.localizedDescription)
                }
            }
            NSLog("[QuickCopy] shared UserDefaults updated: %d items", keyboardItems.count)
            return
        }

        if act == "sync-quick-copy" || act == "syncquickcopy" {
            if #available(iOS 16.2, *) {
                var list: [QuickCopyItemData] = []
                var rawList: [[String: Any]] = []
                if let arr = params as? [[String: Any]] {
                    rawList = arr
                } else if let dict = params as? [String: Any], let arr = dict["items"] as? [[String: Any]] {
                    rawList = arr
                }
                list = rawList.map { dict in
                    let id = cleanedString(dict["id"] as? String ?? "", max: 80, fallback: UUID().uuidString)
                    let text = cleanedString(dict["text"] as? String ?? "", max: 2000)
                    let label = cleanedString(dict["label"] as? String ?? dict["name"] as? String ?? "", max: 40, fallback: text.isEmpty ? "項目" : String(text.prefix(12)))
                    let isLink = dict["isLink"] as? Bool ?? false
                    return QuickCopyItemData(id: id, label: label, text: text, isLink: isLink)
                }
                QuickCopyManager.startOrUpdateQuickCopy(items: list)
            }
            return
        }

        if act == "suspend" || act == "suspend-app" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                // Suspend removed
            }
            return
        }

        if act == "schedule-interactive-notification", let payload = params as? [String: Any] {
            NotificationManager.scheduleInteractive(payload)
            return
        }

        if act == "schedule-card-action" {
            let delay = NotificationManager.parseDelay((params as? [String: Any])?["delay"])
            NotificationManager.scheduleCardActionNotification(delay: delay)
            return
        }

        if act == "schedule-reply-notification" {
            let delay = NotificationManager.parseDelay((params as? [String: Any])?["delay"])
            NotificationManager.scheduleReplyWithStickerNotification(delay: delay)
            return
        }

        if act == "set-app-icon" || act == "setappicon" {
            let name = (params as? [String: Any])?["name"] as? String
            AppIconManager.apply(name: name) { success, message in
                AppIconManager.report(success: success, message: message)
            }
            return
        }

        if act == "open-settings" {
            NotificationManager.openSystemSettings()
            return
        }

        if act == "check-status" || act == "checknotificationstatus" {
            NotificationManager.checkAndReportStatus()
            return
        }
    }

    private func saveBase64ToPhotos(_ str: String) {
        let cleanStr = str.components(separatedBy: ",").last ?? str
        if let data = Data(base64Encoded: cleanStr), let image = UIImage(data: data) {
            UIImageWriteToSavedPhotosAlbum(image, self, #selector(imageSaved(_:didFinishSavingWithError:contextInfo:)), nil)
        } else {
            self.webView?.evaluateJavaScript("if(typeof showToast==='function') showToast('圖片格式解析失敗');", completionHandler: nil)
        }
    }

    @objc func imageSaved(_ image: UIImage, didFinishSavingWithError error: Error?, contextInfo: UnsafeRawPointer) {
        DispatchQueue.main.async {
            if let error = error {
                self.webView?.evaluateJavaScript("if(typeof showToast==='function') showToast('儲存至照片失敗：\(error.localizedDescription)');", completionHandler: nil)
            } else {
                self.webView?.evaluateJavaScript("if(typeof showToast==='function') showToast('已成功儲存圖片至系統照片！');", completionHandler: nil)
            }
        }
    }


    private func presentNativePhotoVaultCamera() {
        guard presentedViewController == nil else { return }
        guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SceneDelegate.sharedGroupID) else {
            webView?.evaluateJavaScript("if(typeof showToast==='function')showToast('無法開啟相片庫儲存空間');", completionHandler: nil)
            return
        }
        let folder = container.appendingPathComponent("SuperDashboardFiles", isDirectory: true)
        do { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }
        catch {
            webView?.evaluateJavaScript("if(typeof showToast==='function')showToast('無法建立相片儲存資料夾');", completionHandler: nil)
            return
        }
        let camera = DashboardCameraViewController(destinationFolder: folder, onOpenGallery: { [weak self] in
            self?.webView?.evaluateJavaScript("if(window.PhotoVault&&window.PhotoVault.openLatestCapture)window.PhotoVault.openLatestCapture();")
        }) { [weak self] record in
            guard let self, let record,
                  let data = try? JSONSerialization.data(withJSONObject: ["items": [record]]),
                  let json = String(data: data, encoding: .utf8) else { return }
            let domain = NSFileProviderDomain(identifier: NSFileProviderDomainIdentifier("superdashboard.photos"), displayName: "超級儀表板", pathRelativeToDocumentStorage: "SuperDashboardFiles")
            NSFileProviderManager(for: domain)?.signalEnumerator(for: .rootContainer) { error in
                if let error { NSLog("[FileProvider] camera capture refresh: %@", error.localizedDescription) }
            }
            self.webView?.evaluateJavaScript("if(typeof window.onNativePhotoAssets==='function')window.onNativePhotoAssets(\(json),false,0,true);")
        }
        camera.modalPresentationStyle = .fullScreen
        present(camera, animated: true)
    }

    // 使用 Apple 原生 PHPicker；先取得可選的 Photos 讀取授權，才能用 assetIdentifier 還原 Live Photo 配對資源。
    private func presentSystemPhotoPicker() {
        guard presentedViewController == nil else { return }
        if PHPhotoLibrary.authorizationStatus(for: .readWrite) == .notDetermined {
            PHPhotoLibrary.requestAuthorization(for: .readWrite) { [weak self] _ in
                DispatchQueue.main.async { self?.presentSystemPhotoPickerController() }
            }
            return
        }
        presentSystemPhotoPickerController()
    }

    private func presentSystemPhotoPickerController() {
        guard presentedViewController == nil else { return }
        var config = PHPickerConfiguration(photoLibrary: .shared())
        config.filter = .any(of: [.images, .videos, .livePhotos])
        config.selectionLimit = 0
        config.preferredAssetRepresentationMode = .current
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = self
        present(picker, animated: true)
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard !results.isEmpty else { return }
        let group = DispatchGroup()
        let lock = NSLock()
        var records = [[String: Any]]()
        let domain = NSFileProviderDomain(identifier: NSFileProviderDomainIdentifier("superdashboard.photos"), displayName: "超級儀表板", pathRelativeToDocumentStorage: "SuperDashboardFiles")
        let manager = NSFileProviderManager(for: domain)
        let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SceneDelegate.sharedGroupID)?.appendingPathComponent("SuperDashboardFiles", isDirectory: true)
        if let folder { try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }

        for (index, result) in results.enumerated() {
            let provider = result.itemProvider
            let id = "picker-\(UUID().uuidString)"
            // Live Photo 必須由 assetIdentifier 找回 PHAsset，才能取得原始照片與配對 MOV。
            let photoStatus = PHPhotoLibrary.authorizationStatus(for: .readWrite)
            let selectedAsset: PHAsset? = {
                guard (photoStatus == .authorized || photoStatus == .limited), let assetID = result.assetIdentifier else { return nil }
                return PHAsset.fetchAssets(withLocalIdentifiers: [assetID], options: nil).firstObject
            }()
            NSLog("[PhotoVaultImport] selection=%d assetID=%@ status=%@ types=%@ resolved=%@ live=%@", index, result.assetIdentifier ?? "nil", String(describing: photoStatus), provider.registeredTypeIdentifiers.joined(separator: ","), selectedAsset == nil ? "false" : "true", selectedAsset?.mediaSubtypes.contains(.photoLive) == true ? "true" : "false")
            if let asset = selectedAsset, asset.mediaSubtypes.contains(.photoLive), let folder {
                group.enter()
                let resources = PHAssetResource.assetResources(for: asset)
                let photoResource = resources.first(where: { [.photo, .fullSizePhoto, .alternatePhoto].contains($0.type) })
                let pairedVideo = resources.first(where: { [.pairedVideo, .fullSizePairedVideo].contains($0.type) })
                guard let photoResource else {
                    NSLog("[PhotoVaultImport] Live Photo still resource missing: %@", asset.localIdentifier)
                    group.leave()
                    continue
                }
                let originalName = photoResource.originalFilename
                let ext = URL(fileURLWithPath: originalName).pathExtension.isEmpty
                    ? "heic"
                    : URL(fileURLWithPath: originalName).pathExtension
                let name = "Live-\(index + 1)-\(UUID().uuidString.prefix(8)).\(ext)"
                let destination = folder.appendingPathComponent(name)
                let photoOptions = PHAssetResourceRequestOptions()
                photoOptions.isNetworkAccessAllowed = true
                PHAssetResourceManager.default().writeData(for: photoResource, toFile: destination, options: photoOptions) { photoError in
                    guard photoError == nil,
                          let source = CGImageSourceCreateWithURL(destination as CFURL, nil),
                          let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                            kCGImageSourceCreateThumbnailFromImageAlways: true,
                            kCGImageSourceThumbnailMaxPixelSize: 720,
                            kCGImageSourceCreateThumbnailWithTransform: true
                          ] as CFDictionary) else {
                        NSLog("[PhotoVaultImport] Live Photo original write/thumbnail failed: %@", photoError?.localizedDescription ?? "unknown")
                        group.leave()
                        return
                    }
                    let thumb = UIImage(cgImage: thumbnail).jpegData(compressionQuality: 0.72) ?? Data()
                    guard !thumb.isEmpty else { group.leave(); return }

                    let finishImport: (String?) -> Void = { movieName in
                        let fileSize = (try? FileManager.default.attributesOfItem(atPath: destination.path)[.size] as? NSNumber)?.intValue ?? 0
                        let record: [String: Any] = [
                            "id": id, "filename": name, "mediaType": "image", "isLive": movieName != nil,
                            "nativeFileName": name, "thumbnailUrl": "data:image/jpeg;base64,\(thumb.base64EncodedString())",
                            "liveVideoFilename": movieName ?? "", "size": fileSize,
                            "width": asset.pixelWidth, "height": asset.pixelHeight,
                            "createdAt": (asset.creationDate ?? Date()).timeIntervalSince1970 * 1000,
                            "location": asset.location.map { String(format: "%.5f, %.5f", $0.coordinate.latitude, $0.coordinate.longitude) } ?? "",
                            "album": "全部相片", "originalAssetIdentifier": asset.localIdentifier
                        ]
                        lock.lock(); records.append(record); lock.unlock()
                        if movieName == nil { NSLog("[PhotoVaultImport] imported still image without paired video: %@", asset.localIdentifier) }
                        group.leave()
                    }
                    guard let pairedVideo else { finishImport(nil); return }
                    let movieName = name.replacingOccurrences(of: ".\(ext)", with: "-paired.mov")
                    let movieURL = folder.appendingPathComponent(movieName)
                    let movieOptions = PHAssetResourceRequestOptions()
                    movieOptions.isNetworkAccessAllowed = true
                    PHAssetResourceManager.default().writeData(for: pairedVideo, toFile: movieURL, options: movieOptions) { movieError in
                        guard movieError == nil, FileManager.default.fileExists(atPath: movieURL.path) else {
                            NSLog("[PhotoVaultImport] Live Photo paired video write failed: %@", movieError?.localizedDescription ?? "unknown")
                            finishImport(nil)
                            return
                        }
                        finishImport(movieName)
                    }
                }
            } else if let imageType = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .image) == true }) {
                // 不把原始高解析度 UIImage 載入記憶體；直接處理暫存檔，縮圖限制 720px。
                group.enter()
                provider.loadFileRepresentation(forTypeIdentifier: imageType) { url, _ in
                    defer { group.leave() }
                    guard let url, let folder else { return }
                    let ext = url.pathExtension.isEmpty ? "jpg" : url.pathExtension
                    let name = "Photo-\(index + 1)-\(UUID().uuidString.prefix(8)).\(ext)"
                    let destination = folder.appendingPathComponent(name)
                    do { try FileManager.default.copyItem(at: url, to: destination) } catch { return }
                    guard let source = CGImageSourceCreateWithURL(destination as CFURL, nil),
                          let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
                          let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                            kCGImageSourceCreateThumbnailFromImageAlways: true,
                            kCGImageSourceThumbnailMaxPixelSize: 720,
                            kCGImageSourceCreateThumbnailWithTransform: true
                          ] as CFDictionary) else { return }
                    let thumb = UIImage(cgImage: thumbnail).jpegData(compressionQuality: 0.72) ?? Data()
                    guard !thumb.isEmpty else { return }
                    let width = (properties[kCGImagePropertyPixelWidth] as? NSNumber)?.intValue ?? thumbnail.width
                    let height = (properties[kCGImagePropertyPixelHeight] as? NSNumber)?.intValue ?? thumbnail.height
                    let fileSize = (try? FileManager.default.attributesOfItem(atPath: destination.path)[.size] as? NSNumber)?.intValue ?? 0
                    let gps = properties[kCGImagePropertyGPSDictionary] as? [CFString: Any]
                    let gpsLat = (gps?[kCGImagePropertyGPSLatitude] as? NSNumber)?.doubleValue
                    let gpsLon = (gps?[kCGImagePropertyGPSLongitude] as? NSNumber)?.doubleValue
                    let gpsLatRef = gps?[kCGImagePropertyGPSLatitudeRef] as? String
                    let gpsLonRef = gps?[kCGImagePropertyGPSLongitudeRef] as? String
                    let exifLocation = (gpsLat != nil && gpsLon != nil) ? String(format: "%.5f, %.5f", gpsLat! * (gpsLatRef == "S" ? -1 : 1), gpsLon! * (gpsLonRef == "W" ? -1 : 1)) : ""
                    let location = selectedAsset?.location.map { String(format: "%.5f, %.5f", $0.coordinate.latitude, $0.coordinate.longitude) } ?? exifLocation
                    let record: [String: Any] = ["id": id, "filename": name, "mediaType": "image", "isLive": false, "nativeFileName": name, "thumbnailUrl": "data:image/jpeg;base64,\(thumb.base64EncodedString())", "size": fileSize, "width": width, "height": height, "createdAt": (selectedAsset?.creationDate ?? Date()).timeIntervalSince1970 * 1000, "location": location, "album": "全部相片", "originalAssetIdentifier": selectedAsset?.localIdentifier ?? ""]
                    lock.lock(); records.append(record); lock.unlock()
                }
            } else if let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .movie) == true }) {
                group.enter()
                provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
                    defer { group.leave() }
                    guard let url else { return }
                    let name = "Video-\(index + 1)-\(UUID().uuidString.prefix(8)).mov"
                    var preview = Data()
                    let destination = folder?.appendingPathComponent(name)
                    if let destination { try? FileManager.default.copyItem(at: url, to: destination) }
                    let asset = AVURLAsset(url: url)
                    let seconds=CMTimeGetSeconds(asset.duration)
                    let durationText=seconds.isFinite ? String(format:"%02d:%02d",Int(seconds)/60,Int(seconds)%60) : ""
                    let isoLocation=asset.metadata.compactMap{$0.stringValue}.first(where:{$0.range(of:"[+-]\\d{2,3}\\.\\d+[+-]\\d{2,3}\\.\\d+",options:.regularExpression) != nil})
                    var quickTimeLocation=""
                    if let isoLocation, let regex=try? NSRegularExpression(pattern:"([+-]\\d{2,3}\\.\\d+)([+-]\\d{2,3}\\.\\d+)"), let match=regex.firstMatch(in:isoLocation,range:NSRange(isoLocation.startIndex...,in:isoLocation)), let latRange=Range(match.range(at:1),in:isoLocation), let lonRange=Range(match.range(at:2),in:isoLocation), let lat=Double(isoLocation[latRange]), let lon=Double(isoLocation[lonRange]) { quickTimeLocation=String(format:"%.5f, %.5f",lat,lon) }
                    let importLocation=selectedAsset?.location.map{String(format:"%.5f, %.5f",$0.coordinate.latitude,$0.coordinate.longitude)} ?? quickTimeLocation
                    let generator = AVAssetImageGenerator(asset: asset); generator.appliesPreferredTrackTransform = true
                    if let cg = try? generator.copyCGImage(at: .zero, actualTime: nil) { preview = UIImage(cgImage: cg).jpegData(compressionQuality: 0.72) ?? Data() }
                    let record: [String: Any] = ["id": id, "filename": name, "mediaType": "video", "isLive": false, "nativeFileName": name, "thumbnailUrl": "data:image/jpeg;base64,\(preview.base64EncodedString())", "duration": durationText, "size": (try? FileManager.default.attributesOfItem(atPath: destination?.path ?? "")[.size] as? NSNumber)?.intValue ?? 0, "createdAt": (selectedAsset?.creationDate ?? Date()).timeIntervalSince1970 * 1000, "location": importLocation, "album": "全部相片", "originalAssetIdentifier": selectedAsset?.localIdentifier ?? ""]
                    lock.lock(); records.append(record); lock.unlock()
                }
            }
        }
        group.notify(queue: .main) { [weak self] in
            if let manager { manager.signalEnumerator(for: .rootContainer) { _ in } }
            // 分批送入 WebView，避免一次建立超大的 JSON/Base64 字串造成記憶體尖峰。
            let chunks = stride(from: 0, to: records.count, by: 3).map { start in
                Array(records[start..<min(start + 3, records.count)])
            }
            guard !chunks.isEmpty else {
                NSLog("[PhotoVaultImport] picker returned %d selections but produced zero importable records", results.count)
                self?.webView?.evaluateJavaScript("if(typeof window.onNativePhotoAssets==='function')window.onNativePhotoAssets({items:[],error:'no_importable_assets',selectedCount:\(results.count)},false,0,true);", completionHandler: nil)
                return
            }
            func deliver(_ index: Int) {
                guard index < chunks.count else {
                    self?.offerOriginalPhotoDeletion(for: results.compactMap(\.assetIdentifier))
                    return
                }
                guard let data = try? JSONSerialization.data(withJSONObject: ["items": chunks[index]]),
                      let json = String(data: data, encoding: .utf8) else { return }
                self?.webView?.evaluateJavaScript("if(typeof window.onNativePhotoAssets==='function')window.onNativePhotoAssets(\(json),false,0,\(index == chunks.count - 1));") { _, _ in
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) { deliver(index + 1) }
                }
            }
            deliver(0)
        }
    }

    private func nativePhotoVaultItems(from raw: [[String: Any]]) -> [NativePhotoVaultItem] {
        raw.compactMap { value in
            guard let id = value["id"] as? String else { return nil }
            let encoded = (value["thumbnailBase64"] as? String) ?? ""
            let data = Data(base64Encoded: encoded) ?? Data()
            return NativePhotoVaultItem(
                id: id,
                filename: value["filename"] as? String ?? "照片",
                thumbnailData: data,
                nativeFileName: value["nativeFileName"] as? String ?? "",
                liveVideoFilename: value["liveVideoFilename"] as? String ?? "",
                mediaType: value["mediaType"] as? String ?? "image",
                isLive: value["isLive"] as? Bool ?? false,
                isFavorite: value["isFavorite"] as? Bool ?? false,
                createdAt: value["createdAt"] as? Double ?? 0,
                location: value["location"] as? String ?? "",
                width: value["width"] as? Int ?? 0,
                height: value["height"] as? Int ?? 0,
                fileSize: value["size"] as? Int64 ?? 0,
                duration: value["duration"] as? String ?? "",
                album: value["album"] as? String ?? ""
            )
        }
    }

    private func showNativePhotoVault(payload: [String: Any]) {
        guard let webView else { return }
        let rawItems = payload["items"] as? [[String: Any]] ?? []
        let items = nativePhotoVaultItems(from: rawItems)
        let rectData = payload["rect"] as? [String: Any] ?? [:]
        let x = CGFloat(rectData["left"] as? Double ?? 0)
        let y = CGFloat(rectData["top"] as? Double ?? 0)
        let width = CGFloat(rectData["width"] as? Double ?? webView.bounds.width)
        let height = CGFloat(rectData["height"] as? Double ?? webView.bounds.height)
        let frame = CGRect(x: x, y: y, width: max(1, width), height: max(1, height))

        if let store = nativePhotoVaultStore, let host = nativePhotoVaultHost {
            store.items = items
            store.albums = payload["albums"] as? [String] ?? store.albums
            host.view.frame = frame
            webView.bringSubviewToFront(host.view)
            updateNativePhotoVaultFloatingBall(payload["floatingRect"] as? [String: Any])
            return
        }

        let albums = payload["albums"] as? [String] ?? ["全部相片", "喜好項目", "工作紀錄", "專案相片", "單據憑證"]
        let store = NativePhotoVaultStore(items: items, albums: albums)
        nativePhotoVaultStore = store
        let host = UIHostingController(rootView: NativePhotoVaultView(
            store: store,
            onImport: { [weak self] in self?.webView?.evaluateJavaScript("if(window.PhotoVault)window.PhotoVault.requestImportMedia();", completionHandler: nil) },
            onCamera: { [weak self] in self?.webView?.evaluateJavaScript("if(window.PhotoVault)window.PhotoVault.requestNativeCamera();", completionHandler: nil) },
            onLoadMore: { [weak self] in self?.webView?.evaluateJavaScript("if(window.PhotoVault)window.PhotoVault.loadNativeMore();", completionHandler: nil) },
            onCreateAlbum: { [weak self] in self?.webView?.evaluateJavaScript("if(window.PhotoVault)window.PhotoVault.promptNewAlbum();", completionHandler: nil) },
            onDeleteAlbum: { [weak self] name in
                guard let data = try? JSONSerialization.data(withJSONObject: name), let json = String(data: data, encoding: .utf8) else { return }
                self?.webView?.evaluateJavaScript("if(window.PhotoVault)window.PhotoVault.deleteAlbum(\(json));", completionHandler: nil)
            },
            onAssignAlbum: { [weak self] itemID, album in
                guard let data = try? JSONSerialization.data(withJSONObject: [itemID, album]), let json = String(data: data, encoding: .utf8) else { return }
                self?.webView?.evaluateJavaScript("if(window.PhotoVault)window.PhotoVault.assignAlbum(\(json)[0],\(json)[1]);", completionHandler: nil)
            },
            onClose: { [weak self] in self?.hideNativePhotoVault() }
        ))
        nativePhotoVaultHost = host
        addChild(host)
        host.view.frame = frame
        host.view.backgroundColor = UIColor(red: 0.08, green: 0.075, blue: 0.065, alpha: 1)
        host.view.insetsLayoutMarginsFromSafeArea = false
        host.additionalSafeAreaInsets = .zero
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.addSubview(host.view)
        host.didMove(toParent: self)
        webView.bringSubviewToFront(host.view)
        updateNativePhotoVaultFloatingBall(payload["floatingRect"] as? [String: Any])
    }

    private func updateNativePhotoVaultFloatingBall(_ rectData: [String: Any]?) {
        guard let webView else { return }
        if nativePhotoVaultFloatingBall == nil {
            let button = UIButton(type: .custom)
            button.backgroundColor = UIColor(red: 0.075, green: 0.065, blue: 0.05, alpha: 0.98)
            button.layer.cornerRadius = 28
            button.layer.borderWidth = 2
            button.layer.borderColor = UIColor(red: 0.88, green: 0.62, blue: 0.18, alpha: 1).cgColor
            button.layer.shadowColor = UIColor.black.cgColor
            button.layer.shadowOpacity = 0.65
            button.layer.shadowRadius = 9
            button.layer.shadowOffset = CGSize(width: 0, height: 4)
            button.setImage(makeNativeDinoBallImage(), for: .normal)
            button.tintColor = UIColor(red: 0.25, green: 0.66, blue: 0.64, alpha: 1)
            button.imageView?.contentMode = .scaleAspectFit
            button.configuration = .plain()
            button.configuration?.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 10, bottom: 10, trailing: 10)
            button.isUserInteractionEnabled = true
            button.addTarget(self, action: #selector(nativePhotoVaultBallTapped), for: .touchUpInside)
            let pan = UIPanGestureRecognizer(target: self, action: #selector(handleNativePhotoVaultBallPan(_:)))
            pan.cancelsTouchesInView = false
            button.addGestureRecognizer(pan)
            webView.addSubview(button)
            nativePhotoVaultFloatingBall = button
        }
        guard let rectData,
              let left = rectData["left"] as? Double,
              let top = rectData["top"] as? Double else { return }
        let width = CGFloat(rectData["width"] as? Double ?? 56)
        let height = CGFloat(rectData["height"] as? Double ?? 56)
        let webRect = CGRect(x: left, y: top, width: width, height: height)
        nativePhotoVaultFloatingBall?.frame = webRect
        webView.bringSubviewToFront(nativePhotoVaultFloatingBall!)
    }

    @objc private func nativePhotoVaultBallTapped() {
        guard !nativePhotoVaultBallDidDrag else { return }
        webView?.evaluateJavaScript("if(window.PhotoVault&&window.PhotoVault.closeNativeGallery)window.PhotoVault.closeNativeGallery();setTimeout(function(){var panel=document.getElementById('dinoModalOverlay');if(panel)panel.classList.add('show');},90);", completionHandler: nil)
    }

    @objc private func handleNativePhotoVaultBallPan(_ gesture: UIPanGestureRecognizer) {
        guard let button = nativePhotoVaultFloatingBall, let webView else { return }
        let translation = gesture.translation(in: webView)
        if gesture.state == .began { button.alpha = 0.9; nativePhotoVaultBallDidDrag = false }
        if abs(translation.x) > 4 || abs(translation.y) > 4 { nativePhotoVaultBallDidDrag = true }
        button.center = CGPoint(x: min(max(30, button.center.x + translation.x), webView.bounds.width - 30), y: min(max(50, button.center.y + translation.y), webView.bounds.height - 50))
        gesture.setTranslation(.zero, in: webView)
        if gesture.state == .ended || gesture.state == .cancelled {
            button.alpha = 1
            let x = Int(button.frame.minX.rounded()), y = Int(button.frame.minY.rounded())
            webView.evaluateJavaScript("(function(){var b=document.getElementById('floatingDinoBall');if(!b)return;b.style.left='\(x)px';b.style.top='\(y)px';b.style.right='auto';b.style.bottom='auto';localStorage.setItem('super_dino_pos',JSON.stringify({x:\(x),y:\(y)}));})();", completionHandler: nil)
        }
    }

    private func makeNativeDinoBallImage() -> UIImage {
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: 40, height: 40))
        return renderer.image { context in
            let cg = context.cgContext
            let teal = UIColor(red: 0.25, green: 0.66, blue: 0.64, alpha: 1)
            cg.setFillColor(teal.cgColor)
            let body = UIBezierPath()
            body.move(to: CGPoint(x: 5, y: 28)); body.addCurve(to: CGPoint(x: 28, y: 30), controlPoint1: CGPoint(x: 7, y: 17), controlPoint2: CGPoint(x: 28, y: 17))
            body.addCurve(to: CGPoint(x: 23, y: 35), controlPoint1: CGPoint(x: 31, y: 31), controlPoint2: CGPoint(x: 28, y: 35)); body.addLine(to: CGPoint(x: 10, y: 35)); body.close(); cg.addPath(body.cgPath); cg.fillPath()
            let head = UIBezierPath(ovalIn: CGRect(x: 22, y: 5, width: 16, height: 14)); cg.addPath(head.cgPath); cg.fillPath()
            let neck = UIBezierPath(); neck.move(to: CGPoint(x: 23, y: 17)); neck.addLine(to: CGPoint(x: 26, y: 12)); neck.addLine(to: CGPoint(x: 33, y: 20)); neck.addLine(to: CGPoint(x: 28, y: 26)); neck.close(); cg.addPath(neck.cgPath); cg.fillPath()
            UIColor(red: 1, green: 0.62, blue: 0.11, alpha: 1).setFill()
            let spikes = UIBezierPath(); spikes.move(to: CGPoint(x: 15, y: 20)); spikes.addLine(to: CGPoint(x: 18, y: 14)); spikes.addLine(to: CGPoint(x: 21, y: 20)); spikes.move(to: CGPoint(x: 21, y: 18)); spikes.addLine(to: CGPoint(x: 24, y: 12)); spikes.addLine(to: CGPoint(x: 27, y: 19)); spikes.fill()
            UIColor(red: 0.95, green: 0.92, blue: 0.84, alpha: 1).setFill(); UIBezierPath(ovalIn: CGRect(x: 32, y: 9, width: 3, height: 3)).fill()
            UIColor(red: 0.08, green: 0.08, blue: 0.07, alpha: 1).setFill(); UIBezierPath(ovalIn: CGRect(x: 33, y: 10, width: 1.4, height: 1.4)).fill()
            teal.setStroke(); let legs = UIBezierPath(); legs.lineWidth = 2.4; legs.lineCapStyle = .round; legs.move(to: CGPoint(x: 14, y: 32)); legs.addLine(to: CGPoint(x: 13, y: 38)); legs.move(to: CGPoint(x: 24, y: 31)); legs.addLine(to: CGPoint(x: 26, y: 38)); legs.stroke()
        }
    }

    private func updateNativePhotoVault(payload: [String: Any]) {
        guard let store = nativePhotoVaultStore else {
            showNativePhotoVault(payload: payload)
            return
        }
        store.items = nativePhotoVaultItems(from: payload["items"] as? [[String: Any]] ?? [])
        if let albums = payload["albums"] as? [String] { store.albums = albums }
        if let rectData = payload["rect"] as? [String: Any], let host = nativePhotoVaultHost {
            let x = CGFloat(rectData["left"] as? Double ?? 0)
            let y = CGFloat(rectData["top"] as? Double ?? 0)
            let w = CGFloat(rectData["width"] as? Double ?? host.view.frame.width)
            let h = CGFloat(rectData["height"] as? Double ?? host.view.frame.height)
            host.view.frame = CGRect(x: x, y: y, width: max(1, w), height: max(1, h))
        }
        updateNativePhotoVaultFloatingBall(payload["floatingRect"] as? [String: Any])
    }

    private func hideNativePhotoVault() {
        guard let host = nativePhotoVaultHost else { return }
        host.willMove(toParent: nil)
        host.view.removeFromSuperview()
        host.removeFromParent()
        nativePhotoVaultHost = nil
        nativePhotoVaultStore = nil
        nativePhotoVaultFloatingBall?.removeFromSuperview()
        nativePhotoVaultFloatingBall = nil
    }

    private func offerOriginalPhotoDeletion(for identifiers: [String]) {
        guard !identifiers.isEmpty, let presenter = presentedViewController == nil ? self : presentedViewController else { return }
        let alert = UIAlertController(title: "刪除原始照片？", message: "剛匯入的 \(identifiers.count) 個原始項目仍保留在 Apple「照片」中。要一併刪除嗎？刪除時 iOS 會再次確認。", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "保留原照片", style: .cancel))
        alert.addAction(UIAlertAction(title: "刪除原照片", style: .destructive) { [weak self] _ in
            let assets = PHAsset.fetchAssets(withLocalIdentifiers: identifiers, options: nil)
            guard assets.count > 0 else { return }
            PHPhotoLibrary.shared().performChanges({ PHAssetChangeRequest.deleteAssets(assets) }) { success, error in
                DispatchQueue.main.async {
                    let message = success ? "已從 Apple「照片」刪除原始項目" : "刪除未完成：\(error?.localizedDescription ?? "未知錯誤")"
                    self?.webView?.evaluateJavaScript("if(typeof showToast==='function')showToast('\\(message.replacingOccurrences(of: \"'\", with: \"\\\\'\"))');", completionHandler: nil)
                }
            }
        })
        presenter.present(alert, animated: true)
    }

    /// 從 Photos 讀取圖庫：原始檔直接寫入 File Provider 儲存區，僅將縮圖送到 WebView，避免大量 Base64 導致記憶體暴增。
    private func importPhotoLibraryAssets(params: Any?) {
        let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        guard status == .authorized || status == .limited else {
            webView?.evaluateJavaScript("if(typeof window.onNativePhotoAssets==='function')window.onNativePhotoAssets({error:'photo_permission_required'});", completionHandler: nil)
            return
        }
        let options = PHFetchOptions()
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        let assets = PHAsset.fetchAssets(with: options)
        let dict = params as? [String: Any] ?? [:]
        let offset = max(0, dict["offset"] as? Int ?? 0)
        let batch = min(1, max(0, assets.count - offset))
        guard batch > 0 else {
            webView?.evaluateJavaScript("if(typeof window.onNativePhotoAssets==='function')window.onNativePhotoAssets({items:[]},false,\(offset));", completionHandler: nil)
            return
        }
        let domain = NSFileProviderDomain(identifier: NSFileProviderDomainIdentifier("superdashboard.photos"), displayName: "超級儀表板", pathRelativeToDocumentStorage: "SuperDashboardFiles")
        guard let manager = NSFileProviderManager(for: domain),
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SceneDelegate.sharedGroupID) else {
            webView?.evaluateJavaScript("if(typeof window.onNativePhotoAssets==='function')window.onNativePhotoAssets({error:'file_provider_unavailable'});", completionHandler: nil)
            return
        }
        let folder = container.appendingPathComponent("SuperDashboardFiles", isDirectory: true)
        do { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }
        catch {
            webView?.evaluateJavaScript("if(typeof window.onNativePhotoAssets==='function')window.onNativePhotoAssets({error:'file_storage_unavailable'});", completionHandler: nil)
            return
        }
        let asset = assets.object(at: offset)
        let isLive = asset.mediaSubtypes.contains(.photoLive)
        let safeID = asset.localIdentifier.replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: ":", with: "_")
        let fileExt = asset.mediaType == .video ? "mov" : "jpg"
        let filename = "\(safeID).\(fileExt)"
        let destination = folder.appendingPathComponent(filename)
        let finish: ([String: Any]?, String?) -> Void = { [weak self] record, errorText in
            DispatchQueue.main.async {
                guard let self else { return }
                if let errorText {
                    let escaped = errorText.replacingOccurrences(of: "'", with: "\\'")
                    self.webView?.evaluateJavaScript("if(typeof window.onNativePhotoAssets==='function')window.onNativePhotoAssets({error:'\(escaped)'});", completionHandler: nil)
                    return
                }
                manager.signalEnumerator(for: .rootContainer) { error in
                    if let error { NSLog("[FileProvider] refresh after Photos import: %@", error.localizedDescription) }
                }
                let items = record.map { [$0] } ?? []
                guard let jsonData = try? JSONSerialization.data(withJSONObject: ["items": items]), let json = String(data: jsonData, encoding: .utf8) else { return }
                let hasMore = offset + 1 < assets.count
                self.webView?.evaluateJavaScript("if(typeof window.onNativePhotoAssets==='function')window.onNativePhotoAssets(\(json),\(hasMore),\(offset + 1));", completionHandler: nil)
            }
        }
        if asset.mediaType == .image {
            let request = PHImageRequestOptions()
            request.version = .original
            request.deliveryMode = .highQualityFormat
            request.isNetworkAccessAllowed = true
            PHImageManager.default().requestImageDataAndOrientation(for: asset, options: request) { data, _, _, info in
                guard let data else { finish(nil, "無法讀取相片原始檔"); return }
                do { try data.write(to: destination, options: .atomic) }
                catch { finish(nil, "無法儲存相片：\(error.localizedDescription)"); return }
                let thumbOptions = PHImageRequestOptions()
                thumbOptions.deliveryMode = .fastFormat
                thumbOptions.resizeMode = .fast
                thumbOptions.isNetworkAccessAllowed = true
                PHImageManager.default().requestImage(for: asset, targetSize: CGSize(width: 720, height: 720), contentMode: .aspectFit, options: thumbOptions) { image, _ in
                    let thumb = image?.jpegData(compressionQuality: 0.72) ?? data
                    var liveMovieName = ""
                    var liveMovieDataURL = ""
                    let deliver: () -> Void = {
                        // 檢視器資料必須是完整原圖；720px thumb 僅供相簿列表使用。
                        let fullImageData = UIImage(data: data)?.jpegData(compressionQuality: 0.94) ?? data
                        let record: [String: Any] = [
                            "id": "phasset-\(asset.localIdentifier)", "filename": filename,
                            "mediaType": "image", "isLive": isLive, "dataUrl": "data:image/jpeg;base64,\(fullImageData.base64EncodedString())", "thumbnailUrl": "data:image/jpeg;base64,\(thumb.base64EncodedString())",
                            "liveVideoUrl": liveMovieDataURL, "liveVideoFilename": liveMovieName,
                            "createdAt": (asset.creationDate ?? Date()).timeIntervalSince1970 * 1000,
                            "width": asset.pixelWidth, "height": asset.pixelHeight, "size": data.count, "location": asset.location.map { String(format: "%.5f, %.5f", $0.coordinate.latitude, $0.coordinate.longitude) } ?? "", "album": "全部相片"
                        ]
                        finish(record, nil)
                    }
                    guard isLive else { deliver(); return }
                    let videoOptions = PHVideoRequestOptions()
                    videoOptions.version = .original
                    videoOptions.deliveryMode = .highQualityFormat
                    videoOptions.isNetworkAccessAllowed = true
                    PHImageManager.default().requestAVAsset(forVideo: asset, options: videoOptions) { avAsset, _, _ in
                        guard let avAsset, let export = AVAssetExportSession(asset: avAsset, presetName: AVAssetExportPresetPassthrough) else { deliver(); return }
                        liveMovieName = "\(safeID)-paired.mov"
                        let movieURL = folder.appendingPathComponent(liveMovieName)
                        export.outputURL = movieURL
                        export.outputFileType = .mov
                        export.exportAsynchronously {
                            if export.status == .completed,
                               let movieData = try? Data(contentsOf: movieURL) {
                                liveMovieDataURL = "data:video/quicktime;base64,\(movieData.base64EncodedString())"
                            } else {
                                liveMovieName = ""
                                liveMovieDataURL = ""
                            }
                            deliver()
                        }
                    }
                }
            }
        } else if asset.mediaType == .video {
            let videoOptions = PHVideoRequestOptions()
            videoOptions.version = .original
            videoOptions.deliveryMode = .highQualityFormat
            videoOptions.isNetworkAccessAllowed = true
            PHImageManager.default().requestAVAsset(forVideo: asset, options: videoOptions) { avAsset, _, _ in
                guard let avAsset, let export = AVAssetExportSession(asset: avAsset, presetName: AVAssetExportPresetPassthrough) else { finish(nil, "無法讀取影片原始檔"); return }
                export.outputURL = destination
                export.outputFileType = .mov
                export.exportAsynchronously {
                    guard export.status == .completed else { finish(nil, "影片匯出失敗"); return }
                    let thumbOptions = PHImageRequestOptions()
                    thumbOptions.deliveryMode = .fastFormat
                    thumbOptions.isNetworkAccessAllowed = true
                    PHImageManager.default().requestImage(for: asset, targetSize: CGSize(width: 720, height: 720), contentMode: .aspectFit, options: thumbOptions) { image, _ in
                        let thumb = image?.jpegData(compressionQuality: 0.72) ?? Data()
                        let record: [String: Any] = [
                            "id": "phasset-\(asset.localIdentifier)", "filename": filename,
                            "mediaType": "video", "isLive": false, "dataUrl": "data:image/jpeg;base64,\(thumb.base64EncodedString())",
                            "videoUrl": "data:video/quicktime;base64,\((try? Data(contentsOf: destination))?.base64EncodedString() ?? "")", "liveVideoUrl": "", "createdAt": (asset.creationDate ?? Date()).timeIntervalSince1970 * 1000,
                            "width": asset.pixelWidth, "height": asset.pixelHeight, "size": (try? FileManager.default.attributesOfItem(atPath: destination.path)[.size] as? NSNumber)?.intValue ?? 0, "location": asset.location.map { String(format: "%.5f, %.5f", $0.coordinate.latitude, $0.coordinate.longitude) } ?? "", "album": "全部相片"
                        ]
                        finish(record, nil)
                    }
                }
            }
        } else { finish(nil, "不支援的媒體格式") }
    }

    func presentWardrobeMiniApp() {
        guard presentedViewController == nil else { return }
        let miniApp = WardrobeMiniAppViewController()
        miniApp.modalPresentationStyle = .fullScreen
        present(miniApp, animated: true)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        let now = ProcessInfo.processInfo.systemUptime
        guard now - lastWebContentRecoveryAt > 8 else {
            NSLog("[WebView] Content process terminated again within recovery window; suppressing reload")
            return
        }
        lastWebContentRecoveryAt = now
        NSLog("[WebView] Content process terminated; reloading current page to recover from blank screen")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak webView] in
            webView?.reload()
        }
    }
}

/// Wardrobe Master Mini App：使用持久化 WKWebsiteDataStore，讓 localStorage、IndexedDB、Cookie
/// 與網站快取在 App 關閉後仍可保留。這是獨立 WebKit 儲存環境，不會自動與 Safari PWA 共用。
final class WardrobeMiniAppViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, UIGestureRecognizerDelegate {
    override var canBecomeFirstResponder: Bool { true }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        becomeFirstResponder()
    }
    override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        guard motion == .motionShake, UserDefaults.standard.bool(forKey: "shakeReturnsToMore") else { return }
        dismiss(animated: true) { [weak self] in
            guard let self else { return }
            for scene in UIApplication.shared.connectedScenes {
                guard let ws = scene as? UIWindowScene else { continue }
                for window in ws.windows {
                    if let main = window.rootViewController as? MainViewController {
                        main.webView?.evaluateJavaScript("if(typeof window.switchPage==='function')window.switchPage('more');", completionHandler: nil)
                    }
                }
            }
        }
    }
    private let wardrobeURL = URL(string: "https://steveplayer87.github.io/wardrobe-master/")!
    private var webView: WKWebView!
    private let loading = UIActivityIndicatorView(style: .medium)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true

        let web = WKWebView(frame: .zero, configuration: configuration)
        web.translatesAutoresizingMaskIntoConstraints = false
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.backgroundColor = .systemBackground
        web.isOpaque = false
        webView = web
        view.addSubview(web)

        loading.translatesAutoresizingMaskIntoConstraints = false
        loading.hidesWhenStopped = true
        view.addSubview(loading)

        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            loading.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            loading.centerYAnchor.constraint(equalTo: view.centerYAnchor)
        ])

        // 只在螢幕最左側起手的原生邊緣手勢；往右滑即可退出 Mini App。
        let edgeBack = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(handleEdgeBack(_:)))
        edgeBack.edges = .left
        edgeBack.delegate = self
        edgeBack.cancelsTouchesInView = false
        view.addGestureRecognizer(edgeBack)

        loading.startAnimating()
        web.load(URLRequest(url: wardrobeURL, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 30))
    }

    @objc private func handleEdgeBack(_ gesture: UIScreenEdgePanGestureRecognizer) {
        guard gesture.state == .ended else { return }
        let translation = gesture.translation(in: view)
        let velocity = gesture.velocity(in: view)
        if translation.x > 70 || velocity.x > 650 {
            dismiss(animated: true)
        }
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
        true
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        loading.startAnimating()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loading.stopAnimating()
        print("[MiniApp:Wardrobe] loaded \(webView.url?.absoluteString ?? "unknown URL")")
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        loading.stopAnimating()
        print("[MiniApp:Wardrobe] navigation failed: \(error.localizedDescription)")
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loading.stopAnimating()
        print("[MiniApp:Wardrobe] initial load failed: \(error.localizedDescription)")
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            webView.load(URLRequest(url: url))
        }
        return nil
    }
}

private final class WatchSyncManager: NSObject, WCSessionDelegate {
    static let shared = WatchSyncManager()
    private var pendingCards: [[String: String]]?

    private override init() { super.init() }

    func send(cards: [[String: String]]) {
        guard WCSession.isSupported() else { return }
        pendingCards = cards.map { card in
            var card = card
            guard let value = card["code"], !value.isEmpty else { return card }
            let filter: CIFilter
            if card["format"] == "qr" {
                let qr = CIFilter.qrCodeGenerator()
                qr.message = Data(value.utf8)
                qr.correctionLevel = "M"
                filter = qr
            } else {
                let barcode = CIFilter.code128BarcodeGenerator()
                barcode.message = Data(value.utf8)
                barcode.quietSpace = 8
                filter = barcode
            }
            if let output = filter.outputImage,
               let png = CIContext().pngRepresentation(of: output.transformed(by: CGAffineTransform(scaleX: 3, y: 3)), format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB()) {
                card["image"] = png.base64EncodedString()
            }
            return card
        }
        let session = WCSession.default
        session.delegate = self
        if session.activationState == .activated {
            sendPendingCards(using: session)
        } else {
            session.activate()
        }
    }

    private func sendPendingCards(using session: WCSession) {
        guard let cards = pendingCards,
              let data = try? JSONEncoder().encode(cards) else { return }
        session.transferUserInfo(["cards": data])
        pendingCards = nil
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        guard activationState == .activated else { return }
        DispatchQueue.main.async { [weak self] in self?.sendPendingCards(using: session) }
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate, UNUserNotificationCenterDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        // 保證通知代理為 AppDelegate
        if let appDelegate = UIApplication.shared.delegate as? AppDelegate {
            UNUserNotificationCenter.current().delegate = self
        } else {
            UNUserNotificationCenter.current().delegate = self
        }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MainViewController()
        window?.makeKeyAndVisible()
        registerInboxObservers()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // 處理冷啟動時的 Quick Action
        if let shortcutItem = connectionOptions.shortcutItem {
            handleShortcutItem(shortcutItem)
        }
        
        // 處理命令列測試參數
        if ProcessInfo.processInfo.arguments.contains("--launcher") {
            if #available(iOS 16.2, *) {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
                    Task { @MainActor in _ = await QuickCopyManager.startAppLauncher() }
                }
            }
        } else if ProcessInfo.processInfo.arguments.contains("--metro") {
            NotificationManager.executeTargetJump(target: "台北捷運")
        } else if ProcessInfo.processInfo.arguments.contains("--lastcard") {
            NotificationManager.pendingTarget = "WALLET_LAST"
            let js = "if(typeof window.navigateToWallet==='function'){ window.navigateToWallet(); setTimeout(function(){ var cards = (typeof visibleCards==='function')?visibleCards():state.cards; if(typeof window.goToCard==='function') window.goToCard(cards.length - 1); }, 350); }"
            NotificationManager.evaluateJS(js)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { NotificationManager.evaluateJS(js) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { NotificationManager.evaluateJS(js) }
        } else if ProcessInfo.processInfo.arguments.contains("--more") {
            NotificationManager.pendingTarget = "MORE_PAGE"
            let js = "if(typeof window.switchTab==='function'){ window.switchTab('more'); }"
            NotificationManager.evaluateJS(js)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { NotificationManager.evaluateJS(js) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { NotificationManager.evaluateJS(js) }
        } else if ProcessInfo.processInfo.arguments.contains("--easycard") {
            NotificationManager.executeTargetJump(target: "悠遊卡")
        } else if ProcessInfo.processInfo.arguments.contains("--wallet") {
            NotificationManager.executeTargetJump(target: "WALLET_HOME")
        } else if ProcessInfo.processInfo.arguments.contains("--addcard") {
            NotificationManager.pendingTarget = "WALLET_ADDCARD"
            let js = "if(typeof window.navigateToWallet==='function'){ window.navigateToWallet(); setTimeout(function(){ if(typeof window.openAddModal==='function') window.openAddModal('card'); }, 350); }"
            NotificationManager.evaluateJS(js)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { NotificationManager.evaluateJS(js) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { NotificationManager.evaluateJS(js) }
        }

        // 處理冷啟動時的 URL Scheme
        if let url = connectionOptions.urlContexts.first?.url {
            handleDeepLink(url: url)
        }

        // 處理冷啟動時的通知回應（快速出示悠遊卡 / 開啟超級錢包）
        if let response = connectionOptions.notificationResponse {
            let actionId = response.actionIdentifier
            print("[Notification] Cold launch notificationResponse action: \(actionId)")
            if actionId == "ACTION_OPEN_CARD" {
                NotificationManager.executeTargetJump(target: "悠遊卡")
            } else if actionId == "ACTION_OPEN_WALLET" {
                NotificationManager.executeTargetJump(target: "WALLET_HOME")
            } else if let urlStr = response.notification.request.content.userInfo["url"] as? String, let url = URL(string: urlStr) {
                handleDeepLink(url: url)
            } else {
                NotificationManager.executeTargetJump(target: "悠遊卡")
            }
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
        guard let url = URLContexts.first?.url else { return }
        handleDeepLink(url: url)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        registerDashboardFileProvider()
        drainSharedInbox()
        drainKeyboardQuickCopyChanges()
        drainDashboardNotificationEvents()
        consumePendingLauncherAction()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { self.consumePendingLauncherAction() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.8) { self.consumePendingLauncherAction() }
    }

    func consumePendingLauncherAction() {
        guard let defaults = UserDefaults(suiteName: SceneDelegate.sharedGroupID),
              defaults.string(forKey: "pendingLauncherAction") == "open-goose" else { return }
        defaults.removeObject(forKey: "pendingLauncherAction")
        let script = "if(typeof window.switchTab==='function'&&typeof window.showMoreSubView==='function'&&!window.__gooseLauncherRouted){window.__gooseLauncherRouted=true;window.switchTab('more');setTimeout(function(){window.showMoreSubView('goose');},250);}"
        for delay in [0.2, 0.5, 1.0, 2.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                NotificationManager.evaluateJS(script)
            }
        }
    }

    private func registerDashboardFileProvider() {
        let domain = NSFileProviderDomain(identifier: NSFileProviderDomainIdentifier("superdashboard.photos"), displayName: "超級儀表板", pathRelativeToDocumentStorage: "SuperDashboardFiles")
        NSFileProviderManager.add(domain) { error in
            if let error = error { NSLog("[FileProvider] domain registration: %@", error.localizedDescription) }
            else {
                NSLog("[FileProvider] domain registered")
                if let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SceneDelegate.sharedGroupID) {
                    let folder = container.appendingPathComponent("SuperDashboardFiles", isDirectory: true)
                    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                }
            }
        }
    }

    fileprivate func drainDashboardNotificationEvents() {
        guard let defaults = UserDefaults(suiteName: SceneDelegate.sharedGroupID),
              let events = defaults.array(forKey: "dashboardNotificationEvents") as? [[String: Any]], !events.isEmpty,
              let data = try? JSONSerialization.data(withJSONObject: events) else { return }
        let encoded = data.base64EncodedString()
        guard let web = currentMainWebView() else { return }
        web.evaluateJavaScript("if(typeof window.onDashboardNotificationEvents==='function'){window.onDashboardNotificationEvents(JSON.parse(decodeURIComponent(escape(atob('\(encoded)')))));true}else{false}") { result, error in
            if error == nil, (result as? Bool) == true { defaults.removeObject(forKey: "dashboardNotificationEvents") }
        }
    }

    // 收件匣有新內容時（捷徑動作 / 分享延伸寫入後）立即取件
    private var inboxObserversRegistered = false
    private func registerInboxObservers() {
        guard !inboxObserversRegistered else { return }
        inboxObserversRegistered = true
        NotificationCenter.default.addObserver(forName: .quickCopyInboxUpdated, object: nil, queue: .main) { [weak self] _ in
            self?.drainSharedInbox()
        }
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(),
                                        Unmanaged.passUnretained(self).toOpaque(),
                                        { _, observer, _, _, _ in
                                            guard let observer = observer else { return }
                                            let me = Unmanaged<SceneDelegate>.fromOpaque(observer).takeUnretainedValue()
                                            DispatchQueue.main.async { me.drainSharedInbox() }
                                        },
                                        QuickCopyInbox.darwinName as CFString, nil, .deliverImmediately)
    }

    deinit {
        CFNotificationCenterRemoveEveryObserver(CFNotificationCenterGetDarwinNotifyCenter(), Unmanaged.passUnretained(self).toOpaque())
        NotificationCenter.default.removeObserver(self)
    }

    // MARK: - App Group 收件匣（Share Extension 寫入，主 App 取出）
    static let sharedGroupID = "group.com.steveplayer87.superdashboard"
    private static let sharedInboxKey = "sharedInbox"
    private static let sharedInboxFolder = "SharedInbox"

    private func currentMainWebView() -> WKWebView? {
        for scene in UIApplication.shared.connectedScenes {
            guard let winScene = scene as? UIWindowScene else { continue }
            for win in winScene.windows {
                if let vc = win.rootViewController as? MainViewController {
                    return vc.webView
                }
            }
        }
        return nil
    }

    /// 取出分享收件匣並交給網頁。網頁尚未載入完成時會每 0.5 秒重試（最多約 10 秒），
    /// 且只有在確定投遞時才清空收件匣，避免冷啟動時內容遺失。
    // 同時多個觸發（回到前景 + 寫入通知）時只跑一輪，避免同一筆被投遞兩次
    private var draining = false
    private var drainAgain = false

    private func finishDrain() {
        draining = false
        if drainAgain { drainAgain = false; drainSharedInbox() }
    }

    func drainSharedInbox(attempt: Int = 0) {
        if attempt == 0 {
            if draining { drainAgain = true; return }
            draining = true
        }
        guard let defaults = UserDefaults(suiteName: SceneDelegate.sharedGroupID),
              let pending = defaults.array(forKey: SceneDelegate.sharedInboxKey) as? [[String: String]],
              !pending.isEmpty else { finishDrain(); return }

        func retry() {
            guard attempt < 20 else { QuickCopyInbox.logDrain("等待逾時：網頁端尚未就緒（已放棄本輪，下次開啟會再試）"); finishDrain(); return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
                self?.drainSharedInbox(attempt: attempt + 1)
            }
        }

        guard let web = currentMainWebView() else { retry(); return }

        let probe = "typeof window.handleSharedPasteboard==='function' && typeof window.handleSharedPasteboardJson==='function'"
        web.evaluateJavaScript(probe) { [weak self] ready, _ in
            guard let self = self else { return }
            guard (ready as? Bool) == true else { retry(); return }

            // 重新讀取一次再清空，避免多次觸發造成重複投遞
            guard let d = UserDefaults(suiteName: SceneDelegate.sharedGroupID),
                  let entries = d.array(forKey: SceneDelegate.sharedInboxKey) as? [[String: String]],
                  !entries.isEmpty else { self.finishDrain(); return }
            // 收到網頁端明確回報「已寫入」後才清空收件匣；失敗時保留並重試。
            self.deliverSharedEntries(entries, web: web) { success in
                guard success else {
                    print("[ShareInbox] web handler did not confirm persistence; inbox retained")
                    QuickCopyInbox.logDrain("網頁端未確認寫入，已保留收件匣並重試")
                    retry()
                    return
                }
                if let latest = UserDefaults(suiteName: SceneDelegate.sharedGroupID),
                   let current = latest.array(forKey: SceneDelegate.sharedInboxKey) as? [[String: String]] {
                    // 僅移除本次已處理的項目，保留分享期間新加入的內容。
                    let remaining = Array(current.dropFirst(min(entries.count, current.count)))
                    if remaining.isEmpty { latest.removeObject(forKey: SceneDelegate.sharedInboxKey) }
                    else { latest.set(remaining, forKey: SceneDelegate.sharedInboxKey) }
                }
                print("[ShareInbox] confirmed persisted \(entries.count) entries")
                QuickCopyInbox.logDrain("成功：已把 \(entries.count) 筆存進常用項目")
                // 回報確認：讓捷徑動作知道已真正存進常用項目
                if let ackDefaults = UserDefaults(suiteName: SceneDelegate.sharedGroupID) {
                    var acked = (ackDefaults.array(forKey: QuickCopyInbox.ackKey) as? [String]) ?? []
                    acked.append(contentsOf: entries.compactMap { $0["id"] })
                    ackDefaults.set(Array(acked.suffix(100)), forKey: QuickCopyInbox.ackKey)
                }
                self.finishDrain()
            }
        }
    }

    // 鍵盤延伸功能的刪除事件：主 App 確認寫入 localStorage 後才從 App Group 收件佇列移除。
    func drainKeyboardQuickCopyChanges(attempt: Int = 0) {
        guard let defaults = UserDefaults(suiteName: SceneDelegate.sharedGroupID),
              let pending = defaults.array(forKey: "keyboardQuickCopyPendingChanges") as? [[String: String]],
              !pending.isEmpty else { return }

        func retry() {
            guard attempt < 20 else {
                NSLog("[QuickCopy] keyboard changes remain queued; main web view not ready")
                return
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
                self?.drainKeyboardQuickCopyChanges(attempt: attempt + 1)
            }
        }

        guard let web = currentMainWebView(),
              let payload = try? JSONSerialization.data(withJSONObject: pending) else {
            retry()
            return
        }
        let encoded = payload.base64EncodedString()
        let script = "(function(){if(typeof window.applyKeyboardQuickCopyChanges!=='function')return false;var changes=JSON.parse(decodeURIComponent(escape(atob('\(encoded)'))));return window.applyKeyboardQuickCopyChanges(changes)===true;})()"
        web.evaluateJavaScript(script) { result, error in
            guard error == nil, (result as? Bool) == true else {
                retry()
                return
            }
            guard let latest = UserDefaults(suiteName: SceneDelegate.sharedGroupID),
                  let current = latest.array(forKey: "keyboardQuickCopyPendingChanges") as? [[String: String]] else { return }
            let processedIDs = Set(pending.compactMap { $0["eventID"] })
            let remaining = current.filter { !processedIDs.contains($0["eventID"] ?? "") }
            if remaining.isEmpty { latest.removeObject(forKey: "keyboardQuickCopyPendingChanges") }
            else { latest.set(remaining, forKey: "keyboardQuickCopyPendingChanges") }
            latest.synchronize()
            NSLog("[QuickCopy] applied keyboard-originated changes: %d", pending.count)
        }
    }

    private func deliverSharedEntries(_ entries: [[String: String]], web: WKWebView, completion: @escaping (Bool) -> Void) {
        let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SceneDelegate.sharedGroupID)
        let dir = container?.appendingPathComponent(SceneDelegate.sharedInboxFolder, isDirectory: true)
        let validEntries = entries.filter { $0["kind"] != nil && $0["value"] != nil }
        guard !validEntries.isEmpty else { completion(false); return }
        let lock = NSLock()
        var completed = 0
        var allSucceeded = true
        for (index, entry) in validEntries.enumerated() {
            guard let kind = entry["kind"], let value = entry["value"] else { continue }
            var js: String?
            if kind == "text" {
                if let json = try? JSONSerialization.data(withJSONObject: ["payload": value]),
                   let jsonString = String(data: json, encoding: .utf8) {
                    js = "(function(){if(typeof window.handleSharedPasteboardJson==='function'){return window.handleSharedPasteboardJson(\(jsonString))===true;}return false;})()"
                }
            } else if kind == "image", let fileURL = dir?.appendingPathComponent(value) {
                if let data = try? Data(contentsOf: fileURL) {
                    let base64 = "data:image/jpeg;base64," + data.base64EncodedString()
                    if let json = try? JSONSerialization.data(withJSONObject: [base64]),
                       let jsonString = String(data: json, encoding: .utf8) {
                        js = "(function(){if(typeof window.handleSharedPasteboard==='function'){return window.handleSharedPasteboard(\(String(jsonString.dropFirst().dropLast())))===true;}return false;})()"
                    }
                }
            }
            guard let script = js else {
                lock.lock(); allSucceeded = false; completed += 1
                let done = completed == validEntries.count; let success = allSucceeded
                lock.unlock()
                if done { completion(success) }
                continue
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2 + Double(index) * 0.6) {
                web.evaluateJavaScript(script) { result, error in
                    lock.lock()
                    if error != nil || (result as? Bool) != true { allSucceeded = false }
                    completed += 1
                    let done = completed == validEntries.count
                    let success = allSucceeded
                    lock.unlock()
                    if let error = error { print("[ShareInbox] delivery failed: \(error.localizedDescription)") }
                    else { print("[ShareInbox] persistence result: \(String(describing: result))") }
                    if done { completion(success) }
                }
            }
        }
    }

    // MARK: - 處理 3D Touch / 長按 App 圖標快速動作 (Home Screen Quick Actions)
    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        handleShortcutItem(shortcutItem)
        completionHandler(true)
    }

    func updateDynamicQuickActions(items: [QuickCopyItemData]) {
        DispatchQueue.main.async {
            // 保險：若上一次更新長按選單時當機（旗標還留著），這次先略過並清掉旗標，避免開啟就當機的無限迴圈
            let flags = UserDefaults.standard
            if flags.bool(forKey: "qa_sync_inflight") {
                flags.set(false, forKey: "qa_sync_inflight")
                QuickCopyInbox.logDrain("上次更新長按選單時當機，本次已略過（請回報）")
                return
            }
            // App Group 同步常用速貼，讓「超級快捷鍵」捷徑動作可複製第一筆。
            if let shared = UserDefaults(suiteName: SceneDelegate.sharedGroupID) {
                shared.set(items.map { ["id": $0.id, "label": $0.label, "text": $0.text, "isLink": $0.isLink ? "1" : "0"] }, forKey: "dynamicQuickCopyItems")
            }
            var shortcuts: [UIApplicationShortcutItem] = [
                UIApplicationShortcutItem(type: "open_goose", localizedTitle: "阿鵝管家", localizedSubtitle: "開啟阿鵝輕應用", icon: UIApplicationShortcutIcon(type: .home), userInfo: nil),
                UIApplicationShortcutItem(type: "tab_wallet", localizedTitle: "錢包", localizedSubtitle: "出示票卡與條碼", icon: UIApplicationShortcutIcon(type: .love), userInfo: nil)
            ]
            for (idx, item) in items.filter({ !$0.text.isEmpty }).prefix(3).enumerated() {
                let title = cleanedString(item.label, max: 40, fallback: "剪貼簿 \(idx + 1)")
                let text = cleanedString(item.text, max: 60)
                shortcuts.append(UIApplicationShortcutItem(
                    type: "copy_dynamic_\(cleanedString(item.id, max: 80, fallback: "\(idx)"))",
                    localizedTitle: title,
                    localizedSubtitle: text.isEmpty ? nil : text,
                    icon: UIApplicationShortcutIcon(type: .compose),
                    userInfo: ["text": cleanedString(item.text, max: 2000) as NSString]
                ))
            }
            flags.set(true, forKey: "qa_sync_inflight")
            flags.synchronize()
            UIApplication.shared.shortcutItems = shortcuts
            flags.set(false, forKey: "qa_sync_inflight")
            print("Dynamic quick actions updated with \(shortcuts.count) items")
        }
    }

    private func handleShortcutItem(_ item: UIApplicationShortcutItem) {
        if item.type.hasPrefix("copy_dynamic_") {
            let text = (item.userInfo?["text"] as? String) ?? item.localizedSubtitle ?? ""
            if !text.isEmpty {
                UIPasteboard.general.string = text
                showCopiedToast(text)
            }
            return
        }

        switch item.type {
        case "copy_c1":
            UIPasteboard.general.string = "三山羊長老"
            showCopiedToast("三山羊長老")
        case "copy_c2":
            UIPasteboard.general.string = "我屁股好痛"
            showCopiedToast("我屁股好痛")
        case "copy_c3":
            UIPasteboard.general.string = "9879-2456"
            showCopiedToast("9879-2456")
        case "tab_wallet":
            evaluateJS("window.switchPage && window.switchPage('wallet')")
        case "open_goose":
            evaluateJS("if(window.switchTab)window.switchTab('more');if(window.showMoreSubView)window.showMoreSubView('goose')")
        default:
            break
        }
    }

    private func showCopiedToast(_ text: String) {
        evaluateJS("if(typeof showToast === 'function') showToast('已自桌面快捷複製：\(text)');")
    }

    // MARK: - 處理 Deep Link 與情境通知 / 動態島觸發
    func handleDeepLink(url: URL) {
        let urlStr = url.absoluteString
        print("Handling deep link: \(urlStr)")

        if urlStr.contains("spotify-callback") {
            SpotifyRemoteManager.shared.handleCallbackURL(url)
            return
        }

        if urlStr.contains("stop-ios-speech") {
            DispatchQueue.main.async {
                for scene in UIApplication.shared.connectedScenes {
                    guard let windowScene = scene as? UIWindowScene else { continue }
                    for window in windowScene.windows {
                        if let mainVC = window.rootViewController as? MainViewController {
                            mainVC.stopNativeSpeechRecognition()
                            return
                        }
                    }
                }
            }
            return
        }

        if urlStr.contains("voice-assistant") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {
                for scene in UIApplication.shared.connectedScenes {
                    guard let windowScene = scene as? UIWindowScene else { continue }
                    for window in windowScene.windows {
                        if let mainVC = window.rootViewController as? MainViewController {
                            mainVC.webView?.evaluateJavaScript("if(window.switchPage)window.switchPage('dashboard');setTimeout(function(){if(window.startSuperBoardVoiceAssistant)window.startSuperBoardVoiceAssistant();},350);")
                            return
                        }
                    }
                }
            }
            return
        }

        if urlStr.contains("ios-speech") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) {
                for scene in UIApplication.shared.connectedScenes {
                    guard let windowScene = scene as? UIWindowScene else { continue }
                    for window in windowScene.windows {
                        if let mainVC = window.rootViewController as? MainViewController {
                            mainVC.webView?.evaluateJavaScript("if(window.switchPage)window.switchPage('dashboard');")
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { mainVC.startNativeSpeechRecognition() }
                            return
                        }
                    }
                }
            }
            return
        }

        if urlStr.contains("open-photos") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) {
                NotificationManager.evaluateJS("if(window.switchPage)window.switchPage('photos');")
            }
            return
        }

        if urlStr.contains("open-wardrobe") {
            DispatchQueue.main.async {
                for scene in UIApplication.shared.connectedScenes {
                    guard let windowScene = scene as? UIWindowScene else { continue }
                    for window in windowScene.windows {
                        if let mainVC = window.rootViewController as? MainViewController {
                            mainVC.presentWardrobeMiniApp()
                            return
                        }
                    }
                }
            }
            return
        }

        if urlStr.contains("set-app-icon") {
            let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
            let iconName = components?.queryItems?.first(where: { $0.name == "name" })?.value
            AppIconManager.apply(name: iconName) { success, message in
                AppIconManager.report(success: success, message: message)
            }
            return
        }

        if urlStr.contains("shared-inbox") {
            drainSharedInbox()
            return
        }

        if urlStr.contains("start-app-launcher") {
            if #available(iOS 16.2, *) {
                Task { _ = await QuickCopyManager.startAppLauncher() }
            }
            return
        }

        if urlStr.contains("open-goose") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) {
                NotificationManager.evaluateJS("if(window.switchTab)window.switchTab('more');if(window.showMoreSubView)window.showMoreSubView('goose')")
            }
            return
        }

        if urlStr.contains("wallet") {
            let cardKeyword = urlStr.contains("easycard") ? "悠遊卡" : "WALLET_HOME"
            NotificationManager.executeTargetJump(target: cardKeyword)
            return
        }


        if urlStr.contains("start-mrt") {
            if #available(iOS 16.2, *) {
                LiveActivityManager.startTaoyuanMetroActivity()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                    // Suspend removed
                }
            }
            return
        }

        if urlStr.contains("schedule-notification") || urlStr.contains("schedule-card-action") {
            let delay = urlStr.contains("delay=4") ? 4.0 : (urlStr.contains("delay=3") ? 3.0 : 0.0)
            NotificationManager.scheduleCardActionNotification(delay: delay)
            return
        }

        if urlStr.contains("schedule-reply-notification") {
            let delay = urlStr.contains("delay=4") ? 4.0 : (urlStr.contains("delay=3") ? 3.0 : 0.0)
            NotificationManager.scheduleReplyWithStickerNotification(delay: delay)
            return
        }

        if urlStr.contains("check-notification-status") {
            NotificationManager.checkAndReportStatus()
            return
        }

        if urlStr.contains("auth-faceid") {
            BiometricManager.authenticate(reason: "驗證身分以使用卡片") { [weak self] success, err in
                if success {
                    self?.evaluateJS("if(typeof window.onFaceIDSuccess==='function') window.onFaceIDSuccess();")
                } else {
                    let msg = (err ?? "認證取消").replacingOccurrences(of: "'", with: "\\'")
                    self?.evaluateJS("if(typeof window.onFaceIDFailure==='function') window.onFaceIDFailure('\(msg)');")
                }
            }
            return
        }

        if urlStr.contains("open-settings") {
            NotificationManager.openSystemSettings()
            return
        }

        if urlStr.contains("sync-quick-copy") {
            if #available(iOS 16.2, *) {
                var list: [QuickCopyItemData] = []
                if let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
                   let itemsParam = components.queryItems?.first(where: { $0.name == "items" })?.value,
                   let data = itemsParam.data(using: .utf8) {
                    list = (try? JSONDecoder().decode([QuickCopyItemData].self, from: data)) ?? []
                }
                QuickCopyManager.startOrUpdateQuickCopy(items: list)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                    // Suspend removed
                }
            }
            return
        }

        if urlStr.contains("suspend") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                // Suspend removed
            }
            return
        }

        if urlStr.contains("add-copy-pasteboard") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
                if let img = UIPasteboard.general.image, let jpegData = img.jpegData(compressionQuality: 0.6) {
                    let base64 = "data:image/jpeg;base64," + jpegData.base64EncodedString()
                    self?.evaluateJS("if(typeof window.handleSharedPasteboard==='function'){ window.handleSharedPasteboard('\(base64)'); }")
                } else if let txt = UIPasteboard.general.string {
                    if let jsonData = try? JSONSerialization.data(withJSONObject: ["payload": txt]),
                       let jsonString = String(data: jsonData, encoding: .utf8) {
                        self?.evaluateJS("if(typeof window.handleSharedPasteboardJson==='function'){ window.handleSharedPasteboardJson(\(jsonString)); }")
                    }
                }
            }
            return
        }

        // 精確匹配 copy?text=，排除 add-copy
        if urlStr.contains("/copy?text=") || (urlStr.contains("copy?text=") && !urlStr.contains("add-copy")) {
            if let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
               let textParam = components.queryItems?.first(where: { $0.name == "text" })?.value {
                UIPasteboard.general.string = textParam
                showCopiedToast(textParam)
                if #available(iOS 16.2, *) {
                    QuickCopyManager.notifyItemCopied(text: textParam)
                }
            }
        }

        if let encoded = urlStr.addingPercentEncoding(withAllowedCharacters: .alphanumerics) {
            let dispatchJs = { [weak self] in
                self?.evaluateJS("if(typeof window.handleDeepLink==='function'){ window.handleDeepLink(decodeURIComponent('\(encoded)')); }")
            }
            dispatchJs()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { dispatchJs() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { dispatchJs() }
        }
    }

    // 前台接收通知時仍然以橫幅彈出 (直接保證下彈橫幅)
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        print("[Notification] Foreground banner triggered for: \(notification.request.identifier)")
        if #available(iOS 14.0, *) {
            completionHandler([.banner, .list, .sound, .badge])
        } else {
            completionHandler([.alert, .sound, .badge])
        }
    }

    // 點擊通知跳轉與互動回覆處理
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        let actionId = response.actionIdentifier
        print("[Notification] SceneDelegate didReceive action: \(actionId)")
        if response.notification.request.content.userInfo["workflowId"] != nil {
            NotificationManager.recordInteraction(response)
            if actionId == UNNotificationDefaultActionIdentifier { NotificationManager.pendingTarget = "MORE_PAGE" }
            completionHandler()
            return
        }

        if actionId == "ACTION_REPLY", let textResponse = response as? UNTextInputNotificationResponse {
            let replyText = textResponse.userText
            print("[Notification] Received inline reply: \(replyText)")
            NotificationManager.scheduleFeedbackNotification(replyText: replyText)
            DispatchQueue.main.async {
                let escaped = replyText.replacingOccurrences(of: "'", with: "\\'").replacingOccurrences(of: "\n", with: " ")
                NotificationManager.evaluateJS("if(typeof window.onNotificationReply==='function'){ window.onNotificationReply('\(escaped)'); }")
            }
        } else if actionId == "ACTION_OPEN_CARD" {
            DispatchQueue.main.async {
                NotificationManager.executeTargetJump(target: "悠遊卡")
            }
        } else if actionId == "ACTION_OPEN_WALLET" {
            DispatchQueue.main.async {
                NotificationManager.executeTargetJump(target: "WALLET_HOME")
            }
        } else if actionId == UNNotificationDefaultActionIdentifier {
            // 使用者直接點擊通知條本體（未展開按鈕）
            if let urlStr = response.notification.request.content.userInfo["url"] as? String, let url = URL(string: urlStr) {
                handleDeepLink(url: url)
            } else {
                NotificationManager.executeTargetJump(target: "悠遊卡")
            }
        } else if let urlStr = response.notification.request.content.userInfo["url"] as? String, let url = URL(string: urlStr) {
            handleDeepLink(url: url)
        }

        completionHandler()
    }

    func evaluateJS(_ js: String) {
        NotificationManager.evaluateJS(js)
    }
}


private final class CameraLocationProvider: NSObject, CLLocationManagerDelegate {
    static let shared=CameraLocationProvider()
    private let manager=CLLocationManager()
    private var pending=[(CLLocation?)->Void]()
    private var requestInFlight=false
    private override init(){super.init();manager.delegate=self;manager.desiredAccuracy=kCLLocationAccuracyNearestTenMeters}
    func request(_ completion:@escaping(CLLocation?)->Void){
        pending.append(completion)
        switch manager.authorizationStatus {
        case .authorizedAlways,.authorizedWhenInUse: requestLocationIfNeeded()
        case .notDetermined: manager.requestWhenInUseAuthorization()
        default: flush(nil)
        }
    }
    private func requestLocationIfNeeded(){guard !requestInFlight,!pending.isEmpty else{return};requestInFlight=true;manager.requestLocation()}
    private func flush(_ location:CLLocation?){let callbacks=pending;pending.removeAll();requestInFlight=false;callbacks.forEach{$0(location)}}
    func locationManagerDidChangeAuthorization(_ manager:CLLocationManager){if manager.authorizationStatus == .authorizedAlways || manager.authorizationStatus == .authorizedWhenInUse {requestLocationIfNeeded()}else if manager.authorizationStatus != .notDetermined {flush(nil)}}
    func locationManager(_ manager:CLLocationManager,didUpdateLocations locations:[CLLocation]){flush(locations.last)}
    func locationManager(_ manager:CLLocationManager,didFailWithError error:Error){NSLog("[PhotoVaultCamera] location failed: %@",error.localizedDescription);flush(nil)}
}

// MARK: - PhotoVault 原生相機：直接使用 AVFoundation，原始媒體寫入 App Group，不經過系統照片圖庫。
private final class DualCameraCaptureEngine: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {
    let session = AVCaptureMultiCamSession()
    let backPreviewLayer: AVCaptureVideoPreviewLayer
    let frontPreviewLayer: AVCaptureVideoPreviewLayer
    private let backOutput = AVCaptureVideoDataOutput()
    private let frontOutput = AVCaptureVideoDataOutput()
    private let audioOutput = AVCaptureAudioDataOutput()
    private var microphoneInput: AVCaptureDeviceInput?
    private let queue = DispatchQueue(label: "com.superdashboard.dual-camera.capture", qos: .userInitiated)
    private let lock = NSLock()
    private var latestBack: CVPixelBuffer?
    private var latestFront: CVPixelBuffer?
    private var writer: AVAssetWriter?
    private var videoInput: AVAssetWriterInput?
    private var audioInput: AVAssetWriterInput?
    private var adaptor: AVAssetWriterInputPixelBufferAdaptor?
    private var recordingURL: URL?
    private var isRecording = false
    private var writerStarted = false
    private var recordingCompletion: ((URL?) -> Void)?
    private let ciContext = CIContext(options: [.useSoftwareRenderer: false])
    private var backInput: AVCaptureDeviceInput?
    private var frontInput: AVCaptureDeviceInput?
    var backInputDevice: AVCaptureDevice? { backInput?.device }

    override init() {
        backPreviewLayer = AVCaptureVideoPreviewLayer(sessionWithNoConnection: session)
        frontPreviewLayer = AVCaptureVideoPreviewLayer(sessionWithNoConnection: session)
        super.init()
        backPreviewLayer.videoGravity = .resizeAspectFill
        frontPreviewLayer.videoGravity = .resizeAspectFill
    }

    func start(completion: @escaping (Bool, String?) -> Void) {
        queue.async {
            guard AVCaptureMultiCamSession.isMultiCamSupported else { DispatchQueue.main.async { completion(false, "此裝置不支援前後雙鏡頭") }; return }
            self.session.beginConfiguration()
            self.session.sessionPreset = .inputPriority
            guard let back = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
                  let front = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front),
                  self.configureMultiCamFormat(back, maxLongEdge: 1920),
                  self.configureMultiCamFormat(front, maxLongEdge: 1280),
                  let backInput = try? AVCaptureDeviceInput(device: back),
                  let frontInput = try? AVCaptureDeviceInput(device: front),
                  self.session.canAddInput(backInput), self.session.canAddInput(frontInput) else {
                self.session.commitConfiguration(); DispatchQueue.main.async { completion(false, "無法建立前後鏡頭輸入") }; return
            }
            self.backInput = backInput; self.frontInput = frontInput
            self.session.addInputWithNoConnections(backInput); self.session.addInputWithNoConnections(frontInput)
            guard let backPort = backInput.ports(for: .video, sourceDeviceType: back.deviceType, sourceDevicePosition: .back).first,
                  let frontPort = frontInput.ports(for: .video, sourceDeviceType: front.deviceType, sourceDevicePosition: .front).first else {
                self.session.commitConfiguration(); DispatchQueue.main.async { completion(false, "無法取得前後鏡頭影像連接埠") }; return
            }
            self.backOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA)]
            self.frontOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA)]
            self.backOutput.alwaysDiscardsLateVideoFrames = true; self.frontOutput.alwaysDiscardsLateVideoFrames = true
            guard self.session.canAddOutput(self.backOutput), self.session.canAddOutput(self.frontOutput) else {
                self.session.commitConfiguration(); DispatchQueue.main.async { completion(false, "雙鏡頭影像輸出配置失敗") }; return
            }
            self.session.addOutputWithNoConnections(self.backOutput); self.session.addOutputWithNoConnections(self.frontOutput)
            self.backOutput.setSampleBufferDelegate(self, queue: self.queue); self.frontOutput.setSampleBufferDelegate(self, queue: self.queue)
            let backDataConnection = AVCaptureConnection(inputPorts: [backPort], output: self.backOutput)
            let frontDataConnection = AVCaptureConnection(inputPorts: [frontPort], output: self.frontOutput)
            let backPreviewConnection = AVCaptureConnection(inputPort: backPort, videoPreviewLayer: self.backPreviewLayer)
            let frontPreviewConnection = AVCaptureConnection(inputPort: frontPort, videoPreviewLayer: self.frontPreviewLayer)
            guard [backDataConnection, frontDataConnection, backPreviewConnection, frontPreviewConnection].allSatisfy({ self.session.canAddConnection($0) }) else {
                self.session.commitConfiguration(); DispatchQueue.main.async { completion(false, "雙鏡頭預覽連接失敗") }; return
            }
            [backDataConnection, frontDataConnection, backPreviewConnection, frontPreviewConnection].forEach { self.session.addConnection($0) }
            [backDataConnection, backPreviewConnection].forEach { if $0.isVideoOrientationSupported { $0.videoOrientation = .portrait } }
            [frontDataConnection, frontPreviewConnection].forEach { if $0.isVideoOrientationSupported { $0.videoOrientation = .portrait }; $0.automaticallyAdjustsVideoMirroring = false; $0.isVideoMirrored = true }
            self.session.commitConfiguration()
            if AVCaptureDevice.authorizationStatus(for: .audio) == .authorized { _ = self.configureAudioOnQueue() }
            NSLog("[DualCamera] hardwareCost=%.2f systemPressureCost=%.2f", self.session.hardwareCost, self.session.systemPressureCost)
            if self.session.hardwareCost > 1.0 || self.session.systemPressureCost > 1.0 {
                DispatchQueue.main.async { completion(false, "目前裝置負載過高，請稍後再啟用雙鏡頭") }; return
            }
            self.session.startRunning()
            DispatchQueue.main.async { completion(self.session.isRunning, self.session.isRunning ? nil : "雙鏡頭啟動失敗") }
        }
    }

    private func configureMultiCamFormat(_ device: AVCaptureDevice, maxLongEdge: Int32) -> Bool {
        let candidates=device.formats.filter { format in
            guard format.isMultiCamSupported else { return false }
            let d=CMVideoFormatDescriptionGetDimensions(format.formatDescription)
            return max(d.width,d.height) <= maxLongEdge && format.videoSupportedFrameRateRanges.contains { $0.minFrameRate <= 30 && $0.maxFrameRate >= 30 }
        }
        guard let chosen=candidates.max(by:{
            let a=CMVideoFormatDescriptionGetDimensions($0.formatDescription), b=CMVideoFormatDescriptionGetDimensions($1.formatDescription)
            return Int64(a.width)*Int64(a.height) < Int64(b.width)*Int64(b.height)
        }) else { NSLog("[DualCamera] no MultiCam format for %@",device.localizedName); return false }
        do {
            try device.lockForConfiguration(); device.activeFormat=chosen
            device.activeVideoMinFrameDuration=CMTime(value:1,timescale:30); device.activeVideoMaxFrameDuration=CMTime(value:1,timescale:30)
            device.unlockForConfiguration(); return true
        } catch { NSLog("[DualCamera] format setup failed %@: %@",device.localizedName,error.localizedDescription); return false }
    }

    func enableAudio(completion: @escaping (Bool) -> Void) {
        queue.async { let success=self.configureAudioOnQueue(); DispatchQueue.main.async { completion(success) } }
    }

    private func configureAudioOnQueue() -> Bool {
        if microphoneInput != nil { return true }
        guard AVCaptureDevice.authorizationStatus(for:.audio) == .authorized,
              let mic=AVCaptureDevice.default(for:.audio),
              let input=try? AVCaptureDeviceInput(device:mic), session.canAddInput(input) else { return false }
        session.beginConfiguration(); defer { session.commitConfiguration() }
        session.addInputWithNoConnections(input)
        guard let port=input.ports(for:.audio,sourceDeviceType:mic.deviceType,sourceDevicePosition:.unspecified).first,
              session.canAddOutput(audioOutput) else { session.removeInput(input); return false }
        session.addOutputWithNoConnections(audioOutput)
        let connection=AVCaptureConnection(inputPorts:[port],output:audioOutput)
        guard session.canAddConnection(connection) else { session.removeOutput(audioOutput);session.removeInput(input);return false }
        session.addConnection(connection);audioOutput.setSampleBufferDelegate(self,queue:queue);microphoneInput=input;return true
    }

    func updatePreviewFrames(bounds: CGRect) {
        backPreviewLayer.frame = bounds
        let pipWidth = bounds.width * 0.27
        let pipHeight = pipWidth * 4.0 / 3.0
        frontPreviewLayer.frame = CGRect(x: bounds.width - pipWidth - 32, y: 90, width: pipWidth, height: pipHeight)
        frontPreviewLayer.cornerRadius = 18; frontPreviewLayer.masksToBounds = true
        frontPreviewLayer.borderWidth = 2; frontPreviewLayer.borderColor = UIColor.white.withAlphaComponent(0.9).cgColor
    }

    func focus(at layerPoint: CGPoint) {
        guard let device=backInput?.device else{return}
        let point=backPreviewLayer.captureDevicePointConverted(fromLayerPoint:layerPoint)
        do{try device.lockForConfiguration();if device.isFocusPointOfInterestSupported{device.focusPointOfInterest=point;device.focusMode = .continuousAutoFocus};if device.isExposurePointOfInterestSupported{device.exposurePointOfInterest=point;device.exposureMode = .continuousAutoExposure};device.unlockForConfiguration()}catch{NSLog("[DualCamera] focus: %@",error.localizedDescription)}
    }

    func setZoom(_ factor: CGFloat) {
        guard let device = backInput?.device else { return }
        let value = min(max(factor, device.minAvailableVideoZoomFactor), min(device.activeFormat.videoMaxZoomFactor, 8))
        queue.async { do { try device.lockForConfiguration(); device.ramp(toVideoZoomFactor: value, withRate: 10); device.unlockForConfiguration() } catch { NSLog("[DualCamera] zoom: %@", error.localizedDescription) } }
    }

    func capturePhoto() -> Data? {
        lock.lock(); let back = latestBack; let front = latestFront; lock.unlock()
        guard let back, let front, let composed = composite(back: back, front: front), let cg = ciContext.createCGImage(composed, from: composed.extent) else { return nil }
        return UIImage(cgImage: cg).jpegData(compressionQuality: 0.94)
    }

    func startRecording(to url: URL, completion: @escaping (Bool) -> Void) {
        queue.async {
            guard !self.isRecording else { DispatchQueue.main.async { completion(false) }; return }
            do {
                let writer = try AVAssetWriter(outputURL: url, fileType: .mov)
                self.writer = writer; self.recordingURL = url; self.writerStarted = false
                self.videoInput = nil; self.audioInput = nil; self.adaptor = nil
                self.isRecording = true
                DispatchQueue.main.async { completion(true) }
            } catch { NSLog("[DualCamera] writer init: %@", error.localizedDescription); DispatchQueue.main.async { completion(false) } }
        }
    }

    func stopRecording(completion: @escaping (URL?) -> Void) {
        queue.async {
            self.isRecording = false
            guard let writer = self.writer, self.writerStarted else { self.writer?.cancelWriting(); self.writer = nil; DispatchQueue.main.async { completion(nil) }; return }
            self.videoInput?.markAsFinished(); self.audioInput?.markAsFinished()
            self.recordingCompletion = completion
            writer.finishWriting { [weak self] in
                guard let self else { return }
                let url = writer.status == .completed ? self.recordingURL : nil
                if writer.status != .completed { NSLog("[DualCamera] writer finish failed: %@", writer.error?.localizedDescription ?? "unknown") }
                self.writer = nil; self.videoInput = nil; self.audioInput = nil; self.adaptor = nil; self.recordingURL = nil; self.writerStarted = false
                let done = self.recordingCompletion; self.recordingCompletion = nil
                DispatchQueue.main.async { done?(url) }
            }
        }
    }

    func stop(completion: (() -> Void)? = nil) {
        queue.async { if self.session.isRunning { self.session.stopRunning() }; self.backOutput.setSampleBufferDelegate(nil, queue: nil); self.frontOutput.setSampleBufferDelegate(nil, queue: nil); self.audioOutput.setSampleBufferDelegate(nil, queue: nil); DispatchQueue.main.async { completion?() } }
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        if output === backOutput, let pixel = CMSampleBufferGetImageBuffer(sampleBuffer) {
            lock.lock(); latestBack = pixel; let front = latestFront; lock.unlock()
            guard let front, let composed = composite(back: pixel, front: front) else { return }
            appendVideo(composed, presentationTime: CMSampleBufferGetPresentationTimeStamp(sampleBuffer))
        } else if output === frontOutput, let pixel = CMSampleBufferGetImageBuffer(sampleBuffer) {
            lock.lock(); latestFront = pixel; lock.unlock()
        } else if output === audioOutput {
            appendAudio(sampleBuffer)
        }
    }

    private func composite(back: CVPixelBuffer, front: CVPixelBuffer) -> CIImage? {
        let base = CIImage(cvPixelBuffer: back)
        let overlay = CIImage(cvPixelBuffer: front)
        let extent = base.extent
        let targetWidth = extent.width * 0.27
        let targetHeight = targetWidth * 4.0 / 3.0
        let scale = max(targetWidth / overlay.extent.width, targetHeight / overlay.extent.height)
        let scaled = overlay.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        let crop = CGRect(x: scaled.extent.midX - targetWidth/2, y: scaled.extent.midY - targetHeight/2, width: targetWidth, height: targetHeight)
        let pip = scaled.cropped(to: crop).transformed(by: CGAffineTransform(translationX: extent.maxX - targetWidth - 18 - crop.minX, y: extent.maxY - targetHeight - 90 - crop.minY))
        return pip.composited(over: base).cropped(to: extent)
    }

    private func appendVideo(_ image: CIImage, presentationTime: CMTime) {
        guard isRecording, let writer, recordingURL != nil else { return }
        if !writerStarted {
            let width = Int(image.extent.width), height = Int(image.extent.height)
            let settings: [String: Any] = [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height]
            let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings); input.expectsMediaDataInRealTime = true
            let attrs: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA), kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height, kCVPixelBufferIOSurfacePropertiesKey as String: [:]]
            let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: attrs)
            guard writer.canAdd(input) else { isRecording = false; return }
            writer.add(input); self.videoInput = input; self.adaptor = adaptor
            if let audioSettings = audioOutput.recommendedAudioSettingsForAssetWriter(writingTo: .mov) as? [String: Any] {
                let audio = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings); audio.expectsMediaDataInRealTime = true
                if writer.canAdd(audio) { writer.add(audio); audioInput = audio }
            }
            guard writer.startWriting() else { isRecording = false; NSLog("[DualCamera] writer start: %@", writer.error?.localizedDescription ?? "unknown"); return }
            writer.startSession(atSourceTime: presentationTime); writerStarted = true
        }
        guard let input = videoInput, input.isReadyForMoreMediaData, let adaptor, let pool = adaptor.pixelBufferPool else { return }
        var buffer: CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &buffer) == kCVReturnSuccess, let buffer else { return }
        ciContext.render(image, to: buffer, bounds: image.extent, colorSpace: CGColorSpaceCreateDeviceRGB())
        if !adaptor.append(buffer, withPresentationTime: presentationTime) { NSLog("[DualCamera] append video failed: %@", writer.error?.localizedDescription ?? "unknown") }
    }

    private func appendAudio(_ sampleBuffer: CMSampleBuffer) {
        guard isRecording, writerStarted, let writer, writer.status == .writing, let audioInput, audioInput.isReadyForMoreMediaData else { return }
        _ = audioInput.append(sampleBuffer)
    }
}

private final class DashboardCameraViewController: UIViewController, AVCapturePhotoCaptureDelegate, AVCaptureFileOutputRecordingDelegate {
    private let destinationFolder: URL
    private let onCaptured: ([String: Any]?) -> Void
    private let onOpenGallery: () -> Void
    private let session = AVCaptureSession()
    private let photoOutput = AVCapturePhotoOutput()
    private let movieOutput = AVCaptureMovieFileOutput()
    private let sessionQueue = DispatchQueue(label: "com.superdashboard.camera.session")
    private var previewLayer: AVCaptureVideoPreviewLayer!
    private var currentInput: AVCaptureDeviceInput?
    private var audioInput: AVCaptureDeviceInput?
    private var isVideoMode = false
    private var isLiveEnabled = true
    private var isRecording = false
    private var pendingPhotoData: Data?
    private var pendingLiveMovieURL: URL?
    private var waitingForLiveMovie = false
    private var pendingFilename = ""
    private var pendingCaptureID = ""
    private var pendingPhotoExtension = "jpg"
    private var flashEnabled = false
    private var pinchStartZoom: CGFloat = 1.0
    private var recordingStartedAt: Date?
    private var recordingTimer: Timer?
    private var latestPreviewURL: URL?
    private var latestPreviewIsVideo = false
    private var dualEngine: DualCameraCaptureEngine?
    private var isDualMode = false
    private var isDualTransitioning = false
    private let recordingTimeLabel = UILabel()
    private let zoomSlider = UISlider()
    private let zoomValueLabel = UILabel()
    private let focalLengthStack = UIStackView()
    private var shutterInnerLayer: CAShapeLayer?

    private let closeButton = UIButton(type: .system)
    private let shutterButton = UIButton(type: .system)
    private let flipButton = UIButton(type: .system)
    private let flashButton = UIButton(type: .system)
    private let liveButton = UIButton(type: .system)
    private let dualButton = UIButton(type: .system)
    private let modeControl = UISegmentedControl(items: ["照片", "影片"])
    private let hintLabel = UILabel()
    private let recentThumbnailButton = UIButton(type: .custom)

    init(destinationFolder: URL, onOpenGallery: @escaping () -> Void, onCaptured: @escaping ([String: Any]?) -> Void) {
        self.destinationFolder = destinationFolder
        self.onOpenGallery = onOpenGallery
        self.onCaptured = onCaptured
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override var prefersStatusBarHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        configureControls()
        configurePreview()
        let focusTap = UITapGestureRecognizer(target: self, action: #selector(focusAtPoint(_:)))
        view.addGestureRecognizer(focusTap)
        let zoomPinch = UIPinchGestureRecognizer(target: self, action: #selector(zoomWithPinch(_:)))
        view.addGestureRecognizer(zoomPinch)
        let swipeRight = UISwipeGestureRecognizer(target: self, action: #selector(swipeToVideo))
        swipeRight.direction = .right
        view.addGestureRecognizer(swipeRight)
        requestCameraAccessAndStart()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        sessionQueue.async { [weak self] in
            guard let self else { return }
            if !self.session.isRunning { self.session.startRunning() }
            DispatchQueue.main.async { self.shutterButton.isEnabled = true; self.shutterButton.alpha = 1 }
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer.frame = view.bounds
        dualEngine?.updatePreviewFrames(bounds: view.bounds)
        let inset = shutterButton.bounds.insetBy(dx: 9, dy: 9)
        shutterInnerLayer?.frame = shutterButton.bounds
        if isRecording {
            shutterInnerLayer?.fillColor = UIColor.systemRed.cgColor
            shutterInnerLayer?.path = UIBezierPath(roundedRect: shutterButton.bounds.insetBy(dx: 23, dy: 23), cornerRadius: 5).cgPath
        } else {
            shutterInnerLayer?.fillColor = UIColor.white.cgColor
            shutterInnerLayer?.path = UIBezierPath(ovalIn: inset).cgPath
        }
    }

    private func configurePreview() {
        previewLayer = AVCaptureVideoPreviewLayer(session: session)
        previewLayer.videoGravity = .resizeAspectFill
        view.layer.insertSublayer(previewLayer, at: 0)
    }

    private func configureControls() {
        func style(_ button: UIButton, title: String? = nil, symbol: String? = nil) {
            if let title { button.setTitle(title, for: .normal) }
            if let symbol { button.setImage(UIImage(systemName: symbol), for: .normal) }
            button.tintColor = .white
            button.backgroundColor = UIColor.black.withAlphaComponent(0.38)
            button.layer.cornerRadius = 22
            button.clipsToBounds = true
            button.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(button)
        }
        style(closeButton, symbol: "xmark")
        style(flipButton, symbol: "camera.rotate")
        style(flashButton, symbol: "bolt.slash")
        style(liveButton, title: "● LIVE")
        style(dualButton, title: "雙鏡 OFF")
        dualButton.titleLabel?.font = .systemFont(ofSize: 12, weight: .semibold)
        dualButton.layer.cornerRadius = 14
        dualButton.addTarget(self, action: #selector(openDualCapture), for: .touchUpInside)
        recentThumbnailButton.translatesAutoresizingMaskIntoConstraints = false
        recentThumbnailButton.backgroundColor = UIColor.black.withAlphaComponent(0.45)
        recentThumbnailButton.layer.cornerRadius = 9
        recentThumbnailButton.layer.borderWidth = 1.5
        recentThumbnailButton.layer.borderColor = UIColor.white.withAlphaComponent(0.85).cgColor
        recentThumbnailButton.clipsToBounds = true
        recentThumbnailButton.setImage(UIImage(systemName: "photo"), for: .normal)
        recentThumbnailButton.addTarget(self, action: #selector(openRecentPreview), for: .touchUpInside)
        recentThumbnailButton.tintColor = .white
        recentThumbnailButton.imageView?.contentMode = .scaleAspectFill
        view.addSubview(recentThumbnailButton)
        liveButton.titleLabel?.font = .systemFont(ofSize: 13, weight: .bold)
        liveButton.backgroundColor = UIColor.systemYellow.withAlphaComponent(0.92)
        liveButton.setTitleColor(.black, for: .normal)
        liveButton.layer.cornerRadius = 16
        style(shutterButton)
        shutterButton.backgroundColor = .clear
        shutterButton.layer.cornerRadius = 37
        shutterButton.layer.borderWidth = 5
        shutterButton.layer.borderColor = UIColor.white.withAlphaComponent(0.95).cgColor
        let innerRing = CAShapeLayer()
        innerRing.fillColor = UIColor.white.cgColor
        innerRing.strokeColor = UIColor.clear.cgColor
        innerRing.lineWidth = 0
        shutterButton.layer.addSublayer(innerRing)
        shutterInnerLayer = innerRing
        shutterButton.layer.shadowColor = UIColor.black.cgColor
        shutterButton.layer.shadowOpacity = 0.35
        shutterButton.layer.shadowRadius = 8
        shutterButton.layer.shadowOffset = CGSize(width: 0, height: 2)
        shutterButton.addTarget(self, action: #selector(shutterPressed), for: .touchUpInside)
        closeButton.addTarget(self, action: #selector(closePressed), for: .touchUpInside)
        flipButton.addTarget(self, action: #selector(flipCamera), for: .touchUpInside)
        flashButton.addTarget(self, action: #selector(toggleFlash), for: .touchUpInside)
        liveButton.addTarget(self, action: #selector(toggleLive), for: .touchUpInside)

        modeControl.selectedSegmentIndex = 0
        modeControl.selectedSegmentTintColor = .white
        modeControl.setTitleTextAttributes([.foregroundColor: UIColor.black], for: .selected)
        modeControl.setTitleTextAttributes([.foregroundColor: UIColor.white], for: .normal)
        modeControl.backgroundColor = UIColor.black.withAlphaComponent(0.45)
        modeControl.translatesAutoresizingMaskIntoConstraints = false
        modeControl.addTarget(self, action: #selector(modeChanged), for: .valueChanged)
        view.addSubview(modeControl)

        recordingTimeLabel.text = "00:00"
        recordingTimeLabel.textColor = .white
        recordingTimeLabel.font = .monospacedDigitSystemFont(ofSize: 15, weight: .semibold)
        recordingTimeLabel.textAlignment = .center
        recordingTimeLabel.isHidden = true
        recordingTimeLabel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(recordingTimeLabel)

        zoomSlider.minimumValue = 0.5
        zoomSlider.maximumValue = 5
        zoomSlider.value = 1
        zoomSlider.minimumTrackTintColor = .white
        zoomSlider.maximumTrackTintColor = UIColor.white.withAlphaComponent(0.35)
        zoomSlider.translatesAutoresizingMaskIntoConstraints = false
        zoomSlider.addTarget(self, action: #selector(zoomSliderChanged), for: .valueChanged)
        zoomSlider.isHidden = false
        view.addSubview(zoomSlider)
        focalLengthStack.axis = .horizontal; focalLengthStack.alignment = .center; focalLengthStack.distribution = .equalSpacing; focalLengthStack.spacing = 10; focalLengthStack.translatesAutoresizingMaskIntoConstraints = false
        [(50,"0.5×"),(100,"1×"),(200,"2×"),(400,"4×"),(800,"8×")].forEach { factor,title in
            let b=UIButton(type:.system); b.setTitle(title,for:.normal); b.setTitleColor(.white,for:.normal); b.titleLabel?.font = .systemFont(ofSize:12,weight:.semibold); b.tag=factor; b.addTarget(self,action:#selector(selectFocalLength(_:)),for:.touchUpInside); focalLengthStack.addArrangedSubview(b)
        }
        view.addSubview(focalLengthStack)
        zoomValueLabel.text = "1×"
        zoomValueLabel.textColor = .white
        zoomValueLabel.font = .systemFont(ofSize: 12, weight: .bold)
        zoomValueLabel.textAlignment = .center
        zoomValueLabel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(zoomValueLabel)

        hintLabel.text = "原況照片已開啟"
        hintLabel.textColor = .white
        hintLabel.font = .systemFont(ofSize: 12, weight: .medium)
        hintLabel.textAlignment = .center
        hintLabel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(hintLabel)

        NSLayoutConstraint.activate([
            closeButton.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 18),
            closeButton.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
            closeButton.widthAnchor.constraint(equalToConstant: 44), closeButton.heightAnchor.constraint(equalToConstant: 44),
            flashButton.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -18),
            flashButton.topAnchor.constraint(equalTo: closeButton.topAnchor),
            flashButton.widthAnchor.constraint(equalToConstant: 44), flashButton.heightAnchor.constraint(equalToConstant: 44),
            liveButton.leadingAnchor.constraint(equalTo: closeButton.trailingAnchor, constant: 12),
            liveButton.centerYAnchor.constraint(equalTo: closeButton.centerYAnchor),
            liveButton.heightAnchor.constraint(equalToConstant: 32), liveButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 74),
            dualButton.trailingAnchor.constraint(equalTo: flashButton.leadingAnchor, constant: -10), dualButton.centerYAnchor.constraint(equalTo: closeButton.centerYAnchor), dualButton.heightAnchor.constraint(equalToConstant: 30), dualButton.widthAnchor.constraint(equalToConstant: 66),
            recordingTimeLabel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            recordingTimeLabel.bottomAnchor.constraint(equalTo: shutterButton.topAnchor, constant: -10),
            recordingTimeLabel.heightAnchor.constraint(equalToConstant: 20),
            zoomSlider.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            zoomSlider.bottomAnchor.constraint(equalTo: focalLengthStack.topAnchor, constant: -5),
            zoomSlider.widthAnchor.constraint(equalToConstant: 220),
            focalLengthStack.centerXAnchor.constraint(equalTo: view.centerXAnchor), focalLengthStack.bottomAnchor.constraint(equalTo: modeControl.topAnchor, constant: -42), focalLengthStack.widthAnchor.constraint(equalToConstant: 224), focalLengthStack.heightAnchor.constraint(equalToConstant: 28),
            zoomValueLabel.trailingAnchor.constraint(equalTo: focalLengthStack.leadingAnchor, constant: -8),
            zoomValueLabel.centerYAnchor.constraint(equalTo: focalLengthStack.centerYAnchor),
            zoomValueLabel.widthAnchor.constraint(equalToConstant: 30),
            modeControl.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            modeControl.bottomAnchor.constraint(equalTo: shutterButton.topAnchor, constant: -28),
            modeControl.widthAnchor.constraint(equalToConstant: 160), modeControl.heightAnchor.constraint(equalToConstant: 34),
            shutterButton.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            shutterButton.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -24),
            shutterButton.widthAnchor.constraint(equalToConstant: 74), shutterButton.heightAnchor.constraint(equalToConstant: 74),
            flipButton.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -22),
            flipButton.centerYAnchor.constraint(equalTo: shutterButton.centerYAnchor),
            flipButton.widthAnchor.constraint(equalToConstant: 48), flipButton.heightAnchor.constraint(equalToConstant: 48),
            hintLabel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            hintLabel.bottomAnchor.constraint(equalTo: modeControl.topAnchor, constant: -14),
            recentThumbnailButton.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 22),
            recentThumbnailButton.centerYAnchor.constraint(equalTo: shutterButton.centerYAnchor),
            recentThumbnailButton.widthAnchor.constraint(equalToConstant: 54), recentThumbnailButton.heightAnchor.constraint(equalToConstant: 54)
        ])
        updateLiveButton()
    }

    private func requestCameraAccessAndStart() {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: configureSession()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                DispatchQueue.main.async {
                    guard let self else { return }
                    if granted { self.configureSession() } else { self.showCameraError("請在設定中允許超級儀表板使用相機") }
                }
            }
        default: showCameraError("請在 iPhone 設定中允許超級儀表板使用相機")
        }
    }

    private func configureSession() {
        sessionQueue.async { [weak self] in
            guard let self else { return }
            self.session.beginConfiguration()
            self.session.sessionPreset = .photo
            if let input = self.currentInput { self.session.removeInput(input) }
            let device = AVCaptureDevice.default(.builtInTripleCamera, for: .video, position: .back)
                ?? AVCaptureDevice.default(.builtInDualWideCamera, for: .video, position: .back)
                ?? AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back)
            guard let device,
                  let input = try? AVCaptureDeviceInput(device: device), self.session.canAddInput(input) else {
                self.session.commitConfiguration()
                DispatchQueue.main.async { self.showCameraError("無法啟動相機") }
                return
            }
            self.session.addInput(input)
            self.currentInput = input
            DispatchQueue.main.async {
                self.zoomSlider.minimumValue = Float(device.minAvailableVideoZoomFactor)
                self.zoomSlider.maximumValue = Float(min(device.activeFormat.videoMaxZoomFactor, 8.0))
                self.zoomSlider.value = 1
                self.zoomValueLabel.text = "1×"
            }
            if self.session.canAddOutput(self.photoOutput) && !self.session.outputs.contains(self.photoOutput) { self.session.addOutput(self.photoOutput) }
            if self.session.outputs.contains(self.movieOutput) { self.session.removeOutput(self.movieOutput) }
            if let audio = self.audioInput { self.session.removeInput(audio); self.audioInput = nil }
            self.session.commitConfiguration()
            self.session.startRunning()
            let liveSupported = self.photoOutput.isLivePhotoCaptureSupported
            if liveSupported { self.photoOutput.isLivePhotoCaptureEnabled = true }
            NSLog("[PhotoVaultCamera] livePhotoSupported=%@, enabled=%@, preset=%@, device=%@", String(liveSupported), String(self.photoOutput.isLivePhotoCaptureEnabled), String(describing: self.session.sessionPreset), device.localizedName)
            DispatchQueue.main.async {
                NSLog("[PhotoVaultCamera] photoOutput=%@ movieOutput=%@ multicam=%@", String(describing: self.photoOutput.connections.count), String(describing: self.movieOutput.connections.count), String(AVCaptureMultiCamSession.isMultiCamSupported))
            self.isLiveEnabled = liveSupported
                self.liveButton.isEnabled = liveSupported
                self.liveButton.alpha = liveSupported ? 1 : 0.45
                self.updateLiveButton()
                if !liveSupported { self.hintLabel.text = "此相機配置暫不支援原況拍攝" }
            }
        }
    }

    @objc private func closePressed() {
        if isRecording { shutterPressed(); return }
        dualEngine?.stop(); dualEngine=nil; isDualMode=false
        sessionQueue.async { self.session.stopRunning() }
        dismiss(animated: true)
    }

    @objc private func focusAtPoint(_ gesture: UITapGestureRecognizer) {
        let point = gesture.location(in: view)
        if isDualMode { dualEngine?.focus(at: point); return }
        let devicePoint = previewLayer.captureDevicePointConverted(fromLayerPoint: point)
        guard let device = currentInput?.device else { return }
        do {
            try device.lockForConfiguration()
            if device.isFocusPointOfInterestSupported {
                device.focusPointOfInterest = devicePoint
                device.focusMode = .continuousAutoFocus
            }
            if device.isExposurePointOfInterestSupported {
                device.exposurePointOfInterest = devicePoint
                device.exposureMode = .continuousAutoExposure
            }
            device.unlockForConfiguration()
        } catch { NSLog("[PhotoVaultCamera] focus adjustment failed: %@", error.localizedDescription) }
    }

    @objc private func selectFocalLength(_ sender: UIButton) {
        guard let device=(isDualMode ? dualEngine?.backInputDevice : currentInput?.device) else{return}
        let requested=CGFloat(sender.tag)/100
        let zoom=min(max(requested,device.minAvailableVideoZoomFactor),min(device.activeFormat.videoMaxZoomFactor,8.0))
        do{try device.lockForConfiguration();device.ramp(toVideoZoomFactor:zoom,withRate:8);device.unlockForConfiguration()}catch{NSLog("[PhotoVaultCamera] focal selection failed: %@",error.localizedDescription)}
        zoomSlider.value=Float(zoom);zoomValueLabel.text=String(format:"%.1f×",zoom)
        focalLengthStack.arrangedSubviews.compactMap{$0 as? UIButton}.forEach{$0.backgroundColor=$0.tag==sender.tag ? UIColor.white.withAlphaComponent(0.22) : .clear;$0.layer.cornerRadius=10}
    }

    @objc private func zoomSliderChanged() {
        guard let device = isDualMode ? dualEngine?.backInputDevice : currentInput?.device else { return }
        let requested = CGFloat(zoomSlider.value)
        let zoom = min(max(requested, device.minAvailableVideoZoomFactor), min(device.activeFormat.videoMaxZoomFactor, 8.0))
        do { try device.lockForConfiguration(); device.ramp(toVideoZoomFactor: zoom, withRate: 10); device.unlockForConfiguration() }
        catch { NSLog("[PhotoVaultCamera] slider zoom failed: %@", error.localizedDescription) }
        zoomValueLabel.text = String(format: "%.1f×", zoom)
    }

    @objc private func openDualCapture() {
        if isRecording { showCameraError("請先停止錄影，再切換雙鏡頭"); return }
        guard !isDualTransitioning else { return }
        isDualTransitioning = true
        if isDualMode {
            let oldEngine=dualEngine; dualEngine=nil; isDualMode=false
            oldEngine?.stop { [weak self] in
                guard let self else{return}
                oldEngine?.backPreviewLayer.removeFromSuperlayer(); oldEngine?.frontPreviewLayer.removeFromSuperlayer()
                self.previewLayer.isHidden=false; self.dualButton.setTitle("雙鏡 OFF",for:.normal); self.isDualTransitioning=false
                self.sessionQueue.async { [weak self] in guard let self else{return}; if !self.session.isRunning { self.session.startRunning() } }
                self.liveButton.isEnabled=true; self.flashButton.isEnabled=true; self.flipButton.isEnabled=true; self.updateLiveButton()
                if let device=self.currentInput?.device { self.zoomSlider.minimumValue=Float(device.minAvailableVideoZoomFactor);self.zoomSlider.maximumValue=Float(min(device.activeFormat.videoMaxZoomFactor,8));self.zoomSlider.value=Float(device.videoZoomFactor);if let ultra=self.focalLengthStack.arrangedSubviews.first as? UIButton { ultra.isEnabled=device.minAvailableVideoZoomFactor < 0.75;ultra.alpha=ultra.isEnabled ? 1 : 0.35 } }
            }
            return
        }
        guard AVCaptureMultiCamSession.isMultiCamSupported else { isDualTransitioning=false; showCameraError("此裝置不支援前後雙鏡頭同時拍攝"); return }
        sessionQueue.async { [weak self] in
            guard let self else{return}; if self.session.isRunning { self.session.stopRunning() }
            let engine=DualCameraCaptureEngine()
            engine.start { [weak self] success,message in
                guard let self else { engine.stop(); return }
                guard success else { self.isDualTransitioning=false; self.sessionQueue.async { if !self.session.isRunning { self.session.startRunning() } }; self.showCameraError(message ?? "雙鏡頭啟動失敗"); return }
                self.isDualTransitioning=false; self.dualEngine=engine; self.isDualMode=true; self.previewLayer.isHidden=true
                self.view.layer.insertSublayer(engine.backPreviewLayer, above:self.previewLayer)
                self.view.layer.insertSublayer(engine.frontPreviewLayer, above:engine.backPreviewLayer)
                engine.updatePreviewFrames(bounds:self.view.bounds)
                self.dualButton.setTitle("雙鏡 ON",for:.normal); self.liveButton.isEnabled=false; self.flashButton.isEnabled=false; self.flipButton.isEnabled=false
                let minZoom=engine.backInputDevice?.minAvailableVideoZoomFactor ?? 1
                self.zoomSlider.minimumValue=Float(minZoom);self.zoomSlider.maximumValue=Float(min(engine.backInputDevice?.activeFormat.videoMaxZoomFactor ?? 8,8));self.zoomSlider.value=1
                if let ultra=self.focalLengthStack.arrangedSubviews.first as? UIButton { ultra.isEnabled=minZoom < 0.75; ultra.alpha=ultra.isEnabled ? 1 : 0.35 }
                self.hintLabel.text="後鏡頭主畫面・前鏡頭子母畫面"
            }
        }
    }

    @objc private func openRecentPreview() {
        if isRecording { shutterPressed(); return }
        guard latestPreviewURL != nil else { showCameraError("尚未拍攝照片或影片"); return }
        if isDualMode { let old=dualEngine; dualEngine=nil; isDualMode=false; old?.stop { old?.backPreviewLayer.removeFromSuperlayer(); old?.frontPreviewLayer.removeFromSuperlayer(); self.dismiss(animated:true){self.onOpenGallery()} }; return }
        sessionQueue.async { [weak self] in
            guard let self else { return }
            if self.session.isRunning { self.session.stopRunning() }
            DispatchQueue.main.async { self.dismiss(animated:true) { self.onOpenGallery() } }
        }
    }

    @objc private func zoomWithPinch(_ gesture: UIPinchGestureRecognizer) {
        guard let device = isDualMode ? dualEngine?.backInputDevice : currentInput?.device else { return }
        if gesture.state == .began { pinchStartZoom = device.videoZoomFactor }
        let desired = min(max(pinchStartZoom * gesture.scale, device.minAvailableVideoZoomFactor), min(device.activeFormat.videoMaxZoomFactor, 8.0))
        do {
            try device.lockForConfiguration()
            device.ramp(toVideoZoomFactor: desired, withRate: 10)
            device.unlockForConfiguration()
        } catch { NSLog("[PhotoVaultCamera] zoom adjustment failed: %@", error.localizedDescription) }
    }

    @objc private func flipCamera() {
        sessionQueue.async { [weak self] in
            guard let self, let old = self.currentInput else { return }
            let nextPosition: AVCaptureDevice.Position = old.device.position == .back ? .front : .back
            guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: nextPosition),
                  let input = try? AVCaptureDeviceInput(device: device) else { return }
            self.session.beginConfiguration()
            self.session.removeInput(old)
            if self.session.canAddInput(input) { self.session.addInput(input); self.currentInput = input }
            else { self.session.addInput(old) }
            self.session.commitConfiguration()
        }
    }

    @objc private func toggleFlash() {
        flashEnabled.toggle()
        flashButton.setImage(UIImage(systemName: flashEnabled ? "bolt.fill" : "bolt.slash"), for: .normal)
        if isVideoMode, let device = currentInput?.device, device.hasTorch {
            try? device.lockForConfiguration()
            device.torchMode = flashEnabled ? .on : .off
            device.unlockForConfiguration()
        }
    }

    @objc private func toggleLive() {
        guard photoOutput.isLivePhotoCaptureSupported else { showCameraError("此裝置目前不支援原況照片拍攝"); return }
        isLiveEnabled.toggle()
        updateLiveButton()
    }

    private func updateLiveButton() {
        liveButton.isHidden = isVideoMode
        liveButton.alpha = isLiveEnabled ? 1 : 0.55
        liveButton.setTitle(isLiveEnabled ? "● LIVE" : "LIVE 關閉", for: .normal)
        hintLabel.text = isVideoMode ? "影片將直接儲存至儀表板相片庫" : (isLiveEnabled ? "原況照片已開啟" : "原況照片已關閉")
    }

    @objc private func swipeToVideo() {
        guard !isRecording else { return }
        modeControl.selectedSegmentIndex = 1
        modeChanged()
    }

    @objc private func modeChanged() {
        isVideoMode = modeControl.selectedSegmentIndex == 1
        if isDualMode {
            if isVideoMode {
                switch AVCaptureDevice.authorizationStatus(for:.audio) {
                case .authorized:
                    shutterButton.isEnabled=false
                    dualEngine?.enableAudio { [weak self] ok in guard let self else{return};self.shutterButton.isEnabled=true;if !ok { self.showCameraError("無法啟用雙鏡頭錄音") } }
                case .notDetermined:
                    shutterButton.isEnabled=false
                    AVCaptureDevice.requestAccess(for:.audio) { [weak self] granted in
                        guard let self else{return}
                        if granted { self.dualEngine?.enableAudio { ok in self.shutterButton.isEnabled=true;if !ok { self.showCameraError("無法啟用雙鏡頭錄音") } } }
                        else { DispatchQueue.main.async { self.shutterButton.isEnabled=true;self.modeControl.selectedSegmentIndex=0;self.isVideoMode=false;self.showCameraError("未允許麥克風，無法錄製有聲雙鏡影片") } }
                    }
                default: shutterButton.isEnabled=true;modeControl.selectedSegmentIndex=0;isVideoMode=false;showCameraError("請允許麥克風，才能錄製有聲雙鏡影片")
                }
            }
            updateLiveButton(); shutterButton.backgroundColor = .clear; shutterInnerLayer?.fillColor = UIColor.white.cgColor
            hintLabel.text = isVideoMode ? "雙鏡子母畫面錄影" : "雙鏡子母畫面拍照"
            return
        }
        if isVideoMode {
            switch AVCaptureDevice.authorizationStatus(for: .audio) {
            case .authorized: addMicrophoneInput()
            case .notDetermined:
                AVCaptureDevice.requestAccess(for: .audio) { [weak self] granted in
                    guard let self else { return }
                    if granted { self.addMicrophoneInput() }
                    else { DispatchQueue.main.async { self.modeControl.selectedSegmentIndex = 0; self.isVideoMode = false; self.updateLiveButton(); self.showCameraError("未允許麥克風，無法錄製有聲影片") } }
                }
            default:
                modeControl.selectedSegmentIndex = 0
                isVideoMode = false
                showCameraError("請在 iPhone 設定中允許麥克風，才能錄製有聲影片")
            }
        }
        sessionQueue.async { [weak self] in
            guard let self else { return }
            self.session.beginConfiguration()
            self.session.sessionPreset = self.isVideoMode ? .high : .photo
            if self.isVideoMode {
                if !self.session.outputs.contains(self.movieOutput), self.session.canAddOutput(self.movieOutput) { self.session.addOutput(self.movieOutput) }
            } else if self.session.outputs.contains(self.movieOutput) { self.session.removeOutput(self.movieOutput) }
            self.session.commitConfiguration()
            if !self.isVideoMode {
                let supported=self.photoOutput.isLivePhotoCaptureSupported
                self.photoOutput.isLivePhotoCaptureEnabled=supported
                DispatchQueue.main.async { self.isLiveEnabled=supported; self.updateLiveButton(); if !supported { self.hintLabel.text="目前相機配置無法拍攝原況照片" } }
            }
        }
        updateLiveButton()
        shutterButton.backgroundColor = .clear
        shutterInnerLayer?.fillColor = UIColor.white.cgColor
    }

    private func addMicrophoneInput() {
        sessionQueue.async { [weak self] in
            guard let self, self.audioInput == nil,
                  let microphone = AVCaptureDevice.default(for: .audio),
                  let input = try? AVCaptureDeviceInput(device: microphone), self.session.canAddInput(input) else { return }
            self.session.beginConfiguration(); self.session.addInput(input); self.audioInput = input; self.session.commitConfiguration()
        }
    }

    @objc private func shutterPressed() {
        if isDualMode { handleDualShutter(); return }
        guard !isRecording else { movieOutput.stopRecording(); return }
        if isVideoMode {
            let url = FileManager.default.temporaryDirectory.appendingPathComponent("DashboardVideo-\(UUID().uuidString).mov")
            isRecording = true
            modeControl.isEnabled = false
            recordingStartedAt = Date()
            recordingTimeLabel.isHidden = false
            recordingTimeLabel.textColor = .systemRed
            recordingTimeLabel.text = "00:00"
            shutterButton.backgroundColor = .clear
            shutterButton.layer.cornerRadius = 37
            shutterButton.layer.borderWidth = 5
            recordingTimeLabel.textColor = .systemRed
            recordingTimeLabel.font = .monospacedDigitSystemFont(ofSize: 16, weight: .bold)
            shutterInnerLayer?.isHidden = false
            shutterInnerLayer?.fillColor = UIColor.systemRed.cgColor
            shutterInnerLayer?.path = UIBezierPath(roundedRect: shutterButton.bounds.insetBy(dx: 23, dy: 23), cornerRadius: 5).cgPath
            recordingTimer?.invalidate()
            recordingTimer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
                guard let self, let started = self.recordingStartedAt else { return }
                let seconds = Int(Date().timeIntervalSince(started))
                self.recordingTimeLabel.text = String(format: "%02d:%02d", seconds / 60, seconds % 60)
            }
            movieOutput.startRecording(to: url, recordingDelegate: self)
            return
        }
        let id = UUID().uuidString
        pendingCaptureID = id
        pendingPhotoData = nil
        pendingLiveMovieURL = nil
        waitingForLiveMovie = isLiveEnabled && photoOutput.isLivePhotoCaptureSupported && photoOutput.isLivePhotoCaptureEnabled
        // Live Photo 使用 JPEG still；避免 HEVC 靜態影像編碼與配對 MOV 的擷取組合造成裝置端失敗。
        let supportsHEVC = !waitingForLiveMovie && photoOutput.availablePhotoCodecTypes.contains(.hevc)
        pendingPhotoExtension = supportsHEVC ? "heic" : "jpg"
        pendingFilename = "IMG_\(Int(Date().timeIntervalSince1970))_\(id.prefix(6)).\(pendingPhotoExtension)"
        let settings: AVCapturePhotoSettings
        if supportsHEVC { settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.hevc]) }
        else { settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.jpeg]) }
        if let device = currentInput?.device, device.hasFlash { settings.flashMode = flashEnabled ? .on : .off }
        if waitingForLiveMovie {
            settings.livePhotoMovieFileURL = FileManager.default.temporaryDirectory.appendingPathComponent("Live-\(id).mov")
        }
        shutterButton.alpha = 0.55
        guard photoOutput.connections.contains(where:{$0.isEnabled}) else { waitingForLiveMovie=false; shutterButton.alpha=1; showCameraError("相機輸出尚未就緒，請稍後再拍"); return }
        photoOutput.capturePhoto(with: settings, delegate: self)
    }

    private func publishCapturedRecord(_ record: [String: Any]) {
        onCaptured(record)
        CameraLocationProvider.shared.request { [weak self] location in
            guard let self, let coordinate=location?.coordinate else { return }
            var updated=record; updated["location"]=String(format:"%.5f, %.5f",coordinate.latitude,coordinate.longitude)
            DispatchQueue.main.async { self.onCaptured(updated) }
        }
    }

    private func handleDualShutter() {
        guard let engine=dualEngine else { showCameraError("雙鏡頭尚未就緒"); return }
        if isVideoMode {
            if !isRecording {
                let url=destinationFolder.appendingPathComponent("DUAL_\(Int(Date().timeIntervalSince1970)).mov")
                engine.startRecording(to:url){[weak self] success in
                    guard let self else{return}; guard success else{self.showCameraError("無法開始雙鏡錄影");return}
                    self.isRecording=true;self.modeControl.isEnabled=false;self.recordingStartedAt=Date();self.recordingTimeLabel.isHidden=false;self.recordingTimeLabel.textColor = .systemRed;self.recordingTimeLabel.text="00:00";self.shutterButton.layer.cornerRadius=37;self.shutterButton.layer.borderWidth=5;self.shutterInnerLayer?.fillColor=UIColor.systemRed.cgColor;self.shutterInnerLayer?.path=UIBezierPath(roundedRect:self.shutterButton.bounds.insetBy(dx:23,dy:23),cornerRadius:5).cgPath
                    self.recordingTimer?.invalidate();self.recordingTimer=Timer.scheduledTimer(withTimeInterval:0.2,repeats:true){[weak self]_ in guard let self,let start=self.recordingStartedAt else{return};let t=Int(Date().timeIntervalSince(start));self.recordingTimeLabel.text=String(format:"%02d:%02d",t/60,t%60)}
                }
            } else {
                engine.stopRecording{[weak self] url in
                    guard let self else{return};self.isRecording=false;self.modeControl.isEnabled=true;self.recordingTimer?.invalidate();self.recordingTimer=nil;self.recordingStartedAt=nil;self.recordingTimeLabel.isHidden=true;self.recordingTimeLabel.textColor = .white;self.shutterInnerLayer?.fillColor=UIColor.white.cgColor;self.shutterInnerLayer?.path=UIBezierPath(ovalIn:self.shutterButton.bounds.insetBy(dx:9,dy:9)).cgPath
                    guard let url else{self.showCameraError("雙鏡影片儲存失敗");return}
                    let filename=url.lastPathComponent;let destination=self.destinationFolder.appendingPathComponent(filename)
                    do{if url != destination { if FileManager.default.fileExists(atPath:destination.path){try FileManager.default.removeItem(at:destination)};try FileManager.default.copyItem(at:url,to:destination) }
                        let asset=AVURLAsset(url:destination);let seconds=CMTimeGetSeconds(asset.duration);let duration=seconds.isFinite ? String(format:"%02d:%02d",Int(seconds)/60,Int(seconds)%60):""
                        let gen=AVAssetImageGenerator(asset:asset);gen.appliesPreferredTrackTransform=true;let frame=try? gen.copyCGImage(at:.zero,actualTime:nil);let thumb=frame.flatMap{UIImage(cgImage:$0).jpegData(compressionQuality:0.75)} ?? Data();let movie=try Data(contentsOf:destination)
                        let record:[String:Any] = ["id":"dual-\(UUID().uuidString)","filename":filename,"mediaType":"video","source":"native-camera","isLive":false,"dataUrl":"data:image/jpeg;base64,\(thumb.base64EncodedString())","videoUrl":"data:video/quicktime;base64,\(movie.base64EncodedString())","duration":duration,"size":movie.count,"createdAt":Date().timeIntervalSince1970*1000,"album":"全部相片"]
                        self.latestPreviewURL=destination;self.latestPreviewIsVideo=true;self.publishCapturedRecord(record);self.recentThumbnailButton.setImage(UIImage(data:thumb),for:.normal);self.hintLabel.text="雙鏡子母影片已儲存"
                    }catch{self.showCameraError("無法儲存雙鏡影片：\(error.localizedDescription)")}
                }
            }
            return
        }
        guard let data=engine.capturePhoto(),let image=UIImage(data:data) else{showCameraError("雙鏡頭畫面尚未就緒");return}
        let filename="DUAL_IMG_\(Int(Date().timeIntervalSince1970)).jpg";let url=destinationFolder.appendingPathComponent(filename)
        do{try data.write(to:url,options:.atomic);let thumb=image.jpegData(compressionQuality:0.78) ?? data;let record:[String:Any] = ["id":"dual-\(UUID().uuidString)","filename":filename,"mediaType":"image","source":"native-camera","isLive":false,"dataUrl":"data:image/jpeg;base64,\(data.base64EncodedString())","thumbnailUrl":"data:image/jpeg;base64,\(thumb.base64EncodedString())","size":data.count,"width":image.cgImage?.width ?? 0,"height":image.cgImage?.height ?? 0,"createdAt":Date().timeIntervalSince1970*1000,"album":"全部相片"]
            latestPreviewURL=url;latestPreviewIsVideo=false;publishCapturedRecord(record);recentThumbnailButton.setImage(UIImage(data:thumb),for:.normal);UIImpactFeedbackGenerator(style:.medium).impactOccurred()
        }catch{showCameraError("無法儲存雙鏡照片：\(error.localizedDescription)")}
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        DispatchQueue.main.async {
            guard error == nil, let data = photo.fileDataRepresentation() else { self.showCameraError("拍攝失敗，請再試一次"); return }
            self.pendingPhotoData = data
            if !self.waitingForLiveMovie { self.finishPhotoCapture() }
        }
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishRecordingLivePhotoMovieForEventualFileAt outputFileURL: URL, resolvedSettings: AVCaptureResolvedPhotoSettings, error: Error?) {
        DispatchQueue.main.async {
            if error == nil { self.pendingLiveMovieURL = outputFileURL }
            self.waitingForLiveMovie = false
            self.finishPhotoCapture()
        }
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings, error: Error?) {
        guard let error else { return }
        DispatchQueue.main.async {
            NSLog("[PhotoVaultCamera] capture pipeline failed: %@", error.localizedDescription)
            self.waitingForLiveMovie = false
            self.pendingLiveMovieURL = nil
            if self.pendingPhotoData != nil { self.finishPhotoCapture() }
            else { self.pendingCaptureID = ""; self.pendingFilename = ""; self.shutterButton.alpha = 1; self.showCameraError("原況照片拍攝失敗：\(error.localizedDescription)") }
        }
    }

    private func finishPhotoCapture() {
        guard let data = pendingPhotoData, !waitingForLiveMovie else { return }
        let filename = pendingFilename
        let photoURL = destinationFolder.appendingPathComponent(filename)
        do { try data.write(to: photoURL, options: .atomic) }
        catch { showCameraError("無法儲存照片：\(error.localizedDescription)"); return }
        var liveFilename = ""
        var liveDataURL = ""
        if let movieURL = pendingLiveMovieURL {
            liveFilename = URL(fileURLWithPath: filename).deletingPathExtension().lastPathComponent + "-paired.mov"
            let movieDestination = destinationFolder.appendingPathComponent(liveFilename)
            do {
                if FileManager.default.fileExists(atPath: movieDestination.path) { try FileManager.default.removeItem(at: movieDestination) }
                try FileManager.default.moveItem(at: movieURL, to: movieDestination)
                liveDataURL = "data:video/quicktime;base64,\(try Data(contentsOf: movieDestination).base64EncodedString())"
            } catch { NSLog("[PhotoVaultCamera] Live Photo paired movie save failed: %@", error.localizedDescription); liveFilename = "" }
        }
        let image = UIImage(data: data)
        let fullViewData = image?.jpegData(compressionQuality: 0.92) ?? data
        let thumb = image?.jpegData(compressionQuality: 0.76) ?? data
        let record: [String: Any] = [
            "id": "camera-\(pendingCaptureID)", "filename": filename, "mediaType": "image", "source": "native-camera",
            "isLive": !liveFilename.isEmpty, "dataUrl": "data:image/jpeg;base64,\(fullViewData.base64EncodedString())", "thumbnailUrl": "data:image/jpeg;base64,\(thumb.base64EncodedString())",
            "liveVideoUrl": liveDataURL, "liveVideoFilename": liveFilename,
            "size": data.count, "width": image?.cgImage?.width ?? 0, "height": image?.cgImage?.height ?? 0,
            "createdAt": Date().timeIntervalSince1970 * 1000, "album": "全部相片"
        ]
        pendingPhotoData = nil; pendingLiveMovieURL = nil; pendingFilename = ""; pendingCaptureID = ""
        shutterButton.alpha = 1
        latestPreviewURL = photoURL
        latestPreviewIsVideo = false
        publishCapturedRecord(record)
        recentThumbnailButton.setImage(UIImage(data: thumb), for: .normal)
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        hintLabel.text = "已儲存至儀表板相片庫"
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) { self.hintLabel.text = self.isLiveEnabled ? "原況照片已開啟" : "原況照片已關閉" }
    }

    func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo outputFileURL: URL, from connections: [AVCaptureConnection], error: Error?) {
        DispatchQueue.main.async {
            self.isRecording = false
            self.modeControl.isEnabled = true
            self.recordingTimer?.invalidate(); self.recordingTimer = nil
            self.recordingStartedAt = nil
            self.recordingTimeLabel.isHidden = true
            self.modeControl.isEnabled = true
            self.recordingTimeLabel.textColor = .white
            self.shutterButton.backgroundColor = .clear
            self.shutterButton.layer.cornerRadius = 37
            self.shutterButton.layer.borderWidth = 5
            self.recordingTimeLabel.font = .monospacedDigitSystemFont(ofSize: 16, weight: .bold)
            self.shutterInnerLayer?.isHidden = false
            self.shutterInnerLayer?.fillColor = UIColor.white.cgColor
            self.shutterInnerLayer?.path = UIBezierPath(ovalIn: self.shutterButton.bounds.insetBy(dx: 9, dy: 9)).cgPath
            guard error == nil else { self.showCameraError("影片拍攝失敗"); return }
            let filename = "VID_\(Int(Date().timeIntervalSince1970)).mov"
            let destination = self.destinationFolder.appendingPathComponent(filename)
            do {
                try FileManager.default.copyItem(at: outputFileURL, to: destination)
                let asset = AVURLAsset(url: destination)
                let durationSeconds = CMTimeGetSeconds(asset.duration)
                let durationText = durationSeconds.isFinite ? String(format:"%02d:%02d",Int(durationSeconds)/60,Int(durationSeconds)%60) : ""
                let generator = AVAssetImageGenerator(asset: asset); generator.appliesPreferredTrackTransform = true
                let frame = try? generator.copyCGImage(at: .zero, actualTime: nil)
                let thumb = frame.flatMap { UIImage(cgImage: $0).jpegData(compressionQuality: 0.72) } ?? Data()
                let size = (try? FileManager.default.attributesOfItem(atPath: destination.path)[.size] as? NSNumber)?.intValue ?? 0
                let movieData = try Data(contentsOf: destination)
                let record: [String: Any] = [
                    "id": "camera-\(UUID().uuidString)", "filename": filename, "mediaType": "video", "source": "native-camera", "isLive": false,
                    "dataUrl": "data:image/jpeg;base64,\(thumb.base64EncodedString())", "videoUrl": "data:video/quicktime;base64,\(movieData.base64EncodedString())", "size": size, "duration": durationText,
                    "createdAt": Date().timeIntervalSince1970 * 1000, "album": "全部相片"
                ]
                self.latestPreviewURL = destination
                self.latestPreviewIsVideo = true
                self.publishCapturedRecord(record)
                self.recentThumbnailButton.setImage(UIImage(data: thumb), for: .normal)
                self.hintLabel.text = "影片已儲存至儀表板相片庫"
            } catch { self.showCameraError("無法儲存影片：\(error.localizedDescription)") }
        }
    }

    private func showCameraError(_ message: String) {
        let alert = UIAlertController(title: "相機", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "知道了", style: .default))
        present(alert, animated: true)
    }
}


// MARK: - Spotify App Remote SDK Bridge (Plan B: iOS Native)
#if canImport(SpotifyiOS)
import SpotifyiOS
#endif

final class SpotifyRemoteManager: NSObject {
    static let shared = SpotifyRemoteManager()

    private let clientID = "90fd731a3feb420d9cabaf054663b730"
    private let redirectURI = URL(string: "superdashboard://spotify-callback")!
    private weak var activeWebView: WKWebView?
    private var isCurrentlyPaused = true
    private var storedAccessToken: String?

    #if canImport(SpotifyiOS)
    private lazy var configuration: SPTConfiguration = {
        let cfg = SPTConfiguration(clientID: clientID, redirectURL: redirectURI)
        cfg.playURI = ""
        return cfg
    }()

    private lazy var sessionManager: SPTSessionManager = {
        SPTSessionManager(configuration: configuration, delegate: self)
    }()

    private lazy var appRemote: SPTAppRemote = {
        let remote = SPTAppRemote(configuration: configuration, logLevel: .none)
        remote.delegate = self
        return remote
    }()
    #endif

    func handleJSAction(_ action: String, webView: WKWebView?) {
        self.activeWebView = webView
        #if canImport(SpotifyiOS)
        DispatchQueue.main.async {
            if !self.appRemote.isConnected {
                if action == "toggle" || action == "next" || action == "connect" {
                    if let token = self.storedAccessToken, !token.isEmpty {
                        self.appRemote.connectionParameters.accessToken = token
                        self.appRemote.connect()
                        self.pushState(state: "paused", track: "正在重新連線 Spotify...", artist: "Spotify App Remote")
                        return
                    }
                    self.pushState(state: "paused", track: "正在開啟 Spotify 授權...", artist: "請在 Spotify 確認授權")
                    self.sessionManager.initiateSession(with: .appRemoteControl, options: .default, campaign: nil)
                } else {
                    self.pushState(state: "paused", track: "點擊以授權並連線 Spotify", artist: "Spotify App Remote")
                }
                return
            }
            switch action {
            case "toggle":
                if self.isCurrentlyPaused {
                    self.appRemote.playerAPI?.resume(nil)
                } else {
                    self.appRemote.playerAPI?.pause(nil)
                }
            case "next":
                self.appRemote.playerAPI?.skip(toNext: nil)
            default:
                self.appRemote.playerAPI?.getPlayerState { [weak self] result, _ in
                    if let playerState = result as? SPTAppRemotePlayerState {
                        self?.updateFromPlayerState(playerState)
                    }
                }
            }
        }
        #else
        DispatchQueue.main.async {
            let spotifyURL = URL(string: "spotify://")!
            let installed = UIApplication.shared.canOpenURL(spotifyURL)
            if (action == "toggle" || action == "next" || action == "connect") && installed {
                UIApplication.shared.open(spotifyURL, options: [:], completionHandler: nil)
            }
            self.pushState(
                state: "paused",
                track: installed ? "Spotify 原生橋接就緒" : "尚未安裝 Spotify App",
                artist: installed ? "加入 SpotifyiOS.xcframework 即可直控" : "請先於 iPhone 安裝 Spotify"
            )
        }
        #endif
    }

    func handleCallbackURL(_ url: URL) {
        #if canImport(SpotifyiOS)
        DispatchQueue.main.async {
            let handledBySession = self.sessionManager.application(UIApplication.shared, open: url, options: [:])
            let parameters = self.appRemote.authorizationParameters(from: url)
            if let token = parameters?[SPTAppRemoteAccessTokenKey], !token.isEmpty {
                self.storedAccessToken = token
                self.appRemote.connectionParameters.accessToken = token
                self.appRemote.connect()
                self.pushState(state: "paused", track: "Spotify 授權成功，連線中...", artist: "Spotify App Remote")
            } else if let errDesc = parameters?[SPTAppRemoteErrorDescriptionKey], !errDesc.isEmpty {
                self.pushState(state: "paused", track: "Spotify 授權失敗", artist: errDesc)
            } else if !handledBySession {
                self.pushState(state: "paused", track: "Spotify 回呼未含 Token", artist: "請確認 Spotify 開發者設定")
            }
        }
        #endif
    }

    private func pushState(state: String, track: String, artist: String) {
        let payload: [String: Any] = ["state": state, "track": track, "artist": artist]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async {
            self.activeWebView?.evaluateJavaScript(
                "if(typeof window.onSpotifyRemoteState==='function'){window.onSpotifyRemoteState(\(json));}",
                completionHandler: nil
            )
        }
    }

    #if canImport(SpotifyiOS)
    private func updateFromPlayerState(_ playerState: SPTAppRemotePlayerState) {
        isCurrentlyPaused = playerState.isPaused
        pushState(
            state: playerState.isPaused ? "paused" : "playing",
            track: playerState.track.name,
            artist: playerState.track.artist.name
        )
    }
    #endif
}

#if canImport(SpotifyiOS)
extension SpotifyRemoteManager: SPTSessionManagerDelegate, SPTAppRemoteDelegate, SPTAppRemotePlayerStateDelegate {
    func sessionManager(manager: SPTSessionManager, didInitiate session: SPTSession) {
        DispatchQueue.main.async {
            self.storedAccessToken = session.accessToken
            self.appRemote.connectionParameters.accessToken = session.accessToken
            self.appRemote.connect()
            self.pushState(state: "paused", track: "Spotify 已授權，連線中...", artist: "Spotify App Remote")
        }
    }

    func sessionManager(manager: SPTSessionManager, didFailWith error: Error) {
        DispatchQueue.main.async {
            self.appRemote.authorizeAndPlayURI("") { [weak self] launched in
                if !launched {
                    self?.pushState(state: "paused", track: "Spotify 授權失敗", artist: error.localizedDescription)
                }
            }
        }
    }

    func appRemoteDidEstablishConnection(_ appRemote: SPTAppRemote) {
        appRemote.playerAPI?.delegate = self
        appRemote.playerAPI?.subscribe(toPlayerState: nil)
    }

    func appRemote(_ appRemote: SPTAppRemote, didFailConnectionAttemptWithError error: Error?) {
        storedAccessToken = nil
        pushState(state: "paused", track: "Spotify 連線失敗", artist: error?.localizedDescription ?? "請重試")
    }

    func appRemote(_ appRemote: SPTAppRemote, didDisconnectWithError error: Error?) {
        pushState(state: "paused", track: "Spotify 已中斷連線", artist: "點擊重新連線")
    }

    func playerStateDidChange(_ playerState: SPTAppRemotePlayerState) {
        updateFromPlayerState(playerState)
    }
}
#endif


// MARK: - 原生 PhotoVault 畫面（只覆蓋相片內容區，Web Tab Bar 保留）
private struct NativePhotoVaultItem: Identifiable, Equatable {
    let id: String
    let filename: String
    let thumbnailData: Data
    let nativeFileName: String
    let liveVideoFilename: String
    let mediaType: String
    let isLive: Bool
    let isFavorite: Bool
    let createdAt: Double
    let location: String
    let width: Int
    let height: Int
    let fileSize: Int64
    let duration: String
    let album: String
}

private final class NativePhotoVaultStore: ObservableObject {
    @Published var items: [NativePhotoVaultItem]
    @Published var selectedID: String? = nil
    @Published var filter: String = "全部"
    @Published var sortOrder: String = "拍攝時間（新到舊）"
    @Published var dragOffset: CGFloat = 0
    @Published var albums: [String]
    @Published var selectedAlbum: String? = nil
    init(items: [NativePhotoVaultItem], albums: [String]) { self.items = items; self.albums = albums }
    var visibleItems: [NativePhotoVaultItem] {
        let filtered = items.filter {
            if filter == "原況" { return $0.isLive }
            if filter == "影片" { return $0.mediaType == "video" }
            if filter == "收藏" { return $0.isFavorite }
            return true
        }.filter { item in
            guard let selectedAlbum else { return true }
            return selectedAlbum == "喜好項目" ? item.isFavorite : item.album == selectedAlbum
        }
        switch sortOrder {
        case "拍攝時間（舊到新）": return filtered.sorted { $0.createdAt < $1.createdAt }
        case "檔名（A–Z）": return filtered.sorted { $0.filename.localizedStandardCompare($1.filename) == .orderedAscending }
        case "檔案大小（大到小）": return filtered.sorted { $0.fileSize > $1.fileSize }
        case "檔案大小（小到大）": return filtered.sorted { $0.fileSize < $1.fileSize }
        default: return filtered.sorted { $0.createdAt > $1.createdAt }
        }
    }
}

private struct NativePhotoVaultView: View {
    @ObservedObject var store: NativePhotoVaultStore
    let onImport: () -> Void
    let onCamera: () -> Void
    let onLoadMore: () -> Void
    let onCreateAlbum: () -> Void
    let onDeleteAlbum: (String) -> Void
    let onAssignAlbum: (String, String) -> Void
    let onClose: () -> Void
    @Namespace private var photoTransition
    @State private var detailScale: CGFloat = 1
    @State private var showInfo = false
    @State private var showingAlbums = false
    @State private var showingMap = false
    @State private var resolvedLocation = ""
    @State private var mapRegion = MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: 23.9, longitude: 121.0), span: MKCoordinateSpan(latitudeDelta: 5.5, longitudeDelta: 5.5))
    private let columns = Array(repeating: GridItem(.flexible(minimum: 0), spacing: 0), count: 4)
    private let background = Color(red: 0.075, green: 0.07, blue: 0.06)
    private let builtInAlbums: Set<String> = ["全部相片", "喜好項目", "工作紀錄", "專案相片", "單據憑證"]
    private var selected: NativePhotoVaultItem? { store.visibleItems.first { $0.id == store.selectedID } }
    private var mapPins: [NativePhotoMapPin] {
        store.items.compactMap { item in
            let parts = item.location.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
            guard parts.count == 2, let latitude = Double(parts[0]), let longitude = Double(parts[1]), abs(latitude) <= 90, abs(longitude) <= 180 else { return nil }
            return NativePhotoMapPin(item: item, coordinate: CLLocationCoordinate2D(latitude: latitude, longitude: longitude))
        }
    }

    var body: some View {
        ZStack {
            background
            VStack(spacing: 0) {
                HStack(spacing: 10) {
                    Text(showingAlbums ? "相簿" : (showingMap ? "地圖" : (store.selectedAlbum ?? "相片庫")))
                        .font(.system(size: 21, weight: .bold)).foregroundStyle(.white)
                    Spacer(minLength: 2)
                    Button { showingAlbums = true; showingMap = false; store.selectedAlbum = nil; store.selectedID = nil } label: {
                        Image(systemName: "folder").font(.system(size: 16, weight: .semibold)).frame(width: 34, height: 36)
                    }
                    Button { showingMap.toggle(); showingAlbums = false; store.selectedID = nil } label: {
                        Image(systemName: showingMap ? "photo.on.rectangle" : "map").font(.system(size: 16, weight: .semibold)).frame(width: 34, height: 36)
                    }
                    Button(action: onImport) { Label("匯入", systemImage: "plus").font(.system(size: 13, weight: .semibold)) }
                    Button(action: onCamera) { Image(systemName: "camera").font(.system(size: 16, weight: .semibold)).frame(width: 34, height: 36) }
                    Menu {
                        ForEach(["拍攝時間（新到舊）", "拍攝時間（舊到新）", "檔名（A–Z）", "檔案大小（大到小）", "檔案大小（小到大）"], id: \.self) { order in
                            Button { store.sortOrder = order } label: { if store.sortOrder == order { Label(order, systemImage: "checkmark") } else { Text(order) } }
                        }
                    } label: { Image(systemName: "arrow.up.arrow.down").font(.system(size: 15, weight: .semibold)).frame(width: 32, height: 36) }
                }
                .foregroundStyle(Color(red: 0.88, green: 0.72, blue: 0.34))
                .padding(.horizontal, 12).padding(.top, 4).padding(.bottom, 7)

                if !showingAlbums && !showingMap {
                    HStack(spacing: 8) {
                        ForEach(["全部", "原況", "影片", "收藏"], id: \.self) { value in
                            Button { store.filter = value; store.selectedID = nil; showInfo = false } label: {
                                Text(value).font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(store.filter == value ? .black : .white.opacity(0.75))
                                    .padding(.horizontal, 14).padding(.vertical, 8)
                                    .background(store.filter == value ? Color(red: 0.88, green: 0.72, blue: 0.34) : Color.white.opacity(0.08), in: Capsule())
                            }
                        }
                        Spacer(minLength: 0)
                    }.padding(.horizontal, 12).padding(.bottom, 7)
                }

                Group {
                    if showingAlbums {
                        albumList
                    } else if showingMap {
                        mapGallery
                    } else {
                        galleryGrid
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }

            if let item = selected {
                ZStack {
                    Color.black.ignoresSafeArea()
                    TabView(selection: Binding(get: { store.selectedID ?? item.id }, set: { store.selectedID = $0 })) {
                        ForEach(store.visibleItems) { pageItem in
                            Group {
                                if pageItem.mediaType == "video", let url = originalMediaURL(pageItem) {
                                    NativePhotoVideoPlayer(url: url)
                                } else if pageItem.isLive, let liveView = livePhotoView(pageItem) {
                                    liveView
                                } else {
                                    fullImage(pageItem)
                                }
                            }
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                            .tag(pageItem.id)
                        }
                    }
                    .tabViewStyle(.page(indexDisplayMode: .never))
                    .offset(y: store.dragOffset)
                    .scaleEffect(detailScale * max(0.88, 1 - max(0, store.dragOffset) / 1800), anchor: .center)
                    .simultaneousGesture(DragGesture(minimumDistance: 12)
                        .onChanged { value in
                            guard abs(value.translation.height) > abs(value.translation.width) else { return }
                            store.dragOffset = value.translation.height
                        }
                        .onEnded { value in
                            guard abs(value.translation.height) > abs(value.translation.width) else {
                                withAnimation(.easeInOut(duration: 0.22)) { store.dragOffset = 0 }
                                return
                            }
                            if value.translation.height < -70 {
                                withAnimation(.spring(response: 0.34, dampingFraction: 0.88)) { showInfo = true; store.dragOffset = 0 }
                            } else if value.translation.height > 115 {
                                if showInfo { withAnimation(.easeInOut(duration: 0.22)) { showInfo = false; store.dragOffset = 0 } }
                                else {
                                    var resetDrag = Transaction()
                                    resetDrag.disablesAnimations = true
                                    withTransaction(resetDrag) { store.dragOffset = 0 }
                                    withAnimation(.easeInOut(duration: 0.32)) {
                                        store.selectedID = nil
                                        detailScale = 1
                                    }
                                }
                            } else { withAnimation(.easeInOut(duration: 0.22)) { store.dragOffset = 0 } }
                        })
                    .simultaneousGesture(MagnificationGesture()
                        .onChanged { value in detailScale = min(6, max(1, value)) }
                        .onEnded { value in detailScale = min(6, max(1, value)) })
                    VStack {
                        HStack {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(photoDateString(item.createdAt)).font(.system(size: 13, weight: .semibold))
                                if !item.location.isEmpty { Text(resolvedLocation.isEmpty ? item.location : resolvedLocation).font(.system(size: 11)).foregroundStyle(.white.opacity(0.72)) }
                            }
                            Spacer()
                            Menu {
                                ForEach(store.albums.filter { $0 != "全部相片" && $0 != "喜好項目" }, id: \.self) { album in
                                    Button { onAssignAlbum(item.id, album) } label: {
                                        if item.album == album { Label(album, systemImage: "checkmark") } else { Text(album) }
                                    }
                                }
                                if !item.album.isEmpty {
                                    Button("移出目前相簿", role: .destructive) { onAssignAlbum(item.id, "") }
                                }
                            } label: {
                                Image(systemName: "folder.badge.plus").font(.system(size: 17, weight: .semibold)).foregroundStyle(.white).frame(width: 36, height: 36)
                            }
                            if item.isLive { Image(systemName: "livephoto").foregroundStyle(.white) }
                        }.foregroundStyle(.white).padding(.horizontal, 16).padding(.top, 12)
                        Spacer()
                    }
                    if showInfo {
                        VStack(alignment: .leading, spacing: 9) {
                            Capsule().fill(.white.opacity(0.35)).frame(width: 34, height: 4).frame(maxWidth: .infinity).padding(.top, 9)
                            Text(photoDateString(item.createdAt)).font(.system(size: 16, weight: .semibold))
                            if !item.location.isEmpty { Label(resolvedLocation.isEmpty ? item.location : resolvedLocation, systemImage: "mappin.and.ellipse").font(.system(size: 12)) }
                            if !item.album.isEmpty { Label(item.album, systemImage: "folder").font(.system(size: 12)) }
                            if let camera = cameraDescription(item) { Label(camera, systemImage: "camera.aperture").font(.system(size: 12)) }
                            if item.width > 0 && item.height > 0 { Label("\(item.width) × \(item.height)", systemImage: "aspectratio").font(.system(size: 12)) }
                            if item.fileSize > 0 { Label(ByteCountFormatter.string(fromByteCount: item.fileSize, countStyle: .file), systemImage: "doc").font(.system(size: 12)) }
                            Label(item.isLive ? "原況照片" : (item.mediaType == "video" ? "影片" : "照片"), systemImage: item.isLive ? "livephoto" : "photo").font(.system(size: 12))
                        }
                        .foregroundStyle(.white).padding(.horizontal, 18).padding(.bottom, 28)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 20))
                        .frame(maxHeight: .infinity, alignment: .bottom)
                        .transition(.move(edge: .bottom))
                    }
                }
                .ignoresSafeArea()
                .task(id: item.id) { await resolvePhotoLocation(item.location) }
                .zIndex(10)
            }
        }
        .preferredColorScheme(.dark)
        .clipped()
        .ignoresSafeArea(.container, edges: .all)
    }

    private var galleryGrid: some View {
        GeometryReader { geometry in
            let side = floor(geometry.size.width / 4)
            ScrollView {
                if store.visibleItems.isEmpty {
                    VStack(spacing: 10) {
                        Image(systemName: "photo.on.rectangle.angled").font(.system(size: 38, weight: .light)).foregroundStyle(.white.opacity(0.35))
                        Text("這個相片庫目前是空的").font(.system(size: 14, weight: .semibold)).foregroundStyle(.white.opacity(0.8))
                        Text("匯入的照片、影片與原況照片會出現在這裡").font(.system(size: 11)).foregroundStyle(.white.opacity(0.45))
                    }.frame(maxWidth: .infinity).padding(.top, 72)
                } else {
                    LazyVGrid(columns: columns, spacing: 0) {
                        ForEach(store.visibleItems) { item in
                            Button {
                                detailScale = 1
                                showInfo = false
                                withAnimation(.easeInOut(duration: 0.32)) {
                                    store.selectedID = item.id
                                }
                            } label: {
                                ZStack(alignment: .bottomTrailing) {
                                    Group {
                                        if item.mediaType == "image" && !item.isLive {
                                            thumbnail(item).matchedGeometryEffect(id: item.id, in: photoTransition)
                                        } else {
                                            thumbnail(item)
                                        }
                                    }
                                    .frame(width: side, height: side).clipped()
                                    if item.mediaType == "video" {
                                        Text(item.duration.isEmpty ? "--:--" : item.duration)
                                            .font(.system(size: 10, weight: .semibold, design: .monospaced))
                                            .foregroundStyle(.white)
                                            .padding(.horizontal, 5).padding(.vertical, 3)
                                            .background(.black.opacity(0.62), in: Capsule())
                                            .padding(5)
                                    } else if item.isLive {
                                        Image(systemName: "livephoto").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white).padding(6)
                                    }
                                    if item.isFavorite {
                                        Image(systemName: "heart.fill").font(.system(size: 10, weight: .bold)).foregroundStyle(.white).shadow(color: .black.opacity(0.7), radius: 3).padding(6).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                                    }
                                }
                                .frame(width: side, height: side)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(item.filename)
                        }
                    }
                    if store.items.count >= 180 {
                        Button("載入更多") { onLoadMore() }.font(.system(size: 13, weight: .semibold)).foregroundStyle(.white).padding(16)
                    }
                }
            }
            .background(background)
        }
    }

    private var albumList: some View {
        ScrollView {
            VStack(spacing: 0) {
                HStack {
                    Text("我的相簿").font(.system(size: 14, weight: .bold)).foregroundStyle(.white)
                    Spacer()
                    Button(action: onCreateAlbum) { Label("新增相簿", systemImage: "plus").font(.system(size: 12, weight: .semibold)) }
                        .foregroundStyle(Color(red: 0.88, green: 0.72, blue: 0.34))
                }.padding(.horizontal, 14).padding(.vertical, 12)
                ForEach(store.albums, id: \.self) { album in
                    let count = album == "全部相片" ? store.items.filter { !$0.id.isEmpty }.count : (album == "喜好項目" ? store.items.filter { $0.isFavorite }.count : store.items.filter { $0.album == album }.count)
                    HStack(spacing: 12) {
                        Button {
                            store.selectedAlbum = album == "全部相片" ? nil : album
                            store.filter = "全部"
                            showingAlbums = false
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: album == "喜好項目" ? "heart" : (album == "全部相片" ? "photo.on.rectangle" : "folder"))
                                    .font(.system(size: 18)).foregroundStyle(Color(red: 0.88, green: 0.72, blue: 0.34)).frame(width: 30)
                                Text(album).font(.system(size: 13, weight: .semibold)).foregroundStyle(.white)
                                Spacer()
                                Text("\(count)").font(.system(size: 11, design: .rounded)).foregroundStyle(.white.opacity(0.55))
                            }
                            .contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        if !builtInAlbums.contains(album) {
                            Button(role: .destructive) { onDeleteAlbum(album) } label: {
                                Image(systemName: "trash").font(.system(size: 13)).foregroundStyle(.red).frame(width: 38, height: 38)
                            }
                            .accessibilityLabel("刪除相簿\(album)")
                        }
                    }
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    Divider().overlay(.white.opacity(0.08))
                }
            }
        }
    }

    private var mapGallery: some View {
        Group {
            if mapPins.isEmpty {
                VStack(spacing: 10) {
                    Image(systemName: "map").font(.system(size: 38, weight: .light)).foregroundStyle(.white.opacity(0.35))
                    Text("目前沒有包含 GPS 位置的照片").font(.system(size: 14, weight: .semibold)).foregroundStyle(.white.opacity(0.8))
                    Text("匯入含拍攝位置資訊的照片後，會顯示在地圖上").font(.system(size: 11)).foregroundStyle(.white.opacity(0.45))
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Map(coordinateRegion: $mapRegion, annotationItems: mapPins) { pin in
                    MapAnnotation(coordinate: pin.coordinate) {
                        Button {
                            store.selectedAlbum = nil
                            store.selectedID = pin.item.id
                            showingMap = false
                        } label: {
                            thumbnail(pin.item).frame(width: 42, height: 42).clipShape(RoundedRectangle(cornerRadius: 8)).overlay(RoundedRectangle(cornerRadius: 8).stroke(.white, lineWidth: 2)).shadow(radius: 3)
                        }
                    }
                }
                .ignoresSafeArea(edges: .bottom)
            }
        }
    }

    private func resolvePhotoLocation(_ raw: String) async {
        resolvedLocation = ""
        let parts = raw.split(separator: ",").map { String($0).trimmingCharacters(in: .whitespaces) }
        guard parts.count == 2, let latitude = Double(parts[0]), let longitude = Double(parts[1]),
              abs(latitude) <= 90, abs(longitude) <= 180 else { resolvedLocation = raw; return }
        do {
            let marks = try await CLGeocoder().reverseGeocodeLocation(CLLocation(latitude: latitude, longitude: longitude), preferredLocale: Locale(identifier: "zh_TW"))
            guard let mark = marks.first else { return }
            let landmark = mark.areasOfInterest?.first ?? mark.name
            let label = [landmark, mark.subLocality, mark.locality].compactMap { value -> String? in
                guard let value, !value.isEmpty else { return nil }
                return value
            }.reduce(into: [String]()) { result, value in if !result.contains(value) { result.append(value) } }
            resolvedLocation = label.isEmpty ? raw : label.joined(separator: "・")
        } catch { resolvedLocation = raw }
    }

    private func cameraDescription(_ item: NativePhotoVaultItem) -> String? {
        guard !item.nativeFileName.isEmpty,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.steveplayer87.superdashboard") else { return nil }
        let url = container.appendingPathComponent("SuperDashboardFiles", isDirectory: true).appendingPathComponent(URL(fileURLWithPath: item.nativeFileName).lastPathComponent)
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any] else { return nil }
        let tiff = properties[kCGImagePropertyTIFFDictionary] as? [CFString: Any] ?? [:]
        let exif = properties[kCGImagePropertyExifDictionary] as? [CFString: Any] ?? [:]
        let make = tiff[kCGImagePropertyTIFFMake] as? String
        let model = tiff[kCGImagePropertyTIFFModel] as? String
        let lens = exif[kCGImagePropertyExifLensModel] as? String
        let parts = [make, model, lens].compactMap { $0 }.filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    private func photoDateString(_ timestamp: Double) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_TW")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.dateFormat = "yyyy年M月d日 EEEE"
        return formatter.string(from: Date(timeIntervalSince1970: timestamp / 1000))
    }

    @ViewBuilder private func thumbnail(_ item: NativePhotoVaultItem) -> some View {
        if let image = UIImage(data: item.thumbnailData) { Image(uiImage: image).resizable().scaledToFill() }
        else { Rectangle().fill(Color.white.opacity(0.08)).overlay(Image(systemName: "photo").foregroundStyle(.white.opacity(0.4))) }
    }

    @ViewBuilder private func fullImage(_ item: NativePhotoVaultItem) -> some View {
        if let image = originalImage(item) ?? UIImage(data: item.thumbnailData) {
            ZStack {
                Image(uiImage: image).resizable().scaledToFill().blur(radius: 24).overlay(Color.black.opacity(0.24))
                Image(uiImage: image).resizable().scaledToFit()
                    .matchedGeometryEffect(id: item.id, in: photoTransition, isSource: false)
            }.clipped()
        } else { Color.black }
    }

    private func originalMediaURL(_ item: NativePhotoVaultItem) -> URL? {
        guard !item.nativeFileName.isEmpty,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.steveplayer87.superdashboard") else { return nil }
        let url = container.appendingPathComponent("SuperDashboardFiles", isDirectory: true).appendingPathComponent(URL(fileURLWithPath: item.nativeFileName).lastPathComponent)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    private func originalImage(_ item: NativePhotoVaultItem) -> UIImage? {
        guard let url = originalMediaURL(item) else { return nil }
        return UIImage(contentsOfFile: url.path)
    }

    private func livePhotoView(_ item: NativePhotoVaultItem) -> AnyView? {
        guard !item.nativeFileName.isEmpty, !item.liveVideoFilename.isEmpty,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.steveplayer87.superdashboard") else { return nil }
        let folder = container.appendingPathComponent("SuperDashboardFiles", isDirectory: true)
        let photoURL = folder.appendingPathComponent(URL(fileURLWithPath: item.nativeFileName).lastPathComponent)
        let movieURL = folder.appendingPathComponent(URL(fileURLWithPath: item.liveVideoFilename).lastPathComponent)
        guard FileManager.default.fileExists(atPath: photoURL.path), FileManager.default.fileExists(atPath: movieURL.path) else { return nil }
        return AnyView(NativePHLivePhotoView(photoURL: photoURL, movieURL: movieURL, placeholder: originalImage(item)))
    }
}

private struct NativePhotoMapPin: Identifiable {
    let item: NativePhotoVaultItem
    let coordinate: CLLocationCoordinate2D
    var id: String { item.id }
}

private struct NativePhotoVideoPlayer: View {
    let url: URL
    @State private var player: AVPlayer?
    @State private var isPlaying = true

    var body: some View {
        ZStack {
            if let player {
                NativePhotoPlayerLayer(player: player)
                    .ignoresSafeArea()
                    .contentShape(Rectangle())
                    .onTapGesture { togglePlayback() }
            } else {
                Color.black
            }
            if !isPlaying {
                Button(action: togglePlayback) {
                    Image(systemName: "play.fill")
                        .font(.system(size: 24, weight: .bold))
                        .foregroundStyle(.white)
                        .frame(width: 64, height: 64)
                        .background(.black.opacity(0.45), in: Circle())
                }
                .buttonStyle(.plain)
            }
        }
        .onAppear {
            guard player == nil else { return }
            let created = AVPlayer(url: url)
            player = created
            created.play()
            isPlaying = true
        }
        .onDisappear { player?.pause(); player = nil }
    }

    private func togglePlayback() {
        guard let player else { return }
        if isPlaying { player.pause() } else { player.play() }
        isPlaying.toggle()
    }
}

private struct NativePHLivePhotoView: UIViewRepresentable {
    let photoURL: URL
    let movieURL: URL
    let placeholder: UIImage?

    func makeUIView(context: Context) -> PHLivePhotoView {
        let view = PHLivePhotoView()
        view.contentMode = .scaleAspectFit
        PHLivePhoto.request(withResourceFileURLs: [photoURL, movieURL], placeholderImage: placeholder, targetSize: .zero, contentMode: .aspectFit) { livePhoto, _ in
            DispatchQueue.main.async {
                view.livePhoto = livePhoto
                if livePhoto != nil {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.55) {
                        guard view.livePhoto != nil, view.window != nil else { return }
                        view.startPlayback(with: .full)
                    }
                }
            }
        }
        return view
    }

    func updateUIView(_ uiView: PHLivePhotoView, context: Context) {}
    static func dismantleUIView(_ uiView: PHLivePhotoView, coordinator: ()) { uiView.stopPlayback() }
}

private struct NativePhotoPlayerLayer: UIViewRepresentable {
    let player: AVPlayer

    func makeUIView(context: Context) -> PlayerLayerContainer {
        let view = PlayerLayerContainer()
        view.playerLayer.videoGravity = .resizeAspect
        view.playerLayer.player = player
        return view
    }

    func updateUIView(_ view: PlayerLayerContainer, context: Context) {
        if view.playerLayer.player !== player { view.playerLayer.player = player }
    }

    static func dismantleUIView(_ view: PlayerLayerContainer, coordinator: ()) {
        view.playerLayer.player?.pause()
        view.playerLayer.player = nil
    }
}

private final class PlayerLayerContainer: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
    var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
}
