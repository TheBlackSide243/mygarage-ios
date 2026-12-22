import Foundation

/// Days as the app writes them: "2026-12-22", in local time. The sums are done on whole days in
/// UTC, so the hour and the summer time never move a day.
enum Day {
    private static let utc: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC") ?? .current
        return calendar
    }()

    /// The day of a date, here.
    static func key(_ date: Date = Date()) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 1970, c.month ?? 1, c.day ?? 1)
    }

    /// Year, month and day of "YYYY-MM-DD"; nil when it is not a day that exists (30 February).
    static func parts(_ day: String) -> (year: Int, month: Int, day: Int)? {
        let bits = day.split(separator: "-")
        guard day.count == 10, bits.count == 3, let y = Int(bits[0]), let m = Int(bits[1]), let d = Int(bits[2]),
              (1...12).contains(m), d >= 1, d <= daysIn(year: y, month: m) else { return nil }
        return (y, m, d)
    }

    private static func daysIn(year: Int, month: Int) -> Int {
        switch month {
        case 2: return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0 ? 29 : 28
        case 4, 6, 9, 11: return 30
        default: return 31
        }
    }

    static func isDay(_ text: String?) -> Bool {
        guard let text else { return false }
        return parts(text) != nil
    }

    /// Midnight UTC of the day, for the sums.
    private static func utcDate(_ day: String) -> Date? {
        guard let p = parts(day) else { return nil }
        return utc.date(from: DateComponents(year: p.year, month: p.month, day: p.day))
    }

    private static func utcKey(_ date: Date) -> String {
        let c = utc.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 1970, c.month ?? 1, c.day ?? 1)
    }

    /// Days from a to b (b later: positive).
    static func between(_ a: String, _ b: String) -> Int {
        guard let x = utcDate(a), let y = utcDate(b) else { return 0 }
        return Int((y.timeIntervalSince(x) / 86_400).rounded())
    }

    static func add(_ day: String, days n: Int) -> String {
        guard let date = utcDate(day), let moved = utc.date(byAdding: .day, value: n, to: date) else { return day }
        return utcKey(moved)
    }

    /// The same day n months later; the 31st becomes the last day of a shorter month.
    static func add(_ day: String, months n: Int) -> String {
        guard let p = parts(day) else { return day }
        let month = p.month - 1 + n
        let year = p.year + Int((Double(month) / 12).rounded(.down))
        let mm = ((month % 12) + 12) % 12
        let first = utc.date(from: DateComponents(year: year, month: mm + 1, day: 1)) ?? Date()
        let last = utc.range(of: .day, in: .month, for: first)?.count ?? 28
        return String(format: "%04d-%02d-%02d", year, mm + 1, min(p.day, last))
    }

    /// The day as a date here (noon, safe from the summer time), for the pickers.
    static func date(_ day: String?) -> Date? {
        guard let day, let p = parts(day) else { return nil }
        return Calendar.current.date(from: DateComponents(year: p.year, month: p.month, day: p.day, hour: 12))
    }

    /// "22 dic 2026".
    static func text(_ day: String?) -> String {
        guard let date = date(day) else { return "—" }
        return date.formatted(.dateTime.day().month(.abbreviated).year())
    }

    /// "tra 3 giorni", "ieri", "2 mesi fa".
    static func relative(_ days: Int?) -> String {
        guard let days else { return "" }
        switch days {
        case 0: return String(localized: "oggi")
        case 1: return String(localized: "domani")
        case -1: return String(localized: "ieri")
        default: break
        }
        let n = abs(days)
        let amount: String
        if n < 45 { amount = String(localized: "\(n) giorni") }
        else if n < 548 { amount = String(localized: "\(Int((Double(n) / 30.4).rounded())) mesi") }
        else { amount = String(localized: "\(String(format: "%.1f", Double(n) / 365).replacingOccurrences(of: ".", with: ",")) anni") }
        return days > 0 ? String(localized: "tra \(amount)") : String(localized: "\(amount) fa")
    }
}

/// How near something is.
enum Status: String {
    case overdue, soon, ok, unknown, paused, done

