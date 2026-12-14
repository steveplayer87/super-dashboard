import ActivityKit
import WidgetKit
import SwiftUI
import AppIntents
import UIKit

// MARK: - 複製動作（保留舊有常用速貼）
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

private enum QuickCopyStyle {
    static let teal = Color(red: 0.25, green: 0.66, blue: 0.64)
    static let gold = Color(red: 0.94, green: 0.77, blue: 0.38)
    static let cardBg = Color(red: 0.08, green: 0.09, blue: 0.11)
    static let maxItems = 10
    static let columns = 5
}

private struct IslandSecondsClock: View {
    var body: some View {
        // 使用系統時間軸每秒更新，只顯示秒數。
        TimelineView(.periodic(from: .now, by: 1)) { context in
            Text(String(format: "%02d", Calendar.current.component(.second, from: context.date)))
                .font(.system(size: 13, weight: .bold, design: .monospaced))
                .monospacedDigit()
                .foregroundColor(.white)
                .lineLimit(1)
                .fixedSize(horizontal: true, vertical: false)
                .frame(width: 24, alignment: .center)
                .accessibilityLabel("秒數：\(Calendar.current.component(.second, from: context.date))")
        }
    }
}

// MARK: - App 啟動器：兩排五欄，點擊直接交給 iOS 開啟目標 App
private struct AppLauncherGrid: View {
    let items: [LauncherItemData]
    let iconSize: CGFloat
    let labelSize: CGFloat

    private var columns: [GridItem] {
        Array(repeating: GridItem(.flexible(minimum: 0), spacing: 3), count: 5)
    }

    var body: some View {
        LazyVGrid(columns: columns, alignment: .center, spacing: 7) {
            ForEach(Array(items.prefix(10)), id: \.id) { item in
                launcherCell(item)
            }
        }
        .padding(.horizontal, 3)
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder
    private func launcherCell(_ item: LauncherItemData) -> some View {
        let tile = VStack(spacing: 2) {
            Image(item.iconAsset)
                .resizable()
                .scaledToFit()
                .frame(width: iconSize, height: iconSize)
                .clipShape(RoundedRectangle(cornerRadius: max(5, iconSize * 0.2), style: .continuous))
            Text(item.label)
                .font(.system(size: labelSize, weight: .semibold))
                .foregroundColor(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.55)
                .allowsTightening(true)
                .frame(maxWidth: .infinity)
        }
        .frame(maxWidth: .infinity, minHeight: iconSize + labelSize + 5)
        .contentShape(Rectangle())

        if let destination = URL(string: item.url), !item.url.isEmpty {
            Link(destination: destination) { tile }
                .buttonStyle(.plain)
                .accessibilityLabel("開啟\(item.label)")
        } else {
            tile.opacity(0.58)
                .accessibilityLabel("\(item.label)，啟動網址尚未設定")
        }
    }
}

// 兩排五格的舊有常用速貼（保留原功能）
private struct QuickCopyGrid: View {
    let items: [QuickCopyItemData]
    let chipHeight: CGFloat

    private var rows: [[QuickCopyItemData]] {
        let capped = Array(items.prefix(QuickCopyStyle.maxItems))
        return stride(from: 0, to: capped.count, by: QuickCopyStyle.columns).map {
            Array(capped[$0..<min($0 + QuickCopyStyle.columns, capped.count)])
        }
    }

    var body: some View {
        VStack(spacing: 4) {
            ForEach(rows.indices, id: \.self) { r in
                HStack(spacing: 4) {
                    ForEach(rows[r], id: \.id) { item in
                        Button(intent: CopyQuickItemIntent(text: item.text, label: item.label)) {
                            let symbolName: String = item.isLink ? "link" : "doc.on.clipboard.fill"
                            HStack(spacing: 4) {
                                Image(systemName: symbolName)
                                    .font(.system(size: 9))
                                    .foregroundColor(item.isLink ? QuickCopyStyle.gold : QuickCopyStyle.teal)
                                Text(item.label)
                                    .font(.system(size: 11, weight: .semibold))
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.75)
                                    .foregroundColor(.white)
                            }
                            .frame(maxWidth: .infinity, minHeight: chipHeight)
                            .padding(.horizontal, 3)
                            .background(Color.white.opacity(0.12))
                            .cornerRadius(7)
                        }
                        .buttonStyle(.plain)
                    }
                    ForEach(0..<(QuickCopyStyle.columns - rows[r].count), id: \.self) { _ in
                        Color.clear.frame(maxWidth: .infinity, minHeight: 1, maxHeight: 1)
                    }
                }
            }
        }
    }
}

