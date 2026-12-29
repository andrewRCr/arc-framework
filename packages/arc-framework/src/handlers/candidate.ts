/** Strict CLI composition for Candidate applicability selection. */

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { z } from "zod";

import {
  declareCliOperandSite,
  declareInteractionSite,
  type CommandInputDeclaration,
} from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import {
  DeliveryReviewMemberVehicleSchema,
  sameDeliveryReviewMemberVehicle,
} from "../lib/delivery/review-vehicle.js";
import { deliveryReviewFixRecordDigest } from "../lib/delivery/review-fix-record-effects.js";
import { createGitExec, createRawGitExec } from "../lib/io-context.js";
import { createStore } from "../lib/store/create.js";
import type { Store } from "../lib/store/contract.js";
import type { GitExec } from "../lib/git/exec.js";
import { createDefaultStorePorts } from "../lib/store/default-store-ports.js";
import { retryEndedItemHistory } from "../lib/store/history-retry.js";
import { nativeRefusalReport } from "../lib/store/native-refusal.js";
import { reviewFailureSpineRemedy } from "../scripts/review-gate/runtime/project-identity-remedy.js";
import { ApplicabilityPublicationConflict, resolvePublishedCandidateApplicability } from
  "../scripts/review-gate/runtime/singleton-publication-applicability.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "../scripts/review-gate/runtime/invocation.js";
import { readSingletonPublicationOwner } from "../scripts/review-gate/runtime/singleton-publication.js";
import { readReviewCheckoutErrandSelection } from "../scripts/review-gate/hosts/local/review-errand.js";
import { unwrapReviewRecordResult } from "../lib/store/kinds/review/access-shared.js";
import { ReviewOwnerSelectionError } from "../lib/store/kinds/review/errors.js";
import { resolveCandidateRecordRelativePath, resolveSubmissionBoundaryPath } from "../lib/store/kinds/review/paths.js";
import { SlugSchema } from "../lib/kernel/schema/slug.js";
import {
  CandidateApplicabilityResolutionInputSchema,
  CandidateApplicabilityResolutionResultSchema,
} from "../lib/work-unit/candidate-applicability-resolution.js";
import {
  CandidateRecordVersionConflictError,
  readCandidateRecordVersioned,
  writeCandidateRecord,
} from "../lib/store/kinds/review/candidate/access.js";
import { projectGitCandidateApplicability } from "../lib/work-unit/git-candidate-applicability.js";
import { readGitCandidateTargetBase } from "../lib/work-unit/git-candidate-effective-target.js";
import {
  CandidateSubjectUncollectableError,
  collectGitCandidateSubject,
  resolveGitCandidateBaseRevision,
} from "../lib/work-unit/git-candidate-subject.js";
import type { CandidateMutationOwner } from "../lib/work-unit/candidate-mutation-owner.js";
import { readRepositoryPublicationMeta } from "../lib/work-unit/verbs/publish.js";
import { RepositoryDeliveryMemberLookup } from
  "../scripts/review-gate/hosts/local/delivery-member-lookup.js";
import { projectGitReviewContributionApplicability } from
  "../scripts/review-gate/policy/git-review-contribution-applicability.js";
import {
  ReviewApplicabilityResolutionCommandInputSchema,
  ReviewApplicabilityResolutionResultSchema,
  type ReviewApplicabilityResolutionInput,
  resolveReviewApplicability,
  resolveReviewApplicabilityBatch,
  reviewApplicabilityResolutionInputsFromCommand,
} from "../scripts/review-gate/policy/review-applicability-resolution.js";
import {
  checkpointResumeArgv,
  spineRemedy,
  type SpineRemedy,
} from "../scripts/integration/spine-refusal.js";
import {
  resolveCandidateMutationGeneration,
  readCandidateCheckoutOwner,
  ownedCheckout,
  type OwnedCandidateCheckout,
  resolveCandidateMutationOwner,
  resolveCompletedCandidateOwners,
  resolveCompletedCandidateWorkUnits,
} from "./candidate-mutation-owner.js";
import { lifecycleFs, projectActiveMetaPath } from "./lifecycle-shared.js";
import { requireArcProjectRoot } from "./shared.js";

