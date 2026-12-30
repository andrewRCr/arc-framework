/** a singleton lands end to end under each review source setting, every step run from its results */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { criteriaFinding } from "../fixtures/review-report-input.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { cleanCriteriaValues, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { follow, ownerApproval } from "../helpers/landing-reads.js";
import { changedPath, commitsFix, marks, mergeAtCheckpoint, openThrough, passReviewed, publicationAsk, publicationOf, publish,
  publishApproved, readPending, reads, readsAt, recordFreshMarks, singleton, type Fixture } from "../helpers/landing-singleton.js";
import type { Continuation } from "../helpers/review-continuation-walk.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { timeLimit } from "../helpers/time-limit.js";

// the cells took 4 to 19 s on Linux runners; hosted Windows runs these about six times slower, and the limit still
// leaves room beyond that
const testTimeout = timeLimit("derived332526ms");

const preparedReads = (d: LandingDriver) => d.steps.filter(step => step.command === "review local prepare").length;
const sizings = (count: number) => Array<string>(count).fill("review changeset resolve");
const launchesOf = async (f: Fixture) => (await listReviewLaunches(f.store, f.owner)).map(({ value }) => value);

it("reads a singleton's approved fix with its local source, asking one disposition before the two landing asks", async () => {
  const f = await singleton();
  const d = f.session();
  const pending = await d.enter(f.prePublication);
  const values = reads(f, d, ["findings", "clean"]);
  const first = await f.head();
  // the local read's findings and the criteria read's clean result share one ask, which the reduced result names
  const read = await follow(d, pending, { values, before: commitsFix(f, d) });
  expect(read).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  const fixHead = await f.head();
  expect(d.arms).toContain("review respond singleton-advanced / continue-review");
  // the fix's read is the local source's read of the fix alone
  const [, fixRead] = await launchesOf(f);
  expect(fixRead).toMatchObject({ binding: { singleton: { headSha: fixHead } }, criteriaMarking: "re-mark-after-read", codeRead: { kind: "local",
    orderedRead: { input: expect.objectContaining({ commits: [first, fixHead] }), startingPoint: { headSha: first } } } });

  const resumed = f.session();
  const ready = await resumed.enter(f.prePublication);
  expect(ready).toMatchObject({ state: "act-ready", landingReads: { criteriaMarksOwed: true } });
  const walkedAgain = marks.map(mark => ({ ...mark, evidence: `${changedPath}: verified at the fix head` }));
  const witness = await resumed.enter(["review", "launch", "-"], await resumed.launch(walkedAgain, { purpose: "marks-only" }));
  expect(witness).toMatchObject({ payload: { criteriaMarks: "re-marked" } });
  const ask = await resumed.enter(f.prePublication);
  expect(ask).toMatchObject({ state: "act-ready", landingReads: { marks: walkedAgain } });
  expect(ask.landingReads).not.toHaveProperty("criteriaMarksOwed");
  const settled = await openThrough(resumed, await publishApproved(resumed, ask)) ?? {};
  const checkpoint = await resumed.next(settled) ?? {};
  expect(checkpoint).toMatchObject({ state: "ready", payload: { landingReads: { marks: walkedAgain } } });
  expect((checkpoint.payload as { landingReads: unknown }).landingReads).not.toHaveProperty("criteriaMarksOwed");
  expect(await resumed.next(checkpoint)).toMatchObject({ state: "merged" });
  const [merge] = await f.host.merges();
  expect(await f.git("--git-dir", f.origin, "rev-parse", `${merge}^2`)).toBe(fixHead);
  expect((await f.criteriaPasses()).map(({ key }) => key.number)).toEqual([1]);
  expect([...d.asks, ...resumed.asks].map(entry => entry.kind)).toEqual(["disposition", "publication", "merge"]);
  expect(d.entries()).toEqual(["review pre-publication", ...sizings(2)]);
  expect(resumed.entries()).toEqual(["review pre-publication", ...sizings(1), "review launch", "review pre-publication"]);
  expect([...d.stops(), ...resumed.stops()]).toEqual(["commit", "push"]);
  expect(preparedReads(d)).toBe(2);
}, testTimeout);

