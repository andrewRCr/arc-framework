/**
 * the complete pass past the ceiling, taken in the ask of the look that found something major, is asked for once.
 *
 * the Owner's answer is stored for the change, so the pass is owed at the fix's head whether the session follows the step
 * its recorded fix prints or a fresh session enters there. It runs before publication where a local reader can take it,
 * and on the pull request otherwise.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import type { ReviewLaunch } from "../../src/lib/store/kinds/review/launch/schema.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { namedCommand, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { commitsErrandFix, errandPath, errandRepository, errandRoutingFacts, fullErrand, type ErrandFixture, type ErrandSession, type LaneProgress }
  from "../helpers/landing-errand.js";
import { follow, suppliedValues, type ReadScript } from "../helpers/landing-reads.js";
import { changedPath, commitsFix, mergeAtCheckpoint, openSingleton, openThrough, passReviewed, publishApproved, reads, recordFreshMarks, singleton,
  slug, type Fixture } from "../helpers/landing-singleton.js";
import { timeLimit } from "../helpers/time-limit.js";

// the cases took 10 to 30 s on Linux runners; hosted Windows runs landings like these about six times slower
const testTimeout = timeLimit("derived332526ms");
const taken = { severity: "major", takesPassPastCeiling: true } as const;
/** where the session takes up the change after the fix is committed and recorded */
const entries = [["the step the recorded fix prints"], ["a fresh session"]] as const;

/** the sessions a case ran, once each */
const across = <Value>(sessions: LandingDriver[], of: (d: LandingDriver) => Value[]) => [...new Set(sessions)].flatMap(of);
const askKinds = (...sessions: LandingDriver[]) => across(sessions, d => d.asks.map(entry => entry.kind));
const preparedReads = (...sessions: LandingDriver[]) => across(sessions, d => d.steps).filter(step => step.command === "review local prepare").length;
const passOwed = (headSha: string) => expect.objectContaining({ kind: "additional-pass-owed", headSha, decisionKey: expect.any(String) });

function errandReads(f: ErrandFixture, d: ErrandSession, local: ReadScript["local"], judgment: Partial<ReadScript> = taken) {
  return suppliedValues(d, { ...judgment, local, path: errandPath, routingFacts: errandRoutingFacts,
    launch: () => d.launch([], { purpose: "follow-up" }) });
}

/** the change's launches and stored decisions, as either vehicle's fixture reads them */
interface Stored { launches(): Promise<ReviewLaunch[]>; decisions(): Promise<{ choice: { kind: string }; key: unknown }[]> }

const unitStore = ({ store, owner }: Fixture): Stored => ({
  launches: async () => (await listReviewLaunches(store, owner)).map(({ value }) => value),
  decisions: async () => {
    const listed = await createReviewDecisionPort(store, owner).list();
    if (listed.status !== "complete") throw new Error(JSON.stringify(listed));
    return listed.records.map(({ value, reference }) => ({ ...value, key: reference.key }));
  },
});

/** the change's two code reads are its first pass and the one the Owner took, which its one stored grant holds */
async function expectOnePass(stored: Stored, kind: "local" | "hosted") {
  const grants = (await stored.decisions()).filter(({ choice }) => ["held-additional-pass", "extra-pass"].includes(choice.kind));
  expect(grants.map(({ choice }) => choice.kind)).toEqual(["held-additional-pass"]);
  const codeReads = (await stored.launches()).flatMap(({ codeRead }) => codeRead === undefined ? [] : [codeRead]);
  expect(codeReads.map(read => ({ kind: read.kind, heldPass: read.heldPass }))).toEqual([{ kind }, { kind, heldPass: grants[0]?.key }]);
}

/** a walk that stops where the fix is recorded, whose result names the next step */
const untilRecorded = (commit: (result: Printed) => Promise<undefined>) => async (result: Printed) => {
  if (result.state === "errand-advanced" || result.state === "singleton-advanced") return "stop" as const;
  return commit(result);
};

