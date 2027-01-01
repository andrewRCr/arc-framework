/** an approved merge asks the host last: before the draft lock is lifted, after it, and once more after a refusal */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readCommandResult } from "../../../../src/handlers/command-result-reading.js";
import {
  IntegrationMergeResultSchema, type IntegrationMergeResult, type IntegrationMergeTarget,
} from "../../../../src/scripts/integration/merge.js";
import type { HostHoldPorts } from "../../../../src/scripts/review-gate/host-hold.js";
import { MergeLockTransitionRequestSchema } from "../../../../src/scripts/review-gate/merge-lock.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { again, allowed, approvedUnit, BASE, checkpointHandle, facts, HEAD, noNewApproval, oid, planned, printed, target,
  type Arranged, type Host, type Reading } from "../../../helpers/approved-merge.js";
import { behind, branchRules, crowdedHold, explaining, held, latePolicyStops, missingReview, namesNoCheck, nothingFound, observed, running, green, stops, unavailable,
  type Stop } from "../../../helpers/host-merge-answers.js";
import { HEAD_CHECKS_UNREPORTED_NOTE, type RequiredCheck } from "../../../../src/scripts/review-gate/checks-await.js";
import { checkReading } from "../../../helpers/integration-checkpoint.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";

afterEach(() => { vi.restoreAllMocks(); });

/** what a read of the host throws once its time is up */
const outOfTime = (): never => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); };

function expectStop(result: IntegrationMergeResult, { expected, evidence, says }: Stop): void {
  expect(result).toMatchObject({ state: "blocked", ...expected, approvalAskedAgain: noNewApproval,
    coordinates: { approvedTarget: target, observedTarget: target, observedBaseOid: BASE },
    payload: { checkpointHandle, ...evidence, detail: expect.any(String) } });
  const { argv, text } = printed(result);
  expect(argv).toEqual(again);
  for (const part of says) expect(text).toContain(part);
}

