/** what an Errand's merge act answers for each plan, review and host reading, through fakes of the ports it reads */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { readCommandResult } from "../../../../../src/handlers/command-result-reading.js";
import { describeErrandMergePlan, errandMergeActFacts } from "../../../../../src/handlers/errand-merge-act.js";
import { SlugSchema } from "../../../../../src/lib/kernel/schema/slug.js";
import { OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { ErrandBaseReconcileInputSchema, runErrandBaseReconcile } from "../../../../../src/scripts/integration/errand-base-reconcile.js";
import { composeErrandFinalPlan } from "../../../../../src/scripts/integration/errand-merge-composition.js";
import {
  errandBaseReconcileCommand, mergeErrand, type ErrandMergeDependencies, type ErrandMergeFinalPlan,
} from "../../../../../src/scripts/integration/errand-merge.js";
import type { BranchRules } from "../../../../../src/scripts/review-gate/branch-rules.js";
import { observeRequiredChecks, type RequiredCheck } from "../../../../../src/scripts/review-gate/checks-await.js";
import type { HostHoldPorts } from "../../../../../src/scripts/review-gate/host-hold.js";
import type { HostMergeReading } from "../../../../../src/scripts/review-gate/host-merge-verdict.js";
import type { ReviewClosure } from "../../../../../src/scripts/review-gate/review-closure-schema.js";
import { ErrandMergeNotReadySchema, ReviewResolveCommandEnvelopeSchema } from "../../../../../src/scripts/review-gate/review-resolve-envelope.js";
import {
  answerErrandMergeAct, type ErrandMergeAct, type ErrandMergeActAnswer, type ErrandMergeActReads, type ErrandMergeDraft,
} from "../../../../../src/scripts/review-gate/runtime/errand-merge-act.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../../helpers/schema-assertion.js";

import { createReviewHarness } from "../../../../helpers/store/review-harness.js";
import { scriptGitExec } from "../../../../helpers/git-exec-fake.js";

const headSha = "c".repeat(40);
const baseOid = "b".repeat(40);
const otherHead = "d".repeat(40);
const claimId = "1234567890abcdef1234567890abcdef";
const mergeMethod = { method: "merge", policyFingerprint: `sha256:${"e".repeat(64)}` } as const;
const draft: ErrandMergeDraft = {
  schemaVersion: 1,
  identity: { slug: SlugSchema.parse("example"), claimId, branch: "chore/example", generation: `errand-v1/example/${claimId}` },
  approvedTarget: { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "chore/example", headSha },
  lane: "reviewed",
};
const { approvedTarget } = draft;
const request: ErrandMergeAct["request"] = {
  schemaVersion: 1, errandAct: "merge", lane: "standard", frontlineActive: false, completedPasses: 1, attempts: [],
  standardReview: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
    rubricVersion: "standard-review/v1", rubricDigest: `sha256:${"f".repeat(64)}` },
  target: { repository: "owner/repo", pullRequest: 42, headSha }, localCodeReaderUnavailable: true,
};
const workItem = OwnerIdentitySchema.parse({ type: "work-item", name: "example" });
const act: ErrandMergeAct = { request, draft, workItem, treeRoot: "/checkout", method: "merge", mergeLock: "none" };
const again = { argv: ["arc", "review", "resolve", "-"], stdin: request };
const mergeArgv = ["arc", "errand", "merge", "example", "-", "--json"];
const settledReview: ReviewClosure = { blockers: [], retired: [], comparison: { kind: "carries" } };
/** a head nothing was read at, which is settled only where review is off */
const reviewOff: ReviewClosure = { blockers: [], retired: [], comparison: { kind: "none" } };
const openReview: ReviewClosure = { retired: [], comparison: { kind: "none" },
  blockers: [{ kind: "code-fix-read-owed", launchId: "123e4567-e89b-42d3-a456-426614174000", headSha,
    dispositionSetId: `sha256:${"a".repeat(64)}`, remedy: "Read the fix." }] };

type PlanFacts = Partial<Omit<Parameters<typeof composeErrandFinalPlan>[0], "drift">>
  & { drift?: Partial<Parameters<typeof composeErrandFinalPlan>[0]["drift"]> };
const admission = { state: "mergeable", repository: "owner/repo", changeRequest: 42, baseRef: "main", base: baseOid, head: headSha } as const;

/** the plan the merge command would compose from what Git and the host answered */
function finalPlan({ drift, ...facts }: PlanFacts = {}): ErrandMergeFinalPlan {
  return composeErrandFinalPlan({
    drift: { verdict: "clean", baseOid, headOid: headSha, movement: "disjoint", behind: 1,
      overlap: { status: "available", substantivePaths: [], regenerablePaths: [] },
      integrationEvidence: { coverage: "complete", scannedCommitCount: 1, events: [], unclassifiedCommitCount: 0, truncated: false,
        limitations: [] }, ...drift },
    target: approvedTarget, baseBranch: "main", feasibility: { state: "clean", base: baseOid, head: headSha }, admission, ...facts,
  });
}

