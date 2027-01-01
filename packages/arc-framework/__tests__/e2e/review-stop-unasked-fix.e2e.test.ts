/** an accepted stop that ends the criteria read of a fix made after publication, which no finding asked for */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { AcceptedReviewRiskSchema, describeAcceptedReviewRisk } from "../../src/lib/store/kinds/review/decision/accepted-stop-schema.js";
import { criteriaFinding, withReviewReport } from "../fixtures/review-report-input.js";
import { cleanCriteriaValues, cleanResult, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { fullErrand } from "../helpers/landing-errand.js";
import { changedPath, marks, openThrough, publicationAsk, publish, publishApproved, readsAt, recordFreshMarks, singleton, slug, type Fixture } from "../helpers/landing-singleton.js";
import { localPrepareRequest, type LocalPreparePayload } from "../helpers/review-protocol.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";

// hosted Windows runs these about six times slower than Linux
const testTimeout = 360_000;
const fixId = "longer-time-limit";
const answerTo = (id: string) => ({ fixId: id, shippedOutcomeChanged: true, addsDeferral: false });
const words = { "judgment.covers": "The time limit fix.", "judgment.reason": "The fix changes one number." };
const declined = { state: "skipped", reason: "owner-accepted" };

async function publishedUnit() {
  const f = await singleton(), d = f.session();
  const { pending } = await readsAt(f, d);
  await openThrough(d, await publish(d, await publicationAsk(f, d, pending)));
  return { f, d };
}

async function commitFix(f: Fixture, limit = 2) {
  await writeFile(join(f.cwd, changedPath), `export const landed = true;\nexport const limit = ${String(limit)};\n`);
  await f.git("commit", "-am", "Raise the time limit");
}

const offer = (d: LandingDriver, terms: object, exit = 0) =>
  d.enter(["review", "stop", "-"], { schemaVersion: 1, action: "offer", terms: { fixes: [], withdrawals: [], ...terms } }, exit);

async function accept(d: LandingDriver, ids: string[]) {
  const accepted = await d.next(await offer(d, { unaskedFixes: ids }), { ...words, "judgment.postPublicationFixes": ids.map(answerTo) });
  expect(accepted, JSON.stringify(accepted)).toMatchObject({ state: "owner-accepted", payload: { acceptedRisk: { unaskedFixes: ids } } });
  return accepted;
}

async function launchFor(d: LandingDriver, ids: string[]) {
  const launched = await d.enter(["review", "launch", "-"],
    { ...await d.launch(marks, { purpose: "follow-up" }), postPublicationFixes: ids.map(answerTo) });
  return (launched.payload as { launch: Record<string, unknown> }).launch;
}

/** a criteria read after publication whose one finding the Owner approved a fix for */
async function approvedCriteriaFix(d: LandingDriver, findingId: string) {
  const walk = await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk" }));
  const launchId = (walk.payload as { launch: { id: string } }).launch.id;
  const proposal = { schemaVersion: 1, source: { kind: "criteria", launchId, record: cleanCriteriaValues(),
    findings: [criteriaFinding(findingId, "Land the empty case.")] } };
  const asked = await d.enter(["review", "respond", "-"], proposal);
  const { reference, revision } = (asked.payload as { ask: { reference: string; revision: number } }).ask;
  const released = await d.enter(["review", "respond", "-"], { ...proposal, reply: { action: "approve", reference, revision,
    groupIds: ["criteria"], approval: { approvedBy: "test-user", approvedAt: "2026-12-23T15:00:00Z" },
    postPublicationFixAnswers: [{ read: "criteria", findingId, shippedOutcomeChanged: true, addsDeferral: false }] } });
  expect(released).toMatchObject({ state: "ready-to-fix", payload: { criteriaRecord: { key: { number: 2 } } } });
  return { kind: "criteria", pass: 2, findingIds: [findingId] };
}

const blockersOf = (result: Printed) => (result.closure as { blockers: { kind: string; remedy?: string }[] }).blockers;
const unfinished = (launchId: unknown) => expect.objectContaining({ kind: "criteria-read-unfinished", launchId });

it.each(["before", "after"] as const)("ends the criteria read of a fix the stop names, accepted %s the fix's launch", async (order) => {
  const { f, d } = await publishedUnit();
  await commitFix(f);
  if (order === "after") {
    const launch = await launchFor(d, [fixId]);
    expect(launch).toHaveProperty("criteriaRead");
    const blockers = blockersOf(await d.enter(f.prePublication, undefined, 1));
    expect(blockers.map(({ kind }) => kind).sort()).toEqual(["code-read-owed", "criteria-read-unfinished"]);
    expect(blockers).toContainEqual(unfinished(launch.id));
    expect(blockers.find(({ kind }) => kind === "criteria-read-unfinished")?.remedy).toContain(JSON.stringify({ fixes: [], withdrawals: [], unaskedFixes: [fixId] }));
  }

  const offered = await offer(d, { unaskedFixes: [fixId] });
  const { fixTerms } = offered.disclosure as { fixTerms: string };
  expect(offered).toMatchObject({ state: "offered", disclosure: { fixTerms: expect.stringContaining(`only because of ${fixId}`) } });
  expect(fixTerms).toContain("one for a changed design or criterion that the author has not marked again");
  if (order === "before") {
    const reading = await d.cli(["review", "stop", "-"], { schemaVersion: 1, action: "offer", terms: { fixes: [], withdrawals: [], unaskedFixes: [fixId] } });
    expect(reading.stdout).toContain(fixTerms);
    const { offerReference } = offered.payload as { offerReference: string };
    const unanswered = await d.enter(["review", "stop", "-"], { schemaVersion: 1, action: "accept", offerReference,
      judgment: { mode: "owner-accepted", covers: words["judgment.covers"], reason: words["judgment.reason"] } }, 1);
    expect(unanswered).toMatchObject({ error: { message: expect.stringContaining(fixId) },
      remedy: { text: expect.stringContaining("judgment.postPublicationFixes") } });
  }
  const { acceptedRisk } = (await accept(d, [fixId]))?.payload as { acceptedRisk: unknown };
  // it says what was accepted, since the read may have finished all the same
  expect(describeAcceptedReviewRisk(AcceptedReviewRiskSchema.parse(acceptedRisk))).toContain(`This stop waives the criteria read of these fixes — ${fixId}.`);
  if (order === "before") {
    const launch = await launchFor(d, [fixId]);
    expect(launch).toMatchObject({ skippedReads: expect.arrayContaining([{ read: "criteria", reason: "owner-accepted" }]) });
    expect(launch).not.toHaveProperty("criteriaRead");
  }

  const settled = await d.enter(f.prePublication);
  expect(settled, JSON.stringify(settled)).toMatchObject({ state: "act-ready", nextAction: "push", landingReads: { criteria: declined } });
  // the launch carries the author's marks for this head, so the landing owes no others
  await f.git("push", "origin", "HEAD");
  const ready = await d.enter(["integrate", "checkpoint", slug]);
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval",
    reviewFacts: { landingFixes: { fixes: [answerTo(fixId)] } }, payload: { landingReads: { criteria: declined } } });
}, testTimeout);

