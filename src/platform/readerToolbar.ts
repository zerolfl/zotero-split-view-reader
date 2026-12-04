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
