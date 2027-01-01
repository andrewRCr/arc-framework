/**
 * Landing observed across a base that moves under a minted checkpoint handle.
 *
 * Checkpoint mints a handle and merge consumes it by exact value, so the window between the two invocations is
 * where a concurrent advance lands. Reaching that window at all needs a work unit published to a real origin and
 * a host that answers, which is what this fixture builds.
 */

import { launchSizing } from "../helpers/review-protocol.js";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";

import { afterEach, describe, expect, it } from "vitest";

import { DeliveryStateV1Schema } from "../../src/lib/delivery/schema.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { deliveryStackPlanForWorkUnitFixture } from "../fixtures/delivery-plan.js";
import { createTempRepo, git, runArc, runArcWithStdin } from "./helpers.js";
import { acceptReviewStop } from "../helpers/accept-review-stop.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import {
  advanceBase,
  arrangeBranchSide,
  movementPaths,
  writeUnavailableBaseReadShim,
  type BaseMovementKind,
} from "../helpers/base-advance.js";
import { resolveRealProgram, writeFakeProgram } from "../helpers/fake-program.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { makeGitExec } from "../helpers/integration.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { seedCriteriaWalk, seedLocalReviewLaunch } from "../helpers/store/review-launch.js";
import { readStoredSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { projectPublicationBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { writeCandidateRecord } from "../../src/lib/store/kinds/review/candidate/access.js";
import { createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { collectCandidateSubjectTarget } from "../helpers/candidate-subject.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import type { OwnerIdentity } from "../../src/lib/store/identity.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { githubBranchWithoutClassicRules } from "../helpers/github-branch-rules.js";

const execFileAsync = promisify(execFile);

const WORK_UNIT = "example";
const HEAD_REF = `feat/${WORK_UNIT}`;
const REPOSITORY = "owner/repository";
const HOST_URL = `git@github.com:${REPOSITORY}.git`;
const PULL_REQUEST = 41;
const PREDECESSOR_REF = "delivery/member-1";

const cleanups: string[] = [];

/** A file both sides change, on lines far enough apart that Git merges the two changes without a conflict. */
const SHARED_SURFACE = "src/shared-surface.ts";

function sharedSurface(edits: { readonly first?: string; readonly last?: string }): string {
  const lines = Array.from({ length: 12 }, (_, index) => `export const line${String(index + 1)} = "base";`);
  if (edits.first !== undefined) lines[0] = `export const line1 = "${edits.first}";`;
  if (edits.last !== undefined) lines[11] = `export const line12 = "${edits.last}";`;
  return `${lines.join("\n")}\n`;
}

afterEach(async () => {
  await removeGitBackedDirs(cleanups.splice(0));
});

const META = `${makeMetaFixture(WORK_UNIT, {
  owner: "test-user", branch: HEAD_REF, workClass: "Light", priority: "P2",
  design: [`spec-${WORK_UNIT}.md`], taskList: `tasks-${WORK_UNIT}.md`, lastCompleted: "verification",
  nextAction: "verification complete",
})}\n## Completion Notes\n\nAdded one surface and its verification.\n`;
const TASKS = verificationTaskList("x");

/** Whether the running case is on the store, which holds the work unit's records off the branch, rather than on the
 * in-repo store, which keeps them as tracked files a case commits. */
function onStore(): boolean {
  return !process.env[IN_REPO_STORE_OVERRIDE];
}

/**
 * A host answering only what landing asks of it, for one open change request on the work unit's branch.
 *
 * The head is read from a file on every invocation rather than baked in, so the lifecycle commits that follow
 * publication do not leave the host describing a change request whose head no longer exists.
 */
async function installHost(
  repository: string,
  remote: string,
  predecessor: { readonly ref: string; readonly head: string; readonly number: number } | null,
): Promise<{ PATH: string; headFile: string }> {
  const bin = join(repository, ".arc-fixture", "bin");
  const headFile = join(repository, ".arc-fixture", "head-sha");
  // The host remembers its own merge: exact confirmation re-reads the pull request and requires it to report
  // merged, so a stub that always answers "open" would fail the confirmation rather than the behaviour under test.
  const mergedFile = join(repository, ".arc-fixture", "merged-sha");
  const candidate = { number: PULL_REQUEST, url: `https://example.test/pull/${PULL_REQUEST}`,
    state: "OPEN", headRefName: HEAD_REF };
  const testMerge = "a".repeat(40);
  const landed = predecessor === null ? null : {
    number: predecessor.number, url: `https://example.test/pull/${predecessor.number}`,
    state: "MERGED", baseRefName: "main", headRefName: predecessor.ref, headRefOid: predecessor.head,
  };
  await mkdir(bin, { recursive: true });
  const basePath = process.env.PATH ?? "";
  const body = `const fs = require("node:fs");
const git = ${JSON.stringify(resolveRealProgram("git", basePath))};
const runGit = (...args) => require("node:child_process").execFileSync(git,
  ["--git-dir", ${JSON.stringify(remote)}, ...args], { encoding: "utf8" }).trim();
const args = process.argv.slice(2);
const command = args.slice(0, 2).join(" ");
const classicRules = command === "api graphql" && args.includes("branch=main");
const rulesets = command === "api --paginate" && args.includes("repos/${REPOSITORY}/rules/branches/main?per_page=100");
const read = file => fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : "";
// every host read, one line each, so a case can count what one command asked of the host
fs.appendFileSync(${JSON.stringify(join(repository, ".arc-fixture", "host-calls"))},
  (classicRules ? "classic branch rules" : rulesets ? "branch rulesets" : command) + "\\n");
const head = read(${JSON.stringify(headFile)});
const base = runGit("rev-parse", "refs/heads/main");
const mergedFile = ${JSON.stringify(mergedFile)};
const merged = read(mergedFile);
const repository = ${JSON.stringify(REPOSITORY)};
const headCoordinate = (ref, sha) => ({ ref, sha, repo: { full_name: repository } });
const stateFile = name => require("node:path").join(${JSON.stringify(join(repository, ".arc-fixture"))}, name);
const state = name => read(stateFile(name));
const baseRef = state("base-ref") || "main";
const baseCoordinate = headCoordinate(baseRef, base);
const landed = ${JSON.stringify(landed)};
const print = value => console.log(JSON.stringify(value));
if (command === "repo view") print({ nameWithOwner: repository, defaultBranchRef: { name: "main" } });
else if (command === "pr ready") {
  const ready = !args.includes("--undo");
  if (!ready && state("refuse-hold") !== "") {
    console.error("gh: The lock was refused (HTTP 502)");
    process.exit(1);
  }
  fs.writeFileSync(stateFile("draft"), ready ? "" : "true");
  // what else happens on the pull request as it is marked ready, one file for each thing it changes
  if (ready) for (const [name, value] of Object.entries(JSON.parse(state("on-ready") || "{}"))) fs.writeFileSync(stateFile(name), value);
}
else if (command === "pr list" && state("refuse-list") !== "") {
  console.error("gh: The pull request list timed out (HTTP 502)");
  process.exitCode = 1;
}
else if (command === "pr list") {
  const flag = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
  const listed = [landed, { ...${JSON.stringify(candidate)}, baseRefName: baseRef, headRefOid: head,
    state: merged === "" ? "OPEN" : "MERGED" }].filter(Boolean);
  print(listed.filter(pr => (flag("--head") === undefined || flag("--head") === pr.headRefName)
    && (flag("--search") === undefined || flag("--search") === pr.headRefOid)));
}
else if (command === "pr checks") {
  const bucket = process.env.ARC_TEST_CHECK_BUCKET ?? (state("check-bucket") || "pass");
  print([{ name: "CI", state: { pass: "SUCCESS", fail: "FAILURE", pending: "PENDING" }[bucket], bucket, link: "" }]);
}
else if (command === "api repos/${REPOSITORY}") print({ allow_merge_commit: true, allow_squash_merge: false, allow_rebase_merge: false });
else if (command === "api repos/${REPOSITORY}/pulls/${PULL_REQUEST}") {
  const mergeable = read(${JSON.stringify(join(repository, ".arc-fixture", "mergeable"))}) !== "false";
  print({ number: ${PULL_REQUEST}, state: merged === "" ? "open" : "closed", merged: merged !== "", draft: state("draft") === "true",
    head: headCoordinate(${JSON.stringify(HEAD_REF)}, head), base: baseCoordinate,
    merge_commit_sha: merged || ${JSON.stringify(testMerge)}, mergeable: merged === "" ? mergeable : null,
    mergeable_state: read(${JSON.stringify(join(repository, ".arc-fixture", "merge-state"))}) || (mergeable ? "clean" : "dirty"),
    rebaseable: mergeable });
}
else if (command === "api repos/${REPOSITORY}/branches/main") print(process.env.ARC_TEST_REQUIRED_CHECK === "1"
  ? { name: "main", protected: true, protection: { required_status_checks: { contexts: ["CI"], enforcement_level: "everyone" } } }
  : { protected: false });
else if (command === "api repos/${REPOSITORY}/commits/${testMerge}") {
  const testBase = read(${JSON.stringify(join(repository, ".arc-fixture", "test-base"))}) || base;
  print({ parents: [{ sha: testBase }, { sha: head }] });
}
else if (landed !== null && command === "api repos/${REPOSITORY}/pulls/" + landed.number)
  print({ number: landed.number, state: "closed", merged: true, draft: false, mergeable: true,
    mergeable_state: "clean", rebaseable: true,
    merge_commit_sha: landed.headRefOid, head: headCoordinate(landed.headRefName, landed.headRefOid), base: baseCoordinate });
else if (rulesets) print(process.env.ARC_TEST_BRANCH_LINEAR_HISTORY === "1" ? [[{ type: "required_linear_history" }]] : [[]]);
else if (command === "api --paginate") print([[]]);
else if (classicRules) print(${JSON.stringify(githubBranchWithoutClassicRules)});
else if (command === "api graphql") {
  const decision = read(${JSON.stringify(join(repository, ".arc-fixture", "review-decision"))});
  print({ data: { repository: { pullRequest: { reviewDecision: decision === "" ? null : decision,
    latestOpinionatedReviews: { nodes: decision === "CHANGES_REQUESTED" ? [{ fullDatabaseId: "77", state: "CHANGES_REQUESTED",
      submittedAt: "2026-12-01T00:00:00Z", author: { login: "reviewer" }, commit: { oid: head } }] : [] } } } } });
}
else if (command === "api repos/${REPOSITORY}/pulls/${PULL_REQUEST}/merge") {
  if (process.env.ARC_TEST_HOST_REFUSAL === "1" || fs.existsSync(${JSON.stringify(join(repository, ".arc-fixture", "refuse-merge"))})) {
    console.error("gh: Merge refused (HTTP 405)");
    process.exit(1);
  }
  runGit("update-ref", "refs/heads/main", head);
  fs.writeFileSync(mergedFile, head);
  print({ sha: head, merged: true, message: "merged" });
}
else { console.error("Unexpected host invocation:", ...args); process.exitCode = 1; }
`;
  const PATH = await writeFakeProgram(bin, "gh", { runtime: "node", basePath, body });
  return { PATH, headFile };
}

interface LandingFixture {
  readonly repository: string;
  readonly env: Record<string, string>;
  readonly publication: unknown;
  readonly readiness: unknown;
  /** The branch's first commit, which a bound delivery plan reads as the terminal member's base. */
  readonly implementationHead: string;
  /** The landed predecessor member's head, present only when the fixture built one. */
  readonly predecessorHead: string | null;
}

/**
 * A published work unit on a live origin, standing at its landing boundary.
 *
 * `branchPaths` are committed with the implementation, before attestation, so a movement kind that needs the
 * branch to have touched a path can have that arranged without disturbing the Candidate afterwards.
 */
async function publishedAtLanding(
  options: {
    readonly branchPaths?: readonly string[];
    readonly predecessor?: boolean;
    readonly archiveCadence?: "manual" | "with-integration";
    readonly sharedSurface?: boolean;
    readonly reviewed?: boolean;
    readonly acceptedStop?: boolean;
    readonly humanPublication?: boolean;
    readonly mergeLock?: "draft";
    readonly legacyBoundary?: boolean;
  } = {},
): Promise<LandingFixture> {
  const repository = await createTempRepo("arc-integrate-movement-");
  cleanups.push(repository);
  await mkdir(join(repository, ".arc", "system"), { recursive: true });
  // Manual archive cadence keeps the archive move out of the mint's preconditions. The cadence decides when
  // the archive runs, never how the base is read, and the base gate is evaluated ahead of it either way.
  await writeFile(
    join(repository, ".arc", "system", "arc-config.yml"),
    `branch.base: main\narchive.cadence: ${options.archiveCadence ?? "manual"}\nstorage.track_design_docs: none\n`
      + (options.mergeLock === undefined ? "" : `merge.lock: ${options.mergeLock}\n`)
      + (options.reviewed === true || options.acceptedStop === true ? "review.standard_sources: [delegated-agent]\n" : "review.standard_sources: []\n"),
  );
  if (options.acceptedStop === true) await writeFile(join(repository, ".arc", "system", "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await writeFile(join(repository, ".gitignore"), ".arc/user/\n");
  await writeFile(join(repository, "README.md"), "# Fixture\n");
  if (options.sharedSurface === true) {
    await mkdir(join(repository, "src"), { recursive: true });
    await writeFile(join(repository, SHARED_SURFACE), sharedSurface({}));
  }
  await git(repository, ["add", "-A"]);
  await git(repository, ["commit", "-m", "base"]);

  const remote = join(repository, ".arc-fixture", "origin.git");
  await mkdir(join(repository, ".arc-fixture"), { recursive: true });
  await writeFile(join(repository, ".git", "info", "exclude"), ".arc-fixture/\n", { flag: "a" });
  await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
  await git(repository, ["remote", "add", "origin", HOST_URL]);
  await git(repository, ["config", `url.${remote}.insteadOf`, HOST_URL]);
  await git(repository, ["push", "origin", "main"]);

  // A landed predecessor, built before the branch exists so the work unit's own Candidate never sees the base
  // move. Its span is what the delivery arm excludes from the terminal member's residual.
  let predecessorHead: string | null = null;
  if (options.predecessor === true) {
    await git(repository, ["checkout", "-b", PREDECESSOR_REF]);
    await mkdir(join(repository, "src"), { recursive: true });
    await writeFile(join(repository, "src", "member-one.ts"), "export const memberOne = true;\n");
    await git(repository, ["add", "-A"]);
    await git(repository, ["commit", "-m", "predecessor member"]);
    predecessorHead = await git(repository, ["rev-parse", "HEAD"]);
    await git(repository, ["push", "origin", PREDECESSOR_REF]);
    await git(repository, ["checkout", "main"]);
    await git(repository, [
      "merge", "--no-ff", PREDECESSOR_REF,
      "-m", `Merge pull request #${String(PULL_REQUEST - 1)} from ${PREDECESSOR_REF}`,
    ]);
    await git(repository, ["push", "origin", "main"]);
  }

  await git(repository, ["checkout", "-b", HEAD_REF]);
  const store = onStore();
  let owner: OwnerIdentity | undefined;
  if (store) {
    // The store holds the work unit, its task list beside it, bound to this checkout, where `arc init` never ran.
    await seedProjectIdentity(repository, SlugSchema.parse("test-user"));
    const seeded = await seedWorkUnit(repository, WORK_UNIT, {
      identity: "test-user", content: META, taskList: TASKS + "\n## Success Criteria\n\n- [x] The example is present.\n",
      branch: HEAD_REF, bind: repository, records: [{ kind: "work-item/spec", content: "# Example\n" }],
    });
    owner = seeded.meta.reference.owner;
    await writeFile(join(repository, ".git", "info", "exclude"), ".arc/system/.internal/worktree-marker.json\n", {
      flag: "a",
    });
  } else {
    await mkdir(join(repository, ".arc", "active"), { recursive: true });
    await writeFile(join(repository, ".arc", "active", `meta-${WORK_UNIT}.md`), META);
  }
  await mkdir(join(repository, "src"), { recursive: true });
  await writeFile(join(repository, "src", "example.ts"), "export const example = true;\n");
  if (options.sharedSurface === true) {
    await writeFile(join(repository, SHARED_SURFACE), sharedSurface({ first: "branch" }));
  }
  await git(repository, ["add", "-A"]);
  await git(repository, ["commit", "-m", "implementation"]);
  const implementationHead = await git(repository, ["rev-parse", "HEAD"]);
  if (options.branchPaths !== undefined) {
    await arrangeBranchSide({ cwd: repository, paths: options.branchPaths });
  }
  if (!store) {
    await writeFile(join(repository, ".arc", "active", `tasks-${WORK_UNIT}.md`), TASKS);
    await git(repository, ["add", `.arc/active/tasks-${WORK_UNIT}.md`]);
  }

  const host = await installHost(
    repository,
    remote,
    predecessorHead === null
      ? null
      : { ref: PREDECESSOR_REF, head: predecessorHead, number: PULL_REQUEST - 1 },
  );
  const publishHead = async (): Promise<void> => {
    await writeFile(host.headFile, await git(repository, ["rev-parse", "HEAD"]));
  };
  await publishHead();
  const env = {
    PATH: host.PATH,
    GIT_TERMINAL_PROMPT: "0",
  };

  if (!store) expect((await runArc(["attest", WORK_UNIT, "--json"], repository, { env })).exitCode).toBe(0);
  if (options.reviewed === true && owner !== undefined) await seedLandingRead(repository, owner);
  else if (owner !== undefined) await seedCriteriaWalk(repository, owner, options.acceptedStop === true
    ? [{ read: "criteria", reason: "no-reader" }, { read: "code", reason: "owner-accepted" }] : undefined);
  if (options.acceptedStop === true) await acceptReviewStop(repository);
  const reviewed = await runArc(
    ["review", "pre-publication", WORK_UNIT, "--self-review", "settled", "--json"],
    repository,
    { env },
  );
  expect(reviewed.exitCode, reviewed.stdout + reviewed.stderr).toBe(0);
  if (!store) await git(repository, ["commit", "-m", "record publication readiness"]);
  const published = await runArc(
    ["publish", WORK_UNIT, "--action", "open the PR", ...(options.humanPublication === true ? [] : ["--json"])],
    repository,
    { env },
  );
  expect(published.exitCode, published.stdout + published.stderr).toBe(0);
  if (owner !== undefined && (options.predecessor === true || options.legacyBoundary === true)) {
    await retainLegacyPublication(repository, owner);
  }

  // Publication leaves the push to the caller, and on the in-repo store its lifecycle edit staged too; readiness
  // reads the committed tree, so the boundary is only reachable once both have happened. The store's records need no
  // commit.
  if (!store) {
    await git(repository, ["add", "-A"]);
    await git(repository, ["commit", "-m", "publish"]);
  }
  await publishHead();
  await git(repository, ["push", "-u", "origin", HEAD_REF]);

  return { repository, env, implementationHead, predecessorHead,
    publication: options.humanPublication === true ? published.stdout + published.stderr
      : options.acceptedStop === true ? JSON.parse(published.stdout) as unknown : undefined,
    readiness: options.acceptedStop === true ? JSON.parse(reviewed.stdout) as unknown : undefined };
}

async function seedLandingRead(cwd: string, owner: OwnerIdentity) {
  const exec = makeGitExec(cwd);
  const { family, store, projectId } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected the native review store");
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected an exact design unit");
  const target = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId: await projectId() });
  const outcome = ReviewOutcomeSchema.parse(localOutcome({
    target, lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid, headSha: target.headSha },
    vehicle: { kind: "work-unit", identity: WORK_UNIT }, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    reasons: ["unknown-change-set"],
  }));
  await seedCriteriaWalk(cwd, owner, [{ read: "criteria", reason: "no-reader" }]);
  await family.ports.outcomes.create(outcome);
  await seedLocalReviewLaunch(store, owner, outcome);
}

async function retainLegacyPublication(cwd: string, owner: OwnerIdentity): Promise<void> {
  const exec = makeGitExec(cwd);
  const { store } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  const access = { store, owner };
  const target = await collectCandidateSubjectTarget({ cwd, name: WORK_UNIT, baseBranch: "main", exec });
  const { subject } = target;
  const attestation = createCandidateAttestation({ workUnit: WORK_UNIT, subject, baseRevision: target.revision,
    attestedBy: "test-user", attestedAt: "2026-10-20T12:00:00Z", verificationEvidenceRef: "test://verified" });
  await writeCandidateRecord(cwd, WORK_UNIT, { schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    subject, attestation, transitions: [], lineageAttestations: [] }, null, access);
  const saved = await readStoredSubmissionBoundaryVersioned(cwd, WORK_UNIT, access);
  const legacy = projectPublicationBoundary({ workUnit: WORK_UNIT, branch: HEAD_REF,
    candidateId: attestation.candidateId, candidateSubjectDigest: subject.subjectDigest,
    reservation: null, terminus: null, readinessBinding: null, changeRequest: null }, 2);
  await writeSubmissionBoundary(cwd, legacy, saved.version, access);
}

/**
 * Bind a two-member delivery plan over the published work unit, with its branch as the terminal member.
 *
 * The predecessor's span is the branch's first commit; everything after it is the terminal member's residual,
 * which is the partition the delivery arm classifies an advance against rather than the whole Candidate union.
 */
async function bindDeliveryPlan(fixture: LandingFixture): Promise<void> {
  const plan = deliveryStackPlanForWorkUnitFixture(WORK_UNIT);
  const predecessor = plan.members[0];
  const terminal = plan.members.at(-1);
  if (predecessor === undefined || terminal === undefined) throw new Error("the plan carries no members");
  const treeOf = async (commit: string): Promise<string> =>
    git(fixture.repository, ["rev-parse", `${commit}^{tree}`]);
  const targetHead = await git(fixture.repository, ["rev-parse", "origin/main"]);
  const head = await git(fixture.repository, ["rev-parse", "HEAD"]);
  const predecessorHead = fixture.predecessorHead;
  if (predecessorHead === null) throw new Error("the fixture built no predecessor member");
  const predecessorBase = await git(fixture.repository, ["rev-parse", `${predecessorHead}^`]);

  const state = DeliveryStateV1Schema.parse({
    schemaVersion: 1,
    semanticsVersion: "delivery-state/v1",
    planId: plan.planId,
    workUnitId: plan.workUnitId,
    boundPlan: { planRevision: plan.planRevision, planDigest: plan.planDigest },
    target: { ref: "refs/heads/main", coordinates: { head: targetHead, tree: await treeOf(targetHead) } },
    members: [
      {
        deliverableId: predecessor.deliverableId,
        ref: `refs/heads/${PREDECESSOR_REF}`,
        changeRequest: { providerId: "github", changeRequestId: String(PULL_REQUEST - 1) },
        coordinates: {
          base: predecessorBase,
          head: predecessorHead,
          tree: await treeOf(predecessorHead),
        },
      },
      {
        deliverableId: terminal.deliverableId,
        ref: `refs/heads/${HEAD_REF}`,
        changeRequest: { providerId: "github", changeRequestId: String(PULL_REQUEST) },
        coordinates: { base: predecessorHead, head, tree: await treeOf(head) },
      },
    ],
    activeOperation: null,
    pendingReviewFixVerification: null,
  });

  const root = join(fixture.repository, ".git", "arc", "delivery");
  await mkdir(join(root, "plans"), { recursive: true });
  await mkdir(join(root, "state"), { recursive: true });
  await writeFile(join(root, "plans", `${plan.planId}.json`), `${JSON.stringify(plan)}\n`);
  await writeFile(join(root, "state", `${plan.planId}.json`), `${JSON.stringify({
    schemaVersion: 1,
    semanticsVersion: "delivery-state-store/v1",
    planId: plan.planId,
    revision: 1,
    value: state,
  })}\n`);
}

async function runCheckpoint(
  fixture: LandingFixture,
  env: Record<string, string> = fixture.env,
): Promise<Record<string, unknown>> {
  const run = await runArc(["integrate", "checkpoint", WORK_UNIT, "--json"], fixture.repository, { env });
  expect(run.stdout, run.stderr).not.toBe("");
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

/** Mint a handle over a base the work unit still contains, which is what opens the merge window. */
async function mintHandle(fixture: LandingFixture): Promise<string> {
  const result = await runCheckpoint(fixture);
  expect(result, JSON.stringify(result)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  const handle = (result["payload"] as { checkpointHandle: string }).checkpointHandle;
  expect(handle).toMatch(/^checkpoint-v1:/u);
  return handle;
}

async function runMerge(fixture: LandingFixture, handle: string, env = fixture.env): Promise<Record<string, unknown>> {
  const run = await runArc(
    ["integrate", "merge", WORK_UNIT, "--checkpoint", handle, "--json"],
    fixture.repository,
    { env },
  );
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

it.runIf(onStore())("runs singleton gates and honors checks and host refusal with an accepted stop", async () => {
  const fixture = await publishedAtLanding({ acceptedStop: true });
  const checkpoint = await runCheckpoint(fixture);
  const tree = await git(fixture.repository, ["rev-parse", "HEAD^{tree}"]);
  const mergeGate = { state: "passed", tree, checks: [{ id: "verification", outcome: expect.stringMatching(/passed|reused/u) }] };
  expect.soft(fixture.publication).toMatchObject({ mergeGate });
  expect.soft(checkpoint).toMatchObject({ state: "ready", payload: { mergeGate } });
  const { checkpointHandle } = checkpoint.payload as { checkpointHandle: string };
  const veto = { ...fixture.env, ARC_TEST_HOST_REFUSAL: "1" };
  expect.soft(await runMerge(fixture, checkpointHandle, { ...veto, ARC_TEST_CHECK_BUCKET: "pending" }))
    .toMatchObject({ state: "awaiting-checks", reason: "checks-pending" });
  const remedy = { argv: ["arc", "integrate", "merge", WORK_UNIT, "--checkpoint", checkpointHandle] };
  expect.soft(await runMerge(fixture, checkpointHandle, veto))
    .toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-refused", detail: expect.stringContaining("Merge refused"), remedy });
  expect(await runMerge(fixture, checkpointHandle, { ...veto, ARC_TEST_CHECK_BUCKET: "fail" }))
    .toMatchObject({ state: "blocked", nextAction: "retry", reason: "checks-failed", remedy });
}, 120_000);

it.runIf(onStore())("discloses accepted risk from readiness through a singleton merge", async () => {
  const fixture = await publishedAtLanding({ acceptedStop: true });
  const acceptedRisk = { outcome: "accepted-risk", reason: "Accept publication risk.", acceptedPassCount: 0,
    laterHostedFindings: "excluded", anotherCompletePass: "available" };
  const closure = { acceptedStop: { kind: "holds", risk: acceptedRisk } };
  expect.soft(fixture.readiness).toMatchObject({ closure });
  expect.soft(fixture.publication).toMatchObject({ closure });
  const checkpoint = await runCheckpoint(fixture);
  expect.soft(checkpoint).toMatchObject({ state: "ready", payload: { closure, interlockSurface: { machineEvidence: {
    state: "exceptions", text: expect.stringMatching(/accepted review risk.*Accept publication risk\./isu),
  } } } });
  const { checkpointHandle } = checkpoint.payload as { checkpointHandle: string };
  await advanceFor(fixture, "disjoint");
  expect(await runMerge(fixture, checkpointHandle)).toMatchObject({ state: "merged", payload: { acceptedRisk } });
}, 120_000);

it.runIf(onStore())("prints the accepted risk when publishing in human mode", async () => {
  const fixture = await publishedAtLanding({ acceptedStop: true, humanPublication: true });
  expect(fixture.publication).toMatch(/accepted review risk.*Accept publication risk\./isu);
  expect(fixture.publication).toMatch(/later hosted findings.*outside this review.*another complete pass/isu);
  expect(fixture.publication).not.toMatch(/clean review/iu);
}, 120_000);

it.runIf(onStore())("rechecks an unfinished criteria look at checkpoint and again after merge approval", async () => {
  const fixture = await publishedAtLanding();
  const handle = await mintHandle(fixture);
  const { repository, env } = fixture;
  const invoke = async (argv: string[], input: unknown) => {
    const result = await runArcWithStdin(["review", ...withResultJson(argv), "-"], repository, JSON.stringify(input) + "\n", { env });
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    return JSON.parse(result.stdout);
  };
  const [headSha, diffBaseSha] = await Promise.all([git(repository, ["rev-parse", "HEAD"]), git(repository, ["rev-parse", "main"])]);
  const sizing: unknown = await invoke(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha, headSha } });
  const launchId = (await invoke(["launch"], { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk",
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/example.ts", deviation: null }] })).payload.launch.id as string;
  const expected = { reason: "review-closure-open", payload: {
    closure: { blockers: [{ kind: "criteria-read-unfinished", launchId }] },
  } };
  expect.soft(await runCheckpoint(fixture)).toMatchObject(expected);
  const merged = await runMerge(fixture, handle);
  expect.soft(merged).toMatchObject(expected);
  if (merged.state === "merged") return;
  const { artifacts, codeHead, ...criteria } = adversarialPassFixture("criteria");
  void artifacts; void codeHead;
  expect(await invoke(["adversarial", "record"], { ...criteria, workUnit: WORK_UNIT, launchId })).toMatchObject({ state: "recorded" });
  expect(await runMerge(fixture, handle)).toMatchObject({ state: "merged" });
}, 120_000);

/**
 * Take the continuation a refusal recommends, exactly as it names it.
 *
 * The argv a result carries is the recommended next step, so running it is the observation of whether the stop
 * clears in one step. Anything the remedy asks for in prose but leaves out of the argv is part of what is being
 * observed, not something to supply on its behalf.
 */
async function takeContinuation(
  fixture: LandingFixture,
  result: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const remedy = result["remedy"] as { argv?: readonly string[] } | undefined;
  const argv = remedy?.argv;
  expect(argv, JSON.stringify(result)).toBeDefined();
  expect(argv?.[0]).toBe("arc");
  const run = await runArc(withResultJson((argv ?? []).slice(1)), fixture.repository, { env: fixture.env });
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

/** Advance the base for one movement kind, landed as a change request unless told otherwise. */
async function advanceFor(
  fixture: LandingFixture,
  kind: BaseMovementKind,
  landing: "direct" | "merge" = "merge",
): Promise<void> {
  await advanceBase({ cwd: fixture.repository, paths: movementPaths(kind, WORK_UNIT).base, landing });
}

it.runIf(onStore())("guards checkpoint, publication and approved merge replay against replacement objects", async () => {
  const fixture = await publishedAtLanding();
  const { repository, env } = fixture;
  const handle = await mintHandle(fixture);
  const head = await git(repository, ["rev-parse", "HEAD"]);
  const base = await git(repository, ["rev-parse", "origin/main"]);
  const merge = ["integrate", "merge", WORK_UNIT, "--checkpoint", handle, "--json"];
  const checkpoint = ["integrate", "checkpoint", WORK_UNIT, "--json"];
  const publish = ["publish", WORK_UNIT, "--json"];
  await git(repository, ["replace", base, head]);
  for (const argv of [merge, checkpoint, publish]) {
    const result = await runArc(argv, repository, { env });
    expect.soft(result.exitCode, result.stdout + result.stderr).toBe(1);
    expect.soft(result.stdout).toContain("git replace -d");
  }
  await git(repository, ["replace", "-d", base]);

  for (const argv of [merge, checkpoint, publish]) {
    const result = await runArc(argv, repository, { env: { ...env, GIT_REPLACE_REF_BASE: "" } });
    expect.soft(result.exitCode, result.stdout + result.stderr).toBe(1);
    expect.soft(result.stdout).toContain("Unset GIT_REPLACE_REF_BASE");
  }
  expect(await runCheckpoint(fixture)).toMatchObject({ state: "ready" });
  expect(await runMerge(fixture, handle)).toMatchObject({ state: "merged" });
  const replay = await runArc(merge, repository, { env: { ...env, GIT_REPLACE_REF_BASE: "" } });
  expect(replay.stdout).toContain("Unset GIT_REPLACE_REF_BASE");
  expect(await runMerge(fixture, handle)).toMatchObject({ state: "merged" });
}, 120_000);

describe("the window between a minted handle and the merge that consumes it", () => {
  it("refuses a method the target branch forbids before asking for approval", async () => {
    const fixture = await publishedAtLanding();
    const { repository, env } = fixture;
    const restricted = { ...env, ARC_TEST_BRANCH_LINEAR_HISTORY: "1" };
    const blocked = await runCheckpoint(fixture, restricted);
    expect(blocked).toMatchObject({ state: "blocked", nextAction: "stop", reason: "merge-method-blocked",
      payload: { mergeMethod: { reason: "method-disallowed" } },
      remedy: { argv: ["arc", "review", "merge-method", "resolve", "--base", "main"] } });
    const checkpointRetry = (blocked["remedy"] as { argv: string[] }).argv;
    const resolved = await runArc(checkpointRetry.slice(1), repository, { env });
    expect(JSON.parse(resolved.stdout), resolved.stderr).toMatchObject({ state: "validated", method: "merge" });
  }, 60_000);

  it("refuses an approved method the target branch has since forbidden", async () => {
    const fixture = await publishedAtLanding();
    const { repository, env } = fixture;
    const restricted = { ...env, ARC_TEST_BRANCH_LINEAR_HISTORY: "1" };
    const handle = await mintHandle(fixture);
    const merged = await runMerge(fixture, handle, restricted);
    expect(merged).toMatchObject({ state: "invalidated", reason: "merge-method-moved",
      payload: { mergeMethod: { reason: "method-disallowed" } }, approvalAskedAgain: { value: 1, changed: ["method"] },
      remedy: { argv: ["arc", "review", "merge-method", "resolve", "--base", "main"] } });
    const mergeRetry = (merged["remedy"] as { argv: string[] }).argv;
    const retried = await runArc(mergeRetry.slice(1), repository, { env: restricted });
    expect(JSON.parse(retried.stdout), retried.stderr).toMatchObject({ state: "blocked", reason: "method-disallowed" });
    // the approval ended for that attempt, and binds again once the branch allows its method
    expect(await runMerge(fixture, handle)).toMatchObject({ state: "merged", approvalAskedAgain: { value: 0 } });
  }, 60_000);

  it.runIf(onStore())("asks for the base deletion at the approved head and keeps its handle", async () => {
    const fixture = await publishedAtLanding({ reviewed: true, branchPaths: ["src/other.ts"] });
    const { repository } = fixture;
    const handle = await mintHandle(fixture);
    const head = await git(repository, ["rev-parse", "HEAD"]);
    const base = await git(repository, ["rev-parse", "origin/main"]);
    const deletion = await git(repository, ["commit-tree", `${base}^{tree}`, "-p", fixture.implementationHead,
      "-m", "Remove adopted change"]);
    await git(repository, ["push", "origin", `${deletion}:main`]);
    const result = await runMerge(fixture, handle);
    expect(result).toMatchObject({
      state: "blocked", nextAction: "retry", reason: "review-closure-open",
      coordinates: { approvedTarget: { headSha: head }, observedBaseOid: deletion },
      remedy: { argv: ["arc", "integrate", "merge", WORK_UNIT, "--checkpoint", handle] },
      payload: { closure: { comparison: { kind: "difference", startingHeadSha: head, currentHeadSha: head } } },
    });
    expect(await runMerge(fixture, handle)).toMatchObject({
      reason: "review-closure-open", coordinates: { observedBaseOid: deletion },
      payload: { closure: { comparison: { kind: "difference" } } },
    });
  }, 120_000);

  it.each(["current", "lagging"] as const)(
    "merges the approved head after a path-disjoint advance under a %s host test merge", async (testMerge) => {
      const fixture = await publishedAtLanding();
      const handle = await mintHandle(fixture);
      const oldBase = await git(fixture.repository, ["rev-parse", "origin/main"]);
      if (testMerge === "lagging") await writeFile(join(fixture.repository, ".arc-fixture", "test-base"), oldBase);
      await advanceFor(fixture, "disjoint");

      const remote = join(fixture.repository, ".arc-fixture", "origin.git");
      const baseBefore = await git(fixture.repository, ["--git-dir", remote, "rev-parse", "refs/heads/main"]);

      const result = await runMerge(fixture, handle);

      // The handle survives movement that shares no path with the branch: the window costs the advance nothing.
      expect(result, JSON.stringify(result)).toMatchObject({ state: "merged" });
      // The stub's merge endpoint is what moves this ref, so this establishes that the merge endpoint ran —
      // ruling out a host that reports `merged` without being asked to merge, not proving what the base carries.
      expect(await git(fixture.repository, ["--git-dir", remote, "rev-parse", "refs/heads/main"]))
        .not.toBe(baseBefore);
    }, 60_000,
  );
});

describe("the host's own answer before the approval", () => {
  const arrange = (fixture: LandingFixture, file: "merge-state" | "review-decision", value: string) =>
    writeFile(join(fixture.repository, ".arc-fixture", file), value);
  const requiredCheckRuns = { ARC_TEST_REQUIRED_CHECK: "1", ARC_TEST_CHECK_BUCKET: "pending" };

  it("stops on a merge the host holds, naming what holds it, and goes on once that clears", async () => {
    const fixture = await publishedAtLanding();
    await arrange(fixture, "merge-state", "blocked");
    await arrange(fixture, "review-decision", "REVIEW_REQUIRED");
    const env = { ...fixture.env, ...requiredCheckRuns };

    const held = await runCheckpoint(fixture, env);
    expect(held, JSON.stringify(held)).toMatchObject({ state: "blocked", nextAction: "stop", reason: "host-rules-unmet",
      payload: { verdict: "held", findings: [{ kind: "review-required" }, { kind: "check-unfinished", check: { name: "CI" } }] } });
    const { stderr } = await runArc(["integrate", "checkpoint", WORK_UNIT], fixture.repository, { env });
    expect(stderr).toMatch(/blocked: A review is required\..*Check CI is unfinished\./u);
    expect(stderr).toContain("can merge the pull request on GitHub");
    expect(stderr).toContain(`Run: arc integrate checkpoint ${WORK_UNIT}`);

    await arrange(fixture, "merge-state", "");
    await arrange(fixture, "review-decision", "");
    const ready = await takeContinuation(fixture, held);
    expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  }, 60_000);

  it("asks for approval over a required check the host counts as met, and notes ARC's own reading", async () => {
    const fixture = await publishedAtLanding();
    const ready = await runCheckpoint(fixture, { ...fixture.env, ...requiredCheckRuns });
    expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", payload: { statusSummary: { requiredChecks: "pending" },
      interlockSurface: { machineEvidence: { text: expect.stringContaining(
        "- Required checks: The host allows the merge. ARC reads its checks differently: CI is unfinished.") } } } });
  }, 60_000);

  it("merges in a disjoint base the host wants the head to contain", async () => {
    const fixture = await publishedAtLanding();
    await advanceFor(fixture, "disjoint");
    await arrange(fixture, "merge-state", "behind");
    const result = await runCheckpoint(fixture);
    if (onStore()) {
      expect(result, JSON.stringify(result)).toMatchObject({ state: "reconciled", nextAction: "run-quality-gates",
        overlappingReconcile: { status: "observed", value: 0, plan: { rule: "base-currentness-required", movement: "disjoint" } } });
    } else {
      expect(result, JSON.stringify(result)).toMatchObject({ state: "reconcile", nextAction: "reconcile-base",
        payload: { observation: { movement: "disjoint", admission: { state: "base-currentness-required" } } } });
      expect(await takeContinuation(fixture, result)).toMatchObject({ state: "merged" });
    }
    await git(fixture.repository, ["merge-base", "--is-ancestor", "origin/main", "HEAD"]);
  }, 60_000);
});

describe("the host's own answer after the approval", () => {
  const arrange = (fixture: LandingFixture, file: string, value: string) => writeFile(join(fixture.repository, ".arc-fixture", file), value);
  const hostState = (fixture: LandingFixture, file: string) =>
    readFile(join(fixture.repository, ".arc-fixture", file), "utf8").catch(() => "");
  const send = (handle: string) => ["integrate", "merge", WORK_UNIT, "--checkpoint", handle];

  it("sends no merge the host holds, and lands on the same handle once that clears", async () => {
    const fixture = await publishedAtLanding();
    const handle = await mintHandle(fixture);
    // the host's own merge request would go through, as it does for an account that may bypass the rule
    await arrange(fixture, "merge-state", "blocked");
    await arrange(fixture, "review-decision", "REVIEW_REQUIRED");
    const stopped = await runMerge(fixture, handle);
    expect(stopped, JSON.stringify(stopped)).toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-rules-unmet",
      payload: { verdict: "held", findings: [{ kind: "review-required" }] }, approvalAskedAgain: { value: 0 } });
    const { stderr } = await runArc(send(handle), fixture.repository, { env: fixture.env });
    expect(stderr).toMatch(/blocked: A review is required\./u);
    expect(stderr).toContain("can merge the pull request on GitHub");
    expect(stderr).toContain(`Run: arc ${send(handle).join(" ")}`);
    expect(await hostState(fixture, "merged-sha")).toBe("");

    await arrange(fixture, "merge-state", "");
    await arrange(fixture, "review-decision", "");
    expect(await takeContinuation(fixture, stopped)).toMatchObject({ state: "merged" });
  }, 60_000);

  it("asks once, after a required review is given, and lands past a required check that failed and was rerun", async () => {
    const fixture = await publishedAtLanding();
    const env = { ...fixture.env, ARC_TEST_REQUIRED_CHECK: "1" };
    await arrange(fixture, "merge-state", "blocked");
    await arrange(fixture, "review-decision", "REVIEW_REQUIRED");
    const held = await runCheckpoint(fixture, env);
    expect(held, JSON.stringify(held)).toMatchObject({ state: "blocked", nextAction: "stop", reason: "host-rules-unmet",
      payload: { verdict: "held", findings: [{ kind: "review-required" }] } });
    expect(JSON.stringify(held)).not.toContain("checkpoint-v1:");

    await arrange(fixture, "merge-state", "");
    await arrange(fixture, "review-decision", "APPROVED");
    const ready = await runCheckpoint(fixture, env);
    expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval" });
    const handle = (ready["payload"] as { checkpointHandle: string }).checkpointHandle;

    await arrange(fixture, "merge-state", "blocked");
    await arrange(fixture, "check-bucket", "fail");
    const failed = await runMerge(fixture, handle, env);
    expect(failed, JSON.stringify(failed)).toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-rules-unmet",
      payload: { verdict: "held", findings: [{ kind: "check-failed", check: { name: "CI" } }] },
      remedy: { argv: ["arc", ...send(handle)] }, approvalAskedAgain: { value: 0 } });
    expect(await hostState(fixture, "merged-sha")).toBe("");

    await arrange(fixture, "merge-state", "");
    await arrange(fixture, "check-bucket", "");
    const landed = await runMerge(fixture, handle, env);
    expect(landed, JSON.stringify(landed)).toMatchObject({ state: "merged", approvalAskedAgain: { value: 0 } });
    expect(await hostState(fixture, "merged-sha")).toBe(await git(fixture.repository, ["rev-parse", "HEAD"]));
  }, 60_000);

  it("merges past a required check the host counts as met", async () => {
    const fixture = await publishedAtLanding();
    const handle = await mintHandle(fixture);
    expect(await runMerge(fixture, handle, { ...fixture.env, ARC_TEST_REQUIRED_CHECK: "1", ARC_TEST_CHECK_BUCKET: "pending" }))
      .toMatchObject({ state: "merged" });
  }, 60_000);

  it("names a base merge the host wants after the approval, at the base the attempt read", async () => {
    const fixture = await publishedAtLanding();
    const handle = await mintHandle(fixture);
    await advanceFor(fixture, "disjoint");
    await arrange(fixture, "merge-state", "behind");
    const [base, head] = await Promise.all(["origin/main", "HEAD"].map(ref => git(fixture.repository, ["rev-parse", ref])));
    const result = await runMerge(fixture, handle);
    expect(result, JSON.stringify(result)).toMatchObject(onStore()
      ? { state: "blocked", nextAction: "retry", reason: "base-reconcile-required", payload: { plan: { rule: "base-currentness-required" } },
        remedy: { argv: ["arc", "base", "merge", "--expected-base", base, "--expected-head", head] } }
      : { state: "invalidated", reason: "drift-reconcile" });
    if (onStore()) expect(await takeContinuation(fixture, result)).toMatchObject({ state: "merged" });
  }, 60_000);

  it("puts the lock back on a check that lifting it restarted, and lands on the same handle by the way out it names", async () => {
    const fixture = await publishedAtLanding({ mergeLock: "draft" });
    await arrange(fixture, "draft", "true");
    const env = { ...fixture.env, ARC_TEST_REQUIRED_CHECK: "1" };
    const ready = await runCheckpoint(fixture, env);
    expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready" });
    const handle = (ready["payload"] as { checkpointHandle: string }).checkpointHandle;
    await arrange(fixture, "on-ready", JSON.stringify({ "merge-state": "blocked", "check-bucket": "pending" }));

    const waiting = await runMerge(fixture, handle, env);
    expect(waiting, JSON.stringify(waiting)).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-pending",
      detail: expect.stringContaining("mark the pull request ready on GitHub"), payload: { verdict: "held", checks: [{ name: "CI", state: "pending" }] } });
    expect(await hostState(fixture, "draft")).toBe("true");
    expect(await hostState(fixture, "merged-sha")).toBe("");

    for (const file of ["draft", "merge-state", "check-bucket"]) await arrange(fixture, file, "");
    const { argv } = (waiting["payload"] as { retry: { argv: string[] } }).retry;
    const landed = await runArc(withResultJson(argv.slice(1)), fixture.repository, { env });
    expect(JSON.parse(landed.stdout), landed.stderr).toMatchObject({ state: "merged" });
  }, 60_000);

  it("puts the lock back on a pull request retargeted as it came off, and ends the approval", async () => {
    const fixture = await publishedAtLanding({ mergeLock: "draft" });
    await arrange(fixture, "draft", "true");
    const handle = await mintHandle(fixture);
    await arrange(fixture, "on-ready", JSON.stringify({ "base-ref": "release" }));
    const ended = await runMerge(fixture, handle);
    expect(ended, JSON.stringify(ended)).toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "head-mismatch",
      coordinates: { approvedTarget: { baseRef: "main" }, observedTarget: { baseRef: "release" } },
      approvalAskedAgain: { value: 1, changed: ["target"] } });
    expect(await hostState(fixture, "draft")).toBe("true");
    expect(await hostState(fixture, "merged-sha")).toBe("");
  }, 60_000);
});

