import UIKit

/// The pictures of the README: launched with `-demo -screen <name>`, the app opens a garage of its
/// own in Library/Caches (never the real one, never a server) on the screen asked for.
enum Demo {
    private static var args: [String] { ProcessInfo.processInfo.arguments }

    static var isOn: Bool { args.contains("-demo") }

    private static func value(_ name: String) -> String? {
        guard isOn, let i = args.firstIndex(of: name), i + 1 < args.count else { return nil }
        return args[i + 1]
    }

    /// garage (when none is given), vehicle, moto, van, agenda, history, spending, settings, welcome,
    /// dial, choice, task, document, editor, km, job, empty.
    static var screen: String? { value("-screen") }

    /// The part of a vehicle's sheet to bring to the top: plan, deadlines, documents, specs, history,
    /// spending, data.
    static var part: String? { value("-part") }

    /// A little after the screen is up, an empty file in Caches: the script that takes the pictures
    /// waits for it, since a simulator can take seconds to draw the first one.
    static func ready() async {
        guard isOn else { return }
        try? await Task.sleep(for: .seconds(3))
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        try? Data().write(to: caches.appendingPathComponent("demo-ready"))
    }

    static var tab: RootTab {
        switch screen {
        case "agenda": .agenda
        case "history": .history
        case "spending": .spending
        case "settings": .settings
        default: .garage
        }
    }

    /// The page of the introduction asked for, if one is.
    static var introPage: Int? {
        switch screen {
        case "welcome": 0
        case "dial": 1
        case "choice": IntroPage.all.count
        default: nil
        }
    }

    static let pandaID = UUID(uuidString: "D0000000-0000-4000-8000-000000000001")!
    static let motoID = UUID(uuidString: "D0000000-0000-4000-8000-000000000002")!
    static let vanID = UUID(uuidString: "D0000000-0000-4000-8000-000000000003")!

    /// The vehicle open on the Garage tab.
    static var vehicle: UUID? {
        switch screen {
        case "vehicle", "task", "document", "editor", "km", "job": pandaID
        case "moto": motoID
        case "van": vanID
        default: nil
        }
    }

    /// The editor open over the vehicle.
    static func sheet(_ v: Vehicle) -> EditorSheet? {
        switch screen {
        case "task": .task(v, nil)
        case "document": .document(v)
        case "editor": .vehicle(v)
        case "km": .km(v)
        case "job": .job(v, nil, ["service"])
        default: nil
        }
    }

