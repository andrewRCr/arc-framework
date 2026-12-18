import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { canonicalDigest, canonicalize, SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { HostedAwaitCommandResultSchema } from "../../src/scripts/review-gate/hosted/await.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { HostedRequestActionSchema, HostedRequestResultSchema } from "../../src/scripts/review-gate/hosted/request.js";
import { LaneAttemptSchema } from "../../src/scripts/review-gate/core/operation-state-schema.js";
import { recordHostedRequestAdmission } from "../../src/scripts/review-gate/lane-progress-hosted-request.js";
import { HostedRequestOwnerIndex } from "../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { createRepositoryReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { createHostedHandleFixture } from "../fixtures/hosted-review.js";
import { readLaneProgress, readLaneProgressOwner, recordLaneAttempt } from "../../src/scripts/review-gate/lane-progress.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { createReviewLaunch, listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";
import { reviewLaunchRequestId, reviewOutcomeLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { resolveReviewInvocation } from "../../src/scripts/review-gate/runtime/invocation.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { resolveReviewPolicy } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { projectHostedReservationDischarge } from "../../src/scripts/review-gate/policy/hosted-reservation-discharge.js";
import { createStandardReviewReservation } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { IntegrationBoundaryLocusV2Schema } from "../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { resolveEvidenceBoundReviewPolicy } from "../../src/scripts/review-gate/policy/review-policy-evidence.js";
import { withReviewNextPassContext } from "../fixtures/review-next-pass.js";
import { makeGitExec } from "../helpers/integration.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { runCli, type RunCliResult } from "../helpers/run-cli.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createCandidateAttestation, serializeCandidateManagedRecord } from
  "../../src/lib/work-unit/candidate-attestation.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { createReviewStatusPort } from "../../src/scripts/review-gate/status-composition.js";
import { continuation, localPrepareRequest } from "../helpers/review-protocol.js";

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

type History = "base-drops-reviewed-change" | "base-advances-cleanly" | "crisscross" | "binary-conflict";
type HostedWriteInterruption = "before-reservation" | "reservation" | "pending" | "admission" | "provider" | "outcome";
const interruptedExit = 79;

interface ReceiptChanges {
  nextTip?: string | null;
  baseAfterReceipt?: string;
  headAfterReceipt?: string;
  finding?: boolean;
  rejectRequest?: boolean;
}

async function hostedCheckout(history?: History, ceiling = maxPasses, vehicle: "errand" | "awaiting-errand" | "singleton" = "errand", sources = "codex-pr") {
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
    `branch.base: main\nreview.standard_sources: [${sources}]\nreview.standard_max_passes: ${ceiling}\n`);
  await mkdir(join(cwd, ".arc", "user"), { recursive: true });
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  const { mergeBase, baseTipSha, headSha, readTarget, olderTarget, ambiguousTip } = await prepareHistory(cwd, exec, git, history);
  const workItem = vehicle === "singleton" ? await seedHostedSingleton(cwd, exec, headSha, mergeBase)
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
  const cli = (args: string[], env?: NodeJS.ProcessEnv) => runCli(["review", ...args], {
    cwd, timeout: cliTimeout, env: { PATH: `${bin}${delimiter}${process.env.PATH}`, ...env },
  });
  const invoke = async (command: string[], input: unknown, interruption?: HostedWriteInterruption) => {
    const requestFile = join(bin, "request.json");
    await writeFile(requestFile, JSON.stringify(input));
    return cli([...command, requestFile], interruption === undefined ? undefined : await interruptHostedWrite(bin, interruption));
  };
  const { store, family, publisher } = createReviewCompositionContext({ ...resolveReviewInvocation({ cwd, exec }), cwd, exec, workItem });
  if (family.mode !== "stored") throw new Error("Expected stored Errand review facts");
  const { inFlight, outcomes } = family.ports;
  return {
    mergeBase, baseTipSha, headSha, readTarget, olderTarget, workItem, store, outcomes, inFlight, publisher, action,
    resultReader: createRepositoryReviewResultReader(publisher, { store, workItem }), dispositions: family.ports.dispositions,
    claims: () => inFlight.readReviewPassClaims(),
    unavailableBase: () => git("update-ref", "-d", "refs/remotes/origin/main"),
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
    requestHosted: (input: unknown) => invoke(["hosted", "request"], input),
    awaitReview: (input: unknown, interruption?: HostedWriteInterruption) => invoke(["hosted", "await"], input, interruption),
    respond: (input: unknown) => invoke(["respond"], input),
    resolve: (input: unknown) => invoke(["resolve"], input),
    prepareLocal: (extra = {}) => invoke(["local", "prepare"], { ...localPrepareRequest(), ...extra }),
    cancelLocal: (input: unknown) => invoke(["local", "cancel"], input),
    completeOnBase: async (baseAfterReceipt = "main") => {
      const nextTip = await git("commit-tree", `${baseTipSha}^{tree}`, "-p", baseTipSha, "-m", "Advance base during the review");
      await writeHostedBoundary(bin, headSha, baseTipSha, "main", { cwd, nextTip, baseAfterReceipt });
      return nextTip;
    },
    deliverReceipt: (changes: ReceiptChanges, head = headSha, base = baseTipSha) =>
      writeHostedBoundary(bin, head, base, "main", { cwd, ...changes }),
    receiptReads: () => readFile(join(bin, "receipt-seen"), "utf8").catch(() => ""),
    git, cwd, exec, ambiguousTip,
    errandMerge: async (input: unknown) => {
      const requestFile = join(bin, "errand-merge.json");
      await writeFile(requestFile, JSON.stringify(input));
      return runCli(["errand", "merge", slug, requestFile, "--json"], {
        cwd, timeout: cliTimeout, env: { PATH: `${bin}${delimiter}${process.env.PATH}` },
      });
    },
    request: (extra = {}, interruption?: HostedWriteInterruption) => invoke(["hosted", "request"], { ...action, ...extra }, interruption),
    status: (...flags: string[]) => cli(["status", "--target", JSON.stringify({ repository, headRef: branch, headSha }), ...flags]),
    statusAt: (head: string, repo = repository) => cli(["status", "--target", JSON.stringify({ repository: repo, headRef: branch, headSha: head })]),
    launchedProgress: () => inFlight.nativeFacts?.readLaunchedPassProgress?.(),
    launches: () => listReviewLaunches(store, workItem),
    launchInput: async () => {
      const sized = await invoke(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
        target: { kind: "change-set", baseRef: "main", diffBaseSha: mergeBase, headSha } });
      expect(sized.exitCode, sized.stdout + sized.stderr).toBe(0);
      return { schemaVersion: 1, sizing: JSON.parse(sized.stdout), purpose: "follow-up", marks: vehicle !== "singleton" ? []
        : [{ locus: "Success Criteria > 1", state: "[x]", evidence: "source:change.ts", deviation: null }] };
    },
  };
}

