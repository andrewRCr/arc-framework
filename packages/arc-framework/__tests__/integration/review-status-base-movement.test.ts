/**
 * Public review status observed across a base advance, through the production status composition.
 *
 * The status port is what threads the base read into the reducer, so these drive it rather than supplying a
 * containment fact: the repository has a real origin, the advance really moves it, and the observation comes
 * back through the same composition the review verb uses. The host is a stub on `PATH`, which is the only
 * dependency here that is not the repository itself.
 */

import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { afterEach, describe, expect, it, onTestFailed } from "vitest";

import { handleCandidateApplicabilityResolve } from "../../src/handlers/candidate.js";
import { handleIntegrationCheckpoint } from "../../src/handlers/integration.js";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import { handlePublish } from "../../src/handlers/lifecycle.js";
import { CandidateApplicabilityDecisionSelectionSchema } from "../../src/lib/work-unit/candidate-applicability-resolution.js";
import { parseMetaRecord } from "../../src/lib/active/meta-reader.js";
import {
  handleReviewChunkingResolve,
  handleReviewHostedAwait,
  handleReviewHostedRequest,
  handleReviewPrePublication,
  handleReviewStatus,
} from "../../src/handlers/review.js";
import { HostedRequestResultSchema } from "../../src/scripts/review-gate/hosted/request.js";
import { recordHostedRequestAdmission, recordHostedRequestConclusion } from "../../src/scripts/review-gate/lane-progress.js";
import { resolveRepositoryIdentity } from "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { deriveHostedReviewTarget } from "../../src/scripts/review-gate/policy/hosted-review-target.js";
import { resolveProcessInteractionContext } from "../../src/lib/command-input/interaction-context.js";
import { CandidateReviewResponseEvidenceV1Schema, createCandidateReviewResponseEvidence } from
  "../../src/lib/work-unit/candidate-attestation.js";
import { readCandidateRecordVersioned, writeCandidateRecord } from
  "../../src/lib/store/kinds/review/candidate/access.js";
import { canonicalDigest, SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { collectCandidateSubjectTarget } from "../helpers/candidate-subject.js";
import { readStoredSubmissionBoundaryVersioned, readSubmissionBoundaryVersioned, writeSubmissionBoundary } from
  "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { encodePrePublicationReplayV2 } from "../../src/scripts/review-gate/policy/pre-publication-replay.js";
import { createReviewStatusPort } from "../../src/scripts/review-gate/status-composition.js";
import { resolveReviewStatus } from "../../src/scripts/review-gate/status.js";
import { stageSingletonPublicationResponse } from
  "../../src/scripts/review-gate/runtime/singleton-publication-response.js";
import {
  createRunConvergenceVerificationAction,
  createStandardReviewReservation,
  parseIntegrationBoundaryLocus,
  projectCandidateFixResumeBoundary,
} from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { IntegrationBoundaryLocusV2Schema, type IntegrationBoundaryLocusV2 } from
  "../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import {
  advanceBase,
  arrangeAmbiguousMergeBase,
  arrangeUnrelatedBase,
  movementPaths,
  withUnavailableBaseRead,
  withUnreadableMergeBases,
  type GitExecLike,
} from "../helpers/base-advance.js";
import { runHandlerAt } from "../helpers/handler.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import {
  cleanupTempDir,
  DEFAULT_PROMPTS,
  execFileAsync,
  makeGitExec,
  removeGitBackedDir,
} from "../helpers/integration.js";
import { initInTempRepo } from "../helpers/init-temp-repo.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { createHostedHandleFixture } from "../fixtures/hosted-review.js";
import { frontlinePolicyBoundaryV1, frontlineResolverBoundaryV2 } from "../fixtures/stored-frontline/boundaries-and-replay.js";

const WORK_UNIT = "example";
const HEAD_REF = `feat/${WORK_UNIT}`;
const REPOSITORY = "owner/repository";
const HOST_URL = `git@github.com:${REPOSITORY}.git`;
const PULL_REQUEST = 41;

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.();
});

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd });
  return stdout.trim();
}

function metaDocument(withReviewDesign = false): string {
  return makeMetaFixture(WORK_UNIT, {
    owner: "test-user", branch: HEAD_REF, workClass: "Light", priority: "P2",
    taskList: `tasks-${WORK_UNIT}.md`, lastCompleted: "verification",
    nextTask: "Task 1.1 — Verification complete", nextAction: "verification complete",
    ...(withReviewDesign ? { design: ["spec-example.md"] } : {}),
  });
}

const TASKS = "# Task List: Example\n\n## **Phase 1:** Verification\n\n### `[x]` **1.1 Verification complete**\n";
const IDENTITY = SlugSchema.parse("test-user");
const EXAMPLE = OwnerIdentitySchema.parse({ type: "work-item", name: WORK_UNIT });
const META_PATH = `.arc/active/meta-${WORK_UNIT}.md`;

/** Whether the running case is on the store, which holds the work unit's records off the branch, rather than on the
 * in-repo store, which keeps them as tracked files a case commits. */
function onStore(): boolean {
  return (process.env[IN_REPO_STORE_OVERRIDE] ?? "") === "";
}

/** The work item a command composes for the work unit: on the store, its stored identity; the in-repo store keys its
 * records by slug alone. */
async function storedWorkItem(root: string): Promise<OwnerIdentity | undefined> {
  return onStore() ? (await readStoreRecord(root, IDENTITY, recordReferences["work-item/meta"](EXAMPLE))).reference.owner
    : undefined;
}

/** Record access bound as a command binds it, to the stored work item where there is one. */
async function access(root: string): Promise<{ owner?: OwnerIdentity }> {
  const owner = await storedWorkItem(root);
  return owner === undefined ? {} : { owner };
}

/** The work unit's publication boundary, where the running store keeps it. */
async function readBoundary(root: string) {
  return readSubmissionBoundaryVersioned(root, WORK_UNIT, await access(root));
}

/** The work unit's meta fields, where the running store keeps them. */
async function readMeta(root: string): Promise<ReturnType<typeof parseMetaRecord>> {
  return parseMetaRecord(onStore()
    ? (await readStoreRecord(root, IDENTITY, recordReferences["work-item/meta"](EXAMPLE))).content
    : await readFile(join(root, META_PATH), "utf8"));
}

/** Append lines to the work unit's meta where the running store keeps it, staging the in-repo store's file. */
async function appendToMeta(root: string, lines: readonly string[]): Promise<void> {
  if (!onStore()) {
    await writeFile(join(root, META_PATH), [await readFile(join(root, META_PATH), "utf8"), ...lines].join("\n"));
    await git(root, ["add", META_PATH]);
    return;
  }
  const held = await readStoreRecord(root, IDENTITY, recordReferences["work-item/meta"](EXAMPLE));
  await seedStore(root, IDENTITY, [{ reference: held.reference, expected: held.version, placement: { kind: "active" },
    content: [held.content, ...lines].join("\n") }]);
}

/**
 * Commit the state a verb left staged, which only the in-repo store keeps as tracked files; on the store, which writes
 * its records off the branch, nothing is staged and no commit lands.
 * @param stage - Whether to stage the whole tree first, rather than commit only what the verb staged.
 */
async function commitState(root: string, message: string, stage = true): Promise<void> {
  if (onStore()) {
    expect(await git(root, ["diff", "--cached", "--name-only"]), `staged before "${message}"`).toBe("");
    return;
  }
  if (stage) await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", message]);
}

