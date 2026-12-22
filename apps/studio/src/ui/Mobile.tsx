// The studio on a phone, a phone held sideways and a tablet, for a thumb. A phone is one column: the
// top bar, the picture as wide as the screen, the playback bar (ui/Playback.tsx), the timeline, and a
// tab bar along the bottom whose tabs show a panel in the timeline's place, so the picture and the
// playback bar stay in view and in reach. Held sideways, the picture and the playback bar take the
// left and the same tabs and panels the side. A tablet keeps the stage on the left (picture,
// playback bar, timeline) and one panel column on the right. All draw the same panels as the
// desktop, at their sizes; every control on their bars is a finger's size (`fingerTheme`,
// `metrics.target`). The arithmetic is model/layout.ts.
import { createMemo, For, Show, type Element } from "solid-js";
import { Box, Focusable, HostList, useFocusVisible, type HostNode } from "@tv-ui/base";
import { Icon, Tabs, ThemeProvider, useTheme, type IconData } from "@tv-ui/component";
import { tabsIndicator } from "@tv-ui/component/tabs/indicator";
import { layoutGrid, sparkles } from "@tv-ui/component/icons";
import { t, type MessageKey } from "../i18n/index.ts";
import type { Cell } from "../lib/cell.ts";
import type { Device } from "../lib/device.ts";
import { landscapeLayout, phoneLayout, tabletLayout, tabletStage } from "../model/layout.ts";
import type { View } from "../model/view.ts";
import type { Screen } from "../player/screen.ts";
import type { Studio } from "../studio.ts";
import { cursors, fingerTheme, metrics, useLook } from "../theme.ts";
import { AskAI } from "./AskAI.tsx";
import { Assets } from "./Assets.tsx";
import { TopBar, type DialogName } from "./Bars.tsx";
import { CodePane } from "./CodePane.tsx";
import { Files } from "./Files.tsx";
import { Inputs } from "./Inputs.tsx";
import { Inspector } from "./Inspector.tsx";
import { Layers } from "./Layers.tsx";
import { CenteredLabel, CLEAR } from "./parts.tsx";
import { PlaybackBar } from "./Playback.tsx";
import { Presets } from "./Presets.tsx";
import { Preview } from "./Preview.tsx";
import { Timeline, type TimelineView } from "./Timeline.tsx";

/** Every panel a phone's sheet or a tablet's column shows, in the order of their tabs. */
export const PANELS = ["layers", "inspector", "inputs", "presets", "ai", "code", "assets", "files"] as const;
export type PanelName = (typeof PANELS)[number];
export const isPanel = (v: unknown): v is PanelName => PANELS.includes(v as PanelName);

const PANEL_LABEL: Record<PanelName, MessageKey> = {
  layers: "layers",
  inspector: "tab_inspector",
  inputs: "tab_inputs",
  presets: "tab_presets",
  ai: "tab_ai",
  code: "code",
  assets: "assets",
  files: "files",
};

/** What the phone and the tablet share with the shell. */
export interface CompactProps {
  studio: Studio;
  screen: Screen;
  device: Device;
  view: Cell<View>;
  timeline: TimelineView;
  width: number;
  height: number;
  open: (dialog: DialogName) => void;
  /** The panel in view: a phone's in the timeline's place (null: the timeline), the tablet's column. */
  panel: Cell<PanelName | null>;
  /** Registers a pane for Tab. */
  at: (name: "layers" | "preview" | "timeline" | "inspector" | "code", node: HostNode) => void;
}

/** The panels under the Layers tab of a phone, picked by a row of tabs over them. */
const LAYER_GROUP: readonly PanelName[] = ["layers", "inspector", "assets", "files"];
/** A tablet's column: its eight panels in two rows of tabs. */
const TABLET_ROWS: readonly (readonly PanelName[])[] = [LAYER_GROUP, ["inputs", "presets", "ai", "code"]];

/** A row of tabs over a panel, a finger's size: one of `items`, or none of them selected (`value` elsewhere). */
function PanelTabs(props: { width: number; items: readonly PanelName[]; value: PanelName | null; onChange: (panel: PanelName) => void }): Element {
  const theme = useTheme();
  return (
    <Box width={props.width} height={metrics.target} direction="row" align="center" padding={[0, 4]} color={theme.colors.surface}>
      <ThemeProvider theme={fingerTheme}>
        <Tabs
          size="sm"
          variant="pill"
          gap={2}
          width={props.width - 8}
          clip
          indicator={tabsIndicator()}
          items={props.items.map((p) => ({ value: p, label: t(PANEL_LABEL[p]) }))}
          value={props.value !== null && props.items.includes(props.value) ? props.value : ""}
          onValueChange={(v) => isPanel(v) && props.onChange(v)}
        />
      </ThemeProvider>
    </Box>
  );
}

