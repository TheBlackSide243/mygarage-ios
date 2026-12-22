import SwiftUI

enum RootTab: Hashable {
    case garage, agenda, history, spending, settings
}

/// The five parts of the app, the same as the site: Garage, Da fare, Storico, Spese, Impostazioni.
struct RootView: View {
    @Environment(Garage.self) private var garage
    @State private var tab = RootTab.garage

    var body: some View {
        @Bindable var garage = garage
        TabView(selection: $tab) {
            NavigationStack { GarageView() }
                .tabItem { Label("Garage", systemImage: "car.2.fill") }
                .tag(RootTab.garage)
            NavigationStack { AgendaView() }
                .tabItem { Label("Da fare", systemImage: "checklist") }
                .badge(garage.dueCount)
                .tag(RootTab.agenda)
            NavigationStack { HistoryView() }
                .tabItem { Label("Storico", systemImage: "clock.arrow.circlepath") }
                .tag(RootTab.history)
            NavigationStack { SpendingView() }
                .tabItem { Label("Spese", systemImage: "chart.bar.fill") }
                .tag(RootTab.spending)
            NavigationStack { SettingsView() }
                .tabItem { Label("Impostazioni", systemImage: "gearshape.fill") }
                .tag(RootTab.settings)
        }
        .safeAreaInset(edge: .top) {
            if garage.error != nil {
                ErrorBanner(error: $garage.error).padding(.horizontal, 16)
            }
        }
    }
}

/// The vehicles: a card each with what is next, the ones sold at the bottom.
struct GarageView: View {
    @Environment(Garage.self) private var garage
    @Environment(SyncService.self) private var sync
    @State private var adding = false
    @State private var showArchived = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if garage.vehicles.isEmpty {
                    EmptyNote(symbol: "car.side", title: "Il garage è vuoto",
                              text: "Aggiungi la tua auto o la tua moto: ti preparo il piano di manutenzione tipico e ti dico quanti km mancano al prossimo tagliando.")
                    Button { adding = true } label: { Label("Aggiungi un veicolo", systemImage: "plus") }
                        .buttonStyle(PrimaryButtonStyle())
                } else {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 320), spacing: 14)], spacing: 14) {
                        ForEach(garage.activeVehicles) { v in
                            NavigationLink(value: v.id) { VehicleCard(vehicle: v) }
                                .buttonStyle(PressStyle())
                        }
                    }
                    let archived = garage.vehicles.filter(\.archived)
                    if !archived.isEmpty {
                        DisclosureGroup(isExpanded: $showArchived) {
                            VStack(spacing: 10) {
                                ForEach(archived) { v in
                                    NavigationLink(value: v.id) { VehicleCard(vehicle: v) }
                                        .buttonStyle(PressStyle())
                                }
                            }
                            .padding(.top, 8)
                        } label: {
                            Text("Venduti o non più usati (\(archived.count))").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.sub)
                        }
                        .tint(Theme.sub)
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
    }
}

/// A vehicle in the garage: its picture, its km, the next thing to do.
struct VehicleCard: View {
    @Environment(Garage.self) private var garage
    let vehicle: Vehicle

    var body: some View {
        let next = garage.headline(of: vehicle)
        let deadline = garage.agenda().first { entry in
            if case .deadline = entry.what { return entry.vehicle.id == vehicle.id }
            return false
        }
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 14) {
                VehiclePicture(vehicle: vehicle, height: 76)
                    .frame(width: 110)
                VStack(alignment: .leading, spacing: 5) {
                    Text(vehicle.title).font(.display(.headline)).foregroundStyle(Theme.text).lineLimit(1)
                    if !vehicle.line.isEmpty {
                        Text(vehicle.line).prose().font(.caption).foregroundStyle(Theme.sub).lineLimit(1)
                    }
                    HStack(spacing: 8) {
                        if !vehicle.plate.isEmpty { PlateView(plate: vehicle.plate) }
                        Text(Format.km(garage.km(of: vehicle))).font(.caption.weight(.semibold)).monospacedDigit().foregroundStyle(Theme.text)
                    }
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(Theme.sub)
            }
            if let next, case .task(let task, let state) = next.what {
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(Planner.taskName(task)).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text)
                        Spacer()
                        StatusPill(status: state.status)
                    }
                    Text(TaskText.due(state)).font(.caption).foregroundStyle(Theme.sub)
                    if let used = state.used { Bar(value: used, color: Theme.color(state.status)) }
                }
            }
            if let deadline, case .deadline(let d, let state) = deadline.what, state.status != .ok {
                HStack {
                    Image(systemName: "calendar").foregroundStyle(Theme.color(state.status))
                    Text("\(Planner.deadlineName(d)): \(Day.relative(state.daysLeft))").font(.caption).foregroundStyle(Theme.text)
                    Spacer()
                    StatusPill(status: state.status)
                }
            }
        }
        .padding(14)
        .card()
        .opacity(vehicle.archived ? 0.7 : 1)
        .contentShape(Rectangle())
    }
}

/// A number plate, white with the blue band of the European ones.
struct PlateView: View {
    let plate: String
    var big = false

    var body: some View {
        HStack(spacing: 0) {
            Rectangle().fill(Color(red: 0.08, green: 0.27, blue: 0.75)).frame(width: big ? 8 : 5)
            Text(plate.uppercased())
                .font(.system(big ? .callout : .caption2, design: .monospaced).weight(.bold))
                .foregroundStyle(Color(red: 0.1, green: 0.1, blue: 0.12))
                .padding(.horizontal, big ? 8 : 5)
                .padding(.vertical, big ? 3 : 1)
        }
        .background(.white)
        .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 4, style: .continuous).strokeBorder(.black.opacity(0.25), lineWidth: 1))
        .accessibilityLabel(Text("Targa \(plate)"))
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

    static func every(_ task: PlanItem) -> String {
        var parts: [String] = []
        if let km = task.everyKm, km > 0 { parts.append(String(localized: "ogni \(Format.km(km))")) }
        if let months = task.everyMonths, months > 0 { parts.append(String(localized: "ogni \(months) mesi")) }
        return parts.isEmpty ? String(localized: "Senza intervallo") : parts.joined(separator: String(localized: " o "))
    }

    static func last(_ s: TaskState) -> String {
        guard let last = s.last, last.day != nil || last.km != nil else { return String(localized: "Mai fatta") }
        let when = [last.day.map { Day.text($0) }, last.km.map { Format.km($0) }].compactMap { $0 }.joined(separator: " · ")
        return last.assumed ? String(localized: "Ultima: \(when) (da quando l'hai aggiunto)") : String(localized: "Ultima: \(when)")
    }
}
