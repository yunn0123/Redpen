/** Store control IDs rather than DOM markup; new controls append to older saved orders. */
export const toolbarGroups = {
  drawing: ["select", "pan", "note", "cover", "crop", "arrow", "text", "stamp", "outline", "eyedropper", "components", "new-image", "settings-open"],
  actions: ["undo", "redo", "import", "export", "export-here", "toggle-sidebar"],
};
export type ToolbarOrder = { drawing: string[]; actions: string[] };
export function toolbarOrder(value: unknown): ToolbarOrder {
  const stored = value && typeof value === "object" ? value as Partial<ToolbarOrder> : {};
  const normalize = (group: keyof ToolbarOrder) => {
    const known = toolbarGroups[group];
    const saved = Array.isArray(stored[group]) ? stored[group]!.filter(id => known.includes(id)) : [];
    const order = [...new Set(saved)];
    // Place controls added in later versions next to their default neighbour, not at the end.
    known.forEach((id, index) => { if (!order.includes(id)) order.splice(index ? order.indexOf(known[index - 1]) + 1 : order.length, 0, id); });
    return order;
  };
  return { drawing: normalize("drawing"), actions: normalize("actions") };
}
