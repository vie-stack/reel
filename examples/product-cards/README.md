# Product cards

One video per row of a table: a 4 s square card (1080x1080, 30 fps) for each product in
`rows.csv` (or the same rows in `rows.json`). Every value is an input prop with a typed field in
`schema`: the name (required), a tagline, the price (a number) and its currency (a choice), an
accent color, a photo, the day it is available (a date), whether it is new, and the language of
its labels. The photo comes in, the name and tagline rise, the price counts up and a "new" badge
shows when the row says so. The products are made up; `tools/photos.mjs` draws their photos into
`public/photos/` (nothing is downloaded).

```sh
node examples/product-cards/tools/photos.mjs                     # the photos, once
pnpm reel check examples/product-cards/scene.ts --data examples/product-cards/rows.csv --strict
pnpm reel render examples/product-cards/scene.ts --data examples/product-cards/rows.csv \
  --out out/cards --name '{n}-{name}.mp4'
```

The second command checks each row as `reel check` does (0 errors, 0 warnings); the third writes
`out/cards/01-Oak-side-chair.mp4` and three more, and `out/cards/batch.json` with each row's
values, problems and time. Without `--data`, the card shows its defaults (the first row).

In Reel Studio: open the scene, then **Inputs** → **Videos from data**, and paste `rows.csv` or
open it. The rows show as a table, the columns are matched to the fields by name, each row is
checked, and **Render all** makes the videos in the browser (a zip, a folder, or the project's
`out/batch/`). The [Videos from data guide](../../docs/guides/batch.md) has the whole flow.

**Change**: `rows.csv`. Rows with Vietnamese text, a quoted comma, a price written `95,000`, a bare
`photos/4.png` and `có` for yes are there on purpose: the reader takes them as people write them.

## License

This example is under MIT-0 (MIT No Attribution): copy it into your project, change it and keep it
closed, with no notice to keep. reel itself is under the AGPL-3.0 (or a commercial license); the
videos you render are yours.
