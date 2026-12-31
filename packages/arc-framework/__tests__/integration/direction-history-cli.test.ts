/** the registered command that prints the history of the project's order or of a person's own, over a store in Git */
import { describe, expect, it, vi } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { DirectionHistoryResultSchema } from "../../src/lib/direction/history-schema.js";
import { DirectionResultSchema } from "../../src/lib/direction/result.js";
import type { StoreHandle } from "../../src/lib/store/create.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { directionReference, entryText, outcomeText, ownReference } from "../helpers/direction-document.js";
import { makeUnit } from "../helpers/store/direction-acts.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { removeLooseObject } from "../helpers/store/ref-plant.js";
import { readSessionCli, readSessionFixture } from "../helpers/store/read-session-cli.js";
import { seed, success, testProvenance } from "../helpers/store/suite-tools.js";

/** what to do to the store just before the command's read session ends */
const session = vi.hoisted(() => ({ beforeClose: undefined as (() => Promise<unknown>) | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>): StoreHandle => {
    const handle = original.createStoreHandle(...args);
    return { ...handle, close: async () => { await session.beforeClose?.(); return handle.close(); } };
  } };
});

const LEFT = entryText("a0000001", "Start here", [], "- _Why here:_ It comes first.\n"), LAST = entryText("d0000004", "At last");
const START = `# Direction\n\n${outcomeText("aaaaaaaa", "Ready by spring")}${LEFT}${entryText("b0000002", "Then this")}${entryText("c0000003", "And this")}${LAST}`;
type Project = Awaited<ReturnType<typeof readSessionFixture>>;

/** a project whose order is stored, and nothing done to it since */
async function begun(): Promise<Project> {
  const f = await readSessionFixture();
  await seed(f, directionReference, START);
  return f;
}

/** change one item by a registered command, at the version that `arc direction` shows for it */
async function change({ root }: Project, id: string, [act, list]: readonly ["edit", "--in"] | readonly ["remove", "--from"], ...options: string[]): Promise<void> {
  const shown = DirectionResultSchema.parse(JSON.parse((await readSessionCli(root, ["direction", "--json"])).stdout));
  if (shown.state === "refused" || shown.direction.kind !== "readable") throw new Error("Expected a readable order");
  const item = shown.direction.groups.flatMap(({ outcome, entries }) => [...outcome === null ? [] : [outcome], ...entries]).find(each => each.id === id);
  const done = await readSessionCli(root, ["entry", act, id, list, "project-direction", "--expected-version", item?.version ?? "", ...options]);
  expect(done.exitCode, done.stderr + done.stdout).toBe(0);
}
const EDIT = ["edit", "--in"] as const, REMOVE = ["remove", "--from"] as const;

/** save the whole document, as a person who edits its file does */
async function save({ store }: Project, edit: (content: string) => string): Promise<void> {
  const held = success(await store.read({ reference: directionReference }));
  success(await store.write({ action: "put", reference: directionReference, expected: held.version, content: edit(held.content), provenance: testProvenance }));
}

/** a project whose order lost one entry and had another moved, both by command, and then had its outcome renamed */
async function project(): Promise<Project> {
  const f = await begun();
  await change(f, "a0000001", REMOVE, "--as", "done", "--reason", "It shipped");
  await change(f, "d0000004", EDIT, "--before", "b0000002");
  await save(f, content => content.replace("Ready by spring", "Ready by summer"));
  return f;
}

/** run the command both ways, which exit alike */
async function history({ root }: Project, ...args: string[]) {
  const text = await readSessionCli(root, ["direction", "history", ...args]), json = await readSessionCli(root, ["direction", "history", ...args, "--json"]);
  expect([json.exitCode, json.stderr]).toEqual([text.exitCode, ""]);
  return { text, result: assertSchemaAccepts(DirectionHistoryResultSchema, JSON.parse(json.stdout)) };
}

