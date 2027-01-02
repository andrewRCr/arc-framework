/** what an Errand's merge approval outlives, what ends it, and what a lock left off tells the reader */
import { describe, expect, it } from "vitest";
import { formatErrandMergeResult } from "../../../../src/handlers/errand-merge.js";
import { composeErrandFinalPlan } from "../../../../src/scripts/integration/errand-merge-composition.js";
import { mergeErrand, type ErrandMergeDependencies, type ErrandMergeFinalPlan, type ErrandMergeResult } from "../../../../src/scripts/integration/errand-merge.js";
import { IntegrationBindingChangedError } from "../../../../src/scripts/integration/merge.js";
import { holdMergeLock, MergeLockTransitionRequestSchema, type MergeLockPort } from "../../../../src/scripts/review-gate/merge-lock.js";
import type { MergeMethod } from "../../../../src/scripts/review-gate/merge-method.js";
import type { GitMergeFeasibility } from "../../../../src/lib/git/index.js";
import { again, approvedErrand, mergeAfterLock, printed, type ErrandArranged } from "../../../helpers/approved-errand.js";
import { allowed, BASE, failing, HEAD, noNewApproval, notReady, oid, planned, realLock, target, underPolicy, type Host } from "../../../helpers/approved-merge.js";
import { checkReading } from "../../../helpers/integration-checkpoint.js";

type Errand = ReturnType<typeof approvedErrand>;
type Drift = Parameters<typeof composeErrandFinalPlan>[0]["drift"];
type Failure = Extract<ErrandMergeResult, { state: "operation-failed" }>["reason"];

/** a fault that lasts until the case clears it */
interface Fault { on: boolean }

const moved = oid("f");

/** the final plan the command composes from what it read of Git and the host */
function finalPlan({ feasibility = { state: "clean", base: BASE, head: HEAD }, movement = "disjoint",
  overlap = { status: "available", substantivePaths: [], regenerablePaths: [] } }: {
  feasibility?: GitMergeFeasibility; movement?: Drift["movement"]; overlap?: Drift["overlap"];
}): ErrandMergeFinalPlan {
  return composeErrandFinalPlan({ target, feasibility, admission: planned(target).observation.admission,
    drift: { verdict: "clean", baseOid: BASE, headOid: HEAD, movement, integrationEvidence: null, overlap } });
}
const unavailablePlan = { status: "unavailable", target, baseOid: null, detail: "Fetching origin/main timed out." } as const;
const unknownMovement = finalPlan({ movement: "unknown", overlap: { status: "unavailable", reason: "merge-base-failed" } });

/** answer the first read of the final plan otherwise while the fault lasts */
function planning(plan: ErrandMergeFinalPlan) {
  return ({ dependencies }: Errand, fault: Fault): void => {
    const read = dependencies.readFinalPlan;
    dependencies.readFinalPlan = async (...asked) => fault.on ? plan : read(...asked);
  };
}

interface Row {
  name: string;
  /** what the result says failed */
  says: string;
  reason: Failure;
  arranged?: (fault: Fault) => ErrandArranged;
  arrange?: (errand: Errand, fault: Fault) => void;
  /** what had happened by the time it failed */
  after?: Partial<Host>;
}

/** make one read fail while the fault lasts, from the given call on */
function reading(name: string, member: keyof ErrandMergeDependencies, { reason = "provider-operation-failed", from = 1, after }: {
  reason?: Failure; from?: number; after?: Partial<Host> } = {}): Row {
  const says = `Reading ${name} timed out.`;
  return { name: `${name} it could not read`, says, reason, after, arrange: ({ dependencies }, fault) => {
    const read = dependencies[member] as (...asked: unknown[]) => Promise<unknown>;
    let calls = 0;
    Object.assign(dependencies, { [member]: async (...asked: unknown[]) => {
      calls += 1;
      if (fault.on && calls >= from) throw new Error(says);
      return read(...asked);
    } });
  } };
}

