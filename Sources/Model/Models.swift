import Foundation

/// A record of the garage as the server keeps it: an id, the time of its last change, and the list
/// it belongs to ("vehicles", "tasks", …: the names of the server).
protocol Record: Codable, Identifiable, Hashable where ID == UUID {
    static var table: String { get }
    var id: UUID { get }
    var updated: Date { get set }
}

/// A record that belongs to a vehicle (all but the vehicles).
protocol VehicleRecord: Record {
    var vehicle: UUID { get }
}

/// A photo or a PDF attached to something: the file is Garage/File/<id>.<type>.
struct FileRef: Codable, Hashable, Identifiable {
    var id = UUID()
    /// "jpg", "png" or "pdf".
    var type = "jpg"
    /// The name of the file it came from (an invoice), shown under the PDF.
    var name: String?
    /// For a paper of the vehicle: which one (registration, ownership, insurance, other).
    var label: String?
    /// For a paper of the vehicle: the name you gave it.
    var title: String?

    var fileName: String { id.uuidString + "." + type }
    var isPDF: Bool { type == "pdf" }

    init(id: UUID = UUID(), type: String = "jpg", name: String? = nil, label: String? = nil, title: String? = nil) {
        self.id = id
        self.type = type
        self.name = name
        self.label = label
        self.title = title
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        type = (c.lenient(String.self, .type) ?? "jpg").lowercased()
        name = c.lenient(String.self, .name)
        label = c.lenient(String.self, .label)
        title = c.lenient(String.self, .title)
    }
}

/// One line of the technical sheet, e.g. power → "51 kW (69 CV)".
struct SpecItem: Codable, Hashable {
    var key: String
    var value: String
}

struct SpecSource: Codable, Hashable {
    var title: String
    var url: String
}

/// The technical sheet the server's AI wrote from what it found on the internet.
struct Specs: Codable, Hashable {
    var items: [SpecItem] = []
    var summary: String?
    var sources: [SpecSource]?
    /// The model that wrote it, and the day.
    var by: String?
    var day: String?

    init(items: [SpecItem] = [], summary: String? = nil, sources: [SpecSource]? = nil, by: String? = nil, day: String? = nil) {
        self.items = items
        self.summary = summary
        self.sources = sources
        self.by = by
        self.day = day
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        items = c.lenient([SpecItem].self, .items) ?? []
        summary = c.lenient(String.self, .summary)
        sources = c.lenient([SpecSource].self, .sources)
        by = c.lenient(String.self, .by)
        day = c.lenient(String.self, .day)
    }
}

struct Vehicle: Record {
    static let table = "vehicles"
    var id = UUID()
    var name = ""
    /// car, moto, scooter, van, camper, other.
    var kind = "car"
    var make = ""
    var model = ""
    var version = ""
    var year: Int?
    /// petrol, diesel, lpg, cng, hybrid, plugin, electric, other.
    var fuel = "petrol"
    var plate = ""
    var vin = ""
    /// The day of the first registration, "2016-03-10".
    var registered: String?
    /// The km and the day it came into the garage: where the plan starts when there is no history.
    var startKm: Int?
    var startDay: String?
    var photo: FileRef?
    /// Who took the photo and its licence, when it comes from Wikipedia, and its page there.
    var photoCredit: String?
    var photoSource: String?
    /// The papers of the vehicle: the registration certificate, the insurance policy…
    var documents: [FileRef] = []
    var notes = ""
    /// Sold or no longer used: it stays with its history.
    var archived = false
    var specs: Specs?
    var created: Date?
    var updated = Date()

    init(id: UUID = UUID(), name: String = "", kind: String = "car", make: String = "", model: String = "", version: String = "",
         year: Int? = nil, fuel: String = "petrol", plate: String = "", startKm: Int? = nil, startDay: String? = nil) {
        self.id = id
        self.name = name
        self.kind = kind
        self.make = make
        self.model = model
        self.version = version
        self.year = year
        self.fuel = fuel
        self.plate = plate
        self.startKm = startKm
        self.startDay = startDay
        created = Date()
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        name = c.lenient(String.self, .name) ?? ""
        kind = c.lenient(String.self, .kind) ?? "car"
        make = c.lenient(String.self, .make) ?? ""
        model = c.lenient(String.self, .model) ?? ""
        version = c.lenient(String.self, .version) ?? ""
        year = c.number(.year)
        fuel = c.lenient(String.self, .fuel) ?? "petrol"
        plate = c.lenient(String.self, .plate) ?? ""
        vin = c.lenient(String.self, .vin) ?? ""
        registered = c.day(.registered)
        startKm = c.number(.startKm)
        startDay = c.day(.startDay)
        photo = c.lenient(FileRef.self, .photo)
        photoCredit = c.lenient(String.self, .photoCredit)
        photoSource = c.lenient(String.self, .photoSource)
        documents = c.lenient(Lossy<FileRef>.self, .documents)?.items ?? []
        notes = c.lenient(String.self, .notes) ?? ""
        archived = c.lenient(Bool.self, .archived) ?? false
        specs = c.lenient(Specs.self, .specs)
        created = c.lenient(Date.self, .created)
        updated = c.lenient(Date.self, .updated) ?? Date(timeIntervalSince1970: 0)
    }

