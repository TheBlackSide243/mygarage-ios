import PhotosUI
import QuickLook
import SwiftUI
import UIKit
import UniformTypeIdentifiers
import VisionKit

// MARK: Vehicle picture

/// The photo of a vehicle, or its kind drawn in a garage. It fills the space it is given: the
/// screen that shows it gives it a size and a shape.
struct VehiclePicture: View {
    @Environment(Garage.self) private var garage
    let vehicle: Vehicle
    /// The longer side of the photo loaded.
    var side: CGFloat = 1400

    var body: some View {
        Group {
            if let photo = vehicle.photo, let image = garage.thumbnail(of: photo, side: side) {
                Color.black.overlay(Image(uiImage: image).resizable().scaledToFill())
            } else {
                GarageArt(kind: vehicle.kind)
            }
        }
        .clipped()
        .accessibilityHidden(true)
    }
}

/// A vehicle without a photo: a car, a motorbike or a van drawn in a garage, the shutter behind
/// and its reflection on the floor. The same drawings as the site.
struct GarageArt: View {
    let kind: String

    private var image: String {
        switch kind {
        case "moto", "scooter": "ArtMoto"
        case "van", "camper": "ArtVan"
        default: "ArtCar"
        }
    }

    var body: some View {
        GeometryReader { g in
            let w = g.size.width
            let h = g.size.height
            let floor = h * 0.62
            let width = min(w * 0.78, 660)
            ZStack(alignment: .topLeading) {
                LinearGradient(stops: [.init(color: Color(hex: 0x3a3f48), location: 0), .init(color: Color(hex: 0x17191d), location: 0.62),
                                       .init(color: Color(hex: 0x17191d), location: 1)], startPoint: .top, endPoint: .bottom)
                // The slats of the shutter.
                Canvas { context, size in
                    let step = size.height * 0.124
                    let dark = max(1, size.height * 0.005)
                    var y = size.height * 0.116
                    while y < size.height * 0.62 {
                        context.fill(Path(CGRect(x: 0, y: y, width: size.width, height: dark)), with: .color(.black.opacity(0.24)))
                        context.fill(Path(CGRect(x: 0, y: y + dark, width: size.width, height: 1)), with: .color(.white.opacity(0.05)))
                        y += step
                    }
                }
                LinearGradient(colors: [Color(hex: 0x22252a), Color(hex: 0x08090a)], startPoint: .top, endPoint: .bottom)
                    .frame(width: w, height: max(0, h - floor))
                    .offset(y: floor)
                // The lamp of the garage.
                RadialGradient(colors: [.white.opacity(0.28), .white.opacity(0)], center: .top, startRadius: 0, endRadius: max(w * 0.62, 1))
                    .frame(width: w, height: h * 0.7)
                Image(image).resizable().aspectRatio(400.0 / 260.0, contentMode: .fit)
                    .frame(width: width)
                    .position(x: w / 2, y: floor - 0.3625 * width + width * 0.325)
            }
        }
        .background(Color(hex: 0x17191d))
        .clipped()
    }
}

/// An Italian plate: white, the blue bands at the two ends, in the face of road signs, with the
/// spaces of the real ones (FX 482 KM, AB 12345).
struct PlateView: View {
    let plate: String
    var big = false

    private var spaced: String {
        let raw = plate.uppercased().filter { !$0.isWhitespace }
        let chars = Array(raw)
        let letters = { (range: Range<Int>) in chars[range].allSatisfy { $0.isLetter && $0.isASCII } }
        let digits = { (range: Range<Int>) in chars[range].allSatisfy { $0.isNumber && $0.isASCII } }
        if chars.count == 7, letters(0..<2), digits(2..<5), letters(5..<7) {
            return String(chars[0..<2]) + " " + String(chars[2..<5]) + " " + String(chars[5..<7])
        }
        if chars.count == 7, letters(0..<2), digits(2..<7) {
            return String(chars[0..<2]) + " " + String(chars[2..<7])
        }
        return raw
    }