    var rank: Int {
        switch self {
        case .overdue: 0
        case .soon: 1
        case .ok: 2
        case .unknown: 3
        case .paused: 4
        case .done: 5
        }
    }

    var label: String {
        switch self {
        case .overdue: String(localized: "Scaduto")
        case .soon: String(localized: "Presto")
        case .ok: String(localized: "In regola")
        case .unknown: String(localized: "Da impostare")
        case .paused: String(localized: "In pausa")
        case .done: String(localized: "Fatto")
        }
    }
}

/// When a plan entry was last done.
struct LastDone: Equatable {
    var day: String?
    var km: Int?
    /// The job of the history it comes from.
    var job: UUID?
    /// A guess: the day the vehicle came into the garage, to be replaced by the old jobs.
    var assumed = false
}

struct TaskState: Equatable {
    var last: LastDone?
    var dueKm: Int?
    var dueDay: String?
    var kmLeft: Int?
    var daysLeft: Int?
    /// When the km will be reached at the usual pace.
    var predicted: String?
    /// The day it is expected: the earlier of the date and the prediction.
    var when: String?
    var status: Status
    /// How much of the interval is used (1 = all).
    var used: Double?
}

struct DeadlineState: Equatable {
    var daysLeft: Int?
    var status: Status
}

/// A plan entry with how near it is.
struct PlanEntry: Identifiable {
    let task: PlanItem
    let state: TaskState
    var id: UUID { task.id }
}

/// A deadline with how near it is.
struct DeadlineEntry: Identifiable {
    let deadline: Deadline
    let state: DeadlineState
    var id: UUID { deadline.id }
}

/// One thing to do: a plan entry or a deadline, of a vehicle.
struct AgendaEntry: Identifiable {
    enum What {
        case task(PlanItem, TaskState)
        case deadline(Deadline, DeadlineState)
    }

    let what: What
    let vehicle: Vehicle
    /// How far, in days (by the earlier of km and time), when known.
    let days: Int?

    var id: UUID {
        switch what {
        case .task(let task, _): task.id
        case .deadline(let deadline, _): deadline.id
        }
    }

    var status: Status {
        switch what {
        case .task(_, let state): state.status
        case .deadline(_, let state): state.status
        }
    }
}

/// Every cost with its day and group: jobs by their kind, expenses by their category.
struct Cost: Identifiable {
    enum Source {
        case job(Job)
        case expense(Expense)
    }

    let day: String
    let amount: Double
    let group: String
    let vehicle: UUID
    let source: Source

    var id: UUID {
        switch source {
        case .job(let job): job.id
        case .expense(let expense): expense.id
        }
    }
}

/// An amount for a group of the spending, or for a month ("2026-12").
struct Amount: Identifiable, Equatable {
    let key: String
    var amount: Double
    var id: String { key }
}

struct Totals {
    var all: Double = 0
    /// Largest first.
    var groups: [Amount] = []
    var byVehicle: [UUID: Double] = [:]
}

/// What the app works out from the garage. The site does the same in server/web/logic.mjs:
/// keep the two the same.
enum Planner {
    struct Point: Equatable {
        let day: String
        let km: Int
    }

    // MARK: Kilometres

    /// What the odometer said and when: the start, the readings, the jobs with their km. Oldest first.
    static func odometer(_ vehicle: Vehicle, readings: [Reading], jobs: [Job]) -> [Point] {
        var points: [Point] = []
        if let km = vehicle.startKm, let day = vehicle.startDay, Day.isDay(day) { points.append(Point(day: day, km: km)) }
        for r in readings where r.vehicle == vehicle.id && Day.isDay(r.day) { points.append(Point(day: r.day, km: r.km)) }
        for j in jobs where j.vehicle == vehicle.id && Day.isDay(j.day) {
            if let km = j.km { points.append(Point(day: j.day, km: km)) }
        }
        return points.sorted { $0.day != $1.day ? $0.day < $1.day : $0.km < $1.km }
    }

