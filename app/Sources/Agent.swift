import Foundation

/// Runs the bundled agent (`Contents/Resources/node agent/agent.js --events`) and turns its
/// stdout events into state. The agent's stdin is a pipe held by this process: if the app quits
/// or crashes, the pipe closes and the agent shuts down, releasing any held keys or buttons.
final class Agent {
    enum Relay: String { case off, connecting, online, offline }

    struct State {
        var running = false
        var relay: Relay = .connecting
        var pairingURL: String?
        var lanURL: String?
        var phone: String?      // who is connected, nil when no phone
        var lastError: String?
    }

    private(set) var state = State() { didSet { onChange?(state) } }
    var onChange: ((State) -> Void)?

    private var process: Process?
    private var stdinPipe: Pipe?
    private var buffer = Data()
    private var stopping = false
    private var restarts = 0
    private var startedAt = Date()

    static let logURL: URL = {
        let dir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("desk-remote.log")
    }()

    private var resources: URL { Bundle.main.resourceURL! }

    func start() {
        stopping = false
        let node = resources.appendingPathComponent("node")
        let script = resources.appendingPathComponent("agent/agent.js")
        // The helper is this app's own executable, started with --helper.
        let helper = Bundle.main.executableURL!
        guard FileManager.default.isExecutableFile(atPath: node.path) else {
            state.lastError = "The app is incomplete (node missing). Reinstall Desk Remote."
            return
        }

        let p = Process()
        p.executableURL = node
        p.arguments = [script.path, "--events", "--no-qr"]
        var env = ProcessInfo.processInfo.environment
        env["MACREMOTE_HELPER"] = helper.path
        env["MACREMOTE_HELPER_ARGS"] = "--helper"
        env["MACREMOTE_WEB"] = resources.appendingPathComponent("web").path
        env["NODE_ENV"] = "production"
        p.environment = env

        let input = Pipe()
        let output = Pipe()
        p.standardInput = input
        p.standardOutput = output
        p.standardError = logHandle()

        output.fileHandleForReading.readabilityHandler = { [weak self] h in
            let data = h.availableData
            guard !data.isEmpty else { return }
            DispatchQueue.main.async { self?.consume(data) }
        }
        p.terminationHandler = { [weak self] proc in
            DispatchQueue.main.async { self?.exited(code: proc.terminationStatus) }
        }

        do {
            try p.run()
        } catch {
            state.lastError = "Couldn't start the agent: \(error.localizedDescription)"
            return
        }
        process = p
        stdinPipe = input
        startedAt = Date()
        state.running = true
        state.lastError = nil
    }

    func stop() {
        stopping = true
        // Closing stdin asks the agent to shut down cleanly; terminate is the fallback.
        try? stdinPipe?.fileHandleForWriting.close()
        if let p = process {
            DispatchQueue.global().asyncAfter(deadline: .now() + 2) { if p.isRunning { p.terminate() } }
        }
    }

    func restart() {
        guard let p = process, p.isRunning else { start(); return }
        // exited() restarts it once it's gone.
        restarts = 0
        try? stdinPipe?.fileHandleForWriting.close()
        DispatchQueue.global().asyncAfter(deadline: .now() + 2) { if p.isRunning { p.terminate() } }
    }

    private func exited(code: Int32) {
        process = nil
        stdinPipe = nil
        state.running = false
        state.phone = nil
        if stopping { return }
        // Restart with backoff; reset the count after a stable run.
        if Date().timeIntervalSince(startedAt) > 60 { restarts = 0 }
        restarts += 1
        let delay = min(30.0, pow(2.0, Double(restarts - 1)))
        state.lastError = code == 0 ? nil : "The agent stopped (code \(code)); restarting…"
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
            guard let self, !self.stopping, self.process == nil else { return }
            self.start()
        }
    }

    private func consume(_ data: Data) {
        buffer.append(data)
        while let nl = buffer.firstIndex(of: 0x0A) {
            let line = buffer[buffer.startIndex..<nl]
            buffer.removeSubrange(buffer.startIndex...nl)
            guard let obj = try? JSONSerialization.jsonObject(with: line) as? [String: Any],
                  let ev = obj["ev"] as? String else { continue }
            handle(ev, obj)
        }
    }

    private func handle(_ ev: String, _ obj: [String: Any]) {
        switch ev {
        case "ready":
            state.pairingURL = obj["pairing"] as? String
            state.lanURL = obj["lan"] as? String
            if obj["relay"] is NSNull { state.relay = .off }
        case "relay":
            state.relay = Relay(rawValue: obj["status"] as? String ?? "") ?? .offline
        case "phone":
            if obj["connected"] as? Bool == true {
                state.phone = (obj["client"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Phone"
                UserDefaults.standard.set(true, forKey: "hasPaired")
            } else {
                state.phone = nil
            }
        default:
            break
        }
    }

    private func logHandle() -> FileHandle {
        let url = Agent.logURL
        if !FileManager.default.fileExists(atPath: url.path) {
            FileManager.default.createFile(atPath: url.path, contents: nil)
        }
        // Keep the log from growing forever: start over past 5 MB.
        if let size = try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int, size > 5_000_000 {
            try? Data().write(to: url)
        }
        let h = (try? FileHandle(forWritingTo: url)) ?? FileHandle.nullDevice
        h.seekToEndOfFile()
        return h
    }
}
