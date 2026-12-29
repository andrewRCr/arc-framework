/** Unit coverage for the Candidate applicability command adapter. */

import { describe, expect, it } from "vitest";

import { canonicalDigest } from "../../../src/lib/kernel/canonical/canonical-json.js";
import { createCandidateSubjectSnapshot } from "../../../src/lib/work-unit/candidate-attestation.js";
import { handleCandidateApplicabilityResolve } from "../../../src/handlers/candidate.js";
import { CandidateSubjectUncollectableError } from "../../../src/lib/work-unit/git-candidate-subject.js";
import { OwnerIdentitySchema, recordReferences } from "../../../src/lib/store/identity.js";
import { StoreRefusalError } from "../../../src/lib/store/refusal-error.js";
import { ReviewOwnerSelectionError } from "../../../src/lib/store/kinds/review/errors.js";
import { createProjectIdentityReader, ProjectIdentityError } from "../../../src/lib/store/project-identity.js";
import { createReviewHarness } from "../../helpers/store/review-harness.js";
import { classifyReviewContributionApplicability } from
  "../../../src/scripts/review-gate/policy/review-contribution-applicability.js";

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);

function makeRequest() {
  const subject = createCandidateSubjectSnapshot([{
    path: "src/example.ts",
    mode: "100644",
    digest: canonicalDigest({ source: "candidate" }),
    treatment: "reviewable",
  }]);
  return {
    schemaVersion: 1 as const,
    expectedRecordVersion: canonicalDigest({ version: 1 }),
    candidateId: canonicalDigest({ candidate: 1 }),
    priorTarget: { revision: SHA_A, subject },
    currentTarget: { revision: SHA_B, subject },
    currentBase: SHA_B,
    projectionDigest: canonicalDigest({ projection: 1 }),
    residualDigest: canonicalDigest({ residual: 1 }),
    selectedBy: "andrew",
    choice: "covered" as const,
  };
}

function makeReviewRequest(priorAttemptId = "attempt-prior") {
  const selector = {
    schemaVersion: 1 as const,
    repositoryId: "repository-1",
    repository: "owner/repository",
    pullRequest: 42,
    lane: "standard" as const,
    sourceId: "codex-pr",
    priorAttemptId,
    priorHead: SHA_A,
    currentHead: SHA_B,
    priorBase: SHA_A,
    currentBase: SHA_B,
  };
  const projection = classifyReviewContributionApplicability(selector, {
    endpoints: {
      before: {
        predecessor: { head: SHA_A, tree: "1".repeat(40) },
        member: { head: SHA_A, tree: "2".repeat(40) },
      },
      after: {
        predecessor: { head: SHA_B, tree: "3".repeat(40) },
        member: { head: SHA_B, tree: "4".repeat(40) },
      },
    },
    proof: {
      status: "refused",
      reason: "contribution-diverged",
      paths: ["packages/arc-framework/src/example.ts"],
    },
  });
  if (projection.state !== "decision-required") throw new Error("expected review applicability decision");
  return {
    kind: "review-applicability-selection" as const,
    offer: {
      schemaVersion: 1 as const,
      kind: "review-applicability-selection" as const,
      workUnitId: "example",
      expectedRecordVersion: canonicalDigest({ version: 2 }),
      candidateId: canonicalDigest({ candidate: 2 }),
      projection,
      choices: ["covered", "review-required"] as const,
      interactionText: "Choose whether the exact residual is already covered or requires review.",
    },
    selection: {
      selectedBy: "andrew",
      selectedAt: "2026-08-24T04:00:00.000Z",
      choice: "covered" as const,
    },
  };
}

function makeReviewBatchRequest() {
  const first = makeReviewRequest("attempt-first");
  const second = makeReviewRequest("attempt-second");
  return {
    kind: "review-applicability-selection-batch" as const,
    offer: {
      schemaVersion: first.offer.schemaVersion,
      kind: "review-applicability-selection-batch" as const,
      workUnitId: first.offer.workUnitId,
      expectedRecordVersion: first.offer.expectedRecordVersion,
      candidateId: first.offer.candidateId,
      projections: [first.offer.projection, second.offer.projection],
      choices: first.offer.choices,
      interactionText: first.offer.interactionText,
    },
    selection: first.selection,
  };
}