    var body: some View {
        let band = LinearGradient(colors: [Color(hex: 0x2458d6), Color(hex: 0x153e9e)], startPoint: .top, endPoint: .bottom)
        let height: CGFloat = big ? 27 : 22
        HStack(spacing: 0) {
            band.frame(width: big ? 9 : 7)
            Text(spaced)
                .font(.custom("DINAlternate-Bold", fixedSize: big ? 18 : 15))
                .tracking(0.8)
                .foregroundStyle(Color(hex: 0x101114))
                .lineLimit(1)
                .padding(.horizontal, big ? 7 : 5)
            band.frame(width: big ? 9 : 7)
        }
        .frame(height: height)
        .background(Color(hex: 0xf6f6f3))
        .clipShape(RoundedRectangle(cornerRadius: big ? 5 : 4, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: big ? 5 : 4, style: .continuous).strokeBorder(.black.opacity(0.45), lineWidth: 1))
        .shadow(color: .black.opacity(0.3), radius: 3, x: 0, y: 2)
        .fixedSize()
        .accessibilityLabel(Text("Targa \(plate)"))
    }
}

// MARK: Wikipedia

/// Pictures of the model found on Wikipedia by the server: a tap takes one.
struct WikiPhotoSheet: View {
    @Environment(SyncService.self) private var sync
    @Environment(\.dismiss) private var dismiss
    let vehicle: Vehicle
    /// The file taken, its credit and its page on Wikimedia Commons.
    var onPick: (FileRef, String, String?) -> Void

    @State private var photos: [SyncService.WikiPhoto] = []
    @State private var loading = true
    @State private var taking: String?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if loading {
                        HStack(spacing: 10) {
                            ProgressView()
                            Text("Cerco su Wikipedia…").foregroundStyle(Theme.sub)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 40)
                    } else if photos.isEmpty {
                        EmptyNote(symbol: "photo", title: "Nessuna foto trovata",
                                  text: error ?? String(localized: "Controlla marca e modello, o usa una tua foto."))
                    } else {
                        Text("Scegli quella che gli somiglia di più.").font(.subheadline).foregroundStyle(Theme.sub)
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 12) {
                            ForEach(photos) { photo in
                                Button { take(photo) } label: { cell(photo) }
                                    .buttonStyle(PressStyle())
                                    .disabled(taking != nil)
                            }
                        }
                        if let error { Text(error).font(.footnote).foregroundStyle(Theme.ink(.overdue)) }
                    }
                    Text("Per cercare, il server manda a Wikipedia solo marca e modello: mai la targa. Le foto di Wikipedia sono libere e portano il nome di chi le ha fatte.")
                        .font(.footnote).foregroundStyle(Theme.sub)
                }
                .padding(16)
            }
            .screen()
            .navigationTitle("Foto da Wikipedia")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { dismiss() } }
            }
            .task { await search() }
        }
    }

    private func cell(_ photo: SyncService.WikiPhoto) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.black.frame(height: 112)
                .overlay {
                    if let data = photo.preview, let image = UIImage(data: data) {
                        Image(uiImage: image).resizable().scaledToFill()
                    } else {
                        Image(systemName: "photo").foregroundStyle(Theme.sub)
                    }
                }
                .clipped()
                .overlay {
                    if taking == photo.id {
                        Color.black.opacity(0.55).overlay(ProgressView().tint(.white))
                    }
                }
            VStack(alignment: .leading, spacing: 2) {
                Text(photo.title).font(.footnote.weight(.semibold)).foregroundStyle(Theme.text).lineLimit(1)
                Text(photo.credit.replacingOccurrences(of: "Foto: ", with: "")).font(.caption2).foregroundStyle(Theme.sub)
                    .lineLimit(2).multilineTextAlignment(.leading)
            }
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(Theme.panel)
        .clipShape(Theme.roundSmall)
    }

    private func search() async {
        do {
            photos = try await sync.wikiPhotos(for: vehicle)
        } catch {
            self.error = error.localizedDescription
        }
        loading = false
    }

    private func take(_ photo: SyncService.WikiPhoto) {
        taking = photo.id
        error = nil
        Task {
            do {
                let taken = try await sync.take(photo)
                onPick(taken.file, taken.credit, taken.source)
                dismiss()
            } catch {
                self.error = error.localizedDescription
                taking = nil
            }
        }
    }
}

// MARK: Papers

/// A paper of the vehicle (the registration certificate, the policy…): what it is, and its photos
/// or its PDF.
struct DocumentEditor: View {
    @Environment(Garage.self) private var garage
    @Environment(\.dismiss) private var dismiss
    let vehicle: Vehicle
    @State private var label: String
    @State private var title = ""
    @State private var files: [FileRef] = []
    @State private var source: AttachSource?
    @State private var error: String?

