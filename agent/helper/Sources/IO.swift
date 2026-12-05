import Foundation

// Thread-safe newline-delimited JSON writer for stdout.
enum Out {
    private static let lock = NSLock()
    private static let handle = FileHandle.standardOutput

    static func send(_ obj: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: obj, options: []) else { return }
        lock.lock()
        handle.write(data)
        handle.write(Data([0x0a]))
        lock.unlock()
    }

    static func reply(_ id: Int?, _ data: Any?) {
        guard let id = id else { return }
        send(["id": id, "ok": true, "data": data ?? NSNull()])
    }

    static func fail(_ id: Int?, _ message: String) {
        if let id = id {
            send(["id": id, "ok": false, "err": message])
        } else {
            log(message)
        }
    }

    static func log(_ message: String) {
        FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
    }
}

extension Dictionary where Key == String, Value == Any {
    func double(_ key: String) -> Double? {
        if let n = self[key] as? NSNumber { return n.doubleValue }
        return nil
    }
    func int(_ key: String) -> Int? {
        if let n = self[key] as? NSNumber { return n.intValue }
        return nil
    }
    func string(_ key: String) -> String? { self[key] as? String }
    func bool(_ key: String) -> Bool? { (self[key] as? NSNumber)?.boolValue }
    func strings(_ key: String) -> [String] { (self[key] as? [String]) ?? [] }
}
