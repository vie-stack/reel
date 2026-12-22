// What a running action shows: the control that started it turns into a spinner with what it does,
// the others wait, and it goes back once the action ends, however it ends.
import { createSignal, flush, type Element } from "solid-js";
import { afterEach, expect, test } from "vitest";
import { createTestHost, mount, type TestNode } from "@tv-ui/adapter-test";
import { Box } from "@tv-ui/base";
import { ThemeProvider } from "@tv-ui/component";
import type { ProjectsApi } from "../api/projects.ts";
import type { CompositionInfo } from "../api/types.ts";
import { setLang } from "../i18n/index.ts";
import { fakeProject } from "../testing.ts";
import { studioTheme, themeName, themes } from "../theme.ts";
import { BusyButton } from "./Busy.tsx";
import { NewProjectDialog } from "./Dialogs.tsx";
import { Spinner } from "./parts.tsx";
import { ProjectsDialog } from "./Projects.tsx";

afterEach(async () => {
  themeName.set("dark");
  await setLang("en");
});

const texts = (n: TestNode): string[] => [...(typeof n.text === "string" && n.text ? [n.text] : []), ...n.children.flatMap(texts)];
const show = async (ui: () => Element, theme = themes.dark) => {
  const host = createTestHost();
  const m = await mount(() => <ThemeProvider theme={theme}><Box>{ui()}</Box></ThemeProvider>, host);
  const nodes = () => [...m.roots, ...((host as unknown as { overlays?: TestNode[] }).overlays ?? [])];
  return {
    host,
    /** The control with this label, or whose label starts with it (a field's says its value too). */
    find: (label: string) => {
      const by = (is: (l: string) => boolean) => nodes().map((n) => n.find((x) => is(String(x.get("label") ?? "")))).find(Boolean);
      return by((l) => l === label) ?? by((l) => l.startsWith(label));
    },
    texts: () => nodes().flatMap(texts),
  };
};
const waitMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** An answer the test gives when it wants to. */
const later = <T,>() => {
  let ok!: (v: T) => void;
  let fail!: (e: Error) => void;
  const promise = new Promise<T>((a, b) => ([ok, fail] = [a, b]));
  return { promise, ok, fail };
};

/** A studio whose projects wait for the test, with one project and two examples listed. */
async function projectsDialog(over: Partial<ProjectsApi>) {
  const made: CompositionInfo = { id: "0", name: "scene.ts", entry: "scene.ts", url: "http://127.0.0.1:1/", version: 1, error: null, data: [], problems: null };
  const p = fakeProject({ layers: [{ name: "title", x: 0, y: 0, w: 10, h: 10 }] }, {}, {}, undefined, {
    projects: {
      canOpenFolder: true,
      list: async () => [{ id: "0", name: "mine", updated: 0, folder: false }],
      examples: async () => [{ id: "a", name: "title-intro" }, { id: "b", name: "charts" }],
      rename: async () => {},
      remove: async () => {},
      exportZip: async () => ({ name: "mine.zip", blob: new Blob([]) }),
      importZip: async () => made,
      openFolder: async () => null,
      copyExample: async () => made,
      ...over,
    },
  });
  await p.studio.start();
  await p.settle();
  let closed = 0;
  const m = await show(() => <ProjectsDialog studio={p.studio} onClose={() => closed++} onNew={() => {}} />, studioTheme);
  await p.settle();
  flush();
  return { p, made, ...m, closed: () => closed, settle: async () => (await p.settle(), flush(), await waitMs(250), flush()) };
}

test("the spinner goes round stroke by stroke, and holds still for less motion", async () => {
  const { root, host } = await mount(() => <ThemeProvider theme={themes.dark}><Spinner /></ThemeProvider>, createTestHost());
  const alphas = () => root.children.map((n) => n.get("alpha") as number);
  expect(alphas()).toHaveLength(8);
  expect(alphas().indexOf(1)).toBe(0);
  host.advance(1000 / 8 + 1);
  flush();
  expect(alphas().indexOf(1)).toBe(1);
  host.setReducedMotion(true);
  flush();
  expect(alphas()).toEqual(Array(8).fill(1));
});

test("a busy button says what it does, keeps the focus and takes no press", async () => {
  let presses = 0;
  const [busy, setBusy] = createSignal<string | null>(null);
  const m = await show(() => <BusyButton busy={busy()} disabled={!!busy()} onPress={() => presses++}>Import zip</BusyButton>);
  const button = m.find("Import zip")!;
  const width = button.get("width");
  button.focus();
  button.click();
  expect(presses).toBe(1);
  setBusy("Importing…");
  flush();
  expect(m.find("Importing…")).toBe(button);
  expect(m.host.spoken).toContain("Importing…");
  expect(m.host.focused()).toBe(button);
  button.click();
  expect(presses).toBe(1);
  setBusy(null);
  flush();
  expect(m.find("Import zip")).toBe(button);
  expect(button.get("width")).toBe(width);
});