it.each(entries)("reads an Errand whole with its local source past the ceiling, once for the ask that took the pass, from %s", async entry => {
  const f = await fullErrand({ ceiling: 1 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const recorded = await follow(d, await d.lane(), { values: errandReads(f, d, ["findings"]), before: untilRecorded(commitsErrandFix(f, d)) });
  expect(recorded, JSON.stringify(d.arms)).toMatchObject({ state: "errand-advanced" });
  const fixHead = await f.head();

  const next = entry === "a fresh session" ? f.session() : d;
  const values = errandReads(f, next, []);
  const held = entry === "a fresh session" ? await next.act("push", { completedPasses: 1, attempts: [] }) : recorded;
  if (next !== d) {
    expect(held, JSON.stringify(held)).toMatchObject({ state: "closure-open", closure: { blockers: expect.arrayContaining([passOwed(fixHead)]) } });
    // the lane itself, which reads no act, is held by the same decision and asks for no grant
    expect(await next.lane({ completedPasses: 1, attempts: [] })).toMatchObject({ state: "closure-open",
      closure: { blockers: expect.arrayContaining([passOwed(fixHead)]) } });
  }
  expect(held.continuation, JSON.stringify(held)).toMatchObject({ argv: ["arc", "review", "local", "prepare", "-"],
    stdin: { coverageAdmission: { requestedCoverage: "complete" } } });
  expect(await follow(next, held, { values })).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  await expectOnePass(f, "local");

  const progress: LaneProgress = { completedPasses: 2, attempts: [{ sourceId: "delegated-agent", outcome: "clean",
    reviewOperationId: values.reads[0]?.operationId ?? "" }] };
  await follow(next, await next.act("push", progress), { values, before: async result => result.state === "open" ? "stop" : undefined });
  const ask = await next.act("merge", progress);
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "request-approval" });
  expect(await next.next(ask, await values(ask))).toMatchObject({ state: "merged" });
  expect(await f.mergedHead()).toBe(fixHead);
  expect(askKinds(d, next)).toEqual(["disposition", "merge"]);
  expect(preparedReads(d, next)).toBe(2);
}, testTimeout);