const COMMAND_PATH = "candidate applicability resolve";
const CandidateApplicabilityResolveCommandInputSchema = z.strictObject({
  name: SlugSchema,
  input: z.string().min(1),
});

const CandidateApplicabilityCommandInputSchema = z.union([
  CandidateApplicabilityResolutionInputSchema,
  ReviewApplicabilityResolutionCommandInputSchema,
]);
type CandidateApplicabilityCommandInput = z.infer<typeof CandidateApplicabilityCommandInputSchema>;

const CandidateApplicabilityCommandResultSchema = z.union([
  CandidateApplicabilityResolutionResultSchema,
  ReviewApplicabilityResolutionResultSchema,
]);
type CandidateApplicabilityCommandResult = z.infer<typeof CandidateApplicabilityCommandResultSchema>;

export const candidateCommandInputRegistration = {
  commandPath: COMMAND_PATH,
  schema: CandidateApplicabilityResolveCommandInputSchema,
  schemaFields: { "operand.name": "name", "operand.input": "input" },
} satisfies CommandInputRegistration;

export const candidateCommandInputPolicyDeclarations = [{
  commandPath: COMMAND_PATH,
  aliases: [],
  sites: [
    declareCliOperandSite("name", {
      acquisition: "parser-required",
      schemaOwnership: "owned",
      schemaField: "name",
      cancellation: "not-applicable",
      automation: { noInput: "require-explicit", flags: [], acceptedSyntax: ["<name>"] },
      mutationBoundary: "Candidate record selection",
      subprocess: "none",
    }),
    declareCliOperandSite("input", {
      acquisition: "handler-required",
      schemaOwnership: "owned",
      schemaField: "input",
      cancellation: "not-applicable",
      automation: { noInput: "read-explicit-stdin", flags: [], acceptedSyntax: ["<json-path>", "-"] },
      mutationBoundary: "Candidate applicability request validation",
      subprocess: "explicit-stdin",
    }),
    declareInteractionSite(
      { file: "handlers/candidate.ts", kind: "explicit-stdin", callee: "process.stdin", occurrence: 1 },
      {
        acquisition: "explicit-stdin",
        schemaOwnership: "none",
        cancellation: "not-applicable",
        automation: { noInput: "read-explicit-stdin", flags: [], acceptedSyntax: ["-"] },
        mutationBoundary: "Candidate applicability request read",
        subprocess: "explicit-stdin",
      },
    ),
  ],
}] satisfies readonly CommandInputDeclaration[];

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin as AsyncIterable<Buffer | string>) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// The generation an applicability resolution writes: the owning checkout's own by its marker's UID or a completed
// checkout's branch, else the slug's.
function resolveApplicabilityGeneration(store: Store, input: { root: string; name: string;
  input: CandidateApplicabilityCommandInput; scope: CandidateMutationScope; invocation?: ReviewInvocationInput;
  checkout?: OwnedCandidateCheckout }) {
  const candidateId = "kind" in input.input ? input.input.offer.candidateId : input.input.candidateId;
  return resolveCandidateMutationGeneration(store, input.name, input.scope, { cwd: input.root, candidateId },
    input.invocation?.workItem, input.checkout === undefined ? undefined
      : { ...input.checkout, projectId: input.invocation?.projectId });
}

