/** Shared registration for delivery-position handler checks and its retained real-CLI smoke. */

import { chunkedEvaluatorDisclosure, evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { makeInteractionContext } from "./interaction-context.js";
import { collectCandidateSubjectTarget } from "./candidate-subject.js";
import { makeMetaFixture } from "./meta-fixture.js";
import {
  setMetaBranch,
  setMetaBulletFields,
  setMetaCandidate,
  setMetaCurrentWorkflow,
  setMetaState,
} from "../../src/lib/active/meta-reader.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve, sep } from "node:path";
import { promisify } from "node:util";

import { afterAll, describe, expect, it as vitestIt, TestRunner } from "vitest";

import { handleCandidateApplicabilityResolve } from "../../src/handlers/candidate.js";
import { handleDeliveryEntryInspect } from "../../src/handlers/delivery-entry.js";
import {
  handleDeliveryExecution,
  type DeliveryExecutionCommand,
} from "../../src/handlers/delivery-execution.js";
import { handleInit } from "../../src/handlers/init.js";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import { handleLocus } from "../../src/handlers/locus.js";
import {
  handleReviewLocalAttest,
  handleReviewLocalPrepare,
  handleReviewLocalResume,
  handleReviewStatus,
  handleReviewTerminusAccept,
} from "../../src/handlers/review.js";
import { handleStatus } from "../../src/handlers/status.js";
import { resolveProcessInteractionContext } from "../../src/lib/command-input/interaction-context.js";
import {
  RepositoryDeliveryPlanStore,
  RepositoryDeliveryStateStore,
} from "../../src/lib/delivery/local-stores.js";
import { reserveDeliveryOperation } from "../../src/lib/delivery/operation.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import { DeliveryReviewMemberVehicleSchema } from "../../src/lib/delivery/review-vehicle.js";
import { deriveDeliveryProviderRefreshSubject } from "../../src/lib/delivery/provider-refresh-observation.js";
import { projectDeliveryPublicReviewContinuation } from
  "../../src/lib/delivery/public-review-continuation.js";
import { deriveDeliveryResidueLocators } from "../../src/lib/delivery/residue-reaping.js";
import { advanceDeliveryReviewFixResponse } from "../../src/lib/delivery/review-fix.js";
import { renderDeliveryPlanSection } from "../../src/lib/delivery/task-list-render.js";
import { DeliveryStateV1Schema, type DeliveryStateV1 } from "../../src/lib/delivery/schema.js";
import { constructInitialDeliveryState } from "../../src/lib/delivery/state.js";
import { createExecaGitExec } from "../../src/lib/git/process-executor.js";
import { writeWorktreeOwnershipMarker } from "../../src/lib/git/worktree-marker.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { CanonicalDigestSchema, canonicalDigest } from "../../src/lib/kernel/index.js";
import {
  candidateReviewApplicabilitySelections,
  CandidateManagedRecordV1Schema,
  createCandidateAttestation,
  createCandidateVerificationResponseEvidence,
  reduceCandidateDurableBaseline,
  type CandidateManagedRecordV1,
} from "../../src/lib/work-unit/candidate-attestation.js";
import {
  readCandidateRecord,
  readCandidateRecordVersioned,
  resolveCandidateRecordRelativePath,
  writeCandidateRecord,
} from "../../src/lib/work-unit/candidate-record-store.js";
import { projectGitCandidateApplicability } from "../../src/lib/work-unit/git-candidate-applicability.js";
import {
  resolveGitCandidateBaseRevision,
} from "../../src/lib/work-unit/git-candidate-subject.js";
import {
  resolveSubmissionBoundaryPath,
  writeSubmissionBoundary,
} from "../../src/lib/work-unit/submission-boundary-store.js";
import {
  IntegrationBoundaryLocusSchema,
  projectCorrectiveDeliveryStatusBoundary,
  projectPublicationBoundary,
} from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import type { DeliveryLocalReviewAdmission } from
  "../../src/scripts/review-gate/policy/delivery-local-review-admission.js";
import { ApprovedDispositionRecordSchema, currentApprovedDispositionNode } from
  "../../src/scripts/review-gate/core/advisory-records.js";
import {
  approveDispositionState,
  createDispositionSet,
  proposeDispositionSet,
} from "../../src/scripts/review-gate/core/dispositions.js";
import { createFixAuthorization } from "../../src/scripts/review-gate/core/fix-authorization.js";
import {
  createReviewRequirement,
  createReviewTarget,
} from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { createLocalReviewAdmission } from
  "../../src/scripts/review-gate/core/local-operation.js";
import { projectLocalReviewGuidance } from
  "../../src/scripts/review-gate/policy/local-review-guidance.js";
import { createLocalReviewSource } from
  "../../src/scripts/review-gate/core/local-review-source.js";
import type { LocalReviewState } from
  "../../src/scripts/review-gate/core/operation-state-schema.js";
import { bindReviewSourceReference } from
  "../../src/scripts/review-gate/core/review-source-reference.js";
import { LocalApprovedDispositionRecordStore } from
  "../../src/scripts/review-gate/hosts/local/disposition-record-store.js";
import { resolveRepositoryIdentity } from
  "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import { LocalReviewOperationStateStore } from
  "../../src/scripts/review-gate/hosts/local/operation-state-store.js";
import { LocalForwardReviewReceiptStore } from "../../src/scripts/review-gate/hosts/local/receipt-store.js";
import { createHostedAdmission, HostedRequestHandleSchema } from
  "../../src/scripts/review-gate/hosted/request.js";
import { createIntegrationCheckpointDependencies } from
  "../../src/scripts/integration/checkpoint-composition.js";
import { ReviewStatusCommandResultSchema } from "../../src/scripts/review-gate/status.js";
import {
  laneProgressOperationId,
  recordHostedRequestAdmission,
  acknowledgeHostedRequest,
  recordLaneAttempt,
  settleHostedAttemptFinding,
} from "../../src/scripts/review-gate/lane-progress.js";
import { deliveryThreeMemberStackPlanFixture } from "../fixtures/delivery-plan.js";
import { responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import {
  createHostedTerminalAttemptFixture,
  publishHostedTerminalProgressFixture,
} from "../fixtures/hosted-review.js";
import { HostedFindingSchema } from "../../src/scripts/review-gate/hosted/await.js";
import { CLI_PATH } from "../helpers/cli-spawn.js";
import { runHandlerAt, type HandlerRunResult } from "../helpers/handler.js";
import { createTempRepo } from "../helpers/integration.js";
import { removeGitBackedDirs, trackTestDirs } from "../helpers/temp-repo.js";
import { expectPinnedObservation } from "../helpers/pinned-observation.js";
import { selectStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-store-ports.js";
import { createProjectionFanOutDependencies } from "../../src/lib/store/projection/fan-out-binding.js";
import { withFanOut } from "../../src/lib/store/projection/with-fan-out.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { runArc as launchArc, runArcWithStdin as launchArcWithStdin } from "../e2e/helpers.js";
import { resolveRealProgram, writeFakeProgram } from "./fake-program.js";
import { localReviewResult } from "./in-process-review.js";
import { continuation, envelope, localPrepareRequest } from "./review-protocol.js";
import { timeLimit, type TimeLimit } from "./time-limit.js";
import {
  copyPreparedRepository,
  PREPARED_REMOTE_PATH,
  prepareRepositoryTemplate,
  type PreparedRepositoryTemplate,
} from "../helpers/prepared-repository.js";
import { LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";

const execFileAsync = promisify(execFile);
const basePath = process.env.PATH ?? "";
function deliveryHostedTerminal(input: {
  repositoryId: string;
  target: Parameters<typeof createHostedAdmission>[0]["target"];
  reviewTarget: Parameters<typeof createHostedAdmission>[0]["reviewTarget"];
  requirement: Parameters<typeof createHostedAdmission>[0]["requirement"];
  vehicle: Parameters<typeof createHostedAdmission>[0]["vehicle"];
  outcome: "clean" | "findings";
  logicalPass?: number;
  findings?: readonly unknown[];
  findingActions?: Parameters<typeof createHostedTerminalAttemptFixture>[0]["findingActions"];
  dispositionSetId?: string;
  settledFindingIds?: readonly string[];
  actorIdentity?: string;
}) {
  if (input.vehicle?.kind !== "delivery-member") throw new Error("delivery vehicle required");
  const admission = createHostedAdmission({
    schemaVersion: 1,
    repositoryId: input.repositoryId,
    lineage: {
      kind: "delivery-member",
      planId: input.vehicle.planId,
      deliverableId: input.vehicle.deliverableId,
      workUnitId: input.vehicle.workUnitId,
    },
    logicalPass: input.logicalPass ?? 1,
    sourceId: "codex-pr",
    target: input.target,
    requestedCoverage: "complete",
    vehicle: input.vehicle,
    reviewTarget: input.reviewTarget,
    requirement: input.requirement,
    actorIdentity: input.actorIdentity ?? "host-actor-1",
  });
  return createHostedTerminalAttemptFixture({
    admission,
    outcome: input.outcome,
    findings: input.findings?.map((finding) => HostedFindingSchema.parse(finding)),
    findingActions: input.findingActions,
    dispositionSetId: input.dispositionSetId,
    settledFindingIds: input.settledFindingIds,
  });
}

function approvedDispositionRecord<T extends {
  operationId: string;
  approvedDisposition: ReturnType<typeof approveDispositionState>;
  fixAuthorization: ReturnType<typeof createFixAuthorization> | null;
  source:
    | { kind: "hosted"; attemptRef: string; hostedResultId?: string }
    | { kind: "attested-local"; receiptRef: string; localSourceRef: string };
  errandFixResponse: null;
  deliveryMemberFixResponse: null;
}>(input: T) {
  const {
    approvedDisposition,
    fixAuthorization,
    errandFixResponse,
    deliveryMemberFixResponse,
    ...header
  } = input;
  const set = approvedDisposition.dispositionSet;
  const source = header.source.kind === "hosted"
    ? { ...header.source, hostedResultId: header.source.hostedResultId ?? set.resultDigest }
    : header.source;
  return ApprovedDispositionRecordSchema.parse({
    ...header,
    source,
    currentDispositionSetId: set.dispositionSetId,
    approvedDispositionLineage: [{
      approvedDisposition,
      responsePolicyRequest: responsePolicyRequestFixture({
        headSha: fixAuthorization?.oldHeadSha ?? "a".repeat(40),
        sourceId: source.kind === "hosted" ? "codex-pr" : "delegated-agent",
        reviewOperationId: input.operationId,
        standardReview: {
          obligation: "required",
          reasons: ["sensitive-change-set"],
          rubricVersion: set.rubricVersion ?? "standard-review/v1",
          rubricDigest: set.rubricDigest ?? canonicalDigest({ rubric: "standard" }),
          retrigger: "full-final",
          count: 1,
        },
      }),
      fixAuthorization,
      errandFixResponse,
      deliveryMemberFixResponse,
      predecessorDispositionSetId: null,
      successorDispositionSetId: null,
    }],
  });
}

const initializedShape = { kind: "remote-bearing", key: "delivery-position-initialized-v1" } as const;
const initializedTemplates = new Map<boolean, Promise<PreparedRepositoryTemplate>>();

/** Test project that should own one registered delivery-position case. */
export type DeliveryPositionSuiteMode = "integration" | "e2e";

const E2E_CASES = new Set([
  "re-enters and acknowledges a settled review-fix verification after response loss",
  "returns settled review and closes shipped publication refresh after terminal rebind",
  "returns settled review to the highest landed teardown after terminal rebind",
  "drives a registered review correction through superseded verification to hosted review",
  "stops a delivery member review when its brief carried a preferred fix",
]);

interface HandlerInvocationOptions {
  timeout?: TimeLimit;
  env?: Record<string, string>;
}

interface CaseState {
  signal: AbortSignal;
  inRepo: boolean;
  path?: string;
  trackDir: ReturnType<typeof trackTestDirs>;
}

// a cut case can still reach a handler or fixture after a later case has started
const caseState = new AsyncLocalStorage<CaseState | undefined>();

function caseEnvironment(overrides?: Readonly<Record<string, string>>): Record<string, string> {
  return { [IN_REPO_STORE_OVERRIDE]: onStore() ? "" : "1", PATH: caseState.getStore()?.path ?? basePath, ...overrides };
}

function runBuiltArc(args: string[], cwd: string, options: HandlerInvocationOptions): Promise<HandlerRunResult> {
  return launchArc(args, cwd, { ...options, env: caseEnvironment(options.env) });
}

function runBuiltArcWithStdin(
  args: string[], cwd: string, input: string, options: HandlerInvocationOptions,
): Promise<HandlerRunResult> {
  return launchArcWithStdin(args, cwd, input, { ...options, env: caseEnvironment(options.env) });
}

const deliveryCommands: Readonly<Record<string, DeliveryExecutionCommand>> = {
  "delivery position": "position",
  "delivery reconcile": "reconcile",
  "delivery native link": "native-link",
  "delivery native unlink": "native-unlink",
  "delivery refresh plan": "refresh-plan",
  "delivery refresh execute": "refresh-execute",
  "delivery refresh adopt": "refresh-adopt",
  "delivery review-fix plan": "review-fix-plan",
  "delivery review-fix continue": "review-fix-continue",
  "delivery review-fix acknowledge": "review-fix-acknowledge",
};

function machineContext() {
  return resolveProcessInteractionContext({ noInput: false, machineReadable: true, yes: "absent" });
}

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd });
  return stdout.trim();
}

/** Drive CLI-produced option values through their public handler seam. */
async function runArc(
  args: string[],
  cwd: string,
  options: HandlerInvocationOptions = {},
): Promise<HandlerRunResult> {
  return runHandlerAt(cwd, async () => {
    const command = args.join(" ");
    if (command === "init --yes --name delivery-position") {
      await handleInit({ yes: true, name: "delivery-position" },
        makeInteractionContext({ noInput: true, yes: "compatibility" }));
      return;
    }
    if (command === "status --session-init --json") {
      await handleStatus(undefined, { sessionInit: true, json: true }, machineContext());
      return;
    }
    if (command === "locus --json") {
      await handleLocus({ json: true });
      return;
    }
    if (args[0] === "attest" && args[2] === "--json" && args[1] !== undefined) {
      await handleAttest(args[1], { json: true }, machineContext());
      return;
    }
    if (args[0] === "review" && args[1] === "status" && args[2] === "--work-unit"
      && args[3] !== undefined && args[4] === undefined) {
      await handleReviewStatus({ workUnit: args[3] }, machineContext());
      return;
    }
    throw new Error(`Unsupported handler command: ${command}`);
  }, { env: caseEnvironment(options.env), signal: caseState.getStore()?.signal });
}

/** Drive an explicit-stdin CLI request through the matching public handler seam. */
async function runArcWithStdin(
  args: string[],
  cwd: string,
  input: string,
  options: HandlerInvocationOptions = {},
): Promise<HandlerRunResult> {
  return runHandlerAt(cwd, async () => {
    const path = args.filter((arg) => arg !== "-").join(" ");
    const readText = async () => input;
    if (path === "delivery entry inspect") {
      await handleDeliveryEntryInspect({ input: "-" }, machineContext(), { readText });
      return;
    }
    const deliveryCommand = deliveryCommands[path];
    if (deliveryCommand !== undefined) {
      await handleDeliveryExecution(
        deliveryCommand,
        { input: "-" },
        machineContext(),
        { readText },
      );
      return;
    }
    if (path === "review terminus accept") {
      await handleReviewTerminusAccept("-", machineContext(), { readText });
      return;
    }
    if (path === "review local prepare") {
      await handleReviewLocalPrepare("-", { readText });
      return;
    }
    if (path === "review local resume") {
      await handleReviewLocalResume("-", { readText });
      return;
    }
    if (path === "review local attest") {
      await handleReviewLocalAttest("-", { readText });
      return;
    }
    if (args[0] === "candidate" && args[1] === "applicability" && args[2] === "resolve"
      && args[3] !== undefined) {
      await handleCandidateApplicabilityResolve(args[3], "-", machineContext(), { readText });
      return;
    }
    throw new Error(`Unsupported handler command: ${path}`);
  }, { env: caseEnvironment(options.env), signal: caseState.getStore()?.signal });
}

/** Whether the running case composes the ref store, as every case does but those that inspect the delivery entry.
 * @returns True on the ref store.
 */
function onStore(): boolean {
  return caseState.getStore()?.inRepo !== true;
}

/**
 * keep the in-repo store for a case that commits its work unit's meta and Candidate records to the branch, which the
 * ref store refuses as tracked state
 */
function useInRepoDeliveryEntry(): void {
  caseState.getStore()!.inRepo = true;
}

function checkpointDependencies(cwd: string) {
  const exec = createExecaGitExec();
  const store = selectStore(createDefaultStorePorts({ checkoutRoot: cwd, exec }), caseEnvironment());
  return createIntegrationCheckpointDependencies({
    cwd, exec, store: withFanOut(store, createProjectionFanOutDependencies(cwd)),
  });
}

/** The initialized repository the running store's cases copy, prepared once per store. */
function initializedTemplate(): Promise<PreparedRepositoryTemplate> {
  const store = onStore();
  // the first case to request a template can be cut while other cases still need the build
  const prepared = initializedTemplates.get(store) ?? caseState.run(undefined, () => prepareRepositoryTemplate(initializedShape, async () => {
    const repository = await createTempRepo("arc-delivery-position-template-");
    const initialized = await runArc(["init", "--yes", "--name", "delivery-position"], repository, {
      env: { [IN_REPO_STORE_OVERRIDE]: store ? "" : "1" },
    });
    expect(initialized.exitCode, initialized.stderr).toBe(0);
    const localArcBin = join(repository, "node_modules", ".bin");
    await mkdir(localArcBin, { recursive: true });
    await writeFakeProgram(localArcBin, "arc", { runtime: "shell", basePath, body: [
      `exec ${quoteShellArgument(process.execPath)} ${quoteShellArgument(CLI_PATH)} "$@"`,
      "",
    ].join("\n") });
    await writeFile(join(repository, ".git", "info", "exclude"), ".arc-fixture/\n", { flag: "a" });
    await git(repository, ["add", "-A"]);
    await git(repository, ["commit", "-m", "init"]);
    const remote = join(repository, PREPARED_REMOTE_PATH);
    await mkdir(join(repository, ".arc-fixture"), { recursive: true });
    await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
    await git(repository, ["remote", "add", "origin", remote]);
    await git(repository, ["config", `url.${remote}.insteadOf`, "git@github.com:owner/repo.git"]);
    await git(repository, ["remote", "set-url", "origin", "git@github.com:owner/repo.git"]);
    return repository;
  }));
  initializedTemplates.set(store, prepared);
  return prepared;
}

afterAll(async () => {
  // a template whose setup failed must not keep the others from removal, and its failure stays reported
  const templates = await Promise.allSettled([...initializedTemplates.values()]);
  await removeGitBackedDirs(templates.flatMap(template => template.status === "fulfilled" ? [template.value.root] : []));
  const failed = templates.flatMap(template => template.status === "rejected" ? [template.reason] : []);
  if (failed.length > 0) throw new AggregateError(failed, "A store template failed to initialize.");
});

function quoteShellArgument(value: string): string {
  return `'${value.split(sep).join("/").replaceAll("'", `'"'"'`)}'`;
}

function memberSnapshot(state: DeliveryStateV1, index: number) {
  const member = state.members[index];
  if (member === undefined) throw new Error("position fixture member is missing");
  return {
    deliverableId: member.deliverableId,
    ref: member.ref,
    changeRequest: member.changeRequest,
    coordinates: member.coordinates,
  };
}

type ActiveOperationScenario =
  | "review-fix"
  | "native"
  | "provider-refresh-partial"
  | "landed-prefix"
  | "landed-nonterminal"
  | "registered-current"
  | "terminal-authoring"
  | "registered-terminal-authoring"
  | "registered-local-terminal-authoring"
  | "registered-current"
  | "selected-change-settled"
  | "selected-change-external-refresh"
  | "selected-change-terminal-authoring-before"
  | "selected-change-terminal-authoring-applied";

/** Produce an initialized repository with canonical delivery plan and execution state. */
export async function positionFixture(
  activeOperation?: ActiveOperationScenario,
  options: { reviewChunkingThresholdLines?: number; memberTwoLineCount?: number } = {},
) {
  // the standalone caller enters directly from its test body, before its first await
  const trackDir = caseState.getStore()?.trackDir ?? trackTestDirs(TestRunner.getCurrentTest()!.context);
  const repository = trackDir(await copyPreparedRepository(await initializedTemplate(), initializedShape));
  if (options.reviewChunkingThresholdLines !== undefined) {
    const configPath = join(repository, ".arc", "system", "arc-config.yml");
    const initialConfig = await readFile(configPath, "utf8");
    const configured = initialConfig.replace(
      /^changeset\.advisory_threshold_lines:.*$/mu,
      `changeset.advisory_threshold_lines: ${options.reviewChunkingThresholdLines}`,
    );
    expect(configured).not.toBe(initialConfig);
    await writeFile(configPath, configured, "utf8");
    await git(repository, ["add", ".arc/system/arc-config.yml"]);
    await git(repository, ["commit", "--amend", "--no-edit"]);
  }
  const targetHead = await git(repository, ["rev-parse", "HEAD"]);
  const targetTree = await git(repository, ["rev-parse", "HEAD^{tree}"]);
  await writeFile(join(repository, "member-one.txt"), "member one\n");
  await git(repository, ["add", "member-one.txt"]);
  await git(repository, ["commit", "-m", "member one"]);
  const firstHead = await git(repository, ["rev-parse", "HEAD"]);
  const firstTree = await git(repository, ["rev-parse", "HEAD^{tree}"]);
  await writeFile(
    join(repository, "member-two.txt"),
    options.memberTwoLineCount === undefined
      ? "member two\n"
      : `${Array.from(
          { length: options.memberTwoLineCount },
          (_, index) => `member two ${index + 1}`,
        ).join("\n")}\n`,
  );
  await git(repository, ["add", "member-two.txt"]);
  await git(repository, ["commit", "-m", "member two"]);
  const secondHead = await git(repository, ["rev-parse", "HEAD"]);
  const secondTree = await git(repository, ["rev-parse", "HEAD^{tree}"]);
  await writeFile(join(repository, "member-three.txt"), "member three\n");
  await git(repository, ["add", "member-three.txt"]);
  await git(repository, ["commit", "-m", "member three"]);
  const thirdHead = await git(repository, ["rev-parse", "HEAD"]);
  const thirdTree = await git(repository, ["rev-parse", "HEAD^{tree}"]);
  await writeFile(join(repository, "reopened-work.txt"), "append-only terminal authoring\n");
  await git(repository, ["add", "reopened-work.txt"]);
  await git(repository, ["commit", "-m", "continue terminal authoring"]);
  const advancedThirdHead = await git(repository, ["rev-parse", "HEAD"]);
  const refreshedFirstHead = await git(repository, [
    "commit-tree", firstTree, "-p", targetHead, "-m", "refreshed member one",
  ]);
  const refreshedSecondHead = await git(repository, [
    "commit-tree", secondTree, "-p", refreshedFirstHead, "-m", "refreshed member two",
  ]);
  const selectedFirstHead = await git(repository, [
    "commit-tree", firstTree, "-p", firstHead, "-m", "selected member review fix",
  ]);
  const selectedSecondHead = await git(repository, [
    "commit-tree", secondTree, "-p", firstHead, "-m", "selected second member review fix",
  ]);
  const refreshedSecondAfterSelected = await git(repository, [
    "commit-tree", secondTree, "-p", selectedFirstHead, "-m", "refresh dependent member",
  ]);
  const selectedChangeSettled = activeOperation === "selected-change-settled"
    || activeOperation === "selected-change-external-refresh";
  const registeredCurrent = activeOperation === "registered-current";
  const firstBranch = selectedChangeSettled || registeredCurrent ? "delivery/member-1" : "member-1";
  const secondBranch = selectedChangeSettled || registeredCurrent ? "delivery/member-2" : "member-2";
  const publishedFirstHead = activeOperation === "provider-refresh-partial"
    ? refreshedFirstHead
    : activeOperation === "selected-change-terminal-authoring-applied"
      || activeOperation === "selected-change-settled"
      || activeOperation === "selected-change-external-refresh"
      ? selectedFirstHead
      : firstHead;
  const publishedSecondHead = activeOperation === "selected-change-external-refresh"
    ? refreshedSecondAfterSelected
    : activeOperation === "registered-local-terminal-authoring"
      ? selectedSecondHead
    : secondHead;
  const terminalAuthoring = activeOperation === "terminal-authoring"
    || activeOperation === "registered-terminal-authoring"
    || activeOperation === "registered-local-terminal-authoring"
    || activeOperation === "selected-change-settled"
    || activeOperation === "selected-change-external-refresh"
    || activeOperation === "selected-change-terminal-authoring-before"
    || activeOperation === "selected-change-terminal-authoring-applied";
  const publishedThirdHead = terminalAuthoring
    && activeOperation !== "registered-local-terminal-authoring"
    ? advancedThirdHead
    : thirdHead;
  await git(repository, [
    "push", "origin",
    `${activeOperation === "landed-nonterminal" ? secondHead : targetHead}:refs/heads/main`,
    `${publishedFirstHead}:refs/heads/${firstBranch}`,
    `${publishedSecondHead}:refs/heads/${secondBranch}`,
    `${publishedThirdHead}:refs/heads/member-3`,
  ]);
  if (firstBranch.startsWith("delivery/") && secondBranch.startsWith("delivery/")) {
    await git(repository, ["update-ref", `refs/heads/${firstBranch}`, publishedFirstHead]);
    await git(repository, ["update-ref", `refs/heads/${secondBranch}`, publishedSecondHead]);
  }
  if (activeOperation === "selected-change-external-refresh") {
    await git(repository, ["update-ref", `refs/heads/${firstBranch}`, selectedFirstHead]);
    await git(repository, ["update-ref", `refs/heads/${secondBranch}`, secondHead]);
    await git(repository, ["checkout", "-b", "member-3", advancedThirdHead]);
  } else if (activeOperation === "registered-local-terminal-authoring") {
    await git(repository, ["checkout", "-B", "member-3", advancedThirdHead]);
  }

  const plan = deliveryThreeMemberStackPlanFixture();
  const state = DeliveryStateV1Schema.parse({
    schemaVersion: 1,
    semanticsVersion: "delivery-state/v1",
    planId: plan.planId,
    workUnitId: plan.workUnitId,
    boundPlan: { planRevision: plan.planRevision, planDigest: plan.planDigest },
    target: { ref: "refs/heads/main", coordinates: { head: targetHead, tree: targetTree } },
    members: [
      {
        deliverableId: plan.members[0]!.deliverableId,
        ref: `refs/heads/${firstBranch}`,
        changeRequest: { providerId: "github", changeRequestId: "401" },
        coordinates: {
          base: targetHead,
          head: selectedChangeSettled ? selectedFirstHead : firstHead,
          tree: firstTree,
        },
      },
      {
        deliverableId: plan.members[1]!.deliverableId,
        ref: `refs/heads/${secondBranch}`,
        changeRequest: { providerId: "github", changeRequestId: "402" },
        coordinates: {
          base: firstHead,
          head: activeOperation === "registered-local-terminal-authoring" ? selectedSecondHead : secondHead,
          tree: secondTree,
        },
      },
      {
        deliverableId: plan.members[2]!.deliverableId,
        ref: "refs/heads/member-3",
        changeRequest: terminalAuthoring || registeredCurrent || activeOperation === "landed-nonterminal"
          ? { providerId: "github", changeRequestId: "403" }
          : null,
        coordinates: { base: secondHead, head: thirdHead, tree: thirdTree },
      },
    ],
    activeOperation: null,
    pendingReviewFixVerification: null,
  });
  const publisher = new RepositoryGitCommonStatePublisher(createExecaGitExec(), repository);
  const plans = new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec);
  const states = new RepositoryDeliveryStateStore(publisher);
  expect(await plans.publishCurrent(plan.planId, plan, null)).toMatchObject({ status: "ok" });
  expect(await states.publish(plan.planId, state, 0)).toMatchObject({ status: "ok" });

  if (activeOperation === "review-fix") {
    const before = { target: state.target, members: [memberSnapshot(state, 0)] };
    const reserved = reserveDeliveryOperation({ revision: 1, value: state }, plan, {
      operationId: "interrupted-position-operation",
      kind: "rewrite",
      mode: "review-fix",
      affectedDeliverableIds: [state.members[0]!.deliverableId],
      expectedStateRevision: 1,
      before,
      requested: before,
    });
    expect(reserved.status).toBe("reserved");
    if (reserved.status !== "reserved") throw new Error("position fixture reservation refused");
    expect(await states.publish(plan.planId, reserved.state, 1)).toMatchObject({ status: "ok" });
  } else if (activeOperation === "native") {
    const members = state.members.slice(0, -1).map((_, index) => memberSnapshot(state, index));
    const top = members.at(-1);
    if (top?.changeRequest === null || top?.changeRequest === undefined || top.coordinates === null) {
      throw new Error("position fixture native member must be fully bound");
    }
    const snapshot = { target: state.target, members };
    const reserved = reserveDeliveryOperation({ revision: 1, value: state }, plan, {
      operationId: "interrupted-native-position-operation",
      kind: "land",
      mode: "native",
      nativeArm: "linked-atomic",
      affectedDeliverableIds: members.map(({ deliverableId }) => deliverableId),
      expectedStateRevision: 1,
      before: snapshot,
      requested: snapshot,
      effect: {
        providerId: "github",
        repository: "owner/repo",
        changeRequestId: top.changeRequest.changeRequestId,
        headSha: top.coordinates.head,
        baseRef: "main",
        targetRef: "refs/heads/main",
        strategy: "merge",
        mergePolicy: {
          repository: "owner/repo",
          stackPosition: "intermediate",
          method: "merge",
          allowedMethods: ["merge"],
          policyFingerprint: `sha256:${"a".repeat(64)}`,
        },
      },
    });
    expect(reserved.status).toBe("reserved");
    if (reserved.status !== "reserved") throw new Error("position fixture native reservation refused");
    expect(await states.publish(plan.planId, reserved.state, 1)).toMatchObject({ status: "ok" });
  } else if (activeOperation === "provider-refresh-partial") {
    const derived = deriveDeliveryProviderRefreshSubject({
      plan,
      state,
      facts: { target: state.target, members: state.members, landedDeliverableIds: [] },
    });
    if (derived.status !== "derived") throw new Error("position fixture refresh subject must derive");
    const requested = {
      target: derived.subject.before.target,
      members: derived.subject.before.members.map((member, index) => ({
        ...member,
        coordinates: member.coordinates === null ? null : {
          base: index === 0 ? targetHead : refreshedFirstHead,
          head: index === 0 ? refreshedFirstHead : refreshedSecondHead,
          tree: index === 0 ? firstTree : secondTree,
        },
      })),
    };
    const reserved = reserveDeliveryOperation({ revision: 1, value: state }, plan, {
      operationId: "interrupted-provider-refresh-position-operation",
      kind: "rewrite",
      mode: "provider-refresh",
      affectedDeliverableIds: derived.subject.affectedDeliverableIds,
      expectedStateRevision: 1,
      before: derived.subject.before,
      requested,
    });
    expect(reserved.status).toBe("reserved");
    if (reserved.status !== "reserved") throw new Error("position fixture refresh reservation refused");
    expect(await states.publish(plan.planId, reserved.state, 1)).toMatchObject({ status: "ok" });
  } else if (activeOperation === "selected-change-terminal-authoring-before"
    || activeOperation === "selected-change-terminal-authoring-applied") {
    const before = { target: state.target, members: [memberSnapshot(state, 0)] };
    const requested = {
      target: state.target,
      members: [{
        ...memberSnapshot(state, 0),
        coordinates: { base: targetHead, head: selectedFirstHead, tree: firstTree },
      }],
    };
    const reserved = reserveDeliveryOperation({ revision: 1, value: state }, plan, {
      operationId: "interrupted-selected-change-operation",
      kind: "rewrite",
      mode: "selected-change",
      affectedDeliverableIds: [state.members[0]!.deliverableId],
      expectedStateRevision: 1,
      before,
      requested,
    });
    expect(reserved.status).toBe("reserved");
    if (reserved.status !== "reserved") throw new Error("selected-change fixture reservation refused");
    expect(await states.publish(plan.planId, reserved.state, 1)).toMatchObject({ status: "ok" });
  }

  const fakeBin = trackDir(await mkdtemp(join(tmpdir(), "arc-delivery-position-fake-bin-")));
  const request = (
    number: number,
    headRef: string,
    headSha: string,
    baseRef: string,
    state: "open" | "merged" = "open",
  ) => JSON.stringify({
    number,
    state: state === "merged" ? "closed" : "open",
    merged: state === "merged",
    draft: true,
    head: { ref: headRef, sha: headSha, repo: { full_name: "owner/repo" } },
    base: { ref: baseRef, repo: { full_name: "owner/repo" } },
    merge_commit_sha: state === "merged" ? headSha : null,
  });
  const registeredStack = JSON.stringify([{
    number: 901,
    base: { ref: "main" },
    pull_requests: [
      JSON.parse(request(401, firstBranch, "%s", "main")) as unknown,
      JSON.parse(request(402, secondBranch, "%s", firstBranch)) as unknown,
      JSON.parse(request(403, "member-3", "%s", secondBranch)) as unknown,
    ],
  }]);
  const registeredFirstReviewTarget = JSON.stringify([{
    number: 401,
    url: "https://example.test/401",
    state: activeOperation === "landed-nonterminal" ? "MERGED" : "OPEN",
    baseRefName: "main",
    headRefName: firstBranch,
    headRefOid: "%s",
  }]);
  const registeredSecondReviewTarget = JSON.stringify([{
    number: 402,
    url: "https://example.test/402",
    state: activeOperation === "landed-nonterminal" ? "MERGED" : "OPEN",
    baseRefName: firstBranch,
    headRefName: secondBranch,
    headRefOid: "%s",
  }]);
  const registeredThirdReviewTarget = JSON.stringify([{
    number: 403,
    url: "https://example.test/403",
    state: "OPEN",
    baseRefName: activeOperation === "landed-nonterminal" ? "main" : secondBranch,
    headRefName: "member-3",
    headRefOid: "%s",
  }]);
  const fakeProgramBasePath = basePath
    .split(delimiter)
    .filter((entry) => !entry.replaceAll("\\", "/").endsWith("/node_modules/.bin"))
    .join(delimiter);
  const realGit = quoteShellArgument(resolveRealProgram("git", fakeProgramBasePath));
  const ghBody = [
    "if [ -n \"${ARC_FAKE_GH_LOG:-}\" ]; then printf '%s\\n' \"$*\" >> \"$ARC_FAKE_GH_LOG\"; fi",
    `git() { ${realGit} "$@"; }`,
    "remote_head() {",
    "  git ls-remote origin \"refs/heads/$1\" | while IFS=\"$(printf '\\t')\" read -r oid ref; do",
    "    printf '%s\\n' \"$oid\"",
    "  done",
    "}",
    "if [ \"$1\" = \"stack\" ]; then",
    "  case \"$2\" in",
    "    --version) printf '%s\\n' 'gh stack test'; exit 0 ;;",
    "    checkout)",
    "      git fetch origin '+refs/heads/" + firstBranch + ":refs/heads/" + firstBranch + "' "
      + "'+refs/heads/" + secondBranch + ":refs/heads/" + secondBranch + "' "
      + "'+refs/heads/main:refs/heads/main' >/dev/null 2>&1 || exit 1",
    "      exit 0",
    "      ;;",
    "    rebase)",
    "      first=$(git rev-parse 'refs/heads/" + firstBranch + "') || exit 1",
    "      member_two_blob=$(git rev-parse 'refs/heads/" + secondBranch + ":member-two.txt') || exit 1",
    "      git read-tree \"$first^{tree}\" || exit 1",
    "      git update-index --add --cacheinfo 100644,\"$member_two_blob\",member-two.txt || exit 1",
    "      second_tree=$(git write-tree) || exit 1",
    "      second=$(printf '%s\\n' 'provider refresh member two' | git -c user.name=test -c user.email=test@example.com commit-tree \"$second_tree\" -p \"$first\") || exit 1",
    "      git update-ref 'refs/heads/" + secondBranch + "' \"$second\" || exit 1",
    "      exit 0",
    "      ;;",
    "    view)",
    "      first=$(git rev-parse 'refs/heads/" + firstBranch + "') || exit 1",
    "      second=$(git rev-parse 'refs/heads/" + secondBranch + "') || exit 1",
    "      first_base=$(git rev-parse 'refs/heads/main') || exit 1",
    "      second_base=$first",
    "      printf '{\"trunk\":\"main\",\"currentBranch\":\"" + firstBranch + "\",\"branches\":["
      + "{\"name\":\"" + firstBranch + "\",\"head\":\"%s\",\"base\":\"%s\",\"isCurrent\":true,"
      + "\"isMerged\":false,\"isQueued\":false,\"needsRebase\":false,\"pr\":{\"number\":401,"
      + "\"url\":\"https://example.test/401\",\"state\":\"OPEN\"}},"
      + "{\"name\":\"" + secondBranch + "\",\"head\":\"%s\",\"base\":\"%s\",\"isCurrent\":false,"
      + "\"isMerged\":false,\"isQueued\":false,\"needsRebase\":false,\"pr\":{\"number\":402,"
      + "\"url\":\"https://example.test/402\",\"state\":\"OPEN\"}}]}\\n' "
      + "\"$first\" \"$first_base\" \"$second\" \"$second_base\"",
    "      exit 0",
    "      ;;",
    "    *) echo \"unexpected gh stack invocation: $*\" >&2; exit 1 ;;",
    "  esac",
    "fi",
    "if [ \"$1\" = \"repo\" ] && [ \"$2\" = \"view\" ]; then",
    "  printf '%s\\n' '{\"nameWithOwner\":\"owner/repo\"}'; exit 0",
    "fi",
    "if [ \"$1\" = \"pr\" ] && [ \"$2\" = \"list\" ]; then",
    activeOperation === "registered-current" || activeOperation === "landed-nonterminal"
      ? [
        "  case \"$*\" in",
        `    *"--head ${firstBranch}"*) printf '${registeredFirstReviewTarget}\\n' `
          + `"$(remote_head '${firstBranch}')" ;;`,
        `    *"--head ${secondBranch}"*) printf '${registeredSecondReviewTarget}\\n' `
          + `"$(remote_head '${secondBranch}')" ;;`,
        `    *"--head member-3"*) printf '${registeredThirdReviewTarget}\\n' `
          + `"$(remote_head 'member-3')" ;;`,
        "    *) printf '%s\\n' '[]' ;;",
        "  esac",
        "  exit 0",
      ].join("\n")
      : "  echo \"unexpected gh pr list invocation: $*\" >&2; exit 1",
    "fi",
    "if [ \"$1\" = \"pr\" ] && [ \"$2\" = \"checks\" ]; then",
    "  printf '%s\\n' '[]'; exit 0",
    "fi",
    "if [ \"$1\" = \"api\" ] && [ \"$2\" = \"--paginate\" ] && [ \"$3\" = \"--slurp\" ]; then",
    "  printf '%s\\n' '[[]]'; exit 0",
    "fi",
    "if [ \"${ARC_FAKE_TARGET_UNAVAILABLE:-0}\" = \"1\" ]; then exit 1; fi",
    "if [ \"${ARC_FAKE_CLOSEOUT:-0}\" = \"1\" ]; then",
    "  case \"$2\" in",
    "    repos/owner/repo/pulls/403)",
    `      printf '%s\\n' '${request(403, "member-3", thirdHead, "main", "merged")}'`,
    "      exit 0",
    "      ;;",
    "    *) echo \"unexpected closeout gh invocation: $*\" >&2; exit 1 ;;",
    "  esac",
    "fi",
    "if [ \"${ARC_FAKE_MERGE_ADMISSION:-0}\" = \"1\" ]; then",
    "  case \"$2\" in",
    "    repos/owner/repo/pulls/403)",
    "      base_head=$(remote_head 'main')",
    "      head_ref=${ARC_FAKE_TERMINAL_REF:-member-3}",
    "      head_head=$(remote_head \"$head_ref\")",
    `      printf '{"number":403,"state":"open","merged":false,"draft":true,`
      + `"head":{"ref":"%s","sha":"%s","repo":{"full_name":"owner/repo"}},`
      + `"base":{"ref":"main","sha":"%s","repo":{"full_name":"owner/repo"}},`
      + `"mergeable":true,"merge_commit_sha":"${"f".repeat(40)}"}\\n' `
      + `"$head_ref" "$head_head" "$base_head"`,
    "      exit 0",
    "      ;;",
    `    repos/owner/repo/commits/${"f".repeat(40)})`,
    "      base_head=$(remote_head 'main')",
    "      head_ref=${ARC_FAKE_TERMINAL_REF:-member-3}",
    "      head_head=$(remote_head \"$head_ref\")",
    "      printf '{\"parents\":[{\"sha\":\"%s\"},{\"sha\":\"%s\"}]}\\n' \"$base_head\" \"$head_head\"",
    "      exit 0",
    "      ;;",
    "  esac",
    "fi",
    "case \"$2\" in",
    "  repos/owner/repo)",
    "    printf '%s\\n' '{\"allow_merge_commit\":true,\"allow_rebase_merge\":false,\"allow_squash_merge\":false}'",
    "    ;;",
    "  repos/owner/repo/git/ref/heads/main)",
    "    printf '{\"object\":{\"sha\":\"%s\"}}\\n' \"$(remote_head 'main')\"",
    "    ;;",
    `  repos/owner/repo/git/commits/${targetHead})`,
    `    printf '%s\\n' '${JSON.stringify({ tree: { sha: targetTree } })}'`,
    "    ;;",
    `  repos/owner/repo/git/commits/${secondHead})`,
    `    printf '%s\\n' '${JSON.stringify({ tree: { sha: secondTree } })}'`,
    "    ;;",
    "  repos/owner/repo/git/commits/*)",
    "    commit=${2##*/}",
    "    tree=$(git rev-parse \"$commit^{tree}\") || exit 1",
    "    printf '{\"tree\":{\"sha\":\"%s\"}}\\n' \"$tree\"",
    "    ;;",
    "  repos/owner/repo/branches/main|"
      + "repos/owner/repo/branches/delivery%2Fmember-1|"
      + "repos/owner/repo/branches/delivery%2Fmember-2|"
      + "repos/owner/repo/branches/member-1|"
      + "repos/owner/repo/branches/member-2|"
      + "repos/owner/repo/branches/member-3)",
    "    printf '%s\\n' '{}';;",
    "  repos/owner/repo/pulls/401)",
    activeOperation === "landed-prefix" || activeOperation === "landed-nonterminal"
      ? `    printf '%s\\n' '${request(401, firstBranch, publishedFirstHead, "main", "merged")}'`
      : `    printf '${request(401, firstBranch, "%s", "main")}\\n' "$(remote_head '${firstBranch}')"`,
    "    ;;",
    "  repos/owner/repo/pulls/402)",
    activeOperation === "landed-nonterminal"
      ? `    printf '%s\\n' '${request(402, secondBranch, publishedSecondHead, firstBranch, "merged")}'`
      : `    printf '${request(
        402,
        secondBranch,
        "%s",
        activeOperation === "landed-prefix" ? "main" : firstBranch,
      )}\\n' "$(remote_head '${secondBranch}')"`,
    "    ;;",
    "  repos/owner/repo/pulls/403)",
    "    if [ -n \"${ARC_FAKE_TERMINAL_REF:-}\" ]; then",
    `      printf '${request(
      403,
      "%s",
      "%s",
      activeOperation === "landed-nonterminal" ? "main" : secondBranch,
    )}\\n' `
      + `"$ARC_FAKE_TERMINAL_REF" "$(remote_head "$ARC_FAKE_TERMINAL_REF")"`,
    "    else",
    `      printf '${request(
      403,
      "member-3",
      "%s",
      activeOperation === "landed-nonterminal" ? "main" : secondBranch,
    )}\\n' "$(remote_head 'member-3')"`,
    "    fi",
    "    ;;",
    "  repos/owner/repo/stacks)",
    activeOperation === "registered-terminal-authoring"
      || activeOperation === "registered-local-terminal-authoring"
      || activeOperation === "registered-current"
      || activeOperation === "selected-change-settled"
      || activeOperation === "selected-change-external-refresh"
      ? `    printf '${registeredStack}\\n' "$(remote_head '${firstBranch}')" `
        + `"$(remote_head '${secondBranch}')" "$(remote_head 'member-3')"`
      : "    printf '%s\\n' '[]'",
    "    ;;",
    "  *) echo \"unexpected gh invocation: $*\" >&2; exit 1 ;;",
    "esac",
    "",
  ].join("\n");
  await writeFakeProgram(fakeBin, "gh", { runtime: "shell", basePath: fakeProgramBasePath, body: ghBody });
  const gitBody = [
    "if [ \"${ARC_FAKE_SMALL_REVIEW_NUMSTAT:-0}\" = \"1\" ]; then",
    "  for argument in \"$@\"; do",
    "    if [ \"$argument\" = \"--numstat\" ]; then",
    "      printf '1\\t0\\tmember-three.txt\\0'",
    "      exit 0",
    "    fi",
    "  done",
    "fi",
    `exec ${realGit} "$@"`,
    "",
  ].join("\n");
  const PATH = await writeFakeProgram(fakeBin, "git", { runtime: "shell", basePath: fakeProgramBasePath, body: gitBody });
  const currentCase = caseState.getStore();
  if (currentCase !== undefined) currentCase.path = PATH;
  return {
    repository,
    plan,
    states,
    selectedFirstHead,
    env: { PATH },
    request: JSON.stringify({ planId: plan.planId, repository: "owner/repo", remote: "origin" }),
  };
}

