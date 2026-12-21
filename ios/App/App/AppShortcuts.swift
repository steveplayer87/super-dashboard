import AppIntents
import ActivityKit
import UIKit
import ImageIO

// MARK: - App Intent: 開啟超級錢包
@available(iOS 16.0, *)
struct OpenWalletIntent: AppIntent {
    static var title: LocalizedStringResource = "開啟超級錢包"
    static var description = IntentDescription("直接開啟 Super Dashboard 並切換至數位卡夾")
    static var openAppWhenRun: Bool = true

    @MainActor
    func perform() async throws -> some IntentResult {
        if let sceneDelegate = UIApplication.shared.connectedScenes.first?.delegate as? SceneDelegate {
            sceneDelegate.handleDeepLink(url: URL(string: "superdashboard://wallet")!)
        }
        return .result()
    }
}

// MARK: - App Intent: 出示悠遊卡乘車
@available(iOS 16.0, *)
struct ShowTransitCardIntent: AppIntent {
    static var title: LocalizedStringResource = "出示悠遊卡乘車"
    static var description = IntentDescription("開啟 Super Dashboard 並直接出示極致黑金悠遊卡準備感應")
    static var openAppWhenRun: Bool = true

    @MainActor
    func perform() async throws -> some IntentResult {
        if let sceneDelegate = UIApplication.shared.connectedScenes.first?.delegate as? SceneDelegate {
            sceneDelegate.handleDeepLink(url: URL(string: "superdashboard://wallet?card=easycard")!)
        }
        return .result()
    }
}

// MARK: - App Intent: 複製第一筆速貼
@available(iOS 16.0, *)
struct CopyTopItemIntent: AppIntent {
    static var title: LocalizedStringResource = "複製第一筆常用速貼"
    static var description = IntentDescription("直接將第一筆常用速貼項目內容複製至剪貼簿")
    static var openAppWhenRun: Bool = false

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<String> {
        let text = UIPasteboard.general.string ?? "三山羊長老"
        UIPasteboard.general.string = text
        return .result(value: text)
    }
}

// MARK: - App Intent: 啟動桃園捷運即時動態島
@available(iOS 16.2, *)
struct StartMetroLiveActivityIntent: AppIntent {
    static var title: LocalizedStringResource = "啟動桃園捷運即時動態島"
    static var description = IntentDescription("在 iPhone 動態島與鎖定畫面常駐桃園捷運搭乘即時進度")
    static var openAppWhenRun: Bool = false

    @MainActor
    func perform() async throws -> some IntentResult {
        LiveActivityManager.startTaoyuanMetroActivity()
        return .result()
    }
}

// MARK: - App 快速啟動器：捷徑／個人自動化可呼叫以重新啟動動態島
@available(iOS 17.0, *)
struct StartAppLauncherLiveActivityIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "啟動 App 快速啟動器"
    static var description = IntentDescription("重新啟動十格 App 動態島快速啟動器")
    static var openAppWhenRun: Bool = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let started = await QuickCopyManager.startAppLauncher(expandOnStart: true)
        return .result(dialog: started ? "App 快速啟動器已重新啟動。" : "無法啟動，請確認已允許即時動態。")
    }
}

// MARK: - App Shortcut：直接啟動 GPT 語音助理（OpenAI Realtime）
@available(iOS 16.0, *)
struct StartVoiceAssistantIntent: AppIntent {
    static var title: LocalizedStringResource = "開始語音助理"
    static var description = IntentDescription("開啟超級儀表板並直接啟動 GPT 即時語音助理")
    static var openAppWhenRun: Bool = true

    @MainActor
    func perform() async throws -> some IntentResult {
        guard let url = URL(string: "superdashboard://voice-assistant") else { throw VoiceAssistantShortcutError.invalidURL }
        let opened = await UIApplication.shared.open(url)
        guard opened else { throw VoiceAssistantShortcutError.openFailed }
        return .result()
    }
}

