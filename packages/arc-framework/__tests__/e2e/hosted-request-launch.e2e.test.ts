import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, onTestFinished } from "vitest";
import { branch, cliTimeout, hostedCheckout, identity, maxPasses, pullRequest, repository, repositoryId, requestResult,
  seedConcludedLocalRead, seedSingletonPredecessor, testTimeout, timestamp, type History } from "../helpers/hosted-admission-e2e.js";
import { CHECKPOINT_ARGV, commandsAt, launchOwedRead } from "../helpers/hosted-checkpoint-e2e.js";
import { conflictFixture, pushConflictForHostedReview } from "../helpers/hosted-errand-conflict-e2e.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { createReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { reviewLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { ReviewLaunchRequestSchema } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { HostedRequestInputSchema } from "../../src/scripts/review-gate/runtime/hosted-request-input.js";
import { hostedLaneAttemptId } from "../../src/scripts/review-gate/hosted/request.js";
import { bindReviewLaunchCriteria } from "../../src/scripts/review-gate/runtime/review-launch-criteria.js";
import { approveScenarioResponse, readResult, stopReason, stopWithFix } from "../helpers/review-closure-e2e.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { expectReading, withResultJson } from "../helpers/review-result-reading.js";
import { runArcWithStdin } from "./helpers.js";

type Checkout = Awaited<ReturnType<typeof hostedCheckout>>;
type Vehicle = "errand" | "singleton";
type Printed = { argv: readonly string[]; stdin?: unknown; supply?: { path: string[] }[] };
type At = { head: string; base: string };
type Row = { step: string; vehicle: Vehicle; mixed: boolean };

const REQUEST = ["arc", "review", "hosted", "request", "-"] as const;
const vehicles = ["errand", "singleton"] as const;
const sources = (mixed: boolean) => mixed ? "codex-pr, delegated-agent" : "codex-pr";
const unavailable = (mixed: boolean) => mixed ? { localCodeReaderUnavailable: true as const } : {};
const readerFlag = (mixed: boolean) => mixed ? ["--local-code-reader-unavailable"] : [];
const fromAction = (stdin: unknown): Printed => ({ argv: REQUEST, stdin });

function checkout(row: Row, history?: History, startsLocal = false, integrating = false) {
  return hostedCheckout(history ?? (row.mixed ? "base-advances-cleanly" : undefined), maxPasses, row.vehicle,
    sources(row.mixed), row.mixed ? 1 : undefined, startsLocal, integrating);
}

async function runPrinted(fixture: Checkout, step: Printed, input = step.stdin) {
  expect(step.argv[0]).toBe("arc");
  return runArcWithStdin(withResultJson(step.argv.slice(1)), fixture.cwd, JSON.stringify(input),
    { timeout: cliTimeout, env: { PATH: [fixture.bin, process.env.PATH].join(delimiter) } });
}

async function supplyRequest(fixture: Checkout, step: Printed) {
  const input = structuredClone(step.stdin) as Record<string, unknown> & { launch?: Record<string, unknown> };
  const paths = (step.supply ?? []).map(member => member.path.join("."));
  const marks = paths.some(path => path === "launch.marks" || path === "launch.sizedAt") ? await fixture.launchInput() : undefined;
  const answers = { marks: marks?.marks, sizedAt: marks?.sizedAt, localCodeReaderUnavailable: true, scope: "whole-target" };
  for (const { path } of step.supply ?? []) {
    expect(path[0]).toBe("launch");
    expect(path).toHaveLength(2);
    const member = path[1] as keyof typeof answers;
    expect(answers[member]).toBeDefined();
    if (input.launch === undefined) throw new Error("Expected the printed launch");
    input.launch[member] = answers[member];
  }
  HostedRequestInputSchema.parse(input);
  return input;
}

async function finishRequest(fixture: Checkout, requested: ReturnType<typeof requestResult>, at?: At) {
  await fixture.deliverReceipt({}, at?.head, at?.base);
  if (!("continuation" in requested)) throw new Error("Expected the printed await");
  const result = readResult(await runPrinted(fixture, requested.continuation), 0);
  expect(result).toMatchObject({ state: "clean", completion: { kind: "starting-point", startingPoint: {
    headSha: at?.head ?? fixture.headSha } } });
  return result;
}

