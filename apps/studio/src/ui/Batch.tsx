// The Batch: one video per row of a table (Videos from data). Three steps in one dialog: the data
// (pasted, a file, or an address) shown as a table; its columns matched to the composition's input
// props, each row checked (types, required values, images that load); then the file names, the
// format and where the files go, and the run: every row rendered in turn with the studio's own export
// (WebCodecs in the browser, the local server in reel studio), its progress, Stop, Retry failed, a
// zip or a folder at the end. A row can be previewed in the player (the dialog steps aside for a bar
// with the row's number). Its state is kept per composition while the studio is open, and its data,
// columns, names and the rows already written (to a folder, to the project) for the next visit.
// Loaded on first use: none of it is in the studio's first load.
import { createMemo, For, Show, type Element } from "solid-js";
import { Box, HostList, useViewport, type HostLayout } from "@tv-ui/base";
import { Button, Dialog, Input, Progress, Select, Tabs, ThemeProvider, useTheme } from "@tv-ui/component";
import { tabsIndicator } from "@tv-ui/component/tabs/indicator";
import { dragToClose } from "@tv-ui/component/dialog/drag";
import { chevronLeft, chevronRight, eye, pause, play } from "@tv-ui/component/icons";
import { t } from "../i18n/index.ts";
import { bt, type BatchKey } from "../i18n/batch.ts";
import { cell, type Cell as Store } from "../lib/cell.ts";
import { COARSE } from "../lib/device.ts";
import { canShareFile, download, shareFile } from "../lib/download.ts";
import { baseName } from "../model/export.ts";
import {
  batchProgress,
  batchView,
  BATCH_FORMATS,
  cellText,
  checkImages,
  createBatch,
  defaultPattern,
  fieldsOf,
  formatOfName,
  isDataUrl,
  keepMapping,
  kindOf,
  parseTable,
  projectOutput,
  readSettings,
  settingsKey,
  sourceOfUrl,
  startStates,
  TableError,
  writeSettings,
  zipName,
  type BatchField,
  type BatchFormat,
  type BatchRunner,
  type BatchTarget,
  type Mapping,
  type RowProblem,
  type RowState,
  type Table,
} from "../model/batch.ts";
import type { Studio } from "../studio.ts";
import { LINE, metrics, MONO, useLook } from "../theme.ts";
import { BusyButton, Working } from "./Busy.tsx";
import { useDialogFit, useDialogPresence } from "./Dialogs.tsx";
import { IconButton, Label } from "./parts.tsx";

type Step = "data" | "fields" | "render";

/** A folder the File System Access API gives (only what the Batch uses of it). */
interface FolderHandle {
  name: string;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }> }>;
}
const folderPicker = (): ((o?: { mode?: string }) => Promise<FolderHandle>) | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { showDirectoryPicker?: (o?: { mode?: string }) => Promise<FolderHandle> }).showDirectoryPicker;

/** One composition's batch, kept while the studio is open (the dialog comes and goes). */
interface BatchState {
  step: Store<Step>;
  source: Store<string>;
  text: Store<string>;
  paste: Store<string>;
  url: Store<string>;
  table: Store<Table | null>;
  error: Store<string | null>;
  loading: Store<"file" | "url" | "paste" | null>;
  /** The person's choices: a field left out is matched by name, null keeps its default. */
  mapping: Store<Mapping>;
  pattern: Store<string>;
  format: Store<BatchFormat>;
  target: Store<BatchTarget>;
  /** Rows written where they stay (or into this visit's zip), by number from 0. */
  done: Store<readonly number[]>;
  /** The runner's states, as it last told them. */
  run: Store<readonly RowState[]>;
  images: Store<readonly RowProblem[]>;
  checking: Store<boolean>;
  running: Store<boolean>;
  zipping: Store<boolean>;
  zip: Store<{ name: string; blob: Blob } | null>;
  folder: Store<string | null>;
  /** The row the player shows (the bar), or null. */
  preview: Store<number | null>;
  page: Store<number>;
  /** How many rows a resume found done. */
  resumed: Store<number>;
  runner: BatchRunner | null;
  files: Map<number, Blob>;
  handle: FolderHandle | null;
}

const states = new Map<string, BatchState>();

function readTable(text: string, format: "csv" | "json" | "auto"): Table | null {
  try {
    return text.trim() ? parseTable(text, format) : null;
  } catch {
    return null;
  }
}