it.each(entries)("reads an Errand whole on its pull request past the ceiling, once for the ask that took the pass, from %s", async entry => {
  const f = await fullErrand({ sources: ["codex-pr"], ceiling: 1 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const first = errandReads(f, d, []);
  const opened = await follow(d, await d.act("push"), { values: first, before: async result => result.state === "open" ? "stop" : undefined });
  const commit = untilRecorded(commitsErrandFix(f, d));
  const recorded = await follow(d, opened, { values: first, before: async result => {
    if (result.state === "requested") await f.reviewer.deliver(await f.head(), errandPath);
    return commit(result);
  } });
  expect(recorded, JSON.stringify(d.arms)).toMatchObject({ state: "errand-advanced" });
  const fixHead = await f.head();

  // the push does not wait on a pass only the pull request can run
  const next = entry === "a fresh session" ? f.session() : d;
  const values = errandReads(f, next, []);
  const progress: LaneProgress = { completedPasses: 1, attempts: [] };
  let held = recorded;
  if (entry === "a fresh session") {
    const push = await next.act("push", progress);
    expect(push, JSON.stringify(push)).toMatchObject({ state: "act-ready", nextAction: "push", deferredSources: ["codex-pr"] });
    await follow(next, push, { values, before: async result => result.state === "open" ? "stop" : undefined });
    const status = await next.enter(["review", "status", "--target", JSON.stringify({ repository: errandRepository, headRef: f.branch, headSha: fixHead })]);
    expect(status, JSON.stringify(status)).toMatchObject({ state: "review-required", action: { provider: "codex-pr", coverage: "complete" } });
    held = await next.act("merge", progress);
    expect(held, JSON.stringify(held)).toMatchObject({ state: "closure-open", closure: { blockers: expect.arrayContaining([passOwed(fixHead)]) } });
  } else await d.push(f.branch);
  expect(held.continuation, JSON.stringify(held)).toMatchObject({ argv: ["arc", "review", "hosted", "request", "-"],
    stdin: { provider: "codex-pr", coverage: "complete" } });
  const verdict = await follow(next, held, { values, before: async result => {
    if (result.state === "requested") await f.reviewer.deliver(fixHead);
    return undefined;
  } });
  expect(verdict, JSON.stringify(next.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  await expectOnePass(f, "hosted");

  const { attempt } = verdict as unknown as { attempt: LaneProgress["attempts"][number] };
  const ask = await next.act("merge", { completedPasses: 2, attempts: [attempt] });
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "request-approval" });
  expect(await next.next(ask, await values(ask))).toMatchObject({ state: "merged" });
  expect(await f.mergedHead()).toBe(fixHead);
  expect(askKinds(d, next)).toEqual(["disposition", "merge"]);
  expect(await f.reviewer.requests()).toBe(2);
}, testTimeout);

it.each(entries)("reads a singleton whole with its local source past the ceiling, once for the ask that took the pass, from %s", async entry => {
  const f = await singleton({ maxPasses: 1 });
  const d = f.session();
  const pending = await d.enter(f.prePublication);
  const recorded = await follow(d, pending, { values: reads(f, d, ["findings"], taken), before: untilRecorded(commitsFix(f, d)) });
  expect(recorded, JSON.stringify(d.arms)).toMatchObject({ state: "singleton-advanced" });
  const fixHead = await f.head();

  // pre-publication refuses past the pass, and names the read that runs it
  const next = entry === "a fresh session" ? f.session() : d;
  const held = entry === "a fresh session" ? await next.enter(f.prePublication, undefined, null) : recorded;
  if (next !== d) expect(held, JSON.stringify(held)).toMatchObject({ state: "closure-open", closure: { blockers: expect.arrayContaining([passOwed(fixHead)]) } });
  expect(held.continuation, JSON.stringify(held)).toMatchObject({ argv: ["arc", "review", "local", "prepare", "-"],
    stdin: { coverageAdmission: { requestedCoverage: "complete" } } });
  expect(await follow(next, held, { values: reads(f, next, [], taken) })).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  await expectOnePass(unitStore(f), "local");

  await recordFreshMarks(next);
  const ask = await next.enter(f.prePublication, undefined, null);
  const settled = await openThrough(next, await publishApproved(next, ask)) ?? {};
  expect(await mergeAtCheckpoint(f, next, settled)).toBe(fixHead);
  expect(askKinds(d, next)).toEqual(["disposition", "publication", "merge"]);
  expect(preparedReads(d, next)).toBe(2);
}, testTimeout);

it.each(entries)("reads a singleton whole on its pull request past the ceiling, once for the ask that took the pass, from %s", async entry => {
  const f = await singleton({ sources: ["codex-pr"], maxPasses: 1 });
  const { d, reviewer } = await passReviewed(f);
  const first = await f.head();
  const { values: asked, requested } = await openSingleton(f, d, {}, taken);
  const commit = untilRecorded(commitsFix(f, d));
  const recorded = await follow(d, requested, { values: asked, before: async result => {
    if (result.state === "requested") await reviewer.deliver(first, changedPath);
    return commit(result);
  } });
  expect(recorded, JSON.stringify(d.arms)).toMatchObject({ state: "singleton-advanced" });
  const fixHead = await f.head();

  const next = entry === "a fresh session" ? (await passReviewed(f)).d : d;
  const values = reads(f, next, [], taken);
  const start = entry === "a fresh session" ? await next.enter(["review", "pre-publication", slug], undefined, null) : recorded;
  // the pass sits on the pull request, so publication moves to the fix's head and its status names the request
  let reopened: Printed = {};
  const status = await follow(next, start, { values, before: async result => {
    if (result.state === "open") reopened = result;
    return result.state === "review-required" ? "stop" : undefined;
  } });
  expect(status, JSON.stringify(next.arms)).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
    action: { provider: "codex-pr", coverage: "complete", target: { headSha: fixHead } } });
  const verdict = await follow(next, await next.enter(["review", "hosted", "request", "-"], status.action), { values, before: async result => {
    if (result.state === "requested") await reviewer.deliver(fixHead);
    return undefined;
  } });
  expect(verdict, JSON.stringify(next.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  await expectOnePass(unitStore(f), "hosted");

  await recordFreshMarks(next);
  expect(await mergeAtCheckpoint(f, next, await next.next(reopened) ?? {})).toBe(fixHead);
  expect(askKinds(d, next)).toEqual(["publication", "disposition", "merge"]);
  expect([preparedReads(d, next), await reviewer.requests()]).toEqual([0, 2]);
}, testTimeout);

it("takes another pass past the ceiling in each look's own ask, and holds each until its own read concludes", async () => {
  const f = await fullErrand({ ceiling: 1 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = errandReads(f, d, ["findings", "findings", "clean"]);
  let fixes = 0;
  const end = await follow(d, await d.lane(), { values, limit: 40, before: async result => {
    if (result.state === "ready-to-fix" && (await f.git("status", "--porcelain")) === "") {
      await writeFile(join(f.cwd, errandPath), `export const landed = ${String(fixes += 1)};\n`);
      await f.git("add", errandPath);
      await d.commit("fix: correct the default");
    }
    return undefined;
  } });
  expect(end, JSON.stringify(d.arms)).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  const holds = (await f.decisions()).filter(({ choice }) => choice.kind === "held-additional-pass");
  expect(holds.map(({ choice }) => choice).sort((a, b) => ("generation" in a && "generation" in b ? a.generation - b.generation : 0))).toMatchObject([
    { generation: 1, completedPasses: 1, basis: { producerId: values.reads[0]?.operationId } },
    { generation: 2, completedPasses: 2, basis: { producerId: values.reads[1]?.operationId } }]);
  expect((await f.launches()).flatMap(({ codeRead }) => codeRead?.heldPass ?? [])).toEqual(expect.arrayContaining(holds.map(({ key }) => key)));
  // the last pass is spent, so nothing holds the push
  expect(await d.act("push", { completedPasses: 3, attempts: [{ sourceId: "delegated-agent", outcome: "clean",
    reviewOperationId: values.reads[2]?.operationId ?? "" }] })).toMatchObject({ state: "act-ready", nextAction: "push" });
  expect(askKinds(d)).toEqual(["disposition", "disposition"]);
  expect(preparedReads(d)).toBe(3);
}, testTimeout);

const hostedFirst = ["codex-pr", "delegated-agent"];

it.each(entries)("reads an Errand whole before its push where a local source stands beside the hosted one that found something, from %s", async entry => {
  const f = await fullErrand({ sources: hostedFirst, ceiling: 1 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const first = errandReads(f, d, []);
  const opened = await follow(d, await d.act("push"), { values: first, before: async result => result.state === "open" ? "stop" : undefined });
  const commit = untilRecorded(commitsErrandFix(f, d));
  const recorded = await follow(d, opened, { values: first, before: async result => {
    if (result.state === "requested") await f.reviewer.deliver(await f.head(), errandPath);
    return commit(result);
  } });
  const next = entry === "a fresh session" ? f.session() : d;
  const held = entry === "a fresh session" ? await next.act("push", { completedPasses: 1, attempts: [] }) : recorded;
  expect(held.continuation, JSON.stringify(held)).toMatchObject({ argv: ["arc", "review", "local", "prepare", "-"],
    stdin: { coverageAdmission: { requestedCoverage: "complete" } } });
  const values = errandReads(f, next, []);
  expect(await follow(next, held, { values })).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  const push = await next.act("push", { completedPasses: 2, attempts: [{ sourceId: "delegated-agent", outcome: "clean",
    reviewOperationId: values.reads[0]?.operationId ?? "" }] });
  expect(push, JSON.stringify(push)).toMatchObject({ state: "act-ready", nextAction: "push", closure: { blockers: [] } });
  expect(askKinds(d, next)).toEqual(["disposition"]);
  expect([preparedReads(d, next), await f.reviewer.requests()]).toEqual([1, 1]);
}, testTimeout);

it.each(entries)("reads a singleton whole before its push where a local source stands beside the hosted one that found something, from %s",
  async entry => {
    const f = await singleton({ sources: hostedFirst, maxPasses: 1 });
    const { d, reviewer } = await passReviewed(f);
    const first = await f.head();
    const { values: asked, requested } = await openSingleton(f, d, {}, taken);
    const commit = untilRecorded(commitsFix(f, d));
    const recorded = await follow(d, requested, { values: asked, before: async result => {
      if (result.state === "requested") await reviewer.deliver(first, changedPath);
      return commit(result);
    } });
    const fixHead = await f.head();
    const next = entry === "a fresh session" ? (await passReviewed(f)).d : d;
    const values = reads(f, next, [], taken);
    const held = entry === "a fresh session" ? await next.enter(["review", "pre-publication", slug], undefined, null) : recorded;
    expect(namedCommand(held), JSON.stringify(held)).toMatchObject({ argv: ["arc", "review", "local", "prepare", "-"],
      stdin: { coverageAdmission: { requestedCoverage: "complete" } } });
    expect(await follow(next, held, { values })).toMatchObject({ state: "advisory-complete", nextAction: "none" });
    await recordFreshMarks(next);
    const claimed = await next.enter(["review", "pre-publication", slug]);
    const settled = await follow(next, claimed, { values, before: async result => result.state === "settled" ? "stop" : undefined });
    expect(await mergeAtCheckpoint(f, next, settled)).toBe(fixHead);
    expect(askKinds(d, next)).toEqual(["publication", "disposition", "merge"]);
    expect([preparedReads(d, next), await reviewer.requests()]).toEqual([1, 1]);
  }, testTimeout);
