import Charts
import SwiftUI

// MARK: Da fare

/// Plan entries and deadlines of all the vehicles, the nearest first.
struct AgendaView: View {
    @Environment(Garage.self) private var garage
    @Environment(SyncService.self) private var sync
    @State private var sheet: EditorSheet?

    var body: some View {
        let all = garage.agenda()
        let overdue = all.filter { $0.status == .overdue }
        let soon = all.filter { $0.status == .soon }
        let later = all.filter { $0.status != .overdue && $0.status != .soon }
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if all.isEmpty {
                    EmptyNote(symbol: "checklist", title: "Niente da fare",
                              text: "Qui arrivano i tagliandi, le sostituzioni e le scadenze di tutti i mezzi, dal più vicino. Aggiungi un veicolo nel Garage.")
                }
                group("Scaduti", overdue)
                group("Presto", soon)
                group("Più avanti", later)
            }
            .padding(16)
            .frame(maxWidth: 760)
            .frame(maxWidth: .infinity)
        }
        .refreshable { await sync.sync() }
        .screen()
        .navigationTitle("Da fare")
        .navigationDestination(for: UUID.self) { VehicleView(id: $0) }
        .editors($sheet)
    }

    @ViewBuilder
    private func group(_ title: String, _ entries: [AgendaEntry]) -> some View {
        if !entries.isEmpty {
            Text("\(title) (\(entries.count))").font(.caption.weight(.semibold)).foregroundStyle(Theme.sub).textCase(.uppercase)
            VStack(spacing: 10) {
                ForEach(entries) { entry in AgendaRow(entry: entry, sheet: $sheet) }
            }
        }
    }
}

struct AgendaRow: View {
    let entry: AgendaEntry
    @Binding var sheet: EditorSheet?

    var body: some View {
        HStack(spacing: 12) {
            NavigationLink(value: entry.vehicle.id) {
                HStack(spacing: 12) {
                    Image(systemName: symbol).font(.footnote.weight(.semibold)).foregroundStyle(Theme.color(entry.status))
                        .frame(width: 34, height: 34).iconBox()
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text(name).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text)
                            Text("· \(entry.vehicle.title)").font(.caption).foregroundStyle(Theme.sub).lineLimit(1)
                        }
                        Text(detail).font(.caption).foregroundStyle(Theme.sub)
                    }
                    Spacer(minLength: 4)
                    StatusPill(status: entry.status)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Button(action: act) { Text(actionName).font(.caption.weight(.semibold)) }
                .buttonStyle(SecondaryButtonStyle())
        }
        .padding(12)
        .background(Theme.panel, in: Theme.round)
        .overlay(alignment: .leading) {
            Capsule().fill(Theme.color(entry.status)).frame(width: 3).padding(.vertical, 12)
        }
        .overlay(Theme.round.strokeBorder(Theme.line, lineWidth: 1))
    }

    private var symbol: String {
        if case .deadline = entry.what { return "calendar" }
        return "wrench.adjustable"
    }

    private var name: String {
        switch entry.what {
        case .task(let task, _): Planner.taskName(task)
        case .deadline(let deadline, _): Planner.deadlineName(deadline)
        }
    }

    private var detail: String {
        switch entry.what {
        case .task(_, let state): TaskText.due(state)
        case .deadline(let deadline, let state):
            String(localized: "scade il \(Day.text(deadline.due)) (\(Day.relative(state.daysLeft)))")
        }
    }

    private var actionName: String {
        switch entry.what {
        case .task: String(localized: "Fatto")
        case .deadline(let deadline, _):
            deadline.kind == "inspection" || deadline.kind.hasPrefix("tyres") ? String(localized: "Fatta") : String(localized: "Pagata")
        }
    }

    private func act() {
        switch entry.what {
        case .task(let task, _): sheet = .job(entry.vehicle, nil, [Planner.taskKey(task)])
        case .deadline(let deadline, _): sheet = .pay(deadline)
        }
    }
}

// MARK: Storico

/// Every job of every vehicle, newest first, to search and filter.
struct HistoryView: View {
    @Environment(Garage.self) private var garage
    @State private var query = ""
    @State private var vehicleFilter: UUID?
    @State private var typeFilter: String?
    @State private var sheet: EditorSheet?

