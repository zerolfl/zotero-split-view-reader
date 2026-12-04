export const DEFAULT_TOOLBAR_ORDER = [
  "swap",
  "separate",
  "primary",
  "change",
  "match",
  "close",
] as const;

export type ToolbarAction = (typeof DEFAULT_TOOLBAR_ORDER)[number];

export function normalizeToolbarOrder(value: string): ToolbarAction[] {
  if (!value) return [...DEFAULT_TOOLBAR_ORDER];
  const known = new Set<string>(DEFAULT_TOOLBAR_ORDER);
  const seen = new Set<ToolbarAction>();
  const order: ToolbarAction[] = [];
  for (const id of value.split(",")) {
    if (known.has(id) && !seen.has(id as ToolbarAction)) {
      const action = id as ToolbarAction;
      seen.add(action);
      order.push(action);
    }
  }
  for (const action of DEFAULT_TOOLBAR_ORDER) {
    if (!seen.has(action)) order.push(action);
  }
  return order;
}
