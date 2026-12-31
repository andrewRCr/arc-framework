/** exercise a full Errand's fixes, their reads and its held passes to the merge */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { writeMetaDesign, writeMetaTaskList } from "../../src/lib/store/kinds/meta/bullet-writers.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import { withRepositoryReviewOperationLock } from "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { branch, createCrisscross, identity, pullRequest, repository, slug } from "../helpers/hosted-admission-e2e.js";
import { makeGitExec } from "../helpers/integration.js";
import { additionalRead, approveScenarioFinding, approveScenarioFindings, approveScenarioFix, attestRead, landOnBase, moveReviewBase,
  prepareRead, readResult, stopReason, stopWithFix } from "../helpers/review-closure-e2e.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";
import { runArcAnchored } from "./helpers.js";
import { printedRespond } from "../helpers/printed-respond.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { suppliedInput } from "../helpers/review-continuation-walk.js";
import { scenarioTimeout, reviewedPath, reviewRequest, errand, type Fixture, records, approval, checkAct, checkAsks, checkMergeBlocked, checkReady,
  finishMerge, merge, standardReview } from "../helpers/errand-review-closure-e2e.js";

const fixedPath = "retained.ts";

async function performScenarioRepair(f: Fixture, request: object, reviewedHead: string, path: string, source: string) {
  await writeFile(join(f.cwd, path), source);
  await f.git("add", "--", path);
  await f.git("commit", "-m", "Apply the approved repairs");
  const fixedHead = await f.git("rev-parse", "HEAD");
  const checkResult = readResult(await f.cli(["check", "new-head", "--from", reviewedHead, "--json"]), 0);
  const performed = readResult(await f.review(["respond"], withReviewReport({ ...request, verifiedFix: { checkResult } })), 0);
  expect(performed).toMatchObject({ state: "errand-advanced" });
  return fixedHead;
}

/** read what review status names next for the Errand at one head */
async function statusAt(f: Fixture, headSha: string) {
  return readResult(await f.cli(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha }), "--json"]), 0);
}

it("keeps the approval pending until its extra pass is held", async () => {
  const f = await errand(false, undefined, undefined, false, 1);
  const look = await prepareRead(f.review, { ...reviewRequest,
    launch: { schemaVersion: 1, ...launchSizing(await sizeHead(f)), purpose: "follow-up", marks: [] },
  }, "complete");
  const attested = await attestRead(f.review, look, "errand-repair", fixedPath);
  const source = { kind: "attested-local" as const, receiptRef: attested.payload.receiptRef };
  const proposal = withReviewReport({ schemaVersion: 1, source, proposal: {
    severityGatingPolicy: { minorGating: "record-only" },
    findings: [{ findingId: "fix-value", sourceVerification: "verified", verifiedSeverity: "major",
      verificationRefs: [fixedPath], disposition: "fix", title: "Correct the default", issue: "The value should be false.",
      rationale: "The source confirms the wrong default.", recommendation: "Set the default to false.", openQuestions: [] }],
  } });
  const offered = readResult(await f.review(["respond"], proposal), 0);
  const { reference, revision, groups } = offered.payload.ask;
  const approval = { approvedBy: identity, approvedAt: "2026-10-19T12:00:00Z" };
  const policyRequest = await responsePolicyRequest(f.cwd, source);
  const passes = { exhaustedPassCount: 1, nextPass: 2 };
  const reply = { ...offered.continuation.stdin, reply: {
    action: "approve", reference, revision, groupIds: groups.map(({ groupId }: { groupId: string }) => groupId), approval,
    policyRequest: { ...policyRequest, ceilingOverride: { target: policyRequest.target, lane: "standard", ...passes } },
    conditionalNextPassAuthorization: { authorizedBy: identity, ...passes },
  } };
  const answer = () => f.review(["respond"], reply);
  if (f.owner.type !== "work-item" || f.owner.uid === undefined) throw new Error("Expected a stored Errand");
  const blocked = await withRepositoryReviewOperationLock(makeGitExec(f.cwd), f.cwd, `review-held-pass/${f.owner.uid}`, 10_000, answer);
  expect(blocked.exitCode, blocked.stdout + blocked.stderr).toBe(1);
  expect(blocked.stdout + blocked.stderr).toMatch(/Timed out .*waiting for advisory lock/);
  const nextStep = async () => (await statusAt(f, f.head)).routedObligation;
  expect(await nextStep()).toMatchObject({ openLook: { kind: "response-unperformed" }, detail: expect.stringContaining("Send the same approval again") });

  const holds = async () => {
    const decisions = await f.decisions();
    if (decisions.status !== "complete") throw new Error(JSON.stringify(decisions));
    return decisions.records.filter(({ value }) => value.choice.kind === "held-additional-pass");
  };
  expect(await holds()).toEqual([]);
  const fixedHead = await fixErrand(f);
  const dispositions = approveDispositionState({ proposed: offered.payload.proposal, ...approval });
  const checkResult = readResult(await f.cli(["check", "new-head", "--from", f.head, "--json"]), 0);
  const perform = () => f.review(["respond"], withReviewReport({
    schemaVersion: 1, source, dispositions, policyRequest, verifiedFix: { checkResult },
  }));
  expect(readResult(await perform(), 1).error.message).toContain("approved response policy projection is pending");

  await f.git("reset", "--keep", f.head);
  expect(readResult(await answer(), 0)).toMatchObject({ state: "ready-to-fix" });
  const held = await holds();
  expect(held).toHaveLength(1);
  expect(await nextStep()).toMatchObject({ openLook: { kind: "response-unperformed" }, detail: expect.stringMatching(/^Perform the approved fixes/u) });
  expect(readResult(await answer(), 0)).toMatchObject({ state: "ready-to-fix" });
  expect(await holds()).toEqual(held);
  await f.git("reset", "--keep", fixedHead);
  expect(readResult(await perform(), 0)).toMatchObject({ state: "errand-advanced" });
}, scenarioTimeout);

