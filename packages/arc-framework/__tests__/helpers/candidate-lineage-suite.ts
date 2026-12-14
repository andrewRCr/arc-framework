/**
 * Handler-seam integration coverage for the Candidate lineage a review fix advances.
 *
 * `attest → local review → respond → attest` is driven through the public verbs, so the response
 * evidence under test is the one the commands actually wrote. The checkpoint's convergence guard then
 * runs over the production Candidate reader rather than a hand-built record: the host-dependent reads
 * ahead of it are stubbed, the Candidate reduction it branches on is not.
 */
import { withReviewReport } from "../fixtures/review-report-input.js";
import { captureCandidateFixResume, resumeVerifiedCandidate } from "./resume-verified-candidate.js";

import { selectsCandidateLineageCase, type CandidateLineagePartition } from "./candidate-lineage-cases.js";
import { makeInteractionContext } from "./interaction-context.js";
import { collectCandidateSubjectTarget } from "./candidate-subject.js";
import { makeMetaFixture } from "./meta-fixture.js";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";

import { afterAll, afterEach, describe, expect, it as vitestIt, onTestFinished, vi } from "vitest";

import { handleDeliveryEntryInspect } from "../../src/handlers/delivery-entry.js";
import { handleInit } from "../../src/handlers/init.js";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import { handleLocus } from "../../src/handlers/locus.js";
import {
  handleReviewFrontlineResolve, handleReviewFrontlineRun,
  handleReviewLocalAttest,
  handleReviewLocalPrepare,
  handleReviewPrePublication,
  handleReviewReduce,
  handleReviewRespond,
} from "../../src/handlers/review.js";
import { resolveProcessInteractionContext } from "../../src/lib/command-input/interaction-context.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { writeWorktreeOwnershipMarker } from "../../src/lib/git/worktree-marker.js";
import {
  RepositoryDeliveryPlanStore,
  RepositoryDeliveryStateStore,
} from "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import { DeliveryStateV1Schema } from "../../src/lib/delivery/schema.js";
import { renderDeliveryPlanSection } from "../../src/lib/delivery/task-list-render.js";
import { gitExec } from "../../src/lib/io-context.js";
import { runActiveStatus } from "../../src/commands/active.js";
import { CanonicalDigestSchema, canonicalDigest, SlugSchema } from "../../src/lib/kernel/index.js";
import {
  readCandidateRecordVersioned,
} from "../../src/lib/work-unit/candidate-record-store.js";
import {
  candidateReviewResponses,
  reduceCandidateDurableBaseline,
} from "../../src/lib/work-unit/candidate-attestation.js";
import { resolveGitCandidateBaseRevision } from "../../src/lib/work-unit/git-candidate-subject.js";
import {
  readSubmissionBoundaryVersioned,
  resolveSubmissionBoundaryPath,
  writeSubmissionBoundary,
} from "../../src/lib/work-unit/submission-boundary-store.js";
import { resolveRepositoryIdentity } from "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import {
  createReviewRequirement,
  createReviewTarget,
} from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { bindReviewSourceReference } from "../../src/scripts/review-gate/core/review-source-reference.js";
import {
  createHostedAdmission,
  hostedLaneAttemptId,
  type HostedRequestHandle,
  type HostedTarget,
} from "../../src/scripts/review-gate/hosted/request.js";
import {
  createHostedTerminalAttemptFixture,
  publishHostedTerminalProgressFixture,
} from "../fixtures/hosted-review.js";
import type { HostedFinding } from "../../src/scripts/review-gate/hosted/await.js";
import {
  acknowledgeHostedRequest,
  recordHostedAwaitAttempt,
  recordHostedRequestAdmission,
} from "../../src/scripts/review-gate/lane-progress-hosted-request.js";
import { responsePolicyRequest, responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { parseReviewSourceReference } from "../../src/scripts/review-gate/core/review-source-reference.js";
import { currentApprovedDispositionNode } from "../../src/scripts/review-gate/core/advisory-records.js";
import { LocalApprovedDispositionRecordStore } from "../../src/scripts/review-gate/hosts/local/disposition-record-store.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import {
  bindHostedAttemptDisposition,
  laneProgressOperationId,
  settleHostedAttemptFinding,
} from "../../src/scripts/review-gate/lane-progress.js";
import {
  createStandardReviewReservation,
  projectPublicationBoundary,
} from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { createPrePublicationCompositionDependencies } from "../../src/scripts/review-gate/policy/pre-publication-composition.js";
import { readRoutedObligation } from "../../src/scripts/review-gate/status-composition.js";
import {
  checkpointIntegration,
  type IntegrationCheckpointDependencies,
} from "../../src/scripts/integration/checkpoint.js";
import { createIntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint-composition.js";
import type {
  IntegrationCheckpointCompositionRecord,
} from "../../src/scripts/integration/checkpoint-store.js";
import { createLineageReviewComposer } from "../../src/scripts/integration/lineage-review-composition.js";
import {
  mergeIntegration,
  type IntegrationMergeDependencies,
  type IntegrationMergeTarget,
} from "../../src/scripts/integration/merge.js";
import { createIntegrationMergeDependencies } from "../../src/scripts/integration/merge-composition.js";
import { composeCanonicalSettlementPlan } from "../../src/scripts/integration/settlement-plan.js";
import type { MergeMethodResolveResult } from "../../src/scripts/review-gate/merge-method.js";
import { deliveryThreeMemberStackPlanForWorkUnitFixture } from "../fixtures/delivery-plan.js";
import { fakeCodeRabbitCompletionLines } from "../helpers/fake-coderabbit.js";
import { runHandlerAt, type HandlerRunResult } from "../helpers/handler.js";
import {
  cleanupTempDir,
  createTempRepo,
} from "../helpers/integration.js";
import {
  copyPreparedRepository,
  prepareRepositoryTemplate,
  type PreparedRepositoryTemplate,
} from "../helpers/prepared-repository.js";
import {
  runArc as runBuiltArc,
  runArcWithStdin as runBuiltArcWithStdin,
} from "../e2e/helpers.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { OwnerIdentitySchema, recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { canonicalize } from "../../src/lib/kernel/canonical/canonical-json.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { CandidateManagedRecordV1 } from "../../src/lib/work-unit/candidate-attestation.js";
import { readCandidateRecordVersioned as readStoredCandidateVersioned } from "../../src/lib/store/kinds/review/candidate/access.js";
import type {
  IntegrationBoundaryLocus,
  PublishedIntegrationBoundaryLocus,
} from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { ARC_CONFIG_SUFFIX } from "../../src/lib/constants.js";
import { resolveArcPath } from "../../src/lib/layout/index.js";
import { reviewInFlight } from "../fixtures/review-response-policy.js";
import { withInRepoStore } from "./in-repo-store-override.js";
import { readStoreRecord, removeStoreRecord, seedStore } from "./store/seed-store.js";
import { seedWorkUnit } from "./store/seed-work-unit.js";

const execFileAsync = promisify(execFile);

interface HandlerInvocationOptions {
  timeout?: number;
  env?: Record<string, string>;
}

type CandidateLineageSuiteMode = "integration" | "e2e";
let suiteMode: CandidateLineageSuiteMode | undefined;

function machineContext() {
  return resolveProcessInteractionContext({ noInput: false, machineReadable: true, yes: "absent" });
}

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd });
  return stdout.trim();
}

function optionValue(args: readonly string[], option: string): string | undefined {
  const index = args.indexOf(option);
  return index === -1 ? undefined : args[index + 1];
}

/** Drive CLI-produced option values through their public handler seam. */
async function runArc(args: string[], cwd: string): Promise<HandlerRunResult> {
  if (suiteMode === "e2e") return runBuiltArc(args, cwd);
  return runHandlerAt(cwd, async () => {
    const command = args.join(" ");
    if (command === "init --yes --name example") {
      await handleInit({ yes: true, name: "example" },
        makeInteractionContext({ noInput: true, yes: "compatibility" }));
      return;
    }
    if (command === "locus --json") {
      await handleLocus({ json: true });
      return;
    }
    if (args[0] === "attest" && args[1] !== undefined) {
      await handleAttest(args[1], {
        json: args.includes("--json"),
        newRoot: args.includes("--new-root"),
        scope: optionValue(args, "--scope") as "focused" | "full" | undefined,
        verificationEvidenceRef: optionValue(args, "--verification-evidence-ref"),
        expectedCandidate: optionValue(args, "--expected-candidate"),
        expectedSubject: optionValue(args, "--expected-subject"),
      }, machineContext());
      return;
    }
    if (args[0] === "review" && args[1] === "pre-publication" && args[2] !== undefined) {
      await handleReviewPrePublication(args[2], {}, {}, machineContext());
      return;
    }
    throw new Error(`Unsupported handler command: ${command}`);
  });
}

/** Drive an explicit-stdin CLI request through the matching public handler seam. */
async function runArcWithStdin(
  args: string[],
  cwd: string,
  input: string,
  options: HandlerInvocationOptions = {},
): Promise<HandlerRunResult> {
  if (suiteMode === "e2e") return runBuiltArcWithStdin(args, cwd, input, options);
  return runHandlerAt(cwd, async () => {
    const path = args.filter((arg) => arg !== "-").join(" ");
    const readText = async () => input;
    if (path === "delivery entry inspect") {
      await handleDeliveryEntryInspect({ input: "-" }, machineContext(), { readText });
      return;
    }
    if (path === "review local prepare") {
      await handleReviewLocalPrepare("-", { readText });
      return;
    }
    if (path === "review local attest") {
      await handleReviewLocalAttest("-", { readText });
      return;
    }
    if (path === "review reduce") {
      await handleReviewReduce("-", { readText });
      return;
    }
    if (path === "review respond") {
      await handleReviewRespond("-", { readText });
      return;
    }
    if (path === "review frontline resolve") {
      await handleReviewFrontlineResolve("-", { readText });
      return;
    }
    if (path === "review frontline run") {
      await handleReviewFrontlineRun("-", { readText }, machineContext());
      return;
    }
    throw new Error(`Unsupported handler command: ${path}`);
  }, { env: options.env });
}

interface Envelope {
  state: string;
  nextAction: string;
  payload: Record<string, unknown>;
}

interface PreparePayload {
  operationId: string;
  /** The store's continuation reference, which its later steps resubmit. */
  operationRef?: string;
  target: { targetId: string; headSha: string; headTree: string };
  request: { evaluatorIdentity: string };
  reviewerPayload: {
    sourceDigest: string;
    guidanceDigest: string;
    guidance: { rubricVersion: string; rubricDigest: string };
  };
}

interface ProposalPayload {
  proposal: {
    state: "proposed";
    dispositionSet: {
      targetId: string;
      dispositionSetId: string;
      proposedVerification: "targeted" | "focused" | "full";
    };
  };
}

const SUBPROCESS_HEAVY_TIMEOUT = 120_000;

/** A closed task list the store holds; the store refuses a list without the canonical task headings. */
const CLOSED_TASKS = "# Task List: Example\n\n## **Phase 1:** Verification\n\n### `[x]` **1.1 Verification complete**\n";

const META = makeMetaFixture("example", {
  owner: "test-user", branch: "feat/example", workClass: "Light", priority: "P2",
  taskList: "tasks-example.md", lastCompleted: "verification", nextAction: "verification complete",
});

/** Plant one terminal hosted attempt directly in lane progress, as only the in-repo store admits. */
function hostedTerminal(input: {
  repositoryId: string;
  hostedTarget: Parameters<typeof createHostedAdmission>[0]["target"];
  reviewTarget: Parameters<typeof createHostedAdmission>[0]["reviewTarget"];
  requirement: Parameters<typeof createHostedAdmission>[0]["requirement"];
  lineage?: Parameters<typeof createHostedAdmission>[0]["lineage"];
  logicalPass?: number;
  outcome: "clean" | "findings";
  findings?: Parameters<typeof createHostedTerminalAttemptFixture>[0]["findings"];
}) {
  const admission = createHostedAdmission({
    schemaVersion: 1,
    repositoryId: input.repositoryId,
    lineage: input.lineage ?? {
      kind: "head-bound",
      vehicleKind: "review-target",
      vehicleIdentity: `${input.repositoryId}/${input.hostedTarget.headSha}`,
      headSha: input.hostedTarget.headSha,
    },
    logicalPass: input.logicalPass ?? 1,
    sourceId: "codex-pr",
    target: input.hostedTarget,
    requestedCoverage: "complete",
    reviewTarget: input.reviewTarget,
    requirement: input.requirement,
    actorIdentity: "test-user",
  });
  return createHostedTerminalAttemptFixture({
    admission,
    outcome: input.outcome,
    findings: input.findings,
  });
}

type HostedAdmissionInput = Parameters<typeof recordHostedRequestAdmission>[1];

/**
 * Record one terminal hosted pass as a provider-observed review lands: admitted, acknowledged by its request comment,
 * then sealed by the await that read its verdict.
 */
async function recordHostedPass(root: string, input: {
  repositoryId: string;
  hostedTarget: HostedTarget;
  reviewTarget: HostedAdmissionInput["reviewTarget"];
  requirement: HostedAdmissionInput["requirement"];
  lineage?: HostedAdmissionInput["lineage"];
  outcome: "clean" | "findings";
  findings?: HostedFinding[];
  now: string;
}): Promise<{ operationId: string; attemptId: string; source: { kind: "hosted"; attemptRef: string } }> {
  const operations = await reviewOperations(root);
  const workItem = await exampleOwner(root);
  const lineage = input.lineage ?? {
    kind: "head-bound",
    vehicleKind: "review-target",
    vehicleIdentity: `${input.repositoryId}/${input.hostedTarget.headSha}`,
    headSha: input.hostedTarget.headSha,
  };
  const admitted = await recordHostedRequestAdmission(operations, {
    repositoryId: input.repositoryId,
    lineage,
    request: { schemaVersion: 1, target: input.hostedTarget, provider: "codex-pr", coverage: "complete" },
    reviewTarget: input.reviewTarget,
    requirement: input.requirement,
    actorIdentity: "test-user",
    authorizeCapacity: async () => undefined,
    now: input.now,
  });
  if (admitted.state !== "admitted") throw new Error(JSON.stringify(admitted));
  const handle: HostedRequestHandle = {
    schemaVersion: 1,
    provider: "codex-pr",
    requestedCoverage: "complete",
    effectiveCoverage: "complete",
    target: input.hostedTarget,
    admission: admitted.admission,
    artifact: { kind: "issue-comment", id: "request-1", url: "https://example.test/request-1", createdAt: input.now },
  };
  await acknowledgeHostedRequest(operations, { admission: admitted.admission, handle, now: input.now });
  const reviewUrl = "https://example.test/review";
  await recordHostedAwaitAttempt(operations, {
    repositoryId: input.repositoryId,
    now: input.now,
    result: input.outcome === "clean"
      ? { schemaVersion: 1, mode: "review-hosted-await", handle, state: "clean", nextAction: "complete", reviewUrl }
      : { schemaVersion: 1, mode: "review-hosted-await", handle, state: "findings", nextAction: "triage", reviewUrl,
        findings: input.findings ?? [] },
  });
  const operationId = laneProgressOperationId({
    lane: "standard", repositoryId: input.repositoryId, headSha: input.hostedTarget.headSha, lineage,
  });
  const attemptId = hostedLaneAttemptId(handle);
  // The store's reference also names the work item whose records hold the pass, as its await emits it.
  const attemptRef = bindReviewSourceReference({ kind: "hosted", operationId, durableRef: attemptId,
    ...(workItem === undefined ? {} : { repositoryId: input.repositoryId, workItem }) });
  return { operationId, attemptId, source: { kind: "hosted", attemptRef } };
}

const roots: string[] = [];
const initializedShape = { kind: "plain", key: "candidate-lineage-initialized-v1" } as const;
// Each store initializes its own template, on first use: `arc init` mints the registry ref only under the ref default.
const initializedTemplates = new Map<boolean, Promise<PreparedRepositoryTemplate>>();

/** Whether the running case composes the ref store, which every case does unless it names an in-repo subject.
 * @returns True on the ref store.
 */
function onStore(): boolean {
  return process.env[IN_REPO_STORE_OVERRIDE] !== "1";
}

function initializedTemplate(): Promise<PreparedRepositoryTemplate> {
  const store = onStore();
  const prepared = initializedTemplates.get(store) ?? prepareRepositoryTemplate(initializedShape, async () => {
    const root = await createTempRepo("arc-candidate-lineage-template-");
    const initialized = await runArc(["init", "--yes", "--name", "example"], root);
    expect(initialized.exitCode, initialized.stderr || initialized.stdout).toBe(0);
    await git(root, ["add", ".arc", ".gitignore", ".ignore"]);
    await git(root, ["commit", "-m", "install ARC"]);
    return root;
  });
  initializedTemplates.set(store, prepared);
  return prepared;
}

