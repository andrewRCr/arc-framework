/** the record of a run as it is read from real clones: here or by name, open or finished, and nothing it can't read left out */
import { rm } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { ENTRIES, strangeEntry } from "../fixtures/autonomy-log.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { GIVEN, runErrand, watchBatches, type Client, type RunErrand } from "../helpers/store/run-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { CLONE_IDS, errandRecord, newerBuild, newerGrant, put } from "../helpers/store/shared-errand.js";
import { readRunRecord, type RunRecord } from "../../src/lib/autonomy/show.js";
import { composeRunRecord } from "../../src/lib/autonomy/show-text.js";
import { resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { RecordReferenceSchema, recordReferences } from "../../src/lib/store/index.js";
import { writeAutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";

const [FIRST, SECOND] = ["11111111", "22222222"] as const;
const show = ({ root, exec, store }: Client, workItem: string | null = null, identity: string | null = "andrew") => readRunRecord({ store, checkoutRoot: root, exec, identity, workItem });
async function shown(...asked: Parameters<typeof show>): Promise<RunRecord> {
  const read = await show(...asked);
  if (read.outcome !== "shown") throw new Error(`Nothing was shown: ${JSON.stringify(read)}`);
  return read;
}
/** an Errand whose run has one entry in its log beside the one that gave it */
async function withRun(): Promise<RunErrand & { a: Client; b: Client }> {
  const errand = await runErrand(), { h: { a, b } } = errand;
  await errand.give(a, { plan: "Sort each file's imports." });
  await errand.add(a, FIRST, ENTRIES.signal);
  return { ...errand, a, b };
}

describe("the record of the Errand here", () => {
  it("holds its level, its grant with the plan, and every entry, and is read without a write", async () => {
    const { a, ...errand } = await withRun(), before = await errand.stored(a), wrote = watchBatches(a.store);
    const record = await shown(a), text = composeRunRecord(record);
    expect(record).toMatchObject({ workItem: { name: "tidy-imports", kind: "errand", finished: false }, level: { level: "merge-ready" },
      standing: { state: "in-force", run: { clone: CLONE_IDS[0], here: true } }, otherVersions: [] });
    expect(record.log.map(({ id }) => id)).toEqual([GIVEN, FIRST]);
    expect(text).toContain("**merge-ready autonomy (next stop: the merge ask) · commits and pushes held**");
    expect(text).toContain("```text\nSort each file's imports.\n```");
    expect(text).toContain(ENTRIES.signal.text);
    expect([await errand.stored(a), wrote()]).toEqual([before, []]);
  });
  it("is shown on another branch and to another identity, since it changes nothing", async () => {
    const { a } = await withRun();
    await a.exec("git", ["checkout", "-q", "-b", "side"]);
    for (const identity of ["sam", null]) expect(await shown(a, null, identity)).toMatchObject({ standing: { state: "in-force", run: { here: false } } });
  });
  it("is the level and one line for the grant and the log, where none was ever given", async () => {
    const { h: { a } } = await runErrand(), record = await shown(a);
    expect(record).toMatchObject({ level: { level: "task" }, standing: { state: "none", because: "no-record" }, grantText: null, log: [] });
    expect(composeRunRecord(record)).toMatch(/\n\n\*\*task autonomy \(next stop: the end of this step\)\*\*\n\nIt has no grant\.\n\n\*\*The log\.\*\* It has no entries\.$/u);
  });
});

describe("the record of a work item that is named", () => {
  it("is found by slug and by UID from a checkout that holds none", async () => {
    const { b, a, uid, ...errand } = await withRun();
    await errand.share();
    await rm(resolveWorktreeMarkerPath(b.root));
    expect(await show(b)).toMatchObject({ outcome: "refused", reason: "no-errand", remedy: { text: expect.stringContaining("Name the work item") } });
    for (const named of ["tidy-imports", uid]) {
      const record = await shown(b, named);
      expect(record).toMatchObject({ workItem: { uid }, standing: { state: "in-force", run: { clone: CLONE_IDS[0], here: false } } });
      expect(composeRunRecord(record)).toContain(`runs in the clone \`${CLONE_IDS[0]}\` and not in this one`);
    }
    expect((await shown(a, "tidy-imports")).log).toHaveLength(2);
  });
  it("is there once the Errand is finished, with its plan and its whole log", async () => {
    const { a, b, primary, uid, ...errand } = await withRun();
    await errand.add(a, SECOND, ENTRIES.closeMerged);
    await put(a.store, primary, errandRecord("Sort the imports."), { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
    await errand.share();
    for (const client of [a, b]) for (const named of ["tidy-imports", uid]) {
      const record = await shown(client, named), text = composeRunRecord(record);
      expect(record).toMatchObject({ workItem: { finished: true }, level: null, standing: { state: "none", because: "claim-not-live" } });
      for (const part of ["**This Errand is finished.** Its run was given at merge-ready autonomy", "Sort each file's imports.", "**Close: merged**", ENTRIES.signal.text]) expect(text, part).toContain(part);
    }
  });
  it("is that of a design unit too, which keeps what an Errand had before it became one", async () => {
    const { a, ...errand } = await withRun();
    const { owner } = await put(a.store, RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "sort-exports" } }), makeMetaFixture("sort-exports"), { kind: "active" });
    await put(a.store, recordReferences["work-item/autonomy-grant"](owner), writeAutonomyGrant(errand.grantOf()));
    const record = await shown(a, "sort-exports");
    expect(record).toMatchObject({ workItem: { kind: "design-unit", finished: false }, level: null, standing: { state: "none", because: "claim-not-live" } });
    expect(composeRunRecord(record)).toContain("**No level applies to a design unit yet.**");
  });
  it("is refused where nothing has that name", async () => {
    const { a } = await withRun();
    for (const [named, reason] of [["no-such-work", "not-found"], ["00000000-0000-4000-8000-0000000000ff", "not-found"], ["Not a slug", "not-a-name"]] as const)
      expect(await show(a, named)).toMatchObject({ outcome: "refused", reason });
  });
});

describe("what a build can't read, or a sync left in two versions", () => {
  it("is the grant as it is stored, with what to do about it", async () => {
    const { a, grant, ...errand } = await withRun();
    await put(newerBuild(a), grant, newerGrant(3));
    const [newer] = await errand.stored(a), record = await shown(a), text = composeRunRecord(record);
    expect(record).toMatchObject({ standing: { state: "unreadable" }, grantText: newer?.content });
    expect(newer?.content).toContain('"namedStops":[]');
    expect(text).toContain("update this checkout's ARC CLI");
    expect(text).toContain(newer?.content.trim());
  });
  it("is an entry in its place, beside every one it can read", async () => {
    const { a, log, ...errand } = await withRun();
    await put(a.store, log, `${await errand.text(a) ?? ""}\n${strangeEntry(SECOND, '{"type":"merge-word","head":"x"}')}`);
    const record = await shown(a);
    expect(record.log.map(({ id, entry }) => [id, entry === null])).toEqual([[GIVEN, false], [FIRST, false], [SECOND, true]]);
    expect(composeRunRecord(record)).toContain('{"type":"merge-word","head":"x"}');
  });
  it("is the version a newer build gave in another clone, as it is stored, beside the one that stands", async () => {
    const errand = await runErrand(), { h: { a, b }, grant } = errand;
    await errand.share();
    await errand.give(a, { id: "aaaaaaaa", generation: "a0000001" });
    await put(newerBuild(b), grant, newerGrant(4));
    success(await a.store.push()); success(await newerBuild(b).pull());
    const record = await shown(b), text = composeRunRecord(record);
    expect(record).toMatchObject({ standing: { state: "in-conflict" }, otherVersions: [{ status: "unreadable", text: expect.stringContaining('"namedStops":[]') }] });
    for (const part of ["**The grant `aaaaaaaa`**", "**Another version of the grant, which this version of ARC can't read.**", '"namedStops":[]']) expect(text, part).toContain(part);
  });
  it("is both versions of the grant that two clones gave apart", async () => {
    const errand = await runErrand(), { h: { a, b } } = errand;
    await errand.share();
    await errand.give(a, { id: "aaaaaaaa", generation: "a0000001", passCeiling: 2 });
    await errand.give(b, { id: "bbbbbbbb", generation: "b0000001", passCeiling: 4, clone: CLONE_IDS[1] });
    await errand.sync();
    for (const client of [a, b]) {
      const record = await shown(client), text = composeRunRecord(record);
      expect(record.standing.state).toBe("in-conflict");
      expect(record.otherVersions).toHaveLength(1);
      for (const part of ["`aaaaaaaa`", "`bbbbbbbb`", "At most 2.", "At most 4.", "**Another version of the grant,"]) expect(text, part).toContain(part);
    }
  });
});
