/** a full Errand lands end to end under each review source setting, every step run from its results */
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { namedCommand, type Printed } from "../helpers/landing-driver.js";
import { commitsErrandFix, errandPath, errandRoutingFacts, fullErrand, type ErrandFixture, type ErrandSession, type LaneProgress }
  from "../helpers/landing-errand.js";
import { follow, suppliedValues, type ReadScript } from "../helpers/landing-reads.js";
import { makeGitExec } from "../helpers/integration.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { createReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { timeLimit } from "../helpers/time-limit.js";

// the cells took 4 to 19 s on Linux runners; hosted Windows runs these about six times slower, and the limit still
// leaves room beyond that
const testTimeout = timeLimit("derived332526ms");

/** the read's values, where the evaluator returns each local result in turn and the launch takes no criteria */
function reads(f: ErrandFixture, d: ErrandSession, local: ("clean" | "findings")[],
  judgment: Partial<Pick<ReadScript, "localCodeReaderUnavailable" | "severity" | "takesPassPastCeiling">> = {}) {
  return suppliedValues(d, { ...judgment, local, path: errandPath, routingFacts: errandRoutingFacts,
    launch: () => d.launch([], { purpose: "follow-up" }) });
}

/** the progress the lane's concluded local reads leave, each a logical pass, for the act requests that follow them */
function progressAfter(values: ReturnType<typeof reads>): LaneProgress {
  const last = values.reads.at(-1);
  return { completedPasses: values.reads.length, attempts: last === undefined ? [] : [{ sourceId: "delegated-agent", outcome: last.outcome,
    reviewOperationId: last.operationId }] };
}

/** an Errand records no criteria read and its review terms name none */
async function expectNoCriteria(f: ErrandFixture, terms: Printed) {
  expect(terms.reviewTerms, JSON.stringify(terms)).toMatchObject({ reads: { criteria: false } });
  for (const launch of await f.launches()) {
    expect(launch.binding.kind).toBe("errand");
    expect(Object.keys(launch)).not.toEqual(expect.arrayContaining(["criteria"]));
    expect(launch).not.toHaveProperty("criteriaRead");
  }
  expect(await f.criteriaPasses()).toEqual([]);
}

/** approve the merge the merge ask names, and read the head the host merged */
async function mergeAt(f: ErrandFixture, d: ErrandSession, ask: Printed, values: ReturnType<typeof reads>) {
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "request-approval" });
  expect(await d.next(ask, await values(ask))).toMatchObject({ state: "merged" });
  return f.mergedHead();
}

const preparedReads = (d: ErrandSession) => d.steps.filter(step => step.command === "review local prepare").length;

