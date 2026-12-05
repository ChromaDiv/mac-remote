import AppKit
import CoreAudio
import AudioToolbox

// Media keys (NSEvent systemDefined), absolute volume (CoreAudio) and brightness.
enum Media {
    // IOKit hidsystem/ev_keymap.h
    static let keyTypes: [String: Int32] = [
        "volup": 0, "voldown": 1, "brightup": 2, "brightdown": 3, "mute": 7,
        "play": 16, "next": 17, "prev": 18,
    ]

    static func postSystemKey(_ key: Int32) {
        for down in [true, false] {
            let flags = NSEvent.ModifierFlags(rawValue: down ? 0xa00 : 0xb00)
            let data1 = Int((key << 16) | ((down ? 0xa : 0xb) << 8))
            let ev = NSEvent.otherEvent(with: .systemDefined, location: .zero, modifierFlags: flags,
                                        timestamp: 0, windowNumber: 0, context: nil,
                                        subtype: 8, data1: data1, data2: -1)
            ev?.cgEvent?.post(tap: .cghidEventTap)
        }
    }

    static func key(_ name: String) {
        if name == "brightup" || name == "brightdown" {
            if Brightness.step(up: name == "brightup") { return }
        }
        if let k = keyTypes[name] { postSystemKey(k) }
    }

    // MARK: - CoreAudio volume

    private static func defaultOutput() -> AudioDeviceID? {
        var id = AudioDeviceID(0)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultOutputDevice,
                                              mScope: kAudioObjectPropertyScopeGlobal,
                                              mElement: kAudioObjectPropertyElementMain)
        let st = AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &id)
        return st == noErr && id != 0 ? id : nil
    }

    private static var volumeAddr = AudioObjectPropertyAddress(
        mSelector: kAudioHardwareServiceDeviceProperty_VirtualMainVolume,
        mScope: kAudioDevicePropertyScopeOutput, mElement: kAudioObjectPropertyElementMain)
    private static var muteAddr = AudioObjectPropertyAddress(
        mSelector: kAudioDevicePropertyMute, mScope: kAudioDevicePropertyScopeOutput,
        mElement: kAudioObjectPropertyElementMain)

    static func getVolume() -> (Double?, Bool?) {
        guard let dev = defaultOutput() else { return (nil, nil) }
        var vol = Float32(0)
        var size = UInt32(MemoryLayout<Float32>.size)
        let vOK = AudioObjectHasProperty(dev, &volumeAddr) &&
            AudioObjectGetPropertyData(dev, &volumeAddr, 0, nil, &size, &vol) == noErr
        var mute = UInt32(0)
        size = UInt32(MemoryLayout<UInt32>.size)
        let mOK = AudioObjectHasProperty(dev, &muteAddr) &&
            AudioObjectGetPropertyData(dev, &muteAddr, 0, nil, &size, &mute) == noErr
        return (vOK ? (Double(vol) * 100).rounded() : nil, mOK ? mute != 0 : nil)
    }

    @discardableResult
    static func setVolume(_ percent: Double) -> Bool {
        guard let dev = defaultOutput() else { return false }
        var settable = DarwinBoolean(false)
        guard AudioObjectHasProperty(dev, &volumeAddr),
              AudioObjectIsPropertySettable(dev, &volumeAddr, &settable) == noErr, settable.boolValue else { return false }
        var vol = Float32(min(max(percent, 0), 100) / 100)
        let st = AudioObjectSetPropertyData(dev, &volumeAddr, 0, nil, UInt32(MemoryLayout<Float32>.size), &vol)
        // Moving the slider up implies unmute, matching the system behaviour.
        if st == noErr, vol > 0, AudioObjectHasProperty(dev, &muteAddr) {
            var zero = UInt32(0)
            AudioObjectSetPropertyData(dev, &muteAddr, 0, nil, UInt32(MemoryLayout<UInt32>.size), &zero)
        }
        return st == noErr
    }
}

// Built-in display brightness via DisplayServices (loaded dynamically, may be absent).
// Falls back to the brightness media key when unavailable (e.g. external displays).
enum Brightness {
    private typealias GetFn = @convention(c) (UInt32, UnsafeMutablePointer<Float>) -> Int32
    private typealias SetFn = @convention(c) (UInt32, Float) -> Int32

    private static let handle = dlopen("/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", RTLD_LAZY)
    private static let getFn: GetFn? = {
        guard let h = handle, let s = dlsym(h, "DisplayServicesGetBrightness") else { return nil }
        return unsafeBitCast(s, to: GetFn.self)
    }()
    private static let setFn: SetFn? = {
        guard let h = handle, let s = dlsym(h, "DisplayServicesSetBrightness") else { return nil }
        return unsafeBitCast(s, to: SetFn.self)
    }()

    static func step(up: Bool) -> Bool {
        guard let get = getFn, let set = setFn else { return false }
        let display = CGMainDisplayID()
        var value = Float(0)
        guard get(display, &value) == 0 else { return false }
        let next = min(max(value + (up ? 1 : -1) / 16, 0), 1)
        return set(display, next) == 0
    }
}