afterAll(async () => {
  await Promise.all([...initializedTemplates.values()].map(async (template) => cleanupTempDir((await template).root)));
});

afterEach(async () => {
  await Promise.all(roots.splice(0).map(async (root) => cleanupTempDir(root)));
});

function envelope(result: HandlerRunResult): Envelope {
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  return JSON.parse(result.stdout.trim()) as Envelope;
}

async function invoke(root: string, command: string[], request: unknown): Promise<Envelope> {
  const input = request as Record<string, unknown>;
  const source = input.source as { kind: "attested-local" | "hosted" | "frontline";
    receiptRef?: string; attemptRef?: string; outcomeRef?: string } | undefined;
  const policyRequest = command[0] === "review" && command[1] === "respond"
    && input.dispositions !== undefined
    && input.policyRequest === undefined
    && source !== undefined
    ? source.kind === "frontline"
      ? responsePolicyRequestFixture({
          headSha: await git(root, ["rev-parse", "HEAD^{commit}"]),
          lane: "frontline",
          sourceId: "coderabbit-cli",
          reviewOperationId: parseReviewSourceReference(source.outcomeRef!, "frontline", onStore()).operationId,
        })
      : await responsePolicyRequest(root, source as { kind: "attested-local"; receiptRef: string }
        | { kind: "hosted"; attemptRef: string })
    : undefined;
  return envelope(await runArcWithStdin(command, root, `${JSON.stringify({ ...input,
    ...(policyRequest === undefined ? {} : { policyRequest }),
  })}\n`));
}

/** Install ARC on a work-unit branch carrying one reviewable file, verified and ready to propose. */
async function fixture(options: {
  activeArtifactsOnBase?: boolean;
  frontlineReviewActive?: boolean;
} = {}): Promise<string> {
  const root = await copyPreparedRepository(await initializedTemplate(), initializedShape);
  roots.push(root);
  if (options.frontlineReviewActive === true) {
    const frontlineMethod = join(root, ".arc", "system", "methods", "code-review-frontline.md");
    await writeFile(
      frontlineMethod,
      (await readFile(frontlineMethod, "utf8")).replace("active: false", "active: true"),
      "utf8",
    );
  }
  const writeActiveArtifacts = async () => {
    await mkdir(join(root, ".arc", "active"), { recursive: true });
    await writeFile(join(root, ".arc", "active", "meta-example.md"), META, "utf8");
    await writeFile(
      join(root, ".arc", "active", "tasks-example.md"),
      "# Task List: Example\n\n- [x] Verification complete\n",
      "utf8",
    );
  };
  const store = onStore();
  // On the store the work unit's records live off the branch, so none reaches the base.
  if (options.activeArtifactsOnBase === true && !store) {
    await writeActiveArtifacts();
  }
  if ((options.activeArtifactsOnBase === true && !store) || options.frontlineReviewActive === true) {
    await git(root, ["add", ".arc"]);
    await git(root, ["commit", "-m", "prepare work unit"]);
  }
  await git(root, ["switch", "-c", "feat/example"]);
  if (store) await holdExample(root);
  else if (options.activeArtifactsOnBase !== true) await writeActiveArtifacts();
  await writeFile(join(root, "reviewed.txt"), "reviewed change\n", "utf8");
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", "implementation"]);
  return root;
}

const IDENTITY = SlugSchema.parse("test-user");
const EXAMPLE = OwnerIdentitySchema.parse({ type: "work-item", name: "example" });
const MARKER_EXCLUDE = ".arc/system/.internal/worktree-marker.json\n";

/** Hold `example` in the store, bound to the checkout in place on its branch. */
async function holdExample(root: string): Promise<void> {
  await seedWorkUnit(root, "example", { identity: "test-user", branch: "feat/example", bind: root,
    meta: { state: "Active", owner: "test-user", branch: "feat/example", workClass: "Light", priority: "P2",
      taskList: "tasks-example.md", lastCompleted: "verification", nextAction: "verification complete" },
    taskList: CLOSED_TASKS });
  await writeFile(join(root, ".git", "info", "exclude"), MARKER_EXCLUDE, { flag: "a" });
}

/**
 * Commit the state a verb left, which only the in-repo store keeps as tracked files; the store writes its records off
 * the branch, so on it the checkout must hold nothing staged and no commit lands.
 * @param stage - Paths the in-repo store leaves unstaged, staged before its commit.
 */
async function commitState(root: string, message: string, stage: readonly string[] = []): Promise<void> {
  if (!onStore()) {
    if (stage.length > 0) await git(root, ["add", ...stage]);
    await git(root, ["commit", "-m", message]);
    return;
  }
  expect(await git(root, ["diff", "--cached", "--name-only"]), `staged before "${message}"`).toBe("");
}

/** Read `example`'s Candidate record and its version where the running store keeps it. */
export async function readCandidateVersioned(root: string): Promise<{ record: CandidateManagedRecordV1 | null; version: string | null }> {
  if (!onStore()) return readCandidateRecordVersioned(root, "example");
  return readStoredCandidateVersioned(root, "example", { exec: gitExec, owner: await exampleOwner(root) });
}

async function readCandidate(root: string): Promise<CandidateManagedRecordV1 | null> {
  return (await readCandidateVersioned(root)).record;
}

/** Replace `example`'s publication boundary where the running store keeps it, at the version it was read. */
async function writeBoundary(root: string, boundary: PublishedIntegrationBoundaryLocus): Promise<void> {
  if (!onStore()) {
    // The in-repo store writes only the version-one boundary it projects.
    await writeSubmissionBoundary(root, boundary as IntegrationBoundaryLocus,
      (await readSubmissionBoundaryVersioned(root, "example")).version);
    return;
  }
  const reference = recordReferences["review/integration-boundary"](EXAMPLE);
  const held = await readStoreRecord(root, IDENTITY, reference).catch(() => null);
  await seedStore(root, IDENTITY, [{ reference, content: canonicalize(boundary), expected: held?.version ?? null }]);
}

/** Replace `example`'s task list where the running store keeps it, staging the in-repo store's file. */
async function writeTaskList(root: string, content: string): Promise<void> {
  if (!onStore()) {
    await writeFile(join(root, ".arc", "active", "tasks-example.md"), content, "utf8");
    await git(root, ["add", ".arc/active/tasks-example.md"]);
    return;
  }
  const reference = recordReferences["work-item/task-list"](EXAMPLE);
  const { version } = await readStoreRecord(root, IDENTITY, reference);
  await seedStore(root, IDENTITY, [{ reference, content, expected: version }]);
}

/** Read `example`'s task list where the running store keeps it. */
async function readTaskList(root: string): Promise<string> {
  return onStore() ? (await readStoreRecord(root, IDENTITY, recordReferences["work-item/task-list"](EXAMPLE))).content
    : readFile(join(root, ".arc", "active", "tasks-example.md"), "utf8");
}

/** `example`'s owner identity as the store minted it, UID included; the in-repo store names no work item.
 * @returns The owner on the store, otherwise undefined.
 */
async function exampleOwner(root: string): Promise<OwnerIdentity | undefined> {
  return onStore() ? (await readStoreRecord(root, IDENTITY, recordReferences["work-item/meta"](EXAMPLE))).reference.owner
    : undefined;
}

/** The invocation a production handler composes for `example` from `root`: on the store, bound to its work item. */
async function invocation(root: string): Promise<{ workItem?: OwnerIdentity }> {
  const workItem = await exampleOwner(root);
  return workItem === undefined ? {} : { workItem };
}

/** The repository identity review keys its operations by: on the store, the project's identity. */
async function reviewRepositoryId(root: string): Promise<string> {
  const workItem = await exampleOwner(root);
  return workItem === undefined ? resolveRepositoryIdentity(new RepositoryGitCommonStatePublisher(gitExec, root))
    : createReviewCompositionContext({ cwd: root, exec: gitExec, workItem }).projectId();
}

/** The running store's review operations for `example`. */
async function reviewOperations(root: string) {
  return reviewInFlight(root, await exampleOwner(root));
}

/** The running store's approved dispositions for `example`. */
async function dispositionIndex(root: string): Promise<{
  listDispositionRecords: LocalApprovedDispositionRecordStore["listDispositionRecords"] }> {
  const workItem = await exampleOwner(root);
  if (workItem === undefined) return new LocalApprovedDispositionRecordStore(new RepositoryGitCommonStatePublisher(gitExec, root));
  const { family } = createReviewCompositionContext({ cwd: root, exec: gitExec, workItem });
  if (family.mode !== "stored") throw new Error("expected the store's review ports");
  return family.ports.dispositions;
}

/** Ship `example` and move its records to the completed placement, where the running store keeps them. */
async function shipExample(root: string): Promise<void> {
  if (!onStore()) {
    const metaPath = join(root, ".arc", "active", "meta-example.md");
    await writeFile(metaPath, (await readFile(metaPath, "utf8")).replace("| `Active`  |", "| `Shipped` |"), "utf8");
    await git(root, ["add", ".arc/active/meta-example.md"]);
    await archiveArtifacts(root);
    return;
  }
  const reference = recordReferences["work-item/meta"](EXAMPLE);
  const held = await readStoreRecord(root, IDENTITY, reference);
  await seedStore(root, IDENTITY, [{ reference: held.reference, expected: held.version,
    content: held.content.replace("| `Active`  |", "| `Shipped` |"),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q3") } }]);
}

async function installThreeMemberDelivery(
  root: string,
  deliveryState: "bound" | "planned" | "planned-divergent" = "bound",
) {
  const targetHead = await git(root, ["rev-parse", "main^{commit}"]);
  const targetTree = await git(root, ["rev-parse", `${targetHead}^{tree}`]);
  const operationGateHead = await git(root, [
    "commit-tree", targetTree, "-p", targetHead, "-m", "operation-local gate input",
  ]);
  const firstHead = await git(root, ["rev-parse", "HEAD^{commit}"]);
  const firstTree = await git(root, ["rev-parse", "HEAD^{tree}"]);
  await writeFile(join(root, "member-two.txt"), "member two\n", "utf8");
  await git(root, ["add", "member-two.txt"]);
  await git(root, ["commit", "-m", "member two"]);
  const secondHead = await git(root, ["rev-parse", "HEAD^{commit}"]);
  const secondTree = await git(root, ["rev-parse", "HEAD^{tree}"]);

  const plan = deliveryThreeMemberStackPlanForWorkUnitFixture("example");
  const taskMarker = deliveryState !== "bound" ? "x" : " ";
  const taskList = [
    "# Task List: Example",
    "",
    "- **Design:** `spec-example.md`",
    "",
    "---",
    "",
    renderDeliveryPlanSection(plan),
    "## **Phase 1:** Correct delivery member",
    "",
    `### \`[${taskMarker}]\` **1.1 Apply the selected correction**`,
    "",
    "## **Phase 2:** Verification",
    "",
    `### \`[${taskMarker}]\` **2.1 Verify the work unit**`,
    "",
  ].join("\n");
  await writeFile(join(root, "member-three.txt"), "member three\n", "utf8");
  if (deliveryState !== "bound") {
    await git(root, ["add", "member-three.txt"]);
    await git(root, ["commit", "-m", "member three"]);
  } else {
    await writeTaskList(root, taskList);
    await git(root, ["add", "member-three.txt"]);
    await git(root, ["commit", "-m", "member three and delivery plan"]);
  }
  const thirdHead = await git(root, ["rev-parse", "HEAD^{commit}"]);
  const thirdTree = await git(root, ["rev-parse", "HEAD^{tree}"]);
  if (deliveryState !== "bound") {
    await writeTaskList(root, taskList);
    await commitState(root, "record delivery plan");
  }
  const candidateHeads = deliveryState === "planned-divergent"
    ? [
        await git(root, ["commit-tree", firstTree, "-p", targetHead, "-m", "private member one"]),
      ]
    : [firstHead];
  if (deliveryState === "planned-divergent") {
    candidateHeads.push(await git(root, [
      "commit-tree", secondTree, "-p", candidateHeads[0]!, "-m", "private member two",
    ]));
    candidateHeads.push(await git(root, [
      "commit-tree", thirdTree, "-p", candidateHeads[1]!, "-m", "private member three",
    ]));
  } else {
    candidateHeads.push(secondHead, thirdHead);
  }
  await git(root, ["update-ref", "refs/heads/delivery/member-one", candidateHeads[0]!]);
  await git(root, ["update-ref", "refs/heads/delivery/member-two", candidateHeads[1]!]);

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
        ref: "refs/heads/delivery/member-one",
        changeRequest: { providerId: "github", changeRequestId: "401" },
        coordinates: { base: targetHead, head: firstHead, tree: firstTree },
      },
      {
        deliverableId: plan.members[1]!.deliverableId,
        ref: "refs/heads/delivery/member-two",
        changeRequest: { providerId: "github", changeRequestId: "402" },
        coordinates: { base: firstHead, head: secondHead, tree: secondTree },
      },
      {
        deliverableId: plan.members[2]!.deliverableId,
        ref: "refs/heads/feat/example",
        changeRequest: { providerId: "github", changeRequestId: "403" },
        coordinates: { base: secondHead, head: thirdHead, tree: thirdTree },
      },
    ],
    activeOperation: null,
    pendingReviewFixVerification: null,
  });
  const publisher = new RepositoryGitCommonStatePublisher(gitExec, root);
  const plans = new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec);
  const states = new RepositoryDeliveryStateStore(publisher);
  const gatePaths: string[] = [];
  expect(await plans.publishCurrent(plan.planId, plan, null)).toMatchObject({ status: "ok" });
  if (deliveryState === "bound") {
    expect(await states.publish(plan.planId, state, 0)).toMatchObject({ status: "ok" });
  } else {
    const commonDir = await git(root, ["rev-parse", "--git-common-dir"]);
    for (const [index, member] of plan.members.entries()) {
      const candidateHead = candidateHeads[index];
      if (candidateHead === undefined) throw new Error("missing delivery Candidate head");
      await git(root, [
        "update-ref",
        `refs/arc/delivery-candidates/${plan.planId}/${member.chunkKey}`,
        candidateHead,
      ]);
      const gatePath = join(root, commonDir, "arc", "delivery-gates", plan.planId, member.chunkKey);
      await mkdir(join(gatePath, ".."), { recursive: true });
      await git(root, ["worktree", "add", "--detach", gatePath, candidateHead]);
      gatePaths.push(gatePath);
    }
  }
  return {
    plan,
    firstMemberHead: candidateHeads[0]!,
    operationMemberHead: targetHead,
    operationGateHead,
    gatePaths,
  };
}

async function expectStationaryWorkUnitLocus(
  origin: string,
  operationCheckouts: readonly string[],
): Promise<void> {
  const result = await runArc(["locus", "--json"], origin);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    entering: {
      kind: "selected",
      row: {
        kind: "work-unit",
        checkout: { path: origin, branch: "feat/example", detached: false },
        subject: { kind: "work-unit", key: "example" },
      },
    },
    active: {
      checkoutPath: origin,
      subject: { kind: "work-unit", key: "example" },
    },
    roster: expect.arrayContaining(operationCheckouts.map((path) => expect.objectContaining({
      kind: "unmanaged-checkout",
      checkout: expect.objectContaining({ path, branch: null, detached: true }),
    }))),
  });
}

function prepareRequest(reviewRisk: "routine" | "sensitive" = "routine") {
  return {
    schemaVersion: 1,
    evaluatorIdentity: "reviewer-1",
    routingFacts: {
      contentKind: "code-bearing",
      reviewRisk,
      changeDeterminacy: "ordinary",
      ownership: "self",
      surfaceAuthority: "ordinary",
    },
  };
}

/** The continuation a frontline run's reduction resubmits: its operation, and on the store its reference. */
function frontlineContinuation(run: Envelope): { operationId: string; operationRef?: string } {
  const { operationId, operationRef } = run.payload as { operationId: string; operationRef?: string };
  return { operationId, ...(operationRef === undefined ? {} : { operationRef }) };
}