test("opening a copy of an example shows on its row, disables the rest, and closes the dialog when done", async () => {
  const copy = later<CompositionInfo>();
  const d = await projectsDialog({ copyExample: () => copy.promise });
  const row = d.find("Open a copy: title-intro")!;
  row.focus();
  row.click();
  await d.settle();
  expect(texts(row)).toContain("Opening…");
  // The row keeps the focus: disabled, it would pass it to the dialog's body, which fills gray.
  expect(d.host.focused()).toBe(row);
  expect(row.get("disabled")).toBeFalsy();
  for (const other of ["Open a copy: charts", "New project", "Import zip", "Open folder", "mine", "Download zip", "Delete"]) expect(d.find(other)!.get("disabled"), other).toBe(true);
  // A language and a theme switch change the running state in place.
  await setLang("vi");
  themeName.set("light");
  flush();
  expect(texts(row)).toContain("Đang mở…");
  expect(d.closed()).toBe(0);
  copy.ok(d.made);
  await d.settle();
  expect(d.texts()).not.toContain("Đang mở…");
  expect(d.closed()).toBe(1);
});

test("a copy that fails clears the loading state, says why and keeps the dialog open", async () => {
  const copy = later<CompositionInfo>();
  const d = await projectsDialog({ copyExample: () => copy.promise });
  d.find("Open a copy: charts")!.click();
  await d.settle();
  expect(d.texts()).toContain("Opening…");
  copy.fail(new Error("the network is gone"));
  await d.settle();
  expect(d.texts()).not.toContain("Opening…");
  expect(d.find("Import zip")!.get("disabled")).toBeFalsy();
  expect(d.p.studio.notice.now()).toMatchObject({ tone: "error", detail: "the network is gone" });
  expect(d.closed()).toBe(0);
});

test("opening a folder, making a zip, renaming and deleting each show on their own control", async () => {
  const folder = later<null>();
  const zip = later<{ name: string; blob: Blob }>();
  const name = later<void>();
  const gone = later<void>();
  const d = await projectsDialog({ openFolder: () => folder.promise, exportZip: () => zip.promise, rename: () => name.promise, remove: () => gone.promise });

  const open = d.find("Open folder")!;
  open.click();
  await d.settle();
  expect(d.find("Opening…")).toBe(open);
  // The picker was closed: nothing opened, so the dialog stays.
  folder.ok(null);
  await d.settle();
  expect(d.find("Open folder")).toBe(open);
  expect(d.closed()).toBe(0);

  d.find("Download zip")!.click();
  await d.settle();
  expect(d.find("Making the zip…")).toBeTruthy();
  expect(d.texts()).toContain("Making the zip…");
  zip.ok({ name: "mine.zip", blob: new Blob([]) });
  await d.settle();
  expect(d.texts()).not.toContain("Making the zip…");

  d.find("Rename")!.click();
  flush();
  d.find("Rename")!.click();
  await d.settle();
  expect(d.find("Renaming…")).toBeTruthy();
  name.ok();
  await d.settle();
  expect(d.find("Renaming…")).toBeFalsy();
  expect(d.texts()).toContain("mine");

  d.find("Delete")!.click();
  flush();
  d.texts();
  const ask = d.find("Cancel")!.parent!;
  ask.find((x) => x.get("label") === "Delete")!.click();
  await d.settle();
  expect(d.find("Deleting…")).toBeTruthy();
  gone.ok();
  await d.settle();
  expect(d.find("Deleting…")).toBeFalsy();
});

test("a GitHub import shows on its button, and a failure brings the button back with the error", async () => {
  const answer = later<Response>();
  const p = fakeProject({ layers: [] }, {}, {}, undefined, { fetch: () => answer.promise });
  await p.studio.start();
  await p.settle();
  const m = await show(() => <NewProjectDialog studio={p.studio} mode="github" onClose={() => {}} />);
  await p.settle();
  flush();
  const field = m.find("GitHub address")!;
  field.focus();
  field.press();
  for (const ch of "https://github.com/ada/films") m.host.keyDown(ch);
  flush();
  const button = m.find("Import from GitHub")!;
  button.click();
  await p.settle();
  flush();
  expect(m.find("Importing…")).toBe(button);
  expect(m.find("Cancel")!.get("disabled")).toBe(true);
  answer.fail(new Error("no network"));
  await waitMs(50);
  await p.settle();
  flush();
  expect(m.find("Import from GitHub")).toBe(button);
  expect(m.texts().join(" ")).toContain("no network");
});
