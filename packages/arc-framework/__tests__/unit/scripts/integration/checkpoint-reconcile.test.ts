/** the singleton's checkpoint runs the base merge it plans, and names what follows it */
import { describe, expect, it, vi } from "vitest";
import type { BaseMergePort } from "../../../../src/scripts/base/merge.js";
import type { IntegrationCheckpointDependencies } from "../../../../src/scripts/integration/checkpoint.js";
import { runIntegrationCheckpoint } from "../../../../src/scripts/integration/checkpoint-reconcile.js";
import { continueCheckpoint, IntegrationCheckpointPrintedResultSchema } from "../../../../src/scripts/integration/checkpoint-continuation.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { checkpointDependencies } from "../../../helpers/integration-checkpoint.js";

type Drift = Awaited<ReturnType<IntegrationCheckpointDependencies["readDrift"]>>;

const oid = (character: string): string => character.repeat(40);
const BASE = oid("b"), HEAD = oid("c"), MERGED = oid("9");
const request = { schemaVersion: 1, workUnit: "example" } as const;
const launchId = "b7975f91-d74e-47cd-a306-1571b3c83b1f";
const dispositionSetId = `sha256:${"7".repeat(64)}` as const;

/** a checkout whose base and head read in sequence, and whose merges answer in turn */
function checkout(script: { bases?: string[]; heads?: string[]; merges?: Awaited<ReturnType<BaseMergePort["mergeAppendOnly"]>>[];
  changed?: string[]; contains?: (ancestor: string, descendant: string) => boolean }) {
  const bases = [...(script.bases ?? [BASE])], heads = [...(script.heads ?? [HEAD])];
  const merges = [...(script.merges ?? [{ status: "merged", headOid: MERGED }])];
  const take = <T>(values: T[]): T => (values.length > 1 ? values.shift() : values[0]) as T;
  const port: BaseMergePort = {
    refreshBase: async () => take(bases),
    refreshHead: async () => take(heads),
    isAncestor: async (ancestor, descendant) => script.contains?.(ancestor, descendant) ?? false,
    mergeAppendOnly: async () => {
      const merge = merges.shift();
      if (merge === undefined) throw new Error("the checkpoint merged more than once");
      return merge;
    },
    changedPaths: async () => script.changed ?? [],
  };
  return port;
}

/** a base read that answers each observed base in turn, the last one standing */
function movingBase(deps: IntegrationCheckpointDependencies, bases: string[]): Partial<IntegrationCheckpointDependencies> {
  const drifts = [...bases], observations = [...bases];
  const { readDrift, readMovementObservation } = deps;
  return {
    readDrift: async workUnit => ({ ...await readDrift(workUnit), baseOid: drifts.length > 1 ? drifts.shift() ?? BASE : drifts[0] ?? BASE }),
    readMovementObservation: async (workUnit, drift) => {
      const observed = await readMovementObservation(workUnit, drift);
      const base = observations.length > 1 ? observations.shift() ?? BASE : observations[0] ?? BASE;
      return { feasibility: { ...observed.feasibility, base }, admission: { ...observed.admission, base } };
    },
  };
}

function singleton(port: BaseMergePort, overrides: Partial<IntegrationCheckpointDependencies> = {}): IntegrationCheckpointDependencies {
  return { ...checkpointDependencies(), boundarySchemaVersion: 2, readSingleton: async () => ({
    readBoundary: async () => ({ composeReady: async () => { throw new Error("unexpected landing composition"); } }),
  }), readClosure: async () => ({ blockers: [], retired: [] }), openBaseMerge: async () => port, ...overrides };
}

