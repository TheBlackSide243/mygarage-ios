import SwiftUI

// MARK: Vehicle

/// A new vehicle (with its km today, its deadlines and the typical plan) or one to change.
struct VehicleEditor: View {
    @Environment(Garage.self) private var garage
    @Environment(SyncService.self) private var sync
    @Environment(\.dismiss) private var dismiss
    let original: Vehicle?
    @State private var v: Vehicle
    @State private var year = ""
    @State private var km = ""
    @State private var inspection: String?
    @State private var tax: String?
    @State private var insurance: String?
    @State private var typicalPlan = true
    @State private var source: AttachSource?
    /// The pictures of the model on Wikipedia are shown.
    @State private var wiki = false
    /// Photos stored in this editor: thrown away when it is cancelled.
    @State private var added: [FileRef] = []
    @State private var error: String?
    @State private var confirmDelete = false

    init(vehicle: Vehicle?) {
        original = vehicle
        let start = vehicle ?? Vehicle(startDay: Day.key())
        _v = State(initialValue: start)
        _year = State(initialValue: start.year.map(String.init) ?? "")
    }

    private var isNew: Bool { original == nil }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VehiclePicture(vehicle: v, side: 1000)
                        .frame(height: 170)
                        .frame(maxWidth: .infinity)
                        .clipShape(Theme.roundSmall)
                        .listRowInsets(EdgeInsets(top: 10, leading: 10, bottom: 6, trailing: 10))
                    Menu {
                        AttachButtons(source: $source, photosOnly: true)
                    } label: {
                        Label(v.photo == nil ? "Scegli una tua foto" : "Cambia con una tua foto", systemImage: "photo")
                    }
                    if sync.isOn {
                        Button { wiki = true } label: { Label("Cerca su Wikipedia", systemImage: "globe") }
                            .disabled(v.make.trimmingCharacters(in: .whitespaces).isEmpty && v.model.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                    if v.photo != nil {
                        Button(role: .destructive) { removePhoto() } label: { Label("Togli la foto", systemImage: "trash") }
                    }
                } footer: {
                    if let credit = v.photoCredit, v.photo != nil {
                        Text(credit)
                    } else if sync.isOn {
                        Text("Senza una foto disegno il mezzo in garage. Per cercare su Wikipedia il server manda solo marca e modello: mai la targa.")
                    } else {
                        Text("Senza una foto disegno il mezzo in garage.")
                    }
                }
                .rows()
                Section("Il veicolo") {
                    Picker("Tipo", selection: $v.kind) {
                        ForEach(Catalog.vehicleKinds) { Text(LocalizedStringKey($0.name)).tag($0.key) }
                    }
                    TextField("Nome (facoltativo, es. La Panda di casa)", text: $v.name)
                    TextField("Marca (es. Fiat)", text: $v.make)
                    TextField("Modello (es. Panda)", text: $v.model)
                    TextField("Versione o motore (es. 1.2 69 CV Easy)", text: $v.version)
                    NumberField(title: "Anno", text: $year)
                    Picker("Alimentazione", selection: $v.fuel) {
                        ForEach(Catalog.fuels) { Text(LocalizedStringKey($0.name)).tag($0.key) }
                    }
                    TextField("Targa", text: $v.plate)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                    TextField("Numero di telaio (facoltativo)", text: $v.vin)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                    OptionalDay(title: "Conosco l'immatricolazione", day: $v.registered, range: ...Date())
                }
                .rows()
                if isNew {
                    Section {
                        NumberField(title: "Km di oggi", text: $km, unit: "km")
                        OptionalDay(title: "Prossima revisione", day: $inspection)
                        OptionalDay(title: "Scadenza del bollo", day: $tax)
                        OptionalDay(title: "Scadenza dell'assicurazione", day: $insurance)
                        Toggle("Aggiungi il piano di manutenzione tipico", isOn: $typicalPlan)
                    } header: {
                        Text("Per cominciare")
                    } footer: {
                        Text("La revisione la calcolo dall'immatricolazione. Il piano tipico (tagliando, filtri, cinghia…) va poi controllato col libretto.")
                    }
                    .rows()
                }
                Section("Note") {
                    TextField("Note", text: $v.notes, axis: .vertical).lineLimit(2...8)
                    if !isNew {
                        Toggle("Venduto o non più usato (resta nello storico)", isOn: $v.archived)
                    }
                }
                .rows()
                if let error {
                    Section { Text(error).foregroundStyle(Theme.ink(.overdue)) }.rows()
                }
                if !isNew {
                    Section {
                        Button("Elimina il veicolo", role: .destructive) { confirmDelete = true }
                    } footer: {
                        Text("Con tutti i suoi lavori, scadenze e spese, anche sul server.")
                    }
                    .rows()
                }
            }
            .formStyled()
            .navigationTitle(isNew ? "Nuovo veicolo" : "Modifica")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { cancel() } }
                ToolbarItem(placement: .confirmationAction) { Button("Salva") { save() }.fontWeight(.semibold) }
            }
            .attachSource($source, multiple: false) { files in
                guard let photo = files.first else { return }
                removePhoto()
                v.photo = photo
                added.append(photo)
            }
            .sheet(isPresented: $wiki) {
                WikiPhotoSheet(vehicle: v) { photo, credit, page in
                    removePhoto()
                    v.photo = photo
                    v.photoCredit = credit
                    v.photoSource = page
                    added.append(photo)
                }
            }
            .onChange(of: v.registered) { _, registered in
                if isNew, let next = Planner.nextInspection(registered: registered) { inspection = next }
            }
            .confirmationDialog("Eliminare \(v.title)?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Elimina con tutto il suo storico", role: .destructive) {
                    if let original { garage.delete(original) }
                    dismiss()
                }
            }
        }
    }

    private func removePhoto() {
        // A photo stored in this editor goes now; the one saved before goes when the vehicle is saved.
        if let photo = v.photo, added.contains(photo) {
            garage.discard([photo])
            added.removeAll { $0 == photo }
        }
        v.photo = nil
        v.photoCredit = nil
        v.photoSource = nil
    }

    /// Nothing is saved: the photos stored in this editor go.
    private func cancel() {
        garage.discard(added)
        dismiss()
    }

    private func save() {
        error = nil
        if v.name.trimmingCharacters(in: .whitespaces).isEmpty && v.make.trimmingCharacters(in: .whitespaces).isEmpty
            && v.model.trimmingCharacters(in: .whitespaces).isEmpty {
            error = String(localized: "Scrivi almeno un nome, o marca e modello.")
            return
        }
        if !year.isEmpty {
            guard let y = Format.int(year), (1900...2100).contains(y) else {
                error = String(localized: "L'anno non è valido.")
                return
            }
            v.year = y
        } else {
            v.year = nil
        }
        v.plate = v.plate.trimmingCharacters(in: .whitespaces).uppercased()
        if isNew {
            if !km.isEmpty {
                guard let start = Format.int(km), start >= 0 else {
                    error = String(localized: "I km non sono un numero.")
                    return
                }
                v.startKm = start
            }
            v.startDay = Day.key()
            garage.save(v)
            if typicalPlan { garage.addTypicalPlan(to: v) }
            for (kind, day) in [("inspection", inspection), ("tax", tax), ("insurance", insurance)] {
                guard let day else { continue }
                garage.save(Deadline(vehicle: v.id, kind: kind, due: day, everyMonths: Catalog.deadlineKind(kind)?.months))
            }
        } else {
            garage.save(v)
        }
        dismiss()
    }
}

