/** what a direction document's history says when two people change it in clones of their own and join their copies */
import { describe, expect, it } from "vitest";
import { readDirectionHistory } from "../../src/lib/direction/history.js";
import { DirectionHistoryResultSchema, type DirectionVersion } from "../../src/lib/direction/history-schema.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { directionReference as reference, entryText, outcomeText, plantDirectionFile } from "../helpers/direction-document.js";
import { directionClones, DIRECTION_REF, type DirectionClone } from "../helpers/store/direction-history.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

const FIRST = entryText("a0000001", "First", [], "- _Why here:_ It opens the order.\n"), SECOND = entryText("b0000002", "Second"), THIRD = entryText("c0000003", "Third");
const START = `# Direction\n\n${outcomeText("aaaaaaaa", "Goal")}${FIRST}${SECOND}${THIRD}`, STARTED = ["added Goal", "added First", "added Second", "added Third", "document"];

/** read the history that one clone holds, checked against its schema */
async function versionsOf({ store }: Pick<DirectionClone, "store">, id?: string): Promise<DirectionVersion[]> {
  const result = DirectionHistoryResultSchema.parse(await readDirectionHistory(store, { document: "project", id }));
  if (result.state === "refused") throw new Error(result.reason);
  return result.versions;
}

/** each version in short: who made it, then what each change is and of which item */
const brief = (versions: readonly DirectionVersion[]): string[][] => versions.map(version => [version.author, ...version.kind === "unreadable" ? ["unreadable"]
  : version.changes.map(change => change.kind === "document" ? "document" : `${change.kind} ${change.item.title}`)]);

/** the two people with one document that both have */
async function shared() {
  const clones = await directionClones();
  await clones.ann.save(START);
  await clones.ann.sync();
  return { ...clones, start: await clones.bo.sync() };
}

/** settle a document's open conflicts with a text, as a save that resolves them does */
async function settle(clone: DirectionClone, record: StoreRecord, content: string): Promise<void> {
  expect(record.conflicts).not.toEqual([]);
  success(await clone.store.batch({ writes: [{ action: "put", reference, expected: record.version, content, resolves: record.conflicts }], provenance: testProvenance }));
}

