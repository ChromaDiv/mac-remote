import AppKit
import ServiceManagement

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let agent = Agent()
    private var statusItem: NSStatusItem!
    /// Held for the app's lifetime: keeps macOS from napping the app (and the agent it runs).
    private var activity: NSObjectProtocol?
    private lazy var setup: SetupWindowController = {
        let c = SetupWindowController(agent: agent)
        c.onAccessibilityGranted = { [weak self] in self?.agent.restart() }
        return c
    }()

    func applicationDidFinishLaunching(_ notification: Notification) {
        activity = ProcessInfo.processInfo.beginActivity(
            options: [.userInitiated, .latencyCritical],
            reason: "Desk Remote relays input from your phone in real time")
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        statusItem.button?.image = MenuBar.icon(connected: false)
        statusItem.button?.toolTip = "Desk Remote"
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu

        agent.onChange = { [weak self] state in
            self?.statusItem.button?.image = MenuBar.icon(connected: state.phone != nil)
            self?.setup.refresh()
        }
        agent.start()

        // First run: start at login by default, and open the setup window.
        let defaults = UserDefaults.standard
        if !defaults.bool(forKey: "launchedBefore") {
            defaults.set(true, forKey: "launchedBefore")
            defaults.set(true, forKey: "renamedDeskRemote")
            LoginItem.set(true)
        } else if !defaults.bool(forKey: "renamedDeskRemote") {
            // Renamed from "Mac Remote.app": point the login item at the app under its new name.
            defaults.set(true, forKey: "renamedDeskRemote")
            if SMAppService.mainApp.status != .notRegistered {
                try? SMAppService.mainApp.unregister()
                LoginItem.set(true)
            }
        }
        if !Permission.accessibility.granted || !defaults.bool(forKey: "hasPaired") {
            setup.present()
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        agent.stop()
    }

    /// Opening the app again (Spotlight, Finder, the installer) shows the setup window.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        setup.present()
        return true
    }

    // Rebuilt every time it opens, so it always shows the current state.
    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        let s = agent.state
        let status = NSMenuItem(title: MenuBar.statusText(s), action: nil, keyEquivalent: "")
        status.isEnabled = false
        status.image = MenuBar.dot(s.phone != nil ? .systemGreen : s.relay == .online ? .systemBlue : .systemOrange)
        menu.addItem(status)
        if !Permission.accessibility.granted {
            menu.addItem(item("Allow Accessibility…", #selector(showSetup), symbol: "exclamationmark.triangle.fill"))
        }
        menu.addItem(.separator())
        menu.addItem(item("Connect Phone…", #selector(showSetup), symbol: "qrcode"))
        let login = item("Open at Login", #selector(toggleLogin), symbol: "power")
        login.state = SMAppService.mainApp.status == .enabled ? .on : .off
        menu.addItem(login)
        menu.addItem(.separator())
        menu.addItem(item("Show Log", #selector(showLog), symbol: "doc.text.magnifyingglass"))
        menu.addItem(item("Restart Agent", #selector(restartAgent), symbol: "arrow.clockwise"))
        menu.addItem(item("About Desk Remote", #selector(about), symbol: "info.circle"))
        menu.addItem(.separator())
        menu.addItem(item("Quit Desk Remote", #selector(quit), key: "q"))
    }

    private func item(_ title: String, _ action: Selector, key: String = "", symbol: String? = nil) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        i.target = self
        if let symbol { i.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil) }
        return i
    }

    @objc private func showSetup() { setup.present() }
    @objc private func toggleLogin() { LoginItem.set(SMAppService.mainApp.status != .enabled) }
    @objc private func showLog() { NSWorkspace.shared.open(Agent.logURL) }
    @objc private func restartAgent() { agent.restart() }
    @objc private func quit() { NSApp.terminate(nil) }

    @objc private func about() {
        NSApp.activate(ignoringOtherApps: true)
        let credits = NSMutableAttributedString(string: "by ChromaDiv\n", attributes: [.font: NSFont.systemFont(ofSize: 12, weight: .semibold)])
        credits.append(NSAttributedString(string: "Free and open source", attributes: [
            .font: NSFont.systemFont(ofSize: 11),
            .link: URL(string: "https://github.com/ChromaDiv/mac-remote")!,
        ]))
        let center = NSMutableParagraphStyle()
        center.alignment = .center
        credits.addAttribute(.paragraphStyle, value: center, range: NSRange(location: 0, length: credits.length))
        NSApp.orderFrontStandardAboutPanel(options: [.applicationName: "Desk Remote", .credits: credits])
    }
}

enum MenuBar {
    static func statusText(_ s: Agent.State) -> String {
        if let err = s.lastError { return err }
        if !s.running { return "Starting…" }
        if let phone = s.phone { return "Connected: \(phone)" }
        switch s.relay {
        case .online: return "Ready: open Desk Remote on your phone"
        case .connecting: return "Connecting…"
        case .offline: return "No internet: use local mode on the same Wi-Fi"
        case .off: return "Ready (local mode only)"
        }
    }

    /// A small colored status dot for the menu.
    static func dot(_ color: NSColor) -> NSImage {
        let img = NSImage(size: NSSize(width: 10, height: 10), flipped: false) { rect in
            color.setFill()
            NSBezierPath(ovalIn: rect.insetBy(dx: 1, dy: 1)).fill()
            return true
        }
        return img
    }

    static func icon(connected: Bool) -> NSImage? {
        let name = connected ? "iphone.radiowaves.left.and.right" : "iphone"
        let img = NSImage(systemSymbolName: name, accessibilityDescription: "Desk Remote")
        img?.isTemplate = true
        return img
    }
}
