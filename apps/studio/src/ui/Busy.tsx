// What shows that an action is running (with the Spinner of parts.tsx): a button whose label turns to
// what it does ("Opening…"), beside controls that are only disabled meanwhile.
import { createEffect, createSignal, type Element } from "solid-js";
import { Box, useAnnounce, useFocusVisible, useMeasureText, type Color } from "@tv-ui/base";
import { Button, useTheme, type ButtonProps } from "@tv-ui/component";
import { cursors, metrics } from "../theme.ts";
import { Label, Spinner } from "./parts.tsx";

/** A spinner and what is going on, read out as it appears. */
export function Working(props: { text: string; width?: number; color?: Color }): Element {
  const theme = useTheme();
  const say = useAnnounce();
  const gap = theme.spacing.xs;
  createEffect(() => props.text, (text) => say(text));
  return (
    <Box direction="row" align="center" gap={gap}>
      <Spinner color={props.color} />
      <Label width={props.width === undefined ? undefined : props.width - metrics.spinner - gap} color={props.color ?? theme.colors.mutedForeground}>{props.text}</Label>
    </Box>
  );
}

export interface BusyButtonProps extends ButtonProps {
  /** What it is doing ("Opening…") while its action runs, or a falsy value while none does. */
  busy?: string | false | null;
}

/**
 * tv-ui's small Button with a busy state: a spinner, and `busy` in place of its label. It keeps its
 * full color and the focus, so it stands out among controls disabled meanwhile, and takes no press.
 */
export function BusyButton(props: BusyButtonProps): Element {
  const theme = useTheme();
  const say = useAnnounce();
  const measure = useMeasureText();
  const visible = useFocusVisible();
  const [focused, setFocused] = createSignal(false);
  const type = () => theme.typography.sm;
  const pad = () => theme.spacing.sm;
  /** The spinner's room before the label. */
  const lead = () => (props.busy ? metrics.spinner + theme.spacing.xs : 0);
  // Always given: a box that had a width does not go back to its content's when the width is taken away.
  const width = () => 2 * pad() + lead() + Math.ceil(measure(props.busy || props.children, { fontFamily: theme.typography.fontFamily, fontSize: type().fontSize }));
  const ink = () => {
    const c = theme.colors;
    if (focused() && visible()) return c.focusForeground;
    return props.variant === "secondary" ? c.secondaryForeground : props.variant === "danger" ? c.destructiveForeground : c.primaryForeground;
  };
  createEffect(() => props.busy, (text) => {
    if (text) say(text);
  });
  return (
    <Box direction="row" align="center">
      <Button
        size="sm"
        variant={props.variant}
        disabled={!props.busy && props.disabled}
        width={width()}
        padding={[0, pad(), 0, pad() + lead()]}
        cursor={props.busy ? cursors.idle : cursors.action}
        onFocusChange={setFocused}
        onPress={() => {
          if (!props.busy) props.onPress?.();
        }}
      >
        {props.busy || props.children}
      </Button>
      {/* After the button, so it is drawn over its fill: a box of no size, the spinner back at the button's start. */}
      <Box width={0} height={metrics.spinner}>{props.busy ? <Spinner x={pad() - width()} color={ink()} /> : null}</Box>
    </Box>
  );
}
