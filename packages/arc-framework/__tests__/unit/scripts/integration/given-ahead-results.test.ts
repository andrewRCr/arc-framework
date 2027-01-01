/** which results of a merge given ahead have the person asked, and which have the same request run again once something is repaired */
import { describe, expect, it } from "vitest";
import { parseGivenAheadSettings } from "../../../../src/lib/merge-given-ahead/settings.js";
import { mergeErrand, type ErrandMergeResult } from "../../../../src/scripts/integration/errand-merge.js";
import { GivenAheadMergeRequestSchema, mergeErrandGivenAhead } from "../../../../src/scripts/integration/errand-merge-word.js";
import { IntegrationBindingChangedError } from "../../../../src/scripts/integration/merge.js";
import type { HostHoldPorts } from "../../../../src/scripts/review-gate/host-hold.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { errandLog, foreignEntry } from "../../../fixtures/merge-word-log.js";
import { again, printed } from "../../../helpers/approved-errand.js";
import { allowed, digest, failing, HEAD, oid, type Reading } from "../../../helpers/approved-merge.js";
import { clear, ENDING, ending, givenAheadErrand, LATER, readLog, reviewed, standing, succeeded, WORD, word, type GivenAheadArranged } from "../../../helpers/given-ahead-errand.js";
import { branchRules, explaining, green, held, missingReview, namesNoCheck, running, stops } from "../../../helpers/host-merge-answers.js";
import { checkReading } from "../../../helpers/integration-checkpoint.js";

type Errand = ReturnType<typeof givenAheadErrand>;
const untouched = { locked: true, merged: false, lifts: 0, merges: 0 };
const ask = ["arc", "errand", "merge-word", "ask", "example", "--at", "other", "--json"];
const failedCheck = { name: "CI", state: "failed" } as const;
const open: ReviewClosure = { retired: [], blockers: [{ kind: "code-read-owed", headSha: HEAD, remedy: "Run the owed read." }] };
const conditionsOf = (result: ErrandMergeResult) => ("conditions" in result ? result.conditions : []).map(({ condition, reason }) => `${condition}: ${reason}`);
const changing = (paths: string[], lines: number): GivenAheadArranged["conditions"] => ({
  readChange: async () => ({ kind: "read", paths, size: { kind: "known", metrics: { lines, files: paths.length } } }) });

/** have the method resolved under another policy, or as another method */
function resolving({ dependencies }: Errand, change: { method?: "squash"; policyFingerprint?: string }): void {
  const { resolveMergeMethod } = dependencies;
  dependencies.resolveMergeMethod = async (...asked) => ({ ...await resolveMergeMethod(...asked), ...change } as Awaited<ReturnType<typeof resolveMergeMethod>>);
}

/** expect a result that asks: nothing was sent or unlocked, and its step is the ask that ends every approval before it */
function expectAsk(result: ErrandMergeResult, { host, admitted }: Errand, names: string[]): void {
  expect(result).toMatchObject({ state: "approval-needed", nextAction: "request-approval" });
  expect(conditionsOf(result)).toEqual(names);
  expect(printed(result)).toEqual({ invariant: expect.any(String), text: expect.any(String), argv: ask });
  expect(admitted).toEqual([]);
  expect(host).toMatchObject(untouched);
}

