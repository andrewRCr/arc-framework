/** the last step before a merge given ahead is sent: every condition on it, and the record that it was admitted */
import { describe, expect, it } from "vitest";
import { parseGivenAheadSettings } from "../../../../src/lib/merge-given-ahead/settings.js";
import type { StoreRefusal } from "../../../../src/lib/store/index.js";
import type { ErrandMergeResult } from "../../../../src/scripts/integration/errand-merge.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { again, printed } from "../../../helpers/approved-errand.js";
import { BASE, digest, failing, oid } from "../../../helpers/approved-merge.js";
import { act, givenAheadErrand, movingBase, readLog, reviewed, standing, succeeded, terms, type GivenAheadArranged } from "../../../helpers/given-ahead-errand.js";
import { branchRules } from "../../../helpers/host-merge-answers.js";
import { checkReading } from "../../../helpers/integration-checkpoint.js";

const untouched = { locked: true, merged: false, lifts: 0, merges: 0 };
const conditionsOf = (result: ErrandMergeResult) => ("conditions" in result ? result.conditions : []).map(({ condition, reason }) => `${condition}: ${reason}`);

describe("a merge that meets every condition", () => {
  it("is stored as admitted, with one member for each condition, before its lock is lifted and it is sent", async () => {
    const { host, admitted, merge } = givenAheadErrand(), result = await merge(), read = readLog(standing);
    expect(result).toMatchObject({ state: "merged", nextAction: "complete", providerMergeId: oid("d"),
      approvalAskedAgain: { status: "observed", value: 0, changed: [] } });
    expect(admitted).toEqual([{ log: read.status === "read" ? read.observed : null, entry: act, host: expect.objectContaining(untouched) }]);
    expect(host).toMatchObject({ merged: true, lifts: 1, merges: 1 });
  });

  it("is sent where a person already marked the pull request ready, with no lock left to lift", async () => {
    const errand = givenAheadErrand();
    errand.host.locked = false;
    expect(await errand.merge()).toMatchObject({ state: "merged", nextAction: "complete" });
    expect(errand.admitted).toMatchObject([{ entry: act, host: { locked: false, merges: 0 } }]);
    expect(errand.host).toMatchObject({ merged: true, lifts: 0, merges: 1 });
  });
});

