import SwiftUI

enum RootTab: Hashable {
    case garage, agenda, history, spending, settings
}

/// The five parts of the app, the same as the site: Garage, Da fare, Storico, Spese, Impostazioni.
struct RootView: View {
    @Environment(Garage.self) private var garage
    @State private var tab = Demo.tab
    /// The vehicle open on the Garage tab.
    @State private var path: [UUID] = Demo.vehicle.map { [$0] } ?? []

    var body: some View {
        @Bindable var garage = garage
        TabView(selection: $tab) {
            NavigationStack(path: $path) { GarageView(showAgenda: { tab = .agenda }) }
                .tabItem { Label("Garage", systemImage: "car.fill") }
                .tag(RootTab.garage)
            NavigationStack { AgendaView() }
                .tabItem { Label("Da fare", systemImage: "calendar") }
                .badge(garage.dueCount)
                .tag(RootTab.agenda)
            NavigationStack { HistoryView() }
                .tabItem { Label("Storico", systemImage: "clock.arrow.circlepath") }
                .tag(RootTab.history)
            NavigationStack { SpendingView() }
                .tabItem { Label("Spese", systemImage: "chart.bar.fill") }
                .tag(RootTab.spending)
            NavigationStack { SettingsView() }
                .tabItem { Label("Impostazioni", systemImage: "slider.horizontal.3") }
                .tag(RootTab.settings)
        }
        .safeAreaInset(edge: .top) {
            if garage.error != nil {
                ErrorBanner(error: $garage.error).padding(.horizontal, 16)
            }
        }
    }
}

/// The vehicles, each as its photo with what is next on a strip of glass; then what is to be done
/// soon, and the vehicles sold at the bottom.
struct GarageView: View {
    @Environment(Garage.self) private var garage
    @Environment(SyncService.self) private var sync
    /// Opens the "Da fare" tab.
    var showAgenda: () -> Void = {}
    @State private var adding = false
    @State private var showArchived = false
    @State private var sheet: EditorSheet?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if garage.vehicles.isEmpty {
                    empty
                } else {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 320), spacing: 16)], spacing: 16) {
                        ForEach(garage.activeVehicles) { v in
                            NavigationLink(value: v.id) { VehicleCard(vehicle: v) }
                                .buttonStyle(PressStyle())
                        }
                    }
                    soon
                    let archived = garage.vehicles.filter(\.archived)
                    if !archived.isEmpty {
                        DisclosureGroup(isExpanded: $showArchived) {
                            VStack(spacing: 14) {
                                ForEach(archived) { v in
                                    NavigationLink(value: v.id) { VehicleCard(vehicle: v) }
                                        .buttonStyle(PressStyle())
                                }
                            }
                            .padding(.top, 10)
                        } label: {
                            Text("Venduti o non più usati: \(archived.count)").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.sub)
                        }
                        .tint(Theme.sub)
                        .padding(.horizontal, 6)
                    }
                }
            }
            .padding(16)
        }
        .refreshable { await sync.sync() }
        .screen()
        .navigationTitle("Garage")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { adding = true } label: { Image(systemName: "plus") }
                    .accessibilityLabel(Text("Aggiungi un veicolo"))
            }
        }
        .sheet(isPresented: $adding) { VehicleEditor(vehicle: nil) }
        .navigationDestination(for: UUID.self) { VehicleView(id: $0) }
        .editors($sheet)
    }

    /// The garage with nothing in it: a car that is not yours yet, and how to begin.
    private var empty: some View {
        GarageArt(kind: "car")
            .frame(height: 500)
            .overlay(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Il garage è vuoto").font(.display(.title2)).hero().foregroundStyle(Theme.text)
                    Text("Aggiungi la tua auto o la tua moto: ti preparo il piano di manutenzione tipico e ti dico quanti km mancano al prossimo tagliando.")
                        .font(.subheadline).foregroundStyle(Theme.sub)
                    Button { adding = true } label: { Label("Aggiungi un veicolo", systemImage: "plus") }
                        .buttonStyle(PrimaryButtonStyle())
                        .padding(.top, 8)
                }
                .padding(20)
                .frame(maxWidth: .infinity, alignment: .leading)
                .glass(RoundedRectangle(cornerRadius: 24, style: .continuous))
                .padding(10)
            }
            .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
    }

    /// What is late or near, of all the vehicles: the first four.
    @ViewBuilder private var soon: some View {
        let todo = garage.agenda().filter { $0.status == .overdue || $0.status == .soon }
        if !todo.isEmpty {
            Panel("Da fare presto", trailing: todo.count > 4 ? AnyView(
                Button { showAgenda() } label: { Text("Vedi tutte (\(todo.count))") }
                    .buttonStyle(SecondaryButtonStyle())
            ) : nil) {
                let first = Array(todo.prefix(4))
                ForEach(first) { entry in
                    AgendaRow(entry: entry, sheet: $sheet)
                    if entry.id != first.last?.id { Divider().overlay(Theme.line) }
                }
            }
        }
    }
}

/// A vehicle in the garage: its photo (or its drawing), and on a strip of glass its name, its
/// plate, its km and the next thing to do.
struct VehicleCard: View {
    @Environment(Garage.self) private var garage
    let vehicle: Vehicle