describe("the host's answer before the lock is lifted", () => {
  it("merges once the host allows it", async () => {
    const { host, merge } = approvedUnit();
    await expect(merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
    expect(host).toMatchObject({ locked: false, merges: 1 });
  });

  it.each(latePolicyStops)("sends no merge after reading $name", async ({ arranged, says }) => {
    const ports = { ...arranged.ports };
    const { host, merge } = approvedUnit({ ...arranged, ports });
    const result = await merge();
    expect(host.merges).toBe(0);
    expect(result).toMatchObject({ nextAction: "retry", detail: expect.stringContaining(says) });
    expect(printed(result).argv).toEqual(again);

    Object.assign(ports, branchRules({}));
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host.merges).toBe(1);
  });

  it.each(stops)("never sends a merge the host would accept past $name", async stop => {
    const { reading, ...arranged } = stop.arranged;
    const { host, merge } = approvedUnit({ ...arranged, verdict: () => reading });
    expectStop(await merge(), stop);
    expect(host).toMatchObject({ locked: arranged.lock !== "none", lifts: 0, merges: 0 });
  });

  it.each([
    { name: "a required check the host waits for", arranged: { verdict: () => held, ports: explaining({}, [running, green]) }, verdict: "held" },
    { name: "a run of its own", arranged: { checks: () => checkReading("pending", [running, green]), ports: namesNoCheck }, verdict: "allowed" },
  ] as { name: string; arranged: Arranged; verdict: string }[])("waits for $name", async ({ arranged, verdict }) => {
    const { host, merge } = approvedUnit(arranged);
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-pending", approvalAskedAgain: noNewApproval,
      detail: expect.stringContaining("Check CI is unfinished."),
      payload: { checkpointHandle, approvedHead: HEAD, approvedTarget: target, observationKind: "pending", checks: [running],
        diagnosticFailures: [], verdict, ...nothingFound, findings: [{ kind: "check-unfinished", check: running }] } });
    expect(printed(result).argv).toEqual(again);
    expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
  });

  it("keeps the failed runs its own reading found beside the check it waits for", async () => {
    const diagnosticFailures = [{ name: "E2E shard 3", state: "failed" as const }];
    const { merge } = approvedUnit({ verdict: () => held, ports: explaining({}, [running]),
      checks: () => ({ ...observed, state: "pending", nextAction: "retry", checks: [running], diagnosticFailures }) });
    await expect(merge()).resolves.toMatchObject({ state: "awaiting-checks", payload: { checks: [running], diagnosticFailures } });
  });

  it("keeps the approval where the host does not answer in time", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    const { host, merge } = approvedUnit({ verdict: outOfTime });
    const result = await merge();
    expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-pending", approvalAskedAgain: noNewApproval,
      detail: "The host did not answer in time.", payload: { verdict: "pending", ...nothingFound } });
    expect(printed(result).argv).toEqual(again);
    expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
  });

  it("waits for a head whose checks have not reported, naming no check", async () => {
    const { merge } = approvedUnit({ verdict: () => held, ports: explaining({}, []) });
    await expect(merge()).resolves.toMatchObject({ state: "awaiting-checks", reason: "checks-pending",
      detail: expect.stringContaining("checks have not reported"),
      payload: { checks: [], findings: [{ kind: "check-unfinished", check: null }] } });
  });

  it("asks for another try where its own runs could not be read", async () => {
    const { host, merge } = approvedUnit({ checks: () => unavailable, ports: namesNoCheck });
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-unavailable", detail: unavailable.detail,
      approvalAskedAgain: noNewApproval, payload: { checkpointHandle, observationKind: "unavailable", cause: "deadline",
        detail: unavailable.detail, checks: [], diagnosticFailures: [], verdict: "allowed", ...nothingFound, unread: [unavailable.detail] } });
    expect(printed(result).argv).toEqual(again);
    expect(host).toMatchObject({ lifts: 0, merges: 0 });
  });

  it.each(["pending", "failed"] as const)("merges past a %s reading of a check the host counts as met", async state => {
    const { host, merge } = approvedUnit({ checks: () => checkReading(state), ports: branchRules({}) });
    await expect(merge()).resolves.toMatchObject({ state: "merged", payload: { note: expect.stringContaining("ARC reads its checks differently:") } });
    expect(host.merges).toBe(1);
  });

  it.each([true, null, false])("names the base merge a branch that needs a current base gets, where Git shows the head contains it: %s", async contains => {
    const { host, merge } = approvedUnit({ verdict: () => behind, headContainsBase: contains });
    const result = await merge();
    if (contains === true) expect(result).toMatchObject({ reason: "host-pending" });
    else {
      expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "base-reconcile-required",
        coordinates: { observedBaseOid: BASE }, approvalAskedAgain: { value: 1, changed: ["head"] },
        remedy: { argv: ["arc", "base", "merge", "--expected-base", BASE, "--expected-head", HEAD] },
        payload: { checkpointHandle, plan: { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" },
          observation: { movement: "disjoint", admission: { state: "base-currentness-required", base: BASE, head: HEAD } } } });
    }
    expect(host).toMatchObject({ lifts: 0, merges: 0 });
  });

  it("sends a unit whose records are on its branch back to the checkpoint for that base merge", async () => {
    const { merge } = approvedUnit({ verdict: () => behind, overrides: { stateOffBranch: false } });
    await expect(merge()).resolves.toMatchObject({ state: "invalidated", reason: "drift-reconcile",
      payload: { final: { plan: { rule: "base-currentness-required" } } } });
  });

  it.each([
    { name: "another head in the check reading", changed: ["head"], liveTarget: { ...target, headSha: oid("f") },
      arranged: { checks: () => ({ ...observed, state: "stale-target", nextAction: "stop", actualHeadSha: oid("f") }) },
      payload: { approvedHead: HEAD, actualHead: oid("f") } },
    { name: "another repository in the check reading", changed: ["target"], liveTarget: { ...target, repository: "owner/other" },
      arranged: { checks: () => ({ ...observed, state: "target-mismatch", nextAction: "stop", actualRepository: "owner/other" }) },
      payload: { approvedRepository: "owner/repo", actualRepository: "owner/other" } },
    { name: "another head in the verdict", changed: ["head"], liveTarget: { ...target, headSha: oid("f") }, moved: { head: oid("f") },
      payload: { approvedHead: HEAD, actualHead: oid("f") } },
    { name: "another target branch in the verdict", changed: ["target"], liveTarget: { ...target, baseRef: "release" },
      moved: { baseRef: "release" }, payload: {} },
  ] as { name: string; changed: string[]; liveTarget: IntegrationMergeTarget; arranged?: Arranged; moved?: Partial<Host>; payload: object }[])(
    "ends the approval on $name", async ({ changed, liveTarget, arranged, moved, payload }) => {
      const { host, merge } = approvedUnit(arranged);
      Object.assign(host, moved);
      await expect(merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "head-mismatch",
        coordinates: { approvedTarget: target, observedTarget: liveTarget }, payload: { ...payload, liveTarget },
        remedy: { argv: ["arc", "integrate", "checkpoint", "example"] }, approvalAskedAgain: { value: 1, changed } });
      expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
    });
});

