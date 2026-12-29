/** set up and publish a hand-resolved Errand base conflict */
import { writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect } from "vitest";
import { ReviewContinuationSchema } from "../../src/scripts/review-gate/core/review-continuation.js";
import { runArcWithStdin } from "../e2e/helpers.js";
import { acceptReviewStop } from "./accept-review-stop.js";
import { slug, branch, claimId, repository, pullRequest, maxPasses, type History, hostedCheckout } from "./hosted-admission-e2e.js";

/** set up the separate base and Errand changes that conflict on merge */
export async function conflictFixture(history?: History, sources?: string, vehicle: "errand" | "awaiting-errand" = "awaiting-errand",
  fileThreshold?: number, stopBeforeConflict = false, basePath = "change.ts") {
  const fixture = await hostedCheckout(history, maxPasses, vehicle, sources, fileThreshold);
  const acceptedStop = stopBeforeConflict ? await acceptReviewStop(fixture.cwd) : undefined;
  const { git, cwd } = fixture;
  await git("switch", "--detach", fixture.baseTipSha);
  await writeFile(join(cwd, basePath), basePath === "package-lock.json" ? "{}\n"
    : history === "binary-conflict" ? "base\0" : "export const value = false;\n");
  await git("add", basePath);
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
  return { ...fixture, expectedBase, mergeRequest, acceptedStop,
    start: (manual = true) => fixture.errandMerge({ kind: "reconcile-base", request: mergeRequest, expectedBase, manual }) };
}

/** enter the conflict and return the printed reconcile request */
export async function beginConflict(fixture: Awaited<ReturnType<typeof conflictFixture>>): Promise<unknown> {
  const result = await fixture.start();
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const stopped = JSON.parse(result.stdout);
  expect(stopped).toMatchObject({ state: "conflict", continuation: { kind: "remedy" } });
  return stopped.continuation.remedy.stdin;
}

/** commit the fixture's hand resolution */
export async function commitConflictResolution(fixture: Awaited<ReturnType<typeof conflictFixture>>) {
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = Boolean(process.env.VALUE);\n");
  await fixture.git("add", "change.ts");
  await fixture.git("commit", "-m", "Resolve the base conflict");
  return fixture.git("rev-parse", "HEAD");
}

/** run the printed conflict step, approve its push and re-enter at the published head */
export async function pushConflictForHostedReview(fixture: Awaited<ReturnType<typeof conflictFixture>>, localUnavailable = false) {
  const started = await fixture.start();
  expect(started.exitCode, started.stderr || started.stdout).toBe(0);
  const command = ReviewContinuationSchema.parse(JSON.parse(started.stdout).continuation.remedy);
  expect(command.argv[0]).toBe("arc");
  const supply = command.supply?.find(member => member.path.join(".") === "localCodeReaderUnavailable");
  expect(supply?.detail).toContain("optional");
  const additions = localUnavailable && supply !== undefined ? { [supply.path.join(".")]: true } : {};
  const invoke = (printed: typeof command, input: unknown = printed.stdin) =>
    runArcWithStdin(printed.argv.slice(1), fixture.cwd, JSON.stringify(input),
      { env: { PATH: `${fixture.bin}${delimiter}${process.env.PATH}` } });
  const actualHead = await commitConflictResolution(fixture);
  const result = await invoke(command, { ...command.stdin as object, ...additions });
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const planned = JSON.parse(result.stdout);
  expect(planned).toMatchObject({ actualHead, review: {
    kind: "push-for-hosted", push: { requiresApproval: true, argv: ["git", "push", "origin",
      `${actualHead}:refs/heads/${branch}`] }, continuation: { stdin: { kind: "after-conflict-push" } },
  } });
  const reentry = ReviewContinuationSchema.parse(planned.review.continuation);
  const waiting = await invoke(reentry);
  expect(JSON.parse(waiting.stdout)).toMatchObject({ state: "blocked", detail: expect.stringContaining("published") });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toBe(
    `${fixture.headSha}\trefs/heads/${branch}`);
  await fixture.git(...(planned.review.push.argv as string[]).slice(1));
  await fixture.reportHead(actualHead, fixture.expectedBase);
  return { actualHead, result: await invoke(reentry) };
}