async function interruptHostedWrite(bin: string, interruption: HostedWriteInterruption): Promise<NodeJS.ProcessEnv> {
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

async function seedHostedErrand(cwd: string, retainedHead?: string) {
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

async function seedHostedSingleton(cwd: string, exec: ReturnType<typeof makeGitExec>, headSha: string, mergeBase: string) {
  const [meta] = await seedStore(cwd, identity, [{
    reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })),
    content: makeMetaFixture(slug, { owner: identity, branch: null, design: [`spec-${slug}.md`], taskList: `tasks-${slug}.md` }),
    placement: { kind: "active" },
    links: { branches: [{ repository: repositoryId, ref: branch, linkedAs: "adopted", excluded: [] }] },
  }, projectIdentityRecord(repositoryId)]);
  if (meta === undefined) throw new Error("Missing singleton owner");
  const { owner } = meta.reference;
  await writeWorktreeMarker(cwd, { spawnedByArc: true, createdFor: { kind: "work-unit", name: slug,
    ...(owner.type === "work-item" && owner.uid !== undefined ? { uid: owner.uid } : {}) },
    spawningIdentity: identity, createdAt: timestamp });
  const collected = await collectGitCandidateSubject({ cwd, exec, name: slug, baseBranch: "main",
    baseRevision: mergeBase, revision: headSha });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const { subject } = collected.target;
  const attestation = createCandidateAttestation({ workUnit: slug, subject, baseRevision: headSha,
    attestedBy: identity, attestedAt: timestamp, verificationEvidenceRef: "verified" });
  const reservation = createStandardReviewReservation({ candidateId: attestation.candidateId,
    sourceId: "codex-pr", sources: ["codex-pr"], repository, headSha,
    obligation: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest } });
  await seedStore(cwd, identity, [
    { reference: recordReferences["work-item/spec"](owner), content: "# Design\n" },
    { reference: recordReferences["work-item/task-list"](owner), content: `# Task List

- **Design:** spec-${slug}.md

## Success Criteria

- [x] The change declares a default.
` },
    { reference: recordReferences["review/candidate"](owner), content: serializeCandidateManagedRecord({
      schemaVersion: 1, semanticsVersion: "candidate-attestation/v1", subject, attestation, transitions: [], lineageAttestations: [],
    }) },
    { reference: recordReferences["review/integration-boundary"](owner), content: canonicalize(IntegrationBoundaryLocusV2Schema.parse({
      schemaVersion: 2, mode: "integration-boundary", workUnit: slug, candidateId: attestation.candidateId,
      candidateSubjectDigest: subject.subjectDigest, locus: "hosted-review-pending", reservation,
      nextAction: { kind: "continue-pre-publication-review", command: `arc review pre-publication ${slug}`,
        interactionText: "Continue review." },
    })) },
  ]);
  return owner;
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

async function createCrisscross(git: (...args: string[]) => Promise<string>, base: string, change: string) {
  const other = await git("commit-tree", `${base}^{tree}`, "-p", base, "-m", "Fork base");
  const reviewed = await git("commit-tree", `${change}^{tree}`, "-p", change, "-p", other, "-m", "Merge into change");
  const tip = await git("commit-tree", `${change}^{tree}`, "-p", other, "-p", change, "-m", "Merge into base");
  await git("reset", "--hard", reviewed);
  return tip;
}

async function writeHostedBoundary(bin: string, headSha: string, baseSha: string, baseRef = "main",
  completion?: ReceiptChanges & { cwd: string }) {
  const endpoint = `repos/${repository}/pulls/${pullRequest}`;
  const issue = `repos/${repository}/issues/${pullRequest}/comments`;
  const candidate = { number: pullRequest, url: `https://github.com/${repository}/pull/${pullRequest}`, state: "OPEN",
    baseRefName: baseRef, headRefName: branch, headRefOid: headSha };
  const pull = { number: pullRequest, state: "open", merged: false, draft: false,
    head: { ref: branch, sha: headSha, repo: { full_name: repository } },
    base: { ref: baseRef, sha: baseSha, repo: { full_name: repository } } };
  const comment = { node_id: "request-comment", html_url: `${candidate.url}#issuecomment-123`, body: "@codex review",
    user: { id: 123 }, created_at: timestamp, updated_at: timestamp };
  const receipt = { ...comment, node_id: "review-receipt", html_url: `${candidate.url}#issuecomment-456`,
    body: `Codex Review: Did not find any major issues\nReviewed commit: ${headSha}`,
    user: { id: 199175422 }, performed_via_github_app: { id: 1144995 } };
  const findingReview = {
    node_id: "review-finding", html_url: `${candidate.url}#pullrequestreview-789`, user: receipt.user,
    state: "COMMENTED", commit_id: headSha, submitted_at: timestamp,
    body: ["<!-- codex-code-review-finding:v1 -->", "### 💡 Codex Review",
      `https://github.com/${repository}/blob/${headSha}/change.ts#L1`,
      "**<sub><sub>![P1 Badge](https://img.shields.io/badge/P1-orange)</sub></sub> Verify the default**",
      "The default changes the public result."].join("\n"),
  };
  const completedPull = { ...pull, head: { ...pull.head, sha: completion?.headAfterReceipt ?? headSha },
    base: { ...pull.base, sha: completion?.nextTip ?? baseSha, ref: completion?.baseAfterReceipt ?? baseRef } };
  const receiptSeen = join(bin, "receipt-seen");
  const dispatched = join(bin, "dispatched");
  const host = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === "pr" && args[1] === "list") console.log(${JSON.stringify(JSON.stringify([candidate]))});