private enum VoiceAssistantShortcutError: LocalizedError {
    case invalidURL
    case openFailed
    var errorDescription: String? {
        switch self {
        case .invalidURL: return "語音助理啟動網址無效。"
        case .openFailed: return "無法開啟超級儀表板語音助理。"
        }
    }
}

// MARK: - 超級快捷鍵：執行「更多 → 設定」中唯一選取的功能
@available(iOS 16.0, *)
enum SuperShortcutOption: String, AppEnum {
    case openDashboard
    case openWallet
    case showTransitCard
    case copyTopItem
    case addQuickText
    case startMetroLiveActivity
    case openWardrobe
    case iosSpeechRecognition
    case startVoiceAssistant

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "超級快捷鍵功能")
    static var caseDisplayRepresentations: [SuperShortcutOption: DisplayRepresentation] = [
        .openDashboard: "開啟超級儀表板",
        .openWallet: "開啟超級錢包",
        .showTransitCard: "出示悠遊卡乘車",
        .copyTopItem: "複製第一筆常用速貼",
        .addQuickText: "加入常用文字",
        .startMetroLiveActivity: "啟動桃園捷運即時動態島",
        .openWardrobe: "開啟衣櫥",
        .iosSpeechRecognition: "iOS 語音辨識",
        .startVoiceAssistant: "開始語音助理"
    ]
}

@available(iOS 16.0, *)
struct SuperShortcutIntent: AppIntent {
    static var title: LocalizedStringResource = "超級快捷鍵"
    static var description = IntentDescription("執行在「超級儀表板 → 更多 → 設定」中啟用的指定功能")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "要加入的文字", description: "選擇「加入常用文字」時填寫")
    var text: String?

    static var parameterSummary: some ParameterSummary {
        Summary("執行超級快捷鍵") {
            \.$text
        }
    }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let defaults = UserDefaults(suiteName: QuickCopyInbox.groupID)
        let selectedRawValue = defaults?.string(forKey: "superShortcutSelectedOption") ?? "openDashboard"
        let option = SuperShortcutOption(rawValue: selectedRawValue) ?? .openDashboard

        switch option {
        case .openDashboard:
            await open("superdashboard://")
            return .result(dialog: "已開啟超級儀表板。")
        case .openWallet:
            await open("superdashboard://wallet")
            return .result(dialog: "已開啟超級錢包。")
        case .showTransitCard:
            await open("superdashboard://wallet?card=easycard")
            return .result(dialog: "正在開啟悠遊卡。")
        case .copyTopItem:
            guard let items = defaults?.array(forKey: "dynamicQuickCopyItems") as? [[String: String]],
                  let value = items.first?["text"], !value.isEmpty else {
                return .result(dialog: "目前沒有常用速貼項目。")
            }
            UIPasteboard.general.string = value
            return .result(dialog: "已複製第一筆常用速貼。")
        case .addQuickText:
            guard let value = text?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else {
                return .result(dialog: "請先在「要加入的文字」欄位輸入內容。")
            }
            let entry = ["kind": "text", "value": value, "id": UUID().uuidString]
            guard QuickCopyInbox.append([entry]) else {
                return .result(dialog: "暫時無法寫入常用文字，請確認 App Group 權限。")
            }
            return .result(dialog: "已將文字加入常用項目收件匣。")
        case .startMetroLiveActivity:
            if #available(iOS 16.2, *) {
                LiveActivityManager.startTaoyuanMetroActivity()
                return .result(dialog: "已啟動桃園捷運即時動態島。")
            } else {
                return .result(dialog: "桃園捷運即時動態島需要 iOS 16.2 或更新版本。")
            }
        case .openWardrobe:
            await open("superdashboard://open-wardrobe")
            return .result(dialog: "正在於超級儀表板內開啟衣櫥。")
        case .iosSpeechRecognition:
            await open("superdashboard://ios-speech")
            return .result(dialog: "正在開啟 iOS 語音辨識。")
        case .startVoiceAssistant:
            await open("superdashboard://voice-assistant")
            return .result(dialog: "正在開啟 GPT 語音助理並啟動聆聽。")
        }
    }

    @MainActor
    private func open(_ rawURL: String) async {
        guard let url = URL(string: rawURL) else { return }
        await UIApplication.shared.open(url)
    }
}

