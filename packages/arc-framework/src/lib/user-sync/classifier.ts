/** Pure sync-class classifier for user-directory paths. */

/** Sync class of a user-directory path, inferred from path structure alone. */
export type UserSyncClass = "per-wu" | "cross-wu" | "never-synced";

/**
 * Classify a user-directory path's sync class from its structure.
 *
 * Pure first-segment inference over a path relative to
 * `user/{identity}/` with POSIX `/` separators:
 *
 * - dot-prefixed first segment → `never-synced` (framework bookkeeping —
 *   `.internal/**` plus any root-level dotfile)
 * - any remaining subdir path (`<wu-name>/…`, incl. nested) → `per-wu`, keyed
 *   on the leading subdir as the work-unit name
 * - any remaining flat path → `cross-wu` — *every* flat identity-root file,
 *   not an allowlisted shape; the cross-WU merge keys on filename, the class
 *   does not
 *
 * The never-synced check precedes the flat-file rule so dotfiles at the
 * identity root resolve to never-synced rather than cross-WU.
 *
 * @param manifestPath - Path under `user/{identity}/`.
 * @returns The path's sync class; total over all input strings.
 */
export function classifyUserSyncPath(manifestPath: string): UserSyncClass {
  const firstSegment = manifestPath.split("/", 1)[0] ?? "";

  if (firstSegment.startsWith(".")) return "never-synced";

  return manifestPath.includes("/") ? "per-wu" : "cross-wu";
}
