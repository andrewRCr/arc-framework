/**
 * The `archive` verb — the terminal sweep of a shipped work unit to `completed/`.
 *
 * `archive` (`Active` / `Integrating → completed`) is the irreversible terminal
 * edge. It is a `relocate-artifacts` caller whose destination is *computed*: the
 * dated/numbered `completed/{YYYY-qN}/{NN}_{name}/` path comes from an injected
 * clock (the quarter) plus a scan of that quarter (the next completion-order
 * `NN`) — pure deterministic mechanics, no longer hand-run in the workflow. The
 * edge fires the **mergeable** half of the ship through the executor — relocate
 * the artifact set, flip the meta `State` to `Shipped`, clear the `Branch` field
 * to `[none]` (logical, no git op), and reset the orientation soft fields — all of
 * which rides the ship PR. The **physical** branch/worktree teardown is deferred
 * to post-merge cleanup (the integration tail): the branch can't be reaped until
 * its PR merges, and the sweep must ride that same PR (one PR, full or partial
 * protection).
 *
 * Judgment — merge approval, archival timing — stays in the
 * `integrate-work-unit` / `archive` workflow; this verb runs only once that
 * judgment has been made. The verb stays thin: it reads the source meta to
 * resolve the branch, computes the destination, composes the relocate / branch /
 * worktree operands, and dispatches through {@link executeTransition}.
 *
 * When the archived member is the **last** of its cohort, the same sweep also
 * relocates the coordinating `cohort-<leaf>.md` into a `NNa_cohort-<leaf>`
 * closeout sidecar (see {@link sweepCohortDoc}); and when that member is nested
 * and the ship also closes out its parent cohort, the parent's `cohort-<parent>.md`
 * follows into a `NNb_cohort-<parent>` sidecar (see {@link sweepNestedParentDoc}).
 * Detection is the resolver's (`isArchivalTriggeredWithDescendants`, which counts
 * subcohort members transitively) — this verb consumes the predicate over the
 * post-move index and performs the `git mv`; it never re-derives membership.
 *
 * @module
 */

import { usesOffBranchState } from "../../store/lifecycle-write.js";
import { runStoreArchive } from "./archive-store.js";
import { archivePrUrlWarnings, PR_URL_PLACEHOLDER, resolveArchiveFinalizeFacts } from "./archive-finalize.js";
import type { PersonalVisibilityRequest } from "../../store/personal-visibility.js";
import type { StoreRefusal, Remedy } from "../../store/refusal.js";
import type { OwnerIdentity } from "../../store/identity.js";
import type { SpineRemedy } from "../../../scripts/integration/spine-refusal.js";
import { join, posix } from "node:path";

import { cohortLeaf, cohortParent, isSafeCohortPath } from "../../active/cohort-path.js";
import { parseMetaRecord } from "../../active/meta-reader.js";
import { type ParsedMetaRecord } from "../../active/meta-schema.js";
import { SlugSchema, type Slug } from "../../kernel/index.js";
import { ArchiveQuarterSchema, ArchiveSequenceSchema, resolveArcPath } from "../../layout/index.js";
import {
  computeArchiveDestination,
  type ArchiveDestination,
  type Clock,
  type CompletedIndexFs,
} from "../completed-index.js";
import { buildLifecycleIndex, type LifecycleIndex } from "../lifecycle-index.js";
import { isArchivalTriggeredWithDescendants } from "../lifecycle-membership.js";
import {
  executeTransition,
  type ExecuteTransitionContext,
  type TransitionInputs,
  type TransitionOutcome,
  type SideEffectContext,
  type SideEffectHandler,
} from "../lifecycle-executor.js";

/** The standalone-WU sentinel; carries no cohort grouping. */
const NONE_SENTINEL = "[none]";

/** The seams `runArchive` drives: the executor's transition engine plus the quarter-scan fs + clock. */
export interface ArchiveContext {
  executor: ExecuteTransitionContext;
  /** Filesystem seam for the quarter scan that computes the next archive path. */
  fs: CompletedIndexFs;
  /** Reference clock — the quarter grouping comes from `clock()`. */
  clock: Clock;
  /** request port for the archive publication notice */
  personalVisibilityRequest?: PersonalVisibilityRequest;
  /** who archives, recorded with each entry that the landing takes out of the project's order or that person's own. an archive that
   * gives none leaves the project's entries there and says so, and looks for no other order. */
  identity?: string;
}