describe("what an approval outlives", () => {
  const arrange = (fixture: LandingFixture, file: string, value: string) => writeFile(join(fixture.repository, ".arc-fixture", file), value);
  const drafted = (fixture: LandingFixture) => readFile(join(fixture.repository, ".arc-fixture", "draft"), "utf8");

  it("a base that could not be read", async () => {
    const fixture = await publishedAtLanding();
    const handle = await mintHandle(fixture);
    const shimDir = await mkdtemp(join(tmpdir(), "arc-integrate-shim-"));
    cleanups.push(shimDir);
    const shim = await writeUnavailableBaseReadShim({ dir: shimDir });
    const failed = await runMerge(fixture, handle, { ...fixture.env, PATH: [shimDir, fixture.env.PATH].join(delimiter), [shim.armVariable]: "1" });
    expect(failed, JSON.stringify(failed)).toMatchObject({ state: "blocked", nextAction: "retry", reason: "operation-failed",
      detail: expect.stringContaining("base movement could not be established"), payload: { checkpointHandle: handle },
      remedy: { argv: ["arc", "integrate", "merge", WORK_UNIT, "--checkpoint", handle] }, approvalAskedAgain: { value: 0 } });
    expect(await takeContinuation(fixture, failed)).toMatchObject({ state: "merged" });
  }, 60_000);

  it.each([
    { name: "a lock the host would not put back", file: "refuse-hold" },
    { name: "a lock left off because the read before it failed", file: "refuse-list" },
  ])("$name, once the printed lock command has run", async ({ file }) => {
    const fixture = await publishedAtLanding({ mergeLock: "draft" });
    const { repository, env } = fixture;
    await arrange(fixture, "draft", "true");
    const handle = await mintHandle(fixture);
    const head = await git(repository, ["rev-parse", "HEAD"]);
    await arrange(fixture, "on-ready", JSON.stringify({ "merge-state": "blocked", "review-decision": "REVIEW_REQUIRED", [file]: "yes" }));

    const leftOff = await runMerge(fixture, handle);
    expect(leftOff, JSON.stringify(leftOff)).toMatchObject({ state: "blocked", nextAction: "retry", reason: "relock-failed",
      detail: expect.stringMatching(/^The pull request may still be unlocked\..*A review is required\./u), approvalAskedAgain: { value: 0 },
      remedy: { argv: ["arc", "merge", "lock", "hold", "-"], stdin: { target: { repository: REPOSITORY, pullRequest: PULL_REQUEST, headSha: head } },
        text: expect.stringContaining(`Then run \`arc integrate merge ${WORK_UNIT} --checkpoint ${handle}\``) } });
    expect(await drafted(fixture)).toBe("");

    for (const cleared of ["merge-state", "review-decision", "on-ready", file]) await arrange(fixture, cleared, "");
    const { argv, stdin } = leftOff["remedy"] as { argv: string[]; stdin: unknown };
    const held = await runArcWithStdin(argv.slice(1), repository, `${JSON.stringify(stdin)}\n`, { env });
    expect(JSON.parse(held.stdout), held.stderr).toMatchObject({ state: "held" });
    expect(await drafted(fixture)).toBe("true");
    expect(await runMerge(fixture, handle)).toMatchObject({ state: "merged", approvalAskedAgain: { value: 0 } });
  }, 60_000);

  it.runIf(onStore())("an edit to the design unit's record that is taken back", async () => {
    const fixture = await publishedAtLanding();
    const handle = await mintHandle(fixture);
    const setPriority = async (priority: string) => {
      const run = await runArc(["set-priority", priority, WORK_UNIT], fixture.repository, { env: fixture.env });
      expect(run.exitCode, run.stdout + run.stderr).toBe(0);
    };
    await setPriority("P1");
    const ended = await runMerge(fixture, handle);
    expect(ended, JSON.stringify(ended)).toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "record-moved",
      approvalAskedAgain: { value: 1, changed: ["record"] }, remedy: { argv: ["arc", "integrate", "checkpoint", WORK_UNIT] } });
    await setPriority("P2");
    expect(await runMerge(fixture, handle)).toMatchObject({ state: "merged", approvalAskedAgain: { value: 0 } });
  }, 60_000);
});

