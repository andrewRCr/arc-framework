import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { canonicalize, SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { HostedRequestActionSchema } from "../../src/scripts/review-gate/hosted/request.js";
import { createReviewRequirement } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { HostedRequestOwnerIndex } from "../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { seedLocalReviewLaunch } from "./store/review-launch.js";
import { recordOlderHostedAdmission } from "./store/hosted-admission.js";
import { singletonPublicationLineage } from "../../src/scripts/review-gate/runtime/singleton-publication.js";
import { createRepositoryReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { githubBranchWithoutClassicRules } from "./github-branch-rules.js";
import { createReviewLaunch, listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { recordLocalResultConfirmation } from "../../src/lib/store/kinds/review/launch/local-confirmation.js";
import { reviewOutcomeLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { resolveReviewInvocation } from "../../src/scripts/review-gate/runtime/invocation.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { resolveReviewPolicy } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { createSingletonStandardReviewReservation } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { SingletonPublicationBoundarySchema } from "../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { deriveReviewReadinessBinding } from "../../src/lib/store/kinds/review/integration-boundary/readiness.js";
import { withReviewNextPassContext } from "../fixtures/review-next-pass.js";
import { makeGitExec } from "./integration.js";
import { setupWorktreeSiblings } from "./multi-clone.js";
import { runCli, type RunCliResult } from "./run-cli.js";
import { makeMetaFixture } from "./meta-fixture.js";
import { seedStore } from "./store/seed-store.js";
import { launchSizing, localPrepareRequest } from "./review-protocol.js";
import { watchCandidate } from "./review-closure-e2e.js";
import { HostedRequestCommandResultSchema } from "../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { withResultJson } from "./review-result-reading.js";

export const slug = SlugSchema.parse("hosted-admission");
export const identity = SlugSchema.parse("review-author");
export const branch = `chore/${slug}`;
export const claimId = "0123456789abcdef0123456789abcdef";
export const repositoryId = "123e4567-e89b-42d3-a456-426614174099";
export const repository = "owner/repo";
export const pullRequest = 42;
export const timestamp = "2026-10-19T12:00:00Z";
// review commands that take about a second on Linux take around twenty on Windows
export const cliTimeout = process.platform === "win32" ? 120_000 : 20_000;
export const testTimeout = 120_000;
export const maxPasses = 5;

export type History = "base-drops-reviewed-change" | "base-advances-cleanly" | "crisscross" | "binary-conflict";
export type HostedWriteInterruption = "before-reservation" | "reservation" | "pending" | "admission" | "provider" | "outcome";
export const interruptedExit = 79;

export interface ReceiptChanges {
  nextTip?: string | null;
  baseAfterReceipt?: string;
  headAfterReceipt?: string;
  finding?: boolean;
  secondFinding?: boolean;
  rejectRequest?: boolean;
  requestTime?: string;
  receiptTime?: string;
  findingHead?: string;
  withoutClean?: boolean;
  ambiguousRequest?: boolean;
}

function hostedCommands(cwd: string, bin: string) {
  let guard: Awaited<ReturnType<typeof watchCandidate>> | undefined;
  const run = async (args: string[], env?: NodeJS.ProcessEnv) => {
    const result = await runCli(args, {
      cwd, timeout: cliTimeout, env: { PATH: `${bin}${delimiter}${process.env.PATH}`, ...env, ...guard?.env },
    });
    return guard ? guard.check(args, result) : result;
  };
  const cli = (args: string[], env?: NodeJS.ProcessEnv) => run(["review", ...withResultJson(args)], env);
  const invoke = async (command: string[], input: unknown, interruption?: HostedWriteInterruption) => {
    const requestFile = join(bin, "request.json");
    await writeFile(requestFile, JSON.stringify(input));
    return cli([...command, requestFile], interruption === undefined ? undefined : await interruptHostedWrite(bin, interruption));
  };
  return { run, cli, invoke, watchCandidate: async () => { guard = await watchCandidate(bin); } };
}

export async function hostedCheckout(history?: History, ceiling = maxPasses, vehicle: "errand" | "awaiting-errand" | "singleton" = "errand",
  sources = "codex-pr", fileThreshold?: number, singletonStartsLocal = false, singletonIntegrating = false) {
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
    `branch.base: main\nbranch.protection: full\nreview.standard_sources: [${sources}]\nreview.standard_max_passes: ${ceiling}\n`
    + (fileThreshold === undefined ? "" : `changeset.advisory_threshold_lines: 0\nchangeset.advisory_threshold_files: ${fileThreshold}\n`));
  await mkdir(join(cwd, ".arc", "user"), { recursive: true });
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  const { mergeBase, baseTipSha, headSha, readTarget, olderTarget, ambiguousTip } = await prepareHistory(cwd, exec, git, history);
  const workItem = vehicle === "singleton" ? await seedHostedSingleton(cwd, headSha, singletonStartsLocal, singletonIntegrating)
    : await seedHostedErrand(cwd, vehicle === "awaiting-errand" ? headSha : undefined);
  const target = { repository, pullRequest, headSha };
  const policy = resolveReviewPolicy(withReviewNextPassContext({
    schemaVersion: 1, target, lane: "standard", sources: ["codex-pr"], completedPasses: 0,
    maxPasses: ceiling, attempts: [], ...(vehicle === "singleton" ? {} : { errandVehicle: true }),
    invocation: { mode: "force", sourceId: "codex-pr" },
    standardReview: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest },
  }));
  if (policy.state !== "ready" || policy.nextAction !== "hosted-request") throw new Error(JSON.stringify(policy));
  const action = vehicle === "singleton"
    ? HostedRequestActionSchema.parse({ schemaVersion: 1, target, provider: "codex-pr", coverage: "complete" })
    : HostedRequestActionSchema.parse(policy.action);
  const bin = await mkdtemp(join(tmpdir(), "arc-hosted-admission-gh-"));
  onTestFinished(() => rm(bin, { recursive: true, force: true }));
  await writeHostedBoundary(bin, headSha, baseTipSha);
  const { run, cli, invoke, watchCandidate: watch } = hostedCommands(cwd, bin);
  const { store, family, publisher } = createReviewCompositionContext({ ...resolveReviewInvocation({ cwd, exec }), cwd, exec, workItem });
  if (family.mode !== "stored") throw new Error("Expected stored Errand review facts");
  const { inFlight, outcomes } = family.ports;
  return {
    mergeBase, baseTipSha, headSha, readTarget, olderTarget, workItem, store, outcomes, inFlight, publisher, action,
    resultReader: createRepositoryReviewResultReader(publisher, { store, workItem }), dispositions: family.ports.dispositions,
    claims: () => inFlight.readReviewPassClaims(),
    unavailableBase: () => git("update-ref", "-d", "refs/remotes/origin/main"),
    unavailableRemoteBase: () => git("--git-dir", origin, "update-ref", "-d", "refs/heads/main"),
    advanceBase: async () => {
      const next = await git("commit-tree", `${baseTipSha}^{tree}`, "-p", baseTipSha, "-m", "Advance the base");
      await git("push", "origin", `${next}:main`);
      await git("fetch", "origin", "main");
      return next;
    },
    retarget: () => writeHostedBoundary(bin, headSha, baseTipSha, "other-base"),
    retargetToMain: () => writeHostedBoundary(bin, headSha, baseTipSha),
    reportHead: (head: string, base = baseTipSha) => writeHostedBoundary(bin, head, base),
    rejectRequest: () => writeHostedBoundary(bin, headSha, baseTipSha, "main", { cwd, rejectRequest: true }),
    dispatches: () => readFile(join(bin, "dispatched"), "utf8").catch(() => ""),
    review: invoke,
    requestHosted: (input: unknown) => invoke(["hosted", "request"], input),
    awaitReview: (input: unknown, interruption?: HostedWriteInterruption) => invoke(["hosted", "await"], input, interruption),
    respond: (input: unknown) => invoke(["respond"], input),
    reduceLocal: (input: unknown) => invoke(["reduce"], input),
    resolve: (input: unknown) => invoke(["resolve"], input),
    stop: (input: unknown) => invoke(["stop"], input),
    sizeReview: (input: unknown) => invoke(["changeset", "resolve"], input),
    recordAdversarial: (input: unknown) => invoke(["adversarial", "record"], input),
    prepareLocal: (extra = {}) => invoke(["local", "prepare"], { ...localPrepareRequest(), ...extra }),
    resumeLocal: (input: unknown) => invoke(["local", "resume"], input),
    attestLocal: (input: unknown) => invoke(["local", "attest"], input),
    cancelLocal: (input: unknown) => invoke(["local", "cancel"], input),
    completeOnBase: async (baseAfterReceipt = "main") => {
      const nextTip = await git("commit-tree", `${baseTipSha}^{tree}`, "-p", baseTipSha, "-m", "Advance base during the review");
      await writeHostedBoundary(bin, headSha, baseTipSha, "main", { cwd, nextTip, baseAfterReceipt });
      return nextTip;
    },
    deliverReceipt: (changes: ReceiptChanges, head = headSha, base = baseTipSha) =>
      writeHostedBoundary(bin, head, base, "main", { cwd, ...changes }),
    receiptReads: () => readFile(join(bin, "receipt-seen"), "utf8").catch(() => ""),
    git, cwd, origin, exec, ambiguousTip, run, bin,
    watchCandidate: watch,
    errandMerge: async (input: unknown, env?: NodeJS.ProcessEnv) => {
      const requestFile = join(bin, "errand-merge.json");
      await writeFile(requestFile, JSON.stringify(input));
      return run(["errand", "merge", slug, requestFile, "--json"], env);
    },
    request: (extra = {}, interruption?: HostedWriteInterruption) => invoke(["hosted", "request"], { ...action, ...extra }, interruption),
    status: (...flags: string[]) => cli(["status", "--target", JSON.stringify({ repository, headRef: branch, headSha }), ...flags]),
    statusAt: (head: string, repo = repository) => cli(["status", "--target", JSON.stringify({ repository: repo, headRef: branch, headSha: head })]),
    launchedProgress: () => inFlight.nativeFacts?.readLaunchedPassProgress?.(),
    launches: () => listReviewLaunches(store, workItem),
    launchInput: async (head = headSha) => {
      const sized = await invoke(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
        target: { kind: "change-set", baseRef: "main", diffBaseSha: mergeBase, headSha: head } });
      expect(sized.exitCode, sized.stdout + sized.stderr).toBe(0);
      return { schemaVersion: 1, ...launchSizing(JSON.parse(sized.stdout)), purpose: "follow-up", marks: vehicle !== "singleton" ? []
        : [{ locus: "Success Criteria > 1", state: "[x]", evidence: "source:change.ts", deviation: null }] };
    },
  };
}

/** resume an older admission with the fixture's normal hosted request */
export async function requestFromOlderAdmission(fixture: Awaited<ReturnType<typeof hostedCheckout>>): Promise<RunCliResult> {
  const { action: request, workItem, readTarget, inFlight, publisher } = fixture;
  const progressVehicle = request.vehicle?.kind === "errand"
    ? { ...request.vehicle, key: slug, claimId, branch, sources: [request.provider] } : undefined;
  if (workItem.type !== "work-item" || workItem.uid === undefined) throw new Error("Expected an owned hosted admission");
  const lineage = progressVehicle === undefined
    ? singletonPublicationLineage(workItem.uid, readTarget.headSha)
    : { kind: "head-bound" as const, vehicleKind: "errand" as const, vehicleIdentity: claimId, headSha: readTarget.headSha };
  const requirement = createReviewRequirement({
    target: readTarget,
    projection: progressVehicle?.standardReview ?? { obligation: "required", reasons: ["sensitive-change-set"], count: 1,
      retrigger: "full-final", rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version,
      rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest },
    acceptableSources: [{ sourceKind: "hosted", qualifier: request.provider }],
    initialAdmission: "automatic",
  });
  if (requirement === null) throw new Error("Expected hosted review terms");
  const index = new HostedRequestOwnerIndex(publisher);
  await recordOlderHostedAdmission(inFlight, index, workItem, {
    repositoryId, lineage, request, progressVehicle, reviewTarget: readTarget, requirement, actorIdentity: "123", now: timestamp,
  });
  return fixture.request();
}

export async function interruptHostedWrite(bin: string, interruption: HostedWriteInterruption): Promise<NodeJS.ProcessEnv> {
  const preload = join(bin, "interrupt-hosted-write.cjs");
  await writeFile(preload, `
const fs = require("node:fs/promises");
const path = require("node:path");
const rename = fs.rename;
const stage = process.env.ARC_TEST_HOSTED_WRITE;
fs.rename = async (source, destination) => {
  if (!destination.split(path.sep).includes("review-gate") || !destination.endsWith(".json")) {
    return rename(source, destination);
  }
  const record = JSON.parse(await fs.readFile(source, "utf8"));
  const index = record.semanticsVersion === "hosted-request-owner-index/v1";
  const attempts = record.semanticsVersion === "review-in-flight/v1" ? record.state.attempts : undefined;
  if (stage === "before-reservation" && index && record.phase === "reserved"
    || stage === "provider" && attempts?.some(attempt => attempt.hosted?.handle)
    || stage === "outcome" && attempts?.length === 0) process.exit(${interruptedExit});
  await rename(source, destination);
  if (stage === "reservation" && index && record.phase === "reserved"
    || stage === "admission" && index && record.phase === "admitted"
    || stage === "pending" && attempts?.some(attempt => attempt.hosted && !attempt.hosted.handle)) process.exit(${interruptedExit});
};
require("node:module").syncBuiltinESMExports();
`);
  return { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${JSON.stringify(preload)}`,
    ARC_TEST_HOSTED_WRITE: interruption };
}

export async function seedHostedErrand(cwd: string, retainedHead?: string) {
  const record = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", purpose: "errand", slug, branch, claimId, owner: identity,
    origin: "description", originEntry: null, intent: "Prepare the change",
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

/** seed the published singleton; an integrating one is past implementation, with its Completion Notes composed */
export async function seedHostedSingleton(cwd: string, headSha: string, startsLocal = false, integrating = false) {
  const meta = makeMetaFixture(slug, { owner: identity, branch: null, workClass: "Light",
    design: [`spec-${slug}.md`], taskList: `tasks-${slug}.md`, ...(integrating ? { state: "Integrating" } : {}) });
  const [record] = await seedStore(cwd, identity, [{
    reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })),
    content: integrating ? `${meta}\n## Completion Notes\n\nDelivered the change as planned.\n` : meta,
    placement: { kind: "active" },
    links: { branches: [{ repository: repositoryId, ref: branch, linkedAs: "adopted", excluded: [] }] },
  }, projectIdentityRecord(repositoryId)]);
  if (record === undefined) throw new Error("Missing singleton owner");
  const { owner } = record.reference;
  await writeWorktreeMarker(cwd, { spawnedByArc: true, createdFor: { kind: "work-unit", name: slug,
    ...(owner.type === "work-item" && owner.uid !== undefined ? { uid: owner.uid } : {}) },
    spawningIdentity: identity, createdAt: timestamp });
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const readiness = deriveReviewReadinessBinding({ singletonFacts: [], inFlight: [],
    subjectOwner: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid } });
  if (readiness.status !== "complete") throw new Error(readiness.condition);
  const reservation = createSingletonStandardReviewReservation({ ownerUid: owner.uid,
    sourceId: "codex-pr", sources: ["codex-pr"], repository, headSha,
    obligation: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest } });
  await seedStore(cwd, identity, [
    { reference: recordReferences["work-item/spec"](owner), content: "# Design\n" },
    { reference: recordReferences["work-item/task-list"](owner), content: `# Task List

- **Design:** spec-${slug}.md

## Success Criteria

- [x] The change declares a default.

## **Phase 1:** Verification

### \`[x]\` **1.1 Verification complete**
` },
    { reference: recordReferences["review/integration-boundary"](owner), content: canonicalize(SingletonPublicationBoundarySchema.parse({
      schemaVersion: 3, mode: "integration-boundary", workUnit: slug, ownerUid: owner.uid, headSha,
      locus: "publication-claimed", readinessBinding: readiness.digest, reservation: startsLocal ? null : reservation,
      nextAction: { kind: "continue-publication", command: `git push origin ${branch}`, interactionText: "Continue publication." },
    })) },
  ]);
  return owner;
}

