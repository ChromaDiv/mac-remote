import AppKit
import ApplicationServices
import ImageIO
import ScreenCaptureKit
import UniformTypeIdentifiers

// Apps, frontmost window, clipboard, screenshots and permission checks.
enum Apps {
    private static var iconCache: [String: String] = [:]

    static func iconPNG(_ image: NSImage?, key: String, size: Int = 64) -> String? {
        if let hit = iconCache[key] { return hit }
        guard let image = image,
              let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
                                         bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                         colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return nil }
        rep.size = NSSize(width: size, height: size)
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        NSGraphicsContext.current?.imageInterpolation = .high
        image.draw(in: NSRect(x: 0, y: 0, width: size, height: size), from: .zero, operation: .copy, fraction: 1)
        NSGraphicsContext.restoreGraphicsState()
        guard let png = rep.representation(using: .png, properties: [:]) else { return nil }
        let uri = "data:image/png;base64," + png.base64EncodedString()
        iconCache[key] = uri
        return uri
    }

    static func running(icons: Bool) -> [[String: Any]] {
        let front = frontmostPID()
        return NSWorkspace.shared.runningApplications
            .filter { $0.activationPolicy == .regular && !$0.isTerminated }
            .map { app in
                var d: [String: Any] = [
                    "pid": Int(app.processIdentifier),
                    "name": app.localizedName ?? app.bundleIdentifier ?? "App",
                    "bundleId": app.bundleIdentifier ?? "",
                    "active": app.processIdentifier == front,
                    "hidden": app.isHidden,
                ]
                if icons, let icon = iconPNG(app.icon, key: app.bundleIdentifier ?? "pid\(app.processIdentifier)") { d["icon"] = icon }
                return d
            }
            .sorted { ($0["name"] as! String).localizedCaseInsensitiveCompare($1["name"] as! String) == .orderedAscending }
    }

    static func installed(icons: Bool) -> [[String: Any]] {
        let fm = FileManager.default
        let home = fm.homeDirectoryForCurrentUser.path
        let roots = ["/Applications", "/Applications/Utilities", "/System/Applications",
                     "/System/Applications/Utilities", home + "/Applications"]
        var seen = Set<String>()
        var out: [[String: Any]] = []
        for root in roots {
            guard let items = try? fm.contentsOfDirectory(atPath: root) else { continue }
            for item in items where item.hasSuffix(".app") {
                let path = root + "/" + item
                guard let bundle = Bundle(path: path), let id = bundle.bundleIdentifier, !seen.contains(id) else { continue }
                seen.insert(id)
                var d: [String: Any] = [
                    "name": fm.displayName(atPath: path).replacingOccurrences(of: ".app", with: ""),
                    "bundleId": id, "path": path,
                ]
                if icons, let icon = iconPNG(NSWorkspace.shared.icon(forFile: path), key: id) { d["icon"] = icon }
                out.append(d)
            }
        }
        return out.sorted { ($0["name"] as! String).localizedCaseInsensitiveCompare($1["name"] as! String) == .orderedAscending }
    }

    static func app(pid: Int) -> NSRunningApplication? { NSRunningApplication(processIdentifier: pid_t(pid)) }

    static func activate(pid: Int?, bundleId: String?) -> String? {
        var target: NSRunningApplication?
        if let pid = pid { target = app(pid: pid) }
        if target == nil, let b = bundleId { target = NSRunningApplication.runningApplications(withBundleIdentifier: b).first }
        if let t = target { t.unhide() }
        // LaunchServices activation works from a background process, unlike activate() on macOS 14+.
        if let url = target?.bundleURL ?? bundleId.flatMap({ NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) }) {
            let cfg = NSWorkspace.OpenConfiguration()
            cfg.activates = true
            NSWorkspace.shared.openApplication(at: url, configuration: cfg) { _, _ in }
            return nil
        }
        if let t = target { return t.activate(options: [.activateAllWindows]) ? nil : "Activation refused" }
        return "App not found"
    }

    static func launch(bundleId: String) -> String? {
        guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId) else { return "App not installed" }
        let cfg = NSWorkspace.OpenConfiguration()
        cfg.activates = true
        NSWorkspace.shared.openApplication(at: url, configuration: cfg) { _, _ in }
        return nil
    }

    static func frontmostPID() -> pid_t {
        let sys = AXUIElementCreateSystemWide()
        AXUIElementSetMessagingTimeout(sys, 0.25)
        var value: CFTypeRef?
        if AXUIElementCopyAttributeValue(sys, kAXFocusedApplicationAttribute as CFString, &value) == .success,
           let v = value, CFGetTypeID(v) == AXUIElementGetTypeID() {
            var pid: pid_t = 0
            if AXUIElementGetPid(v as! AXUIElement, &pid) == .success, pid > 0 { return pid }
        }
        return NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0
    }

    static func frontmost() -> [String: Any] {
        let pid = frontmostPID()
        guard pid > 0, let app = NSRunningApplication(processIdentifier: pid) else {
            return ["pid": 0, "name": "", "bundleId": "", "windowTitle": ""]
        }
        var title = ""
        let el = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(el, 0.25)
        var win: CFTypeRef?
        if AXUIElementCopyAttributeValue(el, kAXFocusedWindowAttribute as CFString, &win) == .success, let w = win {
            var t: CFTypeRef?
            if AXUIElementCopyAttributeValue(w as! AXUIElement, kAXTitleAttribute as CFString, &t) == .success {
                title = (t as? String) ?? ""
            }
        }
        return ["pid": Int(pid), "name": app.localizedName ?? "", "bundleId": app.bundleIdentifier ?? "", "windowTitle": title]
    }
}

