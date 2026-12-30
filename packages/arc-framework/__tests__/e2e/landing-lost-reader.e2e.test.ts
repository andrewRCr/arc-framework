/** a fix whose approved local reader is lost before its read returns to the Owner, never to a hosted pass on its own */
import { expect, it } from "vitest";

import { criteriaFinding } from "../fixtures/review-report-input.js";
import { cleanCriteriaValues, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { commitsErrandFix, errandPath, errandRoutingFacts, fullErrand, type LaneProgress } from "../helpers/landing-errand.js";
import { follow, ownerApproval, suppliedValues } from "../helpers/landing-reads.js";
import { changedPath, commitsFix, marks, mergeAtCheckpoint, passReviewed, publicationAsk, publish, reads, singleton }
  from "../helpers/landing-singleton.js";
import type { Continuation } from "../helpers/review-continuation-walk.js";
import { timeLimit } from "../helpers/time-limit.js";

// each case took 15 to 30 s on a macOS runner; hosted Windows runs landings like these about six times slower than Linux
const testTimeout = timeLimit("derived332526ms");
const sources = ["delegated-agent", "codex-pr"];
const lost = { localCodeReaderUnavailable: true } as const;

/** submit the verified fix the release names, saying that the reader the ask showed can no longer run */
async function submitWithoutReader(d: LandingDriver, release: Printed, values: (result: Printed) => Promise<Record<string, unknown>>) {
  const { stdin } = release.continuation as { stdin: object };
  // only the session knows the reader is gone, so it adds that to the request the release names
  const { "verifiedFix.checkResult": checkResult } = await values(release);
  return d.enter(["review", "respond", "-"], { ...stdin, ...lost, verifiedFix: { checkResult } });
}

const offeredFix = { argv: ["arc", "review", "stop", "-"], stdin: { action: "offer", terms: { withdrawals: [],
  fixes: [{ kind: "code", dispositionSetId: expect.any(String), findingIds: [expect.any(String)] }] } } };

/** an Errand whose hosted pass found something, stopped at the ask or once the fix approved for the local reader is committed */
async function errandFix(until: "awaiting-approval" | "ready-to-fix") {
  const f = await fullErrand({ sources });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = suppliedValues(d, { local: [], path: errandPath, routingFacts: errandRoutingFacts,
    launch: () => d.launch([], { purpose: "follow-up" }) });
  // the first look runs on the pull request, and the local reader is back when its findings are answered
  const opened = await follow(d, await d.act("push", undefined, lost), { values, before: async result => result.state === "open" ? "stop" : undefined });
  const commit = commitsErrandFix(f, d);
  const reached = await follow(d, opened, { values, before: async (result) => {
    if (result.state === "requested") await f.reviewer.deliver(await f.head(), errandPath);
    if (result.state === "awaiting-approval") {
      expect(result.payload).toMatchObject({ provisionalPassAssessment: { fixReader: { kind: "local" } } });
    }
    await commit(result);
    return result.state === until ? "stop" : undefined;
  } });
  expect(reached, JSON.stringify(reached)).toMatchObject({ state: until });
  return { f, d, values, reached };
}

it("refuses an approval that says the reader the ask showed is gone, so the ask shows the one that replaces it", async () => {
  const { f, d, values, reached: ask } = await errandFix("awaiting-approval");
  const supplied = await values(ask);
  const { stdin } = ask.continuation as unknown as { stdin: { reply: { policyRequest: object } } };
  // no printed step asks for the lost reader here, so the session adds it to the printed request by hand
  const refused = await d.enter(["review", "respond", "-"], { ...stdin, reply: { ...stdin.reply, groupIds: supplied["reply.groupIds"],
    approval: supplied["reply.approval"], postPublicationFixAnswers: supplied["reply.postPublicationFixAnswers"],
    policyRequest: { ...stdin.reply.policyRequest, ...lost } } }, 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ error: { message:
    expect.stringContaining("Reissue the proposal with localCodeReaderUnavailable") } });
  expect(await f.reviewer.requests()).toBe(1);
}, testTimeout);

