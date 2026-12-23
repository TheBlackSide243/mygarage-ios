import SwiftUI

extension Color {
    /// 0x0b0c0e → the color.
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255)
    }
}

/// The colors of one look of the app. Everything else (the shapes, the faces, the spacing) is the
/// same in both: the photo of the vehicle behind, a sheet of glass over it, one instrument.
struct Palette: Identifiable, Equatable {
    let id: String
    /// Its name in Settings.
    let name: String
    /// Light text on dark surfaces.
    let dark: Bool
    /// The page.
    let bg: Color
    /// A card on the page.
    let panel: Color
    /// A card on the glass sheet of a vehicle: it lets the photo through.
    let veil: Color
    /// What tints the glass over the photo.
    let glass: Color
    /// Sunk into the page: where you type.
    let deep: Color
    /// A control that is not the main one.
    let input: Color
    /// The line between two rows.
    let line: Color
    /// The empty part of a ring, a bar and the dial.
    let track: Color
    let text: Color
    let sub: Color
    /// The main button: ivory in the dark, ink in the light.
    let accent: Color
    /// What is written on it.
    let onAccent: Color
    /// The three lights of the instruments: all well, soon, late.
    let good: Color
    let warn: Color
    let bad: Color
    /// The same three for words, which need more contrast than a light does.
    let goodInk: Color
    let warnInk: Color
    let badInk: Color
    /// The needle of the dial, and the day chosen in a calendar.
    let needle: Color

    /// Dark, the look the app is born with.
    static let notte = Palette(
        id: "notte", name: "Notte", dark: true,
        bg: Color(hex: 0x0b0c0e), panel: Color(hex: 0x1a1b1e), veil: .white.opacity(0.07), glass: Color(hex: 0x131417).opacity(0.72),
        deep: Color(hex: 0x141518), input: Color(hex: 0x2a2b30), line: .white.opacity(0.08), track: .white.opacity(0.13),
        text: Color(hex: 0xf3f0e8), sub: Color(hex: 0xa4a7af), accent: Color(hex: 0xf3f0e8), onAccent: Color(hex: 0x111214),
        good: Color(hex: 0x30d158), warn: Color(hex: 0xffb000), bad: Color(hex: 0xff3b30),
        goodInk: Color(hex: 0x4ade80), warnInk: Color(hex: 0xffbe2e), badInk: Color(hex: 0xff6a60), needle: Color(hex: 0xff4b2b))
    /// Daylight: warm paper, dark ink.
    static let giorno = Palette(
        id: "giorno", name: "Giorno", dark: false,
        bg: Color(hex: 0xeceae4), panel: Color(hex: 0xf8f7f4), veil: .white.opacity(0.62), glass: Color(hex: 0xf4f3ef).opacity(0.74),
        deep: Color(hex: 0xe6e4dd), input: Color(hex: 0xe0ded7), line: .black.opacity(0.08), track: .black.opacity(0.11),
        text: Color(hex: 0x17181b), sub: Color(hex: 0x5f626b), accent: Color(hex: 0x17181b), onAccent: Color(hex: 0xf6f4ee),
        good: Color(hex: 0x1faa4b), warn: Color(hex: 0xf0a000), bad: Color(hex: 0xe5342a),
        goodInk: Color(hex: 0x167a37), warnInk: Color(hex: 0x8f5b00), badInk: Color(hex: 0xc5221a), needle: Color(hex: 0xe8391c))

    static let all = [notte, giorno]

    /// The look with this id; the light one of the first versions ("carta") stays light.
    static func named(_ id: String?) -> Palette {
        if id == "carta" { return giorno }
        return all.first { $0.id == id } ?? notte
    }
}

/// The look in use. The screens read its colors through `Theme`, and are drawn again when it changes.
@Observable final class Look {
    static let shared = Look()

    private(set) var palette: Palette

    private init() {
        // Also `-theme <id>` when the app is started, as the README pictures are taken.
        palette = Palette.named(UserDefaults.standard.string(forKey: Prefs.theme))
    }

    func choose(_ palette: Palette) {
        UserDefaults.standard.set(palette.id, forKey: Prefs.theme)
        self.palette = palette
    }
}

/// The look of the app. Surfaces are soft cards without an outline; what you press is a pill, the
/// main one in ivory. Words are in the system face; the numbers of the instruments and the plates
/// in the DIN face of road signs (`Font.din`).
enum Theme {
    private static var p: Palette { Look.shared.palette }

