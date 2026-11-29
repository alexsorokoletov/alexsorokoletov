import { test } from "node:test";
import assert from "node:assert/strict";
import { xml, wrap } from "../scripts/lib.mjs";

test("wrap breaks on words within the width", () => {
  assert.deepEqual(wrap("I build the UI people use,", 12), ["I build the", "UI people", "use,"]);
  assert.deepEqual(wrap("short", 40), ["short"]);
  for (const l of wrap("and make coding agents do more with less.", 26)) assert.ok(l.length <= 26, l);
  for (const l of wrap("Principal Engineer · React · Next.js · TypeScript", 36)) assert.ok(!l.startsWith("·"), l);
});

test("xml escapes text for SVG", () => {
  assert.equal(xml(`<a & "b">`), "&lt;a &amp; &quot;b&quot;&gt;");
});
