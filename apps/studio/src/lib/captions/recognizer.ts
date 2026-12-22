// The captions worker: speech to words, all in the browser. It runs the voice detector (Silero VAD)
// over the sound to find the stretches of speech, tells the language when asked to, and reads each
// window of speech with a Whisper model (word times from its cross-attentions), through the model
// library (transformers.js on ONNX Runtime Web): on the GPU with WebGPU, else on the CPU in
// WebAssembly with threads (the page is cross-origin isolated). The models come from the model hub
// the first time and from the browser's cache (Cache Storage, `transformers-cache`) after; the
// runtime's own WebAssembly is a file of the build. Nothing leaves the device but those downloads.
import { AutoModel, env, pipeline, Tensor, type AutomaticSpeechRecognitionPipeline, type PreTrainedModel } from "@huggingface/transformers";
import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import ortMjs from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url";
import { speechSpans, speechWindows, VAD_MODEL, wordsFromChunks, type CaptionDevice, type CaptionWord, type Span } from "../../model/captions.ts";
import type { CaptionsPhase, CaptionsReply, CaptionsRequest, CaptionsTimings } from "./protocol.ts";

const RATE = 16000;
/** The detector reads 512 samples (32 ms) at a time at 16 kHz. */
const VAD_WINDOW = 512;

const post = (reply: CaptionsReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(reply, transfer);

// The runtime from the build (same origin: no other host is asked for code), models from the hub only.
env.allowLocalModels = false;
env.backends.onnx.wasm!.wasmPaths = { wasm: ortWasm, mjs: ortMjs };
// Half the cores, at most 4: on an 8-core laptop 4 threads read about 20% faster than 7, since the
// runtime's parallel steps wait for the slowest thread and the slower cores join beyond 4.
env.backends.onnx.wasm!.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, Math.ceil((navigator.hardwareConcurrency || 4) / 2))) : 1;

/** Bytes fetched from the network during this run (the cache answers without a fetch). */
let fetched = 0;
const baseFetch = env.fetch;
env.fetch = async (input: string | URL, init?: RequestInit) => {
  const res = await baseFetch(input, init);
  if ((init?.method ?? "GET") === "GET" && res.status === 200) fetched += Number(res.headers.get("content-length")) || 0;
  return res;
};

let recognizer: { key: string; pipe: AutomaticSpeechRecognitionPipeline; device: CaptionDevice } | null = null;
let vad: PreTrainedModel | null = null;

async function loadRecognizer(req: CaptionsRequest, progress: (file: string, loaded: number, total: number) => void): Promise<{ pipe: AutomaticSpeechRecognitionPipeline; device: CaptionDevice }> {
  const key = `${req.repo}|${req.device}|${req.dtypes.encoder_model}|${req.dtypes.decoder_model_merged}`;
  if (recognizer?.key === key) return recognizer;
  await recognizer?.pipe.dispose();
  recognizer = null;
  const load = (device: CaptionDevice) =>
    pipeline("automatic-speech-recognition", req.repo, {
      device,
      dtype: { ...req.dtypes } as Record<string, "fp32">,
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status === "progress" && p.file) progress(`${req.repo}/${p.file}`, p.loaded ?? 0, p.total ?? 0);
      },
    }) as Promise<AutomaticSpeechRecognitionPipeline>;
  let device = req.device;
  let pipe: AutomaticSpeechRecognitionPipeline;
  try {
    pipe = await load(device);
  } catch (e) {
    // A GPU that cannot start (no adapter, out of memory) falls back to the CPU.
    if (device !== "webgpu") throw e;
    device = "wasm";
    pipe = await load(device);
  }
  recognizer = { key, pipe, device };
  return recognizer;
}

async function loadVad(progress: (file: string, loaded: number, total: number) => void): Promise<PreTrainedModel> {
  vad ??= await AutoModel.from_pretrained(VAD_MODEL.repo, {
    config: { model_type: "custom" } as never,
    dtype: "fp32",
    device: "wasm",
    progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status === "progress" && p.file) progress(`${VAD_MODEL.repo}/${p.file}`, p.loaded ?? 0, p.total ?? 0);
    },
  });
  return vad;
}

/** The detector's speech probability for every 32 ms of the sound. */
async function speechProbabilities(model: PreTrainedModel, audio: Float32Array, onStep: (done: number, total: number) => void): Promise<Float32Array> {
  const count = Math.floor(audio.length / VAD_WINDOW);
  const probs = new Float32Array(count);
  const sr = new Tensor("int64", [BigInt(RATE)], []);
  let state = new Tensor("float32", new Float32Array(2 * 1 * 128), [2, 1, 128]);
  for (let i = 0; i < count; i++) {
    const input = new Tensor("float32", audio.subarray(i * VAD_WINDOW, (i + 1) * VAD_WINDOW), [1, VAD_WINDOW]);
    const out = (await model({ input, sr, state })) as { output: Tensor; stateN: Tensor };
    probs[i] = (out.output.data as Float32Array)[0];
    state = out.stateN;
    if (i % 200 === 0) onStep(i, count);
  }
  return probs;
}

