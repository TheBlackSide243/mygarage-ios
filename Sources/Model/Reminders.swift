import Foundation
import UserNotifications

/// Reminders made on this iPhone (no server, no push): a notification some days before each
/// deadline and before each service expected by date. Written again every time the app opens or
/// the garage changes, so they follow the km and the payments.
enum Reminders {
    static let enabledKey = "reminders"
    static let hourKey = "remindersHour"
    private static let prefix = "mygarage."

    /// Asks the permission once; false when the user said no.
    static func allow() async -> Bool {
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        switch settings.authorizationStatus {
        case .authorized, .provisional, .ephemeral: return true
        case .denied: return false
        default: return (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
        }
    }

    /// One notification to write: when and what.
    struct Plan: Equatable {
        let id: String
        let day: String
        let title: String
        let body: String
    }

    /// What to remind, from the agenda: deadlines at their reminder day (30 days before, or as set)
    /// and on the day; plan entries 14 days before the day they are expected. Only days to come,
    /// the nearest first, at most 60 (iOS keeps 64).
    static func plans(_ agenda: [AgendaEntry], today: String = Day.key()) -> [Plan] {
        var out: [Plan] = []
        for entry in agenda {
            let name = entry.vehicle.title
            switch entry.what {
            case .deadline(let deadline, _):
                guard let due = deadline.due else { continue }
                let what = Planner.deadlineName(deadline)
                let before = Day.add(due, days: -(deadline.remindDays ?? 30))
                out.append(Plan(id: "\(deadline.id.uuidString)-before", day: before, title: "\(what) · \(name)",
                                body: String(localized: "Scade il \(Day.text(due)).")))
                out.append(Plan(id: "\(deadline.id.uuidString)-due", day: due, title: "\(what) · \(name)",
                                body: String(localized: "Scade oggi.")))
            case .task(let task, let state):
                guard let when = state.when else { continue }
                let what = Planner.taskName(task)
                let body = state.kmLeft.map { String(localized: "Mancano circa \($0.formatted()) km, o entro il \(Day.text(when)).") }
                    ?? String(localized: "Da fare entro il \(Day.text(when)).")
                out.append(Plan(id: "\(task.id.uuidString)-before", day: Day.add(when, days: -14), title: "\(what) · \(name)", body: body))
            }
        }
        return Array(out.filter { $0.day > today }.sorted { $0.day < $1.day }.prefix(60))
    }

    /// Writes the reminders again (or removes them all when they are off).
    static func schedule(_ agenda: [AgendaEntry], enabled: Bool, hour: Int) async {
        let center = UNUserNotificationCenter.current()
        let pending = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(prefix) }
        center.removePendingNotificationRequests(withIdentifiers: pending)
        guard enabled else { return }
        for plan in plans(agenda) {
            guard let p = Day.parts(plan.day) else { continue }
            let content = UNMutableNotificationContent()
            content.title = plan.title
            content.body = plan.body
            content.sound = .default
            let when = DateComponents(year: p.year, month: p.month, day: p.day, hour: hour, minute: 0)
            let trigger = UNCalendarNotificationTrigger(dateMatching: when, repeats: false)
            try? await center.add(UNNotificationRequest(identifier: prefix + plan.id, content: content, trigger: trigger))
        }
    }
}
