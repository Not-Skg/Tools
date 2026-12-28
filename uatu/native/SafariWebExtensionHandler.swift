// Uatu : partie Mac du carnet. popup/notesfolder.js envoie { cmd: … } par sendNativeMessage ; la réponse est { ok: true, … }
// ou { ok: false, erreur: code, detail: texte }. Le code n'agit que dans le dossier choisi par la personne.
import SafariServices
import AppKit

class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        let request = context.inputItems.first as? NSExtensionItem
        let message = request?.userInfo?[SFExtensionMessageKey] as? [String: Any] ?? [:]
        let response = NSExtensionItem()
        response.userInfo = [SFExtensionMessageKey: Carnet.answer(message)]
        context.completeRequest(returningItems: [response], completionHandler: nil)
    }
}

struct CarnetError: Error {
    let code: String, detail: String
    init(_ code: String, _ detail: String = "") { self.code = code; self.detail = detail }
}

enum Carnet {
    static let templates = "Modèles", images = "images", maps = "cartes"
    static let maxText = 2_000_000, maxImage = 32_000_000, chunk = 1_000_000
    private static let store = UserDefaults.standard
    private static let lock = NSLock() // deux messages peuvent arriver en même temps

    static func answer(_ m: [String: Any]) -> [String: Any] {
        lock.lock(); defer { lock.unlock() }
        do {
            var r = try run(m)
            r["ok"] = true
            return r
        } catch let e as CarnetError {
            return ["ok": false, "erreur": e.code, "detail": e.detail]
        } catch {
            return ["ok": false, "erreur": "fichier", "detail": error.localizedDescription]
        }
    }

    private static func run(_ m: [String: Any]) throws -> [String: Any] {
        switch m["cmd"] as? String ?? "" {
        case "etat": return state()
        case "choisir": return try choose()
        case "choix": return try choice()
        case "oublier":
            store.removeObject(forKey: "signet"); store.removeObject(forKey: "chemin")
            return [:]
        case "lister": return try inFolder(list)
        case "lire": return try inFolder { try read($0, m) }
        case "ecrire": return try inFolder { try write($0, m) }
        case "renommer": return try inFolder { try rename($0, m) }
        case "corbeille": return try inFolder { try trash($0, m) }
        case "lire-image": return try inFolder { try readImage($0, m) }
        case "ecrire-image": return try inFolder { try writeImage($0, m) }
        case "lire-carte": return try inFolder { try readImage($0, m, map: true) }
        case "ecrire-carte": return try inFolder { try writeMap($0, m) }
        default: throw CarnetError("commande")
        }
    }

    // MARK: Dossier

    // perdu : un dossier était choisi, mais macOS n'en donne plus l'accès (dossier supprimé, app réinstallée…).
    private static func state() -> [String: Any] {
        let path = store.string(forKey: "chemin") ?? ""
        if store.data(forKey: "signet") == nil { return ["dossier": "", "ancien": path] }
        do { return ["dossier": try inFolder { ["chemin": $0.path] }["chemin"] ?? path] }
        catch { return ["dossier": "", "ancien": path, "perdu": true] }
    }

    private static func choose() throws -> [String: Any] {
        let token = UUID().uuidString
        store.set(token, forKey: "jeton")
        CarnetBoard.clear()
        var c = URLComponents()
        c.scheme = "uatu"; c.host = "carnet"
        c.queryItems = [URLQueryItem(name: "jeton", value: token)]
        if let last = store.string(forKey: "chemin") { c.queryItems?.append(URLQueryItem(name: "dossier", value: last)) }
        guard let url = c.url, NSWorkspace.shared.open(url) else { throw CarnetError("app", "L'app Uatu ne s'ouvre pas.") }
        return [:]
    }

    // Réponse de l'app : { attente }, { annule } ou { dossier }.
    private static func choice() throws -> [String: Any] {
        guard let token = store.string(forKey: "jeton") else { return ["annule": true] }
        guard let o = CarnetBoard.read(), o["jeton"] as? String == token else { return ["attente": true] }
        defer { CarnetBoard.clear(); store.removeObject(forKey: "jeton") }
        guard let text = o["signet"] as? String, let mark = Data(base64Encoded: text) else { return ["annule": true] }
        var stale = false
        let url = try URL(resolvingBookmarkData: mark, options: [.withoutUI], relativeTo: nil, bookmarkDataIsStale: &stale)
        let open = url.startAccessingSecurityScopedResource()
        defer { if open { url.stopAccessingSecurityScopedResource() } }
        let own = try url.bookmarkData(options: .withSecurityScope, includingResourceValuesForKeys: nil, relativeTo: nil)
        _ = try FileManager.default.contentsOfDirectory(atPath: url.path)
        store.set(own, forKey: "signet")
        store.set(url.path, forKey: "chemin")
        return ["dossier": url.path]
    }

