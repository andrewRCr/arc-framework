/**
 * `arc start` command logic — the state dispatcher plus the per-arm no-throw cores.
 *
 * {@link resolveStartDispatch} routes a named work unit to its arm on resolved
 * lifecycle state; {@link runCreateNew}, {@link runGraduate}, and
 * {@link runColdStart} are the per-arm cores (resume reuses the shipped `resume`
 * verb).
 *
 * {@link runCreateNew} is the explicit create-new path: it cuts an isolated
 * worktree on a new `plan/<name>` branch via the `reconcile-work-unit-worktree.spawn` leg
 * (ARC mints it, so the ownership marker lands), then scaffolds the Planning meta
 * + SESSION-NOTES. It is what the `arc-session` skill reaches for when starting
 * fresh work.
 *
 * {@link runColdStart} is the in-place (`--here`) override: scaffold a Planning
 * meta + SESSION-NOTES into the worktree the session is already in — one ARC did
 * not create (a tool-spawned or manual `git worktree add` checkout). It derives
 * the WU name, refuses to scaffold onto a protected base or to clobber a worktree
 * that already holds an active work unit, classifies the optional spec input, and
 * delegates the writes to {@link scaffoldIntoWorktree} with `createdByArc: false`
 * (advisory marker — ARC did not create this worktree).
 *
 * The handler resolves the ambient context (cwd, branch, identity), dispatches to
 * the mode, and reports.
 *
 * @module
 */

import { createStore } from "../lib/store/create.js";
import { createDefaultStorePorts } from "../lib/store/default-store-ports.js";
import { createProjectionRemovalSlots } from "../lib/store/projection/removal-slots.js";
import { materializeSpawnedProjection } from "../lib/store/projection/spawn-materialization.js";
import type { StoreRefusal } from "../lib/store/refusal.js";
import { runStoreColdStart } from "./start-cold-store.js";
import { basename, join } from "node:path";
import { usesOffBranchState } from "../lib/store/lifecycle-write.js";
import { IncompleteWorktreePreparationError, describeWorktreePreparationFailure } from "../lib/work-unit/incomplete-worktree-preparation.js";
import { removeDisposableSpawn, type SpawnedCheckoutCoordinate } from "../lib/work-unit/spawned-worktree-claim.js";
import type { LifecycleRollbackRecovery } from "../lib/work-unit/store-transition-types.js";
import { runStoreGraduate } from "./start-store.js";
import { nodeEditorDocumentsFs, writeEditorDocumentsOrThrow } from "../lib/schema-command/editor-documents.js";

import { parseSpecInput } from "../lib/active/spec-input-parser.js";
import { validateMetaFieldBlockShape, type MetaFieldName } from "../lib/active/meta-reader.js";
import {
  BEGIN_CURRENT_WORKFLOW_SENTINEL,
} from "../lib/active/current-workflow-consistency.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import { resolvePrimaryWorktreePath } from "../lib/git/worktree-roster.js";
import { describeSpawnLock, lockSpawnedCheckout, type SpawnLock } from "../lib/git/worktree-removal.js";
import { SlugSchema } from "../lib/kernel/index.js";
import { resolveArcPath } from "../lib/layout/index.js";
import { isProtectedBranch } from "../lib/release/interlock-validation.js";
import { resolveCurrentWorkUnit } from "../lib/store/current-work-unit.js";
import { workItemArtifactPath } from "../lib/store/lifecycle-storage.js";
import { branchToWorkUnitSlug } from "../lib/work-unit/work-unit-slug.js";
import {
  buildLifecycleIndex,
  type LifecycleIndex,
  type LifecycleIndexFs,
} from "../lib/work-unit/lifecycle-index.js";
import {
  resolveSlugPosition,
  resolveSlugState,
} from "../lib/work-unit/lifecycle-resolver.js";
import {
  executeTransition,
  type ExecuteTransitionContext,
  type TransitionInputs,
  type TransitionOutcome,
} from "../lib/work-unit/lifecycle-executor.js";
import {
  nodeReconcileWorkUnitWorktreeFs,
  reconcileWorkUnitWorktree,
} from "../lib/work-unit/mutators/reconcile-work-unit-worktree.js";
import {
  scaffoldIntoWorktree,
  type SpawnWorktreeContext,
} from "../lib/git/worktree-scaffold.js";
import { withProjectionFanOutHold } from "../lib/store/projection/fan-out-scheduler.js";
import { stampCreatedWorkUnitMarker } from "../lib/work-unit/created-work-unit-marker.js";
import { readWorktreeMarker } from "../lib/git/worktree-marker.js";
import type { OwnerIdentity } from "../lib/store/identity.js";
import type {
  GitGraduationTransactionResult,
} from "../lib/work-unit/git-graduation-transaction.js";
import type {
  ValidatedGraduationTransaction,
} from "../lib/work-unit/validated-graduation-transaction.js";

/**
 * The arm `start` dispatches to for a resolved lifecycle state. `create-new`
 * mints a fresh worktree, `graduate` relocates a backlog stub onto its branch,
 * `resume` re-attaches a parked shelf, and `refuse` carries a directed reason.
 * The `--here` cold start is decided before dispatch and has no arm here.
 */
