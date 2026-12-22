import SwiftUI

/// What a screen opens on top of itself: an editor, a payment.
enum EditorSheet: Identifiable {
    case vehicle(Vehicle?)
    case km(Vehicle)
    /// A job: new (with the items already ticked) or to change.
    case job(Vehicle, Job?, [String])
    case task(Vehicle, PlanItem?)
    case deadline(Vehicle, Deadline?)
    case pay(Deadline)
    case expense(Vehicle?, Expense?)

    var id: String {
        switch self {
        case .vehicle(let v): "vehicle-\(v?.id.uuidString ?? "new")"
        case .km(let v): "km-\(v.id)"
        case .job(_, let j, let items): "job-\(j?.id.uuidString ?? items.joined())"
        case .task(_, let t): "task-\(t?.id.uuidString ?? "new")"
        case .deadline(_, let d): "deadline-\(d?.id.uuidString ?? "new")"
        case .pay(let d): "pay-\(d.id)"
        case .expense(_, let e): "expense-\(e?.id.uuidString ?? "new")"
        }
    }
}

extension View {
    /// Opens the editor asked for.
    func editors(_ sheet: Binding<EditorSheet?>) -> some View {
        self.sheet(item: sheet) { which in
            switch which {
            case .vehicle(let v): VehicleEditor(vehicle: v)
            case .km(let v): KmEditor(vehicle: v)
            case .job(let v, let j, let items): JobEditor(vehicle: v, job: j, preset: items)
            case .task(let v, let t): TaskEditor(vehicle: v, task: t)
            case .deadline(let v, let d): DeadlineEditor(vehicle: v, deadline: d)
            case .pay(let d): PayView(deadline: d)
            case .expense(let v, let e): ExpenseEditor(vehicle: v, expense: e)
            }
        }
    }
}

/// A vehicle: what is next, its plan, its deadlines, its sheet, its history and what it costs.
struct VehicleView: View {
    @Environment(Garage.self) private var garage
    let id: UUID
    @State private var sheet: EditorSheet?

    var body: some View {
        Group {
            if let v = garage.vehicle(id) {
                content(v)
            } else {
                EmptyNote(symbol: "car.side", title: "Veicolo tolto", text: "Questo veicolo non c'è più nel garage.")
                    .frame(maxHeight: .infinity)
                    .screen()
            }
        }
        .editors($sheet)
    }

