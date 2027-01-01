/** Exact Errand review clearance across real base movement and native status composition. */

import { pullRequestRun } from "../helpers/github-published-checks.js";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { afterEach, describe, expect, it } from "vitest";
import { handleReviewChecksAwait, handleReviewLocalAttest, handleReviewLocalPrepare, handleReviewStatus } from "../../src/handlers/review.js";
import { TransientIdentityRecordV3Schema, serializeTransientIdentityRecord } from "../../src/lib/errand/identity-record.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { createReviewRequirement, createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { resolveRepositoryIdentity } from "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import { recordHostedRequestAdmission, recordHostedRequestConclusion, acknowledgeHostedRequest,
  recordHostedAwaitAttempt, readLaneProgress } from "../../src/scripts/review-gate/lane-progress.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import type { HostedRequestHandle } from "../../src/scripts/review-gate/hosted/request.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { prepareLocalReview } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { createLocalAttestDependencies } from "../../src/scripts/review-gate/runtime/local-attest-composition.js";
import { attestLocalReviewCommand } from "../../src/scripts/review-gate/runtime/local-attest-command.js";
import { HEAD_CHECKS_UNREPORTED_NOTE as unreported } from "../../src/scripts/review-gate/checks-await.js";
import { createReviewStatusPort } from "../../src/scripts/review-gate/status-composition.js";
import { resolveReviewStatus, ReviewStatusCommandResultSchema } from "../../src/scripts/review-gate/status.js";
import { readErrandRoutedObligation } from "../../src/scripts/review-gate/status-errand.js";
import { BaseMovementObservationSchema } from "../../src/lib/evidence-applicability/index.js";
import {
  advanceBase, arrangeBranchSide, movementPaths, arrangeAmbiguousMergeBase, arrangeUnrelatedBase,
  withUnreadableMergeBases, type GitExecLike, type BaseMovementKind,
} from "../helpers/base-advance.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { OwnerIdentitySchema, recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { reviewInFlight } from "../fixtures/review-response-policy.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { runHandlerAt } from "../helpers/handler.js";
import { makeGitExec, execFileAsync } from "../helpers/integration.js";
import { readStoreRecord, seedProjectIdentity, seedStore } from "../helpers/store/seed-store.js";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";
import { seedHostedReviewLaunch, seedLocalReviewLaunch } from "../helpers/store/review-launch.js";
import { completeHostedReview } from "../../src/lib/git/hosted-review-starting-point.js";
import { LocalAttestCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";

const roots: string[] = [];
const repository = "owner/repo";
const pullRequest = 42;
const slug = "review-currency";
const importedBranch = `chore/${slug}`;
const claimId = "0123456789abcdef0123456789abcdef";
const hostedFailureReason = "provider-supplemental-marker-unattributed";

afterEach(async () => {
  await removeGitBackedDirs(roots.splice(0));
});

const IDENTITY = SlugSchema.parse("andrew");
const ERRAND = OwnerIdentitySchema.parse({ type: "work-item", name: slug });

/** Whether the running case is on the store, which holds the Errand as a record and its review in the Errand's records,
 * rather than on the in-repo store, which keeps both in repository-wide Git state. */
function onStore(): boolean {
  return (process.env[IN_REPO_STORE_OVERRIDE] ?? "") === "";
}

/** The Errand's stored work item, which the store's review records belong to; the in-repo store names none. */
async function errandWorkItem(root: string): Promise<OwnerIdentity | undefined> {
  return onStore() ? (await readStoreRecord(root, IDENTITY, recordReferences["work-item/record"](ERRAND))).reference.owner
    : undefined;
}

/** The review operations the running store keeps for the Errand, and the repository identity it keys them by. */
async function reviewAccess(root: string) {
  const exec = makeGitExec(root);
  const workItem = await errandWorkItem(root);
  const repositoryId = workItem === undefined
    ? await resolveRepositoryIdentity(new RepositoryGitCommonStatePublisher(exec, root))
    : await createReviewCompositionContext({ cwd: root, exec, workItem }).projectId();
  return { operations: reviewInFlight(root, workItem), repositoryId };
}

async function git(root: string, args: readonly string[]): Promise<string> {
  return (await execFileAsync("git", [...args], { cwd: root })).stdout.trim();
}

async function withHost<T>(hostPath: string, run: () => Promise<T>): Promise<T> {
  const prior = process.env.PATH;
  process.env.PATH = hostPath;
  try {
    return await run();
  } finally {
    if (prior === undefined) delete process.env.PATH;
    else process.env.PATH = prior;
  }
}

type CheckReport = "green" | "pending" | "failed" | "unavailable";
const branchRulesRead = ".arc-fixture/branch-rules-read";

async function installHost(root: string, headSha: string, remote: string, branch: string,
  event: "pull_request" | "workflow_dispatch" | null = "pull_request", contexts: string[] = [],
  report: CheckReport = "green", rulesUnavailable = false): Promise<string> {
  const bin = join(root, ".arc-fixture", "bin");
  await mkdir(bin, { recursive: true });
  const candidate = {
    number: pullRequest, url: `https://github.com/${repository}/pull/${pullRequest}`,
    state: "OPEN", baseRefName: "main", headRefName: branch, headRefOid: headSha,
  };
  const pull = { number: pullRequest, state: "open", merged: false, draft: false,
    head: { ref: branch, sha: headSha, repo: { full_name: repository } },
    base: { ref: "main", repo: { full_name: repository } } };
  const hostReview = { data: { repository: { pullRequest: {
    reviewDecision: null, latestOpinionatedReviews: { nodes: [] },
    reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
  } } } };
  const runs = event === null ? [] : [pullRequestRun({
    event, head_sha: headSha, pull_requests: [{ number: pullRequest, head: { sha: headSha }, base: { repo: { id: 49 } } }],
    ...(report === "pending" ? { status: "in_progress", conclusion: null } : {}),
    ...(report === "failed" ? { conclusion: "failure" } : {}),
  })];
  const checkRows = event === null ? [] : contexts.map(name => ({
    name, link: `https://github.com/${repository}/actions/runs/151/job/123`,
    state: { green: "SUCCESS", pending: "IN_PROGRESS", failed: "FAILURE", unavailable: "SUCCESS" }[report],
    bucket: { green: "pass", pending: "pending", failed: "fail", unavailable: "pass" }[report],
  }));
  const classicRules = { data: { repository: { mergeQueue: null, ref: {
    branchProtectionRule: contexts.length === 0 ? null : {
      requiresLinearHistory: false, requiresConversationResolution: false, requiresCommitSignatures: false, requiresDeployments: false,
      lockBranch: false,
    }, refUpdateRule: null,
  } } } };
  const body = `const args = process.argv.slice(2);
const command = args.slice(0, 2).join(" ");
const print = value => console.log(JSON.stringify(value));
if (command === "repo view") print({ nameWithOwner: ${JSON.stringify(repository)} });
else if (command === "pr list") print(${JSON.stringify([candidate])});
else if (command === "pr checks") {
  const rows = ${JSON.stringify(checkRows)};
  if (${report === "unavailable"}) { console.error("HTTP 403"); process.exitCode = 1; }
  else if (rows.length > 0) print(rows);
  else { console.error("no required checks reported"); process.exitCode = 1; }
}
else if (command === "api repos/${repository}/pulls/${pullRequest}") {
  const pull = ${JSON.stringify(pull)};
  const sha = require("node:child_process").execFileSync("git",
    ["--git-dir", ${JSON.stringify(remote)}, "rev-parse", "refs/heads/main"], { encoding: "utf8" }).trim();
  print({ ...pull, base: { ...pull.base, sha } });
}
else if (command === "api repos/${repository}/branches/main") {
  if (${rulesUnavailable}) { console.error("HTTP 403"); process.exitCode = 1; }
  else print(${JSON.stringify(contexts.length === 0 ? { name: "main", protected: false }
    : { name: "main", protected: true, protection: { required_status_checks: { contexts, enforcement_level: "everyone" } } })});
}
else if (command === "api repos/${repository}") print({ allow_merge_commit: true, allow_squash_merge: false, allow_rebase_merge: false });
else if (command === "api graphql" && args.some(arg => arg.startsWith("query=") && arg.includes("mergeQueue"))) {
  require("node:fs").appendFileSync(${JSON.stringify(join(root, branchRulesRead))}, "read\\n");
  print(${JSON.stringify(classicRules)});
}
else if (command === "api graphql") print(${JSON.stringify(hostReview)});
else if (command === "api --paginate")
  print(args.some(arg => arg.includes("/actions/runs?")) ? ${JSON.stringify([{ workflow_runs: runs }])} : [[]]);
else { console.error("unexpected host invocation:", ...args); process.exitCode = 1; }
`;
  return await writeFakeProgram(bin, "gh", { runtime: "node", basePath: process.env.PATH ?? "", body });
}

async function recordHostedReview(root: string, base: string, head: string, outcome: ReviewOutcome, branch: string,
  recordStartingPoint = true) {
  const { operations: store, repositoryId } = await reviewAccess(root);
  const standardReview = {
    obligation: "required" as const, reasons: ["sensitive-change-set" as const],
    rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    retrigger: "full-final" as const, count: 1 as const,
  };
  const target = { repository, pullRequest, headSha: head };
  const vehicle = { kind: "errand" as const, key: slug, claimId, branch, sources: ["codex-pr"], standardReview };
  const reviewTarget = createReviewTarget({
    schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set", repositoryId,
    baseRef: "main", diffBaseSha: base, diffBaseTree: await git(root, ["rev-parse", `${base}^{tree}`]),
    headSha: head, headTree: await git(root, ["rev-parse", `${head}^{tree}`]),
  });
  const requirement = createReviewRequirement({
    target: reviewTarget, projection: standardReview,
    acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }], initialAdmission: "automatic",
  });
  if (requirement === null) throw new Error("review requirement missing");
  const admitted = await recordHostedRequestAdmission(store, {
    repositoryId, lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: head },
    request: { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete",
      vehicle: { kind: "errand", standardReview } },
    progressVehicle: vehicle, reviewTarget, requirement, actorIdentity: "github-user-1",
    authorizeCapacity: async () => undefined, now: "2026-10-01T00:00:00Z",
  });
  if (admitted.state !== "admitted") throw new Error("review admission missing");
  const workItem = await errandWorkItem(root);
  if (workItem !== undefined) {
    const context = createReviewCompositionContext({ cwd: root, exec: makeGitExec(root), workItem });
    await seedHostedReviewLaunch(context.store, workItem, admitted.admission, "2026-10-01T00:00:00Z");
  }
  if (outcome === "terminal-failure") {
    await recordHostedRequestConclusion(store, { admission: admitted.admission, now: "2026-10-01T00:00:01Z",
      result: { schemaVersion: 1, mode: "review-hosted-request", provider: "codex-pr",
        attemptedProviders: ["codex-pr"], requestedCoverage: "complete", state: "terminal-failure",
        nextAction: "stop", reason: hostedFailureReason } });
    return;
  }
  const handle: HostedRequestHandle = {
    schemaVersion: 1, provider: "codex-pr", requestedCoverage: "complete", effectiveCoverage: "complete",
    target, vehicle, admission: admitted.admission,
    artifact: { kind: "issue-comment", id: "review-request", url: "https://example.test/request",
      createdAt: "2026-10-01T00:00:00Z" },
  };
  await acknowledgeHostedRequest(store, { admission: admitted.admission, handle, now: "2026-10-01T00:00:01Z" });
  const reviewUrl = "https://example.test/review";
  const completion = workItem === undefined || !recordStartingPoint ? undefined : await completeHostedReview({ cwd: root, exec: makeGitExec(root) },
    { headSha: head, admittedBase: "main", earlierStartingPoint: null,
      observation: { baseTipSha: base, mergeBaseSha: base, pullRequestBase: "main" } },
    { kind: "live", pullRequestHeadSha: head, pullRequestBase: "main", readBaseTip: () => Promise.resolve(base) });
  if (completion !== undefined && completion.kind !== "starting-point") throw new Error(JSON.stringify(completion));
  await recordHostedAwaitAttempt(store, {
    repositoryId,
    result: outcome === "clean"
      ? { schemaVersion: 1, mode: "review-hosted-await", handle, state: "clean", nextAction: "complete", reviewUrl, completion }
      : { schemaVersion: 1, mode: "review-hosted-await", handle, state: "findings", nextAction: "triage", reviewUrl,
        completion,
        findings: [{
          findingId: "finding-1", origin: "review-body", reviewId: "review-1", fingerprint: "fingerprint-1",
          settlement: "not-applicable", severity: "major", locus: "src/branch-only-surface.ts:1", url: reviewUrl,
          body: "The reviewed change needs a correction.", sourceOrdinal: 1,
        }] },
    now: "2026-10-01T00:00:02Z",
  });
}

