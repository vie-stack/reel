// The input props of a composition: its default values and, optionally, a schema that says how a
// tool shows each one (Reel Studio's Inputs panel) and what a row of data must give (`reel render
// --data`, the studio's Batch). Types only: the core carries no code for them; the builders and the
// checks are in `@js-stack/reel/schema`.

/** A value an input prop can hold: plain JSON, so it can be written back into the source. */
export type InputValue = string | number | boolean;

/** The input props of a composition: names and their default values. */
export type InputProps = Record<string, InputValue>;

/**
 * How one input prop is edited. `label` names it in the studio (default: its name); `required`: a
 * row of data must give it (a batch never falls back to the default).
 */
export type PropField =
  | { type: "text"; label?: string; required?: boolean; multiline?: boolean }
  | { type: "number"; label?: string; required?: boolean; min?: number; max?: number; step?: number }
  | { type: "color"; label?: string; required?: boolean }
  | { type: "boolean"; label?: string; required?: boolean }
  | { type: "select"; label?: string; required?: boolean; options: readonly string[] }
  /** A file from `public/` (`/poster.jpg`) or an image's address (`https://...`). */
  | { type: "image"; label?: string; required?: boolean }
  /** A day, written `2026-12-22`. */
  | { type: "date"; label?: string; required?: boolean };

/** One field per input prop; a prop left out is shown by the type of its default value. */
export type PropsSchema<P extends InputProps = InputProps> = { [K in keyof P]?: PropField };

/** The value a field holds: a number, true or false, one of a select's options, or a string. */
export type FieldValue<F> = F extends { type: "number" }
  ? number
  : F extends { type: "boolean" }
    ? boolean
    : F extends { type: "select"; options: readonly (infer O)[] }
      ? O
      : string;

/**
 * The props a schema describes, as TypeScript types: `PropsOf<typeof schema>`.
 *
 *   const schema = { name: text({ required: true }), age: number(), ink: color() };
 *   const props: PropsOf<typeof schema> = { name: "An", age: 30, ink: "#ffffff" };
 */
export type PropsOf<S> = { -readonly [K in keyof S]: FieldValue<S[K]> };
