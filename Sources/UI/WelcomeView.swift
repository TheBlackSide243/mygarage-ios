import SwiftUI

/// First launch: a few pages on what MyGarage does, then the choice: the garage only on this
/// iPhone (no sign-in at all) or on the MyGarage server. "Salta" goes straight to the choice,
/// and either can be changed later in Impostazioni → Server.
/// From Impostazioni → Info the same pages can be seen again, without the choice (`replay`).
struct WelcomeView: View {
    @Environment(SyncService.self) private var sync
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Only the pages, opened from Settings: the last button closes them.
    let replay: Bool
    /// Called once the choice is made (or the pages are closed, when replaying).
    let done: () -> Void
    @State private var page = Demo.introPage ?? 0
    @State private var connecting = false

    init(replay: Bool = false, done: @escaping () -> Void) {
        self.replay = replay
        self.done = done
    }

    /// The index of the choice (one past the pages), or of the last page when replaying.
    private var last: Int { replay ? IntroPage.all.count - 1 : IntroPage.all.count }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                if replay {
                    Button("Chiudi", action: done)
                } else if page < last {
                    Button("Salta") { go(to: last) }
                }
            }
            .font(.body.weight(.semibold))
            .foregroundStyle(Theme.sub)
            .frame(height: 44)
            .padding(.horizontal, 20)

            TabView(selection: $page) {
                ForEach(IntroPage.all.indices, id: \.self) { i in
                    Fill { PageContent(page: IntroPage.all[i]) }
                        .tag(i)
                }
                if !replay {
                    Fill { choice }
                        .tag(IntroPage.all.count)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))

            footer
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.bg.ignoresSafeArea())
        .sheet(isPresented: $connecting, onDismiss: {
            // Connected: into the app. Cancelled: back to the two choices.
            if sync.isOn { done() }
        }) {
            ServerConnectView()
        }
    }

    // MARK: - The choice

    private var choice: some View {
        VStack(spacing: 22) {
            Hero(symbol: "externaldrive", badge: "iphone")
            VStack(spacing: 8) {
                Text("Dove vuoi tenere il tuo garage?")
                    .font(.display(.title)).hero()
                    .foregroundStyle(Theme.text)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Scegli adesso. Puoi cambiare idea quando vuoi da Impostazioni → Server.").prose()
                    .foregroundStyle(Theme.sub)
            }
            .multilineTextAlignment(.center)
            VStack(spacing: 12) {
                Choice(icon: "iphone",
                       title: "Usa in locale",
                       detail: "Il garage resta solo su questo iPhone. Nessun account e nessun login, funziona anche senza internet.") {
                    done()
                }
                Choice(icon: "server.rack",
                       title: "Usa un server",
                       detail: "Collega l'app al tuo server MyGarage, con la password o con un codice del sito: il garage è uguale su iPhone, iPad e sul sito, foto e fatture comprese, e l'IA del server cerca la scheda tecnica dei veicoli.") {
                    connecting = true
                }
            }
        }
    }

    // MARK: - Dots and the button below

    private var footer: some View {
        VStack(spacing: 18) {
            HStack(spacing: 7) {
                ForEach(0..<(last + 1), id: \.self) { i in
                    Capsule()
                        .fill(i == page ? Theme.accent : Theme.track)
                        .frame(width: i == page ? 22 : 7, height: 7)
                }
            }
            .accessibilityElement()
            .accessibilityLabel(Text("Pagina \(page + 1) di \(last + 1)"))

            if page < last {
                Button { go(to: page + 1) } label: { Text("Avanti") }
                    .buttonStyle(PrimaryButtonStyle())
            } else if replay {
                Button(action: done) { Text("Fine") }
                    .buttonStyle(PrimaryButtonStyle())
            } else {
                // The two choices are the buttons here: keep the footer the same height.
                Color.clear.frame(height: 50)
            }
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 12)
        .frame(maxWidth: 520)
        .animation(reduceMotion ? nil : .snappy, value: page)
    }

    private func go(to index: Int) {
        if reduceMotion {
            page = index
        } else {
            withAnimation(.snappy) { page = index }
        }
    }
}

// MARK: - The pages

/// One page of the introduction: a picture, a title, a sentence and three points.
struct IntroPage {
    struct Point {
        let symbol: String
        let title: String
        let detail: String
    }

    /// What a page shows at its top: a car in the garage, the instrument, or a symbol.
    enum Picture {
        case garage, dial, symbol
    }

    let symbol: String
    let badge: String?
    let title: String
    let text: String
    let points: [Point]
    var picture = Picture.symbol

