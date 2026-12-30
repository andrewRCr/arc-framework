/** what a design unit's merge approval outlives, what ends it, and what a lock left off tells the reader */
import { describe, expect, it } from "vitest";
import { readCommandResult } from "../../../../src/handlers/command-result-reading.js";
import { composeIntegrationFinalPlan } from "../../../../src/scripts/integration/merge-composition.js";
import {
  IntegrationBindingChangedError, IntegrationMergeResultSchema, type IntegrationMergeDependencies, type IntegrationMergeResult,
} from "../../../../src/scripts/integration/merge.js";
import {
  holdMergeLock, MergeLockTransitionRequestSchema, releaseMergeLock, type MergeLockPort,
} from "../../../../src/scripts/review-gate/merge-lock.js";
import { resolveMergeMethod, type MergeMethod, type MergeMethodPolicyPort } from "../../../../src/scripts/review-gate/merge-method.js";
import type { GitMergeFeasibility } from "../../../../src/lib/git/index.js";
import { again, allowed, approvedUnit, BASE, checkpointHandle, HEAD, noNewApproval, oid, planned, printed, target,
  type Arranged, type Host } from "../../../helpers/approved-merge.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";

type Unit = ReturnType<typeof approvedUnit>;
type Drift = Parameters<typeof composeIntegrationFinalPlan>[0]["drift"];

/** a fault that lasts until the case clears it */
interface Fault { on: boolean }

const newCheckpoint = ["arc", "integrate", "checkpoint", "example"];
const moved = oid("f");
const nativeOwnership = { projectId: "123e4567-e89b-42d3-a456-426614174099", workItemUid: "123e4567-e89b-42d3-a456-426614174077" };

/** the final plan the command composes from what it read of Git and the host */
function finalPlan({ feasibility = { state: "clean", base: BASE, head: HEAD }, movement = "disjoint", overlap = null }: {
  feasibility?: GitMergeFeasibility; movement?: Drift["movement"]; overlap?: Drift["overlap"];
}) {
  return composeIntegrationFinalPlan({ target, feasibility, admission: planned(target).observation.admission,
    drift: { verdict: "clean", baseOid: BASE, headOid: HEAD, movement, integrationEvidence: null, overlap } });
}
const unavailablePlan = { status: "unavailable", target, baseOid: null, detail: "Fetching origin/main timed out." } as const;

/** answer the first read of the final plan otherwise while the fault lasts */
function planning(plan: Awaited<ReturnType<IntegrationMergeDependencies["readFinalPlan"]>>) {
  return ({ dependencies }: Unit, fault: Fault): void => {
    const read = dependencies.readFinalPlan;
    dependencies.readFinalPlan = async (...asked) => fault.on ? plan : read(...asked);
  };
}

/** resolve the merge method as the command does, over settings and rules a case can change */
function underPolicy({ dependencies }: Unit, readPolicy: MergeMethodPolicyPort["readPolicy"], configured: () => MergeMethod = () => "merge"): void {
  dependencies.resolveMergeMethod = (repository, stackPosition, baseRef) => resolveMergeMethod(configured(),
    { resolveRepository: async () => repository, readPolicy }, repository, stackPosition, baseRef);
}

/** lift and hold the lock as the command does, over the pull request as the host holds it at each step */
function realLock({ host, dependencies }: Unit, faults: { release?: Partial<MergeLockPort>; hold?: Partial<MergeLockPort> } = {}) {
  const port: MergeLockPort = {
    readMergeLock: async () => ({ state: "value", value: "draft" }),
    resolveRepository: async () => ({ repository: host.repository, defaultBranch: "main" }),
    resolvePullRequest: async (repository, number) => ({ repository, number, state: host.open ? "open" : "closed",
      headBranch: target.headRef, headRepository: repository, headSha: host.head, locked: host.locked }),
    checkReadiness: async asked => ({ schemaVersion: 1, mode: "review-readiness", diagnostics: [], state: "ready", nextAction: "none",
      payload: { target: asked.target, vehicle: asked.vehicle } }),
    applyTransition: async ({ transition }) => {
      host.locked = transition === "hold";
      if (transition === "release") host.lifts += 1;
    },
  };
  dependencies.releaseLock = async asked => releaseMergeLock(await dependencies.createLockRequest(asked), { ...port, ...faults.release });
  dependencies.holdLock = async asked => holdMergeLock(await dependencies.createLockRequest(asked), { ...port, ...faults.hold });
  return port;
}