    static var isDark: Bool { p.dark }
    static var bg: Color { p.bg }
    static var panel: Color { p.panel }
    static var veil: Color { p.veil }
    static var glass: Color { p.glass }
    static var deep: Color { p.deep }
    static var line: Color { p.line }
    static var track: Color { p.track }
    static var input: Color { p.input }
    static var text: Color { p.text }
    static var sub: Color { p.sub }
    static var good: Color { p.good }
    static var bad: Color { p.bad }
    static var warn: Color { p.warn }
    static var accent: Color { p.accent }
    static var onAccent: Color { p.onAccent }
    static var needle: Color { p.needle }

    /// The light of how near something is: a dot, a ring, an arc.
    static func color(_ status: Status) -> Color {
        switch status {
        case .overdue: p.bad
        case .soon: p.warn
        case .ok, .done: p.good
        case .unknown, .paused: p.sub
        }
    }

    /// The same for words: late and soon stand out, the rest is quiet.
    static func ink(_ status: Status) -> Color {
        switch status {
        case .overdue: p.badInk
        case .soon: p.warnInk
        case .ok, .done, .unknown, .paused: p.sub
        }
    }

    /// The shape of a card.
    static let round = RoundedRectangle(cornerRadius: 24, style: .continuous)
    /// The same for small things: thumbnails, the tiles of the deadlines.
    static let roundSmall = RoundedRectangle(cornerRadius: 16, style: .continuous)

    /// Called once, before the first screen is made: nothing of the system's bars is changed.
    @MainActor static func dressBars() {}
}

extension Font {
    /// The big words of a screen: the name of a vehicle, the title of an empty page.
    static func display(_ style: Font.TextStyle) -> Font {
        .system(style, design: .default, weight: .heavy)
    }

    /// The numbers of the instruments and the plates, in the DIN face of road signs. It grows with
    /// the text size chosen in iOS, as `style` does.
    static func din(_ size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font {
        .custom("DINAlternate-Bold", size: size, relativeTo: style)
    }
}

extension View {
    /// A card: a soft surface with round corners.
    func card(_ fill: Color = Theme.panel) -> some View {
        background(fill, in: Theme.round)
    }

    /// The round patch behind a symbol. `big` for the ones that stand alone on a screen.
    func iconBox(big: Bool = false) -> some View {
        background(Theme.input, in: Circle())
    }

    /// The big words of a screen, pulled a little together.
    func hero() -> some View {
        tracking(-0.5)
    }

    /// What is to be read at length: nothing to change, the whole app is in the plain face.
    func prose() -> some View {
        self
    }

    /// A sheet of glass: what is behind shows through, blurred, in the tint of the look.
    func glass<S: Shape>(_ shape: S) -> some View {
        background {
            shape.fill(.ultraThinMaterial).overlay(shape.fill(Theme.glass))
        }
    }
}

/// The whole app in the look chosen: its ink on what the system draws, green switches, and light
/// or dark for the bars and the sheets. Its body reads the look, so it is applied again on a change.
struct Dressed: ViewModifier {
    func body(content: Content) -> some View {
        content
            .tint(Theme.accent)
            .toggleStyle(SwitchToggleStyle(tint: Theme.good))
            .preferredColorScheme(Theme.isDark ? .dark : .light)
    }
}

/// The two looks in Settings, each as a small picture of itself: its page, the sheet, the button.
struct ThemePicker: View {
    var body: some View {
        let current = Look.shared.palette
        HStack(spacing: 12) {
            ForEach(Palette.all) { palette in
                let selected = palette.id == current.id
                Button {
                    withAnimation(.easeInOut(duration: 0.3)) { Look.shared.choose(palette) }
                } label: {
                    VStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 7) {
                            Spacer(minLength: 0)
                            VStack(alignment: .leading, spacing: 6) {
                                Capsule().fill(palette.text).frame(width: 44, height: 5)
                                Capsule().fill(palette.sub.opacity(0.6)).frame(width: 64, height: 4)
                                Capsule().fill(palette.accent).frame(width: 36, height: 12)
                            }
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(palette.panel, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                        .padding(8)
                        .frame(height: 96)
                        .frame(maxWidth: .infinity)
                        .background(palette.bg, in: Theme.roundSmall)
                        .overlay(Theme.roundSmall.strokeBorder(selected ? Theme.text : Theme.line, lineWidth: selected ? 2 : 1))
                        HStack(spacing: 4) {
                            if selected { Image(systemName: "checkmark").font(.caption2.bold()) }
                            Text(LocalizedStringKey(palette.name)).font(.footnote.weight(selected ? .semibold : .regular))
                        }
                        .foregroundStyle(selected ? Theme.text : Theme.sub)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(LocalizedStringKey(palette.name)))
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: current.id)
    }
}

/// A part of a screen: its title above, what it holds in one card.
struct Panel<Content: View>: View {
    var title: String?
    var trailing: AnyView?
    /// On the glass sheet of a vehicle, where the card lets the photo through.
    var onGlass = false
    @ViewBuilder var content: Content

    init(_ title: String? = nil, trailing: AnyView? = nil, onGlass: Bool = false, @ViewBuilder content: () -> Content) {
        self.title = title
        self.trailing = trailing
        self.onGlass = onGlass
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if title != nil || trailing != nil {
                HStack(alignment: .center) {
                    if let title {
                        Text(LocalizedStringKey(title)).font(.title3.weight(.bold)).foregroundStyle(Theme.text)
                            .accessibilityAddTraits(.isHeader)
                    }
                    Spacer()
                    if let trailing { trailing }
                }
                .padding(.horizontal, 6)
            }
            VStack(alignment: .leading, spacing: 12) { content }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .card(onGlass ? Theme.veil : Theme.panel)
        }
    }
}

/// A small round button with a symbol: the plus of a section, the tick of a row.
struct RoundButton: View {
    let symbol: String
    let label: String
    var size: CGFloat = 36
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: size * 0.42, weight: .semibold)).foregroundStyle(Theme.text)
                .frame(width: size, height: size)
                .background(Theme.track, in: Circle())
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(label))
    }
}

