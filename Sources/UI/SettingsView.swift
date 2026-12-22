import SwiftUI

struct SettingsView: View {
    @Environment(Garage.self) private var garage
    @AppStorage(Reminders.enabledKey) private var reminder = false
    @AppStorage(Reminders.hourKey) private var hour = 9
    @State private var denied = false
    @State private var bytes: Int64 = 0
    /// The pages of the first launch, again.
    @State private var introAgain = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Panel("Aspetto") {
                    ThemePicker()
                    Text("I colori di tutta l'app, su questo dispositivo.")
                        .font(.caption).foregroundStyle(Theme.sub).prose()
                }
                ServerPanel()
                Panel("Promemoria") {
                    Toggle(isOn: $reminder) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text("Scadenze e tagliandi").foregroundStyle(Theme.text)
                            Text("Una notifica qualche giorno prima di revisione, bollo e assicurazione (quanti lo scegli in ogni scadenza) e due settimane prima del giorno in cui arriverai a un tagliando.").prose()
                                .font(.caption).foregroundStyle(Theme.sub)
                        }
                    }
                    .tint(Theme.accent)
                    if reminder {
                        Picker("Ora", selection: $hour) {
                            ForEach(6..<23) { h in Text(String(format: "%02d:00", h)).tag(h) }
                        }
                        .foregroundStyle(Theme.text)
                    }
                    if denied {
                        Text("Le notifiche sono spente per MyGarage: accendile in Impostazioni → Notifiche.").prose()
                            .font(.caption).foregroundStyle(Theme.warn)
                    }
                }
                Panel("Archivio") {
                    InfoRow("Veicoli", "\(garage.vehicles.count)")
                    InfoRow("Lavori", "\(garage.jobs.count)")
                    InfoRow("Foto e fatture", "\(garage.fileNames().count)")
                    InfoRow("Spazio usato", ByteCountFormatter.string(fromByteCount: bytes, countStyle: .file))
                    Text("Il garage è anche nell'app File, nella cartella MyGarage → Garage: puoi copiarlo per un backup.").prose()
                        .font(.caption).foregroundStyle(Theme.sub)
                }
                Panel("Info") {
                    InfoRow("Versione", Self.version)
                    Button { introAgain = true } label: {
                        Label("Rivedi l'introduzione", systemImage: "sparkles")
                            .font(.subheadline.weight(.semibold))
                    }
                    Text("Intervalli e schede tecniche sono indicativi: fa fede il libretto del tuo veicolo.").prose()
                        .font(.caption).foregroundStyle(Theme.sub)
                    Text("© 2026 TheBlackSide243. Tutti i diritti riservati.").prose()
                        .font(.caption).foregroundStyle(Theme.sub)
                }
            }
            .padding(16)
            .frame(maxWidth: 760)
            .frame(maxWidth: .infinity)
        }
        .screen()
        .navigationTitle("Impostazioni")
        .task { bytes = garage.diskUsage() }
        .onChange(of: reminder) { _, on in Task { await reschedule(asking: on) } }
        .onChange(of: hour) { _, _ in Task { await reschedule(asking: false) } }
        .fullScreenCover(isPresented: $introAgain) {
            WelcomeView(replay: true) { introAgain = false }
        }
    }

    private func reschedule(asking: Bool) async {
        if asking, reminder {
            let allowed = await Reminders.allow()
            denied = !allowed
            if !allowed { reminder = false }
        }
        await Reminders.schedule(garage.agenda(), enabled: reminder, hour: hour)
    }

    static var version: String {
        let info = Bundle.main.infoDictionary
        let short = info?["CFBundleShortVersionString"] as? String ?? "?"
        let build = info?["CFBundleVersion"] as? String ?? "?"
        return "\(short) (\(build))"
    }
}
