// The studio's side of captions: the sound of a file decoded to mono 16 kHz, the device's GPU, the
// models kept in the browser (their size, keeping them, deleting them), whether the connection is
// metered, and the worker that does the recognition (`recognizer.ts`, made on the first run: nothing of
// the model library is loaded before).
import { CAPTION_MODELS, captionDevice, VAD_MODEL, type CaptionDeviceInfo, type CaptionLanguage, type CaptionModelId, type CaptionWord, type Span } from "../../model/captions.ts";
import type { CaptionsPhase, CaptionsReply, CaptionsRequest, CaptionsTimings } from "./protocol.ts";

/** The cache the model library keeps the models in (its `cacheKey`). */
export const MODEL_CACHE = "transformers-cache";
const RATE = 16000;

/** The sound of a file (any the browser can decode: MP4, WebM, MP3, WAV, ...) as mono samples at 16 kHz. */
export async function decodeAudio(data: Blob | ArrayBuffer): Promise<Float32Array> {
  const bytes = data instanceof Blob ? await data.arrayBuffer() : data;
  // An offline context at 16 kHz decodes and resamples in one step; its channels are then averaged.
  const ctx = new OfflineAudioContext(1, 1, RATE);
  const buffer = await ctx.decodeAudioData(bytes);
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const ch = buffer.getChannelData(c);
    for (let i = 0; i < ch.length; i++) out[i] += ch[i] / buffer.numberOfChannels;
  }
  return out;
}

/** The GPU and screen of this device: what picks the default model and where it runs. */
export async function deviceInfo(): Promise<CaptionDeviceInfo> {
  const mobile = typeof matchMedia === "function" && (matchMedia("(pointer: coarse)").matches || matchMedia("(max-width: 600px)").matches);
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
  if (!gpu) return { webgpu: false, f16: false, mobile };
  try {
    const adapter = await gpu.requestAdapter();
    return { webgpu: !!adapter, f16: !!adapter?.features.has("shader-f16"), mobile };
  } catch {
    return { webgpu: false, f16: false, mobile };
  }
}

/** The connection says data costs (Save-Data, or a cellular network): ask before a large download. */
export function meteredConnection(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } }).connection;
  return !!c && (c.saveData === true || c.type === "cellular");
}

/** The models already in the browser's cache, by id (the hub repository of each is in its keys). */
export async function cachedModels(): Promise<{ ids: Set<CaptionModelId>; bytes: number }> {
  const ids = new Set<CaptionModelId>();
  if (typeof caches === "undefined" || !(await caches.has(MODEL_CACHE))) return { ids, bytes: 0 };
  const cache = await caches.open(MODEL_CACHE);
  const keys = (await cache.keys()).map((r) => r.url);
  for (const m of CAPTION_MODELS) if (keys.some((k) => k.includes(`/${m.repo}/`) && /\.onnx/.test(k))) ids.add(m.id);
  // The cache's share of the site's storage: the estimate covers every store of the site.
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  const usage = (estimate as { usageDetails?: { caches?: number } } | undefined)?.usageDetails?.caches ?? estimate?.usage ?? 0;
  return { ids, bytes: usage };
}

/** Deletes every model the studio downloaded (and the detector). */
export async function deleteModels(): Promise<void> {
  if (typeof caches !== "undefined") await caches.delete(MODEL_CACHE);
}

/** Asks the browser to keep the site's storage (the models) when space runs low. */
export async function keepModels(): Promise<boolean> {
  return (await navigator.storage?.persist?.().catch(() => false)) ?? false;
}

/** What a run tells while it works. */
export interface CaptionsProgress {
  phase: CaptionsPhase;
  /** Bytes loaded of the models (download or cache), and of how many. */
  loaded?: number;
  total?: number;
  /** Steps done of the phase (windows read). */
  done?: number;
  steps?: number;
}

export interface CaptionsResult {
  words: CaptionWord[];
  language: string;
  spans: Span[];
  timings: CaptionsTimings;
}

export interface TranscribeOptions {
  model: CaptionModelId;
  language: CaptionLanguage;
  info: CaptionDeviceInfo;
  /** Run on the CPU even with a GPU (measurements). */
  device?: "webgpu" | "wasm";
  noVad?: boolean;
  /** Threads of the CPU runtime, for a new worker (measurements). */
  threads?: number;
  onProgress?: (p: CaptionsProgress) => void;
  signal?: AbortSignal;
}

let worker: Worker | null = null;
let nextId = 1;

/** The worker, made once; `fresh` makes a new one (a measurement of a first load). */
export function captionsWorker(fresh = false): Worker {
  if (fresh) {
    worker?.terminate();
    worker = null;
  }
  worker ??= new Worker(new URL("./recognizer.ts", import.meta.url), { type: "module", name: "captions" });
  return worker;
}

/** Ends the worker and frees the model's memory. */
export function stopCaptions(): void {
  worker?.terminate();
  worker = null;
}

/** Recognizes the words of decoded sound (mono 16 kHz) with a model; a cancel ends the worker. */
export function transcribe(audio: Float32Array, o: TranscribeOptions): Promise<CaptionsResult> {
  const model = CAPTION_MODELS.find((m) => m.id === o.model) ?? CAPTION_MODELS[1];
  const device = o.device ?? captionDevice(model.id, o.info);
  const w = captionsWorker();
  const id = nextId++;
  return new Promise<CaptionsResult>((resolve, reject) => {
    const stop = () => {
      w.removeEventListener("message", onMessage);
      w.removeEventListener("error", onError);
      o.signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      stop();
      stopCaptions();
      reject(new DOMException("cancelled", "AbortError"));
    };
    const onError = (e: ErrorEvent) => {
      stop();
      stopCaptions();
      reject(new Error(e.message || "the captions worker failed"));
    };
    const onMessage = (e: MessageEvent<CaptionsReply>) => {
      const m = e.data;
      if (m.id !== id) return;
      if (m.type === "progress") o.onProgress?.({ phase: "download", loaded: m.loaded, total: m.total });
      else if (m.type === "phase") o.onProgress?.({ phase: m.phase, done: m.done, steps: m.total });
      else if (m.type === "error") {
        stop();
        reject(new Error(m.message));
      } else if (m.type === "result") {
        stop();
        resolve({ words: m.words, language: m.language, spans: m.spans, timings: m.timings });
      }
    };
    w.addEventListener("message", onMessage);
    w.addEventListener("error", onError);
    o.signal?.addEventListener("abort", onAbort, { once: true });
    const copy = audio.slice();
    const req: CaptionsRequest = { type: "run", id, audio: copy, repo: model.repo, device, dtypes: model.dtypes[device], language: o.language, noVad: o.noVad, threads: o.threads };
    w.postMessage(req, [copy.buffer]);
  });
}

/** The bytes a model downloads the first time on a device, with the detector. */
export const downloadBytes = (id: CaptionModelId, info: CaptionDeviceInfo): number => {
  const model = CAPTION_MODELS.find((m) => m.id === id) ?? CAPTION_MODELS[1];
  return model.bytes[captionDevice(model.id, info)] + VAD_MODEL.bytes;
};