/// A key/value row.
struct InfoRow: View {
    let label: String
    let value: String
    var color: Color = Theme.text

    init(_ label: String, _ value: String, color: Color = Theme.text) {
        self.label = label
        self.value = value
        self.color = color
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(LocalizedStringKey(label)).foregroundStyle(Theme.sub)
            Spacer(minLength: 12)
            Text(value).fontWeight(.semibold).foregroundStyle(color).multilineTextAlignment(.trailing).textSelection(.enabled)
                .fixedSize(horizontal: false, vertical: true)
        }
        .font(.subheadline)
    }
}

/// The main action of a screen: the ivory pill. It gives a little under the finger.
struct PrimaryButtonStyle: ButtonStyle {
    var color: Color = Theme.accent

    func makeBody(configuration: Configuration) -> some View {
        Face(configuration: configuration, color: color)
    }

    private struct Face: View {
        let configuration: ButtonStyleConfiguration
        let color: Color
        @Environment(\.isEnabled) private var enabled

        var body: some View {
            configuration.label
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 15)
                .padding(.horizontal, 16)
                .background(color, in: Capsule())
                .foregroundStyle(color == Theme.accent ? Theme.onAccent : Color.white)
                .opacity(enabled ? (configuration.isPressed ? 0.85 : 1) : 0.4)
                .scaleEffect(configuration.isPressed ? 0.98 : 1)
                .animation(.snappy(duration: 0.15), value: configuration.isPressed)
        }
    }
}

/// A card that opens something (a vehicle): it gives a little under the finger.
struct PressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .opacity(configuration.isPressed ? 0.88 : 1)
            .animation(.snappy(duration: 0.18), value: configuration.isPressed)
    }
}

/// The other actions: a quiet pill. In another color (red for what deletes) the words take that
/// color. `wide` fills the row, beside a main button.
struct SecondaryButtonStyle: ButtonStyle {
    var color: Color = Theme.accent
    var wide = false

    func makeBody(configuration: Configuration) -> some View {
        Face(configuration: configuration, color: color, wide: wide)
    }

    private struct Face: View {
        let configuration: ButtonStyleConfiguration
        let color: Color
        let wide: Bool
        @Environment(\.isEnabled) private var enabled

        var body: some View {
            configuration.label
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .frame(maxWidth: wide ? .infinity : nil)
                .padding(.vertical, wide ? 15 : 9)
                .padding(.horizontal, 16)
                .background(Theme.track.opacity(configuration.isPressed ? 0.6 : 1), in: Capsule())
                .foregroundStyle(color == Theme.accent ? Theme.text : color)
                .opacity(enabled ? 1 : 0.4)
        }
    }
}

/// A text field: its name above, the pill to type in.
struct Field: View {
    let title: String
    @Binding var text: String
    var prompt: String = ""
    var secure = false
    var keyboard: UIKeyboardType = .default

