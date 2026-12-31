/**
 * `arc errand check` E2E.
 *
 * Exercises the built CLI end-to-end: `arc errand check` reports which in-flight
 * work units touch the target path(s), emitting the overlap facts as JSON for
 * skill consumption. This covers the real path resolution that unit tests stub.
 */
import { withReviewReport } from "../fixtures/review-report-input.js";
import { launchSizing } from "../helpers/review-protocol.js";

import { execFile } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { promisify } from "node:util";

import { describe, it, expect, beforeAll, beforeEach, afterAll, type TestContext } from "vitest";

import { CLI_PATH } from "../helpers/cli-spawn.js";
import {
  cleanupTempDir, createTempRepo,
  runArc,
  runArcAnchored,
  runArcAnchoredSequence,
  runArcWithStdin,
} from "./helpers.js";
import { advanceBaseStep, movementPaths } from "../helpers/base-advance.js";
import { resolveRealProgram, writeFakeProgram } from "../helpers/fake-program.js";
import { initializedRepository } from "../helpers/initialized-repository.js";
import {
  copyPreparedRepository,
  prepareRepositoryTemplate,
  type PreparedRepositoryTemplate,
} from "../helpers/prepared-repository.js";
import { inProcessReview, localReviewResult, type PreparedLocalReview } from "../helpers/in-process-review.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { responsePolicyRequest, responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { makeGitExec } from "../helpers/integration.js";
import { removeGitBackedDirs, trackTestDirs } from "../helpers/temp-repo.js";
import { readErrandRoutedObligation } from "../../src/scripts/review-gate/status-errand.js";
import { TransientIdentityRecordV3Schema, serializeTransientIdentityRecord } from "../../src/lib/errand/identity-record.js";
import { renderQueueSet } from "../../src/lib/inbox/queue-storage.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { selectStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { OwnerIdentitySchema, recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { readProjectIdentityBinding } from "../../src/lib/store/project-identity.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";
import { fixtureStore, stored } from "../helpers/store-session-personal-fixture.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { timeLimit } from "../helpers/time-limit.js";
import { assertEditorDocumentsProvisioned, resetEditorDocumentsProvisioning } from "./editor-document-helpers.js";
import { withResultJson } from "../helpers/review-result-reading.js";

const execFileAsync = promisify(execFile);
const inRepoEnv = { [IN_REPO_STORE_OVERRIDE]: "1" };
const refEnv = { [IN_REPO_STORE_OVERRIDE]: "" };

/** Run a git command in `cwd` and return its stdout. */
async function git(cwd: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd, env: env && { ...process.env, ...env } });
  return stdout;
}

/** Commit the staged fixture snapshot through Git plumbing, outside the workflow behavior under test. */
async function commitFixture(cwd: string, message: string): Promise<void> {
  let parent: string | null = null;
  try {
    parent = (await git(cwd, ["rev-parse", "--verify", "HEAD"])).trim();
  } catch {
    // An initialized fixture may still be on its unborn base branch.
  }
  const tree = (await git(cwd, ["write-tree"])).trim();
  const commit = (await git(cwd, [
    "commit-tree", tree, ...(parent === null ? [] : ["-p", parent]), "-m", message,
  ])).trim();
  await git(cwd, ["update-ref", "HEAD", commit, ...(parent === null ? [] : [parent])]);
}

const IDENTITY = SlugSchema.parse("test-user");
const PERSON = OwnerIdentitySchema.parse({ type: "person", name: "test-user" });
const INBOX = recordReferences["personal/inbox"](PERSON);
const QUEUE = recordReferences["personal/errand-queue"](PERSON);

/** An Errand's record, selected by its slug. */
function errandReference(slug: string) {
  return recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug }));
}

/** A work item's UID, which a person's records never carry. */
function ownerUid(owner: OwnerIdentity): string | undefined {
  return owner.type === "person" ? undefined : owner.uid;
}

/** The Errand the store holds under a slug: its record, the placement that says whether it is live, and its owner. */
async function readErrand(cwd: string, slug: string): Promise<{
  record: Record<string, unknown>; placement: string | undefined; owner: OwnerIdentity;
}> {
  const saved = await readStoreRecord(cwd, IDENTITY, errandReference(slug));
  return { record: JSON.parse(saved.content) as Record<string, unknown>, placement: saved.placement?.kind,
    owner: saved.reference.owner };
}

/** Hold one ordinary Errand record in the store, linked to its branch, as a person's earlier open left it. */
async function seedErrandRecord(cwd: string, record: { slug: string; branch: string } & Record<string, unknown>): Promise<void> {
  const parsed = TransientIdentityRecordV3Schema.parse({ ...record, owner: "test-user" });
  const project = await readProjectIdentityBinding(selectStore(createDefaultStorePorts({ checkoutRoot: cwd }), {}));
  await seedStore(cwd, IDENTITY, [{ reference: errandReference(record.slug),
    content: serializeTransientIdentityRecord(parsed), placement: { kind: "active" },
    links: { branches: [{ repository: project.id, ref: record.branch, linkedAs: "created", excluded: [] }] } }]);
}

/** Hold one Errand capture in the store's inbox, queued when a close should offer it next. */
async function seedCapture(cwd: string, title: string, id: string,
  { queued, observation }: { queued?: boolean; observation?: string } = {}): Promise<void> {
  const content = `# User Inbox\n\n## Errand\n\n### \`[ ]\` **${title}**\n\n- _Id:_ \`${id}\`\n- _Created:_ \`2026-11-01\`\n`
    + (observation === undefined ? "" : `\n- _Observation:_ ${observation}\n`);
  const queue = renderQueueSet({ reference: QUEUE, saved: null, members: [] }, [{ inbox: "personal", id }],
    new Map([[`personal:${id}`, title]])).content;
  await seedStore(cwd, IDENTITY, [{ reference: INBOX, content, expected: (await readStoreRecord(cwd, IDENTITY, INBOX)).version },
    ...(queued ? [{ reference: QUEUE, content: queue }] : [])]);
}

/** The branch an applied Errand open reports, which the store suffixes with the generation it mints. */
function openedBranch(result: unknown): string {
  const branch = (result as { identity?: { branch?: unknown } } | undefined)?.identity?.branch;
  if (typeof branch !== "string") throw new Error("The open reported no branch");
  return branch;
}

/** The specific claim that an Errand open established. */
function openedClaimId(result: unknown): string {
  const claimId = (result as { identity?: { claimId?: unknown } } | undefined)?.identity?.claimId;
  if (typeof claimId !== "string") throw new Error("The open reported no claim ID");
  return claimId;
}

/** A refused close must leave the same generation active and open. */
function expectOpenErrand(errand: Awaited<ReturnType<typeof readErrand>>, claimId: string): void {
  expect(errand).toMatchObject({ placement: "active", record: { claimId, state: "open" } });
}

/** Designate `origin` as the state remote, which only the store keeps. */
async function designateStateRemote(cwd: string, storeEnv: NodeJS.ProcessEnv): Promise<void> {
  if (storeEnv[IN_REPO_STORE_OVERRIDE]) return;
  const designated = await runArc(["store", "remote", "origin", "push"], cwd, { env: storeEnv });
  expect(designated.exitCode, designated.stderr).toBe(0);
}

/** Seed one exact v3 awaiting tail for command-boundary refusal coverage. */
async function seedAwaitingV3Errand(cwd: string, slug: string): Promise<void> {
  const headSha = (await git(cwd, ["rev-parse", "HEAD"])).trim();
  const record = {
    version: 3,
    slug,
    claimId: "c".repeat(32),
    createdAt: "2026-07-21T00:00:00.000Z",
    updatedAt: "2026-07-21T00:01:00.000Z",
    kind: "errand",
    purpose: "errand",
    intent: slug,
    branch: `chore/${slug}`,
    origin: "description",
    originEntry: null,
    state: "awaiting-merge",
    savedHead: null,
    changeRequest: {
      repositoryRef: "owner/repo",
      hostRef: "github.com",
      baseRef: "main",
      headRef: `chore/${slug}`,
      headSha,
    },
  };
  await seedErrandRecord(cwd, record);
}

/** Seed one identity-only ordinary v3 open claim whose branch is preserved in base. */
async function seedOpenV3Errand(cwd: string, slug: string, branch = `chore/${slug}`): Promise<void> {
  const headSha = (await git(cwd, ["rev-parse", "HEAD"])).trim();
  await git(cwd, ["branch", branch, headSha]);
  const record = {
    version: 3,
    slug,
    claimId: "d".repeat(32),
    createdAt: "2026-07-21T00:00:00.000Z",
    updatedAt: "2026-07-21T00:01:00.000Z",
    kind: "errand",
    purpose: "errand",
    intent: slug,
    branch,
    origin: "description",
    originEntry: null,
    state: "open",
    savedHead: null,
    changeRequest: null,
  };
  await seedErrandRecord(cwd, record);
}

/** Flip the installed config's branch.protection (default `partial`) to `full`. */
async function setFullProtection(cwd: string): Promise<void> {
  const path = join(cwd, ".arc", "system", "arc-config.yml");
  const yaml = await readFile(path, "utf-8");
  const updated = yaml.replace("branch.protection: partial", "branch.protection: full");
  if (updated === yaml) {
    throw new Error("setFullProtection: expected `branch.protection: partial` in arc-config.yml");
  }
  await writeFile(path, updated, "utf-8");
}

async function setBasePullAlways(cwd: string): Promise<void> {
  const path = join(cwd, ".arc", "system", "arc-config.yml");
  const yaml = await readFile(path, "utf-8");
  const updated = yaml.replace("session.init_pull.base: prompt", "session.init_pull.base: always");
  if (updated === yaml) throw new Error("setBasePullAlways: expected prompt base-pull policy");
  await writeFile(path, updated, "utf-8");
}

async function setPartialProtection(cwd: string): Promise<void> {
  const path = join(cwd, ".arc", "system", "arc-config.yml");
  const yaml = await readFile(path, "utf-8");
  const updated = yaml.replace("branch.protection: full", "branch.protection: partial");
  if (updated === yaml) throw new Error("setPartialProtection: expected full protection");
  await writeFile(path, updated, "utf-8");
}

async function createBareRemote(cwd: string, suffix: string, env = refEnv, trackDir?: ReturnType<typeof trackTestDirs>): Promise<string> {
  const remoteDir = `${cwd}-${suffix}.git`;
  trackDir?.(remoteDir);
  await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remoteDir], { env: { ...process.env, ...env } });
  await git(cwd, ["remote", "add", "origin", remoteDir], env);
  await git(cwd, ["push", "-u", "origin", "main"], env);
  await designateStateRemote(cwd, env);
  return remoteDir;
}

interface ReviewEnvelope {
  state: string;
  nextAction: string;
  payload: Record<string, unknown>;
}

async function invokeReview(cwd: string, command: string[], request: unknown): Promise<ReviewEnvelope> {
  const result = await runArcWithStdin(withResultJson(command), cwd, `${JSON.stringify(request)}\n`);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  return JSON.parse(result.stdout.trim()) as ReviewEnvelope;
}

interface ErrandContext {
  tmpDir: string;
}

describe("arc errand merge", () => {
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized"));
    context.tmpDir = tmpDir;
  });

  it<ErrandContext>("refuses an invalid lane through the built destructive command boundary", async ({ tmpDir }) => {
    const result = await runArcWithStdin(
      ["errand", "merge", "example", "-", "--json"],
      tmpDir,
      `${JSON.stringify({
        schemaVersion: 1,
        identity: {
          slug: "example",
          claimId: "1".repeat(32),
          branch: "chore/example",
          generation: `errand-v1/example/${"1".repeat(32)}`,
        },
        approvedTarget: {
          repository: "owner/repo",
          pullRequest: 42,
          baseRef: "main",
          headRef: "chore/example",
          headSha: "c".repeat(40),
        },
        lane: "native-auto-merge",
        mergeMethod: { method: "merge", policyFingerprint: `sha256:${"d".repeat(64)}` },
      })}\n`,
    );

    expect(result.exitCode, result.stderr || result.stdout).toBe(64);
    expect(JSON.parse(result.stdout) as unknown).toMatchObject({
      mode: "errand-merge",
      state: "refused",
      nextAction: "stop",
      reason: "invalid-input",
      lane: null,
    });
  });
});

