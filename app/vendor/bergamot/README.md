# Bergamot translator, glue code

Generated third party code from Mozilla. Not ours, not linted, not edited beyond the two lines below.

| | |
|---|---|
| File | `bergamot-translator.js`, made by Emscripten from Mozilla's build |
| Source | `mozilla-firefox/firefox` at `48d55cf7ec80093903e2ef7f58b61a84a22ef716`, `toolkit/components/translations/bergamot-translator/bergamot-translator.js` |
| sha256 before our edits | `faff1ef6285b0d26f01787776fd49299dfb756ecb9688aa990c250e66797b47d` |
| Licence | Mozilla Public License 2.0, see `LICENSE` |

Our two edits, both needed to load the file in a strict script:

1. `var global_object = this;` became `var global_object = globalThis;`
2. `export { loadBergamot };` at the end of the file.

## The WebAssembly file

It is not in git. `scripts/packs/build.ts` puts it into the pack `engine-bergamot`.
It is Mozilla's own build, version 3.0, release v0.6.0, revision `1de4a085d3a7afb625c51a60aabb5ad298e4059f`, 4,960,506 bytes,
sha256 `a3a89d9ad0a4ed8f27bf3e403701b23f5709816f6376438503f2fa5b0182c2dc`.
Mozilla publishes this hash in the Firefox Remote Settings collection `translations-wasm` (record `4fd32605-9889-4dd9-9fc7-577ad1136746`), checked on 2026-12-26.