    private func content(_ v: Vehicle) -> some View {
        let jobs = garage.jobs(of: v)
        return ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header(v, jobs: jobs)
                if let next = garage.headline(of: v) { HeroCard(entry: next) { sheet = .job(v, nil, $0) } }
                planPanel(v)
                deadlinesPanel(v)
                SpecsPanel(vehicle: v)
                historyPanel(v, jobs: jobs)
                spendingPanel(v)
                dataPanel(v)
            }
            .padding(16)
            .frame(maxWidth: 760)
            .frame(maxWidth: .infinity)
        }
        .screen()
        .navigationTitle(v.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button { sheet = .job(v, nil, []) } label: { Label("Nuovo lavoro", systemImage: "wrench.and.screwdriver") }
                    Button { sheet = .km(v) } label: { Label("Aggiorna i km", systemImage: "gauge.with.dots.needle.67percent") }
                    Button { sheet = .deadline(v, nil) } label: { Label("Nuova scadenza", systemImage: "calendar.badge.plus") }
                    Button { sheet = .expense(v, nil) } label: { Label("Nuova spesa", systemImage: "eurosign") }
                    Button { sheet = .task(v, nil) } label: { Label("Nuova voce del piano", systemImage: "list.bullet.rectangle") }
                    Divider()
                    Button { sheet = .vehicle(v) } label: { Label("Modifica il veicolo", systemImage: "pencil") }
                } label: {
                    Image(systemName: "plus.circle")
                }
                .accessibilityLabel(Text("Aggiungi"))
            }
        }
    }

    // MARK: Header

    private func header(_ v: Vehicle, jobs: [Job]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            VehiclePicture(vehicle: v, height: 190)
            VStack(alignment: .leading, spacing: 6) {
                Text(v.title).font(.display(.title2)).hero().foregroundStyle(Theme.text)
                let line = [v.line, Catalog.fuelName(v.fuel)].filter { !$0.isEmpty }.joined(separator: " · ")
                if !line.isEmpty { Text(line).prose().font(.subheadline).foregroundStyle(Theme.sub) }
                HStack(spacing: 8) {
                    if !v.plate.isEmpty { PlateView(plate: v.plate, big: true) }
                    if v.archived { Text("Venduto").font(.caption.weight(.semibold)).foregroundStyle(Theme.sub) }
                }
            }
            HStack(spacing: 10) {
                StatTile(value: Format.km(garage.km(of: v)),
                         label: garage.kmDay(of: v).map { String(localized: "al \(Day.text($0))") } ?? String(localized: "km"))
                if let rate = garage.rate(of: v) {
                    StatTile(value: Format.km(Int((rate * 365).rounded())), label: String(localized: "all'anno, di solito"))
                }
                StatTile(value: String(jobs.count), label: jobs.count == 1 ? String(localized: "lavoro") : String(localized: "lavori"))
            }
            HStack(spacing: 10) {
                Button { sheet = .km(v) } label: { Label("Aggiorna i km", systemImage: "gauge.with.dots.needle.67percent") }
                    .buttonStyle(PrimaryButtonStyle())
                Button { sheet = .job(v, nil, []) } label: { Label("Nuovo lavoro", systemImage: "wrench.and.screwdriver") }
                    .buttonStyle(SecondaryButtonStyle())
            }
        }
    }

    // MARK: Plan

    private func planPanel(_ v: Vehicle) -> some View {
        let plan = garage.planStates(of: v)
        let assumed = plan.contains { $0.state.last?.assumed == true }
        return Panel("Piano di manutenzione", trailing: AnyView(
            Button { sheet = .task(v, nil) } label: { Label("Voce", systemImage: "plus") }
                .font(.caption.weight(.semibold))
        )) {
            if plan.isEmpty {
                Text("Nessuna voce. Con «Piano tipico» metto quelle di solito previste per questo tipo di veicolo: poi controllale col libretto.").prose()
                    .font(.footnote).foregroundStyle(Theme.sub)
                Button { garage.addTypicalPlan(to: v) } label: { Label("Piano tipico", systemImage: "list.bullet.clipboard") }
                    .buttonStyle(SecondaryButtonStyle())
            }
            ForEach(plan) { entry in
                PlanRow(task: entry.task, state: entry.state,
                        open: { sheet = .task(v, entry.task) },
                        done: { sheet = .job(v, nil, [Planner.taskKey(entry.task)]) })
                if entry.task.id != plan.last?.task.id { Divider().overlay(Theme.line) }
            }
            if assumed {
                Text("Le voci senza un lavoro nello storico partono da quando hai aggiunto il veicolo. Aggiungi i vecchi tagliandi nello storico, o scrivi in ogni voce quando l'hai fatta l'ultima volta.").prose()
                    .font(.caption).foregroundStyle(Theme.sub)
            }
        }
    }

    // MARK: Deadlines

    private func deadlinesPanel(_ v: Vehicle) -> some View {
        let list = garage.deadlineStates(of: v)
        return Panel("Scadenze", trailing: AnyView(
            Button { sheet = .deadline(v, nil) } label: { Label("Scadenza", systemImage: "plus") }
                .font(.caption.weight(.semibold))
        )) {
            if list.isEmpty {
                Text("Nessuna scadenza: aggiungi revisione, bollo e assicurazione per ricevere un promemoria.").prose()
                    .font(.footnote).foregroundStyle(Theme.sub)
            }
            ForEach(list) { entry in
                DeadlineRow(deadline: entry.deadline, state: entry.state,
                            open: { sheet = .deadline(v, entry.deadline) },
                            pay: { sheet = .pay(entry.deadline) })
                if entry.deadline.id != list.last?.deadline.id { Divider().overlay(Theme.line) }
            }
        }
    }

    // MARK: History

    private func historyPanel(_ v: Vehicle, jobs: [Job]) -> some View {
        Panel("Storico dei lavori", trailing: AnyView(
            Button { sheet = .job(v, nil, []) } label: { Label("Lavoro", systemImage: "plus") }
                .font(.caption.weight(.semibold))
        )) {
            if jobs.isEmpty {
                Text("Tagliandi, sostituzioni e riparazioni, con foto e fatture. Aggiungi anche quelli vecchi: il piano conta da lì.").prose()
                    .font(.footnote).foregroundStyle(Theme.sub)
            }
            ForEach(jobs) { job in
                Button { sheet = .job(v, job, []) } label: { JobRow(job: job) }
                    .buttonStyle(PressStyle())
            }
        }
    }

    // MARK: Spending

    private func spendingPanel(_ v: Vehicle) -> some View {
        let list = garage.costs(of: v)
        let year = String(Day.key().prefix(4))
        let thisYear = Planner.totals(list.filter { $0.day.hasPrefix(year) }).all
        let all = Planner.totals(list).all
        let perKm = Planner.costPerKm(list, rate: garage.rate(of: v))
        let expenses = garage.expenses(of: v)
        return Panel("Spese", trailing: AnyView(
            Button { sheet = .expense(v, nil) } label: { Label("Spesa", systemImage: "plus") }
                .font(.caption.weight(.semibold))
        )) {
            HStack(spacing: 10) {
                StatTile(value: Format.shortMoney(thisYear), label: String(localized: "nel \(year)"))
                StatTile(value: Format.shortMoney(all), label: String(localized: "in tutto"))
                if let perKm { StatTile(value: String(format: "%.2f €", perKm).replacingOccurrences(of: ".", with: ","), label: String(localized: "al km, nell'ultimo anno")) }
            }
            ForEach(expenses.prefix(8)) { expense in
                Button { sheet = .expense(v, expense) } label: { ExpenseRow(expense: expense) }
                    .buttonStyle(PressStyle())
            }
            if expenses.count > 8 {
                Text("Le altre sono nella scheda Spese.").font(.caption).foregroundStyle(Theme.sub)
            }
        }
    }

    // MARK: Data

    private func dataPanel(_ v: Vehicle) -> some View {
        let readings = garage.readings(of: v)
        return Panel("Dati e note", trailing: AnyView(
            Button { sheet = .vehicle(v) } label: { Label("Modifica", systemImage: "pencil") }
                .font(.caption.weight(.semibold))
        )) {
            if !v.plate.isEmpty { InfoRow("Targa", v.plate.uppercased()) }
            if !v.vin.isEmpty { InfoRow("Telaio", v.vin) }
            if let registered = v.registered { InfoRow("Immatricolazione", Day.text(registered)) }
            if let start = v.startDay {
                InfoRow("Nel garage dal", [Day.text(start), v.startKm.map { Format.km($0) }].compactMap { $0 }.joined(separator: " · "))
            }
            if !v.notes.isEmpty {
                Text(v.notes).prose().font(.subheadline).foregroundStyle(Theme.text).textSelection(.enabled)
            }
            if !readings.isEmpty {
                Text("Letture dei km").font(.caption.weight(.semibold)).foregroundStyle(Theme.sub).padding(.top, 4)
                ForEach(readings.prefix(6)) { reading in
                    InfoRow(Day.text(reading.day), Format.km(reading.km))
                        .contextMenu {
                            Button(role: .destructive) { garage.delete(reading) } label: { Label("Togli la lettura", systemImage: "trash") }
                        }
                }
            }
        }
    }
}