async function createMergedGhFixture(cwd: string, slug: string, branch?: string, exactHead?: string): Promise<{
  branchFile: string;
  ghDir: string;
  remoteDir: string;
  env: { PATH: string; ARC_TEST_MERGED_BRANCH_FILE: string };
}> {
  const remoteDir = `${cwd}-${slug}-remote.git`;
  const ghDir = await mkdtemp(join(tmpdir(), "arc-gh-"));
  const branchFile = join(ghDir, "merged-branch");
  await writeFile(branchFile, branch ?? "", "utf-8");
  const headSha = exactHead ?? (await git(cwd, ["rev-parse", "HEAD"])).trim();
  const repositoryUrl = "https://github.com/owner/repo.git";
  await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remoteDir]);
  await git(cwd, ["config", `url.file://${remoteDir}.insteadOf`, repositoryUrl]);
  await git(cwd, ["remote", "add", "origin", repositoryUrl]);
  await git(cwd, ["push", "-u", "origin", "main"]);
  await designateStateRemote(cwd, refEnv);
  // The store's close also asks for the merge commit. The host reports the change's head as a fast-forward landing would.
  const exactArgs = "pr list --repo owner/repo --state merged --head $head --limit 2 --json baseRefName,headRefName,headRefOid";
  const lifecycleArgs = "pr list --repo owner/repo --state all --head $head --limit 100"
    + " --json number,state,baseRefName,headRefName,headRefOid,reviewDecision";
  const body = [
    "set -eu",
    'head=""; previous=""',
    'for argument in "$@"; do',
    '  if [ "$previous" = "--head" ]; then head="$argument"; fi',
    '  previous="$argument"',
    "done",
    'branch=$(cat "$ARC_TEST_MERGED_BRANCH_FILE")',
    'respond() {',
    '  if [ -n "$branch" ] && [ "$head" = "$branch" ]; then printf "$1" "$branch"; else printf "[]\\n"; fi',
    '}',
    'case "$*" in',
    `  "${exactArgs}") respond '[{"baseRefName":"main","headRefName":"%s","headRefOid":"${headSha}"}]\\n' ;;`,
    `  "${lifecycleArgs}") respond '[{"number":1,"state":"MERGED","baseRefName":"main","headRefName":"%s",`
      + `"headRefOid":"${headSha}","reviewDecision":"APPROVED"}]\\n' ;;`,
    `  "${lifecycleArgs},mergeCommit") respond '[{"number":1,"state":"MERGED","baseRefName":"main","headRefName":"%s",`
      + `"headRefOid":"${headSha}","reviewDecision":"APPROVED","mergeCommit":{"oid":"${headSha}"}}]\\n' ;;`,
    '  *) printf \'unexpected gh invocation: %s\\n\' "$*" >&2; exit 2 ;;',
    "esac",
    "",
  ].join("\n");
  const PATH = await writeFakeProgram(ghDir, "gh", { runtime: "shell", basePath: process.env.PATH ?? "", body });
  return { branchFile, ghDir, remoteDir, env: { PATH, ARC_TEST_MERGED_BRANCH_FILE: branchFile } };
}

/** Record the opened checkout's exact branch before subsequent steps can switch away from it. */
function recordMergedBranch(branchFile: string): { command: readonly string[] } {
  const script = "const { execFileSync } = require('node:child_process');"
    + "require('node:fs').writeFileSync(process.argv[1], execFileSync('git', ['symbolic-ref', '--short', 'HEAD']));";
  return { command: [process.execPath, "-e", script, branchFile] };
}

describe("arc errand check", () => {
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized"));
    context.tmpDir = tmpDir;
  });

  it<ErrandContext>("reports no overlap as JSON when no other work unit is in flight", async ({ tmpDir }) => {
    const result = await runArc(
      ["errand", "check", "--target", "docs/x.md", "--json"],
      tmpDir,
    );

    expect(result.exitCode).toBe(0);
    // The store's check reads its own records, which need no remote, so even with none the result is reachable.
    expect(JSON.parse(result.stdout.trim())).toEqual({ overlaps: [], warnings: [], reachable: true });
  });
});

const reviewRoutingFacts = {
  contentKind: "code-bearing",
  reviewRisk: "routine",
  changeDeterminacy: "ordinary",
  ownership: "self",
  surfaceAuthority: "ordinary",
};

const fixProposal = {
  severityGatingPolicy: { minorGating: "record-only" },
  findings: [{
    findingId: "finding-1",
    sourceVerification: "verified",
    verificationRefs: ["source:reviewed.txt:1"],
    verifiedSeverity: "major",
    disposition: "fix",
    title: "Finding title",
    issue: "The reviewer's claim.",
    rationale: "The reviewed source supports applying this fix.",
    recommendation: "Apply the fix.",
    openQuestions: [],
  }],
};

/** Approve exactly the disposition set a proposal returned. */
function approveDispositions(proposed: ReviewEnvelope) {
  const proposal = (proposed.payload as {
    proposal: {
      state: "proposed";
      dispositionSet: { targetId: string; dispositionSetId: string };
    };
  }).proposal;
  return {
    ...proposal,
    state: "approved" as const,
    approval: {
      schemaVersion: 2 as const,
      semanticsVersion: "review-gate/v2" as const,
      targetId: proposal.dispositionSet.targetId,
      dispositionSetId: proposal.dispositionSet.dispositionSetId,
      approvedBy: "test-user",
      approvedAt: "2026-08-15T21:00:00Z",
    },
  };
}

async function checkErrandFix(repository: string, from?: string) {
  const form = from === undefined ? ["increment"] : ["new-head", "--from", from];
  const result = await runArc(["check", ...form, "--json"], repository);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  return { checkResult: JSON.parse(result.stdout) };
}

/** Stage the approved fix to the reviewed change, leaving its commit to the caller. */
async function stageApprovedFix(repository: string): Promise<void> {
  await writeFile(join(repository, "reviewed.txt"), "reviewed change, fixed\n", "utf8");
  await git(repository, ["add", "reviewed.txt"]);
}