/** Give a registered stack a verified terminal Candidate and a reservation for member reviews. */
async function memberReviewFixture() {
  useInRepoDeliveryEntry();
  const fixture = await positionFixture("registered-current");
  const { repository, plan } = fixture;
  const { workUnitId } = plan;
  const branch = "member-3";
  await git(repository, ["switch", "-c", branch, "origin/member-3"]);
  await git(repository, ["branch", "-f", "main", "origin/main"]);
  const { revision, subject } = await collectCandidateSubjectTarget({
    cwd: repository, name: workUnitId, baseBranch: "main", exec: createExecaGitExec(),
  });
  const attestation = createCandidateAttestation({
    workUnit: workUnitId, subject, baseRevision: revision, attestedBy: "test-user",
    attestedAt: "2026-08-31T12:00:00.000Z", verificationEvidenceRef: "verification://member-review",
  });
  const activeDir = join(repository, ".arc", "active");
  const taskList = `tasks-${workUnitId}.md`;
  await mkdir(activeDir, { recursive: true });
  await writeFile(join(activeDir, taskList), `# Task List: ${workUnitId}\n\n${renderDeliveryPlanSection(plan)}\n`);
  await writeFile(join(activeDir, `meta-${workUnitId}.md`), makeMetaFixture(workUnitId, {
    owner: "test-user", state: "Integrating", branch, workClass: "Heavy", taskList,
    candidateId: attestation.candidateId, currentWorkflow: "integrate-work-unit",
  }));
  await writeCandidateRecord(repository, workUnitId, { schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    attestation, subject, transitions: [], lineageAttestations: [] }, null);
  const { rubricVersion, rubricDigest } = projectLocalReviewGuidance().projection;
  await writeSubmissionBoundary(repository, projectPublicationBoundary({
    workUnit: workUnitId, branch, candidateId: attestation.candidateId, candidateSubjectDigest: subject.subjectDigest,
    reservation: {
      schemaVersion: 1,
      semanticsVersion: "standard-review-reservation/v1",
      reservationId: canonicalDigest({ planId: plan.planId }),
      sources: ["delegated-agent"],
      target: { kind: "delivery", repository: "owner/repo", workUnitId, planId: plan.planId },
      obligation: { obligation: "required", reasons: ["sensitive-change-set"], rubricVersion, rubricDigest,
        retrigger: "full-final", count: 1 },
    },
    changeRequest: { repository: "owner/repo", pullRequest: 403 },
  }, 1), null);
  await git(repository, ["add", ".arc/active", resolveCandidateRecordRelativePath(workUnitId),
    resolveSubmissionBoundaryPath(workUnitId)]);
  await git(repository, ["commit", "--no-verify", "-m", "bind delivery review candidate"]);
  return fixture;
}

const MEMBER_REVIEW_TIMEOUT_MS = timeLimit("derived147790ms");