// MARK: - 捷徑 AppShortcuts 提供者
// LiveActivityIntent 需要 iOS 17；同一 App 只允許一個 AppShortcutsProvider。
@available(iOS 17.0, *)
struct SuperDashboardShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: SuperShortcutIntent(),
            phrases: [
                "執行 \(.applicationName) 超級快捷鍵",
                "使用 \(.applicationName) 超級快捷鍵"
            ],
            shortTitle: "超級快捷鍵",
            systemImageName: "command"
        )
        AppShortcut(
            intent: OpenWalletIntent(),
            phrases: [
                "開啟 \(.applicationName) 錢包",
                "在 \(.applicationName) 打開錢包"
            ],
            shortTitle: "開啟錢包",
            systemImageName: "wallet.pass.fill"
        )
        AppShortcut(
            intent: ShowTransitCardIntent(),
            phrases: [
                "出示 \(.applicationName) 悠遊卡",
                "用 \(.applicationName) 感應乘車"
            ],
            shortTitle: "出示悠遊卡",
            systemImageName: "tram.fill"
        )
        AppShortcut(
            intent: CopyTopItemIntent(),
            phrases: [
                "複製 \(.applicationName) 第一筆速貼",
                "在 \(.applicationName) 複製常用項目"
            ],
            shortTitle: "複製速貼",
            systemImageName: "doc.on.doc.fill"
        )
        AppShortcut(
            intent: AddQuickCopyIntent(),
            phrases: [
                "在 \(.applicationName) 加入常用文字",
                "把內容記錄到 \(.applicationName) 常用文字"
            ],
            shortTitle: "加入常用文字",
            systemImageName: "square.and.pencil"
        )
        AppShortcut(
            intent: StartMetroLiveActivityIntent(),
            phrases: [
                "啟動 \(.applicationName) 捷運即時動態",
                "在 \(.applicationName) 追蹤捷運"
            ],
            shortTitle: "捷運即時動態",
            systemImageName: "airplane"
        )
        AppShortcut(
            intent: StartVoiceAssistantIntent(),
            phrases: [
                "開始 \(.applicationName) 語音助理",
                "用 \(.applicationName) 開始語音對話"
            ],
            shortTitle: "開始語音助理",
            systemImageName: "waveform"
        )
        AppShortcut(
            intent: StartAppLauncherLiveActivityIntent(),
            phrases: [
                "啟動 \(.applicationName) App 快速啟動器",
                "重新啟動 \(.applicationName) 動態島 App 選單"
            ],
            shortTitle: "App 快速啟動器",
            systemImageName: "square.grid.3x3.fill"
        )
    }
}

// MARK: - Live Activity 按鈕：複製常用項目（背景執行，不開啟 App）
// 與 SuperDashboardWidget/QuickCopyLiveActivity.swift 內的同名 Intent 對應，
// 系統會把動態島按鈕的動作交給主 App 行程執行。
@available(iOS 17.0, *)
struct CopyQuickItemIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "複製常用項目"
    static var openAppWhenRun: Bool = false

    @Parameter(title: "內容")
    var text: String

    @Parameter(title: "名稱")
    var label: String

    init() {}

    init(text: String, label: String) {
        self.text = text
        self.label = label
    }

    func perform() async throws -> some IntentResult {
        await MainActor.run { UIPasteboard.general.string = text }
        if let activity = Activity<QuickCopyAttributes>.activities.first {
            var state = activity.content.state
            state.lastCopiedText = label
            state.updateTimestamp = Date().timeIntervalSince1970
            await activity.update(ActivityContent(state: state, staleDate: nil))
        }
        return .result()
    }
}

// MARK: - 動態島呈現：退回主畫面後，用「帶提醒的更新」讓動態島自動展開數秒
enum IslandPresenter {
    private final class BackgroundTaskBox {
        var id: UIBackgroundTaskIdentifier = .invalid
    }