/** a readiness answer that finds one thing wrong with the unit */
const notReady = (code: string, message: string): Partial<MergeLockPort> => ({ checkReadiness: async asked => {
  const fact = { code, path: "work-item/meta:example", message };
  return { schemaVersion: 1, mode: "review-readiness", state: "invalid", nextAction: "stop", diagnostics: [fact],
    payload: { target: asked.target, vehicle: asked.vehicle, facts: [fact] } };
} });

const failing = (message: string) => async (): Promise<never> => { throw new Error(message); };

interface Row {
  name: string;
  /** what the result says failed */
  says: string;
  arranged?: (fault: Fault) => Arranged;
  arrange?: (unit: Unit, fault: Fault) => void;
  /** what had happened by the time it failed */
  after?: Partial<Host>;
  /** what the same failure gives a delivery, with the members its count names */
  delivery: { state: string; nextAction: string; reason: string; changed: string[] | null };
}

const deliveryDrift = { state: "invalidated", nextAction: "checkpoint", reason: "drift-reconcile", changed: ["head"] };
const deliveryFailure = { state: "blocked", nextAction: "stop", reason: "operation-failed", changed: [] };
const deliveryRelease = { state: "invalidated", nextAction: "checkpoint", reason: "release-blocked", changed: [] };

/** make one read fail while the fault lasts */
function reading(name: string, member: keyof IntegrationMergeDependencies, delivery: Row["delivery"] = deliveryFailure, after?: Partial<Host>): Row {
  const says = `Reading ${name} timed out.`;
  return { name: `${name} it could not read`, says, delivery, after, arrange: ({ dependencies }, fault) => {
    const read = dependencies[member] as ((...asked: unknown[]) => Promise<unknown>) | undefined;
    Object.assign(dependencies, { [member]: async (...asked: unknown[]) => {
      if (fault.on) throw new Error(says);
      return read?.(...asked);
    } });
  } };
}

const beforeTheMerge: Row[] = [
  { name: "a final plan it could not read", says: "Fetching origin/main timed out.", arrange: planning(unavailablePlan), delivery: deliveryDrift },
  { name: "a merge Git could not test", says: "Git could not read the base tree.", delivery: deliveryDrift,
    arrange: planning(finalPlan({ feasibility: { state: "unavailable", base: BASE, head: HEAD, detail: "Git could not read the base tree." } })) },
  { name: "a base movement it could not tell", says: "Base movement is unknown.", delivery: deliveryDrift,
    arrange: planning(finalPlan({ movement: "unknown", overlap: { status: "unavailable", reason: "merge-base-failed" } })) },
  { name: "two reads of the base that disagree", says: "Checkpoint evidence coordinates disagree.",
    arrange: planning(finalPlan({ feasibility: { state: "clean", base: oid("a"), head: HEAD } })),
    delivery: { state: "invalidated", nextAction: "checkpoint", reason: "head-mismatch", changed: [] } },
  { name: "branch rules it could not read", says: "The branch rules timed out.",
    arrange: (unit, fault) => {
      const settled = unit.dependencies.resolveMergeMethod;
      const unread = { ...unit.dependencies };
      underPolicy({ ...unit, dependencies: unread }, failing("The branch rules timed out."));
      unit.dependencies.resolveMergeMethod = (...asked) => (fault.on ? unread.resolveMergeMethod : settled)(...asked);
    },
    delivery: { state: "invalidated", nextAction: "checkpoint", reason: "merge-method-moved", changed: null } },
  reading("whether it merged", "readMerged"),
  reading("the settlement", "executeSettlement"),
  reading("the pull request's status", "readStatus"),
  reading("the configured base", "readConfiguredBase"),
  reading("the merge method", "resolveMergeMethod"),
  reading("the final plan", "readFinalPlan"),
];

const atTheHost: Row[] = [
  { name: "a check reading that failed", says: "The checks timed out.", delivery: deliveryFailure,
    arranged: fault => ({ checks: () => { if (fault.on) throw new Error("The checks timed out."); return { schemaVersion: 1,
      mode: "review-checks-observe", repository: "owner/repo", pullRequest: 42, headSha: HEAD, state: "not-required", nextAction: "complete", checks: [] }; } }) },
  { name: "a merge call that failed", says: "The merge request timed out.", after: { lifts: 1 }, delivery: deliveryFailure,
    arrange: ({ dependencies }, fault) => {
      const merge = dependencies.mergePinned;
      dependencies.mergePinned = async (asked, method) => fault.on
        ? { state: "operation-failed", target: asked, detail: "The merge request timed out." } : merge(asked, method);
    } },
  reading("the merge's answer", "mergePinned", deliveryFailure, { lifts: 1 }),
  reading("the lock's answer", "releaseLock"),
];

