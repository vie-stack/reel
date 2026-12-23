// The messages between the studio and the captions worker (`recognizer.ts`). The worker gets the sound
// already decoded (mono, 16 kHz) and answers with progress and the words it heard.
import type { CaptionDevice, CaptionDtypes, CaptionLanguage, CaptionWord, Span } from "../../model/captions.ts";

/** What the studio asks. `audio` is transferred. */
export interface CaptionsRequest {
  type: "run";
  id: number;
  audio: Float32Array;
  repo: string;
  device: CaptionDevice;
  dtypes: CaptionDtypes;
  language: CaptionLanguage;
  /** Skip the voice detector and read the whole file (measurements only). */
  noVad?: boolean;
  /** Threads of the CPU runtime (a measurement of a phone); read when the worker's first model loads. */
  threads?: number;
}

/** The phases of a run, in order. */
export type CaptionsPhase = "runtime" | "download" | "load" | "vad" | "language" | "transcribe";

/** How long each phase took, in milliseconds, and what the run found. */
export interface CaptionsTimings {
  download: number;
  load: number;
  vad: number;
  language: number;
  transcribe: number;
  /** Bytes fetched from the network for the models (0 when they came from the cache). */
  downloaded: number;
  /** Seconds of speech the detector found, of `seconds` in the file. */
  speech: number;
  seconds: number;
  /** The windows the recognizer read. */
  windows: number;
  /** Where the recognizer ran in the end (the GPU can fail to start and fall back). */
  device: CaptionDevice;
  threads: number;
}

export type CaptionsReply =
  | { type: "phase"; id: number; phase: CaptionsPhase; done?: number; total?: number }
  | { type: "progress"; id: number; loaded: number; total: number }
  | { type: "result"; id: number; words: CaptionWord[]; language: string; spans: Span[]; timings: CaptionsTimings }
  | { type: "error"; id: number; message: string };