    /// 退回主畫面。使用私有 selector，僅適用於自行簽署安裝的版本，不能上架 App Store。
    static func sendAppToBackground() {
        UIControl().sendAction(#selector(URLSessionTask.suspend), to: UIApplication.shared, for: nil)
    }

    /// 先退回主畫面，等 App 進入背景後再執行 work（通常是帶 alertConfiguration 的更新）。
    /// 過程中向系統要一小段背景執行時間，避免 App 一退到背景就被凍結而來不及更新。
    static func leaveThenRun(_ work: @escaping () async -> Void) {
        DispatchQueue.main.async {
            let box = BackgroundTaskBox()
            box.id = UIApplication.shared.beginBackgroundTask(withName: "island-expand") {
                if box.id != .invalid {
                    UIApplication.shared.endBackgroundTask(box.id)
                    box.id = .invalid
                }
            }
            sendAppToBackground()
            Task {
                try? await Task.sleep(nanoseconds: 900_000_000)
                await work()
                await MainActor.run {
                    if box.id != .invalid {
                        UIApplication.shared.endBackgroundTask(box.id)
                        box.id = .invalid
                    }
                }
            }
        }
    }
}

// MARK: - App Intent: 加入常用文字（捷徑動作：把輸入項目記錄到常用文字）
// 與「分享選單」共用同一個 App Group 收件匣（key: sharedInbox），
// 主 App 回到前景時會自動投遞到網頁端的常用項目。不需要開啟 App。
enum QuickCopyInbox {
    static let groupID = "group.com.steveplayer87.superdashboard"
    static let inboxKey = "sharedInbox"
    static let inboxFolder = "SharedInbox"

    /// 圖片縮到最長邊 800px 的 JPEG，存進共用容器，回傳檔名
    static func storeImage(_ data: Data) -> String? {
        guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupID),
              let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 800
        ]
        guard let cg = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary),
              let jpeg = UIImage(cgImage: cg).jpegData(compressionQuality: 0.8) else { return nil }
        let dir = container.appendingPathComponent(inboxFolder, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let name = UUID().uuidString + ".jpg"
        do { try jpeg.write(to: dir.appendingPathComponent(name), options: .atomic) } catch { return nil }
        return name
    }

    /// 寫入後立刻通知「已在執行的主 App」去取件。
    /// 原因：捷徑會把 App 拉到前景，sceneDidBecomeActive 常常比 perform() 寫入更早，
    /// 那時收件匣還是空的，之後就沒有人再觸發取件。
    static let darwinName = "com.steveplayer87.superdashboard.inbox-updated"

    /// 診斷用：記錄最近一次取件的時間與結果
    static func logDrain(_ result: String) {
        guard let d = UserDefaults(suiteName: groupID) else { return }
        d.set(Date().timeIntervalSince1970, forKey: "diagLastDrainAt")
        d.set(result, forKey: "diagLastDrainResult")
    }
    static func notifyApp() {
        DispatchQueue.main.async { NotificationCenter.default.post(name: .quickCopyInboxUpdated, object: nil) }
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(),
                                             CFNotificationName(darwinName as CFString), nil, nil, true)
    }

    /// 主 App 把內容寫進網頁並確認持久化後，會把該筆 id 記在這裡
    static let ackKey = "inboxAckedIDs"
    static func waitForAck(_ ids: [String], timeout: TimeInterval) async -> Bool {
        guard !ids.isEmpty, let defaults = UserDefaults(suiteName: groupID) else { return false }
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            let acked = Set((defaults.array(forKey: ackKey) as? [String]) ?? [])
            if ids.allSatisfy(acked.contains) { return true }
            try? await Task.sleep(nanoseconds: 200_000_000)
        }
        return false
    }

    static func append(_ entries: [[String: String]]) -> Bool {
        // 沒簽到 App Group 時 containerURL 會是 nil；此時寫入會落到私有的偏好檔，分享延伸讀不到，直接視為失敗並回報。
        guard FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupID) != nil,
              let defaults = UserDefaults(suiteName: groupID) else { return false }
        var inbox = (defaults.array(forKey: inboxKey) as? [[String: String]]) ?? []
        inbox.append(contentsOf: entries)
        defaults.set(inbox, forKey: inboxKey)
        let saved = defaults.array(forKey: inboxKey) as? [[String: String]] ?? []
        let ok = saved.count >= inbox.count && Array(saved.suffix(entries.count)) == entries
        if ok { notifyApp() }
        return ok
    }
}

