// Captions from speech (the Captions dialog): the pure half. The recognizer (a Whisper model run in
// the browser, `lib/captions/`) gives words with their times; here they are grouped into caption
// lines, edited (a word's text and times, lines merged and split), and written as reel code: one
// sequence the `insertCode` patch puts in the scene's `setup`, in one of two styles. Also the
// models offered and the default for a device, the stretches of speech a voice detector finds, and
// the word error rate the measurements use. Nothing here loads a model or touches the DOM.

/** A word heard, with its start and end in seconds of the file. */
export interface CaptionWord {
  text: string;
  start: number;
  end: number;
}

/** A caption line: the words shown together, from its first word's start to its last word's end. */
export interface CaptionLine {
  words: CaptionWord[];
}

/** The spoken languages offered: `auto` lets the model tell. */
export type CaptionLanguage = "auto" | "en" | "vi";
export const CAPTION_LANGUAGES: readonly CaptionLanguage[] = ["auto", "en", "vi"];

/** How the captions are drawn: one big centered line, or the line with the word being said picked out. */
export type CaptionStyle = "line" | "words";
export const CAPTION_STYLES: readonly CaptionStyle[] = ["line", "words"];

export type CaptionModelId = "tiny" | "base" | "small" | "turbo";
/** Where the model runs: the GPU (WebGPU) or the CPU (WebAssembly, on every core the page may use). */
export type CaptionDevice = "webgpu" | "wasm";

/** The weights' formats of a model's two files on one device (the names the model library reads). */
export interface CaptionDtypes {
  encoder_model: string;
  decoder_model_merged: string;
}

/** A Whisper model the studio offers: the hub repository, its weights per device, and their download size. */
export interface CaptionModel {
  id: CaptionModelId;
  /** Its name in the list (a model's name, the same in every language). */
  name: string;
  repo: string;
  dtypes: Record<CaptionDevice, CaptionDtypes>;
  /** The bytes downloaded the first time, per device (the two weight files; the rest is under 3 MB). */
  bytes: Record<CaptionDevice, number>;
}

const MB = 1e6;
/**
 * The models, from the hub's ONNX conversions that give word times (their cross-attentions are
 * outputs). On the CPU 8-bit weights are the fastest; on the GPU 8-bit matrix products are slow, so
 * the encoder stays in floating point and the decoder takes 4-bit weights.
 */
export const CAPTION_MODELS: readonly CaptionModel[] = [
  {
    id: "tiny",
    name: "Whisper tiny",
    repo: "onnx-community/whisper-tiny_timestamped",
    dtypes: { wasm: { encoder_model: "q8", decoder_model_merged: "q8" }, webgpu: { encoder_model: "fp32", decoder_model_merged: "q4" } },
    bytes: { wasm: 41 * MB, webgpu: 120 * MB },
  },
  {
    id: "base",
    name: "Whisper base",
    repo: "onnx-community/whisper-base_timestamped",
    dtypes: { wasm: { encoder_model: "q8", decoder_model_merged: "q8" }, webgpu: { encoder_model: "fp32", decoder_model_merged: "q4" } },
    bytes: { wasm: 77 * MB, webgpu: 206 * MB },
  },
  {
    id: "small",
    name: "Whisper small",
    repo: "onnx-community/whisper-small_timestamped",
    dtypes: { wasm: { encoder_model: "q8", decoder_model_merged: "q8" }, webgpu: { encoder_model: "fp16", decoder_model_merged: "q4" } },
    bytes: { wasm: 249 * MB, webgpu: 410 * MB },
  },
  {
    id: "turbo",
    name: "Whisper large-v3-turbo",
    repo: "onnx-community/whisper-large-v3-turbo_timestamped",
    dtypes: { wasm: { encoder_model: "q4", decoder_model_merged: "q4" }, webgpu: { encoder_model: "q4f16", decoder_model_merged: "q4f16" } },
    bytes: { wasm: 759 * MB, webgpu: 564 * MB },
  },
];

/** The voice detector run first, so stretches of silence or music are never transcribed. */
export const VAD_MODEL = { repo: "onnx-community/silero-vad", bytes: 2.2 * MB };

