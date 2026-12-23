// Videos in bulk from data: one composition and a table (CSV or JSON, one row per video) make one
// video per row, each set up with its row's values as input props. Shared by `reel render --data`
// and the studio's Batch: reading the table, matching its columns to the composition's fields,
// checking each row, naming each file, and running the rows one after another (or a few at once)
// with cancel and retry. Pure: no DOM, no Node.
import type { InputProps, InputValue, PropField, PropsSchema } from "../core/props.ts";
import { isDate, propFields } from "./props.ts";

/** A cell of the table, as the file gave it. */
export type Cell = string | number | boolean | null;

/** A table read from a CSV or JSON file. */
export interface Table {
  format: "csv" | "json";
  /** The column names, in order (CSV: its header; JSON: every key, in the order first seen). */
  columns: string[];
  rows: Record<string, Cell>[];
}

/** Why a table could not be read; `line` is the CSV line (from 1) or the JSON position's line. */
export class TableError extends Error {
  code: "data-empty" | "data-invalid";
  line?: number;
  constructor(code: "data-empty" | "data-invalid", message: string, line?: number) {
    super(message);
    this.name = "TableError";
    this.code = code;
    if (line !== undefined) this.line = line;
  }
}

/** At most this many rows: a batch is for tens or hundreds of videos, and the studio keeps each row's state. */
export const MAX_ROWS = 5000;

/** Reads `text` as CSV or JSON (`auto`: JSON when it starts with `[` or `{`). */
export function parseTable(text: string, format: "csv" | "json" | "auto" = "auto"): Table {
  const body = text.replace(/^\uFEFF/, "");
  if (!body.trim()) throw new TableError("data-empty", "the data is empty");
  const json = format === "json" || (format === "auto" && /^\s*[[{]/.test(body));
  const table = json ? jsonTable(body) : csvTable(body);
  if (!table.rows.length) throw new TableError("data-empty", "the data has no rows");
  if (table.rows.length > MAX_ROWS) throw new TableError("data-invalid", `the data has ${table.rows.length} rows; at most ${MAX_ROWS}`);
  return table;
}

/** The format a file's name says: `.json` JSON, `.csv`/`.tsv`/`.txt` CSV, else `auto`. */
export function formatOfName(name: string): "csv" | "json" | "auto" {
  const ext = name.toLowerCase().split(".").at(-1);
  return ext === "json" ? "json" : ext === "csv" || ext === "tsv" || ext === "txt" ? "csv" : "auto";
}

function jsonTable(text: string): Table {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    const at = /position (\d+)/.exec((e as Error).message)?.[1];
    const line = at === undefined ? undefined : text.slice(0, Number(at)).split("\n").length;
    throw new TableError("data-invalid", `the JSON does not parse: ${(e as Error).message}`, line);
  }
  // An array of rows, or an object holding one (`{ "rows": [...] }`).
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? (Object.values(value).find((v) => Array.isArray(v)) as unknown[] | undefined)
      : undefined;
  if (!list) throw new TableError("data-invalid", "the JSON is not a list of rows: give an array of objects, like [{ \"name\": \"An\" }]");
  const columns: string[] = [];
  const seen = new Set<string>();
  const rows = list.map((item, i) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new TableError("data-invalid", `row ${i + 1} of the JSON is not an object`);
    const row: Record<string, Cell> = {};
    for (const [key, v] of Object.entries(item)) {
      if (!seen.has(key)) {
        seen.add(key);
        columns.push(key);
      }
      // A nested value is kept as its JSON text: a text field shows it, other fields say it does not fit.
      row[key] = v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? v : JSON.stringify(v);
    }
    return row;
  });
  return { format: "json", columns, rows };
}

/** The cells of a CSV text (RFC 4180: quoted cells hold commas, quotes written twice and line breaks). */
export function parseCsv(text: string, delimiter = sniffDelimiter(text)): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let quoteLine = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else {
        if (ch === "\n") line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.trim() === "") {
      quoted = true;
      quoteLine = line;
      cell = "";
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
      line++;
    } else cell += ch;
  }
  if (quoted) throw new TableError("data-invalid", `a quoted cell that starts on line ${quoteLine} is never closed`, quoteLine);
  if (cell !== "" || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out;
}

