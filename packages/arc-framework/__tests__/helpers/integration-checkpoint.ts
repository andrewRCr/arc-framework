/** Shared operational fixture for singleton integration checkpoint verdicts. */

import type { IntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import type { RequiredCheck, RequiredChecksObservationResult } from "../../src/scripts/review-gate/checks-await.js";
import type { HostHoldPorts } from "../../src/scripts/review-gate/host-hold.js";
import type { HostMergeReading } from "../../src/scripts/review-gate/host-merge-verdict.js";
import type { CheckpointChecks } from "../../src/scripts/integration/checkpoint-host-merge.js";
import type { MergeHostPort } from "../../src/scripts/integration/merge-host.js";
import { composeCanonicalSettlementPlan } from "../../src/scripts/integration/settlement-plan.js";

const oid = (character: string): string => character.repeat(40);
const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;

const observed = { schemaVersion: 1, mode: "review-checks-observe", repository: "owner/repo", pullRequest: 42,
  headSha: oid("c") } as const;

/** a check reading of the fixture's head, as the observation gives it for these checks */
export function checkReading(state: "green" | "failed" | "pending", checks: RequiredCheck[] = [{ name: "CI", state }]):
RequiredChecksObservationResult {
  switch (state) {
    case "green": return { ...observed, state, nextAction: "complete", checks };
    case "failed": return { ...observed, state, nextAction: "stop", checks };
    case "pending": return { ...observed, state, nextAction: "retry", checks, diagnosticFailures: [] };
  }
}

/** a check reading as a checkpoint shows it */
export function checkSummary(checks: RequiredChecksObservationResult): CheckpointChecks["summary"] {
  if (checks.state === "stale-target" || checks.state === "target-mismatch") throw new Error("The composition refuses this reading.");
  return { requiredChecks: checks.state, checkEvidence: checks.checks,
    ...("detail" in checks && checks.detail !== undefined ? { requiredChecksDetail: checks.detail } : {}) };
}

/** the read a composition hands on for its last step, which gives this reading */
export function checksReader(checks: RequiredChecksObservationResult): () => Promise<CheckpointChecks> {
  return async () => ({ checkReading: checks, summary: checkSummary(checks) });
}

/** a host that answers its verdict and refuses every other read a case does not arrange */
export function hostAnswering(reading: HostMergeReading, overrides: Partial<HostHoldPorts> = {}): HostHoldPorts {
  const unexpected = (read: string) => async () => { throw new Error(`Nothing here needs ${read}.`); };
  return {
    verdict: { read: async () => reading },
    checks: { emptyRollupRequiresReport: true, resolveRepository: unexpected("another check reading"),
      readHead: unexpected("the head"), readRequiredChecks: unexpected("the checks"), readObservedChecks: unexpected("other checks") },
    review: { read: unexpected("the host's review") },
    rules: { read: unexpected("the branch's rules") },
    threads: { readOpen: unexpected("the open threads") },
    wait: async () => {},
    ...overrides,
  };
}

/** a host that allows the merge, for a checkpoint or for the merge command, under no merge lock */
export const allowingHost: MergeHostPort = {
  openPorts: () => hostAnswering({ state: "read", verdict: "allowed", draft: false, rebaseable: true, baseRef: "main" }),
  readMergeLock: async () => "none",
  readHeadContainsBase: async () => false,
};

export function checkpointDependencies(): IntegrationCheckpointDependencies {
  return {
    boundarySchemaVersion: 1,
    // no merge left unpushed, so a case spreading a production composition under these reads none from its Git
    readUnpublishedReconcile: async () => null,
    readDrift: async () => ({
      mode: "authoritative",
      verdict: "reconcile",
      state: "diverged",
      ahead: 2,
      behind: 1,
      base: "main",
      baseOid: oid("b"),
      headOid: oid("c"),
      movement: "overlapping",
      integrationEvidence: {
        coverage: "complete",
        scannedCommitCount: 1,
        events: [],
        unclassifiedCommitCount: 0,
        truncated: false,
        limitations: [],
      },
      overlap: { status: "available", substantivePaths: ["src/example.ts"], regenerablePaths: [] },
      register: { kind: "attention", text: "Base moved." },
    }),
    readMovementObservation: async () => ({
      feasibility: { state: "clean", base: oid("b"), head: oid("c") },
      admission: {
        state: "mergeable",
        repository: "owner/repo",
        changeRequest: 42,
        baseRef: "main",
        base: oid("b"),
        head: oid("c"),
      },
    }),
    classifyDeliveryDrift: async () => ({ status: "not-applicable" }),
    readLifecycle: async () => ({
      workUnit: SlugSchema.parse("example"),
      storageVersion: oid("c"),
      archiveCadence: "manual",
      state: "integrating",
      position: { phase: "Integrating", location: "active" },
      artifactFacts: [],
      complete: true,
    }),
    readCandidate: async () => ({
      status: "current",
      candidateId: digest("c"),
      recognizedRevision: oid("c"),
      implementationChanged: false,
      convergenceVerification: "satisfied",
      convergenceScope: null,
    }),
    composeCandidateApplicabilityResolutionSelector: async () => {
      throw new Error("a current Candidate does not require an applicability selector");
    },
    readCandidatePublication: async () => ({ status: "current" as const }),
    readDeliveryTerminalRemedy: async () => null,
    composeDelivery: async () => ({ status: "not-applicable" }),
    readShippedDeliveryPublicationCommit: async () => ({ status: "none" }),
    hostMerge: allowingHost,
    resolveMergeMethod: async (_repository, stackPosition) => ({
      schemaVersion: 1,
      mode: "review-merge-method-resolve",
      repository: "owner/repo",
      stackPosition,
      state: "validated",
      nextAction: "use-method",
      method: "merge",
      allowedMethods: ["merge"],
      policyFingerprint: digest("d"),
    }),
    composeReady: async ({ lifecycle }) => ({
      readChecks: checksReader(checkReading("green")),
      approvedHead: oid("c"),
      candidateTailDiff: {
        fromRevision: oid("a"),
        throughRevision: oid("c"),
        reference: `${oid("a")}..${oid("c")}`,
      },
      requirementSummary: { conclusion: "satisfied", requirements: [] },
      statusSummary: {
        lifecycle,
        changeRequest: {
          repository: "owner/repo",
          pullRequest: 42,
          baseRef: "main",
          headRef: "feat/example",
          headSha: oid("c"),
          state: "open",
        },
        requiredChecks: "green",
      },
    }),
    composeSettlementPlan: async () => composeCanonicalSettlementPlan([]),
    createHandle: async () => ({
      status: "created",
      handle: `checkpoint-v1:${oid("c")}:${digest("e")}`,
    }),
  };
}
