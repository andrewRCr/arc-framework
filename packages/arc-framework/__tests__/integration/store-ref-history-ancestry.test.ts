/** a history read that asks is told what each version was made from, and every other reader gets what it got before */
import { describe, expect, it } from "vitest";
import { createRefStore } from "../../src/lib/store/create.js";
import type { HistoryEntry } from "../../src/lib/store/contract.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { readHistoricalBaseContent } from "../../src/lib/store/projection/base-content.js";
import type { RecordEntry } from "../../src/lib/store/projection/index-schema.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { directionReference as reference, entryText } from "../helpers/direction-document.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { directionClones, gitWork, type DirectionClone } from "../helpers/store/direction-history.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

const TWO = `# Direction\n\n${entryText("a0000001", "First")}${entryText("b0000002", "Second")}`;
const titled = ({ content }: StoreRecord, from: string, to: string): string => content.replace(`### ${from}`, `### ${to}`);

/** the two people with one document that both have */
async function sharedDocument() {
  const clones = await directionClones(), { ann, bo } = clones;
  await ann.save(TWO);
  await ann.sync();
  return { ...clones, first: await bo.sync() };
}

/** what a version that asked says it was made from */
function ancestryOf(entries: readonly HistoryEntry[], commit: string): HistoryEntry["ancestry"] {
  return entries.find(({ ancestry }) => ancestry?.commit === commit)?.ancestry;
}

/** every commit that a version of a history names, and that the history does not hold */
function missingFrom(entries: readonly HistoryEntry[]): string[] {
  const held = new Set(entries.map(({ ancestry }) => ancestry?.commit));
  return entries.flatMap(({ ancestry }) => ancestry === undefined ? ["a version without its ancestry"] : [...ancestry.madeFrom, ...ancestry.partedFrom ? [ancestry.partedFrom] : []])
    .filter(commit => !held.has(commit));
}

describe("a history read that asks what each version was made from", () => {
  it("names the one version that another was saved over, and none for the first", async () => {
    const { ann } = await directionClones();
    await ann.save(TWO);
    const first = await ann.tip();
    await ann.save(TWO.replace("First", "Renamed"));
    const second = await ann.tip();
    expect((await ann.history()).map(({ ancestry }) => ancestry)).toEqual([{ commit: second, madeFrom: [first] }, { commit: first, madeFrom: [] }]);
  }, 60_000);

  it("names both copies that a sync joined, this clone's own first, and the version they parted from", async () => {
    const { ann, bo, first } = await sharedDocument(), parted = await bo.tip();
    await ann.save(titled(first, "First", "By Ann"));
    await ann.sync();
    await bo.save(titled(first, "Second", "By Bo"));
    const [published, own] = [await ann.tip(), await bo.tip()];
    await bo.sync();
    const joined = await bo.tip(), entries = await bo.history();
    expect(ancestryOf(entries, joined)).toEqual({ commit: joined, madeFrom: [own, published], partedFrom: parted });
    expect(ancestryOf(entries, own)).toEqual({ commit: own, madeFrom: [parted] });
    expect(entries.map(({ ancestry, author }) => [ancestry?.commit, author])).toEqual([[joined, "bo"], [own, "bo"], [published, "ann"], [parted, "ann"]]);
  }, 60_000);

  it("says that two copies parted from none when each was begun on its own", async () => {
    const { ann, bo } = await directionClones();
    await ann.save(`# Direction\n\n${entryText("a0000001", "By Ann")}`);
    await ann.sync();
    await bo.save(`# Direction\n\n${entryText("b0000002", "By Bo")}`);
    const made = [await bo.tip(), await ann.tip()];
    await bo.sync();
    expect(ancestryOf(await bo.history(), await bo.tip())).toEqual({ commit: await bo.tip(), madeFrom: made, partedFrom: null });
  }, 60_000);

  it("fails when it cannot find out where two copies parted, and never says that they parted from none", async () => {
    const { ann, bo, first } = await sharedDocument();
    await ann.save(titled(first, "First", "By Ann"));
    await ann.sync();
    await bo.save(titled(first, "Second", "By Bo"));
    await bo.sync();
    const failing = (stderr: string) => {
      const error = makeGitProcessError({ command: "git", args: ["merge-base"], exitCode: 128, stderr });
      return { error, store: createRefStore({ ...bo.ports, exec: (program, args, options) => args.includes("merge-base") ? Promise.reject(error) : bo.ports.exec(program, args, options) }) };
    };
    const damaged = failing(`error: Could not read ${"f".repeat(40)}\n`), broken = failing("fatal: unable to start\n");
    expect(await damaged.store.history({ reference, ancestry: true })).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", remedy: { text: expect.stringMatching(/restore|fetch/iu) } } });
    await expect(broken.store.history({ reference, ancestry: true })).rejects.toBe(broken.error);
  }, 60_000);

  it("holds a sync that changed nothing, which other readers do not see, since a later version was made from it", async () => {
    const { ann, bo, first } = await sharedDocument(), same = titled(first, "First", "The same words");
    await ann.save(same);
    await ann.sync();
    await bo.save(same);
    await bo.sync();
    const joined = await bo.tip();
    await bo.save(same.replace("Second", "Later"));
    const entries = await bo.history();
    expect(ancestryOf(entries, await bo.tip())?.madeFrom).toEqual([joined]);
    expect(ancestryOf(entries, joined)?.madeFrom).toHaveLength(2);
    expect(missingFrom(entries)).toEqual([]);
    expect(success(await bo.store.history({ reference }))).toHaveLength(entries.length - 1);
  }, 60_000);

  it("leaves out no commit that a version names where the record shares its ref with others", async () => {
    const { ann, bo, tick } = await directionClones();
    const document = (key: string) => RecordReferenceSchema.parse({ kind: "personal/document", key, owner: { type: "person", name: "andrew" } });
    const put = async ({ store }: DirectionClone, key: string, content: string): Promise<void> => {
      tick();
      const held = await store.read({ reference: document(key) });
      success(await store.write({ action: "put", reference: document(key), expected: held.status === "ok" ? held.result.version : null, content, provenance: testProvenance }));
    };
    const publish = async ({ git }: DirectionClone, ref = "refs/arc/user/andrew/personal") => { await git(["push", "origin", `${ref}:${ref}`]); };
    await put(ann, "asked.md", "one\n");
    await put(ann, "other.md", "first\n");
    // a second save of the other record alone, which touches no file of the one that is asked about
    await put(ann, "other.md", "the copies part here\n");
    await publish(ann);
    tick();
    success(await bo.store.pull());
    await put(ann, "asked.md", "one\n\nby ann\n");
    await publish(ann);
    await put(bo, "other.md", "by bo\n");
    tick();
    success(await bo.store.pull());
    await put(bo, "asked.md", "one\n\nby ann\n\nby bo\n");
    const entries = success(await bo.store.history({ reference: document("asked.md"), ancestry: true })), parted = await ann.tip("refs/arc/user/andrew/personal~1");
    expect(missingFrom(entries)).toEqual([]);
    expect(entries.find(({ ancestry }) => ancestry?.partedFrom !== undefined)?.ancestry?.partedFrom).toBe(parted);
    expect(success(await bo.store.history({ reference: document("asked.md") })).map(({ content }) => content)).toEqual(["one\n\nby ann\n\nby bo\n", "one\n\nby ann\n", "one\n"]);
  }, 60_000);
});