describe("arc direction history", () => {
  it("prints every change to the order, newest first, each with who made it", async () => {
    const { text, result } = await history(await project());
    expect(text.exitCode, text.stderr).toBe(0);
    expect(result).toMatchObject({ state: "read", id: null, versions: [{ kind: "changed", changes: [{ kind: "title", before: "Ready by spring", after: "Ready by summer" }] },
      { author: expect.stringMatching(/^test-user@/u), changes: [{ kind: "moved", item: { id: "d0000004" }, from: { number: 3, follows: { id: "c0000003" } }, to: { number: 1, follows: null } }] },
      { author: expect.stringMatching(/^test-user@/u), changes: [{ kind: "removed", item: { id: "a0000001" }, removal: { kind: "done", reason: "It shipped" } }] }, { changes: { length: 6 } }] });
    if (result.state === "refused") throw new Error("Expected a history");
    expect(text.stdout.match(/^\d{4}-\d\d-\d\d by .*$/gmu)).toEqual(result.versions.map(({ commit }) => expect.stringMatching(new RegExp(` by test-user, commit ${commit.slice(0, 10)}$`, "u"))));
    expect(text.stdout).toContain('  Removed entry "Start here" (a0000001) from 1, first under "Ready by spring"\n    done: It shipped\n    | ### Start here\n');
    expect(text.stdout).toContain('  Moved entry "At last" (d0000004) from 3, under "Ready by spring" after "And this" to 1, first under "Ready by spring"\n');
  }, 60_000);

  it("follows one item by its ID, also after it has left", async () => {
    const f = await project(), { text, result } = await history(f, "a0000001");
    expect(result).toMatchObject({ state: "read", id: "a0000001", versions: [{ changes: [{ kind: "removed" }] }, { changes: [{ kind: "added", item: { id: "a0000001" } }] }] });
    expect(text.stdout).not.toMatch(/Renamed|Then this/u);
    expect((await history(f, "d0000004")).result).toMatchObject({ versions: [{ changes: [{ kind: "moved" }] }, { changes: [{ kind: "added" }] }] });
  }, 60_000);

  it("says how an item left and why when a command removed it, and neither when it was deleted in the document", async () => {
    const f = await begun();
    await change(f, "a0000001", REMOVE, "--as", "folded", "--reason", "It went into Then this");
    await save(f, content => content.replace(LAST.trimEnd(), ""));
    const { result } = await history(f);
    expect(result).toMatchObject({ versions: [{ changes: [{ kind: "removed", item: { id: "d0000004" }, before: LAST.trimEnd(), removal: null }] },
      { changes: [{ kind: "removed", item: { id: "a0000001" }, before: LEFT.trimEnd(), removal: { kind: "folded", reason: "It went into Then this" } }] }, {}] });
  }, 60_000);

  it.each([["the project's order", directionReference, []], ["a person's own", ownReference("test-user"), ["--personal"]]] as const)("says what an entry said that `arc direction tidy` took out of %s, and why", async (_, document, flags) => {
    const f = await readSessionFixture(), left = entryText("a0000001", "Start here", ["one"], "- _Why here:_ It comes first.\n");
    await makeUnit(f.store, "one", { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
    await seed(f, document, `${left}${LAST}`);
    expect((await readSessionCli(f.root, ["direction", "tidy"])).exitCode ?? 0).toBe(0);
    const { text, result } = await history(f, ...flags);
    expect(result).toMatchObject({ versions: [{ author: expect.stringMatching(/^test-user@/u), changes: [{ kind: "removed", item: { id: "a0000001" }, before: left.trimEnd(), removal: { kind: "done", reason: "Shipped: one" } }] }, {}] });
    expect(text.stdout).toMatch(/Removed entry "Start here" \(a0000001\) from 1[^\n]*\n {4}done: Shipped: one\n[^]*\| - _Why here:_ It comes first\.\n/u);
  }, 60_000);

  it("shows an outcome that a command removed, and each of its entries moved to the last list", async () => {
    const f = await begun();
    await change(f, "aaaaaaaa", REMOVE, "--as", "done", "--reason", "It is reached");
    const { result } = await history(f), last = { group: "last-list", outcome: null };
    expect(result).toHaveProperty("versions.length", 2);
    expect(result).toHaveProperty("versions.0.changes", [...["a0000001", "b0000002", "c0000003", "d0000004"].map(id => expect.objectContaining({ kind: "moved", item: expect.objectContaining({ id }), to: expect.objectContaining(last) })),
      expect.objectContaining({ kind: "removed", item: { role: "outcome", id: "aaaaaaaa", title: "Ready by spring" }, removal: { kind: "done", reason: "It is reached" } })]);
  }, 60_000);

  it("says in one line that nobody has written an order, and exits 0", async () => {
    const { text, result } = await history(await readSessionFixture());
    expect(text).toMatchObject({ exitCode: 0, stdout: expect.stringMatching(/^No direction is written yet\. [^\n]*\n$/u), stderr: "" });
    expect(result).toEqual({ schemaVersion: 1, mode: "direction-history", state: "read", id: null, versions: [] });
  }, 60_000);

  it("exits 1 for an ID that no version held, for what is no ID and for a history that is not all here, with what to do", async () => {
    const f = await project(), unknown = await history(f, "ffffffff");
    expect(unknown.text).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(/^Error \[item-unknown\]: .*ffffffff\. Run arc direction .*\n$/u) });
    expect(unknown.result).toMatchObject({ state: "refused", code: "item-unknown" });
    const malformed = await history(f, "Start here");
    expect(malformed.text).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(/^Error \[invalid-input\]: "Start here" is not an item's ID/u) });
    expect(malformed.result).toMatchObject({ state: "refused", code: "invalid-input", remedy: { text: expect.stringContaining("arc direction") } });
    await removeLooseObject(f.root, (await f.exec("git", ["rev-parse", "refs/arc/project/direction~1"])).stdout.trim());
    const lost = await history(f);
    expect(lost.text).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(/^Error \[state-unresolvable\]: /u) });
    expect(lost.result).toMatchObject({ state: "refused", code: "state-unresolvable", remedy: { text: expect.any(String) }, provenance: { code: "state-unresolvable" } });
  }, 60_000);

  it("follows the person's own order with --personal, and neither order shows the other's changes", async () => {
    const f = await begun(), own = recordReferences["user-vector/direction"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" })), shared = await history(f);
    const none = await history(f, "--personal");
    expect(none.result).toMatchObject({ state: "read", versions: [] });
    expect(none.text.stdout).toMatch(/^You have written no direction of your own yet\. [^\n]*\n$/u);
    const first = await seed(f, own, entryText("e0000005", "Learn the store"));
    success(await f.store.write({ action: "put", reference: own, expected: first.version, content: first.content.replace("Learn the store", "Know the store"), provenance: testProvenance }));
    const mine = await history(f, "--personal");
    expect(mine.result).toMatchObject({ versions: [{ changes: [{ kind: "title", before: "Learn the store", after: "Know the store" }] }, { changes: [{ kind: "added", item: { id: "e0000005" } }] }] });
    expect((await history(f, "e0000005", "--personal")).result).toEqual({ ...mine.result, id: "e0000005" });
    expect(await history(f)).toEqual(shared);
    const unknown = await history(f, "a0000001", "--personal");
    expect(unknown.text).toMatchObject({ exitCode: 1, stderr: expect.stringMatching(/Run arc direction --personal for [^\n]*arc direction history --personal for/u) });
    await f.exec("git", ["config", "--unset", "arc.identity"]);
    await f.exec("git", ["config", "user.name", ""]);
    expect((await history(f, "--personal")).result).toMatchObject({ state: "refused", code: "identity-missing" });
  }, 60_000);

  it("refuses in its own result when the store moves while it reads", async () => {
    const f = await project();
    session.beforeClose = () => moveReadStore(f.root, f.exec, "default");
    const { stdout, exitCode } = await readSessionCli(f.root, ["direction", "history", "--json"]).finally(() => { session.beforeClose = undefined; });
    expect(exitCode).toBe(1);
    expect(assertSchemaAccepts(DirectionHistoryResultSchema, JSON.parse(stdout))).toMatchObject({ mode: "direction-history", state: "refused", code: "store-moved", remedy: { text: expect.any(String) } });
  }, 60_000);
});
