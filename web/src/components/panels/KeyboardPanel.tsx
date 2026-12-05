"use client";
import { useRef, useState } from "react";
import { MODS, NAMED_KEYS, WIN_MODS, type Mod, type NamedKey } from "@macremote/protocol";
import { modStore, sendKey, sendText, tapModAlone, toggleMod } from "@/lib/remote";
import { settingsStore, uid, type CustomShortcut } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { sentinelDiff } from "@/lib/textdiff";
import { comboLabel, modName, modSymbol, systemShortcuts } from "@/lib/shortcuts";
import { desktopOs, useComputerName, useDesktopOs } from "@/lib/os";

const MOD_SYMBOL_MAC = (m: Parameters<typeof modSymbol>[0]) => modSymbol(m, "mac");
import { Icon } from "../Icon";
import { Key, PanelScroll, Pressable, Section, Sheet, cx, toast } from "../ui";

const SENTINEL = "​"; // keeps the field non-empty so Backspace always produces an input event

/** Sticky modifiers: tap = next key only, tap twice = held, long-press = send it alone. */
export function ModifierBar({ compact }: { compact?: boolean }) {
  const { armed, locked } = useStore(modStore);
  const os = useDesktopOs();
  const win = os === "windows";
  return (
    <div className="flex gap-2">
      {(win ? WIN_MODS : MODS).map((m) => {
        const isLocked = locked.includes(m);
        const isArmed = armed.includes(m);
        return (
          <Pressable
            key={m}
            label={`${modName(m, os)}${isLocked ? " (held)" : isArmed ? " (armed)" : ""}`}
            onPress={() => toggleMod(m)}
            onLongPress={() => tapModAlone(m)}
            className={cx(
              "relative flex h-11 flex-1 items-center justify-center gap-1 rounded-[14px] text-[16px] font-semibold",
              isLocked ? "bg-accent text-white" : isArmed ? "bg-accent/15 text-accent shadow-[inset_0_0_0_1.5px_var(--accent)]" : "bg-surface",
            )}
          >
            {win ? <span className="text-[15px]">{modName(m, os)}</span> : <>
              <span className="text-[17px]">{MOD_SYMBOL_MAC(m)}</span>
              {!compact && <span className="text-[13px]">{modName(m, os)}</span>}
            </>}
            {isLocked && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-white" />}
          </Pressable>
        );
      })}
    </div>
  );
}

function LiveInput() {
  const computer = useComputerName();
  const ref = useRef<HTMLTextAreaElement>(null);
  const prev = useRef(SENTINEL);
  const [focused, setFocused] = useState(false);
  const composing = useRef(false);

  const reset = () => {
    const el = ref.current;
    if (!el) return;
    el.value = SENTINEL;
    prev.current = SENTINEL;
    el.setSelectionRange(1, 1);
  };

  const flush = () => {
    const el = ref.current;
    if (!el || composing.current) return;
    const next = el.value;
    const { backspaces, insert } = sentinelDiff(prev.current, next, SENTINEL);
    for (let i = 0; i < backspaces; i++) sendKey({ k: "delete" });
    if (insert) sendText(insert);
    prev.current = next;
    // Keep the buffer short (and the sentinel present); clear after a newline.
    if (!next.startsWith(SENTINEL) || next.indexOf(SENTINEL, 1) >= 0 || next.includes("\n") || next.length > 80) reset();
  };

  return (
    <div className="mb-4">
      <div className={cx("card relative rounded-[22px] transition-shadow", focused && "shadow-[0_0_0_2px_var(--accent)]")}>
        <textarea
          ref={ref}
          defaultValue={SENTINEL}
          rows={2}
          autoCapitalize="sentences"
          autoComplete="off"
          spellCheck
          enterKeyHint="send"
          aria-label={`Type on your ${computer}`}
          className="block w-full resize-none bg-transparent px-4 py-3 text-[17px] outline-none"
          onFocus={() => { setFocused(true); requestAnimationFrame(() => { const el = ref.current; if (el) el.setSelectionRange(el.value.length, el.value.length); }); }}
          onBlur={() => setFocused(false)}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={() => { composing.current = false; flush(); }}
          onInput={flush}
          onKeyDown={(e) => {
            // Hardware keyboards: keys that don't produce text, and shortcuts.
            const named: Record<string, NamedKey> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Escape: "esc", Tab: "tab", Home: "home", End: "end", PageUp: "pgup", PageDown: "pgdn" };
            const mods: Mod[] = [];
            if (e.metaKey) mods.push("cmd");
            if (e.ctrlKey) mods.push("ctrl");
            if (e.altKey && (e.metaKey || e.ctrlKey)) mods.push("opt");
            if (e.shiftKey && (e.metaKey || e.ctrlKey || named[e.key])) mods.push("shift");
            if (named[e.key]) { e.preventDefault(); sendKey({ k: named[e.key] }, mods); return; }
            if ((e.metaKey || e.ctrlKey) && e.key.length === 1) { e.preventDefault(); sendKey({ ch: e.key.toLowerCase() }, mods); }
          }}
        />
        {!focused && (
          <button type="button" className="control absolute inset-0 flex items-center justify-center gap-2 rounded-[20px] text-[16px] font-medium text-fg-2" onClick={() => ref.current?.focus()}>
            <Icon name="keyboard" size={22} /> Tap to type on your {computer}
          </button>
        )}
      </div>
      <p className="mt-1.5 px-1 text-[13px] text-fg-2">Any language, autocorrect and dictation work. Arm a modifier, then type a letter to send a shortcut.</p>
    </div>
  );
}