/** Run one local review to a findings receipt and return the response source it reduces to. */
async function reviewToFindings(root: string, reviewRisk?: "routine" | "sensitive"): Promise<{ kind: "attested-local"; receiptRef: string }> {
  let preparation = await invoke(root, ["review", "local", "prepare", "-"], prepareRequest(reviewRisk));
  if (preparation.state === "coverage-required") {
    const action = preparation.payload.coverageSelectionAction as {
      choices: readonly { requestedCoverage: "incremental" | "complete" }[];
    };
    const complete = action.choices.find(({ requestedCoverage }) => requestedCoverage === "complete");
    if (complete === undefined) throw new Error("local review coverage offer has no complete choice");
    preparation = await invoke(root, ["review", "local", "prepare", "-"], {
      ...prepareRequest(reviewRisk),
      coverageAdmission: complete,
    });
  }
  if (preparation.payload.target === undefined) {
    throw new Error(`local review preparation did not return a target: ${JSON.stringify(preparation)}`);
  }
  const prepared = preparation.payload as unknown as PreparePayload;
  const continuation = { operationId: prepared.operationId,
    ...(prepared.operationRef === undefined ? {} : { operationRef: prepared.operationRef }) };
  await invoke(root, ["review", "local", "attest", "-"], {
    schemaVersion: 1,
    ...continuation,
    result: {
      status: "complete",
      result: "findings",
      targetId: prepared.target.targetId,
      headSha: prepared.target.headSha,
      headTree: prepared.target.headTree,
      rubricVersion: prepared.reviewerPayload.guidance.rubricVersion,
      rubricDigest: prepared.reviewerPayload.guidance.rubricDigest,
      sourceDigest: prepared.reviewerPayload.sourceDigest,
      guidanceDigest: prepared.reviewerPayload.guidanceDigest,
      evaluatorIdentity: prepared.request.evaluatorIdentity,
      reviewRunId: "run-findings",
      applicabilityId: null,
      findings: [{
        findingId: "finding-1",
        severity: "major",
        locus: "reviewed.txt:1",
        evidenceUrlOrId: "review:finding-1",
      }],
    },
  });
  const reduced = await invoke(root, ["review", "reduce", "-"], { schemaVersion: 1, ...continuation });
  expect(reduced).toMatchObject({ state: "findings", nextAction: "respond" });
  return (reduced.payload as { responseSource: { kind: "attested-local"; receiptRef: string } })
    .responseSource;
}

async function installFrontlineFindingProvider(root: string) {
  const bin = join(root, ".git", "provider-bin");
  const executable = join(bin, "coderabbit");
  const findingEvent = {
    type: "finding",
    severity: "major",
    fileName: "reviewed.txt",
    codegenInstructions: "Apply the supported fix.",
    suggestions: [],
  };
  await mkdir(bin);
  await writeFile(executable, [
    "#!/bin/sh",
    "if [ \"${1:-}\" = \"--version\" ]; then",
    "  printf 'coderabbit 0.6.5\\n'",
    "  exit 0",
    "fi",
    `printf '%s\\n' '${JSON.stringify(findingEvent)}'`,
    ...fakeCodeRabbitCompletionLines(1),
    "",
  ].join("\n"), "utf8");
  await chmod(executable, 0o755);
  return {
    bin,
    findingEvent,
    findingId: canonicalDigest({
      schemaVersion: 1,
      provider: "coderabbit-cli",
      contract: "coderabbit-agent-ndjson/v1",
      mode: "agent",
      finding: findingEvent,
    }),
  };
}

/** Run frontline review against the current Candidate change set. */
async function frontlineCandidateReviewToFindings(
  root: string,
  memberHead: string,
): Promise<{
  source: { kind: "frontline"; outcomeRef: string };
  findingId: string;
}> {
  await git(root, ["config", "--add", "arc.frontlineSources", "coderabbit-cli"]);
  const repositoryId = await reviewRepositoryId(root);
  const target = await deriveLocalReviewTarget({ cwd: root, exec: gitExec, baseRef: "main", repositoryId });
  expect(target).toMatchObject({ kind: "change-set", headSha: memberHead });
  const resolution = await invoke(root, ["review", "frontline", "resolve", "-"], {
    schemaVersion: 1,
    changeSet: {
      schemaVersion: 1,
      changeSetState: "known",
      contentKind: "code-bearing",
      reviewRisk: "routine",
      changeDeterminacy: "ordinary",
      ownership: "self",
      surfaceAuthority: "ordinary",
      assurance: { workContext: "work-unit", workClass: "Light" },
      activity: { selfReview: true, frontlineReview: true },
    },
    invocation: { mode: "force", sourceId: "coderabbit-cli" },
    target: {
      kind: target.kind,
      baseRef: target.baseRef,
      diffBaseSha: target.diffBaseSha,
      headSha: target.headSha,
    },
  });
  expect(resolution).toMatchObject({ state: "ready", nextAction: "run-frontline" });
  const provider = await installFrontlineFindingProvider(root);

  const run = envelope(await runArcWithStdin(
    ["review", "frontline", "run", "-"],
    root,
    `${JSON.stringify({
      schemaVersion: 1,
      target: {
        kind: target.kind,
        baseRef: target.baseRef,
        diffBaseSha: target.diffBaseSha,
        headSha: target.headSha,
      },
      resolution,
      timeoutMs: 5_000,
    })}\n`,
    { env: { PATH: `${provider.bin}${delimiter}${process.env.PATH ?? ""}` } },
  ));
  expect(run).toMatchObject({ state: "findings", nextAction: "respond" });
  const reduced = await invoke(root, ["review", "reduce", "-"], {
    schemaVersion: 1,
    ...frontlineContinuation(run),
  });
  expect(reduced).toMatchObject({ state: "findings", nextAction: "respond" });
  return {
    source: (reduced.payload as { responseSource: { kind: "frontline"; outcomeRef: string } })
      .responseSource,
    findingId: provider.findingId,
  };
}

/** Propose and approve one disposition over the reduced findings. */
async function approvedSet(
  root: string,
  source:
    | { kind: "attested-local"; receiptRef: string }
    | { kind: "frontline"; outcomeRef: string }
    | { kind: "hosted"; attemptRef: string },
  disposition: "fix" | "defer" = "fix",
  findingId = "finding-1",
) {
  const prepared = await invoke(root, ["review", "respond", "-"], withReviewReport({
    schemaVersion: 1,
    source,
    proposal: {
      proposedVerification: "focused",
      severityGatingPolicy: { minorGating: "record-only" },
      findings: [{
        findingId,
        sourceVerification: "verified",
        verifiedSeverity: "major",
        verificationRefs: ["source:reviewed.txt:1"],
        disposition,
        title: "Finding title",
        issue: "The reviewer's claim.",
        rationale: disposition === "fix"
          ? "The reviewed source supports applying this fix."
          : "The reviewed source supports carrying this to a follow-up.",
        recommendation: disposition === "fix" ? "Apply the fix." : "Carry this to a follow-up.",
        openQuestions: [],
      }],
    },
  }));
  expect(prepared).toMatchObject({ state: "awaiting-approval", nextAction: "obtain-approval" });
  const { proposal } = prepared.payload as unknown as ProposalPayload;
  return {
    ...proposal,
    state: "approved" as const,
    approval: {
      schemaVersion: 2 as const,
      semanticsVersion: "review-gate/v2" as const,
      targetId: proposal.dispositionSet.targetId,
      dispositionSetId: proposal.dispositionSet.dispositionSetId,
      approvedBy: "test-user",
      approvedAt: "2026-08-15T21:00:00Z",
    },
  };
}

/**
 * Run the real checkpoint over the production Candidate reader.
 *
 * Drift and lifecycle are the host- and artifact-dependent reads ahead of the guard; stubbing them
 * clean is what lets an offline fixture reach the branch the Candidate record actually decides.
 */
async function checkpointOver(root: string, cadence: "manual" | "with-integration" = "manual") {
  const production = createIntegrationCheckpointDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec });
  const shipped = cadence === "with-integration";
  const dependencies: IntegrationCheckpointDependencies = {
    ...production,
    readDrift: async () => ({
      mode: "authoritative",
      verdict: "clean",
      state: "clean",
      ahead: 0,
      behind: 0,
      base: "main",
      baseOid: await resolveGitCandidateBaseRevision({ cwd: root, baseBranch: "main", exec: gitExec }),
      headOid: await git(root, ["rev-parse", "HEAD"]),
      movement: "disjoint",
      integrationEvidence: {
        coverage: "complete",
        scannedCommitCount: 0,
        events: [],
        unclassifiedCommitCount: 0,
        truncated: false,
        limitations: [],
      },
      overlap: { status: "available", substantivePaths: [], regenerablePaths: [] },
      register: null,
    }),
    readMovementObservation: async (_workUnit, drift) => {
      if (drift.baseOid === null) throw new Error("expected an exact base");
      const head = await git(root, ["rev-parse", "HEAD"]);
      return {
        feasibility: { state: "clean", base: drift.baseOid, head },
        admission: {
          state: "mergeable",
          repository: "owner/repo",
          changeRequest: 42,
          baseRef: "main",
          base: drift.baseOid,
          head,
        },
      };
    },
    readLifecycle: async (workUnit) => ({
      workUnit: SlugSchema.parse(workUnit),
      storageVersion: await git(root, ["rev-parse", "HEAD"]),
      archiveCadence: cadence,
      state: shipped ? "shipped" : "integrating",
      position: shipped
        ? { phase: "Shipped", location: "completed" }
        : { phase: "Integrating", location: "active" },
      artifactFacts: [],
      complete: true,
    }),
  };
  return checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, dependencies);
}

/** Relocate the work unit's artifacts the way the `with-integration` archive sweep does. */
async function archiveArtifacts(root: string, companions: readonly string[] = []): Promise<string> {
  const destination = join(".arc", "completed", "2026-q3", "01_example");
  await mkdir(join(root, destination), { recursive: true });
  for (const artifact of ["meta", "tasks", ...companions]) {
    await git(root, [
      "mv",
      join(".arc", "active", `${artifact}-example.md`),
      join(destination, `${artifact}-example.md`),
    ]);
  }
  await git(root, ["commit", "-m", "archive the shipped work unit"]);
  return destination;
}

async function completedCandidateFix(): Promise<{ root: string; responseStdin: string }> {
  const root = await fixture();
  expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
  await commitState(root, "verification");
  const source = await reviewToFindings(root);
  const dispositions = await approvedSet(root, source);

  await shipExample(root);
  await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
    schemaVersion: 1,
    source,
    dispositions,
  }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });

  await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
  await git(root, ["add", "reviewed.txt"]);
  await git(root, ["commit", "-m", "apply approved fix"]);

  const responseStdin = `${JSON.stringify(withReviewReport({
    schemaVersion: 1,
    source,
    dispositions,
    verifiedFix: { applicability: "focused", verificationEvidenceRefs: ["verification://focused-fix"] },
    policyRequest: await responsePolicyRequest(root, source),
  }))}\n`;
  return { root, responseStdin };
}