else if (args[0] === "pr" && args[1] === "view" && args[2] === ${JSON.stringify(candidate.url)}) {
  console.log(${JSON.stringify(JSON.stringify({ ...candidate, isCrossRepository: false }))});
}
else if (args[0] === "api" && args[1] === "user") console.log('{"id":123}');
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
  console.log(JSON.stringify({ ...comment, node_id: comment.node_id + "-" + sequence,
    html_url: comment.html_url.replace(/123$/, String(123 + sequence)) }));
}
${completion === undefined ? "" : `
else if (args[1] === ${JSON.stringify(`${endpoint}/reviews?per_page=100`)}) {
  console.log(${JSON.stringify(JSON.stringify([completion.finding === true ? [findingReview] : []]))});
}
else if (args[1] === "graphql") console.log('{"data":{"repository":{"pullRequest":{"reviewThreads":{"nodes":[],"pageInfo":{"hasNextPage":false}}}}}}');
else if (args[1] === ${JSON.stringify(`${issue}?per_page=100`)}) {
  ${completion.nextTip === undefined ? "" : `require("node:child_process").execFileSync("git",
    ${JSON.stringify(completion.nextTip === null ? ["update-ref", "-d", "refs/remotes/origin/main"]
      : ["update-ref", "refs/remotes/origin/main", completion.nextTip])},
    { cwd: ${JSON.stringify(completion.cwd)} });`}
  require("node:fs").appendFileSync(${JSON.stringify(receiptSeen)}, "receipt");
  console.log(${JSON.stringify(JSON.stringify([[receipt]]))});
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

it("observes the remote base after the provider receipt", async () => {
  const fixture = await hostedCheckout();
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const tip = await fixture.completeOnBase();
  const result = await fixture.awaitReview(JSON.parse(request.stdout).action);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ state: "clean", completion: {
    kind: "starting-point", observation: { baseTipSha: tip, pullRequestHeadSha: fixture.headSha },
    startingPoint: { diffBaseSha: fixture.mergeBase, headSha: fixture.headSha },
  } });
}, testTimeout);

async function conflictFixture(history?: History, sources?: string, vehicle: "errand" | "awaiting-errand" = "awaiting-errand") {
  const fixture = await hostedCheckout(history, maxPasses, vehicle, sources);
  const { git, cwd } = fixture;
  await git("switch", "--detach", fixture.baseTipSha);
  await writeFile(join(cwd, "change.ts"), history === "binary-conflict" ? "base\0" : "export const value = false;\n");
  await git("add", "change.ts");
  await git("commit", "-m", "Add the base version of the change");
  const expectedBase = await git("rev-parse", "HEAD");
  await git("push", "origin", "HEAD:main");
  await git("fetch", "origin", "main");
  await git("switch", branch);
  const mergeRequest = {
    schemaVersion: 1,
    identity: { slug, claimId, branch, generation: `errand-v1/${slug}/${claimId}` },
    approvedTarget: { repository, pullRequest, baseRef: "main", headRef: branch, headSha: fixture.headSha },
    lane: "reviewed",
    mergeMethod: { method: "merge", policyFingerprint: `sha256:${"d".repeat(64)}` },
  };
  return { ...fixture, expectedBase, mergeRequest,
    start: (manual = true) => fixture.errandMerge({ kind: "reconcile-base", request: mergeRequest, expectedBase, manual }) };
}

it.each([true, false])("keeps an Errand base conflict in progress (planned conflict: %s)", async (manual) => {
  const fixture = await conflictFixture();
  const stopped = await fixture.start(manual);
  expect(stopped.exitCode, stopped.stderr || stopped.stdout).toBe(0);
  expect(JSON.parse(stopped.stdout)).toMatchObject({
    state: "conflict",
    nextAction: "stop",
    conflictedPaths: ["change.ts"],
    expectedBase: fixture.expectedBase,
    expectedHead: fixture.headSha,
    continuation: { kind: "remedy", remedy: {
      argv: ["arc", "errand", "merge", slug, "-", "--json"],
      stdin: { kind: "continue-conflict", expectedBase: fixture.expectedBase, request: fixture.mergeRequest,
        conflictedPaths: ["change.ts"] },
    } },
  });
  expect(await fixture.git("rev-parse", "MERGE_HEAD")).toBe(fixture.expectedBase);
  expect(await fixture.git("rev-parse", "HEAD")).toBe(fixture.headSha);
}, testTimeout);

async function beginConflict(fixture: Awaited<ReturnType<typeof conflictFixture>>): Promise<unknown> {
  const result = await fixture.start();
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const stopped = JSON.parse(result.stdout);
  expect(stopped).toMatchObject({ state: "conflict", continuation: { kind: "remedy" } });
  return stopped.continuation.remedy.stdin;
}

async function commitConflictResolution(fixture: Awaited<ReturnType<typeof conflictFixture>>) {
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = Boolean(process.env.VALUE);\n");
  await fixture.git("add", "change.ts");
  await fixture.git("commit", "-m", "Resolve the base conflict");
  return fixture.git("rev-parse", "HEAD");
}

it("resumes an interrupted Errand reconcile at the hand-committed resolution", async () => {
  const fixture = await conflictFixture();
  const continuation = await beginConflict(fixture);
  const early = await fixture.errandMerge(continuation);
  expect(JSON.parse(early.stdout)).toMatchObject({ state: "blocked", continuation: { kind: "remedy" } });
  expect(await fixture.git("rev-parse", "HEAD")).toBe(fixture.headSha);
  const actualHead = await commitConflictResolution(fixture);
  const result = await fixture.errandMerge(continuation);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    state: "merged", nextAction: "run-quality-gates", actualHead, expectedHead: fixture.headSha,
    expectedBase: fixture.expectedBase,
  });
  expect(await fixture.git("rev-list", "--parents", "-n", "1", "HEAD")).toBe(
    [actualHead, fixture.headSha, fixture.expectedBase].join(" "));
}, testTimeout);

it("replays the original conflict evidence after the resolution is staged", async () => {
  const fixture = await conflictFixture();
  const resume = await beginConflict(fixture);
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = Boolean(process.env.VALUE);\n");
  await fixture.git("add", "change.ts");
  const replay = await fixture.start();
  expect(replay.exitCode, replay.stderr || replay.stdout).toBe(0);
  expect(JSON.parse(replay.stdout)).toMatchObject({ state: "conflict", conflictedPaths: ["change.ts"],
    continuation: { kind: "remedy", remedy: { stdin: resume } } });
  expect(await fixture.git("rev-parse", "MERGE_HEAD")).toBe(fixture.expectedBase);
  expect(await fixture.git("rev-parse", "HEAD")).toBe(fixture.headSha);
}, testTimeout);

it("refuses a resolution with the wrong parents and resumes once it is repaired", async () => {
  const fixture = await conflictFixture();
  const continuation = await beginConflict(fixture);
  await fixture.git("merge", "--abort");
  await fixture.git("commit", "--allow-empty", "-m", "An ordinary commit cannot resolve the merge");
  const wrongHead = await fixture.git("rev-parse", "HEAD");
  const refused = await fixture.errandMerge(continuation);
  expect(refused.exitCode).toBe(1);
  expect(JSON.parse(refused.stdout)).toMatchObject({
    state: "blocked", actualHead: wrongHead,
    detail: expect.stringContaining("parents"),
    continuation: { kind: "remedy", remedy: { stdin: continuation } },
  });
  expect(await fixture.git("rev-parse", "HEAD")).toBe(wrongHead);
  await fixture.git("reset", "--keep", fixture.headSha);
  await beginConflict(fixture);
  const actualHead = await commitConflictResolution(fixture);
  const resumed = await fixture.errandMerge(continuation);
  expect(JSON.parse(resumed.stdout)).toMatchObject({ state: "merged", actualHead });
}, testTimeout);

it("compares the committed resolution and supplies its conflicted paths before any push", async () => {
  const fixture = await conflictFixture(undefined, "delegated-agent, codex-pr");
  await seedConcludedLocalRead(fixture);
  const resume = await beginConflict(fixture);
  const actualHead = await commitConflictResolution(fixture);
  const result = await fixture.errandMerge(resume);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const resumed = JSON.parse(result.stdout);
  expect(resumed).toMatchObject({
    actualHead, conflictedPaths: ["change.ts"], qualityGate: ["arc", "check", "new-head", "--from", fixture.headSha],
    review: { kind: "local-read", source: "delegated-agent", input: {
      wholeChange: [fixture.expectedBase, actualHead],
      difference: { commits: [fixture.headSha, actualHead], conflictedPaths: ["change.ts"],
        trees: [expect.stringMatching(/^[a-f0-9]{40}$/u), await fixture.git("rev-parse", "HEAD^{tree}")] },
    } },
  });
  expect(await fixture.git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toBe(
    `${fixture.headSha}\trefs/heads/${branch}`);
  const prepared = await fixture.prepareLocal();
  expect(prepared.exitCode, prepared.stderr || prepared.stdout).toBe(0);
  const local = JSON.parse(prepared.stdout);
  expect(local).toMatchObject({ state: "coverage-required", nextAction: "select-coverage", payload: { coverageSelectionAction: {
    choices: [{ requestedCoverage: "complete" }], target: { headSha: actualHead },
  } } });
  const selected = await fixture.prepareLocal({ coverageAdmission: local.payload.coverageSelectionAction.choices[0] });
  expect(selected.exitCode, selected.stderr || selected.stdout).toBe(0);
  const ready = JSON.parse(selected.stdout);
  expect(ready).toMatchObject({ state: "ready", nextAction: "launch-review", payload: { target: { headSha: actualHead } } });
  await fixture.cancelLocal({ schemaVersion: 1, ...continuation(ready.payload) });
}, testTimeout);

it("orders no read when the resolution lands the earlier reviewed change unchanged", async () => {
  const fixture = await conflictFixture("base-advances-cleanly");
  if (fixture.olderTarget === undefined) throw new Error("Missing earlier local target");
  await seedConcludedLocalRead(fixture, { target: fixture.olderTarget });
  const continuation = await beginConflict(fixture);
  await fixture.git("checkout", "--theirs", "change.ts");
  await fixture.git("add", "change.ts");
  await fixture.git("rm", "follow-up.ts");
  await fixture.git("commit", "-m", "Keep the reviewed change and accept the base version");
  const result = await fixture.errandMerge(continuation);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    state: "merged", conflictedPaths: ["change.ts"], review: { kind: "not-required", reason: "carries" },
  });
  expect(await fixture.dispatches()).toBe("");
}, testTimeout);

it("names a binary conflict even where the resolution leaves no difference hunk", async () => {
  const fixture = await conflictFixture("binary-conflict", "delegated-agent");
  await seedConcludedLocalRead(fixture);
  const resume = await beginConflict(fixture);
  const { git } = fixture;
  await git("checkout", "--theirs", "change.ts");
  await git("add", "change.ts");
  await git("commit", "-m", "Keep the base's binary content");
  const tree = await git("rev-parse", "HEAD^{tree}");
  const result = await fixture.errandMerge(resume);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ review: { kind: "local-read", input: {
    difference: { trees: [tree, tree], conflictedPaths: ["change.ts"] },
  } } });
}, testTimeout);

it("blocks a push when a later base conflicts and retries once the resolution lands cleanly", async () => {
  const fixture = await conflictFixture();
  const { git, cwd } = fixture;
  const resume = await beginConflict(fixture);
  const actualHead = await commitConflictResolution(fixture);
  await git("switch", "--detach", fixture.expectedBase);
  await writeFile(join(cwd, "change.ts"), "export const value = null;\n");
  await git("commit", "-am", "Advance the base across the resolution");
  const interferingBase = await git("rev-parse", "HEAD");
  await git("push", "origin", "HEAD:main");
  await git("switch", branch);
  const refused = await fixture.errandMerge(resume);
  expect(JSON.parse(refused.stdout)).toMatchObject({ state: "blocked",
    detail: expect.stringContaining("conflicts with the observed base"),
    continuation: { kind: "remedy", remedy: { stdin: resume } },
  });
  expect(await git("rev-parse", "HEAD")).toBe(actualHead);
  await git("switch", "--detach", interferingBase);
  await git("revert", "--no-edit", interferingBase);
  const repairedBase = await git("rev-parse", "HEAD");
  await git("push", "origin", "HEAD:main");
  await git("switch", branch);
  const recovered = await fixture.errandMerge(resume);
  expect(JSON.parse(recovered.stdout)).toMatchObject({ state: "merged", observedBase: repairedBase,
    actualHead, review: { kind: "push-for-hosted" },
  });
}, testTimeout);

async function pushConflictForHostedReview(fixture: Awaited<ReturnType<typeof conflictFixture>>, localUnavailable = false) {
  const original = await beginConflict(fixture) as object;
  const resume = localUnavailable ? { ...original, localCodeReaderUnavailable: true } : original;
  const actualHead = await commitConflictResolution(fixture);
  const result = await fixture.errandMerge(resume);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const planned = JSON.parse(result.stdout);
  expect(planned).toMatchObject({ actualHead, review: {
    kind: "push-for-hosted", push: { requiresApproval: true, argv: ["git", "push", "origin",
      `${actualHead}:refs/heads/${branch}`] }, continuation: { stdin: { kind: "after-conflict-push" } },
  } });
  const reentry = planned.review.continuation.stdin;
  const waiting = await fixture.errandMerge(reentry);
  expect(JSON.parse(waiting.stdout)).toMatchObject({ state: "blocked", detail: expect.stringContaining("published") });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toBe(
    `${fixture.headSha}\trefs/heads/${branch}`);
  await fixture.git(...(planned.review.push.argv as string[]).slice(1));
  await fixture.reportHead(actualHead, fixture.expectedBase);
  return { actualHead, result: await fixture.errandMerge(reentry) };
}

it.each([false, true])("routes the conflict through manual push approval to an admitted complete hosted pass (local configured but unavailable: %s)", async (localUnavailable) => {
  const fixture = await conflictFixture(undefined, localUnavailable ? "delegated-agent, codex-pr" : undefined, "errand");
  const { actualHead, result } = await pushConflictForHostedReview(fixture, localUnavailable);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const { review } = JSON.parse(result.stdout);
  expect(review).toMatchObject({ kind: "hosted-request", continuation: {
    argv: ["arc", "review", "hosted", "request", "-"],
    stdin: { provider: "codex-pr", coverage: "complete", target: { headSha: actualHead } },
  } });
  const requested = requestResult(await fixture.requestHosted(review.continuation.stdin));
  expect(await fixture.dispatches()).toBe("request");
  await fixture.deliverReceipt({}, actualHead, fixture.expectedBase);
  const received = await fixture.awaitReview(requested.action);
  expect(JSON.parse(received.stdout)).toMatchObject({ state: "clean", completion: {
    kind: "starting-point", startingPoint: { diffBaseSha: fixture.expectedBase, headSha: actualHead },
  } });
}, testTimeout);

it("offers an accepted stop when hosted admission cannot cover the conflict", async () => {
  const fixture = await conflictFixture(undefined, undefined, "errand");
  await seedConcludedLocalRead(fixture);
  const priorClaims = await fixture.claims();
  const { actualHead, result } = await pushConflictForHostedReview(fixture);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ actualHead, conflictedPaths: ["change.ts"],
    review: { kind: "accepted-stop", reason: "earlier-coverage-changed" },
  });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.claims()).toEqual(priorClaims);
}, testTimeout);

it("offers an accepted stop when the retained Errand cannot enter hosted admission", async () => {
  const fixture = await conflictFixture();
  const { actualHead, result } = await pushConflictForHostedReview(fixture);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ actualHead,
    review: { kind: "accepted-stop", reason: "hosted-errand-unavailable" },
  });
  expect(await fixture.dispatches()).toBe("");
}, testTimeout);

it("reads a hand-resolved base merge on an awaiting Errand before its push", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "awaiting-errand");
  const { git, cwd } = fixture;
  await git("switch", "--detach", fixture.baseTipSha);
  await writeFile(join(cwd, "change.ts"), "export const value = false;\n");
  await git("add", "change.ts");
  await git("commit", "-m", "Add the base version of the change");
  await git("push", "origin", "HEAD:main");
  await git("fetch", "origin", "main");
  await git("switch", branch);
  await expect(git("merge", "origin/main")).rejects.toThrow("CONFLICT");
  await writeFile(join(cwd, "change.ts"), "export const value = Boolean(process.env.VALUE);\n");
  await git("add", "change.ts");
  await git("commit", "-m", "Resolve the base conflict");
  const ahead = await git("rev-parse", "HEAD");
  const status = await fixture.statusAt(ahead);
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ state: "review-required", nextAction: "run-review",
    target: { headSha: ahead }, requiredChecks: "unavailable" });
  expect(await git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toBe(`${fixture.headSha}\trefs/heads/${branch}`);
  await git("push", "origin", branch);
  await fixture.reportHead(ahead);
  const published = JSON.parse((await fixture.statusAt(ahead)).stdout);
  expect(published).toMatchObject({ state: "review-required", nextAction: "run-review", target: { headSha: ahead } });
  expect(published).not.toHaveProperty("localReadRequired");
}, testTimeout);

it("prepares a delegated local read at an unpushed head ahead of the open request", async () => {
  const fixture = await hostedCheckout();
  await writeFile(join(fixture.cwd, ".arc", "system", "arc-config.yml"),
    "branch.base: main\nreview.standard_sources: [delegated-agent]\n");
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\n");
  await fixture.git("commit", "-am", "Advance the local branch");
  const ahead = await fixture.git("rev-parse", "HEAD");
  const prepared = await fixture.prepareLocal();
  expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
  const result = JSON.parse(prepared.stdout);
  expect(result).toMatchObject({ state: "ready", nextAction: "launch-review", payload: { target: { headSha: ahead } } });
  const cancelled = await fixture.cancelLocal({ schemaVersion: 1, ...continuation(result.payload) });
  expect(JSON.parse(cancelled.stdout)).toMatchObject({ state: "cancelled" });
  expect(await fixture.dispatches()).toBe("");
}, testTimeout);

it("keeps hosted admission behind the live remote after status admits the local head", async () => {
  const fixture = await hostedCheckout();
  await fixture.git("commit", "--allow-empty", "-m", "Advance the local branch");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const status = await fixture.statusAt(headSha);
  expect(JSON.parse(status.stdout)).toMatchObject({ state: "review-required", nextAction: "run-review" });
  await fixture.reportHead(headSha);
  const request = { target: { repository, pullRequest, headSha } };
  const refused = await fixture.request(request);
  expect(refused.exitCode, refused.stdout + refused.stderr).toBe(1);
  expect(JSON.parse(refused.stdout)).toMatchObject({
    error: { message: expect.stringContaining("remote branch ref does not match the exact head") },
  });
  expect(await fixture.dispatches()).toBe("");
  await fixture.git("push", "origin", branch);
  const admitted = await fixture.request(request);
  expect(admitted.exitCode, admitted.stdout + admitted.stderr).toBe(0);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

it.each(["diverged", "unrelated"])("refuses a %s live remote even when the retained pull request is an ancestor", async (history) => {
  const fixture = await hostedCheckout(undefined, maxPasses, "awaiting-errand");
  await fixture.git("commit", "--allow-empty", "-m", "Advance the local branch");
  const local = await fixture.git("rev-parse", "HEAD");
  const parents = history === "diverged" ? ["-p", fixture.headSha] : [];
  const remote = await fixture.git("commit-tree", `${fixture.headSha}^{tree}`, ...parents, "-m", "Advance the remote branch");
  await fixture.git("push", "--force", "origin", `${remote}:refs/heads/${branch}`);
  expect(JSON.parse((await fixture.statusAt(local)).stdout)).toMatchObject({ state: "blocked", nextAction: "stop",
    detail: expect.stringContaining(remote), remedy: { argv: expect.arrayContaining(["status"]) } });
  await fixture.git("merge", "--no-edit", "--allow-unrelated-histories", remote);
  const reconciled = await fixture.git("rev-parse", "HEAD");
  expect(JSON.parse((await fixture.statusAt(reconciled)).stdout)).toMatchObject({ state: "review-required" });
}, testTimeout);

it.each(["repository", "base"])("refuses a foreign %s and accepts the corrected status target", async (field) => {
  const fixture = await hostedCheckout(undefined, maxPasses, "awaiting-errand");
  await fixture.git("commit", "--allow-empty", "-m", "Advance the local branch");
  const headSha = await fixture.git("rev-parse", "HEAD");
  if (field === "base") await fixture.retarget();
  const status = await fixture.statusAt(headSha, field === "repository" ? "owner/foreign" : repository);
  expect(JSON.parse(status.stdout)).toMatchObject({ state: "blocked",
    detail: expect.stringContaining(field === "base" ? "different base" : "repository") });
  if (field === "base") await fixture.retargetToMain();
  expect(JSON.parse((await fixture.statusAt(headSha)).stdout)).toMatchObject({ state: "review-required" });
}, testTimeout);

it("refuses to report the local head under another Errand claim generation", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "awaiting-errand");
  await fixture.git("commit", "--allow-empty", "-m", "Advance the local branch");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const workItem = OwnerIdentitySchema.parse({ ...fixture.workItem, uid: "7a84b5ee-1f83-4fb4-9c4b-843c94241581" });
  const candidate = { number: pullRequest, url: `https://github.com/${repository}/pull/${pullRequest}`, state: "OPEN",
    baseRefName: "main", headRefName: branch, headRefOid: fixture.headSha };
  const result = await createReviewStatusPort({ cwd: fixture.cwd, store: fixture.store, workItem,
    exec: (command, args, options) => command === "git" ? fixture.exec(command, args, options)
      : Promise.resolve({ stdout: JSON.stringify(args[1] === "list" ? [candidate] : { ...candidate, isCrossRepository: false }) }),
  }).observe({ repository, headRef: branch, headSha });
  expect(result.routedObligation).toMatchObject({ state: "blocked", detail: expect.stringContaining("another claim generation") });
  expect(JSON.parse((await fixture.statusAt(headSha)).stdout)).toMatchObject({ state: "review-required" });
}, testTimeout);

