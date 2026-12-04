const assert = require("node:assert/strict");
const { test } = require("node:test");
const { load } = require("./helpers.cjs");

const { DEFAULT_TOOLBAR_ORDER, normalizeToolbarOrder } = load(
  "src/utils/toolbarOrder.ts",
);

test("toolbar order preserves a valid custom order", () => {
  assert.deepEqual(
    [...normalizeToolbarOrder("close,primary,swap,separate,change,match")],
    ["close", "primary", "swap", "separate", "change", "match"],
  );
});

test("toolbar order removes duplicates and unknown IDs, then appends new actions", () => {
  assert.deepEqual(
    [...normalizeToolbarOrder("close,unknown,close,primary")],
    ["close", "primary", "swap", "separate", "change", "match"],
  );
});

test("empty toolbar order restores defaults", () => {
  assert.deepEqual([...normalizeToolbarOrder("")], [...DEFAULT_TOOLBAR_ORDER]);
});