/** The delimiter of a CSV: the most common of comma, semicolon and tab on its first line, outside quotes. */
export function sniffDelimiter(text: string): string {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && ch in counts) counts[ch]!++;
  }
  const [best, n] = Object.entries(counts).toSorted((a, b) => b[1] - a[1])[0]!;
  return n > 0 ? best : ",";
}

function csvTable(text: string): Table {
  const lines = parseCsv(text);
  // Lines with nothing in them are left out, and so is their place in the count.
  const filled = lines.map((cells, i) => ({ cells, line: i + 1 })).filter((l) => l.cells.some((c) => c.trim() !== ""));
  const head = filled.shift();
  if (!head) throw new TableError("data-empty", "the data is empty");
  const seen = new Map<string, number>();
  const columns = head.cells.map((raw, i) => {
    const name = raw.trim() || `column ${i + 1}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n === 1 ? name : `${name} ${n}`;
  });
  const rows = filled.map(({ cells }, r) => {
    const extra = cells.slice(columns.length).filter((c) => c.trim() !== "");
    if (extra.length) throw new TableError("data-invalid", `row ${r + 1} has ${cells.length} cells; the header has ${columns.length}`);
    return Object.fromEntries(columns.map((c, i) => [c, cells[i] ?? ""])) as Record<string, Cell>;
  });
  return { format: "csv", columns, rows };
}

// ---- Fields and columns ----

/** One input prop a row can set. */
export interface BatchField {
  name: string;
  field: PropField;
  /** The composition's default: what a row that leaves it empty gets (unless it is required). */
  value: InputValue;
}

/** The fields of a composition, from its `props` and `schema`. */
export const batchFields = (props?: InputProps, schema?: PropsSchema): BatchField[] => propFields(props, schema);

/** A name as it is compared: lower case, no accents (đ is d), letters and digits only. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Which column fills each field (by the field's name), or null: the default is used. */
export type Mapping = Record<string, string | null>;

/** Each field matched to the column of the same name or label (case, accents, spaces and dashes aside). */
export function autoMap(fields: readonly BatchField[], columns: readonly string[]): Mapping {
  const byName = new Map(columns.map((c) => [normalizeName(c), c]));
  const used = new Set<string>();
  const mapping: Mapping = {};
  for (const f of fields) {
    const keys = [f.name, f.field.label ?? ""].map(normalizeName).filter(Boolean);
    const column = keys.map((k) => byName.get(k)).find((c) => c !== undefined && !used.has(c)) ?? null;
    if (column) used.add(column);
    mapping[f.name] = column;
  }
  return mapping;
}

// ---- Rows ----

/** What is wrong with a row's value: `missing` (a required field left empty), `type` (not a value of its kind), `option` (not one of a choice's), `image` (not an image's address), `range` (a number outside its limits: kept at the limit), `load` (an image that did not load). */
export type ProblemCode = "missing" | "type" | "option" | "image" | "range" | "load";

export interface RowProblem {
  /** The row, from 0. */
  row: number;
  field: string;
  column: string | null;
  code: ProblemCode;
  severity: "error" | "warning";
  /** The value as the table gave it. */
  value: string;
  /** What the field takes, for the message: its type, options or limits. */
  expected: string;
}

/** A row's input props (only the fields it sets: the rest keep their defaults) and what is wrong with them. */
export interface RowInputs {
  props: Record<string, InputValue>;
  problems: RowProblem[];
}

const TRUE = new Set(["true", "yes", "y", "1", "on", "x", "co", "có"]);
const FALSE = new Set(["false", "no", "n", "0", "off", "khong", "không"]);

/** What a field takes, in a few words (in English: the CLI's messages; the studio has its own). */
export function expectedOf(field: PropField): string {
  switch (field.type) {
    case "number":
      return field.min !== undefined && field.max !== undefined ? `a number from ${field.min} to ${field.max}` : "a number";
    case "boolean":
      return "true or false";
    case "color":
      return "a color like #ff8800";
    case "select":
      return `one of ${field.options.join(", ")}`;
    case "image":
      return "an image: /file.png from public/ or an https:// address";
    case "date":
      return "a date like 2026-12-22";
    default:
      return "text";
  }
}

/** A number as people write it: `1,234.5`, `3,5`, `1 234`. */
function toNumber(raw: string): number | undefined {
  let s = raw.trim().replace(/[\s\u00a0\u202f_]/g, "");
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replaceAll(",", "");
  else if (/^[+-]?\d+,\d+$/.test(s)) s = s.replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** A cell as the value of `field`: the value, a value kept at a limit (`range`), or a problem's code. */
export function cellValue(field: PropField, cell: Cell): { value: InputValue; code?: "range" } | { code: Exclude<ProblemCode, "range" | "missing" | "load"> } {
  const text = typeof cell === "string" ? cell.trim() : String(cell);
  switch (field.type) {
    case "number": {
      const n = typeof cell === "number" ? cell : toNumber(text);
      if (n === undefined || !Number.isFinite(n)) return { code: "type" };
      const kept = Math.min(field.max ?? Infinity, Math.max(field.min ?? -Infinity, n));
      return kept === n ? { value: n } : { value: kept, code: "range" };
    }
    case "boolean": {
      if (typeof cell === "boolean") return { value: cell };
      const k = text.toLowerCase();
      return TRUE.has(k) ? { value: true } : FALSE.has(k) ? { value: false } : { code: "type" };
    }
    case "color": {
      const hex = text.startsWith("#") ? text : `#${text}`;
      return /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex) ? { value: hex } : { code: "type" };
    }
    case "select": {
      if (field.options.includes(text)) return { value: text };
      const near = field.options.find((o) => normalizeName(o) === normalizeName(text));
      return near !== undefined ? { value: near } : { code: "option" };
    }
    case "date": {
      // A JSON date and time (2026-12-22T09:00:00Z) gives its day.
      const day = /^\d{4}-\d{2}-\d{2}(?:[T ].*)?$/.test(text) ? text.slice(0, 10) : text;
      return isDate(day) ? { value: day } : { code: "type" };
    }
    case "image": {
      // A bare file name is a file of public/.
      const src = /^(?:https?:\/\/|data:image\/|\/)/i.test(text) ? text : /^[\w.-][^\s:]*$/.test(text) ? `/${text.replace(/^\.\//, "")}` : "";
      return src && !/\s/.test(src) ? { value: src } : { code: "image" };
    }
    default:
      return { value: typeof cell === "string" ? cell : text };
  }
}

