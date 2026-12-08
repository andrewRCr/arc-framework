/**
 * The work-unit lifecycle verb handlers — the top-level CLI commands (`stub` /
 * `promote` / `demote` / `park` / `resume` / `activate` / `deactivate` /
 * `publish` / `reopen` / `abandon`).
 *
 * Each handler is a thin, consistent binding: resolve the ambient context
 * (identity, cwd, I/O), resolve *which* work unit the verb acts on through the
 * shared dispatch shape ({@link resolveVerbTargetOrReport} — explicit slug,
 * current-WU default, or the non-interactive candidate list), build the production
 * executor context, dispatch the verb's `run*` transition with its required
 * `inputs` supplied, and report the outcome. No verb fabricates a judgment value:
 * a missing required `input` (`stub`'s commitment / priority, `park`'s reason,
 * `activate`'s branch type / orientation) is a refusal, surfaced uniformly.
 *
 * The decision logic the dispatch shape rests on is the pure {@link selectVerbTarget}
 * core; this layer adds the I/O — index build, current-WU read, executor binding,
 * and the `p.log` surfaces — and the per-verb operand assembly each `run*` needs.
 *
 * @module
 */
import { createProjectionRemovalSlots } from "../lib/store/projection/removal-slots.js";
import { runTeardownForOperand } from "./teardown-operand.js";
import { quoteShellArgument } from "../lib/release/commit-message-retry.js";
import { resolveSelfTeardownMode } from "../lib/config/self-teardown-mode.js";
import { handleTeardownHuskSweep } from "./teardown-husk-sweep.js";
import type { UnboundMarkerClassification } from "../lib/locus/unbound-marker.js";
import { handleStoreAbandon } from "./abandon-store.js";
import { warnSpawnLock } from "./spawn-lock.js";


