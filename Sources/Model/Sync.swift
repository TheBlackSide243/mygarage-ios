import Foundation
import Observation
import Security
import UIKit

/// The token for the server, in the Keychain (this device only).
enum Keychain {
    static let defaultService = "win.shadowbyte.mygarage.server"

    static func read(service: String = defaultService) -> String? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                    kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func write(_ token: String?, service: String = defaultService) {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
        SecItemDelete(base as CFDictionary)
        guard let token, let data = token.data(using: .utf8) else { return }
        var add = base
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }
}

/// Keeps the garage the same as on the MyGarage server on the NAS: what changed here goes up, what
/// changed elsewhere (another iPhone, the iPad, the web site) comes down, photos and invoices included.
@MainActor
@Observable
final class SyncService {
    private(set) var server: URL?
    private(set) var lastSync: Date?
    private(set) var syncing = false
    private(set) var progress: String?
    /// Whether the server reaches an Ollama with a model chosen: then it can write technical sheets.
    private(set) var aiReady = false
    var error: String?

    private let garage: Garage
    private let enabled: Bool
    private let defaults: UserDefaults
    private let keychain: String
    private var token: String?
    /// The sync under way. Another call waits for it and then syncs again.
    private var running: Task<Void, Never>?
    private var runningID = UUID()
    private var soon: Task<Void, Never>?

    private static let serverKey = "syncServer"
    private static let userKey = "syncUser"
    private static let lastKey = "syncLast"
    private static let aiKey = "syncAIReady"

    /// The user name of the last connection, to fill in the form again.
    var lastUser: String { defaults.string(forKey: Self.userKey) ?? "" }

    init(garage: Garage, enabled: Bool = true, defaults: UserDefaults = .standard, keychain: String = Keychain.defaultService) {
        self.garage = garage
        self.enabled = enabled
        self.defaults = defaults
        self.keychain = keychain
        guard enabled else { return }
        server = defaults.string(forKey: Self.serverKey).flatMap(URL.init(string:))
        token = Keychain.read(service: keychain)
        lastSync = defaults.object(forKey: Self.lastKey) as? Date
        aiReady = defaults.bool(forKey: Self.aiKey)
        garage.onLocalChange = { [weak self] in self?.syncSoon() }
    }

    var isOn: Bool { server != nil && token != nil }

    // MARK: Connecting

    /// The address as typed: "192.168.1.10:30350" or a full URL; http when no scheme is given.
    nonisolated static func address(_ text: String) -> URL? {
        var t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        while t.hasSuffix("/") { t.removeLast() }
        guard !t.isEmpty else { return nil }
        if !t.contains("://") { t = "http://" + t }
        guard let url = URL(string: t), url.host != nil, ["http", "https"].contains(url.scheme ?? "") else { return nil }
        return url
    }

    /// The new server met by the last `connect` wants the setup code (it is reached from the internet).
    private(set) var newServerNeedsCode = false

    /// Signs in to the server. A new server (no account yet) throws `needsAccount`, unless `create`:
    /// then the account is made with this user name and password.
    func connect(address text: String, user: String, password: String, create: Bool = false, setupCode: String = "") async throws {
        guard let url = Self.address(text) else { throw SyncError.message(String(localized: "Indirizzo non valido.")) }
        struct Status: Decodable { let app: String; let configured: Bool; let needsSetupCode: Bool? }
        let status: Status
        do {
            status = try JSONDecoder().decode(Status.self, from: try await request(url, "status", token: nil))
        } catch {
            throw SyncError.message(String(localized: "Nessun server MyGarage a questo indirizzo."))
        }
        guard status.app == "mygarage" else { throw SyncError.message(String(localized: "Nessun server MyGarage a questo indirizzo.")) }
        newServerNeedsCode = !status.configured && status.needsSetupCode == true
        if !status.configured && !create { throw SyncError.needsAccount }
        struct Login: Decodable { let token: String }
        let name = user.trimmingCharacters(in: .whitespacesAndNewlines)
        var fields = ["user": name, "password": password, "device": UIDevice.current.name]
        if !status.configured && !setupCode.isEmpty { fields["setupCode"] = setupCode }
        let body = try JSONSerialization.data(withJSONObject: fields)
        let path = status.configured ? "login" : "setup"
        let login = try JSONDecoder().decode(Login.self, from: try await request(url, path, method: "POST", body: body, token: nil))
        defaults.set(name, forKey: Self.userKey)
        await signedIn(url, login.token)
    }