export async function prepareHistory(cwd: string, exec: ReturnType<typeof makeGitExec>,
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
  await writeFile(join(cwd, "change.ts"), history === "binary-conflict" ? "change\0" : "export const value = true;\n");
  await git("add", "change.ts");
  await git("commit", "-m", "Prepare the change");
  const readTarget = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId });
  const ambiguousTip = history === "crisscross" ? await createCrisscross(git, initialBase, readTarget.headSha) : undefined;
  if (history === "base-advances-cleanly" || history === "base-drops-reviewed-change") {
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
  return { mergeBase, baseTipSha, headSha, readTarget, olderTarget, ambiguousTip };
}

export async function createCrisscross(git: (...args: string[]) => Promise<string>, base: string, change: string) {
  const other = await git("commit-tree", `${base}^{tree}`, "-p", base, "-m", "Fork base");
  const reviewed = await git("commit-tree", `${change}^{tree}`, "-p", change, "-p", other, "-m", "Merge into change");
  const tip = await git("commit-tree", `${change}^{tree}`, "-p", other, "-p", change, "-m", "Merge into base");
  await git("reset", "--hard", reviewed);
  return tip;
}

export async function writeHostedBoundary(bin: string, headSha: string, baseSha: string, baseRef = "main",
  completion?: ReceiptChanges & { cwd: string }, headRef = branch) {
  const endpoint = `repos/${repository}/pulls/${pullRequest}`;
  const issue = `repos/${repository}/issues/${pullRequest}/comments`;
  const candidate = { number: pullRequest, url: `https://github.com/${repository}/pull/${pullRequest}`, state: "OPEN",
    baseRefName: baseRef, headRefName: headRef, headRefOid: headSha };
  const pull = { number: pullRequest, state: "open", merged: false, draft: false,
    head: { ref: headRef, sha: headSha, repo: { full_name: repository } },
    base: { ref: baseRef, sha: baseSha, repo: { full_name: repository } },
    merge_commit_sha: "a".repeat(40), mergeable: true, mergeable_state: "clean", rebaseable: true };
  const requestTime = completion?.requestTime ?? timestamp;
  const receiptTime = completion?.receiptTime ?? requestTime;
  const comment = { node_id: "request-comment", html_url: `${candidate.url}#issuecomment-123`, body: "@codex review",
    user: { id: 123 }, created_at: requestTime, updated_at: requestTime };
  const receipt = { ...comment, node_id: "review-receipt", html_url: `${candidate.url}#issuecomment-456`,
    body: `Codex Review: Did not find any major issues\nReviewed commit: ${headSha}`,
    created_at: receiptTime, updated_at: receiptTime,
    user: { id: 199175422 }, performed_via_github_app: { id: 1144995 } };
  const findingHead = completion?.findingHead ?? headSha;
  const findingReview = {
    node_id: "review-finding", html_url: `${candidate.url}#pullrequestreview-789`, user: receipt.user,
    state: "COMMENTED", commit_id: findingHead, submitted_at: receiptTime,
    body: ["<!-- codex-code-review-finding:v1 -->", "### 💡 Codex Review",
      `https://github.com/${repository}/blob/${findingHead}/change.ts#L1`,
      "**<sub><sub>![P1 Badge](https://img.shields.io/badge/P1-orange)</sub></sub> Verify the default**",
      "The default changes the public result."].join("\n"),
  };
  const secondFinding = { ...findingReview, node_id: "review-finding-second",
    html_url: `${candidate.url}#pullrequestreview-790`,
    body: findingReview.body.replace("#L1", "#L2").replace("Verify the default", "Verify the fallback")
      .replace("The default changes the public result.", "The fallback changes the public result.") };
  const reviews = completion?.finding === true ? [findingReview] : [];
  if (completion?.secondFinding === true) reviews.push(secondFinding);
  const completedPull = { ...pull, head: { ...pull.head, sha: completion?.headAfterReceipt ?? headSha },
    base: { ...pull.base, sha: completion?.nextTip ?? baseSha, ref: completion?.baseAfterReceipt ?? baseRef } };
  const receiptSeen = join(bin, "receipt-seen");
  const dispatched = join(bin, "dispatched");
  const host = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === "pr" && args[1] === "list") console.log(args.some(arg => arg.includes("isCrossRepository"))
  ? ${JSON.stringify(JSON.stringify([{ ...candidate, isCrossRepository: false }]))} : ${JSON.stringify(JSON.stringify([candidate]))});