import { collaborationCommandInputRegistrations, handleStoreResume } from "./lifecycle-collaboration.js";
export { handlePause, handleHandover } from "./lifecycle-collaboration.js";
import { linkedWorkBranch } from "../lib/work-unit/linked-work-branch.js";
import { ProjectIdentityError } from "../lib/store/project-identity.js";
import { taskCommandInputRegistrations } from "./task.js";
import { basename, join, posix, win32 } from "node:path";
import { lstat, mkdir, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import * as p from "../lib/terminal.js";
import { z } from "zod";
import {
  declareCliOptionSite,
  declarePromptSite,
  type CommandInputDeclaration,
} from "../lib/command-input/declaration.js";
import { prompt } from "../lib/command-input/prompter.js";
import { parseMetaRecord } from "../lib/active/meta-reader.js";
import { type ParsedMetaRecord } from "../lib/active/meta-schema.js";
import { expandActiveInFlight, runActiveInFlightExpansion } from "../commands/active.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import { boundedFetch, getCurrentBranch, type GitExec } from "../lib/git/exec.js";
import { createRawGitExec, prepareGitRefVerification, readGitBlobBytes } from "../lib/io-context.js";
import {
  resolvePrimaryWorktreePath,
  resolveWorktreePathsByBranch,
  runWorktreeRoster,
} from "../lib/git/worktree-roster.js";
import { renderInFlightWarning } from "../lib/git/in-flight-derivation.js";
import { DEFAULT_NETWORK_TIMEOUT_MS } from "../lib/git/remote-ref-reader.js";
import { resolveWriteContext, type WriteContext } from "../lib/git/write-context.js";
import { buildLifecycleIndex } from "../lib/work-unit/lifecycle-index.js";
import {
  resolveComposedLifecycleIndex,
  type ComposedLifecycleIndexResult,
} from "../lib/work-unit/composed-lifecycle-index.js";
import { findIntegratingDependentAdvisories } from "../lib/work-unit/transform-coordination.js";
import type { RetirementLifecycleResult } from "../lib/work-unit/retirement-lifecycle-result.js";
import { resolveSlugState } from "../lib/work-unit/lifecycle-resolver.js";
import {
  DISPATCH_MODE,
  findVerbCandidates,
  formatVerbCandidates,
  selectVerbTarget,
  type TransitionVerb,
} from "../lib/work-unit/verbs/dispatch.js";
import { runActivate, runDeactivate } from "../lib/work-unit/verbs/activate-deactivate.js";
import {
  runDemote,
  runPromote,
  type BacklogMoveContext,
  type BacklogMoveResult,
} from "../lib/work-unit/verbs/promote-demote.js";
import { runPark, runResume, type ParkResumeFs } from "../lib/work-unit/verbs/park-resume.js";
import { runMaterialize } from "../lib/work-unit/verbs/materialize.js";
import { runStub } from "../lib/work-unit/verbs/stub.js";
import { StubCommandInputSchema } from "../lib/work-unit/verbs/stub-parameters.js";
export { StubCommandInputSchema } from "../lib/work-unit/verbs/stub-parameters.js";
import { planAbandon, runAbandon } from "../lib/work-unit/verbs/abandon.js";
import {
  createInRepoAbandonRetirementContext,
  createInRepoParkPlanningRetirementContext,
  createInRepoRenameRetirementContext,
  type InRepoDirectRetirementDeps,
} from "../lib/work-unit/direct-retirement-driver.js";
import { runRenameCommand } from "../commands/rename.js";
import { reportRenameResult } from "./lifecycle-rename-report.js";
import { runUserClose } from "../commands/user/close.js";
import {
  createInRepoParkPlanningLandingContext,
  landParkPlanningTransition,
} from "../lib/work-unit/park-planning-landing.js";
import { createInRepoTerminalTransitionRecordWriter } from "../lib/work-unit/terminal-transition-record-writer.js";
import { isGitTransitionOriginOccupied } from "../lib/work-unit/git-transition-record-enumeration.js";
import {
  resolveTransitionRecordPath,
  writeTransitionRecord,
} from "../lib/work-unit/transition-record-store.js";
import { runReopen } from "../lib/work-unit/verbs/reopen.js";
import { runArchive } from "../lib/work-unit/verbs/archive.js";
import {
  runBranchTeardown,
  type TeardownContext,
  type TeardownResult,
} from "../lib/work-unit/verbs/teardown.js";
import type { StoreRecord } from "../lib/store/read.js";
import type { OwnerIdentity } from "../lib/store/identity.js";
import type { StoreRefusal, StoreResult } from "../lib/store/refusal.js";
import { handleStoreMaterialize } from "./materialize-store.js";
import { usesOffBranchState, readWorkUnit } from "../lib/store/lifecycle-write.js";
import { readMarkedWorkUnitOwner } from "../lib/store/delivery-review-fix-input.js";
import type { Store } from "../lib/store/contract.js";
import { readLifecycleView } from "../lib/store/lifecycle-view.js";
import { checkAdvancingPause } from "../lib/store/lifecycle-pause.js";
import { resolveCurrentWorkUnit } from "../lib/store/current-work-unit.js";
import { ParsedMetaRecordSchema } from "../lib/active/meta-schema.js";
import { runSetClass } from "../lib/work-unit/verbs/set-class.js";
import { runSetStage } from "../lib/work-unit/verbs/set-stage.js";
import {
  runFinalizeStage,
} from "../lib/work-unit/verbs/finalize-stage.js";
import { runRepointDesign } from "../lib/work-unit/verbs/repoint-design.js";
import {
  findMaterializableWorkUnits,
  type MaterializableWorkUnit,
} from "../lib/session-init/materializable-work-units.js";
import { listParkedSlugs } from "../lib/work-unit/lifecycle-resolver.js";
import { createNodeTeardownSelectionReader } from "../lib/work-unit/teardown-selection.js";
import { createNodeTeardownWorktreeTransactionDriver } from "../lib/work-unit/teardown-worktree-transaction.js";
import { spineRemedy } from "../scripts/integration/spine-refusal.js";
import { CanonicalDigestSchema, PrioritySchema, SlugSchema, WorkClassSchema } from "../lib/kernel/index.js";
import {
  resolveProcessInteractionContext,
  type InteractionContext,
} from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import {
  buildExecutor,
  lifecycleFs,
  materializeActiveMetaPath,
  openDefaultStore,
  parseLifecycleCommand,
  refuse,
  refuseWithRemedy,
  refuseUnboundTarget,
  reportOutcome,
  resolveVerbBase,
  type VerbBase,
} from "./lifecycle-shared.js";
import { permitDeliveryReopen, publishCandidateWithReviewBoundary, refuseProjectIdentityFailure } from "./lifecycle-delivery-review.js";

/** Resolve this checkout's identity through the invocation's operational store. */
async function resolveCurrentWuOwner(cwd: string, store?: Store): Promise<OwnerIdentity | UnboundMarkerClassification | null> {
  const current = await resolveCurrentWorkUnit({ cwd, store });
  if (current.status === "unbound") return current.unbound;
  return current.status === "resolved" ? current.candidate.reference.owner : null;
}

async function resolveStageWorkUnit(base: VerbBase, store: Store | undefined, verb: string): Promise<OwnerIdentity | null> {
  const owner = await resolveCurrentWuOwner(base.cwd, usesOffBranchState(store) ? store : base.store);
  if (owner !== null && "exits" in owner) { refuseUnboundTarget(owner); return null; }
  if (owner === null) refuse(`\`arc ${verb}\` needs exactly one active work unit to target — none resolved in this worktree.`);
  return owner;
}

/**
 * Resolve the work unit a verb acts on, or surface the candidate list and bail. The
 * shared opening every lifecycle verb handler runs first: an explicit slug resolves
 * directly; a context-defaulting verb with no slug falls back to the current
 * worktree's WU; anything unresolved prints the verb's actionable candidates
 * (non-interactively) and returns `null` after setting a non-zero exit code.
 *
 * @param verb - The dispatched verb.
 * @param slugArg - The explicit slug argument, if any.
 * @param cwd - Repository root containing `.arc/`.
 * @returns The resolved target slug, or `null` when the candidate list was surfaced.
 */
export async function resolveVerbTargetOrReport(
  verb: TransitionVerb,
  slugArg: string | undefined,
  cwd: string,
  json = false,
  store?: Store,
): Promise<string | null> {
  const needsCurrentWu = !slugArg?.trim() && DISPATCH_MODE[verb] === "context-defaulting";
  const current = needsCurrentWu ? await resolveCurrentWuOwner(cwd, store) : null;
  if (current !== null && "exits" in current) { refuseUnboundTarget(current, json); return null; }

  const target = selectVerbTarget(verb, slugArg, current?.name ?? null);
  if (target.kind === "resolved") return canonicalVerbTarget(target.slug, store, json);

  const view = usesOffBranchState(store) && store !== undefined ? await readLifecycleView(cwd, store) : undefined;
  if (view?.status === "refused") {
    refuseWithRemedy(view.refusal.condition, view.refusal.remedy, json, view.refusal);
    return null;
  }
  const index = view?.status === "ok" ? view.result.index : await buildLifecycleIndex({ cwd, fs: lifecycleFs });
  const reason = formatVerbCandidates(verb, findVerbCandidates(index, verb));
  if (json) {
    refuseWithRemedy(
      reason,
      spineRemedy(
        "Lifecycle commands require one resolvable work-unit target.",
        "Inspect the current lifecycle state, then retry with an explicit target",
        ["arc", "status", "--json"],
      ),
      true,
    );
  } else {
    p.log.error(reason);
    process.exitCode = 1;
  }
  return null;
}

/** Canonicalize former slugs while preserving unresolved create-new targets. */
async function canonicalVerbTarget(slug: string, store: Store | undefined, json: boolean): Promise<string | null> {
  if (!usesOffBranchState(store) || store === undefined) return slug;
  const read = await readWorkUnit(store, slug);
  if (read.status === "ok") return read.result.reference.owner.name;
  if (read.refusal.code === "not-found") return slug;
  refuseWithRemedy(read.refusal.condition, read.refusal.remedy, json, read.refusal);
  return null;
}

// ---------------------------------------------------------------------------
// Shared handler preamble + reporting
// ---------------------------------------------------------------------------

/** Resolve the remote-aware lifecycle truth shared by destructive transform handlers. */
async function resolveTransformComposition(
  base: VerbBase,
  settings: Awaited<ReturnType<typeof readConfigSettings>>["settings"],
): Promise<ComposedLifecycleIndexResult> {
  if (base.io.execInput === undefined) {
    throw new Error("Remote lifecycle expansion requires stdin-capable Git I/O.");
  }
  const currentBranch = await getCurrentBranch(base.io.exec);
  const expandedInFlight = await expandActiveInFlight({
    exec: base.io.exec,
    execInput: base.io.execInput,
    cwd: base.cwd,
    identity: base.identity,
    teamMode: false,
    baseBranch: settings["branch.base"],
  });
  if (expandedInFlight.candidateExpansion.status !== "complete") {
    throw new Error("Could not completely expand remote work-unit candidates.");
  }
  return await resolveComposedLifecycleIndex({
    cwd: base.cwd,
    fs: lifecycleFs,
    oracle: {
      exec: base.io.exec,
      baseBranch: settings["branch.base"],
      acquisitionPolicy: "materialized-live",
      suppliedResult: expandedInFlight,
    },
    ...(currentBranch === null ? {} : { prospective: { currentBranch } }),
  });
}

function retirementCleanupRequired(lifecycle: RetirementLifecycleResult): boolean {
  return Object.values(lifecycle.cleanup).some(
    (projection) => projection.status === "pending" || projection.status === "blocked",
  );
}

/** Bind the shared in-repository direct-transition retirement boundaries. */
function directRetirementDeps(base: VerbBase): InRepoDirectRetirementDeps {
  return {
    cwd: base.cwd,
    exec: base.io.exec,
    readBlob: (ref, path) => readGitBlobBytes(base.cwd, ref, path),
  };
}

/** Bind exclusive terminal-history creation and index staging. */
function terminalTransitionWriter(base: VerbBase): ReturnType<typeof createInRepoTerminalTransitionRecordWriter> {
  const transitionExec = createRawGitExec(base.cwd);
  return createInRepoTerminalTransitionRecordWriter({
    cwd: base.cwd,
    exec: base.io.exec,
    isOriginOccupied: (origin) => isGitTransitionOriginOccupied(transitionExec, origin),
    createRecord: (record) => writeTransitionRecord(base.cwd, record),
    removeRecord: (origin) => rm(resolveTransitionRecordPath(base.cwd, origin), { force: true }),
  });
}

/** Surface a placement-only materialize result without fabricating a lifecycle transition. */
function reportMaterializeOutcome(
  label: string,
  lines: string[],
  advisories: readonly string[],
): void {
  p.note(lines.join("\n"), label);
  for (const advisory of advisories) p.log.info(advisory);
  p.outro("Done.");
}

// ---------------------------------------------------------------------------
// Creation — `stub`
// ---------------------------------------------------------------------------

/** Options for `arc stub`. */
export interface StubOptions {
  commitment?: string;
  priority?: string;
  origin?: string;
  design?: string;
  cohort?: string;
  /** Initial resolved `Class` (`Light` | `Heavy` | `Novel`); omitted → `[TBD]`. */
  class?: string;
}

/** Schema-owned backlog tier inputs. */
export const PromoteCommandInputSchema = z.object({
  slug: SlugSchema.optional(),
  class: WorkClassSchema.optional(),
}).strict();

/** Schema-owned inverse backlog tier input. */
export const DemoteCommandInputSchema = z.object({ slug: SlugSchema.optional() }).strict();

const OptionalLifecycleTargetSchema = z.object({ slug: SlugSchema.optional() }).strict();

export const ParkCommandInputSchema = z.object({
  slug: SlugSchema.optional(),
  reason: z.string().trim().min(1).optional(),
  land: z.string().min(1).optional(),
}).strict().superRefine((value, refinement) => {
  if (value.land === undefined && value.reason === undefined) {
    refinement.addIssue({ code: "custom", path: ["reason"], message: "--reason is required unless --land is used." });
  }
});
export const ResumeCommandInputSchema = OptionalLifecycleTargetSchema.extend({ here: z.boolean().optional() });
export const MaterializeCommandInputSchema = OptionalLifecycleTargetSchema.extend({ here: z.boolean().optional() });
export const DeactivateCommandInputSchema = OptionalLifecycleTargetSchema.extend({});
export const AbandonCommandInputSchema = OptionalLifecycleTargetSchema.extend({});
export const ActivateCommandInputSchema = z.object({
  slug: SlugSchema.optional(),
  type: z.string().regex(/^[a-z][a-z0-9-]*$/u),
  task: z.string().trim().min(1).optional(),
  action: z.string().trim().min(1),
}).strict();
export const PublishCommandInputSchema = z.object({
  slug: SlugSchema.optional(),
  lastCompleted: z.string().trim().min(1).optional(),
  action: z.string().trim().min(1).optional(),
  allowAdvisories: z.boolean().optional(),
  json: z.boolean().optional(),
}).strict();
export const ReopenCommandInputSchema = OptionalLifecycleTargetSchema.extend({
  keepPr: z.boolean().optional(),
  task: z.string().trim().min(1).optional(),
});
export const ArchiveCommandInputSchema = z.object({
  slug: SlugSchema.optional(),
  prUrl: z.string().trim().min(1).optional(),
  completed: z.iso.date().optional(),
}).strict();
export const TeardownCommandInputSchema = z.object({
  name: z.union([SlugSchema, z.uuid()]).optional(),
  branch: z.string().regex(
    /^[a-z][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/u,
    "Branch must use a type/slug-safe-name shape.",
  ).optional(),
  husk: z.string().refine(
    (value) => posix.isAbsolute(value) || win32.isAbsolute(value),
    "Husk path must be absolute.",
  ).optional(),
  force: z.boolean().optional(),
  yes: z.boolean().optional(),
}).strict().superRefine((value, refinement) => {
  if (value.branch !== undefined && (value.name !== undefined || value.husk !== undefined || value.force === true)) {
    refinement.addIssue({ code: "custom", path: ["branch"], message: "--branch cannot be combined with name, --husk, or --force." });
  }
  if (value.branch === undefined && value.name === undefined && (value.husk !== undefined || value.force === true)) {
    refinement.addIssue({
      code: "custom",
      path: ["name"],
      message: "`arc teardown` requires a work-unit name when --husk or --force is supplied.",
    });
  }
});
export const SetClassCommandInputSchema = z.strictObject({ workClass: WorkClassSchema, slug: SlugSchema.optional() });
export const SetStageCommandInputSchema = z.object({
  stage: z.enum(["draft-design", "create-spec", "generate-tasks"]),
  advance: z.boolean().optional(),
}).strict();
export const FinalizeCommandInputSchema = z.object({
  firePoint: z.enum(["create-spec", "amend-design", "generate-tasks"]),
  class: WorkClassSchema.optional(),
}).strict().superRefine((value, refinement) => {
  if (value.class === undefined) {
    refinement.addIssue({ code: "custom", path: ["class"], message: "--class is required at this fire-point." });
  }
});

export const RepointDesignCommandInputSchema = z.object({
  event: z.enum(["draft-created", "spec-finalized"]),
}).strict();
export const RenameCommandInputSchema = z.object({
  slug: z.union([SlugSchema, z.uuid()]),
  newSlug: SlugSchema,
  settleMove: CanonicalDigestSchema.optional(),
  json: z.boolean().optional(),
}).strict();
const InRepoRenameCommandInputSchema = RenameCommandInputSchema.superRefine((value, refinement) => {
  if (value.slug === value.newSlug) {
    refinement.addIssue({ code: "custom", path: ["newSlug"], message: "The new slug must differ from the current one." });
  }
});

/** Registry contributions owned by lifecycle backlog commands. */
export const lifecycleCommandInputRegistrations = [
  ...taskCommandInputRegistrations,
  ...collaborationCommandInputRegistrations,
  {
    commandPath: "stub",
    schema: StubCommandInputSchema,
    schemaFields: {
      "operand.name": "name",
      "option.commitment": "commitment",
      "option.priority": "priority",
      "option.origin": "origin",
      "option.design": "design",
      "option.cohort": "cohort",
      "option.class": "class",
    },
  },

  {
    commandPath: "promote",
    schema: PromoteCommandInputSchema,
    schemaFields: { "operand.slug": "slug", "option.class": "class" },
  },
  { commandPath: "demote", schema: DemoteCommandInputSchema, schemaFields: { "operand.slug": "slug" } },
  {
    commandPath: "park",
    schema: ParkCommandInputSchema,
    schemaFields: { "operand.slug": "slug", "option.reason": "reason", "option.land": "land" },
  },
  {
    commandPath: "resume",
    schema: ResumeCommandInputSchema,
    schemaFields: { "operand.slug": "slug", "option.here": "here" },
  },
  {
    commandPath: "materialize",
    schema: MaterializeCommandInputSchema,
    schemaFields: { "operand.slug": "slug", "option.here": "here" },
  },
  {
    commandPath: "activate",
    schema: ActivateCommandInputSchema,
    schemaFields: {
      "operand.slug": "slug",
      "option.type": "type",
      "option.task": "task",
      "option.action": "action",
    },
  },
  { commandPath: "deactivate", schema: DeactivateCommandInputSchema, schemaFields: { "operand.slug": "slug" } },
  {
    commandPath: "publish",
    schema: PublishCommandInputSchema,
    schemaFields: {
      "operand.slug": "slug",
      "option.last-completed": "lastCompleted",
      "option.action": "action",
      "option.allow-advisories": "allowAdvisories",
      "option.json": "json",
    },
  },
  {
    commandPath: "reopen",
    schema: ReopenCommandInputSchema,
    schemaFields: { "operand.slug": "slug", "option.keep-pr": "keepPr", "option.task": "task" },
  },
  { commandPath: "abandon", schema: AbandonCommandInputSchema, schemaFields: { "operand.slug": "slug" } },
  {
    commandPath: "archive",
    schema: ArchiveCommandInputSchema,
    schemaFields: { "operand.slug": "slug", "option.pr-url": "prUrl", "option.completed": "completed" },
  },
  {
    commandPath: "teardown",
    schema: TeardownCommandInputSchema,
    schemaFields: {
      "operand.name": "name",
      "option.branch": "branch",
      "option.husk": "husk",
      "option.force": "force",
      "option.yes": "yes",
    },
  },
  {
    commandPath: "set-class",
    schema: SetClassCommandInputSchema,
    schemaFields: { "operand.class": "workClass", "operand.slug": "slug" },
  },
  {
    commandPath: "set-stage",
    schema: SetStageCommandInputSchema,
    schemaFields: { "operand.stage": "stage", "option.advance": "advance" },
  },
  {
    commandPath: "finalize",
    schema: FinalizeCommandInputSchema,
    schemaFields: { "operand.fire-point": "firePoint", "option.class": "class" },
  },

  {
    commandPath: "repoint-design",
    schema: RepointDesignCommandInputSchema,
    schemaFields: { "operand.event": "event" },
  },
  {
    commandPath: "rename",
    schema: RenameCommandInputSchema,
    schemaFields: { "operand.slug": "slug", "operand.new-slug": "newSlug", "option.json": "json", "option.settle-move": "settleMove" },
  },
] as const satisfies readonly CommandInputRegistration[];

/** Required commitment for a newly authored backlog stub. */
export const stubCommitmentPromptSite = declarePromptSite("prompt.stub.commitment", "select",
  { file: "handlers/lifecycle.ts", symbol: "stubCommitmentPromptSite" }, {
    acquisition: "handler-required", schemaOwnership: "none", cancellation: "stop",
    automation: { noInput: "require-explicit", flags: [], acceptedSyntax: ["--commitment <tier>"] },
    mutationBoundary: "stub handler", subprocess: "none",
  });

/** Required priority for a newly authored backlog stub. */
export const stubPriorityPromptSite = declarePromptSite("prompt.stub.priority", "select",
  { file: "handlers/lifecycle.ts", symbol: "stubPriorityPromptSite" }, {
    acquisition: "handler-required", schemaOwnership: "none", cancellation: "stop",
    automation: { noInput: "require-explicit", flags: [], acceptedSyntax: ["--priority <priority>"] },
    mutationBoundary: "stub handler", subprocess: "none",
  });

/** Resolved work class for promotion of a provisional stub. */
export const promoteClassPromptSite = declarePromptSite("prompt.promote.class", "select",
  { file: "handlers/lifecycle.ts", symbol: "promoteClassPromptSite" }, {
    acquisition: "handler-required", schemaOwnership: "none", cancellation: "stop",
    automation: { noInput: "require-explicit", flags: [], acceptedSyntax: ["--class <value>"] },
    mutationBoundary: "promote handler", subprocess: "none",
  });

/** Interaction policies owned by the lifecycle command adapters. */
export const lifecycleCommandInputPolicyDeclarations = [
  { commandPath: "teardown", aliases: [], sites: [declareCliOptionSite("yes", {
    acquisition: "protected-confirmation", schemaOwnership: "owned", schemaField: "yes", cancellation: "not-applicable",
    automation: { noInput: "require-authority", flags: ["--yes"], acceptedSyntax: [] },
    mutationBoundary: "stamped-husk sweep", subprocess: "none",
  })] },
  {
    commandPath: "rename",
    aliases: [],
    sites: [declareCliOptionSite("json", {
      acquisition: "machine-mode", schemaOwnership: "owned", schemaField: "json",
      cancellation: "not-applicable",
      automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] },
      mutationBoundary: "output selection", subprocess: "none",
    })],
  },
  {
    commandPath: "publish",
    aliases: [],
    sites: [declareCliOptionSite("json", {
      acquisition: "machine-mode", schemaOwnership: "owned", schemaField: "json",
      cancellation: "not-applicable",
      automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] },
      mutationBoundary: "output selection", subprocess: "none",
    })],
  },
  {
    commandPath: "stub",
    aliases: [],
    sites: [stubCommitmentPromptSite, stubPriorityPromptSite],
  },
  {
    commandPath: "promote",
    aliases: [],
    sites: [promoteClassPromptSite],
  },
  {
    commandPath: "abandon",
    aliases: [],
    sites: [declareCliOptionSite("yes", {
      acquisition: "protected-confirmation", schemaOwnership: "none", cancellation: "not-applicable",
      automation: { noInput: "require-authority", flags: ["--yes"], acceptedSyntax: [] },
      mutationBoundary: "abandon handler", subprocess: "none",
    })],
  },
] satisfies readonly CommandInputDeclaration[];