const unavailablePlan: ErrandMergeFinalPlan = { status: "unavailable", target: approvedTarget, baseOid: null, detail: "The base could not be fetched." };
const overlapping = finalPlan({ drift: { verdict: "reconcile", movement: "overlapping" } });
const twoMergeBases = finalPlan({ drift: { verdict: "reconcile", movement: "unknown", overlap: { status: "ambiguous" } } });
const currentBaseRequired = finalPlan({ admission: { ...admission, state: "base-currentness-required", detail: "The branch must contain its base." } });
const regenerable = finalPlan({ feasibility: { state: "regenerable-conflict", base: baseOid, head: headSha, paths: ["ROADMAP.md"] } });
const conflicting = finalPlan({ feasibility: { state: "substantive-conflict", base: baseOid, head: headSha, paths: ["a.ts", "b.ts"] } });

const shown = { state: "read", draft: false, rebaseable: true, baseRef: "main" } as const;
const verdicts = {
  allowed: { ...shown, verdict: "allowed" }, held: { ...shown, verdict: "held" }, behind: { ...shown, verdict: "behind" },
  conflicted: { ...shown, verdict: "conflicted" }, unrecognized: { ...shown, verdict: "unrecognized", hostValue: "new-host-state" },
} as const satisfies Record<string, HostMergeReading>;
const failed = { name: "test", state: "failed" } as const;
const running = { name: "test", state: "pending" } as const;
const passed = { name: "test", state: "green" } as const;

interface Scene {
  final?: ErrandMergeFinalPlan;
  closure?: ReviewClosure;
  reading?: HostMergeReading;
  checks?: RequiredCheck[];
  rules?: Partial<BranchRules>;
  review?: "clear" | "approval-required";
  threads?: { url: string | null }[];
}

function unasked(what: string) {
  return () => { throw new Error(`Nothing here may ask for ${what}.`); };
}

function hostPorts({ reading = verdicts.allowed, checks = [passed], rules, review = "clear", threads = [] }: Scene): HostHoldPorts {
  return {
    verdict: { read: async () => reading },
    checks: { emptyRollupRequiresReport: true, resolveRepository: async () => approvedTarget.repository, readHead: async () => headSha,
      readRequiredChecks: async () => checks, readObservedChecks: async () => [] },
    review: { read: async () => ({ state: review }) },
    rules: { read: async () => ({ requiredStatusCheck: "named", threadsMustBeResolved: false, mergeQueue: false,
      mergeMethods: { merge: true, rebase: true, squash: true }, otherRules: [], unread: [], ...rules }) },
    threads: { readOpen: async () => threads },
    wait: async () => {},
  };
}

/** answer one act over a scene, whose defaults let the merge through */
async function answer(scene: Scene = {}, changes: Partial<ErrandMergeAct> = {}, reads: Partial<ErrandMergeActReads> = {}) {
  const bases: string[] = [];
  const answered = await answerErrandMergeAct({ ...act, ...changes }, {
    readPlan: async asked => describeErrandMergePlan(scene.final ?? finalPlan(), asked.approvedTarget),
    baseMergeCommand: (asked, merge) => errandBaseReconcileCommand(asked, merge.expectedBase, merge.manual, merge.manual ? undefined : merge.plan),
    readChecks: async target => observeRequiredChecks(target,
      { port: hostPorts(scene).checks, signal: new AbortController().signal, waitForFirstReport: async () => {} }),
    openHostPorts: () => hostPorts(scene),
    mergeGivenAhead: async () => null,
    ...reads,
  }, async base => { bases.push(base); return scene.closure ?? settledReview; });
  return { answered, bases };
}

/** an answer with the facts every act result carries */
function withFacts(answered: object) {
  return { schemaVersion: 1, mode: "review-resolve", diagnostics: [], errandAct: "merge", headSha,
    reviewTerms: { sources: ["delegated-agent"], standardReview: { obligation: "required", count: 1, retrigger: "full-final" },
      reads: { criteria: false, code: true }, afterApprovedFix: { read: "fresh", source: "read-source-rule" } }, ...answered };
}

/** the same answer as the command prints it */
function printed(answered: ErrandMergeActAnswer) {
  return assertSchemaAccepts(ErrandMergeNotReadySchema, withFacts(answered));
}

/** a printed base merge's input, with the merge method its caller supplies */
function suppliedMethod({ continuation: { stdin } }: ReturnType<typeof printed>) {
  const carried = stdin as { request: object };
  return { ...carried, request: { ...carried.request, mergeMethod } };
}

const unreachable = { readChecks: unasked("the checks"), openHostPorts: unasked("the host") };

afterEach(() => { vi.restoreAllMocks(); });

