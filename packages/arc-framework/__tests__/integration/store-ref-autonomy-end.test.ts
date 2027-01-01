/** a run that a person ends, in either of two real clones, and that nothing brings back however the records arrive */
import { rm } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { ENTRIES, strangeEntry } from "../fixtures/autonomy-log.js";
import { asked, errandToRaise, hold, type Client, type ErrandToRaise } from "../helpers/store/errand-to-raise.js";
import { CLONE_IDS, configure, configPath, errandRecord, machineIdFile, newerBuild, newerGrant, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { runStoreConflict, type Store, type StoreConflictInput } from "../../src/lib/store/index.js";
import { writeAutonomyGrant, type AutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";

const ENDED = { type: "change", kind: "ended", verb: "arc autonomy set" } as const;
const NONE = { state: "none", because: "ended", run: null, release: null };

/** the grant a clone's store holds, whole */
async function grantIn(errand: ErrandToRaise, client: Client): Promise<AutonomyGrant> {
  const { records: { grant } } = await errand.standing(client);
  if (grant.status !== "whole") throw new Error("No whole grant is stored");
  return grant.grant;
}
/** the kind of each change to a grant that a clone's log holds, with the grant it is about */
const changesIn = async (errand: ErrandToRaise, client: Client): Promise<string[]> =>
  (await errand.entries(client)).flatMap(entry => entry.type === "change" ? [`${entry.kind} ${entry.grant}`] : []);

describe("a run ended where it runs", () => {
  it("takes one batch for the grant and its log, and the grant's generation is the entry that ended it", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a), batch = vi.spyOn(a.store, "batch");
    expect(await errand.end(a)).toMatchObject({ outcome: "ended", grants: [grant.id], run: { clone: CLONE_IDS[0], here: true } });
    expect(batch.mock.calls.map(([{ writes }]) => writes.map(({ reference }) => reference.kind))).toEqual([["work-item/autonomy-grant", "work-item/autonomy-log"]]);
    const [, end] = await errand.entries(a);
    expect(end).toMatchObject({ ...ENDED, grant: grant.id });
    expect(await grantIn(errand, a)).toEqual({ ...grant, generation: end?.id });
    expect(await errand.standing(a)).toMatchObject(NONE);
  });
  it("leaves every stop and decision owed as it was", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, "aaaaaaaa", ENTRIES.breakOut);
    await errand.add(a, "bbbbbbbb", ENTRIES.provisional);
    const owed = { unansweredStops: [{ id: "aaaaaaaa" }], owedDecisions: [{ id: "bbbbbbbb" }] };
    expect(await errand.end(a)).toMatchObject({ outcome: "ended", owed });
    expect(await errand.standing(a)).toMatchObject({ ...NONE, owed });
  });
  it("says so and writes nothing where no grant stands, a second time as well", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    expect(await errand.end(a)).toMatchObject({ outcome: "none-stands" });
    expect(await errand.stored(a)).toEqual([null, null]);
    await errand.give(a);
    await errand.end(a);
    const before = await errand.stored(a);
    expect(await errand.end(a)).toMatchObject({ outcome: "none-stands" });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("finds none in a grant given for a claim that has gone", async () => {
    const errand = await errandToRaise(), { h: { a }, primary } = errand, claimId = "cd".repeat(16);
    await errand.give(a);
    await put(a.store, primary, errandRecord("Sort the imports.", { claimId }), { kind: "active" });
    await hold(a.root, { kind: "errand", slug: SlugSchema.parse("tidy-imports"), claimId });
    expect(await errand.end(a)).toMatchObject({ outcome: "none-stands" });
  });
  it.each<[what: string, change: (errand: ErrandToRaise) => Promise<unknown>]>([
    ["partial protection and a ceiling of task", ({ h: { a } }) => configure(a.root, { "branch.protection": "partial", "autonomy.ceiling": "task" })],
    ["no configuration at all", ({ h: { a } }) => rm(configPath(a.root))],
    ["settings that are not valid", ({ h: { a } }) => configure(a.root, { "autonomy.ceiling": "all", "review.standard_sources": "[", "branch.base": "" })],
    ["a remote with no address", ({ h: { a } }) => a.exec("git", ["config", "--unset", "remote.origin.url"])],
    ["another branch checked out", ({ h: { a } }) => a.exec("git", ["checkout", "-q", "-b", "side"])],
    ["another owner on the Errand's record", ({ h: { a }, primary }) => put(a.store, primary, errandRecord("Sort the imports.", { owner: "sam" }), { kind: "active" })],
    ["a log entry from a newer build", async ({ h: { a }, log, stored }) => put(a.store, log, `${(await stored(a))[1]?.content ?? ""}\n${strangeEntry("aaaaaaaa", "{}")}`)],
  ])("is ended with %s", async (_what, change) => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await change(errand);
    expect(await errand.end(a)).toMatchObject({ outcome: "ended", grants: [grant.id] });
    expect(await errand.standing(a)).toMatchObject(NONE);
  });
  it("is refused only for a grant that a newer build wrote, with the update as the way on", async () => {
    const errand = await errandToRaise(), { h: { a }, grant } = errand;
    await put(newerBuild(a), grant, newerGrant(3));
    const before = await errand.stored(a);
    expect(await errand.end(a)).toMatchObject({ outcome: "refused", reason: "grant-unreadable", remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("says where a level applies, where the checkout holds no Errand", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await rm(resolveWorktreeMarkerPath(a.root));
    expect(await errand.end(a)).toMatchObject({ outcome: "refused", reason: "no-errand", remedy: { text: expect.stringContaining("A level applies to an open Errand") } });
  });
});

/** a store that makes a change of its own before each batch, until it has made them all */
const changing = (store: Store, changes: (() => Promise<unknown>)[]): Store => new Proxy(store, { get: (target, name) => {
  if (name === "batch") return async (input: Parameters<Store["batch"]>[0]) => { await changes.shift()?.(); return target.batch(input); };
  const value: unknown = Reflect.get(target, name);
  return typeof value === "function" ? value.bind(target) as unknown : value;
} });

describe("an end that loses a race", () => {
  it("is planned again over what stands then, and ends the grant given in between", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant: first } = await errand.give(a);
    let second = "";
    const store = changing(a.store, [async () => { second = (await errand.give(a)).grant.id; }]);
    expect(await errand.end({ ...a, store })).toMatchObject({ outcome: "ended", grants: [second] });
    expect((await errand.standing(a)).owed).toMatchObject({ endedGrants: [first.id, second].sort() });
  });
  it("gives up with nothing written where the log never stops changing, and says to run it again", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await errand.give(a);
    const note = (id: string) => () => errand.add(a, id, ENTRIES.signal);
    const store = changing(a.store, ["aaaaaaaa", "bbbbbbbb", "cccccccc"].map(note));
    expect(await errand.end({ ...a, store })).toMatchObject({ outcome: "refused", reason: "records-changed", remedy: { text: expect.stringContaining("again") } });
    expect(await errand.standing(a)).toMatchObject({ state: "in-force" });
  });
});

