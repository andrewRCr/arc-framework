import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { delimiter, join } from "node:path";
import {
  access,
  chmod,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";

import { afterEach, describe, expect, it } from "vitest";

import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { fakeCodeRabbitCompletionLines } from "../helpers/fake-coderabbit.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { useInRepoStore } from "../helpers/in-repo-store-override.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { removeStoreRecord } from "../helpers/store/seed-store.js";

import {
  cleanupTempDir,
  createTempRepo,
  git,
  runArc,
  runArcWithStdin,
  type RunResult,
} from "./helpers.js";

interface ReviewTarget {
  schemaVersion: 2;
  semanticsVersion: "review-gate/v2";
  kind: "change-set";
  repositoryId: string;
  baseRef: string;
  diffBaseSha: string;
  diffBaseTree: string;
  targetId: string;
  headSha: string;
  headTree: string;
}

interface LocalPreparePayload {
  operationId: string;
  operationRef?: string;
  target: ReviewTarget;
  request: { evaluatorIdentity: string };
  reviewerPayload: {
    reviewRoot: string;
    sourceDigest: string;
    guidanceDigest: string;
    guidance: {
      rubricVersion: string;
      rubricDigest: string;
    };
  };
}

interface ReviewEnvelope {
  state: string;
  nextAction: string;
  payload: unknown;
}

interface ProposedDispositionState {
  schemaVersion: 2;
  semanticsVersion: "review-gate/v2";
  state: "proposed";
  dispositionSet: {
    schemaVersion: 2;
    semanticsVersion: "review-gate/v2";
    targetId: string;
    policyVersion: string;
    rubricVersion: string;
    rubricDigest: string;
    proposedBy: string;
    proposedVerification: "targeted" | "focused" | "full";
    findings: unknown[];
    dispositionSetId: string;
  };
}

interface AwaitingApprovalPayload {
  proposal: ProposedDispositionState;
}

interface ReductionFindingsPayload {
  responseSource: {
    kind: "attested-local";
    receiptRef: string;
  };
}

interface FrontlineTerminalPayload {
  operationId: string;
  operationRef?: string;
}

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map(async (root) => cleanupTempDir(root)));
});

function envelope(result: RunResult): ReviewEnvelope {
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  return JSON.parse(result.stdout.trim()) as ReviewEnvelope;
}

async function invoke(root: string, command: string[], request: unknown): Promise<ReviewEnvelope> {
  return envelope(await runArcWithStdin(command, root, `${JSON.stringify(request)}\n`));
}

/** Whether the running case composes the ref store, which every case does unless it sets the in-repo override.
 * @returns True on the ref store.
 */
function onStore(): boolean {
  return process.env[IN_REPO_STORE_OVERRIDE] !== "1";
}

const META_FIELDS = {
  owner: "test-user",
  branch: "feat/review-protocol",
  workClass: "Light",
  priority: "P2",
  taskList: "tasks-review-protocol.md",
  lastCompleted: "verification",
  nextAction: "verification complete",
} as const;
const CLOSED_TASKS = "# Task List: Review Protocol\n\n## **Phase 1:** Verification\n\n"
  + "### `[x]` **1.1 Verification complete**\n";

/** Commit the state a verb left, which only the in-repo store keeps as tracked files; the store writes its records off
 * the branch, so on it the checkout must hold nothing staged and no commit lands. */
async function commitState(root: string, message: string): Promise<void> {
  if (onStore()) expect(await git(root, ["diff", "--cached", "--name-only"])).toBe("");
  else await git(root, ["commit", "-m", message]);
}

/** A verified work unit on its branch, its reviewed change committed and its Candidate attested. The store holds the
 * work unit bound in place; the in-repo store tracks its meta and task list on the branch. */