it.each(["errand", "singleton"] as const)("reports no read owed for a clean and equal local merge on %s", async (vehicle) => {
  const fixture = await hostedCheckout(undefined, maxPasses, vehicle);
  const requested = await fixture.request({ launch: await fixture.launchInput() });
  expect(requested.exitCode, requested.stdout + requested.stderr).toBe(0);
  await fixture.deliverReceipt({});
  const completed = await fixture.awaitReview(JSON.parse(requested.stdout).action);
  expect(JSON.parse(completed.stdout)).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  const before = await fixture.launches();
  const base = await fixture.advanceBase();
  await fixture.git("merge", "--no-edit", base);
  const ahead = await fixture.git("rev-parse", "HEAD");
  const status = await fixture.statusAt(ahead);
  expect(JSON.parse(status.stdout)).toMatchObject({ state: "local-review-current", nextAction: "none",
    localReadRequired: false, currentBaseOid: base, requiredChecks: "unavailable", target: { headSha: ahead } });
  expect(await fixture.launches()).toEqual(before);
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\n");
  await fixture.git("commit", "-am", "Change the reviewed result");
  const changed = await fixture.git("rev-parse", "HEAD");
  expect(JSON.parse((await fixture.statusAt(changed)).stdout)).toMatchObject({ state: "review-required", nextAction: "run-review",
    localReadRequired: true });
  expect(await fixture.launches()).toEqual(before);
}, testTimeout);

