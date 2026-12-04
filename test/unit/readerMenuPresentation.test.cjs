const assert = require("node:assert/strict");
const { test } = require("node:test");
const { load } = require("./helpers.cjs");

const { ReaderMenuPresentation } = load(
  "src/modules/splitView/readerMenuPresentation.ts",
);

function setup() {
  const strings = [];
  const presentation = new ReaderMenuPresentation({
    getString: (key, options) => {
      strings.push([key, options]);
      return `${key}:${options?.args?.state || options?.args?.side || ""}`;
    },
    getAddonRef: () => "split-view",
  });
  const attributes = new Map();
  const item = {
    classList: {
      values: [],
      add(value) {
        this.values.push(value);
      },
    },
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: (key) => attributes.delete(key),
  };
  return { attributes, item, presentation, strings };
}

test("localizes menu labels and builds addon icon URIs", () => {
  const { presentation, strings } = setup();

  assert.equal(
    presentation.getCloseViewMenuLabel("left"),
    "splitview-close-menu-label:left",
  );
  assert.equal(
    presentation.getCloseViewMenuLabel("right"),
    "splitview-close-menu-label:right",
  );
  assert.equal(
    presentation.getOpenAnotherPDFMenuLabel("left"),
    "splitview-open-another:left",
  );
  assert.equal(
    presentation.getSyncPositionMenuLabel("left"),
    "splitview-sync-position:left",
  );
  assert.equal(
    presentation.getSetPrimaryMenuLabel("none", "left"),
    "splitview-set-primary:left",
  );
  assert.equal(
    presentation.getSetPrimaryMenuLabel("current", "right"),
    "splitview-unset-primary:right",
  );
  assert.equal(
    presentation.getIconURI("icon.svg"),
    "chrome://split-view/content/icons/icon.svg",
  );
  assert.equal(strings.length, 6);
});

test("styles native menu icons", () => {
  const { attributes, item, presentation } = setup();
  presentation.setMenuItemIcon(item, "icon.svg");
  assert.equal(item.classList.values[0], "menuitem-iconic");
  assert.equal(attributes.get("image"), "icon.svg");
});
