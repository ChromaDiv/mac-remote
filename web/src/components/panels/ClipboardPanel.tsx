"use client";
import { computerName, useComputerName } from "@/lib/os";
import { deviceName } from "@/lib/device";
import { useRef, useState } from "react";
import type { ClipboardData } from "@macremote/protocol";
import { request } from "@/lib/remote";
import { feedback } from "@/lib/feedback";
import { Icon } from "../Icon";
import { Card, PanelScroll, Section, cx, toast } from "../ui";

const b64ToBlob = (b64: string, type: string) => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
};

const blobToB64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Re-encode any image the browser can decode (HEIC, JPEG…) as PNG, capped at 4096 px. */
async function toPng(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 4096 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Encode failed"))), "image/png"));
}

export function ClipboardPanel() {
  const pc = useComputerName();
  const [text, setText] = useState("");
  const [mac, setMac] = useState<ClipboardData | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const fail = (e: unknown) => { feedback("error"); toast((e as Error).message || "Failed"); };

  const sendText = async (t: string) => {
    if (!t) { toast("Nothing to send"); return; }
    try { await request("clipboardSet", { text: t }); toast(`Copied to ${computerName()} clipboard`); } catch (e) { fail(e); }
  };

  const sendImage = async (blob: Blob) => {
    setBusy(true);
    try {
      const png = await toPng(blob);
      await request("clipboardSet", { imagePng: await blobToB64(png) }, 20_000);
      toast(`Image copied to ${computerName()} clipboard`);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  /** Read the iPhone clipboard (iOS shows a "Paste" bubble to confirm). */
  const pushPhoneClipboard = async () => {
    try {
      if (navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const img = item.types.find((t) => t.startsWith("image/"));
          if (img) { await sendImage(await item.getType(img)); return; }
          if (item.types.includes("text/plain")) { await sendText(await (await item.getType("text/plain")).text()); return; }
        }
        toast("Clipboard is empty");
        return;
      }
      await sendText(await navigator.clipboard.readText());
    } catch {
      toast("Clipboard access denied — paste into the box below instead");
    }
  };

  /** One tap: fetch the Mac clipboard text and write it to the iPhone inside the same gesture. */
  const pullText = async () => {
    try {
      const textPromise = request("clipboardGet").then((d) => {
        setMac(d);
        if (!d.text) throw new Error(`The ${computerName()} clipboard has no text`);
        return new Blob([d.text], { type: "text/plain" });
      });
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": textPromise })]);
      } else {
        const d = await textPromise;
        await navigator.clipboard.writeText(await d.text());
      }
      toast(`${computerName()} clipboard copied to ${deviceName()}`);
    } catch (e) { fail(e); }
  };

  const fetchMac = async () => {
    try { setMac(await request("clipboardGet", undefined, 15_000)); } catch (e) { fail(e); }
  };

  const copyPreview = async () => {
    if (!mac) return;
    try {
      if (mac.imagePng) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": b64ToBlob(mac.imagePng, "image/png") })]);
        toast(`Image copied to ${deviceName()}`);
      } else if (mac.text) {
        await navigator.clipboard.writeText(mac.text);
        toast(`Text copied to ${deviceName()}`);
      }
    } catch (e) { fail(e); }
  };

  return (
    <PanelScroll>
      <Section title={`${cap(deviceName())} → ${pc}`}>
        <div className="mb-2 grid grid-cols-2 gap-2">
          <BigAction icon="send" label={`Send ${deviceName()} clipboard`} onClick={pushPhoneClipboard} disabled={busy} />
          <BigAction icon="download" label="Send a photo" onClick={() => file.current?.click()} disabled={busy} />
        </div>
        <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void sendImage(f); e.target.value = ""; }} />
        <Card className="p-3">
          <textarea className="block min-h-24 w-full resize-none bg-transparent outline-none" placeholder="Or type / paste text here…" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex justify-end">
            <button type="button" className="control rounded-full bg-accent px-4 py-2 text-[15px] font-semibold text-white disabled:opacity-40" disabled={!text} onClick={() => sendText(text)}>
              Copy to {pc}
            </button>
          </div>
        </Card>
      </Section>

      <Section title={`${pc} → ${cap(deviceName())}`}>
        <div className="mb-2 grid grid-cols-2 gap-2">
          <BigAction icon="copy" label={`Copy ${pc} text to ${deviceName()}`} onClick={pullText} />
          <BigAction icon="eye" label={`Preview ${pc} clipboard`} onClick={fetchMac} />
        </div>
        {mac && (
          <Card className="p-3">
            {mac.imagePng ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`data:image/png;base64,${mac.imagePng}`} alt={`${pc} clipboard`} className="mb-2 max-h-64 w-full rounded-[14px] object-contain" />
            ) : null}
            {mac.text ? <p className="mb-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-[15px]">{mac.text}</p> : null}
            {!mac.text && !mac.imagePng && <p className="mb-2 text-[15px] text-fg-2">The {pc} clipboard is empty.</p>}
            {(mac.text || mac.imagePng) && (
              <button type="button" className="pressable control min-h-11 w-full rounded-[14px] bg-accent font-semibold text-white" onClick={copyPreview}>
                Copy {mac.imagePng ? "image" : "text"} to {deviceName()}
              </button>
            )}
          </Card>
        )}
      </Section>
    </PanelScroll>
  );
}

function BigAction({ icon, label, onClick, disabled }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cx("pressable control flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-[20px] bg-surface px-2 text-center text-[13px] font-semibold transition-transform active:scale-[0.97] disabled:opacity-50")}>
      <Icon name={icon} size={22} /> {label}
    </button>
  );
}

const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
