/** a singleton lands end to end under each review source setting, every step run from its results */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { cleanCriteriaValues, namedCommand, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { follow, ownerApproval, replyAfterPublication, responseFor } from "../helpers/landing-reads.js";
import { changedPath, commitsFix, landFrom, marks, mergeAtCheckpoint, openThrough, passReviewed, publicationAsk, publicationOf, publish,
  reads, readsAt, singleton, type Fixture } from "../helpers/landing-singleton.js";
import { launchSizing, localPrepareRequest } from "../helpers/review-protocol.js";

// the cells took 4 to 19 s on Linux runners; hosted Windows runs these about six times slower, and the limit still
// leaves room beyond that
const testTimeout = 240_000;

/**
 * propose the response to a code read's findings beside the criteria read's clean result, the joint ask both reads
 * share. The printed proposal names only the code read's members, and is refused while the criteria read is
 * unfinished; the criteria read it names joins the proposal.
 */
async function jointAsk(d: LandingDriver, reduced: Printed) {
  const printed = namedCommand(reduced);
  const refused = await d.next(reduced, responseFor(reduced, changedPath), 1) ?? {};
  const message = (refused.error as { message: string } | undefined)?.message ?? "";
  const launchId = /^Criteria read (\S+) still awaits its record\./u.exec(message)?.[1];
  expect(launchId, JSON.stringify(refused)).toBeDefined();
  const { rubric, pass } = adversarialPassFixture("criteria");
  return d.enter(["review", "respond", "-"], { ...printed?.stdin as object, ...responseFor(reduced, changedPath),
    criteria: { launchId, dispositions: [], record: { rubric, pass, report: "Every criterion is met.", stopReason: null } } });
}

/**
 * the Owner approves a plain publication: the ask projects the verification task's closure, which the approval
 * authorizes, so the session runs that closure once before the printed publish. A publish on the criteria result's
 * route closes the task itself.
 */
async function publishApproved(d: LandingDriver, ask: Printed) {
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "publish" });
  const close = (ask.verificationTask as { closeArgv?: string[] } | undefined)?.closeArgv;
  if (close !== undefined && namedCommand(ask)?.argv.includes("--criteria-result") !== true) {
    // the closure prints its own presentation and no JSON result, so its step is recorded beside the run
    const closed = await d.cli(close.slice(1));
    expect(closed.exitCode, closed.stdout + closed.stderr).toBe(0);
    d.steps.push({ how: "printed", command: "task close" });
  }
  const published = await d.next(ask) ?? {};
  expect(published, JSON.stringify(published)).toMatchObject({ status: "published" });
  return published;
}

const preparedReads = (d: LandingDriver) => d.steps.filter(step => step.command === "review local prepare").length;
const launchesOf = async (f: Fixture) => (await listReviewLaunches(f.store, f.owner)).map(({ value }) => value);

it("reads a singleton's approved fix with its local source, asking one disposition before the two landing asks", async () => {
  const f = await singleton();
  const d = f.session();
  const pending = await d.enter(f.prePublication);
  const values = reads(f, d, ["findings", "clean"]);
  const first = await f.head();
  const prepared = await d.enter(["review", "local", "prepare", "-"], { ...localPrepareRequest(), routingFacts: f.routingFacts,
    launch: await d.launch(marks, { purpose: "criteria-walk" }) });
  const reduced = await follow(d, prepared, { values, before: async result => result.nextAction === "respond" ? "stop" : undefined });
  expect(reduced).toMatchObject({ state: "findings", nextAction: "respond" });
  const read = await follow(d, await jointAsk(d, reduced), { values, before: commitsFix(f, d) });
  expect(read).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  const fixHead = await f.head();
  expect(d.arms).toContain("review respond singleton-advanced / continue-review");
  // the fix's read is the local source's read of the fix alone, and every criterion is marked again at the fix head
  const [, fixRead] = await launchesOf(f);
  expect(fixRead).toMatchObject({ binding: { singleton: { headSha: fixHead } }, criteriaMarking: "re-mark-after-read", codeRead: { kind: "local",
    orderedRead: { input: expect.objectContaining({ commits: [first, fixHead] }), startingPoint: { headSha: first } } } });

  const ask = await d.next(pending) ?? {};
  const settled = await openThrough(d, await publishApproved(d, ask)) ?? {};
  expect(await mergeAtCheckpoint(f, d, settled)).toBe(fixHead);
  expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", "publication", "merge"]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(preparedReads(d)).toBe(2);
}, testTimeout);