function registerReviewFixCandidateLineage(it: typeof vitestIt): void {
  describe("review-fix Candidate lineage", () => {
  it("advances the root Candidate after a private delivery-member frontline fix", async () => {
    const root = await fixture({ activeArtifactsOnBase: true, frontlineReviewActive: true });
    await git(root, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);
    const delivery = await installThreeMemberDelivery(root, "planned-divergent");
    const attested = await runArc(["attest", "example", "--json"], root);
    expect(attested.exitCode, attested.stderr || attested.stdout).toBe(0);
    await commitState(root, "verification");

    const candidate = await readCandidate(root);
    if (candidate === null) throw new Error("missing Candidate record");
    const candidateHead = await git(root, ["rev-parse", "HEAD^{commit}"]);
    await git(root, ["config", "--add", "arc.frontlineSources", "coderabbit-cli"]);
    const dependencies = createPrePublicationCompositionDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec });
    const targets = await inRepository(root, () => dependencies.readDeliveryReviewTargets("example"));
    const first = targets.status === "composed" ? targets.targets[0] : undefined;
    if (first === undefined) throw new Error("missing private delivery-member target");
    expect(first.target.headSha).toBe(delivery.firstMemberHead);
    const target = { kind: first.target.kind, baseRef: first.target.baseRef,
      diffBaseSha: first.target.diffBaseSha, headSha: first.target.headSha };
    const responseBinding = {
      candidate: { workUnit: "example", candidateId: candidate.attestation.candidateId, head: candidateHead },
      deliveryMember: first.vehicle,
    };
    const resolveRequest = {
      schemaVersion: 1,
      target,
      vehicle: first.vehicle,
      changeSet: { changeSetState: "unknown", activity: { selfReview: true, frontlineReview: true } },
      invocation: { mode: "force", sourceId: "coderabbit-cli" },
    };

    const provider = await installFrontlineFindingProvider(root);
    const siblingRequest = {
      ...resolveRequest,
      vehicle: { ...first.vehicle, deliverableId: delivery.plan.members[1]!.deliverableId },
    };
    expect(await invoke(root, ["review", "frontline", "resolve", "-"], siblingRequest))
      .toMatchObject({ state: "stale-target", nextAction: "refresh-pre-publication" });
    const firstCandidateRef =
      `refs/arc/delivery-candidates/${delivery.plan.planId}/${delivery.plan.members[0]!.chunkKey}`;
    const secondMemberHead = await git(root, ["rev-parse", "refs/heads/delivery/member-two"]);
    await git(root, ["update-ref", firstCandidateRef, secondMemberHead]);
    expect(await invoke(root, ["review", "frontline", "resolve", "-"], resolveRequest))
      .toMatchObject({ state: "stale-target", nextAction: "refresh-pre-publication" });
    await git(root, ["update-ref", firstCandidateRef, delivery.firstMemberHead]);
    const resolution = await invoke(root, ["review", "frontline", "resolve", "-"], {
      ...resolveRequest, invocation: { mode: "inherit", sourceId: "coderabbit-cli" },
    });
    expect(resolution).toMatchObject({ state: "ready", nextAction: "run-frontline" });

    const frontlineRequest = {
      schemaVersion: 1 as const,
      target,
      resolution,
      responseBinding,
      timeoutMs: 5_000,
    };
    const forged = await runArcWithStdin(
      ["review", "frontline", "run", "-"],
      root,
      `${JSON.stringify({
        ...frontlineRequest,
        responseBinding: {
          ...responseBinding,
          candidate: {
            ...responseBinding.candidate,
            candidateId: `sha256:${"0".repeat(64)}`,
          },
        },
      })}\n`,
      { env: { PATH: `${provider.bin}${delimiter}${process.env.PATH ?? ""}` } },
    );
    expect(forged.exitCode).not.toBe(0);
    expect(JSON.parse(forged.stdout)).toMatchObject({ error: { code: "invalid-input" } });

    const run = envelope(await runArcWithStdin(
      ["review", "frontline", "run", "-"],
      root,
      `${JSON.stringify(frontlineRequest)}\n`,
      { env: { PATH: `${provider.bin}${delimiter}${process.env.PATH ?? ""}` } },
    ));
    expect(run).toMatchObject({ state: "findings", nextAction: "respond" });
    const reduced = await invoke(root, ["review", "reduce", "-"], {
      schemaVersion: 1,
      ...frontlineContinuation(run),
    });
    const source = (reduced.payload as {
      responseSource: { kind: "frontline"; outcomeRef: string };
    }).responseSource;
    const dispositions = await approvedSet(root, source, "fix", provider.findingId);
    const policyRequest = responsePolicyRequestFixture({
      headSha: delivery.firstMemberHead,
      lane: "frontline",
      sourceId: "coderabbit-cli",
      reviewOperationId: parseReviewSourceReference(source.outcomeRef, "frontline", onStore()).operationId,
      completedPasses: (resolution.payload as { pass: number }).pass,
    });
    const approvedRequest = { schemaVersion: 1, source, dispositions, policyRequest };
    await git(root, ["tag", "feat/example"]);
    await writeFile(join(root, "unreviewed.txt"), "unreviewed Candidate change\n", "utf8");
    const dirtyAuthoring = await runArcWithStdin(
      ["review", "respond", "-"],
      root,
      `${JSON.stringify(withReviewReport({ schemaVersion: 1, source, dispositions, policyRequest }))}\n`,
    );
    expect(dirtyAuthoring.exitCode).not.toBe(0);
    expect(JSON.parse(dirtyAuthoring.stdout)).toMatchObject({
      error: {
        code: "invalid-input",
        message: expect.stringContaining("unreviewed.txt"),
      },
    });
    await rm(join(root, "unreviewed.txt"));
    await writeFile(join(root, "unreviewed.txt"), "unreviewed Candidate change\n", "utf8");
    await git(root, ["add", "unreviewed.txt"]);
    await git(root, ["commit", "-m", "unreviewed Candidate change"]);
    const changedCandidateHead = await git(root, ["rev-parse", "HEAD^{commit}"]);
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      ...approvedRequest,
    }))).resolves.toMatchObject({
      state: "stale-target",
      nextAction: "prepare-current-target",
      payload: {
        attemptedTarget: { headSha: candidateHead },
        currentTarget: { headSha: changedCandidateHead },
      },
    });
    await git(root, ["reset", "--hard", candidateHead]);
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      ...approvedRequest,
    }))).resolves.toMatchObject({
      state: "ready-to-fix",
      nextAction: "apply-fix",
      payload: {
        authoring: {
          kind: "candidate",
          workUnit: "example",
          head: candidateHead,
          ref: "refs/heads/feat/example",
          checkoutPath: root,
          deliverySuffixReconstruction: "after-candidate-advance",
        },
      },
    });

    const disposableMemberCheckout = delivery.gatePaths[0];
    if (disposableMemberCheckout === undefined) throw new Error("missing private-member gate checkout");
    const mislocated = await runArcWithStdin(
      ["review", "respond", "-"],
      disposableMemberCheckout,
      `${JSON.stringify(withReviewReport({ schemaVersion: 1, source, dispositions, policyRequest }))}\n`,
    );
    expect(mislocated.exitCode).not.toBe(0);
    expect(JSON.parse(mislocated.stdout)).toMatchObject({
      error: {
        code: "corrupt-state",
        message: expect.stringContaining("active design-unit checkout"),
      },
    });

    const records = await (await dispositionIndex(root)).listDispositionRecords();
    expect(records).toContainEqual(expect.objectContaining({
      candidate: { workUnit: "example", candidateId: candidate.attestation.candidateId },
      deliveryMember: expect.objectContaining({
        planId: delivery.plan.planId,
        deliverableId: delivery.plan.members[0]!.deliverableId,
        head: delivery.firstMemberHead,
      }),
    }));

    const verifiedFix = {
      ...approvedRequest,
      verifiedFix: {
        applicability: "focused",
        verificationEvidenceRefs: ["verification://focused-private-member-fix"],
      },
    } as const;
    const unchanged = await runArcWithStdin(
      ["review", "respond", "-"],
      root,
      `${JSON.stringify(withReviewReport(verifiedFix))}\n`,
    );
    expect(unchanged.exitCode).not.toBe(0);
    expect(JSON.parse(unchanged.stdout)).toMatchObject({
      error: { code: "invalid-input", message: expect.stringContaining("changed exact target") },
    });

    await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    const uncommitted = await runArcWithStdin(
      ["review", "respond", "-"],
      root,
      `${JSON.stringify(withReviewReport(verifiedFix))}\n`,
    );
    expect(uncommitted.exitCode).not.toBe(0);
    const refusal = JSON.parse(uncommitted.stdout) as {
      remedy: { argv: string[]; stdin: unknown };
    };
    expect(refusal).toMatchObject({
      error: { code: "invalid-input", message: expect.stringContaining("changed exact target") },
      remedy: { argv: ["arc", "review", "respond", "-"] },
    });
    expect(refusal.remedy.stdin).toEqual(verifiedFix);
    await git(root, ["commit", "-m", "apply approved fix"]);

    expect(envelope(await runArcWithStdin(
      refusal.remedy.argv.slice(1),
      root,
      `${JSON.stringify(refusal.remedy.stdin)}\n`,
    ))).toMatchObject({ state: "candidate-advanced", nextAction: "continue-review" });
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport(verifiedFix)))
      .resolves.toMatchObject({ state: "candidate-current", nextAction: "continue-review" });
    const advanced = await readCandidate(root);
    expect(candidateReviewResponses(advanced ?? { transitions: [] })).toMatchObject([{
      oldTarget: { revision: candidateHead },
      applicability: "focused",
      verificationEvidenceRefs: ["verification://focused-private-member-fix"],
    }]);

    await commitState(root, "record private member response");
    const converged = await runArc([
      "attest", "example", "--scope", "full",
      "--verification-evidence-ref", "verification://full-private-member-convergence", "--json",
    ], root);
    expect(converged.exitCode, converged.stderr || converged.stdout).toBe(0);
    await commitState(root, "verify private member response");
    const approvedHead = await git(root, ["rev-parse", "HEAD"]);
    expect(await git(root, ["merge-base", delivery.firstMemberHead, approvedHead]))
      .not.toBe(delivery.firstMemberHead);

    const composed = await composeLineageReview(root, approvedHead);
    expect(composed.dispositionIds).toContain(dispositions.dispositionSet.dispositionSetId);
    expect(composed.actions).toEqual([expect.objectContaining({
      channel: "candidate-response-confirmation",
      dispositionId: dispositions.dispositionSet.dispositionSetId,
    })]);
    const production = createIntegrationMergeDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec, workUnit: "example" });
    const checkpoint = {
      workUnit: "example",
      approvedHead,
      settlementPlan: composeCanonicalSettlementPlan(composed.actions),
    } as IntegrationCheckpointCompositionRecord;
    const executeAt = (head: string) => inRepository(root, async () => production.executeSettlement({
      ...checkpoint,
      approvedHead: head,
    }));
    await expect(executeAt(approvedHead)).resolves.toEqual({
      state: "settled",
      completedActions: 1,
    });
    await expect(executeAt(approvedHead)).resolves.toEqual({
      state: "settled",
      completedActions: 1,
    });

    const publisher = new RepositoryGitCommonStatePublisher(gitExec, root);
    const index = new LocalApprovedDispositionRecordStore(publisher);
    const [approved] = await index.listDispositionRecords();
    if (approved === undefined) throw new Error("missing private disposition record");
    const duplicateOperationId = `sha256:${"9".repeat(64)}`;
    await index.appendDispositionRecord({ ...approved, operationId: duplicateOperationId });
    await expect(executeAt(approvedHead)).resolves.toMatchObject({
      state: "invalidated",
      reason: "ambiguous",
      dispositionId: dispositions.dispositionSet.dispositionSetId,
    });
    const duplicateName = `disposition-${canonicalDigest({ operationId: duplicateOperationId })
      .slice("sha256:".length)}.json`;
    await publisher.update({ root: "review-gate", namespace: "evidence" }, duplicateName, () => ({
      kind: "delete",
      result: undefined,
    }));
    const outcomeName = `frontline-outcome-${canonicalDigest({ operationId: approved.operationId })
      .slice("sha256:".length)}.json`;
    const outcomePath = { root: "review-gate" as const, namespace: "outcomes" as const };
    const originalOutcome = await publisher.read(outcomePath, outcomeName);
    if (originalOutcome === null) throw new Error("missing private frontline outcome");
    await publisher.update(outcomePath, outcomeName, () => ({ kind: "delete", result: undefined }));
    await expect(executeAt(approvedHead)).resolves.toMatchObject({
      state: "invalidated",
      dispositionId: dispositions.dispositionSet.dispositionSetId,
    });
    const movedOutcome = JSON.parse(originalOutcome) as {
      record: { responseBinding: { candidate: { candidateId: string } } };
    };
    movedOutcome.record.responseBinding.candidate.candidateId = `sha256:${"0".repeat(64)}`;
    await publisher.update(outcomePath, outcomeName, () => ({
      kind: "write",
      content: `${JSON.stringify(movedOutcome)}\n`,
      result: undefined,
    }));
    await expect(executeAt(approvedHead)).resolves.toMatchObject({
      state: "invalidated",
      dispositionId: dispositions.dispositionSet.dispositionSetId,
    });
    await publisher.update(outcomePath, outcomeName, () => ({
      kind: "write",
      content: originalOutcome,
      result: undefined,
    }));

    const candidatePath = join(root, ".arc/system/.internal/candidates/example.json");
    const originalCandidate = await readFile(candidatePath, "utf8");
    const duplicatedCandidate = JSON.parse(originalCandidate) as { transitions: unknown[] };
    const response = duplicatedCandidate.transitions.find((transition) => (
      typeof transition === "object" && transition !== null
      && "transitionKind" in transition && transition.transitionKind === "review-response"
    ));
    if (response === undefined) throw new Error("missing private Candidate response");
    duplicatedCandidate.transitions.push(response);
    await writeFile(candidatePath, `${JSON.stringify(duplicatedCandidate)}\n`, "utf8");
    await expect(executeAt(approvedHead)).resolves.toMatchObject({
      state: "invalidated",
      dispositionId: dispositions.dispositionSet.dispositionSetId,
    });
    await writeFile(candidatePath, originalCandidate, "utf8");

    await writeFile(join(root, "reviewed.txt"), "unproven post-checkpoint change\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "move beyond verified Candidate"]);
    await expect(executeAt(approvedHead)).resolves.toMatchObject({
      state: "invalidated",
      dispositionId: dispositions.dispositionSet.dispositionSetId,
    });
    await expect(executeAt(await git(root, ["rev-parse", "HEAD"]))).resolves.toMatchObject({
      state: "invalidated",
      dispositionId: dispositions.dispositionSet.dispositionSetId,
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("keeps bound delivery-member frontline authority on the bound route", async () => {
    const root = await fixture({ frontlineReviewActive: true });
    await git(root, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);
    const delivery = await installThreeMemberDelivery(root, "bound");
    await git(root, ["config", "--add", "arc.frontlineSources", "coderabbit-cli"]);
    const request = {
      schemaVersion: 1,
      target: {
        kind: "delivery-member",
        baseRef: "main",
        diffBaseSha: delivery.operationMemberHead,
        headSha: delivery.firstMemberHead,
      },
      vehicle: {
        kind: "delivery-member",
        planId: delivery.plan.planId,
        deliverableId: delivery.plan.members[0]!.deliverableId,
        workUnitId: "example",
        head: delivery.firstMemberHead,
      },
      changeSet: {
        schemaVersion: 1,
        changeSetState: "known",
        contentKind: "code-bearing",
        reviewRisk: "routine",
        changeDeterminacy: "ordinary",
        ownership: "self",
        surfaceAuthority: "ordinary",
        assurance: { workContext: "work-unit", workClass: "Light" },
        activity: { selfReview: true, frontlineReview: true },
      },
      invocation: { mode: "force", sourceId: "coderabbit-cli" },
    };
    const admitted = await invoke(root, ["review", "frontline", "resolve", "-"], request);
    expect(admitted).toMatchObject({ state: "ready", nextAction: "run-frontline" });
    await git(root, ["commit", "--allow-empty", "-m", "advance after frontline admission"]);
    expect(await invoke(root, ["review", "frontline", "resolve", "-"], request))
      .toMatchObject({ state: "ready", nextAction: "run-frontline",
        payload: { admission: { operationId: (admitted.payload as { admission: { operationId: string } })
          .admission.operationId } } });
    const mismatched = await runArcWithStdin(
      ["review", "frontline", "resolve", "-"], root,
      `${JSON.stringify({
        ...request,
        vehicle: { ...request.vehicle, head: delivery.operationMemberHead },
      })}\n`,
    );
    expect(mismatched.exitCode).not.toBe(0);
    expect(JSON.parse(mismatched.stdout)).toMatchObject({
      mode: "review-frontline-resolve",
      error: { message: expect.stringContaining("lineage authority is unavailable") },
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("refuses a reachable commit outside the current Candidate frontline target", async () => {
    const root = await fixture();
    await git(root, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");
    await git(root, ["config", "--add", "arc.frontlineSources", "coderabbit-cli"]);
    const repositoryId = await reviewRepositoryId(root);
    const target = await deriveLocalReviewTarget({ cwd: root, exec: gitExec, baseRef: "main", repositoryId });
    const request = {
      schemaVersion: 1,
      changeSet: {
        schemaVersion: 1, changeSetState: "known", contentKind: "code-bearing",
        reviewRisk: "routine", changeDeterminacy: "ordinary", ownership: "self",
        surfaceAuthority: "ordinary",
        assurance: { workContext: "work-unit", workClass: "Light" },
        activity: { selfReview: true, frontlineReview: true },
      },
      invocation: { mode: "force", sourceId: "coderabbit-cli" },
      target: {
        kind: target.kind, baseRef: target.baseRef,
        diffBaseSha: target.diffBaseSha, headSha: target.headSha,
      },
    };
    const otherHead = await git(root, ["rev-parse", "main"]);
    const refused = await runArcWithStdin(["review", "frontline", "resolve", "-"], root,
      `${JSON.stringify({ ...request, target: { ...request.target, headSha: otherHead } })}\n`);
    expect(refused.exitCode).not.toBe(0);
    expect(JSON.parse(refused.stdout)).toMatchObject({
      mode: "review-frontline-resolve",
      error: { message: expect.stringContaining("Candidate target") },
    });
    expect(await invoke(root, ["review", "frontline", "resolve", "-"], request))
      .toMatchObject({ state: "ready", nextAction: "run-frontline" });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  async function mockPrivateOrigin(root: string): Promise<void> {
    const origin = "https://github.com/owner/repo.git";
    const remote = join(root, ".git", "candidate-origin.git");
    const bin = join(root, ".git", "candidate-host");
    await git(root, ["init", "--bare", remote]);
    await git(root, ["config", `url.file://${remote}.insteadOf`, origin]);
    await git(root, ["remote", "add", "origin", origin]);
    await mkdir(bin);
    const host = join(bin, "gh");
    await writeFile(host, ["#!/bin/sh", 'case "$1:$2" in',
      `repo:view) printf '%s\\n' '{"nameWithOwner":"owner/repo"}' ;;`,
      "pr:list) printf '%s\\n' '[]' ;;",
      '*) echo "unexpected host invocation: $*" >&2; exit 1 ;;', "esac", ""].join("\n"));
    await chmod(host, 0o755);
    vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
    onTestFinished(() => { vi.unstubAllEnvs(); });
  }

  async function resumeCandidateFix() {
    const root = await fixture();
    await mockPrivateOrigin(root);
    const config = join(resolveArcPath({ kind: "arc-root" }), ...ARC_CONFIG_SUFFIX);
    const configPath = join(root, config);
    await writeFile(configPath, (await readFile(configPath, "utf8"))
      .replace("review.standard_sources: []", "review.standard_sources: [delegated-agent]"));
    await git(root, ["add", "--", config]);
    await git(root, ["commit", "-m", "configure local standard review"]);
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");

    const reviewedCandidate = await readCandidate(root);
    const source = await reviewToFindings(root, "sensitive");
    const dispositions = await approvedSet(root, source);
    const policyRequest = await responsePolicyRequest(root, source);
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
      policyRequest,
    }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });

    const resume = onStore() ? undefined : await captureCandidateFixResume(root, reviewedCandidate);
    await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "apply approved fix"]);

    await expect(runActiveStatus({ cwd: root, exec: gitExec })).resolves.toMatchObject({
      candidates: [{
        integrationBoundary: {
          locus: "candidate-fix-pending",
          // A version-two boundary, the store's, carries no policy envelope.
          ...(onStore() ? {} : { policy: null }),
        },
      }],
    });
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
      policyRequest,
      verifiedFix: {
        applicability: "focused",
        verificationEvidenceRefs: ["verification://focused-fix"],
      },
    }))).resolves.toMatchObject({ state: "candidate-advanced", nextAction: "continue-review" });
    const resumed = await (resume?.() ?? resumeVerifiedCandidate(root, reviewedCandidate, onStore()));
    expect(resumed.exitCode, resumed.stderr || resumed.stdout).toBe(0);
    expect(JSON.parse(resumed.stdout)).toMatchObject({
      target: { kind: "change-set", headSha: await git(root, ["rev-parse", "HEAD^{commit}"]) },
      ...(onStore() ? { locus: "candidate-review-pending" } : {}),
    });
    const record = await readCandidate(root);
    expect(candidateReviewResponses(record ?? { transitions: [] })).toHaveLength(1);
  }
  it("resumes a Candidate change-set fix before requiring a new root", resumeCandidateFix, SUBPROCESS_HEAVY_TIMEOUT);
  it("retains author judgment when resuming a verified Candidate fix", resumeCandidateFix, SUBPROCESS_HEAVY_TIMEOUT);

  it("replays an already-settled no-fix Candidate response at terminal settlement", async () => {
    const root = await fixture();
    await git(root, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");

    const reviewedHead = await git(root, ["rev-parse", "HEAD^{commit}"]);
    const review = await frontlineCandidateReviewToFindings(root, reviewedHead);
    const deferred = await approvedSet(root, review.source, "defer", review.findingId);
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source: review.source,
      dispositions: deferred,
    }))).resolves.toMatchObject({ state: "settled" });

    const composed = await composeLineageReview(root, reviewedHead);
    const action = composed.actions.find(({ dispositionId }) => (
      dispositionId === deferred.dispositionSet.dispositionSetId
    ));
    expect(action).toMatchObject({
      channel: "review-response",
      originTarget: { kind: "change-set", headSha: reviewedHead },
      fixTarget: { kind: "change-set", headSha: reviewedHead },
    });
    if (action?.channel !== "review-response") throw new Error("missing review-response settlement action");
    expect(action.fixTarget?.targetId).toBe(action.originTarget.targetId);

    const production = createIntegrationMergeDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec, workUnit: "example" });
    await expect(inRepository(root, async () => production.executeSettlement({
      settlementPlan: composeCanonicalSettlementPlan(composed.actions),
    } as IntegrationCheckpointCompositionRecord))).resolves.toEqual({
      state: "settled",
      completedActions: 1,
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("keeps lifecycle-regenerated project state outside Candidate currentness", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");

    await mkdir(join(root, ".arc", "backlog"), { recursive: true });
    await writeFile(join(root, ".arc", "backlog", "ROADMAP.md"), "# Regenerated transition view\n", "utf8");
    await git(root, ["add", ".arc/backlog/ROADMAP.md"]);
    await git(root, ["commit", "-m", "submit transition"]);

    await expect(checkpointOver(root)).resolves.not.toMatchObject({
      reason: "candidate-unexplained-delta",
    });

    await writeFile(join(root, "reviewed.txt"), "genuine reviewable delta\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "unexplained implementation"]);

    await expect(checkpointOver(root)).resolves.toMatchObject({
      state: "candidate-applicability",
      payload: { state: "decision-required", paths: ["reviewed.txt"] },
    });
  });

  it("keeps a Candidate current across the archive relocation a with-integration ship performs", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");

    // The cadence that ships and archives in one pass relocates the work unit's own artifacts before
    // the checkpoint reads them, so a path-literal classification sees the move as reviewable content
    // nobody reviewed — the two preconditions are then mutually exclusive.
    await archiveArtifacts(root);

    await expect(checkpointOver(root, "with-integration")).resolves.toMatchObject({
      state: "candidate-publication-required",
      nextAction: "resume-pre-publication",
    });
  });

  it("keeps an edited relocated work-unit artifact evidence-neutral", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");
    const destination = await archiveArtifacts(root);

    await writeFile(
      join(root, destination, "tasks-example.md"),
      "# Task List: Example\n\n- [x] Verification complete\n- [x] Unreviewed addition\n",
      "utf8",
    );
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", "edit the archived task list"]);

    await expect(checkpointOver(root, "with-integration")).resolves.toMatchObject({
      state: "candidate-publication-required",
      nextAction: "resume-pre-publication",
    });
  });

  it("keeps an open-ended work-unit companion current across archive relocation", async () => {
    const root = await fixture();
    await writeFile(join(root, ".arc", "active", "evidence-example.md"), "# Review evidence\n", "utf8");
    await git(root, ["add", ".arc/active/evidence-example.md"]);
    await git(root, ["commit", "-m", "add work-unit companion"]);
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");

    await archiveArtifacts(root, ["evidence"]);

    await expect(checkpointOver(root, "with-integration")).resolves.not.toMatchObject({
      reason: "candidate-unexplained-delta",
    });
  });

  it("refuses two live artifacts that collapse onto one canonical Candidate key", async () => {
    const root = await fixture();
    await mkdir(join(root, ".arc", "completed", "2026-q3", "01_example"), { recursive: true });
    await writeFile(join(root, ".arc", "active", "evidence-example.md"), "# Active evidence\n", "utf8");
    await writeFile(
      join(root, ".arc", "completed", "2026-q3", "01_example", "evidence-example.md"),
      "# Archived evidence\n",
      "utf8",
    );
    await git(root, ["add", "-A"]);

    await expect(collectCandidateSubjectTarget({
      cwd: root,
      name: "example",
      baseBranch: "main",
      exec: gitExec,
    })).rejects.toThrow(/collides with Candidate key/u);
  });

  it("projects a mechanically carried Candidate as the effective pre-publication target", async () => {
    const root = await createTempRepo("arc-candidate-effective-target-");
    roots.push(root);
    const initialized = await runArc(["init", "--yes", "--name", "example"], root);
    expect(initialized.exitCode, initialized.stderr || initialized.stdout).toBe(0);
    await writeFile(
      join(root, "reviewed.txt"),
      "base\ncommon-2\ncommon-3\ncommon-4\ncommon-5\ncommon-6\ncommon-7\ncommon-8\ncommon-9\ncommon-10\n",
      "utf8",
    );
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", "install ARC"]);
    const localBase = await git(root, ["rev-parse", "main^{commit}"]);

    await git(root, ["switch", "-c", "feat/example"]);
    if (onStore()) await holdExample(root);
    else {
      await mkdir(join(root, ".arc", "active"), { recursive: true });
      await writeFile(join(root, ".arc", "active", "meta-example.md"), META, "utf8");
      await writeFile(
        join(root, ".arc", "active", "tasks-example.md"),
        "# Task List: Example\n\n- [x] Verification complete\n",
        "utf8",
      );
    }
    await writeFile(
      join(root, "reviewed.txt"),
      "base\ncommon-2\ncommon-3\ncommon-4\ncommon-5\ncommon-6\ncommon-7\ncommon-8\ncommon-9\nfeature\n",
      "utf8",
    );
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", "feature implementation"]);
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await git(root, ["add", "-A"]);
    await commitState(root, "record candidate");

    await git(root, ["switch", "main"]);
    await writeFile(
      join(root, "reviewed.txt"),
      "moved\ncommon-2\ncommon-3\ncommon-4\ncommon-5\ncommon-6\ncommon-7\ncommon-8\ncommon-9\ncommon-10\n",
      "utf8",
    );
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "move base"]);
    const currentBase = await git(root, ["rev-parse", "HEAD^{commit}"]);
    await git(root, ["switch", "feat/example"]);
    await git(root, ["update-ref", "refs/remotes/origin/main", currentBase]);
    await git(root, ["branch", "-f", "main", localBase]);
    await git(root, ["merge", "--no-ff", currentBase, "-m", "merge base"]);
    const mergedHead = await git(root, ["rev-parse", "HEAD^{commit}"]);
    expect(await git(root, ["rev-parse", "main^{commit}"])).toBe(localBase);
    expect(await git(root, ["rev-parse", "refs/remotes/origin/main^{commit}"])).toBe(currentBase);

    const composition = createPrePublicationCompositionDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec });
    const candidate = await composition.readCandidate("example");
    expect(candidate, JSON.stringify(candidate)).toMatchObject({
      status: "current",
      headSha: mergedHead,
    });
    await expect(createIntegrationCheckpointDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec })
      .readCandidate("example", currentBase)).resolves.toMatchObject({
        status: "current",
        recognizedRevision: mergedHead,
      });
    await expect(checkpointOver(root)).resolves.not.toMatchObject({
      reason: "candidate-unexplained-delta",
    });
    await expect(runActiveStatus({ cwd: root, exec: gitExec })).resolves.toMatchObject({
      candidates: [{
        integrationBoundary: {
          candidateSubjectDigest: candidate.status === "current" ? candidate.subjectDigest : "unavailable",
        },
      }],
    });
    if (candidate.status !== "current") throw new Error("machine-carried Candidate was not current");
    await expect(readRoutedObligation(root, gitExec, {
      repository: "owner/repo",
      headRef: "feat/example",
      headSha: mergedHead,
    }, 42)).resolves.toMatchObject({
      state: "blocked",
      detail: "The publication boundary belongs to a different Candidate subject.",
    });

    const source = await reviewToFindings(root);
    const dispositions = await approvedSet(root, source);
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
    }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });
    await writeFile(
      join(root, "reviewed.txt"),
      "moved\ncommon-2\ncommon-3\ncommon-4\ncommon-5\ncommon-6\ncommon-7\ncommon-8\ncommon-9\nfixed\n",
      "utf8",
    );
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "apply approved fix"]);

    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
      verifiedFix: {
        applicability: "focused",
        verificationEvidenceRefs: ["verification://focused-fix"],
      },
    }))).resolves.toMatchObject({ state: "candidate-advanced", nextAction: "continue-review" });
    const record = await readCandidate(root);
    expect(candidateReviewResponses(record ?? { transitions: [] }).at(-1)?.oldTarget.revision).toBe(mergedHead);
    await commitState(root, "record verified response");
    await expect(composeLineageReview(
      root,
      await git(root, ["rev-parse", "HEAD^{commit}"]),
      localBase,
    )).resolves.toMatchObject({
      dispositionIds: [dispositions.dispositionSet.dispositionSetId],
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("clears a Candidate no response can explain through a deliberately re-rooted lineage", async () => {
    const root = await fixture();
    const proposed = await runArc(["attest", "example", "--json"], root);
    expect(proposed.exitCode, proposed.stderr || proposed.stdout).toBe(0);
    const superseded = (JSON.parse(proposed.stdout) as { locus: { candidateId: string } }).locus.candidateId;
    await commitState(root, "verification");

    await writeFile(join(root, "reviewed.txt"), "unexplained implementation\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "unexplained implementation"]);

    const prePublication = await runArc(["review", "pre-publication", "example"], root);
    expect(prePublication.exitCode).toBe(1);
    expect(JSON.parse(prePublication.stdout)).toMatchObject({
      error: { code: "candidate-unexplained-delta" },
      applicability: { state: "decision-required", resolutionSelector: { candidateId: superseded } },
      remedy: { argv: ["arc", "candidate", "applicability", "resolve", "example", "-"] },
    });

    // The default re-attestation refuses while checkpoint exposes the bounded applicability decision.
    // Re-rooting remains the explicit escape when the change is genuinely outside the Candidate.
    const refused = await runArc(["attest", "example", "--json"], root);
    expect(refused.exitCode).toBe(1);
    const refusal = JSON.parse(refused.stdout) as {
      status: string;
      candidateId: string;
      nextAction: string;
      continuation: { argv: string[] };
    };
    expect(refusal).toMatchObject({
      status: "blocked",
      candidateId: superseded,
      nextAction: "establish-new-root",
    });
    expect(refusal.continuation.argv).toEqual([
      "arc",
      "attest",
      "example",
      "--new-root",
      "--expected-candidate",
      superseded,
      "--expected-subject",
      expect.stringMatching(/^sha256:[0-9a-f]{64}$/u),
      "--json",
    ]);
    await expect(checkpointOver(root)).resolves.toMatchObject({
      state: "candidate-applicability",
      payload: { state: "decision-required", paths: ["reviewed.txt"] },
    });

    const rerooted = await runArc(refusal.continuation.argv.slice(1), root);
    expect(rerooted.exitCode, rerooted.stderr || rerooted.stdout).toBe(0);
    expect(JSON.parse(rerooted.stdout)).toMatchObject({
      status: "attested",
      operation: "re-root",
      locus: { locus: "candidate-review-pending" },
    });
    await commitState(root, "re-attest over full verification");

    const record = await readCandidate(root);
    expect(record?.attestation.supersedes).toBe(superseded);
    expect(record?.attestation.candidateId).not.toBe(superseded);
    await expect(checkpointOver(root)).resolves.not.toMatchObject({
      reason: "candidate-unexplained-delta",
    });
  });

  it("continues pre-publication from the applicability selector its refusal carries", async () => {
    const root = await fixture();
    await git(root, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");
    await writeFile(join(root, "reviewed.txt"), "unexplained implementation\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "unexplained implementation"]);

    const refused = await runArc(["review", "pre-publication", "example"], root);
    expect(refused.exitCode).toBe(1);
    const refusal = JSON.parse(refused.stdout) as {
      applicability: { resolutionSelector: Record<string, unknown> };
      remedy: { argv: string[] };
    };
    expect(refusal).toMatchObject({
      error: { code: "candidate-unexplained-delta" },
      applicability: { state: "decision-required", paths: ["reviewed.txt"] },
      remedy: { argv: ["arc", "candidate", "applicability", "resolve", "example", "-"] },
    });

    const selected = await runArcWithStdin(refusal.remedy.argv.slice(1), root, `${JSON.stringify({
      ...refusal.applicability.resolutionSelector,
      selectedBy: "test-user",
      choice: "covered",
    })}\n`);
    expect(selected.exitCode, selected.stderr || selected.stdout).toBe(0);
    // The store records the selection off the branch, leaving nothing to commit.
    expect(JSON.parse(selected.stdout)).toMatchObject({
      state: "resolved", nextAction: onStore() ? "continue" : "commit-selection", choice: "covered",
    });
    await commitState(root, "record Candidate applicability");

    const resumed = await runArc(["review", "pre-publication", "example"], root);
    expect(resumed.exitCode, resumed.stderr || resumed.stdout).toBe(0);
    expect(JSON.parse(resumed.stdout)).toMatchObject({
      locus: "candidate-review-pending",
      target: { kind: "change-set", headSha: await git(root, ["rev-parse", "HEAD^{commit}"]) },
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("refuses an exact re-root continuation after its staged subject changes", async () => {
    const root = await fixture();
    const proposed = await runArc(["attest", "example", "--json"], root);
    expect(proposed.exitCode, proposed.stderr || proposed.stdout).toBe(0);
    const candidateId = (JSON.parse(proposed.stdout) as { locus: { candidateId: string } }).locus.candidateId;
    await commitState(root, "verification");

    await writeFile(join(root, "reviewed.txt"), "first unverified subject\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    const blocked = await runArc(["attest", "example", "--json"], root);
    expect(blocked.exitCode).toBe(1);
    const continuation = (JSON.parse(blocked.stdout) as { continuation: { argv: string[] } }).continuation.argv;
    const recordBeforeReplay = await readCandidate(root);

    await writeFile(join(root, "reviewed.txt"), "later staged subject\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    const observedTarget = await collectCandidateSubjectTarget({
      cwd: root,
      name: "example",
      baseBranch: "main",
      exec: gitExec,
    });
    const replayed = await runArc(continuation.slice(1), root);

    expect(replayed.exitCode).toBe(1);
    expect(JSON.parse(replayed.stdout)).toEqual({
      status: "refused",
      reason: "re-root-subject-mismatch",
      expected: {
        candidateId,
        subjectDigest: continuation[7],
      },
      observed: {
        candidateId,
        subjectDigest: observedTarget.subject.subjectDigest,
      },
      nextAction: {
        kind: "refresh-attestation",
        attestArgv: ["arc", "attest", "example", "--json"],
      },
      recommendedActionText: "The bound re-root continuation is stale. Refresh Candidate attestation state.",
    });
    expect(await readCandidate(root)).toEqual(recordBeforeReplay);
    expect(recordBeforeReplay?.attestation.candidateId).toBe(candidateId);
    expect(recordBeforeReplay?.attestation.supersedes).toBeUndefined();
  });

  it("advances the lineage, blocks the checkpoint, and clears through attest", async () => {
    const root = await fixture();

    const proposed = await runArc(["attest", "example", "--json"], root);
    expect(proposed.exitCode, proposed.stderr || proposed.stdout).toBe(0);
    expect(JSON.parse(proposed.stdout)).toMatchObject({ status: "attested", operation: "root" });
    await commitState(root, "verification");
    const reviewedHead = await git(root, ["rev-parse", "HEAD"]);

    const source = await reviewToFindings(root);
    const dispositions = await approvedSet(root, source);
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({ schemaVersion: 1, source, dispositions })))
      .resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });

    await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "apply approved fix"]);

    const advanced = await invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
      verifiedFix: {
        applicability: "focused",
        verificationEvidenceRefs: ["verification://focused-fix"],
      },
    }));
    expect(advanced).toMatchObject({
      state: "candidate-advanced",
      nextAction: "continue-review",
      payload: { implementationChanged: true },
    });
    const composition = createPrePublicationCompositionDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec });
    const candidate = await composition.readCandidate("example");
    expect(candidate.status).toBe("current");
    if (candidate.status !== "current") {
      throw new Error("expected a current Candidate lineage");
    }
    expect(candidate).toMatchObject({
      convergenceVerification: "pending",
      convergenceScope: "focused",
    });
    expect(candidate.lineageHeadShas).toContain(reviewedHead);
    await expect(composition.readLaneProgress(
      "standard",
      candidate.headSha,
      candidate.lineageHeadShas,
      { kind: "candidate", candidateId: candidate.candidateId },
    )).resolves.toMatchObject({ status: "recorded", completedPasses: 1 });

    // The lineage now explains the fixed subject, so the Candidate is current — and unverified at its
    // converged head, which is the exact state the checkpoint refuses to approve.
    await expect(checkpointOver(root)).resolves.toMatchObject({
      state: "blocked",
      reason: "candidate-convergence-pending",
      payload: { candidate: { status: "current", implementationChanged: true } },
    });

    const converged = await runArc([
      "attest", "example", "--scope", "full",
      "--verification-evidence-ref", "verification://full-convergence", "--json",
    ], root);
    expect(converged.exitCode, converged.stderr || converged.stdout).toBe(0);
    expect(JSON.parse(converged.stdout)).toMatchObject({
      status: "attested",
      operation: "convergence",
      scope: "full",
      verificationEvidenceRef: "verification://full-convergence",
      locus: { locus: "candidate-review-pending" },
    });

    const cleared = await checkpointOver(root);
    expect(cleared).not.toMatchObject({ reason: "candidate-convergence-pending" });
  });

  it("converges when an operational-only commit precedes the re-attestation", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");
    const source = await reviewToFindings(root);
    const dispositions = await approvedSet(root, source);
    await invoke(root, ["review", "respond", "-"], withReviewReport({ schemaVersion: 1, source, dispositions }));
    await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "apply approved fix"]);
    await invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
      verifiedFix: { applicability: "focused", verificationEvidenceRefs: ["verification://focused-fix"] },
    }));

    // Committing the response record advances the head without touching a reviewable byte, so the
    // re-attestation lands at a revision the response never named. Convergence is keyed to the
    // verified content, which is what keeps the attestation the primary just ran from being unusable.
    const responseHead = await git(root, ["rev-parse", "HEAD"]);
    await commitState(root, "record verified response");
    expect(await git(root, ["rev-parse", "HEAD"])).not.toBe(responseHead);

    const converged = await runArc([
      "attest", "example", "--scope", "full",
      "--verification-evidence-ref", "verification://full-operational-convergence", "--json",
    ], root);
    expect(converged.exitCode, converged.stderr || converged.stdout).toBe(0);
    expect(JSON.parse(converged.stdout)).toMatchObject({ status: "attested", operation: "convergence" });

    await expect(checkpointOver(root)).resolves.not.toMatchObject({
      reason: "candidate-convergence-pending",
    });
  });

  it("resolves review responses and deliberate re-rooting from an archived Shipped record", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");
    const source = await reviewToFindings(root);
    const dispositions = await approvedSet(root, source);

    await shipExample(root);
    expect(await git(root, ["status", "--porcelain"])).toBe("");

    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
    }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });

    await writeFile(join(root, "reviewed.txt"), "verified replacement root\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    const liveReviewRefusal = await runArc(["attest", "example", "--new-root", "--json"], root);
    expect(liveReviewRefusal.exitCode).not.toBe(0);
    expect(JSON.parse(liveReviewRefusal.stdout)).toMatchObject({
      status: "refused",
      reason: "re-root-live-review",
      nextAction: { kind: "recover-owning-branch-review" },
    });
    await git(root, ["commit", "-m", "apply archived review fix"]);
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
      verifiedFix: {
        applicability: dispositions.dispositionSet.proposedVerification,
        verificationEvidenceRefs: ["verification://archived-review-fix"],
      },
    }))).resolves.toMatchObject({ state: "candidate-advanced" });
    await commitState(root, "record archived review response");
    await writeFile(join(root, "reviewed.txt"), "verified replacement root with new work\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    const rerooted = await runArc(["attest", "example", "--new-root", "--json"], root);

    expect(rerooted.exitCode, rerooted.stderr || rerooted.stdout).toBe(0);
    expect(JSON.parse(rerooted.stdout)).toMatchObject({
      status: "attested",
      operation: "re-root",
      locus: { workUnit: "example", locus: "candidate-review-pending" },
    });
    // The in-repo store re-roots the archived record in place, staging it; the store writes off the branch.
    if (onStore()) expect(await git(root, ["status", "--short"])).toBe("M  reviewed.txt");
    else expect(await git(root, ["status", "--short"])).toMatch(/completed\/2026-q3\/01_example\/meta-example\.md/u);
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("does not advance a completed Candidate while another work unit owns the checkout", async () => {
    const { root, responseStdin } = await completedCandidateFix();
    const markerPath = join(root, MARKER_EXCLUDE.trim());
    const owningMarker = await readFile(markerPath, "utf8");
    const recordBefore = await readCandidateVersioned(root);
    expect(recordBefore.version).not.toBeNull();

    await seedWorkUnit(root, "active-owner", { identity: "test-user", bind: root,
      meta: { owner: "test-user", workClass: "Light", priority: "P2" } });
    const response = await runArcWithStdin(["review", "respond", "-"], root, responseStdin);
    expect(response.exitCode).not.toBe(0);
    expect(JSON.parse(response.stdout)).toMatchObject({
      error: { message: "a verified fix requires a design unit carrying the reviewed managed Candidate record" },
    });
    expect(await readCandidateVersioned(root)).toEqual(recordBefore);
    expect(await git(root, ["diff", "--cached", "--name-only"])).toBe("");

    await writeFile(markerPath, owningMarker, "utf8");
    expect(envelope(await runArcWithStdin(["review", "respond", "-"], root, responseStdin)))
      .toMatchObject({ state: "candidate-advanced" });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("preserves unstaged completed Candidate edits when another work unit owns the checkout", async () => {
    const { root, responseStdin } = await completedCandidateFix();
    await mkdir(join(root, ".arc", "active"), { recursive: true });
    await writeFile(
      join(root, ".arc", "active", "meta-active-owner.md"),
      makeMetaFixture("active-owner", { owner: "test-user", branch: "feat/example", workClass: "Light",
        priority: "P2", taskList: "tasks-active-owner.md" }),
      "utf8",
    );
    await writeFile(
      join(root, ".arc", "active", "tasks-active-owner.md"),
      "# Task List: Active owner\n\n- [ ] Continue active work\n",
      "utf8",
    );
    await git(root, ["add", ".arc/active"]);
    await git(root, ["commit", "-m", "activate another work unit"]);

    const candidatePath = ".arc/system/.internal/candidates/example.json";
    const candidateFile = join(root, candidatePath);
    const candidateBefore = await readFile(candidateFile, "utf8");
    const candidateDirty = `${candidateBefore}\n`;
    await writeFile(candidateFile, candidateDirty, "utf8");
    const response = await runArcWithStdin(["review", "respond", "-"], root, responseStdin);
    expect(response.exitCode).not.toBe(0);
    expect(JSON.parse(response.stdout)).toMatchObject({
      error: { message: "dirty-worktree" },
      remedy: { argv: ["arc", "review", "respond", "-"] },
    });
    expect(await readFile(candidateFile, "utf8")).toBe(candidateDirty);
    expect(await git(root, ["diff", "--cached", "--name-only", "--", candidatePath])).toBe("");
    expect(await git(root, ["status", "--short", "--", candidatePath])).toBe(`M ${candidatePath}`);

    await writeFile(candidateFile, candidateBefore, "utf8");
    const cleanResponse = await runArcWithStdin(["review", "respond", "-"], root, responseStdin);
    expect(cleanResponse.exitCode).not.toBe(0);
    expect(JSON.parse(cleanResponse.stdout)).toMatchObject({
      error: { message: "a verified fix requires a design unit carrying the reviewed managed Candidate record" },
    });
    expect(await readFile(candidateFile, "utf8")).toBe(candidateBefore);
    expect(await git(root, ["status", "--short", "--", candidatePath])).toBe("");
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("does not advance an owned Candidate from an unresolved work-unit carrier", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");
    const source = await reviewToFindings(root);
    const dispositions = await approvedSet(root, source);
    const responseStdin = `${JSON.stringify(withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
      policyRequest: await responsePolicyRequest(root, source),
      verifiedFix: { applicability: "focused", verificationEvidenceRefs: ["verification://focused-fix"] },
    }))}\n`;

    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
    }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });
    await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "apply approved fix"]);

    const carrierParent = await mkdtemp(join(tmpdir(), "arc-review-response-carrier-"));
    const original = join(carrierParent, "original");
    const carrier = join(carrierParent, "replacement");
    await git(root, ["switch", "main"]);
    await git(root, ["worktree", "add", original, "feat/example"]);
    await writeWorktreeOwnershipMarker(original, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "example" },
      spawningIdentity: "test-user",
      now: Date.parse("2026-08-29T00:00:00.000Z"),
    });
    await git(original, ["switch", "--detach"]);
    await git(root, ["worktree", "add", carrier, "feat/example"]);
    try {
      const locus = await runArc(["locus", "--json"], carrier);
      expect(locus.exitCode, locus.stderr || locus.stdout).toBe(0);
      // The store selects a checkout's work unit by its marker, not its branch, so the unmarked carrier is unmanaged
      // rather than a carrier in conflict with the marked original.
      expect(JSON.parse(locus.stdout)).toMatchObject({
        entering: {
          kind: "selected",
          row: onStore() ? { kind: "unmanaged-checkout", checkout: { path: carrier } } : {
            kind: "unresolved-checkout",
            checkout: { path: carrier },
            diagnostics: expect.arrayContaining([
              expect.objectContaining({ code: "work-unit-locus-conflict" }),
            ]),
          },
        },
        active: null,
      });

      // The in-repo store keeps a Candidate copy in each checkout; the store keeps one record for every checkout.
      const candidatePath = join(carrier, ".arc", "system", ".internal", "candidates", "example.json");
      const readHeld = async () => onStore() ? readCandidateVersioned(root) : readFile(candidatePath, "utf8");
      const candidateBefore = await readHeld();
      if (typeof candidateBefore !== "string") expect(candidateBefore.version).not.toBeNull();
      const refused = await runArcWithStdin(
        ["review", "respond", "-"],
        carrier,
        responseStdin,
      );
      expect(refused.exitCode).not.toBe(0);
      expect(JSON.parse(refused.stdout)).toMatchObject({
        error: { message: "a verified fix requires a design unit carrying the reviewed managed Candidate record" },
      });
      expect(await readHeld()).toEqual(candidateBefore);
      expect(await git(carrier, ["diff", "--cached", "--name-only", "--", candidatePath])).toBe("");
    } finally {
      await git(root, ["worktree", "remove", "--force", carrier]).catch(() => undefined);
      await git(root, ["worktree", "remove", "--force", original]).catch(() => undefined);
      await cleanupTempDir(carrierParent);
      await git(root, ["switch", "feat/example"]);
    }

    const ownerResponse = await runArcWithStdin(["review", "respond", "-"], root, responseStdin);
    expect(envelope(ownerResponse)).toMatchObject({
      state: "candidate-advanced",
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("keeps one marker-owned work-unit locus through correction, review, verification, and integration entry", async () => {
    const root = await fixture();
    const delivery = await installThreeMemberDelivery(root);
    const checkoutParent = await mkdtemp(join(tmpdir(), "arc-stationary-delivery-cycle-"));
    const origin = join(checkoutParent, "origin");
    const memberCheckout = join(checkoutParent, "member-input");
    const gateCheckout = join(checkoutParent, "gate-input");
    await git(root, ["switch", "main"]);
    await git(root, ["worktree", "add", origin, "feat/example"]);
    await writeWorktreeOwnershipMarker(origin, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "example" },
      spawningIdentity: "test-user",
      now: Date.parse("2026-08-29T00:00:00.000Z"),
    });
    await git(root, ["worktree", "add", "--detach", memberCheckout, delivery.operationMemberHead]);
    await git(root, ["worktree", "add", "--detach", gateCheckout, delivery.operationGateHead]);
    const operationCheckouts = [memberCheckout, gateCheckout];
    try {
      await expectStationaryWorkUnitLocus(origin, operationCheckouts);
      const correction = await runArcWithStdin(
        ["delivery", "entry", "inspect", "-"],
        origin,
        `${JSON.stringify({ entryMode: "execution" })}\n`,
      );
      expect(correction.exitCode, correction.stderr || correction.stdout).toBe(0);
      expect(JSON.parse(correction.stdout)).toMatchObject({
        status: "correction-routing-required",
        nextAction: "plan-review-fix",
        planId: delivery.plan.planId,
        selectedDeliverableId: delivery.plan.members[0]!.deliverableId,
      });
      await expectStationaryWorkUnitLocus(origin, operationCheckouts);

      const tasks = await readTaskList(origin);
      await writeTaskList(origin, tasks
        .replace("### `[ ]` **1.1 Apply the selected correction**", "### `[x]` **1.1 Apply the selected correction**")
        .replace("### `[ ]` **2.1 Verify the work unit**", "### `[x]` **2.1 Verify the work unit**"));
      await commitState(origin, "close correction and verification");
      const proposed = await runArc(["attest", "example", "--json"], origin);
      expect(proposed.exitCode, proposed.stderr || proposed.stdout).toBe(0);
      expect(JSON.parse(proposed.stdout)).toMatchObject({ status: "attested", operation: "root" });
      await commitState(origin, "record verification");

      const source = await reviewToFindings(origin);
      const dispositions = await approvedSet(origin, source);
      await expect(invoke(origin, ["review", "respond", "-"], withReviewReport({
        schemaVersion: 1,
        source,
        dispositions,
      }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });
      await writeFile(join(origin, "reviewed.txt"), "stationary reviewed fix\n", "utf8");
      await git(origin, ["add", "reviewed.txt"]);
      await git(origin, ["commit", "-m", "apply stationary reviewed fix"]);
      await expect(invoke(origin, ["review", "respond", "-"], withReviewReport({
        schemaVersion: 1,
        source,
        dispositions,
        verifiedFix: {
          applicability: "focused",
          verificationEvidenceRefs: ["verification://stationary-fix"],
        },
      }))).resolves.toMatchObject({ state: "candidate-advanced" });
      await expectStationaryWorkUnitLocus(origin, operationCheckouts);

      const converged = await runArc([
        "attest", "example", "--scope", "full",
        "--verification-evidence-ref", "verification://full-stationary-convergence", "--json",
      ], origin);
      expect(converged.exitCode, converged.stderr || converged.stdout).toBe(0);
      expect(JSON.parse(converged.stdout)).toMatchObject({ status: "attested", operation: "convergence" });
      await expectStationaryWorkUnitLocus(origin, operationCheckouts);
      await commitState(origin, "record converged verification");

      const integrating = await runArcWithStdin(
        ["delivery", "entry", "inspect", "-"],
        origin,
        `${JSON.stringify({ entryMode: "integrating" })}\n`,
      );
      expect(integrating.exitCode, integrating.stderr || integrating.stdout).toBe(0);
      expect(JSON.parse(integrating.stdout)).toMatchObject({
        status: "resume-bound",
        nextAction: "read-position-and-reconcile",
        planId: delivery.plan.planId,
      });
      await expectStationaryWorkUnitLocus(origin, operationCheckouts);
    } finally {
      await git(root, ["worktree", "remove", "--force", gateCheckout]).catch(() => undefined);
      await git(root, ["worktree", "remove", "--force", memberCheckout]).catch(() => undefined);
      await git(root, ["worktree", "remove", "--force", origin]).catch(() => undefined);
      await cleanupTempDir(checkoutParent);
    }
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("composes the settlement plan its approved responses back", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const composed = await composeLineageReview(root, approvedHead);

    expect(composed.dispositionIds).toHaveLength(1);
    expect(composed.actions).toHaveLength(1);
    expect(composed.actions[0]).toMatchObject({
      channel: "review-response",
      dispositionId: composed.dispositionIds[0],
      fixTarget: { headSha: approvedHead },
    });
  });

  it("binds settlement composition to the checkpoint-validated base after the base ref moves", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const approvedBase = await git(root, ["rev-parse", "main^{commit}"]);
    await git(root, ["update-ref", "refs/heads/main", approvedHead, approvedBase]);

    await expect(composeLineageReview(root, approvedHead, approvedBase)).resolves.toMatchObject({
      actions: [expect.objectContaining({
        fixTarget: expect.objectContaining({ headSha: approvedHead }),
      })],
    });
  });

  it("advances and replays a settled hosted fix through Candidate convergence", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");

    const operationStore = await reviewOperations(root);
    const repositoryId = await reviewRepositoryId(root);
    const originTarget = await deriveLocalReviewTarget({
      cwd: root,
      exec: gitExec,
      baseRef: "main",
      repositoryId,
    });
    await reserveHostedReview(root, originTarget.headSha);
    await commitState(root, "publish hosted review boundary", [resolveSubmissionBoundaryPath("example")]);
    const requirement = createReviewRequirement({
      target: originTarget,
      projection: OBLIGATION,
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "automatic",
    });
    if (requirement === null) throw new Error("missing hosted requirement fixture");
    const finding = {
      findingId: "finding-1",
      sourceOrdinal: 1,
      origin: "review-thread" as const,
      commentId: "comment-1",
      threadId: "thread-1",
      settlement: "reply-and-resolve" as const,
      severity: "major" as const,
      locus: "reviewed.txt:1",
      url: "https://example.test/thread-1",
    };
    const hostedTarget = { repository: "owner/repo", pullRequest: 42, headSha: originTarget.headSha };
    const operation = await recordHostedPass(root, {
      repositoryId,
      hostedTarget,
      reviewTarget: originTarget,
      requirement,
      outcome: "findings",
      findings: [finding],
      now: "2026-08-19T12:00:00Z",
    });
    const { attemptId, source } = operation;
    const dispositions = await approvedSet(root, source);
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({ schemaVersion: 1, source, dispositions })))
      .resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });

    await writeFile(join(root, "reviewed.txt"), "hosted finding fixed\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "apply hosted review fix"]);
    await settleHostedAttemptFinding(operationStore, {
      operationId: operation.operationId,
      attemptId,
      dispositionSetId: CanonicalDigestSchema.parse(dispositions.dispositionSet.dispositionSetId),
      findingId: finding.findingId,
      disposition: "fix",
      actorIdentity: "test-user",
      target: hostedTarget,
      fixTarget: { ...hostedTarget, headSha: await git(root, ["rev-parse", "HEAD"]) },
      commentId: finding.commentId,
      threadId: finding.threadId,
      replyDigest: canonicalDigest({ reply: "hosted finding fixed" }),
      replyId: "reply-1",
      now: "2026-08-19T12:01:00Z",
    });

    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
      verifiedFix: {
        applicability: "focused",
        verificationEvidenceRefs: ["verification://hosted-focused-fix"],
      },
    }))).resolves.toMatchObject({ state: "candidate-advanced", nextAction: "continue-review" });
    await commitState(root, "record hosted verified response");
    expect((await runArc([
      "attest", "example", "--scope", "full",
      "--verification-evidence-ref", "verification://full-hosted-convergence", "--json",
    ], root)).exitCode).toBe(0);
    await commitState(root, "hosted convergence verification");
    const approvedHead = await git(root, ["rev-parse", "HEAD"]);

    const composed = await composeLineageReview(root, approvedHead);
    expect(composed.actions).toHaveLength(1);
    expect(composed.actions[0]).toMatchObject({
      channel: "review-response",
      fixTarget: { headSha: approvedHead },
      request: { source },
    });

    const action = composed.actions[0];
    if (action?.channel !== "review-response") throw new Error("expected response settlement");
    const replay = await invoke(root, ["review", "respond", "-"],
      { ...action.request, settledFixTarget: action.fixTarget });
    expect(replay).toMatchObject({ state: "already-settled", payload: {
      dispositionReportText: expect.stringContaining("FIX (local correction)"),
    } });
    const report = (replay.payload as { dispositionReportText: string }).dispositionReportText;
    expect(report).toContain(`Approved disposition set ${dispositions.dispositionSet.dispositionSetId}`);
    for (const absent of [" · fails ", "**Decisions**", "**Trend:**"]) expect(report).not.toContain(absent);

    const production = createIntegrationMergeDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec, workUnit: "example" });
    await expect(inRepository(root, async () => production.executeSettlement({
      settlementPlan: composeCanonicalSettlementPlan(composed.actions),
    } as IntegrationCheckpointCompositionRecord))).resolves.toEqual({
      state: "settled",
      completedActions: 1,
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("refuses a Candidate-bound disposition whose local review source disappeared", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const publisher = new RepositoryGitCommonStatePublisher(gitExec, root);
    const [approved] = await new LocalApprovedDispositionRecordStore(publisher).listDispositionRecords();
    expect(approved).toBeDefined();
    const operationName = `operation-${canonicalDigest({ operationId: approved?.operationId })
      .slice("sha256:".length)}.json`;
    await publisher.update({ root: "review-gate", namespace: "operations" }, operationName, () => ({
      kind: "delete",
      result: undefined,
    }));

    await expect(composeLineageReview(root, approvedHead))
      .rejects.toThrow(/review operation behind approved dispositions .* is unavailable/u);
  });

  it("refuses a Candidate-named disposition whose record is malformed", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const publisher = new RepositoryGitCommonStatePublisher(gitExec, root);
    const [approved] = await new LocalApprovedDispositionRecordStore(publisher).listDispositionRecords();
    expect(approved).toBeDefined();
    const recordName = `disposition-${canonicalDigest({ operationId: approved?.operationId })
      .slice("sha256:".length)}.json`;
    await publisher.update({ root: "review-gate", namespace: "evidence" }, recordName, (raw) => {
      if (raw === null) throw new Error("missing disposition record");
      const record = JSON.parse(raw) as {
        currentDispositionSetId: string;
        approvedDispositionLineage: Array<{
          approvedDisposition: {
            dispositionSet: { dispositionSetId: string; targetId: string };
            approval: { targetId: string };
          };
        }>;
      };
      const current = record.approvedDispositionLineage.find(({ approvedDisposition }) =>
        approvedDisposition.dispositionSet.dispositionSetId === record.currentDispositionSetId);
      if (current === undefined) throw new Error("missing current approved disposition node");
      const movedTargetId = `sha256:${"f".repeat(64)}`;
      current.approvedDisposition.dispositionSet.targetId = movedTargetId;
      current.approvedDisposition.approval.targetId = movedTargetId;
      return { kind: "write", content: `${JSON.stringify(record)}\n`, result: undefined };
    });

    await expect(composeLineageReview(root, approvedHead))
      .rejects.toThrow(/approved disposition record .* is unavailable/u);
  });

  it("ignores unrelated disposition residue whose source is unavailable", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const publisher = new RepositoryGitCommonStatePublisher(gitExec, root);
    const index = new LocalApprovedDispositionRecordStore(publisher);
    const [approved] = await index.listDispositionRecords();
    expect(approved).toBeDefined();
    if (approved === undefined) throw new Error("missing approved dispositions");
    if (approved.candidate === null) throw new Error("missing Candidate binding");
    await index.appendDispositionRecord({
      ...approved,
      operationId: "unrelated-missing-operation",
      candidate: { workUnit: approved.candidate.workUnit, candidateId: `sha256:${"9".repeat(64)}` },
    });

    await expect(composeLineageReview(root, approvedHead))
      .resolves.toMatchObject({ dispositionIds: [currentApprovedDispositionNode(approved).approvedDisposition.dispositionSet.dispositionSetId] });
  });

  it("ignores malformed disposition residue outside Candidate applicability", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const publisher = new RepositoryGitCommonStatePublisher(gitExec, root);
    const index = new LocalApprovedDispositionRecordStore(publisher);
    const [approved] = await index.listDispositionRecords();
    expect(approved).toBeDefined();
    if (approved === undefined) throw new Error("missing approved dispositions");
    const residueName = `disposition-${canonicalDigest({ operationId: "unrelated-malformed-operation" })
      .slice("sha256:".length)}.json`;
    await publisher.update({ root: "review-gate", namespace: "evidence" }, residueName, () => ({
      kind: "write",
      content: "{\n",
      result: undefined,
    }));

    await expect(composeLineageReview(root, approvedHead))
      .resolves.toMatchObject({ dispositionIds: [currentApprovedDispositionNode(approved).approvedDisposition.dispositionSet.dispositionSetId] });
  });

  it("carries an approved no-fix set into the post-approval settlement plan", async () => {
    const { root } = await settledReviewLineage();
    const source = await reviewToFindings(root);
    const deferred = await approvedSet(root, source, "defer");
    await invoke(root, ["review", "respond", "-"], withReviewReport({ schemaVersion: 1, source, dispositions: deferred }));
    await git(root, ["commit", "--allow-empty", "-m", "submit transition"]);
    const approvedHead = await git(root, ["rev-parse", "HEAD"]);

    const composed = await composeLineageReview(root, approvedHead);

    // The deferred set moves no implementation and therefore does not advance the Candidate lineage.
    // Its durable approval still authorizes one exact-target replay action at checkpoint settlement.
    const lineage = await readCandidate(root);
    if (lineage === null) throw new Error("Expected the Candidate whose responses are being checked");
    expect(candidateReviewResponses(lineage).map(({ dispositionId }) => dispositionId))
      .not.toContain(deferred.dispositionSet.dispositionSetId);
    expect(composed.dispositionIds).toHaveLength(2);
    expect(composed.dispositionIds).toContain(deferred.dispositionSet.dispositionSetId);
    expect(composed.actions.map(({ dispositionId }) => dispositionId))
      .toContain(deferred.dispositionSet.dispositionSetId);

    const production = createIntegrationMergeDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec, workUnit: "example" });
    await expect(inRepository(root, async () => production.executeSettlement({
      settlementPlan: composeCanonicalSettlementPlan(composed.actions),
    } as IntegrationCheckpointCompositionRecord))).resolves.toEqual({
      state: "settled",
      completedActions: 2,
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("replays a no-fix set reviewed at the approved head during checkpoint settlement", async () => {
    const { root } = await settledReviewLineage();
    const source = await reviewToFindings(root);
    const deferred = await approvedSet(root, source, "defer");
    await invoke(root, ["review", "respond", "-"], withReviewReport({ schemaVersion: 1, source, dispositions: deferred }));

    // No fix means no commit or re-attestation of its own. The approved record remains durable input
    // to the post-approval plan, whose replay settles the channel at this exact head.
    const approvedHead = await git(root, ["rev-parse", "HEAD"]);
    const composed = await composeLineageReview(root, approvedHead);

    expect(composed.dispositionIds).toContain(deferred.dispositionSet.dispositionSetId);
    expect(composed.actions.map(({ dispositionId }) => dispositionId))
      .toContain(deferred.dispositionSet.dispositionSetId);

    const production = createIntegrationMergeDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec, workUnit: "example" });
    await expect(inRepository(root, async () => production.executeSettlement({
      settlementPlan: composeCanonicalSettlementPlan(composed.actions),
    } as IntegrationCheckpointCompositionRecord))).resolves.toEqual({
      state: "settled",
      completedActions: 2,
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("scopes fix-bearing responses to the full Candidate span", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");

    // A defer-only approval first: it appends nothing to the Candidate lineage but remains checkpoint input.
    const deferSource = await reviewToFindings(root);
    const deferred = await approvedSet(root, deferSource, "defer");
    await invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source: deferSource,
      dispositions: deferred,
    }));
    const deferredHead = await git(root, ["rev-parse", "HEAD"]);
    // Move off the deferred review's target so the next pass reviews its own revision.
    await git(root, ["commit", "--allow-empty", "-m", "record deferred response"]);

    // Then a fix lands, moving the head the tail span would be measured from.
    const source = await reviewToFindings(root);
    const dispositions = await approvedSet(root, source);
    await invoke(root, ["review", "respond", "-"], withReviewReport({ schemaVersion: 1, source, dispositions }));
    await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "apply approved fix"]);
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
      schemaVersion: 1,
      source,
      dispositions,
      verifiedFix: { applicability: "focused", verificationEvidenceRefs: ["verification://focused-fix"] },
    }))).resolves.toMatchObject({ state: "candidate-advanced" });
    await commitState(root, "record verified response");
    expect((await runArc([
      "attest", "example", "--scope", "full",
      "--verification-evidence-ref", "verification://full-span-convergence", "--json",
    ], root)).exitCode).toBe(0);
    await commitState(root, "convergence verification");
    const approvedHead = await git(root, ["rev-parse", "HEAD"]);
    expect(approvedHead).not.toBe(deferredHead);

    const composed = await composeLineageReview(root, approvedHead);

    expect(composed.dispositionIds).toContain(deferred.dispositionSet.dispositionSetId);
    expect(composed.dispositionIds).toContain(dispositions.dispositionSet.dispositionSetId);
    expect(composed.dispositionIds).toEqual([
      deferred.dispositionSet.dispositionSetId,
      dispositions.dispositionSet.dispositionSetId,
    ]);
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("repeats the settlement pass without appending a second response", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");

    const source = await reviewToFindings(root);
    const dispositions = await approvedSet(root, source);
    await invoke(root, ["review", "respond", "-"], withReviewReport({ schemaVersion: 1, source, dispositions }));
    await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "apply approved fix"]);

    const request = {
      schemaVersion: 1,
      source,
      dispositions,
      verifiedFix: {
        applicability: dispositions.dispositionSet.proposedVerification,
        verificationEvidenceRefs: ["verification://approved-scope-fix"],
      },
    };
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport(request)))
      .resolves.toMatchObject({ state: "candidate-advanced" });
    // The append stages the record the way `attest` stages its own; the review increment commits it
    // before the lane derives another target, since target derivation requires a clean worktree.
    await commitState(root, "record verified response");

    await expect(invoke(root, ["review", "respond", "-"], withReviewReport(request)))
      .resolves.toMatchObject({ state: "candidate-current", nextAction: "continue-review" });
  });
  });
}

