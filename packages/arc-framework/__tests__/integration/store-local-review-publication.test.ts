import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { z } from "zod";
import { prePublicationCompositionInput } from "../../src/handlers/review-pre-publication-replay.js";
import {
  handleReviewLocalAttest, handleReviewLocalPrepare, handleReviewPrePublication, handleReviewRespond,
  type ReviewPrePublicationHandlerDependencies,
} from "../../src/handlers/review.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../src/lib/store/default-ports.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { createReviewEvidencePort } from "../../src/lib/store/kinds/review/evidence/access.js";
import { readSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import {
  LocalAttestEnvelopeSchema, LocalPrepareEnvelopeSchema, RespondEnvelopeSchema,
} from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { projectCandidateReviewBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { createPrePublicationCompositionDependencies } from
  "../../src/scripts/review-gate/policy/pre-publication-composition.js";
import { PrePublicationReviewEnvelopeSchema } from "../../src/scripts/review-gate/policy/pre-publication-procedure.js";
import { composePrePublicationReviewRequest } from "../../src/scripts/review-gate/policy/pre-publication-request.js";
import { projectReviewPolicyCommandRequest } from "../../src/scripts/review-gate/policy/review-policy-command-projection.js";
import { ReviewPolicyBoundRequestSchema } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { frontlineActiveStandardEvidence } from "../fixtures/stored-frontline/evidence.js";
import { frontlineCleanOutcome, frontlineSkipDecision } from "../fixtures/stored-frontline/outcomes-and-decisions.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { makeGitExec } from "../helpers/integration.js";
import { setupMultiClone } from "../helpers/multi-clone.js";
import { beginReviewRecordCapture } from "../helpers/review-record-capture.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit, seededWorkUnitSubject } from "../helpers/store/seed-work-unit.js";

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
  const methods = join(system, "methods");
  await mkdir(methods, { recursive: true });
  await writeFile(join(system, "arc-config.yml"), "branch.base: main\nreview.standard_sources: [delegated-agent]\n");
  const activityMethod = "code-review-frontline";
  await writeFile(join(methods, `${activityMethod}.md`),
    `---\nname: ${activityMethod}\ndescription: Advisory review\nactive: true\noverride-active: false\n---\n`);
  await writeFile(join(cwd, ".gitignore"), [join(".arc", "system", ".internal"), join(".arc", "user"), ""].join("\n"));
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "implementation.ts"), "export const value = true;\n");
  await git("add", "implementation.ts");
  await git("commit", "-m", "Implement example");

  await seedStore(cwd, identity, [projectIdentityRecord(projectId)]);
  const { meta } = await seedWorkUnit(cwd, workUnit, {
    identity, branch, bind: cwd, meta: { owner: identity, workClass: "Light", taskList: "tasks-example.md" },
    taskList: "# Task List: Example\n\n### `[x]` **1.1 Implement example**\n",
  });
  const owner = meta.reference.owner;
  const capture = await beginReviewRecordCapture(cwd, "local-review-publication", `refs/arc/work/${seededWorkUnitSubject(meta).uid}`);
  const collected = await collectGitCandidateSubject({ cwd, name: workUnit, baseBranch: "main", exec });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const attestation = createCandidateAttestation({
    workUnit, subject: collected.target.subject, baseRevision: collected.target.revision, attestedBy: identity,
    attestedAt: "2026-10-19T13:00:00Z", verificationEvidenceRef: "test://local-review",
  });
  await seedStore(cwd, identity, [
    { reference: recordReferences["review/candidate"](owner), content: JSON.stringify({
      schemaVersion: 1, semanticsVersion: "candidate-attestation/v1", subject: collected.target.subject,
      attestation, transitions: [], lineageAttestations: [],
    }) },
    { reference: recordReferences["review/integration-boundary"](owner), content: JSON.stringify(projectCandidateReviewBoundary({
      workUnit, candidateId: attestation.candidateId, candidateSubjectDigest: attestation.subjectDigest,
    }, 2)) },
    { reference: recordReferences["review/outcome"](owner, frontlineCleanOutcome.expected.attemptId),
      content: frontlineCleanOutcome.bytes },
    { reference: recordReferences["review/decision"](owner, reviewDecisionKey(frontlineSkipDecision.expected)),
      content: frontlineSkipDecision.bytes },
  ]);
  const store = createRefStore(createDefaultRefStorePorts({ checkoutRoot: cwd, backingRepository: async () => null }));
  return { cwd, exec, git, owner, store, capture, attestation, invocation: { cwd, exec, store, workItem: owner } };
}

type ReviewHandler = typeof handleReviewLocalPrepare | typeof handleReviewLocalAttest | typeof handleReviewRespond;

