// The Projects dialog of the static studio: the projects this browser keeps (open, rename, download
// as a zip, delete), and the ways to start one (a template, a zip, a folder on the computer, a copy
// of an example the site ships). It is shown only when the backend keeps projects itself.
import { createSignal, For, Show, type Element } from "solid-js";
import { Box, Focusable, HostList } from "@tv-ui/base";
import { Button, Dialog, Icon, Input, useTheme } from "@tv-ui/component";
import { dragToClose } from "@tv-ui/component/dialog/drag";
import { download, film, pencil, trash2 } from "@tv-ui/component/icons";
import type { ExampleSummary, ProjectSummary } from "../api/projects.ts";
import { lang, t } from "../i18n/index.ts";
import type { Studio } from "../studio.ts";
import { cursors, LINE, metrics, useLook } from "../theme.ts";
import { useDialogFit, useDialogPresence } from "./Dialogs.tsx";
import { BusyButton, Working } from "./Busy.tsx";
import { IconButton, Label } from "./parts.tsx";

const WIDTH = 600;
const PAD = 20;
/** The height of the list's body at most, before the screen's own cap. */
const BODY = 460;
const CLEAR = "#00000000";

/** Opens the system's file dialog for one `.zip` file. */
function pickZip(done: (file: { name: string; data: Blob }) => void): void {
  if (typeof document === "undefined") return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".zip,application/zip";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) done({ name: file.name, data: file });
  });
  input.click();
}

const when = (ms: number) => new Date(ms).toLocaleString(lang() === "vi" ? "vi-VN" : "en-US", { dateStyle: "medium", timeStyle: "short" });

