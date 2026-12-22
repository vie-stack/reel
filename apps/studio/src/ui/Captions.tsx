// Captions from speech: the user picks a sound or video (one of the project's files or one from the
// device), the language and the model, and presses Generate. The speech is recognized on this device
// (`lib/captions/`: a Whisper model in a worker; the model downloads once from the model hub and
// stays in the browser). The words come back in lines to edit (a word's text and times, lines merged
// and split), then go into the scene as code in one of two styles (`model/captions.ts`).
import { createMemo, createSignal, For, onCleanup, Show, untrack, type Element } from "solid-js";
import { Box, Focusable, HostList } from "@tv-ui/base";
import { Button, Dialog, Input, Select, Switch, Tabs, ThemeProvider, useTheme, type IconData } from "@tv-ui/component";
import { tabsIndicator } from "@tv-ui/component/tabs/indicator";
import { dragToClose } from "@tv-ui/component/dialog/drag";
import { upload } from "@tv-ui/component/icons";
import { t, type MessageKey } from "../i18n/index.ts";
import {
  CAPTION_LANGUAGES,
  CAPTION_MODELS,
  CAPTION_STYLES,
  captionDevice,
  captionMaxChars,
  captionsCode,
  defaultCaptionModel,
  editWord,
  groupLines,
  lineStart,
  lineText,
  mergeLines,
  parseSeconds,
  secondsLabel,
  sizeLabel,
  splitLine,
  VAD_MODEL,
  type CaptionDeviceInfo,
  type CaptionLanguage,
  type CaptionLine,
  type CaptionModelId,
  type CaptionStyle,
} from "../model/captions.ts";
import type { CaptionsProgress } from "../lib/captions/client.ts";
import type { Studio } from "../studio.ts";
import { cursors, LINE, metrics, MONO, useLook } from "../theme.ts";
import { useDialogFit, useDialogPresence } from "./Dialogs.tsx";
import { BusyButton } from "./Busy.tsx";
import { CLEAR, IconButton, Label } from "./parts.tsx";