describe("the singleton checkpoint's own base merge", () => {
  it.each(["base-reconcile-owed", "code-fix-read-owed"] as const)(
    "waits for the pending review and then merges when only %s remains", async kind => {
      const remedy = "Merge the observed base before comparing the reviewed changes.";
      const reconcile: ReviewClosure["blockers"][number] = kind === "code-fix-read-owed"
        ? { kind, headSha: HEAD, remedy, launchId, dispositionSetId } : { kind, headSha: HEAD, remedy };
      const pending = { kind: "code-read-pending" as const, launchId, headSha: HEAD, requestId: dispositionSetId,
        remedy: "Await the requested review, then retry." };
      const closure: ReviewClosure = { retired: [], blockers: [reconcile, pending],
        comparison: { kind: "reconcile-first", detail: "The comparison needs the base merged.", remedy } };
      const readClosure = vi.fn(async () => closure);
      const openBaseMerge = vi.fn(async () => checkout({}));
      const deps = singleton(checkout({}), { readClosure, openBaseMerge });

      await expect(runIntegrationCheckpoint(request, deps)).resolves.toMatchObject({
        state: "blocked", reason: "review-closure-open", detail: pending.remedy,
        remedy: { argv: ["arc", "integrate", "checkpoint", "example"] },
        payload: { closure: { blockers: expect.arrayContaining([pending]) } },
      });
      expect(readClosure).toHaveBeenCalledWith("example", BASE, HEAD);
      expect(openBaseMerge).not.toHaveBeenCalled();

      closure.blockers = [reconcile];
      await expect(runIntegrationCheckpoint(request, deps)).resolves.toMatchObject({
        state: "reconciled", payload: { expectedBase: BASE, expectedHead: HEAD, mergedHead: MERGED },
      });
      expect(openBaseMerge).toHaveBeenCalledTimes(1);
    });

  it("merges the planned pair and names the merged head's check, its review before the push and the checkpoint after", async () => {
    const result = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, singleton(checkout({})));
    expect(result).toMatchObject({ state: "reconciled", nextAction: "run-quality-gates",
      payload: { expectedBase: BASE, expectedHead: HEAD, mergedHead: MERGED, dependencyChange: null, merge: "made",
        release: { check: ["arc", "check", "new-head", "--from", HEAD], review: ["arc", "review", "pre-publication", "example"],
          reenter: ["arc", "integrate", "checkpoint", "example"] } } });
    expect(result).not.toHaveProperty("payload.checkpointHandle");
  });

  it("plans again against a base that moved before the merge, and merges that one", async () => {
    const moved = oid("d");
    const deps = singleton(checkout({ bases: [moved] }));
    const result = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, { ...deps, ...movingBase(deps, [BASE, moved]) });
    expect(result).toMatchObject({ state: "reconciled", payload: { expectedBase: moved, expectedHead: HEAD, mergedHead: MERGED } });
  });

  it.each([
    ["skipped-clean", (ancestor: string) => ancestor === BASE],
    ["head-contained-by-base", (ancestor: string) => ancestor === HEAD],
  ] as const)("plans again once a %s pair needs no merge, without merging", async (_reason, contains) => {
    const deps = singleton(checkout({ merges: [], contains }));
    const readDrift = deps.readDrift;
    let plans = 0;
    deps.readDrift = async workUnit => {
      const drift = await readDrift(workUnit);
      return ++plans === 1 ? drift : { ...drift, verdict: "clean", movement: "disjoint" } as Drift;
    };
    const readSingleton = deps.readSingleton;
    deps.readSingleton = async workUnit => plans === 1 ? await readSingleton?.(workUnit) ?? null
      : { readBoundary: async () => null };
    await expect(runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, deps)).resolves.toMatchObject({
      state: "publication-required", reason: "publication-boundary-stale" });
  });

  it("stops with the rerun when the base moves again under the fresh plan, and the rerun merges", async () => {
    const [first, second] = [oid("d"), oid("e")];
    const deps = singleton(checkout({ bases: [first, second] }));
    const moved = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, { ...deps, ...movingBase(deps, [BASE, first]) });
    expect(moved).toMatchObject({ state: "replan-required", nextAction: "rerun-checkpoint", reason: "base-moved",
      remedy: { argv: ["arc", "integrate", "checkpoint", "example"] } });
    const rerun = singleton(checkout({ bases: [second] }));
    await expect(runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, { ...rerun, ...movingBase(rerun, [second]) }))
      .resolves.toMatchObject({ state: "reconciled", payload: { expectedBase: second, mergedHead: MERGED } });
  });

  it("stops at once for a head that moved under the plan, naming its publication or restore", async () => {
    const result = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" },
      singleton(checkout({ heads: [oid("f")], merges: [] })));
    expect(result).toMatchObject({ state: "replan-required", reason: "head-moved",
      remedy: { text: expect.stringContaining("publish the new head under the push interlock"),
        argv: ["arc", "integrate", "checkpoint", "example"] } });
  });

  it("re-enters at a merge left unpushed by a failed check or an interrupted release, naming its release again", async () => {
    const result = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, singleton(checkout({ merges: [] }), {
      readUnpublishedReconcile: async () => ({ expectedBase: BASE, expectedHead: HEAD, mergedHead: MERGED, dependencyChange: null }),
      readMovementObservation: async () => { throw new Error("an unpushed head has no open request at it"); },
    }));
    expect(result).toMatchObject({ state: "reconciled", nextAction: "run-quality-gates",
      payload: { expectedHead: HEAD, mergedHead: MERGED, merge: "unpublished",
        release: { check: ["arc", "check", "new-head", "--from", HEAD], review: ["arc", "review", "pre-publication", "example"] } } });
  });

  it("stops a conflicting pair for the merge by hand, then re-enters at the committed resolution", async () => {
    const conflicted = singleton(checkout({ merges: [] }), {
      readMovementObservation: async () => ({ feasibility: { state: "substantive-conflict", base: BASE, head: HEAD, paths: ["src/example.ts"] },
        admission: { state: "mergeable", repository: "owner/repo", changeRequest: 42, baseRef: "main", base: BASE, head: HEAD } }),
    });
    const stopped = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, conflicted);
    expect(stopped).toMatchObject({ state: "blocked", reason: "conflict", payload: { paths: ["src/example.ts"] },
      remedy: { text: expect.stringContaining(`Merge ${BASE} into the branch without rebasing`),
        argv: ["arc", "integrate", "checkpoint", "example"] } });
    // the commit goes without the Owner only where all three facts hold
    expect(stopped).toMatchObject({ remedy: { text: expect.stringMatching(
      /without the Owner's approval only where .*review has settled, .*admission evidence is complete and .*not a design question/u) } });
    const resolved = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, { ...conflicted,
      readUnpublishedReconcile: async () => ({ expectedBase: BASE, expectedHead: HEAD, mergedHead: MERGED, dependencyChange: null }) });
    expect(resolved).toMatchObject({ state: "reconciled", payload: { merge: "unpublished", mergedHead: MERGED } });
  });

  it.each([false, true])("stops a regenerable plan for the merge by hand (merge port available: %s)", async withPort => {
    const result = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, singleton(checkout({ merges: [] }), {
      ...(withPort ? {} : { openBaseMerge: undefined }),
      readMovementObservation: async () => ({ feasibility: { state: "regenerable-conflict", base: BASE, head: HEAD, paths: ["ROADMAP.md"] },
        admission: { state: "mergeable", repository: "owner/repo", changeRequest: 42, baseRef: "main", base: BASE, head: HEAD } }),
    }));
    expect(result).toMatchObject({ state: "blocked", reason: "conflict", payload: { paths: ["ROADMAP.md"] },
      remedy: { argv: ["arc", "integrate", "checkpoint", "example"] } });
  });

  it("stops a merge Git could not make by itself for the merge by hand", async () => {
    const result = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, singleton(checkout({
      merges: [{ status: "conflict", detail: "Merge conflicts remain in: src/example.ts.", conflictedPaths: ["src/example.ts"] }] })));
    expect(result).toMatchObject({ state: "blocked", reason: "conflict", payload: { paths: ["src/example.ts"] },
      remedy: { text: expect.stringContaining("resolving the named paths"), argv: ["arc", "integrate", "checkpoint", "example"] } });
  });

  it("refuses a merge the checkout cannot take, naming the condition, and merges once it is repaired", async () => {
    const dirty = checkout({});
    dirty.mergeAppendOnly = async () => { throw new Error("The candidate worktree must be clean before merging its base."); };
    const refused = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, singleton(dirty));
    expect(refused).toMatchObject({ state: "blocked", nextAction: "stop", reason: "composition-unavailable",
      detail: "The candidate worktree must be clean before merging its base.",
      remedy: { argv: ["arc", "integrate", "checkpoint", "example"] } });
    await expect(runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" }, singleton(checkout({}))))
      .resolves.toMatchObject({ state: "reconciled", payload: { mergedHead: MERGED } });
  });

  it("prints the merged head's check as the continuation, with the reinstall a changed lockfile needs first", async () => {
    const result = await runIntegrationCheckpoint({ schemaVersion: 1, workUnit: "example" },
      singleton(checkout({ changed: ["package-lock.json", "src/example.ts"] })));
    const printed = IntegrationCheckpointPrintedResultSchema.parse(continueCheckpoint(result));
    expect(printed).toMatchObject({ state: "reconciled", payload: { dependencyChange: { status: "changed", paths: ["package-lock.json"] } },
      continuation: { argv: ["arc", "check", "new-head", "--from", HEAD], text: expect.stringContaining("Reinstall dependencies") } });
  });
});

