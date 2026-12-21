// Pure helpers for the New Project / Import Code dialog: presets, validation matching the
// backend rules, filename-to-project-name derivation, and request building.
import type { CreateCompositionRequest, ProjectTemplate } from "../api/types.ts";
import { articleCode, SAMPLE_ARTICLE, type ArticleLanguage } from "./article.ts";

export type ResolutionPreset = "16:9" | "9:16" | "1:1" | "custom";

export const RESOLUTION_PRESETS: Record<Exclude<ResolutionPreset, "custom">, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
};

export const FPS_OPTIONS = [24, 30, 60] as const;

const RESERVED = new Set(["node_modules", "out", ".reel", ".git", "public", "dist", ".stack"]);
const SEGMENT = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** Which preset `width` × `height` matches, or `"custom"`. */
export function presetOf(width: number, height: number): ResolutionPreset {
  for (const [key, dims] of Object.entries(RESOLUTION_PRESETS) as [Exclude<ResolutionPreset, "custom">, { width: number; height: number }][]) {
    if (dims.width === width && dims.height === height) return key;
  }
  return "custom";
}

export type NameProblem = "empty" | "path" | "reserved" | "depth" | "chars" | "long" | null;

/** Checks a project folder name / relative path before sending it to the server. */
export function validateProjectName(raw: string): NameProblem {
  const trimmed = raw.trim();
  if (!trimmed) return "empty";
  if (trimmed.length > 120) return "long";
  if (trimmed.includes("\\") || trimmed.startsWith("/") || /^[a-zA-Z]:/.test(trimmed)) return "path";
  const segments = trimmed.split("/");
  if (segments.includes("..")) return "path";
  if (segments.length > 3) return "depth";
  for (const seg of segments) {
    if (!seg || seg === "." || seg.startsWith(".")) return "chars";
    if (RESERVED.has(seg.toLowerCase())) return "reserved";
    if (!SEGMENT.test(seg)) return "chars";
  }
  return null;
}

export type DimensionProblem = "range" | "odd" | null;

/** Checks video width and height (even integers within H.264/Studio bounds). */
export function validateDimensions(width: number, height: number): DimensionProblem {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 64 || width > 7680 || height < 64 || height > 4320) return "range";
  if (width % 2 !== 0 || height % 2 !== 0) return "odd";
  return null;
}

export const isValidHex = (value: string): boolean => HEX_COLOR.test(value.trim());

/** Derives a safe project folder name from an uploaded `.ts`/`.tsx` filename. */
export function stemFromFileName(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
  const clean = base
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
  return clean && !RESERVED.has(clean) ? clean : "imported-scene";
}

export interface NewProjectDraft {
  mode: "template" | "code";
  name: string;
  /** A server template, or the Article preset filled with its sample (made here, sent as code). */
  template: NewTemplate;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  background: string;
  code: string;
  fileName?: string;
  /** The language of the Article preset's sample. Default English. */
  language?: ArticleLanguage;
}

export type NewTemplate = Exclude<ProjectTemplate, "code"> | "article";

/** Turns the dialog's fields into the payload `POST /api/compositions` expects. */
export function buildCreateRequest(draft: NewProjectDraft): CreateCompositionRequest {
  const name = draft.name.trim();
  if (draft.mode === "code") {
    return {
      name,
      template: "code",
      code: draft.code,
      ...(draft.fileName ? { fileName: draft.fileName } : {}),
    };
  }
  if (draft.template === "article") {
    const language = draft.language ?? "en";
    const sample = SAMPLE_ARTICLE[language];
    const video = { width: Math.round(draft.width), height: Math.round(draft.height), fps: Math.round(draft.fps), durationInFrames: Math.max(1, Math.round(draft.durationInFrames)), background: draft.background.trim(), language, credit: true };
    return { name, template: "code", code: articleCode(sample, video), fileName: "scene.ts" };
  }
  return {
    name,
    template: draft.template,
    width: Math.round(draft.width),
    height: Math.round(draft.height),
    fps: Math.round(draft.fps),
    durationInFrames: Math.max(1, Math.round(draft.durationInFrames)),
    background: draft.background.trim(),
  };
}
