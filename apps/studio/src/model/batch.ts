// The Batch dialog's model: a table of rows (CSV or JSON) made into one video per row through the
// composition's input props. The reading, matching, checking, naming and running are the CLI's
// (`packages/reel/src/shared/batch.ts`, as `reel render --data`); this adds what the studio keeps
// between visits, which rows a resumed batch skips, and where the files go. Loaded with the dialog
// only: nothing here is in the studio's first load.
import {
  autoMap,
  batchFields,
  BATCH_FORMATS,
  createBatch,
  defaultPattern,
  fileNames,
  formatOfName,
  parseTable,
  rowInputs,
  TableError,
  unknownPlaceholders,
  type BatchField,
  type BatchFormat,
  type BatchRunner,
  type Cell,
  type Mapping,
  type RowInputs,
  type RowProblem,
  type RowState,
  type Table,
} from "../../../../packages/reel/src/shared/batch.ts";
import type { ExportKind, StudioConfig } from "../api/types.ts";

export { autoMap, batchFields, BATCH_FORMATS, createBatch, defaultPattern, fileNames, formatOfName, parseTable, TableError };
export type { BatchField, BatchFormat, BatchRunner, Cell, Mapping, RowInputs, RowProblem, RowState, Table };
export { batchProgress, checkImages, cellValue, describeProblem, MAX_ROWS } from "../../../../packages/reel/src/shared/batch.ts";

/**
 * Where the files go: a zip that downloads (the browser), a folder the person picks (the browser,
 * where the File System Access API is), or the project's `out/batch/` (the local studio, whose
 * server writes them).
 */
export type BatchTarget = "zip" | "folder" | "project";

/** What a composition's batch keeps between visits (local storage). */
export interface BatchSettings {
  /** Where the data came from: a file's name, an address, or "" for pasted text. */
  source: string;
  /** The data itself, when it is small enough to keep (see `KEEP_TEXT`). */
  text: string;
  mapping: Mapping;
  pattern: string;
  format: BatchFormat;
  target: BatchTarget;
  /** Rows written where they stay (a folder, the project), by number from 0: a resumed batch skips them. */
  done: number[];
}

/** The most characters of data kept for the next visit; a larger table is loaded again. */
export const KEEP_TEXT = 1_000_000;

export const settingsKey = (composition: string): string => `reel-studio.batch.${composition}`;

const isFormat = (v: unknown): v is BatchFormat => typeof v === "string" && (BATCH_FORMATS as readonly string[]).includes(v);
const isTarget = (v: unknown): v is BatchTarget => v === "zip" || v === "folder" || v === "project";

/** The settings kept under `settingsKey`, or null when there are none or they do not read. */
export function readSettings(raw: string | null): BatchSettings | null {
  if (!raw) return null;
  let v: Partial<BatchSettings>;
  try {
    v = JSON.parse(raw) as Partial<BatchSettings>;
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || typeof v.text !== "string" || typeof v.pattern !== "string" || !isFormat(v.format) || !isTarget(v.target)) return null;
  const mapping: Mapping = {};
  for (const [k, c] of Object.entries(v.mapping ?? {})) if (typeof c === "string" || c === null) mapping[k] = c;
  const done = Array.isArray(v.done) ? v.done.filter((n): n is number => Number.isInteger(n) && n >= 0) : [];
  return { source: typeof v.source === "string" ? v.source : "", text: v.text, mapping, pattern: v.pattern, format: v.format, target: v.target, done };
}

/** The settings as they are kept: data over `KEEP_TEXT` is left out (it is loaded again). */
export function writeSettings(s: BatchSettings): string {
  return JSON.stringify(s.text.length > KEEP_TEXT ? { ...s, text: "" } : s);
}

/** A composition's fields (its input props), from what the player reports. */
export const fieldsOf = (config: StudioConfig | null): BatchField[] => batchFields(config?.props, config?.schema);

/** A mapping kept from an earlier visit, for the columns and fields there are now: names that went away are matched again. */
export function keepMapping(saved: Mapping, fields: readonly BatchField[], columns: readonly string[]): Mapping {
  const auto = autoMap(fields, columns);
  const out: Mapping = {};
  for (const f of fields) {
    const was = saved[f.name];
    out[f.name] = was === null ? null : was !== undefined && columns.includes(was) ? was : (auto[f.name] ?? null);
  }
  return out;
}

/** Everything the dialog shows of a table: each row's props and problems, the file names, the rows with errors. */
export interface BatchView {
  inputs: RowInputs[];
  /** Every problem, by row: the table's and the images' (`extra`). */
  problems: RowProblem[];
  names: string[];
  /** Rows with an error: they are not rendered. */
  invalid: Set<number>;
  /** `{names}` of the pattern that are neither a field, a column nor `{n}`. */
  unknown: string[];
}

export function batchView(table: Table, fields: readonly BatchField[], mapping: Mapping, pattern: string, format: BatchFormat, extra: readonly RowProblem[] = []): BatchView {
  const inputs = table.rows.map((row, i) => rowInputs(row, i, fields, mapping));
  const problems = [...inputs.flatMap((r) => r.problems), ...extra].toSorted((a, b) => a.row - b.row);
  return {
    inputs,
    problems,
    names: fileNames(pattern, table, inputs, fields, format),
    invalid: new Set(problems.filter((p) => p.severity === "error").map((p) => p.row)),
    unknown: unknownPlaceholders(pattern, fields, table.columns),
  };
}

/**
 * The rows' states before a run: rows with errors are `invalid`, rows written before (`done`, kept
 * from a batch that stopped) stay done, and the others wait. A row's running state is kept.
 */
export function startStates(count: number, invalid: ReadonlySet<number>, done: Iterable<number>, previous: readonly RowState[] = []): RowState[] {
  const finished = new Set(done);
  return Array.from({ length: count }, (_, i): RowState => {
    if (invalid.has(i)) return { status: "invalid", progress: 0 };
    if (finished.has(i)) return { status: "done", progress: 1, ...(previous[i]?.ms !== undefined ? { ms: previous[i]!.ms } : {}) };
    const was = previous[i];
    return was && (was.status === "running" || was.status === "failed" || was.status === "cancelled") ? { ...was } : { status: "pending", progress: 0 };
  });
}

/** The export kind of a batch's format. */
export const kindOf = (format: BatchFormat): ExportKind => (format === "mp4" ? "video" : format);

/** Where the local studio's server writes a row's file, inside the project. */
export const projectOutput = (name: string): string => `out/batch/${name}`;

/** The zip a batch downloads as: the composition's name and "videos". */
export const zipName = (base: string): string => `${base || "batch"}-videos.zip`;

/** A cell as the table shows it. */
export const cellText = (cell: Cell | undefined): string => (cell === null || cell === undefined ? "" : String(cell));

/** The name an address's data goes by: its last part (`rows.csv`), or the host. */
export function sourceOfUrl(url: string): string {
  try {
    const u = new URL(url);
    return decodeURIComponent(u.pathname.split("/").filter(Boolean).at(-1) ?? "") || u.host;
  } catch {
    return url;
  }
}

/** Whether `text` is an http(s) address. */
export const isDataUrl = (text: string): boolean => /^https?:\/\/[^\s]+$/i.test(text.trim());