    init(vehicle: Vehicle) {
        self.vehicle = vehicle
        // The registration certificate first; once it is there, something else.
        _label = State(initialValue: vehicle.documents.contains { $0.label == "registration" } ? "other" : "registration")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Che documento è", selection: $label) {
                        ForEach(Catalog.documentKinds) { Text(LocalizedStringKey($0.name)).tag($0.key) }
                    }
                    if label == "other" {
                        TextField("Nome (es. Certificato di conformità)", text: $title)
                    }
                }
                .rows()
                Section {
                    if !files.isEmpty {
                        FileGrid(files: files, onRemove: { file in
                            garage.discard([file])
                            files.removeAll { $0 == file }
                        })
                    }
                    Menu {
                        AttachButtons(source: $source, scanLabel: "Scansiona il documento")
                    } label: {
                        Label("Aggiungi foto o PDF", systemImage: "plus")
                    }
                } header: {
                    Text("Foto o PDF")
                } footer: {
                    Text("Per il libretto bastano le foto delle pagine, o la scansione in PDF.")
                }
                .rows()
                if let error {
                    Section { Text(error).foregroundStyle(Theme.ink(.overdue)) }.rows()
                }
            }
            .formStyled()
            .navigationTitle("Documento")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annulla") {
                        garage.discard(files)
                        dismiss()
                    }
                }
                ToolbarItem(placement: .confirmationAction) { Button("Salva") { save() }.fontWeight(.semibold) }
            }
            .attachSource($source) { added in files.append(contentsOf: added) }
        }
    }

    private func save() {
        error = nil
        guard !files.isEmpty else {
            error = String(localized: "Aggiungi almeno una foto o un PDF.")
            return
        }
        let name = title.trimmingCharacters(in: .whitespaces)
        if label == "other" && name.isEmpty {
            error = String(localized: "Scrivi che documento è.")
            return
        }
        guard var v = garage.vehicle(vehicle.id) else {
            dismiss()
            return
        }
        v.documents += files.map { FileRef(id: $0.id, type: $0.type, name: $0.name, label: label, title: label == "other" ? name : nil) }
        garage.save(v)
        dismiss()
    }
}

// MARK: Chips

/// Lays its children in rows, as many as fit on each.
struct Flow: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width {
                y += row + spacing
                x = 0
                row = 0
            }
            x += size.width + spacing
            row = max(row, size.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: proposal.width ?? widest, height: y + row)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, row: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX {
                y += row + spacing
                x = bounds.minX
                row = 0
            }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            row = max(row, size.height)
        }
    }
}

/// A choice that can be on or off: filled in the accent when on.
struct Chip: View {
    let title: String
    let on: Bool
    var dashed = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                if on { Image(systemName: "checkmark").font(.caption2.weight(.bold)) }
                Text(LocalizedStringKey(title)).font(.caption.weight(.semibold))
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
            .foregroundStyle(on ? Theme.onAccent : Theme.text)
            .background(on ? Theme.accent : Theme.track, in: Capsule())
            .overlay(Capsule().strokeBorder(dashed && !on ? Theme.sub.opacity(0.6) : Color.clear, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

// MARK: Files

/// Photos and invoices as small pictures: a tap opens them full screen (Quick Look).
struct FileGrid: View {
    @Environment(Garage.self) private var garage
    let files: [FileRef]
    /// When given, each file has a button to take it away.
    var onRemove: ((FileRef) -> Void)?
    @State private var preview: URL?

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 86), spacing: 10)], spacing: 10) {
            ForEach(files) { file in
                VStack(spacing: 4) {
                    Button { preview = garage.url(of: file) } label: {
                        ZStack {
                            Theme.deep
                            if let image = garage.thumbnail(of: file, side: 300) {
                                Image(uiImage: image).resizable().scaledToFill()
                            } else {
                                Image(systemName: file.isPDF ? "doc.text" : "photo").font(.title3).foregroundStyle(Theme.sub)
                            }
                            if file.isPDF {
                                VStack {
                                    Spacer()
                                    Text("PDF").font(.caption2.weight(.bold)).padding(.horizontal, 6).padding(.vertical, 2)
                                        .background(Theme.accent, in: Capsule()).foregroundStyle(Theme.onAccent)
                                        .padding(5)
                                }
                            }
                        }
                        .frame(height: 86)
                        .clipShape(Theme.roundSmall)
                    }
                    .buttonStyle(PressStyle())
                    .accessibilityLabel(Text(file.isPDF ? (file.name ?? String(localized: "Fattura PDF")) : String(localized: "Foto")))
                    if let onRemove {
                        Button(role: .destructive) { onRemove(file) } label: { Text("Togli").font(.caption2) }
                            .buttonStyle(.borderless)
                            .tint(Theme.ink(.overdue))
                    } else if let name = file.name, file.isPDF {
                        Text(name).font(.caption2).foregroundStyle(Theme.sub).lineLimit(1)
                    }
                }
            }
        }
        .quickLookPreview($preview)
    }
}

