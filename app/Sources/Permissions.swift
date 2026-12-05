import AppKit
import ApplicationServices

/// The two macOS permissions Desk Remote uses. Both are granted to the app itself: the agent and the
/// input helper run as its child processes, so macOS attributes their access to "Desk Remote".
enum Permission: CaseIterable {
    case accessibility   // required: mouse, keyboard, window titles
    case screenRecording // optional: Screen Peek

    var title: String {
        switch self {
        case .accessibility: return "Accessibility"
        case .screenRecording: return "Screen Recording"
        }
    }

    var detail: String {
        switch self {
        case .accessibility: return "Required. Lets your phone move the pointer, click and type."
        case .screenRecording: return "Optional. Only for Screen Peek (a live preview of your screen)."
        }
    }

    var required: Bool { self == .accessibility }

    var granted: Bool {
        switch self {
        case .accessibility: return AXIsProcessTrusted()
        case .screenRecording: return CGPreflightScreenCaptureAccess()
        }
    }

    /// Adds the app to the list in System Settings (macOS shows its own prompt) and opens the pane.
    func request() {
        switch self {
        case .accessibility:
            let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
            _ = AXIsProcessTrustedWithOptions(opts)
        case .screenRecording:
            _ = CGRequestScreenCaptureAccess()
        }
        openSettings()
    }

    func openSettings() {
        let anchor = self == .accessibility ? "Privacy_Accessibility" : "Privacy_ScreenCapture"
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?\(anchor)") {
            NSWorkspace.shared.open(url)
        }
    }
}
