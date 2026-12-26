// The studio on a phone (390x844 and 360x780), a phone held sideways (844x390) and a tablet
// (820x1180), in a real browser with a touch screen: the layouts, every control on the bars a
// finger's size (44 pixels or more) and inside the window, the panels in the timeline's place, the
// scrubber, the tools sheet, the on-screen keyboard, a finger dragging a layer, two fingers zooming
// the preview, a long press for the layer menu, clips and keyframes dragged by touch onto the
// playhead, the preview's quality and the canvas's pixel ratio; a Select and a close button in a
// dialog, a dialog that scrolls on a phone held sideways; and each name of the tab bars and the tools
// sheet centered under its icon and drawn whole, in English and Vietnamese, from 360 to 430 wide. It needs the built app
// (`pnpm build:studio`) and a Chrome, and is skipped without one.
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { findChrome, launchChrome, type CdpBrowser, type CdpPage } from "../src/node/cdp.ts";
import { startPreview, studioAppDir, type Preview } from "../src/node/preview.ts";

const ready = (() => {
  try {
    findChrome();
    return studioAppDir() !== null;
  } catch {
    return false;
  }
})();

const SCENE = `import { defineComposition, interpolate } from "@js-stack/reel";

export default defineComposition({
  width: 640,
  height: 360,
  fps: 30,
  durationInFrames: 120,
  background: "#101010",
  setup(stage) {
    const box = stage.node({ name: "box", x: 100, y: 100, w: 160, h: 100, color: "#3366ff" });
    stage.sequence({ from: 30, durationInFrames: 40 }, (s) => {
      s.node({ name: "label", x: 360, y: 200, w: 200, h: 60, color: "#ff6633" });
    });
    return (frame) => {
      box.alpha = interpolate(frame, [0, 60], [0.5, 1]);
    };
  },
});
`;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Point {
  x: number;
  y: number;
}
/** What a control draws inside it: an icon's box, or a text's ink and the lines it drew. */
interface Ink extends Rect {
  kind: "icon" | "text";
  text?: string;
  drawn?: string;
}

/** The tab bar's names, in each language. */
const TAB_NAMES = {
  en: ["Timeline", "Layers", "Inputs", "Presets", "Ask AI", "Code"],
  vi: ["Thời gian", "Lớp", "Đầu vào", "Mẫu", "Hỏi AI", "Mã"],
};
/** The tablet's panel tabs, in each language. */
const TABLET_TABS = {
  en: ["Layers", "Inspector", "Assets", "Files", "Inputs", "Presets", "Ask AI", "Code"],
  vi: ["Lớp", "Thuộc tính", "Tư liệu", "Tệp", "Đầu vào", "Mẫu", "Hỏi AI", "Mã"],
};
/** The Tools sheet's buttons with an icon over their name, in each language. */
const TOOL_NAMES = {
  en: ["Safe area", "Zoom out", "Fit", "Zoom in", "Snapping", "Split", "Marker", "Start", "End", "Sound on"],
  vi: ["Vùng an toàn", "Thu nhỏ", "Vừa khung", "Phóng to", "Bắt dính", "Cắt đôi", "Dấu mốc", "Đầu", "Cuối", "Có tiếng"],
};