it("gives a singleton no reader can run an accepted stop at zero passes, its criteria verified by the author's walk alone",
  async () => {
    const f = await singleton();
    const d = f.session();
    const headSha = await f.head();
    const pending = await d.enter(f.prePublication);
    const values = reads(f, d, []);
    // only the session knows that no reader can run, so it enters the launch that records it in place of the named read
    const launched = await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk",
      localCodeReaderUnavailable: true, criteriaReaderUnavailable: true }));
    expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { skippedReads: [
      { read: "criteria", reason: "no-reader" }, { read: "code", reason: "no-reader" }] } } });
    const owed = await d.again(pending, {}, 1) ?? {};
    expect(owed, JSON.stringify(owed)).toMatchObject({ closure: { blockers: [expect.objectContaining({ kind: "code-reader-unavailable" })] } });
    // the refusal names the stop's offer; the Owner accepts it there, with no pass spent
    const offer = await d.next(owed) ?? {};
    expect(offer, JSON.stringify(offer)).toMatchObject({ state: "offered", nextAction: "obtain-owner-acceptance",
      payload: { offer: { passCount: 0, fixes: [] } } });
    expect(await d.next(offer, await values(offer))).toMatchObject({ state: "owner-accepted", nextAction: "none" });
    const ask = await d.again(owed) ?? {};
    const settled = await openThrough(d, await publishApproved(d, ask)) ?? {};
    expect(await mergeAtCheckpoint(f, d, settled)).toBe(headSha);
    expect(d.asks.map(entry => entry.kind)).toEqual(["accepted-stop", "publication", "merge"]);
    expect(d.entries()).toEqual(["review pre-publication", ...sizings(1), "review launch"]);
    expect(d.stops()).toEqual(["push"]);
    expect(preparedReads(d)).toBe(0);
    expect(await f.criteriaPasses()).toEqual([]);
  }, testTimeout);

