// The captions measurement: the static studio (`pnpm build:studio:static`) served under /reel-studio/
// as on its host (no headers of its own: the service worker isolates the page), driven in Chrome
// over the DevTools protocol, transcribes the clips of make-clips.mjs with each model through the
// studio's own captions client and worker (`window.__studioCaptions`), downloading the models from
// the hub. It writes results.json and prints the table of RESULTS.md.
//
//   node bench/captions/run.mjs [--setups gpu,cpu,phone] [--models tiny,base,small,turbo] [--clips en,vi,vi-music] [--threads n] [--chrome path]
//
// Setups: `gpu` (WebGPU), `cpu` (WebAssembly with threads), `phone` (WebAssembly on 2 threads and a
// 390x844 touch screen: a rough stand-in for a mid-range phone, not one). The browser's CPU slowdown
// is not used: it did not slow the runtime's WebAssembly threads measurably.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { timingDrift, wordErrorRate } from "../../apps/studio/src/model/captions.ts";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const site = arg("site", here("../../apps/studio/dist-static/"));
const clipsDir = here("out/");
const BASE = "/reel-studio/";
const SETUPS = arg("setups", "gpu,cpu,phone").split(",");
// The runtime's threads on the desktop setups (default: the studio's own choice, half the cores, at most 4).
const THREADS = Number(arg("threads", "0")) || undefined;
const MODELS = arg("models", "tiny,base,small,turbo").split(",");
const CLIPS = arg("clips", "en,vi,vi-music").split(",");
const CHROME = arg("chrome", process.env.REEL_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
const OUT = arg("out", here("results.json"));
if (!existsSync(join(site, "index.html"))) throw new Error("build the static studio first: pnpm build:studio:static");
for (const c of CLIPS) if (!existsSync(join(clipsDir, `${c}.m4a`))) throw new Error("make the clips first: node bench/captions/make-clips.mjs");

// ---- A plain static host ----
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".css": "text/css", ".png": "image/png", ".woff": "font/woff", ".woff2": "font/woff2", ".m4a": "audio/mp4", ".webmanifest": "application/manifest+json" };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (!path.startsWith(BASE) || path.includes("..")) return void res.writeHead(404).end();
  const rel = path.slice(BASE.length);
  let file = rel.startsWith("clips/") ? join(clipsDir, rel.slice(6)) : join(site, rel);
  if (path.endsWith("/")) file = join(file, "index.html");
  if (!existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}${BASE}`;

// ---- Chrome over the protocol (a pipe), with events ----
const profile = mkdtempSync(join(tmpdir(), "reel-captions-"));
const chrome = spawn(
  CHROME,
  ["--headless=new", "--no-first-run", "--no-default-browser-check", "--enable-unsafe-webgpu", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--mute-audio", `--user-data-dir=${profile}`, "--remote-debugging-pipe", "about:blank"],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
);
let nextId = 1;
const calls = new Map();
const handlers = [];
let pending = Buffer.alloc(0);
chrome.stdio[4].on("data", (d) => {
  pending = Buffer.concat([pending, d]);
  for (let end; (end = pending.indexOf(0)) >= 0; ) {
    const msg = JSON.parse(pending.subarray(0, end).toString("utf8"));
    pending = pending.subarray(end + 1);
    if (msg.id !== undefined) {
      const c = calls.get(msg.id);
      calls.delete(msg.id);
      if (msg.error) c?.reject(new Error(`${c.method}: ${msg.error.message}`));
      else c?.resolve(msg.result);
    } else for (const h of handlers) h(msg);
  }
});
const send = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    calls.set(id, { resolve, reject, method });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
await send("Browser.getVersion");

/** Every process of this Chrome, for the memory: the resident size of all of them, in bytes. */
function chromeRss() {
  const out = execFileSync("ps", ["-A", "-o", "pid=,ppid=,rss="], { encoding: "utf8" });
  const rows = out.trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
  const ours = new Set([chrome.pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, ppid] of rows) if (!ours.has(pid) && ours.has(ppid)) (ours.add(pid), (grew = true));
  }
  return rows.filter(([pid]) => ours.has(pid)).reduce((n, [, , rss]) => n + rss * 1024, 0);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function openPage(setup) {
  const { browserContextId } = await send("Target.createBrowserContext", { disposeOnDetach: true });
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const logs = [];
  handlers.push((m) => {
    if (m.sessionId === sessionId && m.method === "Runtime.exceptionThrown") logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") logs.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
  });
  await send("Runtime.enable", {}, sessionId);
  await send("Page.enable", {}, sessionId);
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  if (setup === "phone") {
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }, sessionId);
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
  }
  await send("Page.navigate", { url }, sessionId);
  for (let i = 0; i < 600; i++) {
    if (await evaluate("!!globalThis.__studioCaptions && crossOriginIsolated").catch(() => false)) break;
    await wait(100);
  }
  if (!(await evaluate("crossOriginIsolated"))) throw new Error("the page is not cross-origin isolated");
  return { evaluate, logs, close: () => send("Target.closeTarget", { targetId }) };
}

/** One transcription in the page; returns the words and the run's timings. */
async function transcribe(page, { model, clip, device, fresh, threads, i }) {
  const expression = `(async () => {
    const c = await __studioCaptions();
    ${fresh ? "c.captionsWorker(true);" : ""}
    const bytes = await (await fetch(${JSON.stringify(`${url}clips/${clip}.m4a`)})).arrayBuffer();
    const t0 = performance.now();
    const audio = await c.decodeAudio(bytes);
    const decode = performance.now() - t0;
    const info = await c.deviceInfo();
    const r = await c.transcribe(audio, { model: ${JSON.stringify(model)}, language: "auto", info, device: ${JSON.stringify(device)}${threads ? `, threads: ${threads}` : ""} });
    // The page's and its workers' memory (JavaScript and WebAssembly), with the model loaded.
    const memory = ${i === 0} && performance.measureUserAgentSpecificMemory ? await Promise.race([performance.measureUserAgentSpecificMemory().then((m) => m.bytes), new Promise((r) => setTimeout(() => r(null), 60000))]) : null;
    return { ...r, decode, info, memory };
  })()`;
  return page.evaluate(expression);
}

const results = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { machine: "", chrome: "", runs: [] };
results.machine = `${execFileSync("sysctl", ["-n", "machdep.cpu.brand_string"], { encoding: "utf8" }).trim()}, ${execFileSync("sysctl", ["-n", "hw.ncpu"], { encoding: "utf8" }).trim()} cores, ${Math.round(Number(execFileSync("sysctl", ["-n", "hw.memsize"], { encoding: "utf8" })) / 2 ** 30)} GB`;
results.chrome = (await send("Browser.getVersion")).product;
/** The results with one run on each line, so a change shows as the runs it changed. */
const save = () => {
  const { runs, ...rest } = results;
  const head = JSON.stringify(rest, null, 1).slice(0, -2);
  writeFileSync(OUT, `${head},\n "runs": [\n${runs.map((r) => `  ${JSON.stringify(r)}`).join(",\n")}\n ]\n}\n`);
};
const refs = Object.fromEntries(CLIPS.map((c) => [c, JSON.parse(readFileSync(join(clipsDir, `${c}.ref.json`), "utf8"))]));

for (const setup of SETUPS) {
  const device = setup === "gpu" ? "webgpu" : "wasm";
  for (const model of MODELS) {
    const page = await openPage(setup);
    if (setup === "gpu" && !(await page.evaluate("(async () => !!(await navigator.gpu?.requestAdapter()))()"))) throw new Error("no WebGPU adapter in this Chrome");
    await page.evaluate("(async () => (await __studioCaptions()).deleteModels())()");
    await wait(500);
    const base = chromeRss();
    for (const [i, clip] of CLIPS.entries()) {
      let peak = base;
      const timer = setInterval(() => (peak = Math.max(peak, chromeRss())), 250);
      const started = Date.now();
      let r;
      try {
        r = await transcribe(page, { model, clip, device, fresh: i === 0, i, threads: setup === "phone" ? 2 : THREADS });
      } catch (e) {
        clearInterval(timer);
        console.log(`${setup} ${model} ${clip}: FAILED ${e.message}`);
        results.runs = results.runs.filter((x) => !(x.setup === setup && x.model === model && x.clip === clip));
        results.runs.push({ setup, model, clip, error: e.message, logs: page.logs.slice(-5) });
        continue;
      }
      clearInterval(timer);
      const ref = refs[clip];
      const text = r.words.map((w) => w.text).join(" ");
      const drift = timingDrift(ref.words, r.words);
      const t = r.timings;
      const run = {
        setup,
        model,
        clip,
        seconds: ref.seconds,
        language: r.language,
        device: t.device,
        threads: t.threads,
        firstRun: i === 0,
        downloadedMB: +(t.downloaded / 1e6).toFixed(1),
        loadS: +(t.load / 1000).toFixed(2),
        vadS: +(t.vad / 1000).toFixed(2),
        languageS: +(t.language / 1000).toFixed(2),
        transcribeS: +(t.transcribe / 1000).toFixed(2),
        rtf: +((t.vad + t.language + t.transcribe) / 1000 / ref.seconds).toFixed(3),
        wer: +wordErrorRate(ref.text, text).toFixed(3),
        driftMs: Math.round(drift.mean),
        driftP90Ms: Math.round(drift.p90),
        paired: drift.paired,
        refWords: ref.words.length,
        peakMB: Math.round((peak - base) / 1e6),
        heapMB: r.memory == null ? null : Math.round(r.memory / 1e6),
        wallS: +((Date.now() - started) / 1000).toFixed(1),
        text,
        spans: r.spans.map((x) => [+x.start.toFixed(2), +x.end.toFixed(2)]),
        words: r.words.map((w) => [w.text, +w.start.toFixed(2), +w.end.toFixed(2)]),
      };
      results.runs = results.runs.filter((x) => !(x.setup === setup && x.model === model && x.clip === clip));
      results.runs.push(run);
      save();
      console.log(`${setup} ${model} ${clip} [${run.device}, ${run.language}]: load ${run.loadS} s (${run.downloadedMB} MB), transcribe ${run.transcribeS} s, rtf ${run.rtf}, WER ${(run.wer * 100).toFixed(1)}%, drift ${run.driftMs} ms (p90 ${run.driftP90Ms}), +${run.peakMB} MB`);
    }
    // A load from the cache: a new worker, the models already kept.
    const cached = await page.evaluate(`(async () => {
      const c = await __studioCaptions();
      c.captionsWorker(true);
      const info = await c.deviceInfo();
      const r = await c.transcribe(new Float32Array(16000), { model: ${JSON.stringify(model)}, language: "en", info, device: ${JSON.stringify(device)}${setup === "phone" ? ", threads: 2" : ""} });
      return r.timings.load;
    })()`).catch((e) => NaN);
    results.cached = { ...(results.cached ?? {}), [`${setup}/${model}`]: +(cached / 1000).toFixed(2) };
    save();
    console.log(`${setup} ${model}: load from the cache ${(cached / 1000).toFixed(2)} s`);
    await page.evaluate("(async () => { const c = await __studioCaptions(); c.stopCaptions(); await c.deleteModels(); })()");
    await page.close();
  }
}

chrome.kill();
await new Promise((r) => (chrome.exitCode !== null ? r() : chrome.once("exit", r)));
server.close();
rmSync(profile, { recursive: true, force: true });