/** a complete pass with two approved minor repairs and a rejected finding, major unless the case lets the bar be met */
async function minorRepairs(rejected: "minor" | "major" = "major") {
  const f = await errand();
  const first = await prepareRead(f.review, { ...reviewRequest,
    policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  const fixes = ["minor-default", "minor-return"];
  await attestRead(f.review, first, "first-repair-findings", [
    ...fixes.map(findingId => ({ findingId, severity: "minor" as const, locus: `${fixedPath}:1`, evidenceUrlOrId: "first-repair-findings" })),
    { findingId: "rejected-change", severity: "major", locus: `${reviewedPath}:1`, evidenceUrlOrId: "first-repair-findings" },
  ]);
  const { request, response } = await approveScenarioFindings(f, first, identity, [
    ...fixes.map(findingId => ({ findingId, verifiedSeverity: "minor" as const, verificationRefs: [fixedPath], disposition: "fix" as const })),
    { findingId: "rejected-change", verifiedSeverity: rejected, verificationRefs: [reviewedPath], disposition: "reject" },
  ]);
  expect(response).toMatchObject({ state: "ready-to-fix" });
  const fixedHead = await performScenarioRepair(f, request, f.head, fixedPath, "export const retained = false;\n");
  return { f, first, fixedHead, fixes };
}

it("names a fix's running read in status though the base branch follows a remote with no local copy", async () => {
  const { f, fixedHead: headSha } = await minorRepairs();
  await f.git("push", "origin", "HEAD");
  await prepareRead(f.review, reviewRequest, "incremental");
  await f.git("config", "branch.main.remote", "upstream");
  const status = await statusAt(f, headSha);
  expect(status, JSON.stringify(status)).toMatchObject({ state: "blocked", reason: "review-look-open",
    routedObligation: { openLook: { kind: "code-read-pending", headSha } } });
}, scenarioTimeout);

it("names an approved fix not made beside a stop accepted over it", async () => {
  const f = await errand(false), look = await prepareRead(f.review, { ...reviewRequest,
    launch: { schemaVersion: 1, ...launchSizing(await sizeHead(f)), purpose: "follow-up", marks: [] } }, "complete");
  await attestRead(f.review, look, "errand-repair", fixedPath);
  const { dispositions } = await approveScenarioFindings(f, look, identity,
    [{ findingId: "fix-value", verifiedSeverity: "major", verificationRefs: [fixedPath], disposition: "fix" }]);
  const offer = readResult(await f.review(["stop"], { schemaVersion: 1, action: "offer" }), 0);
  readResult(await f.review(["stop"], { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
    judgment: { mode: "owner-accepted", reason: stopReason, covers: "The remaining review." } }), 0);
  const status = await statusAt(f, f.head);
  expect(status, JSON.stringify(status)).toMatchObject({ state: "blocked", reason: "review-look-open", routedObligation: { acceptedStop: { kind: "holds" },
    openLook: { kind: "response-unperformed", producerId: look.operationId, dispositionSetId: dispositions.dispositionSet.dispositionSetId } } });
}, scenarioTimeout);

it("gives a full-final fix read each approved minor repair and omits a rejected finding", async () => {
  const { f, first, fixedHead, fixes } = await minorRepairs();
  const admitted = await f.review(["local", "prepare"], reviewRequest);
  expect.soft(readResult(admitted, 0)).toMatchObject({ state: "ready", nextAction: "launch-review" });
  const bounded = await prepareRead(f.review, reviewRequest, "incremental", admitted);
  expect(bounded.reviewerPayload).toMatchObject({
    correctionScope: { requiredFindings: fixes.map(findingId => ({
      findingId, producerId: first.operationId, locus: `${fixedPath}:1`,
    })) },
    readInput: { commits: [f.head, fixedHead], conflictedPaths: [] },
  });
  expect(await f.git("diff", "--name-only", ...bounded.reviewerPayload.readInput!.trees)).toBe(fixedPath);
  expect(bounded.reviewerPayload.reviewerInstructions).toContain("Report findings only for the supplied comparison.");
  expect(bounded.reviewerPayload.reviewerInstructions).not.toMatch(/sibling sweep|outside the changed lines|rejected-change/u);
}, scenarioTimeout);

it.each([
  { incremental: false, ceiling: 2 }, { incremental: false, ceiling: 1 }, { incremental: true, ceiling: 1 },
])("disposes the minor found by a local fix read (incremental: $incremental, ceiling: $ceiling)",
  async ({ incremental, ceiling }) => {
    const f = await errand(false, undefined, undefined, incremental, ceiling);
    const sizing = readResult(await f.review(["changeset", "resolve"], {
      schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main", diffBaseSha: f.base, headSha: f.head },
    }), 0);
    const first = await prepareRead(f.review, { ...f.routing, launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] } }, "complete");
    const grade = incremental ? "major" : "minor";
    const finding = { findingId: "repair-first", severity: grade, locus: `${fixedPath}:1`, evidenceUrlOrId: "repair-first" } as const;
    await attestRead(f.review, first, "first-minor-repair", [finding]);
    const { request, assessment } = await approveScenarioFindings(f, first, identity, [{
      findingId: finding.findingId, verifiedSeverity: grade, verificationRefs: [fixedPath], disposition: "fix",
    }]);
    expect(assessment).toMatchObject({ capPosition: ceiling === 1 ? "at-ceiling" : "below-ceiling",
      fixConsequence: { kind: "next-pass", coverage: "incremental-when-proven" }, potentialStopReason: null });
    if (incremental) expect(assessment).toMatchObject({ laneOffer: { major: 1, critical: 0, closeOnLocalFixReads: true,
      acceptedStop: true, completePass: { sources: ["delegated-agent"], ceilingOverrideRequired: true } } });
    else expect(assessment).not.toHaveProperty("laneOffer");
    const fixed = await performScenarioRepair(f, request, f.head, fixedPath, "export const retained = false;\n");
    const read = await prepareRead(f.review, f.routing, "incremental");
    await attestRead(f.review, read, "minor-in-the-fix-read", [{ ...finding, severity: "minor", findingId: "follow-up-minor" }]);
    const disposed = await approveScenarioFindings(f, read, identity, [{
      findingId: "follow-up-minor", verifiedSeverity: "minor", verificationRefs: [fixedPath], disposition: "defer",
    }]);
    expect(disposed.assessment.fixConsequence).toEqual({ kind: "no-fix" });
    if (incremental) {
      const counts = { major: 1, critical: 0, closeOnLocalFixReads: true };
      expect(disposed.assessment).toMatchObject({ laneOffer: counts });
      expect(readResult(await f.review(["resolve"], disposed.request.policyRequest), 0)).toMatchObject({
        state: "pass-complete", nextAction: "none", laneOffer: counts,
      });
    }
    await f.git("push", "origin", "HEAD");
    await checkAsks(f, fixed, { blockers: [], codeBar: { major: incremental ? 1 : 0, critical: 0,
      completeProducerId: first.operationId, throughProducerId: read.operationId } }, false);
  }, scenarioTimeout);

