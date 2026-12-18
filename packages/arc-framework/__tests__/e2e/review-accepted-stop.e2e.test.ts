import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { hostedCheckout, interruptedExit, repositoryId, requestResult, seedConcludedLocalRead, testTimeout } from "../helpers/hosted-admission-e2e.js";
import { continuation } from "../helpers/review-protocol.js";
import { localReviewResult, type PreparedLocalReview } from "../helpers/in-process-review.js";

type Fixture = Awaited<ReturnType<typeof hostedCheckout>>;

const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };

async function accept(fixture: Fixture) {
  const offer = await fixture.stop({ schemaVersion: 1, action: "offer" });
  expect(offer.exitCode, offer.stdout + offer.stderr).toBe(0);
  const request = { schemaVersion: 1, action: "accept", ...JSON.parse(offer.stdout).payload, judgment: {
    mode: "owner-accepted", covers: "The remaining review.", reason: "Proceed with the accepted change.",
  } };
  const answer = await fixture.stop(request);
  expect(answer.exitCode, answer.stdout + answer.stderr).toBe(0);
  return { ...JSON.parse(answer.stdout).payload, request };
}

const resolve = (fixture: Fixture, headSha = fixture.headSha, errandAct?: "push" | "merge",
  attempts: unknown[] = []) => fixture.resolve({
  schemaVersion: 1, lane: "standard", standardReview, completedPasses: 0, attempts,
  target: { ...fixture.action.target, headSha }, ...(errandAct === undefined ? {} : { errandAct }),
});

it("orders the owner's stop against a read by the read's end", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  expect(stop.decision.choice.offer.owner).toEqual(fixture.workItem);
  expect(JSON.parse((await resolve(fixture)).stdout)).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } },
  });
  const endedAt = new Date(Date.parse(stop.decision.decidedAt) + 1000).toISOString();
  await seedConcludedLocalRead(fixture, { endedAt });
  const reply = await resolve(fixture);
  expect(JSON.parse(reply.stdout), reply.stdout + reply.stderr).toMatchObject({ state: "ready", nextAction: "local-prepare" });
}, testTimeout);

it("keeps the stop after an edit and its revert leave the same landing tree", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  await accept(fixture);
  await fixture.git("rm", "change.ts");
  await fixture.git("commit", "-m", "Remove the change");
  await fixture.git("revert", "--no-edit", "HEAD");
  const headSha = await fixture.git("rev-parse", "HEAD");
  expect(headSha).not.toBe(fixture.headSha);
  const reply = await resolve(fixture, headSha, "push");
  expect(JSON.parse(reply.stdout), reply.stdout + reply.stderr).toMatchObject({
    state: "act-ready", closure: { comparison: { kind: "carries" }, blockers: [] },
  });
}, testTimeout);

it("names the ended stop and the same difference on retry", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  await fixture.git("rm", "change.ts");
  await fixture.git("commit", "-m", "Remove the accepted change");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const reply = await resolve(fixture, headSha, "push");
  const result = JSON.parse(reply.stdout);
  expect(result, reply.stdout + reply.stderr).toMatchObject({
    state: "closure-open", closure: {
      acceptedStop: { kind: "ended", decisionKey: stop.reference.key, differenceKey: expect.stringMatching(/^sha256:/) },
      comparison: { kind: "difference", startingHeadSha: fixture.headSha, currentHeadSha: headSha },
    },
  });
  const retry = JSON.parse((await resolve(fixture, headSha, "push")).stdout);
  expect(retry.closure.acceptedStop).toEqual(result.closure.acceptedStop);
}, testTimeout);

it("holds again when the accepted content returns, until a newer read replaces the stop", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  await fixture.git("rm", "change.ts");
  await fixture.git("commit", "-m", "Remove the accepted change");
  const changedHead = await fixture.git("rev-parse", "HEAD");
  const target = await deriveLocalReviewTarget({ ...fixture, baseRef: "main", repositoryId });
  expect(JSON.parse((await resolve(fixture, changedHead, "push")).stdout)).toMatchObject({
    closure: { acceptedStop: { kind: "ended", decisionKey: stop.reference.key } },
  });
  await fixture.git("revert", "--no-edit", changedHead);
  const returnedHead = await fixture.git("rev-parse", "HEAD");
  expect(JSON.parse((await resolve(fixture, returnedHead, "push")).stdout)).toMatchObject({
    state: "act-ready", closure: { acceptedStop: { kind: "holds", decisionKey: stop.reference.key } },
  });
  const endedAt = new Date(Date.parse(stop.decision.decidedAt) + 1000).toISOString();
  await seedConcludedLocalRead(fixture, { endedAt, target });
  const result = JSON.parse((await resolve(fixture, returnedHead, "push")).stdout);
  expect(result).toMatchObject({ state: "closure-open", closure: {
    comparison: { kind: "difference", startingHeadSha: changedHead, currentHeadSha: returnedHead },
  } });
  expect(result.closure.acceptedStop).toBeUndefined();
}, testTimeout);

