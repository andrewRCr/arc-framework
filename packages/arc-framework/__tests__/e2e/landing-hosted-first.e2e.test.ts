/** a hosted source selected first, by the list or by an explicit choice, reads on the pull request on both vehicles */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import type { LandingDriver, Printed } from "../helpers/landing-driver.js";
import { commitsErrandFix, errandPath, errandPull, errandRepository, errandRoutingFacts, fullErrand, type ErrandFixture,
  type ErrandSession, type LaneProgress } from "../helpers/landing-errand.js";
import { follow, suppliedValues } from "../helpers/landing-reads.js";
import { branch, changedPath, commitsFix, mergeAtCheckpoint, passReviewed, publicationAsk, publicationOf, publish, reads, readsAt, singleton, slug,
  type Fixture } from "../helpers/landing-singleton.js";

// the cases took 2 to 21 s on Linux runners; hosted Windows runs landings like these about six times slower
const testTimeout = 240_000;
const hostedFirst = ["codex-pr", "delegated-agent"];
const localFirst = ["delegated-agent", "codex-pr"];
const chosen = { invocation: { mode: "force", sourceId: "codex-pr" } } as const;

const preparedReads = (d: LandingDriver) => d.steps.filter(step => step.command === "review local prepare").length;

type HostedVerdict = { attempt: LaneProgress["attempts"][number]; handle: { admission: { logicalPass: number } } };

/** the Errand's values, whose only local read is a fix's, and which comes back clean */
const errandReads = (f: ErrandFixture, d: ErrandSession) => suppliedValues(d, { local: [], path: errandPath,
  routingFacts: errandRoutingFacts, launch: () => d.launch([], { purpose: "follow-up" }) });

/** follow the lane's own result to the opened pull request, then to its resolution there */
async function openErrand(f: ErrandFixture, d: ErrandSession, extra: object) {
  const values = errandReads(f, d);
  const awaiting = await d.lane(undefined, extra);
  expect(awaiting, JSON.stringify(awaiting)).toMatchObject({ state: "awaiting-change-request", nextAction: "open-change-request" });
  const opened = await follow(d, awaiting, { values, before: async result => result.state === "open" ? "stop" : undefined });
  expect(opened, JSON.stringify(opened)).toMatchObject({ state: "open", reservedSources: ["codex-pr"] });
  const resolved = await d.next(opened) ?? {};
  expect(resolved, JSON.stringify(resolved)).toMatchObject({ state: "ready", nextAction: "hosted-request",
    continuation: { argv: ["arc", "review", "hosted", "request", "-"], stdin: { provider: "codex-pr" } } });
  return { values, resolved };
}

async function mergeErrand(f: ErrandFixture, d: ErrandSession, ask: Printed, values: ReturnType<typeof errandReads>) {
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "request-approval" });
  expect(await d.next(ask, await values(ask))).toMatchObject({ state: "merged" });
  return f.mergedHead();
}