// MARK: Rows

/// The next thing to do on a vehicle, big: the limit that comes first (the km, or the date when it
/// has passed or comes sooner).
struct HeroCard: View {
    let entry: AgendaEntry
    var done: ([String]) -> Void

    var body: some View {
        if case .task(let task, let s) = entry.what {
            let byTime = Self.byTime(s)
            let name = Planner.taskName(task)
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("Prossimo intervento").font(.caption.weight(.semibold)).foregroundStyle(Theme.sub)
                    Spacer()
                    StatusPill(status: s.status)
                }
                Text(big(s, byTime: byTime)).font(.display(.largeTitle)).monospacedDigit().foregroundStyle(Theme.text)
                    .lineLimit(1).minimumScaleFactor(0.5)
                Text(caption(s, byTime: byTime, name: name)).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text)
                Text(detail(s, byTime: byTime)).font(.caption).foregroundStyle(Theme.sub)
                if let used = s.used { Bar(value: used, color: Theme.color(s.status)) }
                Button { done([Planner.taskKey(task)]) } label: { Label("Segna come fatto", systemImage: "checkmark") }
                    .buttonStyle(PrimaryButtonStyle())
                    .padding(.top, 4)
            }
            .padding(18)
            .background(glow(s.status), in: Theme.round)
            .overlay(Theme.round.strokeBorder(edge(s.status), lineWidth: 1))
        }
    }

    /// The card in the color of how near it is, fading into the panel; plain when all is well.
    private func glow(_ status: Status) -> LinearGradient {
        let top: Color = status == .ok ? Theme.panel : Theme.color(status).opacity(0.16)
        return LinearGradient(colors: [top, Theme.panel], startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    private func edge(_ status: Status) -> Color {
        status == .ok ? Theme.accent.opacity(0.45) : Theme.color(status).opacity(0.5)
    }

    /// Whether the date tells it better than the km: no km to count, the time is up (and the km are
    /// not), or the date comes before the day the km will be reached.
    static func byTime(_ s: TaskState) -> Bool {
        guard let kmLeft = s.kmLeft else { return true }
        if let days = s.daysLeft, days < 0, kmLeft > 0 { return true }
        if let due = s.dueDay, let predicted = s.predicted, due < predicted, kmLeft > 0 { return true }
        return false
    }

    private func big(_ s: TaskState, byTime: Bool) -> String {
        if byTime, let days = s.daysLeft {
            if days < 0 { return String(localized: "Scaduto da \(Day.relative(days).replacingOccurrences(of: " fa", with: ""))") }
            if days <= 1 { return Day.relative(days).capitalized }
            return Day.relative(days).replacingOccurrences(of: "tra ", with: "")
        }
        if let kmLeft = s.kmLeft { return Format.km(abs(kmLeft)) }
        return "—"
    }

    private func caption(_ s: TaskState, byTime: Bool, name: String) -> String {
        if byTime, let days = s.daysLeft {
            return days < 0 ? String(localized: "\(name): è passato il tempo") : String(localized: "al prossimo: \(name.lowercased())")
        }
        if let kmLeft = s.kmLeft {
            return kmLeft > 0 ? String(localized: "al prossimo: \(name.lowercased())") : String(localized: "oltre il limite: \(name.lowercased())")
        }
        return name
    }

    private func detail(_ s: TaskState, byTime: Bool) -> String {
        var parts: [String] = []
        if let dueKm = s.dueKm {
            if byTime, let kmLeft = s.kmLeft, kmLeft > 0 {
                parts.append(String(localized: "a \(Format.km(dueKm)) (mancano \(Format.km(kmLeft)))"))
            } else {
                parts.append(String(localized: "a \(Format.km(dueKm))"))
            }
        }
        if let dueDay = s.dueDay {
            parts.append((s.daysLeft ?? 0) < 0 ? String(localized: "era entro il \(Day.text(dueDay))") : String(localized: "entro il \(Day.text(dueDay))"))
        } else if let predicted = s.predicted {
            parts.append(String(localized: "verso il \(Day.text(predicted))"))
        }
        return parts.joined(separator: " · ")
    }
}

/// An entry of the plan: how often, the last time, when next, and a button to say it is done.
struct PlanRow: View {
    let task: PlanItem
    let state: TaskState
    var open: () -> Void
    var done: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(Planner.taskName(task)).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text)
                        Spacer()
                        StatusPill(status: state.status)
                    }
                    Text(TaskText.every(task)).font(.caption).foregroundStyle(Theme.sub)
                    Text(TaskText.last(state)).font(.caption).foregroundStyle(Theme.sub)
                    if state.status != .unknown && state.status != .paused {
                        Text(TaskText.due(state)).font(.caption.weight(.semibold)).foregroundStyle(Theme.color(state.status))
                    }
                    if let used = state.used { Bar(value: used, color: Theme.color(state.status)) }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Button(action: done) {
                Image(systemName: "checkmark").font(.footnote.weight(.bold)).foregroundStyle(Theme.accent)
                    .frame(width: 34, height: 34).iconBox()
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text("\(Planner.taskName(task)): fatto adesso"))
        }
    }
}

