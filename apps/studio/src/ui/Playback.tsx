// The playback bar of a phone, a phone held sideways and a tablet, for one thumb: a scrubber as wide
// as the bar, a large play button between the frame steps, the loop, and a Tools button whose bottom
// sheet holds the rest of the desktop's transport (the preview's quality, zoom and safe area, the
// timeline's zoom, split, marker and snapping, the ends, the sound). Every control is at least a
// finger's target (`metrics.target`, 44 pixels) without the tap's reach.
import { createSignal, For, Show, type Element } from "solid-js";
import { Box, Focusable, HostList, Slider as BaseSlider, useFocusVisible, useMeasureText } from "@tv-ui/base";
import { Button, Icon, Sheet, ThemeProvider, useTheme, type IconData } from "@tv-ui/component";
import { dragToClose } from "@tv-ui/component/dialog/drag";
import { bookmark, chevronLeft, chevronRight, maximize, minus, pause, play, plus, repeat, skipBack, skipForward, slidersHorizontal, volume2, volumeX } from "@tv-ui/component/icons";
import { t, type MessageKey } from "../i18n/index.ts";
import type { Cell } from "../lib/cell.ts";
import { timecode } from "../model/time.ts";
import { FIT, placeOf, zoomView, type View } from "../model/view.ts";
import { PREVIEW_QUALITIES, type PreviewQuality, type Studio } from "../studio.ts";
import { cursors, fingerTheme, LINE, metrics, useLook } from "../theme.ts";
import { CLEAR, IconButton, Label } from "./parts.tsx";
import { zoomTimeline, type TimelineView } from "./Timeline.tsx";

const svg = (body: string): IconData => ({ body });
const MAGNET = svg('<path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15"/><path d="m5 8 4 4"/><path d="m12 15 4 4"/>');
const SAFE_AREA = svg('<rect x="3" y="4" width="18" height="16"/><rect x="7" y="8" width="10" height="8"/>');
const SCISSORS = svg('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/>');

/** The playhead as a slider as wide as `width`: a tap jumps there, a drag scrubs, the arrows step a frame. */
export function Scrubber(props: { studio: Studio; width: number }): Element {
  const theme = useTheme();
  const c = theme.colors;
  const look = useLook();
  const visible = useFocusVisible();
  const s = props.studio;
  const last = () => Math.max(1, (s.config()?.durationInFrames ?? 1) - 1);
  const fps = () => s.config()?.fps ?? 30;
  return (
    <BaseSlider
      label={t("playhead")}
      length={props.width}
      min={0}
      max={last()}
      step={1}
      largeStep={Math.round(fps())}
      value={s.frame()}
      onValueChange={(v) => typeof v === "number" && s.seek(v)}
      formatValue={(v) => timecode(v, fps())}
      disabled={!s.config()}
      trackThickness={4}
      thumbSize={metrics.target}
      trackColor={c.muted}
      rangeColor={look.accent}
      cursor={cursors.action}
      // The thumb is the playhead: a bar in the accent as tall as a timeline track, in a finger's square.
      thumb={(k) => (
        <Box width={k.size} height={k.size} direction="row" justify="center" align="center">
          <Box width={k.dragging ? 6 : 4} height={metrics.track} color={look.accent} border={{ width: k.active && visible() ? 2 : 0, color: c.ring }} />
        </Box>
      )}
    />
  );
}

/** A button with its icon over its name, for a sheet of tools a finger presses. */
function ToolButton(props: { icon: IconData; label: string; onPress: () => void; active?: boolean; disabled?: boolean; width: number }): Element {
  const theme = useTheme();
  const c = theme.colors;
  const look = useLook();
  const visible = useFocusVisible();
  const [focused, setFocused] = createSignal(false);
  const ink = () => (focused() && visible() ? c.focusForeground! : props.active ? look.accent : c.foreground);
  const measure = useMeasureText();
  const room = () => props.width - 8;
  // A name that fits is centered under its icon (the column centers it); a longer one is cut to the button.
  const fits = () => measure(props.label, { fontFamily: theme.typography.fontFamily, fontSize: theme.typography.sm.fontSize }) <= room();
  const text = () => (focused() && visible() ? c.focusForeground! : c.mutedForeground);
  return (
    <Focusable
      width={props.width}
      height={metrics.target + 20}
      direction="column"
      align="center"
      justify="center"
      gap={4}
      label={props.label}
      disabled={props.disabled}
      cursor={cursors.action}
      onPress={props.onPress}
      onFocusChange={setFocused}
      style={{ radius: theme.radius.sm, color: CLEAR, alpha: 1, border: { width: LINE, color: look.frame }, $hover: { color: c.muted }, $focus: { color: c.focus }, $disabled: { alpha: 0.4 } }}
    >
      <Icon icon={props.icon} size={metrics.tabIcon} color={ink()} />
      <Show when={fits()} fallback={<Label width={room()} color={text()}>{props.label}</Label>}>
        <Label color={text()}>{props.label}</Label>
      </Show>
    </Focusable>
  );
}