it.each([
  ["listed first", hostedFirst, {}],
  ["listed first and chosen explicitly", hostedFirst, chosen],
  ["chosen explicitly over a local one listed first", localFirst, chosen],
] as const)("reads an Errand first on its pull request where a hosted source is %s, and lands it", async (_selected, sources, choice) => {
  const f = await fullErrand({ sources });
  const d = f.session();
  const headSha = await d.approveChange("fix: land the fix");
  const { values, resolved } = await openErrand(f, d, choice);
  const verdict = await follow(d, resolved, { values, before: async (result) => {
    if (result.state === "requested") await f.reviewer.deliver(headSha);
    return undefined;
  } });
  expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  const { attempt, handle } = verdict as unknown as HostedVerdict;
  const ask = await d.act("merge", { completedPasses: handle.admission.logicalPass, attempts: [attempt] }, choice);
  expect(await mergeErrand(f, d, ask, values)).toBe(headSha);
  expect(d.gate).toEqual([{ kind: "change-gate" }]);
  expect(d.asks).toEqual([{ kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(d.entries()).toEqual(["review resolve", "review resolve"]);
  expect([preparedReads(d), await f.reviewer.requests()]).toEqual([0, 1]);
}, testTimeout);

it.each([
  ["listed first", "minor", hostedFirst, {}],
  ["chosen explicitly over a local one listed first", "minor", localFirst, chosen],
  ["listed first", "major", hostedFirst, {}],
] as const)("reads an Errand's fix with its local source after a hosted one, %s, found something %s", async (_selected, grade, sources, choice) => {
  const f = await fullErrand({ sources });
  const d = f.session();
  const first = await d.approveChange("fix: land the fix");
  const { values, resolved } = await openErrand(f, d, choice);
  const commit = commitsErrandFix(f, d);
  const read = await follow(d, resolved, { values, before: async (result) => {
    if (result.state === "requested") await f.reviewer.deliver(first, errandPath, grade === "major" ? "P1" : "P2");
    if (result.state === "awaiting-approval") {
      expect(result.payload, JSON.stringify(result)).toMatchObject({ provisionalPassAssessment: { fixReader: { kind: "local" } } });
    }
    return commit(result);
  } });
  expect(read, JSON.stringify(d.arms)).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  const fixHead = await f.head();
  expect(fixHead).not.toBe(first);
  let progress: LaneProgress = { completedPasses: 2, attempts: [{ sourceId: "delegated-agent", outcome: "clean",
    reviewOperationId: values.reads[0]?.operationId ?? "" }] };
  // the push waits for the fix's local read alone, and after a major finding the lane takes its next complete pass where the first ran
  const settled = await follow(d, await d.act("push", progress, choice), { values, before: async (result) => {
    if (result.state === "requested") await f.reviewer.deliver(fixHead);
    return undefined;
  } });
  expect(settled, JSON.stringify(settled)).toMatchObject(grade === "major" ? { state: "clean", nextAction: "complete" }
    : { state: "pass-complete", nextAction: "none" });
  if (grade === "major") {
    const { attempt, handle } = settled as unknown as HostedVerdict;
    progress = { completedPasses: handle.admission.logicalPass, attempts: [attempt] };
  }
  const ask = await d.act("merge", progress, choice);
  expect(await mergeErrand(f, d, ask, values)).toBe(fixHead);
  expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", "merge"]);
  expect(d.stops()).toEqual(["commit", "push", "commit", "push"]);
  expect([preparedReads(d), await f.reviewer.requests()]).toEqual([1, grade === "major" ? 2 : 1]);
}, testTimeout);

const chosenLocal = { invocation: { mode: "force", sourceId: "delegated-agent" } };
const chunked = { scopeSelection: { mode: "chunked", target: { repository: errandRepository, pullRequest: null, headSha: "a".repeat(40) } } };

it.each([
  ["waits for the local read chosen over a hosted one listed first", hostedFirst, chosenLocal, undefined],
  ["waits for the local read of a chunked scope, which no pull request takes", hostedFirst, chunked, undefined],
  ["waits for the local read listed first", localFirst, {}, undefined],
  ["leaves the read to the hosted source listed first", hostedFirst, {}, ["codex-pr"]],
  ["leaves the read to the hosted source chosen over a local one listed first", localFirst, chosen, ["codex-pr"]],
  ["leaves the read to the hosted source chosen over another listed first", ["coderabbit-pr", "codex-pr"], chosen, ["codex-pr"]],
  ["leaves the read to the hosted sources in the project's order", ["coderabbit-pr", "codex-pr"], {}, ["coderabbit-pr", "codex-pr"]],
] as const)("answers an Errand's push, which %s", async (_reader, sources, choice, deferredSources) => {
  const f = await fullErrand({ sources });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const act = await d.act("push", undefined, choice);
  if (deferredSources === undefined) {
    expect(act, JSON.stringify(act)).toMatchObject({ state: "closure-open", closure: { blockers: [{ kind: "code-read-owed",
      remedy: expect.stringContaining("arc review local prepare") }] } });
  } else expect(act, JSON.stringify(act)).toMatchObject({ state: "act-ready", nextAction: "push", deferredSources });
}, testTimeout);

it("opens an Errand's pull request with a request whose scope names its target, and resolves there", async () => {
  const f = await fullErrand({ sources: ["codex-pr"] });
  const d = f.session();
  const headSha = await d.approveChange("fix: land the fix");
  const target = { repository: errandRepository, pullRequest: null, headSha };
  const { resolved } = await openErrand(f, d, { scopeSelection: { mode: "whole-target", target } });
  expect(resolved.continuation).toMatchObject({ stdin: { target: { ...target, pullRequest: errandPull }, launch: { scope: "whole-target" } } });
}, testTimeout);

/** launch, publish and open the pull request, then request the read its status names */
async function openSingleton(f: Fixture, d: LandingDriver, choice: object) {
  // the session enters with its lane judgment, which names the hosted source where the Owner chose it
  await writeFile(join(f.cwd, ".git", "lanes.json"), JSON.stringify({ standard: { scopeMode: "whole-target", ...choice } }));
  const pending = await d.enter(f.prePublication);
  expect(pending, JSON.stringify(pending)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
    policy: { state: "awaiting-change-request", nextAction: "open-change-request" } });
  const values = reads(f, d, []);
  const launched = await d.next(pending, await values(pending)) ?? {};
  expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { owedCodeRead: { sources: expect.arrayContaining(["codex-pr"]) } } } });
  const published = await publish(d, await publicationAsk(f, d, pending));
  const opened = await follow(d, published, { values, before: async result => result.state === "open" ? "stop" : undefined });
  const status = await d.next(opened) ?? {};
  expect(status, JSON.stringify(status)).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
    action: { provider: "codex-pr" } });
  return { values, opened, requested: await d.enter(["review", "hosted", "request", "-"], status.action) };
}