const release = (name: string, says: string, faults: Partial<MergeLockPort>, after: Partial<Host> = { lifts: 0 }): Row => ({ name, says, after,
  delivery: deliveryRelease, arrange: (unit, fault) => {
    const working = { ...unit.dependencies };
    realLock({ ...unit, dependencies: working });
    realLock(unit, { release: faults });
    const refused = unit.dependencies.releaseLock;
    unit.dependencies.releaseLock = asked => (fault.on ? refused : working.releaseLock)(asked);
  } });

const lockNotLifted: Row[] = [
  release("a lock whose setting it could not read", "The merge.lock setting could not be resolved", { readMergeLock: async () => ({ state: "unreadable" }) }),
  release("a repository it could not read", "The authenticated repository could not be resolved.", { resolveRepository: failing("timed out") }),
  release("a pull request it could not read", "The guarded pull request could not be resolved.", { resolvePullRequest: failing("timed out") }),
  release("a pull request that was closed", "The guarded pull request is not open.", { resolvePullRequest: async (repository, number) => ({ repository, number,
    state: "closed", headBranch: target.headRef, headRepository: repository, headSha: HEAD, locked: true }) }),
  release("a lock the host would not lift", "The release transition against the pull request failed.", { applyTransition: failing("HTTP 502") }),
  release("a unit that is not ready", "Completion Notes are missing.", notReady("missing-completion-notes", "Completion Notes are missing.")),
];

const withRecordedOwner = ({ dependencies }: Unit): void => {
  const read = dependencies.readCheckpoint;
  dependencies.readCheckpoint = async (...asked) => {
    const checkpoint = await read(...asked);
    return checkpoint === null ? null : { ...checkpoint, nativeOwnership };
  };
};

async function expectKept(unit: Unit, fault: Fault, { says, after = {} }: Row): Promise<IntegrationMergeResult> {
  const result = await unit.merge();
  expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "operation-failed", detail: expect.stringContaining(says),
    coordinates: { approvedTarget: target }, payload: { checkpointHandle, detail: expect.stringContaining(says) }, approvalAskedAgain: noNewApproval });
  expect(printed(result).argv).toEqual(again);
  expect(unit.host).toMatchObject({ locked: true, merged: false, ...after });
  fault.on = false;
  await expect(unit.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  expect(unit.host.merged).toBe(true);
  return result;
}

