/** Native followers retain unpublished state while a different clone moves the shared project. */
import { runStorePersonal } from "../../../src/lib/store/personal-command.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { createStoreCommandPorts } from "../../../src/commands/store-ports.js";
import { writeBackingRepository } from "../../../src/lib/config/status-reader.js";
import { createRefStore, RecordReferenceSchema } from "../../../src/lib/store/index.js";
import { switchFixture, switchState, productionStore, personal, provenance, capturePeerState, landPreparedOldPush } from "./remote-move.js";
import { prepareRefSync, prepareRefSyncFrom, type RefSyncFixture } from "./ref-sync.js";
import { invokeStoreMigrate } from "./migrate-command.js";
import { success } from "./suite-tools.js";
import { invokeStoreRemote } from "./remote-command.js";
import type { RefStorePorts } from "../../../src/lib/store/ports.js";

type FollowSource = "code" | "backing";
type BeforeMove = (h: Awaited<ReturnType<typeof switchFixture>>) => Promise<void>;

function prepareFollowSource(source: FollowSource) {
  return prepareRefSync(`follow from ${source}`,
    source === "code" ? "default" : "separate", async (fixture) => {
      const state = await switchState(fixture, source, "backing");
      success(await fixture.b.store.pull());
      const followerConfig = join(fixture.b.root, ".arc", "system", "arc-config.yml");
      await mkdir(join(fixture.b.root, ".arc", "system"), { recursive: true });
      await writeFile(followerConfig, "# The invoking checkout's pointer.\n" + (source === "backing" ? `storage.backing_repository: '${fixture.origin}'\n` : ""));
      const reference = RecordReferenceSchema.parse({ ...personal, key: "follower-only.md" });
      success(await productionStore(fixture.b).store.write({ action: "put", reference, expected: null, content: "Unpublished follower data.\n", provenance }));
      return { follow: { ...state, followerConfig, unpublished: reference } };
    });
}

type FollowBase = RefSyncFixture & {
  follow: Awaited<ReturnType<typeof switchState>> & { followerConfig: string; unpublished: ReturnType<typeof RecordReferenceSchema.parse> };
};

async function restoreFollowSource(source: FollowSource): Promise<FollowBase> {
  const restore = await prepareFollowSource(source);
  const copy = await restore();
  onTestFinished(copy.cleanup);
  return copy;
}

function attachFollower({ follow, ...prepared }: FollowBase) {
  const { followerConfig: config, unpublished, ...state } = follow;
  const h = { ...prepared, ...state, ...productionStore(prepared.a) };
  return { ...h, follower: { ...h.b, ...productionStore(h.b), config, unpublished } };
}

async function withFollowerPointer({ follower, ...h }: ReturnType<typeof attachFollower>) {
  const pointer = await readFile(follower.config, "utf8");
  return { ...h, follower: { ...follower, pointer } };
}

async function moveFollower(prepared: FollowBase, beforeMove?: BeforeMove) {
  const { follower, ...h } = attachFollower(prepared);
  await beforeMove?.(h);
  expect((await invokeStoreMigrate(["--to", h.to], h.ports)).status).toBe("ok");
  expect(success(await follower.store.pull()).states).toContainEqual(expect.objectContaining({ status: "moved", remote: h.sourceName }));
  await writeBackingRepository(follower.root, h.destinationDirectory);
  return withFollowerPointer({ ...h, follower });
}

/** A follower holding unpublished state, whose state another clone moves in each test. */
export async function followFixture(beforeMove?: BeforeMove, source: FollowSource = "code") {
  return moveFollower(await restoreFollowSource(source), beforeMove);
}

async function buildLateFollow(prepared: FollowBase, land: boolean) {
  let before = new Map<string, string>(), after = new Map<string, string>();
  const late = RecordReferenceSchema.parse({ ...personal, owner: { type: "person", name: "beth" }, key: "late.md" });
  const h = await moveFollower(prepared, async fixture => {
    before = await capturePeerState(fixture);
    const beth = createRefStore({ ...fixture.b.ports, identity: async () => SlugSchema.parse("beth") });
    success(await beth.write({ action: "put", reference: late, expected: null, content: "Prepared late publication.\n", provenance }));
    after = await capturePeerState(fixture);
  });
  if (land) await landPreparedOldPush(h, before, after);
  return { h, tips: { before, after, late } };
}

function attachLateFollow(h: Awaited<ReturnType<typeof withFollowerPointer>>, { before, after, late }: Awaited<ReturnType<typeof buildLateFollow>>["tips"]) {
  return { ...h, late, landLate: async (): Promise<void> => landPreparedOldPush(h, before, after) };
}

type LateFollowFixture = ReturnType<typeof attachLateFollow>;

/** Prepare a new identity's push before the move, then land it after its final source listing. */
export async function lateFollowFixture(land = true, source: FollowSource = "code"): Promise<LateFollowFixture> {
  const { h, tips } = await buildLateFollow(await restoreFollowSource(source), land);
  return attachLateFollow(h, tips);
}

/** Build the default late-follow state once per file. Each call to the returned restorer belongs to a test case. */
export async function prepareLateFollowFixture(): Promise<() => Promise<LateFollowFixture>> {
  const baseline = await prepareFollowSource("code");
  const restore = await prepareRefSyncFrom("late follow after landing", "default", baseline, async copy => {
    const { tips } = await buildLateFollow(copy, true);
    return { follow: copy.follow, tips };
  });
  return async () => {
    const { tips, ...copy } = await restore();
    onTestFinished(copy.cleanup);
    return attachLateFollow(await withFollowerPointer(attachFollower(copy)), tips);
  };
}

/** Bring each checkout's pointer current, follow with explicit publication authority, and converge its writes. */
export async function convergeFollowers(destination: string, clones: readonly { root: string; ports: RefStorePorts }[]) {
  const stores = [];
  for (const clone of clones) {
    await writeFile(join(clone.root, ".arc", "system", "arc-config.yml"), `storage.backing_repository: '${destination}'\n`);
    const production = createStoreCommandPorts(clone.root);
    const ports = { ...production, ...clone.ports, backingRepository: production.backingRepository };
    const store = createRefStore(ports);
    const initial = success(await store.pull());
    if (initial.states.some(({ status }) => status === "moved")) {
      const followed = (await invokeStoreRemote(["backing", "push", "--json"], { cwd: clone.root, ports })).result;
      expect(followed.status, JSON.stringify(followed)).toBe("ok");
    }
    expect((await invokeStoreRemote(["--json"], { cwd: clone.root, ports })).result).toMatchObject({ status: "ok",
      result: { remotes: expect.arrayContaining([expect.objectContaining({ role: "push", url: destination })]) } });
    expect(await runStorePersonal(ports, { choice: "publish", to: destination })).toMatchObject({ status: "ok" });
    const pushed = success(await store.push());
    expect(pushed.states).toEqual([]);
    expect(pushed.publishes.every(({ status }) => status !== "failed")).toBe(true);
    stores.push(store);
  }
  for (const store of stores) {
    const pulled = success(await store.pull());
    expect(pulled.states).toEqual([]);
    expect(pulled.pulls.every(({ status }) => status !== "failed")).toBe(true);
    expect(pulled.pulls.flatMap(({ notices }) => notices).some(({ kind }) => kind === "history-diverged")).toBe(false);
  }
  return stores;
}