it.each([
  ["listed first", hostedFirst, {}],
  ["chosen explicitly over a local one listed first", localFirst, chosen],
] as const)("reads a singleton first on its pull request where a hosted source is %s, and lands it", async (_selected, sources, choice) => {
  const f = await singleton({ sources });
  const { d, reviewer } = await passReviewed(f);
  const headSha = await f.head();
  const { values, opened, requested } = await openSingleton(f, d, choice);
  const verdict = await follow(d, requested, { values, before: async (result) => {
    if (result.state === "requested") await reviewer.deliver(headSha);
    return undefined;
  } });
  expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  expect(await mergeAtCheckpoint(f, d, await d.next(opened) ?? {})).toBe(headSha);
  expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "merge"]);
  expect(d.stops()).toEqual(["push"]);
  expect([preparedReads(d), await reviewer.requests()]).toEqual([0, 1]);
}, testTimeout);

/** read the first pull-request pass, whose one finding the Owner approves a fix for, through the fix's local read */
async function readSingletonFix(f: Fixture, landing: Awaited<ReturnType<typeof passReviewed>>, choice: object, grade: "minor" | "major") {
  const { d, reviewer } = landing;
  const first = await f.head();
  const { values, requested } = await openSingleton(f, d, choice);
  const commit = commitsFix(f, d);
  const read = await follow(d, requested, { values, before: async (result) => {
    if (result.state === "requested") await reviewer.deliver(first, changedPath, grade === "major" ? "P1" : "P2");
    if (result.state === "awaiting-approval") {
      expect(result.payload, JSON.stringify(result)).toMatchObject({ provisionalPassAssessment: { fixReader: { kind: "local" } } });
    }
    return commit(result);
  } });
  expect(read, JSON.stringify(d.arms)).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  return { values, fixHead: await f.head() };
}

it.each([
  ["listed first", "minor", "sensitive", hostedFirst, {}],
  ["chosen explicitly over a local one listed first", "minor", "sensitive", localFirst, chosen],
  // a routine change's terms close on clean reads of the fixes, whatever the pass found
  ["listed first", "major", "routine", hostedFirst, {}],
] as const)("reads a singleton's fix with its local source after a hosted one, %s, found something %s in a change of %s risk",
  async (_selected, grade, reviewRisk, sources, choice) => {
    const f = await singleton({ sources, reviewRisk });
    const landing = await passReviewed(f);
    const { d, reviewer } = landing;
    const { values, fixHead } = await readSingletonFix(f, landing, choice, grade);
    // publication is claimed, so the second workflow re-enters by the unit's name, which moves it to the fix head
    const claimed = await d.enter(["review", "pre-publication", slug]);
    const settled = await follow(d, claimed, { values, before: async result => result.state === "settled" ? "stop" : undefined });
    expect(await mergeAtCheckpoint(f, d, settled)).toBe(fixHead);
    expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "disposition", "merge"]);
    expect([preparedReads(d), await reviewer.requests()]).toEqual([1, 1]);
  }, testTimeout);

const bar = { completeProducerId: expect.any(String), critical: 0, major: 1 };
const passOwed = { kind: "code-read-owed", remedy: expect.stringContaining("another complete pass") };