    /// The highest km known.
    static func currentKm(_ vehicle: Vehicle, readings: [Reading], jobs: [Job]) -> Int? {
        var all = odometer(vehicle, readings: readings, jobs: jobs).map(\.km)
        if let start = vehicle.startKm { all.append(start) }
        return all.max()
    }

    /// The day of the last reading or job: how fresh the km are.
    static func lastReadingDay(_ vehicle: Vehicle, readings: [Reading], jobs: [Job]) -> String? {
        odometer(vehicle, readings: readings, jobs: jobs).last?.day
    }

    /// Km a day, from the last year of readings (or all of them, when the year has too few): nil
    /// until there are two readings at least two weeks apart.
    static func kmPerDay(_ vehicle: Vehicle, readings: [Reading], jobs: [Job]) -> Double? {
        let points = odometer(vehicle, readings: readings, jobs: jobs)
        guard points.count >= 2, let last = points.last else { return nil }
        let yearAgo = Day.add(last.day, days: -365)
        guard var first = points.first(where: { $0.day >= yearAgo }) else { return nil }
        if Day.between(first.day, last.day) < 30 { first = points[0] }
        let days = Day.between(first.day, last.day)
        guard days >= 14 else { return nil }
        let rate = Double(last.km - first.km) / Double(days)
        return rate > 0 && rate < 3000 ? rate : nil
    }

    // MARK: The plan

    /// What a plan entry is called in a job: its kind, or its own id when it is one of the user's.
    static func taskKey(_ task: PlanItem) -> String {
        task.kind == "custom" ? task.id.uuidString : task.kind
    }

    static func taskName(_ task: PlanItem) -> String {
        let given = task.name.trimmingCharacters(in: .whitespaces)
        if !given.isEmpty { return given }
        return Catalog.itemName(task.kind) ?? String(localized: "Manutenzione")
    }

    private static func jobHas(_ job: Job, _ key: String) -> Bool {
        job.items.contains { key.contains("-") ? $0.uppercased() == key : $0 == key }
    }

    /// When the entry was last done: the newest job with it; or the day and km written in the entry
    /// (when newer than the jobs); or, with neither, the day the vehicle was added (`assumed`).
    static func lastDone(_ task: PlanItem, jobs: [Job], vehicle: Vehicle?) -> LastDone? {
        let key = taskKey(task)
        var best: Job?
        for job in jobs where job.vehicle == task.vehicle && Day.isDay(job.day) && jobHas(job, key) {
            if let current = best {
                if job.day > current.day || (job.day == current.day && (job.km ?? -1) > (current.km ?? -1)) { best = job }
            } else {
                best = job
            }
        }
        let writtenDay = Day.isDay(task.lastDay) ? task.lastDay : nil
        let written: LastDone? = writtenDay != nil || task.lastKm != nil ? LastDone(day: writtenDay, km: task.lastKm) : nil
        if let best, written?.day == nil || best.day >= (written?.day ?? "") {
            return LastDone(day: best.day, km: best.km, job: best.id)
        }
        if let written { return written }
        if let vehicle, Day.isDay(vehicle.startDay) || vehicle.startKm != nil {
            return LastDone(day: Day.isDay(vehicle.startDay) ? vehicle.startDay : nil, km: vehicle.startKm, assumed: true)
        }
        return nil
    }

