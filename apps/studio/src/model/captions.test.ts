import { expect, test } from "vitest";
import {
  CAPTION_MODELS,
  captionDevice,
  captionFontSize,
  captionMaxChars,
  captionsCode,
  defaultCaptionModel,
  editWord,
  groupLines,
  lineText,
  mergeLines,
  parseSeconds,
  scoringWords,
  speechSpans,
  speechWindows,
  splitLine,
  timingDrift,
  wordErrorRate,
  wordsFromChunks,
  type CaptionLine,
  type CaptionWord,
} from "./captions.ts";

/** Words at a steady pace: each `len` seconds long, `gap` seconds apart. */
const words = (text: string, { at = 0, len = 0.3, gap = 0.05 } = {}): CaptionWord[] =>
  text.split(" ").map((w, i) => ({ text: w, start: at + i * (len + gap), end: at + i * (len + gap) + len }));

test("the recognizer's chunks become words: trimmed, offset, punctuation and cut syllables joined", () => {
  const out = wordsFromChunks(
    [
      { text: " Hello", timestamp: [0.5, 0.8] },
      { text: ",", timestamp: [0.8, 0.82] },
      { text: " n", timestamp: [1, 1] },
      { text: "ấu", timestamp: [1, 1.3] },
      { text: "  ", timestamp: [1.3, 1.4] },
      { text: " end", timestamp: [1.5, null] },
    ],
    10,
  );
  expect(out).toEqual([
    { text: "Hello,", start: 10.5, end: 10.82 },
    { text: "nấu", start: 11, end: 11.3 },
    { text: "end", start: 11.5, end: 11.5 },
  ]);
  // A last word whose end runs past the window ends with it.
  expect(wordsFromChunks([{ text: " ngay.", timestamp: [3, 12.7] }], 40, 43.56)).toEqual([{ text: "ngay.", start: 43, end: 43.56 }]);
});

test("lines end at a sentence, a pause, the length and a comma past half the room", () => {
  const sentence = groupLines([...words("One two three."), ...words("Four five", { at: 1.1 })]);
  expect(sentence.map(lineText)).toEqual(["One two three.", "Four five"]);
  const pause = groupLines([...words("before the pause"), ...words("after it", { at: 3 })]);
  expect(pause.map(lineText)).toEqual(["before the pause", "after it"]);
  const long = groupLines(words("the quick brown fox jumps over the lazy dog again and again"), { maxChars: 20 });
  for (const l of long) expect(lineText(l).length).toBeLessThanOrEqual(20);
  expect(long.flatMap((l) => l.words.map((w) => w.text)).join(" ")).toBe("the quick brown fox jumps over the lazy dog again and again");
  const comma = groupLines(words("first part here, then more words"), { maxChars: 30 });
  expect(comma.map(lineText)).toEqual(["first part here,", "then more words"]);
  // A line never lasts past maxSeconds.
  const slow = groupLines(words("a b c d e f g h", { len: 1, gap: 0.2 }), { maxSeconds: 3 });
  for (const l of slow) expect(l.words.at(-1)!.end - l.words[0].start).toBeLessThanOrEqual(3);
  expect(groupLines([])).toEqual([]);
});

test("no line ends on a short word cut off, and no sentence ends on a word alone", () => {
  const lines = groupLines(words("we walked down to the harbor"), { maxChars: 18 });
  expect(lines.map(lineText)).toEqual(["we walked down", "to the harbor"]);
  const end = groupLines(words("you have to set an alarm and come early."), { maxChars: 36 });
  expect(end.map(lineText)).toEqual(["you have to set an alarm and", "come early."]);
});

test("lines merge and split; a word's text and times are edited, kept in order", () => {
  const lines = groupLines([...words("one two."), ...words("three four", { at: 1 })]);
  const merged = mergeLines(lines, 0);
  expect(merged.map(lineText)).toEqual(["one two. three four"]);
  expect(mergeLines(lines, 1)).toEqual(lines);
  const split = splitLine(merged, 0, 2);
  expect(split.map(lineText)).toEqual(["one two.", "three four"]);
  expect(splitLine(merged, 0, 0)).toEqual(merged);
  // A new text; two words from one share its time by length; an empty text removes it.
  expect(lineText(editWord(lines, 0, 0, { text: "uno" })[0])).toBe("uno two.");
  const two = editWord(lines, 1, 0, { text: "th ree" })[1].words;
  expect(two.map((w) => w.text)).toEqual(["th", "ree", "four"]);
  expect(two[0].start).toBeCloseTo(1);
  expect(two[1].end).toBeCloseTo(1.3);
  expect(two[0].end).toBeCloseTo(two[1].start);
  expect(editWord(lines, 0, 0, { text: " " })[0].words.map((w) => w.text)).toEqual(["two."]);
  const gone = editWord(editWord(lines, 1, 0, { text: "" }), 1, 0, { text: "" });
  expect(gone).toHaveLength(1);
  // A start after the end pulls the end along; no time below zero.
  const moved = editWord(lines, 0, 0, { start: 5 })[0].words[0];
  expect(moved.end).toBeGreaterThanOrEqual(moved.start);
  expect(editWord(lines, 0, 0, { start: -2 })[0].words[0].start).toBe(0);
});

