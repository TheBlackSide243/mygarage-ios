import Observation
import PDFKit
import UIKit

/// All the lists of the garage, as on disk and as the server sends them.
struct Lists: Codable {
    var vehicles: [Vehicle] = []
    var tasks: [PlanItem] = []
    var jobs: [Job] = []
    var deadlines: [Deadline] = []
    var expenses: [Expense] = []
    var readings: [Reading] = []

    init() {}

    /// A record that does not read (written by a newer version, or broken) is left out, not the whole list.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        vehicles = c.lenient(Lossy<Vehicle>.self, .vehicles)?.items ?? []
        tasks = c.lenient(Lossy<PlanItem>.self, .tasks)?.items ?? []
        jobs = c.lenient(Lossy<Job>.self, .jobs)?.items ?? []
        deadlines = c.lenient(Lossy<Deadline>.self, .deadlines)?.items ?? []
        expenses = c.lenient(Lossy<Expense>.self, .expenses)?.items ?? []
        readings = c.lenient(Lossy<Reading>.self, .readings)?.items ?? []
    }
}

/// A list that skips the elements it cannot read.
struct Lossy<T: Decodable>: Decodable {
    var items: [T] = []

    private struct Skip: Decodable {}

    init(from decoder: Decoder) throws {
        var list = try decoder.unkeyedContainer()
        while !list.isAtEnd {
            if let item = try? list.decode(T.self) {
                items.append(item)
            } else {
                _ = try? list.decode(Skip.self)
            }
        }
    }
}

/// The garage on this device: Documents/Garage/garage.json and the photos and invoices in
/// Documents/Garage/File, also visible in the Files app. Written on every change.
@MainActor
@Observable
final class Garage {
    private(set) var vehicles: [Vehicle] = []
    private(set) var tasks: [PlanItem] = []
    private(set) var jobs: [Job] = []
    private(set) var deadlines: [Deadline] = []
    private(set) var expenses: [Expense] = []
    private(set) var readings: [Reading] = []
    /// The last thing that went wrong while reading or writing, for the error banner.
    var error: String?
    /// Deleted here and not yet told to the server.
    private(set) var pendingDeletes: [Tombstone] = []
    /// Called after every change made on this device (not for changes that came from the server).
    @ObservationIgnored var onLocalChange: (() -> Void)?
    @ObservationIgnored private var applyingRemote = false
    @ObservationIgnored private let cache = NSCache<NSString, UIImage>()

    let root: URL
    var folder: URL { root.appendingPathComponent("File", isDirectory: true) }
    private var dataFile: URL { root.appendingPathComponent("garage.json") }
    /// Hidden from the Files app (dot file): what is still to send to the server.
    private var syncFile: URL { root.appendingPathComponent(".sync.json") }