const MERGE_METHOD: Extract<MergeMethodResolveResult, { state: "validated" }> = {
  schemaVersion: 1,
  mode: "review-merge-method-resolve",
  repository: "owner/repo",
  stackPosition: "non-delivery",
  state: "validated",
  nextAction: "use-method",
  method: "squash",
  allowedMethods: ["squash"],
  policyFingerprint: `sha256:${"7".repeat(64)}`,
};

/**
 * Drive one work unit to a settled, review-bearing Candidate lineage at a committed head.
 *
 * The convergence attestation is committed rather than left staged: composing the settlement plan
 * derives the current change set, and that derivation requires a clean worktree.
 */
async function settledReviewLineage(): Promise<{ root: string; approvedHead: string }> {
  const root = await fixture();
  expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
  await commitState(root, "verification");

  const source = await reviewToFindings(root);
  const dispositions = await approvedSet(root, source);
  await invoke(root, ["review", "respond", "-"], withReviewReport({ schemaVersion: 1, source, dispositions }));
  await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
  await git(root, ["add", "reviewed.txt"]);
  await git(root, ["commit", "-m", "apply approved fix"]);

  await expect(invoke(root, ["review", "respond", "-"], withReviewReport({
    schemaVersion: 1,
    source,
    dispositions,
    verifiedFix: { applicability: "focused", verificationEvidenceRefs: ["verification://focused-fix"] },
  }))).resolves.toMatchObject({ state: "candidate-advanced" });
  await commitState(root, "record verified response");

  expect((await runArc([
    "attest", "example", "--scope", "full",
    "--verification-evidence-ref", "verification://full-settlement-convergence", "--json",
  ], root)).exitCode).toBe(0);
  await commitState(root, "convergence verification");
  return { root, approvedHead: await git(root, ["rev-parse", "HEAD"]) };
}

