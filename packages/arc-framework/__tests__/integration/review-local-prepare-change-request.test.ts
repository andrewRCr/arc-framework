/** Local preparation reports exact change-request observations from Git and GitHub processes */
import { mkdir, writeFile } from "node:fs/promises";
import { launchSizing } from "../helpers/review-protocol.js";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it, onTestFinished } from "vitest";
import {
  handleReviewChunkingResolve, handleReviewLaneRead, handleReviewLocalAttest, handleReviewLocalPrepare, handleReviewResolve,
} from "../../src/handlers/review.js";
import type { ReviewHandlerBoundary } from "../../src/handlers/review-handler.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { isGitProcessError, type GitProcessError } from "../../src/lib/git/process-error.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import type { ChangeRequestCandidate } from "../../src/scripts/review-gate/change-request.js";
import { readLaneProgress } from "../../src/scripts/review-gate/lane-progress.js";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { readReviewLane } from "../../src/scripts/review-gate/runtime/lane-read-composition.js";
import { singletonPublicationLineage } from "../../src/scripts/review-gate/runtime/singleton-publication.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { timeLimit } from "../helpers/time-limit.js";

const projectId = "123e4567-e89b-42d3-a456-426614174099";
const branch = "topic/exact-review";
const originUrl = "https://github.com/owner/repository.git";
const hostDiagnostic = "HTTP 503: pull request listing unavailable";
const routingFacts = { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
  ownership: "self", surfaceAuthority: "ordinary" } as const;
const prepareRequest = { schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts };

interface CommandResult { exitCode: number; value: unknown }

