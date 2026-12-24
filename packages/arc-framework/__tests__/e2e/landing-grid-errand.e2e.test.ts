/** a full Errand lands end to end under each review source setting, every step run from its results */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { namedCommand, type Printed } from "../helpers/landing-driver.js";
import { errandPath, errandRoutingFacts, fullErrand, type ErrandFixture, type ErrandSession, type LaneProgress }
  from "../helpers/landing-errand.js";
import { follow, replyAfterPublication, suppliedValues } from "../helpers/landing-reads.js";
import { localPrepareRequest } from "../helpers/review-protocol.js";

// the cells took 4 to 19 s on Linux runners; hosted Windows runs these about six times slower, and the limit still
// leaves room beyond that
const testTimeout = 240_000;

/** the read's values, where the evaluator returns each local result in turn and the launch takes no criteria */
function reads(f: ErrandFixture, d: ErrandSession, local: ("clean" | "findings")[]) {
  return suppliedValues(d, f.cwd, { local, path: errandPath, routingFacts: errandRoutingFacts,
    launch: () => d.launch([], { purpose: "follow-up" }) });
}

/** the session commits the approved fix where the response authorizes it */
function commitsFix(f: ErrandFixture, d: ErrandSession) {
  return async (result: Printed): Promise<undefined> => {
    if (result.state === "ready-to-fix" && (await f.git("status", "--porcelain")) === "") {
      await writeFile(join(f.cwd, errandPath), "export const landed = false;\n");
      await f.git("add", errandPath);
      await d.commit("fix: correct the default");
    }
    return undefined;
  };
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

it("reads an Errand's approved fix with its local source, asking only the one disposition between the gate and the merge",
  async () => {
    const f = await fullErrand();
    const d = f.session();
    const first = await d.approveChange("fix: land the fix");
    const values = reads(f, d, ["findings", "clean"]);
    const read = await follow(d, await d.lane(), { values, before: commitsFix(f, d) });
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
    closure: { blockers: [{ kind: "code-read-owed" }] } });
  // no result names the stop; the Owner accepts it at the offer's ask, with no pass spent
  const offer = await d.enter(["review", "stop", "-"], { schemaVersion: 1, action: "offer" });
  expect(offer, JSON.stringify(offer)).toMatchObject({ state: "offered", nextAction: "obtain-owner-acceptance",
    payload: { offer: { passCount: 0, fixes: [] } } });
  expect(await d.next(offer, await values(offer))).toMatchObject({ state: "owner-accepted", nextAction: "none" });
  const settled = await follow(d, await d.next(owed) ?? {}, { values });
  expect(settled, JSON.stringify(d.arms)).toMatchObject({ state: "owner-accepted", nextAction: "none" });
  const ask = await d.act("merge");
  expect(ask, JSON.stringify(ask)).toMatchObject({ closure: { acceptedStop: expect.objectContaining({ kind: expect.any(String) }) } });
  expect(await mergeAt(f, d, ask, values)).toBe(headSha);

  expect(d.gate).toEqual([{ kind: "change-gate" }]);
  expect(d.asks.map(entry => entry.kind)).toEqual(["accepted-stop", "merge"]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(preparedReads(d)).toBe(0);
  expect(d.entries()).toEqual(["review resolve", "review stop", "review resolve"]);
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

/**
 * the fix's read where the pull request is the only reader: the session pushes the fix, which no result names, and
 * requests the complete pass with the vehicle and launch the recorded fix's printed command leaves out. Where the
 * local source cannot run, the recorded fix names that source's read, which the session does not run.
 */
async function hostedFixPass(f: ErrandFixture, d: ErrandSession, advanced: Printed, vehicle: unknown) {
  await d.push(f.branch);
  const printed = namedCommand(advanced);
  const target = { repository: "owner/repo", pullRequest: 42, headSha: await f.head() };
  if (printed?.argv.join(" ") === "arc review hosted request -") {
    const refused = await d.next(advanced, {}, 1) ?? {};
    expect(refused.error, JSON.stringify(refused)).toMatchObject({ message: expect.stringContaining("needs one active work item") });
    return d.enter(["review", "hosted", "request", "-"], { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete",
      vehicle, launch: await d.launch([], { purpose: "follow-up" }) });
  }
  expect(printed?.argv.join(" ")).toBe("arc review local prepare -");
  return d.enter(["review", "hosted", "request", "-"], { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete",
    vehicle, launch: await d.launch([], { purpose: "follow-up", localCodeReaderUnavailable: true }) });
}

it.each([
  ["hosted sources only", ["codex-pr"], {}],
  ["a local source that cannot run beside a hosted one", ["delegated-agent", "codex-pr"], { localCodeReaderUnavailable: true }],
] as const)("reads an Errand's approved fix with a complete hosted pass where it has %s", async (_setting, sources, reader) => {
  const f = await fullErrand({ sources });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = reads(f, d, []);
  const opened = await follow(d, await d.act("push", undefined, reader), { values,
    before: async result => result.state === "open" ? "stop" : undefined });
  const resolved = await d.next(opened) ?? {};
  expect(resolved, JSON.stringify(resolved)).toMatchObject({ state: "ready", nextAction: "hosted-request" });
  // the printed request carries no launch, and a request without one leaves its findings no response; the session adds
  // the launch sized at the head
  const printed = namedCommand(resolved);
  expect(printed?.stdin).not.toHaveProperty("launch");
  const { vehicle } = printed?.stdin as { vehicle: unknown };
  const requested = await d.enter(["review", "hosted", "request", "-"], { ...printed?.stdin as object,
    launch: await d.launch([], { purpose: "follow-up" }) });
  const act = async (result: Printed) => {
    await reviewerAnswers(f, [errandPath])(result);
    if (result.state === "awaiting-approval") return replyAfterPublication(d, result, await values(result));
    if (result.state === "errand-advanced") return hostedFixPass(f, d, result, vehicle);
    return commitsFix(f, d)(result);
  };
  const verdict = await follow(d, requested, { values, before: act });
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
  expect(d.entries()).toEqual(["review resolve", "review changeset resolve", "review hosted request", "review respond",
    "review changeset resolve", "review hosted request", "review resolve"]);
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
      // the refusal names the held pass's read only in prose; the session prepares it
      const prepared = await next.enter(["review", "local", "prepare", "-"], { ...localPrepareRequest(), routingFacts: errandRoutingFacts,
        launch: await next.launch([], { purpose: "follow-up" }) });
      expect(await follow(next, prepared, { values: heldValues })).toMatchObject({ state: "advisory-complete", nextAction: "none" });
      expect((await f.launches()).at(-1)).toMatchObject({ codeRead: { kind: "local", heldPass: decisionKey } });
    } else {
      // no result names the stop; the Owner accepts it at the offer's ask, naming the held pass
      const offer = await next.enter(["review", "stop", "-"], { schemaVersion: 1, action: "offer",
        terms: { fixes: [], withdrawals: [], heldPass: decisionKey } });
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

/**
 * the hosted request the printed lane names, with the launch it leaves out, answered clean. A held pass's lane names
 * the request only in prose, so the session enters it with the stdin the first printed request carried.
 */
async function cleanHostedPass(f: ErrandFixture, d: ErrandSession, resolved: Printed, reader: object, first?: object) {
  const printed = namedCommand(resolved)?.stdin as object;
  if (first === undefined) expect(resolved, JSON.stringify(resolved)).toMatchObject({ state: "ready", nextAction: "hosted-request" });
  else expect(resolved, JSON.stringify(resolved)).toMatchObject({ state: "closure-open", closure: { blockers: [
    expect.objectContaining({ kind: "additional-pass-owed", remedy: expect.stringContaining("arc review hosted request") })] } });
  const request = first === undefined ? printed : { ...first, target: { repository: "owner/repo", pullRequest: 42, headSha: await f.head() } };
  const requested = await d.enter(["review", "hosted", "request", "-"], { ...request,
    launch: await d.launch([], { purpose: "follow-up", ...reader }) });
  const verdict = await follow(d, requested, { values: reads(f, d, []), before: reviewerAnswers(f, []) });
  expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  const { attempt, handle } = verdict as unknown as { attempt: LaneProgress["attempts"][number];
    handle: { admission: { logicalPass: number } } };
  return { progress: { completedPasses: handle.admission.logicalPass, attempts: [attempt] }, request };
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
  const { progress, request } = await cleanHostedPass(f, d, await d.next(opened) ?? {}, reader);
  await takeAnotherPass(f, d, await d.act("merge", progress, reader), progress.completedPasses);
  const fixHead = await commitFollowUp(f, d);

  // a new session: the push does not wait on a pass only the pull request can run, which a local source that cannot
  // run leaves to it as well, and the merge ask refuses past it
  const next = f.session();
  const values = reads(f, next, []);
  const push = await next.act("push", progress, reader);
  expect(push, JSON.stringify(push)).toMatchObject({ state: "act-ready", nextAction: "push", deferredSources: ["codex-pr"] });
  const reopened = await follow(next, push, { values, before: async result => result.state === "open" ? "stop" : undefined });
  const held = await next.act("merge", progress, reader);
  expect(held, JSON.stringify(held)).toMatchObject({ state: "closure-open", closure: { blockers: [expect.objectContaining({
    kind: "additional-pass-owed", headSha: fixHead })] } });
  const concluded = await cleanHostedPass(f, next, await next.next(reopened) ?? {}, reader, request);
  expect((await f.launches()).at(-1)).toMatchObject({ codeRead: { heldPass: expect.any(String) } });
  const ask = await next.act("merge", concluded.progress, reader);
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