export const captionModel = (id: string): CaptionModel => CAPTION_MODELS.find((m) => m.id === id) ?? CAPTION_MODELS[1];

/** What decides the default model: the GPU, whether it has 16-bit floats, a phone-sized screen or pointer. */
export interface CaptionDeviceInfo {
  webgpu: boolean;
  /** The GPU computes in 16-bit floats (needed by the GPU weights of `small` and `turbo`). */
  f16: boolean;
  /** A phone or tablet (a coarse pointer or a narrow screen): less memory, slower downloads. */
  mobile: boolean;
}

/**
 * Where a model runs on a device. `tiny` and `base` always run on the CPU: measured, the GPU reads
 * them no faster and their GPU weights are three times the download. `small` and `turbo` take the
 * GPU when it has 16-bit floats.
 */
export function captionDevice(model: CaptionModelId, info: CaptionDeviceInfo): CaptionDevice {
  if (model === "tiny" || model === "base") return "wasm";
  return info.webgpu && info.f16 ? "webgpu" : "wasm";
}

/**
 * The model chosen first, by device and spoken language (measured: `bench/captions/RESULTS.md`).
 * A desktop GPU with 16-bit floats takes large-v3-turbo for Vietnamese and an unknown language (a
 * fifth of small's errors in Vietnamese, as fast) and small for English; a desktop CPU takes small
 * for Vietnamese (half of base's errors, still faster than real time) and base for English; a phone
 * takes base, which it downloads and reads in a reasonable time.
 */
export function defaultCaptionModel(info: CaptionDeviceInfo, language: CaptionLanguage = "auto"): CaptionModelId {
  if (info.mobile) return "base";
  if (info.webgpu && info.f16) return language === "en" ? "small" : "turbo";
  return language === "en" ? "base" : "small";
}

