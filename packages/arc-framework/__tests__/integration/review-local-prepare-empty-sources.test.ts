/** Local preparation and review-step continuation with an empty configured source list. */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { inProcessReview } from "../helpers/in-process-review.js";
import { approveLocalFix, candidate, errand, name, ready, recordLocalFinding, verifyConfigChange, type LocalCommands } from "../fixtures/standard-review-sources.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

useInRepoStoreForEach();

function expectReviewOff(result: Awaited<ReturnType<LocalCommands["prepare"]>>) {
  const { state, error } = result.envelope as { state?: string; error?: unknown };
  expect({ state, error }).toMatchObject({ error: { code: "invalid-input", message: expect.stringMatching(
    /Standard review is off\. Add delegated-agent to review\.standard_sources to turn local review on\. Run the review step again after making your choice\./u,
  ) } });
  expect(result.exitCode).toBe(1);
  expect(result.envelope).not.toHaveProperty("remedy");
}

async function expectOnePass(fixture: LocalCommands, operationId: string) {
  const snapshot = await fixture.snapshot();
  expect(snapshot.operations.map(({ state }) => state.kind).sort()).toEqual(["lane-progress", "local-review"]);
  const lane = snapshot.operations.find(({ state }) => state.kind === "lane-progress")?.state;
  expect(lane).toMatchObject({ attempts: [{ attemptId: operationId, logicalPass: 1, outcome: "pending" }] });
  expect(snapshot.sources).toHaveLength(1);
}