describe("arc review respond for an Errand", () => {
  const initializedShape = { kind: "plain", key: "errand-review-response-initialized-v1" } as const;
  let initializedTemplate: PreparedRepositoryTemplate | undefined;

  beforeAll(async () => {
    initializedTemplate = await prepareRepositoryTemplate(initializedShape, async () => {
      const root = await createTempRepo("arc-errand-review-response-");
      const initialized = await runArc(["init", "--yes", "--name", "errand-review"], root, {
        env: { [IN_REPO_STORE_OVERRIDE]: "" },
      });
      expect(initialized.exitCode, initialized.stderr || initialized.stdout).toBe(0);
      await setFullProtection(root);
      await git(root, ["add", "-A"]);
      await commitFixture(root, "initialize fixture");
      return root;
    });
  });

  afterAll(async () => {
    if (initializedTemplate !== undefined) await cleanupTempDir(initializedTemplate.root);
  });

  async function errandReviewLaunch(repository: string) {
    const coordinates = await Promise.all([
      git(repository, ["rev-parse", "HEAD"]), git(repository, ["merge-base", "refs/remotes/origin/main", "HEAD"]),
    ]);
    const [headSha, diffBaseSha] = coordinates.map(oid => oid.trim());
    const sizing = await invokeReview(repository, ["review", "changeset", "resolve", "-"], {
      schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main", diffBaseSha, headSha },
    });
    return { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] };
  }

  async function openReviewErrand(trackDir: ReturnType<typeof trackTestDirs>) {
    if (initializedTemplate === undefined) throw new Error("initialized Errand template is unavailable");
    const repository = trackDir(await copyPreparedRepository(initializedTemplate, initializedShape));
    await createBareRemote(repository, "review-response", refEnv, trackDir);

    const opened = await runArcAnchored([
      "errand", "open", "repair-review-state", "--json",
    ], repository, { timeout: timeLimit("derived65685ms") });
    expect(opened.exitCode, opened.stderr || opened.stdout).toBe(0);
    // In process, the review takes the Errand's stored work item, which the command line selects from its checkout.
    const invocation = { workItem: (await readErrand(repository, "repair-review-state")).owner };
    await writeFile(join(repository, "reviewed.txt"), "reviewed change\n", "utf8");
    await git(repository, ["add", "reviewed.txt"]);
    await commitFixture(repository, "add reviewed change");
    return { repository, invocation };
  }

  /** Open a full-protection Errand whose committed change carries one reviewed major finding. */
  async function errandWithReviewedFinding(trackDir: ReturnType<typeof trackTestDirs>) {
    const { repository, invocation } = await openReviewErrand(trackDir);
    const prepared = (await inProcessReview.prepare(repository, {
      schemaVersion: 1,
      evaluatorIdentity: "reviewer-1",
      routingFacts: reviewRoutingFacts,
      launch: await errandReviewLaunch(repository),
    }, invocation)).payload as unknown as PreparedLocalReview;
    await inProcessReview.attest(repository, localReviewResult(prepared, "run-findings", [{
      findingId: "finding-1",
      severity: "major",
      locus: "reviewed.txt:1",
      evidenceUrlOrId: "review:finding-1",
    }]), invocation);
    const reduced = await inProcessReview.reduce(repository, { schemaVersion: 1, operationId: prepared.operationId },
      invocation);
    const source = (reduced.payload as {
      responseSource: { kind: "attested-local"; receiptRef: string };
    }).responseSource;
    return { repository, prepared, source, invocation };
  }

  it("uses the recorded zero-pass stop before selecting an unavailable source for a required Errand review", async (context) => {
    const { repository } = await openReviewErrand(trackTestDirs(context));
    const config = join(repository, ".arc", "system", "arc-config.yml");
    const yaml = await readFile(config, "utf8");
    await writeFile(config, yaml.replace("review.standard_sources: [delegated-agent]", "review.standard_sources: [codex-pr]"));
    await git(repository, ["add", config]);
    await commitFixture(repository, "Configure a pull-request review source");
    const headSha = (await git(repository, ["rev-parse", "HEAD"])).trim();
    const fixture = responsePolicyRequestFixture({ headSha });
    const request = { ...fixture, standardReview: { ...fixture.standardReview, obligation: "required" },
      attempts: [], completedPasses: 0 };
    const resolve = () => invokeReview(repository, ["review", "resolve", "-", "--json"], request);
    expect(await resolve()).toMatchObject({ state: "awaiting-change-request" });
    const relayed = await runArcWithStdin(["review", "resolve", "-", "--json"], repository, JSON.stringify({ ...request,
      terminus: { schemaVersion: 1, semanticsVersion: "review-terminus/v1", kind: "owner-accepted",
        lane: "standard", acceptedBy: "test-user", completedPasses: 0 },
    }));
    expect(relayed.exitCode).toBe(1);
    expect(JSON.parse(relayed.stdout)).toMatchObject({ error: { code: "invalid-input" },
      remedy: { argv: ["arc", "review", "stop", "--schema"] } });
    const stop = ["review", "stop", "-", "--json"];
    const offer = await invokeReview(repository, stop, { schemaVersion: 1, action: "offer" });
    const recorded = await invokeReview(repository, stop, { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
      judgment: { mode: "owner-accepted", reason: "Proceed before opening a pull request.", covers: "The first code pass." },
    });
    expect(await resolve()).toMatchObject({ state: "owner-accepted", nextAction: "none",
      passBudget: { completePasses: 0 }, payload: {
      consumedPass: false, attemptedSources: [],
      terminus: { decisionKey: (recorded.payload.reference as { key: string }).key, completedPasses: 0 },
    } });
  }, timeLimit("derived65685ms"));

  it("preserves a local failure attested before accepting the stop", async (context) => {
    const { repository, invocation } = await openReviewErrand(trackTestDirs(context));
    const prepared = (await inProcessReview.prepare(repository, {
      schemaVersion: 1, evaluatorIdentity: "reviewer-1", routingFacts: reviewRoutingFacts, launch: await errandReviewLaunch(repository),
    }, invocation)).payload as unknown as PreparedLocalReview;
    const stop = ["review", "stop", "-", "--json"];
    const offer = await invokeReview(repository, stop, { schemaVersion: 1, action: "offer" });
    const completion = localReviewResult(prepared, "failed-run", []);
    await inProcessReview.attest(repository, { ...completion, result: {
      ...completion.result as object, status: "failed", result: null,
    } }, invocation);
    await invokeReview(repository, stop, { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
      judgment: { mode: "owner-accepted", reason: "Proceed at the current head.", covers: "The first code pass." },
    });
    const request = { ...responsePolicyRequestFixture({ headSha: prepared.target.headSha }), attempts: [], completedPasses: 0 };
    const resolve = (input = request) => invokeReview(repository, ["review", "resolve", "-", "--json"], input);
    expect(await resolve()).toMatchObject({ state: "blocked", payload: { outcome: "terminal-failure", consumedPass: false } });
    expect.soft(await resolve({ ...request, standardReview: { ...request.standardReview, obligation: "exempt" } }))
      .toMatchObject({ state: "no-op", nextAction: "none" });
    const config = join(repository, ".arc", "system", "arc-config.yml");
    await writeFile(config, (await readFile(config, "utf8")).replace("review.standard_sources: [delegated-agent]", "review.standard_sources: []"));
    expect(await resolve()).toMatchObject({ state: "blocked", payload: { outcome: "terminal-failure" } });
  }, timeLimit("derived65685ms"));

  it("persists and idempotently replays a verified fix without Candidate lineage", async (context) => {
    const { repository, source, prepared } = await errandWithReviewedFinding(trackTestDirs(context));
    const proposed = await invokeReview(repository, ["review", "respond", "-", "--json"], withReviewReport({
      schemaVersion: 1,
      source,
      proposal: fixProposal,
    }));
    const dispositions = approveDispositions(proposed);
    const policyRequest = await responsePolicyRequest(repository, source);
    await expect(invokeReview(repository, ["review", "respond", "-", "--json"], withReviewReport({
      schemaVersion: 1,
      source,
      policyRequest,
      dispositions,
    }))).resolves.toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });

    await stageApprovedFix(repository);
    const verifiedFix = await checkErrandFix(repository);
    const verifiedRequest = { schemaVersion: 1, source, policyRequest, dispositions, verifiedFix };
    const uncommitted = await runArcWithStdin(
      ["review", "respond", "-", "--json"],
      repository,
      `${JSON.stringify(withReviewReport(verifiedRequest))}\n`,
    );
    expect(uncommitted.exitCode).not.toBe(0);
    const refusal = JSON.parse(uncommitted.stdout) as { remedy: { argv: string[]; stdin: unknown } };
    expect(refusal).toMatchObject({
      error: { code: "invalid-input" },
      diagnostics: [{ code: "repository-precondition", precondition: "clean-worktree" }],
      remedy: { argv: ["arc", "review", "respond", "-"] },
    });
    expect(refusal.remedy.stdin).toEqual(verifiedRequest);

    await commitFixture(repository, "apply approved fix");
    // the project declares no checks, so only the range from the approved head proves the committed fix
    const unproven = await runArcWithStdin(refusal.remedy.argv.slice(1), repository, `${JSON.stringify(refusal.remedy.stdin)}\n`);
    expect(unproven.exitCode).not.toBe(0);
    expect(unproven.stdout + unproven.stderr).toContain(`run arc check new-head --from ${prepared.target.headSha} --json`);
    const provenRequest = { ...verifiedRequest, verifiedFix: await checkErrandFix(repository, prepared.target.headSha) };
    await expect(invokeReview(repository, refusal.remedy.argv.slice(1), provenRequest))
      .resolves.toMatchObject({ state: "errand-advanced", nextAction: "continue-review" });
    await expect(invokeReview(repository, ["review", "respond", "-", "--json"], withReviewReport(provenRequest)))
      .resolves.toMatchObject({ state: "errand-current", nextAction: "continue-review" });
  }, timeLimit("derived221684ms"));

  it("records the Owner's stop with an Errand fix and takes its head from performed review response", async (context) => {
    const { repository, source, prepared, invocation } = await errandWithReviewedFinding(trackTestDirs(context));
    const dispositions = approveDispositions(await inProcessReview.respond(repository, {
      schemaVersion: 1, source, proposal: fixProposal,
    }, invocation));
    const terms = { fixes: [{ kind: "code", dispositionSetId: dispositions.dispositionSet.dispositionSetId,
      findingIds: ["finding-1"] }], withdrawals: [] };
    const command = ["review", "stop", "-", "--json"];
    const offer = await invokeReview(repository, command, { schemaVersion: 1, action: "offer", terms });
    expect(offer).toMatchObject({ state: "offered", payload: { offer: { vehicle: "errand", passCount: 1, ...terms } } });
    const policyRequest = await responsePolicyRequest(repository, source);
    await expect(inProcessReview.respond(repository, { schemaVersion: 1, source, policyRequest, dispositions }, invocation))
      .resolves.toMatchObject({ state: "ready-to-fix" });
    const request = { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference, judgment: {
      mode: "owner-accepted", covers: "The approved fix's code read.", reason: "Take the reviewed repair without a further pass.",
    } };
    const original = await invokeReview(repository, command, request);
    expect(original).toMatchObject({ state: "owner-accepted", payload: { decision: { choice: { offer: terms } } } });
    const { headSha } = prepared.target;
    const diffBaseSha = (await git(repository, ["merge-base", "refs/remotes/origin/main", headSha])).trim();
    await stageApprovedFix(repository);
    await commitFixture(repository, "apply approved fix");
    const fixedHead = (await git(repository, ["rev-parse", "HEAD"])).trim();
    expect(await invokeReview(repository, command, request)).toMatchObject({ payload: {
      startingPoint: { diffBaseSha, headSha },
    } });
    await expect(inProcessReview.respond(repository, { schemaVersion: 1, source, policyRequest, dispositions, verifiedFix: await checkErrandFix(repository, headSha) }, invocation))
      .resolves.toMatchObject({ state: "errand-advanced" });
    await git(repository, ["commit", "--allow-empty", "--no-verify", "-m", "Unrelated head"]);
    expect(await invokeReview(repository, command, request)).toMatchObject({ state: "owner-accepted", payload: {
      reference: original.payload.reference, version: original.payload.version,
      startingPoint: { diffBaseSha, headSha: fixedHead }, decision: original.payload.decision,
    } });
    const tip = (await git(repository, ["commit-tree", `${diffBaseSha}^{tree}`, "-p", diffBaseSha, "-m", "Advance base"])).trim();
    await git(repository, ["push", "origin", `${tip}:main`]);
    const currentHead = (await git(repository, ["rev-parse", "HEAD"])).trim();
    const current = responsePolicyRequestFixture({ headSha: currentHead });
    expect(await invokeReview(repository, ["review", "resolve", "-", "--json"], { ...current, attempts: [], completedPasses: 0 }))
      .toMatchObject({ state: "owner-accepted", payload: { terminus: { decisionKey: (original.payload.reference as { key: string }).key } } });
  }, timeLimit("derived221684ms"));

  it("settles the Errand through an incremental correction pass after its verified fix", async (context) => {
    const trackDir = trackTestDirs(context);
    const { repository, prepared, source, invocation } = await errandWithReviewedFinding(trackDir);
    const dispositions = approveDispositions(await inProcessReview.respond(repository, {
      schemaVersion: 1,
      source,
      proposal: fixProposal,
    }, invocation));
    const policyRequest = await responsePolicyRequest(repository, source);
    await expect(inProcessReview.respond(repository, { schemaVersion: 1, source, policyRequest, dispositions }, invocation))
      .resolves.toMatchObject({ state: "ready-to-fix" });
    await stageApprovedFix(repository);
    await commitFixture(repository, "apply approved fix");
    await expect(inProcessReview.respond(repository, {
      schemaVersion: 1, source, policyRequest, dispositions, verifiedFix: await checkErrandFix(repository, prepared.target.headSha),
    }, invocation)).resolves.toMatchObject({ state: "errand-advanced" });

    const correctionPrepared = await invokeReview(
      repository,
      ["review", "local", "prepare", "-", "--json"],
      { schemaVersion: 1, evaluatorIdentity: "reviewer-1", routingFacts: reviewRoutingFacts,
        launch: await errandReviewLaunch(repository) },
    );
    expect(correctionPrepared).toMatchObject({ state: "ready", nextAction: "launch-review", payload: {
      reviewerPayload: { correctionScope: {
        predecessorProducerId: prepared.operationId,
        predecessorHeadSha: prepared.target.headSha,
        headSha: (await git(repository, ["rev-parse", "HEAD"])).trim(),
      } },
    } });
    const correctionPayload = correctionPrepared.payload as unknown as PreparedLocalReview;
    await expect(inProcessReview.attest(repository, localReviewResult(correctionPayload, "run-incremental-clean", []),
      invocation)).resolves.toMatchObject({ state: "attested-current", nextAction: "reduce" });
    await expect(inProcessReview.reduce(repository, { schemaVersion: 1, operationId: correctionPayload.operationId },
      invocation))
      .resolves.toMatchObject({ state: "advisory-complete", nextAction: "none" });
    await expect(invokeReview(repository, ["review", "resolve", "-", "--json"], {
      ...policyRequest,
      target: { ...policyRequest.target, headSha: correctionPayload.target.headSha },
      completedPasses: 2,
      invocation: { mode: "force", sourceId: "delegated-agent" },
      attempts: [{
        sourceId: "delegated-agent",
        outcome: "clean",
        reviewOperationId: correctionPayload.operationId,
      }],
    })).resolves.toMatchObject({
      state: "pass-complete",
      nextAction: "none",
      payload: { verifiedTerminalSignal: { coverageAdequate: true } },
    });
    await expect(readErrandRoutedObligation({
      cwd: repository,
      exec: makeGitExec(repository),
      rawExec: createRawGitExec(repository),
      target: {
        repository: policyRequest.target.repository,
        headRef: (await git(repository, ["symbolic-ref", "--short", "HEAD"])).trim(),
        headSha: correctionPayload.target.headSha,
      },
      pullRequest: 42,
      currentBaseOid: (await git(repository, ["rev-parse", "main"])).trim(),
    })).resolves.toMatchObject({ state: "settled" });
  }, timeLimit("derived221684ms"));
});

describe("arc errand JSON topology failures", () => {
  it.each([
    {
      operation: "errand-leave",
      args: ["errand", "leave", "anything", "--state", "paused", "--json"],
      code: "locus.errand-leave.topology",
    },
    {
      operation: "errand-materialize",
      args: ["errand", "materialize", "anything", "--json"],
      code: "locus.errand-materialize.topology",
    },
  ])("emits a $operation error envelope outside an ARC project", async ({ operation, args, code }) => {
    const outsideProject = await mkdtemp(join(tmpdir(), "arc-outside-project-"));
    try {
      const result = await runArc(args, outsideProject);

      expect(result.exitCode).toBe(1);
      expect(JSON.parse(result.stdout.trim())).toMatchObject({
        outcome: "error",
        operation,
        error: { code },
      });
    } finally {
      await cleanupTempDir(outsideProject);
    }
  });

  it("keeps the project-root refusal's log line off stdout so the JSON result parses", async () => {
    const outsideProject = await mkdtemp(join(tmpdir(), "arc-outside-project-"));
    try {
      const result = await runArc(["errand", "next", "--json"], outsideProject);

      expect(result.exitCode).toBe(1);
      expect(JSON.parse(result.stdout)).toMatchObject({ mode: "errand-next", state: "refused" });
      expect(result.stderr).toContain("Not inside an ARC project");
    } finally {
      await cleanupTempDir(outsideProject);
    }
  });
});

describe("arc errand leave", () => {
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized-and-committed"));
    context.tmpDir = tmpDir;
  });

  it<ErrandContext>("exposes exact foreign-generation confirmation on the owning verb", async ({ tmpDir: repository }) => {
    const result = await runArc(["errand", "leave", "--help"], repository);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("--confirm-foreign-generation <generation>");
  });

  it<ErrandContext>("refuses partial mode through the shared JSON result", async ({ tmpDir: repository }) => {
    const result = await runArc([
      "errand", "leave", "anything", "--state", "paused", "--json",
    ], repository);

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout.trim())).toMatchObject({
      outcome: "refused",
      operation: "errand-leave",
      reason: "full-protection-required",
    });
  });

  it<ErrandContext>("refuses a blank base before attempting to leave", async ({ tmpDir: repository }) => {
    await setFullProtection(repository);
    const configPath = join(repository, ".arc", "system", "arc-config.yml");
    const config = await readFile(configPath, "utf-8");
    const updated = config.replace("branch.base: main", "branch.base: '   '");
    expect(updated).not.toBe(config);
    await writeFile(configPath, updated, "utf-8");

    const result = await runArc([
      "errand", "leave", "anything", "--state", "paused", "--json",
    ], repository);

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout.trim())).toMatchObject({
      outcome: "error",
      operation: "errand-leave",
      error: { code: "locus.errand-leave.config" },
    });
    expect(result.stderr).toBe("");
  });
});