/** Megabytes, for the model list ("77 MB", "1.2 GB"). */
export const sizeLabel = (bytes: number): string => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / MB)} MB`);

// ---- Speech stretches ----

/** A stretch of the file in seconds. */
export interface Span {
  start: number;
  end: number;
}

/**
 * The stretches of speech from the voice detector's probability per window of `windowSeconds`:
 * speech starts above `on` and lasts until it stays under `off` for `minSilence` seconds; stretches
 * shorter than `minSpeech` are dropped, and each keeps `pad` seconds around it.
 */
export function speechSpans(
  probs: ArrayLike<number>,
  windowSeconds: number,
  { on = 0.5, off = 0.35, minSilence = 0.4, minSpeech = 0.2, pad = 0.2, duration = probs.length * windowSeconds } = {},
): Span[] {
  const spans: Span[] = [];
  let start = -1;
  let lastSpeech = -1;
  for (let i = 0; i < probs.length; i++) {
    const p = probs[i];
    const t = i * windowSeconds;
    if (start < 0) {
      if (p >= on) {
        start = t;
        lastSpeech = t + windowSeconds;
      }
      continue;
    }
    if (p >= off) lastSpeech = t + windowSeconds;
    else if (t - lastSpeech >= minSilence) {
      if (lastSpeech - start >= minSpeech) spans.push({ start, end: lastSpeech });
      start = -1;
    }
  }
  if (start >= 0 && lastSpeech - start >= minSpeech) spans.push({ start, end: lastSpeech });
  // Padded, and joined where the padding meets.
  const out: Span[] = [];
  for (const s of spans) {
    const padded = { start: Math.max(0, s.start - pad), end: Math.min(duration, s.end + pad) };
    const last = out.at(-1);
    if (last && padded.start <= last.end) last.end = Math.max(last.end, padded.end);
    else out.push(padded);
  }
  return out;
}

/**
 * The windows the recognizer reads (it reads at most 30 s at once): stretches of speech joined while
 * the window stays under `max` seconds, a longer stretch cut in pieces. Each window keeps its
 * stretches, so what lies between them can be silenced.
 */
export function speechWindows(spans: readonly Span[], max = 28): { start: number; end: number; spans: Span[] }[] {
  const windows: { start: number; end: number; spans: Span[] }[] = [];
  for (const s of spans) {
    for (let a = s.start; a < s.end; a += max) {
      const piece = { start: a, end: Math.min(s.end, a + max) };
      const last = windows.at(-1);
      if (last && piece.end - last.start <= max) {
        last.end = piece.end;
        last.spans.push(piece);
      } else windows.push({ start: piece.start, end: piece.end, spans: [piece] });
    }
  }
  return windows;
}

// ---- Words ----

/**
 * The recognizer's word chunks as words: trimmed, empty ones dropped, times in order and offset by
 * `offset` seconds, and none past `until`. A chunk that is only punctuation, or has no space before
 * it, joins the word before it.
 */
export function wordsFromChunks(chunks: readonly { text: string; timestamp: readonly [number, number | null] }[], offset = 0, until = Infinity): CaptionWord[] {
  const words: CaptionWord[] = [];
  for (const c of chunks) {
    const text = c.text.trim();
    if (!text) continue;
    // Kept inside the window: the last word of a window sometimes gets an end past its sound.
    const start = Math.min(until, offset + (c.timestamp[0] ?? 0));
    const end = Math.min(until, offset + (c.timestamp[1] ?? c.timestamp[0] ?? 0));
    const last = words.at(-1);
    // A piece with no space before it continues the word before it: the browser build of the model
    // library cuts some Vietnamese syllables at a marked vowel (" n" + "ấu").
    if (last && (/^[\p{P}]+$/u.test(text) || !/^\s/.test(c.text))) {
      last.text += text;
      last.end = Math.max(last.end, end);
      continue;
    }
    words.push({ text, start, end: Math.max(start, end) });
  }
  return words;
}

/** Options of {@link groupLines}. */
export interface GroupOptions {
  /** The most characters on a line (spaces included). */
  maxChars?: number;
  /** A pause of this many seconds between words starts a new line. */
  maxGap?: number;
  /** The longest a line stays, in seconds. */
  maxSeconds?: number;
}

const SENTENCE_END = /[.!?…。？！]["'”’)]*$/u;
const CLAUSE_END = /[,;:，、]["'”’)]*$/u;

/**
 * Words into caption lines: a line ends at the end of a sentence, at a pause longer than `maxGap`,
 * before it would pass `maxChars` or `maxSeconds`, and at a comma once it is past half its room. A
 * last word left alone on a line moves down with the word before it when that fits.
 */
export function groupLines(words: readonly CaptionWord[], { maxChars = 32, maxGap = 0.7, maxSeconds = 5 }: GroupOptions = {}): CaptionLine[] {
  const lines: CaptionLine[] = [];
  let line: CaptionWord[] = [];
  let chars = 0;
  const close = () => {
    if (line.length) lines.push({ words: line });
    line = [];
    chars = 0;
  };
  for (const w of words) {
    const prev = line.at(-1);
    if (prev) {
      const wouldBe = chars + 1 + w.text.length;
      const breakHere =
        SENTENCE_END.test(prev.text) ||
        w.start - prev.end > maxGap ||
        wouldBe > maxChars ||
        w.end - line[0].start > maxSeconds ||
        (CLAUSE_END.test(prev.text) && chars >= maxChars / 2);
      if (breakHere) {
        // A word cut off by the length alone takes the one before it along, so no line ends on one short word.
        if (wouldBe > maxChars && !SENTENCE_END.test(prev.text) && !CLAUSE_END.test(prev.text) && line.length >= 3 && prev.text.length <= 3 && prev.text.length + 1 + w.text.length <= maxChars) {
          line.pop();
          chars -= prev.text.length + 1;
          close();
          line = [prev];
          chars = prev.text.length;
        } else close();
      }
    }
    chars += (line.length ? 1 : 0) + w.text.length;
    line.push({ ...w });
  }
  close();
  // A line of one word that ends a sentence goes back with the word before it, when that one ran on
  // into it (no pause, no punctuation): "come" / "early." rather than a lone "early.".
  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1].words;
    const only = lines[i].words;
    const last = prev.at(-1)!;
    if (only.length !== 1 || prev.length < 3 || SENTENCE_END.test(last.text) || CLAUSE_END.test(last.text) || only[0].start - last.end > maxGap) continue;
    lines[i] = { words: [prev.pop()!, ...only] };
  }
  return lines;
}

/** A line's text: its words with one space between them. */
export const lineText = (line: CaptionLine): string => line.words.map((w) => w.text).join(" ");
export const lineStart = (line: CaptionLine): number => line.words[0]?.start ?? 0;
export const lineEnd = (line: CaptionLine): number => line.words.at(-1)?.end ?? 0;

/** The words of every line, in order. */
export const allWords = (lines: readonly CaptionLine[]): CaptionWord[] => lines.flatMap((l) => l.words);

/** The lines with line `index` joined to the next one. */
export function mergeLines(lines: readonly CaptionLine[], index: number): CaptionLine[] {
  if (index < 0 || index >= lines.length - 1) return lines.slice();
  const out = lines.slice();
  out.splice(index, 2, { words: [...lines[index].words, ...lines[index + 1].words] });
  return out;
}

/** The lines with line `index` cut before its word `word` (which starts the new line). */
export function splitLine(lines: readonly CaptionLine[], index: number, word: number): CaptionLine[] {
  const line = lines[index];
  if (!line || word <= 0 || word >= line.words.length) return lines.slice();
  const out = lines.slice();
  out.splice(index, 1, { words: line.words.slice(0, word) }, { words: line.words.slice(word) });
  return out;
}

/**
 * The lines with one word changed. An empty text removes the word (and a line left with none);
 * text with spaces becomes several words sharing the word's time by their lengths. Times are kept
 * in order: a start never after its end.
 */
export function editWord(lines: readonly CaptionLine[], index: number, word: number, change: Partial<CaptionWord>): CaptionLine[] {
  const line = lines[index];
  const w = line?.words[word];
  if (!w) return lines.slice();
  const start = Math.max(0, change.start ?? w.start);
  const end = Math.max(start, change.end ?? w.end);
  const parts = (change.text ?? w.text).trim().split(/\s+/).filter(Boolean);
  const total = parts.reduce((n, p) => n + p.length, 0);
  let at = start;
  const made = parts.map((text) => {
    const span = ((end - start) * text.length) / total;
    const piece = { text, start: at, end: at + span };
    at += span;
    return piece;
  });
  if (made.length) made[made.length - 1].end = end;
  const words = [...line.words.slice(0, word), ...made, ...line.words.slice(word + 1)];
  const out = lines.slice();
  if (words.length) out[index] = { words };
  else out.splice(index, 1);
  return out;
}

/** A time in seconds for the word table: "12.34". */
export const secondsLabel = (s: number): string => s.toFixed(2);

/** A time typed in the word table ("12.3", "1:02.5"), or null when it is not one. */
export function parseSeconds(text: string): number | null {
  const m = /^\s*(?:(\d+):)?(\d+(?:[.,]\d*)?)\s*$/.exec(text);
  if (!m) return null;
  return (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2].replace(",", "."));
}

// ---- Code ----

/** What the code is made for: the video, where the captions start, and their layer's name. */
export interface CaptionContext {
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  /** The frame of the video the file's time 0 falls on. */
  at: number;
  /** The name of the captions' layer (unique in the scene). */
  name: string;
  style: CaptionStyle;
}

/** The code the captions insert, as a preset's: statements for `setup`, the imports, where it runs. */
export interface CaptionCode {
  code: string;
  imports: { from: string; names: string[] }[];
  name: string;
  from: number;
  durationInFrames: number;
}

/** The type size for a video: 64 px on a 1080 px tall wide video, 72 px on a 1080 px wide tall one (scaled with the picture). */
export function captionFontSize(width: number, height: number): number {
  return Math.round(Math.min(64 * (height / 1080), 72 * (width / 1080)));
}

/** The most characters a line may hold at the captions' type size, so it stays on one line. */
export function captionMaxChars(width: number, height: number): number {
  const size = captionFontSize(width, height);
  // About 0.56 em a character in a bold sans; 84% of the width is the line's room.
  return Math.max(14, Math.min(42, Math.floor((width * 0.84) / (size * 0.56))));
}

/**
 * The captions as reel code: one sequence from the first line to the last (cut at the end of the
 * video), the lines as data in frames of the sequence (each word `[text, from, to]`), and the nodes
 * posed from them. `line` draws the whole line; `words` places each word by its measured width and
 * picks out the one being said with a box behind it.
 */
export function captionsCode(lines: readonly CaptionLine[], c: CaptionContext): CaptionCode {
  const r = Math.round;
  const fps = c.fps;
  const kept = lines.filter((l) => l.words.length);
  const first = kept.length ? lineStart(kept[0]) : 0;
  const from = Math.max(0, Math.min(c.durationInFrames - 1, c.at + r(first * fps)));
  // The last line holds a fifth of a second after its last word, like the others.
  const lastEnd = kept.length ? c.at + Math.ceil((lineEnd(kept[kept.length - 1]) + 0.2) * fps) : from + 1;
  const durationInFrames = Math.max(1, Math.min(c.durationInFrames - from, lastEnd - from));
  const f = (seconds: number) => Math.max(0, c.at + r(seconds * fps) - from);
  // A line stays a little after its last word (a fifth of a second), never into the next line.
  const data = kept.map((l, i) => {
    const next = kept[i + 1];
    const a = f(lineStart(l));
    const hold = f(lineEnd(l) + 0.2);
    const to = Math.max(a + 1, Math.min(hold, next ? f(lineStart(next)) : durationInFrames));
    const words = l.words.map((w) => `[${JSON.stringify(w.text)}, ${f(w.start)}, ${Math.max(f(w.start) + 1, f(w.end))}]`).join(", ");
    return `  { from: ${a}, to: ${to}, words: [${words}] },`;
  });
  const size = captionFontSize(c.width, c.height);
  const lh = r(size * 1.25);
  const y = r(c.height * 0.78 - lh / 2);
  const name = JSON.stringify(c.name);
  const header = `// ${c.name} (from the studio's captions): each line shows from its frame to its \`to\`; each word is
