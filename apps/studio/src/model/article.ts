// A video from an article: the studio cannot read another site (a static page has no way past
// CORS, and it fetches nothing), so the user takes a prompt to an AI assistant, which reads the
// article and answers in a small JSON format; the studio checks that answer and fills the Article
// preset with it, a whole composition: a title scene, a scene for each key point or chart and a
// closing scene with the source's credit. Pure: the prompt, the parser and the code it writes.

export type ArticleAspect = "16:9" | "9:16" | "1:1";
export type ArticleLanguage = "en" | "vi";

/** What the user picks in the dialog. */
export interface ArticleOptions {
  /** The article's address (http or https). */
  url: string;
  /** The video's length in seconds. */
  seconds: number;
  aspect: ArticleAspect;
  /** How many scenes between the title and the end: a number, or "auto" for what the article needs. */
  scenes: number | "auto";
  /** The language of every text on the screen. */
  language: ArticleLanguage;
  /** A closing scene that names the source and its address. */
  credit: boolean;
}

export const ARTICLE_LENGTHS = [15, 30, 60] as const;
export const ARTICLE_ASPECTS: readonly ArticleAspect[] = ["16:9", "9:16", "1:1"];
export const ARTICLE_SCENE_COUNTS = [2, 3, 4, 5, 6, 8] as const;
export const ARTICLE_SIZES: Record<ArticleAspect, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
};

/** The longest each text may be, in characters: longer ones are cut at a word with an ellipsis. */
export const ARTICLE_LIMITS = { title: 70, subtitle: 90, heading: 50, text: 120, chartTitle: 50, label: 16, unit: 8, source: 40, scenes: 10, bars: 8 } as const;

/** One scene between the title and the end: a key point, or a bar chart of the article's numbers. */
export type ArticleScene = { type: "point"; heading: string; text?: string } | { type: "chart"; title: string; unit?: string; data: { label: string; value: number }[] };

/** What the assistant's answer holds, checked and cleaned. */
export interface Article {
  title: string;
  subtitle?: string;
  scenes: ArticleScene[];
  /** The source's name (its site) and address, when the answer gives them. */
  source?: { name?: string; url?: string };
}

export type ArticleUrlProblem = "empty" | "scheme" | "invalid";

/** Whether `raw` is an address the prompt can name: http or https, with a host. */
export function articleUrlProblem(raw: string): ArticleUrlProblem | null {
  const text = raw.trim();
  if (!text) return "empty";
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(text)?.[1]?.toLowerCase();
  if (scheme && scheme !== "http" && scheme !== "https") return "scheme";
  if (!scheme) return /^[^\s/]+\.[^\s/]+/.test(text) ? "scheme" : "invalid";
  try {
    const url = new URL(text);
    return url.hostname.includes(".") || url.hostname === "localhost" ? null : "invalid";
  } catch {
    return "invalid";
  }
}

/** The site of an address, as a credit names it: its host without `www.`. */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** The format the answer follows, with an example: put in the prompt as it is. */
export const ARTICLE_FORMAT = `{
  "title": "The video's title: the article's main idea",
  "subtitle": "One short line under the title (optional)",
  "scenes": [
    { "type": "point", "heading": "A key point", "text": "One or two short sentences that explain it" },
    { "type": "chart", "title": "What the numbers show", "unit": "%", "data": [
      { "label": "2023", "value": 12 },
      { "label": "2024", "value": 19 }
    ] }
  ],
  "source": { "name": "The site or publication", "url": "The article's address" }
}`;

const LANGUAGE_NAMES: Record<ArticleLanguage, string> = { en: "English", vi: "Vietnamese" };