enum Clipboard {
    static func get() -> [String: Any] {
        let pb = NSPasteboard.general
        var d: [String: Any] = [:]
        if let s = pb.string(forType: .string) { d["text"] = s }
        if let png = pb.data(forType: .png) {
            d["imagePng"] = png.base64EncodedString()
        } else if let tiff = pb.data(forType: .tiff), let rep = NSBitmapImageRep(data: tiff),
                  let png = rep.representation(using: .png, properties: [:]) {
            d["imagePng"] = png.base64EncodedString()
        }
        return d
    }

    static func set(text: String?, imagePng: String?) -> String? {
        let pb = NSPasteboard.general
        if let b64 = imagePng {
            guard let data = Data(base64Encoded: b64), let rep = NSBitmapImageRep(data: data) else { return "Invalid image" }
            pb.clearContents()
            var ok = pb.setData(data, forType: .png)
            if let tiff = rep.tiffRepresentation { ok = pb.setData(tiff, forType: .tiff) || ok }
            if let t = text { _ = pb.setString(t, forType: .string) }
            return ok ? nil : "Clipboard write failed"
        }
        if let t = text {
            pb.clearContents()
            return pb.setString(t, forType: .string) ? nil : "Clipboard write failed"
        }
        return "Nothing to set"
    }
}

enum Screen {
    private static var cachedDisplay: SCDisplay?
    private static var cachedAt: TimeInterval = 0
    private static var busy = false

    static func jpeg(_ image: CGImage, quality: Double) -> Data? {
        let data = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
        return CGImageDestinationFinalize(dest) ? data as Data : nil
    }

    /// Capture the main display, downscaled. Result is delivered asynchronously.
    static func capture(id: Int?, maxWidth: Int, quality: Double) {
        if busy { Out.fail(id, "Capture in progress"); return }
        busy = true
        Task {
            defer { DispatchQueue.main.async { busy = false } }
            do {
                let now = ProcessInfo.processInfo.systemUptime
                var display = cachedDisplay
                if display == nil || now - cachedAt > 5 {
                    let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
                    let main = CGMainDisplayID()
                    display = content.displays.first(where: { $0.displayID == main }) ?? content.displays.first
                    cachedDisplay = display
                    cachedAt = now
                }
                guard let d = display else { Out.fail(id, "No display"); return }
                let filter = SCContentFilter(display: d, excludingWindows: [])
                let cfg = SCStreamConfiguration()
                let scale = min(1.0, Double(maxWidth) / Double(max(d.width, 1)))
                cfg.width = max(Int(Double(d.width) * scale), 1)
                cfg.height = max(Int(Double(d.height) * scale), 1)
                cfg.showsCursor = true
                let img = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: cfg)
                guard let data = jpeg(img, quality: quality) else { Out.fail(id, "Encode failed"); return }
                Out.reply(id, ["jpeg": data.base64EncodedString(), "width": img.width, "height": img.height])
            } catch {
                cachedDisplay = nil
                Out.fail(id, "Screen capture failed: \(error.localizedDescription). Grant Screen Recording permission.")
            }
        }
    }
}

enum Permissions {
    static func status() -> [String: Any] {
        // postEvents is what actually lets synthesized mouse/keyboard events through.
        ["accessibility": AXIsProcessTrusted(), "postEvents": CGPreflightPostEventAccess(), "screenRecording": CGPreflightScreenCaptureAccess()]
    }

    static func request() {
        let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(opts)
        _ = CGRequestScreenCaptureAccess()
    }
}
