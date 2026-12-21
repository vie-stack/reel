import { expect, test } from "vitest";
import { ARTICLE_FORMAT, articleCode, articleProjectName, articleTimes, articleUrlProblem, buildArticlePrompt, parseArticleAnswer, SAMPLE_ARTICLE, shortText, siteOf, type ArticleOptions } from "./article.ts";

const OPTIONS: ArticleOptions = { url: "https://news.example.org/story/42", seconds: 30, aspect: "9:16", scenes: 4, language: "vi", credit: true };
const ANSWER = {
  title: "A city plants trees",
  subtitle: "Cooler streets",
  scenes: [
    { type: "point", heading: "Streets run hot", text: "Asphalt keeps the heat." },
    { type: "chart", title: "Heat by street", unit: "°C", data: [{ label: "Bare", value: 38 }, { label: "Shaded", value: "32" }] },
  ],
  source: { name: "news.example.org", url: "https://news.example.org/story/42" },
};

test("only an http or https address is taken; anything else says why", () => {
  expect(articleUrlProblem("https://example.com/a?b=1")).toBeNull();
  expect(articleUrlProblem("http://example.com")).toBeNull();
  expect(articleUrlProblem("  ")).toBe("empty");
  expect(articleUrlProblem("ftp://example.com/file")).toBe("scheme");
  expect(articleUrlProblem("javascript:alert(1)")).toBe("scheme");
  expect(articleUrlProblem("file:///etc/passwd")).toBe("scheme");
  expect(articleUrlProblem("example.com/story")).toBe("scheme");
  expect(articleUrlProblem("not a link")).toBe("invalid");
  expect(articleUrlProblem("https://nohost")).toBe("invalid");
  expect(siteOf("https://www.example.com/x")).toBe("example.com");
});

test("the prompt names the address and every option, and holds the format inline", () => {
  const prompt = buildArticlePrompt(OPTIONS);
  expect(prompt).toContain("https://news.example.org/story/42");
  expect(prompt).toContain("Length: 30 seconds");
  expect(prompt).toContain("Picture: 9:16 (vertical)");
  expect(prompt).toContain("Scenes between the title and the end: exactly 4");
  expect(prompt).toContain("Language of every text in the video: Vietnamese");
  expect(prompt).toContain('give "source"');
  expect(prompt).toContain(ARTICLE_FORMAT);
  expect(prompt).toMatch(/own words/);
  expect(prompt).toMatch(/no images/i);
  expect(prompt).toMatch(/ONLY one JSON object/);
  const other = buildArticlePrompt({ ...OPTIONS, scenes: "auto", aspect: "16:9", language: "en", credit: false, seconds: 15 });
  expect(other).toContain("from 2 to 3");
  expect(other).toContain("(wide)");
  expect(other).toContain("Language of every text in the video: English");
  expect(other).toContain("No credit scene");
  // The format itself is valid JSON, so an assistant that copies it gives an answer that parses.
  expect(parseArticleAnswer(ARTICLE_FORMAT).ok).toBe(true);
});

test("an answer is read bare, in a fence or among other text", () => {
  const json = JSON.stringify(ANSWER, null, 2);
  for (const raw of [json, "```json\n" + json + "\n```", "Here is the video:\n\n```\n" + json + "\n```\nEnjoy!", "Sure! " + json + " Hope it helps."]) {
    const p = parseArticleAnswer(raw);
    expect(p.ok).toBe(true);
    if (!p.ok) continue;
    expect(p.article.title).toBe("A city plants trees");
    expect(p.article.scenes).toHaveLength(2);
    expect(p.article.scenes[1]).toEqual({ type: "chart", title: "Heat by street", unit: "°C", data: [{ label: "Bare", value: 38 }, { label: "Shaded", value: 32 }] });
    expect(p.article.source).toEqual({ name: "news.example.org", url: "https://news.example.org/story/42" });
  }
  // A brace inside a string does not end the object early.
  const braces = parseArticleAnswer('Text { "title": "Use {braces}", "scenes": [{ "heading": "A } B" }] } more');
  expect(braces.ok && braces.article.scenes[0]).toEqual({ type: "point", heading: "A } B" });
});

test("an answer that is not JSON, or not the format, says what is wrong", () => {
  expect(parseArticleAnswer("")).toEqual({ ok: false, problem: "empty" });
  expect(parseArticleAnswer("I could not do that.")).toEqual({ ok: false, problem: "json" });
  expect(parseArticleAnswer("```json\n{ title: 'x' \n```")).toEqual({ ok: false, problem: "json" });
  expect(parseArticleAnswer('{"title": "x"}')).toEqual({ ok: false, problem: "shape", detail: "scenes" });
  expect(parseArticleAnswer('{"scenes": [{"heading": "a"}]}')).toEqual({ ok: false, problem: "shape", detail: "title" });
  expect(parseArticleAnswer('{"title": "x", "scenes": [{"type": "chart", "title": "c", "data": [{"label": "a", "value": 1}, {"label": "b", "value": "many"}]}]}')).toEqual({ ok: false, problem: "shape", detail: "scenes[0].data[1].value" });
  expect(parseArticleAnswer('{"title": "x", "scenes": [{"type": "video"}]}')).toEqual({ ok: false, problem: "shape", detail: "scenes[0].type" });
  expect(parseArticleAnswer('{"error": "The page needs a login."}')).toEqual({ ok: false, problem: "refused", detail: "The page needs a login." });
});