it.each(["after", "before"] as const)("reads and lands an Errand fix when its first read is %s growth removal", async when => {
  const f = await errand(false);
  const first = await prepareRead(f.review, { ...reviewRequest,
    launch: { schemaVersion: 1, ...launchSizing(await sizeHead(f)), purpose: "follow-up", marks: [] },
  }, "complete");
  await attestRead(f.review, first, "errand-fix-finding", [
    { findingId: "fix-default", severity: "minor", locus: `${fixedPath}:1`, evidenceUrlOrId: "errand-fix-finding" },
  ]);
  const { request, dispositions, response } = await approveScenarioFindings(f, first, identity, [
    { findingId: "fix-default", verifiedSeverity: "minor", verificationRefs: [fixedPath], disposition: "fix" },
  ]);
  expect(response).toMatchObject({ state: "ready-to-fix" });

  const growth = "extra.ts";
  await writeFile(join(f.cwd, growth), "export const extra = true;\n");
  await f.git("add", "--", growth);
  const fixedHead = await performScenarioRepair(f, request, f.head, fixedPath, "export const retained = false;\n");
  const performed = await f.dispositions();
  expect(performed).toMatchObject({ status: "complete", records: [{ value: {
    dispositionSet: dispositions.dispositionSet, performance: { originatingHeadSha: f.head, producedHeadSha: fixedHead },
  } }] });

  const readFix = async (head: string, expectedPaths: string[]) => {
    const admitted = await f.review(["local", "prepare"], reviewRequest);
    expect(readResult(admitted, 0)).toMatchObject({ state: "ready", nextAction: "launch-review" });
    const read = await prepareRead(f.review, reviewRequest, "incremental", admitted);
    expect(read.reviewerPayload).toMatchObject({
      correctionScope: { predecessorProducerId: first.operationId,
        requiredFindings: [{ producerId: first.operationId, findingId: "fix-default", locus: `${fixedPath}:1` }] },
      readInput: { commits: [f.head, head], conflictedPaths: [] },
    });
    expect((await f.git("diff", "--name-only", ...read.reviewerPayload.readInput!.trees)).split("\n")).toEqual(expectedPaths);
    await attestRead(f.review, read, "errand-fix-read");
    return read;
  };
  const early = when === "before" ? await readFix(fixedHead, [growth, fixedPath]) : undefined;
  if (early !== undefined) {
    await f.git("push", "origin", "HEAD");
    await checkAsks(f, fixedHead, { blockers: [],
      creditedLook: { producerId: early.operationId, headSha: fixedHead } }, false);
  }
  await f.git("rm", "--", growth);
  await f.git("commit", "-m", "Remove the deferred growth");
  const settledHead = await f.git("rev-parse", "HEAD");
  await f.git("push", "origin", "HEAD");
  const approved = await approval(f, settledHead);
  const differenceOwed = { blockers: [{ kind: "code-read-owed", remedy: expect.stringContaining("arc review local prepare") }] };
  const blocked = early !== undefined ? differenceOwed : { blockers: expect.arrayContaining([expect.objectContaining({
    kind: "code-fix-read-owed", headSha: fixedHead, remedy: expect.stringContaining("arc review local prepare"),
  })]) };
  await checkAsks(f, settledHead, blocked, true);
  await checkMergeBlocked(f, approved, blocked);

  let read = early;
  let laterHead = settledHead;
  let laterApproval = approved;
  if (read === undefined) {
    read = await readFix(settledHead, [fixedPath]);
    await checkAsks(f, settledHead, { blockers: [],
      creditedLook: { producerId: read.operationId, headSha: settledHead } }, false);
    await writeFile(join(f.cwd, reviewedPath), "export const value = false;\n");
    await f.git("commit", "-am", "Update the separate contribution");
    laterHead = await f.git("rev-parse", "HEAD");
    await f.git("push", "origin", "HEAD");
    laterApproval = await approval(f, laterHead);
    await checkMergeBlocked(f, laterApproval, differenceOwed);
  }
  const later = await prepareRead(f.review, reviewRequest, "incremental");
  expect(later.reviewerPayload).toMatchObject({ readInput: { commits: [read.target.headSha, laterHead] },
    correctionScope: { predecessorProducerId: read.operationId, requiredFindings: [] } });
  expect(await f.git("diff", "--name-only", ...later.reviewerPayload.readInput!.trees)).toBe(early ? growth : reviewedPath);
  await attestRead(f.review, later, "errand-later-difference");
  await checkAsks(f, laterHead, { blockers: [],
    creditedLook: { producerId: later.operationId, headSha: laterHead } }, false);
  await finishMerge(f, laterApproval);
  expect(await f.dispositions()).toEqual(performed);
}, scenarioTimeout);

it("performs the unchanged Errand approval after removing growth before the fix commit", async () => {
  const f = await errand(false);
  const first = await prepareRead(f.review, { ...reviewRequest,
    launch: { schemaVersion: 1, ...launchSizing(await sizeHead(f)), purpose: "follow-up", marks: [] },
  }, "complete");
  await attestRead(f.review, first, "errand-original-fix", fixedPath);
  const { request, dispositions, response } = await approveScenarioFinding(f, first, fixedPath, identity, "fix");
  expect(response).toMatchObject({ state: "ready-to-fix" });
  const growth = "extra.ts";
  await writeFile(join(f.cwd, growth), "export const extra = true;\n");
  await f.git("add", "--", growth);
  expect(await f.git("diff", "--cached", "--name-only")).toBe(growth);
  await f.git("restore", "--staged", "--", growth);
  await rm(join(f.cwd, growth));
  const head = await performScenarioRepair(f, request, f.head, fixedPath, "export const retained = false;\n");
  expect(await f.git("diff", "--name-only", f.head, head)).toBe(fixedPath);
  expect(await f.dispositions()).toMatchObject({ status: "complete", records: [{ value: {
    dispositionSet: dispositions.dispositionSet, approval: dispositions.approval,
    successorDispositionSetId: null, performance: { originatingHeadSha: f.head, producedHeadSha: head },
  } }] });
}, scenarioTimeout);