/** The batch of composition `id`, made from what the last visit kept the first time it is asked for. */
function stateOf(id: string, studio: Studio): BatchState {
  let st = states.get(id);
  if (st) return st;
  let saved = null;
  try {
    saved = readSettings(localStorage.getItem(settingsKey(id)));
  } catch {
    // No storage: a new batch.
  }
  const local = !studio.projects;
  st = {
    step: cell<Step>(saved?.text ? "render" : "data"),
    source: cell(saved?.source ?? ""),
    text: cell(saved?.text ?? ""),
    paste: cell(""),
    url: cell(saved && isDataUrl(saved.source) ? saved.source : ""),
    table: cell(saved ? readTable(saved.text, formatOfName(saved.source)) : null),
    error: cell<string | null>(null),
    loading: cell<"file" | "url" | "paste" | null>(null),
    mapping: cell<Mapping>(saved?.mapping ?? {}),
    pattern: cell(saved?.pattern ?? ""),
    format: cell<BatchFormat>(saved?.format ?? "mp4"),
    target: cell<BatchTarget>(local ? "project" : saved?.target === "folder" && folderPicker() ? "folder" : "zip"),
    // A zip's rows are gone with the page; a folder's and the project's stay.
    done: cell<readonly number[]>(saved && saved.target !== "zip" ? saved.done : []),
    run: cell<readonly RowState[]>([]),
    images: cell<readonly RowProblem[]>([]),
    checking: cell(false),
    running: cell(false),
    zipping: cell(false),
    zip: cell<{ name: string; blob: Blob } | null>(null),
    folder: cell<string | null>(null),
    preview: cell<number | null>(null),
    page: cell(0),
    resumed: cell(saved?.done.length && saved.target !== "zip" ? saved.done.length : 0),
    runner: null,
    files: new Map(),
    handle: null,
  };
  states.set(id, st);
  return st;
}