describe("a plan the merge command would not send the merge on", () => {
  it.each([
    { name: "cannot be read", final: unavailablePlan, reason: "drift-observation-failed", detail: "The base could not be fetched.", base: {} },
    { name: "has a failed read behind it", reason: "unsafe-reconcile", detail: "Git failed.", base: { baseTipSha: baseOid },
      final: finalPlan({ feasibility: { state: "unavailable", base: baseOid, head: headSha, detail: "Git failed." } }) },
    { name: "waits for the host", reason: "host-pending", detail: "GitHub is computing.", base: { baseTipSha: baseOid },
      final: finalPlan({ admission: { ...admission, state: "unresolved", detail: "GitHub is computing." } }) },
  ])("retries the act where the plan $name", async ({ final, reason, detail, base }) => {
    const { answered, bases } = await answer({ final, closure: openReview }, {}, unreachable);
    expect(printed(answered)).toMatchObject({ nextAction: "retry", reason, detail, continuation: again });
    expect(answered).toEqual({ state: "merge-not-ready", nextAction: "retry", reason, detail, ...base, continuation: expect.anything() });
    expect(bases).toEqual([]);
  });

  it.each([
    { name: "the host refused it", reason: "host-refused", detail: "The base branch differs.", says: /Retarget the change request.*resolve the act again/u,
      final: finalPlan({ admission: { ...admission, state: "refused", condition: "base-ref-mismatch", detail: "The base branch differs." } }) },
    { name: "the branches share no history", reason: "base-unrelated", detail: expect.stringContaining("share no common ancestor"),
      says: /Repair the base.*resolve the act again/u,
      final: finalPlan({ drift: { verdict: "reconcile", movement: "unknown", overlap: { status: "unrelated" } } }) },
  ])("stops with the merge command's explanation where $name", async ({ final, reason, detail, says }) => {
    const { answered, bases } = await answer({ final, closure: openReview }, {}, unreachable);
    expect(printed(answered)).toMatchObject({ nextAction: "stop", reason, detail, baseTipSha: baseOid,
      continuation: { ...again, text: expect.stringMatching(says) } });
    expect(answered).not.toHaveProperty("closure");
    expect(bases).toEqual([]);
  });

  it.each([
    { name: "a conflict, whatever is open", final: conflicting, closure: openReview, read: [], nextAction: "stop", reason: "substantive-conflict",
      says: /substantive conflicts\. Conflicting files: a\.ts, b\.ts\./u },
    { name: "a conflict in generated files alone, whatever is open", final: regenerable, closure: openReview, read: [],
      nextAction: "reconcile-regenerable", reason: "regenerable-reconcile-required", says: /regenerable-conflict/u },
    { name: "overlapping changes", final: overlapping, closure: settledReview, read: [baseOid], nextAction: "reconcile-base",
      reason: "base-reconcile-required", says: /overlapping/u },
    { name: "two merge bases", final: twoMergeBases, closure: reviewOff, read: [baseOid], nextAction: "reconcile-base",
      reason: "base-reconcile-required", says: /ambiguous merge base/u },
    { name: "a branch that must contain its base", final: currentBaseRequired, closure: settledReview, read: [baseOid], nextAction: "reconcile-base",
      reason: "base-reconcile-required", says: /base-currentness-required/u },
  ])("prints the merge command's own base merge for $name", async ({ final, closure, read, nextAction, reason, says }) => {
    const { answered, bases } = await answer({ final, closure }, {}, unreachable);
    const result = printed(answered);
    expect(result).toMatchObject({ nextAction, reason, detail: expect.stringMatching(says), baseTipSha: baseOid });
    expect(bases).toEqual(read);

    const merged = await mergeErrand({ ...draft, mergeMethod }, mergeDependencies(final));
    if (!("continuation" in merged) || !("remedy" in merged.continuation)) throw new Error("Expected the merge command's base merge.");
    const { argv, stdin } = merged.continuation.remedy;
    expect(result.continuation.argv).toEqual(argv);
    expect(result.continuation.supply).toEqual([{ path: ["request", "mergeMethod"], detail: expect.stringContaining("--base main") }]);
    const input = suppliedMethod(result);
    // the merge command names its own after an approval, and the act before one
    expect(input).toEqual({ ...stdin as object, beforeApproval: true,
      ...(nextAction === "reconcile-base" && { mergeAct: request }) });
    assertSchemaAccepts(ErrandBaseReconcileInputSchema, input);
    expect(merged).toMatchObject({ nextAction, reason });
  });

  it("rechecks open review before retrying a clean base merge and merges once it settles", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "arc-errand-reconcile-"));
    onTestFinished(() => rm(cwd, { recursive: true, force: true }));
    await mkdir(join(cwd, ".arc", "system"), { recursive: true });
    await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), "branch.base: main\n");
    const empty = { stdout: "", stderr: "" };
    let head = headSha;
    const mutate = vi.fn(() => { head = otherHead; return empty; });
    const script = scriptGitExec([
      { match: ["replace", "--list", "--format=short"], responses: [empty] },
      { match: ["rev-parse", "--absolute-git-dir"], responses: [{ ...empty, stdout: ".git" }] },
      { match: { prefix: ["check-ref-format"] }, responses: [empty] },
      { match: { prefix: ["fetch"] }, responses: [{ failure: { exitCode: 1 } }, empty] },
      { match: ["rev-parse", "--verify", "refs/remotes/origin/main^{commit}"], responses: [{ ...empty, stdout: baseOid }] },
      { match: ["rev-parse", "--verify", "HEAD"], responses: [() => ({ ...empty, stdout: head })] },
      { match: { prefix: ["merge-base", "--is-ancestor"] }, responses: [{ failure: { exitCode: 1 } }] },
      { match: { predicate: args => args.at(-1) === "MERGE_HEAD" }, responses: [{ failure: { exitCode: 1 } }] },
      { match: ["status", "--porcelain=v1"], responses: [empty] },
      { match: ["symbolic-ref", "--quiet", "HEAD"], responses: [{ ...empty, stdout: `refs/heads/${draft.identity.branch}` }] },
      { match: { prefix: ["-c", "merge.directoryRenames=false"] }, responses: [mutate] },
      { match: { prefix: ["rev-list", "--parents"] }, responses: [{ ...empty, stdout: `${otherHead} ${headSha} ${baseOid}` }] },
      { match: { prefix: ["diff"] }, responses: [empty] },
    ]);
    const actResult = printed((await answer({ final: overlapping })).answered);
    const input = assertSchemaAccepts(ErrandBaseReconcileInputSchema, suppliedMethod(actResult));
    const authority = { ...mergeDependencies(overlapping), readClosure: vi.fn().mockResolvedValueOnce(settledReview)
      .mockResolvedValueOnce(openReview).mockResolvedValueOnce(settledReview) };
    const reconcile = () => runErrandBaseReconcile(input,
      { cwd, exec: script.exec, store: createReviewHarness().store, identity: "alice", authority });
    await expect(reconcile()).resolves.toMatchObject({ state: "blocked", detail: "Fetching the configured base failed.",
      continuation: { remedy: { stdin: input } } });
    await expect(reconcile()).resolves.toMatchObject({ state: "blocked", detail: "Read the fix.",
      continuation: { remedy: again } });
    expect(mutate).not.toHaveBeenCalled();
    await expect(reconcile()).resolves.toMatchObject({ state: "merged", actualHead: otherHead, approvalAskedAgain: { value: 0 } });
    expect(authority.readClosure.mock.calls).toEqual(Array.from({ length: 3 }, () => [draft.identity, approvedTarget, baseOid]));
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("starts both conflicts by the same command", async () => {
    const [byHand, generated] = await Promise.all([conflicting, regenerable].map(async final => printed((await answer({ final })).answered)));
    expect(generated?.continuation).toMatchObject({ argv: byHand?.continuation.argv, stdin: byHand?.continuation.stdin,
      supply: byHand?.continuation.supply });
  });

  it.each([
    { name: "another head", final: finalPlan({ target: { ...approvedTarget, headSha: otherHead }, drift: { headOid: otherHead },
      feasibility: { state: "clean", base: baseOid, head: otherHead }, admission: { ...admission, head: otherHead } }), head: otherHead },
    { name: "another head it could not plan for", final: { ...unavailablePlan, target: { ...approvedTarget, headSha: otherHead } }, head: otherHead },
    { name: "another target branch", final: finalPlan({ target: { ...approvedTarget, baseRef: "release" } }), head: headSha },
  ])("reports a moved target where the plan is about $name", async ({ final, head }) => {
    const { answered, bases } = await answer({ final }, {}, unreachable);
    expect(answered).toMatchObject({ state: "target-moved", headSha: head });
    expect(bases).toEqual([]);
  });
});