    private static func inFolder(_ work: (URL) throws -> [String: Any]) throws -> [String: Any] {
        guard let mark = store.data(forKey: "signet") else { throw CarnetError("dossier") }
        var stale = false
        let url: URL
        do { url = try URL(resolvingBookmarkData: mark, options: [.withSecurityScope, .withoutUI], relativeTo: nil, bookmarkDataIsStale: &stale) }
        catch { throw CarnetError("perdu", error.localizedDescription) }
        guard url.startAccessingSecurityScopedResource() else { throw CarnetError("perdu") }
        defer { url.stopAccessingSecurityScopedResource() }
        var dir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &dir), dir.boolValue else { throw CarnetError("perdu", "Dossier introuvable.") }
        if stale, let fresh = try? url.bookmarkData(options: .withSecurityScope, includingResourceValuesForKeys: nil, relativeTo: nil) {
            store.set(fresh, forKey: "signet") // dossier déplacé ou renommé : le signet le suit
        }
        store.set(url.path, forKey: "chemin")
        return try work(url)
    }

    // « Note.md », « Modèles/Challenge.md », « images/x.png » ou « cartes/x.geojson » : rien d'autre, et jamais hors du dossier.
    private static func file(_ root: URL, _ any: Any?, image: Bool = false, map: Bool = false) throws -> URL {
        guard let name = any as? String else { throw CarnetError("nom") }
        let parts = name.split(separator: "/", omittingEmptySubsequences: false).map(String.init)
        let bad = parts.contains { $0.isEmpty || $0.hasPrefix(".") || $0.utf8.count > 240 || $0.contains(":") || $0.contains("\0") }
        let ext = (name as NSString).pathExtension.lowercased()
        let okPlace = image || map ? parts.count == 2 && parts[0] == (map ? maps : images) : parts.count == 1 || (parts.count == 2 && parts[0] == templates)
        let okType = map ? ext == "geojson" : image ? ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "heic", "heif", "bmp", "tiff", "tif", "ico"].contains(ext) : ext == "md"
        guard !bad, okPlace, okType else { throw CarnetError("nom", name) }
        let url = parts.reduce(root) { $0.appendingPathComponent($1) }
        let base = root.resolvingSymlinksInPath().path
        let dir = url.deletingLastPathComponent().resolvingSymlinksInPath().path
        let link = (try? FileManager.default.attributesOfItem(atPath: url.path)[.type] as? FileAttributeType) == .typeSymbolicLink
        guard !link, dir == base || dir.hasPrefix(base + "/") else { throw CarnetError("nom", name) }
        return url
    }

    // MARK: Notes

    private static func time(_ url: URL) -> Double {
        let d = (try? FileManager.default.attributesOfItem(atPath: url.path)[.modificationDate]) as? Date
        return d.map { ($0.timeIntervalSince1970 * 1000).rounded(.down) } ?? 0
    }

    private static func names(_ dir: URL) throws -> [String] {
        guard FileManager.default.fileExists(atPath: dir.path) else { return [] }
        return try FileManager.default.contentsOfDirectory(atPath: dir.path).filter { !$0.hasPrefix(".") }.sorted()
    }

    private static func list(_ root: URL) throws -> [String: Any] {
        var notes: [[String: Any]] = []
        for (dir, prefix) in [(root, ""), (root.appendingPathComponent(templates), templates + "/")] {
            for n in try names(dir) where n.lowercased().hasSuffix(".md") {
                guard let url = try? file(root, prefix + n) else { continue }
                let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int) ?? 0
                notes.append(["nom": prefix + n, "t": time(url), "taille": size])
            }
        }
        var cartes: [[String: Any]] = []
        for n in try names(root.appendingPathComponent(maps)) where n.lowercased().hasSuffix(".geojson") {
            if let url = try? file(root, maps + "/" + n, map: true) { cartes.append(["nom": maps + "/" + n, "t": time(url)]) }
        }
        return ["notes": notes, "cartes": cartes, "images": try names(root.appendingPathComponent(images)), "chemin": root.path]
    }

    private static func read(_ root: URL, _ m: [String: Any]) throws -> [String: Any] {
        let url = try file(root, m["nom"])
        let t = time(url)
        let data = try Data(contentsOf: url)
        guard data.count <= maxText else { throw CarnetError("taille") }
        guard let text = String(data: data, encoding: .utf8) else { throw CarnetError("texte") }
        return ["texte": text, "t": t]
    }

    // si : date connue du fichier (0 : il ne doit pas exister). Changé entre-temps par une autre app : on n'écrase rien.
    private static func check(_ url: URL, _ m: [String: Any]) throws {
        let known = (m["si"] as? NSNumber)?.doubleValue ?? 0
        if FileManager.default.fileExists(atPath: url.path), time(url) != known { throw CarnetError("change") }
    }

    private static func write(_ root: URL, _ m: [String: Any]) throws -> [String: Any] {
        let url = try file(root, m["nom"])
        guard let text = m["texte"] as? String, text.utf8.count <= maxText else { throw CarnetError("taille") }
        try check(url, m)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(text.utf8).write(to: url, options: .atomic)
        return ["t": time(url)]
    }

    private static func rename(_ root: URL, _ m: [String: Any]) throws -> [String: Any] {
        let from = try file(root, m["nom"]), to = try file(root, m["vers"])
        try check(from, m)
        // Changer seulement la casse d'un nom désigne le même fichier : ce n'est pas un conflit.
        if from.path.lowercased() != to.path.lowercased(), FileManager.default.fileExists(atPath: to.path) { throw CarnetError("existe") }
        try FileManager.default.moveItem(at: from, to: to)
        return ["t": time(to)]
    }

    private static func trash(_ root: URL, _ m: [String: Any]) throws -> [String: Any] {
        let url = try file(root, m["nom"], map: (m["nom"] as? String)?.hasPrefix(maps + "/") ?? false)
        guard FileManager.default.fileExists(atPath: url.path) else { return [:] }
        try check(url, m)
        do { try FileManager.default.trashItem(at: url, resultingItemURL: nil) }
        catch {
            // Volume sans corbeille : on range le fichier à part plutôt que de l'effacer.
            let bin = root.appendingPathComponent("Notes supprimées")
            try FileManager.default.createDirectory(at: bin, withIntermediateDirectories: true)
            let stamp = Int(Date().timeIntervalSince1970)
            try FileManager.default.moveItem(at: url, to: bin.appendingPathComponent("\(stamp) \(url.lastPathComponent)"))
        }
        return [:]
    }

    // MARK: Images et cartes, par morceaux de 1 Mo au plus

    private static func readImage(_ root: URL, _ m: [String: Any], map: Bool = false) throws -> [String: Any] {
        let url = try file(root, m["nom"], image: !map, map: map)
        let h = try FileHandle(forReadingFrom: url)
        defer { try? h.close() }
        let size = try h.seekToEnd(), at = (m["de"] as? NSNumber)?.uint64Value ?? 0
        guard size <= maxImage, at <= size else { throw CarnetError("taille") }
        try h.seek(toOffset: at)
        return ["donnees": (try h.read(upToCount: chunk) ?? Data()).base64EncodedString(), "total": Double(size), "t": time(url)]
    }

    // Une carte change : elle est assemblée à part, puis remplace le fichier d'un coup, seulement s'il est resté tel qu'on le connaît.
    private static func writeMap(_ root: URL, _ m: [String: Any]) throws -> [String: Any] {
        let url = try file(root, m["nom"], map: true)
        guard let text = m["donnees"] as? String, let data = Data(base64Encoded: text), data.count <= chunk else { throw CarnetError("taille") }
        let at = (m["de"] as? NSNumber)?.uint64Value ?? 0, last = m["fin"] as? Bool ?? false
        try check(url, m)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let part = url.deletingLastPathComponent().appendingPathComponent("." + url.lastPathComponent + ".part")
        if at == 0 { try data.write(to: part) }
        else {
            let h = try FileHandle(forWritingTo: part)
            defer { try? h.close() }
            guard try h.seekToEnd() == at, at + UInt64(data.count) <= UInt64(maxImage) else { throw CarnetError("taille") }
            try h.write(contentsOf: data)
        }
        guard last else { return [:] }
        try Data(contentsOf: part).write(to: url, options: .atomic)
        try? FileManager.default.removeItem(at: part)
        return ["t": time(url)]
    }

    private static func writeImage(_ root: URL, _ m: [String: Any]) throws -> [String: Any] {
        let url = try file(root, m["nom"], image: true)
        guard let text = m["donnees"] as? String, let data = Data(base64Encoded: text), data.count <= chunk else { throw CarnetError("taille") }
        let at = (m["de"] as? NSNumber)?.uint64Value ?? 0, last = m["fin"] as? Bool ?? false
        if FileManager.default.fileExists(atPath: url.path) { return [:] } // une image du carnet ne change jamais
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let part = url.deletingLastPathComponent().appendingPathComponent("." + url.lastPathComponent + ".part")
        if at == 0 { try data.write(to: part) }
        else {
            let h = try FileHandle(forWritingTo: part)
            defer { try? h.close() }
            guard try h.seekToEnd() == at, at + UInt64(data.count) <= UInt64(maxImage) else { throw CarnetError("taille") }
            try h.write(contentsOf: data)
        }
        if last { try FileManager.default.moveItem(at: part, to: url) }
        return [:]
    }
}

// Même presse-papiers privé que dans AppDelegate.swift (les deux programmes sont compilés à part).
enum CarnetBoard {
    private static let board = NSPasteboard(name: NSPasteboard.Name("com.skg.Uatu.carnet"))
    private static let type = NSPasteboard.PasteboardType("com.skg.uatu.dossier")
    static func read() -> [String: Any]? {
        guard let d = board.data(forType: type) else { return nil }
        return (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
    }
    static func clear() { board.clearContents() }
}
