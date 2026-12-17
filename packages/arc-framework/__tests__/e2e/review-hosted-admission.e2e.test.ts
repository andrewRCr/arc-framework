import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { LaneAttemptSchema } from "../../src/scripts/review-gate/core/operation-state-schema.js";
import { recordHostedRequestAdmission } from "../../src/scripts/review-gate/lane-progress-hosted-request.js";
import { HostedRequestOwnerIndex } from "../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { createHostedHandleFixture } from "../fixtures/hosted-review.js";
import { recordLaneAttempt } from "../../src/scripts/review-gate/lane-progress.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { createReviewLaunch, listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { reviewLaunchRequestId, reviewOutcomeLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { resolveReviewInvocation } from "../../src/scripts/review-gate/runtime/invocation.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { resolveReviewPolicy } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { withReviewNextPassContext } from "../fixtures/review-next-pass.js";
import { makeGitExec } from "../helpers/integration.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { runCli } from "../helpers/run-cli.js";
import { seedStore } from "../helpers/store/seed-store.js";

const slug = SlugSchema.parse("hosted-admission");
const identity = SlugSchema.parse("review-author");
const branch = `chore/${slug}`;
const claimId = "0123456789abcdef0123456789abcdef";
const repositoryId = "123e4567-e89b-42d3-a456-426614174099";
const repository = "owner/repo";
const pullRequest = 42;
const timestamp = "2026-10-19T12:00:00Z";
const cliTimeout = 20_000;
const testTimeout = 60_000;
const maxPasses = 5;

type History = "base-drops-reviewed-change" | "base-advances-cleanly";

async function hostedCheckout(history?: History) {
  const { sibling: cwd, origin, cleanup } = await setupWorktreeSiblings({ siblingBranch: branch });
  onTestFinished(cleanup);
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const hostUrl = `https://github.com/${repository}.git`;
  await git("config", "arc.identity", identity);
  await git("config", `url.${origin}.insteadOf`, hostUrl);
  await git("remote", "set-url", "origin", hostUrl);
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  await writeFile(join(system, "arc-config.yml"),
    `branch.base: main\nreview.standard_sources: [codex-pr]\nreview.standard_max_passes: ${maxPasses}\n`);
  await mkdir(join(cwd, ".arc", "user"), { recursive: true });
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  const { mergeBase, baseTipSha, headSha, readTarget, olderTarget } = await prepareHistory(cwd, exec, git, history);
  const record = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", purpose: "errand", state: "open", slug, branch, claimId, owner: identity,
    origin: "description", originEntry: null, intent: "Prepare the change",
    savedHead: null, changeRequest: null, createdAt: timestamp, updatedAt: timestamp,
  });
  await writeWorktreeMarker(cwd, { spawnedByArc: true, createdFor: { kind: "errand", slug, claimId },
    spawningIdentity: identity, createdAt: timestamp, provisioning: "ready" });
  const [, errand] = await seedStore(cwd, identity, [
    projectIdentityRecord(repositoryId),
    { reference: recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })),
      content: serializeTransientIdentityRecord(record), placement: { kind: "active" },
      links: { branches: [{ repository: repositoryId, ref: branch, linkedAs: "created", excluded: [] }] } },
  ]);
  const target = { repository, pullRequest, headSha };
  const policy = resolveReviewPolicy(withReviewNextPassContext({
    schemaVersion: 1, target, lane: "standard", sources: ["codex-pr"], completedPasses: 0,
    maxPasses, attempts: [], errandVehicle: true, invocation: { mode: "force", sourceId: "codex-pr" },
    standardReview: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest },
  }));
  if (policy.state !== "ready" || policy.nextAction !== "hosted-request" || policy.action === undefined) throw new Error(JSON.stringify(policy));
  const { action } = policy;
  const bin = await mkdtemp(join(tmpdir(), "arc-hosted-admission-gh-"));
  onTestFinished(() => rm(bin, { recursive: true, force: true }));
  await writeHostedBoundary(bin, headSha, baseTipSha);
  if (errand === undefined) throw new Error("Missing Errand owner");
  const invoke = async (command: string[], input: unknown) => {
    const requestFile = join(bin, "request.json");
    await writeFile(requestFile, JSON.stringify(input));
    return runCli(["review", ...command, requestFile], {
      cwd, timeout: cliTimeout, env: { PATH: `${bin}${delimiter}${process.env.PATH}` },
    });
  };
  const workItem = errand.reference.owner;
  const { store, family, publisher } = createReviewCompositionContext({ ...resolveReviewInvocation({ cwd, exec }), cwd, exec, workItem });
  if (family.mode !== "stored") throw new Error("Expected stored Errand review facts");
  const { inFlight, outcomes } = family.ports;
  return {
    mergeBase, baseTipSha, headSha, readTarget, olderTarget, workItem, store, outcomes, inFlight, publisher, action,
    claims: () => inFlight.readReviewPassClaims(),
    unavailableBase: () => git("update-ref", "-d", "refs/remotes/origin/main"),
    retarget: () => writeHostedBoundary(bin, headSha, baseTipSha, "other-base"),
    dispatches: () => readFile(join(bin, "dispatched"), "utf8").catch(() => ""),
    request: (extra = {}) => invoke(["hosted", "request"], { ...action, ...extra }),
    launches: () => listReviewLaunches(store, errand.reference.owner),
    launchInput: async () => {
      const sized = await invoke(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
        target: { kind: "change-set", baseRef: "main", diffBaseSha: mergeBase, headSha } });
      expect(sized.exitCode, sized.stdout + sized.stderr).toBe(0);
      return { schemaVersion: 1, sizing: JSON.parse(sized.stdout), purpose: "follow-up", marks: [] };
    },
  };
}