/**
 * Run one in-process production call from inside the fixture checkout.
 *
 * The identity the review lanes resolve is read from the process working directory rather than a
 * passed root, which the subprocess verbs satisfy by construction and an in-process call does not.
 */
async function inRepository<T>(root: string, run: () => Promise<T>): Promise<T> {
  const previous = process.cwd();
  process.chdir(root);
  try {
    return await run();
  } finally {
    process.chdir(previous);
  }
}

async function composeLineageReview(
  root: string,
  approvedHead: string,
  approvedBase?: string,
) {
  const base = approvedBase ?? await git(root, ["rev-parse", "main^{commit}"]);
  return createLineageReviewComposer({ ...(await invocation(root)), cwd: root, exec: gitExec })("example", approvedHead, base);
}

/** Persist the composition through the production checkpoint store and return its handle. */
async function persistComposition(root: string, approvedHead: string): Promise<string> {
  const composed = await composeLineageReview(root, approvedHead);
  return inRepository(root, async () => {
    const baseRevision = await git(root, ["rev-parse", "main^{commit}"]);
    const dependencies = createIntegrationCheckpointDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec });
    await dependencies.readCandidate("example", baseRevision);
    const lifecycle = await dependencies.readLifecycle("example");
    const persisted = await dependencies.createHandle({
      workUnit: "example",
      approvedHead,
      candidateTailDiff: {
        fromRevision: approvedHead,
        throughRevision: approvedHead,
        reference: `${approvedHead}..${approvedHead}`,
      },
      requirementSummary: {
        conclusion: "satisfied",
        requirements: [{ id: "candidate-convergence", state: "satisfied", detail: "Converged." }],
      },
      statusSummary: {
        lifecycle,
        changeRequest: {
          repository: "owner/repo",
          pullRequest: 42,
          baseRef: "main",
          headRef: "feat/example",
          headSha: approvedHead,
          state: "open",
        },
        requiredChecks: "green",
      },
      settlementPlan: composeCanonicalSettlementPlan(composed.actions),
      mergeMethod: MERGE_METHOD,
    });
    if (persisted.status !== "created") throw new Error("Candidate moved before checkpoint persistence");
    return persisted.handle;
  });
}