async function completePrintedRequest(fixture: Checkout, step: Printed, passes = 1, at?: At) {
  const before = (await fixture.launches()).length;
  const input = await supplyRequest(fixture, step);
  const requested = requestResult(await runPrinted(fixture, step, input));
  const completed = await finishRequest(fixture, requested, at);
  expect(await fixture.launches()).toHaveLength(before + 1);
  const { logicalPass, admissionId } = requested.handle.admission;
  expect((await fixture.launches()).at(-1)?.value.codeRead).toMatchObject({
    kind: "hosted", logicalPass, requestId: reviewLaunchRequestId({
      kind: "hosted", hostedAdmissionId: admissionId, logicalPass, retryGeneration: 0,
    }),
  });
  const progress = await fixture.launchedProgress();
  expect(progress).toMatchObject({ completedPasses: passes, completePasses: passes });
  return { requested, completed };
}

async function seedDesignMarks(fixture: Checkout, headSha = fixture.headSha, whole = false, marked = true) {
  const { sizedAt, marks } = ReviewLaunchRequestSchema.parse(await fixture.launchInput());
  if (sizedAt?.basis.kind !== "singleton") throw new Error("Expected design-unit sizing");
  const { owner, artifacts } = sizedAt.basis;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const tasks = await fixture.store.read({ reference: recordReferences["work-item/task-list"](owner) });
  if (tasks.status !== "ok") throw new Error(tasks.refusal.condition);
  await createReviewLaunch(fixture.store, owner, { schemaVersion: 1, id: randomUUID(), repositoryId,
    recordedAt: "2026-10-19T11:00:00Z",
    binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha } },
    artifacts, criteria: marked ? bindReviewLaunchCriteria(tasks.result.content, marks) : [],
    criteriaMarking: "re-marked", skippedReads: [{ read: "criteria", reason: "no-reader" }],
    ...(whole ? { owedCodeRead: { sources: ["codex-pr", "delegated-agent"] } } : {}),
  }, []);
}

async function seedEarlierRead(fixture: Checkout, row: Row) {
  if (row.vehicle === "singleton") {
    await seedDesignMarks(fixture, fixture.readTarget.headSha, row.mixed);
    return seedSingletonPredecessor(fixture);
  }
  return seedConcludedLocalRead(fixture);
}

async function publicationRequest(fixture: Checkout, run: Awaited<ReturnType<typeof commandsAt>>, mixed: boolean) {
  const files = await mkdtemp(join(tmpdir(), "arc-checkpoint-open-"));
  onTestFinished(() => rm(files, { recursive: true, force: true }));
  await writeFile(join(files, "title"), "Hosted admission\n");
  await writeFile(join(files, "body"), "Body.\n");
  const opened = readResult(await run(["arc", "review", "change-request", "open", "--head-ref", branch, "--head-sha",
    fixture.headSha, "--title-file", join(files, "title"), "--body-file", join(files, "body"), "--source", "codex-pr"]), 0);
  expect(opened).toMatchObject({ state: "open", continuation: { argv: ["arc", "review", "status",
    "--target", JSON.stringify({ repository, headRef: branch, headSha: fixture.headSha }), "--source", "codex-pr"] } });
  const status = readResult(await run([...opened.continuation.argv, ...readerFlag(mixed)]), 0);
  expect(status).toMatchObject({ nextAction: "review-hosted-request",
    action: { provider: "codex-pr", launch: { purpose: "follow-up", scope: "whole-target", ...unavailable(mixed) } } });
  return fromAction(status.action);
}