const unreadPlan = "drift-observation-failed";
const beforeTheMerge: Row[] = [
  { name: "a final plan it could not read", says: "Fetching origin/main timed out.", reason: unreadPlan, arrange: planning(unavailablePlan) },
  { name: "a merge Git could not test", says: "Git could not read the base tree.", reason: unreadPlan,
    arrange: planning(finalPlan({ feasibility: { state: "unavailable", base: BASE, head: HEAD, detail: "Git could not read the base tree." } })) },
  { name: "a base movement it could not tell", says: "Base movement is unknown.", reason: unreadPlan, arrange: planning(unknownMovement) },
  { name: "two reads of the base that disagree", says: "Checkpoint evidence coordinates disagree.", reason: unreadPlan,
    arrange: planning(finalPlan({ feasibility: { state: "clean", base: oid("a"), head: HEAD } })) },
  { name: "branch rules it could not read", says: "The branch rules timed out.", reason: "merge-method-resolution-failed",
    arrange: ({ unit }, fault) => {
      const settled = unit.dependencies.resolveMergeMethod, unread = { ...unit.dependencies };
      underPolicy({ dependencies: unread }, failing("The branch rules timed out."));
      unit.dependencies.resolveMergeMethod = (...asked) => (fault.on ? unread.resolveMergeMethod : settled)(...asked);
    } },
  { name: "a merge method it could not check", says: "The merge method's rules could not be read.", reason: "merge-method-resolution-failed",
    arrange: ({ unit }, fault) => {
      const settled = unit.dependencies.resolveMergeMethod;
      unit.dependencies.resolveMergeMethod = async (...asked) => fault.on ? { schemaVersion: 1, mode: "review-merge-method-resolve", repository: null,
        stackPosition: "non-delivery", state: "blocked", nextAction: "stop", reason: "invalid-input", configuredMethod: null, allowedMethods: [],
        remedy: { invariant: "The setting must be readable.", text: "Repair the setting.", argv: ["arc", "verify"] } } : settled(...asked);
    } },
  reading("whether it merged", "readMerged"),
  reading("the Errand's records", "readCurrentIdentity", { reason: "identity-observation-failed" }),
  reading("the Errand's records once more", "readCurrentIdentity", { reason: "identity-observation-failed", from: 2 }),
  reading("the pull request", "refreshTarget"),
  reading("the merge method", "resolveMergeMethod"),
  reading("the final plan", "readFinalPlan"),
  reading("the closure of its reviews", "readClosure"),
  reading("the checks", "observeChecks"),
];

const atTheHost: Row[] = [
  { name: "a lock setting it could not read", says: "The settings timed out.", reason: "provider-operation-failed", arrange: ({ dependencies }, fault) => {
    const { hostMerge } = dependencies;
    Object.assign(dependencies, { hostMerge: { ...hostMerge, readMergeLock: async () => {
      if (fault.on) throw new Error("The settings timed out.");
      return hostMerge.readMergeLock();
    } } });
  } },
  ...[{ locked: true, lifts: 0 }, { locked: false, lifts: 1 }].map(({ locked, lifts }): Row => ({ says: "The verdict timed out.",
    name: `a verdict it could not read while the pull request was ${locked ? "locked" : "unlocked"}`, reason: "provider-operation-failed", after: { lifts },
    arranged: fault => ({ verdict: host => { if (fault.on && host.locked === locked) throw new Error("The verdict timed out."); return allowed; } }) })),
  { name: "a merge call that failed", says: "The merge request timed out.", after: { lifts: 1 }, reason: "provider-operation-failed",
    arrange: ({ dependencies }, fault) => {
      const merge = dependencies.mergePinned;
      dependencies.mergePinned = async (asked, method) => fault.on
        ? { state: "operation-failed", target: asked, detail: "The merge request timed out." } : merge(asked, method);
    } },
  reading("the merge's answer", "mergePinned", { after: { lifts: 1 } }),
  reading("the lock's answer", "releaseLock", { reason: "lock-operation-failed" }),
  { name: "a refusal that matched no plan", says: "gh: Merge refused (HTTP 405)", after: { lifts: 1 }, reason: "provider-operation-failed",
    arrange: ({ dependencies }, fault) => {
      const { mergePinned } = dependencies;
      dependencies.mergePinned = async (asked, method) => fault.on ? { state: "refused", target: asked, detail: "gh: Merge refused (HTTP 405)" }
        : mergePinned(asked, method);
      dependencies.readFinalPlan = async asked => planned(asked);
    } },
];

const release = (name: string, says: string, faults: Partial<MergeLockPort>): Row => ({ name, says, reason: "lock-operation-failed", after: { lifts: 0 },
  arrange: ({ host, unit }, fault) => {
    const working = { ...unit.dependencies };
    realLock({ host, dependencies: working });
    realLock(unit, { release: faults });
    const refused = unit.dependencies.releaseLock;
    unit.dependencies.releaseLock = asked => (fault.on ? refused : working.releaseLock)(asked);
  } });