    /// How near a plan entry is: by km and by time, whichever comes first.
    static func taskState(_ task: PlanItem, jobs: [Job], km: Int?, rate: Double?, today: String = Day.key(), vehicle: Vehicle?) -> TaskState {
        let last = lastDone(task, jobs: jobs, vehicle: vehicle)
        let everyKm = (task.everyKm ?? 0) > 0 ? task.everyKm : nil
        let everyMonths = (task.everyMonths ?? 0) > 0 ? task.everyMonths : nil
        var dueKm: Int?
        if let everyKm, let lastKm = last?.km { dueKm = lastKm + everyKm }
        var dueDay: String?
        if let everyMonths, let lastDay = last?.day { dueDay = Day.add(lastDay, months: everyMonths) }
        var kmLeft: Int?
        if let dueKm, let km { kmLeft = dueKm - km }
        let daysLeft = dueDay.map { Day.between(today, $0) }
        var kmDays: Int?
        if let kmLeft, kmLeft > 0, let rate, rate > 0 { kmDays = Int((Double(kmLeft) / rate).rounded(.up)) }
        let predicted = kmDays.map { Day.add(today, days: $0) }
        let soonKm = everyKm.map { min(1500, max(300, Int((Double($0) * 0.1).rounded()))) } ?? 0

        var status = Status.ok
        if task.paused { status = .paused }
        else if dueKm == nil && dueDay == nil { status = .unknown }
        else if (kmLeft.map { $0 <= 0 } ?? false) || (daysLeft.map { $0 < 0 } ?? false) { status = .overdue }
        else if (kmLeft.map { $0 <= soonKm } ?? false) || (daysLeft.map { $0 <= 30 } ?? false) || (kmDays.map { $0 <= 30 } ?? false) { status = .soon }

        var parts: [Double] = []
        if let everyKm, let lastKm = last?.km, let km { parts.append(Double(km - lastKm) / Double(everyKm)) }
        if let dueDay, let lastDay = last?.day {
            parts.append(Double(Day.between(lastDay, today)) / Double(max(1, Day.between(lastDay, dueDay))))
        }
        let used = parts.max().map { max(0, $0) }
        let when = [dueDay, predicted].compactMap { $0 }.min()
        return TaskState(last: last, dueKm: dueKm, dueDay: dueDay, kmLeft: kmLeft, daysLeft: daysLeft, predicted: predicted,
                         when: when, status: status, used: used)
    }

    static func deadlineName(_ deadline: Deadline) -> String {
        let given = deadline.name.trimmingCharacters(in: .whitespaces)
        if !given.isEmpty { return given }
        return Catalog.deadlineKind(deadline.kind)?.name ?? String(localized: "Scadenza")
    }

    static func deadlineState(_ deadline: Deadline, today: String = Day.key()) -> DeadlineState {
        if deadline.done { return DeadlineState(daysLeft: nil, status: .done) }
        guard let due = deadline.due, Day.isDay(due) else { return DeadlineState(daysLeft: nil, status: .unknown) }
        let daysLeft = Day.between(today, due)
        let remind = deadline.remindDays ?? 30
        return DeadlineState(daysLeft: daysLeft, status: daysLeft < 0 ? .overdue : daysLeft <= remind ? .soon : .ok)
    }

    /// The next due day of a deadline paid or done: one period after the old one.
    static func nextDue(_ deadline: Deadline) -> String? {
        guard let months = deadline.everyMonths, months > 0, let due = deadline.due, Day.isDay(due) else { return nil }
        return Day.add(due, months: months)
    }

    /// Everything to do on the vehicles, the nearest first: plan entries and deadlines together.
    static func agenda(vehicles: [Vehicle], tasks: [PlanItem], deadlines: [Deadline], jobs: [Job], readings: [Reading],
                       today: String = Day.key()) -> [AgendaEntry] {
        var out: [AgendaEntry] = []
        for vehicle in vehicles where !vehicle.archived {
            let km = currentKm(vehicle, readings: readings, jobs: jobs)
            let rate = kmPerDay(vehicle, readings: readings, jobs: jobs)
            for task in tasks where task.vehicle == vehicle.id && !task.paused {
                let state = taskState(task, jobs: jobs, km: km, rate: rate, today: today, vehicle: vehicle)
                if state.status == .unknown { continue }
                out.append(AgendaEntry(what: .task(task, state), vehicle: vehicle, days: state.when.map { Day.between(today, $0) }))
            }
            for deadline in deadlines where deadline.vehicle == vehicle.id && !deadline.done {
                let state = deadlineState(deadline, today: today)
                if state.status == .unknown { continue }
                out.append(AgendaEntry(what: .deadline(deadline, state), vehicle: vehicle, days: state.daysLeft))
            }
        }
        func far(_ e: AgendaEntry) -> Double {
            if let days = e.days { return Double(days) }
            if case .task(_, let state) = e.what, let kmLeft = state.kmLeft { return Double(kmLeft) / 50 }
            return 1e9 / 50
        }
        // Sorted as the site does (its sort keeps the order of equals: so does this one).
        return out.enumerated().sorted { a, b in
            if a.element.status.rank != b.element.status.rank { return a.element.status.rank < b.element.status.rank }
            let fa = far(a.element), fb = far(b.element)
            if fa != fb { return fa < fb }
            return a.offset < b.offset
        }.map(\.element)
    }

