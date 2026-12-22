// SPDX-License-Identifier: MIT-0 (copy, change and keep it closed; see the README)
// A 4-second product card, made to be filled from data: every value is an input prop with a typed
// schema, so `reel render scene.ts --data rows.csv` makes one video per row (and Reel Studio's
// Batch does the same in the browser). The photo comes in, the name and the tagline rise, the
// price counts up, a "new" badge shows when the row says so, and the card fades out.
//   reel render scene.ts --data rows.csv --name '{n}-{name}.mp4' · reel check scene.ts --data rows.csv
import { defineComposition, Easing, interpolate, seconds, spring } from "@js-stack/reel";
import { boolean, color, date, image, number, select, text, type PropsOf } from "@js-stack/reel/schema";

const FPS = 30;
const LENGTH = seconds(4, FPS);
const SIZE = 1080;
const PAD = 90;
const INNER = SIZE - 2 * PAD;
const INK = { back: "#101014", text: "#ffffff", soft: "#c9c9d1" };

// The fields a row fills: their types are checked on every row before anything renders.
const schema = {
  name: text({ label: "Name", required: true }),
  tagline: text({ label: "Tagline" }),
  price: number({ label: "Price", min: 0 }),
  currency: select(["USD", "EUR", "VND"], { label: "Currency" }),
  accent: color({ label: "Accent" }),
  photo: image({ label: "Photo" }),
  available: date({ label: "Available from" }),
  isNew: boolean({ label: "New" }),
  language: select(["en", "vi"], { label: "Language" }),
};

// The defaults: what the studio shows, and what a row that leaves a cell empty gets.
const props: PropsOf<typeof schema> = {
  name: "Oak side chair",
  tagline: "Solid wood, oiled by hand, made to last",
  price: 149,
  currency: "USD",
  accent: "#e76f51",
  photo: "/photos/3.png",
  available: "2027-01-15",
  isNew: true,
  language: "en",
};

const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  vi: ["th1", "th2", "th3", "th4", "th5", "th6", "th7", "th8", "th9", "th10", "th11", "th12"],
};
const WORDS = { en: { available: "Available", isNew: "NEW" }, vi: { available: "Có hàng từ", isNew: "MỚI" } };

/** A price as people of the currency write it: $1,249 · €89.50 · 2.490.000 ₫. */
function money(value: number, currency: string): string {
  const whole = currency === "VND" ? Math.round(value) : Math.round(value * 100) / 100;
  const [int, frac] = whole.toFixed(currency === "VND" || Number.isInteger(whole) ? 0 : 2).split(".");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, currency === "VND" ? "." : ",");
  const n = frac ? `${grouped}.${frac}` : grouped;
  return currency === "VND" ? `${n} ₫` : currency === "EUR" ? `€${n}` : `$${n}`;
}

/** Black or white, whichever reads on `fill`. */
function inkOn(fill: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(fill.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.18 ? "#000000" : "#ffffff";
}

export default defineComposition({
  width: SIZE,
  height: SIZE,
  fps: FPS,
  durationInFrames: LENGTH,
  background: INK.back,
  props,
  schema,
  setup(stage, p) {
    const lang = p.language === "vi" ? "vi" : "en";
    const accent = p.accent.slice(0, 7);
    const photo = stage.node({ name: "photo", x: PAD, y: PAD, w: INNER, h: 560, src: p.photo, fit: "cover" });
    const bar = stage.node({ name: "bar", x: PAD, y: 670, w: 0, h: 10, color: accent });
    const name = stage.node({ name: "name", x: PAD, y: 704, w: INNER, text: p.name, fontSize: 76, fontWeight: 800, color: INK.text });
    // One line: the name shrinks until it fits.
    while (!stage.fit(name).fits && name.fontSize > 40) name.fontSize -= 4;
    const tagline = stage.node({ name: "tagline", x: PAD, y: 800, w: INNER, text: p.tagline, fontSize: 40, lineHeight: 50, wrap: true, maxLines: 2, color: INK.soft });
    const price = stage.node({ name: "price", x: PAD, y: 920, w: 440, text: money(p.price, p.currency), fontSize: 64, fontWeight: 800, color: INK.text });
    const [y, m, d] = p.available.split("-").map(Number);
    const when = p.available ? `${WORDS[lang].available} ${d} ${MONTHS[lang][(m ?? 1) - 1]} ${y}` : "";
    const day = stage.node({ name: "available", x: PAD + 440, y: 942, w: INNER - 440, text: when, fontSize: 36, textAlign: "right", color: INK.soft });
    const badge = p.isNew ? stage.node({ name: "badge", x: PAD + 30, y: PAD + 30, w: 150, h: 60, color: accent }) : null;
    const badgeText = badge ? stage.node({ name: "badge text", x: PAD + 30, y: PAD + 40, w: 150, text: WORDS[lang].isNew, fontSize: 32, fontWeight: 800, textAlign: "center", color: inkOn(accent) }) : null;
    const black = stage.cover(INK.back);

    return (frame) => {
      const enter = spring({ frame, fps: FPS, config: { damping: 18 } });
      photo.alpha = interpolate(frame, [0, 12], [0, 1]);
      photo.scale = interpolate(enter, [0, 1], [1.06, 1]);
      bar.w = interpolate(frame, [10, 40], [0, INNER], { easing: Easing.out(Easing.cubic) });
      for (const [node, at, top] of [[name, 14, 704], [tagline, 22, 800], [day, 34, 942]] as const) {
        node.alpha = interpolate(frame, [at, at + 14], [0, 1]);
        node.y = top + interpolate(frame, [at, at + 14], [24, 0], { easing: Easing.out(Easing.quad) });
      }
      price.alpha = interpolate(frame, [28, 36], [0, 1]);
      price.text = money(p.price * interpolate(frame, [28, 64], [0, 1], { easing: Easing.out(Easing.cubic) }), p.currency);
      if (badge && badgeText) {
        const pop = spring({ frame, fps: FPS, delay: 40, config: { damping: 12 } });
        badge.scale = pop;
        badgeText.scale = pop;
      }
      black.alpha = interpolate(frame, [LENGTH - 14, LENGTH - 1], [0, 1]);
    };
  },
});
