import Foundation

/// The names the app and the site share: kinds of vehicle, fuels, maintenance items, deadlines,
/// spending. The same keys as server/web/logic.mjs.
enum Catalog {
    struct Entry: Identifiable, Hashable {
        let key: String
        let name: String
        var id: String { key }
    }

    static let vehicleKinds: [Entry] = [
        .init(key: "car", name: "Auto"), .init(key: "moto", name: "Moto"), .init(key: "scooter", name: "Scooter"),
        .init(key: "van", name: "Furgone"), .init(key: "camper", name: "Camper"), .init(key: "other", name: "Altro"),
    ]

    static let fuels: [Entry] = [
        .init(key: "petrol", name: "Benzina"), .init(key: "diesel", name: "Diesel"), .init(key: "lpg", name: "GPL"),
        .init(key: "cng", name: "Metano"), .init(key: "hybrid", name: "Ibrida"), .init(key: "plugin", name: "Ibrida plug-in"),
        .init(key: "electric", name: "Elettrica"), .init(key: "other", name: "Altro"),
    ]

    /// The maintenance items, ordinary and not. A plan entry and a job use these keys.
    static let items: [Entry] = [
        .init(key: "service", name: "Tagliando"), .init(key: "oil", name: "Olio motore"), .init(key: "oilFilter", name: "Filtro olio"),
        .init(key: "airFilter", name: "Filtro aria"), .init(key: "cabinFilter", name: "Filtro abitacolo"), .init(key: "fuelFilter", name: "Filtro carburante"),
        .init(key: "sparkPlugs", name: "Candele"), .init(key: "glowPlugs", name: "Candelette"), .init(key: "timingBelt", name: "Cinghia distribuzione"),
        .init(key: "timingChain", name: "Catena distribuzione"), .init(key: "auxBelt", name: "Cinghia servizi"), .init(key: "waterPump", name: "Pompa acqua"),
        .init(key: "coolant", name: "Liquido refrigerante"), .init(key: "radiator", name: "Radiatore"), .init(key: "brakeFluid", name: "Liquido freni"),
        .init(key: "brakePads", name: "Pastiglie freni"), .init(key: "brakeDiscs", name: "Dischi freni"), .init(key: "tyres", name: "Pneumatici"),
        .init(key: "alignment", name: "Convergenza"), .init(key: "shocks", name: "Ammortizzatori"), .init(key: "suspension", name: "Bracci e silent block"),
        .init(key: "wheelBearings", name: "Cuscinetti ruota"), .init(key: "cvJoints", name: "Giunti e cuffie semiassi"), .init(key: "steeringFluid", name: "Olio servosterzo"),
        .init(key: "gearboxOil", name: "Olio cambio"), .init(key: "frontDiffOil", name: "Olio differenziale anteriore"), .init(key: "transferOil", name: "Olio ripartitore"),
        .init(key: "rearDiffOil", name: "Olio differenziale posteriore"), .init(key: "clutch", name: "Frizione"), .init(key: "flywheel", name: "Volano"),
        .init(key: "battery", name: "Batteria"), .init(key: "alternator", name: "Alternatore"), .init(key: "starter", name: "Motorino d'avviamento"),
        .init(key: "aircon", name: "Climatizzatore"), .init(key: "wipers", name: "Spazzole tergicristallo"), .init(key: "lights", name: "Lampadine"),
        .init(key: "chain", name: "Kit catena"), .init(key: "cvtBelt", name: "Cinghia variatore"), .init(key: "rollers", name: "Rulli variatore"),
        .init(key: "forkOil", name: "Olio forcella"), .init(key: "valves", name: "Gioco valvole"), .init(key: "dpf", name: "Filtro antiparticolato"),
        .init(key: "egr", name: "Valvola EGR"), .init(key: "turbo", name: "Turbina"), .init(key: "injectors", name: "Iniettori"),
        .init(key: "exhaust", name: "Scarico"), .init(key: "adblue", name: "AdBlue"), .init(key: "gasFilter", name: "Filtri GPL/metano"),
    ]

    /// The items shown first when a job is written (the others behind "Altre voci").
    static let commonItems = ["service", "oil", "oilFilter", "airFilter", "cabinFilter", "sparkPlugs", "timingBelt", "brakeFluid",
                              "brakePads", "coolant", "tyres", "battery"]

    /// Ticking these in a job ticks these too (a service changes oil and its filter).
    static let includes: [String: [String]] = ["service": ["oil", "oilFilter"]]

    static let jobTypes: [Entry] = [.init(key: "ordinary", name: "Ordinaria"), .init(key: "extraordinary", name: "Straordinaria")]