it("replays a stored local review approval and makes the same Candidate ready to publish", async () => {
  const { cwd, owner, store, git, capture, attestation, invocation } = await localReviewCheckout();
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
  const prepared = LocalPrepareEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, {
    schemaVersion: 1, evaluatorIdentity: "evaluator-1", routingFacts,
  }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const { operationId, operationRef, target } = prepared.payload;
  const finding = frontlineActiveStandardEvidence.expected.dispositionSet.findings[0];
  const attested = LocalAttestEnvelopeSchema.parse(await invoke(handleReviewLocalAttest, {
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
    lineage: { kind: "candidate", candidateId: attestation.candidateId },
  });

  const compositionDependencies = createPrePublicationCompositionDependencies(invocation);
  const compose: ReviewPrePublicationHandlerDependencies["compose"] = (_root, input, judgment) =>
    composePrePublicationReviewRequest(prePublicationCompositionInput(input.name, judgment), compositionDependencies);
  const approvalPolicy = (composition: Awaited<ReturnType<typeof compose>>) => {
    if (composition.status !== "composed") throw new Error(JSON.stringify(composition));
    const { standard } = composition.request;
    return projectReviewPolicyCommandRequest(z.object(ReviewPolicyBoundRequestSchema.unwrap().shape).parse(standard));
  };
  const initial = await composePrePublicationReviewRequest({
    workUnit, selfReview: "settled", changeSet: routingFacts,
  }, compositionDependencies);
  const source = { kind: "attested-local", receiptRef: attested.payload.receiptRef } as const;
  const proposed = RespondEnvelopeSchema.parse(await invoke(handleReviewRespond, withReviewReport({
    schemaVersion: 1, source, proposal: {
      proposedVerification: "full", severityGatingPolicy: { minorGating: "record-only" },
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
    binding: { kind: "candidate", candidate: { workUnit, candidateId: attestation.candidateId } },
    responsePolicyRequest: {
      ...approvalPolicy(initial), frontlineActive: frontlineActiveStandardEvidence.expected.responsePolicyRequest.frontlineActive,
    },
  });
  expect(seeded.value).toMatchObject({ responsePolicyRequest: { lane: "standard", frontlineActive: true } });
  expect(seeded.value.policyProjectionPending).toBeUndefined();
  await capture.markSeeded();

  const prePublication = async (composeRequest?: typeof compose) => {
    let output = "";
    const exits: number[] = [];
    await handleReviewPrePublication(workUnit, { selfReview: "settled", changeSet: "-" }, {
      resolveRoot: () => cwd, readText: async () => JSON.stringify(routingFacts),
      write: text => { output += text; }, setExitCode: code => exits.push(code),
      ...(composeRequest === undefined ? {} : { compose: composeRequest }),
    }, undefined, invocation);
    expect(exits, output).toEqual([]);
    return PrePublicationReviewEnvelopeSchema.parse(JSON.parse(output));
  };
  try {
    let policyRequest: ReturnType<typeof approvalPolicy> | undefined;
    const pending = await prePublication(async (root, input, judgment) => {
      const composition = await compose(root, input, judgment);
      if (composition.status !== "composed") throw new Error(JSON.stringify(composition));
      expect(composition.request.standard.standardReview.reasons).not.toContain("frontline-inactive");
      expect(composition.request.standard.frontlineActive).toBe(false);
      policyRequest = approvalPolicy(composition);
      return composition;
    });
    if (pending.nextAction.kind !== "continue-pre-publication-review" || pending.nextAction.responseSource === undefined) {
      throw new Error(JSON.stringify(pending));
    }
    if (policyRequest === undefined) throw new Error("Expected a composed standard review request.");
    expect(pending.nextAction).toMatchObject({ responseOperationId: operationId, responseSource: source });
    const response = RespondEnvelopeSchema.parse(await invoke(handleReviewRespond, withReviewReport({
      schemaVersion: 1, source: pending.nextAction.responseSource,
      dispositions,
      policyRequest,
    })));
    expect(response).toMatchObject({ state: "already-settled", payload: { operationId } });
    if (response.state !== "already-settled") throw new Error(JSON.stringify(response));
    expect(response.payload.policyRequest).toEqual(policyRequest);
    const resolved = await evidence.read(dispositionSet.dispositionSetId);
    expect(resolved?.value.responsePolicyRequest).toEqual(seeded.value.responsePolicyRequest);
    expect(resolved?.value.performance).toMatchObject({ producerId: operationId, producedHeadSha: target.headSha });

    expect(await prePublication()).toMatchObject({
      candidateId: attestation.candidateId, locus: "candidate-publish-ready", target,
    });
    expect((await readSubmissionBoundaryVersioned(cwd, workUnit, { store, owner })).boundary).toMatchObject({
      candidateId: attestation.candidateId, locus: "candidate-publish-ready",
    });
    expect(await git("rev-parse", "HEAD")).toBe(target.headSha);
    expect(await git("status", "--porcelain")).toBe("");
  } finally {
    await capture.finish();
  }
}, 60_000);