describe("the checkpoint's own base read", () => {
  it("refuses an advance over a reviewable path the branch also changed", async () => {
    const paths = movementPaths("overlapping-substantive", WORK_UNIT);
    const fixture = await publishedAtLanding({ branchPaths: paths.branch });
    await advanceFor(fixture, "overlapping-substantive");

    const result = await runCheckpoint(fixture);

    expect(result, JSON.stringify(result)).toMatchObject({
      state: "blocked",
      reason: "conflict",
      payload: {
        observation: {
          movement: "overlapping",
          feasibility: { state: "substantive-conflict", paths: [...paths.base] },
        },
      },
    });
    // a singleton's stop names the merge by hand, which the checkpoint re-enters at; a Candidate's sends the reader to
    // the drift read
    expect(result["remedy"], JSON.stringify(result)).toMatchObject(onStore()
      ? { text: expect.stringContaining("into the branch without rebasing"), argv: ["arc", "integrate", "checkpoint", WORK_UNIT] }
      : { argv: ["arc", "base", "drift", "--json"] });
  });

  it("reaches approval across a disjoint advance while the host test merge lags, without changing the head", async () => {
    const fixture = await publishedAtLanding();
    const oldBase = await git(fixture.repository, ["rev-parse", "origin/main"]);
    await writeFile(join(fixture.repository, ".arc-fixture", "test-base"), oldBase);
    await advanceFor(fixture, "disjoint");
    const oldHead = await git(fixture.repository, ["rev-parse", "HEAD"]);
    const remote = join(fixture.repository, ".arc-fixture", "origin.git");
    const baseBefore = await git(fixture.repository, ["--git-dir", remote, "rev-parse", "refs/heads/main"]);

    const result = await runCheckpoint(fixture);
    expect(result, JSON.stringify(result)).toMatchObject({
      state: "ready", nextAction: "request-approval",
      payload: { movementObservation: { admission: { state: "unresolved", condition: "stale-base-test-merge" } } },
    });
    expect(await git(fixture.repository, ["rev-parse", "HEAD"])).toBe(oldHead);
    expect(await git(fixture.repository, ["--git-dir", remote, "rev-parse", "refs/heads/main"]))
      .toBe(baseBefore);
    expect(await git(fixture.repository, ["status", "--porcelain"])).toBe("");
  });

  it.each(["direct", "merge"] as const)("merges in an overlapping base that a %s landing moved", async (landing) => {
    const fixture = await publishedAtLanding({ sharedSurface: true });
    await advanceBase({
      cwd: fixture.repository, paths: [SHARED_SURFACE], landing,
      contents: { [SHARED_SURFACE]: sharedSurface({ last: "moved" }) },
    });

    const result = await runCheckpoint(fixture);

    if (onStore()) {
      // a singleton's checkpoint makes the merge itself and leaves it unpushed for the new-head check
      expect(result, JSON.stringify(result)).toMatchObject({
        state: "reconciled", nextAction: "run-quality-gates", payload: { merge: "made" },
        overlappingReconcile: { status: "observed", value: 1 },
      });
    } else {
      expect(result, JSON.stringify(result)).toMatchObject({
        state: "reconcile", nextAction: "reconcile-base",
        payload: { observation: { movement: "overlapping", integrationEvidenceComplete: landing === "merge" } },
      });
      expect(await takeContinuation(fixture, result)).toMatchObject({ state: "merged" });
    }
    await git(fixture.repository, ["merge-base", "--is-ancestor", "origin/main", "HEAD"]);
  });

  it("refuses when the base read goes unavailable under it", async () => {
    const fixture = await publishedAtLanding();
    const shimDir = await mkdtemp(join(tmpdir(), "arc-integrate-shim-"));
    cleanups.push(shimDir);
    const shim = await writeUnavailableBaseReadShim({ dir: shimDir });

    const result = await runCheckpoint(fixture, {
      ...fixture.env,
      PATH: [shimDir, fixture.env.PATH].join(delimiter),
      [shim.armVariable]: "1",
    });

    expect(result, JSON.stringify(result)).toMatchObject({
      state: "blocked",
      reason: "drift-unavailable",
    });
    // The continuation re-enters the checkpoint, whose own authoritative drift read observes the restored base.
    expect(await takeContinuation(fixture, result)).toMatchObject({
      state: "ready",
      nextAction: "request-approval",
    });
  }, 60_000);
});

