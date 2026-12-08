/** Report the changed marks a rebuild with no usable index leaves on files an increment check selects. */
import { readProjectionLinkBoundary, type ProjectionLinkBoundary } from "./discovery-links.js";
import { readProjectionIndex } from "./index-file.js";
import type { ProjectionIndex } from "./index-schema.js";
import { projectionProcessState, type ProjectionRootState } from "./process-state.js";
import { selectProjectedMarkdown } from "./selection.js";

/** Rebuilt paths a running `arc save` may still clear, held until it settles. */
const awaitingSave = new WeakMap<ProjectionRootState, Set<string>>();

/**
 * Name the Markdown files a rebuild marked changed that `arc selection --changed` would list, and the save that clears
 * them. Under `arc save`, which clears accepted marks itself, the paths wait for {@link reportRebuildMarksLeftBySave}.
 * @param paths - The paths this pass rebuilt; every indexed path when the whole index was rebuilt.
 */
export function reportRebuildMarks(root: ProjectionRootState, index: ProjectionIndex, paths?: readonly string[]): void {
  const marked = selectableMarks(root, index, paths);
  if (marked.length === 0) return;
  if (projectionProcessState().command?.mode !== "save") { report(root, marked.length); return; }
  const held = awaitingSave.get(root) ?? new Set<string>();
  for (const path of marked) held.add(path);
  awaitingSave.set(root, held);
}

/** Once a save has finished, whatever its outcome, report the rebuild marks the index on disk still holds selectable:
 * a pending file's after a successful save, or every mark a refused save left. */
export async function reportRebuildMarksLeftBySave(root: ProjectionRootState): Promise<void> {
  const held = awaitingSave.get(root);
  if (held === undefined) return;
  awaitingSave.delete(root);
  // Read as the next `arc selection --changed` will: its partitions, and links as they stand now, not at command start.
  const persisted = await readProjectionIndex(root.location, true, { groups: "non-completed", retry: true });
  if (persisted.kind !== "index") return;
  const paths = [...held];
  const left = selectableMarks(root, persisted.index, paths, await readProjectionLinkBoundary(root.checkout, paths, root.ports.linkFs));
  if (left.length > 0) report(root, left.length);
}

function selectableMarks(root: ProjectionRootState, index: ProjectionIndex, paths?: readonly string[],
  blockedByLink: ProjectionLinkBoundary = root.blockedByLink): readonly string[] {
  const entries = paths === undefined ? index.entries : Object.fromEntries(paths.flatMap(path => {
    const entry = index.entries[path];
    return entry === undefined ? [] : [[path, entry] as const];
  }));
  return selectProjectedMarkdown(entries, root.identity, { changed: true }).filter(path => blockedByLink(path) === null);
}

function report(root: ProjectionRootState, marked: number): void {
  root.context.report?.({ path: root.checkout, copy: null, mark: {
    reason: `The projection index was rebuilt with none usable, so ${marked} Markdown ${marked === 1 ? "file is" : "files are"} `
      + "marked changed until the next arc save: a rebuild cannot tell which files this checkout changed since then.",
    remedy: { text: "Run arc save before the next increment check, so its Markdown checks select only later edits. Edits "
      + "made since the last save leave that selection too; lint any of them by path." } } });
}