describe("an attempt that failed, and the same approval once its cause is gone", () => {
  const rows = [...beforeTheMerge, ...atTheHost, ...lockNotLifted];

  it.each(rows)("merges on the same checkpoint after $name", async row => {
    const fault = { on: true }, unit = approvedUnit(row.arranged?.(fault));
    row.arrange?.(unit, fault);
    await expectKept(unit, fault, row);
  });

  it.each(rows)("still ends a delivery's attempt on $name", async ({ arranged, arrange, delivery: { changed, ...expected } }) => {
    const fault = { on: true }, unit = approvedUnit({ ...arranged?.(fault), stackPosition: "top" });
    arrange?.(unit, fault);
    const result = await unit.merge();
    expect(result).toMatchObject({ ...expected, approvalAskedAgain: changed === null ? { status: "unavailable" }
      : { status: "observed", value: changed.length, changed } });
    if (expected.reason !== "merge-method-moved") expect(result).toMatchObject({ remedy: { argv: newCheckpoint } });
    expect(unit.host).toMatchObject({ locked: true, merged: false });
  });

  it.each([
    { name: "the closure of its reviews", member: "readClosure", after: { lifts: 0 } },
    { name: "the merge lock's setting", member: "hostMerge", after: { lifts: 0 } },
  ] as const)("merges on the same checkpoint after it could not read $name", async ({ name, member, after }) => {
    const says = `Reading ${name} timed out.`, fault = { on: true }, unit = approvedUnit();
    const { hostMerge } = unit.dependencies;
    if (member === "readClosure") unit.dependencies.readClosure = async () => { if (fault.on) throw new Error(says); return undefined; };
    else Object.assign(unit.dependencies, { hostMerge: { ...hostMerge,
      readMergeLock: async () => { if (fault.on) throw new Error(says); return hostMerge.readMergeLock(); } } });
    await expectKept(unit, fault, { name, says, after, delivery: deliveryFailure });
  });

  it.each([{ locked: true, lifts: 0 }, { locked: false, lifts: 1 }])(
    "merges on the same checkpoint after a verdict it could not read where the lock is on: $locked", async ({ locked, lifts }) => {
      const fault = { on: true }, says = "The verdict timed out.";
      const unit = approvedUnit({ verdict: host => { if (fault.on && host.locked === locked) throw new Error(says); return allowed; } });
      await expectKept(unit, fault, { name: "a verdict", says, after: { lifts, merges: 0 }, delivery: deliveryFailure });
    });

  it.each([
    { refused: "refused", says: "gh: Merge refused (HTTP 405)" },
    { refused: "base-currentness-required", says: "The host requires the current base" },
  ] as const)("says what failed when it could not plan again after the host answered $refused", async ({ refused, says }) => {
    for (const plan of refused === "refused" ? [unavailablePlan] : [unavailablePlan, finalPlan({ movement: "unknown" })]) {
      const fault = { on: true }, unit = approvedUnit();
      const { mergePinned, readFinalPlan } = unit.dependencies;
      unit.dependencies.mergePinned = async (asked, method) => fault.on ? { state: refused, target: asked, detail: "gh: Merge refused (HTTP 405)" }
        : mergePinned(asked, method);
      unit.dependencies.readFinalPlan = async (asked, answer) => answer === undefined ? readFinalPlan(asked) : plan;
      const result = await expectKept(unit, fault, { name: refused, says, after: { lifts: 1 }, delivery: deliveryFailure });
      expect(result).toMatchObject({ detail: expect.stringContaining(plan.status === "unavailable" ? plan.detail : "Base movement is unknown.") });
    }
  });

  it("merges on the same checkpoint after it could not read who owns it", async () => {
    const fault = { on: true }, says = "Project identity record is missing.", unit = approvedUnit();
    withRecordedOwner(unit);
    unit.dependencies.validateCheckpointOwnership = async () => { if (fault.on) throw new Error(says); };
    await expectKept(unit, fault, { name: "an owner", says, after: { lifts: 0 }, delivery: deliveryFailure });
  });

  it.each([
    { name: "of another generation", bind: withRecordedOwner, error: new IntegrationBindingChangedError("identity", "The generation differs.") },
    { name: "with no owner", bind: () => {}, error: new Error("The native checkpoint has no ownership binding.") },
  ])("sends back a checkpoint $name, which no retry can use", async ({ bind, error }) => {
    const unit = approvedUnit();
    bind(unit);
    unit.dependencies.validateCheckpointOwnership = async () => { throw error; };
    await expect(unit.merge()).resolves.toMatchObject({ state: "blocked", nextAction: "stop", reason: "operation-failed", detail: error.message,
      remedy: { argv: newCheckpoint } });
  });

  it("asks for a new checkpoint where the checkpoint itself could not be read, and still merges on this one", async () => {
    const fault = { on: true }, unit = approvedUnit(), read = unit.dependencies.readCheckpoint;
    unit.dependencies.readCheckpoint = async (...asked) => { if (fault.on) throw new Error("The checkpoint store timed out."); return read(...asked); };
    await expect(unit.merge()).resolves.toMatchObject({ state: "blocked", nextAction: "stop", reason: "operation-failed",
      detail: "The checkpoint store timed out.", remedy: { argv: newCheckpoint } });
    fault.on = false;
    await expect(unit.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it.each([
    { name: "conflicts", plan: finalPlan({ feasibility: { state: "substantive-conflict", base: BASE, head: HEAD, paths: ["src/a.ts"] } }) },
    { name: "shares no history", plan: finalPlan({ movement: "unknown", overlap: { status: "unrelated" } }) },
  ])("ends the approval where the final plan $name with its base", async ({ plan }) => {
    const unit = approvedUnit();
    planning(plan)(unit, { on: true });
    await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "drift-reconcile",
      remedy: { argv: newCheckpoint }, approvalAskedAgain: { value: 1, changed: ["head"] } });
  });
});

describe("a lock that could not be lifted because something changed", () => {
  it.each([
    { name: "another head", changed: ["head"], arrange: ({ host }: Unit) => ({ resolveRepository: async () => {
      host.head = moved;
      return { repository: host.repository, defaultBranch: "main" };
    } }) },
    { name: "a head pushed as it came off, with the lock left off", changed: ["head"], arrange: ({ host }: Unit) => {
      let flips = 0;
      return { applyTransition: async () => {
        flips += 1;
        if (flips > 1) throw new Error("HTTP 502");
        Object.assign(host, { head: moved, locked: false });
      } };
    } },
    { name: "another repository", changed: ["target"], arrange: () => ({ resolveRepository: async () => ({ repository: "owner/other", defaultBranch: "main" }) }) },
    { name: "another pull request", changed: ["target"], arrange: () => ({ resolvePullRequest: async (repository: string) => ({ repository, number: 43,
      state: "open" as const, headBranch: target.headRef, headRepository: repository, headSha: HEAD, locked: true }) }) },
    { name: "another branch", changed: ["target"], arrange: () => notReady("vehicle-branch-mismatch", "The pull-request head branch does not match.") },
  ])("ends the approval on $name", async ({ changed, arrange }) => {
    const unit = approvedUnit();
    realLock(unit, { release: arrange(unit) });
    await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "release-blocked",
      remedy: { argv: newCheckpoint }, approvalAskedAgain: { value: 1, changed } });
    expect(unit.host).toMatchObject({ locked: true, merges: 0 });
  });
});