    nonisolated static var defaultRoot: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Garage", isDirectory: true)
    }

    init(root: URL = Garage.defaultRoot) {
        self.root = root
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        load()
        loadSync()
    }

    // MARK: Reading

    func vehicle(_ id: UUID?) -> Vehicle? { vehicles.first { $0.id == id } }
    var activeVehicles: [Vehicle] { vehicles.filter { !$0.archived } }
    func plan(of v: Vehicle) -> [PlanItem] { tasks.filter { $0.vehicle == v.id } }
    /// Newest first.
    func jobs(of v: Vehicle) -> [Job] {
        jobs.filter { $0.vehicle == v.id }.sorted { $0.day != $1.day ? $0.day > $1.day : ($0.km ?? 0) > ($1.km ?? 0) }
    }
    func deadlines(of v: Vehicle) -> [Deadline] { deadlines.filter { $0.vehicle == v.id } }
    func expenses(of v: Vehicle) -> [Expense] { expenses.filter { $0.vehicle == v.id }.sorted { $0.day > $1.day } }
    func readings(of v: Vehicle) -> [Reading] { readings.filter { $0.vehicle == v.id }.sorted { $0.day > $1.day } }

    func km(of v: Vehicle) -> Int? { Planner.currentKm(v, readings: readings, jobs: jobs) }
    func kmDay(of v: Vehicle) -> String? { Planner.lastReadingDay(v, readings: readings, jobs: jobs) }
    func rate(of v: Vehicle) -> Double? { Planner.kmPerDay(v, readings: readings, jobs: jobs) }

    func state(of task: PlanItem, today: String = Day.key()) -> TaskState {
        let v = vehicle(task.vehicle)
        let km = v.flatMap { self.km(of: $0) }
        let rate = v.flatMap { self.rate(of: $0) }
        return Planner.taskState(task, jobs: jobs, km: km, rate: rate, today: today, vehicle: v)
    }

    /// The plan of a vehicle with how near each entry is, the nearest first.
    func planStates(of v: Vehicle, today: String = Day.key()) -> [PlanEntry] {
        let km = km(of: v), rate = rate(of: v)
        let list = plan(of: v).map { PlanEntry(task: $0, state: Planner.taskState($0, jobs: jobs, km: km, rate: rate, today: today, vehicle: v)) }
        return list.enumerated().sorted { a, b in
            if a.element.state.status.rank != b.element.state.status.rank { return a.element.state.status.rank < b.element.state.status.rank }
            let da = a.element.state.when ?? "9999", db = b.element.state.when ?? "9999"
            if da != db { return da < db }
            return a.offset < b.offset
        }.map(\.element)
    }

    /// The deadlines of a vehicle with how near each is: the nearest first, the ones done last.
    func deadlineStates(of v: Vehicle, today: String = Day.key()) -> [DeadlineEntry] {
        deadlines(of: v).map { DeadlineEntry(deadline: $0, state: Planner.deadlineState($0, today: today)) }
            .sorted { a, b in
                if a.state.status.rank != b.state.status.rank { return a.state.status.rank < b.state.status.rank }
                return (a.deadline.due ?? "9999") < (b.deadline.due ?? "9999")
            }
    }

    func agenda(today: String = Day.key()) -> [AgendaEntry] {
        Planner.agenda(vehicles: vehicles, tasks: tasks, deadlines: deadlines, jobs: jobs, readings: readings, today: today)
    }

    func headline(of v: Vehicle, today: String = Day.key()) -> AgendaEntry? {
        Planner.headline(v, tasks: tasks, deadlines: deadlines, jobs: jobs, readings: readings, today: today)
    }

    func costs(of v: Vehicle? = nil) -> [Cost] {
        guard let v else { return Planner.costs(jobs: jobs, expenses: expenses) }
        return Planner.costs(jobs: jobs.filter { $0.vehicle == v.id }, expenses: expenses.filter { $0.vehicle == v.id })
    }

    /// Ready to be due, overdue or near: the count on the Da fare tab.
    var dueCount: Int { agenda().filter { $0.status == .overdue || $0.status == .soon }.count }

    // MARK: Writing

    func save(_ record: Vehicle) { upsert(record, \.vehicles) }
    func save(_ record: PlanItem) { upsert(record, \.tasks) }
    func save(_ record: Job) { upsert(record, \.jobs) }
    func save(_ record: Deadline) { upsert(record, \.deadlines) }
    func save(_ record: Expense) { upsert(record, \.expenses) }
    func save(_ record: Reading) { upsert(record, \.readings) }

    private func upsert<T: Record>(_ record: T, _ path: ReferenceWritableKeyPath<Garage, [T]>) {
        var changed = record
        if let i = self[keyPath: path].firstIndex(where: { $0.id == record.id }) {
            changed.updated = Self.stamp(after: self[keyPath: path][i].updated)
            dropFiles(old: self[keyPath: path][i], new: changed)
            self[keyPath: path][i] = changed
        } else {
            changed.updated = Self.stamp()
            self[keyPath: path].append(changed)
        }
        persist()
    }

    /// The files an edit took away leave the disk with it.
    private func dropFiles<T: Record>(old: T, new: T) {
        let kept = Set(Self.files(of: new).map(\.id))
        for file in Self.files(of: old) where !kept.contains(file.id) { deleteFile(file) }
    }

    nonisolated static func files(of record: some Record) -> [FileRef] {
        switch record {
        case let v as Vehicle: return (v.photo.map { [$0] } ?? []) + v.documents
        case let j as Job: return j.files
        case let e as Expense: return e.files
        default: return []
        }
    }

    func delete(_ v: Vehicle) {
        // After the copy deleted, or the other devices would keep it (its stamp would look newer).
        let at = Self.stamp(after: v.updated)
        for file in Self.files(of: v) { deleteFile(file) }
        for job in jobs where job.vehicle == v.id { job.files.forEach(deleteFile) }
        for expense in expenses where expense.vehicle == v.id { expense.files.forEach(deleteFile) }
        vehicles.removeAll { $0.id == v.id }
        // The server deletes its records with it.
        tasks.removeAll { $0.vehicle == v.id }
        jobs.removeAll { $0.vehicle == v.id }
        deadlines.removeAll { $0.vehicle == v.id }
        expenses.removeAll { $0.vehicle == v.id }
        readings.removeAll { $0.vehicle == v.id }
        remember(Tombstone(kind: Vehicle.table, id: v.id, at: at))
        persist()
    }

    func delete(_ record: PlanItem) { remove(record, \.tasks) }
    func delete(_ record: Job) { remove(record, \.jobs) }
    func delete(_ record: Deadline) { remove(record, \.deadlines) }
    func delete(_ record: Expense) { remove(record, \.expenses) }
    func delete(_ record: Reading) { remove(record, \.readings) }

    private func remove<T: Record>(_ record: T, _ path: ReferenceWritableKeyPath<Garage, [T]>) {
        guard let i = self[keyPath: path].firstIndex(where: { $0.id == record.id }) else { return }
        let at = Self.stamp(after: self[keyPath: path][i].updated)
        for file in Self.files(of: self[keyPath: path][i]) { deleteFile(file) }
        self[keyPath: path].remove(at: i)
        remember(Tombstone(kind: T.table, id: record.id, at: at))
        persist()
    }

    /// Puts the typical plan of the vehicle's kind and fuel (the entries it does not have yet).
    func addTypicalPlan(to v: Vehicle) {
        let have = Set(plan(of: v).map(\.kind))
        for entry in Catalog.defaultPlan(kind: v.kind, fuel: v.fuel) where !have.contains(entry.key) {
            save(PlanItem(vehicle: v.id, kind: entry.key, everyKm: entry.km, everyMonths: entry.months))
        }
    }

    /// A deadline paid or done: the expense (when there is an amount) and the next due day, or done
    /// when it does not come back.
    func pay(_ deadline: Deadline, day: String, amount: Double?, files: [FileRef] = []) {
        if let amount, amount > 0 {
            var expense = Expense(vehicle: deadline.vehicle, day: day, category: Catalog.deadlineExpense[deadline.kind] ?? "other",
                                  amount: amount, note: Planner.deadlineName(deadline), deadline: deadline.id)
            expense.files = files
            save(expense)
        } else {
            files.forEach(deleteFile)
        }
        var next = deadline
        if let due = Planner.nextDue(deadline) {
            next.due = due
            if let amount, amount > 0 { next.amount = amount }
        } else {
            next.done = true
        }
        save(next)
    }

    // MARK: Disk

    private func load() {
        guard FileManager.default.fileExists(atPath: dataFile.path) else { return }
        do {
            let lists = try Self.decoder.decode(Lists.self, from: Data(contentsOf: dataFile))
            vehicles = lists.vehicles
            tasks = lists.tasks
            jobs = lists.jobs
            deadlines = lists.deadlines
            expenses = lists.expenses
            readings = lists.readings
        } catch {
            // Keep the unreadable file aside instead of writing over it on the next save.
            let aside = root.appendingPathComponent("garage-illeggibile-\(Int(Date().timeIntervalSince1970)).json")
            try? FileManager.default.moveItem(at: dataFile, to: aside)
            self.error = String(localized: "Il garage salvato non si leggeva: l'ho messo da parte in \(aside.lastPathComponent).")
        }
    }

    private var lists: Lists {
        var lists = Lists()
        lists.vehicles = vehicles
        lists.tasks = tasks
        lists.jobs = jobs
        lists.deadlines = deadlines
        lists.expenses = expenses
        lists.readings = readings
        return lists
    }

    private func persist() {
        do {
            let encoder = Self.encoder
            encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
            try encoder.encode(lists).write(to: dataFile, options: .atomic)
        } catch {
            self.error = String(localized: "Non riesco a salvare il garage: \(error.localizedDescription)")
        }
        if !applyingRemote { onLocalChange?() }
    }

    /// Dates as ISO 8601, with or without fractional seconds (the site and the server add them).
    nonisolated static var decoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { from in
            let container = try from.singleValueContainer()
            let text = try container.decode(String.self)
            if let date = isoDate(text) { return date }
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not an ISO 8601 date: \(text)")
        }
        return decoder
    }

    nonisolated static func isoDate(_ text: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: text) { return date }
        return ISO8601DateFormatter().date(from: text)
    }

    /// Dates as ISO 8601 with milliseconds, on disk and to the server: the copies on the devices and
    /// on the server are told apart by these stamps.
    nonisolated static var encoder: JSONEncoder {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .custom { date, to in
            var container = to.singleValueContainer()
            try container.encode(isoString(date))
        }
        return encoder
    }

    /// "2026-11-19T10:00:00.345Z": written from the whole milliseconds, so it reads back the same.
    nonisolated static func isoString(_ date: Date) -> String {
        let ms = date.ms
        let seconds = ms >= 0 ? ms / 1000 : (ms - 999) / 1000
        let base = ISO8601DateFormatter().string(from: Date(timeIntervalSince1970: TimeInterval(seconds)))
        let fraction = String(ms - seconds * 1000)
        return String(base.dropLast()) + "." + String(repeating: "0", count: 3 - fraction.count) + fraction + "Z"
    }

    /// The stamp of a change made here: now, to the millisecond, and always after the copy it replaces.
    nonisolated static func stamp(after previous: Date? = nil) -> Date {
        Date(ms: max(Date().ms, (previous?.ms ?? 0) + 1))
    }

    // MARK: Sync

    private struct SyncState: Codable {
        var deletes: [Tombstone] = []
    }

    private func remember(_ tombstone: Tombstone) {
        guard !applyingRemote else { return }
        pendingDeletes.append(tombstone)
        if pendingDeletes.count > 2000 { pendingDeletes.removeFirst(pendingDeletes.count - 2000) }
        saveSync()
    }

    func clearPendingDeletes(_ sent: [Tombstone]) {
        let gone = Set(sent)
        pendingDeletes.removeAll { gone.contains($0) }
        saveSync()
    }

    private func loadSync() {
        guard let data = try? Data(contentsOf: syncFile), let state = try? Self.decoder.decode(SyncState.self, from: data) else { return }
        pendingDeletes = state.deletes
    }

    private func saveSync() {
        try? Self.encoder.encode(SyncState(deletes: pendingDeletes)).write(to: syncFile, options: .atomic)
    }

    /// Ids and stamps of every record, for the first half of a sync.
    var manifest: [String: [[String: String]]] {
        func list<T: Record>(_ records: [T]) -> [[String: String]] {
            records.map { ["id": $0.id.uuidString, "updated": Self.isoString($0.updated)] }
        }
        return [Vehicle.table: list(vehicles), PlanItem.table: list(tasks), Job.table: list(jobs),
                Deadline.table: list(deadlines), Expense.table: list(expenses), Reading.table: list(readings)]
    }

    /// The records the server asked for.
    func records(_ wanted: [String: Set<String>]) -> Lists {
        func pick<T: Record>(_ records: [T]) -> [T] {
            let ids = wanted[T.table] ?? []
            return records.filter { ids.contains($0.id.uuidString) }
        }
        var out = Lists()
        out.vehicles = pick(vehicles)
        out.tasks = pick(tasks)
        out.jobs = pick(jobs)
        out.deadlines = pick(deadlines)
        out.expenses = pick(expenses)
        out.readings = pick(readings)
        return out
    }

    /// Records from the server: newer ones replace these, deletions are carried out. No tombstones
    /// and no new sync come out of this.
    func applyRemote(_ remote: Lists, deleted: [Tombstone]) {
        applyingRemote = true
        defer { applyingRemote = false }
        var touched = false
        for gone in deleted {
            switch gone.kind {
            case Vehicle.table:
                if let v = vehicles.first(where: { $0.id == gone.id }), v.updated.ms <= gone.at.ms {
                    for file in Self.files(of: v) { deleteFile(file) }
                    vehicles.removeAll { $0.id == gone.id }
                    tasks.removeAll { $0.vehicle == gone.id }
                    jobs.removeAll { $0.vehicle == gone.id }
                    deadlines.removeAll { $0.vehicle == gone.id }
                    expenses.removeAll { $0.vehicle == gone.id }
                    readings.removeAll { $0.vehicle == gone.id }
                    touched = true
                }
            case PlanItem.table: touched = drop(gone, \.tasks) || touched
            case Job.table: touched = drop(gone, \.jobs) || touched
            case Deadline.table: touched = drop(gone, \.deadlines) || touched
            case Expense.table: touched = drop(gone, \.expenses) || touched
            case Reading.table: touched = drop(gone, \.readings) || touched
            default: break
            }
        }
        touched = take(remote.vehicles, \.vehicles) || touched
        touched = take(remote.tasks, \.tasks) || touched
        touched = take(remote.jobs, \.jobs) || touched
        touched = take(remote.deadlines, \.deadlines) || touched
        touched = take(remote.expenses, \.expenses) || touched
        touched = take(remote.readings, \.readings) || touched
        if touched { persist() }
    }

    private func drop<T: Record>(_ gone: Tombstone, _ path: ReferenceWritableKeyPath<Garage, [T]>) -> Bool {
        guard let i = self[keyPath: path].firstIndex(where: { $0.id == gone.id }), self[keyPath: path][i].updated.ms <= gone.at.ms else { return false }
        for file in Self.files(of: self[keyPath: path][i]) { deleteFile(file) }
        self[keyPath: path].remove(at: i)
        return true
    }

    private func take<T: Record>(_ remote: [T], _ path: ReferenceWritableKeyPath<Garage, [T]>) -> Bool {
        var touched = false
        for record in remote {
            if let i = self[keyPath: path].firstIndex(where: { $0.id == record.id }) {
                guard record.updated.ms > self[keyPath: path][i].updated.ms else { continue }
                dropFiles(old: self[keyPath: path][i], new: record)
                self[keyPath: path][i] = record
            } else {
                self[keyPath: path].append(record)
            }
            touched = true
        }
        return touched
    }

    // MARK: Files

    /// The files the records use: photos and papers of the vehicles, photos and invoices of jobs
    /// and expenses.
    func fileNames() -> [String] {
        let all = vehicles.compactMap(\.photo) + vehicles.flatMap(\.documents) + jobs.flatMap(\.files) + expenses.flatMap(\.files)
        return Array(Set(all.map(\.fileName))).sorted()
    }

    func url(of file: FileRef) -> URL { folder.appendingPathComponent(file.fileName) }
    private func url(named name: String) -> URL { folder.appendingPathComponent(name) }

    func hasFile(_ name: String) -> Bool { FileManager.default.fileExists(atPath: url(named: name).path) }
    func fileData(_ name: String) -> Data? { try? Data(contentsOf: url(named: name)) }

    func storeFile(_ name: String, _ data: Data) {
        try? data.write(to: url(named: name), options: .atomic)
        cache.removeAllObjects()
    }

    /// A photo, made smaller (2000 px are enough to read an invoice) and kept as JPEG.
    func store(image: UIImage) -> FileRef? {
        let small = Self.thumbnail(image, side: 2000)
        guard let jpeg = small.jpegData(compressionQuality: 0.82) else { return nil }
        return store(data: jpeg, type: "jpg", name: nil)
    }

    func store(data: Data, type: String, name: String?) -> FileRef? {
        let file = FileRef(type: type, name: name)
        do {
            try data.write(to: url(of: file), options: .atomic)
            return file
        } catch {
            self.error = String(localized: "Non riesco a salvare il file: \(error.localizedDescription)")
            return nil
        }
    }

    /// Files stored for something that was then not saved (an editor cancelled).
    func discard(_ files: [FileRef]) { files.forEach(deleteFile) }

    private func deleteFile(_ file: FileRef) {
        try? FileManager.default.removeItem(at: url(of: file))
        cache.removeObject(forKey: file.fileName as NSString)
    }

    /// A small picture of a file: the photo, or the first page of the PDF.
    func thumbnail(of file: FileRef, side: CGFloat = 360) -> UIImage? {
        let key = "\(file.fileName)-\(Int(side))" as NSString
        if let hit = cache.object(forKey: key) { return hit }
        let url = url(of: file)
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        var image: UIImage?
        if file.isPDF {
            image = PDFDocument(url: url)?.page(at: 0)?.thumbnail(of: CGSize(width: side, height: side), for: .mediaBox)
        } else if let full = UIImage(contentsOfFile: url.path) {
            image = Self.thumbnail(full, side: side)
        }
        if let image { cache.setObject(image, forKey: key) }
        return image
    }

    /// Bytes used by the garage's folder.
    func diskUsage() -> Int64 {
        let keys: [URLResourceKey] = [.fileSizeKey]
        guard let files = FileManager.default.enumerator(at: root, includingPropertiesForKeys: keys) else { return 0 }
        var total: Int64 = 0
        for case let url as URL in files {
            total += Int64((try? url.resourceValues(forKeys: Set(keys)).fileSize) ?? 0)
        }
        return total
    }

    nonisolated static func thumbnail(_ image: UIImage, side: CGFloat) -> UIImage {
        let scale = min(1, side / max(image.size.width, image.size.height, 1))
        guard scale < 1 else { return image }
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }
}

extension Date {
    /// Whole milliseconds since 1970: the precision the copies of a record are compared at.
    var ms: Int64 { Int64((timeIntervalSince1970 * 1000).rounded()) }

    init(ms: Int64) {
        self.init(timeIntervalSince1970: TimeInterval(ms) / 1000)
    }
}
