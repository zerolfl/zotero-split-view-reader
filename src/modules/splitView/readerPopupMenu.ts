export interface ReaderPopupMenuDependencies {
  isBrowserAlive(browser: XULBrowserElement): boolean;
  getMainWindow(): Window;
  schedule(callback: () => void): void;
}

export interface ReaderPopupMenuOptions {
  x: number;
  y: number;
  itemGroups: any[][];
}

export class SplitReaderPopupMenu {
  constructor(private readonly deps: ReaderPopupMenuDependencies) {}

  open(
    browser: XULBrowserElement,
    popupset: XULElement,
    params: ReaderPopupMenuOptions,
  ): void {
    if (!this.deps.isBrowserAlive(browser)) return;
    const win = this.deps.getMainWindow();
    const popup = win.document.createXULElement("menupopup") as any;
    popupset.appendChild(popup);
    popup.addEventListener("popuphidden", () => popup.remove());
    this.appendItems(win, popup, params.itemGroups);

    this.openAtPosition(win, popup, browser, params.x, params.y);
  }

  private appendItems(win: Window, parent: Element, groups: any[][]): void {
    for (let index = 0; index < groups.length; index++) {
      for (const item of groups[index]) {
        if (item.groups) {
          const menu = win.document.createXULElement("menu");
          menu.setAttribute("label", item.label);
          const submenu = win.document.createXULElement("menupopup");
          menu.appendChild(submenu);
          this.appendItems(win, submenu, item.groups);
          parent.appendChild(menu);
        } else {
          const menuitem = win.document.createXULElement("menuitem");
          menuitem.setAttribute("label", item.label);
          if (item.disabled) menuitem.setAttribute("disabled", "true");
          if (item.checked) {
            menuitem.setAttribute("type", "checkbox");
            menuitem.setAttribute("checked", "true");
          }
          menuitem.addEventListener("command", () => item.onCommand?.());
          parent.appendChild(menuitem);
        }
      }
      if (index < groups.length - 1) {
        parent.appendChild(win.document.createXULElement("menuseparator"));
      }
    }
  }

  private openAtPosition(
    win: Window,
    popup: any,
    browser: XULBrowserElement,
    x: number,
    y: number,
  ): void {
    const rect = browser.getBoundingClientRect();
    const screenX = rect.left + x;
    const screenY = rect.top + y;
    const utils = (win as any).windowUtils;
    if (utils?.toScreenRectInCSSUnits) {
      const point = utils.toScreenRectInCSSUnits(screenX, screenY, 0, 0);
      this.deps.schedule(() => popup.openPopupAtScreen(point.x, point.y, true));
    } else {
      this.deps.schedule(() => popup.openPopupAtScreen(screenX, screenY, true));
    }
  }
}