describe("a lock that could not be put back", () => {
  const lockCommand = ["arc", "merge", "lock", "hold", "-"];
  /** what stops an attempt once it has lifted the lock */
  const heldAfterLift: Arranged = { verdict: ({ locked }) => locked ? allowed : { ...allowed, verdict: "pending", detail: "GitHub is still computing." } };
  const lockFaults = [
    { name: "the lock is refused", failure: "The hold transition against the pull request failed.",
      arrange: (unit: Unit, fault: Fault) => realLock(unit, { hold: { applyTransition: async ({ transition }) => {
        if (fault.on) throw new Error("HTTP 502");
        unit.host.locked = transition === "hold";
      } } }) },
    { name: "the lock's call fails", failure: "The lock call timed out.", arrange: (unit: Unit, fault: Fault) => {
      const port = realLock(unit), { holdLock } = unit.dependencies;
      unit.dependencies.holdLock = async asked => { if (fault.on) throw new Error("The lock call timed out."); return holdLock(asked); };
      return port;
    } },
    { name: "the read before it fails", failure: "The pull request list timed out.", arrange: (unit: Unit, fault: Fault) => {
      const port = realLock(unit), { refreshTarget } = unit.dependencies;
      unit.dependencies.refreshTarget = async asked => { if (fault.on) throw new Error("The pull request list timed out."); return refreshTarget(asked); };
      return port;
    } },
  ];

  function expectLeftOff(result: IntegrationMergeResult, failure: string, headSha = HEAD): unknown {
    expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "relock-failed", approvalAskedAgain: noNewApproval,
      detail: expect.stringMatching(/^The pull request may still be unlocked\./u), payload: { checkpointHandle },
      remedy: { argv: lockCommand, stdin: { target: { repository: "owner/repo", pullRequest: 42, headSha } } } });
    if (result.state !== "blocked") throw new Error("Expected a stop");
    expect(result.detail).toContain(failure);
    expect(result.remedy.text).toContain(`Then run \`${again.join(" ")}\`, even if the lock is refused.`);
    return result.remedy.stdin;
  }

  it.each(lockFaults)("prints the lock's command where $name, and merges on the same checkpoint after it", async ({ failure, arrange }) => {
    const fault = { on: true };
    const unit = approvedUnit({ ...heldAfterLift, verdict: host => fault.on ? heldAfterLift.verdict!(host) : allowed });
    const port = arrange(unit, fault);
    const result = await unit.merge();
    expect(result).toMatchObject({ detail: expect.stringContaining("GitHub is still computing."), payload: { invalidationReason: "merge-blocked" } });
    const stdin = expectLeftOff(result, failure);
    expect(unit.host).toMatchObject({ locked: false, lifts: 1, merges: 0 });

    fault.on = false;
    await expect(holdMergeLock(MergeLockTransitionRequestSchema.parse(stdin), port)).resolves.toMatchObject({ state: "held" });
    expect(unit.host.locked).toBe(true);
    await expect(unit.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it.each(lockFaults)("still stops a delivery where $name", async ({ name, arrange }) => {
    const fault = { on: false }, unit = approvedUnit({ stackPosition: "top" });
    arrange(unit, fault);
    // a delivery reads its target once before it merges, so only the read that puts the lock back fails
    unit.dependencies.mergePinned = async asked => {
      fault.on = true;
      return { state: "head-moved", target: asked, actualHead: moved, detail: "The head moved." };
    };
    const read = name === "the read before it fails";
    await expect(unit.merge()).resolves.toMatchObject({ state: "blocked", nextAction: "stop", payload: { invalidationReason: "head-moved" },
      reason: read ? "operation-failed" : "relock-failed", remedy: { argv: read ? newCheckpoint : lockCommand }, approvalAskedAgain: { value: 1, changed: ["head"] } });
    expect(unit.host.locked).toBe(false);
  });

  it("prints the lock's command, then what to run after it", async () => {
    const unit = approvedUnit(heldAfterLift);
    lockFaults[0]!.arrange(unit, { on: true });
    const { stream, text } = readCommandResult(await unit.merge());
    expect(stream).toBe("stderr");
    expect(text).toMatch(/^blocked: The pull request may still be unlocked\. .*\nNext: retry\nRemedy: .*Then run `arc integrate merge example .*`, even if the lock is refused\.\nRun: printf .* \| arc merge lock hold -$/u);
  });

  it.each([
    { name: "the merge call saw another head", arrange: ({ dependencies, host }: Unit) => {
      dependencies.mergePinned = async asked => {
        host.head = moved;
        return { state: "head-moved", target: asked, actualHead: moved, detail: "The head moved." };
      };
    } },
    { name: "the last plan saw another head", arrange: ({ dependencies, host }: Unit) => {
      dependencies.readFinalPlan = async asked => {
        host.head = moved;
        return planned({ ...asked, headSha: moved });
      };
    } },
    { name: "the status saw another head", arrange: ({ dependencies, host }: Unit) => {
      host.head = moved;
      dependencies.readStatus = async () => ({ actualHead: HEAD, lifecycleComplete: true, lifecycleVersion: "meta-example:v1",
        target: { ...target, headSha: moved } });
    } },
  ])("names the head it read last where $name, and only the next attempt counts the new approval", async ({ arrange }) => {
    const fault = { on: true }, unit = approvedUnit(), { readStatus } = unit.dependencies;
    lockFaults[2]!.arrange(unit, fault);
    arrange(unit);
    expectLeftOff(await unit.merge(), "The pull request list timed out.", moved);
    fault.on = false;
    unit.dependencies.readStatus = async asked => ({ ...await readStatus(asked), target: { ...target, headSha: unit.host.head } });
    await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "head-mismatch",
      approvalAskedAgain: { value: 1, changed: ["head"] } });
    expect(unit.host.locked).toBe(true);
  });

  it("says nothing of a lock where the project has none", async () => {
    const fault = { on: true }, unit = approvedUnit({ lock: "none" });
    const { readFinalPlan, refreshTarget } = unit.dependencies;
    unit.dependencies.readFinalPlan = async asked => { if (fault.on) throw new Error("The host is unreachable."); return readFinalPlan(asked); };
    unit.dependencies.refreshTarget = async asked => { if (fault.on) throw new Error("The host is unreachable."); return refreshTarget(asked); };
    const result = await unit.merge();
    expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "operation-failed", detail: "The host is unreachable." });
    expect(printed(result).argv).toEqual(again);
    fault.on = false;
    await expect(unit.merge()).resolves.toMatchObject({ state: "merged" });
  });

  it("still says the pull request may be unlocked where it cannot name the lock's command", async () => {
    const unit = approvedUnit(heldAfterLift);
    unit.dependencies.holdLock = failing("The lock call timed out.");
    unit.dependencies.createLockRequest = failing("The settings could not be read.");
    const result = await unit.merge();
    expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "operation-failed",
      detail: expect.stringMatching(/^The pull request may still be unlocked\. .*The lock call timed out\./u) });
    expect(printed(result).argv).toEqual(again);
  });
});