describe("a condition that failed", () => {
  it.each<{ name: string; log?: Parameters<typeof givenAheadErrand>[0]; arranged?: GivenAheadArranged; prepare?: (errand: Errand) => void }>([
    { name: "word: no-word", log: readLog(null) },
    { name: "settings: terms-changed", arranged: { conditions: {
      readSettings: async () => parseGivenAheadSettings("merge.given_ahead: true\nmerge.given_ahead_excluded_paths: []\n") } } },
    { name: "method: policy-changed", prepare: errand => resolving(errand, { policyFingerprint: digest("9") }) },
    { name: "paths: path-excluded", arranged: { conditions: changing([".github/ci.yml"], 4) } },
    { name: "size: too-many-lines", arranged: { conditions: changing(["src/a.ts"], 401) } },
    { name: "review: no-complete-pass", arranged: { overrides: { readClosure: async () => ({ blockers: [], retired: [] }) } } },
    { name: "checks: none-succeeded", arranged: { checks: () => ({ ...succeeded, succeeded: [] }) as typeof succeeded } },
    { name: "hostReview: changes-requested", arranged: { conditions: { readHostReview: async () => ({ state: "changes-requested", blockingReviews: [] }) } } },
    { name: "overlap: overlap", arranged: { conditions: { readOverlap: async () => ({ state: "overlap", missing: [], fetch: { status: "done" },
      overlaps: [{ kind: "errand", workItem: "other", paths: ["src/a.ts"] }] }) } } },
  ])("alone has the merge asked for and is named: $name", async ({ name, log, arranged, prepare }) => {
    const errand = givenAheadErrand(log, arranged);
    prepare?.(errand);
    expectAsk(await errand.merge(), errand, [name]);
  });

  it("comes after a log that was not read whole, which is answered first and alone", async () => {
    const errand = givenAheadErrand(readLog(standing, { conflicts: 1 }), { verdict: () => held, ports: missingReview, conditions: changing([".github/ci.yml"], 401) });
    const result = await errand.merge();
    expect(result).toMatchObject({ state: "conditions-unread", nextAction: "retry" });
    expect(conditionsOf(result)).toEqual(["word: open-conflict"]);
    expect(errand.host).toMatchObject({ ...untouched, verdicts: 0 });
  });

  it("outranks one that could not be read with it, and every one that failed is named", async () => {
    const errand = givenAheadErrand(undefined, { conditions: { ...changing([".github/ci.yml"], 401), readHostReview: failing("Review service unavailable."),
      readOverlap: async () => ({ state: "clean", items: 3, fetch: { status: "failed", detail: "origin did not answer." } }) } });
    expectAsk(await errand.merge(), errand, ["paths: path-excluded", "size: too-many-lines"]);
  });

  it("outranks a required check that still runs and that the host lets by", async () => {
    const errand = givenAheadErrand(undefined, { checks: () => checkReading("pending"), ports: branchRules({}), conditions: changing([".github/ci.yml"], 4) });
    expectAsk(await errand.merge(), errand, ["paths: path-excluded"]);
  });

  it("is a required check that ARC reads as failed though the host allows the merge, where one unfinished is a halt", async () => {
    const reading = (state: "failed" | "pending") => givenAheadErrand(undefined, { checks: () => checkReading(state), ports: branchRules({}) });
    const failed = reading("failed"), unfinished = reading("pending");
    expectAsk(await failed.merge(), failed, ["checks: check-failed"]);
    const halt = await unfinished.merge();
    expect(halt).toMatchObject({ state: "conditions-unread", nextAction: "retry", conditions: [{ condition: "checks", reason: "checks-pending" }] });
    expect(printed(halt)).toMatchObject({ argv: again, stdin: unfinished.request });
    expect(unfinished.host).toMatchObject(untouched);
  });
});

describe("a check or a review that the host holds the merge for", () => {
  const changesRequested: Partial<HostHoldPorts> = { review: { read: async () => ({ state: "changes-requested",
    blockingReviews: [{ reviewId: 7, author: "sam", commitSha: null, submittedAt: "2026-11-01T00:00:00Z" }] }) } };
  const openThreads = { ...branchRules({ threadsMustBeResolved: true }), threads: { readOpen: async () => [{ url: null }] } };

  it.each<{ name: string; arranged: GivenAheadArranged; names: string[]; says: string[] }>([
    { name: "a required check that failed", arranged: { verdict: () => held, ports: explaining({}, [failedCheck]) }, names: ["checks: check-failed"], says: ["CI"] },
    { name: "a run of its own that failed", arranged: { ports: namesNoCheck, checks: () => checkReading("failed") }, names: ["checks: check-failed"], says: ["CI"] },
    { name: "a missing review", arranged: { verdict: () => held, ports: missingReview }, names: ["hostReview: approval-required"], says: ["review is required"] },
    { name: "a review that asks for changes", arranged: { verdict: () => held, ports: explaining(changesRequested) }, names: ["hostReview: changes-requested"], says: ["sam"] },
    { name: "a missing review beside a check that runs", arranged: { verdict: () => held, ports: explaining({ ...missingReview, checks: explaining({}, [running]).checks }) },
      names: ["hostReview: approval-required"], says: ["review is required"] },
    { name: "a failed check, a review and open threads at once", arranged: { verdict: () => held,
      ports: explaining({ ...changesRequested, ...openThreads }, [green, failedCheck, { name: "Lint", state: "failed" }]) },
    names: ["checks: check-failed", "hostReview: changes-requested"], says: ["CI, Lint", "sam"] },
  ])("has the merge asked for while the lock is on: $name", async ({ arranged, names, says }) => {
    const errand = givenAheadErrand(undefined, arranged), result = await errand.merge();
    expectAsk(result, errand, names);
    expect(result).toMatchObject({ coordinates: { observedTarget: errand.request.approvedTarget, observedBaseOid: oid("b") },
      approvalAskedAgain: { status: "observed", value: 0, changed: [] } });
    const details = "conditions" in result ? result.conditions.map(({ detail }) => detail) : [];
    says.forEach((said, index) => expect(details[index]).toContain(said));
  });

  it("gives today's result with this request where the check first fails once the lock is off, and the next run asks while it still fails", async () => {
    let failing = false;
    const errand = givenAheadErrand(undefined, { onLift: () => { failing = true; }, verdict: () => failing ? held : allowed, ports: explaining({}, [failedCheck]) });
    const { host, admitted, request, merge } = errand, first = await merge();
    expect(first).toMatchObject({ state: "host-rules-unmet", nextAction: "retry", reason: "host-rules-unmet", findings: [{ kind: "check-failed" }] });
    expect(printed(first)).toMatchObject({ argv: again, stdin: request });
    expect(host).toMatchObject({ locked: true, merged: false, lifts: 1, merges: 0 });
    const second = await merge();
    expect(second).toMatchObject({ state: "approval-needed", conditions: [{ condition: "checks", reason: "check-failed" }] });
    expect(printed(second).argv).toEqual(ask);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
    expect(admitted).toHaveLength(1);
  });
});

