"use client";
import { useEffect, useState } from "react";
import { PRESET_IDS, getPreset, resolvePreset, type Action } from "@macremote/protocol";
import { getTransport, media, runAction } from "@/lib/remote";
import { settingsStore } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { usePoll, useRafThrottle } from "@/lib/hooks";
import { Icon } from "../Icon";
import { Card, Key, PanelScroll, Pressable, Section, Slider, cx } from "../ui";

const fmt = (s?: number) => (s == null || !Number.isFinite(s) ? "" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

export function MediaPanel() {
  const override = useStore(settingsStore, (s) => s.presetOverride);
  const { data: np, refresh } = usePoll("nowPlaying", undefined, 2000);
  const preset = override ? getPreset(override) : resolvePreset(np);
  const [vol, setVol] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!dragging && np?.volume != null) setVol(np.volume);
  }, [np?.volume, dragging]);

  const sendVolume = useRafThrottle<number>((v) => getTransport()?.sendJson({ t: "volume", v }));
  const act = (a: Action | null) => { if (a) { runAction(a); setTimeout(refresh, 350); } };

  const track = np?.track;
  const playing = track ? track.state === "playing" : undefined;

  return (
    <PanelScroll>
      <Card className="mb-4 flex items-center gap-3 p-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
          <Icon name={playing ? "media" : "pause"} size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">
            {track && (preset.id === "music" || preset.id === "spotify" || !np?.app || track.state === "playing")
              ? track.name || "Unknown track"
              : np?.windowTitle || np?.app?.name || "Nothing detected"}
          </div>
          <div className="truncate text-[13px] text-fg-2">
            {track && (preset.id === "music" || preset.id === "spotify" || track.state === "playing")
              ? `${track.artist}${track.album ? ` — ${track.album}` : ""} · ${track.source}${track.duration ? ` · ${fmt(track.position)} / ${fmt(track.duration)}` : ""}`
              : np?.app ? np.app.name : "Waiting for the Mac…"}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-fg-2">{preset.label}</span>
      </Card>

      {preset.needsFocus && np?.app && (
        <p className="-mt-2 mb-3 px-1 text-[12px] text-fg-2">Keys go to the frontmost app ({np.app.name}). Click the video once if it doesn’t respond.</p>
      )}

      <div className="mb-6 flex items-center justify-between gap-2 px-1">
        <RoundButton label="Previous" onPress={() => act(preset.prev)}><Icon name="prev" size={26} /></RoundButton>
        <RoundButton label={`Back ${preset.seekSeconds}s`} onPress={() => act(preset.back)} repeat>
          <Icon name="back10" size={28} />
        </RoundButton>
        <RoundButton big label="Play / pause" onPress={() => act(preset.playPause)}>
          <Icon name={playing ? "pause" : "play"} size={34} />
        </RoundButton>
        <RoundButton label={`Forward ${preset.seekSeconds}s`} onPress={() => act(preset.forward)} repeat>
          <Icon name="fwd10" size={28} />
        </RoundButton>
        <RoundButton label="Next" onPress={() => act(preset.next)}><Icon name="next" size={26} /></RoundButton>
      </div>

      <Section title="Volume">
        <Card className="flex items-center gap-2 px-3 py-1">
          <Pressable label="Mute" onPress={() => { media("mute"); setTimeout(refresh, 250); }} className={cx("flex h-11 w-11 items-center justify-center rounded-full", np?.muted ? "text-danger" : "text-fg-2")}>
            <Icon name={np?.muted ? "mute" : "volume"} size={22} />
          </Pressable>
          {vol != null ? (
            <Slider
              label="Volume"
              value={vol}
              min={0}
              max={100}
              onChange={(v) => { setDragging(true); setVol(v); sendVolume(v); }}
              onCommit={(v) => { getTransport()?.sendJson({ t: "volume", v }); setDragging(false); setTimeout(refresh, 300); }}
            />
          ) : (
            <div className="flex flex-1 gap-2 py-1">
              <Key wide onPress={() => media("voldown")} repeat>−</Key>
              <Key wide onPress={() => media("volup")} repeat>+</Key>
            </div>
          )}
          <span className="w-9 text-right text-[13px] tabular-nums text-fg-2">{vol ?? ""}</span>
        </Card>
        {vol != null && (
          <div className="mt-2 flex gap-2">
            <Key wide onPress={() => media("voldown")} repeat>Volume −</Key>
            <Key wide onPress={() => media("volup")} repeat>Volume +</Key>
          </div>
        )}
      </Section>

      <Section title="Display">
        <div className="flex gap-2">
          <Key wide repeat onPress={() => media("brightdown")}><Icon name="sunDim" size={18} /> Dimmer</Key>
          <Key wide repeat onPress={() => media("brightup")}><Icon name="sun" size={18} /> Brighter</Key>
          <Key wide onPress={() => act(preset.fullscreen ?? { type: "key", ch: "f", mods: ["cmd", "ctrl"] })}><Icon name="fullscreen" size={18} /> Full</Key>
        </div>
      </Section>

      <Section title="Control preset">
        <div className="flex flex-wrap gap-2">
          {[null, ...PRESET_IDS].map((id) => (
            <button
              key={id ?? "auto"}
              type="button"
              onClick={() => settingsStore.set({ presetOverride: id })}
              className={cx("control min-h-9 rounded-full px-3.5 text-[13px] font-semibold", override === id ? "bg-accent text-white" : "bg-surface shadow-[var(--shadow)]")}
            >
              {id ? getPreset(id).label : `Auto${!override ? ` (${resolvePreset(np).label})` : ""}`}
            </button>
          ))}
        </div>
        <p className="mt-2 px-1 text-[12px] text-fg-2">Auto picks controls from the frontmost app and browser tab (YouTube, Netflix, Disney+, Prime Video), or a playing Music/Spotify.</p>
      </Section>
    </PanelScroll>
  );
}

function RoundButton({ children, onPress, big, label, repeat }: { children: React.ReactNode; onPress: () => void; big?: boolean; label: string; repeat?: boolean }) {
  return (
    <Pressable
      label={label}
      onPress={onPress}
      repeat={repeat}
      className={cx("flex items-center justify-center rounded-full shadow-[var(--shadow)]", big ? "h-20 w-20 bg-accent text-white" : "h-14 w-14 bg-surface")}
    >
      {children}
    </Pressable>
  );
}