    struct DeadlineKind: Identifiable, Hashable {
        let key: String
        let name: String
        /// How often it comes back, when it does.
        let months: Int?
        var id: String { key }
    }

    static let deadlineKinds: [DeadlineKind] = [
        .init(key: "inspection", name: "Revisione", months: 24), .init(key: "tax", name: "Bollo", months: 12),
        .init(key: "insurance", name: "Assicurazione", months: 12), .init(key: "tyresWinter", name: "Gomme invernali", months: 12),
        .init(key: "tyresSummer", name: "Gomme estive", months: 12), .init(key: "warranty", name: "Garanzia", months: nil),
        .init(key: "roadside", name: "Soccorso stradale", months: 12), .init(key: "custom", name: "Altro", months: nil),
    ]

    static let expenseCategories: [Entry] = [
        .init(key: "tax", name: "Bollo"), .init(key: "insurance", name: "Assicurazione"), .init(key: "inspection", name: "Revisione"),
        .init(key: "tyres", name: "Gomme"), .init(key: "parking", name: "Parcheggio e garage"), .init(key: "toll", name: "Pedaggi"),
        .init(key: "wash", name: "Lavaggio"), .init(key: "fine", name: "Multe"), .init(key: "accessory", name: "Accessori"),
        .init(key: "other", name: "Altro"),
    ]

    /// The groups of the spending: the two kinds of job, then the expenses.
    static let spendGroups: [Entry] = [.init(key: "ordinary", name: "Manutenzione ordinaria"),
                                       .init(key: "extraordinary", name: "Manutenzione straordinaria")] + expenseCategories

    /// Which expense a paid deadline becomes.
    static let deadlineExpense = ["inspection": "inspection", "tax": "tax", "insurance": "insurance", "tyresWinter": "tyres",
                                  "tyresSummer": "tyres", "roadside": "insurance"]

    /// The fields of the technical sheet, in order (the same keys as the server's specs.js).
    static let specLabels: [Entry] = [
        .init(key: "engine", name: "Motore"), .init(key: "engineCode", name: "Codice motore"), .init(key: "displacement", name: "Cilindrata"),
        .init(key: "power", name: "Potenza"), .init(key: "torque", name: "Coppia"), .init(key: "gearbox", name: "Cambio"),
        .init(key: "drive", name: "Trazione"), .init(key: "consumption", name: "Consumo"), .init(key: "emissions", name: "Emissioni"),
        .init(key: "topSpeed", name: "Velocità massima"), .init(key: "acceleration", name: "0-100 km/h"), .init(key: "weight", name: "Massa"),
        .init(key: "dimensions", name: "Dimensioni"), .init(key: "tank", name: "Serbatoio"), .init(key: "range", name: "Autonomia"),
        .init(key: "oil", name: "Olio motore"), .init(key: "coolant", name: "Liquido refrigerante"), .init(key: "tyres", name: "Pneumatici"),
        .init(key: "pressure", name: "Pressione gomme"), .init(key: "battery", name: "Batteria 12 V"), .init(key: "sparkPlugs", name: "Candele"),
        .init(key: "timing", name: "Distribuzione"), .init(key: "serviceInterval", name: "Intervallo tagliando"),
        .init(key: "production", name: "Anni di produzione"),
    ]

    private static func name(_ list: [Entry], _ key: String) -> String? { list.first { $0.key == key }?.name }

    static func vehicleKindName(_ key: String) -> String { name(vehicleKinds, key) ?? "Veicolo" }
    static func fuelName(_ key: String) -> String { name(fuels, key) ?? "" }
    static func itemName(_ key: String) -> String? { name(items, key) }
    static func jobTypeName(_ key: String) -> String { name(jobTypes, key) ?? "Ordinaria" }
    static func deadlineKind(_ key: String) -> DeadlineKind? { deadlineKinds.first { $0.key == key } }
    static func categoryName(_ key: String) -> String { name(expenseCategories, key) ?? "Altro" }
    static func groupName(_ key: String) -> String { name(spendGroups, key) ?? key }
    static func specLabel(_ key: String) -> String { name(specLabels, key) ?? key }

    /// The SF Symbol of a kind of vehicle.
    static func symbol(ofKind kind: String) -> String {
        switch kind {
        case "moto": "motorcycle"
        case "scooter": "scooter"
        case "van": "box.truck"
        case "camper": "bus"
        case "other": "wrench.and.screwdriver"
        default: "car.side"
        }
    }

