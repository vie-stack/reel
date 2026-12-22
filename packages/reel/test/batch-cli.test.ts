// `reel render --data` and `reel check --data` from the command line, as a CI job runs them: the
// product cards example and three rows (one of them Vietnamese, one with a quoted comma) make three
// videos, each with its own values, and every row passes `reel check`. Needs a Chrome; skipped
// without one.
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { ALL_FORMATS, FilePathSource, Input } from "mediabunny";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findChrome } from "../src/node/cdp.ts";

const run = promisify(execFile);
const bin = fileURLToPath(new URL("../bin/reel.js", import.meta.url));
const example = fileURLToPath(new URL("../../../examples/product-cards/", import.meta.url));
const hasChrome = (() => {
  try {
    findChrome();
    return true;
  } catch {
    return false;
  }
})();

const ROWS = [
  "name,tagline,price,currency,accent,photo,isNew,language,sku",
  'Oak side chair,"Solid wood, oiled by hand",149,USD,#e76f51,/photos/3.png,yes,en,A-1',
  "Bát gốm men lam,Gốm nung thủ công,\"320,000\",VND,2a9d8f,photos/1.png,không,vi,B-2",
  "Brass desk lamp,Warm light,89.5,eur,#e9c46a,/photos/2.png,1,en,C-3",
].join("\n");

describe.skipIf(!hasChrome)("reel render --data", { timeout: 120_000 }, () => {
  let dir: string;
  const reel = async (...args: string[]) => {
    try {
      const r = await run(process.execPath, [bin, ...args, "--json"], { cwd: dir, maxBuffer: 1 << 24 });
      return { code: 0, body: JSON.parse(r.stdout.trim().split("\n").at(-1)!) };
    } catch (e) {
      const r = e as { code: number; stdout: string; stderr: string };
      return { code: r.code, body: JSON.parse(r.stdout.trim().split("\n").at(-1) || "{}"), stderr: r.stderr };
    }
  };

  beforeAll(async () => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), "reel-test-batch-")));
    cpSync(example, dir, { recursive: true, filter: (src) => !src.includes("/public") });
    await run(process.execPath, [join(dir, "tools/photos.mjs")], { cwd: dir });
    writeFileSync(join(dir, "rows.csv"), ROWS);
  }, 60_000);

  afterAll(async () => {
    await run(process.execPath, [bin, "stop"], { cwd: dir }).catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  });

  it("renders one video per row, named from the row, with a report", async () => {
    const { code, body } = await reel("render", "scene.ts", "--data", "rows.csv", "--out", "out/cards", "--name", "{n}-{name}-{sku}.mp4");
    expect(code).toBe(0);
    expect(body.ok).toBe(true);
    expect(body.summary).toEqual({ rows: 3, done: 3, failed: 0, invalid: 0 });
    const files = readdirSync(join(dir, "out/cards")).toSorted();
    expect(files).toEqual(["01-Oak-side-chair-A-1.mp4", "02-Bát-gốm-men-lam-B-2.mp4", "03-Brass-desk-lamp-C-3.mp4", "batch.json"]);
    // Each row's values as its props, read and typed from the schema.
    expect(body.rows.map((r: { props: Record<string, unknown> }) => r.props)).toEqual([
      { name: "Oak side chair", tagline: "Solid wood, oiled by hand", price: 149, currency: "USD", accent: "#e76f51", photo: "/photos/3.png", isNew: true, language: "en" },
      { name: "Bát gốm men lam", tagline: "Gốm nung thủ công", price: 320000, currency: "VND", accent: "#2a9d8f", photo: "/photos/1.png", isNew: false, language: "vi" },
      { name: "Brass desk lamp", tagline: "Warm light", price: 89.5, currency: "EUR", accent: "#e9c46a", photo: "/photos/2.png", isNew: true, language: "en" },
    ]);
    expect(JSON.parse(readFileSync(join(dir, "out/cards/batch.json"), "utf8")).rows).toHaveLength(3);
    // Three real videos of the composition's length, each different from the others.
    const sizes = new Set<number>();
    for (const f of files.filter((f) => f.endsWith(".mp4"))) {
      const input = new Input({ source: new FilePathSource(join(dir, "out/cards", f)), formats: ALL_FORMATS });
      expect(await input.computeDuration()).toBeCloseTo(4, 0);
      input.dispose();
      sizes.add(statSync(join(dir, "out/cards", f)).size);
    }
    expect(sizes.size).toBe(3);
  });

  it("checks every row: no errors and no warnings", async () => {
    const { code, body } = await reel("check", "scene.ts", "--data", "rows.csv", "--out", "out/check", "--strict");
    expect(code).toBe(0);
    expect(body.summary).toMatchObject({ rows: 3, done: 3, check: { errors: 0, warnings: 0 } });
    expect(existsSync(join(dir, "out/check/check.json"))).toBe(true);
  });

  it("skips rows with errors in the data and says which, with exit 1", async () => {
    writeFileSync(join(dir, "bad.csv"), "name,price,currency\n,1,USD\nMug,x,GBP\nCup,2,USD\n");
    const { code, body } = await reel("render", "scene.ts", "--data", "bad.csv", "--out", "out/bad");
    expect(code).toBe(1);
    expect(body.summary).toEqual({ rows: 3, done: 1, failed: 0, invalid: 2 });
    expect(body.rows[1].problems.map((p: { code: string }) => p.code)).toEqual(["type", "option"]);
    expect(readdirSync(join(dir, "out/bad")).toSorted()).toEqual(["03-Cup.mp4", "batch.json"]);
  });

  it("refuses data with no matching column, and --out without --data", async () => {
    writeFileSync(join(dir, "none.csv"), "foo,bar\n1,2\n");
    const none = await reel("render", "scene.ts", "--data", "none.csv");
    expect(none.code).toBe(1);
    expect(none.body.error.code).toBe("data-invalid");
    const usage = await reel("render", "scene.ts", "--out", "x");
    expect(usage.code).toBe(2);
  });
});