async function recordLocalReview(root: string, status: "complete" | "failed" = "complete") {
  const output: string[] = [];
  const exits: number[] = [];
  const workItem = await errandWorkItem(root);
  const invocation = { cwd: root, exec: makeGitExec(root), ...(workItem === undefined ? {} : { workItem }) };
  const boundary = {
    resolveRoot: () => root, write: (text: string) => output.push(text), setExitCode: (code: number) => exits.push(code),
  };
  await handleReviewLocalPrepare("-", {
    ...boundary,
    prepare: (input) => prepareLocalReview(input, createLocalPrepareDependencies(invocation)),
    readText: async () => JSON.stringify({
      schemaVersion: 1, evaluatorIdentity: "fresh-subagent/independent-reviewer",
      routingFacts: { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "atomic",
        ownership: "self", surfaceAuthority: "ordinary" },
      policyJudgment: { invocation: { mode: "force", sourceId: "delegated-agent" } },
    }),
  });
  expect(exits, output.join("")).toEqual([]);
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(JSON.parse(output.join("")));
  if (prepared.state !== "ready") throw new Error("local review not ready");
  output.length = 0;
  await handleReviewLocalAttest("-", {
    ...boundary,
    attest: (input) => attestLocalReviewCommand(input, createLocalAttestDependencies(invocation)),
    readText: async () => JSON.stringify({
      schemaVersion: 1, operationId: prepared.payload.operationId,
      result: { status, result: status === "complete" ? "clean" : null, evaluatorIdentity: "fresh-subagent/independent-reviewer",
        reviewRunId: `run-${prepared.payload.operationId}`, targetId: prepared.payload.target.targetId, applicabilityId: null, findings: [],
        ...(status === "complete" ? { disclosure: evaluatorDisclosure() } : {}) },
    }),
  });
  expect(exits, output.join("")).toEqual([]);
  expect(LocalAttestCommandEnvelopeSchema.parse(JSON.parse(output.join("")))).toMatchObject({
    state: status === "complete" ? "attested-current" : "not-attestable",
  });
  if (workItem !== undefined) {
    const context = createReviewCompositionContext(invocation);
    if (context.family.mode !== "stored") throw new Error("Expected native review ports");
    const ended = await context.family.ports.outcomes.read(prepared.payload.operationId);
    if (ended === null) throw new Error("Expected a stored local result");
    await seedLocalReviewLaunch(context.store, workItem, ended.value);
  }
}

