/** A local review prepared through the built CLI, for tests that run commands in its root. */
import { access, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";

import { cleanupTempDir, commitAll, createTempRepo, git, runArcNoTty, runArcWithStdin } from "../e2e/helpers.js";
import { localReviewResult, type PreparedLocalReview } from "./in-process-review.js";
import { seedReviewBaseRemote } from "./review-base-remote.js";
import { criteriaWalkLaunch } from "./review-protocol.js";
import { seedWorkUnit } from "./store/seed-work-unit.js";

const workUnit = "review-root";
const branch = `feat/${workUnit}`;
export const reviewHookPath = join(".arc", "system", ".internal", "harness-hooks", "common");

interface PreparedReview extends PreparedLocalReview {
  operationRef?: string;
  reviewerPayload: PreparedLocalReview["reviewerPayload"] & { reviewRoot: string };
}

const prepareRequest = {
  schemaVersion: 1,
  evaluatorIdentity: "reviewer-1",
  routingFacts: {
    contentKind: "code-bearing",
    reviewRisk: "routine",
    changeDeterminacy: "ordinary",
    ownership: "self",
    surfaceAuthority: "ordinary",
  },
};

export async function prepareReviewRoot(options: { omitClearScript?: boolean } = {}) {
  const author = await createTempRepo("arc-review-root-");
  try {
    const initialized = await runArcNoTty(["init", "--yes", "--name", workUnit], author);
    expect(initialized.exitCode, initialized.stderr).toBe(0);
    await commitAll(author, "install ARC");
    await seedReviewBaseRemote(author);
    await git(author, ["switch", "-c", branch]);
    await seedWorkUnit(author, workUnit, {
      identity: "test-user", branch, bind: author,
      meta: {
        state: "Active", owner: "test-user", branch, workClass: "Light", priority: "P2",
        design: [`spec-${workUnit}.md`], taskList: `tasks-${workUnit}.md`, lastCompleted: "verification", nextAction: "verification complete",
      },
      taskList: "# Task List: Review Root\n\n## **Phase 1:** Verification\n\n### `[x]` **1.1 Verification complete**\n"
        + "\n## Success Criteria\n\n- [x] The reviewed file holds the change.\n",
      records: [{ kind: "work-item/spec", content: "# Review root\n" }],
    });
    await writeFile(join(author, ".git", "info", "exclude"), ".arc/system/.internal/worktree-marker.json\n", { flag: "a" });
    if (options.omitClearScript) await rm(join(author, reviewHookPath, "clear-codex-recovery-pending.mjs"));
    await writeFile(join(author, "reviewed.txt"), "reviewed change\n");
    await commitAll(author, "add reviewed change");
    const sized = await runArcWithStdin(["review", "changeset", "resolve", "-"], author, JSON.stringify({ schemaVersion: 1, forLaunch: true }));
    expect(sized.exitCode, sized.stderr || sized.stdout).toBe(0);
    const launch = criteriaWalkLaunch(JSON.parse(sized.stdout), "source:reviewed.txt");
    const prepared = await runArcWithStdin(["review", "local", "prepare", "-", "--json"], author, JSON.stringify({ ...prepareRequest, launch }));
    expect(prepared.exitCode, prepared.stderr || prepared.stdout).toBe(0);
    const envelope = JSON.parse(prepared.stdout) as { state: string; payload: PreparedReview };
    expect(envelope.state, prepared.stdout).toBe("ready");
    return { author, checkout: envelope.payload.reviewerPayload.reviewRoot, prepared: envelope.payload };
  } catch (error) {
    await cleanupTempDir(author);
    throw error;
  }
}

export type ReviewRootFixture = Awaited<ReturnType<typeof prepareReviewRoot>>;

export async function attestAndExpectReleased({ author, checkout, prepared }: ReviewRootFixture): Promise<void> {
  const request = { ...localReviewResult(prepared, "review-root-run", []), operationRef: prepared.operationRef };
  const result = await runArcWithStdin(["review", "local", "attest", "-", "--json"], author, JSON.stringify(request));
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ state: "attested-current", nextAction: "reduce" });
  await expect(access(checkout)).rejects.toMatchObject({ code: "ENOENT" });
}
