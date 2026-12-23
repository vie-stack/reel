// `reel render --data rows.csv` and `reel check --data rows.csv`: one video (or one check) per row of
// a table, each row's values given to the composition as input props. Runs in this process, with
// one browser: the composition is opened once to read its fields, then once per row with that
// row's props (`?props=` on its page), a few rows at once with --concurrency. Writes the videos and
// `batch.json` (each row's file, values, status and problems) into the output folder.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, normalize, relative, resolve, sep } from "node:path";
import type { InputProps, PropsSchema } from "../core/props.ts";
import {
  autoMap,
  batchFields,
  batchProgress,
  checkImages,
  createBatch,
  defaultPattern,
  describeProblem,
  fileNames,
  formatOfName,
  formatOfPattern,
  parseTable,
  rowInputs,
  TableError,
  unknownPlaceholders,
  type RowProblem,
  type RowState,
  type Table,
} from "../shared/batch.ts";
import type { CheckReport } from "./check.ts";
import { fastRequest, type FastCommand, type FastValues } from "./client.js";
import { ReelError, rel } from "./errors.js";
import type { VideoOptions } from "./render.ts";
import type { Project, Session } from "./session.ts";

export interface BatchContext {
  cwd: string;
  cacheDir: string;
  chrome: string | undefined;
}

/** One row of the report. */
interface RowReport {
  row: number;
  file: string | null;
  status: RowState["status"];
  props: Record<string, unknown>;
  problems: { field: string; column: string | null; code: string; severity: "error" | "warning"; message: string }[];
  ms?: number;
  error?: string;
  check?: { errors: number; warnings: number; info: number; problems: { severity: string; code: string; message: string; frames: [number, number] | null }[] };
}

/** Reads `--data`: a file, or an http(s) address (a table kept elsewhere, as in CI). */
async function readData(source: string): Promise<{ text: string; name: string }> {
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source).catch((e: unknown) => {
      throw new ReelError("data-invalid", `could not fetch ${source}: ${(e as Error).message}`);
    });
    if (!res.ok) throw new ReelError("data-invalid", `could not fetch ${source} (${res.status})`);
    return { text: await res.text(), name: new URL(source).pathname };
  }
  const file = resolve(source);
  if (!existsSync(file) || !statSync(file).isFile()) throw new ReelError("data-invalid", `${source} not found`, { file });
  return { text: readFileSync(file, "utf8"), name: file };
}