describe("a stop that leaves the approval standing", () => {
  const reading = (given: Reading, arranged: GivenAheadArranged): GivenAheadArranged => ({ ...arranged, verdict: () => given });
  const kept = stops.filter(({ evidence }) => !/check-failed|review-required/u.test(JSON.stringify(evidence)));

  it.each<{ name: string; arranged: GivenAheadArranged; state: string }>([
    { name: "open review threads", state: "host-rules-unmet", arranged: { verdict: () => held,
      ports: explaining({ ...branchRules({ threadsMustBeResolved: true }), threads: { readOpen: async () => [{ url: null }] } }) } },
    { name: "an open review", state: "review-closure-open", arranged: { overrides: { readClosure: async () => open } } },
    { name: "a check the host waits for", state: "awaiting-checks", arranged: { verdict: () => held, ports: explaining({}, [running]) } },
    ...kept.map(({ name, arranged: { reading: given, lock, ports, checks, method, headContainsBase }, expected }) => ({ name,
      state: expected.reason === "host-pending" ? expected.reason : "host-rules-unmet", arranged: reading(given, { lock, ports, checks, method, headContainsBase }) })),
  ])("is today's result with this request in its step: $name", async ({ arranged, state }) => {
    const log = readLog(errandLog([ENDING, ending], [WORD, { ...word, method: arranged.method ?? "merge" }])), { lock, ports, checks, method, headContainsBase, verdict, overrides } = arranged;
    const errand = givenAheadErrand(log, { lock, ports, checks: checks ?? (() => succeeded), method, headContainsBase, verdict, overrides }), { host, admitted, completed, request, dependencies } = errand;
    const today = await mergeErrand(completed, dependencies), result = await errand.merge();
    expect(result.state).toBe(state);
    expect(printed(result)).toEqual({ ...printed(today), stdin: request });
    expect({ ...result, continuation: null }).toEqual({ ...today, continuation: null });
    expect(admitted).toEqual([]);
    expect(host).toMatchObject({ merged: false, lifts: 0, merges: 0 });
  });
});

describe("an approval that no longer fits the merge", () => {
  const binding = (kind: "identity" | "target") => async (): Promise<never> => { throw new IntegrationBindingChangedError(kind, "It names something else now."); };

  it.each<{ name: string; reason: string; counted: string[] | null; arranged?: GivenAheadArranged; prepare?: (errand: Errand) => void }>([
    { name: "another head", reason: "target-moved", counted: ["head"], prepare: ({ host }) => { host.head = oid("9"); } },
    { name: "another head under another policy, seen as the host is asked", reason: "target-moved", counted: ["head", "policy"], prepare: errand => {
      resolving(errand, { policyFingerprint: digest("9") });
      const { observeChecks } = errand.dependencies;
      errand.dependencies.observeChecks = async asked => { const read = await observeChecks(asked); errand.host.head = oid("9"); return read; };
    } },
    { name: "another target", reason: "target-moved", counted: ["target"], arranged: { overrides: { refreshTarget: binding("target") } } },
    { name: "another Errand", reason: "identity-moved", counted: ["target"], arranged: { overrides: { readCurrentIdentity: binding("identity") } } },
    { name: "another method", reason: "merge-method-moved", counted: ["method"], prepare: errand => resolving(errand, { method: "squash" }) },
    { name: "another method under another policy", reason: "merge-method-moved", counted: ["method", "policy"],
      prepare: errand => resolving(errand, { method: "squash", policyFingerprint: digest("9") }) },
    { name: "another target, seen before the log was read", reason: "target-moved", counted: null, arranged: { overrides: { readMerged: binding("target") } } },
  ])("keeps today's state, takes the ask as its step and counts what changed: $name", async ({ reason, counted, arranged, prepare }) => {
    const errand = givenAheadErrand(undefined, arranged);
    prepare?.(errand);
    const result = await errand.merge();
    expect(result).toMatchObject({ state: "invalidated", nextAction: "request-approval", reason });
    expect(printed(result)).toEqual({ invariant: expect.any(String), text: expect.any(String), argv: ask });
    if (counted === null) expect(result).not.toHaveProperty("approvalAskedAgain");
    else expect(result).toMatchObject({ approvalAskedAgain: { status: "observed", value: 1, changed: counted } });
    expect(errand.admitted).toEqual([]);
    expect(errand.host).toMatchObject(untouched);
  });

  it("takes the ask as its step where the head moved once the lock was off, too", async () => {
    const errand = givenAheadErrand(undefined, { onLift: host => { host.head = oid("9"); } }), result = await errand.merge();
    expect(result).toMatchObject({ state: "invalidated", reason: "target-moved", approvalAskedAgain: { value: 1, changed: ["head"] } });
    expect(printed(result).argv).toEqual(ask);
    expect(errand.host).toMatchObject({ locked: true, merged: false, lifts: 1, merges: 0 });
  });

  it("counts a policy that changed where the method still holds, whatever has the merge asked for", async () => {
    const alone = givenAheadErrand(), beside = givenAheadErrand(undefined, { verdict: () => held, ports: missingReview });
    for (const errand of [alone, beside]) resolving(errand, { policyFingerprint: digest("9") });
    for (const errand of [alone, beside]) expect(await errand.merge()).toMatchObject({ state: "approval-needed",
      approvalAskedAgain: { status: "observed", value: 1, changed: ["policy"] } });
  });

  it("counts nothing where nobody is asked, though the policy changed, and nothing where the change itself failed", async () => {
    const waiting = givenAheadErrand(undefined, { verdict: () => held, ports: explaining({}, [running]) });
    resolving(waiting, { policyFingerprint: digest("9") });
    expect(await waiting.merge()).toMatchObject({ state: "awaiting-checks", approvalAskedAgain: { value: 0, changed: [] } });
    expect(await givenAheadErrand(undefined, { conditions: changing(["src/a.ts"], 401) }).merge())
      .toMatchObject({ state: "approval-needed", approvalAskedAgain: { value: 0, changed: [] } });
  });
});

