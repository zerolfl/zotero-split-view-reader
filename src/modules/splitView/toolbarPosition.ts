import { readerView } from "../../platform/readerView";
import { getPref } from "../../utils/prefs";
import { calculateToolbarPosition } from "../../utils/toolbarPosition";
import type { SplitTabState } from "./types";

export function installToolbarPosition(
  host: Element,
  bar: HTMLDivElement,
  state: SplitTabState,
  onBoundsChanged: () => void,
) {
  let targets: Element[] = [];
  const observer = new state.ownerWindow.ResizeObserver(update);
  bar.style.visibility = "hidden";

  function update() {
    if (state.isCleaningUp) return;
    const browsers = [state.leftBrowser, state.rightBrowser];
    const frames = browsers.map(readerView.getPrimaryViewFrameFromBrowser);
    const headers = frames.map((frame) =>
      frame?.ownerDocument?.querySelector(".toolbar"),
    );
    const nextTargets = [host, bar, ...frames, ...headers].filter(
      (target): target is Element => !!target,
    );
    if (
      targets.length !== nextTargets.length ||
      targets.some((target, i) => target !== nextTargets[i])
    ) {
      observer.disconnect();
      targets = nextTargets;
      for (const target of targets) observer.observe(target);
    }
    const bounds = host.getBoundingClientRect();
    if (frames.some((frame) => !frame) || !bounds.width || !bounds.height)
      return;
    const views = frames.map((frame, i) => {
      const rect = frame!.getBoundingClientRect();
      const browser = browsers[i].getBoundingClientRect();
      return {
        left: browser.left + rect.left - bounds.left,
        right: browser.left + rect.right - bounds.left,
        top:
          browser.top +
          Math.max(rect.top, headers[i]?.getBoundingClientRect().bottom || 0) -
          bounds.top,
        bottom: browser.top + rect.bottom - bounds.top,
      };
    });
    const left = Math.max(0, Math.min(...views.map((view) => view.left)));
    const right = Math.min(
      bounds.width,
      Math.max(...views.map((view) => view.right)),
    );
    const top = Math.max(0, ...views.map((view) => view.top));
    const bottom = Math.min(bounds.height, ...views.map((view) => view.bottom));
    if (right <= left || bottom <= top) return;
    const divider = host
      .querySelector(".split-view-resizer")!
      .getBoundingClientRect();
    bar.style.maxWidth = right - left + "px";
    bar.style.maxHeight = bottom - top + "px";
    const placement = calculateToolbarPosition(
      { left, top, width: right - left, height: bottom - top },
      divider.left + divider.width / 2 - bounds.left,
      bar.getBoundingClientRect(),
      {
        X: getPref("toolbarOffsetXPercent") || 0,
        Y: getPref("toolbarOffsetYPercent") || 0,
      },
    );
    bar.style.setProperty("--toolbar-left", placement.left + "px");
    bar.style.setProperty("--toolbar-top", placement.top + "px");
    bar.style.visibility = "";
    const previous = state.toolbarOffsetLimits;
    state.toolbarOffsetLimits = placement.limits;
    if (
      !previous ||
      (["X", "Y"] as const).some(
        (axis) =>
          previous[axis].min !== placement.limits[axis].min ||
          previous[axis].max !== placement.limits[axis].max,
      )
    )
      onBoundsChanged();
  }

  return { update, dispose: () => observer.disconnect() };
}