// [text, from, to], in frames of this sequence. Edit the words or the times here.
const lines = [
${data.join("\n")}
];
const now = (local) => lines.find((l) => local >= l.from && local < l.to);`;
  const padX = r(size * 0.4);
  const padY = r(size * 0.16);
  // A dark band behind the line, as wide as its words: the words read on any picture.
  // In the word style the band is the captions' layer (the one the studio selects); in the line style the text is.
  const band = `const band = s.node({ name: ${JSON.stringify(c.style === "words" ? c.name : `${c.name} band`)}, y: ${y - padY}, h: ${lh + 2 * padY}, color: "#000000b3", allowOverlap: true, hidden: true });`;
  let body: string;
  if (c.style === "line") {
    const x = r(c.width * 0.06);
    body = `${header}
const style = { fontSize: ${size}, fontWeight: 800 };
const widths = lines.map((l) => Math.ceil(s.measure(l.words.map((w) => w[0]).join(" "), style).width));
${band}
const text = s.node({ name: ${name}, x: ${x}, y: ${y}, w: ${c.width - 2 * x}, text: lines[0]?.words.map((w) => w[0]).join(" ") ?? "", fontSize: ${size}, lineHeight: ${lh}, fontWeight: 800, textAlign: "center", color: "#ffffff", hidden: true });
return (local) => {
  const i = lines.indexOf(now(local));
  text.hidden = band.hidden = i < 0;
  if (i < 0) return;
  text.text = lines[i].words.map((w) => w[0]).join(" ");
  band.x = Math.round((${c.width} - widths[i]) / 2) - ${padX};
  band.w = widths[i] + ${2 * padX};
};`;
  } else {
    const pad = r(size * 0.12);
    body = `${header}