/**
 * `arc stub <name>` — create a new backlog work unit at a committed tier. Refuses
 * without a name, and (via `runStub`) without an explicit commitment + priority.
 */
export async function handleStub(
  name: string | undefined,
  opts: StubOptions,
  context: InteractionContext,
): Promise<void> {
  p.intro("arc stub");
  const parsedName = SlugSchema.safeParse(name?.trim());
  if (!parsedName.success) {
    refuse(parsedName.error.issues.map((issue) => issue.message).join("\n"));
    return;
  }
  const commitmentAnswer = await prompt(stubCommitmentPromptSite, context, {
    message: "Backlog commitment?", explicitAnswer: opts.commitment,
    options: [{ value: "provisional", label: "Provisional" }, { value: "planned", label: "Planned" }],
  });
  if (commitmentAnswer.kind === "cancelled") return;
  const priorityAnswer = await prompt(stubPriorityPromptSite, context, {
    message: "Priority?", explicitAnswer: opts.priority,
    options: PrioritySchema.options.map((value) => ({ value, label: value })),
  });
  if (priorityAnswer.kind === "cancelled") return;
  const missing = [
    ...(commitmentAnswer.kind === "refused" ? commitmentAnswer.acceptedSyntax : []),
    ...(priorityAnswer.kind === "refused" ? priorityAnswer.acceptedSyntax : []),
  ];
  if (missing.length > 0) {
    refuse(`Missing required input: ${missing.join(", ")}`);
    return;
  }
  const commitment = commitmentAnswer.kind === "answered" ? commitmentAnswer.value : undefined;
  const priority = priorityAnswer.kind === "answered" ? priorityAnswer.value : undefined;
  const parsed = StubCommandInputSchema.safeParse({
    name: parsedName.data, commitment, priority,
    ...(opts.origin === undefined ? {} : { origin: opts.origin }),
    ...(opts.design === undefined ? {} : { design: opts.design }),
    ...(opts.cohort === undefined ? {} : { cohort: opts.cohort }),
    ...(opts.class === undefined ? {} : { class: opts.class }),
  });
  if (!parsed.success) {
    refuse(parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n"));
    return;
  }
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const { executor } = await buildExecutor(base);
  const result = await runStub(
    { executor, fs: { mkdir: base.io.mkdir, writeFile: base.io.writeFile } },
    {
      name: parsed.data.name,
      commitment: parsed.data.commitment,
      priority: parsed.data.priority,
      owner: base.identity,
      origin: parsed.data.origin,
      design: parsed.data.design,
      cohort: parsed.data.cohort,
      cls: parsed.data.class,
    },
  );
  if (result.status === "rejected") {
    refuse(result.reason);
    return;
  }
  reportOutcome("Stubbed", [`Work unit: ${parsed.data.name}`, `Meta:      ${result.metaPath}`], result.outcome);
}

/** `arc rename <slug> <new-slug>` — atomically rename a work unit or cohort and its applicable identities. */
export async function handleRename(
  sourceSlug: string,
  targetSlug: string,
  opts: { json?: boolean; settleMove?: string } = {},
  context?: InteractionContext,
): Promise<void> {
  if (opts.json !== true) p.intro("arc rename");
  const input = parseLifecycleCommand(RenameCommandInputSchema, {
    slug: sourceSlug.trim(), newSlug: targetSlug.trim(), json: opts.json, settleMove: opts.settleMove,
  }, ["rename"], opts.json === true);
  if (input === null) return;
  const { slug: renameSource, newSlug: renameTarget } = input;
  const base = await resolveVerbBase(context, input.json === true);
  if (base === null) return;
  const { executor, settings } = await buildExecutor(base);
  if (!usesOffBranchState(executor.store) && base.io.execInput === undefined) {
    reportRenameResult(renameSource, renameTarget, { status: "rejected", reason: "remote rename expansion requires stdin-capable Git I/O" }, input.json === true);
    return;
  }
  if (input.settleMove === undefined && !usesOffBranchState(executor.store)) {
    if (parseLifecycleCommand(InRepoRenameCommandInputSchema, input, ["rename"], input.json === true) === null) return;
    if (parseLifecycleCommand(SlugSchema, renameSource, ["rename"], input.json === true) === null) return;
  }
  const io = base.io;
  const result = await runRenameCommand({
    store: executor.store,
    projectId: executor.projectId,
    locusPorts: executor.locusPorts,
    cwd: base.cwd,
    identity: base.identity,
    baseBranch: settings["branch.base"],
    io,
    retirement: createInRepoRenameRetirementContext(directRetirementDeps(base)),
    transitionWriter: terminalTransitionWriter(base),
    onPreparedAdvisories: (advisories) => {
      if (input.json !== true) for (const advisory of advisories) p.log.warn(advisory);
      return Promise.resolve();
    },
  }, { sourceSlug: renameSource, targetSlug: renameTarget, settleMove: input.settleMove });
  reportRenameResult(renameSource, renameTarget, result, input.json === true);
}

// ---------------------------------------------------------------------------
// Backlog-tier moves — `promote` / `demote`
// ---------------------------------------------------------------------------

/** Shared body for the slug-required backlog-tier moves. */
async function handleBacklogMove(
  verb: "promote" | "demote",
  slug: string | undefined,
  run: (ctx: BacklogMoveContext, params: { name: string }) => Promise<BacklogMoveResult>,
  label: string,
  context?: InteractionContext,
): Promise<void> {
  p.intro(`arc ${verb}`);
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const target = await resolveVerbTargetOrReport(verb, slug, base.cwd, false, base.store);
  if (target === null) return;

  const { executor } = await buildExecutor(base);
  const fs = { readdir: (path: string) => readdir(path), rmdir: (path: string) => rmdir(path) };
  const result = await run({ executor, fs }, { name: target });
  if (result.status === "rejected") {
    refuse(result.reason, result.refusal);
    return;
  }
  reportOutcome(label, [`Work unit: ${target}`, `Meta:      ${result.metaPath}`], result.outcome);
}

/** `arc promote <slug>` — raise a provisional stub to planned (Class ratchet enforced by `runPromote`). */
export interface PromoteOptions {
  class?: string;
}

/** `arc promote <slug>` — acquire an unresolved Class and relocate atomically. */
export async function handlePromote(
  slug: string | undefined,
  opts: PromoteOptions = {},
  context: InteractionContext,
): Promise<void> {
  p.intro("arc promote");
  const base = await resolveVerbBase(context);
  if (base === null) return;
  const target = await resolveVerbTargetOrReport("promote", slug, base.cwd, false, base.store);
  if (target === null) return;
  const { executor } = await buildExecutor(base);
  const observation = await recordedPromoteClass(base, executor, target);
  if (observation.status === "rejected") { refuse(observation.reason, observation.refusal); return; }
  const recorded = observation.workClass;
  let acquiredClass = opts.class;
  if (recorded === "TBD") {
    const answer = await prompt(promoteClassPromptSite, context, {
      message: "Resolved Class?", explicitAnswer: opts.class,
      options: WorkClassSchema.options.map((value) => ({ value, label: value })),
    });
    if (answer.kind === "cancelled") return;
    if (answer.kind === "refused") {
      refuse(`Missing required input: ${answer.acceptedSyntax.join(", ")}`);
      return;
    }
    acquiredClass = answer.value;
  }
  if (acquiredClass !== undefined && !WorkClassSchema.safeParse(acquiredClass).success) {
    refuse("--class must be Light, Heavy, or Novel.");
    return;
  }
  if (recorded !== "TBD" && acquiredClass !== undefined && acquiredClass !== recorded) {
    refuse(`--class ${acquiredClass} conflicts with recorded Class ${recorded}.`);
    return;
  }
  const fs = { readdir: (path: string) => readdir(path), rmdir: (path: string) => rmdir(path) };
  const result = await runPromote({ executor, fs }, { name: target, class: acquiredClass });
  if (result.status === "rejected") {
    refuse(result.reason, result.refusal);
    return;
  }
  reportOutcome("Promoted", [`Work unit: ${target}`, `Meta:      ${result.metaPath}`], result.outcome);
}

async function recordedPromoteClass(base: VerbBase, executor: Awaited<ReturnType<typeof buildExecutor>>["executor"], target: string)
  : Promise<{ status: "ok"; workClass: string } | { status: "rejected"; reason: string; refusal?: StoreRefusal }> {
  if (executor.store !== undefined && usesOffBranchState(executor.store)) {
    const read = await readWorkUnit(executor.store, target);
    return read.status === "refused" ? { status: "rejected", reason: read.refusal.condition, refusal: read.refusal }
      : { status: "ok", workClass: ParsedMetaRecordSchema.parse(read.result.fields).workClass ?? "TBD" };
  }
  const index = await buildLifecycleIndex({ cwd: base.cwd, fs: lifecycleFs });
  const entry = index.get(target);
  if (entry === undefined) return { status: "rejected", reason: `\`${target}\` is not a provisional stub — \`promote\` needs one to raise.` };
  return { status: "ok", workClass: parseMetaRecord(await base.io.readFile(join(base.cwd, entry.path))).workClass ?? "TBD" };
}

/** `arc demote <slug>` — lower a planned stub back to provisional. */
export function handleDemote(slug: string | undefined, context?: InteractionContext): Promise<void> {
  const input = parseLifecycleCommand(DemoteCommandInputSchema, { slug: slug?.trim() || undefined }, ["demote"]);
  return input === null
    ? Promise.resolve()
    : handleBacklogMove("demote", input.slug, runDemote, "Demoted", context);
}

// ---------------------------------------------------------------------------
// Phase moves — `activate` / `deactivate`
// ---------------------------------------------------------------------------

/** Options for `arc activate`. */
export interface ActivateOptions {
  type?: string;
  task?: string;
  action?: string;
}

/**
 * `arc activate [slug]` — raise a planning WU to Active. Refuses without the branch
 * type and orientation inputs (`--type` / `--task` / `--action`); the working branch
 * is composed `<type>/<slug>`. Discharges satisfied `Depends On` edges via the table.
 */
export async function handleActivate(
  slug: string | undefined,
  opts: ActivateOptions,
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc activate");
  const input = parseLifecycleCommand(
    ActivateCommandInputSchema,
    { slug: slug?.trim() || undefined, ...opts },
    ["activate"],
  );
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const target = await resolveVerbTargetOrReport("activate", input.slug, base.cwd, false, base.store);
  if (target === null) return;

  const { type, task, action } = input;

  const { executor, settings } = await buildExecutor(base);
  const result = await runActivate(executor, {
    name: target,
    toBranch: `${type}/${target}`,
    baseBranch: settings["branch.base"],
    nextTask: task,
    nextAction: action,
  });
  if (result.status === "rejected") {
    refuse(result.reason, result.refusal, result.remedy);
    return;
  }
  if (result.status === "reconcile-failed") {
    refuse(result.reason);
    return;
  }
  reportOutcome("Activated", [`Work unit: ${target}`, `Branch:    ${result.branch ?? `${type}/${target}`}`, ...(!usesOffBranchState(executor.store) ? [`Meta:      ${result.metaPath}`] : []),
    ...(result.removedDraft === undefined ? [] : [`Removed:   ${result.removedDraft}`]),
    ...(result.report ?? []), ...(result.remoteDelete === undefined ? [] : [result.remoteDelete.text])], result.outcome);
}

/** `arc deactivate [slug]` — undo a premature activation (Active → Planning). */
export async function handleDeactivate(slug: string | undefined, context?: InteractionContext): Promise<void> {
  p.intro("arc deactivate");
  const input = parseLifecycleCommand(
    DeactivateCommandInputSchema,
    { slug: slug?.trim() || undefined },
    ["deactivate"],
  );
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const target = await resolveVerbTargetOrReport("deactivate", input.slug, base.cwd, false, base.store);
  if (target === null) return;

  const { executor, settings } = await buildExecutor(base);
  const result = await runDeactivate(executor, { name: target, ...(usesOffBranchState(executor.store) ? { baseBranch: settings["branch.base"] } : {}) });
  if (result.status === "rejected") {
    refuse(result.reason, result.refusal, result.remedy);
    return;
  }
  reportOutcome(
    "Deactivated",
    [`Work unit: ${target}`, `Branch:    ${result.branch ?? `plan/${target}`}`, ...(!usesOffBranchState(executor.store) ? [`Meta:      ${result.metaPath}`] : []), ...(result.report ?? [])],
    result.outcome,
  );
}

// ---------------------------------------------------------------------------
// Location moves — `park` / `resume`
// ---------------------------------------------------------------------------

/** Options for `arc park`. */
export interface ParkOptions {
  reason?: string;
  /** Exact planning transition to materialize on a partial-protection base. */
  land?: string;
}

/**
 * Resolve the target WU's worktree to tear down — looked up by its meta `Branch`
 * from the worktree list, falling back to the current worktree (the common
 * park-the-current-WU case).
 */
async function resolveWuWorktreePath(base: VerbBase, slug: string): Promise<string> {
  try {
    const record = parseMetaRecord(await base.io.readFile(materializeActiveMetaPath(base.cwd, slug)));
    const branch = record.branch;
    if (branch !== null) {
      const byBranch = await resolveWorktreePathsByBranch(base.io.exec);
      const path = byBranch.get(branch);
      if (path !== undefined) return path;
    }
  } catch {
    // Fall through — the target meta may not be in active/ (the verb refuses below).
  }
  return base.cwd;
}

/** The pointer-record fs seam — `node:fs/promises` ops over `UserIOContext`'s write/mkdir. */
function parkResumeFsSeam(base: VerbBase): ParkResumeFs {
  return {
    writeFile: base.io.writeFile,
    mkdir: base.io.mkdir,
    rm: (path) => rm(path),
    readdir: (path) => readdir(path),
    rmdir: (path) => rmdir(path),
  };
}

/**
 * Resolve the park source — the WU's meta plus the worktree to tear down.
 *
 * Two arms: the meta in the *current* checkout (park@Planning from its worktree,
 * or a park@Active mistakenly run from its own worktree — the run-context guard
 * catches that); else a cross-worktree scan for the worktree holding it (the
 * park@Active run-from-base case, where the WU's `active/` lives on the preserved
 * branch, not the base tree the pointer lands in).
 */
async function resolveParkSource(
  base: VerbBase,
  slug: string,
): Promise<{ worktreePath: string; record: ParsedMetaRecord } | null> {
  try {
    const record = parseMetaRecord(await base.io.readFile(materializeActiveMetaPath(base.cwd, slug)));
    return { worktreePath: await resolveWuWorktreePath(base, slug), record };
  } catch {
    // Not in the current checkout — scan worktrees for the one holding it.
  }
  const roster = await runWorktreeRoster({
    exec: base.io.exec,
    fs: { readdir: (path) => readdir(path), readFile: base.io.readFile },
  });
  const entry = roster.entries.find(
    (e) => e.metaFilePath !== undefined && basename(e.metaFilePath) === `meta-${slug}.md`,
  );
  if (entry?.metaFilePath === undefined) return null;
  return { worktreePath: entry.worktreePath, record: parseMetaRecord(await base.io.readFile(entry.metaFilePath)) };
}

/**
 * Word the park@Active run-context refusal: park@Active renders the pointer-record
 * on the tracked branch, so it must run from a base-branch checkout — never a WU
 * branch (where the pointer would land on the wrong branch and tangle its PR).
 */
function parkRunContextRefusal(wc: WriteContext): string {
  if (wc.verdict === "refuse") {
    return wc.reason === "detached-head"
      ? "park@Active needs a base-branch checkout, but HEAD is detached — check out the base branch and retry."
      : "park@Active needs `branch.base` configured to resolve the tracked branch.";
  }
  const hop = wc.primaryWorktreePath !== null ? ` (e.g. \`cd ${wc.primaryWorktreePath}\`)` : "";
  return (
    `park@Active must run from the base branch (\`${wc.baseBranch}\`), not the WU branch ` +
    `\`${wc.currentBranch}\` — the pointer-record lands on the tracked branch while the preserved branch ` +
    `keeps its \`active/\`. Switch to a base checkout${hop} and retry.`
  );
}

/** `arc park [slug]` — shelve a started WU off the active set. Refuses without `--reason`. */
export async function handlePark(
  slug: string | undefined,
  opts: ParkOptions,
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc park");
  const base = await resolveVerbBase(context);
  if (base === null) return;
  if (usesOffBranchState(base.store)) {
    refuse("arc park is unsupported with store-backed state; use arc pause <slug> --reason <text>, or release its checkout through locus.");
    return;
  }
  const input = parseLifecycleCommand(ParkCommandInputSchema, { slug: slug?.trim() || undefined, ...opts }, ["park"]);
  if (input === null) return;

  const target = await resolveVerbTargetOrReport("park", input.slug, base.cwd, false, base.store);
  if (target === null) return;

  if (input.land !== undefined) {
    const { settings } = await buildExecutor(base);
    if (settings["branch.protection"] !== "partial") {
      refuse("`park --land` is available only when `branch.protection` is `partial`.");
      return;
    }
    const wc = await resolveWriteContext({ exec: base.io.exec, baseBranch: settings["branch.base"] });
    if (wc.verdict !== "proceed") {
      refuse("`park --land` must run from the configured base-branch checkout.");
      return;
    }
    const result = await landParkPlanningTransition(
      createInRepoParkPlanningLandingContext({
        cwd: base.cwd,
        exec: base.io.exec,
        readBlob: (ref, path) => readGitBlobBytes(base.cwd, ref, path),
        prepareRefVerification: (ref, expectedOid) => prepareGitRefVerification(base.cwd, ref, expectedOid),
        fs: {
          lstat,
          mkdir: (path) => mkdir(path),
          readFile: (path) => readFile(path),
          writeFile: (path, content, options) => writeFile(path, content, options),
          rename,
          rm: (path, options) => rm(path, options),
        },
      }),
      { name: target, commit: input.land },
    );
    if (result.status === "rejected") {
      refuse(result.reason);
      return;
    }
    p.note(
      [
        `Work unit: ${target}`,
        `Commit:    ${result.commit}`,
        `Artifacts: ${result.plannedPaths.length} staged`,
      ].join("\n"),
      "Park result landed",
    );
    p.outro("Done.");
    return;
  }

  const source = await resolveParkSource(base, target);
  if (source === null) {
    refuse(`\`${target}\` is not a started WU — nothing to park.`);
    return;
  }

  const { executor, settings } = await buildExecutor(base);

  // park@Active is cross-branch: the pointer-record must land on the tracked
  // branch while the preserved branch keeps its authoritative `active/`. Enforce a
  // base-branch run-context so the verb never renders the pointer on a WU branch.
  if (source.record.state === "Active") {
    const wc = await resolveWriteContext({ exec: base.io.exec, baseBranch: settings["branch.base"] });
    if (wc.verdict !== "proceed") {
      refuse(parkRunContextRefusal(wc));
      return;
    }
  }

  const result = await runPark(
    {
      executor,
      fs: parkResumeFsSeam(base),
      planningRetirement: createInRepoParkPlanningRetirementContext(directRetirementDeps(base)),
      removal: { exec: base.io.exec, check: createProjectionRemovalSlots({
        store: executor.store ?? openDefaultStore(base.cwd, base.io.exec), identity: base.identity,
      }).check },
    },
    {
      name: target,
      reason: input.reason,
      sourceRecord: source.record,
      worktreePath: source.worktreePath,
      currentLocus: base.cwd,
    },
  );
  if (result.status === "rejected") {
    refuse(result.reason);
    return;
  }
  const parkedLines = [`Work unit: ${target}`, `Meta:      ${result.metaPath}`];
  // park@Planning relocates the artifacts but leaves the `plan/<name>` branch +
  // worktree for an out-of-band reap (firing it in-verb would trip on the staged
  // tree / target the primary). park@Active preserves the branch and tore the
  // worktree down in-verb, so it owes no teardown.
  if (result.outcome.status === "ok" && result.outcome.from?.phase === "Planning") {
    parkedLines.push(`Teardown:  after landing — \`arc teardown ${target}\``);
  }
  reportOutcome("Parked", parkedLines, result.outcome);
}

/** Options for `arc resume`. */
export interface ResumeOptions {
  /** Re-attach in the current worktree instead of spawning a new one. */
  here?: boolean;
}

/** Options for `arc materialize`. */
export interface MaterializeOptions {
  /** Check out the remote-only WU in the current worktree instead of spawning a new one. */
  here?: boolean;
}

/**
 * `arc resume <slug>` — re-attach a parked WU's preserved branch. Spawns a fresh
 * worktree by default; `--here` re-attaches in the current checkout (no spawn).
 */
export async function handleResume(
  slug: string | undefined,
  opts: ResumeOptions = {},
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc resume");
  const input = parseLifecycleCommand(
    ResumeCommandInputSchema,
    { slug: slug?.trim() || undefined, ...opts },
    ["resume"],
  );
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;
  const bound = await buildExecutor(base);
  if (usesOffBranchState(bound.executor.store)) {
    await handleStoreResume(base, bound.executor, bound.settings["branch.base"], input.slug, { here: input.here });
    return;
  }


  const target = await resolveVerbTargetOrReport("resume", input.slug, base.cwd, false, base.store);
  if (target === null) return;

  const { executor, settings } = await buildExecutor(base);
  const composed = await resolveTransformComposition(base, settings);
  const ctx = { executor, fs: parkResumeFsSeam(base), composed };

  // In place (`--here`): no fresh worktree, so the spawn config (location
  // template / repo) isn't needed — the preserved branch is checked out here.
  if (input.here) {
    const result = await runResume(ctx, { name: target, inPlace: true });
    if (result.status === "rejected") {
      refuse(result.reason);
      return;
    }
    reportOutcome(
      "Resumed (in place)",
      [
        `Work unit: ${target}`,
        `Meta:      ${result.metaPath}`,
        ``,
        `Pointer-record removed (staged, not committed). Commit it on the tracked branch,`,
        `then continue in this checkout:  git checkout ${result.branch} && `
          + `arc wu reconcile ${target} --apply --json`,
      ],
      result.outcome,
    );
    return;
  }

  const primaryWorktreePath = await resolvePrimaryWorktreePath(base.io.exec);
  if (primaryWorktreePath === null) {
    refuse("could not resolve the primary worktree path to derive the repository name");
    return;
  }
  const result = await runResume(ctx, {
    name: target,
    locationTemplate: settings["worktree.location_template"],
    postCreateScript: settings["worktree.post_create"],
    primaryWorktreePath,
    registeredHarnessDirs: settings["worktree.harness_dirs"],
    repo: basename(primaryWorktreePath),
    spawningIdentity: base.identity,
  });
  warnSpawnLock(result.worktreePath, result.spawnLock);
  if (result.status === "rejected") {
    refuse(result.reason);
    return;
  }
  reportOutcome("Resumed", [`Work unit: ${target}`, `Meta:      ${result.metaPath}`], result.outcome);
}

function formatMaterializeCandidates(candidates: readonly MaterializableWorkUnit[]): string {
  if (candidates.length === 0) return "No remote-only work units are available to materialize.";
  return [
    "Remote-only work units available to materialize:",
    ...candidates.map((c) => `- ${c.name} (${c.branch})`),
  ].join("\n");
}

async function resolveMaterializeCandidate(
  base: VerbBase,
  settings: Awaited<ReturnType<typeof readConfigSettings>>["settings"],
  slug: string | undefined,
): Promise<(MaterializableWorkUnit & { branch: string }) | null> {
  if (base.io.execInput === undefined) {
    refuse("remote materialization discovery requires stdin-capable Git I/O");
    return null;
  }
  const target = slug?.trim();
  const parkedSlugs = listParkedSlugs(await buildLifecycleIndex({ cwd: base.cwd, fs: lifecycleFs }));
  const result = await runActiveInFlightExpansion({
    exec: base.io.exec,
    execInput: base.io.execInput,
    cwd: base.cwd,
    localOnly: false,
    baseBranch: settings["branch.base"],
    identity: base.identity,
    teamMode: settings["team.mode"] === "true",
    parkedSlugs,
  });
  for (const warning of result.warnings) {
    p.log.warn(renderInFlightWarning(warning));
  }
  if (result.candidateExpansion.status === "failed") {
    refuse("could not refresh remote materialize candidates from `origin` — retry when the remote is reachable.");
    return null;
  }
  if (result.candidateExpansion.status === "partial") {
    refuse(
      `could not materialize ${result.candidateExpansion.pendingBranchCount} remote candidate branch(es) — retry.`,
    );
    return null;
  }
  const { entries } = result;
  const { candidates: discovered } = findMaterializableWorkUnits({ entries, identity: base.identity });
  const candidates = discovered.filter((candidate): candidate is MaterializableWorkUnit & { branch: string } => candidate.branch !== undefined);
  if (!target) {
    refuse(`\`arc materialize <slug>\` requires a work-unit name.\n\n${formatMaterializeCandidates(candidates)}`);
    return null;
  }

  const matches = candidates.filter((candidate) => candidate.name === target);
  if (matches.length === 1) return matches[0] ?? null;
  if (matches.length > 1) {
    refuse(
      `\`${target}\` matches multiple remote-only branches: ${matches.map((m) => `\`${m.branch}\``).join(", ")}.`,
    );
    return null;
  }
  refuse(`\`${target}\` is not a remote-only materialize candidate.\n\n${formatMaterializeCandidates(candidates)}`);
  return null;
}