/** the merge command's own dependencies over one final plan, on a head whose checks pass */
function mergeDependencies(final: ErrandMergeFinalPlan): ErrandMergeDependencies {
  return {
    readCurrentIdentity: async () => draft.identity,
    readMerged: async () => ({ merged: false, providerMergeId: null }),
    refreshTarget: async target => target,
    observeChecks: async ({ repository, pullRequest }) => ({ schemaVersion: 1, mode: "review-checks-observe", repository, pullRequest, headSha,
      state: "not-required", nextAction: "complete", checks: [] }),
    resolveMergeMethod: async repository => ({ schemaVersion: 1, mode: "review-merge-method-resolve", repository, stackPosition: "non-delivery",
      state: "validated", nextAction: "use-method", allowedMethods: ["merge"], ...mergeMethod }),
    readFinalPlan: async () => final,
    readClosure: unasked("review"), releaseLock: unasked("the lock"), holdLock: unasked("the lock"), createLockRequest: unasked("the lock"),
    hostMerge: { openPorts: () => { throw new Error("Nothing here asks the host."); }, readMergeLock: unasked("the lock") },
    mergePinned: unasked("the merge"),
  };
}

const baseMergeRemedy = `Run git merge ${baseOid}, resolve the conflicts, then retry.`;
const [fixRead] = openReview.blockers;
if (fixRead?.kind !== "code-fix-read-owed") throw new Error("Expected the owed read of a fix.");
/** the steps that only the base merge clears, over a comparison that needs the base merged first */
const waitingSteps: ReviewClosure["blockers"] = [{ kind: "base-reconcile-owed", headSha, remedy: baseMergeRemedy },
  { ...fixRead, remedy: baseMergeRemedy }];