export function ProjectsDialog(props: { studio: Studio; onClose: () => void; onNew: () => void }): Element {
  const theme = useTheme();
  const c = theme.colors;
  const look = useLook();
  const s = props.studio;
  const p = s.projects!;
  const [examples, setExamples] = createSignal<readonly ExampleSummary[]>([]);
  const [renaming, setRenaming] = createSignal<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = createSignal<string | null>(null);
  /** The action that runs, named by what started it (`open:<id>`, `zip`): that control shows it, the others wait. */
  const [busy, setBusy] = createSignal<string | null>(null);
  const presence = useDialogPresence(() => props.onClose(), () => !busy());
  const fit = useDialogFit(WIDTH, PAD);
  const INNER = fit.inner;
  // The content's width: the body's, less the scroll bar's gutter while the list scrolls.
  const view = () => fit.view(BODY);
  // Both answers arrive after setup, so no signal is written while the dialog is set up.
  void p.read();
  void p.api.examples().then(setExamples, () => setExamples([]));
  /**
   * Runs an action, shown on the control that started it until it ends. One that opens a project
   * (`close`) closes the dialog, unless it answers false: it failed (the studio said why) or the
   * folder picker was closed, and the dialog stays for another try.
   */
  const run = async (what: string, fn: () => Promise<unknown>, close = true) => {
    if (busy()) return;
    setBusy(what);
    let done: unknown = false;
    try {
      done = await fn();
    } catch (e) {
      s.say("projectFailed", "error", e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
    // `busy()` still names the action until the next flush, so the presence's own check is skipped.
    if (close && done !== false && s.currentId.now()) presence.close(undefined, true);
  };
  const rename = async () => {
    const r = renaming();
    if (!r || !r.name.trim()) return;
    await run(`rename:${r.id}`, async () => (await p.rename(r.id, r.name)) && setRenaming(null), false);
  };

  const Row = (row: { project: ProjectSummary }) => {
    const id = row.project.id;
    const open = () => s.currentId() === id;
    // The name column leaves room for three icon buttons, their gaps, and the body's scroll bar.
    const text = INNER - 3 * (metrics.icon + 4) - 24 - 14;
    const doing = (what: string) => busy() === `${what}:${id}`;
    return (
      <Show
        when={renaming()?.id !== id}
        fallback={
          <HostList orientation="horizontal" scroll="none" gap={8} align="end">
            <Input size="sm" width={Math.max(140, INNER - 210)} label={t("projectName")} value={renaming()!.name} onValueChange={(name) => setRenaming({ id, name })} onSubmit={() => void rename()} />
            <Button size="sm" variant="secondary" disabled={!!busy()} onPress={() => setRenaming(null)}>
              {t("cancel")}
            </Button>
            <BusyButton busy={doing("rename") && t("busyRenaming")} disabled={!!busy() || !renaming()!.name.trim()} onPress={() => void rename()}>
              {t("renameProject")}
            </BusyButton>
          </HostList>
        }
      >
        <Box direction="column" gap={6} width={view()}>
          <HostList orientation="horizontal" scroll="none" gap={4} align="center">
            <Focusable
              width={text + 24}
              direction="row"
              align="center"
              gap={8}
              padding={[6, 8]}
              label={row.project.name}
              disabled={!!busy() && !doing("open") && !doing("zip")}
              onPress={() => void run(`open:${id}`, () => s.open(id))}
              cursor={cursors.action}
              style={{ radius: theme.radius.sm, color: open() ? c.muted : CLEAR, alpha: 1, $hover: { color: c.muted }, $focus: { color: c.focus }, $disabled: { alpha: 0.4 } }}
            >
              <Box width={text} direction="column" gap={2}>
                <Label width={text} color={c.foreground}>{row.project.name}</Label>
                <Show when={!doing("open")} fallback={<Working width={text} text={t("busyOpening")} />}>
                  <Label width={text} color={c.mutedForeground}>
                    {doing("zip") ? t("busyZip") : [open() ? t("currentProject") : "", row.project.folder ? t("folderProject") : t("browserProject"), t("updatedAt", { when: when(row.project.updated) })].filter(Boolean).join("  ·  ")}
                  </Label>
                </Show>
              </Box>
            </Focusable>
            <IconButton icon={pencil} label={t("renameProject")} disabled={!!busy()} onPress={() => setRenaming({ id, name: row.project.name })} />
            <IconButton icon={download} label={t(doing("zip") ? "busyZip" : "downloadZip")} disabled={!!busy() && !doing("zip")} busy={doing("zip")} onPress={() => void run(`zip:${id}`, () => p.download(id), false)} />
            <IconButton icon={trash2} label={t("deleteProject")} disabled={!!busy()} onPress={() => setDeleting(deleting() === id ? null : id)} />
          </HostList>
          <Show when={deleting() === id}>
            <Box direction="column" gap={8} width={INNER - 14} padding={[8, 8]} border={{ width: LINE, color: c.warning! }}>
              <Label width={INNER - 30} color={c.foreground}>{t("deleteProjectTitle", { name: row.project.name })}</Label>
              <Label width={INNER - 30} maxLines={3} color={c.mutedForeground}>{t(row.project.folder ? "deleteProjectFolderText" : "deleteProjectText")}</Label>
              <HostList orientation="horizontal" scroll="none" gap={8}>
                <Button size="sm" variant="secondary" disabled={!!busy()} onPress={() => setDeleting(null)}>
                  {t("cancel")}
                </Button>
                <BusyButton variant="danger" busy={doing("delete") && t("busyDeleting")} disabled={!!busy()} onPress={() => void run(`delete:${id}`, () => p.remove(id).finally(() => setDeleting(null)), false)}>
                  {t("deleteProject")}
                </BusyButton>
              </HostList>
            </Box>
          </Show>
        </Box>
      </Show>
    );
  };

  return (
    <Dialog
      open={presence.open()}
      onOpenChange={presence.onOpenChange}
      entrance="slide"
      title={t("projectsTitle")}
      titleAlign="center"
      drag={dragToClose({ pointer: true, label: t("close") })}
      closeLabel={t("close")}
      width={fit.width}
      padding={PAD}
      bodyHeight={fit.body(BODY)}
      onLayout={fit.layout}
    >
      <Box direction="column" gap={12} width={view()} onLayout={fit.content}>
        <Label width={view()} maxLines={3} color={c.mutedForeground}>{t("projectsNote")}</Label>
        <HostList orientation="horizontal" scroll="none" gap={8}>
          <Button size="sm" disabled={!!busy()} onPress={() => props.onNew()}>
            {t("newProject")}
          </Button>
          <BusyButton variant="secondary" busy={busy() === "zip" && t("busyImporting")} disabled={!!busy()} onPress={() => pickZip((file) => void run("zip", () => p.importZip(file)))}>
            {t("importZip")}
          </BusyButton>
          <Show when={p.api.canOpenFolder}>
            <BusyButton variant="secondary" busy={busy() === "folder" && t("busyOpening")} disabled={!!busy()} onPress={() => void run("folder", () => p.openFolder())}>
              {t("openFolder")}
            </BusyButton>
          </Show>
        </HostList>
        <Box width={view()} height={1} color={look.frame} />
        <Label width={view()} color={c.foreground}>{t("yourProjects")}</Label>
        <Show when={p.list().length} fallback={<Label width={view()} maxLines={2} color={c.mutedForeground}>{t("noProjects")}</Label>}>
          <Box direction="column" gap={2} width={view()}>
            <For each={p.list()} keyed={(x) => x.id}>
              {(x) => <Row project={x()} />}
            </For>
          </Box>
        </Show>
        <Show when={examples().length}>
          <Box width={view()} height={1} color={look.frame} />
          <Label width={view()} color={c.foreground}>{t("examples")}</Label>
          <Box direction="column" gap={2} width={view()}>
            <For each={examples()} keyed={(x) => x.id}>
              {(x) => (
                <Focusable
                  width={view()}
                  direction="row"
                  align="center"
                  justify="space-between"
                  padding={[6, 8]}
                  label={`${t("openCopy")}: ${x().name}`}
                  disabled={!!busy() && busy() !== `copy:${x().id}`}
                  onPress={() => void run(`copy:${x().id}`, () => p.copyExample(x().id))}
                  cursor={cursors.action}
                  style={{ radius: theme.radius.sm, color: CLEAR, alpha: 1, $hover: { color: c.muted }, $focus: { color: c.focus }, $disabled: { alpha: 0.4 } }}
                >
                  <HostList orientation="horizontal" scroll="none" gap={8} align="center">
                    <Icon icon={film} size={14} color={c.mutedForeground} />
                    <Label width={view() - 200} color={c.foreground}>{x().name}</Label>
                  </HostList>
                  <Show when={busy() === `copy:${x().id}`} fallback={<Label color={c.mutedForeground}>{t("openCopy")}</Label>}>
                    <Working text={t("busyOpening")} color={c.foreground} />
                  </Show>
                </Focusable>
              )}
            </For>
          </Box>
        </Show>
      </Box>
    </Dialog>
  );
}