export type StartArm =
  | { arm: "create-new" }
  | { arm: "graduate" }
  | { arm: "resume" }
  | { arm: "refuse"; reason: string };

/** Explicit intent that can authorize creation for an otherwise-absent slug. */
export interface StartDispatchOptions {
  /** Create a fresh work unit when, and only when, the slug is nonexistent. */
  create?: boolean;
}

/**
 * Resolve which `start` arm a named work unit routes to, purely from its
 * lifecycle state in the index — the foot-gun fix at the routing layer: an
 * existing stub graduates (never mis-scaffolds), an already-started or terminal
 * WU is refused with direction rather than mutated. The `--here` cold-start
 * override is handled by the caller before this runs; this routes the default
 * (spawning) path.
 *
 * @param index - The lifecycle-complete index from `buildLifecycleIndex`.
 * @param name - The work-unit name `start` was invoked with.
 * @param options - Explicit dispatch intent; creation stays disabled by default.
 * @returns The dispatch arm (with a reason on the refuse arm).
 */
export function resolveStartDispatch(
  index: LifecycleIndex,
  name: string,
  options: StartDispatchOptions = {},
): StartArm {
  const state = resolveSlugState(index, name);
  if (options.create === true && state !== "nonexistent") {
    return {
      arm: "refuse",
      reason:
        `\`${name}\` already exists on the base branch — omit \`--new\`; `
        + "its current lifecycle state determines whether `start` can act on it.",
    };
  }

  switch (state) {
    case "nonexistent":
      return options.create === true
        ? { arm: "create-new" }
        : {
            arm: "refuse",
            reason: `\`${name}\` does not exist on the base branch — pass \`--new\` to create it explicitly.`,
          };
    case "provisional":
    case "planned":
      return { arm: "graduate" };
    case "parked":
      return { arm: "resume" };
    case "planning":
      return {
        arm: "refuse",
        reason: `\`${name}\` is already started (a planning design unit on its branch) — `
          + "resume work in its worktree, not `start`.",
      };
    case "active":
      return {
        arm: "refuse",
        reason: `\`${name}\` is occupied — it is already Active. One active design unit per worktree.`,
      };
    case "integrating":
      return {
        arm: "refuse",
        reason: `\`${name}\` is in review — resume work via \`arc reopen\`, not \`start\`.`,
      };
    case "shipped":
      return {
        arm: "refuse",
        reason: `\`${name}\` has shipped — begin new work as a fresh origin-linked design unit, not \`start\`.`,
      };
  }
}

function projectActiveMetaPath(slugValue: string) {
  return resolveArcPath({
    kind: "work-unit-artifact",
    placement: { kind: "active", scope: { kind: "project" } },
    slug: SlugSchema.parse(slugValue),
    artifact: "meta",
  });
}

/** Placeholder written before the shell handler lands the start ceremony commit. */
export const START_CEREMONY_PENDING_COMMIT = "[start ceremony pending]";

/** Inputs for the start-spawn mini-handoff seed written to per-WU SESSION-NOTES. */
export interface StartSessionNotesSeedParams {
  /** Work-unit slug the spawned worktree hosts. */
  wuName: string;
  /** Branch checked out in the spawned worktree. */
  branch: string;
  /** Spawn ceremony variant that produced the worktree. */
  kind: "create-new" | "graduate";
  /** Commit anchor for freshness checks, or the pending placeholder before commit. */
  commit: string;
}

/**
 * Compose the mini-handoff seed for a just-spawned planning worktree.
 *
 * The seed uses the normal handoff fields (`Working On`, `Commit at Handoff`,
 * optional `Session Type`) so the first session in the spawned checkout can
 * resume from local notes without depending on the invoking checkout.
 *
 * @param params - Work unit, branch, ceremony kind, and freshness commit anchor.
 * @returns Complete SESSION-NOTES content with a trailing newline.
 */
export function buildStartSessionNotesSeed(params: StartSessionNotesSeedParams): string {
  const metaFile = `meta-${params.wuName}.md`;
  const action =
    params.kind === "create-new"
      ? "Created a new planning design unit with `arc start`."
      : "Graduated the backlog stub into this planning worktree with `arc start`.";
  return `# Session Notes

> _Personal context for this design unit — written at handoff, read at next session-init.
> Keep this scoped to the design unit's local resume context._

## Handoff Metadata

**Working On:** ${metaFile}

**Commit at Handoff:** \`${params.commit}\`

**Session Type:** planning

## Completed Work

- ${action}
- Branch checked out here:

    \`${params.branch}\`

- Active project pointer:

    \`${metaFile}\`

## Remaining Work Before Returning to Task List

- Resume planning from \`Current Workflow\` in the project pointer named by \`Working On\`.
- \`Next Action\` is seeded to \`${BEGIN_CURRENT_WORKFLOW_SENTINEL}\`.

## Additional Context

- Seeded at worktree spawn so the first session can resume without relying on the invoking checkout.
- User notes are identity-scoped and branch-independent; use the normal notes save/load flow at handoff.

---
`;
}