/** The pieces of a batch the dialog and the bar share: its fields, mapping, view and states, and its actions. */
function useBatch(studio: Studio) {
  const s = studio;
  const id = s.currentId.now() ?? "";
  const st = stateOf(id, s);
  const fields = createMemo(() => fieldsOf(s.config()));
  const mapping = createMemo(() => keepMapping(st.mapping(), fields(), st.table()?.columns ?? []));
  const pattern = createMemo(() => st.pattern() || defaultPattern(fields()));
  const view = createMemo(() => {
    const table = st.table();
    return table ? batchView(table, fields(), mapping(), pattern(), st.format(), st.images()) : null;
  });
  const rows = createMemo(() => {
    const v = view();
    return v ? startStates(v.names.length, v.invalid, st.done(), st.run()) : [];
  });
  const progress = createMemo(() => batchProgress(rows()));

  const persist = () => {
    try {
      localStorage.setItem(
        settingsKey(id),
        writeSettings({ source: st.source.now(), text: st.text.now(), mapping: st.mapping.now(), pattern: st.pattern.now(), format: st.format.now(), target: st.target.now(), done: st.target.now() === "zip" ? [] : [...st.done.now()] }),
      );
    } catch {
      // Not kept: the batch still runs.
    }
  };

  /** Checks every image the rows use; a later check wins over one still running. */
  let checkTurn = 0;
  const checkRowImages = async () => {
    const table = st.table.now();
    if (!table) return st.images.set([]);
    const turn = ++checkTurn;
    const f = fieldsOf(s.config.now());
    const m = keepMapping(st.mapping.now(), f, table.columns);
    if (!f.some((x) => x.field.type === "image")) return st.images.set([]);
    st.checking.set(true);
    const inputs = batchView(table, f, m, "{n}", "mp4").inputs;
    const found = await checkImages(inputs, f, m, (src) => loadImage(src.startsWith("/") ? (s.assetUrl(src) ?? src) : src));
    if (turn !== checkTurn) return;
    st.images.set(found);
    st.checking.set(false);
  };

  /** Takes new data: a table, or the reason it does not read. */
  const take = (text: string, source: string) => {
    try {
      const table = parseTable(text, formatOfName(source));
      st.table.set(table);
      st.text.set(text);
      st.source.set(source);
      st.error.set(null);
      st.run.set([]);
      st.done.set([]);
      st.files.clear();
      st.zip.set(null);
      st.page.set(0);
      persist();
      void checkRowImages();
      return true;
    } catch (e) {
      st.error.set(e instanceof TableError && e.code === "data-empty" ? bt("batchTableEmpty") : bt("batchTableInvalid", { reason: e instanceof Error ? e.message : String(e) }));
      return false;
    }
  };

  /** Shows row `i` in the player: its values as the input props being tried. */
  const previewRow = (i: number) => {
    const v = view();
    if (!v || i < 0 || i >= v.inputs.length) return;
    st.preview.set(i);
    s.setInputs(v.inputs[i]!.props);
    // A video that starts from black shows its row better from its middle.
    const config = s.config.now();
    if (config && s.frame.now() === 0) s.seek(Math.floor(config.durationInFrames * 0.6));
  };

  const renderAll = async () => {
    const v = view();
    if (!v || st.running.now() || !s.local) return;
    const target = st.target.now();
    const format = st.format.now();
    if (target === "folder" && !st.handle) {
      const pick = folderPicker();
      if (!pick) return;
      try {
        st.handle = await pick({ mode: "readwrite" });
      } catch {
        return;
      }
      st.folder.set(st.handle.name);
      // A resumed batch: rows whose file is in the folder already are done.
      const there: number[] = [];
      for (const [i, name] of v.names.entries()) {
        if (await st.handle.getFileHandle(name).then(() => true, () => false)) there.push(i);
      }
      st.done.set([...new Set([...st.done.now(), ...there])]);
    }
    st.zip.set(null);
    const runner = createBatch({
      states: startStates(v.names.length, v.invalid, st.done.now(), st.run.now()),
      concurrency: 1,
      async render(i, signal, onProgress) {
        const name = v.names[i]!;
        const r = await s.renderFile(
          {
            kind: kindOf(format),
            output: target === "project" ? projectOutput(name) : `out/${name}`,
            props: v.inputs[i]!.props,
            quality: "high",
            ...(format === "gif" ? { fps: 15, scale: 0.5 } : {}),
          },
          onProgress,
          signal,
        );
        if (target === "zip" && r.blob) st.files.set(i, r.blob);
        if (target === "folder" && r.blob && st.handle) {
          const file = await (await st.handle.getFileHandle(name, { create: true })).createWritable();
          await file.write(r.blob);
          await file.close();
        }
      },
      onChange(next) {
        st.run.set(next);
        const done = next.flatMap((x, i) => (x.status === "done" ? [i] : []));
        if (done.length !== st.done.now().length) {
          st.done.set(done);
          persist();
        }
      },
    });
    st.runner = runner;
    st.running.set(true);
    st.resumed.set(0);
    try {
      await runner.run();
    } finally {
      st.running.set(false);
      st.runner = null;
    }
    if (target === "zip" && st.files.size) {
      st.zipping.set(true);
      try {
        const { writeZip } = await import("../lib/zip.ts");
        const entries = [...st.files].toSorted((a, b) => a[0] - b[0]).map(([i, blob]) => ({ path: v.names[i]!, data: blob }));
        const name = zipName(baseName(s.current()?.name ?? ""));
        const blob = await writeZip(entries);
        st.zip.set({ name, blob });
        // A finger's device waits for Share or Save (a share needs the person's own press).
        if (!(COARSE && canShareFile(name, blob))) download(name, blob);
      } finally {
        st.zipping.set(false);
      }
    }
  };

  const retry = () => {
    st.run.update((list) => list.map((x) => (x.status === "failed" || x.status === "cancelled" ? { status: "pending", progress: 0 } : x)));
    void renderAll();
  };

  return { st, fields, mapping, pattern, view, rows, progress, persist, take, checkRowImages, previewRow, renderAll, retry };
}

/** Whether an image loads in this page (an address that does not answer, or refuses other pages, does not). */
function loadImage(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(false), 15_000);
    img.addEventListener("load", () => {
      clearTimeout(timer);
      resolve(true);
    });
    img.addEventListener("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
    img.src = src;
  });
}

/** Opens the system's file dialog for a CSV or JSON file. */
function pickDataFile(done: (file: { name: string; text: string }) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".csv,.tsv,.txt,.json,text/csv,application/json";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) void file.text().then((text) => done({ name: file.name, text }));
  });
  input.click();
}

/** What a field takes, in the language shown. */
function expected(field: BatchField["field"]): string {
  switch (field.type) {
    case "number":
      return field.min !== undefined && field.max !== undefined ? bt("batchExpect_range", { min: field.min, max: field.max }) : bt("batchExpect_number");
    case "select":
      return bt("batchExpect_select", { options: field.options.join(", ") });
    default:
      return bt(`batchExpect_${field.type}` as BatchKey);
  }
}