describe("the request that a halt prints", () => {
  /** a fault that lasts until it is repaired */
  interface Fault { on: boolean }
  const whole = readLog(standing), unknown = readLog(`${standing}\n${foreignEntry(LATER, '{"type":"stop"}')}`);

  it.each<{ name: string; state: string; arrange: (fault: Fault) => GivenAheadArranged }>([
    { name: "a log that could not be read", state: "conditions-unread", arrange: fault => ({ overrides: { readWordLog: async () => { if (fault.on) throw new Error("Git failed."); return whole; } } }) },
    { name: "an entry no build here knew", state: "conditions-unread", arrange: fault => ({ overrides: { readWordLog: async () => fault.on ? unknown : whole } }) },
    { name: "settings that could not be read", state: "conditions-unread", arrange: fault => ({ conditions: {
      readSettings: async base => { if (fault.on) throw new Error("Git failed."); return clear.readSettings(base); } } }) },
    { name: "a fetch that failed", state: "conditions-unread", arrange: fault => ({ conditions: {
      readOverlap: async () => ({ state: "clean", items: 3, fetch: fault.on ? { status: "failed", detail: "origin did not answer." } : { status: "done" } }) } }) },
    { name: "a check the host let by", state: "conditions-unread", arrange: fault => ({ checks: () => fault.on ? checkReading("pending") : succeeded, ports: branchRules({}) }) },
    { name: "a check the host waited for", state: "awaiting-checks", arrange: fault => ({ verdict: () => fault.on ? held : allowed, ports: explaining({}, [running]) }) },
    { name: "open review threads", state: "host-rules-unmet", arrange: fault => ({ verdict: () => fault.on ? held : allowed,
      ports: explaining({ ...branchRules({ threadsMustBeResolved: true }), threads: { readOpen: async () => [{ url: null }] } }) }) },
    { name: "a verdict still being computed", state: "host-pending", arrange: fault => ({
      verdict: () => fault.on ? { ...allowed, verdict: "pending", detail: "GitHub is still computing." } : allowed }) },
    { name: "an open review", state: "review-closure-open", arrange: fault => ({ overrides: { readClosure: async () => fault.on ? open : reviewed } }) },
  ])("merges once its repair is made: $name", async ({ state, arrange }) => {
    const fault = { on: true }, errand = givenAheadErrand(undefined, arrange(fault)), halted = await errand.merge();
    expect(halted).toMatchObject({ state, nextAction: "retry" });
    expect(errand.host).toMatchObject(untouched);
    fault.on = false;
    expect(printed(halted).argv).toEqual(again);
    expect(await mergeErrandGivenAhead(GivenAheadMergeRequestSchema.parse(printed(halted).stdin), errand.dependencies)).toMatchObject({ state: "merged", nextAction: "complete" });
    expect(errand.admitted).toHaveLength(1);
  });
});
