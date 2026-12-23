# Reel Studio design system

The studio is a technical tool for people who look at pictures all day, so the interface stays out
of the picture's way: monochrome, high contrast, square, flat, with one blue for what is selected.
Every token lives in [`src/theme.ts`](src/theme.ts); components read them and never write a color,
a radius or a line width of their own.

| Export | What |
| --- | --- |
| `studioDarkTheme`, `studioLightTheme`, `themes` | tv-ui's `ThemeTokens`: colors, radius, `borderWidth`, `caret`, spacing, typography |
| `looks`, `useLook()` | The studio's own colors (`StudioLook`): canvas, card, frame, hairline, accent, selection, ... |
| `LINE` | The width of every line: 1 |
| `metrics` | Sizes of the shell: bars, rows, tracks, dialogs, the code's lines, the color picker's popover |
| `cursors` | The cursor each kind of target shows |
| `fieldStyle(theme, fill?)` | The bordered field the studio draws itself (code values, swatches, problem cards) |
| `pickerFrame(theme, look)` | A color picker that is a whole popover (`padding={0}`): `card` fill, a 1px `frame` line on all four sides, `spacing.sm` padding, `radius.md` |
| `SANS`, `MONO` | The two type families |
| `codeColors`, `useCodeColors()` | The code editor's token colors |
| `themeName`, `setTheme` | The theme in use, kept for the next visit |
| `studioTheme` | The theme in use as one live object (tv-ui's `liveTheme`): `AppFrame` takes it once, and a switch recolors the app in place |

## Principles

1. **Monochrome.** Grays carry the whole interface. Color means something: blue is the selection,
   red an error, amber a warning, green success.
2. **One accent.** The blue marks what is selected or active: the selected layer's frame and tag,
   the selected clip, the playhead, snapping guides, the active code tab, keyboard focus. Nothing else is blue.
3. **Square.** Every radius is 0: panels, buttons, fields, tabs, pills, dialogs, popovers, clips.
4. **Lines, not shadows.** Panels are split by 1px `frame` lines, rows by 1px `hairline`s. No drop
   shadows, no glows, no gradients.
5. **Numbers in mono.** Anything read as a value (timecodes, frames, sizes, code) is monospaced so
   digits do not shift as they change.
6. **Calm under the pointer.** Hover changes a color or a tint only. Nothing moves or scales, on
   hover or on focus.

## Color

tv-ui tokens are read with `useTheme().colors`, studio tokens with `useLook()`. Values are RGBA hex.

### Surfaces and text

| Token | Where | Dark | Light |
| --- | --- | --- | --- |
| `look.canvas` | The window behind the panels; the preview's backdrop | `#101010` | `#f8f8f8` |
| `background` | The page | `#101010` | `#f8f8f8` |
| `surface` | Panels | `#0a0a0a` | `#ffffff` |
| `look.card` | Raised things: cards, popovers, timeline clips | `#171717` | `#ffffff` |
| `muted` | Field fills, hovered rows | `#262626` | `#f5f5f5` |
| `secondary` | Secondary buttons, a hovered card | `#2e2e2e` | `#ebebeb` |
| `foreground` | Text | `#fafafa` | `#0a0a0a` |
| `mutedForeground` | Labels, secondary text, a hovered border | `#a4a4a4` | `#5d5d5d` |
| `look.faint` | Text that matters least: ruler numbers, hints | `#a1a1a1` | `#6f6f6f` |
| `primary` / `primaryForeground` | The main button (Export) | `#e5e5e5` / `#171717` | `#171717` / `#fafafa` |
| `look.picture` | Behind the picture until its first frame | `#000000` | `#000000` |
| `look.safeAction` | Action-safe (90%) dashed guide over the picture | `#ffffff59` | `#ffffff59` |
| `look.safeTitle` | Title-safe (80%) dashed guide over the picture | `#ffffff8c` | `#ffffff8c` |
| `look.waveform` | Audio waveform bars inside unselected clips | `#ffffff40` | `#0a0a0a38` |
| `look.waveformActive` | Audio waveform bars inside selected clips | `#5fa1f3cc` | `#006bffcc` |

### Lines

| Token | Where | Dark | Light |
| --- | --- | --- | --- |
| `look.frame` | Around panels and the picture, splitters, clip borders, ruler ticks | `#303030` | `#c8c8c8` |
| `border` | Control borders at rest | `#ffffff1a` | `#e5e5e5` |
| `look.input` | Text field borders | `#ffffff26` | `#e5e5e5` |
| `look.hairline` | Between rows, code tabs and under headers | `#1b1b1b` | `#ebebeb` |

### Accent

| Token | Where | Dark | Light |
| --- | --- | --- | --- |
| `look.accent` | The selection's frame, the playhead, guides, the active code tab's top line | `#5fa1f3` | `#006bff` |
| `ring` | Keyboard focus | `#5fa1f3` | `#006bff` |
| `focus` / `focusForeground` | A focused button's fill and its ink | `#2466c3` / `#ffffff` | `#006bff` / `#ffffff` |
| `look.accentSolid` / `accentForeground` | The selected layer's name tag | `#2466c3` / `#ffffff` | `#006bff` / `#ffffff` |
| `look.accentHover` | A hovered accent fill | `#2158a7` | `#0059d6` |
| `look.selection` | The fill behind a selected clip or a range of code | `#0b3d91` | `#cce1ff` |

### Status

| Token | Dark | Light |
| --- | --- | --- |
| `destructive` | `#ff6568` | `#e40014` |
| `warning` | `#fbbf24` | `#a15c07` |
| `success` | `#4ade80` | `#15803d` |
| `info` | `#5fa1f3` | `#006bff` |

### Code

Mostly gray with keywords in the accent; every color reads at 4.5:1 or more on `surface`.

| Kind | Dark | Light |
| --- | --- | --- |
| keyword | `#5fa1f3` | `#0059d6` |
| string | `#86d6a4` | `#0b7a3e` |
| number | `#f2b56b` | `#a53f07` |
| type | `#c4a7ff` | `#6d28d9` |
| comment | `#949494` | `#6f6f6f` |
| call | `#fafafa` | `#0a0a0a` |
| punctuation | `#a1a1a1` | `#5d5d5d` |

## Typography

| Family | Token | Used for |
| --- | --- | --- |
| Sans | `SANS` (the theme's `fontFamily`: Geist 400, the web font the build ships in `fonts/`, then the system's sans) | Every label, title, menu, button, tab and dialog text |
| Mono | `MONO` | Timecodes, frame counts, ruler ticks, values in number fields, colors, asset sizes, code |

Sizes come from tv-ui's desktop scale: `sm` 12/16 (rows, labels), `md` 14/20 (body), `lg` 18/24
(dialog titles). The code editor sets 12px on 18px lines (`metrics.codeSize`, `metrics.codeLine`).
`Label` takes `mono` to switch family; number fields use `MONO` for their value.

## Geometry

- **Radius:** `radius.sm`, `md`, `lg` and `full` are all 0. Write `theme.radius.sm` where a style
  needs a radius (`theme.radius.full` for what tv-ui draws round: a thumb, a knob, a dot); a `Box`
  with none is already square. tv-ui caps every round shape at `radius.full` (`roundRadius`), so
  its pills, knobs, thumbs, dots, toasts' bars and menus are square here too.
- **Scrollbars:** 6px thin square thumbs (`thickness: 6`, `hoverThickness: 6`, `minThumb: 32`)
  on a transparent track (`#00000000`). Hover changes the thumb color only (`#ffffff33` → `#ffffff66`
  dark, `#0000002e` → `#00000059` light) and never widens the bar. A bar never draws over content:
  a list whose rows reach the pane's edge (layers, assets, files, the code's file list) is
  `metrics.scrollGutter` (8) narrower than its pane, and the bar sits in that strip at the right
  edge; a padded panel (the inspector, inputs, presets, Ask AI) already ends its fields further in,
  and the code leaves the bar's width plus 4 beside its text.
