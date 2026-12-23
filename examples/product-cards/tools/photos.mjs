// SPDX-License-Identifier: MIT-0 (copy, change and keep it closed; see the README)
// Writes the product photos of the sample data to public/photos/1..4.png: a soft backdrop, a floor
// and one simple object (a bowl, a lamp, a chair, a mug) drawn pixel by pixel. No real products,
// logos or names: every image is made here. Run: node tools/photos.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const W = 900;
const H = 560;
const out = join(dirname(fileURLToPath(import.meta.url)), "../public/photos");
mkdirSync(out, { recursive: true });

const SCENES = [
  { back: "#e9dccb", floor: "#c8b49a", thing: "#2f5d62", shape: "bowl" },
  { back: "#dfe6ee", floor: "#b9c4d0", thing: "#d98e04", shape: "lamp" },
  { back: "#efe1e4", floor: "#d4bcc1", thing: "#7a3b2e", shape: "chair" },
  { back: "#e2ecdf", floor: "#bfd0b9", thing: "#3d405b", shape: "mug" },
];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(rgb) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/** Whether (x, y) is inside the object: shapes around the middle, standing on the floor at y 430. */
function inside(shape, x, y) {
  const cx = W / 2;
  const dx = x - cx;
  switch (shape) {
    case "bowl":
      return y > 300 && y < 430 && (dx / 190) ** 2 + ((y - 300) / 130) ** 2 < 1;
    case "lamp":
      return (y > 140 && y < 260 && Math.abs(dx) < 60 + (y - 140) * 0.7) || (Math.abs(dx) < 10 && y >= 260 && y < 420) || (y >= 410 && y < 430 && Math.abs(dx) < 90);
    case "chair":
      return (Math.abs(dx + 90) < 16 && y > 120 && y < 430) || (y > 300 && y < 330 && dx > -106 && dx < 120) || (Math.abs(dx - 104) < 16 && y >= 330 && y < 430) || (Math.abs(dx + 90) < 16 && y >= 330 && y < 430);
    default:
      return (y > 230 && y < 430 && Math.abs(dx) < 100) || (y > 270 && y < 380 && dx > 100 && dx < 160 && !(dx > 115 && dx < 145 && y > 295 && y < 355));
  }
}

SCENES.forEach((s, n) => {
  const back = hex(s.back);
  const floor = hex(s.floor);
  const thing = hex(s.thing);
  const buf = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c = y < 430 ? mix(back, floor, (y / 430) * 0.25) : mix(floor, back, (y - 430) / 400);
      // A soft shadow under the object, then the object, lit from the left.
      const shadow = Math.max(0, 1 - Math.hypot((x - W / 2) / 230, (y - 432) / 18));
      c = mix(c, [0, 0, 0], shadow * 0.25);
      if (inside(s.shape, x, y)) c = mix(thing, [255, 255, 255], Math.max(0, (W / 2 - x) / 900));
      const o = (y * W + x) * 3;
      buf[o] = c[0];
      buf[o + 1] = c[1];
      buf[o + 2] = c[2];
    }
  }
  writeFileSync(join(out, `${n + 1}.png`), png(buf));
});
console.log(`wrote ${SCENES.length} photos to ${out}`);
