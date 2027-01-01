/** an approved Errand's merge asks the host last: before the draft lock is lifted, after it, and once more after a refusal */
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatErrandMergeResult } from "../../../../src/handlers/errand-merge.js";
import { ErrandMergeResultSchema, type ErrandMergeRequest, type ErrandMergeResult } from "../../../../src/scripts/integration/errand-merge.js";
import type { IntegrationMergeTarget } from "../../../../src/scripts/integration/merge.js";
import type { HostHoldPorts } from "../../../../src/scripts/review-gate/host-hold.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { again, approvedErrand, printed, type ErrandArranged } from "../../../helpers/approved-errand.js";
import { allowed, BASE, digest, facts, HEAD, noNewApproval, oid, planned, target, type Host, type Reading } from "../../../helpers/approved-merge.js";
import { behind, branchRules, crowdedHold, explaining, green, held, latePolicyStops, missingReview, namesNoCheck, nothingFound, observed, running, stops, unavailable,
  type Stop } from "../../../helpers/host-merge-answers.js";
import { HEAD_CHECKS_UNREPORTED_NOTE } from "../../../../src/scripts/review-gate/checks-await.js";
import { checkReading } from "../../../helpers/integration-checkpoint.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";

const coordinates = { observedTarget: target, observedBaseOid: BASE };

afterEach(() => { vi.restoreAllMocks(); });

/** what a read of the host throws once its time is up */
const outOfTime = (): never => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); };

/** the state and reason an Errand gives an answer, which a design unit gives under its own */
function errandStop({ expected: { nextAction, reason } }: Stop) {
  return reason === "host-pending" ? { state: "host-pending", nextAction, reason: "host-admission-unresolved" }
    : { state: "host-rules-unmet", nextAction, reason };
}

function expectSameRequest(result: ErrandMergeResult, request: ErrandMergeRequest): string {
  const { argv, stdin, text } = printed(result);
  expect(argv).toEqual(again);
  expect(stdin).toEqual(request);
  return text;
}

function expectStop(result: ErrandMergeResult, request: ErrandMergeRequest, stop: Stop): void {
  expect(result).toMatchObject({ ...errandStop(stop), ...stop.evidence, detail: expect.any(String), coordinates, approvalAskedAgain: noNewApproval });
  const text = expectSameRequest(result, request);
  for (const part of stop.says) expect(text).toContain(part);
}

