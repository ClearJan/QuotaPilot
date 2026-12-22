import Darwin
import SwiftUI
import WidgetKit

struct WindowLimit: Decodable {
    let label: String
    let remaining: Double
    let reset: TimeInterval?
}
struct Item: Decodable, Identifiable {
    var id: String { service }
    let service: String
    let limits: [WindowLimit]
    let expiry: TimeInterval
    var color: Color {
        switch service {
        case "Gemini": return .blue
        case "Codex": return .mint
        default: return .purple
        }
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let items: [Item]
}
struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), items: ["Gemini", "Antigravity", "Codex"].map { name in
            Item(service: name, limits: [], expiry: 0)
        })
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(read(context))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let first = read(context)
        let end = first.date.addingTimeInterval(900)
        let events = Set(first.items.map(\.expiry)).sorted().map(Date.init(timeIntervalSince1970:))
            .filter { $0 > first.date && $0 < end }
            .map { Entry(date: $0, items: first.items) }
        completion(Timeline(entries: [first] + events, policy: .after(end)))
    }

    private func read(_ context: Context) -> Entry {
        guard let path = getpwuid(getuid())?.pointee.pw_dir else { return placeholder(in: context) }
        let url = URL(fileURLWithPath: String(cString: path), isDirectory: true)
            .appendingPathComponent("Library/Application Support/com.opensource.geminiquota/QuotaPilot/widget/limits.json")
        guard let bytes = try? Data(contentsOf: url),
              let items = try? JSONDecoder().decode([Item].self, from: bytes) else {
            return placeholder(in: context)
        }
        return Entry(date: Date(), items: items)
    }
}
struct Display: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry
    var small: Bool { family == .systemSmall }
    var large: Bool { family == .systemLarge }
    var body: some View {
        VStack(alignment: .leading, spacing: large ? 14 : 7) {
            HStack(spacing: 5) {
                Image(systemName: "location.north.circle.fill").foregroundStyle(.blue)
                Text("QuotaPilot").bold()
                Spacer()
                if !small { Text("剩余额度").foregroundStyle(.secondary).font(.caption) }
            }.font(.headline)
            ForEach(entry.items) { item in
                let limits = item.expiry > entry.date.timeIntervalSince1970 ? item.limits : []
                let preferred = limits.min { $0.remaining < $1.remaining }
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 5) {
                        Circle().fill(item.color).frame(width: 6, height: 6)
                        Text(item.service).fontWeight(.medium).lineLimit(1)
                        Spacer(minLength: 0)
                        if let preferred {
                            if small {
                                Text("\(Int(preferred.remaining.rounded()))%").bold()
                            } else {
                                ForEach(limits.indices, id: \.self) { i in
                                    Text(limits[i].label).foregroundStyle(.secondary)
                                    Text("\(Int(limits[i].remaining.rounded()))%").bold()
                                }
                            }
                        } else { Text("—").foregroundStyle(.secondary) }
                    }.font(large ? .body : .caption).monospacedDigit().minimumScaleFactor(0.76)
                    if let preferred {
                        ProgressView(value: preferred.remaining / 100).tint(item.color)
                            .controlSize(.mini)
                        if large, let reset = preferred.reset {
                            HStack {
                                Text(preferred.label + " 重置")
                                Text(Date(timeIntervalSince1970: reset), style: .relative)
                            }.font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }.frame(maxHeight: .infinity)
            }
        }
        .containerBackground(.background, for: .widget)
    }
}
@main
struct QuotaPilotWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "QuotaPilotWidget", provider: Provider()) { entry in
            Display(entry: entry)
        }
        .configurationDisplayName("QuotaPilot")
        .description("查看各服务当前账号的剩余额度。")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