/** One panel at a size. */
function Panel(props: CompactProps & { which: PanelName; panelWidth: number; panelHeight: number }): Element {
  const s = props.studio;
  return (
    <Box width={props.panelWidth} height={props.panelHeight}>
      <Show when={props.which === "layers"}>
        <Layers studio={s} width={props.panelWidth} height={props.panelHeight} ref={(n: HostNode) => props.at("layers", n)} />
      </Show>
      <Show when={props.which === "inspector"}>
        <Inspector studio={s} width={props.panelWidth} height={props.panelHeight} ref={(n: HostNode) => props.at("inspector", n)} />
      </Show>
      <Show when={props.which === "inputs"}>
        <Inputs studio={s} width={props.panelWidth} height={props.panelHeight} onBatch={() => props.open("batch")} ref={(n: HostNode) => props.at("inspector", n)} />
      </Show>
      <Show when={props.which === "presets"}>
        <Presets studio={s} width={props.panelWidth} height={props.panelHeight} ref={(n: HostNode) => props.at("inspector", n)} />
      </Show>
      <Show when={props.which === "ai"}>
        <AskAI studio={s} width={props.panelWidth} height={props.panelHeight} onPaste={() => props.open("import-code")} onArticle={() => props.open("article")} onCaptions={() => props.open("captions")} ref={(n: HostNode) => props.at("inspector", n)} />
      </Show>
      <Show when={props.which === "code"}>
        <CodePane studio={s} width={props.panelWidth} height={props.panelHeight} ref={(n: HostNode) => props.at("code", n)} />
      </Show>
      <Show when={props.which === "assets"}>
        <Assets studio={s} width={props.panelWidth} height={props.panelHeight} onCaptions={() => props.open("captions")} ref={(n: HostNode) => props.at("layers", n)} />
      </Show>
      <Show when={props.which === "files"}>
        <Files studio={s} width={props.panelWidth} height={props.panelHeight} ref={(n: HostNode) => props.at("layers", n)} />
      </Show>
    </Box>
  );
}

/**
 * What a phone's tab shows in the timeline's place: the timeline (no panel), a panel, or under the
 * Layers tab its four panels with a row of tabs over them.
 */
function PanelArea(props: CompactProps & { areaWidth: number; areaHeight: number }): Element {
  const look = useLook();
  const grouped = () => props.panel() !== null && LAYER_GROUP.includes(props.panel()!);
  const top = () => (grouped() ? metrics.target + 1 : 0);
  return (
    <Box width={props.areaWidth} height={props.areaHeight}>
      <Show
        when={props.panel()}
        fallback={<Timeline studio={props.studio} view={props.timeline} width={props.areaWidth} height={props.areaHeight} ref={(n: HostNode) => props.at("timeline", n)} />}
      >
        {(which) => (
          <>
            <Show when={grouped()}>
              <PanelTabs width={props.areaWidth} items={LAYER_GROUP} value={which()} onChange={(p) => props.panel.set(p)} />
              <Box y={metrics.target} width={props.areaWidth} height={1} color={look.hairline} />
            </Show>
            <Box y={top()}>
              <Panel {...props} which={which()} panelWidth={props.areaWidth} panelHeight={Math.max(0, props.areaHeight - top())} />
            </Box>
          </>
        )}
      </Show>
    </Box>
  );
}

