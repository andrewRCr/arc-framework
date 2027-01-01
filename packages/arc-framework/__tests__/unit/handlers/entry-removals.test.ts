/** the removal search prints what it found, says what it could not cover, and refuses a request it cannot answer */
import { describe, expect, it } from "vitest";
import { handleEntryRemovals } from "../../../src/handlers/entry.js";
import { EntryRemovalsResultSchema } from "../../../src/lib/inbox/index.js";
import { localCalendarDate } from "../../../src/lib/local-calendar-date.js";
import { entryRemovalsStep } from "../../../src/lib/store/pre-flip-steps.js";
import type { PastRemoval, PastRemovals, PastRemovalsInput, RemovalRecord, Store } from "../../../src/lib/store/index.js";
import { createReferenceFixture } from "../../helpers/store/reference-fixture.js";
import { listContent, removalRecord, removeEntries, seedList } from "../../helpers/store/removal-writes.js";
import { seed } from "../../helpers/store/suite-tools.js";
import { recordReferences } from "../../../src/lib/store/identity.js";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";

const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc";
const uid = "00000000-0000-4000-8000-000000000001";

async function run(store: Store, ids: string[], options: { since?: string; json?: boolean } = {}) {
  let stdout = "", stderr = "", exit = -1;
  await handleEntryRemovals(ids, options, undefined, { store, identity: "test-user", cwd: "/repo",
    output: { stdout: value => { stdout += value; }, stderr: value => { stderr += value; }, exit: code => { exit = code; } } });
  return { stdout, stderr, exit };
}

async function json(store: Store, ids: string[], options: { since?: string } = {}) {
  const { stdout, stderr, exit } = await run(store, ids, { ...options, json: true });
  expect(stderr).toBe("");
  return { exit, result: assertSchemaAccepts(EntryRemovalsResultSchema, JSON.parse(stdout)) };
}

/** a store whose search returns `found`, and what it was asked for */
function answering(found: Partial<PastRemovals>): { store: Store; asked: PastRemovalsInput[] } {
  const asked: PastRemovalsInput[] = [], { store } = createReferenceFixture();
  const result = { removals: [], unitsWithoutHistory: [], unread: [], personalSearched: true, ...found };
  return { asked, store: { ...store, capabilities: { stateOffBranch: true },
    pastRemovals: async input => { asked.push(input); return { status: "ok", result }; } } };
}

const project = createReferenceFixture().reference("project-inbox/inbox"), personal = createReferenceFixture().reference("personal/inbox");
const removed = (removal: RemovalRecord, removedAt: Date): PastRemoval => ({ removal, removedAt });

