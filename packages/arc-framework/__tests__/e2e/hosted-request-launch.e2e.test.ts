import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { hostedCheckout, maxPasses, repositoryId, requestResult, timestamp, seedConcludedLocalRead, testTimeout } from "../helpers/hosted-admission-e2e.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { createReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { ReviewLaunchRequestSchema } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { hostedLaneAttemptId } from "../../src/scripts/review-gate/hosted/request.js";
import { bindReviewLaunchCriteria } from "../../src/scripts/review-gate/runtime/review-launch-criteria.js";
import { readResult } from "../helpers/review-closure-e2e.js";

type Checkout = Awaited<ReturnType<typeof hostedCheckout>>;

function errandTerms(fixture: Checkout) {
  const { target, vehicle } = fixture.action;
  if (vehicle?.kind !== "errand") throw new Error("Expected Errand review terms");
  return { schemaVersion: 1, lane: "standard", target, standardReview: vehicle.standardReview, completedPasses: 0, attempts: [] };
}

async function completePrintedRequest(fixture: Checkout, input: unknown, completedPasses = 1) {
  const before = (await fixture.launches()).length;
  const requested = requestResult(await fixture.requestHosted(input));
  await fixture.deliverReceipt({});
  const completed = readResult(await fixture.awaitReview(requested.action), 0);
  expect(completed).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  expect(await fixture.launches()).toHaveLength(before + 1);
  expect(await fixture.launchedProgress()).toMatchObject({ completedPasses, completePasses: completedPasses });
  expect(readResult(await fixture.status(), 0)).toMatchObject({ routedObligation: { state: "settled" } });
  return requested;
}

it.each(["action", "continuation"] as const)("counts the Errand's resolved request sent from %s", async member => {
  const fixture = await hostedCheckout();
  const result = readResult(await fixture.resolve({ ...errandTerms(fixture), localCodeReaderUnavailable: true }), 0);
  expect(result).toMatchObject({ state: "ready", nextAction: "hosted-request" });
  await completePrintedRequest(fixture, member === "action" ? result.action : result.continuation.stdin);
  expect(result.action).toEqual(result.continuation.stdin);
  expect(result.action.launch).toMatchObject({ localCodeReaderUnavailable: true, scope: "whole-target" });
}, testTimeout);

it.each(["errand", "singleton"] as const)("counts the printed redo after refused completion on the %s", async vehicle => {
  const fixture = await hostedCheckout(undefined, maxPasses, vehicle);
  const first = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  await fixture.completeOnBase("other-base");
  const refused = readResult(await fixture.awaitReview(first.action), 0);
  expect(refused).toMatchObject({ state: "clean", nextAction: "review-again", completion: { kind: "refused-completion" } });
  await fixture.retargetToMain();
  const redo = await completePrintedRequest(fixture, refused.continuation.stdin, 2);
  expect(redo.handle.admission.logicalPass).toBe(first.handle.admission.logicalPass + 1);
}, testTimeout);


it("counts the printed redo of a later difference when the local reader is unavailable", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", maxPasses, "errand", "codex-pr, delegated-agent", 1);
  await seedConcludedLocalRead(fixture);
  const first = requestResult(await fixture.request({ launch: { ...await fixture.launchInput(),
    scope: "whole-target", localCodeReaderUnavailable: true } }));
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  const refused = readResult(await fixture.awaitReview(first.action), 0);
  expect(refused).toMatchObject({ nextAction: "review-again", completion: { kind: "refused-completion" } });
  await fixture.retargetToMain();
  const retry = refused.continuation;
  const input = structuredClone(retry.stdin);
  for (const { path } of retry.supply ?? []) {
    expect(path).toEqual(["launch", "localCodeReaderUnavailable"]);
    input.launch.localCodeReaderUnavailable = true;
  }
  await completePrintedRequest(fixture, input, 3);
}, testTimeout);

it.each(["errand", "singleton"] as const)("counts the printed redo under the %s's held pass after refused completion", async vehicle => {
  const fixture = await hostedCheckout(undefined, 1, vehicle);
  const launch = await fixture.launchInput();
  const precedingProducerId = vehicle === "errand" ? (await seedConcludedLocalRead(fixture)).attemptId
    : hostedLaneAttemptId((await completePrintedRequest(fixture, { ...fixture.action, launch })).handle);
  const first = requestResult(await fixture.request({ launch, additionalPassAuthorization: {
    target: fixture.action.target, lane: "standard", precedingProducerId, completedPasses: 1, nextPass: 2,
  } }));
  const firstLook = (await fixture.launches()).at(-1)?.value.codeRead;
  expect(firstLook).toMatchObject({ kind: "hosted", heldPass: expect.any(String) });
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  const refused = readResult(await fixture.awaitReview(first.action), 0);
  expect(refused).toMatchObject({ state: "clean", nextAction: "review-again", completion: { kind: "refused-completion" } });
  await fixture.retargetToMain();
  await completePrintedRequest(fixture, refused.continuation.stdin, 3);
  expect((await fixture.launches()).at(-1)?.value.codeRead).toMatchObject({
    heldPass: firstLook?.heldPass,
  });
}, testTimeout);