test("times typed in the table are read as seconds or minutes and seconds", () => {
  expect(parseSeconds("12.5")).toBe(12.5);
  expect(parseSeconds(" 3,25 ")).toBe(3.25);
  expect(parseSeconds("1:02.5")).toBe(62.5);
  expect(parseSeconds("abc")).toBeNull();
  expect(parseSeconds("")).toBeNull();
});

test("the type size and the room of a line follow the picture", () => {
  expect(captionFontSize(1920, 1080)).toBe(64);
  expect(captionFontSize(1080, 1920)).toBe(72);
  expect(captionFontSize(1280, 720)).toBeLessThan(64);
  expect(captionMaxChars(1080, 1920)).toBeLessThan(captionMaxChars(1920, 1080));
  expect(captionMaxChars(1920, 1080)).toBeLessThanOrEqual(42);
});

test("the default model and where it runs follow the device", () => {
  const gpu = { webgpu: true, f16: true, mobile: false };
  const cpu = { webgpu: false, f16: false, mobile: false };
  expect(defaultCaptionModel(gpu, "vi")).toBe("turbo");
  expect(defaultCaptionModel(gpu, "auto")).toBe("turbo");
  expect(defaultCaptionModel(gpu, "en")).toBe("small");
  expect(defaultCaptionModel({ ...gpu, f16: false }, "en")).toBe("base");
  expect(defaultCaptionModel(cpu, "vi")).toBe("small");
  expect(defaultCaptionModel(cpu, "en")).toBe("base");
  expect(defaultCaptionModel({ ...gpu, mobile: true }, "vi")).toBe("base");
  expect(captionDevice("small", { webgpu: true, f16: false, mobile: false })).toBe("wasm");
  expect(captionDevice("base", { webgpu: true, f16: true, mobile: false })).toBe("wasm");
  expect(captionDevice("small", { webgpu: true, f16: true, mobile: false })).toBe("webgpu");
  expect(captionDevice("turbo", { webgpu: false, f16: false, mobile: false })).toBe("wasm");
  for (const m of CAPTION_MODELS) expect(m.repo).toMatch(/^onnx-community\/whisper-.*_timestamped$/);
});

test("speech stretches come from the detector's probabilities, padded and joined into windows", () => {
  const w = 0.032;
  // 1 s of silence, 2 s of speech, 0.2 s dip (kept), 1 s more, 2 s of silence, 0.1 s blip (dropped).
  const probs = [...Array(31).fill(0.05), ...Array(62).fill(0.9), ...Array(6).fill(0.1), ...Array(31).fill(0.9), ...Array(62).fill(0.05), ...Array(3).fill(0.9), ...Array(30).fill(0)];
  const spans = speechSpans(probs, w);
  expect(spans).toHaveLength(1);
  expect(spans[0].start).toBeCloseTo(31 * w - 0.2, 5);
  expect(spans[0].end).toBeCloseTo(130 * w + 0.2, 5);
  // Windows stay under the length, and a long stretch is cut.
  const windows = speechWindows([
    { start: 0, end: 10 },
    { start: 12, end: 20 },
    { start: 25, end: 90 },
  ]);
  for (const win of windows) expect(win.end - win.start).toBeLessThanOrEqual(28);
  expect(windows[0]).toEqual({ start: 0, end: 20, spans: [{ start: 0, end: 10 }, { start: 12, end: 20 }] });
  expect(windows.slice(1).map((x) => [x.start, x.end])).toEqual([
    [25, 53],
    [53, 81],
    [81, 90],
  ]);
});

test("word error rate and timing drift for the measurements", () => {
  expect(scoringWords("Mỗi buổi SÁNG, bến cảng!")).toEqual(["mỗi", "buổi", "sáng", "bến", "cảng"]);
  // The same letters decomposed score the same.
  expect(wordErrorRate("bến cảng", "be\u0302\u0301n ca\u0309ng")).toBe(0);
  expect(wordErrorRate("the cat sat on the mat", "the cat sat on mat")).toBeCloseTo(1 / 6);
  expect(wordErrorRate("a b c", "a x c d")).toBeCloseTo(2 / 3);
  expect(wordErrorRate("", "")).toBe(0);
  const ref = words("one two three four");
  const heard = ref.map((w) => ({ ...w, start: w.start + 0.1 }));
  heard.splice(1, 1, { text: "too", start: 0.45, end: 0.7 });
  const drift = timingDrift(ref, heard);
  expect(drift.paired).toBe(3);
  expect(drift.mean).toBeCloseTo(100, 5);
});