describe.skipIf(!ready)("the studio on touch screens", { timeout: 120_000 }, () => {
  let dir: string;
  let file: string;
  let studio: Preview;
  let browser: CdpBrowser;
  let page: CdpPage;
  const errors: string[] = [];
  const source = () => readFileSync(file, "utf8");

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const until = async (what: string, is: () => boolean | Promise<boolean>, ms = 30_000) => {
    for (const start = Date.now(); Date.now() - start < ms; await wait(50)) if (await is()) return;
    const state = await page?.evaluate("JSON.stringify({ error: globalThis.__studio?.error(), loading: globalThis.__studio?.loading(), form: globalThis.__studioViews?.form() })").catch(String);
    throw new Error(`timed out: ${what}; page: ${state}; errors: ${errors.join("; ")}`);
  };
  const inPage = (what: string, expression: string, ms?: number) => until(what, () => page.evaluate<boolean>(`!!(${expression})`).catch(() => false), ms);
  // A label that starts with "=" is matched whole, others by their start.
  const find = (label: string) => (label.startsWith("=") ? `__studioPlace(${JSON.stringify(label.slice(1))}, true)` : `__studioPlace(${JSON.stringify(label)})`);
  const place = (label: string) => page.evaluate<Rect | null>(find(label));
  /**
   * Where a label is once it has stopped moving (a sheet slides in). One below the window has not started yet: a
   * dialog waits there until its height is known.
   */
  const settled = async (label: string): Promise<Rect> => {
    await inPage(`"${label}" on the screen`, find(label));
    const bottom = await page.evaluate<number>("innerHeight");
    let r = await place(label);
    for (let i = 0; i < 40; i++) {
      await wait(100);
      const again = await place(label);
      if (again && r && again.y < bottom && JSON.stringify(again) === JSON.stringify(r)) break;
      r = again;
    }
    if (!r) throw new Error(`"${label}" left the screen`);
    return r;
  };
  const middle = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: Point[]) =>
    page.call("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, id) => ({ x: Math.round(p.x), y: Math.round(p.y), id, radiusX: 4, radiusY: 4, force: 1 })) });
  const tap = async (label: string) => {
    const at = middle(await settled(label));
    await touch("touchStart", [at]);
    await touch("touchEnd", []);
  };
  /** One finger from `a` to `b`, in small steps as a finger moves. */
  const drag = async (a: Point, b: Point, steps = 12) => {
    await touch("touchStart", [a]);
    for (let i = 1; i <= steps; i++) {
      await touch("touchMove", [{ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps }]);
      await wait(16);
    }
    await wait(60);
    await touch("touchEnd", []);
  };
  const longPress = async (at: Point) => {
    await touch("touchStart", [at]);
    await wait(800);
    await touch("touchEnd", []);
  };
  const idle = () => inPage("no write going on", "!__studio.busy() && !__studio.loading()");

  /** The least side of a finger's target on the bars, without the tap's reach. */
  const TARGET = 44;
  /**
   * Every control on the bars is at least a finger's target, every enabled control is inside the
   * window, and the page does not scroll sideways. `bars` are the labels on the bars (a label that
   * starts with "=" is matched whole); list rows and the timeline's track buttons keep their own size.
   */
  const fingerSized = async (width: number, height: number, bars: string[]) => {
    for (const label of bars) {
      const r = await settled(label);
      expect(Math.min(r.width, r.height), label).toBeGreaterThanOrEqual(TARGET);
      expect(r.x, label).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width, label).toBeLessThanOrEqual(width);
      expect(r.y + r.height, label).toBeLessThanOrEqual(height);
    }
    const targets = await page.evaluate<Array<Rect & { label: string }>>("__studioTargets()");
    const outside = targets.filter((r) => r.x < -0.5 || r.y < -0.5 || r.x + r.width > width + 0.5 || r.y + r.height > height + 0.5).map((r) => r.label);
    expect(outside).toEqual([]);
    expect(await page.evaluate<number>("document.documentElement.scrollWidth")).toBe(width);
  };
  /**
   * Each control's name is drawn whole (every line as it was given, no ellipsis, the lines making up
   * the name) and centered: each line under the control's icon, their middles within a pixel, or in
   * the control when it has none; and inside the control and the window.
   */
  const namesCentered = async (labels: string[], width: number) => {
    for (const label of labels) {
      // A tab's label goes on after its name (", tab, 1 of 4"): it is matched by its start.
      const tab = label.endsWith(", tab");
      const box = await settled(tab ? `${label},` : `=${label}`);
      const ink = await page.evaluate<Ink[] | null>(`__studioInk(${JSON.stringify(tab ? `${label},` : label)}, ${!tab})`);
      expect(ink, label).not.toBeNull();
      const lines = ink!.filter((i) => i.kind === "text");
      const icons = ink!.filter((i) => i.kind === "icon");
      expect(lines.length, label).toBeGreaterThan(0);
      expect(lines.map((l) => l.drawn).join(" "), label).toBe(label.replace(/, tab$/, ""));
      const want = icons.length > 0 ? icons[0]!.x + icons[0]!.width / 2 : box.x + box.width / 2;
      for (const line of lines) {
        const mid = line.x + line.width / 2;
        expect(Math.abs(mid - want), `${label}: "${line.drawn}" at ${mid}, ${icons.length ? "icon" : "control"} at ${want}`).toBeLessThanOrEqual(1);
        expect(line.x, label).toBeGreaterThanOrEqual(Math.max(0, box.x));
        expect(line.x + line.width, label).toBeLessThanOrEqual(Math.min(width, box.x + box.width));
      }
    }
  };
  const setLang = (lang: "en" | "vi") => page.evaluate(`__studioSettings.setLang(${JSON.stringify(lang)}).then(() => true)`);
  /** The tab bar's names centered under their icons, in English, then in Vietnamese switched in place. */
  const tabNamesCentered = async (width: number) => {
    await namesCentered(TAB_NAMES.en, width);
    await setLang("vi");
    try {
      await namesCentered(TAB_NAMES.vi, width);
    } finally {
      await setLang("en");
    }
  };

  /** The labels on a phone's bars: the top bar, the playback bar and the tab bar. */
  const PHONE_BARS = ["pop-up button", "Undo", "=Export", "=More", "Playhead", "=One frame back", "=Play", "=One frame on", "Loop", "=Tools", "=Timeline", "=Layers", "=Inputs", "=Presets", "=Ask AI", "=Code"];

  /** Opens the studio as a device of that size with a touch screen. */
  const device = async (width: number, height: number, scale = 2) => {
    await page.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: true });
    await page.call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await page.navigate(studio.url);
    await inPage("the settings", "globalThis.__studioSettings");
    await setLang("en");
    await inPage("the scene", "globalThis.__studio?.index()?.all.length > 0", 30_000);
    await inPage("the splash gone", "!document.getElementById('splash')");
    await idle();
  };

  beforeAll(async () => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), "reel-test-studio-mobile-")));
    file = join(dir, "scene.ts");
    writeFileSync(file, SCENE);
    studio = await startPreview({ paths: [file], port: 0, cacheDir: join(dir, ".reel/cache"), check: false, page: "studio" });
    browser = await launchChrome(findChrome());
    page = await browser.newPage();
    page.onLog((type, text) => type === "error" && errors.push(text));
  }, 90_000);

  afterAll(async () => {
    await browser?.close();
    await studio?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  describe("a phone (390x844)", () => {
    beforeAll(() => device(390, 844), 60_000);
    // Each test starts with the sheet closed and the picture fitted, whatever the one before left.
    beforeEach(async () => {
      await page.evaluate("__studioViews.panel.set(null); __studioViews.preview.set({ zoom: null, panX: 0, panY: 0 }); true");
      await inPage("the timeline in view", "__studioPlace('Timeline: left')");
      await wait(300);
    });

    it("lays out the stage on top, the playback bar, the timeline and the tab bar at the bottom, at 1/2 quality", async () => {
      expect(await page.evaluate<boolean>("matchMedia('(pointer: coarse)').matches")).toBe(true);
      expect(await page.evaluate<string>("__studioViews.form()")).toBe("phone");
      expect(await page.evaluate<number>("__studio.previewQuality()")).toBe(0.5);
      const preview = await settled("Preview: click");
      const timeline = await settled("Timeline: left");
      const play = await settled("=Play");
      const scrubber = await settled("Playhead");
      expect(preview.width).toBe(390);
      // The scrubber spans the bar; the play button sits under it, above the timeline.
      expect(scrubber.y).toBeGreaterThanOrEqual(preview.y + preview.height);
      expect(scrubber.width).toBeGreaterThan(390 - 40);
      expect(play.y).toBeGreaterThan(scrubber.y);
      expect(play.width).toBeGreaterThan(TARGET);
      expect(timeline.y).toBeGreaterThan(play.y + play.height);
      const tabs = await Promise.all(["=Timeline", "=Layers", "=Inputs", "=Presets", "=Ask AI", "=Code"].map(settled));
      for (const r of tabs) {
        expect(r.y + r.height).toBeLessThanOrEqual(844);
        expect(r.y).toBeGreaterThan(timeline.y);
      }
      expect(errors).toEqual([]);
    });

    it("draws every control on its bars a finger's size, inside the window", async () => {
      await fingerSized(390, 844, PHONE_BARS);
    });

    it("centers each name under its icon in the tab bar and the Tools sheet, in both languages", async () => {
      await tabNamesCentered(390);
      for (const lang of ["en", "vi"] as const) {
        await setLang(lang);
        try {
          await tap(lang === "en" ? "=Tools" : "=Công cụ");
          await settled(`=${TOOL_NAMES[lang][0]}`);
          await namesCentered(TOOL_NAMES[lang], 390);
        } finally {
          await tap(lang === "en" ? "=Close" : "=Đóng");
          await inPage("the sheet closed", `!__studioPlace(${JSON.stringify(TOOL_NAMES[lang][0])}, true)`);
          await setLang("en");
        }
      }
      expect(errors).toEqual([]);
    });

    it("a tap on the scrubber moves the playhead there and a drag scrubs", async () => {
      await page.evaluate("__studio.seek(0)");
      const bar = await settled("Playhead");
      const y = bar.y + bar.height / 2;
      // The track runs between the thumb's half at each end.
      const along = (ratio: number) => bar.x + bar.height / 2 + ratio * (bar.width - bar.height);
      await touch("touchStart", [{ x: along(0.5), y }]);
      await touch("touchEnd", []);
      await inPage("the playhead in the middle", "Math.abs(__studio.frame() - 60) <= 2");
      await drag({ x: along(0.5), y }, { x: along(0.9), y });
      await inPage("the playhead near the end", "Math.abs(__studio.frame() - 107) <= 3");
      expect(await page.evaluate("__studioViews.preview.now().zoom")).toBe(null);
      await page.evaluate("__studio.seek(0)");
    });

    it("Tools opens a sheet with the rest of the transport, each a finger's size", async () => {
      const safe = await page.evaluate<boolean>("__studio.safeArea()");
      await tap("=Tools");
      const button = await settled("=Safe area");
      expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(TARGET);
      for (const label of ["=Snapping", "=Marker", "=Start", "=End", "=Preview quality: 1/4"]) {
        const r = await settled(label);
        expect(Math.min(r.width, r.height), label).toBeGreaterThanOrEqual(TARGET);
        expect(r.x + r.width, label).toBeLessThanOrEqual(390);
      }
      await tap("=Safe area");
      await inPage("the guides toggled", `__studio.safeArea() === ${!safe}`);
      await tap("=Preview quality: 1/4");
      await inPage("a quarter's quality", "__studio.previewQuality() === 0.25");
      await tap("=Preview quality: 1/2");
      await inPage("half quality again", "__studio.previewQuality() === 0.5");
      await tap("=Safe area");
      await tap("=Close");
      await inPage("the sheet closed", "!__studioPlace('Safe area', true)");
    });

    it("a tap on a transport button presses it and scrolls nothing", async () => {
      const play = await settled("=Play");
      await tap("=Play");
      await inPage("playing", "__studio.playing()");
      await tap("=Pause");
      await inPage("paused", "!__studio.playing()");
      expect((await settled("=Play")).x).toBe(play.x);
    });

    it("in a dialog a Select picks without closing it, and a tap beside its close button closes it", async () => {
      await tap("=More");
      await tap("=New project");
      await inPage("the dialog", "__studioPlace('Create project', true)");
      await tap("Starter template");
      await tap("Basic motion");
      await inPage("the options closed", "!__studioPlace('Blank')");
      expect(await place("=Create project")).not.toBe(null);
      // 8 px left of the dialog's close button: it closes.
      const close = await settled("=Close");
      await touch("touchStart", [{ x: close.x - 8, y: close.y + close.height / 2 }]);
      await touch("touchEnd", []);
      await inPage("the dialog closed", "!__studioPlace('Create project', true)");
    });

    it("a tab shows its panel in the timeline's place, with the picture and the playback bar still in view and in reach", async () => {
      const preview = await settled("Preview: click");
      const play = await settled("=Play");
      await tap("=Layers");
      // The layers, under a row of tabs for the panels that go with them.
      const row = await settled("box");
      expect(row.y).toBeGreaterThan(play.y + play.height);
      expect(row.height).toBeGreaterThanOrEqual(32);
      const inspector = await settled("Inspector, tab");
      expect(inspector.height).toBeGreaterThanOrEqual(TARGET);
      expect(await settled("Preview: click")).toEqual(preview);
      // Play still plays with a panel open.
      await tap("=Play");
      await inPage("playing", "__studio.playing()");
      await tap("=Pause");
      await inPage("paused", "!__studio.playing()");
      expect(await page.evaluate("__studioViews.panel.now()")).toBe("layers");
      await tap("Inspector, tab");
      await inPage("the inspector", "__studioViews.panel.now() === 'inspector'");
      await tap("=Code");
      await inPage("the code panel", "__studioPlace('Code of scene.ts')");
      await tap("=Timeline");
      await inPage("the timeline again", "__studioPlace('Timeline: left') && !__studioPlace('Code of scene.ts')");
      expect(await page.evaluate("__studioViews.panel.now()")).toBe(null);
    });

    it("folds the picture away while a panel's field is typed in, above the on-screen keyboard", async () => {
      await tap("=Code");
      await settled("Code of scene.ts");
      // The keyboard covers the bottom 340 px of the window without resizing it, as on a phone.
      await page.evaluate(`(() => {
        const height = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "height").get;
        globalThis.__keyboard = 340;
        Object.defineProperty(visualViewport, "height", { configurable: true, get() { return height.call(this) - globalThis.__keyboard; } });
        visualViewport.dispatchEvent(new Event("resize"));
        return true;
      })()`);
      await inPage("the picture folded away", "!__studioPlace('Preview: click') && !__studioPlace('=Play')");
      // The panel right under the top bar, the tab bar above the keyboard.
      const panel = await settled("Code of scene.ts");
      expect(panel.y).toBeLessThan(120);
      const tab = await settled("=Code");
      expect(tab.y + tab.height).toBeLessThanOrEqual(844 - 340);
      await page.evaluate(`(() => {
        globalThis.__keyboard = 0;
        visualViewport.dispatchEvent(new Event("resize"));
        return true;
      })()`);
      await inPage("the picture back", "__studioPlace('Preview: click') && __studioPlace('Play', true)");
      expect(await page.evaluate<number>("innerHeight")).toBe(844);
    });

    it("a layer dragged with one finger is written to the source", async () => {
      await idle();
      const before = source();
      await page.evaluate("__studio.seek(60)");
      const pane = await settled("Preview: click");
      const k = Math.min((pane.width - 32) / 640, (pane.height - 32) / 360);
      const at = { x: pane.x + pane.width / 2 + (180 - 320) * k, y: pane.y + pane.height / 2 + (150 - 180) * k };
      await drag(at, { x: at.x, y: at.y + 20 });
      await until("the source to change", () => source() !== before);
      // Down by about 20 / k composition pixels; the stage's guides may catch it a little before.
      const y = Number(/name: "box", x: \d+, y: (\d+)/.exec(source())?.[1]);
      expect(y).toBeGreaterThan(100 + 20 / k - 10);
      expect(y).toBeLessThan(100 + 20 / k + 3);
      await idle();
      await page.evaluate("__studio.undo()");
      await until("the source back", () => source() === before);
      await idle();
    });

    it("a tap on the dimmed Redo, or nearer it than Undo, does nothing", async () => {
      await idle();
      const before = source();
      await page.evaluate("__studio.seek(60)");
      const pane = await settled("Preview: click");
      const k = Math.min((pane.width - 32) / 640, (pane.height - 32) / 360);
      const at = { x: pane.x + pane.width / 2 + (180 - 320) * k, y: pane.y + pane.height / 2 + (150 - 180) * k };
      await drag(at, { x: at.x, y: at.y + 20 });
      await until("the source to change", () => source() !== before);
      await idle();
      const edited = source();
      // Undo is on, Redo is off: a finger on Redo, just inside its edge or just outside it, presses nothing.
      const undo = await settled("Undo");
      const redo = await settled("=Redo");
      expect(redo.x).toBeGreaterThan(undo.x + undo.width);
      const y = redo.y + redo.height / 2;
      for (const x of [redo.x + 2, redo.x - 1, redo.x + redo.width / 2]) {
        await touch("touchStart", [{ x, y }]);
        await touch("touchEnd", []);
        await wait(400);
        expect(source(), `a tap at ${x}`).toBe(edited);
      }
      expect(await page.evaluate<number>("__studio.history.now().past.length")).toBeGreaterThan(0);
      await page.evaluate("__studio.undo()");
      await until("the source back", () => source() === before);
      await idle();
    });

    it("two fingers zoom and pan the preview, and do not move the layer under them", async () => {
      const before = source();
      expect(await page.evaluate("__studioViews.preview.now().zoom")).toBe(null);
      const pane = await settled("Preview: click");
      const c = middle(pane);
      await touch("touchStart", [{ x: c.x - 30, y: c.y }]);
      await touch("touchStart", [{ x: c.x - 30, y: c.y }, { x: c.x + 30, y: c.y }]);
      for (let i = 1; i <= 10; i++) {
        await touch("touchMove", [{ x: c.x - 30 - 6 * i, y: c.y + i }, { x: c.x + 30 + 6 * i, y: c.y + i }]);
        await wait(16);
      }
      await touch("touchEnd", []);
      await inPage("zoomed in", "__studioViews.preview.now().zoom > 0");
      const zoom = await page.evaluate<number>("__studioViews.preview.now().zoom");
      const k = Math.min((pane.width - 32) / 640, (pane.height - 32) / 360);
      expect(zoom).toBeGreaterThan(k * 1.5);
      await wait(500);
      expect(source()).toBe(before);
      await page.evaluate("__studioViews.preview.set({ zoom: null, panX: 0, panY: 0 })");
    });

    it("zoomed in, one finger moves the picture, a tap selects and a double tap fits; at fit it drags layers as before", async () => {
      const before = source();
      await page.evaluate("__studio.select(null)");
      const pane = await settled("Preview: click");
      const c = middle(pane);
      const k = Math.min((pane.width - 32) / 640, (pane.height - 32) / 360);
      const zoom = k * 3;
      await page.evaluate(`__studioViews.preview.set({ zoom: ${zoom}, panX: 0, panY: 0 })`);
      await wait(200);
      // A composition point's place in the pane: the picture's middle is at the pane's, moved by the pan.
      const at = (x: number, y: number, panX = 0, panY = 0) => ({ x: c.x + (x - 320) * zoom + panX, y: c.y + (y - 180) * zoom + panY });
      // Away from both layers: the picture moves with the finger, nothing is selected or written.
      const from = at(300, 150);
      await drag(from, { x: from.x + 60, y: from.y - 20 });
      const view = await page.evaluate<{ zoom: number; panX: number; panY: number }>("__studioViews.preview.now()");
      expect(view.zoom).toBeCloseTo(zoom);
      expect(Math.abs(view.panX - 60)).toBeLessThanOrEqual(3);
      expect(Math.abs(view.panY + 20)).toBeLessThanOrEqual(3);
      expect(await page.evaluate("__studio.selected()")).toBe(null);
      // On a layer that is not selected it moves the picture too, and leaves the layer where it is.
      const box = at(250, 180, view.panX, view.panY);
      await drag(box, { x: box.x + 30, y: box.y });
      expect(await page.evaluate<number>("__studioViews.preview.now().panX")).toBeGreaterThan(view.panX + 25);
      const moved = await page.evaluate<{ panX: number; panY: number }>("__studioViews.preview.now()");
      // A tap selects it.
      const box2 = at(250, 180, moved.panX, moved.panY);
      await touch("touchStart", [box2]);
      await touch("touchEnd", []);
      await inPage("the box selected", "__studio.index().byKey.get(__studio.selected())?.node.label === 'box'");
      await wait(600);
      // A double tap away from the layers fits the picture.
      const empty = at(300, 170, moved.panX, moved.panY);
      for (let i = 0; i < 2; i++) {
        await touch("touchStart", [empty]);
        await touch("touchEnd", []);
        await wait(80);
      }
      await inPage("the picture fitted", "__studioViews.preview.now().zoom === null");
      expect(source()).toBe(before);
      await page.evaluate("__studio.select(null)");
    });

    it("a long press on a layer opens its menu, and Show in the code opens the code panel", async () => {
      await tap("=Layers");
      await page.evaluate("__studio.select(null)");
      const row = await settled("box");
      await longPress(middle(row));
      await inPage("the layer menu", "__studioPlace('Show in the code', true)");
      expect(await page.evaluate<string | null>("__studio.index().byKey.get(__studio.selected())?.node.label")).toBe("box");
      await tap("=Show in the code");
      await inPage("the code panel", "__studioPlace('Code of scene.ts')");
      expect(await page.evaluate("__studioViews.panel.now()")).toBe("code");
    });

    it("a clip dragged by touch snaps to the playhead", async () => {
      await idle();
      const before = source();
      await page.evaluate("__studio.seek(50)");
      await inPage("the playhead", "__studio.frame() === 50");
      const seq = await page.evaluate<string>("__studio.index().all.find((i) => i.span).key");
      const clip = await page.evaluate<Rect>(`__studioTimeline.clip(${JSON.stringify(seq)})`);
      const zoom = await page.evaluate<number>("__studioTimeline.zoom()");
      const at = { x: clip.x + Math.min(clip.width / 2, 20), y: clip.y + clip.height / 2 };
      // 18 frames to the right, a little short of the playhead: it snaps there.
      await drag(at, { x: at.x + 18 * zoom + 3, y: at.y });
      await until("the clip moved in the source", () => source().includes("from: 50, durationInFrames: 40"));
      await idle();
      await page.evaluate("__studio.undo()");
      await until("the source back", () => source() === before);
      await idle();
    });

    it("a keyframe dragged by touch snaps to the playhead", async () => {
      await idle();
      const before = source();
      const box = await page.evaluate<string>('__studio.index().all.find((i) => i.node.label === "box").key');
      await tap("Show keyframes of box");
      await inPage("the keyframe rows", "__studio.expanded().size > 0");
      await page.evaluate("__studio.seek(80)");
      await inPage("the playhead", "__studio.frame() === 80");
      await inPage("the diamond placed", `__studioTimeline.keyframe(${JSON.stringify(box)}, "alpha", 1)`);
      await wait(300);
      const at = await page.evaluate<Point>(`__studioTimeline.keyframe(${JSON.stringify(box)}, "alpha", 1)`);
      const zoom = await page.evaluate<number>("__studioTimeline.zoom()");
      await drag(at, { x: at.x + 20 * zoom - 4, y: at.y });
      await until("the keyframe moved in the source", () => source().includes("interpolate(frame, [0, 80], [0.5, 1])"));
      await idle();
      await page.evaluate("__studio.undo()");
      await until("the source back", () => source() === before);
      await page.evaluate("__studio.selectKeyframe(null); for (const k of [...__studio.expanded()]) __studio.toggleExpanded(k, false)");
      await idle();
      expect(errors).toEqual([]);
    });

    it("draws a 3x screen at 2 device pixels per CSS pixel", async () => {
      await device(390, 844, 3);
      expect(await page.evaluate<number>("devicePixelRatio")).toBe(3);
      await inPage("the canvas sized", "document.querySelector('canvas')?.width > 0");
      const ratio = await page.evaluate<number>("document.querySelector('canvas').width / innerWidth");
      expect(ratio).toBeLessThanOrEqual(2);
      expect(ratio).toBeGreaterThanOrEqual(1);
    });
  });

  describe("a small phone (360x780)", () => {
    beforeAll(() => device(360, 780), 60_000);

    it("draws every control on its bars a finger's size, inside the window", async () => {
      expect(await page.evaluate<string>("__studioViews.form()")).toBe("phone");
      await fingerSized(360, 780, PHONE_BARS);
      await tap("=Tools");
      await settled("=Safe area");
      await fingerSized(360, 780, ["=Zoom out", "=Safe area", "=Snapping", "=Split", "=End"]);
      await tap("=Close");
      await inPage("the sheet closed", "!__studioPlace('Safe area', true)");
      expect(errors).toEqual([]);
    });

    it("centers each name under its icon in the tab bar, in both languages", async () => {
      await tabNamesCentered(360);
    });
  });

  describe("a large phone (430x932)", () => {
    beforeAll(() => device(430, 932), 60_000);

    it("centers each name under its icon in the tab bar, in both languages", async () => {
      expect(await page.evaluate<string>("__studioViews.form()")).toBe("phone");
      await tabNamesCentered(430);
    });
  });

  describe("a phone held sideways (844x390)", () => {
    beforeAll(() => device(844, 390), 60_000);

    it("puts the picture and the playback bar on the left and the tabs and panels on the side", async () => {
      await page.evaluate("__studioViews.panel.set(null); true");
      expect(await page.evaluate<string>("__studioViews.form()")).toBe("landscape");
      const preview = await settled("Preview: click");
      const play = await settled("=Play");
      const timeline = await settled("Timeline: left");
      const tab = await settled("=Code");
      expect(preview.x).toBe(0);
      expect(preview.height).toBeGreaterThan(200);
      expect(play.y).toBeGreaterThanOrEqual(preview.y + preview.height);
      expect(timeline.x).toBeGreaterThan(preview.x + preview.width);
      expect(tab.x).toBeGreaterThan(preview.x + preview.width);
      await fingerSized(844, 390, PHONE_BARS);
      await tap("=Code");
      await inPage("the code panel", "__studioPlace('Code of scene.ts')");
      expect((await settled("Code of scene.ts")).x).toBeGreaterThan(preview.x + preview.width);
      expect(await settled("Preview: click")).toEqual(preview);
      await tap("=Timeline");
      await inPage("the timeline again", "__studioPlace('Timeline: left') && !__studioPlace('Code of scene.ts')");
      await tabNamesCentered(844);
    });

    it("keeps a dialog's footer on the screen and swipes its body", async () => {
      await tap("=Export");
      const video = await settled("Video, tab");
      // The dialog's own Export button, in its footer (drawn above the top bar's).
      const start = await settled("=Export");
      expect(start.y).toBeGreaterThan(video.y);
      expect(start.y + start.height).toBeLessThanOrEqual(390);
      await drag({ x: 420, y: 320 }, { x: 420, y: 140 });
      await inPage("the body scrolled", `(__studioPlace('Video, tab')?.y ?? -1e9) < ${video.y - 20}`);
      expect((await settled("=Export")).y).toBe(start.y);
      await tap("=Close");
      await inPage("the dialog closed", "!__studioPlace('Video, tab')");
      expect(errors).toEqual([]);
    });
  });

  describe("a tablet (820x1180)", () => {
    beforeAll(() => device(820, 1180), 60_000);

    it("puts the stage on the left and one panel column on the right, switched by its tabs", async () => {
      expect(await page.evaluate<string>("__studioViews.form()")).toBe("tablet");
      expect(await page.evaluate<number>("__studio.previewQuality()")).toBe(0.5);
      const preview = await settled("Preview: click");
      const timeline = await settled("Timeline: left");
      expect(preview.x).toBe(0);
      expect(preview.x + preview.width).toBeLessThan(820 - 280);
      expect(timeline.y).toBeGreaterThan(preview.y + preview.height);
      // The layers panel is open on the right; its rows are compact.
      const row = await settled("box");
      expect(row.x).toBeGreaterThan(preview.x + preview.width);
      expect(row.height).toBeGreaterThanOrEqual(32);
      // The panels' eight tabs are two rows, all in view: none past the column's edge.
      const tabs = await Promise.all(["Layers, tab", "Inspector, tab", "Assets, tab", "Files, tab", "Inputs, tab", "Presets, tab", "Ask AI, tab", "Code, tab"].map(settled));
      for (const r of tabs) {
        expect(r.x).toBeGreaterThan(preview.x + preview.width);
        expect(r.x + r.width).toBeLessThanOrEqual(820);
        expect(r.height).toBeGreaterThanOrEqual(TARGET);
      }
      await tap("Code, tab");
      await inPage("the code panel", "__studioPlace('Code of scene.ts')");
      const code = await settled("Code of scene.ts");
      expect(code.x).toBeGreaterThan(preview.x + preview.width);
      await tap("Layers, tab");
      await inPage("the layers again", "!__studioPlace('Code of scene.ts') && __studioPlace('box')");
      // Each tab's name is centered in it and drawn whole, in both languages.
      await namesCentered(TABLET_TABS.en.map((n) => `${n}, tab`), 820);
      await setLang("vi");
      try {
        await namesCentered(TABLET_TABS.vi.map((n) => `${n}, tab`), 820);
      } finally {
        await setLang("en");
      }
      await fingerSized(820, 1180, ["pop-up button", "Undo", "=More", "=Export", "No problems", "Playhead", "=One frame back", "=Play", "=One frame on", "Loop", "=Tools"]);
    });

    it("a long press on the preview opens the layer's menu", async () => {
      await page.evaluate("__studio.seek(60); __studio.select(null)");
      const pane = await settled("Preview: click");
      const k = Math.min((pane.width - 32) / 640, (pane.height - 32) / 360);
      const at = { x: pane.x + pane.width / 2 + (180 - 320) * k, y: pane.y + pane.height / 2 + (150 - 180) * k };
      const before = source();
      await longPress(at);
      await inPage("the layer menu", "__studioPlace('Show in the code', true)");
      expect(source()).toBe(before);
      expect(await page.evaluate<string | null>("__studio.index().byKey.get(__studio.selected())?.node.label")).toBe("box");
      await page.call("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", windowsVirtualKeyCode: 27 });
      await page.call("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", windowsVirtualKeyCode: 27 });
      await inPage("the menu closed", "!__studioPlace('Show in the code', true)");
      expect(errors).toEqual([]);
    });
  });
});
