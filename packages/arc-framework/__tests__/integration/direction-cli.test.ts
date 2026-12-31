/** the registered commands that show the project's order, over a store in Git, for each way that its document can be stored */
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DirectionResultSchema } from "../../src/lib/direction/result.js";
import { DirectionSchema } from "../../src/lib/direction/schema.js";
import type { StoreHandle } from "../../src/lib/store/create.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { directionConflict, directionReference, entryText, fileConflicts, outcomeText, plantDirectionFile } from "../helpers/direction-document.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { readSessionCli, readSessionFixture } from "../helpers/store/read-session-cli.js";
import { seed } from "../helpers/store/suite-tools.js";

/** what to do to the store just before a command's read session ends */
const session = vi.hoisted(() => ({ beforeClose: undefined as (() => Promise<unknown>) | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>): StoreHandle => {
    const handle = original.createStoreHandle(...args);
    return { ...handle, close: async () => { await session.beforeClose?.(); return handle.close(); } };
  } };
});

const FILE = "DIRECTION.PROJECT.md";
/** the view's result: what it held before the order, and the order */
const ViewSchema = z.strictObject({ markdown: z.string(), warnings: z.array(z.unknown()), facts: z.array(z.unknown()), direction: DirectionSchema });
const MANY = outcomeText("aaaaaaaa", "Ready by spring", "- _By:_ `2099-02-28`\n") + entryText("a0000001", "Start here", ["work-item-one"], "- _Why here:_ It comes first.\n")
  + Array.from({ length: 11 }, (_, index) => entryText(`b00000${String(index + 10)}`, `Later ${index + 2}`)).join("");

async function project(content?: string) {
  const f = await readSessionFixture(), unit = await seed(f, f.reference("work-item/meta"), makeMetaFixture("work-item-one", { state: "Active" }));
  await seed(f, recordReferences["work-item/task-list"](unit.reference.owner), "# Task List: One\n\n## **Phase 1:** All\n\n### `[ ]` **1.1 Write it**\n");
  await seed(f, f.reference("work-item/meta", "two"), makeMetaFixture("work-item-two", { state: "Active" }));
  if (content !== undefined) await seed(f, directionReference, content);
  return f;
}
type Project = Awaited<ReturnType<typeof project>>;

async function view({ root }: Project) {
  const [text, json] = [await readSessionCli(root, ["status", "--project"]), await readSessionCli(root, ["status", "--project", "--json"])];
  expect([text.exitCode, json.exitCode], text.stderr + json.stderr).toEqual([0, 0]);
  const result = assertSchemaAccepts(ViewSchema, JSON.parse(json.stdout));
  expect(text.stdout).toBe(`${result.markdown}\n`);
  const [, above = "", block = "", below = ""] = /^(.*?)## Direction\n\n(.*?)\n\n(## In Flight\n.*)$/su.exec(result.markdown) ?? [];
  return { ...result, block, rest: { above, below, warnings: result.warnings, facts: result.facts } };
}

async function whole({ root }: Project) {
  const text = await readSessionCli(root, ["direction"]), json = await readSessionCli(root, ["direction", "--json"]);
  expect(json.exitCode, json.stderr).toBe(text.exitCode);
  return { text, result: assertSchemaAccepts(DirectionResultSchema, JSON.parse(json.stdout)) };
}

/** each way that a stored document cannot be read, with what makes it so */
const faults: readonly (readonly [string, (f: Project) => void | Promise<void>])[] = [
  ["a value that does not fit its field", ({ root }) => plantDirectionFile(root, FILE, MANY.replace("`work-item-one`", "work-item-one"))],
  ["bytes that are no text", ({ root }) => plantDirectionFile(root, FILE, new Uint8Array([0xff, 0xfe]))],
  ["a file whose object is missing", f => f.plant(directionReference, "unreadable")],
  ["more than a record may hold", f => f.plant(directionReference, "oversized")],
  ["a format of a newer build", f => f.plant(directionReference, "unknown-format-version")],
  ["metadata that cannot be read", f => f.plant(directionReference, "family-unreadable")],
  ["a conflict that cannot be read", ({ root }) => plantDirectionFile(root, "conflicts/one.json", "{")],
  ["a ref that holds no commit", async ({ root }) => {
    const git = makeGitExec(root), { stdout } = await git("git", ["rev-parse", `refs/arc/project/direction:${FILE}`]);
    await git("git", ["update-ref", "refs/arc/project/direction", stdout.trim()]);
  }],
];