describe("arc errand open", () => {
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized-and-committed"));
    context.tmpDir = tmpDir;
  });

  it<ErrandContext>("exposes JSON output and branch-type selection", async ({ tmpDir }) => {
    const result = await runArc(["errand", "open", "--help"], tmpDir);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("--json");
    expect(result.stdout).toContain("--type <type>");
  });

  it<ErrandContext>("redirects a nested Errand open through the active Errand's leave boundary", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const remoteDir = await createBareRemote(tmpDir, "nested-open-remote");
    try {
      const opened = await runArc(["errand", "open", "first-errand", "--json"], tmpDir);
      expect(opened.exitCode, opened.stdout + opened.stderr).toBe(0);

      const refused = await runArc(["errand", "open", "blocking-errand", "--json"], tmpDir);

      expect(refused.exitCode).toBe(1);
      expect(JSON.parse(refused.stdout.trim())).toMatchObject({
        outcome: "refused",
        operation: "errand-open",
        reason: "role-conflict",
        recommendedPromptText: expect.stringMatching(
          /arc errand leave first-errand --state (?:paused|awaiting-merge) --json/u,
        ),
      });
    } finally {
      await cleanupTempDir(remoteDir);
    }
  });

  it<ErrandContext>("leaves the free primary to another session when --isolate provisions a transient", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const remoteDir = await createBareRemote(tmpDir, "isolate-remote");
    let spawnedPath: string | null = null;
    try {
      const isolated = await runArc(["errand", "open", "isolated-errand", "--isolate", "--json"], tmpDir);
      expect(isolated.exitCode, isolated.stdout + isolated.stderr).toBe(0);
      const opened = JSON.parse(isolated.stdout.trim()) as { allocation?: { checkoutPath?: unknown } };
      expect(opened).toMatchObject({
        outcome: "applied",
        operation: "errand-open",
        allocation: { kind: "spawned", checkoutPath: expect.any(String) },
      });
      spawnedPath = typeof opened.allocation?.checkoutPath === "string" ? opened.allocation.checkoutPath : null;
      expect(spawnedPath).not.toBe(tmpDir);
      expect((await git(tmpDir, ["symbolic-ref", "--short", "HEAD"])).trim()).toBe("main");

      const unisolated = await runArc(["errand", "open", "primary-errand", "--json"], tmpDir);
      expect(unisolated.exitCode, unisolated.stdout + unisolated.stderr).toBe(0);
      expect(JSON.parse(unisolated.stdout.trim())).toMatchObject({
        outcome: "applied",
        operation: "errand-open",
        allocation: { kind: "primary", checkoutPath: tmpDir },
      });
    } finally {
      if (spawnedPath !== null) {
        await git(tmpDir, ["worktree", "remove", "--force", spawnedPath]).catch(() => undefined);
      }
      await removeGitBackedDirs([spawnedPath, remoteDir].filter((path) => path !== null));
    }
  });

  it<ErrandContext>("reports an open Errand's edit to another checkout's check, never to its own", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const remoteDir = await createBareRemote(tmpDir, "errand-overlap-remote");
    let spawnedPath: string | null = null;
    try {
      const isolated = await runArc(["errand", "open", "overlapping-errand", "--isolate", "--json"], tmpDir);
      expect(isolated.exitCode, isolated.stdout + isolated.stderr).toBe(0);
      const opened = JSON.parse(isolated.stdout.trim()) as { allocation?: { checkoutPath?: unknown } };
      spawnedPath = typeof opened.allocation?.checkoutPath === "string" ? opened.allocation.checkoutPath : null;
      expect(spawnedPath).not.toBeNull();
      const errandCheckout = spawnedPath ?? "";
      await mkdir(join(errandCheckout, "docs"), { recursive: true });
      await writeFile(join(errandCheckout, "docs", "x.md"), "# Edited by the Errand\n", "utf-8");
      const branch = (await git(errandCheckout, ["symbolic-ref", "--short", "HEAD"])).trim();

      const fromPrimary = await runArc(["errand", "check", "--target", "docs/x.md", "--json"], tmpDir);
      expect(fromPrimary.exitCode, fromPrimary.stdout + fromPrimary.stderr).toBe(0);
      const primaryCheck = JSON.parse(fromPrimary.stdout.trim()) as { overlaps: Array<{ worktreePath?: string }> };
      // The store names the work item whose checkout holds the path.
      expect(primaryCheck.overlaps).toEqual([{
        branch, worktreePath: errandCheckout, matchedPaths: ["docs/x.md"], workItem: "overlapping-errand",
      }]);

      const fromErrand = await runArc(["errand", "check", "--target", "docs/x.md", "--json"], errandCheckout);
      expect(fromErrand.exitCode, fromErrand.stdout + fromErrand.stderr).toBe(0);
      expect(JSON.parse(fromErrand.stdout.trim())).toMatchObject({ overlaps: [] });
    } finally {
      if (spawnedPath !== null) {
        await git(tmpDir, ["worktree", "remove", "--force", spawnedPath]).catch(() => undefined);
      }
      await removeGitBackedDirs([spawnedPath, remoteDir].filter((path) => path !== null));
    }
  });

  it<ErrandContext>("refuses --isolate under partial protection with a retry that opens the free primary", async ({ tmpDir }) => {
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "track initialized project"]);
    const remoteDir = await createBareRemote(tmpDir, "partial-isolate-remote");
    try {
      const refused = await runArc(["errand", "open", "partial-errand", "--isolate", "--json"], tmpDir);

      expect(refused.exitCode).toBe(1);
      expect(JSON.parse(refused.stdout.trim())).toMatchObject({
        outcome: "refused",
        operation: "errand-open",
        reason: "full-protection-required",
        recommendedPromptText: expect.stringContaining("Retry without --isolate"),
      });
      expect(refused.stderr).toBe("");

      const retried = await runArc(["errand", "open", "partial-errand", "--json"], tmpDir);
      expect(retried.exitCode, retried.stdout + retried.stderr).toBe(0);
      expect(JSON.parse(retried.stdout.trim())).toMatchObject({
        outcome: "applied",
        operation: "errand-open",
        allocation: { kind: "primary", checkoutPath: tmpDir },
      });
    } finally {
      await cleanupTempDir(remoteDir);
    }
  });

  it.for([
    { operation: "errand-open", args: ["errand", "open", "bad slug", "--json"] },
    {
      operation: "errand-link",
      args: ["errand", "link", "bad slug", "--from-inbox", "Any capture", "--json"],
    },
    { operation: "errand-close", args: ["errand", "close", "bad slug", "--json"] },
  ])("returns one JSON $operation result when command input is invalid", async ({ operation, args }, context) => {
    const { tmpDir } = context as TestContext & ErrandContext;
    const result = await runArc(args, tmpDir);

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout.trim())).toMatchObject({
      outcome: "error",
      operation,
      error: { code: `locus.${operation}.input` },
    });
    expect(result.stderr).toBe("");
  });

  it<ErrandContext>("cuts a warm continuation Errand from the freshly synchronized remote base", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);
    await setBasePullAlways(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const remoteDir = await createBareRemote(tmpDir, "warm-continuation-remote");
    try {
      const first = await runArcAnchoredSequence([
        ["errand", "open", "first-warm-errand", "--json"],
        ["errand", "close", "first-warm-errand", "--json"],
      ], tmpDir);
      expect(first.exitCode, first.stdout + first.stderr).toBe(0);

      const localBase = (await git(tmpDir, ["rev-parse", "main"])).trim();
      const remoteHead = (await git(tmpDir, [
        "commit-tree", "main^{tree}", "-p", localBase, "-m", "advance remote base",
      ])).trim();
      await git(tmpDir, ["push", "origin", `${remoteHead}:refs/heads/main`]);
      expect((await git(tmpDir, ["rev-parse", "main"])).trim()).toBe(localBase);

      const continued = await runArcAnchoredSequence([
        ["errand", "open", "continued-warm-errand", "--json"],
      ], tmpDir);
      expect(continued.exitCode, continued.stdout + continued.stderr).toBe(0);
      expect((await git(tmpDir, ["branch", "--show-current"])).trim())
        .toMatch(/^chore\/continued-warm-errand-[0-9a-f]{8}$/u);
      expect((await git(tmpDir, ["rev-parse", "HEAD"])).trim()).toBe(remoteHead);
    } finally {
      await cleanupTempDir(remoteDir);
    }
  }, timeLimit("derived65685ms"));

  it<ErrandContext>("rejects unsupported branch types before mutation", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);

    const result = await runArc(["errand", "open", "new-thing", "--type", "feat"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(await git(tmpDir, ["branch", "--list", "feat/new-thing"])).toBe("");
  });
});

describe("arc errand open over the in-repo store", () => {
  // Reading an Errand through `arc status <slug>` is the in-repo store's; the store resolves the slug to the Errand's
  // record and refuses it as no work unit.
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized-and-committed", { store: "in-repo" }));
    context.tmpDir = tmpDir;
  });

  it<ErrandContext>("does not flag a just-opened errand branch as no-record-or-meta residue on status <slug>", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"], inRepoEnv);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"], inRepoEnv);
    const remoteDir = await createBareRemote(tmpDir, "status-remote", inRepoEnv);
    try {
      const opened = await runArcAnchoredSequence([
        ["errand", "open", "residue-probe", "--json"],
      ], tmpDir, { env: inRepoEnv });
      expect(opened.exitCode, opened.stdout + opened.stderr).toBe(0);
      expect(opened.results[0]).toMatchObject({
        outcome: "applied",
        operation: "errand-open",
        identity: { kind: "errand", key: "residue-probe", claimId: expect.any(String), state: "open" },
      });
      expect(JSON.parse(
        await git(tmpDir, ["cat-file", "-p", "refs/arc/user/test-user/errands:residue-probe"], inRepoEnv),
      )).toMatchObject({ version: 3, slug: "residue-probe", state: "open" });

      const status = await runArc(["status", "residue-probe", "--json"], tmpDir, { env: inRepoEnv });
      expect(status.exitCode).toBe(0);
      const payload = JSON.parse(status.stdout.trim()) as { warnings?: string[] };
      const residueWarnings = (payload.warnings ?? []).filter((line) =>
        /no errand record or active design-unit meta/i.test(line),
      );
      expect(residueWarnings).toEqual([]);
    } finally {
      await cleanupTempDir(remoteDir);
    }
  });
});

describe("tracked ROADMAP regen with errand records", () => {
  // Regenerating a tracked ROADMAP is the in-repo store's; the store keeps no ROADMAP to regenerate.
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("arc-in-git-and-committed", { store: "in-repo" }));
    context.tmpDir = tmpDir;
    await setFullProtection(tmpDir);
  });

  it<ErrandContext>("does not flag a just-opened errand branch as residue in the regen advisory", async ({ tmpDir }) => {
    await git(tmpDir, ["add", "-A"], inRepoEnv);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"], inRepoEnv);
    const remoteDir = await createBareRemote(tmpDir, "roadmap-remote", inRepoEnv);
    try {
      const opened = await runArcAnchoredSequence([
        ["errand", "open", "residue-probe", "--json"],
      ], tmpDir, { env: inRepoEnv });
      expect(opened.exitCode, opened.stdout + opened.stderr).toBe(0);
      expect(opened.results[0]).toMatchObject({
        outcome: "applied",
        operation: "errand-open",
        identity: { kind: "errand", key: "residue-probe", claimId: expect.any(String), state: "open" },
      });
      expect(JSON.parse(
        await git(tmpDir, ["cat-file", "-p", "refs/arc/user/test-user/errands:residue-probe"], inRepoEnv),
      )).toMatchObject({ version: 3, slug: "residue-probe", state: "open" });

      const stub = await runArc(
        ["stub", "advisory-probe", "--commitment", "provisional", "--priority", "P3"],
        tmpDir,
        { env: inRepoEnv },
      );
      expect(stub.exitCode).toBe(0);
      expect(stub.stdout + stub.stderr).not.toMatch(/no errand record or active design-unit meta/i);
    } finally {
      await cleanupTempDir(remoteDir);
    }
  }, timeLimit("derived65685ms"));

  it<ErrandContext>("still flags a record-less typed branch as residue (fail-safe preserved)", async ({ tmpDir }) => {
    await git(tmpDir, ["switch", "-c", "chore/no-record"], inRepoEnv);

    const stub = await runArc(
      ["stub", "advisory-probe", "--commitment", "provisional", "--priority", "P3"],
      tmpDir,
      { env: inRepoEnv },
    );
    expect(stub.exitCode).toBe(0);
    expect(stub.stdout + stub.stderr).toMatch(/no errand record or active design-unit meta/i);
  });
});