function registerReviewBearingIntegration(it: typeof vitestIt): void {
  describe("review-bearing integration checkpoint and merge", () => {
  it("executes the persisted plan idempotently against the durable review records", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const handle = await persistComposition(root, approvedHead);
    const production = createIntegrationMergeDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec, workUnit: "example" });

    const record = await inRepository(root, async () => production.readCheckpoint("example", handle));
    if (record === null) throw new Error("expected a persisted checkpoint");
    expect(record.settlementPlan.actions).toHaveLength(1);

    await expect(inRepository(root, async () => production.executeSettlement(record)))
      .resolves.toEqual({ state: "settled", completedActions: 1 });
    await expect(inRepository(root, async () => production.executeSettlement(record)))
      .resolves.toEqual({ state: "settled", completedActions: 1 });
  });

  it("fails closed on final drift before any merge", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const handle = await persistComposition(root, approvedHead);
    const production = createIntegrationMergeDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec, workUnit: "example" });
    const checkpoint = await inRepository(root, async () => production.readCheckpoint("example", handle));
    if (checkpoint === null) throw new Error("Expected the persisted checkpoint");
    const target: IntegrationMergeTarget = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: approvedHead,
    };
    const dependencies: IntegrationMergeDependencies = {
      readCheckpoint: production.readCheckpoint.bind(production),
      executeSettlement: production.executeSettlement.bind(production),
      readStatus: async () => ({
        actualHead: approvedHead,
        lifecycleComplete: true,
        lifecycleVersion: checkpoint.lifecycleVersion,
        target,
      }),
      refreshTarget: async () => target,
      readMerged: async () => ({ merged: false, providerMergeId: null }),
      readConfiguredBase: async () => "main",
      releaseLock: async () => ({ state: "released" }),
      holdLock: async () => ({ state: "held" }),
      createLockRequest: async (lockTarget) => ({
        schemaVersion: 1,
        treeRoot: root,
        target: {
          repository: (lockTarget ?? target).repository,
          pullRequest: (lockTarget ?? target).pullRequest,
          headSha: (lockTarget ?? target).headSha,
        },
        vehicle: { kind: "work-unit", slug: SlugSchema.parse("example"), archiveCadence: "with-integration" },
      }),
      observeChecks: async () => ({
        schemaVersion: 1,
        mode: "review-checks-observe",
        repository: target.repository,
        pullRequest: target.pullRequest,
        headSha: target.headSha,
        state: "green",
        nextAction: "complete",
        checks: [],
      }),
      resolveMergeMethod: async () => MERGE_METHOD,
      readFinalPlan: async (finalTarget) => ({
        status: "available",
        target: finalTarget,
        baseOid: "b".repeat(40),
        observation: {
          movement: "overlapping",
          integrationEvidenceComplete: true,
          feasibility: { state: "clean", base: "b".repeat(40), head: finalTarget.headSha },
          admission: {
            state: "mergeable",
            repository: finalTarget.repository,
            changeRequest: finalTarget.pullRequest,
            baseRef: finalTarget.baseRef,
            base: "b".repeat(40),
            head: finalTarget.headSha,
          },
        },
        plan: { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" },
      }),
      mergePinned: () => Promise.reject(new Error("unexpected merge")),
    };

    await expect(inRepository(root, async () => mergeIntegration(
      { schemaVersion: 1, workUnit: "example", checkpointHandle: handle },
      dependencies,
    ))).resolves.toMatchObject({ state: "invalidated", reason: "drift-reconcile" });
  });

  it("fails closed on a substituted checkpoint handle", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    await persistComposition(root, approvedHead);
    const production = createIntegrationMergeDependencies({ ...(await invocation(root)), cwd: root, exec: gitExec, workUnit: "example" });
    const substituted = `checkpoint-v1:${approvedHead}:sha256:${"4".repeat(64)}`;

    await expect(inRepository(root, async () => production.readCheckpoint("example", substituted)))
      .resolves.toBeNull();
    await expect(inRepository(root, async () => mergeIntegration(
      { schemaVersion: 1, workUnit: "example", checkpointHandle: substituted },
      {
        readCheckpoint: production.readCheckpoint.bind(production),
        executeSettlement: () => Promise.reject(new Error("unexpected settlement")),
        readStatus: () => Promise.reject(new Error("unexpected status read")),
        readMerged: () => Promise.reject(new Error("unexpected merged-state read")),
        readConfiguredBase: () => Promise.reject(new Error("unexpected configured-base read")),
        refreshTarget: () => Promise.reject(new Error("unexpected target refresh")),
        releaseLock: () => Promise.reject(new Error("unexpected release")),
        holdLock: async () => ({ state: "held" }),
        createLockRequest: async () => ({
          schemaVersion: 1,
          treeRoot: root,
          target: { repository: "owner/repo", pullRequest: 42, headSha: approvedHead },
          vehicle: { kind: "work-unit", slug: SlugSchema.parse("example"), archiveCadence: "with-integration" },
        }),
        observeChecks: () => Promise.reject(new Error("unexpected checks observation")),
        resolveMergeMethod: () => Promise.reject(new Error("unexpected method resolve")),
        readFinalPlan: () => Promise.reject(new Error("unexpected final plan read")),
        mergePinned: () => Promise.reject(new Error("unexpected merge")),
      },
    ))).resolves.toMatchObject({ state: "invalidated", reason: "checkpoint-missing" });
  });
  });
}