type ReviewOutcome = "clean" | "findings" | "terminal-failure";

interface ReviewedErrandOptions {
  readonly importedClaim?: boolean;
  readonly recordStartingPoint?: boolean;
  /** Further branch-side history, returning a deferred base publication when one is needed. */
  readonly arrange?: (root: string) => Promise<(() => Promise<void>) | undefined>;
  /** Files the base carries before the branch forks, keyed by repository path. */
  readonly seed?: Readonly<Record<string, string>>;
  readonly outcome?: ReviewOutcome;
  readonly localStatus?: "complete" | "failed";
  /** Configuration lines appended after the base branch setting. */
  readonly config?: string;
}

async function reviewedErrand(
  carrier: "hosted" | "local",
  kind: BaseMovementKind,
  options: ReviewedErrandOptions = {},
) {
  const root = await createTempRepoCore({ prefix: "arc-errand-currency-", identity: "andrew" });
  roots.push(root);
  const branch = onStore() && !options.importedClaim ? `${importedBranch}-01234567` : importedBranch;
  const record = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", slug, claimId, purpose: "errand", origin: "description", originEntry: null,
    intent: "Review one exact Errand", branch, state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z",
  });
  if (onStore()) {
    await writeFile(join(root, "README.md"), "# Fixture\n");
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "base"]);
    // The store holds the Errand as its record, linked to its branch, in a project no `arc init` minted, and the
    // checkout carries the Errand's claim, as its open leaves them.
    const project = await seedProjectIdentity(root, IDENTITY);
    await seedStore(root, IDENTITY, [{ reference: recordReferences["work-item/record"](ERRAND),
      content: serializeTransientIdentityRecord(TransientIdentityRecordV3Schema.parse({ ...record, owner: "andrew" })),
      placement: { kind: "active" },
      links: { branches: [{ repository: project, ref: branch, linkedAs: "created", excluded: [] }] } }]);
    await writeFile(join(root, ".git", "info", "exclude"), ".arc/system/.internal/worktree-marker.json\n", { flag: "a" });
    await writeWorktreeMarker(root, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: "2026-10-01T00:00:00.000Z",
      createdFor: { kind: "errand", slug, claimId }, provisioning: "ready" });
  } else {
    await writeFile(join(root, slug), serializeTransientIdentityRecord(record));
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "base and identity"]);
    await git(root, ["update-ref", "refs/arc/user/andrew/errands", "HEAD"]);
  }
  await mkdir(join(root, ".arc", "system"), { recursive: true });
  for (const [path, content] of Object.entries(options.seed ?? {})) {
    await mkdir(join(root, dirname(path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  await writeFile(join(root, ".arc", "system", "arc-config.yml"), `branch.base: main\n${options.config ?? ""}`);
  await git(root, ["add", "."]);
  await git(root, ["commit", "-m", "configure base"]);
  const base = await git(root, ["rev-parse", "HEAD"]);
  const remote = join(root, ".arc-fixture", "origin.git");
  await mkdir(join(root, ".arc-fixture"), { recursive: true });
  await writeFile(join(root, ".git", "info", "exclude"), ".arc-fixture/\n", { flag: "a" });
  await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
  const hostUrl = `git@github.com:${repository}.git`;
  await git(root, ["remote", "add", "origin", hostUrl]);
  await git(root, ["config", `url.${remote}.insteadOf`, hostUrl]);
  await git(root, ["push", "origin", "main"]);
  await git(root, ["switch", "-c", branch]);
  const paths = movementPaths(kind, slug);
  await arrangeBranchSide({ cwd: root, paths: paths.branch });
  const publish = await options.arrange?.(root);
  const headSha = await git(root, ["rev-parse", "HEAD"]);
  await git(root, ["push", "origin", branch]);
  const hostPath = await installHost(root, headSha, remote, branch);
  await withHost(hostPath, async () => {
    if (carrier === "hosted") await recordHostedReview(root, base, headSha, options.outcome ?? "clean", branch, options.recordStartingPoint);
    else await recordLocalReview(root, options.localStatus);
  });
  const target = { repository, headRef: branch, headSha };
  const status = async (
    wrap: (exec: GitExecLike) => GitExecLike = (exec) => exec,
    current: typeof target = target,
    options: { additionalPass?: string; source?: string } = {},
  ) => withHost(hostPath, async () => {
    const output: string[] = [];
    const exits: number[] = [];
    await handleReviewStatus({ target: JSON.stringify(current), ...options }, undefined, {
      resolveRoot: () => root,
      resolve: (_root, request) => resolveReviewStatus(request, createReviewStatusPort({ cwd: root, exec: wrap(makeGitExec(root)) })),
      write: (text) => output.push(text), setExitCode: (code) => exits.push(code),
    });
    expect(exits, output.join("")).toEqual([]);
    return ReviewStatusCommandResultSchema.parse(JSON.parse(output.join("")));
  });
  /**
   * Merge the published base into the branch, as the approved append-only reconcile does, and publish it.
   *
   * @param resolve - Resolves the conflicts of a merge that cannot complete on its own; omitted, the merge must.
   */
  const reconcile = async (resolve?: () => Promise<void>): Promise<typeof target> => {
    await git(root, ["fetch", "origin", "main"]);
    const merge = git(root, ["-c", "core.hooksPath=/dev/null", "merge", "--no-edit", "refs/remotes/origin/main"]);
    if (resolve === undefined) await merge;
    else {
      await expect(merge).rejects.toThrow();
      await resolve();
      await git(root, ["-c", "core.hooksPath=/dev/null", "commit", "--no-edit"]);
    }
    const reconciled = await git(root, ["rev-parse", "HEAD"]);
    await git(root, ["push", "origin", branch]);
    await installHost(root, reconciled, remote, branch);
    return { ...target, headSha: reconciled };
  };
  return { root, base, target, paths, status, publish, reconcile,
    awaitChecks: async (expectedExitCode = 0) => withHost(hostPath, async () => {
      const result = await runHandlerAt(root, () => handleReviewChecksAwait({ repository, pullRequest: String(pullRequest), headSha,
        timeoutMs: "1500", pollIntervalMs: "100" }, {
        readTimingSettings: async () => ({ "review.checks_await_timeout_seconds": "30", "review.checks_await_initial_poll_interval_seconds": "1" }),
      }));
      expect(result.exitCode, result.stdout + result.stderr).toBe(expectedExitCode);
      return JSON.parse(result.stdout) as unknown;
    }),
    setHostRun: (event: "pull_request" | "workflow_dispatch" | null, contexts: string[] = [],
      report: CheckReport = "green", rulesUnavailable = false) =>
      installHost(root, headSha, remote, branch, event, contexts, report, rulesUnavailable) };
}

/** Publish one base-side edit to an existing file, leaving the checkout untouched. */
async function advanceBaseFile(root: string, path: string, content: string): Promise<string> {
  return (await advanceBase({ cwd: root, paths: [path], contents: { [path]: content }, message: "edit the base side" }))
    .head;
}

const baselinePath = "lint-baseline.json";
const baselineLines = Array.from({ length: 12 }, (_, line) => `entry ${String(line)}`);

/** The seeded baseline file, with each named line edited by the named side. */
function editBaseline(...edits: readonly (readonly [line: number, side: string])[]): string {
  return `${baselineLines.map((entry, index) => {
    const side = edits.find(([line]) => line === index)?.[1];
    return side === undefined ? entry : `${entry} removed by ${side}`;
  }).join("\n")}\n`;
}

/** A reviewed Errand whose branch edits one line of the seeded baseline file. */
async function reviewedBaselineEdit(carrier: "hosted" | "local" = "hosted") {
  return reviewedErrand(carrier, "disjoint", {
    seed: { [baselinePath]: editBaseline() },
    arrange: async (root) => {
      await writeFile(join(root, baselinePath), editBaseline([1, "branch"]));
      await git(root, ["add", "--", baselinePath]);
      await git(root, ["-c", "core.hooksPath=/dev/null", "commit", "-m", "remove a branch-side baseline entry"]);
      return undefined;
    },
  });
}

/** A reviewed Errand's review stays settled once the base moves by the given kind. */
async function keepsReviewSettled(carrier: "hosted" | "local", kind: BaseMovementKind): Promise<void> {
  const fixture = await reviewedErrand(carrier, kind);
  const before = await fixture.status();
  expect(before, JSON.stringify(before)).toMatchObject({ routedObligation: { state: "settled" } });
  const advanced = await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
  await expect(git(fixture.root, ["merge-base", "--is-ancestor", advanced.head, fixture.target.headSha])).rejects.toThrow();
  expect(await fixture.status()).toMatchObject({
    routedObligation: { state: "settled" }, currentBaseOid: advanced.head, movement: "disjoint",
  });
}

describe("Errand review currency across base movement", () => {
  it("holds a terminal hosted failure at the exact Errand head until a new head is pushed", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint", { outcome: "terminal-failure" });
    for (const source of [undefined, "codex-pr"]) {
      expect(await fixture.status(undefined, undefined, { source })).toMatchObject({
        state: "blocked", nextAction: "stop", reason: "source-attempt-terminal",
        detail: expect.stringContaining(hostedFailureReason),
        remedy: { argv: ["arc", "review", "status", "--target", JSON.stringify(fixture.target)] },
      });
    }

    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const pushed = await fixture.reconcile();
    expect(pushed.headSha).not.toBe(fixture.target.headSha);
    for (const source of [undefined, "codex-pr"]) {
      expect(await fixture.status(undefined, pushed, { source })).toMatchObject({
        target: pushed, state: "review-required", routedObligation: { state: "review-required" },
      });
    }
  });

  it("keeps an Errand with a failed local review on the review path at the same head", async () => {
    const fixture = await reviewedErrand("local", "disjoint", { localStatus: "failed" });
    expect(await fixture.status()).toMatchObject({
      target: fixture.target, state: "review-required",
      routedObligation: { state: "review-required", detail: "The exact Errand standard-review lane is not settled." },
    });
  });

  it("exercises the branch spelling of a freshly opened stored Errand", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint");
    const checkedOut = await git(fixture.root, ["branch", "--show-current"]);
    const stored = await readStoreRecord(fixture.root, IDENTITY, recordReferences["work-item/record"](ERRAND));
    expect(TransientIdentityRecordV3Schema.parse(JSON.parse(stored.content)).branch).toBe(checkedOut);
    expect(stored.links).toMatchObject({ branches: [{ ref: checkedOut, linkedAs: "created" }] });
    expect(fixture.target.headRef).toBe(checkedOut);
    expect(await fixture.status()).toMatchObject({ routedObligation: { state: "settled" } });
    expect(checkedOut).toMatch(/^chore\/review-currency-[0-9a-f]{8}$/u);
  });

  it("keeps review settled for an imported Errand with an unsuffixed branch", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint", { importedClaim: true });
    const advanced = await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    expect(fixture.target.headRef).toBe(importedBranch);
    expect(await fixture.status()).toMatchObject({
      routedObligation: { state: "settled" }, currentBaseOid: advanced.head, movement: "disjoint",
    });
  });

  it.each(["hosted", "local"] as const)("keeps %s review settled after disjoint movement", async (carrier) => {
    await keepsReviewSettled(carrier, "disjoint");
  });

  it.each(["hosted", "local"] as const)("keeps overlapping %s review on the review path", async (carrier) => {
    const fixture = await reviewedErrand(carrier, "overlapping-substantive");
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const status = await fixture.status();
    expect(status).toMatchObject({
      routedObligation: { state: "blocked", comparison: { kind: "reconcile-first" } },
      baseMovement: { overlap: { status: "available", substantivePaths: fixture.paths.base } },
    });
  });

  it("keeps review settled when the base edits other lines of a reviewed file", async () => {
    const fixture = await reviewedBaselineEdit();
    const advanced = await advanceBaseFile(fixture.root, baselinePath, editBaseline([10, "base"]));
    const status = await fixture.status();
    expect(status, JSON.stringify(status)).toMatchObject({
      routedObligation: { state: "settled" },
      currentBaseOid: advanced,
      movement: "overlapping",
      baseMovement: { overlap: { substantivePaths: [baselinePath] }, merge: { state: "clean" } },
    });
    expect(status).not.toMatchObject({ state: "base-moved" });
  });

  it("refuses to carry review when overlap cannot be read", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint");
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    expect(await fixture.status(withUnreadableMergeBases)).toMatchObject({
      routedObligation: { state: "blocked", comparison: { kind: "could-not-run" } },
      baseMovement: { overlap: { status: "unavailable", reason: "merge-base-failed" } },
    });
  });

  it("refuses to carry review over an unrelated base", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint");
    await arrangeUnrelatedBase({ cwd: fixture.root });
    expect(await fixture.status()).toMatchObject({
      routedObligation: { state: "blocked", comparison: { kind: "could-not-run", reason: "base-unrelated" } },
      baseMovement: { overlap: { status: "unrelated" } },
    });
  });

  it("refuses to carry review over ambiguous comparison ancestry", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint", { arrange: async (root) => {
      const arranged = await arrangeAmbiguousMergeBase({ cwd: root, publishBase: "on-request" });
      return arranged.publish;
    } });
    if (fixture.publish === undefined) throw new Error("base publication missing");
    expect(await fixture.status()).toMatchObject({ routedObligation: { state: "settled" } });
    await fixture.publish();
    expect(await fixture.status()).toMatchObject({
      routedObligation: { state: "blocked", comparison: { kind: "could-not-run", reason: "ambiguous-merge-base" } },
      baseMovement: { overlap: { status: "ambiguous" } },
    });
  });

  it.each(["repository", "change-request", "base", "head", "absent"] as const)(
    "uses the observed base tip with %s movement binding", async (mismatch) => {
      const fixture = await reviewedErrand("hosted", "disjoint");
      const advanced = await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
      const observed = await fixture.status();
      if (!("baseMovement" in observed) || observed.baseMovement == null) throw new Error("movement missing");
      const coordinates = observed.baseMovement.coordinates;
      const movement = BaseMovementObservationSchema.parse({ ...observed.baseMovement, coordinates: {
        ...coordinates,
        ...(mismatch === "repository" ? { repository: "other/repo" } : {}),
        ...(mismatch === "change-request" ? { changeRequest: 43 } : {}),
        ...(mismatch === "base" ? { base: fixture.base } : {}),
        ...(mismatch === "head" ? { head: fixture.base } : {}),
      } });
      expect(await readErrandRoutedObligation({
        cwd: fixture.root, exec: makeGitExec(fixture.root), rawExec: createRawGitExec(fixture.root),
        target: fixture.target, pullRequest,
        currentBaseOid: advanced.head, ...(mismatch === "absent" ? {} : { baseMovement: movement }),
      })).toMatchObject({ state: "settled", comparison: { kind: "carries" } });
    },
  );
});

