// scripts/patch-cesium-eval.mjs
//
// Removes the only unconditional `eval` from Cesium's prebuilt bundle so the
// packaged app's CSP does not have to allow 'unsafe-eval'.
//
// vite-plugin-cesium copies Cesium.js into dist/cesium/ verbatim and loads it
// as a classic <script>. It bundles Knockout 3.5.1, whose first statement is
// `var t = this || (0, eval)("this")`. Under the release CSP that indirect eval
// throws EvalError at the top of the file, so nothing after it runs,
// `window.Cesium` is never defined, and the app bundle dies on its first
// module-level `Cesium.Color` — a blank window with nothing in the UI to
// explain it. `globalThis` computes the same value in both sloppy and strict
// mode on every engine WebView2 ships, so the rewrite preserves behaviour.
//
// This is a build step rather than a Vite plugin because vite-plugin-cesium
// copies the file in an async `closeBundle` and Rollup runs those hooks in
// parallel, so a plugin could patch a file that is about to be overwritten.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const BUNDLE = resolve("dist/cesium/Cesium.js");
const TARGET = `(0,eval)("this")`;
const REPLACEMENT = "globalThis";

/** Fail the build rather than ship a blank app. */
function fail(message) {
  console.error(`patch-cesium-eval: ${message}`);
  console.error(
    "patch-cesium-eval: refusing to continue - either re-check the bundle or " +
      "restore 'unsafe-eval' to app.security.csp in src-tauri/tauri.conf.json.",
  );
  process.exit(1);
}

let source;
try {
  source = readFileSync(BUNDLE, "utf8");
} catch {
  fail(`could not read ${BUNDLE} (did vite build run?)`);
}

// `vite build` re-copies a pristine Cesium.js every time, so this normally
// finds the unpatched expression. Running the script alone against an already
// built dist/ is not an error.
const occurrences = source.split(TARGET).length - 1;
if (occurrences === 0 && source.includes(`this||${REPLACEMENT}`)) {
  console.log("patch-cesium-eval: dist/cesium/Cesium.js is already patched");
  process.exit(0);
}
if (occurrences !== 1) {
  fail(
    `expected exactly one \`${TARGET}\` in Cesium.js, found ${occurrences}. ` +
      "Cesium's bundle has changed.",
  );
}

const patched = source.replace(TARGET, REPLACEMENT);

// `new Function` also needs 'unsafe-eval', and four sites remain. All are
// unreachable here: two are embind glue for the draco/basis decoders (this app
// loads no models or 3D Tiles), one is Knockout's JSON.parse fallback, and one
// is Knockout's binding parser, which runs only for Cesium widgets carrying
// data-bind — every such widget is disabled in Globe.tsx's Viewer options.
// Loading a model or tileset, or enabling one of those widgets, needs
// 'unsafe-eval' restored. The count is checked so a Cesium upgrade that adds a
// site fails the build instead of failing in the app.
const EXPECTED_NEW_FUNCTION_SITES = 4;
const newFunctionSites = patched.split("new Function(").length - 1;
if (newFunctionSites !== EXPECTED_NEW_FUNCTION_SITES) {
  fail(
    `expected ${EXPECTED_NEW_FUNCTION_SITES} \`new Function(\` sites in ` +
      `Cesium.js, found ${newFunctionSites}. Re-check which are reachable ` +
      "before trusting the strict CSP.",
  );
}

writeFileSync(BUNDLE, patched);
console.log(
  `patch-cesium-eval: rewrote \`${TARGET}\` -> \`${REPLACEMENT}\` in dist/cesium/Cesium.js`,
);
