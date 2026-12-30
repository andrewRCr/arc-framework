/** follow the native review continuations after an approved repair */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { branch, hostedCheckout, identity, maxPasses, requestResult } from "../helpers/hosted-admission-e2e.js";
import { approveScenarioFindings, attestRead, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { continuation, localPrepareRequest } from "../helpers/review-protocol.js";
import { timeLimit } from "../helpers/time-limit.js";

const reviewRequest = localPrepareRequest();
const routing = { ...reviewRequest, routingFacts: { ...reviewRequest.routingFacts, reviewRisk: "sensitive" } };
const vehicles = ["singleton", "errand"] as const;
const caseLimitMs = timeLimit("derived332526ms");
const fixFinding = { findingId: "default:F1", severity: "minor" as const, locus: "change.ts:1", evidenceUrlOrId: "review:default:F1" };

async function approvedFix(vehicle: typeof vehicles[number], sources: string) {
  const fixture = await hostedCheckout(undefined, maxPasses, vehicle, sources, undefined, true);
  const launch = async (head: string) => ({ ...await fixture.launchInput(head),
    ...(vehicle === "singleton" ? { criteriaReaderUnavailable: true } : {}) });
  const first = await prepareRead(fixture.review, { ...routing, launch: await launch(fixture.headSha) }, "complete");
  await attestRead(fixture.review, first, "before-approved-fix", [fixFinding]);
  const approval = await approveScenarioFindings(fixture, first, identity, [{
    findingId: fixFinding.findingId, verifiedSeverity: "minor", verificationRefs: [fixFinding.locus], disposition: "fix",
  }]);
  expect(approval.assessment).toMatchObject({ fixReader: { kind: "local", source: "delegated-agent" } });
  expect(approval.response).toMatchObject({ state: "ready-to-fix" });
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\n");
  await fixture.git("commit", "-am", "Perform the approved default fix");
  const checkResult = readResult(await fixture.run(["check", "new-head", "--from", fixture.headSha, "--json"]), 0);
  expect(readResult(await fixture.respond({ ...approval.response.continuation.stdin, verifiedFix: { checkResult } }), 0))
    .toMatchObject({ state: `${vehicle}-advanced` });
  const headSha = await fixture.git("rev-parse", "HEAD");
  await fixture.git("push", "origin", branch);
  await fixture.reportHead(headSha);
  const policy = approval.request.policyRequest;
  const resolve = async (localCodeReaderUnavailable?: true) => readResult(await fixture.resolve({
    ...policy, target: { ...fixture.action.target, headSha }, attempts: [], completedPasses: 0, localCodeReaderUnavailable,
  }), 0);
  const dispositionSetId = approval.dispositions.dispositionSet.dispositionSetId;
  return { fixture, resolve, headSha, dispositionSetId, fixLaunch: await launch(headSha) };
}

it.each(vehicles.flatMap(vehicle => (["hosted", "accepted-stop"] as const).map(kind => ({ vehicle, kind }))))(
  "reopens the $vehicle fix-read decision when local is lost and the replacement is $kind", async ({ vehicle, kind }) => {
    const { fixture, resolve, headSha, dispositionSetId, fixLaunch } = await approvedFix(vehicle,
      kind === "hosted" ? "delegated-agent, codex-pr" : "delegated-agent");
    const laterRead = kind === "hosted" ? { kind, sources: ["codex-pr"], scope: "whole-target", coverage: "complete" } : { kind };
    const before = await fixture.launches();
    const unavailable = readResult(await fixture.prepareLocal({
      ...routing, launch: { ...fixLaunch, localCodeReaderUnavailable: true }, localCodeReaderUnavailable: true,
    }), 0);
    expect(unavailable).toMatchObject({ state: "unavailable", nextAction: "operator-repair", payload: { laterRead } });
    const blocked = await resolve(true);
    expect(blocked).toMatchObject({ closure: { blockers: [expect.objectContaining({
      kind: "code-fix-read-owed", headSha, dispositionSetId, laterRead,
      remedy: expect.stringContaining(kind === "hosted" ? "arc review hosted request" : "arc review stop"),
    })] } });
    expect(await fixture.launches()).toEqual(before);
    if (kind === "hosted" && vehicle === "singleton") {
      const recovered = await prepareRead(fixture.review, { ...routing, launch: fixLaunch }, "incremental");
      await attestRead(fixture.review, recovered, "recovered-local-fix-read");
      expect(await resolve()).toMatchObject({ closure: { blockers: [], creditedLook: { headSha, producerId: recovered.operationId } } });
    } else if (kind === "hosted") {
      const launched = requestResult(await fixture.request({ target: { ...fixture.action.target, headSha },
        launch: { ...fixLaunch, localCodeReaderUnavailable: true } }));
      expect(launched.handle.admission.requestedCoverage).toBe("complete");
      await fixture.deliverReceipt({ nextTip: null }, headSha);
      const stopped = readResult(await fixture.awaitReview(launched.action), 0);
      expect(stopped).toMatchObject({ state: "completion-not-observed", nextAction: "await",
        completion: { countsPass: false, requestOpen: true }, action: { handle: launched.handle } });
      await fixture.deliverReceipt({ nextTip: fixture.baseTipSha }, headSha);
      expect(readResult(await fixture.awaitReview(stopped.action), 0)).toMatchObject({ state: "clean" });
      expect(await fixture.dispatches()).toBe("request");
      expect(await resolve(true)).toMatchObject({ closure: { blockers: [] } });
    } else {
      const offer = readResult(await fixture.stop({ schemaVersion: 1, action: "offer", terms: {
        fixes: [{ kind: "code", dispositionSetId, findingIds: [fixFinding.findingId] }], withdrawals: [],
      } }), 0);
      expect(readResult(await fixture.stop({ schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
        judgment: { mode: "owner-accepted", covers: "The owed fix read.", reason: "The approved reader is unavailable." } }), 0))
        .toMatchObject({ state: "owner-accepted" });
      const standing = await resolve(true);
      expect(standing).toMatchObject({ closure: { blockers: [], acceptedStop: { kind: "holds" },
        skippedCodeFixReads: [{ dispositionSetId, reason: "owner-accepted" }] } });
    }
  }, caseLimitMs);

it.each(vehicles)("replaces a cancelled %s fix read on the same terms without a new approval", async vehicle => {
  const { fixture, resolve, headSha, fixLaunch } = await approvedFix(vehicle, "delegated-agent, codex-pr");
  const prepared = await prepareRead(fixture.review, { ...routing, launch: fixLaunch }, "incremental");
  const original = (await fixture.launches()).at(-1)?.value;
  if (original === undefined) throw new Error("Expected the admitted fix read");
  expect(original.codeRead).toMatchObject({ kind: "local", logicalPass: 2, retryGeneration: 0 });
  expect(readResult(await fixture.cancelLocal({ schemaVersion: 1, ...continuation(prepared) }), 0)).toMatchObject({ state: "cancelled" });
  const approvals = await fixture.dispositions.list();
  const replacement = await prepareRead(fixture.review, { ...routing, launch: fixLaunch, retryOfLaunchId: original.id }, "incremental");
  expect(replacement.operationId).not.toBe(prepared.operationId);
  expect(replacement.target).toEqual(prepared.target);
  expect((await fixture.launches()).at(-1)?.value).toMatchObject({
    codeRead: { kind: "local", logicalPass: 2, retryGeneration: 1 },
  });
  await attestRead(fixture.review, replacement, "clean-replacement-fix-read");
  expect(await resolve()).toMatchObject({ closure: { blockers: [], creditedLook: { headSha, producerId: replacement.operationId } },
    passBudget: { completePasses: 1, ceiling: maxPasses } });
  expect(await fixture.dispositions.list()).toEqual(approvals);
}, caseLimitMs);

it.each(vehicles)("reads the %s's first route and ceiling before a look", async vehicle => {
  const ceiling = 3;
  const fixture = await hostedCheckout(undefined, ceiling, vehicle, "delegated-agent, codex-pr");
  const resolveSchema = readResult(await fixture.run(["review", "resolve", "--schema"]), 0);
  expect(resolveSchema).toMatchObject({ rootId: "urn:arc:schema:review-resolve-request" });
  expect.soft(resolveSchema.resultSchema).toHaveProperty("$id", "urn:arc:schema:review-resolve-envelope");
  expect.soft(JSON.stringify(resolveSchema.resultSchema) ?? "").toMatch(/"reviewTerms":/u);
  const statusSchema = await fixture.run(["review", "status", "--schema"]);
  expect(statusSchema.exitCode).toBe(1);
  expect(statusSchema.stdout + statusSchema.stderr).toMatch(/unknown option.*--schema/iu);
  expect(await fixture.launches()).toEqual([]);
  const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
    rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };
  const resolve = readResult(await fixture.resolve({
    schemaVersion: 1, lane: "standard", target: fixture.action.target, standardReview, completedPasses: 0, attempts: [],
  }), 0);
  expect(resolve).toMatchObject({ state: "ready", nextAction: "local-prepare", passBudget: { completePasses: 0, ceiling },
    payload: { sourceId: "delegated-agent", pass: 1 } });
  expect.soft(resolve).toHaveProperty("reviewTerms", {
    sources: ["delegated-agent", "codex-pr"],
    standardReview: { obligation: "required", count: 1, retrigger: "full-final" },
    reads: { criteria: vehicle === "singleton", code: true },
    afterApprovedFix: { read: "fresh", source: "read-source-rule" },
  });
  const status = readResult(await fixture.status(), 0);
  expect(status).toMatchObject({ routedObligation: { state: "review-required" } });
  expect(await fixture.launches()).toEqual([]);
}, caseLimitMs);