describe("the checkpoint's base read under a bound delivery plan", () => {
  it("mints a handle after an advance sharing no path with the branch", async () => {
    const fixture = await publishedAtLanding({ predecessor: true });
    await bindDeliveryPlan(fixture);
    await advanceFor(fixture, "disjoint");

    const result = await runCheckpoint(fixture);

    // The member path costs the advance nothing either: the same baseline result, with the plan still deciding.
    expect(result, JSON.stringify(result)).toMatchObject({
      state: "ready",
      nextAction: "request-approval",
      payload: { mergeMethod: { stackPosition: "top" } },
    });
  }, 60_000);

  it("refuses a conflicting advance even under a bound delivery plan", async () => {
    const paths = movementPaths("overlapping-substantive", WORK_UNIT);
    const fixture = await publishedAtLanding({ predecessor: true, branchPaths: paths.branch });
    await bindDeliveryPlan(fixture);
    await advanceFor(fixture, "overlapping-substantive");

    const result = await runCheckpoint(fixture);

    // Git feasibility is read before the plan's scoping, so a path both sides changed refuses here exactly as
    // it does on the singleton path — the delivery arm never reaches the question.
    expect(result, JSON.stringify(result)).toMatchObject({
      state: "blocked",
      reason: "conflict",
      payload: {
        observation: {
          movement: "overlapping",
          feasibility: { state: "substantive-conflict", paths: [...paths.base] },
        },
      },
    });
  });
});