// MARK: Km

/// What the odometer says today.
struct KmEditor: View {
    @Environment(Garage.self) private var garage
    @Environment(\.dismiss) private var dismiss
    let vehicle: Vehicle
    @State private var day = Day.key()
    @State private var km = ""
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    NumberField(title: "Km", text: $km, unit: "km")
                    DayPicker(title: "Giorno", day: $day, range: ...Date())
                } footer: {
                    Text("Ultimi km noti: \(Format.km(garage.km(of: vehicle))). Con due letture a qualche settimana di distanza capisco quanti km fai e quando arriverà il prossimo tagliando.")
                }
                .rows()
                if let error { Section { Text(error).foregroundStyle(Theme.ink(.overdue)) }.rows() }
            }
            .formStyled()
            .navigationTitle("Aggiorna i km")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Salva") { save() }.fontWeight(.semibold) }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func save() {
        guard let value = Format.int(km), value >= 0 else {
            error = String(localized: "Scrivi i km che segna il contachilometri.")
            return
        }
        // Lower than a reading of the same day or earlier: most likely a typo.
        let before = Planner.odometer(vehicle, readings: garage.readings, jobs: garage.jobs).filter { $0.day <= day }.map(\.km).max() ?? 0
        if value < before && error == nil {
            error = String(localized: "Sono meno dei \(Format.km(before)) già scritti: se è giusto, premi di nuovo Salva.")
            return
        }
        garage.save(Reading(vehicle: vehicle.id, day: day, km: value))
        dismiss()
    }
}