/** The input props of row `index` of `table` through `mapping`, and what is wrong with them. */
export function rowInputs(row: Record<string, Cell>, index: number, fields: readonly BatchField[], mapping: Mapping): RowInputs {
  const props: Record<string, InputValue> = {};
  const problems: RowProblem[] = [];
  for (const f of fields) {
    const column = mapping[f.name] ?? null;
    const cell = column === null ? null : (row[column] ?? null);
    const empty = cell === null || (typeof cell === "string" && cell.trim() === "");
    const base = { row: index, field: f.name, column, value: cell === null ? "" : String(cell), expected: expectedOf(f.field) };
    if (empty) {
      if (f.field.required) problems.push({ ...base, code: "missing", severity: "error" });
      continue;
    }
    const r = cellValue(f.field, cell);
    if ("value" in r) props[f.name] = r.value;
    if (r.code) problems.push({ ...base, code: r.code, severity: r.code === "range" ? "warning" : "error" });
  }
  return { props, problems };
}

/** A problem as the CLI prints it. */
export function describeProblem(p: RowProblem): string {
  const where = `row ${p.row + 1}, ${p.field}${p.column && p.column !== p.field ? ` (column ${p.column})` : ""}`;
  switch (p.code) {
    case "missing":
      return `${where}: required, but empty${p.column ? "" : " (no column is matched to it)"}`;
    case "range":
      return `${where}: ${JSON.stringify(p.value)} is outside ${p.expected.replace(/^a number /, "")}; kept at the limit`;
    case "load":
      return `${where}: the image ${p.value} did not load`;
    default:
      return `${where}: ${JSON.stringify(p.value)} is not ${p.expected}`;
  }
}

/** Every image address the rows use, once each, with the rows that use it. */
export function rowImages(rows: readonly RowInputs[], fields: readonly BatchField[]): Map<string, { row: number; field: string }[]> {
  const images = new Map<string, { row: number; field: string }[]>();
  rows.forEach((r, row) => {
    for (const f of fields) {
      const src = r.props[f.name];
      if (f.field.type !== "image" || typeof src !== "string") continue;
      images.set(src, [...(images.get(src) ?? []), { row, field: f.name }]);
    }
  });
  return images;
}