/** The fields every `graduate` shares, regardless of locus. */
interface GraduateBaseParams {
  /** Backlog-stub name to graduate (its current tier is resolved from the index). */
  name: string;
  /** The WU's resolved `Class` — the `class-resolved` guard input; an unresolved `[TBD]` is refused. */
  cls?: string;
  /**
   * Persist `cls` into the relocated meta post-transition (the `--class` path: the
   * caller supplied a resolved weight the stub's meta lacked). Off when the meta
   * already carried the value — the write would be a no-op rewrite.
   */
  writeClass?: boolean;
  /** Optional mini-handoff seed for the user workspace open side-effect. */
  sessionNotesSeed?: string;
  /** Read-only producer that closes every graduation choice before mutation. */
  prepareTransaction?: () => Promise<GitGraduationTransactionResult>;
  /** Starter identity for off-branch occupation, including --here. */
  spawningIdentity?: string;
}

/** Spawn-path `graduate` (the default) — cuts `plan/<name>` in a fresh worktree. */
export interface GraduateSourceIndex {
  /** Repository root paths in the source filesystem are relative to. */
  cwd: string;
  /** Lifecycle filesystem pinned to the branch-cut source tree. */
  fs: LifecycleIndexFs;
}

export interface GraduateSpawnParams extends GraduateBaseParams {
  /** In-place opt-out off by default — this is the spawning path. */
  inPlace?: false;
  /** Resolved `branch.base` — the base the new `plan/<name>` branch forks from. */
  baseBranch: string;
  /** Resolved `worktree.location_template` — where the spawned worktree lands. */
  locationTemplate: string;
  /** Main-worktree basename — the `{repo}` expansion. */
  repo: string;
  /** Identity graduating the WU — the worktree ownership marker. */
  spawningIdentity: string;
  /** Project-supplied post-create provisioning script, run inside the new worktree when configured. */
  postCreateScript?: string;
  /** Resolved primary checkout path; source for registered harness-dir copy. */
  primaryWorktreePath?: string;
  /** Comma-separated registered harness dirs to copy from the primary checkout. */
  registeredHarnessDirs?: string;
  /** Base-pinned lifecycle tree used for the pre-spawn source guard. */
  sourceIndex?: GraduateSourceIndex;
}

/**
 * In-place `graduate` (`--here`) — cut `plan/<name>` in the current checkout, no
 * worktree spawned. The spawn-only config (base / location template / repo /
 * identity) does not apply: the branch is born off current HEAD.
 */
export interface GraduateInPlaceParams extends GraduateBaseParams {
  /** Execute in the current worktree — no spawn. */
  inPlace: true;
}

/** Inputs for {@link runGraduate} — spawn (default) or in-place (`--here`). */
export type GraduateParams = GraduateSpawnParams | GraduateInPlaceParams;

/**
 * Build the deterministic ceremony commit message for a backlog-stub graduate.
 *
 * The subject is intentionally formulaic: graduating a stub into `active/` has no
 * remaining judgment once the command has resolved the WU name and lifecycle edge.
 * The context footer attaches to the meta ceremony artifact, which is the tracked
 * lifecycle record the transition moves.
 *
 * @param name - Work-unit slug being graduated.
 * @returns A complete hook-valid commit message with trailing newline.
 */
export function buildGraduateCeremonyCommitMessage(name: string): string {
  return `chore(arc): graduate ${name} into active\n\nContext: meta-${name}.md (activation)\n`;
}

/**
 * Build the deterministic ceremony commit message for a brand-new planning WU.
 *
 * @param name - Work-unit slug being started.
 * @returns A complete hook-valid commit message with trailing newline.
 */
export function buildCreateNewCeremonyCommitMessage(name: string): string {
  return `chore(arc): start ${name} in planning\n\nContext: meta-${name}.md (activation)\n`;
}

/** The outcome of a `graduate` attempt — a rejection, or the relocated meta path + branch. */
export type GraduateResult =
  | { status: "rejected"; reason: string; refusal?: StoreRefusal; recovery?: LifecycleRollbackRecovery;
      /** A successful linked placement retained after a later completion failure. */
      worktreePath?: string; spawnLock?: SpawnLock }
  | {
      status: "graduation-recovery-required";
      reason: string;
      residue: import("../lib/work-unit/atomic-graduation.js").GraduationRecoveryResidue;
    }
  | {
      status: "graduated";
      outcome: TransitionOutcome;
      metaPath: string;
      branch: string | null;
      /** Previous owner of a store-held backlog stub. */
      previousOwner?: string | null;
      /** Fields the post-relocate forward-reconcile backfilled; empty when the meta was complete. */
      backfilled: MetaFieldName[];
      /** The one-line "backfilled N field(s)" ceremony notice, or `null` on a no-op reconcile. */
      notice: string | null;
      /** Worktree root the graduate ceremony landed in. Present for spawn and placed-worktree paths. */
      worktreePath?: string;
      /** Notice surfaced when the spawned worktree has no post-create provisioning script configured. */
      postCreateNotice?: string;
      /** The lock a spawned worktree carries once the transition has returned; absent in place. */
      spawnLock?: SpawnLock;
    };