// MARK: Plan entry

struct TaskEditor: View {
    @Environment(Garage.self) private var garage
    @Environment(\.dismiss) private var dismiss
    let vehicle: Vehicle
    let original: PlanItem?
    @State private var task: PlanItem
    @State private var everyKm = ""
    @State private var everyMonths = ""
    @State private var lastKm = ""
    @State private var error: String?
    @State private var confirmDelete = false

    init(vehicle: Vehicle, task: PlanItem?) {
        self.vehicle = vehicle
        original = task
        var start = task ?? PlanItem(vehicle: vehicle.id, kind: "service")
        // A new entry starts with the typical interval of its item: yours to change.
        if task == nil, let usual = Catalog.typicalInterval(kind: vehicle.kind, fuel: vehicle.fuel, item: start.kind) {
            start.everyKm = usual.km
            start.everyMonths = usual.months
        }
        _task = State(initialValue: start)
        _everyKm = State(initialValue: Format.field(start.everyKm))
        _everyMonths = State(initialValue: start.everyMonths.map(String.init) ?? "")
        _lastKm = State(initialValue: Format.field(start.lastKm))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Voce", selection: $task.kind) {
                        ForEach(Catalog.items) { Text(LocalizedStringKey($0.name)).tag($0.key) }
                        Text("Altro (scrivi tu)").tag("custom")
                    }
                    TextField(task.kind == "custom" ? "Nome (es. Cambio olio differenziale)" : "Nome (facoltativo)", text: $task.name)
                }
                .rows()
                Section {
                    NumberField(title: "Ogni", text: $everyKm, unit: "km")
                    NumberField(title: "Oppure ogni", text: $everyMonths, unit: "mesi")
                    if usual != nil && !isUsual {
                        Button("Rimetti il valore tipico") { useTypical() }
                    }
                } header: {
                    Text("Ogni quanto")
                } footer: {
                    Text(intervalNote)
                }
                .rows()
                Section {
                    OptionalDay(title: "Ultima volta: giorno", day: $task.lastDay, range: ...Date())
                    NumberField(title: "Ultima volta: km", text: $lastKm, unit: "km")
                } footer: {
                    Text(lastNote)
                }
                .rows()
                Section {
                    TextField("Note", text: $task.notes, axis: .vertical).lineLimit(2...6)
                    Toggle("In pausa: non avvisarmi", isOn: $task.paused)
                }
                .rows()
                if let error { Section { Text(error).foregroundStyle(Theme.ink(.overdue)) }.rows() }
                if original != nil {
                    Section { Button("Elimina la voce", role: .destructive) { confirmDelete = true } }.rows()
                }
            }
            .formStyled()
            .navigationTitle(original == nil ? "Nuova voce" : Planner.taskName(task))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Salva") { save() }.fontWeight(.semibold) }
            }
            .onChange(of: task.kind) { old, _ in
                // A new entry follows the typical interval of its item, until you write your own.
                guard original == nil else { return }
                let before = typical(of: old)
                if Format.int(everyKm) == before?.km && Format.int(everyMonths) == before?.months { useTypical() }
            }
            .confirmationDialog("Eliminare questa voce del piano?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Elimina", role: .destructive) {
                    if let original { garage.delete(original) }
                    dismiss()
                }
            }
        }
    }

    /// The typical interval of an item on this vehicle; none for an entry of your own.
    private func typical(of kind: String) -> (km: Int?, months: Int?)? {
        kind == "custom" ? nil : Catalog.typicalInterval(kind: vehicle.kind, fuel: vehicle.fuel, item: kind)
    }

    private var usual: (km: Int?, months: Int?)? { typical(of: task.kind) }

    private var isUsual: Bool {
        guard let usual else { return false }
        return Format.int(everyKm) == usual.km && Format.int(everyMonths) == usual.months
    }

    private func useTypical() {
        let usual = typical(of: task.kind)
        everyKm = Format.field(usual?.km)
        everyMonths = usual?.months.map { String($0) } ?? ""
    }

    private var intervalNote: String {
        var note = String(localized: "Basta uno dei due; con tutti e due vale quello che arriva prima.")
        guard let usual else { return note }
        if isUsual {
            note += " " + String(localized: "È il valore tipico: cambialo se il libretto del tuo mezzo dice altro.")
        } else {
            var parts: [String] = []
            if let km = usual.km { parts.append(String(localized: "ogni \(Format.km(km))")) }
            if let months = usual.months { parts.append(String(localized: "ogni \(months) mesi")) }
            note += " " + String(localized: "Il valore tipico è \(parts.joined(separator: String(localized: " o "))).")
        }
        return note
    }

    private var lastNote: String {
        let state = garage.state(of: task)
        guard let last = state.last else { return String(localized: "Lascialo vuoto se il lavoro è nello storico: lo prendo da lì.") }
        let when = [last.day.map { Day.text($0) }, last.km.map { Format.km($0) }].compactMap { $0 }.joined(separator: " · ")
        let from = last.job != nil ? String(localized: "dallo storico") : last.assumed ? String(localized: "da quando hai aggiunto il veicolo") : String(localized: "scritto qui")
        return String(localized: "Lascialo vuoto se il lavoro è nello storico: lo prendo da lì. Ora conto da \(when) (\(from)).")
    }

    private func save() {
        error = nil
        if task.kind == "custom" && task.name.trimmingCharacters(in: .whitespaces).isEmpty {
            error = String(localized: "Scrivi il nome della voce.")
            return
        }
        task.everyKm = Format.int(everyKm)
        task.everyMonths = Format.int(everyMonths)
        task.lastKm = Format.int(lastKm)
        if task.everyKm == nil && task.everyMonths == nil {
            error = String(localized: "Scrivi ogni quanti km o ogni quanti mesi.")
            return
        }
        garage.save(task)
        dismiss()
    }
}

