// Backpressure-aware command queue in front of the helper's stdin.
//
// While the pipe accepts writes, commands go straight through (zero added latency). When the
// pipe reports it is full, commands queue up; consecutive move/scroll/volume commands are merged
// into one, so a backlog never replays as lag, and the cursor still ends up where the finger did.

export type HelperCommand = { c: string; id?: number; [k: string]: unknown };

const MERGE_ADD = new Set(["move", "scroll"]);
const MERGE_REPLACE = new Set(["volume", "moveTo"]);

export class CommandQueue {
  private queue: HelperCommand[] = [];
  private blocked = false;
  /** Number of commands absorbed by merging (exposed for diagnostics and tests). */
  merged = 0;

  constructor(private readonly writeLine: (line: string) => boolean) {}

  get pending(): number { return this.queue.length; }
  get isBlocked(): boolean { return this.blocked; }

  push(cmd: HelperCommand): void {
    if (!this.blocked) {
      this.write(cmd);
      return;
    }
    const last = this.queue[this.queue.length - 1];
    if (last && last.c === cmd.c && last.id === undefined && cmd.id === undefined) {
      if (MERGE_ADD.has(cmd.c)) {
        last.dx = (last.dx as number) + (cmd.dx as number);
        last.dy = (last.dy as number) + (cmd.dy as number);
        this.merged++;
        return;
      }
      if (MERGE_REPLACE.has(cmd.c)) {
        this.queue[this.queue.length - 1] = cmd;
        this.merged++;
        return;
      }
    }
    this.queue.push(cmd);
  }

  /** Call when the underlying stream emits 'drain'. */
  drain(): void {
    this.blocked = false;
    while (this.queue.length && !this.blocked) this.write(this.queue.shift()!);
  }

  /** Drop everything queued (helper restarted). */
  reset(): void {
    this.queue = [];
    this.blocked = false;
  }

  private write(cmd: HelperCommand): void {
    if (!this.writeLine(JSON.stringify(cmd) + "\n")) this.blocked = true;
  }
}