describe("arc errand close", () => {
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized-and-committed"));
    context.tmpDir = tmpDir;
  });

  it<ErrandContext>("completes a clean full-protection Errand that has no tracked change", async ({ tmpDir }) => {
    const slug = "operational-only";
    const offeredTitle = "Run the next queued Errand";
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    // The store offers the next Errand from the person's queue.
    await seedCapture(tmpDir, offeredTitle, "0a1b2c3d", { queued: true });
    const remoteDir = await createBareRemote(tmpDir, slug);
    try {
      const result = await runArcAnchoredSequence([
        ["errand", "open", slug, "--json"],
        ["errand", "close", slug, "--json"],
      ], tmpDir, { timeout: timeLimit("derived65685ms") });

      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      expect(result.results).toHaveLength(2);
      expect(result.results.at(-1)).toMatchObject({
        outcome: "applied",
        operation: "errand-close",
        recommendedPromptText: expect.stringContaining("without a tracked change"),
        nextOffer: { kind: "errand", key: "personal:0a1b2c3d", version: expect.stringMatching(/^v1:[0-9a-f]{16}$/u), parentCheckoutPath: null },
      });
      expect((await git(tmpDir, ["symbolic-ref", "--quiet", "--short", "HEAD"])).trim()).toBe("main");
      expect((await git(tmpDir, ["branch", "--list", openedBranch(result.results[0])])).trim()).toBe("");
      expect((await readErrand(tmpDir, slug)).placement).toBe("completed");
    } finally {
      await cleanupTempDir(remoteDir);
    }
  });

  it<ErrandContext>("retains the merged-change-request requirement when a full-protection Errand has a commit", async ({ tmpDir }) => {
    const slug = "tracked-change";
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const remoteDir = await createBareRemote(tmpDir, slug);
    try {
      const result = await runArcAnchoredSequence([
        ["errand", "open", slug, "--json"],
        { command: ["git", "commit", "--allow-empty", "--no-verify", "-m", "tracked errand change"] },
        ["errand", "close", slug, "--json"],
      ], tmpDir, { timeout: timeLimit("derived65685ms") });

      expect(result.exitCode).toBe(1);
      expect(result.results.at(-1)).toMatchObject({
        outcome: "refused",
        operation: "errand-close",
        reason: "change-request-unverifiable",
      });
      const branch = openedBranch(result.results[0]);
      expect(await git(tmpDir, ["branch", "--list", branch])).toContain(branch);
      expectOpenErrand(await readErrand(tmpDir, slug), openedClaimId(result.results[0]));
    } finally {
      await cleanupTempDir(remoteDir);
    }
  });

  it<ErrandContext>("closes a pushed partial Errand and releases its primary occupancy", async ({ tmpDir }) => {
    const remoteDir = `${tmpDir}-remote.git`;
    const offeredTitle = "Run the next partial-mode Errand";
    await execFileAsync("git", ["init", "--bare", remoteDir]);
    try {
      await git(tmpDir, ["add", "-A"]);
      await git(tmpDir, ["commit", "--no-verify", "-m", "track initialized project"]);
      await git(tmpDir, ["remote", "add", "origin", remoteDir]);
      await git(tmpDir, ["push", "-u", "origin", "main"]);
      // The store offers the next Errand from the person's queue.
      await seedCapture(tmpDir, offeredTitle, "0a1b2c3d", { queued: true });
      const result = await runArcAnchoredSequence([
        { command: [process.execPath, CLI_PATH, "errand", "open", "direct-fix", "--json"] },
        { command: ["git", "commit", "--allow-empty", "--no-verify", "-m", "fix direct"] },
        { command: ["git", "push", "origin", "main"] },
        { command: [process.execPath, CLI_PATH, "errand", "close", "direct-fix", "--json"] },
      ], tmpDir);

      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      const settled = result.results.at(-1);
      expect(settled).toMatchObject({
        outcome: "applied",
        operation: "errand-close",
        subject: { kind: "partial-errand", slug: "direct-fix", claimId: null },
        generation: expect.stringMatching(/^sha256:/u),
        checkoutPath: tmpDir,
        settlement: { kind: "capture", disposition: "absent", originEntry: null },
        nextOffer: { kind: "errand", key: "personal:0a1b2c3d", version: expect.stringMatching(/^v1:[0-9a-f]{16}$/u), parentCheckoutPath: null },
      });
      expect(settled).not.toHaveProperty("recordId");
      expect(settled).not.toHaveProperty("leaseId");
      expect(settled).not.toHaveProperty("sessionHomePath");
    } finally {
      await cleanupTempDir(remoteDir);
    }
  });

  it.for([
    ["merged", "2", "baseRefName,headRefName,headRefOid"],
    ["all", "100", "number,state,baseRefName,headRefName,headRefOid,reviewDecision"],
    ["all", "100", "number,state,baseRefName,headRefName,headRefOid,reviewDecision,mergeCommit"],
  ] as const)("reports only the seeded generation for PR queries with state %s (%s, %s)", async ([state, limit, fields], context) => {
    const { tmpDir } = context as TestContext & ErrandContext;
    const branch = "chore/repair-12345678";
    await seedOpenV3Errand(tmpDir, "repair", branch);
    const head = (await git(tmpDir, ["rev-parse", branch])).trim();
    const host = await createMergedGhFixture(tmpDir, "repair", branch, head);
    try {
      const query = async (headRef: string): Promise<unknown> => {
        const { stdout } = await execFileAsync("bash", [
          join(host.ghDir, "gh"), "pr", "list", "--repo", "owner/repo", "--state", state,
          "--head", headRef, "--limit", limit, "--json", fields], { cwd: tmpDir, env: { ...process.env, ...host.env } });
        return JSON.parse(stdout);
      };
      expect(await query(branch)).toMatchObject([{ headRefName: branch, headRefOid: head }]);
      expect(await query("chore/repair-deadbeef")).toEqual([]);
    } finally {
      await cleanupTempDir(host.ghDir);
      await cleanupTempDir(host.remoteDir);
    }
  });

  it<ErrandContext>("finalizes an ordinary v3 Errand from exact merged host truth", async ({ tmpDir }) => {
    const slug = "merged-v3";
    const branch = `chore/${slug}`;
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", ".arc/system/arc-config.yml"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    await seedOpenV3Errand(tmpDir, slug);
    await git(tmpDir, ["switch", branch]);
    await git(tmpDir, ["commit", "--allow-empty", "--no-verify", "-m", "tracked Errand change"]);
    const head = (await git(tmpDir, ["rev-parse", "HEAD"])).trim();
    await git(tmpDir, ["switch", "main"]);
    const host = await createMergedGhFixture(tmpDir, slug, branch, head);
    try {
      const result = await runArcAnchoredSequence([
        [
          "errand", "close", slug,
          "--confirm-foreign-generation", `errand-v1/${slug}/${"d".repeat(32)}`,
          "--json",
        ],
      ], tmpDir, { env: host.env });

      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      expect(result.results[0]).toMatchObject({ outcome: "applied", operation: "errand-close" });
      expect(await git(tmpDir, ["branch", "--list", `chore/${slug}`])).toBe("");
      expect((await readErrand(tmpDir, slug)).placement).toBe("completed");
    } finally {
      await cleanupTempDir(host.ghDir);
      await cleanupTempDir(host.remoteDir);
    }
  });

  it<ErrandContext>("prunes a stale remote-tracking ref when the merged Errand head is already gone", async ({ tmpDir }) => {
    const slug = "merged-v3-host-deleted-head";
    const branch = `chore/${slug}`;
    const trackingRef = `refs/remotes/origin/${branch}`;
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", ".arc/system/arc-config.yml"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const host = await createMergedGhFixture(tmpDir, slug, branch);
    try {
      await seedOpenV3Errand(tmpDir, slug);
      await git(tmpDir, ["push", "-u", "origin", branch]);
      await git(host.remoteDir, ["update-ref", "-d", `refs/heads/${branch}`]);
      expect((await git(tmpDir, ["show-ref", "--verify", trackingRef])).trim()).not.toBe("");
      expect((await git(tmpDir, ["ls-remote", "--heads", "origin", `refs/heads/${branch}`])).trim()).toBe("");

      const result = await runArcAnchoredSequence([
        [
          "errand", "close", slug,
          "--confirm-foreign-generation", `errand-v1/${slug}/${"d".repeat(32)}`,
          "--json",
        ],
      ], tmpDir, { env: host.env });

      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      expect(result.results[0]).toMatchObject({ outcome: "applied", operation: "errand-close" });
      expect((await git(tmpDir, ["branch", "--list", branch])).trim()).toBe("");
      await expect(git(tmpDir, ["show-ref", "--verify", trackingRef])).rejects.toThrow();
    } finally {
      await cleanupTempDir(host.ghDir);
      await cleanupTempDir(host.remoteDir);
    }
  });

  it<ErrandContext>("refuses an occupied Errand after its checkout leaves the exact branch", async ({ tmpDir }) => {
    const slug = "merged-v3-from-base";
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const host = await createMergedGhFixture(tmpDir, slug);
    try {
      const result = await runArcAnchoredSequence([
        ["errand", "open", slug, "--json"],
        recordMergedBranch(host.branchFile),
        { command: ["git", "switch", "main"] },
        ["errand", "close", slug, "--json"],
      ], tmpDir, { env: host.env, timeout: timeLimit("derived65685ms") });

      expect(result.exitCode, result.stdout + result.stderr).toBe(1);
      expect(result.results).toHaveLength(2);
      expect(result.results.at(-1)).toMatchObject({ outcome: "refused", operation: "errand-close" });
      const branch = openedBranch(result.results[0]);
      expect(await git(tmpDir, ["branch", "--list", branch])).toContain(branch);
    } finally {
      await cleanupTempDir(host.ghDir);
      await cleanupTempDir(host.remoteDir);
    }
  });

  it<ErrandContext>("settles its occupied primary checkout before terminal finalization", async ({ tmpDir }) => {
    const slug = "merged-v3-occupied-primary";
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const host = await createMergedGhFixture(tmpDir, slug);
    try {
      const result = await runArcAnchoredSequence([
        ["errand", "open", slug, "--json"],
        recordMergedBranch(host.branchFile),
        ["errand", "close", slug, "--json"],
      ], tmpDir, { env: host.env, timeout: timeLimit("derived65685ms") });

      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      expect(result.results).toHaveLength(2);
      expect(result.results.at(-1)).toMatchObject({ outcome: "applied", operation: "errand-close" });
      expect((await git(tmpDir, ["symbolic-ref", "--quiet", "--short", "HEAD"])).trim()).toBe("main");
      expect((await git(tmpDir, ["rev-parse", "--verify", "HEAD"])).trim()).toMatch(/^[0-9a-f]{40}$/u);
      expect(await git(tmpDir, ["status", "--porcelain"])).toBe("");

    } finally {
      await cleanupTempDir(host.ghDir);
      await cleanupTempDir(host.remoteDir);
    }
  });

  it<ErrandContext>("retains terminal state when its occupied checkout is dirty", async ({ tmpDir }) => {
    const slug = "merged-v3-dirty-primary";
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const host = await createMergedGhFixture(tmpDir, slug);
    try {
      const result = await runArcAnchoredSequence([
        ["errand", "open", slug, "--json"],
        recordMergedBranch(host.branchFile),
        {
          command: [
            process.execPath,
            "-e",
            `require("node:fs").writeFileSync(${JSON.stringify(join(tmpDir, "uncommitted.txt"))}, "retain me")`,
          ],
        },
        ["errand", "close", slug, "--json"],
      ], tmpDir, { env: host.env, timeout: timeLimit("derived65685ms") });

      expect(result.exitCode).toBe(1);
      expect(result.results.at(-1)).toMatchObject({
        outcome: "refused",
        operation: "errand-close",
        reason: "preservation-unproven",
      });
      expect((await git(tmpDir, ["symbolic-ref", "--quiet", "--short", "HEAD"])).trim())
        .toBe(openedBranch(result.results[0]));
      expectOpenErrand(await readErrand(tmpDir, slug), openedClaimId(result.results[0]));
    } finally {
      await cleanupTempDir(host.ghDir);
      await cleanupTempDir(host.remoteDir);
    }
  });

  it<ErrandContext>("removes its occupied spawned checkout before terminal finalization", async ({ tmpDir }) => {
    const slug = "merged-v3-occupied-spawn";
    let spawnedPath: string | null = null;
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const host = await createMergedGhFixture(tmpDir, slug);
    await git(tmpDir, ["switch", "-c", "feat/spawn-parent-unit"]);
    await seedWorkUnit(tmpDir, "spawn-parent-unit", { identity: "test-user", branch: "feat/spawn-parent-unit", bind: tmpDir,
      meta: { state: "Active", owner: "test-user", branch: "feat/spawn-parent-unit", workClass: "Light" } });
    try {
      const result = await runArcAnchoredSequence([
        ["errand", "open", slug, "--json"],
        { ...recordMergedBranch(host.branchFile), cwdFromPreviousJson: "allocation.checkoutPath" },
        { args: ["errand", "close", slug, "--json"], reuseResolvedCwd: true },
      ], tmpDir, { env: host.env, timeout: timeLimit("derived65685ms") });

      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      expect(result.results).toHaveLength(2);
      const opened = result.results[0] as { allocation?: { checkoutPath?: unknown } };
      expect(opened, JSON.stringify(result.results)).toMatchObject({
        outcome: "applied",
        operation: "errand-open",
        allocation: { kind: "spawned", checkoutPath: expect.any(String) },
      });
      spawnedPath = typeof opened.allocation?.checkoutPath === "string" ? opened.allocation.checkoutPath : null;
      expect(spawnedPath).not.toBeNull();
      expect(result.results[1], JSON.stringify(result.results)).toMatchObject({
        outcome: "applied",
        operation: "errand-close",
        subject: { kind: "errand", slug, claimId: expect.any(String) },
        checkoutPath: spawnedPath,
        parentCheckoutPath: tmpDir,
        settlement: { kind: "capture", disposition: "absent", originEntry: null },
      });
      if (spawnedPath === null) throw new Error("Errand open returned no spawned checkout path.");
      await expect(access(spawnedPath)).rejects.toMatchObject({ code: "ENOENT" });
      expect((await readErrand(tmpDir, slug)).placement).toBe("completed");
    } finally {
      if (spawnedPath !== null) {
        await git(tmpDir, ["worktree", "remove", "--force", spawnedPath]).catch(() => undefined);
      }
      await removeGitBackedDirs([spawnedPath, host.ghDir, host.remoteDir].filter((path) => path !== null));
    }
  });

  it.runIf(process.platform !== "win32")<ErrandContext>(
    "completes the close when the checkout leaves base during ref teardown",
    async ({ tmpDir }) => {
      const slug = "merged-v3-displaced-during-teardown";
      const gitDir = await mkdtemp(join(tmpdir(), "arc-e2e-git-teardown-displacement-"));
      const triggerPath = join(gitDir, "switch-after-ref-fetch");
      const blockedPath = `${triggerPath}.blocked`;
      const switchedPath = `${triggerPath}.switched`;
      const realGit = resolveRealProgram("git", process.env.PATH ?? "").split(sep).join("/");
      const body = [
        "set -eu",
        "if [ -f \"$ARC_TEST_GIT_SWITCH_TRIGGER\" ] && [ \"$#\" -eq 4 ] \\",
        "    && [ \"$1\" = fetch ] && [ \"$2\" = -- ] && [ \"$3\" = origin ]; then",
        "  case \"$4\" in",
        "    +refs/heads/$ARC_TEST_ERRAND_BRANCH:refs/arc/tmp/errand-close/*)",
        "      \"$ARC_TEST_REAL_GIT\" \"$@\"",
        "      if \"$ARC_TEST_REAL_GIT\" switch feat/displaced >/dev/null 2>&1; then",
        "        mv \"$ARC_TEST_GIT_SWITCH_TRIGGER\" \"$ARC_TEST_GIT_SWITCHED\"",
        "      else",
        "        mv \"$ARC_TEST_GIT_SWITCH_TRIGGER\" \"$ARC_TEST_GIT_SWITCH_BLOCKED\"",
        "      fi",
        "      exit 0",
        "      ;;",
        "  esac",
        "fi",
        "exec \"$ARC_TEST_REAL_GIT\" \"$@\"",
        "",
      ].join("\n");
      await setFullProtection(tmpDir);
      await git(tmpDir, ["add", "-A"]);
      await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
      await git(tmpDir, ["branch", "feat/displaced"]);
      const host = await createMergedGhFixture(tmpDir, slug);
      try {
        const PATH = await writeFakeProgram(gitDir, "git", { runtime: "shell", basePath: host.env.PATH, body });
        // The store suffixes the Errand's branch, so the wrapper is armed with the branch the open reports.
        const opened = await runArcAnchoredSequence([["errand", "open", slug, "--json"]], tmpDir,
          { env: host.env, timeout: timeLimit("derived65685ms") });
        expect(opened.exitCode, opened.stdout + opened.stderr).toBe(0);
        const branch = openedBranch(opened.results[0]);
        await writeFile(host.branchFile, branch, "utf-8");
        const result = await runArcAnchoredSequence([
          { command: ["git", "push", "-u", "origin", branch] },
          {
            command: [
              process.execPath,
              "-e",
              `require("node:fs").writeFileSync(${JSON.stringify(triggerPath)}, "")`,
            ],
          },
          ["errand", "close", slug, "--json"],
        ], tmpDir, {
          env: {
            ...host.env,
            PATH,
            ARC_TEST_GIT_SWITCH_TRIGGER: triggerPath,
            ARC_TEST_GIT_SWITCH_BLOCKED: blockedPath,
            ARC_TEST_GIT_SWITCHED: switchedPath,
            ARC_TEST_ERRAND_BRANCH: branch,
            ARC_TEST_REAL_GIT: realGit,
          },
          timeout: timeLimit("derived65685ms"),
        });

        expect(result.exitCode, result.stdout + result.stderr).toBe(0);
        expect(result.results.at(-1)).toMatchObject({ outcome: "applied", operation: "errand-close" });
        await expect(readFile(switchedPath, "utf-8")).resolves.toBe("");
        expect((await git(tmpDir, ["rev-parse", "--abbrev-ref", "HEAD"])).trim()).toBe("feat/displaced");
        expect((await git(tmpDir, ["branch", "--list", branch])).trim()).toBe("");
        expect((await git(tmpDir, ["ls-remote", "--heads", "origin", `refs/heads/${branch}`])).trim()).toBe("");
        expect((await readErrand(tmpDir, slug)).placement).toBe("completed");
      } finally {
        await cleanupTempDir(gitDir);
        await cleanupTempDir(host.ghDir);
        await cleanupTempDir(host.remoteDir);
      }
    },
  );

  it.runIf(process.platform !== "win32").for([
    { change: "a tracked change", slug: "merged-v3-switch-at-local-delete", tracked: true },
    { change: "no change", slug: "unchanged-switch-at-local-delete", tracked: false },
  ])(
    "finishes when a linked checkout switches onto the branch at its local delete, naming a restore that keeps its edits ($change)",
    async ({ slug, tracked }, context) => {
      const { tmpDir } = context as TestContext & ErrandContext;
      const linkedBranch = "feat/local-delete-race";
      const linkedDir = `${tmpDir}-local-delete-race`;
      const gitDir = await mkdtemp(join(tmpdir(), "arc-e2e-git-local-delete-switch-"));
      const triggerPath = join(gitDir, "switch-before-local-delete");
      const blockedPath = `${triggerPath}.blocked`;
      const switchedPath = `${triggerPath}.switched`;
      const realGit = resolveRealProgram("git", process.env.PATH ?? "").split(sep).join("/");
      const body = [
        "set -eu",
        "if [ -f \"$ARC_TEST_GIT_SWITCH_TRIGGER\" ] && [ \"$#\" -eq 4 ] \\",
        "    && [ \"$1\" = update-ref ] && [ \"$2\" = -d ] \\",
        "    && [ \"$3\" = refs/heads/$ARC_TEST_ERRAND_BRANCH ]; then",
        "  if \"$ARC_TEST_REAL_GIT\" -C \"$ARC_TEST_LINKED_DIR\" switch \"$ARC_TEST_ERRAND_BRANCH\" >/dev/null 2>&1; then",
        "    mv \"$ARC_TEST_GIT_SWITCH_TRIGGER\" \"$ARC_TEST_GIT_SWITCHED\"",
        "  else",
        "    mv \"$ARC_TEST_GIT_SWITCH_TRIGGER\" \"$ARC_TEST_GIT_SWITCH_BLOCKED\"",
        "  fi",
        "fi",
        "exec \"$ARC_TEST_REAL_GIT\" \"$@\"",
        "",
      ].join("\n");
      await setFullProtection(tmpDir);
      await writeFile(join(tmpDir, "notes.txt"), "base\n", "utf-8");
      await git(tmpDir, ["add", "-A"]);
      await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
      await git(tmpDir, ["branch", linkedBranch]);
      await git(tmpDir, ["worktree", "add", linkedDir, linkedBranch]);
      const baseHead = (await git(tmpDir, ["rev-parse", "HEAD"])).trim();
      const host = await createMergedGhFixture(tmpDir, slug);
      try {
        const PATH = await writeFakeProgram(gitDir, "git", { runtime: "shell", basePath: host.env.PATH, body });
        // The store suffixes the Errand's branch, so the wrapper is armed with the branch the open reports.
        const opened = await runArcAnchoredSequence([["errand", "open", slug, "--json"]], tmpDir,
          { env: host.env, timeout: timeLimit("derived65685ms") });
        expect(opened.exitCode, opened.stdout + opened.stderr).toBe(0);
        const branch = openedBranch(opened.results[0]);
        await writeFile(host.branchFile, branch, "utf-8");
        // a change on the branch takes the close down its merged path, which records the change request before any
        // delete; without one the close takes its unchanged-base path
        if (tracked) {
          await writeFile(join(tmpDir, "notes.txt"), "base\nErrand change\n", "utf-8");
          await git(tmpDir, ["commit", "-a", "--no-verify", "-m", "tracked Errand change"]);
        }
        const head = (await git(tmpDir, ["rev-parse", "HEAD"])).trim();
        const gh = join(host.ghDir, "gh");
        if (tracked) await writeFile(gh, (await readFile(gh, "utf-8")).replaceAll(baseHead, head), "utf-8");
        const result = await runArcAnchoredSequence([
          { command: ["git", "push", "-u", "origin", branch] },
          {
            command: [
              process.execPath,
              "-e",
              `require("node:fs").writeFileSync(${JSON.stringify(triggerPath)}, "")`,
            ],
          },
          ["errand", "close", slug, "--json"],
        ], tmpDir, {
          env: {
            ...host.env,
            PATH,
            ARC_TEST_GIT_SWITCH_TRIGGER: triggerPath,
            ARC_TEST_GIT_SWITCH_BLOCKED: blockedPath,
            ARC_TEST_GIT_SWITCHED: switchedPath,
            ARC_TEST_ERRAND_BRANCH: branch,
            ARC_TEST_LINKED_DIR: linkedDir,
            ARC_TEST_REAL_GIT: realGit,
          },
          timeout: timeLimit("derived65685ms"),
        });

        expect(result.exitCode, result.stdout + result.stderr).toBe(0);
        expect(result.results.at(-1)).toMatchObject({
          outcome: "applied",
          operation: "errand-close",
          recommendedPromptText: expect.stringContaining(`Run git branch ${branch} ${head} to put it back`),
        });
        await expect(readFile(switchedPath, "utf-8")).resolves.toBe("");
        // the delete left the switched checkout on the branch name with no commit behind it
        expect((await git(linkedDir, ["symbolic-ref", "--short", "HEAD"])).trim()).toBe(branch);
        expect((await git(tmpDir, ["branch", "--list", branch])).trim()).toBe("");
        expect((await git(tmpDir, ["ls-remote", "--heads", "origin", `refs/heads/${branch}`])).trim()).toBe("");
        expect((await readErrand(tmpDir, slug)).placement).toBe("completed");

        // an edit made in the displaced checkout survives the restore the close names
        const notes = join(linkedDir, "notes.txt");
        await writeFile(notes, `${await readFile(notes, "utf-8")}displaced edit\n`, "utf-8");
        await git(tmpDir, ["branch", branch, head]);
        expect((await git(linkedDir, ["rev-parse", "HEAD"])).trim()).toBe(head);
        expect((await git(linkedDir, ["diff", "--cached", "--name-only"])).trim()).toBe("");
        expect((await git(linkedDir, ["diff", "--name-only"])).trim()).toBe("notes.txt");
        await expect(readFile(notes, "utf-8")).resolves.toMatch(/displaced edit\n$/u);
      } finally {
        const removed = await git(tmpDir, ["worktree", "remove", "--force", linkedDir]).then(
          () => true, () => false,
        );
        await removeGitBackedDirs([linkedDir, gitDir, host.ghDir, host.remoteDir]);
        if (!removed) await git(tmpDir, ["worktree", "prune"]);
      }
    },
  );

  it.runIf(process.platform !== "win32")<ErrandContext>(
    "retains a merged Errand checked out by a registered linked worktree",
    async ({ tmpDir }) => {
      const slug = "merged-v3-linked-worktree-occupancy";
      const captureTitle = "Retain linked worktree occupancy";
      const linkedDir = `${tmpDir}-errand-occupancy`;
      await setFullProtection(tmpDir);
      await seedCapture(tmpDir, captureTitle, "0a1b2c3d");
      await git(tmpDir, ["add", "-A"]);
      await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
      const host = await createMergedGhFixture(tmpDir, slug);
      try {
        const opened = await runArcAnchoredSequence([
          ["errand", "open", slug, "--from-inbox", "personal:0a1b2c3d", "--json"],
        ], tmpDir, { env: host.env, timeout: timeLimit("derived65685ms") });
        expect(opened.exitCode, opened.stdout + opened.stderr).toBe(0);
        const branch = openedBranch(opened.results[0]);
        await writeFile(host.branchFile, branch, "utf-8");
        const result = await runArcAnchoredSequence([
          { command: ["git", "push", "-u", "origin", branch] },
          { command: ["git", "switch", "main"] },
          { command: ["git", "worktree", "add", linkedDir, branch] },
          ["errand", "close", slug, "--json"],
        ], tmpDir, { env: host.env, timeout: timeLimit("derived65685ms") });

        expect(result.exitCode, result.stdout + result.stderr).toBe(1);
        expect(result.results.at(-1)).toMatchObject({
          outcome: "refused", operation: "errand-close", reason: "authority-unresolved",
        });
        expect(await git(tmpDir, ["branch", "--list", branch])).toContain(branch);
        expect(await git(linkedDir, ["rev-parse", "--abbrev-ref", "HEAD"])).toContain(branch);
        const errand = await readErrand(tmpDir, slug);
        expectOpenErrand(errand, openedClaimId(opened.results[0]));
        // The open moved the capture into the Errand's description, where the refused close leaves it.
        const description = await readStoreRecord(tmpDir, IDENTITY, recordReferences["work-item/description"](errand.owner));
        expect(description.content).toContain(`**${captureTitle}**`);
      } finally {
        const removed = await git(tmpDir, ["worktree", "remove", "--force", linkedDir]).then(
          () => true, () => false,
        );
        await removeGitBackedDirs([linkedDir, host.ghDir, host.remoteDir]);
        if (!removed) await git(tmpDir, ["worktree", "prune"]);
      }
    },
  );

  it<ErrandContext>("refuses base-context finalization when the checkout marker is malformed", async ({ tmpDir }) => {
    const slug = "merged-v3-malformed-marker";
    const markerPath = join(tmpDir, ".arc", "system", ".internal", "worktree-marker.json");
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const host = await createMergedGhFixture(tmpDir, slug);
    try {
      const result = await runArcAnchoredSequence([
        ["errand", "open", slug, "--json"],
        recordMergedBranch(host.branchFile),
        { command: ["git", "switch", "main"] },
        { command: [process.execPath, "-e", `require("node:fs").writeFileSync(${JSON.stringify(markerPath)}, "{")`] },
        ["errand", "close", slug, "--json"],
      ], tmpDir, { env: host.env, timeout: timeLimit("derived65685ms") });

      expect(result.exitCode, result.stdout + result.stderr).toBe(1);
      expect(result.results.at(-1)).toMatchObject({
        outcome: "refused", operation: "errand-close", reason: "authority-unresolved",
      });
      const branch = openedBranch(result.results[0]);
      expect(await git(tmpDir, ["branch", "--list", branch])).toContain(branch);
      expectOpenErrand(await readErrand(tmpDir, slug), openedClaimId(result.results[0]));
    } finally {
      await cleanupTempDir(host.ghDir);
      await cleanupTempDir(host.remoteDir);
    }
  });

  it<ErrandContext>("refuses merged v3 finalization from outside its occupied checkout", async ({ tmpDir }) => {
    const slug = "occupied-v3";
    const observerDir = `${tmpDir}-observer`;
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    await git(tmpDir, ["branch", "feat/observer"]);
    await git(tmpDir, ["worktree", "add", observerDir, "feat/observer"]);
    const host = await createMergedGhFixture(tmpDir, slug);
    try {
      const opened = await runArcAnchoredSequence([
        ["errand", "open", slug, "--json"],
      ], tmpDir, { env: host.env });
      expect(opened.exitCode).toBe(0);
      await writeFile(host.branchFile, openedBranch(opened.results[0]), "utf-8");
      const result = await runArcAnchoredSequence([
        ["errand", "close", slug, "--json"],
      ], observerDir, { env: host.env });

      expect(result.exitCode, JSON.stringify(result.results)).toBe(1);
      expect(result.results[0]).toMatchObject({
        outcome: "confirmation-required",
        operation: "errand-close",
        subject: { kind: "errand", slug, claimId: expect.any(String) },
        generation: expect.stringMatching(new RegExp(`^errand-v1/${slug}/`, "u")),
        destructiveEffect: "close and retire this Errand",
      });
      expectOpenErrand(await readErrand(tmpDir, slug), openedClaimId(opened.results[0]));
    } finally {
      try {
        await git(tmpDir, ["worktree", "remove", "--force", observerDir]);
      } finally {
        await removeGitBackedDirs([observerDir, host.ghDir, host.remoteDir]);
      }
    }
  });

  it<ErrandContext>("is a clean no-op when no record exists for the slug", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);

    const result = await runArc(["errand", "close", "never-opened"], tmpDir);

    expect(result.exitCode).toBe(0);
  });

  it<ErrandContext>("rejects the removed --force option before mutating a v3 tail", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);
    await seedAwaitingV3Errand(tmpDir, "exact-tail");

    const result = await runArc(["errand", "close", "exact-tail", "--force", "--json"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/unknown option '--force'/u);
    expect((await readErrand(tmpDir, "exact-tail")).record).toMatchObject({ state: "awaiting-merge" });
  });

  it<ErrandContext>("refuses an awaiting v3 tail before host access when origin is absent", async ({ tmpDir }) => {
    const ghDir = await mkdtemp(join(tmpdir(), "arc-gh-unexpected-"));
    const marker = join(ghDir, "called");
    const PATH = await writeFakeProgram(ghDir, "gh", {
      runtime: "shell", basePath: process.env.PATH ?? "", body: 'printf called > "$GH_CALLED"\nexit 99\n',
    });
    await setFullProtection(tmpDir);
    await seedAwaitingV3Errand(tmpDir, "unconfigured-tail");
    try {
      const result = await runArc(
        ["errand", "close", "unconfigured-tail", "--json"],
        tmpDir,
        { env: { PATH, GH_CALLED: marker } },
      );

      expect(result.exitCode, result.stdout + result.stderr).toBe(1);
      expect(JSON.parse(result.stdout.trim())).toMatchObject({
        outcome: "refused",
        operation: "errand-close",
        reason: "change-request-unverifiable",
        recommendedPromptText: expect.stringContaining("Origin repository coordinates are unsupported"),
      });
      await expect(readFile(marker, "utf-8")).rejects.toThrow();
    } finally {
      await cleanupTempDir(ghDir);
    }
  });

  it<ErrandContext>("archives the originating capture with the Errand when opened with --from-inbox (the producer→drain leg)", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const observation = "The second receipt is missing its timestamp.";
    await seedCapture(tmpDir, "Drain me", "0a1b2c3d", { observation });
    const host = await createMergedGhFixture(tmpDir, "adopt-it");
    try {
      const sequence = await runArcAnchoredSequence([
        ["errand", "open", "adopt-it", "--from-inbox", "personal:0a1b2c3d", "--json"],
        recordMergedBranch(host.branchFile),
        ["errand", "close", "adopt-it", "--json"],
      ], tmpDir, { env: host.env });

      expect(sequence.exitCode, sequence.stdout + sequence.stderr).toBe(0);
      expect(sequence.results[0]).toMatchObject({
        outcome: "applied",
        operation: "errand-open",
        identity: { kind: "errand", key: "adopt-it", origin: "inbox", originEntry: "personal:0a1b2c3d" },
      });
      // The open moved the capture into the Errand's description, which the close archives with the Errand.
      expect(sequence.results[1]).toMatchObject({ outcome: "applied", operation: "errand-close" });
      const errand = await readErrand(tmpDir, "adopt-it");
      expect(errand).toMatchObject({ placement: "completed",
        record: { version: 3, slug: "adopt-it", origin: "inbox", originEntry: "personal:0a1b2c3d" } });
      const reference = recordReferences["work-item/description"](errand.owner);
      const description = await readStoreRecord(tmpDir, IDENTITY, reference);
      expect(description.content).toContain(observation);
      expect(description.content).toContain("- _Id:_ `0a1b2c3d`");
      expect((await readStoreRecord(tmpDir, IDENTITY, INBOX)).content).not.toContain("**Drain me**");
    } finally {
      await cleanupTempDir(host.ghDir);
      await cleanupTempDir(host.remoteDir);
    }
  });

  it<ErrandContext>("returns a JSON entry refusal for a missing link and an error for a malformed selector", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);
    await seedCapture(tmpDir, "Other capture", "0a1b2c3d");

    const missing = await runArc([
      "errand", "link", "ghost", "--from-inbox", "personal:1b2c3d4e", "--json",
    ], tmpDir);
    expect(missing.exitCode).toBe(1);
    expect(JSON.parse(missing.stdout.trim())).toMatchObject({
      outcome: "refused",
      operation: "errand-link",
      reason: "entry-gone",
      condition: expect.stringContaining("no receipt names one"),
      remedy: { text: expect.stringContaining("look for it with `arc inbox <list>`") },
    });

    // The store selects an entry only by its qualified ID.
    const malformed = await runArc([
      "errand", "link", "ghost", "--from-inbox", "Other capture", "--json",
    ], tmpDir);
    expect(malformed.exitCode).toBe(1);
    expect(JSON.parse(malformed.stdout.trim())).toMatchObject({
      outcome: "error",
      operation: "errand-link",
      error: { code: "locus.errand-link.inbox" },
    });
  });
});

