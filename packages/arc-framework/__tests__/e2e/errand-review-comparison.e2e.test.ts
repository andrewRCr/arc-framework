/** exercise carried Errand review at the CLI's successor and merge boundaries */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { ReviewOutcomeSchema, type ReviewOutcome } from "../../src/lib/store/kinds/review/outcome/schema.js";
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
import { acceptReviewStop } from "../helpers/accept-review-stop.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { seedLocalReviewLaunch } from "../helpers/store/review-launch.js";
import { hostedCheckout, requestResult, seedConcludedLocalRead, branch as firstPushBranch } from "../helpers/hosted-admission-e2e.js";
import { pullRequestRun } from "../helpers/github-published-checks.js";
import { githubBranchWithoutClassicRules } from "../helpers/github-branch-rules.js";
import { launchSizing, continuation, localPrepareRequest } from "../helpers/review-protocol.js";
import { evaluatorDisclosure, recordedDisclosure } from "../fixtures/evaluator-disclosure.js";
import { renderRecordedDisclosureLine } from "../../src/scripts/review-gate/runtime/evaluator-disclosure-line.js";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";

const slug = SlugSchema.parse("carried-review");
const identity = SlugSchema.parse("review-author");
const branch = `chore/${slug}`;
const claimId = "0123456789abcdef0123456789abcdef";
const repositoryId = "123e4567-e89b-42d3-a456-426614174099";
const repository = "owner/repo";
const pullRequest = 42;
const timestamp = "2026-10-19T12:00:00Z";
// hosted Windows runs these about six times slower than Linux, whose slowest case takes 8 s
const testTimeout = 180_000;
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
    mergeable_state: "clean", rebaseable: true,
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
const fs = require("node:fs");
const mergedFile = ${JSON.stringify(join(bin, "merged"))};
const merged = fs.existsSync(mergedFile);
if (command === "pr list") print(process.env.ARC_TEST_NO_PR === "1" ? [] : [{ ...${JSON.stringify(candidate)}, ...(args.at(-1).includes("isCrossRepository") ? { isCrossRepository: false } : {}) }]);
else if (command === "pr view") print(${JSON.stringify({ ...candidate, isCrossRepository: false })});
else if (command === "repo view") print({ nameWithOwner: ${JSON.stringify(repository)}, defaultBranchRef: { name: "main" } });
else if (command === "api user") print({ id: 123 });
else if (command === "api repos/${repository}") print({ allow_merge_commit: true, allow_squash_merge: false, allow_rebase_merge: false });
else if (command === "api repos/${repository}/branches/main") print({ protected: false });
else if (command === "api repos/${repository}/commits/${testMerge}") print({ parents: [{ sha: base }, { sha: ${JSON.stringify(headSha)} }] });
else if (command === "api repos/${repository}/pulls/${pullRequest}") {
  const pull = ${JSON.stringify(pull)};
  print({ ...pull, state: merged ? "closed" : "open", merged, merge_commit_sha: merged ? pull.head.sha : pull.merge_commit_sha,
    base: { ...pull.base, sha: base } });
}
else if (command === "api repos/${repository}/pulls/${pullRequest}/merge") {
  if (process.env.ARC_TEST_HOST_MERGE === "1") {
    const head = ${JSON.stringify(headSha)};
    require("node:child_process").execFileSync("git", ["--git-dir", ${JSON.stringify(origin)}, "update-ref", "refs/heads/main", head]);
    fs.writeFileSync(mergedFile, head);
    print({ merged: true, sha: head });
    process.exit(0);
  }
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
else if (command === "api graphql" && args.includes("branch=main")) print(${JSON.stringify(githubBranchWithoutClassicRules)});
else if (command === "pr checks") {
  const bucket = process.env.ARC_TEST_CHECK_BUCKET ?? "pass";
  print([{ name: "CI", state: { pass: "SUCCESS", fail: "FAILURE", pending: "PENDING" }[bucket], bucket, link: "" }]);
}
else { console.error("Unexpected host invocation:", ...args); process.exitCode = 1; }
`;
  await writeFile(join(bin, "gh"), host, { mode: 0o755 });
  if (process.platform === "win32") {
    await writeFile(join(bin, "gh.cjs"), host);
    await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
}

async function reviewedErrand(awaitingMerge = false, outcome: "clean" | "terminal-failure" = "clean",
  sources = outcome === "clean" ? "codex-pr" : "delegated-agent", seedReview = true, settlesShared?: boolean) {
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
    `branch.base: main\nbranch.protection: full\nreview.standard_sources: [${sources}]\nreview.standard_max_passes: 5\n`);
  await mkdir(join(cwd, ".arc", "user"), { recursive: true });
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  if (settlesShared !== undefined) {
    // the check needs both sides' lines, so it passes only on the combined result
    await writeFile(join(cwd, ".arc", "system", "arc-checks.yml"), `checks:
  sums:
    command: [git, grep, --cached, -q, --all-match, -e, one, -e, three, --, sums.txt]
    gate: commit
    reads_index: true
${settlesShared ? "    settles_overlap: [sums.txt]\n" : ""}`);
    await writeFile(join(cwd, "sums.txt"), "alpha\n\nbeta\n\ngamma\n");
  }
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  await git("push", "origin", "HEAD:main");
  const base = await git("rev-parse", "refs/remotes/origin/main");
  await writeFile(join(cwd, "change.ts"), "export const value = true;\n");
  if (settlesShared !== undefined) await writeFile(join(cwd, "sums.txt"), "one\n\nbeta\n\ngamma\n");
  await git("add", ".");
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
  if (seedReview) {
    await family.ports.outcomes.create(prior);
    await seedLocalReviewLaunch(store, workItem, prior);
  }
  const cli = (args: string[], env?: NodeJS.ProcessEnv) => runCli(args, { cwd, timeout: 20_000,
    env: { PATH: `${bin}${delimiter}${process.env.PATH}`, ...env } });
  const invoke = async (command: string[], input: unknown, env?: NodeJS.ProcessEnv) => {
    const requestFile = join(bin, "input.json");
    await writeFile(requestFile, JSON.stringify(input));
    return cli([...command, requestFile], env);
  };
  await installHost(bin, origin, target.headSha);
  return { base, adopted, prior, git, cli, invoke, workItem, store, outcomes: family.ports.outcomes, cwd, exec,
    deriveTarget: () => deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId }),
    reportHead: (headSha: string, nextBase?: string) => installHost(bin, origin, headSha, nextBase) };
}

it("keeps the Owner's complete pass decision across a fix commit and a fresh resolve", async () => {
  const fixture = await reviewedErrand();
  const target = { repository, pullRequest, headSha: fixture.prior.target.headSha };
  const request = { schemaVersion: 1, lane: "standard", target, standardReview, completedPasses: 1, attempts: [] };
  await chooseErrandCompletePass(fixture);
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\n");
  await fixture.git("commit", "-am", "Fix the change");
  await fixture.git("push", "origin", "HEAD");
  const headSha = await fixture.git("rev-parse", "HEAD");
  await fixture.reportHead(headSha);
  const resumed = await fixture.invoke(["review", "resolve", "--json"], { ...request, target: { ...target, headSha } });
  expect(JSON.parse(resumed.stdout), resumed.stdout + resumed.stderr).toMatchObject({
    state: "closure-open", closure: { blockers: [
      { kind: "additional-pass-owed", headSha, producerId: fixture.prior.attemptId, decisionKey: expect.any(String) },
    ] },
  });
}, testTimeout);

async function chooseErrandCompletePass(fixture: Awaited<ReturnType<typeof reviewedErrand>>) {
  const target = { repository, pullRequest, headSha: fixture.prior.target.headSha };
  const chosen = await fixture.cli(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha: target.headSha }),
    "--additional-pass", JSON.stringify({
    target, lane: "standard", precedingProducerId: fixture.prior.attemptId, completedPasses: 1, nextPass: 2,
  }), "--json"]);
  expect(chosen.exitCode, chosen.stdout + chosen.stderr).toBe(0);
  expect(JSON.parse(chosen.stdout), chosen.stdout + chosen.stderr).toMatchObject({
    routedObligation: { state: "review-required" },
  });
  const decisions = await createReviewDecisionPort(fixture.store, fixture.workItem).list();
  expect(decisions).toMatchObject({ status: "complete", records: expect.arrayContaining([
    expect.objectContaining({ value: expect.objectContaining({ choice: expect.objectContaining({
      kind: "held-additional-pass", owner: fixture.workItem, repositoryId,
    }) }) }),
  ]) });
}

it("coalesces a fresh additional-pass request at a different head into the same outstanding hold", async () => {
  const fixture = await reviewedErrand();
  await chooseErrandCompletePass(fixture);
  const readHolds = async () => {
    const listed = await createReviewDecisionPort(fixture.store, fixture.workItem).list();
    if (listed.status !== "complete") throw new Error("Expected complete decision history");
    return listed.records.filter(({ value }) => value.choice.kind === "held-additional-pass");
  };
  const recorded = await readHolds();
  await fixture.git("commit", "--allow-empty", "-m", "Move the held change");
  await fixture.git("push", "origin", "HEAD");
  const headSha = await fixture.git("rev-parse", "HEAD");
  await fixture.reportHead(headSha);
  const second = await fixture.cli(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha }),
    "--additional-pass", JSON.stringify({ target: { repository, pullRequest, headSha }, lane: "standard",
      basis: { kind: "producer", producerId: fixture.prior.attemptId }, completedPasses: 1, nextPass: 2 }), "--json"]);
  expect(second.exitCode, second.stdout + second.stderr).toBe(0);
  expect(JSON.parse(second.stdout), second.stdout + second.stderr).toMatchObject({ routedObligation: {
    state: "review-required", action: { coverage: "complete", target: { headSha },
      additionalPassAuthorization: { decisionKey: recorded[0]?.reference.key } },
  } });
  expect(await readHolds()).toEqual(recorded);
}, testTimeout);

it("keeps the hold when a complete result concludes under an unrelated launch", async () => {
  const fixture = await reviewedErrand();
  await chooseErrandCompletePass(fixture);
  const { target, lineage } = fixture.prior;
  const unrelated = ReviewOutcomeSchema.parse(localOutcome({ target, lineage, logicalPass: 2,
    vehicle: { kind: "errand", identity: slug, claimId }, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest }));
  await fixture.outcomes.create(unrelated);
  await seedLocalReviewLaunch(fixture.store, fixture.workItem, unrelated);
  const headSha = target.headSha;
  const result = await fixture.invoke(["review", "resolve", "--json"], { schemaVersion: 1, lane: "standard",
    target: { repository, pullRequest, headSha }, standardReview, completedPasses: 2, attempts: [] });
  expect(JSON.parse(result.stdout), result.stdout + result.stderr).toMatchObject({ state: "closure-open",
    closure: { blockers: [{ kind: "additional-pass-owed", headSha }] } });
}, testTimeout);

it("defers a pull-request-only held pass at push and refuses it at the merge ask and merge", async () => {
  const fixture = await reviewedErrand(true);
  await chooseErrandCompletePass(fixture);
  const { headSha } = fixture.prior.target;
  const target = { repository, pullRequest, headSha };
  const request = { schemaVersion: 1, lane: "standard", target, standardReview, completedPasses: 1, attempts: [] };
  const push = await fixture.invoke(["review", "resolve", "--json"], { ...request, errandAct: "push" });
  expect.soft(JSON.parse(push.stdout), push.stdout + push.stderr).toMatchObject({
    state: "act-ready", nextAction: "push", deferredSources: ["codex-pr"], closure: { blockers: [] },
  });
  const closure = { blockers: [{ kind: "additional-pass-owed", headSha, decisionKey: expect.any(String) }] };
  const ask = await fixture.invoke(["review", "resolve", "--json"], { ...request, errandAct: "merge" });
  expect(JSON.parse(ask.stdout), ask.stdout + ask.stderr).toMatchObject({ state: "closure-open", closure });
  const merge = await fixture.invoke(["errand", "merge", slug, "--json"], await approvedMerge(fixture));
  expect(JSON.parse(merge.stdout), merge.stdout + merge.stderr).toMatchObject({ state: "review-closure-open", closure });
}, testTimeout);

it.each([
  ["defers it past the push where only the hosted source can run", "delegated-agent, codex-pr", { localCodeReaderUnavailable: true },
    { state: "act-ready", nextAction: "push", deferredSources: ["codex-pr"], closure: { blockers: [] } }, "arc review hosted request"],
  ["holds it at the push where the local source can run", "delegated-agent, codex-pr", {},
    { state: "closure-open", closure: { blockers: [{ kind: "additional-pass-owed" }] } }, "arc review local prepare"],
  ["holds it at the push where no source can run", "delegated-agent", { localCodeReaderUnavailable: true },
    { state: "closure-open", closure: { blockers: [{ kind: "additional-pass-owed" }] } }, "Restore a routed reviewer"],
] as const)("classes a held pass by the sources that can run, and %s", async (_outcome, sources, reader, pushed, run) => {
  const fixture = await reviewedErrand(true, "clean", sources);
  await chooseErrandCompletePass(fixture);
  const { headSha } = fixture.prior.target;
  const request = { schemaVersion: 1, lane: "standard", target: { repository, pullRequest, headSha }, standardReview,
    completedPasses: 1, attempts: [], ...reader };
  const push = await fixture.invoke(["review", "resolve", "--json"], { ...request, errandAct: "push" });
  expect.soft(JSON.parse(push.stdout), push.stdout + push.stderr).toMatchObject(pushed);
  const ask = await fixture.invoke(["review", "resolve", "--json"], { ...request, errandAct: "merge" });
  expect(JSON.parse(ask.stdout), ask.stdout + ask.stderr).toMatchObject({ state: "closure-open", closure: { blockers: [
    { kind: "additional-pass-owed", headSha, remedy: expect.stringContaining(run) }] } });
}, testTimeout);

it("releases an Errand's held pass only when the accepted stop names it", async () => {
  const fixture = await reviewedErrand(true);
  await chooseErrandCompletePass(fixture);
  const args = ["errand", "merge", slug, "--json"];
  const approval = await approvedMerge(fixture);
  const held = JSON.parse((await fixture.invoke(args, approval)).stdout).closure?.blockers
    .find((blocker: { kind: string }) => blocker.kind === "additional-pass-owed")?.decisionKey;
  expect(held).toEqual(expect.any(String));
  await acceptReviewStop(fixture.cwd);
  expect(JSON.parse((await fixture.invoke(args, approval)).stdout)).toMatchObject({
    state: "review-closure-open", closure: { blockers: [{ kind: "additional-pass-owed", decisionKey: held }] },
  });
  const command = ["review", "stop", "--json"];
  const offered = await fixture.invoke(command, { schemaVersion: 1, action: "offer",
    terms: { fixes: [], withdrawals: [], heldPass: held } });
  const { payload } = JSON.parse(offered.stdout);
  expect(payload).toMatchObject({ offer: { heldPass: held } });
  const accepted = await fixture.invoke(command, { schemaVersion: 1, action: "accept", offerReference: payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The held complete pass.", reason: "Accept the remaining risk." },
  });
  expect(JSON.parse(accepted.stdout)).toMatchObject({ state: "owner-accepted" });
  expect(JSON.parse((await fixture.invoke(args, approval, { ARC_TEST_CHECK_BUCKET: "pending" })).stdout))
    .toMatchObject({ state: "awaiting-checks", reason: "checks-pending" });
  expect(JSON.parse((await fixture.invoke(args, approval)).stdout)).toMatchObject({ state: "host-refused" });
}, testTimeout);

it("records and replays a complete pass after each accepted stop at the same head and zero count", async () => {
  const fixture = await reviewedErrand(true, "clean", "codex-pr", false);
  const { headSha } = fixture.prior.target;
  const target = { repository, pullRequest, headSha };
  const approve = (decisionKey: unknown) => fixture.cli(["review", "status", "--target",
    JSON.stringify({ repository, headRef: branch, headSha }), "--additional-pass",
    JSON.stringify({ target, lane: "standard", basis: { kind: "accepted-stop", decisionKey }, completedPasses: 0, nextPass: 1 }), "--json"]);
  const holds = async () => {
    const listing = await createReviewDecisionPort(fixture.store, fixture.workItem).list();
    if (listing.status !== "complete") throw new Error("Expected complete decision history");
    return listing.records.filter(({ value }) => value.choice.kind === "held-additional-pass");
  };
  const firstStop = await acceptReviewStop(fixture.cwd);
  const first = await approve(firstStop.reference.key);
  expect(first.exitCode, first.stdout + first.stderr).toBe(0);
  const [hold] = await holds();
  expect(hold?.value.choice).toMatchObject({ generation: 1, completedPasses: 0,
    basis: { kind: "accepted-stop", decisionKey: firstStop.reference.key } });
  const command = ["review", "stop", "--json"];
  const offer = await fixture.invoke(command, { schemaVersion: 1, action: "offer",
    terms: { fixes: [], withdrawals: [], heldPass: hold?.reference.key } });
  const stop = await fixture.invoke(command, { schemaVersion: 1, action: "accept", offerReference: JSON.parse(offer.stdout).payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The held pass.", reason: "Accept the residual risk." } });
  const secondStop = JSON.parse(stop.stdout).payload?.reference.key;
  expect(typeof secondStop).toBe("string");
  const replay = await approve(firstStop.reference.key);
  expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
  expect(await holds()).toHaveLength(1);
  const second = await approve(secondStop);
  expect(second.exitCode, second.stdout + second.stderr).toBe(0);
  expect(await holds()).toMatchObject(expect.arrayContaining([expect.objectContaining({ value: expect.objectContaining({
    choice: expect.objectContaining({ generation: 2, completedPasses: 0, basis: { kind: "accepted-stop", decisionKey: secondStop } }),
  }) })]));
  const merge = await fixture.invoke(["errand", "merge", slug, "--json"], await approvedMerge(fixture));
  expect(JSON.parse(merge.stdout)).toMatchObject({ state: "review-closure-open",
    closure: { blockers: [{ kind: "additional-pass-owed" }] } });
}, testTimeout);

type CarriedErrand = Awaited<ReturnType<typeof reviewedErrand>>;

async function advanceCarriedBase(f: CarriedErrand, base: string) {
  const tip = await f.git("commit-tree", `${base}^{tree}`, "-p", base, "-m", "Advance the base");
  await f.git("push", "origin", `${tip}:main`);
  await f.git("merge", "--no-edit", tip);
  await f.git("push", "origin", "HEAD");
  return tip;
}

async function inspectCarry(f: CarriedErrand, base: string, prior: ReviewOutcome) {
  const headSha = await f.git("rev-parse", "HEAD");
  await f.reportHead(headSha);
  const target = { repository, pullRequest, headSha };
  const status = await f.cli(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha }), "--json"]);
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ currentBaseOid: base, routedObligation: {
    state: "settled", comparison: { kind: "carries" }, detail: expect.stringContaining(prior.target.headSha),
  } });
  const closure = await f.invoke(["review", "resolve", "--json"], {
    schemaVersion: 1, lane: "standard", target, standardReview, completedPasses: 0, attempts: [], errandAct: "merge",
  });
  expect(closure.exitCode, closure.stdout + closure.stderr).toBe(0);
  expect(JSON.parse(closure.stdout)).toMatchObject({ state: "act-ready", closure: {
    blockers: [], creditedLook: { producerId: prior.attemptId, headSha: prior.target.headSha },
  } });
}

it.each(["one base move", "two base moves", "returned head"] as const)("uses the original carried producer after %s", async (history) => {
  const fixture = await reviewedErrand(false, "clean", "codex-pr", history === "returned head");
  let prior = fixture.prior;
  let base = fixture.base;
  if (history === "returned head") {
    await fixture.git("commit", "--allow-empty", "-m", "Advance without changing the landing tree");
    const advanced = await fixture.git("rev-parse", "HEAD");
    const target = await fixture.deriveTarget();
    const lineage = { kind: "head-bound" as const, vehicleKind: "errand", vehicleIdentity: claimId, headSha: advanced };
    const newer = localOutcome({ target, lineage, logicalPass: 2,
      rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest, vehicle: { kind: "errand", identity: slug, claimId } });
    prior = ReviewOutcomeSchema.parse({ ...newer, endedAt: "2026-10-19T14:00:00Z" });
    await fixture.outcomes.create(prior);
    await seedLocalReviewLaunch(fixture.store, fixture.workItem, prior);
    await fixture.git("reset", "--hard", fixture.prior.target.headSha);
  } else {
    prior = ReviewOutcomeSchema.parse({ ...prior, local: { ...prior.local, rubricIdentity: STANDARD_REVIEW_RUBRIC_IDENTITY } });
    await fixture.outcomes.create(prior);
    await seedLocalReviewLaunch(fixture.store, fixture.workItem, prior);
    const launches = await listReviewLaunches(fixture.store, fixture.workItem);
    const outcomes = await fixture.outcomes.list();
    for (let move = 0; move < (history === "two base moves" ? 2 : 1); move++) {
      base = await advanceCarriedBase(fixture, base);
      await inspectCarry(fixture, base, prior);
      expect(await listReviewLaunches(fixture.store, fixture.workItem)).toEqual(launches);
      expect(await fixture.outcomes.list()).toEqual(outcomes);
    }
  }
  const headSha = await fixture.git("rev-parse", "HEAD");
  await fixture.reportHead(headSha);
  const target = { repository, pullRequest, headSha };
  const additionalPassAuthorization = {
    target, lane: "standard", precedingProducerId: prior.attemptId, completedPasses: prior.logicalPass, nextPass: prior.logicalPass + 1,
  };
  const resolved = await fixture.invoke(["review", "resolve", "--json"],
    { schemaVersion: 1, lane: "standard", target, standardReview,
      completedPasses: prior.logicalPass, attempts: [], additionalPassAuthorization });
  expect(JSON.parse(resolved.stdout), resolved.stdout + resolved.stderr).toMatchObject({
    state: "ready", nextAction: "hosted-request", payload: { attemptedSources: [], pass: prior.logicalPass + 1 },
  });
  if (history !== "returned head") {
    const status = await fixture.cli(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha }),
      "--additional-pass", JSON.stringify(additionalPassAuthorization), "--json"]);
    expect(status.exitCode, status.stdout + status.stderr).toBe(0);
    expect(JSON.parse(status.stdout)).toMatchObject({ routedObligation: { state: "review-required", action: {
      additionalPassAuthorization: { completedPasses: prior.logicalPass, nextPass: prior.logicalPass + 1,
        basis: { kind: "producer", producerId: prior.attemptId } },
    } } });
  }
  const sized = await fixture.invoke(["review", "changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha } });
  expect(sized.exitCode, sized.stdout + sized.stderr).toBe(0);
  const requested = await fixture.invoke(["review", "hosted", "request", "--json"],
    { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete", vehicle: { kind: "errand", standardReview },
      additionalPassAuthorization, launch: { schemaVersion: 1, ...launchSizing(JSON.parse(sized.stdout)), purpose: "follow-up", marks: [] } });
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

it("honors checks and host refusal with an accepted Errand stop", async () => {
  const fixture = await reviewedErrand(true);
  await acceptReviewStop(fixture.cwd);
  const request = await approvedMerge(fixture);
  const argv = ["errand", "merge", slug, "--json"];
  const merge = async (bucket: string) => JSON.parse((await fixture.invoke(argv, request, { ARC_TEST_CHECK_BUCKET: bucket })).stdout);
  expect.soft(await merge("pending")).toMatchObject({ state: "awaiting-checks", reason: "checks-pending" });
  expect.soft(await merge("fail")).toMatchObject({ state: "host-rules-unmet", nextAction: "retry", reason: "checks-failed" });
  expect(await merge("pass")).toMatchObject({ state: "host-refused", nextAction: "retry", acceptedRisk: { outcome: "accepted-risk" } });
}, testTimeout);

it.each(["json", "text"] as const)("discloses the accepted risk in an Errand merge in %s", async format => {
  const fixture = await reviewedErrand(true);
  await acceptReviewStop(fixture.cwd);
  const request = await approvedMerge(fixture);
  const argv = ["errand", "merge", slug, ...(format === "json" ? ["--json"] : [])];
  const merged = await fixture.invoke(argv, request, { ARC_TEST_HOST_MERGE: "1" });
  expect(merged.exitCode, merged.stdout + merged.stderr).toBe(0);
  if (format === "json") {
    expect(JSON.parse(merged.stdout)).toMatchObject({ state: "merged", acceptedRisk: {
      outcome: "accepted-risk", reason: "Accept publication risk.", acceptedPassCount: 1,
      laterHostedFindings: "excluded", anotherCompletePass: "available",
    } });
  } else {
    expect(merged.stdout).toMatch(/accepted review risk.*Accept publication risk\./isu);
    expect(merged.stdout).toMatch(/later hosted findings.*outside this review.*another complete pass/isu);
    expect(merged.stdout).not.toMatch(/clean review/iu);
  }
}, testTimeout);

it.each([
  ["lands", true, { state: "merged", nextAction: "complete" }],
  ["reconciles the base", false, { state: "reconcile-base" }],
] as const)("%s when both sides changed one file (a check vouches for it: %s)", async (_outcome, settles, expected) => {
  const fixture = await reviewedErrand(true, "clean", undefined, true, settles);
  await fixture.git("switch", "--detach", fixture.base);
  await writeFile(join(fixture.cwd, "sums.txt"), "alpha\n\nbeta\n\nthree\n");
  await fixture.git("commit", "-am", "Change the shared file on the base");
  await fixture.git("push", "origin", "HEAD:main");
  await fixture.git("switch", branch);
  const result = await fixture.invoke(["errand", "merge", slug, "--json"], await approvedMerge(fixture), { ARC_TEST_HOST_MERGE: "1" });
  expect(JSON.parse(result.stdout), result.stdout + result.stderr).toMatchObject(expected);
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

async function deletionAtFixedHead() {
  const fixture = await reviewedErrand(true, "clean", "delegated-agent");
  const { git, prior } = fixture;
  const { headSha } = prior.target;
  const deletion = await git("commit-tree", `${fixture.base}^{tree}`, "-p", fixture.adopted, "-m", "Remove adopted change");
  await git("push", "origin", `${deletion}:main`);
  await git("fetch", "origin", "main");
  const request = { schemaVersion: 1, errandAct: "merge", lane: "standard", standardReview, completedPasses: 0,
    attempts: [], target: { repository, pullRequest, headSha } };
  const resolve = () => fixture.invoke(["review", "resolve", "--json"], request);
  const prepare = (extra: object = {}) => fixture.invoke(["review", "local", "prepare", "--json"], { ...localPrepareRequest(), ...extra });
  return { ...fixture, headSha, deletion, resolve, prepare };
}

async function prepareOrderedDifference(fixture: Awaited<ReturnType<typeof deletionAtFixedHead>>) {
  const first = await fixture.prepare();
  expect(first.exitCode, first.stdout + first.stderr).toBe(0);
  const offer = JSON.parse(first.stdout);
  const choice = offer.payload.coverageSelectionAction?.choices.find((item: { requestedCoverage: string }) =>
    item.requestedCoverage === "incremental");
  expect(choice, "local prepare must admit the ordered difference on its own").toBeDefined();
  const prepared = await fixture.prepare({ coverageAdmission: choice });
  expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
  const result = JSON.parse(prepared.stdout);
  expect(result).toMatchObject({ state: "ready" });
  return result.payload;
}

it("hands a reader the whole two-tree deletion at an unchanged head", async () => {
  const fixture = await deletionAtFixedHead();
  const refused = await fixture.resolve();
  const { closure } = JSON.parse(refused.stdout);
  expect(closure).toMatchObject({ comparison: { kind: "difference", startingHeadSha: fixture.headSha,
    currentHeadSha: fixture.headSha }, blockers: [{ kind: "code-read-owed",
    remedy: expect.stringContaining("arc review local prepare") }] });
  const { readInput: diff } = (await prepareOrderedDifference(fixture)).reviewerPayload;
  expect(diff).toEqual({ trees: closure.comparison.trees, commits: [fixture.headSha, fixture.headSha], conflictedPaths: [] });
  expect(await fixture.git("diff", "--name-status", ...diff.trees)).toBe("D\tchange.ts");
}, testTimeout);

async function attestOrderedRead(fixture: Awaited<ReturnType<typeof deletionAtFixedHead>>,
  prepared: Awaited<ReturnType<typeof prepareOrderedDifference>>) {
  const { target, reviewerPayload } = prepared;
  const attested = await fixture.invoke(["review", "local", "attest", "--json"], {
    schemaVersion: 1, ...continuation(prepared),
    result: {
      status: "complete", result: "clean", findings: [], applicabilityId: null,
      disclosure: evaluatorDisclosure(), reviewRunId: `read-${prepared.operationId}`,
      targetId: target.targetId, headSha: target.headSha, headTree: target.headTree,
      rubricVersion: reviewerPayload.guidance.rubricVersion, rubricDigest: reviewerPayload.guidance.rubricDigest,
      sourceDigest: reviewerPayload.sourceDigest, guidanceDigest: reviewerPayload.guidanceDigest,
      evaluatorIdentity: prepared.request.evaluatorIdentity,
    },
  });
  expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
  expect(JSON.parse(attested.stdout)).toMatchObject({ state: "attested-current" });
}

it("credits the conclusion of the ordered read and releases the refused act", async () => {
  const fixture = await deletionAtFixedHead();
  expect(JSON.parse((await fixture.resolve()).stdout)).toMatchObject({ state: "closure-open" });
  await attestOrderedRead(fixture, await prepareOrderedDifference(fixture));
  const point = await readLatestReviewStartingPoint({ ...fixture, owner: fixture.workItem, repositoryId });
  expect(point).toEqual({ kind: "read", startingPoint: { diffBaseSha: fixture.adopted, headSha: fixture.headSha } });
  expect(JSON.parse((await fixture.resolve()).stdout)).toMatchObject({
    state: "act-ready", nextAction: "request-approval", closure: { comparison: { kind: "carries" }, blockers: [] },
  });
}, testTimeout);

it("keeps the held complete pass after an ordered fix read and admits the whole pass", async () => {
  const fixture = await deletionAtFixedHead();
  const offer = JSON.parse((await fixture.prepare()).stdout);
  const fixCoverage = offer.payload.coverageSelectionAction.choices.find((item: { requestedCoverage: string }) =>
    item.requestedCoverage === "incremental");
  const target = { repository, pullRequest, headSha: fixture.headSha };
  const choose = await fixture.invoke(["review", "resolve", "--json"], { schemaVersion: 1, lane: "standard", target,
    standardReview: { ...standardReview, retrigger: "incremental" }, completedPasses: 1, attempts: [],
    additionalPassAuthorization: { target, lane: "standard", completedPasses: 1, nextPass: 2,
      basis: { kind: "producer", producerId: fixture.prior.attemptId } },
  });
  expect(JSON.parse(choose.stdout), choose.stdout + choose.stderr).toHaveProperty("state");
  const preparedFix = await fixture.prepare({ coverageAdmission: fixCoverage });
  expect(JSON.parse(preparedFix.stdout), preparedFix.stdout + preparedFix.stderr).toMatchObject({ state: "ready" });
  await attestOrderedRead(fixture, JSON.parse(preparedFix.stdout).payload);
  const pending = JSON.parse((await fixture.resolve()).stdout);
  const key = pending.closure?.blockers.find((blocker: { kind: string }) => blocker.kind === "additional-pass-owed")?.decisionKey;
  expect(typeof key).toBe("string");
  const complete = await fixture.prepare();
  const envelope = JSON.parse(complete.stdout);
  expect(envelope, complete.stdout + complete.stderr).toMatchObject({ state: "ready" });
  expect(envelope.payload.operationId).not.toBe(JSON.parse(preparedFix.stdout).payload.operationId);
  const launch = (await listReviewLaunches(fixture.store, fixture.workItem)).at(-1)?.value;
  expect(launch?.codeRead).toMatchObject({ heldPass: key, logicalPass: 3 });
  await attestOrderedRead(fixture, envelope.payload);
  expect(JSON.parse((await fixture.resolve()).stdout)).toMatchObject({ state: "act-ready", closure: { blockers: [] } });
}, testTimeout);

it("replays the exact reader input before and after attestation when the base advances", async () => {
  const fixture = await deletionAtFixedHead();
  const original = await prepareOrderedDifference(fixture);
  const { readInput } = original.reviewerPayload;
  const base = await fixture.git("commit-tree", readInput.trees[1], "-p", fixture.deletion, "-p", fixture.headSha,
    "-m", "Advance base with the same landing tree");
  await fixture.git("push", "origin", `${base}:main`);
  await fixture.git("fetch", "origin", "main");
  expect(await fixture.git("merge-base", "HEAD", "refs/remotes/origin/main")).toBe(fixture.headSha);
  const replay = await fixture.prepare();
  expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
  expect(JSON.parse(replay.stdout)).toMatchObject({
    state: "ready", payload: { operationId: original.operationId, target: original.target, reviewerPayload: { readInput } },
  });
  await attestOrderedRead(fixture, JSON.parse(replay.stdout).payload);
  const latest = (await listReviewLaunches(fixture.store, fixture.workItem)).at(-1)?.value;
  expect(latest?.codeRead).toMatchObject({ kind: "local", baseTipSha: fixture.deletion });
  const ended = await fixture.prepare({ launchId: latest?.id });
  expect(JSON.parse(ended.stdout), ended.stdout + ended.stderr).toMatchObject({
    state: "review-complete", payload: { operationId: original.operationId, target: original.target, readInput },
  });
}, testTimeout);

it("offers a repair when the Errand comparison has two merge bases and retries after the repair", async () => {
  const fixture = await hostedCheckout("crisscross", 5, "errand", "delegated-agent");
  await seedConcludedLocalRead(fixture);
  const { git, ambiguousTip, headSha } = fixture;
  if (ambiguousTip === undefined) throw new Error("Missing crisscross base tip");
  await git("push", "origin", `${ambiguousTip}:main`);
  const request = { schemaVersion: 1, errandAct: "push", lane: "standard", standardReview, completedPasses: 0,
    attempts: [], target: { ...fixture.action.target, pullRequest: null } };
  const reply = await fixture.resolve(request);
  const refusal = JSON.parse(reply.stdout);
  expect(refusal, reply.stdout + reply.stderr).toMatchObject({
    state: "closure-open",
    closure: { comparison: { kind: "could-not-run", reason: "ambiguous-merge-base",
      recovery: { kind: "repair", remedy: expect.stringContaining(`git merge ${ambiguousTip}`) } },
    blockers: [{ kind: "code-comparison-unavailable" }] },
    continuation: { argv: ["arc", "review", "resolve", "-"], stdin: request },
  });
  const base = await git("commit-tree", `${headSha}^{tree}`, "-p", ambiguousTip, "-p", headSha, "-m", "Reconcile the two histories");
  await git("push", "origin", `${base}:main`);
  expect(JSON.parse((await fixture.resolve(refusal.continuation.stdin)).stdout)).toMatchObject({
    state: "act-ready", closure: { comparison: { kind: "carries" }, blockers: [] },
  });
}, testTimeout);

it("defers a hosted fix read at a push with an open pull request and requires it at the merge ask", async () => {
  const fixture = await reviewedErrand(true);
  const headSha = fixture.prior.target.headSha;
  const deletion = await fixture.git("commit-tree", `${fixture.base}^{tree}`, "-p", fixture.adopted, "-m", "Remove adopted change");
  await fixture.git("push", "origin", `${deletion}:main`);
  await fixture.git("update-ref", "refs/remotes/origin/main", fixture.base);
  const request = { schemaVersion: 1, lane: "standard", standardReview, completedPasses: 0, attempts: [],
    target: { repository, pullRequest, headSha } };

  const privatePush = await fixture.invoke(["review", "resolve", "--json"], { ...request, errandAct: "push",
    target: { ...request.target, pullRequest: null } }, { ARC_TEST_NO_PR: "1" });
  expect(JSON.parse(privatePush.stdout), privatePush.stdout + privatePush.stderr).toMatchObject({
    state: "closure-open", closure: { blockers: [{ kind: "code-read-owed", headSha, laterRead: { kind: "accepted-stop" } }] },
  });

  const push = await fixture.invoke(["review", "resolve", "--json"], { ...request, errandAct: "push" });
  expect(JSON.parse(push.stdout), push.stdout + push.stderr).toMatchObject({
    state: "act-ready", nextAction: "push", errandAct: "push", headSha, baseTipSha: deletion,
    closure: { comparison: { kind: "difference", currentHeadSha: headSha }, blockers: [] },
    deferredSources: ["codex-pr"],
  });
  await fixture.git("update-ref", "refs/remotes/origin/main", fixture.base);
  const merge = await fixture.invoke(["review", "resolve", "--json"], { ...request, errandAct: "merge" });
  expect(JSON.parse(merge.stdout), merge.stdout + merge.stderr).toMatchObject({
    state: "closure-open", errandAct: "merge", headSha, baseTipSha: deletion,
    closure: { comparison: { kind: "difference", currentHeadSha: headSha },
      blockers: [{ kind: "code-read-owed", headSha,
        laterRead: { kind: "hosted", sources: ["codex-pr"], scope: "whole-target", coverage: "complete" } }] },
  });
}, testTimeout);

it.each(["a first review", "the replacement for a cancelled one"])("records %s whose result named no target, once it is prepared again as the refusal says", async which => {
  const fixture = await reviewedErrand(false, "clean", "delegated-agent", false);
  const headSha = fixture.prior.target.headSha;
  const sizing = JSON.parse((await fixture.invoke(["review", "changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: fixture.base, headSha } })).stdout);
  const run = async (command: string, input: object) => JSON.parse((await fixture.invoke(["review", "local", command, "--json"], input)).stdout);
  const { launch, ...request } = { ...localPrepareRequest(), launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] } };
  let started = await run("prepare", { ...request, launch });
  expect(started, JSON.stringify(started)).toMatchObject({ state: "ready" });
  if (which !== "a first review") {
    const cancelled = await run("cancel", { schemaVersion: 1, ...continuation(started.payload) });
    expect(cancelled, JSON.stringify(cancelled)).toMatchObject({ state: "cancelled" });
    const [failed] = await listReviewLaunches(fixture.store, fixture.workItem);
    started = await run("prepare", { ...request, launch, retryOfLaunchId: failed?.value.id });
    expect(started, JSON.stringify(started)).toMatchObject({ state: "ready" });
  }
  const result = { status: "complete", result: "clean", findings: [], applicabilityId: null, disclosure: evaluatorDisclosure(),
    reviewRunId: "started-run", evaluatorIdentity: started.payload.request.evaluatorIdentity };
  const attest = (extra: object) => run("attest", { schemaVersion: 1, ...continuation(started.payload), result: { ...result, ...extra } });
  expect(await attest({})).toMatchObject({ error: { code: "invalid-input",
    message: expect.stringMatching(/arc review local prepare again with the same request, leaving out launch and retryOfLaunchId/u) } });
  const again = await run("prepare", request);
  expect(again, JSON.stringify(again)).toMatchObject({ state: "ready", payload: { operationId: started.payload.operationId } });
  const [first, targetId] = [started, again].map(prepared =>
    /`targetId`[^`]*`(sha256:[0-9a-f]{64})`/u.exec(prepared.payload.reviewerPayload.reviewerInstructions)?.[1]);
  expect(first).toBe(targetId);
  expect(await attest({ targetId })).toMatchObject({ state: "attested-current", payload: { receiptRecorded: true } });
}, testTimeout);