describe("what a merge reports before the host is asked", () => {
  const waiting = { checks: () => checkReading("pending"), ports: namesNoCheck };

  it("reports an open review while a check runs", async () => {
    const closure: ReviewClosure = { retired: [], blockers: [{ kind: "code-read-owed", headSha: HEAD, remedy: "Run the owed read." }] };
    const { merge } = approvedUnit({ ...waiting, overrides: { readClosure: async () => closure } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "review-closure-open",
      detail: "Run the owed read." });
  });

  it("reports a base that needs a merge while a check runs", async () => {
    const { merge } = approvedUnit({ ...waiting, overrides: { readFinalPlan: async current => ({ ...planned(current),
      plan: { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" } }) } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", reason: "base-reconcile-required", payload: { plan: { rule: "overlapping" } } });
  });

  it("answers a base that moved under a refusal before it asks the host again", async () => {
    let refused = false;
    const { host, merge } = approvedUnit({ verdict: state => state.merges === 0 ? allowed : held, refusal: "Base branch was modified.",
      overrides: { readFinalPlan: async (current, refusal) => {
        refused ||= refusal !== undefined;
        const plan = planned(current);
        return refused ? { ...plan, baseOid: oid("a"), observation: { ...plan.observation,
          feasibility: { state: "clean", base: oid("a"), head: HEAD }, admission: { ...plan.observation.admission, base: oid("a") } } } : plan;
      } } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "base-observation-changed",
      coordinates: { observedBaseOid: oid("a") }, remedy: { argv: again } });
    expect(host).toMatchObject({ locked: true, merges: 1 });
  });
});

describe("the last read, after the lock is lifted", () => {
  it.each(stops.filter(({ firstReadOnly }) => firstReadOnly !== true))("puts the lock back on $name", async stop => {
    const { reading, ...arranged } = stop.arranged;
    const { host, merge } = approvedUnit({ ...arranged, verdict: ({ locked }) => locked ? { ...allowed, rebaseable: true } : reading });
    expectStop(await merge(), stop);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("names a required check that lifting the lock restarted, with the way out", async () => {
    const { host, merge } = approvedUnit({ verdict: ({ locked }) => locked ? allowed : held, ports: explaining({}, [running]) });
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-pending", approvalAskedAgain: noNewApproval,
      detail: expect.stringContaining("mark the pull request ready on GitHub"), payload: { checks: [running], verdict: "held" } });
    expect(printed(result).argv).toEqual(again);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("reads only the verdict again where the branch requires no check", async () => {
    const { host, merge } = approvedUnit({ ports: namesNoCheck, checks: ({ locked }) => checkReading(locked ? "green" : "pending") });
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host).toMatchObject({ verdicts: 2, merges: 1 });
  });

  it("asks for another try where the host still shows a draft", async () => {
    const { host, merge } = approvedUnit({ verdict: ({ locked }) => ({ ...allowed, draft: !locked }) });
    const result = await merge();
    expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-pending",
      detail: expect.stringContaining("still shows the pull request as a draft") });
    expect(printed(result).argv).toEqual(again);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("puts the lock back before it names a base merge", async () => {
    const { host, merge } = approvedUnit({ verdict: ({ locked }) => locked ? allowed : behind });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "base-reconcile-required",
      approvalAskedAgain: { value: 1, changed: ["head"] } });
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it.each([
    { name: "head", moved: { head: oid("f") }, observedTarget: { ...target, headSha: oid("f") }, changed: ["head"], head: oid("f") },
    { name: "target branch", moved: { baseRef: "release" }, observedTarget: { ...target, baseRef: "release" }, changed: ["target"], head: HEAD },
    { name: "pull request", moved: { pullRequest: 43 }, observedTarget: { ...target, pullRequest: 43 }, changed: ["target"], head: HEAD },
  ])("puts the lock back on the approved pull request when the host reports another $name", async ({ moved, observedTarget, changed, head }) => {
    const { host, dependencies, merge } = approvedUnit({ onLift: state => { Object.assign(state, moved); } });
    const hold = vi.spyOn(dependencies, "holdLock");
    const read = vi.spyOn(dependencies, "refreshTarget");
    await expect(merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "head-mismatch",
      coordinates: { approvedTarget: target, observedTarget }, approvalAskedAgain: { value: 1, changed } });
    expect(read).toHaveBeenLastCalledWith({ ...target, headSha: head });
    expect(hold).toHaveBeenCalledExactlyOnceWith({ ...target, headSha: head });
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it.each([
    { name: "head", moved: { head: oid("f") }, observedTarget: { ...target, headSha: oid("f") }, head: oid("f") },
    { name: "target branch", moved: { baseRef: "release" }, observedTarget: { ...target, baseRef: "release" }, head: HEAD },
    { name: "pull request", moved: { pullRequest: 43 }, observedTarget: { ...target, pullRequest: 43 }, head: HEAD },
  ])("names the approved pull request in the repair when the lock read fails after a moved $name", async ({ moved, observedTarget, head }) => {
    const { dependencies, merge } = approvedUnit({ onLift: state => { Object.assign(state, moved); } });
    const read = vi.spyOn(dependencies, "refreshTarget").mockRejectedValueOnce(new Error("Could not read the pull request."));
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
    const { host, dependencies, merge } = approvedUnit({ checks: () => ({ ...observed, state: "unreported",
      nextAction: "complete", checks: [], detail: note }) });
    if (unclear) vi.spyOn(dependencies, "mergePinned").mockImplementationOnce(async () => {
      host.merged = true;
      throw new Error("The merge response was lost.");
    });
    await expect(merge()).resolves.toMatchObject({ state: "merged", payload: { note } });
    expect(host).toMatchObject({ lifts: 1, verdicts: 2 });
    expect(await merge()).not.toHaveProperty("payload.note");
  });

  it("does not read again where no lock was lifted", async () => {
    const { host, merge } = approvedUnit({ lock: "none", verdict: ({ verdicts }) => verdicts === 1 ? allowed : held, ports: missingReview });
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host).toMatchObject({ verdicts: 1, merges: 1 });
  });

  it.each([
    { name: "a hold", verdict: held, ports: missingReview, invalidationReason: "merge-blocked" },
    { name: "a base merge", verdict: behind, ports: {}, invalidationReason: "base-currentness-required" },
  ])("reports a lock it could not put back after $name", async ({ verdict, ports, invalidationReason }) => {
    const { host, merge } = approvedUnit({ verdict: ({ locked }) => locked ? allowed : verdict, ports,
      overrides: { holdLock: async () => { throw new Error("The host refused the lock."); } } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "relock-failed",
      payload: { invalidationReason }, remedy: { argv: ["arc", "merge", "lock", "hold", "-"] }, approvalAskedAgain: noNewApproval });
    expect(host).toMatchObject({ locked: false, merges: 0 });
  });
});

describe("a merge the host refused with nothing moved", () => {
  const refusal = "gh: Merge refused (HTTP 405)";
  const afterRefusal = (reading: Reading) => ({ merges }: Host) => merges === 0 ? allowed : reading;

  it.each([
    { name: "a missing review", reading: held, ports: missingReview, nextAction: "retry",
      evidence: { verdict: "held", ...nothingFound, findings: [{ kind: "review-required" }] },
      says: ["A review is required.", "can merge the pull request on GitHub"] },
    { name: "nothing", reading: allowed, ports: {}, nextAction: "retry", evidence: { verdict: "allowed", ...nothingFound }, says: [] },
    { name: "a head behind its base", reading: behind, ports: {}, nextAction: "retry", evidence: { verdict: "behind", ...nothingFound },
      says: ["latest base"] },
    { name: "a state ARC does not know", reading: { ...facts, verdict: "unrecognized", hostValue: "new-host-state" }, ports: {},
      nextAction: "stop", evidence: { verdict: "unrecognized", ...nothingFound }, says: ["\"new-host-state\""] },
  ] as { name: string; reading: Reading; ports: Partial<HostHoldPorts>; nextAction: string; evidence: object; says: string[] }[])(
    "gives the host's message and finds $name", async ({ reading, ports, nextAction, evidence, says }) => {
      const { host, merge } = approvedUnit({ refusal, verdict: afterRefusal(reading), ports });
      const result = await merge();
      expect(result).toMatchObject({ state: "blocked", nextAction, reason: "host-refused", detail: refusal, approvalAskedAgain: noNewApproval,
        coordinates: { approvedTarget: target, observedTarget: target, observedBaseOid: BASE },
        payload: { checkpointHandle, target, baseOid: BASE, detail: refusal, ...evidence } });
      const { argv, text } = printed(result);
      expect(argv).toEqual(again);
      for (const part of says) expect(text).toContain(part);
      // read once before the lock is lifted, once after it, and once behind the lock again
      expect(host).toMatchObject({ locked: true, lifts: 1, verdicts: 3, merges: 1 });
    });

  it("calls for a head it cannot rebase to stop", async () => {
    const { merge } = approvedUnit({ refusal, method: "rebase", verdict: afterRefusal({ ...allowed, rebaseable: false }) });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "stop", reason: "host-refused", detail: refusal,
      remedy: { argv: again, text: expect.stringContaining("cannot rebase this head") } });
  });

  it("leaves a pull request that then moved for the next attempt to compare", async () => {
    const { host, merge } = approvedUnit({ refusal, overrides: { createLockRequest: async asked => {
      const lockRequest = MergeLockTransitionRequestSchema.parse({ schemaVersion: 1, treeRoot: "/candidate",
        target: { repository: "owner/repo", pullRequest: 42, headSha: asked?.headSha ?? HEAD },
        vehicle: { kind: "work-unit", slug: "example", archiveCadence: "manual" } });
      host.baseRef = "release";
      return lockRequest;
    } } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-refused", detail: refusal,
      remedy: { argv: again, text: expect.stringContaining("release") }, payload: nothingFound });
  });

  it("keeps the host's message where the verdict cannot be read after it", async () => {
    const { merge } = approvedUnit({ refusal, verdict: ({ merges }) => {
      if (merges > 0) throw new Error("The read timed out.");
      return allowed;
    } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-refused", detail: refusal,
      remedy: { argv: again, text: expect.stringContaining("The read timed out.") },
      payload: { ...nothingFound, unread: [expect.stringContaining("The read timed out.")] } });
  });
});

describe("a delivery's merge", () => {
  const delivery = { stackPosition: "top", verdict: () => held, ports: missingReview } as const;

  it("asks the host nothing and merges", async () => {
    const { host, merge } = approvedUnit(delivery);
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host).toMatchObject({ verdicts: 0, merges: 1 });
  });

  it("still ends its approval on a failed check", async () => {
    const { host, merge } = approvedUnit({ ...delivery, checks: () => checkReading("failed") });
    await expect(merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "checks-failed",
      payload: { checks: [{ name: "CI", state: "failed" }] }, approvalAskedAgain: { value: 1, changed: ["head"] } });
    expect(host).toMatchObject({ verdicts: 0, merges: 0 });
  });

  it("reports a running check before anything else, with no answer from the host", async () => {
    const { host, merge } = approvedUnit({ ...delivery, checks: () => checkReading("pending"),
      overrides: { resolveMergeMethod: async () => { throw new Error("A delivery reads its checks first."); } } });
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", reason: "checks-pending", coordinates: { observedBaseOid: null },
      detail: "Required checks are still pending on the exact approved target." });
    expect(Object.keys(result.payload).sort()).toEqual(["approvedHead", "approvedTarget", "checkpointHandle", "checks", "diagnosticFailures",
      "observationKind", "retry"]);
    expect(host.verdicts).toBe(0);
  });

  it("still stops on a refusal, with a new checkpoint", async () => {
    const { host, merge } = approvedUnit({ ...delivery, refusal: "Merge refused." });
    const result = await merge();
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "host-refused",
      remedy: { argv: ["arc", "integrate", "checkpoint", "example"] } });
    expect(Object.keys(result.payload).sort()).toEqual(["baseOid", "detail", "observation", "target"]);
    expect(host).toMatchObject({ locked: true, verdicts: 0, merges: 1 });
  });
});