    /// The name shown: the one given, or make and model.
    var title: String {
        let given = name.trimmingCharacters(in: .whitespaces)
        if !given.isEmpty { return given }
        let both = [make, model].map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }.joined(separator: " ")
        return both.isEmpty ? Catalog.vehicleKindName(kind) : both
    }

    /// Make, model, version and year in one line.
    var line: String {
        var parts = [make, model, version].map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        if let year { parts.append(String(year)) }
        return parts.joined(separator: " ")
    }

    /// What the title leaves out: under a name of its own the whole line, under make and model
    /// only version and year.
    var detail: String {
        guard name.trimmingCharacters(in: .whitespaces).isEmpty else { return line }
        let both = [make, model].map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        guard !both.isEmpty else { return line }
        var parts = [version.trimmingCharacters(in: .whitespaces)].filter { !$0.isEmpty }
        if let year { parts.append(String(year)) }
        return parts.joined(separator: " · ")
    }
}

/// An entry of the maintenance plan: what to do and how often (by km, by time or both).
struct PlanItem: VehicleRecord {
    static let table = "tasks"
    var id = UUID()
    var vehicle: UUID
    /// One of the catalog's items (service, timingBelt, …) or "custom" with a name of its own.
    var kind = "service"
    var name = ""
    var everyKm: Int?
    var everyMonths: Int?
    /// When it was last done, when that is not in the history.
    var lastKm: Int?
    var lastDay: String?
    var notes = ""
    var paused = false
    var created: Date?
    var updated = Date()

    init(id: UUID = UUID(), vehicle: UUID, kind: String, name: String = "", everyKm: Int? = nil, everyMonths: Int? = nil,
         lastKm: Int? = nil, lastDay: String? = nil) {
        self.id = id
        self.vehicle = vehicle
        self.kind = kind
        self.name = name
        self.everyKm = everyKm
        self.everyMonths = everyMonths
        self.lastKm = lastKm
        self.lastDay = lastDay
        created = Date()
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        vehicle = try c.decode(UUID.self, forKey: .vehicle)
        kind = c.lenient(String.self, .kind) ?? "custom"
        name = c.lenient(String.self, .name) ?? ""
        everyKm = c.number(.everyKm)
        everyMonths = c.number(.everyMonths)
        lastKm = c.number(.lastKm)
        lastDay = c.day(.lastDay)
        notes = c.lenient(String.self, .notes) ?? ""
        paused = c.lenient(Bool.self, .paused) ?? false
        created = c.lenient(Date.self, .created)
        updated = c.lenient(Date.self, .updated) ?? Date(timeIntervalSince1970: 0)
    }
}

/// A job done on a vehicle: a service, a replacement, a repair. With photos and invoices.
struct Job: VehicleRecord {
    static let table = "jobs"
    var id = UUID()
    var vehicle: UUID
    var day: String
    var km: Int?
    /// "ordinary" or "extraordinary".
    var type = "ordinary"
    /// The plan keys done: catalog items, or the id of one of the user's entries.
    var items: [String] = []
    var title = ""
    var shop = ""
    var cost: Double?
    /// Done by the owner.
    var diy = false
    var notes = ""
    var files: [FileRef] = []
    var created: Date?
    var updated = Date()

    init(id: UUID = UUID(), vehicle: UUID, day: String, km: Int? = nil, type: String = "ordinary", items: [String] = [],
         title: String = "", shop: String = "", cost: Double? = nil) {
        self.id = id
        self.vehicle = vehicle
        self.day = day
        self.km = km
        self.type = type
        self.items = items
        self.title = title
        self.shop = shop
        self.cost = cost
        created = Date()
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        vehicle = try c.decode(UUID.self, forKey: .vehicle)
        day = c.day(.day) ?? Day.key(Date())
        km = c.number(.km)
        type = c.lenient(String.self, .type) ?? "ordinary"
        items = c.lenient([String].self, .items) ?? []
        title = c.lenient(String.self, .title) ?? ""
        shop = c.lenient(String.self, .shop) ?? ""
        cost = c.amount(.cost)
        diy = c.lenient(Bool.self, .diy) ?? false
        notes = c.lenient(String.self, .notes) ?? ""
        files = c.lenient([FileRef].self, .files) ?? []
        created = c.lenient(Date.self, .created)
        updated = c.lenient(Date.self, .updated) ?? Date(timeIntervalSince1970: 0)
    }
}

