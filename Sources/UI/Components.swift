import PhotosUI
import QuickLook
import SwiftUI
import UIKit
import UniformTypeIdentifiers
import VisionKit

// MARK: Vehicle picture

/// The photo of a vehicle, or its kind drawn on the stage.
struct VehiclePicture: View {
    @Environment(Garage.self) private var garage
    let vehicle: Vehicle
    var height: CGFloat = 120

    var body: some View {
        ZStack {
            Theme.stage
            if let photo = vehicle.photo, let image = garage.thumbnail(of: photo, side: 900) {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Image(systemName: Catalog.symbol(ofKind: vehicle.kind))
                    .font(.system(size: height * 0.32, weight: .regular))
                    .foregroundStyle(Theme.accent)
            }
        }
        .frame(height: height)
        .frame(maxWidth: .infinity)
        .clipShape(Theme.round)
        .overlay(Theme.round.strokeBorder(Theme.line, lineWidth: 1))
        .accessibilityHidden(true)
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
            .background(on ? Theme.accent : Theme.input, in: Capsule())
            .overlay(Capsule().strokeBorder(on ? Color.clear : Theme.line, style: StrokeStyle(lineWidth: 1, dash: dashed ? [4, 3] : [])))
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
                        .overlay(Theme.roundSmall.strokeBorder(Theme.line, lineWidth: 1))
                    }
                    .buttonStyle(PressStyle())
                    .accessibilityLabel(Text(file.isPDF ? (file.name ?? String(localized: "Fattura PDF")) : String(localized: "Foto")))
                    if let onRemove {
                        Button(role: .destructive) { onRemove(file) } label: { Text("Togli").font(.caption2) }
                            .buttonStyle(.borderless)
                            .tint(Theme.bad)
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

    var body: some View {
        if CameraPicker.isAvailable {
            Button { source = .camera } label: { Label("Scatta una foto", systemImage: "camera") }
        }
        Button { source = .library } label: { Label("Scegli dalle foto", systemImage: "photo.on.rectangle") }
        if !photosOnly {
            if VNDocumentCameraViewController.isSupported {
                Button { source = .scanner } label: { Label("Scansiona la fattura", systemImage: "doc.viewfinder") }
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
        if let range {
            DatePicker(LocalizedStringKey(title), selection: date, in: range, displayedComponents: .date)
        } else {
            DatePicker(LocalizedStringKey(title), selection: date, displayedComponents: .date)
        }
    }
}
