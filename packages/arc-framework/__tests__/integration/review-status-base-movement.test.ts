/**
 * Public review status observed across a base advance, through the production status composition.
 *
 * The status port is what threads the base read into the reducer, so these drive it rather than supplying a
 * containment fact: the repository has a real origin, the advance really moves it, and the observation comes
 * back through the same composition the review verb uses. The host is a stub on `PATH`, which is the only
 * dependency here that is not the repository itself.
 */

import { launchSizing } from "../helpers/review-protocol.js";
import { githubBranchWithoutClassicRules } from "../helpers/github-branch-rules.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";

import { afterEach, describe, expect, it, onTestFailed } from "vitest";

import { handleCandidateApplicabilityResolve } from "../../src/handlers/candidate.js";
import { handleIntegrationCheckpoint } from "../../src/handlers/integration.js";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import { handlePublish } from "../../src/handlers/lifecycle.js";
import { parseMetaRecord } from "../../src/lib/active/meta-reader.js";
import {
  handleReviewChunkingResolve,
  handleReviewHostedAwait,
  handleReviewHostedRequest,
  handleReviewPrePublication,
  handleReviewStatus,
} from "../../src/handlers/review.js";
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
import { resolveRealProgram, writeFakeProgram } from "../helpers/fake-program.js";
import { runHandlerAt } from "../helpers/handler.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { runWithPath } from "../helpers/process-path.js";
import {
  DEFAULT_PROMPTS,
  execFileAsync,
  makeGitExec,
} from "../helpers/integration.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { initInTempRepo } from "../helpers/init-temp-repo.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { seedCriteriaWalk } from "../helpers/store/review-launch.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { frontlinePolicyBoundaryV1, frontlineResolverBoundaryV2 } from "../fixtures/stored-frontline/boundaries-and-replay.js";
import { HostedRequestCommandResultSchema } from "../../src/scripts/review-gate/hosted/hosted-continuations.js";

const WORK_UNIT = "example";
const HEAD_REF = `feat/${WORK_UNIT}`;
const REPOSITORY = "owner/repository";
const HOST_URL = `git@github.com:${REPOSITORY}.git`;
const PULL_REQUEST = 41;

const roots: string[] = [];