const lockNotLifted: Row[] = [
  release("a lock whose setting it could not read", "The merge.lock setting could not be resolved", { readMergeLock: async () => ({ state: "unreadable" }) }),
  release("a repository it could not read", "The authenticated repository could not be resolved.", { resolveRepository: failing("timed out") }),
  release("a pull request the lock could not read", "The guarded pull request could not be resolved.", { resolvePullRequest: failing("timed out") }),
  release("a pull request that was closed", "The guarded pull request is not open.", { resolvePullRequest: async (repository, number) => ({ repository, number,
    state: "closed", headBranch: target.headRef, headRepository: repository, headSha: HEAD, locked: true }) }),
  release("a lock the host would not lift", "The release transition against the pull request failed.", { applyTransition: failing("HTTP 502") }),
  release("a record that conflicts", "Two people edited the Errand.", notReady("errand-record-conflict", "Two people edited the Errand.")),
  release("a branch link that is wrong", "The Errand's branch link differs.", notReady("errand-branch-mismatch", "The Errand's branch link differs.")),
];

async function expectKept(errand: Errand, fault: Fault, { says, reason, after = {} }: Row): Promise<ErrandMergeResult> {
  const result = await errand.merge();
  expect(result).toMatchObject({ state: "operation-failed", nextAction: "retry", reason, approvalAskedAgain: noNewApproval });
  expect(formatErrandMergeResult(result, false).text).toContain(says);
  expect(printed(result)).toMatchObject({ argv: again, stdin: errand.request });
  expect(errand.host).toMatchObject({ locked: true, merged: false, ...after });
  fault.on = false;
  await expect(errand.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  expect(errand.host.merged).toBe(true);
  return result;
}

describe("an attempt that failed, and the same request once its cause is gone", () => {
  it.each([...beforeTheMerge, ...atTheHost, ...lockNotLifted])("merges on the same request after $name", async row => {
    const fault = { on: true }, errand = approvedErrand(row.arranged?.(fault));
    row.arrange?.(errand, fault);
    await expectKept(errand, fault, row);
  });

  it.each([
    { answer: "refused", plan: unavailablePlan, says: "Fetching origin/main timed out." },
    { answer: "refused", plan: unknownMovement, says: "Base movement is unknown." },
    { answer: "refused", plan: null, says: "Planning again timed out." },
    { answer: "base-currentness-required", plan: unavailablePlan, says: "Fetching origin/main timed out." },
    { answer: "base-currentness-required", plan: unknownMovement, says: "Base movement is unknown." },
    { answer: "base-currentness-required", plan: null, says: "Planning again timed out." },
  ] as const)("says that the host answered $answer, and what failed when it planned again: $says", async ({ answer, plan, says }) => {
    const fault = { on: true }, errand = approvedErrand(), { dependencies } = errand;
    const { mergePinned, readFinalPlan } = dependencies;
    dependencies.mergePinned = async (asked, method) => fault.on ? { state: answer, target: asked, detail: "gh: Merge refused (HTTP 405)" }
      : mergePinned(asked, method);
    dependencies.readFinalPlan = async (asked, override) => {
      if (override === undefined) return readFinalPlan(asked);
      if (plan === null) throw new Error(says);
      return plan;
    };
    const result = await expectKept(errand, fault, { name: answer, says, reason: unreadPlan, after: { lifts: 1 } });
    expect(result).toMatchObject({ detail: expect.stringContaining("gh: Merge refused (HTTP 405)") });
  });

  it.each([
    { name: "a conflict", plan: finalPlan({ feasibility: { state: "substantive-conflict", base: BASE, head: HEAD, paths: ["src/a.ts"] } }),
      expected: { state: "conflict", nextAction: "stop", reason: "substantive-conflict", paths: ["src/a.ts"] } },
    { name: "a base it shares no history with", plan: finalPlan({ movement: "unknown", overlap: { status: "unrelated" } }),
      expected: { state: "conflict", nextAction: "stop", reason: "unsafe-reconcile" } },
  ])("still stops on $name", async ({ plan, expected }) => {
    const errand = approvedErrand();
    planning(plan)(errand, { on: true });
    await expect(errand.merge()).resolves.toMatchObject(expected);
    expect(errand.host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
  });

  it("ends the approval on a plan that could not be made for another head", async () => {
    const errand = approvedErrand();
    planning({ ...planned({ ...target, headSha: moved }), plan: { state: "blocked", reason: "unsafe-reconcile" } })(errand, { on: true });
    await expect(errand.merge()).resolves.toMatchObject({ state: "invalidated", reason: "target-moved", approvalAskedAgain: { value: 1, changed: ["head"] } });
  });

  it("counts one new approval where a read shows that the pull request changed", async () => {
    const errand = approvedErrand();
    errand.dependencies.readFinalPlan = async () => { throw new IntegrationBindingChangedError("target", "The pull request is no longer open."); };
    await expect(errand.merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "request-approval", reason: "target-moved",
      detail: "The pull request is no longer open.", approvalAskedAgain: { value: 1, changed: ["target"] } });
  });
});

describe("a lock that could not be lifted because something changed", () => {
  it.each([
    { name: "another head", changed: ["head"], arrange: ({ host }: Errand) => ({ resolveRepository: async () => {
      host.head = moved;
      return { repository: host.repository, defaultBranch: "main" };
    } }) },
    { name: "another repository", changed: ["target"], arrange: () => ({ resolveRepository: async () => ({ repository: "owner/other", defaultBranch: "main" }) }) },
    { name: "another pull request", changed: ["target"], arrange: () => ({ resolvePullRequest: async (repository: string) => ({ repository, number: 43,
      state: "open" as const, headBranch: target.headRef, headRepository: repository, headSha: HEAD, locked: true }) }) },
    { name: "another branch", changed: ["target"], arrange: () => notReady("vehicle-branch-mismatch", "The pull-request head branch does not match.") },
  ])("ends the approval on $name", async ({ changed, arrange }) => {
    const errand = approvedErrand();
    realLock(errand.unit, { release: arrange(errand) });
    await expect(errand.merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "request-approval", reason: "target-moved",
      coordinates: { observedTarget: null }, approvalAskedAgain: { value: 1, changed } });
    expect(errand.host).toMatchObject({ locked: true, merges: 0 });
  });
});