async function prepareHistory(cwd: string, exec: ReturnType<typeof makeGitExec>,
  git: (...args: string[]) => Promise<string>, history: History | undefined) {
  const initialBase = await git("rev-parse", "HEAD");
  await git("push", "origin", "HEAD:main");
  let olderTarget;
  if (history === "base-advances-cleanly") {
    await writeFile(join(cwd, "older.ts"), "export const older = true;\n");
    await git("add", "older.ts");
    await git("commit", "-m", "Prepare an earlier change");
    olderTarget = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId });
  }
  await writeFile(join(cwd, "change.ts"), "export const value = true;\n");
  await git("add", "change.ts");
  await git("commit", "-m", "Prepare the change");
  const readTarget = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId });
  if (history !== undefined) {
    const baseParent = history === "base-drops-reviewed-change" ? readTarget.headSha : initialBase;
    const tip = await git("commit-tree", `${initialBase}^{tree}`, "-p", baseParent, "-m", "Advance base after the local read");
    await git("push", "origin", `${tip}:main`);
    await writeFile(join(cwd, "follow-up.ts"), "export const followUp = true;\n");
    await git("add", "follow-up.ts");
    await git("commit", "-m", "Follow up after the local review");
  }
  await git("push", "origin", branch);
  await git("fetch", "origin", "main");
  const baseTipSha = await git("rev-parse", "refs/remotes/origin/main");
  const mergeBase = await git("merge-base", "HEAD", baseTipSha);
  const headSha = await git("rev-parse", "HEAD");
  return { mergeBase, baseTipSha, headSha, readTarget, olderTarget };
}

async function writeHostedBoundary(bin: string, headSha: string, baseSha: string, baseRef = "main") {
  const endpoint = `repos/${repository}/pulls/${pullRequest}`;
  const issue = `repos/${repository}/issues/${pullRequest}/comments`;
  const candidate = { number: pullRequest, url: `https://github.com/${repository}/pull/${pullRequest}`, state: "OPEN",
    baseRefName: baseRef, headRefName: branch, headRefOid: headSha };
  const pull = { number: pullRequest, state: "open", merged: false, draft: false,
    head: { ref: branch, sha: headSha, repo: { full_name: repository } },
    base: { ref: baseRef, sha: baseSha, repo: { full_name: repository } } };
  const comment = { node_id: "request-comment", html_url: `${candidate.url}#issuecomment-123`, body: "@codex review",
    user: { id: 123 }, created_at: timestamp, updated_at: timestamp };
  await writeFile(join(bin, "gh"), `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === "pr" && args[1] === "list") console.log(${JSON.stringify(JSON.stringify([candidate]))});
else if (args[0] === "api" && args[1] === "user") console.log('{"id":123}');
else if (args[0] === "api" && args[1] === ${JSON.stringify(endpoint)}) console.log(${JSON.stringify(JSON.stringify(pull))});
else if (args[0] === "api" && args[1] === ${JSON.stringify(issue)} && args.includes("POST")) {
  require("node:fs").appendFileSync(${JSON.stringify(join(bin, "dispatched"))}, "request");
  console.log(${JSON.stringify(JSON.stringify(comment))});
}
else { console.error("Unexpected gh arguments:", ...args); process.exitCode = 1; }
`, { mode: 0o755 });
}