it("refuses a fresh design unit without creating a lane, operation, or source", async () => {
  const fixture = await candidate([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.snapshot()).toEqual({ operations: [], sources: [] });
});

it("refuses a fresh full-protection Errand without creating a lane, operation, or source", async () => {
  const fixture = await errand([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.snapshot()).toEqual({ operations: [], sources: [] });
});

async function applyMaterialFix(fixture: Awaited<ReturnType<typeof candidate>>) {
  const { root, git } = fixture;
  const prepared = ready(await fixture.prepare());
  const source = await recordLocalFinding(root, prepared);
  const response = await approveLocalFix(root, source);
  expect(await inProcessReview.respond(root, response)).toMatchObject({ state: "ready-to-fix" });
  await writeFile(join(root, "source.ts"), "export const value = 2;\n");
  await git("commit", "-am", "Apply approved fix");
  expect(await inProcessReview.respond(root, { ...response, verifiedFix: {
    applicability: "focused", verificationEvidenceRefs: ["test://fixed"],
  } })).toMatchObject({ state: "candidate-advanced" });
  await git("commit", "-m", "Record verified response");
}

it("refuses an unreserved design unit after material fixes without adding an attempt", async () => {
  const fixture = await candidate(["delegated-agent"], false);
  await applyMaterialFix(fixture);
  await fixture.setSources([]);
  const before = await fixture.snapshot();
  expect(before.operations).toContainEqual(expect.objectContaining({ state: expect.objectContaining({
    kind: "lane-progress", completedPasses: 1, attempts: [expect.objectContaining({ outcome: "settled-findings" })],
  }) }));
  expectReviewOff(await fixture.prepare({ coverageAdmission: { requestedCoverage: "complete" } }));
  expect(await fixture.snapshot()).toEqual(before);
});

it("admits one design-unit pass after enabling local review and rerunning pre-publication", async () => {
  const fixture = await candidate([]);
  expectReviewOff(await fixture.prepare());
  await fixture.setSources(["delegated-agent"]);
  await fixture.git("commit", "-am", "Enable local review");
  const refused = await fixture.prePublication();
  expect(refused).toMatchObject({ exitCode: 1, envelope: { error: { code: "candidate-unexplained-delta" },
    remedy: { argv: ["arc", "candidate", "applicability", "resolve", name, "-"] } } });
  await verifyConfigChange(fixture, refused.envelope);
  expect(await fixture.prePublication()).toMatchObject({ exitCode: 0, envelope: {
    locus: "candidate-review-pending", policy: { state: "ready", nextAction: "local-prepare" },
  } });
  if (await fixture.git("diff", "--cached", "--name-only")) await fixture.git("commit", "-m", "Record review boundary");
  const prepared = ready(await fixture.prepare());
  await expectOnePass(fixture, prepared.payload.operationId);
});

it("admits one Errand pass after enabling local review and rerunning resolve", async () => {
  const fixture = await errand([]);
  expectReviewOff(await fixture.prepare());
  await fixture.setSources(["delegated-agent"]);
  await fixture.git("commit", "-am", "Enable local review");
  expect(await fixture.resolve()).toMatchObject({ exitCode: 0, envelope: { state: "ready", nextAction: "local-prepare" } });
  const prepared = ready(await fixture.prepare());
  await expectOnePass(fixture, prepared.payload.operationId);
});

it("reaches publish-ready on rerunning pre-publication with review still off", async () => {
  const fixture = await candidate([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.prePublication()).toMatchObject({ exitCode: 0, envelope: {
    locus: "candidate-publish-ready", reservation: null,
  } });
  expect(await fixture.snapshot()).toEqual({ operations: [], sources: [] });
});

it("settles an Errand on rerunning resolve with review still off", async () => {
  const fixture = await errand([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.resolve()).toMatchObject({ exitCode: 0, envelope: { state: "no-op" } });
  expect(await fixture.snapshot()).toEqual({ operations: [], sources: [] });
});

it("replays the admitted operation with its recorded lane attempt when review is off", async () => {
  const fixture = await candidate(["delegated-agent"], false);
  const first = ready(await fixture.prepare());
  await expectOnePass(fixture, first.payload.operationId);
  const before = await fixture.snapshot();
  await fixture.setSources([]);
  const replay = ready(await fixture.prepare());
  expect(replay.payload).toMatchObject({
    operationId: first.payload.operationId, persistedVersion: first.payload.persistedVersion, target: first.payload.target,
  });
  expect(await fixture.snapshot()).toEqual(before);
});

it("refuses an interrupted operation whose lane attempt was never recorded", async () => {
  const fixture = await candidate(["delegated-agent"], false);
  const interrupted = await fixture.prepare({ configure: dependencies => {
    const store = dependencies.operationStore;
    const publish = store.publishOperation.bind(store);
    store.publishOperation = (state, version) => state.kind === "lane-progress"
      ? Promise.reject(new Error("Interrupted before recording lane admission"))
      : publish(state, version);
  } });
  expect(interrupted).toMatchObject({ exitCode: 1, envelope: {
    error: { message: expect.stringContaining("Interrupted before recording lane admission") },
  } });
  const before = await fixture.snapshot();
  expect(before.operations.map(({ state }) => state.kind)).toEqual(["local-review"]);
  expect(before.sources).toHaveLength(1);
  await fixture.setSources([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.snapshot()).toEqual(before);
});

async function reservedSingleton() {
  const sources = ["codex-pr", "delegated-agent"];
  const fixture = await candidate(sources, false);
  const pending = (await readSubmissionBoundaryVersioned(fixture.root, name)).boundary;
  if (pending === null || pending.reservation !== null) throw new Error("Expected a boundary with no reservation");
  expect(await fixture.prePublication()).toMatchObject({ exitCode: 0, envelope: {
    locus: "candidate-publish-ready", reservation: { sources, target: { kind: "pinned-head" } },
  } });
  await fixture.git("commit", "-m", "Record hosted reservation");
  const reserved = await readSubmissionBoundaryVersioned(fixture.root, name);
  if (reserved.boundary === null || reserved.boundary.reservation === null) {
    throw new Error("Expected a stored hosted reservation");
  }
  await fixture.setSources([]);
  return { ...fixture, pending, reserved: reserved.boundary };
}

it("prepares a singleton holding a hosted reservation when review is off", async () => {
  const fixture = await reservedSingleton();
  const prepared = ready(await fixture.prepare());
  await expectOnePass(fixture, prepared.payload.operationId);
});

it("prepares a singleton whose matching reservation appears between the unlocked and locked reads", async () => {
  const fixture = await reservedSingleton();
  const { version } = await readSubmissionBoundaryVersioned(fixture.root, name);
  await writeSubmissionBoundary(fixture.root, fixture.pending, version);
  await fixture.git("commit", "-am", "Restore unreserved review boundary");
  const observed: boolean[] = [];
  const prepared = ready(await fixture.prepare({ configure: dependencies => {
    const readReservation = dependencies.readReservedWorkUnitObligation;
    dependencies.readReservedWorkUnitObligation = async (...args) => {
      const projection = await readReservation(...args);
      observed.push(projection !== undefined);
      return projection;
    };
    const confirmTarget = dependencies.confirmTarget;
    dependencies.confirmTarget = async target => {
      const confirmation = await confirmTarget(target);
      const current = await readSubmissionBoundaryVersioned(fixture.root, name);
      await writeSubmissionBoundary(fixture.root, fixture.reserved, current.version);
      return confirmation;
    };
  } }));
  expect(observed).toEqual([false, true]);
  await expectOnePass(fixture, prepared.payload.operationId);
});