/** Whether an image a row names loads: a file of the public folder, or an address that answers with an image. */
async function imageLoads(src: string, publicDir: string | null): Promise<boolean> {
  if (src.startsWith("data:image/")) return true;
  if (/^https?:\/\//i.test(src)) {
    const ask = (method: string) => fetch(src, { method, signal: AbortSignal.timeout(15000) });
    let res = await ask("HEAD").catch(() => null);
    if (!res || res.status === 405 || res.status === 501) res = await ask("GET").catch(() => null);
    if (!res?.ok) return false;
    const type = res.headers.get("content-type") ?? "";
    return !type || type.startsWith("image/") || type === "application/octet-stream";
  }
  if (!publicDir) return false;
  const file = normalize(join(publicDir, decodeURIComponent(src.replace(/^\/+/, "").split(/[?#]/)[0]!)));
  return file.startsWith(publicDir + sep) && existsSync(file) && statSync(file).isFile();
}

export async function runBatchCommand(command: FastCommand, entry: string | undefined, values: FastValues, c: BatchContext): Promise<number> {
  if (command !== "render" && command !== "check") throw new ReelError("usage", "--data is for reel render and reel check");
  if (values.watch) throw new ReelError("usage", "--watch does not go with --data");
  const t0 = performance.now();
  const json = !!values.json;
  const say = (line: string) => {
    if (!json) process.stderr.write(`${line}\n`);
  };
  // The data first: a table that cannot be read fails before the browser starts.
  const data = await readData(values.data!);
  let table: Table;
  try {
    table = parseTable(data.text, formatOfName(data.name));
  } catch (e) {
    if (e instanceof TableError) throw new ReelError("data-invalid", `${rel(data.name, c.cwd) || data.name}: ${e.message}`, { file: resolve(data.name), line: e.line });
    throw e;
  }

  const given = values.name;
  const format = (given ? formatOfPattern(given) : null) ?? (values.format === "webm" || values.format === "gif" ? values.format : "mp4");
  if (values.format !== undefined && values.format !== format) throw new ReelError("usage", `--format ${values.format} and --name ${given} disagree`);
  if (values.output) throw new ReelError("usage", "with --data, name the folder with --out and the files with --name (-o is for one video)");
  const base = fastRequest(command, entry, { ...values, format: command === "render" ? format : values.format, data: undefined, out: undefined, name: undefined });
  const rowsAtOnce = values.concurrency && values.concurrency !== "auto" ? Number(values.concurrency) : 1;
  if (!Number.isInteger(rowsAtOnce) || rowsAtOnce < 1 || rowsAtOnce > 16) throw new ReelError("usage", `with --data, --concurrency is the videos made at once, 1 to 16 (got ${values.concurrency})`);
  const stem = base.entry.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
  const outDir = resolve(values.out ?? `out/${stem}-batch`);

  const { launch } = await import("./session.ts");
  const session: Session = launch({ cacheDir: c.cacheDir, executablePath: c.chrome });
  try {
    // The composition's fields, from a page set up with its defaults.
    const first = await session.open(base.entry, base.publicDir, base.props);
    const [tab] = await first.tabs(1);
    const inputs = tab!.config.inputs as { props?: InputProps; schema?: PropsSchema } | undefined;
    await session.drop(first);
    const fields = batchFields(inputs?.props, inputs?.schema);
    if (!fields.length) throw new ReelError("data-invalid", `${rel(base.entry, c.cwd)} has no input props: give the composition props (and a schema) for the rows to fill`, { file: base.entry });
    const mapping = autoMap(fields, table.columns);
    const matched = fields.filter((f) => mapping[f.name]);
    if (!matched.length) {
      throw new ReelError("data-invalid", `no column of the data matches a field of the composition (columns: ${table.columns.join(", ")}; fields: ${fields.map((f) => f.name).join(", ")})`);
    }
    const pattern = given ?? defaultPattern(fields);
    const unknown = unknownPlaceholders(pattern, fields, table.columns);
    if (unknown.length) throw new ReelError("usage", `--name names ${unknown.map((u) => `{${u}}`).join(", ")}, which is neither a field, a column nor {n}`);

    const rows = table.rows.map((row, i) => rowInputs(row, i, fields, mapping));
    const images = await checkImages(rows, fields, mapping, (src) => imageLoads(src, base.publicDir));
    const problems: RowProblem[] = [...rows.flatMap((r) => r.problems), ...images].toSorted((a, b) => a.row - b.row);
    const names = fileNames(pattern, table, rows, fields, format);
    const bad = new Set(problems.filter((p) => p.severity === "error").map((p) => p.row));
    say(
      `reel: ${table.rows.length} rows from ${rel(data.name, c.cwd) || data.name}; fields ${fields.map((f) => (mapping[f.name] ? `${f.name}←${mapping[f.name]}` : `${f.name} (default)`)).join(", ")}` +
        (table.columns.some((col) => !Object.values(mapping).includes(col)) ? `; columns not used: ${table.columns.filter((col) => !Object.values(mapping).includes(col)).join(", ")}` : ""),
    );
    for (const p of problems) say(`reel: ${p.severity === "error" ? "error" : "warning"}: ${describeProblem(p)}`);
    if (bad.size) say(`reel: ${bad.size} row${bad.size === 1 ? "" : "s"} with errors left out`);

    const reports: RowReport[] = table.rows.map((_, i) => ({
      row: i + 1,
      file: command === "render" ? relative(c.cwd, join(outDir, names[i]!)) : null,
      status: bad.has(i) ? "invalid" : "pending",
      props: { ...base.props, ...rows[i]!.props },
      problems: problems.filter((p) => p.row === i).map((p) => ({ field: p.field, column: p.column, code: p.code, severity: p.severity, message: describeProblem(p) })),
    }));
    mkdirSync(outDir, { recursive: true });
    const open = (i: number): Promise<Project> => session.open(base.entry, base.publicDir, reports[i]!.props);
    let checks = { errors: 0, warnings: 0 };

    const runner = createBatch({
      states: reports.map((r) => ({ status: r.status, progress: 0 })),
      concurrency: rowsAtOnce,
      async render(i, signal, progress) {
        if (command === "check") {
          const { runCheck } = await import("./check.ts");
          let project: Project | null = null;
          try {
            const req = base as Extract<typeof base, { cmd: "check" }>;
            const report: CheckReport = await runCheck(async () => (project = await open(i)), req.entry, req.publicDir, { ...req.check, sheet: undefined });
            const r = reports[i]!;
            r.check = { ...report.summary, problems: report.problems.map((p) => ({ severity: p.severity, code: p.code, message: p.message, frames: p.frames })) };
            checks = { errors: checks.errors + report.summary.errors, warnings: checks.warnings + report.summary.warnings };
            if (report.summary.errors || (values.strict && report.summary.warnings)) throw new Error(`${report.summary.errors} errors, ${report.summary.warnings} warnings`);
          } finally {
            if (project) await session.drop(project).catch(() => {});
          }
          return;
        }
        const req = base as Extract<typeof base, { cmd: "render" }>;
        const { renderVideo } = await import("./render.ts");
        const project = await open(i);
        try {
          await renderVideo(project, {
            ...(req.video as VideoOptions),
            output: join(outDir, names[i]!),
            // One row at a time: its encoders from the cores, as one render. Several: one each.
            concurrency: rowsAtOnce > 1 ? 1 : req.video.concurrency,
            signal,
            onProgress: (p) => progress(p.totalFrames ? p.encodedFrames / p.totalFrames : 0),
          });
        } finally {
          await session.drop(project).catch(() => {});
        }
      },
      onChange(states) {
        states.forEach((s, i) => {
          const r = reports[i]!;
          if (s.status === r.status) return;
          r.status = s.status;
          if (s.ms !== undefined) r.ms = s.ms;
          if (s.error) r.error = s.error;
          const { done, failed, total } = batchProgress(states);
          const what = r.file ?? `row ${r.row}`;
          if (s.status === "done") say(`reel: [${done + failed}/${total}] ${what} in ${((s.ms ?? 0) / 1000).toFixed(2)} s`);
          else if (s.status === "failed") say(`reel: [${done + failed}/${total}] ${what} failed: ${s.error}`);
        });
      },
    });
    // Ctrl-C stops the rows being made and writes the report of what was done.
    const stop = () => runner.cancel();
    process.once("SIGINT", stop);
    try {
      await runner.run();
    } finally {
      process.off("SIGINT", stop);
    }

    const summary = batchProgress(runner.states());
    const report = {
      entry: rel(base.entry, c.cwd),
      data: rel(data.name, c.cwd) || data.name,
      ...(command === "render" ? { out: rel(outDir, c.cwd) || ".", name: pattern, format } : {}),
      mapping,
      rows: reports,
      summary: { rows: table.rows.length, done: summary.done, failed: summary.failed, invalid: summary.invalid, ...(command === "check" ? { check: checks } : {}) },
      ms: Math.round(performance.now() - t0),
    };
    writeFileSync(join(outDir, command === "render" ? "batch.json" : "check.json"), JSON.stringify(report, null, 2) + "\n");
    const ok = summary.failed === 0 && summary.invalid === 0 && summary.done === table.rows.length;
    if (json) process.stdout.write(JSON.stringify({ ok, ...report }) + "\n");
    else {
      const per = reports.filter((r) => r.ms !== undefined).map((r) => r.ms!);
      const avg = per.length ? ` (${(per.reduce((a, b) => a + b, 0) / per.length / 1000).toFixed(2)} s a row)` : "";
      process.stdout.write(
        command === "render"
          ? `${rel(outDir, c.cwd) || "."}: ${summary.done} of ${table.rows.length} videos in ${(report.ms / 1000).toFixed(2)} s${avg}` +
              `${summary.failed ? `, ${summary.failed} failed` : ""}${summary.invalid ? `, ${summary.invalid} with errors in the data` : ""}; report in ${rel(join(outDir, "batch.json"), c.cwd)}\n`
          : `${table.rows.length} rows checked: ${checks.errors} errors, ${checks.warnings} warnings${summary.invalid ? `, ${summary.invalid} rows with errors in the data` : ""}; report in ${rel(join(outDir, "check.json"), c.cwd)}\n`,
      );
      if (command === "check") {
        for (const r of reports) {
          for (const p of r.check?.problems ?? []) {
            if (p.severity === "info") continue;
            process.stdout.write(`row ${r.row}  ${p.severity.padEnd(7)} ${p.code}${p.frames ? `  frames ${p.frames[0]}-${p.frames[1]}` : ""}\n  ${p.message}\n`);
          }
        }
      }
    }
    return ok ? 0 : 1;
  } finally {
    await session.close();
  }
}