const QUALITY_LABEL: Record<PreviewQuality, MessageKey> = { 1: "previewQualityFull", 0.5: "previewQualityHalf", 0.25: "previewQualityQuarter" };

/** The rest of the transport, in a bottom sheet: what a thumb needs less often than play and the playhead. */
function ToolsSheet(props: { studio: Studio; open: boolean; onClose: () => void; width: number; height: number; bottom: number; view: Cell<View>; timeline: TimelineView; pane: () => { width: number; height: number } }): Element {
  const theme = useTheme();
  const c = theme.colors;
  const s = props.studio;
  const pad = theme.spacing.md;
  const gap = theme.spacing.xs;
  // The body keeps a strip at its right for its scroll bar, so the bar never covers a button.
  const inner = () => Math.min(props.width, 560) - 2 * pad - metrics.scrollGutter - 2 * LINE;
  /** As tall as its tools ask, within the screen less a strip above it. */
  const sheet = () => Math.min(props.height - 48, metrics.tools + metrics.sheetChrome + props.bottom);
  /** Four buttons in a row. */
  const cell = () => Math.floor((inner() - 3 * gap) / 4);
  const picture = () => s.config.now() ?? { width: 1920, height: 1080 };
  const zoom = (factor: number) => props.view.update((v) => zoomView(v, factor, props.pane().width / 2, props.pane().height / 2, picture(), props.pane()));
  const percent = () => `${Math.round(placeOf(props.view(), s.config() ?? { width: 1920, height: 1080 }, props.pane()).scale * 100)}%`;
  const marked = () => s.markers().some((m) => m.frame === s.frame());
  const heading = (key: MessageKey) => <Label color={c.mutedForeground}>{t(key)}</Label>;
  const row = (children: Element) => (
    <HostList orientation="horizontal" scroll="none" gap={gap}>
      {children}
    </HostList>
  );
  return (
    <Sheet
      open={props.open}
      onOpenChange={(open: boolean) => !open && props.onClose()}
      side="bottom"
      size={sheet()}
      title={t("tools")}
      closeLabel={t("close")}
      drag={dragToClose({ pointer: true, distance: 120, label: t("close") })}
      bodyHeight={Math.max(metrics.dialogBody, sheet() - metrics.sheetChrome - props.bottom)}
      padding={[0, pad, pad + props.bottom, pad]}
    >
      <ThemeProvider theme={fingerTheme}>
        <Box width={inner()} direction="column" gap={theme.spacing.sm}>
          {heading("preview")}
          {row(
            <For each={PREVIEW_QUALITIES}>
              {(q) => (
                <Button size="sm" width={cell()} variant={s.previewQuality() === q ? "secondary" : "ghost"} label={`${t("previewQuality")}: ${t(QUALITY_LABEL[q])}`} onPress={() => s.setPreviewQuality(q)}>
                  {t(QUALITY_LABEL[q])}
                </Button>
              )}
            </For>,
          )}
          {row(
            <>
              <ToolButton width={cell()} icon={minus} label={t("zoomOut")} onPress={() => zoom(1 / 1.25)} />
              <ToolButton width={cell()} icon={maximize} label={percent()} onPress={() => props.view.set(FIT)} />
              <ToolButton width={cell()} icon={plus} label={t("zoomIn")} onPress={() => zoom(1.25)} />
              <ToolButton width={cell()} icon={SAFE_AREA} active={s.safeArea()} label={t("tool_safeArea")} onPress={() => s.safeArea.update((on) => !on)} />
            </>,
          )}
          {heading("timeline")}
          {row(
            <>
              <ToolButton width={cell()} icon={minus} label={t("zoomOut")} onPress={() => zoomTimeline(props.timeline, s, 1 / 1.5)} />
              <ToolButton width={cell()} icon={maximize} label={t("zoomFit")} onPress={() => zoomTimeline(props.timeline, s, null)} />
              <ToolButton width={cell()} icon={plus} label={t("zoomIn")} onPress={() => zoomTimeline(props.timeline, s, 1.5)} />
              <ToolButton width={cell()} icon={MAGNET} active={props.timeline.snap()} label={t("tool_snapping")} onPress={() => props.timeline.snap.update((on) => !on)} />
            </>,
          )}
          {row(
            <>
              <ToolButton width={cell()} icon={SCISSORS} disabled={!s.canSplit()} label={t("tool_split")} onPress={() => s.splitClip()} />
              <ToolButton width={cell()} icon={bookmark} active={marked()} label={t("tool_marker")} onPress={() => s.toggleMarker()} />
              <ToolButton width={cell()} icon={skipBack} label={t("tool_start")} onPress={() => s.seek(0)} />
              <ToolButton width={cell()} icon={skipForward} label={t("tool_end")} onPress={() => s.seek((s.config.now()?.durationInFrames ?? 1) - 1)} />
            </>,
          )}
          {heading("tool_sound")}
          {row(<ToolButton width={cell()} icon={s.muted() ? volumeX : volume2} active={!s.muted()} label={t(s.muted() ? "tool_soundOff" : "tool_soundOn")} onPress={s.toggleMute} />)}
        </Box>
      </ThemeProvider>
    </Sheet>
  );
}