/** A stub host answering only what the status composition asks of it. */
async function installHost(root: string): Promise<string> {
  const bin = join(root, ".arc-fixture", "bin");
  const headSha = await git(root, ["rev-parse", "HEAD"]);
  // Exact merge admission is proved by a test-merge commit whose parents are the requested base and head.
  const TEST_MERGE = "a".repeat(40);
  const listed = JSON.stringify([{
    number: PULL_REQUEST,
    url: `https://example.test/pull/${String(PULL_REQUEST)}`,
    state: "OPEN",
    baseRefName: "main",
    headRefName: HEAD_REF,
    headRefOid: headSha,
  }]);
  const pull = JSON.stringify({
    number: PULL_REQUEST,
    state: "open",
    merged: false,
    draft: false,
    merge_commit_sha: TEST_MERGE,
    mergeable: true,
    head: { ref: HEAD_REF, sha: headSha, repo: { full_name: REPOSITORY } },
    base: { ref: "main", sha: "%s", repo: { full_name: REPOSITORY } },
  });
  // The host's review verdict: one writer's review still requests changes.
  const hostReview = JSON.stringify({ data: { repository: { pullRequest: {
    reviewDecision: "CHANGES_REQUESTED",
    reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
    latestOpinionatedReviews: { nodes: [{
      fullDatabaseId: "5396287217",
      state: "CHANGES_REQUESTED",
      submittedAt: "2026-10-02T18:43:15Z",
      author: { login: "reviewer-bot" },
      commit: { oid: headSha },
    }] },
  } } } });
  await mkdir(bin, { recursive: true });
  const script = join(bin, "gh");
  // Read the live remote base only for responses that include it. Other host probes need no Git process.
  const readBase = `base=$(git --git-dir='${join(root, ".arc-fixture", "origin.git")}' rev-parse refs/heads/main) || exit 1`;
  await writeFile(script, [
    "#!/bin/sh",
    'case "$1:$2" in',
    `  repo:view) printf '%s\\n' '{"nameWithOwner":"${REPOSITORY}"}' ;;`,
    '  api:user) printf \'%s\\n\' \'{"id":123}\' ;;',
    `  api:repos/${REPOSITORY}) printf '%s\\n' '{"allow_merge_commit":true,"allow_squash_merge":true,"allow_rebase_merge":false}' ;;`,
    `  api:repos/${REPOSITORY}/issues/${String(PULL_REQUEST)}/comments)`,
    '    if test "$6" = "body=@coderabbitai full review"; then echo "HTTP 429 rate limited" >&2; exit 1; fi',
    '    test "$6" = "body=@codex review" || exit 1',
    `    printf '%s\\n' '{"node_id":"request-comment","html_url":"https://example.test/request","user":{"id":123},"body":"@codex review","created_at":"2026-10-03T00:00:00Z","updated_at":"2026-10-03T00:00:00Z"}' ;;`,
    `  api:repos/${REPOSITORY}/issues/${String(PULL_REQUEST)}/comments\\?*)`,
    `    if test -f '${join(root, ".arc-fixture", "codex-result.json")}'; then`,
    `      cat '${join(root, ".arc-fixture", "codex-result.json")}'`,
    "    else printf '%s\\n' '[[]]'; fi ;;",
    `  api:repos/${REPOSITORY}/pulls/${String(PULL_REQUEST)}/reviews\\?*) printf '%s\\n' '[[]]' ;;`,
    `  pr:list) printf '%s\\n' '${listed}' ;;`,
    "  pr:checks) printf '%s\\n' '[{\"name\":\"merge-ok\",\"state\":\"SUCCESS\",\"bucket\":\"pass\"}]' ;;",
    `  api:repos/${REPOSITORY}/pulls/${String(PULL_REQUEST)})`,
    `    ${readBase}`,
    `    printf '${pull}\\n' "$base" ;;`,
    `  api:repos/${REPOSITORY}/branches/main) printf '%s\\n' '{}' ;;`,
    `  api:repos/${REPOSITORY}/commits/${TEST_MERGE})`,
    `    ${readBase}`,
    `    printf '{"parents":[{"sha":"%s"},{"sha":"${headSha}"}]}\\n' "$base" ;;`,
    "  api:--paginate) printf '%s\\n' '[[]]' ;;",
    `  api:graphql) printf '%s\\n' '${hostReview}' ;;`,
    '  *) echo "unexpected host invocation: $*" >&2; exit 1 ;;',
    "esac",
    "",
  ].join("\n"), "utf8");
  await chmod(script, 0o755);
  return bin;
}

/**
 * A singleton work unit attested on a host-shaped origin, with its pre-publication review still to run.
 *
 * The branch is an ordinary work-unit branch, so the routed obligation resolves without consulting any
 * delivery plan — which is what keeps the moved-base arm reachable instead of a conjunction deciding first.
 */
async function singletonUnderReview(
  arrange?: (root: string) => Promise<void>,
  additionalBaseCommit = false,
  withReviewDesign = false,
): Promise<{ root: string; headSha: string; bin: string }> {
  const root = await initInTempRepo(DEFAULT_PROMPTS);
  cleanups.push(async () => cleanupTempDir(root));
  if (withReviewDesign) {
    const configPath = join(root, ".arc", "system", "arc-config.yml");
    const config = await readFile(configPath, "utf8");
    await writeFile(configPath, config.replace(/^review\.standard_sources:.*$/mu, "review.standard_sources: [coderabbit-pr, codex-pr]")
      .replace(/^storage\.track_design_docs:.*$/mu, "storage.track_design_docs: none"));
  }
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", "init"]);
  if (additionalBaseCommit) await git(root, ["commit", "--allow-empty", "-m", "advance main before branching"]);

  const remote = join(root, ".arc-fixture", "origin.git");
  await mkdir(join(root, ".arc-fixture"), { recursive: true });
  await writeFile(join(root, ".git", "info", "exclude"), ".arc-fixture/\n", { flag: "a" });
  await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
  cleanups.push(async () => removeGitBackedDir(remote));
  await git(root, ["remote", "add", "origin", remote]);
  await git(root, ["config", `url.${remote}.insteadOf`, HOST_URL]);
  await git(root, ["remote", "set-url", "origin", HOST_URL]);
  await git(root, ["push", "origin", "main"]);

  await git(root, ["switch", "-c", HEAD_REF]);
  if (onStore()) {
    // The store holds the work unit, its task list beside it, bound to this checkout.
    await seedWorkUnit(root, WORK_UNIT, {
      identity: "test-user", content: metaDocument(withReviewDesign), branch: HEAD_REF, bind: root,
      taskList: withReviewDesign ? TASKS + "\n## Success Criteria\n\n- [x] The work unit has an implementation.\n" : TASKS,
      ...(withReviewDesign ? { records: [{ kind: "work-item/spec", content: "# Example\n" }] } : {}),
    });
    await writeFile(join(root, ".git", "info", "exclude"), ".arc/system/.internal/worktree-marker.json\n", { flag: "a" });
  } else {
    await mkdir(join(root, ".arc", "active"), { recursive: true });
    await writeFile(join(root, META_PATH), metaDocument());
  }
  await mkdir(join(root, "src"), { recursive: true });
  await writeFile(join(root, "src", "example.ts"), "export const example = true;\n");
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", "implementation"]);
  await git(root, ["push", "origin", HEAD_REF]);
  // Any history the case needs is arranged here: the attestation below binds whatever HEAD it finds,
  // and a branch rearranged after attestation would carry the old head as its reviewed revision.
  await arrange?.(root);
  if (!onStore()) {
    await writeFile(join(root, ".arc", "active", `tasks-${WORK_UNIT}.md`), TASKS);
    await git(root, ["add", `.arc/active/tasks-${WORK_UNIT}.md`]);
  }

  const attested = await runHandlerAt(root, async () => {
    await handleAttest(WORK_UNIT, { json: true }, machineContext());
  });
  expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);

  return { root, headSha: await git(root, ["rev-parse", "HEAD"]), bin: await installHost(root) };
}

async function settlePublicationReview(root: string, retained = false) {
  const stored = retained && onStore() ? (await readBoundary(root)).boundary : null;
  const options = stored?.candidateSubjectDigest === undefined || stored.candidateSubjectDigest === null
    ? { selfReview: "settled" as const }
    : { resume: encodePrePublicationReplayV2({ candidateId: stored.candidateId,
      candidateSubjectDigest: stored.candidateSubjectDigest, selfReview: "settled" }) };
  return runHandlerAt(root, () => handleReviewPrePublication(WORK_UNIT, options, {}, machineContext()));
}

/** The same work unit once its self-review settles and it publishes with no hosted review reserved. */
async function publishedSingleton(
  arrange?: (root: string) => Promise<void>,
  retained = false,
): Promise<{ root: string; headSha: string; bin: string }> {
  const { root } = await singletonUnderReview(arrange);
  const reviewed = await settlePublicationReview(root, retained);
  expect(reviewed.exitCode, reviewed.stdout + reviewed.stderr).toBe(0);
  const published = await runHandlerAt(root, async () => {
    await handlePublish(WORK_UNIT, {
      json: true, action: "push and open the PR",
    }, machineContext());
  });
  expect(published.exitCode, published.stdout + published.stderr).toBe(0);
  await commitState(root, "publish unreserved singleton");
  await git(root, ["push", "origin", HEAD_REF]);
  return { root, headSha: await git(root, ["rev-parse", "HEAD"]), bin: await installHost(root) };
}

/** Archive manually and record Completion Notes, so the final checkpoint reads past the lifecycle. */
async function completeLifecycleArtifacts(root: string): Promise<void> {
  const configPath = join(root, ".arc", "system", "arc-config.yml");
  const config = await readFile(configPath, "utf8");
  await writeFile(configPath, config.replace(/^archive\.cadence:.*$/mu, "archive.cadence: manual"));
  await appendToMeta(root, [
    "## Completion Notes", "", "Delivered the example implementation and completed verification.", "",
  ]);
}

/** Run one handler with the stub host reachable, as a session invoking it from this repository would. */
async function withHost<T>(bin: string, run: () => Promise<T>): Promise<T> {
  const previous = process.env.PATH;
  process.env.PATH = `${bin}:${previous ?? ""}`;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
  }
}

function machineContext() {
  return resolveProcessInteractionContext({ noInput: false, machineReadable: true, yes: "absent" });
}

/**
 * Resolve review status through the production port, with the stub host on `PATH`.
 *
 * `wrap` reaches the port's own execution seam, which is the only place a single read can be failed: the
 * observer collapses every failure into the same shape, so failing the process boundary instead would report an
 * unavailable base for a host that was the thing to break.
 */