it("uses a credited hosted pair ahead of an older local pair", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly");
  await seedConcludedLocalRead(fixture);
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  await fixture.completeOnBase();
  const completed = await fixture.awaitReview(JSON.parse(request.stdout).action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  expect(await readLatestReviewStartingPoint({ ...fixture, owner: fixture.workItem, repositoryId })).toEqual({
    kind: "read", startingPoint: { diffBaseSha: fixture.mergeBase, headSha: fixture.headSha },
  });
}, testTimeout);

it("keeps a refused look's findings and earlier pair after the pass is spent", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly");
  await seedConcludedLocalRead(fixture);
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action, handle } = JSON.parse(request.stdout);
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base", finding: true });
  const completed = await fixture.awaitReview(action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  const reply = JSON.parse(completed.stdout);
  expect.soft(reply).toMatchObject({ state: "findings", nextAction: "triage", completion: {
    kind: "refused-completion", countsPass: true,
  }, findings: [{ severity: "major", locus: "change.ts:1" }] });
  const result = await fixture.resultReader.readResult(reply.attempt.reviewOperationId);
  expect.soft(result).toMatchObject({ admission: { effectiveCoverage: null }, findings: [{ locus: "change.ts:1" }] });
  const progress = await readLaneProgressOwner(fixture.inFlight, { repositoryId, headSha: fixture.headSha,
    lineage: handle.admission.lineage, lane: "standard",
  });
  expect.soft(progress).toMatchObject({ completedPasses: 2, attempts: expect.arrayContaining([
    expect.objectContaining({ outcome: "findings", logicalPass: 2, terminalProducer: true }),
  ]) });
  expect(await readLatestReviewStartingPoint({ ...fixture, owner: fixture.workItem, repositoryId })).toEqual({
    kind: "read", startingPoint: { diffBaseSha: fixture.readTarget.diffBaseSha, headSha: fixture.readTarget.headSha },
  });
}, testTimeout);

it("keeps an additional complete pass held after its hosted receipt is refused", async () => {
  const fixture = await hostedCheckout();
  const prior = await seedConcludedLocalRead(fixture);
  const request = await fixture.request({ launch: await fixture.launchInput(), additionalPassAuthorization: {
    target: fixture.action.target, lane: "standard", precedingProducerId: prior.attemptId, completedPasses: 1, nextPass: 2,
  } });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  const completed = await fixture.awaitReview(JSON.parse(request.stdout).action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  await fixture.retargetToMain();
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ routedObligation: { state: "review-required", action: {
    coverage: "complete", additionalPassAuthorization: { precedingProducerId: prior.attemptId, completedPasses: 2, nextPass: 3 },
  } } });
}, testTimeout);

it("keeps an unobserved request and takes the later receipt on an await-only retry", async () => {
  const fixture = await hostedCheckout();
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action, handle } = JSON.parse(request.stdout);
  await fixture.deliverReceipt({ nextTip: null });
  const first = await fixture.awaitReview(action);
  const stopped = JSON.parse(first.stdout);
  expect.soft(first.exitCode, first.stdout + first.stderr).toBe(0);
  expect.soft(stopped).toMatchObject({ state: "completion-not-observed", nextAction: "await",
    completion: { providerRunSpent: true, requestOpen: true, countsPass: false }, action: expect.objectContaining({ handle }) });
  expect(await fixture.outcomes.list()).toMatchObject({ status: "complete", records: [] });
  expect((await fixture.claims()).filter(claim => claim.pendingOperationId !== undefined))
    .toMatchObject([{ logicalPass: 1, pendingOperationId: handle.admission.admissionId }]);
  await fixture.deliverReceipt({ nextTip: fixture.baseTipSha, finding: true });
  const retry = await fixture.awaitReview(stopped.action ?? action);
  expect(retry.exitCode, retry.stdout + retry.stderr).toBe(0);
  expect(JSON.parse(retry.stdout)).toMatchObject({ state: "findings", completion: { kind: "starting-point" },
    findings: [{ locus: "change.ts:1" }] });
  expect(await fixture.launchedProgress()).toMatchObject({ completedPasses: 1, completePasses: 1, next: 2 });
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.receiptReads()).toBe("receiptreceipt");
}, testTimeout);

it.each([
  { movement: "head", reason: "pull-request-head-changed" },
  { movement: "retarget", reason: "pull-request-base-changed" },
  { movement: "unrelated", reason: "merge-base-changed" },
  { movement: "ambiguous", reason: "merge-base-changed" },
  { movement: "earlier coverage", reason: "earlier-coverage-changed" },
  { movement: "rewind", reason: "base-tip-not-descendant" },
] as const)("refuses a receipt after $movement moves during polling", async ({ movement, reason }) => {
  const fixture = await hostedCheckout(movement === "ambiguous" ? "crisscross"
    : movement === "rewind" || movement === "earlier coverage" ? "base-advances-cleanly" : undefined);
  if (movement === "earlier coverage") await seedConcludedLocalRead(fixture);
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  await fixture.deliverReceipt(await completionMovement(fixture, movement));
  const result = await fixture.awaitReview(JSON.parse(request.stdout).action);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect.soft(JSON.parse(result.stdout)).toMatchObject({ state: "clean", completion: {
    kind: "refused-completion", countsPass: true, reason,
    ...(movement === "unrelated" || movement === "ambiguous" ? { observation: { mergeBase: { status: movement } } } : {}),
  } });
  const count = movement === "earlier coverage" ? 2 : 1;
  expect(await fixture.launchedProgress()).toMatchObject({ completePasses: count, completedPasses: count, next: count + 1 });
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.receiptReads()).toBe("receipt");
}, testTimeout);

