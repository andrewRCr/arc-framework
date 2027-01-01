/** the Owner answers a design unit's publication ask with another complete pass, which pre-publication stores once */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { criteriaFinding } from "../fixtures/review-report-input.js";
import { hostedCheckout, requestResult } from "../helpers/hosted-admission-e2e.js";
import { cleanCriteriaValues, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { follow } from "../helpers/landing-reads.js";
import { changedPath, marks, mergeAtCheckpoint, openThrough, passReviewed, publicationAsk, publicationOf, publish, publishApproved, reads, readsAt, recordFreshMarks,
  branch, singleton, type Fixture }
  from "../helpers/landing-singleton.js";
import { readResult } from "../helpers/review-closure-e2e.js";

// each case took 5 to 7 s on a macOS runner; hosted Windows runs landings like these about six times slower than Linux
const testTimeout = 240_000;
const owed = { state: "closure-open", nextAction: "finish-review",
  closure: { blockers: [expect.objectContaining({ kind: "additional-pass-owed" })] },
  policy: { state: "ready", nextAction: "local-prepare", payload: { coverage: "complete" } } };

async function heldPasses(f: Fixture) {
  const listed = await createReviewDecisionPort(f.store, f.owner).list();
  if (listed.status !== "complete") throw new Error("Expected complete decision history");
  return listed.records.filter(({ value }) => value.choice.kind === "held-additional-pass");
}

/** pre-publication entered again with the Owner's choice of another pass after a producer in its lane judgment */
async function choiceArgs(f: Fixture, precedingProducerId: string) {
  const at = f.prePublication.indexOf("--lanes") + 1;
  const lanes = join(f.cwd, ".git", "lanes-choice.json");
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target", additionalPassAuthorization: {
    headSha: await f.head(), precedingProducerId, completedPasses: 1, nextPass: 2 } } }));
  return f.prePublication.map((value, index) => index === at ? lanes : value);
}

async function atPublicationAsk() {
  const f = await singleton();
  const d = f.session();
  const { pending } = await readsAt(f, d);
  const ask = await publicationAsk(f, d, pending);
  const { producerId } = (ask.closure as { creditedLook: { producerId: string } }).creditedLook;
  return { f, d, pending, ask, producerId };
}

const returnTo = async (d: LandingDriver, args: string[], exit: number | null = 0) =>
  d.next(await d.enter(args, undefined, 1), cleanCriteriaValues(), exit) as Promise<Printed>;

it("stores the choice and the returned criteria read once, however often the same choice is given", async () => {
  const { f, d, producerId } = await atPublicationAsk();
  const args = await choiceArgs(f, producerId);
  const chosen = await returnTo(d, args);
  expect(chosen, JSON.stringify(chosen)).toMatchObject(owed);
  const holds = await heldPasses(f);
  const passes = await f.criteriaPasses();
  expect([holds.length, passes.length]).toEqual([1, 1]);
  // the read's record carries the Owner's answer at the ask that showed it
  expect(passes[0]?.pass).toMatchObject({ approvedBy: holds[0]?.value.decidedBy, approvedAt: holds[0]?.value.decidedAt, dispositions: [] });

  const repeated = await d.enter(args);
  expect(repeated, JSON.stringify(repeated)).toMatchObject(owed);
  expect([await heldPasses(f), await f.criteriaPasses()]).toEqual([holds, passes]);
}, testTimeout);