/// Where new photos and invoices come from.
enum AttachSource: Identifiable {
    case camera, library, scanner, files
    var id: Self { self }
}

/// The buttons of a menu that adds photos and invoices: they only pick the source, the screen
/// presents it (presentations hung on toolbar items do not always show).
struct AttachButtons: View {
    @Binding var source: AttachSource?
    /// Photos only (the picture of a vehicle).
    var photosOnly = false
    /// What the scanner is for: an invoice, or a paper of the vehicle.
    var scanLabel = "Scansiona la fattura"

    var body: some View {
        if CameraPicker.isAvailable {
            Button { source = .camera } label: { Label("Scatta una foto", systemImage: "camera") }
        }
        Button { source = .library } label: { Label("Scegli dalle foto", systemImage: "photo.on.rectangle") }
        if !photosOnly {
            if VNDocumentCameraViewController.isSupported {
                Button { source = .scanner } label: { Label(LocalizedStringKey(scanLabel), systemImage: "doc.viewfinder") }
            }
            Button { source = .files } label: { Label("Scegli un PDF", systemImage: "folder") }
        }
    }
}

/// Presents the camera, the photo library, the document scanner or the file picker when `source`
/// is set, stores what comes back in the garage and hands the files over.
struct AttachPresenter: ViewModifier {
    @Environment(Garage.self) private var garage
    @Binding var source: AttachSource?
    var multiple: Bool
    var onFiles: ([FileRef]) -> Void

    @State private var picked: [PhotosPickerItem] = []

    private func shown(_ which: AttachSource) -> Binding<Bool> {
        Binding(get: { source == which }, set: { if !$0, source == which { source = nil } })
    }

    func body(content: Content) -> some View {
        content
            .photosPicker(isPresented: shown(.library), selection: $picked, maxSelectionCount: multiple ? 20 : 1,
                          selectionBehavior: .ordered, matching: .images)
            .onChange(of: picked) { _, items in
                guard !items.isEmpty else { return }
                picked = []
                Task {
                    var files: [FileRef] = []
                    for item in items {
                        if let data = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: data),
                           let file = garage.store(image: image) {
                            files.append(file)
                        }
                    }
                    if !files.isEmpty { onFiles(files) }
                }
            }
            .fullScreenCover(isPresented: shown(.camera)) {
                CameraPicker { image in
                    source = nil
                    if let image, let file = garage.store(image: image) { onFiles([file]) }
                }
                .ignoresSafeArea()
            }
            .fullScreenCover(isPresented: shown(.scanner)) {
                DocumentScanner { pdf in
                    source = nil
                    let name = String(localized: "Scansione \(Day.text(Day.key()))")
                    if let pdf, let file = garage.store(data: pdf, type: "pdf", name: name) { onFiles([file]) }
                }
                .ignoresSafeArea()
            }
            .fileImporter(isPresented: shown(.files), allowedContentTypes: [.pdf, .image], allowsMultipleSelection: multiple) { result in
                guard case .success(let urls) = result else { return }
                var files: [FileRef] = []
                for url in urls {
                    let scoped = url.startAccessingSecurityScopedResource()
                    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                    guard let data = try? Data(contentsOf: url) else { continue }
                    if data.prefix(5) == Data("%PDF-".utf8) {
                        if let file = garage.store(data: data, type: "pdf", name: url.lastPathComponent) { files.append(file) }
                    } else if let image = UIImage(data: data), let file = garage.store(image: image) {
                        files.append(file)
                    }
                }
                if !files.isEmpty { onFiles(files) }
            }
    }
}

extension View {
    func attachSource(_ source: Binding<AttachSource?>, multiple: Bool = true, onFiles: @escaping ([FileRef]) -> Void) -> some View {
        modifier(AttachPresenter(source: source, multiple: multiple, onFiles: onFiles))
    }
}