// MARK: Job

/// A job: what was done, where, for how much, with the photos of the work and the invoices.
struct JobEditor: View {
    @Environment(Garage.self) private var garage
    @Environment(\.dismiss) private var dismiss
    let vehicle: Vehicle
    let original: Job?
    @State private var job: Job
    @State private var km = ""
    @State private var cost = ""
    @State private var allItems = false
    @State private var source: AttachSource?
    @State private var added: [FileRef] = []
    @State private var error: String?
    @State private var confirmDelete = false

    init(vehicle: Vehicle, job: Job?, preset: [String]) {
        self.vehicle = vehicle
        original = job
        var start = job ?? Job(vehicle: vehicle.id, day: Day.key())
        if job == nil {
            for key in preset where !start.items.contains(key) {
                start.items.append(key)
                for more in Catalog.includes[key] ?? [] where !start.items.contains(more) { start.items.append(more) }
            }
        }
        _job = State(initialValue: start)
        _cost = State(initialValue: Format.field(start.cost))
        _km = State(initialValue: Format.field(start.km))
    }

    /// The items to choose from: the common ones, the vehicle's own, and the others behind a button.
    private var choices: [Catalog.Entry] {
        let custom = garage.plan(of: vehicle).filter { $0.kind == "custom" }.map { Catalog.Entry(key: Planner.taskKey($0), name: Planner.taskName($0)) }
        let planned = Set(garage.plan(of: vehicle).map(\.kind))
        let shown = Catalog.items.filter { allItems || Catalog.commonItems.contains($0.key) || planned.contains($0.key) || job.items.contains($0.key) }
        return shown + custom
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    DayPicker(title: "Giorno", day: $job.day, range: ...Date())
                    NumberField(title: "Km", text: $km, unit: "km")
                    Picker("Tipo", selection: $job.type) {
                        ForEach(Catalog.jobTypes) { Text(LocalizedStringKey($0.name)).tag($0.key) }
                    }
                    .pickerStyle(.segmented)
                }
                .rows()
                Section {
                    Flow(spacing: 8) {
                        ForEach(choices) { item in
                            Chip(title: item.name, on: job.items.contains(item.key)) { toggle(item.key) }
                        }
                        if !allItems {
                            Chip(title: "Altre voci…", on: false, dashed: true) { withAnimation { allItems = true } }
                        }
                    }
                    .padding(.vertical, 4)
                } header: {
                    Text("Cosa è stato fatto")
                } footer: {
                    Text("Le voci scelte aggiornano il piano: il tagliando segna anche olio e filtro olio.")
                }
                .rows()
                Section {
                    TextField("Titolo (facoltativo, es. Tagliando dei 60.000)", text: $job.title)
                    TextField("Officina", text: $job.shop)
                    NumberField(title: "Costo", text: $cost, unit: "€", decimal: true)
                    Toggle("Fatto da me", isOn: $job.diy)
                    TextField("Note: pezzi, marca dell'olio, cosa ha detto il meccanico…", text: $job.notes, axis: .vertical).lineLimit(2...10)
                }
                .rows()
                Section {
                    if !job.files.isEmpty {
                        FileGrid(files: job.files) { file in remove(file) }
                            .padding(.vertical, 4)
                    }
                    Menu {
                        AttachButtons(source: $source)
                    } label: {
                        Label("Aggiungi foto o fattura", systemImage: "paperclip")
                    }
                } header: {
                    Text("Foto e fatture")
                }
                .rows()
                if let error { Section { Text(error).foregroundStyle(Theme.ink(.overdue)) }.rows() }
                if original != nil {
                    Section { Button("Elimina il lavoro", role: .destructive) { confirmDelete = true } }.rows()
                }
            }
            .formStyled()
            .navigationTitle(original == nil ? "Nuovo lavoro" : "Lavoro")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { cancel() } }
                ToolbarItem(placement: .confirmationAction) { Button("Salva") { save() }.fontWeight(.semibold) }
            }
            .attachSource($source) { files in
                job.files += files
                added += files
            }
            .confirmationDialog("Eliminare questo lavoro con le sue foto e fatture?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Elimina", role: .destructive) {
                    if let original { garage.delete(original) }
                    garage.discard(added)
                    dismiss()
                }
            }
        }
    }

    private func toggle(_ key: String) {
        if job.items.contains(key) {
            job.items.removeAll { $0 == key }
        } else {
            job.items.append(key)
            for more in Catalog.includes[key] ?? [] where !job.items.contains(more) { job.items.append(more) }
        }
    }

    private func remove(_ file: FileRef) {
        job.files.removeAll { $0 == file }
        if added.contains(file) {
            garage.discard([file])
            added.removeAll { $0 == file }
        }
    }

    private func cancel() {
        garage.discard(added)
        dismiss()
    }

    private func save() {
        error = nil
        if !km.isEmpty {
            guard let value = Format.int(km), value >= 0 else {
                error = String(localized: "I km non sono un numero.")
                return
            }
            job.km = value
        } else {
            job.km = nil
        }
        if !cost.isEmpty {
            guard let value = Format.amount(cost), value >= 0 else {
                error = String(localized: "Il costo non è un numero.")
                return
            }
            job.cost = value
        } else {
            job.cost = nil
        }
        if job.items.isEmpty && job.title.trimmingCharacters(in: .whitespaces).isEmpty {
            error = String(localized: "Scegli almeno una voce o scrivi un titolo.")
            return
        }
        garage.save(job)
        dismiss()
    }
}