it("admits the merge base of the observed remote tip instead of the local base branch", async () => {
  const fixture = await hostedCheckout();
  const result = await fixture.request();
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    state: "requested", handle: { admission: { reviewTarget: { diffBaseSha: fixture.mergeBase } } },
  });
}, testTimeout);

it("records the admitted observation under the hosted request ID in its launch", async () => {
  const fixture = await hostedCheckout();
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  const { handle: { admission } } = JSON.parse(result.stdout);
  const launches = await fixture.launches();
  expect(launches.map(({ value }) => value.codeRead)).toEqual([{
    kind: "hosted", logicalPass: 1, retryGeneration: 0,
    requestId: reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId,
      logicalPass: 1, retryGeneration: 0 }),
    admission: { headSha: fixture.headSha, admittedBase: "main", earlierStartingPoint: null,
      observation: { baseTipSha: fixture.mergeBase, mergeBaseSha: fixture.mergeBase, pullRequestBase: "main" } },
  }]);
}, testTimeout);

async function seedConcludedLocalRead(fixture: Awaited<ReturnType<typeof hostedCheckout>>, options: {
  target?: typeof fixture.readTarget; logicalPass?: number; recordedAt?: string; unlaunched?: boolean;
} = {}) {
  const { workItem, store, outcomes } = fixture;
  const target = options.target ?? fixture.readTarget;
  const outcome = ReviewOutcomeSchema.parse(localOutcome({
    target, logicalPass: options.logicalPass, vehicle: { kind: "errand", identity: slug, claimId },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: target.headSha },
  }));
  await outcomes.create(outcome);
  if (options.unlaunched === true) return;
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) throw new Error("Missing local request ID");
  await createReviewLaunch(store, workItem, { schemaVersion: 1, id: randomUUID(), repositoryId,
    recordedAt: options.recordedAt ?? timestamp, binding: { kind: "errand", headSha: target.headSha },
    codeRead: { kind: "local", logicalPass: outcome.logicalPass, retryGeneration: outcome.retryGeneration,
      baseTipSha: target.diffBaseSha, requestId },
  }, []);
}

it("refuses when base removed earlier reviewed coverage without spending a pass", async () => {
  const fixture = await hostedCheckout("base-drops-reviewed-change");
  await seedConcludedLocalRead(fixture);
  const [launches, claims] = await Promise.all([fixture.launches(), fixture.claims()]);
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(1);
  expect(JSON.parse(result.stdout)).toMatchObject({
    reason: "earlier-coverage-changed",
    exits: [{ kind: "local-read" }, { kind: "accepted-stop" }],
  });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.launches()).toEqual(launches);
  expect(await fixture.claims()).toEqual(claims);
}, testTimeout);

it("names the pending local operation and how it can end", async () => {
  const fixture = await hostedCheckout();
  const running = ReviewOutcomeSchema.parse(localOutcome({
    target: fixture.readTarget, vehicle: { kind: "errand", identity: slug, claimId },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: fixture.headSha },
  }));
  const local = LaneAttemptSchema.shape.local.unwrap().strip().parse(running.local);
  await recordLaneAttempt(fixture.inFlight, {
    repositoryId, lane: "standard", lineage: running.lineage, logicalPass: running.logicalPass,
    attemptId: running.attemptId, headSha: running.target.headSha, changeRequestId: null, sourceId: running.source.sourceId,
    local: { ...local, effectiveCoverage: null }, outcome: "pending", consumedPass: false, now: timestamp,
  });
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(1);
  expect(JSON.parse(result.stdout)).toMatchObject({
    reason: "local-review-pending", operationId: local.operationId, requestId: local.requestId,
    exits: [{ kind: "attest" }, { kind: "cancel" }],
    error: { message: expect.stringContaining(local.operationId) },
  });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.launches()).toEqual([]);
}, testTimeout);

