const ts = () => new Date().toISOString().slice(11, 23);
const useColor = process.stdout.isTTY;
const c = (code: number, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);

export const log = {
  info: (m: string) => console.log(`${c(90, ts())} ${m}`),
  ok: (m: string) => console.log(`${c(90, ts())} ${c(32, "✔")} ${m}`),
  warn: (m: string) => console.warn(`${c(90, ts())} ${c(33, "!")} ${m}`),
  error: (m: string) => console.error(`${c(90, ts())} ${c(31, "✖")} ${m}`),
};

export const color = { green: (s: string) => c(32, s), red: (s: string) => c(31, s), yellow: (s: string) => c(33, s), dim: (s: string) => c(90, s), bold: (s: string) => c(1, s) };