async function fetchMaterializeBranch(exec: GitExec, branch: string): Promise<void> {
  const result = await boundedFetch(
    exec,
    `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
    DEFAULT_NETWORK_TIMEOUT_MS,
  );
  if (result.outcome === "timeout") {
    throw new Error(`fetching \`${branch}\` from \`origin\` timed out after ${DEFAULT_NETWORK_TIMEOUT_MS}ms`);
  }
  if (result.outcome === "error") {
    throw result.error instanceof Error ? result.error : new Error(String(result.error));
  }
}

/**
 * `arc materialize <slug>` — pick up a remote-only in-flight WU on this machine.
 * Spawns a fresh worktree by default; `--here` checks out the fetched remote
 * branch in the current checkout under the occupancy guard.
 */
export async function handleMaterialize(
  slug: string | undefined,
  opts: MaterializeOptions = {},
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc materialize");
  const input = parseLifecycleCommand(
    MaterializeCommandInputSchema,
    { slug: slug?.trim() || undefined, ...opts },
    ["materialize"],
  );
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const { executor, settings } = await buildExecutor(base);
  if (usesOffBranchState(executor.store)) {
    await handleStoreMaterialize({ name: input.slug, here: input.here }, { ...base, executor }, settings);
    return;
  }
  const candidate = await resolveMaterializeCandidate(base, settings, input.slug);
  if (candidate === null) return;

  {
    const spinner = p.spinner();
    spinner.start(`Fetching origin/${candidate.branch}...`);
    try {
      await fetchMaterializeBranch(base.io.exec, candidate.branch);
      spinner.stop("Fetch complete.");
    } catch (err) {
      spinner.stop("Fetch failed.");
      const detail = err instanceof Error ? err.message : String(err);
      refuse(`could not fetch \`origin/${candidate.branch}\` for materialize: ${detail}`);
      return;
    }
  }

  if (input.here) {
    const spinner = p.spinner();
    spinner.start("Materializing in place...");
    const result = await runMaterialize(executor, {
      name: candidate.name,
      branch: candidate.branch,
      inPlace: true,
      ...(usesOffBranchState(executor.store) ? { spawningIdentity: base.identity } : {}),
    });
    if (result.status === "rejected") {
      spinner.stop("Materialize failed.");
      refuse(result.reason);
      return;
    }
    spinner.stop("Materialize complete.");
    reportMaterializeOutcome(
      "Materialized (in place)",
      [
        `Work unit: ${candidate.name}`,
        `Branch:    ${candidate.branch}`,
        `Worktree:  ${result.worktreePath}`,
        ``,
        `Run \`arc user pull\`, then re-run session init to resume.`,
      ],
      result.advisories,
    );
    return;
  }

  const primaryWorktreePath = await resolvePrimaryWorktreePath(base.io.exec);
  if (primaryWorktreePath === null) {
    refuse("could not resolve the primary worktree path to derive the repository name");
    return;
  }
  {
    const spinner = p.spinner();
    spinner.start("Spawning materialize worktree...");
    const result = await runMaterialize(executor, {
      name: candidate.name,
      branch: candidate.branch,
      locationTemplate: settings["worktree.location_template"],
      postCreateScript: settings["worktree.post_create"],
      primaryWorktreePath,
      registeredHarnessDirs: settings["worktree.harness_dirs"],
      repo: basename(primaryWorktreePath),
      spawningIdentity: base.identity,
    });
    if (result.status === "rejected") {
      spinner.stop("Materialize failed.");
      refuse(result.reason);
      return;
    }
    spinner.stop("Worktree ready.");
    warnSpawnLock(result.worktreePath, result.spawnLock);
    reportMaterializeOutcome(
      "Materialized",
      [
        `Work unit: ${candidate.name}`,
        `Branch:    ${candidate.branch}`,
        `Worktree:  ${result.worktreePath}`,
        ``,
        `Run \`arc user pull\` in the materialized checkout, then re-run session init to resume.`,
      ],
      result.advisories,
    );
  }
}

