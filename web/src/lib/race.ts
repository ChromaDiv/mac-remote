// Try several ways of reaching the Mac and keep the first that connects.
//
// Candidates start in priority order, each after its delay (or straight away once every earlier one
// has failed), so the preferred path wins when it works and a fallback costs little when it doesn't.
// The winner is presented to the Transport as a single socket; the losers are closed.
import type { SocketLike } from "./transport";

export interface RaceCandidate {
  create: () => SocketLike;
  /** Head start given to earlier candidates before this one is tried. */
  delayMs: number;
}

const CONNECTING = 0;
const CLOSED = 3;

type Labeled = SocketLike & { via?: string };

export class RaceSocket implements SocketLike {
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  private sockets: (Labeled | null)[];
  private failures: ({ code: number; reason?: string } | null)[];
  private timers: ReturnType<typeof setTimeout>[] = [];
  private winner: Labeled | null = null;
  private done = false;
  private _binaryType = "arraybuffer";

  constructor(private readonly candidates: RaceCandidate[]) {
    this.sockets = candidates.map(() => null);
    this.failures = candidates.map(() => null);
    let at = 0;
    candidates.forEach((c, i) => {
      at += i === 0 ? 0 : c.delayMs;
      if (at === 0) this.launch(i);
      else this.timers.push(setTimeout(() => this.launch(i), at));
    });
  }

  get via(): string | undefined { return this.winner?.via; }
  get readyState(): number { return this.done ? CLOSED : this.winner ? this.winner.readyState : CONNECTING; }
  get bufferedAmount(): number { return this.winner?.bufferedAmount ?? 0; }
  get binaryType(): string { return this._binaryType; }
  set binaryType(v: string) {
    this._binaryType = v;
    for (const s of this.sockets) if (s) s.binaryType = v;
  }

  private launch(i: number): void {
    if (this.done || this.winner || this.sockets[i] || this.failures[i]) return;
    let s: Labeled;
    try {
      s = this.candidates[i].create();
    } catch (e) {
      this.failed(i, { code: 1006, reason: (e as Error).message });
      return;
    }
    this.sockets[i] = s;
    s.binaryType = this._binaryType;
    s.onopen = () => this.won(i);
    s.onerror = () => { /* onclose follows */ };
    s.onclose = (ev) => {
      if (this.winner === s) { this.finish(ev); return; }
      this.failed(i, ev);
    };
    s.onmessage = (ev) => { if (this.winner === s) this.onmessage?.(ev); };
  }

  private failed(i: number, ev: { code: number; reason?: string }): void {
    this.sockets[i] = null;
    this.failures[i] = ev;
    if (this.done || this.winner) return;
    // Don't wait out the head start of the next candidate: try it now.
    const next = this.failures.findIndex((f, j) => !f && !this.sockets[j]);
    if (next >= 0) this.launch(next);
    if (this.failures.every((f) => f)) {
      // Report the preferred path's failure: it carries the most useful reason.
      this.finish(this.failures[0]!);
    }
  }

  private won(i: number): void {
    if (this.done || this.winner) return;
    const s = this.sockets[i]!;
    this.winner = s;
    for (const t of this.timers) clearTimeout(t);
    this.sockets.forEach((o, j) => {
      if (o && j !== i) {
        o.onopen = o.onclose = o.onmessage = o.onerror = null;
        try { o.close(1000, "Another path won"); } catch { /* ignore */ }
      }
    });
    this.onopen?.({});
  }

  private finish(ev: { code: number; reason?: string }): void {
    if (this.done) return;
    this.done = true;
    for (const t of this.timers) clearTimeout(t);
    this.onclose?.(ev);
  }

  send(data: string | ArrayBuffer): void {
    if (!this.winner) throw new Error("Not open");
    this.winner.send(data);
  }

  close(code?: number, reason?: string): void {
    if (this.done) return;
    this.done = true;
    for (const t of this.timers) clearTimeout(t);
    for (const s of this.sockets) {
      if (!s) continue;
      s.onopen = s.onclose = s.onmessage = s.onerror = null;
      try { s.close(code, reason); } catch { /* ignore */ }
    }
  }
}

