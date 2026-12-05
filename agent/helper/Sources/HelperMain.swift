import AppKit
import Foundation

// macremote-helper: long-lived input injector.
// Reads one JSON command per line from stdin, writes JSON replies/logs to stdout.
// Exits (after releasing everything held) when stdin closes, so it can never outlive the agent.

let VERSION = "1.1.1"

typealias Command = [String: Any]

func handle(_ cmd: Command) {
    let id = cmd.int("id")
    let input = Input.shared
    switch cmd.string("c") ?? "" {
    case "move":
        input.move(dx: cmd.double("dx") ?? 0, dy: cmd.double("dy") ?? 0)
    case "moveTo":
        input.moveTo(nx: cmd.double("x") ?? 0.5, ny: cmd.double("y") ?? 0.5)
    case "scroll":
        input.scroll(dx: cmd.double("dx") ?? 0, dy: cmd.double("dy") ?? 0)
    case "button":
        input.button(cmd.string("b") ?? "left", action: cmd.string("a") ?? "click")
    case "key":
        let mods = cmd.strings("mods")
        if let k = cmd.string("k") { input.namedKey(k, mods: mods) }
        else if let ch = cmd.string("ch") { input.charKey(ch, mods: mods) }
        Out.reply(id, nil)
    case "mod":
        input.setModifier(cmd.string("m") ?? "", down: cmd.bool("down") ?? false)
    case "text":
        input.typeText(cmd.string("s") ?? "")
        Out.reply(id, nil)
    case "media":
        Media.key(cmd.string("k") ?? "")
        Out.reply(id, nil)
    case "volume":
        let ok = Media.setVolume(cmd.double("v") ?? 50)
        if ok { Out.reply(id, nil) } else { Out.fail(id, "Output device has no adjustable volume") }
    case "volumeGet":
        let (v, m) = Media.getVolume()
        Out.reply(id, ["volume": v.map { $0 as Any } ?? NSNull(), "muted": m.map { $0 as Any } ?? NSNull()])
    case "releaseAll":
        input.releaseAll()
        Out.reply(id, nil)
    case "apps":
        Out.reply(id, Apps.running(icons: cmd.bool("icons") ?? false))
    case "installedApps":
        Out.reply(id, Apps.installed(icons: cmd.bool("icons") ?? false))
    case "activate":
        if let err = Apps.activate(pid: cmd.int("pid"), bundleId: cmd.string("bundleId")) { Out.fail(id, err) } else { Out.reply(id, nil) }
    case "hide":
        if let app = Apps.app(pid: cmd.int("pid") ?? -1) { app.hide(); Out.reply(id, nil) } else { Out.fail(id, "App not running") }
    case "quit":
        if let app = Apps.app(pid: cmd.int("pid") ?? -1) { app.terminate(); Out.reply(id, nil) } else { Out.fail(id, "App not running") }
    case "launch":
        if let err = Apps.launch(bundleId: cmd.string("bundleId") ?? "") { Out.fail(id, err) } else { Out.reply(id, nil) }
    case "frontmost":
        Out.reply(id, Apps.frontmost())
    case "clipboardGet":
        Out.reply(id, Clipboard.get())
    case "clipboardSet":
        if let err = Clipboard.set(text: cmd.string("text"), imagePng: cmd.string("imagePng")) { Out.fail(id, err) } else { Out.reply(id, nil) }
    case "screenshot":
        Screen.capture(id: id, maxWidth: min(max(cmd.int("maxWidth") ?? 800, 160), 2560),
                       quality: min(max(cmd.double("quality") ?? 0.5, 0.1), 0.95))
    case "permissions":
        Out.reply(id, Permissions.status())
    case "ping":
        Out.reply(id, ["version": VERSION])
    default:
        Out.fail(id, "Unknown command")
    }
}

// MARK: - Coalescing command queue
// The stdin thread parses lines and appends them here; the main thread drains in batches and
// merges consecutive move/scroll commands, so a backlog collapses into one event instead of lagging.

let queueLock = NSLock()
var pending: [Command] = []
var drainScheduled = false

func drain() {
    queueLock.lock()
    let batch = pending
    pending.removeAll(keepingCapacity: true)
    drainScheduled = false
    queueLock.unlock()

    var i = 0
    while i < batch.count {
        var cmd = batch[i]
        let c = cmd.string("c")
        if c == "move" || c == "scroll" {
            var dx = cmd.double("dx") ?? 0, dy = cmd.double("dy") ?? 0
            while i + 1 < batch.count, batch[i + 1].string("c") == c {
                i += 1
                dx += batch[i].double("dx") ?? 0
                dy += batch[i].double("dy") ?? 0
            }
            cmd["dx"] = dx
            cmd["dy"] = dy
        }
        handle(cmd)
        i += 1
    }
}

/// Runs the helper: reads commands on stdin until it closes. Used by the standalone
/// `macremote-helper` binary and by the menu bar app when started with `--helper` (then the events
/// come from the very app the user allowed in System Settings).
func helperMain() -> Never {
    if CommandLine.arguments.contains("--request-permissions") {
        Permissions.request()
        print("{\"permissions\":\(String(data: try! JSONSerialization.data(withJSONObject: Permissions.status()), encoding: .utf8)!)}")
        exit(0)
    }
    if CommandLine.arguments.contains("--check") {
        print(String(data: try! JSONSerialization.data(withJSONObject: Permissions.status()), encoding: .utf8)!)
        exit(0)
    }

    let reader = Thread {
        while let line = readLine(strippingNewline: true) {
            guard !line.isEmpty, let data = line.data(using: .utf8),
                  let obj = try? JSONSerialization.jsonObject(with: data) as? Command else { continue }
            queueLock.lock()
            pending.append(obj)
            let schedule = !drainScheduled
            drainScheduled = true
            queueLock.unlock()
            if schedule { DispatchQueue.main.async(execute: drain) }
        }
        // stdin closed: the agent is gone. Never leave a button or modifier stuck down.
        DispatchQueue.main.async {
            Input.shared.releaseAll()
            exit(0)
        }
    }
    reader.qualityOfService = .userInteractive
    reader.start()

    signal(SIGTERM, SIG_IGN)
    signal(SIGPIPE, SIG_IGN)
    let termSource = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
    termSource.setEventHandler { Input.shared.releaseAll(); exit(0) }
    termSource.resume()

    // Injecting input is latency critical: opt out of App Nap and timer coalescing.
    let activity = ProcessInfo.processInfo.beginActivity(
        options: [.userInitiated, .latencyCritical], reason: "Injecting input from the phone")
    Out.send(["ready": true, "version": VERSION, "permissions": Permissions.status()])
    withExtendedLifetime(activity) { RunLoop.main.run() }
    exit(0)
}
