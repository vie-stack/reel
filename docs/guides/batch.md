# Videos from data

[Tiếng Việt](batch-vi.md)

One composition and a table, one row per video, make one video per row: a card for each product, a
greeting for each person, a weekly report for each team. The composition says which values a row
can change (its input props and their types); the table gives them. It runs from the command line,
in CI, or in Reel Studio's browser with no server.

## 1. A template with typed fields

```ts
import { defineComposition } from "@js-stack/reel";
import { boolean, color, date, image, number, select, text, type PropsOf } from "@js-stack/reel/schema";

const schema = {
  name: text({ label: "Name", required: true }),
  price: number({ min: 0 }),
  currency: select(["USD", "EUR", "VND"]),
  accent: color(),
  photo: image(),               // /photos/1.png from public/, or an https:// address
  available: date(),            // YYYY-MM-DD
  isNew: boolean({ label: "New" }),
};
const props: PropsOf<typeof schema> = {
  name: "Oak side chair", price: 149, currency: "USD", accent: "#e76f51",
  photo: "/photos/3.png", available: "2027-01-15", isNew: true,
};

export default defineComposition({
  width: 1080, height: 1080, fps: 30, durationInFrames: 120, props, schema,
  setup(stage, p) {
    // p.name is a string, p.price a number, p.currency "USD" | "EUR" | "VND", p.isNew a boolean.
  },
});
```

`props` are the defaults (what the card shows with no data); `schema` gives each a type.
`PropsOf<typeof schema>` types them for TypeScript. `required: true` means a row must fill it.
The [product cards example](../../examples/product-cards/) is a whole one.

## 2. The data

A CSV with a header row, or a JSON array of objects, one per video:

```csv
name,tagline,price,currency,accent,photo,available,isNew
Oak side chair,"Solid wood, oiled by hand",149,USD,#e76f51,/photos/3.png,2027-01-15,yes
Bát gốm men lam,Gốm nung thủ công,"320,000",VND,2a9d8f,photos/1.png,2027-02-01,không
```

- Columns fill the fields of the same name or label (case, accents, spaces aside). A field with no
  column, or an empty cell, keeps its default; a `required` one is then an error.
- CSV: comma, semicolon or tab; quotes doubled inside quotes; line breaks inside quotes; UTF-8
  (a BOM is fine). JSON: an array, or an object holding one; a nested value arrives as JSON text.
- Values are read as people write them: `1,234.5` and `3,5` are numbers, `yes`/`no`, `1`/`0`,
  `có`/`không` booleans, a color with or without `#`, a choice in any case, a date's day out of a
  date and time, a bare `photos/1.png` as `/photos/1.png`.

## 3. From the command line

```sh
reel check  scene.ts --data rows.csv --strict                          # every row: 0 errors, 0 warnings
reel render scene.ts --data rows.csv --out out/cards --name '{n}-{name}.mp4'
```

Each row is checked first: a value of the wrong type, a required value missing or an image that does
not load is printed with its row and field (`row 3, currency: "GBP" is not one of USD, EUR, VND`) and
the row is skipped; the others render. `--name` fills `{field}`, `{column}` and `{n}` (the row's
number, `01`), and its ending (`.mp4`, `.webm`, `.gif`) picks the format. The folder gets the videos
and `batch.json`: each row's file, values, problems, status and time. The exit code is 1 when a row
was skipped or failed, so CI notices.

Rows render one after another in one browser (about 0.3 s for a 4 s card on a laptop);
`--concurrency 4` renders four at once. `--data` also takes an `https://` address.

### In GitHub Actions

```yaml
name: videos
on: { workflow_dispatch: {}, push: { paths: ["videos/**"] } }
jobs:
  render:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci                    # @js-stack/reel in devDependencies
      - run: npx playwright install --with-deps chromium-headless-shell
      - run: npx reel check videos/scene.ts --data videos/rows.csv --strict
      - run: npx reel render videos/scene.ts --data videos/rows.csv --out out/videos
      - uses: actions/upload-artifact@v4
        with: { name: videos, path: out/videos }
```

## 4. In Reel Studio

Open the composition, then **Inputs** → **Videos from data**. Three steps:

1. **Data**: paste CSV or JSON, open a file, or load an address (its site must let other pages read
   it). The first rows show as a table.
2. **Fields**: each field's column, matched by name; pick another, or **Default** to keep the
   composition's value. Below, every problem by row and field, in plain words; images are loaded
   once each to check them.
3. **Render**: the file names (`{n}-{name}` to start), the format (video, WebM, GIF), and where the
   files go: a **zip** that downloads, a **folder** you pick (where the browser can write to one), or,
   in `reel studio`, the project's `out/batch/`. **Render all** renders each row in turn with the
   studio's own export (WebCodecs in the browser); the list shows each row's progress, time or error.
   **Stop** stops after the row in progress, **Retry failed** renders failed and stopped rows again,
   and the eye button shows a row in the player, with the rows before and after a press away.

The studio keeps the data, the columns, the names and the rows already written to a folder or the
project for the next visit: after a reload, **Resume** renders only what is left (a folder is checked
again for the files it has). On a phone the same three steps open as a sheet; previewing a row and
rendering work the same.

Rows with errors are never rendered; fix them in the data and load it again.