struct QuickCopyLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: QuickCopyAttributes.self) { context in
            if context.state.mode == "speech" {
                VStack(alignment: .leading, spacing: 7) {
                    HStack(spacing: 7) {
                        Image(systemName: "waveform").foregroundColor(QuickCopyStyle.teal)
                        Text(context.state.speechIsListening == true ? "語音助理正在聆聽" : "語音辨識完成").font(.system(size: 12, weight: .bold)).foregroundColor(.white)
                        Spacer()
                        IslandSecondsClock()
                    }
                    Text(context.state.speechTranscript?.isEmpty == false ? (context.state.speechTranscript ?? "") : "等待語音內容…")
                        .font(.system(size: 13, weight: .medium)).foregroundColor(.white.opacity(0.9)).lineLimit(3).multilineTextAlignment(.leading)
                }.padding(14).background(QuickCopyStyle.cardBg)
            } else if context.state.mode == "launcher", let launcherItems = context.state.launcherItems {
                VStack(spacing: 10) {
                    HStack {
                        Image(systemName: "square.grid.3x3.fill")
                            .foregroundColor(QuickCopyStyle.teal)
                            .font(.system(size: 13))
                        Text("App 快速啟動器")
                            .font(.system(size: 12, weight: .bold))
                            .foregroundColor(.white)
                        Spacer()
                        Image(systemName: "rocket.fill")
                            .font(.system(size: 13))
                            .foregroundColor(QuickCopyStyle.gold)
                    }
                    AppLauncherGrid(items: launcherItems, iconSize: 36, labelSize: 10)
                }
                .padding(14)
                .background(QuickCopyStyle.cardBg)
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Image(systemName: "doc.on.doc.fill")
                            .foregroundColor(QuickCopyStyle.teal)
                            .font(.system(size: 13))
                        Text("Super Dashboard · 常用項目")
                            .font(.system(size: 12, weight: .bold))
                            .foregroundColor(.white)
                        Spacer()
                        if let copied = context.state.lastCopiedText {
                            Text("已複製「\(copied.prefix(8))」")
                                .font(.system(size: 10, weight: .semibold))
                                .foregroundColor(QuickCopyStyle.gold)
                        }
                    }
                    QuickCopyGrid(items: context.state.items, chipHeight: 30)
                }
                .padding(14)
                .background(QuickCopyStyle.cardBg)
            }
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    IslandSecondsClock()
                        .padding(.leading, 7)
                        .padding(.top, 2)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if context.state.mode == "speech" {
                        Image(systemName: context.state.speechIsListening == true ? "waveform" : "checkmark.circle.fill")
                            .font(.system(size: 18, weight: .semibold))
                            .foregroundColor(QuickCopyStyle.teal)
                            .frame(width: 26, height: 26)
                            .padding(.trailing, 7)
                            .padding(.top, 1)
                    } else {
                        Image(systemName: "rocket.fill")
                            .font(.system(size: 18, weight: .semibold))
                            .foregroundColor(QuickCopyStyle.gold)
                            .frame(width: 26, height: 26)
                            .padding(.trailing, 7)
                            .padding(.top, 1)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if context.state.mode == "speech" {
                        Text(context.state.speechTranscript?.isEmpty == false ? (context.state.speechTranscript ?? "") : "正在聆聽…")
                            .font(.system(size: 12, weight: .medium)).foregroundColor(.white).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 8).padding(.vertical, 6)
                    } else if context.state.mode == "launcher", let launcherItems = context.state.launcherItems {
                        AppLauncherGrid(items: launcherItems, iconSize: 36, labelSize: 9)
                            .padding(.horizontal, 3)
                            .padding(.top, 2)
                            .padding(.bottom, 4)
                    } else {
                        QuickCopyGrid(items: context.state.items, chipHeight: 29)
                            .padding(.horizontal, 5)
                            .padding(.top, 3)
                            .padding(.bottom, 4)
                            .frame(maxWidth: .infinity)
                    }
                }
            } compactLeading: {
                HStack(spacing: 3) {
                    Image(systemName: context.state.mode == "speech" ? "waveform" : (context.state.mode == "launcher" ? "square.grid.3x3.fill" : "doc.on.doc.fill"))
                        .font(.system(size: 10))
                        .foregroundColor(QuickCopyStyle.teal)
                    Text(context.state.mode == "speech" ? "語音" : (context.state.mode == "launcher" ? "APP" : "速貼"))
                        .font(.system(size: 10, weight: .heavy))
                        .foregroundColor(.white)
                }
                .padding(.leading, 4)
            } compactTrailing: {
                IslandSecondsClock()
                    .foregroundColor(QuickCopyStyle.gold)
                    .padding(.trailing, 4)
            } minimal: {
                IslandSecondsClock().frame(width: 24)
            }
            .keylineTint(QuickCopyStyle.teal)
        }
    }
}