it.each([
  ["hosted sources only", ["codex-pr"], {}],
  ["a local source that cannot run beside a hosted one", ["delegated-agent", "codex-pr"], { localCodeReaderUnavailable: true }],
] as const)("reads a singleton's approved fix with a complete hosted pass where it has %s", async (_setting, sources, reader) => {
  const f = await singleton({ sources });
  const { d, reviewer } = await passReviewed(f);
  const values = reads(f, d, [], reader);
  const pending = await d.enter(f.prePublication);
  // where a local source is configured, only the session knows its reader cannot run, and it enters that launch itself
  const launched = sources.length === 1 ? await d.next(pending, await values(pending)) ?? {}
    : await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk", ...reader }));
  expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { owedCodeRead: { sources: ["codex-pr"] } } } });
  // the criteria read returns clean to the publication ask, and the code pass is owed on the pull request
  const published = await publish(d, await publicationAsk(f, d, pending));
  const opened = await follow(d, published, { values, before: async result => result.state === "open" ? "stop" : undefined });
  // the pull request's status carries the request of the pass its launch owes there
  const requestOwed = async (open: Printed) => {
    const status = await d.next(open) ?? {};
    expect(status, JSON.stringify(status)).toMatchObject({ state: "review-required", nextAction: "review-hosted-request" });
    return d.enter(["review", "hosted", "request", "-"], status.action);
  };
  const approved = await publicationOf(f);
  let reopened: Printed = {};
  const answers = async (result: Printed) => {
    if (result.state === "requested") {
      const answered = await reviewer.requests();
      await reviewer.deliver(await f.head(), answered === 1 ? changedPath : undefined);
    }
    // the ask shows the reader the fix gets, and the recorded fix names the launch that owes its read on the pull request
    if (result.state === "awaiting-approval") {
      expect(result.payload, JSON.stringify(result)).toMatchObject({ provisionalPassAssessment: { fixReader: { kind: "hosted" } } });
    }
    if (result.state === "open") {
      reopened = result;
      return requestOwed(result);
    }
    return commitsFix(f, d)(result);
  };
  const verdict = await follow(d, await requestOwed(opened), { values, before: answers });
  expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  const fixHead = await f.head();
  expect(verdict).toMatchObject({ handle: { requestedCoverage: "complete", target: { headSha: fixHead } } });
  // publication moved to the fix head under the terms approved before it, with no second publication ask
  expect(await publicationOf(f)).toEqual({ ...approved, headSha: fixHead });
  const settled = await d.next(reopened) ?? {};
  const blocker = { kind: "criteria-marks-owed", headSha: fixHead, remedy: expect.stringContaining("marks-only") };
  expect(settled).toMatchObject({ state: "blocked", routedObligation: { closureBlocker: blocker } });
  const checkpointArgs = ["integrate", "checkpoint", f.owner.name];
  const blocked = await d.enter(checkpointArgs);
  expect(blocked).toMatchObject({ state: "blocked", reason: "review-closure-open", payload: { closure: { blockers: [blocker] } } });
  const witness = await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "marks-only" }));
  expect(witness).toMatchObject({ payload: { criteriaMarks: "re-marked" } });
  const current = await d.next(settled) ?? {};
  expect(current).toMatchObject({ state: "settled" });
  const checkpoint = await d.next(current) ?? {};
  expect(checkpoint).toMatchObject({ state: "ready", payload: { approvedHead: fixHead, landingReads: { marks } } });
  expect(await d.next(checkpoint)).toMatchObject({ state: "merged" });
  expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "disposition", "merge"]);
  expect(d.stops()).toEqual(["push", "commit", "push"]);
  // each pull-request pass is the status's own action, which its next action says to submit unchanged
  expect(d.entries()).toEqual(["review pre-publication", ...sizings(1), ...(sources.length === 1 ? [] : ["review launch"]),
    "review hosted request", ...sizings(1), "review hosted request", "integrate checkpoint", ...sizings(1), "review launch"]);
  expect([preparedReads(d), await reviewer.requests()]).toEqual([0, 2]);
}, testTimeout);

/**
 * the Owner takes another complete pass at the publication ask; no result names how, so the session re-enters
 * pre-publication with the authorization in its lane judgment, as the workflow says, and the ask is counted beside it
 */
async function takeAnotherPass(f: Fixture, d: LandingDriver, ask: Printed) {
  d.asks.push({ kind: "publication" });
  const producerId = (ask.closure as { creditedLook: { producerId: string } }).creditedLook.producerId;
  const at = f.prePublication.indexOf("--lanes") + 1;
  const lanes = join(f.cwd, ".git", "lanes-held.json");
  const additionalPassAuthorization = { headSha: await f.head(), precedingProducerId: producerId, completedPasses: 1, nextPass: 2 };
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target", additionalPassAuthorization } }));
  // the new judgment returns to the criteria read the ask had, whose result the re-entry is printed to carry
  const chosen = await d.enter(f.prePublication.map((value, index) => index === at ? lanes : value), undefined, 1);
  return d.next(chosen, cleanCriteriaValues(), null);
}

/** a follow-up fix the session commits after the Owner's decision */
async function commitFollowUp(f: Fixture, d: LandingDriver) {
  await writeFile(join(f.cwd, changedPath), "export const landed = true;\nexport const more = 1;\n");
  await f.git("add", changedPath);
  await d.commit("fix: add the follow-up");
  return f.head();
}