async function fixture(): Promise<string> {
  const root = await createTempRepo("arc-review-protocol-");
  roots.push(root);
  const initialized = await runArc(["init", "--yes", "--name", "review-protocol"], root);
  expect(initialized.exitCode, initialized.stderr || initialized.stdout).toBe(0);
  await git(root, ["add", ".arc", ".gitignore", ".ignore"]);
  await git(root, ["commit", "-m", "install ARC"]);
  await git(root, ["switch", "-c", "feat/review-protocol"]);
  if (onStore()) {
    await seedWorkUnit(root, "review-protocol", { identity: "test-user", branch: "feat/review-protocol", bind: root,
      meta: { state: "Active", ...META_FIELDS }, taskList: CLOSED_TASKS });
    await writeFile(join(root, ".git", "info", "exclude"), ".arc/system/.internal/worktree-marker.json\n", { flag: "a" });
  } else {
    await mkdir(join(root, ".arc", "active"), { recursive: true });
    await writeFile(join(root, ".arc", "active", "meta-review-protocol.md"),
      makeMetaFixture("review-protocol", META_FIELDS), "utf8");
    await writeFile(join(root, ".arc", "active", "tasks-review-protocol.md"), CLOSED_TASKS, "utf8");
    await git(root, ["add", ".arc/active/meta-review-protocol.md", ".arc/active/tasks-review-protocol.md"]);
  }
  await writeFile(join(root, "reviewed.txt"), "reviewed change\n", "utf8");
  await git(root, ["add", "reviewed.txt"]);
  await git(root, ["commit", "-m", "add reviewed change"]);
  const attested = await runArc(["attest", "review-protocol", "--json"], root);
  expect(attested.exitCode, attested.stderr || attested.stdout).toBe(0);
  await commitState(root, "record verified Candidate");
  expect(await git(root, ["status", "--porcelain"])).toBe("");
  return root;
}

/** The operation a continuation names: the store also takes the owner-bearing reference its preparation emitted. */
function continuation(prepared: { operationId: string; operationRef?: string }): { operationId: string; operationRef?: string } {
  return { operationId: prepared.operationId,
    ...(prepared.operationRef === undefined ? {} : { operationRef: prepared.operationRef }) };
}

function localPrepareRequest(freshnessMs?: number) {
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
    ...(freshnessMs === undefined ? {} : { freshnessMs }),
  };
}

async function prepareLocal(root: string, freshnessMs?: number): Promise<LocalPreparePayload> {
  const prepared = await invoke(
    root,
    ["review", "local", "prepare", "-"],
    localPrepareRequest(freshnessMs),
  );
  expect(prepared).toMatchObject({ state: "ready", nextAction: "launch-review" });
  return prepared.payload as LocalPreparePayload;
}

function localResult(
  prepared: LocalPreparePayload,
  result: "clean" | "findings",
) {
  return {
    status: "complete",
    disclosure: evaluatorDisclosure(),
    result,
    targetId: prepared.target.targetId,
    headSha: prepared.target.headSha,
    headTree: prepared.target.headTree,
    rubricVersion: prepared.reviewerPayload.guidance.rubricVersion,
    rubricDigest: prepared.reviewerPayload.guidance.rubricDigest,
    sourceDigest: prepared.reviewerPayload.sourceDigest,
    guidanceDigest: prepared.reviewerPayload.guidanceDigest,
    evaluatorIdentity: prepared.request.evaluatorIdentity,
    reviewRunId: `run-${result}`,
    applicabilityId: null,
    findings: result === "findings"
      ? [{
          findingId: "finding-1",
          severity: "major",
          locus: "reviewed.txt:1",
          evidenceUrlOrId: "review:finding-1",
        }]
      : [],
  };
}