/**
 * The playback bar: `stacked` (a phone, a tablet) is the scrubber over a row of buttons, `row` (a
 * phone held sideways) is both in one row. `bottom` is the safe area under the screen's tools sheet.
 */
export function PlaybackBar(props: {
  studio: Studio;
  width: number;
  layout: "stacked" | "row";
  view: Cell<View>;
  timeline: TimelineView;
  pane: () => { width: number; height: number };
  screen: { width: number; height: number; bottom: number };
}): Element {
  const theme = useTheme();
  const c = theme.colors;
  const s = props.studio;
  const [tools, setTools] = createSignal(false, { ownedWrite: true });
  const fps = () => s.config()?.fps ?? 30;
  const pad = 8;
  const gap = 4;
  const size = metrics.target;
  const time = () => timecode(s.frame(), fps());
  const total = () => timecode(Math.max(0, (s.config()?.durationInFrames ?? 1) - 1), fps());
  const clock = metrics.clock;
  const steps = () => (
    <>
      <IconButton side="top" size={size} icon={chevronLeft} label={t("stepBack")} onPress={() => s.step(-1)} />
      <IconButton side="top" size={metrics.play} primary icon={s.playing() ? pause : play} label={t(s.playing() ? "pause" : "play")} onPress={s.toggle} />
      <IconButton side="top" size={size} icon={chevronRight} label={t("stepForward")} onPress={() => s.step(1)} />
    </>
  );
  const ends = () => (
    <>
      <IconButton side="top" size={size} icon={repeat} active={s.loop()} label={t(s.loop() ? "loopOn" : "loopOff")} onPress={() => s.loop.update((on) => !on)} />
      <IconButton side="top" size={size} icon={slidersHorizontal} active={tools()} label={t("tools")} onPress={() => setTools(true)} />
    </>
  );
  const height = () => (props.layout === "row" ? metrics.playbackRow : metrics.playback);
  // The row: the buttons, the scrubber in the room between, the time and the rest.
  const rowScrubber = () => Math.max(0, props.width - 2 * pad - 4 * size - metrics.play - clock - 6 * gap);
  return (
    <Box width={props.width} height={height()} color={c.surface}>
      <Show
        when={props.layout === "stacked"}
        fallback={
          <HostList orientation="horizontal" scroll="none" x={pad} width={props.width - 2 * pad} height={height()} gap={gap} align="center">
            {steps()}
            <Scrubber studio={s} width={rowScrubber()} />
            <Box width={clock} height={size} direction="row" align="center">
              <Label mono>{time()}</Label>
            </Box>
            {ends()}
          </HostList>
        }
      >
        <Box x={pad} y={4} width={props.width - 2 * pad} direction="column">
          <Scrubber studio={s} width={props.width - 2 * pad} />
          <Box width={props.width - 2 * pad} height={metrics.play} direction="row" align="center" justify="space-between">
            <Box width={2 * size + gap} direction="column" justify="center">
              <Label mono>{time()}</Label>
              <Label mono color={c.mutedForeground}>{total()}</Label>
            </Box>
            <HostList orientation="horizontal" scroll="none" gap={gap} align="center">
              {steps()}
            </HostList>
            <HostList orientation="horizontal" scroll="none" gap={gap} align="center">
              {ends()}
            </HostList>
          </Box>
        </Box>
      </Show>
      <ToolsSheet
        studio={s}
        open={tools()}
        onClose={() => setTools(false)}
        width={props.screen.width}
        height={props.screen.height}
        bottom={props.screen.bottom}
        view={props.view}
        timeline={props.timeline}
        pane={props.pane}
      />
    </Box>
  );
}
