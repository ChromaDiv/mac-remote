// Builds src/components/icon-set.ts: the app's icons, in an iOS style, each with an outline and a
// filled variant (iOS shows the filled glyph for the selected tab, like SF Symbols).
//
//   node web/scripts/gen-icon-set.mjs
//
// Sources (MIT licensed, see web/THIRD_PARTY_NOTICES.md):
//   - Ionicons 7 (https://ionic.io/ionicons), designed to match iOS: most icons.
//   - Phosphor (https://phosphoricons.com): keyboard, tap and zoom, which Ionicons lacks.
//   - A few drawn here on the Ionicons 512 grid with its 32-unit stroke: trackpad, skip ±10 s.
// Only the inner SVG markup is kept, and only for icons the app uses, so nothing else ships.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const nm = (...p) => join(here, "..", "..", "node_modules", ...p);

const ION = (name) => ({ src: "ion", o: `${name}-outline`, f: name });
const ION_FILLED = (name) => ({ src: "ion", o: name, f: name }); // transport glyphs are always solid
const PH = (name) => ({ src: "ph", o: name, f: name });

// App icon name → source glyph.
const MAP = {
  trackpad: { src: "custom" },
  keyboard: PH("keyboard"),
  media: ION("musical-notes"),
  browser: ION("compass"),
  apps: ION("apps"),
  power: ION("power"),
  clipboard: ION("clipboard"),
  peek: ION("eye"),
  presenter: ION("easel"),
  snippets: ION("document-text"),
  settings: ION("settings"),
  more: ION("ellipsis-horizontal-circle"),
  play: ION_FILLED("play"),
  pause: ION_FILLED("pause"),
  playpause: { src: "custom" },
  next: ION_FILLED("play-skip-forward"),
  prev: ION_FILLED("play-skip-back"),
  back10: { src: "custom" },
  fwd10: { src: "custom" },
  volume: ION("volume-high"),
  mute: ION("volume-mute"),
  sun: ION("sunny"),
  sunDim: { src: "ion", o: "sunny-outline", f: "sunny-outline" },
  fullscreen: ION("expand"),
  left: ION("chevron-back"),
  right: ION("chevron-forward"),
  up: ION("chevron-up"),
  down: ION("chevron-down"),
  reload: ION("reload"),
  plus: ION("add"),
  x: ION("close"),
  lock: ION("lock-closed"),
  moon: ION("moon"),
  display: ION("desktop"),
  restart: ION("refresh"),
  send: ION("paper-plane"),
  download: ION("download"),
  copy: ION("copy"),
  air: ION("navigate"),
  timer: ION("timer"),
  square: ION("stop"),
  edit: ION("create"),
  trash: ION("trash"),
  grip: ION("reorder-three"),
  eye: ION("eye"),
  eyeOff: ION("eye-off"),
  qr: ION("qr-code"),
  paste: ION("clipboard"),
  check: ION("checkmark"),
  search: ION("search"),
  tab: ION("browsers"),
  zoomIn: PH("magnifying-glass-plus"),
  zoomOut: PH("magnifying-glass-minus"),
  home: ION("home"),
  hand: PH("hand-tap"),
};

const S = 'fill="none" stroke="currentColor" stroke-width="32" stroke-linecap="round" stroke-linejoin="round"';
const RRECT = "M112 96h288a64 64 0 0 1 64 64v192a64 64 0 0 1-64 64H112a64 64 0 0 1-64-64V160a64 64 0 0 1 64-64z";
// The solid version is drawn 16 units larger all round, matching the outline's outer edge.
const RRECT_SOLID = "M112 80h288a80 80 0 0 1 80 80v192a80 80 0 0 1-80 80H112a80 80 0 0 1-80-80V160a80 80 0 0 1 80-80z";
const DOT = "M256 196a44 44 0 1 0 0 88a44 44 0 1 0 0-88z";
const TEN = '<text x="256" y="318" text-anchor="middle" font-family="-apple-system,system-ui,sans-serif" font-size="168" font-weight="700" fill="currentColor">10</text>';
const CUSTOM = {
  // Combined play/pause, for when the playback state isn't known (like the Apple TV remote).
  playpause: {
    vb: 512,
    o: '<path fill="currentColor" d="M56 140.6c0-16.5 18-26.6 32-18l184.5 115.4c13.2 8.2 13.2 27.4 0 35.6L88 389.4c-14 8.7-32-1.5-32-18z"/><rect fill="currentColor" x="320" y="128" width="56" height="256" rx="20"/><rect fill="currentColor" x="416" y="128" width="56" height="256" rx="20"/>',
  },
  // A trackpad with a touch point: rounded rectangle and a dot (filled: solid with the dot cut out).
  trackpad: {
    vb: 512,
    o: `<path d="${RRECT}" ${S}/><path d="${DOT}" fill="currentColor"/>`,
    f: `<path fill-rule="evenodd" fill="currentColor" d="${RRECT_SOLID} ${DOT}"/>`,
  },
  // Skip back / forward: an open circular arrow around a bold "10", like the iOS player.
  back10: {
    vb: 512,
    o: `<path d="M256 64A192 192 0 1 1 120.2 120.2" ${S}/><path d="M296 24L256 64l40 40" ${S}/>${TEN}`,
  },
  fwd10: {
    vb: 512,
    o: `<path d="M256 64A192 192 0 1 0 391.8 120.2" ${S}/><path d="M216 24l40 40-40 40" ${S}/>${TEN}`,
  },
};

function inner(svg) {
  const vb = Number(/viewBox="0 0 (\d+) \d+"/.exec(svg)?.[1] ?? 512);
  const body = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<title>[\s\S]*?<\/title>/g, "").trim();
  return { vb, body };
}

function load(src, name, filled) {
  if (src === "ion") return inner(readFileSync(nm("ionicons", "dist", "svg", `${name}.svg`), "utf8"));
  const weight = filled ? "fill" : "regular";
  const file = filled ? `${name}-fill.svg` : `${name}.svg`;
  return inner(readFileSync(nm("@phosphor-icons", "core", "assets", weight, file), "utf8"));
}

const out = {};
for (const [key, m] of Object.entries(MAP)) {
  if (m.src === "custom") {
    const c = CUSTOM[key];
    out[key] = { vb: c.vb, o: c.o, f: c.f ?? c.o };
    continue;
  }
  const o = load(m.src, m.o, false);
  const f = m.o === m.f && m.src === "ion" ? o : load(m.src, m.f, m.src === "ph");
  out[key] = { vb: o.vb, o: o.body, f: f.body };
}

const header = `// Generated by web/scripts/gen-icon-set.mjs. Do not edit by hand.
// Icons from Ionicons (MIT, © Ionic) and Phosphor (MIT, © Phosphor Icons); see web/THIRD_PARTY_NOTICES.md.
`;
const body = `export const ICONS = ${JSON.stringify(out, null, 1)} as const satisfies Record<string, { vb: number; o: string; f: string }>;\n`;
writeFileSync(join(here, "..", "src", "components", "icon-set.ts"), header + body);
console.log(`Wrote ${Object.keys(out).length} icons`);