it("records the two answers of a fix that no launch follows, and still owes the author's marks", async () => {
  const { f, d } = await publishedUnit();
  await commitFix(f);
  const misnamed = await d.next(await offer(d, { unaskedFixes: [fixId] }),
    { ...words, "judgment.postPublicationFixes": [answerTo(fixId), answerTo("other-fix")] }, 1);
  expect(misnamed).toMatchObject({ error: { code: "invalid-input", message: expect.stringContaining("answers for other-fix") } });
  await accept(d, [fixId]);
  expect(await d.enter(f.prePublication)).toMatchObject({ state: "act-ready", nextAction: "push" });
  await f.git("push", "origin", "HEAD");
  const unmarked = await d.enter(["integrate", "checkpoint", slug], undefined, null);
  expect(unmarked).toMatchObject({ state: "blocked", payload: { closure: { blockers: [{ kind: "criteria-marks-owed" }] } } });
  await recordFreshMarks(d);
  expect(await d.enter(["integrate", "checkpoint", slug])).toMatchObject({ state: "ready",
    reviewFacts: { landingFixes: { fixes: [answerTo(fixId)] } } });
}, testTimeout);

it("leaves the criteria read owed where the launch also holds a fix the stop doesn't name", async () => {
  const { f, d } = await publishedUnit();
  await commitFix(f);
  const launch = await launchFor(d, [fixId, "second-fix"]);
  await accept(d, [fixId]);
  expect(blockersOf(await d.enter(f.prePublication, undefined, 1))).toEqual([unfinished(launch.id)]);
  await accept(d, [fixId, "second-fix"]);
  expect(await d.enter(f.prePublication)).toMatchObject({ state: "act-ready", nextAction: "push" });
}, testTimeout);