describe("the host's answer before the lock is lifted", () => {
  it("merges once the host allows it", async () => {
    const { host, merge } = approvedErrand();
    await expect(merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
    expect(host).toMatchObject({ locked: false, merges: 1 });
  });

  it.each(latePolicyStops)("sends no merge after reading $name", async ({ arranged, says }) => {
    const ports = { ...arranged.ports };
    const { host, request, merge } = approvedErrand({ ...arranged, ports });
    const result = await merge();
    expect(host.merges).toBe(0);
    expect(result).toMatchObject({ nextAction: "retry", detail: expect.stringContaining(says) });
    expectSameRequest(result, request);

    Object.assign(ports, branchRules({}));
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host.merges).toBe(1);
  });

  it.each(stops)("never sends a merge the host would accept past $name", async stop => {
    const { reading, ...arranged } = stop.arranged;
    const { host, request, merge } = approvedErrand({ ...arranged as ErrandArranged, verdict: () => reading });
    expectStop(await merge(), request, stop);
    expect(host).toMatchObject({ locked: arranged.lock !== "none", lifts: 0, merges: 0 });
  });

  it.each([
    { name: "a required check the host waits for", arranged: { verdict: () => held, ports: explaining({}, [running, green]) }, verdict: "held" },
    { name: "a run of its own", arranged: { checks: () => checkReading("pending", [running, green]), ports: namesNoCheck }, verdict: "allowed" },
  ] as { name: string; arranged: ErrandArranged; verdict: string }[])("waits for $name", async ({ arranged, verdict }) => {
    const { host, request, merge } = approvedErrand(arranged);
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-pending", approvalAskedAgain: noNewApproval,
      detail: expect.stringContaining("Check CI is unfinished."), coordinates, availabilityCause: null, checks: [running], diagnosticFailures: [],
      verdict, ...nothingFound, findings: [{ kind: "check-unfinished", check: running }] });
    expectSameRequest(result, request);
    expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
  });

  it("keeps the failed runs its own reading found beside the check it waits for", async () => {
    const diagnosticFailures = [{ name: "E2E shard 3", state: "failed" as const }];
    const { merge } = approvedErrand({ verdict: () => held, ports: explaining({}, [running]),
      checks: () => ({ ...observed, state: "pending", nextAction: "retry", checks: [running], diagnosticFailures }) });
    await expect(merge()).resolves.toMatchObject({ state: "awaiting-checks", checks: [running], diagnosticFailures });
  });

  it("keeps the approval where the host does not answer in time", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    const { host, request, merge } = approvedErrand({ verdict: outOfTime });
    const result = await merge();
    expect(result).toMatchObject({ state: "host-pending", nextAction: "retry", reason: "host-admission-unresolved",
      approvalAskedAgain: noNewApproval, detail: "The host did not answer in time.", coordinates, verdict: "pending", ...nothingFound });
    expectSameRequest(result, request);
    expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
  });

  it("waits for a head whose checks have not reported, naming no check", async () => {
    const { merge } = approvedErrand({ verdict: () => held, ports: explaining({}, []) });
    await expect(merge()).resolves.toMatchObject({ state: "awaiting-checks", reason: "checks-pending",
      detail: expect.stringContaining("checks have not reported"), checks: [], findings: [{ kind: "check-unfinished", check: null }] });
  });

  it("asks for another try where its own runs could not be read", async () => {
    const { host, request, merge } = approvedErrand({ checks: () => unavailable, ports: namesNoCheck });
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-unavailable", detail: unavailable.detail,
      availabilityCause: "deadline", checks: [], diagnosticFailures: [], verdict: "allowed", ...nothingFound, unread: [unavailable.detail],
      approvalAskedAgain: noNewApproval });
    expectSameRequest(result, request);
    expect(host).toMatchObject({ lifts: 0, merges: 0 });
  });

  it.each(["pending", "failed"] as const)("merges past a %s reading of a check the host counts as met", async state => {
    const { host, merge } = approvedErrand({ checks: () => checkReading(state), ports: branchRules({}) });
    await expect(merge()).resolves.toMatchObject({ state: "merged", note: expect.stringContaining("ARC reads its checks differently:") });
    expect(host.merges).toBe(1);
  });

  it.each([true, null, false])("names the base merge a branch that needs a current base gets, where Git shows the head contains it: %s", async contains => {
    const { host, request, merge } = approvedErrand({ verdict: () => behind, headContainsBase: contains });
    const result = await merge();
    if (contains === true) expect(result).toMatchObject({ state: "host-pending", detail: expect.stringContaining("already contains the base") });
    else {
      expect(result).toMatchObject({ state: "reconcile-base", nextAction: "reconcile-base", reason: "base-reconcile-required", coordinates,
        detail: expect.stringContaining("base-currentness-required"), approvalAskedAgain: noNewApproval });
      expect(printed(result)).toMatchObject({ argv: again, stdin: { kind: "reconcile-base", request, expectedBase: BASE, manual: false,
        plan: { rule: "base-currentness-required", movement: "disjoint" } } });
    }
    expect(host).toMatchObject({ lifts: 0, merges: 0 });
  });

  it.each([
    { name: "another head in the check reading", changed: ["head"], observedTarget: { ...target, headSha: oid("f") },
      arranged: { checks: () => ({ ...observed, state: "stale-target", nextAction: "stop", actualHeadSha: oid("f") }) } },
    { name: "another repository in the check reading", changed: ["target"], observedTarget: { ...target, repository: "owner/other" },
      arranged: { checks: () => ({ ...observed, state: "target-mismatch", nextAction: "stop", actualRepository: "owner/other" }) } },
    { name: "another target branch in the verdict", changed: ["target"], observedTarget: { ...target, baseRef: "release" },
      onRead: { baseRef: "release" } },
    { name: "another head in the verdict", changed: ["head"], observedTarget: { ...target, headSha: oid("f") }, onRead: { head: oid("f") } },
  ] as { name: string; changed: string[]; observedTarget: IntegrationMergeTarget; arranged?: ErrandArranged; onRead?: Partial<Host> }[])(
    "ends the approval on $name", async ({ changed, observedTarget, arranged, onRead = {} }) => {
      const { host, dependencies, merge } = approvedErrand(arranged);
      dependencies.readClosure = async () => { Object.assign(host, onRead); return undefined; };
      await expect(merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "request-approval", reason: "target-moved",
        coordinates: { observedTarget, observedBaseOid: BASE }, approvalAskedAgain: { value: 1, changed } });
      expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
    });

  it("states the trees of its own check reading where the host then holds the merge", async () => {
    const tree = { runId: 151, workflowId: 73, attempt: 2, checks: ["CI"], baseSha: BASE, tree: { state: "head" as const, oid: oid("7") }, identity: digest("1") };
    const { merge } = approvedErrand({ verdict: () => held, ports: missingReview, overrides: { observeHostRuns: async () => [tree] } });
    await expect(merge()).resolves.toMatchObject({ state: "host-rules-unmet", hostRuns: [tree] });
  });
});