describe("regenerable base movement over the in-repo store", () => {
  // A tracked ROADMAP and its regeneration are the in-repo store's: these cases commit `ROADMAP.md` on both sides,
  // and the classifier arm that reads it as regenerable leaves with the in-repo implementation.
  useInRepoStoreForEach();

  it("preserves the continuation for local overlapping-regenerable-only movement before terminal host merge", async () => {
    const paths = movementPaths("overlapping-regenerable-only", WORK_UNIT);
    const fixture = await publishedAtLanding({ branchPaths: paths.branch });
    const handle = await mintHandle(fixture);
    await advanceFor(fixture, "overlapping-regenerable-only");
    await writeFile(join(fixture.repository, ".arc-fixture", "mergeable"), "false");
    const remote = join(fixture.repository, ".arc-fixture", "origin.git");
    const baseBefore = await git(fixture.repository, ["--git-dir", remote, "rev-parse", "refs/heads/main"]);
    const result = await runMerge(fixture, handle);
    expect(result, JSON.stringify(result)).toMatchObject({
      state: "invalidated", nextAction: "checkpoint",
      payload: { final: { plan: {
        state: "reconcile", nextAction: "reconcile-regenerable", rule: "regenerable-conflict",
      } } },
    });
    expect(await git(fixture.repository, ["--git-dir", remote, "rev-parse", "refs/heads/main"]))
      .toBe(baseBefore);
    expect(await git(fixture.repository, ["status", "--porcelain"])).toBe("");
    expect(await takeContinuation(fixture, result)).toMatchObject({
      state: "blocked", reason: "conflict", remedy: { argv: ["arc", "integrate", "checkpoint", WORK_UNIT] },
    });
  });

  it("offers a hand reconcile for an unplanned unit's regenerable projection", async () => {
    const paths = movementPaths("overlapping-regenerable-only", WORK_UNIT);
    const fixture = await publishedAtLanding({ branchPaths: paths.branch });
    await advanceFor(fixture, "overlapping-regenerable-only");
    await writeFile(join(fixture.repository, ".arc-fixture", "mergeable"), "false");

    const result = await runCheckpoint(fixture);

    expect(result, JSON.stringify(result)).toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "conflict",
      remedy: { argv: ["arc", "integrate", "checkpoint", WORK_UNIT] },
      payload: {
        observation: {
          movement: "disjoint",
          feasibility: { state: "regenerable-conflict", paths: [...paths.base] },
        },
      },
    });
  });

  it("offers a reconcile for an advance over the regenerable projection alone under a bound delivery plan", async () => {
    const paths = movementPaths("overlapping-regenerable-only", WORK_UNIT);
    const fixture = await publishedAtLanding({ predecessor: true, branchPaths: paths.branch });
    await bindDeliveryPlan(fixture);
    await advanceFor(fixture, "overlapping-regenerable-only");
    await writeFile(join(fixture.repository, ".arc-fixture", "mergeable"), "false");

    const result = await runCheckpoint(fixture);

    expect(result, JSON.stringify(result)).toMatchObject({
      state: "reconcile",
      nextAction: "reconcile-regenerable",
      reason: "regenerable-reconcile-required",
      payload: {
        observation: {
          movement: "disjoint",
          feasibility: { state: "regenerable-conflict", paths: [...paths.base] },
        },
      },
    });
  });
});