const NAV: { k: NamedKey; label: React.ReactNode; repeat?: boolean }[] = [
  { k: "esc", label: "esc" }, { k: "tab", label: "⇥" }, { k: "delete", label: "⌫", repeat: true }, { k: "fdelete", label: "⌦", repeat: true }, { k: "return", label: "↩" },
];
const NAV2: { k: NamedKey; label: string }[] = [
  { k: "home", label: "Home" }, { k: "end", label: "End" }, { k: "pgup", label: "PgUp" }, { k: "pgdn", label: "PgDn" },
];

export function KeyboardPanel() {
  const shortcuts = useStore(settingsStore, (s) => s.shortcuts);
  const [editing, setEditing] = useState<CustomShortcut | null>(null);
  const os = useDesktopOs();
  const computer = useComputerName();

  return (
    <PanelScroll>
      <LiveInput />
      <Section><ModifierBar /></Section>

      <Section title="Keys">
        <div className="mb-2 flex gap-2">
          {NAV.map((n) => <Key key={n.k} wide repeat={n.repeat} onPress={() => sendKey({ k: n.k })}>{n.label}</Key>)}
        </div>
        <div className="flex gap-2">
          <div className="grid flex-1 grid-cols-2 gap-2">
            {NAV2.map((n) => <Key key={n.k} onPress={() => sendKey({ k: n.k })} className="text-[13px]">{n.label}</Key>)}
          </div>
          <div className="grid w-[9.5rem] grid-cols-3 grid-rows-2 gap-2">
            <span />
            <Key repeat onPress={() => sendKey({ k: "up" })} label="Up"><Icon name="up" size={20} /></Key>
            <span />
            <Key repeat onPress={() => sendKey({ k: "left" })} label="Left"><Icon name="left" size={20} /></Key>
            <Key repeat onPress={() => sendKey({ k: "down" })} label="Down"><Icon name="down" size={20} /></Key>
            <Key repeat onPress={() => sendKey({ k: "right" })} label="Right"><Icon name="right" size={20} /></Key>
          </div>
        </div>
      </Section>

      <Section title="Function keys">
        <div className="grid grid-cols-6 gap-2">
          {(["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12"] as NamedKey[]).map((k) => (
            <Key key={k} className="px-0 text-[13px]" onPress={() => sendKey({ k })}>{k.toUpperCase()}</Key>
          ))}
        </div>
      </Section>

      <Section
        title="My shortcuts"
        right={<button type="button" className="control text-[15px] font-semibold text-accent" onClick={() => setEditing({ id: uid(), label: "", ch: "", mods: [os === "windows" ? "ctrl" : "cmd"] })}>Add</button>}
      >
        {shortcuts.length === 0 ? (
          <p className="px-1 text-[13px] text-fg-2">Add buttons for any key combination. Long-press one to edit it.</p>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {shortcuts.map((s) => (
              <ShortcutButton key={s.id} label={s.label} combo={comboLabel(s, os)} onPress={() => sendKey({ k: s.k, ch: s.ch }, s.mods)} onLongPress={() => setEditing(s)} />
            ))}
          </div>
        )}
      </Section>

      <Section title={`${computer} shortcuts`}>
        <div className="grid grid-cols-3 gap-2">
          {systemShortcuts(os).map((s) => (
            <ShortcutButton key={s.label} label={s.label} combo={comboLabel(s, os)} onPress={() => sendKey({ k: s.k, ch: s.ch }, s.mods)} />
          ))}
        </div>
      </Section>

      <ShortcutEditor value={editing} onClose={() => setEditing(null)} />
    </PanelScroll>
  );
}

