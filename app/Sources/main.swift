import AppKit

// Desk Remote menu bar app.
//
// A small native shell around the agent: it starts the bundled Node agent (which in turn runs the
// input helper), shows its status in the menu bar, shows the pairing QR code, walks the user
// through the two macOS permissions, and can start itself at login. Everything the agent needs is
// inside the app bundle, so users install nothing else.

// Started by the agent as its input helper: same executable, so macOS applies the permissions the
// user gave "Desk Remote" to these events too.
if CommandLine.arguments.contains("--helper") {
    helperMain()
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory) // menu bar only, no Dock icon
app.run()