async function statusThroughPort(
  fixture: { root: string; headSha: string; bin: string },
  wrap: (exec: GitExecLike) => GitExecLike = (exec) => exec,
) {
  return await withHost(fixture.bin, async () => resolveReviewStatus(
    { target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha } },
    createReviewStatusPort({ cwd: fixture.root, exec: wrap(makeGitExec(fixture.root)) }),
  ));
}

describe("review status before the work unit publishes", () => {
  /** Move the attested self-review boundary to a later pre-publication point of the same Candidate. */
  // The store holds a boundary only in its version-two format, which carries no checkout projection bookkeeping.
  const prePublicationPoints: readonly [string, (stored: IntegrationBoundaryLocusV2, head: string) => IntegrationBoundaryLocusV2][] = [
    ["self-review", (stored) => stored],
    ["review fix", (stored) => projectCandidateFixResumeBoundary({
      workUnit: WORK_UNIT,
      candidateId: stored.candidateId,
      candidateSubjectDigest: stored.candidateSubjectDigest ?? "",
    }, 2)],
    ["convergence verification", (stored, head) => IntegrationBoundaryLocusV2Schema.parse({
      ...stored,
      locus: "candidate-convergence-verification-pending",
      nextAction: createRunConvergenceVerificationAction(WORK_UNIT, "focused", {
        reviewedHead: head,
        nextAction: {
          kind: "continue-pre-publication-review",
          command: `arc review pre-publication ${WORK_UNIT}`,
          interactionText: "Continue pre-publication review.",
        },
      }, 2),
      reservation: null,
    })],
  ];

  it.each(prePublicationPoints)("names the boundary's own continuation while its %s is outstanding", async (
    _point,
    advance,
  ) => {
    const fixture = await singletonUnderReview();
    const stored = await readBoundary(fixture.root);
    if (stored.boundary === null) throw new Error("missing attested boundary");
    expect(stored.boundary).toMatchObject({ locus: "candidate-review-pending", reservation: null });
    const boundary = advance(IntegrationBoundaryLocusV2Schema.parse(stored.boundary), fixture.headSha);
    await writeSubmissionBoundary(fixture.root, boundary, stored.version, await access(fixture.root));

    // Nothing was reserved for hosted review, because nothing has reached publication to reserve it, and what
    // is owed is the boundary's own next step rather than a fresh review pass.
    expect(await statusThroughPort(fixture)).toMatchObject({
      state: "review-required",
      nextAction: "continue-pre-publication",
      action: boundary.nextAction,
      routedObligation: { state: "review-required", prePublicationAction: boundary.nextAction },
    });
  });

  it("refuses the saved frontline action projected from a current unreserved boundary", async () => {
    const fixture = await singletonUnderReview();
    const stored = await readBoundary(fixture.root);
    if (stored.boundary?.schemaVersion !== 2) throw new Error("Expected a version-two boundary");
    const boundary = IntegrationBoundaryLocusV2Schema.parse({
      ...frontlineResolverBoundaryV2.expected,
      candidateId: stored.boundary.candidateId,
      candidateSubjectDigest: stored.boundary.candidateSubjectDigest,
    });
    await writeSubmissionBoundary(fixture.root, boundary, stored.version, await access(fixture.root));

    await expect(statusThroughPort(fixture)).rejects.toThrow(expect.objectContaining({ name: "ZodError" }));
    expect((await readBoundary(fixture.root)).boundary).toEqual(boundary);
  });

  it("settles once pre-publication review has, with only publication left", async () => {
    const fixture = await singletonUnderReview();
    const reviewed = await runHandlerAt(fixture.root, async () => {
      await handleReviewPrePublication(WORK_UNIT, { selfReview: "settled" }, {}, machineContext());
    });
    expect(reviewed.exitCode, reviewed.stdout + reviewed.stderr).toBe(0);
    expect((await readStoredSubmissionBoundaryVersioned(fixture.root, WORK_UNIT, await access(fixture.root))).boundary)
      .toMatchObject({ schemaVersion: 3, locus: "publication-ready", reservation: null });

    expect(await statusThroughPort(fixture)).toMatchObject({
      state: "settled",
      nextAction: "continue-reconcile",
      routedObligation: { state: "settled" },
    });
  });
});

describe("review status of a retained publication boundary", () => {
  useInRepoStoreForEach();

  it("projects the saved standard action from a version-one boundary with a frontline policy", async () => {
    const fixture = await singletonUnderReview();
    const stored = await readBoundary(fixture.root);
    if (stored.boundary?.schemaVersion !== 1) throw new Error("Expected a version-one boundary");
    const boundary = parseIntegrationBoundaryLocus({
      ...frontlinePolicyBoundaryV1.expected,
      candidateId: stored.boundary.candidateId,
      candidateSubjectDigest: stored.boundary.candidateSubjectDigest,
    });
    await writeSubmissionBoundary(fixture.root, boundary, stored.version, await access(fixture.root));

    const target = JSON.stringify({ repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha });
    const status = await withHost(fixture.bin, () => runHandlerAt(fixture.root, () =>
      handleReviewStatus({ target }, machineContext())));
    expect(status.exitCode, status.stdout + status.stderr).toBe(0);
    expect(JSON.parse(status.stdout)).toMatchObject({
      state: "review-required", nextAction: "continue-pre-publication", action: boundary.nextAction,
      routedObligation: { state: "review-required", prePublicationAction: boundary.nextAction },
    });
    expect((await readBoundary(fixture.root)).boundary).toEqual(boundary);
  });
});

describe("review status over a base advanced under the work unit", () => {
  it("settles after an advance sharing no path with the branch", async () => {
    const fixture = await publishedSingleton();
    await advanceBase({ cwd: fixture.root, paths: movementPaths("disjoint", WORK_UNIT).base });

    const status = await statusThroughPort(fixture);

    // The stop this held is gone: containment no longer decides the reading, so an advance the branch shares
    // no path with costs public review nothing.
    expect(status).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
    // The host's own merge blocker is reported beside it, without changing the action.
    expect(status).toMatchObject({
      hostReview: {
        state: "changes-requested",
        blockingReviews: [{
          reviewId: 5396287217,
          author: "reviewer-bot",
          commitSha: fixture.headSha,
          submittedAt: "2026-10-02T18:43:15Z",
        }],
      },
    });
  });
});

// Two hosted reviews, applicability decisions, convergence, and base advances share one test deadline.
const HOSTED_REVIEW_LIFECYCLE_TIMEOUT_MS = 180_000;

