/**
 * another complete review, taken within the limit, is stored once and runs in place of a read of the fixes.
 *
 * the Owner takes it in the findings ask where a fix would use it, and by the command the ask names where every finding
 * was declined. A refusal that leaves the choice unsaved says so.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import type { ReviewLaunch } from "../../src/lib/store/kinds/review/launch/schema.js";
import { namedCommand, type Printed } from "../helpers/landing-driver.js";
import { commitsErrandFix, errandPath, errandRepository, errandRoutingFacts, fullErrand, type ErrandFixture, type ErrandSession } from "../helpers/landing-errand.js";
import { follow, suppliedValues, type ReadScript } from "../helpers/landing-reads.js";
import { commitsFix, reads, singleton, type Fixture } from "../helpers/landing-singleton.js";

// a case took about 15 s on a Linux machine; hosted Windows runs landings like these about six times slower
const testTimeout = 240_000;
const major = { severity: "major" } as const;
const taken = { ...major, takesPassPastCeiling: true } as const;
const wholeRead = { argv: ["arc", "review", "local", "prepare", "-"], stdin: { coverageAdmission: { requestedCoverage: "complete" } } };
const passOwed = expect.objectContaining({ kind: "additional-pass-owed", decisionKey: expect.any(String) });

function errandReads(f: ErrandFixture, d: ErrandSession, local: ReadScript["local"], judgment: Partial<ReadScript>) {
  return suppliedValues(d, { ...judgment, local, path: errandPath, routingFacts: errandRoutingFacts,
    launch: () => d.launch([], { purpose: "follow-up" }) });
}

/** the stored choices of a complete pass, by kind and by the passes finished when each was taken */
async function choices(f: ErrandFixture | Fixture): Promise<{ kind: string; completedPasses?: number }[]> {
  const decisions = "decisions" in f ? await f.decisions() : await unitDecisions(f);
  return decisions.flatMap(({ choice }): { kind: string; completedPasses?: number }[] => choice.kind === "held-additional-pass" ? [{ kind: choice.kind, completedPasses: choice.completedPasses }]
    : choice.kind === "extra-pass" ? [{ kind: choice.kind }] : []);
}

async function unitDecisions({ store, owner }: Fixture) {
  const listed = await createReviewDecisionPort(store, owner).list();
  if (listed.status !== "complete") throw new Error(JSON.stringify(listed));
  return listed.records.map(({ value }) => value);
}

/** for each code read in turn, whether it is the review the Owner took */
const readsHeld = (launches: readonly ReviewLaunch[]) =>
  launches.flatMap(({ codeRead }) => codeRead === undefined ? [] : [codeRead.heldPass !== undefined]);
const stopAt = (...states: string[]) => async (result: Printed) => states.includes(result.state ?? "") ? "stop" as const : undefined;
const supplied = (result: Printed) => namedCommand(result)?.supply?.map(entry => entry.path.join("."));