    /// Typical intervals (key, km, months) for a vehicle, to be checked against its booklet. Oil and
    /// oil filter are not on it: the service includes them; whoever changes the oil more often adds them.
    static func defaultPlan(kind: String, fuel: String) -> [(key: String, km: Int?, months: Int?)] {
        let electric = fuel == "electric"
        if kind == "moto" || kind == "scooter" {
            if electric { return [("service", 10000, 12), ("brakeFluid", nil, 24), ("brakePads", 15000, nil), ("tyres", 12000, 48)] }
            if kind == "scooter" {
                return [("service", 5000, 12), ("airFilter", 10000, 24), ("sparkPlugs", 10000, 24), ("cvtBelt", 15000, 24),
                        ("rollers", 15000, nil), ("brakeFluid", nil, 24), ("brakePads", 10000, nil), ("tyres", 10000, 48)]
            }
            return [("service", 6000, 12), ("airFilter", 12000, 24), ("sparkPlugs", 12000, 24), ("brakeFluid", nil, 24),
                    ("brakePads", 15000, nil), ("chain", 20000, nil), ("coolant", nil, 36), ("tyres", 12000, 48), ("valves", 24000, nil)]
        }
        if electric {
            return [("service", 30000, 24), ("cabinFilter", 15000, 12), ("brakeFluid", nil, 24), ("brakePads", 60000, nil),
                    ("tyres", 40000, 60), ("battery", nil, 60), ("aircon", nil, 24)]
        }
        var plan: [(key: String, km: Int?, months: Int?)] = [("service", 15000, 12), ("airFilter", 30000, 24), ("cabinFilter", 15000, 12)]
        if fuel == "diesel" { plan.append(("fuelFilter", 30000, 24)) } else { plan.append(("sparkPlugs", 60000, 48)) }
        if fuel == "lpg" || fuel == "cng" { plan.append(("gasFilter", 20000, 12)) }
        plan += [("timingBelt", 120000, 60), ("brakeFluid", nil, 24), ("brakePads", 40000, nil), ("coolant", nil, 48),
                 ("tyres", 40000, 60), ("battery", nil, 60)]
        return plan
    }

    /// Typical intervals (km, months) of the items a plan does not start with. The repairs done when
    /// something breaks (turbo, alternator, wheel bearings…) have none.
    private static let typical: [String: (km: Int?, months: Int?)] = [
        "airFilter": (30000, 24), "cabinFilter": (15000, 12), "fuelFilter": (30000, 24), "sparkPlugs": (60000, 48),
        "glowPlugs": (100000, nil), "timingBelt": (120000, 60), "auxBelt": (90000, 60), "waterPump": (120000, 60),
        "coolant": (nil, 48), "brakeFluid": (nil, 24), "brakePads": (40000, nil), "brakeDiscs": (80000, nil),
        "tyres": (40000, 60), "alignment": (30000, 24), "shocks": (100000, nil), "gearboxOil": (60000, 48),
        "frontDiffOil": (60000, 48), "transferOil": (60000, 48), "rearDiffOil": (60000, 48),
        "clutch": (150000, nil), "battery": (nil, 60), "aircon": (nil, 24), "wipers": (nil, 12), "chain": (20000, nil),
        "cvtBelt": (15000, 24), "rollers": (15000, nil), "forkOil": (30000, 36), "valves": (24000, nil),
        "dpf": (150000, nil), "gasFilter": (20000, 12),
    ]

    /// The typical interval of one item on a vehicle, or nil when there is none (bulbs, AdBlue): the
    /// one of its typical plan, else a general one. Oil and oil filter follow the service. It is
    /// what a new plan entry starts with; the booklet of the vehicle has the last word.
    static func typicalInterval(kind: String, fuel: String, item: String) -> (km: Int?, months: Int?)? {
        let key = item == "oil" || item == "oilFilter" ? "service" : item
        if let entry = defaultPlan(kind: kind, fuel: fuel).first(where: { $0.key == key }) { return (entry.km, entry.months) }
        return typical[item]
    }

    /// The papers of a vehicle: the registration certificate first.
    static let documentKinds: [Entry] = [
        .init(key: "registration", name: "Libretto"), .init(key: "ownership", name: "Certificato di proprietà"),
        .init(key: "insurance", name: "Polizza dell'assicurazione"), .init(key: "other", name: "Altro documento"),
    ]

    /// The name shown for a paper: the one you gave it, or its kind.
    static func documentName(_ file: FileRef) -> String {
        if let title = file.title?.trimmingCharacters(in: .whitespaces), !title.isEmpty { return title }
        return documentKinds.first { $0.key == file.label }?.name ?? String(localized: "Documento")
    }
}