async function owedAfterPublication(row: Row) {
  const fixture = await checkout(row, row.mixed ? "base-drops-reviewed-change" : undefined, false, true);
  const run = await commandsAt(fixture);
  const launch = await launchOwedRead(fixture, run, fixture.headSha, row.mixed);
  let step: Printed;
  if (row.step === "published status") {
    step = await publicationRequest(fixture, run, row.mixed);
  } else {
    const owed = readResult(await run(CHECKPOINT_ARGV), 0);
    expect(owed).toMatchObject({ state: "blocked", reason: "review-closure-open",
      payload: { closure: { owedOnPullRequest: { launchId: launch.id }, blockers: [{ kind: "code-read-owed" }] } },
      remedy: { argv: REQUEST, stdin: { target: { repository, pullRequest, headSha: fixture.headSha },
        provider: "codex-pr", coverage: "complete", launch: { scope: "whole-target" } } } });
    const lines = expectReading(await run.reading(CHECKPOINT_ARGV), owed, 0, "checkpoint reading");
    expect(lines).toContain("Run: printf '%s\\n' '" + JSON.stringify(owed.remedy.stdin) + "' | arc review hosted request -");
    expect(owed.remedy.supply?.map((member: { path: string[] }) => member.path) ?? [])
      .toEqual(row.mixed ? [["launch", "localCodeReaderUnavailable"]] : []);
    step = owed.remedy;
  }
  await completePrintedRequest(fixture, step);
  expect(readResult(await run(CHECKPOINT_ARGV), 0)).toMatchObject({ state: "ready", nextAction: "request-approval",
    reviewFacts: { closure: { state: "closed" } } });
}

async function laterDifference(row: Row) {
  const fixture = await checkout(row, "base-advances-cleanly", row.vehicle === "singleton");
  const predecessor = await seedEarlierRead(fixture, row);
  if (predecessor.requirement === undefined) throw new Error("Expected the earlier standard-review requirement");
  const { obligation, reasons, count, retrigger, rubricVersion, rubricDigest } = predecessor.requirement;
  const request = { schemaVersion: 1, target: fixture.action.target, lane: "standard", completedPasses: 1, attempts: [],
    standardReview: { obligation, reasons, count, retrigger, rubricVersion, rubricDigest } };
  if (row.step === "resolve") {
    const result = readResult(await fixture.resolve({ ...request, ...unavailable(row.mixed) }), 0);
    expect(result).toMatchObject({ state: "ready", nextAction: "hosted-request",
      laterRead: { kind: "hosted", scope: "whole-target", coverage: "complete" } });
    expect(result.action).toEqual(result.continuation.stdin);
    await completePrintedRequest(fixture, result.continuation, 2);
    return;
  }
  if (row.mixed) {
    const local = readResult(await fixture.resolve(request), 0);
    expect(local).toMatchObject({ state: "ready", nextAction: "local-prepare", laterRead: { kind: "local", source: "delegated-agent" },
      passBudget: { completePasses: 1, ceiling: maxPasses } });
    const premature = readResult(await fixture.request({ launch: await fixture.launchInput() }), 1);
    expect(premature.diagnostics).toMatchObject([{ code: "delta-check-local-review-required" }]);
    await fixture.reportHead(fixture.readTarget.headSha);
    const ahead = readResult(await fixture.status(...readerFlag(row.mixed)), 0);
    expect(ahead).toMatchObject({ state: "blocked", nextAction: "stop", detail: expect.stringContaining("published") });
    expect(ahead).not.toHaveProperty("action");
    await fixture.reportHead(fixture.headSha);
  }
  const status = readResult(await fixture.status(...readerFlag(row.mixed)), 0);
  expect(status).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
    routedObligation: { laterRead: { kind: "hosted", sources: ["codex-pr"], coverage: "complete" } } });
  if (row.vehicle === "errand") expect(status.action.vehicle).toEqual({ kind: "errand", standardReview: request.standardReview });
  await completePrintedRequest(fixture, fromAction(status.action), 2);
}

async function firstRequest(fixture: Checkout, mixed: boolean) {
  const launch = await fixture.launchInput();
  return requestResult(await fixture.request({ launch: { ...launch, ...unavailable(mixed), ...(mixed ? { scope: "whole-target" } : {}) } }));
}