struct DeadlineRow: View {
    let deadline: Deadline
    let state: DeadlineState
    var open: () -> Void
    var pay: () -> Void

    /// "ogni 12 mesi · 412,30 €".
    private var every: String {
        var parts: [String] = []
        if let months = deadline.everyMonths { parts.append(String(localized: "ogni \(months) mesi")) }
        if let amount = deadline.amount { parts.append(Format.money(amount)) }
        return parts.joined(separator: " · ")
    }

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(Planner.deadlineName(deadline)).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text)
                        Spacer()
                        StatusPill(status: state.status)
                    }
                    if deadline.done {
                        Text("Fatta").font(.caption).foregroundStyle(Theme.sub)
                    } else if let due = deadline.due {
                        Text("Scade il \(Day.text(due)) · \(Day.relative(state.daysLeft))").font(.caption).foregroundStyle(Theme.sub)
                    }
                    if !every.isEmpty { Text(every).font(.caption).foregroundStyle(Theme.sub) }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if !deadline.done {
                Button(action: pay) {
                    Text(deadline.kind == "inspection" || deadline.kind.hasPrefix("tyres") ? "Fatta" : "Pagata")
                        .font(.caption.weight(.semibold))
                }
                .buttonStyle(SecondaryButtonStyle())
            }
        }
    }
}

