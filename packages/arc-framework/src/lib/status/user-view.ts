/**
 * composer for `arc status --user` — the explicit in-flight-mine view request.
 *
 * fires the in-flight oracle behind a bounded network read, assembles the
 * identity's in-flight-mine slice, and renders it to a canonical-Markdown table
 * via the pure render core. an active re-render request, not a passive
 * file-open: it resolves fresh state every call.
 *
 * the view has two sources, merged into an In Flight section and a Ready section:
 *
 * - **In Flight** — the Git-derived in-flight-mine slice (your WUs in flight
 *   anywhere), including local worktree branches through the oracle's input union.
 * - **Ready** — the local ready-mine slice (your owned, unblocked planned work).
 *   it reads only local metas, so it is always available — it never degrades when
 *   the remote is unreachable.
 *
 * two offline behaviors, kept distinct:
 *
 * - **`--local` / `--no-fetch`** skips the network read and renders from the
 *   last-known local remote-tracking refs plus local worktree branches — a fast
 *   offline view the caller explicitly asked for. it cannot prune dead refs, so
 *   a lingering merged-and-deleted branch may surface; the online path prunes
 *   correctly.
 * - **Online but unreachable** degrades to the last-rendered `STATUS.USER` cache
 *   rather than rendering a half-resolved in-flight view — the file is the cache.
 *   only the in-flight half degrades this way; the structured merge of the fresh
 *   local ready slice into the cached document is the deferred file-writer's job.
 *
 * the explicit view path may persist a successful render as the local cache.
 * the full structured writer, chrome, trigger wiring, and offline cache merge
 * reuse the same render core and land later.
 *
 * @module
 */

import type { GitExec } from "../git/exec.js";
import {
  deriveInFlight,
  renderInFlightWarning,
  type PrSource,
} from "../git/in-flight-derivation.js";
import { projectTransientInFlightRead, readTransientInFlightIndexes } from "../errand/record.js";

import { buildInFlightMineSlice } from "./in-flight-mine.js";
import {
  renderStatusTable,
  STATUS_USER_COLUMNS,
  STATUS_USER_READY_COLUMNS,
  type StatusViewRow,
} from "./render.js";

/** guidance shared by user-view acquisition paths when identity is unavailable */
export const USER_VIEW_IDENTITY_MESSAGE = "Status (User) requires an identity resolved from `arc.identity` or Git `user.name`. Set one with `git config arc.identity <name>`.";

/** what produced the view output */
export type StatusUserViewSource = "rendered" | "cache" | "cache-missing" | "no-identity";

/** result of an explicit in-flight-mine view request */
export interface StatusUserViewResult {
  /** the text to print to the terminal */
  output: string;
  /** which path produced {@link output} */
  source: StatusUserViewSource;
  /** soft diagnostics emitted by the in-flight oracle */
  warnings: string[];
}

/** inputs for {@link runStatusUserView} */
export interface RunStatusUserViewOptions {
  /** injectable Git executor */
  exec: GitExec;
  /** repository checkout used to resolve repository-common candidate claims */
  cwd?: string;
  /** resolved identity; `null` short-circuits (the view is identity-scoped) */
  identity: string | null;
  /** team mode — gates oracle identity filtering */
  teamMode: boolean;
  /** `--local` / `--no-fetch`: skip the network read, render from local refs */
  localOnly: boolean;
  /** configured base branch; excluded from in-flight classification */
  baseBranch?: string;
  /** slugs whose checkout lifecycle record classifies them as parked */
  parkedSlugs?: ReadonlySet<string>;
  /** per-read network timeout in ms; defaults to the reader's bound */
  timeoutMs?: number;
  /** open-PR enrichment seam; omitted → refs-only */
  prSource?: PrSource;
  /** read the last-rendered `STATUS.USER` cache; `null` when absent */
  readLastRendered: () => Promise<string | null>;
  /**
   * resolve the local ready-mine slice (owned, unblocked planned work). network-
   * independent, so it is awaited regardless of remote reachability.
   */
  readReadyMine: () => Promise<StatusViewRow[]>;
}

/** compose the two-section user view from the resolved in-flight and ready slices */
export function composeUserView(
  identity: string,
  inFlight: readonly StatusViewRow[],
  ready: readonly StatusViewRow[],
): string {
  const inFlightBody =
    inFlight.length > 0
      ? renderStatusTable(inFlight, STATUS_USER_COLUMNS)
      : `No in-flight design units for \`${identity}\`.`;
  const readyBody =
    ready.length > 0
      ? renderStatusTable(ready, STATUS_USER_READY_COLUMNS)
      : `No ready design units for \`${identity}\`.`;
  return `## In Flight\n\n${inFlightBody}\n\n## Ready\n\n${readyBody}`;
}

/**
 * run the explicit in-flight-mine view request
 *
 * @param options - Git adapter, identity, mode flags, and the cache reader
 * @returns the rendered table, a degraded cache view, or a status message
 */
export async function runStatusUserView(
  options: RunStatusUserViewOptions,
): Promise<StatusUserViewResult> {
  const { exec, identity, teamMode, localOnly, baseBranch, parkedSlugs, timeoutMs, prSource } = options;

  if (identity === null) {
    return {
      output: USER_VIEW_IDENTITY_MESSAGE,
      source: "no-identity",
      warnings: [],
    };
  }

  // the ready slice is local and always available — resolved regardless of
  // remote reachability so the unreachable path below never has to recompute it
  const ready = await options.readReadyMine();

  const errandSlugByBranch = projectTransientInFlightRead(
    await readTransientInFlightIndexes({ exec, identity }),
  ).indexes.slugByBranch;
  const remoteResult = await deriveInFlight({
    exec,
    localOnly,
    expandLiveOnly: false,
    baseBranch,
    timeoutMs,
    identity,
    teamMode,
    errandSlugByBranch,
    parkedSlugs,
    prSource,
  });
  const warnings = remoteResult.warnings.map(renderInFlightWarning);
  // online but unreachable: the in-flight half can't be refreshed, so degrade to
  // the last-rendered cache rather than render a half-resolved view. `--local`
  // never degrades — it rendered from local refs by request.
  if (!localOnly && !remoteResult.reachable) {
    const cached = await options.readLastRendered();
    if (cached !== null) return { output: cached.trimEnd(), source: "cache", warnings };
    return {
      output: "Remote unreachable and no cached STATUS.USER view to fall back on.",
      source: "cache-missing",
      warnings,
    };
  }
  const inFlight = buildInFlightMineSlice(remoteResult.entries);
  return { output: composeUserView(identity, inFlight, ready), source: "rendered", warnings };
}