it("lands a held hosted pass at the same head as its completed local predecessor", async () => {
  const f = await singleton({ sources: ["delegated-agent", "codex-pr"] });
  const { d, reviewer } = await passReviewed(f);
  const { pending, headSha } = await readsAt(f, d);
  const ask = await publicationAsk(f, d, pending);
  const { producerId } = (ask.closure as { creditedLook: { producerId: string } }).creditedLook;
  const held = await returnTo(d, await choiceArgs(f, producerId));
  expect(held).toMatchObject(owed);

  const lost = { localCodeReaderUnavailable: true };
  const launched = await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "follow-up", ...lost }));
  expect(launched).toMatchObject({ payload: { launch: { owedCodeRead: { sources: ["codex-pr"] } } } });
  const again = await publicationAsk(f, d, held);
  const opened = await follow(d, await publish(d, again), { values: reads(f, d, []),
    before: async result => result.state === "open" ? "stop" : undefined });
  expect(await publicationOf(f)).toMatchObject({ headSha, sources: ["codex-pr"] });
  const { continuation } = opened;
  if (continuation === undefined) throw new Error("Expected the pull request's status command");
  const checkStatus = () => d.take({ ...continuation, argv: [
    ...continuation.argv, "--local-code-reader-unavailable",
  ] });
  const status = await checkStatus();
  expect(status).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
    action: { provider: "codex-pr", coverage: "complete", target: { headSha } } });

  const requested = await d.enter(["review", "hosted", "request", "-"], status?.action);
  expect(requested).toMatchObject({ state: "requested", handle: { admission: { logicalPass: 2 } } });
  await reviewer.deliver(headSha);
  expect(await d.next(requested)).toMatchObject({ state: "clean", nextAction: "complete",
    completion: { kind: "starting-point", startingPoint: { headSha } } });
  const publication = await d.enter(f.prePublication);
  expect(publication.closure).toMatchObject({ blockers: [] });
  expect(publication.closure).not.toHaveProperty("owedOnPullRequest");
  expect(await mergeAtCheckpoint(f, d, await checkStatus() ?? {})).toBe(headSha);
  expect(await reviewer.requests()).toBe(1);
}, testTimeout);

it("approves no publication with the choice, which leaves the verification task open", async () => {
  const { f, d, ask, producerId } = await atPublicationAsk();
  await returnTo(d, await choiceArgs(f, producerId));
  const refused = await d.enter(["publish", f.owner.name, "--json"], undefined, 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ status: "rejected", closure: { blockers: [
    expect.objectContaining({ kind: "additional-pass-owed" })] } });
  expect(ask.verificationTask).toMatchObject({ state: "open" });
  expect(await f.git("ls-remote", "origin", "refs/heads/feat/landed-unit")).toBe("");
}, testTimeout);

it("replays an ask entered again without a choice, storing nothing", async () => {
  const { f, d, pending, ask } = await atPublicationAsk();
  const again = await publicationAsk(f, d, pending);
  expect(again).toEqual(ask);
  expect([await heldPasses(f), await f.criteriaPasses()]).toEqual([[], []]);
}, testTimeout);

it("refuses a choice that follows another producer, storing neither it nor the criteria read", async () => {
  const { f, d } = await atPublicationAsk();
  const refused = await returnTo(d, await choiceArgs(f, "local-another-read"), 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ error: { code: "invalid-input",
    message: expect.stringContaining("does not follow the latest standing producer") } });
  expect([await heldPasses(f), await f.criteriaPasses()]).toEqual([[], []]);
}, testTimeout);

it("stores the choice after publication, where a local read left no pull-request pass reserved", async () => {
  const f = await singleton();
  const { d } = await passReviewed(f);
  const { pending } = await readsAt(f, d);
  await openThrough(d, await publish(d, await publicationAsk(f, d, pending)));
  const { producerId } = ((await d.enter(f.prePublication)).closure as { creditedLook: { producerId: string } }).creditedLook;
  expect(await d.enter(await choiceArgs(f, producerId))).toMatchObject(owed);
  expect(await heldPasses(f)).toHaveLength(1);
}, testTimeout);

it("says who reviewed the published head when another source is named, and leaves it settled", async () => {
  const f = await singleton({ sources: ["delegated-agent", "codex-pr"] });
  const { d } = await passReviewed(f);
  const { pending, headSha } = await readsAt(f, d);
  await openThrough(d, await publish(d, await publicationAsk(f, d, pending)));
  const status = (source: string) => d.enter(["review", "status", "--target",
    JSON.stringify({ repository: "owner/repo", headRef: branch, headSha }), "--source", source]);
  const detail = "No hosted review was reserved across publication.";
  expect(await status("delegated-agent")).toMatchObject({ state: "settled", routedObligation: { detail } });
  expect(await status("codex-pr")).toMatchObject({ state: "settled", routedObligation: {
    detail: `${detail} \`delegated-agent\` did this review, and naming \`codex-pr\` does not reopen it.` } });
}, testTimeout);