it("lands a clean full Errand with two asks, its change gate and its merge, and no criteria read", async () => {
  const f = await fullErrand();
  const d = f.session();
  const headSha = await d.approveChange("fix: land the fix");
  const values = reads(f, d, ["clean"]);
  expect(await follow(d, await d.lane(), { values })).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  const progress = progressAfter(values);
  // the change gate released publication, so the push opens the pull request with no ask of its own
  expect(await follow(d, await d.act("push", progress), { values })).toMatchObject({ state: "pass-complete", nextAction: "none" });
  const ask = await d.act("merge", progress);
  expect(await mergeAt(f, d, ask, values)).toBe(headSha);

  expect(d.gate).toEqual([{ kind: "change-gate" }]);
  expect(d.asks).toEqual([{ kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(d.entries()).toEqual(["review resolve", "review changeset resolve", "review resolve", "review resolve"]);
  expect(preparedReads(d)).toBe(1);
  await expectNoCriteria(f, ask);
}, testTimeout);

it("requests the pass past the ceiling that the Owner takes in the printed reply at the fix's head, with no grant to carry", async () => {
  const f = await fullErrand({ sources: ["codex-pr"], ceiling: 1 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = reads(f, d, [], { takesPassPastCeiling: true });
  const opened = await follow(d, await d.act("push"), { values, before: async result => result.state === "open" ? "stop" : undefined });
  const commit = commitsErrandFix(f, d);
  let answered = 0;
  const verdict = await follow(d, opened, { values, before: async (result) => {
    if (result.state === "requested") await f.reviewer.deliver(await f.head(), (answered += 1) === 1 ? errandPath : undefined);
    if (result.state === "awaiting-approval") {
      expect(result.continuation, JSON.stringify(result)).toMatchObject({ stdin: { reply: { policyRequest: { completedPasses: 1,
        standardReview: { retrigger: "full-final" }, attempts: [{ sourceId: "codex-pr", outcome: "findings" }] } } } });
      expect(result.continuation?.supply).toContainEqual(expect.objectContaining({ path: ["reply", "policyRequest", "ceilingOverride"] }));
    }
    // the recorded fix names its own request at the head the session pushes
    if (result.state === "errand-advanced") {
      expect(result.continuation, JSON.stringify(result)).toMatchObject({ stdin: { provider: "codex-pr", coverage: "complete" } });
      expect(result.continuation?.stdin).not.toHaveProperty("ceilingOverride");
      await d.push(f.branch);
    }
    return commit(result);
  } });
  expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  expect(d.asks.map(entry => entry.kind)).toEqual(["disposition"]);
  expect(await f.reviewer.requests()).toBe(2);
}, testTimeout);

it("reads an Errand's approved fix with its local source, asking only the one disposition between the gate and the merge",
  async () => {
    const f = await fullErrand();
    const d = f.session();
    const first = await d.approveChange("fix: land the fix");
    const values = reads(f, d, ["findings", "clean"]);
    const read = await follow(d, await d.lane(), { values, before: commitsErrandFix(f, d) });
    expect(read).toMatchObject({ state: "advisory-complete", nextAction: "none" });
    const fixHead = await f.head();
    expect(fixHead).not.toBe(first);
    // the fix's read is the local source's read of the fix alone, named by the recorded fix
    expect(d.arms).toContain("review respond errand-advanced / continue-review");
    const [, fixRead] = (await f.launches()).filter(launch => launch.codeRead?.kind === "local");
    expect(fixRead).toMatchObject({ binding: { headSha: fixHead }, codeRead: { kind: "local", orderedRead: {
      input: expect.objectContaining({ commits: [first, fixHead] }), startingPoint: { headSha: first } } } });

    const progress = progressAfter(values);
    const settled = await follow(d, await d.act("push", progress), { values });
    expect(settled, JSON.stringify(d.arms)).toMatchObject({ state: "pass-complete", nextAction: "none" });
    const ask = await d.act("merge", progress);
    expect(await mergeAt(f, d, ask, values)).toBe(fixHead);

    expect(d.gate).toEqual([{ kind: "change-gate" }]);
    expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", "merge"]);
    expect(d.stops()).toEqual(["commit", "commit", "push"]);
    expect(preparedReads(d)).toBe(2);
    await expectNoCriteria(f, ask);
  }, testTimeout);

it("gives an Errand whose only source cannot run an accepted stop at zero passes, the only way past its review", async () => {
  const f = await fullErrand();
  const d = f.session();
  const headSha = await d.approveChange("fix: land the fix");
  const values = reads(f, d, []);
  const unavailable = { localCodeReaderUnavailable: true };
  const owed = await d.act("push", undefined, unavailable);
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
    closure: { blockers: [{ kind: "code-read-owed", laterRead: { kind: "accepted-stop" } }] } });
  const launchId = randomUUID();
  const { store, projectId } = createReviewCompositionContext({ cwd: f.cwd, exec: makeGitExec(f.cwd), workItem: f.owner });
  // an earlier dispatch wrote its launch and stopped before creating a pending attempt
  await createReviewLaunch(store, f.owner, { schemaVersion: 1, id: launchId, repositoryId: await projectId(),
    recordedAt: new Date().toISOString(), binding: { kind: "errand", headSha },
    codeRead: { kind: "local", logicalPass: 1, requestId: canonicalDigest({ launchId }), retryGeneration: 0,
      baseTipSha: await f.git("rev-parse", "origin/main"), orderedRead: null },
  }, []);
  // the refused act names the stop's offer; the Owner accepts it there, with no pass spent
  const offer = await d.next(owed) ?? {};
  expect(offer, JSON.stringify(offer)).toMatchObject({ state: "offered", nextAction: "obtain-owner-acceptance",
    payload: { offer: { passCount: 0, fixes: [] } } });
  expect(await d.next(offer, await values(offer))).toMatchObject({ state: "owner-accepted", nextAction: "none" });
  const settled = await follow(d, await d.again(owed) ?? {}, { values });
  expect(settled, JSON.stringify(d.arms)).toMatchObject({ state: "owner-accepted", nextAction: "none" });
  const ask = await d.act("merge");
  expect(ask, JSON.stringify(ask)).toMatchObject({ closure: {
    acceptedStop: { kind: "holds" }, blockers: [], retired: [{ launchId, headSha }],
  } });
  expect(await mergeAt(f, d, ask, values)).toBe(headSha);

  expect(d.gate).toEqual([{ kind: "change-gate" }]);
  expect(d.asks.map(entry => entry.kind)).toEqual(["accepted-stop", "merge"]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(preparedReads(d)).toBe(0);
  expect(d.entries()).toEqual(["review resolve", "review resolve"]);
  await expectNoCriteria(f, ask);
}, testTimeout);

/** the pull-request reviewer answers each request the session makes: with a finding first, then clean at the fix */
function reviewerAnswers(f: ErrandFixture, findings: string[]) {
  return async (result: Printed): Promise<undefined> => {
    if (result.state === "requested") {
      const answered = await f.reviewer.requests();
      await f.reviewer.deliver(await f.head(), findings[answered - 1]);
    }
    return undefined;
  };
}

it.each([
  ["hosted sources only", ["codex-pr"], {}],
  ["a local source that cannot run beside a hosted one", ["delegated-agent", "codex-pr"], { localCodeReaderUnavailable: true }],
] as const)("reads an Errand's approved fix with a complete hosted pass where it has %s", async (_setting, sources, reader) => {
  const f = await fullErrand({ sources });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = reads(f, d, [], reader);
  const opened = await follow(d, await d.act("push", undefined, reader), { values,
    before: async result => result.state === "open" ? "stop" : undefined });
  const resolved = await d.next(opened) ?? {};
  // the request carries the Errand's vehicle and a launch with no criteria, so its findings have a response
  expect(resolved, JSON.stringify(resolved)).toMatchObject({ state: "ready", nextAction: "hosted-request", continuation: {
    argv: ["arc", "review", "hosted", "request", "-"], stdin: { vehicle: { kind: "errand" }, launch: { purpose: "follow-up", marks: [] } } } });
  const act = async (result: Printed) => {
    await reviewerAnswers(f, [errandPath])(result);
    if (result.state === "awaiting-approval") {
      expect(result.payload, JSON.stringify(result)).toMatchObject({ provisionalPassAssessment: { fixReader: { kind: "hosted" } } });
    }
    // the recorded fix names its own request, and the session pushes the fix so the pull request's head is the one it names
    if (result.state === "errand-advanced") await d.push(f.branch);
    return commitsErrandFix(f, d)(result);
  };
  const verdict = await follow(d, resolved, { values, before: act });
  expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  // the fix's read is the second complete hosted pass, at the pushed fix head
  const fixHead = await f.head();
  expect(verdict).toMatchObject({ handle: { requestedCoverage: "complete", target: { headSha: fixHead },
    admission: { logicalPass: 2 } } });
  const { attempt, handle } = verdict as unknown as { attempt: LaneProgress["attempts"][number];
    handle: { admission: { logicalPass: number } } };
  const ask = await d.act("merge", { completedPasses: handle.admission.logicalPass, attempts: [attempt] }, reader);
  expect(await mergeAt(f, d, ask, values)).toBe(fixHead);

  expect(d.gate).toEqual([{ kind: "change-gate" }]);
  expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", "merge"]);
  expect(d.stops()).toEqual(["commit", "push", "commit", "push"]);
  expect([preparedReads(d), await f.reviewer.requests()]).toEqual([0, 2]);
  expect(d.entries()).toEqual(["review resolve", "review resolve"]);
  await expectNoCriteria(f, ask);
}, testTimeout);

/** the Owner takes another complete pass at the merge ask, which the status at the open pull request records */
async function takeAnotherPass(f: ErrandFixture, d: ErrandSession, ask: Printed, completedPasses: number) {
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "request-approval" });
  // the Owner answers the merge ask with another complete pass, so the session records the ask beside its decision
  d.asks.push({ kind: "merge", headSha: ask.headSha as string });
  const producerId = (ask.closure as { creditedLook: { producerId: string } }).creditedLook.producerId;
  const target = { repository: "owner/repo", pullRequest: 42, headSha: await f.head() };
  const chosen = await d.enter(["review", "status", "--target", JSON.stringify({ repository: "owner/repo", headRef: f.branch,
    headSha: target.headSha }), "--additional-pass", JSON.stringify({ target, lane: "standard", completedPasses,
    nextPass: completedPasses + 1, basis: { kind: "producer", producerId } })]);
  expect(chosen, JSON.stringify(chosen)).toMatchObject({ routedObligation: { state: "review-required" } });
}

/** the session commits a follow-up fix after the Owner's decision; the push act publishes it */
async function commitFollowUp(f: ErrandFixture, d: ErrandSession) {
  await writeFile(join(f.cwd, errandPath), "export const landed = true;\nexport const more = 1;\n");
  await f.git("add", errandPath);
  await d.commit("fix: add the follow-up");
  return f.head();
}

/** the push act's result followed through its release to the opened or updated pull request */
async function pushThrough(f: ErrandFixture, d: ErrandSession, result: Printed) {
  return follow(d, result, { values: reads(f, d, []), before: async next => next.state === "open" ? "stop" : undefined });
}

it.each(["concludes", "is released by a stop naming it, where no reader can run"] as const)(
  "holds the Owner's additional complete pass on an Errand across a fix commit and a new session until it %s", async ending => {
    const f = await fullErrand();
    const d = f.session();
    await d.approveChange("fix: land the fix");
    const values = reads(f, d, ["clean"]);
    await follow(d, await d.lane(), { values });
    const progress = progressAfter(values);
    await pushThrough(f, d, await d.act("push", progress));
    await takeAnotherPass(f, d, await d.act("merge", progress), progress.completedPasses);
    const blocker = (headSha: string) => ({ kind: "additional-pass-owed", headSha, decisionKey: expect.any(String) });
    const refused = await d.act("merge", progress);
    expect(refused, JSON.stringify(refused)).toMatchObject({ state: "closure-open", closure: { blockers: [blocker(await f.head())] } });
    const fixHead = await commitFollowUp(f, d);

    // a new session reads the hold from the store, and the push refuses past it at the fix's head
    const next = f.session();
    const heldValues = reads(f, next, ["clean"]);
    const reader = ending === "concludes" ? {} : { localCodeReaderUnavailable: true };
    const held = await next.act("push", progress, reader);
    expect(held, JSON.stringify(held)).toMatchObject({ state: "closure-open", closure: { blockers: [blocker(fixHead)] } });
    const decisionKey = (await f.decisions()).find(entry => entry.choice.kind === "held-additional-pass")?.key;
    if (ending === "concludes") {
      expect(namedCommand(held)?.argv).toEqual(["arc", "review", "local", "prepare", "-"]);
      expect(await follow(next, held, { values: heldValues })).toMatchObject({ state: "advisory-complete", nextAction: "none" });
      expect((await f.launches()).at(-1)).toMatchObject({ codeRead: { kind: "local", heldPass: decisionKey } });
    } else {
      // the refused act names the stop's offer, and in it the held pass the stop would release
      const offer = await next.next(held) ?? {};
      expect(offer, JSON.stringify(offer)).toMatchObject({ state: "offered", payload: { offer: { heldPass: decisionKey } } });
      expect(await next.next(offer, await heldValues(offer))).toMatchObject({ state: "owner-accepted" });
    }
    const last = heldValues.reads.at(-1);
    const after = last === undefined ? progress : { completedPasses: progress.completedPasses + 1,
      attempts: [{ sourceId: "delegated-agent", outcome: last.outcome, reviewOperationId: last.operationId }] };
    // with the held pass concluded or stopped, the push act publishes the fix, and the merge follows it
    await pushThrough(f, next, await next.act("push", after, reader));
    const ask = await next.act("merge", after, reader);
    expect(await mergeAt(f, next, ask, heldValues)).toBe(fixHead);

    expect(d.gate).toEqual([{ kind: "change-gate" }]);
    expect([...d.asks, ...next.asks].map(entry => entry.kind))
      .toEqual(ending === "concludes" ? ["merge", "merge"] : ["merge", "accepted-stop", "merge"]);
    expect([d.stops(), next.stops()]).toEqual([["commit", "push", "commit"], ["push"]]);
    expect(preparedReads(next)).toBe(ending === "concludes" ? 1 : 0);
    await expectNoCriteria(f, ask);
  }, testTimeout);

/** the hosted complete pass a result names, answered clean, and the progress it leaves the lane */
async function cleanHostedPass(f: ErrandFixture, d: ErrandSession, owed: Printed): Promise<LaneProgress> {
  expect(namedCommand(owed)?.argv, JSON.stringify(owed)).toEqual(["arc", "review", "hosted", "request", "-"]);
  const verdict = await follow(d, owed, { values: reads(f, d, []), before: reviewerAnswers(f, []) });
  expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  const { attempt, handle } = verdict as unknown as { attempt: LaneProgress["attempts"][number];
    handle: { admission: { logicalPass: number } } };
  return { completedPasses: handle.admission.logicalPass, attempts: [attempt] };
}

it.each([
  ["hosted sources only", ["codex-pr"], {}],
  ["a local source that cannot run beside a hosted one", ["delegated-agent", "codex-pr"], { localCodeReaderUnavailable: true }],
] as const)("holds a pull-request-only additional pass on an Errand with %s at the merge, never at the push", async (_setting, sources,
  reader) => {
  const f = await fullErrand({ sources });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const opened = await follow(d, await d.act("push", undefined, reader), { values: reads(f, d, []),
    before: async result => result.state === "open" ? "stop" : undefined });
  const progress = await cleanHostedPass(f, d, await d.next(opened) ?? {});
  await takeAnotherPass(f, d, await d.act("merge", progress, reader), progress.completedPasses);
  const fixHead = await commitFollowUp(f, d);

  // a new session: the push does not wait on a pass only the pull request can run, which a local source that cannot
  // run leaves to it as well, and the merge ask refuses past it
  const next = f.session();
  const values = reads(f, next, []);
  const push = await next.act("push", progress, reader);
  expect(push, JSON.stringify(push)).toMatchObject({ state: "act-ready", nextAction: "push", deferredSources: ["codex-pr"] });
  await follow(next, push, { values, before: async result => result.state === "open" ? "stop" : undefined });
  const held = await next.act("merge", progress, reader);
  expect(held, JSON.stringify(held)).toMatchObject({ state: "closure-open", closure: { blockers: [expect.objectContaining({
    kind: "additional-pass-owed", headSha: fixHead })] } });
  const concluded = await cleanHostedPass(f, next, held);
  expect((await f.launches()).at(-1)).toMatchObject({ codeRead: { heldPass: expect.any(String) } });
  const ask = await next.act("merge", concluded, reader);
  expect(await mergeAt(f, next, ask, values)).toBe(fixHead);

  expect(d.gate).toEqual([{ kind: "change-gate" }]);
  expect([...d.asks, ...next.asks].map(entry => entry.kind)).toEqual(["merge", "merge"]);
  expect([d.stops(), next.stops()]).toEqual([["commit", "push", "commit"], ["push"]]);
  expect([preparedReads(d) + preparedReads(next), await f.reviewer.requests()]).toEqual([0, 2]);
  await expectNoCriteria(f, ask);
}, testTimeout);

it("lands an Errand whose code review is off with its change gate and its merge, reading nothing", async () => {
  const f = await fullErrand({ sources: [] });
  const d = f.session();
  const headSha = await d.approveChange("fix: land the fix");
  const lane = await d.lane();
  expect(lane, JSON.stringify(lane)).toMatchObject({ reviewTerms: { sources: [], reads: { criteria: false } } });
  await follow(d, await d.act("push"), { values: reads(f, d, []), before: async result => result.state === "open" ? "stop" : undefined });
  const ask = await d.act("merge");
  expect(await mergeAt(f, d, ask, reads(f, d, []))).toBe(headSha);
  expect(d.gate).toEqual([{ kind: "change-gate" }]);
  expect(d.asks.map(entry => entry.kind)).toEqual(["merge"]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect([preparedReads(d), await f.reviewer.requests(), (await f.launches()).length]).toEqual([0, 0, 0]);
  await expectNoCriteria(f, ask);
}, testTimeout);