describe("a lock that could not be put back", () => {
  const lockCommand = ["arc", "merge", "lock", "hold", "-"];
  const pending = { ...allowed, verdict: "pending" as const, detail: "GitHub is still computing." };
  const lockFaults = [
    { name: "the lock is refused", failure: "The hold transition against the pull request failed.",
      arrange: ({ host, unit }: Errand, fault: Fault) => realLock(unit, { hold: { applyTransition: async ({ transition }) => {
        if (fault.on) throw new Error("HTTP 502");
        host.locked = transition === "hold";
      } } }) },
    { name: "the lock's call fails", failure: "The lock call timed out.", arrange: ({ unit }: Errand, fault: Fault) => {
      const port = realLock(unit), { holdLock } = unit.dependencies;
      unit.dependencies.holdLock = async asked => { if (fault.on) throw new Error("The lock call timed out."); return holdLock(asked); };
      return port;
    } },
    { name: "the read before it fails", failure: "The pull request list timed out.", arrange: ({ host, unit }: Errand, fault: Fault) => {
      const port = realLock(unit), { refreshTarget } = unit.dependencies;
      unit.dependencies.refreshTarget = async asked => { if (fault.on && host.lifts > 0) throw new Error("The pull request list timed out."); return refreshTarget(asked); };
      return port;
    } },
  ];

  function expectLeftOff(result: ErrandMergeResult, { request }: Errand, failure: string, headSha = HEAD): unknown {
    expect(result).toMatchObject({ state: "operation-failed", nextAction: "retry", reason: "lock-operation-failed", approvalAskedAgain: noNewApproval,
      detail: expect.stringMatching(/^The pull request may still be unlocked\./u) });
    if (!("detail" in result)) throw new Error("Expected a stop");
    expect(result.detail).toContain(failure);
    const { argv, stdin, text } = printed(result);
    expect(argv).toEqual(lockCommand);
    expect(stdin).toMatchObject({ target: { repository: "owner/repo", pullRequest: 42, headSha }, vehicle: { kind: "errand", slug: "example" } });
    expect(mergeAfterLock(text)).toEqual({ argv: again.join(" "), stdin: request });
    return stdin;
  }

  it.each(lockFaults)("prints the lock's command where $name, and merges on the same request after it", async ({ failure, arrange }) => {
    const fault = { on: true };
    const errand = approvedErrand({ verdict: ({ locked }) => fault.on && !locked ? pending : allowed });
    const port = arrange(errand, fault);
    const result = await errand.merge();
    expect(result).toMatchObject({ detail: expect.stringContaining("GitHub is still computing.") });
    const stdin = expectLeftOff(result, errand, failure);
    expect(errand.host).toMatchObject({ locked: false, lifts: 1, merges: 0 });

    fault.on = false;
    await expect(holdMergeLock(MergeLockTransitionRequestSchema.parse(stdin), port)).resolves.toMatchObject({ state: "held" });
    expect(errand.host.locked).toBe(true);
    await expect(errand.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it("keeps the generation of a run in the merge that it names after the lock's command", async () => {
    const errand = approvedErrand({ verdict: ({ locked }) => locked ? allowed : pending }), nothing = async () => Promise.resolve();
    lockFaults[0]!.arrange(errand, { on: true });
    const { text } = printed(await mergeErrand(errand.request, { ...errand.dependencies, run: { check: nothing, enter: nothing, given: { autonomyGeneration: "1a2b3c4d" } } }));
    expect(mergeAfterLock(text).stdin).toEqual({ ...errand.request, autonomyGeneration: "1a2b3c4d" });
  });

  it("names the refusal it followed, and does not ask the host about it", async () => {
    const errand = approvedErrand({ refusal: "gh: Merge refused (HTTP 405)" });
    lockFaults[1]!.arrange(errand, { on: true });
    const result = await errand.merge();
    expect(result).toMatchObject({ detail: expect.stringContaining("gh: Merge refused (HTTP 405)") });
    expectLeftOff(result, errand, "The lock call timed out.");
    expect(errand.host).toMatchObject({ locked: false, verdicts: 2, merges: 1 });
  });

  it("prints the lock's command, then what to run after it", async () => {
    const errand = approvedErrand({ verdict: ({ locked }) => locked ? allowed : pending });
    lockFaults[0]!.arrange(errand, { on: true });
    const { stream, text, exitCode } = formatErrandMergeResult(await errand.merge(), false);
    expect({ stream, exitCode }).toEqual({ stream: "stderr", exitCode: 1 });
    expect(text).toMatch(/^operation-failed: The pull request may still be unlocked\. .*\nNext: retry\nRemedy: .*Then run `printf .* \| arc errand merge example - --json`, even if the lock is refused\.\nRun: printf .* \| arc merge lock hold -$/u);
  });

  it("names the head it read last where the merge call saw another one, and only the next attempt counts the new approval", async () => {
    const fault = { on: true }, errand = approvedErrand(), { host, dependencies } = errand;
    lockFaults[2]!.arrange(errand, fault);
    dependencies.mergePinned = async asked => {
      host.head = moved;
      return { state: "head-moved", target: asked, actualHead: moved, detail: "The head moved." };
    };
    expectLeftOff(await errand.merge(), errand, "The pull request list timed out.", moved);
    fault.on = false;
    await expect(errand.merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "request-approval", reason: "target-moved",
      approvalAskedAgain: { value: 1, changed: ["head"] } });
  });

  it("says nothing of a lock where the project has none", async () => {
    const fault = { on: true }, errand = approvedErrand({ lock: "none" }), { dependencies, host } = errand;
    const { mergePinned, refreshTarget } = dependencies;
    let asked = false;
    dependencies.mergePinned = async (at, method) => {
      asked = true;
      return fault.on ? { state: "operation-failed", target: at, detail: "The host is unreachable." } : mergePinned(at, method);
    };
    dependencies.refreshTarget = async at => { if (fault.on && asked) throw new Error("The host is unreachable."); return refreshTarget(at); };
    const result = await errand.merge();
    expect(result).toMatchObject({ state: "operation-failed", nextAction: "retry", reason: "provider-operation-failed", detail: "The host is unreachable." });
    expect(printed(result).argv).toEqual(again);
    fault.on = false;
    await expect(errand.merge()).resolves.toMatchObject({ state: "merged" });
    expect(host.lifts).toBe(0);
  });

  it("says only what stopped the merge where the pull request was closed", async () => {
    const errand = approvedErrand(), { host, dependencies } = errand;
    realLock(errand.unit);
    dependencies.mergePinned = async asked => {
      host.open = false;
      return { state: "operation-failed", target: asked, detail: "The pull request is closed." };
    };
    const result = await errand.merge();
    expect(result).toMatchObject({ state: "operation-failed", nextAction: "retry", reason: "provider-operation-failed", detail: "The pull request is closed." });
    expect(printed(result).argv).toEqual(again);
  });

  it("still says the pull request may be unlocked where it cannot name the lock's command", async () => {
    const errand = approvedErrand({ verdict: ({ locked }) => locked ? allowed : pending });
    errand.dependencies.holdLock = failing("The lock call timed out.");
    errand.dependencies.createLockRequest = failing("The settings could not be read.");
    const result = await errand.merge();
    expect(result).toMatchObject({ state: "operation-failed", nextAction: "retry", reason: "lock-operation-failed",
      detail: expect.stringMatching(/^The pull request may still be unlocked\. .*The lock call timed out\./u) });
    expect(printed(result)).toMatchObject({ argv: again, stdin: errand.request });
  });
});

describe("the approved merge method", () => {
  type Policy = Record<MergeMethod, boolean> & { mergeQueue?: true };
  const everyMethod: Policy = { merge: true, rebase: true, squash: true };

  /** an Errand approved under one policy, at a branch whose policy and configured method a case can change */
  function approvedUnder() {
    const errand = approvedErrand(), policy = { now: everyMethod, configured: "merge" as MergeMethod };
    underPolicy(errand.unit, async () => policy.now, () => policy.configured);
    return { errand, policy };
  }

  it("outlives a change to a method nobody chose", async () => {
    const { errand, policy } = approvedUnder();
    policy.now = { ...everyMethod, squash: false };
    await expect(errand.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it.each([
    { name: "a rule that forbids it", now: { ...everyMethod, merge: false },
      detail: "The target branch does not allow the approved merge method.", says: "Check the branch rules and align merge.strategy with the allowed methods" },
    { name: "a merge queue", now: { ...everyMethod, mergeQueue: true as const },
      detail: "Add the pull request to the queue on GitHub", says: "Add the pull request to the queue on GitHub" },
  ])("ends on $name, and goes through again once that is undone", async ({ now, detail, says }) => {
    const { errand, policy } = approvedUnder();
    policy.now = now;
    const result = await errand.merge();
    expect(result).toMatchObject({ state: "invalidated", nextAction: "request-approval", reason: "merge-method-moved", detail: expect.stringContaining(detail),
      continuation: { remedy: { text: expect.stringContaining(says), argv: ["arc", "review", "merge-method", "resolve", "--base", "main"] } },
      approvalAskedAgain: { status: "observed", value: 1, changed: ["method"] } });
    policy.now = everyMethod;
    await expect(errand.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it("ends on another configured method, and names nothing else", async () => {
    const { errand, policy } = approvedUnder();
    Object.assign(policy, { configured: "squash", now: { ...everyMethod, rebase: false } });
    await expect(errand.merge()).resolves.toMatchObject({ state: "invalidated", reason: "merge-method-moved", approvalAskedAgain: { value: 1, changed: ["method"] } });
  });

  it("ends on a method resolved for another repository", async () => {
    const { errand } = approvedUnder(), resolve = errand.dependencies.resolveMergeMethod;
    errand.dependencies.resolveMergeMethod = async (_repository, baseRef) => resolve("other/repo", baseRef);
    await expect(errand.merge()).resolves.toMatchObject({ state: "invalidated", reason: "merge-method-moved", approvalAskedAgain: { value: 1, changed: ["policy"] } });
  });
});

describe("a change that is undone", () => {
  it.each([
    { name: "another head", change: { head: moved }, reason: "target-moved", changed: ["head"] },
    { name: "another target branch", change: { baseRef: "release" }, reason: "target-moved", changed: ["target"] },
    { name: "a pull request that was closed", change: { open: false }, reason: "target-moved", changed: ["target"] },
  ])("ends the approval on $name, and merges on it once that is taken back", async ({ change, reason, changed }) => {
    const errand = approvedErrand(), before = { ...errand.host };
    Object.assign(errand.host, change);
    await expect(errand.merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "request-approval", reason, approvalAskedAgain: { value: 1, changed } });
    expect(errand.host).toMatchObject({ locked: true, merges: 0 });
    Object.assign(errand.host, before);
    await expect(errand.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it("merges on the same request once its failed check passes on a rerun", async () => {
    let state: "failed" | "green" = "failed";
    const errand = approvedErrand({ checks: () => checkReading(state), ports: { rules: { read: async () => ({ requiredStatusCheck: "none",
      threadsMustBeResolved: false, mergeQueue: false, mergeMethods: { merge: true, rebase: true, squash: true }, otherRules: [], unread: [] }) } } });
    await expect(errand.merge()).resolves.toMatchObject({ state: "host-rules-unmet", nextAction: "retry", reason: "checks-failed", approvalAskedAgain: noNewApproval });
    state = "green";
    await expect(errand.merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });
});