describe("the landing counts the checkpoint's own base merge carries", () => {
  const request = { schemaVersion: 1, workUnit: "example" } as const;
  const unpublished = { readUnpublishedReconcile: async () => ({ expectedBase: BASE, expectedHead: HEAD, mergedHead: MERGED, dependencyChange: null }),
    readMovementObservation: async () => { throw new Error("an unpushed head has no open request at it"); } };

  it("counts the overlap the plan it merged observed, under the pair it merged and the head it made", async () => {
    const result = await runIntegrationCheckpoint(request, singleton(checkout({})));
    expect(result).toMatchObject({ state: "reconciled", overlappingReconcile: {
      measure: "overlapping-reconcile", producer: "arc integrate checkpoint", event: "base merged into the head", units: "reconciles",
      status: "observed", value: 1, plan: { rule: "overlapping", movement: "overlapping" },
      endpoints: { base: BASE, head: HEAD, mergedHead: MERGED }, identity: expect.stringMatching(/^sha256:/u) } });
  });

  it("counts zero for a merge the host's currentness rule called for over disjoint movement, naming that rule", async () => {
    const deps = singleton(checkout({}));
    const { readDrift, readMovementObservation } = deps;
    deps.readDrift = async workUnit => ({ ...await readDrift(workUnit), movement: "disjoint",
      overlap: { status: "available", substantivePaths: [], regenerablePaths: [] } } as Drift);
    deps.readMovementObservation = async (workUnit, drift) => {
      const observed = await readMovementObservation(workUnit, drift);
      return { ...observed, admission: { ...observed.admission, state: "base-currentness-required",
        detail: "The host requires the head to be current with its base." } } as typeof observed;
    };
    await expect(runIntegrationCheckpoint(request, deps)).resolves.toMatchObject({ state: "reconciled", overlappingReconcile: {
      status: "observed", value: 0, plan: { rule: "base-currentness-required", movement: "disjoint" } } });
  });

  it("reports the overlap unavailable at a merge an earlier run made, under that merge's identity", async () => {
    const made = await runIntegrationCheckpoint(request, singleton(checkout({})));
    const reentered = await runIntegrationCheckpoint(request, singleton(checkout({ merges: [] }), unpublished));
    expect(reentered).toMatchObject({ state: "reconciled", payload: { merge: "unpublished" }, overlappingReconcile: {
      producer: "arc integrate checkpoint", status: "unavailable", reason: expect.stringContaining("earlier"),
      endpoints: { base: BASE, head: HEAD, mergedHead: MERGED } } });
    expect(reentered.state === "reconciled" && reentered.overlappingReconcile?.identity)
      .toBe(made.state === "reconciled" && made.overlappingReconcile?.identity);
  });

  it("reports the re-ask unavailable, naming the merge that counts it under its approval", async () => {
    for (const result of [await runIntegrationCheckpoint(request, singleton(checkout({}))),
      await runIntegrationCheckpoint(request, singleton(checkout({ merges: [] }), unpublished))]) {
      expect(result).toMatchObject({ state: "reconciled", approvalAskedAgain: {
        measure: "merge-approval-asked-again", producer: "arc integrate checkpoint", units: "asks",
        status: "unavailable", reason: expect.stringContaining("that merge counted the re-ask") } });
    }
  });

  it("carries neither count where no merge was made", async () => {
    const result = await runIntegrationCheckpoint(request, singleton(checkout({ heads: [oid("f")], merges: [] })));
    expect(result).toMatchObject({ state: "replan-required" });
    expect(result).not.toHaveProperty("overlappingReconcile");
    expect(result).not.toHaveProperty("approvalAskedAgain");
  });
});