/** The language Whisper hears in `audio` (a window of at most 30 s): its most likely language token. */
async function detectLanguage(pipe: AutomaticSpeechRecognitionPipeline, audio: Float32Array): Promise<string> {
  const { input_features } = (await pipe.processor(audio)) as { input_features: Tensor };
  const config = pipe.model.generation_config as unknown as { decoder_start_token_id: number; lang_to_id: Record<string, number> };
  const decoder_input_ids = new Tensor("int64", [BigInt(config.decoder_start_token_id)], [1, 1]);
  const { logits } = (await pipe.model({ input_features, decoder_input_ids })) as { logits: Tensor };
  const scores = logits.data as Float32Array;
  let best = "en";
  let top = -Infinity;
  for (const [token, id] of Object.entries(config.lang_to_id)) {
    if (scores[id] > top) {
      top = scores[id];
      best = token.slice(2, -2);
    }
  }
  return best;
}

async function run(req: CaptionsRequest): Promise<void> {
  if (req.threads && !recognizer && !vad) env.backends.onnx.wasm!.numThreads = req.threads;
  const phase = (p: CaptionsPhase, done?: number, total?: number) => post({ type: "phase", id: req.id, phase: p, done, total });
  const files = new Map<string, { loaded: number; total: number }>();
  const progress = (file: string, loaded: number, total: number) => {
    files.set(file, { loaded, total });
    let l = 0;
    let t = 0;
    for (const f of files.values()) {
      l += f.loaded;
      t += f.total;
    }
    post({ type: "progress", id: req.id, loaded: l, total: t });
  };
  const audio = req.audio;
  const seconds = audio.length / RATE;
  const timings: CaptionsTimings = { download: 0, load: 0, vad: 0, language: 0, transcribe: 0, downloaded: 0, speech: 0, seconds, windows: 0, device: req.device, threads: env.backends.onnx.wasm!.numThreads ?? 1 };
  fetched = 0;

  // Loading: the downloads (or cache reads) and the sessions made from them.
  phase("download");
  let t0 = performance.now();
  const model = req.noVad ? null : await loadVad(progress);
  const { pipe, device } = await loadRecognizer(req, progress);
  timings.device = device;
  timings.load = performance.now() - t0;
  timings.downloaded = fetched;

  // The stretches of speech, joined into windows of at most 28 s.
  let spans: Span[] = [{ start: 0, end: seconds }];
  if (model) {
    phase("vad");
    t0 = performance.now();
    const probs = await speechProbabilities(model, audio, (done, total) => phase("vad", done, total));
    spans = speechSpans(probs, VAD_WINDOW / RATE, { duration: seconds });
    timings.vad = performance.now() - t0;
  }
  timings.speech = spans.reduce((n, s) => n + s.end - s.start, 0);
  const windows = speechWindows(spans);
  timings.windows = windows.length;
  /** A window's samples, silent between its stretches (music or noise there would be read as words). */
  const samples = (w: (typeof windows)[number]) => {
    const a = Math.floor(w.start * RATE);
    const out = audio.slice(a, Math.ceil(w.end * RATE));
    let at = w.start;
    for (const s of [...w.spans, { start: w.end, end: w.end }]) {
      out.fill(0, Math.max(0, Math.floor(at * RATE) - a), Math.max(0, Math.floor(s.start * RATE) - a));
      at = s.end;
    }
    return out;
  };

  let language: string = req.language;
  if (language === "auto" && windows.length) {
    phase("language");
    t0 = performance.now();
    language = await detectLanguage(pipe, samples(windows[0]));
    timings.language = performance.now() - t0;
  }

  phase("transcribe", 0, windows.length);
  t0 = performance.now();
  const words: CaptionWord[] = [];
  for (const [i, w] of windows.entries()) {
    const out = (await pipe(samples(w), { return_timestamps: "word", language: language === "auto" ? "en" : language, task: "transcribe" })) as {
      chunks?: { text: string; timestamp: [number, number | null] }[];
    };
    words.push(...wordsFromChunks(out.chunks ?? [], w.start, w.end));
    phase("transcribe", i + 1, windows.length);
  }
  timings.transcribe = performance.now() - t0;
  post({ type: "result", id: req.id, words, language, spans, timings });
}

self.addEventListener("message", (e: MessageEvent<CaptionsRequest>) => {
  const req = e.data;
  if (req?.type !== "run") return;
  run(req).catch((err: unknown) => post({ type: "error", id: req.id, message: err instanceof Error ? err.message : String(err) }));
});