/** The operational inputs an `archive` supplies. */
export interface ArchiveParams {
  /** Target WU name (the CLI defaults this to the current worktree's WU). */
  name: string;
  /** The exact generation a UID operand selected; the store then reads it rather than resolving `name`. */
  owner?: OwnerIdentity;
  /** The slug the command was given; when it is a former slug of `name`, admission requires it to select that unit still. */
  operand?: string;
  /**
   * The integration PR URL → meta `PR URL`. Optional: absent writes a `[none]`
   * placeholder and surfaces a backfill warning (offline / resume / pre-PR), so
   * the sweep never blocks on a URL it can't resolve.
   */
  prUrl?: string;
  /** Completion date (`YYYY-MM-DD`) → meta `Completed`; defaults to the injected clock's day. */
  completed?: string;
  /** Ephemeral next-step suggestion to surface (advisory; never persisted). */
  suggestion?: string;
  /** reject a work unit in progress whose stored record shows no merge, instead of shipping it */
  confirmLanding?: boolean;
}

/** The outcome of an `archive` attempt — a rejection, or the completed sweep. */
export type ArchiveResult =
  | { status: "rejected"; reason: string; refusal?: StoreRefusal; remedy?: SpineRemedy | Remedy; persisted?: true }
  | {
      status: "archived";
      outcome: TransitionOutcome;
      /** The relocated meta path under `completed/`. */
      metaPath: string;
      /** The computed dated/numbered destination. */
      destination: ArchiveDestination;
      /**
       * The relocated cohort-doc path when this archive shipped the cohort's last
       * member, or `null` when the WU is standalone or members remain in flight.
       */
      cohortSwept: string | null;
      /**
       * The relocated nested-parent cohort-doc path when this archive also closed
       * out the shipping member's nested parent (the `{NN}b` cascade), or `null`
       * when the member is not nested or the parent has members still in flight.
       */
      nestedParentSwept: string | null;
      /** Non-fatal advisories (e.g. the absent-`--pr-url` backfill notice). */
      warnings: string[];
      published?: string;
      /** Retry for workspace cleanup after the archived records have persisted. */
      continuation?: { kind: "user-close"; argv: ["arc", "user", "close", string]; reason: string };

    };

/**
 * Run `archive`: compute the dated destination and relocate the WU's artifact set
 * there as the **mergeable** ship — relocate + `State → Shipped` + logical
 * `Branch → [none]` + soft-reset, all riding the PR. Physical branch/worktree
 * teardown is **not** done here; it is the integration tail's post-merge cleanup.
 * Rejects when the WU is not a started (`Active` / `Integrating`) WU in `active/`,
 * or when the executor refuses the edge (the table's lookup — every
 * non-`Active`/`Integrating` source).
 *
 * @param ctx - The executor seams plus the quarter-scan fs and clock.
 * @param params - The target WU (and an optional next-step suggestion).
 * @returns A rejection or the completed sweep (with the computed destination).
 */
