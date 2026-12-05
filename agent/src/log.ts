const ts = () => new Date().toISOString().slice(11, 23);
const useColor = process.stdout.isTTY;
const c = (code: number, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);

/**
 * With --events (used by the menu bar app), stdout carries one JSON event per line and logs go to
 * stderr, so the two never mix.
 */
export const EVENTS = process.argv.includes("--events");
const out = (m: string) => (EVENTS ? console.error(m) : console.log(m));

/** Machine-readable status for the menu bar app. No-op unless --events. */
export function emit(ev: Record<string, unknown>): void {
  // The app may already be gone (quitting, updating): never crash over a status line.
  if (EVENTS && process.stdout.writable) process.stdout.write(JSON.stringify(ev) + "\n");
}
if (EVENTS) process.stdout.on("error", () => { /* app closed the pipe */ });

export const log = {
  info: (m: string) => out(`${c(90, ts())} ${m}`),
  ok: (m: string) => out(`${c(90, ts())} ${c(32, "✔")} ${m}`),
  warn: (m: string) => console.warn(`${c(90, ts())} ${c(33, "!")} ${m}`),
  error: (m: string) => console.error(`${c(90, ts())} ${c(31, "✖")} ${m}`),
};

export const color = { green: (s: string) => c(32, s), red: (s: string) => c(31, s), yellow: (s: string) => c(33, s), dim: (s: string) => c(90, s), bold: (s: string) => c(1, s) };