describe.each([["first", 0], ["second", 1]] as const)("a run ended from the clone it does not run in, the %s one syncing first", { timeout: TWO_CLONES_MS }, (_order, leader) => {
  const order = ({ h: { a, b } }: ErrandToRaise): [Client, Client] => leader === 0 ? [a, b] : [b, a];
  it("is ended in the log alone, and takes hold in the clone that runs it once a sync has carried it", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant } = await errand.give(a);
    await errand.sync(a, b);
    const [held] = await errand.stored(b);
    expect(await errand.end(b)).toMatchObject({ outcome: "ended", grants: [grant.id], run: { clone: CLONE_IDS[0], here: false } });
    expect((await errand.stored(b))[0]).toEqual(held);
    expect(await errand.standing(b)).toMatchObject(NONE);
    // the clone that runs it has not heard yet, and goes on
    await errand.add(a, "aaaaaaaa", ENTRIES.breakOut);
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", run: { here: true } });
    await errand.sync(...order(errand));
    for (const client of [a, b]) {
      expect(await errand.standing(client)).toMatchObject({ ...NONE, records: { grant: { conflicts: [] } }, owed: { unansweredStops: [{ id: "aaaaaaaa" }] } });
      expect(await changesIn(errand, client)).toEqual([`given ${grant.id}`, `ended ${grant.id}`]);
    }
    expect(await errand.raise(b)).toMatchObject({ outcome: "confirmation-required" });
  });
  it("stays ended where its own clone wrote the grant before it heard", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant } = await errand.give(a);
    await errand.sync(a, b);
    await errand.end(b);
    await put(a.store, errand.grant, writeAutonomyGrant({ ...grant, generation: "aaaaaaaa" }));
    await errand.sync(...order(errand));
    for (const client of [a, b]) expect(await errand.standing(client)).toMatchObject(NONE);
  });
});

/** two grants, each given in a clone before it heard of the other's, and synced into one conflict */
async function twoGrants(leader: 0 | 1) {
  const errand = await errandToRaise(), { h: { a, b } } = errand;
  await errand.share();
  const given = [(await errand.give(a)).grant, (await errand.give(b)).grant] as const;
  await errand.sync(...leader === 0 ? [a, b] as const : [b, a] as const);
  const { run, state } = await errand.standing(a);
  if (run === null) throw new Error("No grant stands");
  expect(state).toBe("in-conflict");
  const [runs, other] = run.here ? [a, b] : [b, a];
  return { ...errand, given, runs, other, visible: given[run.here ? 0 : 1], kept: given[run.here ? 1 : 0] };
}

