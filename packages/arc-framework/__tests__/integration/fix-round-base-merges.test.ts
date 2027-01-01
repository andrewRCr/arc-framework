/** each look after the first counts the base's landings since the previous look that touch the change's own paths */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { reviewLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { ReviewLaunchSchema, type ReviewLaunch } from "../../src/lib/store/kinds/review/launch/schema.js";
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

function errandLook(baseTipSha: string, headSha: string, requestId = digest("a")): ReviewLaunch {
  return ReviewLaunchSchema.parse({ schemaVersion: 1, id: randomUUID(), repositoryId: "project-1", recordedAt: new Date().toISOString(),
    codeRead: { kind: "local", requestId, logicalPass: 2, baseTipSha, retryGeneration: 1, orderedRead: null },
    binding: { kind: "errand", headSha } });
}

function hostedLook(baseTipSha: string, headSha: string, admissionId: string): ReviewLaunch {
  return ReviewLaunchSchema.parse({ schemaVersion: 1, id: randomUUID(), repositoryId: "project-1", recordedAt: new Date().toISOString(),
    codeRead: { kind: "hosted", logicalPass: 3, retryGeneration: 0,
      requestId: reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admissionId, logicalPass: 3, retryGeneration: 0 }),
      admission: { headSha, admittedBase: "main", earlierStartingPoint: null,
        observation: { baseTipSha, mergeBaseSha: baseTipSha, pullRequestBase: "main" } } },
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

describe("the overlapping base merges between two looks", () => {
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
      event: "review look recorded", units: "merges", status: "observed", value,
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

  it("counts a landing on a submodule the change moved, though Git is set to hide submodules", async () => {
    const h = await history();
    const pin = (revision: string) => h.git("update-index", "--add", "--cacheinfo", `160000,${revision},vendor/component`);
    await h.git("config", "diff.ignoreSubmodules", "all");
    await h.git("switch", "feat/change");
    await pin(h.start);
    await h.git("commit", "-m", "pin the submodule");
    const head = await h.git("rev-parse", "HEAD");
    await h.git("switch", "main");
    await pin(h.head);
    await h.git("commit", "-m", "pin the submodule on the base");
    const tip = await h.git("rev-parse", "HEAD");
    const earlier = errandLook(h.tips.again, head);
    const round = errandLook(tip, head);
    await expect(count(h, [earlier, round], round)).resolves.toMatchObject({ status: "observed", value: 1, merges: [tip] });
  }, caseLimitMs);

  it("counts from the latest read across a marks-only launch", async () => {
    const h = await history();
    const first = singletonLook(h.start, h.head);
    const previous = singletonLook(h.tips.overlapping, h.head);
    const marks = singletonLook(h.tips.apart, h.head, { criteriaRead: undefined });
    const launch = singletonLook(h.tips.again, h.head);
    await expect(count(h, [first, previous, marks, launch], launch)).resolves.toMatchObject({
      status: "observed", value: 1, merges: [h.tips.again], launches: { previous: previous.id, current: launch.id },
    });
    await expect(count(h, [first, previous, marks], marks)).resolves.toMatchObject({
      status: "unavailable", reason: expect.stringContaining("no base tip"),
    });
  }, caseLimitMs);

  it("finds a local look's launch by the read it admitted, and keeps one identity when read again", async () => {
    const h = await history();
    const read = { operationId: "operation-1", evaluatorRequestId: digest("b") };
    const requestId = reviewLaunchRequestId({ kind: "local", ...read, logicalPass: 2, retryGeneration: 1 });
    const earlier = errandLook(h.start, h.head);
    const launch = errandLook(h.tips.overlapping, h.head, requestId);
    const input = { exec: h.exec, cwd: h.cwd, producer: "arc review local prepare" } as const;
    const first = await countFixRoundBaseMerges(input, [earlier, launch], { localRead: read });
    const again = await countFixRoundBaseMerges(input, [earlier, launch, singletonLook(h.tips.again, h.head)], { localRead: read });
    expect(first).toMatchObject({ status: "observed", value: 1, launches: { previous: earlier.id, current: launch.id } });
    expect(again).toEqual(first);
  }, caseLimitMs);

  it("finds a hosted look's launch by the request the host admitted", async () => {
    const h = await history();
    const earlier = errandLook(h.start, h.head);
    const launch = hostedLook(h.tips.again, h.head, "admission-1");
    await expect(countFixRoundBaseMerges({ exec: h.exec, cwd: h.cwd, producer: "arc review hosted request" }, [earlier, launch],
      { hostedAdmission: "admission-1" })).resolves.toMatchObject({ status: "observed", value: 2,
      merges: [h.tips.again, h.tips.overlapping], launches: { previous: earlier.id, current: launch.id } });
  }, caseLimitMs);

  it("states the count as not applicable at the owner's first read, with no Git read", async () => {
    const first = errandLook("a".repeat(40), "b".repeat(40));
    const noRead = ReviewLaunchSchema.parse({ ...first, id: randomUUID(), codeRead: undefined });
    const exec = () => Promise.reject(new Error("a first look reads no history"));
    const input = { exec, cwd: ".", producer: "arc review launch" } as const;
    await expect(countFixRoundBaseMerges(input, [noRead], { launchId: noRead.id }))
      .resolves.toMatchObject({ status: "unavailable", reason: expect.stringContaining("no base tip") });
    await expect(countFixRoundBaseMerges(input, [noRead, first], { launchId: first.id }))
      .resolves.toMatchObject({ status: "not-applicable", reason: expect.stringContaining("first look"),
        launches: { previous: null, current: first.id } });
  });

  it("is unavailable where no stored launch holds the look", async () => {
    const h = await history();
    await expect(countFixRoundBaseMerges({ exec: h.exec, cwd: h.cwd, producer: "arc review local prepare" },
      [errandLook(h.start, h.head)], { localRead: { operationId: "operation-2", evaluatorRequestId: digest("c") } }))
      .resolves.toMatchObject({ status: "unavailable", reason: expect.stringContaining("No stored launch holds this look") });
  }, caseLimitMs);

  it.each([
    ["the base was rewritten between the looks", "not in the history"],
    ["the previous base tip is not in the local history", "cannot be read"],
  ] as const)("is unavailable, with why, where %s", async (condition, reason) => {
    const h = await history();
    const round = errandLook(h.tips.again, h.head);
    const earlier = errandLook(condition === "the base was rewritten between the looks" ? h.head : "e".repeat(40), h.head);
    await expect(count(h, [earlier, round], round)).resolves.toMatchObject({ status: "unavailable", reason: expect.stringContaining(reason) });
  }, caseLimitMs);
});