export function ShortcutButton({ label, combo, onPress, onLongPress }: { label: string; combo: string; onPress: () => void; onLongPress?: () => void }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} className="flex min-h-16 flex-col items-center justify-center rounded-[18px] bg-surface px-1">
      <span className="text-[17px] font-semibold tracking-wide">{combo}</span>
      <span className="mt-0.5 line-clamp-1 text-[12px] text-fg-2">{label}</span>
    </Pressable>
  );
}

function ShortcutEditor({ value, onClose }: { value: CustomShortcut | null; onClose: () => void }) {
  const [draft, setDraft] = useState<CustomShortcut | null>(value);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) { setLastValue(value); setDraft(value); }
  if (!draft) return null;
  const exists = settingsStore.get().shortcuts.some((s) => s.id === draft.id);
  const os = desktopOs();
  const keyValue = draft.k ?? draft.ch ?? "";

  const save = () => {
    if (!draft.k && !(draft.ch && [...draft.ch].length === 1)) { toast("Pick a key or a single character"); return; }
    const label = draft.label.trim() || comboLabel(draft, os);
    const list = settingsStore.get().shortcuts;
    settingsStore.set({ shortcuts: exists ? list.map((s) => (s.id === draft.id ? { ...draft, label } : s)) : [...list, { ...draft, label }] });
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={exists ? "Edit shortcut" : "New shortcut"}>
      <div className="space-y-3">
        <input className="w-full rounded-[14px] bg-surface-2 px-4 py-3 outline-none" placeholder="Label (e.g. Comment line)" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
        <div className="flex gap-2">
          {(os === "windows" ? WIN_MODS : MODS).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setDraft({ ...draft, mods: draft.mods.includes(m) ? draft.mods.filter((x) => x !== m) : [...draft.mods, m] })}
              className={cx("control h-11 flex-1 rounded-[14px] text-[16px] font-semibold", draft.mods.includes(m) ? "bg-accent text-white" : "bg-surface-2")}
            >
              {os === "windows" ? modName(m, os) : `${modSymbol(m)} ${modName(m)}`}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            className="w-20 rounded-[14px] bg-surface-2 px-4 py-3 text-center outline-none"
            placeholder="Key"
            maxLength={2}
            autoCapitalize="none"
            value={draft.ch ?? ""}
            onChange={(e) => setDraft({ ...draft, ch: e.target.value.slice(-1).toLowerCase(), k: undefined })}
          />
          <select
            className="flex-1 rounded-[14px] bg-surface-2 px-3 outline-none"
            value={draft.k ?? ""}
            onChange={(e) => setDraft({ ...draft, k: (e.target.value || undefined) as NamedKey | undefined, ch: e.target.value ? undefined : draft.ch })}
          >
            <option value="">…or a special key</option>
            {NAMED_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </div>
        <p className="text-center text-[20px] font-semibold">{keyValue ? comboLabel(draft, os) : "—"}</p>
        <div className="flex gap-2">
          {exists && (
            <button type="button" className="pressable control min-h-12 flex-1 rounded-[20px] bg-surface-2 font-semibold text-danger" onClick={() => { settingsStore.set({ shortcuts: settingsStore.get().shortcuts.filter((s) => s.id !== draft.id) }); onClose(); }}>
              Delete
            </button>
          )}
          <button type="button" className="pressable control min-h-12 flex-1 rounded-[20px] bg-accent font-semibold text-white" onClick={save}>Save</button>
        </div>
      </div>
    </Sheet>
  );
}
