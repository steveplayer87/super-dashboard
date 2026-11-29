import SwiftUI
import WidgetKit
import AppIntents

private let showcaseGroupID = "group.com.steveplayer87.superdashboard"
private let showcaseProfilesKey = "showcaseProfiles"

struct ShowcaseProfileEntity: AppEntity, Identifiable {
    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "展示組別")
    static var defaultQuery = ShowcaseProfileQuery()
    let id: String
    let name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct ShowcaseProfileQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [ShowcaseProfileEntity] {
        let all = loadProfiles()
        return identifiers.compactMap { id in all.first(where: { $0.id == id }) }
    }
    func suggestedEntities() async throws -> [ShowcaseProfileEntity] { loadProfiles() }
    private func loadProfiles() -> [ShowcaseProfileEntity] {
        let rows = UserDefaults(suiteName: showcaseGroupID)?.array(forKey: showcaseProfilesKey) as? [[String: Any]] ?? []
        return rows.compactMap { row in
            guard let id = row["id"] as? String else { return nil }
            return ShowcaseProfileEntity(id: id, name: row["name"] as? String ?? "未命名組別")
        }
    }
}

struct ShowcaseWidgetConfiguration: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "展示內容"
    static var description = IntentDescription("選擇這個桌面小工具要顯示的照片組別。")
    @Parameter(title: "展示組別") var profile: ShowcaseProfileEntity?
    init() { self.profile = nil }
}

private struct ShowcaseEntry: TimelineEntry {
    let date: Date
    let profileName: String
    let slogan: String
    let image: UIImage?
    let fontSize: Double
    let fontWeight: String
    let textColor: String
    let zoom: Double
    let offsetX: Double
    let offsetY: Double
}

private struct ShowcaseProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> ShowcaseEntry { fallbackEntry() }
    func snapshot(for configuration: ShowcaseWidgetConfiguration, in context: Context) async -> ShowcaseEntry {
        load(profileID: configuration.profile?.id ?? "default", imageIndex: 0)
    }
    func timeline(for configuration: ShowcaseWidgetConfiguration, in context: Context) async -> Timeline<ShowcaseEntry> {
        let profileID = configuration.profile?.id ?? "default"
        let profile = profileData(profileID)
        let files = profile?["imageFiles"] as? [String] ?? []
        let interval: TimeInterval = 6 * 60 * 60
        let now = Date()
        let index = files.isEmpty ? 0 : Int(now.timeIntervalSince1970 / interval) % files.count
        let entry = load(profileID: profileID, imageIndex: index, date: now)
        return Timeline(entries: [entry], policy: .after(now.addingTimeInterval(interval)))
    }
    private func fallbackEntry() -> ShowcaseEntry {
        ShowcaseEntry(date: .now, profileName: "預設展示", slogan: "把喜歡的日常放在眼前", image: nil, fontSize: 20, fontWeight: "bold", textColor: "#FFFFFF", zoom: 1, offsetX: 0, offsetY: 0)
    }
    private func profileData(_ id: String) -> [String: Any]? {
        let rows = UserDefaults(suiteName: showcaseGroupID)?.array(forKey: showcaseProfilesKey) as? [[String: Any]] ?? []
        return rows.first(where: { ($0["id"] as? String) == id })
    }
    private func load(profileID: String, imageIndex: Int, date: Date = .now) -> ShowcaseEntry {
        guard let row = profileData(profileID) else { return fallbackEntry() }
        let files = row["imageFiles"] as? [String] ?? []
        var image: UIImage?
        if !files.isEmpty, let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: showcaseGroupID) {
            let filename = files[imageIndex % files.count]
            image = UIImage(contentsOfFile: container.appendingPathComponent("WidgetMedia/\(filename)").path)
        }
        return ShowcaseEntry(date: date, profileName: row["name"] as? String ?? "展示組別", slogan: row["slogan"] as? String ?? "", image: image,
            fontSize: row["fontSize"] as? Double ?? 20, fontWeight: row["fontWeight"] as? String ?? "bold", textColor: row["textColor"] as? String ?? "#FFFFFF",
            zoom: row["zoom"] as? Double ?? 1, offsetX: row["offsetX"] as? Double ?? 0, offsetY: row["offsetY"] as? Double ?? 0)
    }
}

private struct ShowcaseView: View {
    let entry: ShowcaseEntry
    @Environment(\.widgetFamily) private var family
    private var displaySlogan: String { let value = entry.slogan.trimmingCharacters(in: .whitespacesAndNewlines); return value.isEmpty ? "把喜歡的日常放在眼前" : value }
    private var weight: Font.Weight {
        switch entry.fontWeight { case "light": return .light; case "regular": return .regular; case "medium": return .medium; case "semibold": return .semibold; case "heavy": return .heavy; default: return .bold }
    }
    private var textColor: Color { Color(hex: entry.textColor) }
    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .bottomLeading) {
                LinearGradient(colors: [Color(red: 0.12, green: 0.11, blue: 0.09), .black], startPoint: .topLeading, endPoint: .bottomTrailing)
                if let image = entry.image {
                    Image(uiImage: image).resizable().scaledToFill()
                        .frame(width: proxy.size.width, height: proxy.size.height)
                        .scaleEffect(entry.zoom)
                        .offset(x: entry.offsetX * proxy.size.width, y: entry.offsetY * proxy.size.height)
                        .clipped()
                }
                LinearGradient(stops: [.init(color: .black.opacity(0.06), location: 0), .init(color: .black.opacity(0.16), location: 0.42), .init(color: .black.opacity(0.78), location: 1)], startPoint: .top, endPoint: .bottom)
                VStack(alignment: .leading, spacing: 7) {
                    Label("SUPER DASHBOARD", systemImage: "sparkles").font(.system(size: 9, weight: .bold, design: .rounded)).foregroundStyle(Color(red: 0.98, green: 0.76, blue: 0.40))
                    Spacer(minLength: 4)
                    Text(displaySlogan).font(.system(size: min(entry.fontSize, family == .systemSmall ? 25 : 32), weight: weight, design: .rounded)).foregroundStyle(textColor)
                        .lineLimit(family == .systemSmall ? 3 : 3).minimumScaleFactor(0.62).fixedSize(horizontal: false, vertical: true)
                        .shadow(color: .black.opacity(0.58), radius: 3, x: 0, y: 1)
                }.padding(14).frame(width: proxy.size.width, height: proxy.size.height, alignment: .bottomLeading)
            }.frame(width: proxy.size.width, height: proxy.size.height).clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        }.containerBackground(for: .widget) { Color.clear }
    }
}

private extension Color {
    init(hex: String) {
        let raw = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        let value = UInt64(raw, radix: 16) ?? 0xFFFFFF
        self.init(.sRGB, red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255, blue: Double(value & 0xFF) / 255, opacity: 1)
    }
}

struct SuperDashboardShowcaseWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "SuperDashboardShowcaseWidget", intent: ShowcaseWidgetConfiguration.self, provider: ShowcaseProvider()) { entry in
            ShowcaseView(entry: entry)
        }
        .configurationDisplayName("超級儀表板展示")
        .description("選擇照片組別，展示自訂圖片與標語。")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}