async function hostedStatusLaunch({ root, headSha }: { root: string; headSha: string }) {
  if (!onStore()) return {};
  const diffBaseSha = await git(root, ["merge-base", "refs/remotes/origin/main", headSha]);
  const sized = await runHandlerAt(root, () => handleReviewChunkingResolve("-", {
    readText: async () => JSON.stringify({ schemaVersion: 1, forLaunch: true,
      target: { kind: "change-set", baseRef: "main", diffBaseSha, headSha } }),
  }));
  expect(sized.exitCode, sized.stdout + sized.stderr).toBe(0);
  return { launch: { schemaVersion: 1, sizing: JSON.parse(sized.stdout), purpose: "follow-up", criteriaReaderUnavailable: true,
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/example.ts", deviation: null }] } };
}

/**
 * Hosted review retained from publication through a source's selection and await, and for `codex-pr` through
 * completion, correction, convergence, a second review, and base movement.
 */
async function retainsHostedSource(
  sourceId: "codex-pr" | "coderabbit-pr" | undefined,
  convergenceScope: "focused" | "full",
): Promise<void> {
  const started = Date.now();
  const phases: { phase: string; elapsedMs: number }[] = [];
  const phase = (name: string): void => { phases.push({ phase: name, elapsedMs: Date.now() - started }); };
  onTestFailed(() => {
    console.error("Hosted review lifecycle failure", JSON.stringify({
      sourceId, convergenceScope, elapsedMs: Date.now() - started, phases,
    }));
  });
  phase("setup");
  const fixture = await singletonUnderReview(sourceId === "codex-pr" ? async (root) => {
    await completeLifecycleArtifacts(root);
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", "complete singleton lifecycle artifacts"]);
  } : undefined, onStore() && sourceId === "codex-pr" && convergenceScope === "full", onStore() && sourceId !== undefined);
  phase("pre-publication");
  const reviewed = await settlePublicationReview(fixture.root, true);
  expect(reviewed.exitCode, reviewed.stdout + reviewed.stderr).toBe(0);
  const envelope = JSON.parse(reviewed.stdout) as {
    candidateId: string;
    target: { headSha: string };
  };
  const held = await readBoundary(fixture.root);
  if (held.boundary === null) throw new Error("missing settled boundary");
  const reservation = createStandardReviewReservation({
    candidateId: envelope.candidateId,
    sourceId: "coderabbit-pr",
    sources: ["coderabbit-pr", "codex-pr"],
    repository: REPOSITORY,
    headSha: envelope.target.headSha,
    obligation: {
      obligation: "required",
      reasons: ["sensitive-change-set"],
      rubricVersion: "standard-review/v1",
      rubricDigest: `sha256:${"e".repeat(64)}`,
      retrigger: "full-final",
      count: 1,
    },
  });
  const reserved = held.boundary.schemaVersion === 2
    ? IntegrationBoundaryLocusV2Schema.parse({ ...held.boundary, reservation })
    : parseIntegrationBoundaryLocus({ ...held.boundary, reservation });
  await writeSubmissionBoundary(fixture.root, reserved, held.version, await access(fixture.root));
  await commitState(fixture.root, "record the publication reservation");
  phase("publication");
  const published = await runHandlerAt(fixture.root, async () => {
    await handlePublish(WORK_UNIT, {
      json: true,
      action: "push and open the PR",
    }, machineContext());
  });
  expect(published.exitCode, published.stdout + published.stderr).toBe(0);
  expect(JSON.parse(published.stdout)).toMatchObject({
    boundary: { locus: "publication-pending", nextAction: { kind: "continue-publication" } },
  });
  await commitState(fixture.root, "publish singleton");
  await git(fixture.root, ["push", "origin", HEAD_REF]);
  fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
  fixture.bin = await installHost(fixture.root);

  phase("initial status");
  const status = await statusThroughPort(fixture);
  expect(status).toMatchObject({
    state: "review-required",
    nextAction: "review-hosted-request",
    action: {
      schemaVersion: 1,
      target: { repository: REPOSITORY, pullRequest: PULL_REQUEST, headSha: fixture.headSha },
      provider: "coderabbit-pr",
      coverage: "complete",
    },
  });
  if (status.nextAction !== "review-hosted-request") throw new Error("expected hosted review admission");
  expect(status.action).not.toHaveProperty("vehicle");

  if (sourceId !== undefined) {
    const launch = await hostedStatusLaunch(fixture);
    if (sourceId === "coderabbit-pr") {
      const initial = await withHost(fixture.bin, async () => resolveReviewStatus({
        target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha },
        sourceId,
      }, createReviewStatusPort({ cwd: fixture.root, exec: makeGitExec(fixture.root) })));
      if (initial.nextAction !== "review-hosted-request") throw new Error("expected initial hosted request");
      const unavailable = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
        await handleReviewHostedRequest("-", { readText: async () => JSON.stringify({ ...initial.action, ...launch }) });
      }));
      expect(unavailable.exitCode, unavailable.stdout + unavailable.stderr).toBe(0);
      expect(JSON.parse(unavailable.stdout)).toMatchObject({
        state: "rate-limited", nextAction: "try-next-source", provider: "coderabbit-pr",
      });
    }
    phase("selected hosted request");
    const selected = await withHost(fixture.bin, async () => resolveReviewStatus({
      target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha },
      sourceId,
    }, createReviewStatusPort({ cwd: fixture.root, exec: makeGitExec(fixture.root) })));
    expect(selected).toMatchObject({
      state: "review-required",
      nextAction: "review-hosted-request",
      action: {
        ...status.action,
        provider: "codex-pr",
        invocation: { mode: "force", sourceId: "codex-pr" },
      },
    });
    if (selected.nextAction !== "review-hosted-request") throw new Error("expected selected hosted request");
    const refused = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
      await handleReviewHostedRequest("-", { readText: async () => JSON.stringify({
        ...selected.action, coverage: "incremental", correctionScope: {
          schemaVersion: 1, predecessorProducerId: "prior-review", predecessorHeadSha: "a".repeat(40),
          basisHeadSha: "a".repeat(40), headSha: fixture.headSha, requiredFindings: [],
        },
      }) });
    }));
    expect(refused.exitCode, refused.stdout + refused.stderr).toBe(1);
    expect(JSON.parse(refused.stdout)).toMatchObject({ error: { code: "invalid-input" },
      remedy: { text: expect.stringContaining("local fix check") } });
    const requested = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
      await handleReviewHostedRequest("-", { readText: async () => JSON.stringify({ ...selected.action, ...launch }) });
    }));
    expect(requested.exitCode, requested.stdout + requested.stderr).toBe(0);
    const request = HostedRequestResultSchema.parse(JSON.parse(requested.stdout));
    expect(request).toMatchObject({
      state: "requested",
      nextAction: "await",
      attemptedProviders: ["codex-pr"],
      handle: {
        provider: "codex-pr",
        invocation: { mode: "force", sourceId: "codex-pr" },
        admission: {
          lineage: { kind: "candidate", candidateId: envelope.candidateId },
          logicalPass: onStore() && sourceId === "coderabbit-pr" ? 2 : 1,
        },
      },
    });
    if (request.nextAction !== "await") throw new Error("expected selected hosted handle");
    if (sourceId === "codex-pr") {
      const competing = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
        await handleReviewHostedRequest("-", { readText: async () => JSON.stringify({ ...status.action, ...launch }) });
      }));
      expect(JSON.parse(competing.stdout)).toMatchObject(onStore()
        ? { error: { message: expect.stringContaining("holds the lane; finish or cancel it") } }
        : { state: "ambiguous-delivery", nextAction: "stop" });
    }
    await writeFile(join(fixture.root, ".arc-fixture", "codex-result.json"), JSON.stringify([[{
      node_id: "codex-clean",
      html_url: "https://example.test/codex-clean",
      user: { id: 199175422 },
      performed_via_github_app: { id: 1144995 },
      body: `Codex Review: didn't find any major issues\nReviewed commit: ${fixture.headSha}`,
      created_at: "2026-10-03T00:01:00Z",
      updated_at: "2026-10-03T00:01:00Z",
    }]]));
    phase("first hosted await");
    const awaited = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
      await handleReviewHostedAwait("-", { readText: async () => JSON.stringify(request.action) });
    }));
    expect(awaited.exitCode, awaited.stdout + awaited.stderr).toBe(0);
    expect(JSON.parse(awaited.stdout)).toMatchObject({
      state: "clean",
      nextAction: "complete",
      hostedResultId: expect.any(String),
      handle: { admission: request.handle.admission },
    });
    expect(await statusThroughPort(fixture)).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
    if (sourceId === "codex-pr") {
      phase("completion applicability");
      await appendToMeta(fixture.root, ["- Verified the published implementation before landing.", ""]);
      if (onStore()) {
        // The store writes the meta off the branch, so recording completion moves no head and reopens no review.
        expect(await withHost(fixture.bin, async () => resolveReviewStatus({
          target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha }, sourceId,
        }, createReviewStatusPort({ cwd: fixture.root, exec: makeGitExec(fixture.root) }))))
          .toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
      } else {
        await commitState(fixture.root, "record published completion", false);
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.bin = await installHost(fixture.root);
        const completionStatus = await withHost(fixture.bin, async () => resolveReviewStatus({
          target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha }, sourceId,
        }, createReviewStatusPort({ cwd: fixture.root, exec: makeGitExec(fixture.root) })));
        expect(completionStatus, JSON.stringify(completionStatus)).toMatchObject({
          state: "review-required", nextAction: "resolve-review-applicability",
          selectionAction: { projection: { selector: { sourceId: "codex-pr" } } },
        });
        if (completionStatus.nextAction !== "resolve-review-applicability") throw new Error("expected completion coverage");
        const completionCovered = await runHandlerAt(fixture.root, async () => {
          await handleCandidateApplicabilityResolve(WORK_UNIT, "-", machineContext(), {
            readText: async () => JSON.stringify({
              kind: completionStatus.selectionAction.kind, offer: completionStatus.selectionAction,
              selection: { selectedBy: "test-user", selectedAt: "2026-10-03T00:01:30Z", choice: "covered" },
            }),
          });
        });
        expect(completionCovered.exitCode, completionCovered.stdout + completionCovered.stderr).toBe(0);
        await commitState(fixture.root, "retain published completion review", false);
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.bin = await installHost(fixture.root);
      }
      const completedCheckpoint = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
        await handleIntegrationCheckpoint(WORK_UNIT, {}, machineContext());
      }));
      expect(completedCheckpoint.exitCode, completedCheckpoint.stdout + completedCheckpoint.stderr).toBe(0);
      expect(JSON.parse(completedCheckpoint.stdout), completedCheckpoint.stdout).toMatchObject(onStore()
        ? { state: "publication-required", reason: "publication-boundary-stale" }
        : { state: "ready" });
      expect(await statusThroughPort(fixture)).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
      // A tracked ROADMAP and its generated base movement are the in-repo store's.
      if (!onStore()) {
        await advanceBase({ cwd: fixture.root, paths: [".arc/backlog/ROADMAP.md"], landing: "merge", generation: 1 });
        await git(fixture.root, ["merge", "--no-ff", "--no-edit", "-X", "theirs", "origin/main"]);
        await git(fixture.root, ["update-ref", "refs/heads/main", "origin/main"]);
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.bin = await installHost(fixture.root);
        phase("first base applicability");
        const baseCoverage = await withHost(fixture.bin, async () => resolveReviewStatus({
          target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha }, sourceId,
        }, createReviewStatusPort({ cwd: fixture.root, exec: makeGitExec(fixture.root) })));
        expect(baseCoverage, JSON.stringify(baseCoverage)).toMatchObject({
          state: "review-required", nextAction: "resolve-review-applicability",
          selectionAction: { projection: { selector: { sourceId: "codex-pr" } } },
        });
        if (baseCoverage.nextAction !== "resolve-review-applicability") throw new Error("expected base coverage");
        const baseCovered = await runHandlerAt(fixture.root, async () => {
          await handleCandidateApplicabilityResolve(WORK_UNIT, "-", machineContext(), {
            readText: async () => JSON.stringify({
              kind: baseCoverage.selectionAction.kind, offer: baseCoverage.selectionAction,
              selection: { selectedBy: "test-user", selectedAt: "2026-10-03T00:01:45Z", choice: "covered" },
            }),
          });
        });
        expect(baseCovered.exitCode, baseCovered.stdout + baseCovered.stderr).toBe(0);
        await commitState(fixture.root, "retain review over generated base movement", false);
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.bin = await installHost(fixture.root);
        const baseCheckpoint = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
          await handleIntegrationCheckpoint(WORK_UNIT, {}, machineContext());
        }));
        expect(baseCheckpoint.exitCode, baseCheckpoint.stdout + baseCheckpoint.stderr).toBe(0);
        expect(JSON.parse(baseCheckpoint.stdout), baseCheckpoint.stdout).toMatchObject({ state: "ready" });
      }
      const exec = makeGitExec(fixture.root);
      phase("correction and convergence");
      const oldTarget = await collectCandidateSubjectTarget({
        cwd: fixture.root, name: WORK_UNIT, baseBranch: "main", exec,
      });
      await writeFile(join(fixture.root, "src", "example.ts"), "export const example = false;\n");
      await git(fixture.root, ["add", "src/example.ts"]);
      if (!onStore()) {
        // Keep a branch contribution to the generated file so the later base repair still interacts with review.
        await writeFile(join(fixture.root, ".arc", "backlog", "ROADMAP.md"), "branch roadmap after correction\n");
        await git(fixture.root, ["add", ".arc/backlog/ROADMAP.md"]);
      }
      await git(fixture.root, ["commit", "-m", "apply approved correction"]);
      const newTarget = await collectCandidateSubjectTarget({
        cwd: fixture.root, name: WORK_UNIT, baseBranch: "main", exec,
      });
      const current = await readCandidateRecordVersioned(fixture.root, WORK_UNIT, await access(fixture.root));
      if (current.record === null) throw new Error("missing Candidate response fixture");
      const correction = createCandidateReviewResponseEvidence({
        candidateId: current.record.attestation.candidateId,
        oldTarget,
        newTarget,
        dispositionId: canonicalDigest({ correction: 1 }),
        approvedBy: "test-user",
        appliedBy: "test-user",
        applicability: "focused",
        approvedVerification: "focused",
        verificationEvidenceRefs: ["verification://approved-correction"],
        implementationChanged: true,
      });
      await writeCandidateRecord(fixture.root, WORK_UNIT, {
        ...current.record,
        transitions: [...current.record.transitions, correction],
      }, current.version, await access(fixture.root));
      await stageSingletonPublicationResponse({
        cwd: fixture.root, exec, workUnit: WORK_UNIT, response: correction, requirePublished: true,
        workItem: await storedWorkItem(fixture.root),
      });
      await commitState(fixture.root, "record approved correction");
      await git(fixture.root, ["push", "origin", HEAD_REF]);
      fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
      fixture.bin = await installHost(fixture.root);
      const beforeConvergence = (await readBoundary(fixture.root)).boundary;
      if (beforeConvergence === null) throw new Error("missing published boundary");
      expect(beforeConvergence).toMatchObject({ locus: "publication-pending", reservation });
      const converged = await runHandlerAt(fixture.root, async () => {
        await handleAttest(WORK_UNIT, {
          json: true,
          scope: convergenceScope,
          verificationEvidenceRef: `verification://singleton-${convergenceScope}-convergence`,
        }, machineContext());
      });
      expect(converged.exitCode, converged.stdout + converged.stderr).toBe(0);
      expect(JSON.parse(converged.stdout)).toMatchObject({
        status: "attested", operation: "convergence", scope: convergenceScope,
        locus: beforeConvergence,
      });
      expect((await readBoundary(fixture.root)).boundary).toEqual(beforeConvergence);
      const expectedMeta = {
        state: "Integrating", currentWorkflow: "integrate-work-unit",
        nextAction: beforeConvergence.nextAction.interactionText,
      };
      expect(await readMeta(fixture.root)).toMatchObject(expectedMeta);
      const retried = await runHandlerAt(fixture.root, async () => {
        await handleAttest(WORK_UNIT, { json: true }, machineContext());
      });
      expect(retried.exitCode, retried.stdout + retried.stderr).toBe(0);
      expect(JSON.parse(retried.stdout)).toMatchObject({ status: "unchanged", locus: beforeConvergence });
      expect((await readBoundary(fixture.root)).boundary).toEqual(beforeConvergence);
      expect(await readMeta(fixture.root)).toMatchObject(expectedMeta);
      await commitState(fixture.root, "attest published convergence");
      await git(fixture.root, ["push", "origin", HEAD_REF]);
      fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
      fixture.bin = await installHost(fixture.root);
      const checkpoint = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
        await handleIntegrationCheckpoint(WORK_UNIT, {}, machineContext());
      }));
      expect(checkpoint.exitCode, checkpoint.stdout + checkpoint.stderr).toBe(0);
      if (onStore()) {
        expect(JSON.parse(checkpoint.stdout)).toMatchObject({
          state: "blocked", nextAction: "stop", reason: "review-closure-open",
          payload: { closure: { comparison: { kind: "difference", startingHeadSha: request.handle.target.headSha,
            currentHeadSha: fixture.headSha }, blockers: [{ kind: "code-read-owed", headSha: fixture.headSha }] } },
        });
      } else {
        expect(JSON.parse(checkpoint.stdout)).toMatchObject({
          state: "blocked", nextAction: "stop", reason: "hosted-reservation-pending",
          payload: { requirement: { id: "hosted-review-reservation", state: "pending" } },
        });
        const applicability = await withHost(fixture.bin, async () => resolveReviewStatus({
          target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha },
          sourceId,
        }, createReviewStatusPort({ cwd: fixture.root, exec })));
        expect(applicability).toMatchObject({
          state: "review-required",
          nextAction: "resolve-review-applicability",
          selectionAction: {
            projection: { selector: { sourceId, priorHead: request.handle.target.headSha, currentHead: fixture.headSha } },
            choices: ["covered", "review-required"],
          },
        });
        if (applicability.nextAction !== "resolve-review-applicability") throw new Error("expected applicability offer");
        const resolved = await runHandlerAt(fixture.root, async () => {
          await handleCandidateApplicabilityResolve(WORK_UNIT, "-", machineContext(), {
            readText: async () => JSON.stringify({
              kind: applicability.selectionAction.kind,
              offer: applicability.selectionAction,
              selection: { selectedBy: "test-user", selectedAt: "2026-10-03T00:02:00Z", choice: "review-required" },
            }),
          });
        });
        expect(resolved.exitCode, resolved.stdout + resolved.stderr).toBe(0);
        expect(JSON.parse(resolved.stdout)).toMatchObject({
          state: "resolved", nextAction: "commit-selection",
        });
        await commitState(fixture.root, "record review applicability");
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.bin = await installHost(fixture.root);
      }
      const continued = await withHost(fixture.bin, async () => resolveReviewStatus({
        target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha },
      }, createReviewStatusPort({ cwd: fixture.root, exec })));
      expect(continued).toMatchObject({
        state: "review-required", nextAction: "review-hosted-request",
        action: { provider: "codex-pr" },
      });
      if (continued.nextAction !== "review-hosted-request") throw new Error("expected continued hosted request");
      const followUp = await hostedStatusLaunch(fixture);
      phase("second hosted review");
      const resumed = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
        await handleReviewHostedRequest("-", { readText: async () => JSON.stringify({ ...continued.action, ...followUp }) });
      }));
      expect(resumed.exitCode, resumed.stdout + resumed.stderr).toBe(0);
      expect(JSON.parse(resumed.stdout)).toMatchObject({ state: "requested", nextAction: "await" });
      expect((await readBoundary(fixture.root)).boundary?.reservation).toEqual(reservation);
      const secondRequest = HostedRequestResultSchema.parse(JSON.parse(resumed.stdout));
      if (secondRequest.nextAction !== "await") throw new Error("expected second review handle");
      const secondReviewedHead = fixture.headSha;
      await writeFile(join(fixture.root, ".arc-fixture", "codex-result.json"), JSON.stringify([[{
        node_id: "codex-clean-2", html_url: "https://example.test/codex-clean-2",
        user: { id: 199175422 }, performed_via_github_app: { id: 1144995 },
        body: `Codex Review: didn't find any major issues\nReviewed commit: ${secondReviewedHead}`,
        created_at: "2026-10-03T00:03:00Z", updated_at: "2026-10-03T00:03:00Z",
      }]]));
      const secondAwaited = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
        await handleReviewHostedAwait("-", { readText: async () => JSON.stringify(secondRequest.action) });
      }));
      expect(secondAwaited.exitCode, secondAwaited.stdout + secondAwaited.stderr).toBe(0);
      expect(JSON.parse(secondAwaited.stdout)).toMatchObject({
        state: "clean", nextAction: "complete", handle: { admission: { logicalPass: 2 } },
      });
      await appendToMeta(fixture.root, ["- Completed the final integration verification.", ""]);
      // On the store recording completion moves no head, so the latest review still covers it.
      if (!onStore()) {
        await commitState(fixture.root, "record checked completion", false);
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.bin = await installHost(fixture.root);
        phase("latest completion applicability");
        const latestCoverage = await withHost(fixture.bin, async () => resolveReviewStatus({
          target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha }, sourceId,
        }, createReviewStatusPort({ cwd: fixture.root, exec })));
        expect(latestCoverage).toMatchObject({
          state: "review-required", nextAction: "resolve-review-applicability",
          selectionAction: { projection: { selector: { priorHead: secondReviewedHead } } },
        });
        if (latestCoverage.nextAction !== "resolve-review-applicability") throw new Error("expected latest coverage offer");
        const covered = await runHandlerAt(fixture.root, async () => {
          await handleCandidateApplicabilityResolve(WORK_UNIT, "-", machineContext(), {
            readText: async () => JSON.stringify({
              kind: latestCoverage.selectionAction.kind, offer: latestCoverage.selectionAction,
              selection: { selectedBy: "test-user", selectedAt: "2026-10-03T00:04:00Z", choice: "covered" },
            }),
          });
        });
        expect(covered.exitCode, covered.stdout + covered.stderr).toBe(0);
        expect(JSON.parse(covered.stdout)).toMatchObject({ state: "resolved", nextAction: "commit-selection" });
        await commitState(fixture.root, "retain complete latest review", false);
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.bin = await installHost(fixture.root);
      }
      const retained = await withHost(fixture.bin, async () => resolveReviewStatus({
        target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha }, sourceId,
      }, createReviewStatusPort({ cwd: fixture.root, exec })));
      expect(retained).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
      if (!onStore()) {
        await advanceBase({
          cwd: fixture.root, paths: [".arc/backlog/ROADMAP.md"], landing: "merge",
        });
        await git(fixture.root, ["merge", "--no-ff", "--no-edit", "-X", "theirs", "origin/main"]);
        await git(fixture.root, ["update-ref", "refs/heads/main", "origin/main"]);
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.bin = await installHost(fixture.root);
        phase("second base applicability");
        const roadmapCoverage = await withHost(fixture.bin, async () => resolveReviewStatus({
          target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha }, sourceId,
        }, createReviewStatusPort({ cwd: fixture.root, exec })));
        expect(roadmapCoverage).toMatchObject({
          state: "review-required", nextAction: "resolve-review-applicability",
          selectionAction: { projection: { selector: { priorHead: secondReviewedHead } } },
        });
        if (roadmapCoverage.nextAction !== "resolve-review-applicability") throw new Error("expected ROADMAP coverage offer");
        const roadmapCovered = await runHandlerAt(fixture.root, async () => {
          await handleCandidateApplicabilityResolve(WORK_UNIT, "-", machineContext(), {
            readText: async () => JSON.stringify({
              kind: roadmapCoverage.selectionAction.kind, offer: roadmapCoverage.selectionAction,
              selection: { selectedBy: "test-user", selectedAt: "2026-10-03T00:05:00Z", choice: "covered" },
            }),
          });
        });
        expect(roadmapCovered.exitCode, roadmapCovered.stdout + roadmapCovered.stderr).toBe(0);
        expect(JSON.parse(roadmapCovered.stdout)).toMatchObject({ state: "resolved", nextAction: "commit-selection" });
        await commitState(fixture.root, "retain review after generated base repair", false);
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.bin = await installHost(fixture.root);
        const roadmapRetained = await withHost(fixture.bin, async () => resolveReviewStatus({
          target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha }, sourceId,
        }, createReviewStatusPort({ cwd: fixture.root, exec })));
        expect(roadmapRetained, JSON.stringify(roadmapRetained)).toMatchObject({
          state: "settled", nextAction: "continue-reconcile",
        });
      }
      const defaultRetained = await statusThroughPort(fixture);
      expect(defaultRetained, JSON.stringify(defaultRetained)).toMatchObject({
        state: "settled", nextAction: "continue-reconcile",
      });
      if (convergenceScope === "full") {
        const staleOriginBase = await git(fixture.root, ["rev-list", "--max-parents=0", "HEAD"]);
        await git(fixture.root, ["remote", "rename", "origin", "upstream"]);
        await git(fixture.root, ["remote", "add", "origin", HOST_URL]);
        await git(fixture.root, ["update-ref", "refs/remotes/origin/main", staleOriginBase]);
        const customRemoteRetained = await withHost(fixture.bin, async () => resolveReviewStatus({
          target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha }, sourceId,
        }, createReviewStatusPort({ cwd: fixture.root, exec, remote: "upstream" })));
        expect(customRemoteRetained, JSON.stringify(customRemoteRetained)).toMatchObject({
          state: "settled", nextAction: "continue-reconcile",
        });
        const upstreamBase = await git(fixture.root, ["rev-parse", "--verify", "refs/remotes/upstream/main"]);
        const originBase = await git(fixture.root, ["rev-parse", "--verify", "refs/remotes/origin/main"]);
        expect(customRemoteRetained.currentBaseOid).toBe(upstreamBase);
        expect(upstreamBase, "upstream/main must differ from the stale origin/main").not.toBe(originBase);
      }
    }
  }

  phase("final response staging");
  const before = (await readBoundary(fixture.root)).boundary;
  if (before === null || before.candidateSubjectDigest === null) throw new Error("missing public boundary");
  const reviewedSubject = `sha256:${"d".repeat(64)}`;
  const response = CandidateReviewResponseEvidenceV1Schema.parse({
    transitionKind: "review-response",
    schemaVersion: 1,
    semanticsVersion: "candidate-attestation/v1",
    candidateId: envelope.candidateId,
    responseId: `sha256:${"f".repeat(64)}`,
    oldTarget: {
      revision: fixture.headSha,
      subject: { entries: [], subjectDigest: before.candidateSubjectDigest },
    },
    newTarget: {
      revision: "b".repeat(40),
      subject: { entries: [], subjectDigest: reviewedSubject },
    },
    dispositionId: `sha256:${"c".repeat(64)}`,
    approvedBy: "test-user",
    appliedBy: "test-user",
    applicability: "focused",
    verificationEvidenceRefs: ["verification://review-fix"],
    implementationChanged: true,
  });
  await stageSingletonPublicationResponse({
    cwd: fixture.root,
    exec: makeGitExec(fixture.root),
    workUnit: WORK_UNIT,
    response,
    requirePublished: true,
    workItem: await storedWorkItem(fixture.root),
  });
  const rebound = (await readBoundary(fixture.root)).boundary;
  expect(rebound).toMatchObject({
    candidateSubjectDigest: reviewedSubject,
    reservation,
  });
  // The in-repo store stages its boundary file for the response's commit; the store holds the record off the branch.
  const staged = await git(fixture.root, ["diff", "--cached", "--name-only"]);
  if (onStore()) expect(staged).toBe("");
  else expect(staged).toContain(`.arc/system/.internal/candidates/${WORK_UNIT}.boundary.json`);
}