describe("Errand review currency across regenerable base movement over the in-repo store", () => {
  // Regenerable-only movement commits the tracked ROADMAP, which the store refuses on the branch; the classifier arm
  // it exercises is the in-repo store's.
  useInRepoStoreForEach();

  it.each(["hosted", "local"] as const)("keeps %s review settled after overlapping-regenerable-only movement",
    async (carrier) => {
      await keepsReviewSettled(carrier, "overlapping-regenerable-only");
    });
});

/** Read the claim's standard-review progress as projected onto one head. */
async function standardProgress(root: string, headSha: string) {
  const { operations, repositoryId } = await reviewAccess(root);
  return readLaneProgress(operations, {
    lane: "standard", repositoryId, headSha,
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha },
  });
}

describe("Errand review carry across an approved base merge", () => {
  it("requires a standing comparison before carrying an older hosted look", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint", { recordStartingPoint: false });
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const reconciled = await fixture.reconcile();
    expect(await fixture.status(undefined, reconciled)).toMatchObject({
      routedObligation: { state: "review-required", comparison: { kind: "none" } },
    });
  });

  it("names the conflicting paths when the last read is reapplied after a hand resolution", async () => {
    const fixture = await reviewedBaselineEdit("local");
    await advanceBaseFile(fixture.root, baselinePath, editBaseline([2, "base"]));
    const reconciled = await fixture.reconcile(async () => {
      await writeFile(join(fixture.root, baselinePath), editBaseline([1, "branch"], [2, "base"]));
      await git(fixture.root, ["add", "--", baselinePath]);
    });
    expect(await fixture.status(undefined, reconciled)).toMatchObject({
      routedObligation: { state: "review-required", comparison: {
        kind: "conflicted-reapplication", conflictedPaths: [baselinePath],
      } },
    });
  });

  it.each([
    ["overlapping-substantive", "reconcile-first"],
    ["disjoint", "carries"],
  ] as const)("reports the comparison after %s base movement", async (movement, kind) => {
    const fixture = await reviewedErrand("local", movement);
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    expect(await fixture.status()).toMatchObject({ routedObligation: { comparison: { kind } } });
    expect(await fixture.status(withUnreadableMergeBases)).toMatchObject({
      routedObligation: { comparison: { kind: "could-not-run", recovery: { kind: "retry" } } },
    });
  });

  it("reports the difference from the last read at a reconciled head", async () => {
    const fixture = await reviewedErrand("local", "disjoint");
    await writeFile(join(fixture.root, fixture.paths.branch[0] ?? ""), "corrected after review\n");
    await git(fixture.root, ["add", "--", ...fixture.paths.branch]);
    await git(fixture.root, ["-c", "core.hooksPath=/dev/null", "commit", "-m", "correct the change after review"]);
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const reconciled = await fixture.reconcile();
    const status = await fixture.status(undefined, reconciled);
    expect(status).toMatchObject({
      routedObligation: {
        state: "review-required",
        comparison: {
          kind: "difference",
          startingHeadSha: fixture.target.headSha,
          currentHeadSha: reconciled.headSha,
          conflictedPaths: [],
          trees: [expect.any(String), expect.any(String)],
        },
      },
    });
  });

  it.each(["hosted", "local"] as const)("carries settled %s review onto a mechanical base merge", async (carrier) => {
    const fixture = await reviewedErrand(carrier, "disjoint");
    const advanced = await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const reconciled = await fixture.reconcile();
    const status = await fixture.status(undefined, reconciled);
    expect(status, JSON.stringify(status)).toMatchObject({
      routedObligation: {
        state: "settled",
        detail: expect.stringContaining(`review of ${fixture.target.headSha} carries to this head`),
      },
      currentBaseOid: advanced.head,
    });
    expect(await standardProgress(fixture.root, reconciled.headSha))
      .toMatchObject({ status: "recorded", completedPasses: 1, attempts: [] });
  });

  it("withholds the carry when an additional pass is authorized at the reconciled head", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint", {
      config: "review.standard_sources: [codex-pr, delegated-agent]\n",
    });
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const reconciled = await fixture.reconcile();
    expect(await fixture.status(undefined, reconciled)).toMatchObject({ routedObligation: { state: "settled" } });
    expect(await fixture.status(undefined, reconciled, { source: "delegated-agent" })).toMatchObject({ routedObligation: {
      state: "settled", detail: expect.stringContaining("`codex-pr` did this review, and naming `delegated-agent` does not reopen it.") } });
    const prior = await standardProgress(fixture.root, fixture.target.headSha);
    const producer = prior.status === "recorded" ? prior.attempts.at(-1)?.attemptId : undefined;
    expect(producer).toBeDefined();
    const additionalPass = JSON.stringify({
      target: { repository, pullRequest, headSha: reconciled.headSha }, lane: "standard",
      precedingProducerId: producer, completedPasses: 1, nextPass: 2,
    });
    const authorized = await fixture.status(undefined, reconciled, { additionalPass });
    // the grant needs a completed attempt at its own head, which a freshly reconciled head does not have
    expect(authorized, JSON.stringify(authorized)).toMatchObject({
      routedObligation: { state: "blocked", detail: expect.stringContaining("invalid-override/stop") },
    });
  });

  it("settles a carried head after the claim spends its pass ceiling", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint", { config: "review.standard_max_passes: 1\n" });
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const reconciled = await fixture.reconcile();
    expect(await fixture.status(undefined, reconciled)).toMatchObject({ routedObligation: { state: "settled" } });
  });

  it("carries review onto a merge that combined separate edits to one reviewed file", async () => {
    const fixture = await reviewedBaselineEdit();
    const advanced = await advanceBaseFile(fixture.root, baselinePath, editBaseline([10, "base"]));
    // Both sides edited the file, so the paths overlap; the merge combines the edits without a conflict.
    const reconciled = await fixture.reconcile();
    const status = await fixture.status(undefined, reconciled);
    expect(status, JSON.stringify(status)).toMatchObject({
      routedObligation: {
        state: "settled",
        detail: expect.stringContaining(`review of ${fixture.target.headSha} carries to this head`),
      },
      currentBaseOid: advanced,
    });
  });

  it("keeps a merge that resolved adjacent edits to one reviewed file on the review path", async () => {
    const fixture = await reviewedBaselineEdit();
    await advanceBaseFile(fixture.root, baselinePath, editBaseline([2, "base"]));
    // Git conflicts on edits to adjacent lines, so the reconcile needs a hand resolution no review has seen.
    const reconciled = await fixture.reconcile(async () => {
      await writeFile(join(fixture.root, baselinePath), editBaseline([1, "branch"], [2, "base"]));
      await git(fixture.root, ["add", "--", baselinePath]);
    });
    expect(await fixture.status(undefined, reconciled)).toMatchObject({
      routedObligation: { state: "review-required" },
    });
  });

  it("does not carry review onto a change that moved after review", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint");
    await writeFile(join(fixture.root, fixture.paths.branch[0] ?? ""), "corrected after review\n");
    await git(fixture.root, ["add", "--", ...fixture.paths.branch]);
    await git(fixture.root, ["-c", "core.hooksPath=/dev/null", "commit", "-m", "correct the change after review"]);
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const reconciled = await fixture.reconcile();
    expect(await fixture.status(undefined, reconciled)).toMatchObject({
      routedObligation: { state: "review-required" },
    });
  });

  /** A clean-reviewed Errand corrected after its review, then reconciled with a moved base. */
  async function correctedAfterCleanReview() {
    const fixture = await reviewedErrand("hosted", "disjoint", {
      config: "review.standard_sources: [codex-pr, delegated-agent]\n",
    });
    await writeFile(join(fixture.root, fixture.paths.branch[0] ?? ""), "corrected after review\n");
    await git(fixture.root, ["add", "--", ...fixture.paths.branch]);
    await git(fixture.root, ["-c", "core.hooksPath=/dev/null", "commit", "-m", "correct the change after review"]);
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    return { fixture, reconciled: await fixture.reconcile() };
  }

  it("reports the difference on a head corrected after a clean hosted review", async () => {
    const { fixture, reconciled } = await correctedAfterCleanReview();
    const status = await fixture.status(undefined, reconciled);
    expect(status, JSON.stringify(status)).toMatchObject({
      state: "review-required",
      routedObligation: { state: "review-required", comparison: { kind: "difference",
        startingHeadSha: fixture.target.headSha, currentHeadSha: reconciled.headSha } },
    });
    expect(status).not.toHaveProperty("action");
    expect(status.routedObligation).not.toHaveProperty("action");
  });

  it("does not carry an earlier review that left findings", async () => {
    const fixture = await reviewedErrand("hosted", "disjoint", { outcome: "findings" });
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const reconciled = await fixture.reconcile();
    const status = await fixture.status(undefined, reconciled);
    expect(status).toMatchObject({ routedObligation: { state: "review-required" } });
    expect(status.nextAction).not.toBe("decide-review-continuation");
  });

  it("judges base movement since the merge that edits other lines of the reviewed file", async () => {
    const fixture = await reviewedBaselineEdit();
    await advanceBaseFile(fixture.root, baselinePath, editBaseline([10, "base"]));
    const reconciled = await fixture.reconcile();
    const later = await advanceBaseFile(fixture.root, baselinePath, editBaseline([6, "later base"], [10, "base"]));
    expect(await fixture.status(undefined, reconciled)).toMatchObject({
      routedObligation: { state: "settled" }, currentBaseOid: later,
    });
  });

  it.each([
    ["disjoint", "settled"], ["overlapping", "blocked"],
  ] as const)("judges %s base movement since the merge against the reconciled head", async (shape, state) => {
    const fixture = await reviewedErrand("hosted", "disjoint");
    await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
    const reconciled = await fixture.reconcile();
    const later = await advanceBase({
      cwd: fixture.root, generation: 1,
      paths: shape === "disjoint" ? ["src/later-base-surface.ts"] : fixture.paths.branch,
    });
    expect(await fixture.status(undefined, reconciled)).toMatchObject({
      routedObligation: { state }, currentBaseOid: later.head,
    });
  });
});


