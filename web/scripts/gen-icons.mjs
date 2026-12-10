// Generates the app icons and iOS splash screens as PNGs, with no dependencies:
// a tiny signed-distance-field rasteriser + PNG encoder (node:zlib).
// Run: npm run icons -w web
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public");

// ---------------------------------------------------------------- PNG
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (buf) => {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- SDF shapes (unit coords)
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r, qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h);
}
function sdPolygon(px, py, pts) {
  let d = Infinity, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j], [bx, by] = pts[i];
    d = Math.min(d, sdSegment(px, py, ax, ay, bx, by));
    if ((by > py) !== (ay > py) && px < ((ax - bx) * (py - by)) / (ay - by) + bx) inside = !inside;
  }
  return inside ? -d : d;
}
const cover = (d, aa) => clamp(0.5 - d / aa, 0, 1);

const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const over = (c, rgb, a) => { c[0] = mix(c[0], rgb[0], a); c[1] = mix(c[1], rgb[1], a); c[2] = mix(c[2], rgb[2], a); };

// DeskReach's icon language for Desk Remote: the same graphite display and phone, mirrored, with the
// phone in front as the trackpad (Desk Remote's amber, a white touch point) and a pointer on the display.
// Drawn in DeskReach's 1024-unit artwork coordinates, scaled about the centre to the size macOS gives it.
const K = 1.06, X = (x) => (512 + (x - 503) * K) / 1024, Y = (y) => (512 + (y - 525) * K) / 1024, L = (n) => (n * K) / 1024;
const box = (x, y, w, h, r) => ({ cx: X(x + w / 2), cy: Y(y + h / 2), hw: L(w / 2), hh: L(h / 2), r: L(r), y0: Y(y), y1: Y(y + h), x0: X(x), x1: X(x + w) });
const DISPLAY = box(224, 262, 556, 372, 40), SCREEN = box(240, 278, 524, 340, 26);
const PHONE = box(206, 398, 214, 390, 52), GLASS = box(222, 414, 182, 358, 38);
const BASE = box(410, 686, 184, 18, 9);
const NECK = [[454, 628], [550, 628], [568, 690], [436, 690]].map(([x, y]) => [X(x), Y(y)]);
const TOUCH = { cx: X(313), cy: Y(612), r: L(30) };
const POINTER = [[0, 0], [0, 74], [19, 57], [32, 86], [45, 80], [32, 52], [56, 52]].map(([x, y]) => [X(598 + x), Y(372 + y)]);
const BG_TOP = [255, 255, 255], BG_BOTTOM = [226, 229, 234];
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const sd = (u, v, k) => sdRoundRect(u, v, k.cx, k.cy, k.hw, k.hh, k.r);
const fill = (d) => 1 - smooth(-0.0015, 0.0015, d);
const vt = (v, k) => clamp((v - k.y0) / (k.y1 - k.y0), 0, 1);
const dt = (u, v, k) => clamp(((u - k.x0) / (k.x1 - k.x0) + (v - k.y0) / (k.y1 - k.y0)) / 2, 0, 1);
// Same shapes for the colour icon and the monochrome one.
const SHAPES = { DISPLAY, SCREEN, PHONE, GLASS, BASE, NECK, TOUCH, POINTER };

/** Colour of the icon at unit coords (u,v), opaque. */
function shade(u, v) {
  const c = lerp3(BG_TOP, BG_BOTTOM, clamp(v * 0.85 + u * 0.15, 0, 1));
  // Stand, then the display: frame (#4A505A→#1B1E23) and screen (#343A44→#0F1115), with DeskReach's soft shadow.
  over(c, [0, 0, 0], 0.22 * (1 - smooth(-0.02, 0.05, sd(u, v - 0.018, DISPLAY))));
  const stand = Math.max(fill(sdPolygon(u, v, NECK)), fill(sd(u, v, BASE)));
  over(c, [185, 190, 199], stand);
  over(c, lerp3([74, 80, 90], [27, 30, 35], vt(v, DISPLAY)), fill(sd(u, v, DISPLAY)));
  over(c, lerp3([52, 58, 68], [15, 17, 21], dt(u, v, SCREEN)), fill(sd(u, v, SCREEN)));
  // The pointer the phone moves: white with a dark edge.
  const dp = sdPolygon(u, v, POINTER);
  over(c, [12, 13, 16], fill(dp - L(7)));
  over(c, [255, 255, 255], fill(dp));
  // The phone in front, shadow first, then frame and amber glass (#FFD27D→#F0960F).
  over(c, [0, 0, 0], 0.35 * (1 - smooth(-0.02, 0.06, sd(u, v - 0.02, PHONE))));
  over(c, lerp3([74, 80, 90], [27, 30, 35], vt(v, PHONE)), fill(sd(u, v, PHONE)));
  const g = fill(sd(u, v, GLASS));
  if (g > 0) {
    over(c, lerp3([255, 210, 125], [240, 150, 15], dt(u, v, GLASS)), g);
    over(c, [74, 46, 5], 0.7 * g * fill(Math.hypot(u - X(313), v - Y(440)) - L(8))); // camera
    over(c, [255, 255, 255], 0.9 * g * fill(sdRoundRect(u, v, X(313), Y(751.5), L(36), L(3.5), L(3.5)))); // home bar
    const dTouch = Math.hypot(u - TOUCH.cx, v - TOUCH.cy) - TOUCH.r;
    over(c, [255, 255, 255], 0.35 * g * fill(dTouch - L(22))); // ripple
    over(c, [255, 255, 255], g * fill(dTouch));
  }
  return c;
}

