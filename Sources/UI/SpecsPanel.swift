import SwiftUI

/// The technical sheet of a vehicle: looked up on the internet by the AI of the server (Ollama on
/// the NAS), from make, model, version, year and fuel only. Values to be checked with the booklet.
struct SpecsPanel: View {
    @Environment(Garage.self) private var garage
    @Environment(SyncService.self) private var sync
    let vehicle: Vehicle
    @State private var working = false
    @State private var error: String?
    @State private var confirmRemove = false

    var body: some View {
        Panel("Scheda tecnica", trailing: sync.isOn && sync.aiReady ? AnyView(searchButton) : nil, onGlass: true) {
            Text("Cercata su internet dall'IA del tuo server: valori indicativi, controlla sempre il libretto.").prose()
                .font(.caption).foregroundStyle(Theme.sub)
            if working {
                HStack(spacing: 10) {
                    ProgressView().tint(Theme.accent)
                    Text("Cerco le pagine e le faccio leggere all'IA: può volerci qualche minuto.").prose()
                        .font(.footnote).foregroundStyle(Theme.sub)
                }
            }
            if let error {
                Text(error).prose().font(.footnote).foregroundStyle(Theme.ink(.overdue))
            }
            if let specs = vehicle.specs, !specs.items.isEmpty {
                if let summary = specs.summary, !summary.isEmpty {
                    Text(summary).prose().font(.subheadline).foregroundStyle(Theme.text)
                }
                VStack(spacing: 8) {
                    ForEach(ordered(specs), id: \.key) { item in
                        InfoRow(Catalog.specLabel(item.key), item.value)
                    }
                }
                if let sources = specs.sources, !sources.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Fonti").font(.caption.weight(.semibold)).foregroundStyle(Theme.sub)
                        ForEach(sources, id: \.url) { source in
                            if let url = URL(string: source.url) {
                                Link(source.title, destination: url).font(.caption)
                            } else {
                                Text(source.title).font(.caption).foregroundStyle(Theme.sub)
                            }
                        }
                    }
                }
                let by = [specs.by, specs.day.map { Day.text($0) }].compactMap { $0 }.joined(separator: " · ")
                if !by.isEmpty { Text(by).font(.caption2).foregroundStyle(Theme.sub) }
                Button(role: .destructive) { confirmRemove = true } label: { Text("Togli la scheda") }
                    .buttonStyle(SecondaryButtonStyle(color: Theme.ink(.overdue)))
            } else if !working {
                if !sync.isOn {
                    Text("Per la scheda tecnica collega l'app al server MyGarage sulla tua NAS (Impostazioni → Server): la cerca la sua IA.").prose()
                        .font(.footnote).foregroundStyle(Theme.sub)
                } else if !sync.aiReady {
                    Text("Sul sito del server, in Impostazioni, scegli un modello di Ollama: poi qui trovi Cerca con l'IA.").prose()
                        .font(.footnote).foregroundStyle(Theme.sub)
                } else {
                    Button { Task { await search() } } label: { Label("Cerca con l'IA", systemImage: "sparkles") }
                        .buttonStyle(SecondaryButtonStyle())
                }
            }
        }
        .confirmationDialog("Togliere la scheda tecnica?", isPresented: $confirmRemove, titleVisibility: .visible) {
            Button("Togli", role: .destructive) {
                var changed = vehicle
                changed.specs = nil
                garage.save(changed)
            }
        }
    }

    private var searchButton: some View {
        Button { Task { await search() } } label: {
            Label(vehicle.specs == nil ? "Cerca" : "Di nuovo", systemImage: "sparkles")
        }
        .buttonStyle(SecondaryButtonStyle())
        .disabled(working)
    }

    /// The lines in the order of the sheet, the unknown ones at the end.
    private func ordered(_ specs: Specs) -> [SpecItem] {
        let order = Catalog.specLabels.map(\.key)
        return specs.items.sorted { (order.firstIndex(of: $0.key) ?? 99) < (order.firstIndex(of: $1.key) ?? 99) }
    }

    private func search() async {
        guard !working else { return }
        if vehicle.make.trimmingCharacters(in: .whitespaces).isEmpty && vehicle.model.trimmingCharacters(in: .whitespaces).isEmpty {
            error = String(localized: "Scrivi prima marca e modello del veicolo.")
            return
        }
        working = true
        error = nil
        defer { working = false }
        do {
            let specs = try await sync.specs(for: vehicle)
            if specs.items.isEmpty {
                error = String(localized: "L'IA non ha trovato dati per questo veicolo: prova a scrivere meglio modello e versione.")
                return
            }
            // The vehicle may have changed in the minutes the AI took.
            var changed = garage.vehicle(vehicle.id) ?? vehicle
            changed.specs = specs
            garage.save(changed)
        } catch {
            self.error = error.localizedDescription
        }
    }
}