it("keeps a launched local failure blocking the push gate after an accepted stop", async () => {
  const fixture = await reviewedErrand(true, "terminal-failure");
  const headSha = fixture.prior.target.headSha;
  const stop = ["review", "stop", "--json"];
  const offered = await fixture.invoke(stop, { schemaVersion: 1, action: "offer" });
  expect(offered.exitCode, offered.stdout + offered.stderr).toBe(0);
  const accepted = await fixture.invoke(stop, { schemaVersion: 1, action: "accept", offerReference: JSON.parse(offered.stdout).payload.offerReference,
    judgment: { mode: "owner-accepted", reason: "Proceed at this head.", covers: "The first code pass." } });
  expect(accepted.exitCode, accepted.stdout + accepted.stderr).toBe(0);

  await expectFailedPush(fixture, headSha);
}, testTimeout);

it("blocks the push before hosted fallback after an attested local failure", async () => {
  const fixture = await reviewedErrand(true, "terminal-failure", "delegated-agent, codex-pr");
  await expectFailedPush(fixture, fixture.prior.target.headSha);
}, testTimeout);

async function expectFailedPush(fixture: Awaited<ReturnType<typeof reviewedErrand>>, headSha: string) {
  const reply = await fixture.invoke(["review", "resolve", "--json"], {
    schemaVersion: 1, errandAct: "push", lane: "standard", standardReview, completedPasses: 0, attempts: [],
    target: { repository, pullRequest, headSha }, localCodeReaderUnavailable: true,
  });
  expect(JSON.parse(reply.stdout), reply.stdout + reply.stderr).toMatchObject({
    state: "closure-open", closure: { blockers: expect.arrayContaining([
      expect.objectContaining({ kind: "code-read-owed", headSha, remedy: expect.stringContaining("failed local review") }),
    ]) },
  });
}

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

