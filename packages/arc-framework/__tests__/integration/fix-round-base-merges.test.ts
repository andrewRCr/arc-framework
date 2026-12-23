/** a fix round's launch counts the base's landings since the previous look that touch the change's own paths */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { ReviewLaunchSchema, type ReviewLaunch } from "../../src/lib/store/kinds/review/launch/schema.js";
import { bindReviewFixRound, ReviewFixRoundSchema } from "../../src/scripts/review-gate/core/review-fix-round.js";
import { countFixRoundBaseMerges } from "../../src/scripts/review-gate/runtime/fix-round-base-merges.js";
import { makeGitExec } from "../helpers/integration.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";

// each case took well under a second on Linux
const caseLimitMs = 30_000;
const owner = { type: "work-item", name: "example", uid: "123e4567-e89b-42d3-a456-426614174099" } as const;
const digest = (character: string) => `sha256:${character.repeat(64)}`;

/** a base whose landings touch the change's file, another file, and the change's file again */
async function history() {
  const cwd = await createTempRepoCore({ prefix: "arc-fix-round-merges-" });
  onTestFinished(() => removeGitBackedDir(cwd));
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const write = async (path: string, text: string) => {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), text);
  };
  const land = async (branch: string, path: string, text: string) => {
    await git("switch", "-c", branch, "main");
    await write(path, text);
    await git("add", "-A");
    await git("commit", "-m", `change ${path}`);
    await git("switch", "main");
    await git("merge", "--no-ff", branch, "-m", `Merge ${branch}`);
    return git("rev-parse", "HEAD");
  };
  await write("src/report.ts", "export const report = 1;\n");
  await write("docs/notes.md", "notes\n");
  await git("add", "-A");
  await git("commit", "-m", "start");
  const start = await git("rev-parse", "HEAD");
  await git("switch", "-c", "feat/change");
  await write("src/report.ts", "export const report = 2;\n");
  await git("commit", "-am", "change the report");
  const head = await git("rev-parse", "HEAD");
  await git("switch", "main");
  const overlapping = await land("other/one", "src/report.ts", "export const report = 3;\n");
  const apart = await land("other/two", "docs/notes.md", "more notes\n");
  const again = await land("other/three", "src/report.ts", "export const report = 4;\n");
  return { cwd, exec, git, start, head, tips: { overlapping, apart, again } };
}

function errandLook(baseTipSha: string, headSha: string): ReviewLaunch {
  return ReviewLaunchSchema.parse({ schemaVersion: 1, id: randomUUID(), repositoryId: "project-1", recordedAt: new Date().toISOString(),
    codeRead: { kind: "local", requestId: digest("a"), logicalPass: 1, baseTipSha, retryGeneration: 0, orderedRead: null },
    binding: { kind: "errand", headSha } });
}

function singletonLook(baseTipSha: string, headSha: string, extra: Record<string, unknown> = {}): ReviewLaunch {
  return ReviewLaunchSchema.parse({ schemaVersion: 1, id: randomUUID(), repositoryId: "project-1", recordedAt: new Date().toISOString(),
    artifacts: { design: [{ part: "spec", version: "v1" }], taskList: "v1" }, criteria: [],
    criteriaRead: { baseTipSha, diffBaseSha: baseTipSha },
    binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha } }, ...extra });
}

const count = (h: Awaited<ReturnType<typeof history>>, launches: ReviewLaunch[], current: ReviewLaunch) =>
  countFixRoundBaseMerges({ exec: h.exec, cwd: h.cwd, producer: "arc review launch" }, launches, { launchId: current.id });

describe("the overlapping base merges between two fix rounds", () => {
  it.each([
    ["zero where the base did not move", "start", 0],
    ["one for a landing on the change's paths", "overlapping", 1],
    ["two, leaving out the landing on other paths", "again", 2],
  ] as const)("counts %s, on an Errand's local looks", async (_case, tip, value) => {
    const h = await history();
    const earlier = errandLook(h.start, h.head);
    const round = errandLook(tip === "start" ? h.start : h.tips[tip], h.head);
    const counted = await count(h, [earlier, round], round);
    expect(counted).toMatchObject({ measure: "overlapping-base-merges-between-fix-rounds", producer: "arc review launch",
      event: "launch carrying a fix round", units: "merges", status: "observed", value,
      launches: { previous: earlier.id, current: round.id } });
    expect(counted.status === "observed" && counted.merges).toEqual(
      value === 0 ? [] : value === 1 ? [h.tips.overlapping] : [h.tips.again, h.tips.overlapping]);
  }, caseLimitMs);

  it("counts each landing once over consecutive rounds, on a singleton's looks", async () => {
    const h = await history();
    const looks = [singletonLook(h.start, h.head), singletonLook(h.tips.overlapping, h.head), singletonLook(h.tips.again, h.head)];
    const [, second, third] = looks;
    if (second === undefined || third === undefined) throw new Error("three looks");
    const counts = [await count(h, looks, second), await count(h, looks, third)];
    expect(counts.map(counted => counted.status === "observed" ? counted.merges : null))
      .toEqual([[h.tips.overlapping], [h.tips.again]]);
    expect(counts[0]?.identity).not.toBe(counts[1]?.identity);
  }, caseLimitMs);

  it("finds a published round's launch by the answers it holds, and keeps one identity when read again", async () => {
    const h = await history();
    const answers = [{ fixId: "report:F1", shippedOutcomeChanged: true, addsDeferral: false }];
    const fixRound = bindReviewFixRound(ReviewFixRoundSchema.parse({ repositoryId: "project-1", owner,
      code: { source: { kind: "attested-local", receiptRef: "receipt-1" }, dispositionSetId: digest("d") }, answers }));
    const earlier = singletonLook(h.start, h.head);
    const launch = singletonLook(h.tips.overlapping, h.head, { postPublicationFixes: answers });
    const input = { exec: h.exec, cwd: h.cwd, producer: "arc review local prepare" } as const;
    const first = await countFixRoundBaseMerges(input, [earlier, launch], { fixRound });
    const again = await countFixRoundBaseMerges(input, [earlier, launch, singletonLook(h.tips.again, h.head)], { fixRound });
    expect(first).toMatchObject({ status: "observed", value: 1, launches: { previous: earlier.id, current: launch.id } });
    expect(again).toEqual(first);
  }, caseLimitMs);

  it.each([
    ["the previous look admitted no read", "no base tip"],
    ["the base was rewritten between the looks", "not in the history"],
    ["the previous base tip is not in the local history", "cannot be read"],
    ["no launch precedes this one", "No launch precedes"],
  ] as const)("is unavailable, with why, where %s", async (condition, reason) => {
    const h = await history();
    const round = errandLook(h.tips.again, h.head);
    const earlier = condition === "the previous look admitted no read"
      ? ReviewLaunchSchema.parse({ ...errandLook(h.start, h.head), codeRead: undefined })
      : errandLook(condition === "the base was rewritten between the looks" ? h.head
        : condition === "the previous base tip is not in the local history" ? "e".repeat(40) : h.start, h.head);
    const launches = condition === "no launch precedes this one" ? [round] : [earlier, round];
    await expect(count(h, launches, round)).resolves.toMatchObject({ status: "unavailable", reason: expect.stringContaining(reason) });
  }, caseLimitMs);
});