/** The tabs of a phone and a phone held sideways: the timeline and five panels. */
type TabId = "timeline" | "layers" | "inputs" | "presets" | "ai" | "code";
const TABS: readonly { id: TabId; icon: IconData; label: MessageKey }[] = [
  { id: "timeline", icon: { body: '<path d="M12 2v20"/><rect x="3" y="6" width="7" height="5"/><rect x="14" y="13" width="7" height="5"/>' }, label: "tab_timeline" },
  { id: "layers", icon: { body: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 12 10 5 10-5"/><path d="m2 17 10 5 10-5"/>' }, label: "layers" },
  { id: "inputs", icon: { body: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>' }, label: "tab_inputs" },
  { id: "presets", icon: layoutGrid, label: "tab_presets" },
  { id: "ai", icon: sparkles, label: "tab_ai" },
  { id: "code", icon: { body: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>' }, label: "code" },
];

/** The tab a panel lights: the timeline for none, Layers for the panels under it. */
const tabOf = (panel: PanelName | null): TabId => (panel === null ? "timeline" : LAYER_GROUP.includes(panel) ? "layers" : (panel as TabId));

/** The row of tabs: along a phone's bottom (its line on top), or atop a sideways phone's side column (its line under it). */
function TabBar(props: { x?: number; y: number; width: number; height: number; bottom: number; edge: "top" | "bottom"; panel: Cell<PanelName | null> }): Element {
  const theme = useTheme();
  const c = theme.colors;
  const look = useLook();
  const visible = useFocusVisible();
  const each = () => Math.floor(props.width / TABS.length);
  const bar = () => props.height - props.bottom - 1;
  const onTab = (id: TabId) => {
    // Layers again goes back to the layers from the inspector, the assets or the files.
    if (id === "timeline") props.panel.set(null);
    else props.panel.set(id);
  };
  return (
    <Box x={props.x} y={props.y} width={props.width} height={props.height} color={c.surface}>
      <Box y={props.edge === "top" ? 0 : props.height - 1} width={props.width} height={1} color={look.frame} />
      <HostList y={props.edge === "top" ? 1 : 0} orientation="horizontal" scroll="none" width={props.width} height={bar()}>
        <For each={TABS}>
          {(tab) => {
            const on = () => tabOf(props.panel()) === tab.id;
            return (
              <Focusable
                width={each()}
                height={bar()}
                direction="column"
                align="center"
                justify="center"
                gap={2}
                label={t(tab.label)}
                cursor={cursors.action}
                onPress={() => onTab(tab.id)}
                style={{ color: CLEAR, alpha: 1, $hover: { color: c.muted }, $focus: visible() ? { color: c.focus } : {} }}
              >
                <Icon icon={tab.icon} size={metrics.tabIcon} color={on() ? look.accent : c.mutedForeground} />
                <CenteredLabel width={each()} color={on() ? c.foreground : c.mutedForeground}>
                  {t(tab.label)}
                </CenteredLabel>
              </Focusable>
            );
          }}
        </For>
      </HostList>
    </Box>
  );
}

const aspectOf = (s: Studio) => {
  const cfg = s.config();
  return cfg ? cfg.width / cfg.height : 16 / 9;
};

/** The phone: one column, a panel in the timeline's place. */
export function PhoneShell(props: CompactProps): Element {
  const theme = useTheme();
  const look = useLook();
  const s = props.studio;
  // While a field in a panel is typed in, the picture and the playback bar fold away for the keyboard.
  const typing = () => props.device.keyboard() > 0 && props.panel() !== null;
  const layout = createMemo(() => phoneLayout(props.width, props.height, aspectOf(s), { top: metrics.compactTop, transport: metrics.playback, tabs: metrics.tabBar }, props.device.insets(), typing()));
  const screen = () => ({ width: props.width, height: props.height, bottom: props.device.insets().bottom });
  return (
    <Box width={props.width} height={props.height} color={theme.colors.background}>
      <Box x={layout().top.x} y={layout().top.y}>
        <TopBar studio={s} width={layout().top.width} open={props.open} form="phone" />
      </Box>
      <Box y={layout().top.y + layout().top.height} width={props.width} height={1} color={look.frame} />
      <Show when={!typing()}>
        <Box x={layout().preview.x} y={layout().preview.y}>
          <Preview studio={s} screen={props.screen} view={props.view} width={layout().preview.width} height={layout().preview.height} ref={(n: HostNode) => props.at("preview", n)} />
        </Box>
        <Box x={layout().transport.x} y={layout().transport.y}>
          <PlaybackBar studio={s} width={layout().transport.width} layout="stacked" view={props.view} timeline={props.timeline} pane={() => ({ width: layout().preview.width, height: layout().preview.height })} screen={screen()} />
        </Box>
      </Show>
      <Box y={layout().body.y - 1} width={props.width} height={1} color={look.frame} />
      <Box x={layout().body.x} y={layout().body.y}>
        <PanelArea {...props} areaWidth={layout().body.width} areaHeight={layout().body.height} />
      </Box>
      <TabBar y={layout().tabs.y} width={props.width} height={layout().tabs.height} bottom={props.device.insets().bottom} edge="top" panel={props.panel} />
    </Box>
  );
}

/** A phone held sideways: the picture and the playback bar on the left, the tabs and the panel on the side. */
export function LandscapeShell(props: CompactProps): Element {
  const theme = useTheme();
  const look = useLook();
  const s = props.studio;
  const layout = createMemo(() => landscapeLayout(props.width, props.height, { top: metrics.compactTop, transport: metrics.playbackRow, tabs: metrics.tabBar }, props.device.insets()));
  const screen = () => ({ width: props.width, height: props.height, bottom: props.device.insets().bottom });
  return (
    <Box width={props.width} height={props.height} color={theme.colors.background}>
      <Box x={layout().top.x} y={layout().top.y}>
        <TopBar studio={s} width={layout().top.width} open={props.open} form="landscape" />
      </Box>
      <Box x={layout().top.x} y={layout().top.y + layout().top.height} width={layout().top.width} height={1} color={look.frame} />
      <Box x={layout().preview.x} y={layout().preview.y}>
        <Preview studio={s} screen={props.screen} view={props.view} width={layout().preview.width} height={layout().preview.height} ref={(n: HostNode) => props.at("preview", n)} />
      </Box>
      <Box x={layout().transport.x} y={layout().transport.y}>
        <PlaybackBar studio={s} width={layout().transport.width} layout="row" view={props.view} timeline={props.timeline} pane={() => ({ width: layout().preview.width, height: layout().preview.height })} screen={screen()} />
      </Box>
      <Box x={layout().tabs.x - 1} y={0} width={1} height={props.height} color={look.frame} />
      <TabBar x={layout().tabs.x} y={layout().tabs.y} width={layout().tabs.width} height={layout().tabs.height + 1} bottom={0} edge="bottom" panel={props.panel} />
      <Box x={layout().panel.x} y={layout().panel.y}>
        <PanelArea {...props} areaWidth={layout().panel.width} areaHeight={layout().panel.height} />
      </Box>
    </Box>
  );
}

/** The tablet: the stage on the left, one panel column on the right under two rows of tabs. */
export function TabletShell(props: CompactProps): Element {
  const theme = useTheme();
  const look = useLook();
  const s = props.studio;
  const layout = createMemo(() => tabletLayout(props.width, props.height, { top: metrics.compactTop, transport: metrics.playback, tabs: 0 }, props.device.insets()));
  const stage = createMemo(() => tabletStage(layout().stage.height, metrics.playback));
  const screen = () => ({ width: props.width, height: props.height, bottom: props.device.insets().bottom });
  const which = () => props.panel() ?? "layers";
  const tabsHeight = TABLET_ROWS.length * metrics.target + 1;
  return (
    <Box width={props.width} height={props.height} color={theme.colors.background}>
      <Box x={layout().top.x} y={layout().top.y}>
        <TopBar studio={s} width={layout().top.width} open={props.open} form="tablet" />
      </Box>
      <Box y={layout().stage.y - 1} width={props.width} height={1} color={look.frame} />
      <Box x={layout().stage.x} y={layout().stage.y} width={layout().stage.width} height={layout().stage.height}>
        <Preview studio={s} screen={props.screen} view={props.view} width={layout().stage.width} height={stage().preview} ref={(n: HostNode) => props.at("preview", n)} />
        <Box y={stage().preview}>
          <PlaybackBar studio={s} width={layout().stage.width} layout="stacked" view={props.view} timeline={props.timeline} pane={() => ({ width: layout().stage.width, height: stage().preview })} screen={screen()} />
        </Box>
        <Box y={stage().preview + metrics.playback} width={layout().stage.width} height={1} color={look.frame} />
        <Box y={stage().preview + metrics.playback + 1}>
          <Timeline studio={s} view={props.timeline} width={layout().stage.width} height={stage().timeline} ref={(n: HostNode) => props.at("timeline", n)} />
        </Box>
      </Box>
      <Box x={layout().panel.x - 1} y={layout().panel.y} width={1} height={layout().panel.height} color={look.frame} />
      <Box x={layout().panel.x} y={layout().panel.y} direction="column">
        <For each={TABLET_ROWS}>{(items) => <PanelTabs width={layout().panel.width} items={items} value={which()} onChange={(p) => props.panel.set(p)} />}</For>
        <Box width={layout().panel.width} height={1} color={look.hairline} />
        <Panel {...props} which={which()} panelWidth={layout().panel.width} panelHeight={Math.max(0, layout().panel.height - tabsHeight)} />
      </Box>
    </Box>
  );
}