/**
 * Run the `graduate` arm of `start` (`init` Path A): relocate a backlog stub's
 * artifact set into `active/` and bring up its `plan/<name>` branch, dispatched
 * through {@link executeTransition} as the `start` verb. The branch comes up via
 * the `reconcile-work-unit-worktree` spawn leg in one of two placement modes: a fresh
 * worktree (default), or — under the `--here` opt-out (`inPlace`) — a `git
 * checkout -b` in the current checkout, no spawn. The `reconcile-branch` create
 * leg stays inert either way (the worktree leg owns branch birth). The executor
 * selects the provisional-vs-planned source edge from the index; the
 * `class-resolved` guard refuses a stub whose `Class` is still `[TBD]`, and the
 * `worktree-occupancy` guard refuses an in-place graduate into a checkout already
 * holding an active WU.
 *
 * @param ctx - The executor seams (the real mutators / guards are caller-bound).
 * @param params - The stub name, its resolved `Class`, and (spawn path only) the worktree-spawn config.
 * @returns A rejection (unresolved `Class`, occupied worktree, illegal source, executor failure) or the graduated meta path.
 */
export async function runGraduate(
  ctx: ExecuteTransitionContext,
  params: GraduateParams,
): Promise<GraduateResult> {
  let retainedPath: string | undefined;
  const apply = ctx.atomicGraduate;
  const protectedCtx = apply === undefined ? ctx : {
    ...ctx,
    atomicGraduate: async (transaction: ValidatedGraduationTransaction) => {
      const result = await apply(transaction);
      if (result.status === "applied" && transaction.occupation.mode === "spawned") retainedPath = result.worktreePath;
      return result;
    },
  };
  let result: GraduateResult;
  try {
    result = usesOffBranchState(ctx.store) ? await runStoreGraduate(ctx, params) : await graduateInRepo(protectedCtx, params);
  } catch (error) {
    if (retainedPath === undefined) throw error;
    result = { status: "rejected", reason: error instanceof Error ? error.message : String(error) };
  }
  if (result.status === "graduation-recovery-required") return result;
  const worktreePath = result.worktreePath ?? retainedPath;
  // A successful atomic application is beyond rollback, even when a later completion effect failed.
  if (params.inPlace === true || worktreePath === undefined) return result;
  const spawnLock = ctx.exec === undefined
    ? { kind: "failed" as const, detail: "graduation ran without a Git executor" }
    : await lockSpawnedCheckout(ctx.exec, worktreePath);
  if (result.status === "rejected") return {
    ...result, reason: `graduation partially applied at ${worktreePath}: ${result.reason}`, worktreePath, spawnLock,
  };
  if (spawnLock.kind === "failed") return {
    status: "rejected", worktreePath, spawnLock,
    reason: `checkout retained: ${describeSpawnLock(worktreePath, spawnLock) ?? spawnLock.detail}`
      + " After locking it, continue work in the retained checkout; the placement has already applied.",
  };
  return { ...result, spawnLock };
}

async function graduateInRepo(ctx: ExecuteTransitionContext, params: GraduateParams): Promise<GraduateResult> {
  const branch = `plan/${params.name}`;
  const preflight = await preflightGraduate(
    ctx,
    params.name,
    params.cls ?? "",
    params.inPlace ? undefined : params.sourceIndex,
  );
  if (preflight !== null) return { status: "rejected", reason: preflight };

  let transaction: ValidatedGraduationTransaction;
  try {
    if (params.prepareTransaction === undefined) return { status: "rejected", reason: "In-repo graduation requires its prepared Git transaction." };
    const prepared = await params.prepareTransaction();
    if (prepared.status !== "ready") {
      const detail = prepared.detail === undefined ? "" : ` ${prepared.detail}`;
      return {
        status: "rejected",
        reason: `\`start\` graduation preflight refused at \`${prepared.locus}\` (${prepared.reason}).${detail}`,
      };
    }
    transaction = prepared.transaction;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: "rejected", reason: `could not prepare graduation before mutation: ${message}` };
  }

  return runGraduateThroughExecutor(ctx, {
    ...params,
    sessionNotesSeed: params.inPlace
      ? params.sessionNotesSeed
      : params.sessionNotesSeed
        ?? buildStartSessionNotesSeed({
          wuName: params.name,
          branch,
          kind: "graduate",
          commit: START_CEREMONY_PENDING_COMMIT,
        }),
  }, branch, transaction);
}

async function preflightGraduate(
  ctx: ExecuteTransitionContext,
  name: string,
  cls: string,
  sourceIndex?: GraduateSourceIndex,
): Promise<string | null> {
  if (cls === "" || cls === "[TBD]") {
    return "`start` requires a resolved `Class` (not `[TBD]`) supplied in inputs.";
  }

  const source = sourceIndex ?? { cwd: ctx.cwd, fs: ctx.indexFs };
  const index = await buildLifecycleIndex(source);
  const position = resolveSlugPosition(index, name);
  if (
    position === null ||
    position.phase !== "Planning" ||
    (position.location !== "provisional" && position.location !== "planned")
  ) {
    const where = position === null ? "nonexistent" : `${position.phase}/${position.location}`;
    return `\`start\` can only graduate a backlog Planning stub from \`provisional\` or \`planned\` (found \`${where}\`).`;
  }

  const entry = index.get(name);
  if (entry === undefined) {
    return `could not resolve the backlog meta for \`${name}\`.`;
  }

  let content: string;
  try {
    content = await source.fs.readFile(join(source.cwd, entry.path));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return `could not validate the backlog meta for \`${name}\` before mutation: ${message}`;
  }
  const diagnostics = validateMetaFieldBlockShape(content, entry.path);
  if (diagnostics.length > 0) {
    return `\`start\` cannot graduate \`${name}\`: ${diagnostics.join(" ")}`;
  }

  return null;
}