// Each line's words measured once, and placed side by side in the middle of the picture.
const style = { fontSize: ${size}, fontWeight: 800 };
const gap = ${r(size * 0.28)};
const places = lines.map((l) => {
  const widths = l.words.map((w) => Math.ceil(s.measure(w[0], style).width));
  let x = (${c.width} - widths.reduce((a, b) => a + b, 0) - gap * (widths.length - 1)) / 2;
  return widths.map((w) => {
    const at = x;
    x += w + gap;
    return { x: Math.round(at), w };
  });
});
const most = Math.max(1, ...lines.map((l) => l.words.length));
// The band and the box behind the word being said are made before the words, so they are drawn under them.
${band}
const mark = s.node({ name: ${JSON.stringify(`${c.name} mark`)}, y: ${y - pad}, h: ${lh + 2 * pad}, color: "#ffd23f", allowOverlap: true, hidden: true });
const words = Array.from({ length: most }, (_, i) => s.node({ name: \`${c.name.replace(/[`$\\]/g, "")} \${i + 1}\`, y: ${y}, text: "", fontSize: ${size}, lineHeight: ${lh}, fontWeight: 800, color: "#ffffff", hidden: true }));
return (local) => {
  const i = lines.indexOf(now(local));
  const line = lines[i];
  // The word being said: the last one started.
  const said = line ? line.words.findLastIndex((w) => local >= w[1]) : -1;
  band.hidden = !line;
  if (line) {
    const first = places[i][0];
    const last = places[i][line.words.length - 1];
    band.x = first.x - ${padX};
    band.w = last.x + last.w - first.x + ${2 * padX};
  }
  words.forEach((node, k) => {
    const w = line?.words[k];
    node.hidden = !w;
    if (!w) return;
    const place = places[i][k];
    node.text = w[0];
    node.x = place.x;
    node.w = place.w + 4;
    node.color = k === said ? "#111111" : "#ffffff";
    node.alpha = k <= said ? 1 : 0.6;
  });
  mark.hidden = said < 0;
  if (said >= 0) {
    const place = places[i][said];
    mark.x = place.x - ${pad};
    mark.w = place.w + ${2 * pad};
  }
};`;
  }
  const indented = body
    .split("\n")
    .map((l) => (l ? `  ${l}` : l))
    .join("\n");
  const code = `// ${c.name}\n$stage.sequence({ from: ${from}, durationInFrames: ${durationInFrames} }, (s) => {\n${indented}\n});`;
  return { code, imports: [], name: c.name, from, durationInFrames };
}

