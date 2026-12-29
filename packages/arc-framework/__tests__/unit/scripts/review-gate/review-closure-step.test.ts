/** the command an open closure's first obligation runs, and the recheck kept beside it */
import { describe, expect, it } from "vitest";

import { firstReviewNextPassContext } from "../../../fixtures/review-next-pass.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../../../src/scripts/review-gate/policy/standard-review.js";
import { resolveReviewPolicy, StandardReviewPolicyCommandRequestSchema } from "../../../../src/scripts/review-gate/policy/review-policy-driver.js";
import { HostedRequestCommandInputSchema } from "../../../../src/scripts/review-gate/runtime/hosted-request-input.js";
import { LocalPrepareRequestSchema } from "../../../../src/scripts/review-gate/runtime/local-prepare-request.js";
import { localPrepareRequest } from "../../../helpers/review-protocol.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { closureStepWithReturn, continueAfterResolve, withHostedRequest } from "../../../../src/scripts/review-gate/review-resolve-continuations.js";

const headSha = "a".repeat(40);
const decisionKey = `sha256:${"b".repeat(64)}`;
const dispositionSetId = `sha256:${"c".repeat(64)}`;
const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };
const request = (pullRequest: number | null, extra: object = {}) => StandardReviewPolicyCommandRequestSchema.parse({ schemaVersion: 1,
  lane: "standard", target: { repository: "owner/repo", pullRequest, headSha }, standardReview, completedPasses: 1, attempts: [], ...extra });
const errand = { sources: ["delegated-agent", "codex-pr"], errand: true, launches: true };
const hosted = { kind: "hosted", sources: ["codex-pr"], scope: "whole-target", coverage: "complete" };

const closure = (...blockers: object[]) => ({ blockers, retired: [] }) as unknown as ReviewClosure;
const held = (laterRead?: object) => ({ kind: "additional-pass-owed", headSha, decisionKey, remedy: "Run the additional complete pass.",
  ...(laterRead === undefined ? {} : { laterRead }) });
const argvOf = (step: ReturnType<typeof closureStepWithReturn>) => step?.continuation.argv.join(" ");

describe("an open closure's step", () => {
  it("runs a held pass whole with the local reader, and rechecks once it has run", () => {
    const asked = request(42, { invocation: { mode: "force", sourceId: "codex-pr" } });
    const step = closureStepWithReturn(closure(held({ kind: "local", source: "delegated-agent" })), asked, errand);
    expect(step).toMatchObject({ continuation: { argv: ["arc", "review", "local", "prepare", "-"],
      stdin: { coverageAdmission: { requestedCoverage: "complete" } } }, retry: { argv: ["arc", "review", "resolve", "-"], stdin: asked } });
    expect(step?.continuation.stdin).not.toHaveProperty("policyJudgment.invocation");
  });

  it("prints a held pass in the local preparation schema", () => {
    const policy = request(42);
    const grant = { target: policy.target, lane: "standard", completedPasses: 1, nextPass: 2, decisionKey,
      basis: { kind: "producer", producerId: "previous-result" } };
    const step = closureStepWithReturn(closure(held({ kind: "local", source: "delegated-agent" })),
      request(42, { additionalPassAuthorization: grant }), errand);
    const stdin = LocalPrepareRequestSchema.parse({ ...localPrepareRequest(), ...step?.continuation.stdin as object });
    expect(stdin.policyJudgment?.additionalPassAuthorization).toEqual({
      headSha, basis: grant.basis, completedPasses: 1, nextPass: 2, decisionKey,
    });
  });

  it("requests an Errand's held pass on the pull request under its own vehicle, with a launch that carries no criteria", () => {
    const step = closureStepWithReturn(closure(held(hosted)), request(42, { localCodeReaderUnavailable: true }), errand);
    expect(step?.continuation).toMatchObject({ argv: ["arc", "review", "hosted", "request", "-"], stdin: { provider: "codex-pr",
      coverage: "complete", target: { pullRequest: 42, headSha }, vehicle: { kind: "errand", standardReview },
      launch: { purpose: "follow-up", marks: [], localCodeReaderUnavailable: true } } });
    expect(step?.continuation).not.toHaveProperty("supply");
    expect(step?.continuation.stdin).not.toHaveProperty("invocation");
  });

  it.each([
    [undefined, "coderabbit-pr", undefined], ["codex-pr", "codex-pr", "codex-pr"], ["delegated-agent", "coderabbit-pr", undefined],
  ])("requests a held pass from the configured order's first reviewer unless another is chosen (chosen: %s)", (chosen, provider, forced) => {
    const invocation = chosen === undefined ? {} : { invocation: { mode: "force", sourceId: chosen } };
    const step = closureStepWithReturn(closure(held({ ...hosted, sources: ["codex-pr", "coderabbit-pr"] })), request(42, invocation),
      { sources: ["delegated-agent", "coderabbit-pr", "codex-pr"], errand: false, launches: true });
    const stdin = HostedRequestCommandInputSchema.parse(step?.continuation.stdin);
    expect([stdin.provider, stdin.invocation?.sourceId]).toEqual([provider, forced]);
  });

  it.each(["rate-limited", "transient-unavailable"])("skips a reserved reviewer whose attempt ended %s", outcome => {
    const offered = closure(held({ ...hosted, sources: ["coderabbit-pr", "codex-pr"] }));
    const sources = ["coderabbit-pr", "codex-pr"];
    const lane = { sources, errand: false, launches: true,
      reservation: { sources, attempts: [{ sourceId: "coderabbit-pr", outcome }] } };
    const defaultStep = closureStepWithReturn(offered, request(42), lane);
    expect(HostedRequestCommandInputSchema.parse(defaultStep?.continuation.stdin).provider).toBe("codex-pr");
    const chosen = request(42, { invocation: { mode: "force", sourceId: "coderabbit-pr" } });
    const chosenStep = closureStepWithReturn(offered, chosen, lane);
    expect(HostedRequestCommandInputSchema.parse(chosenStep?.continuation.stdin).invocation).toEqual(chosen.invocation);
  });

  it("asks the design unit for the local reader judgment", () => {
    const step = closureStepWithReturn(closure(held(hosted)), request(42), { ...errand, errand: false });
    expect(step?.continuation).toMatchObject({ stdin: { provider: "codex-pr", launch: { purpose: "follow-up", marks: [] } },
      supply: [{ path: ["launch", "localCodeReaderUnavailable"] }] });
    expect(step?.continuation.stdin).not.toHaveProperty("vehicle");
  });

  it("names no pull-request pass before a pull request exists", () => {
    expect(closureStepWithReturn(closure(held(hosted)), request(null), errand)).toBeUndefined();
  });

  it("offers the stop that releases a held pass no reader can run, by its key", () => {
    const step = closureStepWithReturn(closure(held({ kind: "accepted-stop" })), request(42), errand);
    expect(step?.continuation).toMatchObject({ argv: ["arc", "review", "stop", "-"],
      stdin: { action: "offer", terms: { fixes: [], withdrawals: [], heldPass: decisionKey } } });
  });

  it("names in the stop's offer each approved fix it would leave unread", () => {
    const fix = { kind: "code-fix-read-owed", launchId: "5f0d3c1e-2b7a-4c55-9a51-3a6f1d2c9e10", headSha, dispositionSetId,
      findingIds: ["default:F1"], remedy: "Obtain an Owner-accepted stop.", laterRead: { kind: "accepted-stop" } };
    expect(closureStepWithReturn(closure(fix), request(null), errand)?.continuation).toMatchObject({ stdin: { action: "offer",
      terms: { fixes: [{ kind: "code", dispositionSetId, findingIds: ["default:F1"] }], withdrawals: [] } } });
  });

  it("offers a first look no reader can run a stop with no terms", () => {
    const owed = { kind: "code-read-owed", headSha, remedy: "Obtain an Owner-accepted stop.", laterRead: { kind: "accepted-stop" } };
    expect(closureStepWithReturn(closure(owed), request(null), errand)?.continuation.stdin).toEqual({ schemaVersion: 1, action: "offer" });
  });

  it("leaves any other obligation, and a pass approved before passes were held, to the recheck", () => {
    const legacy = { ...held(), launchId: "5f0d3c1e-2b7a-4c55-9a51-3a6f1d2c9e10" };
    const read = { kind: "code-read-owed", headSha, remedy: "Run the read.", laterRead: { kind: "local", source: "delegated-agent" } };
    expect([legacy, read].map(blocker => argvOf(closureStepWithReturn(closure(blocker), request(null), errand)))).toEqual([undefined, undefined]);
    // a held pass behind another obligation waits for it
    expect(closureStepWithReturn(closure(read, held(hosted)), request(42), errand)).toBeUndefined();
  });
});