// ---------------------------------------------------------------------------
// Phase move (publication entry) — `publish`
// ---------------------------------------------------------------------------

/** Options for `arc publish`. */
export interface PublishOptions {
  lastCompleted?: string;
  action?: string;
  allowAdvisories?: boolean;
  json?: boolean;
}

/**
 * `arc publish [slug]` — schedule publication for an `Active` WU (Active → Integrating),
 * defaulting to the current WU. Marks publication entry, not the merge — the
 * integration-interlock owns merge approval. The orientation inputs default to what the
 * repository already states: `--action` to the publication boundary's own pointer and
 * `--last-completed` to the task list's terminal completed task. Both flags override;
 * an underivable `Last Completed` refuses rather than submitting under an invented one.
 * A non-`Active` source falls to the table's illegal-edge rejection.
 */
export async function handlePublish(
  slug: string | undefined,
  opts: PublishOptions,
  context?: InteractionContext,
): Promise<void> {
  if (opts.json !== true) p.intro("arc publish");
  const input = parseLifecycleCommand(
    PublishCommandInputSchema,
    { slug: slug?.trim() || undefined, ...opts },
    ["publish"],
    opts.json === true,
  );
  if (input === null) return;
  const base = await resolveVerbBase(context, input.json === true);
  if (base === null) return;

  const { executor } = await buildExecutor(base);
  const bound = { ...base, store: executor.store };
  const target = await resolvePublicationTarget(bound, "publish", input.slug, input.json === true);
  if (target === null) return;

  await publishCandidateWithReviewBoundary(bound, target.name, input, target.record, input.slug === undefined ? undefined : target.record?.reference);
}