describe("a merge that misses a condition", () => {
  const closed = (change: Partial<ReviewClosure>): GivenAheadArranged => ({ overrides: { readClosure: async () => ({ ...reviewed, ...change }) } });
  const rows: { names: string[]; state?: string; arranged: GivenAheadArranged }[] = [
    { names: ["settings: terms-changed"], arranged: { conditions: {
      readSettings: async () => parseGivenAheadSettings("merge.given_ahead: true\nmerge.given_ahead_excluded_paths: []\n") } } },
    { names: ["paths: path-excluded"], arranged: { conditions: { readChange: async () => ({ kind: "read", paths: [".github/ci.yml"], size: { kind: "known", metrics: { lines: 4, files: 1 } } }) } } },
    { names: ["size: too-many-lines"], arranged: { conditions: { readChange: async () => ({ kind: "read", paths: ["src/a.ts"], size: { kind: "known", metrics: { lines: 401, files: 1 } } }) } } },
    { names: ["review: review-off"], arranged: { overrides: { readReviewConfigured: async () => false } } },
    { names: ["review: no-complete-pass"], arranged: closed({ codeBar: undefined }) },
    { names: ["review: accepted-stop"], arranged: closed({ acceptedStop: { kind: "holds", decisionKey: digest("a") } }) },
    { names: ["checks: none-succeeded"], arranged: { checks: () => ({ ...succeeded, succeeded: [] }) as typeof succeeded } },
    { names: ["hostReview: approval-required"], arranged: { conditions: { readHostReview: async () => ({ state: "approval-required" }) } } },
    { names: ["overlap: overlap-unavailable"], arranged: { conditions: { readOverlap: failing("The roster can't be read.") } } },
    { names: ["settings: step-off", "overlap: overlap-unavailable"], arranged: { conditions: { readSettings: async () => parseGivenAheadSettings("merge.given_ahead: false\n"),
      readOverlap: failing("The roster can't be read.") } } },
    { names: ["settings: settings-unread", "paths: settings-unread", "size: settings-unread"], state: "conditions-unread",
      arranged: { conditions: { readSettings: failing("Git failed.") } } },
    { names: ["checks: checks-pending"], state: "conditions-unread", arranged: { checks: () => checkReading("pending"), ports: branchRules({}) } },
    { names: ["checks: rules-unread"], state: "conditions-unread", arranged: { conditions: { readRequiredChecks: failing("Rules service unavailable.") } } },
    { names: ["hostReview: host-review-unread"], state: "conditions-unread", arranged: { conditions: { readHostReview: failing("Review service unavailable.") } } },
    { names: ["overlap: fetch-failed"], state: "conditions-unread",
      arranged: { conditions: { readOverlap: async () => ({ state: "clean", items: 3, fetch: { status: "failed", detail: "origin did not answer." } }) } } },
  ];

  it.each(rows)("is neither admitted nor unlocked nor sent, and names $names", async ({ names, state = "approval-needed", arranged }) => {
    const { host, admitted, request, merge } = givenAheadErrand(undefined, arranged), result = await merge();
    expect(result).toMatchObject({ state, coordinates: { observedTarget: request.approvedTarget, observedBaseOid: BASE } });
    expect(conditionsOf(result)).toEqual(names);
    expect(admitted).toEqual([]);
    expect(host).toMatchObject(untouched);
  });

  it("is neither admitted nor unlocked nor sent for a policy that changed though it still allows the method", async () => {
    const errand = givenAheadErrand(), { resolveMergeMethod } = errand.dependencies;
    errand.dependencies.resolveMergeMethod = async (...asked) => ({ ...await resolveMergeMethod(...asked), policyFingerprint: digest("9") } as Awaited<ReturnType<typeof resolveMergeMethod>>);
    const result = await errand.merge();
    expect(result.state).toBe("approval-needed");
    expect(conditionsOf(result)).toEqual(["method: policy-changed"]);
    expect(errand.admitted).toEqual([]);
    expect(errand.host).toMatchObject(untouched);
  });

  it("is a failure to run again where the review settings can't be read, with nothing admitted or sent", async () => {
    const { host, admitted, request, merge } = givenAheadErrand(undefined, { overrides: { readReviewConfigured: failing("The source list has no end.") } });
    const result = await merge();
    expect(result).toMatchObject({ state: "operation-failed", nextAction: "retry", detail: "The source list has no end." });
    expect(printed(result)).toMatchObject({ argv: again, stdin: request });
    expect(admitted).toEqual([]);
    expect(host).toMatchObject(untouched);
  });
});