async function runGraduateThroughExecutor(
  ctx: ExecuteTransitionContext,
  params: GraduateBaseParams,
  branch: string,
  transaction: ValidatedGraduationTransaction,
): Promise<GraduateResult> {
  const inputs: TransitionInputs = {
    graduationTransaction: transaction,
    class: params.cls,
    materializesCurrentCheckout: transaction.occupation.mode === "in-place",
    sessionNotesSeed: params.sessionNotesSeed,
  };

  const outcome = await executeTransition(ctx, { verb: "start", slug: params.name, inputs });
  if (outcome.status === "graduation-recovery-required") {
    return {
      status: "graduation-recovery-required",
      reason: outcome.message,
      residue: outcome.residue,
    };
  }
  if (outcome.status !== "ok") return { status: "rejected", reason: outcome.message };
  const metaPath = projectActiveMetaPath(params.name);
  const worktreePath = transaction.occupation.operation.worktreePath;
  const postCreateNotice = outcome.advisories.find((advisory) => advisory.includes("worktree.post_create"));
  return {
    status: "graduated",
    outcome,
    metaPath,
    branch,
    backfilled: [...transaction.reconciliation.backfilled],
    notice: transaction.reconciliation.notice,
    ...(transaction.occupation.mode === "spawned" ? { worktreePath } : {}),
    ...(postCreateNotice === undefined ? {} : { postCreateNotice }),
  };
}

/** Inputs for {@link runColdStart} — the ambient context the handler resolves. */
export interface ColdStartParams {
  /** The worktree root the session is in (contains `.arc/`). */
  worktreePath: string;
  /** The branch already checked out — becomes the meta `Branch`. */
  branch: string;
  /** Identity owning the WU — meta `Owner` and the user subdir. */
  identity: string;
  /** Explicit WU name; defaults to the branch-derived slug when omitted. */
  name?: string;
  /** Raw spec input (`--from`) — classified into `Origin` or pass-through. */
  from?: string;
}

/** A spec input the parser passed through untouched, for the caller to assess. */
export interface ColdStartPassthrough {
  kind: "document" | "description";
  value: string;
}

/** Outcome detail of a successful cold-start. */
export interface ColdStartResult {
  /** The worktree scaffolded into. */
  worktreePath: string;
  /** The branch the meta records. */
  branch: string;
  /** The resolved WU name (meta filename / H1 / user subdir). */
  wuName: string;
  /** Parsed `Origin`, when the spec input was an issue reference. */
  origin?: string;
  /** Spec input the parser left for assessment (no meta field set). */
  passthrough?: ColdStartPassthrough;
  /**
   * The protected base `plan/<name>` was auto-cut from, when the cold-start
   * landed on `branch.base` under full protection. Absent on the ordinary
   * feature-branch path. The caller surfaces it so the cut is visible.
   */
  cutFromBase?: string;
}

/** No-throw outcome — a refusal carries a reason instead of throwing. */
export type ColdStartOutcome =
  | { ok: true; value: ColdStartResult }
  | { ok: false; reason: string };

/**
 * Derive the cold-start WU name: an explicit name wins, else the branch's slug
 * (`feat/foo` → `foo`), else a prefixless branch verbatim (`foo` → `foo`).
 *
 * Returns `null` when the result is not a canonical work-unit slug, signaling
 * the caller to require an explicit name.
 *
 * @param explicit - Operator-supplied name, if any.
 * @param branch - The current branch short-name.
 * @returns The WU name, or `null` when none can be cleanly derived.
 */