    /// The plan entry shown big on a vehicle: the service when there is one, else the nearest.
    static func headline(_ vehicle: Vehicle, tasks: [PlanItem], deadlines: [Deadline], jobs: [Job], readings: [Reading],
                         today: String = Day.key()) -> AgendaEntry? {
        let mine = agenda(vehicles: [vehicle], tasks: tasks, deadlines: [], jobs: jobs, readings: readings, today: today)
        return mine.first { entry in
            if case .task(let task, _) = entry.what { return task.kind == "service" }
            return false
        } ?? mine.first
    }

    // MARK: Spending

    static func costs(jobs: [Job], expenses: [Expense]) -> [Cost] {
        var out: [Cost] = []
        for j in jobs {
            if let cost = j.cost, cost > 0, cost.isFinite, Day.isDay(j.day) {
                out.append(Cost(day: j.day, amount: cost, group: j.type == "extraordinary" ? "extraordinary" : "ordinary", vehicle: j.vehicle, source: .job(j)))
            }
        }
        let known = Set(Catalog.spendGroups.map(\.key))
        for e in expenses {
            if let amount = e.amount, amount > 0, amount.isFinite, Day.isDay(e.day) {
                out.append(Cost(day: e.day, amount: amount, group: known.contains(e.category) ? e.category : "other", vehicle: e.vehicle, source: .expense(e)))
            }
        }
        return out.enumerated().sorted { $0.element.day != $1.element.day ? $0.element.day > $1.element.day : $0.offset < $1.offset }.map(\.element)
    }

    static func totals(_ list: [Cost]) -> Totals {
        var totals = Totals()
        var byGroup: [String: Double] = [:]
        for c in list {
            totals.all += c.amount
            byGroup[c.group, default: 0] += c.amount
            totals.byVehicle[c.vehicle, default: 0] += c.amount
        }
        totals.groups = byGroup.map { Amount(key: $0.key, amount: $0.value) }.sorted { $0.amount != $1.amount ? $0.amount > $1.amount : $0.key < $1.key }
        return totals
    }

    /// The last `n` months (oldest first) with what was spent in each: ("2026-12", 412.3).
    static func monthly(_ list: [Cost], today: String = Day.key(), months n: Int = 12) -> [Amount] {
        guard let p = Day.parts(today) else { return [] }
        var months: [Amount] = []
        for i in stride(from: n - 1, through: 0, by: -1) {
            let first = String(format: "%04d-%02d-01", p.year, p.month)
            months.append(Amount(key: String(Day.add(first, months: -i).prefix(7)), amount: 0))
        }
        for c in list {
            if let i = months.firstIndex(where: { $0.key == String(c.day.prefix(7)) }) { months[i].amount += c.amount }
        }
        return months
    }

    /// Cost of a km over the last year: what was spent in it over the km driven, or nil.
    static func costPerKm(_ list: [Cost], rate: Double?, today: String = Day.key()) -> Double? {
        guard let rate, rate > 0 else { return nil }
        let from = Day.add(today, days: -365)
        let spent = list.filter { $0.day > from && $0.day <= today }.reduce(0) { $0 + $1.amount }
        return spent > 0 ? spent / (rate * 365) : nil
    }

    /// The next inspection (revisione) from the day of registration: in Italy the first after four
    /// years, then every two.
    static func nextInspection(registered: String?, today: String = Day.key()) -> String? {
        guard let registered, Day.isDay(registered) else { return nil }
        var due = Day.add(registered, months: 48)
        while due < today { due = Day.add(due, months: 24) }
        return due
    }
}
