/** Built-CLI proof that later same-head review reopens publication readiness. */

import { launchSizing } from "../helpers/review-protocol.js";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { afterEach, describe, expect, it, onTestFinished } from "vitest";

import { cleanupTempDir, createTempRepo, git, runArc, runArcWithStdin } from "./helpers.js";
import { seedReviewBaseRemote } from "../helpers/review-base-remote.js";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { selectStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { makeGitExec } from "../helpers/integration.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { timeLimit } from "../helpers/time-limit.js";

const OFFLINE_ORIGIN = "https://arc-fixture.example/arc-framework/example.git";
const OFFLINE_ENV = { GIT_TERMINAL_PROMPT: "0" };

const META_FIELDS = {
  owner: "test-user", branch: "feat/example", workClass: "Light", priority: "P2",
  taskList: "tasks-example.md", lastCompleted: "verification", nextAction: "verification complete",
} as const;
const TASKS = "# Task List: Example\n\n## **Phase 1:** Verification\n\n### `[x]` **1.1 Verification**\n";

interface Envelope {
  state: string;
  nextAction: string;
  payload: Record<string, unknown>;
}

interface PreparedLocalReview {
  operationId: string;
  /** The store's reference to the prepared operation, which its continuations resubmit; the in-repo store emits none. */
  operationRef?: string;
  target: { targetId: string; headSha: string; headTree: string };
  request: { evaluatorIdentity: string };
  reviewerPayload: {
    sourceDigest: string;
    guidanceDigest: string;
    guidance: { rubricVersion: string; rubricDigest: string };
  };
}

async function invoke(
  root: string,
  args: string[],
  request: unknown,
  env?: Record<string, string>,
): Promise<Envelope> {
  const result = await runArcWithStdin(args, root, `${JSON.stringify(request)}\n`, { env });
  expect(result.exitCode, JSON.stringify(result)).toBe(0);
  return JSON.parse(result.stdout) as Envelope;
}

/** An attested work unit, its meta and task list tracked files for the in-repo store or records the store holds. */
async function createReviewRepo(store: boolean, criteriaRead = false, codeSource = "delegated-agent"): Promise<string> {
  const root = await createTempRepo("arc-post-ready-pass-");
  const initialized = await runArc(["init", "--yes", "--name", "example"], root);
  expect(initialized.exitCode, JSON.stringify(initialized)).toBe(0);
  const configPath = join(root, ".arc", "system", "arc-config.yml");
  const config = await readFile(configPath, "utf8");
  await writeFile(configPath, (criteriaRead ? config.replace("storage.track_design_docs: specs", "storage.track_design_docs: none") : config).replace(
    /^review\.standard_sources:.*$/mu,
    `review.standard_sources: [${codeSource}]`,
  ));
  await git(root, ["add", ".arc", ".gitignore", ".ignore"]);
  await git(root, ["commit", "-m", "install ARC"]);
  await seedReviewBaseRemote(root);
  await git(root, ["switch", "-c", "feat/example"]);
  if (store) {
    await seedWorkUnit(root, "example", { identity: "test-user", branch: "feat/example", bind: root,
      meta: criteriaRead ? { ...META_FIELDS, design: ["spec-example.md"] } : META_FIELDS,
      taskList: criteriaRead ? TASKS + "\n## Success Criteria\n\n- [x] The example is present.\n" : TASKS,
      ...(criteriaRead ? { records: [{ kind: "work-item/spec", content: "# Example\n" }] } : {}) });
    await writeFile(join(root, ".git", "info", "exclude"), ".arc/system/.internal/worktree-marker.json\n", { flag: "a" });
  } else {
    await mkdir(join(root, ".arc", "active"), { recursive: true });
    await writeFile(join(root, ".arc", "active", "meta-example.md"), makeMetaFixture("example", META_FIELDS));
    await writeFile(join(root, ".arc", "active", "tasks-example.md"), TASKS);
  }
  await mkdir(join(root, "src"), { recursive: true });
  await writeFile(join(root, "src", "example.ts"), "export const example = true;\n");
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", "implementation"]);
  if (!store) {
    const attested = await runArc(["attest", "example", "--json"], root);
    expect(attested.exitCode, JSON.stringify(attested)).toBe(0);
    await git(root, ["commit", "-m", "verification"]);
  }
  return root;
}

async function attachOriginWithoutPr(root: string): Promise<Record<string, string>> {
  const remote = join(root, ".git", "fixture-origin.git");
  const bin = join(root, ".git", "fixture-bin");
  await git(root, ["init", "--bare", remote]);
  await git(root, ["remote", "add", "origin", OFFLINE_ORIGIN]);
  await git(root, ["config", `url.file://${remote}.insteadOf`, OFFLINE_ORIGIN]);
  await mkdir(bin);
  const body = `const fs = require("node:fs");
const [command, verb] = process.argv.slice(2);
const pr = ${JSON.stringify(join(bin, "pr-state"))};
if (command === "pr" && verb === "view" && fs.existsSync(pr)) {
  console.log(JSON.stringify({ state: fs.readFileSync(pr, "utf8"), isDraft: false }));
} else if (command === "pr" && verb === "close") {
  fs.writeFileSync(pr, "CLOSED");
} else {
  console.log("[]");
}
`;
  const PATH = await writeFakeProgram(bin, "gh", { runtime: "node", body, basePath: process.env.PATH ?? "" });
  return { ...OFFLINE_ENV, PATH };
}

function localPrepareRequest(policyJudgment?: Record<string, unknown>) {
  return {
    schemaVersion: 1,
    evaluatorIdentity: "reviewer-1",
    routingFacts: {
      contentKind: "code-bearing",
      reviewRisk: "routine",
      changeDeterminacy: "ordinary",
      ownership: "self",
      surfaceAuthority: "ordinary",
    },
    ...(policyJudgment === undefined ? {} : { policyJudgment }),
  };
}

async function prepareLocal(
  root: string,
  policyJudgment?: Record<string, unknown>,
  env?: Record<string, string>,
  launch?: Record<string, unknown>,
  retryOfLaunchId?: string,
): Promise<PreparedLocalReview> {
  const request = { ...localPrepareRequest(policyJudgment), ...(launch === undefined ? {} : { launch }), retryOfLaunchId };
  let result = await invoke(root, ["review", "local", "prepare", "-", "--json"], request, env);
  if (result.state === "coverage-required") {
    const action = result.payload.coverageSelectionAction as {
      choices: readonly { requestedCoverage: "complete" | "incremental" }[];
    };
    const complete = action.choices.find((choice) => choice.requestedCoverage === "complete");
    expect(complete).toBeDefined();
    result = await invoke(root, ["review", "local", "prepare", "-", "--json"], {
      ...request,
      coverageAdmission: complete,
    }, env);
  }
  expect(result).toMatchObject({ state: "ready", nextAction: "launch-review" });
  return result.payload as unknown as PreparedLocalReview;
}

async function localLaunch(root: string, env: Record<string, string>) {
  const [headSha, diffBaseSha] = await Promise.all([git(root, ["rev-parse", "HEAD"]), git(root, ["rev-parse", "main"])]);
  const sizing = await invoke(root, ["review", "changeset", "resolve", "-"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main", diffBaseSha, headSha },
  }, env);
  return { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", criteriaReaderUnavailable: true,
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/example.ts", deviation: null }] };
}

async function recordWalkWithoutReader(root: string, env: Record<string, string>) {
  const launch = await localLaunch(root, env);
  expect(await invoke(root, ["review", "launch", "-", "--json"], { ...launch, purpose: "criteria-walk" }, env))
    .toMatchObject({ state: "recorded" });
}

async function finishClean(root: string, prepared: PreparedLocalReview, runId: string): Promise<void> {
  const operation = { operationId: prepared.operationId,
    ...(prepared.operationRef === undefined ? {} : { operationRef: prepared.operationRef }) };
  await invoke(root, ["review", "local", "attest", "-", "--json"], {
    schemaVersion: 1,
    ...operation,
    result: {
      status: "complete",
      disclosure: evaluatorDisclosure(),
      result: "clean",
      targetId: prepared.target.targetId,
      headSha: prepared.target.headSha,
      headTree: prepared.target.headTree,
      rubricVersion: prepared.reviewerPayload.guidance.rubricVersion,
      rubricDigest: prepared.reviewerPayload.guidance.rubricDigest,
      sourceDigest: prepared.reviewerPayload.sourceDigest,
      guidanceDigest: prepared.reviewerPayload.guidanceDigest,
      evaluatorIdentity: prepared.request.evaluatorIdentity,
      reviewRunId: runId,
      applicabilityId: null,
      findings: [],
    },
  });
  const reduced = await invoke(root, ["review", "reduce", "-", "--json"], { schemaVersion: 1, ...operation });
  expect(reduced).toMatchObject({ state: "advisory-complete", nextAction: "none" });
}

function prePublication(root: string, env: Record<string, string>) {
  return runArc([
    "review", "pre-publication", "example", "--self-review", "settled",
    "--change-set", join(root, ".git", "prepublication-change-set.json"),
    "--lanes", join(root, ".git", "prepublication-lanes.json"), "--json",
  ], root, { env });
}

async function recordStop(root: string, env: Record<string, string>) {
  const command = ["review", "stop", "-", "--json"];
  const offer = await invoke(root, command, { schemaVersion: 1, action: "offer" }, env);
  expect(offer.state).toBe("offered");
  const recorded = await invoke(root, command, { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The remaining review.", reason: "Accept publication risk." } }, env);
  expect(recorded.state).toBe("owner-accepted");
  return RecordReferenceSchema.parse(recorded.payload.reference);
}

function publish(root: string, env: Record<string, string>) {
  return runArc([
    "publish", "example",
    "--action", "push and open the PR", "--json",
  ], root, { env });
}

it("rechecks an unfinished criteria look before ready replay and publication", async () => {
  const root = await createReviewRepo(true, true);
  onTestFinished(() => cleanupTempDir(root));
  const env = await attachOriginWithoutPr(root);
  await writeFile(join(root, ".git", "prepublication-change-set.json"), JSON.stringify({
    changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary",
  }));
  await writeFile(join(root, ".git", "prepublication-lanes.json"), JSON.stringify({
    standard: { scopeMode: "whole-target" },
  }));
  const reference = await recordStop(root, env);
  expect(JSON.parse((await prePublication(root, env)).stdout)).toMatchObject({
    locus: "review-pending", closure: { acceptedStop: { decisionKey: reference.key },
      blockers: [{ kind: "criteria-launch-required" }] },
    continuation: { argv: ["arc", "review", "launch", "-"], stdin: { purpose: "criteria-walk" } },
  });
  await recordWalkWithoutReader(root, env);
  expect(JSON.parse((await prePublication(root, env)).stdout)).toMatchObject({ locus: "publication-ready" });
  const [headSha, diffBaseSha] = await Promise.all([git(root, ["rev-parse", "HEAD"]), git(root, ["rev-parse", "main"])]);
  const sizing = await invoke(root, ["review", "changeset", "resolve", "-"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main", diffBaseSha, headSha },
  }, env);
  const launched = await invoke(root, ["review", "launch", "-", "--json"], { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk",
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/example.ts", deviation: null }] }, env);
  const launchId = (launched.payload.launch as { id: string }).id;
  const unfinished = { closure: { blockers: [{ kind: "criteria-read-unfinished", launchId }] } };
  const replay = await runArc(["review", "pre-publication", "example", "--json"], root, { env });
  expect.soft(JSON.parse(replay.stdout)).toMatchObject({ ...unfinished,
    error: { code: "review-closure-open" }, remedy: { argv: expect.arrayContaining(["pre-publication", "example"]) } });
  expect.soft(replay.exitCode).toBe(1);
  const refusal = await publish(root, env);
  expect.soft(JSON.parse(refusal.stdout)).toMatchObject(unfinished);
  expect.soft(refusal.exitCode).toBe(1);
  if (refusal.exitCode === 0) return;
  const { artifacts, codeHead, ...criteria } = adversarialPassFixture("criteria");
  void artifacts; void codeHead;
  expect(await invoke(root, ["review", "adversarial", "record", "-", "--json"], { ...criteria, workUnit: "example", launchId }, env))
    .toMatchObject({ state: "recorded" });
  expect(JSON.parse((await prePublication(root, env)).stdout)).toMatchObject({ locus: "publication-ready" });
  const repaired = await publish(root, env);
  expect(repaired.exitCode, repaired.stdout + repaired.stderr).toBe(0);
  expect(JSON.parse(repaired.stdout)).toMatchObject({ status: "published" });
}, timeLimit("derived147790ms"));

it("blocks publication under a recorded stop when a same-head reviewer fails", async () => {
  const root = await createReviewRepo(true, true);
  onTestFinished(() => cleanupTempDir(root));
  const env = await attachOriginWithoutPr(root);
  await writeFile(join(root, ".git", "prepublication-change-set.json"), JSON.stringify({
    changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary",
  }));
  await writeFile(join(root, ".git", "prepublication-lanes.json"), "{}");
  const { owner } = await recordStop(root, env);
  await recordWalkWithoutReader(root, env);
  expect(JSON.parse((await prePublication(root, env)).stdout)).toMatchObject({ locus: "publication-ready" });
  const launch = await localLaunch(root, env);
  const prepared = await prepareLocal(root, undefined, env, launch);
  const store = selectStore(createDefaultStorePorts({ checkoutRoot: root }), {});
  const failedLaunch = (await listReviewLaunches(store, owner)).at(-1)?.value;
  if (failedLaunch === undefined) throw new Error("Expected the launched review");
  await invoke(root, ["review", "local", "attest", "-", "--json"], {
    schemaVersion: 1, operationId: prepared.operationId, operationRef: prepared.operationRef,
    result: { status: "failed", result: null, disclosure: evaluatorDisclosure(),
      targetId: prepared.target.targetId, headSha: prepared.target.headSha, headTree: prepared.target.headTree,
      rubricVersion: prepared.reviewerPayload.guidance.rubricVersion, rubricDigest: prepared.reviewerPayload.guidance.rubricDigest,
      sourceDigest: prepared.reviewerPayload.sourceDigest, guidanceDigest: prepared.reviewerPayload.guidanceDigest,
      evaluatorIdentity: prepared.request.evaluatorIdentity, reviewRunId: "failed-before-publication", applicabilityId: null, findings: [] },
  }, env);
  const refused = await publish(root, env);
  expect(JSON.parse(refused.stdout), refused.stdout + refused.stderr).toMatchObject({ status: "rejected" });
  expect(refused.exitCode).toBe(1);
  const blocked = await prePublication(root, env);
  expect(JSON.parse(blocked.stdout), blocked.stdout + blocked.stderr).toMatchObject({
    locus: "review-pending", policy: { state: "blocked", payload: { outcome: "terminal-failure" } },
  });
  const retry = await prepareLocal(root, undefined, env, launch, failedLaunch.id);
  await finishClean(root, retry, "successful-retry");
  expect(JSON.parse((await prePublication(root, env)).stdout)).toMatchObject({ locus: "publication-ready" });
  expect(JSON.parse((await publish(root, env)).stdout)).toMatchObject({ status: "published" });
}, timeLimit("derived147790ms"));

it("publishes under a stop given after base removed content from a credited read", async () => {
  const root = await createReviewRepo(true, true);
  onTestFinished(() => cleanupTempDir(root));
  const env = await attachOriginWithoutPr(root);
  await writeFile(join(root, ".git", "prepublication-change-set.json"), JSON.stringify({
    changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary",
  }));
  await writeFile(join(root, ".git", "prepublication-lanes.json"), JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  const prepared = await prepareLocal(root, undefined, env, await localLaunch(root, env));
  await finishClean(root, prepared, "review-before-base-deletion");
  const deletion = await git(root, ["commit-tree", "main^{tree}", "-p", prepared.target.headSha, "-m", "remove reviewed source"]);
  await git(root, ["push", "review-base", `${deletion}:main`]);

  const reference = await recordStop(root, env);
  const ready = await prePublication(root, env);
  expect(ready.exitCode, ready.stdout + ready.stderr).toBe(0);
  expect(JSON.parse(ready.stdout)).toMatchObject({
    locus: "publication-ready", closure: { acceptedStop: { decisionKey: reference.key }, comparison: { kind: "carries" }, blockers: [] },
  });
  const published = await publish(root, env);
  expect(published.exitCode, published.stdout + published.stderr).toBe(0);
  expect(JSON.parse(published.stdout)).toMatchObject({ status: "published" });
}, timeLimit("derived147790ms"));

it("keeps the Owner's stop when the singleton advances to an equivalent head", async () => {
  const root = await createReviewRepo(true, true);
  onTestFinished(() => cleanupTempDir(root));
  const env = await attachOriginWithoutPr(root);
  await writeFile(join(root, ".git", "prepublication-change-set.json"), JSON.stringify({
    changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary",
  }));
  await writeFile(join(root, ".git", "prepublication-lanes.json"), "{}");
  const reference = await recordStop(root, env);
  await recordWalkWithoutReader(root, env);
  const original = await prePublication(root, env);
  expect(JSON.parse(original.stdout), original.stdout + original.stderr).toMatchObject({
    locus: "publication-ready", closure: { acceptedStop: { decisionKey: reference.key } },
  });
  await git(root, ["commit", "--allow-empty", "-m", "Advance the branch without changing its tree"]);
  const ready = await prePublication(root, env);
  expect(JSON.parse(ready.stdout), ready.stdout + ready.stderr).toMatchObject({
    locus: "publication-ready",
    closure: { acceptedStop: { kind: "holds", decisionKey: reference.key }, comparison: { kind: "carries" }, blockers: [] },
  });
}, timeLimit("derived147790ms"));

it("publishes with the launched pull-request read still owed", async () => {
  const root = await createReviewRepo(true, true, "codex-pr");
  onTestFinished(() => cleanupTempDir(root));
  const env = await attachOriginWithoutPr(root);
  await writeFile(join(root, ".git", "prepublication-change-set.json"), JSON.stringify({
    changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary",
  }));
  await writeFile(join(root, ".git", "prepublication-lanes.json"), JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  const [headSha, diffBaseSha] = await Promise.all([git(root, ["rev-parse", "HEAD"]), git(root, ["rev-parse", "main"])]);
  const sizing = await invoke(root, ["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha, headSha },
  }, env);
  const launched = await invoke(root, ["review", "launch", "-", "--json"], { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk",
    criteriaReaderUnavailable: true,
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/example.ts", deviation: null }] }, env);
  const launchId = (launched.payload.launch as { id: string }).id;
  const closure = { comparison: { kind: "none" }, blockers: [],
    owedOnPullRequest: { launchId, headSha, sources: ["codex-pr"] } };
  const ready = await prePublication(root, env);
  expect(JSON.parse(ready.stdout), ready.stdout + ready.stderr).toMatchObject({ locus: "publication-ready", closure });
  const published = await publish(root, env);
  expect(JSON.parse(published.stdout), published.stdout + published.stderr).toMatchObject({ status: "published", closure });
}, timeLimit("derived147790ms"));

it.each(["delegated-agent", "codex-pr"])("applies the singleton publication rule to a stored %s hold", async source => {
  const root = await createReviewRepo(true, true, source);
  onTestFinished(() => cleanupTempDir(root));
  const env = await attachOriginWithoutPr(root);
  await writeFile(join(root, ".git", "prepublication-change-set.json"), JSON.stringify({
    changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary",
  }));
  await writeFile(join(root, ".git", "prepublication-lanes.json"), JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  const stop = await recordStop(root, env);
  await recordWalkWithoutReader(root, env);
  expect(JSON.parse((await prePublication(root, env)).stdout)).toMatchObject({ locus: "publication-ready" });
  const headSha = await git(root, ["rev-parse", "HEAD"]);
  const target = { repository: "arc-framework/example", pullRequest: null, headSha };
  const request = { schemaVersion: 1, lane: "standard", target, attempts: [], completedPasses: 0,
    standardReview: { obligation: "required", reasons: ["routine-code"], count: 1, retrigger: "incremental",
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest },
    additionalPassAuthorization: { target, lane: "standard", completedPasses: 0, nextPass: 1,
      basis: { kind: "accepted-stop", decisionKey: stop.key } },
  };
  const choice = await runArcWithStdin(["review", "resolve", "-", "--json"], root, JSON.stringify(request), { env });
  expect(JSON.parse(choice.stdout), choice.stdout + choice.stderr).toMatchObject(source === "codex-pr"
    ? { state: "awaiting-change-request" } : { state: "ready", nextAction: "local-prepare", payload: { coverage: "complete" } });
  if (source === "codex-pr") {
    const stale = await publish(root, env);
    expect(JSON.parse(stale.stdout)).toMatchObject({ status: "rejected",
      remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
    expect(JSON.parse((await prePublication(root, env)).stdout)).toMatchObject({ locus: "publication-ready" });
  }
  const result = await publish(root, env);
  if (source === "codex-pr") {
    expect(JSON.parse(result.stdout), result.stdout + result.stderr).toMatchObject({ status: "published",
      closure: { blockers: [], owedOnPullRequest: { decisionKey: expect.any(String), sources: [source] } } });
    const key = JSON.parse(result.stdout).closure.owedOnPullRequest.decisionKey;
    const hostState = join(root, ".git", "fixture-bin", "pr-state");
    await writeFile(hostState, "OPEN");
    const reopened = await runArc(["reopen", "example"], root, { env });
    expect(reopened.exitCode, reopened.stdout + reopened.stderr).toBe(0);
    expect(await readFile(hostState, "utf8")).toBe("CLOSED");
    const { additionalPassAuthorization, ...resume } = request;
    void additionalPassAuthorization;
    const check = await runArcWithStdin(["review", "resolve", "-", "--json"], root, JSON.stringify(resume), { env });
    expect(JSON.parse(check.stdout), check.stdout + check.stderr).toMatchObject({ state: "closure-open",
      closure: { blockers: [{ kind: "additional-pass-owed", decisionKey: key }] } });
    const ready = await prePublication(root, env);
    expect(JSON.parse(ready.stdout), ready.stdout + ready.stderr).toMatchObject({
      closure: { blockers: [], owedOnPullRequest: { decisionKey: key } },
    });
    const retry = await publish(root, env);
    expect(JSON.parse(retry.stdout), retry.stdout + retry.stderr).toMatchObject({ status: "published",
      closure: { owedOnPullRequest: { decisionKey: key } } });
    return;
  }
  expect(JSON.parse(result.stdout), result.stdout + result.stderr).toMatchObject({ status: "rejected",
    closure: { blockers: [{ kind: "additional-pass-owed", decisionKey: expect.any(String) }] } });
  const pass = await prepareLocal(root, undefined, env, await localLaunch(root, env));
  await finishClean(root, pass, "complete-held-pass");
  const ready = await prePublication(root, env);
  expect(JSON.parse(ready.stdout), ready.stdout + ready.stderr).toMatchObject({
    locus: "publication-ready", closure: { blockers: [] },
  });
  const published = await publish(root, env);
  expect(JSON.parse(published.stdout), published.stdout + published.stderr).toMatchObject({ status: "published" });
}, timeLimit("derived147790ms"));

it("does not meet the publication bar with a local result from before launches", async () => {
  const root = await createReviewRepo(true, true);
  onTestFinished(() => cleanupTempDir(root));
  const env = await attachOriginWithoutPr(root);
  const routingFacts = { changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine",
    changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary" };
  await writeFile(join(root, ".git", "prepublication-change-set.json"), JSON.stringify(routingFacts));
  await writeFile(join(root, ".git", "prepublication-lanes.json"), JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  // an older build stored the result with no launch beside it
  const store = selectStore(createDefaultStorePorts({ checkoutRoot: root }));
  const listing = await store.list({ family: "work-item", kind: "work-item/meta" });
  if (listing.status !== "ok" || listing.result.status !== "complete") throw new Error("Expected the design unit's listing");
  const owner = listing.result.records[0]?.reference.owner;
  if (owner?.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the design unit's generation");
  const exec = makeGitExec(root);
  const { family, projectId } = createReviewCompositionContext({ cwd: root, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected native review records");
  const target = await deriveLocalReviewTarget({ cwd: root, exec, baseRef: "main", repositoryId: await projectId() });
  await family.ports.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({ target, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    vehicle: { kind: "work-unit", identity: "example" },
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid, headSha: target.headSha } })));
  const result = await prePublication(root, env);
  expect(JSON.parse(result.stdout), result.stdout + result.stderr).toMatchObject({
    policy: { state: "ready", nextAction: "local-prepare" },
    closure: { comparison: { kind: "none" }, blockers: [{ kind: "code-read-owed" }, { kind: "criteria-launch-required" }] },
  });
}, timeLimit("derived147790ms"));

// The in-repo store keeps the meta, task list, and the readiness pre-publication records as tracked files the case
// commits; the store holds them as records and writes readiness with no commit to make.
describe.each([
  { arm: "the in-repo store", store: false },
  { arm: "the store", store: true },
])("publication after an authorized same-head standard pass on $arm", ({ store }) => {
  if (!store) useInRepoStoreForEach();
  let root: string | null = null;

  afterEach(async () => {
    if (root !== null) await cleanupTempDir(root);
    root = null;
  });

  it("refuses ready replay and publish while the new pass is pending, then reopens after it settles", async () => {
    root = await createReviewRepo(store, store);
    const env = await attachOriginWithoutPr(root);
    await writeFile(join(root, ".git", "prepublication-change-set.json"), JSON.stringify({
      changeSetState: "known",
      contentKind: "code-bearing",
      reviewRisk: "routine",
      changeDeterminacy: "ordinary",
      ownership: "self",
      surfaceAuthority: "ordinary",
    }));
    await writeFile(join(root, ".git", "prepublication-lanes.json"), JSON.stringify({
      standard: { scopeMode: "whole-target", ...(store ? {} : { terminus: { mode: "owner-accepted" } }) },
    }));
    if (store) {
      await recordStop(root, env);
      await recordWalkWithoutReader(root, env);
    }

    const ready = await prePublication(root, env);
    expect(ready.exitCode, JSON.stringify(ready)).toBe(0);
    expect(JSON.parse(ready.stdout)).toMatchObject({ locus: store ? "publication-ready" : "candidate-publish-ready" });
    if (!store) await git(root, ["commit", "-m", "record publication readiness"]);
    const currentHead = await git(root, ["rev-parse", "HEAD"]);
    const operationalReplay = await runArc(["review", "pre-publication", "example", "--json"], root, { env });
    expect(operationalReplay.exitCode, JSON.stringify(operationalReplay)).toBe(0);
    expect(JSON.parse(operationalReplay.stdout)).toMatchObject({ locus: store ? "publication-ready" : "candidate-publish-ready" });

    const first = await prepareLocal(root, { invocation: { mode: "force", sourceId: "delegated-agent" } },
      env, store ? await localLaunch(root, env) : undefined);
    expect(first.target.headSha).toBe(currentHead);
    await finishClean(root, first, "run-clean-pass-1");

    const second = await prepareLocal(root, {
      additionalPassAuthorization: {
        headSha: currentHead,
        precedingProducerId: first.operationId,
        completedPasses: 1,
        nextPass: 2,
      },
    }, env, store ? await localLaunch(root, env) : undefined);
    expect(second.target.headSha).toBe(currentHead);
    expect(second.operationId).not.toBe(first.operationId);

    const refused = await publish(root, env);
    expect(refused.exitCode, JSON.stringify(refused)).toBe(1);
    expect(JSON.parse(refused.stdout)).toMatchObject(store ? { status: "rejected",
      closure: { blockers: expect.arrayContaining([expect.objectContaining({ kind: "code-read-pending" })]) },
    } : { reason: expect.stringContaining("Standard review progress changed after publication readiness was recorded.") });
    const replay = await runArc(["review", "pre-publication", "example", "--json"], root, { env });
    expect(replay.exitCode, JSON.stringify(replay)).toBe(1);
    expect(JSON.parse(replay.stdout)).toMatchObject({
      error: {
        code: "review-in-progress",
        message: expect.stringContaining(second.operationId),
      },
      remedy: { argv: ["arc", "review", "local", "resume", "-"] },
    });

    await finishClean(root, second, "run-clean-pass-2");
    const settled = await prePublication(root, env);
    expect(settled.exitCode, JSON.stringify(settled)).toBe(0);
    expect(JSON.parse(settled.stdout)).toMatchObject({ locus: store ? "publication-ready" : "candidate-publish-ready" });
    if (!store) await git(root, ["commit", "-m", "record renewed publication readiness"]);
    const submitted = await publish(root, env);
    expect(submitted.exitCode, JSON.stringify(submitted)).toBe(0);
    expect(JSON.parse(submitted.stdout)).toMatchObject({
      status: "published",
      boundary: { locus: store ? "publication-claimed" : "publication-pending" },
    });
  }, timeLimit("derived332526ms"));
});