describe("arc status --project", () => {
  it("opens with the order above In Flight, cut after ten entries, and never cut in its JSON", async () => {
    const f = await project(MANY), { direction, block, rest } = await view(f);
    if (direction.kind !== "readable") throw new Error("Expected a readable order");
    expect(block.split("\n").slice(0, 6)).toEqual(["**1. Ready by spring** · by 2099-02-28 · 1 Now, 11 Next, 0 Later", "",
      "1. Start here · Now", "   `work-item-one` building, task 1.1: Write it · P3", "   It comes first.", "2. Later 2 · Next"]);
    expect(block).toContain("10. Later 10 · Next\n\n2 more entries. arc direction prints them all.\n\n**In no entry**\n\n- Flag: `work-item-two` is running");
    expect(direction.groups[0]?.entries.map(({ title }) => title)).toEqual(["Start here", ...Array.from({ length: 11 }, (_, index) => `Later ${index + 2}`)]);
    expect(direction.version).toMatch(/./u);
    expect(rest.below).toContain("work-item-one");
  });

  it("takes one line for a document that nobody has written and for one that holds no item, and prints the rest as it does with an order", async () => {
    const f = await project(), absent = await view(f);
    expect(absent.direction).toEqual({ kind: "absent" });
    expect(absent.block).toMatch(/^No direction is written yet\. [^\n]*$/u);
    const written = await seed(f, directionReference, MANY);
    expect((await view(f)).rest).toEqual(absent.rest);
    await f.store.write({ action: "put", reference: directionReference, expected: written.version, content: "# Direction\n\n## No outcome\n", provenance: { verb: "save", lifecycleAction: "edit" } });
    expect(await view(f)).toEqual(absent);
  });

  it("shows the order as it reads while it holds a conflict, with the commands that settle it", async () => {
    const f = await project(MANY), before = await view(f);
    await fileConflicts(f.store, directionConflict("item", "a0000001"), directionConflict("whole"));
    const { block, direction, rest } = await view(f);
    expect(rest).toEqual(before.rest);
    expect(direction).toMatchObject({ kind: "readable", flags: [{ code: "conflict", about: { kind: "order" } }], groups: [{ entries: { 0: { label: null, flags: [{ code: "conflict", about: { kind: "item", id: "a0000001" } }] } } }] });
    expect(block).toMatch(/^Flag: The document has a conflict[^\n]*arc save --resolve project-vector\/project\/project\/whole/u);
    expect(block).toMatch(/^1\. Start here · In conflict\n {3}`work-item-one`\n {3}It comes first\.\n {3}Flag: [^\n]*arc status --conflicts project-vector\/project\/project\/item/mu);
  });

  it.each(faults)("says in one line what is wrong and how to repair it when the document has %s, and prints the rest", async (_, damage) => {
    const f = await project(MANY), before = await view(f);
    await damage(f);
    const { block, direction, rest } = await view(f);
    expect(rest).toEqual(before.rest);
    expect(direction).toMatchObject({ kind: "unreadable", condition: expect.any(String), remedy: { text: expect.any(String) } });
    expect(block).toMatch(/^The project's direction cannot be read\. [^\n]+$/u);
  });

  it("reads the project's own document, and no person's", async () => {
    const f = await project(MANY), { stdout } = await f.exec("git", ["rev-parse", "refs/arc/project/direction"]);
    await f.exec("git", ["update-ref", "refs/arc/user/test-user", stdout.trim()]);
    await f.exec("git", ["update-ref", "-d", "refs/arc/project/direction"]);
    expect((await view(f)).direction).toEqual({ kind: "absent" });
  });
});

describe("arc direction", () => {
  it("returns the order that the project view returns, and prints every entry of it", async () => {
    const f = await project(MANY);
    await seed(f, f.reference("work-item/meta", "waiting"), makeMetaFixture("work-item-waiting", { state: "Planning", currentWorkflow: "draft-design", dependsOn: ["work-item-two"] }), { kind: "backlog", commitment: "planned" });
    await fileConflicts(f.store, directionConflict("item", "b0000012"), directionConflict("whole"));
    const { direction } = await view(f), { text, result } = await whole(f);
    expect(result).toMatchObject({ state: "read", confirmation: { due: true, reason: "undated" } });
    if (result.state === "refused" || direction.kind !== "readable") throw new Error("Expected an order");
    expect(result.direction).toEqual(direction);
    for (const { place, title, id, version } of direction.groups[0]?.entries ?? []) {
      expect(text.stdout).toMatch(new RegExp(`^${place}\\. ${title} · [^·]+ · ${id} ${version}$`, "mu"));
    }
    expect(text.stdout).toMatch(/^Flag: The document has a conflict[^\n]*arc save --resolve project-vector\/project\/project\/whole/mu);
    expect(text.stdout).toMatch(/^4\. Later 4 · In conflict [^\n]*\n {3}Flag: [^\n]*arc status --conflicts project-vector\/project\/project\/item/mu);
    expect(text.stdout).not.toContain("prints them all");
  });

  it.each(faults)("exits 1 with the reason and the repair when the document has %s", async (_, damage) => {
    const f = await project(MANY);
    await damage(f);
    const { direction } = await view(f), { text, result } = await whole(f);
    if (direction.kind !== "unreadable") throw new Error("Expected an unreadable order");
    expect({ exitCode: text.exitCode, stdout: text.stdout, stderr: text.stderr }).toEqual({ exitCode: 1, stdout: "", stderr: `Error [direction-unreadable]: ${direction.condition} ${direction.remedy.text}\n` });
    expect(result).toMatchObject({ state: "refused", code: "direction-unreadable", reason: direction.condition, remedy: direction.remedy });
  });

  it("refuses in its own result when the store moves while it reads", async () => {
    const f = await project(MANY);
    session.beforeClose = () => moveReadStore(f.root, f.exec, "default");
    const { stdout, exitCode } = await readSessionCli(f.root, ["direction", "--json"]).finally(() => { session.beforeClose = undefined; });
    expect(exitCode).toBe(1);
    expect(assertSchemaAccepts(DirectionResultSchema, JSON.parse(stdout))).toMatchObject({ mode: "direction", state: "refused", code: "store-moved", remedy: { text: expect.any(String) } });
  });
});