const waitingFor = (...blockers: ReviewClosure["blockers"]): ReviewClosure => ({ retired: [], blockers,
  comparison: { kind: "reconcile-first", detail: "The current head conflicts with the observed base tip.", remedy: baseMergeRemedy } });

type Uncompared = Extract<NonNullable<ReviewClosure["comparison"]>, { kind: "could-not-run" }>;
/** the closure of a head whose earlier review could not be compared with it, with anything else open */
function uncompared(reason: Uncompared["reason"], ...others: ReviewClosure["blockers"]): ReviewClosure {
  const comparison: Uncompared = { kind: "could-not-run", reason, detail: "The comparison could not run.",
    recovery: { kind: "repair", remedy: "Repair it, then retry." } };
  return { retired: [], comparison, blockers: [...others,
    { kind: "code-comparison-unavailable", headSha, remedy: `${comparison.detail} ${comparison.recovery.remedy}` }] };
}

describe("review, read at the plan's base", () => {
  it("answers with the open closure before the host is asked", async () => {
    const { answered, bases } = await answer({ closure: openReview }, {}, unreachable);
    expect(answered).toEqual({ state: "closure-open", baseTipSha: baseOid, closure: openReview });
    expect(bases).toEqual([baseOid]);
  });

  it.each([
    { name: "overlapping changes", final: overlapping }, { name: "two merge bases", final: twoMergeBases },
    { name: "a branch that must contain its base", final: currentBaseRequired },
  ])("names an open review before the clean base merge for $name", async ({ final }) => {
    const { answered, bases } = await answer({ final, closure: openReview }, {}, unreachable);
    expect(answered).toEqual({ state: "closure-open", baseTipSha: baseOid, closure: openReview });
    expect(bases).toEqual([baseOid]);
  });

  it.each(waitingSteps)("does not let $kind hold the clean base merge it waits for", async (step) => {
    const closure = waitingFor(step);
    expect(printed((await answer({ final: overlapping, closure }, {}, unreachable)).answered))
      .toMatchObject({ nextAction: "reconcile-base", closure, continuation: { argv: ["arc", "errand", "merge", "example", "-", "--json"] } });
    expect(printed((await answer({ closure, reading: verdicts.behind })).answered))
      .toMatchObject({ nextAction: "reconcile-base", verdict: "behind", closure });
  });

  it("names the open review alone where a step also waits for the base merge", async () => {
    const pending = { kind: "code-read-pending" as const, launchId: fixRead.launchId, headSha, requestId: fixRead.dispositionSetId,
      remedy: "Await the requested review, then retry." };
    for (const scene of [{ final: overlapping }, { reading: verdicts.behind }]) {
      const { answered } = await answer({ ...scene, closure: waitingFor(...waitingSteps, pending) }, {}, unreachable);
      expect(answered).toMatchObject({ state: "closure-open", closure: { blockers: [pending] } });
    }
  });

  it.each(["code-comparison-unavailable", "code-fix-read-owed"] as const)(
    "does not let %s hold the base merge that lets it run, where two merge bases stop it", async (kind) => {
      const stopped = uncompared("ambiguous-merge-base");
      const [comparing] = stopped.blockers;
      const closure = kind === "code-comparison-unavailable" ? stopped
        : { ...stopped, blockers: [{ ...fixRead, remedy: comparing?.remedy ?? "" }] };
      const { answered, bases } = await answer({ final: twoMergeBases, closure }, {}, unreachable);
      const result = printed(answered);
      expect(result).toMatchObject({ nextAction: "reconcile-base", reason: "base-reconcile-required", baseTipSha: baseOid, closure });
      expect(assertSchemaAccepts(ErrandBaseReconcileInputSchema, suppliedMethod(result))).toMatchObject({
        expectedBase: baseOid, manual: false, beforeApproval: true, plan: { rule: "ambiguous-merge-base", movement: "unknown" } });
      expect(bases).toEqual([baseOid]);
    });

  it("names another open review alone beside a comparison that two merge bases stop", async () => {
    const closure = uncompared("ambiguous-merge-base", fixRead);
    expect((await answer({ final: twoMergeBases, closure }, {}, unreachable)).answered)
      .toEqual({ state: "closure-open", baseTipSha: baseOid, closure: { ...closure, blockers: [fixRead] } });
  });

  it.each(["unverified-endpoints", "base-unrelated", "git-failure", "merge-tree-write-tree-unsupported", "incomplete-history",
    "starting-point-lost"] as const)("holds a clean base merge for a comparison that could not run over %s", async (reason) => {
    const closure = uncompared(reason);
    expect((await answer({ final: overlapping, closure }, {}, unreachable)).answered)
      .toEqual({ state: "closure-open", baseTipSha: baseOid, closure });
  });

  it.each([
    { name: "allows the merge", reading: verdicts.allowed }, { name: "holds it", reading: verdicts.held },
    { name: "cannot answer yet", reading: verdicts.conflicted },
  ])("keeps a step that waits for a base merge open where the plan needs none and the host $name", async ({ reading }) => {
    const closure = waitingFor(...waitingSteps);
    expect((await answer({ closure, reading })).answered).toEqual({ state: "closure-open", baseTipSha: baseOid, closure });
  });
});