/** The prompt for an AI assistant: read the article at the address and answer in the format, nothing else. */
export function buildArticlePrompt(o: ArticleOptions): string {
  const url = o.url.trim();
  const scenes = o.scenes === "auto" ? `as many as the article and the length need, from 2 to ${o.seconds <= 15 ? 3 : o.seconds <= 30 ? 5 : 8}` : `exactly ${o.scenes}`;
  const L = ARTICLE_LIMITS;
  return `You help make a short video from an article. Read the article at this address:

${url}

Then answer with ONLY one JSON object in a \`\`\`json code block, in the format below. Write nothing before or after it.

## The video

- Length: ${o.seconds} seconds. The studio times the scenes, so give no times.
- Picture: ${o.aspect} (${o.aspect === "9:16" ? "vertical" : o.aspect === "1:1" ? "square" : "wide"}).
- Scenes between the title and the end: ${scenes}.
- Language of every text in the video: ${LANGUAGE_NAMES[o.language]}.
- ${o.credit ? `The video ends on a credit to the source: give "source" with the site's or publication's name and the address ${url}.` : `No credit scene: "source" may be left out.`}

## Rules

- Summarise in your own words. Do not copy long passages from the article; quote a few words at most.
- Use no images, logos, video or other media from the article. The studio draws the video with its own shapes and colours.
- Keep every line on the screen short: the title at most ${L.title} characters, the subtitle ${L.subtitle}, a heading ${L.heading}, a text ${L.text}, a chart's title ${L.chartTitle} and each of its labels ${L.label}.
- "point" scenes carry the key points, in the order that tells the story best.
- Add a "chart" scene only when the article gives numbers to compare: 2 to ${L.bars} values in one unit, copied exactly from the article. Never invent a number.
- Plain text only: no Markdown, no emoji, no HTML in the values.
- If you cannot open or read the article, answer {"error": "why"} and nothing else. Do not guess what it says.

## The format

\`\`\`json
${ARTICLE_FORMAT}
\`\`\`

"type" is "point" or "chart". "subtitle", a point's "text" and a chart's "unit" are optional. A chart's "value" is a number, without its unit.`;
}

export type ArticleProblem = "empty" | "json" | "shape" | "refused";

export type ArticleParse = { ok: true; article: Article } | { ok: false; problem: ArticleProblem; /** The part of the answer that is wrong (`scenes[1].data`), or the assistant's reason. */ detail?: string };

/** The JSON texts an answer may hold, most likely first: its fenced blocks, then its outermost `{...}`, then the whole. */
function candidates(raw: string): string[] {
  const out: string[] = [];
  for (const m of raw.matchAll(/(`{3,}|~{3,})[^\n`]*\r?\n([\s\S]*?)\r?\n?[ \t]*\1/g)) out.push(m[2]!);
  const outer = outermostObject(raw);
  if (outer) out.push(outer);
  out.push(raw);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The first balanced `{...}` of `text` (strings and their escapes skipped), or null. */
function outermostObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === "\\") i++;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/** A text cleaned for the screen: one line of single spaces, no Markdown marks, cut at a word to `max` characters. */
export function shortText(value: string, max: number): string {
  const text = value
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if ([...text].length <= max) return text;
  const chars = [...text].slice(0, max - 1).join("");
  const cut = chars.lastIndexOf(" ");
  return `${(cut > max * 0.6 ? chars.slice(0, cut) : chars).replace(/[\s,.;:!?-]+$/, "")}…`;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);

/** A number from the answer: a number, or a text like "1,234.5" or "12%". */
function numberOf(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string") return undefined;
  const clean = v.replace(/[\s,%]/g, "");
  return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : undefined;
}

class Shape extends Error {}

function readScene(v: unknown, at: string): ArticleScene {
  if (!isObject(v)) throw new Shape(at);
  const L = ARTICLE_LIMITS;
  const type = v.type ?? (Array.isArray(v.data) ? "chart" : "point");
  if (type === "chart") {
    const title = str(v.title) ?? str(v.heading);
    if (!title) throw new Shape(`${at}.title`);
    if (!Array.isArray(v.data) || v.data.length < 2) throw new Shape(`${at}.data`);
    const data = v.data.slice(0, L.bars).map((d, i) => {
      const label = isObject(d) ? str(d.label) : undefined;
      const value = isObject(d) ? numberOf(d.value) : undefined;
      if (!label) throw new Shape(`${at}.data[${i}].label`);
      if (value === undefined) throw new Shape(`${at}.data[${i}].value`);
      return { label: shortText(label, L.label), value };
    });
    const unit = str(v.unit);
    return { type: "chart", title: shortText(title, L.chartTitle), ...(unit ? { unit: shortText(unit, L.unit) } : {}), data };
  }
  if (type !== "point") throw new Shape(`${at}.type`);
  const heading = str(v.heading) ?? str(v.title);
  if (!heading) throw new Shape(`${at}.heading`);
  const text = str(v.text) ?? str(v.body);
  return { type: "point", heading: shortText(heading, L.heading), ...(text ? { text: shortText(text, L.text) } : {}) };
}

