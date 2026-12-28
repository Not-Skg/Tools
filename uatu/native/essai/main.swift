// Essai sans fenêtre : pilote le vrai code du carnet (Carnet, dans SafariWebExtensionHandler.swift) depuis un programme en bac à sable.
import Foundation
for a in CommandLine.arguments.dropFirst() {
    if a.hasPrefix("jeton=") { UserDefaults.standard.set(String(a.dropFirst(6)), forKey: "jeton"); continue }
    if a.hasPrefix("ecrit-direct=") {
        do { try Data("x".utf8).write(to: URL(fileURLWithPath: String(a.dropFirst(13)))); print("direct: ok") } catch { print("direct: refusé (\(error.localizedDescription))") }
        continue
    }
    let m = (try? JSONSerialization.jsonObject(with: Data(a.utf8))) as? [String: Any] ?? [:]
    let r = Carnet.answer(m)
    let d = try! JSONSerialization.data(withJSONObject: r, options: [.sortedKeys, .withoutEscapingSlashes])
    print(m["cmd"] ?? "?", String(data: d, encoding: .utf8)!)
}
