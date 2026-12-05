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
            reason: "Mac Remote relays input from your iPhone in real time")
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        statusItem.button?.image = Menu.icon(connected: false)
        statusItem.button?.toolTip = "Mac Remote"
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu

        agent.onChange = { [weak self] state in
            self?.statusItem.button?.image = Menu.icon(connected: state.phone != nil)
            self?.setup.refresh()
        }
        agent.start()

        // First run: start at login by default, and open the setup window.
        let defaults = UserDefaults.standard
        if !defaults.bool(forKey: "launchedBefore") {
            defaults.set(true, forKey: "launchedBefore")
            LoginItem.set(true)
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
        let status = NSMenuItem(title: Menu.statusText(agent.state), action: nil, keyEquivalent: "")
        status.isEnabled = false
        menu.addItem(status)
        if !Permission.accessibility.granted {
            menu.addItem(item("⚠︎ Allow Accessibility…", #selector(showSetup)))
        }
        menu.addItem(.separator())
        menu.addItem(item("Connect iPhone…", #selector(showSetup)))
        let login = item("Open at Login", #selector(toggleLogin))
        login.state = SMAppService.mainApp.status == .enabled ? .on : .off
        menu.addItem(login)
        menu.addItem(.separator())
        menu.addItem(item("Show Log", #selector(showLog)))
        menu.addItem(item("Restart Agent", #selector(restartAgent)))
        menu.addItem(item("About Mac Remote", #selector(about)))
        menu.addItem(.separator())
        menu.addItem(item("Quit Mac Remote", #selector(quit), key: "q"))
    }

    private func item(_ title: String, _ action: Selector, key: String = "") -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        i.target = self
        return i
    }

    @objc private func showSetup() { setup.present() }
    @objc private func toggleLogin() { LoginItem.set(SMAppService.mainApp.status != .enabled) }
    @objc private func showLog() { NSWorkspace.shared.open(Agent.logURL) }
    @objc private func restartAgent() { agent.restart() }
    @objc private func quit() { NSApp.terminate(nil) }

    @objc private func about() {
        if let url = URL(string: "https://github.com/ChromaDiv/mac-remote") { NSWorkspace.shared.open(url) }
    }
}

enum Menu {
    static func statusText(_ s: Agent.State) -> String {
        if let err = s.lastError { return err }
        if !s.running { return "Starting…" }
        if let phone = s.phone { return "Connected: \(phone)" }
        switch s.relay {
        case .online: return "Ready: open Mac Remote on your iPhone"
        case .connecting: return "Connecting…"
        case .offline: return "No internet: use local mode on the same Wi-Fi"
        case .off: return "Ready (local mode only)"
        }
    }

    static func icon(connected: Bool) -> NSImage? {
        let name = connected ? "iphone.radiowaves.left.and.right" : "iphone"
        let img = NSImage(systemSymbolName: name, accessibilityDescription: "Mac Remote")
        img?.isTemplate = true
        return img
    }
}
