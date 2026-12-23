import QuickLook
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
    /// A new paper of the vehicle.
    case document(Vehicle)

    var id: String {
        switch self {
        case .vehicle(let v): "vehicle-\(v?.id.uuidString ?? "new")"
        case .km(let v): "km-\(v.id)"
        case .job(_, let j, let items): "job-\(j?.id.uuidString ?? items.joined())"
        case .task(_, let t): "task-\(t?.id.uuidString ?? "new")"
        case .deadline(_, let d): "deadline-\(d?.id.uuidString ?? "new")"
        case .pay(let d): "pay-\(d.id)"
        case .expense(_, let e): "expense-\(e?.id.uuidString ?? "new")"
        case .document(let v): "document-\(v.id)"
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
            case .document(let v): DocumentEditor(vehicle: v)
            }
        }
    }
}

/// A vehicle: its photo behind, and on a sheet of glass that slides over it the instrument of the
/// next service, its deadlines, its plan, its papers, its sheet, its history and what it costs.
struct VehicleView: View {
    @Environment(Garage.self) private var garage
    @Environment(SyncService.self) private var sync
    let id: UUID
    @State private var sheet: EditorSheet?
    @State private var photoSource: AttachSource?
    /// The pictures of the model on Wikipedia are shown.
    @State private var wiki = false
    /// A paper opened full screen.
    @State private var preview: URL?
    /// The paper asked to be taken away.
    @State private var removing: FileRef?
    /// The editor of a README picture was opened.
    @State private var demoShown = false