describe("a merge whose admission is not stored", () => {
  const refusing = (refusal: StoreRefusal): GivenAheadArranged => ({ overrides: { recordAdmission: async () => ({ status: "refused", refusal }) } });
  const { reference } = (() => { const log = readLog(standing); if (log.status !== "read") throw new Error("Expected a log."); return log.observed; })();

  it("is run again where the log changed since the approval was read, and is not sent", async () => {
    const { host, request, merge } = givenAheadErrand(undefined, refusing({ code: "version-conflict", class: "recoverable", records: [reference],
      condition: "Observed record versions changed.", remedy: { text: "Acquire the current evidence." } }));
    const result = await merge();
    expect(result).toMatchObject({ state: "conditions-unread", nextAction: "retry", coordinates: { observedTarget: request.approvedTarget, observedBaseOid: BASE },
      conditions: [{ condition: "word", reason: "log-changed", detail: expect.stringContaining("changed"), repair: expect.stringMatching(/run .*again/iu) }] });
    expect(printed(result)).toMatchObject({ argv: again, stdin: request });
    expect(host).toMatchObject(untouched);
  });

  it("is not sent where the store refuses it for another reason, and says what the store says", async () => {
    const { host, request, merge } = givenAheadErrand(undefined, refusing({ code: "lock-held", class: "recoverable", lock: "state",
      condition: "The store is locked.", remedy: { text: "Wait for the other command.", argv: ["arc", "status"] } }));
    const result = await merge();
    expect(result).toMatchObject({ state: "conditions-unread", nextAction: "retry", conditions: [{ condition: "word", reason: "log-unwritten",
      detail: expect.stringContaining("The store is locked."), repair: "Wait for the other command. arc status" }] });
    expect(printed(result)).toMatchObject({ argv: again, stdin: request });
    expect(host).toMatchObject(untouched);
  });

  it("is not sent where the write itself failed", async () => {
    const { host, request, merge } = givenAheadErrand(undefined, { overrides: { recordAdmission: failing("The disk is full.") } }), result = await merge();
    expect(result).toMatchObject({ state: "operation-failed", nextAction: "retry", detail: "The disk is full." });
    expect(printed(result)).toMatchObject({ argv: again, stdin: request });
    expect(host).toMatchObject(untouched);
  });
});

describe("a base that moves while the merge is sent", () => {
  it("gives a retry with the lock back on, and the next run reads the conditions at the new base and is admitted again", async () => {
    const settingsAt: string[] = [];
    const errand = givenAheadErrand(undefined, { conditions: { readSettings: async base => { settingsAt.push(base); return terms; } } });
    movingBase(errand);
    const { host, admitted, request, merge } = errand, first = await merge();
    expect(first).toMatchObject({ state: "merge-retry", nextAction: "retry", coordinates: { observedBaseOid: oid("a") } });
    expect(printed(first)).toMatchObject({ argv: again, stdin: request });
    expect(host).toMatchObject({ locked: true, merged: false, lifts: 1, merges: 1 });
    expect(admitted).toHaveLength(1);
    expect(await merge()).toMatchObject({ state: "merged", nextAction: "complete" });
    expect(settingsAt).toEqual([BASE, oid("a")]);
    expect(admitted.map(({ entry }) => entry)).toEqual([act, { ...act, evidence: { ...act.evidence, settings: oid("a") } }]);
    expect(host).toMatchObject({ merged: true, lifts: 2, merges: 2 });
  });

  it("gives today's step where the moved base has to be merged in first, with the lock back on", async () => {
    const errand = givenAheadErrand(), { host, admitted, completed, dependencies, merge } = errand;
    movingBase(errand);
    const { readFinalPlan } = dependencies;
    dependencies.readFinalPlan = async (...asked) => {
      const plan = await readFinalPlan(...asked);
      return plan.baseOid === BASE ? plan : { ...plan, plan: { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" } } as typeof plan;
    };
    const result = await merge();
    expect(result).toMatchObject({ state: "reconcile-base", nextAction: "reconcile-base" });
    expect(printed(result)).toMatchObject({ argv: again, stdin: { kind: "reconcile-base", request: completed, expectedBase: oid("a") } });
    expect(admitted).toHaveLength(1);
    expect(host).toMatchObject({ locked: true, merged: false, lifts: 1, merges: 1 });
  });

  it("sends nothing more whatever that look finds, a landing included", async () => {
    const errand = givenAheadErrand(), { host, admitted, dependencies, merge } = errand;
    movingBase(errand);
    const { holdLock } = dependencies;
    // the landing shows only once the lock went back on, which is when the command looks again
    dependencies.holdLock = async asked => { const held = await holdLock(asked); host.merged = true; return held; };
    expect(await merge()).toMatchObject({ state: "merged", providerMergeId: oid("d") });
    expect(admitted).toHaveLength(1);
    expect(host).toMatchObject({ lifts: 1, merges: 1 });
  });
});
