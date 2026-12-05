import AppKit
import Carbon.HIToolbox
import CoreGraphics

// Mouse, keyboard and modifier injection through CGEvent.
final class Input {
    static let shared = Input()

    private let source: CGEventSource? = {
        let s = CGEventSource(stateID: .hidSystemState)
        // Never suppress the physical mouse/keyboard after we post events.
        s?.localEventsSuppressionInterval = 0
        return s
    }()

    private var buttonsDown = Set<UInt32>() // CGMouseButton raw values
    private var heldMods = Set<String>()    // modifiers held via the `mod` command

    // Double-click tracking.
    private var lastClickTime: TimeInterval = 0
    private var lastClickButton: UInt32 = 99
    private var lastClickPoint = CGPoint.zero
    private var clickState: Int64 = 1

    // Cached display geometry (refreshed every 2s or on demand).
    private var displays: [CGRect] = []
    private var displaysAt: TimeInterval = 0

    // MARK: - Modifiers

    static let modKeyCodes: [String: CGKeyCode] = ["cmd": 55, "shift": 56, "opt": 58, "ctrl": 59]
    static let modFlags: [String: CGEventFlags] = [
        "cmd": .maskCommand, "shift": .maskShift, "opt": .maskAlternate, "ctrl": .maskControl,
    ]
    private static let modOrder = ["ctrl", "opt", "shift", "cmd"]

    private func flags(_ mods: Set<String>) -> CGEventFlags {
        var f = CGEventFlags()
        for m in mods { if let mf = Input.modFlags[m] { f.insert(mf) } }
        return f
    }

    private var heldFlags: CGEventFlags { flags(heldMods) }