export function deriveColdStartWuName(
  explicit: string | undefined,
  branch: string,
): string | null {
  const candidate = (explicit ?? branchToWorkUnitSlug(branch) ?? branch).trim();
  const parsed = SlugSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

async function coldStartOccupancyRefusal(worktreePath: string): Promise<string | null> {
  const active = await resolveCurrentWorkUnit({ cwd: worktreePath });
  if (active.status === "none") return active.warnings.length === 0 ? null : active.warnings.join("; ");
  const existing = active.status === "resolved" ? active.candidate.reference.owner.name
    : (await Promise.all(active.candidates.map(candidate => workItemArtifactPath(worktreePath, candidate.reference.owner.name, "meta",
      { kind: "active" }, candidate.record?.cohort ?? null)))).join(", ");
  const occupancy = active.status === "resolved" ? "an active design unit" : "multiple active design units";
  return `worktree already has ${occupancy} (${existing}); `
    + "resolve the existing design-unit occupancy before retrying; "
    + "cold-start is for a worktree with no ARC design unit";
}

/**
 * Scaffold a Planning meta + SESSION-NOTES into the current worktree
 * (use-existing / cold-start). Refuses, without writing, when the WU name
 * cannot be derived, the branch is the protected base under
 * `branch.protection: full`, or the worktree already holds an active work unit.
 *
 * @param ctx - I/O context and internal template directory.
 * @param params - Resolved ambient context plus optional name / spec input.
 * @returns A success outcome with the scaffold detail, or a refusal with a reason.
 */
export async function runColdStart(
  ctx: SpawnWorktreeContext,
  params: ColdStartParams,
): Promise<ColdStartOutcome> {
  const wuName = deriveColdStartWuName(params.name, params.branch);
  if (wuName === null) {
    return {
      ok: false,
      reason:
        `could not derive a clean design-unit name from branch '${params.branch}'; `
        + "pass an explicit name with arc start <slug> --new --here",
    };
  }

  if (usesOffBranchState(ctx.store)) return runStoreColdStart(ctx, params, wuName, coldStartSeed(params.from));

  // On a protected base under `branch.protection: full`, scaffolding directly
  // onto `branch.base` is disallowed — but rather than bare-refusing, cut
  // `plan/<name>` in place and scaffold onto it (the hand `git checkout -b`
  // workaround made the on-label path). `partial` (the default) protects
  // nothing. The cut is a side effect, so it is deferred until after the pure
  // refusals below — a refusal must never leave a half-cut branch.
  const { settings } = await readConfigSettings(params.worktreePath);
  const protectedBase = isProtectedBranch(settings, params.branch);

  // Guard: cold-start is for a worktree with no ARC work unit. Refuse rather
  // than clobber an existing meta — the agent's dispatch decides resume vs.
  // cold-start, and this keeps the command safe under any caller.
  const occupancyRefusal = await coldStartOccupancyRefusal(params.worktreePath);
  if (occupancyRefusal !== null) return { ok: false, reason: occupancyRefusal };

  const { origin, passthrough } = coldStartSeed(params.from);

  // Protected-base auto-cut: bring up `plan/<name>` in place, then scaffold onto
  // it. A scaffold failure below rolls this back so the worktree returns to its
  // pre-call state (no dangling branch, base re-checked-out).
  let branch = params.branch;
  let cutFromBase: string | undefined;
  if (protectedBase) {
    const planBranch = `plan/${wuName}`;
    try {
      await ctx.io.exec("git", ["switch", "-c", planBranch], { cwd: params.worktreePath });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, reason: `could not cut '${planBranch}' off protected base '${params.branch}': ${message}` };
    }
    branch = planBranch;
    cutFromBase = params.branch;
  }

  try {
    await scaffoldIntoWorktree(ctx, {
      worktreePath: params.worktreePath,
      branch,
      wuName,
      spawningIdentity: params.identity,
      createdByArc: false,
      origin,
    });
    await writeEditorDocumentsOrThrow(params.worktreePath, ctx.io.exec, nodeEditorDocumentsFs, undefined, ctx.writeEditorDocuments);
  } catch (err) {
    await rollbackColdStart(ctx, {
      worktreePath: params.worktreePath,
      wuName,
      branch,
      cutFromBase,
    });
    // Surface a scaffolding failure as a refusal so the no-throw contract holds
    // end to end (symmetric with runCreateNew's spawn guard).
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: `could not scaffold the design unit: ${message}` };
  }

  return { ok: true, value: { worktreePath: params.worktreePath, branch, wuName, origin, passthrough, cutFromBase } };
}

async function rollbackColdStart(
  ctx: SpawnWorktreeContext,
  options: {
    worktreePath: string;
    wuName: string;
    branch: string;
    cutFromBase: string | undefined;
  },
): Promise<void> {
  if (options.cutFromBase !== undefined) {
    try {
      await ctx.io.exec("git", ["switch", options.cutFromBase], { cwd: options.worktreePath });
      await ctx.io.exec("git", ["branch", "-D", options.branch], { cwd: options.worktreePath });
    } catch {
      // Best-effort rollback; the primary refusal still directs inspection.
    }
  }
  try {
    await ctx.io.exec(
      "git",
      ["clean", "-f", "--", projectActiveMetaPath(options.wuName)],
      { cwd: options.worktreePath },
    );
  } catch {
    // Best-effort rollback; the primary refusal still directs inspection.
  }
}

/** Inputs for {@link runCreateNew} — the ambient context the handler resolves. */
export interface CreateNewParams {
  /** The primary worktree root the command runs in — config source and `{repo}` source. */
  worktreePath: string;
  /** Identity creating the WU — meta `Owner`, the marker, and the user subdir. */
  identity: string;
  /** Work-unit name — required; create-new cannot derive one from a branch. */
  name?: string;
  /** Pinned base ref supplied by the dispatching handler; defaults to configured `branch.base`. */
  baseRef?: string;
}

/** Outcome detail of a successful create-new spawn. */
export interface CreateNewResult {
  /** Filesystem path of the newly spawned worktree. */
  worktreePath: string;
  /** The `plan/<name>` branch the worktree was created on. */
  branch: string | null;
  /** The resolved WU name (meta filename / H1 / user subdir). */
  wuName: string;
  /** Notice surfaced when no post-create provisioning script is configured. */
  postCreateNotice?: string;
  /** The lock the spawned worktree carries once every rollback that could remove it has passed. */
  spawnLock: SpawnLock;
}