/** A stand-in for the stage a sequence's build gets: nodes as plain objects, text measured at 0.5 em a character. */
function fakeStage() {
  const nodes: Record<string, unknown>[] = [];
  return {
    nodes,
    s: {
      node: (props: Record<string, unknown>) => {
        const n = { ...props };
        nodes.push(n);
        return n;
      },
      measure: (text: string, style: { fontSize?: number }) => ({ width: text.length * (style.fontSize ?? 16) * 0.5 }),
    },
  };
}

/** Runs the code a style inserts with the fake stage; returns the sequence's timing, its nodes and its pose. */
function runCode(code: string) {
  let timing: { from: number; durationInFrames: number } | undefined;
  let build: ((s: unknown) => (local: number) => void) | undefined;
  const $stage = { sequence: (t: typeof timing, b: typeof build) => ((timing = t), (build = b)) };
  new Function("$stage", code)($stage);
  const stage = fakeStage();
  const pose = build!(stage.s);
  return { timing: timing!, nodes: stage.nodes, pose };
}

const LINES: CaptionLine[] = groupLines([...words("Hello there friend.", { at: 1 }), ...words("Second line", { at: 3 })]);
const CONTEXT = { width: 1920, height: 1080, fps: 30, durationInFrames: 300, at: 0, name: "Captions", style: "line" as const };

test("the big line style shows each line from its first word to just after its last", () => {
  const made = captionsCode(LINES, CONTEXT);
  expect(made.code).toMatch(/^\/\/ Captions\n\$stage\.sequence\(\{ from: 30, durationInFrames: \d+ \}, \(s\) => \{/);
  expect(made.imports).toEqual([]);
  const { timing, nodes, pose } = runCode(made.code);
  expect(timing.from).toBe(30);
  expect(made.from).toBe(30);
  const [band, text] = nodes;
  expect(band.name).toBe("Captions band");
  expect(text.name).toBe("Captions");
  expect(text.textAlign).toBe("center");
  pose(0);
  expect(text.hidden).toBe(false);
  expect(text.text).toBe("Hello there friend.");
  // The band is as wide as the line's words (0.5 em a character here) with room on each side, in the middle.
  const width = "Hello there friend.".length * 32;
  expect((band.w as number) - width).toBeGreaterThan(0);
  expect(Math.abs((band.x as number) + (band.w as number) / 2 - 960)).toBeLessThanOrEqual(1);
  // The first line holds a fifth of a second after its last word (1 + 0.35 * 2 + 0.3 = 2 s), then nothing until the second.
  pose(Math.round(2.2 * 30) - 30 + 1);
  expect(text.hidden).toBe(true);
  expect(band.hidden).toBe(true);
  pose(3 * 30 - 30);
  expect(text.text).toBe("Second line");
  pose(timing.durationInFrames + 5);
  expect(text.hidden).toBe(true);
});

test("the word by word style places the words of a line in its middle and marks the one being said", () => {
  const made = captionsCode(LINES, { ...CONTEXT, style: "words" });
  const { nodes, pose } = runCode(made.code);
  const mark = nodes.find((n) => n.name === "Captions mark")!;
  const slots = nodes.filter((n) => typeof n.name === "string" && /^Captions \d+$/.test(n.name as string));
  expect(slots).toHaveLength(3);
  // The mark is made first, so it is drawn behind the words.
  expect(nodes.indexOf(mark)).toBeLessThan(nodes.indexOf(slots[0]));
  // The band, the captions' layer, comes first of all.
  expect(nodes[0].name).toBe("Captions");
  expect(nodes.indexOf(mark)).toBe(1);
  // Second word being said (it starts 0.35 s in).
  pose(Math.round(0.4 * 30));
  expect(slots.map((n) => n.text)).toEqual(["Hello", "there", "friend."]);
  expect(slots.map((n) => n.color)).toEqual(["#ffffff", "#111111", "#ffffff"]);
  expect(slots.map((n) => n.alpha)).toEqual([1, 1, 0.6]);
  expect(mark.hidden).toBe(false);
  expect(mark.x as number).toBeLessThan(slots[1].x as number);
  // Centered: the space left of the first word equals the space right of the last.
  const left = slots[0].x as number;
  const right = 1920 - ((slots[2].x as number) + (slots[2].w as number) - 4);
  expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
  // A two-word line hides the third slot.
  pose(3 * 30 - 30);
  expect(slots[2].hidden).toBe(true);
  expect(slots[0].text).toBe("Second");
});

test("captions placed at the playhead and cut at the end of the video", () => {
  const made = captionsCode(LINES, { ...CONTEXT, at: 100, durationInFrames: 160 });
  expect(made.from).toBe(130);
  expect(made.from + made.durationInFrames).toBe(160);
  // A name with code characters stays a plain string in the code.
  const odd = captionsCode(LINES, { ...CONTEXT, style: "words", name: 'Cap`${x}"s' });
  expect(() => runCode(odd.code)).not.toThrow();
});