describe("singleton hosted review after publication", () => {
  it("holds the current pass after a removed source fails and offers the next attempt at a pushed head", async () => {
    const fixture = await publishedSingleton(undefined, true);
    const { root: cwd, headSha } = fixture;
    const target = { repository: REPOSITORY, headRef: HEAD_REF, headSha };
    const held = await readBoundary(cwd);
    const candidate = await readCandidateRecordVersioned(cwd, WORK_UNIT, await access(cwd));
    if (held.boundary === null || candidate.record === null) throw new Error("missing published Candidate");
    const { candidateId, baseRevision } = candidate.record.attestation;
    const exec = makeGitExec(cwd);
    const workItem = await storedWorkItem(cwd);
    const context = createReviewCompositionContext({ cwd, exec, workItem });
    const store = context.family.ports.inFlight;
    const repositoryId = await resolveRepositoryIdentity(context.publisher, undefined, context);
    const reviewTarget = await deriveHostedReviewTarget({ cwd, exec, currentRepositoryId: repositoryId,
      approvedHeadSha: headSha, baseRevision });
    const hosted = createHostedHandleFixture({ repositoryId, reviewTarget,
      target: { repository: REPOSITORY, headSha, pullRequest: PULL_REQUEST },
      lineage: { kind: "candidate", candidateId } });
    const recorded = await recordHostedRequestAdmission(store, { repositoryId, lineage: hosted.admission.lineage,
      request: { schemaVersion: 1, provider: hosted.provider, target: hosted.target, coverage: "complete" },
      reviewTarget, requirement: hosted.admission.requirement, actorIdentity: hosted.admission.actorIdentity,
      authorizeCapacity: async () => undefined, now: hosted.artifact.createdAt });
    if (recorded.state !== "admitted") throw new Error("expected hosted attempt admission");
    const reason = "provider-supplemental-marker-unattributed";
    await recordHostedRequestConclusion(store, { admission: recorded.admission, now: hosted.artifact.createdAt,
      result: { schemaVersion: 1, mode: "review-hosted-request", provider: hosted.provider,
        attemptedProviders: [hosted.provider], requestedCoverage: "complete", state: "terminal-failure",
        nextAction: "stop", reason } });
    const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = hosted.admission.requirement;
    const reservation = createStandardReviewReservation({ candidateId, sourceId: "codex-pr",
      sources: ["codex-pr", "delegated-agent"], repository: REPOSITORY, headSha, obligation: {
        obligation, reasons, rubricVersion, rubricDigest, retrigger, count,
      } });
    await writeSubmissionBoundary(cwd, IntegrationBoundaryLocusV2Schema.parse({ ...held.boundary, reservation }),
      held.version, await access(cwd));
    const status = (sourceId?: Parameters<typeof resolveReviewStatus>[0]["sourceId"]) => withHost(fixture.bin, () => resolveReviewStatus({
      target: { ...target, headSha: fixture.headSha }, sourceId,
    }, createReviewStatusPort({ cwd, exec })));
    for (const sourceId of ["codex-pr", "delegated-agent", undefined] as const) {
      const result = await status(sourceId);
      expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "source-attempt-terminal",
        detail: expect.stringContaining(reason), remedy: { text: expect.stringMatching(/new head.*push/iu),
          argv: ["arc", "review", "status", "--target", JSON.stringify(target)] } });
      if (result.state !== "blocked") throw new Error("expected blocked review");
      expect(result.detail).toContain(hosted.provider);
      expect(result.detail).toContain(recorded.admission.admissionId);
    }
    await advanceBase({ cwd, paths: ["unrelated.txt"], contents: { "unrelated.txt": "base advance\n" }, landing: "merge" });
    await git(cwd, ["merge", "--no-edit", "origin/main"]);
    await git(cwd, ["push", "origin", HEAD_REF]);
    fixture.headSha = await git(cwd, ["rev-parse", "HEAD"]);
    fixture.bin = await installHost(cwd);
    expect(await status()).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
      action: { provider: "codex-pr", target: { headSha: fixture.headSha } } });
  }, HOSTED_REVIEW_LIFECYCLE_TIMEOUT_MS);

  it("retains the public next action through unreserved convergence and retry", async () => {
    const fixture = await publishedSingleton(undefined, true);
    expect((await readBoundary(fixture.root)).boundary)
      .toMatchObject({ locus: "publication-pending", reservation: null });
    const exec = makeGitExec(fixture.root);
    const oldTarget = await collectCandidateSubjectTarget({
      cwd: fixture.root, name: WORK_UNIT, baseBranch: "main", exec,
    });
    await writeFile(join(fixture.root, "src", "example.ts"), "export const example = false;\n");
    await git(fixture.root, ["add", "src/example.ts"]);
    await git(fixture.root, ["commit", "-m", "apply unreserved correction"]);
    const newTarget = await collectCandidateSubjectTarget({
      cwd: fixture.root, name: WORK_UNIT, baseBranch: "main", exec,
    });
    const current = await readCandidateRecordVersioned(fixture.root, WORK_UNIT, await access(fixture.root));
    if (current.record === null) throw new Error("missing Candidate response fixture");
    const correction = createCandidateReviewResponseEvidence({
      candidateId: current.record.attestation.candidateId, oldTarget, newTarget,
      dispositionId: canonicalDigest({ unreservedCorrection: 1 }),
      approvedBy: "test-user", appliedBy: "test-user", applicability: "focused",
      approvedVerification: "focused", verificationEvidenceRefs: ["verification://unreserved-correction"],
      implementationChanged: true,
    });
    await writeCandidateRecord(fixture.root, WORK_UNIT, {
      ...current.record, transitions: [...current.record.transitions, correction],
    }, current.version, await access(fixture.root));
    await stageSingletonPublicationResponse({
      cwd: fixture.root, exec, workUnit: WORK_UNIT, response: correction, requirePublished: true,
      workItem: await storedWorkItem(fixture.root),
    });
    const before = (await readBoundary(fixture.root)).boundary;
    if (before === null) throw new Error("missing published boundary");
    const converged = await runHandlerAt(fixture.root, async () => {
      await handleAttest(WORK_UNIT, {
        json: true, scope: "focused", verificationEvidenceRef: "verification://unreserved-convergence",
      }, machineContext());
    });
    expect(converged.exitCode, converged.stdout + converged.stderr).toBe(0);
    expect(JSON.parse(converged.stdout)).toMatchObject({ status: "attested", operation: "convergence", locus: before });
    const expectedMeta = {
      state: "Integrating", currentWorkflow: "integrate-work-unit", nextAction: before.nextAction.interactionText,
    };
    expect(await readMeta(fixture.root)).toMatchObject(expectedMeta);
    const retried = await runHandlerAt(fixture.root, async () => {
      await handleAttest(WORK_UNIT, { json: true }, machineContext());
    });
    expect(retried.exitCode, retried.stdout + retried.stderr).toBe(0);
    expect(JSON.parse(retried.stdout)).toMatchObject({ status: "unchanged", locus: before });
    expect(await readMeta(fixture.root)).toMatchObject(expectedMeta);
    await commitState(fixture.root, "attest unreserved convergence");
    await git(fixture.root, ["push", "origin", HEAD_REF]);
    fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
    fixture.bin = await installHost(fixture.root);
    expect(await statusThroughPort(fixture)).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
  });

  it("keeps review and publication across a base advance that merges cleanly", async () => {
    const sharedPath = "src/shared.ts";
    const sharedLines = Array.from({ length: 12 }, (_, line) => `export const entry${String(line)} = ${String(line)};`);
    const shared = (...edits: readonly number[]) => `${sharedLines
      .map((entry, line) => edits.includes(line) ? `${entry} // edited` : entry).join("\n")}\n`;
    const fixture = await publishedSingleton(async (root) => {
      await advanceBase({ cwd: root, paths: [sharedPath], contents: { [sharedPath]: shared() }, landing: "merge" });
      await git(root, ["merge", "--no-edit", "origin/main"]);
      await writeFile(join(root, sharedPath), shared(1));
      await completeLifecycleArtifacts(root);
      await git(root, ["add", "-A"]);
      await git(root, ["commit", "-m", "edit one shared entry"]);
      await git(root, ["push", "origin", HEAD_REF]);
    });
    const before = (await readStoredSubmissionBoundaryVersioned(fixture.root, WORK_UNIT, await access(fixture.root))).boundary;
    expect(before).toMatchObject({ schemaVersion: 3, locus: "publication-claimed", reservation: null });
    if (before === null) throw new Error("missing published boundary");

    await advanceBase({
      cwd: fixture.root, paths: [sharedPath], contents: { [sharedPath]: shared(10) }, landing: "merge", generation: 1,
    });
    // The base edited other lines of a file the branch changed, so the advance merges cleanly and review holds.
    expect(await statusThroughPort(fixture)).toMatchObject({
      state: "settled", movement: "overlapping", baseMovement: { merge: { state: "clean" } },
    });
    // both edits should survive the clean reconcile
    await git(fixture.root, ["merge", "--no-edit", "origin/main"]);
    expect(await readFile(join(fixture.root, sharedPath), "utf8")).toBe(shared(1, 10));
    const repaired = await runHandlerAt(fixture.root, async () => {
      await handleReviewPrePublication(WORK_UNIT, { selfReview: "settled" }, {}, machineContext());
    });
    expect(repaired.exitCode, repaired.stdout + repaired.stderr).toBe(0);

    const after = (await readStoredSubmissionBoundaryVersioned(fixture.root, WORK_UNIT, await access(fixture.root))).boundary;
    expect(after).toMatchObject({ schemaVersion: 3, locus: "publication-claimed",
      headSha: await git(fixture.root, ["rev-parse", "HEAD"]), reservation: null });
    expect(JSON.parse(repaired.stdout)).toMatchObject({ ...after });
    expect(await readMeta(fixture.root))
      .toMatchObject({ state: "Integrating", nextAction: "push and open the PR" });

    await commitState(fixture.root, "carry publication across the base merge");
    await git(fixture.root, ["push", "origin", HEAD_REF]);
    fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
    fixture.bin = await installHost(fixture.root);
    const checkpoint = await withHost(fixture.bin, async () => runHandlerAt(fixture.root, async () => {
      await handleIntegrationCheckpoint(WORK_UNIT, {}, machineContext());
    }));
    expect(checkpoint.exitCode, checkpoint.stdout + checkpoint.stderr).toBe(0);
    expect(JSON.parse(checkpoint.stdout), checkpoint.stdout).toMatchObject({ state: "ready" });
  });

  it("resolves an author edit after attestation carries publication across a clean base merge", async () => {
    const path = "src/shared.ts";
    const shared = (author: number, base: number) =>
      `export const author = ${author};\n\n\n\n\n\n\n\nexport const base = ${base};\n`;
    const { root } = await publishedSingleton(async cwd => {
      await advanceBase({ cwd, paths: [path], contents: { [path]: shared(0, 0) }, landing: "merge" });
      await git(cwd, ["merge", "--no-edit", "origin/main"]);
      await writeFile(join(cwd, path), shared(1, 0));
      await git(cwd, ["add", "--", path]);
      await git(cwd, ["commit", "-m", "edit one shared entry"]);
    }, true);
    const before = (await readBoundary(root)).boundary;
    await advanceBase({ cwd: root, paths: [path], contents: { [path]: shared(0, 1) }, landing: "merge", generation: 1 });
    await git(root, ["merge", "--no-edit", "origin/main"]);
    expect(await readFile(join(root, path), "utf8")).toBe(shared(1, 1));
    const attested = await runHandlerAt(root, () => handleAttest(WORK_UNIT, { json: true }, machineContext()));
    expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
    const carried = await readBoundary(root);
    expect(carried.boundary?.candidateSubjectDigest).not.toBe(before?.candidateSubjectDigest);
    await commitState(root, "carry publication across the base merge");
    await writeFile(join(root, path), shared(2, 1));
    await git(root, ["commit", "-am", "apply author edit"]);
    await git(root, ["push", "origin", HEAD_REF]);
    const fixture = { root, headSha: await git(root, ["rev-parse", "HEAD"]), bin: await installHost(root) };
    const status = await statusThroughPort(fixture);
    expect(status).toMatchObject({ state: "blocked", reason: "candidate-applicability-required" });
    if (status.state !== "blocked" || !("applicability" in status)) throw new Error("expected applicability selection");
    const { resolutionSelector } = CandidateApplicabilityDecisionSelectionSchema.parse(status.applicability);
    expect(carried.boundary?.candidateSubjectDigest).not.toBe(resolutionSelector.priorTarget.subject.subjectDigest);
    expect(carried.boundary?.candidateSubjectDigest).not.toBe(resolutionSelector.currentTarget.subject.subjectDigest);
    const selected = await runHandlerAt(root, () => handleCandidateApplicabilityResolve(WORK_UNIT, "-", undefined, {
      readText: async () => JSON.stringify({ ...resolutionSelector, choice: "covered", selectedBy: "test-user" }),
    }));
    expect(selected.exitCode, selected.stdout + selected.stderr).toBe(0);
    expect(JSON.parse(selected.stdout)).toMatchObject({ state: "resolved" });
    expect(await readBoundary(root)).toEqual(carried);
    expect(await statusThroughPort(fixture)).toMatchObject({
      state: "blocked", reason: "candidate-publication-refresh-required",
      remedy: { argv: ["arc", "attest", WORK_UNIT, "--json"] },
    });
  });

  it.each([
    [undefined, "focused"],
    ["codex-pr", "focused"],
    ["codex-pr", "full"],
    ["coderabbit-pr", "focused"],
  ] as const)("retains source %s with verification scope %s", retainsHostedSource, HOSTED_REVIEW_LIFECYCLE_TIMEOUT_MS);
});