    /// Passwords, addresses and user names: no capitals or corrections.
    private var plain: Bool { secure || ([.URL, .emailAddress, .asciiCapable] as [UIKeyboardType]).contains(keyboard) }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(LocalizedStringKey(title)).font(.footnote.weight(.semibold)).foregroundStyle(Theme.sub)
            Group {
                if secure { SecureField(LocalizedStringKey(prompt), text: $text) } else { TextField(LocalizedStringKey(prompt), text: $text) }
            }
            .keyboardType(keyboard)
            .textInputAutocapitalization(plain ? .never : .sentences)
            .autocorrectionDisabled(plain)
            .padding(.vertical, 13)
            .padding(.horizontal, 16)
            .background(Theme.track, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
    }
}

/// A red banner for the last error, dismissable.
struct ErrorBanner: View {
    @Binding var error: String?

    var body: some View {
        if let error {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Theme.bad)
                Text(error).font(.footnote).foregroundStyle(Theme.text).textSelection(.enabled)
                Spacer()
                Button { self.error = nil } label: { Image(systemName: "xmark").foregroundStyle(Theme.sub) }
                    .accessibilityLabel(Text("Chiudi"))
            }
            .padding(14)
            .background(Theme.bg, in: Theme.roundSmall)
            .background(Theme.bad.opacity(0.22), in: Theme.roundSmall)
            .overlay(Theme.roundSmall.strokeBorder(Theme.bad.opacity(0.5), lineWidth: 1))
        }
    }
}

/// One number of the garage, big, with what it counts under it.
struct StatTile: View {
    let value: String
    let label: String
    var symbol: String?
    var color: Color = Theme.text
    var onGlass = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let symbol {
                Image(systemName: symbol).font(.footnote.weight(.semibold)).foregroundStyle(Theme.sub)
                    .padding(.bottom, 2)
                    .accessibilityHidden(true)
            }
            Text(value).font(.din(23, relativeTo: .title2)).foregroundStyle(color)
                .contentTransition(.numericText())
                .animation(.snappy(duration: 0.3), value: value)
                .lineLimit(1).minimumScaleFactor(0.5)
                // A long amount is drawn smaller: the row keeps its height, so the tiles stay level.
                .frame(minHeight: 28, alignment: .leading)
            Text(LocalizedStringKey(label)).font(.caption).foregroundStyle(Theme.sub)
                .lineLimit(1).minimumScaleFactor(0.65)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 12)
        .padding(.horizontal, 14)
        .background(onGlass ? Theme.veil : Theme.panel, in: Theme.roundSmall)
        .accessibilityElement(children: .combine)
    }
}

/// A lit dot in the color of how near something is.
struct StatusDot: View {
    let color: Color
    var body: some View {
        Circle().fill(color).frame(width: 7, height: 7).shadow(color: color.opacity(0.9), radius: 4)
    }
}

/// A bar that fills: a share of the spending.
struct Bar: View {
    let value: Double
    var color: Color = Theme.accent
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Theme.track)
                Capsule().fill(color).frame(width: max(6, max(0, min(1, value)) * g.size.width))
                    .animation(.snappy(duration: 0.4), value: value)
            }
        }
        .frame(height: 6)
    }
}

/// How much of an interval is gone, as a small open ring in the color of how near its end is.
struct Ring: View {
    var used: Double?
    let status: Status
    var size: CGFloat = 32

    var body: some View {
        let width = size * 0.115
        let part = status == .unknown || status == .paused ? 0 : max(0, min(1, used ?? 0))
        ZStack {
            Circle().trim(from: 0, to: 0.75)
                .stroke(Theme.track, style: StrokeStyle(lineWidth: width, lineCap: .round))
            if part > 0.01 {
                Circle().trim(from: 0, to: 0.75 * part)
                    .stroke(Theme.color(status), style: StrokeStyle(lineWidth: width, lineCap: .round))
            }
        }
        .rotationEffect(.degrees(135))
        .padding(width / 2)
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

extension View {
    /// The background of every screen.
    func screen() -> some View {
        self.scrollContentBackground(.hidden)
            .background(Theme.bg.ignoresSafeArea())
    }
}

/// How near something is, as a small tinted label: Scaduto, Presto, In regola…
struct StatusPill: View {
    let status: Status

    var body: some View {
        Text(status.label)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .foregroundStyle(status == .ok || status == .done ? Theme.sub : Theme.ink(status))
            .background(Theme.color(status).opacity(status == .ok || status == .done ? 0.12 : 0.18), in: Capsule())
    }
}

/// Text that says nothing is there yet, with a symbol and what to do.
struct EmptyNote: View {
    let symbol: String
    let title: String
    let text: String

    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: symbol).font(.title2).foregroundStyle(Theme.text)
                .frame(width: 64, height: 64).iconBox(big: true)
                .padding(.bottom, 4)
            Text(LocalizedStringKey(title)).font(.title3.weight(.bold)).foregroundStyle(Theme.text)
            Text(LocalizedStringKey(text)).font(.subheadline).foregroundStyle(Theme.sub).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 32)
        .padding(.horizontal, 18)
    }
}