// MARK: Deadline

struct DeadlineEditor: View {
    @Environment(Garage.self) private var garage
    @Environment(\.dismiss) private var dismiss
    let vehicle: Vehicle
    let original: Deadline?
    @State private var deadline: Deadline
    @State private var due: String
    @State private var every = ""
    @State private var amount = ""
    @State private var remind = ""
    @State private var confirmDelete = false

    init(vehicle: Vehicle, deadline: Deadline?) {
        self.vehicle = vehicle
        original = deadline
        let start = deadline ?? Deadline(vehicle: vehicle.id, kind: "inspection", due: nil, everyMonths: 24)
        _deadline = State(initialValue: start)
        _due = State(initialValue: start.due ?? Day.add(Day.key(), months: 1))
        _every = State(initialValue: start.everyMonths.map(String.init) ?? "")
        _amount = State(initialValue: Format.field(start.amount))
        _remind = State(initialValue: String(start.remindDays ?? 30))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Scadenza", selection: $deadline.kind) {
                        ForEach(Catalog.deadlineKinds) { Text(LocalizedStringKey($0.name)).tag($0.key) }
                    }
                    TextField(deadline.kind == "custom" ? "Nome (es. Tagliando in garanzia)" : "Nome (facoltativo)", text: $deadline.name)
                    DayPicker(title: "Scade il", day: $due)
                    NumberField(title: "Si ripete ogni", text: $every, unit: "mesi")
                    NumberField(title: "Importo di solito", text: $amount, unit: "€", decimal: true)
                    NumberField(title: "Avvisami prima di", text: $remind, unit: "giorni")
                } footer: {
                    Text("Quando la segni come pagata o fatta, la prossima scadenza si sposta da sola di tanti mesi.")
                }
                .rows()
                Section {
                    TextField("Note", text: $deadline.notes, axis: .vertical).lineLimit(2...6)
                    if original != nil { Toggle("Chiusa (non si ripete più)", isOn: $deadline.done) }
                }
                .rows()
                if original != nil {
                    Section { Button("Elimina la scadenza", role: .destructive) { confirmDelete = true } }.rows()
                }
            }
            .formStyled()
            .navigationTitle(original == nil ? "Nuova scadenza" : Planner.deadlineName(deadline))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Salva") { save() }.fontWeight(.semibold) }
            }
            .onChange(of: deadline.kind) { _, kind in
                if original == nil { every = Catalog.deadlineKind(kind)?.months.map(String.init) ?? "" }
            }
            .confirmationDialog("Eliminare questa scadenza?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Elimina", role: .destructive) {
                    if let original { garage.delete(original) }
                    dismiss()
                }
            }
        }
    }

    private func save() {
        deadline.due = due
        deadline.everyMonths = Format.int(every)
        deadline.amount = Format.amount(amount)
        deadline.remindDays = Format.int(remind) ?? 30
        garage.save(deadline)
        dismiss()
    }
}