test("texts are cleaned and cut short, and a source address that is not http(s) is dropped", () => {
  expect(shortText("  **Bold**   words\nhere ", 50)).toBe("Bold words here");
  expect(shortText("one two three four five six", 15)).toBe("one two three…");
  const long = "word ".repeat(40);
  const p = parseArticleAnswer(JSON.stringify({ title: long, scenes: [{ heading: long, text: long }], source: { url: "javascript:alert(1)" } }));
  expect(p.ok).toBe(true);
  if (!p.ok) return;
  expect([...p.article.title].length).toBeLessThanOrEqual(70);
  expect(p.article.title.endsWith("…")).toBe(true);
  expect(p.article.source).toBeUndefined();
});

test("the parts share the length one after another, or each running into the next by an overlap", () => {
  const article = SAMPLE_ARTICLE.en;
  const cut = articleTimes(article, { durationInFrames: 900, credit: true });
  for (let i = 1; i < cut.length; i++) expect(cut[i - 1]!.from + cut[i - 1]!.durationInFrames).toBe(cut[i]!.from);
  const times = articleTimes(article, { durationInFrames: 900, credit: true }, 10);
  expect(times).toHaveLength(article.scenes.length + 2);
  expect(times[0]!.from).toBe(0);
  const last = times.at(-1)!;
  expect(last.from + last.durationInFrames).toBe(900);
  for (let i = 1; i < times.length; i++) expect(times[i - 1]!.from + times[i - 1]!.durationInFrames).toBe(times[i]!.from + 10);
  expect(articleTimes(article, { durationInFrames: 900, credit: false })).toHaveLength(article.scenes.length + 1);
});

test("the Article preset writes a whole composition: a sequence per part, the chart, the credit and the props", () => {
  const p = parseArticleAnswer(JSON.stringify(ANSWER));
  if (!p.ok) throw new Error("the answer should parse");
  const code = articleCode(p.article, { width: 1080, height: 1920, fps: 30, durationInFrames: 900, language: "vi", credit: true, url: OPTIONS.url });
  expect(code).toContain('import { defineComposition, Easing, interpolate, spring } from "@js-stack/reel";');
  expect(code).toContain('import { barChart } from "@js-stack/reel/charts";');
  expect(code).toContain("width: 1080, height: 1920, fps: 30, durationInFrames: 900");
  expect(code.match(/stage\.sequence\(/g)).toHaveLength(4);
  expect(code).toContain('"title": "A city plants trees"');
  expect(code).toContain('text: "Streets run hot"');
  expect(code).toContain('"value":38');
  expect(code).toContain("°C`");
  expect(code).toContain('text: "Nguồn"');
  expect(code).toContain('"url": "news.example.org/story/42"');
  expect(code).not.toContain("Math.random");
  // No two parts at once: they follow one another, and each cut dips through the background, so the
  // last part's texts are gone before the next part's show; no overlap left to excuse.
  const froms = [...code.matchAll(/stage\.sequence\(\{ from: (\d+), durationInFrames: (\d+) \}/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
  for (let i = 1; i < froms.length; i++) expect(froms[i - 1]![0] + froms[i - 1]![1]).toBe(froms[i]![0]);
  expect(code).toContain(`const cuts = ${JSON.stringify(froms.slice(1).map(([from]) => from))};`);
  expect(code).toContain('const dip = stage.cover("#101014");');
  expect(code).not.toContain("allowOverlap");
  // Without the credit: no closing part, no source props; no chart, no chart import.
  const plain = articleCode({ title: "T", scenes: [{ type: "point", heading: "H" }] }, { width: 1920, height: 1080, fps: 30, durationInFrames: 300, language: "en", credit: false });
  expect(plain).not.toContain("credit");
  expect(plain).not.toContain("@js-stack/reel/charts");
  expect(plain).not.toContain("props.source");
  expect(plain.match(/stage\.sequence\(/g)).toHaveLength(2);
});

test("a project's name comes from the title, in plain letters", () => {
  expect(articleProjectName(SAMPLE_ARTICLE.vi)).toBe("article-vi-sao-cac-thanh-pho");
  expect(articleProjectName({ title: "!!!", scenes: [] })).toBe("article");
});
