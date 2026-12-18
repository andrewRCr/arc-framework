/** exercise carried Errand review at the CLI's successor and merge boundaries */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { makeGitExec } from "../helpers/integration.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { runCli } from "../helpers/run-cli.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { seedLocalReviewLaunch } from "../helpers/store/review-launch.js";
import { hostedCheckout, requestResult, branch as firstPushBranch } from "../helpers/hosted-admission-e2e.js";
import { pullRequestRun } from "../helpers/github-published-checks.js";

const slug = SlugSchema.parse("carried-review");
const identity = SlugSchema.parse("review-author");
const branch = `chore/${slug}`;
const claimId = "0123456789abcdef0123456789abcdef";
const repositoryId = "123e4567-e89b-42d3-a456-426614174099";
const repository = "owner/repo";
const pullRequest = 42;
const timestamp = "2026-10-19T12:00:00Z";
const testTimeout = 60_000;
const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };

async function seedErrand(cwd: string, retainedHead?: string) {
  const record = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", purpose: "errand", slug, branch, claimId, owner: identity,
    origin: "description", originEntry: null, intent: "Review the change",
    savedHead: null, createdAt: timestamp, updatedAt: timestamp,
    ...(retainedHead === undefined ? { state: "open", changeRequest: null } : { state: "awaiting-merge", changeRequest: {
      repositoryRef: repository, hostRef: "github.com", baseRef: "main", headRef: branch, headSha: retainedHead,
    } }),
  });
  await writeWorktreeMarker(cwd, { spawnedByArc: true, createdFor: { kind: "errand", slug, claimId },
    spawningIdentity: identity, createdAt: timestamp, provisioning: "ready" });
  const [, errand] = await seedStore(cwd, identity, [
    projectIdentityRecord(repositoryId),
    { reference: recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })),
      content: serializeTransientIdentityRecord(record), placement: { kind: "active" },
      links: { branches: [{ repository: repositoryId, ref: branch, linkedAs: "created", excluded: [] }] } },
  ]);
  if (errand === undefined) throw new Error("Missing Errand owner");
  return errand.reference.owner;
}