    private var list: [Job] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return garage.jobs
            .filter { vehicleFilter == nil || $0.vehicle == vehicleFilter }
            .filter { typeFilter == nil || $0.type == typeFilter }
            .filter { job in
                guard !q.isEmpty else { return true }
                let names = job.items.compactMap { Catalog.itemName($0) }.joined(separator: " ")
                return [job.title, job.shop, job.notes, names, garage.vehicle(job.vehicle)?.title ?? ""]
                    .joined(separator: " ").lowercased().contains(q)
            }
            .sorted { $0.day != $1.day ? $0.day > $1.day : ($0.km ?? 0) > ($1.km ?? 0) }
    }

    private func summary(_ jobs: [Job]) -> String {
        let total = jobs.compactMap(\.cost).reduce(0, +)
        let count = jobs.count == 1 ? String(localized: "1 lavoro") : String(localized: "\(jobs.count) lavori")
        return total > 0 ? count + " · " + Format.money(total) : count
    }

    var body: some View {
        let jobs = list
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                if garage.jobs.isEmpty {
                    EmptyNote(symbol: "clock.arrow.circlepath", title: "Nessun lavoro",
                              text: "Tagliandi, sostituzioni e riparazioni di tutti i mezzi, con foto e fatture. Aggiungi anche quelli vecchi: il piano conta da lì.")
                } else {
                    Text(summary(jobs)).font(.caption).foregroundStyle(Theme.sub)
                }
                ForEach(jobs) { job in
                    Button {
                        if let v = garage.vehicle(job.vehicle) { sheet = .job(v, job, []) }
                    } label: { JobRow(job: job, showVehicle: garage.vehicles.count > 1) }
                        .buttonStyle(PressStyle())
                }
            }
            .padding(16)
            .frame(maxWidth: 760)
            .frame(maxWidth: .infinity)
        }
        .searchable(text: $query, prompt: "Olio, frizione, officina…")
        .screen()
        .navigationTitle("Storico")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Menu {
                    Picker("Veicolo", selection: $vehicleFilter) {
                        Text("Tutti i mezzi").tag(UUID?.none)
                        ForEach(garage.vehicles) { Text($0.title).tag(Optional($0.id)) }
                    }
                    Picker("Tipo", selection: $typeFilter) {
                        Text("Tutti i lavori").tag(String?.none)
                        ForEach(Catalog.jobTypes) { Text(LocalizedStringKey($0.name)).tag(Optional($0.key)) }
                    }
                } label: {
                    Image(systemName: vehicleFilter == nil && typeFilter == nil
                          ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill")
                }
                .accessibilityLabel(Text("Filtra"))
            }
            ToolbarItem(placement: .primaryAction) {
                NewForVehicleMenu(title: "Nuovo lavoro") { sheet = .job($0, nil, []) }
            }
        }
        .editors($sheet)
    }
}

/// A "+" that asks which vehicle when there are several.
struct NewForVehicleMenu: View {
    @Environment(Garage.self) private var garage
    let title: String
    let pick: (Vehicle) -> Void

    var body: some View {
        let vehicles = garage.activeVehicles
        if vehicles.count == 1, let only = vehicles.first {
            Button { pick(only) } label: { Image(systemName: "plus") }
                .accessibilityLabel(Text(LocalizedStringKey(title)))
        } else if !vehicles.isEmpty {
            Menu {
                Section(LocalizedStringKey(title)) {
                    ForEach(vehicles) { v in Button(v.title) { pick(v) } }
                }
            } label: { Image(systemName: "plus") }
                .accessibilityLabel(Text(LocalizedStringKey(title)))
        }
    }
}

// MARK: Spese

/// What the vehicles cost: jobs, tax, insurance and the rest, month by month and by kind.
struct SpendingView: View {
    enum Period: String, CaseIterable, Identifiable {
        case months, year, all
        var id: Self { self }
    }

    @Environment(Garage.self) private var garage
    @State private var period = Period.months
    @State private var sheet: EditorSheet?