// ---------------------------------------------------------------------------
// Phase move (withdrawal) — `reopen`
// ---------------------------------------------------------------------------

type PublicationTarget = { name: string; record?: StoreRecord };

/** Resolve publication through the selected work-unit identity before reading its evidence; an explicit slug binds the
 * generation this checkout's marker names, so a live namesake never displaces it. */
export async function resolvePublicationTarget(base: Pick<VerbBase, "cwd" | "store">, verb: "publish" | "reopen", slug?: string, json = false): Promise<PublicationTarget | null> {
  const store = base.store;
  if (!usesOffBranchState(store) || store === undefined) {
    const name = await resolveVerbTargetOrReport(verb, slug, base.cwd, json);
    return name === null ? null : { name };
  }
  if (slug !== undefined) {
    const marked = await readMarkedWorkUnitOwner(base.cwd, slug);
    const read = await readWorkUnit(store, slug, marked);
    return read.status === "refused" && read.refusal.code === "not-found" && marked === undefined
      ? { name: slug } : publicationRecordTarget(read, json);
  }
  const current = await resolveCurrentWorkUnit({ cwd: base.cwd, store });
  if (current.status === "unbound") { refuseUnboundTarget(current.unbound, json); return null; }
  if (current.status === "resolved") return publicationRecordTarget(await store.read({ reference: current.candidate.reference }), json);
  refuseWithRemedy(`Supply a work-unit slug; this checkout's current work unit is ${current.status}.`,
    spineRemedy("Publication requires one selected work unit", "Inspect the current work unit", ["arc", "status", "--json"]), json);
  return null;
}
function publicationRecordTarget(read: StoreResult<StoreRecord>, json: boolean): PublicationTarget | null {
  if (read.status === "ok") return { name: read.result.reference.owner.name, record: read.result };
  refuseWithRemedy(read.refusal.condition, read.refusal.remedy, json, read.refusal);
  return null;
}

/** Options for `arc reopen`. */
export interface ReopenOptions {
  keepPr?: boolean;
  task?: string;
}

/**
 * Resolve whether the target WU's PR has merged — the `pr-unmerged` guard input.
 * Reads the WU's branch from its active meta and queries live PR disposition via
 * `gh`. Returns `undefined` (unknown) when the branch is unresolved or `gh` / the
 * remote is unavailable; the `pr-unmerged` guard then refuses the reopen rather
 * than risk reopening a WU whose merge state can't be confirmed. Only a
 * positively-unmerged PR (`false`) clears the guard. Native project-identity
 * failures propagate so the handler can report their condition and remedy.
 */
async function resolvePrMerged(base: VerbBase, slug: string, executor: Awaited<ReturnType<typeof buildExecutor>>["executor"], record?: StoreRecord): Promise<boolean | undefined> {
  let branch: string | null;
  try {
    if (base.store !== undefined && usesOffBranchState(base.store)) {
      const read = record === undefined ? await readWorkUnit(base.store, slug) : { status: "ok" as const, result: record };
      if (read.status === "refused") return undefined;
      branch = await linkedWorkBranch({ exec: base.io.exec, cwd: base.cwd, projectId: executor.projectId }, read.result);
    } else branch = parseMetaRecord(await base.io.readFile(materializeActiveMetaPath(base.cwd, slug))).branch;
  } catch (error) {
    if (error instanceof ProjectIdentityError) throw error;
    return undefined;
  }
  if (branch === null) return undefined;
  try {
    const observed = await base.io.exec("gh", ["pr", "view", branch, "--json", "state"]);
    const parsed: unknown = JSON.parse(observed.stdout);
    if (typeof parsed !== "object" || parsed === null || !("state" in parsed)) return undefined;
    const state = parsed.state;
    return typeof state === "string" ? state === "MERGED" : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `arc reopen [slug]` — withdraw an `Integrating` WU back to `Active` for more work
 * (defaults to the current WU). Exact delivery composition must permit ordinary
 * withdrawal before the handler observes PR state or enters lifecycle execution.
 * A coherently bound delivery and every unavailable or incoherent composition
 * refuse there; singleton and coherent unbound delivery subjects retain the
 * existing path. The PR merge fact then resolves through `gh` (never fabricated),
 * degrading to unknown when `gh` / the remote is unavailable — which the
 * `pr-unmerged` guard refuses rather than reopen on an unverifiable merge state.
 * A positively-merged PR is likewise refused. `--keep-pr` converts the PR to a
 * draft instead of closing it.
 */
export async function handleReopen(
  slug: string | undefined,
  opts: ReopenOptions,
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc reopen");
  const input = parseLifecycleCommand(
    ReopenCommandInputSchema,
    { slug: slug?.trim() || undefined, ...opts },
    ["reopen"],
  );
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const { executor, settings } = await buildExecutor(base);
  const bound = { ...base, store: executor.store };
  const selected = await resolvePublicationTarget(bound, "reopen", input.slug);
  if (selected === null) return;
  const { name: target, record } = selected;
  if (executor.store !== undefined && usesOffBranchState(executor.store)) {
    const pause = await checkAdvancingPause(executor.store, target, record);
    if (pause.status === "rejected") { refuse(pause.reason, pause.refusal, pause.remedy); return; }
  }
  if (!await permitDeliveryReopen(bound, target, settings, record)) return;

  let prMerged: boolean | undefined;
  try { prMerged = await resolvePrMerged(bound, target, executor, record); }
  catch (error) { if (!refuseProjectIdentityFailure(error, false)) throw error; return; }
  const result = await runReopen(executor, {
    name: target,
    ...(input.slug === undefined || record === undefined ? {} : { reference: record.reference }),
    prMerged,
    withdrawMode: input.keepPr === true ? "draft" : "close",
    nextTask: input.task,
  });
  if (result.status === "rejected") {
    refuse(result.reason, result.refusal, result.remedy);
    return;
  }
  reportOutcome("Reopened", [`Work unit: ${target}`, `Meta:      ${result.metaPath}`], result.outcome);
}

// ---------------------------------------------------------------------------
// Destructive — `abandon`
// ---------------------------------------------------------------------------

/** Options for `arc abandon`. */
export interface AbandonOptions {
  yes?: boolean;
}

/**
 * `arc abandon <slug>` — destroy a pre-merge work unit, leaving no residue. The
 * judgment layer of the destructive gate: resolve the source state, print the
 * cascade/impact plan it implies, then refuse without an explicit `--yes` (the safe
 * non-TTY default — a bare `arc abandon <slug>` shows the plan and bails). An
 * illegal source (`integrating` / merged) is refused outright, printing no plan:
 * post-merge backout is a new origin-linked work unit, never a same-unit abandon.
 * Confirmation reaches the pure executor as the `confirmation` guard's `inputs` value.
 */
export async function handleAbandon(
  slug: string | undefined,
  opts: AbandonOptions,
  suppliedContext?: InteractionContext,
): Promise<void> {
  p.intro("arc abandon");
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: false,
    yes: opts.yes === true ? "authority" : "absent",
  });
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const target = await resolveVerbTargetOrReport("abandon", slug, base.cwd, false, base.store);
  if (target === null) return;

  // Resolve the source state to compose a truthful impact plan — the cascade legs
  // vary by cell (a backlog stub removes only artifacts; a started WU also tears
  // down its branch and worktree; a parked WU deletes its branch but has none).
  const { executor, settings } = await buildExecutor(base);
  if (usesOffBranchState(executor.store)) {
    await handleStoreAbandon(base, executor, target, context.confirmation === "accept", settings["branch.base"]);
    return;
  }

  const composed = await resolveTransformComposition(base, settings);
  const index = composed.index;
  const state = resolveSlugState(index, target);
  const entry = index.get(target);
  const writablePath = composed.recordsBySlug.get(target)?.writablePath;
  if (entry !== undefined && writablePath === undefined) {
    refuse(
      `Cannot abandon \`${target}\`: composed lifecycle truth does not grant current-checkout write authority.`,
    );
    return;
  }
  const branch = writablePath === undefined
    ? null
    : parseMetaRecord(await base.io.readFile(join(base.cwd, writablePath))).branch;

  const plan = planAbandon(state, branch, target);
  if (!plan.legal) {
    refuse(
      state === "nonexistent"
        ? `\`${target}\` is not a known work unit.`
        : `\`abandon\` cannot act on a \`${state}\` work unit — withdraw an unmerged \`Integrating\` WU with \`arc reopen\` first; `
          + `post-merge backout is a new origin-linked work unit.`,
    );
    return;
  }
  const coordination = findIntegratingDependentAdvisories(composed, target);

  // Present the destructive cascade before any mutation, then gate on explicit confirmation.
  p.note(
    [...plan.lines, ...coordination.map((advisory) => `Coordination: ${advisory.text}`)].join("\n"),
    `Abandon \`${target}\` — impact plan`,
  );
  if (context.confirmation !== "accept") {
    refuse(`Refusing to abandon \`${target}\` without \`--yes\` (safe default). Re-run with \`--yes\` to proceed.`);
    return;
  }

  const retirement = createInRepoAbandonRetirementContext(directRetirementDeps(base));
  const result = await runAbandon(
    {
      executor,
      fs: { readdir: (path) => readdir(path), rm: (path) => rm(path), rmdir: (path) => rmdir(path) },
      retirement,
      transitionWriter: terminalTransitionWriter(base),
      composed,
      removal: { exec: base.io.exec, check: createProjectionRemovalSlots({
        store: executor.store ?? openDefaultStore(base.cwd, base.io.exec), identity: base.identity,
      }).check },
    },
    { name: target, confirmed: true },
  );
  if (result.status === "rejected") {
    refuse(result.reason);
    return;
  }
  const abandonedLines = [`Work unit: ${target}`];
  if (retirementCleanupRequired(result.lifecycle)) {
    abandonedLines.push(`Cleanup:   after landing — \`arc teardown ${target}\``);
  }
  reportOutcome("Abandoned", abandonedLines, result.outcome);
}