it("ends the stop at an unmoved head when base adopts and removes its change", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  const tip = await fixture.git("commit-tree", `${fixture.baseTipSha}^{tree}`, "-p", fixture.headSha, "-m", "Remove the adopted change");
  await fixture.git("push", "origin", `${tip}:main`);
  await fixture.reportHead(fixture.headSha, tip);
  const status = await fixture.status();
  expect(JSON.parse(status.stdout), status.stdout + status.stderr).toMatchObject({
    routedObligation: { state: "review-required", acceptedStop: { kind: "ended", decisionKey: stop.reference.key },
      comparison: { kind: "difference", startingHeadSha: fixture.headSha, currentHeadSha: fixture.headSha } },
  });
}, testTimeout);

it("prepares a complete pass with the difference when the ended stop has no earlier read", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  await accept(fixture);
  await fixture.git("mv", "change.ts", "renamed.ts");
  await fixture.git("commit", "-m", "Rename the accepted change");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const refused = JSON.parse((await resolve(fixture, headSha, "push")).stdout);
  expect(refused.closure.acceptedStop).toMatchObject({ kind: "ended", next: "complete-pass" });
  const prepared = await fixture.prepareLocal();
  expect(JSON.parse(prepared.stdout), prepared.stdout + prepared.stderr).toMatchObject({
    state: "ready", payload: { reviewerPayload: { readInput: {
      wholeChange: [fixture.mergeBase, headSha],
      difference: { commits: [fixture.headSha, headSha], trees: refused.closure.comparison.trees, conflictedPaths: [] },
    } } },
  });
}, testTimeout);

it("retries an unavailable stop comparison and recovers from the same recorded stop", async () => {
  const fixture = await hostedCheckout("crisscross", 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  const { git, ambiguousTip, headSha } = fixture;
  if (ambiguousTip === undefined) throw new Error("Missing crisscross base");
  await git("push", "origin", `${ambiguousTip}:main`);
  const refused = await resolve(fixture);
  expect(JSON.parse(refused.stdout), refused.stdout + refused.stderr).toMatchObject({
    state: "closure-open", closure: {
      acceptedStop: { kind: "blocked", decisionKey: stop.reference.key },
      comparison: { kind: "could-not-run", reason: "ambiguous-merge-base", recovery: { kind: "repair" } },
      blockers: [{ kind: "code-comparison-unavailable", remedy: expect.stringContaining(ambiguousTip) }],
    },
  });
  const repaired = await git("commit-tree", `${headSha}^{tree}`, "-p", ambiguousTip, "-p", headSha, "-m", "Reconcile the histories");
  await git("push", "origin", `${repaired}:main`);
  const retry = await resolve(fixture);
  expect(JSON.parse(retry.stdout), retry.stdout + retry.stderr).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } },
  });
}, testTimeout);

it("retires a hosted request before its later finding can enter review", async () => {
  const fixture = await hostedCheckout();
  const requested = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const launch = (await fixture.launches())[0]?.value;
  const stop = await accept(fixture);
  await fixture.deliverReceipt({ finding: true });
  const awaited = await fixture.awaitReview(requested.action);
  expect(awaited.exitCode, awaited.stdout + awaited.stderr).toBe(1);
  expect(awaited.stdout).toContain("already ended as stale-target");
  expect(await fixture.receiptReads()).toBe("");
  const replay = await fixture.request({ launchId: launch?.id });
  expect(JSON.parse(replay.stdout).state).not.toBe("requested");
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.outcomes.list()).toMatchObject({ status: "complete", records: [{
    value: { outcome: "stale-target", findings: [] },
  }] });
  expect(JSON.parse((await resolve(fixture)).stdout)).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } },
    closure: { blockers: [], retired: [{ launchId: launch?.id, headSha: fixture.headSha }] },
  });
}, testTimeout);