describe("singleton hosted review after publication over the in-repo store", () => {
  // A record write that commits, moving the head and reopening review applicability, and a tracked ROADMAP's generated
  // base movement are the in-repo store's; the codex-pr arms above run the rest of this lifecycle on the store.
  useInRepoStoreForEach();

  it.each([
    ["codex-pr", "focused"],
    ["codex-pr", "full"],
  ] as const)("retains source %s with verification scope %s", retainsHostedSource, HOSTED_REVIEW_LIFECYCLE_TIMEOUT_MS);
});

describe("review status when the base read goes unavailable under it", () => {
  it("reports the failed base refresh, and settles once the read is restored", async () => {
    const fixture = await publishedSingleton();
    expect(await git(fixture.root, ["rev-parse", "--verify", "refs/remotes/origin/main"]))
      .toMatch(/^[0-9a-f]{40}$/u);

    const blocked = await statusThroughPort(fixture, (exec) => withUnavailableBaseRead(exec));

    expect(blocked).toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "status-unavailable",
      detail: "fatal: unable to access 'origin': Could not resolve host: origin",
      currentBaseOid: null,
      hostReview: { state: "unavailable" },
    });
    // The remedy names a re-run of the same reading, and with the base read restored that is what it reports.
    expect(await statusThroughPort(fixture)).toMatchObject({
      state: "settled",
      nextAction: "continue-reconcile",
    });
  });
});