it.each(["resolve", "status"] as const)("counts a whole Errand above the sizing threshold from %s", async entry => {
  const fixture = await hostedCheckout("base-drops-reviewed-change", maxPasses, "errand", "codex-pr", 1);
  if (entry === "resolve") {
    const resolved = readResult(await fixture.resolve(errandTerms(fixture)), 0);
    await completePrintedRequest(fixture, resolved.continuation.stdin);
    expect(resolved.continuation.stdin.launch.scope).toBe("whole-target");
    return;
  }
  const first = requestResult(await fixture.request({ launch: { ...await fixture.launchInput(), scope: "whole-target" } }));
  await fixture.deliverReceipt({});
  const prior = readResult(await fixture.awaitReview(first.action), 0);
  const status = readResult(await fixture.status("--additional-pass", JSON.stringify({
    target: fixture.action.target, lane: "standard", precedingProducerId: prior.attempt.reviewOperationId, completedPasses: 1, nextPass: 2,
  })), 0);
  expect(status, JSON.stringify(status)).toMatchObject({ routedObligation: { state: "review-required", action: expect.any(Object) } });
  await completePrintedRequest(fixture, status.routedObligation.action, 2);
  expect(status.routedObligation.action.launch.scope).toBe("whole-target");
}, testTimeout);

it("counts the design unit's status request when no launch at the head owes the read", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton");
  const { sizedAt, marks } = ReviewLaunchRequestSchema.parse(await fixture.launchInput());
  if (sizedAt?.basis.kind !== "singleton") throw new Error("Expected design-unit sizing");
  const { owner, artifacts } = sizedAt.basis;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const tasks = await fixture.store.read({ reference: recordReferences["work-item/task-list"](owner) });
  if (tasks.status !== "ok") throw new Error(tasks.refusal.condition);
  await createReviewLaunch(fixture.store, owner, { schemaVersion: 1, id: randomUUID(), repositoryId, recordedAt: timestamp,
    binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha: fixture.headSha } },
    artifacts, criteria: bindReviewLaunchCriteria(tasks.result.content, marks),
    criteriaMarking: "re-marked",
  }, []);
  const status = readResult(await fixture.status(), 0);
  expect(status).toMatchObject({ routedObligation: { state: "review-required" } });
  expect(status.routedObligation.action.launch).not.toHaveProperty("scope");
  await completePrintedRequest(fixture, status.routedObligation.action);
}, testTimeout);

it("prints a complete retry when a design review needs fresh marks", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton");
  const status = readResult(await fixture.status(), 0);
  const input = status.routedObligation.action;
  const refused = readResult(await fixture.requestHosted(input), 1);
  expect(refused.remedy).toMatchObject({
    stdin: { ...input, launch: { schemaVersion: 1, purpose: "follow-up" } },
    supply: [{ path: ["launch", "sizedAt"] }, { path: ["launch", "marks"] }],
  });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.launches()).toEqual([]);
  const { sizedAt, marks } = await fixture.launchInput();
  const retry = refused.remedy.stdin;
  await completePrintedRequest(fixture, { ...retry, launch: { ...retry.launch, sizedAt, marks } });
}, testTimeout);

it("refuses a whole-target read the session has yet to choose and names the member that admits it", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", maxPasses, "singleton", "codex-pr", 1);
  const launch = await fixture.launchInput();
  const refused = readResult(await fixture.request({ launch }), 1);
  expect(refused.error.message).toContain("launch.scope");
  expect(refused.remedy).toMatchObject({
    text: expect.stringContaining("launch.scope"),
    supply: [{ path: ["launch", "scope"] }],
  });
  expect(refused.remedy.stdin.launch).not.toHaveProperty("scope");
  expect(await fixture.dispatches()).toBe("");
  const retry = refused.remedy.stdin;
  await completePrintedRequest(fixture, { ...retry, launch: { ...retry.launch, scope: "whole-target" } });
}, testTimeout);
