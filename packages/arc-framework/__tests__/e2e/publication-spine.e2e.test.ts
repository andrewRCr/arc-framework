import { launchSizing } from "../helpers/review-protocol.js";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
/** Real-CLI coverage for publication readiness, ordering recovery, and submission. */

import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { afterAll, afterEach, describe, expect, it, onTestFinished } from "vitest";

import {
  cleanupTempDir,
  createTempRepo,
  git,
  runArc,
  runArcWithStdin,
} from "./helpers.js";
import { readResult } from "../helpers/review-closure-e2e.js";
import { attachOriginWithoutPr } from "./origin-without-pr.js";
import { advanceBase, movementPaths } from "../helpers/base-advance.js";
import { createStandardReviewReservation } from
  "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import {
  CandidateManagedRecordV1Schema,
  createCandidateReviewResponseEvidence,
  parseCandidateManagedRecord,
  serializeCandidateManagedRecord,
} from "../../src/lib/work-unit/candidate-attestation.js";
import { collectCandidateSubjectTarget } from "../helpers/candidate-subject.js";
import {
  projectCandidateDeltaVerification,
  recordCandidateVerifiedResponse,
} from "../../src/scripts/review-gate/policy/pre-publication-procedure.js";
import { encodePrePublicationReplayV2 } from "../../src/scripts/review-gate/policy/pre-publication-replay.js";
import { responsePolicyRequest, reviewInFlight } from "../fixtures/review-response-policy.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { seedReviewBaseRemote } from "../helpers/review-base-remote.js";
import { useInRepoStoreForEach, withInRepoStore } from "../helpers/in-repo-store-override.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";
import { seedCriteriaWalk } from "../helpers/store/review-launch.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { canonicalDigest, canonicalize } from "../../src/lib/kernel/canonical/canonical-json.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { parseMetaRecord } from "../../src/lib/active/meta-reader.js";

import { copyPreparedRepository, prepareRepositoryTemplate, type PreparedRepositoryTemplate } from "../helpers/prepared-repository.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { timeLimit } from "../helpers/time-limit.js";

const execFileAsync = promisify(execFile);

/**
 * Origin coordinates that parse as `owner/repo` but reach no host.
 *
 * The change-request resolver needs the repository name; `.invalid` is reserved by RFC 2606, so the
 * ref probe fails at name resolution rather than over the network. The resolver classifies the
 * unreachable host as no open change request — the pre-publication state under test.
 */
const OFFLINE_ORIGIN = "https://arc-fixture.invalid/arc-framework/example.git";
const OFFLINE_ENV = { GIT_TERMINAL_PROMPT: "0" };

const META_FIELDS = {
  owner: "test-user", branch: "feat/example", workClass: "Light", priority: "P2",
  taskList: "tasks-example.md", lastCompleted: "verification", nextAction: "verification complete",
} as const;
const META = makeMetaFixture("example", META_FIELDS);
const TASKS = "# Task List: Example\n\n## **Phase 1:** Verification\n\n### `[x]` **1.1 Verification**\n";

/** The store a case runs on: the in-repo store keeps work-unit state as tracked files a case commits, the store as
 * records its verbs write with no commit to make. */
interface Arm { readonly arm: string; readonly store: boolean }
const ARMS: readonly Arm[] = [{ arm: "the in-repo store", store: false }, { arm: "the store", store: true }];
const IDENTITY = SlugSchema.parse("test-user");
const EXAMPLE = OwnerIdentitySchema.parse({ type: "work-item", name: "example" });
const BOUNDARY_PATH = join(".arc", "system", ".internal", "candidates", "example.boundary.json");

async function expectStagedBoundary(repository: string): Promise<void> {
  const staged = await git(repository, ["diff", "--cached", "--name-only"]);
  expect(staged.split("\n")).toContain(BOUNDARY_PATH.replaceAll("\\", "/"));
}

/** Hold `example`'s meta on the checked-out branch: a file for the in-repo store, which takes the task list as a file
 * of its own, and a record bound to this checkout, its task list beside it, on the store. */
async function holdExample(repository: string, store: boolean, withReviewDesign = false): Promise<void> {
  if (!store) {
    await mkdir(join(repository, ".arc", "active"), { recursive: true });
    await writeFile(join(repository, ".arc", "active", "meta-example.md"), META);
    return;
  }
  await seedWorkUnit(repository, "example", { identity: "test-user", branch: "feat/example", bind: repository,
    meta: withReviewDesign ? { ...META_FIELDS, design: ["spec-example.md"] } : META_FIELDS,
    taskList: withReviewDesign ? TASKS + "\n## Success Criteria\n\n- [x] The work unit has an implementation.\n" : TASKS,
    ...(withReviewDesign ? { records: [{ kind: "work-item/spec", content: "# Example\n" }] } : {}) });
  await writeFile(join(repository, ".git", "info", "exclude"), ".arc/system/.internal/worktree-marker.json\n", { flag: "a" });
}

/** Commit the state a verb staged, which only the in-repo store keeps as tracked files. */
async function commitState(repository: string, store: boolean, message: string): Promise<void> {
  if (!store) await git(repository, ["commit", "-m", message]);
}

/** Read `example`'s publication boundary where its store keeps it. */
async function readBoundary(repository: string, store: boolean): Promise<Record<string, unknown>> {
  return JSON.parse(store
    ? (await readStoreRecord(repository, IDENTITY, recordReferences["review/integration-boundary"](EXAMPLE))).content
    : await readFile(join(repository, BOUNDARY_PATH), "utf8")) as Record<string, unknown>;
}

/** Replace `example`'s publication boundary where its store keeps it, staging the in-repo store's file. */
async function writeBoundary(repository: string, store: boolean, boundary: Record<string, unknown>): Promise<void> {
  if (!store) {
    await writeFile(join(repository, BOUNDARY_PATH), `${JSON.stringify(boundary, null, 2)}\n`);
    await git(repository, ["add", BOUNDARY_PATH]);
    return;
  }
  const reference = recordReferences["review/integration-boundary"](EXAMPLE);
  const { version } = await readStoreRecord(repository, IDENTITY, reference);
  await seedStore(repository, IDENTITY, [{ reference, content: canonicalize(boundary), expected: version }]);
}

/** Read `example`'s meta fields where its store keeps them. */
async function readMetaFields(repository: string, store: boolean): Promise<unknown> {
  return store
    ? (await readStoreRecord(repository, IDENTITY, recordReferences["work-item/meta"](EXAMPLE))).fields
    : { ...parseMetaRecord(await readFile(join(repository, ".arc", "active", "meta-example.md"), "utf8")) };
}

/** Stage one verified Active work unit on its own branch, ready to propose; the store needs the project `arc init`
 * mints before it holds one. */
