import type { PrimaryViewMenuConfig } from "./primaryView";
import type { SplitSide } from "./types";

export interface ReaderMenuPresentationDependencies {
  getString(key: string, options?: { args?: Record<string, unknown> }): string;
  getAddonRef(): string;
}

export class ReaderMenuPresentation {
  constructor(private readonly deps: ReaderMenuPresentationDependencies) {}

  getString(key: string, options?: { args?: Record<string, unknown> }): string {
    return this.deps.getString(key, options);
  }

  getIconURI(name: string): string {
    return `chrome://${this.deps.getAddonRef()}/content/icons/${name}`;
  }

  setMenuItemIcon(item: Element, iconURI: string): void {
    item.classList.add("menuitem-iconic");
    item.setAttribute("image", iconURI);
    item.setAttribute(
      "style",
      "-moz-context-properties: fill; fill: currentColor;",
    );
  }

  getCloseViewMenuLabel(side: SplitSide): string {
    return this.getString("splitview-close-menu-label", { args: { side } });
  }

  getOpenAnotherPDFMenuLabel(): string {
    return this.getString("splitview-open-another");
  }

  getSyncPositionMenuLabel(currentSide: SplitSide | null): string {
    if (!currentSide) return this.getString("splitview-sync-position");
    return this.getString("splitview-sync-position", {
      args: { side: currentSide === "left" ? "right" : "left" },
    });
  }

  getSetPrimaryMenuLabel(state: PrimaryViewMenuConfig["menuState"]): string {
    return this.getString("splitview-set-primary", { args: { state } });
  }
}