describe("a pull request the approved target no longer finds", () => {
  const status = (observed: Partial<typeof target>) => async () => ({ actualHead: HEAD, lifecycleComplete: true, lifecycleVersion: "meta-example:v1",
    target: { ...target, ...observed } });

  it.each([
    { name: "retargeted", change: { baseRef: "release" }, observed: { baseRef: "release" }, relocked: true },
    { name: "closed for another one", change: { open: false }, observed: { pullRequest: 43 }, relocked: false },
    { name: "in a repository that was renamed", change: { repository: "owner/renamed" }, observed: { repository: "owner/renamed" }, relocked: false },
  ])("ends the approval on one $name, whatever that does to its lock", async ({ change, observed, relocked }) => {
    const unit = approvedUnit();
    realLock(unit);
    Object.assign(unit.host, change, { locked: false });
    unit.dependencies.readStatus = status(observed);
    await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "head-mismatch",
      coordinates: { approvedTarget: target, observedTarget: { ...target, ...observed } }, approvalAskedAgain: { value: 1, changed: ["target"] } });
    expect(unit.host.locked).toBe(relocked);
  });

  it("puts the lock back on one retargeted as the merge call failed", async () => {
    const unit = approvedUnit();
    realLock(unit);
    unit.dependencies.mergePinned = async asked => {
      unit.host.baseRef = "release";
      return { state: "operation-failed", target: asked, detail: "The merge request timed out." };
    };
    const result = await unit.merge();
    expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "operation-failed", approvalAskedAgain: noNewApproval });
    expect(unit.host).toMatchObject({ locked: true, lifts: 1 });
  });
});

