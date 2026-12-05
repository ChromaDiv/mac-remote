"use client";
import { canVibrate, deviceName, platform } from "@/lib/device";
import { useEffect, useState } from "react";
import { ACCENTS, DEFAULT_SETTINGS, WALLPAPERS, orderedPanels, settingsStore, wallpaperOf, type Accent, type PanelId } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { connStore, request } from "@/lib/remote";
import { pairingStore, savePairing } from "@/lib/pairing";
import type { AgentStatus } from "@macremote/protocol";
import { PANEL_META } from "../TabBar";
import { Icon } from "../Icon";
import { Card, PanelScroll, Row, Section, Segmented, Slider, Toggle, cx, toast } from "../ui";


export function SettingsPanel() {
  const s = useStore(settingsStore);
  const conn = useStore(connStore);
  const pairing = useStore(pairingStore, (p) => p.pairing);
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const set = settingsStore.set;
  const panels = orderedPanels(s);

  const move = (p: PanelId, dir: -1 | 1) => {
    const list = [...panels];
    const i = list.indexOf(p);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set({ panelOrder: list });
  };

  return (
    <PanelScroll>
      <Section title="Trackpad">
        <Card>
          <Row label="Pointer speed" hint={s.sensitivity.toFixed(1) + "×"}>
            <div className="w-40"><Slider label="Pointer speed" value={s.sensitivity} min={0.4} max={4} step={0.1} onChange={(v) => set({ sensitivity: v })} /></div>
          </Row>
          <Row label="Acceleration" hint="Slow = precise, fast = far"><Toggle value={s.acceleration} onChange={(v) => set({ acceleration: v })} /></Row>
          <Row label="Scroll speed" hint={s.scrollSpeed.toFixed(1) + "×"}>
            <div className="w-40"><Slider label="Scroll speed" value={s.scrollSpeed} min={0.3} max={4} step={0.1} onChange={(v) => set({ scrollSpeed: v })} /></div>
          </Row>
          <Row label="Natural scrolling" hint="Content follows your fingers"><Toggle value={s.naturalScroll} onChange={(v) => set({ naturalScroll: v })} /></Row>
          <Row label="Air mouse speed" hint={s.airSensitivity.toFixed(1) + "×"}>
            <div className="w-40"><Slider label="Air mouse speed" value={s.airSensitivity} min={0.3} max={3} step={0.1} onChange={(v) => set({ airSensitivity: v })} /></div>
          </Row>
          <Row label="Three fingers" hint={s.threeFinger === "drag" ? "Move to drag, like Three-finger drag on a Mac" : "Swipe ← → for Spaces, ↑ Mission Control, ↓ App Exposé"}>
            <Segmented value={s.threeFinger ?? "swipe"} onChange={(v) => set({ threeFinger: v })} options={[{ value: "swipe", label: "Swipe" }, { value: "drag", label: "Drag" }]} />
          </Row>
          <Row label="Left-handed layout"><Toggle value={s.leftHanded} onChange={(v) => set({ leftHanded: v })} /></Row>
          <Row label="Mouse buttons"><Toggle value={s.showMouseButtons} onChange={(v) => set({ showMouseButtons: v })} /></Row>
          <Row label="Scroll strip"><Toggle value={s.showScrollStrip} onChange={(v) => set({ showScrollStrip: v })} /></Row>
          <Row label={`Keep ${deviceName()} awake`} hint="While the trackpad or presenter is open"><Toggle value={s.keepAwake} onChange={(v) => set({ keepAwake: v })} /></Row>
          <Row label="Click sounds" hint={platform() === "ios" ? "Muted by the silent switch" : undefined}><Toggle value={s.sound} onChange={(v) => set({ sound: v })} /></Row>
          {canVibrate() && <Row label="Vibration" hint="Short buzz on clicks"><Toggle value={s.haptics !== false} onChange={(v) => set({ haptics: v })} /></Row>}
        </Card>
      </Section>

      <Section title="Appearance">
        <Card className="space-y-4 p-4">
          <Segmented value={s.theme} onChange={(v) => set({ theme: v })} options={[{ value: "auto", label: "Auto" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
          <div className="flex justify-between">
            {(Object.keys(ACCENTS) as Accent[]).map((a) => (
              <button key={a} type="button" aria-label={a} onClick={() => set({ accent: a })} className="control flex h-11 w-11 items-center justify-center">
                <span className={cx("h-8 w-8 rounded-full transition-transform", s.accent === a && "scale-110 ring-[3px] ring-fg/30 ring-offset-2 ring-offset-surface")} style={{ background: ACCENTS[a] }} />
              </button>
            ))}
          </div>
          <div className="mb-1 mt-1 text-[13px] text-fg-2">Background</div>
          <div className="grid grid-cols-4 gap-2.5">
            {WALLPAPERS.map((w) => {
              const selected = wallpaperOf(s) === w.id;
              return (
                <button key={w.id} type="button" onClick={() => set({ wallpaper: w.id })} className="control flex flex-col items-center gap-1.5" aria-pressed={selected}>
                  <span
                    className={cx(
                      "wallpaper relative flex h-[72px] w-full items-end justify-end overflow-hidden rounded-[16px] p-1.5 transition-transform duration-200",
                      `wp-${w.id}`,
                      selected ? "scale-[1.03] shadow-[0_0_0_2.5px_var(--accent)]" : "shadow-[inset_0_0_0_0.5px_var(--hairline)]",
                    )}
                  >
                    {selected && (
                      <span className="relative flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white">
                        <Icon name="check" size={13} />
                      </span>
                    )}
                  </span>
                  <span className={cx("text-[12px]", selected ? "font-semibold text-fg" : "text-fg-2")}>{w.label}</span>
                </button>
              );
            })}
          </div>
        </Card>
      </Section>

      <Section title="Tabs" right={<span className="text-[13px] text-fg-2">First 4 show in the tab bar</span>}>
        <Card>
          {panels.map((p, i) => {
            const hidden = s.hiddenPanels.includes(p);
            return (
              <div key={p} className="flex min-h-12 items-center gap-3 border-b border-line px-4 last:border-b-0">
                <Icon name={PANEL_META[p].icon} size={22} className={hidden ? "text-fg-2" : "text-accent"} />
                <span className={cx("flex-1 text-[16px]", hidden && "text-fg-2 line-through")}>{PANEL_META[p].label}</span>
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(p, -1)} className="control flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-25"><Icon name="up" size={20} /></button>
                <button type="button" aria-label="Move down" disabled={i === panels.length - 1} onClick={() => move(p, 1)} className="control flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-25"><Icon name="down" size={20} /></button>
                {p !== "settings" && (
                  <button type="button" aria-label={hidden ? "Show" : "Hide"} onClick={() => set({ hiddenPanels: hidden ? s.hiddenPanels.filter((x) => x !== p) : [...s.hiddenPanels, p] })} className="control flex h-10 w-10 items-center justify-center rounded-full">
                    <Icon name={hidden ? "eyeOff" : "eye"} size={20} />
                  </button>
                )}
              </div>
            );
          })}
        </Card>
      </Section>

      <Section title="Mac">
        <Card>
          <Row label="Host" hint={conn.host ?? pairing?.host ?? "—"}><span className={cx("text-[13px] font-semibold", conn.status === "open" ? "text-ok" : "text-warn")}>{conn.status}</span></Row>
          <Row label="Agent permissions" hint={status ? `Accessibility ${status.accessibility ? "✓" : "✗"} · Screen Recording ${status.screenRecording ? "✓" : "✗"} · v${status.version}` : "Tap Check"}>
            <button type="button" className="control rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold" onClick={() => request("status").then(setStatus).catch((e) => toast((e as Error).message))}>Check</button>
          </Row>
          <Row label="Display info" hint={useDisplayInfo()}><span /></Row>
          <Row label="Demo mode" hint="Use a simulated Mac">
            <Toggle value={pairing?.host === "mock"} onChange={(v) => savePairing(v ? { host: "mock", token: "mock-token-mock-token-mock" } : null)} />
          </Row>
          <Row label={`Unpair this ${deviceName()}`}>
            <button type="button" className="control rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold text-danger" onClick={() => savePairing(null)}>Unpair</button>
          </Row>
        </Card>
      </Section>

      <button type="button" className="pressable control mb-4 min-h-12 w-full rounded-[20px] bg-surface text-[16px] font-semibold text-danger" onClick={() => { set({ ...DEFAULT_SETTINGS, snippets: s.snippets, shortcuts: s.shortcuts, favoriteApps: s.favoriteApps }); toast("Settings reset"); }}>
        Reset settings
      </button>
    </PanelScroll>
  );
}

/**
 * What the phone reports about the screen: Home Screen mode, safe areas and the app's height vs the
 * screen's. Shown so layout issues on a real iPhone can be diagnosed from one screenshot.
 */
function useDisplayInfo(): string {
  const [info, setInfo] = useState("…");
  useEffect(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom) 0";
    document.body.appendChild(probe);
    const read = () => {
      const cs = getComputedStyle(probe);
      const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
      setInfo(
        `${standalone ? "Home Screen app" : "Browser"} · safe area top ${parseFloat(cs.paddingTop)} / bottom ${parseFloat(cs.paddingBottom)} · ` +
        `app ${innerWidth}×${innerHeight} · screen ${screen.width}×${screen.height}`,
      );
    };
    read();
    addEventListener("resize", read);
    return () => { removeEventListener("resize", read); probe.remove(); };
  }, []);
  return info;
}