/** How `arc status` reads the work unit, and whether a planned dependent counts it as landed. */
async function readLanding(fixture: LandingFixture, dependent: string): Promise<{ state: unknown; shipped: unknown; landed: unknown }> {
  const unit = await runJson(fixture, ["status", WORK_UNIT, "--json"]);
  const waiting = await runJson(fixture, ["status", dependent, "--json"]);
  const edges = waiting["dependsOn"] as readonly { slug: string; landed: boolean }[];
  return { state: unit["state"], shipped: unit["shipped"], landed: edges.find(({ slug }) => slug === WORK_UNIT)?.landed };
}

describe("the archive that follows the merge under the default cadence", () => {
  it("leaves a refused merge integrating, and ships the work unit and unblocks its dependent only once archived after landing",
    async () => {
      const fixture = await publishedAtLanding({ archiveCadence: "with-integration" });
      const { repository, env } = fixture;
      const waiting = { state: "integrating", shipped: false, landed: false };
      await seedWorkUnit(repository, "dependent", { identity: "test-user",
        meta: { owner: "test-user", state: "Planning", currentWorkflow: null, dependsOn: [WORK_UNIT] },
        placement: { kind: "backlog", commitment: "planned" } });
      const refusal = join(repository, ".arc-fixture", "refuse-merge");
      await writeFile(refusal, "");

      const refused = await runMerge(fixture, await mintHandle(fixture));

      expect(refused, JSON.stringify(refused)).toMatchObject({ state: "blocked", reason: "host-refused" });
      const archive = ["archive", WORK_UNIT, "--pr-url", `https://example.test/pull/${String(PULL_REQUEST)}`];
      const early = await runArc(archive, repository, { env });
      expect(early.exitCode, early.stdout + early.stderr).toBe(1);
      expect(early.stdout + early.stderr).toContain("depend on it: `dependent`.");
      expect(await readLanding(fixture, "dependent")).toEqual(waiting);

      await rm(refusal);
      const handle = await mintHandle(fixture);
      const landed = { state: "merged", payload: { landingLink: { state: "written" }, closeout: { state: "closed-out", planIds: [] } } };
      // the confirmed merge closes the unit out and names the archive that follows it
      const merged = await runMerge(fixture, handle);
      expect(merged, JSON.stringify(merged)).toMatchObject({ ...landed, nextAction: "archive",
        continuation: { argv: ["arc", ...archive] } });
      expect(await readLanding(fixture, "dependent")).toEqual(waiting);

      const off = await runArc(["store", "remote", "origin", "off"], repository, { env });
      expect(off.exitCode, off.stdout + off.stderr).toBe(0);
      const archived = await runArc((merged["continuation"] as { argv: string[] }).argv.slice(1), repository, { env });
      expect(archived.exitCode, archived.stdout + archived.stderr).toBe(0);
      expect(await readLanding(fixture, "dependent")).toEqual({ state: "shipped", shipped: true, landed: true });
      // the archive keeps the landing link, so replaying the merge still confirms the same landing, and names no archive again
      expect(await runMerge(fixture, handle)).toMatchObject({ ...landed, nextAction: "complete" });
    }, 120_000);
});

