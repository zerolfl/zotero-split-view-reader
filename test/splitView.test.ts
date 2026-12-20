import { assert } from "chai";
import { config } from "../package.json";
import { SplitViewFactory } from "../src/modules/splitView";
import { readerRuntime } from "../src/platform/readerRuntime";
import { readerView } from "../src/platform/readerView";
import { annotationStore } from "../src/platform/annotationStore";
import { readerReadAloud } from "../src/platform/readerReadAloud";
import { registerReaderEventListener } from "../src/platform/readerEvents";
import { findReaderZoomButton } from "../src/platform/readerToolbar";
import { getPref, setPref } from "../src/utils/prefs";
import { createPDFAttachment } from "./fixtures/pdf";
import { DEFAULT_TOOLBAR_ORDER } from "../src/utils/toolbarOrder";

describe("split reader integration", function () {
  this.timeout(30000);
  const factory = SplitViewFactory as any;
  let left: Zotero.Item;
  let right: Zotero.Item;
  let globals: Record<string, PropertyDescriptor | undefined>;
  let errors: string[];
  let logError: typeof Zotero.logError;

  before(async function () {
    const instance = Zotero[config.addonInstance];
    globals = {};
    for (const [name, value] of Object.entries({
      addon: instance,
      ztoolkit: instance.data.ztoolkit,
    })) {
      globals[name] = Object.getOwnPropertyDescriptor(window, name);
      Object.defineProperty(window, name, { configurable: true, value });
    }
    left = await createPDFAttachment("Left PDF");
    right = await createPDFAttachment("Right PDF");
  });

  beforeEach(function () {
    errors = [];
    logError = Zotero.logError;
    Zotero.logError = (error: any) => {
      errors.push(String(error));
      logError.call(Zotero, error);
    };
  });

  afterEach(async function () {
    Zotero.logError = logError;
    for (const tabID of [...factory.stateStore.keys()])
      factory.tabCleanup.cleanupAndSave(tabID);
    const tabs = Zotero.getMainWindow().Zotero_Tabs;
    for (const tab of [...(tabs as any)._tabs]) {
      if (tab.type.startsWith("reader")) tabs.close(tab.id);
    }
    await Zotero.Promise.delay(100);
  });

  after(function () {
    factory.tabNotifier.unregister();
    for (const [name, descriptor] of Object.entries(globals)) {
      if (descriptor) Object.defineProperty(window, name, descriptor);
      else delete (window as any)[name];
    }
  });

  async function open(samePDF: boolean) {
    const reader = await Zotero.Reader.open(left.id);
    assert.ok(reader);
    await readerRuntime.waitForReaderReady(reader);
    if (samePDF) await factory.conversion.convertSamePDF(reader);
    else await factory.conversion.convertDifferentPDF(reader, right);
    const state = factory.stateStore.get(reader!.tabID);
    assert.ok(state);
    await Zotero.Promise.delay(700);
    return state;
  }

  it("renders plugin buttons for the correct PDF in each split toolbar", async function () {
    const dispose = registerReaderEventListener(
      "renderToolbar",
      ({ reader, doc, append }) => {
        if (reader.type !== "pdf") return;
        const button = doc.createElement("button");
        button.id = "svr-test-button";
        button.textContent = String(reader.itemID);
        append(button);
      },
      "toolbar-test@split-view-reader",
    );
    try {
      const state = await open(false);
      for (const [browser, item] of [
        [state.leftBrowser, left],
        [state.rightBrowser, right],
      ]) {
        const doc = browser.contentDocument;
        const buttons = doc.querySelectorAll(".toolbar #svr-test-button");
        assert.lengthOf(buttons, 1);
        assert.equal(buttons[0].textContent, String(item.id));
        const { x, y, width, height } = buttons[0].getBoundingClientRect();
        assert.equal(
          doc.elementFromPoint(x + width / 2, y + height / 2),
          buttons[0],
        );
      }
    } finally {
      dispose();
    }
  });

  function readingBounds(state: any) {
    const host = state.container
      .querySelector(".svr-split-toolbar")
      .parentElement.getBoundingClientRect();
    const views = [state.leftBrowser, state.rightBrowser].map((browser) => {
      const frame = readerView.getPrimaryViewFrameFromBrowser(browser)!;
      const rect = frame.getBoundingClientRect();
      const outer = browser.getBoundingClientRect();
      const toolbar = frame.ownerDocument
        .querySelector(".toolbar")!
        .getBoundingClientRect();
      return {
        left: outer.left + rect.left,
        right: outer.left + rect.right,
        top: outer.top + Math.max(rect.top, toolbar.bottom),
        bottom: outer.top + rect.bottom,
      };
    });
    const left = Math.max(
      host.left,
      Math.min(...views.map((view) => view.left)),
    );
    const right = Math.min(
      host.right,
      Math.max(...views.map((view) => view.right)),
    );
    const top = Math.max(host.top, ...views.map((view) => view.top));
    const bottom = Math.min(host.bottom, ...views.map((view) => view.bottom));
    return {
      left,
      right,
      top,
      bottom,
      width: right - left,
      height: bottom - top,
    };
  }

  it("keeps the split-view command enabled in a native reader context menu", async function () {
    const reader = (await Zotero.Reader.open(left.id))!;
    await readerRuntime.waitForReaderReady(reader);

    const contextMenu = factory.readerContextMenu;
    const decoratePopup = contextMenu.popupAdapter.decoratePopup;
    const items: any[] = [];
    contextMenu.popupAdapter.decoratePopup = () => {};
    try {
      contextMenu.handler({
        reader,
        append: (...entries: any[]) => items.push(...entries),
      });
    } finally {
      contextMenu.popupAdapter.decoratePopup = decoratePopup;
    }

    assert.lengthOf(items, 1);
    assert.isFalse(items[0].disabled);
  });

  function setPrimarySide(tabID: string, side: "left" | "right" | null) {
    factory.primaryView.setSide(tabID, side);
  }

  it("reuses either PDF's split tab from both palette commands and native opening", async function () {
    const state = await open(false);
    const win = Zotero.getMainWindow();
    const tabs = win.Zotero_Tabs as any;
    const library = tabs._tabs.find((tab: any) => tab.type === "library");
    assert.ok(library);
    const tabIDs = tabs._tabs.map((tab: any) => tab.id);
    const browsers = [state.leftBrowser, state.rightBrowser];
    const selector = factory.attachmentSelector;
    const select = selector.select;
    factory.tabHooks.register(win);
    try {
      for (const item of [left, right]) {
        let selections = 0;
        selector.select = async () => {
          selections++;
          return item;
        };
        for (const flow of [
          factory.attachmentReaderFlow,
          factory.libraryFlow,
        ]) {
          tabs.select(library.id);
          selections = 0;
          await flow.open();
          assert.equal(selections, 1);
          assert.equal(tabs.selectedID, state.tabID);
          assert.deepEqual(
            tabs._tabs.map((tab: any) => tab.id),
            tabIDs,
          );
          assert.strictEqual(factory.stateStore.get(state.tabID), state);
          assert.strictEqual(state.leftBrowser, browsers[0]);
          assert.strictEqual(state.rightBrowser, browsers[1]);
        }
        tabs.select(library.id);
        await Zotero.Reader.open(item.id);
        assert.equal(tabs.selectedID, state.tabID);
        assert.deepEqual(
          tabs._tabs.map((tab: any) => tab.id),
          tabIDs,
        );
      }
    } finally {
      selector.select = select;
      factory.tabHooks.unregister(win);
    }
  });

  it("keeps the active split readers when another window unloads", async function () {
    const state = await open(false);
    const tabs = Zotero.getMainWindow().Zotero_Tabs;
    const hook = tabs.getTabIDByItemID;
    SplitViewFactory.unregisterWindow({} as Window);
    assert.strictEqual(factory.stateStore.get(state.tabID), state);
    assert.strictEqual(tabs.getTabIDByItemID, hook);
    assert.ok(readerRuntime.getInternalReaderFromBrowser(state.leftBrowser));
    assert.ok(readerRuntime.getInternalReaderFromBrowser(state.rightBrowser));
    assert.isFalse(state.isCleaningUp);
  });

  describe("conversion recovery", function () {
    for (const failure of ["shell", "left", "right"]) {
      it(`restores the original reader after ${failure} initialization fails`, async function () {
        const reader = (await Zotero.Reader.open(left.id))!;
        await readerRuntime.waitForReaderReady(reader);
        await readerView.applyViewStateToReader(reader, {
          pageIndex: 1,
          scale: 100,
        });
        const tabID = reader.tabID;
        const deps = factory.creation.deps;
        const initialize = deps.initializeReader;
        const create = factory.splitReaderTab.create;
        if (failure === "shell") {
          factory.splitReaderTab.create = () => {
            throw new Error("injected shell failure");
          };
        } else {
          deps.initializeReader = async (...args: any[]) => {
            if (args[5] === (failure === "right"))
              throw new Error("injected reader failure");
            return initialize(...args);
          };
        }
        let failed = false;
        try {
          await factory.conversion.convertDifferentPDF(reader, right);
        } catch (error) {
          failed = true;
          assert.include(String(error), "injected");
        } finally {
          deps.initializeReader = initialize;
          factory.splitReaderTab.create = create;
        }
        assert.isTrue(failed);
        const recovered = Zotero.Reader.getByTabID(tabID)!;
        assert.ok(recovered, "native reader is restored in the original tab");
        assert.equal(recovered.itemID, left.id);
        assert.equal(
          readerView.getImmediateViewStateFromReader(recovered).pageIndex,
          1,
        );
        const tabs = Zotero.getMainWindow().Zotero_Tabs as any;
        assert.isUndefined(tabs._getTab(tabID).tab.data.isSplitView);
        assert.isFalse(factory.stateStore.has(tabID));
        await Zotero.Promise.delay(250);
        assert.equal(
          recovered._tabContainer.querySelectorAll("browser").length,
          1,
        );
        assert.isFalse(factory.stateStore.has(tabID));
      });
    }
  });

  async function waitFor(
    check: () => boolean,
    label = "reader state",
  ): Promise<void> {
    for (let i = 0; i < 100; i++) {
      if (check()) return;
      await Zotero.Promise.delay(30);
    }
    assert.fail(`Timed out waiting for ${label}: ${errors.join("; ")}`);
  }

  function clickToolbarAction(
    button: HTMLButtonElement,
    service: any,
    method: string,
  ): Promise<void> {
    const original = service[method];
    let action: Promise<void> | undefined;
    try {
      service[method] = (...args: unknown[]) =>
        (action = original.apply(service, args));
      button.click();
      assert.ok(action, method);
      return action!;
    } finally {
      service[method] = original;
    }
  }

  function contentData(browser: XULBrowserElement, value: any): any {
    return Components.utils.cloneInto(value, browser.contentWindow!, {
      wrapReflectors: true,
    });
  }

  function addNote(state: any, side: "left" | "right") {
    const browser = state[`${side}Browser`];
    const reader = readerRuntime.getInternalReaderFromBrowser(browser);
    reader._annotationManager._skipAnnotationSavingDebounce = true;
    return reader._annotationManager.addAnnotation(
      contentData(browser, {
        type: "note",
        color: "#ffd400",
        sortIndex: "00000|000001|00000",
        pageLabel: "1",
        comment: "Initial comment",
        position: { pageIndex: 0, rects: [[72, 700, 92, 720]] },
      }),
    );
  }

  it("creates two PDF readers and keeps page positions independent without a primary side", async function () {
    const state = await open(false);
    const first = readerRuntime.getInternalReaderFromBrowser(state.leftBrowser);
    const second = readerRuntime.getInternalReaderFromBrowser(
      state.rightBrowser,
    );
    assert.equal(readerView.getPdfViewerFromReader(first).pagesCount, 2);
    assert.equal(readerView.getPdfViewerFromReader(second).pagesCount, 2);
    setPrimarySide(state.tabID, null);
    const result = await readerView.applyViewStateToReader(first, {
      pageIndex: 1,
      scale: 100,
    });
    assert.isFalse(result!.pageIndexClamped);
    await Zotero.Promise.delay(150);
    assert.equal(
      readerView.getImmediateViewStateFromReader(first).pageIndex,
      1,
    );
    assert.equal(
      readerView.getImmediateViewStateFromBrowser(state.rightBrowser).pageIndex,
      0,
      "right position remains independent before saving",
    );
    assert.equal(
      readerView.getImmediateViewStateFromReader(second).pageIndex,
      0,
    );
  });

  it("opens the same attachment twice and persists both sides in tab data", async function () {
    const state = await open(true);
    assert.isTrue(state.isSamePDF);
    assert.equal(state.leftItemID, left.id);
    assert.equal(state.rightItemID, left.id);
    const data = (Zotero.getMainWindow().Zotero_Tabs as any)._getTab(
      state.tabID,
    ).tab.data;
    assert.isTrue(data.isSplitView);
    assert.equal(data.leftItemID, data.rightItemID);
    assert.notEqual(state.leftBrowser, state.rightBrowser);
  });

  it("adds localized close controls to the split toolbar without changing reader toolbars", async function () {
    const state = await open(false);
    const buttons = state.container.querySelectorAll<HTMLButtonElement>(
      ".svr-split-toolbar .action:last-child button",
    );
    assert.lengthOf(buttons, 2);
    for (const [index, side] of (["left", "right"] as const).entries()) {
      const title = factory.menuPresentation.getCloseViewMenuLabel(side);
      assert.equal(buttons[index].title, title);
      assert.equal(buttons[index].getAttribute("tooltiptext"), title);
      assert.equal(buttons[index].getAttribute("aria-label"), title);
      const browser = state[`${side}Browser`];
      const document = (browser.contentWindow as any).wrappedJSObject.document;
      assert.isNull(document.getElementById(`split-view-close-${side}`));
      assert.isNull(document.getElementById("split-view-close-button-style"));
    }
  });

  it("switches and clears primary using the split toolbar", async function () {
    const state = await open(false);
    const buttons = state.container.querySelectorAll<HTMLButtonElement>(
      ".svr-split-toolbar button[aria-pressed]",
    );
    assert.lengthOf(buttons, 2);
    const bar = state.container.querySelector(".svr-split-toolbar");
    const rect = bar.getBoundingClientRect();
    const divider = state.container
      .querySelector(".split-view-resizer")
      .getBoundingClientRect();
    assert.closeTo(rect.width, 38, 1);
    assert.closeTo(
      rect.left + rect.width / 2,
      divider.left + divider.width / 2,
      1,
    );
    assert.closeTo(
      rect.top + rect.height / 2,
      readingBounds(state).top + readingBounds(state).height / 2,
      1,
    );
    buttons[1].dispatchEvent(
      new state.ownerWindow.MouseEvent("mousedown", {
        bubbles: true,
        clientX: divider.left,
        clientY: rect.top + rect.height / 2,
      }),
    );
    assert.notOk(state.dragOverlay);
    for (const button of buttons) {
      assert.isNotEmpty(button.title);
      assert.equal(button.getAttribute("tooltiptext"), button.title);
    }
    assert.closeTo(
      Number(state.ownerWindow.getComputedStyle(bar).opacity),
      0.18,
      0.01,
    );
    setPrimarySide(state.tabID, null);
    buttons[0].click();
    assert.equal(state.primarySide, "left");
    const win = state.ownerWindow;
    const processor = Components.classes[
      "@mozilla.org/text-input-processor;1"
    ].createInstance(
      (Components.interfaces as any).nsITextInputProcessor,
    ) as any;
    buttons[0].focus();
    assert.isTrue(processor.beginInputTransactionForTests(win));
    const press = (key: string, code: string, keyCode: number) => {
      const event = new win.KeyboardEvent("", { key, code, keyCode });
      processor.keydown(event);
      processor.keyup(event);
    };
    press("Tab", "Tab", 9);
    assert.strictEqual(state.ownerWindow.document.activeElement, buttons[1]);
    await waitFor(() => Number(win.getComputedStyle(bar).opacity) === 1);
    press("Enter", "Enter", 13);
    assert.equal(state.primarySide, "right");
    const background = (button: HTMLButtonElement) =>
      state.ownerWindow.getComputedStyle(button).backgroundColor;
    assert.notEqual(background(buttons[0]), background(buttons[1]));
    assert.equal(buttons[0].getAttribute("aria-pressed"), "false");
    assert.equal(buttons[1].getAttribute("aria-pressed"), "true");
    press(" ", "Space", 32);
    assert.isNull(state.primarySide);
    assert.equal(buttons[1].getAttribute("aria-pressed"), "false");
  });

  it("updates toolbar offsets and keeps controls inside the reader", async function () {
    const legacyKeys = [
      "toolbarOffsetX",
      "toolbarOffsetY",
      ...["R", "G", "B"].map((color) => "primaryScrollbar" + color),
    ].map((key) => config.prefsPrefix + "." + key);
    const legacyValues = legacyKeys.map((key) => Zotero.Prefs.get(key, true));
    for (const key of legacyKeys) Zotero.Prefs.set(key, 123, true);
    const state = await open(false);
    const bar = state.container.querySelector(".svr-split-toolbar");
    const host = bar.parentElement;
    const hostStyle = host.style.cssText;
    const divider = host.querySelector(".split-view-resizer");
    async function assertOffset() {
      await waitFor(() => {
        const bounds = readingBounds(state);
        const anchor = divider.getBoundingClientRect();
        const rect = bar.getBoundingClientRect();
        return (
          Math.abs(
            rect.left +
              rect.width / 2 -
              (anchor.left +
                anchor.width / 2 +
                (bounds.width * getPref("toolbarOffsetXPercent")) / 100),
          ) < 1 &&
          Math.abs(
            rect.top +
              rect.height / 2 -
              (bounds.top +
                bounds.height * (0.5 - getPref("toolbarOffsetYPercent") / 100)),
          ) < 1
        );
      }, "toolbar offsets within PDF reading area");
    }
    const x = getPref("toolbarOffsetXPercent");
    const y = getPref("toolbarOffsetYPercent");
    const addon = Zotero[config.addonInstance];
    const previousPrefs = addon.data.prefs;
    const doc = window.document.implementation.createHTMLDocument();
    const inputs = ["X", "Y"].map((axis) => {
      const input = doc.createElement("input");
      input.type = "number";
      input.id = "svr-offset-" + axis;
      doc.body.append(input);
      return input;
    });
    const reset = doc.createElement("button");
    reset.id = "svr-offset-reset";
    doc.body.append(reset);

    const observerCount = factory.toolbarObservers.length;
    factory.registration.callbacks.registerToolbarPreferences(
      config.prefsPrefix,
    );
    try {
      await assertOffset();
      await addon.hooks.onPrefsEvent("load", {
        window: { document: doc } as Window,
      });
      for (const input of inputs) {
        input.value = "24";
        input.dispatchEvent(new window.Event("change"));
      }
      await assertOffset();
      const original = host.getBoundingClientRect();
      host.style.flex = "none";
      host.style.width = original.width * 0.8 + "px";
      host.style.height = original.height * 0.8 + "px";
      const resized = host.getBoundingClientRect();
      assert.isBelow(resized.width, original.width - 1);
      assert.isBelow(resized.height, original.height - 1);
      await assertOffset();

      reset.click();
      assert.deepEqual(
        inputs.map((input) => input.value),
        ["0", "0"],
      );
      assert.equal(getPref("toolbarOffsetXPercent"), 0);
      assert.equal(getPref("toolbarOffsetYPercent"), 0);
      await assertOffset();
      factory.layout.updateBrowserFlex(
        state.leftBrowser,
        state.rightBrowser,
        0.3,
      );
      await assertOffset();
      host.style.width = "390px";
      await assertOffset();

      for (const offset of [-1000000, 1000000]) {
        for (const [index, axis] of (["X", "Y"] as const).entries()) {
          const input = inputs[index];
          input.value = String(offset);
          input.dispatchEvent(new window.Event("input"));
          const limit = offset > 0 ? input.max : input.min;
          assert.equal(input.value, limit);
          assert.equal(getPref(`toolbarOffset${axis}Percent`), Number(limit));
          if (offset > 0) input.stepUp();
          else input.stepDown();
          assert.equal(input.value, limit);
        }
        const rect = bar.getBoundingClientRect();
        const bounds = readingBounds(state);
        assert.isAtLeast(rect.left, bounds.left - 1);
        assert.isAtMost(rect.right, bounds.right + 1);
        assert.isAtLeast(rect.top, bounds.top - 1);
        assert.isAtMost(rect.bottom, bounds.bottom + 1);
      }
      host.style.height = "180px";
      await waitFor(
        () => inputs[1].min === "0" && inputs[1].max === "0",
        "short reader offset limits",
      );
      assert.equal(getPref("toolbarOffsetYPercent"), 0);
      const limited = bar.getBoundingClientRect();
      assert.isAtLeast(limited.top, readingBounds(state).top - 1);
      assert.isAtMost(limited.bottom, readingBounds(state).bottom + 1);
      host.style.cssText = hostStyle;
      await waitFor(
        () => Number(inputs[1].max) > 0,
        "restored reader offset limits",
      );
      await assertOffset();
    } finally {
      host.style.cssText = hostStyle;
      addon.data.prefs = previousPrefs;
      legacyKeys.forEach((key, i) => {
        if (legacyValues[i] === undefined) Zotero.Prefs.clear(key, true);
        else Zotero.Prefs.set(key, legacyValues[i], true);
      });
      setPref("toolbarOffsetXPercent", x);
      setPref("toolbarOffsetYPercent", y);
      for (const id of factory.toolbarObservers.splice(observerCount))
        Zotero.Prefs.unregisterObserver(id);
    }
  });

  it("reorders toolbar rows from settings and persists, cancels and resets changes", async function () {
    const state = await open(false);
    const win = Zotero.getMainWindow();
    const doc = win.document;
    const instance = Zotero[config.addonInstance];
    const previousPrefs = instance.data.prefs;
    const originalOrder = getPref("toolbarOrder");
    const live = state.container.querySelector(".svr-split-toolbar");
    const fixture = doc.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "div",
    ) as HTMLDivElement;
    fixture.style.cssText =
      "position:fixed;left:0;top:0;width:220px;height:260px;z-index:1000;background:Canvas";
    const host = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    host.id = "svr-toolbar-order-preview";
    const reset = doc.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "button",
    ) as HTMLButtonElement;
    reset.id = "svr-toolbar-order-reset";
    fixture.append(host, reset);
    doc.documentElement.append(fixture);
    const orderOf = (bar: Element) =>
      Array.from(bar.querySelectorAll<HTMLElement>(".action"), (row) =>
        row.getAttribute("data-action"),
      );
    const observerCount = factory.toolbarObservers.length;
    factory.registration.callbacks.registerToolbarPreferences(
      config.prefsPrefix,
    );
    try {
      setPref("toolbarOrder", DEFAULT_TOOLBAR_ORDER.join(","));
      await instance.hooks.onPrefsEvent("load", { window: win });
      let preview = host.querySelector<HTMLElement>(".svr-toolbar-preview")!;
      assert.ok(preview);
      assert.deepEqual(orderOf(preview), [...DEFAULT_TOOLBAR_ORDER]);
      assert.closeTo(
        preview.getBoundingClientRect().width,
        live.getBoundingClientRect().width,
        1,
      );
      assert.equal(win.getComputedStyle(preview).opacity, "1");
      const transfer = new win.DataTransfer();
      const drag = (element: Element, type: string, clientY = 0) =>
        element.dispatchEvent(
          new win.DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
            clientY,
          }),
        );
      let close = preview.querySelector<HTMLElement>('[data-action="close"]')!;
      let swap = preview.querySelector<HTMLElement>('[data-action="swap"]')!;
      const beforeSwap = () => swap.getBoundingClientRect().top + 2;
      drag(close.querySelector("button")!, "dragstart");
      drag(swap, "dragover", beforeSwap());
      assert.equal(getPref("toolbarOrder"), DEFAULT_TOOLBAR_ORDER.join(","));
      drag(swap, "drop", beforeSwap());
      drag(close, "dragend");
      const reordered = [
        "close",
        "swap",
        "separate",
        "change",
        "match",
        "primary",
      ];
      assert.equal(getPref("toolbarOrder"), reordered.join(","));
      assert.deepEqual(orderOf(preview), reordered);
      assert.deepEqual(orderOf(live), reordered);
      assert.lengthOf(close.querySelectorAll("button"), 2);
      setPrimarySide(state.tabID, null);
      live
        .querySelector<HTMLButtonElement>('[data-action="primary"] button')!
        .click();
      assert.equal(state.primarySide, "left");

      const primary = preview.querySelector<HTMLButtonElement>(
        '[data-action="primary"] button:last-child',
      )!;
      primary.focus();
      primary.dispatchEvent(
        new win.KeyboardEvent("keydown", {
          key: "ArrowUp",
          altKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      const keyboardOrder = [
        "close",
        "swap",
        "separate",
        "change",
        "primary",
        "match",
      ];
      assert.deepEqual(orderOf(preview), keyboardOrder);
      assert.deepEqual(orderOf(live), keyboardOrder);
      assert.strictEqual(doc.activeElement, primary);
      await instance.hooks.onPrefsEvent("load", { window: win });
      preview = host.querySelector<HTMLElement>(".svr-toolbar-preview")!;
      assert.deepEqual(orderOf(preview), keyboardOrder);
      close = preview.querySelector<HTMLElement>('[data-action="close"]')!;
      swap = preview.querySelector<HTMLElement>('[data-action="swap"]')!;
      drag(close, "dragstart");
      drag(swap, "dragover", swap.getBoundingClientRect().bottom - 2);
      drag(close, "dragend");
      assert.equal(getPref("toolbarOrder"), keyboardOrder.join(","));
      assert.deepEqual(orderOf(preview), keyboardOrder);
      reset.click();
      assert.equal(getPref("toolbarOrder"), DEFAULT_TOOLBAR_ORDER.join(","));
      assert.deepEqual(orderOf(preview), [...DEFAULT_TOOLBAR_ORDER]);
      assert.deepEqual(orderOf(live), [...DEFAULT_TOOLBAR_ORDER]);
    } finally {
      setPref("toolbarOrder", originalOrder);
      fixture.remove();
      instance.data.prefs = previousPrefs;
      for (const id of factory.toolbarObservers.splice(observerCount))
        Zotero.Prefs.unregisterObserver(id);
    }
  });

  it("updates supported reader voice settings and tolerates missing controls", async function () {
    const state = await open(false);
    const voices = { en: { voice: "test-voice", speed: 1 } };
    const supportsReadAloud = Number.parseInt(Zotero.version) >= 9;

    for (const browser of [state.leftBrowser, state.rightBrowser]) {
      const reader = readerRuntime.getInternalReaderFromBrowser(browser);
      const win = browser.contentWindow!;
      assert.equal(
        typeof reader.setReadAloudVoices,
        supportsReadAloud ? "function" : "undefined",
      );
      readerReadAloud.setVoices(reader, win, voices);
      readerReadAloud.setEnabledVoices(reader, win, {});
      readerReadAloud.togglePaused(reader, true);

      if (supportsReadAloud) {
        const selected = reader._state.readAloudVoices.get("en");
        assert.equal(selected.voice, "test-voice");
        selected.speed = 2;
        assert.equal(voices.en.speed, 1);
      }
    }
  });

  it("releases Ctrl in the reader toolbar document", async function () {
    const state = await open(false);
    for (const browser of [state.leftBrowser, state.rightBrowser]) {
      const win = (browser.contentWindow as any).wrappedJSObject;
      win.document.querySelector(".toolbar-button.find").focus();
      const input = Components.classes[
        "@mozilla.org/text-input-processor;1"
      ].createInstance(Components.interfaces.nsITextInputProcessor);
      assert.isTrue(input.beginInputTransactionForTests(browser.contentWindow));
      const control = () =>
        new KeyboardEvent("", {
          key: "Control",
          code: "ControlLeft",
          keyCode: 17,
        });
      try {
        input.keydown(control());
        assert.isTrue(state.ctrlPressed, "reader keydown records Ctrl");
      } finally {
        input.keyup(control());
      }
      assert.isFalse(state.ctrlPressed, "reader keyup releases Ctrl");
    }
  });

  describe("read aloud bridge regressions", function () {
    it("registers PDF scroll listeners without privileged option warnings", async function () {
      const warnings: string[] = [];
      const listener = {
        observe(message: any) {
          const text = String(message.message);
          if (
            text.includes("Security wrapper denied access") &&
            text.includes('"capture"')
          )
            warnings.push(text);
        },
      };
      Services.console.registerListener(listener);
      try {
        const state = await open(false);
        setPrimarySide(state.tabID, "right");
        await Zotero.Promise.delay(100);
        assert.deepEqual(warnings, []);
      } finally {
        Services.console.unregisterListener(listener);
      }
    });

    it("loads native Read Aloud text for each split attachment", async function () {
      this.timeout(60000);
      if (typeof (Zotero as any).SDT?.getPack !== "function") this.skip();
      const state = await open(false);
      for (const browser of [state.leftBrowser, state.rightBrowser]) {
        const reader = readerRuntime.getInternalReaderFromBrowser(browser);
        assert.isFunction(
          reader._getSDTPack,
          "Reader has its native text provider",
        );
        const result = await reader._getSDTPack(contentData(browser, {}));
        assert.isTrue(result.ok, JSON.stringify(result));
        assert.isAbove(result.bytes.byteLength, 0);
        readerReadAloud.setVoices(reader, browser.contentWindow!, {
          en: { voice: "test-voice", speed: 1 },
        });
        const document = (browser.contentWindow as any).wrappedJSObject
          .document;
        const button = document.getElementById("read-aloud");
        assert.ok(button);
        button.click();
        for (
          let attempt = 0;
          attempt < 500 && !reader._state.readAloudState.lang;
          attempt++
        )
          await Zotero.Promise.delay(30);
        assert.isNotEmpty(
          reader._state.readAloudState.lang,
          "Read Aloud finishes text preparation",
        );
        reader.toggleReadAloudPopup(false);
      }
    });

    it("decodes bridged audio for extracted text and pauses the other side", async function () {
      this.timeout(60000);
      if (Number.parseInt(Zotero.version) < 9) this.skip();
      const runner = (Zotero.Sync as any).Runner;
      const originalClient = runner.getAPIClient;
      const requests: { text: string; voice: string }[] = [];
      const restoreAudio: (() => void)[] = [];
      const wav = new ArrayBuffer(44 + 8000 * 2 * 4);
      const header = new DataView(wav);
      const write = (offset: number, value: string) => {
        for (let i = 0; i < value.length; i++)
          header.setUint8(offset + i, value.charCodeAt(i));
      };
      write(0, "RIFF");
      header.setUint32(4, wav.byteLength - 8, true);
      write(8, "WAVEfmt ");
      header.setUint32(16, 16, true);
      header.setUint16(20, 1, true);
      header.setUint16(22, 1, true);
      header.setUint32(24, 8000, true);
      header.setUint32(28, 16000, true);
      header.setUint16(32, 2, true);
      header.setUint16(34, 16, true);
      write(36, "data");
      header.setUint32(40, wav.byteLength - 44, true);
      const audio = new (Zotero.getMainWindow() as any).Blob([wav], {
        type: "audio/wav",
      });
      runner.getAPIClient = () => ({
        getReadAloudVoices: async () => ({
          voices: {
            standard: [
              {
                creditsPerMinute: 1,
                segmentGranularity: "paragraph",
                cacheVersion: 1,
                voices: { "split-test": { label: "Test" } },
                locales: { "en-US": { default: ["split-test"], other: [] } },
              },
            ],
          },
          standardCreditsRemaining: 100,
          premiumCreditsRemaining: 100,
          devMode: false,
        }),
        getReadAloudAudio: async (segment: any, voice: string) => {
          requests.push({ text: segment.text, voice });
          return { audio: audio.slice(), timestamps: [] };
        },
        getReadAloudCreditsRemaining: async () => ({
          standardCreditsRemaining: 100,
          premiumCreditsRemaining: 100,
        }),
      });
      try {
        const state = await open(false);
        let previous: any;
        for (const browser of [state.leftBrowser, state.rightBrowser]) {
          const reader = readerRuntime.getInternalReaderFromBrowser(browser);
          const win = (browser.contentWindow as any).wrappedJSObject;
          const originalAudioContext = win.AudioContext;
          win.AudioContext = new win.Function(`
            return class extends OfflineAudioContext {
              constructor() { super(1, 44100 * 4, 44100); }
              resume() { return Promise.resolve(); }
              close() { return Promise.resolve(); }
            };
          `)();
          restoreAudio.push(() => {
            reader.toggleReadAloudPopup(false);
            win.AudioContext = originalAudioContext;
          });
          readerReadAloud.setVoices(reader, browser.contentWindow!, {
            en: { voice: "split-test", speed: 1 },
          });
          reader._updateState(contentData(browser, { loggedIn: true }));
          const document = (browser.contentWindow as any).wrappedJSObject
            .document;
          document.getElementById("read-aloud").click();
          const playback = () => {
            const current =
              reader._readAloudManager || reader._state.readAloudState;
            return {
              active: current.active,
              paused: current.paused,
              lang: current.lang,
              voice: current.selectedVoiceID ?? current.voice,
              activeSegment: current.activeSegment,
              segments: current.segments,
              buffering: current.buffering ?? current.controller?.buffering,
              error: current.error ?? current.controller?.error ?? null,
            };
          };
          for (
            let i = 0;
            i < 500 &&
            !(playback().activeSegment && playback().buffering === false);
            i++
          )
            await Zotero.Promise.delay(30);
          const manager = playback();
          assert.isNull(manager.error);
          assert.ok(
            manager.activeSegment,
            JSON.stringify({
              message: "decoded audio starts playing",
              lang: manager.lang,
              voice: manager.voice,
              active: manager.active,
              paused: manager.paused,
              segments: manager.segments?.length,
              builtSegments: reader._readAloudSegments?.segments?.length,
              firstRun: reader._state.readAloudFirstRunPopup,
              requests,
              errors,
            }),
          );
          assert.match(
            manager.activeSegment.text,
            /Split view compatibility test|A different paragraph on the second page/,
          );
          assert.equal(manager.voice, "split-test");
          assert.isFalse(manager.paused);
          assert.isFalse(manager.buffering);
          await Zotero.Promise.delay(300);
          assert.isNull(
            document.querySelector(".read-aloud-popup .loading-spinner"),
          );
          if (previous)
            assert.isTrue(
              (previous._readAloudManager || previous._state.readAloudState)
                .paused,
            );
          previous = reader;
        }
        assert.isAbove(requests.length, 0);
        assert.isTrue(requests.every(({ voice }) => voice === "split-test"));
        const cache = await (Zotero.getMainWindow() as any).caches.open(
          "read-aloud",
        );
        const keys = await cache.keys();
        const key = keys.find((request: Request) =>
          request.url.includes("voice=split-test"),
        );
        assert.ok(key, errors.join("; "));
        const params = new URL(key.url).searchParams;
        assert.equal(
          params.get("cacheVersion"),
          Number.parseInt(Zotero.version) >= 10 ? "1" : "undefined",
        );
        assert.equal(params.get("timestamps"), "1");
        assert.equal(
          (await cache.match(key)).headers.get("X-Zotero-Timestamps"),
          "[]",
        );
        previous.toggleReadAloudPaused(true);
        assert.isTrue(
          (previous._readAloudManager || previous._state.readAloudState).paused,
        );
      } finally {
        for (const restore of restoreAudio) restore();
        runner.getAPIClient = originalClient;
      }
    });
  });

  describe("reader interactions", function () {
    let followFocus: boolean;

    beforeEach(function () {
      followFocus = getPref("followFocusPrimary");
      setPref("followFocusPrimary", false);
    });

    afterEach(function () {
      setPref("followFocusPrimary", followFocus);
    });

    async function prepare() {
      const state = await open(false);
      setPrimarySide(state.tabID, null);
      const readers = [state.leftBrowser, state.rightBrowser].map((browser) =>
        readerRuntime.getInternalReaderFromBrowser(browser),
      );
      for (const reader of readers)
        await readerView.applyViewStateToReader(reader, {
          pageIndex: 0,
          scale: 100,
        });
      const containers = [state.leftBrowser, state.rightBrowser].map(
        (browser) => readerView.getViewerContainerFromBrowser(browser)!,
      );
      containers[0].scrollTo(0, 100);
      containers[1].scrollTo(0, 200);
      await Zotero.Promise.delay(250);
      setPrimarySide(state.tabID, "left");
      return { state, readers, containers };
    }

    it("syncs actual scroll deltas from either primary side and stops with no primary", async function () {
      const {
        state,
        containers: [first, second],
      } = await prepare();
      const initialRight = second.scrollTop;
      const initialLeft = first.scrollTop;
      first.scrollTop += 80;
      await waitFor(() => Math.abs(second.scrollTop - initialRight - 80) <= 1);
      setPrimarySide(state.tabID, "right");
      second.scrollTop += 50;
      await waitFor(() => Math.abs(first.scrollTop - initialLeft - 130) <= 1);
      setPrimarySide(state.tabID, null);
      const independent = second.scrollTop;
      first.scrollTop += 40;
      await Zotero.Promise.delay(200);
      assert.equal(second.scrollTop, independent);
    });

    it("forwards native toolbar zoom only from the primary side", async function () {
      const { state, readers } = await prepare();
      const scale = (index: number) =>
        readerView.getPdfViewerFromReader(readers[index]).currentScale;
      const clickZoom = (browser: XULBrowserElement) => {
        const button = findReaderZoomButton(browser, "in") as HTMLElement;
        assert.ok(button);
        button.click();
      };
      const original = scale(0);
      clickZoom(state.leftBrowser);
      await waitFor(() => scale(0) > original && scale(1) > original);
      assert.closeTo(scale(0), scale(1), 0.001);
      await Zotero.Promise.delay(200);
      const leftScale = scale(0);
      const rightScale = scale(1);
      clickZoom(state.rightBrowser);
      await waitFor(() => scale(1) > rightScale);
      assert.equal(scale(0), leftScale);
      setPrimarySide(state.tabID, null);
      const independent = scale(1);
      clickZoom(state.leftBrowser);
      await waitFor(() => scale(0) > leftScale);
      assert.equal(scale(1), independent);
    });

    it("links native sidebar buttons only from the primary side", async function () {
      const { state, readers } = await prepare();
      const toggle = (browser: XULBrowserElement) => {
        const document = (browser.contentWindow as any).wrappedJSObject
          .document;
        const button = document.querySelector(".toolbar-button.sidebar-toggle");
        assert.ok(button);
        button.click();
      };
      const original = readers[0]._state.sidebarOpen;
      toggle(state.leftBrowser);
      await waitFor(() =>
        readers.every((reader) => reader._state.sidebarOpen === !original),
      );
      await waitFor(() => !state.syncPaused);
      toggle(state.rightBrowser);
      await waitFor(() => readers[1]._state.sidebarOpen === original);
      assert.equal(readers[0]._state.sidebarOpen, !original);
      setPrimarySide(state.tabID, null);
      toggle(state.leftBrowser);
      await waitFor(() => readers[0]._state.sidebarOpen === original);
      assert.equal(readers[1]._state.sidebarOpen, original);
    });

    it("follows actual reader focus only when enabled and preserves no-primary mode", async function () {
      const { state } = await prepare();
      const focus = (browser: XULBrowserElement) => {
        Zotero.getMainWindow().focus();
        browser.focus();
        const document = (browser.contentWindow as any).wrappedJSObject
          .document;
        document.querySelector(".toolbar-button.find").focus();
      };
      focus(state.rightBrowser);
      await waitFor(
        () => state.activeSide === "right",
        "right focus with following disabled",
      );
      assert.equal(state.primarySide, "left");
      setPref("followFocusPrimary", true);
      focus(state.leftBrowser);
      await waitFor(
        () => state.activeSide === "left",
        "left focus with following enabled",
      );
      focus(state.rightBrowser);
      await waitFor(
        () => state.primarySide === "right",
        "right primary from focus",
      );
      setPrimarySide(state.tabID, null);
      focus(state.leftBrowser);
      await waitFor(
        () => state.activeSide === "left",
        "left focus with no primary",
      );
      assert.isNull(state.primarySide);
    });

    it("aligns a reader's position and scale to the other pane", async function () {
      const { state, readers } = await prepare();
      setPrimarySide(state.tabID, null);
      await readerView.applyViewStateToReader(readers[1], {
        pageIndex: 1,
        scale: 125,
      });
      state.container
        .querySelector<HTMLButtonElement>(
          '.svr-split-toolbar [data-action="match"] button',
        )!
        .click();
      await waitFor(() => !state.syncPaused);
      const first = readerView.getImmediateViewStateFromReader(readers[0]);
      const second = readerView.getImmediateViewStateFromReader(readers[1]);
      assert.equal(first.pageIndex, second.pageIndex);
      assert.equal(first.scale, second.scale);
      assert.closeTo(first.top, second.top, 2);
      assert.closeTo(first.left, second.left, 2);
    });

    it("cancels a native separator drag with Escape and persists only on release", async function () {
      const { state } = await prepare();
      const win = Zotero.getMainWindow();
      const resizer = state.container.querySelector(".split-view-resizer");
      const box = resizer.parentElement.getBoundingClientRect();
      assert.isAbove(box.width, 400);
      const original = state.splitRatio;
      const tabs = win.Zotero_Tabs as any;
      const savedRatio = () => tabs._getTab(state.tabID).tab.data.splitRatio;
      const mouse = (
        target: EventTarget,
        type: string,
        x: number,
        y: number,
        buttons: number,
      ) =>
        target.dispatchEvent(
          new win.MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
            button: 0,
            buttons,
          }),
        );
      const drag = (ratio: number) => {
        const rect = resizer.getBoundingClientRect();
        mouse(resizer, "mousedown", rect.x, rect.y + rect.height / 2, 1);
        assert.ok(state.dragOverlay);
        mouse(
          state.dragOverlay,
          "mousemove",
          box.x + box.width * ratio,
          rect.y + rect.height / 2,
          1,
        );
      };
      drag(0.65);
      await waitFor(() => state.splitRatio > original);
      assert.equal(savedRatio(), original);
      const input = Components.classes[
        "@mozilla.org/text-input-processor;1"
      ].createInstance(Components.interfaces.nsITextInputProcessor);
      assert.isTrue(input.beginInputTransactionForTests(win));
      const escape = () =>
        new KeyboardEvent("", { key: "Escape", code: "Escape", keyCode: 27 });
      input.keydown(escape());
      input.keyup(escape());
      await waitFor(() => !state.dragOverlay);
      assert.equal(state.splitRatio, original);
      assert.equal(savedRatio(), original);
      drag(0.6);
      await waitFor(() => state.splitRatio > original);
      const changed = state.splitRatio;
      mouse(
        state.dragOverlay,
        "mouseup",
        box.x + box.width * changed,
        box.y + box.height / 2,
        0,
      );
      await waitFor(() => !state.dragOverlay);
      assert.equal(savedRatio(), changed);
    });
  });

  it("restores different positions of the same PDF and explicit primary and focus settings", async function () {
    const state = await open(true);
    setPrimarySide(state.tabID, null);
    const first = readerRuntime.getInternalReaderFromBrowser(state.leftBrowser);
    const second = readerRuntime.getInternalReaderFromBrowser(
      state.rightBrowser,
    );
    await readerView.applyViewStateToReader(second, {
      pageIndex: 0,
      scale: 100,
    });
    await readerView.applyViewStateToReader(first, {
      pageIndex: 1,
      scale: 125,
    });
    assert.equal(
      readerView.getImmediateViewStateFromReader(first).pageIndex,
      1,
    );
    state.splitRatio = 0.35;
    state.activeSide = "right";
    factory.session.writeTab(state.tabID);
    const tabs = Zotero.getMainWindow().Zotero_Tabs as any;
    const saved = JSON.parse(
      JSON.stringify(tabs._getTab(state.tabID).tab.data),
    );
    assert.equal(saved.leftViewState.pageIndex, 1, "saved left position");
    assert.equal(saved.rightViewState.pageIndex, 0, "saved right position");
    factory.tabCleanup.cleanupAndSave(state.tabID);
    tabs.close(state.tabID);
    const ordinary = await Zotero.Reader.open(left.id);
    await readerRuntime.waitForReaderReady(ordinary);
    tabs.setTabData(ordinary!.tabID, saved);
    await factory.sessionRestore.restore(ordinary!.tabID, saved);
    const restored = factory.stateStore.get(ordinary!.tabID);
    assert.strictEqual(restored.primarySide, null);
    assert.equal(restored.activeSide, "right");
    assert.equal(restored.splitRatio, 0.35);
    assert.equal(
      readerView.getImmediateViewStateFromBrowser(restored.leftBrowser)
        .pageIndex,
      1,
    );
    assert.equal(
      readerView.getImmediateViewStateFromBrowser(restored.rightBrowser)
        .pageIndex,
      0,
      "restored right position",
    );
  });

  it("restores the active side on disable and automatically rebuilds split view", async function () {
    const state = await open(false);
    const rightReader = readerRuntime.getInternalReaderFromBrowser(
      state.rightBrowser,
    );
    await readerView.applyViewStateToReader(rightReader, {
      pageIndex: 1,
      scale: 100,
    });
    state.primarySide = "left";
    state.activeSide = "right";
    factory.session.unregister();

    try {
      await factory.restoreTabForDisable(state.tabID);
      const nativeReader = Zotero.Reader.getByTabID(state.tabID)!;
      assert.ok(nativeReader);
      await readerRuntime.waitForReaderReady(nativeReader);
      assert.equal(nativeReader.itemID, right.id);
      assert.equal(
        readerView.getImmediateViewStateFromReader(nativeReader)?.pageIndex,
        1,
      );

      const tabs = Zotero.getMainWindow().Zotero_Tabs as any;
      const data = tabs._getTab(state.tabID).tab.data;
      assert.isTrue(data.isSplitView);
      assert.equal(data.itemID, right.id);
      assert.equal(data.leftItemID, left.id);
      assert.equal(data.rightItemID, right.id);
      assert.equal(data.activeSide, "right");
      assert.equal(data.rightViewState.pageIndex, 1);
      assert.equal(
        tabs._getTab(state.tabID).tab.title,
        await right.getTabTitle(),
      );
      await waitFor(
        () =>
          nativeReader._tabContainer.querySelectorAll("browser").length === 1,
        "native reader container",
      );

      factory.session.register();
      await waitFor(
        () => factory.stateStore.get(state.tabID)?.activeSide === "right",
        "automatic split-view restoration",
      );
      const restored = factory.stateStore.get(state.tabID);
      assert.equal(restored.activeSide, "right");
      assert.equal(restored.leftItemID, left.id);
      assert.equal(restored.rightItemID, right.id);
      assert.equal(
        readerView.getImmediateViewStateFromBrowser(restored.rightBrowser)
          .pageIndex,
        1,
      );
    } finally {
      factory.session.register();
    }
  });

  it("mirrors same-PDF annotations and selections and persists changes from either side", async function () {
    const state = await open(true);
    const first = readerRuntime.getInternalReaderFromBrowser(state.leftBrowser);
    const second = readerRuntime.getInternalReaderFromBrowser(
      state.rightBrowser,
    );
    const note = addNote(state, "left");
    assert.ok(
      second._state.annotations.find((item: any) => item.id === note.id),
      errors.join("; "),
    );
    await waitFor(
      () => !!Zotero.Items.getByLibraryAndKey(left.libraryID, note.id),
    );
    first.setSelectedAnnotations(contentData(state.leftBrowser, [note.id]));
    assert.deepEqual(Array.from(second._state.selectedAnnotationIDs), [
      note.id,
    ]);
    second._annotationManager._skipAnnotationSavingDebounce = true;
    second._annotationManager.updateAnnotations(
      contentData(state.rightBrowser, [
        { id: note.id, comment: "Edited on right" },
      ]),
    );
    assert.equal(
      first._state.annotations.find((item: any) => item.id === note.id).comment,
      "Edited on right",
    );
    await waitFor(
      () =>
        (
          Zotero.Items.getByLibraryAndKey(
            left.libraryID,
            note.id,
          ) as Zotero.Item
        )?.annotationComment === "Edited on right",
    );
    await waitFor(() => !second._annotationManager._savingInProgress);
    second._annotationManager.deleteAnnotations(
      contentData(state.rightBrowser, [note.id]),
    );
    assert.isFalse(
      first._state.annotations.some((item: any) => item.id === note.id),
    );
    await waitFor(
      () => !Zotero.Items.getByLibraryAndKey(left.libraryID, note.id),
    );
  });

  it("does not mirror annotations between different PDFs or delete another attachment's annotation", async function () {
    const state = await open(false);
    const note = addNote(state, "left");
    const second = readerRuntime.getInternalReaderFromBrowser(
      state.rightBrowser,
    );
    assert.isFalse(
      second._state.annotations.some((item: any) => item.id === note.id),
    );
    await waitFor(
      () => !!Zotero.Items.getByLibraryAndKey(left.libraryID, note.id),
    );
    await annotationStore.remove(right.id, [note.id]);
    assert.ok(Zotero.Items.getByLibraryAndKey(left.libraryID, note.id));
  });

  it("swaps different PDFs together with their view positions and session data", async function () {
    const state = await open(false);
    setPrimarySide(state.tabID, null);
    const oldLeft = readerRuntime.getInternalReaderFromBrowser(
      state.leftBrowser,
    );
    const oldRight = readerRuntime.getInternalReaderFromBrowser(
      state.rightBrowser,
    );
    await readerView.applyViewStateToReader(oldLeft, {
      pageIndex: 1,
      scale: 100,
    });
    await readerView.applyViewStateToReader(oldRight, {
      pageIndex: 0,
      scale: 100,
    });
    await Zotero.Promise.delay(400);

    assert.equal(
      readerView.getImmediateViewStateFromReader(oldLeft).pageIndex,
      1,
    );
    assert.equal(
      readerView.getImmediateViewStateFromReader(oldRight).pageIndex,
      0,
    );
    assert.equal(
      readerView.getCurrentViewStateFromBrowser(state.leftBrowser).pageIndex,
      1,
    );
    assert.equal(
      readerView.getCurrentViewStateFromBrowser(state.rightBrowser).pageIndex,
      0,
    );

    const controls = Array.from(
      state.container.querySelectorAll<HTMLButtonElement>(
        ".svr-split-toolbar button",
      ),
    );
    factory.interactions.activateSide(
      state.tabID,
      "right",
      Zotero.getMainWindow(),
    );

    const swapped = clickToolbarAction(controls[0], factory.pdfSwap, "swap");
    assert.isTrue(state.isSwapping);
    assert.isTrue(controls.every((button) => button.disabled));
    controls[0].click();
    await swapped;
    assert.isFalse(state.isSwapping);
    assert.isTrue(controls.every((button) => !button.disabled));

    assert.equal(state.leftItemID, right.id);
    assert.equal(state.rightItemID, left.id);
    assert.strictEqual(state.primarySide, null);
    assert.equal(state.activeSide, "right");
    assert.equal(
      readerView.getImmediateViewStateFromBrowser(state.leftBrowser).pageIndex,
      0,
    );
    assert.equal(
      readerView.getImmediateViewStateFromBrowser(state.rightBrowser).pageIndex,
      1,
    );

    const data = (Zotero.getMainWindow().Zotero_Tabs as any)._getTab(
      state.tabID,
    ).tab.data;
    assert.equal(data.leftItemID, right.id);
    assert.equal(data.rightItemID, left.id);
    assert.equal(data.leftViewState.pageIndex, 0);
    assert.equal(data.rightViewState.pageIndex, 1);
    assert.strictEqual(data.primarySide, null);
    assert.equal(data.activeSide, "right");
  });

  for (const samePDF of [false, true]) {
    for (const side of ["left", "right"] as const) {
      it(`closes the ${side} view using the toolbar and keeps the other ${samePDF ? "same-PDF" : "different-PDF"} position`, async function () {
        const state = await open(samePDF);
        setPrimarySide(state.tabID, null);
        const keepLeft = side === "right";
        factory.interactions.activateSide(
          state.tabID,
          keepLeft ? "left" : "right",
          Zotero.getMainWindow(),
        );
        for (const [readerSide, pageIndex, scale] of [
          ["left", 0, 100],
          ["right", 1, 125],
        ] as const) {
          const reader = readerRuntime.getInternalReaderFromBrowser(
            state[`${readerSide}Browser`],
          );
          await readerView.applyViewStateToReader(reader, { pageIndex, scale });
        }

        await clickToolbarAction(
          state.container.querySelectorAll<HTMLButtonElement>(
            ".svr-split-toolbar .action:last-child button",
          )[side === "left" ? 0 : 1],
          factory.lifecycle,
          "revertToSingleReader",
        );

        assert.isUndefined(factory.stateStore.get(state.tabID));
        const tabs = (Zotero.getMainWindow().Zotero_Tabs as any)._tabs;
        const readers = tabs.filter(
          (tab: any) =>
            tab.data?.itemID === left.id || tab.data?.itemID === right.id,
        );
        assert.lengthOf(readers, 1);
        assert.equal(
          readers[0].data.itemID,
          keepLeft || samePDF ? left.id : right.id,
        );
        assert.isUndefined(readers[0].data.isSplitView);
        await waitFor(() => {
          const reader = Zotero.Reader.getByTabID(readers[0].id);
          return (
            !!reader && !!readerView.getImmediateViewStateFromReader(reader)
          );
        });
        const keptReader = Zotero.Reader.getByTabID(readers[0].id);
        await readerRuntime.waitForReaderReady(keptReader);
        const viewState =
          readerView.getImmediateViewStateFromReader(keptReader);
        assert.equal(viewState.pageIndex, keepLeft ? 0 : 1);
        assert.equal(viewState.scale, keepLeft ? 100 : 125);
      });
    }
  }

  it("replaces one reader with the selected PDF and rebinds same-PDF state", async function () {
    const state = await open(false);
    const originalLeftBrowser = state.leftBrowser;
    const originalRightBrowser = state.rightBrowser;
    const selector = factory.attachmentSelector;
    const originalSelect = selector.select;
    try {
      selector.select = async () => left;
      await clickToolbarAction(
        state.container.querySelector<HTMLButtonElement>(
          '.svr-split-toolbar [data-action="change"] button:last-child',
        )!,
        factory.pdfReplacement,
        "selectAndLoad",
      );
    } finally {
      selector.select = originalSelect;
    }

    assert.strictEqual(state.leftBrowser, originalLeftBrowser);
    assert.notStrictEqual(state.rightBrowser, originalRightBrowser);
    assert.equal(state.leftItemID, left.id);
    assert.equal(state.rightItemID, left.id);
    assert.isTrue(state.isSamePDF);
    assert.ok(readerRuntime.getInternalReaderFromBrowser(state.rightBrowser));
    assert.ok(state.disposeAnnotations);
  });

  it("separates different PDFs into their existing reader tabs with each position", async function () {
    const state = await open(false);
    setPrimarySide(state.tabID, null);
    const leftSplitReader = readerRuntime.getInternalReaderFromBrowser(
      state.leftBrowser,
    );
    const rightSplitReader = readerRuntime.getInternalReaderFromBrowser(
      state.rightBrowser,
    );
    await readerView.applyViewStateToReader(leftSplitReader, {
      pageIndex: 1,
      scale: 100,
    });
    await readerView.applyViewStateToReader(rightSplitReader, {
      pageIndex: 0,
      scale: 125,
    });

    const existingLeft = await Zotero.Reader.open(left.id, undefined, {
      allowDuplicate: true,
    });
    const existingRight = await Zotero.Reader.open(right.id, undefined, {
      allowDuplicate: true,
    });
    await readerRuntime.waitForReaderReady(existingLeft);
    await readerRuntime.waitForReaderReady(existingRight);
    await readerView.applyViewStateToReader(existingLeft, {
      pageIndex: 0,
      scale: 100,
    });
    await readerView.applyViewStateToReader(existingRight, {
      pageIndex: 1,
      scale: 100,
    });

    factory.interactions.activateSide(
      state.tabID,
      "right",
      Zotero.getMainWindow(),
    );

    await clickToolbarAction(
      state.container.querySelectorAll(".svr-split-toolbar button")[1],
      factory.lifecycle,
      "separate",
    );

    assert.isUndefined(factory.stateStore.get(state.tabID));
    assert.strictEqual(
      Zotero.Reader.getByTabID(existingLeft!.tabID),
      existingLeft,
    );
    assert.strictEqual(
      Zotero.Reader.getByTabID(existingRight!.tabID),
      existingRight,
    );
    assert.equal(
      readerView.getImmediateViewStateFromReader(existingLeft).pageIndex,
      1,
    );
    assert.equal(
      readerView.getImmediateViewStateFromReader(existingRight).pageIndex,
      0,
    );
    assert.isUndefined(
      (Zotero.getMainWindow().Zotero_Tabs as any)._getTab(state.tabID).tab,
    );
  });

  it("separates the selected position when both views use the same PDF", async function () {
    const state = await open(true);
    setPrimarySide(state.tabID, null);
    const leftReader = readerRuntime.getInternalReaderFromBrowser(
      state.leftBrowser,
    );
    const rightReader = readerRuntime.getInternalReaderFromBrowser(
      state.rightBrowser,
    );
    await readerView.applyViewStateToReader(leftReader, {
      pageIndex: 0,
      scale: 100,
    });
    await readerView.applyViewStateToReader(rightReader, {
      pageIndex: 1,
      scale: 125,
    });
    assert.equal(
      readerView.getImmediateViewStateFromBrowser(state.rightBrowser).pageIndex,
      1,
      "visible right reader position before separating",
    );
    assert.equal(
      readerView.getImmediateViewStateFromBrowser(state.rightBrowser).scale,
      125,
      "visible right reader scale before separating",
    );

    await factory.lifecycle.separate(state.tabID, "right");

    assert.isUndefined(factory.stateStore.get(state.tabID));
    const readers = (Zotero.getMainWindow().Zotero_Tabs as any)._tabs.filter(
      (tab: any) => tab.data?.itemID === left.id,
    );
    assert.lengthOf(readers, 1);
    await waitFor(() => !!Zotero.Reader.getByTabID(readers[0].id));
    const reader = Zotero.Reader.getByTabID(readers[0].id);
    await readerRuntime.waitForReaderReady(reader);
    assert.equal(reader.itemID, left.id);
    assert.equal(
      readerView.getImmediateViewStateFromReader(reader).pageIndex,
      1,
    );
    assert.equal(readerView.getImmediateViewStateFromReader(reader).scale, 125);
  });

  it("rebinds annotation and selection sync after replacing readers for a swap", async function () {
    const state = await open(true);
    await factory.pdfSwap.swap(state.tabID);
    const note = addNote(state, "right");
    const first = readerRuntime.getInternalReaderFromBrowser(state.leftBrowser);
    const second = readerRuntime.getInternalReaderFromBrowser(
      state.rightBrowser,
    );
    assert.ok(
      first._state.annotations.find((item: any) => item.id === note.id),
      errors.join("; "),
    );
    second.setSelectedAnnotations(contentData(state.rightBrowser, [note.id]));
    assert.deepEqual(Array.from(first._state.selectedAnnotationIDs), [note.id]);
    await waitFor(
      () => !!Zotero.Items.getByLibraryAndKey(left.libraryID, note.id),
    );
    const installed = first._updateState;
    const content = (state.leftBrowser.contentWindow as any).wrappedJSObject;
    const later = new content.Function(
      "origin",
      "return function(...args) { return origin.apply(this, args); }",
    )(installed);
    first._updateState = later;
    state.disposeAnnotations();
    state.disposeAnnotations = undefined;
    assert.strictEqual(first._updateState, later);
    first.setSelectedAnnotations(contentData(state.leftBrowser, []));
    assert.deepEqual(Array.from(second._state.selectedAnnotationIDs), [
      note.id,
    ]);
  });

  it("releases the save callback and reports a persistence failure in the reader", async function () {
    const state = await open(false);
    const first = readerRuntime.getInternalReaderFromBrowser(state.leftBrowser);
    const original = Zotero.Annotations.saveFromJSON;
    try {
      Zotero.Annotations.saveFromJSON = async () => {
        throw new Error("simulated annotation write failure");
      };
      addNote(state, "left");
      await waitFor(() => first._state.readOnly);
      await waitFor(() => !first._annotationManager._savingInProgress);
      assert.include(
        first._state.errorMessage,
        "simulated annotation write failure",
      );
    } finally {
      Zotero.Annotations.saveFromJSON = original;
    }
  });
});