it("asks for a freshly sized scope after the head moves", () => {
  const current = request(null, { completedPasses: 0 });
  const selectedTarget = { ...current.target, headSha: "d".repeat(40) };
  const submitted = { ...current, scopeSelection: { target: selectedTarget, mode: "chunked" as const } };
  const policy = { sources: ["delegated-agent"], maxPasses: 3, nextPassContext: firstReviewNextPassContext };
  const stale = resolveReviewPolicy({ ...submitted, ...policy });
  expect(stale.state).toBe("stale-target");
  const printed = continueAfterResolve(submitted, stale) as { continuation: { stdin: unknown } };
  expect(printed.continuation).toMatchObject({ argv: ["arc", "review", "resolve", "-"],
    supply: [{ path: ["scopeSelection"], detail: expect.stringMatching(/size the current head/iu) }] });
  expect(printed.continuation.stdin).toEqual(current);
  const fresh = StandardReviewPolicyCommandRequestSchema.parse({ ...printed.continuation.stdin as object,
    scopeSelection: { target: current.target, mode: "whole-target" } });
  expect(resolveReviewPolicy({ ...fresh, ...policy })).toMatchObject({ state: "ready", payload: { scope: "whole-target" } });
  const withoutSelection = continueAfterResolve({ ...current, target: selectedTarget }, stale);
  expect(withoutSelection).toMatchObject({ continuation: { stdin: current } });
  expect(withoutSelection).not.toHaveProperty("continuation.supply");
});

describe("an Errand's hosted request", () => {
  const ready = { state: "ready", nextAction: "hosted-request", payload: { sourceId: "codex-pr", pass: 2 } };
  const lane = (isErrand: boolean, launches = true) => () => Promise.resolve({ errand: isErrand, launches });

  it("carries the vehicle and its launch at any pass", async () => {
    expect(await withHostedRequest(ready, request(42), lane(true))).toMatchObject({ ...ready, continuation: {
      stdin: { provider: "codex-pr", vehicle: { kind: "errand" }, launch: { purpose: "follow-up", marks: [] } } } });
  });

  it("leaves another vehicle's request, one no launch records, and an Errand's other results, as the policy named them", async () => {
    const narrowed = { ...ready, payload: { ...ready.payload, coverage: "incremental" } };
    expect(await withHostedRequest(ready, request(42), lane(true, false))).toBe(ready);
    expect(await withHostedRequest(narrowed, request(42), lane(true))).toBe(narrowed);
    const local = { state: "ready", nextAction: "local-prepare", payload: { sourceId: "delegated-agent" } };
    expect(await withHostedRequest(ready, request(42), lane(false, false))).toBe(ready);
    expect(await withHostedRequest(local, request(null), lane(true))).toBe(local);
  });
});