it.each(["concludes", "is released by a stop naming it, where no reader can run"] as const)(
  "holds the Owner's additional complete pass on a singleton across a fix commit and a new session until it %s",
  async ending => {
    const f = await singleton();
    const d = f.session();
    const { pending } = await readsAt(f, d);
    const chosen = await takeAnotherPass(f, d, await publicationAsk(f, d, pending));
    // publication refuses past the held pass from the moment the Owner takes it
    expect(chosen, JSON.stringify(chosen)).toMatchObject({ state: "closure-open", closure: { blockers: [
      expect.objectContaining({ kind: "additional-pass-owed" })] } });
    const fixHead = await commitFollowUp(f, d);

    // a new session reads the hold from the store, and pre-publication refuses past it
    const next = f.session();
    const held = await next.enter(f.prePublication, undefined, null);
    const blocker = { kind: "additional-pass-owed", headSha: fixHead, decisionKey: expect.any(String) };
    expect(held, JSON.stringify(held)).toMatchObject({ state: "closure-open", closure: { blockers: [expect.objectContaining(blocker)] } });
    const decisionKey = (held.closure as { blockers: { kind: string; decisionKey: string }[] }).blockers
      .find(entry => entry.kind === "additional-pass-owed")?.decisionKey;
    let back = held;
    if (ending === "concludes") {
      const read = await readPending(f, next, held);
      expect(read.target.headSha).toBe(fixHead);
      expect((await launchesOf(f)).at(-1)).toMatchObject({ codeRead: { kind: "local", heldPass: decisionKey } });
    } else {
      const launched = await next.enter(["review", "launch", "-"], await next.launch(marks, { purpose: "follow-up",
        localCodeReaderUnavailable: true, criteriaReaderUnavailable: true }));
      expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { skippedReads: expect.arrayContaining([
        { read: "code", reason: "no-reader" }]) } } });
      // with that recorded, the re-entry names the stop's offer, and the held pass it would release
      back = await next.again(held, {}, null) ?? {};
      const offer = await next.next(back) ?? {};
      expect(offer, JSON.stringify(offer)).toMatchObject({ state: "offered", payload: { offer: { heldPass: decisionKey } } });
      expect(await next.next(offer, await reads(f, next, [])(offer))).toMatchObject({ state: "owner-accepted" });
    }
    // the criteria read was recorded at the ask the Owner answered, so the next ask returns no result of it
    const ask = await next.again(back) ?? {};
    const published = await publishApproved(next, ask);
    await recordFreshMarks(next);
    const settled = await openThrough(next, published) ?? {};
    expect(await mergeAtCheckpoint(f, next, settled)).toBe(fixHead);
    expect((await f.criteriaPasses()).map(({ key }) => key.number)).toEqual([1]);
    expect([d.asks, next.asks].map(asks => asks.map(entry => entry.kind)))
      .toEqual([["publication"], ending === "concludes" ? ["publication", "merge"] : ["accepted-stop", "publication", "merge"]]);
    expect([d.stops(), next.stops()]).toEqual([["commit"], ["push"]]);
    expect([preparedReads(d), preparedReads(next)]).toEqual([1, ending === "concludes" ? 1 : 0]);
  }, testTimeout);