/// A date to keep: inspection (revisione), road tax (bollo), insurance, tyres, warranty…
struct Deadline: VehicleRecord {
    static let table = "deadlines"
    var id = UUID()
    var vehicle: UUID
    var kind = "inspection"
    var name = ""
    var due: String?
    /// Comes back after so many months (paid or done: the next one is set).
    var everyMonths: Int?
    var amount: Double?
    /// How many days before it starts to show as near.
    var remindDays: Int?
    var notes = ""
    var done = false
    var created: Date?
    var updated = Date()

    init(id: UUID = UUID(), vehicle: UUID, kind: String, name: String = "", due: String?, everyMonths: Int? = nil, amount: Double? = nil) {
        self.id = id
        self.vehicle = vehicle
        self.kind = kind
        self.name = name
        self.due = due
        self.everyMonths = everyMonths
        self.amount = amount
        remindDays = 30
        created = Date()
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        vehicle = try c.decode(UUID.self, forKey: .vehicle)
        kind = c.lenient(String.self, .kind) ?? "custom"
        name = c.lenient(String.self, .name) ?? ""
        due = c.day(.due)
        everyMonths = c.number(.everyMonths)
        amount = c.amount(.amount)
        remindDays = c.number(.remindDays)
        notes = c.lenient(String.self, .notes) ?? ""
        done = c.lenient(Bool.self, .done) ?? false
        created = c.lenient(Date.self, .created)
        updated = c.lenient(Date.self, .updated) ?? Date(timeIntervalSince1970: 0)
    }
}

/// Money spent on a vehicle that is not a job: tax, insurance, tolls, a wash…
struct Expense: VehicleRecord {
    static let table = "expenses"
    var id = UUID()
    var vehicle: UUID
    var day: String
    var category = "other"
    var amount: Double?
    var note = ""
    /// The deadline it paid, if any.
    var deadline: UUID?
    var files: [FileRef] = []
    var created: Date?
    var updated = Date()

    init(id: UUID = UUID(), vehicle: UUID, day: String, category: String, amount: Double?, note: String = "", deadline: UUID? = nil) {
        self.id = id
        self.vehicle = vehicle
        self.day = day
        self.category = category
        self.amount = amount
        self.note = note
        self.deadline = deadline
        created = Date()
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        vehicle = try c.decode(UUID.self, forKey: .vehicle)
        day = c.day(.day) ?? Day.key(Date())
        category = c.lenient(String.self, .category) ?? "other"
        amount = c.amount(.amount)
        note = c.lenient(String.self, .note) ?? ""
        deadline = c.lenient(UUID.self, .deadline)
        files = c.lenient([FileRef].self, .files) ?? []
        created = c.lenient(Date.self, .created)
        updated = c.lenient(Date.self, .updated) ?? Date(timeIntervalSince1970: 0)
    }
}

/// What the odometer said on a day.
struct Reading: VehicleRecord {
    static let table = "readings"
    var id = UUID()
    var vehicle: UUID
    var day: String
    var km: Int
    var created: Date?
    var updated = Date()

    init(id: UUID = UUID(), vehicle: UUID, day: String, km: Int) {
        self.id = id
        self.vehicle = vehicle
        self.day = day
        self.km = km
        created = Date()
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        vehicle = try c.decode(UUID.self, forKey: .vehicle)
        day = c.day(.day) ?? Day.key(Date())
        km = c.number(.km) ?? 0
        created = c.lenient(Date.self, .created)
        updated = c.lenient(Date.self, .updated) ?? Date(timeIntervalSince1970: 0)
    }
}

/// Something deleted on this device, still to tell the server.
struct Tombstone: Codable, Hashable {
    /// "vehicles", "tasks", … as the server calls them.
    var kind: String
    var id: UUID
    var at: Date
}

extension KeyedDecodingContainer {
    /// A value that may be missing, null or of another type (the site writes what it likes): nil then.
    func lenient<T: Decodable>(_ type: T.Type, _ key: Key) -> T? {
        (try? decodeIfPresent(type, forKey: key)) ?? nil
    }

    /// A whole number, also when written as 86200.0 or "86200".
    func number(_ key: Key) -> Int? {
        if let n = lenient(Int.self, key) { return n }
        if let d = lenient(Double.self, key), d.isFinite { return Int(d.rounded()) }
        if let s = lenient(String.self, key) { return Int(s.filter(\.isNumber)) }
        return nil
    }

    /// An amount of money, also when written as "210,50".
    func amount(_ key: Key) -> Double? {
        if let d = lenient(Double.self, key), d.isFinite { return d }
        if let s = lenient(String.self, key) { return Double(s.replacingOccurrences(of: ",", with: ".")) }
        return nil
    }

    /// A day "YYYY-MM-DD", or nil when it is not one.
    func day(_ key: Key) -> String? {
        guard let text = lenient(String.self, key), Day.isDay(text) else { return nil }
        return text
    }
}