it.each(["standalone", "hosted"] as const)("requires a fresh scope choice after the comparison changes for a %s launch", async kind => {
  const row = { step: "scope choice", vehicle: "singleton", mixed: true } as const;
  const fixture = await checkout(row, undefined, true);
  await seedEarlierRead(fixture, row);
  const choose = async () => {
    const input = { schemaVersion: 1, forLaunch: true };
    const initial = readResult(await fixture.sizeReview(input), 0);
    expect(initial.payload.reviewDifference).toBeDefined();
    return readResult(await fixture.sizeReview({ ...input, scopeSelection: {
      mode: "whole-target", reviewDifference: initial.payload.reviewDifference,
    } }), 0);
  };
  const old = await choose();
  const launch = { ...await fixture.launchInput(), localCodeReaderUnavailable: true };
  await fixture.git("switch", "--detach", fixture.baseTipSha);
  await writeFile(join(fixture.cwd, "base-only.ts"), "export const baseOnly = true;\n");
  await fixture.git("add", "base-only.ts");
  await fixture.git("commit", "-m", "Extend the base on a separate path");
  const nextTip = await fixture.git("rev-parse", "HEAD");
  await fixture.git("push", "origin", "HEAD:main");
  await fixture.git("fetch", "origin", "main");
  await fixture.git("switch", branch);
  await fixture.reportHead(fixture.headSha, nextTip);
  const current = await choose();
  expect(current.payload.target).toEqual(old.payload.target);
  expect(current.payload.reviewDifference).not.toEqual(old.payload.reviewDifference);

  const run = (sizing: unknown) => {
    const input = { ...launch, ...launchSizing(sizing) };
    return kind === "standalone" ? fixture.review(["launch"], input) : fixture.request({ launch: input });
  };
  const before = await fixture.launches();
  const refused = await run(old);
  expect(refused.exitCode, refused.stdout + refused.stderr).toBe(1);
  expect(refused.stdout + refused.stderr).toMatch(/changeset resolve again and select its current scope/iu);
  expect(await fixture.launches()).toEqual(before);
  expect(await fixture.dispatches()).toBe("");
  expect(readResult(await run(current), 0)).toMatchObject({ state: kind === "standalone" ? "recorded" : "requested" });
  expect(await fixture.dispatches()).toBe(kind === "standalone" ? "" : "request");
}, testTimeout);

async function requestAgain(row: Row) {
  const later = row.step === "refused later difference";
  const fixture = await checkout(row, later ? "base-advances-cleanly" : undefined, later && row.vehicle === "singleton");
  if (later) await seedEarlierRead(fixture, row);
  const first = await firstRequest(fixture, row.mixed);
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  const refused = readResult(await fixture.awaitReview(first.action), 0);
  expect(refused).toMatchObject({ state: "clean", nextAction: "review-again", completion: { kind: "refused-completion" } });
  await fixture.retargetToMain();
  expect(refused.continuation.supply?.map((member: { path: string[] }) => member.path) ?? [])
    .toEqual(row.mixed ? [["launch", "localCodeReaderUnavailable"]] : []);
  const { requested } = await completePrintedRequest(fixture, refused.continuation, later ? 3 : 2);
  expect(requested.handle.admission.logicalPass).toBe(first.handle.admission.logicalPass + 1);
}

async function requestExtraPass(row: Row) {
  const fixture = await checkout(row);
  const first = await firstRequest(fixture, row.mixed);
  const result = await finishRequest(fixture, first);
  const status = readResult(await fixture.status(...readerFlag(row.mixed), "--additional-pass", JSON.stringify({
    target: fixture.action.target, lane: "standard", precedingProducerId: result.attempt.reviewOperationId, completedPasses: 1, nextPass: 2,
  })), 0);
  expect(status).toMatchObject({ nextAction: "review-hosted-request", action: { launch: { scope: "whole-target" } } });
  await completePrintedRequest(fixture, fromAction(status.action), 2);
}

async function remarkingRequest(row: Row) {
  const fixture = await checkout(row);
  if (row.mixed) await seedDesignMarks(fixture, fixture.headSha, true, false);
  const status = readResult(await fixture.status(...readerFlag(row.mixed)), 0);
  const input = status.routedObligation.action;
  const refused = readResult(await fixture.requestHosted(input), 1);
  expect(refused.remedy).toMatchObject({
    stdin: { ...input, launch: { schemaVersion: 1, purpose: "follow-up" } },
    supply: [{ path: ["launch", "sizedAt"] }, { path: ["launch", "marks"] }],
  });
  expect(await fixture.dispatches()).toBe("");
  await completePrintedRequest(fixture, refused.remedy);
}

async function baseConflict(row: Row) {
  const fixture = await conflictFixture(row.mixed ? "base-advances-cleanly" : undefined,
    row.mixed ? "delegated-agent, codex-pr" : undefined, "errand", row.mixed ? 1 : undefined);
  const { actualHead, result } = await pushConflictForHostedReview(fixture, row.mixed);
  const { review } = readResult(result, 0);
  expect(review).toMatchObject({ kind: "hosted-request",
    continuation: { argv: REQUEST, stdin: { provider: "codex-pr", target: { headSha: actualHead } } } });
  await completePrintedRequest(fixture, review.continuation, 1, { head: actualHead, base: fixture.expectedBase });
  expect(await fixture.dispatches()).toBe("request");
}

