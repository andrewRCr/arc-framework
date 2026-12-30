import { randomUUID } from "node:crypto";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { createReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { recordLocalResultConfirmation } from "../../src/lib/store/kinds/review/launch/local-confirmation.js";
import { reviewOutcomeLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { recordApprovedAdversarialPass } from "../../src/scripts/review-gate/runtime/adversarial-record-command.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";

import {
  handleReviewChunkingResolve, handleReviewLocalAttest, handleReviewLocalPrepare, handleReviewPrePublication,
} from "../../src/handlers/review.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { resolveProcessInteractionContext } from "../../src/lib/command-input/interaction-context.js";
import { readStoredSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { hostedGhRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import { resolveReviewStatus } from "../../src/scripts/review-gate/status.js";
import { createReviewStatusPort } from "../../src/scripts/review-gate/status-composition.js";
import { runHandlerAt } from "../helpers/handler.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { initInTempRepo } from "../helpers/init-temp-repo.js";
import { cleanupTempDir, DEFAULT_PROMPTS, makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { seedCriteriaWalk } from "../helpers/store/review-launch.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { LocalAttestCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { timeLimit } from "../helpers/time-limit.js";

const workUnit = SlugSchema.parse("example");
const headRef = "feat/example";
const repository = "owner/repo";
const pullRequest = 42;
const remoteUrl = `https://github.com/${repository}.git`;
const routingFacts = {
  contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
  ownership: "self", surfaceAuthority: "ordinary",
};

afterEach(() => {
  vi.restoreAllMocks();
});

function machineContext() {
  return resolveProcessInteractionContext({ noInput: false, machineReadable: true, yes: "absent" });
}

async function singleton(sources: "" | "delegated-agent") {
  const cwd = await initInTempRepo(DEFAULT_PROMPTS);
  onTestFinished(() => cleanupTempDir(cwd));
  const gitExec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await gitExec("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd })).stdout.trim();
  const configPath = join(cwd, ".arc", "system", "arc-config.yml");
  const config = await readFile(configPath, "utf8");
  const configure = (sources: string) => writeFile(configPath,
    config.replace(/^review\.standard_sources:.*$/mu, `review.standard_sources: [${sources}]`));
  await configure(sources);
  await git("add", "-A");
  await git("commit", "-m", "Initialize project");
  const baseSha = await git("rev-parse", "main");
  const remote = join(cwd, ".arc-fixture", "origin.git");
  await mkdir(join(cwd, ".arc-fixture"), { recursive: true });
  await writeFile(join(cwd, ".git", "info", "exclude"), ".arc-fixture/\n.arc/system/.internal/worktree-marker.json\n", { flag: "a" });
  await git("init", "--bare", "--initial-branch=main", remote);
  await git("remote", "add", "origin", remoteUrl);
  await git("config", `url.${remote}.insteadOf`, remoteUrl);
  await git("push", "origin", "main");
  await git("switch", "-c", headRef);
  const { meta } = await seedWorkUnit(cwd, workUnit, { identity: "test-user", branch: headRef, bind: cwd,
    content: makeMetaFixture(workUnit, { owner: "test-user", branch: headRef, workClass: "Light",
      priority: "P2", taskList: "tasks-example.md", lastCompleted: "verification", design: ["spec-example.md"],
      nextTask: "Task 1.1 — Verification complete", nextAction: "verification complete" }),
    taskList: "# Task List: Example\n\n- **Design:** spec-example.md\n\n### `[x]` **1.1 Verification complete**\n"
      + "\n## Success Criteria\n\n- [x] The example exports its value.\n",
    records: [{ kind: "work-item/spec", content: "# Example\n" }],
  });
  await mkdir(join(cwd, "src"), { recursive: true });
  await writeFile(join(cwd, "src", "example.ts"), "export const example = true;\n");
  await git("add", "-A");
  await git("commit", "-m", "Implement example");
  const headSha = await git("rev-parse", "HEAD");
  let open = false;
  const host = hostAt({ baseSha, headSha, isOpen: () => open });
  const exec: GitExec = (command, args, options) => command === "gh" ? host(args) : gitExec(command, args, options);
  vi.spyOn(hostedGhRunner, "run").mockImplementation(host);
  const status = () => resolveReviewStatus({ target: { repository, headRef, headSha } }, createReviewStatusPort({ cwd, exec }));
  const publishHead = async () => {
    await git("push", "origin", headRef);
    open = true;
  };
  return { cwd, configure, exec, publishHead, status, baseSha, headSha, owner: meta.reference.owner };
}

function hostAt({ baseSha, headSha, isOpen }: { baseSha: string; headSha: string; isOpen: () => boolean }) {
  const repo = { full_name: repository };
  const listed = { number: pullRequest, url: `https://github.com/${repository}/pull/${pullRequest}`,
    state: "OPEN", baseRefName: "main", headRefName: headRef, headRefOid: headSha };
  const routes: Record<string, unknown> = {
    "repo:view": { nameWithOwner: repository },
    "pr:checks": [],
    [`api:repos/${repository}/pulls/${pullRequest}`]: { number: pullRequest, state: "open", merged: false, draft: false,
      head: { ref: headRef, sha: headSha, repo }, base: { ref: "main", sha: baseSha, repo } },
    [`api:repos/${repository}/branches/main`]: { protected: false },
    [`api:repos/${repository}/rules/branches/main?per_page=100`]: [[]],
    [`api:repos/${repository}/actions/runs?head_sha=${headSha}&per_page=100`]: [{
      workflow_runs: [{ id: 1, workflow_id: 1, name: "Verify", event: "pull_request", head_sha: headSha,
        repository: { id: 1, ...repo }, pull_requests: [{ number: pullRequest, head: { sha: headSha }, base: { repo: { id: 1 } } }],
        run_number: 1, run_attempt: 1, status: "completed", conclusion: "success" }],
    }],
    [`api:repos/${repository}/commits/${headSha}/check-runs?filter=all&per_page=100`]: [{ check_runs: [] }],
    [`api:repos/${repository}/commits/${headSha}/statuses?per_page=100`]: [[]],
    "api:graphql": { data: { repository: { pullRequest: { reviewDecision: null,
      latestOpinionatedReviews: { nodes: [] }, reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
    } } } },
  };
  return async (args: readonly string[]) => {
    const route = args[1] === "--paginate" ? `api:${args[3]}` : args.slice(0, 2).join(":");
    const result = route === "pr:list" ? isOpen() ? [listed] : [] : routes[route];
    if (result === undefined) throw new Error(`Unexpected host invocation: ${args.join(" ")}`);
    return { stdout: JSON.stringify(result), stderr: "" };
  };
}

async function retainLocalAttempt({ cwd, configure, exec, baseSha, headSha }: Awaited<ReturnType<typeof singleton>>) {
  const invoke = async (handle: typeof handleReviewLocalPrepare | typeof handleReviewLocalAttest
    | typeof handleReviewChunkingResolve, request: unknown) => {
    const output: string[] = [];
    const exits: number[] = [];
    await handle("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
      write: text => output.push(text), setExitCode: code => exits.push(code) }, machineContext(), { exec });
    expect(exits, output.join("")).toEqual([]);
    return JSON.parse(output.join("")) as unknown;
  };
  const sizing = await invoke(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: baseSha, headSha } });
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, {
    schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts,
    launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", criteriaReaderUnavailable: true,
      marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/example.ts", deviation: null }] },
  }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const attempt = localReviewResult(prepared.payload, "clean-review", []);
  const attested = LocalAttestCommandEnvelopeSchema.parse(await invoke(handleReviewLocalAttest,
    { ...attempt, operationRef: prepared.payload.operationRef }));
  expect(attested).toMatchObject({ state: "attested-current", nextAction: "reduce" });
  await configure("");
}

async function publishUnreserved(fixture: Awaited<ReturnType<typeof singleton>>) {
  const reviewed = await runHandlerAt(fixture.cwd, () => handleReviewPrePublication(workUnit,
    { selfReview: "settled", changeSet: "-" },
    { readText: async () => JSON.stringify({ changeSetState: "known", ...routingFacts }) },
    machineContext(), { exec: fixture.exec }));
  expect(reviewed.exitCode, reviewed.stdout + reviewed.stderr).toBe(0);
  expect(JSON.parse(reviewed.stdout)).toMatchObject({ locus: "publication-ready", reservation: null });
  expect(await readStoredSubmissionBoundary(fixture.cwd, workUnit, { owner: fixture.owner }))
    .toMatchObject({ locus: "publication-ready", reservation: null });
  await fixture.publishHead();
}

it.each([
  ["without a local attempt", false],
  ["with a retained local attempt", true],
] as const)("keeps unreserved design-unit status settled after pre-publication with review off, %s", async (_case, retained) => {
  const fixture = await singleton(retained ? "delegated-agent" : "");
  if (retained) await retainLocalAttempt(fixture);
  else await seedCriteriaWalk(fixture.cwd, fixture.owner);
  await publishUnreserved(fixture);
  const status = await fixture.status();
  expect(status, JSON.stringify(status)).toMatchObject({
    state: "settled", routedObligation: { state: "settled", detail: "No hosted review was reserved across publication." },
  });
}, timeLimit("derived65685ms"));

it.each(["criteria", "local receipt"] as const)("reports unfinished %s on an unreserved publication until recovery", async interrupted => {
  const f = await singleton("");
  const walk = await seedCriteriaWalk(f.cwd, f.owner);
  await publishUnreserved(f);
  const context = createReviewCompositionContext({ ...f, workItem: f.owner });
  const { store, family } = context;
  if (family.mode !== "stored" || !("artifacts" in walk.value) || f.owner.type !== "work-item" || f.owner.uid === undefined) {
    throw new Error("Expected a stored singleton review");
  }
  const target = await deriveLocalReviewTarget({ ...f, baseRef: "main", repositoryId: await context.projectId() });
  const { headSha, repositoryId, diffBaseSha } = target;
  const outcome = ReviewOutcomeSchema.parse(localOutcome({ target, vehicle: { kind: "work-unit", identity: workUnit },
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: f.owner.uid, headSha } }));
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) throw new Error("Expected a local launch request");
  const launchId = randomUUID();
  await createReviewLaunch(store, f.owner, { ...walk.value, id: launchId,
    recordedAt: new Date(Date.parse(walk.value.recordedAt) + 1).toISOString(), repositoryId, skippedReads: undefined,
    ...(interrupted === "criteria" ? { criteriaRead: { diffBaseSha, baseTipSha: diffBaseSha } }
      : { codeRead: { kind: "local", requestId, orderedRead: null, logicalPass: 1, retryGeneration: 0, baseTipSha: diffBaseSha } }),
  }, []);
  if (interrupted === "local receipt") await family.ports.outcomes.create(outcome);
  const pending = await f.status();
  const expected = interrupted === "criteria" ? { kind: "criteria-read-unfinished", remedy: expect.stringContaining("record it after") }
    : { kind: "code-read-pending", remedy: expect.stringContaining("arc review local resume") };
  expect(pending).toMatchObject({ state: "blocked", reason: "review-look-open",
    routedObligation: { closureBlocker: { launchId, ...expected } } });
  if (interrupted === "criteria") {
    const { rubric, pass, report } = adversarialPassFixture("criteria");
    await recordApprovedAdversarialPass({ schemaVersion: 1, activity: "criteria", workUnit, launchId, rubric, pass, report,
      stopReason: null, dispositions: [], approvedBy: "test-user", approvedAt: new Date().toISOString() }, { ...f, workItem: f.owner });
  } else {
    await recordLocalResultConfirmation(store, f.owner, outcome, new Date().toISOString());
  }
  expect(await f.status()).toMatchObject({ state: "settled" });
}, timeLimit("derived65685ms"));