@available(iOS 16.0, *)
enum AddQuickCopyError: Error, CustomLocalizedStringResourceConvertible {
    case empty
    case storageUnavailable
    case imageFailed
    case unsupported

    var localizedStringResource: LocalizedStringResource {
        switch self {
        case .empty: return "沒有可加入的內容，請提供文字、網址或圖片"
        case .storageUnavailable: return "無法寫入共用儲存空間，請確認 App Group 已啟用"
        case .imageFailed: return "圖片處理失敗，未加入任何內容"
        case .unsupported: return "不支援這種內容，請提供圖片、文字或網址"
        }
    }
}

@available(iOS 16.0, *)
struct AddQuickCopyIntent: AppIntent {
    static var title: LocalizedStringResource = "加入常用文字"
    static var description = IntentDescription("把輸入的文字、網址或圖片記錄到超級儀表板的常用文字")
    // 背景執行，不開啟 App。成功與否由「寫入驗證 + App 回報確認」兩段決定（見 perform）。
    static var openAppWhenRun: Bool = false

    static var parameterSummary: some ParameterSummary {
        Summary("將 \(\.$input) 加入常用文字") {
            \.$content
        }
    }

    // 主要輸入：接上前一個動作的輸出（例如「捷徑輸入」的圖片、文字、網址檔案）。
    // 用「檔案」型別接收，才能拿到圖片本身；若用文字型別，捷徑只會把圖片轉成檔名。
    @Parameter(title: "輸入項目", description: "要記錄的圖片或文字（接上前一個動作的輸出）",
               supportedTypeIdentifiers: ["public.data"],
               inputConnectionBehavior: .connectToPreviousIntentResult)
    var input: IntentFile?

    // 直接輸入文字或網址
    @Parameter(title: "文字", description: "（選填）直接輸入要記錄的文字或網址")
    var content: String?

    func perform() async throws -> some IntentResult & ProvidesDialog {
        var entries: [[String: String]] = []

        if let file = input {
            let data = file.data
            if UIImage(data: data) != nil {
                guard let name = QuickCopyInbox.storeImage(data) else { throw AddQuickCopyError.imageFailed }
                entries.append(["kind": "image", "value": name, "id": UUID().uuidString])
            } else if let text = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty {
                entries.append(["kind": "text", "value": text, "id": UUID().uuidString])
            } else {
                throw AddQuickCopyError.unsupported
            }
        }
        if let text = content?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty {
            entries.append(["kind": "text", "value": text, "id": UUID().uuidString])
        }

        guard !entries.isEmpty else { throw AddQuickCopyError.empty }
        // 第一段驗證：寫入共用收件匣並讀回比對，失敗直接報錯
        guard QuickCopyInbox.append(entries) else { throw AddQuickCopyError.storageUnavailable }

        // 第二段驗證：App 正在執行時會立刻取件並回報「已存進常用項目」，最多等 4 秒
        let ids = entries.compactMap { $0["id"] }
        if await QuickCopyInbox.waitForAck(ids, timeout: 4) {
            return .result(dialog: "已加入常用文字（\(entries.count) 筆，App 已確認）")
        }
        // 內容已安全暫存，但 App 目前不在執行，開啟後會自動加入
        return .result(dialog: "已暫存 \(entries.count) 筆，開啟超級儀表板後會自動加入（尚未經 App 確認）")
    }
}

extension Notification.Name {
    static let quickCopyInboxUpdated = Notification.Name("quickCopyInboxUpdated")
}