const sites = [
  { step: "published status", vehicles: ["singleton"], exercise: owedAfterPublication },
  { step: "checkpoint", vehicles: ["singleton"], exercise: owedAfterPublication },
  { step: "later status", vehicles, exercise: laterDifference },
  { step: "resolve", vehicles, exercise: laterDifference },
  { step: "refused ordinary review", vehicles, exercise: requestAgain },
  { step: "refused later difference", vehicles, exercise: requestAgain },
  { step: "extra pass", vehicles, exercise: requestExtraPass },
  { step: "re-marking refusal", vehicles: ["singleton"], exercise: remarkingRequest },
  { step: "base conflict", vehicles: ["errand"], exercise: baseConflict },
] satisfies { step: string; vehicles: readonly Vehicle[]; exercise(row: Row): Promise<void> }[];

const rows = sites.flatMap(site => site.vehicles.flatMap(vehicle => [false, true].map(mixed =>
  ({ step: site.step, vehicle, mixed, exercise: site.exercise }))));

it.each(rows)("counts the request from $step for a $vehicle (sized with the local reader unavailable: $mixed)", async row => {
  await row.exercise(row);
}, testTimeout);

it.each(vehicles)("asks the Owner before a later difference takes the %s past the pass limit", async vehicle => {
  const fixture = await hostedCheckout("base-advances-cleanly", 1, vehicle, "codex-pr", undefined, vehicle === "singleton");
  await seedEarlierRead(fixture, { step: "later status", vehicle, mixed: false });
  const status = readResult(await fixture.status(), 0);
  const consequence = { target: fixture.action.target, lane: "standard", exhaustedPassCount: 1, nextPass: 2 };
  expect(status, JSON.stringify(status)).toMatchObject({ state: "approval-required", nextAction: "obtain-ceiling-override",
    routedObligation: { scope: vehicle, consequence } });
  expect(status).not.toHaveProperty("action");
  const approved = readResult(await fixture.status("--ceiling-override", JSON.stringify(status.routedObligation.consequence)), 0);
  expect(approved).toMatchObject({ nextAction: "review-hosted-request", action: { ceilingOverride: consequence } });
  if (vehicle === "singleton") {
    const resumed = readResult(await fixture.status(), 0);
    expect(resumed).toMatchObject({ nextAction: "review-hosted-request", action: { ceilingOverride: consequence } });
    await completePrintedRequest(fixture, fromAction(resumed.action), 2);
  } else {
    await completePrintedRequest(fixture, fromAction(approved.action), 2);
  }
}, testTimeout);

it("asks again once a refused completion has used the Errand's override", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", 1, "errand");
  await seedConcludedLocalRead(fixture);
  const override = { target: fixture.action.target, lane: "standard" };
  const granted = readResult(await fixture.status("--ceiling-override", JSON.stringify({ ...override, exhaustedPassCount: 1, nextPass: 2 })), 0);
  const first = requestResult(await fixture.requestHosted(granted.action));
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  expect(readResult(await fixture.awaitReview(first.action), 0)).toMatchObject({ completion: { kind: "refused-completion" } });
  await fixture.retargetToMain();
  const status = readResult(await fixture.status(), 0);
  const consequence = { ...override, exhaustedPassCount: 2, nextPass: 3 };
  expect(status, JSON.stringify(status)).toMatchObject({ state: "approval-required", routedObligation: { consequence } });
  const approved = readResult(await fixture.status("--ceiling-override", JSON.stringify(consequence)), 0);
  await completePrintedRequest(fixture, fromAction(approved.action), 3);
}, testTimeout);