    static let all: [IntroPage] = [
        IntroPage(symbol: "car.side", badge: nil,
                  title: "Benvenuto in MyGarage",
                  text: "Il garage in tasca: le tue auto e le tue moto, i tagliandi, le scadenze e quanto spendi.",
                  points: [
                      Point(symbol: "car.2", title: "Tutti i tuoi mezzi", detail: "Auto, moto, scooter, furgone: ognuno con foto, targa e km."),
                      Point(symbol: "gauge.with.dots.needle.67percent", title: "Quanti km mancano", detail: "Al prossimo tagliando, alla cinghia, alle gomme."),
                      Point(symbol: "lock", title: "I dati restano tuoi", detail: "Sull'iPhone o sul tuo server: nessun altro li vede."),
                  ], picture: .garage),
        IntroPage(symbol: "wrench.and.screwdriver", badge: "checkmark",
                  title: "Il piano di manutenzione",
                  text: "Ogni veicolo parte con il piano tipico del suo tipo: tagliando, filtri, candele, cinghia, freni. Lo controlli col libretto e lo cambi come vuoi.",
                  points: [
                      Point(symbol: "road.lanes", title: "Km o mesi", detail: "Vale il limite che arriva prima, come sul libretto."),
                      Point(symbol: "calendar", title: "Quando arriverà", detail: "Dai km che fai di solito, il giorno in cui ci arrivi."),
                      Point(symbol: "checklist", title: "Da fare", detail: "Tutto quello che scade, di tutti i mezzi, dal più vicino."),
                  ], picture: .dial),
        IntroPage(symbol: "doc.text", badge: "camera",
                  title: "Lo storico dei lavori",
                  text: "Tagliandi, sostituzioni e riparazioni, anche quelli vecchi: con le foto dei lavori e le fatture.",
                  points: [
                      Point(symbol: "doc.viewfinder", title: "Fatture scansionate", detail: "Con la fotocamera diventano un PDF dritto e leggibile."),
                      Point(symbol: "photo.on.rectangle", title: "Foto dei lavori", detail: "Il prima e il dopo, i pezzi cambiati."),
                      Point(symbol: "magnifyingglass", title: "Tutto da cercare", detail: "Officina, pezzo, nota: lo ritrovi in un attimo."),
                  ]),
        IntroPage(symbol: "calendar.badge.clock", badge: "eurosign",
                  title: "Scadenze e spese",
                  text: "Revisione, bollo e assicurazione con un promemoria prima che scadano. E quanto ti costa ogni mezzo.",
                  points: [
                      Point(symbol: "bell", title: "Promemoria", detail: "Qualche giorno prima di ogni scadenza e del tagliando."),
                      Point(symbol: "chart.bar", title: "Mese per mese", detail: "Manutenzione, bollo, assicurazione e il resto."),
                      Point(symbol: "sparkles", title: "Scheda tecnica", detail: "Cercata su internet dall'IA del tuo server, se lo colleghi."),
                  ]),
    ]
}

private struct PageContent: View {
    let page: IntroPage

    var body: some View {
        VStack(spacing: 22) {
            switch page.picture {
            case .garage:
                GarageArt(kind: "car")
                    .frame(height: 200)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
                    .accessibilityHidden(true)
            case .dial:
                // A service every 15.000 km, 3.200 km away.
                Dial(gauge: DialScale(full: 18000, due: 15000, soon: 13500, value: 11800, major: 5000, minor: 1000,
                                  unit: String(localized: "km × 1000"), div: 1000))
                    .frame(width: 220)
                    .padding(.horizontal, 30)
                    .padding(.top, 24)
                    .padding(.bottom, 16)
                    .card()
            case .symbol:
                Hero(symbol: page.symbol, badge: page.badge)
            }
            VStack(spacing: 8) {
                Text(LocalizedStringKey(page.title))
                    .font(.display(.title)).hero()
                    .foregroundStyle(Theme.text)
                    .fixedSize(horizontal: false, vertical: true)
                Text(LocalizedStringKey(page.text)).prose()
                    .foregroundStyle(Theme.sub)
            }
            .multilineTextAlignment(.center)
            VStack(alignment: .leading, spacing: 16) {
                ForEach(page.points, id: \.title) { point in
                    HStack(alignment: .top, spacing: 14) {
                        Image(systemName: point.symbol)
                            .font(.system(size: 17, weight: .semibold))
                            .foregroundStyle(Theme.text)
                            .frame(width: 36, height: 36)
                            .iconBox()
                        VStack(alignment: .leading, spacing: 2) {
                            Text(LocalizedStringKey(point.title))
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(Theme.text)
                            Text(LocalizedStringKey(point.detail)).prose()
                                .font(.subheadline)
                                .foregroundStyle(Theme.sub)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(16)
            .card()
        }
    }
}

/// The picture at the top of a page: a big symbol on a tile, with a small one on its corner.
private struct Hero: View {
    let symbol: String
    let badge: String?

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            Image(systemName: symbol)
                .font(.system(size: 44, weight: .medium))
                .foregroundStyle(Theme.text)
                .frame(width: 104, height: 104)
                .iconBox(big: true)
            if let badge {
                Image(systemName: badge)
                    .font(.system(size: 17, weight: .bold))
                    .foregroundStyle(Theme.onAccent)
                    .frame(width: 38, height: 38)
                    .background(Theme.accent, in: Circle())
                    .overlay(Circle().stroke(Theme.bg, lineWidth: 4))
                    .offset(x: 12, y: 12)
            }
        }
        .padding(.bottom, badge == nil ? 0 : 12)
        .accessibilityHidden(true)
    }
}

/// A page that scrolls when it does not fit (small iPhones, big text) and sits in the middle when it does.
private struct Fill<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                content
                    .padding(.horizontal, 24)
                    .padding(.vertical, 12)
                    .frame(maxWidth: 520)
                    .frame(maxWidth: .infinity, minHeight: geo.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
    }
}

/// One of the two big buttons of the choice.
private struct Choice: View {
    let icon: String
    let title: String
    let detail: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: icon)
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(Theme.text)
                    .frame(width: 40, height: 40)
                    .iconBox()
                VStack(alignment: .leading, spacing: 4) {
                    Text(LocalizedStringKey(title))
                        .font(.headline)
                        .foregroundStyle(Theme.text)
                    Text(LocalizedStringKey(detail)).prose()
                        .font(.footnote)
                        .foregroundStyle(Theme.sub)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Theme.sub)
                    .padding(.top, 12)
            }
            .padding(16)
            .card()
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
