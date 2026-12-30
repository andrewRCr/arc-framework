/** Native review commands refuse to act on a stored frontline producer. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { frontlineOutcome } from "../fixtures/review-outcome.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { TransientIdentityRecordSchema } from "../../src/lib/errand/identity-record.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { bindReviewSourceReferenceForInvocation } from "../../src/scripts/review-gate/runtime/source-invocation.js";
import { bindNativeReviewOperationReference } from "../../src/scripts/review-gate/core/review-operation-reference.js";
import { handleReviewRespond, handleReviewReduce, handleReviewResolve } from "../../src/handlers/review.js";
import { responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { timeLimit } from "../helpers/time-limit.js";

it("refuses to reduce, respond to or resolve over native frontline work on an Errand", async () => {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const projectId = "123e4567-e89b-42d3-a456-426614174099", claimId = "1".repeat(32), branch = "chore/repair";
  await h.reference.seedProject(projectId);
  await git("config", "arc.identity", "andrew");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "branch.base: main\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await writeFile(join(cwd, "example.ts"), "export const value = 0;\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review checkout");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "example.ts"), "export const value = 1;\n");
  await git("commit", "-am", "Repair example");
  const createdAt = "2026-10-20T18:00:00Z";
  const errand = TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "repair",
    claimId, intent: "Repair example", owner: "andrew", origin: "description", originEntry: null, branch,
    state: "open", savedHead: null, changeRequest: null, createdAt, updatedAt: createdAt });
  if (errand.kind !== "errand") throw new Error("expected Errand");
  const primary = await h.reference.seedErrand(errand);
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "andrew", createdAt, provisioning: "ready",
    createdFor: { kind: "errand", slug: "repair", claimId } });
  const invocation = { ...h.native, workItem: primary.reference.owner };
  const prepare = createLocalPrepareDependencies(invocation);
  const target = await prepare.deriveTarget(projectId);
  const lineage = { kind: "head-bound" as const, vehicleKind: "errand" as const, vehicleIdentity: claimId, headSha: target.headSha };
  const outcome = ReviewOutcomeSchema.parse(frontlineOutcome({ target, lineage, findings: [{ findingId: "finding-1", severity: "major",
    locus: "example.ts:1", evidenceUrlOrId: "source:example.ts:1", sourceOrdinal: 1 }] }));
  const { publisher, family } = createReviewCompositionContext(invocation);
  if (family.mode !== "stored") throw new Error("expected native records");
  await family.ports.outcomes.create(outcome);
  const before = await h.reference.store.version();
  const outcomeRef = await bindReviewSourceReferenceForInvocation(invocation, { kind: "frontline",
    operationId: outcome.attemptId, durableRef: outcome.attemptId });
  const operationRef = bindNativeReviewOperationReference({ repositoryId: projectId, workItem: primary.reference.owner,
    operationId: outcome.attemptId });
  const reduce = async () => {
    let output = "";
    const exits: number[] = [];
    await handleReviewReduce("-", { resolveRoot: () => cwd,
      readText: async () => JSON.stringify({ schemaVersion: 1, operationId: outcome.attemptId, operationRef }),
      write: text => { output += text; }, setExitCode: code => exits.push(code) }, undefined, h.native);
    expect(exits, output).toEqual([1]);
    return JSON.parse(output) as unknown;
  };
  const invoke = async (request: unknown) => {
    let output = "";
    const exits: number[] = [];
    await handleReviewRespond("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(withReviewReport(request)),
      write: text => { output += text; }, setExitCode: code => exits.push(code) }, undefined, h.native);
    expect(exits, output).toEqual([1]);
    return JSON.parse(output) as unknown;
  };
  const source = { kind: "frontline", outcomeRef };
  const proposal = await invoke({ schemaVersion: 1, source, proposal: { proposedVerification: "full",
    severityGatingPolicy: { minorGating: "record-only" }, findings: [{ findingId: "finding-1", sourceVerification: "not-supported",
      verificationRefs: ["source:example.ts:1"], verifiedSeverity: null, disposition: "reject", title: "Unsupported claim",
      issue: "The review claims the value is invalid.", rationale: "The changed value is required.",
      recommendation: "Reject this finding.", openQuestions: [] }] } });
  const text = "This Errand has frontline review work, and this ARC version has no frontline lane. Finish the Errand, through its merge, on an ARC version that has the lane.";
  expect(proposal).toMatchObject({ error: { code: "invalid-input" }, remedy: { text } });
  expect(await reduce()).toMatchObject({ error: { code: "corrupt-state" }, remedy: { text } });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "branch.base: main\nreview.standard_sources: [delegated-agent]\n");
  let resolved = "";
  const resolveExits: number[] = [];
  await handleReviewResolve("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(responsePolicyRequestFixture({
    headSha: target.headSha, reviewOperationId: outcome.attemptId, standardReview: { obligation: "recommended",
      reasons: ["routine-code"], rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version,
      rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest, retrigger: "full-final", count: 1 } })),
  write: text => { resolved += text; }, setExitCode: code => resolveExits.push(code) }, undefined, h.native);
  expect(resolveExits, resolved).toEqual([1]);
  expect(JSON.parse(resolved)).toMatchObject({ error: { code: "invalid-input" }, remedy: { text } });
  expect(await h.reference.store.version()).toEqual(before);
  expect(await publisher.list({ root: "review-gate", namespace: "in-flight" })).toEqual([]);
  expect(await publisher.list({ root: "review-gate", namespace: "outcomes" })).toEqual([]);
  expect(await publisher.list({ root: "review-gate", namespace: "evidence" })).toEqual([]);
}, timeLimit("derived43790ms"));
