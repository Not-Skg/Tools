// Joue le rôle de l'app : pose un signet sur le presse-papiers privé, puis attend qu'il soit lu.
import AppKit
let b = NSPasteboard(name: NSPasteboard.Name("com.skg.Uatu.carnet")), t = NSPasteboard.PasteboardType("com.skg.uatu.dossier")
let url = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
do {
    let mark = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
    b.clearContents()
    b.setData(try JSONSerialization.data(withJSONObject: ["jeton": CommandLine.arguments[1], "signet": mark.base64EncodedString()]), forType: t)
    print("donneur: signet posé"); fflush(stdout)
} catch { print("donneur: \(error)"); exit(1) }
let end = Date().addingTimeInterval(15)
while b.data(forType: t) != nil && Date() < end { usleep(100_000) }
print(b.data(forType: t) == nil ? "donneur: lu" : "donneur: jamais lu")