it("runs a held pass on the pull request where the launch at the head found that the local reader beside it cannot run", async () => {
  const f = await singleton({ sources: ["delegated-agent", "codex-pr"] });
  const { d, reviewer } = await passReviewed(f);
  const { pending } = await readsAt(f, d);
  const ask = await publicationAsk(f, d, pending);
  const { producerId } = (ask.closure as { creditedLook: { producerId: string } }).creditedLook;
  const held = await returnTo(d, await choiceArgs(f, producerId));
  expect(held, JSON.stringify(held)).toMatchObject({ ...owed, closure: { blockers: [
    expect.objectContaining({ kind: "additional-pass-owed", laterRead: { kind: "local", source: "delegated-agent" } })] } });
  await writeFile(join(f.cwd, changedPath), "export const landed = true;\nexport const more = 1;\n");
  await f.git("add", changedPath);
  await d.commit("fix: add the follow-up");

  // the session finds the local reader gone, and the launch it enters records that the pull request owes the pass
  const launched = await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "follow-up", localCodeReaderUnavailable: true }));
  expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { owedCodeRead: { sources: ["codex-pr"] } } } });
  // the criteria read was recorded with the choice, so the re-entry goes straight to the ask
  const again = await d.again(held) ?? {};
  expect(again, JSON.stringify(again)).toMatchObject({ closure: { blockers: [], owedOnPullRequest: {
    decisionKey: (await heldPasses(f))[0]?.reference.key, sources: ["codex-pr"] } } });
  const opened = await follow(d, await publishApproved(d, again), { values: reads(f, d, []),
    before: async result => result.state === "open" ? "stop" : undefined });
  const status = await d.next(opened) ?? {};
  expect(status, JSON.stringify(status)).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
    action: { provider: "codex-pr", coverage: "complete" } });
  const requested = await d.enter(["review", "hosted", "request", "-"], status.action);
  await reviewer.deliver(await f.head());
  expect(await d.next(requested)).toMatchObject({ state: "clean", nextAction: "complete" });
  await recordFreshMarks(d);
  expect(await mergeAtCheckpoint(f, d, await d.next(opened) ?? {})).toBe(await f.head());
}, testTimeout);

it("asks for no second grant at the limit where the criteria read alone has findings and the pass is already held", async () => {
  const f = await hostedCheckout(undefined, 1, "singleton");
  const requested = requestResult(await f.request({ launch: await f.launchInput() }));
  await f.deliverReceipt({});
  const finished = readResult(await f.awaitReview(requested.action), 0);
  expect(finished).toMatchObject({ state: "clean" });
  const launch = (await f.launches()).at(-1)?.value;
  const { rubric, pass, report } = adversarialPassFixture("criteria");
  const request = { schemaVersion: 1, source: { kind: "criteria", launchId: launch?.id,
    findings: [criteriaFinding("coverage:F1", "Exercise the missing condition.")], record: { rubric, pass, report, stopReason: null } } };
  const offer = async () => readResult(await f.respond(request), 0).payload.laneOffer.completePass;
  expect(await offer()).toMatchObject({ ceilingOverrideRequired: true, authorizationCommand: expect.any(String) });
  readResult(await f.status("--additional-pass", JSON.stringify({ target: f.action.target, lane: "standard", completedPasses: 1, nextPass: 2,
    basis: { kind: "producer", producerId: finished.attempt.reviewOperationId } })), 0);
  expect(await offer()).toEqual({ sources: ["codex-pr"], ceilingOverrideRequired: false });
}, testTimeout);