describe("arc entry removals", () => {
  it("prints each removal with its list, title, kind, reason, date and people, and the entry that stayed", async () => {
    const at = new Date("2026-03-02T12:00:00Z");
    const { store } = answering({ removals: [
      removed(removalRecord(project, A, { title: "Speed up the listing", kind: "duplicate", reason: "The same problem", capturedBy: "bob",
        removedBy: "alice", kept: { list: personal, id: B } }), at),
      removed(removalRecord(personal, A, { title: "Tidy the notes", reason: "Not worth it" }), at)] });
    expect(await run(store, [A, C])).toEqual({ exit: 0, stderr: "", stdout: [
      `${A} Speed up the listing`, `  duplicate on ${localCalendarDate(at)} by alice, from project, captured by bob`, "  Reason: The same problem", `  Kept: personal:${B}`,
      `${A} Tidy the notes`, `  declined on ${localCalendarDate(at)} by test-user, from personal`, "  Reason: Not worth it",
      `${C}: no recorded removal was found. An entry deleted by hand leaves no record of why.`, ""].join("\n") });
  });

  it("emits every list under the name commands take, with what tells it from another", async () => {
    const f = createReferenceFixture();
    const unit = await seed(f, f.reference("work-item/meta")), errand = await seed(f, f.reference("work-item/record", "errand"));
    const inbound = await seedList(f, "work-item/inbound", [A], unit), own = await seedList(f, "personal/inbox", [B]), shared = await seedList(f, "project-inbox/inbox", [C]);
    await removeEntries(f, inbound, [removalRecord(inbound.reference, A, { kind: "folded", capturedBy: "bob",
      kept: { list: recordReferences["work-item/description"](errand.reference.owner), id: B } })]);
    await removeEntries(f, own, [removalRecord(own.reference, B)]);
    await removeEntries(f, shared, [removalRecord(shared.reference, C)]);
    const { exit, result } = await json(f.store, [A, B, C]);
    expect(exit).toBe(0);
    const listOf = (owner: { name: string; uid?: string }) => ({ list: owner.name, uid: owner.uid });
    if (result.state === "refused") throw new Error(result.reason);
    expect(result.removals).toHaveLength(3);
    expect(result.removals).toEqual(expect.arrayContaining([
      { id: A, title: `Concern ${A}`, kind: "folded", reason: `No need for ${A}`, removedBy: "test-user", capturedBy: "bob", removedAt: expect.any(String),
        from: listOf(unit.reference.owner), kept: { ...listOf(errand.reference.owner), id: B } },
      expect.objectContaining({ id: B, from: { list: "personal", identity: "test-user" } }),
      expect.objectContaining({ id: C, from: { list: "project" } })]));
    expect(result).toMatchObject({ notFound: [], unitsWithoutHistory: [], unread: [], personalSearched: true });
  });

  it("claims nothing about an entry deleted by hand", async () => {
    const f = createReferenceFixture();
    const list = await seedList(f, "project-inbox/inbox", [A, B]);
    await f.store.write({ action: "put", reference: list.reference, expected: list.version, content: listContent("project-inbox/inbox", [A]),
      provenance: { verb: "save", lifecycleAction: "edit" } });
    expect(await json(f.store, [B, B])).toMatchObject({ exit: 0, result: { state: "searched", removals: [], notFound: [B] } });
    expect((await run(f.store, [B])).stdout).toBe(`${B}: no recorded removal was found. An entry deleted by hand leaves no record of why.\n`);
  });

  it("searches from the start of a local calendar day", async () => {
    const { store, asked } = answering({});
    expect(await run(store, [], { since: "2026-03-01" })).toEqual({ exit: 0, stderr: "", stdout: "No recorded removal since 2026-03-01 was found.\n" });
    expect(asked).toEqual([{ lists: "all", since: new Date(2026, 2, 1) }]);
  });

  it("names beside the results whatever it could not search", async () => {
    const found = { removals: [removed(removalRecord(project, A), new Date("2026-03-02T12:00:00Z"))], personalSearched: false,
      unitsWithoutHistory: [{ name: createReferenceFixture().reference("work-item/meta").owner.name, uid }],
      unread: [{ at: "refs/arc/project/inbox", condition: "Part of it is damaged.", remedy: { text: "Restore it." } }] };
    const { store } = answering(found);
    const { stdout, stderr, exit } = await run(store, [A]);
    expect(exit).toBe(0);
    expect(stdout).toContain(`${A} Concern ${A}\n`);
    const warnings = stderr.trimEnd().split("\n");
    expect(warnings).toEqual([expect.stringMatching(/^Warning \[history-absent\]: .* the history of an ended design unit, .*: work-item-one\./u),
      "Warning [removals-unread]: Part of it is damaged. Restore it.", expect.stringContaining("Warning [identity-missing]: ")]);
    expect((await json(store, [A])).result).toMatchObject({ unitsWithoutHistory: found.unitsWithoutHistory, unread: found.unread, personalSearched: false });
  });

  it.each([
    ["neither IDs nor a date", [], undefined], ["both", [A], "2026-03-01"], ["a malformed ID", [A, "nope"], undefined],
    ["a date that is not in the calendar", [], "2026-02-30"], ["a date in words", [], "yesterday"],
  ])("refuses %s, then searches once the request is right", async (_case, ids, since) => {
    const { store, asked } = answering({});
    const options = since === undefined ? {} : { since };
    expect(await json(store, ids, options)).toMatchObject({ exit: 1, result: { state: "refused", code: "invalid-input",
      remedy: { text: expect.stringContaining("arc entry removals") } } });
    expect(await run(store, ids, options)).toMatchObject({ exit: 1, stdout: "", stderr: expect.stringMatching(/^Error \[invalid-input\]: /u) });
    expect(asked).toEqual([]);
    expect((await json(store, [A])).exit).toBe(0);
  });

  it("returns the store's own refusal", async () => {
    const { store } = createReferenceFixture();
    const refusal = { code: "namespace-corrupt" as const, class: "terminal" as const, namespace: "refs/arc", condition: "Not readable.", remedy: { text: "Repair it." } };
    expect(await json({ ...store, capabilities: { stateOffBranch: true }, pastRemovals: async () => ({ status: "refused", refusal }) }, [A]))
      .toMatchObject({ exit: 1, result: { state: "refused", code: "namespace-corrupt", reason: "Not readable.", remedy: refusal.remedy, provenance: refusal } });
  });

  it("refuses where state is kept in checkout files, naming where the text is still found", async () => {
    const { store } = createReferenceFixture();
    const tracked = { ...store, capabilities: { stateOffBranch: false }, pastRemovals: async () => { throw new Error("Not searched"); } } as Store;
    expect(await json(tracked, [A])).toMatchObject({ exit: 1, result: { state: "refused", code: "unsupported", remedy: { text: entryRemovalsStep() } } });
  });
});