/** A row's problem, in the language shown. */
function problemText(p: RowProblem, fields: readonly BatchField[]): string {
  const f = fields.find((x) => x.name === p.field);
  const values = { row: p.row + 1, field: f?.field.label ?? p.field, value: p.value, expected: f ? expected(f.field) : p.expected };
  if (p.code === "range" && f?.field.type === "number") return bt("batchProblem_range", { ...values, expected: `${f.field.min ?? "−∞"}–${f.field.max ?? "∞"}` });
  return bt(p.code === "missing" ? "batchProblem_missing" : p.code === "load" ? "batchProblem_load" : "batchProblem_type", values);
}

/** A row's status, in the language shown. */
function statusText(r: RowState | undefined): string {
  switch (r?.status) {
    case "running":
      return bt("batchRowRunning", { percent: Math.round(r.progress * 100) });
    case "done":
      return r.ms === undefined ? bt("batchRowDoneBefore") : bt("batchRowDone", { seconds: (r.ms / 1000).toFixed(1) });
    case "failed":
      return bt("batchRowFailed", { reason: r.error ?? "" });
    case "cancelled":
      return bt("batchRowCancelled");
    case "invalid":
      return bt("batchRowInvalid");
    default:
      return bt("batchRowPending");
  }
}

export function BatchDialog(props: { studio: Studio; onClose: () => void; /** Steps aside for the bar while a row shows in the player. */ onPreview: () => void }): Element {
  const fit = useDialogFit(metrics.batchDialog);
  // As tall as its content up to `metrics.batchBody` (#50's list dialogs), and its content's width
  // less the scroll bar's gutter while it scrolls.
  const INNER = () => fit.view(metrics.batchBody);
  const theme = useTheme();
  const c = theme.colors;
  const look = useLook();
  const gap = metrics.formGap;
  const narrow = fit.inner < 2 * metrics.fieldMin + gap;
  const mono = { ...theme, typography: { ...theme.typography, fontFamily: MONO } };
  const s = props.studio;
  const b = useBatch(s);
  const { st } = b;
  const browser = !!s.projects;
  const presence = useDialogPresence(() => props.onClose());
  // A batch kept from the last visit checks its images again.
  if (st.table.now() && !st.images.now().length) queueMicrotask(() => void b.checkRowImages());

  const close = () => {
    // The player goes back to the code's values when the batch's preview is what it showed.
    if (st.preview.now() !== null) {
      st.preview.set(null);
      s.resetInputs();
    }
    presence.close();
  };
  const loadUrl = async () => {
    const url = st.url.now().trim();
    if (!isDataUrl(url)) return;
    st.loading.set("url");
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      b.take(await res.text(), sourceOfUrl(url));
    } catch (e) {
      st.error.set(bt("batchUrlFailed", { reason: e instanceof Error ? e.message : String(e) }));
    } finally {
      st.loading.set(null);
    }
  };
  const columnsShown = () => Math.max(1, Math.min(st.table()?.columns.length ?? 1, Math.floor(INNER() / metrics.batchColumn)));
  const columnWidth = () => Math.floor(INNER() / columnsShown());
  const fieldWidth = () => (narrow ? INNER() : (INNER() - gap) / 2);
  const fieldRows = createMemo(() => {
    const list = b.fields();
    const per = narrow ? 1 : 2;
    return Array.from({ length: Math.ceil(list.length / per) }, (_, i) => list.slice(i * per, i * per + per).map((f) => f.name));
  });
  const errors = createMemo(() => b.view()?.problems ?? []);
  const warnings = () => errors().filter((p) => p.severity === "warning").length;
  const pages = () => Math.max(1, Math.ceil((b.view()?.names.length ?? 0) / metrics.batchPageRows));
  const pageRows = () => {
    const start = Math.min(st.page(), pages() - 1) * metrics.batchPageRows;
    return Array.from({ length: Math.max(0, Math.min(metrics.batchPageRows, (b.view()?.names.length ?? 0) - start)) }, (_, i) => start + i);
  };
  const targets = () =>
    (browser ? (["zip", ...(folderPicker() ? ["folder"] : [])] as BatchTarget[]) : (["project"] as BatchTarget[])).map((v) => ({
      value: v,
      label: bt(v === "zip" ? "batchTargetZip" : v === "folder" ? "batchTargetFolder" : "batchTargetProject"),
    }));
  const left = () => b.rows().filter((r) => r.status === "pending" || r.status === "failed" || r.status === "cancelled").length;
  const canRender = () => s.local && !!b.view() && !b.view()!.unknown.length && left() > 0 && (!browser || typeof VideoEncoder !== "undefined" || st.format() === "gif");

  const Status = (p: { width: number }) => (
    <Box direction="column" gap={4} width={p.width}>
      <Show when={st.loading() === null && st.table()}>
        {(table) => <Label width={p.width} color={c.mutedForeground}>{bt("batchLoaded", { rows: table().rows.length, columns: table().columns.length, source: st.source() || bt("batchPasted") })}</Label>}
      </Show>
      <Show when={st.error()}>{(e) => <Label width={p.width} maxLines={4} color={c.destructive}>{e()}</Label>}</Show>
    </Box>
  );

  return (
    <Dialog
      open={presence.open()}
      onOpenChange={(open, reason) => {
        if (!open && st.preview.now() !== null) {
          st.preview.set(null);
          s.resetInputs();
        }
        presence.onOpenChange(open, reason);
      }}
      entrance="slide"
      title={bt("batchTitle")}
      titleAlign="center"
      drag={dragToClose({ pointer: true, label: t("close") })}
      closeLabel={t("close")}
      width={fit.width}
      padding={metrics.dialogPad}
      bodyHeight={fit.body(metrics.batchBody)}
      onLayout={fit.layout}
      footer={
        <>
          <Button size="sm" variant="secondary" onPress={close}>
            {t("close")}
          </Button>
          <Show
            when={st.step() === "render"}
            fallback={
              <Button size="sm" disabled={!st.table() || !b.fields().length} onPress={() => st.step.set(st.step.now() === "data" ? "fields" : "render")}>
                {bt("batchNext")}
              </Button>
            }
          >
            <Show when={st.running()}>
              <Button size="sm" variant="secondary" onPress={() => st.runner?.cancel()}>
                {bt("batchStop")}
              </Button>
            </Show>
            <Show when={!st.running() && b.progress().failed + b.rows().filter((r) => r.status === "cancelled").length > 0}>
              <Button size="sm" variant="secondary" onPress={b.retry}>
                {bt("batchRetry")}
              </Button>
            </Show>
            <BusyButton
              busy={(st.running() && bt("batchRendering", { done: b.progress().done + 1, total: b.progress().total })) || (st.zipping() && bt("batchZipping"))}
              disabled={!canRender()}
              onPress={() => void b.renderAll()}
            >
              {b.progress().done > 0 && left() > 0 ? bt("batchResume") : bt("batchRender")}
            </BusyButton>
          </Show>
        </>
      }
    >
      <Box direction="column" gap={gap} width={INNER()} onLayout={fit.content}>
        <Tabs
          size="sm"
          variant="pill"
          indicator={tabsIndicator()}
          width={INNER()}
          clip
          items={[
            { value: "data", label: bt("batchStepData") },
            { value: "fields", label: bt("batchStepFields"), disabled: !st.table() },
            { value: "render", label: bt("batchStepRender"), disabled: !st.table() || !b.fields().length },
          ]}
          value={st.step()}
          onValueChange={(v) => st.step.set(v as Step)}
        />
        <Show when={!b.fields().length}>
          <Label width={INNER()} maxLines={4} color={c.warning}>{bt("batchNoFields")}</Label>
        </Show>

        <Show when={st.step() === "data"}>
          <Label width={INNER()} maxLines={3} color={c.mutedForeground}>{bt("batchDataNote")}</Label>
          <ThemeProvider theme={mono}>
            <Input size="sm" label={bt("batchPaste")} placeholder={bt("batchPastePlaceholder")} multiline rows={5} width={INNER()} value={st.paste()} onValueChange={(v) => st.paste.set(v)} />
          </ThemeProvider>
          <HostList orientation="horizontal" scroll="none" gap={8}>
            <Button size="sm" variant="secondary" disabled={!st.paste().trim()} onPress={() => b.take(st.paste.now(), "")}>
              {bt("batchUsePaste")}
            </Button>
            <Button size="sm" variant="secondary" onPress={() => pickDataFile((f) => b.take(f.text, f.name))}>
              {bt("batchOpenFile")}
            </Button>
          </HostList>
          <HostList orientation="horizontal" scroll="none" gap={8} align="end">
            <Input size="sm" label={bt("batchUrl")} placeholder={bt("batchUrlPlaceholder")} width={INNER() - 96} value={st.url()} onValueChange={(v) => st.url.set(v)} onSubmit={() => void loadUrl()} />
            <BusyButton variant="secondary" busy={st.loading() === "url" && bt("batchLoading")} disabled={!isDataUrl(st.url())} onPress={() => void loadUrl()}>
              {bt("batchLoadUrl")}
            </BusyButton>
          </HostList>
          <Status width={INNER()} />
          <Show when={st.table()}>
            {(table) => (
              <Box direction="column" width={INNER()} border={{ width: LINE, color: look.frame }}>
                <Box direction="row" width={INNER() - 2 * LINE} color={c.muted}>
                  <For each={table().columns.slice(0, columnsShown())} keyed={(col) => col}>
                    {(col) => (
                      <Box direction="row" width={columnWidth() - (LINE * 2) / columnsShown()} padding={[4, 6]}>
                        <Label width={columnWidth() - 12 - 1} color={c.foreground}>{col()}</Label>
                      </Box>
                    )}
                  </For>
                </Box>
                <For each={table().rows.slice(0, metrics.batchTableRows)} keyed={(row) => row}>
                  {(row) => (
                    <Box direction="column">
                      <Box width={INNER() - 2 * LINE} height={LINE} color={look.hairline} />
                      <Box direction="row" width={INNER() - 2 * LINE}>
                        <For each={table().columns.slice(0, columnsShown())} keyed={(col) => col}>
                          {(col) => (
                            <Box direction="row" width={columnWidth() - (LINE * 2) / columnsShown()} padding={[4, 6]}>
                              <Label width={columnWidth() - 12 - 1} color={c.mutedForeground}>{cellText(row()[col()])}</Label>
                            </Box>
                          )}
                        </For>
                      </Box>
                    </Box>
                  )}
                </For>
              </Box>
            )}
          </Show>
          <Show when={st.table()}>
            {(table) => (
              <Label width={INNER()} color={c.mutedForeground}>
                {[
                  table().columns.length > columnsShown() ? bt("batchMoreColumns", { count: table().columns.length - columnsShown() }) : "",
                  table().rows.length > metrics.batchTableRows ? bt("batchMoreRows", { count: table().rows.length - metrics.batchTableRows }) : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Label>
            )}
          </Show>
        </Show>

        <Show when={st.step() === "fields"}>
          <Label width={INNER()} maxLines={2} color={c.mutedForeground}>{bt("batchFieldsNote")}</Label>
          <For each={fieldRows()} keyed={(row) => row.join(" ")}>
            {(line) => (
              <HostList orientation="horizontal" scroll="none" gap={gap}>
                <For each={line()} keyed={(name) => name}>
                  {(name) => {
                    const f = () => b.fields().find((x) => x.name === name())!;
                    return (
                      <Select
                        size="sm"
                        width={fieldWidth()}
                        label={`${f().field.label ?? f().name} · ${bt(`batch_${f().field.type}` as BatchKey)}${f().field.required ? ` · ${bt("batchRequired")}` : ""}`}
                        items={[{ value: "\u0000", label: bt("batchUseDefault") }, ...(st.table()?.columns ?? []).map((col) => ({ value: col, label: col }))]}
                        value={b.mapping()[name()] ?? "\u0000"}
                        disabled={st.running()}
                        onValueChange={(v) => {
                          if (v === null) return;
                          st.mapping.set({ ...b.mapping(), [name()]: v === "\u0000" ? null : v });
                          st.run.set([]);
                          b.persist();
                          void b.checkRowImages();
                        }}
                      />
                    );
                  }}
                </For>
              </HostList>
            )}
          </For>
          <Box width={INNER()} height={LINE} color={look.hairline} />
          <Show when={st.checking()}>
            <Working text={bt("batchCheckingImages")} width={INNER()} />
          </Show>
          <Label width={INNER()} maxLines={2} color={b.view()?.invalid.size ? c.warning : c.foreground}>
            {b.view() && !errors().length ? bt("batchAllReady", { count: b.view()!.names.length }) : bt("batchSummary", { ready: (b.view()?.names.length ?? 0) - (b.view()?.invalid.size ?? 0), invalid: b.view()?.invalid.size ?? 0, warnings: warnings() })}
          </Label>
          <For each={errors().slice(0, 12)} keyed={(p) => `${p.row} ${p.field} ${p.code}`}>
            {(p) => <Label width={INNER()} maxLines={2} color={p().severity === "error" ? c.destructive : c.warning}>{problemText(p(), b.fields())}</Label>}
          </For>
          <Show when={errors().length > 12}>
            <Label width={INNER()} color={c.mutedForeground}>{bt("batchMoreProblems", { count: errors().length - 12 })}</Label>
          </Show>
        </Show>

        <Show when={st.step() === "render"}>
          <ThemeProvider theme={mono}>
            <Input
              size="sm"
              label={bt("batchPattern")}
              width={INNER()}
              value={b.pattern()}
              disabled={st.running()}
              error={b.view()?.unknown.length ? bt("batchPatternUnknown", { names: b.view()!.unknown.map((u) => `{${u}}`).join(", ") }) : undefined}
              onValueChange={(v) => {
                st.pattern.set(v);
                st.done.set(st.target.now() === "zip" ? [] : st.done.now());
                b.persist();
              }}
            />
          </ThemeProvider>
          <Label width={INNER()} maxLines={2} color={c.mutedForeground}>{bt("batchPatternNote", { names: ["{n}", ...b.fields().map((f) => `{${f.name}}`)].join(" ") })}</Label>
          <HostList orientation={narrow ? "vertical" : "horizontal"} scroll="none" gap={gap}>
            <Select
              size="sm"
              width={fieldWidth()}
              label={bt("batchFormat")}
              items={BATCH_FORMATS.map((f) => ({ value: f, label: f === "mp4" ? t("exportVideo") : f === "webm" ? t("exportWebm") : t("exportGif") }))}
              value={st.format()}
              disabled={st.running()}
              onValueChange={(v) => {
                if (!v) return;
                st.format.set(v as BatchFormat);
                st.run.set([]);
                st.done.set([]);
                b.persist();
              }}
            />
            <Select
              size="sm"
              width={fieldWidth()}
              label={bt("batchTarget")}
              items={targets()}
              value={st.target()}
              disabled={st.running() || targets().length < 2}
              onValueChange={(v) => {
                if (!v) return;
                st.target.set(v as BatchTarget);
                st.done.set([]);
                b.persist();
              }}
            />
          </HostList>
          <Show when={!s.local}>
            <Label width={INNER()} maxLines={3} color={c.warning}>{bt("batchDemo")}</Label>
          </Show>
          <Show when={s.local && browser && typeof VideoEncoder === "undefined" && st.format() !== "gif"}>
            <Label width={INNER()} maxLines={3} color={c.warning}>{bt("batchNoEncoder")}</Label>
          </Show>
          <Show when={st.folder()}>{(name) => <Label width={INNER()} color={c.mutedForeground}>{bt("batchFolderPicked", { name: name() })}</Label>}</Show>
          <Show when={!st.running() && st.resumed() > 0}>
            <Label width={INNER()} maxLines={2} color={c.mutedForeground}>{st.target() === "folder" ? bt("batchFolderAgain") : bt("batchResumed", { count: st.resumed() })}</Label>
          </Show>
          <Progress
            size="sm"
            width={INNER()}
            label={b.progress().failed ? bt("batchProgressFailed", { done: b.progress().done, total: b.progress().total, failed: b.progress().failed }) : bt("batchProgress", { done: b.progress().done, total: b.progress().total })}
            value={Math.round(b.progress().fraction * 100)}
          />
          <Box direction="column" width={INNER()} border={{ width: LINE, color: look.frame }}>
            <For each={pageRows()} keyed={(i) => i}>
              {(i) => (
                <RowLine
                  index={i()}
                  width={INNER() - 2 * LINE}
                  name={b.view()?.names[i()] ?? ""}
                  state={b.rows()[i()]}
                  problem={(() => {
                    const p = b.view()?.problems.find((x) => x.row === i() && x.severity === "error");
                    return p ? problemText(p, b.fields()) : "";
                  })()}
                  onPreview={() => {
                    b.previewRow(i());
                    props.onPreview();
                  }}
                />
              )}
            </For>
          </Box>
          <Show when={pages() > 1}>
            <HostList orientation="horizontal" scroll="none" gap={8} align="center">
              <IconButton icon={chevronLeft} label={bt("batchPrev")} disabled={st.page() <= 0} onPress={() => st.page.set(Math.max(0, st.page.now() - 1))} />
              <Label color={c.mutedForeground}>{`${Math.min(st.page(), pages() - 1) + 1} / ${pages()}`}</Label>
              <IconButton icon={chevronRight} label={bt("batchNextRow")} disabled={st.page() >= pages() - 1} onPress={() => st.page.set(Math.min(pages() - 1, st.page.now() + 1))} />
            </HostList>
          </Show>
          <Show when={st.zip()}>
            {(z) => (
              <Box direction="column" gap={8} width={INNER()}>
                <Label width={INNER()} maxLines={2} color={c.foreground}>{bt("batchZipReady", { count: st.files.size, file: z().name })}</Label>
                <HostList orientation="horizontal" scroll="none" gap={8}>
                  <Show when={COARSE && canShareFile(z().name, z().blob)}>
                    <Button size="sm" onPress={() => void shareFile(z().name, z().blob)}>
                      {bt("batchShareZip")}
                    </Button>
                  </Show>
                  <Button size="sm" variant="secondary" onPress={() => download(z().name, z().blob)}>
                    {bt("batchDownloadZip")}
                  </Button>
                </HostList>
              </Box>
            )}
          </Show>
          <Label width={INNER()} maxLines={3} color={c.mutedForeground}>{bt("batchCliNote", { pattern: b.pattern() })}</Label>
        </Show>
      </Box>
    </Dialog>
  );
}

/** One row of the run: its number, file, status and a preview button; its first error under it. */
function RowLine(props: { index: number; width: number; name: string; state: RowState | undefined; problem: string; onPreview: () => void }): Element {
  const theme = useTheme();
  const c = theme.colors;
  const look = useLook();
  const num = 40;
  const status = () => Math.min(180, Math.round(props.width * 0.32));
  const name = () => props.width - num - status() - metrics.icon - 3 * 8 - 12;
  const tone = () => (props.state?.status === "failed" || props.state?.status === "invalid" ? c.destructive : props.state?.status === "done" ? c.foreground : c.mutedForeground);
  return (
    <Box direction="column" width={props.width}>
      <Show when={props.index % metrics.batchPageRows !== 0}>
        <Box width={props.width} height={LINE} color={look.hairline} />
      </Show>
      <Box direction="row" align="center" gap={8} padding={[2, 6]} width={props.width}>
        <Label width={num} mono color={c.mutedForeground}>{String(props.index + 1)}</Label>
        <Box direction="column" width={name()}>
          <Label width={name()} mono color={c.foreground}>{props.name}</Label>
          <Show when={props.problem}>
            <Label width={name()} maxLines={2} color={c.destructive}>{props.problem}</Label>
          </Show>
        </Box>
        <Label width={status()} maxLines={2} color={tone()}>{statusText(props.state)}</Label>
        <IconButton icon={eye} label={bt("batchPreviewRow", { row: props.index + 1 })} onPress={() => props.onPreview()} />
      </Box>
    </Box>
  );
}

/**
 * The bar while a row shows in the player: the row's number and file, the rows before and after, play,
 * and the way back to the batch. No scrim: the preview shows whole above it.
 */
export function BatchBar(props: { studio: Studio; onBack: () => void; onClose: () => void }): Element {
  const theme = useTheme();
  const c = theme.colors;
  const s = props.studio;
  const b = useBatch(s);
  const { st } = b;
  const fit = useDialogFit(metrics.dialog);
  const presence = useDialogPresence(() => props.onClose());
  const viewport = useViewport();
  // Kept low on the screen, so the preview above it shows whole.
  const height = cell(0);
  const total = () => b.view()?.names.length ?? 0;
  const at = () => st.preview() ?? 0;
  const close = () => {
    st.preview.set(null);
    s.resetInputs();
    presence.close();
  };
  return (
    <Dialog
      open={presence.open()}
      onOpenChange={(open, reason) => {
        if (!open) {
          st.preview.set(null);
          s.resetInputs();
        }
        presence.onOpenChange(open, reason);
      }}
      scrim={false}
      closeOnPressOutside={false}
      entrance="slide"
      title={bt("batchPreviewing", { row: at() + 1, total: total() })}
      description={b.view()?.names[at()] ?? ""}
      titleAlign="center"
      drag={dragToClose({ pointer: true, label: t("close") })}
      closeLabel={t("close")}
      width={fit.width}
      padding={metrics.dialogPad}
      top={Math.max(metrics.dialogPad, viewport().height - height() - metrics.dialogPad)}
      trap={false}
      onLayout={(l: HostLayout) => height.set(l.height)}
      footer={
        <>
          <Button size="sm" variant="secondary" onPress={close}>
            {t("close")}
          </Button>
          <Button size="sm" onPress={() => presence.close(() => props.onBack(), true)}>
            {bt("batchBack")}
          </Button>
        </>
      }
    >
      <HostList orientation="horizontal" scroll="none" gap={8} align="center" justify="center" width={fit.inner}>
        <IconButton icon={chevronLeft} label={bt("batchPrev")} disabled={at() <= 0} onPress={() => b.previewRow(at() - 1)} />
        <IconButton icon={s.playing() ? pause : play} label={s.playing() ? t("pause") : t("play")} onPress={() => s.toggle()} />
        <IconButton icon={chevronRight} label={bt("batchNextRow")} disabled={at() >= total() - 1} onPress={() => b.previewRow(at() + 1)} />
        <Label color={c.mutedForeground}>{statusText(b.rows()[at()])}</Label>
      </HostList>
    </Dialog>
  );
}