/** Register each case only in the tier whose boundary it exercises. */
export function registerDeliveryPositionSuite(mode: DeliveryPositionSuiteMode): void {
  const it = ((
    name: string,
    handler: () => void | Promise<void>,
    timeout?: number,
  ) => {
    const selected = E2E_CASES.has(name) ? mode === "e2e" : mode === "integration";
    if (selected) vitestIt(name, (context) => caseState.run({
      signal: context.signal, inRepo: false, trackDir: trackTestDirs(context),
    }, handler), timeout);
  }) as typeof vitestIt;

  describe("arc delivery position", () => {
  for (const { label, scenario } of [
    { label: "an unlanded member", scenario: undefined },
    { label: "a stale landed member", scenario: "landed-prefix" as const },
  ]) {
  it(`resumes an approved member fix only for ${label}`, async () => {
    useInRepoDeliveryEntry();
    const fixture = await positionFixture(scenario);
    const workUnitId = fixture.plan.workUnitId;
    const branch = `feat/${workUnitId}`;
    await git(fixture.repository, ["switch", "-c", branch]);
    const activeDir = join(fixture.repository, ".arc", "active");
    await mkdir(activeDir, { recursive: true });
    await writeFile(join(activeDir, `tasks-${workUnitId}.md`), [
      `# Task List: ${workUnitId}`,
      "",
      renderDeliveryPlanSection(fixture.plan),
      "## **Phase 1:** Members",
      "",
      "### `[x]` **1.1 Close member one**",
      "",
      "### `[x]` **1.2 Close member two**",
      "",
      "### `[x]` **1.3 Close member three**",
      "",
    ].join("\n"));
    const metaPath = join(activeDir, `meta-${workUnitId}.md`);
    await writeFile(metaPath, makeMetaFixture(workUnitId, {
      owner: "test-user",
      state: "Integrating",
      branch,
      taskList: `tasks-${workUnitId}.md`,
      currentWorkflow: "integrate-work-unit",
      lastCompleted: "Task 1.3 — Close member three",
      nextAction: "Resume hosted review",
    }));
    await git(fixture.repository, ["add", "-A"]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "install integration fixture"]);

    const candidateTarget = await collectCandidateSubjectTarget({
      cwd: fixture.repository,
      name: workUnitId,
      baseBranch: "main",
      exec: createExecaGitExec(),
    });
    const candidate: CandidateManagedRecordV1 = {
      schemaVersion: 1,
      semanticsVersion: "candidate-attestation/v1",
      attestation: createCandidateAttestation({
        workUnit: workUnitId,
        subject: candidateTarget.subject,
        baseRevision: candidateTarget.revision,
        attestedBy: "test-user",
        attestedAt: "2026-08-31T12:00:00.000Z",
        verificationEvidenceRef: "verification://review-fix/baseline",
      }),
      subject: candidateTarget.subject,
      transitions: [],
      lineageAttestations: [],
    };
    await writeCandidateRecord(fixture.repository, workUnitId, candidate, null);
    await writeFile(
      metaPath,
      setMetaCandidate(await readFile(metaPath, "utf8"), candidate.attestation.candidateId),
    );
    await writeSubmissionBoundary(fixture.repository, projectPublicationBoundary({
      workUnit: workUnitId,
      branch,
      candidateId: candidate.attestation.candidateId,
      candidateSubjectDigest: candidate.subject.subjectDigest,
      reservation: {
        schemaVersion: 1,
        semanticsVersion: "standard-review-reservation/v1",
        reservationId: `sha256:${"e".repeat(64)}`,
        sources: ["codex-pr"],
        target: {
          kind: "delivery",
          repository: "owner/repo",
          workUnitId,
          planId: fixture.plan.planId,
        },
        obligation: {
          obligation: "required",
          reasons: ["sensitive-change-set"],
          rubricVersion: "standard-review/v1",
          rubricDigest: `sha256:${"f".repeat(64)}`,
          retrigger: "full-final",
          count: 1,
        },
      },
      changeRequest: { repository: "owner/repo", pullRequest: 42 },
    }, 1), null);
    await git(fixture.repository, [
      "add",
      ".arc/active",
      resolveCandidateRecordRelativePath(workUnitId),
      resolveSubmissionBoundaryPath(workUnitId),
    ]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "bind integration candidate"]);

    const stateRead = await fixture.states.read(fixture.plan.planId);
    expect(stateRead).toMatchObject({ status: "ok" });
    if (stateRead.status !== "ok" || stateRead.value === null) throw new Error("delivery state unavailable");
    const selectedMember = stateRead.value.value.members[0];
    const target = stateRead.value.value.target;
    if (selectedMember?.coordinates === null || selectedMember?.coordinates === undefined
      || target?.coordinates === null || target?.coordinates === undefined) {
      throw new Error("review-fix fixture requires exact member and target coordinates");
    }
    const oldTarget = createReviewTarget({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      kind: "delivery-member",
      repositoryId: "repo-1",
      baseRef: "main",
      diffBaseSha: selectedMember.coordinates.base,
      diffBaseTree: target.coordinates.tree,
      headSha: selectedMember.coordinates.head,
      headTree: selectedMember.coordinates.tree,
    });
    const approvedDisposition = approveDispositionState({
      proposed: proposeDispositionSet(createDispositionSet({
        schemaVersion: 2,
        semanticsVersion: "review-gate/v2",
        targetId: oldTarget.targetId,
        producerId: "hosted-review-1",
        resultDigest: canonicalDigest({ result: "hosted-review-1" }),
        proposedVerification: "full",
        policyVersion: canonicalDigest({ policy: "review" }),
        rubricVersion: "standard-review/v1",
        rubricDigest: canonicalDigest({ rubric: "standard" }),
        proposedBy: "agent-1",
        findings: [{
          findingId: "finding-1",
          sourceIdentity: "codex-pr",
          locus: "member-one.txt:1",
          sourceVerification: "verified",
          verificationRefs: ["review:finding-1"],
          reportedSeverity: "major",
          verifiedSeverity: "major",
          disposition: "fix",
          gating: "blocking",
          rationale: "The source confirms the issue.",
          recommendation: "Apply the fix.",
          openQuestions: [],
        }],
      })),
      approvedBy: "maintainer-1",
      approvedAt: "2026-08-31T12:00:00Z",
    });
    const publisher = new RepositoryGitCommonStatePublisher(createExecaGitExec(), fixture.repository);
    const fixAuthorization = createFixAuthorization({ dispositionState: approvedDisposition, oldTarget });
    await new LocalApprovedDispositionRecordStore(publisher).appendDispositionRecord(
      approvedDispositionRecord({
        schemaVersion: 1,
        semanticsVersion: "review-advisory/v1",
        repositoryId: "repo-1",
        operationId: "operation-member-fix",
        candidate: null,
        errand: null,
        deliveryMember: {
          kind: "delivery-member",
          planId: fixture.plan.planId,
          deliverableId: selectedMember.deliverableId,
          workUnitId,
          head: selectedMember.coordinates.head,
        },
        source: {
          kind: "hosted",
          attemptRef: "arc-review-source:v1:hosted:lane-progress%2F1:hosted%2F1",
        },
        approvedDisposition,
        fixAuthorization,
        errandFixResponse: null,
        deliveryMemberFixResponse: null,
      }),
    );

    const entry = await runArcWithStdin(
      ["delivery", "entry", "inspect", "-"],
      fixture.repository,
      `${JSON.stringify({ entryMode: "integrating" })}\n`,
      { env: fixture.env },
    );
    expect(entry.exitCode, `${entry.stderr}\n${entry.stdout}`).toBe(0);
    expect(JSON.parse(entry.stdout), entry.stdout).toMatchObject({
      status: "correction-routing-required",
      nextAction: "plan-review-fix",
      planId: fixture.plan.planId,
      selectedDeliverableId: selectedMember.deliverableId,
    });

    const session = await runArc(["status", "--session-init", "--json"], fixture.repository, {
      env: fixture.env,
    });
    expect(session.exitCode, `${session.stderr}\n${session.stdout}`).toBe(0);
    expect(JSON.parse(session.stdout), session.stdout).toMatchObject({
      derivedLocusState: {
        ok: true,
        value: {
          entering: {
            kind: "selected",
            row: { context: { workUnitStage: "delivery-correction" } },
          },
        },
      },
    });

    const result = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    if (scenario === "landed-prefix") {
      expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(1);
      expect(JSON.parse(result.stdout), result.stdout).toMatchObject({
        command: "delivery review-fix continue",
        status: "refused",
        reason: "review-fix-route-mismatch",
      });
      return;
    }
    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout), result.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "authoring-required",
      route: "rematerialize",
      selectedDeliverableId: selectedMember.deliverableId,
      authoring: {
        kind: "top",
        ref: `refs/heads/${branch}`,
        checkoutPath: fixture.repository,
      },
      approvedDispositionSet: {
        authorizedFindingIds: ["finding-1"],
        authorizedFindingLoci: ["member-one.txt:1"],
      },
      authoringAuthorization: {
        fixAuthorizationId: fixAuthorization.fixAuthorizationId,
        dispositionSetId: approvedDisposition.dispositionSet.dispositionSetId,
        planId: fixture.plan.planId,
        workUnitId,
        selectedDeliverableId: selectedMember.deliverableId,
        reviewedHead: selectedMember.coordinates.head,
        ref: `refs/heads/${branch}`,
        checkoutPath: fixture.repository,
      },
      resumeAction: {
        argv: ["arc", "delivery", "review-fix", "continue", "-"],
        input: { repository: "owner/repo", remote: "origin" },
      },
    });
  });
  }

  it("projects pending review-fix verification into the integration session", async () => {
    useInRepoDeliveryEntry();
    const fixture = await positionFixture();
    const workUnitId = fixture.plan.workUnitId;
    const branch = `feat/${workUnitId}`;
    await git(fixture.repository, ["switch", "-c", branch]);
    await writeFile(join(fixture.repository, "correction.txt"), "published correction\n");
    await git(fixture.repository, ["add", "correction.txt"]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "correction fixture"]);
    await git(fixture.repository, ["push", "-u", "origin", branch]);

    const activeDir = join(fixture.repository, ".arc", "active");
    const taskListPath = join(activeDir, `tasks-${workUnitId}.md`);
    const metaPath = join(activeDir, `meta-${workUnitId}.md`);
    await mkdir(activeDir, { recursive: true });
    await writeFile(taskListPath, [
      `# Task List: ${workUnitId}`,
      "",
      renderDeliveryPlanSection(fixture.plan),
      "## **Phase 1:** Members",
      "",
      "### `[x]` **1.1 Close member one**",
      "",
      "### `[x]` **1.2 Close member two**",
      "",
      "### `[x]` **1.3 Close member three**",
      "",
      "## **Phase 2:** Verification",
      "",
      "### `[x]` **2.1 Verify the work unit**",
      "",
    ].join("\n"));
    await writeFile(metaPath, makeMetaFixture(workUnitId, {
      owner: "test-user",
      branch,
      taskList: `tasks-${workUnitId}.md`,
      lastCompleted: "Task 2.1 — Verify the work unit",
      nextAction: "Attest the Candidate",
    }));
    await git(fixture.repository, ["add", "-A"]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "active fixture"]);

    const attested = await runArc(["attest", workUnitId, "--json"], fixture.repository);
    expect(attested.exitCode, `${attested.stderr}\n${attested.stdout}`).toBe(0);
    const stored = await fixture.states.read(fixture.plan.planId);
    expect(stored).toMatchObject({ status: "ok" });
    if (stored.status !== "ok" || stored.value === null) {
      throw new Error("delivery state must remain readable");
    }
    const selectedDeliverableId = fixture.plan.members[0]!.deliverableId;
    expect(await fixture.states.publish(fixture.plan.planId, {
      ...stored.value.value,
      pendingReviewFixVerification: {
        selectedDeliverableId,
        memberDeliverableIds: [selectedDeliverableId],
      },
    }, stored.value.revision)).toMatchObject({ status: "ok" });

    const attestedMeta = await readFile(metaPath, "utf8");
    await writeFile(
      metaPath,
      setMetaCurrentWorkflow(setMetaState(attestedMeta, "Integrating"), "integrate-work-unit"),
    );

    const result = await runArc(["status", "--session-init", "--json"], fixture.repository, {
      env: fixture.env,
    });
    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    const envelope = JSON.parse(result.stdout) as {
      active: { ok: boolean; value?: { sessionType: string; currentWorkflow: string } };
      taskCursor?: { ok: boolean; value?: { status: string } };
      loadSet: { ok: boolean; value?: { entries: Array<{ path: string }> } };
    };
    expect(envelope.active).toMatchObject({
      ok: true,
      value: { sessionType: "integration", currentWorkflow: "integrate-work-unit" },
    });
    expect(envelope.taskCursor).toEqual({ ok: true, value: { status: "no-open-task" } });
    expect(envelope.loadSet.value?.entries.map(({ path }) => path)).toContain(
      ".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
    );
    expect(envelope.loadSet.value?.entries.map(({ path }) => path)).not.toContain(
      ".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md",
    );
  });

  it("re-enters and acknowledges a settled review-fix verification after response loss", async () => {
    useInRepoDeliveryEntry();
    const fixture = await positionFixture("selected-change-external-refresh");
    const workUnitBranch = `feat/${fixture.plan.workUnitId}`;
    const selectedDeliverableId = fixture.plan.members[0]!.deliverableId;
    const reviewedState = await fixture.states.read(fixture.plan.planId);
    if (reviewedState.status !== "ok" || reviewedState.value === null
      || reviewedState.value.value.target?.coordinates === null
      || reviewedState.value.value.target === null) {
      throw new Error("review-fix response fixture requires a bound target");
    }
    const reviewedMember = reviewedState.value.value.members.find(
      ({ deliverableId }) => deliverableId === selectedDeliverableId,
    );
    if (reviewedMember?.coordinates === null || reviewedMember?.coordinates === undefined) {
      throw new Error("review-fix response fixture requires a bound selected member");
    }
    const reviewedHead = await git(fixture.repository, [
      "rev-parse", `${reviewedMember.coordinates.head}^`,
    ]);
    const oldTarget = createReviewTarget({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      kind: "delivery-member",
      repositoryId: "repo-1",
      baseRef: "main",
      diffBaseSha: reviewedMember.coordinates.base,
      diffBaseTree: reviewedState.value.value.target.coordinates.tree,
      headSha: reviewedHead,
      headTree: reviewedMember.coordinates.tree,
    });
    const approvedDisposition = approveDispositionState({
      proposed: proposeDispositionSet(createDispositionSet({
        schemaVersion: 2,
        semanticsVersion: "review-gate/v2",
        targetId: oldTarget.targetId,
        producerId: "hosted-review-1",
        resultDigest: canonicalDigest({ result: "hosted-review-1" }),
        proposedVerification: "full",
        policyVersion: canonicalDigest({ policy: "review" }),
        rubricVersion: "standard-review/v1",
        rubricDigest: canonicalDigest({ rubric: "standard" }),
        proposedBy: "agent-1",
        findings: [{
          findingId: "finding-response-loss",
          sourceIdentity: "codex-pr",
          locus: "member-one.txt:1",
          sourceVerification: "verified",
          verificationRefs: ["review:finding-response-loss"],
          reportedSeverity: "major",
          verifiedSeverity: "major",
          disposition: "fix",
          gating: "blocking",
          rationale: "The source confirms the issue.",
          recommendation: "Apply the fix.",
          openQuestions: [],
        }],
      })),
      approvedBy: "maintainer-1",
      approvedAt: "2026-08-31T12:00:00Z",
    });
    const publisher = new RepositoryGitCommonStatePublisher(createExecaGitExec(), fixture.repository);
    const responseRequirement = createReviewRequirement({
      target: oldTarget,
      projection: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"f".repeat(64)}`,
        retrigger: "full-final",
        count: 1,
      },
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "checkpoint",
    });
    if (responseRequirement === null) throw new Error("response-loss requirement must derive");
    const hostedTerminal1 = deliveryHostedTerminal({
      repositoryId: oldTarget.repositoryId,
      target: { repository: "owner/repo", pullRequest: 401, headSha: reviewedHead },
      reviewTarget: oldTarget,
      requirement: responseRequirement,
      vehicle: DeliveryReviewMemberVehicleSchema.parse({
                kind: "delivery-member",
                planId: fixture.plan.planId,
                deliverableId: selectedDeliverableId,
                workUnitId: fixture.plan.workUnitId,
                head: reviewedHead,
              }),
      actorIdentity: "host-actor-1",
      outcome: "findings",
      findings: [{
                findingId: "finding-response-loss",
                sourceOrdinal: 1,
                origin: "review-thread",
                commentId: "comment-response-loss",
                threadId: "thread-response-loss",
                settlement: "reply-and-resolve",
                severity: "major",
                locus: "member-one.txt:1",
                url: "https://example.test/thread-response-loss",
              }],
      dispositionSetId: approvedDisposition.dispositionSet.dispositionSetId,
      findingActions: [{
        findingId: "finding-response-loss",
        disposition: "fix",
        channelAction: "reply-and-resolve",
      }],
      settledFindingIds: [],
    });
    await publishHostedTerminalProgressFixture(new LocalReviewOperationStateStore(publisher), {
      operationId: "lane-progress/response-loss",
      repositoryId: "repo-1",
      lineage: hostedTerminal1.hosted.admission.lineage,
      logicalPass: 1,
      changeRequestId: `pull/${hostedTerminal1.hosted.target.pullRequest}`,
      headSha: hostedTerminal1.hosted.target.headSha,
      sourceId: "codex-pr",
      outcome: "findings",
      terminal: hostedTerminal1,
      now: "2026-08-31T12:00:00Z",
    });
    const dispositionStore = new LocalApprovedDispositionRecordStore(publisher);
    const pendingResponseRecord = approvedDispositionRecord({
        schemaVersion: 1,
        semanticsVersion: "review-advisory/v1",
        repositoryId: "repo-1",
        operationId: hostedTerminal1.attemptId,
        candidate: null,
        errand: null,
        deliveryMember: {
          kind: "delivery-member",
          planId: fixture.plan.planId,
          deliverableId: selectedDeliverableId,
          workUnitId: fixture.plan.workUnitId,
          head: reviewedHead,
        },
        source: {
          kind: "hosted",
          attemptRef: bindReviewSourceReference({
            kind: "hosted",
            operationId: "lane-progress/response-loss",
            durableRef: hostedTerminal1.attemptId,
          }),
          hostedResultId: CanonicalDigestSchema.parse(hostedTerminal1.hosted.sealedResult?.hostedResultId),
        },
        approvedDisposition,
        fixAuthorization: createFixAuthorization({ dispositionState: approvedDisposition, oldTarget }),
        errandFixResponse: null,
        deliveryMemberFixResponse: null,
    });
    const historicalResponse = advanceDeliveryReviewFixResponse({
      record: {
        ...pendingResponseRecord,
        operationId: "operation-response-loss-historical",
        source: {
          kind: "hosted",
          attemptRef: bindReviewSourceReference({
            kind: "hosted",
            operationId: "lane-progress/historical",
            durableRef: hostedTerminal1.attemptId,
          }),
          hostedResultId: CanonicalDigestSchema.parse(hostedTerminal1.hosted.sealedResult?.hostedResultId),
        },
      },
      oldTarget,
      hostedTarget: { repository: "owner/repo", pullRequest: 400, headSha: oldTarget.headSha },
      currentHead: reviewedMember.coordinates.head,
      currentTree: reviewedMember.coordinates.tree,
      applicability: "full",
      verificationEvidenceRefs: ["verification://historical-member-fix"],
      verifiedAt: "2026-08-31T11:00:00Z",
    });
    if (historicalResponse.status === "refused") throw new Error(historicalResponse.reason);
    await dispositionStore.appendDispositionRecord(historicalResponse.record);
    await dispositionStore.appendDispositionRecord(pendingResponseRecord);
    expect((await dispositionStore.listDispositionRecords()).filter((record) => (
      record.deliveryMember?.planId === fixture.plan.planId
      && record.deliveryMember.deliverableId === selectedDeliverableId
      && currentApprovedDispositionNode(record).fixAuthorization !== null
    ))).toHaveLength(2);
    const discardedSettlement = await runArcWithStdin(
      ["delivery", "refresh", "adopt", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        repository: "owner/repo",
        remote: "origin",
        scope: { kind: "dependent-suffix", selectedDeliverableId },
      })}\n`,
      { env: fixture.env },
    );
    expect(discardedSettlement.exitCode, `${discardedSettlement.stderr}\n${discardedSettlement.stdout}`).toBe(0);
    await git(fixture.repository, ["switch", "-c", workUnitBranch]);

    const pendingStateRead = await fixture.states.read(fixture.plan.planId);
    expect(pendingStateRead).toMatchObject({ status: "ok" });
    if (pendingStateRead.status !== "ok" || pendingStateRead.value === null) {
      throw new Error("settled review-fix continuation state must be readable");
    }
    const pendingNativeMembers = pendingStateRead.value.value.members.slice(0, -1).map((member, index, members) => ({
      deliverableId: member.deliverableId,
      changeRequestId: member.changeRequest!.changeRequestId,
      headRef: member.ref!.replace(/^refs\/heads\//u, ""),
      headSha: member.coordinates!.head,
      baseRef: index === 0 ? "main" : members[index - 1]!.ref!.replace(/^refs\/heads\//u, ""),
      headRepository: "owner/repo",
    }));
    const pendingHostLog = join(fixture.repository, "pending-native-host.log");
    await writeFile(pendingHostLog, "");
    const linked = await runArcWithStdin(
      ["delivery", "native", "link", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        protectedBaseRef: "refs/heads/main",
        repository: "owner/repo",
        members: pendingNativeMembers,
        optIn: true,
      })}\n`,
      { env: { ...fixture.env, ARC_FAKE_GH_LOG: pendingHostLog } },
    );
    expect(linked.exitCode, `${linked.stderr}\n${linked.stdout}`).toBe(1);
    expect(JSON.parse(linked.stdout)).toMatchObject({
      status: "refused",
      reason: "pending-review-fix-verification",
    });
    expect(await readFile(pendingHostLog, "utf8")).toBe("");
    const unlinked = await runArcWithStdin(
      ["delivery", "native", "unlink", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        repository: "owner/repo",
        members: pendingNativeMembers,
      })}\n`,
      { env: { ...fixture.env, ARC_FAKE_GH_LOG: pendingHostLog } },
    );
    expect(unlinked.exitCode, `${unlinked.stderr}\n${unlinked.stdout}`).toBe(1);
    expect(JSON.parse(unlinked.stdout)).toMatchObject({
      status: "blocked",
      reason: "pending-review-fix-verification",
    });
    expect(await readFile(pendingHostLog, "utf8")).toBe("");
    await unlink(pendingHostLog);
    const topState = await fixture.states.read(fixture.plan.planId);
    if (topState.status !== "ok" || topState.value === null) {
      throw new Error("pending review-fix state must remain readable");
    }
    expect(await fixture.states.publish(fixture.plan.planId, {
      ...topState.value.value,
      members: topState.value.value.members.map((member, index, members) => (
        index === members.length - 1 ? { ...member, ref: `refs/heads/${workUnitBranch}` } : member
      )),
      pendingReviewFixVerification: {
        selectedDeliverableId,
        memberDeliverableIds: [selectedDeliverableId],
      },
    }, topState.value.revision)).toMatchObject({ status: "ok" });

    const candidateTarget = await collectCandidateSubjectTarget({
      cwd: fixture.repository,
      name: fixture.plan.workUnitId,
      baseBranch: "main",
      exec: createExecaGitExec(),
    });
    const candidate: CandidateManagedRecordV1 = {
      schemaVersion: 1,
      semanticsVersion: "candidate-attestation/v1",
      attestation: createCandidateAttestation({
        workUnit: fixture.plan.workUnitId,
        subject: candidateTarget.subject,
        baseRevision: candidateTarget.revision,
        attestedBy: "test-user",
        attestedAt: "2026-08-31T12:00:00.000Z",
        verificationEvidenceRef: "verification://review-fix/baseline",
      }),
      subject: candidateTarget.subject,
      transitions: [],
      lineageAttestations: [],
    };
    await writeCandidateRecord(fixture.repository, fixture.plan.workUnitId, candidate, null);
    await writeSubmissionBoundary(fixture.repository, projectPublicationBoundary({
      workUnit: fixture.plan.workUnitId,
      branch: workUnitBranch,
      candidateId: candidate.attestation.candidateId,
      candidateSubjectDigest: candidate.subject.subjectDigest,
      reservation: {
        schemaVersion: 1,
        semanticsVersion: "standard-review-reservation/v1",
        reservationId: `sha256:${"e".repeat(64)}`,
        sources: ["codex-pr"],
        target: {
          kind: "delivery",
          repository: "owner/repo",
          workUnitId: fixture.plan.workUnitId,
          planId: fixture.plan.planId,
        },
        obligation: {
          obligation: "required",
          reasons: ["sensitive-change-set"],
          rubricVersion: "standard-review/v1",
          rubricDigest: `sha256:${"f".repeat(64)}`,
          retrigger: "full-final",
          count: 1,
        },
      },
      changeRequest: { repository: "owner/repo", pullRequest: 42 },
    }, 1), null);
    const taskListPath = join(fixture.repository, ".arc", "active", "tasks-delivery-plan-record.md");
    const taskList = [
      "# Task List: Delivery Plan Record",
      "",
      "- **Design:** `spec-delivery-plan-record.md`",
      "",
      "---",
      "",
      renderDeliveryPlanSection(fixture.plan),
      "## **Phase 1:** Build",
      "",
      "### `[ ]` **1.1 Close the selected member**",
      "",
    ].join("\n");
    await mkdir(join(fixture.repository, ".arc", "active"), { recursive: true });
    await writeFile(taskListPath, taskList);
    await writeFile(join(
      fixture.repository,
      ".arc",
      "active",
      `meta-${fixture.plan.workUnitId}.md`,
    ), makeMetaFixture(fixture.plan.workUnitId, {
      owner: "test-user",
      state: "Integrating",
      branch: workUnitBranch,
      taskList: "tasks-delivery-plan-record.md",
      candidateId: candidate.attestation.candidateId,
      currentWorkflow: "integrate-work-unit",
    }));
    await git(fixture.repository, ["add", ".arc/active", ".arc/system/.internal/candidates"]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "install integration fixture"]);
    const installedHead = await git(fixture.repository, ["rev-parse", "HEAD"]);
    const installedTree = await git(fixture.repository, ["rev-parse", "HEAD^{tree}"]);
    const stateBeforeEntry = await fixture.states.read(fixture.plan.planId);
    if (stateBeforeEntry.status !== "ok" || stateBeforeEntry.value === null) {
      throw new Error("response-loss fixture requires readable delivery state");
    }
    const installedState = DeliveryStateV1Schema.parse({
      ...stateBeforeEntry.value.value,
      members: stateBeforeEntry.value.value.members.map((member, index, members) =>
        index === members.length - 1 && member.coordinates !== null
          ? { ...member, coordinates: { ...member.coordinates, head: installedHead, tree: installedTree } }
          : member),
    });
    const installedPublished = await fixture.states.publish(
      fixture.plan.planId,
      installedState,
      stateBeforeEntry.value.revision,
    );
    if (installedPublished.status !== "ok") {
      throw new Error("terminal coordinates must rebind onto the installed fixture commit");
    }
    const entered = await runArcWithStdin(
      ["delivery", "entry", "inspect", "-"],
      fixture.repository,
      `${JSON.stringify({ entryMode: "integrating" })}\n`,
      { env: fixture.env },
    );
    expect(entered.exitCode, `${entered.stderr}\n${entered.stdout}`).toBe(0);
    const continuation = JSON.parse(entered.stdout) as {
      verification: {
        target: { head: string; tree: string };
      };
      acknowledgementInput: {
        planId: string;
        selectedDeliverableId: string;
        expectedStateRevision: number;
        continuationDigest: string;
      };
    };
    expect(continuation).toMatchObject({
      status: "review-fix-verification-required",
      nextAction: "verify-review-fix",
      selectedDeliverableId,
      verification: {
        memberDeliverableIds: [selectedDeliverableId],
        commitGateRequired: true,
      },
    });

    const controlled = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(controlled.exitCode, `${controlled.stderr}\n${controlled.stdout}`).toBe(0);
    expect(JSON.parse(controlled.stdout)).toMatchObject({
      command: "delivery review-fix continue",
      status: "verification-required",
      selectedDeliverableId,
      verification: {
        target: continuation.verification.target,
        commitGateReuseCriteria: {
          kind: "exact-tree",
          targetTree: continuation.verification.target.tree,
          requiredResult: "passed",
          coveredInputs: "unchanged",
        },
      },
      resumeAction: {
        argv: ["arc", "delivery", "review-fix", "continue", "-"],
        input: { repository: "owner/repo", remote: "origin" },
      },
    });
    expect(JSON.parse(controlled.stdout)).not.toHaveProperty("acknowledgementInput");

    await git(fixture.repository, ["push", "-u", "origin", workUnitBranch]);
    await writeFile(join(fixture.repository, "rescue-follow-up.txt"), "newer rescue authoring\n");
    await git(fixture.repository, ["add", "rescue-follow-up.txt"]);
    await git(fixture.repository, ["commit", "-m", "newer rescue authoring"]);
    const reboundHead = await git(fixture.repository, ["rev-parse", "HEAD"]);
    expect(reboundHead).not.toBe(continuation.verification.target.head);

    const unpublishedControlled = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: { ...fixture.env, ARC_FAKE_TERMINAL_REF: workUnitBranch } },
    );
    expect(
      unpublishedControlled.exitCode,
      `${unpublishedControlled.stderr}\n${unpublishedControlled.stdout}`,
    ).toBe(0);
    expect(JSON.parse(unpublishedControlled.stdout), unpublishedControlled.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "authoring-required",
      route: "terminal-authoring",
      selectedDeliverableId,
      nextAction: "author-correction",
      authoring: { kind: "top", ref: `refs/heads/${workUnitBranch}`, checkoutPath: fixture.repository },
      recommendedActionText: expect.stringMatching(/commit.*push/iu),
      effectLog: [],
    });

    await git(fixture.repository, ["push", "origin", workUnitBranch]);
    const preRebindState = await fixture.states.read(fixture.plan.planId);
    if (preRebindState.status !== "ok" || preRebindState.value === null) {
      throw new Error("pre-rebind delivery state must remain readable");
    }
    const preRebindTerminal = preRebindState.value.value.members.at(-1);
    expect(preRebindTerminal?.ref).toBe(`refs/heads/${workUnitBranch}`);
    expect(preRebindTerminal?.coordinates?.head).toBe(continuation.verification.target.head);

    const reboundControlled = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: { ...fixture.env, ARC_FAKE_TERMINAL_REF: workUnitBranch } },
    );
    expect(reboundControlled.exitCode, `${reboundControlled.stderr}\n${reboundControlled.stdout}`).toBe(0);
    const reboundContinuation = JSON.parse(reboundControlled.stdout) as typeof continuation;
    expect(reboundContinuation, reboundControlled.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "verification-required",
      selectedDeliverableId,
      verification: {
        memberDeliverableIds: [selectedDeliverableId, fixture.plan.members.at(-1)!.deliverableId],
        target: { head: reboundHead },
      },
    });
    expect(reboundContinuation.verification.target).not.toEqual(continuation.verification.target);
    const reboundEntry = await runArcWithStdin(
      ["delivery", "entry", "inspect", "-"],
      fixture.repository,
      `${JSON.stringify({ entryMode: "integrating" })}\n`,
      { env: { ...fixture.env, ARC_FAKE_TERMINAL_REF: workUnitBranch } },
    );
    expect(reboundEntry.exitCode, `${reboundEntry.stderr}\n${reboundEntry.stdout}`).toBe(0);
    const reboundAcknowledgementInput = (JSON.parse(reboundEntry.stdout) as typeof continuation)
      .acknowledgementInput;

    await writeFile(taskListPath, taskList.replace("### `[ ]` **1.1", "### `[x]` **1.1"));
    const locus = await runArc(["locus", "--json"], fixture.repository, { env: fixture.env });
    expect(locus.exitCode, `${locus.stderr}\n${locus.stdout}`).toBe(0);
    expect(JSON.parse(locus.stdout), locus.stdout).toMatchObject({
      entering: {
        kind: "selected",
        row: {
          kind: "work-unit",
          subject: { kind: "work-unit", key: fixture.plan.workUnitId },
        },
      },
    });
    await git(fixture.repository, ["add", "-A"]);
    const acknowledgementRequest = {
      ...reboundAcknowledgementInput,
      verification: {
        applicability: "full",
        target: reboundContinuation.verification.target,
        commitGate: {
          outcome: "passed",
          provenance: "rerun",
          targetTree: reboundContinuation.verification.target.tree,
        },
        verificationEvidenceRefs: ["criteria://member-1", "gates://commit"],
      },
    };
    const boundaryPath = join(
      fixture.repository,
      resolveSubmissionBoundaryPath(fixture.plan.workUnitId),
    );
    const boundaryBytes = await readFile(boundaryPath, "utf8");
    const stateBeforeBoundaryRefusal = await fixture.states.read(fixture.plan.planId);
    const candidateBeforeBoundaryRefusal = await readCandidateRecord(
      fixture.repository,
      fixture.plan.workUnitId,
    );
    const stagedBeforeBoundaryRefusal = await git(fixture.repository, [
      "diff", "--cached", "--name-only",
    ]);
    await unlink(boundaryPath);
    const missingBoundary = await runArcWithStdin(
      ["delivery", "review-fix", "acknowledge", "-"],
      fixture.repository,
      `${JSON.stringify(acknowledgementRequest)}\n`,
      { env: fixture.env },
    );
    expect(missingBoundary.exitCode, `${missingBoundary.stderr}\n${missingBoundary.stdout}`).toBe(1);
    expect(JSON.parse(missingBoundary.stdout), missingBoundary.stdout).toMatchObject({
      command: "delivery review-fix acknowledge",
      status: "refused",
      reason: "public-boundary-unavailable",
    });
    expect(await fixture.states.read(fixture.plan.planId)).toEqual(stateBeforeBoundaryRefusal);
    expect(await readCandidateRecord(fixture.repository, fixture.plan.workUnitId))
      .toEqual(candidateBeforeBoundaryRefusal);
    expect(await git(fixture.repository, ["diff", "--cached", "--name-only"]))
      .toBe(stagedBeforeBoundaryRefusal);
    await writeFile(boundaryPath, boundaryBytes);
    const resumed = await runArcWithStdin(
      ["delivery", "review-fix", "acknowledge", "-"],
      fixture.repository,
      `${JSON.stringify(acknowledgementRequest)}\n`,
      { env: fixture.env },
    );
    expect(resumed.exitCode, `${resumed.stderr}\n${resumed.stdout}`).toBe(0);
    expect(JSON.parse(resumed.stdout), resumed.stdout).toMatchObject({
      command: "delivery review-fix acknowledge",
      status: "acknowledged",
      nextAction: "resolve-delivery-status",
      boundaryCarry: { candidateId: candidate.attestation.candidateId },
    });
    const replayed = await runArcWithStdin(
      ["delivery", "review-fix", "acknowledge", "-"],
      fixture.repository,
      `${JSON.stringify(acknowledgementRequest)}\n`,
      { env: fixture.env },
    );
    expect(replayed.exitCode, `${replayed.stderr}\n${replayed.stdout}`).toBe(0);
    expect(JSON.parse(replayed.stdout), replayed.stdout).toMatchObject({
      command: "delivery review-fix acknowledge",
      status: "already-acknowledged",
      nextAction: "resolve-delivery-status",
      boundaryCarry: { candidateId: candidate.attestation.candidateId },
    });

    const acknowledgedStateRead = await fixture.states.read(fixture.plan.planId);
    expect(acknowledgedStateRead).toMatchObject({ status: "ok" });
    if (acknowledgedStateRead.status !== "ok" || acknowledgedStateRead.value === null) {
      throw new Error("acknowledged review-fix state must be readable");
    }
    expect(acknowledgedStateRead.value.value).toMatchObject({
      activeOperation: null,
      pendingReviewFixVerification: null,
    });
    const acknowledgedCandidate = await readCandidateRecord(fixture.repository, fixture.plan.workUnitId);
    expect(acknowledgedCandidate?.transitions.at(-1)).toMatchObject({
      transitionKind: "verification-response",
      newTarget: { revision: reboundContinuation.verification.target.head },
    });

    const recoveredEntry = await runArcWithStdin(
      ["delivery", "entry", "inspect", "-"],
      fixture.repository,
      `${JSON.stringify({ entryMode: "integrating" })}\n`,
      { env: fixture.env },
    );
    expect(recoveredEntry.exitCode, `${recoveredEntry.stderr}\n${recoveredEntry.stdout}`).toBe(0);
    expect(JSON.parse(recoveredEntry.stdout)).toMatchObject({
      status: "resolve-delivery-status",
      nextAction: "resolve-delivery-status",
    });

    const session = await runArc(["status", "--session-init", "--json"], fixture.repository, {
      env: fixture.env,
    });
    expect(session.exitCode, `${session.stderr}\n${session.stdout}`).toBe(0);
    expect(JSON.parse(session.stdout)).toMatchObject({
      active: {
        ok: true,
        value: { sessionType: "integration", currentWorkflow: "integrate-work-unit" },
      },
    });
  }, timeLimit("derived98527ms"));

  it("replays a durable local verification from the direct pending execution entry", async () => {
    useInRepoDeliveryEntry();
    const fixture = await positionFixture();
    const workUnitId = fixture.plan.workUnitId;
    const branch = `feat/${workUnitId}`;
    const stateRead = await fixture.states.read(fixture.plan.planId);
    if (stateRead.status !== "ok" || stateRead.value === null) {
      throw new Error("direct pending fixture requires delivery state");
    }
    const selectedMember = stateRead.value.value.members.at(-1);
    if (selectedMember?.coordinates === null || selectedMember?.coordinates === undefined
      || selectedMember.ref === null) {
      throw new Error("direct pending fixture requires terminal coordinates");
    }
    const selectedDeliverableId = selectedMember.deliverableId;
    await git(fixture.repository, ["switch", "-c", branch, selectedMember.coordinates.head]);

    const activeDir = join(fixture.repository, ".arc", "active");
    await mkdir(activeDir, { recursive: true });
    await writeFile(join(activeDir, `tasks-${workUnitId}.md`), [
      `# Task List: ${workUnitId}`,
      "",
      renderDeliveryPlanSection(fixture.plan),
      "## **Phase 1:** Members",
      "",
      "### `[ ]` **1.1 Finish the correction**",
      "",
    ].join("\n"));
    const candidateTarget = await collectCandidateSubjectTarget({
      cwd: fixture.repository,
      name: workUnitId,
      baseBranch: "main",
      exec: createExecaGitExec(),
    });
    const candidate: CandidateManagedRecordV1 = {
      schemaVersion: 1,
      semanticsVersion: "candidate-attestation/v1",
      attestation: createCandidateAttestation({
        workUnit: workUnitId,
        subject: candidateTarget.subject,
        baseRevision: candidateTarget.revision,
        attestedBy: "test-user",
        attestedAt: "2026-09-03T12:00:00.000Z",
        verificationEvidenceRef: "verification://baseline",
      }),
      subject: candidateTarget.subject,
      transitions: [],
      lineageAttestations: [],
    };
    await writeCandidateRecord(fixture.repository, workUnitId, candidate, null);
    await writeFile(join(activeDir, `meta-${workUnitId}.md`), makeMetaFixture(workUnitId, {
      owner: "test-user",
      state: "Integrating",
      branch,
      taskList: `tasks-${workUnitId}.md`,
      candidateId: candidate.attestation.candidateId,
      currentWorkflow: "integrate-work-unit",
      nextTask: "1.1",
      nextAction: "Finish the correction",
    }));
    const reservation = {
      schemaVersion: 1 as const,
      semanticsVersion: "standard-review-reservation/v1" as const,
      reservationId: `sha256:${"a".repeat(64)}`,
      sources: ["delegated-agent"],
      target: {
        kind: "delivery" as const,
        repository: "owner/repo",
        workUnitId,
        planId: fixture.plan.planId,
      },
      obligation: {
        obligation: "required" as const,
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"b".repeat(64)}`,
        retrigger: "full-final" as const,
        count: 1,
      },
    };
    await writeSubmissionBoundary(fixture.repository, projectPublicationBoundary({
      workUnit: workUnitId,
      branch,
      candidateId: candidate.attestation.candidateId,
      candidateSubjectDigest: candidate.subject.subjectDigest,
      reservation,
      changeRequest: { repository: "owner/repo", pullRequest: 403 },
    }, 1), null);
    await git(fixture.repository, ["add", "-A"]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "install direct pending fixture"]);
    const correctionHead = await git(fixture.repository, ["rev-parse", "HEAD"]);
    const correctionTree = await git(fixture.repository, ["rev-parse", "HEAD^{tree}"]);
    await git(fixture.repository, ["push", "-u", "origin", branch]);
    const pendingState = DeliveryStateV1Schema.parse({
      ...stateRead.value.value,
      members: stateRead.value.value.members.map((member) => member.deliverableId === selectedDeliverableId
        ? {
            ...member,
            ref: `refs/heads/${branch}`,
            changeRequest: { providerId: "github", changeRequestId: "403" },
            coordinates: { ...member.coordinates, head: correctionHead, tree: correctionTree },
          }
        : member),
      pendingReviewFixVerification: {
        selectedDeliverableId,
        memberDeliverableIds: [selectedDeliverableId],
      },
    });
    const pendingPublished = await fixture.states.publish(
      fixture.plan.planId,
      pendingState,
      stateRead.value.revision,
    );
    if (pendingPublished.status !== "ok") throw new Error("pending verification state must publish");

    const baseTree = await git(fixture.repository, ["rev-parse", `${selectedMember.coordinates.base}^{tree}`]);
    const oldTarget = createReviewTarget({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      kind: "delivery-member",
      repositoryId: "repo-1",
      baseRef: "delivery/member-2",
      diffBaseSha: selectedMember.coordinates.base,
      diffBaseTree: baseTree,
      headSha: selectedMember.coordinates.head,
      headTree: selectedMember.coordinates.tree,
    });
    const requirement = createReviewRequirement({
      target: oldTarget,
      projection: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: CanonicalDigestSchema.parse(reservation.obligation.rubricDigest),
        retrigger: "full-final",
        count: 1,
      },
      acceptableSources: [{ sourceKind: "agent", qualifier: "standard-review/v1" }],
      initialAdmission: "checkpoint",
    });
    if (requirement === null) throw new Error("direct pending requirement must derive");
    const authority = {
      vehicle: { kind: "delivery-member" as const, identity: selectedDeliverableId },
      authorIdentity: "author-1",
      evaluatorIdentity: "evaluator-1",
      attestationRuntimeKind: "arc-cli",
      runtimeIdentity: "arc-cli/0.1.0",
      attestationMechanism: "local-attestation" as const,
    };
    const admission = createLocalReviewAdmission({
      target: oldTarget,
      requirement,
      authority,
      laneSourceId: "delegated-agent",
      lineage: { kind: "delivery-member", planId: fixture.plan.planId, deliverableId: selectedDeliverableId, workUnitId },
      logicalPass: 1,
      retryGeneration: 0,
      coverageAdmission: { requestedCoverage: "complete" },
      policyBindingDigest: canonicalDigest({ binding: "local" }),
      requestMechanism: "local-attestation",
    });
    const source = createLocalReviewSource({
      schemaVersion: 1,
      semanticsVersion: "git-object-range/v1",
      repositoryId: oldTarget.repositoryId,
      targetId: oldTarget.targetId,
      objectFormat: "sha1",
      diffBaseSha: oldTarget.diffBaseSha,
      diffBaseTree: oldTarget.diffBaseTree,
      headSha: oldTarget.headSha,
      headTree: oldTarget.headTree,
      reachabilityRef: `refs/arc/review/local/${admission.operationId}`,
      materializationRef: `/tmp/${admission.operationId}`,
    });
    const responseMember = {
      kind: "delivery-member" as const,
      planId: fixture.plan.planId,
      deliverableId: selectedDeliverableId,
      workUnitId,
      head: oldTarget.headSha,
    };
    const guidance = projectLocalReviewGuidance();
    const operation: LocalReviewState = {
      schemaVersion: 1,
      semanticsVersion: "review-operation/v1",
      kind: "local-review",
      operationId: admission.operationId,
      updatedAt: "2026-09-03T12:00:00.000Z",
      vehicle: authority.vehicle,
      repositoryId: oldTarget.repositoryId,
      targetId: oldTarget.targetId,
      requestId: admission.carrier.request.requestId,
      laneSourceId: admission.laneSourceId,
      scopeMode: admission.scopeMode,
      lineage: admission.lineage,
      logicalPass: admission.logicalPass,
      retryGeneration: admission.retryGeneration,
      coverageAdmission: admission.coverageAdmission,
      deliveryAdmission: {
        schemaVersion: 1,
        sourceId: "delegated-agent",
        requestedCoverage: "complete",
        target: { repository: "owner/repo", pullRequest: 403, headSha: oldTarget.headSha },
        vehicle: responseMember,
        pass: 1,
        statusTarget: { repository: "owner/repo", headRef: "member-3", headSha: oldTarget.headSha },
      },
      policyVersion: requirement.policyVersion,
      policyBindingDigest: CanonicalDigestSchema.parse(admission.policyBindingDigest),
      attestationRuntimeKind: authority.attestationRuntimeKind,
      sourceRef: "source.json",
      sourceDigest: source.sourceDigest,
      guidance: guidance.projection,
      guidanceDigest: CanonicalDigestSchema.parse(guidance.guidanceDigest),
      reviewerInstructions: guidance.reviewerInstructions,
      target: oldTarget,
      requirement,
      request: admission.carrier.request,
      attestation: admission.carrier.attestation,
      cleanupTtlMs: 60_000,
    };
    const operationStore = new LocalReviewOperationStateStore(
      new RepositoryGitCommonStatePublisher(createExecaGitExec(), fixture.repository),
    );
    await operationStore.publishOperation(operation, 0);
    await recordLaneAttempt(operationStore, {
      lane: "standard",
      lineage: operation.lineage,
      logicalPass: operation.logicalPass,
      retryGeneration: operation.retryGeneration,
      repositoryId: oldTarget.repositoryId,
      changeRequestId: "pull/403",
      headSha: oldTarget.headSha,
      attemptId: operation.operationId,
      sourceId: "delegated-agent",
      outcome: "findings",
      consumedPass: true,
      now: "2026-09-03T12:00:00.000Z",
    });
    const approvedDisposition = approveDispositionState({
      proposed: proposeDispositionSet(createDispositionSet({
        schemaVersion: 2,
        semanticsVersion: "review-gate/v2",
        targetId: oldTarget.targetId,
        producerId: "hosted-review-1",
        resultDigest: canonicalDigest({ result: "hosted-review-1" }),
        proposedVerification: "full",
        policyVersion: requirement.policyVersion,
        rubricVersion: requirement.rubricVersion,
        rubricDigest: requirement.rubricDigest,
        proposedBy: "agent-1",
        findings: [{
          findingId: "finding-direct-pending",
          sourceIdentity: "delegated-agent",
          locus: "member-three.txt:1",
          sourceVerification: "verified",
          verificationRefs: ["review:finding-direct-pending"],
          reportedSeverity: "major",
          verifiedSeverity: "major",
          disposition: "fix",
          gating: "blocking",
          rationale: "The source confirms the issue.",
          recommendation: "Apply the fix.",
          openQuestions: [],
        }],
      })),
      approvedBy: "maintainer-1",
      approvedAt: "2026-09-03T12:00:00.000Z",
    });
    const baseRecord = approvedDispositionRecord({
      schemaVersion: 1,
      semanticsVersion: "review-advisory/v1",
      repositoryId: oldTarget.repositoryId,
      operationId: operation.operationId,
      candidate: null,
      errand: null,
      deliveryMember: responseMember,
      source: {
        kind: "attested-local",
        receiptRef: bindReviewSourceReference({
          kind: "attested-local",
          operationId: operation.operationId,
          durableRef: "git-common:review-gate/evidence/receipts-v2.json#1",
        }),
        localSourceRef: "git-common:review-gate/local/source.json",
      },
      approvedDisposition,
      fixAuthorization: createFixAuthorization({ dispositionState: approvedDisposition, oldTarget }),
      errandFixResponse: null,
      deliveryMemberFixResponse: null,
    });
    const advanced = advanceDeliveryReviewFixResponse({
      record: baseRecord,
      oldTarget,
      hostedTarget: null,
      currentHead: correctionHead,
      currentTree: correctionTree,
      applicability: "full",
      verificationEvidenceRefs: ["criteria://member-3", "gates://commit"],
      verifiedAt: "2026-09-03T12:00:00.000Z",
    });
    if (advanced.status === "refused") throw new Error(advanced.reason);
    await new LocalApprovedDispositionRecordStore(
      new RepositoryGitCommonStatePublisher(createExecaGitExec(), fixture.repository),
    ).appendDispositionRecord(advanced.record);

    const resumed = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(resumed.exitCode, `${resumed.stderr}\n${resumed.stdout}`).toBe(1);
    expect(JSON.parse(resumed.stdout), resumed.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "refused",
      reason: "review-fix-position-unavailable",
      effectLog: [
        { kind: "dispatch", actionKind: "delivery-review-fix-acknowledge", resultStatus: "acknowledged" },
        { kind: "boundary-carry" },
        { kind: "commit", recordClass: "candidate-boundary-projection" },
        { kind: "push", ref: `refs/heads/${branch}` },
      ],
    });
    await expect(fixture.states.read(fixture.plan.planId)).resolves.toMatchObject({
      status: "ok",
      value: { value: { pendingReviewFixVerification: null } },
    });
    await expect(operationStore.readOperation(laneProgressOperationId({
      lane: "standard",
      lineage: operation.lineage,
      repositoryId: oldTarget.repositoryId,
      headSha: oldTarget.headSha,
    }))).resolves.toMatchObject({
      state: {
        kind: "lane-progress",
        attempts: [{ attemptId: operation.operationId, outcome: "settled-findings" }],
      },
    });
  });

  it("composes fresh facts and returns the exact clean position", async () => {
    const fixture = await positionFixture();
    const result = await runArcWithStdin(
      ["delivery", "position", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      schemaVersion: 1,
      command: "delivery position",
      status: "position",
      position: {
        landedPrefix: [],
        firstUnlanded: fixture.plan.members[0]!.deliverableId,
        boundSuffix: fixture.plan.members.map(({ deliverableId }) => deliverableId),
      },
      nextAction: "review-member",
      selectedDeliverableId: fixture.plan.members[0]!.deliverableId,
    });
  });

  it("keeps retained landed bindings outside public refresh and review-fix subjects", async () => {
    const fixture = await positionFixture("landed-prefix");
    const refresh = await runArcWithStdin(
      ["delivery", "refresh", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        repository: "owner/repo",
        remote: "origin",
        trigger: { kind: "operator-choice" },
        mechanics: "operator-initiated",
      })}\n`,
      { env: fixture.env },
    );

    expect(refresh.exitCode, `${refresh.stderr}\n${refresh.stdout}`).toBe(0);
    expect(JSON.parse(refresh.stdout)).toMatchObject({
      command: "delivery refresh plan",
      status: "refresh-required",
      plannedSuffix: [fixture.plan.members[1]!.deliverableId],
    });

    const reviewFix = await runArcWithStdin(
      ["delivery", "review-fix", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        selectedDeliverableId: fixture.plan.members[1]!.deliverableId,
        repository: "owner/repo",
        remote: "origin",
        entryMode: "execution",
      })}\n`,
      { env: fixture.env },
    );

    expect(reviewFix.exitCode, `${reviewFix.stderr}\n${reviewFix.stdout}`).toBe(0);
    expect(JSON.parse(reviewFix.stdout)).toMatchObject({
      command: "delivery review-fix plan",
      status: "planned",
      route: "rematerialize",
      selectedDeliverableId: fixture.plan.members[1]!.deliverableId,
      affectedDeliverableIds: [fixture.plan.members[1]!.deliverableId],
    });
  });

  it("returns settled review and closes shipped publication refresh after terminal rebind", async () => {
    useInRepoDeliveryEntry();
    const fixture = await positionFixture("landed-nonterminal");
    const checkpointEnv = { ...fixture.env, ARC_FAKE_MERGE_ADMISSION: "1" };
    const stateRead = await fixture.states.read(fixture.plan.planId);
    if (stateRead.status !== "ok" || stateRead.value === null) {
      throw new Error("settled teardown delivery state must be readable");
    }
    let state = stateRead.value.value;
    let stateRevision = stateRead.value.revision;
    const terminal = state.members.at(-1);
    const highestLanded = state.members.at(-2);
    if (terminal?.coordinates === null || terminal?.coordinates === undefined || terminal.ref === null
      || highestLanded?.coordinates === null || highestLanded?.coordinates === undefined) {
      throw new Error("settled teardown fixture must retain exact terminal and landed coordinates");
    }
    const branch = terminal.ref.replace(/^refs\/heads\//u, "");
    await git(fixture.repository, ["checkout", "-B", branch, terminal.coordinates.head]);
    await git(fixture.repository, ["branch", "-f", "main", highestLanded.coordinates.head]);
    const activeDir = join(fixture.repository, ".arc", "active");
    await mkdir(activeDir, { recursive: true });
    await writeFile(join(activeDir, `tasks-${fixture.plan.workUnitId}.md`), [
      `# Task List: ${fixture.plan.workUnitId}`,
      "",
      renderDeliveryPlanSection(fixture.plan),
      "## **Phase 1:** Members",
      "",
      "### `[x]` **1.1 Close delivery**",
      "",
    ].join("\n"));
    await writeFile(join(fixture.repository, "reviewed-terminal.txt"), "reviewed terminal contribution\n");
    await git(fixture.repository, [
      "add",
      join(".arc", "active", `tasks-${fixture.plan.workUnitId}.md`),
      "reviewed-terminal.txt",
    ]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "install closed delivery task"]);
    const reviewedTerminalHead = await git(fixture.repository, ["rev-parse", "HEAD"]);
    const reviewedTerminalTree = await git(fixture.repository, ["rev-parse", "HEAD^{tree}"]);
    state = {
      ...state,
      target: {
        ...state.target!,
        coordinates: {
          head: highestLanded.coordinates.head,
          tree: highestLanded.coordinates.tree,
        },
      },
      members: state.members.map((member) => member.deliverableId === terminal.deliverableId
        ? {
            ...member,
            coordinates: {
              ...member.coordinates!,
              head: reviewedTerminalHead,
              tree: reviewedTerminalTree,
            },
          }
        : member),
    };
    const statePublication = await fixture.states.publish(fixture.plan.planId, state, stateRevision);
    if (statePublication.status !== "ok") throw new Error("reviewed terminal state must publish");
    stateRevision = statePublication.value.revision;
    const reviewedTerminal = state.members.at(-1);
    if (reviewedTerminal?.coordinates === null || reviewedTerminal?.coordinates === undefined) {
      throw new Error("reviewed terminal coordinates must remain bound");
    }
    const reviewPublisher = new RepositoryGitCommonStatePublisher(createExecaGitExec(), fixture.repository);
    const reviewStore = new LocalReviewOperationStateStore(reviewPublisher);
    const repositoryId = await resolveRepositoryIdentity(reviewPublisher);
    for (const [index, member] of state.members.entries()) {
      if (member.coordinates === null || member.changeRequest === null) {
        throw new Error("settled teardown review member must be fully bound");
      }
      const pullRequest = Number(member.changeRequest.changeRequestId);
      const reviewTarget = createReviewTarget({
        schemaVersion: 2,
        semanticsVersion: "review-gate/v2",
        kind: "delivery-member",
        repositoryId,
        baseRef: "main",
        diffBaseSha: member.coordinates.base,
        diffBaseTree: await git(fixture.repository, ["rev-parse", `${member.coordinates.base}^{tree}`]),
        headSha: member.coordinates.head,
        headTree: member.coordinates.tree,
      });
      const requirement = createReviewRequirement({
        target: reviewTarget,
        projection: {
          obligation: "required",
          reasons: ["sensitive-change-set"],
          rubricVersion: "standard-review/v1",
          rubricDigest: canonicalDigest({ rubric: "standard" }),
          retrigger: "full-final",
          count: 1,
        },
        acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
        initialAdmission: "checkpoint",
      });
      if (requirement === null || !Number.isSafeInteger(pullRequest)) {
        throw new Error("settled teardown review requirement must derive");
      }
      const hostedTerminal2 = deliveryHostedTerminal({
        repositoryId,
        target: { repository: "owner/repo", pullRequest, headSha: member.coordinates.head },
        reviewTarget,
        requirement,
        vehicle: DeliveryReviewMemberVehicleSchema.parse({
                    kind: "delivery-member",
                    planId: fixture.plan.planId,
                    deliverableId: member.deliverableId,
                    workUnitId: fixture.plan.workUnitId,
                    head: member.coordinates.head,
                  }),
        actorIdentity: "host-actor-1",
        outcome: "clean",
        findings: [],
        settledFindingIds: [],
      });
      await publishHostedTerminalProgressFixture(reviewStore, {
        operationId: `lane-progress/settled-teardown-${index + 1}`,
        repositoryId,
        lineage: hostedTerminal2.hosted.admission.lineage,
        logicalPass: 1,
        changeRequestId: `pull/${hostedTerminal2.hosted.target.pullRequest}`,
        headSha: hostedTerminal2.hosted.target.headSha,
        sourceId: "codex-pr",
        outcome: "clean",
        terminal: hostedTerminal2,
        now: `2026-09-05T18:0${index}:00.000Z`,
      });
    }
    const candidateTarget = await collectCandidateSubjectTarget({
      cwd: fixture.repository,
      name: fixture.plan.workUnitId,
      baseBranch: "main",
      baseRevision: highestLanded.coordinates.head,
      revision: reviewedTerminal.coordinates.head,
      exec: createExecaGitExec(),
    });
    const durableRevision = await git(fixture.repository, ["rev-parse", `${reviewedTerminalHead}^`]);
    const durableTarget = await collectCandidateSubjectTarget({
      cwd: fixture.repository,
      name: fixture.plan.workUnitId,
      baseBranch: "main",
      baseRevision: highestLanded.coordinates.head,
      revision: durableRevision,
      exec: createExecaGitExec(),
    });
    expect(durableTarget.subject.subjectDigest).not.toBe(candidateTarget.subject.subjectDigest);
    const durableSubject = durableTarget.subject;
    const attestation = createCandidateAttestation({
      workUnit: fixture.plan.workUnitId,
      subject: durableSubject,
      baseRevision: durableRevision,
      attestedBy: "test-user",
      attestedAt: "2026-09-05T18:00:00.000Z",
      verificationEvidenceRef: "verification://settled-teardown",
    });
    const candidate: CandidateManagedRecordV1 = {
      schemaVersion: 1,
      semanticsVersion: "candidate-attestation/v1",
      attestation,
      subject: durableSubject,
      transitions: [createCandidateVerificationResponseEvidence({
        candidateId: attestation.candidateId,
        oldTarget: { revision: durableRevision, subject: durableSubject },
        newTarget: candidateTarget,
        authorityRef: canonicalDigest({ continuation: "settled-teardown" }),
        verifiedBy: "test-user",
        verifiedAt: "2026-09-05T18:01:00.000Z",
        applicability: "focused",
        verificationEvidenceRefs: ["verification://settled-teardown"],
        implementationChanged: true,
      })],
      lineageAttestations: [],
    };
    await writeFile(join(activeDir, `meta-${fixture.plan.workUnitId}.md`),
      `${makeMetaFixture(fixture.plan.workUnitId, {
        owner: "test-user",
        state: "Integrating",
        branch,
        workClass: "Heavy",
        priority: "P1",
        taskList: `tasks-${fixture.plan.workUnitId}.md`,
        candidateId: candidate.attestation.candidateId,
        currentWorkflow: "integrate-work-unit",
        lastCompleted: "Task 1.1 — Close delivery",
        nextAction: "Resume delivery closeout",
      })}\n## Completion Notes\n\nDelivery verification and review are complete.\n`);
    await writeCandidateRecord(fixture.repository, fixture.plan.workUnitId, candidate, null);
    const reservation = {
      schemaVersion: 1 as const,
      semanticsVersion: "standard-review-reservation/v1" as const,
      reservationId: canonicalDigest({ reservation: "settled-teardown" }),
      sources: ["codex-pr"],
      target: {
        kind: "delivery" as const,
        repository: "owner/repo",
        workUnitId: fixture.plan.workUnitId,
        planId: fixture.plan.planId,
      },
      obligation: {
        obligation: "required" as const,
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: canonicalDigest({ rubric: "standard" }),
        retrigger: "full-final" as const,
        count: 1,
      },
    };
    const sourceBoundary = projectPublicationBoundary({
      workUnit: fixture.plan.workUnitId,
      branch,
      candidateId: candidate.attestation.candidateId,
      candidateSubjectDigest: durableSubject.subjectDigest,
      reservation,
      changeRequest: { repository: "owner/repo", pullRequest: 403 },
    }, 1);
    const publicContinuation = projectDeliveryPublicReviewContinuation({
      plan: fixture.plan,
      state,
      stateRevision,
    });
    if (publicContinuation.status !== "projected") {
      throw new Error(`settled teardown delivery continuation must project: ${JSON.stringify(publicContinuation)}`);
    }
    await writeSubmissionBoundary(fixture.repository, IntegrationBoundaryLocusSchema.parse({
      ...projectCorrectiveDeliveryStatusBoundary({
        workUnit: fixture.plan.workUnitId,
        candidateId: candidate.attestation.candidateId,
        candidateSubjectDigest: durableSubject.subjectDigest,
        supersedesCandidateId: null,
        sourceBoundary,
        deliveryContinuation: publicContinuation.continuation,
      }),
      deliveryReviewTermini: state.members.slice(0, -1).map((member) => ({
        vehicle: {
          kind: "delivery-member",
          planId: fixture.plan.planId,
          deliverableId: member.deliverableId,
          workUnitId: fixture.plan.workUnitId,
          head: member.coordinates!.head,
        },
        terminus: {
          schemaVersion: 1,
          semanticsVersion: "review-terminus/v1",
          kind: "owner-accepted",
          lane: "standard",
          acceptedBy: "test-user",
          completedPasses: 1,
        },
      })),
    }), null);
    await git(fixture.repository, ["add", ".arc/active", ".arc/system/.internal/candidates"]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "record terminal review closure"]);
    await git(fixture.repository, ["push", "origin", `HEAD:refs/heads/${branch}`]);
    const completedDir = join(
      fixture.repository,
      ".arc",
      "completed",
      "2026-q3",
      `01_${fixture.plan.workUnitId}`,
    );
    await mkdir(completedDir, { recursive: true });
    const activeMetaPath = join(activeDir, `meta-${fixture.plan.workUnitId}.md`);
    const shippedMeta = setMetaBulletFields(
      setMetaCurrentWorkflow(
        setMetaBranch(setMetaState(await readFile(activeMetaPath, "utf8"), "Shipped"), "[none]"),
        "[none]",
      ),
      { "Next Action": "[none]" },
    );
    await writeFile(activeMetaPath, shippedMeta);
    await rename(
      activeMetaPath,
      join(completedDir, `meta-${fixture.plan.workUnitId}.md`),
    );
    await rename(
      join(activeDir, `tasks-${fixture.plan.workUnitId}.md`),
      join(completedDir, `tasks-${fixture.plan.workUnitId}.md`),
    );
    await git(fixture.repository, ["add", ".arc/active", ".arc/completed"]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "archive terminal delivery"]);
    await git(fixture.repository, ["push", "origin", `HEAD:refs/heads/${branch}`]);
    const currentState = await fixture.states.read(fixture.plan.planId);
    if (currentState.status !== "ok" || currentState.value === null) {
      throw new Error("settled teardown state must remain readable before the revision-only carry");
    }
    const archiveHead = await git(fixture.repository, ["rev-parse", "HEAD"]);
    const archiveTree = await git(fixture.repository, ["rev-parse", "HEAD^{tree}"]);
    const reboundPublication = await fixture.states.publish(
      fixture.plan.planId,
      {
        ...currentState.value.value,
        members: currentState.value.value.members.map((member) => member.deliverableId === terminal.deliverableId
          ? {
              ...member,
              coordinates: {
                ...member.coordinates!,
                head: archiveHead,
                tree: archiveTree,
              },
            }
          : member),
      },
      currentState.value.revision,
    );
    if (reboundPublication.status !== "ok") {
      throw new Error("settled teardown terminal coordinates must rebind");
    }
    await writeFile(
      join(fixture.repository, ".git", "info", "exclude"),
      "\n.arc/system/.internal/worktree-marker.json\n",
      { flag: "a" },
    );
    const { trackDir } = caseState.getStore()!;
    const worktreeParent = trackDir(await mkdtemp(join(tmpdir(), "arc-delivery-position-archived-")));
    const archivedCheckout = join(worktreeParent, "worktree");
    await git(fixture.repository, ["switch", "--detach"]);
    await git(fixture.repository, ["worktree", "add", archivedCheckout, branch]);
    await writeWorktreeOwnershipMarker(archivedCheckout, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: fixture.plan.workUnitId },
      spawningIdentity: "test-user",
      now: Date.parse("2026-09-05T18:30:00.000Z"),
    });
    const archivedLocus = await runArc(["locus", "--json"], archivedCheckout, { env: fixture.env });
    expect(archivedLocus.exitCode, `${archivedLocus.stderr}\n${archivedLocus.stdout}`).toBe(0);
    expect(JSON.parse(archivedLocus.stdout), archivedLocus.stdout).toMatchObject({
      entering: {
        kind: "selected",
        row: {
          subject: { kind: "work-unit", key: fixture.plan.workUnitId },
        },
      },
    });
    const carriedBoundary = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      archivedCheckout,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(carriedBoundary.exitCode, `${carriedBoundary.stderr}\n${carriedBoundary.stdout}`).toBe(0);
    expect(JSON.parse(carriedBoundary.stdout), carriedBoundary.stdout).toMatchObject({
      status: "review-status-required",
      effectLog: expect.arrayContaining([
        expect.objectContaining({ kind: "boundary-carry" }),
        expect.objectContaining({ kind: "commit", recordClass: "boundary-projection" }),
        expect.objectContaining({ kind: "push" }),
      ]),
    });
    const boundaryAfterCarry = JSON.parse(await readFile(
      join(archivedCheckout, resolveSubmissionBoundaryPath(fixture.plan.workUnitId)),
      "utf8",
    )) as { candidateSubjectDigest: string };
    expect(boundaryAfterCarry.candidateSubjectDigest).toBe(candidateTarget.subject.subjectDigest);
    const archivedStatus = await runArc(
      ["review", "status", "--work-unit", fixture.plan.workUnitId],
      archivedCheckout,
      { env: fixture.env },
    );
    expect(archivedStatus.exitCode, `${archivedStatus.stderr}\n${archivedStatus.stdout}`).toBe(0);
    const archivedStatusOutput = JSON.parse(archivedStatus.stdout) as {
      terminusAction?: Record<string, unknown>;
    };
    expect(archivedStatusOutput).toMatchObject({
      nextAction: "resolve-review-applicability",
      terminusAction: {
        schemaVersion: 1,
        offer: {
          workUnitId: fixture.plan.workUnitId,
          target: { headSha: expect.any(String) },
          completedPasses: 1,
        },
      },
    });
    if (archivedStatusOutput.terminusAction === undefined) {
      throw new Error("expected submit-ready Owner terminus action");
    }
    const acceptedTerminus = await runArcWithStdin(
      ["review", "terminus", "accept", "-"],
      archivedCheckout,
      `${JSON.stringify({
        ...archivedStatusOutput.terminusAction,
        judgment: { mode: "owner-accepted" },
      })}\n`,
      { env: fixture.env },
    );
    expect(acceptedTerminus.exitCode, `${acceptedTerminus.stderr}\n${acceptedTerminus.stdout}`).toBe(0);
    expect(JSON.parse(acceptedTerminus.stdout), acceptedTerminus.stdout).toMatchObject({
      state: "recorded",
      nextAction: "commit-boundary",
    });
    await git(archivedCheckout, [
      "commit", "--no-verify", "-m", "chore(delivery): accept terminal review terminus",
    ]);
    await git(archivedCheckout, ["push", "origin", `HEAD:refs/heads/${branch}`]);

    const result = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      archivedCheckout,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout), result.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "position",
      position: {
        landedPrefix: state.members.slice(0, -1).map(({ deliverableId }) => deliverableId),
        firstUnlanded: terminal.deliverableId,
        boundSuffix: [terminal.deliverableId],
      },
      nextAction: "teardown-member",
      selectedDeliverableId: highestLanded.deliverableId,
      effectLog: expect.arrayContaining([
        expect.objectContaining({
          kind: "dispatch",
          actionKind: "delivery-reconcile",
          resultStatus: "rebound",
        }),
      ]),
    });

    const reviewableCompanion = "delivery-refresh.txt";
    await writeFile(
      join(archivedCheckout, reviewableCompanion),
      "delivery correction\n",
      "utf8",
    );
    await git(archivedCheckout, ["add", "--", reviewableCompanion]);
    await git(archivedCheckout, ["commit", "--no-verify", "-m", "record shipped delivery correction"]);
    await git(archivedCheckout, ["push", "origin", `HEAD:refs/heads/${branch}`]);

    const versionedCandidate = await readCandidateRecordVersioned(
      archivedCheckout,
      fixture.plan.workUnitId,
    );
    if (versionedCandidate.record === null || versionedCandidate.version === null) {
      throw new Error("archived delivery Candidate must remain readable");
    }
    const baseline = reduceCandidateDurableBaseline(versionedCandidate.record);
    const currentBase = await resolveGitCandidateBaseRevision({
      cwd: archivedCheckout,
      baseBranch: "main",
      exec: createExecaGitExec(),
    });
    const currentTarget = await collectCandidateSubjectTarget({
      cwd: archivedCheckout,
      name: fixture.plan.workUnitId,
      baseBranch: "main",
      baseRevision: currentBase,
      exec: createExecaGitExec(),
    });
    const applicability = await projectGitCandidateApplicability({
      request: {
        candidateId: baseline.candidateId,
        baselineTarget: baseline.target,
        currentTarget,
        currentBase,
      },
      exec: createRawGitExec(archivedCheckout),
      observeEndpoints: async () => ({
        candidateHead: await git(archivedCheckout, ["rev-parse", "HEAD^{commit}"]),
        baseHead: currentBase,
      }),
    });
    expect(applicability.state).toBe("decision-required");
    if (applicability.state !== "decision-required") {
      throw new Error("shipped delivery correction must require an applicability selection");
    }
    const selected = await runArcWithStdin(
      ["candidate", "applicability", "resolve", fixture.plan.workUnitId, "-"],
      archivedCheckout,
      `${JSON.stringify({
        schemaVersion: 1,
        expectedRecordVersion: versionedCandidate.version,
        candidateId: baseline.candidateId,
        priorTarget: baseline.target,
        currentTarget,
        currentBase,
        projectionDigest: applicability.projectionDigest,
        residualDigest: applicability.residualDigest,
        selectedBy: "test-user",
        choice: "covered",
      })}\n`,
      { env: fixture.env },
    );
    expect(selected.exitCode, `${selected.stderr}\n${selected.stdout}`).toBe(0);
    expect(JSON.parse(selected.stdout), selected.stdout).toMatchObject({
      state: "resolved",
      nextAction: "commit-selection",
    });
    await git(archivedCheckout, ["commit", "--no-verify", "-m", "record archived Candidate applicability"]);
    await git(archivedCheckout, ["push", "origin", `HEAD:refs/heads/${branch}`]);

    const stalePublication = await runBuiltArc(
      ["integrate", "checkpoint", fixture.plan.workUnitId, "--json"],
      archivedCheckout,
      { env: checkpointEnv },
    );
    expect(stalePublication.exitCode, `${stalePublication.stderr}\n${stalePublication.stdout}`).toBe(0);
    expect(JSON.parse(stalePublication.stdout), stalePublication.stdout).toMatchObject({
      state: "candidate-publication-required",
      nextAction: "refresh-shipped-delivery",
      payload: {
        attestArgv: ["arc", "attest", fixture.plan.workUnitId, "--json"],
      },
    });

    const refreshed = await runBuiltArc(
      ["attest", fixture.plan.workUnitId, "--json"],
      archivedCheckout,
      { env: fixture.env },
    );
    expect(refreshed.exitCode, `${refreshed.stderr}\n${refreshed.stdout}`).toBe(0);
    expect(await git(archivedCheckout, ["diff", "--cached", "--name-only"])).toBe(
      resolveSubmissionBoundaryPath(fixture.plan.workUnitId),
    );

    const pendingRebind = await runBuiltArc(
      ["integrate", "checkpoint", fixture.plan.workUnitId, "--json"],
      archivedCheckout,
      { env: checkpointEnv },
    );
    expect(pendingRebind.exitCode, `${pendingRebind.stderr}\n${pendingRebind.stdout}`).toBe(0);
    expect(JSON.parse(pendingRebind.stdout), pendingRebind.stdout).toMatchObject({
      state: "terminal-rebind-required",
      nextAction: "reconcile-delivery-state",
    });

    const reboundAfterSelection = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      archivedCheckout,
      `${fixture.request}\n`,
      { env: fixture.env },
    );
    expect(
      reboundAfterSelection.exitCode,
      `${reboundAfterSelection.stderr}\n${reboundAfterSelection.stdout}`,
    ).toBe(0);
    expect(JSON.parse(reboundAfterSelection.stdout), reboundAfterSelection.stdout).toMatchObject({
      status: "rebound",
      nextAction: "rerun-checkpoint",
    });

    const productionCheckpoint = checkpointDependencies(archivedCheckout);
    await expect(productionCheckpoint.readShippedDeliveryPublicationCommit(
      fixture.plan.workUnitId,
      currentBase,
    )).resolves.toEqual({ status: "refresh-required" });
    const refreshedAfterRebind = await runBuiltArc(
      ["attest", fixture.plan.workUnitId, "--json"],
      archivedCheckout,
      { env: fixture.env },
    );
    expect(
      refreshedAfterRebind.exitCode,
      `${refreshedAfterRebind.stderr}\n${refreshedAfterRebind.stdout}`,
    ).toBe(0);
    expect(await git(archivedCheckout, ["diff", "--cached", "--name-only"])).toBe(
      resolveSubmissionBoundaryPath(fixture.plan.workUnitId),
    );

    await expect(productionCheckpoint.readShippedDeliveryPublicationCommit(
      fixture.plan.workUnitId,
      currentBase,
    )).resolves.toEqual({
      status: "commit-required",
      boundaryPath: resolveSubmissionBoundaryPath(fixture.plan.workUnitId),
    });
    const refreshedStatus = await runArc(
      ["review", "status", "--work-unit", fixture.plan.workUnitId],
      archivedCheckout,
      { env: fixture.env },
    );
    expect(refreshedStatus.exitCode, `${refreshedStatus.stderr}\n${refreshedStatus.stdout}`).toBe(0);
    const refreshedStatusOutput = JSON.parse(refreshedStatus.stdout) as {
      terminusAction?: Record<string, unknown>;
    };
    if (refreshedStatusOutput.terminusAction === undefined) {
      throw new Error("refreshed publication must offer terminal review applicability");
    }
    const acceptedRefreshedTerminus = await runArcWithStdin(
      ["review", "terminus", "accept", "-"],
      archivedCheckout,
      `${JSON.stringify({
        ...refreshedStatusOutput.terminusAction,
        judgment: { mode: "owner-accepted" },
      })}\n`,
      { env: fixture.env },
    );
    expect(
      acceptedRefreshedTerminus.exitCode,
      `${acceptedRefreshedTerminus.stderr}\n${acceptedRefreshedTerminus.stdout}`,
    ).toBe(0);
    expect(JSON.parse(acceptedRefreshedTerminus.stdout), acceptedRefreshedTerminus.stdout).toMatchObject({
      state: "recorded",
      nextAction: "commit-boundary",
    });
    await git(archivedCheckout, ["commit", "--no-verify", "-m", "refresh archived delivery publication"]);
    await git(archivedCheckout, ["push", "origin", `HEAD:refs/heads/${branch}`]);

    const cleanCheckpoint = checkpointDependencies(archivedCheckout);
    await expect(cleanCheckpoint.readShippedDeliveryPublicationCommit(fixture.plan.workUnitId, currentBase))
      .resolves.toEqual({ status: "none" });

    const publicationRebind = await runBuiltArc(
      ["integrate", "checkpoint", fixture.plan.workUnitId, "--json"],
      archivedCheckout,
      { env: checkpointEnv },
    );
    expect(publicationRebind.exitCode, `${publicationRebind.stderr}\n${publicationRebind.stdout}`).toBe(0);
    expect(JSON.parse(publicationRebind.stdout), publicationRebind.stdout).toMatchObject({
      state: "terminal-rebind-required",
      nextAction: "reconcile-delivery-state",
    });

    const reboundAfterPublication = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      archivedCheckout,
      `${fixture.request}\n`,
      { env: fixture.env },
    );
    expect(
      reboundAfterPublication.exitCode,
      `${reboundAfterPublication.stderr}\n${reboundAfterPublication.stdout}`,
    ).toBe(0);
    expect(JSON.parse(reboundAfterPublication.stdout), reboundAfterPublication.stdout).toMatchObject({
      status: "rebound",
      nextAction: "rerun-checkpoint",
    });
    await expect(cleanCheckpoint.readShippedDeliveryPublicationCommit(fixture.plan.workUnitId, currentBase))
      .resolves.toEqual({ status: "none" });

    const converged = await runBuiltArc(
      ["integrate", "checkpoint", fixture.plan.workUnitId, "--json"],
      archivedCheckout,
      { env: checkpointEnv },
    );
    expect(converged.exitCode, `${converged.stderr}\n${converged.stdout}`).toBe(0);
    expect(JSON.parse(converged.stdout), converged.stdout).toMatchObject({
      state: "ready",
      nextAction: "request-approval",
    });
  }, timeLimit("derived221684ms"));

  it("routes review-fix planning through an append-only terminal authoring advance", async () => {
    const fixture = await positionFixture("terminal-authoring");
    const position = await runArcWithStdin(
      ["delivery", "position", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: fixture.env },
    );
    expect(position.exitCode).toBe(1);
    expect(JSON.parse(position.stdout)).toMatchObject({
      command: "delivery position",
      status: "refused",
      reason: "review-fix-routing-required",
      nextAction: "plan-review-fix",
      entryMode: "integrating",
      recommendedActionText: "Select the delivery member that owns the approved correction, then run "
        + "`arc delivery review-fix plan` before authoring or publishing replacement content.",
    });

    const reviewFix = await runArcWithStdin(
      ["delivery", "review-fix", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        selectedDeliverableId: fixture.plan.members[0]!.deliverableId,
        repository: "owner/repo",
        remote: "origin",
        entryMode: "integrating",
      })}\n`,
      { env: fixture.env },
    );
    expect(reviewFix.exitCode, `${reviewFix.stderr}\n${reviewFix.stdout}`).toBe(0);
    expect(JSON.parse(reviewFix.stdout)).toMatchObject({
      command: "delivery review-fix plan",
      status: "planned",
      route: "rematerialize",
      selectedDeliverableId: fixture.plan.members[0]!.deliverableId,
    });
  });

  it("routes through append-only terminal authoring but refuses refresh before selected publication", async () => {
    const fixture = await positionFixture("registered-terminal-authoring");
    const selectedDeliverableId = fixture.plan.members[0]!.deliverableId;
    const reviewFix = await runArcWithStdin(
      ["delivery", "review-fix", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        selectedDeliverableId,
        repository: "owner/repo",
        remote: "origin",
        entryMode: "integrating",
      })}\n`,
      { env: fixture.env },
    );
    expect(reviewFix.exitCode, `${reviewFix.stderr}\n${reviewFix.stdout}`).toBe(0);
    expect(JSON.parse(reviewFix.stdout)).toMatchObject({
      command: "delivery review-fix plan",
      status: "planned",
      route: "provider-refresh",
      selectedDeliverableId,
    });

    const refresh = await runArcWithStdin(
      ["delivery", "refresh", "execute", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        repository: "owner/repo",
        remote: "origin",
        scope: { kind: "dependent-suffix", selectedDeliverableId },
      })}\n`,
      { env: fixture.env },
    );
    expect(refresh.exitCode).toBe(1);
    expect(JSON.parse(refresh.stdout)).toMatchObject({
      command: "delivery refresh execute",
      status: "refused",
      reason: "selected-member-invalid",
    });

    const completeRemainder = await runArcWithStdin(
      ["delivery", "refresh", "execute", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        repository: "owner/repo",
        remote: "origin",
        scope: { kind: "complete-remainder" },
      })}\n`,
      { env: fixture.env },
    );
    expect(completeRemainder.exitCode).toBe(1);
    expect(JSON.parse(completeRemainder.stdout)).toMatchObject({
      command: "delivery refresh execute",
      status: "refused",
      reason: "position-mismatch",
    });
  });

  it("settles a dependent refresh onto local-only terminal authoring with the remote publication lease", async () => {
    const fixture = await positionFixture("registered-local-terminal-authoring");
    const selectedDeliverableId = fixture.plan.members[1]!.deliverableId;
    const refresh = await runArcWithStdin(
      ["delivery", "refresh", "execute", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        repository: "owner/repo",
        remote: "origin",
        scope: { kind: "dependent-suffix", selectedDeliverableId },
      })}\n`,
      { env: fixture.env },
    );
    expect(refresh.exitCode, `${refresh.stderr}\n${refresh.stdout}`).toBe(0);
    expect(JSON.parse(refresh.stdout)).toMatchObject({
      command: "delivery refresh execute",
      status: "applied",
      selectedDeliverableId,
      nextAction: "verify-review-fix",
    });

    const settled = await fixture.states.read(fixture.plan.planId);
    expect(settled).toMatchObject({
      status: "ok",
      value: {
        value: {
          activeOperation: null,
          pendingReviewFixVerification: {
            selectedDeliverableId,
            memberDeliverableIds: [selectedDeliverableId],
          },
        },
      },
    });
    if (settled.status !== "ok" || settled.value === null) {
      throw new Error("settled local-terminal refresh state must be readable");
    }
    const terminalHead = settled.value.value.members.at(-1)?.coordinates?.head;
    expect(terminalHead).toBe(await git(fixture.repository, ["rev-parse", "refs/heads/member-3"]));
    expect(terminalHead).toBe(await git(fixture.repository, [
      "ls-remote", "origin", "refs/heads/member-3",
    ]).then((line) => line.split("\t")[0]));
  });

  it("stops a delivery member review when its brief carried a preferred fix", async () => {
    const { repository, plan, env } = await memberReviewFixture();
    const status = await runBuiltArc(
      ["review", "status", "--work-unit", plan.workUnitId, "--source", "delegated-agent", "--coverage", "complete", "--json"],
      repository, { env },
    );
    const offered = ReviewStatusCommandResultSchema.parse(envelope(status));
    if (offered.nextAction !== "review-local-prepare") throw new Error(status.stdout);
    expect(offered.action.vehicle).toMatchObject({
      kind: "delivery-member", deliverableId: plan.members[0]!.deliverableId,
    });
    const prepare = await runArcWithStdin(
      ["review", "local", "prepare", "-"], repository,
      JSON.stringify({ ...localPrepareRequest(), deliveryAdmission: offered.action }), { env },
    );
    const prepared = LocalPrepareCommandEnvelopeSchema.parse(envelope(prepare));
    if (prepared.state !== "ready") throw new Error(prepare.stdout);
    expect(prepared.payload.target.kind).toBe("delivery-member");
    const note = "Keep the retry loop around the read.";
    const disclosure = evaluatorDisclosure({ given: [{ kind: "preferred-fixes", note }] });
    const stopped = await runBuiltArcWithStdin(
      ["review", "local", "attest", "-", "--json"], repository,
      JSON.stringify(localReviewResult(prepared.payload, "run-member-preferred-fix", [], disclosure)), { env },
    );
    expect(envelope(stopped)).toMatchObject({
      state: "separation-failure",
      nextAction: "accept-or-rerun",
      payload: {
        operationId: prepared.payload.operationId,
        persistedVersion: prepared.payload.persistedVersion,
        condition: expect.stringContaining("the caller's reasoning reached the evaluator"),
        disclosureLine: expect.stringContaining(`preferred-fixes ("${note}")`),
        continuations: [expect.stringContaining("With the Owner's acceptance"), expect.stringContaining("Or rerun the review")],
        resultDigest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/u),
      },
    });

    const { target } = prepared.payload;
    const publisher = new RepositoryGitCommonStatePublisher(createExecaGitExec(), repository);
    const receipts = await new LocalForwardReviewReceiptStore(publisher, target.repositoryId).readReceipts(target.targetId);
    expect(receipts.receipts).toEqual([]);
    const resumed = await runBuiltArcWithStdin(
      ["review", "local", "resume", "-", "--json"], repository,
      JSON.stringify({ schemaVersion: 1, ...continuation(prepared.payload) }), { env },
    );
    expect(envelope(resumed)).toMatchObject({ state: "suspended", nextAction: "wait" });
  }, MEMBER_REVIEW_TIMEOUT_MS);

  // About 85 s on a hosted runner shared with other E2E files, up to 110 s,
  // most of it in thirteen review-fix continuations.
  it("drives a registered review correction through superseded verification to hosted review", async () => {
    useInRepoDeliveryEntry();
    const fixture = await positionFixture("registered-current", {
      reviewChunkingThresholdLines: 2,
      memberTwoLineCount: 2,
    });
    const selectedDeliverableId = fixture.plan.members[0]!.deliverableId;
    const current = await fixture.states.read(fixture.plan.planId);
    const selectedMember = current.status === "ok"
      ? current.value?.value.members.find(({ deliverableId }) => deliverableId === selectedDeliverableId)
      : undefined;
    if (selectedMember?.ref === null || selectedMember?.ref === undefined || selectedMember.coordinates === null) {
      throw new Error("selected review-fix member must be bound");
    }
    if (current.status !== "ok" || current.value === null || current.value.value.target === null
      || current.value.value.target.coordinates === null) {
      throw new Error("selected review-fix target must be bound");
    }
    const reviewedHead = selectedMember.coordinates.head;
    const targetCoordinates = current.value.value.target.coordinates;
    await git(fixture.repository, ["update-ref", selectedMember.ref, selectedMember.coordinates.head]);
    const staleCandidateHead = await git(fixture.repository, [
      "commit-tree", selectedMember.coordinates.tree, "-p", selectedMember.coordinates.base,
      "-m", "prior machine candidate materialization",
    ]);
    const gitCommonDir = resolve(
      fixture.repository,
      await git(fixture.repository, ["rev-parse", "--git-common-dir"]),
    );
    const derived = deriveDeliveryResidueLocators(fixture.plan, gitCommonDir);
    expect(derived.status).toBe("derived");
    if (derived.status !== "derived") throw new Error("review-fix locators must derive");
    const locator = derived.locators.find(({ deliverableId }) => deliverableId === selectedDeliverableId);
    if (locator === undefined) throw new Error("selected review-fix locator must exist");
    await git(fixture.repository, ["update-ref", locator.candidateRef, staleCandidateHead]);
    await git(fixture.repository, ["worktree", "add", "--detach", locator.gatePath, staleCandidateHead]);
    await mkdir(join(fixture.repository, ".arc", "active"), { recursive: true });
    await writeFile(join(
      fixture.repository,
      ".arc",
      "active",
      `tasks-${fixture.plan.workUnitId}.md`,
    ), [
      `# Task List: ${fixture.plan.workUnitId}`,
      "",
      renderDeliveryPlanSection(fixture.plan),
      "## **Phase 1:** Members",
      "",
      "### `[x]` **1.1 Close member one**",
      "",
    ].join("\n"));
    await git(fixture.repository, ["switch", "-c", "member-3", current.value.value.members.at(-1)!.coordinates!.head]);
    const candidateTarget = await collectCandidateSubjectTarget({
      cwd: fixture.repository,
      name: fixture.plan.workUnitId,
      baseBranch: "main",
      exec: createExecaGitExec(),
    });
    const candidate: CandidateManagedRecordV1 = {
      schemaVersion: 1,
      semanticsVersion: "candidate-attestation/v1",
      attestation: createCandidateAttestation({
        workUnit: fixture.plan.workUnitId,
        subject: candidateTarget.subject,
        baseRevision: candidateTarget.revision,
        attestedBy: "test-user",
        attestedAt: "2026-08-31T12:00:00.000Z",
        verificationEvidenceRef: "verification://review-fix/baseline",
      }),
      subject: candidateTarget.subject,
      transitions: [],
      lineageAttestations: [],
    };
    await writeFile(join(
      fixture.repository,
      ".arc",
      "active",
      `meta-${fixture.plan.workUnitId}.md`,
    ), makeMetaFixture(fixture.plan.workUnitId, {
      owner: "test-user",
      state: "Integrating",
      branch: "member-3",
      workClass: "Heavy",
      priority: "P1",
      taskList: `tasks-${fixture.plan.workUnitId}.md`,
      candidateId: candidate.attestation.candidateId,
      currentWorkflow: "integrate-work-unit",
    }));
    await writeCandidateRecord(fixture.repository, fixture.plan.workUnitId, candidate, null);
    await writeSubmissionBoundary(fixture.repository, projectPublicationBoundary({
      workUnit: fixture.plan.workUnitId,
      branch: "member-3",
      candidateId: candidate.attestation.candidateId,
      candidateSubjectDigest: candidate.subject.subjectDigest,
      reservation: {
        schemaVersion: 1,
        semanticsVersion: "standard-review-reservation/v1",
        reservationId: `sha256:${"e".repeat(64)}`,
        sources: ["codex-pr", "delegated-agent"],
        target: {
          kind: "delivery",
          repository: "owner/repo",
          workUnitId: fixture.plan.workUnitId,
          planId: fixture.plan.planId,
        },
        obligation: {
          obligation: "required",
          reasons: ["sensitive-change-set"],
          rubricVersion: "standard-review/v1",
          rubricDigest: `sha256:${"f".repeat(64)}`,
          retrigger: "full-final",
          count: 1,
        },
      },
      changeRequest: { repository: "owner/repo", pullRequest: 403 },
    }, 1), null);
    await git(fixture.repository, ["add", ".arc/active", ".arc/system/.internal/candidates"]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "install integration fixture"]);
    const oldTarget = createReviewTarget({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      kind: "delivery-member",
      repositoryId: "repo-1",
      baseRef: "main",
      diffBaseSha: selectedMember.coordinates.base,
      diffBaseTree: targetCoordinates.tree,
      headSha: reviewedHead,
      headTree: selectedMember.coordinates.tree,
    });
    const approvedDisposition = approveDispositionState({
      proposed: proposeDispositionSet(createDispositionSet({
        schemaVersion: 2,
        semanticsVersion: "review-gate/v2",
        targetId: oldTarget.targetId,
        producerId: "hosted-review-1",
        resultDigest: canonicalDigest({ result: "hosted-review-1" }),
        proposedVerification: "full",
        policyVersion: canonicalDigest({ policy: "review" }),
        rubricVersion: "standard-review/v1",
        rubricDigest: canonicalDigest({ rubric: "standard" }),
        proposedBy: "arc-cli/0.1.0",
        findings: [{
          findingId: "finding-published",
          sourceIdentity: "codex-pr",
          locus: "member-one.txt:1",
          sourceVerification: "verified",
          verificationRefs: ["review:finding-published"],
          reportedSeverity: "major",
          verifiedSeverity: "major",
          disposition: "fix",
          gating: "blocking",
          rationale: "The source confirms the issue.",
          recommendation: "Apply the fix.",
          openQuestions: [],
        }],
      })),
      approvedBy: "test-user",
      approvedAt: "2026-08-31T12:00:00Z",
    });
    const publisher = new RepositoryGitCommonStatePublisher(createExecaGitExec(), fixture.repository);
    const requirement = createReviewRequirement({
      target: oldTarget,
      projection: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"f".repeat(64)}`,
        retrigger: "full-final",
        count: 1,
      },
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "checkpoint",
    });
    if (requirement === null) throw new Error("hosted review requirement must derive");
    const finding = {
      findingId: "finding-published",
      sourceOrdinal: 1,
      origin: "review-thread" as const,
      commentId: "comment-published",
      threadId: "thread-published",
      settlement: "reply-and-resolve" as const,
      severity: "major" as const,
      locus: "member-one.txt:1",
      url: "https://example.test/thread-published",
    };
    const hostedTerminal3 = deliveryHostedTerminal({
      repositoryId: oldTarget.repositoryId,
      target: { repository: "owner/repo", pullRequest: 401, headSha: reviewedHead },
      reviewTarget: oldTarget,
      requirement,
      vehicle: DeliveryReviewMemberVehicleSchema.parse({
                kind: "delivery-member",
                planId: fixture.plan.planId,
                deliverableId: selectedDeliverableId,
                workUnitId: fixture.plan.workUnitId,
                head: reviewedHead,
              }),
      actorIdentity: "host-actor-1",
      outcome: "findings",
      findings: [finding],
      dispositionSetId: approvedDisposition.dispositionSet.dispositionSetId,
      findingActions: [{
        findingId: finding.findingId,
        disposition: "fix",
        channelAction: "reply-and-resolve",
      }],
      settledFindingIds: [],
    });
    await publishHostedTerminalProgressFixture(new LocalReviewOperationStateStore(publisher), {
      operationId: "lane-progress/published",
      repositoryId: "repo-1",
      lineage: hostedTerminal3.hosted.admission.lineage,
      logicalPass: 1,
      changeRequestId: `pull/${hostedTerminal3.hosted.target.pullRequest}`,
      headSha: hostedTerminal3.hosted.target.headSha,
      sourceId: "codex-pr",
      outcome: "findings",
      terminal: hostedTerminal3,
      now: "2026-08-31T12:00:00Z",
    });
    await new LocalApprovedDispositionRecordStore(publisher).appendDispositionRecord(
      approvedDispositionRecord({
        schemaVersion: 1,
        semanticsVersion: "review-advisory/v1",
        repositoryId: "repo-1",
        operationId: hostedTerminal3.attemptId,
        candidate: null,
        errand: null,
        deliveryMember: {
          kind: "delivery-member",
          planId: fixture.plan.planId,
          deliverableId: selectedDeliverableId,
          workUnitId: fixture.plan.workUnitId,
          head: reviewedHead,
        },
        source: {
          kind: "hosted",
          attemptRef: "arc-review-source:v1:hosted:lane-progress%2Fpublished:hosted%2F1",
        },
        approvedDisposition,
        fixAuthorization: createFixAuthorization({ dispositionState: approvedDisposition, oldTarget }),
        errandFixResponse: null,
        deliveryMemberFixResponse: null,
      }),
    );

    const prepared = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(prepared.exitCode, `${prepared.stderr}\n${prepared.stdout}`).toBe(0);
    expect(JSON.parse(prepared.stdout), prepared.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "authoring-required",
      selectedDeliverableId,
      authoring: { kind: "candidate", ref: locator.candidateRef, checkoutPath: locator.gatePath },
      effectLog: [{
        kind: "dispatch",
        actionKind: "delivery-review-fix-authoring-rematerialize",
        resultStatus: "rematerialized",
      }],
    });
    expect(await git(fixture.repository, ["rev-parse", locator.candidateRef])).toBe(reviewedHead);
    expect(await git(locator.gatePath, ["rev-parse", "HEAD"])).toBe(reviewedHead);

    await writeFile(join(locator.gatePath, "member-one.txt"), "member one corrected\n");
    await git(locator.gatePath, ["add", "member-one.txt"]);
    await git(locator.gatePath, ["commit", "--no-verify", "-m", "apply selected review fix"]);
    const correctionHead = await git(locator.gatePath, ["rev-parse", "HEAD"]);

    const continued = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(continued.exitCode, `${continued.stderr}\n${continued.stdout}`).toBe(0);
    const verificationStop = JSON.parse(continued.stdout) as {
      verification: { target: { head: string; tree: string } };
    };
    expect(verificationStop, continued.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "verification-required",
      selectedDeliverableId,
      verification: { memberDeliverableIds: [selectedDeliverableId], commitGateRequired: true },
      effectLog: [
        { kind: "dispatch", actionKind: "delivery-review-fix-authoring-rebind", resultStatus: "rebound" },
        { kind: "dispatch", actionKind: "delivery-review-fix-publish", resultStatus: "published" },
        { kind: "dispatch", actionKind: "delivery-refresh-execute", resultStatus: "applied" },
      ],
    });
    expect(await git(fixture.repository, ["rev-parse", locator.candidateRef])).toBe(correctionHead);
    expect(await git(locator.gatePath, ["rev-parse", "HEAD"])).toBe(correctionHead);

    await writeFile(join(locator.gatePath, "member-one.txt"), "member one corrected again\n");
    await git(locator.gatePath, ["add", "member-one.txt"]);
    await git(locator.gatePath, ["commit", "--no-verify", "-m", "revise selected review fix"]);
    const revisedCorrectionHead = await git(locator.gatePath, ["rev-parse", "HEAD"]);
    await writeFile(join(
      fixture.repository,
      ".arc",
      "active",
      `tasks-${fixture.plan.workUnitId}.md`,
    ), [
      `# Task List: ${fixture.plan.workUnitId}`,
      "",
      renderDeliveryPlanSection(fixture.plan),
      "## **Phase 1:** Members",
      "",
      "### `[ ]` **1.1 Close member one**",
      "",
    ].join("\n"));
    await git(fixture.repository, ["add", ".arc/active"]);
    await git(fixture.repository, ["commit", "--no-verify", "-m", "reopen correction task"]);

    const superseded = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(superseded.exitCode, `${superseded.stderr}\n${superseded.stdout}`).toBe(0);
    const supersedingVerificationStop = JSON.parse(superseded.stdout) as {
      verification: { target: { head: string; tree: string } };
    };
    expect(supersedingVerificationStop, superseded.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "verification-required",
      selectedDeliverableId,
      verification: { memberDeliverableIds: [selectedDeliverableId], commitGateRequired: true },
      effectLog: [
        { kind: "dispatch", actionKind: "delivery-review-fix-authoring-rebind", resultStatus: "rebound" },
        { kind: "dispatch", actionKind: "delivery-review-fix-publish", resultStatus: "published" },
        { kind: "dispatch", actionKind: "delivery-refresh-execute", resultStatus: "applied" },
      ],
    });
    expect(supersedingVerificationStop.verification.target.head)
      .not.toBe(verificationStop.verification.target.head);
    const supersedingEntry = await runArcWithStdin(
      ["delivery", "entry", "inspect", "-"],
      fixture.repository,
      `${JSON.stringify({ entryMode: "integrating" })}\n`,
      { env: fixture.env },
    );
    expect(supersedingEntry.exitCode, `${supersedingEntry.stderr}\n${supersedingEntry.stdout}`).toBe(0);
    const supersedingAcknowledgementInput = (JSON.parse(supersedingEntry.stdout) as {
      acknowledgementInput: {
        planId: string;
        selectedDeliverableId: string;
        memberDeliverableIds: string[];
        expectedStateRevision: number;
        continuationDigest: string;
      };
    }).acknowledgementInput;
    expect(await git(fixture.repository, ["rev-parse", locator.candidateRef])).toBe(revisedCorrectionHead);
    await writeFile(join(
      fixture.repository,
      ".arc",
      "active",
      `tasks-${fixture.plan.workUnitId}.md`,
    ), [
      `# Task List: ${fixture.plan.workUnitId}`,
      "",
      renderDeliveryPlanSection(fixture.plan),
      "## **Phase 1:** Members",
      "",
      "### `[x]` **1.1 Close member one**",
      "",
    ].join("\n"));
    await git(fixture.repository, ["add", ".arc/active"]);

    const acknowledgementRequest = {
      ...supersedingAcknowledgementInput,
      verification: {
        applicability: "full",
        target: supersedingVerificationStop.verification.target,
        commitGate: {
          outcome: "passed",
          provenance: "exact-tree-reuse",
          targetTree: supersedingVerificationStop.verification.target.tree,
          coveredInputs: "unchanged",
        },
        verificationEvidenceRefs: ["criteria://member-1", "gates://commit"],
      },
    } as const;
    const candidatePath = join(
      fixture.repository,
      resolveCandidateRecordRelativePath(fixture.plan.workUnitId),
    );
    const pendingCandidateBytes = await readFile(candidatePath, "utf8");
    const pendingCandidate = CandidateManagedRecordV1Schema.parse(JSON.parse(pendingCandidateBytes));
    const pendingBaseline = reduceCandidateDurableBaseline(pendingCandidate);
    const pendingCurrentTarget = await collectCandidateSubjectTarget({
      cwd: fixture.repository,
      name: fixture.plan.workUnitId,
      baseBranch: "main",
      revision: supersedingVerificationStop.verification.target.head,
      exec: createExecaGitExec(),
    });
    const pendingAuthorizedTransition = createCandidateVerificationResponseEvidence({
      candidateId: pendingCandidate.attestation.candidateId,
      oldTarget: pendingBaseline.target,
      newTarget: pendingCurrentTarget,
      authorityRef: supersedingAcknowledgementInput.continuationDigest,
      verifiedBy: "test-user",
      verifiedAt: "2026-09-03T13:55:00.000Z",
      applicability: "full",
      verificationEvidenceRefs: ["criteria://member-1", "gates://commit"],
      implementationChanged:
        pendingBaseline.target.subject.subjectDigest !== pendingCurrentTarget.subject.subjectDigest,
    });
    const pendingWrongAuthorityTransition = createCandidateVerificationResponseEvidence({
      ...pendingAuthorizedTransition,
      authorityRef: `sha256:${"0".repeat(64)}`,
      verifiedAt: "2026-09-03T13:56:00.000Z",
    });
    await writeFile(candidatePath, `${JSON.stringify({
      ...pendingCandidate,
      transitions: [...pendingCandidate.transitions, pendingWrongAuthorityTransition],
    }, null, 2)}\n`);
    await git(fixture.repository, [
      "add",
      "--",
      resolveCandidateRecordRelativePath(fixture.plan.workUnitId),
    ]);
    const refusedPendingReplacement = await runArcWithStdin(
      ["delivery", "review-fix", "acknowledge", "-"],
      fixture.repository,
      `${JSON.stringify(acknowledgementRequest)}\n`,
      { env: fixture.env },
    );
    expect(
      refusedPendingReplacement.exitCode,
      `${refusedPendingReplacement.stderr}\n${refusedPendingReplacement.stdout}`,
    ).toBe(1);
    expect(JSON.parse(refusedPendingReplacement.stdout), refusedPendingReplacement.stdout).toMatchObject({
      command: "delivery review-fix acknowledge",
      status: "refused",
      reason: "candidate-verification-replay-unproven",
    });

    const pendingWrongSuffix = createCandidateVerificationResponseEvidence({
      candidateId: pendingCandidate.attestation.candidateId,
      oldTarget: pendingCurrentTarget,
      newTarget: pendingCurrentTarget,
      authorityRef: `sha256:${"0".repeat(64)}`,
      verifiedBy: "test-user",
      verifiedAt: "2026-09-03T13:57:00.000Z",
      applicability: "full",
      verificationEvidenceRefs: ["criteria://member-1", "gates://commit"],
      implementationChanged: false,
    });
    await writeFile(candidatePath, `${JSON.stringify({
      ...pendingCandidate,
      transitions: [
        ...pendingCandidate.transitions,
        pendingAuthorizedTransition,
        pendingWrongSuffix,
      ],
    }, null, 2)}\n`);
    await git(fixture.repository, [
      "add",
      "--",
      resolveCandidateRecordRelativePath(fixture.plan.workUnitId),
    ]);
    const refusedPendingSuffix = await runArcWithStdin(
      ["delivery", "review-fix", "acknowledge", "-"],
      fixture.repository,
      `${JSON.stringify(acknowledgementRequest)}\n`,
      { env: fixture.env },
    );
    expect(
      refusedPendingSuffix.exitCode,
      `${refusedPendingSuffix.stderr}\n${refusedPendingSuffix.stdout}`,
    ).toBe(1);
    expect(JSON.parse(refusedPendingSuffix.stdout), refusedPendingSuffix.stdout).toMatchObject({
      command: "delivery review-fix acknowledge",
      status: "refused",
      reason: "candidate-verification-replay-unproven",
    });
    await writeFile(candidatePath, pendingCandidateBytes);
    await git(fixture.repository, [
      "add",
      "--",
      resolveCandidateRecordRelativePath(fixture.plan.workUnitId),
    ]);

    const acknowledged = await runArcWithStdin(
      ["delivery", "review-fix", "acknowledge", "-"],
      fixture.repository,
      `${JSON.stringify(acknowledgementRequest)}\n`,
      { env: fixture.env },
    );
    expect(acknowledged.exitCode, `${acknowledged.stderr}\n${acknowledged.stdout}`).toBe(0);
    const acknowledgedOutput = JSON.parse(acknowledged.stdout) as {
      recordEffects: Array<{ path: string; digest: string }>;
    };
    expect(acknowledgedOutput, acknowledged.stdout).toMatchObject({
      command: "delivery review-fix acknowledge",
      status: "acknowledged",
      nextAction: "resolve-delivery-status",
      recordEffects: expect.arrayContaining([
        { path: resolveCandidateRecordRelativePath(fixture.plan.workUnitId), digest: expect.any(String) },
        { path: resolveSubmissionBoundaryPath(fixture.plan.workUnitId), digest: expect.any(String) },
      ]),
    });
    await git(fixture.repository, [
      "restore",
      "--staged",
      "--",
      resolveSubmissionBoundaryPath(fixture.plan.workUnitId),
    ]);

    const acknowledgedCandidateBytes = await readFile(candidatePath, "utf8");
    const wrongAuthorityCandidate = CandidateManagedRecordV1Schema.parse(JSON.parse(acknowledgedCandidateBytes));
    const appendedVerification = wrongAuthorityCandidate.transitions.at(-1);
    if (appendedVerification?.transitionKind !== "verification-response") {
      throw new Error("expected appended verification response");
    }
    wrongAuthorityCandidate.transitions.splice(-1, 1, createCandidateVerificationResponseEvidence({
      candidateId: appendedVerification.candidateId,
      oldTarget: appendedVerification.oldTarget,
      newTarget: appendedVerification.newTarget,
      authorityRef: `sha256:${"0".repeat(64)}`,
      verifiedBy: appendedVerification.verifiedBy,
      verifiedAt: appendedVerification.verifiedAt,
      applicability: appendedVerification.applicability,
      verificationEvidenceRefs: appendedVerification.verificationEvidenceRefs,
      implementationChanged: appendedVerification.implementationChanged,
    }));
    await writeFile(candidatePath, `${JSON.stringify(wrongAuthorityCandidate, null, 2)}\n`);
    await git(fixture.repository, [
      "add",
      "--",
      resolveCandidateRecordRelativePath(fixture.plan.workUnitId),
    ]);

    const unprovedResume = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(unprovedResume.exitCode, `${unprovedResume.stderr}\n${unprovedResume.stdout}`).toBe(0);
    expect(JSON.parse(unprovedResume.stdout), unprovedResume.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "effect-stopped",
      reason: "delivery-review-fix-effect-stopped",
      actionKind: "record-settlement",
      result: {
        status: "refused",
        reason: "record-effect-recovery-unprovable",
      },
      effectLog: [],
    });

    const refusedReplay = await runArcWithStdin(
      ["delivery", "review-fix", "acknowledge", "-"],
      fixture.repository,
      `${JSON.stringify(acknowledgementRequest)}\n`,
      { env: fixture.env },
    );
    expect(refusedReplay.exitCode, `${refusedReplay.stderr}\n${refusedReplay.stdout}`).toBe(1);
    expect(JSON.parse(refusedReplay.stdout), refusedReplay.stdout).toMatchObject({
      command: "delivery review-fix acknowledge",
      status: "refused",
      reason: "candidate-verification-replay-unproven",
    });

    const trailingWrongAuthorityCandidate = CandidateManagedRecordV1Schema.parse(
      JSON.parse(acknowledgedCandidateBytes),
    );
    const retainedVerification = trailingWrongAuthorityCandidate.transitions.at(-1);
    if (retainedVerification?.transitionKind !== "verification-response") {
      throw new Error("expected retained verification response");
    }
    trailingWrongAuthorityCandidate.transitions.push(createCandidateVerificationResponseEvidence({
      candidateId: retainedVerification.candidateId,
      oldTarget: retainedVerification.newTarget,
      newTarget: retainedVerification.newTarget,
      authorityRef: `sha256:${"0".repeat(64)}`,
      verifiedBy: retainedVerification.verifiedBy,
      verifiedAt: "2026-09-03T14:05:00.000Z",
      applicability: retainedVerification.applicability,
      verificationEvidenceRefs: retainedVerification.verificationEvidenceRefs,
      implementationChanged: false,
    }));
    await writeFile(candidatePath, `${JSON.stringify(trailingWrongAuthorityCandidate, null, 2)}\n`);
    await git(fixture.repository, [
      "add",
      "--",
      resolveCandidateRecordRelativePath(fixture.plan.workUnitId),
    ]);
    const refusedTrailingReplay = await runArcWithStdin(
      ["delivery", "review-fix", "acknowledge", "-"],
      fixture.repository,
      `${JSON.stringify(acknowledgementRequest)}\n`,
      { env: fixture.env },
    );
    expect(
      refusedTrailingReplay.exitCode,
      `${refusedTrailingReplay.stderr}\n${refusedTrailingReplay.stdout}`,
    ).toBe(1);
    expect(JSON.parse(refusedTrailingReplay.stdout), refusedTrailingReplay.stdout).toMatchObject({
      command: "delivery review-fix acknowledge",
      status: "refused",
      reason: "candidate-verification-replay-unproven",
    });

    await writeFile(candidatePath, acknowledgedCandidateBytes);
    await git(fixture.repository, [
      "add",
      "--",
      resolveCandidateRecordRelativePath(fixture.plan.workUnitId),
    ]);
    const replayedAcknowledgement = await runArcWithStdin(
      ["delivery", "review-fix", "acknowledge", "-"],
      fixture.repository,
      `${JSON.stringify(acknowledgementRequest)}\n`,
      { env: fixture.env },
    );
    expect(
      replayedAcknowledgement.exitCode,
      `${replayedAcknowledgement.stderr}\n${replayedAcknowledgement.stdout}`,
    ).toBe(0);
    const replayedAcknowledgementOutput = JSON.parse(replayedAcknowledgement.stdout) as {
      recordEffects: Array<{ path: string; digest: string }>;
    };
    expect(replayedAcknowledgementOutput, replayedAcknowledgement.stdout).toMatchObject({
      command: "delivery review-fix acknowledge",
      status: "already-acknowledged",
      nextAction: "resolve-delivery-status",
      recordEffects: expect.arrayContaining([
        { path: resolveCandidateRecordRelativePath(fixture.plan.workUnitId), digest: expect.any(String) },
        { path: resolveSubmissionBoundaryPath(fixture.plan.workUnitId), digest: expect.any(String) },
      ]),
    });

    await git(fixture.repository, [
      "commit",
      "--only",
      "--no-verify",
      "-m",
      "close correction task",
      "--",
      ".arc/active/tasks-delivery-plan-record.md",
    ]);

    const { trackDir } = caseState.getStore()!;
    const reviewStatusHostRoot = trackDir(await mkdtemp(join(tmpdir(), "arc-review-status-host-")));
    const reviewStatusHostLog = join(reviewStatusHostRoot, "review-status-host.log");
    await writeFile(reviewStatusHostLog, "");
    const statusBeforeResume = await git(fixture.repository, ["status", "--short"]);
    expect(statusBeforeResume.split("\n")).toEqual([
      "M  .arc/system/.internal/candidates/delivery-plan-record.boundary.json",
      "M  .arc/system/.internal/candidates/delivery-plan-record.json",
    ]);
    const resumed = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({
        repository: "owner/repo",
        remote: "origin",
        recordEffects: replayedAcknowledgementOutput.recordEffects,
      })}\n`,
      { env: { ...fixture.env, ARC_FAKE_GH_LOG: reviewStatusHostLog } },
    );
    expect(resumed.exitCode, `${resumed.stderr}\n${resumed.stdout}`).toBe(0);
    expect(JSON.parse(resumed.stdout), resumed.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "review-status-required",
      stopKind: "review-spend",
      effectLog: [
        { kind: "commit", recordClass: "candidate-boundary-projection" },
        { kind: "push", ref: "refs/heads/member-3" },
        { kind: "dispatch", actionKind: "delivery-reconcile", resultStatus: "rebound" },
      ],
    });
    const reviewStatusHostCalls = (await readFile(reviewStatusHostLog, "utf8")).split("\n");
    expect(reviewStatusHostCalls).not.toContain("repo view --json nameWithOwner");
    expect(reviewStatusHostCalls).toContainEqual(expect.stringMatching(
      /^pr checks \d+ --repo owner\/repo --required --json name,state,bucket,link$/u,
    ));

    const repositoryId = await resolveRepositoryIdentity(publisher);
    const replayOldTarget = createReviewTarget({
      schemaVersion: oldTarget.schemaVersion,
      semanticsVersion: oldTarget.semanticsVersion,
      kind: oldTarget.kind,
      repositoryId,
      baseRef: oldTarget.baseRef,
      diffBaseSha: oldTarget.diffBaseSha,
      diffBaseTree: oldTarget.diffBaseTree,
      headSha: oldTarget.headSha,
      headTree: oldTarget.headTree,
    });
    const replayRubricDigest = `sha256:${"f".repeat(64)}` as const;
    const replayRequirement = createReviewRequirement({
      target: replayOldTarget,
      projection: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: replayRubricDigest,
        retrigger: "full-final",
        count: 1,
      },
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "checkpoint",
    });
    if (replayRequirement === null) throw new Error("response replay requirement must derive");
    const replaySourceTerminal = deliveryHostedTerminal({
      repositoryId: replayOldTarget.repositoryId,
      target: { repository: "owner/repo", pullRequest: 401, headSha: reviewedHead },
      reviewTarget: replayOldTarget,
      requirement: replayRequirement,
      vehicle: DeliveryReviewMemberVehicleSchema.parse({
        kind: "delivery-member",
        planId: fixture.plan.planId,
        deliverableId: selectedDeliverableId,
        workUnitId: fixture.plan.workUnitId,
        head: reviewedHead,
      }),
      actorIdentity: "host-actor-1",
      outcome: "findings",
      findings: [finding],
    });
    const replayResultId = replaySourceTerminal.hosted.sealedResult?.hostedResultId;
    if (replayResultId === undefined) throw new Error("replay hosted result must be sealed");
    const replayApprovedDisposition = approveDispositionState({
      proposed: proposeDispositionSet(createDispositionSet({
        schemaVersion: 2,
        semanticsVersion: "review-gate/v2",
        targetId: replayOldTarget.targetId,
        producerId: replaySourceTerminal.attemptId,
        resultDigest: replayResultId,
        proposedVerification: "focused",
        policyVersion: replayRequirement.policyVersion,
        rubricVersion: replayRequirement.rubricVersion,
        rubricDigest: replayRequirement.rubricDigest,
        proposedBy: "arc-cli/0.1.0",
        findings: [{
          findingId: finding.findingId,
          sourceIdentity: "codex-pr",
          locus: finding.locus,
          sourceVerification: "verified",
          verificationRefs: ["review:finding-published"],
          reportedSeverity: "major",
          verifiedSeverity: "major",
          disposition: "fix",
          gating: "blocking",
          rationale: "The source confirms the issue.",
          recommendation: "Apply the fix.",
          openQuestions: [],
        }],
      })),
      approvedBy: "test-user",
      approvedAt: "2026-08-31T12:10:00Z",
    });
    const hostedTerminal4 = deliveryHostedTerminal({
      repositoryId: replayOldTarget.repositoryId,
      target: { repository: "owner/repo", pullRequest: 401, headSha: reviewedHead },
      reviewTarget: replayOldTarget,
      requirement: replayRequirement,
      vehicle: DeliveryReviewMemberVehicleSchema.parse({
                kind: "delivery-member",
                planId: fixture.plan.planId,
                deliverableId: selectedDeliverableId,
                workUnitId: fixture.plan.workUnitId,
                head: reviewedHead,
              }),
      actorIdentity: "host-actor-1",
      outcome: "findings",
      findings: [finding],
      dispositionSetId: replayApprovedDisposition.dispositionSet.dispositionSetId,
      findingActions: [{
        findingId: finding.findingId,
        disposition: "fix",
        channelAction: "reply-and-resolve",
      }],
      settledFindingIds: [],
    });
    const replayOperationId = laneProgressOperationId({
      lane: "standard",
      repositoryId,
      headSha: hostedTerminal4.hosted.target.headSha,
      lineage: hostedTerminal4.hosted.admission.lineage,
    });
    const replayAttemptId = hostedTerminal4.attemptId;
    const replaySource = {
      kind: "hosted" as const,
      attemptRef: bindReviewSourceReference({
        kind: "hosted",
        operationId: replayOperationId,
        durableRef: replayAttemptId,
      }),
      hostedResultId: hostedTerminal4.hosted.sealedResult?.hostedResultId ?? "",
    };
    const responseState = await fixture.states.read(fixture.plan.planId);
    if (responseState.status !== "ok" || responseState.value === null) {
      throw new Error("response replay delivery state must be readable");
    }
    const responseMember = responseState.value.value.members.find(
      ({ deliverableId }) => deliverableId === selectedDeliverableId,
    );
    if (responseMember?.coordinates === null || responseMember?.coordinates === undefined) {
      throw new Error("response replay member coordinates must be readable");
    }
    const replayPendingRecord = approvedDispositionRecord({
      schemaVersion: 1,
      semanticsVersion: "review-advisory/v1",
      repositoryId,
      operationId: replayAttemptId,
      candidate: null,
      errand: null,
      deliveryMember: {
        kind: "delivery-member",
        planId: fixture.plan.planId,
        deliverableId: selectedDeliverableId,
        workUnitId: fixture.plan.workUnitId,
        head: reviewedHead,
      },
      source: replaySource,
      approvedDisposition: replayApprovedDisposition,
      fixAuthorization: createFixAuthorization({
        dispositionState: replayApprovedDisposition,
        oldTarget: replayOldTarget,
      }),
      errandFixResponse: null,
      deliveryMemberFixResponse: null,
    });
    const replayResponse = advanceDeliveryReviewFixResponse({
      record: replayPendingRecord,
      oldTarget: replayOldTarget,
      hostedTarget: { repository: "owner/repo", pullRequest: 401, headSha: reviewedHead },
      currentHead: responseMember.coordinates.head,
      currentTree: responseMember.coordinates.tree,
      applicability: "focused",
      verificationEvidenceRefs: ["verification://durable-response-replay"],
      verifiedAt: "2026-08-31T12:11:00Z",
    });
    if (replayResponse.status === "refused") throw new Error(replayResponse.reason);
    await new LocalApprovedDispositionRecordStore(publisher).appendDispositionRecord(replayResponse.record);
    await publishHostedTerminalProgressFixture(new LocalReviewOperationStateStore(publisher), {
      operationId: replayOperationId,
      repositoryId,
      lineage: hostedTerminal4.hosted.admission.lineage,
      logicalPass: 1,
      changeRequestId: `pull/${hostedTerminal4.hosted.target.pullRequest}`,
      headSha: hostedTerminal4.hosted.target.headSha,
      sourceId: "codex-pr",
      outcome: "findings",
      terminal: hostedTerminal4,
      now: "2026-08-31T12:12:00Z",
    });

    const responseApplicability = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(responseApplicability.exitCode, `${responseApplicability.stderr}\n${responseApplicability.stdout}`).toBe(0);
    const responseApplicabilityStop = JSON.parse(responseApplicability.stdout) as {
      reviewStatus: { selectionAction: unknown };
    };
    expect(responseApplicabilityStop, responseApplicability.stdout).toMatchObject({
      status: "review-status-required",
      nextAction: "resolve-review-applicability",
    });
    const retainedResponseSelection = await runArcWithStdin(
      ["candidate", "applicability", "resolve", fixture.plan.workUnitId, "-"],
      fixture.repository,
      `${JSON.stringify({
        kind: "review-applicability-selection",
        offer: responseApplicabilityStop.reviewStatus.selectionAction,
        selection: {
          selectedBy: "maintainer-1",
          selectedAt: "2026-08-31T12:13:00Z",
          choice: "review-required",
        },
      })}\n`,
      { env: fixture.env },
    );
    expect(
      retainedResponseSelection.exitCode,
      `${retainedResponseSelection.stderr}\n${retainedResponseSelection.stdout}`,
    ).toBe(0);
    const retainedResponseEffect = JSON.parse(retainedResponseSelection.stdout) as {
      recordEffect: { path: string; digest: string };
    };
    const replayedResponse = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({
        repository: "owner/repo",
        remote: "origin",
        recordEffects: [retainedResponseEffect.recordEffect],
      })}\n`,
      { env: fixture.env },
    );
    expect(replayedResponse.exitCode, `${replayedResponse.stderr}\n${replayedResponse.stdout}`).toBe(0);
    expect(JSON.parse(replayedResponse.stdout), replayedResponse.stdout).toMatchObject({
      status: "hosted-settlement-required",
      nextAction: "review-hosted-settle",
      responsePlan: {
        source: { kind: "hosted", attemptRef: replaySource.attemptRef },
        findings: [{ findingId: finding.findingId }],
      },
      response: {
        state: "delivery-member-current",
        payload: {
          hostedSettlementPlan: {
            beforeFixFindingIds: [],
            afterFixFindingIds: [finding.findingId],
          },
        },
      },
      effectLog: [
        { kind: "commit", recordClass: "review-applicability-selection" },
        { kind: "push" },
        { kind: "dispatch", actionKind: "delivery-reconcile", resultStatus: "rebound" },
        { kind: "dispatch", actionKind: "review-respond", resultStatus: "delivery-member-current" },
      ],
    });
    await settleHostedAttemptFinding(new LocalReviewOperationStateStore(publisher), {
      operationId: replayOperationId,
      attemptId: replayAttemptId,
      dispositionSetId: replayApprovedDisposition.dispositionSet.dispositionSetId,
      findingId: finding.findingId,
      disposition: "fix",
      actorIdentity: "host-actor-1",
      target: hostedTerminal4.hosted.target,
      fixTarget: { ...hostedTerminal4.hosted.target, headSha: responseMember.coordinates.head },
      commentId: finding.commentId,
      threadId: finding.threadId,
      replyDigest: canonicalDigest({ reply: "published member fix" }),
      replyId: "reply-published-member-fix",
      now: "2026-08-31T12:14:00Z",
    });
    const continuedAfterResponseSettlement = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(
      continuedAfterResponseSettlement.exitCode,
      `${continuedAfterResponseSettlement.stderr}\n${continuedAfterResponseSettlement.stdout}`,
    ).toBe(0);
    expect(JSON.parse(continuedAfterResponseSettlement.stdout), continuedAfterResponseSettlement.stdout)
      .toMatchObject({ status: "review-status-required", nextAction: "select-coverage", effectLog: [],
        reviewStatus: { coverageSelectionAction: { choices: [
          { sourceId: "delegated-agent", coverage: "incremental" }, { sourceId: "delegated-agent", coverage: "complete" },
        ] } },
      });

    const retainedTarget = createReviewTarget({
      schemaVersion: oldTarget.schemaVersion,
      semanticsVersion: oldTarget.semanticsVersion,
      kind: oldTarget.kind,
      repositoryId,
      baseRef: oldTarget.baseRef,
      diffBaseSha: oldTarget.diffBaseSha,
      diffBaseTree: oldTarget.diffBaseTree,
      headSha: oldTarget.headSha,
      headTree: oldTarget.headTree,
    });
    const retainedRequirement = createReviewRequirement({
      target: retainedTarget,
      projection: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"f".repeat(64)}`,
        retrigger: "full-final",
        count: 1,
      },
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "checkpoint",
    });
    if (retainedRequirement === null) throw new Error("retained review requirement must derive");
    const retainedAttemptIds = ["retained-first", "retained-second"];
    const retainedProducerIds: string[] = [];
    for (const [index, retainedAttemptId] of retainedAttemptIds.entries()) {
      const hostedTerminal5 = deliveryHostedTerminal({
        repositoryId: retainedTarget.repositoryId,
        logicalPass: index + 1,
        target: { repository: "owner/repo", pullRequest: 401, headSha: reviewedHead },
        reviewTarget: retainedTarget,
        requirement: retainedRequirement,
        vehicle: DeliveryReviewMemberVehicleSchema.parse({
                    kind: "delivery-member",
                    planId: fixture.plan.planId,
                    deliverableId: selectedDeliverableId,
                    workUnitId: fixture.plan.workUnitId,
                    head: reviewedHead,
                  }),
        actorIdentity: `host-actor-retained-${index + 1}`,
        outcome: "clean",
        findings: [],
        settledFindingIds: [],
      });
      retainedProducerIds.push(hostedTerminal5.attemptId);
      await publishHostedTerminalProgressFixture(new LocalReviewOperationStateStore(publisher), {
        operationId: `lane-progress/${retainedAttemptId}`,
        repositoryId,
        lineage: hostedTerminal5.hosted.admission.lineage,
        logicalPass: index + 1,
        changeRequestId: `pull/${hostedTerminal5.hosted.target.pullRequest}`,
        headSha: hostedTerminal5.hosted.target.headSha,
        sourceId: "codex-pr",
        outcome: "clean",
        terminal: hostedTerminal5,
        now: `2026-08-31T12:${15 + index}:00Z`,
      });
    }
    expect(new Set([replayAttemptId, ...retainedProducerIds]).size)
      .toBe(retainedAttemptIds.length + 1);

    const resumedWithRetainedAttempts = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );
    expect(
      resumedWithRetainedAttempts.exitCode,
      `${resumedWithRetainedAttempts.stderr}\n${resumedWithRetainedAttempts.stdout}`,
    ).toBe(0);
    const latestCoverageStop = JSON.parse(resumedWithRetainedAttempts.stdout) as {
      reviewStatus: {
        selectionAction: {
          kind: string;
          projection: { selector: { priorAttemptId: string } };
        };
      };
    };
    expect(latestCoverageStop, resumedWithRetainedAttempts.stdout).toMatchObject({
      command: "delivery review-fix continue",
      status: "review-status-required",
      nextAction: "resolve-review-applicability",
      reviewStatus: {
        selectionAction: {
          kind: "review-applicability-selection",
          projection: { selector: { priorAttemptId: retainedProducerIds.at(-1) } },
        },
      },
    });

    const resolvedCoverage = await runArcWithStdin(
      ["candidate", "applicability", "resolve", fixture.plan.workUnitId, "-"],
      fixture.repository,
      `${JSON.stringify({
        kind: "review-applicability-selection",
        offer: latestCoverageStop.reviewStatus.selectionAction,
        selection: {
          selectedBy: "maintainer-1",
          selectedAt: "2026-08-31T12:30:00Z",
          choice: "covered",
        },
      })}\n`,
      { env: fixture.env },
    );
    expect(resolvedCoverage.exitCode, `${resolvedCoverage.stderr}\n${resolvedCoverage.stdout}`).toBe(0);
    expect(JSON.parse(resolvedCoverage.stdout), resolvedCoverage.stdout).toMatchObject({
      mode: "review-applicability-resolve",
      state: "resolved",
      nextAction: "commit-selection",
      choice: "covered",
    });
    const resolvedCoverageEffect = JSON.parse(resolvedCoverage.stdout) as {
      recordEffect: { path: string; digest: string };
    };
    const selectedCandidate = await readCandidateRecord(fixture.repository, fixture.plan.workUnitId);
    expect(selectedCandidate).not.toBeNull();
    expect(candidateReviewApplicabilitySelections(selectedCandidate!).map(
      ({ selector }) => selector.priorAttemptId,
    )).toEqual([
      replayAttemptId,
      retainedProducerIds.at(-1),
    ]);

    const continuedAfterCoverage = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({
        repository: "owner/repo",
        remote: "origin",
        recordEffects: [resolvedCoverageEffect.recordEffect],
      })}\n`,
      { env: fixture.env },
    );
    expect(continuedAfterCoverage.exitCode, `${continuedAfterCoverage.stderr}\n${continuedAfterCoverage.stdout}`).toBe(0);
    const afterCoverage = JSON.parse(continuedAfterCoverage.stdout) as {
      status: string;
      nextAction: string;
      reviewStatus: {
        action: DeliveryLocalReviewAdmission;
      };
      effectLog: readonly { kind: string; actionKind?: string; recordClass?: string }[];
    };
    expect(afterCoverage).toMatchObject({
      status: "review-status-required",
      nextAction: "review-local-prepare",
      reviewStatus: {
        action: {
          sourceId: "delegated-agent",
          vehicle: { deliverableId: fixture.plan.members[1]!.deliverableId },
          scopeSelection: { mode: "chunked" },
        },
      },
      effectLog: [
        { kind: "commit", recordClass: "review-applicability-selection" },
        { kind: "push" },
        { kind: "dispatch", actionKind: "delivery-reconcile", resultStatus: "rebound" },
      ],
    });
    expect(afterCoverage.effectLog.filter(({ kind }) => kind === "commit")).toEqual([
      expect.objectContaining({ kind: "commit", recordClass: "review-applicability-selection" }),
    ]);
    expect(afterCoverage.effectLog.filter(({ kind }) => kind === "push")).toHaveLength(1);

    const localAdmission = afterCoverage.reviewStatus.action;
    expect(localAdmission.scopeSelection?.target).toEqual(localAdmission.target);
    const preparedLocal = await runArcWithStdin(
      ["review", "local", "prepare", "-"],
      fixture.repository,
      `${JSON.stringify({
        schemaVersion: 1,
        evaluatorIdentity: "fresh-chunk-aggregate-reviewer",
        routingFacts: {
          contentKind: "code-bearing",
          reviewRisk: "routine",
          changeDeterminacy: "ordinary",
          ownership: "self",
          surfaceAuthority: "ordinary",
        },
        deliveryAdmission: localAdmission,
      })}\n`,
      { env: fixture.env },
    );
    expect(preparedLocal.exitCode, `${preparedLocal.stderr}\n${preparedLocal.stdout}`).toBe(0);
    const localPreparation = JSON.parse(preparedLocal.stdout) as {
      state: string;
      nextAction: string;
      payload: {
        operationId: string;
        target: { targetId: string; headSha: string; headTree: string };
        request: { evaluatorIdentity: string };
        reviewerPayload: {
          sourceDigest: string;
          guidanceDigest: string;
          guidance: { rubricVersion: string; rubricDigest: string };
        };
      };
    };
    expect(localPreparation).toMatchObject({ state: "ready", nextAction: "launch-review" });
    const persistedLocal = await new LocalReviewOperationStateStore(publisher)
      .readOperation(localPreparation.payload.operationId);
    expect(persistedLocal.state).toMatchObject({ deliveryAdmission: localAdmission });
    const localOperation = persistedLocal.state;
    if (localOperation?.kind !== "local-review") throw new Error("local review operation is unavailable");

    // Observe the same admission once a correction is staged on the top branch, then restore the tree so the
    // rest of this chain runs against the state it expects.
    await writeFile(join(fixture.repository, "top-correction.txt"), "staged correction\n");
    await git(fixture.repository, ["add", "top-correction.txt"]);
    const stagedPrepare = await runArcWithStdin(
      ["review", "local", "prepare", "-"],
      fixture.repository,
      `${JSON.stringify({
        schemaVersion: 1,
        evaluatorIdentity: "fresh-chunk-aggregate-reviewer",
        routingFacts: {
          contentKind: "code-bearing",
          reviewRisk: "routine",
          changeDeterminacy: "ordinary",
          ownership: "self",
          surfaceAuthority: "ordinary",
        },
        deliveryAdmission: localAdmission,
      })}\n`,
      { env: fixture.env },
    );
    expect(stagedPrepare.exitCode, `${stagedPrepare.stderr}\n${stagedPrepare.stdout}`).toBe(0);
    expect(JSON.parse(stagedPrepare.stdout)).toMatchObject({
      state: "ready",
      nextAction: "launch-review",
      payload: { operationId: localPreparation.payload.operationId },
    });
    await git(fixture.repository, ["rm", "--cached", "-f", "top-correction.txt"]);
    await unlink(join(fixture.repository, "top-correction.txt"));
    const afterUnstage = await runArcWithStdin(
      ["review", "local", "prepare", "-"],
      fixture.repository,
      `${JSON.stringify({
        schemaVersion: 1,
        evaluatorIdentity: "fresh-chunk-aggregate-reviewer",
        routingFacts: {
          contentKind: "code-bearing",
          reviewRisk: "routine",
          changeDeterminacy: "ordinary",
          ownership: "self",
          surfaceAuthority: "ordinary",
        },
        deliveryAdmission: localAdmission,
      })}\n`,
      { env: fixture.env },
    );
    // Clearing the index restores the admission the driver already minted, so the stop is recoverable without
    // re-deriving anything — the operator just has to know that is what it wants, which the failure never says.
    expect(afterUnstage.exitCode, `${afterUnstage.stderr}\n${afterUnstage.stdout}`).toBe(0);
    expect(JSON.parse(afterUnstage.stdout)).toMatchObject({ state: "ready", nextAction: "launch-review" });

    const resumedLocal = await runArcWithStdin(
      ["review", "local", "resume", "-"],
      fixture.repository,
      `${JSON.stringify({
        schemaVersion: 1,
        operationId: localPreparation.payload.operationId,
      })}\n`,
      { env: fixture.env },
    );
    expect(resumedLocal.exitCode, `${resumedLocal.stderr}\n${resumedLocal.stdout}`).toBe(0);
    expect(JSON.parse(resumedLocal.stdout)).toMatchObject({ state: "suspended", nextAction: "wait" });

    const localAttestation = await runArcWithStdin(
      ["review", "local", "attest", "-"],
      fixture.repository,
      `${JSON.stringify({
        schemaVersion: 1,
        operationId: localPreparation.payload.operationId,
        result: {
          status: "complete",
          disclosure: chunkedEvaluatorDisclosure(),
          result: "clean",
          targetId: localPreparation.payload.target.targetId,
          headSha: localPreparation.payload.target.headSha,
          headTree: localPreparation.payload.target.headTree,
          rubricVersion: localOperation.requirement.rubricVersion,
          rubricDigest: localOperation.requirement.rubricDigest,
          sourceDigest: localPreparation.payload.reviewerPayload.sourceDigest,
          guidanceDigest: localPreparation.payload.reviewerPayload.guidanceDigest,
          evaluatorIdentity: localPreparation.payload.request.evaluatorIdentity,
          reviewRunId: "run-chunked-member-aggregate",
          applicabilityId: null,
          findings: [],
        },
      })}\n`,
      { env: fixture.env },
    );
    expect(localAttestation.exitCode, `${localAttestation.stderr}\n${localAttestation.stdout}`).toBe(0);
    expect(JSON.parse(localAttestation.stdout)).toMatchObject({
      state: "attested-current",
      nextAction: "reduce",
    });

    const continuedAfterLocal = await runArcWithStdin(
      ["delivery", "review-fix", "continue", "-"],
      fixture.repository,
      `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
      { env: { ...fixture.env, ARC_FAKE_SMALL_REVIEW_NUMSTAT: "1" } },
    );
    expect(continuedAfterLocal.exitCode, `${continuedAfterLocal.stderr}\n${continuedAfterLocal.stdout}`).toBe(0);
    const afterLocal = JSON.parse(continuedAfterLocal.stdout) as {
      status: string;
      nextAction: string;
      reviewStatus: {
        action: {
          target: { repository: string; pullRequest: number; headSha: string };
          provider: "coderabbit-pr" | "codex-pr";
          coverage: "complete" | "incremental";
          vehicle: {
            kind: "delivery-member";
            planId: string;
            deliverableId: string;
            workUnitId: string;
            head: string;
          };
        };
      };
      effectLog: readonly unknown[];
    };
    expect(afterLocal).toMatchObject({
      status: "review-status-required",
      nextAction: "review-hosted-request",
      reviewStatus: {
        action: {
          provider: "codex-pr",
          vehicle: { deliverableId: fixture.plan.members[2]!.deliverableId },
        },
      },
      effectLog: [],
    });

    const requestedAction = afterLocal.reviewStatus.action;
    const finalState = await fixture.states.read(fixture.plan.planId);
    if (finalState.status !== "ok" || finalState.value === null) {
      throw new Error("final correction state must be readable");
    }
    const requestedMember = finalState.value.value.members.find(
      ({ deliverableId }) => deliverableId === requestedAction.vehicle.deliverableId,
    );
    if (requestedMember?.coordinates === null || requestedMember?.coordinates === undefined) {
      throw new Error("pending request member coordinates must be readable");
    }
    const requestedReviewTarget = createReviewTarget({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      kind: "delivery-member",
      repositoryId,
      baseRef: "main",
      diffBaseSha: requestedMember.coordinates.base,
      diffBaseTree: await git(fixture.repository, ["rev-parse", `${requestedMember.coordinates.base}^{tree}`]),
      headSha: requestedMember.coordinates.head,
      headTree: requestedMember.coordinates.tree,
    });
    const requestedRequirement = createReviewRequirement({
      target: requestedReviewTarget,
      projection: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"f".repeat(64)}`,
        retrigger: "full-final",
        count: 1,
      },
      acceptableSources: [{ sourceKind: "hosted", qualifier: requestedAction.provider }],
      initialAdmission: "checkpoint",
    });
    if (requestedRequirement === null) throw new Error("pending hosted requirement must derive");
    const requestedVehicle = DeliveryReviewMemberVehicleSchema.parse(requestedAction.vehicle);
    const pendingHandle = HostedRequestHandleSchema.parse({
      schemaVersion: 1 as const,
      provider: requestedAction.provider,
      requestedCoverage: requestedAction.coverage,
      effectiveCoverage: requestedAction.coverage,
      target: requestedAction.target,
      artifact: {
        kind: "issue-comment" as const,
        id: "pending-correction-request",
        url: "https://example.test/pending-correction-request",
        createdAt: "2026-08-31T12:45:00.000Z",
      },
      vehicle: requestedVehicle,
      admission: createHostedAdmission({
        schemaVersion: 1,
        repositoryId,
        lineage: {
          kind: "delivery-member",
          planId: requestedVehicle.planId,
          deliverableId: requestedVehicle.deliverableId,
          workUnitId: requestedVehicle.workUnitId,
        },
        logicalPass: 1,
        sourceId: requestedAction.provider,
        target: requestedAction.target,
        requestedCoverage: requestedAction.coverage,
        vehicle: requestedVehicle,
        reviewTarget: requestedReviewTarget,
        requirement: requestedRequirement,
        actorIdentity: "host-actor-1",
      }),
    });
    const pendingStore = new LocalReviewOperationStateStore(publisher);
    const pendingAdmission = await recordHostedRequestAdmission(pendingStore, {
      repositoryId,
      lineage: pendingHandle.admission.lineage,
      request: {
        schemaVersion: 1,
        target: pendingHandle.target,
        provider: pendingHandle.provider,
        coverage: pendingHandle.requestedCoverage,
        vehicle: pendingHandle.vehicle,
      },
      progressVehicle: pendingHandle.vehicle,
      reviewTarget: requestedReviewTarget,
      requirement: requestedRequirement,
      actorIdentity: "host-actor-1",
      authorizeCapacity: async () => undefined,
      now: "2026-08-31T12:45:00.000Z",
    });
    if (pendingAdmission.state !== "admitted") throw new Error("pending hosted request must admit");
    await acknowledgeHostedRequest(pendingStore, {
      admission: pendingAdmission.admission,
      handle: pendingHandle,
      now: "2026-08-31T12:45:01.000Z",
    });
    for (let replay = 0; replay < 2; replay += 1) {
      const awaiting = await runArcWithStdin(
        ["delivery", "review-fix", "continue", "-"],
        fixture.repository,
        `${JSON.stringify({ repository: "owner/repo", remote: "origin" })}\n`,
        { env: fixture.env },
      );
      expect(awaiting.exitCode, `${awaiting.stderr}\n${awaiting.stdout}`).toBe(0);
      expect(JSON.parse(awaiting.stdout), awaiting.stdout).toMatchObject({
        command: "delivery review-fix continue",
        status: "review-status-required",
        stopKind: "external-wait",
        nextAction: "review-hosted-await",
        reviewStatus: { action: { schemaVersion: 1, handle: pendingHandle } },
        effectLog: [],
      });
    }
  }, timeLimit("derived498789ms"));

  it("plans a bound terminal correction as ordinary top authoring", async () => {
    const fixture = await positionFixture();
    const selectedDeliverableId = fixture.plan.members.at(-1)!.deliverableId;
    const result = await runArcWithStdin(
      ["delivery", "review-fix", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        selectedDeliverableId,
        repository: "owner/repo",
        remote: "origin",
        entryMode: "execution",
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery review-fix plan",
      status: "planned",
      route: "terminal-authoring",
      selectedDeliverableId,
      affectedDeliverableIds: [selectedDeliverableId],
      nextAction: "author-terminal",
    });
  });

  it("plans a published terminal correction as exact rebind before resuming position", async () => {
    const fixture = await positionFixture("terminal-authoring");
    const selectedDeliverableId = fixture.plan.members.at(-1)!.deliverableId;
    const result = await runArcWithStdin(
      ["delivery", "review-fix", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        selectedDeliverableId,
        repository: "owner/repo",
        remote: "origin",
        entryMode: "integrating",
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery review-fix plan",
      status: "planned",
      route: "terminal-rebind",
      selectedDeliverableId,
      affectedDeliverableIds: [selectedDeliverableId],
      nextAction: "reconcile-terminal-publication",
      reconcileInput: {
        planId: fixture.plan.planId,
        repository: "owner/repo",
        remote: "origin",
        continuation: "read-position",
      },
    });
  });

  it("plans the operator fallback for a selected member whose dependent suffix still needs refresh", async () => {
    const fixture = await positionFixture("selected-change-settled");
    const selectedDeliverableId = fixture.plan.members[0]!.deliverableId;
    const dependentDeliverableId = fixture.plan.members[1]!.deliverableId;
    const result = await runArcWithStdin(
      ["delivery", "refresh", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        repository: "owner/repo",
        remote: "origin",
        trigger: { kind: "landing-refused", reason: "conflict" },
        mechanics: "operator-initiated",
        scope: { kind: "dependent-suffix", selectedDeliverableId },
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery refresh plan",
      status: "refresh-required",
      mechanics: "operator-initiated",
      plannedSuffix: [dependentDeliverableId],
    });
  });

  it("requires the exact selected-member scope for review-fix fallback planning", async () => {
    const fixture = await positionFixture("selected-change-settled");
    const request = {
      planId: fixture.plan.planId,
      repository: "owner/repo",
      remote: "origin",
      trigger: { kind: "landing-refused", reason: "conflict" },
      mechanics: "operator-initiated",
    } as const;
    const missing = await runArcWithStdin(
      ["delivery", "refresh", "plan", "-"],
      fixture.repository,
      `${JSON.stringify(request)}\n`,
      { env: fixture.env },
    );
    expect(missing.exitCode).toBe(1);
    expect(JSON.parse(missing.stdout)).toMatchObject({
      status: "refused",
      reason: "selected-member-invalid",
    });

    const complete = await runArcWithStdin(
      ["delivery", "refresh", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        ...request,
        scope: { kind: "complete-remainder" },
      })}\n`,
      { env: fixture.env },
    );
    expect(complete.exitCode).toBe(1);
    expect(JSON.parse(complete.stdout)).toMatchObject({
      status: "refused",
      reason: "selected-member-invalid",
    });

    const wrong = await runArcWithStdin(
      ["delivery", "refresh", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        ...request,
        scope: {
          kind: "dependent-suffix",
          selectedDeliverableId: fixture.plan.members.at(-1)!.deliverableId,
        },
      })}\n`,
      { env: fixture.env },
    );
    expect(wrong.exitCode).toBe(1);
    expect(JSON.parse(wrong.stdout)).toMatchObject({
      status: "refused",
      reason: "selected-member-invalid",
    });

    const unchanged = await runArcWithStdin(
      ["delivery", "refresh", "plan", "-"],
      fixture.repository,
      `${JSON.stringify({
        ...request,
        scope: {
          kind: "dependent-suffix",
          selectedDeliverableId: fixture.plan.members[1]!.deliverableId,
        },
      })}\n`,
      { env: fixture.env },
    );
    expect(unchanged.exitCode).toBe(1);
    expect(JSON.parse(unchanged.stdout)).toMatchObject({
      status: "refused",
      reason: "selected-member-invalid",
    });
  });

  it("adopts an externally refreshed dependent suffix after selected-member publication", async () => {
    const fixture = await positionFixture("selected-change-external-refresh");
    const selectedDeliverableId = fixture.plan.members[0]!.deliverableId;
    const result = await runArcWithStdin(
      ["delivery", "refresh", "adopt", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        repository: "owner/repo",
        remote: "origin",
        scope: { kind: "dependent-suffix", selectedDeliverableId },
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    const rawAdopted = JSON.parse(result.stdout) as {
      readonly state: { readonly value: unknown };
    };
    const adopted = {
      ...rawAdopted, state: { ...rawAdopted.state, value: DeliveryStateV1Schema.parse(rawAdopted.state.value) },
    };
    expect(adopted).toMatchObject({
      command: "delivery refresh adopt",
      status: "applied",
      selectedDeliverableId,
      nextAction: "verify-review-fix",
      verification: { memberDeliverableIds: [selectedDeliverableId], commitGateRequired: true },
      acknowledgementInput: {
        planId: fixture.plan.planId,
        selectedDeliverableId,
        continuationDigest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u),
      },
      state: {
        value: {
          activeOperation: null,
          pendingReviewFixVerification: {
            selectedDeliverableId,
            memberDeliverableIds: [selectedDeliverableId],
          },
        },
      },
    });
    expect(adopted.state.value.members[0]?.coordinates?.head).toBe(fixture.selectedFirstHead);
    expect(adopted.state.value.members[1]?.coordinates?.base).toBe(fixture.selectedFirstHead);
  });

  it("refuses ordinary external adoption while a selected correction awaits dependent refresh", async () => {
    const fixture = await positionFixture("selected-change-external-refresh");
    const before = await fixture.states.read(fixture.plan.planId);
    const result = await runArcWithStdin(
      ["delivery", "refresh", "adopt", "-"],
      fixture.repository,
      `${JSON.stringify({
        planId: fixture.plan.planId,
        repository: "owner/repo",
        remote: "origin",
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery refresh adopt",
      status: "refused",
      reason: "selected-member-invalid",
    });
    await expect(fixture.states.read(fixture.plan.planId)).resolves.toEqual(before);
  });

  it("clears an unapplied selected review fix while terminal authoring remains append-only", async () => {
    const fixture = await positionFixture("selected-change-terminal-authoring-before");
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "retryable",
      transition: "cleared",
      action: "delivery-review-fix-publish",
      selector: {
        operationKind: "rewrite",
        mode: "selected-change",
        affectedDeliverableIds: [fixture.plan.members[0]!.deliverableId],
      },
    });
    await expect(fixture.states.read(fixture.plan.planId)).resolves.toMatchObject({
      status: "ok",
      value: { revision: 3, value: { activeOperation: null } },
    });
  });

  it("clears an interrupted initial target bind after disjoint protected-base movement", async () => {
    const fixture = await positionFixture();
    const prior = await fixture.states.read(fixture.plan.planId);
    expect(prior.status).toBe("ok");
    if (prior.status !== "ok" || prior.value === null) return;
    const first = prior.value.value.members[0]!;
    const target = prior.value.value.target!;
    const initial = constructInitialDeliveryState(fixture.plan, {
      kind: "pushed-ref",
      deliverableId: first.deliverableId,
      ref: first.ref!,
      coordinates: first.coordinates!,
    });
    expect(initial.status).toBe("constructed");
    if (initial.status !== "constructed") return;
    expect(await fixture.states.publish(fixture.plan.planId, initial.state, prior.value.revision))
      .toMatchObject({ status: "ok" });
    const before = { target: null, members: [initial.state.members[0]!] };
    const reserved = reserveDeliveryOperation({ revision: 2, value: initial.state }, fixture.plan, {
      operationId: "interrupted-initial-target-bind",
      kind: "materialize",
      affectedDeliverableIds: [first.deliverableId],
      expectedStateRevision: 2,
      before,
      requested: { ...before, target },
    });
    expect(reserved.status).toBe("reserved");
    if (reserved.status !== "reserved") return;
    expect(await fixture.states.publish(fixture.plan.planId, reserved.state, 2))
      .toMatchObject({ status: "ok" });

    await git(fixture.repository, ["switch", "-c", "advanced-target", target.coordinates!.head]);
    await writeFile(join(fixture.repository, "unrelated.txt"), "disjoint movement\n");
    await git(fixture.repository, ["add", "unrelated.txt"]);
    await git(fixture.repository, ["commit", "-m", "advance protected target"]);
    await git(fixture.repository, ["push", "origin", "HEAD:refs/heads/main"]);

    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: fixture.env },
    );
    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "retryable",
      transition: "cleared",
      action: "delivery-publish",
      selector: { operationKind: "materialize", affectedDeliverableIds: [first.deliverableId] },
    });
    await expect(fixture.states.read(fixture.plan.planId)).resolves.toMatchObject({
      status: "ok",
      value: { revision: 4, value: { target: null, activeOperation: null } },
    });
  });

  it("continues an applied selected review fix into dependent refresh after interruption", async () => {
    const fixture = await positionFixture("selected-change-terminal-authoring-applied");
    const selectedDeliverableId = fixture.plan.members[0]!.deliverableId;
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "applied",
      nextAction: "execute-provider-refresh",
      selectedDeliverableId,
      verification: {
        memberDeliverableIds: [selectedDeliverableId],
        commitGateRequired: true,
      },
    });
    const state = await fixture.states.read(fixture.plan.planId);
    expect(state).toMatchObject({
      status: "ok",
      value: { revision: 3, value: { activeOperation: null } },
    });
    expect(state.status === "ok" && state.value?.value.members[0]?.coordinates?.head)
      .toBe(fixture.selectedFirstHead);
  });

  it("returns a typed refusal when fresh observation is unavailable", async () => {
    const fixture = await positionFixture();
    const result = await runArcWithStdin(
      ["delivery", "position", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: { ...fixture.env, ARC_FAKE_TARGET_UNAVAILABLE: "1" } },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery position",
      status: "refused",
      reason: "position-unavailable",
    });
  });

  it("keeps a freshly recoverable active operation on the reconciliation route", async () => {
    const fixture = await positionFixture("review-fix");
    const result = await runArcWithStdin(
      ["delivery", "position", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery position",
      status: "refused",
      reason: "operation-active",
    });
    await expect(fixture.states.read(fixture.plan.planId)).resolves.toMatchObject({
      status: "ok",
      value: { revision: 2, value: { activeOperation: { operationId: "interrupted-position-operation" } } },
    });
  });

  it("routes an interrupted native landing to reconciliation before fresh observation", async () => {
    const fixture = await positionFixture("native");
    const result = await runArcWithStdin(
      ["delivery", "position", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: { ...fixture.env, ARC_FAKE_TARGET_UNAVAILABLE: "1" } },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery position",
      status: "refused",
      reason: "operation-active",
    });
    await expect(fixture.states.read(fixture.plan.planId)).resolves.toMatchObject({
      status: "ok",
      value: {
        revision: 2,
        value: { activeOperation: { operationId: "interrupted-native-position-operation" } },
      },
    });
  });

  it("routes a partially published provider refresh to reconciliation before fresh observation", async () => {
    const fixture = await positionFixture("provider-refresh-partial");
    const result = await runArcWithStdin(
      ["delivery", "position", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery position",
      status: "refused",
      reason: "operation-active",
    });
    await expect(fixture.states.read(fixture.plan.planId)).resolves.toMatchObject({
      status: "ok",
      value: {
        revision: 2,
        value: { activeOperation: { operationId: "interrupted-provider-refresh-position-operation" } },
      },
    });
  });

  it("resumes the bound chain at a terminal top that advanced by an append-only commit", async () => {
    const fixture = await positionFixture("terminal-authoring");

    const positioned = await runArcWithStdin(
      ["delivery", "position", "-"],
      fixture.repository,
      `${fixture.request}\n`,
      { env: fixture.env },
    );

    // Read after the hold, for the same reason: the awaited result comes with a zero exit code.
    expectPinnedObservation(JSON.parse(positioned.stdout), {
      behavior:
        "An append-only advance on a terminal top should not cost the chain its position, so position " +
        "should resume it rather than send the caller back to plan a correction it has not been asked for.",
      observed: { status: "refused", reason: "review-fix-routing-required", nextAction: "plan-review-fix" },
      target: { status: "position" },
    });
    expect(positioned.exitCode, `${positioned.stderr}\n${positioned.stdout}`).toBe(1);
  });

  it("opens a session over a terminal top that advanced by an append-only commit", async () => {
    useInRepoDeliveryEntry();
    const orient = async (scenario?: ActiveOperationScenario): Promise<HandlerRunResult> => {
      const fixture = await positionFixture(scenario);
      const workUnitId = fixture.plan.workUnitId;
      const branch = `feat/${workUnitId}`;
      await git(fixture.repository, ["switch", "-c", branch]);
      await git(fixture.repository, ["push", "-u", "origin", branch]);
      const activeDir = join(fixture.repository, ".arc", "active");
      await mkdir(activeDir, { recursive: true });
      await writeFile(join(activeDir, `tasks-${workUnitId}.md`), [
        `# Task List: ${workUnitId}`,
        "",
        renderDeliveryPlanSection(fixture.plan),
        "## **Phase 1:** Members",
        "",
        "### `[x]` **1.1 Close member one**",
        "",
      ].join("\n"));
      await writeFile(join(activeDir, `meta-${workUnitId}.md`), makeMetaFixture(workUnitId, {
        owner: "test-user",
        state: "Integrating",
        branch,
        taskList: `tasks-${workUnitId}.md`,
        currentWorkflow: "integrate-work-unit",
        lastCompleted: "Task 1.1 — Close member one",
        nextAction: "Resume hosted review",
      }));
      await git(fixture.repository, ["add", "-A"]);
      await git(fixture.repository, ["commit", "--no-verify", "-m", "orientation fixture"]);
      return await runArc(["status", "--session-init", "--json"], fixture.repository, {
        env: fixture.env,
      });
    };

    const advanced = await orient("terminal-authoring");
    const held = await orient();

    const position = (result: HandlerRunResult): unknown => {
      expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
      return (JSON.parse(result.stdout) as { deliveryPosition: unknown }).deliveryPosition;
    };
    expect(position(held)).toMatchObject({
      ok: true,
      value: { workUnitId: "delivery-plan-record", landedCount: 0, totalCount: 3, activeOperation: null },
    });
    expect(position(advanced)).toEqual(position(held));
  });
  });
}
