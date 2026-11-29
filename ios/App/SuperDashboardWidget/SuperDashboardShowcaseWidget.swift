import SwiftUI
import WidgetKit

private struct ShowcaseEntry: TimelineEntry {
    let date: Date
    let slogan: String
    let image: UIImage?
}

private struct ShowcaseProvider: TimelineProvider {
    func placeholder(in context: Context) -> ShowcaseEntry {
        ShowcaseEntry(date: .now, slogan: "把喜歡的日常放在眼前", image: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (ShowcaseEntry) -> Void) {
        completion(load())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ShowcaseEntry>) -> Void) {
        completion(Timeline(entries: [load()], policy: .never))
    }

    private func load() -> ShowcaseEntry {
        let defaults = UserDefaults(suiteName: "group.com.steveplayer87.superdashboard")
        let slogan = defaults?.string(forKey: "homeWidgetSlogan") ?? ""
        var image: UIImage?
        if let raw = defaults?.string(forKey: "homeWidgetImage"),
           let payload = raw.components(separatedBy: ",").last,
           let data = Data(base64Encoded: payload) {
            image = UIImage(data: data)
        }
        return ShowcaseEntry(date: .now, slogan: slogan, image: image)
    }
}

private struct ShowcaseView: View {
    let entry: ShowcaseEntry
    @Environment(\.widgetFamily) private var family

    private var displaySlogan: String {
        let value = entry.slogan.trimmingCharacters(in: .whitespacesAndNewlines)
        return value.isEmpty ? "把喜歡的日常放在眼前" : value
    }

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .bottomLeading) {
                LinearGradient(
                    colors: [Color(red: 0.12, green: 0.11, blue: 0.09), .black],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )

                if let image = entry.image {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                        .frame(width: proxy.size.width, height: proxy.size.height)
                        .clipped()
                }

                LinearGradient(
                    stops: [
                        .init(color: .black.opacity(0.08), location: 0),
                        .init(color: .black.opacity(0.12), location: 0.38),
                        .init(color: .black.opacity(0.78), location: 1)
                    ],
                    startPoint: .top,
                    endPoint: .bottom
                )

                VStack(alignment: .leading, spacing: 7) {
                    Label("SUPER DASHBOARD", systemImage: "sparkles")
                        .font(.system(size: 9, weight: .bold, design: .rounded))
                        .foregroundStyle(Color(red: 0.98, green: 0.76, blue: 0.40))

                    Spacer(minLength: 4)

                    Text(displaySlogan)
                        .font(.system(size: family == .systemSmall ? 17 : 21, weight: .heavy, design: .rounded))
                        .foregroundStyle(.white)
                        .lineLimit(family == .systemSmall ? 3 : 2)
                        .minimumScaleFactor(0.68)
                        .fixedSize(horizontal: false, vertical: true)
                        .shadow(color: .black.opacity(0.55), radius: 3, x: 0, y: 1)
                }
                .padding(14)
                .frame(width: proxy.size.width, height: proxy.size.height, alignment: .bottomLeading)
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        }
        .containerBackground(for: .widget) { Color.clear }
    }
}

struct SuperDashboardShowcaseWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "SuperDashboardShowcaseWidget", provider: ShowcaseProvider()) { entry in
            ShowcaseView(entry: entry)
        }
        .configurationDisplayName("超級儀表板展示")
        .description("展示自訂標語與滿版圖片。")
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    }
}