describe("the host, asked last", () => {
  it("lets the ask through with the host's verdict", async () => {
    const { answered } = await answer();
    expect(answered).toEqual({ state: "act-ready", baseTipSha: baseOid, closure: settledReview, verdict: "allowed",
      nextAction: "request-approval", continuation: {
        invariant: "Review is closed for the merge of this head, and the host allows it.",
        text: "Review is closed for the merge of this head, and the host allows it. With the Owner's approval, merge it with the carried stdin request, "
          + "adding mergeMethod: `arc errand merge example - --json`.",
        argv: mergeArgv, stdin: draft, supply: [{ path: ["mergeMethod"],
          detail: "The method and policyFingerprint that `arc review merge-method resolve --base main` returns as validated." }] } });
    assertSchemaAccepts(ReviewResolveCommandEnvelopeSchema, withFacts(answered));
  });

  it("lets the ask through for a draft the host allows only under the project's own draft lock", async () => {
    const reading = { ...verdicts.allowed, draft: true };
    expect((await answer({ reading }, { mergeLock: "draft" })).answered).toMatchObject({ state: "act-ready", verdict: "allowed" });
    expect((await answer({ reading }, { mergeLock: "none" })).answered).toMatchObject({ state: "merge-not-ready", reason: "pull-request-draft" });
  });

  it.each([
    { name: "a required check the host counts as met", checks: [failed], says: /allows the merge.*test failed/u },
    { name: "a head whose checks have not reported", checks: [], says: /found no required status check/u },
  ])("lets the ask through with a note on $name", async ({ checks, says }) => {
    expect((await answer({ checks })).answered).toMatchObject({ state: "act-ready", verdict: "allowed", note: expect.stringMatching(says) });
  });

  it.each([
    { name: "a required check", scene: { reading: verdicts.held, checks: [running] }, reason: "host-rules-unmet", verdict: "held" },
    { name: "the pull request's own run where the branch names no check", scene: { checks: [running], rules: { requiredStatusCheck: "none" } },
      reason: "checks-pending", verdict: "allowed" },
  ] satisfies { name: string; scene: Scene; reason: string; verdict: string }[])("waits for $name, then returns to the act", async ({ scene, reason, verdict }) => {
    const result = printed((await answer(scene)).answered);
    expect(result).toMatchObject({ nextAction: "await", reason, verdict, closure: settledReview, baseTipSha: baseOid,
      findings: [{ kind: "check-unfinished", check: running }], unread: [], otherRules: [], detail: expect.stringContaining("test is unfinished"),
      continuation: { argv: ["arc", "review", "checks", "await", "--repository", "owner/repo", "--pull-request", "42", "--head-sha", headSha,
        "--for-merge"] },
      retry: again });
    expect(result.continuation).not.toHaveProperty("stdin");
  });

  it.each([
    { name: "a failed required check", scene: { reading: verdicts.held, checks: [failed] }, reason: "host-rules-unmet",
      findings: [{ kind: "check-failed", check: failed }], says: /test failed/u },
    { name: "a failed run of its own where the branch names no check", scene: { checks: [failed], rules: { requiredStatusCheck: "none" } },
      reason: "checks-failed", findings: [{ kind: "check-failed", check: failed }], says: /test failed/u },
    { name: "an open thread where the branch wants threads resolved", scene: { reading: verdicts.held, threads: [{ url: "https://example.test/thread" }],
      rules: { threadsMustBeResolved: true } }, reason: "host-rules-unmet", findings: [{ kind: "threads-open", count: 1 }],
      says: /Resolve 1 open review thread/u },
    { name: "a hold nothing explains", scene: { reading: verdicts.held, rules: { otherRules: ["required signatures"] } },
      reason: "host-rules-unmet", findings: [], says: /required signatures/u },
    { name: "a verdict ARC does not know", scene: { reading: verdicts.unrecognized }, reason: "host-state-unrecognized", findings: [],
      says: /new-host-state.*Check the pull request on GitHub/u },
    { name: "a draft with no lock", scene: { reading: { ...verdicts.allowed, draft: true } }, reason: "pull-request-draft", findings: [],
      says: /still a draft.*Mark it ready for review/u },
  ] satisfies { name: string; scene: Scene; reason: string; findings: object[]; says: RegExp }[])(
    "stops for $name, with the act to check again", async ({ scene, reason, findings, says }) => {
      const { answered } = await answer(scene);
      expect(printed(answered)).toMatchObject({ nextAction: "stop", reason, findings, closure: settledReview, baseTipSha: baseOid,
        continuation: { ...again, text: expect.stringMatching(says) } });
      expect(answered).not.toHaveProperty("release");
    });

  it("names the rules of a hold nothing explains", async () => {
    expect((await answer({ reading: verdicts.held, rules: { otherRules: ["required signatures"] } })).answered)
      .toMatchObject({ otherRules: ["required signatures"] });
  });

  it("lets an open thread through where the branch does not want threads resolved", async () => {
    expect((await answer({ threads: [{ url: null }] })).answered).toMatchObject({ state: "act-ready" });
  });

  it("stops for a head the host cannot rebase only where the method is a rebase", async () => {
    const reading = { ...verdicts.allowed, rebaseable: false };
    expect(printed((await answer({ reading }, { method: "rebase" })).answered)).toMatchObject({
      nextAction: "stop", reason: "rebase-unavailable", continuation: { ...again, text: expect.stringContaining("merge.strategy") } });
    expect((await answer({ reading })).answered).toMatchObject({ state: "act-ready" });
  });

  it.each([
    { name: "a conflict the plan did not find", scene: { reading: verdicts.conflicted }, verdict: "conflicted", unread: [] },
    { name: "a verdict still being computed", scene: { reading: { ...shown, verdict: "pending", detail: "GitHub is computing." } },
      verdict: "pending", unread: [] },
    { name: "rules that could not be read", scene: { reading: verdicts.held, rules: { unread: ["Could not read rulesets."] } },
      verdict: "held", unread: ["Could not read rulesets."] },
  ] satisfies { name: string; scene: Scene; verdict: string; unread: string[] }[])("retries the act on $name", async ({ scene, verdict, unread }) => {
    expect(printed((await answer(scene)).answered)).toMatchObject({ nextAction: "retry", reason: "host-pending", verdict, unread,
      closure: settledReview, baseTipSha: baseOid, continuation: again });
  });

  it("retries the act where the host does not answer in time, and passes any other failure on", async () => {
    const failing = (signal?: AbortSignal) => ({ openHostPorts: () => ({ ...hostPorts({}),
      verdict: { read: async (_target: unknown, own: AbortSignal) => { (signal ?? own).throwIfAborted(); throw new Error("Broken adapter."); } } }) });
    await expect(answer({}, {}, failing())).rejects.toThrow("Broken adapter.");
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    expect(printed((await answer({}, {}, failing())).answered)).toMatchObject({ nextAction: "retry", reason: "host-pending",
      detail: expect.stringContaining("did not answer in time"), continuation: again });
  });

  it("prints the base merge under the rule the host applied where the head is behind", async () => {
    const result = printed((await answer({ reading: verdicts.behind })).answered);
    expect(result).toMatchObject({ nextAction: "reconcile-base", reason: "base-reconcile-required", verdict: "behind", closure: settledReview,
      continuation: { argv: ["arc", "errand", "merge", "example", "-", "--json"], supply: [{ path: ["request", "mergeMethod"] }] } });
    expect(assertSchemaAccepts(ErrandBaseReconcileInputSchema, suppliedMethod(result))).toEqual({
      kind: "reconcile-base", request: { ...draft, mergeMethod }, expectedBase: baseOid, manual: false, beforeApproval: true,
      mergeAct: request, plan: { rule: "base-currentness-required", movement: "disjoint" } });
  });

  it("retries the act where Git shows that a head called behind contains its base", async () => {
    expect((await answer({ reading: verdicts.behind, final: finalPlan({ drift: { behind: 0 } }) })).answered)
      .toMatchObject({ nextAction: "retry", reason: "host-pending", verdict: "behind" });
  });

  it.each([
    { name: "another head", actual: { headSha: otherHead }, difference: "head", head: otherHead },
    { name: "another target branch", actual: { baseRef: "release" }, difference: "base-ref", head: headSha },
  ] as const)("reports a moved target where the host answers about $name", async ({ actual, difference, head }) => {
    const reading = { state: "target-mismatch", difference, actual: { pullRequest: 42, headSha, baseRef: "main", ...actual } } as const;
    expect((await answer({ reading })).answered).toEqual({ state: "target-moved", headSha: head, detail: expect.any(String) });
  });
});

