export type ReaderZoomDirection = "in" | "out" | "reset";

export function findReaderZoomButton(
  browser: XULBrowserElement,
  direction: ReaderZoomDirection,
): Element | null {
  try {
    const contentWindow = browser.contentWindow;
    if (!contentWindow) return null;
    const wrappedWindow =
      (contentWindow as any).wrappedJSObject || contentWindow;
    const document = wrappedWindow.document as Document | undefined;
    if (!document) return null;

    const selectors =
      direction === "in"
        ? [
            '[data-l10n-id="pdfjs-zoom-in-button"]',
            "#zoomIn",
            ".zoomIn",
            'button[class*="zoomIn"]',
            'button[class*="zoom-in"]',
            '[title*="Zoom In"]',
            '[title*="zoom in"]',
            '[aria-label*="Zoom In"]',
            '[aria-label*="zoom in"]',
            'button[data-tabstop="1"][class*="zoom"]',
          ]
        : direction === "out"
          ? [
              '[data-l10n-id="pdfjs-zoom-out-button"]',
              "#zoomOut",
              ".zoomOut",
              'button[class*="zoomOut"]',
              'button[class*="zoom-out"]',
              '[title*="Zoom Out"]',
              '[title*="zoom out"]',
              '[aria-label*="Zoom Out"]',
              '[aria-label*="zoom out"]',
            ]
          : [
              "#zoomAuto",
              ".zoomAuto",
              'button[class*="zoomAuto"]',
              'button[class*="zoom-auto"]',
              '[title*="Zoom Reset"]',
              '[title*="zoom reset"]',
              '[title*="Reset Zoom"]',
              '[title*="reset zoom"]',
              '[aria-label*="Zoom Reset"]',
              '[aria-label*="Reset Zoom"]',
            ];
    for (const selector of selectors) {
      try {
        const button = document.querySelector(selector);
        if (button) return button;
      } catch {
        // Skip selectors unsupported by the embedded document.
      }
    }

    for (const button of document.querySelectorAll('button, [role="button"]')) {
      const className = (button.className || "").toLowerCase();
      const title = (button.getAttribute("title") || "").toLowerCase();
      const label = (button.getAttribute("aria-label") || "").toLowerCase();
      const values = `${className} ${title} ${label}`;
      const matches =
        direction === "in"
          ? ["zoomin", "zoom-in", "zoom in", "放大"]
          : direction === "out"
            ? ["zoomout", "zoom-out", "zoom out", "缩小"]
            : [
                "zoomauto",
                "zoom-auto",
                "zoomreset",
                "zoom-reset",
                "zoom reset",
                "reset zoom",
                "重置",
              ];
      if (matches.some((value) => values.includes(value))) return button;
    }
  } catch {
    // The embedded reader toolbar may not be ready or accessible yet.
  }
  return null;
}

// Split panes call createReader directly, bypassing ReaderInstance's customEvent listener.
export function connectSplitToolbar(
  win: Window,
  {
    browser,
    item,
    tabID,
    isActive,
  }: {
    browser: XULBrowserElement;
    item: Zotero.Item;
    tabID: string;
    isActive?: () => boolean;
  },
): void {
  if (typeof (Zotero.Reader as any)._dispatchEvent !== "function") return;
  const doc = win.document;
  // Keep a stable identity per pane without registering two readers for one tab.
  const reader = {
    tabID,
    itemID: item.id,
    type: "pdf",
    _item: item,
    _iframe: browser,
    _iframeWindow: win,
    _window: browser.ownerDocument?.defaultView,
    _instanceID: Zotero.Utilities.randomString(),
    _isUninitialized: false,
    get _internalReader() {
      return reader._isUninitialized
        ? null
        : (win as any).wrappedJSObject._reader;
    },
  };

  // Keep the PDF and sidebar below the second row in narrow panes.
  const style = doc.createElement("style");
  style.textContent = `
    .toolbar .custom-sections > .section {
      display: inline-flex; align-items: center; flex: none; white-space: nowrap;
    }
    @media (max-width: 939px) {
      body:has(.toolbar .custom-sections > .section) {
        .toolbar {
          display: grid !important;
          grid-template-columns: minmax(0, 1fr) auto;
          grid-template-rows: 37px 37px;
          height: 75px !important;
          padding-inline: 5px;
        }
        .toolbar > .start { grid-area: 1 / 1 / 2 / 3; }
        .toolbar > .center { grid-area: 2 / 1 / 3 / 2; gap: 2px; }
        .toolbar > .end {
          grid-area: 2 / 2 / 3 / 3;
          gap: 3px; max-width: calc(100vw - 52px);
          justify-content: safe flex-end;
        }
        .toolbar > :is(.start, .center, .end) {
          min-width: 0; overflow-x: auto; scrollbar-width: thin; height: 37px;
        }
        .toolbar > :is(.start, .center, .end) > * { flex-shrink: 0; }
        #split-view, .split-view, #sidebarContainer, .sidebar-resizer { top: 75px !important; }
      }
    }
  `;

  function onCustomEvent(event: Event) {
    if (event.target !== win || isActive?.() === false) return;
    const data = (event as CustomEvent).detail?.wrappedJSObject;
    if (data?.type !== "renderToolbar" || typeof data.append !== "function")
      return;
    try {
      // The reader accepts append only during synchronous event dispatch.
      (Zotero.Reader as any)._dispatchEvent({
        type: data.type,
        doc,
        reader,
        params: data.params,
        append: (...nodes: Element[]) => {
          if (!style.isConnected) doc.head?.appendChild(style);
          data.append(
            ...Components.utils.cloneInto(nodes, win, {
              wrapReflectors: true,
              cloneFunctions: true,
            }),
          );
        },
      });
    } catch (error) {
      Zotero.logError(error as Error);
    }
  }

  win.addEventListener("customEvent", onCustomEvent);
  win.addEventListener(
    "pagehide",
    () => {
      reader._isUninitialized = true;
      win.removeEventListener("customEvent", onCustomEvent);
    },
    { once: true },
  );
}
