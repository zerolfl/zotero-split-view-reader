interface ReaderContextMenuAdapterCallbacks {
  setMenuItemIcon: (item: Element, iconURI: string) => void;
}

export class ReaderContextMenuAdapter {
  constructor(private readonly callbacks: ReaderContextMenuAdapterCallbacks) {}

  decoratePopup(mainWindow: Window, iconMap: Record<string, string>): void {
    const onPopupShowing = (event: Event) => {
      const popup = event.target as Element | null;
      if (!popup || popup.tagName?.toLowerCase() !== "menupopup") return;

      const items = popup.querySelectorAll("menuitem");
      let found = false;
      for (const item of items) {
        const label = item.getAttribute("label");
        if (label && iconMap[label]) {
          found = true;
          item.removeAttribute("type");
          item.removeAttribute("checked");
          this.callbacks.setMenuItemIcon(item, iconMap[label]);
        }
      }

      if (!found) {
        mainWindow.document.addEventListener("popupshowing", onPopupShowing, {
          once: true,
        });
      }
    };

    mainWindow.document.addEventListener("popupshowing", onPopupShowing, {
      once: true,
    });
  }
}