// MARK: The instrument

/// What the dial shows: how far along an interval, on a scale that goes a fifth past its limit.
struct DialScale: Equatable {
    /// The end of the scale.
    var full: Double
    /// The limit: where the red begins.
    var due: Double
    /// Where the amber begins.
    var soon: Double
    /// Where the needle is.
    var value: Double
    /// Between two numbers, and between two marks.
    var major: Double
    var minor: Double
    var unit: String
    /// The numbers are written divided by this (km × 1000).
    var div: Double

    private static let kmSteps: [(Double, Double)] = [(1000, 200), (2000, 500), (5000, 1000), (10000, 2000), (20000, 5000),
                                                      (50000, 10000), (100000, 20000), (200000, 50000)]
    private static let monthSteps: [(Double, Double)] = [(1, 0.5), (2, 1), (3, 1), (6, 2), (12, 3), (24, 6), (60, 12)]

    private static func steps(_ full: Double, _ list: [(Double, Double)]) -> (Double, Double) {
        list.first { full / $0.0 <= 6 } ?? list[list.count - 1]
    }

    /// Whether the next service is counted by time: no km limit, the date already passed (and the
    /// km not), or the date comes before the day the km will be reached.
    static func byTime(_ s: TaskState) -> Bool {
        guard let days = s.daysLeft else { return false }
        guard let kmLeft = s.kmLeft else { return true }
        if days < 0 && kmLeft > 0 { return true }
        if let due = s.dueDay, let predicted = s.predicted, due < predicted, kmLeft > 0 { return true }
        return false
    }

    /// The instrument of a plan entry: the km (or the months) since it was last done; amber
    /// before the limit, red after it. Nil when the entry has no interval to count.
    init?(task: PlanItem, state s: TaskState) {
        if DialScale.byTime(s), let months = task.everyMonths, months > 0, let daysLeft = s.daysLeft {
            let due = Double(months)
            var perMonth = 30.44
            if let last = s.last?.day, let dueDay = s.dueDay { perMonth = Double(Day.between(last, dueDay)) / due }
            if perMonth <= 0 { perMonth = 30.44 }
            let (major, minor) = DialScale.steps(due * 1.2, DialScale.monthSteps)
            self.init(full: due * 1.2, due: due, soon: Swift.max(0, due - 30 / perMonth),
                      value: Swift.max(0, due - Double(daysLeft) / perMonth), major: major, minor: minor,
                      unit: String(localized: "mesi"), div: 1)
        } else if let kmLeft = s.kmLeft, let every = task.everyKm, every > 0 {
            let due = Double(every)
            let (major, minor) = DialScale.steps(due * 1.2, DialScale.kmSteps)
            self.init(full: due * 1.2, due: due, soon: due - Swift.min(1500, Swift.max(300, (due * 0.1).rounded())),
                      value: Swift.max(0, due - Double(kmLeft)), major: major, minor: minor,
                      unit: String(localized: "km × 1000"), div: 1000)
        } else {
            return nil
        }
    }

    init(full: Double, due: Double, soon: Double, value: Double, major: Double, minor: Double, unit: String, div: Double) {
        self.full = full
        self.due = due
        self.soon = soon
        self.value = value
        self.major = major
        self.minor = minor
        self.unit = unit
        self.div = div
    }

    /// Where a value is on the half circle: -90° at the left end, 90° at the right one.
    func angle(_ v: Double) -> Double {
        -90 + Swift.min(Swift.max(v, 0), full) / full * 180
    }
}