async function completionMovement(fixture: Awaited<ReturnType<typeof hostedCheckout>>,
  movement: "head" | "retarget" | "unrelated" | "ambiguous" | "earlier coverage" | "rewind"): Promise<ReceiptChanges> {
  const { git, cwd, baseTipSha } = fixture;
  switch (movement) {
    case "head": return { headAfterReceipt: await git("commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "Move PR head") };
    case "retarget": return { baseAfterReceipt: "other-base" };
    case "unrelated": return { nextTip: await git("commit-tree", `${baseTipSha}^{tree}`, "-m", "Unrelated base") };
    case "ambiguous": {
      if (fixture.ambiguousTip === undefined) throw new Error("Missing crisscross base tip");
      return { nextTip: fixture.ambiguousTip };
    }
    case "earlier coverage": {
      await git("switch", "--detach", baseTipSha);
      await writeFile(join(cwd, "change.ts"), "export const value = false;\n");
      await git("add", "change.ts");
      await git("commit", "-m", "Edit a path from the earlier review");
      const tip = await git("rev-parse", "HEAD");
      await git("switch", branch);
      return { nextTip: tip };
    }
    case "rewind": return { nextTip: fixture.mergeBase };
  }
}

it("charges a refused completion once after reload and gives it no coverage or bar", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action } = JSON.parse(request.stdout);
  await fixture.completeOnBase("other-base");
  const first = await fixture.awaitReview(action);
  expect(first.exitCode, first.stdout + first.stderr).toBe(0);
  expect(JSON.parse(first.stdout)).toMatchObject({ state: "clean", completion: { kind: "refused-completion" } });
  expect(await fixture.awaitReview(action)).toMatchObject({ exitCode: 0 });
  const saved = await fixture.outcomes.list();
  expect.soft(saved).toMatchObject({ status: "complete", records: [{ value: { effectiveCoverage: null,
    hosted: { effectiveCoverage: null, sealedResult: { completion: { kind: "refused-completion" } } } } }] });
  const counts = await fixture.launchedProgress();
  expect.soft(counts).toMatchObject({ completedPasses: 1, completePasses: 1, next: 2 });
  expect.soft(counts?.lastComplete).toBeUndefined();
  await fixture.retargetToMain();
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ routedObligation: { state: "approval-required",
    consequence: { exhaustedPassCount: 1, nextPass: 2 } } });
}, testTimeout);

it("keeps a reservation open for a fresh read after a refused completion", async () => {
  const fixture = await hostedCheckout();
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action, handle } = JSON.parse(request.stdout);
  await fixture.completeOnBase("other-base");
  const completed = await fixture.awaitReview(action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  const { attempt } = JSON.parse(completed.stdout);
  const target = { repository, pullRequest, headSha: fixture.headSha };
  const standardReview = fixture.action.vehicle?.kind === "errand" ? fixture.action.vehicle.standardReview : undefined;
  if (standardReview === undefined) throw new Error("Expected standard Errand review terms");
  const reservation = createStandardReviewReservation({ candidateId: canonicalDigest(target), sourceId: "codex-pr",
    obligation: standardReview, repository, headSha: fixture.headSha });
  const resolveTerminalPolicy = () => resolveEvidenceBoundReviewPolicy(
    { schemaVersion: 1, lane: "standard", target, standardReview, attempts: [attempt], completedPasses: 1 },
    { sources: ["codex-pr"], maxPasses, resultReader: fixture.resultReader, dispositionStore: fixture.dispositions,
      nextPassContext: { completePasses: 1, convergence: "none", incremental: null, responseDue: false },
      confirmTarget: async current => current });
  const discharge = await projectHostedReservationDischarge({ reservation, span: [fixture.headSha], target,
    readLaneProgress: headSha => readLaneProgress(fixture.inFlight, {
      repositoryId, headSha, lane: "standard", lineage: handle.admission.lineage,
    }), resolveTerminalPolicy, resolveEarlierTerminalPolicy: resolveTerminalPolicy });
  expect(discharge).toMatchObject({ discharged: false, nextSource: "codex-pr", completedPasses: 1 });
}, testTimeout);

it("seals completion observations in the result identity and replays them", async () => {
  const fixture = await hostedCheckout();
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action } = JSON.parse(request.stdout);
  await fixture.completeOnBase();
  const first = await fixture.awaitReview(action);
  expect(first.exitCode, first.stdout + first.stderr).toBe(0);
  const { completion, hostedResultId } = JSON.parse(first.stdout);
  const saved = await fixture.outcomes.list();
  expect(saved.status).toBe("complete");
  if (saved.status !== "complete") throw new Error("Completion could not be reloaded");
  const outcome = saved.records[0]?.value;
  const seal = outcome?.hosted?.sealedResult;
  expect(seal).toMatchObject({ hostedResultId, completion });
  expect(ReviewOutcomeSchema.safeParse({ ...outcome, hosted: { ...outcome?.hosted,
    sealedResult: { ...seal, completion: { ...completion, observation: { ...completion.observation,
      baseTipSha: fixture.baseTipSha } } } } }).success).toBe(false);
  await fixture.retarget();
  await fixture.unavailableBase();
  const replay = await fixture.awaitReview(action);
  expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
  expect(JSON.parse(replay.stdout)).toEqual(JSON.parse(first.stdout));
}, testTimeout);

it("replays a hosted result with no launch or completion observation", async () => {
  const fixture = await hostedCheckout();
  const request = await fixture.request();
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action } = JSON.parse(request.stdout);
  await fixture.completeOnBase();
  const first = await fixture.awaitReview(action);
  expect(first.exitCode, first.stdout + first.stderr).toBe(0);
  const completed = JSON.parse(first.stdout);
  expect(completed.state).toBe("clean");
  expect(completed).not.toHaveProperty("completion");
  const saved = await fixture.outcomes.list();
  expect(saved).toMatchObject({ status: "complete", records: [{ value: { effectiveCoverage: "complete",
    hosted: { sealedResult: { hostedResultId: completed.hostedResultId } } } }] });
  await fixture.retarget();
  await fixture.unavailableBase();
  const replay = await fixture.awaitReview(action);
  expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
  expect(JSON.parse(replay.stdout)).toEqual(completed);
}, testTimeout);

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

it.each(["errand", "singleton"] as const)("keys the %s owner index on the request ID named by its launch", async vehicle => {
  const fixture = await hostedCheckout(undefined, maxPasses, vehicle);
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  const [saved] = await fixture.launches();
  const look = saved?.value.codeRead;
  if (look?.kind !== "hosted") throw new Error("Expected a hosted look");
  const entries = await fixture.publisher.snapshot({ root: "review-gate", namespace: "identity" });
  expect(entries.filter(entry => entry.name.startsWith("hosted-request-owner-"))).toEqual([{
    kind: "file", name: `hosted-request-owner-${look.requestId.slice("sha256:".length)}.json`,
    content: expect.stringContaining(look.requestId),
  }]);
  expect(await fixture.claims()).toContainEqual(expect.objectContaining({
    hostedReservation: look.requestId, logicalPass: look.logicalPass,
  }));
}, testTimeout);