    /// How much of the sheet lies over the photo.
    private let lap: CGFloat = 34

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
        return GeometryReader { geo in
            // The photo starts at the very top of the screen, behind the bar.
            let top = geo.safeAreaInsets.top
            let photo = min(max((geo.size.height + top) * 0.48, 300), 560)
            ZStack(alignment: .top) {
                VehiclePicture(vehicle: v)
                    .frame(width: geo.size.width, height: photo)
                    .overlay(alignment: .top) {
                        // What the bar's buttons are read on.
                        LinearGradient(colors: [(Theme.isDark ? Color.black : Color.white).opacity(0.55), .clear], startPoint: .top, endPoint: .bottom)
                            .frame(height: 140)
                    }
                    .overlay(alignment: .bottom) {
                        LinearGradient(colors: [.clear, Theme.bg], startPoint: .top, endPoint: .bottom).frame(height: 90)
                    }
                    .offset(y: -top)
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(spacing: 0) {
                            Color.clear.frame(height: max(0, photo - top - lap))
                                .overlay(alignment: .bottomLeading) { credit(v).padding(.leading, 18).padding(.bottom, 8) }
                            glassSheet(v, jobs: jobs)
                                .frame(maxWidth: 820)
                                .frame(minHeight: max(0, geo.size.height - photo + top + lap), alignment: .top)
                                .glass(UnevenRoundedRectangle(topLeadingRadius: 34, topTrailingRadius: 34, style: .continuous))
                                .frame(maxWidth: .infinity)
                        }
                    }
                    .task {
                        // A README picture of a part further down, or of an editor.
                        guard Demo.isOn, !demoShown else { return }
                        demoShown = true
                        if let part = Demo.part {
                            try? await Task.sleep(for: .milliseconds(500))
                            proxy.scrollTo(part, anchor: .top)
                        }
                        if let demo = Demo.sheet(v) { sheet = demo }
                    }
                }
            }
        }
        .background(Theme.bg.ignoresSafeArea())
        .navigationTitle(v.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // The name is on the sheet: the bar stays clear over the photo.
            ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) }
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    AttachButtons(source: $photoSource, photosOnly: true)
                    if sync.isOn {
                        Button { wiki = true } label: { Label("Cerca su Wikipedia", systemImage: "globe") }
                    }
                    if v.photo != nil {
                        Divider()
                        Button(role: .destructive) { setPhoto(v, nil) } label: { Label("Togli la foto", systemImage: "trash") }
                    }
                } label: {
                    Image(systemName: "camera")
                }
                .accessibilityLabel(Text("Foto del veicolo"))
            }
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button { sheet = .job(v, nil, []) } label: { Label("Nuovo lavoro", systemImage: "wrench.and.screwdriver") }
                    Button { sheet = .km(v) } label: { Label("Aggiorna i km", systemImage: "gauge.with.dots.needle.67percent") }
                    Button { sheet = .deadline(v, nil) } label: { Label("Nuova scadenza", systemImage: "calendar.badge.plus") }
                    Button { sheet = .expense(v, nil) } label: { Label("Nuova spesa", systemImage: "eurosign") }
                    Button { sheet = .task(v, nil) } label: { Label("Nuova voce del piano", systemImage: "list.bullet.rectangle") }
                    Button { sheet = .document(v) } label: { Label("Nuovo documento", systemImage: "doc.badge.plus") }
                    Divider()
                    Button { sheet = .vehicle(v) } label: { Label("Modifica il veicolo", systemImage: "pencil") }
                } label: {
                    Image(systemName: "plus")
                }
                .accessibilityLabel(Text("Aggiungi"))
            }
        }
        .attachSource($photoSource, multiple: false) { files in
            if let photo = files.first, let now = garage.vehicle(id) { setPhoto(now, photo) }
        }
        .sheet(isPresented: $wiki) {
            WikiPhotoSheet(vehicle: v) { photo, credit, page in
                if let now = garage.vehicle(id) { setPhoto(now, photo, credit: credit, source: page) }
            }
        }
        .quickLookPreview($preview)
        .confirmationDialog("Togliere questo documento?", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
                            titleVisibility: .visible) {
            Button("Togli il documento", role: .destructive) {
                if let file = removing, var now = garage.vehicle(id) {
                    now.documents.removeAll { $0.id == file.id }
                    garage.save(now)
                }
                removing = nil
            }
        } message: {
            Text("Viene tolto anche dal server e dagli altri dispositivi.")
        }
    }

    /// The photo of the vehicle: yours, one from Wikipedia with its credit, or none (the drawing).
    private func setPhoto(_ v: Vehicle, _ photo: FileRef?, credit: String? = nil, source: String? = nil) {
        var changed = v
        changed.photo = photo
        changed.photoCredit = photo == nil ? nil : credit
        changed.photoSource = photo == nil ? nil : source
        garage.save(changed)
    }

    /// Who took the photo, when it comes from Wikipedia: a link to its page there.
    @ViewBuilder private func credit(_ v: Vehicle) -> some View {
        if v.photo != nil, let credit = v.photoCredit, !credit.isEmpty {
            let line = Text(credit).font(.caption2).foregroundStyle(.white.opacity(0.85))
                .shadow(color: .black.opacity(0.9), radius: 2, x: 0, y: 1).lineLimit(1)
            if let page = v.photoSource, let url = URL(string: page) {
                Link(destination: url) { line }
            } else {
                line
            }
        }
    }

    // MARK: The sheet

    private func glassSheet(_ v: Vehicle, jobs: [Job]) -> some View {
        let next = garage.headline(of: v)
        let open = garage.deadlineStates(of: v).filter { !$0.deadline.done }
        let line = [v.detail, Catalog.fuelName(v.fuel), Format.km(garage.km(of: v))].filter { !$0.isEmpty && $0 != "—" }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .center, spacing: 12) {
                    Text(v.title).font(.system(size: 34, weight: .heavy)).tracking(-0.8).foregroundStyle(Theme.text)
                        .lineLimit(2).minimumScaleFactor(0.7)
                        .accessibilityAddTraits(.isHeader)
                    Spacer(minLength: 0)
                    if !v.plate.isEmpty { PlateView(plate: v.plate, big: true) }
                }
                HStack(spacing: 8) {
                    if !line.isEmpty { Text(line).font(.subheadline).foregroundStyle(Theme.sub) }
                    if v.archived {
                        Text("Venduto").font(.caption2.weight(.semibold)).foregroundStyle(Theme.sub)
                            .padding(.horizontal, 8).padding(.vertical, 3).background(Theme.track, in: Capsule())
                    }
                }
            }
            .padding(.horizontal, 4)
            VStack(spacing: 10) {
                GaugeCard(entry: next, addPlan: { garage.addTypicalPlan(to: v) }, done: { sheet = .job(v, nil, $0) })
                if !open.isEmpty {
                    HStack(spacing: 8) {
                        ForEach(open.prefix(3)) { entry in
                            Button { sheet = .deadline(v, entry.deadline) } label: { DeadlineTile(deadline: entry.deadline, state: entry.state) }
                                .buttonStyle(PressStyle())
                        }
                    }
                }
                HStack(spacing: 10) {
                    Button { sheet = .km(v) } label: { Label("Aggiorna i km", systemImage: "gauge.with.dots.needle.67percent") }
                        .buttonStyle(PrimaryButtonStyle())
                    Button { sheet = .job(v, nil, []) } label: { Label("Nuovo lavoro", systemImage: "wrench.and.screwdriver") }
                        .buttonStyle(SecondaryButtonStyle(wide: true))
                }
            }
            planPanel(v).id("plan")
            deadlinesPanel(v).id("deadlines")
            documentsPanel(v).id("documents")
            SpecsPanel(vehicle: v).id("specs")
            historyPanel(v, jobs: jobs).id("history")
            spendingPanel(v).id("spending")
            dataPanel(v).id("data")
        }
        .padding(.horizontal, 16)
        .padding(.top, 24)
        .padding(.bottom, 44)
    }

    /// The round plus of a section.
    private func plus(_ label: String, _ action: @escaping () -> Void) -> AnyView {
        AnyView(RoundButton(symbol: "plus", label: label, size: 34, action: action))
    }

    // MARK: Plan

    private func planPanel(_ v: Vehicle) -> some View {
        let plan = garage.planStates(of: v)
        let assumed = plan.contains { $0.state.last?.assumed == true }
        return Panel("Piano di manutenzione", trailing: plus(String(localized: "Aggiungi una voce")) { sheet = .task(v, nil) }, onGlass: true) {
            if plan.isEmpty {
                Text("Nessuna voce. Con «Piano tipico» metto quelle di solito previste per questo tipo di veicolo, con i loro intervalli: poi controllale col libretto e cambiale come vuoi.")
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
                Text("Le voci senza un lavoro nello storico partono da quando hai aggiunto il veicolo. Aggiungi i vecchi tagliandi nello storico, o scrivi in ogni voce quando l'hai fatta l'ultima volta.")
                    .font(.caption).foregroundStyle(Theme.sub)
            }
        }
    }

    // MARK: Deadlines

    private func deadlinesPanel(_ v: Vehicle) -> some View {
        let list = garage.deadlineStates(of: v)
        return Panel("Scadenze", trailing: plus(String(localized: "Aggiungi una scadenza")) { sheet = .deadline(v, nil) }, onGlass: true) {
            if list.isEmpty {
                Text("Nessuna scadenza: aggiungi revisione, bollo e assicurazione per ricevere un promemoria.")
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

    // MARK: Papers

    private func documentsPanel(_ v: Vehicle) -> some View {
        Panel("Documenti", trailing: plus(String(localized: "Aggiungi un documento")) { sheet = .document(v) }, onGlass: true) {
            if v.documents.isEmpty {
                Button { sheet = .document(v) } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "text.book.closed").font(.body.weight(.semibold)).foregroundStyle(Theme.text)
                            .frame(width: 46, height: 46)
                            .background(Theme.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Aggiungi il libretto").font(.body.weight(.semibold)).foregroundStyle(Theme.text)
                            Text("Una foto o un PDF: lo ritrovi qui quando serve.").font(.footnote).foregroundStyle(Theme.sub)
                                .multilineTextAlignment(.leading)
                        }
                        Spacer(minLength: 0)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            ForEach(v.documents) { file in
                let here = garage.hasFile(file.fileName)
                HStack(spacing: 12) {
                    Button {
                        if here {
                            preview = garage.url(of: file)
                        } else {
                            Task { await sync.sync() }
                        }
                    } label: {
                        HStack(spacing: 12) {
                            DocumentThumb(file: file)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(Catalog.documentName(file)).font(.body.weight(.semibold)).foregroundStyle(Theme.text)
                                    .multilineTextAlignment(.leading)
                                Text(here ? (file.isPDF ? (file.name ?? "PDF") : String(localized: "Foto")) : String(localized: "Sul server: tocca per scaricarlo"))
                                    .font(.footnote).foregroundStyle(Theme.sub).lineLimit(1)
                            }
                            Spacer(minLength: 0)
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    RoundButton(symbol: "xmark", label: String(localized: "Togli \(Catalog.documentName(file))"), size: 34) { removing = file }
                }
                if file.id != v.documents.last?.id { Divider().overlay(Theme.line) }
            }
        }
    }

    // MARK: History

    private func historyPanel(_ v: Vehicle, jobs: [Job]) -> some View {
        Panel("Storico dei lavori", trailing: plus(String(localized: "Aggiungi un lavoro")) { sheet = .job(v, nil, []) }, onGlass: true) {
            if jobs.isEmpty {
                Text("Tagliandi, sostituzioni e riparazioni, con foto e fatture. Aggiungi anche quelli vecchi: il piano conta da lì.")
                    .font(.footnote).foregroundStyle(Theme.sub)
            }
            ForEach(jobs) { job in
                Button { sheet = .job(v, job, []) } label: { JobRow(job: job) }
                    .buttonStyle(PressStyle())
                if job.id != jobs.last?.id { Divider().overlay(Theme.line) }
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
        let expenses = Array(garage.expenses(of: v).prefix(8))
        let more = garage.expenses(of: v).count > 8
        return Panel("Spese", trailing: plus(String(localized: "Aggiungi una spesa")) { sheet = .expense(v, nil) }, onGlass: true) {
            HStack(spacing: 8) {
                StatTile(value: Format.shortMoney(thisYear), label: String(localized: "nel \(year)"), onGlass: true)
                StatTile(value: Format.shortMoney(all), label: String(localized: "in tutto"), onGlass: true)
                if let perKm {
                    StatTile(value: String(format: "%.2f €", perKm).replacingOccurrences(of: ".", with: ","), label: String(localized: "al km, ultimo anno"), onGlass: true)
                }
            }
            ForEach(expenses) { expense in
                Button { sheet = .expense(v, expense) } label: { ExpenseRow(expense: expense) }
                    .buttonStyle(PressStyle())
                if expense.id != expenses.last?.id { Divider().overlay(Theme.line) }
            }
            if more {
                Text("Le altre sono nella scheda Spese.").font(.caption).foregroundStyle(Theme.sub)
            }
        }
    }

    // MARK: Data

    private func dataPanel(_ v: Vehicle) -> some View {
        let readings = garage.readings(of: v)
        let rate = garage.rate(of: v)
        return Panel("Dati e note", trailing: AnyView(RoundButton(symbol: "pencil", label: String(localized: "Modifica il veicolo"), size: 34) { sheet = .vehicle(v) }),
                     onGlass: true) {
            if !v.plate.isEmpty { InfoRow("Targa", v.plate.uppercased()) }
            if !v.vin.isEmpty { InfoRow("Telaio", v.vin) }
            if let registered = v.registered { InfoRow("Immatricolazione", Day.text(registered)) }
            if let start = v.startDay {
                InfoRow("Nel garage dal", [Day.text(start), v.startKm.map { Format.km($0) }].compactMap { $0 }.joined(separator: " · "))
            }
            if let rate { InfoRow("Di solito", String(localized: "\(Format.km(Int((rate * 365).rounded()))) all'anno")) }
            if !v.notes.isEmpty {
                Text(v.notes).font(.subheadline).foregroundStyle(Theme.text).textSelection(.enabled)
            }
            if !readings.isEmpty {
                Text("Letture dei km").font(.footnote.weight(.semibold)).foregroundStyle(Theme.sub).padding(.top, 4)
                ForEach(readings.prefix(6)) { reading in
                    InfoRow(Day.text(reading.day), Format.km(reading.km))
                        .contextMenu {
                            Button(role: .destructive) { garage.delete(reading) } label: { Label("Togli la lettura", systemImage: "trash") }
                        }
                }
            }
            if v.plate.isEmpty && v.vin.isEmpty && v.registered == nil && v.startDay == nil && v.notes.isEmpty && readings.isEmpty && rate == nil {
                Text("Targa, telaio, immatricolazione e note: aggiungili con la matita.").font(.footnote).foregroundStyle(Theme.sub)
            }
        }
    }
}

// MARK: The instrument card

/// The next service of a vehicle: the dial with its needle, and how far it is in big numbers
/// (the km, or the time when the date comes first or has passed).
struct GaugeCard: View {
    let entry: AgendaEntry?
    var addPlan: () -> Void
    var done: ([String]) -> Void

    var body: some View {
        if let entry, case .task(let task, let s) = entry.what {
            let words = Self.words(task, s)
            HStack(alignment: .center, spacing: 14) {
                if let gauge = DialScale(task: task, state: s) {
                    Dial(gauge: gauge).frame(width: 148)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(words.label).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Text(words.big).font(.din(40, relativeTo: .largeTitle))
                            .foregroundStyle(s.status == .overdue || s.status == .soon ? Theme.ink(s.status) : Theme.text)
                        if !words.unit.isEmpty {
                            Text(words.unit).font(.din(19, relativeTo: .title3)).foregroundStyle(Theme.sub)
                        }
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    if !words.more.isEmpty {
                        Text(words.more).font(.footnote).foregroundStyle(Theme.sub).fixedSize(horizontal: false, vertical: true)
                    }
                    Button { done([Planner.taskKey(task)]) } label: { Label("Segna come fatto", systemImage: "checkmark") }
                        .buttonStyle(SecondaryButtonStyle())
                        .padding(.top, 8)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .card(Theme.veil)
            .accessibilityElement(children: .contain)
        } else {
            VStack(alignment: .leading, spacing: 8) {
                Text("Nessun tagliando in vista").font(.headline).foregroundStyle(Theme.text)
                Text("Aggiungi il piano di manutenzione: lo strumento ti dice quanti km mancano al prossimo.")
                    .font(.footnote).foregroundStyle(Theme.sub)
                Button(action: addPlan) { Text("Aggiungi il piano tipico") }
                    .buttonStyle(SecondaryButtonStyle())
                    .padding(.top, 4)
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .card(Theme.veil)
        }
    }

    /// "Tagliando tra" · "3.200" · "km" · "a 87.410 km · entro il 20 ott 2027".
    static func words(_ task: PlanItem, _ s: TaskState) -> (label: String, big: String, unit: String, more: String) {
        let name = Planner.taskName(task)
        if DialScale.byTime(s), let days = s.daysLeft {
            let late = days < 0
            let label = days == 0 ? String(localized: "\(name) entro") : late ? String(localized: "\(name) in ritardo di") : String(localized: "\(name) tra")
            let amount = days == 0 ? (number: String(localized: "oggi"), unit: "") : TaskText.amount(days)
            var more: [String] = []
            if let dueDay = s.dueDay {
                more.append(late ? String(localized: "era entro il \(Day.text(dueDay))") : String(localized: "entro il \(Day.text(dueDay))"))
            }
            if let kmLeft = s.kmLeft, kmLeft > 0 { more.append(String(localized: "mancano \(Format.km(kmLeft))")) }
            return (label, amount.number, amount.unit, more.joined(separator: " · "))
        }
        guard let kmLeft = s.kmLeft else { return (name, "—", "", "") }
        var more: [String] = []
        if let dueKm = s.dueKm { more.append(String(localized: "a \(Format.km(dueKm))")) }
        if let dueDay = s.dueDay {
            more.append(String(localized: "entro il \(Day.text(dueDay))"))
        } else if let predicted = s.predicted, let date = Day.date(predicted) {
            more.append(String(localized: "verso \(date.formatted(.dateTime.month(.wide).year()))"))
        }
        let label = kmLeft <= 0 ? String(localized: "\(name) in ritardo di") : String(localized: "\(name) tra")
        return (label, Format.grouped(abs(kmLeft)), "km", more.joined(separator: " · "))
    }
}

/// A deadline as a small tile: a lit dot, its name, how far it is.
struct DeadlineTile: View {
    let deadline: Deadline
    let state: DeadlineState

    private var value: String {
        guard let days = state.daysLeft else { return "—" }
        let text = Day.relative(days)
        return days > 1 && text.hasPrefix("tra ") ? String(text.dropFirst(4)) : text
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                StatusDot(color: Theme.color(state.status))
                Text(Planner.deadlineName(deadline)).font(.caption).foregroundStyle(Theme.sub).lineLimit(1)
            }
            Text(value).font(.din(17, relativeTo: .headline)).foregroundStyle(Theme.text).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(Theme.veil, in: Theme.roundSmall)
        .contentShape(Theme.roundSmall)
        .accessibilityElement(children: .combine)
    }
}

// MARK: Rows

/// An entry of the plan: the ring of how much of its interval is gone, how often, when next, and a
/// button to say it is done.
struct PlanRow: View {
    let task: PlanItem
    let state: TaskState
    var open: () -> Void
    var done: () -> Void

    var body: some View {
        let every = TaskText.every(task)
        HStack(spacing: 12) {
            Button(action: open) {
                HStack(spacing: 12) {
                    Ring(used: state.used, status: state.status)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Planner.taskName(task)).font(.body.weight(.semibold)).foregroundStyle(Theme.text).multilineTextAlignment(.leading)
                        if !every.isEmpty { Text(every).font(.caption).foregroundStyle(Theme.sub) }
                        Text(TaskText.line(task, state)).font(.footnote).foregroundStyle(Theme.ink(state.status)).multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            RoundButton(symbol: "checkmark", label: String(localized: "\(Planner.taskName(task)): fatto adesso"), size: 34, action: done)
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
        var parts: [String] = [deadline.everyMonths.map { String(localized: "ogni \($0) mesi") } ?? String(localized: "una volta")]
        if let amount = deadline.amount { parts.append(Format.money(amount)) }
        return parts.joined(separator: " · ")
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Button(action: open) {
                HStack(spacing: 12) {
                    Ring(used: deadline.done ? 1 : TaskText.used(deadline, state), status: state.status)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Planner.deadlineName(deadline)).font(.body.weight(.semibold)).foregroundStyle(Theme.text).multilineTextAlignment(.leading)
                        Text(every).font(.caption).foregroundStyle(Theme.sub)
                        Text(TaskText.due(deadline, state)).font(.footnote).foregroundStyle(Theme.ink(state.status)).multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if !deadline.done {
                Button(action: pay) { Text(TaskText.action(deadline)) }
                    .buttonStyle(SecondaryButtonStyle())
            }
        }
    }
}

/// A day as on the leaf of a calendar: the number, and the month with the year under it.
struct DayLeaf: View {
    let day: String

    var body: some View {
        VStack(spacing: 0) {
            if let date = Day.date(day), let parts = Day.parts(day) {
                Text(String(parts.day)).font(.din(23, relativeTo: .title3)).foregroundStyle(Theme.text)
                Text(date.formatted(.dateTime.month(.abbreviated).year(.twoDigits))).font(.caption2).foregroundStyle(Theme.sub)
                    .lineLimit(1).minimumScaleFactor(0.8)
            } else {
                Text("—").font(.din(23, relativeTo: .title3)).foregroundStyle(Theme.sub)
            }
        }
        .frame(width: 46)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(Day.text(day)))
    }
}

/// A paper of the vehicle as a small picture: the photo, or the first page of the PDF.
struct DocumentThumb: View {
    @Environment(Garage.self) private var garage
    let file: FileRef

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
        ZStack {
            Theme.track
            if let image = garage.thumbnail(of: file, side: 200) {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Image(systemName: file.isPDF ? "doc.text" : "photo").font(.body.weight(.semibold)).foregroundStyle(Theme.text)
            }
        }
        .frame(width: 46, height: 46)
        .clipShape(shape)
        .accessibilityHidden(true)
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
        if let km = job.km { parts.append(Format.km(km)) }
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
        let extra = job.type == "extraordinary"
        HStack(alignment: .center, spacing: 12) {
            DayLeaf(day: job.day)
            VStack(alignment: .leading, spacing: 3) {
                Text(heading).font(.body.weight(.semibold)).foregroundStyle(Theme.text).multilineTextAlignment(.leading)
                if !line.isEmpty { Text(line).font(.footnote).foregroundStyle(Theme.sub).multilineTextAlignment(.leading) }
                if extra || photos > 0 || pdfs > 0 {
                    HStack(spacing: 6) {
                        if extra {
                            Text(Catalog.jobTypeName(job.type)).font(.caption2.weight(.semibold))
                                .padding(.horizontal, 8).padding(.vertical, 3)
                                .foregroundStyle(Theme.ink(.soon))
                                .background(Theme.warn.opacity(0.18), in: Capsule())
                        }
                        if photos > 0 { Badge(symbol: "photo", count: photos) }
                        if pdfs > 0 { Badge(symbol: "doc.text", count: pdfs) }
                    }
                    .padding(.top, 2)
                }
            }
            Spacer(minLength: 4)
            if let cost = job.cost { Text(Format.money(cost)).font(.din(17, relativeTo: .headline)).foregroundStyle(Theme.text) }
        }
        .contentShape(Rectangle())
    }

    /// How many photos or invoices a job has.
    private struct Badge: View {
        let symbol: String
        let count: Int

        var body: some View {
            HStack(spacing: 4) {
                Image(systemName: symbol)
                Text(String(count))
            }
            .font(.caption2.weight(.semibold))
            .foregroundStyle(Theme.sub)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Theme.track, in: Capsule())
        }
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
        HStack(alignment: .center, spacing: 12) {
            DayLeaf(day: expense.day)
            VStack(alignment: .leading, spacing: 3) {
                Text(Catalog.categoryName(expense.category)).font(.body.weight(.semibold)).foregroundStyle(Theme.text)
                if !detail.isEmpty { Text(detail).font(.footnote).foregroundStyle(Theme.sub).multilineTextAlignment(.leading) }
                if !expense.files.isEmpty { Label("\(expense.files.count)", systemImage: "paperclip").font(.caption2).foregroundStyle(Theme.sub) }
            }
            Spacer(minLength: 4)
            Text(Format.money(expense.amount)).font(.din(17, relativeTo: .headline)).foregroundStyle(Theme.text)
        }
        .contentShape(Rectangle())
    }
}