export async function runArchive(ctx: ArchiveContext, params: ArchiveParams): Promise<ArchiveResult> {
  if (ctx.executor.store !== undefined && usesOffBranchState(ctx.executor.store)) return runStoreArchive({ ...ctx, executor: { ...ctx.executor, store: ctx.executor.store } }, params);
  const { name, prUrl, completed, suggestion } = params;
  const { executor, fs, clock } = ctx;

  const slug = SlugSchema.safeParse(name);
  if (!slug.success) {
    return { status: "rejected",
      reason: `\`${name}\` is not a started design unit in \`active/\` — nothing to archive.` };
  }
  const sourceMetaPath = resolveArcPath({
    kind: "work-unit-artifact",
    placement: { kind: "active", scope: { kind: "project" } },
    slug: slug.data,
    artifact: "meta",
  });
  let record: ParsedMetaRecord;
  try {
    record = parseMetaRecord(await executor.indexFs.readFile(join(executor.cwd, sourceMetaPath)));
  } catch {
    return { status: "rejected",
      reason: `\`${name}\` is not a started design unit in \`active/\` — nothing to archive.` };
  }

  const destination = await computeArchiveDestination({ cwd: executor.cwd, fs, clock, name });

  const inputs: TransitionInputs = {
    toDir: destination.toDir,
    suggestion,
  };

  let closeContext: SideEffectContext | undefined;
  const close = executor.sideEffects?.["user-workspace"];
  const deferredExecutor = {
    ...executor,
    sideEffects: {
      ...executor.sideEffects,
      "user-workspace": (context: SideEffectContext) => { closeContext = context; return undefined; },
    },
  };
  const outcome = await executeTransition(deferredExecutor, { verb: "archive", slug: name, inputs });
  if (outcome.status !== "ok") return { status: "rejected", reason: outcome.message };

  const metaPath = resolveArcPath({
    kind: "work-unit-artifact",
    placement: {
      kind: "completed",
      quarter: ArchiveQuarterSchema.parse(destination.quarter),
      sequence: ArchiveSequenceSchema.parse(destination.sequence),
    },
    slug: slug.data,
    artifact: "meta",
  });

  // Write the finalize facts to the relocated meta as managed fields (the
  // structured replacement for the hand-appended post-integration prose block).
  // `--pr-url` is optional: an absent URL writes a `[none]` placeholder and warns,
  // so an offline / pre-PR / resumed ship still completes (backfill later). The
  // completion date defaults to the clock's day — archive runs pre-merge, so the
  // git merge timestamp isn't available and the ship day is the right default.
  const facts = resolveArchiveFinalizeFacts({ prUrl, completed }, clock);
  const warnings = archivePrUrlWarnings(facts.prUrl, "stage the edit with `git add` and commit it with `git commit`");
  // The finalize-write seams are core archive side effects — never silently skipped
  // (the `?.` no-op would lose the facts) and never escaping as an uncaught throw
  // (every other archive failure returns a rejection). The relocation already
  // landed, so a write failure surfaces as a rejection that names the partial state.
  if (executor.writeFinalizeFields === undefined || executor.stageMeta === undefined) {
    return { status: "rejected", reason: "`archive` finalize-write seams are not wired (internal error)." };
  }
  try {
    await executor.writeFinalizeFields(metaPath, { prUrl: facts.prUrl ?? PR_URL_PLACEHOLDER, completed: facts.completed });
    await executor.stageMeta(metaPath);
  } catch (err) {
    return {
      status: "rejected",
      reason:
        `archive relocated \`${name}\` but could not persist its finalize fields ` +
        `(${err instanceof Error ? err.message : String(err)}) — set \`PR URL\` / \`Completed\` in the archived meta.`,
    };
  }

  // The member is now under `completed/`. Rebuild the index so the cohort-sweep
  // predicate reads the post-move state, then sweep the cohort doc if this was the
  // last member to ship.
  const postIndex = await buildLifecycleIndex({ cwd: executor.cwd, fs: executor.indexFs });
  const sweepArgs = {
    cohort: record.cohort,
    quarter: destination.quarter,
    sequence: destination.sequence,
  };
  const cohortSwept = await sweepCohortDoc(executor.relocateArtifacts, postIndex, sweepArgs);
  const nestedParentSwept = await sweepNestedParentDoc(executor.relocateArtifacts, postIndex, sweepArgs);

  const continuation = await finishArchiveWorkspace(close, closeContext, name, warnings);
  return { status: "archived", outcome, metaPath, destination, cohortSwept, nestedParentSwept, warnings,
    ...(continuation === undefined ? {} : { continuation }) };

}

async function finishArchiveWorkspace(
  close: SideEffectHandler | undefined,
  context: SideEffectContext | undefined,
  name: string,
  warnings: string[],
): Promise<Extract<ArchiveResult, { status: "archived" }>["continuation"]> {
  if (close === undefined || context === undefined) return undefined;
  try {
    const advisory = await close(context);
    if (typeof advisory === "string" && advisory !== "") warnings.push(advisory);
    return undefined;
  } catch (error) {
    return { kind: "user-close", argv: ["arc", "user", "close", name], reason: String(error) };
  }
}

/** The placeholder `PR URL` written when `--pr-url` is absent — a bare sentinel, backfilled later. */

function parseCohortCoordinate(field: string): [Slug] | [Slug, Slug] | null {
  const segments = field.split("/").map((segment) => SlugSchema.safeParse(segment));
  if (segments.some((segment) => !segment.success)) return null;
  const slugs = field.split("/").map((segment) => SlugSchema.parse(segment));
  if (slugs.length === 1 && slugs[0] !== undefined) return [slugs[0]];
  if (slugs.length === 2 && slugs[0] !== undefined && slugs[1] !== undefined) return [slugs[0], slugs[1]];
  return null;
}

/**
 * Sweep a cohort's coordinating `cohort-<leaf>.md` into a `NNa_cohort-<leaf>`
 * closeout sidecar when the cohort's **last member has shipped** — the archival
 * trigger, detected by the resolver's {@link isArchivalTriggeredWithDescendants} over the
 * post-move index (never re-derived here). The sidecar shares the final member's
 * completion-order number (`{NN}a`), keeping `completed/` chronological. A
 * standalone WU, the `[none]` sentinel, or a cohort with members still in flight
 * is a no-op.
 *
 * The move reuses the `relocate-artifacts` git-mv primitive with the cohort leaf
 * as the match key, so only `cohort-<leaf>.md` in the grouping dir is moved.
 *
 * @param relocate - The pre-bound `relocate-artifacts` mutator.
 * @param index - The post-move lifecycle index.
 * @param args - The archived member's cohort field and the sidecar's quarter / NN.
 * @returns The relocated cohort-doc path, or `null` when the sweep did not fire.
 */
