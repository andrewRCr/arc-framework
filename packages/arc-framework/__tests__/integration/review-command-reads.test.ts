/** Exercise the read boundaries over real Git-backed review command state */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createExecaGitExec } from "../../src/lib/git/process-executor.js";
import { randomUUID } from "node:crypto";
import { createReviewLaunch, listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { RecordReferenceSchema, RecordVersionSchema } from "../../src/lib/store/identity.js";
import type { Store } from "../../src/lib/store/contract.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { withRepositoryLocalReviewLock, withRepositoryReviewOperationLock } from
  "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const readFixtureLimit = timeLimit("derived43790ms");
const record = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "alpha" } });

beforeEach(() => vi.stubEnv("ARC_IN_REPO_STORE", ""));
afterEach(() => vi.unstubAllEnvs());

async function readFixture() {
  const f = await createRefReadFixture();
  const command = new ReviewCommandReads(createExecaGitExec());
  const reads = command.forCheckout(f.root, { readIdentity: async () => SlugSchema.parse("andrew") });
  const original = makeMetaFixture("alpha");
  const writing = async (store: Store, suffix: string) => {
    const read = await store.read({ reference: record });
    const expected = read.status === "ok" ? read.result.version : null;
    const content = original + suffix;
    success(await store.write({ action: "put", reference: record, expected, content,
      placement: { kind: "active" }, provenance: { verb: "test-edit", lifecycleAction: "edit" } }));
    return content;
  };
  const outsideWriter = f.store;
  const observe = async () => success(await reads.store.read({ reference: record })).content;
  await writing(outsideWriter, "");
  return { ...f, reads, command, original, observe, writing, outsideWriter };
}

it("opens a live observation under either review lock and after a nested lock exits", async () => {
  const f = await readFixture();
  const lock = (action: () => Promise<void>) =>
    withRepositoryReviewOperationLock(f.reads.exec, f.root, "review-state", timeLimit("derived12975ms"), action, f.reads);
  await f.command.run(async () => {
    expect(await f.observe()).toBe(f.original);
    const before = await f.writing(f.outsideWriter, "\nBefore lock.\n");
    await lock(async () => {
      expect(await f.observe()).toBe(before);
      const inner = await f.writing(f.outsideWriter, "\nInner lock.\n");
      await withRepositoryLocalReviewLock(f.reads.exec, f.root, async () => {
        expect(await f.observe()).toBe(inner);
        const changed = await f.writing(f.outsideWriter, "\nChanged under the source lock.\n");
        expect(await f.observe()).toBe(changed);
      }, f.reads);
      const afterInner = await f.writing(f.outsideWriter, "\nAfter inner lock.\n");
      expect(await f.observe()).toBe(afterInner);
    });
  });
}, readFixtureLimit);

it("uses a new capture after returning from a lock", async () => {
  const f = await readFixture();
  await f.command.run(async () => {
    expect(await f.observe()).toBe(f.original);
    await withRepositoryLocalReviewLock(f.reads.exec, f.root, async () => {
      const changed = await f.writing(f.outsideWriter, "\nUnder lock.\n");
      expect(await f.observe()).toBe(changed);
    }, f.reads);
    const unlocked = await f.writing(f.outsideWriter, "\nUnlocked.\n");
    expect(await f.observe()).toBe(unlocked);
  });
}, readFixtureLimit);

it("retires its capture after a fetch the command makes", async () => {
  const f = await readFixture();
  await f.command.run(async () => {
    expect(await f.observe()).toBe(f.original);
    const changed = await f.writing(f.outsideWriter, "\nWhile the capture was open.\n");
    expect(await f.observe()).toBe(f.original);
    await f.reads.exec("git", ["fetch", ".", "HEAD"]);
    expect(await f.observe()).toBe(changed);
  });
}, readFixtureLimit);

it("sees a write made directly through the command store", async () => {
  const f = await readFixture();
  await f.command.run(async () => {
    expect(await f.observe()).toBe(f.original);
    const written = await f.writing(f.reads.store, "\nWritten through the store.\n");
    expect(await f.observe()).toBe(written);
  });
}, readFixtureLimit);

it("keeps two owners' launches apart at the same head", async () => {
  const f = await readFixture();
  const { reference: { owner: first } } = success(await f.outsideWriter.read({ reference: record }));
  await seedProjectIdentity(f.root, SlugSchema.parse("andrew"));
  const secondMeta = await seedWorkUnit(f.root, "second", { identity: "andrew", bind: f.root, branch: "feat/second" });
  const second = secondMeta.meta.reference.owner;
  const headSha = (await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  const recordVersion = RecordVersionSchema.parse("review-artifact");
  const launches = await Promise.all([first, second].map(owner => {
    if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected an exact work item");
    return createReviewLaunch(f.outsideWriter, owner, {
      schemaVersion: 1, id: randomUUID(), recordedAt: "2026-10-19T12:00:00Z",
      repositoryId: "123e4567-e89b-42d3-a456-426614174099",
      binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha } },
      artifacts: { design: [{ part: "spec", version: recordVersion }], taskList: recordVersion }, criteria: [],
    }, []);
  }));
  await f.command.run(async () => {
    expect(await listReviewLaunches(f.reads.store, first)).toEqual([launches[0]]);
    expect(await listReviewLaunches(f.reads.store, second)).toEqual([launches[1]]);
    expect(await listReviewLaunches(f.reads.store, first)).toEqual([launches[0]]);
  });
}, readFixtureLimit);
