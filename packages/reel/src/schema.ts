// @js-stack/reel/schema: builders for a composition's input props schema, and the checks a tool uses
// on values it passes in. Opt-in: a schema is plain objects, so a composition can write it without
// this entry; the core carries only the types. Each builder keeps its options in its type, so
// `PropsOf<typeof schema>` is the props' TypeScript type.
//
//   import { color, number, text, type PropsOf } from "@js-stack/reel/schema";
//   const schema = { title: text({ required: true }), size: number({ min: 40, max: 200 }), ink: color() };
//   const props: PropsOf<typeof schema> = { title: "Hello", size: 120, ink: "#ffffff" };
//   defineComposition({ ..., props, schema,
//     setup(stage, props) { stage.node({ text: props.title, fontSize: props.size, color: props.ink }); } });
import type { PropField } from "./core/props.ts";

export type { FieldValue, InputProps, InputValue, PropField, PropsOf, PropsSchema } from "./core/props.ts";
export { coerceProp, inferField, inputProps, propFields } from "./shared/props.ts";

type Opts<T extends PropField["type"]> = Omit<Extract<PropField, { type: T }>, "type">;

/** A line of text (`multiline: true`: a text box). */
export const text = <const O extends Opts<"text"> = {}>(o?: O) => ({ type: "text", ...o }) as { type: "text" } & O;
/** A number, kept between `min` and `max`; a slider when both are set. */
export const number = <const O extends Opts<"number"> = {}>(o?: O) => ({ type: "number", ...o }) as { type: "number" } & O;
/** A color (`#rrggbb` or `#rrggbbaa`). */
export const color = <const O extends Opts<"color"> = {}>(o?: O) => ({ type: "color", ...o }) as { type: "color" } & O;
/** On or off. */
export const boolean = <const O extends Opts<"boolean"> = {}>(o?: O) => ({ type: "boolean", ...o }) as { type: "boolean" } & O;
/** One of `options`: its type is their union. */
export const select = <const V extends string, const O extends Omit<Opts<"select">, "options"> = {}>(options: readonly V[], o?: O) =>
  ({ type: "select", options, ...o }) as { type: "select"; options: readonly V[] } & O;
/** An image: a file from `public/` (`/poster.jpg`) or an address (`https://...`). */
export const image = <const O extends Opts<"image"> = {}>(o?: O) => ({ type: "image", ...o }) as { type: "image" } & O;
/** A day, written `2026-12-22`. */
export const date = <const O extends Opts<"date"> = {}>(o?: O) => ({ type: "date", ...o }) as { type: "date" } & O;