// ---- Measurement ----

/**
 * Words for scoring: lower case, the letters' marks composed (NFC), punctuation taken away. Numbers
 * stay as written.
 */
export function scoringWords(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/(^|\s)['-]+|['-]+(?=\s|$)/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** The word error rate of `hypothesis` against `reference`: (substitutions + deletions + insertions) / reference words. */
export function wordErrorRate(reference: string, hypothesis: string): number {
  const a = scoringWords(reference);
  const b = scoringWords(hypothesis);
  if (!a.length) return b.length ? 1 : 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length] / a.length;
}

/**
 * How far the heard words' starts are from the reference words' starts, in milliseconds: the words
 * are paired by the edit alignment (only words that match), and the mean and 90th percentile of the
 * absolute difference are returned with how many were paired.
 */
export function timingDrift(reference: readonly CaptionWord[], heard: readonly CaptionWord[]): { mean: number; p90: number; paired: number } {
  const norm = (w: CaptionWord) => scoringWords(w.text).join(" ");
  const a = reference.map(norm);
  const b = heard.map(norm);
  // Longest common subsequence over the words, then the differences of the pairs.
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => Array.from({ length: b.length + 1 }, () => 0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = a[i] && a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const diffs: number[] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] && a[i] === b[j]) {
      diffs.push(Math.abs(reference[i].start - heard[j].start) * 1000);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  if (!diffs.length) return { mean: NaN, p90: NaN, paired: 0 };
  diffs.sort((x, y) => x - y);
  return { mean: diffs.reduce((n, d) => n + d, 0) / diffs.length, p90: diffs[Math.min(diffs.length - 1, Math.floor(diffs.length * 0.9))], paired: diffs.length };
}