describe("arc errand abandon", () => {
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized-and-committed"));
    context.tmpDir = tmpDir;
    await setFullProtection(tmpDir);
  });

  it<ErrandContext>("retires a preserved identity-only claim and reaps its zero-delta branch", async ({ tmpDir }) => {
    await seedOpenV3Errand(tmpDir, "discard");

    const result = await runArc([
      "errand", "abandon", "discard",
      "--confirm-foreign-generation", `errand-v1/discard/${"d".repeat(32)}`,
      "--json",
    ], tmpDir);

    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    expect(JSON.parse(result.stdout.trim())).toMatchObject({
      outcome: "applied",
      operation: "errand-abandon",
    });
    expect(result.stderr).toBe("");
    expect(await git(tmpDir, ["branch", "--list", "chore/discard"])).toBe("");
    expect((await readErrand(tmpDir, "discard")).placement).toBe("completed");
  });

  it<ErrandContext>("preserves a branch with a committed result outside base", async ({ tmpDir }) => {
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const remoteDir = await createBareRemote(tmpDir, "abandon-unique-remote");
    try {
      await seedOpenV3Errand(tmpDir, "discard-unique");
      const baseHead = (await git(tmpDir, ["rev-parse", "main"])).trim();
      const tree = (await git(tmpDir, ["rev-parse", "main^{tree}"])).trim();
      const uniqueHead = (await git(tmpDir, ["commit-tree", tree, "-p", baseHead, "-m", "unique errand result"])).trim();
      await git(tmpDir, ["update-ref", "refs/heads/chore/discard-unique", uniqueHead, baseHead]);
      await git(tmpDir, ["push", "origin", "chore/discard-unique"]);

      const result = await runArc([
        "errand", "abandon", "discard-unique",
        "--confirm-foreign-generation", `errand-v1/discard-unique/${"d".repeat(32)}`,
        "--json",
      ], tmpDir);
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      expect(JSON.parse(result.stdout.trim())).toMatchObject({ outcome: "applied" });
      expect(await git(tmpDir, ["rev-parse", "chore/discard-unique"])).toContain(uniqueHead);
      expect((await readErrand(tmpDir, "discard-unique")).placement).toBe("completed");
    } finally {
      await cleanupTempDir(remoteDir);
    }
  });

  it<ErrandContext>("retains the originating capture and leaves no branch residue for the next session", async ({ tmpDir }) => {
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    const remoteDir = await createBareRemote(tmpDir, "abandon-capture-remote");
    try {
      await seedCapture(tmpDir, "Discard capture", "0a1b2c3d");
      const sequence = await runArcAnchoredSequence([
        ["errand", "open", "discard-capture", "--from-inbox", "personal:0a1b2c3d", "--json"],
        ["errand", "abandon", "discard-capture", "--json"],
        ["status", "--session-init", "--json"],
      ], tmpDir);

      expect(sequence.exitCode, sequence.stdout + sequence.stderr).toBe(0);
      expect(sequence.results[1]).toMatchObject({ outcome: "applied", operation: "errand-abandon" });
      // The open moved the capture into the Errand's description, and the abandon returned it to the inbox.
      const inbox = (await readStoreRecord(tmpDir, IDENTITY, INBOX)).content;
      expect(inbox).toContain("**Discard capture**");
      expect(inbox).toContain("- _Id:_ `0a1b2c3d`");
      expect(await git(tmpDir, ["branch", "--list", "chore/discard-capture-*"])).toBe("");
      const nextSession = sequence.results[2] as {
        derivedLocusState?: { value?: { entering?: { row?: { kind?: string } } } };
        orphanBranchSweep?: { value?: { orphans?: unknown[] } };
      };
      expect(nextSession.derivedLocusState?.value?.entering?.row?.kind).toBe("free-primary");
      expect(nextSession.orphanBranchSweep?.value?.orphans).toEqual([]);
    } finally {
      await cleanupTempDir(remoteDir);
    }
  });

  it<ErrandContext>("returns one JSON error when the configured base is empty", async ({ tmpDir }) => {
    const configPath = join(tmpDir, ".arc", "system", "arc-config.yml");
    const config = await readFile(configPath, "utf-8");
    const updated = config.replace("branch.base: main", "branch.base: '   '");
    expect(updated).not.toBe(config);
    await writeFile(configPath, updated, "utf-8");

    const result = await runArc(["errand", "abandon", "discard", "--json"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout.trim())).toMatchObject({
      outcome: "error",
      operation: "errand-abandon",
      error: { code: "locus.errand-abandon.base" },
    });
    expect(result.stderr).toBe("");
  });

  it<ErrandContext>("returns one JSON error when abandon input is invalid", async ({ tmpDir }) => {
    const result = await runArc(["errand", "abandon", "bad slug", "--json"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout.trim())).toMatchObject({
      outcome: "error",
      operation: "errand-abandon",
      error: { code: "locus.errand-abandon.input" },
    });
    expect(result.stderr).toBe("");
  });

  it<ErrandContext>("abandons a clean partial Errand and releases its primary occupancy", async ({ tmpDir }) => {
    const remoteDir = `${tmpDir}-remote.git`;
    await execFileAsync("git", ["init", "--bare", remoteDir]);
    try {
      await setPartialProtection(tmpDir);
      await git(tmpDir, ["add", "-A"]);
      await git(tmpDir, ["commit", "--no-verify", "-m", "track initialized project"]);
      await git(tmpDir, ["remote", "add", "origin", remoteDir]);
      await git(tmpDir, ["push", "-u", "origin", "main"]);

      const result = await runArcAnchoredSequence([
        { command: [process.execPath, CLI_PATH, "errand", "open", "discard-direct", "--json"] },
        { command: [process.execPath, CLI_PATH, "errand", "abandon", "discard-direct", "--json"] },
      ], tmpDir);

      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      const settled = result.results.at(-1);
      expect(settled).toMatchObject({
        outcome: "applied",
        operation: "errand-abandon",
        subject: { kind: "partial-errand", slug: "discard-direct", claimId: null },
        generation: expect.stringMatching(/^sha256:/u),
        checkoutPath: tmpDir,
        settlement: { kind: "capture", disposition: "absent", originEntry: null },
      });
      expect(settled).not.toHaveProperty("recordId");
      expect(settled).not.toHaveProperty("leaseId");
      expect(settled).not.toHaveProperty("sessionHomePath");
    } finally {
      await cleanupTempDir(remoteDir);
    }
  });
});