it("distinguishes review owed from an Errand's open look after sources are turned off", async () => {
  const fixture = await hostedCheckout();
  const owed = await fixture.status();
  expect(JSON.parse(owed.stdout), owed.stdout + owed.stderr).toMatchObject({
    routedObligation: { state: "review-required" },
  });
  const requested = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  await writeFile(join(fixture.cwd, ".arc", "system", "arc-config.yml"),
    "branch.base: main\nbranch.protection: full\nreview.standard_sources: []\n");
  const checkOpen = async (kind: string, expected: object) => {
    const status = await fixture.status();
    expect(JSON.parse(status.stdout), status.stdout + status.stderr).toMatchObject(expected);
    for (const errandAct of ["push", "merge"]) {
      const result = await fixture.resolve({
        schemaVersion: 1, errandAct, lane: "standard", standardReview, completedPasses: 0, attempts: [],
        target: fixture.action.target,
      });
      expect(JSON.parse(result.stdout), result.stdout + result.stderr).toMatchObject({
        state: "closure-open", errandAct, closure: { blockers: [{ kind, headSha: fixture.headSha }] },
      });
    }
  };
  await checkOpen("code-read-pending", { state: "review-required", nextAction: "review-hosted-await",
    routedObligation: { scope: "errand", awaitAction: { handle: { provider: "codex-pr", target: { headSha: fixture.headSha } } } } });
  await fixture.deliverReceipt({ finding: true });
  const result = await fixture.awaitReview(requested.action);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  await checkOpen("findings-undisposed", { state: "blocked", nextAction: "stop",
    routedObligation: { scope: "errand", openLook: { kind: "findings-undisposed", headSha: fixture.headSha } } });
}, 120_000);