async function createAttestableRepo(store = false): Promise<string> {
  const repository = await createTempRepo();
  if (store) {
    const initialized = await runArc(["init", "--yes", "--name", "example"], repository);
    expect(initialized.exitCode, JSON.stringify(initialized)).toBe(0);
    const configPath = join(repository, ".arc", "system", "arc-config.yml");
    const config = await readFile(configPath, "utf8");
    await writeFile(configPath, config.replace(/^review\.standard_sources:.*$/mu, "review.standard_sources: []")
      .replace("storage.track_design_docs: specs", "storage.track_design_docs: none"));
  } else {
    await mkdir(join(repository, ".arc", "system"), { recursive: true });
    await writeFile(join(repository, ".arc", "system", "arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
    await writeFile(join(repository, ".gitignore"), ".arc/user/\n");
  }
  await writeFile(join(repository, "README.md"), "# Fixture\n");
  await git(repository, ["add", "-A"]);
  await git(repository, ["commit", "-m", "base"]);
  await seedReviewBaseRemote(repository);
  await git(repository, ["remote", "add", "origin", OFFLINE_ORIGIN]);
  await git(repository, ["checkout", "-b", "feat/example"]);
  await holdExample(repository, store, store);
  await mkdir(join(repository, "src"), { recursive: true });
  await writeFile(join(repository, "src", "example.ts"), "export const example = true;\n");
  await git(repository, ["add", "-A"]);
  await git(repository, ["commit", "-m", "implementation"]);
  if (!store) {
    await writeFile(join(repository, ".arc", "active", "tasks-example.md"), TASKS);
    await git(repository, ["add", ".arc/active/tasks-example.md"]);
  }
  if (store) await seedCriteriaWalk(repository,
    (await readStoreRecord(repository, IDENTITY, recordReferences["work-item/meta"](EXAMPLE))).reference.owner);
  return repository;
}

/** Install the full project surface required by the public local-review carrier. */
async function createAtCapPublicationRepo(store = false): Promise<string> {
  const repository = await createTempRepo("arc-publication-cap-");
  const initialized = await runArc(["init", "--yes", "--name", "example"], repository);
  expect(initialized.exitCode, JSON.stringify(initialized)).toBe(0);
  if (store) {
    const configPath = join(repository, ".arc", "system", "arc-config.yml");
    const config = await readFile(configPath, "utf8");
    await writeFile(configPath, config.replace("storage.track_design_docs: specs", "storage.track_design_docs: none"));
  }
  await git(repository, ["add", ".arc", ".gitignore", ".ignore"]);
  await git(repository, ["commit", "-m", "install ARC"]);
  await seedReviewBaseRemote(repository);
  await git(repository, ["switch", "-c", "feat/example"]);
  await holdExample(repository, store, store);
  if (!store) await writeFile(join(repository, ".arc", "active", "tasks-example.md"), TASKS);
  await mkdir(join(repository, "src"), { recursive: true });
  await writeFile(join(repository, "src", "example.ts"), "export const example = true;\n");
  await git(repository, ["add", "-A"]);
  await git(repository, ["commit", "-m", "implementation"]);
  return repository;
}

interface ReviewEnvelope {
  state: string;
  nextAction: string;
  payload: Record<string, unknown>;
}

interface LocalReviewPayload {
  operationId: string;
  /** The store's reference to the prepared operation, which its continuations resubmit; the in-repo store emits none. */
  operationRef?: string;
  target: { targetId: string; headSha: string; headTree: string };
  request: { evaluatorIdentity: string };
  reviewerPayload: {
    sourceDigest: string;
    guidanceDigest: string;
    guidance: { rubricVersion: string; rubricDigest: string };
    correctionScope?: {
      predecessorProducerId: string;
      predecessorHeadSha: string;
      basisHeadSha: string;
      headSha: string;
      requiredFindings: readonly { producerId: string; findingId: string; locus: string }[];
    };
    reviewerInstructions?: string;
  };
}

interface FindingsReductionPayload {
  responseSource: { kind: "attested-local"; receiptRef: string };
}

/** The prepared operation a local review's continuations name, with the store's reference when it emitted one. */
function preparedOperation(prepared: LocalReviewPayload): { operationId: string; operationRef?: string } {
  return { operationId: prepared.operationId,
    ...(prepared.operationRef === undefined ? {} : { operationRef: prepared.operationRef }) };
}

async function invokeReview(
  root: string,
  argv: string[],
  input: unknown,
  env?: Record<string, string>,
): Promise<ReviewEnvelope> {
  const result = await runArcWithStdin(argv, root, `${JSON.stringify(input)}\n`, { env });
  expect(result.exitCode, JSON.stringify(result)).toBe(0);
  return JSON.parse(result.stdout) as ReviewEnvelope;
}

function localPrepareRequest() {
  return {
    schemaVersion: 1,
    evaluatorIdentity: "reviewer-1",
    routingFacts: {
      contentKind: "code-bearing",
      reviewRisk: "routine",
      changeDeterminacy: "ordinary",
      ownership: "self",
      surfaceAuthority: "ordinary",
    },
  };
}

async function sizedLocalLaunch(root: string, store: boolean) {
  if (!store) return {};
  const [headSha, diffBaseSha] = await Promise.all([
    git(root, ["rev-parse", "HEAD"]), git(root, ["merge-base", "main", "HEAD"]),
  ]);
  const sizing = await invokeReview(root, ["review", "changeset", "resolve", "-"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main",
      diffBaseSha: diffBaseSha.trim(), headSha: headSha.trim() } });
  return { launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", criteriaReaderUnavailable: true,
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/example.ts", deviation: null }] } };
}

async function prepareLocalReview(root: string, store: boolean): Promise<LocalReviewPayload> {
  const request = { ...localPrepareRequest(), ...await sizedLocalLaunch(root, store) };
  let preparation = await invokeReview(root, ["review", "local", "prepare", "-", "--json"], request);
  if (preparation.state === "coverage-required") {
    const action = preparation.payload.coverageSelectionAction as {
      choices: readonly { requestedCoverage: "incremental" | "complete" }[];
    };
    const complete = action.choices.find(({ requestedCoverage }) => requestedCoverage === "complete");
    if (complete === undefined) throw new Error("local coverage recovery offered no complete choice");
    preparation = await invokeReview(root, ["review", "local", "prepare", "-", "--json"], {
      ...request,
      coverageAdmission: complete,
    });
  }
  expect(preparation).toMatchObject({ state: "ready", nextAction: "launch-review" });
  return preparation.payload as unknown as LocalReviewPayload;
}

async function completeLocalReview(
  root: string,
  result: "clean" | "findings",
  reviewRunId: string,
  store: boolean,
): Promise<ReviewEnvelope> {
  const prepared = await prepareLocalReview(root, store);
  await invokeReview(root, ["review", "local", "attest", "-", "--json"], {
    schemaVersion: 1,
    ...preparedOperation(prepared),
    result: {
      status: "complete",
      disclosure: evaluatorDisclosure(),
      result,
      targetId: prepared.target.targetId,
      headSha: prepared.target.headSha,
      headTree: prepared.target.headTree,
      rubricVersion: prepared.reviewerPayload.guidance.rubricVersion,
      rubricDigest: prepared.reviewerPayload.guidance.rubricDigest,
      sourceDigest: prepared.reviewerPayload.sourceDigest,
      guidanceDigest: prepared.reviewerPayload.guidanceDigest,
      evaluatorIdentity: prepared.request.evaluatorIdentity,
      reviewRunId,
      applicabilityId: null,
      findings: result === "findings"
        ? [{
            findingId: "finding-1",
            severity: "major",
            locus: "src/example.ts:1",
            evidenceUrlOrId: "review:finding-1",
          }]
        : [],
    },
  });
  return invokeReview(root, ["review", "reduce", "-", "--json"], { schemaVersion: 1, ...preparedOperation(prepared) });
}

async function approveFix(
  root: string,
  source: FindingsReductionPayload["responseSource"],
  singleton = false,
) {
  const proposed = await invokeReview(root, ["review", "respond", "-", "--json"], withReviewReport({
    schemaVersion: 1,
    source,
    proposal: {
      ...(singleton ? {} : { proposedVerification: "focused" }),
      severityGatingPolicy: { minorGating: "record-only" },
      findings: [{
        findingId: "finding-1",
        sourceVerification: "verified",
        verificationRefs: ["source:src/example.ts:1"],
        verifiedSeverity: "major",
        disposition: "fix",
        title: "Finding title",
        issue: "The reviewer's claim.",
        rationale: "The reviewed source supports applying this fix.",
        recommendation: "Apply the fix.",
        openQuestions: [],
      }],
    },
  }));
  expect(proposed).toMatchObject({ state: "awaiting-approval", nextAction: "obtain-approval" });
  const proposal = proposed.payload.proposal as {
    state: "proposed";
    dispositionSet: { targetId: string; dispositionSetId: string };
  };
  return {
    ...proposal,
    state: "approved" as const,
    approval: {
      schemaVersion: 2 as const,
      semanticsVersion: "review-gate/v2" as const,
      targetId: proposal.dispositionSet.targetId,
      dispositionSetId: proposal.dispositionSet.dispositionSetId,
      approvedBy: "test-user",
      approvedAt: "2026-09-10T12:00:00Z",
    },
  };
}

async function reviewAccounting(root: string, store = false): Promise<{
  completedPasses: number;
  evaluatorInvocations: number;
}> {
  const workItem = store
    ? (await readStoreRecord(root, IDENTITY, recordReferences["work-item/meta"](EXAMPLE))).reference.owner : undefined;
  const snapshot = await reviewInFlight(root, workItem).readOperationSnapshot();
  expect(snapshot.status).toBe("complete");
  if (snapshot.status !== "complete") throw new Error("review operation snapshot unavailable");
  const standardProgress = snapshot.records.filter(({ state }) => (
    state.kind === "lane-progress" && state.lane === "standard"
  ));
  return {
    completedPasses: standardProgress.reduce((total, { state }) => (
      state.kind === "lane-progress" ? total + state.completedPasses : total
    ), 0),
    // The store keeps a reduced local review as its lane's attempt rather than as an operation of its own.
    evaluatorInvocations: store
      ? standardProgress.flatMap(({ state }) => state.kind === "lane-progress"
        ? state.attempts.filter((attempt) => attempt.local !== undefined) : []).length
      : snapshot.records.filter(({ state }) => state.kind === "local-review").length,
  };
}

async function writeNonDefaultPrePublicationJudgments(root: string): Promise<{
  changeSetPath: string;
  lanesPath: string;
}> {
  const changeSetPath = join(root, ".git", "prepublication-change-set.json");
  const lanesPath = join(root, ".git", "prepublication-lanes.json");
  await writeFile(changeSetPath, JSON.stringify({
    changeSetState: "known",
    contentKind: "code-bearing",
    reviewRisk: "routine",
    changeDeterminacy: "ordinary",
    ownership: "self",
    surfaceAuthority: "ordinary",
  }));
  await writeFile(lanesPath, JSON.stringify({
    standard: { scopeMode: "whole-target" },
  }));
  return { changeSetPath, lanesPath };
}

it("takes an accepted singleton code fix from the performed response", async () => {
  const root = await createAtCapPublicationRepo(true);
  onTestFinished(() => cleanupTempDir(root));
  const findings = await completeLocalReview(root, "findings", "run-stop-fix", true);
  expect(findings).toMatchObject({ state: "findings" });
  const source = (findings.payload as unknown as FindingsReductionPayload).responseSource;
  const dispositions = await approveFix(root, source, true);
  const { dispositionSetId } = dispositions.dispositionSet;
  const policyRequest = await responsePolicyRequest(root, source);
  const response = { schemaVersion: 1, source, dispositions, policyRequest };
  expect(await invokeReview(root, ["review", "respond", "-", "--json"], withReviewReport(response))).toMatchObject({ state: "ready-to-fix" });
  const command = ["review", "stop", "-", "--json"];
  const offered = await invokeReview(root, command, { schemaVersion: 1, action: "offer", terms: {
    fixes: [{ kind: "code", dispositionSetId, findingIds: ["finding-1"] }], withdrawals: [],
  } });
  const request = { schemaVersion: 1, action: "accept", offerReference: offered.payload.offerReference, judgment: {
    mode: "owner-accepted", reason: "Take the reviewed repair.", covers: "The follow-up code read and criteria.",
  } };
  expect(await invokeReview(root, command, request)).toMatchObject({ state: "owner-accepted", payload: {
    decision: { choice: { unconfirmedCriteria: [{ locus: "Success Criteria > 1" }] } },
  } });
  await writeFile(join(root, "src", "example.ts"), "export const example = 'fixed';\n");
  await git(root, ["add", "src/example.ts"]);
  await git(root, ["commit", "-m", "Apply the approved fix"]);
  const fixedHead = await git(root, ["rev-parse", "HEAD"]);
  const checked = await runArc(["check", "new-head", "--from", policyRequest.target.headSha, "--json"], root);
  expect(checked.exitCode, checked.stdout + checked.stderr).toBe(0);
  expect(await invokeReview(root, ["review", "respond", "-", "--json"], withReviewReport({ ...response,
    verifiedFix: { checkResult: JSON.parse(checked.stdout) },
  }))).toMatchObject({ state: "singleton-advanced" });
  expect.soft(await invokeReview(root, command, request)).toMatchObject({ payload: { startingPoint: { headSha: fixedHead } } });
  const { scopeSelection, ...routing } = policyRequest;
  void scopeSelection;
  const resolved = await invokeReview(root, ["review", "resolve", "-", "--json"], {
    ...routing, target: { ...routing.target, headSha: fixedHead }, completedPasses: 0, attempts: [],
  });
  expect(resolved).toMatchObject({ state: "owner-accepted", closure: { blockers: [],
    skippedCodeFixReads: [{ dispositionSetId, headSha: fixedHead, reason: "owner-accepted" }] } });
}, timeLimit("derived147790ms"));

async function reachAtCapConvergence(root: string, store: boolean): Promise<{
  candidateId: string;
  candidateSubjectDigest: string;
  reviewedHead: string;
  continuationCommand: string;
}> {
  const proposed = await runArc(["attest", "example", "--json"], root);
  expect(proposed.exitCode, JSON.stringify(proposed)).toBe(0);
  await commitState(root, store, "verification");

  const findings = await completeLocalReview(root, "findings", "run-material-pass-1", store);
  expect(findings).toMatchObject({ state: "findings", nextAction: "respond" });
  const source = (findings.payload as unknown as FindingsReductionPayload).responseSource;
  const dispositions = await approveFix(root, source);
  const policyRequest = await responsePolicyRequest(root, source);
  await expect(invokeReview(root, ["review", "respond", "-", "--json"], withReviewReport({
    schemaVersion: 1,
    source,
    policyRequest,
    dispositions,
  }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });

  await writeFile(join(root, "src", "example.ts"), "export const example = 'fixed';\n");
  await git(root, ["add", "src/example.ts"]);
  await git(root, ["commit", "-m", "apply approved fix"]);
  await expect(invokeReview(root, ["review", "respond", "-", "--json"], withReviewReport({
    schemaVersion: 1,
    source,
    policyRequest,
    dispositions,
    verifiedFix: {
      applicability: "focused",
      verificationEvidenceRefs: ["verification://focused-fix"],
    },
  }))).resolves.toMatchObject({ state: "candidate-advanced", nextAction: "continue-review" });
  await commitState(root, store, "record verified response");

  const clean = await completeLocalReview(root, "clean", "run-clean-pass-2", store);
  expect(clean).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  await git(root, ["remote", "add", "origin", OFFLINE_ORIGIN]);
  const judgments = await writeNonDefaultPrePublicationJudgments(root);
  const reviewed = await resumeLegacyPublication([
    "review", "pre-publication", "example",
    "--self-review", "settled",
    "--change-set", judgments.changeSetPath,
    "--lanes", judgments.lanesPath, "--json",
  ], root, { env: OFFLINE_ENV }, store);
  expect(reviewed.exitCode, JSON.stringify(reviewed)).toBe(0);
  const envelope = JSON.parse(reviewed.stdout) as {
    candidateId: string;
    candidateSubjectDigest: string;
    locus: string;
    nextAction: {
      kind: string;
      postAttestContinuation: {
        reviewedHead: string;
        nextAction: { command: string };
        projectionDisposition?: string;
      };
    };
  };
  expect(envelope).toMatchObject({
    locus: "candidate-convergence-verification-pending",
    nextAction: {
      kind: "run-convergence-verification",
      postAttestContinuation: {
        // Only the in-repo store stages a projection that publication must keep.
        ...(store ? {} : { projectionDisposition: "keep-staged-until-publication" }),
        nextAction: {
          command: expect.stringMatching(
            /^arc review pre-publication example --resume [A-Za-z0-9_-]+$/u,
          ),
        },
      },
    },
  });
  if (store) expect(envelope.nextAction.postAttestContinuation).not.toHaveProperty("projectionDisposition");
  const continuationArgv = envelope.nextAction.postAttestContinuation.nextAction.command.split(" ");
  expect(JSON.parse(Buffer.from(continuationArgv[5] ?? "", "base64url").toString("utf8"))).toEqual({
    candidateId: envelope.candidateId,
    candidateSubjectDigest: envelope.candidateSubjectDigest,
    selfReview: "settled",
    changeSet: {
      changeSetState: "known",
      contentKind: "code-bearing",
      reviewRisk: "routine",
      changeDeterminacy: "ordinary",
      ownership: "self",
      surfaceAuthority: "ordinary",
    },
    lanes: {
      standard: { scopeMode: "whole-target" },
    },
  });
  return {
    candidateId: envelope.candidateId,
    candidateSubjectDigest: envelope.candidateSubjectDigest,
    reviewedHead: envelope.nextAction.postAttestContinuation.reviewedHead,
    continuationCommand: envelope.nextAction.postAttestContinuation.nextAction.command,
  };
}

async function resumeLegacyPublication(argv: string[], root: string, options: Parameters<typeof runArc>[2], store: boolean) {
  if (!store || argv.includes("--resume")) return runArc(argv, root, options);
  const boundary = await readBoundary(root, true);
  const pathFor = (flag: string) => {
    const index = argv.indexOf(flag);
    return index < 0 ? undefined : argv[index + 1];
  };
  const facts = pathFor("--change-set"), lanes = pathFor("--lanes"), selfReview = pathFor("--self-review");
  const token = encodePrePublicationReplayV2({ candidateId: boundary.candidateId,
    candidateSubjectDigest: boundary.candidateSubjectDigest,
    ...(selfReview === undefined ? {} : { selfReview }),
    ...(facts === undefined ? {} : { changeSet: JSON.parse(await readFile(facts, "utf8")) }),
    ...(lanes === undefined ? {} : { lanes: JSON.parse(await readFile(lanes, "utf8")) }),
  });
  return runArc(withResultJson([...argv.slice(0, 3), "--resume", token]), root, options);
}

async function runReturnedCommand(
  root: string,
  command: string,
): Promise<Awaited<ReturnType<typeof runArc>>> {
  const argv = command.split(" ");
  expect(argv.shift()).toBe("arc");
  return runArc(withResultJson(argv), root, { env: OFFLINE_ENV });
}

/**
 * Give one fixture copy a base it can actually move, without touching the coordinate its cases depend on.
 *
 * The rewrite maps the unreachable origin URL onto a local bare repository, so `origin` still reports the name
 * the change-request resolver parses while Git reaches a real target. It is installed per probe rather than in
 * the builder: every case above is written against an origin that resolves to no host, and a rewrite there would
 * change that state for all of them.
 */
async function attachLiveBase(repository: string): Promise<string> {
  const remote = join(repository, ".arc-fixture", "origin.git");
  await mkdir(join(repository, ".arc-fixture"), { recursive: true });
  await writeFile(join(repository, ".git", "info", "exclude"), ".arc-fixture/\n", { flag: "a" });
  await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
  await git(repository, ["config", `url.${remote}.insteadOf`, OFFLINE_ORIGIN]);
  await git(repository, ["push", "origin", "main"]);
  return remote;
}

/** Settle the Candidate at its pre-publication boundary, the point the submit window opens from. */
async function settleForPublication(repository: string, store: boolean) {
  if (!store) expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
  const reviewed = await runArc(["review", "pre-publication", "example", "--self-review", "settled", "--json"], repository,
    { env: OFFLINE_ENV });
  expect(reviewed.exitCode, JSON.stringify(reviewed)).toBe(0);
  const envelope = JSON.parse(reviewed.stdout) as { locus: string; candidateId: string; headSha: string };
  expect(envelope.locus).toBe(store ? "publication-ready" : "candidate-publish-ready");
  return store ? { locus: "publication-claimed", headSha: envelope.headSha }
    : { locus: "publication-pending", candidateId: envelope.candidateId };
}

function submit(repository: string) {
  return runArc(
    ["publish", "example", "--action", "push and open the PR", "--json"],
    repository,
    { env: OFFLINE_ENV },
  );
}

type Convergence = Awaited<ReturnType<typeof reachAtCapConvergence>>;
const convergences = new Map<boolean, Promise<{ template: PreparedRepositoryTemplate; pending: Convergence }>>();
const convergenceShape = (store: boolean) =>
  ({ kind: "plain", key: `publication-at-cap-convergence-${store ? "store" : "in-repo"}` }) as const;

/** Build each store's at-cap convergence once, on first use, and copy it for a case. */
async function copyConvergenceRepository(store: boolean): Promise<{ repository: string; pending: Convergence }> {
  let prepared = convergences.get(store);
  if (prepared === undefined) {
    let pending: Convergence | undefined;
    const build = () => prepareRepositoryTemplate(convergenceShape(store), async () => {
      const root = await createAtCapPublicationRepo(store);
      try {
        pending = await reachAtCapConvergence(root, store);
        return root;
      } catch (error) {
        await cleanupTempDir(root);
        throw error;
      }
    });
    prepared = (store ? build() : withInRepoStore(build)).then((template) => {
      if (pending === undefined) throw new Error("publication convergence payload not prepared");
      return { template, pending };
    });
    convergences.set(store, prepared);
  }
  const { template, pending } = await prepared;
  return { repository: await copyPreparedRepository(template, convergenceShape(store)), pending };
}

afterAll(async () => {
  for (const prepared of convergences.values()) {
    await prepared.then(({ template }) => cleanupTempDir(template.root), () => undefined);
  }
});


describe.each(ARMS)("the settle-to-submit window over a live base on $arm", ({ store }) => {
  if (!store) useInRepoStoreForEach();
  let repository: string | null = null;

  afterEach(async () => {
    if (repository !== null) await cleanupTempDir(repository);
    repository = null;
  });

  it("submits the same settled Candidate after an advance sharing none of its paths", async () => {
    repository = await createAttestableRepo(store);
    await attachLiveBase(repository);
    const boundary = await settleForPublication(repository, store);
    await commitState(repository, store, "record publication readiness");
    await advanceBase({ cwd: repository, paths: movementPaths("disjoint", "example").base });

    const submitted = await submit(repository);

    expect(submitted.exitCode, JSON.stringify(submitted)).toBe(0);
    expect(JSON.parse(submitted.stdout)).toMatchObject({
      status: "published",
      boundary,
    });
  }, timeLimit("derived65685ms"));
});

describe.each(ARMS)("attest → pre-publication → publish on $arm", ({ store }) => {
  if (!store) useInRepoStoreForEach();
  let repository: string | null = null;

  afterEach(async () => {
    if (repository !== null) await cleanupTempDir(repository);
    repository = null;
  });

  it("routes a verified change to local standard review with the installed defaults", async () => {
    repository = await createAtCapPublicationRepo(store);
    const env = await attachOriginWithoutPr(repository);
    if (!store) expect(readResult(await runArc(["attest", "example", "--json"], repository, { env }), 0))
      .toMatchObject({ status: "attested" });
    await commitState(repository, store, "record verification");

    const reviewed = await runArc(["review", "pre-publication", "example", "--self-review", "settled", "--json"], repository, { env });
    expect(readResult(reviewed, 0)).toMatchObject({
      policy: { state: "ready", nextAction: "local-prepare", payload: { lane: "standard", sourceId: "delegated-agent" } },
    });
  }, timeLimit("derived65685ms"));

  it.runIf(!store).each([
    ["without origin", false],
    ["with origin and no PR", true],
  ])("offers a private Candidate correction review %s", async (_label, originLinked) => {
    repository = await createAtCapPublicationRepo(store);
    expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
    await commitState(repository, store, "verification");
    const firstHead = await git(repository, ["rev-parse", "HEAD"]);
    const firstPrepared = await prepareLocalReview(repository, store);
    await invokeReview(repository, ["review", "local", "attest", "-", "--json"], {
      schemaVersion: 1,
      ...preparedOperation(firstPrepared),
      result: {
        status: "complete",
        disclosure: evaluatorDisclosure(),
        result: "findings",
        targetId: firstPrepared.target.targetId,
        headSha: firstPrepared.target.headSha,
        headTree: firstPrepared.target.headTree,
        rubricVersion: firstPrepared.reviewerPayload.guidance.rubricVersion,
        rubricDigest: firstPrepared.reviewerPayload.guidance.rubricDigest,
        sourceDigest: firstPrepared.reviewerPayload.sourceDigest,
        guidanceDigest: firstPrepared.reviewerPayload.guidanceDigest,
        evaluatorIdentity: firstPrepared.request.evaluatorIdentity,
        reviewRunId: "run-private-candidate-first",
        applicabilityId: null,
        findings: [{
          findingId: "finding-1",
          severity: "major",
          locus: "src/example.ts:1",
          evidenceUrlOrId: "review:finding-1",
        }],
      },
    });
    const findings = await invokeReview(repository, ["review", "reduce", "-", "--json"], {
      schemaVersion: 1, ...preparedOperation(firstPrepared),
    });
    expect(findings).toMatchObject({ state: "findings", nextAction: "respond" });
    const source = (findings.payload as unknown as FindingsReductionPayload).responseSource;
    const dispositions = await approveFix(repository, source);
    const policyRequest = await responsePolicyRequest(repository, source);
    await expect(invokeReview(repository, ["review", "respond", "-", "--json"], withReviewReport({
      schemaVersion: 1, source, policyRequest, dispositions,
    }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });
    await writeFile(join(repository, "src", "example.ts"), "export const example = 'fixed';\n");
    await git(repository, ["add", "src/example.ts"]);
    await git(repository, ["commit", "-m", "apply approved fix"]);
    await expect(invokeReview(repository, ["review", "respond", "-", "--json"], withReviewReport({
      schemaVersion: 1,
      source,
      policyRequest,
      dispositions,
      verifiedFix: {
        applicability: "focused",
        verificationEvidenceRefs: ["verification://focused-fix"],
      },
    }))).resolves.toMatchObject({ state: "candidate-advanced", nextAction: "continue-review" });
    await commitState(repository, store, "record verified response");
    const projectedHead = await git(repository, ["rev-parse", "HEAD"]);
    const reviewEnv = originLinked ? await attachOriginWithoutPr(repository) : undefined;
    if (reviewEnv !== undefined) {
      const noPr = await runArc([
        "review", "change-request", "resolve", "--head-ref", "feat/example",
        "--head-sha", projectedHead, "--json",
      ], repository, { env: reviewEnv });
      expect(noPr.exitCode, JSON.stringify(noPr)).toBe(0);
      expect(JSON.parse(noPr.stdout)).toMatchObject({
        state: "none", targetRef: { repository: "arc-framework/example" },
      });
    }

    const offered = await invokeReview(repository, ["review", "local", "prepare", "-", "--json"],
      localPrepareRequest(), reviewEnv);
    expect(offered).toMatchObject({ state: "coverage-required", nextAction: "select-coverage" });
    const selection = offered.payload.coverageSelectionAction as {
      choices: readonly {
        requestedCoverage: "incremental" | "complete";
        correctionScope?: LocalReviewPayload["reviewerPayload"]["correctionScope"];
      }[];
    };
    expect(selection.choices.map(({ requestedCoverage }) => requestedCoverage))
      .toEqual(["incremental", "complete"]);
    const incremental = selection.choices[0];
    if (incremental?.correctionScope === undefined) {
      throw new Error("private Candidate correction offered no exact incremental scope");
    }
    expect(incremental.correctionScope).toMatchObject({
      predecessorProducerId: firstPrepared.operationId,
      predecessorHeadSha: firstHead,
      basisHeadSha: firstHead,
      headSha: projectedHead,
      requiredFindings: [{
        producerId: firstPrepared.operationId,
        findingId: "finding-1",
        locus: "src/example.ts:1",
      }],
    });
    const prepared = await invokeReview(repository, ["review", "local", "prepare", "-", "--json"], {
      ...localPrepareRequest(), coverageAdmission: incremental, ...await sizedLocalLaunch(repository, store),
    }, reviewEnv);
    expect(prepared).toMatchObject({ state: "ready", nextAction: "launch-review" });
    const payload = prepared.payload as unknown as LocalReviewPayload;
    expect(payload.reviewerPayload.correctionScope).toMatchObject(incremental.correctionScope);
    expect(payload.reviewerPayload.reviewerInstructions).toContain(`${firstHead}..${projectedHead}`);
    expect(payload.reviewerPayload.reviewerInstructions).toContain("finding-1");
    await expect(invokeReview(repository, ["review", "local", "attest", "-", "--json"], {
      schemaVersion: 1,
      ...preparedOperation(payload),
      result: {
        status: "complete", disclosure: evaluatorDisclosure(), result: "clean", targetId: payload.target.targetId,
        headSha: payload.target.headSha, headTree: payload.target.headTree,
        rubricVersion: payload.reviewerPayload.guidance.rubricVersion,
        rubricDigest: payload.reviewerPayload.guidance.rubricDigest,
        sourceDigest: payload.reviewerPayload.sourceDigest,
        guidanceDigest: payload.reviewerPayload.guidanceDigest,
        evaluatorIdentity: payload.request.evaluatorIdentity,
        reviewRunId: "run-private-candidate-correction",
        applicabilityId: null,
        findings: [],
      },
    })).resolves.toMatchObject({ state: "attested-current", nextAction: "reduce" });
    await expect(invokeReview(repository, ["review", "reduce", "-", "--json"], {
      schemaVersion: 1, ...preparedOperation(payload),
    })).resolves.toMatchObject({ state: "advisory-complete", nextAction: "none" });
    if (!originLinked) await git(repository, ["remote", "add", "origin", OFFLINE_ORIGIN]);
    const judgments = await writeNonDefaultPrePublicationJudgments(repository);
    const converged = await resumeLegacyPublication([
      "review", "pre-publication", "example",
      "--self-review", "settled",
      "--change-set", judgments.changeSetPath,
      "--lanes", judgments.lanesPath, "--json",
    ], repository, { env: { ...OFFLINE_ENV, ...reviewEnv } }, store);
    expect(converged.exitCode, JSON.stringify(converged)).toBe(0);
    expect(JSON.parse(converged.stdout)).toMatchObject({
      locus: "candidate-convergence-verification-pending",
      nextAction: { kind: "run-convergence-verification" },
    });
  }, timeLimit("derived147790ms"));

  it.runIf(!store).each(["defer", "reject"] as const)(
    "converges a settled material %s at the unchanged head without another pass", async (disposition) => {
      repository = await createAtCapPublicationRepo(store);
      expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
      await commitState(repository, store, "verification");
      const findings = await completeLocalReview(repository, "findings", "run-material-defer-pass-1", store);
      expect(findings).toMatchObject({ state: "findings", nextAction: "respond" });
      const source = (findings.payload as unknown as FindingsReductionPayload).responseSource;
      const proposed = await invokeReview(repository, ["review", "respond", "-", "--json"], withReviewReport({
        schemaVersion: 1, source,
        proposal: {
          proposedVerification: "focused",
          severityGatingPolicy: { minorGating: "record-only" },
          findings: [{
            findingId: "finding-1",
            sourceVerification: "verified",
            verificationRefs: ["source:src/example.ts:1"],
            verifiedSeverity: "major",
            disposition,
            title: "Finding title",
            issue: "The reviewer's claim.",
            rationale: disposition === "defer"
              ? "The material finding is valid but has an approved destination."
              : "The material finding is outside the current change responsibility.",
            recommendation: disposition === "defer"
              ? "Defer to the recorded destination."
              : "Record the approved rejection.",
            openQuestions: [],
          }],
        },
      }));
      expect(proposed).toMatchObject({ state: "awaiting-approval", nextAction: "obtain-approval" });
      await git(repository, ["remote", "add", "origin", OFFLINE_ORIGIN]);
      const judgments = await writeNonDefaultPrePublicationJudgments(repository);
      const prePublicationArgv = [
        "review", "pre-publication", "example",
        "--self-review", "settled",
        "--change-set", judgments.changeSetPath,
        "--lanes", judgments.lanesPath, "--json",
      ];
      const pending = await resumeLegacyPublication(prePublicationArgv, repository, { env: OFFLINE_ENV }, store);
      expect(pending.exitCode, JSON.stringify(pending)).toBe(0);
      expect(JSON.parse(pending.stdout)).toMatchObject({
        locus: "candidate-fix-pending",
        nextAction: { command: "arc review respond -" },
      });
      const proposal = proposed.payload.proposal as {
        state: "proposed";
        dispositionSet: { targetId: string; dispositionSetId: string };
      };
      const dispositions = {
        ...proposal,
        state: "approved" as const,
        approval: {
          schemaVersion: 2 as const,
          semanticsVersion: "review-gate/v2" as const,
          targetId: proposal.dispositionSet.targetId,
          dispositionSetId: proposal.dispositionSet.dispositionSetId,
          approvedBy: "test-user",
          approvedAt: "2026-09-10T12:00:00Z",
        },
      };
      const policyRequest = await responsePolicyRequest(repository, source);
      await expect(invokeReview(repository, ["review", "respond", "-", "--json"], withReviewReport({
        schemaVersion: 1, source, policyRequest, dispositions,
      }))).resolves.toMatchObject({ state: "settled", nextAction: "reduce" });

      // Deferring or rejecting a confirmed major fixes nothing, so the pass converges without spending another.
      const continued = await resumeLegacyPublication(prePublicationArgv, repository, { env: OFFLINE_ENV }, store);
      expect(continued.exitCode, JSON.stringify(continued)).toBe(0);
      expect(JSON.parse(continued.stdout)).toMatchObject({
        locus: "candidate-publish-ready", policy: null, nextAction: { kind: "publish-candidate" },
      });
      // A settled boundary re-enters through the bare command; its saved judgment is not re-supplied.
      const replay = await resumeLegacyPublication(["review", "pre-publication", "example", "--json"], repository, { env: OFFLINE_ENV }, store);
      expect(replay.exitCode, JSON.stringify(replay)).toBe(0);
      expect(JSON.parse(replay.stdout)).toMatchObject({ locus: "candidate-publish-ready", policy: null });
      expect((await reviewAccounting(repository, store)).completedPasses).toBe(1);
  }, timeLimit("derived147790ms"));

  it.runIf(!store)("offers the findings response before approval and after the approved fix commit", async () => {
    repository = await createAtCapPublicationRepo(store);
    expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
    await commitState(repository, store, "verification");
    const findings = await completeLocalReview(repository, "findings", "run-prepublication-findings", store);
    expect(findings).toMatchObject({ state: "findings", nextAction: "respond" });
    const source = (findings.payload as unknown as FindingsReductionPayload).responseSource;
    await git(repository, ["remote", "add", "origin", OFFLINE_ORIGIN]);
    const judgments = await writeNonDefaultPrePublicationJudgments(repository);
    const argv = [
      "review", "pre-publication", "example",
      "--self-review", "settled",
      "--change-set", judgments.changeSetPath,
      "--lanes", judgments.lanesPath, "--json",
    ];
    const fresh = await resumeLegacyPublication(argv, repository, { env: OFFLINE_ENV }, store);
    expect(fresh.exitCode, JSON.stringify(fresh)).toBe(0);
    expect(JSON.parse(fresh.stdout)).toMatchObject({
      locus: "candidate-fix-pending",
      nextAction: { command: "arc review respond -", responseSource: source },
    });

    const dispositions = await approveFix(repository, source);
    const policyRequest = await responsePolicyRequest(repository, source);
    await expect(invokeReview(repository, ["review", "respond", "-", "--json"], withReviewReport({
      schemaVersion: 1, source, policyRequest, dispositions,
    }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });
    await writeFile(join(repository, "src", "example.ts"), "export const example = 'fixed';\n");
    await git(repository, ["add", "src/example.ts"]);
    await git(repository, ["commit", "-m", "apply approved fix"]);

    const committed = await resumeLegacyPublication(argv, repository, { env: OFFLINE_ENV }, store);
    expect(committed.exitCode, JSON.stringify(committed)).toBe(0);
    expect(JSON.parse(committed.stdout)).toMatchObject({
      locus: "candidate-fix-pending",
      nextAction: { command: "arc review respond -", responseSource: source },
    });
  }, timeLimit("derived147790ms"));

  it("settles the boundary at pre-publication and submits on the first call", async () => {
    repository = await createAttestableRepo(store);

    if (!store) {
      const proposed = await runArc(["attest", "example", "--json"], repository);
      expect(proposed.exitCode, JSON.stringify(proposed)).toBe(0);
      expect(JSON.parse(proposed.stdout)).toMatchObject({
        status: "attested",
        locus: {
          locus: "candidate-review-pending",
          nextAction: { command: "arc review pre-publication example" },
        },
      });

      const status = await runArc(["status", "example", "--json"], repository);
      expect(status.exitCode, JSON.stringify(status)).toBe(0);
      expect(JSON.parse(status.stdout)).toMatchObject({
        slug: "example",
        state: "active",
        integrationBoundary: {
          candidateId: JSON.parse(proposed.stdout).locus.candidateId,
          locus: "candidate-review-pending",
          nextAction: { command: "arc review pre-publication example" },
        },
      });

    }

    const reviewed = await runArc(
      ["review", "pre-publication", "example", "--self-review", "settled", "--json"],
      repository,
      { env: OFFLINE_ENV },
    );
    expect(reviewed.exitCode, JSON.stringify(reviewed)).toBe(0);
    const envelope = JSON.parse(reviewed.stdout) as Record<string, unknown>;
    expect(envelope).toMatchObject(store ? { schemaVersion: 3, locus: "publication-ready", workUnit: "example",
      state: "act-ready", nextAction: "publish", continuation: { argv: ["arc", "publish", "example", "--json"] } } : {
      mode: "pre-publication-review",
      workUnit: "example",
      locus: "candidate-publish-ready",
      nextAction: { kind: "publish-candidate", command: "arc publish example --json" },
    });

    expect(await readBoundary(repository, store)).toMatchObject(store ? {
      schemaVersion: 3, locus: "publication-ready", headSha: envelope.headSha } : {
      locus: "candidate-publish-ready", candidateId: envelope.candidateId,
    });
    // The in-repo store stages the boundary it wrote; the store's write leaves the index alone.
    if (store) expect(await git(repository, ["diff", "--cached", "--name-only"])).toBe("");
    else await expectStagedBoundary(repository);

    await commitState(repository, store, "record publication readiness");
    const submitted = await submit(repository);

    expect(submitted.exitCode, JSON.stringify(submitted)).toBe(0);
    expect(JSON.parse(submitted.stdout)).toMatchObject({
      status: "published",
      boundary: store ? { locus: "publication-claimed", headSha: envelope.headSha }
        : { locus: "publication-pending", candidateId: envelope.candidateId },
    });
    expect(await readMetaFields(repository, store)).toMatchObject({
      state: "Integrating", owner: "test-user", currentWorkflow: "integrate-work-unit",
    });

    // Submission advanced the boundary past its settle point; repeating reports the resume point
    // rather than re-firing the transition.
    await commitState(repository, store, "record pending publication");
    const repeated = await submit(repository);

    expect(repeated.exitCode, JSON.stringify(repeated)).toBe(0);
    expect(JSON.parse(repeated.stdout)).toMatchObject({
      status: "unchanged",
      boundary: { locus: store ? "publication-claimed" : "publication-pending" },
    });
  });

  it.runIf(!store)("publishes a clean result at the pass cap with no new review", async () => {
    const copied = await copyConvergenceRepository(store);
    repository = copied.repository;
    const pending = copied.pending;
    const accountingAtCap = await reviewAccounting(repository, store);
    expect(accountingAtCap).toEqual({ completedPasses: 2, evaluatorInvocations: 2 });

    const attested = await runArc([
      "attest", "example", "--scope", "focused",
      "--verification-evidence-ref", "verification://focused-pre-publication-convergence", "--json",
    ], repository);
    expect(attested.exitCode, JSON.stringify(attested)).toBe(0);
    const attestedResult = JSON.parse(attested.stdout) as {
      locus: { nextAction: { command: string } };
    };
    expect(attestedResult).toMatchObject({
      status: "attested",
      operation: "convergence",
      locus: {
        locus: "candidate-review-pending",
        candidateId: pending.candidateId,
        candidateSubjectDigest: pending.candidateSubjectDigest,
        postAttestContinuation: {
          reviewedHead: pending.reviewedHead,
          ...(store ? {} : { projectionDisposition: "keep-staged-until-publication" }),
        },
        nextAction: { command: pending.continuationCommand },
      },
    });
    if (store) expect(attestedResult.locus).not.toHaveProperty("postAttestContinuation.projectionDisposition");

    // A plain same-head re-entry reads the saved nondefault self-review, routing, lane, and
    // ceiling judgments from the durable continuation; it has no caller-supplied resume token.
    const ready = await runArc(["review", "pre-publication", "example", "--json"], repository, {
      env: OFFLINE_ENV,
    });
    expect(ready.exitCode, JSON.stringify(ready)).toBe(0);
    expect(JSON.parse(ready.stdout)).toMatchObject({
      locus: "candidate-publish-ready",
      candidateId: pending.candidateId,
      candidateSubjectDigest: pending.candidateSubjectDigest,
      nextAction: { kind: "publish-candidate", command: "arc publish example --json" },
    });
    expect(await reviewAccounting(repository, store)).toEqual(accountingAtCap);

    const readyReplay = await runReturnedCommand(repository, pending.continuationCommand);
    expect(readyReplay.exitCode, JSON.stringify(readyReplay)).toBe(0);
    expect(JSON.parse(readyReplay.stdout)).toMatchObject({ locus: "candidate-publish-ready" });
    const savedToken = pending.continuationCommand.split(" ")[5] ?? "";
    const staleInput = JSON.parse(Buffer.from(savedToken, "base64url").toString("utf8"));
    const staleToken = Buffer.from(JSON.stringify({
      ...staleInput,
      candidateSubjectDigest: `sha256:${"f".repeat(64)}`,
    }), "utf8").toString("base64url");
    const staleReplay = await runArc(
      ["review", "pre-publication", "example", "--resume", staleToken, "--json"],
      repository,
      { env: OFFLINE_ENV },
    );
    expect(staleReplay.exitCode).toBe(1);
    const refusal = JSON.parse(staleReplay.stdout) as { remedy: { argv: string[] } };
    expect(refusal).toMatchObject({
      error: { code: "invalid-input" },
      remedy: { argv: ["arc", "review", "pre-publication", "example"] },
    });
    const resumed = await resumeLegacyPublication(withResultJson(refusal.remedy.argv.slice(1)), repository, { env: OFFLINE_ENV }, store);
    expect(resumed.exitCode, resumed.stdout).toBe(0);
    expect(JSON.parse(resumed.stdout)).toMatchObject({ locus: "candidate-publish-ready", candidateId: pending.candidateId });
    const readyBoundary = await readBoundary(repository, store);
    expect(readyBoundary).toMatchObject({ locus: "candidate-publish-ready", candidateId: pending.candidateId });
    expect(readyBoundary).not.toHaveProperty("postAttestContinuation");

    await commitState(repository, store, "record capped review readiness");
    const beforeProjectionCommit = await git(repository, ["rev-parse", "HEAD"]);
    const published = await runArc([
      "publish", "example",
      "--action", "push and open the PR",
      "--json",
    ], repository, { env: OFFLINE_ENV });
    expect(published.exitCode, JSON.stringify(published)).toBe(0);
    expect(JSON.parse(published.stdout)).toMatchObject({
      status: "published",
      boundary: { locus: "publication-pending", candidateId: pending.candidateId },
    });
    const publicationReplay = await runReturnedCommand(repository, pending.continuationCommand);
    expect(publicationReplay.exitCode, JSON.stringify(publicationReplay)).toBe(0);
    expect(JSON.parse(publicationReplay.stdout)).toMatchObject({
      locus: "publication-pending",
      candidateId: pending.candidateId,
      nextAction: { kind: "continue-publication" },
    });
    const publicationRetry = await resumeLegacyPublication(["review", "pre-publication", "example", "--json"], repository, { env: OFFLINE_ENV }, store);
    expect(publicationRetry.exitCode, JSON.stringify(publicationRetry)).toBe(0);
    expect(JSON.parse(publicationRetry.stdout)).toMatchObject({ locus: "publication-pending" });
    // The in-repo store's projection takes one commit; the store's records leave nothing to commit.
    if (!store) {
      await git(repository, ["add", "-A"]);
      await git(repository, ["commit", "-m", "chore(arc): project publication readiness"]);
    }
    expect(await git(repository, ["rev-list", "--count", `${beforeProjectionCommit}..HEAD`])).toBe(store ? "0" : "1");
    expect(await git(repository, ["status", "--porcelain"])).toBe("");
    const committedReplay = await runReturnedCommand(repository, pending.continuationCommand);
    expect(committedReplay.exitCode, JSON.stringify(committedReplay)).toBe(0);
    expect(JSON.parse(committedReplay.stdout)).toMatchObject({ locus: "publication-pending" });
    expect(await reviewAccounting(repository, store)).toEqual(accountingAtCap);
  }, timeLimit("derived147790ms"));

  it.runIf(!store)("reroutes changed reviewable content before spending another capped review", async () => {
    const copied = await copyConvergenceRepository(store);
    repository = copied.repository;
    const pending = copied.pending;
    const accountingAtCap = await reviewAccounting(repository, store);
    const attested = await runArc([
      "attest", "example", "--scope", "focused",
      "--verification-evidence-ref", "verification://focused-pre-publication-convergence", "--json",
    ], repository);
    expect(attested.exitCode, JSON.stringify(attested)).toBe(0);
    const continuation = (JSON.parse(attested.stdout) as {
      locus: { nextAction: { command: string } };
    }).locus.nextAction.command;

    await writeFile(join(repository, "src", "example.ts"), "export const example = 'changed again';\n");
    await git(repository, ["add", "src/example.ts"]);
    await git(repository, ["commit", "-m", "change reviewed content after attestation"]);

    const rerouted = await runReturnedCommand(repository, continuation);
    expect(rerouted.exitCode).toBe(1);
    expect(JSON.parse(rerouted.stdout)).toMatchObject({
      error: { code: "candidate-unexplained-delta" },
      applicability: { state: "decision-required", resolutionSelector: { candidateId: pending.candidateId } },
      remedy: { argv: ["arc", "candidate", "applicability", "resolve", "example", "-"] },
    });
    expect(await reviewAccounting(repository, store)).toEqual(accountingAtCap);

    expect(await readBoundary(repository, store)).toMatchObject({
      locus: "candidate-review-pending",
      candidateId: pending.candidateId,
      postAttestContinuation: { reviewedHead: pending.reviewedHead },
    });
  }, timeLimit("derived147790ms"));

  it.runIf(!store)("preserves advanced review authority when an unchanged Candidate is re-attested", async () => {
    repository = await createAttestableRepo(store);
    expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
    await commitState(repository, store, "verification");

    const reviewed = await resumeLegacyPublication(
      ["review", "pre-publication", "example", "--self-review", "settled", "--json"],
      repository,
      { env: OFFLINE_ENV }, store,
    );
    expect(reviewed.exitCode, JSON.stringify(reviewed)).toBe(0);
    const reviewedEnvelope = JSON.parse(reviewed.stdout) as {
      candidateId: string;
      candidateSubjectDigest: string;
      target: { headSha: string };
    };
    const readyBoundary = await readBoundary(repository, store);
    const reservation = createStandardReviewReservation({
      candidateId: reviewedEnvelope.candidateId,
      sourceId: "coderabbit-pr",
      sources: ["coderabbit-pr", "codex-pr"],
      repository: "arc-framework/example",
      headSha: reviewedEnvelope.target.headSha,
      obligation: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"e".repeat(64)}`,
        retrigger: "full-final",
        count: 1,
      },
    });
    await writeBoundary(repository, store, { ...readyBoundary, reservation });

    const readyReplay = await runArc(["attest", "example", "--json"], repository);
    expect(readyReplay.exitCode, JSON.stringify(readyReplay)).toBe(0);
    expect(JSON.parse(readyReplay.stdout)).toMatchObject({
      status: "unchanged",
      locus: { locus: "candidate-publish-ready", reservation },
    });

    await commitState(repository, store, "record publication reservation");
    const submitted = await submit(repository);
    expect(submitted.exitCode, JSON.stringify(submitted)).toBe(0);
    expect(JSON.parse(submitted.stdout)).toMatchObject({
      status: "published",
      boundary: { locus: "publication-pending", reservation },
    });

    const publishedReplay = await runArc(["attest", "example", "--json"], repository);
    expect(publishedReplay.exitCode, JSON.stringify(publishedReplay)).toBe(0);
    expect(JSON.parse(publishedReplay.stdout)).toMatchObject({
      status: "unchanged",
      locus: { locus: "publication-pending", reservation },
    });
    expect(await readMetaFields(repository, store)).toMatchObject({
      currentWorkflow: "integrate-work-unit", nextAction: "push and open the PR",
    });
  });

  it("composes a non-null exact target from a clean committed Candidate", async () => {
    repository = await createAttestableRepo(store);
    if (!store) expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
    await commitState(repository, store, "verification");
    const headSha = await git(repository, ["rev-parse", "HEAD"]);

    const reviewed = await runArc(
      ["review", "pre-publication", "example", "--self-review", "settled", "--json"],
      repository,
      { env: OFFLINE_ENV },
    );

    expect(reviewed.exitCode, JSON.stringify(reviewed)).toBe(0);
    expect(JSON.parse(reviewed.stdout)).toMatchObject(store ? { schemaVersion: 3, locus: "publication-ready", headSha } : {
      locus: "candidate-publish-ready",
      candidateId: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u),
      target: {
        kind: "change-set",
        headSha,
        targetId: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u),
      },
    });
  });

  it("executes the advertised self-review resume command through the CLI", async () => {
    repository = await createAttestableRepo(store);
    if (!store) expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
    await commitState(repository, store, "verification");

    const offered = await runArc(["review", "pre-publication", "example", "--json"], repository, { env: OFFLINE_ENV });
    expect(offered.exitCode, JSON.stringify(offered)).toBe(0);
    const envelope = JSON.parse(offered.stdout) as {
      locus: string;
      nextAction: string | { kind: string; command: string };
      continuation?: { argv: string[] };
    };
    const resume = expect.stringMatching(/^arc review pre-publication example --resume [A-Za-z0-9_-]+$/u);
    expect(envelope).toMatchObject(store
      ? { locus: "review-pending", state: "closure-open", nextAction: "finish-review" }
      : { locus: "candidate-review-pending", nextAction: { kind: "run-self-review", command: resume } });
    const command = typeof envelope.nextAction === "string" ? envelope.continuation?.argv.join(" ") : envelope.nextAction.command;
    expect(command).toEqual(resume);

    const resumed = await runReturnedCommand(repository, command ?? "");
    expect(resumed.exitCode, JSON.stringify(resumed)).toBe(0);
    expect(JSON.parse(resumed.stdout)).toMatchObject({ locus: store ? "publication-ready" : "candidate-publish-ready" });
  });

  it("refuses submission while a pre-publication obligation is still open", async () => {
    repository = await createAttestableRepo(store);
    if (!store) expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);

    // Self-review is active by package default, so the bare procedure leaves the durable
    // Candidate boundary open rather than authorizing publication.
    const reviewed = await runArc(
      ["review", "pre-publication", "example", "--json"],
      repository,
      { env: OFFLINE_ENV },
    );
    expect(reviewed.exitCode, JSON.stringify(reviewed)).toBe(0);
    expect(JSON.parse(reviewed.stdout)).toMatchObject(store
      ? { locus: "review-pending", state: "closure-open", nextAction: "finish-review" }
      : { locus: "candidate-review-pending", nextAction: { kind: "run-self-review" } });

    const submitted = await runArc(
      [
        "publish", "example",
        "--action", "push and open the PR",
      ],
      repository,
      { env: OFFLINE_ENV },
    );

    expect(submitted.exitCode).not.toBe(0);
    expect(`${submitted.stdout}${submitted.stderr}`).toContain(store ? "no settled publication boundary" : "pre-publication obligations remain open");
  });
});

// Each case here commits state the in-repo store staged, or writes one of its records apart from the others, which the
// store writes in one batch with no commit to make.
describe("attest → pre-publication → publish over committed state", () => {
  useInRepoStoreForEach();
  let repository: string | null = null;

  afterEach(async () => {
    if (repository !== null) await cleanupTempDir(repository);
    repository = null;
  });

  it("recognizes the staged boundary in Git's index", async () => {
    repository = await createTempRepo();
    await mkdir(join(repository, dirname(BOUNDARY_PATH)), { recursive: true });
    await writeBoundary(repository, false, { locus: "candidate-publish-ready" });

    await expectStagedBoundary(repository);
  });

  it("refuses a premature projection commit and admits only exact version-bound recovery", async () => {
    const copied = await copyConvergenceRepository(false);
    repository = copied.repository;
    const pending = copied.pending;
    const accountingAtCap = await reviewAccounting(repository);
    const attested = await runArc([
      "attest", "example", "--scope", "focused",
      "--verification-evidence-ref", "verification://focused-pre-publication-convergence", "--json",
    ], repository);
    expect(attested.exitCode, JSON.stringify(attested)).toBe(0);
    const continuation = (JSON.parse(attested.stdout) as {
      locus: { nextAction: { command: string } };
    }).locus.nextAction.command;

    await git(repository, ["commit", "-m", "premature lifecycle projection"]);
    const conflict = await runReturnedCommand(repository, continuation);
    expect(conflict.exitCode).toBe(1);
    const refusal = JSON.parse(conflict.stdout) as {
      error: { code: string };
      remedy: { argv: string[] };
    };
    expect(refusal).toMatchObject({
      error: { code: "attestation-ordering-conflict" },
      remedy: {
        argv: ["arc", "review", "pre-publication", "example", "--resume", expect.any(String)],
      },
    });
    expect(refusal.remedy.argv.join(" ")).not.toBe(continuation);

    const repeated = await runReturnedCommand(repository, continuation);
    expect(repeated.exitCode).toBe(1);
    expect(JSON.parse(repeated.stdout)).toMatchObject({
      error: { code: "attestation-ordering-conflict" },
      remedy: { argv: refusal.remedy.argv },
    });
    expect(await reviewAccounting(repository)).toEqual(accountingAtCap);

    const recovered = await runArc(withResultJson(refusal.remedy.argv.slice(1)), repository, { env: OFFLINE_ENV });
    expect(recovered.exitCode, JSON.stringify(recovered)).toBe(0);
    expect(JSON.parse(recovered.stdout)).toMatchObject({
      locus: "candidate-publish-ready",
      nextAction: { kind: "publish-candidate" },
      candidateId: pending.candidateId,
      candidateSubjectDigest: pending.candidateSubjectDigest,
    });
    // The extra commit changed only the operational projection. The clean second pass remains
    // applicable after the explicit ordering recovery, so no third pass or override is due.
    expect(await reviewAccounting(repository)).toEqual(accountingAtCap);

    const boundaryPath = join(
      repository,
      ".arc", "system", ".internal", "candidates", "example.boundary.json",
    );
    const recoveredBoundary = await readFile(boundaryPath, "utf8");
    expect(JSON.parse(recoveredBoundary)).not.toHaveProperty("postAttestContinuation");

    const staleRecovery = await runArc(withResultJson(refusal.remedy.argv.slice(1)), repository, { env: OFFLINE_ENV });
    expect(staleRecovery.exitCode).toBe(1);
    expect(JSON.parse(staleRecovery.stdout)).toMatchObject({
      error: { code: "attestation-ordering-conflict" },
    });
    expect(await readFile(boundaryPath, "utf8")).toBe(recoveredBoundary);

    const oldTokenReplay = await runReturnedCommand(repository, continuation);
    expect(oldTokenReplay.exitCode, JSON.stringify(oldTokenReplay)).toBe(0);
    expect(JSON.parse(oldTokenReplay.stdout)).toMatchObject({
      locus: "candidate-publish-ready",
      nextAction: { kind: "publish-candidate" },
    });
    expect(JSON.parse(await readFile(boundaryPath, "utf8"))).not.toHaveProperty(
      "postAttestContinuation",
    );
    expect(await reviewAccounting(repository)).toEqual(accountingAtCap);
  }, timeLimit("derived147790ms"));

  it("submits over a boundary an operational-only commit advanced the head past", async () => {
    repository = await createAttestableRepo();
    expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
    await git(repository, ["commit", "-m", "verification"]);

    const reviewed = await runArc(
      ["review", "pre-publication", "example", "--self-review", "settled", "--json"],
      repository,
      { env: OFFLINE_ENV },
    );
    expect(reviewed.exitCode, JSON.stringify(reviewed)).toBe(0);
    expect(JSON.parse(reviewed.stdout)).toMatchObject({ locus: "candidate-publish-ready" });

    // Committing the staged boundary is the ordinary next keystroke, and it moves the head without
    // touching a reviewable byte. Submission authorizes on the reviewable subject, so the settled
    // review evidence still covers this change set and the operator is not sent back through review.
    const reviewedHead = await git(repository, ["rev-parse", "HEAD"]);
    await git(repository, ["commit", "-m", "chore(arc): settle the pre-publication boundary"]);
    expect(await git(repository, ["rev-parse", "HEAD"])).not.toBe(reviewedHead);

    const submitted = await runArc(
      [
        "publish", "example",
        "--action", "push and open the PR",
        "--json",
      ],
      repository,
      { env: OFFLINE_ENV },
    );

    expect(submitted.exitCode, JSON.stringify(submitted)).toBe(0);
    expect(JSON.parse(submitted.stdout)).toMatchObject({
      status: "published",
      boundary: { locus: "publication-pending" },
    });
  });

  it("rebinds a carried reservation after an approved Candidate response advances the subject", async () => {
    repository = await createAttestableRepo();
    expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
    await git(repository, ["commit", "-m", "verification"]);

    const reviewed = await runArc(
      ["review", "pre-publication", "example", "--self-review", "settled", "--json"],
      repository,
      { env: OFFLINE_ENV },
    );
    expect(reviewed.exitCode, JSON.stringify(reviewed)).toBe(0);
    const reviewedEnvelope = JSON.parse(reviewed.stdout) as {
      candidateId: string;
      candidateSubjectDigest: string;
      target: { headSha: string };
    };
    const candidatePath = join(
      repository,
      ".arc", "system", ".internal", "candidates", "example.json",
    );
    const boundaryPath = join(
      repository,
      ".arc", "system", ".internal", "candidates", "example.boundary.json",
    );
    const priorBoundary = JSON.parse(await readFile(boundaryPath, "utf8")) as Record<string, unknown>;
    const reservation = createStandardReviewReservation({
      candidateId: reviewedEnvelope.candidateId,
      sourceId: "coderabbit-pr",
      sources: ["coderabbit-pr", "codex-pr"],
      repository: "arc-framework/example",
      headSha: reviewedEnvelope.target.headSha,
      obligation: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"e".repeat(64)}`,
        retrigger: "full-final",
        count: 1,
      },
    });
    await writeFile(boundaryPath, `${JSON.stringify({ ...priorBoundary, reservation }, null, 2)}\n`);
    await writeFile(join(repository, "src", "example.ts"), "export const example = 'fixed';\n");
    await git(repository, ["add", "-A"]);
    await git(repository, ["commit", "-m", "fix review finding"]);

    const record = parseCandidateManagedRecord(await readFile(candidatePath, "utf8"));
    expect(record).not.toBeNull();
    if (record === null) return;
    const current = await collectCandidateSubjectTarget({
      cwd: repository,
      name: "example",
      baseBranch: "main",
      exec: async (cmd, args, options) => {
        const result = await execFileAsync(cmd, args, {
          cwd: options?.cwd ?? repository ?? undefined,
          encoding: "utf8",
        });
        return { stdout: result.stdout, stderr: result.stderr };
      },
    });
    const projection = projectCandidateDeltaVerification({
      record,
      oldTarget: { revision: record.attestation.baseRevision, subject: record.subject },
      current,
    });
    const independentlyProducedResponse = recordCandidateVerifiedResponse({
      projection,
      dispositionId: canonicalDigest({ disposition: "approved" }),
      approvedBy: "test-user",
      appliedBy: "test-agent",
      applicability: "focused",
      verificationEvidenceRefs: ["test://focused"],
    });
    const response = createCandidateReviewResponseEvidence({
      candidateId: independentlyProducedResponse.candidateId,
      oldTarget: independentlyProducedResponse.oldTarget,
      newTarget: independentlyProducedResponse.newTarget,
      dispositionId: independentlyProducedResponse.dispositionId,
      approvedBy: independentlyProducedResponse.approvedBy,
      appliedBy: independentlyProducedResponse.appliedBy,
      applicability: independentlyProducedResponse.applicability,
      approvedVerification: "focused",
      verificationEvidenceRefs: independentlyProducedResponse.verificationEvidenceRefs,
      implementationChanged: independentlyProducedResponse.implementationChanged,
    });
    await writeFile(candidatePath, serializeCandidateManagedRecord(CandidateManagedRecordV1Schema.parse({
      ...record,
      transitions: [...record.transitions, response],
    })));
    await git(repository, ["add", candidatePath]);

    const resumed = await runArc(
      ["review", "pre-publication", "example", "--self-review", "settled", "--json"],
      repository,
      { env: OFFLINE_ENV },
    );
    expect(resumed.exitCode, JSON.stringify(resumed)).toBe(0);
    expect(JSON.parse(resumed.stdout)).toMatchObject({
      locus: "candidate-convergence-verification-pending",
      nextAction: {
        kind: "run-convergence-verification",
        requiredScope: "focused",
        verificationKind: "focused",
        verificationEvidenceRefRequired: true,
        attestArgv: [
          "arc", "attest", "example", "--scope", "focused",
          "--verification-evidence-ref", "{verificationEvidenceRef}", "--json",
        ],
      },
    });
    const pendingConvergenceBoundary = JSON.parse(await readFile(boundaryPath, "utf8"));
    expect(pendingConvergenceBoundary).toMatchObject({
      candidateId: reviewedEnvelope.candidateId,
      candidateSubjectDigest: current.subject.subjectDigest,
      locus: "candidate-convergence-verification-pending",
      reservation: { sources: ["coderabbit-pr", "codex-pr"] },
      nextAction: {
        kind: "run-convergence-verification",
        postAttestContinuation: {
          reviewedHead: current.revision,
          projectionDisposition: "keep-staged-until-publication",
          nextAction: {
            kind: "continue-pre-publication-review",
            command: expect.stringMatching(
              /^arc review pre-publication example --resume [A-Za-z0-9_-]+$/u,
            ),
          },
        },
      },
    });
    const postAttestContinuation = pendingConvergenceBoundary.nextAction.postAttestContinuation;

    const converged = await runArc([
      "attest", "example", "--scope", "focused",
      "--verification-evidence-ref", "verification://focused-pre-publication-convergence", "--json",
    ], repository);
    expect(converged.exitCode, JSON.stringify(converged)).toBe(0);
    const convergedResult = JSON.parse(converged.stdout);
    expect(convergedResult).toMatchObject({
      status: "attested",
      operation: "convergence",
      scope: "focused",
      verificationEvidenceRef: "verification://focused-pre-publication-convergence",
      locus: {
        locus: "candidate-review-pending",
        candidateId: reviewedEnvelope.candidateId,
        candidateSubjectDigest: current.subject.subjectDigest,
        reservation: { sources: ["coderabbit-pr", "codex-pr"] },
        nextAction: postAttestContinuation.nextAction,
        postAttestContinuation,
      },
    });

    const convergedBoundary = JSON.parse(await readFile(boundaryPath, "utf8"));
    expect(convergedBoundary).toMatchObject({
      locus: "candidate-review-pending",
      candidateId: reviewedEnvelope.candidateId,
      candidateSubjectDigest: current.subject.subjectDigest,
      reservation: { sources: ["coderabbit-pr", "codex-pr"] },
      nextAction: postAttestContinuation.nextAction,
      postAttestContinuation,
    });

    // Recreate the durable state left when the Candidate write succeeds but the later boundary
    // write is interrupted. A retry must install the already-computed convergence resume rather
    // than preserving this stale next action forever.
    await writeFile(boundaryPath, `${JSON.stringify(pendingConvergenceBoundary, null, 2)}\n`);
    await git(repository, ["add", boundaryPath]);
    const recovered = await runArc(["attest", "example", "--json"], repository);
    expect(recovered.exitCode, JSON.stringify(recovered)).toBe(0);
    const recoveredResult = JSON.parse(recovered.stdout);
    expect(recoveredResult).toMatchObject({
      status: "unchanged",
      locus: {
        locus: "candidate-review-pending",
        candidateId: reviewedEnvelope.candidateId,
        candidateSubjectDigest: current.subject.subjectDigest,
        reservation: { sources: ["coderabbit-pr", "codex-pr"] },
        nextAction: {
          kind: "continue-pre-publication-review",
          command: postAttestContinuation.nextAction.command,
        },
      },
    });

    // Follow the repaired durable continuation exactly, preserving its settled self-review
    // judgment and the carried reservation without a test-only override.
    const continued = await runReturnedCommand(repository, recoveredResult.locus.nextAction.command);
    expect(continued.exitCode, JSON.stringify(continued)).toBe(0);
    expect(JSON.parse(continued.stdout)).toMatchObject({
      locus: "candidate-publish-ready",
      candidateId: reviewedEnvelope.candidateId,
      candidateSubjectDigest: current.subject.subjectDigest,
      reservation: { sources: ["coderabbit-pr", "codex-pr"] },
      nextAction: { kind: "publish-candidate", command: "arc publish example --json" },
    });
  });

  it("routes named status through publication finalization while its recovery marker is present", async () => {
    repository = await createAttestableRepo();
    expect((await runArc(["attest", "example", "--json"], repository)).exitCode).toBe(0);
    await git(repository, ["commit", "-m", "verification"]);
    expect((await runArc(
      ["review", "pre-publication", "example", "--self-review", "settled", "--json"],
      repository,
      { env: OFFLINE_ENV },
    )).exitCode).toBe(0);
    await git(repository, ["commit", "-m", "record publication readiness"]);
    const published = await runArc(["publish", "example", "--json"], repository, { env: OFFLINE_ENV });
    expect(published.exitCode, published.stdout + published.stderr).toBe(0);

    const metaPath = join(repository, ".arc", "active", "meta-example.md");
    const publishedMeta = await readFile(metaPath, "utf8");
    expect(parseMetaRecord(publishedMeta).lastCompleted).toBe("Task 1.1 — Verification");
    await writeFile(metaPath, publishedMeta.replace(
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Current Workflow:** `prepare-work-unit`",
    ));

    const status = await runArc(["status", "example", "--json"], repository);
    expect(status.exitCode, JSON.stringify(status)).toBe(0);
    expect(JSON.parse(status.stdout)).toMatchObject({
      state: "integrating",
      integrationBoundary: {
        locus: "publication-pending",
        nextAction: {
          kind: "continue-publication",
          command: "arc publish example --json",
        },
      },
    });
  });
});