async function executeCandidateApplicabilityResolution(
  root: string,
  name: string,
  input: CandidateApplicabilityCommandInput,
  interaction: InteractionContext | undefined,
  requireMutationOwner: () => Promise<void>,
  invocation?: ReviewInvocationInput,
  scope: CandidateMutationScope = "owned",
  checkout?: OwnedCandidateCheckout,
): Promise<CandidateApplicabilityCommandResult> {
  const { settings } = await readConfigSettings(root);
  const baseBranch = settings["branch.base"];
  const git = invocation?.exec ?? createGitExec(interaction?.subprocess);
  const store = retryEndedItemHistory(invocation?.store ?? createStore(createDefaultStorePorts({ checkoutRoot: root, exec: git })));
  const owner = await resolveApplicabilityGeneration(store, { root, name, input, scope, invocation, checkout });
  const rawGit = createRawGitExec(root);
  const readObjectId = async (expression: string): Promise<string> => (
    await git("git", ["rev-parse", "--verify", expression], {
      cwd: root,
      objectAccess: "local-only",
    })
  ).stdout.trim();
  const currentBase = () => resolveGitCandidateBaseRevision({
    cwd: root,
    baseBranch,
    exec: git,
  });
  const currentTarget = async (baseRevision: string) => {
    const collected = await collectGitCandidateSubject({
      cwd: root,
      name,
      baseBranch,
      baseRevision,
      exec: git,
      revision: await readObjectId("HEAD^{commit}"),
    });
    // Applicability is asked to classify one exact target, so a subject it has no reading for is not a
    // classification this resolution can reach — it raises here rather than classifying something else. Under
    // its own type, because the boundary that reports this has to tell it apart from an ordinary failure: the
    // act that clears it is not a rerun of this resolution.
    if (collected.status !== "collected") {
      throw new CandidateSubjectUncollectableError(collected.reason, collected.detail);
    }
    return collected.target;
  };
  const writeRecord = async (
    record: Parameters<typeof writeCandidateRecord>[2],
    expectedVersion: string,
  ): Promise<"written" | "version-conflict"> => {
    await requireMutationOwner();
    try {
      await writeCandidateRecord(root, name, record, expectedVersion, { store, owner });
      return "written";
    } catch (error) {
      if (error instanceof CandidateRecordVersionConflictError) return "version-conflict";
      throw error;
    }
  };

  let resolution: CandidateApplicabilityCommandResult;
  let stageBoundary = false;
  if ("kind" in input) {
    if (input.offer.workUnitId !== name) {
      throw new Error("Review applicability offer belongs to a different design unit.");
    }
    const requests = reviewApplicabilityResolutionInputsFromCommand(input);
    const memberLookup = new RepositoryDeliveryMemberLookup({ cwd: root, exec: git });
    const context = {
      readRecord: () => readCandidateRecordVersioned(root, name, { store, owner }),
      projectApplicability: (selector: ReviewApplicabilityResolutionInput["selector"]) => (
        projectGitReviewContributionApplicability({
          selector,
          exec: rawGit,
          observeEndpoints: async () => {
            if (selector.currentVehicle !== undefined) {
              const member = await memberLookup.resolveMemberByVehicle(selector.currentVehicle);
              if (member.status !== "resolved") {
                throw new Error("Current delivery-member applicability coordinates are unavailable.");
              }
              const actualVehicle = DeliveryReviewMemberVehicleSchema.parse({
                kind: "delivery-member",
                planId: member.member.planId,
                deliverableId: member.member.deliverableId,
                workUnitId: member.member.workUnitId,
                head: member.member.head,
              });
              if (!sameDeliveryReviewMemberVehicle(selector.currentVehicle, actualVehicle)) {
                throw new Error("Current delivery-member applicability coordinates changed.");
              }
              return { head: member.member.head, base: member.member.base };
            }
            // A singleton's review covers what its head contributes over the merge base with the configured base,
            // so that merge base is the base its offer binds. The base branch advancing past unrelated work leaves
            // it unchanged; it moves when the base takes in the branch's history or the branch takes in the base.
            const head = await readObjectId("HEAD^{commit}");
            const base = await readGitCandidateTargetBase({ cwd: root, revision: head, baseBranch, exec: git });
            if (base.status !== "resolved") throw new Error(base.detail);
            return { head, base: base.base };
          },
        })
      ),
      writeRecord,
    };
    const [request] = requests;
    if (request === undefined) throw new Error("Review applicability offer has no projection.");
    resolution = requests.length === 1
      ? await resolveReviewApplicability(context, request)
      : await resolveReviewApplicabilityBatch(context, requests);
  } else {
    ({ resolution, stageBoundary } = await resolvePublishedCandidateApplicability({
      cwd: root, workUnit: name, store, owner, requireMutationOwner,
      readWorkUnitState: async () => (await readRepositoryPublicationMeta(
        { cwd: root, indexFs: lifecycleFs }, projectActiveMetaPath(name))).state,
    }, {
      readRecord: () => readCandidateRecordVersioned(root, name, { store, owner }),
      currentTarget,
      currentBase,
      projectApplicability: (request) => projectGitCandidateApplicability({
        request,
        exec: rawGit,
        observeEndpoints: async () => {
          const [candidateHead, baseHead] = await Promise.all([
            readObjectId("HEAD^{commit}"),
            currentBase(),
          ]);
          return { candidateHead, baseHead };
        },
      }),
      writeRecord,
    }, input));
  }
  if (resolution.state !== "resolved" && resolution.state !== "exact-replay") return resolution;
  const stagesSelection = resolution.mode === "candidate-applicability-resolve"
    ? resolution.nextAction !== "establish-new-root"
    : resolution.nextAction === "continue" || resolution.nextAction === "request-review";
  if (!stagesSelection || store.capabilities.stateOffBranch) return resolution;
  const recordPath = resolveCandidateRecordRelativePath(name);
  const paths = stageBoundary ? [recordPath, resolveSubmissionBoundaryPath(name)] : [recordPath];
  await requireMutationOwner();
  await git("git", ["add", "--", ...paths], { cwd: root });
  const staged = (await git("git", ["diff", "--cached", "--name-only", "--", ...paths], {
    cwd: root,
    objectAccess: "local-only",
  })).stdout.trim();
  if (staged === "") return resolution;
  if (resolution.mode === "candidate-applicability-resolve") {
    return { ...resolution, nextAction: "commit-selection" };
  }
  return {
    ...resolution,
    nextAction: "commit-selection",
    recordEffect: {
      path: recordPath,
      digest: deliveryReviewFixRecordDigest(await readFile(resolve(root, recordPath), "utf8")),
    },
  };
}

