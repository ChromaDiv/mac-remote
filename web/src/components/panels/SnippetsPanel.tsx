"use client";
import { computerName } from "@/lib/os";
import { useState } from "react";
import { getTransport, sendKey } from "@/lib/remote";
import { settingsStore, uid, type Snippet } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { Icon } from "../Icon";
import { PanelScroll, Pressable, Row, Sheet, Toggle, toast } from "../ui";

export function SnippetsPanel() {
  const snippets = useStore(settingsStore, (s) => s.snippets);
  const [edit, setEdit] = useState<Snippet | null>(null);

  const send = (s: Snippet) => {
    getTransport()?.sendJson({ t: "text", s: s.text });
    if (s.pressReturn) setTimeout(() => sendKey({ k: "return" }), 40);
    toast(`Sent “${s.name}”`);
  };

  return (
    <PanelScroll>
      <div className="space-y-2">
        {snippets.map((s) => (
          <Pressable key={s.id} onPress={() => send(s)} onLongPress={() => setEdit(s)} className="flex min-h-16 w-full items-center gap-3 rounded-[20px] bg-surface px-4 text-left">
            <Icon name="snippets" size={22} className="shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[16px] font-semibold">{s.name}</div>
              <div className="truncate text-[13px] text-fg-2">{s.text}{s.pressReturn ? " ↩" : ""}</div>
            </div>
          </Pressable>
        ))}
        <button type="button" className="pressable control flex min-h-14 w-full items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-line text-[16px] font-semibold text-accent" onClick={() => setEdit({ id: uid(), name: "", text: "", pressReturn: false })}>
          <Icon name="plus" size={20} /> New snippet
        </button>
        <p className="px-1 pt-1 text-[13px] text-fg-2">Tap to type it on the {computerName()}. Long-press to edit or delete.</p>
      </div>
      <SnippetEditor value={edit} onClose={() => setEdit(null)} />
    </PanelScroll>
  );
}

function SnippetEditor({ value, onClose }: { value: Snippet | null; onClose: () => void }) {
  const [d, setD] = useState<Snippet | null>(value);
  const [last, setLast] = useState(value);
  if (value !== last) { setLast(value); setD(value); }
  if (!d) return null;
  const list = settingsStore.get().snippets;
  const exists = list.some((s) => s.id === d.id);
  const save = () => {
    if (!d.text) { toast("Snippet text is empty"); return; }
    const item = { ...d, name: d.name.trim() || d.text.slice(0, 24) };
    settingsStore.set({ snippets: exists ? list.map((s) => (s.id === d.id ? item : s)) : [...list, item] });
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={exists ? "Edit snippet" : "New snippet"}>
      <div className="space-y-3">
        <input className="w-full rounded-[14px] bg-surface-2 px-4 py-3 outline-none" placeholder="Name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        <textarea className="min-h-28 w-full resize-none rounded-[14px] bg-surface-2 px-4 py-3 outline-none" placeholder="Text to type" value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} />
        <div className="rounded-[14px] bg-surface-2"><Row label="Press Return after"><Toggle value={d.pressReturn} onChange={(v) => setD({ ...d, pressReturn: v })} /></Row></div>
        <div className="flex gap-2">
          {exists && <button type="button" className="pressable control min-h-12 flex-1 rounded-[20px] bg-surface-2 font-semibold text-danger" onClick={() => { settingsStore.set({ snippets: list.filter((s) => s.id !== d.id) }); onClose(); }}>Delete</button>}
          <button type="button" className="pressable control min-h-12 flex-1 rounded-[20px] bg-accent font-semibold text-white" onClick={save}>Save</button>
        </div>
      </div>
    </Sheet>
  );
}