describe("an approval given ahead", () => {
  const given = { argv: mergeArgv, stdin: { ...draft, kind: "given-ahead" } };
  const held: Partial<ErrandMergeActReads> = { mergeGivenAhead: async () => given };

  const holds = "Review is closed for the merge of this head, the host allows it, and the Errand's log holds an approval given ahead for it.";
  const checksAgain = "The merge command pulls and checks everything again first.";

  it("hands the merge over whole, and says where it says what to do that the merge checks again", async () => {
    const { answered } = await answer({ checks: [] }, {}, held);
    expect(answered).toEqual({ state: "act-ready", baseTipSha: baseOid, closure: settledReview, verdict: "allowed", note: expect.any(String),
      nextAction: "merge-given", continuation: { ...given, invariant: holds,
        text: `${holds} ${checksAgain} Run it with the carried stdin request: \`arc errand merge example - --json\`.` } });
    const result = assertSchemaAccepts(ReviewResolveCommandEnvelopeSchema, withFacts(answered));
    const { stream, text } = readCommandResult(result, errandMergeActFacts);
    expect(stream).toBe("stdout");
    expect(text.split("\n")).toEqual([`act-ready: ${holds}`, "Host verdict: allowed", expect.stringMatching(/^Note: /u), "Next: merge-given",
      `Remedy: ${checksAgain} Run it.`, `Run: printf '%s\\n' '${JSON.stringify(given.stdin)}' | arc errand merge example - --json`]);
  });

  it("leaves the session nothing to supply and nobody to ask", async () => {
    const { answered } = await answer({}, {}, held), result = withFacts(answered);
    const { continuation } = answered as Extract<ErrandMergeActAnswer, { state: "act-ready" }>;
    for (const owed of [{ supply: [{ path: ["mergeMethod"], detail: "The method." }] }, { choiceCondition: "If the approver agrees." }]) {
      assertSchemaRefuses(ReviewResolveCommandEnvelopeSchema, { ...result, continuation: { ...continuation, ...owed } });
    }
  });

  it.each<{ name: string; scene: Scene; state: string }>([
    { name: "a plan that can't be read", scene: { final: unavailablePlan }, state: "merge-not-ready" },
    { name: "a base to merge in", scene: { final: overlapping }, state: "merge-not-ready" },
    { name: "a conflict with the base", scene: { final: conflicting }, state: "merge-not-ready" },
    { name: "an open review", scene: { closure: openReview }, state: "closure-open" },
    { name: "a host that holds the merge", scene: { reading: verdicts.held, rules: { otherRules: ["required signatures"] } }, state: "merge-not-ready" },
    { name: "a host still waiting for a check", scene: { reading: verdicts.held, checks: [running] }, state: "merge-not-ready" },
    { name: "a host that wants the base in first", scene: { reading: verdicts.behind }, state: "merge-not-ready" },
    { name: "a missing required review", scene: { reading: verdicts.held, review: "approval-required" }, state: "merge-not-ready" },
    { name: "a pull request that moved", scene: { reading: { state: "target-mismatch", difference: "head",
      actual: { pullRequest: 42, headSha: otherHead, baseRef: "main" } } }, state: "target-moved" },
  ])("is not looked for beside $name, which is answered as it is without one", async ({ scene, state }) => {
    const { answered } = await answer(scene, {}, { mergeGivenAhead: unasked("an approval given ahead") });
    expect(answered).toMatchObject({ state });
    expect(answered).toEqual((await answer(scene)).answered);
  });
});

describe("a missing required review", () => {
  const missing: Scene = { reading: { ...verdicts.held, draft: true }, review: "approval-required" };

  it("says who can merge on GitHub and what ARC closes, and offers the release alone under the draft lock", async () => {
    const result = printed((await answer(missing, { mergeLock: "draft" })).answered);
    expect(result).toMatchObject({ nextAction: "stop", reason: "host-rules-unmet", findings: [{ kind: "review-required" }],
      continuation: { ...again, text: expect.stringMatching(/may bypass the branch's rules can merge.*Mark it ready there first.*closes the Errand fully/u) },
      release: { argv: ["arc", "merge", "lock", "release", "-"], choiceCondition: expect.stringContaining("approver directs"),
        stdin: { schemaVersion: 1, treeRoot: "/checkout", target: { repository: "owner/repo", pullRequest: 42, headSha },
          vehicle: { kind: "errand", slug: "example" } } } });
  });

  it("offers no release where the project sets no lock", async () => {
    const { answered } = await answer({ ...missing, reading: verdicts.held });
    expect(printed(answered)).toMatchObject({ nextAction: "stop", continuation: { text: expect.stringContaining("closes the Errand fully") } });
    expect(answered).not.toHaveProperty("release");
  });
});
