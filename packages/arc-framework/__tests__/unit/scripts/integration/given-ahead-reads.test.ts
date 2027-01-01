/** what the merge command's own reads tell the conditions on a merge given ahead, and that none of it is printed */
import { expect, it } from "vitest";
import { formatErrandMergeResult } from "../../../../src/handlers/errand-merge.js";
import { parseGivenAheadSettings } from "../../../../src/lib/merge-given-ahead/settings.js";
import { readApprovedMerge } from "../../../../src/scripts/integration/errand-merge.js";
import { checkGivenAheadConditions, type GivenAheadPorts } from "../../../../src/scripts/integration/given-ahead-conditions.js";
import { composeGivenAheadInput } from "../../../../src/scripts/integration/given-ahead-reads.js";
import type { RequiredCheckRead, RequiredChecksObservationResult } from "../../../../src/scripts/review-gate/checks-await.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { approvedErrand, type ErrandArranged } from "../../../helpers/approved-errand.js";
import { allowed, BASE, digest, planned } from "../../../helpers/approved-merge.js";
import { behind, branchRules, explaining, held, missingReview, observed, running } from "../../../helpers/host-merge-answers.js";
import { checkReading } from "../../../helpers/integration-checkpoint.js";

const terms = parseGivenAheadSettings("merge.given_ahead: true\nmerge.given_ahead_excluded_paths: []\n");
if (terms.state !== "on") throw new Error("Expected settings that let a merge be given ahead.");
const shown = { termsDigest: terms.termsDigest, baseBranch: "main", method: "merge", policyFingerprint: digest("d") } as const;
const reviewed: ReviewClosure = { blockers: [], retired: [],
  codeBar: { completeProducerId: "pass-2", throughProducerId: "pass-2", critical: 0, major: 0, localFixReads: false } };
const ports: GivenAheadPorts = {
  readSettings: async () => terms,
  readChange: async () => ({ kind: "read", paths: ["src/a.ts"], size: { kind: "known", metrics: { lines: 4, files: 1 } } }),
  readRequiredChecks: async () => ["CI"],
  readHostReview: async () => ({ state: "clear" }),
  readOverlap: async () => ({ state: "clean", items: 2, fetch: { status: "done" } }),
};
const succeeded: RequiredChecksObservationResult = { ...observed, state: "green", nextAction: "complete", checks: [{ name: "CI", state: "green" }], succeeded: ["CI"] };

/** an approved Errand whose merge meets every condition, but for what a case arranges */
function givenAhead({ overrides, ...arranged }: ErrandArranged = {}) {
  const errand = approvedErrand({ checks: () => succeeded, ...arranged, overrides: { readClosure: async () => reviewed, ...overrides } });
  const conditions = async () => {
    const read = await readApprovedMerge({ submitted: errand.request, completed: errand.request }, errand.dependencies);
    if (read.stopped !== undefined) throw new Error(`The merge stopped before its lock: ${read.stopped.detail}`);
    return checkGivenAheadConditions(composeGivenAheadInput(read, shown, true), ports);
  };
  return { ...errand, conditions };
}

it("gives the conditions everything the merge command read, without lifting the lock", async () => {
  const { host, conditions } = givenAhead();
  expect((await conditions()).evidence).toEqual({ settings: BASE, method: digest("d"), paths: 1, size: 4, review: "pass-2", checks: 1, hostReview: 0, overlap: 2 });
  expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
});

it("fails the method alone for a policy that changed while the method still holds", async () => {
  const { dependencies, conditions } = givenAhead();
  const { resolveMergeMethod } = dependencies;
  dependencies.resolveMergeMethod = async (repository, baseRef) => {
    const resolved = await resolveMergeMethod(repository, baseRef);
    return resolved.state === "validated" ? { ...resolved, policyFingerprint: digest("9") } : resolved;
  };
  expect((await conditions()).conditions).toMatchObject({ method: { state: "failed", reason: "policy-changed" }, settings: { state: "passed" } });
});

it.each([
  { state: "failed", answer: { state: "failed", reason: "check-failed" } },
  { state: "pending", answer: { state: "unread", reason: "checks-pending" } },
] as const)("goes by a reading that is $state though the host allows the merge", async ({ state, answer }) => {
  const { conditions } = givenAhead({ checks: () => checkReading(state), ports: branchRules({}) });
  expect((await conditions()).conditions.checks).toMatchObject(answer);
});

it.each([
  { name: "a check that was skipped since", later: [{ name: "CI", state: "green", succeeded: false }], answer: { state: "failed", reason: "none-succeeded" } },
  { name: "a check that succeeded again", later: [{ name: "CI", state: "green", succeeded: true }, { name: "Lint", state: "green", succeeded: true }],
    answer: { state: "passed", evidence: 2 } },
] as { name: string; later: RequiredCheckRead[]; answer: object }[])("goes by the later reading the host's answer went by, with $name", async ({ later, answer }) => {
  const { conditions } = givenAhead({ verdict: ({ verdicts }) => verdicts === 1 ? held : allowed, ports: explaining({}, later) });
  expect((await conditions()).conditions.checks).toMatchObject(answer);
});

it.each([
  { name: "is sent", arranged: {} },
  { name: "is sent past a check the host lets by", arranged: { checks: () => checkReading("pending"), ports: branchRules({}) } },
  { name: "is sent after a hold that cleared", arranged: { verdict: ({ verdicts }) => verdicts === 1 ? held : allowed, ports: explaining() } },
  { name: "waits for a check", arranged: { verdict: () => held, ports: explaining({}, [running]) } },
  { name: "waits for a review", arranged: { verdict: () => held, ports: missingReview } },
  { name: "is refused by the host", arranged: { refusal: "The host refused it." } },
  { name: "needs its base merged in", arranged: { verdict: () => behind } },
  { name: "is refused after its base moved", arranged: { refusal: "The base moved.", overrides: { readFinalPlan: async (asked, refusal) => {
    const plan = planned(asked), base = "a".repeat(40);
    return refusal === undefined ? plan : { ...plan, baseOid: base, observation: { ...plan.observation,
      feasibility: { state: "clean", base, head: asked.headSha }, admission: { ...plan.observation.admission, base } } };
  } } } },
] as { name: string; arranged: ErrandArranged }[])("prints the same result whatever the facts kept for the conditions say, where the merge $name", async ({ arranged }) => {
  const print = async (fetched: string, policy: string, checks: RequiredChecksObservationResult) => {
    const { dependencies, merge } = approvedErrand({ checks: () => checks, ...arranged });
    const { readFinalPlan, resolveMergeMethod } = dependencies;
    dependencies.readFinalPlan = async (asked, refusal) => {
      const final = await readFinalPlan(asked, refusal);
      return final.status === "available" ? { ...final, baseBranch: fetched } : final;
    };
    dependencies.resolveMergeMethod = async (repository, baseRef) => {
      const resolved = await resolveMergeMethod(repository, baseRef);
      return resolved.state === "validated" ? { ...resolved, policyFingerprint: digest(policy) } : resolved;
    };
    const result = await merge();
    return [true, false].map(json => formatErrandMergeResult(result, json));
  };
  const { succeeded: _named, ...unnamed } = succeeded as Extract<RequiredChecksObservationResult, { state: "green" }>;
  void _named;
  expect(await print("release", "9", succeeded)).toEqual(await print("main", "d", unnamed));
});