describe("arc errand retire", () => {
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized-and-committed"));
    context.tmpDir = tmpDir;
  });

  it<ErrandContext>("is no longer a registered independent identity transition", async ({ tmpDir }) => {
    const result = await runArc(["errand", "retire", "anything"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toContain("unknown command 'retire'");
  });
});

describe("arc errand promote", () => {
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized-and-committed"));
    context.tmpDir = tmpDir;
  });

  it<ErrandContext>("exposes exact foreign-generation confirmation on promotion", async ({ tmpDir }) => {
    const result = await runArc(["errand", "promote", "--help"], tmpDir);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("--confirm-foreign-generation <generation>");
  });

  it<ErrandContext>("refuses under partial protection", async ({ tmpDir }) => {
    const result = await runArc(["errand", "promote", "anything", "--floor", "scale", "--json"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout.trim())).toMatchObject({
      outcome: "refused",
      operation: "errand-promote",
      reason: "full-protection-required",
    });
  });

  it<ErrandContext>("requires --floor — the crossed floor is the agent's judgment", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);

    const result = await runArc(["errand", "promote", "growing", "--name", "growth"], tmpDir);

    expect(result.exitCode).toBe(1);
  });

  it<ErrandContext>("returns one typed JSON error when --floor is missing", async ({ tmpDir }) => {
    await setFullProtection(tmpDir);

    const result = await runArc(["errand", "promote", "growing", "--name", "growth", "--json"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toBe("");
    const lines = result.stdout.trim().split(/\r?\n/u);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      outcome: "error",
      operation: "errand-promote",
      error: { code: "locus.errand-promote.input" },
    });
  });

  it<ErrandContext>("settles its promotion in one write, keeping the checkout for the new work unit", async (context) => {
    const { tmpDir } = context;
    const trackDir = trackTestDirs(context);
    const slug = "growing";
    const markerPath = join(tmpDir, ".arc", "system", ".internal", "worktree-marker.json");
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    await createBareRemote(tmpDir, "promotion", refEnv, trackDir);
    await resetEditorDocumentsProvisioning(tmpDir);

    const opened = await runArcAnchoredSequence([["errand", "open", slug, "--json"]], tmpDir, { timeout: timeLimit("derived65685ms") });
    expect(opened.exitCode, opened.stdout + opened.stderr).toBe(0);
    const errand = await readErrand(tmpDir, slug);
    const store = fixtureStore(tmpDir, IDENTITY);
    const from = stored(await store.version());
    const promoted = await runArcAnchored(
      ["errand", "promote", slug, "--name", "growth", "--type", "feat", "--floor", "scale", "--json"],
      tmpDir, { timeout: timeLimit("derived65685ms") },
    );
    const to = stored(await store.version());

    expect(promoted.exitCode, promoted.stdout + promoted.stderr).toBe(0);
    await assertEditorDocumentsProvisioned(tmpDir);
    expect(JSON.parse(promoted.stdout)).toMatchObject({
      outcome: "applied",
      operation: "errand-promote",
      subject: { kind: "errand", slug, claimId: expect.any(String) },
      generation: expect.stringMatching(/^errand-v1\/growing\/[a-f0-9]{32}$/u),
      branch: "feat/growth",
      metaPath: ".arc/active/current/meta-growth.md",
      checkoutPath: tmpDir,
      allocation: "primary",
      settlement: { state: "settled", identity: "retired" },
    });
    // The store promotes the Errand's own work item, whose checkout passes to the new work unit.
    const reference = recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "growth" }));
    const meta = await readStoreRecord(tmpDir, IDENTITY, reference);
    const uid = ownerUid(errand.owner);
    expect(uid).toEqual(expect.any(String));
    expect(ownerUid(meta.reference.owner)).toBe(uid);
    expect(meta.placement?.kind).toBe("active");
    const changes = stored(await store.changes({ from, to }));
    const receipt = `errand-v1/${slug}/${openedClaimId(opened.results[0])}`;
    expect(changes).toContainEqual(expect.objectContaining({
      reference: meta.reference,
      content: expect.stringContaining(`- **Promotion Receipt:** \`${receipt}\``),
      provenance: expect.objectContaining({ verb: "errand-promote", lifecycleAction: "promote" }),
    }));
    const batches = new Set(changes.map(({ provenance }) => "batchId" in provenance ? provenance.batchId : undefined));
    expect([...batches]).toEqual([expect.any(String)]);
    expect(JSON.parse(await readFile(markerPath, "utf-8"))).toMatchObject({
      createdFor: { kind: "work-unit", name: "growth", uid },
    });
    expect((await git(tmpDir, ["branch", "--show-current"])).trim()).toBe("feat/growth");
  });
});

