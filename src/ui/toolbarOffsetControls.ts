import { getPref, setPref } from "../utils/prefs";
import {
  clampToolbarOffset,
  type ToolbarOffsetLimits,
} from "../utils/toolbarPosition";

export function syncToolbarOffsetControls(
  doc: Document,
  limits: ToolbarOffsetLimits,
) {
  for (const axis of ["X", "Y"] as const) {
    const input = doc.querySelector<HTMLInputElement>("#svr-offset-" + axis);
    if (!input) continue;
    const range = limits[axis];
    input.min = String(range.min);
    input.max = String(range.max);
    const key = `toolbarOffset${axis}Percent` as const;
    const value = clampToolbarOffset(getPref(key) || 0, range);
    input.value = String(value);
    if (getPref(key) !== value) setPref(key, value);
  }
}

export function bindToolbarOffsetControls(
  doc: Document,
  getLimits: () => ToolbarOffsetLimits,
) {
  syncToolbarOffsetControls(doc, getLimits());
  for (const axis of ["X", "Y"] as const) {
    const input = doc.querySelector<HTMLInputElement>("#svr-offset-" + axis);
    if (!input) continue;
    const commit = () => {
      const limits = getLimits();
      const range = limits[axis];
      input.min = String(range.min);
      input.max = String(range.max);
      const value = clampToolbarOffset(Number(input.value), range);
      input.value = String(value);
      const key = `toolbarOffset${axis}Percent` as const;
      if (getPref(key) !== value) setPref(key, value);
    };
    input.oninput = () => {
      if (input.value !== "") commit();
    };
    input.onchange = commit;
    input.onfocus = () => syncToolbarOffsetControls(doc, getLimits());
  }
  const reset = doc.querySelector<HTMLButtonElement>("#svr-offset-reset");
  if (reset)
    reset.onclick = () => {
      setPref("toolbarOffsetXPercent", 0);
      setPref("toolbarOffsetYPercent", 0);
      syncToolbarOffsetControls(doc, getLimits());
    };
}
