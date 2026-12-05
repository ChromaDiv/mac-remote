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

// Cursor arrow (unit coords, tip at origin).
const ARROW = [[0, 0], [0, 0.62], [0.16, 0.48], [0.27, 0.72], [0.37, 0.68], [0.26, 0.44], [0.46, 0.44]];
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const over = (c, rgb, a) => { c[0] = mix(c[0], rgb[0], a); c[1] = mix(c[1], rgb[1], a); c[2] = mix(c[2], rgb[2], a); };

// Geometry (unit square). Trackpad slab + cursor resting on it.
const PAD = { cx: 0.5, cy: 0.535, hw: 0.305, hh: 0.215, r: 0.085 };
const CUR = ARROW.map(([x, y]) => [0.455 + x * 0.40, 0.335 + y * 0.40]);

/** Colour of the icon at unit coords (u,v), opaque. Dark, glassy, premium. */
function shade(u, v) {
  // Background: near-black with a faint cool vertical gradient.
  const c = [mix(14, 4, v), mix(16, 5, v), mix(26, 10, v)];
  // Aurora glows: violet low-right, cyan high-left.
  const g1 = Math.exp(-((u - 0.62) ** 2 + (v - 0.72) ** 2) / 0.06);
  const g2 = Math.exp(-((u - 0.28) ** 2 + (v - 0.30) ** 2) / 0.045);
  over(c, [118, 82, 255], 0.75 * g1);
  over(c, [40, 190, 255], 0.42 * g2);

  // Trackpad: frosted glass slab with soft drop shadow, gradient rim and top sheen.
  const dPad = sdRoundRect(u, v, PAD.cx, PAD.cy, PAD.hw, PAD.hh, PAD.r);
  const dShadow = sdRoundRect(u, v, PAD.cx, PAD.cy + 0.03, PAD.hw, PAD.hh, PAD.r);
  over(c, [0, 0, 0], 0.55 * (1 - smooth(-0.02, 0.07, dShadow)));
  if (dPad < 0.01) {
    const inside = 1 - smooth(-0.002, 0.002, dPad);
    const t = (v - (PAD.cy - PAD.hh)) / (2 * PAD.hh); // 0 top → 1 bottom
    over(c, [205, 200, 255], inside * mix(0.17, 0.05, t));
    // diagonal sheen across the top-left
    const sheen = smooth(0.0, 0.25, (0.95 - u - v * 1.3)) * 0.10;
    over(c, [255, 255, 255], inside * sheen);
    // rim: bright on top, fading toward bottom
    const rim = 1 - smooth(0.0, 0.006, Math.abs(dPad + 0.004));
    over(c, [255, 255, 255], rim * mix(0.85, 0.22, t));
  }

  // Cursor: glow, shadow, then a bright fill with a subtle cool gradient.
  const dCur = sdPolygon(u, v, CUR);
  over(c, [150, 120, 255], 0.45 * Math.exp(-Math.max(dCur, 0) / 0.035) * (dCur > 0 ? 1 : 0));
  const dCurSh = sdPolygon(u - 0.012, v - 0.022, CUR);
  over(c, [0, 0, 0], 0.5 * (1 - smooth(-0.01, 0.04, dCurSh)) * (dCur > 0 ? 1 : 0));
  const fill = 1 - smooth(-0.0015, 0.0015, dCur);
  if (fill > 0) {
    const t = clamp((v - 0.335) / 0.29, 0, 1);
    over(c, [mix(255, 214, t), mix(255, 222, t), 255], fill);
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

// Splash screens: black background, centred rounded logo. Portrait + landscape.
const DEVICES = [[440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2]];
const done = new Set();
for (const [dw, dh, r] of DEVICES) {
  for (const [w, h] of [[dw * r, dh * r], [dh * r, dw * r]]) {
    const name = `splash-${w}x${h}.png`;
    if (done.has(name)) continue;
    done.add(name);
    const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < buf.length; i += 4) { buf[i] = 0; buf[i + 1] = 0; buf[i + 2] = 0; buf[i + 3] = 255; }
    const size = Math.round(Math.min(w, h) * 0.28);
    drawLogo(buf, w, (w - size) / 2, (h - size) / 2, size, { rounded: true });
    write(join(root, "splash", name), w, h, buf);
  }
}