- **Lines:** `borderWidth` and `LINE` are 1. A divider is a 1px `Box`; a border is
  `{ width: LINE, color }`.
- **Inset borders:** a border without `offset` is drawn inside the box, so a bordered control is
  exactly as wide as an unbordered one and rows line up. The picture's frame and the selection's
  frame use `offset: 0`, on the edge of what they surround.
- **Spacing:** tv-ui's `spacing`: `xs` 4, `sm` 8, `md` 12, `lg` 20, `xl` 32.
- **Shell sizes (`metrics`):** top bar 40, transport 36, panel header 32, row 24, asset row 38
  (with a 30×30 thumbnail, `assetThumb`), ruler 24, track 26, splitter grab area 5 (its line 1px in the middle), dialog 480 wide with 24
  padding, dot grid step 14.
- **Dialogs:** titles are centered (`titleAlign="center"`) and every dialog uses tv-ui's top
  drag-to-close pill (`dragToClose()`); its title region drags it too (the adapter's `pointerTarget`
  extension, added in `main.tsx`), and its × keeps its own press. A dialog whose height changes while
  open (New project's tabs, Export's tabs and progress, Problems' list) takes `resize={dialogResize()}`
  (`@tv-ui/component/dialog/resize`): it eases to the new height on the theme's `motion`, never a jump.
  A dialog is as tall as its content: a list's body (`useDialogFit`'s `body(max)`: Keyboard shortcuts,
  Problems, Gallery, Share to gallery, Projects) is its content's measured height, scrolls only past
  `max`, 70% of the stage or the room the screen has, and while it scrolls its content is
  `view(max)` wide, 16px less, so the scroll bar covers nothing. Never a fixed body height: it leaves
  an empty panel under a short list. Keys in Keyboard shortcuts are key caps (`keyCaps`): each key a
  1px `border` box on `secondary` in `MONO`, the keys of one combination `spacing.xs` apart and the
  combinations `spacing.md` apart, ⌘ and ⇧ on a Mac, Ctrl and Shift elsewhere.

## Interaction

| State | What changes |
| --- | --- |
| Rest | Muted fill, a 1px `border` |
| Hover | The fill tints (`muted` or `secondary`) or the border turns `mutedForeground`. No ring, no scale |
| Pressed | The hover color |
| Destructive (Delete in a menu) | Text in `destructive`; hovered, a faint `destructive` fill (`destructive: true` on the menu entry) |
| Keyboard focus | A 1px `ring` (blue) border; a focused button fills with `focus` |
| Selected | `look.accent` frame, `look.selection` fill |
| Disabled | Alpha 0.4, the default cursor |
| Busy (its action runs) | Full color, a spinner before its label, the label says what it does ("Opening…"); it takes no press |

