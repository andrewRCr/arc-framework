/** Recover the cohort directory from a planned work-unit meta path. */

/** Anchors a backlog path to the `planned/` lifecycle root. */
const PLANNED_MARKER = /(?:^|\/)\.arc\/backlog\/planned\//;

/** Normalize OS path separators to POSIX. */
function toPosix(path: string): string {
  return path.replace(/\\/g, "/");
}

/**
 * Segments of a backlog path after `.arc/backlog/planned/`, or `null` when the
 * path is not under `planned/`.
 */
function segmentsUnderPlanned(path: string): string[] | null {
  const posix = toPosix(path);
  const match = PLANNED_MARKER.exec(posix);
  if (!match) return null;
  const rest = posix.slice(match.index + match[0].length);
  return rest.split("/").filter((segment) => segment.length > 0);
}

/**
 * The cohort dir-path a meta file is filed under — the segments between
 * `planned/` and the work unit's own subdir. An empty string for a standalone WU
 * (filed directly under `planned/<wu>/`); `null` when the path is not a
 * `planned/` meta at all.
 */
export function metaCohortDir(path: string): string | null {
  const segments = segmentsUnderPlanned(path);
  if (segments === null || segments.length === 0) return null;
  // Drop the filename, then the work unit's own subdir; the rest is the cohort path.
  return segments.slice(0, -1).slice(0, -1).join("/");
}