it("reads a criteria fix with the criteria reader where code review is off, asking one disposition before the landing asks",
  async () => {
    const f = await singleton({ sources: [] });
    const d = f.session();
    // publication waits on the criteria walk's launch, and the re-entry after it names that walk's read as unfinished
    const pending = await d.enter(f.prePublication);
    expect(pending, JSON.stringify(pending)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
      closure: { blockers: [{ kind: "criteria-launch-required" }] }, continuation: { argv: ["arc", "review", "launch", "-"], stdin: { purpose: "criteria-walk" } } });
    const launched = await d.next(pending, await reads(f, d, [])(pending)) ?? {};
    expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { skippedReads: [{ read: "code", reason: "review-off" }] } } });
    const unfinished = await d.again(pending, {}, 1) ?? {};
    const [walk] = (unfinished.closure as { blockers: { kind: string; launchId: string }[] }).blockers;
    expect(walk, JSON.stringify(unfinished)).toMatchObject({ kind: "criteria-read-unfinished" });
    // the criteria read finds a gap, so its response goes to the Owner, who approves the fix
    const ask = await d.take(unfinished.findingsRemedy as Continuation, {
      "source.record": { ...cleanCriteriaValues(), report: "Major C1: the empty case is not landed." },
      "source.findings": [criteriaFinding("coverage:F1", "Land the empty case.")],
      groups: [{ groupId: "coverage", read: "criteria", title: "Coverage", findingIds: ["coverage:F1"] }] }) ?? {};
    expect(ask, JSON.stringify(ask)).toMatchObject({ state: "awaiting-approval", nextAction: "obtain-approval" });
    const release = await d.next(ask, { "reply.groupIds": ["coverage"], "reply.approval": ownerApproval }) ?? {};
    expect(release, JSON.stringify(release)).toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });
    await writeFile(join(f.cwd, changedPath), "export const landed = true;\nexport const empty = false;\n");
    await f.git("add", "-A");
    const headSha = await d.commit((release.payload as { commitMessage: string }).commitMessage);
    const sizing = await d.enter(["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true, target: {
      kind: "change-set", baseRef: "main", diffBaseSha: await f.git("merge-base", "HEAD", "origin/main"), headSha } });
    const bounded = await d.next(release, { ...launchSizing(sizing), marks }) ?? {};
    expect(bounded, JSON.stringify(bounded)).toMatchObject({ state: "recorded", payload: { launch: {
      skippedReads: [{ read: "code", reason: "review-off" }], criteriaRead: { fixesOf: 1 } } } });

    // pre-publication after the bounded launch names that launch's return, and its clean return opens the publication ask
    const owed = await d.again(pending, {}, 1) ?? {};
    const boundedId = (bounded.payload as { launch: { id: string } }).launch.id;
    expect(owed.closure, JSON.stringify(owed)).toMatchObject({ blockers: expect.arrayContaining([
      expect.objectContaining({ kind: "criteria-read-unfinished", launchId: boundedId })]) });
    const remedy = owed.remedy as { argv: string[]; text: string } | undefined;
    expect(remedy?.argv.slice(-2), JSON.stringify(owed)).toEqual(["--criteria-result", "-"]);
    expect(JSON.stringify(remedy), JSON.stringify(owed)).toContain(boundedId);
    const returned = await d.next(owed, cleanCriteriaValues(), null) ?? {};
    expect(returned, JSON.stringify(returned)).toMatchObject({ state: "act-ready", nextAction: "publish" });
    // the ask still shows the marks from before the fix, whose launch asks for them again after its read
    expect(returned).toMatchObject({ landingReads: { launchId: boundedId, marks } });
    expect(returned.landingReads).not.toHaveProperty("criteriaMarksOwed");
    expect(bounded).toMatchObject({ payload: { criteriaMarks: "re-mark-after-read" } });

    // publication records the bounded read, so the session's walk at the fix head is witnessed before the push
    const published = await publish(d, returned);
    const walkedAgain = marks.map(mark => ({ ...mark, evidence: `${changedPath}: the empty case`, deviation: "Landed with the fix." }));
    const witnessed = await d.enter(["review", "launch", "-"], await d.launch(walkedAgain, { purpose: "marks-only" }));
    expect(witnessed, JSON.stringify(witnessed)).toMatchObject({ state: "recorded", nextAction: "none",
      payload: { criteriaMarks: "re-marked", launch: { criteria: walkedAgain, binding: { singleton: { headSha } } } } });
    const witnessId = (witnessed.payload as { launch: { id: string } }).launch.id;

    const settled = await openThrough(d, published) ?? {};
    const ready = await d.next(settled) ?? {};
    // the merge ask names the new marks, beside the bounded read the publication recorded
    expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval", payload: { landingReads: {
      launchId: witnessId, headSha, marks: walkedAgain, criteria: { state: "recorded", launchId: boundedId, pass: 2 } } } });
    expect(await d.next(ready), JSON.stringify(d.arms)).toMatchObject({ state: "merged" });
    expect((await f.criteriaPasses()).map(({ key }) => key.number)).toEqual([1, 2]);
    expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", "publication", "merge"]);
    expect(d.stops()).toEqual(["commit", "push"]);
    expect(d.entries()).toEqual(["review pre-publication", ...sizings(3), "review launch"]);
    expect(preparedReads(d)).toBe(0);
  }, testTimeout);