describe("two versions of a grant that a sync left", { timeout: TWO_CLONES_MS }, () => {
  const settled = [{ conflicts: [] }, { conflicts: [] }];
  it.each([["the clone the visible one names", 0, "runs"], ["the other clone", 1, "other"]] as const)("are settled by an end in %s, which logs the end of both", async (_where, leader, where) => {
    const errand = await twoGrants(leader), client = errand[where], rest = where === "runs" ? errand.other : errand.runs;
    const ended = await errand.end(client), entries = await errand.entries(client);
    expect(ended).toMatchObject({ outcome: "ended" });
    if (ended.outcome === "ended") expect([...ended.grants].sort()).toEqual([errand.visible.id, errand.kept.id].sort());
    expect(await errand.stored(client)).toMatchObject(settled);
    expect((await grantIn(errand, client)).generation).toBe(entries.at(-1)?.id);
    await errand.sync(client, rest);
    for (const each of [client, rest]) {
      expect(await errand.standing(each)).toMatchObject({ ...NONE, records: { grant: { conflicts: [] } } });
      expect((await errand.standing(each)).owed).toMatchObject({ endedGrants: errand.given.map(({ id }) => id).sort() });
    }
  });
  it("are settled by an end that logs the visible one's alone, where a newer build wrote the other", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant } = await errand.give(a);
    await put(newerBuild(b), errand.grant, newerGrant(3));
    await errand.sync(a, b);
    expect(await errand.standing(a)).toMatchObject({ state: "in-conflict" });
    expect(await errand.end(a)).toMatchObject({ outcome: "ended", grants: [grant.id] });
    expect(await errand.stored(a)).toMatchObject(settled);
  });
  it("are settled by a new approval, which ends both", async () => {
    const errand = await twoGrants(0), { runs, other } = errand, { grant } = await errand.give(runs);
    expect(await errand.stored(runs)).toMatchObject(settled);
    await errand.sync(runs, other);
    for (const client of [runs, other]) {
      const standing = await errand.standing(client);
      expect(standing).toMatchObject({ state: "in-force", records: { grant: { grant: { id: grant.id }, conflicts: [] } } });
      expect(standing.owed).toMatchObject({ endedGrants: errand.given.map(({ id }) => id).sort() });
    }
  });
  it("say how to go on in words that hold in either clone", async () => {
    const errand = await twoGrants(0), { runs, other } = errand, standing = await errand.standing(other);
    const text = standing.state === "in-conflict" ? standing.remedy.text : "";
    // a plain raise settles it only in the clone that the visible grant names, and a move in the other
    expect(text).toContain(`arc autonomy set merge-ready in the clone ${errand.visible.clone}`);
    expect(asked(await errand.raise(runs)).confirmation.text).toContain("Two versions of a grant stand on this Errand");
    expect(text).toContain("arc autonomy set merge-ready --move in another");
    expect(asked(await errand.raise(other, { move: true })).confirmation.text).toContain("Two versions of a grant stand on this Errand");
    expect(text).toContain("arc autonomy set task in any clone");
  });
  it("never bring an ended grant back once a person discards the one kept beside it", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant } = await errand.give(a);
    await errand.sync(a, b);
    // the second clone ends the run and gives one of its own, while the first changes the grant it still has
    await errand.end(b);
    const { grant: next } = await errand.give(b);
    await put(a.store, errand.grant, writeAutonomyGrant({ ...grant, generation: "aaaaaaaa" }));
    await errand.sync(a, b);
    const clash = (await errand.standing(a)).records.grant, [conflict] = clash.status === "none" ? [] : clash.conflicts;
    if (conflict?.owner.type !== "work-item" || conflict.owner.uid === undefined) throw new Error("The sync filed no conflict");
    success(await runStoreConflict(a.ports, { uid: conflict.owner.uid, kind: conflict.kind as StoreConflictInput["kind"], id: String(conflict.key), discard: true }));
    await errand.sync(a, b);
    for (const client of [a, b]) {
      const standing = await errand.standing(client);
      expect(standing.owed).toMatchObject({ endedGrants: [grant.id] });
      // the version that the store kept is the one this names, and the ended one is in force in neither clone
      expect(standing).toMatchObject((await grantIn(errand, client)).id === next.id ? { state: "in-force", run: { clone: CLONE_IDS[1] } } : NONE);
    }
  });
});

it("makes no ID for a clone that only ends a run", async () => {
  const errand = await errandToRaise(), { h: { a, b } } = errand;
  await errand.share();
  await errand.give(a);
  await errand.sync(a, b);
  await rm(machineIdFile(b.root));
  expect(await errand.end(b)).toMatchObject({ outcome: "ended", run: { clone: CLONE_IDS[0], here: false } });
  await expect(rm(machineIdFile(b.root))).rejects.toThrow("ENOENT");
});