it("admits a same-terms redo after an ended request and replays each exact launch", async () => {
  const fixture = await hostedCheckout();
  const launch = await fixture.launchInput();
  const first = requestResult(await fixture.request({ launch }));
  const firstLaunch = (await fixture.launches())[0];
  if (firstLaunch === undefined) throw new Error("Expected the first launch");
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  const completed = await fixture.awaitReview(first.action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  expect(JSON.parse(completed.stdout)).toMatchObject({ state: "clean", completion: { kind: "refused-completion" } });
  await fixture.retargetToMain();
  const redo = requestResult(await fixture.request({ launch }));
  expect(redo.handle.admission).toMatchObject({ logicalPass: 2, target: first.handle.target });
  expect(redo.handle.admission.admissionId).not.toBe(first.handle.admission.admissionId);
  const secondLaunch = (await fixture.launches()).find(record => record.value.id !== firstLaunch.value.id);
  if (secondLaunch === undefined) throw new Error("Expected the redo's launch");
  await fixture.unavailableBase();
  expect(requestResult(await fixture.request({ launchId: firstLaunch.value.id }))).toEqual(first);
  expect(requestResult(await fixture.request({ launchId: secondLaunch.value.id }))).toEqual(redo);
  expect(await fixture.dispatches()).toBe("requestrequest");
}, testTimeout);

function requestResult(result: RunCliResult) {
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  const parsed = HostedRequestResultSchema.parse(JSON.parse(result.stdout));
  if (parsed.state !== "requested") throw new Error(result.stdout);
  return parsed;
}

it("keeps a legacy terms entry readable and treats its launched redo as a new request", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const legacy = requestResult(await fixture.request());
  const index = new HostedRequestOwnerIndex(fixture.publisher);
  const terms = await index.read(repositoryId, fixture.action);
  expect(terms).toMatchObject({ phase: "admitted", logicalPass: 1 });
  expect(await fixture.launches()).toEqual([]);
  expect(requestResult(await fixture.request())).toEqual(legacy);
  await fixture.deliverReceipt({});
  const completed = await fixture.awaitReview(legacy.action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  expect(JSON.parse(completed.stdout)).toMatchObject({ state: "clean" });

  const redo = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  expect(redo.handle.admission.logicalPass).toBe(2);
  expect(await index.read(repositoryId, fixture.action)).toEqual(terms);
  expect(await fixture.dispatches()).toBe("requestrequest");
}, testTimeout);

it("completes one hosted pass at logical pass two after an older terminal failure", async () => {
  const fixture = await hostedCheckout();
  const { finished, request } = await completeAfterOlderFailure(fixture);
  expect(request.handle.admission.logicalPass).toBe(2);
  expect(finished).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  expect(await fixture.launchedProgress()).toMatchObject({ terminal: 2, completedPasses: 1, completePasses: 1, next: 3 });
  const outcomes = await fixture.outcomes.list();
  expect(outcomes).toMatchObject({ status: "complete" });
  if (outcomes.status !== "complete") throw new Error("Expected the ended requests");
  expect(outcomes.records.map(({ value }) => [value.logicalPass, value.outcome, value.retryGeneration]).sort()).toEqual([
    [1, "terminal-failure", 0], [2, "clean", 0],
  ]);
}, testTimeout);

it("admits and discharges a singleton's sparse hosted redo under its new launch", async () => {
  const fixture = await hostedCheckout(undefined, 1, "singleton");
  const { request, finished } = await completeAfterOlderFailure(fixture);
  expect(request.handle.admission.logicalPass).toBe(2);
  expect(finished).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  expect(await fixture.launchedProgress()).toMatchObject({ terminal: 2, completedPasses: 1, next: 3 });
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout), status.stdout).toMatchObject({ routedObligation: { state: "settled" } });
  const { saved } = await firstHostedLaunch(fixture);
  await fixture.unavailableBase();
  expect(requestResult(await fixture.request({ launchId: saved.value.id }))).toEqual(request);
}, testTimeout);

it("gives a singleton a fresh launch after a legacy clean result at the ceiling", async () => {
  const fixture = await hostedCheckout(undefined, 1, "singleton");
  const original = requestResult(await fixture.request());
  await fixture.deliverReceipt({});
  const completed = await fixture.awaitReview(original.action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  expect(JSON.parse(completed.stdout)).toMatchObject({ state: "clean" });
  const redo = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  expect(redo.handle.admission.logicalPass).toBe(2);
  expect(await fixture.dispatches()).toBe("requestrequest");
}, testTimeout);

it("can launch again after a hosted terminal failure and replay the original failure", async () => {
  const fixture = await hostedCheckout();
  const launch = await fixture.launchInput();
  await fixture.rejectRequest();
  const stopped = await fixture.request({ launch });
  const failure = JSON.parse(stopped.stdout);
  expect(failure).toMatchObject({ state: "terminal-failure", reason: expect.stringContaining("HTTP 422") });
  const { saved } = await firstHostedLaunch(fixture);
  await fixture.deliverReceipt({});
  const redo = requestResult(await fixture.request({ launch }));
  expect(redo.handle.admission.logicalPass).toBe(2);
  expect(JSON.parse((await fixture.request({ launchId: saved.value.id })).stdout)).toEqual(failure);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

async function completeAfterOlderFailure(fixture: Awaited<ReturnType<typeof hostedCheckout>>,
  changes: ReceiptChanges = {}) {
  await fixture.rejectRequest();
  const failed = await fixture.request();
  expect(JSON.parse(failed.stdout)).toMatchObject({ state: "terminal-failure", reason: expect.stringContaining("HTTP 422") });
  expect(await fixture.launches()).toEqual([]);
  await fixture.deliverReceipt(changes);
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const done = await fixture.awaitReview(request.action);
  expect(done.exitCode, done.stdout + done.stderr).toBe(0);
  return { request, finished: HostedAwaitCommandResultSchema.parse(JSON.parse(done.stdout)) };
}

it("offers the Errand's next logical pass at the one-pass ceiling after a refusal", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  await completeAfterOlderFailure(fixture, { baseAfterReceipt: "other-base" });
  await fixture.retargetToMain();
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ routedObligation: { state: "approval-required",
    consequence: { exhaustedPassCount: 1, nextPass: 3 },
  } });
}, testTimeout);

it("reports the hosted response at pass two with one complete pass charged", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const { finished } = await completeAfterOlderFailure(fixture, { finding: true });
  if (finished.state !== "findings" || finished.responseSourceRef === undefined) throw new Error(JSON.stringify(finished));
  const response = await fixture.respond(withReviewReport({ schemaVersion: 1,
    source: { kind: "hosted", attemptRef: finished.responseSourceRef },
    proposal: { proposedVerification: "focused", severityGatingPolicy: { minorGating: "record-only" },
      findings: finished.findings.map(finding => ({ findingId: finding.findingId, sourceVerification: "verified",
        verifiedSeverity: finding.severity, verificationRefs: ["source:change.ts:1"], disposition: "defer",
        title: "Verify the default", issue: "The default changes the public result.", rationale: "The source shows the new default.",
        recommendation: "Check the public default.", openQuestions: [] })) } }));
  expect(response.exitCode, response.stdout + response.stderr).toBe(0);
  expect(JSON.parse(response.stdout)).toMatchObject({ state: "awaiting-approval", payload: {
    provisionalPassAssessment: { admittedLogicalPass: 2, ceilingPassCount: 1, capPosition: "at-ceiling",
      positionText: expect.stringContaining("pass 2 (limit reached)") },
    approvalPolicyBinding: { completedPasses: 1 },
  } });
}, testTimeout);

it("resolves the hosted result against its logical pass and independent completed count", async () => {
  const fixture = await hostedCheckout();
  const { finished } = await completeAfterOlderFailure(fixture);
  if (finished.state !== "clean" || fixture.action.vehicle?.kind !== "errand") throw new Error(JSON.stringify(finished));
  const resolved = await fixture.resolve({ schemaVersion: 1, lane: "standard", target: fixture.action.target,
    standardReview: fixture.action.vehicle.standardReview, completedPasses: 1, attempts: [finished.attempt] });
  expect(resolved.exitCode, resolved.stdout + resolved.stderr).toBe(0);
  expect(JSON.parse(resolved.stdout)).toMatchObject({ state: "pass-complete", nextAction: "none",
    payload: { pass: 2, completedPasses: 1 },
  });
}, testTimeout);

