import type { SplitSide, SplitTabState } from "./types";
import type { ReaderMenuPresentation } from "./readerMenuPresentation";
import { getPref } from "../../utils/prefs";

interface ToolbarActions {
  swap(): void;
  separate(): void;
  primary(side: SplitSide): void;
  change(side: SplitSide): void;
  match(side: SplitSide): void;
  close(side: SplitSide): void;
}

export function installSplitToolbar(
  host: Element,
  state: SplitTabState,
  labels: ReaderMenuPresentation,
  actions: ToolbarActions,
) {
  const doc = state.ownerWindow.document;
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
      left:0; top:0;
      --anchor-x:clamp(200px,var(--split-position,50cqw),100cqw - 200px);
      transform:translate(clamp(0px,var(--anchor-x) + var(--toolbar-x) - 50%,100cqw - 100%),
                          clamp(0px,50cqh - var(--toolbar-y) - 50%,100cqh - 100%));
      max-width:100%; max-height:100%; overflow:auto; box-sizing:border-box;
      color:CanvasText; background:Canvas; border:1px solid GrayText; border-radius:6px; opacity:.18; transition:opacity .16s ease .35s; }
    .svr-split-toolbar:hover,.svr-split-toolbar:has(:focus-visible) { opacity:1; transition-delay:0s }
    .svr-split-toolbar .action { position:relative; display:flex; width:28px; min-height:28px; border-radius:4px; overflow:hidden; direction:ltr }
    .svr-split-toolbar .action::after { content:""; position:absolute; inset:5px; background:currentColor; mask:var(--icon) center/contain no-repeat; pointer-events:none }
    .svr-split-toolbar button { appearance:none; flex:1; min-width:0; margin:0; padding:0; border:0; background:transparent; cursor:pointer }
    .svr-split-toolbar button + button { border-left:1px solid color-mix(in srgb,CanvasText 18%,transparent) }
    .svr-split-toolbar button:hover { background:color-mix(in srgb,currentColor 16%,transparent) }
    .svr-split-toolbar button[aria-pressed=true] { background:color-mix(in srgb,AccentColor 55%,transparent) }
    .svr-split-toolbar button:focus-visible { outline:2px solid AccentColor; outline-offset:-2px }
    .svr-split-toolbar .action:has(button:disabled) { opacity:.5 }
  `;
  bar.append(style);
  const primaryButtons = new Map<SplitSide, HTMLButtonElement>();
  function row(icon: string) {
    const el = html("div");
    el.className = "action";
    el.style.setProperty("--icon", `url("${labels.getIconURI(icon)}")`);
    bar.append(el);
    return el;
  }
  function button(parent: HTMLElement, title: string, run: () => void) {
    const el = html("button");
    el.title = title;
    el.setAttribute("tooltiptext", title);
    el.setAttribute("aria-label", title);
    el.addEventListener("click", run);
    parent.append(el);
    return el;
  }
  button(
    row("swap_horiz_24dp.svg"),
    labels.getString("splitview-swap-pdf"),
    actions.swap,
  );
  button(
    row("separate_24dp.svg"),
    labels.getString("splitview-separate-views"),
    actions.separate,
  );
  const primary = row("primary_window_24dp.svg");
  const change = row("file_open_24dp.svg");
  const match = row("sync_24dp.svg");
  const close = row("close_24dp.svg");
  const sideLabel = (side: SplitSide) =>
    labels.getString(`splitview-toolbar-${side}`);
  for (const side of ["left", "right"] as const) {
    primaryButtons.set(
      side,
      button(primary, "", () => actions.primary(side)),
    );
    button(
      change,
      sideLabel(side) + " · " + labels.getOpenAnotherPDFMenuLabel(),
      () => actions.change(side),
    );
    button(
      match,
      sideLabel(side) + " · " + labels.getSyncPositionMenuLabel(side),
      () => actions.match(side),
    );
    button(close, labels.getCloseViewMenuLabel(side), () =>
      actions.close(side),
    );
  }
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
        sideLabel(side) +
        " · " +
        labels.getSetPrimaryMenuLabel(selected ? "current" : "other");
      btn.setAttribute("tooltiptext", btn.title);
      btn.setAttribute("aria-label", btn.title);
    }
  };
  state.updateToolbar();
}