it("gives a singleton no reader can run an accepted stop at zero passes, its criteria verified by the author's walk alone",
  async () => {
    const f = await singleton();
    const d = f.session();
    const headSha = await f.head();
    const pending = await d.enter(f.prePublication);
    const values = reads(f, d, []);
    const launched = await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk",
      localCodeReaderUnavailable: true, criteriaReaderUnavailable: true }));
    expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { skippedReads: [
      { read: "criteria", reason: "no-reader" }, { read: "code", reason: "no-reader" }] } } });
    const owed = await d.next(pending, {}, 1) ?? {};
    expect(owed, JSON.stringify(owed)).toMatchObject({ closure: { blockers: [expect.objectContaining({ kind: "code-reader-unavailable" })] } });
    // no result names the stop; the Owner accepts it at the offer's ask, with no pass spent
    const offer = await d.enter(["review", "stop", "-"], { schemaVersion: 1, action: "offer" });
    expect(offer, JSON.stringify(offer)).toMatchObject({ state: "offered", nextAction: "obtain-owner-acceptance",
      payload: { offer: { passCount: 0, fixes: [] } } });
    expect(await d.next(offer, await values(offer))).toMatchObject({ state: "owner-accepted", nextAction: "none" });
    const ask = await follow(d, await d.next(owed) ?? {}, { values, before: async result => result.nextAction === "publish" ? "stop" : undefined });
    const settled = await openThrough(d, await publishApproved(d, ask)) ?? {};
    expect(await mergeAtCheckpoint(f, d, settled)).toBe(headSha);
    expect(d.asks.map(entry => entry.kind)).toEqual(["accepted-stop", "publication", "merge"]);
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
  const values = reads(f, d, []);
  const pending = await d.enter(f.prePublication);
  const launched = await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk", ...reader }));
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
    if (result.state === "awaiting-approval") return replyAfterPublication(d, result, await values(result));
    // the recorded fix names a launch at the fix head, which owes the read on the pull request. where a local source is
    // configured the result still names that source's read, so the session enters the launch its reader cannot take
    if (result.state === "singleton-advanced" && sources.length > 1) {
      const { fixRound } = result.payload as { fixRound: string };
      return d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "follow-up", fixRound, ...reader }));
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
  expect(await mergeAtCheckpoint(f, d, await d.next(reopened) ?? {})).toBe(fixHead);
  expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "disposition", "merge"]);
  expect(d.stops()).toEqual(["push", "commit", "push"]);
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
    if (ending === "concludes") {
      const read = await next.readClean({ routingFacts: f.routingFacts, launch: await next.launch(marks, { purpose: "follow-up" }) });
      expect(read.target.headSha).toBe(fixHead);
      expect((await launchesOf(f)).at(-1)).toMatchObject({ codeRead: { kind: "local", heldPass: decisionKey } });
    } else {
      const launched = await next.enter(["review", "launch", "-"], await next.launch(marks, { purpose: "follow-up",
        localCodeReaderUnavailable: true, criteriaReaderUnavailable: true }));
      expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { skippedReads: expect.arrayContaining([
        { read: "code", reason: "no-reader" }]) } } });
      const offer = await next.enter(["review", "stop", "-"], { schemaVersion: 1, action: "offer",
        terms: { fixes: [], withdrawals: [], heldPass: decisionKey } });
      expect(offer, JSON.stringify(offer)).toMatchObject({ state: "offered", payload: { offer: { heldPass: decisionKey } } });
      expect(await next.next(offer, await reads(f, next, [])(offer))).toMatchObject({ state: "owner-accepted" });
    }
    // the criteria read was recorded at the ask the Owner answered, so the next ask returns no result of it
    const ask = await follow(next, held, { values: reads(f, next, []),
      before: async result => result.nextAction === "publish" ? "stop" : undefined });
    const settled = await openThrough(next, await publishApproved(next, ask)) ?? {};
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
    // the criteria walk is launched first; pre-publication then names its read as unfinished
    const launched = await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk" }));
    expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { skippedReads: [{ read: "code", reason: "review-off" }] } } });
    const unfinished = await d.enter(f.prePublication, undefined, 1);
    const [walk] = (unfinished.closure as { blockers: { kind: string; launchId: string }[] }).blockers;
    expect(walk, JSON.stringify(unfinished)).toMatchObject({ kind: "criteria-read-unfinished" });
    // the criteria read finds a gap; no result names its response, which goes to the Owner, who approves the fix
    const { rubric, pass } = adversarialPassFixture("criteria");
    const ask = await d.enter(["review", "respond", "-"], { schemaVersion: 1, source: { kind: "criteria", launchId: walk?.launchId,
      dispositions: [{ findingId: "coverage:F1", action: "fix", account: "Land the empty case." }],
      record: { rubric, pass, report: "Major C1: the empty case is not landed.", stopReason: null } },
    groups: [{ groupId: "coverage", read: "criteria", title: "Coverage", findingIds: ["coverage:F1"] }] });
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
    const owed = await d.enter(f.prePublication, undefined, 1);
    const boundedId = (bounded.payload as { launch: { id: string } }).launch.id;
    expect(owed.closure, JSON.stringify(owed)).toMatchObject({ blockers: expect.arrayContaining([
      expect.objectContaining({ kind: "criteria-read-unfinished", launchId: boundedId })]) });
    const remedy = owed.remedy as { argv: string[]; text: string } | undefined;
    expect(remedy?.argv.slice(-2), JSON.stringify(owed)).toEqual(["--criteria-result", "-"]);
    expect(JSON.stringify(remedy), JSON.stringify(owed)).toContain(boundedId);
    const returned = await d.next(owed, cleanCriteriaValues(), null) ?? {};
    expect(returned, JSON.stringify(returned)).toMatchObject({ state: "act-ready", nextAction: "publish" });
    expect(await landFrom(f, d, returned)).toBe(headSha);
    expect((await f.criteriaPasses()).map(({ key }) => key.number)).toEqual([1, 2]);
    expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", "publication", "merge"]);
    expect(d.stops()).toEqual(["commit", "push"]);
    expect(preparedReads(d)).toBe(0);
  }, testTimeout);
