import AppKit
import CoreImage
import ServiceManagement
import SwiftUI

// MARK: - Model

/// What the setup window shows. Refreshed from the agent's events and once a second while open
/// (permissions have no change notification).
final class SetupModel: ObservableObject {
    @Published var accessibility = Permission.accessibility.granted
    @Published var screenRecording = Permission.screenRecording.granted
    @Published var status = "Starting…"
    @Published var connected = false
    @Published var online = false
    @Published var pairingURL: String?
    @Published var openAtLogin = SMAppService.mainApp.status == .enabled

    /// Read once per pairing link, not every refresh.
    private(set) var pairQR: NSImage?
    private(set) var appQR: NSImage?
    private var qrFor: String?

    func update(from agent: Agent) {
        accessibility = Permission.accessibility.granted
        screenRecording = Permission.screenRecording.granted
        let s = agent.state
        status = MenuBar.statusText(s)
        connected = s.phone != nil
        online = s.relay == .online || connected
        openAtLogin = SMAppService.mainApp.status == .enabled
        if s.pairingURL != qrFor, let link = s.pairingURL {
            qrFor = link
            pairQR = QR.image(link)
            if let host = URL(string: link)?.host { appQR = QR.image("https://\(host)/") }
        }
        pairingURL = s.pairingURL
    }
}

// MARK: - View

struct SetupView: View {
    @ObservedObject var model: SetupModel
    var onCopyLink: () -> Void
    var onNewCode: () -> Void
    var onToggleLogin: (Bool) -> Void
    var onShowLog: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            header
            permissionsCard
            iphoneCard
            footer
        }
        .padding(24)
        .frame(width: 640)
        .background(VisualEffect().ignoresSafeArea())
    }

    private var header: some View {
        HStack(spacing: 14) {
            Image(nsImage: NSApp.applicationIconImage)
                .resizable()
                .frame(width: 56, height: 56)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text("Desk Remote").font(.system(size: 22, weight: .bold))
                    Text("by ChromaDiv").font(.system(size: 13, weight: .medium)).foregroundStyle(.secondary)
                }
                Text("Control this Mac from your iPhone or Android phone").foregroundStyle(.secondary)
            }
            Spacer()
            StatusChip(text: model.status, color: model.connected ? .green : model.online ? .blue : .orange)
        }
    }

    private var permissionsCard: some View {
        Card(step: 1, title: "Allow access") {
            VStack(spacing: 0) {
                PermissionRow(
                    symbol: "hand.point.up.left.fill", title: "Accessibility",
                    detail: "Required. Lets your phone move the pointer, click and type.",
                    granted: model.accessibility, required: true,
                    action: { Permission.accessibility.request() })
                Divider().padding(.leading, 44)
                PermissionRow(
                    symbol: "rectangle.dashed.badge.record", title: "Screen Recording",
                    detail: "Optional. Only for Screen Peek, a live preview of your screen.",
                    granted: model.screenRecording, required: false,
                    action: { Permission.screenRecording.request() })
            }
            Text("In System Settings, turn on the switch next to “Desk Remote”. If it’s on but not working, turn it off and on again.")
                .font(.caption).foregroundStyle(.tertiary)
                .padding(.top, 4)
        }
    }

    private var iphoneCard: some View {
        Card(step: 2, title: "Connect your phone") {
            HStack(alignment: .top, spacing: 20) {
                QRTile(image: model.appQR, step: "a",
                       caption: "Scan with your phone’s camera. iPhone: in Safari tap Share → Add to Home Screen. Android: in Chrome tap Install app.")
                QRTile(image: model.pairQR, step: "b",
                       caption: "Open Desk Remote from your Home Screen, tap Scan QR code and scan this.")
            }
            .frame(maxWidth: .infinity)
            HStack(spacing: 10) {
                Button(action: onCopyLink) { Label("Copy pairing link", systemImage: "doc.on.doc") }
                    .disabled(model.pairingURL == nil)
                Button(action: onNewCode) { Label("New pairing code…", systemImage: "arrow.triangle.2.circlepath") }
                Spacer()
            }
            .controlSize(.regular)
            .padding(.top, 2)
        }
    }

    private var footer: some View {
        HStack {
            Toggle("Open at login", isOn: Binding(get: { model.openAtLogin }, set: onToggleLogin))
                .toggleStyle(.switch)
                .controlSize(.small)
            Spacer()
            Button("Show Log", action: onShowLog).buttonStyle(.link)
            Text("v\(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                .font(.caption).foregroundStyle(.tertiary)
        }
    }
}