describe.runIf(onStore())("the checkpoint's own base merge for a singleton", () => {
  it("merges the overlapping base, re-enters at the unpushed merge, reads it before its push, and asks approval anew", async () => {
    const fixture = await publishedAtLanding({ sharedSurface: true });
    const { repository, env } = fixture;
    const stale = await mintHandle(fixture);
    const published = await git(repository, ["rev-parse", "HEAD"]);
    await advanceBase({ cwd: repository, paths: [SHARED_SURFACE], landing: "merge",
      contents: { [SHARED_SURFACE]: sharedSurface({ last: "moved" }) } });
    const base = await git(repository, ["rev-parse", "origin/main"]);

    const made = await runCheckpoint(fixture);
    const merged = await git(repository, ["rev-parse", "HEAD"]);
    expect(made, JSON.stringify(made)).toMatchObject({ state: "reconciled", nextAction: "run-quality-gates",
      continuation: { argv: ["arc", "check", "new-head", "--from", published] },
      payload: { expectedBase: base, expectedHead: published, mergedHead: merged, merge: "made" } });
    expect((await git(repository, ["rev-list", "--parents", "-n", "1", merged])).split(" ").slice(1)).toEqual([published, base]);

    // a release the session never reached finds the same merge, and makes no second one
    const again = await runCheckpoint(fixture);
    expect(again, JSON.stringify(again)).toMatchObject({ state: "reconciled", payload: { mergedHead: merged, merge: "unpublished" } });
    expect(await git(repository, ["rev-parse", "HEAD"])).toBe(merged);

    const review = (again["payload"] as { release: { review: string[] } }).release.review;
    const read = await runArc(withResultJson(review.slice(1)), repository, { env });
    expect(read.exitCode, read.stdout + read.stderr).toBe(0);
    expect(JSON.parse(read.stdout), read.stdout).toMatchObject({ locus: "publication-claimed", headSha: merged });
    await pushHead(fixture);

    await markAgain(fixture);
    expect(await runMerge(fixture, stale), "the approval for the earlier head does not carry").toMatchObject({ state: "invalidated" });
    await writeFile(join(repository, ".arc-fixture", "review-decision"), "CHANGES_REQUESTED");
    const calls = join(repository, ".arc-fixture", "host-calls");
    await writeFile(calls, "");
    const ready = await runCheckpoint(fixture);
    const asked = (await readFile(calls, "utf8")).split("\n");
    expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", reviewFacts: {
      closure: { state: "closed" }, landingFixes: { state: "read", fixes: [] },
      hostReview: { state: "changes-requested", blockingReviews: [{ reviewId: 77, author: "reviewer", commitSha: merged }] } } });
    const readCounts = (log: string[]) => {
      const count = (command: string) => log.filter(call => call === command).length;
      return { checks: count("pr checks"), review: count("api graphql"),
        classicRules: count("classic branch rules"), rulesets: count("branch rulesets"),
        branches: count(`api repos/${REPOSITORY}/branches/main`) };
    };
    // the checks are read once more at the end, after the merge gate, with the branch rules that say which are required
    expect(readCounts(asked)).toEqual({ checks: 2, review: 1, classicRules: 1, rulesets: 3, branches: 3 });
    const handle = (ready["payload"] as { checkpointHandle: string }).checkpointHandle;
    await writeFile(calls, "");
    expect(await runMerge(fixture, handle)).toMatchObject({ state: "merged" });
    expect(readCounts((await readFile(calls, "utf8")).split("\n")))
      .toMatchObject({ checks: 1, classicRules: 1, rulesets: 2, branches: 2 });
  }, 120_000);
});