/// A deadline paid or done: what it cost (it goes in the spending) and the receipt.
struct PayView: View {
    @Environment(Garage.self) private var garage
    @Environment(\.dismiss) private var dismiss
    let deadline: Deadline
    @State private var day = Day.key()
    @State private var amount: String
    @State private var files: [FileRef] = []
    @State private var source: AttachSource?

    init(deadline: Deadline) {
        self.deadline = deadline
        _amount = State(initialValue: Format.field(deadline.amount))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    DayPicker(title: "Giorno", day: $day, range: ...Date())
                    NumberField(title: "Quanto hai speso", text: $amount, unit: "€", decimal: true)
                } footer: {
                    if let next = Planner.nextDue(deadline) {
                        Text("La prossima scadenza diventa il \(Day.text(next)).")
                    } else {
                        Text("Non si ripete: la segno come chiusa.")
                    }
                }
                .rows()
                Section("Ricevuta (facoltativa)") {
                    if !files.isEmpty {
                        FileGrid(files: files) { file in
                            files.removeAll { $0 == file }
                            garage.discard([file])
                        }
                    }
                    Menu { AttachButtons(source: $source) } label: { Label("Aggiungi foto o PDF", systemImage: "paperclip") }
                }
                .rows()
            }
            .formStyled()
            .navigationTitle(Planner.deadlineName(deadline))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annulla") {
                        garage.discard(files)
                        dismiss()
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Conferma") {
                        garage.pay(deadline, day: day, amount: Format.amount(amount), files: files)
                        dismiss()
                    }
                    .fontWeight(.semibold)
                }
            }
            .attachSource($source) { files += $0 }
        }
    }
}