it.each([
  ["reads its fixes alone where the original took no pass past the ceiling", false],
  ["still owes the pass past the ceiling that the original took", true],
] as const)("performs the wider Errand successor, which %s", async (_owed, takesPass) => {
  const f = await errand(false, undefined, undefined, false, 1);
  const first = await prepareRead(f.review, { ...reviewRequest,
    launch: { schemaVersion: 1, ...launchSizing(await sizeHead(f)), purpose: "follow-up", marks: [] },
  }, "complete");
  const repairs = [{ findingId: "fix-default", path: fixedPath }, { findingId: "fix-fallback", path: reviewedPath }];
  const attested = await attestRead(f.review, first, "errand-wider-fix", repairs.map(({ findingId, path }) => ({
    findingId, severity: "major" as const, locus: `${path}:1`, evidenceUrlOrId: "errand-wider-fix",
  })));
  const source = { kind: "attested-local" as const, receiptRef: attested.payload.receiptRef };
  const respond = async (input: object) => printedRespond(readResult(
    await f.review(["respond"], withReviewReport({ schemaVersion: 1, source, ...input })), 0));
  const propose = async (wider: boolean, supersedes?: object) => {
    const offered = await respond({ supersedes, proposal: { severityGatingPolicy: { minorGating: "record-only" },
      findings: repairs.map(({ findingId, path }, index) => ({
        findingId, sourceVerification: "verified", verifiedSeverity: "major", verificationRefs: [path],
        disposition: index === 0 || wider ? "fix" : "defer", title: "Correct the default",
        issue: "The value should be false.", rationale: "The checked source confirms the wrong default.",
        recommendation: "Set the default to false.", openQuestions: [],
      })),
    } });
    if (offered.state !== "awaiting-approval") throw new Error(JSON.stringify(offered));
    return approveDispositionState({ proposed: offered.payload.proposal, approvedBy: identity, approvedAt: "2026-10-19T12:00:00Z" });
  };
  const original = await propose(false);
  const policyRequest = await responsePolicyRequest(f.cwd, source);
  const passes = { exhaustedPassCount: 1, nextPass: 2 };
  const granted = await respond({ dispositions: original, ...(takesPass ? {
    policyRequest: { ...policyRequest, ceilingOverride: { target: policyRequest.target, lane: "standard", ...passes } },
    conditionalNextPassAuthorization: { authorizedBy: identity, ...passes },
  } : { policyRequest }) });
  // the change holds the pass, so the approval carries no grant bound to its fix
  const grants = async () => {
    const decisions = await f.decisions();
    if (decisions.status !== "complete") throw new Error(JSON.stringify(decisions));
    return decisions.records.map(({ value: { choice } }) => choice)
      .filter(({ kind }) => kind === "extra-pass" || kind === "held-additional-pass");
  };
  const pass = takesPass ? [expect.objectContaining({ kind: "held-additional-pass", completedPasses: 1,
    basis: { kind: "producer", producerId: first.operationId } })] : [];
  expect(granted).toMatchObject({ state: "ready-to-fix" });
  expect(granted.payload).not.toHaveProperty("conditionalPassAuthorizationId");
  expect(await grants()).toEqual(pass);
  if (granted.state !== "ready-to-fix") throw new Error(JSON.stringify(granted));

  await writeFile(join(f.cwd, reviewedPath), "export const value = false;\n");
  const supersedes = { predecessorDispositionSetId: original.dispositionSet.dispositionSetId,
    expectedFixPaths: [reviewedPath, fixedPath] };
  const successor = await propose(true, supersedes);
  const approved = await respond({ supersedes, dispositions: successor, policyRequest });
  expect(approved).toMatchObject({ state: "ready-to-fix", payload: {
    supersession: { status: "published", successorDispositionSetId: successor.dispositionSet.dispositionSetId },
    fixAuthorization: { authorizedFindingIds: repairs.map(({ findingId }) => findingId) },
  } });
  expect(approved.payload).not.toHaveProperty("conditionalPassAuthorizationId");
  await f.git("add", "--", reviewedPath);
  const head = await performScenarioRepair(f, { schemaVersion: 1, source, dispositions: successor, policyRequest },
    f.head, fixedPath, "export const retained = false;\n");
  expect((await f.git("diff", "--name-only", f.head, head)).split("\n")).toEqual([reviewedPath, fixedPath]);
  const saved = await f.dispositions();
  if (saved.status !== "complete") throw new Error(JSON.stringify(saved));
  expect(saved.records).toHaveLength(2);
  const predecessor = saved.records.find(({ value }) => value.dispositionSet.dispositionSetId === original.dispositionSet.dispositionSetId);
  expect(predecessor?.value).toMatchObject({ successorDispositionSetId: successor.dispositionSet.dispositionSetId });
  expect(predecessor?.value).not.toHaveProperty("performance");
  const performed = saved.records.find(({ value }) => value.dispositionSet.dispositionSetId === successor.dispositionSet.dispositionSetId);
  expect(performed?.value).toMatchObject({ performance: { originatingHeadSha: f.head, producedHeadSha: head },
    responsePolicyRequest: policyRequest });
  expect(performed?.value.responsePolicyRequest).not.toHaveProperty("ceilingOverride");
  expect(await grants()).toEqual(pass);
  const read = await prepareRead(f.review, reviewRequest, takesPass ? "complete" : "incremental");
  if (!takesPass) expect(read.reviewerPayload).toMatchObject({ correctionScope: { requiredFindings: repairs.map(({ findingId, path }) => ({
    producerId: first.operationId, findingId, locus: `${path}:1`,
  })) } });
  await attestRead(f.review, read, "errand-wider-fix-read");
}, scenarioTimeout);