async function installHost(bin: string, origin: string, headSha: string, baseAfterMergeRefusal?: string) {
  const url = `https://github.com/${repository}/pull/${pullRequest}`;
  const candidate = { number: pullRequest, url, state: "OPEN", baseRefName: "main", headRefName: branch,
    headRefOid: headSha };
  const testMerge = "a".repeat(40);
  const pull = { number: pullRequest, state: "open", merged: false, draft: false, mergeable: true,
    merge_commit_sha: testMerge, head: { ref: branch, sha: headSha, repo: { full_name: repository } },
    base: { ref: "main", repo: { full_name: repository } } };
  const runs = [pullRequestRun({
    head_sha: headSha, pull_requests: [{ number: pullRequest, head: { sha: headSha }, base: { repo: { id: 49 } } }],
  })];
  const comment = { node_id: "request-comment", html_url: `${url}#issuecomment-123`, body: "@codex review",
    user: { id: 123 }, created_at: timestamp, updated_at: timestamp };
  const host = `#!/usr/bin/env node
const args = process.argv.slice(2);
const base = require("node:child_process").execFileSync("git",
  ["--git-dir", ${JSON.stringify(origin)}, "rev-parse", "refs/heads/main"], { encoding: "utf8" }).trim();
const command = args.slice(0, 2).join(" ");
const print = value => console.log(JSON.stringify(value));
if (command === "pr list") print(${JSON.stringify([candidate])});
else if (command === "pr view") print(${JSON.stringify({ ...candidate, isCrossRepository: false })});
else if (command === "repo view") print({ nameWithOwner: ${JSON.stringify(repository)}, defaultBranchRef: { name: "main" } });
else if (command === "api user") print({ id: 123 });
else if (command === "api repos/${repository}") print({ allow_merge_commit: true, allow_squash_merge: false, allow_rebase_merge: false });
else if (command === "api repos/${repository}/branches/main") print({});
else if (command === "api repos/${repository}/commits/${testMerge}") print({ parents: [{ sha: base }, { sha: ${JSON.stringify(headSha)} }] });
else if (command === "api repos/${repository}/pulls/${pullRequest}") {
  const pull = ${JSON.stringify(pull)};
  print({ ...pull, base: { ...pull.base, sha: base } });
}
else if (command === "api repos/${repository}/pulls/${pullRequest}/merge") {
  const next = ${JSON.stringify(baseAfterMergeRefusal ?? null)};
  if (next !== null) require("node:child_process").execFileSync("git",
    ["--git-dir", ${JSON.stringify(origin)}, "update-ref", "refs/heads/main", next]);
  console.error("gh: Merge refused (HTTP 405)");
  process.exitCode = 1;
}
else if (command === "api repos/${repository}/issues/${pullRequest}/comments" && args.includes("POST"))
  print(${JSON.stringify(comment)});
else if (command === "api --paginate") print(args.some(arg => arg.includes("/actions/runs?"))
  ? [{ workflow_runs: ${JSON.stringify(runs)} }] : [[]]);
else if (command === "pr checks") print([{ name: "CI", state: "SUCCESS", bucket: "pass", link: "" }]);
else { console.error("Unexpected host invocation:", ...args); process.exitCode = 1; }
`;
  await writeFile(join(bin, "gh"), host, { mode: 0o755 });
  if (process.platform === "win32") {
    await writeFile(join(bin, "gh.cjs"), host);
    await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
}

async function reviewedErrand(awaitingMerge = false, outcome: "clean" | "terminal-failure" = "clean") {
  const { sibling: cwd, origin, cleanup } = await setupWorktreeSiblings({ siblingBranch: branch });
  onTestFinished(cleanup);
  const bin = await mkdtemp(join(tmpdir(), "arc-carried-errand-"));
  onTestFinished(() => rm(bin, { recursive: true, force: true }));
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const url = `https://github.com/${repository}.git`;
  await git("config", "arc.identity", identity);
  await git("config", `url.${origin}.insteadOf`, url);
  await git("remote", "set-url", "origin", url);
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"),
    `branch.base: main\nbranch.protection: full\nreview.standard_sources: [${outcome === "clean" ? "codex-pr" : "delegated-agent"}]\nreview.standard_max_passes: 5\n`);
  await mkdir(join(cwd, ".arc", "user"), { recursive: true });
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  await git("push", "origin", "HEAD:main");
  const base = await git("rev-parse", "refs/remotes/origin/main");
  await writeFile(join(cwd, "change.ts"), "export const value = true;\n");
  await git("add", "change.ts");
  await git("commit", "-m", "Prepare the change");
  const adopted = await git("rev-parse", "HEAD");
  await writeFile(join(cwd, "other.ts"), "export const other = true;\n");
  await git("add", "other.ts");
  await git("commit", "-m", "Prepare a second change");
  await git("push", "origin", "HEAD");
  const target = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId });
  const workItem = await seedErrand(cwd, awaitingMerge ? target.headSha : undefined);
  const { family, store } = createReviewCompositionContext({ cwd, exec, workItem });
  if (family.mode !== "stored") throw new Error("Expected native review records");
  const prior = ReviewOutcomeSchema.parse(localOutcome({ target, outcome, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    vehicle: { kind: "errand", identity: slug, claimId },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: target.headSha } }));
  await family.ports.outcomes.create(prior);
  await seedLocalReviewLaunch(store, workItem, prior);
  const cli = (args: string[], env?: NodeJS.ProcessEnv) => runCli(args, { cwd, timeout: 20_000,
    env: { PATH: `${bin}${delimiter}${process.env.PATH}`, ...env } });
  const invoke = async (command: string[], input: unknown, env?: NodeJS.ProcessEnv) => {
    const requestFile = join(bin, "input.json");
    await writeFile(requestFile, JSON.stringify(input));
    return cli([...command, requestFile], env);
  };
  await installHost(bin, origin, target.headSha);
  return { base, adopted, prior, git, cli, invoke, workItem, store, outcomes: family.ports.outcomes,
    deriveTarget: () => deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId }),
    reportHead: (headSha: string, nextBase?: string) => installHost(bin, origin, headSha, nextBase) };
}