/// Half a dial with its marks, its numbers and the needle, which rises from zero when it appears.
struct Dial: View {
    let gauge: DialScale
    @State private var risen = false
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        // Read here, so that the dial is drawn again when the look changes.
        let track = Theme.track, warn = Theme.warn, bad = Theme.bad, ink = Theme.text, quiet = Theme.sub, needle = Theme.needle
        Canvas { context, size in
            let k = Double(size.width) / 200
            let center = CGPoint(x: 100 * k, y: 100 * k)
            // A point on the dial; 0° is up, clockwise.
            func point(_ radius: Double, _ degrees: Double) -> CGPoint {
                let a = (degrees - 90) * Double.pi / 180
                let x: Double = 100 * k + radius * k * cos(a)
                let y: Double = 100 * k + radius * k * sin(a)
                return CGPoint(x: x, y: y)
            }
            func arc(_ from: Double, _ to: Double) -> Path {
                var path = Path()
                path.addArc(center: center, radius: CGFloat(90 * k), startAngle: .degrees(from - 90), endAngle: .degrees(to - 90), clockwise: false)
                return path
            }
            context.stroke(arc(-90, 90), with: .color(track), lineWidth: CGFloat(3 * k))
            if gauge.due > gauge.soon {
                context.stroke(arc(gauge.angle(gauge.soon), gauge.angle(gauge.due)), with: .color(warn), lineWidth: CGFloat(3.5 * k))
            }
            context.stroke(arc(gauge.angle(gauge.due), 90), with: .color(bad), lineWidth: CGFloat(3.5 * k))

            let each = Swift.max(1, Int((gauge.major / gauge.minor).rounded()))
            var i = 0
            while Double(i) * gauge.minor <= gauge.full + 1e-9 {
                let v = Double(i) * gauge.minor
                let isMajor = i % each == 0
                let degrees = gauge.angle(v)
                var tick = Path()
                tick.move(to: point(isMajor ? 73 : 79, degrees))
                tick.addLine(to: point(86, degrees))
                let color = v > gauge.due ? bad : ink
                let thick: Double = isMajor ? 2.4 : 1.2
                context.stroke(tick, with: .color(color.opacity(isMajor ? 1 : 0.5)), lineWidth: CGFloat(thick * k))
                if isMajor {
                    let number = (v / gauge.div * 10).rounded() / 10
                    let label = number == number.rounded() ? String(Int(number)) : String(number).replacingOccurrences(of: ".", with: ",")
                    let text = Text(label).font(.custom("DINAlternate-Bold", fixedSize: CGFloat(15 * k))).foregroundColor(ink)
                    context.draw(text, at: point(59, degrees), anchor: .center)
                }
                i += 1
            }
            let unit = Text(gauge.unit).font(.system(size: CGFloat(8 * k), weight: .semibold)).foregroundColor(quiet)
            context.draw(unit, at: CGPoint(x: 100 * k, y: 70 * k), anchor: .center)
        }
        .overlay {
            GeometryReader { g in
                let k = g.size.width / 200
                ZStack {
                    Needle().fill(needle)
                        .shadow(color: .black.opacity(0.45), radius: 1.5 * k, x: 0, y: 1 * k)
                        .rotationEffect(.degrees(risen ? gauge.angle(gauge.value) : -90), anchor: UnitPoint(x: 0.5, y: 100.0 / 112.0))
                    Circle().fill(Color(hex: 0x2b2d32)).overlay(Circle().strokeBorder(.white.opacity(0.28), lineWidth: 1))
                        .frame(width: 19 * k, height: 19 * k).position(x: 100 * k, y: 100 * k)
                    Circle().fill(Color(hex: 0x08090a)).frame(width: 6 * k, height: 6 * k).position(x: 100 * k, y: 100 * k)
                }
            }
        }
        .aspectRatio(200.0 / 112.0, contentMode: .fit)
        .onAppear {
            if still {
                risen = true
            } else {
                withAnimation(.spring(response: 0.9, dampingFraction: 0.62).delay(0.15)) { risen = true }
            }
        }
        .animation(.spring(response: 0.6, dampingFraction: 0.75), value: gauge.value)
        .accessibilityHidden(true)
    }

    /// The needle pointing up, in the 200 × 112 box of the dial.
    private struct Needle: Shape {
        func path(in rect: CGRect) -> Path {
            let k = rect.width / 200
            var path = Path()
            path.move(to: CGPoint(x: 97.4 * k, y: 106 * k))
            path.addLine(to: CGPoint(x: 99.4 * k, y: 22 * k))
            path.addLine(to: CGPoint(x: 100.6 * k, y: 22 * k))
            path.addLine(to: CGPoint(x: 102.6 * k, y: 106 * k))
            path.closeSubpath()
            return path
        }
    }
}