type Step = "speech" | "words";
/** Scissors (cut a line before a word): lucide's, as tv-ui's set has none. */
const SPLIT: IconData = { body: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>' };
/** A time in the line list: minutes, seconds and tenths ("1:02.5"). */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;

const LANGUAGE_LABEL: Record<CaptionLanguage, MessageKey> = { auto: "captionsLanguageAuto", en: "langEnglish", vi: "langVietnamese" };
const STYLE_LABEL: Record<CaptionStyle, MessageKey> = { line: "captionsStyleLine", words: "captionsStyleWords" };

/** The file the speech comes from: one of the project's public files, or one from the device. */
type Source = { name: string; src?: string; file?: File };

/** The client, loaded with the dialog's first use of it: nothing of it is in the app's first load. */
const client = () => import("../lib/captions/client.ts");

export function CaptionsDialog(props: { studio: Studio; onClose: () => void }): Element {
  const fit = useDialogFit(560);
  const INNER = fit.inner;
  const theme = useTheme();
  const c = theme.colors;
  const look = useLook();
  const mono = { ...theme, typography: { ...theme.typography, fontFamily: MONO } };
  const gap = metrics.formGap;
  const half = (INNER - gap) / 2;
  const s = props.studio;

  const media = () => s.assets().filter((a) => a.kind === "audio" || a.kind === "video");
  const first = untrack(media)[0];
  const [step, setStep] = createSignal<Step>("speech");
  const [source, setSource] = createSignal<Source | null>(first ? { name: first.name, src: first.src } : null);
  const [language, setLanguage] = createSignal<CaptionLanguage>("auto");
  const [info, setInfo] = createSignal<CaptionDeviceInfo | null>(null);
  /** The model the user picked; until then the default for the device and the language. */
  const [model, setModel] = createSignal<CaptionModelId | null>(null);
  const [cached, setCached] = createSignal<{ ids: Set<CaptionModelId>; bytes: number }>({ ids: new Set(), bytes: 0 });
  const [metered, setMetered] = createSignal(false);
  const [allowMetered, setAllowMetered] = createSignal(false);
  const [progress, setProgress] = createSignal<CaptionsProgress | null>(null);
  const [failed, setFailed] = createSignal<string | null>(null);
  const [lines, setLines] = createSignal<CaptionLine[]>([]);
  const [heard, setHeard] = createSignal<{ language: string; seconds: number; device: string } | null>(null);
  const [selected, setSelected] = createSignal<number | null>(null);
  const [style, setStyle] = createSignal<CaptionStyle>("words");
  const [start, setStart] = createSignal<"video" | "playhead">("video");
  const [deleting, setDeleting] = createSignal(false);
  let abort: AbortController | null = null;
  const running = () => progress() !== null;
  const presence = useDialogPresence(() => props.onClose(), () => !running());
  onCleanup(() => abort?.abort());

  // What the device has, read once the dialog is up: no model, no runtime is loaded for it.
  const refresh = async () => setCached(await (await client()).cachedModels());
  void (async () => {
    const cl = await client();
    const found = await cl.deviceInfo();
    setInfo(found);
    setMetered(cl.meteredConnection());
    await refresh();
  })();

  const recommended = () => (info() ? defaultCaptionModel(info()!, language()) : "base");
  const chosen = () => model() ?? recommended();
  const device = () => (info() ? captionDevice(chosen(), info()!) : "wasm");
  const bytesOf = (id: CaptionModelId) => CAPTION_MODELS.find((m) => m.id === id)!.bytes[info() ? captionDevice(id, info()!) : "wasm"] + VAD_MODEL.bytes;
  const isCached = () => cached().ids.has(chosen());
  const needsConsent = () => metered() && !isCached() && !allowMetered();

  const busyText = createMemo(() => {
    const p = progress();
    if (!p) return false;
    if (p.phase === "runtime") return t("captionsReading");
    if (p.phase === "download") {
      const percent = p.total ? Math.floor((100 * (p.loaded ?? 0)) / p.total) : 0;
      return t(isCached() ? "captionsLoading" : "captionsDownloading", { percent });
    }
    if (p.phase === "vad") return t("captionsFinding");
    if (p.phase === "language") return t("captionsDetecting");
    if (p.phase === "transcribe") return t("captionsRecognizing", { done: Math.min((p.done ?? 0) + 1, p.steps ?? 1), total: p.steps ?? 1 });
    return t("captionsLoading", { percent: 0 });
  });

  const pick = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*,video/*";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) setSource({ name: file.name, file });
    });
    input.click();
  };

  const generate = async () => {
    const src = source();
    const found = info();
    if (!src || !found || running() || needsConsent()) return;
    setFailed(null);
    abort = new AbortController();
    const signal = abort.signal;
    setProgress({ phase: "runtime" });
    try {
      const cl = await client();
      void cl.keepModels();
      let data: Blob;
      if (src.file) data = src.file;
      else {
        const url = s.assetUrl(src.src ?? "");
        const res = url ? await fetch(url) : null;
        if (!res?.ok) throw new Error(t("captionsNoFile", { name: src.name }));
        data = await res.blob();
      }
      const audio = await cl.decodeAudio(data).catch(() => {
        throw new Error(t("captionsNoSound", { name: src.name }));
      });
      const started = performance.now();
      const result = await cl.transcribe(audio, { model: chosen(), language: language(), info: found, signal, onProgress: (p) => !signal.aborted && setProgress(p) });
      const config = s.config.now();
      const grouped = groupLines(result.words, { maxChars: config ? captionMaxChars(config.width, config.height) : 32 });
      setLines(grouped);
      setHeard({ language: result.language, seconds: (performance.now() - started) / 1000, device: result.timings.device });
      setSelected(null);
      setProgress(null);
      void refresh();
      if (!grouped.length) setFailed(t("captionsNoSpeech"));
      else setStep("words");
    } catch (e) {
      setProgress(null);
      if (signal.aborted) return;
      setFailed(e instanceof Error ? e.message : String(e));
      void refresh();
    } finally {
      abort = null;
    }
  };
  const stop = () => {
    abort?.abort();
    setProgress(null);
  };
  const removeModels = async () => {
    setDeleting(true);
    try {
      const cl = await client();
      cl.stopCaptions();
      await cl.deleteModels();
      await refresh();
    } finally {
      setDeleting(false);
    }
  };
  const insert = () => {
    const made = s.insertBlock("Captions", t("demoCaptions"), (v) => captionsCode(lines(), { ...v, at: start() === "playhead" ? v.frame : 0, style: style() }));
    if (made) presence.close(undefined, true);
  };

  const wordCount = () => lines().reduce((n, l) => n + l.words.length, 0);
  const languageName = (code: string) => (code === "vi" ? t("langVietnamese") : code === "en" ? t("langEnglish") : code);

  return (
    <Dialog
      open={presence.open()}
      onOpenChange={presence.onOpenChange}
      onBeforeClose={() => !running()}
      entrance="slide"
      title={t("captionsTitle")}
      titleAlign="center"
      drag={dragToClose({ pointer: true, label: t("close") })}
      closeLabel={t("close")}
      width={fit.width}
      padding={metrics.dialogPad}
      bodyHeight={fit.fits()}
      onLayout={fit.layout}
      footer={
        <>
          <Button size="sm" variant="secondary" onPress={() => (running() ? stop() : presence.close())}>
            {running() ? t("captionsStop") : t("cancel")}
          </Button>
          <Show
            when={step() === "words"}
            fallback={
              <BusyButton busy={busyText()} disabled={!source() || !info() || needsConsent()} onPress={() => void generate()}>
                {t("captionsGenerate")}
              </BusyButton>
            }
          >
            <Button size="sm" disabled={!lines().length} onPress={insert}>
              {t("captionsInsert")}
            </Button>
          </Show>
        </>
      }
    >
      <Box direction="column" gap={gap} width={INNER} onLayout={fit.content}>
        <Tabs
          size="sm"
          variant="pill"
          indicator={tabsIndicator()}
          items={[
            { value: "speech", label: t("captionsStepSpeech") },
            { value: "words", label: t("captionsStepWords"), disabled: !lines().length },
          ]}
          value={step()}
          onValueChange={(v) => setStep(v as Step)}
        />
        <Show when={step() === "speech"}>
          <Label width={INNER} maxLines={4} color={c.mutedForeground}>{t("captionsNote")}</Label>
          <HostList orientation="horizontal" scroll="none" gap={gap} align="end">
            <Select
              size="sm"
              width={INNER - gap - metrics.icon}
              label={t("captionsSource")}
              placeholder={t("captionsSourceNone")}
              items={[...media().map((a) => ({ value: `asset:${a.src}`, label: a.name })), ...(source()?.file ? [{ value: "file", label: source()!.name }] : [])]}
              value={source()?.file ? "file" : source()?.src ? `asset:${source()!.src}` : undefined}
              onValueChange={(v) => {
                const a = media().find((m) => `asset:${m.src}` === v);
                if (a) setSource({ name: a.name, src: a.src });
              }}
            />
            <IconButton icon={upload} label={t("captionsChoose")} onPress={pick} />
          </HostList>
          <HostList orientation="horizontal" scroll="none" gap={gap}>
            <Select
              size="sm"
              width={half}
              label={t("captionsLanguage")}
              items={CAPTION_LANGUAGES.map((l) => ({ value: l, label: t(LANGUAGE_LABEL[l]) }))}
              value={language()}
              onValueChange={(v) => v && setLanguage(v as CaptionLanguage)}
            />
            <Select
              size="sm"
              width={half}
              label={t("captionsModel")}
              items={CAPTION_MODELS.map((m) => ({
                value: m.id,
                label: `${m.name} · ${cached().ids.has(m.id) ? t("captionsInBrowser") : sizeLabel(bytesOf(m.id))}${info() && m.id === recommended() ? ` · ${t("captionsRecommended")}` : ""}`,
              }))}
              value={info() ? chosen() : undefined}
              onValueChange={(v) => v && setModel(v as CaptionModelId)}
            />
          </HostList>
          <Label width={INNER} maxLines={2} color={c.mutedForeground}>
            {info() ? t(device() === "webgpu" ? "captionsOnGpu" : "captionsOnCpu", { size: sizeLabel(bytesOf(chosen())) }) : t("captionsChecking")}
          </Label>
          <Show when={metered() && !isCached()}>
            <Switch label={t("captionsMetered", { size: sizeLabel(bytesOf(chosen())) })} pressed={allowMetered()} onPressedChange={setAllowMetered} />
          </Show>
          <Show when={failed()}>
            {(message) => (
              <Box width={INNER} padding={[8, 10]} color={c.muted} border={{ width: LINE, color: c.destructive }}>
                <Label width={INNER - 20} maxLines={4} color={c.destructive}>{message()}</Label>
              </Box>
            )}
          </Show>
          <Box width={INNER} height={1} color={look.hairline} />
          <HostList orientation="horizontal" scroll="none" gap={gap} align="center">
            <Label width={INNER - gap - 160} maxLines={2} color={c.mutedForeground}>
              {cached().ids.size ? t("captionsStored", { count: cached().ids.size, size: sizeLabel(cached().bytes) }) : t("captionsNoneStored")}
            </Label>
            <BusyButton variant="secondary" busy={deleting() && t("captionsDeleting")} disabled={!cached().ids.size || running()} onPress={() => void removeModels()}>
              {t("captionsDelete")}
            </BusyButton>
          </HostList>
          <Label width={INNER} maxLines={3} color={look.faint}>{t("captionsCredits")}</Label>
        </Show>
        <Show when={step() === "words"}>
          <Label width={INNER} maxLines={2} color={c.mutedForeground}>
            {heard() ? t("captionsSummary", { words: wordCount(), lines: lines().length, language: languageName(heard()!.language), seconds: heard()!.seconds.toFixed(1) }) : ""}
          </Label>
          <For each={lines()} keyed={false}>
            {(line, i) => (
              <Box direction="column" width={INNER} gap={4}>
                <LineRow
                  width={INNER}
                  time={clock(lineStart(line()))}
                  text={lineText(line())}
                  selected={selected() === i}
                  onPress={() => setSelected(selected() === i ? null : i)}
                />
                <Show when={selected() === i}>
                  <ThemeProvider theme={mono}>
                    <WordTable
                      width={INNER}
                      line={line()}
                      onWord={(w, change) => setLines((all) => editWord(all, i, w, change))}
                      onSplit={(w) => setLines((all) => splitLine(all, i, w))}
                    />
                  </ThemeProvider>
                  <HostList orientation="horizontal" scroll="none" gap={8}>
                    <Button size="sm" variant="secondary" disabled={i >= lines().length - 1} onPress={() => setLines((all) => mergeLines(all, i))}>
                      {t("captionsMerge")}
                    </Button>
                  </HostList>
                </Show>
              </Box>
            )}
          </For>
          <Box width={INNER} height={1} color={look.hairline} />
          <HostList orientation="horizontal" scroll="none" gap={gap}>
            <Select
              size="sm"
              width={half}
              label={t("captionsStyle")}
              items={CAPTION_STYLES.map((v) => ({ value: v, label: t(STYLE_LABEL[v]) }))}
              value={style()}
              onValueChange={(v) => v && setStyle(v as CaptionStyle)}
            />
            <Select
              size="sm"
              width={half}
              label={t("captionsStart")}
              items={[
                { value: "video", label: t("captionsStartVideo") },
                { value: "playhead", label: t("captionsStartPlayhead") },
              ]}
              value={start()}
              onValueChange={(v) => v && setStart(v as "video" | "playhead")}
            />
          </HostList>
        </Show>
      </Box>
    </Dialog>
  );
}

/** A caption line in the list: its start and its text; pressing it opens its words. */
function LineRow(props: { width: number; time: string; text: string; selected: boolean; onPress: () => void }): Element {
  const theme = useTheme();
  const c = theme.colors;
  const look = useLook();
  const timeWidth = 64;
  return (
    <Focusable
      width={props.width}
      direction="row"
      align="center"
      gap={8}
      padding={[4, 8]}
      label={`${props.time} ${props.text}`}
      onPress={() => props.onPress()}
      cursor={cursors.action}
      style={{ color: props.selected ? look.selection : CLEAR, border: { width: LINE, color: props.selected ? look.accent : CLEAR }, $hover: { color: props.selected ? look.selection : c.muted }, $focus: { color: c.focus } }}
    >
      <Label width={timeWidth} mono color={c.mutedForeground}>{props.time}</Label>
      <Label width={props.width - timeWidth - 24} maxLines={2} color={c.foreground}>{props.text}</Label>
    </Focusable>
  );
}

/** The words of a line: each one's text, start and end (seconds), and a cut before it. */
function WordTable(props: { width: number; line: CaptionLine; onWord: (index: number, change: { text?: string; start?: number; end?: number }) => void; onSplit: (index: number) => void }): Element {
  const theme = useTheme();
  const c = theme.colors;
  const gap = 6;
  const time = 76;
  const word = () => props.width - 2 * time - metrics.icon - 3 * gap;
  return (
    <Box direction="column" width={props.width} gap={4}>
      <HostList orientation="horizontal" scroll="none" gap={gap}>
        <Label width={word()} color={c.mutedForeground}>{t("captionsWord")}</Label>
        <Label width={time} color={c.mutedForeground}>{t("captionsWordStart")}</Label>
        <Label width={time} color={c.mutedForeground}>{t("captionsWordEnd")}</Label>
      </HostList>
      <For each={props.line.words} keyed={false}>
        {(w, k) => (
          <HostList orientation="horizontal" scroll="none" gap={gap} align="center">
            <WordField width={word()} value={w().text} onText={(v) => props.onWord(k, { text: v })} />
            <TimeField width={time} placeholder={t("captionsWordStart")} value={w().start} onValue={(v) => props.onWord(k, { start: v })} />
            <TimeField width={time} placeholder={t("captionsWordEnd")} value={w().end} onValue={(v) => props.onWord(k, { end: v })} />
            <Show when={k > 0} fallback={<Box width={metrics.icon} height={metrics.icon} />}>
              <IconButton icon={SPLIT} label={t("captionsSplit", { word: w().text })} onPress={() => props.onSplit(k)} />
            </Show>
          </HostList>
        )}
      </For>
    </Box>
  );
}

/**
 * A word's text. Letters apply as they are typed; a space (two words) or an empty field (the word
 * removed) applies on Enter or when the field is left, so the row does not change under the caret.
 */
function WordField(props: { width: number; value: string; onText: (text: string) => void }): Element {
  const [draft, setDraft] = createSignal<string | null>(null);
  const commit = () => {
    const d = draft();
    setDraft(null);
    if (d !== null && d !== props.value) props.onText(d);
  };
  return (
    <Input
      size="sm"
      width={props.width}
      placeholder={t("captionsWord")}
      value={draft() ?? props.value}
      onValueChange={(v) => {
        if (v && !/\s/.test(v)) {
          setDraft(null);
          props.onText(v);
        } else setDraft(v);
      }}
      onSubmit={commit}
      onFocusChange={(on) => !on && commit()}
    />
  );
}

/** A time in seconds, applied once it reads as one. */
function TimeField(props: { width: number; placeholder: string; value: number; onValue: (seconds: number) => void }): Element {
  const [draft, setDraft] = createSignal<string | null>(null);
  const bad = () => draft() !== null && parseSeconds(draft()!) === null;
  return (
    <Input
      size="sm"
      width={props.width}
      placeholder={props.placeholder}
      value={draft() ?? secondsLabel(props.value)}
      error={bad()}
      onValueChange={(v) => {
        setDraft(v);
        const seconds = parseSeconds(v);
        if (seconds !== null) props.onValue(seconds);
      }}
      onSubmit={() => setDraft(null)}
      onFocusChange={(on) => !on && setDraft(null)}
    />
  );
}