    private func postFlagsChanged(_ mod: String, down: Bool, resulting: Set<String>) {
        guard let code = Input.modKeyCodes[mod],
              let ev = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down) else { return }
        ev.type = .flagsChanged
        ev.flags = flags(resulting)
        ev.post(tap: .cghidEventTap)
    }

    func setModifier(_ mod: String, down: Bool) {
        guard Input.modKeyCodes[mod] != nil else { return }
        if down {
            if heldMods.contains(mod) { return }
            heldMods.insert(mod)
            postFlagsChanged(mod, down: true, resulting: heldMods)
        } else {
            guard heldMods.contains(mod) else { return }
            heldMods.remove(mod)
            postFlagsChanged(mod, down: false, resulting: heldMods)
        }
    }

    // MARK: - Displays

    private func refreshDisplays(force: Bool = false) {
        let now = ProcessInfo.processInfo.systemUptime
        if !force && now - displaysAt < 2 && !displays.isEmpty { return }
        var count: UInt32 = 0
        CGGetActiveDisplayList(0, nil, &count)
        var ids = [CGDirectDisplayID](repeating: 0, count: Int(max(count, 1)))
        CGGetActiveDisplayList(count, &ids, &count)
        displays = ids.prefix(Int(count)).map { CGDisplayBounds($0) }
        if displays.isEmpty { displays = [CGDisplayBounds(CGMainDisplayID())] }
        displaysAt = now
    }

    /// Keep the cursor on a real display: if the target is off every screen, clamp it to the
    /// display the cursor was on, so it can still cross between adjacent monitors.
    private func clamp(_ p: CGPoint, from prev: CGPoint) -> CGPoint {
        refreshDisplays()
        if displays.contains(where: { $0.contains(p) }) { return p }
        let home = displays.first(where: { $0.contains(prev) }) ?? displays[0]
        return CGPoint(x: min(max(p.x, home.minX), home.maxX - 1), y: min(max(p.y, home.minY), home.maxY - 1))
    }

    var cursor: CGPoint { CGEvent(source: nil)?.location ?? .zero }

    // MARK: - Mouse

    private func dragType() -> CGEventType {
        if buttonsDown.contains(CGMouseButton.left.rawValue) { return .leftMouseDragged }
        if buttonsDown.contains(CGMouseButton.right.rawValue) { return .rightMouseDragged }
        if buttonsDown.contains(CGMouseButton.center.rawValue) { return .otherMouseDragged }
        return .mouseMoved
    }

    private func dragButton() -> CGMouseButton {
        if buttonsDown.contains(CGMouseButton.left.rawValue) { return .left }
        if buttonsDown.contains(CGMouseButton.right.rawValue) { return .right }
        if buttonsDown.contains(CGMouseButton.center.rawValue) { return .center }
        return .left
    }

    func move(dx: Double, dy: Double) {
        let from = cursor
        let to = clamp(CGPoint(x: from.x + dx, y: from.y + dy), from: from)
        postMove(to: to, dx: dx, dy: dy)
    }

    func moveTo(nx: Double, ny: Double) {
        let b = CGDisplayBounds(CGMainDisplayID())
        let to = CGPoint(x: b.minX + nx * (b.width - 1), y: b.minY + ny * (b.height - 1))
        let from = cursor
        postMove(to: to, dx: to.x - from.x, dy: to.y - from.y)
    }

    private func postMove(to: CGPoint, dx: Double, dy: Double) {
        guard let ev = CGEvent(mouseEventSource: source, mouseType: dragType(), mouseCursorPosition: to, mouseButton: dragButton()) else { return }
        ev.setIntegerValueField(.mouseEventDeltaX, value: Int64(dx.rounded()))
        ev.setIntegerValueField(.mouseEventDeltaY, value: Int64(dy.rounded()))
        ev.flags = heldFlags
        ev.post(tap: .cghidEventTap)
    }

    private func buttonInfo(_ name: String) -> (CGMouseButton, CGEventType, CGEventType)? {
        switch name {
        case "left": return (.left, .leftMouseDown, .leftMouseUp)
        case "right": return (.right, .rightMouseDown, .rightMouseUp)
        case "middle": return (.center, .otherMouseDown, .otherMouseUp)
        default: return nil
        }
    }

    private func postButton(_ btn: CGMouseButton, _ type: CGEventType, state: Int64) {
        guard let ev = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: cursor, mouseButton: btn) else { return }
        ev.setIntegerValueField(.mouseEventClickState, value: state)
        if btn == .center { ev.setIntegerValueField(.mouseEventButtonNumber, value: 2) }
        ev.flags = heldFlags
        ev.post(tap: .cghidEventTap)
    }

    /// Track the click count so quick successive taps become real double/triple clicks.
    private func nextClickState(_ btn: CGMouseButton) -> Int64 {
        let now = ProcessInfo.processInfo.systemUptime
        let p = cursor
        let near = abs(p.x - lastClickPoint.x) < 6 && abs(p.y - lastClickPoint.y) < 6
        if btn.rawValue == lastClickButton && now - lastClickTime < NSEvent.doubleClickInterval && near {
            clickState = min(clickState + 1, 3)
        } else {
            clickState = 1
        }
        lastClickTime = now
        lastClickButton = btn.rawValue
        lastClickPoint = p
        return clickState
    }

    func button(_ name: String, action: String) {
        guard let (btn, downType, upType) = buttonInfo(name) else { return }
        switch action {
        case "down":
            if buttonsDown.contains(btn.rawValue) { return }
            buttonsDown.insert(btn.rawValue)
            postButton(btn, downType, state: nextClickState(btn))
        case "up":
            guard buttonsDown.contains(btn.rawValue) else { return }
            buttonsDown.remove(btn.rawValue)
            postButton(btn, upType, state: clickState)
        case "drag":
            // Press that never becomes a double-click (double-tap-and-hold / three-finger drag).
            if buttonsDown.contains(btn.rawValue) { return }
            buttonsDown.insert(btn.rawValue)
            clickState = 1
            lastClickTime = 0
            postButton(btn, downType, state: 1)
        case "click":
            if buttonsDown.contains(btn.rawValue) { button(name, action: "up"); return }
            let s = nextClickState(btn)
            postButton(btn, downType, state: s)
            postButton(btn, upType, state: s)
        case "dbl":
            if buttonsDown.contains(btn.rawValue) { button(name, action: "up") }
            postButton(btn, downType, state: 1)
            postButton(btn, upType, state: 1)
            postButton(btn, downType, state: 2)
            postButton(btn, upType, state: 2)
            lastClickTime = ProcessInfo.processInfo.systemUptime
            lastClickButton = btn.rawValue
            lastClickPoint = cursor
            clickState = 2
        default: break
        }
    }

    func scroll(dx: Double, dy: Double) {
        guard let ev = CGEvent(scrollWheelEvent2Source: source, units: .pixel, wheelCount: 2,
                               wheel1: Int32(dy.rounded()), wheel2: Int32(dx.rounded()), wheel3: 0) else { return }
        ev.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
        ev.flags = heldFlags
        ev.post(tap: .cghidEventTap)
    }

    // MARK: - Keyboard

    static let namedKeys: [String: CGKeyCode] = [
        "return": 36, "enter": 76, "tab": 48, "space": 49, "delete": 51, "esc": 53, "fdelete": 117,
        "home": 115, "end": 119, "pgup": 116, "pgdn": 121,
        "left": 123, "right": 124, "down": 125, "up": 126,
        "f1": 122, "f2": 120, "f3": 99, "f4": 118, "f5": 96, "f6": 97,
        "f7": 98, "f8": 100, "f9": 101, "f10": 109, "f11": 103, "f12": 111,
    ]
    private static let arrowCodes: Set<CGKeyCode> = [123, 124, 125, 126]
    private static let fnCodes: Set<CGKeyCode> = [115, 119, 116, 121, 117, 122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111]

    /// Press and release a key with extra modifiers, emitting realistic modifier down/up events
    /// around it (needed for system shortcuts such as Cmd-Tab, Ctrl-Up, Cmd-Space).
    func keyCombo(code: CGKeyCode, mods: [String]) {
        let extra = Input.modOrder.filter { mods.contains($0) && !heldMods.contains($0) }
        var active = heldMods
        for m in extra { active.insert(m); postFlagsChanged(m, down: true, resulting: active) }
        var f = flags(active)
        if Input.arrowCodes.contains(code) { f.insert(.maskNumericPad); f.insert(.maskSecondaryFn) }
        else if Input.fnCodes.contains(code) { f.insert(.maskSecondaryFn) }
        for down in [true, false] {
            if let ev = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down) {
                ev.flags = f
                ev.post(tap: .cghidEventTap)
            }
        }
        for m in extra.reversed() { active.remove(m); postFlagsChanged(m, down: false, resulting: active) }
    }

    func namedKey(_ name: String, mods: [String]) {
        guard let code = Input.namedKeys[name] else { return }
        keyCombo(code: code, mods: mods)
    }

    /// A character with modifiers (e.g. Cmd+C). The character is looked up in the current
    /// keyboard layout so shortcuts work on non-US layouts too.
    func charKey(_ ch: String, mods: [String]) {
        let allMods = Set(mods).union(heldMods)
        if allMods.isEmpty || allMods == ["shift"] {
            // Plain typing: Unicode is layout-independent and exact.
            typeText(ch)
            return
        }
        if let (code, shift) = Layout.shared.keyCode(for: ch) {
            var m = mods
            if shift && !m.contains("shift") { m.append("shift") }
            keyCombo(code: code, mods: m)
        } else {
            // Not on this layout: post as Unicode with the modifier flags.
            postUnicode(ch, flags: flags(allMods))
        }
    }

    private func postUnicode(_ s: String, flags f: CGEventFlags) {
        var units = Array(s.utf16)
        while !units.isEmpty {
            var n = min(units.count, 20)
            // Never split a surrogate pair across events.
            if n < units.count, UTF16.isLeadSurrogate(units[n - 1]) { n -= 1 }
            let chunk = Array(units.prefix(n))
            units.removeFirst(n)
            for down in [true, false] {
                guard let ev = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: down) else { continue }
                ev.flags = f
                chunk.withUnsafeBufferPointer { ev.keyboardSetUnicodeString(stringLength: chunk.count, unicodeString: $0.baseAddress) }
                ev.post(tap: .cghidEventTap)
            }
        }
    }

    /// Type arbitrary Unicode text. Newlines and tabs become real Return/Tab presses.
    func typeText(_ s: String) {
        var buf = ""
        func flush() { if !buf.isEmpty { postUnicode(buf, flags: []); buf = "" } }
        for c in s {
            if c == "\n" || c == "\r\n" || c == "\r" { flush(); keyCombo(code: 36, mods: []) }
            else if c == "\t" { flush(); keyCombo(code: 48, mods: []) }
            else { buf.append(c) }
        }
        flush()
    }

    // MARK: - Safety

    func releaseAll() {
        for raw in buttonsDown {
            let btn = CGMouseButton(rawValue: raw) ?? .left
            let type: CGEventType = btn == .left ? .leftMouseUp : btn == .right ? .rightMouseUp : .otherMouseUp
            postButton(btn, type, state: 1)
        }
        buttonsDown.removeAll()
        for m in Input.modOrder.reversed() where heldMods.contains(m) {
            heldMods.remove(m)
            postFlagsChanged(m, down: false, resulting: heldMods)
        }
    }
}

