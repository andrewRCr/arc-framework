/** repositories and public command inputs for changes to the standard source list */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { handleCandidateApplicabilityResolve } from "../../src/handlers/candidate.js";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import { handleReviewLocalPrepare, handleReviewPrePublication, handleReviewResolve } from "../../src/handlers/review.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { prepareLocalReview, type LocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { inProcessReview, localReviewResult } from "../helpers/in-process-review.js";
import { runHandlerAt } from "../helpers/handler.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";
import { responsePolicyRequest, reviewInFlight, type ResponsePolicySource } from "./review-response-policy.js";
import { LocalPrepareCommandEnvelopeSchema, ReduceCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { printedRespond } from "../helpers/printed-respond.js";

/** work item name used by both fixtures */
export const name = "example";
/** host repository used by both fixtures */
export const repository = "owner/repository";
/** standard configuration path in each checkout */
export const config = ".arc/system/arc-config.yml";
const routingFacts = { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
  ownership: "self", surfaceAuthority: "ordinary" } as const;
const request = { schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts };

async function reviewRepo() {
  const primary = await createTempRepoCore({ prefix: "arc-prepare-empty-sources-", identity: "andrew" });
  onTestFinished(() => removeGitBackedDir(primary));
  const checkoutExec = makeGitExec(primary);
  const exec: GitExec = (command, args, options) => {
    if (command !== "gh") return checkoutExec(command, args, options);
    if (args[0] === "repo" && args[1] === "view") {
      return Promise.resolve({ stdout: JSON.stringify({ nameWithOwner: repository }), stderr: "" });
    }
    if (args[0] === "pr" && args[1] === "list") return Promise.resolve({ stdout: "[]", stderr: "" });
    return Promise.reject(new Error(`Unexpected host invocation: ${args.join(" ")}`));
  };
  const gitAt = (root: string) => async (...args: string[]) => (await exec("git", args, { cwd: root })).stdout.trim();
  const git = gitAt(primary);
  const origin = "https://github.com/owner/repository.git";
  const bare = join(primary, ".git/origin.git");
  await git("init", "--bare", bare);
  await git("config", `url.${bare}.insteadOf`, origin);
  await git("remote", "add", "origin", origin);
  return { primary, exec, git, gitAt };
}

async function writeSources(root: string, sources: readonly string[]) {
  await mkdir(join(root, ".arc/system"), { recursive: true });
  await writeFile(join(root, config),
    `branch.base: main\nbranch.protection: full\nreview.standard_sources: [${sources.join(", ")}]\n`);
}

function localCommands(root: string, exec: GitExec) {
  const prepare = async ({ configure, coverageAdmission }: {
    configure?: (dependencies: LocalPrepareDependencies) => void;
    coverageAdmission?: { requestedCoverage: "complete" };
  } = {}) => {
    const result = await runHandlerAt(root, () => handleReviewLocalPrepare("-", {
      readText: async () => JSON.stringify({ ...request, coverageAdmission }),
      ...(configure === undefined ? {} : { prepare: (input: unknown) => {
        const dependencies = createLocalPrepareDependencies({ cwd: root, exec });
        configure(dependencies);
        return prepareLocalReview(input, dependencies);
      } }),
    }, undefined, { exec }));
    return { ...result, envelope: JSON.parse(result.stdout) as unknown };
  };
  const snapshot = async () => {
    const operations = await reviewInFlight(root).readOperationSnapshot();
    if (operations.status !== "complete") throw new Error(`Operation snapshot unavailable: ${operations.reason}`);
    const publisher = new RepositoryGitCommonStatePublisher(exec, root);
    const sources = await publisher.snapshot({ root: "review-gate", namespace: "sources" });
    return { operations: operations.records, sources };
  };
  return { prepare, snapshot };
}

/** create a design unit with a verified Candidate */
export async function candidate(sources: readonly string[], trackConfig = true) {
  const { primary: root, exec, git } = await reviewRepo();
  // keep the head fixed in cases that only exercise live settings against recorded authority
  if (!trackConfig) await writeFile(join(root, ".git/info/exclude"), `${config}\n`, { flag: "a" });
  const setSources = (value: readonly string[]) => writeSources(root, value);
  await setSources(sources);
  await writeFile(join(root, "source.ts"), "export const value = 0;\n");
  await git("add", ".");
  await git("commit", "-m", "Set up project");
  await git("push", "origin", "main");
  const branch = "feat/example";
  await git("switch", "-c", branch);
  await mkdir(join(root, ".arc/active"), { recursive: true });
  await writeFile(join(root, ".arc/active/meta-example.md"), makeMetaFixture(name, {
    owner: "andrew", branch, workClass: "Light", taskList: "tasks-example.md", lastCompleted: "verification",
  }));
  await writeFile(join(root, ".arc/active/tasks-example.md"), "# Task List: Example\n\n### `[x]` **1.1 Verification**\n");
  await writeFile(join(root, "source.ts"), "export const value = 1;\n");
  await git("add", ".");
  await git("commit", "-m", "Make verified change");
  const attested = await runHandlerAt(root, () => handleAttest(name, { json: true }));
  expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
  await git("commit", "-m", "Record Candidate");
  const prePublication = async () => {
    const result = await runHandlerAt(root, () => handleReviewPrePublication(name, { selfReview: "settled", changeSet: "-" },
      { readText: async () => JSON.stringify({ changeSetState: "known", ...routingFacts }) }, undefined, { exec }));
    return { ...result, envelope: JSON.parse(result.stdout) as unknown };
  };
  return { root, git, exec, setSources, prePublication, ...localCommands(root, exec) };
}

/** create a full-protection Errand with a contributed head */
export async function errand(sources: readonly string[], trackConfig = true) {
  const { primary, exec, git, gitAt } = await reviewRepo();
  await git("commit", "--allow-empty", "-m", "Set up project");
  await git("push", "origin", "main");
  const branch = "fix/example";
  const identity = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", slug: name, branch, claimId: "0123456789abcdef0123456789abcdef",
    purpose: "errand", origin: "description", originEntry: null, intent: "Change a source file",
    state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-18T00:00:00Z", updatedAt: "2026-10-18T00:00:00Z",
  });
  await writeFile(join(primary, identity.slug), serializeTransientIdentityRecord(identity));
  await git("add", identity.slug);
  await git("commit", "-m", "Record Errand identity");
  await git("update-ref", "refs/arc/user/andrew/errands", "HEAD");
  const root = `${primary}-errand`;
  onTestFinished(() => removeGitBackedDir(root));
  await git("worktree", "add", "-b", branch, root, "main");
  await writeFile(join(primary, ".git/info/exclude"), `.arc/system/.internal/\n${trackConfig ? "" : `${config}\n`}`, { flag: "a" });
  await writeWorktreeMarker(root, { spawnedByArc: true,
    createdFor: { kind: "errand", slug: identity.slug, claimId: identity.claimId },
    spawningIdentity: "andrew", createdAt: identity.createdAt, provisioning: "ready" });
  await writeFile(join(root, "source.ts"), "export const value = 1;\n");
  await writeSources(root, sources);
  const gitInErrand = gitAt(root);
  await gitInErrand("add", "source.ts", ...(trackConfig ? [config] : []));
  await gitInErrand("commit", "-m", "Make Errand change");
  const resolve = async () => {
    const headSha = await gitInErrand("rev-parse", "HEAD");
    const standardReview = projectStandardReviewObligation(resolveReviewRouting({
      schemaVersion: 1, changeSetState: "known", ...routingFacts,
      assurance: { workContext: "errand", workClass: "none" },
    }).decision);
    const result = await runHandlerAt(root, () => handleReviewResolve("-", {
      readText: async () => JSON.stringify({ schemaVersion: 1, lane: "standard", frontlineActive: false,
        target: { repository, pullRequest: null, headSha }, standardReview, completedPasses: 0, attempts: [] }),
    }, undefined, { exec }));
    return { ...result, envelope: JSON.parse(result.stdout) as unknown };
  };
  return { root, git: gitInErrand, exec, branch, resolve, setSources: (value: readonly string[]) => writeSources(root, value),
    ...localCommands(root, exec) };
}