/** Draws the logo into an RGBA buffer. `x0,y0,size` = square region; `rounded` = mask corners. 4×4 supersampled. */
function drawLogo(buf, W, x0, y0, size, { rounded }) {
  const H = buf.length / 4 / W, S = 4;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y0 + size)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x0 + size)); x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const u = (x + (sx + 0.5) / S - x0) / size, v = (y + (sy + 0.5) / S - y0) / size;
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        if (rounded && sdRoundRect(u, v, 0.5, 0.5, 0.5, 0.5, 0.2237) > 0) continue;
        const c = shade(u, v);
        r += c[0]; g += c[1]; b += c[2]; a++;
      }
      if (!a) continue;
      const i = (y * W + x) * 4, fa = a / (S * S), sa = buf[i + 3] / 255, oa = fa + sa * (1 - fa);
      buf[i] = Math.round(((r / a) * fa + buf[i] * sa * (1 - fa)) / oa);
      buf[i + 1] = Math.round(((g / a) * fa + buf[i + 1] * sa * (1 - fa)) / oa);
      buf[i + 2] = Math.round(((b / a) * fa + buf[i + 2] * sa * (1 - fa)) / oa);
      buf[i + 3] = Math.round(oa * 255);
    }
  }
}

function write(path, w, h, buf) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, png(w, h, buf));
  console.log(`wrote ${path.replace(root, "public")}`);
}

function icon(size, file, rounded) {
  const buf = Buffer.alloc(size * size * 4);
  drawLogo(buf, size, 0, 0, size, { rounded });
  write(join(root, "icons", file), size, size, buf);
}

icon(1024, "apple-touch-icon.png", false); // iOS applies its own mask; high-res for crisp downscaling
icon(1024, "icon-1024.png", false);
icon(192, "icon-192.png", true);
icon(512, "icon-512.png", true);
icon(512, "icon-maskable-512.png", false);
icon(32, "favicon-32.png", true);

// Windows app and tray icon: an .ico holding PNG images at the sizes Windows asks for.
{
  const sizes = [16, 20, 24, 32, 40, 48, 64, 256];
  const images = sizes.map((size) => {
    const buf = Buffer.alloc(size * size * 4);
    drawLogo(buf, size, 0, 0, size, { rounded: true });
    return png(size, size, buf);
  });
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  let offset = 6 + 16 * sizes.length;
  const entries = sizes.map((size, i) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size; e[1] = size >= 256 ? 0 : size; // 0 means 256
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(images[i].length, 8); e.writeUInt32LE(offset, 12);
    offset += images[i].length;
    return e;
  });
  const ico = join(root, "..", "..", "windows", "DeskRemote", "app.ico");
  mkdirSync(dirname(ico), { recursive: true });
  writeFileSync(ico, Buffer.concat([header, ...entries, ...images]));
  console.log("wrote windows/DeskRemote/app.ico");
}

// Monochrome (Android themed icons, manifest purpose "monochrome"): the symbol alone, white on
// transparent, inside the 66% safe zone.
{
  const size = 512, S = 4, buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const u = (x + (sx + 0.5) / S) / size, v = (y + (sy + 0.5) / S) / size;
      const k = 0.8; // shrink about the centre into the safe zone
      const uu = 0.5 + (u - 0.5) / k, vv = 0.5 + (v - 0.5) / k;
      const { DISPLAY: D, SCREEN: Sc, PHONE: P, GLASS: G, BASE: B, NECK: N, TOUCH: T, POINTER: Pt } = SHAPES;
      const phone = fill(sd(uu, vv, P)), gap = fill(sd(uu, vv, { ...P, hw: P.hw + L(14), hh: P.hh + L(14), r: P.r + L(14) }));
      const display = Math.max(fill(sd(uu, vv, D)) * (1 - fill(sd(uu, vv, Sc))), fill(sdPolygon(uu, vv, Pt)), fill(sdPolygon(uu, vv, N)), fill(sd(uu, vv, B)));
      // Outlines: the display ring (a gap where the phone overlaps), the phone ring and its touch point.
      a += Math.min(1, display * (1 - gap) + phone * (1 - fill(sd(uu, vv, G))));
      a += phone * fill(Math.hypot(uu - T.cx, vv - T.cy) - T.r);
    }
    const i = (y * size + x) * 4;
    buf[i] = buf[i + 1] = buf[i + 2] = 255;
    buf[i + 3] = Math.round((a / (S * S)) * 255);
  }
  write(join(root, "icons", "icon-monochrome-512.png"), size, size, buf);
}

// Splash screens: the app's dark background, centred rounded logo. Portrait + landscape.
const DEVICES = [[440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2]];
const done = new Set();
for (const [dw, dh, r] of DEVICES) {
  for (const [w, h] of [[dw * r, dh * r], [dh * r, dw * r]]) {
    const name = `splash-${w}x${h}.png`;
    if (done.has(name)) continue;
    done.add(name);
    const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < buf.length; i += 4) { buf[i] = 6; buf[i + 1] = 7; buf[i + 2] = 9; buf[i + 3] = 255; }
    const size = Math.round(Math.min(w, h) * 0.28);
    drawLogo(buf, w, (w - size) / 2, (h - size) / 2, size, { rounded: true });
    write(join(root, "splash", name), w, h, buf);
  }
}