it.each(["accepts the stop", "takes the complete hosted pass"] as const)(
  "returns an Errand's fix to the Owner when its approved reader is lost, and the Owner %s", async choice => {
    const { f, d, values, reached: release } = await errandFix("ready-to-fix");
    const advanced = await submitWithoutReader(d, release, values);
    expect(advanced, JSON.stringify(advanced)).toMatchObject({ state: "errand-advanced", continuation: offeredFix,
      retry: { argv: ["arc", "review", "hosted", "request", "-"], stdin: { vehicle: { kind: "errand" }, coverage: "complete",
        launch: { purpose: "follow-up", ...lost } } } });
    await d.push(f.branch);
    let progress: LaneProgress = { completedPasses: 1, attempts: [] };
    if (choice === "accepts the stop") {
      const offer = await d.next(advanced) ?? {};
      expect(await d.next(offer, await values(offer))).toMatchObject({ state: "owner-accepted", nextAction: "none" });
    } else {
      const requested = await d.again(advanced) ?? {};
      expect(requested, JSON.stringify(requested)).toMatchObject({ state: "requested" });
      await f.reviewer.deliver(await f.head());
      const verdict = await d.next(requested) as unknown as { attempt: LaneProgress["attempts"][number] };
      expect(verdict, JSON.stringify(verdict)).toMatchObject({ state: "clean", nextAction: "complete" });
      progress = { completedPasses: 2, attempts: [verdict.attempt] };
    }
    const ask = await d.act("merge", progress, lost);
    expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "request-approval", closure: { blockers: [] } });
    expect(await d.next(ask, await values(ask))).toMatchObject({ state: "merged" });
    expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", ...(choice === "accepts the stop" ? ["accepted-stop"] : []), "merge"]);
  }, testTimeout);

it("returns a published design unit's fix to the Owner, whose hosted pass its launch at the fix head owes", async () => {
  const f = await singleton({ sources });
  const { d, reviewer } = await passReviewed(f);
  const values = reads(f, d, []);
  const pending = await d.enter(f.prePublication);
  await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk", ...lost }));
  const opened = await follow(d, await publish(d, await publicationAsk(f, d, pending)), { values,
    before: async result => result.state === "open" ? "stop" : undefined });
  const commit = commitsFix(f, d);
  const deliver = async (result: Printed, finding?: string) => {
    if (result.state === "requested") await reviewer.deliver(await f.head(), finding);
    return undefined;
  };
  const release = await follow(d, await d.enter(["review", "hosted", "request", "-"], (await d.next(opened) ?? {}).action), { values,
    before: async (result) => {
      if (result.state !== "ready-to-fix") return deliver(result, changedPath);
      await commit(result);
      return "stop";
    } });
  const advanced = await submitWithoutReader(d, release, values);
  expect(advanced, JSON.stringify(advanced)).toMatchObject({ state: "singleton-advanced", continuation: offeredFix,
    retry: { argv: ["arc", "review", "launch", "-"], stdin: { purpose: "follow-up", ...lost } } });

  const { sizedAt, marks: marked } = await d.launch(marks) as { sizedAt?: unknown; marks: unknown };
  const launched = await d.again(advanced, { sizedAt, marks: marked }) ?? {};
  expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { owedCodeRead: { sources: ["codex-pr"] } } } });
  const reopened = await follow(d, launched, { values, before: async result => result.state === "open" ? "stop" : undefined });
  const requested = await d.enter(["review", "hosted", "request", "-"], (await d.next(reopened) ?? {}).action);
  expect(await follow(d, requested, { values, before: result => deliver(result) })).toMatchObject({ state: "clean" });
  expect(await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "marks-only" })))
    .toMatchObject({ payload: { criteriaMarks: "re-marked" } });
  expect(await mergeAtCheckpoint(f, d, await d.next(reopened) ?? {})).toBe(await f.head());
  expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "disposition", "merge"]);
}, testTimeout);

it("carries that no local reader can run through a criteria fix alone, into the launch that owes its code read", async () => {
  const f = await singleton({ sources });
  const d = f.session();
  const pending = await d.enter(f.prePublication);
  await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk", ...lost }));
  const unfinished = await d.again(pending, {}, 1) ?? {};
  const ask = await d.take(unfinished.findingsRemedy as Continuation, { ...lost,
    "source.record": { ...cleanCriteriaValues(), report: "Major C1: the empty case is not landed." },
    "source.findings": [criteriaFinding("coverage:F1", "Land the empty case.")],
    groups: [{ groupId: "coverage", read: "criteria", title: "Coverage", findingIds: ["coverage:F1"] }] }) ?? {};
  expect(ask.payload, JSON.stringify(ask)).toMatchObject({ codeRead: { kind: "owed", sources: ["codex-pr"] },
    criteriaFixRead: { criteria: "bounded", code: null },
    dispositionReportText: expect.stringContaining("**Code read** · owed on the pull request by codex-pr") });
  const report = (ask.payload as { dispositionReportText: string }).dispositionReportText;
  expect(report).toContain("After the fix: a bounded criteria read and no code read.");
  expect(report).not.toMatch(/local code read|accepted stop|skipped/i);
  expect(ask.payload).not.toHaveProperty("stopPreview");
  expect(ask.payload).not.toHaveProperty("stopOffer");
  expect(ask.payload).not.toHaveProperty("stopUnavailable");
  const release = await d.next(ask, { "reply.groupIds": ["coverage"], "reply.approval": ownerApproval }) ?? {};
  expect(release, JSON.stringify(release)).toMatchObject({ state: "ready-to-fix", continuation: {
    argv: ["arc", "review", "launch", "-"], stdin: { purpose: "follow-up", ...lost } } });
  await commitsFix(f, d)(release);
  const bounded = await d.next(release, await reads(f, d, [])(release)) ?? {};
  expect(bounded, JSON.stringify(bounded)).toMatchObject({ payload: { launch: { criteriaRead: { fixesOf: 1 },
    owedCodeRead: { sources: ["codex-pr"] } } } });
}, testTimeout);

