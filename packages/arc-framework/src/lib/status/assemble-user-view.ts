/**
 * seam-binding assembly for the `STATUS.USER` (in-flight-mine) view — the single
 * place that closes {@link runStatusUserView}'s injected reads over the real git
 * executor and filesystem.
 *
 * two callers share this assembly so the rendered view never forks:
 *
 * - the `arc status --user` handler, which prints the result to the terminal.
 * - the lifecycle executor's `reconcile-status-user` side-effect, which renders
 *   in local-only mode and writes the result to `STATUS.USER.md` on a location
 *   move.
 *
 * the assembly binds two reads: the last-rendered cache (the degrade target
 * when the remote is unreachable) and the local ready-mine slice. the ready
 * slice reads the filesystem directly through {@link loadReadyMineSlice}; the
 * in-flight half comes entirely from the oracle, including local worktree branches.
 *
 * @module
 */

import { dirname } from "node:path";

import type { GitExec } from "../git/exec.js";
import { IDENTITY_STATUS_FILENAME, resolveUserSurfaceResolver } from "../user-surfaces.js";
import { SlugSchema } from "../kernel/index.js";

import { loadReadyMineSlice } from "./ready-mine-source.js";
import { runStatusUserView, type StatusUserViewResult } from "./user-view.js";

/** ambient inputs the assembly closes the view's reads over */
export interface AssembleStatusUserViewDeps {
  /** repository root containing `.arc/` — the cache and ready-slice path base */
  cwd: string;
  /** injectable Git executor */
  exec: GitExec;
  /** resolved identity; `null` short-circuits (the view is identity-scoped) */
  identity: string | null;
  /** team mode — gates the in-flight oracle's identity filtering */
  teamMode: boolean;
  /** `--local` / `--no-fetch`: skip the network read, render from local refs */
  localOnly: boolean;
  /** configured base branch; excluded from in-flight classification */
  baseBranch?: string;
  /** slugs whose checkout lifecycle record classifies them as parked */
  parkedSlugs?: ReadonlySet<string>;
  /** read a file as UTF-8 — used for the `STATUS.USER` cache */
  readFile: (path: string) => Promise<string>;
  /** optional writer for persisting a freshly rendered STATUS.USER cache */
  writeFile?: (path: string, content: string) => Promise<void>;
  /** optional directory creator paired with {@link writeFile} */
  mkdir?: (path: string, options: { recursive: boolean }) => Promise<void>;
}

/**
 * assemble and run the `STATUS.USER` view — bind the cache and ready-mine reads,
 * then delegate to {@link runStatusUserView}
 *
 * @param deps - repository root, Git executor, identity, mode flags, and the I/O seams
 * @returns the rendered view result (rendered table, degraded cache, or status message)
 */
export async function assembleStatusUserView(
  deps: AssembleStatusUserViewDeps,
): Promise<StatusUserViewResult> {
  const {
    cwd,
    exec,
    identity,
    teamMode,
    localOnly,
    baseBranch,
    parkedSlugs,
    readFile,
    writeFile,
    mkdir,
  } = deps;

  const statusUserPath = identity === null
    ? null
    : (await resolveUserSurfaceResolver({ cwd, identity: SlugSchema.parse(identity), exec }))
      .identityGlobalPath(IDENTITY_STATUS_FILENAME);

  const view = await runStatusUserView({
    exec,
    cwd,
    identity,
    teamMode,
    localOnly,
    baseBranch,
    parkedSlugs,
    readLastRendered: () =>
      statusUserPath === null
        ? Promise.resolve(null)
        : readFile(statusUserPath).then((content) => content, () => null),
    readReadyMine: () => loadReadyMineSlice({ cwd, identity }),
  });

  if (view.source === "rendered" && statusUserPath !== null && writeFile !== undefined && mkdir !== undefined) {
    try {
      await mkdir(dirname(statusUserPath), { recursive: true });
      await writeFile(statusUserPath, view.output.endsWith("\n") ? view.output : `${view.output}\n`);
    } catch {
      // advisory cache only — a failed write must not break the already-rendered view
    }
  }

  return view;
}