export interface CandidateApplicabilityResolveHandlerDependencies {
  resolveRoot(): string | null;
  checkVehicle(root: string, name: string, request: CandidateApplicabilityCommandInput,
    interaction?: InteractionContext): Promise<SpineRemedy | null>;
  resolveMutationOwner(
    root: string,
    interaction?: InteractionContext,
  ): Promise<CandidateMutationOwner>;
  resolveCompletedWorkUnits(root: string): Promise<readonly string[]>;
  readText(source: string): Promise<string>;
  execute(
    root: string,
    name: string,
    input: CandidateApplicabilityCommandInput,
    interaction: InteractionContext | undefined,
    requireMutationOwner: () => Promise<void>,
    scope?: CandidateMutationScope,
    /** What the owning checkout carries to select its own generation: its marker's UID, a completed one's branch. */
    checkout?: OwnedCandidateCheckout,
  ): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

function defaultDependencies(invocation?: ReviewInvocationInput): CandidateApplicabilityResolveHandlerDependencies {
  let opened: Store | undefined;
  const storeFor = (root: string, exec: GitExec): Store =>
    invocation?.store ?? (opened ??= createStore(createDefaultStorePorts({ checkoutRoot: root, exec })));
  const execFor = (interaction?: InteractionContext) => invocation?.exec ?? createGitExec(interaction?.subprocess);
  return {
    resolveRoot: () => invocation?.cwd ?? requireArcProjectRoot(),
    checkVehicle: (cwd, name, request, interaction) => {
      const exec = execFor(interaction);
      return checkApplicabilityVehicle({ ...invocation, cwd, exec, store: storeFor(cwd, exec) }, name, request);
    },
    resolveMutationOwner: (root, interaction) => resolveCandidateMutationOwner({
      cwd: root,
      ...invocation,
      exec: execFor(interaction),
      store: storeFor(root, execFor(interaction)),
    }),
    resolveCompletedWorkUnits: root => resolveCompletedCandidateWorkUnits(root, storeFor(root, execFor())),
    readText: (source) => source === "-" ? readStdin() : readFile(source, "utf8"),
    execute: (root, name, input, interaction, requireMutationOwner, scope, checkout) =>
      executeCandidateApplicabilityResolution(root, name, input, interaction, requireMutationOwner,
        { ...invocation, cwd: root, exec: execFor(interaction), store: storeFor(root, execFor(interaction)) }, scope,
        checkout),
    write: (text) => process.stdout.write(text),
    setExitCode: (code) => { process.exitCode = code; },
  };
}

async function checkApplicabilityVehicle(options: ReviewInvocationInput, name: string,
  request: CandidateApplicabilityCommandInput): Promise<SpineRemedy | null> {
  const input = { ...options, ...resolveReviewInvocation(options) };
  if (!input.store.capabilities.stateOffBranch) return null;
  const errand = await readReviewCheckoutErrandSelection(input);
  if (errand?.record.slug === name) return errandApplicabilityRemedy(name);
  const owners = await lookupApplicabilityOwners(input, name);
  if (owners === "errand") return errandApplicabilityRemedy(name);
  const { settings } = await readConfigSettings(input.cwd);
  for (const owner of owners) {
    if (await readSingletonPublicationOwner({ ...input, workItem: owner }, name, settings["branch.base"]) !== null) {
      return spineRemedy(`Design unit \`${name}\` takes no coverage choice: ARC compares its head with the last review.`,
        "Check the comparison and its continuation from the design unit's checkout",
        ["arc", "review", "pre-publication", name]);
    }
  }
  if ("kind" in request) await checkApplicabilityMembers(input, name, request);
  return null;
}

async function lookupApplicabilityOwners(input: ReturnType<typeof resolveReviewInvocation> & ReviewInvocationInput, name: string) {
  const exact = await readCandidateCheckoutOwner(input, name);
  if (exact !== undefined) return [exact];
  const completed = (await resolveCompletedCandidateOwners(input.cwd, input.store)).filter(owner => owner.name === name);
  if (completed.length > 0) return completed;
  const found = await input.store.lookup({ kind: "slug", slug: SlugSchema.parse(name) });
  if (found.status === "refused" && found.refusal.code === "not-found") return [];
  const { reference } = unwrapReviewRecordResult(input.store, found);
  if (reference.kind === "work-item/record") return "errand" as const;
  return reference.kind === "work-item/meta" ? [reference.owner] : [];
}

function errandApplicabilityRemedy(name: string): SpineRemedy {
  return spineRemedy(`Errand \`${name}\` takes no coverage choice: ARC compares its head with the last review.`,
    "Resolve review from the Errand's checkout with its exact review target",
    ["arc", "review", "resolve", "-"]);
}

async function checkApplicabilityMembers(input: ReviewInvocationInput, name: string,
  request: z.infer<typeof ReviewApplicabilityResolutionCommandInputSchema>): Promise<void> {
  const lookup = new RepositoryDeliveryMemberLookup({ ...input, readOnly: true });
  if (request.offer.workUnitId === name) {
    for (const { selector } of reviewApplicabilityResolutionInputsFromCommand(request)) {
      const current = selector.currentVehicle;
      if (current === undefined) continue;
      const member = await lookup.resolveMemberByVehicle(current);
      if (current.workUnitId !== name || member.status !== "resolved" || member.member.base !== selector.currentBase) {
        throw new ReviewOwnerSelectionError("invalid-input", "The review applicability offer names a different delivery member.",
          { text: "Read delivery review status, then use its current member offer.",
            argv: ["arc", "review", "status", "--work-unit", name] });
      }
    }
    return;
  }
  throw new ReviewOwnerSelectionError("invalid-input", "The review applicability offer names a different design unit.",
    { text: "Read delivery review status and use the design unit and member in its current offer.",
      argv: ["arc", "review", "status", "--work-unit", request.offer.workUnitId] });
}

async function permitApplicabilityVehicle(deps: CandidateApplicabilityResolveHandlerDependencies, root: string, name: string,
  request: CandidateApplicabilityCommandInput, interaction?: InteractionContext): Promise<boolean> {
  try {
    const remedy = await deps.checkVehicle(root, name, request, interaction);
    if (remedy === null) return true;
    emit(deps, CandidateApplicabilityResolutionResultSchema.parse({
      schemaVersion: 1, mode: "candidate-applicability-resolve", state: "execution-unavailable",
      nextAction: "stop", reason: "execution-failed", detail: remedy.invariant, remedy,
    }));
  } catch (error) {
    emit(deps, executionFailedResult(error, name, request));
  }
  return false;
}

/**
 * The act that clears a history naming no single base, and the command that composes a fresh selection after it.
 *
 * Re-running this resolution is not the remedy: the selection it binds was derived against the same history and
 * is re-derived against it again. The operator merges the base in by hand, then composes a fresh selection — the
 * integration checkpoint is what produces one, so that is the command this names.
 *
 * @param workUnit - The work unit whose applicability selection stopped.
 * @returns The remedy naming the failed invariant and the command to run once it is satisfied.
 */
function uncollectableSubjectRemedy(workUnit: string): SpineRemedy {
  return spineRemedy(
    "An applicability selection binds what the branch contributes over one base, which a history leaving two "
    + "equally good ancestors does not name.",
    "Merge the configured base into the branch, then compose a fresh selection",
    checkpointResumeArgv(workUnit),
  );
}

/**
 * Close a failed execution, carrying the cause and its clearing act where the failure named one.
 *
 * Most failures here have nothing an operator could act on beyond the stop itself. A subject the branch's
 * history does not name is the exception: the cause is produced one frame away and the act that clears it is
 * not a rerun of this resolution, so both have to survive the boundary rather than dying in the catch.
 *
 * @param error - The failure the execution raised.
 * @param workUnit - The work unit whose resolution stopped.
 * @returns The closed execution-unavailable result.
 */
function executionFailedResult(error: unknown, workUnit: string, request: unknown): CandidateApplicabilityCommandResult {
  return CandidateApplicabilityResolutionResultSchema.parse({
    schemaVersion: 1,
    mode: "candidate-applicability-resolve",
    state: "execution-unavailable",
    nextAction: "stop",
    reason: "execution-failed",
    ...(error instanceof CandidateSubjectUncollectableError
      ? { detail: error.message, remedy: uncollectableSubjectRemedy(workUnit) }
      : error instanceof ApplicabilityPublicationConflict
        ? { detail: error.message, remedy: spineRemedy(error.message,
          "Re-read the publication boundary and restore the exact matching record if needed, then retry the same selection",
          ["arc", "candidate", "applicability", "resolve", workUnit, "-"], request) }
        : nativeRefusalDetail(error, workUnit, request)),
  });
}

// A store keeping state off the branch refuses with its own cause and repair; an in-repo failure stays closed as before.
function nativeRefusalDetail(error: unknown, workUnit: string, request: unknown): { detail?: string; remedy?: SpineRemedy } {
  const report = nativeRefusalReport(error);
  return report === null ? {} : { detail: report.condition.slice(0, 4_096), remedy: reviewFailureSpineRemedy(
    report.condition, report.remedy, ["arc", "candidate", "applicability", "resolve", workUnit, "-"], request) };
}

function emit(
  deps: CandidateApplicabilityResolveHandlerDependencies,
  result: CandidateApplicabilityCommandResult,
): void {
  deps.write(`${JSON.stringify(result)}\n`);
  if (result.state !== "resolved" && result.state !== "exact-replay") deps.setExitCode(1);
}

type CandidateMutationRefusal = "active-work-unit-mismatch" | "active-work-unit-unavailable";
type CandidateMutationScope = "owned" | "unowned";

async function resolveCandidateMutationScope(
  deps: CandidateApplicabilityResolveHandlerDependencies,
  root: string,
  workUnit: string,
  interaction?: InteractionContext,
): Promise<{ refusal: CandidateMutationRefusal; cause?: unknown }
  | { scope: CandidateMutationScope; checkout?: OwnedCandidateCheckout }> {
  let owner: CandidateMutationOwner;
  try {
    owner = await deps.resolveMutationOwner(root, interaction);
  } catch (error) {
    return { refusal: "active-work-unit-unavailable", cause: error };
  }
  if (owner.status === "unavailable") return { refusal: "active-work-unit-unavailable" };
  if (owner.status === "owned") {
    if (owner.workUnit !== workUnit) return { refusal: "active-work-unit-mismatch" };
    return { scope: "owned", checkout: ownedCheckout(owner) };
  }
  try {
    return (await deps.resolveCompletedWorkUnits(root)).includes(workUnit)
      ? { scope: "unowned" }
      : { refusal: "active-work-unit-mismatch" };
  } catch (error) {
    return { refusal: "active-work-unit-unavailable", cause: error };
  }
}

/** Parse one exact-bound selection request and emit its closed resolution result. */
export async function handleCandidateApplicabilityResolve(
  name: string,
  input: string,
  interaction?: InteractionContext,
  overrides: Partial<CandidateApplicabilityResolveHandlerDependencies> = {},
  invocation?: ReviewInvocationInput,
): Promise<void> {
  const deps = { ...defaultDependencies(invocation), ...overrides };
  const commandInput = CandidateApplicabilityResolveCommandInputSchema.safeParse({ name, input });
  if (!commandInput.success) {
    emit(deps, CandidateApplicabilityResolutionResultSchema.parse({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "invalid-input",
      nextAction: "correct-input",
    }));
    return;
  }
  const root = deps.resolveRoot();
  if (root === null) {
    emit(deps, CandidateApplicabilityResolutionResultSchema.parse({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "project-root-unavailable",
    }));
    return;
  }
  let request: CandidateApplicabilityCommandInput;
  try {
    request = CandidateApplicabilityCommandInputSchema.parse(
      JSON.parse(await deps.readText(commandInput.data.input)),
    );
  } catch {
    emit(deps, CandidateApplicabilityResolutionResultSchema.parse({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "invalid-input",
      nextAction: "correct-input",
    }));
    return;
  }
  if (!await permitApplicabilityVehicle(deps, root, commandInput.data.name, request, interaction)) return;
  const mutation = await resolveCandidateMutationScope(
    deps,
    root,
    commandInput.data.name,
    interaction,
  );
  if ("refusal" in mutation) {
    emit(deps, CandidateApplicabilityResolutionResultSchema.parse({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: mutation.refusal,
      ...nativeRefusalDetail(mutation.cause, commandInput.data.name, request),
    }));
    return;
  }
  const requireMutationOwner = async (): Promise<void> => {
    const current = await resolveCandidateMutationScope(
      deps,
      root,
      commandInput.data.name,
      interaction,
    );
    if ("refusal" in current) {
      throw current.cause instanceof Error ? current.cause : new Error(`Candidate mutation refused: ${current.refusal}`);
    }
  };
  let executed: unknown;
  try {
    executed = await deps.execute(
      root,
      commandInput.data.name,
      request,
      interaction,
      requireMutationOwner,
      mutation.scope,
      mutation.checkout,
    );
  } catch (error) {
    emit(deps, executionFailedResult(error, commandInput.data.name, request));
    return;
  }
  const parsed = CandidateApplicabilityCommandResultSchema.safeParse(executed);
  emit(deps, parsed.success ? parsed.data : CandidateApplicabilityResolutionResultSchema.parse({
    schemaVersion: 1,
    mode: "candidate-applicability-resolve",
    state: "execution-unavailable",
    nextAction: "stop",
    reason: "invalid-service-result",
  }));
}