it("admits a held additional hosted pass three on a completed count of one", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const { finished } = await completeAfterOlderFailure(fixture);
  if (finished.state !== "clean" || finished.attempt.outcome !== "clean") throw new Error(JSON.stringify(finished));
  const grant = { target: fixture.action.target, lane: "standard", completedPasses: 1, nextPass: 3,
    precedingProducerId: finished.attempt.reviewOperationId };
  const status = await fixture.status("--additional-pass", JSON.stringify(grant));
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  const { routedObligation } = JSON.parse(status.stdout);
  expect(routedObligation).toMatchObject({ state: "review-required", action: {
    additionalPassAuthorization: { ...grant, decisionKey: expect.any(String) },
  } });
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput(),
    additionalPassAuthorization: routedObligation.action.additionalPassAuthorization }));
  expect(request.handle.admission.logicalPass).toBe(3);
  expect(await createReviewDecisionPort(fixture.store, fixture.workItem).list()).toMatchObject({ status: "complete",
    records: [{ value: { choice: { kind: "extra-pass", passCount: 1,
      precondition: { kind: "additional", precedingProducerId: finished.attempt.reviewOperationId } } } }],
  });
}, testTimeout);

it("resumes the saved launch after interruption at the owner-index reservation", async () => {
  const fixture = await hostedCheckout();
  const stopped = await fixture.request({ launch: await fixture.launchInput() }, "reservation");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const [saved] = await fixture.launches();
  expect(saved?.value.codeRead).toMatchObject({ kind: "hosted", logicalPass: 1 });
  if (saved === undefined) throw new Error("Expected the launch to name the reservation");
  expect((await fixture.claims()).filter(claim => claim.hostedReservation !== undefined))
    .toMatchObject([{ logicalPass: 1, hostedReservation: expect.any(String) }]);
  expect(await fixture.dispatches()).toBe("");
  const retried = requestResult(await fixture.request({ launchId: saved.value.id }));
  expect(retried.handle.admission.logicalPass).toBe(1);
  expect(await fixture.launches()).toEqual([saved]);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

it("dispatches once after interruption at the pending hosted attempt", async () => {
  const fixture = await hostedCheckout();
  const stopped = await fixture.request({ launch: await fixture.launchInput() }, "pending");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const { saved, look } = await firstHostedLaunch(fixture);
  expect(await fixture.claims()).toEqual(expect.arrayContaining([
    expect.objectContaining({ logicalPass: look.logicalPass, pendingOperationId: expect.any(String) }),
  ]));
  expect(await fixture.dispatches()).toBe("");
  const retried = requestResult(await fixture.request({ launchId: saved.value.id }));
  expect(retried.handle.admission.logicalPass).toBe(look.logicalPass);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

async function firstHostedLaunch(fixture: Awaited<ReturnType<typeof hostedCheckout>>) {
  const [saved] = await fixture.launches();
  if (saved?.value.codeRead?.kind !== "hosted") throw new Error("Expected the saved hosted launch");
  return { saved, look: saved.value.codeRead };
}

it.each([["admission", ""], ["provider", "request"]] as const)(
  "stops without dispatching again after interruption at the hosted %s write", async (interruption, dispatches) => {
    const fixture = await hostedCheckout();
    const stopped = await fixture.request({ launch: await fixture.launchInput() }, interruption);
    expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
    const { saved, look } = await firstHostedLaunch(fixture);
    const index = new HostedRequestOwnerIndex(fixture.publisher);
    expect(await index.read(repositoryId, fixture.action, look.requestId)).toMatchObject({ phase: "admitted" });
    expect(await fixture.dispatches()).toBe(dispatches);
    const retried = await fixture.request({ launchId: saved.value.id });
    expect(retried.exitCode, retried.stdout + retried.stderr).toBe(0);
    expect(JSON.parse(retried.stdout)).toMatchObject({ state: "ambiguous-delivery", nextAction: "stop" });
    expect(await fixture.dispatches()).toBe(dispatches);
  }, testTimeout);

it("replays the durable hosted ending after interruption before cleaning up pending state", async () => {
  const fixture = await hostedCheckout();
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const { saved, look } = await firstHostedLaunch(fixture);
  await fixture.deliverReceipt({});
  const stopped = await fixture.awaitReview(request.action, "outcome");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const listing = await fixture.outcomes.list();
  if (listing.status !== "complete") throw new Error(listing.reason);
  const [outcome] = listing.records;
  expect(outcome?.value).toMatchObject({ logicalPass: 1, outcome: "clean" });
  expect(outcome === undefined ? null : reviewOutcomeLaunchRequestId(outcome.value)).toBe(look.requestId);
  await fixture.publisher.update({ root: "review-gate", namespace: "identity" },
    `hosted-request-owner-${look.requestId.slice("sha256:".length)}.json`,
    () => ({ kind: "delete", result: undefined }));
  await fixture.unavailableBase();
  expect(requestResult(await fixture.request({ launchId: saved.value.id }))).toEqual(request);
  const awaited = await fixture.awaitReview(request.action);
  expect(awaited.exitCode, awaited.stdout + awaited.stderr).toBe(0);
  expect(JSON.parse(awaited.stdout)).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  expect(await fixture.receiptReads()).toBe("receipt");
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.launchedProgress()).toMatchObject({ completedPasses: 1, terminal: 1 });
}, testTimeout);

it("reuses a launch that never reached reservation at the same head and tip", async () => {
  const fixture = await hostedCheckout();
  const stopped = await fixture.request({ launch: await fixture.launchInput() }, "before-reservation");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const { saved, look } = await firstHostedLaunch(fixture);
  expect(await fixture.claims()).toMatchObject([{ hostedIntent: look.requestId, logicalPass: look.logicalPass }]);
  const request = requestResult(await fixture.request({ launchId: saved.value.id }));
  expect(request.handle.admission.logicalPass).toBe(look.logicalPass);
  expect(await fixture.launches()).toEqual([saved]);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

it("starts a different hosted launch when the unreserved launch's base tip moved", async () => {
  const fixture = await hostedCheckout();
  const stopped = await fixture.request({ launch: await fixture.launchInput() }, "before-reservation");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const { saved, look } = await firstHostedLaunch(fixture);
  const nextTip = await fixture.advanceBase();
  const stale = await fixture.request({ launchId: saved.value.id });
  expect(stale.exitCode).toBe(1);
  expect(JSON.parse(stale.stdout)).toMatchObject({ error: { message: expect.stringContaining("head or base changed") } });
  expect(await fixture.claims()).toMatchObject([{ hostedIntent: look.requestId, logicalPass: look.logicalPass }]);
  expect(await fixture.dispatches()).toBe("");
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const current = (await fixture.launches()).find(record => record.value.id !== saved.value.id);
  expect(current?.value.codeRead).toMatchObject({ logicalPass: look.logicalPass + 1,
    admission: { observation: { baseTipSha: nextTip } } });
  expect(current?.value.codeRead?.requestId).not.toEqual(look.requestId);
  expect(request.handle.admission.logicalPass).toBe(look.logicalPass + 1);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

async function seedConcludedLocalRead(fixture: Awaited<ReturnType<typeof hostedCheckout>>, options: {
  target?: typeof fixture.readTarget; logicalPass?: number; recordedAt?: string; unlaunched?: boolean;
} = {}) {
  const { workItem, store, outcomes } = fixture;
  const target = options.target ?? fixture.readTarget;
  const outcome = ReviewOutcomeSchema.parse(localOutcome({
    target, logicalPass: options.logicalPass, vehicle: { kind: "errand", identity: slug, claimId },
    rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: target.headSha },
  }));
  await outcomes.create(outcome);
  if (options.unlaunched === true) return outcome;
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) throw new Error("Missing local request ID");
  await createReviewLaunch(store, workItem, { schemaVersion: 1, id: randomUUID(), repositoryId,
    recordedAt: options.recordedAt ?? timestamp, binding: { kind: "errand", headSha: target.headSha },
    codeRead: { kind: "local", logicalPass: outcome.logicalPass, retryGeneration: outcome.retryGeneration,
      baseTipSha: target.diffBaseSha, requestId },
  }, []);
  return outcome;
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
  const launchId = randomUUID();
  const requestId = reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId,
    logicalPass: 1, retryGeneration: 0 });
  const index = new HostedRequestOwnerIndex(publisher);
  expect(await index.reserve({ repositoryId, workItem, request: action, requestId, lineage: admission.lineage, logicalPass: 1,
    completedPassesAtAdmission: 0, oldAdmissionAbsent: async () => true, oldPassCompleted: async () => false }))
    .toBe("reserved");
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