/// The camera, full screen. Hands back the photo taken, or nothing when cancelled.
struct CameraPicker: UIViewControllerRepresentable {
    var onPick: (UIImage?) -> Void

    static var isAvailable: Bool { UIImagePickerController.isSourceTypeAvailable(.camera) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(onPick: onPick) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let onPick: (UIImage?) -> Void
        init(onPick: @escaping (UIImage?) -> Void) { self.onPick = onPick }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            onPick(info[.originalImage] as? UIImage)
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { onPick(nil) }
    }
}

/// The document scanner of iOS: the pages of an invoice, straightened, as one PDF.
struct DocumentScanner: UIViewControllerRepresentable {
    var onScan: (Data?) -> Void

    func makeUIViewController(context: Context) -> VNDocumentCameraViewController {
        let scanner = VNDocumentCameraViewController()
        scanner.delegate = context.coordinator
        return scanner
    }

    func updateUIViewController(_ controller: VNDocumentCameraViewController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(onScan: onScan) }

    final class Coordinator: NSObject, VNDocumentCameraViewControllerDelegate {
        let onScan: (Data?) -> Void
        init(onScan: @escaping (Data?) -> Void) { self.onScan = onScan }

        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
            var pages: [UIImage] = []
            for i in 0..<scan.pageCount { pages.append(Garage.thumbnail(scan.imageOfPage(at: i), side: 1800)) }
            onScan(Self.pdf(pages))
        }

        func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) { onScan(nil) }

        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) { onScan(nil) }

        /// The pages at the width of an A4 sheet (595 points), each as tall as it needs.
        static func pdf(_ pages: [UIImage]) -> Data? {
            guard !pages.isEmpty else { return nil }
            let width: CGFloat = 595
            let renderer = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: width, height: 842))
            return renderer.pdfData { context in
                for page in pages {
                    let height = width * page.size.height / max(page.size.width, 1)
                    let bounds = CGRect(x: 0, y: 0, width: width, height: height)
                    context.beginPage(withBounds: bounds, pageInfo: [:])
                    page.draw(in: bounds)
                }
            }
        }
    }
}

// MARK: Forms

extension View {
    /// A form in the colors of the app.
    func formStyled() -> some View {
        scrollContentBackground(.hidden)
            .background(Theme.bg.ignoresSafeArea())
    }

    /// The rows of a form section on the card color.
    func rows() -> some View {
        listRowBackground(Theme.panel)
    }
}

/// A text field for numbers, with what they count after them ("km", "€", "mesi").
struct NumberField: View {
    let title: String
    @Binding var text: String
    var unit: String = ""
    var decimal = false

    var body: some View {
        HStack {
            Text(LocalizedStringKey(title)).foregroundStyle(Theme.text)
            Spacer(minLength: 12)
            TextField("—", text: $text)
                .keyboardType(decimal ? .decimalPad : .numberPad)
                .multilineTextAlignment(.trailing)
                .monospacedDigit()
                .fontWeight(.semibold)
                .frame(maxWidth: 160)
            if !unit.isEmpty { Text(LocalizedStringKey(unit)).foregroundStyle(Theme.sub) }
        }
    }
}

/// A day that can be left empty: a switch, and the picker when it is on.
struct OptionalDay: View {
    let title: String
    @Binding var day: String?
    /// Up to a day (today, for what has already happened).
    var range: PartialRangeThrough<Date>?

    var body: some View {
        Toggle(LocalizedStringKey(title), isOn: Binding(
            get: { day != nil },
            set: { day = $0 ? (day ?? Day.key()) : nil }))
        if day != nil {
            DayPicker(title: String(localized: "Giorno"), day: Binding(get: { day ?? Day.key() }, set: { day = $0 }), range: range)
        }
    }
}

/// A day "YYYY-MM-DD" with the date picker of iOS.
struct DayPicker: View {
    let title: String
    @Binding var day: String
    var range: PartialRangeThrough<Date>?

    private var date: Binding<Date> {
        Binding(get: { Day.date(day) ?? Date() }, set: { day = Day.key($0) })
    }

    var body: some View {
        Group {
            if let range {
                DatePicker(LocalizedStringKey(title), selection: date, in: range, displayedComponents: .date)
            } else {
                DatePicker(LocalizedStringKey(title), selection: date, displayedComponents: .date)
            }
        }
        .tint(Theme.needle)
    }
}