    /// Signs in with the code shown by a device already connected (on the site: Impostazioni →
    /// Collega un dispositivo). The code works once, for ten minutes.
    func connect(address text: String, code: String) async throws {
        guard let url = Self.address(text) else { throw SyncError.message(String(localized: "Indirizzo non valido.")) }
        struct Status: Decodable { let app: String }
        let status = try? JSONDecoder().decode(Status.self, from: try await request(url, "status", token: nil))
        guard status?.app == "mygarage" else { throw SyncError.message(String(localized: "Nessun server MyGarage a questo indirizzo.")) }
        struct Login: Decodable { let token: String }
        let body = try JSONSerialization.data(withJSONObject: ["code": code, "device": UIDevice.current.name])
        let login = try JSONDecoder().decode(Login.self, from: try await request(url, "link/redeem", method: "POST", body: body, token: nil))
        await signedIn(url, login.token)
    }

    private func signedIn(_ url: URL, _ newToken: String) async {
        server = url
        token = newToken
        Keychain.write(newToken, service: keychain)
        defaults.set(url.absoluteString, forKey: Self.serverKey)
        error = nil
        await sync()
    }

    /// A code that connects another device to this server (made by this iPhone, already signed in).
    struct LinkCode: Equatable {
        let code: String
        let expires: Date
        let server: String

        /// What the QR code carries, the same as on the site.
        var url: URL? {
            var parts = URLComponents()
            parts.scheme = "mygarage"
            parts.host = "link"
            parts.queryItems = [URLQueryItem(name: "server", value: server), URLQueryItem(name: "code", value: code)]
            return parts.url
        }
    }

    /// A new code for another device (the one before stops working): ten minutes, once.
    func makeLink() async throws -> LinkCode {
        guard let server, let token else { throw SyncError.message(String(localized: "Collega prima il server.")) }
        let data = try await request(server, "link", method: "POST", body: Data("{}".utf8), token: token)
        struct Answer: Decodable { let code: String; let expires: String }
        let answer = try JSONDecoder().decode(Answer.self, from: data)
        let expires = Garage.isoDate(answer.expires) ?? Date().addingTimeInterval(600)
        return LinkCode(code: answer.code, expires: expires, server: server.absoluteString)
    }

    /// The code in waiting stops working.
    func cancelLink() async {
        guard let server, let token else { return }
        _ = try? await request(server, "link", method: "DELETE", token: token)
    }

    /// What a QR code of the site carries: mygarage://link?server=<address>&code=<code>.
    struct LinkRequest: Identifiable, Equatable {
        let server: String
        let code: String
        var id: String { server + code }

        init?(_ url: URL) {
            guard url.scheme?.lowercased() == "mygarage", url.host?.lowercased() == "link",
                  let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
                  let server = items.first(where: { $0.name == "server" })?.value, SyncService.address(server) != nil,
                  let code = items.first(where: { $0.name == "code" })?.value,
                  code.filter({ $0.isLetter || $0.isNumber }).count == 12 else { return nil }
            self.server = server
            self.code = code.uppercased()
        }
    }

    func disconnect() async {
        if let server, let token {
            _ = try? await request(server, "logout", method: "POST", body: Data("{}".utf8), token: token)
        }
        server = nil
        token = nil
        lastSync = nil
        aiReady = false
        Keychain.write(nil, service: keychain)
        defaults.removeObject(forKey: Self.serverKey)
        defaults.removeObject(forKey: Self.lastKey)
        defaults.removeObject(forKey: Self.aiKey)
    }

    // MARK: Syncing