const OBLIGATION = {
  obligation: "required",
  reasons: ["sensitive-change-set"],
  rubricVersion: "standard-review/v1",
  rubricDigest: `sha256:${"d".repeat(64)}`,
  retrigger: "full-final",
  count: 1,
} as const;

/** Record the durable publication boundary a reserved hosted review is carried on. */
async function reserveHostedReview(root: string, approvedHead: string): Promise<void> {
  const record = await readCandidate(root);
  const candidateId = record?.attestation.candidateId;
  const candidateSubjectDigest = record === null
    ? undefined
    : reduceCandidateDurableBaseline(record).target.subject.subjectDigest;
  expect(candidateId).toBeDefined();
  expect(candidateSubjectDigest).toBeDefined();
  await writeBoundary(root, projectPublicationBoundary({
    workUnit: "example",
    branch: "feat/example",
    candidateId,
    candidateSubjectDigest,
    reservation: createStandardReviewReservation({
      candidateId: candidateId ?? "",
      sourceId: "codex-pr",
      repository: "owner/repo",
      headSha: approvedHead,
      obligation: OBLIGATION,
    }),
    changeRequest: { repository: "owner/repo", pullRequest: 42 },
    // The store holds a retained version-one boundary read-only and writes version two, which names its readiness.
    ...(onStore() ? { terminus: null, readinessBinding: null } : {}),
  }, onStore() ? 2 : 1));
}

function registerRoutedReviewObligation(it: typeof vitestIt): void {
  describe("routed review obligation", () => {
  it("keeps a settled-findings verdict outstanding until a complete clean pass", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");
    const approvedHead = await git(root, ["rev-parse", "HEAD"]);
    await reserveHostedReview(root, approvedHead);
    const repositoryId = await reviewRepositoryId(root);
    const reviewTarget = createReviewTarget({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      kind: "change-set",
      repositoryId,
      baseRef: "main",
      diffBaseSha: "0".repeat(40),
      diffBaseTree: "1".repeat(40),
      headSha: approvedHead,
      headTree: "2".repeat(40),
    });
    const requirement = createReviewRequirement({
      target: reviewTarget,
      projection: OBLIGATION,
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "automatic",
    });
    if (requirement === null) throw new Error("missing hosted requirement fixture");
    const finding = {
      findingId: "finding-1",
      sourceOrdinal: 1,
      origin: "review-body" as const,
      reviewId: "review-1",
      fingerprint: "fingerprint-1",
      settlement: "not-applicable" as const,
      severity: "major" as const,
      locus: "src/example.ts:1",
      url: "https://example.test/review-1",
      body: "Review finding.",
    };
    const dispositionSetId = canonicalDigest({ disposition: 1 });
    const settledTerminal = hostedTerminal({
      repositoryId,
      hostedTarget: { repository: "owner/repo", pullRequest: 42, headSha: approvedHead },
      reviewTarget,
      requirement,
      outcome: "findings",
      findings: [finding],
    });
    const operationStore = await reviewOperations(root);
    const operationId = laneProgressOperationId({
      lane: "standard",
      repositoryId,
      headSha: approvedHead,
      lineage: settledTerminal.hosted.admission.lineage,
    });
    await publishHostedTerminalProgressFixture(operationStore, {
      operationId,
      repositoryId,
      lineage: settledTerminal.hosted.admission.lineage,
      logicalPass: 1,
      changeRequestId: "pull/42",
      headSha: approvedHead,
      sourceId: "codex-pr",
      outcome: "findings",
      terminal: settledTerminal,
      now: "2026-08-16T12:00:00Z",
    });
    await bindHostedAttemptDisposition(operationStore, {
      operationId,
      attemptId: settledTerminal.attemptId,
      dispositionSetId,
      findingDispositions: [{
        findingId: finding.findingId,
        disposition: "defer",
        channelAction: "record-only",
      }],
      now: "2026-08-16T12:01:00Z",
    });

    await expect(readRoutedObligation(root, gitExec, {
      repository: "owner/repo",
      headRef: "feat/example",
      headSha: approvedHead,
    }, 42)).resolves.toMatchObject({
      state: "review-required",
      detail: expect.stringContaining("not produced a settled review"),
    });
  });

  it("leaves review required while the reserved source has returned no verdict", async () => {
    const root = await fixture();
    expect((await runArc(["attest", "example", "--json"], root)).exitCode).toBe(0);
    await commitState(root, "verification");
    const approvedHead = await git(root, ["rev-parse", "HEAD"]);
    await reserveHostedReview(root, approvedHead);

    await expect(readRoutedObligation(root, gitExec, {
      repository: "owner/repo",
      headRef: "feat/example",
      headSha: approvedHead,
    }, 42)).resolves.toMatchObject({
      state: "review-required",
      detail: expect.stringContaining("not produced a settled review"),
    });
  });

  it("requires the reserved source before a moved-head Candidate selection", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const repositoryId = await reviewRepositoryId(root);
    const reviewTarget = await deriveLocalReviewTarget({
      cwd: root,
      exec: gitExec,
      baseRef: "main",
      repositoryId,
    });
    const requirement = createReviewRequirement({
      target: reviewTarget,
      projection: OBLIGATION,
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "automatic",
    });
    if (requirement === null) throw new Error("missing hosted requirement fixture");
    await recordHostedPass(root, {
      repositoryId,
      hostedTarget: { repository: "owner/repo", pullRequest: 42, headSha: approvedHead },
      reviewTarget,
      requirement,
      outcome: "clean",
      now: "2026-08-28T12:00:00Z",
    });

    await git(root, ["switch", "main"]);
    await writeFile(join(root, "base-move.txt"), "unrelated base movement\n", "utf8");
    await git(root, ["add", "base-move.txt"]);
    await git(root, ["commit", "-m", "move base"]);
    await git(root, ["switch", "feat/example"]);
    await git(root, ["merge", "--no-ff", "main", "-m", "merge base"]);
    await writeFile(join(root, "reviewed.txt"), "reviewed change, fixed, then changed again\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "add residual"]);
    const rerooted = await runArc(["attest", "example", "--new-root", "--json"], root);
    expect(rerooted.exitCode, rerooted.stderr || rerooted.stdout).toBe(0);
    await commitState(root, "record moved candidate");
    const currentHead = await git(root, ["rev-parse", "HEAD"]);
    await reserveHostedReview(root, currentHead);
    const versionedCandidate = await readCandidateVersioned(root);
    if (versionedCandidate.record === null || versionedCandidate.version === null) {
      throw new Error("missing current Candidate fixture");
    }
    const candidateBaseRevision = versionedCandidate.record.attestation.baseRevision;

    const routed = await readRoutedObligation(root, gitExec, {
      repository: "owner/repo",
      headRef: "feat/example",
      headSha: currentHead,
    }, 42, undefined, undefined, undefined, {
      readRequest: async (repository, binding) => ({
        status: "observed",
        request: {
          binding,
          repository,
          headRepository: repository,
          headRef: "feat/example",
          headSha: currentHead,
          baseRef: candidateBaseRevision,
          state: "open",
          draft: false,
        },
      }),
    });
    expect(routed, JSON.stringify(routed)).toMatchObject({
      state: "review-required",
      detail: expect.stringContaining("reserved standard-review source order"),
    });
    expect(routed).not.toHaveProperty("selectionAction");
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("offers singleton Candidate selection for a prior hosted review with a changed contribution", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    const versionedCandidate = await readCandidateVersioned(root);
    const candidate = versionedCandidate.record;
    if (candidate === null || versionedCandidate.version === null) {
      throw new Error("missing current Candidate fixture");
    }
    const priorHead = candidateReviewResponses(candidate)[0]?.oldTarget.revision;
    if (priorHead === undefined) throw new Error("missing earlier Candidate review target");
    const repositoryId = await reviewRepositoryId(root);
    const priorBase = await git(root, ["merge-base", "main", priorHead]);
    const reviewTarget = createReviewTarget({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      kind: "change-set",
      repositoryId,
      baseRef: "main",
      diffBaseSha: priorBase,
      diffBaseTree: await git(root, ["rev-parse", `${priorBase}^{tree}`]),
      headSha: priorHead,
      headTree: await git(root, ["rev-parse", `${priorHead}^{tree}`]),
    });
    const requirement = createReviewRequirement({
      target: reviewTarget,
      projection: OBLIGATION,
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "automatic",
    });
    if (requirement === null) throw new Error("missing hosted requirement fixture");
    const lineage = { kind: "candidate" as const, candidateId: candidate.attestation.candidateId };
    await recordHostedPass(root, {
      repositoryId,
      hostedTarget: { repository: "owner/repo", pullRequest: 42, headSha: priorHead },
      reviewTarget,
      requirement,
      lineage,
      outcome: "clean",
      now: "2026-08-28T12:00:00Z",
    });
    await reserveHostedReview(root, approvedHead);
    const routed = await readRoutedObligation(root, gitExec, {
      repository: "owner/repo",
      headRef: "feat/example",
      headSha: approvedHead,
    }, 42, undefined, undefined, undefined, {
      readRequest: async (repository, binding) => ({
        status: "observed",
        request: {
          binding,
          repository,
          headRepository: repository,
          headRef: "feat/example",
          headSha: approvedHead,
          baseRef: "main",
          state: "open",
          draft: false,
        },
      }),
    });
    expect(routed, JSON.stringify(routed)).toMatchObject({
      state: "review-required",
      scope: "singleton",
      selectionAction: {
        kind: "review-applicability-selection",
        workUnitId: "example",
        expectedRecordVersion: versionedCandidate.version,
        candidateId: candidate.attestation.candidateId,
        choices: ["covered", "review-required"],
        projection: {
          state: "decision-required",
          paths: expect.arrayContaining(["reviewed.txt"]),
        },
      },
    });
  }, SUBPROCESS_HEAVY_TIMEOUT);

  it("reports a work unit with no recorded publication boundary as blocked", async () => {
    const { root, approvedHead } = await settledReviewLineage();
    if (onStore()) await removeStoreRecord(root, IDENTITY, recordReferences["review/integration-boundary"](EXAMPLE));
    else await rm(join(root, resolveSubmissionBoundaryPath("example")));

    await expect(readRoutedObligation(root, gitExec, {
      repository: "owner/repo",
      headRef: "feat/example",
      headSha: approvedHead,
    }, 42)).resolves.toMatchObject({ state: "blocked" });
  });
  });
}

/**
 * Cases whose subject is a tracked-file mechanic the store removes, so they run under the in-repo override: ROADMAP
 * regeneration and archive relocation move tracked artifacts the store keeps as records; two live tracked artifacts
 * cannot collide where none is tracked; the store commits no operational state; its review facts are create-only
 * records admitted against their exact immutable producer, so no planted, deleted, or corrupted residue exists there,
 * nor a hosted disposition binding without the approved response it binds; and delivery is paused on the store, whose
 * plan resolution refuses a base that holds no transition records.
 */
const IN_REPO_SUBJECTS: ReadonlySet<string> = new Set([
  "retains author judgment when resuming a verified Candidate fix",
  "preserves unstaged completed Candidate edits when another work unit owns the checkout",
  "keeps a settled-findings verdict outstanding until a complete clean pass",
  "advances the root Candidate after a private delivery-member frontline fix",
  "keeps bound delivery-member frontline authority on the bound route",
  "keeps one marker-owned work-unit locus through correction, review, verification, and integration entry",
  "keeps lifecycle-regenerated project state outside Candidate currentness",
  "keeps a Candidate current across the archive relocation a with-integration ship performs",
  "keeps an edited relocated work-unit artifact evidence-neutral",
  "keeps an open-ended work-unit companion current across archive relocation",
  "refuses two live artifacts that collapse onto one canonical Candidate key",
  "converges when an operational-only commit precedes the re-attestation",
  "refuses a Candidate-bound disposition whose local review source disappeared",
  "refuses a Candidate-named disposition whose record is malformed",
  "ignores unrelated disposition residue whose source is unavailable",
  "ignores malformed disposition residue outside Candidate applicability",
]);

/** Register Candidate-lineage scenarios at the cheapest faithful boundary. */
export function registerCandidateLineageSuite(mode: CandidateLineageSuiteMode, partition?: CandidateLineagePartition): void {
  suiteMode = mode;
  const it = ((
    name: string,
    handler: () => void | Promise<void>,
    timeout?: number,
  ) => {
    const selected = selectsCandidateLineageCase(mode, name, partition);
    if (selected) vitestIt(name, IN_REPO_SUBJECTS.has(name) ? async () => withInRepoStore(async () => handler()) : handler,
      timeout);
  }) as typeof vitestIt;
  registerReviewFixCandidateLineage(it);
  registerReviewBearingIntegration(it);
  registerRoutedReviewObligation(it);
}