async function approvedRejection(
  root: string,
  source: ReductionFindingsPayload["responseSource"],
) {
  const prepared = await invoke(root, ["review", "respond", "-"], withReviewReport({
    schemaVersion: 1,
    source,
    proposal: {
      proposedVerification: "full",
      severityGatingPolicy: { minorGating: "record-only" },
      findings: [{
        findingId: "finding-1",
        sourceVerification: "verified",
        verificationRefs: ["source:reviewed.txt:1"],
        verifiedSeverity: "major",
        disposition: "reject",
        title: "Finding title",
        issue: "The reviewer's claim.",
        rationale: "The reviewed source supports recording this disposition.",
        recommendation: "Record the rejected finding.",
        openQuestions: [],
      }],
    },
  }));
  expect(prepared).toMatchObject({ state: "awaiting-approval", nextAction: "obtain-approval" });
  const proposal = (prepared.payload as AwaitingApprovalPayload).proposal;
  return {
    ...proposal,
    state: "approved" as const,
    approval: {
      schemaVersion: 2 as const,
      semanticsVersion: "review-gate/v2" as const,
      targetId: proposal.dispositionSet.targetId,
      dispositionSetId: proposal.dispositionSet.dispositionSetId,
      approvedBy: "test-user",
      approvedAt: "2026-07-23T21:00:00Z",
    },
  };
}