async function fixture({ failAncestry = false } = {}) {
  const harness = await createReviewRepositoryHarness();
  onTestFinished(harness.cleanup);
  const { cwd, exec: run } = harness.native;
  const git = async (...args: string[]) => (await run("git", args, { cwd })).stdout.trim();
  await git("config", `url.${harness.origin}.insteadOf`, originUrl);
  await git("remote", "set-url", "origin", originUrl);
  await git("config", "arc.identity", "andrew");
  await harness.reference.seedProject(projectId);
  const primary = await harness.reference.seedMeta("example", {
    owner: "andrew", branch: null, workClass: "Light", design: ["spec-example.md"], taskList: "tasks-example.md",
  },
    { kind: "active" }, { branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }] });
  const config = join(cwd, ".arc/system/arc-config.yml");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  const setSources = (sources: "[delegated-agent]" | "[]") =>
    writeFile(config, `branch.base: main\nreview.standard_sources: ${sources}\nreview.standard_max_passes: 4\n`);
  await setSources("[delegated-agent]");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure local review");
  const base = await git("rev-parse", "HEAD");
  await git("push", "origin", "main");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "example.ts"), "export const value = 1;\n");
  await git("add", "example.ts");
  await git("commit", "-m", "Implement example");
  const head = await git("rev-parse", "HEAD");
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: "2026-10-20T15:00:00Z",
    createdFor: { kind: "work-unit", name: "example" } });
  const owner = primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a singleton generation");
  const gh = join(cwd, ".git", "gh.cjs");
  let ancestryFailure: GitProcessError | undefined;
  const exec: GitExec = async (command, args, options) => {
    if (command === "gh") return run(process.execPath, [gh, ...args], options);
    // origin has the older PR head, so its merge-base process cannot read the unpushed commit
    if (failAncestry && command === "git" && args[0] === "merge-base" && args[1] === "--is-ancestor") {
      try {
        return await run(command, args, { ...options, cwd: harness.origin });
      } catch (error) {
        if (isGitProcessError(error)) ancestryFailure = error;
        throw error;
      }
    }
    return run(command, args, options);
  };
  const invocation = { ...harness.native, exec };
  type Handler = (source: string, boundary: ReviewHandlerBoundary, context: undefined,
    options: typeof invocation) => Promise<void>;
  const invoke = async (handler: Handler, request: unknown): Promise<CommandResult> => {
    const output: string[] = [];
    let exitCode = 0;
    await handler("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
      write: text => output.push(text), setExitCode: code => { exitCode = code; } }, undefined, invocation);
    return { exitCode, value: JSON.parse(output.join("")) as unknown };
  };
  const readLane = () => invoke((source, boundary) => handleReviewLaneRead(source, {
    ...boundary, read: (request, root) => readReviewLane(request, { ...invocation, cwd: root }),
  }), { schemaVersion: 1 });
  const hostScript = (body: string, fork?: ChangeRequestCandidate) => writeFile(gh, "const args = process.argv.slice(2);\n"
    + "if (args[0] === 'pr' && args[1] === 'list' && args.includes('owner/repository')) {\n" + body
    + (fork === undefined ? "" : `} else if (args[0] === 'pr' && args[1] === 'view' && args[2] === ${JSON.stringify(fork.url)}) {\n`
      + `console.log(JSON.stringify(${JSON.stringify({ ...fork, isCrossRepository: true })}));\n`)
    + "} else { console.error('Unexpected GitHub invocation', args); process.exit(2); }\n");
  const failHost = () => hostScript(`console.error(${JSON.stringify(hostDiagnostic)}); process.exitCode = 1;\n`);
  const listPullRequests = (candidates: readonly ChangeRequestCandidate[], fork?: ChangeRequestCandidate) =>
    hostScript(`console.log(JSON.stringify(${JSON.stringify(candidates)}));\n`, fork);
  const { family } = createReviewCompositionContext({ ...invocation, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected native review records");
  const lineage = singletonPublicationLineage(owner.uid, head);
  const progress = () => readLaneProgress(family.ports.inFlight, { lane: "standard", repositoryId: projectId, headSha: head, lineage });
  const recordExtraPass = () => family.ports.decisions.create({ schemaVersion: 1,
    subject: { lineage, headSha: head, subjectDigest: null }, lane: "standard",
    choice: { kind: "extra-pass", passCount: 4, precondition: { kind: "ceiling",
      targetBinding: { kind: "policy-target", repository: "owner/repository", pullRequest: null } } },
    decidedBy: "andrew", decidedAt: "2026-10-20T15:05:00Z", basis: null });
  const sizeLaunch = async () => {
    await harness.reference.seed(recordReferences["work-item/spec"](owner), "# Example\n");
    await harness.reference.seed(recordReferences["work-item/task-list"](owner),
      "# Task List\n\n- **Design:** spec-example.md\n\n## Success Criteria\n\n- [x] The example exports its value.\n");
    const sizing = await invoke(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true,
      target: { kind: "change-set", headSha: head, diffBaseSha: base, baseRef: "main" } });
    expect(sizing.exitCode).toBe(0);
    return { schemaVersion: 1, ...launchSizing(sizing.value), purpose: "criteria-walk", criteriaReaderUnavailable: true,
      marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "source:example.ts", deviation: null }] };
  };
  let launched: ReturnType<typeof sizeLaunch> | undefined;
  const launch = () => launched ??= sizeLaunch();
  const unbindHost = () => git("remote", "set-url", "origin", pathToFileURL(harness.origin).href);
  return { base, head, git, failHost, listPullRequests, setSources, progress, recordExtraPass, invoke, readLane, unbindHost,
    ancestryFailure: () => ancestryFailure,
    prepare: async () => invoke(handleReviewLocalPrepare, { ...prepareRequest, launch: await launch() }) };
}

const hostChecks = /authenticated gh[\s\S]*origin is reachable[\s\S]*commits[\s\S]*local repository[\s\S]*review\.standard_sources: \[\][\s\S]*review under way[\s\S]*stop observes[\s\S]*stored hosted reservation/u;
const anyHostChecks = /authenticated gh|origin is reachable|local repository|review\.standard_sources/u;

function pullRequest(head: string, number = 42, baseRefName = "main"): ChangeRequestCandidate {
  return { number, url: `https://github.com/owner/repository/pull/${number}`, state: "OPEN", baseRefName,
    headRefName: branch, headRefOid: head };
}

