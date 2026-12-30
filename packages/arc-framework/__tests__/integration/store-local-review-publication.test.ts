import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import {
  handleReviewChunkingResolve, handleReviewLocalAttest, handleReviewLocalPrepare, handleReviewPrePublication, handleReviewRespond,
} from "../../src/handlers/review.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../src/lib/store/default-ports.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { createReviewEvidencePort } from "../../src/lib/store/kinds/review/evidence/access.js";
import { readStoredSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { criteriaWalkLaunch } from "../helpers/review-protocol.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { frontlineActiveStandardEvidence } from "../fixtures/stored-frontline/evidence.js";
import { frontlineCleanOutcome, frontlineSkipDecision } from "../fixtures/stored-frontline/outcomes-and-decisions.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { makeGitExec } from "../helpers/integration.js";
import { setupMultiClone } from "../helpers/multi-clone.js";
import { beginReviewRecordCapture } from "../helpers/review-record-capture.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit, seededWorkUnitSubject } from "../helpers/store/seed-work-unit.js";
import { LocalAttestCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { printedRespond } from "../helpers/printed-respond.js";
import { timeLimit } from "../helpers/time-limit.js";

const workUnit = SlugSchema.parse("example");
const identity = SlugSchema.parse(frontlineActiveStandardEvidence.expected.approval.approvedBy);
const projectId = frontlineCleanOutcome.expected.target.repositoryId;
const branch = "feat/example";
const routingFacts = {
  contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
  ownership: "self", surfaceAuthority: "ordinary",
} as const;

async function localReviewCheckout() {
  const { cloneB: cwd, cleanup } = await setupMultiClone();
  onTestFinished(cleanup);
  const nativeExec = makeGitExec(cwd);
  const exec: typeof nativeExec = async (command, args, options) => {
    if (command === "gh" && args[0] === "pr" && args[1] === "list") return { stdout: "[]", stderr: "" };
    if (command === "gh" && args[0] === "repo" && args[1] === "view") {
      return { stdout: '{"nameWithOwner":"owner/repository"}', stderr: "" };
    }
    if (args.join(" ") === "config --get remote.origin.url") {
      return { stdout: "https://github.com/owner/repository.git", stderr: "" };
    }
    return nativeExec(command, args, options);
  };
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  await git("config", "arc.identity", identity);
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  await writeFile(join(system, "arc-config.yml"), "branch.base: main\nreview.standard_sources: [delegated-agent]\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  await git("push", "origin", "main");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "implementation.ts"), "export const value = true;\n");
  await git("add", "implementation.ts");
  await git("commit", "-m", "Implement example");

  await seedStore(cwd, identity, [projectIdentityRecord(projectId)]);
  const { meta } = await seedWorkUnit(cwd, workUnit, {
    identity, branch, bind: cwd, meta: { owner: identity, workClass: "Light", design: ["spec-example.md"], taskList: "tasks-example.md" },
    taskList: verificationTaskList("x") + "\n## Success Criteria\n\n- [x] The value is exported.\n",
    records: [{ kind: "work-item/spec", content: "# Example\n" }],
  });
  const owner = meta.reference.owner;
  const capture = await beginReviewRecordCapture(cwd, "local-review-publication", `refs/arc/work/${seededWorkUnitSubject(meta).uid}`);
  await seedStore(cwd, identity, [
    { reference: recordReferences["review/outcome"](owner, frontlineCleanOutcome.expected.attemptId),
      content: frontlineCleanOutcome.bytes },
    { reference: recordReferences["review/decision"](owner, reviewDecisionKey(frontlineSkipDecision.expected)),
      content: frontlineSkipDecision.bytes },
  ]);
  const store = createRefStore(createDefaultRefStorePorts({ checkoutRoot: cwd, backingRepository: async () => null }));
  return { cwd, exec, git, owner, store, capture, ownerUid: seededWorkUnitSubject(meta).uid, invocation: { cwd, exec, store, workItem: owner } };
}

type ReviewHandler = typeof handleReviewChunkingResolve | typeof handleReviewLocalPrepare | typeof handleReviewLocalAttest | typeof handleReviewRespond;

it("replays a stored local review approval and makes its singleton head ready to publish", async () => {
  const { cwd, owner, store, git, capture, ownerUid, invocation } = await localReviewCheckout();
  const invoke = async (handler: ReviewHandler, request: unknown) => {
    let output = "";
    const exits: number[] = [];
    await handler("-", {
      resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
      write: text => { output += text; }, setExitCode: code => exits.push(code),
    }, undefined, invocation);
    expect(exits, output).toEqual([]);
    return JSON.parse(output) as unknown;
  };
  const launch = criteriaWalkLaunch(await invoke(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true }),
    "source:implementation.ts");
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, {
    schemaVersion: 1, evaluatorIdentity: "evaluator-1", routingFacts, launch,
  }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const { operationId, operationRef, target } = prepared.payload;
  const finding = frontlineActiveStandardEvidence.expected.dispositionSet.findings[0];
  const attested = LocalAttestCommandEnvelopeSchema.parse(await invoke(handleReviewLocalAttest, {
    ...localReviewResult(prepared.payload, "independent-review", [{
      findingId: finding.findingId, severity: finding.reportedSeverity,
      locus: "implementation.ts:1", evidenceUrlOrId: finding.verificationRefs[0],
    }]), operationRef,
  }));
  expect(attested).toMatchObject({ state: "attested-current", payload: { operationId } });
  if (attested.state !== "attested-current") throw new Error(JSON.stringify(attested));
  const outcome = await createReviewOutcomePort(store, owner).read(operationId);
  if (outcome === null) throw new Error("Expected the stored producer outcome.");
  expect(outcome.value).toMatchObject({
    lane: "standard", source: { sourceId: "delegated-agent" }, outcome: "findings", target,
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: ownerUid, headSha: target.headSha },
  });

  const rubric = STANDARD_REVIEW_RUBRIC_IDENTITY;
  const policyRequest = responsePolicyRequestFixture({ repository: "owner/repository", headSha: target.headSha,
    reviewOperationId: operationId, standardReview: { obligation: "required", reasons: ["sensitive-change-set"],
      rubricVersion: rubric.version, rubricDigest: rubric.digest, retrigger: "full-final", count: 1 } });
  const source = { kind: "attested-local", receiptRef: attested.payload.receiptRef } as const;
  const proposed = printedRespond(await invoke(handleReviewRespond, withReviewReport({
    schemaVersion: 1, source, proposal: {
      severityGatingPolicy: { minorGating: "record-only" },
      findings: [{
        findingId: finding.findingId, sourceVerification: "verified", verifiedSeverity: finding.verifiedSeverity,
        disposition: finding.disposition, verificationRefs: finding.verificationRefs,
        title: "Record the reviewed value", issue: "The exported value has no usage example.",
        rationale: finding.rationale, recommendation: finding.recommendation, openQuestions: [],
      }],
    },
  })));
  if (proposed.state !== "awaiting-approval") throw new Error(JSON.stringify(proposed));
  const dispositions = approveDispositionState({
    proposed: proposed.payload.proposal, approvedBy: identity, approvedAt: frontlineActiveStandardEvidence.expected.approval.approvedAt,
  });
  const { dispositionSet, approval } = dispositions;
  const evidence = createReviewEvidencePort(store, owner);
  const seeded = await evidence.create({
    schemaVersion: 1, dispositionSet, approval, predecessorDispositionSetId: null, successorDispositionSetId: null,
    result: { outcomeKey: operationId, resultDigest: dispositionSet.resultDigest },
    binding: { kind: "singleton", singleton: { workUnit, uid: ownerUid, headSha: target.headSha } },
    responsePolicyRequest: {
      ...policyRequest, frontlineActive: frontlineActiveStandardEvidence.expected.responsePolicyRequest.frontlineActive,
    },
  });
  expect(seeded.value).toMatchObject({ responsePolicyRequest: { lane: "standard", frontlineActive: true } });
  expect(seeded.value.policyProjectionPending).toBeUndefined();
  await capture.markSeeded();

  const prePublication = async () => {
    let output = "";
    const exits: number[] = [];
    await handleReviewPrePublication(workUnit, { selfReview: "settled", changeSet: "-" }, {
      resolveRoot: () => cwd, readText: async () => JSON.stringify(routingFacts),
      write: text => { output += text; }, setExitCode: code => exits.push(code),
    }, undefined, invocation);
    expect(exits, output).toEqual([]);
    return JSON.parse(output) as unknown;
  };
  try {
    const response = printedRespond(await invoke(handleReviewRespond, withReviewReport({
      schemaVersion: 1, source, dispositions, policyRequest,
    })));
    expect(response).toMatchObject({ state: "already-settled", payload: { operationId } });
    if (response.state !== "already-settled") throw new Error(JSON.stringify(response));
    expect(response.payload.policyRequest).toEqual(policyRequest);
    const resolved = await evidence.read(dispositionSet.dispositionSetId);
    expect(resolved?.value.responsePolicyRequest).toEqual(seeded.value.responsePolicyRequest);
    expect(resolved?.value.performance).toMatchObject({ producerId: operationId, producedHeadSha: target.headSha });

    expect(await prePublication()).toMatchObject({
      schemaVersion: 3, ownerUid, headSha: target.headSha, locus: "publication-ready",
    });
    expect((await readStoredSubmissionBoundaryVersioned(cwd, workUnit, { store, owner })).boundary).toMatchObject({
      schemaVersion: 3, ownerUid, headSha: target.headSha, locus: "publication-ready",
    });
    expect(await git("rev-parse", "HEAD")).toBe(target.headSha);
    expect(await git("status", "--porcelain")).toBe("");
  } finally {
    await capture.finish();
  }
}, timeLimit("derived147790ms"));
