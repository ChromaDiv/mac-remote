import AppKit
import CoreImage
import ServiceManagement

/// One window for everything a new user does: allow access, then connect the iPhone.
final class SetupWindowController: NSWindowController, NSWindowDelegate {
    private let agent: Agent
    private var timer: Timer?
    private var permissionRows: [(Permission, NSTextField, NSButton)] = []
    private let appQR = NSImageView()
    private let pairQR = NSImageView()
    private let statusLabel = NSTextField(labelWithString: "")
    private let loginCheckbox = NSButton(checkboxWithTitle: "Open Mac Remote at login", target: nil, action: nil)
    private var lastAccessibility = Permission.accessibility.granted
    /// Called when Accessibility changes from denied to granted (the agent restarts to pick it up).
    var onAccessibilityGranted: (() -> Void)?

    init(agent: Agent) {
        self.agent = agent
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 620, height: 640),
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered, defer: false)
        window.title = "Mac Remote"
        window.isReleasedWhenClosed = false
        super.init(window: window)
        window.delegate = self
        build()
        refresh()
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    func present() {
        refresh()
        NSApp.activate(ignoringOtherApps: true)
        window?.center()
        showWindow(nil)
        window?.makeKeyAndOrderFront(nil)
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.refresh() }
    }

    func windowWillClose(_ notification: Notification) {
        timer?.invalidate()
        timer = nil
    }

    // MARK: layout

    private func build() {
        let root = NSStackView()
        root.orientation = .vertical
        root.alignment = .leading
        root.spacing = 18
        root.edgeInsets = NSEdgeInsets(top: 24, left: 28, bottom: 24, right: 28)

        let title = NSTextField(labelWithString: "Control this Mac from your iPhone")
        title.font = .systemFont(ofSize: 22, weight: .bold)
        root.addArrangedSubview(title)

        // Step 1: permissions
        root.addArrangedSubview(sectionTitle("1. Allow access"))
        for p in Permission.allCases {
            let row = NSStackView()
            row.orientation = .horizontal
            row.spacing = 12
            row.alignment = .centerY
            let text = NSStackView()
            text.orientation = .vertical
            text.alignment = .leading
            text.spacing = 2
            let name = NSTextField(labelWithString: p.title)
            name.font = .systemFont(ofSize: 14, weight: .semibold)
            let detail = NSTextField(wrappingLabelWithString: p.detail)
            detail.textColor = .secondaryLabelColor
            detail.font = .systemFont(ofSize: 12)
            detail.preferredMaxLayoutWidth = 380
            text.addArrangedSubview(name)
            text.addArrangedSubview(detail)
            let state = NSTextField(labelWithString: "")
            state.font = .systemFont(ofSize: 13, weight: .medium)
            let button = NSButton(title: "Allow…", target: self, action: #selector(allow(_:)))
            button.bezelStyle = .rounded
            button.tag = Permission.allCases.firstIndex(of: p)!
            row.addArrangedSubview(text)
            row.addArrangedSubview(NSView()) // spacer
            row.addArrangedSubview(state)
            row.addArrangedSubview(button)
            row.translatesAutoresizingMaskIntoConstraints = false
            root.addArrangedSubview(row)
            row.widthAnchor.constraint(equalToConstant: 564).isActive = true
            permissionRows.append((p, state, button))
        }
        let hint = NSTextField(wrappingLabelWithString: "In System Settings, turn on the switch next to “Mac Remote”. If it’s already on but not working, turn it off and on again.")
        hint.font = .systemFont(ofSize: 11)
        hint.textColor = .tertiaryLabelColor
        hint.preferredMaxLayoutWidth = 564
        root.addArrangedSubview(hint)

        // Step 2: iPhone
        root.addArrangedSubview(sectionTitle("2. Connect your iPhone"))
        let qrs = NSStackView()
        qrs.orientation = .horizontal
        qrs.alignment = .top
        qrs.spacing = 28
        qrs.addArrangedSubview(qrColumn(appQR, "Scan with the iPhone Camera to open the app in Safari. Then tap Share → Add to Home Screen."))
        qrs.addArrangedSubview(qrColumn(pairQR, "Open Mac Remote from your Home Screen, tap Scan QR code, and scan this code."))
        root.addArrangedSubview(qrs)

        let buttons = NSStackView()
        buttons.orientation = .horizontal
        buttons.spacing = 10
        buttons.addArrangedSubview(NSButton(title: "Copy pairing link", target: self, action: #selector(copyLink)))
        buttons.addArrangedSubview(NSButton(title: "New pairing code…", target: self, action: #selector(newPairingCode)))
        root.addArrangedSubview(buttons)

        // Footer
        statusLabel.font = .systemFont(ofSize: 12)
        statusLabel.textColor = .secondaryLabelColor
        root.addArrangedSubview(statusLabel)
        loginCheckbox.target = self
        loginCheckbox.action = #selector(toggleLogin)
        root.addArrangedSubview(loginCheckbox)

        window?.contentView = root
    }

    private func sectionTitle(_ s: String) -> NSTextField {
        let t = NSTextField(labelWithString: s)
        t.font = .systemFont(ofSize: 15, weight: .semibold)
        return t
    }

    private func qrColumn(_ image: NSImageView, _ caption: String) -> NSView {
        let col = NSStackView()
        col.orientation = .vertical
        col.alignment = .centerX
        col.spacing = 8
        image.imageScaling = .scaleProportionallyUpOrDown
        image.translatesAutoresizingMaskIntoConstraints = false
        image.widthAnchor.constraint(equalToConstant: 200).isActive = true
        image.heightAnchor.constraint(equalToConstant: 200).isActive = true
        image.wantsLayer = true
        image.layer?.backgroundColor = NSColor.white.cgColor
        image.layer?.cornerRadius = 8
        let label = NSTextField(wrappingLabelWithString: caption)
        label.font = .systemFont(ofSize: 12)
        label.alignment = .center
        label.preferredMaxLayoutWidth = 260
        col.addArrangedSubview(image)
        col.addArrangedSubview(label)
        col.translatesAutoresizingMaskIntoConstraints = false
        col.widthAnchor.constraint(equalToConstant: 268).isActive = true
        return col
    }

    // MARK: state

    func refresh() {
        for (p, state, button) in permissionRows {
            let ok = p.granted
            state.stringValue = ok ? "✓ Allowed" : (p.required ? "Needed" : "Off")
            state.textColor = ok ? .systemGreen : (p.required ? .systemOrange : .secondaryLabelColor)
            button.isHidden = ok
        }
        let ax = Permission.accessibility.granted
        if ax && !lastAccessibility { onAccessibilityGranted?() }
        lastAccessibility = ax

        let s = agent.state
        if let link = s.pairingURL {
            pairQR.image = QR.image(link)
            if let u = URL(string: link), let host = u.host {
                appQR.image = QR.image("https://\(host)/")
            }
        }
        statusLabel.stringValue = Menu.statusText(s)
        loginCheckbox.state = SMAppService.mainApp.status == .enabled ? .on : .off
    }

    // MARK: actions

    @objc private func allow(_ sender: NSButton) {
        Permission.allCases[sender.tag].request()
    }

    @objc private func copyLink() {
        guard let link = agent.state.pairingURL else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(link, forType: .string)
    }

    @objc private func newPairingCode() {
        let alert = NSAlert()
        alert.messageText = "Make a new pairing code?"
        alert.informativeText = "Phones paired with the current code will stop working until you pair them again."
        alert.addButton(withTitle: "New Code")
        alert.addButton(withTitle: "Cancel")
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        Config.rotateToken()
        agent.restart()
    }

    @objc private func toggleLogin() {
        LoginItem.set(loginCheckbox.state == .on)
        refresh()
    }
}

enum QR {
    /// A crisp QR code: generated at module size 1, then scaled up without smoothing.
    static func image(_ text: String) -> NSImage? {
        guard let filter = CIFilter(name: "CIQRCodeGenerator") else { return nil }
        filter.setValue(Data(text.utf8), forKey: "inputMessage")
        filter.setValue("M", forKey: "inputCorrectionLevel")
        guard let output = filter.outputImage else { return nil }
        let scaled = output.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
        let rep = NSCIImageRep(ciImage: scaled)
        let img = NSImage(size: rep.size)
        img.addRepresentation(rep)
        return img
    }
}

enum LoginItem {
    static func set(_ on: Bool) {
        do {
            if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
        } catch {
            NSLog("Login item: \(error)")
        }
    }
}

/// Reads and edits the agent's config file (~/.config/mac-remote/config.json).
enum Config {
    static var url: URL {
        FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".config/mac-remote/config.json")
    }

    /// Clearing the token makes the agent generate a new one on its next start.
    static func rotateToken() {
        guard let data = try? Data(contentsOf: url),
              var obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        obj["token"] = ""
        if let out = try? JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted]) {
            try? out.write(to: url)
            try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
        }
    }
}
