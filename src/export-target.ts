/** Pick where "Export here" writes without prompting; kept free of the vscode module so it is unit-testable. */
export type Folder = { uri: { toString(): string }; index: number };

/** Prefer the folder owning the canvas, then the last text editor, then the first folder. */
export function chooseExportFolder<F extends Folder>(folders: readonly F[] | undefined, owners: readonly (F | undefined)[]): { folder: F; guessed: boolean } | undefined {
  if (!folders?.length) return;
  const owner = owners.find(Boolean);
  return owner ? { folder: owner, guessed: false } : { folder: folders[0], guessed: folders.length > 1 };
}

/** Never overwrite: redpen.svg, then redpen-2.svg, redpen-3.svg, ... */
export async function availableExportName(exists: (name: string) => Promise<boolean>, base = "redpen", extension = "svg", limit = 999): Promise<string> {
  for (let index = 1; index <= limit; index++) {
    const name = index === 1 ? `${base}.${extension}` : `${base}-${index}.${extension}`;
    if (!await exists(name)) return name;
  }
  throw new Error(`Too many ${base}-N.${extension} files in this folder. Delete old exports and try again.`);
}
