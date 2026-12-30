/** native withdrawal requires fresh readiness while preserving the design unit's recorded authority */
import { expect, it, onTestFinished } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { acceptReviewStop } from "../helpers/accept-review-stop.js";
import { handleReviewPrePublication } from "../../src/handlers/review.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { readStoredSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { prepareNativePublicationClaim } from "../../src/lib/store/kinds/review/integration-boundary/publication.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { readSingletonPublicationReadiness } from "../../src/scripts/review-gate/runtime/readiness-binding.js";
import { runSingletonStorePublish } from "../../src/lib/work-unit/verbs/publish-store.js";
import { seedCriteriaWalkAt } from "../helpers/store/review-launch.js";
import type { SingletonPublicationBoundary } from "../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { runReopen } from "../../src/lib/work-unit/verbs/reopen.js";
import { buildStoreCurrentWuReconcile } from "../../src/lib/work-unit/store-current-wu-reconcile.js";
import type { ExecuteTransitionContext } from "../../src/lib/work-unit/lifecycle-executor.js";
import type { CurrentWuReconcileHost } from "../../src/lib/work-unit/side-effects/discharge-dep-edges.js";
import { timeLimit } from "../helpers/time-limit.js";

it.each([{ accepted: false, keepPr: false }, { accepted: false, keepPr: true },
  { accepted: true, keepPr: false }, { accepted: true, keepPr: true }])("requires fresh readiness after native reopen with %j", async ({ accepted, keepPr }) => {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd } = h.native;
  let hostState: "absent" | "open" | "draft" = "absent", hostHead = "";
  const exec: typeof h.native.exec = async (command, args, options) => {
    if (command === "gh") {
      const request = { number: 42, state: "OPEN", isDraft: hostState === "draft", headRefName: "feat/example",
        baseRefName: "main", headRefOid: hostHead, url: "https://github.com/owner/repository/pull/42" };
      return { stdout: JSON.stringify(args[1] === "list" ? hostState === "absent" ? [] : [request] : request), stderr: "" };
    }
    if (args.join(" ") === "config --get remote.origin.url") return { stdout: "https://github.com/owner/repository.git", stderr: "" };
    return h.native.exec(command, args, options);
  };
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const projectId = "123e4567-e89b-42d3-a456-426614174099", branch = "feat/example";
  await h.reference.seedProject(projectId);
  await git("config", "arc.identity", "test-user");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "branch.base: main\nreview.standard_sources: [codex-pr]\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  await git("push", "origin", "HEAD:refs/heads/main");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "example.ts"), "export const value = 1;\n");
  await git("add", "example.ts");
  await git("commit", "-m", "Implement example");
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "test-user", createdAt: "2026-10-20T12:00:00Z",
    createdFor: { kind: "work-unit", name: "example" } });
  const primary = await h.reference.seedMeta("example", { design: ["spec-example.md"], taskList: "tasks-example.md", branch: null }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  await h.reference.seed(recordReferences["work-item/spec"](primary.reference.owner), "# Example\n");
  await h.reference.seed(recordReferences["work-item/task-list"](primary.reference.owner),
    "# Task List: Example\n\n## **Phase 1:** Verification\n\n### `[x]` **1.1 Verify feature**\n\n## Success Criteria\n\n- [x] The example is built.\n");
  const owner = primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const invocation = { ...h.native, exec, workItem: owner };
  const headSha = await git("rev-parse", "HEAD");
  if (accepted) {
    await seedCriteriaWalkAt(h.reference.store, owner, { repositoryId: projectId, headSha, skippedReads: [
      { read: "criteria", reason: "no-reader" }, { read: "code", reason: "owner-accepted" }] });
    await acceptReviewStop(cwd, invocation);
  }
  else {
    await seedCriteriaWalkAt(h.reference.store, owner, { repositoryId: projectId, headSha,
      owedCodeRead: { sources: ["codex-pr"] }, skippedReads: [{ read: "criteria", reason: "no-reader" }] });
  }
  const review = async (judgments: unknown = {}) => {
    let output = "";
    const exits: number[] = [];
    await handleReviewPrePublication("example", { selfReview: "settled", lanes: "lanes.json" }, {
      resolveRoot: () => cwd, readText: async () => JSON.stringify(judgments), write: text => { output += text; },
      setExitCode: code => exits.push(code) }, undefined, invocation);
    expect(exits, output).toEqual([]);
    return JSON.parse(output) as { locus: string; reservation: unknown };
  };
  const ready = await review();
  expect(ready).toHaveProperty("locus", "publication-ready");
  if (accepted) expect(ready).toHaveProperty("closure.acceptedStop.kind", "holds");
  else expect(ready.reservation).not.toBeNull();
  const readBoundary = () => readStoredSubmissionBoundaryVersioned(cwd, "example", { store: h.reference.store, owner: primary.reference.owner });
  const snapshot = await readBoundary();
  if (snapshot.boundary?.schemaVersion !== 3) throw new Error("Expected native readiness");
  let claimVersion = snapshot.version;
  const { family } = createReviewCompositionContext(invocation);
  const readBinding = () => readSingletonPublicationReadiness({ store: h.reference.store, workItem: primary.reference.owner,
    inFlight: family.ports.inFlight, repositoryId: projectId });
  const forbidden = (): Promise<never> => Promise.reject(new Error("tracked lifecycle access"));
  const ctx: ExecuteTransitionContext & CurrentWuReconcileHost = { cwd, store: h.reference.store, currentWuReconcile: buildStoreCurrentWuReconcile(cwd, h.reference.store),
    indexFs: { readdir: forbidden, readFile: forbidden }, setPhase: forbidden, relocateArtifacts: forbidden,
    reconcileBranch: forbidden, reconcileWorkUnitWorktree: forbidden, writeSoftFields: forbidden,
    writeBranchField: forbidden, writeDesignField: forbidden, writeCurrentWorkflowField: forbidden,
    sideEffects: { "withdraw-pr": Object.assign(async () => undefined, { prepareWithdrawal: async () => ({
      name: "withdraw-pr", run: async () => { hostState = keepPr ? "draft" : "absent"; },
      retryCommand: ["gh", "pr", keepPr ? "ready" : "close", branch, ...(keepPr ? ["--undo"] : [])],
    }) }) } };
  const publish = (boundary: SingletonPublicationBoundary) => runSingletonStorePublish({ ...ctx, store: h.reference.store }, {
    name: "example", boundary, readHead: () => git("rev-parse", "HEAD"),
    mergeGate: { approvedHead: headSha, readHeadTree: () => git("rev-parse", "HEAD^{tree}"),
      run: async () => ({ kind: "result", exitCode: 0, result: { status: "none declared", checks: [],
        tree: await git("rev-parse", "HEAD^{tree}") } }) },
    prepareClaim: boundary => prepareNativePublicationClaim({ store: h.reference.store, cwd, owner,
      boundary, expectedVersion: claimVersion, readReadinessBinding: readBinding }),
  });
  expect(await publish(snapshot.boundary)).toHaveProperty("status", "published");
  const claimed = await readBoundary();
  if (claimed.boundary?.schemaVersion !== 3) throw new Error("Expected the publication claim");
  claimVersion = claimed.version;
  expect(await publish(claimed.boundary)).toHaveProperty("status", "unchanged");
  hostState = "open"; hostHead = headSha;
  const decisions = createReviewDecisionPort(h.reference.store, primary.reference.owner), beforeDecisions = await decisions.list();
  expect(await runReopen(ctx, { name: "example", prMerged: false, withdrawMode: keepPr ? "draft" : "close" })).toHaveProperty("status", "reopened");
  expect(hostState).toBe(keepPr ? "draft" : "absent");
  const pending = (await readBoundary()).boundary;
  if (pending?.schemaVersion !== 3) throw new Error("Expected the withdrawn boundary");
  expect(pending).toMatchObject({ locus: "review-pending", readinessBinding: null, reservation: null, headSha });
  expect(await publish(pending)).toMatchObject({ status: "rejected", remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
  const refreshed = await review({});
  expect(refreshed).toMatchObject({ locus: "publication-ready", reservation: ready.reservation });
  expect(await decisions.list()).toEqual(beforeDecisions);
  expect(lifecycleSuccess(await h.reference.store.read({ reference: primary.reference })).fields).toMatchObject({ state: "Active" });
  const renewed = await readBoundary();
  if (renewed.boundary?.schemaVersion !== 3) throw new Error("Expected renewed readiness");
  claimVersion = renewed.version;
  expect(await publish(renewed.boundary)).toHaveProperty("status", "published");
  hostState = "open";
  expect(await runReopen(ctx, { name: "example", prMerged: false, withdrawMode: keepPr ? "draft" : "close" })).toHaveProperty("status", "reopened");
  await writeFile(join(cwd, "example.ts"), "export const value = 2;\n");
  await git("commit", "-am", "Adjust example");
  expect(await publish(renewed.boundary)).toMatchObject({ status: "rejected", reason: expect.stringContaining("checkout moved") });
  expect(await decisions.list()).toEqual(beforeDecisions);
}, timeLimit("derived43790ms"));
