import { config } from "../../package.json";
import { ReaderMenuPresentation } from "../modules/splitView/readerMenuPresentation";
import { createSplitToolbar } from "../modules/splitView/splitToolbar";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";
import {
  DEFAULT_TOOLBAR_ORDER,
  normalizeToolbarOrder,
  type ToolbarAction,
} from "../utils/toolbarOrder";

export function installToolbarOrderEditor(doc: Document): void {
  const host = doc.getElementById("svr-toolbar-order-preview");
  const reset = doc.getElementById(
    "svr-toolbar-order-reset",
  ) as HTMLButtonElement | null;
  if (!host || !reset) return;

  const presentation = new ReaderMenuPresentation({
    getString: (key, options) =>
      options
        ? getString(key as Parameters<typeof getString>[0], options as any)
        : getString(key as Parameters<typeof getString>[0]),
    getAddonRef: () => config.addonRef,
  });
  host.replaceChildren();
  const { bar, setOrder } = createSplitToolbar(doc, presentation);
  bar.classList.add("svr-toolbar-preview");
  host.append(bar);

  let order = normalizeToolbarOrder(getPref("toolbarOrder") || "");
  let dragged: ToolbarAction | null = null;
  const rows = bar.querySelectorAll<HTMLElement>(".action[data-action]");
  const save = (next: ToolbarAction[]) => {
    order = next;
    setOrder(order);
    setPref("toolbarOrder", order.join(","));
  };
  const clearFeedback = () => {
    for (const row of rows) {
      row.classList.remove("svr-order-before", "svr-order-after");
    }
  };

  for (const row of rows) {
    row.draggable = true;
    row.addEventListener("dragstart", (event: DragEvent) => {
      dragged = row.dataset.action as ToolbarAction;
      row.classList.add("svr-order-dragging");
      event.dataTransfer?.setData("text/plain", dragged);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    row.addEventListener("dragover", (event: DragEvent) => {
      if (!dragged || row.dataset.action === dragged) return;
      event.preventDefault();
      clearFeedback();
      const bounds = row.getBoundingClientRect();
      row.classList.add(
        event.clientY < bounds.top + bounds.height / 2
          ? "svr-order-before"
          : "svr-order-after",
      );
    });
    row.addEventListener("drop", (event: DragEvent) => {
      if (!dragged) return;
      event.preventDefault();
      const target = row.dataset.action as ToolbarAction;
      if (target !== dragged) {
        const next = order.filter((action) => action !== dragged);
        const targetIndex = next.indexOf(target);
        const after = row.classList.contains("svr-order-after");
        next.splice(targetIndex + (after ? 1 : 0), 0, dragged);
        save(next);
      }
    });
    row.addEventListener("dragend", () => {
      dragged = null;
      clearFeedback();
      row.classList.remove("svr-order-dragging");
    });
    row.addEventListener("keydown", (event: KeyboardEvent) => {
      if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key))
        return;
      const action = row.dataset.action as ToolbarAction;
      const index = order.indexOf(action);
      const targetIndex = index + (event.key === "ArrowUp" ? -1 : 1);
      if (targetIndex < 0 || targetIndex >= order.length) return;
      event.preventDefault();
      const next = [...order];
      next.splice(index, 1);
      next.splice(targetIndex, 0, action);
      save(next);
    });
  }

  setOrder(order);
  reset.onclick = () => save([...DEFAULT_TOOLBAR_ORDER]);
}