async function pendingLocalLook(fixture: Fixture) {
  const prepared = await fixture.prepareLocal({ launch: await fixture.launchInput() });
  expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
  const payload = JSON.parse(prepared.stdout).payload as PreparedLocalReview;
  return { operation: { schemaVersion: 1, ...continuation(payload) }, result: {
    ...localReviewResult(payload, "completed-local", []), ...continuation(payload),
  } };
}

it("refuses a local result returning after the exact pending look was retired", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const look = await pendingLocalLook(fixture);
  await accept(fixture);
  const attest = await fixture.attestLocal(look.result);
  expect(JSON.parse(attest.stdout), attest.stdout + attest.stderr).toMatchObject({ state: "terminal-operation" });
  const resume = await fixture.resumeLocal(look.operation);
  expect(JSON.parse(resume.stdout), resume.stdout + resume.stderr).toMatchObject({ state: "terminal-operation" });
  expect(await fixture.outcomes.list()).toMatchObject({ status: "complete", records: [{
    value: { outcome: "stale-target", attemptId: look.operation.operationId },
  }] });
}, testTimeout);

it("reads the stop after resuming an ended look with the source list emptied", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const look = await pendingLocalLook(fixture);
  const stop = await accept(fixture);
  const attempts = [{ sourceId: "delegated-agent", outcome: "stale-target" }];
  const routed = await resolve(fixture, fixture.headSha, undefined, attempts);
  expect.soft(JSON.parse(routed.stdout), routed.stdout + routed.stderr).toMatchObject({ state: "owner-accepted" });
  const config = join(fixture.cwd, ".arc", "system", "arc-config.yml");
  await writeFile(config, (await readFile(config, "utf8")).replace("review.standard_sources: [delegated-agent]", "review.standard_sources: []"));
  const resume = await fixture.resumeLocal(look.operation);
  expect(JSON.parse(resume.stdout), resume.stdout + resume.stderr).toMatchObject({ state: "terminal-operation" });
  const emptied = await resolve(fixture);
  expect(JSON.parse(emptied.stdout), emptied.stdout + emptied.stderr).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } },
    closure: { blockers: [], retired: [{ headSha: fixture.headSha }] },
  });
}, testTimeout);

it("releases a singleton's hosted reservation after retiring its pending request", async () => {
  const fixture = await hostedCheckout(undefined, 5, "singleton");
  requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const pending = await fixture.status();
  expect(JSON.parse(pending.stdout), pending.stdout + pending.stderr).toMatchObject({
    routedObligation: { state: "review-required", awaitAction: expect.any(Object) },
  });
  await accept(fixture);
  const stopped = await fixture.status();
  expect(JSON.parse(stopped.stdout), stopped.stdout + stopped.stderr).toMatchObject({
    routedObligation: { state: "settled", detail: expect.stringContaining("accepted") },
  });
}, testTimeout);

it.each(["reservation", "ambiguous"] as const)("keeps a stopped hosted %s from reopening on exact replay", async stage => {
  const fixture = await hostedCheckout();
  const launch = await fixture.launchInput();
  if (stage === "ambiguous") await fixture.deliverReceipt({ ambiguousRequest: true });
  const started = await fixture.request({ launch }, stage === "reservation" ? "reservation" : undefined);
  expect(started.exitCode).toBe(stage === "reservation" ? interruptedExit : 0);
  const saved = (await fixture.launches())[0]?.value;
  if (saved === undefined) throw new Error("Missing hosted launch");
  await accept(fixture);
  const replay = await fixture.request({ launchId: saved.id });
  expect(JSON.parse(replay.stdout).state).not.toBe("requested");
  expect(await fixture.dispatches()).toBe(stage === "reservation" ? "" : "request");
  expect(JSON.parse((await resolve(fixture)).stdout)).toMatchObject({
    state: "owner-accepted", closure: { blockers: [], retired: [{ launchId: saved.id, headSha: fixture.headSha }] },
  });
}, testTimeout);

it("reports accepted risk after a hosted terminal failure at the same head", async () => {
  const fixture = await hostedCheckout();
  await fixture.rejectRequest();
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(JSON.parse(request.stdout)).toMatchObject({ state: "terminal-failure" });
  const stop = await accept(fixture);
  const status = await fixture.status();
  expect(JSON.parse(status.stdout), status.stdout + status.stderr).toMatchObject({
    routedObligation: { state: "settled", acceptedStop: { kind: "holds", decisionKey: stop.reference.key } },
  });
}, testTimeout);