it.each([
  [null, [], "settled", "unreported"],
  ["workflow_dispatch", [], "settled", "unreported"],
  [null, ["ci-ok"], "settled", "pending"],
] as const)("projects an Errand's review status from %s checks with %j configured", async (event, contexts, state, requiredChecks) => {
  const fixture = await reviewedErrand("hosted", "disjoint", { config: "review.checks_await_initial_poll_interval_seconds: 1\n" });
  await fixture.setHostRun(event, [...contexts]);
  await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
  const status = await fixture.status();
  expect(status).toMatchObject({ state, requiredChecks });
  expect("requiredChecksDetail" in status ? status.requiredChecksDetail : undefined)
    .toBe(requiredChecks === "unreported" ? unreported : undefined);
});

it.each([
  ["pending", { state: "checks-pending", nextAction: "rerun-checkpoint" }],
  ["failed", { state: "blocked", nextAction: "stop", reason: "checks-failed", detail: "One or more required checks failed." }],
  ["unavailable", { state: "blocked", nextAction: "stop", reason: "status-unavailable", detail: "Required-check status is unavailable." }],
] as const)("reports %s checks on settled review and only waits or stops when the branch names none", async (report, whenNone) => {
  const fixture = await reviewedErrand("hosted", "disjoint");
  const checksDetail = report === "unavailable" ? expect.stringContaining("Required-check evidence was unavailable") : undefined;

  await fixture.setHostRun("pull_request", [], report);
  const none = await fixture.status();
  expect(none).toMatchObject({ ...whenNone, requiredChecks: report, routedObligation: { state: "settled" } });
  expect("requiredChecksDetail" in none ? none.requiredChecksDetail : undefined).toEqual(checksDetail);

  await fixture.setHostRun("pull_request", ["ci-ok"], report);
  const named = await fixture.status();
  expect(named).toMatchObject({ state: "settled", nextAction: "continue-reconcile", requiredChecks: report,
    routedObligation: { state: "settled" } });
  expect("requiredChecksDetail" in named ? named.requiredChecksDetail : undefined).toEqual(checksDetail);
});