/** Checks each image the rows use with `load` (true: it loads) and returns a problem for each row whose image did not. */
export async function checkImages(rows: readonly RowInputs[], fields: readonly BatchField[], mapping: Mapping, load: (src: string) => Promise<boolean>, concurrency = 4): Promise<RowProblem[]> {
  const list = [...rowImages(rows, fields)];
  const failed: RowProblem[] = [];
  let next = 0;
  const work = async () => {
    while (next < list.length) {
      const [src, uses] = list[next++]!;
      const ok = await load(src).catch(() => false);
      if (ok) continue;
      for (const u of uses) failed.push({ row: u.row, field: u.field, column: mapping[u.field] ?? null, code: "load", severity: "error", value: src, expected: "an image that loads" });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, work));
  return failed.toSorted((a, b) => a.row - b.row);
}

// ---- File names ----

/** The endings a batch writes. */
export const BATCH_FORMATS = ["mp4", "webm", "gif"] as const;
export type BatchFormat = (typeof BATCH_FORMATS)[number];

/** The file names a batch gets when none are given: `{n}-{name}` with the first text field that is required (or named like a name), else `{n}`. */
export function defaultPattern(fields: readonly BatchField[]): string {
  const text = fields.filter((f) => f.field.type === "text");
  const pick = text.find((f) => f.field.required) ?? text.find((f) => /name|title|ten/.test(normalizeName(f.name))) ?? text[0];
  return pick ? `{n}-{${pick.name}}` : "{n}";
}

/** The `{name}`s of a pattern that are neither a field, a column nor `{n}`. */
export function unknownPlaceholders(pattern: string, fields: readonly BatchField[], columns: readonly string[]): string[] {
  const known = new Set(["n", ...fields.map((f) => normalizeName(f.name)), ...columns.map(normalizeName)]);
  return [...pattern.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]!).filter((name) => !known.has(normalizeName(name)));
}

/** The format a pattern's ending names, or null when it names none. */
export function formatOfPattern(pattern: string): BatchFormat | null {
  const ext = /\.([a-z0-9]+)$/i.exec(pattern.trim())?.[1]?.toLowerCase();
  return (BATCH_FORMATS as readonly string[]).includes(ext ?? "") ? (ext as BatchFormat) : null;
}

/** A value made safe in a file name: no slashes, no characters a file system refuses, spaces as dashes. */
export function safePart(value: string): string {
  // Control characters too: a file system refuses them, and they do not show.
  const shown = [...value.normalize("NFC")].map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? "-" : ch)).join("");
  return shown
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
}

/**
 * The file name of each row: `pattern` with `{field}` (the row's value, else the default), `{column}`
 * (the table's cell) and `{n}` (the row's number from 1, padded to the count's digits) filled in,
 * the format's ending added when the pattern has none, and names that repeat given -2, -3.
 */
export function fileNames(pattern: string, table: Pick<Table, "rows" | "columns">, inputs: readonly RowInputs[], fields: readonly BatchField[], format: BatchFormat = "mp4"): string[] {
  const digits = Math.max(2, String(table.rows.length).length);
  const own = formatOfPattern(pattern);
  const stem = own ? pattern.trim().slice(0, -(own.length + 1)) : pattern.trim();
  const ending = own ?? format;
  const fieldBy = new Map(fields.map((f) => [normalizeName(f.name), f]));
  const columnBy = new Map(table.columns.map((c) => [normalizeName(c), c]));
  const taken = new Set<string>();
  return table.rows.map((row, i) => {
    const filled = stem.replace(/\{([^{}]*)\}/g, (_, raw: string) => {
      const key = normalizeName(raw);
      if (key === "n") return String(i + 1).padStart(digits, "0");
      const f = fieldBy.get(key);
      if (f) return safePart(String(inputs[i]?.props[f.name] ?? f.value));
      const c = columnBy.get(key);
      return c !== undefined ? safePart(String(row[c] ?? "")) : "";
    });
    // A slash in the pattern itself is not a folder: every file goes in the one output folder.
    let base = safePart(filled.replace(/[\\/]+/g, "-")) || `video-${String(i + 1).padStart(digits, "0")}`;
    if (taken.has(`${base}.${ending}`.toLowerCase())) {
      let k = 2;
      while (taken.has(`${base}-${k}.${ending}`.toLowerCase())) k++;
      base = `${base}-${k}`;
    }
    taken.add(`${base}.${ending}`.toLowerCase());
    return `${base}.${ending}`;
  });
}

