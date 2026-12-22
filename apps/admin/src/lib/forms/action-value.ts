/**
 * What may cross into a server action (#1011 review).
 *
 * React encodes a server action's arguments and DROPS every object property whose value is `undefined`:
 * `{ a: undefined, c: null }` arrives as `{ c: null }`. So `undefined` can never carry a meaning there: a form that
 * sent `{ path: undefined }` to say "clear this" sent nothing, and the action answered "Saved". Clear is `null`.
 *
 * `ActionValue` has no `undefined` anywhere in it, so TypeScript refuses `{ path: undefined }` at the call site.
 * Use it for any action argument where a key's PRESENCE means something. `test/action-encoding.test.ts` runs
 * values through React's own encoder and decoder.
 */
export type ActionValue =
  | null
  | boolean
  | number
  | string
  | readonly ActionValue[]
  | { readonly [key: string]: ActionValue };