it.each(["moved", "returned"] as const)("uses the latest carried producer after the head %s", async (history) => {
  const fixture = await reviewedErrand();
  let prior = fixture.prior;
  await fixture.git("commit", "--allow-empty", "-m", "Advance without changing the landing tree");
  const advanced = await fixture.git("rev-parse", "HEAD");
  if (history === "returned") {
    const target = await fixture.deriveTarget();
    const lineage = { kind: "head-bound" as const, vehicleKind: "errand", vehicleIdentity: claimId, headSha: advanced };
    const newer = localOutcome({ target, lineage, logicalPass: 2,
      rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest, vehicle: { kind: "errand", identity: slug, claimId } });
    prior = ReviewOutcomeSchema.parse({ ...newer, endedAt: "2026-10-19T14:00:00Z" });
    await fixture.outcomes.create(prior);
    await seedLocalReviewLaunch(fixture.store, fixture.workItem, prior);
    await fixture.git("reset", "--hard", fixture.prior.target.headSha);
  } else await fixture.git("push", "origin", "HEAD");
  const headSha = await fixture.git("rev-parse", "HEAD");
  await fixture.reportHead(headSha);
  const target = { repository, pullRequest, headSha };
  const additionalPassAuthorization = {
    target, lane: "standard", precedingProducerId: prior.attemptId, completedPasses: prior.logicalPass, nextPass: prior.logicalPass + 1,
  };
  const resolved = await fixture.invoke(["review", "resolve"],
    { schemaVersion: 1, lane: "standard", target, standardReview,
      completedPasses: prior.logicalPass, attempts: [], additionalPassAuthorization });
  expect(JSON.parse(resolved.stdout), resolved.stdout + resolved.stderr).toMatchObject({
    state: "ready", nextAction: "hosted-request", payload: { attemptedSources: [], pass: prior.logicalPass + 1 },
  });
  const sized = await fixture.invoke(["review", "changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: fixture.base, headSha } });
  expect(sized.exitCode, sized.stdout + sized.stderr).toBe(0);
  const requested = await fixture.invoke(["review", "hosted", "request"],
    { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete", vehicle: { kind: "errand", standardReview },
      additionalPassAuthorization, launch: { schemaVersion: 1, sizing: JSON.parse(sized.stdout), purpose: "follow-up", marks: [] } });
  expect(requested.exitCode, requested.stdout + requested.stderr).toBe(0);
  expect(JSON.parse(requested.stdout)).toMatchObject({ state: "requested", handle: {
    admission: { logicalPass: prior.logicalPass + 1, reviewTarget: { headSha } },
  } });
  expect((await listReviewLaunches(fixture.store, fixture.workItem)).at(-1)?.value.codeRead).toMatchObject({
    admission: { earlierStartingPoint: { headSha: prior.target.headSha, diffBaseSha: prior.target.diffBaseSha } },
  });
}, testTimeout);

async function approvedMerge(fixture: Awaited<ReturnType<typeof reviewedErrand>>) {
  const headSha = fixture.prior.target.headSha;
  const target = { repository, pullRequest, baseRef: "main", headRef: branch, headSha };
  const method = await fixture.cli(["review", "merge-method", "resolve"]);
  expect(method.exitCode, method.stdout + method.stderr).toBe(0);
  const { method: approvedMethod, policyFingerprint } = JSON.parse(method.stdout);
  return { schemaVersion: 1, identity: { slug, claimId, branch, generation: `errand-v1/${slug}/${claimId}` },
    approvedTarget: target, lane: "reviewed", mergeMethod: { method: approvedMethod, policyFingerprint } };
}

it("guards the approved Errand merge when the replacement namespace variable is empty", async () => {
  const fixture = await reviewedErrand(true);
  const request = await approvedMerge(fixture);
  const argv = ["errand", "merge", slug, "--json"];
  const result = await fixture.invoke(argv, request, { GIT_REPLACE_REF_BASE: "" });
  expect(result.exitCode, result.stdout + result.stderr).toBe(1);
  expect(JSON.parse(result.stdout)).toMatchObject({
    state: "operation-failed", detail: expect.stringContaining("Unset GIT_REPLACE_REF_BASE"),
    continuation: { remedy: { stdin: request } },
  });
  const retry = await fixture.invoke(argv, request);
  expect(JSON.parse(retry.stdout), retry.stdout + retry.stderr).toMatchObject({ state: "host-refused" });
}, testTimeout);

it("orders a read when the base drops adopted content after the Errand merge was planned", async () => {
  const fixture = await reviewedErrand(true);
  const request = await approvedMerge(fixture);
  const { headSha } = request.approvedTarget;
  const target = request.approvedTarget;
  const deletion = await fixture.git("commit-tree", `${fixture.base}^{tree}`, "-p", fixture.adopted, "-m", "Remove adopted change");
  await fixture.git("push", "origin", `${deletion}:refs/heads/prepared-base`);
  await fixture.reportHead(headSha, deletion);
  const result = await fixture.invoke(["errand", "merge", slug, "--json"], request);
  expect(JSON.parse(result.stdout), result.stdout + result.stderr).toMatchObject({
    state: "review-closure-open", nextAction: "retry", coordinates: { observedTarget: target, observedBaseOid: deletion },
    closure: { comparison: { kind: "difference", startingHeadSha: headSha, currentHeadSha: headSha },
      blockers: [{ kind: "code-read-owed", headSha }] },
    continuation: { kind: "remedy", remedy: { stdin: request } },
  });
  const retry = await fixture.invoke(["errand", "merge", slug, "--json"], request);
  expect(JSON.parse(retry.stdout), retry.stdout + retry.stderr).toMatchObject({
    state: "review-closure-open", coordinates: { observedBaseOid: deletion },
    closure: { comparison: { kind: "difference" } },
  });
}, testTimeout);

it("defers a hosted-only first read at the push gate", async () => {
  const fixture = await hostedCheckout();
  await fixture.git("push", "origin", "--delete", firstPushBranch);
  const request = { schemaVersion: 1, lane: "standard", standardReview, completedPasses: 0, attempts: [],
    target: { repository, pullRequest: null, headSha: fixture.headSha } };
  const result = await fixture.resolve({ ...request, errandAct: "push" });
  expect(JSON.parse(result.stdout), result.stdout + result.stderr).toMatchObject({
    state: "act-ready", nextAction: "push", errandAct: "push", headSha: fixture.headSha,
    closure: { comparison: { kind: "none" }, blockers: [] }, deferredSources: ["codex-pr"],
  });
  const invalid = await fixture.resolve({ ...request, errandAct: "publish" });
  expect(JSON.parse(invalid.stdout)).toMatchObject({ error: { code: "invalid-input" } });
}, testTimeout);

it("defers a hosted fix read at a push with an open pull request and requires it at the merge ask", async () => {
  const fixture = await reviewedErrand(true);
  const headSha = fixture.prior.target.headSha;
  const deletion = await fixture.git("commit-tree", `${fixture.base}^{tree}`, "-p", fixture.adopted, "-m", "Remove adopted change");
  await fixture.git("push", "origin", `${deletion}:main`);
  await fixture.git("update-ref", "refs/remotes/origin/main", fixture.base);
  const request = { schemaVersion: 1, lane: "standard", standardReview, completedPasses: 0, attempts: [],
    target: { repository, pullRequest, headSha } };

  const push = await fixture.invoke(["review", "resolve"], { ...request, errandAct: "push" });
  expect(JSON.parse(push.stdout), push.stdout + push.stderr).toMatchObject({
    state: "act-ready", nextAction: "push", errandAct: "push", headSha, baseTipSha: deletion,
    closure: { comparison: { kind: "difference", currentHeadSha: headSha }, blockers: [] },
    deferredSources: ["codex-pr"],
  });
  await fixture.git("update-ref", "refs/remotes/origin/main", fixture.base);
  const merge = await fixture.invoke(["review", "resolve"], { ...request, errandAct: "merge" });
  expect(JSON.parse(merge.stdout), merge.stdout + merge.stderr).toMatchObject({
    state: "closure-open", errandAct: "merge", headSha, baseTipSha: deletion,
    closure: { comparison: { kind: "difference", currentHeadSha: headSha },
      blockers: [{ kind: "code-read-owed", headSha }] },
  });
}, testTimeout);

it("keeps a launched local failure blocking the push gate after an accepted stop", async () => {
  const fixture = await reviewedErrand(true, "terminal-failure");
  const headSha = fixture.prior.target.headSha;
  const stop = ["review", "stop"];
  const offered = await fixture.invoke(stop, { schemaVersion: 1, action: "offer" });
  expect(offered.exitCode, offered.stdout + offered.stderr).toBe(0);
  const accepted = await fixture.invoke(stop, { schemaVersion: 1, action: "accept", ...JSON.parse(offered.stdout).payload,
    judgment: { mode: "owner-accepted", reason: "Proceed at this head.", covers: "The first code pass." } });
  expect(accepted.exitCode, accepted.stdout + accepted.stderr).toBe(0);

  const reply = await fixture.invoke(["review", "resolve"], {
    schemaVersion: 1, errandAct: "push", lane: "standard", standardReview, completedPasses: 0, attempts: [],
    target: { repository, pullRequest, headSha },
  });
  expect(JSON.parse(reply.stdout), reply.stdout + reply.stderr).toMatchObject({
    state: "closure-open", closure: { comparison: { kind: "carries" },
      blockers: [{ kind: "code-read-owed", headSha, remedy: expect.stringContaining("failed local review") }] },
  });
}, testTimeout);

it("keeps a pending hosted look blocking both Errand acts", async () => {
  const fixture = await hostedCheckout();
  requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  for (const errandAct of ["push", "merge"]) {
    const reply = await fixture.resolve({
      schemaVersion: 1, errandAct, lane: "standard", standardReview, completedPasses: 0, attempts: [],
      target: fixture.action.target,
    });
    expect(JSON.parse(reply.stdout), reply.stdout + reply.stderr).toMatchObject({
      state: "closure-open", errandAct, closure: { comparison: { kind: "none" },
        blockers: expect.arrayContaining([expect.objectContaining({ kind: "code-read-pending", headSha: fixture.headSha })]) },
    });
  }
}, testTimeout);