describe("a sync", () => {
  it("reports nothing of its own when it only joins two copies, so each change stands once under its maker, newest first", async () => {
    const { ann, bo } = await shared();
    await ann.save(START.replace("### Second", "### Second by Ann"));
    await bo.save(START.replace(THIRD, "").replace(FIRST, `${THIRD}${FIRST}`));
    await ann.save((await ann.read()).content.replace("It opens the order.", "It comes first."));
    await ann.sync();
    await bo.sync();
    await bo.save(`${(await bo.read()).content}\n${entryText("d0000004", "Fourth")}`);
    await bo.sync();
    await ann.sync();
    const expected = [["bo", "added Fourth"], ["ann", "field First"], ["bo", "moved Third"], ["ann", "title Second by Ann"], ["ann", ...STARTED]];
    for (const clone of [bo, ann]) expect(brief(await versionsOf(clone))).toEqual(expected);
  }, 90_000);

  it("reports nothing over many rounds in which both changed the order", async () => {
    const { ann, bo } = await shared(), made: string[][] = [["ann", ...STARTED]];
    for (const round of [1, 2, 3, 4]) {
      for (const [person, clone] of [["ann", ann], ["bo", bo]] as const) {
        await clone.save(`${(await clone.read()).content.trimEnd()}\n\n${entryText(`${person === "ann" ? "1" : "2"}000000${String(round)}`, `${person} ${String(round)}`)}`);
        made.unshift([person, `added ${person} ${String(round)}`]);
      }
      await ann.sync();
      await bo.sync();
      await ann.sync();
    }
    expect((await bo.read()).content).toContain("unconfirmed");
    expect(brief(await versionsOf(bo))).toEqual(made);
  }, 90_000);

  it("reports nothing when each copy was begun on its own", async () => {
    const { ann, bo } = await directionClones();
    await ann.save(`# Direction\n\n${FIRST}`);
    await ann.sync();
    await bo.save(`# Direction\n\n${SECOND}`);
    await bo.sync();
    expect((await bo.read()).content).toMatch(/### First[^]*### Second/u);
    expect(brief(await versionsOf(bo))).toEqual([["bo", "added Second", "document"], ["ann", "added First", "document"]]);
  }, 90_000);

  it("reports nothing when it leaves a conflict open, and the save that settles it is reported once, under its maker", async () => {
    const { ann, bo } = await shared(), edits = [["ann", "field First"], ["bo", "field First"], ["ann", ...STARTED]];
    await bo.save(START.replace("It opens the order.", "Bo's reason."));
    await ann.save(START.replace("It opens the order.", "Ann's reason."));
    await ann.sync();
    const joined = await bo.sync();
    expect(joined.conflicts).toHaveLength(1);
    expect(brief(await versionsOf(bo))).toEqual(edits);
    await ann.sync();
    await settle(ann, await ann.read(), joined.content.replace("Ann's reason.", "The reason of both."));
    await ann.sync();
    await bo.sync();
    const versions = await versionsOf(bo);
    expect(brief(versions)).toEqual([["ann", "field First"], ...edits]);
    expect(versions[0]).toMatchObject({ changes: [{ field: "Why here", before: "Ann's reason.", after: "The reason of both." }] });
  }, 90_000);

  it("reports nothing for a settlement that keeps the text as the sync left it", async () => {
    const { ann, bo } = await shared();
    await bo.save(START.replace("It opens the order.", "Bo's reason."));
    await ann.save(START.replace("It opens the order.", "Ann's reason."));
    await ann.sync();
    const joined = await bo.sync();
    await settle(bo, joined, joined.content);
    expect((await bo.read()).conflicts).toEqual([]);
    expect(brief(await versionsOf(bo))).toHaveLength(3);
  }, 90_000);

  it("reports a conflict that it settled, and nothing else that it joined", async () => {
    const { ann, bo } = await shared();
    await bo.save(START.replace("It opens the order.", "Bo's reason.").replace("### Third", "### Third by Bo"));
    await ann.save(START.replace("It opens the order.", "Ann's reason.").replace("### Second", "### Second by Ann"));
    await ann.sync();
    const parents = [await bo.tip(), await ann.tip()], { content } = await bo.sync();
    // no command makes such a version, so the sync's own is replaced by one that took bo's reason
    const metadata = await bo.tip(`${parents[0] ?? ""}:metadata-direction.json`);
    await plantRef(bo.root, DIRECTION_REF, [{ path: "DIRECTION.PROJECT.md", content: content.replace("Ann's reason.", "Bo's reason.") }, { path: "metadata-direction.json", oid: metadata, mode: "100644" }], { parents });
    const [settled, ...rest] = await versionsOf(bo);
    expect(settled).toMatchObject({ kind: "changed", changes: [{ kind: "field", item: { id: "a0000001" }, before: "Ann's reason.", after: "Bo's reason." }] });
    expect(settled).toHaveProperty("changes.length", 1);
    expect(brief(rest)).toEqual([["ann", "field First", "title Second by Ann"], ["bo", "field First", "title Third by Bo"], ["ann", ...STARTED]]);
  }, 90_000);

  it("reports nothing when it kept the published copy whole, since the other held one ID twice", async () => {
    const { ann, bo, tick } = await shared();
    await ann.save(START.replace("### Second", "### Second by Ann"));
    await ann.sync();
    tick();
    await plantDirectionFile(bo.root, "DIRECTION.PROJECT.md", `${START}${THIRD}`);
    await bo.sync();
    const versions = await versionsOf(bo);
    expect((await bo.read()).content).toContain("Second by Ann");
    expect(brief(versions).map(([, ...changes]) => changes)).toEqual([["unreadable"], ["title Second by Ann"], STARTED]);
    expect(versions[0]).toMatchObject({ reason: "Two items have the ID c0000003." });
  }, 90_000);
});

describe("a save from a stale file", () => {
  it("reports what it brought, against the version that it was written over", async () => {
    const { ann, start } = await shared();
    await ann.save(START.replace("### Second", "### Second again"));
    await ann.save(START.replace("It opens the order.", "It comes first."), start);
    const [latest, ...rest] = await versionsOf(ann);
    expect(latest).toMatchObject({ kind: "changed", changes: [{ kind: "field", before: "It opens the order.", after: "It comes first." }] });
    expect(latest).toHaveProperty("changes.length", 1);
    expect(brief(rest)).toEqual([["ann", "title Second again"], ["ann", ...STARTED]]);
  }, 90_000);

  it("reports once what came with a conflict, and nothing of the text that stayed out", async () => {
    const { ann, start } = await shared();
    await ann.save(START.replace("It opens the order.", "It comes first."));
    const clashed = await ann.save(START.replace("It opens the order.", "It is small.").replace("### Second", "### Second again"), start);
    expect(clashed.conflicts).toHaveLength(1);
    expect(brief(await versionsOf(ann))).toEqual([["ann", "title Second again"], ["ann", "field First"], ["ann", ...STARTED]]);
  }, 90_000);
});

describe("a version", () => {
  it("that brings back an earlier text is a change of its own, and each is known by its commit", async () => {
    const { ann } = await shared(), other = START.replace("### Second", "### Another name"), commits = [await ann.tip()];
    for (const content of [other, START, other]) { await ann.save(content); commits.unshift(await ann.tip()); }
    const versions = await versionsOf(ann);
    expect(brief(versions)).toEqual([["ann", "title Another name"], ["ann", "title Second"], ["ann", "title Another name"], ["ann", ...STARTED]]);
    expect(versions.map(({ commit }) => commit)).toEqual(commits);
  }, 90_000);

  it("that cannot be read is reported as such, and ends nothing", async () => {
    const { ann, tick } = await shared();
    tick();
    await plantDirectionFile(ann.root, "DIRECTION.PROJECT.md", START.replace(SECOND, entryText("b0000002", "Second", [], "- _Work:_ no backticks\n")));
    const broken = await ann.tip();
    await ann.save(START.replace(SECOND, "").replace("### Third", "### Last"));
    await ann.save(START.replace(SECOND, "").replace("### Third", "### Last one"));
    const versions = await versionsOf(ann);
    expect(brief(versions).map(([, ...changes]) => changes)).toEqual([["title Last one"], ["title Last", "removed Second"], ["unreadable"], STARTED]);
    expect(versions[0]).not.toHaveProperty("pastUnreadable");
    expect(versions[1]).toHaveProperty("pastUnreadable", true);
    expect(versions[2]).toEqual({ kind: "unreadable", commit: broken, author: expect.stringMatching(/./u), date: expect.stringMatching(/^2026-12-01T12:/u), reason: expect.stringMatching(/b0000002.*Work/u) });
  }, 90_000);
});

describe("the history of one item", () => {
  it("holds what changed in it alone, also once it has left", async () => {
    const { ann, bo } = await shared();
    await ann.save(START.replace("### Second", "### Second by Ann").replace("### Third", "### Third by Ann"));
    await ann.sync();
    await bo.sync();
    await bo.save((await bo.read()).content.replace(/### Second[^#]*/u, ""));
    expect(brief(await versionsOf(bo, "b0000002"))).toEqual([["bo", "removed Second by Ann"], ["ann", "title Second by Ann"], ["ann", "added Second"]]);
    expect(brief(await versionsOf(bo, "aaaaaaaa"))).toEqual([["ann", "added Goal"]]);
  }, 90_000);

  it("is refused for an ID that no version held and for what is no ID, with where to find one", async () => {
    const { ann, tick } = await shared(), ask = (id: string) => readDirectionHistory(ann.store, { document: "project", id });
    const remedy = { text: expect.stringContaining("arc direction history") };
    expect(await ask("ffffffff")).toMatchObject({ state: "refused", code: "item-unknown", reason: expect.stringMatching(/ffffffff\.$/u), remedy });
    expect(await ask("Second")).toMatchObject({ state: "refused", code: "invalid-input", reason: expect.stringContaining('"Second"'), remedy });
    tick();
    await plantDirectionFile(ann.root, "DIRECTION.PROJECT.md", START.replace(THIRD, SECOND));
    expect(await ask("ffffffff")).toMatchObject({ state: "refused", code: "item-unknown", reason: expect.stringMatching(/One version of it cannot be read and may have\.$/u) });
  }, 90_000);
});

it("holds nothing for a document that nobody has written, and passes on why a history cannot be read", async () => {
  const { ann } = await directionClones();
  expect(await versionsOf(ann)).toEqual([]);
  const refusal = { code: "not-found", class: "recoverable", condition: "An object is missing.", remedy: { text: "Fetch it." }, reference } as const;
  expect(await readDirectionHistory({ history: async () => ({ status: "refused", refusal }) }, { document: "project" }))
    .toEqual({ schemaVersion: 1, mode: "direction-history", state: "refused", code: refusal.code, reason: refusal.condition, remedy: refusal.remedy, provenance: refusal });
}, 90_000);