it("reports unreadable branch rules while keeping the review and check evidence", async () => {
  const fixture = await reviewedErrand("hosted", "disjoint");
  await fixture.setHostRun("pull_request", [], "unavailable", true);
  expect(await fixture.status()).toMatchObject({
    state: "blocked", nextAction: "stop", reason: "status-unavailable",
    detail: "The target branch's rules could not be read.",
    requiredChecks: "unavailable", requiredChecksDetail: expect.stringContaining("Required-check evidence was unavailable"),
    routedObligation: { state: "settled" }, currentBaseOid: fixture.base,
  });
});

it("reports green checks without making a branch-rules read", async () => {
  const fixture = await reviewedErrand("hosted", "disjoint");
  expect(await fixture.status()).toMatchObject({ state: "settled", requiredChecks: "green" });
  await expect(readFile(join(fixture.root, branchRulesRead), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
});

it.each([
  [null, [], "unreported"], ["workflow_dispatch", [], "unreported"], [null, ["ci-ok"], "pending"], ["pull_request", [], "green"],
] as const)("waits for the Errand's own run with %s checks and %j configured", async (event, contexts, state) => {
  const fixture = await reviewedErrand("hosted", "disjoint");
  await fixture.setHostRun(event, [...contexts]);
  expect(await fixture.awaitChecks()).toMatchObject({ state, ...{
    unreported: { nextAction: "complete", checks: [], detail: unreported },
    pending: { nextAction: "await", checks: [{ name: "ci-ok", state: "pending" }] },
    green: { checks: [{ witness: { repository, headSha: fixture.target.headSha, pullRequest, event: "pull_request", runId: 151 } }] },
  }[state] });
});

it("refuses replacement refs before accepting the Errand's own run", async () => {
  const fixture = await reviewedErrand("hosted", "disjoint");
  await fixture.setHostRun("pull_request");
  await git(fixture.root, ["replace", fixture.target.headSha, fixture.base]);
  expect(await fixture.awaitChecks(1)).toMatchObject({ state: "blocked", detail: expect.stringContaining("Remove Git replacement refs") });
  await git(fixture.root, ["replace", "-d", fixture.target.headSha]);
  expect(await fixture.awaitChecks()).toMatchObject({ state: "green" });
});

it("settles a full Errand with its reviewed head and host run and no verification task", async () => {
  const fixture = await reviewedErrand("hosted", "disjoint");
  await advanceBase({ cwd: fixture.root, paths: fixture.paths.base });
  const status = await fixture.status();
  expect(status).toMatchObject({ state: "settled", requiredChecks: "green", routedObligation: { state: "settled" } });
  expect(status).not.toHaveProperty("verificationTask");
  expect(await fixture.awaitChecks()).toMatchObject({ state: "green" });
});
