/** an accepted stop that ends the criteria read of a fix made after publication, which no finding asked for */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { criteriaFinding } from "../fixtures/review-report-input.js";
import { cleanCriteriaValues, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { fullErrand } from "../helpers/landing-errand.js";
import { changedPath, marks, openThrough, publicationAsk, publish, readsAt, recordFreshMarks, singleton, slug, type Fixture } from "../helpers/landing-singleton.js";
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
  expect(offered).toMatchObject({ state: "offered", disclosure: { fixTerms: expect.stringContaining(fixId) } });
  if (order === "before") {
    const { offerReference } = offered.payload as { offerReference: string };
    const unanswered = await d.enter(["review", "stop", "-"], { schemaVersion: 1, action: "accept", offerReference,
      judgment: { mode: "owner-accepted", covers: words["judgment.covers"], reason: words["judgment.reason"] } }, 1);
    expect(unanswered).toMatchObject({ error: { message: expect.stringContaining(fixId) },
      remedy: { text: expect.stringContaining("judgment.postPublicationFixes") } });
  }
  await accept(d, [fixId]);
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

it("keeps a finding's fix and a fix no finding asked for to their own terms", async () => {
  const { f, d } = await publishedUnit();
  const walk = await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk" }));
  const launchId = (walk.payload as { launch: { id: string } }).launch.id, findingId = "empty-case";
  const proposal = { schemaVersion: 1, source: { kind: "criteria", launchId, record: cleanCriteriaValues(),
    findings: [criteriaFinding(findingId, "Land the empty case.")] } };
  const asked = await d.enter(["review", "respond", "-"], proposal);
  const { reference, revision } = (asked.payload as { ask: { reference: string; revision: number } }).ask;
  const released = await d.enter(["review", "respond", "-"], { ...proposal, reply: { action: "approve", reference, revision,
    groupIds: ["criteria"], approval: { approvedBy: "test-user", approvedAt: "2026-12-23T15:00:00Z" },
    postPublicationFixAnswers: [{ read: "criteria", findingId, shippedOutcomeChanged: true, addsDeferral: false }] } });
  expect(released).toMatchObject({ state: "ready-to-fix", payload: { criteriaRecord: { key: { number: 2 } } } });

  const misnamed = await offer(d, { unaskedFixes: [findingId, fixId] }, 1);
  expect(misnamed).toMatchObject({ error: { message: expect.stringContaining(`${findingId} as a fix no finding asked for`) },
    remedy: { argv: ["arc", "review", "stop", "-"], stdin: { action: "offer", terms: { unaskedFixes: [fixId] } } } });

  const named = await offer(d, { fixes: [{ kind: "criteria", pass: 2, findingIds: [findingId] }] });
  expect(await d.next(named, words)).toMatchObject({ state: "owner-accepted" });
  await commitFix(f);
  expect(await launchFor(d, [fixId])).toHaveProperty("criteriaRead");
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