it.each(["before", "after"] as const)("leaves the read a changed design owes, accepted %s the launch", async (order) => {
  const { f, d } = await publishedUnit();
  await commitFix(f);
  const identity = SlugSchema.parse("test-user"), reference = recordReferences["work-item/spec"](f.owner);
  const spec = await readStoreRecord(f.cwd, identity, reference);
  await seedStore(f.cwd, identity, [{ reference, expected: spec.version, content: `${spec.content}\nThe limit is two.\n` }]);
  if (order === "before") await accept(d, [fixId]);
  const launch = await launchFor(d, [fixId]);
  expect(launch).toHaveProperty("criteriaRead");
  if (order === "after") await accept(d, [fixId]);
  const blockers = blockersOf(await d.enter(f.prePublication, undefined, 1));
  expect(blockers).toEqual([unfinished(launch.id)]);
  expect(blockers[0]?.remedy).not.toContain("unaskedFixes");
}, testTimeout);

it.each(["before", "after"] as const)("leaves the read a changed criterion owes once the author alone marked it again, accepted %s the launch", async (order) => {
  const { f, d } = await publishedUnit();
  const identity = SlugSchema.parse("test-user"), reference = recordReferences["work-item/task-list"](f.owner);
  const list = await readStoreRecord(f.cwd, identity, reference);
  await seedStore(f.cwd, identity, [{ reference, expected: list.version,
    content: list.content.replace("Land the content.", "Land the content twice.") }]);
  const { sizedAt: previousSizing } = await d.launch(marks);
  await commitFix(f);
  await d.enter(["review", "launch", "-"], { ...await d.launch(marks, { purpose: "marks-only" }), previousSizing });
  if (order === "before") await accept(d, [fixId]);
  const launch = await launchFor(d, [fixId]);
  expect(launch).toHaveProperty("criteriaRead");
  if (order === "after") await accept(d, [fixId]);
  expect(blockersOf(await d.enter(f.prePublication, undefined, 1))).toContainEqual(unfinished(launch.id));
}, testTimeout);

it("keeps the read of a criteria fix the stop doesn't name, where its launch also holds one the stop ends", async () => {
  const { f, d } = await publishedUnit();
  const { pass, findingIds } = await approvedCriteriaFix(d, "empty-case");
  await commitFix(f);
  await accept(d, [fixId]);
  const launched = await d.enter(["review", "launch", "-"], { ...await d.launch(marks, { purpose: "follow-up" }),
    criteriaFixWitness: { pass, findingIds }, postPublicationFixes: [answerTo(fixId)] });
  expect(launched).toMatchObject({ payload: { launch: { skippedReads: [{ read: "criteria", reason: "owner-accepted" }] } } });
  expect(blockersOf(await d.enter(f.prePublication, undefined, 1))).toEqual([expect.objectContaining({ kind: "criteria-fix-read-owed", findingIds })]);
}, testTimeout);

it("keeps a finding's fix and a fix no finding asked for to their own terms", async () => {
  const { f, d } = await publishedUnit();
  const findingId = "empty-case", fix = await approvedCriteriaFix(d, findingId);
  const misnamed = await offer(d, { unaskedFixes: [findingId, fixId] }, 1);
  expect(misnamed).toMatchObject({ error: { message: expect.stringContaining(`${findingId} as a fix no finding asked for`) },
    remedy: { argv: ["arc", "review", "stop", "-"], stdin: { action: "offer", terms: { unaskedFixes: [fixId] } } } });

  const both = await offer(d, { fixes: [fix], unaskedFixes: [fixId] });
  expect(both).toMatchObject({ disclosure: { fixTerms: expect.stringContaining("earlier marks stand unconfirmed for all of them") } });

  expect(await d.next(await offer(d, { fixes: [fix] }), words)).toMatchObject({ state: "owner-accepted" });
  await commitFix(f);
  const witness = { criteriaFixWitness: { pass: fix.pass, findingIds: fix.findingIds } };
  const refused = await d.enter(["review", "launch", "-"], { ...await d.launch(marks, { purpose: "follow-up" }), ...witness,
    postPublicationFixes: [answerTo(findingId), answerTo(fixId)] }, 1);
  expect(refused).toMatchObject({ error: { code: "invalid-input", message: expect.stringContaining("a fix it does not name") },
    remedy: { text: expect.stringContaining("Launch the criteria fix on its own") } });
  const covered = await d.enter(["review", "launch", "-"], { ...await d.launch(marks, { purpose: "follow-up" }), ...witness,
    postPublicationFixes: [answerTo(findingId)] });
  expect(covered).toMatchObject({ payload: { launch: { skippedReads: [{ read: "criteria", reason: "owner-accepted" }] } } });
  const other = await launchFor(d, [fixId]);
  expect(other).toHaveProperty("criteriaRead");
  expect(blockersOf(await d.enter(f.prePublication, undefined, 1))).toEqual([unfinished(other.id)]);
}, testTimeout);