async function seedReservedHostedLaunch(fixture: Awaited<ReturnType<typeof hostedCheckout>>, pending: boolean) {
  const { action, baseTipSha, headSha, inFlight, mergeBase, publisher, readTarget, store, workItem } = fixture;
  const standardReview = action.vehicle?.kind === "errand" ? action.vehicle.standardReview : undefined;
  if (standardReview === undefined) throw new Error("Expected the Errand policy action");
  const { admission } = createHostedHandleFixture({ repositoryId, reviewTarget: readTarget, provider: action.provider,
    target: action.target, actorIdentity: "123", standardReview,
    vehicle: { kind: "errand", key: slug, claimId, branch, sources: [action.provider], standardReview } });
  const index = new HostedRequestOwnerIndex(publisher);
  expect(await index.reserve({ repositoryId, workItem, request: action, lineage: admission.lineage, logicalPass: 1,
    completedPassesAtAdmission: 0, oldAdmissionAbsent: async () => true, oldPassCompleted: async () => false }))
    .toBe("reserved");
  const launchId = randomUUID();
  const requestId = reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId,
    logicalPass: 1, retryGeneration: 0 });
  await createReviewLaunch(store, workItem, { schemaVersion: 1, id: launchId, repositoryId,
    recordedAt: timestamp, binding: { kind: "errand", headSha },
    codeRead: { kind: "hosted", logicalPass: 1, retryGeneration: 0, requestId,
      admission: { headSha, admittedBase: "main", earlierStartingPoint: null,
        observation: { baseTipSha, mergeBaseSha: mergeBase, pullRequestBase: "main" } } },
  }, []);
  if (pending) {
    await expect(recordHostedRequestAdmission(inFlight, {
      request: action, repositoryId, lineage: admission.lineage, reviewTarget: readTarget, requirement: admission.requirement,
      progressVehicle: admission.vehicle, actorIdentity: admission.actorIdentity, authorizeCapacity: async () => {}, now: timestamp,
    })).resolves.toMatchObject({ state: "admitted", admission });
  }
  return { launchId, admission };
}

it.each([true, false])("resumes the exact reserved launch with pending state=%s", async pending => {
  const fixture = await hostedCheckout();
  const { launchId, admission } = await seedReservedHostedLaunch(fixture, pending);
  const before = await fixture.launches();
  const result = await fixture.request({ launchId });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ state: "requested", handle: { admission } });
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.launches()).toEqual(before);
}, testTimeout);

it("binds the standing local pair and keeps the base tip distinct from the merge base", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly");
  const { olderTarget } = fixture;
  if (olderTarget === undefined) throw new Error("Missing earlier local target");
  await seedConcludedLocalRead(fixture, { logicalPass: 2, recordedAt: "2026-10-19T12:02:00Z" });
  await seedConcludedLocalRead(fixture, { target: olderTarget, logicalPass: 1, recordedAt: "2026-10-19T12:01:00Z" });
  await seedConcludedLocalRead(fixture, { target: olderTarget, logicalPass: 3, unlaunched: true });
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(fixture.baseTipSha).not.toBe(fixture.mergeBase);
  const latest = (await fixture.launches()).at(-1);
  expect(latest?.value.codeRead).toMatchObject({
    kind: "hosted", logicalPass: 4, retryGeneration: 0,
    admission: { earlierStartingPoint: {
      diffBaseSha: fixture.readTarget.diffBaseSha, headSha: fixture.readTarget.headSha,
    }, observation: { baseTipSha: fixture.baseTipSha, mergeBaseSha: fixture.mergeBase, pullRequestBase: "main" } },
  });
}, testTimeout);

it.each([
  { change: "unavailableBase", reason: "observation-unavailable", exit: { kind: "retry" } },
  { change: "retarget", reason: "base-mismatch", exit: { kind: "restore-admitted-base", base: "main" } },
] as const)("returns the typed $reason exit before reserving a pass", async ({ change, reason, exit }) => {
  const fixture = await hostedCheckout();
  const launch = await fixture.launchInput();
  await fixture[change]();
  const result = await fixture.request({ launch });
  expect(result.exitCode, result.stdout + result.stderr).toBe(1);
  expect(JSON.parse(result.stdout)).toMatchObject({ reason, exits: [exit] });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.launches()).toEqual([]);
  expect(await fixture.claims()).toEqual([]);
}, testTimeout);