it("runs the review an Errand's findings reply takes, in place of a read of the fix, and counts it", async () => {
  const f = await fullErrand({ ceiling: 2 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = errandReads(f, d, ["findings"], taken);
  const ask = await follow(d, await d.lane(), { values, before: stopAt("awaiting-approval") });
  expect(supplied(ask)).toEqual(["reply.groupIds", "reply.approval", "reply.conditionalNextPassAuthorization"]);
  const recorded = await follow(d, ask, { values,
    before: async result => result.state === "errand-advanced" ? "stop" : commitsErrandFix(f, d)(result) });
  expect(await choices(f)).toEqual([{ kind: "held-additional-pass", completedPasses: 1 }]);
  expect(recorded.continuation, JSON.stringify(recorded)).toMatchObject(wholeRead);

  // a session that never heard the answer is held by the stored choice
  const later = f.session();
  const push = await later.act("push", { completedPasses: 1, attempts: [] });
  expect(push, JSON.stringify(push)).toMatchObject({ state: "closure-open", closure: { blockers: expect.arrayContaining([passOwed]) } });

  // the second review finds something major too, so its ask shows the count at the limit and grants a third by name
  const second = errandReads(f, later, ["findings"], major);
  const atLimit = await follow(later, recorded, { values: second, before: stopAt("awaiting-approval") });
  expect(atLimit.payload, JSON.stringify(atLimit)).toMatchObject({ provisionalPassAssessment: { ceilingPassCount: 2, configuredMaxPasses: 2,
    laneOffer: { completePass: { ceilingOverrideRequired: true } } } });
  expect(supplied(atLimit)).toContain("reply.policyRequest.ceilingOverride");
  expect(await choices(f)).toEqual([{ kind: "held-additional-pass", completedPasses: 1 }]);
  expect(readsHeld(await f.launches())).toEqual([false, true]);
}, testTimeout);

it("takes the last review within the limit after a read of the fix found something else, asking for no grant", async () => {
  const f = await fullErrand({ ceiling: 2 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const recorded = await follow(d, await d.lane(), { values: errandReads(f, d, ["findings"], major),
    before: async result => result.state === "errand-advanced" ? "stop" : commitsErrandFix(f, d)(result) });
  const values = errandReads(f, d, ["findings"], taken);
  const ask = await follow(d, recorded, { values, before: stopAt("awaiting-approval") });
  // two reads are done, and only the first was a complete review
  expect(ask.payload, JSON.stringify(ask)).toMatchObject({ approvalPolicyBinding: { completedPasses: 2 }, provisionalPassAssessment: {
    ceilingPassCount: 1, configuredMaxPasses: 2, laneOffer: { completePass: { ceilingOverrideRequired: false } } } });
  expect(await d.next(ask, await values(ask))).toMatchObject({ state: "ready-to-fix" });
  expect(await choices(f)).toEqual([{ kind: "held-additional-pass", completedPasses: 2 }]);
}, testTimeout);

it("reads only the fix where the reply takes no further review, and the whole change once the Owner takes one after all", async () => {
  const f = await fullErrand({ ceiling: 2 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = errandReads(f, d, ["findings"], major);
  const recorded = await follow(d, await d.lane(), { values,
    before: async result => result.state === "errand-advanced" ? "stop" : commitsErrandFix(f, d)(result) });
  expect(recorded.continuation?.argv).toEqual(wholeRead.argv);
  expect(recorded.continuation?.stdin).not.toHaveProperty("coverageAdmission");
  expect(await choices(f)).toEqual([]);

  const target = { repository: errandRepository, pullRequest: null, headSha: await f.head() };
  const chosen = await d.lane({ completedPasses: 1, attempts: [] }, { additionalPassAuthorization: { target, lane: "standard",
    basis: { kind: "producer", producerId: values.reads[0]?.operationId ?? "" }, completedPasses: 1, nextPass: 2 } });
  expect(await choices(f)).toEqual([{ kind: "held-additional-pass", completedPasses: 1 }]);
  expect(await d.next(chosen, await values(chosen))).toMatchObject({ nextAction: "launch-review" });
  expect(readsHeld(await f.launches())).toEqual([false, true]);
}, testTimeout);

it("names the command that stores the review where every finding was declined, and owes it once stored", async () => {
  const f = await fullErrand({ ceiling: 2 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const base = errandReads(f, d, ["findings"], major);
  const declined = async (result: Printed) => {
    const given = await base(result);
    if (given.proposal === undefined) return given;
    const { findings, ...proposal } = given.proposal as { findings: object[] };
    return { ...given, proposal: { ...proposal, findings: findings.map(finding => ({ ...finding, disposition: "reject" })) },
      report: { ...given.report as object, tags: [] } };
  };
  const ask = await follow(d, await d.lane(), { values: declined, before: stopAt("awaiting-approval") });
  expect(supplied(ask)).toEqual(["reply.groupIds", "reply.approval"]);
  expect(ask.payload).toMatchObject({ provisionalPassAssessment: { laneOffer: { completePass: { ceilingOverrideRequired: false,
    authorizationCommand: "arc review resolve with additionalPassAuthorization in the request" } } } });
  await d.next(ask, await declined(ask));
  const producerId = base.reads[0]?.operationId ?? "";
  const progress = { completedPasses: 1, attempts: [{ sourceId: "delegated-agent", outcome: "findings", reviewOperationId: producerId }] };
  const target = { repository: errandRepository, pullRequest: null, headSha: await f.head() };
  const chosen = await d.lane(progress, { additionalPassAuthorization: { target, lane: "standard", basis: { kind: "producer", producerId },
    completedPasses: 1, nextPass: 2 } });
  expect(chosen.continuation, JSON.stringify(chosen)).toMatchObject({ argv: wholeRead.argv,
    stdin: { policyJudgment: { additionalPassAuthorization: { basis: { producerId } } } } });
  expect(await choices(f)).toEqual([{ kind: "held-additional-pass", completedPasses: 1 }]);
  expect(await f.session().act("push", progress)).toMatchObject({ state: "closure-open", closure: { blockers: expect.arrayContaining([passOwed]) } });
}, testTimeout);

it("refuses a review taken again after a stop ended it, and stores it by the command once the fix is recorded", async () => {
  const f = await fullErrand({ ceiling: 3 });
  const d = f.session();
  await d.approveChange("fix: land the fix");
  const values = errandReads(f, d, ["findings"], taken);
  const ask = await follow(d, await d.lane(), { values, before: stopAt("awaiting-approval") });
  const { source, proposal, report } = namedCommand(ask)?.stdin as { source: object; proposal: { findings: object[] }; report: object };
  const first = await d.next(ask, await values(ask)) as { payload: { dispositions: { dispositionSet: {
    dispositionSetId: string; findings: { findingId: string }[] } } } };
  const { dispositionSetId, findings } = first.payload.dispositions.dispositionSet;
  const keyOf = async (kind: string) => (await f.decisions()).find(({ choice }) => choice.kind === kind)?.key;
  const offer = await d.enter(["review", "stop", "-"], { schemaVersion: 1, action: "offer", terms: { fixes: [], heldPass: await keyOf("held-additional-pass"),
    withdrawals: [{ kind: "code", dispositionSetId, findingIds: findings.map(({ findingId }) => findingId) }] } });
  await d.enter(["review", "stop", "-"], { schemaVersion: 1, action: "accept", offerReference: (offer.payload as { offerReference: string }).offerReference,
    judgment: { mode: "owner-accepted", covers: "The remaining review.", reason: "Stop here." } });

  // the same findings are answered afresh, and the answer takes the review the stop ended
  const again = await d.enter(["review", "respond", "-"], { schemaVersion: 1, source, report, proposal: { ...proposal,
    findings: proposal.findings.map(finding => ({ ...finding, rationale: "New evidence confirms the wrong default." })) },
    supersedes: { predecessorDispositionSetId: dispositionSetId, expectedFixPaths: [] } });
  const answer = await values(again);
  const refused = await d.next(again, answer, 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ error: { code: "invalid-input", message: expect.stringContaining("was ended by a stop") } });
  expect(await choices(f)).toHaveLength(1);

  const approved = await d.next(again, { ...answer, "reply.conditionalNextPassAuthorization": undefined });
  expect(approved).toMatchObject({ state: "ready-to-fix" });
  await follow(d, approved ?? {}, { values, before: async result => result.state === "errand-advanced" ? "stop" : commitsErrandFix(f, d)(result) });
  const target = { repository: errandRepository, pullRequest: null, headSha: await f.head() };
  const chosen = await d.lane({ completedPasses: 1, attempts: [] }, { additionalPassAuthorization: { target, lane: "standard",
    basis: { kind: "accepted-stop", decisionKey: await keyOf("accepted-stop") }, completedPasses: 1, nextPass: 2 } });
  expect(await choices(f)).toHaveLength(2);
  expect(await d.next(chosen, await values(chosen))).toMatchObject({ nextAction: "launch-review" });
  expect(readsHeld(await f.launches())).toEqual([false, true]);
}, testTimeout);

it("says when pre-publication leaves the choice unsaved, and stores it once the fixes are recorded", async () => {
  const f = await singleton({ maxPasses: 2 });
  const d = f.session();
  const values = reads(f, d, ["findings"], major);
  const fixing = await follow(d, await d.enter(f.prePublication), { values, before: stopAt("ready-to-fix") });
  const withChoice = async (precedingProducerId = values.reads[0]?.operationId ?? "") => {
    const lanes = join(f.cwd, ".git", "lanes-choice.json");
    await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target", additionalPassAuthorization: {
      headSha: await f.head(), precedingProducerId, completedPasses: 1, nextPass: 2 } } }));
    const at = f.prePublication.indexOf("--lanes") + 1;
    return f.prePublication.map((value, index) => index === at ? lanes : value);
  };
  const unsaved = expect.stringContaining("The complete review chosen in this call was not saved.");
  const refused = await d.enter(await withChoice(), undefined, 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ error: { code: "review-closure-open", message: unsaved } });
  expect(await choices(f)).toEqual([]);
  expect(await d.enter(f.prePublication, undefined, 1)).toMatchObject({ error: { message: expect.not.stringContaining("not saved") } });

  await follow(d, fixing, { values, before: async result => result.state === "singleton-advanced" ? "stop" : commitsFix(f, d)(result) });
  const misplaced = await d.enter(await withChoice("local-another-read"), undefined, 1);
  expect(misplaced, JSON.stringify(misplaced)).toMatchObject({ error: { code: "invalid-input", message: unsaved } });
  expect(await choices(f)).toEqual([]);
  const held = await d.enter(await withChoice());
  expect(await choices(f)).toEqual([{ kind: "held-additional-pass", completedPasses: 1 }]);
  expect(await d.next(held, await values(held))).toMatchObject({ nextAction: "launch-review" });
  expect(readsHeld((await listReviewLaunches(f.store, f.owner)).map(({ value }) => value))).toEqual([false, true]);
}, testTimeout);