describe("review status over a history leaving two merge bases", () => {
  /**
   * A Candidate attested over its own criss-cross merge, whose base becomes the second best ancestor after.
   *
   * the two halves cannot both precede the attestation because collecting a subject over a pair with two best
   * ancestors is refused. the branch is attested and pushed before the base moves.
   */
  async function attestedUnderAnAmbiguousBase(): Promise<Awaited<ReturnType<typeof singletonUnderReview>>> {
    let publishBase: (() => Promise<void>) | undefined;
    const fixture = await singletonUnderReview(async (root) => {
      ({ publish: publishBase } = await arrangeAmbiguousMergeBase({
        cwd: root, publishBase: "on-request",
      }));
    });
    await git(fixture.root, ["push", "origin", HEAD_REF]);
    await publishBase?.();
    return fixture;
  }

  it("reports the settled state the ambiguous reading is measured against", async () => {
    const fixture = await publishedSingleton();

    expect(await statusThroughPort(fixture)).toMatchObject({
      state: "settled",
      nextAction: "continue-reconcile",
    });
  });

  it("directs a checkpoint rerun on a base that moved only in shape", async () => {
    const fixture = await attestedUnderAnAmbiguousBase();

    // A second equally good merge base leaves nothing to prove the branch's own contribution from, rather
    // than leaving that contribution unchanged, so the reading does not settle. It names the rerun because
    // merging the base in is what collapses the two bases to one.
    expect(await statusThroughPort(fixture)).toMatchObject({
      state: "base-moved",
      nextAction: "rerun-checkpoint",
      baseMovementDetail: "The revisions have multiple best merge bases; overlap cannot be proved from one.",
      // The obligation blocks on the same history for its own reason, and says which condition held rather
      // than reporting that the target has no base at all — the reading a zero-base history would get.
      routedObligation: {
        state: "blocked",
        detail: "The Candidate target has more than one base coordinate.",
      },
    });
  });

  it("sends an ambiguous base back through the checkpoint, naming the cause beside the movement", async () => {
    const fixture = await attestedUnderAnAmbiguousBase();

    // Recoverable at this pair: merging the base in collapses the two comparison points to one, so the
    // reading keeps its rerun rather than stopping. The rerun is the route and not the correction — the
    // checkpoint it arrives at is where the merge that clears this pair is named.
    expect(await statusThroughPort(fixture)).toMatchObject({
      state: "base-moved",
      nextAction: "rerun-checkpoint",
      movement: "unknown",
      baseMovementCause: "ambiguous",
    });
  });

  it("reports the ambiguity itself, apart from a comparison it could not read", async () => {
    const fixture = await attestedUnderAnAmbiguousBase();

    const ambiguous = await statusThroughPort(fixture);
    const unreadable = await statusThroughPort(fixture, withUnreadableMergeBases);

    // Two readings that answered the same way until the analyzer kept them apart: one history the branch has
    // two comparison points against, one the boundary could not read at all.
    expect(ambiguous).toMatchObject({ baseMovement: { overlap: { status: "ambiguous" } } });
    expect(unreadable).toMatchObject({
      baseMovement: { overlap: { status: "unavailable", reason: "merge-base-failed" } },
    });
  });
});

