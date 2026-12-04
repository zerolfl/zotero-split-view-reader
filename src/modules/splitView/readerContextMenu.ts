import type { SplitTabState } from "./types";
import { registerReaderEventListener } from "../../platform/readerEvents";
import { ReaderContextMenuAdapter } from "../../platform/readerContextMenu";

interface ReaderContextMenuCallbacks {
  isAlive: () => boolean;
  getState: (tabID: string) => SplitTabState | null;
  getString: (key: string) => string;
  getIconURI: (name: string) => string;
  setMenuItemIcon: (item: Element, iconURI: string) => void;
  handleSplitView: (reader: _ZoteroTypes.ReaderInstance) => void;
}

export class SplitReaderContextMenu {
  private registered = false;
  private disposeListener: (() => void) | null = null;
  private readonly popupAdapter: ReaderContextMenuAdapter;
  private readonly handler: _ZoteroTypes.Reader.EventHandler<"createViewContextMenu"> =
    (event) => this.onCreateViewContextMenu(event);

  constructor(private readonly callbacks: ReaderContextMenuCallbacks) {
    this.popupAdapter = new ReaderContextMenuAdapter({
      setMenuItemIcon: callbacks.setMenuItemIcon,
    });
  }

  register(pluginID: string): void {
    if (this.registered) return;
    this.disposeListener = registerReaderEventListener(
      "createViewContextMenu",
      this.handler,
      pluginID,
    );
    this.registered = true;
  }

  unregister(): void {
    if (!this.registered) return;
    try {
      this.disposeListener?.();
    } finally {
      this.disposeListener = null;
      this.registered = false;
    }
  }

  private onCreateViewContextMenu(
    event: _ZoteroTypes.Reader.EventParams<"createViewContextMenu">,
  ): void {
    if (!this.callbacks.isAlive()) return;

    const { reader, append } = event;
    if (this.callbacks.getState(reader.tabID)) return;
    const label = this.callbacks.getString("splitview-menu-label");
    (append as any)({
      label,
      disabled: false,
      onCommand: () => this.callbacks.handleSplitView(reader),
    });
    this.popupAdapter.decoratePopup(Zotero.getMainWindow(), {
      [label]: this.callbacks.getIconURI("splitscreen_vertical_add_24dp.svg"),
    });
  }
}