it.each([
  ["listed first", "by the unit's name", hostedFirst, {}],
  ["listed first", "with its judgments", hostedFirst, {}],
  ["chosen explicitly over a local one listed first", "by the unit's name", localFirst, chosen],
  ["chosen explicitly over a local one listed first", "with its judgments", localFirst, chosen],
] as const)("takes a singleton's next complete pass on its pull request after a hosted source, %s, found something major, entered %s",
  async (_selected, entry, sources, choice) => {
    const f = await singleton({ sources });
    const landing = await passReviewed(f);
    const { d, reviewer } = landing;
    const { values, fixHead } = await readSingletonFix(f, landing, choice, "major");
    const approved = await publicationOf(f);
    // the fix reads clean, and publication moves to its head under the terms it was approved with
    const claimed = await d.enter(entry === "with its judgments" ? f.prePublication : ["review", "pre-publication", slug]);
    expect(claimed, JSON.stringify(claimed)).toMatchObject({ state: "act-ready", nextAction: "push", closure: { blockers: [], codeBar: bar } });
    expect(await publicationOf(f)).toEqual({ ...approved, headSha: fixHead });
    const reopened = await follow(d, claimed, { values, before: async result => result.state === "open" ? "stop" : undefined });
    const owed = await d.enter(["integrate", "checkpoint", slug], undefined, null);
    expect(owed, JSON.stringify(owed)).toMatchObject({ state: "blocked", detail: passOwed.remedy });
    const status = await d.next(reopened) ?? {};
    expect(status, JSON.stringify(status)).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
      action: { provider: "codex-pr", coverage: "complete", target: { headSha: fixHead } } });
    const verdict = await follow(d, await d.enter(["review", "hosted", "request", "-"], status.action), { values, before: async (result) => {
      if (result.state === "requested") await reviewer.deliver(fixHead);
      return undefined;
    } });
    expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
    expect(await mergeAtCheckpoint(f, d, await d.next(reopened) ?? {})).toBe(fixHead);
    expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "disposition", "merge"]);
    expect(d.stops()).toEqual(["push", "commit", "push"]);
    expect([preparedReads(d), await reviewer.requests()]).toEqual([1, 2]);
  }, testTimeout);

it.each([
  ["keeps the marks where the base took the same edits", true, "carried"],
  ["marks every criterion again where the fix changed the reviewed content", false, undefined],
] as const)("records a published fix's answers after code review is turned off, and %s", async (_marks, adopted, marking) => {
  const f = await singleton({ sources: hostedFirst });
  const { d, reviewer } = await passReviewed(f);
  const { values, requested } = await openSingleton(f, d, {});
  const reviewed = await f.head();
  const recorded = await follow(d, requested, { values, before: async (result) => {
    if (result.state === "requested") await reviewer.deliver(reviewed, changedPath, "P2");
    if (result.state === "ready-to-fix") {
      await writeFile(join(f.cwd, ".arc", "system", "arc-config.yml"), "branch.base: main\narchive.cadence: manual\n"
        + "storage.track_design_docs: none\nreview.standard_sources: []\n");
      await f.git("add", "-A");
      await d.commit("chore: turn code review off");
      await writeFile(join(f.cwd, "repair.ts"), "export const landed = false;\n");
      await f.git("add", "repair.ts");
      const fix = await d.commit("fix: correct the default");
      if (adopted) {
        await f.git("switch", "--detach", "refs/remotes/origin/main");
        await f.git("cherry-pick", `${reviewed}..${fix}`);
        await f.git("push", "origin", "HEAD:main");
        await f.git("switch", branch);
      }
    }
    return undefined;
  } });
  expect(recorded, JSON.stringify(d.arms)).toMatchObject({ mode: "review-launch", state: "recorded", payload: { launch: {
    postPublicationFixes: [{ shippedOutcomeChanged: false, addsDeferral: false }] } } });
  const { launch } = recorded.payload as { launch: { criteriaMarking?: string } };
  expect(launch.criteriaMarking).toBe(marking);
  expect("criteriaRead" in launch).toBe(!adopted);
  for (const read of ["codeRead", "owedCodeRead"]) expect(launch).not.toHaveProperty(read);
  expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "disposition"]);
  expect([preparedReads(d), await reviewer.requests()]).toEqual([0, 1]);
}, testTimeout);

