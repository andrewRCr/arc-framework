/** the recorded reviews and criteria marks a singleton shows at landing */
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import { createReviewLaunch } from "../../../../../src/lib/store/kinds/review/launch/access.js";
import { recordLocalResultConfirmation } from "../../../../../src/lib/store/kinds/review/launch/local-confirmation.js";
import { reviewOutcomeLaunchRequestId } from "../../../../../src/lib/store/kinds/review/launch/request-id.js";
import { createReviewOutcomePort } from "../../../../../src/lib/store/kinds/review/outcome/access.js";
import { ReviewOutcomeSchema } from "../../../../../src/lib/store/kinds/review/outcome/schema.js";
import { createReviewTarget } from "../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import type { ReviewLaunch } from "../../../../../src/lib/store/kinds/review/launch/schema.js";
import { readLandingReads, readMergeLandingReads } from "../../../../../src/scripts/review-gate/runtime/landing-reads.js";
import { localOutcome } from "../../../../fixtures/review-outcome.js";
import { createLifecycleHarness } from "../../../../helpers/store/lifecycle-harness.js";

const repositoryId = "example-project";
const headSha = "a".repeat(40);
const moved = "b".repeat(40);
const mark = { locus: "Success Criteria > 1", state: "[x]" as const, evidence: "test:setup", deviation: null };
type Launch = Extract<ReviewLaunch, { criteria: unknown }>;

async function fixture() {
  const h = createLifecycleHarness();
  const workUnit = "example";
  const primary = await h.seedMeta(workUnit, { state: "Integrating", currentWorkflow: "integrate-work-unit" });
  const { owner } = primary.reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design unit");
  const { uid } = owner;
  const launch = (at: string, extras: Partial<Launch> = {}) => createReviewLaunch(h.store, owner, {
    id: randomUUID(), schemaVersion: 1, repositoryId, recordedAt: new Date().toISOString(),
    binding: { kind: "singleton", singleton: { workUnit: owner.name, uid, headSha: at } },
    artifacts: { design: [{ part: "spec", version: primary.version }], taskList: primary.version },
    criteria: [{ ...mark, digest: canonicalDigest("criterion"), headingPath: ["Success Criteria"], ordinal: 1 }],
    ...extras,
  }, []);
  return { store: h.store, owner, repositoryId, launch, uid };
}

it("shows owed criteria marks when the head moves and no read carries", async () => {
  const { launch, ...input } = await fixture();
  await launch(headSha, { skippedReads: [{ read: "code", reason: "review-off" }, { read: "criteria", reason: "no-reader" }] });
  const closure = { blockers: [], retired: [] };
  const atHead = { ...input, headSha: moved, closure };
  expect(await readLandingReads(atHead)).toMatchObject({ criteriaMarksOwed: true, marks: [mark] });
  expect(await readLandingReads({ ...atHead, closure: { ...closure, comparison: { kind: "carries" } } }))
    .not.toHaveProperty("criteriaMarksOwed");
});

it.each(["re-mark-required", "re-mark-after-read"] as const)(
  "shows pending marks despite a carrying comparison for %s", async criteriaMarking => {
    const { launch, ...input } = await fixture();
    await launch(headSha, { criteriaMarking });
    const closure = { blockers: [], retired: [], comparison: { kind: "carries" as const } };
    const atHead = { ...input, headSha: moved, closure };
    expect(await readLandingReads(atHead)).toMatchObject({ criteriaMarksOwed: true });
  });

it("shows marks owed beside a returned criteria result from a previous head", async () => {
  const { launch, ...input } = await fixture();
  const earlier = await launch(headSha, { criteriaRead: { baseTipSha: headSha, diffBaseSha: headSha } });
  await launch(moved, { criteriaMarking: "re-mark-after-read" });
  expect(await readLandingReads({ ...input, headSha: moved, returnedCriteriaLaunch: earlier.value.id }))
    .toMatchObject({ criteria: { state: "returned", launchId: earlier.value.id }, criteriaMarksOwed: true });
});