`fieldStyle(theme, fill?)` gives the rest, hover and focus of a bordered field in one call.

**Caret:** 1px wide in `foreground`, placed on the boundary between two characters, in text
fields, number fields and the code editor alike (`caret: { width: LINE, color: foreground }`).

### A running action

Whatever can take a noticeable time shows on the control that started it, from the press until it
ends, in `ui/Busy.tsx` and `ui/parts.tsx`: `BusyButton` (a small `Button` whose `busy` text replaces its label, with the
spinner before it), `Working` (the spinner and a text, in a row or for a list being read) and
`IconButton`'s `busy` (the spinner in place of the icon). The other controls that must wait are
disabled. The busy one is not: it stays in full color and keeps the focus (a disabled one would pass
the focus to the dialog's scrolling body, which then fills with `focus`). The text is read out.

The spinner is the `loader` icon, `metrics.spinner` (14, 16 on touch), in the ink of its text. The
renderer has no rotation, so its eight strokes light in turn, one turn a second. Under
`prefers-reduced-motion` it holds still and the text alone tells. A failure ends the busy state, says
why, and leaves the dialog open for another try. Work whose length is known (an export) has a
`Progress` too.

### Cursors

| Target | Cursor |
| --- | --- |
| Buttons, icon buttons, tabs, selects, layer and asset rows, timeline clips and track labels, a layer under the pointer in the preview | `pointer` (`cursors.action`) |
| Text fields, the code editor | `text` (`cursors.text`) |
| The timeline ruler, a clip's ends, a number field's value | `ew-resize` (`cursors.scrub`) |
| Splitters between side-by-side panes / stacked panes | `col-resize` / `row-resize` (from tv-ui) |
| Dragging a layer in the preview | `grabbing` (`cursors.drag`) |
| A dialog's or sheet's drag pill (its strip above the title) and its title region (not its ×) | `grab`, `grabbing` while it drags, `grab` again once let go (from tv-ui's `dragToClose`) |
| Corner resize handles on the preview selection box | `nwse-resize` / `nesw-resize` (`cursors.nwse` / `cursors.nesw`) |
| Disabled controls, empty space | `default` (`cursors.idle`) |

Pressable controls show `pointer` from the host on their own; set `cursor` only where a target
means something else. Every action has a hover look: a `Focusable` gives its fill through `style`
(never a bare `color` prop), so the theme's hover tint reaches it, or sets its own `$hover` (a
background change, never a ring); swatches and thumbnails sit in a cell whose background changes.
The theme's hover tint is tv-ui's default hover look (its `hoverFill`: the fill tinted toward the
foreground, no ring); the themes must never set `focus.hover: hoverOutline`, an outer hover ring,
which Studio never shows. The studio app's browser test hovers a button and checks that only its
background changes.

## Iconography

- Icons are vector `<Icon>`s from tv-ui's icon set, never text glyphs, so they stay sharp and
  centered at every device pixel ratio (they are rasterized at the screen's ratio).
- Icon buttons are square; the icon is 60% of the button, in `foreground` (or the primary or
  focus ink on those fills), and every icon button has a tooltip and a label.

## Long names

A name longer than its field stays on one line, cut with an ellipsis (tv-ui's Select does it for
its value and options), never running over what is beside it. The desktop's composition field
(220 wide) shows the whole path in a tooltip on hover and opens a 420-wide menu; the compact bar
cuts names from their start (`fitName`), since the end of a path says the most.

## The preview

The picture sits on `look.canvas` with a 1px `look.dot` dot every 14px: a technical grid drawn once
into one texture, so it costs one node. The picture has a 1px `look.frame` border; the selected
layer gets a 1px `look.accent` frame, 7×7 square corner resize handles (`c.surface` fill, 1px
`look.accent` border), and a name tag in `look.accentSolid` (or a count tag when multiple layers
are selected). While dragging or resizing, smart snap guides draw crisp 1px `look.accent` lines on
aligned edges and centers (hold `Alt` to bypass). When the safe-area overlay is toggled on, action-safe
(90%) and title-safe (80%) 1px dashed guides render in one live texture (`look.safeAction` and
`look.safeTitle`) over the picture.

Zoom and pan. Ctrl/Cmd+wheel, a trackpad's pinch and two fingers zoom around the pointer; the wheel
and two fingers pan. On a touch screen, once zoomed in, one finger pans too, unless it starts on the
selected layer (which it drags), and glides on when it lifts (`PAN_GLIDE_TIME` 325 ms, stopped by
any press, wheel or pinch, off under reduced motion); a tap selects, a double tap on no layer fits.
At fit one finger keeps dragging layers. While anything moves the last frame is stretched; 120 ms
after it holds still the player draws the part that shows at the screen's device pixels.

## Thumbnails

Pictures of the user's files are content, not chrome, so they are the only full-color things in the
panels besides the preview. Each sits in a square box (`radius` 0) with a 1px `look.frame` border on
a `muted` fill while it loads, and is drawn with `fit="cover"`.

- **Assets:** a 30×30 thumbnail (`metrics.assetThumb`) at the start of each row: the image itself,
  a frame of a video (taken once near its start, as a small JPEG, and shared by every row and clip
  that shows the file), or the kind's vector `<Icon>` for sounds, fonts, data, other files and a
  picture that cannot load.
- **Timeline clips:** an image or video clip (or a sequence, by the first picture inside it) that is
  wide enough for a thumbnail and its name starts with a crisp thumbnail at the clip's inner height
  (19px; as wide as the picture's shape, 0.75:1 to 2.4:1), then the same picture repeated as a strip
  at alpha 0.28 under the name, at most 48 tiles, each 1px apart. The name moves past the first tile.
- Pictures only the player can draw (blurs, SVG, a video's decoded frames) show no thumbnail.
- In the static studio, an example's files resolve from its player folder, the same as the player's;
  a browser project's from `project/<id>/`, served by the service worker.

## The volume

Beside the mute button, on a desktop transport bar wider than 820, the master volume is tv-ui's
base `Slider`, drawn like the scrubber: 56 wide, a 4px track (`muted`, filled in `look.accent`, or
`mutedForeground` while muted) centered in a box as tall as an icon button (`metrics.icon`), which
the pointer takes whole, and a 10px square thumb (`metrics.volumeThumb`). A click jumps there, a
drag follows, the arrows step 5%. Keyboard focus draws the outer ring around the box and turns the
thumb `foreground`; hover tints the box's fill only. Never a solid block as tall as the icon. Phones
and tablets have no volume slider: the Tools sheet has the sound's on and off.

## The preview quality

A compact `Select` in the transport bar (64 wide, sm) sets how many pixels the player draws:
**Full**, **1/2** or **1/4** of each side. The picture keeps its place and size in the pane (the
live texture is stretched with `fit="fill"`), so the frame, the selection, the handles, snap guides
and the safe area stay exactly where they were: every coordinate is still the video's. The choice
is kept for the next visit.

## Export

The dialog's tabs, one per kind, in a `pill` `Tabs` row: **Video** (MP4), **WebM**, **GIF**,
**PNG frames**, **Still**, **Sheet**. The selected tab's fill slides to the next one (tv-ui's
`tabsIndicator()`, the theme's 200 ms ease-out); on a phone, where the row is wider than the dialog
and scrolls, the fill scrolls with the tabs and a kind picked out of view scrolls into it. Under the tabs, a one-line note on what the kind makes, the
output field (**Folder** for PNG frames), then the kind's options as half-width `Select`s and number
fields in rows of two: frames and **Quality** (Low, Medium, High, Maximum); then for Video what it is
made for, for WebM the **Background** (keep transparency or opaque), for GIF frames per second and
**Size** (full, half, quarter), for PNG frames **Size**. A running job shows its frames, a `Progress`
bar and **Stop**; Export reads **Exporting…** with the spinner while a job runs. In the static studio, a muted line under the
note says the file downloads when the export ends, and, for Video and WebM in a browser without
WebCodecs, a `warning` line says so before anything starts.

## From GitHub, the gallery and sharing

**New project** has a third tab, **From GitHub**: a muted note and one sm `Input` for the address
(an inline error while it is not a GitHub address); the primary button reads **Import from GitHub**
and **Importing…** with the spinner while it runs, and a failure shows in the dialog's error box (the hourly limit
says when it resets). A ghost **Gallery** button in the top bar (in both studios) opens a 640-wide
dialog: a muted note naming the gallery repository, a primary **Share to gallery**, a `frame` line,
then one `Focusable` row per entry with a 160×90 thumbnail in a 1px `frame` box, the title, a muted
"by author" line and the description (Importing… while it opens; a `warning` line under the row
when it fails). **Share to the gallery** is the same dialog shape with three numbered steps, each a
foreground title and a muted note: secondary **Download project** and **Create a repository**;
Title and GitHub user name side by side, the repository address and the description full width,
the 160×90 thumbnail with its size and **Use the current frame**; the entry's file names in `MONO`.
Its footer holds **Open the upload page** (secondary) and **Download entry files** (primary), so
they stay in view while the body scrolls.

## Projects (the static studio)

A ghost **Projects** button after the composition picker opens a 600-wide dialog (the same `Dialog`
as the others: slide in, centered title, drag-to-close pill), opened by itself when there is no
project. From the top: a muted note on where projects are kept; a row of sm buttons, **New
project** (primary), **Import zip** and **Open folder** (secondary; Open folder only where the
browser has the File System Access API); a 1px `frame` line; **Your projects**, one row each: a
`Focusable` with the name and a muted line (open now, folder or browser, last change), tinted
`muted` on hover and for the open project, `focus` with the keyboard, then three `IconButton`s,
**Rename** (`pencil`: the row becomes an sm `Input` with Cancel and Rename; Enter renames),
**Download zip** (`download`) and **Delete** (`trash2`: a 1px `warning` box under the row asks, with
Cancel and a `danger` Delete). Then a `frame` line and **Examples**: rows with the `film` icon, the
name and a muted **Open a copy** on the right. While one of its actions runs, that control shows it
(**Opening…**, **Importing…**, **Renaming…**, **Deleting…**; **Making the zip…** in the project's
muted line, the spinner in its button) and the rest is disabled; the dialog closes on the project
once it is open, and stays when the action failed or the folder picker was closed. Nothing in it is a DOM control except the system's
file picker for a zip.

## The timeline

Each track header holds the track icon, its label, and two 20×20 square `IconButton`s for **Lock**
and **Mute** (locked tracks prevent drag/trim/split; muted audio tracks silence playback and muted
layer tracks hide preview output without touching source). Audio clips draw decoded monochrome/accent
waveforms (`look.waveform` / `look.waveformActive`) in one live texture per clip. Named cue markers
sit on the ruler in semantic theme colors (`accent`, `warning`, `destructive`, `success`) with
click-to-seek and inline rename/recolor/delete. A double click on a flag (or on the ruler, which adds
one) opens the marker's popup: a `look.card` box with a 1px `look.frame` border, `spacing.xs` inside
and between its two rows, the name's field (its label inside the frame) over one row of
`metrics.icon` cells (the four colors, Delete and Close), the field as wide as the row. It sits under
the ruler beside the marker, on the side that leaves the playhead clear (`markerPopupPlace` in
`model/time.ts`), so the ruler, the flag and the playhead stay in sight; where neither side has room
(a phone) it spans the pane at its bottom.

### Keyframe tracks

A layer whose code animates a prop with `interpolate` or `spring` has a chevron (`chevronRight` /
`chevronDown`, an 18×18 `IconButton`, `active` while open) at the start of its track header. Open,
the track is followed by one 26px row per animated prop (its own and those of plain layers inside
its clip; an inner sequence keeps its own track), labelled with the prop in `MONO` (an inner layer's
name first: `title · alpha`), indented one step further than the track.

- **Diamonds:** each keyframe is an 11×11 vector diamond (`DIAMOND_ICON` in `Timeline.tsx`, a
  square on its corner), centered on its frame. A keyframe whose frame is a number in the code is
  filled; one written as an expression (or a spring's end, which follows its stiffness) is an
  outline. Colors: `look.accent` for the picked one, `foreground` on the selected layer's rows,
  `mutedForeground` otherwise.
- **The span** from the first keyframe to the last is a 1px line through the row's middle in
  `look.frame` (`look.accent` on the selected layer's rows).
- **Pointer:** a press picks a keyframe (its layer is selected, the inspector shows it); a filled
  diamond drags with `ew-resize` (`cursors.scrub`), keeps between its neighbors, and catches on
  other keyframes, the playhead, markers and the clips' ends (a 1px `look.accent` guide; `Alt` lets
  go). A double press on a diamond goes to its call in the code; on an empty part of the row it adds
  a keyframe there. `Alt` with an arrow moves the picked keyframe by a frame (`Shift`: a second),
  `Delete` removes it, `K` adds one at the playhead.

## The keyframe panel

When a keyframe is picked, the inspector shows, under the layer's name, a **Keyframe · prop** title
with two 20×20 `IconButton`s (`plus`: add at the playhead; `trash2`: delete, disabled while the
track has two), then **Frame** and **Value** as half-width `MONO` number fields (disabled for what
the code writes as an expression, with the reason under them), then **Easing**:

- a **Preset** `Select`: Linear, Ease In, Ease Out, Ease In-Out, Bézier, Spring (and "Custom code"
  for an easing the studio cannot draw), with a half-width **Curve** `Select` (Quad, Cubic, Sine,
  Exponential, Circle) beside it for the three eases;
- the **curve**: a square box up to 180px with a 1px `look.frame` border on `surface`, the 0 and 1
  levels and both ends as 1px `look.hairline` lines, and the curve itself as a 1px `look.accent`
  line drawn in one live texture at the screen's pixel ratio (the y range grows when it overshoots);
- for a Bézier, its two control points as 7×7 square handles (`surface` fill, 1px `look.accent`
  border, `look.selection` on hover, `ring` on focus, `grabbing` cursor) joined to the ends by 1px
  `look.frame` lines, and `x1 y1 x2 y2` as number fields; for a spring, **Damping**, **Stiffness**
  and **Mass** in a row of three.

One easing applies to every segment of a call, and the panel says so. A change is written once it
rests; a dragged handle redraws the curve as it moves and writes on release.

## Videos from data (the Batch)

A dialog `metrics.batchDialog` (680) wide, loaded when it first opens (`ui/Batch.tsx`, its strings in
`i18n/batch.ts`; `pnpm size` fails when any of it is in the first load). Its body is as tall as its
content, up to `metrics.batchBody` (560) and the screen's cap, and scrolls past it with its content
narrowed by the bar's gutter, as the list dialogs (`useDialogFit`'s `body` and `view`). Three `pill` tabs:

- **1. Data**: a muted note; a `MONO` multiline field to paste into, **Use pasted data** and **Open
  file** (secondary); an address field with **Load** (a `BusyButton`: **Loading…** with the spinner).
  Then a `muted` line (rows, columns, where from) or a `destructive` one (why the data does not read),
  and the first `metrics.batchTableRows` rows as a table: a 1px `frame` border, the header row on
  `muted`, rows split by `hairline`s, as many columns as fit at `metrics.batchColumn`, each cell one
  line with an ellipsis; a `muted` line says how many more columns and rows there are.
- **2. Fields**: one half-width `Select` per field in rows of two (one a row on a phone), labelled
  `Name · type · required`, its items the columns and **Default**. Under a hairline, the summary
  (`foreground` when every row is ready, `warning` when some are not) and up to 12 problems, one
  line each, `destructive` for an error and `warning` for a value kept at a limit; **Checking
  images…** (`Working`) while images load.
- **3. Render**: the file names (`MONO`, its error naming an unknown `{placeholder}`), a muted line
  listing the placeholders, **Format** and **Save to** as half-width `Select`s, the overall
  `Progress` with its label, then the rows `metrics.batchPageRows` at a time in a 1px `frame` box:
  the number (`MONO`, `muted`), the file name (`MONO`) with its first error under it in
  `destructive`, the status (`muted` waiting, `foreground` done with its time, `destructive` failed),
  and an `eye` `IconButton` that previews the row. Pages turn with `chevronLeft`/`chevronRight`
  `IconButton`s. A finished zip shows **Download zip** (and **Share** on touch). A last `muted` line
  gives the same command for a terminal.

Footer: **Close**, then **Next** on the first two tabs; on the third **Stop** (secondary, while it
runs), **Retry failed** (secondary, when rows failed or stopped), and **Render all** (**Resume** when
rows are left from before), a `BusyButton` reading **Rendering 2 of 4…** with the spinner, never
disabled while it runs. Previewing a row swaps the dialog for a bar with no scrim at the bottom of the
screen (docked on touch): **Row 2 of 4**, the file name, previous and next rows, play, the row's
status, **Close** and **Back to the batch**.

## The side tabs

The pane above the code has a `pill` `Tabs` row in its `Header`: **Inspector**, **Inputs**,
**Presets**, **Ask AI**. The choice is kept for the next visit. The selected tab's fill slides from
tab to tab (`indicator={tabsIndicator()}`, over the theme's motion), as in the left pane's
**Layers**, **Assets**, **Files** and the New project dialog's tabs. Each pane's row is one bar for all
its panels (`HeaderTabs` over the shown panel's header, whose
`lead` is `HeaderSpace`), so a switch moves the fill instead of drawing a new bar. Every panel scrolls on its own and
uses the inspector's fields, gaps and type.

- **Inputs**: one bordered field per input prop, by its kind (text, long text, number, a `range` row
  of a `Slider` and a 72 wide `MONO` number when the schema has `min` and `max`, color, switch,
  choice, an image from the assets). A reset `IconButton` (`refreshCw`) in the header; under a
  hairline, **Save as defaults** (`primary`) and how many values differ from the code, in `muted`.
  Under the panel's note, an entry row (`EntryButton` in `ui/parts.tsx`, as Ask AI's **From
  article**: a `table` icon in a 1px `frame` square, the name, a note in `muted`, a `chevronRight`)
  opens **Videos from data**.
- **Presets**: two groups, **Blocks** and **Transitions**, each row a `Focusable` the width of the
  panel: a 96x54 thumbnail with a 1px `frame` border, the name, a one-line note in `muted`, and a
  `plus` icon at the end. Hover tints the row; disabled rows are at the disabled alpha. The
  thumbnails are JPEGs rendered by reel from each preset's code (`pnpm studio:presets`, into
  `public/presets/`), so they show exactly what is inserted.
- **Ask AI**: a multiline request field, the sites as half-width secondary `Button`s in rows of two,
  then **Copy prompt** (`primary`) and **Paste the answer**. No site logo: the names only. A
  `globe` `IconButton` in the header and a row at the end of the panel (a `globe` in a 1px `frame`
  square, the name, a note in `muted`, a `chevronRight`) open **From article**: a dialog at the
  new project dialog's width with two `pill` tabs, **1. Prompt** (the link field with its error,
  two rows of half-width `Select`s, the credit's `Switch`, **Paste the answer**; footer **Copy
  prompt**) and **2. Answer** (a mono multiline field whose error says what is wrong, a line on
  what it will make; footer **Create video**).
- **Captions from speech**: a `captions` `IconButton` in the Assets header and a second row at the
  end of the Ask AI panel (a `captions` icon in the same 1px `frame` square) open a dialog at 560
  wide with two `pill` tabs. **1. Speech**: a note in `muted`; the file as a `Select` of the
  project's sounds and videos beside an `upload` `IconButton` for a file from the device; the spoken
  language and the model as half-width `Select`s (each model's first download, "in this browser"
  when it is kept, "recommended" for the device's default); a `muted` line on where it runs and what
  it downloads; on a metered connection a `Switch` that allows the download; an error in a 1px
  `destructive` box; under a hairline, how many models the browser keeps and **Delete models**
  (`BusyButton`, secondary). The footer's **Generate captions** is a `BusyButton` whose label is the
  phase ("Downloading 34%", "Finding speech…", "Recognizing 2/3…"); the footer's secondary button
  turns into **Stop** meanwhile (it is never disabled). **2. Words**: a `muted` summary, then one
  row per line (a `Focusable` with the line's start in `MONO` at 64 wide and its text; the open
  line takes the `selection` fill and a 1px `accent` border, hover tints the others `muted`), the
  open line's words as a table of `MONO` fields (the word, its start and end, a lucide scissors
  `IconButton` that starts a new line at that word) and **Join with the next line**; under a
  hairline, the style and where the file starts as half-width `Select`s. Footer **Insert captions**.
  The captions themselves are content (they are drawn in the video, not in the studio): a dark band
  `#000000b3` behind the line, white bold type, and in the word style a `#ffd23f` box behind the
  word being said, with the words still to come at alpha 0.6.

## The code and the layers

The caret in the code pane selects the layer of its line: a line of the layer's pose
(`title.x = ...`) first, else the innermost call or element around it; nodes one call makes give
the first of them (or the selected one, when it is among them). Only the selection moves: the code
keeps the focus and the caret, and the code does not scroll to the selected layer while it is being
edited.

## Phones and tablets

The same build lays itself out by the stage's width, and its height for a phone held sideways
(`formFactor` in `model/layout.ts`). On a phone and a tablet every control on the bars (the top bar,
the playback bar, the tabs) is a finger's target, at least 44px (`metrics.target`, `TOUCH_TARGET`)
with no help from the tap's reach: the bars draw in `fingerTheme` (the theme with `spacing.xs` grown
so a small button, tab and select are 20 + 2 × 12 = 44px tall) and their `IconButton`s take
`size={metrics.target}`.