describe("the approved merge method", () => {
  type Policy = Record<MergeMethod, boolean> & { mergeQueue?: true };
  const everyMethod: Policy = { merge: true, rebase: true, squash: true };

  /** a unit approved under one policy, at a branch whose policy and configured method a case can change */
  async function approvedUnder(arranged: Arranged = {}) {
    const unit = approvedUnit(arranged), policy = { now: everyMethod, configured: "merge" as MergeMethod };
    underPolicy(unit, async () => policy.now, () => policy.configured);
    const approved = await unit.dependencies.resolveMergeMethod("owner/repo", arranged.stackPosition ?? "non-delivery", "main");
    const read = unit.dependencies.readCheckpoint;
    unit.dependencies.readCheckpoint = async (...asked) => {
      const checkpoint = await read(...asked);
      return checkpoint === null || approved.state !== "validated" ? null : { ...checkpoint, mergeMethod: { ...approved, repository: "owner/repo" } };
    };
    return { unit, policy };
  }

  it("outlives a change to a method nobody chose", async () => {
    const { unit, policy } = await approvedUnder();
    policy.now = { ...everyMethod, squash: false };
    await expect(unit.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it("still ends a delivery's approval on that change", async () => {
    const { unit, policy } = await approvedUnder({ stackPosition: "top" });
    policy.now = { ...everyMethod, squash: false };
    await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", reason: "merge-method-moved",
      approvalAskedAgain: { value: 1, changed: ["policy"] } });
  });

  it.each([
    { name: "a rule that forbids it", now: { ...everyMethod, merge: false }, reason: "method-disallowed",
      says: "Check the branch rules and align merge.strategy with the allowed methods" },
    { name: "a merge queue", now: { ...everyMethod, mergeQueue: true as const }, reason: "merge-queue",
      detail: "Add the pull request to the queue on GitHub", says: "Add the pull request to the queue on GitHub" },
  ])("ends on $name, and goes through again once that is undone", async ({ now, reason, detail = "", says }) => {
    const { unit, policy } = await approvedUnder();
    policy.now = now;
    const result = await unit.merge();
    expect(result).toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "merge-method-moved",
      detail: expect.stringContaining(detail), payload: { mergeMethod: { reason } },
      remedy: { text: expect.stringContaining(says), argv: ["arc", "review", "merge-method", "resolve", "--base", "main"] },
      approvalAskedAgain: { status: "observed", value: 1, changed: ["method"] } });
    policy.now = everyMethod;
    await expect(unit.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it("ends on another configured method, and names nothing else", async () => {
    const { unit, policy } = await approvedUnder();
    Object.assign(policy, { configured: "squash", now: { ...everyMethod, rebase: false } });
    await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", reason: "merge-method-moved",
      approvalAskedAgain: { value: 1, changed: ["method"] } });
  });

  it("ends on a method resolved for another repository", async () => {
    const { unit } = await approvedUnder(), resolve = unit.dependencies.resolveMergeMethod;
    unit.dependencies.resolveMergeMethod = async (_repository, ...asked) => resolve("other/repo", ...asked);
    await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", reason: "merge-method-moved",
      approvalAskedAgain: { value: 1, changed: ["policy"] } });
  });
});

