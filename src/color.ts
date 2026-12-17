/** Pure color formatting shared by the eyedropper and its tests. */
export type Rgb = { r: number; g: number; b: number };

export function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map(channel => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, "0")).join("")}`;
}

export function rgbText({ r, g, b }: Rgb): string {
  return `rgb(${r}, ${g}, ${b})`;
}

/** Insert a color code at a caret (or append), adding a space only where it would otherwise touch a word. */
export function insertColor(text: string, value: string, start = text.length, end = start): { text: string; caret: number } {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > text.length) start = end = text.length;
  const before = text.slice(0, start), after = text.slice(end);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = after && !/^[\s.,;:!?)\]，。、；：！？）]/.test(after) ? " " : "";
  const inserted = `${lead}${value}${trail}`;
  return { text: before + inserted + after, caret: before.length + lead.length + value.length };
}