/** create an archived publication whose base merge advances the head past its boundary */
async function shippedAfterOverlappingMerge(): Promise<{ fixture: LandingFixture; stale: Record<string, unknown> }> {
  const fixture = await publishedAtLanding({ archiveCadence: "with-integration", sharedSurface: true });
  const { repository, env } = fixture;
  const arc = async (args: readonly string[]): Promise<void> => {
    const run = await runArc([...args], repository, { env });
    expect(run.exitCode, run.stdout + run.stderr).toBe(0);
  };
  await arc(["store", "remote", "origin", "off"]);
  await arc(["archive", WORK_UNIT, "--pr-url", `https://example.test/pull/${String(PULL_REQUEST)}`, "--yes"]);
  await advanceBase({
    cwd: repository, paths: [SHARED_SURFACE], landing: "merge",
    contents: { [SHARED_SURFACE]: sharedSurface({ last: "moved" }) },
  });
  const reconciled = await runCheckpoint(fixture);
  expect(reconciled, JSON.stringify(reconciled)).toMatchObject({ state: "reconciled", nextAction: "run-quality-gates",
    payload: { merge: "made", mergedHead: await git(repository, ["rev-parse", "HEAD"]) } });
  await pushHead(fixture);
  await markAgain(fixture);
  const stale = await runCheckpoint(fixture);
  expect(stale, JSON.stringify(stale)).toMatchObject({
    state: "publication-required",
    nextAction: "resume-pre-publication",
    reason: "publication-boundary-stale",
    remedy: { argv: ["arc", "review", "pre-publication", WORK_UNIT] },
  });
  return { fixture, stale };
}

/** mark every criterion again at the current head, as the checkpoint asks once a base merge moved it with review off */
async function markAgain(fixture: LandingFixture): Promise<void> {
  const owed = await runCheckpoint(fixture);
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "blocked", reason: "review-closure-open",
    payload: { closure: { blockers: [{ kind: "criteria-marks-owed" }] } } });
  const { repository, env } = fixture;
  const review = async (args: readonly string[], request: object) => {
    const run = await runArcWithStdin(["review", ...args, "-"], repository, JSON.stringify(request), { env });
    expect(run.exitCode, run.stdout + run.stderr).toBe(0);
    return JSON.parse(run.stdout) as unknown;
  };
  const { sizedAt } = launchSizing(await review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true }));
  expect(await review(["launch", "--json"], { schemaVersion: 1, purpose: "marks-only", sizedAt,
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "source:src/example.ts", deviation: null }] }))
    .toMatchObject({ state: "recorded" });
}

async function pushHead(fixture: LandingFixture): Promise<void> {
  await writeFile(join(fixture.repository, ".arc-fixture", "head-sha"), await git(fixture.repository, ["rev-parse", "HEAD"]));
  await git(fixture.repository, ["push", "origin", HEAD_REF]);
}

async function runJson(fixture: LandingFixture, args: readonly string[]): Promise<Record<string, unknown>> {
  const run = await runArc(withResultJson(args), fixture.repository, { env: fixture.env });
  expect(run.stdout, run.stderr).not.toBe("");
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

it.runIf(onStore())("upgrades a previously published version-two boundary through checkpoint's continuation", async () => {
  const fixture = await publishedAtLanding({ legacyBoundary: true });
  const stale = await runCheckpoint(fixture);
  expect(stale).toMatchObject({ state: "publication-required", reason: "publication-boundary-stale",
    remedy: { argv: ["arc", "review", "pre-publication", WORK_UNIT] } });
  const { argv } = stale["remedy"] as { argv: string[] };
  const refreshed = await runJson(fixture, argv.slice(1));
  expect(refreshed, JSON.stringify(refreshed)).toMatchObject({ schemaVersion: 3, locus: "publication-claimed" });
  expect(await runMerge(fixture, await mintHandle(fixture))).toMatchObject({ state: "merged" });
}, 60_000);

describe("a shipped singleton whose publication an overlapping base merge left stale", () => {
  it("refreshes the published head through the checkpoint continuation, then merges", async () => {
    const { fixture, stale } = await shippedAfterOverlappingMerge();
    const { argv } = stale["remedy"] as { argv: string[] };
    const refreshed = await runJson(fixture, argv.slice(1));
    expect(refreshed, JSON.stringify(refreshed)).toMatchObject({ schemaVersion: 3, locus: "publication-claimed" });
    expect(await git(fixture.repository, ["status", "--porcelain"])).toBe("");
    expect(await runMerge(fixture, await mintHandle(fixture))).toMatchObject({ state: "merged" });
  }, 60_000);

  it("recomposes readiness after unrelated staged work becomes a new committed head", async () => {
    const { fixture, stale } = await shippedAfterOverlappingMerge();
    const { argv } = stale["remedy"] as { argv: string[] };
    await writeFile(join(fixture.repository, "src", "unrelated.ts"), "export const unrelated = true;\n");
    await git(fixture.repository, ["add", "src/unrelated.ts"]);
    const staged = await runJson(fixture, argv.slice(1));
    expect(staged, JSON.stringify(staged)).toMatchObject({ schemaVersion: 3, locus: "publication-claimed" });
    const refused = await runCheckpoint(fixture);
    expect(refused, JSON.stringify(refused)).toMatchObject({ state: "blocked" });
    await git(fixture.repository, ["commit", "-m", "unrelated surface"]);
    await pushHead(fixture);
    const refreshed = await runJson(fixture, argv.slice(1));
    expect(refreshed, JSON.stringify(refreshed)).toMatchObject({ schemaVersion: 3, locus: "publication-claimed" });
    await markAgain(fixture);
    expect(await runMerge(fixture, await mintHandle(fixture))).toMatchObject({ state: "merged" });
  }, 120_000);
});
