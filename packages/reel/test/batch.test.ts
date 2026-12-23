// Videos from data: reading CSV and JSON tables, matching columns to input props, checking rows,
// naming files, and running the rows with cancel and retry (a fake renderer). Pure: no browser.
import { describe, expect, it } from "vitest";
import {
  autoMap,
  batchFields,
  batchProgress,
  cellValue,
  checkImages,
  createBatch,
  describeProblem,
  fileNames,
  parseCsv,
  parseTable,
  rowInputs,
  sniffDelimiter,
  TableError,
  unknownPlaceholders,
  type RowState,
} from "../src/shared/batch.ts";
import { boolean, color, date, image, number, select, text } from "../src/schema.ts";
import type { PropsOf } from "../src/index.ts";

const schema = {
  name: text({ label: "Name", required: true }),
  price: number({ min: 0, max: 1000 }),
  currency: select(["USD", "EUR", "VND"]),
  accent: color(),
  photo: image(),
  available: date(),
  isNew: boolean({ label: "New" }),
};
const props = { name: "Chair", price: 10, currency: "USD", accent: "#ff0000", photo: "/a.png", available: "2027-01-15", isNew: false };
const fields = batchFields(props, schema);

describe("reading a table", () => {
  it("reads CSV with quotes, commas, doubled quotes, newlines in quotes, CRLF and a BOM", () => {
    const csv = '\uFEFFname,tagline,price\r\n"Oak chair","Solid, oiled ""by hand""",149\r\n"Two\nlines",x,"1,234.5"\r\n';
    const t = parseTable(csv);
    expect(t.format).toBe("csv");
    expect(t.columns).toEqual(["name", "tagline", "price"]);
    expect(t.rows).toEqual([
      { name: "Oak chair", tagline: 'Solid, oiled "by hand"', price: "149" },
      { name: "Two\nlines", tagline: "x", price: "1,234.5" },
    ]);
  });

  it("keeps Vietnamese text as written (UTF-8, accents)", () => {
    const t = parseTable("tên,giá\nBát gốm men lam,\"320.000\"\nCốc sứ trắng,95000\n");
    expect(t.columns).toEqual(["tên", "giá"]);
    expect(t.rows[0]).toEqual({ tên: "Bát gốm men lam", giá: "320.000" });
    expect(t.rows[1]!["tên"]).toBe("Cốc sứ trắng");
  });

  it("finds the delimiter: comma, semicolon or tab", () => {
    expect(sniffDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(sniffDelimiter("a\tb\n1\t2")).toBe("\t");
    expect(sniffDelimiter('a,"b;c"\n1,2')).toBe(",");
    expect(parseTable("name;price\nA;3,5").rows[0]).toEqual({ name: "A", price: "3,5" });
    expect(parseCsv("a,b\n1,2\n", ",")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("skips blank lines, trims and names duplicate headers apart, and refuses a row with extra cells", () => {
    const t = parseTable("name , name\n\nA,B\n\n");
    expect(t.columns).toEqual(["name", "name 2"]);
    expect(t.rows).toEqual([{ name: "A", "name 2": "B" }]);
    expect(() => parseTable("a,b\n1,2,3")).toThrow(TableError);
    expect(() => parseTable('a\n"open')).toThrow(/quote/);
  });

  it("reads JSON: an array of objects, or an object holding one; nested values as JSON text", () => {
    const t = parseTable('[{"name":"Bát","price":320000,"isNew":true,"tags":["a"]},{"name":"Cốc","extra":null}]');
    expect(t.format).toBe("json");
    expect(t.columns).toEqual(["name", "price", "isNew", "tags", "extra"]);
    expect(t.rows[0]).toMatchObject({ name: "Bát", price: 320000, isNew: true, tags: '["a"]' });
    expect(parseTable('{"rows":[{"a":1}]}').rows).toEqual([{ a: 1 }]);
  });

  it("says why a table does not read", () => {
    expect(() => parseTable("  ")).toThrow(expect.objectContaining({ code: "data-empty" }));
    expect(() => parseTable("name\n")).toThrow(expect.objectContaining({ code: "data-empty" }));
    expect(() => parseTable("[1,2")).toThrow(expect.objectContaining({ code: "data-invalid" }));
    expect(() => parseTable("[1,2]")).toThrow(expect.objectContaining({ code: "data-invalid" }));
  });
});

describe("matching and checking rows", () => {
  it("types the props from the schema (PropsOf)", () => {
    const p: PropsOf<typeof schema> = { ...props, currency: "VND" };
    // @ts-expect-error: not one of the options
    const bad: PropsOf<typeof schema>["currency"] = "GBP";
    expect([p.currency, bad]).toEqual(["VND", "GBP"]);
  });

  it("matches columns by name or label, case, accents and spaces aside", () => {
    const m = autoMap(fields, ["NAME", "Price", "is new", "Available", "other"]);
    expect(m).toEqual({ name: "NAME", price: "Price", currency: null, accent: null, photo: null, available: "Available", isNew: "is new" });
    expect(autoMap(fields, ["New"]).isNew).toBe("New");
  });

  it("turns cells into values of each type", () => {
    const f = Object.fromEntries(fields.map((x) => [x.name, x.field]));
    expect(cellValue(f.price!, "1,234.5")).toEqual({ value: 1000, code: "range" });
    expect(cellValue(f.price!, "3,5")).toEqual({ value: 3.5 });
    expect(cellValue(f.price!, "abc")).toEqual({ code: "type" });
    expect(cellValue(f.isNew!, "có")).toEqual({ value: true });
    expect(cellValue(f.isNew!, "Không")).toEqual({ value: false });
    expect(cellValue(f.isNew!, "maybe")).toEqual({ code: "type" });
    expect(cellValue(f.accent!, "2a9d8f")).toEqual({ value: "#2a9d8f" });
    expect(cellValue(f.accent!, "teal")).toEqual({ code: "type" });
    expect(cellValue(f.currency!, "vnd")).toEqual({ value: "VND" });
    expect(cellValue(f.currency!, "GBP")).toEqual({ code: "option" });
    expect(cellValue(f.available!, "2027-02-30")).toEqual({ code: "type" });
    expect(cellValue(f.available!, "2027-02-01T09:00:00Z")).toEqual({ value: "2027-02-01" });
    expect(cellValue(f.photo!, "photos/4.png")).toEqual({ value: "/photos/4.png" });
    expect(cellValue(f.photo!, "https://example.com/a.jpg")).toEqual({ value: "https://example.com/a.jpg" });
    expect(cellValue(f.photo!, "not an image")).toEqual({ code: "image" });
  });

  it("reports each row's problems; an empty cell keeps the default unless the field is required", () => {
    const t = parseTable("name,price,currency\n,12,EUR\nLamp,-5,\nMug,x,GBP\n");
    const m = autoMap(fields, t.columns);
    const rows = t.rows.map((r, i) => rowInputs(r, i, fields, m));
    expect(rows[0]!.problems).toMatchObject([{ row: 0, field: "name", code: "missing", severity: "error" }]);
    expect(rows[1]!.props).toEqual({ name: "Lamp", price: 0 });
    expect(rows[1]!.problems).toMatchObject([{ field: "price", code: "range", severity: "warning" }]);
    expect(rows[2]!.problems.map((p) => p.code)).toEqual(["type", "option"]);
    expect(describeProblem(rows[2]!.problems[1]!)).toBe('row 3, currency: "GBP" is not one of USD, EUR, VND');
    expect(describeProblem(rows[0]!.problems[0]!)).toBe("row 1, name: required, but empty");
  });

  it("checks each image once and blames every row that uses one that does not load", async () => {
    const t = parseTable("name,photo\nA,/ok.png\nB,/gone.png\nC,/gone.png\n");
    const m = autoMap(fields, t.columns);
    const rows = t.rows.map((r, i) => rowInputs(r, i, fields, m));
    const asked: string[] = [];
    const found = await checkImages(rows, fields, m, async (src) => (asked.push(src), src === "/ok.png"));
    expect(asked.toSorted()).toEqual(["/gone.png", "/ok.png"]);
    expect(found.map((p) => [p.row, p.code])).toEqual([[1, "load"], [2, "load"]]);
  });
});

describe("file names", () => {
  const t = parseTable("name,id,price\nOak chair,7,1\nBát gốm/men lam,8,2\nOak chair,9,3\n,10,4\n");
  const m = autoMap(fields, t.columns);
  const inputs = t.rows.map((r, i) => rowInputs(r, i, fields, m));

  it("fills {field}, {column} and {n}, adds the format's ending, and keeps names apart", () => {
    expect(fileNames("{name}-{id}.mp4", t, inputs, fields)).toEqual(["Oak-chair-7.mp4", "Bát-gốm-men-lam-8.mp4", "Oak-chair-9.mp4", "Chair-10.mp4"]);
    expect(fileNames("{n}-{name}", t, inputs, fields, "webm")).toEqual(["01-Oak-chair.webm", "02-Bát-gốm-men-lam.webm", "03-Oak-chair.webm", "04-Chair.webm"]);
    expect(fileNames("{name}", t, inputs, fields)).toEqual(["Oak-chair.mp4", "Bát-gốm-men-lam.mp4", "Oak-chair-2.mp4", "Chair.mp4"]);
    expect(fileNames("a/b/{n}.gif", t, inputs, fields)[0]).toBe("a-b-01.gif");
    expect(fileNames("{unknown}", t, inputs, fields)[0]).toBe("video-01.mp4");
  });

  it("names the placeholders that are neither a field nor a column", () => {
    expect(unknownPlaceholders("{n}-{Name}-{ID}-{sku}", fields, t.columns)).toEqual(["sku"]);
  });
});

describe("the runner", () => {
  const pending = (n: number): RowState[] => Array.from({ length: n }, () => ({ status: "pending", progress: 0 }));
  let clock = 0;
  const now = () => (clock += 100);

  it("renders every pending row in order, skips invalid and done ones, and reports progress", async () => {
    const order: number[] = [];
    const seen: number[] = [];
    const states: RowState[] = [...pending(2), { status: "invalid", progress: 0 }, { status: "done", progress: 1 }, ...pending(1)];
    const b = createBatch({
      states,
      now,
      async render(i, _signal, progress) {
        order.push(i);
        progress(0.5);
      },
      onChange: (s) => seen.push(batchProgress(s).done),
    });
    await b.run();
    expect(order).toEqual([0, 1, 4]);
    expect(b.states().map((s) => s.status)).toEqual(["done", "done", "invalid", "done", "done"]);
    expect(b.states()[0]!.ms).toBe(100);
    expect(batchProgress(b.states())).toEqual({ done: 4, failed: 0, invalid: 1, left: 0, total: 4, fraction: 1 });
    expect(seen.at(-1)).toBe(4);
  });

  it("runs a few at once with concurrency", async () => {
    let at = 0;
    let most = 0;
    const b = createBatch({
      states: pending(6),
      concurrency: 3,
      async render() {
        most = Math.max(most, ++at);
        await new Promise((r) => setTimeout(r, 5));
        at--;
      },
    });
    await b.run();
    expect(most).toBe(3);
    expect(batchProgress(b.states()).done).toBe(6);
  });

  it("cancel stops the row rendering and leaves the rest pending; retry renders failed and cancelled rows", async () => {
    let calls = 0;
    const b = createBatch({
      states: pending(4),
      render(i, signal) {
        calls++;
        if (i === 0) return Promise.reject(new Error("encoder closed"));
        if (i === 1 && calls === 2) {
          return new Promise((_, reject) => {
            signal.addEventListener("abort", () => reject(new Error("aborted")));
            queueMicrotask(() => b.cancel());
          });
        }
        return Promise.resolve();
      },
    });
    await b.run();
    expect(b.states().map((s) => s.status)).toEqual(["failed", "cancelled", "pending", "pending"]);
    expect(b.states()[0]!.error).toBe("encoder closed");
    expect(b.running).toBe(false);
    await b.retry();
    expect(b.states().map((s) => s.status)).toEqual(["failed", "done", "done", "done"]);
    expect(batchProgress(b.states())).toMatchObject({ done: 3, failed: 1, left: 0 });
  });
});