private struct Card<Content: View>: View {
    let step: Int
    let title: String
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Text("\(step)")
                    .font(.system(size: 12, weight: .bold))
                    .frame(width: 22, height: 22)
                    .background(Circle().fill(Color.accentColor.opacity(0.18)))
                    .foregroundStyle(Color.accentColor)
                Text(title).font(.headline)
            }
            content
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(.background.opacity(0.55))
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(.separator.opacity(0.6), lineWidth: 0.5))
        )
    }
}

private struct PermissionRow: View {
    let symbol: String
    let title: String
    let detail: String
    let granted: Bool
    let required: Bool
    let action: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: symbol)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 32, height: 32)
                .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(granted ? Color.green : required ? Color.orange : Color.gray))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).fontWeight(.semibold)
                Text(detail).font(.callout).foregroundStyle(.secondary)
            }
            Spacer()
            if granted {
                Label("Allowed", systemImage: "checkmark.circle.fill")
                    .foregroundStyle(.green)
                    .font(.callout.weight(.medium))
            } else {
                Button("Allow…", action: action)
                    .buttonStyle(.borderedProminent)
                    .tint(required ? .accentColor : .gray)
            }
        }
        .padding(.vertical, 8)
    }
}

private struct QRTile: View {
    let image: NSImage?
    let step: String
    let caption: String

    var body: some View {
        VStack(spacing: 10) {
            ZStack {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(.white)
                    .shadow(color: .black.opacity(0.12), radius: 6, y: 2)
                if let image {
                    Image(nsImage: image)
                        .interpolation(.none)
                        .resizable()
                        .padding(12)
                } else {
                    ProgressView()
                }
            }
            .frame(width: 180, height: 180)
            Text(caption)
                .font(.callout)
                .multilineTextAlignment(.center)
                .foregroundStyle(.secondary)
                .frame(width: 240)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct StatusChip: View {
    let text: String
    let color: Color

    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(color).frame(width: 8, height: 8)
            Text(text).font(.callout.weight(.medium)).lineLimit(1)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .background(Capsule().fill(.background.opacity(0.6)))
        .overlay(Capsule().strokeBorder(.separator.opacity(0.6), lineWidth: 0.5))
        .frame(maxWidth: 260, alignment: .trailing)
    }
}

/// The frosted window background.
private struct VisualEffect: NSViewRepresentable {
    func makeNSView(context: Context) -> NSVisualEffectView {
        let v = NSVisualEffectView()
        v.material = .underWindowBackground
        v.blendingMode = .behindWindow
        v.state = .active
        return v
    }
    func updateNSView(_ nsView: NSVisualEffectView, context: Context) {}
}

// MARK: - Window

/// One window for everything a new user does: allow access, then connect the phone.
final class SetupWindowController: NSWindowController, NSWindowDelegate {
    private let agent: Agent
    private let model = SetupModel()
    private var timer: Timer?
    private var lastAccessibility = Permission.accessibility.granted
    /// Called when Accessibility changes from denied to granted (the agent restarts to pick it up).
    var onAccessibilityGranted: (() -> Void)?

    init(agent: Agent) {
        self.agent = agent
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 640, height: 600),
            styleMask: [.titled, .closable, .miniaturizable, .fullSizeContentView],
            backing: .buffered, defer: false)
        window.title = "Desk Remote"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.isMovableByWindowBackground = true
        window.isReleasedWhenClosed = false
        super.init(window: window)
        window.delegate = self
        let view = SetupView(
            model: model,
            onCopyLink: { [weak self] in self?.copyLink() },
            onNewCode: { [weak self] in self?.newPairingCode() },
            onToggleLogin: { [weak self] on in LoginItem.set(on); self?.refresh() },
            onShowLog: { NSWorkspace.shared.open(Agent.logURL) })
        let hosting = NSHostingController(rootView: view)
        window.contentViewController = hosting
        window.setContentSize(hosting.view.fittingSize)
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

    func refresh() {
        model.update(from: agent)
        let ax = model.accessibility
        if ax && !lastAccessibility { onAccessibilityGranted?() }
        lastAccessibility = ax
    }

    private func copyLink() {
        guard let link = agent.state.pairingURL else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(link, forType: .string)
    }

    private func newPairingCode() {
        let alert = NSAlert()
        alert.messageText = "Make a new pairing code?"
        alert.informativeText = "Phones paired with the current code will stop working until you pair them again."
        alert.addButton(withTitle: "New Code")
        alert.addButton(withTitle: "Cancel")
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        Config.rotateToken()
        agent.restart()
    }
}

// MARK: - Helpers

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