it("shows no reviewer disclosure at the Errand's merge ask", async () => {
  const fixture = await reviewedErrand(true, "clean", "delegated-agent", false);
  const disclosure = recordedDisclosure({ otherReviews: [{ name: "earlier-review.md", origins: ["found"] }] });
  const line = renderRecordedDisclosureLine(disclosure);
  const reviewed = ReviewOutcomeSchema.parse(localOutcome({ target: fixture.prior.target, disclosure,
    rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest, vehicle: { kind: "errand", identity: slug, claimId },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: fixture.prior.target.headSha } }));
  await fixture.outcomes.create(reviewed);
  await seedLocalReviewLaunch(fixture.store, fixture.workItem, reviewed);
  const { headSha } = reviewed.target;
  const status = await fixture.cli(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha }), "--json"]);
  const ask = await fixture.invoke(["review", "resolve", "--json"], { schemaVersion: 1, lane: "standard", target: { repository, pullRequest, headSha },
    standardReview, completedPasses: 1, attempts: [], errandAct: "merge" });
  expect(JSON.parse(ask.stdout), ask.stdout + ask.stderr).toMatchObject({ state: "act-ready", nextAction: "request-approval",
    closure: { blockers: [], creditedLook: { producerId: reviewed.attemptId } } });
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  if (line === null) throw new Error("Expected the recorded disclosure to render a line");
  for (const printed of [status.stdout, ask.stdout]) {
    expect(printed).not.toContain(line);
    expect(printed).not.toMatch(/"disclosure(?:Line)?"/u);
  }
}, testTimeout);