/** The article an answer describes: its JSON found in fences or among other text, checked against the format. */
export function parseArticleAnswer(raw: string): ArticleParse {
  if (!raw.trim()) return { ok: false, problem: "empty" };
  let value: unknown;
  let parsed = false;
  for (const text of candidates(raw)) {
    try {
      value = JSON.parse(text);
      if (isObject(value)) {
        parsed = true;
        break;
      }
    } catch {
      // The next candidate.
    }
  }
  if (!parsed || !isObject(value)) return { ok: false, problem: "json" };
  // An answer wrapped in one more object ({ "video": { ... } }) is read inside it.
  const keys = Object.keys(value);
  if (keys.length === 1 && isObject(value[keys[0]!]) && !("title" in value)) value = value[keys[0]!];
  const v = value as Record<string, unknown>;
  if (str(v.error) && !str(v.title)) return { ok: false, problem: "refused", detail: shortText(String(v.error), 200) };
  try {
    const L = ARTICLE_LIMITS;
    const title = str(v.title);
    if (!title) throw new Shape("title");
    if (!Array.isArray(v.scenes) || !v.scenes.length) throw new Shape("scenes");
    const scenes = v.scenes.slice(0, L.scenes).map((s, i) => readScene(s, `scenes[${i}]`));
    const subtitle = str(v.subtitle);
    const src = isObject(v.source) ? v.source : undefined;
    const url = str(src?.url)?.trim();
    const name = str(src?.name);
    const source = {
      ...(name ? { name: shortText(name, L.source) } : {}),
      ...(url && /^https?:\/\//i.test(url) && articleUrlProblem(url) === null ? { url } : {}),
    };
    return {
      ok: true,
      article: { title: shortText(title, L.title), ...(subtitle ? { subtitle: shortText(subtitle, L.subtitle) } : {}), scenes, ...(Object.keys(source).length ? { source } : {}) },
    };
  } catch (e) {
    if (e instanceof Shape) return { ok: false, problem: "shape", detail: e.message };
    throw e;
  }
}

/** What the Article preset is made for: the picture, its length, the language of its words and the credit. */
export interface ArticleVideo {
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  background?: string;
  language: ArticleLanguage;
  credit: boolean;
  /** The address the user gave: the credit's when the answer names none. */
  url?: string;
}

const WORDS: Record<ArticleLanguage, { source: string }> = { en: { source: "Source" }, vi: { source: "Nguồn" } };

/**
 * The start and length of each part (title, scenes, end), in frames: the length shared by weight.
 * With `overlap`, each part but the last runs that many frames into the next.
 */
export function articleTimes(article: Article, video: Pick<ArticleVideo, "durationInFrames" | "credit">, overlap = 0): { from: number; durationInFrames: number }[] {
  const weights = [1.2, ...article.scenes.map((s) => (s.type === "chart" ? 1.4 : s.text ? 1.1 : 0.9)), ...(video.credit ? [0.9] : [])];
  const total = weights.reduce((a, b) => a + b, 0);
  const out: { from: number; durationInFrames: number }[] = [];
  let sum = 0;
  let from = 0;
  weights.forEach((w, i) => {
    sum += w;
    const to = Math.round((sum / total) * video.durationInFrames);
    const end = i === weights.length - 1 ? video.durationInFrames : Math.min(video.durationInFrames, to + overlap);
    out.push({ from, durationInFrames: Math.max(1, end - from) });
    from = to;
  });
  return out;
}

const q = (s: string) => JSON.stringify(s);

/**
 * The Article preset: a whole composition filled from `article`. Each part is a sequence of its own
 * (its texts and keyframes show on the studio's timeline), sizes follow the picture, and the title,
 * subtitle, accent and credit are input props the Inputs panel edits.
 */
export function articleCode(article: Article, video: ArticleVideo): string {
  const { width: W, height: H, fps } = video;
  const r = Math.round;
  const k = Math.min(W, H) / 1080;
  // A margin inside the title-safe area (5% of each side) with room to spare.
  const M = Math.max(r(Math.min(W, H) * 0.08), r(W * 0.06));
  const textW = W - 2 * M;
  const sizes = {
    title: r(Math.min(112 * k, textW / 9.5)),
    subtitle: r(Math.min(48 * k, textW / 20)),
    heading: r(Math.min(84 * k, textW / 11.5)),
    text: r(Math.min(48 * k, textW / 20)),
    small: r(Math.max(32 * k, 32)),
    chart: r(Math.min(64 * k, textW / 15)),
    label: r(Math.min(36 * k, textW / 24)),
  };
  // Never under 26 px of a 1080-line picture (`reel check` asks 24): a tall picture's texts grow to it.
  const least = Math.ceil((26 * H) / 1080);
  for (const key of Object.keys(sizes) as (keyof typeof sizes)[]) sizes[key] = Math.max(sizes[key], least);
  const lh = (size: number) => r(size * 1.2);
  const fade = Math.max(2, r(fps / 3));
  const background = video.background ?? "#101014";
  // The parts follow one another with no overlap: each cut is a dip through the background (below), so the
  // last part is gone before the next shows and two blocks of text are never on screen together.
  const times = articleTimes(article, video);
  const cuts = times.slice(1).map((t) => t.from);
  const site = article.source?.name ?? siteOf(article.source?.url ?? video.url ?? "");
  const url = article.source?.url ?? video.url ?? "";
  // The address as the credit writes it: without its scheme, cut so it fits one line.
  const shown = shortText(url.replace(/^https?:\/\//i, "").replace(/\/$/, ""), Math.max(16, Math.floor(textW / (sizes.small * 0.62))));
  const hasChart = article.scenes.some((s) => s.type === "chart");
  const words = WORDS[video.language];
  const indent = (text: string, by: string) => text.replace(/^(?=.)/gm, by);

  // The title's texts come in over `fade` frames from the first frame. Every later part comes in and
  // leaves under the dip at its cuts (below), so its texts keep a full alpha and only slide in.
  const alpha = () => `interpolate(local, [0, ${fade}], [0, 1])`;

  const parts: string[] = [];
  // The title: the site above it (with the credit), the title, the subtitle under it and an accent bar.
  {
    const t = times[0]!;
    const d = t.durationInFrames;
    const items = [video.credit && site ? "kicker" : "", "title", article.subtitle ? "subtitle" : "", "bar"].filter(Boolean);
    parts.push(`// The title.
stage.sequence({ from: ${t.from}, durationInFrames: ${d} }, (s) => {
${indent(
  [
    video.credit && site ? `const kicker = s.node({ name: "kicker", w: ${textW}, text: props.source.toUpperCase(), fontSize: ${sizes.small}, lineHeight: ${lh(sizes.small)}, fontWeight: 700, color: props.accent });` : "",
    `const title = s.node({ name: "title", w: ${textW}, text: props.title, fontSize: ${sizes.title}, lineHeight: ${lh(sizes.title)}, fontWeight: 800, wrap: true, maxLines: 4, color: "#ffffff" });`,
    article.subtitle ? `const subtitle = s.node({ name: "subtitle", w: ${textW}, text: props.subtitle, fontSize: ${sizes.subtitle}, lineHeight: ${lh(sizes.subtitle)}, wrap: true, maxLines: 2, color: "#c9ced8" });` : "",
    `const bar = s.node({ name: "title bar", w: ${r(160 * k)}, h: ${r(10 * k)}, color: props.accent });`,
    `const block = stack(s, [${items.join(", ")}], { x: ${M}, gap: ${r(28 * k)}, centerOn: { x: 0, y: 0, w: ${W}, h: ${H} } });`,
    `const ys = block.items.map((b) => b.y);`,
    `return (local) => {`,
    `  const move = interpolate(spring({ frame: local, fps: ${fps}, config: { damping: 200 } }), [0, 1], [${r(48 * k)}, 0]);`,
    ...items.map((name, i) => `  ${name}.y = ys[${i}] + move;\n  ${name}.alpha = ${alpha()};`),
    `  bar.w = interpolate(local, [${r(fade / 2)}, ${fade * 3}], [0, ${r(160 * k)}], { easing: Easing.out(Easing.cubic) });`,
    `};`,
  ]
    .filter(Boolean)
    .join("\n"),
  "  ",
)}
});`);
  }

  article.scenes.forEach((scene, n) => {
    const t = times[n + 1]!;
    const d = t.durationInFrames;
    const name = `scene ${n + 1}`;
    if (scene.type === "chart") {
      const chartH = r(Math.min(H * 0.5, textW * 0.7));
      const format = scene.unit ? `(v) => \`\${v.toLocaleString("en-US", { maximumFractionDigits: 1 })}${scene.unit.replace(/[`\\$]/g, "")}\`` : "";
      parts.push(`// ${name}: a chart.
stage.sequence({ from: ${t.from}, durationInFrames: ${d} }, (s) => {
  const heading = s.node({ name: ${q(`${name} heading`)}, w: ${textW}, text: ${q(scene.title)}, fontSize: ${sizes.chart}, lineHeight: ${lh(sizes.chart)}, fontWeight: 800, wrap: true, maxLines: 2, color: "#ffffff" });
  const group = s.node({ name: ${q(`${name} chart`)}, w: ${textW}, h: ${chartH} });
  const chart = barChart(s, {
    name: ${q(name)},
    w: ${textW}, h: ${chartH},
    data: ${JSON.stringify(scene.data)},
    colors: [props.accent],${format ? `\n    format: ${format},` : ""}
    fontSize: ${sizes.label},
    durationInFrames: ${Math.max(4, r(fps * 0.8))},
    stagger: ${Math.max(1, r(fps / 8))},
  }, group);
  const block = stack(s, [heading, group], { x: ${M}, gap: ${r(40 * k)}, centerOn: { x: 0, y: 0, w: ${W}, h: ${H} } });
  const ys = block.items.map((b) => b.y);
  return (local) => {
    heading.y = ys[0] + interpolate(spring({ frame: local, fps: ${fps}, config: { damping: 200 } }), [0, 1], [${r(40 * k)}, 0]);
    group.y = ys[1];
  };
});`);
      return;
    }
    const number = String(n + 1).padStart(2, "0");
    const items = ["index", "heading", scene.text ? "body" : ""].filter(Boolean);
    parts.push(`// ${name}: a key point.
stage.sequence({ from: ${t.from}, durationInFrames: ${d} }, (s) => {
  const rule = s.node({ name: ${q(`${name} rule`)}, x: ${M}, w: ${r(6 * k)}, h: 0, color: props.accent });
  const index = s.node({ name: ${q(`${name} number`)}, w: ${textW}, text: ${q(number)}, fontSize: ${sizes.small}, lineHeight: ${lh(sizes.small)}, fontWeight: 700, color: props.accent });
  const heading = s.node({ name: ${q(`${name} heading`)}, w: ${textW - r(32 * k)}, text: ${q(scene.heading)}, fontSize: ${sizes.heading}, lineHeight: ${lh(sizes.heading)}, fontWeight: 800, wrap: true, maxLines: 3, color: "#ffffff" });${
    scene.text
      ? `\n  const body = s.node({ name: ${q(`${name} text`)}, w: ${textW - r(32 * k)}, text: ${q(scene.text)}, fontSize: ${sizes.text}, lineHeight: ${lh(sizes.text)}, wrap: true, maxLines: 4, color: "#c9ced8" });`
      : ""
  }
  const block = stack(s, [${items.join(", ")}], { x: ${M + r(32 * k)}, gap: ${r(24 * k)}, centerOn: { x: 0, y: 0, w: ${W}, h: ${H} } });
  const ys = block.items.map((b) => b.y);
  rule.y = block.y;
  return (local) => {
${items.map((item, i) => `    ${item}.y = ys[${i}] + interpolate(spring({ frame: local - ${i * 3}, fps: ${fps}, config: { damping: 200 } }), [0, 1], [${r(40 * k)}, 0]);`).join("\n")}
    rule.h = interpolate(local, [0, ${fade * 2}], [0, block.h], { easing: Easing.out(Easing.cubic) });
  };
});`);
  });

  if (video.credit) {
    const t = times.at(-1)!;
    const d = t.durationInFrames;
    const items = ["label", site ? "site" : "", shown ? "link" : ""].filter(Boolean);
    parts.push(`// The end: the source's credit.
stage.sequence({ from: ${t.from}, durationInFrames: ${d} }, (s) => {
  const label = s.node({ name: "credit label", w: ${textW}, text: ${q(words.source)}, fontSize: ${sizes.small}, lineHeight: ${lh(sizes.small)}, fontWeight: 700, color: props.accent });${
    site ? `\n  const site = s.node({ name: "credit site", w: ${textW}, text: props.source, fontSize: ${sizes.heading}, lineHeight: ${lh(sizes.heading)}, fontWeight: 800, wrap: true, maxLines: 2, color: "#ffffff" });` : ""
  }${shown ? `\n  const link = s.node({ name: "credit link", w: ${textW}, text: props.url, fontSize: ${sizes.small}, lineHeight: ${lh(sizes.small)}, color: "#c9ced8" });` : ""}
  const block = stack(s, [${items.join(", ")}], { x: ${M}, gap: ${r(20 * k)}, centerOn: { x: 0, y: 0, w: ${W}, h: ${H} } });
  const ys = block.items.map((b) => b.y);
  return (local) => {
${items.map((item, i) => `    ${item}.y = ys[${i}] + interpolate(spring({ frame: local - ${i * 3}, fps: ${fps}, config: { damping: 200 } }), [0, 1], [${r(32 * k)}, 0]);`).join("\n")}
  };
});`);
  }

  const props: Record<string, string> = { title: article.title, ...(article.subtitle ? { subtitle: article.subtitle } : {}), accent: "#5fa1f3" };
  if (video.credit) {
    if (site) props.source = site;
    if (shown) props.url = shown;
  }
  const schema = Object.keys(props)
    .map((key) => `${key}: ${key === "accent" ? "color" : "text"}({ label: ${q(key[0]!.toUpperCase() + key.slice(1))} })`)
    .join(", ");
  const imports = [
    `import { defineComposition, Easing, interpolate, spring } from "@js-stack/reel";`,
    ...(hasChart ? [`import { barChart } from "@js-stack/reel/charts";`] : []),
    `import { stack } from "@js-stack/reel/layout";`,
    `import { color, text } from "@js-stack/reel/schema";`,
  ];
  return `// An article as a video, made with Reel Studio's Article preset from an AI assistant's summary.
// Each part is a sequence: the title, ${article.scenes.length} scene${article.scenes.length === 1 ? "" : "s"}${video.credit ? " and the source's credit" : ""}.
${imports.join("\n")}

export default defineComposition({
  width: ${W}, height: ${H}, fps: ${fps}, durationInFrames: ${video.durationInFrames}, background: ${q(background)},
  props: ${JSON.stringify(props, null, 4).replace(/\n}$/, "\n  }")},
  schema: { ${schema} },
  setup(stage, props) {
${indent(parts.join("\n\n"), "    ")}

    // Each cut dips through the background: the last part fades out whole before the next one shows.
    const cuts = ${JSON.stringify(cuts)};
    const dip = stage.cover(${q(background)});
    // The picture fades to black at the very end.
    const black = stage.cover("#000000");
    return (frame) => {
      dip.alpha = Math.max(...cuts.map((cut) => interpolate(frame, [cut - ${fade}, cut, cut + ${fade}], [0, 1, 0])));
      black.alpha = interpolate(frame, [${video.durationInFrames - 1 - fade}, ${video.durationInFrames - 1}], [0, 1]);
    };
  },
});
`;
}