describe("arc errand promote over the in-repo store", () => {
  // Committing a promotion's receipt before retiring the Errand is the in-repo store's; the store settles in its write.
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized-and-committed", { store: "in-repo" }));
    context.tmpDir = tmpDir;
  });

  it<ErrandContext>("commits its exact receipt before retiring identity and primary occupancy", async (context) => {
    const { tmpDir } = context;
    const trackDir = trackTestDirs(context);
    const slug = "growing";
    const promote = [
      "errand", "promote", slug, "--name", "growth", "--type", "feat", "--floor", "scale", "--json",
    ];
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", "-A"], inRepoEnv);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"], inRepoEnv);
    await createBareRemote(tmpDir, "promotion", inRepoEnv, trackDir);
    await resetEditorDocumentsProvisioning(tmpDir);

    const prepared = await runArcAnchoredSequence([
      ["errand", "open", slug, "--json"],
      { args: promote, cwdFromPreviousJson: "allocation.checkoutPath" },
    ], tmpDir, { env: inRepoEnv, timeout: timeLimit("derived65685ms") });

    expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
    await assertEditorDocumentsProvisioned(tmpDir);
    expect(prepared.results).toHaveLength(2);
    const first = prepared.results[1] as {
      checkoutPath?: unknown;
      metaPath?: unknown;
      subject?: unknown;
      generation?: unknown;
    };
    expect(first).toMatchObject({
      outcome: "applied",
      operation: "errand-promote",
      subject: { kind: "errand", slug, claimId: expect.any(String) },
      generation: expect.stringMatching(/^errand-v1\/growing\/[a-f0-9]{32}$/u),
      branch: "feat/growth",
      metaPath: ".arc/active/meta-growth.md",
      checkoutPath: tmpDir,
      allocation: "primary",
      settlement: { state: "commit-required", identity: "retained" },
    });
    expect(first).not.toHaveProperty("recordId");
    expect(first).not.toHaveProperty("activeLocusPath");
    if (typeof first.checkoutPath !== "string" || typeof first.metaPath !== "string") {
      throw new Error("Promotion preparation returned no exact checkout/meta path.");
    }
    await git(first.checkoutPath, ["add", first.metaPath], inRepoEnv);
    await git(first.checkoutPath, ["commit", "--no-verify", "-m", "commit promotion receipt"], inRepoEnv);

    const replay = await runArcAnchored(promote, first.checkoutPath, { env: inRepoEnv, timeout: timeLimit("derived65685ms") });
    expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
    const settled = JSON.parse(replay.stdout);
    expect(settled).toMatchObject({
      outcome: "applied",
      operation: "errand-promote",
      subject: first.subject,
      generation: first.generation,
      branch: "feat/growth",
      metaPath: first.metaPath,
      checkoutPath: first.checkoutPath,
      allocation: "primary",
      settlement: { state: "settled", identity: "retired" },
    });
    await expect(access(join(tmpDir, ".arc", "system", ".internal", "worktree-marker.json")))
      .rejects.toMatchObject({ code: "ENOENT" });
    await expect(git(tmpDir, ["cat-file", "-p", `refs/arc/user/test-user/errands:${slug}`], inRepoEnv))
      .rejects.toThrow();
  });
});

describe("the Errand close boundary after the base advances", () => {
  beforeEach<ErrandContext>(async (context) => {
    const trackDir = trackTestDirs(context);
    const tmpDir = trackDir(await initializedRepository("initialized-and-committed"));
    context.tmpDir = tmpDir;
  });

  /**
   * An ordinary Errand standing at its close boundary, its change request merged at the exact head.
   *
   * The branch carries a commit, which is what puts the close on its ordinary path: the base pin sits behind a
   * no-op shortcut that only an Errand level with its base ever reaches.
   */
  async function errandAwaitingClose(tmpDir: string, slug: string): Promise<{
    ghDir: string;
    remoteDir: string;
    env: Record<string, string>;
  }> {
    await setFullProtection(tmpDir);
    await git(tmpDir, ["add", ".arc/system/arc-config.yml"]);
    await git(tmpDir, ["commit", "--no-verify", "-m", "enable full protection"]);
    await seedOpenV3Errand(tmpDir, slug);
    await git(tmpDir, ["switch", `chore/${slug}`]);
    await git(tmpDir, ["commit", "--allow-empty", "--no-verify", "-m", "tracked Errand change"]);
    const head = (await git(tmpDir, ["rev-parse", "HEAD"])).trim();
    await git(tmpDir, ["switch", "main"]);
    return await createMergedGhFixture(tmpDir, slug, `chore/${slug}`, head);
  }

  function closeArgs(slug: string): readonly string[] {
    return [
      "errand", "close", slug,
      "--confirm-foreign-generation", `errand-v1/${slug}/${"d".repeat(32)}`,
      "--json",
    ];
  }

  it<ErrandContext>("closes the Errand after an advance sharing no path with it", async ({ tmpDir }) => {
    const slug = "close-base-advanced";
    const host = await errandAwaitingClose(tmpDir, slug);
    const before = await git(tmpDir, ["rev-parse", "refs/remotes/origin/main"]);
    try {
      // The advance is its own step ahead of the close. The sequence joins steps with `&&`, so it completes
      // before the close begins rather than interleaving with it — the close reads its precondition inside
      // itself, and the lane runs under one shell, so this is the closest the arrangement reaches.
      const result = await runArcAnchoredSequence([
        advanceBaseStep({ cwd: tmpDir, paths: movementPaths("disjoint", slug).base }),
        closeArgs(slug),
      ], tmpDir, { env: host.env });

      expect(await git(host.remoteDir, ["rev-parse", "refs/heads/main"])).not.toBe(before);
      expect(result.exitCode, result.stdout + result.stderr).toBe(0);
      expect(result.results.at(-1)).toMatchObject({ outcome: "applied", operation: "errand-close" });
      expect(await git(tmpDir, ["branch", "--list", `chore/${slug}`])).toBe("");
    } finally {
      await cleanupTempDir(host.ghDir);
      await cleanupTempDir(host.remoteDir);
    }
  });
});