it("lands a singleton whose last complete pass found something major on the Owner's accepted stop at the fix", async () => {
  const f = await singleton({ sources: hostedFirst });
  const landing = await passReviewed(f);
  const { d, reviewer } = landing;
  const { values, fixHead } = await readSingletonFix(f, landing, {}, "major");
  const claimed = await d.enter(["review", "pre-publication", slug]);
  const reopened = await follow(d, claimed, { values, before: async result => result.state === "open" ? "stop" : undefined });
  const offer = await d.enter(["review", "stop", "-"], { schemaVersion: 1, action: "offer" });
  expect(await d.next(offer, await values(offer)), JSON.stringify(offer)).toMatchObject({ state: "owner-accepted" });
  expect(await mergeAtCheckpoint(f, d, await d.next(reopened) ?? {})).toBe(fixHead);
  expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "disposition", "accepted-stop", "merge"]);
  expect(await reviewer.requests()).toBe(1);
}, testTimeout);

it("takes a published singleton's next complete pass with its local source after that source's later read found something major", async () => {
  const f = await singleton({ sources: localFirst });
  const { d, reviewer } = await passReviewed(f);
  const { pending } = await readsAt(f, d);
  const opened = await follow(d, await publish(d, await publicationAsk(f, d, pending)), { values: reads(f, d, []),
    before: async result => result.state === "open" ? "stop" : undefined });
  expect(await d.next(opened)).toMatchObject({ state: "settled" });
  await writeFile(join(f.cwd, changedPath), "export const landed = true;\nexport const later = 1;\n");
  await f.git("add", changedPath);
  await d.commit("Change the landed content after publication");
  // the difference's read finds something major, its fix reads clean, and the lane takes its next complete pass before the push
  const values = reads(f, d, ["findings"], { severity: "major" });
  const commit = commitsFix(f, d);
  const read = await follow(d, await d.enter(f.prePublication, undefined, null), { values, before: commit });
  expect(read, JSON.stringify(d.arms)).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  const fixHead = await f.head();
  const short = await d.enter(["review", "pre-publication", slug], undefined, null);
  expect(short, JSON.stringify(short)).toMatchObject({ state: "closure-open", nextAction: "finish-review", closure: { codeBar: bar } });
  // the later read was itself a complete pass, so the next is past the ceiling, and the printed re-entry carries the Owner's grant
  expect(short, JSON.stringify(short)).toMatchObject({ policy: { state: "approval-required" } });
  const granted = await d.next(short) ?? {};
  expect(granted, JSON.stringify(granted)).toMatchObject({ state: "closure-open", policy: { state: "ready", nextAction: "local-prepare" },
    continuation: { argv: ["arc", "review", "local", "prepare", "-"], stdin: { policyJudgment: { ceilingOverride: { nextPass: 4 } } } } });
  const complete = await follow(d, granted, { values });
  expect(complete, JSON.stringify(d.arms)).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  // the lane's progress moved, so the author returns with the same judgments
  const claimed = await d.enter(f.prePublication, undefined, null);
  const settled = await follow(d, claimed, { values, before: async result => result.state === "settled" ? "stop" : undefined });
  expect(await mergeAtCheckpoint(f, d, settled)).toBe(fixHead);
  expect(await reviewer.requests()).toBe(0);
}, testTimeout);

it("refuses an Errand's merge one complete pass short, and names the lane's next pass from the refusal", async () => {
  const f = await fullErrand({ sources: hostedFirst });
  const d = f.session();
  const first = await d.approveChange("fix: land the fix");
  const { values, resolved } = await openErrand(f, d, {});
  const commit = commitsErrandFix(f, d);
  await follow(d, resolved, { values, before: async (result) => {
    if (result.state === "requested") await f.reviewer.deliver(first, errandPath, "P1");
    return commit(result);
  } });
  const fixHead = await f.head();
  // the session pushes and asks for the merge itself, past the push act that would have named the pass
  await d.push(f.branch);
  const progress: LaneProgress = { completedPasses: 2, attempts: [{ sourceId: "delegated-agent", outcome: "clean",
    reviewOperationId: values.reads[0]?.operationId ?? "" }] };
  const short = await d.act("merge", progress);
  expect(short, JSON.stringify(short)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
    closure: { codeBar: bar, blockers: [passOwed] } });
  const verdict = await follow(d, short, { values, before: async (result) => {
    if (result.state === "requested") await f.reviewer.deliver(fixHead);
    return undefined;
  } });
  expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  const { attempt, handle } = verdict as unknown as HostedVerdict;
  const ask = await d.act("merge", { completedPasses: handle.admission.logicalPass, attempts: [attempt] });
  expect(await mergeErrand(f, d, ask, values)).toBe(fixHead);
  expect(await f.reviewer.requests()).toBe(2);
}, testTimeout);