describe("handleCandidateApplicabilityResolve", () => {
  it("parses one strict request and emits the validated service result", async () => {
    const output: string[] = [];
    const request = makeRequest();

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      resolveCompletedWorkUnits: async () => ["example"],
      readText: async () => JSON.stringify(request),
      execute: async (_root, _name, parsed) => {
        if ("kind" in parsed) throw new Error("expected Candidate target applicability input");
        return {
          schemaVersion: 1,
          mode: "candidate-applicability-resolve",
          state: "resolved",
          nextAction: "continue",
          candidateId: parsed.candidateId,
          choice: parsed.choice,
        };
      },
      write: (text) => output.push(text),
      setExitCode: () => undefined,
    });

    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "resolved",
      nextAction: "continue",
      candidateId: request.candidateId,
      choice: "covered",
    });
  });

  it("passes one complete review-applicability offer to the existing Candidate write seam", async () => {
    const output: string[] = [];
    const executed: unknown[] = [];
    const request = makeReviewRequest();

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      resolveCompletedWorkUnits: async () => ["example"],
      readText: async () => JSON.stringify(request),
      execute: async (_root, _name, parsed) => {
        executed.push(parsed);
        return {
          schemaVersion: 1,
          mode: "review-applicability-resolve",
          state: "resolved",
          nextAction: "continue",
          candidateId: request.offer.candidateId,
          choice: request.selection.choice,
        };
      },
      write: (text) => output.push(text),
      setExitCode: () => undefined,
    });

    expect(executed).toEqual([request]);
    expect(JSON.parse(output.join(""))).toMatchObject({
      mode: "review-applicability-resolve",
      state: "resolved",
      nextAction: "continue",
      choice: "covered",
    });
  });

  it("passes one complete batch offer to the Candidate write seam", async () => {
    const output: string[] = [];
    const executed: unknown[] = [];
    const request = makeReviewBatchRequest();

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      resolveCompletedWorkUnits: async () => ["example"],
      readText: async () => JSON.stringify(request),
      execute: async (_root, _name, parsed) => {
        executed.push(parsed);
        return {
          schemaVersion: 1,
          mode: "review-applicability-resolve",
          state: "resolved",
          nextAction: "continue",
          candidateId: request.offer.candidateId,
          choice: request.selection.choice,
        };
      },
      write: (text) => output.push(text),
      setExitCode: () => undefined,
    });

    expect(executed).toEqual([request]);
    expect(JSON.parse(output.join(""))).toMatchObject({
      mode: "review-applicability-resolve",
      state: "resolved",
      nextAction: "continue",
      choice: "covered",
    });
  });

  it("refuses a Candidate mutation owned by a different active work unit", async () => {
    const output: string[] = [];
    const exitCodes: number[] = [];

    await handleCandidateApplicabilityResolve("completed-example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "owned", workUnit: "active-owner" }),
      readText: async () => JSON.stringify(makeRequest()),
      execute: async () => ({
        schemaVersion: 1,
        mode: "candidate-applicability-resolve",
        state: "resolved",
        nextAction: "continue",
        candidateId: canonicalDigest({ candidate: 1 }),
        choice: "covered",
      }),
      write: (text) => output.push(text),
      setExitCode: (code) => exitCodes.push(code),
    });

    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "active-work-unit-mismatch",
    });
    expect(exitCodes).toEqual([1]);
  });

  it("refuses an ownerless Candidate mutation without completed-lineage authority", async () => {
    const output: string[] = [];
    const exitCodes: number[] = [];

    await handleCandidateApplicabilityResolve("incomplete-example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      resolveCompletedWorkUnits: async () => [],
      readText: async () => JSON.stringify(makeRequest()),
      execute: async () => ({
        schemaVersion: 1,
        mode: "candidate-applicability-resolve",
        state: "resolved",
        nextAction: "continue",
        candidateId: canonicalDigest({ candidate: 1 }),
        choice: "covered",
      }),
      write: (text) => output.push(text),
      setExitCode: (code) => exitCodes.push(code),
    });

    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "active-work-unit-mismatch",
    });
    expect(exitCodes).toEqual([1]);
  });

  it("carries a native refusal from the mutation-owner check with its repair, and continues once repaired", async () => {
    const output: string[] = [];
    const request = makeRequest();
    const refusal = { code: "state-unresolvable" as const, class: "recoverable" as const, historyRefs: [],
      condition: "The work unit's locus record's objects are missing.",
      remedy: { text: "Restore or fetch the missing record objects, then retry the read." } };
    const resolved = { schemaVersion: 1, mode: "candidate-applicability-resolve", state: "resolved", nextAction: "continue",
      candidateId: request.candidateId, choice: request.choice } as const;
    let repaired = false;
    const dependencies = {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => {
        if (!repaired) throw new StoreRefusalError(refusal, true);
        return { status: "owned" as const, workUnit: "example" };
      },
      readText: async () => JSON.stringify(request),
      execute: async () => resolved,
      write: (text: string) => output.push(text),
      setExitCode: () => undefined,
    };

    await handleCandidateApplicabilityResolve("example", "-", undefined, dependencies);
    expect(JSON.parse(output.join(""))).toEqual({ schemaVersion: 1, mode: "candidate-applicability-resolve",
      state: "execution-unavailable", nextAction: "stop", reason: "active-work-unit-unavailable", detail: refusal.condition,
      remedy: { invariant: refusal.condition, text: expect.stringContaining(refusal.remedy.text),
        argv: ["arc", "candidate", "applicability", "resolve", "example", "-"], stdin: request } });
    output.length = 0;
    repaired = true;
    await handleCandidateApplicabilityResolve("example", "-", undefined, dependencies);
    expect(JSON.parse(output.join(""))).toEqual(resolved);
  });

  it("names a missing project ID that stops the resolution with its port's repair, and resolves once the clone holds it", async () => {
    const output: string[] = [];
    const request = makeRequest();
    const identity = await createProjectIdentityReader(createReviewHarness().store)().then(() => null, (error: unknown) => error);
    if (!(identity instanceof ProjectIdentityError)) throw new Error("Expected the identity port to refuse a clone with no project ID");
    const resolved = { schemaVersion: 1, mode: "candidate-applicability-resolve", state: "resolved", nextAction: "continue",
      candidateId: request.candidateId, choice: request.choice } as const;
    let repaired = false;
    const dependencies = {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "owned" as const, workUnit: "example" }),
      readText: async () => JSON.stringify(request),
      execute: async () => { if (!repaired) throw identity; return resolved; },
      write: (text: string) => output.push(text),
      setExitCode: () => undefined,
    };

    await handleCandidateApplicabilityResolve("example", "-", undefined, dependencies);
    expect(JSON.parse(output.join(""))).toEqual({ schemaVersion: 1, mode: "candidate-applicability-resolve",
      state: "execution-unavailable", nextAction: "stop", reason: "execution-failed", detail: identity.failure.reason,
      remedy: { invariant: identity.failure.reason, text: expect.stringContaining(identity.failure.remedy.text),
        argv: ["arc", "candidate", "applicability", "resolve", "example", "-"], stdin: request } });
    output.length = 0;
    repaired = true;
    await handleCandidateApplicabilityResolve("example", "-", undefined, dependencies);
    expect(JSON.parse(output.join(""))).toEqual(resolved);
  });

  it("rechecks checkout authority before the service mutation boundary", async () => {
    const output: string[] = [];
    const exitCodes: number[] = [];
    let ownerResolution = 0;
    let mutationApplied = false;

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => {
        ownerResolution += 1;
        return ownerResolution === 1
          ? { status: "owned", workUnit: "example" }
          : { status: "unavailable" };
      },
      readText: async () => JSON.stringify(makeRequest()),
      execute: async (_root, _name, _request, _interaction, requireMutationOwner) => {
        await requireMutationOwner();
        mutationApplied = true;
        return {
          schemaVersion: 1,
          mode: "candidate-applicability-resolve",
          state: "resolved",
          nextAction: "continue",
          candidateId: canonicalDigest({ candidate: 1 }),
          choice: "covered",
        };
      },
      write: (text) => output.push(text),
      setExitCode: (code) => exitCodes.push(code),
    });

    expect(mutationApplied).toBe(false);
    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "execution-failed",
    });
    expect(exitCodes).toEqual([1]);
  });

  it("carries the cause and the act that clears it when no subject can be collected", async () => {
    const output: string[] = [];
    const exitCodes: number[] = [];

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      resolveCompletedWorkUnits: async () => ["example"],
      readText: async () => JSON.stringify(makeRequest()),
      execute: async () => {
        throw new CandidateSubjectUncollectableError(
          "merge-base-ambiguous",
          "The branch and its base leave two equally good ancestors.",
        );
      },
      write: (text) => output.push(text),
      setExitCode: (code) => exitCodes.push(code),
    });

    // The cause is produced one frame away, and a bare failure discards it along with the only thing that
    // clears it — re-running the same resolution reads the same history and stops the same way.
    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "execution-failed",
      detail: "The branch and its base leave two equally good ancestors.",
      remedy: {
        invariant: "An applicability selection binds what the branch contributes over one base, which a history "
          + "leaving two equally good ancestors does not name.",
        text: expect.any(String),
        argv: ["arc", "integrate", "checkpoint", "example"],
      },
    });
    expect(exitCodes).toEqual([1]);
  });

  it.each([
    ["a store keeping state off the branch", true],
    ["an in-repo store", false],
  ])("carries %s's refusal and its repair as the failure's cause only off the branch", async (_label, offBranch) => {
    const output: string[] = [];
    const request = makeRequest();
    const refusal = { code: "state-unresolvable" as const, class: "recoverable" as const, historyRefs: [],
      reference: recordReferences["review/candidate"](OwnerIdentitySchema.parse({ type: "work-item", name: "example",
        uid: "00000000-0000-4000-8000-000000000001" })),
      condition: "The stored record's objects are missing.",
      remedy: { text: "Restore or fetch the missing record objects, then retry the read." } };

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      resolveCompletedWorkUnits: async () => ["example"],
      readText: async () => JSON.stringify(request),
      execute: async () => { throw new StoreRefusalError(refusal, offBranch); },
      write: (text) => output.push(text),
      setExitCode: () => undefined,
    });

    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "execution-failed",
      ...(offBranch ? { detail: refusal.condition, remedy: { invariant: refusal.condition,
        text: expect.stringContaining(refusal.remedy.text), argv: ["arc", "candidate", "applicability", "resolve", "example", "-"],
        stdin: request } } : {}),
    });
  });

  it.each([
    ["a native inventory refusal", true],
    ["an in-repo inventory failure", false],
  ])("carries the ownership check's cause and repair from %s only off the branch, and continues once repaired",
    async (_label, offBranch) => {
      const output: string[] = [];
      const request = makeRequest();
      const condition = "The completed design-unit inventory is incomplete. Metadata for `other` is malformed.";
      const resolved = { schemaVersion: 1, mode: "candidate-applicability-resolve", state: "resolved", nextAction: "continue",
        candidateId: request.candidateId, choice: request.choice } as const;
      let repaired = false;
      const dependencies = {
        resolveRoot: () => "/repo",
      checkVehicle: async () => null,
        resolveMutationOwner: async () => ({ status: "unowned" as const }),
        resolveCompletedWorkUnits: async () => {
          if (repaired) return ["example"];
          throw offBranch ? new ReviewOwnerSelectionError("corrupt-state", condition,
            { text: "Repair the completed design units' metadata, then retry." }) : new Error(condition);
        },
        readText: async () => JSON.stringify(request),
        execute: async () => resolved,
        write: (text: string) => output.push(text),
        setExitCode: () => undefined,
      };

      await handleCandidateApplicabilityResolve("example", "-", undefined, dependencies);
      expect(JSON.parse(output.join(""))).toEqual({ schemaVersion: 1, mode: "candidate-applicability-resolve",
        state: "execution-unavailable", nextAction: "stop", reason: "active-work-unit-unavailable",
        ...(offBranch ? { detail: condition, remedy: { invariant: condition, text: expect.stringContaining("Repair the "
          + "completed design units' metadata, then retry."), argv: ["arc", "candidate", "applicability", "resolve", "example",
          "-"], stdin: request } } : {}) });
      repaired = true;
      output.length = 0;
      await handleCandidateApplicabilityResolve("example", "-", undefined, dependencies);
      expect(JSON.parse(output.join(""))).toEqual(resolved);
    });

  it("carries a work-item selection the command cannot use as its cause and repair", async () => {
    const output: string[] = [];
    const remedy = { text: "Run the command from its checkout." };

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      resolveCompletedWorkUnits: async () => ["example"],
      readText: async () => JSON.stringify(makeRequest()),
      execute: async () => {
        throw new ReviewOwnerSelectionError("invalid-input", "`example` is not a completed design unit.", remedy);
      },
      write: (text) => output.push(text),
      setExitCode: () => undefined,
    });

    expect(JSON.parse(output.join(""))).toMatchObject({ reason: "execution-failed",
      detail: "`example` is not a completed design unit.", remedy: { text: expect.stringContaining(remedy.text) } });
  });

  it("keeps an ordinary execution failure closed, with no cause to carry", async () => {
    const output: string[] = [];
    const exitCodes: number[] = [];

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      resolveCompletedWorkUnits: async () => ["example"],
      readText: async () => JSON.stringify(makeRequest()),
      execute: async () => { throw new Error("Candidate mutation refused: active-work-unit-mismatch"); },
      write: (text) => output.push(text),
      setExitCode: (code) => exitCodes.push(code),
    });

    // The control: a failure the merge cannot clear must not inherit the merge's remedy.
    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "execution-failed",
    });
    expect(exitCodes).toEqual([1]);
  });

  it("returns the closed unavailable result outside an ARC project", async () => {
    const output: string[] = [];
    const exitCodes: number[] = [];

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => null,
      write: (text) => output.push(text),
      setExitCode: (code) => exitCodes.push(code),
    });

    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "project-root-unavailable",
    });
    expect(exitCodes).toEqual([1]);
  });

  it("returns the closed invalid-input result for malformed JSON", async () => {
    const output: string[] = [];
    const exitCodes: number[] = [];

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      readText: async () => "not json",
      write: (text) => output.push(text),
      setExitCode: (code) => exitCodes.push(code),
    });

    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "invalid-input",
      nextAction: "correct-input",
    });
    expect(exitCodes).toEqual([1]);
  });

  it("closes an invalid service result instead of exposing it", async () => {
    const output: string[] = [];
    const exitCodes: number[] = [];

    await handleCandidateApplicabilityResolve("example", "-", undefined, {
      resolveRoot: () => "/repo",
      checkVehicle: async () => null,
      resolveMutationOwner: async () => ({ status: "unowned" }),
      resolveCompletedWorkUnits: async () => ["example"],
      readText: async () => JSON.stringify(makeRequest()),
      execute: async () => ({ state: "invented" }),
      write: (text) => output.push(text),
      setExitCode: (code) => exitCodes.push(code),
    });

    expect(JSON.parse(output.join(""))).toEqual({
      schemaVersion: 1,
      mode: "candidate-applicability-resolve",
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "invalid-service-result",
    });
    expect(exitCodes).toEqual([1]);
  });
});