| Window | Form | Layout |
| --- | --- | --- |
| under 600 wide | phone | One column: the top bar (`metrics.compactTop` 48), the preview full width (its height from the picture's aspect), the playback bar, the timeline or a panel in its place, and a bottom tab bar (`metrics.tabBar` 56) |
| 600 to 1024 wide, under 600 tall and wider than tall | landscape | A phone held sideways: on the left the top bar, the preview and the playback bar in one row (`landscapeLayout`); on the right (`landscapePanelWidth`: 42% of the width, 300 to 420) the tabs over the timeline or a panel |
| 600 to 1024 wide | tablet | The top bar; on the left the preview, the playback bar and the timeline (38% of the column); on the right one panel column (`tabletPanelWidth`: 38% of the width, 300 to 400) under two rows of panel tabs |
| over 1024 wide | desktop | Unchanged |

- **The playback bar** (`ui/Playback.tsx`, phone and tablet: `metrics.playback` 104; sideways: one
  row, `metrics.playbackRow` 52), for one thumb: a scrubber as wide as the bar (tv-ui's base
  `Slider`, 44px tall, its thumb the playhead: a bar in `look.accent` as tall as a track; a tap jumps
  there, a drag scrubs, the arrows step a frame), under it the time and the length in `MONO`, One
  frame back, **Play** (`metrics.play` 52, the primary fill) and One frame on in the middle, and Loop
  and **Tools** (`slidersHorizontal`) at the end. Tools opens a tv-ui `Sheet` docked at the bottom
  with its drag pill: the preview's quality (Full, 1/2, 1/4), zoom out, fit (its percent), zoom in and
  the safe area; the timeline's zoom out, fit, zoom in and snapping; split, marker, the first and the
  last frame; and the sound. Each is an icon over its name (up to two lines), 72px tall
  (`metrics.toolButton`), four to a row, a 1px `frame` border, the active ones' icons in
  `look.accent`.
- **The tab bar** (phone at the bottom, sideways atop the side column): **Timeline**, **Layers**,
  **Inputs**, **Presets**, **Ask AI** and **Code**, each a 22px icon (`metrics.tabIcon`) over a `sm`
  label, the active one's icon in `look.accent`. A name under an icon is a `CenteredLabel`
  (`ui/parts.tsx`): a tv-ui text has no alignment and draws from its box's left, so each line is a
  text as wide as its letters, which the column centers, and only a line wider than its cell gets the
  cell's width and an ellipsis; a tools button's name wraps onto a second line first. The test reads
  every name's middle against its icon's (`__studioInk`). A tab shows its panel in the timeline's place, so the
  preview and the playback bar stay in view and in reach (nothing modal, nothing over the picture);
  Timeline shows the timeline again. Layers stays lit for the inspector, assets and files, which a
  row of `pill` `Tabs` over the panel picks.
- **The tablet's panel tabs:** its eight panels in two rows of `pill` `Tabs`, 44px tall, all in view:
  Layers, Inspector, Assets, Files; Inputs, Presets, Ask AI, Code. The selected one's fill slides
  with `tabsIndicator()`.
- **The top bar** (`CompactTopBar`): the composition `Select` (names cut with an ellipsis to fit),
  Undo, Redo, on a phone the Export icon (`upload`) and on a tablet Problems and Export, and a
  **More** `IconButton` (`ellipsisVertical`) with a tv-ui `Menu`: Projects, New project, Gallery,
  Problems (phone), Language, Theme, and Shortcuts where there is a keyboard.
- **Dialogs** are as wide as the stage on touch (`useDialogFit`), docked at the bottom by tv-ui,
  their bodies at most 70% of the height, and every body scrolls when its panel would not fit.
- **Insets and the keyboard:** the page asks for `viewport-fit=cover`; the safe area's insets
  (`env(safe-area-inset-*)`, read by `lib/device.ts`) pad the top bar, the tab bar, the side column
  and the sheets. The stage ends above an on-screen keyboard (from `visualViewport`); on a phone,
  while a panel is open and the keyboard is up, the preview and the playback bar fold away so the
  field and the tab bar stay in view above it.

### Touch

Touch sizes apply where a finger is the main pointer (`(pointer: coarse)`, `TOUCH` in `theme.ts`),
whatever the width:

- **Density:** compact like the desktop, a step larger: a finger's target comes from tv-ui's touch
  reach, not from the size of what is drawn. A tap that lands on nothing pressable presses the
  control nearest it within 12px (`TOUCH_REACH`), in the layer it lands in (a dialog's or a sheet's
  panel included), so a 32px button with room around it takes taps over 56px. A tap on a disabled
  control, or nearer one than any other (a disabled Redo beside Undo), presses nothing. Rows that
  touch each other keep their own 32px each. Never pad a control's box only to catch a finger.
- **Type:** `sm` 14/20, `md` 15/20, `lg` 18/24. **Spacing:** `xs` 6, `sm` 10, `md` 14, `lg` 20,
  `xl` 32, so a small button, tab, select and field are 20 + 2 × 6 = 32px tall: as tall as a row.
- **Metrics:** top bar 44 (48 on a phone or a tablet, with 44px controls), transport 40, panel
  header 36; row 32; `icon` 32 (every `IconButton`'s least size; 26 with a mouse; its glyph 60% of
  it); asset row 44 with a 34×34 thumbnail; ruler 26; track 40; tab bar 56; code 13px on 20px lines.
  The bars of a phone and a tablet are 44px and more (above). Preview handles are 11px with a 22px catch; clip
  ends, keyframes and markers catch a finger at 14 to 22px.
- **Dialogs:** a dialog's body scrolls when the panel would not fit the screen (a phone held
  sideways, the keyboard up; `useDialogFit`'s `fits`, from the panel's and the body's layouts), so
  its footer stays in view; a list's body (`body`) is as tall as its content up to 70% of the height
  and the room the screen has (never capped under `metrics.dialogBody`, 120), docked as a sheet too. Docked, a dialog's height follows its
  content at once: the eased height (`dialogResize`) is for a mouse, since it caps the panel at the
  screen and hides the height the fit measures. Fields go three to a row while each is at least
  `metrics.fieldMin` (150) wide, `metrics.formGap` (12) apart; else two, and the third below.
- **Panel headers:** the side pane is never narrower than its tabs, the space after them and its
  header's tools (`headerTabsRoom` in `parts.tsx`: two icon buttons), so on a tablet held sideways
  the tabs never run into the Delete and + buttons. A layer row's glyphs are `metrics.glyph` with
  `metrics.glyphGap` between them, and a press within `metrics.expandCatch` of its indent toggles it.
- **Notices:** toasts come at the top center on touch (bottom right with a mouse), so they never
  cover a docked dialog's buttons or the tab bar. A finished export's Share takes the focus, so a
  scrolling dialog body brings it into view.
- **Fields:** a color field is the text field with the swatch after it, so its label lines up with
  the other fields'.
- **Gestures:** a finger drags a layer, a clip, a clip's end or a keyframe (with the same snapping
  as the mouse: the playhead, markers, other clips' ends); on empty timeline it scrolls, and a tap
  there seeks. Two fingers pinch to zoom and pan the preview and the timeline (`createPinch`), and
  never move a layer. A long press (500 ms, within 10px) opens the layer menu (`LayerMenu.tsx`):
  Show or Hide, Split, Show in the code, Delete, and on a clip Lock and Mute track. A right click
  opens the same menu with a mouse. Lists, panels and the code scroll by a swipe with inertia.
- **Performance:** the preview quality starts at 1/2 on touch screens and narrow windows, and the
  canvas draws at most 2 device pixels per CSS pixel and 2560×1440 device pixels.
- **Export:** on a touch screen a finished export waits in the export dialog with **Share** (the
  system share sheet, `navigator.share` with the file) and **Save to device** (a download); with no
  share sheet the file downloads at once.

### Installing

The static studio is an installable web app: `manifest.webmanifest` (standalone, `#101010`), the
splash's mark (a film frame with a play triangle) in `#fafafa` on `#101010` as its icon
(`public/icons/`, made by `pnpm studio:icons`: 192, 512, a maskable 512 and the 180 touch icon), and a `theme-color` that follows the theme's `canvas`. Its service
worker keeps the app shell, so it opens with no network.

## Rules

- **The app's own style, always.** Anything added follows this design system exactly and never
  falls back to a tv-ui default where Studio differs: radius 0, 1px borders, hover changes the
  background with no outer ring, icons (never characters) on buttons, the pointer cursor on
  actions, and the sizes and type of `metrics`, `theme.spacing` and `theme.typography`. When a tv-ui
  component draws its own default (a round pill, a menu item with no hover), fix it in tv-ui so the
  theme reaches it, not with a one-off override here.
- Colors, radii, line widths and sizes come from the theme, `useLook()`, `metrics` or `LINE`; no
  one-off literal values. A literal color is allowed only for what the user makes (a new layer's
  color, the color picker's swatches).
- Before a change to the UI goes out, compare its screenshots with the existing screens (desktop, a
  390x844 and a 360x780 phone, a phone held sideways at 844x390 and an 820x1180 tablet) and fix
  what does not match.
- tv-ui components only; no DOM layer.
- No scale on focus or hover; no shadows.
- Under a finger, the controls in panels and lists are compact (`metrics.row`, `metrics.icon`: 32px)
  and take taps within 12px around them (tv-ui's touch reach); never pad a box only to catch a
  finger. The bars of a phone and a tablet (top bar, playback bar, tabs, tools) are a finger's
  target, 44px or more (`metrics.target`, `fingerTheme`), and their browser test checks it.
- Every string goes through `t()` in English and Vietnamese.
- A theme or language switch changes the app in place, never by drawing it again: `useTheme()`,
  `useLook()` and `useCodeColors()` are live and `t()` reads the language, so read a token or a
  string where it is drawn (a prop, a getter), never into a `const` at setup. A picture drawn on a
  canvas (dots, a waveform, a curve) is drawn again in an effect that reads its colors. A list of
  items keys by value, so items made again with new labels keep their rows and the focus.
- A new token goes in `theme.ts` for both themes and in this file.