describe("a change that is undone", () => {
  type Status = Awaited<ReturnType<IntegrationMergeDependencies["readStatus"]>>;
  const approved: Status = { actualHead: HEAD, lifecycleComplete: true, lifecycleVersion: "meta-example:v1", target };
  const edited = { lifecycleVersion: "meta-example:v2" };

  function watched(arranged: Arranged = {}) {
    const unit = approvedUnit(arranged), now = { status: approved, base: "main" };
    unit.dependencies.readStatus = async () => now.status;
    unit.dependencies.readConfiguredBase = async () => now.base;
    return { unit, now };
  }

  it.each([
    { name: "a changed record", change: edited, reason: "record-moved", changed: ["record"] },
    { name: "a record that is gone", change: { lifecycleVersion: null, lifecycleComplete: false }, reason: "record-moved", changed: ["record"] },
    { name: "an incomplete lifecycle", change: { lifecycleComplete: false }, reason: "lifecycle-moved", changed: ["record"] },
    { name: "another local head", change: { actualHead: moved }, reason: "head-mismatch", changed: ["head"] },
    { name: "another published head", change: { target: { ...target, headSha: moved } }, reason: "head-mismatch", changed: ["head"] },
  ])("ends the approval on $name, and merges on it once that is taken back", async ({ change, reason, changed }) => {
    const { unit, now } = watched();
    now.status = { ...approved, ...change };
    const result = await unit.merge();
    expect(result).toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason, remedy: { argv: newCheckpoint },
      approvalAskedAgain: { status: "observed", value: 1, changed } });
    expect(unit.host).toMatchObject({ locked: true, merges: 0 });
    now.status = approved;
    await expect(unit.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it("says that the record changed, beside both versions", async () => {
    const { unit, now } = watched();
    now.status = { ...approved, ...edited };
    const result = await unit.merge();
    expect(result).toMatchObject({ detail: "The design unit's record changed after the approval.",
      payload: { checkpointLifecycleVersion: "meta-example:v1", liveLifecycleVersion: "meta-example:v2" } });
    assertSchemaAccepts(IntegrationMergeResultSchema, result);
  });

  it.each([
    { name: "the local head", status: { actualHead: moved }, changed: ["head"] },
    { name: "the published head", status: { target: { ...target, headSha: moved } }, changed: ["head"] },
    { name: "the pull request", status: { target: { ...target, pullRequest: 43 } }, changed: ["target"] },
    { name: "the repository", status: { target: { ...target, repository: "owner/other" } }, changed: ["target"] },
    { name: "the target branch", status: { target: { ...target, baseRef: "release" } }, changed: ["target"] },
    { name: "the head branch", status: { target: { ...target, headRef: "feat/other" } }, changed: ["target"] },
    { name: "the configured base branch", status: {}, base: "release", changed: ["target"] },
  ])("keeps the head's reason where $name changed with the record", async ({ status, base = "main", changed }) => {
    const { unit, now } = watched();
    Object.assign(now, { status: { ...approved, ...edited, ...status }, base });
    await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", reason: "head-mismatch", approvalAskedAgain: { value: 1, changed } });
  });

  it("still reports a delivery's changed record as a moved head", async () => {
    const { unit, now } = watched({ stackPosition: "top" });
    now.status = { ...approved, ...edited };
    await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", reason: "head-mismatch", approvalAskedAgain: { value: 0, changed: [] } });
  });

  it.each([{ stackPosition: "non-delivery", value: 1, changed: ["settlement"] }, { stackPosition: "top", value: 0, changed: [] }] as const)(
    "ends the approval of a $stackPosition unit whose saved settlement no longer matches, counting $value", async ({ stackPosition, ...count }) => {
      const unit = approvedUnit({ stackPosition }), { executeSettlement } = unit.dependencies;
      unit.dependencies.executeSettlement = async () => ({ state: "invalidated", reason: "stale", dispositionId: "finding-1", completedActions: 0 });
      await expect(unit.merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "settlement-invalidated",
        approvalAskedAgain: count });
      unit.dependencies.executeSettlement = executeSettlement;
      await expect(unit.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
    });
});

it("lets a failure and a lock left off stop a delivery and retry anything else, and nothing in between", async () => {
  const unit = approvedUnit();
  planning(unavailablePlan)(unit, { on: true });
  const result = await unit.merge();
  for (const reason of ["operation-failed", "relock-failed"]) {
    for (const nextAction of ["retry", "stop"]) assertSchemaAccepts(IntegrationMergeResultSchema, { ...result, reason, nextAction });
    assertSchemaRefuses(IntegrationMergeResultSchema, { ...result, reason, nextAction: "checkpoint" });
  }
});