describe("the printed result", () => {
  it("prints the missing review and open thread even with eighty running checks", async () => {
    const { merge } = approvedUnit({ verdict: () => held, ports: crowdedHold });
    const result = await merge();
    const keepsReview = /A review is required.*Resolve 1 open review thread.*runner 1 is unfinished/u;
    expect(result).toMatchObject({ detail: expect.stringMatching(keepsReview) });
    expect(printed(result).text).toMatch(keepsReview);
    expect(readCommandResult(result).text).toMatch(keepsReview);
  });

  it("names the runs of the first failed checks, and where the rest are named", async () => {
    const failed = Array.from({ length: 80 }, (_, index): RequiredCheck => ({ name: `CI ${index + 1}`, state: "failed", witness: {
      repository: "owner/repo", pullRequest: 42, headSha: HEAD, event: "pull_request", runId: 200 + index, workflowId: 73, attempt: 2 } }));
    const { text } = printed(await approvedUnit({ verdict: () => held, ports: explaining({}, failed) }).merge());
    expect(text).toContain("CI 5 failed in run 204, attempt 2. The JSON result names the runs of 75 more failed checks.");
    expect(text).not.toContain("run 205");
  });

  it("prints each finding once, then the command to run again", async () => {
    const { merge } = approvedUnit({ verdict: () => held, ports: missingReview });
    const { stream, text } = readCommandResult(await merge());
    expect(stream).toBe("stderr");
    expect(text.split("A review is required.")).toHaveLength(2);
    expect(text).toContain("can merge the pull request on GitHub");
    expect(text).toContain("resume the design unit's integration, which confirms the merge and says what is left");
    expect(text).toContain(`Run: ${again.join(" ")}`);
  });

  it("prints the host's own message, then what explains it", async () => {
    const { merge } = approvedUnit({ refusal: "gh: Merge refused (HTTP 405)", ports: missingReview,
      verdict: ({ merges }) => merges === 0 ? allowed : held });
    const { text } = readCommandResult(await merge());
    expect(text).toMatch(/^blocked: gh: Merge refused \(HTTP 405\)\nNext: retry\nRemedy: A review is required\./u);
  });

  it("ties each reason to its next action, and lets a refusal retry or stop", async () => {
    const { merge } = approvedUnit({ verdict: () => held, ports: missingReview });
    const result = await merge();
    const other = (nextAction: string) => nextAction === "retry" ? "stop" : "retry";
    for (const { expected } of stops) {
      assertSchemaAccepts(IntegrationMergeResultSchema, { ...result, ...expected });
      assertSchemaRefuses(IntegrationMergeResultSchema, { ...result, ...expected, nextAction: other(expected.nextAction) });
    }
    for (const nextAction of ["retry", "stop"]) {
      assertSchemaAccepts(IntegrationMergeResultSchema, { ...result, reason: "host-refused", nextAction });
    }
  });
});
