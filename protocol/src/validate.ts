// Strict runtime validation of client JSON messages. The agent never trusts input shape.
import {
  MEDIA_KEYS, ALL_MODS, NAMED_KEYS, POWER_ACTIONS, REQUEST_METHODS,
  type ClientMsg, type Mod,
} from "./messages";

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isStr = (x: unknown, max = 10_000): x is string => typeof x === "string" && x.length <= max;
const oneOf = <T extends string>(list: readonly T[], x: unknown): x is T => typeof x === "string" && (list as readonly string[]).includes(x);

function validMods(x: unknown): x is Mod[] {
  return x === undefined || (Array.isArray(x) && x.length <= 5 && x.every((m) => oneOf(ALL_MODS, m)));
}

const SCRIPT_APPS = ["music", "spotify", "quicktime", "tv"] as const;
const SCRIPT_OPS = ["seek", "playpause", "next", "prev"] as const;

function validParams(m: string, p: unknown): boolean {
  switch (m) {
    case "status": case "nowPlaying": case "clipboardGet": case "volumeGet":
      return p === undefined || isObj(p);
    case "apps": case "installedApps":
      return p === undefined || (isObj(p) && (p.icons === undefined || typeof p.icons === "boolean"));
    case "activate":
      return isObj(p) && (isNum(p.pid) || isStr(p.bundleId, 256));
    case "hide": case "quit":
      return isObj(p) && isNum(p.pid);
    case "launch":
      return isObj(p) && isStr(p.bundleId, 256) && /^[A-Za-z0-9.\-_]+$/.test(p.bundleId);
    case "clipboardSet":
      return isObj(p) && (isStr(p.text, 1_000_000) || isStr(p.imagePng, 12_000_000));
    case "screenshot":
      return p === undefined || (isObj(p) && (p.maxWidth === undefined || isNum(p.maxWidth)) && (p.quality === undefined || isNum(p.quality)));
    case "power":
      return isObj(p) && oneOf(POWER_ACTIONS, p.action);
    case "appScript":
      return isObj(p) && oneOf(SCRIPT_APPS, p.app) && oneOf(SCRIPT_OPS, p.op) && (p.arg === undefined || (isNum(p.arg) && Math.abs(p.arg) <= 3600));
    default:
      return false;
  }
}

/** Parse and validate a JSON text frame. Returns null if it is not a well-formed client message. */
export function parseClientMsg(text: string): ClientMsg | null {
  if (text.length > 16_000_000) return null;
  let x: unknown;
  try { x = JSON.parse(text); } catch { return null; }
  if (!isObj(x) || typeof x.t !== "string") return null;
  switch (x.t) {
    case "hello":
      return isStr(x.token, 256) && isNum(x.v) ? (x as unknown as ClientMsg) : null;
    case "ping":
      return isNum(x.id) && isNum(x.ts) ? (x as unknown as ClientMsg) : null;
    case "btn":
      return oneOf(["left", "right", "middle"], x.b) && oneOf(["down", "up", "click", "dbl", "drag"], x.a) ? (x as unknown as ClientMsg) : null;
    case "key": {
      const hasK = x.k !== undefined, hasCh = x.ch !== undefined;
      if (hasK === hasCh) return null;
      if (hasK && !oneOf(NAMED_KEYS, x.k)) return null;
      if (hasCh && !(isStr(x.ch, 4) && [...(x.ch as string)].length === 1)) return null;
      return validMods(x.mods) ? (x as unknown as ClientMsg) : null;
    }
    case "mod":
      return oneOf(ALL_MODS, x.m) && typeof x.down === "boolean" ? (x as unknown as ClientMsg) : null;
    case "text":
      return isStr(x.s, 20_000) && x.s.length > 0 ? (x as unknown as ClientMsg) : null;
    case "media":
      return oneOf(MEDIA_KEYS, x.k) ? (x as unknown as ClientMsg) : null;
    case "volume":
      return isNum(x.v) && x.v >= 0 && x.v <= 100 ? (x as unknown as ClientMsg) : null;
    case "moveTo":
      return isNum(x.x) && isNum(x.y) && x.x >= 0 && x.x <= 1 && x.y >= 0 && x.y <= 1 ? (x as unknown as ClientMsg) : null;
    case "release":
      return x as unknown as ClientMsg;
    case "req":
      return isNum(x.id) && oneOf(REQUEST_METHODS, x.m) && validParams(x.m, x.p) ? (x as unknown as ClientMsg) : null;
    default:
      return null;
  }
}
