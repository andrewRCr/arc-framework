/** Seeded work unit and CLI requests shared by the end-to-end review suites. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";

import { gitExec } from "../../src/lib/io-context.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { ReviewChunkingResolveEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import type { ReviewScopeMode } from "../../src/scripts/review-gate/core/review-primitives.js";
import { resolveLocalReviewInvocation } from "../../src/scripts/review-gate/runtime/local-review-invocation.js";
import { git, runArc, runArcWithStdin, type RunResult } from "../e2e/helpers.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { makeMetaFixture } from "./meta-fixture.js";
import { seedReviewBaseRemote } from "./review-base-remote.js";
import { seedLocalReviewLaunch } from "./store/review-launch.js";
import { seedWorkUnit } from "./store/seed-work-unit.js";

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

export interface LocalPreparePayload {
  operationId: string;
  operationRef?: string;
  persistedVersion: number;
  target: ReviewTarget;
  request: { evaluatorIdentity: string };
  reviewerPayload: {
    reviewRoot: string;
    reviewerInstructions: string;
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
    proposedVerification?: "targeted" | "focused" | "full";
    findings: unknown[];
    dispositionSetId: string;
  };
}

interface AwaitingApprovalPayload {
  proposal: ProposedDispositionState;
}

export interface ReductionFindingsPayload {
  responseSource: {
    kind: "attested-local";
    receiptRef: string;
  };
}

export function envelope(result: RunResult): ReviewEnvelope {
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  return JSON.parse(result.stdout.trim()) as ReviewEnvelope;
}

export async function invoke(root: string, command: string[], request: unknown): Promise<ReviewEnvelope> {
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
export async function commitState(root: string, message: string): Promise<void> {
  if (onStore()) expect(await git(root, ["diff", "--cached", "--name-only"])).toBe("");
  else await git(root, ["commit", "-m", message]);
}

/** seed a verified work unit on its branch and enter its store's review route */
export async function seedReviewWorkUnit(root: string, withIntermediateCommit = false): Promise<void> {
  const initialized = await runArc(["init", "--yes", "--name", "review-protocol"], root);
  expect(initialized.exitCode, initialized.stderr || initialized.stdout).toBe(0);
  await git(root, ["add", ".arc", ".gitignore", ".ignore"]);
  await git(root, ["commit", "-m", "install ARC"]);
  await seedReviewBaseRemote(root);
  await git(root, ["switch", "-c", "feat/review-protocol"]);
  if (withIntermediateCommit) {
    await writeFile(join(root, "common.txt"), "change later included by main\n", "utf8");
    await git(root, ["add", "common.txt"]);
    await git(root, ["commit", "-m", "add shared ancestor change"]);
  }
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
  if (!onStore()) {
    const attested = await runArc(["attest", "review-protocol", "--json"], root);
    expect(attested.exitCode, attested.stderr || attested.stdout).toBe(0);
  }
  await commitState(root, "record verification");
  expect(await git(root, ["status", "--porcelain"])).toBe("");
}

/** The operation a continuation names: the store also takes the owner-bearing reference its preparation emitted. */
export function continuation(prepared: { operationId: string; operationRef?: string }): { operationId: string; operationRef?: string } {
  return { operationId: prepared.operationId,
    ...(prepared.operationRef === undefined ? {} : { operationRef: prepared.operationRef }) };
}

export function localPrepareRequest(freshnessMs?: number, evaluatorIdentity = "reviewer-1") {
  return {
    schemaVersion: 1,
    evaluatorIdentity,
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

export async function prepareLocal(root: string, freshnessMs?: number, evaluatorIdentity?: string,
  scopeMode?: ReviewScopeMode): Promise<LocalPreparePayload> {
  const prepared = await invoke(
    root,
    ["review", "local", "prepare", "-", "--json"],
    { ...localPrepareRequest(freshnessMs, evaluatorIdentity),
      ...(scopeMode === undefined ? {} : { policyJudgment: { scopeMode } }) },
  );
  expect(prepared).toMatchObject({ state: "ready", nextAction: "launch-review" });
  return prepared.payload as LocalPreparePayload;
}

/** supply the exact launch a fixture's attested look needs before response */
export async function nameFixtureReviewInLaunch(root: string, operationId: string): Promise<void> {
  if (!onStore()) return;
  const { store, workItem } = await resolveLocalReviewInvocation({ cwd: root, exec: gitExec });
  if (store === undefined || workItem === undefined) throw new Error("Expected a native review owner");
  const outcome = await createReviewOutcomePort(store, workItem).read(operationId);
  if (outcome === null) throw new Error("Expected the attested local look");
  await seedLocalReviewLaunch(store, workItem, outcome.value);
}

export async function approvedRejection(
  root: string,
  source: ReductionFindingsPayload["responseSource"],
) {
  const prepared = await invoke(root, ["review", "respond", "-", "--json"], withReviewReport({
    schemaVersion: 1,
    source,
    proposal: {
      ...(onStore() ? {} : { proposedVerification: "full" }),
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


/** pass only the binding and explicit scope choice produced by launch sizing */
export function launchSizing(result: unknown) {
  const { sizedAt, selectedScope } = ReviewChunkingResolveEnvelopeSchema.parse(result).payload;
  if (sizedAt === undefined) throw new Error("Expected the sizing result to carry sizedAt");
  return { sizedAt, ...(selectedScope === undefined ? {} : { scope: selectedScope }) };
}
