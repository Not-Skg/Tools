// Uatu : app hôte. Elle ne sert qu'à deux choses : présenter l'extension à Safari,
// et afficher le choix du dossier du carnet (une extension Safari ne peut pas le faire elle-même).
// L'extension l'ouvre par uatu://carnet?jeton=… ; la réponse passe par un presse-papiers privé, lu par
// SafariWebExtensionHandler. Le signet n'est valable que tant que l'app tourne : elle attend donc qu'il soit lu.
import Cocoa

@main
class AppDelegate: NSObject, NSApplicationDelegate {
    private var choosing = false

    func application(_ application: NSApplication, open urls: [URL]) {
        guard !choosing,
              let url = urls.first(where: { $0.scheme == "uatu" && $0.host == "carnet" }),
              let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              let token = items.first(where: { $0.name == "jeton" })?.value, UUID(uuidString: token) != nil else { return }
        choosing = true
        DispatchQueue.main.async { self.choose(token: token, last: items.first(where: { $0.name == "dossier" })?.value) }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { !choosing }

    private func choose(token: String, last: String?) {
        for w in NSApp.windows { w.orderOut(nil) }
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.canCreateDirectories = true
        panel.allowsMultipleSelection = false
        panel.title = "Dossier du carnet Uatu"
        panel.message = "Choisis le dossier où Uatu enregistre tes notes, et d'où il les relit."
        panel.prompt = "Choisir"
        if let last, last.hasPrefix("/") { panel.directoryURL = URL(fileURLWithPath: last, isDirectory: true) }
        NSApp.activate(ignoringOtherApps: true)
        var answer: [String: Any] = ["jeton": token]
        if panel.runModal() == .OK, let url = panel.url,
           let mark = try? url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil) {
            answer["signet"] = mark.base64EncodedString()
        }
        CarnetBoard.write(answer)
        wait(until: Date().addingTimeInterval(answer["signet"] == nil ? 5 : 60))
    }

    private func wait(until limit: Date) {
        if CarnetBoard.read() == nil || Date() > limit {
            CarnetBoard.clear()
            NSApp.terminate(nil)
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.wait(until: limit) }
    }
}

enum CarnetBoard {
    private static let board = NSPasteboard(name: NSPasteboard.Name("com.skg.Uatu.carnet"))
    private static let type = NSPasteboard.PasteboardType("com.skg.uatu.dossier")
    static func write(_ o: [String: Any]) {
        guard let d = try? JSONSerialization.data(withJSONObject: o) else { return }
        board.clearContents()
        board.setData(d, forType: type)
    }
    static func read() -> [String: Any]? {
        guard let d = board.data(forType: type) else { return nil }
        return (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
    }
    static func clear() { board.clearContents() }
}
