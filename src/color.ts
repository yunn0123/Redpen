/** Pure color formatting shared by the eyedropper and its tests. */
export type Rgb = { r: number; g: number; b: number };

export function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map(channel => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, "0")).join("")}`;
}

export function rgbText({ r, g, b }: Rgb): string {
  return `rgb(${r}, ${g}, ${b})`;
}

/** Readable sentence appended to a request so the exported prompt carries the exact sampled value. */
export function colorRequest(rgb: Rgb, point: { x: number; y: number }): string {
  return `Sampled color ${rgbToHex(rgb)} (${rgbText(rgb)}) at x=${Math.floor(point.x)}, y=${Math.floor(point.y)}.`;
}

/** Append on its own line so existing request text and caret-free edits stay intact. */
export function appendLine(text: string, line: string): string {
  const trimmed = text.replace(/\s+$/, "");
  return trimmed ? `${trimmed}\n${line}` : line;
}