function expectInvalidInput({ exitCode, value }: CommandResult) {
  expect(exitCode).toBe(1);
  expect(value).not.toHaveProperty("remedy");
  expect.soft(value).toHaveProperty("error.code", "invalid-input");
}

function expectHostFailure(refusal: CommandResult, detail: string) {
  expectInvalidInput(refusal);
  expect.soft(refusal.value).toHaveProperty("error.message", expect.stringContaining("host-failure"));
  expect.soft(refusal.value).toHaveProperty("error.message", expect.stringContaining(detail));
  expect(refusal.value).toHaveProperty("error.message", expect.stringMatching(hostChecks));
}

it("reports a failed host lookup with its diagnostic and recovery checks", async () => {
  const review = await fixture();
  await review.failHost();
  expectHostFailure(await review.prepare(), hostDiagnostic);
}, timeLimit("derived43790ms"));

it("reports a failed merge-base process after GitHub returned the open pull request", async () => {
  const review = await fixture({ failAncestry: true });
  await review.git("push", "origin", `${review.base}:refs/heads/${branch}`);
  await review.listPullRequests([pullRequest(review.base)]);
  const refusal = await review.prepare();
  const failure = review.ancestryFailure();
  expect(failure).toMatchObject({ exitCode: 128, stderr: expect.stringContaining(review.head) });
  if (failure === undefined) throw new Error("Expected the merge-base process to fail");
  expectHostFailure(refusal, failure.message);
  await review.git("push", "origin", branch);
  await review.listPullRequests([pullRequest(review.head)]);
  expect(await review.prepare()).toMatchObject({ exitCode: 0, value: { state: "ready", nextAction: "launch-review" } });
}, timeLimit("derived43790ms"));

it("admits exactly one pass after repairing a host lookup with no open pull request", async () => {
  const review = await fixture();
  await review.failHost();
  const refusal = await review.prepare();
  expect(await review.progress()).toEqual({ status: "unrecorded" });
  await review.listPullRequests([]);
  const prepared = await review.prepare();
  expect(prepared).toMatchObject({ exitCode: 0, value: { state: "ready", nextAction: "launch-review" } });
  const envelope = LocalPrepareCommandEnvelopeSchema.parse(prepared.value);
  if (envelope.state !== "ready") throw new Error("Expected a local admission");
  expect(await review.progress()).toMatchObject({ status: "recorded", completedPasses: 0,
    attempts: [{ attemptId: envelope.payload.operationId, outcome: "pending", logicalPass: 1 }] });
  expectHostFailure(refusal, hostDiagnostic);
}, timeLimit("derived43790ms"));

it("settles the review step after turning standard review off following a host refusal", async () => {
  const review = await fixture();
  const target = { repository: "owner/repository", pullRequest: null, headSha: review.head };
  const request = { schemaVersion: 1, lane: "standard", target, scopeSelection: { mode: "whole-target", target },
    standardReview: projectStandardReviewObligation(resolveReviewRouting({ ...routingFacts, changeSetState: "known" }).decision),
    completedPasses: 0, attempts: [] };
  expect(await review.invoke(handleReviewResolve, request)).toMatchObject({ exitCode: 0,
    value: { state: "ready", nextAction: "local-prepare" } });
  await review.failHost();
  const refusal = await review.prepare();
  await review.setSources("[]");
  expect(await review.invoke(handleReviewResolve, request)).toMatchObject({ exitCode: 0,
    value: { state: "no-op", nextAction: "none", payload: { consumedPass: false, attemptedSources: [] } } });
  expect(await review.progress()).toEqual({ status: "unrecorded" });
  expectHostFailure(refusal, hostDiagnostic);
}, timeLimit("derived43790ms"));

it("reports a blocked base mismatch with its reason and detail", async () => {
  const review = await fixture();
  await review.listPullRequests([pullRequest(review.head, 42, "release")]);
  const refusal = await review.prepare();
  expectInvalidInput(refusal);
  expect.soft(refusal.value).toHaveProperty("error.message", expect.stringContaining("base-mismatch"));
  expect.soft(refusal.value).toHaveProperty("error.message",
    expect.stringContaining("The visible change request targets a different base than main."));
  expect(refusal.value).not.toHaveProperty("error.message", expect.stringMatching(anyHostChecks));
}, timeLimit("derived43790ms"));