    /// A sync a few seconds after the last change, so a burst of edits goes up once.
    func syncSoon() {
        guard isOn else { return }
        soon?.cancel()
        soon = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            guard !Task.isCancelled else { return }
            await self?.sync()
        }
    }

    func sync() async {
        guard enabled, server != nil, token != nil else { return }
        while let current = running { await current.value }
        let id = UUID()
        runningID = id
        let task = Task {
            await self.syncOnce()
            if self.runningID == id { self.running = nil }
        }
        running = task
        await task.value
    }

    private func syncOnce() async {
        guard enabled, let server, let token else { return }
        syncing = true
        defer {
            syncing = false
            progress = nil
        }
        do {
            try await run(server, token)
            lastSync = Date()
            defaults.set(lastSync, forKey: Self.lastKey)
            error = nil
        } catch SyncError.signedOut {
            self.token = nil
            Keychain.write(nil, service: keychain)
            error = String(localized: "Il server ha chiuso l'accesso di questo iPhone: ricollegalo con nome utente e password o con un codice.")
        } catch {
            self.error = String(localized: "Sincronizzazione non riuscita: \(error.localizedDescription)")
        }
    }

    private struct Answer: Decodable {
        var need: [String: [String]]
        var send: Lists
        var deleted: [Tombstone]
        var files: [String]

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            need = c.lenient([String: [String]].self, .need) ?? [:]
            send = c.lenient(Lists.self, .send) ?? Lists()
            deleted = c.lenient(Lossy<Tombstone>.self, .deleted)?.items ?? []
            files = c.lenient([String].self, .files) ?? []
        }

        enum CodingKeys: String, CodingKey { case need, send, deleted, files }
    }

    private func run(_ server: URL, _ token: String) async throws {
        if let data = try? await request(server, "status", token: token),
           let status = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let ai = status["ai"] as? [String: Any] {
            aiReady = (ai["available"] as? Bool ?? false) && (ai["model"] as? String) != nil
            defaults.set(aiReady, forKey: Self.aiKey)
        }

        progress = String(localized: "Confronto con il server…")
        let sentDeletes = garage.pendingDeletes
        var manifest: [String: Any] = garage.manifest
        manifest["deleted"] = sentDeletes.map { ["kind": $0.kind, "id": $0.id.uuidString, "at": Garage.isoString($0.at)] }
        let answerData = try await request(server, "sync/compare", method: "POST",
                                           body: try JSONSerialization.data(withJSONObject: manifest), token: token)
        let answer = try Garage.decoder.decode(Answer.self, from: answerData)

        // What changed elsewhere comes in first, then what the server asked for goes up.
        garage.applyRemote(answer.send, deleted: answer.deleted)
        garage.clearPendingDeletes(sentDeletes)

        let wanted = answer.need.mapValues { Set($0.map { $0.uppercased() }) }
        if wanted.values.contains(where: { !$0.isEmpty }) {
            progress = String(localized: "Invio le modifiche…")
            _ = try await request(server, "sync/push", method: "POST", body: try Garage.encoder.encode(garage.records(wanted)), token: token)
        }

        // Files: up what the server lacks, down what this device lacks.
        let onServer = Set(answer.files.map { $0.uppercased() })
        let names = garage.fileNames()
        let upload = names.filter { !onServer.contains($0.uppercased()) && garage.hasFile($0) }
        for (n, name) in upload.enumerated() {
            progress = String(localized: "Invio foto e fatture: \(n + 1) di \(upload.count)")
            guard let data = garage.fileData(name) else { continue }
            _ = try await request(server, "files/\(name)", method: "PUT", body: data, token: token, type: Self.mime(name), timeout: 120)
        }
        let download = names.filter { !garage.hasFile($0) && onServer.contains($0.uppercased()) }
        for (n, name) in download.enumerated() {
            progress = String(localized: "Scarico foto e fatture: \(n + 1) di \(download.count)")
            if let data = try? await request(server, "files/\(name)", token: token, timeout: 120) {
                garage.storeFile(name, data)
            }
        }
    }

    nonisolated static func mime(_ name: String) -> String {
        if name.lowercased().hasSuffix(".pdf") { return "application/pdf" }
        if name.lowercased().hasSuffix(".png") { return "image/png" }
        return "image/jpeg"
    }

    // MARK: AI

    /// The technical sheet of a vehicle, looked up on the internet and written by the server's AI.
    /// Only make, model, version, year, fuel and kind leave the phone: never the plate or the VIN.
    func specs(for vehicle: Vehicle) async throws -> Specs {
        guard let server, let token else { throw SyncError.message(String(localized: "Collega prima il server.")) }
        var fields: [String: Any] = ["make": vehicle.make, "model": vehicle.model, "version": vehicle.version,
                                     "fuel": vehicle.fuel, "kind": vehicle.kind]
        if let year = vehicle.year { fields["year"] = year }
        let body = try JSONSerialization.data(withJSONObject: ["vehicle": fields])
        let data = try await request(server, "ai/specs", method: "POST", body: body, token: token, timeout: 300)
        return try JSONDecoder().decode(Specs.self, from: data)
    }

    // MARK: Photos

    /// A picture of the model found on Wikipedia, to choose from.
    struct WikiPhoto: Identifiable, Hashable {
        let lang: String
        let file: String
        /// The page it is on: "Fiat Panda (2012)".
        let title: String
        /// Who took it and its licence.
        let credit: String
        /// The small picture, as the server sent it.
        let preview: Data?
        var id: String { lang + "/" + file }
    }

    /// Pictures of the model on Wikipedia, looked up by the server. Only make, model and year leave
    /// the phone: never the plate or the VIN.
    func wikiPhotos(for vehicle: Vehicle) async throws -> [WikiPhoto] {
        guard let server, let token else { throw SyncError.message(String(localized: "Collega prima il server.")) }
        var fields: [String: Any] = ["make": vehicle.make, "model": vehicle.model]
        if let year = vehicle.year { fields["year"] = year }
        let body = try JSONSerialization.data(withJSONObject: ["vehicle": fields])
        let data = try await request(server, "photos/search", method: "POST", body: body, token: token, timeout: 90)
        let answer = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        let list = answer?["photos"] as? [[String: Any]] ?? []
        return list.compactMap { item -> WikiPhoto? in
            guard let lang = item["lang"] as? String, let file = item["file"] as? String else { return nil }
            return WikiPhoto(lang: lang, file: file, title: item["title"] as? String ?? "", credit: item["credit"] as? String ?? "",
                             preview: Self.bytes(ofDataURL: item["preview"] as? String))
        }
    }

    /// The bytes of a `data:image/jpeg;base64,…` address.
    nonisolated static func bytes(ofDataURL text: String?) -> Data? {
        guard let text, text.hasPrefix("data:"), let comma = text.firstIndex(of: ",") else { return nil }
        return Data(base64Encoded: String(text[text.index(after: comma)...]))
    }

    /// One of those pictures, taken: the server keeps it with the files of the garage and this
    /// phone downloads it. Gives the file, its credit and its page on Wikimedia Commons.
    func take(_ photo: WikiPhoto) async throws -> (file: FileRef, credit: String, source: String?) {
        guard let server, let token else { throw SyncError.message(String(localized: "Collega prima il server.")) }
        let body = try JSONSerialization.data(withJSONObject: ["lang": photo.lang, "file": photo.file])
        let data = try await request(server, "photos/take", method: "POST", body: body, token: token, timeout: 120)
        guard let answer = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let idText = answer["id"] as? String, let id = UUID(uuidString: idText),
              let type = answer["type"] as? String, type == "jpg" || type == "png" else {
            throw SyncError.message(String(localized: "Il server non ha mandato la foto."))
        }
        let file = FileRef(id: id, type: type)
        let picture = try await request(server, "files/\(file.fileName)", token: token, timeout: 120)
        garage.storeFile(file.fileName, picture)
        return (file, answer["credit"] as? String ?? photo.credit, answer["source"] as? String)
    }

    // MARK: HTTP

    enum SyncError: LocalizedError {
        case message(String)
        case signedOut
        /// The server is new: its account is still to be created.
        case needsAccount

        var errorDescription: String? {
            switch self {
            case .message(let text): text
            case .signedOut: String(localized: "Accesso scaduto.")
            case .needsAccount: String(localized: "Questo server non ha ancora un account.")
            }
        }
    }

    private func request(_ server: URL, _ path: String, method: String = "GET", body: Data? = nil, token: String?,
                         type: String = "application/json", timeout: TimeInterval = 30) async throws -> Data {
        guard let url = URL(string: "api/" + path, relativeTo: server.appendingPathComponent("/")) else {
            throw SyncError.message(String(localized: "Indirizzo non valido."))
        }
        var request = URLRequest(url: url, timeoutInterval: timeout)
        request.httpMethod = method
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.httpBody = body
            request.setValue(type, forHTTPHeaderField: "Content-Type")
        }
        var (data, response) = try await URLSession.shared.data(for: request)
        var status = (response as? HTTPURLResponse)?.statusCode ?? 0
        // 408: a proxy in front of the server gave up receiving the request: once more is safe.
        if status == 408 {
            try await Task.sleep(for: .seconds(1))
            (data, response) = try await URLSession.shared.data(for: request)
            status = (response as? HTTPURLResponse)?.statusCode ?? 0
        }
        if status == 401, token != nil { throw SyncError.signedOut }
        guard (200..<300).contains(status) else {
            let message = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            if let message { throw SyncError.message(message) }
            throw SyncError.message(String(localized: "Il server ha risposto \(status)."))
        }
        // A slow answer (the AI) starts with 200 before the server knows how it ends: a failure
        // then comes in the body, as {"error": …, "late": true}.
        if data.count < 4000, let late = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           late["late"] as? Bool == true, let message = late["error"] as? String {
            throw SyncError.message(message)
        }
        return data
    }
}