it("leaves the first criteria read owed after the author's marks were made again and the unit published under a stop", async () => {
  const f = await singleton(), d = f.session();
  const { sizedAt: previousSizing } = await d.launch(marks);
  await commitFix(f, 1);
  await d.enter(["review", "launch", "-"], { ...await d.launch(marks, { purpose: "marks-only" }), previousSizing });
  expect(await d.next(await offer(d, {}), words)).toMatchObject({ state: "owner-accepted" });
  await openThrough(d, await publishApproved(d, await d.enter(f.prePublication)));
  await commitFix(f);
  const launch = await launchFor(d, [fixId]);
  await accept(d, [fixId]);
  expect(blockersOf(await d.enter(f.prePublication, undefined, 1))).toContainEqual(unfinished(launch.id));
}, testTimeout);

it("takes the response to a launch's code findings once a stop ended its criteria read", async () => {
  const { f, d } = await publishedUnit();
  await commitFix(f);
  const launch = { ...await d.launch(marks, { purpose: "criteria-walk" }), postPublicationFixes: [answerTo(fixId)] };
  const offered = await d.enter(["review", "local", "prepare", "-"], { ...localPrepareRequest(), routingFacts: f.routingFacts, launch });
  const { choices } = (offered.payload as { coverageSelectionAction: { choices: { requestedCoverage: string }[] } }).coverageSelectionAction;
  const prepared = await d.next(offered, { coverageAdmission: choices.find(choice => choice.requestedCoverage === "complete") }) ?? {};
  const reviewRunId = "code-read", findingId = `${reviewRunId}-F1`;
  const attested = await d.next(prepared, { result: { ...cleanResult(prepared.payload as LocalPreparePayload, reviewRunId), result: "findings",
    findings: [{ findingId, severity: "minor", locus: `${changedPath}:1`, evidenceUrlOrId: reviewRunId }] } }) ?? {};
  const reduced = await d.next(attested) ?? {};
  const { source } = reduced.continuation?.stdin as { source: { kind: "attested-local"; receiptRef: string } };
  const proposal = { severityGatingPolicy: { minorGating: "record-only" as const }, findings: [{ findingId, sourceVerification: "verified" as const,
    verifiedSeverity: "minor" as const, verificationRefs: ["source:landed.ts"], disposition: "reject" as const, title: "Name the limit",
    issue: "The limit has no name.", rationale: "The source confirms it.", recommendation: "Keep the limit as it is.", openQuestions: [] }] };
  const request = withReviewReport({ schemaVersion: 1, source, proposal });
  expect(await d.enter(["review", "respond", "-"], request, 1)).toMatchObject({ error: { message: expect.stringContaining("still awaits its record") } });
  await accept(d, [fixId]);
  expect(await d.enter(["review", "respond", "-"], request)).toMatchObject({ state: "awaiting-approval" });
}, testTimeout);

it("refuses the term before publication and on an Errand, and offers the stop without it", async () => {
  const f = await singleton(), errand = await fullErrand();
  for (const d of [f.session(), errand.session()]) {
    const refused = await offer(d, { unaskedFixes: [fixId] }, 1);
    expect(refused).toMatchObject({ error: { code: "invalid-input", message: expect.stringContaining("not a published design unit") },
      remedy: { stdin: { action: "offer", terms: { fixes: [], withdrawals: [] } } } });
    expect((refused.remedy?.stdin as { terms: object }).terms).not.toHaveProperty("unaskedFixes");
    expect(await d.take(refused.remedy as never)).toMatchObject({ state: "offered" });
  }
}, testTimeout);