    var body: some View {
        let next = garage.headline(of: vehicle)
        Color.clear
            .aspectRatio(16.0 / 11.5, contentMode: .fit)
            .overlay { VehiclePicture(vehicle: vehicle, side: 1000) }
            .overlay(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 10) {
                        Text(vehicle.title).font(.system(size: 21, weight: .heavy)).tracking(-0.4).foregroundStyle(Theme.text).lineLimit(1)
                        Spacer(minLength: 0)
                        if !vehicle.plate.isEmpty { PlateView(plate: vehicle.plate) }
                    }
                    HStack(spacing: 8) {
                        Text(Format.km(garage.km(of: vehicle))).font(.din(16, relativeTo: .subheadline)).foregroundStyle(Theme.text)
                        if let next, case .task(let task, let state) = next.what {
                            Ring(used: state.used, status: state.status, size: 20)
                            Text("\(Planner.taskName(task)) \(TaskText.short(state))").font(.subheadline)
                                .foregroundStyle(Theme.ink(state.status)).lineLimit(1).minimumScaleFactor(0.8)
                        } else {
                            Text("Nessun piano di manutenzione").font(.subheadline).foregroundStyle(Theme.sub).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                    }
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
                .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
                .padding(8)
            }
            .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
            .opacity(vehicle.archived ? 0.7 : 1)
            .contentShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
            .accessibilityElement(children: .combine)
    }
}

/// The lines that say when a plan entry is due.
enum TaskText {
    static func due(_ s: TaskState) -> String {
        var parts: [String] = []
        if let kmLeft = s.kmLeft {
            parts.append(kmLeft > 0 ? String(localized: "tra \(Format.km(kmLeft))") : String(localized: "\(Format.km(-kmLeft)) di ritardo"))
        }
        if let dueDay = s.dueDay {
            parts.append((s.daysLeft ?? 0) < 0 ? String(localized: "scaduto il \(Day.text(dueDay))") : String(localized: "entro il \(Day.text(dueDay))"))
        } else if let predicted = s.predicted {
            parts.append(String(localized: "verso il \(Day.text(predicted))"))
        }
        return parts.joined(separator: " · ")
    }

    /// A length of time as a number and what it counts: 41 giorni, 7 mesi, 1,5 anni.
    static func amount(_ days: Int) -> (number: String, unit: String) {
        let n = abs(days)
        if n < 45 { return (String(n), n == 1 ? String(localized: "giorno") : String(localized: "giorni")) }
        if n < 548 {
            let months = Int((Double(n) / 30.4).rounded())
            return (String(months), months == 1 ? String(localized: "mese") : String(localized: "mesi"))
        }
        return (String(format: "%.1f", Double(n) / 365).replacingOccurrences(of: ".", with: ","), String(localized: "anni"))
    }

    /// How far the next service is, in a few words: "tra 3.200 km", "in ritardo di 2 mesi".
    static func short(_ s: TaskState) -> String {
        if DialScale.byTime(s), let days = s.daysLeft {
            if days < 0 {
                let late = amount(days)
                return String(localized: "in ritardo di \(late.number) \(late.unit)")
            }
            return Day.relative(days)
        }
        if let kmLeft = s.kmLeft {
            return kmLeft > 0 ? String(localized: "tra \(Format.km(kmLeft))") : String(localized: "in ritardo di \(Format.km(-kmLeft))")
        }
        return ""
    }

    static func every(_ task: PlanItem) -> String {
        var parts: [String] = []
        if let km = task.everyKm, km > 0 { parts.append(String(localized: "ogni \(Format.km(km))")) }
        if let months = task.everyMonths, months > 0 { parts.append(String(localized: "ogni \(months) mesi")) }
        return parts.joined(separator: String(localized: " o "))
    }

    /// What a row of the plan says under its name.
    static func line(_ task: PlanItem, _ s: TaskState) -> String {
        switch s.status {
        case .paused: return String(localized: "In pausa")
        case .unknown:
            return every(task).isEmpty ? String(localized: "Scrivi ogni quanto si fa") : String(localized: "Scrivi quando l'hai fatta l'ultima volta")
        default: return due(s)
        }
    }

    static func last(_ s: TaskState) -> String {
        guard let last = s.last, last.day != nil || last.km != nil else { return String(localized: "Mai fatta") }
        let when = [last.day.map { Day.text($0) }, last.km.map { Format.km($0) }].compactMap { $0 }.joined(separator: " · ")
        return last.assumed ? String(localized: "Ultima: \(when) (da quando l'hai aggiunto)") : String(localized: "Ultima: \(when)")
    }

    /// How much of the wait for a deadline is gone: of its period when it comes back, of a year
    /// when it does not.
    static func used(_ deadline: Deadline, _ s: DeadlineState) -> Double? {
        guard let days = s.daysLeft else { return nil }
        let months = (deadline.everyMonths ?? 0) > 0 ? Double(deadline.everyMonths ?? 12) : 12
        return min(1, max(0.04, 1 - Double(days) / (months * 30.44)))
    }

    /// "scade il 1 feb 2027 (tra 41 giorni)".
    static func due(_ deadline: Deadline, _ s: DeadlineState) -> String {
        if deadline.done { return String(localized: "Fatta") }
        guard deadline.due != nil else { return String(localized: "Senza data") }
        let when = "\(Day.text(deadline.due)) (\(Day.relative(s.daysLeft)))"
        return (s.daysLeft ?? 0) < 0 ? String(localized: "scaduta il \(when)") : String(localized: "scade il \(when)")
    }

    /// "Fatta" for what is done (inspection, tyres), "Pagata" for what is paid.
    static func action(_ deadline: Deadline) -> String {
        deadline.kind == "inspection" || deadline.kind.hasPrefix("tyres") ? String(localized: "Fatta") : String(localized: "Pagata")
    }
}
