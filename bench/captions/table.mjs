// Prints the tables of RESULTS.md from results.json (written by run.mjs).
//
//   node bench/captions/table.mjs [results.json]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = process.argv[2] ?? fileURLToPath(new URL("results.json", import.meta.url));
const r = JSON.parse(readFileSync(file, "utf8"));
const SETUPS = { gpu: "Desktop, WebGPU", cpu: "Desktop, WebAssembly", phone: "Phone-sized stand-in, WebAssembly on 2 threads" };
const MODELS = ["tiny", "base", "small", "turbo"];
const NAMES = { tiny: "tiny", base: "base", small: "small", turbo: "large-v3-turbo" };
const CLIPS = ["en", "vi", "vi-music"];
const pct = (x) => `${(x * 100).toFixed(1)}%`;

console.log(`Machine: ${r.machine}; ${r.chrome}.\n`);
for (const [setup, title] of Object.entries(SETUPS)) {
  const runs = r.runs.filter((x) => x.setup === setup);
  if (!runs.length) continue;
  console.log(`### ${title}\n`);
  console.log("| Model | First load (download) | Load from cache | Speed (× real time) en / vi / vi+music | WER en / vi / vi+music | Word start drift, mean (p90) | Chrome memory growth |");
  console.log("| --- | --- | --- | --- | --- | --- | --- |");
  for (const model of MODELS) {
    const by = Object.fromEntries(CLIPS.map((c) => [c, runs.find((x) => x.model === model && x.clip === c)]));
    if (!Object.values(by).some(Boolean)) continue;
    if (Object.values(by).some((x) => x?.error)) {
      console.log(`| ${NAMES[model]} | failed: ${Object.values(by).find((x) => x?.error).error.slice(0, 80)} | | | | | |`);
      continue;
    }
    const first = by.en ?? Object.values(by).find(Boolean);
    const speed = CLIPS.map((c) => (by[c] ? `${(1 / by[c].rtf).toFixed(1)}×` : "–")).join(" / ");
    const wer = CLIPS.map((c) => (by[c] ? pct(by[c].wer) : "–")).join(" / ");
    const done = CLIPS.map((c) => by[c]).filter(Boolean);
    const drift = `${Math.round(done.reduce((n, x) => n + x.driftMs, 0) / done.length)} ms (${Math.max(...done.map((x) => x.driftP90Ms))} ms)`;
    const mem = `${(Math.max(...done.map((x) => x.peakMB)) / 1000).toFixed(1)} GB`;
    const cached = r.cached?.[`${setup}/${model}`];
    const device = first.device === "webgpu" ? "" : setup === "gpu" ? " (fell back to the CPU)" : "";
    console.log(`| ${NAMES[model]}${device} | ${first.loadS.toFixed(1)} s (${first.downloadedMB} MB) | ${cached == null || Number.isNaN(cached) ? "–" : `${cached.toFixed(1)} s`} | ${speed} | ${wer} | ${drift} | ${mem} |`);
  }
  console.log("");
}
const langs = r.runs.filter((x) => x.language && x.clip !== "en" && x.language !== "vi");
console.log(langs.length ? `Language detected wrong: ${langs.map((x) => `${x.setup}/${x.model}/${x.clip} → ${x.language}`).join(", ")}` : "The language was detected right in every run (English for en, Vietnamese for vi and vi-music).");