// ---------------------------------------------------------------------------
// Terminal — `archive`
// ---------------------------------------------------------------------------

/** Options for `arc archive`. */
export interface ArchiveOptions {
  /** Integration PR URL → meta `PR URL`; absent writes a `[none]` placeholder + warns (backfill). */
  prUrl?: string;
  /** Completion date (`YYYY-MM-DD`) → meta `Completed`; defaults to today. */
  completed?: string;
}

/**
 * `arc archive [slug]` — sweep a shipped work unit to `completed/` (defaults to the
 * current WU). Computes the dated/numbered `completed/{YYYY-qN}/{NN}_{name}/`
 * destination and relocates the artifact set there, flipping `State → Shipped`,
 * clearing the `Branch` field, and writing the `PR URL` / `Completed` finalize facts
 * as managed fields — the mergeable ship that rides the PR. `--pr-url` is optional:
 * absent writes a `[none]` placeholder and warns (backfill). Physical
 * branch/worktree teardown is the integration tail's post-merge cleanup, not this
 * command's. Judgment — merge approval, archival timing — is the integration
 * ceremony's; this runs the deterministic sweep once that call is made.
 */
export async function handleArchive(
  slug: string | undefined,
  opts: ArchiveOptions = {},
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc archive");
  const input = parseLifecycleCommand(
    ArchiveCommandInputSchema,
    { slug: slug?.trim() || undefined, ...opts },
    ["archive"],
  );
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const target = await resolveVerbTargetOrReport("archive", input.slug, base.cwd, false, base.store);
  if (target === null) return;

  const { executor } = await buildExecutor(base);
  const result = await runArchive(
    { executor, fs: { readdir: (path) => readdir(path) }, clock: () => new Date() },
    { name: target, prUrl: input.prUrl, completed: input.completed },
  );
  if (result.status === "rejected") {
    if (result.remedy !== undefined) refuseWithRemedy(result.reason, result.remedy);
    else refuse(result.reason, result.refusal);
    return;
  }
  for (const warning of result.warnings) p.log.warn(warning);
  const lines = [`Work unit: ${target}`, `Archive:   ${result.destination.toDir}`];
  if (result.cohortSwept !== null) lines.push(`Cohort:    ${result.cohortSwept} (last member shipped)`);
  if (result.nestedParentSwept !== null) {
    lines.push(`Cohort:    ${result.nestedParentSwept} (nested parent — last member shipped)`);
  }
  if (result.continuation !== undefined) {
    p.log.warn(`Workspace close failed (${result.continuation.reason}); run \`arc user close ${target}\`.`);
  }
  reportOutcome("Archived", lines, result.outcome);
}

/** Options for `arc teardown`. */
export interface TeardownOptions {
  /** Confirm the no-argument stamped-husk sweep. */
  yes?: boolean;
  /** Reap a recordless cheap branch by exact name. */
  branch?: string;
  /** Force the un-shipped / `abandoned` mode: cleanup of a retired / parked origin (unmerged branch). */
  force?: boolean;
  /** Exact absolute detached-husk path to replay. */
  husk?: string;
}

/** Render a torn-down result's branch disposition for the report note. */
function describeBranchDeletion(result: { branchDeleted: boolean; remoteBranchDeleted: boolean }): string {
  if (!result.branchDeleted) return "(left intact)";
  return result.remoteBranchDeleted ? "(deleted locally and on the remote)" : "(deleted)";
}

type TornDownTeardownResult = Extract<TeardownResult, { status: "torn-down" }>;

function outsideHuskRemovalCommand(husk: NonNullable<TornDownTeardownResult["husk"]>): string {
  const subject = husk.subject;
  switch (subject.kind) {
    case "work-unit": return `arc teardown ${subject.uid ?? subject.name} --husk ${quoteShellArgument(husk.worktreePath)}`;
    case "branch": return `arc teardown --branch ${subject.ref}`;
    case "errand": return `arc errand close ${subject.slug}`;
  }
}

/** Render the shared branch/worktree disposition for a successful teardown. */
function reportTeardownResult(
  result: TornDownTeardownResult,
  branchLine: string,
  options: {
    leadingLines?: string[];
    tornDownTitle: string;
    huskedTitle: string;
    primaryWorktreePath: string | null;
  },
): void {
  const liveHusk = result.worktreeRemoved === null ? result.husk : null;
  const lines = [
    ...(options.leadingLines ?? []),
    `Branch:    ${branchLine}`,
    ...(liveHusk === null
      ? [`Worktree:  ${result.worktreeRemoved ?? "(none — in-place)"}`]
      : [
          `Husk:      ${liveHusk.worktreePath} (detached; physical removal deferred)`,
          `Marker:    ${liveHusk.stamped ? "stamped" : "externally managed"}`,
        ]),
    `Prune:     ${result.pruned ? "done" : "skipped"}`,
  ];
  p.note(lines.join("\n"), liveHusk === null ? options.tornDownTitle : options.huskedTitle);
  if (liveHusk?.stamped === true) {
    const command = outsideHuskRemovalCommand(liveHusk);
    p.log.info(`The folder remains at ${liveHusk.worktreePath}; never reuse this detached husk.`);
    p.log.info(`From the primary checkout${options.primaryWorktreePath === null ? "" : ` ${options.primaryWorktreePath}`}, run: ${command}`);
  }
  for (const notice of result.notices) p.log.warn(notice);
  if (result.suggestion !== null) p.log.info(result.suggestion);
  p.outro(liveHusk === null ? "Done." : "Teardown finished; the folder remains.");
}

/**
 * `arc teardown <name>` — physical cleanup (branch + worktree) of a retired work
 * unit: reap the branch, remove the linked worktree (in-place is a no-op), and
 * prune the stale tracking ref. The verb infers its evidence-backed mode:
 *
 * - default — post-merge cleanup of a `completed/` WU; gated on `completed/`
 *   arc-state + the merged-safe push-state durability check.
 * - unshipped — cleanup of a retired / parked origin whose branch is unmerged;
 *   transition-specific receipt evidence authorizes each destructive operation.
 *   `--force` is accepted as a compatibility spelling and grants no authority.
 *
 * `arc teardown --branch chore/<slug>` is the recordless cheap-branch sibling:
 * it skips the WU arc-state gate but keeps the merged-safe containment check,
 * worktree hop, and prune mechanics. It is mutually exclusive with `<name>` and
 * `--force`.
 *
 * Without an operand, preview or confirm an outside sweep of stamped husks.
 */
