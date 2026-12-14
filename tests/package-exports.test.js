import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);

/** Load both public entry points through the package's own export map. */
test("ES modules and CommonJS expose all three hooks", async () => {
  const esm = await import("@adeosuni/react-media-kit");
  const cjs = require("@adeosuni/react-media-kit");

  for (const name of ["useStream", "useRecorder", "useWebRTC"]) {
    assert.equal(typeof esm[name], "function", `import: ${name}`);
    assert.equal(typeof cjs[name], "function", `require: ${name}`);
  }
});
