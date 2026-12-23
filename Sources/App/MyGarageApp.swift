import SwiftUI

@main
struct MyGarageApp: App {
    @Environment(\.scenePhase) private var phase
    @State private var garage: Garage
    @State private var sync: SyncService
    /// The first-launch choice (on this iPhone or on a server) is made.
    @AppStorage(Prefs.welcomeDone) private var welcomed = false
    /// The QR code of the site was scanned: connect with its code.
    @State private var link: SyncService.LinkRequest?

    init() {
        Theme.dressBars()
        // The pictures of the README are taken in a garage of their own, never on a server.
        let garage = Demo.isOn ? Demo.garage() : Garage()
        _garage = State(initialValue: garage)
        _sync = State(initialValue: SyncService(garage: garage, enabled: !Demo.isOn))
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if Demo.isOn ? Demo.introPage != nil : (!welcomed && !sync.isOn) {
                    WelcomeView { withAnimation { welcomed = true } }
                } else {
                    RootView()
                }
            }
            .environment(garage)
            .environment(sync)
            .task { await Demo.ready() }
            .onOpenURL { url in
                if let request = SyncService.LinkRequest(url) { link = request }
            }
            .sheet(item: $link, onDismiss: {
                if sync.isOn { withAnimation { welcomed = true } }
            }) { request in
                ServerConnectView(link: request)
                    .environment(garage)
                    .environment(sync)
                    .modifier(Dressed())
            }
            .onChange(of: phase) { _, now in
                // Back in the app: what changed on the other devices. Leaving it: the reminders
                // written again with the latest km and payments.
                if now == .active {
                    Task {
                        await sync.sync()
                        await refreshReminders()
                    }
                } else if now == .background {
                    Task { await refreshReminders() }
                }
            }
            .modifier(Dressed())
        }
    }

    @MainActor private func refreshReminders() async {
        let defaults = UserDefaults.standard
        let hour = defaults.object(forKey: Reminders.hourKey) as? Int ?? 9
        await Reminders.schedule(garage.agenda(), enabled: defaults.bool(forKey: Reminders.enabledKey), hour: hour)
    }
}

/// Settings stored with @AppStorage.
enum Prefs {
    static let welcomeDone = "welcomeDone"
    /// The look chosen in Settings (`Palette.id`).
    static let theme = "theme"
}

/// Numbers as the site writes them: the thousands always with a dot (2.800, not 2800).
enum Format {
    static func grouped(_ n: Int) -> String {
        let digits = String(abs(n))
        var out = ""
        for (i, c) in digits.enumerated() {
            if i > 0 && (digits.count - i) % 3 == 0 { out.append(".") }
            out.append(c)
        }
        return n < 0 ? "-" + out : out
    }

    static func km(_ n: Int?) -> String {
        guard let n else { return "—" }
        return grouped(n) + " km"
    }

    /// "1.234,50 €".
    static func money(_ amount: Double?) -> String {
        guard let amount, amount.isFinite else { return "—" }
        let cents = Int((abs(amount) * 100).rounded())
        let text = grouped(cents / 100) + "," + String(format: "%02d", cents % 100) + " €"
        return amount < 0 ? "-" + text : text
    }

    /// Whole euros when there are no cents: "412 €".
    static func shortMoney(_ amount: Double) -> String {
        let cents = Int((abs(amount) * 100).rounded())
        return cents % 100 == 0 ? grouped(cents / 100) + " €" : money(amount)
    }

    /// A whole number typed by hand: "120.000", "120 000" or "120000"; nil when empty or not a number.
    static func int(_ text: String) -> Int? {
        let clean = text.filter { !" .'\u{00a0}".contains($0) }
        guard !clean.isEmpty else { return nil }
        return Int(clean)
    }

    /// An amount typed by hand: "180,50", "1.234,50" or "180.5".
    static func amount(_ text: String) -> Double? {
        var clean = text.replacingOccurrences(of: "€", with: "").filter { !$0.isWhitespace }
        guard !clean.isEmpty else { return nil }
        if clean.contains(",") {
            clean = clean.replacingOccurrences(of: ".", with: "").replacingOccurrences(of: ",", with: ".")
        } else if clean.filter({ $0 == "." }).count > 1 || (clean.split(separator: ".").last?.count == 3 && clean.contains(".")) {
            // "1.234": the dot of the thousands.
            clean = clean.replacingOccurrences(of: ".", with: "")
        }
        return Double(clean)
    }

    /// For the fields: "98400" → "98.400", "180.5" → "180,50".
    static func field(_ n: Int?) -> String { n.map(grouped) ?? "" }
    static func field(_ amount: Double?) -> String {
        guard let amount else { return "" }
        let cents = Int((amount * 100).rounded())
        return String(cents / 100) + "," + String(format: "%02d", abs(cents % 100))
    }
}