    /// The costs of the period chosen.
    private func costs(_ all: [Cost], today: String) -> [Cost] {
        switch period {
        case .months:
            let from = Day.add(today, months: -12)
            return all.filter { $0.day > from && $0.day <= today }
        case .year:
            return all.filter { $0.day.hasPrefix(String(today.prefix(4))) }
        case .all:
            return all
        }
    }

    var body: some View {
        let today = Day.key()
        let all = garage.costs()
        let year = String(today.prefix(4))
        let list = costs(all, today: today)
        let sum = Planner.totals(list)
        let maintenance = sum.groups.filter { $0.key == "ordinary" || $0.key == "extraordinary" }.reduce(0) { $0 + $1.amount }
        let months = Planner.monthly(all, today: today)
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Picker("Periodo", selection: $period) {
                    Text("12 mesi").tag(Period.months)
                    Text("Nel \(year)").tag(Period.year)
                    Text("Sempre").tag(Period.all)
                }
                .pickerStyle(.segmented)
                HStack(spacing: 10) {
                    StatTile(value: Format.shortMoney(sum.all), label: String(localized: "in tutto"))
                    StatTile(value: Format.shortMoney(maintenance), label: String(localized: "in manutenzione"))
                    StatTile(value: String(list.count), label: String(localized: "voci"))
                }
                Panel("Mese per mese") {
                    Chart(months) { m in
                        BarMark(x: .value("Mese", monthName(m.key)), y: .value("Euro", m.amount))
                            .foregroundStyle(Theme.accent.gradient)
                            .cornerRadius(4)
                    }
                    .frame(height: 180)
                    Text("Gli ultimi 12 mesi, tutti i mezzi.").font(.caption).foregroundStyle(Theme.sub)
                }
                if !sum.groups.isEmpty {
                    Panel("Per tipo") {
                        let top = sum.groups.first?.amount ?? 1
                        ForEach(sum.groups) { group in
                            AmountBar(label: Catalog.groupName(group.key), amount: group.amount, share: group.amount / max(top, 1))
                        }
                    }
                }
                let vehicles = garage.vehicles.filter { (sum.byVehicle[$0.id] ?? 0) > 0 }
                if vehicles.count > 1 {
                    Panel("Per mezzo") {
                        ForEach(vehicles) { v in
                            let amount = sum.byVehicle[v.id] ?? 0
                            AmountBar(label: v.title, amount: amount, share: amount / max(sum.all, 1))
                        }
                    }
                }
                if list.isEmpty {
                    EmptyNote(symbol: "eurosign", title: "Nessuna spesa",
                              text: "Le spese arrivano dai lavori con il costo, dalle scadenze pagate e da quelle che aggiungi qui.")
                } else {
                    Panel("Tutte le voci") {
                        ForEach(list.prefix(200)) { cost in
                            switch cost.source {
                            case .job(let job):
                                Button { if let v = garage.vehicle(job.vehicle) { sheet = .job(v, job, []) } } label: {
                                    JobRow(job: job, showVehicle: garage.vehicles.count > 1)
                                }
                                .buttonStyle(PressStyle())
                            case .expense(let expense):
                                Button { sheet = .expense(garage.vehicle(expense.vehicle), expense) } label: {
                                    ExpenseRow(expense: expense, showVehicle: garage.vehicles.count > 1)
                                }
                                .buttonStyle(PressStyle())
                            }
                        }
                    }
                }
            }
            .padding(16)
            .frame(maxWidth: 760)
            .frame(maxWidth: .infinity)
        }
        .screen()
        .navigationTitle("Spese")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                NewForVehicleMenu(title: "Nuova spesa") { sheet = .expense($0, nil) }
            }
        }
        .editors($sheet)
    }

    /// "2026-03" → "mar".
    private func monthName(_ month: String) -> String {
        guard let date = Day.date(month + "-01") else { return month }
        return date.formatted(.dateTime.month(.abbreviated))
    }
}

/// A label, a bar as long as its share, the amount.
struct AmountBar: View {
    let label: String
    let amount: Double
    let share: Double

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack {
                Text(LocalizedStringKey(label)).font(.subheadline).foregroundStyle(Theme.text).lineLimit(1)
                Spacer()
                Text(Format.money(amount)).font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(Theme.text)
            }
            Bar(value: max(0.03, share))
        }
    }
}