// Reverse keyboard-layout lookup: character -> (virtual keycode, needs shift).
final class Layout {
    static let shared = Layout()
    private var map: [String: (CGKeyCode, Bool)] = [:]
    private var sourceID = ""

    private static let usFallback: [String: CGKeyCode] = [
        "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12,
        "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23,
        "=": 24, "9": 25, "7": 26, "-": 27, "8": 28, "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34,
        "p": 35, "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44, "n": 45, "m": 46,
        ".": 47, "`": 50, " ": 49,
    ]

    private func rebuildIfNeeded() {
        guard let src = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue() else { return }
        var id = ""
        if let p = TISGetInputSourceProperty(src, kTISPropertyInputSourceID) {
            id = Unmanaged<CFString>.fromOpaque(p).takeUnretainedValue() as String
        }
        if id == sourceID && !map.isEmpty { return }
        sourceID = id
        map = [:]
        guard let dataPtr = TISGetInputSourceProperty(src, kTISPropertyUnicodeKeyLayoutData) else { return }
        let data = Unmanaged<CFData>.fromOpaque(dataPtr).takeUnretainedValue() as Data
        data.withUnsafeBytes { raw in
            guard let layout = raw.baseAddress?.assumingMemoryBound(to: UCKeyboardLayout.self) else { return }
            for shift in [false, true] {
                for code in 0..<128 {
                    var dead: UInt32 = 0
                    var len = 0
                    var chars = [UniChar](repeating: 0, count: 4)
                    let modState: UInt32 = shift ? UInt32(shiftKey >> 8) & 0xff : 0
                    let st = UCKeyTranslate(layout, UInt16(code), UInt16(kUCKeyActionDisplay), modState,
                                            UInt32(LMGetKbdType()), OptionBits(kUCKeyTranslateNoDeadKeysBit),
                                            &dead, 4, &len, &chars)
                    guard st == noErr, len > 0 else { continue }
                    let s = String(utf16CodeUnits: chars, count: len)
                    if map[s] == nil { map[s] = (CGKeyCode(code), shift) }
                }
            }
        }
    }

    func keyCode(for ch: String) -> (CGKeyCode, Bool)? {
        rebuildIfNeeded()
        if let hit = map[ch] { return hit }
        let lower = ch.lowercased()
        if lower != ch, let hit = map[lower] { return (hit.0, true) }
        if let code = Layout.usFallback[lower] { return (code, lower != ch) }
        return nil
    }
}
