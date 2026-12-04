const assert = require("node:assert/strict");
const { test } = require("node:test");
const { load } = require("./helpers.cjs");

const { calculateToolbarPosition, clampToolbarOffset } = load(
  "src/utils/toolbarPosition.ts",
);
const area = { left: 0, top: 40, width: 1000, height: 600 };
const size = { width: 38, height: 198 };

test("toolbar centers in the reading area below the reader toolbar", () => {
  const result = calculateToolbarPosition(area, 500, size, { X: 0, Y: 0 });
  assert.equal(result.left, 481);
  assert.equal(result.top, 241);
  assert.equal(result.limits.X.min, -48);
  assert.equal(result.limits.X.max, 48);
  assert.equal(result.limits.Y.min, -33);
  assert.equal(result.limits.Y.max, 33);
});

test("extreme offsets keep every edge inside the available PDF area", () => {
  for (const direction of [-1, 1]) {
    const result = calculateToolbarPosition(area, 500, size, {
      X: direction * 1000000,
      Y: direction * 1000000,
    });
    assert.ok(result.left >= area.left);
    assert.ok(result.left + size.width <= area.left + area.width);
    assert.ok(result.top >= area.top);
    assert.ok(result.top + size.height <= area.top + area.height);
  }
});

test("unequal panes produce asymmetric horizontal limits", () => {
  const { limits } = calculateToolbarPosition(area, 250, size, { X: 0, Y: 0 });
  assert.equal(limits.X.min, -23);
  assert.equal(limits.X.max, 73);
});

test("an oversized toolbar fits a small reading area with no offset travel", () => {
  const result = calculateToolbarPosition(
    { left: 5, top: 30, width: 20, height: 100 },
    10,
    size,
    { X: 100, Y: -100 },
  );
  assert.equal(result.left, 5);
  assert.equal(result.top, 30);
  assert.ok(result.limits.X.min === 0 && result.limits.X.max === 0);
  assert.ok(result.limits.Y.min === 0 && result.limits.Y.max === 0);
});

test("offset inputs clamp to integer limits and accept a cleared value", () => {
  const range = { min: -23, max: 73 };
  assert.equal(clampToolbarOffset(-1000000, range), -23);
  assert.equal(clampToolbarOffset(1000000, range), 73);
  assert.equal(clampToolbarOffset(12.8, range), 12);
  assert.equal(clampToolbarOffset(NaN, range), 0);
});
