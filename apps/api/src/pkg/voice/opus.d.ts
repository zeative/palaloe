/** The same library without its native half, which our image has no use for. */
declare module "@evan/opus/wasm/index.mjs" {
  export { Decoder, Encoder } from "@evan/opus";
}
