/** Report the changed marks a rebuild with no usable index leaves on files an increment check selects. */
import type { ProjectionIndex } from "./index-schema.js";
import { projectionProcessState, type ProjectionRootState } from "./process-state.js";
import { selectProjectedMarkdown } from "./selection.js";

/**
 * Name the Markdown files a rebuild marked changed that `arc selection --changed` would list, and the save that clears
 * them. `arc save` clears them itself, so it reports nothing.
 * @param paths - The paths this pass rebuilt; every indexed path when the whole index was rebuilt.
 */
export function reportRebuildMarks(root: ProjectionRootState, index: ProjectionIndex, paths?: readonly string[]): void {
  if (projectionProcessState().command?.mode === "save") return;
  const entries = paths === undefined ? index.entries : Object.fromEntries(paths.flatMap(path => {
    const entry = index.entries[path];
    return entry === undefined ? [] : [[path, entry] as const];
  }));
  const marked = selectProjectedMarkdown(entries, root.identity, { changed: true })
    .filter(path => root.blockedByLink(path) === null).length;
  if (marked === 0) return;
  root.context.report?.({ path: root.checkout, copy: null, mark: {
    reason: `The projection index was rebuilt with none usable, so ${marked} Markdown ${marked === 1 ? "file is" : "files are"} `
      + "marked changed until the next arc save: a rebuild cannot tell which files this checkout changed since then.",
    remedy: { text: "Run arc save before the next increment check, so its Markdown checks select only later edits. Edits "
      + "made since the last save leave that selection too; lint any of them by path." } } });
}