/// A job of the history: when, what, where, how much, with photos and invoices.
struct JobRow: View {
    @Environment(Garage.self) private var garage
    let job: Job
    var showVehicle = false

    /// The names of the items done, the user's own entries included.
    private var names: [String] {
        job.items.map { key -> String in
            if let name = Catalog.itemName(key) { return name }
            if let task = garage.tasks.first(where: { $0.id.uuidString == key.uppercased() }) { return Planner.taskName(task) }
            return String(localized: "Voce tolta")
        }
    }

    private func title(_ names: [String]) -> String {
        if !job.title.trimmingCharacters(in: .whitespaces).isEmpty { return job.title }
        let first = names.prefix(3).joined(separator: ", ")
        return first.isEmpty ? String(localized: "Lavoro") : first
    }

    private func detail(_ names: [String]) -> String {
        var parts: [String] = []
        if showVehicle, let v = garage.vehicle(job.vehicle) { parts.append(v.title) }
        if !job.shop.isEmpty {
            parts.append(job.shop)
        } else if job.diy {
            parts.append(String(localized: "Fatto da me"))
        }
        if names.count > 3 || !job.title.isEmpty, !names.isEmpty { parts.append(names.joined(separator: ", ")) }
        return parts.joined(separator: " · ")
    }

    var body: some View {
        let itemNames = names
        let heading = title(itemNames)
        let line = detail(itemNames)
        let photos = job.files.filter { !$0.isPDF }.count
        let pdfs = job.files.filter(\.isPDF).count
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(Day.text(job.day)).font(.caption.weight(.bold)).foregroundStyle(Theme.text)
                if let km = job.km { Text(Format.km(km)).font(.caption2).monospacedDigit().foregroundStyle(Theme.sub) }
            }
            .frame(width: 92, alignment: .leading)
            VStack(alignment: .leading, spacing: 4) {
                Text(heading).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text).multilineTextAlignment(.leading)
                if !line.isEmpty { Text(line).prose().font(.caption).foregroundStyle(Theme.sub).multilineTextAlignment(.leading) }
                HStack(spacing: 6) {
                    let kindColor = job.type == "extraordinary" ? Theme.warn : Theme.accent
                    Text(Catalog.jobTypeName(job.type)).font(.caption2.weight(.semibold))
                        .padding(.horizontal, 7).padding(.vertical, 2)
                        .foregroundStyle(kindColor)
                        .background(kindColor.opacity(0.14), in: Capsule())
                    if photos > 0 { Label("\(photos)", systemImage: "photo").font(.caption2).foregroundStyle(Theme.sub) }
                    if pdfs > 0 { Label("\(pdfs)", systemImage: "doc.text").font(.caption2).foregroundStyle(Theme.sub) }
                }
            }
            Spacer(minLength: 4)
            if let cost = job.cost { Text(Format.money(cost)).font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(Theme.text) }
        }
        .padding(12)
        .background(Theme.deep, in: Theme.roundSmall)
        .contentShape(Rectangle())
    }
}

struct ExpenseRow: View {
    @Environment(Garage.self) private var garage
    let expense: Expense
    var showVehicle = false

    private var detail: String {
        var parts: [String] = []
        if showVehicle, let v = garage.vehicle(expense.vehicle) { parts.append(v.title) }
        if !expense.note.isEmpty { parts.append(expense.note) }
        return parts.joined(separator: " · ")
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text(Day.text(expense.day)).font(.caption.weight(.bold)).foregroundStyle(Theme.text)
                .frame(width: 92, alignment: .leading)
            VStack(alignment: .leading, spacing: 3) {
                Text(Catalog.categoryName(expense.category)).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text)
                if !detail.isEmpty { Text(detail).prose().font(.caption).foregroundStyle(Theme.sub).multilineTextAlignment(.leading) }
                if !expense.files.isEmpty { Label("\(expense.files.count)", systemImage: "paperclip").font(.caption2).foregroundStyle(Theme.sub) }
            }
            Spacer(minLength: 4)
            Text(Format.money(expense.amount)).font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(Theme.text)
        }
        .padding(12)
        .background(Theme.deep, in: Theme.roundSmall)
        .contentShape(Rectangle())
    }
}