export async function sweepCohortDoc(
  relocate: ExecuteTransitionContext["relocateArtifacts"],
  index: LifecycleIndex,
  args: { cohort: string | null; quarter: string; sequence: string },
): Promise<string | null> {
  const { cohort, quarter, sequence } = args;
  if (cohort === null) return null;
  const field = cohort.trim();
  if (field === "" || field === NONE_SENTINEL) return null;
  // Refuse to build a path from a field that could escape `backlog/planned/`
  // (`..` traversal, a leading `/`, a backslash, or a Windows drive). No-op,
  // matching the empty/sentinel skip above — never construct the path or sweep.
  if (!isSafeCohortPath(field)) return null;
  const coordinate = parseCohortCoordinate(field);
  if (coordinate === null) return null;
  // Descendants-aware so a nested parent (when the member's field IS the parent)
  // is held back until its subcohorts ship; for a leaf this is exact membership.
  if (!isArchivalTriggeredWithDescendants(index, field)) return null;

  const leaf = cohortLeaf(field);
  const fromPath = resolveArcPath({ kind: "cohort-document", placement: { kind: "planned" }, cohort: coordinate });
  const completedPath = resolveArcPath({
    kind: "cohort-document",
    placement: {
      kind: "completed",
      quarter: ArchiveQuarterSchema.parse(quarter),
      sequence: ArchiveSequenceSchema.parse(sequence),
      closeout: "leaf",
    },
    cohort: coordinate,
  });
  const { moved } = await relocate({ slug: leaf, fromDir: posix.dirname(fromPath), toDir: posix.dirname(completedPath) });
  return moved.length > 0 ? completedPath : null;
}

/**
 * Sweep a nested member's coordinating **parent** `cohort-<parent>.md` into a
 * `NNb_cohort-<parent>` closeout sidecar when archiving that member also closes
 * out its nested parent — the parent's archival trigger has fired transitively
 * (every direct and subcohort member shipped). The `{NN}b` suffix shares the
 * member's completion-order number, sorting just after the `{NN}a` leaf sidecar
 * the same archive produced (inner → outer within one `NN`).
 *
 * A no-op when the field is standalone / the `[none]` sentinel, single-segment
 * (no parent to sweep), unsafe to interpolate into a path, or when the parent
 * still has members in flight. Mirrors {@link sweepCohortDoc}'s path-safety and
 * post-move-index contract.
 *
 * @param relocate - The pre-bound `relocate-artifacts` mutator.
 * @param index - The post-move lifecycle index.
 * @param args - The archived member's cohort field and the sidecar's quarter / NN.
 * @returns The relocated parent cohort-doc path, or `null` when the sweep did not fire.
 */
export async function sweepNestedParentDoc(
  relocate: ExecuteTransitionContext["relocateArtifacts"],
  index: LifecycleIndex,
  args: { cohort: string | null; quarter: string; sequence: string },
): Promise<string | null> {
  const { cohort, quarter, sequence } = args;
  if (cohort === null) return null;
  const field = cohort.trim();
  if (field === "" || field === NONE_SENTINEL) return null;
  if (!isSafeCohortPath(field)) return null;
  const coordinate = parseCohortCoordinate(field);
  if (coordinate === null) return null;

  const parent = cohortParent(field);
  if (parent === null) return null;
  if (!isArchivalTriggeredWithDescendants(index, parent)) return null;

  const parentCoordinate: [Slug] = [SlugSchema.parse(parent)];
  const fromPath = resolveArcPath({ kind: "cohort-document", placement: { kind: "planned" }, cohort: parentCoordinate });
  const completedPath = resolveArcPath({
    kind: "cohort-document",
    placement: {
      kind: "completed",
      quarter: ArchiveQuarterSchema.parse(quarter),
      sequence: ArchiveSequenceSchema.parse(sequence),
      closeout: "parent",
    },
    cohort: parentCoordinate,
  });
  const { moved } = await relocate({ slug: parent, fromDir: posix.dirname(fromPath), toDir: posix.dirname(completedPath) });
  return moved.length > 0 ? completedPath : null;
}
