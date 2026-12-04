import type { SplitSide, SplitTabState } from "./types";
import type { ReaderMenuPresentation } from "./readerMenuPresentation";
import { getPref } from "../../utils/prefs";
import {
  DEFAULT_TOOLBAR_ORDER,
  normalizeToolbarOrder,
  type ToolbarAction,
} from "../../utils/toolbarOrder";

export interface ToolbarActions {
  swap(): void;
  separate(): void;
  primary(side: SplitSide): void;
  change(side: SplitSide): void;
  match(side: SplitSide): void;
  close(side: SplitSide): void;
}

export function createSplitToolbar(
  doc: Document,
  labels: ReaderMenuPresentation,
  actions?: ToolbarActions,
) {
  const html = <K extends keyof HTMLElementTagNameMap>(tag: K) =>
    doc.createElementNS(
      "http://www.w3.org/1999/xhtml",
      tag,
    ) as HTMLElementTagNameMap[K];
  const bar = html("div");
  bar.className = "svr-split-toolbar";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", labels.getString("splitview-menu-label"));
  const style = html("style");
  style.textContent = `
    .svr-split-toolbar { position:absolute; z-index:101; display:flex; flex-direction:column; gap:4px; padding:4px;
      left:0; top:0; --anchor-x:clamp(200px,var(--split-position,50cqw),100cqw - 200px);
      transform:translate(clamp(0px,var(--anchor-x) + var(--toolbar-x) - 50%,100cqw - 100%),
                          clamp(0px,50cqh - var(--toolbar-y) - 50%,100cqh - 100%));
      max-width:100%; max-height:100%; overflow:auto; box-sizing:border-box;
      color:CanvasText; background:Canvas; border:1px solid GrayText; border-radius:6px; opacity:.18; transition:opacity .7s cubic-bezier(.4,0,.2,1) .4s; }
    .svr-split-toolbar:hover,.svr-split-toolbar:has(:focus-visible) { opacity:1; transition:opacity .16s ease-out }
    .svr-split-toolbar.svr-toolbar-preview { position:relative; transform:none; opacity:1; transition:none; width:max-content; max-height:none; flex:none }
    .svr-split-toolbar .action { position:relative; display:flex; width:28px; min-height:28px; border-radius:4px; overflow:hidden; direction:ltr }
    .svr-split-toolbar .action::after { content:""; position:absolute; inset:5px; background:currentColor; mask:var(--icon) center/contain no-repeat; pointer-events:none }
    .svr-split-toolbar button { appearance:none; flex:1; min-width:0; margin:0; padding:0; border:0; border-radius:0; box-shadow:none; background:transparent; cursor:pointer }
    .svr-split-toolbar button + button { border-left:1px solid color-mix(in srgb,CanvasText 18%,transparent) }
    .svr-split-toolbar button:hover { background:color-mix(in srgb,currentColor 16%,transparent) }
    .svr-split-toolbar button[aria-pressed=true] { background:color-mix(in srgb,AccentColor 55%,transparent) }
    .svr-split-toolbar button:focus-visible { outline:2px solid AccentColor; outline-offset:-2px; box-shadow:none }
    .svr-split-toolbar .action:has(button:disabled) { opacity:.5 }
  `;
  bar.append(style);
  const primaryButtons = new Map<SplitSide, HTMLButtonElement>();
  const rows = new Map<ToolbarAction, HTMLDivElement>();
  function row(action: ToolbarAction, icon: string) {
    const el = html("div");
    el.className = "action";
    el.dataset.action = action;
    el.style.setProperty("--icon", `url("${labels.getIconURI(icon)}")`);
    rows.set(action, el);
    return el;
  }
  function button(parent: HTMLElement, title: string, run?: () => void) {
    const el = html("button");
    el.title = title;
    el.setAttribute("tooltiptext", title);
    el.setAttribute("aria-label", title);
    if (run) el.addEventListener("click", run);
    parent.append(el);
    return el;
  }
  const swap = row("swap", "swap_horiz_24dp.svg");
  button(swap, labels.getString("splitview-swap-pdf"), actions?.swap);
  const separate = row("separate", "separate_24dp.svg");
  button(
    separate,
    labels.getString("splitview-separate-views"),
    actions?.separate,
  );
  const primary = row("primary", "primary_window_24dp.svg");
  const change = row("change", "file_open_24dp.svg");
  const match = row("match", "sync_24dp.svg");
  const close = row("close", "close_24dp.svg");
  const sideLabel = (side: SplitSide) =>
    labels.getString(`splitview-toolbar-${side}`);
  for (const side of ["left", "right"] as const) {
    const initialTitle =
      sideLabel(side) + " · " + labels.getSetPrimaryMenuLabel("other");
    primaryButtons.set(
      side,
      button(primary, initialTitle, () => actions?.primary(side)),
    );
    button(
      change,
      sideLabel(side) + " · " + labels.getOpenAnotherPDFMenuLabel(),
      () => actions?.change(side),
    );
    button(
      match,
      sideLabel(side) + " · " + labels.getSyncPositionMenuLabel(side),
      () => actions?.match(side),
    );
    button(close, labels.getCloseViewMenuLabel(side), () =>
      actions?.close(side),
    );
  }
  for (const id of DEFAULT_TOOLBAR_ORDER) bar.append(rows.get(id)!);
  let currentOrder = [...DEFAULT_TOOLBAR_ORDER];
  function setOrder(order: readonly ToolbarAction[]) {
    if (
      order.length === currentOrder.length &&
      order.every((id, i) => id === currentOrder[i])
    )
      return;
    const focused = doc.activeElement;
    const active =
      focused?.localName === "button" && bar.contains(focused)
        ? (focused as HTMLButtonElement)
        : null;
    for (const id of order) bar.append(rows.get(id)!);
    currentOrder = [...order];
    active?.focus({ preventScroll: true });
  }
  return { bar, primaryButtons, setOrder };
}

export function installSplitToolbar(
  host: Element,
  state: SplitTabState,
  labels: ReaderMenuPresentation,
  actions: ToolbarActions,
) {
  const doc = state.ownerWindow.document;
  const { bar, primaryButtons, setOrder } = createSplitToolbar(
    doc,
    labels,
    actions,
  );
  host.appendChild(bar);
  state.updateToolbar = () => {
    bar.setAttribute("aria-busy", String(state.isSwapping));
    for (const btn of bar.querySelectorAll("button"))
      btn.disabled = state.isSwapping;
    bar.style.setProperty(
      "--toolbar-x",
      (getPref("toolbarOffsetXPercent") || 0) + "cqw",
    );
    bar.style.setProperty(
      "--toolbar-y",
      (getPref("toolbarOffsetYPercent") || 0) + "cqh",
    );
    for (const [side, btn] of primaryButtons) {
      const selected = state.primarySide === side;
      btn.setAttribute("aria-pressed", String(selected));
      btn.title =
        sideLabelFor(labels, side) +
        " · " +
        labels.getSetPrimaryMenuLabel(selected ? "current" : "other");
      btn.setAttribute("tooltiptext", btn.title);
      btn.setAttribute("aria-label", btn.title);
    }
    setOrder(normalizeToolbarOrder(getPref("toolbarOrder") || ""));
  };
  state.updateToolbar();
}

function sideLabelFor(labels: ReaderMenuPresentation, side: SplitSide) {
  return labels.getString(`splitview-toolbar-${side}`);
}
