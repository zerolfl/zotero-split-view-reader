const assert = require("node:assert/strict");
const { test } = require("node:test");
const { load } = require("./helpers.cjs");

test("opens the selected attachment in Zotero Reader", async () => {
  const events = [];
  const attachment = { id: 42 };
  const { AttachmentReaderFlow } = load(
    "src/modules/splitView/attachmentReaderFlow.ts",
  );
  const flow = new AttachmentReaderFlow({
    selectAttachment: async () => {
      events.push("select");
      return attachment;
    },
    openReader: async (id) => events.push(["open", id]),
  });

  await flow.open();

  assert.deepEqual(events, ["select", ["open", 42]]);
});

test("does nothing when attachment selection is cancelled", async () => {
  let opened = false;
  const { AttachmentReaderFlow } = load(
    "src/modules/splitView/attachmentReaderFlow.ts",
  );
  const flow = new AttachmentReaderFlow({
    selectAttachment: async () => null,
    openReader: async () => {
      opened = true;
    },
  });

  await flow.open();

  assert.equal(opened, false);
});