/** The sample the Article preset starts from in the new project dialog: an article of its own, in each language. */
export const SAMPLE_ARTICLE: Record<ArticleLanguage, Article> = {
  en: {
    title: "Why cities are planting more trees",
    subtitle: "Shade, cooler streets and cleaner air",
    scenes: [
      { type: "point", heading: "Streets run hot", text: "Asphalt and concrete hold the day's heat and give it back at night." },
      { type: "point", heading: "Trees cool the block", text: "Shade and the water leaves give off lower the air's temperature nearby." },
      { type: "chart", title: "Hottest afternoon, by street", unit: "°C", data: [{ label: "No trees", value: 38 }, { label: "Some trees", value: 35 }, { label: "Full shade", value: 32 }] },
      { type: "point", heading: "Plant where people walk", text: "Bus stops, school routes and markets gain the most from a canopy." },
    ],
    source: { name: "example.com", url: "https://example.com/cities-and-trees" },
  },
  vi: {
    title: "Vì sao các thành phố trồng thêm cây xanh",
    subtitle: "Bóng mát, đường phố dịu hơn và không khí sạch hơn",
    scenes: [
      { type: "point", heading: "Đường phố giữ nhiệt", text: "Nhựa đường và bê tông giữ nhiệt ban ngày rồi tỏa ra vào ban đêm." },
      { type: "point", heading: "Cây làm mát khu phố", text: "Bóng râm và hơi nước từ lá cây làm không khí quanh đó mát hơn." },
      { type: "chart", title: "Buổi chiều nóng nhất, theo con đường", unit: "°C", data: [{ label: "Không cây", value: 38 }, { label: "Ít cây", value: 35 }, { label: "Rợp bóng", value: 32 }] },
      { type: "point", heading: "Trồng nơi người đi bộ", text: "Trạm xe buýt, đường đến trường và chợ được lợi nhiều nhất từ tán cây." },
    ],
    source: { name: "example.com", url: "https://example.com/cities-and-trees" },
  },
};

/** A project's folder name from an article's title: lower case words joined by dashes. */
export function articleProjectName(article: Article): string {
  const words = article.title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .split("-")
    .slice(0, 5)
    .join("-");
  return words ? `article-${words}`.slice(0, 60).replace(/-+$/, "") : "article";
}