// ---- The runner ----

/** `invalid`: the row has an error and is not rendered. */
export type RowStatus = "pending" | "invalid" | "running" | "done" | "failed" | "cancelled";

export interface RowState {
  status: RowStatus;
  /** 0 to 1 while it renders. */
  progress: number;
  /** Why it failed. */
  error?: string;
  /** How long its render took. */
  ms?: number;
}

export interface BatchOptions {
  /** The rows' states to start from (all pending by default; a resumed batch keeps its done rows). */
  states: RowState[];
  /** Renders row `index`; rejects to fail it. `signal` aborts when the batch is cancelled. */
  render(index: number, signal: AbortSignal, progress: (fraction: number) => void): Promise<void>;
  /** Rows rendered at once (default 1). */
  concurrency?: number;
  /** Told each change, with the states as they now are. */
  onChange?: (states: readonly RowState[]) => void;
  /** The time, for `ms` (default `performance.now`). */
  now?: () => number;
}

export interface BatchRunner {
  /** Renders every pending row; resolves when none is left or the batch is cancelled. */
  run(): Promise<void>;
  /** Stops: rows rendering become `cancelled`, pending rows wait for the next `run`. */
  cancel(): void;
  /** Failed and cancelled rows become pending again, and they render. */
  retry(): Promise<void>;
  readonly running: boolean;
  states(): readonly RowState[];
}

/** Runs a batch's rows, `concurrency` at a time, each through `render`. */
export function createBatch(o: BatchOptions): BatchRunner {
  const states = o.states.map((s) => ({ ...s }));
  const now = o.now ?? (() => performance.now());
  const controllers = new Set<AbortController>();
  let active: Promise<void> | null = null;
  let stopped = false;
  const changed = () => o.onChange?.(states.map((s) => ({ ...s })));

  async function worker(): Promise<void> {
    for (;;) {
      if (stopped) return;
      const index = states.findIndex((s) => s.status === "pending");
      if (index < 0) return;
      const controller = new AbortController();
      controllers.add(controller);
      states[index] = { status: "running", progress: 0 };
      changed();
      const t0 = now();
      try {
        await o.render(index, controller.signal, (fraction) => {
          if (states[index]!.status !== "running") return;
          states[index]!.progress = Math.max(0, Math.min(1, fraction));
          changed();
        });
        states[index] = controller.signal.aborted ? { status: "cancelled", progress: 0 } : { status: "done", progress: 1, ms: Math.round(now() - t0) };
      } catch (e) {
        states[index] = controller.signal.aborted ? { status: "cancelled", progress: 0 } : { status: "failed", progress: 0, error: e instanceof Error ? e.message : String(e) };
      } finally {
        controllers.delete(controller);
      }
      changed();
    }
  }

  const runner: BatchRunner = {
    run() {
      if (active) return active;
      stopped = false;
      const n = Math.max(1, Math.min(o.concurrency ?? 1, states.length));
      active = Promise.all(Array.from({ length: n }, worker)).then(() => {
        active = null;
      });
      return active;
    },
    cancel() {
      stopped = true;
      for (const c of controllers) c.abort();
    },
    async retry() {
      if (active) await active;
      let any = false;
      states.forEach((s, i) => {
        if (s.status === "failed" || s.status === "cancelled") {
          states[i] = { status: "pending", progress: 0 };
          any = true;
        }
      });
      if (any) changed();
      return runner.run();
    },
    get running() {
      return active !== null;
    },
    states: () => states.map((s) => ({ ...s })),
  };
  return runner;
}

/** How far a batch is: rows done, failed, left to render, and the share of the work done (0 to 1). */
export function batchProgress(states: readonly RowState[]): { done: number; failed: number; invalid: number; left: number; total: number; fraction: number } {
  let done = 0;
  let failed = 0;
  let invalid = 0;
  let work = 0;
  for (const s of states) {
    if (s.status === "done") done++;
    else if (s.status === "failed") failed++;
    else if (s.status === "invalid") invalid++;
    if (s.status === "done") work += 1;
    else if (s.status === "running") work += s.progress;
  }
  const total = states.length - invalid;
  return { done, failed, invalid, left: total - done - failed, total, fraction: total ? work / total : 0 };
}
