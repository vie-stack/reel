import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { APP_FONT } from "../../vendor/tv-ui/packages/app/src/font.ts";
import { tvApp } from "../../vendor/tv-ui/packages/app/src/vite.ts";

const src = (path) => fileURLToPath(new URL(path, import.meta.url));
const tvui = (path) => src(`../../vendor/tv-ui/${path}`);
const stack = (path) => tvui(`vendor/stack/packages/${path}`);
const shim = (name) => src(`src/api/browser/shims/${name}.ts`);
// The raw binding of rolldown's WASM build: its parser, which the package does not export on its own.
const rolldownBinding = fileURLToPath(new URL("dist/rolldown-binding.wasi-browser.js", import.meta.resolve("@rolldown/browser/package.json")));

// tv-ui's app preset (@tv-ui/app/vite) for @tv-ui/adapter-viestack: Solid's JSX, the page's CSS and
// meta, the font and the build target. `workspace` runs the @tv-ui packages from source in the
// vendor/tv-ui submodule, and the renderer runs from tv-ui's own copy of it, so there is no build
// step before `pnpm studio:dev`. (reel's players draw with reel's own pinned renderer, in a page of
// their own: the two never meet.)
//
// In development the API of a running studio is proxied: start one with
// `pnpm reel studio --port 3777`, or set REEL_STUDIO_URL.
// The interface's web font family: `UI_FONT` in src/theme.ts, the name the start loads the font under.
const UI_FONT = "Geist";

const studio = process.env.REEL_STUDIO_URL ?? "http://127.0.0.1:3777";
const proxy = { target: studio, changeOrigin: true, headers: { origin: studio } };

/**
 * Eliminates startup waterfalls in both server and static modes:
 * - sets `data-theme` and `lang` synchronously before first paint so the splash matches the saved theme/language;
 * - preloads the UI web font (tv-ui's, which the Vite preset copies into the build and the start
 *   loads) in parallel with the entry bundle, and names it for the splash's CSS;
 * - starts fetching `compositions.json` (static) or `/api/compositions` (server) in `<head>` while JS downloads.
 */
function studioBoot() {
  let base = "./";
  const isStatic = process.env.VITE_REEL_STATIC === "1";
  return {
    name: "reel-studio:boot",
    configResolved(resolved) {
      base = resolved.base;
    },
    transformIndexHtml() {
      const root = base.endsWith("/") ? base : `${base}/`;
      const dataUrl = isStatic ? `${root}compositions.json` : "/api/compositions";
      const bootScript = [
        "(() => {",
        "  try {",
        '    const t = localStorage.getItem("reel-studio.theme");',
        '    if (t === \'"light"\' || t === "light") document.documentElement.dataset.theme = "light";',
        '    const l = localStorage.getItem("reel-studio.lang");',
        '    if (l === \'"vi"\' || l === "vi") document.documentElement.lang = "vi";',
        "  } catch {}",
        `  globalThis.reelBoot = fetch(${JSON.stringify(dataUrl)}).then((r) => (r.ok ? r.json() : null)).catch(() => null);`,
        "})();",
      ].join("\n");
      const font = `${root}fonts/${APP_FONT}.woff`;
      return [
        { tag: "script", children: bootScript, injectTo: "head-prepend" },
        { tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff", crossorigin: "", href: font }, injectTo: "head" },
        { tag: "style", children: `@font-face { font-family: ${UI_FONT}; src: url(${JSON.stringify(font)}) format("woff"); font-display: swap; }`, injectTo: "head" },
      ];
    },
  };
}

/**
 * Fails the build when a `<link rel="preload">` or `"modulepreload"` of the built page names a file
 * the build does not hold: a preload of a font the build no longer ships is a 404 on every visit.
 */
function preloadsExist() {
  let base = "/";
  let outDir = "";
  return {
    name: "reel-studio:preloads-exist",
    apply: "build",
    configResolved(resolved) {
      base = resolved.base;
      outDir = resolved.build.outDir;
    },
    closeBundle: {
      order: "post",
      handler() {
        const page = join(outDir, "index.html");
        if (!existsSync(page)) return;
        const html = readFileSync(page, "utf8");
        const missing = [];
        for (const [link] of html.matchAll(/<link\b[^>]*>/g)) {
          if (!/\brel=["']?(?:module)?preload\b/.test(link)) continue;
          const href = /\bhref=["']?([^"'\s>]+)/.exec(link)?.[1];
          if (!href || /^[a-z]+:/i.test(href)) continue;
          const path = href.startsWith(base) ? href.slice(base.length) : href.replace(/^\.?\//, "");
          if (!existsSync(join(outDir, path.split(/[?#]/)[0]))) missing.push(href);
        }
        if (missing.length) throw new Error(`index.html preloads files the build does not have: ${missing.join(", ")}`);
      },
    },
  };
}

export default defineConfig({
  plugins: [tvApp({ adapter: "viestack", baseEnv: "REEL_STUDIO_BASE", background: "#101010", workspace: tvui(".") }), studioBoot(), preloadsExist()],
  resolve: {
    alias: [
      { find: /^@tv-ui\/adapter-test$/, replacement: tvui("packages/adapter-test/src/index.ts") },
      { find: /^@js-stack\/renderer$/, replacement: stack("renderer/src/index.ts") },
      { find: /^@js-stack\/renderer\/(.+)$/, replacement: stack("renderer/src/$1.ts") },
      { find: /^@vie-stack\/focus$/, replacement: stack("focus/src/index.ts") },
      // Browser projects (src/api/browser) run reel's studio code from packages/reel in the page: its
      // Node modules are the page's own small versions of them (tsconfig.json says the same).
      { find: /^node:fs$/, replacement: shim("fs") },
      { find: /^node:path$/, replacement: shim("path") },
      { find: /^node:crypto$/, replacement: shim("crypto") },
      { find: /^rolldown\/utils$/, replacement: shim("rolldown-utils") },
      { find: /^reel-rolldown-binding$/, replacement: rolldownBinding },
    ],
    // One copy of Solid for the app, tv-ui and the renderer.
    dedupe: ["solid-js", "@solidjs/universal", "@solidjs/web"],
  },
  server: { proxy: { "/api": proxy, "/events": proxy } },
  build: { chunkSizeWarningLimit: 900, target: "es2022" },
  // The WASM builds' workers are ES modules.
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@rolldown/browser", "@solidjs/compiler-wasm32-wasi"] },
  // Tests take Solid's client build (the default node condition picks its non-reactive server build).
  ssr: { resolve: { conditions: ["browser", "development"] } },
  test: { include: ["src/**/*.test.{ts,tsx}"], server: { deps: { inline: [/solid-js/, /@solidjs/] } } },
});