it.each(["ahead of publication", "ahead with a standing stop", "with review off"] as const)("keeps a held pass visible %s", async route => {
  const withStop = route === "ahead with a standing stop";
  const fixture = await reviewedErrand(true, "clean", "delegated-agent", !withStop);
  if (withStop) {
    const stop = await acceptReviewStop(fixture.cwd);
    const { headSha } = fixture.prior.target;
    const chosen = await fixture.cli(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha }),
      "--additional-pass", JSON.stringify({ target: { repository, pullRequest, headSha }, lane: "standard",
        basis: { kind: "accepted-stop", decisionKey: stop.reference.key }, completedPasses: 0, nextPass: 1 }), "--json"]);
    expect(chosen.exitCode, chosen.stdout + chosen.stderr).toBe(0);
    expect(JSON.parse(chosen.stdout)).toMatchObject({ routedObligation: { state: "review-required" } });
  } else {
    await chooseErrandCompletePass(fixture);
  }
  if (route !== "with review off") {
    await fixture.git("commit", "--allow-empty", "-m", "Advance without changing the reviewed tree");
  } else {
    await writeFile(join(fixture.cwd, ".arc", "system", "arc-config.yml"),
      "branch.base: main\nbranch.protection: full\nreview.standard_sources: []\n");
  }
  const headSha = await fixture.git("rev-parse", "HEAD");
  const status = await fixture.cli(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha }), "--json"]);
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  const result = JSON.parse(status.stdout);
  if (route === "with review off") {
    expect(result).toMatchObject({ state: "blocked", routedObligation: { detail: expect.stringContaining("Restore a routed reviewer") } });
    return;
  }
  expect(result).toMatchObject({ state: "review-required", nextAction: "run-review",
    routedObligation: { detail: expect.stringContaining("additional complete pass") } });
  if (withStop) expect(result.routedObligation).toMatchObject({ acceptedStop: { kind: "holds", risk: { outcome: "accepted-risk" } } });
}, testTimeout);