afterEach(async () => {
  await removeGitBackedDirs(roots.splice(0));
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
    mergeable_state: "clean",
    rebaseable: true,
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
  const basePath = process.env.PATH ?? "";
  const shellPath = (path: string) => `'${path.split(sep).join("/").replaceAll("'", `'"'"'`)}'`;
  const realGit = shellPath(resolveRealProgram("git", basePath));
  const bareRepo = shellPath(join(root, ".arc-fixture", "origin.git"));
  const codexResult = shellPath(join(root, ".arc-fixture", "codex-result.json"));
  // only responses that include the live remote base need a Git process
  const readBase = `base=$(${realGit} --git-dir=${bareRepo} rev-parse refs/heads/main) || exit 1`;
  const body = [
    'case "$1:$2" in',
    `  repo:view) printf '%s\\n' '{"nameWithOwner":"${REPOSITORY}"}' ;;`,
    '  api:user) printf \'%s\\n\' \'{"id":123}\' ;;',
    `  api:repos/${REPOSITORY}) printf '%s\\n' '{"allow_merge_commit":true,"allow_squash_merge":true,"allow_rebase_merge":false}' ;;`,
    `  api:repos/${REPOSITORY}/issues/${String(PULL_REQUEST)}/comments)`,
    '    if test "$6" = "body=@coderabbitai full review"; then echo "HTTP 429 rate limited" >&2; exit 1; fi',
    '    test "$6" = "body=@codex review" || exit 1',
    `    printf '%s\\n' '{"node_id":"request-comment","html_url":"https://example.test/request","user":{"id":123},"body":"@codex review","created_at":"2026-10-03T00:00:00Z","updated_at":"2026-10-03T00:00:00Z"}' ;;`,
    `  api:repos/${REPOSITORY}/issues/${String(PULL_REQUEST)}/comments\\?*)`,
    `    if test -f ${codexResult}; then`,
    `      cat ${codexResult}`,
    "    else printf '%s\\n' '[[]]'; fi ;;",
    `  api:repos/${REPOSITORY}/pulls/${String(PULL_REQUEST)}/reviews\\?*) printf '%s\\n' '[[]]' ;;`,
    `  pr:list) printf '%s\\n' '${listed}' ;;`,
    "  pr:checks) printf '%s\\n' '[{\"name\":\"merge-ok\",\"state\":\"SUCCESS\",\"bucket\":\"pass\"}]' ;;",
    `  api:repos/${REPOSITORY}/pulls/${String(PULL_REQUEST)})`,
    `    ${readBase}`,
    `    printf '${pull}\\n' "$base" ;;`,
    `  api:repos/${REPOSITORY}/branches/main) printf '%s\\n' '{"protected":false}' ;;`,
    `  api:repos/${REPOSITORY}/commits/${TEST_MERGE})`,
    `    ${readBase}`,
    `    printf '{"parents":[{"sha":"%s"},{"sha":"${headSha}"}]}\\n' "$base" ;;`,
    "  api:--paginate) printf '%s\\n' '[[]]' ;;",
    "  api:graphql)",
    "    case \" $* \" in",
    `      *' branch=main '*) printf '%s\\n' '${JSON.stringify(githubBranchWithoutClassicRules)}' ;;`,
    `      *) printf '%s\\n' '${hostReview}' ;;`,
    "    esac ;;",
    '  *) echo "unexpected host invocation: $*" >&2; exit 1 ;;',
    "esac",
    "",
  ].join("\n");
  return await writeFakeProgram(bin, "gh", { runtime: "shell", basePath, body });
}

/** prepare a design-unit branch on a host-shaped origin */
async function singletonUnderReview(
  arrange?: (root: string) => Promise<void>,
  additionalBaseCommit = false,
  withReviewDesign = false,
): Promise<{ root: string; headSha: string; hostPath: string }> {
  const root = await initInTempRepo(DEFAULT_PROMPTS);
  roots.push(root);
  const configPath = join(root, ".arc", "system", "arc-config.yml");
  const config = await readFile(configPath, "utf8");
  // keep the stored design out of the branch whose movement the tests compare
  const untracked = config.replace(/^storage\.track_design_docs:.*$/mu, "storage.track_design_docs: none");
  await writeFile(configPath, withReviewDesign
    ? untracked.replace(/^review\.standard_sources:.*$/mu, "review.standard_sources: [coderabbit-pr, codex-pr]")
    : untracked.replace(/^review\.standard_sources:.*$/mu, "review.standard_sources: []"));
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", "init"]);
  if (additionalBaseCommit) await git(root, ["commit", "--allow-empty", "-m", "advance main before branching"]);

  const remote = join(root, ".arc-fixture", "origin.git");
  await mkdir(join(root, ".arc-fixture"), { recursive: true });
  await writeFile(join(root, ".git", "info", "exclude"), ".arc-fixture/\n", { flag: "a" });
  await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
  await git(root, ["remote", "add", "origin", remote]);
  await git(root, ["config", `url.${remote}.insteadOf`, HOST_URL]);
  await git(root, ["remote", "set-url", "origin", HOST_URL]);
  await git(root, ["push", "origin", "main"]);

  await git(root, ["switch", "-c", HEAD_REF]);
  if (onStore()) {
    // The store holds the work unit, its task list beside it, bound to this checkout.
    await seedWorkUnit(root, WORK_UNIT, {
      identity: "test-user", content: metaDocument(true), branch: HEAD_REF, bind: root,
      taskList: withReviewDesign ? TASKS + "\n## Success Criteria\n\n- [x] The work unit has an implementation.\n" : TASKS,
      records: [{ kind: "work-item/spec", content: "# Example\n" }],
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
    const attested = await runHandlerAt(root, () => handleAttest(WORK_UNIT, { json: true }, machineContext()));
    expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
  }

  return { root, headSha: await git(root, ["rev-parse", "HEAD"]), hostPath: await installHost(root) };
}

async function settlePublicationReview(root: string) {
  return runHandlerAt(root, () => handleReviewPrePublication(WORK_UNIT, { selfReview: "settled" }, {}, machineContext()));
}

/** settle the review of a head with code review off, whose launch records the author's walk alone */
async function settleReviewOff(root: string) {
  const owner = await storedWorkItem(root);
  if (owner !== undefined) await seedCriteriaWalk(root, owner);
  return settlePublicationReview(root);
}

/** The same work unit once its self-review settles and it publishes with no hosted review reserved. */
async function publishedSingleton(
  arrange?: (root: string) => Promise<void>,
): Promise<{ root: string; headSha: string; hostPath: string }> {
  const { root } = await singletonUnderReview(arrange);
  const reviewed = await settleReviewOff(root);
  expect(reviewed.exitCode, reviewed.stdout + reviewed.stderr).toBe(0);
  const published = await runHandlerAt(root, async () => {
    await handlePublish(WORK_UNIT, {
      json: true, action: "push and open the PR",
    }, machineContext());
  });
  expect(published.exitCode, published.stdout + published.stderr).toBe(0);
  await commitState(root, "publish unreserved singleton");
  await git(root, ["push", "origin", HEAD_REF]);
  return { root, headSha: await git(root, ["rev-parse", "HEAD"]), hostPath: await installHost(root) };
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

/** return the interaction context for a machine-readable invocation */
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
  fixture: { root: string; headSha: string; hostPath: string },
  wrap: (exec: GitExecLike) => GitExecLike = (exec) => exec,
) {
  return await runWithPath(fixture.hostPath, async () => resolveReviewStatus(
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

  it.each(prePublicationPoints)("starts fresh when the saved %s is outstanding", async (_point, advance) => {
    const fixture = await singletonUnderReview();
    const stored = await readBoundary(fixture.root);
    const boundary = advance(IntegrationBoundaryLocusV2Schema.parse({
      ...frontlineResolverBoundaryV2.expected, workUnit: WORK_UNIT,
    }), fixture.headSha);
    await writeSubmissionBoundary(fixture.root, boundary, stored.version, await access(fixture.root));
    const status = await statusThroughPort(fixture);
    expect(status).toMatchObject({ state: "review-required", nextAction: "continue-pre-publication",
      action: { command: `arc review pre-publication ${WORK_UNIT}` },
      routedObligation: { comparison: { kind: "none" } } });
    expect(await readBoundary(fixture.root)).toMatchObject({ boundary });
    const prepared = await runHandlerAt(fixture.root, () => handleReviewPrePublication(WORK_UNIT, {}, {}, machineContext()));
    expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
    expect((await readStoredSubmissionBoundaryVersioned(fixture.root, WORK_UNIT, await access(fixture.root))).boundary)
      .toMatchObject({ schemaVersion: 3, locus: "review-pending" });
  });

  it("settles once pre-publication review has, with only publication left", async () => {
    const fixture = await singletonUnderReview();
    const reviewed = await settleReviewOff(fixture.root);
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
    const status = await runWithPath(fixture.hostPath, () => runHandlerAt(fixture.root, () =>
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
  return { launch: { schemaVersion: 1, ...launchSizing(JSON.parse(sized.stdout)), purpose: "follow-up", criteriaReaderUnavailable: true,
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
  const reviewed = await settlePublicationReview(fixture.root);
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
  fixture.hostPath = await installHost(fixture.root);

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
      const initial = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
        target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha },
        sourceId,
      }, createReviewStatusPort({ cwd: fixture.root, exec: makeGitExec(fixture.root) })));
      if (initial.nextAction !== "review-hosted-request") throw new Error("expected initial hosted request");
      const unavailable = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
        await handleReviewHostedRequest("-", { readText: async () => JSON.stringify({ ...initial.action, ...launch }) });
      }));
      expect(unavailable.exitCode, unavailable.stdout + unavailable.stderr).toBe(0);
      expect(JSON.parse(unavailable.stdout)).toMatchObject({
        state: "rate-limited", nextAction: "try-next-source", provider: "coderabbit-pr",
      });
    }
    phase("selected hosted request");
    const selected = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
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
    const refused = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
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
    const requested = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
      await handleReviewHostedRequest("-", { readText: async () => JSON.stringify({ ...selected.action, ...launch }) });
    }));
    expect(requested.exitCode, requested.stdout + requested.stderr).toBe(0);
    const request = HostedRequestCommandResultSchema.parse(JSON.parse(requested.stdout));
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
      const competing = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
        await handleReviewHostedRequest("-", { readText: async () => JSON.stringify({ ...status.action, ...launch }) });
      }));
      expect(JSON.parse(competing.stdout)).toMatchObject(onStore()
        ? { error: { message: expect.stringContaining("arc review hosted await - with the saved handle") } }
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
    const awaited = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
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
        expect(await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
          target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha }, sourceId,
        }, createReviewStatusPort({ cwd: fixture.root, exec: makeGitExec(fixture.root) }))))
          .toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
      } else {
        await commitState(fixture.root, "record published completion", false);
        await git(fixture.root, ["push", "origin", HEAD_REF]);
        fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
        fixture.hostPath = await installHost(fixture.root);
        const completionStatus = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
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
        fixture.hostPath = await installHost(fixture.root);
      }
      const completedCheckpoint = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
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
        fixture.hostPath = await installHost(fixture.root);
        phase("first base applicability");
        const baseCoverage = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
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
        fixture.hostPath = await installHost(fixture.root);
        const baseCheckpoint = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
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
      fixture.hostPath = await installHost(fixture.root);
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
      fixture.hostPath = await installHost(fixture.root);
      const checkpoint = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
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
        const applicability = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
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
        fixture.hostPath = await installHost(fixture.root);
      }
      const continued = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
        target: { repository: REPOSITORY, headRef: HEAD_REF, headSha: fixture.headSha },
      }, createReviewStatusPort({ cwd: fixture.root, exec })));
      expect(continued).toMatchObject({
        state: "review-required", nextAction: "review-hosted-request",
        action: { provider: "codex-pr" },
      });
      if (continued.nextAction !== "review-hosted-request") throw new Error("expected continued hosted request");
      const followUp = await hostedStatusLaunch(fixture);
      phase("second hosted review");
      const resumed = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
        await handleReviewHostedRequest("-", { readText: async () => JSON.stringify({ ...continued.action, ...followUp }) });
      }));
      expect(resumed.exitCode, resumed.stdout + resumed.stderr).toBe(0);
      expect(JSON.parse(resumed.stdout)).toMatchObject({ state: "requested", nextAction: "await" });
      expect((await readBoundary(fixture.root)).boundary?.reservation).toEqual(reservation);
      const secondRequest = HostedRequestCommandResultSchema.parse(JSON.parse(resumed.stdout));
      if (secondRequest.nextAction !== "await") throw new Error("expected second review handle");
      const secondReviewedHead = fixture.headSha;
      await writeFile(join(fixture.root, ".arc-fixture", "codex-result.json"), JSON.stringify([[{
        node_id: "codex-clean-2", html_url: "https://example.test/codex-clean-2",
        user: { id: 199175422 }, performed_via_github_app: { id: 1144995 },
        body: `Codex Review: didn't find any major issues\nReviewed commit: ${secondReviewedHead}`,
        created_at: "2026-10-03T00:03:00Z", updated_at: "2026-10-03T00:03:00Z",
      }]]));
      const secondAwaited = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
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
        fixture.hostPath = await installHost(fixture.root);
        phase("latest completion applicability");
        const latestCoverage = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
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
        fixture.hostPath = await installHost(fixture.root);
      }
      const retained = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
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
        fixture.hostPath = await installHost(fixture.root);
        phase("second base applicability");
        const roadmapCoverage = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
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
        fixture.hostPath = await installHost(fixture.root);
        const roadmapRetained = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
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
        const customRemoteRetained = await runWithPath(fixture.hostPath, async () => resolveReviewStatus({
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
    // the stored action prints as the shared act and its continuation; every other boundary fact prints as stored
    const { nextAction: storedAction, ...facts } = after ?? {};
    expect(storedAction).toMatchObject({ kind: "continue-publication" });
    expect(JSON.parse(repaired.stdout)).toMatchObject({ ...facts, state: "act-ready", nextAction: "push",
      continuation: { argv: expect.arrayContaining(["arc", "review", "change-request", "open"]) } });
    expect(await readMeta(fixture.root))
      .toMatchObject({ state: "Integrating", nextAction: "push and open the PR" });

    await commitState(fixture.root, "carry publication across the base merge");
    await git(fixture.root, ["push", "origin", HEAD_REF]);
    fixture.headSha = await git(fixture.root, ["rev-parse", "HEAD"]);
    fixture.hostPath = await installHost(fixture.root);
    const checkpoint = await runWithPath(fixture.hostPath, async () => runHandlerAt(fixture.root, async () => {
      await handleIntegrationCheckpoint(WORK_UNIT, {}, machineContext());
    }));
    expect(checkpoint.exitCode, checkpoint.stdout + checkpoint.stderr).toBe(0);
    expect(JSON.parse(checkpoint.stdout), checkpoint.stdout).toMatchObject({ state: "ready" });
  });

  it("routes an author edit on an older published singleton to the standing comparison", async () => {
    const path = "src/shared.ts";
    const shared = (author: number, base: number) =>
      `export const author = ${author};\n\n\n\n\n\n\n\nexport const base = ${base};\n`;
    const { root } = await publishedSingleton(async cwd => {
      await advanceBase({ cwd, paths: [path], contents: { [path]: shared(0, 0) }, landing: "merge" });
      await git(cwd, ["merge", "--no-edit", "origin/main"]);
      await writeFile(join(cwd, path), shared(1, 0));
      await git(cwd, ["add", "--", path]);
      await git(cwd, ["commit", "-m", "edit one shared entry"]);
    });
    const before = await readStoredSubmissionBoundaryVersioned(root, WORK_UNIT, await access(root));
    const older = IntegrationBoundaryLocusV2Schema.parse({
      schemaVersion: 2, mode: "integration-boundary", workUnit: WORK_UNIT, locus: "publication-pending",
      candidateId: frontlineResolverBoundaryV2.expected.candidateId,
      candidateSubjectDigest: frontlineResolverBoundaryV2.expected.candidateSubjectDigest, reservation: null, readinessBinding: null,
      nextAction: { kind: "continue-publication", command: `git push -u origin ${HEAD_REF}`, interactionText: "Continue publication." },
    });
    await writeSubmissionBoundary(root, older, before.version, await access(root));
    const carried = await readBoundary(root);
    await advanceBase({ cwd: root, paths: [path], contents: { [path]: shared(0, 1) }, landing: "merge", generation: 1 });
    await git(root, ["merge", "--no-edit", "origin/main"]);
    expect(await readFile(join(root, path), "utf8")).toBe(shared(1, 1));
    await writeFile(join(root, path), shared(2, 1));
    await git(root, ["commit", "-am", "apply author edit"]);
    await git(root, ["push", "origin", HEAD_REF]);
    const fixture = { root, headSha: await git(root, ["rev-parse", "HEAD"]), hostPath: await installHost(root) };
    const status = await statusThroughPort(fixture);
    expect(status).toMatchObject({ nextAction: "continue-pre-publication",
      action: { command: `arc review pre-publication ${WORK_UNIT}` },
      routedObligation: { comparison: { kind: "none" } } });
    expect(status).not.toHaveProperty("applicability");
    expect(status).not.toHaveProperty("selectionAction");
    expect(await readBoundary(root)).toEqual(carried);
  });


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
        detail: "The publication boundary is unavailable.",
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