else if (args[0] === "repo" && args[1] === "view") console.log(${JSON.stringify(JSON.stringify({ nameWithOwner: repository, defaultBranchRef: { name: baseRef } }))});
else if (args[0] === "pr" && args[1] === "view" && args[2] === ${JSON.stringify(candidate.url)}) {
  console.log(${JSON.stringify(JSON.stringify({ ...candidate, isCrossRepository: false }))});
}
else if (args[0] === "pr" && args[1] === "checks") console.log('[{"name":"CI","state":"SUCCESS","bucket":"pass","link":""}]');
else if (args[0] === "api" && args[1] === "user") console.log('{"id":123}');
else if (args[0] === "api" && args[1] === ${JSON.stringify(`repos/${repository}/commits/${pull.merge_commit_sha}`)}) {
  const { base, head } = require("node:fs").existsSync(${JSON.stringify(receiptSeen)})
    ? ${JSON.stringify(completedPull)} : ${JSON.stringify(pull)};
  console.log(JSON.stringify({ parents: [{ sha: base.sha }, { sha: head.sha }] }));
}
else if (args[0] === "api" && args[1] === ${JSON.stringify(`repos/${repository}/branches/${baseRef}`)}) console.log('{"protected":false}');
else if (args[1] === "graphql" && args.includes(${JSON.stringify(`branch=${baseRef}`)})) {
  console.log(${JSON.stringify(JSON.stringify(githubBranchWithoutClassicRules))});
}
else if (args[1] === "--paginate" && (args.includes(${JSON.stringify(`repos/${repository}/rules/branches/${baseRef}?per_page=100`)})
  || args.some(arg => arg.includes("/actions/runs?")))) console.log("[[]]");