describe("what an Errand's merge reports before the host is asked", () => {
  const waiting = { checks: () => checkReading("pending"), ports: namesNoCheck };

  it("reports an open review while a check runs", async () => {
    const closure: ReviewClosure = { retired: [], blockers: [{ kind: "code-read-owed", headSha: HEAD, remedy: "Run the owed read." }] };
    const { host, merge } = approvedErrand({ ...waiting, overrides: { readClosure: async () => closure } });
    await expect(merge()).resolves.toMatchObject({ state: "review-closure-open", nextAction: "retry", detail: "Run the owed read." });
    expect(host.verdicts).toBe(0);
  });

  it("reports a base that needs a merge while a check runs, before the review", async () => {
    const { merge } = approvedErrand({ ...waiting, overrides: {
      readFinalPlan: async asked => ({ ...planned(asked), plan: { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" } }),
      readClosure: async () => { throw new Error("The base comes first."); } } });
    await expect(merge()).resolves.toMatchObject({ state: "reconcile-base", detail: expect.stringContaining("overlapping") });
  });

  it("answers a base that moved under a refusal before it asks the host again", async () => {
    let refused = false;
    const { host, request, merge } = approvedErrand({ refusal: "Base branch was modified.", overrides: { readFinalPlan: async (asked, refusal) => {
      refused ||= refusal !== undefined;
      const plan = planned(asked);
      return refused ? { ...plan, baseOid: oid("a"), observation: { ...plan.observation,
        feasibility: { state: "clean", base: oid("a"), head: HEAD }, admission: { ...plan.observation.admission, base: oid("a") } } } : plan;
    } } });
    const result = await merge();
    expect(result).toMatchObject({ state: "merge-retry", reason: "base-observation-changed", coordinates: { observedBaseOid: oid("a") } });
    expectSameRequest(result, request);
    expect(host).toMatchObject({ locked: true, verdicts: 2, merges: 1 });
  });

  it("compares the Errand once more after the host answered", async () => {
    const { host, dependencies, merge, request } = approvedErrand();
    dependencies.readCurrentIdentity = async () => host.verdicts === 0 ? request.identity
      : { ...request.identity, claimId: "f".repeat(32), generation: `errand-v1/example/${"f".repeat(32)}` };
    await expect(merge()).resolves.toMatchObject({ state: "invalidated", reason: "identity-moved", approvalAskedAgain: { value: 1 } });
    expect(host).toMatchObject({ locked: true, lifts: 0, verdicts: 1, merges: 0 });
  });
});

describe("the last read, after the lock is lifted", () => {
  it.each(stops.filter(({ firstReadOnly }) => firstReadOnly !== true))("puts the lock back on $name", async stop => {
    const { reading, ...arranged } = stop.arranged;
    const { host, request, merge } = approvedErrand({ ...arranged as ErrandArranged,
      verdict: ({ locked }) => locked ? { ...allowed, rebaseable: true } : reading });
    expectStop(await merge(), request, stop);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("names a required check that lifting the lock restarted, with the way out", async () => {
    const { host, request, merge } = approvedErrand({ verdict: ({ locked }) => locked ? allowed : held, ports: explaining({}, [running]) });
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-pending", approvalAskedAgain: noNewApproval,
      detail: expect.stringContaining("mark the pull request ready on GitHub"), checks: [running], verdict: "held" });
    expectSameRequest(result, request);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("reads only the verdict again where the branch requires no check", async () => {
    const { host, merge } = approvedErrand({ ports: namesNoCheck, checks: ({ locked }) => checkReading(locked ? "green" : "pending") });
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host).toMatchObject({ verdicts: 2, merges: 1 });
  });

  it("asks for another try where the host still shows a draft", async () => {
    const { host, request, merge } = approvedErrand({ verdict: ({ locked }) => ({ ...allowed, draft: !locked }) });
    const result = await merge();
    expect(result).toMatchObject({ state: "host-pending", nextAction: "retry", detail: expect.stringContaining("still shows the pull request as a draft") });
    expectSameRequest(result, request);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("puts the lock back before it names a base merge", async () => {
    const { host, merge } = approvedErrand({ verdict: ({ locked }) => locked ? allowed : behind });
    await expect(merge()).resolves.toMatchObject({ state: "reconcile-base", approvalAskedAgain: noNewApproval });
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it.each([
    { name: "head", moved: { head: oid("f") }, observedTarget: { ...target, headSha: oid("f") }, changed: ["head"], head: oid("f") },
    { name: "target branch", moved: { baseRef: "release" }, observedTarget: { ...target, baseRef: "release" }, changed: ["target"], head: HEAD },
    { name: "pull request", moved: { pullRequest: 43 }, observedTarget: { ...target, pullRequest: 43 }, changed: ["target"], head: HEAD },
  ])("puts the lock back on the approved pull request when the host reports another $name", async ({ moved, observedTarget, changed, head }) => {
    const { host, dependencies, merge } = approvedErrand({ onLift: state => { Object.assign(state, moved); } });
    const hold = vi.spyOn(dependencies, "holdLock");
    const read = vi.spyOn(dependencies, "refreshTarget");
    await expect(merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "request-approval", reason: "target-moved",
      coordinates: { observedTarget }, approvalAskedAgain: { value: 1, changed } });
    expect(read).toHaveBeenLastCalledWith({ ...target, headSha: head });
    expect(hold).toHaveBeenCalledExactlyOnceWith({ ...target, headSha: head });
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it.each([
    { name: "head", moved: { head: oid("f") }, observedTarget: { ...target, headSha: oid("f") }, head: oid("f") },
    { name: "target branch", moved: { baseRef: "release" }, observedTarget: { ...target, baseRef: "release" }, head: HEAD },
    { name: "pull request", moved: { pullRequest: 43 }, observedTarget: { ...target, pullRequest: 43 }, head: HEAD },
  ])("names the approved pull request in the repair when the lock read fails after a moved $name", async ({ moved, observedTarget, head }) => {
    const { host, dependencies, merge } = approvedErrand({ onLift: state => { Object.assign(state, moved); } });
    const refresh = dependencies.refreshTarget;
    const read = vi.spyOn(dependencies, "refreshTarget").mockImplementation(async asked => {
      if (host.lifts > 0) throw new Error("Could not read the pull request.");
      return refresh(asked);
    });
    const hold = vi.spyOn(dependencies, "holdLock");
    const repair = vi.spyOn(dependencies, "createLockRequest");
    const result = await merge();
    expect(result).toMatchObject({ nextAction: "retry", coordinates: { observedTarget }, detail: expect.stringContaining("Could not read the pull request.") });
    expect(read).toHaveBeenLastCalledWith({ ...target, headSha: head });
    expect(hold).not.toHaveBeenCalled();
    expect(repair).toHaveBeenLastCalledWith({ ...target, headSha: head });
    expect(printed(result)).toMatchObject({ argv: ["arc", "merge", "lock", "hold", "-"],
      stdin: { target: { repository: target.repository, pullRequest: target.pullRequest, headSha: head } } });
  });

  it.each([false, true])("keeps the check note through the lock lift and merge confirmation (unclear send: %s)", async unclear => {
    const note = HEAD_CHECKS_UNREPORTED_NOTE;
    const { host, dependencies, merge } = approvedErrand({ checks: () => ({ ...observed, state: "unreported",
      nextAction: "complete", checks: [], detail: note }) });
    if (unclear) vi.spyOn(dependencies, "mergePinned").mockImplementationOnce(async () => {
      host.merged = true;
      throw new Error("The merge response was lost.");
    });
    await expect(merge()).resolves.toMatchObject({ state: "merged", note });
    expect(host).toMatchObject({ lifts: 1, verdicts: 2 });
    expect(await merge()).not.toHaveProperty("note");
  });

  it("does not read again where no lock was lifted", async () => {
    const { host, merge } = approvedErrand({ lock: "none", verdict: ({ verdicts }) => verdicts === 1 ? allowed : held, ports: missingReview });
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host).toMatchObject({ verdicts: 1, merges: 1 });
  });
});

describe("a merge the host refused with nothing moved", () => {
  const refusal = "gh: Merge refused (HTTP 405)";
  const afterRefusal = (reading: Reading) => ({ merges }: Host) => merges === 0 ? allowed : reading;

  it.each([
    { name: "a missing review", reading: held, ports: missingReview, nextAction: "retry",
      evidence: { verdict: "held", ...nothingFound, findings: [{ kind: "review-required" }] },
      says: ["A review is required.", "can merge the pull request on GitHub", "ARC closes the Errand fully"] },
    { name: "nothing", reading: allowed, ports: {}, nextAction: "retry", evidence: { verdict: "allowed", ...nothingFound }, says: [] },
    { name: "a head behind its base", reading: behind, ports: {}, nextAction: "retry", evidence: { verdict: "behind", ...nothingFound },
      says: ["latest base"] },
    { name: "a state ARC does not know", reading: { ...facts, verdict: "unrecognized", hostValue: "new-host-state" }, ports: {},
      nextAction: "stop", evidence: { verdict: "unrecognized", ...nothingFound }, says: ["\"new-host-state\""] },
  ] as { name: string; reading: Reading; ports: Partial<HostHoldPorts>; nextAction: string; evidence: object; says: string[] }[])(
    "gives the host's message and finds $name", async ({ reading, ports, nextAction, evidence, says }) => {
      const { host, request, merge } = approvedErrand({ refusal, verdict: afterRefusal(reading), ports });
      const result = await merge();
      expect(result).toMatchObject({ state: "host-refused", nextAction, reason: "host-refused", detail: refusal, approvalAskedAgain: noNewApproval,
        coordinates, ...evidence });
      const text = expectSameRequest(result, request);
      for (const part of says) expect(text).toContain(part);
      // read once before the lock is lifted, once after it, and once behind the lock again
      expect(host).toMatchObject({ locked: true, lifts: 1, verdicts: 3, merges: 1 });
    });

  it("keeps a long host message to the length a result carries", async () => {
    const { merge } = approvedErrand({ refusal: `gh: ${"x".repeat(5_000)}` });
    const result = await merge();
    expect(result).toMatchObject({ state: "host-refused", nextAction: "retry", detail: expect.stringMatching(/^gh: x{4092}$/u) });
  });

  it("calls for a head it cannot rebase to stop", async () => {
    const { request, merge } = approvedErrand({ refusal, method: "rebase", verdict: afterRefusal({ ...allowed, rebaseable: false }) });
    const result = await merge();
    expect(result).toMatchObject({ state: "host-refused", nextAction: "stop", detail: refusal });
    expect(expectSameRequest(result, request)).toContain("cannot rebase this head");
  });

  it("keeps the host's message where the verdict cannot be read after it", async () => {
    const { request, merge } = approvedErrand({ refusal, verdict: ({ merges }) => {
      if (merges > 0) throw new Error("The read timed out.");
      return allowed;
    } });
    const result = await merge();
    expect(result).toMatchObject({ state: "host-refused", nextAction: "retry", detail: refusal, ...nothingFound,
      unread: [expect.stringContaining("The read timed out.")] });
    expect(expectSameRequest(result, request)).toContain("The read timed out.");
  });

  it("retries the same approval when the first plan's host refusal clears", async () => {
    const { host, request, dependencies, merge } = approvedErrand();
    vi.spyOn(dependencies, "readFinalPlan").mockResolvedValueOnce({ ...planned(target),
      plan: { state: "blocked", reason: "host-refused", detail: "The host refuses this merge." } });
    const result = await merge();
    expect(result).toMatchObject({ state: "host-refused", nextAction: "retry", detail: "The host refuses this merge.",
      approvalAskedAgain: noNewApproval });
    expectSameRequest(result, request);
    expect(host).toMatchObject({ locked: true, lifts: 0, verdicts: 0, merges: 0 });
    await expect(merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });
});

describe("the printed result", () => {
  it("prints the missing review and open thread even with eighty running checks", async () => {
    const { merge } = approvedErrand({ verdict: () => held, ports: crowdedHold });
    const result = await merge();
    const keepsReview = /A review is required.*Resolve 1 open review thread.*runner 1 is unfinished/u;
    expect(result).toMatchObject({ detail: expect.stringMatching(keepsReview) });
    expect(printed(result).text).toMatch(keepsReview);
    expect(formatErrandMergeResult(result, false).text).toMatch(keepsReview);
  });

  it("prints each finding once, then the same request to run again", async () => {
    const { request, merge } = approvedErrand({ verdict: () => held, ports: missingReview });
    const { stream, exitCode, text } = formatErrandMergeResult(await merge(), false);
    expect({ stream, exitCode }).toEqual({ stream: "stderr", exitCode: 0 });
    expect(text.split("A review is required.")).toHaveLength(2);
    expect(text).toContain("ARC closes the Errand fully");
    expect(text).toContain(`Run: printf '%s\\n' '${JSON.stringify(request)}' | ${again.join(" ")}`);
  });

  it("prints the host's own message, then what explains it", async () => {
    const { merge } = approvedErrand({ refusal: "gh: Merge refused (HTTP 405)", ports: missingReview,
      verdict: ({ merges }) => merges === 0 ? allowed : held });
    const { text } = formatErrandMergeResult(await merge(), false);
    expect(text).toMatch(/^host-refused: gh: Merge refused \(HTTP 405\)\nNext: retry\nRemedy: A review is required\./u);
  });

  it("ties each reason to its next action, and lets a refusal retry or stop", async () => {
    const { merge } = approvedErrand({ verdict: () => held, ports: missingReview });
    const result = await merge();
    if (result.state !== "host-rules-unmet") throw new Error("Expected a held merge");
    const other = (nextAction: string) => nextAction === "retry" ? "stop" : "retry";
    for (const stop of stops) {
      const { nextAction, ...expected } = errandStop(stop);
      assertSchemaAccepts(ErrandMergeResultSchema, { ...result, ...expected, nextAction });
      assertSchemaRefuses(ErrandMergeResultSchema, { ...result, ...expected, nextAction: other(nextAction) });
    }
    for (const nextAction of ["retry", "stop"]) {
      assertSchemaAccepts(ErrandMergeResultSchema, { ...result, state: "host-refused", reason: "host-refused", nextAction });
    }
  });

  it("has no invalidation for a failed check, which a rerun can clear", async () => {
    const { host, merge } = approvedErrand();
    host.head = oid("f");
    const invalidated = await merge();
    assertSchemaAccepts(ErrandMergeResultSchema, invalidated);
    assertSchemaRefuses(ErrandMergeResultSchema, { ...invalidated, reason: "checks-failed" });
  });
});