async function hideDecision(f: Fixture, key: string) {
  await mkdir(f.hostedBin);
  const preload = join(f.hostedBin, "hide-review-decision.cjs");
  const observed = join(f.hostedBin, "decision-hidden");
  await writeFile(preload, `
const { registerHooks } = require("node:module");
const target = /async function (list(?:Ref|Snapshot)Records)\\(([^)]+)\\) \\{/gu;
async function omitDecision(list, key, observed, context, input) {
  const result = await list(context, input);
  if (input.kind !== "review/decision" || result.result?.status !== "complete") return result;
  const records = result.result.records.filter(record => record.reference.key !== key);
  if (records.length !== result.result.records.length) {
    process.getBuiltinModule("node:fs").writeFileSync(observed, "hidden");
  }
  return { ...result, result: { ...result.result, records } };
}
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    if (!url.endsWith("/dist/cli.js")) return loaded;
    const source = Buffer.from(loaded.source).toString("utf8");
    if (Array.from(source.matchAll(target)).length !== 2) throw new Error("Cannot inject a missing decision at the ref backend");
    return { ...loaded, source: source.replace(target, (_, name, parameters) =>
      "async function " + name + "(...args) { return (" + omitDecision.toString() + ")("
        + name + "Original, " + JSON.stringify(${JSON.stringify(key)}) + ", "
        + JSON.stringify(${JSON.stringify(observed)}) + ", ...args); }\\n"
        + "async function " + name + "Original(" + parameters + ") {") };
  },
});
`);
  return { observed, env: { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${JSON.stringify(preload)}` } };
}

it("closes two disjoint repair reads against their complete pass only while the middle read stands", async () => {
  const { f, first, fixedHead } = await minorRepairs("minor");
  const middle = await prepareRead(f.review, reviewRequest, "incremental");
  await attestRead(f.review, middle, "second-repair-findings", [{
    findingId: "still-wrong", severity: "minor", locus: `${fixedPath}:1`, evidenceUrlOrId: "second-repair-findings",
  }]);
  const citation = `${first.operationId}/minor-default`;
  const { request, dispositions, response } = await approveScenarioFindings(f, middle, identity, [{
    findingId: "still-wrong", verifiedSeverity: "minor", verificationRefs: [citation], disposition: "fix",
  }]);
  expect(response).toMatchObject({ state: "ready-to-fix" });
  expect(dispositions.dispositionSet.findings).toMatchObject([{ findingId: "still-wrong", verificationRefs: [citation] }]);
  const finalHead = await performScenarioRepair(f, request, fixedHead, reviewedPath, "export const value = false;\n");
  await f.git("push", "origin", "HEAD");
  const last = await prepareRead(f.review, reviewRequest, "incremental");
  expect(last.reviewerPayload).toMatchObject({
    correctionScope: { basisHeadSha: first.target.headSha, predecessorProducerId: middle.operationId,
      requiredFindings: [{ producerId: middle.operationId, findingId: "still-wrong", locus: `${fixedPath}:1` }] },
    readInput: { commits: [fixedHead, finalHead], conflictedPaths: [] },
  });
  expect(await f.git("diff", "--name-only", ...last.reviewerPayload.readInput!.trees)).toBe(reviewedPath);
  await attestRead(f.review, last, "second-repair-checked");
  await checkAsks(f, finalHead, { blockers: [], comparison: { kind: "carries" } }, false);

  const decisions = await f.decisions();
  if (decisions.status !== "complete") throw new Error("Expected complete review decisions");
  const middleConfirmation = decisions.records.find(({ value }) => value.choice.kind === "local-result-confirmed"
    && value.subject.headSha === fixedHead);
  const key = middleConfirmation?.reference.key;
  if (typeof key !== "string") throw new Error("Expected the middle read's exact confirmation key");
  const hidden = await hideDecision(f, key);
  await checkAsks(f, finalHead, { blockers: expect.arrayContaining([
    expect.objectContaining({ kind: "code-read-owed" }),
  ]), comparison: { kind: "difference" } }, true, hidden.env);
  expect(await readFile(hidden.observed, "utf8")).toBe("hidden");
  await checkAsks(f, finalHead, { blockers: [], comparison: { kind: "carries" } }, false);
}, 600_000);

it("carries an approved code repair once base already holds its edit", async () => {
  const f = await errand();
  const first = await prepareRead(f.review, { ...reviewRequest,
    policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  await attestRead(f.review, first, "base-carries-repair", fixedPath);
  // a minor finding leaves the pass's bar met, so only the fix's own read is in question
  const { request } = await approveScenarioFindings(f, first, identity, [{ findingId: "fix-value", verifiedSeverity: "minor",
    verificationRefs: [fixedPath], disposition: "fix" }]);
  const fixedHead = await performScenarioRepair(f, request, f.head, "repair.ts", "export const defaultValue = false;\n");
  await f.git("push", "origin", "HEAD");
  await checkAsks(f, fixedHead, { blockers: expect.arrayContaining([
    expect.objectContaining({ kind: "code-fix-read-owed" }),
  ]) }, true);
  await f.git("switch", "--detach", f.base);
  await f.git("cherry-pick", fixedHead);
  await f.git("push", "origin", "HEAD:main");
  await f.git("switch", f.branch);
  await checkAct(f, "push", fixedHead, { state: "act-ready", nextAction: "push", closure: { blockers: [], comparison: { kind: "carries" },
    creditedLook: { producerId: first.operationId, headSha: f.head } } });
  // the base edited the same path, which the merge command merges in before it lands anything
  await checkAct(f, "merge", fixedHead, { state: "merge-not-ready", nextAction: "reconcile-base", reason: "base-reconcile-required" });
  expect(readResult(await merge(f, await approval(f, fixedHead)), 0)).toMatchObject({ state: "reconcile-base", nextAction: "reconcile-base" });
  expect(await f.host.merges()).toEqual([]);
}, scenarioTimeout);

it("prints the base merge that two merge bases put before the owed read of a fix, then asks for that read", async () => {
  const { f, fixedHead } = await minorRepairs();
  const tip = await createCrisscross(f.git, f.base, fixedHead);
  await f.git("push", "origin", "HEAD", `${tip}:refs/heads/main`);
  const head = await f.git("rev-parse", "HEAD");
  const owed = await checkAct(f, "merge", head, { state: "merge-not-ready", nextAction: "reconcile-base", baseTipSha: tip,
    closure: { comparison: { kind: "could-not-run", reason: "ambiguous-merge-base" },
      blockers: [{ kind: "code-fix-read-owed" }, { kind: "code-comparison-unavailable" }] } });

  const { mergeMethod } = await approval(f, head);
  const merged = readResult(await f.cli(owed.continuation.argv.slice(1), suppliedInput(owed.continuation, { "request.mergeMethod": mergeMethod })), 0);
  expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged", expectedBase: tip, expectedHead: head });
  await f.git("push", "origin", "HEAD");
  await checkAct(f, "merge", merged.actualHead, { state: "closure-open", nextAction: "finish-review",
    closure: { blockers: [{ kind: "code-fix-read-owed", laterRead: { kind: "local" } }, { kind: "code-read-owed" }] } });
}, scenarioTimeout);

it("approves a full Errand fix without a verification scope", async () => {
  const f = await errand();
  const look = await prepareRead(f.review, { ...reviewRequest,
    policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  await attestRead(f.review, look, "errand-finding", fixedPath);
  const review: typeof f.review = async (args, input) => {
    if (args[0] === "respond" && input !== null && typeof input === "object" && "proposal" in input) {
      const scoped = { ...input, proposal: { ...input.proposal as object, proposedVerification: "focused" } };
      expect(readResult(await f.review(args, scoped), 1).error).toMatchObject({ code: "invalid-input",
        message: expect.stringMatching(/proposedVerification.*focused.*remove.*retry/iu) });
    }
    return f.review(args, input);
  };
  const { dispositions, response } = await approveScenarioFinding({ cwd: f.cwd, review }, look, fixedPath, identity, "fix");
  expect(dispositions.dispositionSet).not.toHaveProperty("proposedVerification");
  expect(response).toMatchObject({ state: "ready-to-fix" });
  expect(response.payload.dispositionReportText).not.toContain("verification");
  expect(response.payload.fixAuthorization).not.toHaveProperty("approvedVerification");
}, scenarioTimeout);


it("rejects check evidence for another tree and accepts the check over the approved fix range", async () => {
  const f = await errand();
  const look = await prepareRead(f.review, { ...reviewRequest,
    policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  await attestRead(f.review, look, "errand-finding", fixedPath);
  const { request, dispositions } = await approveScenarioFinding(f, look, fixedPath, identity, "fix");
  const retryCheck = ["check", "new-head", "--from", f.head, "--json"];
  const settle = (settledFixTarget: unknown) => f.review(["respond"], withReviewReport({ ...request, settledFixTarget }));
  const unperformed = readResult(await settle(look.target), 0);
  expect(unperformed).toMatchObject({ state: "fix-not-performed", nextAction: "complete-verified-fix", payload: {
    dispositionSetId: dispositions.dispositionSet.dispositionSetId,
    interactionText: expect.stringContaining(`arc ${retryCheck.join(" ")}`),
  } });
  expect(unperformed.payload).not.toHaveProperty("approvedVerification");
  const earlier = readResult(await f.cli(["check", "increment", "--json"]), 0);
  const fixedHead = await fixErrand(f);
  await f.git("push", "origin", `${f.head}:main`);
  const perform = (checkResult: unknown) => f.review(["respond"], withReviewReport({ ...request, verifiedFix: { checkResult } }));
  const interrupted = readResult(await f.review(["respond"], withReviewReport(request)), 0);
  expect(interrupted).toMatchObject({ state: "stale-target", payload: {
    attemptedTarget: { headSha: f.head }, currentTarget: { headSha: fixedHead, diffBaseSha: f.head },
    detail: expect.stringContaining(`arc ${retryCheck.join(" ")}`),
  } });
  expect(interrupted.payload.detail).not.toContain("verification scope");
  const refused = readResult(await perform(earlier), 1);
  expect(refused.error).toMatchObject({ code: "invalid-input",
    message: expect.stringContaining(`arc ${retryCheck.join(" ")}`) });
  expect(refused.error.message).toContain(earlier.result.tree);
  const narrowed = readResult(await f.cli(["check", "new-head", "--from", fixedHead, "--json"]), 0);
  expect(readResult(await perform(narrowed), 1).error.message)
    .toContain(`The new-head check started at ${fixedHead}, but the approval names ${f.head}.`);
  const checked = readResult(await f.cli(retryCheck), 0);
  expect(readResult(await perform(checked), 0)).toMatchObject({ state: "errand-advanced" });
  expect(await f.dispositions()).toMatchObject({ status: "complete", records: [{ value: { performance: {
    dispositionSetId: dispositions.dispositionSet.dispositionSetId, originatingHeadSha: f.head, producedHeadSha: fixedHead,
    fixResponse: { newTarget: { diffBaseSha: look.target.diffBaseSha },
      fixConsumption: { verificationRefs: [`arc-check:new-head:${checked.result.tree}`] } },
  } } }] });
  expect(readResult(await perform(earlier), 1).error.message).toContain(earlier.result.tree);
  const differentRequest = readResult(await f.cli(["check", "segment", "--json"]), 0);
  expect(differentRequest.result.tree).toBe(checked.result.tree);
  const wrongForm = readResult(await perform(differentRequest), 1).error.message;
  expect(wrongForm).toContain("The check result came from segment.");
  expect(wrongForm).toContain(`arc ${retryCheck.join(" ")}`);
  expect(readResult(await perform(checked), 0)).toMatchObject({ state: "errand-current" });
  expect(readResult(await settle(interrupted.payload.currentTarget), 0)).toMatchObject({ state: "already-settled" });
}, scenarioTimeout);

it.each(["missing", "failed", "named", "forecast", "unselected"] as const)(
  "recovers a verified Errand fix with %s check evidence", async kind => {
    const script = "process.exit(Number(require('node:fs').readFileSync('retained.ts', 'utf8').includes('true')))";
    const f = await errand(true, undefined, { repaired: { command: [process.execPath, "-e", script], gate: "commit" } });
    const look = await prepareRead(f.review, { ...reviewRequest,
      policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
    await attestRead(f.review, look, "errand-finding", fixedPath);
    const { request } = await approveScenarioFinding(f, look, fixedPath, identity, "fix");
    if (kind === "failed") {
      await writeFile(join(f.cwd, fixedPath), "export const retained = true; // repair started\n");
      await f.git("commit", "-am", "Leave the repair unfinished");
    }
    const retryCheck = ["check", "new-head", "--from", f.head, "--json"];
    const named = ["check", "run", "repaired", "--json"];
    if (kind !== "failed") await fixErrand(f);
    const checkArgs = { missing: [], failed: retryCheck, named, forecast: [...retryCheck, "--dry-run"],
      unselected: ["check", "increment", "--json"] };
    const checkResult = kind === "missing" ? undefined : readResult(await f.cli(checkArgs[kind]), kind === "failed" ? 1 : 0);
    const perform = (result: unknown) => f.review(["respond"], withReviewReport({
      ...request, verifiedFix: { checkResult: result },
    }));
    const expected = { missing: "no check result", failed: "repaired: failed", named: "came from run",
      forecast: "dry-run mode", unselected: "selected no checks" };
    const refused = readResult(await perform(checkResult), 1);
    expect(refused.error).toMatchObject({ code: "invalid-input", message: expect.stringContaining(expected[kind]) });
    expect(refused.error.message).toContain(`arc ${retryCheck.join(" ")}`);
    expect(await f.dispositions()).toMatchObject({ status: "complete", records: [{ value: expect.not.objectContaining({
      performance: expect.anything(),
    }) }] });
    if (kind === "failed") await fixErrand(f);
    const passing = readResult(await f.cli(retryCheck), 0);
    expect(passing.result.checks).toMatchObject([{ id: "repaired", outcome: kind === "named" ? "reused" : "passed" }]);
    expect(readResult(await perform(passing), 0)).toMatchObject({ state: "errand-advanced" });
  }, scenarioTimeout,
);

it("records the fix using the increment result for the tree formed by its fixer", async () => {
  const fixer = [process.execPath, "-e",
    "const fs = require('node:fs'); const path = 'retained.ts'; fs.writeFileSync(path, fs.readFileSync(path, 'utf8').trimEnd() + '\\n');"];
  const f = await errand(true, undefined, { format: { command: fixer, gate: "commit", fixes: true, inputs: [fixedPath] } });
  const look = await prepareRead(f.review, { ...reviewRequest,
    policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  await attestRead(f.review, look, "errand-finding", fixedPath);
  const { request } = await approveScenarioFinding(f, look, fixedPath, identity, "fix");
  await writeFile(join(f.cwd, fixedPath), "export const retained = false;   \n");
  const result = readResult(await f.cli(["check", "increment", "--json"]), 0);
  expect(result.result.checks).toMatchObject([{ id: "format", outcome: "passed", rewritten: [fixedPath] }]);
  await f.git("commit", "-am", "Commit the checked repair");
  const tree = await f.git("rev-parse", "HEAD^{tree}");
  expect(result.result.tree).toBe(tree);
  const response = await f.review(["respond"], withReviewReport({ ...request, verifiedFix: { checkResult: result } }));
  expect(readResult(response, 0)).toMatchObject({ state: "errand-advanced" });
  expect(await f.dispositions()).toMatchObject({ status: "complete", records: [{ value: { performance: {
    fixResponse: { fixConsumption: { verificationRefs: [`arc-check:increment:${tree}`] } },
  } } }] });
}, scenarioTimeout);

async function fixErrand(f: Fixture) {
  await writeFile(join(f.cwd, fixedPath), "export const retained = false;\n");
  await f.git("commit", "-am", "Apply the verified fix");
  return f.git("rev-parse", "HEAD");
}

it.each([false, true])("carries an Errand's accepted fix through a base advance (delete accepted content: %s)", async remove => {
  const f = await errand();
  await checkReady(f, await approval(f));
  const look = await prepareRead(f.review, { ...reviewRequest, policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  await attestRead(f.review, look, "errand-finding", fixedPath);
  const fix = await approveScenarioFix(f, look, fixedPath, identity);
  const stop = await stopWithFix(f.review, fix.term);
  expect(stop.startingPoint).toEqual({ diffBaseSha: f.base, headSha: f.head });
  const fixedHead = await fixErrand(f);
  expect(readResult(await fix.perform(), 0)).toMatchObject({ state: "errand-advanced" });
  expect(await f.dispositions()).toMatchObject({ status: "complete", records: [{ value: {
    performance: { dispositionSetId: fix.term.dispositionSetId, producedHeadSha: fixedHead },
  } }] });
  await f.git("push", "origin", "HEAD");
  const approved = await approval(f, fixedHead);
  const before = await records(f);
  expect(before.decisions).toMatchObject({ status: "complete", records: expect.arrayContaining([
    expect.objectContaining({ reference: stop.reference, value: stop.decision }),
  ]) });
  await f.git("push", "origin", `${f.adopted}:main`);
  const advanced = await moveReviewBase(f, f.adopted);
  await checkReady(f, approved, { blockers: [], comparison: { kind: "carries" },
    acceptedStop: { kind: "holds", decisionKey: stop.reference.key,
      risk: { outcome: "accepted-risk", reason: stopReason } } });
  expect(await records(f)).toEqual(before);
  if (!remove) {
    await finishMerge(f, approved, { acceptedRisk: { outcome: "accepted-risk", reason: stopReason } });
    return;
  }
  await moveReviewBase(f, advanced, reviewedPath);
  const closure = { comparison: { kind: "difference", startingHeadSha: fixedHead, currentHeadSha: fixedHead },
    acceptedStop: { kind: "ended", decisionKey: stop.reference.key },
    blockers: expect.arrayContaining([
      expect.objectContaining({ kind: "code-read-owed", headSha: fixedHead, remedy: expect.stringContaining("arc review local prepare") }),
    ]) };
  await checkAsks(f, fixedHead, closure, true);
  await checkMergeBlocked(f, approved, closure);
  expect(await records(f)).toEqual(before);
}, scenarioTimeout);

async function chooseErrandPass(f: Fixture) {
  const target = { repository, pullRequest, headSha: f.head };
  const chosen = readResult(await f.cli(["review", "status", "--target",
    JSON.stringify({ repository, headRef: branch, headSha: f.head }), "--additional-pass",
    JSON.stringify({ target, lane: "standard", precedingProducerId: f.prior.attemptId, completedPasses: 1, nextPass: 2 }), "--json",
  ]), 0);
  expect(chosen, JSON.stringify(chosen)).toMatchObject({ routedObligation: { state: "review-required" } });
  const decisions = await f.decisions();
  if (decisions.status !== "complete") throw new Error(JSON.stringify(decisions));
  const hold = decisions.records.find(entry => entry.value.choice.kind === "held-additional-pass");
  expect(hold).toBeDefined();
  return hold?.reference.key;
}

it("keeps the Errand's complete pass held after a fix and releases it once at the current head", async () => {
  const f = await errand();
  await checkReady(f, await approval(f));
  const key = await chooseErrandPass(f);
  const fixedHead = await fixErrand(f);
  expect(fixedHead).not.toBe(f.head);
  await f.git("push", "origin", "HEAD");
  const approved = await approval(f, fixedHead);
  const before = await records(f);
  const closure = { blockers: expect.arrayContaining([expect.objectContaining({
    kind: "additional-pass-owed", headSha: fixedHead, decisionKey: key, remedy: expect.stringContaining("arc review local prepare"),
  })]) };
  await checkAsks(f, fixedHead, closure, "held");
  await checkMergeBlocked(f, approved, closure);
  expect(await records(f)).toEqual(before);
  const target = { repository, pullRequest, headSha: f.head };
  const stale = readResult(await f.review(["resolve"], { schemaVersion: 1, errandAct: "merge", lane: "standard", target,
    standardReview, completedPasses: 1, attempts: [], additionalPassAuthorization: {
      target, lane: "standard", precedingProducerId: f.prior.attemptId, completedPasses: 1, nextPass: 2, decisionKey: key,
    },
  }), 0);
  expect(stale).toMatchObject({ state: "stale-target", continuation: { argv: ["arc", "review", "resolve", "-"] } });
  const current = readResult(await f.review(stale.continuation.argv.slice(2, -1), stale.continuation.stdin), 0);
  expect(current).toMatchObject({ state: "closure-open", continuation: { argv: ["arc", "review", "local", "prepare", "-"] } });
  const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: f.base, headSha: fixedHead } }), 0);
  const complete = await prepareRead(f.review, { ...reviewRequest, ...current.continuation.stdin,
    launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] },
  }, "complete");
  expect(current.continuation.stdin).toMatchObject({ policyJudgment: { additionalPassAuthorization: {
    headSha: fixedHead, decisionKey: key, basis: { kind: "producer", producerId: f.prior.attemptId },
  } } });
  expect(complete.target.headSha).toBe(fixedHead);
  expect((await f.launches()).at(-1)?.value.codeRead).toMatchObject({ heldPass: key });
  await attestRead(f.review, complete, "errand-held-pass");
  expect(await f.point()).toEqual({ kind: "read", startingPoint: { diffBaseSha: f.base, headSha: fixedHead } });
  const released = await records(f);
  await checkAsks(f, fixedHead, { blockers: [] }, false);
  await checkAsks(f, fixedHead, { blockers: [] }, false);
  expect(await records(f)).toEqual(released);
  await finishMerge(f, approved);
}, scenarioTimeout);

async function sizeHead(f: Fixture) {
  return readResult(await f.review(["changeset", "resolve"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main", diffBaseSha: f.base, headSha: f.head },
  }), 0);
}

it("counts the base's landings on the change's paths at each Errand look after the first, a fix round included", async () => {
  const f = await errand(false);
  const look = async (runId: string, finding?: string) => {
    const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
      target: { kind: "change-set", baseRef: "main", diffBaseSha: f.base, headSha: await f.git("rev-parse", "HEAD") } }), 0);
    const prepared = await prepareRead(f.review, { ...reviewRequest,
      launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] } }, "complete");
    await attestRead(f.review, prepared, runId, finding);
    return { prepared, counted: prepared.baseMergesBetweenFixRounds };
  };
  const commit = async (version: number) => {
    await writeFile(join(f.cwd, fixedPath), `export const retained = ${version};\n`);
    await writeFile(join(f.cwd, reviewedPath), `export const reviewed = ${version};\n`);
    await f.git("commit", "-am", "Change the contribution");
  };
  const first = await look("errand-round-finding", fixedPath);
  expect(first.counted).toMatchObject({ producer: "arc review local prepare", status: "not-applicable" });
  const fix = await approveScenarioFix(f, first.prepared, fixedPath, identity);
  await fixErrand(f);
  expect(readResult(await fix.perform(), 0)).toMatchObject({ state: "errand-advanced" });
  const unmoved = await look("errand-round-unmoved");
  expect(unmoved.counted).toMatchObject({ status: "observed", value: 0, merges: [],
    launches: { previous: first.counted?.launches.current } });
  await commit(2);
  const [one] = await landOnBase(f, [reviewedPath]);
  expect((await look("errand-round-one")).counted).toMatchObject({ status: "observed", value: 1, merges: [one] });
  await commit(3);
  const [overlapping, , again] = await landOnBase(f, [fixedPath, "docs/notes.md", reviewedPath]);
  expect((await look("errand-round-two")).counted).toMatchObject({ status: "observed", value: 2, merges: [again, overlapping] });
}, scenarioTimeout);

async function promotedArtifacts(f: Fixture, name: string) {
  const meta = await readStoreRecord(f.cwd, identity, recordReferences["work-item/meta"](f.owner));
  const { reference: { owner } } = meta;
  expect(meta.fields).toMatchObject({ nextAction: expect.stringContaining("fix-value") });
  await seedStore(f.cwd, identity, [
    { reference: meta.reference, expected: meta.version, placement: { kind: "active" }, links: meta.links,
      content: writeMetaTaskList(writeMetaDesign(meta.content, [`spec-${name}.md`]), `tasks-${name}.md`) },
    { reference: recordReferences["work-item/spec"](owner), content: "# Design\n\nKeep the separate contribution.\n" },
    { reference: recordReferences["work-item/task-list"](owner), content: "# Task List\n\n## Success Criteria\n\n- [x] Keep the separate contribution.\n" },
  ]);
}

it("asks what to do with an unperformed approved fix before promoting the Errand", async () => {
  const f = await errand(false);
  const sizing = await sizeHead(f);
  const prepared = await prepareRead(f.review, { ...reviewRequest,
    launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] },
  }, "complete");
  await attestRead(f.review, prepared, "errand-before-promotion", reviewedPath);
  await approveScenarioFix(f, prepared, reviewedPath, identity);
  await f.host.close();
  expect((await f.cli(["store", "remote", "origin", "off"])).exitCode).toBe(0);
  const args = ["errand", "promote", slug, "--name", "promoted-unit", "--floor", "scale", "--class", "Light", "--json"];
  // the anchored shell returns stderr merged into its output, so a slow checkout's projection notice can lead it
  const promote = async (...flags: string[]) => {
    const result = await runArcAnchored([...args, ...flags], f.cwd, { timeout: 50_000, env: f.host.env });
    return { ...result, stdout: result.stdout.split("\n").filter(line => !line.startsWith("projection: ")).join("\n") };
  };

  const refused = readResult(await promote(), 1);
  expect(refused).toMatchObject({ outcome: "refused", outstandingFixes: [
    { id: "fix-value", title: "Correct the default", location: `${reviewedPath}:1`, read: { kind: "code", producerId: prepared.operationId } },
  ], recommendedPromptText: expect.stringMatching(/--keep-fixes <ids>.*--withdraw-fixes <ids>/su) });
  const invalid = readResult(await promote("--keep-fixes", '["fix-value"]', "--withdraw-fixes", '["fix-value"]'), 1);
  expect(invalid.outstandingFixes).toEqual(refused.outstandingFixes);
  expect(await f.git("branch", "--show-current")).toBe(branch);
  expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
  expect(readResult(await promote("--keep-fixes", '["fix-value"]', "--withdraw-fixes", "[]"), 0))
    .toMatchObject({ outcome: "applied", keptFixes: ["fix-value"], withdrawnFixes: [] });
  expect(await f.git("branch", "--show-current")).toBe("feat/promoted-unit");
  expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
  expect(readResult(await promote(), 0)).toMatchObject({ outcome: "idempotent", keptFixes: ["fix-value"], withdrawnFixes: [] });

  await promotedArtifacts(f, "promoted-unit");
  await f.git("push", "origin", `${f.base}:refs/heads/feat/promoted-unit`);
  const status = () => f.cli(["review", "status", "--target",
    JSON.stringify({ repository, headRef: "feat/promoted-unit", headSha: f.head }), "--json"]);
  const beforeFirstLook = readResult(await status(), 0);
  expect(beforeFirstLook, JSON.stringify(beforeFirstLook)).toMatchObject({ target: { headSha: f.head }, localReadRequired: true,
    routedObligation: { state: "review-required" } });
  const first = await prepareRead(f.review, { ...reviewRequest,
    launch: { schemaVersion: 1, ...launchSizing(await sizeHead(f)), purpose: "criteria-walk",
      marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "retained.ts", deviation: null }] },
  }, "complete");
  const launches = await f.launches();
  expect(launches.map(record => record.value)).toEqual(expect.arrayContaining([
    expect.objectContaining({ binding: { kind: "errand", headSha: f.head } }),
    expect.objectContaining({ binding: { kind: "singleton", singleton: { workUnit: "promoted-unit", uid: expect.any(String), headSha: f.head } },
      codeRead: expect.objectContaining({ kind: "local", logicalPass: 1 }), criteriaRead: expect.any(Object) }),
  ]));
  await attestRead(f.review, first, "unit-first-review");
  expect(readResult(await status(), 0)).toMatchObject({ state: "blocked",
    routedObligation: { detail: expect.stringContaining("Run the criteria read") } });
}, scenarioTimeout);

it("records a late local result against the promoted Errand's original request", async () => {
  const f = await errand(false);
  const pending = await prepareRead(f.review, { ...reviewRequest,
    launch: { schemaVersion: 1, ...launchSizing(await sizeHead(f)), purpose: "follow-up", marks: [] },
  }, "complete");
  await f.host.close();
  expect((await f.cli(["store", "remote", "origin", "off"])).exitCode).toBe(0);
  const promote = await runArcAnchored(["errand", "promote", slug, "--name", "promoted-unit", "--floor", "scale", "--json"], f.cwd,
    { timeout: 50_000, env: f.host.env });
  expect(readResult(promote, 0)).toMatchObject({ outcome: "applied" });
  await attestRead(f.review, pending, "late-errand-result");
  expect(await f.outcome(pending.operationId)).toMatchObject({ value: {
    target: { headSha: f.head }, lineage: { vehicleKind: "errand" }, outcome: "clean",
  } });
  expect(await f.point()).toEqual({ kind: "read", startingPoint: null });
}, scenarioTimeout);