it("defers the marks while publication records its returned bounded fix read", async () => {
  const { launch, ...input } = await fixture();
  const bounded = await launch(headSha, { criteriaMarking: "re-mark-after-read",
    criteriaRead: { baseTipSha: headSha, diffBaseSha: headSha, fixesOf: 1 } });
  const reads = await readLandingReads({ ...input, headSha, returnedCriteriaLaunch: bounded.value.id });
  expect(reads).toMatchObject({ criteria: { state: "returned", launchId: bounded.value.id } });
  expect(reads).not.toHaveProperty("criteriaMarksOwed");
  expect(await readLandingReads({ ...input, headSha: moved, returnedCriteriaLaunch: bounded.value.id }))
    .toHaveProperty("criteriaMarksOwed", true);
});

async function localLook(outcome: "clean" | "terminal-failure", extras: Partial<Launch> = {}) {
  const { launch, uid, ...input } = await fixture();
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId, baseRef: "main", headSha, headTree: headSha, diffBaseSha: moved, diffBaseTree: moved });
  const result = ReviewOutcomeSchema.parse(localOutcome({ target, outcome,
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: uid, headSha },
    vehicle: { kind: "work-unit", identity: input.owner.name },
  }));
  const requestId = reviewOutcomeLaunchRequestId(result);
  if (requestId === null) throw new Error("Expected a local request");
  const written = await launch(headSha, { codeRead: { kind: "local", logicalPass: 1, retryGeneration: 0,
    requestId, baseTipSha: moved, orderedRead: null }, ...extras });
  return { input: { ...input, headSha }, launch, launchId: written.value.id, result };
}

it("shows a cancelled dispatch as cancelled after its receiptless ending", async () => {
  const { input, launchId, result } = await localLook("terminal-failure");
  expect(await readLandingReads(input)).toMatchObject({ code: { state: "pending", launchId } });
  await createReviewOutcomePort(input.store, input.owner).create(result);
  expect(await readLandingReads(input)).toMatchObject({ code: { state: "failed", launchId } });
  const closure = { blockers: [], retired: [], cancelled: [{ launchId, headSha, operationId: result.attemptId }] };
  expect(await readLandingReads({ ...input, closure })).toMatchObject({ code: { state: "cancelled", launchId } });
});

it("shows the merge ask's reads where the design an earlier review was given can't be read", async () => {
  const { input, launch, launchId, result } = await localLook("clean", { criteriaRead: { baseTipSha: moved, diffBaseSha: moved } });
  await createReviewOutcomePort(input.store, input.owner).create(result);
  await recordLocalResultConfirmation(input.store, input.owner, result, new Date().toISOString());
  // the design changed at the same head, and the amended launch names versions this store does not hold
  const missing = `sha256:${"0".repeat(64)}` as Launch["artifacts"]["taskList"];
  const amended = await launch(headSha, { criteriaRead: { baseTipSha: moved, diffBaseSha: moved },
    artifacts: { design: [{ part: "spec", version: missing }], taskList: missing } });
  const ask = { ...input, returnedCriteriaLaunch: amended.value.id,
    checkout: { cwd: process.cwd(), exec: () => Promise.reject(new Error("no checkout")) } };
  await expect(readLandingReads(ask)).rejects.toThrow();
  const reads = await readMergeLandingReads(ask);
  expect(reads).toMatchObject({ criteria: { state: "returned", launchId: amended.value.id }, code: { state: "clean", launchId } });
  expect(reads?.code).not.toHaveProperty("earlierDesign");
});

it("shows an attested read as unfinished until its receipt is confirmed", async () => {
  const { input, launchId, result } = await localLook("clean");
  await createReviewOutcomePort(input.store, input.owner).create(result);
  expect(await readLandingReads(input)).toMatchObject({ code: { state: "unfinished", launchId } });
  // once the head moves on, the closure retires the read, and the ask says so in the same words
  const closure = { blockers: [], retired: [{ launchId, headSha }] };
  expect(await readLandingReads({ ...input, closure })).toMatchObject({ code: { state: "retired", launchId } });
  await recordLocalResultConfirmation(input.store, input.owner, result, new Date().toISOString());
  expect(await readLandingReads(input)).toMatchObject({ code: { state: "clean", launchId } });
});