// MARK: Expense

struct ExpenseEditor: View {
    @Environment(Garage.self) private var garage
    @Environment(\.dismiss) private var dismiss
    let original: Expense?
    @State private var vehicleID: UUID?
    @State private var day = Day.key()
    @State private var category = "other"
    @State private var amount = ""
    @State private var note = ""
    @State private var files: [FileRef] = []
    @State private var added: [FileRef] = []
    @State private var source: AttachSource?
    @State private var error: String?
    @State private var confirmDelete = false

    init(vehicle: Vehicle?, expense: Expense?) {
        original = expense
        _vehicleID = State(initialValue: expense?.vehicle ?? vehicle?.id)
        if let expense {
            _day = State(initialValue: expense.day)
            _category = State(initialValue: expense.category)
            _amount = State(initialValue: Format.field(expense.amount))
            _note = State(initialValue: expense.note)
            _files = State(initialValue: expense.files)
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    if original == nil {
                        Picker("Veicolo", selection: $vehicleID) {
                            ForEach(garage.activeVehicles) { Text($0.title).tag(Optional($0.id)) }
                        }
                    }
                    Picker("Tipo", selection: $category) {
                        ForEach(Catalog.expenseCategories) { Text(LocalizedStringKey($0.name)).tag($0.key) }
                    }
                    DayPicker(title: "Giorno", day: $day, range: ...Date())
                    NumberField(title: "Importo", text: $amount, unit: "€", decimal: true)
                    TextField("Nota (facoltativa)", text: $note)
                } footer: {
                    Text("I lavori con un costo sono già nelle spese: qui il resto (bollo, assicurazione, pedaggi, lavaggi…).")
                }
                .rows()
                Section("Ricevuta (facoltativa)") {
                    if !files.isEmpty {
                        FileGrid(files: files) { file in
                            files.removeAll { $0 == file }
                            if added.contains(file) {
                                garage.discard([file])
                                added.removeAll { $0 == file }
                            }
                        }
                    }
                    Menu { AttachButtons(source: $source) } label: { Label("Aggiungi foto o PDF", systemImage: "paperclip") }
                }
                .rows()
                if let error { Section { Text(error).foregroundStyle(Theme.ink(.overdue)) }.rows() }
                if original != nil {
                    Section { Button("Elimina la spesa", role: .destructive) { confirmDelete = true } }.rows()
                }
            }
            .formStyled()
            .navigationTitle(original == nil ? "Nuova spesa" : "Spesa")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annulla") {
                        garage.discard(added)
                        dismiss()
                    }
                }
                ToolbarItem(placement: .confirmationAction) { Button("Salva") { save() }.fontWeight(.semibold) }
            }
            .attachSource($source) { new in
                files += new
                added += new
            }
            .onAppear {
                if vehicleID == nil { vehicleID = garage.activeVehicles.first?.id }
            }
            .confirmationDialog("Eliminare questa spesa?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Elimina", role: .destructive) {
                    if let original { garage.delete(original) }
                    garage.discard(added)
                    dismiss()
                }
            }
        }
    }

    private func save() {
        error = nil
        guard let vehicleID else {
            error = String(localized: "Aggiungi prima un veicolo.")
            return
        }
        guard let value = Format.amount(amount), value > 0 else {
            error = String(localized: "Scrivi l'importo.")
            return
        }
        var record = original ?? Expense(vehicle: vehicleID, day: day, category: category, amount: value)
        record.day = day
        record.category = category
        record.amount = value
        record.note = note
        record.files = files
        garage.save(record)
        dismiss()
    }
}