describe("built review protocol", () => {
  it("distinguishes the singleton status route from an unreadable boundary", async () => {
    // The in-repo store keeps the boundary as a file, which the case corrupts; the store refuses a malformed record.
    useInRepoStore();
    const root = await fixture();
    const boundaryDir = join(root, ".arc", "system", ".internal", "candidates");
    const boundaryPath = join(boundaryDir, "review-protocol.boundary.json");
    expect(JSON.parse(await readFile(boundaryPath, "utf8"))).toMatchObject({
      locus: "candidate-review-pending",
    });

    const result = await runArc(["review", "status", "--work-unit", "review-protocol"], root);

    expect(result.exitCode).toBe(64);
    const refusal = JSON.parse(result.stdout) as { remedy: { text: string } };
    expect(refusal).toMatchObject({
      mode: "review-status",
      state: "blocked",
      nextAction: "stop",
      reason: "wrong-route",
      detail: expect.stringContaining("Use --target"),
      remedy: {
        argv: ["arc", "review", "status", "--help"],
        text: expect.stringContaining("use --target"),
      },
    });
    expect(refusal.remedy.text).not.toContain("Resolve the operational failure");

    await writeFile(boundaryPath, "not JSON", "utf8");
    const unreadable = await runArc(["review", "status", "--work-unit", "review-protocol"], root);
    expect(unreadable.exitCode).toBe(1);
    expect(JSON.parse(unreadable.stdout)).toMatchObject({
      state: "blocked",
      reason: "status-unavailable",
      remedy: {
        argv: ["arc", "review", "status", "--work-unit", "review-protocol"],
        text: expect.stringContaining("Resolve the operational failure"),
      },
    });

    await rm(boundaryPath);
    const missing = await runArc(["review", "status", "--work-unit", "review-protocol"], root);
    expect(missing.exitCode).toBe(1);
    expect(JSON.parse(missing.stdout)).toMatchObject({
      state: "blocked",
      reason: "status-unavailable",
      remedy: {
        argv: ["arc", "review", "status", "--work-unit", "review-protocol"],
        text: expect.stringContaining("Resolve the operational failure"),
      },
    });
  });

  it("distinguishes the singleton status route from a missing boundary record", async () => {
    const root = await fixture();
    const command = ["review", "status", "--work-unit", "review-protocol"];

    const result = await runArc(command, root);

    expect(result.exitCode).toBe(64);
    expect(JSON.parse(result.stdout)).toMatchObject({
      mode: "review-status",
      state: "blocked",
      nextAction: "stop",
      reason: "wrong-route",
      remedy: { argv: ["arc", "review", "status", "--help"] },
    });

    await removeStoreRecord(root, SlugSchema.parse("test-user"), recordReferences["review/integration-boundary"](
      OwnerIdentitySchema.parse({ type: "work-item", name: "review-protocol" })));
    const missing = await runArc(command, root);
    expect(missing.exitCode).toBe(1);
    expect(JSON.parse(missing.stdout)).toMatchObject({
      state: "blocked",
      reason: "status-unavailable",
      remedy: {
        argv: ["arc", "review", "status", "--work-unit", "review-protocol"],
        text: expect.stringContaining("Resolve the operational failure"),
      },
    });
  });

  it("returns a typed refusal when exact-target status runs outside an ARC project", async () => {
    const root = await createTempRepo("arc-review-status-outside-");
    roots.push(root);
    const target = {
      repository: "owner/repo",
      headRef: "feat/review-status",
      headSha: "d".repeat(40),
    };

    const result = await runArc([
      "review",
      "status",
      "--target",
      JSON.stringify(target),
    ], root);

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      mode: "review-status",
      target,
      state: "blocked",
      nextAction: "stop",
      reason: "status-unavailable",
      remedy: { argv: ["arc", "review", "status", "--target", JSON.stringify(target)] },
    });
  });

  it("completes and re-enters a clean local review through the public verbs", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root);

    await expect(access(prepared.reviewerPayload.reviewRoot)).resolves.toBeUndefined();
    await expect(invoke(root, ["review", "local", "resume", "-"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "suspended", nextAction: "wait" });

    const attested = await invoke(root, ["review", "local", "attest", "-"], {
      schemaVersion: 1,
      ...continuation(prepared),
      result: localResult(prepared, "clean"),
    });
    expect(attested).toMatchObject({ state: "attested-current", nextAction: "reduce" });
    await expect(access(prepared.reviewerPayload.reviewRoot)).rejects.toMatchObject({ code: "ENOENT" });

    await expect(invoke(
      root,
      ["review", "local", "prepare", "-"],
      localPrepareRequest(),
    )).resolves.toMatchObject({
      state: "review-complete",
      nextAction: "reduce",
      payload: { operationId: prepared.operationId },
    });
    await expect(invoke(root, ["review", "local", "resume", "-"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "review-complete", nextAction: "reduce" });
    await expect(invoke(root, ["review", "reduce", "-"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "advisory-complete", nextAction: "none" });
  });

  it("cancels a pending dispatch and accepts a fresh evaluator without settling the old review", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root);
    const request = { schemaVersion: 1, ...continuation(prepared) };
    const cancelled = await invoke(root, ["review", "local", "cancel", "-"], request);
    expect(cancelled).toMatchObject({ state: "cancelled", nextAction: "rerun-review" });
    expect(cancelled.payload).not.toHaveProperty("result");
    expect(cancelled.payload).not.toHaveProperty("receiptRef");
    await expect(access(prepared.reviewerPayload.reviewRoot)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(invoke(root, ["review", "local", "cancel", "-"], request)).resolves.toMatchObject({
      state: "terminal-operation", nextAction: "resume-review",
    });
    await expect(invoke(root, ["review", "local", "resume", "-"], request)).resolves.toMatchObject({
      state: "terminal-operation", nextAction: "rerun-review",
    });
    await expect(invoke(root, ["review", "local", "attest", "-"], {
      ...request, result: localResult(prepared, "clean"),
    })).resolves.toMatchObject({ state: "terminal-operation", nextAction: "rerun-review" });

    const fresh = await invoke(root, ["review", "local", "prepare", "-"], {
      ...localPrepareRequest(), evaluatorIdentity: "reviewer-2",
    });
    expect(fresh).toMatchObject({ state: "ready", nextAction: "launch-review" });
    const replacement = fresh.payload as LocalPreparePayload;
    expect(replacement.operationId).not.toBe(prepared.operationId);
    expect(replacement.target).toEqual(prepared.target);
    expect(replacement.request.evaluatorIdentity).toBe("reviewer-2");
    await expect(invoke(root, ["review", "local", "attest", "-"], {
      schemaVersion: 1, ...continuation(replacement), result: localResult(replacement, "clean"),
    })).resolves.toMatchObject({ state: "attested-current", nextAction: "reduce" });
    await expect(invoke(root, ["review", "local", "cancel", "-"], {
      schemaVersion: 1, ...continuation(replacement),
    })).resolves.toMatchObject({ state: "terminal-operation", nextAction: "resume-review" });
    await expect(invoke(root, ["review", "local", "resume", "-"], {
      schemaVersion: 1, ...continuation(replacement),
    })).resolves.toMatchObject({ state: "review-complete", nextAction: "reduce" });
    expect(await git(root, ["status", "--porcelain"])).toBe("");
  });

  it("settles local findings and replays the approved disposition through public verbs", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root);
    await expect(invoke(root, ["review", "local", "attest", "-"], {
      schemaVersion: 1,
      ...continuation(prepared),
      result: localResult(prepared, "findings"),
    })).resolves.toMatchObject({ state: "attested-current", nextAction: "reduce" });

    await expect(invoke(
      root,
      ["review", "local", "prepare", "-"],
      localPrepareRequest(),
    )).resolves.toMatchObject({
      state: "review-complete",
      nextAction: "reduce",
      payload: { operationId: prepared.operationId },
    });
    const reduced = await invoke(root, ["review", "reduce", "-"], {
      schemaVersion: 1,
      ...continuation(prepared),
    });
    expect(reduced).toMatchObject({ state: "findings", nextAction: "respond" });
    const responseSource = (reduced.payload as ReductionFindingsPayload).responseSource;
    const request = {
      schemaVersion: 1,
      source: responseSource,
      policyRequest: await responsePolicyRequest(root, responseSource),
      dispositions: await approvedRejection(root, responseSource),
    };
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport(request)))
      .resolves.toMatchObject({ state: "settled", nextAction: "reduce" });
    await expect(invoke(root, ["review", "respond", "-"], withReviewReport(request)))
      .resolves.toMatchObject({ state: "already-settled", nextAction: "reduce" });
    await expect(invoke(root, ["review", "local", "resume", "-"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "review-complete", nextAction: "reduce" });
    await expect(invoke(root, ["review", "reduce", "-"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "settled", nextAction: "none" });
  }, 60_000);

  it("serializes concurrent expiry sweeps and physically releases the source", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root, 1);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const request = { schemaVersion: 1, ...continuation(prepared) };

    const resumed = await Promise.all([
      invoke(root, ["review", "local", "resume", "-"], request),
      invoke(root, ["review", "local", "resume", "-"], request),
    ]);

    expect(resumed).toEqual([
      expect.objectContaining({ state: "expired", nextAction: "rerun-review" }),
      expect.objectContaining({ state: "expired", nextAction: "rerun-review" }),
    ]);
    await expect(access(prepared.reviewerPayload.reviewRoot)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(git(root, [
      "show-ref",
      "--verify",
      `refs/arc/review/local/${prepared.operationId}`,
    ])).rejects.toThrow();
  });

  it("renews an expired receipt-less operation when review reruns at the unchanged head", async () => {
    const root = await fixture();
    const expired = await prepareLocal(root, 1);
    await new Promise((resolve) => setTimeout(resolve, 10));

    await expect(invoke(root, ["review", "local", "resume", "-"], {
      schemaVersion: 1,
      ...continuation(expired),
    })).resolves.toMatchObject({ state: "expired", nextAction: "rerun-review" });

    const renewed = await prepareLocal(root, 60_000);
    expect(renewed.operationId).toBe(expired.operationId);
    await expect(invoke(root, ["review", "local", "resume", "-"], {
      schemaVersion: 1,
      ...continuation(renewed),
    })).resolves.toMatchObject({ state: "suspended", nextAction: "wait" });
    await expect(invoke(root, ["review", "local", "attest", "-"], {
      schemaVersion: 1,
      ...continuation(renewed),
      result: localResult(renewed, "clean"),
    })).resolves.toMatchObject({ state: "attested-current", nextAction: "reduce" });
  });

  it("keeps a renewed source live while an expiry sweep runs concurrently", async () => {
    const root = await fixture();
    const expired = await prepareLocal(root, 1);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const request = {
      schemaVersion: 1,
      ...continuation(expired),
    };

    const [renewed, resumed] = await Promise.all([
      prepareLocal(root, 60_000),
      invoke(root, ["review", "local", "resume", "-"], request),
    ]);

    expect(renewed.operationId).toBe(expired.operationId);
    expect(resumed).toMatchObject({
      state: expect.stringMatching(/^(expired|suspended)$/),
    });
    await expect(access(renewed.reviewerPayload.reviewRoot)).resolves.toBeUndefined();
    await expect(git(root, [
      "show-ref",
      "--verify",
      `refs/arc/review/local/${renewed.operationId}`,
    ])).resolves.toContain(renewed.operationId);
    await expect(invoke(root, ["review", "local", "resume", "-"], request))
      .resolves.toMatchObject({ state: "suspended", nextAction: "wait" });
  });

  it("accepts only one of two conflicting terminal results for one local operation", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root);
    const request = (result: "clean" | "findings") => ({
      schemaVersion: 1,
      ...continuation(prepared),
      result: localResult(prepared, result),
    });

    const results = await Promise.all([
      runArcWithStdin(["review", "local", "attest", "-"], root, `${JSON.stringify(request("clean"))}\n`),
      runArcWithStdin(["review", "local", "attest", "-"], root, `${JSON.stringify(request("findings"))}\n`),
    ]);

    expect(results.map((result) => result.exitCode).sort()).toEqual([0, 1]);
    const rejected = results.find((result) => result.exitCode === 1);
    expect(JSON.parse(rejected?.stdout.trim() ?? "{}")).toMatchObject({
      error: { code: "corrupt-state" },
    });
  });

  it("withdraws an unused frontline admission through public verbs and refuses its old ready response", async () => {
    const root = await fixture();
    const headSha = await git(root, ["rev-parse", "HEAD"]);
    const diffBaseSha = await git(root, ["merge-base", "main", "HEAD"]);
    const target = { kind: "change-set", baseRef: "main", diffBaseSha, headSha };
    const request = {
      schemaVersion: 1, target,
      changeSet: {
        schemaVersion: 1, changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine",
        changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary",
        assurance: { workContext: "work-unit", workClass: "Light" },
        activity: { selfReview: true, frontlineReview: true },
      },
      invocation: { mode: "force", sourceId: "coderabbit-cli" },
    };
    const ready = await invoke(root, ["review", "frontline", "resolve", "-"], request);
    expect(ready.state).toBe("ready");
    await expect(invoke(root, ["review", "frontline", "resolve", "-"], {
      ...request, invocation: { mode: "skip" },
    })).resolves.toMatchObject({ state: "skipped", nextAction: "none" });
    const refused = await runArcWithStdin(["review", "frontline", "run", "-"], root,
      JSON.stringify({ schemaVersion: 1, target, resolution: ready }));
    expect(refused.exitCode).toBe(1);
    const result = JSON.parse(refused.stdout);
    expect(result).toMatchObject({
      error: { code: "invalid-input" },
      diagnostics: [{ code: "frontline-admission-missing-admission" }],
      remedy: { argv: ["arc", "review", "frontline", "resolve", "-"], stdin: { target } },
    });
    await expect(invoke(root, ["review", "frontline", "resolve", "-"], result.remedy.stdin))
      .resolves.toMatchObject({ state: "skipped", nextAction: "none" });
  });

  it("requires fresh classification after a target changes and accepts the fresh resolve request", async () => {
    const root = await fixture();
    const target = { kind: "change-set", baseRef: "main",
      diffBaseSha: await git(root, ["merge-base", "main", "HEAD"]),
      headSha: await git(root, ["rev-parse", "HEAD"]),
    };
    const request = {
      schemaVersion: 1, target,
      changeSet: {
        schemaVersion: 1, changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine",
        changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary",
        assurance: { workContext: "work-unit", workClass: "Light" },
        activity: { selfReview: true, frontlineReview: true },
      },
      invocation: { mode: "force", sourceId: "coderabbit-cli" },
    };
    const ready = await invoke(root, ["review", "frontline", "resolve", "-"], request);
    expect(ready.state).toBe("ready");
    await expect(invoke(root, ["review", "frontline", "resolve", "-"], {
      ...request, invocation: { mode: "skip" },
    })).resolves.toMatchObject({ state: "skipped", nextAction: "none" });
    await writeFile(join(root, "reviewed.txt"), "changed target\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "change reviewed content"]);
    const attested = await runArc(["attest", "review-protocol", "--json"], root);
    expect(attested.exitCode).toBe(1);
    const refresh = JSON.parse(attested.stdout);
    expect(refresh).toMatchObject({ status: "blocked", nextAction: "establish-new-root" });
    const refreshed = await runArc(refresh.continuation.argv.slice(1), root);
    expect(refreshed.exitCode, refreshed.stderr || refreshed.stdout).toBe(0);
    await commitState(root, "record changed Candidate");
    const current = { ...target, headSha: await git(root, ["rev-parse", "HEAD"]) };
    const refused = await runArcWithStdin(["review", "frontline", "run", "-"], root,
      JSON.stringify({ schemaVersion: 1, target: current, resolution: ready }));
    expect(refused.exitCode).toBe(1);
    const refusal = JSON.parse(refused.stdout);
    expect(refusal).toMatchObject({
      diagnostics: [{ code: "frontline-admission-stale-target" }],
      remedy: { argv: ["arc", "review", "frontline", "resolve", "--schema"] },
    });
    expect(refusal.remedy).not.toHaveProperty("stdin");
    const contract = await runArc(refusal.remedy.argv.slice(1), root);
    expect(contract.exitCode, contract.stderr || contract.stdout).toBe(0);
    const schema = JSON.parse(contract.stdout);
    expect(schema.rootId).toBe("urn:arc:schema:review-frontline-resolve-request");
    expect(schema.schemas["review-frontline-resolve-request"]).toMatchObject({
      type: "object", properties: { changeSet: expect.any(Object), target: expect.any(Object) },
    });
    const resolved = await invoke(root, ["review", "frontline", "resolve", "-"], {
      ...request, target: current, changeSet: { ...request.changeSet, reviewRisk: "sensitive" },
    });
    expect(resolved).toMatchObject({
      state: "skipped", nextAction: "none",
      diagnostics: [{ code: "frontline-window-closed" }],
      payload: { routing: { facts: { reviewRisk: "sensitive" } } },
    });
  });

  it("replays an active frontline admission without waiting for its provider to finish", async () => {
    const root = await fixture();
    const target = { kind: "change-set", baseRef: "main",
      headSha: await git(root, ["rev-parse", "HEAD"]),
      diffBaseSha: await git(root, ["merge-base", "main", "HEAD"]),
    };
    const bin = join(root, ".git", "provider-bin");
    const started = join(root, ".git", "provider-started");
    const release = join(root, ".git", "provider-release");
    const executable = join(bin, "coderabbit");
    await mkdir(bin);
    await writeFile(executable, ["#!/bin/sh",
      'if [ "${1:-}" = "--version" ]; then printf "coderabbit 0.6.5\\n"; exit 0; fi',
      'printf "started\\n" > "$STARTED_FILE"',
      'while [ ! -f "$RELEASE_FILE" ]; do sleep 0.1; done',
      ...fakeCodeRabbitCompletionLines(0), ""].join("\n"));
    await chmod(executable, 0o755);
    const request = {
      schemaVersion: 1, target,
      changeSet: {
        schemaVersion: 1, changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine",
        changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary",
        assurance: { workContext: "work-unit", workClass: "Light" },
        activity: { selfReview: true, frontlineReview: true },
      },
      invocation: { mode: "force", sourceId: "coderabbit-cli" },
    };
    const ready = await invoke(root, ["review", "frontline", "resolve", "-"], request);
    const running = runArcWithStdin(["review", "frontline", "run", "-"], root,
      JSON.stringify({ schemaVersion: 1, target, resolution: ready, timeoutMs: 30_000 }), {
        env: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, STARTED_FILE: started, RELEASE_FILE: release },
      });
    try {
      await expect.poll(async () => access(started).then(() => true, () => false), { timeout: 10_000 }).toBe(true);
      await expect(invoke(root, ["review", "frontline", "resolve", "-"], {
        ...request, invocation: { mode: "skip" },
      })).resolves.toMatchObject({ state: "ready", payload: ready.payload });
    } finally {
      await writeFile(release, "release\n");
      await running;
    }
    expect(envelope(await running)).toMatchObject({ state: "clean", nextAction: "none" });
  }, 60_000);

  it("serializes overlapping exact-head frontline reviews through public verbs", async () => {
    const root = await fixture();
    const headSha = await git(root, ["rev-parse", "HEAD"]);
    const diffBaseSha = await git(root, ["merge-base", "main", "HEAD"]);
    const kind = "change-set";
    const baseRef = "main";
    const bin = join(root, ".git", "provider-bin");
    const countFile = join(root, ".git", "coderabbit-runs");
    const executable = join(bin, "coderabbit");
    await mkdir(bin);
    await writeFile(executable, [
      "#!/bin/sh",
      "if [ \"${1:-}\" = \"--version\" ]; then",
      "  printf 'coderabbit 0.6.5\\n'",
      "  exit 0",
      "fi",
      "printf 'run\\n' >> \"$COUNT_FILE\"",
      "sleep 1",
      ...fakeCodeRabbitCompletionLines(0),
      "",
    ].join("\n"), "utf8");
    await chmod(executable, 0o755);
    const environment = {
      COUNT_FILE: countFile,
      PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
    };
    const resolveRequest = {
      schemaVersion: 1,
      target: { kind, baseRef, diffBaseSha, headSha },
      changeSet: {
        schemaVersion: 1,
        changeSetState: "known",
        contentKind: "code-bearing",
        reviewRisk: "routine",
        changeDeterminacy: "ordinary",
        ownership: "self",
        surfaceAuthority: "ordinary",
        assurance: { workContext: "work-unit", workClass: "Light" },
        activity: { selfReview: true, frontlineReview: true },
      },
      invocation: { mode: "force", sourceId: "coderabbit-cli" },
    };
    const resolved = await invoke(root, ["review", "frontline", "resolve", "-"], resolveRequest);
    expect(resolved).toMatchObject({ state: "ready", nextAction: "run-frontline" });
    const runRequest = {
      schemaVersion: 1,
      target: { kind, baseRef, diffBaseSha, headSha },
      resolution: resolved,
      timeoutMs: 5_000,
    };
    const [firstResult, secondResult] = await Promise.all([
      runArcWithStdin(
        ["review", "frontline", "run", "-"],
        root,
        `${JSON.stringify(runRequest)}\n`,
        { env: environment },
      ),
      runArcWithStdin(
        ["review", "frontline", "run", "-"],
        root,
        `${JSON.stringify(runRequest)}\n`,
        { env: environment },
      ),
    ]);
    const first = envelope(firstResult);
    expect(first).toMatchObject({ state: "clean", nextAction: "none" });
    const second = envelope(secondResult);
    expect(second).toMatchObject({ state: "clean", nextAction: "none" });
    expect((await readFile(countFile, "utf8")).trim().split("\n")).toHaveLength(1);

    await expect(invoke(root, ["review", "frontline", "resolve", "-"], resolveRequest))
      .resolves.toMatchObject({ state: "skipped", nextAction: "none" });

    await expect(invoke(root, ["review", "reduce", "-"], {
      schemaVersion: 1,
      ...continuation(first.payload as FrontlineTerminalPayload),
    })).resolves.toMatchObject({
      state: "advisory-complete",
      nextAction: "none",
      payload: {
        frontlineOutcomeRef: expect.any(String),
        frontlineFollowUp: { action: "stop" },
      },
    });
  });
});