/** let both people change an entry of their own a number of times, and join their copies each time */
async function joinedOften(rounds: number) {
  const { ann, bo, first } = await sharedDocument(), held = [first];
  for (let round = 0; round < rounds; round += 1) {
    await ann.save((await ann.read()).content.replace(/First.*/u, `First ${String(round)}`));
    await ann.sync();
    await bo.save((await bo.read()).content.replace(/Second.*/u, `Second ${String(round)}`));
    held.push(await bo.sync());
    await ann.sync();
  }
  return { bo, held };
}

describe("a history read that does not ask", () => {
  it("is told nothing of it", async () => {
    const { bo } = await joinedOften(2), plain = success(await bo.store.history({ reference }));
    expect(plain.flatMap(entry => Object.keys(entry))).not.toContain("ancestry");
    expect(success(await bo.store.history({ reference, attribution: true })).flatMap(entry => Object.keys(entry))).not.toContain("ancestry");
  }, 60_000);

  it.each([5, 10])("costs a stale save and a refresh what it cost them before, behind %i syncs", async rounds => {
    const { bo, held } = await joinedOften(rounds), stale = held.at(-2);
    if (stale === undefined) throw new Error("Expected an earlier version");
    const save = await gitWork(bo, async store => success(await store.batch({ provenance: testProvenance,
      writes: [{ action: "put", reference, expected: stale.version, content: stale.content.replace("# Direction", "# Our direction") }] })));
    expect(save).toEqual({ objects: 31, commands: ["for-each-ref", "for-each-ref", "cat-file", "cat-file", "cat-file", "rev-list", "cat-file", "cat-file",
      "hash-object", "for-each-ref", "mktree", "commit-tree", "update-ref"] });
    const refresh = await gitWork(bo, async store => {
      const read = await readHistoricalBaseContent({ store, location: { gitDir: "", commonDir: "", primary: true, stateDir: "" }, format: "sha1" }, { reference } as RecordEntry, stale.version);
      expect(success(read)).toBe(stale.content);
    });
    expect(refresh).toEqual({ objects: 38, commands: ["for-each-ref", "cat-file", "cat-file", "cat-file", "cat-file", "rev-list", "cat-file", "cat-file", "cat-file"] });
  }, 120_000);
});