    /// A garage in Library/Caches/Demo, filled again on every launch: a car with a service 3.200 km
    /// away and the tax in twelve days, a motorbike late with its service, a van in order.
    @MainActor static func garage() -> Garage {
        let root = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Demo", isDirectory: true)
        try? FileManager.default.removeItem(at: root)
        let g = Garage(root: root)
        guard screen != "empty" else { return g }
        let today = Day.key()
        func ago(_ days: Int) -> String { Day.add(today, days: -days) }
        func ahead(_ days: Int) -> String { Day.add(today, days: days) }

        var panda = Vehicle(id: pandaID, kind: "car", make: "Fiat", model: "Panda", version: "1.2 69 CV Easy", year: 2018,
                            fuel: "petrol", plate: "FX482KM", startKm: 61200, startDay: ago(760))
        panda.registered = "2018-03-14"
        panda.notes = "Olio 5W-40, 2,9 litri. Gomme 175/65 R14."
        panda.specs = Specs(items: [
            SpecItem(key: "engine", value: "4 cilindri in linea, 8 valvole"),
            SpecItem(key: "displacement", value: "1.242 cm³"),
            SpecItem(key: "power", value: "51 kW (69 CV) a 5.500 giri"),
            SpecItem(key: "torque", value: "102 Nm a 3.000 giri"),
            SpecItem(key: "gearbox", value: "Manuale a 5 marce"),
            SpecItem(key: "tank", value: "37 litri"),
            SpecItem(key: "oil", value: "5W-40, 2,9 litri"),
            SpecItem(key: "tyres", value: "175/65 R14"),
            SpecItem(key: "serviceInterval", value: "15.000 km o 12 mesi"),
        ], summary: "Citycar a cinque porte con il 1.2 Fire a benzina.",
           sources: [SpecSource(title: "Wikipedia (it) – Fiat Panda", url: "https://it.wikipedia.org/wiki/Fiat_Panda")],
           day: ago(40))
        if let image = photo(), let file = g.store(image: image) {
            panda.photo = file
            panda.photoCredit = value("-demo-credit")
        }
        if let pdf = g.store(data: paper("Carta di circolazione"), type: "pdf", name: "libretto.pdf") {
            panda.documents = [FileRef(id: pdf.id, type: pdf.type, name: pdf.name, label: "registration")]
        }
        g.save(panda)
        g.addTypicalPlan(to: panda)
        g.save(Job(vehicle: pandaID, day: ago(700), km: 62400, items: ["service", "oil", "oilFilter"], shop: "Officina Rossi", cost: 189))
        g.save(Job(vehicle: pandaID, day: ago(430), km: 70150, items: ["brakePads"], shop: "Officina Rossi", cost: 96.5))
        g.save(Job(vehicle: pandaID, day: ago(240), km: 75610, items: ["service", "oil", "oilFilter", "airFilter", "cabinFilter"],
                   shop: "Officina Rossi", cost: 236.4))
        g.save(Job(vehicle: pandaID, day: ago(75), km: 84300, type: "extraordinary", items: ["battery"], title: "Batteria nuova",
                   shop: "Elettrauto Verdi", cost: 118))
        g.save(Reading(vehicle: pandaID, day: ago(150), km: 80200))
        g.save(Reading(vehicle: pandaID, day: today, km: 87410))
        g.save(Deadline(vehicle: pandaID, kind: "tax", due: ahead(12), everyMonths: 12, amount: 163.7))
        g.save(Deadline(vehicle: pandaID, kind: "insurance", due: ahead(96), everyMonths: 12, amount: 412.3))
        g.save(Deadline(vehicle: pandaID, kind: "inspection", due: ahead(410), everyMonths: 24, amount: 79))
        g.save(Expense(vehicle: pandaID, day: ago(353), category: "tax", amount: 160.5))
        g.save(Expense(vehicle: pandaID, day: ago(269), category: "insurance", amount: 398))
        g.save(Expense(vehicle: pandaID, day: ago(120), category: "tyres", amount: 286, note: "Quattro gomme estive"))
        g.save(Expense(vehicle: pandaID, day: ago(20), category: "parking", amount: 45, note: "Garage di dicembre"))

        // No photo: its drawing in the garage. The year since the service has passed, the km have not.
        let moto = Vehicle(id: motoID, kind: "moto", make: "Ducati", model: "Monster", version: "937", year: 2022, fuel: "petrol",
                           plate: "EB41327", startKm: 4200, startDay: ago(520))
        g.save(moto)
        g.addTypicalPlan(to: moto)
        g.save(Job(vehicle: motoID, day: ago(428), km: 5100, items: ["service", "oil", "oilFilter"], shop: "Moto Bianchi", cost: 210))
        g.save(Job(vehicle: motoID, day: ago(190), km: 7900, items: ["tyres"], title: "Gomme nuove", shop: "Moto Bianchi", cost: 334))
        g.save(Reading(vehicle: motoID, day: ago(30), km: 9300))
        g.save(Deadline(vehicle: motoID, kind: "insurance", due: ahead(40), everyMonths: 12, amount: 289))

        var van = Vehicle(id: vanID, name: "Il furgone", kind: "van", make: "Fiat", model: "Ducato", version: "2.3 MultiJet 140", year: 2019,
                          fuel: "diesel", plate: "FZ715LD", startKm: 118000, startDay: ago(400))
        van.registered = "2019-09-02"
        g.save(van)
        g.addTypicalPlan(to: van)
        g.save(Job(vehicle: vanID, day: ago(150), km: 127800, type: "extraordinary", items: ["clutch"], title: "Frizione e volano",
                   shop: "Autofficina Bianchi", cost: 1240))
        g.save(Job(vehicle: vanID, day: ago(60), km: 131500, items: ["service", "oil", "oilFilter", "fuelFilter"],
                   shop: "Autofficina Bianchi", cost: 312))
        g.save(Reading(vehicle: vanID, day: ago(3), km: 134200))
        g.save(Deadline(vehicle: vanID, kind: "inspection", due: ahead(250), everyMonths: 24, amount: 79))
        return g
    }

    /// The photo of the first vehicle, when the script that takes the pictures left one: at the path
    /// given with `-demo-photo`, or in Documents/demo-photo.jpg.
    private static func photo() -> UIImage? {
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let paths = [value("-demo-photo"), documents.appendingPathComponent("demo-photo.jpg").path].compactMap { $0 }
        for path in paths {
            if let image = UIImage(contentsOfFile: path) { return image }
        }
        return nil
    }

    /// A sheet of paper with a title and grey lines, as a PDF: the registration certificate of the demo.
    private static func paper(_ title: String) -> Data {
        let bounds = CGRect(x: 0, y: 0, width: 595, height: 842)
        return UIGraphicsPDFRenderer(bounds: bounds).pdfData { context in
            context.beginPage()
            UIColor.white.setFill()
            context.fill(bounds)
            (title as NSString).draw(at: CGPoint(x: 48, y: 56),
                                     withAttributes: [.font: UIFont.boldSystemFont(ofSize: 26), .foregroundColor: UIColor.black])
            UIColor(white: 0.85, alpha: 1).setFill()
            for row in 0..<14 {
                context.fill(CGRect(x: 48, y: 120 + row * 44, width: row % 3 == 2 ? 300 : 480, height: 12))
            }
        }
    }
}