it("offers the stop, and its return, where an Errand's fix has no reader left at all", async () => {
  const f = await fullErrand();
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = suppliedValues(d, { local: ["findings"], path: errandPath, routingFacts: errandRoutingFacts,
    launch: () => d.launch([], { purpose: "follow-up" }) });
  const commit = commitsErrandFix(f, d);
  const release = await follow(d, await d.lane(), { values, before: async (result) => {
    await commit(result);
    return result.state === "ready-to-fix" ? "stop" : undefined;
  } });
  const advanced = await submitWithoutReader(d, release, values);
  expect(advanced, JSON.stringify(advanced)).toMatchObject({ state: "errand-advanced", continuation: offeredFix,
    retry: { argv: ["arc", "review", "resolve", "-"], stdin: lost } });
  const offer = await d.next(advanced) ?? {};
  expect(await d.next(offer, await values(offer))).toMatchObject({ state: "owner-accepted", nextAction: "none" });
  expect(await d.again(advanced)).toMatchObject({ state: "owner-accepted", nextAction: "none" });
  expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", "accepted-stop"]);
}, testTimeout);

it("keeps an unpublished design unit's hosted pass beside the stop, through the launch that owes it on the pull request", async () => {
  const f = await singleton({ sources });
  const d = f.session();
  const commit = commitsFix(f, d);
  const values = reads(f, d, ["findings"]);
  const release = await follow(d, await d.enter(f.prePublication), { values, before: async (result) => {
    await commit(result);
    return result.state === "ready-to-fix" ? "stop" : undefined;
  } });
  const advanced = await submitWithoutReader(d, release, values);
  expect(advanced, JSON.stringify(advanced)).toMatchObject({ state: "singleton-advanced", continuation: offeredFix,
    retry: { argv: ["arc", "review", "launch", "-"], stdin: { purpose: "follow-up", ...lost } } });
  const { sizedAt, marks: marked } = await d.launch(marks) as { sizedAt?: unknown; marks: unknown };
  expect(await d.again(advanced, { sizedAt, marks: marked })).toMatchObject({ payload: { launch: { owedCodeRead: { sources: ["codex-pr"] } } } });
  // publication is not held for a read only the pull request can run
  expect(await d.enter(f.prePublication)).toMatchObject({ state: "act-ready", nextAction: "publish",
    landingReads: { code: { state: "owed-on-pull-request", sources: ["codex-pr"] } } });
}, testTimeout);

it("sends the pass past the ceiling that an Errand's approval took to its pull request when the local reader is lost, asking nothing", async () => {
  const f = await fullErrand({ sources, ceiling: 1 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = suppliedValues(d, { local: ["findings"], severity: "major", takesPassPastCeiling: true, path: errandPath,
    routingFacts: errandRoutingFacts, launch: () => d.launch([], { purpose: "follow-up" }) });
  const commit = commitsErrandFix(f, d);
  const release = await follow(d, await d.lane(), { values, before: async (result) => {
    await commit(result);
    return result.state === "ready-to-fix" ? "stop" : undefined;
  } });
  const fixHead = await f.head();
  // the Owner took a complete pass, which the hosted source runs as well, so the lost reader returns nothing to the Owner
  const advanced = await submitWithoutReader(d, release, values);
  const opened = await follow(d, advanced, { values, before: async result => result.state === "open" ? "stop" : undefined });
  expect(opened, JSON.stringify(d.arms)).toMatchObject({ state: "open" });
  const verdict = await follow(d, await d.act("merge", { completedPasses: 1, attempts: [] }, lost), { values, before: async (result) => {
    if (result.state === "requested") await f.reviewer.deliver(fixHead);
    return undefined;
  } }) as unknown as { attempt: LaneProgress["attempts"][number] };
  expect(verdict, JSON.stringify(d.arms)).toMatchObject({ state: "clean", nextAction: "complete" });
  const ask = await d.act("merge", { completedPasses: 2, attempts: [verdict.attempt] }, lost);
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "request-approval", closure: { blockers: [] } });
  expect(d.asks.map(entry => entry.kind)).toEqual(["disposition"]);
  expect(await f.reviewer.requests()).toBe(1);
}, testTimeout);