it.each(vehicles)("counts the printed redo under the %s's held pass after refused completion", async vehicle => {
  const fixture = await hostedCheckout(undefined, 1, vehicle);
  const launch = await fixture.launchInput();
  const precedingProducerId = vehicle === "errand" ? (await seedConcludedLocalRead(fixture)).attemptId
    : hostedLaneAttemptId((await completePrintedRequest(fixture, fromAction({ ...fixture.action, launch }))).requested.handle);
  const first = requestResult(await fixture.request({ launch, additionalPassAuthorization: {
    target: fixture.action.target, lane: "standard", precedingProducerId, completedPasses: 1, nextPass: 2,
  } }));
  const firstLook = (await fixture.launches()).at(-1)?.value.codeRead;
  expect(firstLook).toMatchObject({ kind: "hosted", heldPass: expect.any(String) });
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  const refused = readResult(await fixture.awaitReview(first.action), 0);
  expect(refused).toMatchObject({ state: "clean", nextAction: "review-again", completion: { kind: "refused-completion" } });
  await fixture.retargetToMain();
  await completePrintedRequest(fixture, refused.continuation, 3);
  expect((await fixture.launches()).at(-1)?.value.codeRead).toMatchObject({ heldPass: firstLook?.heldPass });
}, testTimeout);

it("counts the design unit's status request when no launch at the head owes the read", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton");
  await seedDesignMarks(fixture);
  const status = readResult(await fixture.status(), 0);
  expect(status.routedObligation.action.launch).not.toHaveProperty("scope");
  await completePrintedRequest(fixture, fromAction(status.routedObligation.action));
}, testTimeout);

it.each([true, false])("names what admits a whole-target read the session has yet to choose (marks supplied: %s)", async marked => {
  const fixture = await hostedCheckout("base-advances-cleanly", maxPasses, "singleton", "codex-pr", 1);
  const input = marked ? { ...fixture.action, launch: await fixture.launchInput() }
    : readResult(await fixture.status(), 0).action;
  const refused = readResult(await fixture.requestHosted(input), 1);
  expect(refused.error.message).toContain("launch.scope");
  expect(refused.error.message).toContain("recover the local reader, or obtain an Owner-accepted stop");
  expect(refused.remedy.text).toContain("launch.scope");
  expect(refused.remedy.supply.map((member: { path: string[] }) => member.path.join(".")))
    .toEqual(marked ? ["launch.scope"] : ["launch.scope", "launch.sizedAt", "launch.marks"]);
  expect(refused.remedy.stdin.launch).not.toHaveProperty("scope");
  expect(await fixture.dispatches()).toBe("");
  await completePrintedRequest(fixture, refused.remedy);
}, testTimeout);

it("uses the recorded scope when a sized hosted request arrives with no launch", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", maxPasses, "singleton", "codex-pr", 1);
  await seedDesignMarks(fixture, fixture.headSha, true);
  await completePrintedRequest(fixture, fromAction(fixture.action));
}, testTimeout);

it("keeps a published design unit's additional pass owed until the printed request completes", async () => {
  const fixture = await hostedCheckout(undefined, 1, "singleton", "codex-pr", undefined, true, true);
  const predecessor = await seedSingletonPredecessor(fixture);
  await seedDesignMarks(fixture);
  const run = await commandsAt(fixture);
  expect(readResult(await run(CHECKPOINT_ARGV), 0)).toMatchObject({ state: "ready" });
  const authorization = { target: fixture.action.target, lane: "standard", precedingProducerId: predecessor.attemptId,
    completedPasses: 1, nextPass: 2 };
  const status = readResult(await fixture.status("--additional-pass", JSON.stringify(authorization)), 0);
  expect(readResult(await run(CHECKPOINT_ARGV), 0)).toMatchObject({ state: "blocked", reason: "review-closure-open",
    payload: { closure: { blockers: [{ kind: "additional-pass-owed" }] } } });
  expect(status).toMatchObject({ nextAction: "review-hosted-request", action: {
    additionalPassAuthorization: { completedPasses: 1, nextPass: 2, decisionKey: expect.any(String),
      basis: { kind: "producer", producerId: authorization.precedingProducerId } },
    launch: { scope: "whole-target" },
  } });
  const resumed = readResult(await fixture.status(), 0);
  expect(resumed.action).toEqual(status.action);
  await completePrintedRequest(fixture, fromAction(resumed.action), 2);
  expect(readResult(await run(CHECKPOINT_ARGV), 0)).toMatchObject({ state: "ready" });
}, testTimeout);