/** No-throw outcome — a refusal carries a reason instead of throwing. */
export type CreateNewOutcome =
  | { ok: true; value: CreateNewResult }
  | { ok: false; reason: string; worktreePath?: string; spawnLock?: SpawnLock };

/**
 * Spawn an isolated worktree on a new `plan/<name>` branch for a brand-new work
 * unit, recomposed on the lifecycle bundle legs: the `reconcile-work-unit-worktree.spawn`
 * leg cuts the branch + worktree and writes the ownership marker (ARC mints this
 * one), then the `scaffold` + user-workspace legs (via {@link
 * scaffoldIntoWorktree}, `createdByArc: false` so the spawn's marker is kept) write
 * the fresh `Planning` meta and seed SESSION-NOTES. Resolves `branch.base` and
 * `worktree.location_template` from config and derives `{repo}` from the primary
 * worktree's basename.
 *
 * Refuses, without writing, when no work-unit name is supplied (create-new has
 * no branch to derive one from) or when the primary worktree path cannot be
 * resolved (no `{repo}` source). A scaffold failure after the spawn rolls the
 * partial worktree back so cleanup never misclassifies an unscaffolded checkout.
 *
 * @param ctx - I/O context and internal template directory.
 * @param params - Resolved ambient context plus the required work-unit name.
 * @returns A success outcome with the spawned worktree path + branch, or a refusal.
 */
export async function runCreateNew(
  ctx: SpawnWorktreeContext,
  params: CreateNewParams,
): Promise<CreateNewOutcome> {
  const wuName = params.name?.trim();
  if (!wuName) {
    return {
      ok: false,
      reason: "create-new requires a design-unit name (`arc start <name>`)",
    };
  }

  const { settings } = await readConfigSettings(params.worktreePath);
  const baseBranch = params.baseRef ?? settings["branch.base"];
  const locationTemplate = settings["worktree.location_template"];
  const postCreateScript = settings["worktree.post_create"];
  const registeredHarnessDirs = settings["worktree.harness_dirs"];

  const primaryWorktreePath = await resolvePrimaryWorktreePath(ctx.io.exec);
  if (primaryWorktreePath === null) {
    return {
      ok: false,
      reason: "could not resolve the primary worktree path to derive the repository name",
    };
  }
  const repo = basename(primaryWorktreePath);
  const store = ctx.store ?? createStore(createDefaultStorePorts({ checkoutRoot: params.worktreePath, exec: ctx.io.exec }));
  const offBranch = usesOffBranchState(store);
  const branch = offBranch ? null : `plan/${wuName}`;

  // Spawn leg: cut the branch + worktree and write the ARC-created marker.
  let worktreePath: string;
  let postCreateNotice: string | undefined;
  let markerGeneration: Buffer | undefined;
  let spawnCoordinate: SpawnedCheckoutCoordinate | undefined;
  try {
    const spawnResult = await reconcileWorkUnitWorktree(
      {
        exec: ctx.io.exec,
        store,
        projectionRemovalSlots: createProjectionRemovalSlots({ store, identity: params.identity }),
        locusPorts: ctx.locusPorts,
        chdir: (dir) => { process.chdir(dir); },
        fs: nodeReconcileWorkUnitWorktreeFs,
        writeEditorDocuments: ctx.writeEditorDocuments,
      },
      {
        mutation: "spawn",
        ...(offBranch ? { holder: { kind: "creation" as const, slug: wuName } } : {}),
        ...(offBranch ? { detached: true } : { branch: branch ?? undefined }),
        base: baseBranch,
        locationTemplate,
        repo,
        wuName,
        spawningIdentity: params.identity,
        postCreateScript,
        primaryWorktreePath,
        registeredHarnessDirs,
      },
    );
    if (spawnResult.mutation !== "spawn") {
      return { ok: false, reason: "could not spawn the worktree: unexpected teardown result from spawn leg" };
    }
    worktreePath = spawnResult.worktreePath;
    postCreateNotice = spawnResult.postCreateNotice;
    markerGeneration = spawnResult.markerGeneration;
    spawnCoordinate = spawnResult.spawnCoordinate;
  } catch (err) {
    const message = offBranch ? describeWorktreePreparationFailure(err, ["arc", "start", wuName, "--new"])
      : err instanceof Error ? err.message : String(err);
    return { ok: false, reason: `could not spawn the worktree: ${message}` };
  }

  return completeCreatedWorktree({ ...ctx, store }, { offBranch, worktreePath, branch, wuName, markerGeneration, spawnCoordinate },
    params.identity, postCreateNotice);
}