it("reports an ambiguous pull request and the lookup's instruction to wait for the pushed head", async () => {
  const review = await fixture();
  await review.git("push", "origin", branch);
  const candidate = pullRequest(review.base);
  await review.listPullRequests([candidate], candidate);
  const refusal = await review.prepare();
  expectInvalidInput(refusal);
  expect.soft(refusal.value).toHaveProperty("error.message", expect.stringContaining("ambiguous"));
  expect.soft(refusal.value).toHaveProperty("error.message", expect.stringContaining(`#${candidate.number} (${candidate.url})`));
  expect.soft(refusal.value).toHaveProperty("error.message",
    expect.stringContaining("Wait for the host to observe the pushed head, then re-run exact-head resolution"));
  expect(refusal.value).not.toHaveProperty("error.message", expect.stringMatching(anyHostChecks));
  await review.listPullRequests([pullRequest(review.head)]);
  expect(await review.prepare()).toMatchObject({ exitCode: 0, value: { state: "ready", nextAction: "launch-review" } });
}, timeLimit("derived43790ms"));

it("reports every candidate when several pull requests make the lookup ambiguous", async () => {
  const review = await fixture();
  const candidates = [pullRequest(review.head), pullRequest(review.head, 57)];
  await review.listPullRequests(candidates);
  const refusal = await review.prepare();
  expectInvalidInput(refusal);
  for (const { number, url } of candidates) {
    expect.soft(refusal.value).toHaveProperty("error.message", expect.stringContaining(`#${number} (${url})`));
  }
  expect(refusal.value).not.toHaveProperty("error.message", expect.stringMatching(anyHostChecks));
}, timeLimit("derived43790ms"));

it("prepares a local target when a failed lookup never binds a repository", async () => {
  const review = await fixture();
  await review.unbindHost();
  expect(await review.git("rev-parse", "refs/remotes/origin/main")).toBe(review.base);
  expect(await review.prepare()).toMatchObject({ exitCode: 0, value: { state: "ready", nextAction: "launch-review",
    payload: { target: { repositoryId: projectId, headSha: review.head } } } });
}, timeLimit("derived43790ms"));

it("names the pending review without a lookup, and reports a failed one when an extra pass has to be judged", async () => {
  const review = await fixture();
  await review.listPullRequests([]);
  const initial = await review.prepare();
  expect(initial).toMatchObject({ exitCode: 0, value: { state: "ready" } });
  const { operationId } = (initial.value as { payload: { operationId: string } }).payload;
  await review.failHost();
  expect(await review.prepare()).toMatchObject({ exitCode: 1,
    value: { error: { message: expect.stringContaining(`${operationId} holds the lane`) } } });
  await review.recordExtraPass();
  expectHostFailure(await review.prepare(), hostDiagnostic);
}, timeLimit("derived43790ms"));

it("reports the lookup detail through the lane reader's existing refusal", async () => {
  const review = await fixture();
  await review.listPullRequests([]);
  const prepared = LocalPrepareCommandEnvelopeSchema.parse((await review.prepare()).value);
  if (prepared.state !== "ready") throw new Error("Expected a local admission");
  const attested = await review.invoke(handleReviewLocalAttest, {
    ...localReviewResult(prepared.payload, "local-review", []), operationRef: prepared.payload.operationRef,
  });
  expect(attested).toMatchObject({ exitCode: 0, value: { state: "attested-current" } });
  await review.failHost();
  expect(await review.readLane()).toMatchObject({ exitCode: 0,
    value: { state: "refused", payload: { code: "lane-read-unavailable",
      detail: expect.stringContaining(hostDiagnostic), remedy: { argv: ["arc", "review", "lane", "read", "-"] } } },
  });
  await review.listPullRequests([]);
  expect(await review.readLane()).toMatchObject({ exitCode: 0, value: { state: "ready" } });
}, timeLimit("derived43790ms"));