/** commands common to the Candidate and Errand fixtures */
export type LocalCommands = ReturnType<typeof localCommands>;

/** assert that prepare returned a launchable local dispatch */
export function ready(result: Awaited<ReturnType<LocalCommands["prepare"]>>) {
  expect(result.envelope).toMatchObject({ state: "ready", nextAction: "launch-review" });
  expect(result.exitCode).toBe(0);
  const envelope = LocalPrepareCommandEnvelopeSchema.parse(result.envelope);
  if (envelope.state !== "ready") throw new Error("Expected an admitted local operation");
  return envelope;
}

/** verify and record a reviewable configuration change using the Candidate refusal selector */
export async function verifyConfigChange(fixture: Awaited<ReturnType<typeof candidate>>, refusal: unknown) {
  const { applicability } = refusal as { applicability: { resolutionSelector: Record<string, unknown> } };
  const resolved = await runHandlerAt(fixture.root, () => handleCandidateApplicabilityResolve(name, "-", undefined, {
    readText: async () => JSON.stringify({ ...applicability.resolutionSelector, selectedBy: "andrew",
      choice: "targeted-check", targetedEvidenceRef: "test://config-verified" }),
  }));
  expect(resolved.exitCode, resolved.stdout + resolved.stderr).toBe(0);
  await fixture.git("commit", "-m", "Record verification of changed configuration");
}

/** produce and reduce one material local finding for the prepared dispatch */
export async function recordLocalFinding(root: string, prepared: ReturnType<typeof ready>) {
  await inProcessReview.attest(root, localReviewResult(prepared.payload, "material-review",
    [{ findingId: "finding-1", severity: "major", locus: "source.ts:1", evidenceUrlOrId: "test://finding" }]));
  const reduced = ReduceCommandEnvelopeSchema.parse(await inProcessReview.reduce(root,
    { schemaVersion: 1, operationId: prepared.payload.operationId }));
  if (reduced.state !== "findings") throw new Error("Expected findings to respond to");
  return reduced.payload.responseSource;
}

/** propose a fix and return the approved input for the response command */
export async function approveLocalFix(root: string, source: ResponsePolicySource) {
  const proposed = printedRespond(await inProcessReview.respond(root, { schemaVersion: 1, source, proposal: {
    proposedVerification: "focused", severityGatingPolicy: { minorGating: "record-only" },
    findings: [{ findingId: "finding-1", sourceVerification: "verified", verificationRefs: ["source:source.ts:1"],
      verifiedSeverity: "major", disposition: "fix", title: "Incorrect value", issue: "The exported value is incorrect.",
      rationale: "The source exports a value that does not match the verified example.", recommendation: "Correct the value.",
      openQuestions: [] }],
  } }));
  if (proposed.state !== "awaiting-approval") throw new Error("Expected a proposed fix to approve");
  const { proposal } = proposed.payload;
  const dispositions = { ...proposal, state: "approved", approval: {
    schemaVersion: 2, semanticsVersion: "review-gate/v2", targetId: proposal.dispositionSet.targetId,
    dispositionSetId: proposal.dispositionSet.dispositionSetId, approvedBy: "andrew", approvedAt: "2026-10-18T00:02:00Z",
  } };
  return { schemaVersion: 1, source, dispositions, policyRequest: await responsePolicyRequest(root, source, repository) };
}
