import { expect, test } from "vitest";
import { batchEn, batchVi } from "../i18n/batch.ts";
import {
  batchView,
  defaultPattern,
  fieldsOf,
  keepMapping,
  parseTable,
  readSettings,
  sourceOfUrl,
  startStates,
  writeSettings,
  KEEP_TEXT,
  type BatchSettings,
} from "./batch.ts";
import type { StudioConfig } from "../api/types.ts";

const config = {
  props: { name: "Chair", price: 10, isNew: false },
  schema: { name: { type: "text", required: true }, price: { type: "number", min: 0 }, isNew: { type: "boolean" } },
} as unknown as StudioConfig;
const fields = fieldsOf(config);

test("the Batch's strings: both languages, the same values to fill in", () => {
  expect(Object.keys(batchVi).toSorted()).toEqual(Object.keys(batchEn).toSorted());
  const holes = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).toSorted();
  for (const [key, text] of Object.entries(batchEn)) expect(holes(batchVi[key as keyof typeof batchEn]), key).toEqual(holes(text));
});

test("a new batch names files by row number and the required text field", () => {
  expect(fields.map((f) => f.name)).toEqual(["name", "price", "isNew"]);
  expect(defaultPattern(fields)).toBe("{n}-{name}");
  expect(defaultPattern([])).toBe("{n}");
});

test("the view: props, problems, names, rows with errors and unknown placeholders", () => {
  const table = parseTable("name,price,new\nLamp,12,yes\n,x,no\n");
  const v = batchView(table, fields, keepMapping({ isNew: "new" }, fields, table.columns), "{n}-{name}-{sku}", "webm");
  expect(v.inputs[0]!.props).toEqual({ name: "Lamp", price: 12, isNew: true });
  expect(v.problems.map((p) => [p.row, p.field, p.code])).toEqual([[1, "name", "missing"], [1, "price", "type"]]);
  expect(v.invalid).toEqual(new Set([1]));
  expect(v.names).toEqual(["01-Lamp.webm", "02-Chair.webm"]);
  expect(v.unknown).toEqual(["sku"]);
});

test("a kept mapping holds the person's choices and matches again what went away", () => {
  const columns = ["Name", "cost"];
  expect(keepMapping({ name: null, price: "cost", isNew: "gone" }, fields, columns)).toEqual({ name: null, price: "cost", isNew: null });
  expect(keepMapping({}, fields, columns)).toEqual({ name: "Name", price: null, isNew: null });
});

test("a resumed batch skips the rows written before and keeps failures to retry", () => {
  const s = startStates(4, new Set([2]), [0], [{ status: "done", progress: 1, ms: 300 }, { status: "failed", progress: 0, error: "x" }]);
  expect(s).toEqual([
    { status: "done", progress: 1, ms: 300 },
    { status: "failed", progress: 0, error: "x" },
    { status: "invalid", progress: 0 },
    { status: "pending", progress: 0 },
  ]);
});

test("settings are kept and read back; data too large is left out; bad settings read as none", () => {
  const s: BatchSettings = { source: "rows.csv", text: "a\n1", mapping: { name: "a", price: null }, pattern: "{n}", format: "gif", target: "folder", done: [0, 2] };
  expect(readSettings(writeSettings(s))).toEqual(s);
  expect(readSettings(writeSettings({ ...s, text: "x".repeat(KEEP_TEXT + 1) }))!.text).toBe("");
  expect(readSettings("{")).toBeNull();
  expect(readSettings(JSON.stringify({ ...s, format: "avi" }))).toBeNull();
  expect(readSettings(JSON.stringify({ ...s, done: [1, -1, "2", 3.5] }))!.done).toEqual([1]);
});

test("an address's data is named by its file", () => {
  expect(sourceOfUrl("https://example.com/data/rows.csv?x=1")).toBe("rows.csv");
  expect(sourceOfUrl("https://example.com/")).toBe("example.com");
});