describe("review status over a base sharing no history with the branch", () => {
  it("stops rather than inviting a rerun that cannot clear it", async () => {
    const fixture = await singletonUnderReview();
    await arrangeUnrelatedBase({ cwd: fixture.root });

    const status = await statusThroughPort(fixture);

    expect(status).toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "base-unrelated",
      movement: "unknown",
      baseMovementCause: "unrelated",
    });
    // Named positively, because the negation this replaced could not fail: `toMatchObject` compares arrays by
    // exact length, so a three-element argv never matched the four-element one offered here, and the assertion
    // passed for a correct remedy, a wrong one, and no remedy at all. What the condition needs is a common
    // ancestor, so that is what the remedy has to name.
    expect(status).toMatchObject({
      remedy: { argv: ["git", "merge", "--allow-unrelated-histories", status.currentBaseOid] },
    });
  });

  it("reports the absent common ancestor as its own reading", async () => {
    // The replacement lands after attestation, unlike the branch-side arrangements above: it moves the base
    // alone, so the reviewed revision the attestation binds is the same one either way.
    const fixture = await singletonUnderReview();
    await arrangeUnrelatedBase({ cwd: fixture.root });

    expect(await statusThroughPort(fixture)).toMatchObject({
      baseMovement: { overlap: { status: "unrelated" } },
    });
  });
});