it("keeps a reserved design unit open while its criteria read is unfinished", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton", "codex-pr", undefined, false, true);
  await finishRequest(fixture, await firstRequest(fixture, false));
  const run = await commandsAt(fixture);
  expect(readResult(await run(CHECKPOINT_ARGV), 0)).toMatchObject({ state: "blocked", reason: "review-closure-open",
    payload: { closure: { blockers: [{ kind: "criteria-read-unfinished" }] } } });
  expect(readResult(await fixture.status(), 0)).toMatchObject({ state: "blocked",
    routedObligation: { closureBlocker: { kind: "criteria-read-unfinished" } } });
}, testTimeout);

it("recovers the await action and response reference for an unreserved hosted read", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", maxPasses, "singleton", "codex-pr", undefined, true);
  await seedEarlierRead(fixture, { step: "later status", vehicle: "singleton", mixed: false });
  const status = readResult(await fixture.status(), 0);
  const requested = requestResult(await fixture.requestHosted(status.action));
  const pending = readResult(await fixture.status(), 0);
  expect.soft(pending).toMatchObject({ nextAction: "review-hosted-await", action: requested.action });
  await fixture.deliverReceipt({ finding: true });
  const result = readResult(await fixture.awaitReview(requested.action), 0);
  expect(result).toMatchObject({ state: "findings", responseSourceRef: expect.any(String) });
  expect.soft(readResult(await fixture.status(), 0)).toMatchObject({ nextAction: "respond-to-findings",
    responsePlan: { source: { kind: "hosted", attemptRef: result.responseSourceRef } } });
}, testTimeout);

it("keeps a published stop and its approved fix visible before the fix is performed", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton", "codex-pr", undefined, false, true);
  const requested = requestResult(await fixture.request({ launch: { ...await fixture.launchInput(), criteriaReaderUnavailable: true } }));
  await fixture.deliverReceipt({ finding: true });
  const result = readResult(await fixture.awaitReview(requested.action), 0);
  const source = { kind: "hosted" as const, attemptRef: result.responseSourceRef };
  const findingId = result.findings[0].findingId;
  const offer = readResult(await fixture.respond(withReviewReport({ schemaVersion: 1, source,
    proposal: { severityGatingPolicy: { minorGating: "record-only" },
      findings: [{ findingId, sourceVerification: "verified", verifiedSeverity: "major",
        verificationRefs: ["source:change.ts:1"], disposition: "fix", title: "Correct the default",
        issue: "The default changes the public result.", rationale: "The source shows the wrong default.",
        recommendation: "Restore the public default.", openQuestions: [] }] } })), 0);
  const dispositions = approveDispositionState({ proposed: offer.payload.proposal, approvedBy: identity, approvedAt: timestamp });
  const policyRequest = await responsePolicyRequest(fixture.cwd, source, repository);
  expect(readResult(await fixture.respond(approveScenarioResponse(offer,
    { schemaVersion: 1, source, dispositions, policyRequest })), 0)).toMatchObject({ state: "ready-to-fix" });
  const stop = await stopWithFix(fixture.review, { kind: "code", dispositionSetId: dispositions.dispositionSet.dispositionSetId,
    findingIds: [findingId] });
  const run = await commandsAt(fixture);
  expect(readResult(await run(CHECKPOINT_ARGV), 0)).toMatchObject({ state: "blocked", reason: "review-closure-open",
    payload: { closure: { blockers: [{ kind: "response-unperformed" }] } } });
  expect(readResult(await fixture.status(), 0)).toMatchObject({ state: "blocked",
    routedObligation: { detail: expect.stringContaining(stopReason),
      acceptedStop: { kind: "holds", decisionKey: stop.reference.key, risk: { reason: stopReason } } } });
}, testTimeout);

it("names the first hosted reader and awaits the exact pending Errand request", async () => {
  const fixture = await hostedCheckout();
  const first = readResult(await fixture.status(), 0);
  expect(first).toMatchObject({ routedObligation: { detail: expect.stringContaining("codex-pr on the pull request") } });
  const requested = await firstRequest(fixture, false);
  const pending = readResult(await fixture.status(), 0);
  expect(pending).toMatchObject({ nextAction: "review-hosted-await", action: requested.action });
  await fixture.deliverReceipt({});
  const settled = readResult(await runPrinted(fixture, { argv: ["arc", "review", "hosted", "await", "-"],
    stdin: pending.action }), 0);
  expect(settled).toMatchObject({ state: "clean" });
  expect(readResult(await fixture.status(), 0)).toMatchObject({ routedObligation: { state: "settled" } });
}, testTimeout);