else if (args[0] === "api" && args[1] === ${JSON.stringify(endpoint)}) {
  console.log(require("node:fs").existsSync(${JSON.stringify(receiptSeen)})
    ? ${JSON.stringify(JSON.stringify(completedPull))} : ${JSON.stringify(JSON.stringify(pull))});
}
else if (args[0] === "api" && args[1] === ${JSON.stringify(issue)} && args.includes("POST")) {
  if (${completion?.rejectRequest === true}) {
    console.error("gh: Validation Failed (HTTP 422)");
    process.exit(1);
  }
  const fs = require("node:fs");
  const log = ${JSON.stringify(dispatched)};
  const sequence = fs.existsSync(log) ? fs.readFileSync(log, "utf8").length / "request".length : 0;
  fs.appendFileSync(log, "request");
  const comment = ${JSON.stringify(comment)};
  if (${completion?.ambiguousRequest === true}) console.log("{}");
  else console.log(JSON.stringify({ ...comment, node_id: comment.node_id + "-" + sequence,
    html_url: comment.html_url.replace(/123$/, String(123 + sequence)) }));
}
${completion === undefined ? "" : `
else if (args[1] === ${JSON.stringify(`${endpoint}/reviews?per_page=100`)}) {
  console.log(${JSON.stringify(JSON.stringify([reviews]))});
}
else if (args[1] === "graphql") console.log('{"data":{"repository":{"pullRequest":{"reviewThreads":{"nodes":[],"pageInfo":{"hasNextPage":false}}}}}}');
else if (args[1] === ${JSON.stringify(`${issue}?per_page=100`)}) {
  ${completion.nextTip === undefined ? "" : `
  const git = require("node:child_process").execFileSync;
  const options = { cwd: ${JSON.stringify(completion.cwd)}, encoding: "utf8" };
  const remote = git("git", ["remote", "get-url", "origin"], options).trim();
  git("git", ${completion.nextTip === null
    ? '["--git-dir", remote, "update-ref", "-d", "refs/heads/main"]'
    : `["push", remote, "+${completion.nextTip}:refs/heads/main"]`}, options);
  `}
  require("node:fs").appendFileSync(${JSON.stringify(receiptSeen)}, "receipt");
  console.log(${JSON.stringify(JSON.stringify([completion.withoutClean === true ? [] : [receipt]]))});
}
`}
else { console.error("Unexpected gh arguments:", ...args); process.exitCode = 1; }
`;
  await writeFile(join(bin, "gh"), host, { mode: 0o755 });
  // windows runs no shebang script; the command shim it resolves from PATH runs the same script
  if (process.platform === "win32") {
    await writeFile(join(bin, "gh.cjs"), host);
    await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
}

export function requestResult(result: RunCliResult) {
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  const parsed = HostedRequestCommandResultSchema.parse(JSON.parse(result.stdout));
  if (parsed.state !== "requested") throw new Error(result.stdout);
  return parsed;
}

export async function seedConcludedLocalRead(fixture: Awaited<ReturnType<typeof hostedCheckout>>, options: {
  target?: typeof fixture.readTarget; logicalPass?: number; recordedAt?: string; endedAt?: string; unlaunched?: boolean;
} = {}) {
  const { workItem, store, outcomes } = fixture;
  const target = options.target ?? fixture.readTarget;
  const outcome = ReviewOutcomeSchema.parse({ ...localOutcome({
    target, logicalPass: options.logicalPass, vehicle: { kind: "errand", identity: slug, claimId },
    rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: target.headSha },
  }), ...(options.endedAt === undefined ? {} : { endedAt: options.endedAt }) });
  await outcomes.create(outcome);
  if (options.unlaunched === true) return outcome;
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) throw new Error("Missing local request ID");
  await createReviewLaunch(store, workItem, { schemaVersion: 1, id: randomUUID(), repositoryId,
    recordedAt: options.recordedAt ?? timestamp, binding: { kind: "errand", headSha: target.headSha },
    codeRead: { kind: "local", orderedRead: null, logicalPass: outcome.logicalPass, retryGeneration: outcome.retryGeneration,
      baseTipSha: target.diffBaseSha, requestId },
  }, []);
  await recordLocalResultConfirmation(store, workItem, outcome, outcome.endedAt);
  return outcome;
}

/** seed a credited local predecessor for a published design unit */
export async function seedSingletonPredecessor(fixture: Awaited<ReturnType<typeof hostedCheckout>>) {
  const { workItem, readTarget } = fixture;
  if (workItem.type !== "work-item" || workItem.uid === undefined) throw new Error("Expected a singleton owner");
  const outcome = ReviewOutcomeSchema.parse(localOutcome({ target: readTarget,
    vehicle: { kind: "work-unit", identity: slug },
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: workItem.uid, headSha: readTarget.headSha },
  }));
  await fixture.outcomes.create(outcome);
  await seedLocalReviewLaunch(fixture.store, workItem, outcome);
  return outcome;
}
