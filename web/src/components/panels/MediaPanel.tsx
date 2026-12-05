"use client";
import { computerName } from "@/lib/os";
import { useEffect, useState } from "react";
import {
  getPreset, presetIdsFor, resolvePreset, routeMediaAction,
  type Action, type MediaActionKind, type MediaTarget,
} from "@macremote/protocol";
import { getTransport, media, request, runAction } from "@/lib/remote";
import { settingsStore } from "@/lib/settings";
import { useDesktopOs } from "@/lib/os";
import { useStore } from "@/lib/store";
import { usePoll, useRafThrottle } from "@/lib/hooks";
import { Icon } from "../Icon";
import { Key, PanelScroll, Pressable, Section, Slider, cx } from "../ui";

const fmt = (s?: number) => (s == null || !Number.isFinite(s) ? "" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

/**
 * The player last seen in front (a browser on YouTube, VLC…). Kept across tab switches so the
 * controls keep working after you switch to another app on the Mac.
 */
let lastTarget: (MediaTarget & { at: number }) | null = null;
const TARGET_TTL_MS = 60 * 60_000;

export function MediaPanel() {
  const override = useStore(settingsStore, (s) => s.presetOverride);
  const { data: np, refresh } = usePoll("nowPlaying", undefined, 2000);
  const os = useDesktopOs();
  const resolved = resolvePreset(np, os);
  if (resolved.needsFocus && np?.app) {
    lastTarget = { pid: np.app.pid, bundleId: np.app.bundleId, name: np.app.name, presetId: resolved.id, at: Date.now() };
  }
  const target = lastTarget && Date.now() - lastTarget.at < TARGET_TTL_MS ? lastTarget : null;
  // Auto: if nothing playable is in front but a player was recently, keep its controls.
  const autoPreset = resolved.id === "generic" && target && !(np?.track?.state === "playing") ? getPreset(target.presetId, os) : resolved;
  const preset = override && presetIdsFor(os).includes(override) ? getPreset(override, os) : autoPreset;
  const [vol, setVol] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  // Flip the icon the moment play/pause is tapped; the Mac's answer confirms it shortly after.
  const [optimistic, setOptimistic] = useState<{ playing: boolean; until: number } | null>(null);

  useEffect(() => {
    if (!dragging && np?.volume != null) setVol(np.volume);
  }, [np?.volume, dragging]);

  const sendVolume = useRafThrottle<number>((v) => getTransport()?.sendJson({ t: "volume", v }));
  const act = (a: Action | null, kind: MediaActionKind) => {
    if (!a) return;
    if (kind === "playPause" && shown !== null) setOptimistic({ playing: !shown, until: Date.now() + 2500 });
    const routed = routeMediaAction(preset, kind, a, np?.app?.pid ?? null, target);
    if (routed.activate) {
      // Keys only reach the frontmost app: bring the player forward, then send.
      void request("activate", routed.activate).catch(() => {}).finally(() => setTimeout(() => runAction(routed.action), 150));
    } else {
      runAction(routed.action);
    }
    setTimeout(refresh, 400);
  };

  const track = np?.track;
  // The real playback state is only known for Music and Spotify (they report it through
  // AppleScript). Browsers don't share it, so their button shows a combined play/pause glyph.
  // On Windows the agent reads the system media session, which reports the state for any player.
  const stateKnown = !!track && (os === "windows" || preset.id === "music" || preset.id === "spotify");
  const realPlaying = stateKnown ? track!.state === "playing" : null;
  const shown = realPlaying === null ? null : optimistic && Date.now() < optimistic.until ? optimistic.playing : realPlaying;
  const playing = shown ?? undefined;
  const showTrack = !!track && (preset.id === "music" || preset.id === "spotify" || !np?.app || track.state === "playing");
  const title = showTrack ? track!.name || "Unknown track" : np?.windowTitle || np?.app?.name || "Nothing detected";
  const subtitle = showTrack
    ? `${track!.artist}${track!.album ? ` — ${track!.album}` : ""} · ${track!.source}`
    : np?.app ? np.app.name : `Waiting for the ${computerName(os)}…`;

  return (
    <PanelScroll>
      {/* Now playing: an ambient card that takes the accent color, like album art light. */}
      <div className="card relative mb-5 overflow-hidden rounded-[28px] p-4">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(90%_120%_at_0%_0%,color-mix(in_srgb,var(--accent)_30%,transparent),transparent_65%),radial-gradient(70%_90%_at_100%_100%,color-mix(in_srgb,var(--accent)_14%,transparent),transparent_70%)]" />
        <div className="relative flex items-center gap-3.5">
          <div className="accent-fill flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[16px] text-white">
            <Icon name="media" size={26} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[17px] font-semibold tracking-tight">{title}</div>
            <div className="truncate text-[13px] text-fg-2">{subtitle}</div>
          </div>
          <span className="shrink-0 self-start rounded-full bg-surface/70 px-2.5 py-1 text-[12px] font-semibold text-fg-2 shadow-[inset_0_0_0_0.5px_var(--hairline)] backdrop-blur">{preset.label}</span>
        </div>
        {showTrack && track?.duration ? (
          <div className="relative mt-4">
            <div className="h-[5px] overflow-hidden rounded-full bg-fg-2/20">
              <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${Math.min(100, ((track.position ?? 0) / track.duration) * 100)}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-[12px] font-medium tabular-nums text-fg-2">
              <span>{fmt(track.position)}</span><span>{fmt(track.duration)}</span>
            </div>
          </div>
        ) : null}
      </div>

      {preset.needsFocus && target && np?.app && np.app.pid !== target.pid && (
        <p className="-mt-2 mb-3 px-1 text-[13px] text-fg-2">Controlling {target.name}. Seeking brings it to the front.</p>
      )}

      <div className="mb-7 flex items-center justify-between gap-1 px-0.5">
        <RoundButton label="Previous" onPress={() => act(preset.prev, "prev")}><Icon name="prev" size={26} /></RoundButton>
        <RoundButton label={`Back ${preset.seekSeconds}s`} onPress={() => act(preset.back, "back")} repeat>
          <Icon name="back10" size={28} />
        </RoundButton>
        <RoundButton big label="Play / pause" onPress={() => act(preset.playPause, "playPause")}>
          <Icon name={shown === null ? "playpause" : shown ? "pause" : "play"} size={shown === null ? 38 : 34} />
        </RoundButton>
        <RoundButton label={`Forward ${preset.seekSeconds}s`} onPress={() => act(preset.forward, "forward")} repeat>
          <Icon name="fwd10" size={28} />
        </RoundButton>
        <RoundButton label="Next" onPress={() => act(preset.next, "next")}><Icon name="next" size={26} /></RoundButton>
      </div>

      <Section title="Volume">
        {vol != null ? (
          <div className="flex items-center gap-2.5">
            <Pressable label="Mute" onPress={() => { media("mute"); setTimeout(refresh, 250); }} className={cx("flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[18px] bg-surface", np?.muted ? "text-danger" : "text-fg")}>
              <Icon name={np?.muted ? "mute" : "volume"} size={22} />
            </Pressable>
            <div className="relative min-w-0 flex-1">
              <Slider
                fat
                label="Volume"
                value={vol}
                min={0}
                max={100}
                onChange={(v) => { setDragging(true); setVol(v); sendVolume(v); }}
                onCommit={(v) => { getTransport()?.sendJson({ t: "volume", v }); setDragging(false); setTimeout(refresh, 300); }}
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[16px] font-semibold tabular-nums text-fg mix-blend-normal">{vol}</span>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <Key wide onPress={() => media("voldown")} repeat>−</Key>
            <Key wide onPress={() => media("volup")} repeat>+</Key>
          </div>
        )}
        {vol != null && (
          <div className="mt-2.5 flex gap-2">
            <Key wide onPress={() => media("voldown")} repeat>Volume −</Key>
            <Key wide onPress={() => media("volup")} repeat>Volume +</Key>
          </div>
        )}
      </Section>

      <Section title="Display">
        <div className="flex gap-2">
          <Key wide repeat onPress={() => media("brightdown")}><Icon name="sunDim" size={20} /> Dimmer</Key>
          <Key wide repeat onPress={() => media("brightup")}><Icon name="sun" size={20} /> Brighter</Key>
          <Key wide onPress={() => act(preset.fullscreen ?? (os === "windows" ? { type: "key", k: "f11" } : { type: "key", ch: "f", mods: ["cmd", "ctrl"] }), "fullscreen")}><Icon name="fullscreen" size={20} /> Full</Key>
        </div>
      </Section>

      <Section title="Control preset">
        <div className="flex flex-wrap gap-2">
          {[null, ...presetIdsFor(os)].map((id) => (
            <button
              key={id ?? "auto"}
              type="button"
              onClick={() => settingsStore.set({ presetOverride: id })}
              className={cx("pressable control min-h-9 rounded-full px-3.5 text-[13px] font-semibold", override === id ? "bg-accent text-white" : "bg-surface")}
            >
              {id ? getPreset(id, os).label : `Auto${!override ? ` (${resolvePreset(np, os).label})` : ""}`}
            </button>
          ))}
        </div>
        <p className="mt-2 px-1 text-[13px] text-fg-2">Auto picks controls from the frontmost app and browser tab (YouTube, Netflix, Disney+, Prime Video), or a playing Music/Spotify.</p>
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
      className={cx("flex items-center justify-center rounded-full", big ? "h-[84px] w-[84px] bg-accent text-white" : "h-[58px] w-[58px] bg-surface")}
    >
      {children}
    </Pressable>
  );
}