async function completeCreatedWorktree(ctx: SpawnWorktreeContext, spawn: {
  offBranch: boolean; worktreePath: string; branch: string | null; wuName: string; markerGeneration?: Buffer;
  spawnCoordinate?: SpawnedCheckoutCoordinate;
}, identity: string, postCreateNotice: string | undefined): Promise<CreateNewOutcome> {
  const { worktreePath, branch, wuName } = spawn;
  const prepared = await withProjectionFanOutHold(async (): Promise<CreateNewOutcome | null> => {
    let owner: OwnerIdentity | undefined;
    try {
      owner = await scaffoldIntoWorktree(ctx, { worktreePath, branch, wuName, spawningIdentity: identity, createdByArc: false,
        ...(branch === null ? {} : { sessionNotesSeed: buildStartSessionNotesSeed({
          wuName, branch, kind: "create-new", commit: START_CEREMONY_PENDING_COMMIT,
        }) }),
      });
    } catch (error) { return rejectCreateNewScaffold(ctx, spawn, error); }
    if (spawn.offBranch) {
      const refusal = await stampCreatedWorkUnitMarker({ cwd: worktreePath, name: wuName, expected: spawn.markerGeneration, owner });
      if (refusal !== null) return { ok: false, reason: refusal, worktreePath,
        spawnLock: await lockRetainedCreation(ctx, worktreePath, wuName, owner) };
    }
    return null;
  });
  if (prepared !== null) return prepared;
  await materializeSpawnedProjection(worktreePath);
  const spawnLock = await lockSpawnedCheckout(ctx.io.exec, worktreePath);
  if (spawnLock.kind === "failed") return {
    ok: false, worktreePath, spawnLock,
    reason: `checkout retained: ${describeSpawnLock(worktreePath, spawnLock) ?? spawnLock.detail}`
      + " After locking it, continue work in the retained checkout; the placement has already applied.",
  };
  return { ok: true, value: { worktreePath, branch, wuName, spawnLock,
    ...(postCreateNotice === undefined ? {} : { postCreateNotice }) } };
}

async function lockRetainedCreation(ctx: SpawnWorktreeContext, worktreePath: string, wuName: string,
  owner: OwnerIdentity | undefined): Promise<SpawnLock> {
  try {
    const current = await readWorktreeMarker(worktreePath);
    if (current.kind !== "present" || !current.marker.spawnedByArc
      || current.marker.createdFor?.kind !== "work-unit" || current.marker.createdFor.name !== wuName
      || (current.marker.createdFor.uid !== undefined && (owner?.type !== "work-item" || current.marker.createdFor.uid !== owner.uid))
      || current.marker.provisioning !== undefined || current.marker.husk !== undefined) {
      return { kind: "failed", detail: `The retained checkout's ARC-created claim for ${wuName} could not be confirmed; inspect its marker before locking.` };
    }
    return await lockSpawnedCheckout(ctx.io.exec, worktreePath);
  } catch (error) { return { kind: "failed", detail: error instanceof Error ? error.message : String(error) }; }
}

async function rejectCreateNewScaffold(ctx: SpawnWorktreeContext, spawn: {
  offBranch: boolean; worktreePath: string; branch: string | null; wuName: string; markerGeneration?: Buffer;
  spawnCoordinate?: SpawnedCheckoutCoordinate;
}, error: unknown): Promise<Extract<CreateNewOutcome, { ok: false }>> {
  let failure = error;
  let kept = "";
  if (spawn.offBranch) {
    try {
      await removeDisposableSpawn({ exec: ctx.io.exec, path: spawn.worktreePath,
        markerGeneration: spawn.markerGeneration, coordinate: spawn.spawnCoordinate });
    } catch (cleanupError) {
      failure = new IncompleteWorktreePreparationError([spawn.worktreePath], [cleanupError], error);
    }
  } else {
    const rollbackFailure = await rollbackSpawnedWorktree(ctx.io.exec, spawn.worktreePath, spawn.branch);
    if (rollbackFailure !== undefined) {
      kept = `; the new checkout at ${spawn.worktreePath} or its branch could not be removed: ${rollbackFailure}`;
    }
  }
  const message = spawn.offBranch ? describeWorktreePreparationFailure(failure, ["arc", "start", spawn.wuName, "--new"])
    : failure instanceof Error ? failure.message : String(failure);
  return { ok: false, reason: `could not scaffold the design unit: ${message}${kept}` };
}

/**
 * best-effort teardown of a spawned-but-unscaffolded worktree: force-remove the
 * worktree and delete its branch. a failure is returned rather than thrown, so it
 * is reported after the scaffold failure that led here. the user-facing teardown
 * refuses a dirty worktree; `--force` stays rollback-only, as here.
 */
async function rollbackSpawnedWorktree(
  exec: SpawnWorktreeContext["io"]["exec"],
  worktreePath: string,
  branch: string | null,
): Promise<string | undefined> {
  try {
    await exec("git", ["worktree", "remove", "--force", worktreePath]);
    if (branch !== null) await exec("git", ["branch", "-D", branch]);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function coldStartSeed(from?: string): { origin?: string; passthrough?: ColdStartPassthrough } {
  if (!from?.trim()) return {};
  const parsed = parseSpecInput(from.trim());
  if (!parsed.ok) return {};
  switch (parsed.value.kind) {
    case "issue": return { origin: parsed.value.origin };
    case "document": return { passthrough: { kind: "document", value: parsed.value.document } };
    case "description": return { passthrough: { kind: "description", value: parsed.value.description } };
  }
}