export async function handleTeardown(
  name: string | undefined,
  opts: TeardownOptions = {},
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc teardown");
  const input = parseLifecycleCommand(
    TeardownCommandInputSchema,
    { name: name?.trim() || undefined, ...opts },
    ["teardown"],
  );
  if (input === null) return;
  const interaction = context ?? resolveProcessInteractionContext({ noInput: false, machineReadable: false,
    yes: opts.yes === true ? "authority" : "absent" });
  const base = await resolveVerbBase(interaction);
  if (base === null) return;

  const wuName = input.name;
  const branchArg = input.branch;
  if (branchArg !== undefined && branchArg !== "") {
    if (wuName) {
      refuse("`arc teardown --branch <branch>` cannot also take a work-unit name.");
      return;
    }
    if (input.force === true) {
      refuse("`arc teardown --branch <branch>` is always merged-safe; `--force` is only for work-unit teardown.");
      return;
    }
    if (input.husk !== undefined) {
      refuse("`arc teardown --branch <branch>` cannot also select `--husk`.");
      return;
    }
  }

  const { settings } = await readConfigSettings(base.cwd);
  const baseBranch = settings["branch.base"].trim();
  if (baseBranch === "") {
    refuse("No `branch.base` configured — cannot resolve the base to reap against.");
    return;
  }

  // Default to the run locus, but let an explicit `opts.cwd` win — the worktree
  // cleanliness check targets the *linked* worktree being torn down, not the cwd
  // (unlike a transition executor, teardown operates on a worktree it isn't in).
  // The locus tracks the self-teardown hop: when teardown removes the very worktree
  // it was invoked from, `chdir` relocates the process *and* re-points this exec to
  // the primary, so the post-hop branch-delete / prune don't run against a vanished
  // cwd (the dangling-locus failure the out-of-band move exists to avoid).
  let locus = base.cwd;
  const exec: GitExec = (cmd, args, opts) => base.io.exec(cmd, args, { cwd: locus, ...opts });
  const store = base.store ?? openDefaultStore(base.cwd, exec);
  const projectionRemovalSlots = createProjectionRemovalSlots({ store, identity: base.identity });
  const readTeardownSelection = createNodeTeardownSelectionReader({ exec, identity: base.identity });
  const teardownWorktree = createNodeTeardownWorktreeTransactionDriver({ exec, identity: base.identity, cwd: base.cwd });
  const selfTeardownMode = (await resolveSelfTeardownMode({ cwd: base.cwd, exec,
    readFile: path => base.io.readFile(path), warn: message => { p.log.warn(message); } })).value;
  const operational = branchArg === undefined && usesOffBranchState(base.store) ? await buildExecutor(base) : undefined;
  const teardownContext: TeardownContext = {
    store: operational?.executor.store ?? store, projectionRemovalSlots, execInput: base.io.execInput,
    projectId: operational?.executor.projectId, locusPorts: operational?.executor.locusPorts,
    cwd: base.cwd, exec, indexFs: lifecycleFs,
    chdir: (dir) => { process.chdir(dir); locus = dir; }, readCurrentLocus: () => locus,
    readBlob: (ref, path) => readGitBlobBytes(base.cwd, ref, path),
    readTeardownSelection, teardownWorktree, selfTeardownMode,
  };
  if (branchArg === undefined && wuName === undefined) {
    await handleTeardownHuskSweep(teardownContext, { base: baseBranch,
      protection: settings["branch.protection"] === "full" ? "full" : "partial", confirmed: interaction.confirmation === "accept" });
    return;
  }
  if (branchArg !== undefined && branchArg !== "") {
    const result = await runBranchTeardown(
      teardownContext,
      {
        branch: branchArg,
        base: baseBranch,
        protection: settings["branch.protection"] === "full" ? "full" : "partial",
      },
    );
    if (result.status === "rejected") {
      if (result.huskRefusal !== undefined) {
        refuse(`Cannot husk: ${result.reason}. The worktree remains branched and unchanged.`);
      } else {
        refuse(result.reason);
      }
      return;
    }

    const branchLine =
      result.branch === null
        ? `${branchArg} (already reaped)`
        : `${result.branch} ${describeBranchDeletion(result)}`;
    reportTeardownResult(result, branchLine, {
      tornDownTitle: "Branch torn down",
      huskedTitle: "Branch worktree husked",
      primaryWorktreePath: await resolvePrimaryWorktreePath(exec),
    });
    return;
  }

  const result = await runTeardownForOperand(
    teardownContext,
    {
      name: wuName ?? "",
      base: baseBranch,
      mode: input.force ? "abandoned" : undefined,
      protection: settings["branch.protection"] === "full" ? "full" : "partial",
      huskPath: input.husk,
    },
  );
  if (result.status === "rejected") {
    if (result.huskRefusal !== undefined) {
      refuse(`Cannot husk: ${result.reason}. The worktree remains branched and unchanged.`);
    } else {
      refuse(result.reason, result.refusal, result.remedy);
    }
    return;
  }
  if (result.mode === "abandoned" && !usesOffBranchState(base.store)) {
    await runUserClose({ cwd: base.cwd, identity: base.identity, wuName: wuName ?? "" });
  }

  const branchLine =
    result.branch === null
      ? "(already reaped)"
      : `${result.branch} ${describeBranchDeletion(result)}`;
  reportTeardownResult(result, branchLine, {
    leadingLines: [`Work unit: ${wuName}`],
    tornDownTitle: "Torn down",
    huskedTitle: "Worktree husked",
    primaryWorktreePath: await resolvePrimaryWorktreePath(exec),
  });
}

// ---------------------------------------------------------------------------
// Planning-stage pointer — `set-stage`
// ---------------------------------------------------------------------------

/**
 * `arc set-stage <stage>` — write the current work unit's `Current Workflow` to
 * the named planning sub-stage (`draft-design` / `create-spec` / `generate-tasks`)
 * so the meta carries one deterministic field naming the live sub-stage. Not a
 * lifecycle transition — just the stage-pointer write. With `--advance` (the
 * finalization shape), additionally resets `Next Action` to the
 * `[begin current workflow]` sentinel; without it (the create-spec entry-correction
 * shape) `Next Action` is left alone. Refuses without a single resolvable active WU,
 * and (via `runSetStage`) on a non-planning stage. Verb spelling is provisional,
 * pending idiomatic-alignment.
 */
export async function handleSetClass(workClass: string, slug?: string, context?: InteractionContext): Promise<void> {
  p.intro("arc set-class");
  const input = parseLifecycleCommand(SetClassCommandInputSchema, { workClass, slug: slug?.trim() || undefined }, ["set-class"]);
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;
  const { executor } = await buildExecutor(base);
  if (executor.store === undefined) { refuse("The lifecycle executor has no operational store binding."); return; }
  const result = await runSetClass({ cwd: base.cwd, store: executor.store }, { name: input.slug, workClass: input.workClass });
  if (result.status === "rejected") { refuse(result.reason, result.refusal); return; }
  p.note(`Work unit: ${result.name}\nClass: ${result.workClass}`, "Class set");
  p.outro("Done.");
}

/** Set the current work unit's planning stage and optional begin pointer. */
export async function handleSetStage(
  stage: string | undefined,
  opts?: { advance?: boolean },
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc set-stage");
  const input = parseLifecycleCommand(
    SetStageCommandInputSchema,
    { stage: stage?.trim(), advance: opts?.advance },
    ["set-stage"],
  );
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const stageArg = input.stage;

  const { executor } = await buildExecutor(base);
  const slug = (await resolveStageWorkUnit(base, executor.store, "set-stage"))?.name ?? null;
  if (slug === null) return;

  const result = await runSetStage(executor, { name: slug, stage: stageArg, advance: input.advance ?? false });
  if (result.status === "rejected") {
    refuse(result.reason, result.refusal, result.remedy);
    return;
  }
  const lines = [
    `Work unit:        ${slug}`,
    `Current Workflow: ${result.stage}`,
  ];
  if (result.advanced) lines.push("Next Action:      [begin current workflow]");
  lines.push(`Meta:             ${result.metaPath}`);
  p.note(lines.join("\n"), result.advanced ? "Stage advanced" : "Stage set");
  p.outro("Done.");
}

// ---------------------------------------------------------------------------
// Planning-ceremony finalize facts — `finalize`
// ---------------------------------------------------------------------------

/**
 * `arc finalize <fire-point>` — persist a planning ceremony's
 * deterministic finalize facts at its fire-point: the resolved `Class`, the derived
 * `Task List`, and the fixed terminal `Next Action`, per the fire-point's contract
 * (`create-spec` / `amend-design` → Class; `generate-tasks` → Class + Task List + Next Action).
 * The complement of `set-stage` / `repoint-design` (which
 * own the planning pointers): not a lifecycle transition. `--class` carries the
 * resolved weight, required at every fire-point. Refuses without a single
 * resolvable active WU.
 */
export async function handleFinalizeStage(
  firePoint: string | undefined,
  opts?: { class?: string },
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc finalize");
  const input = parseLifecycleCommand(FinalizeCommandInputSchema, {
    firePoint: firePoint?.trim(),
    class: opts?.class,
  }, ["finalize"]);
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const firePointArg = input.firePoint;

  const { executor } = await buildExecutor(base);
  const slug = (await resolveStageWorkUnit(base, executor.store, "finalize"))?.name ?? null;
  if (slug === null) return;

  // `writeClassField` is an optional direct-invoke seam on the executor (like the
  // archive / reconcile seams); the production binder always provides it, so a miss
  // is an internal wiring error, not an operator-facing condition.
  const { writeClassField, writeSoftFields } = executor;
  if (writeClassField === undefined) {
    refuse("`arc finalize` requires the executor's Class-write seam (internal wiring error).");
    return;
  }
  const result = await runFinalizeStage(
    { cwd: executor.cwd, writeClassField, writeSoftFields, store: executor.store },
    { name: slug, firePoint: firePointArg, workClass: input.class },
  );
  if (result.status === "rejected") {
    refuse(result.reason, result.refusal);
    return;
  }
  const lines = [`Work unit:   ${slug}`, `Fire-point:  ${result.firePoint}`];
  if (result.workClass !== null) lines.push(`Class:       ${result.workClass}`);
  if (result.taskList !== null) lines.push(`Task List:   ${result.taskList}`);
  if (result.nextAction !== null) lines.push(`Next Action: ${result.nextAction}`);
  lines.push(`Meta:        ${result.metaPath}`);
  p.note(lines.join("\n"), "Finalize facts written");
  p.outro("Done.");
}

// ---------------------------------------------------------------------------
// Planning design-pointer — `repoint-design`
// ---------------------------------------------------------------------------

/**
 * `arc repoint-design <event>` — advance the current work unit's `Design`
 * pointer at a planning moment: `draft-created` (`[none] → draft-<name>.md`) or
 * `spec-finalized` (`draft-<name>.md → spec-<name>.md`), fired by the
 * `draft-design` / `create-spec` workflows so the field tracks the authoritative
 * artifact by event rather than a presence-scan. Reads the current `Design` to
 * resolve the repoint against the parsed identifier-list (layered siblings
 * preserved). Refuses without a single resolvable active WU and (via
 * `runRepointDesign`) on an unrecognized event. Verb spelling is provisional,
 * pending idiomatic-alignment.
 */
export async function handleRepointDesign(
  event: string | undefined,
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc repoint-design");
  const input = parseLifecycleCommand(
    RepointDesignCommandInputSchema,
    { event: event?.trim() },
    ["repoint-design"],
  );
  if (input === null) return;
  const base = await resolveVerbBase(context);
  if (base === null) return;

  const { executor } = await buildExecutor(base);
  const owner = await resolveStageWorkUnit(base, executor.store, "repoint-design");
  if (owner === null) return;
  const slug = owner.name;

  const currentDesign = usesOffBranchState(executor.store) ? undefined
    : parseMetaRecord(await readFile(materializeActiveMetaPath(base.cwd, slug), "utf8")).design;

  const result = await runRepointDesign(executor, { owner, event: input.event, currentDesign });
  if (result.status === "rejected") {
    refuse(result.reason, result.refusal);
    return;
  }
  p.note(
    [`Work unit: ${slug}`, `Design:    ${result.design}`, `Meta:      ${result.metaPath}`,
      ...(result.removedDraft === undefined ? [] : [`Removed:   ${result.removedDraft}`])].join("\n"),
    "Design repointed",
  );
  p.outro("Done.");
}
