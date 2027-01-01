/** `arc direction check` answers for a name in text and in JSON, with the edit for each entry that names it */
import { describe, expect, it } from "vitest";
import { handleDirectionCheck } from "../../../src/handlers/direction.js";
import { NameCheckResultSchema } from "../../../src/lib/direction/name-check.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { directionConflict, directionReference, entryText, fileConflicts, outcomeText, ownReference } from "../../helpers/direction-document.js";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";
import { createProject } from "../lib/direction/project-fixture.js";

async function run(store: Store, name: string, json = false, { personal, identity = "test-user" }: { personal?: boolean; identity?: string } = {}) {
  let stdout = "", stderr = "", exit = -1;
  await handleDirectionCheck(name, { json, personal }, undefined, { store, identity, cwd: "/repo",
    output: { stdout: text => { stdout += text; }, stderr: text => { stderr += text; }, exit: code => { exit = code; } } });
  return { stdout, stderr, exit };
}
const result = ({ stdout }: { stdout: string }) => assertSchemaAccepts(NameCheckResultSchema, JSON.parse(stdout));

/** where the person who runs the command keeps their own order, and the choice of it */
const MINE = ownReference("test-user"), OWN = { personal: true };

/** a project whose open unit `after` was once `before`, with the project's order and the person's own when their text is given */
async function renamed(content?: string, own?: string) {
  const project = createProject();
  project.stored(await project.add("after", "designing")).formerSlugs.push(SlugSchema.parse("before"));
  const document = content === undefined ? undefined : await project.seed(directionReference, `# Direction\n\n${content}`);
  return { ...project, document, own: own === undefined ? undefined : await project.seed(MINE, `# Direction\n\n${own}`) };
}

/** a store that cannot read the document of this kind */
const damage = (store: Store, kind: string): Store => Object.assign(Object.create(store) as Store, { read: async (input: Parameters<Store["read"]>[0]) => input.reference.kind !== kind ? store.read(input)
  : { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "project", condition: "It is damaged.", remedy: { text: "Repair it." } } } });

describe("arc direction check, for each entry that names the name", () => {
  it("gives its ID, its version, and its Work line before and after", async () => {
    const { store, document } = await renamed(outcomeText("aaaaaaaa", "Goal") + entryText("a0000001", "First", ["other", "before", "last"])
      + entryText("a0000002", "Second", ["other"]) + entryText("a0000003", "Third", ["before"]));
    const json = result(await run(store, "before", true)), { stdout, stderr, exit } = await run(store, "before");
    if (json.state === "refused" || json.order.kind !== "readable") throw new Error("Expected an order");
    expect(json).toMatchObject({ answer: { kind: "former-name", repair: { takeOut: "before", putIn: ["after"] } }, order: { version: document?.version } });
    expect(json.order.entries).toEqual([
      { id: "a0000001", version: expect.stringMatching(/\S/u), place: 1, title: "First", conflict: null, work: { before: "- _Work:_ `other`, `before`, `last`", after: "- _Work:_ `other`, `after`, `last`" } },
      { id: "a0000003", version: expect.stringMatching(/\S/u), place: 3, title: "Third", conflict: null, work: { before: "- _Work:_ `before`", after: "- _Work:_ `after`" } }]);
    const [first, third] = json.order.entries;
    expect({ stderr, exit }).toEqual({ stderr: "", exit: 0 });
    expect(stdout).toBe(["`before` is a former name of the open design unit `after`.", "Repair: put `after` in place of `before` on the `Work` line.", "",
      `1. First · a0000001 ${first?.version}`, "   Change this:", "   - _Work:_ `other`, `before`, `last`", "   To this:", "   - _Work:_ `other`, `after`, `last`", "",
      `3. Third · a0000003 ${third?.version}`, "   Change this:", "   - _Work:_ `before`", "   To this:", "   - _Work:_ `after`", ""].join("\n"));
  });

  it("keeps a name on the line once when the repair puts in one that stands there already", async () => {
    const { store } = await renamed(entryText("a0000001", "First", ["before", "other", "after", "before"]));
    expect(result(await run(store, "before", true))).toMatchObject({ order: { entries: [{ work: { after: "- _Work:_ `after`, `other`" } }] } });
  });

  it("gives the text of a Work that stands on several lines as the document holds it", async () => {
    const { store } = await renamed("### First\n\n- _Id:_ `a0000001`\n- _Work:_ `one`,\n  `before`\n- _Why here:_ Now.\n- _Work:_ `two`\n");
    expect(result(await run(store, "before", true))).toMatchObject({ order: { entries: [{ work: { before: "- _Work:_ `one`,\n  `before`\n- _Work:_ `two`", after: "- _Work:_ `one`, `after`, `two`" } }] } });
    expect((await run(store, "before")).stdout).toContain("   Change this:\n   - _Work:_ `one`,\n     `before`\n   - _Work:_ `two`\n   To this:\n   - _Work:_ `one`, `after`, `two`\n");
  });

  it("prints both sides of an edit with the whole Work comment", async () => {
    const comment = "<!-- Keep this note\n  through the rename. -->";
    const { store } = await renamed(entryText("a0000001", "First", ["before"]).replace("`before`", "`before` " + comment));
    expect((await run(store, "before")).stdout).toContain("   Change this:\n   - _Work:_ `before` <!-- Keep this note\n     through the rename. -->\n"
      + "   To this:\n   - _Work:_ `after` <!-- Keep this note\n     through the rename. -->\n");
    expect(result(await run(store, "before", true))).toMatchObject({ order: { entries: [{ work: { after: "- _Work:_ `after`" } }] } });
  });

  it("shows where the name stands when the records offer no edit", async () => {
    const { store } = await renamed(entryText("a0000001", "First", ["never-used"]));
    expect((await run(store, "never-used")).stdout).toMatch(/^No record in this clone carries the name `never-used`\.\nNo repair follows from the records\.\n\n1\. First · a0000001 \S+\n {3}- _Work:_ `never-used`\n$/u);
    expect(result(await run(store, "never-used", true))).toMatchObject({ order: { entries: [{ work: { before: "- _Work:_ `never-used`", after: null } }] } });
  });

  it.each([["the entry", "a0000001"], ["the whole document", undefined]])("holds the edit back while a conflict is open on %s, and says how to settle it", async (_, id) => {
    const { store } = await renamed(entryText("a0000001", "First", ["before"]));
    await fileConflicts(store, directionConflict("one", id));
    expect(result(await run(store, "before", true))).toMatchObject({ answer: { repair: { putIn: ["after"] } },
      order: { entries: [{ work: { after: null }, conflict: { text: expect.stringContaining("arc status --conflicts") as string } }] } });
    expect((await run(store, "before")).stdout).toMatch(/\n1\. First · a0000001 \S+\n {3}- _Work:_ `before`\n {3}Settle its conflict before you edit it\. View both versions: [^\n]*project-vector\/project\/project\/one[^\n]*\n$/u);
  });

  it("leaves an entry that is not in conflict its edit beside one that is", async () => {
    const { store } = await renamed(entryText("a0000001", "First", ["before"]) + entryText("a0000002", "Second", ["before"]));
    await fileConflicts(store, directionConflict("one", "a0000001"));
    expect(result(await run(store, "before", true))).toMatchObject({ order: { entries: [{ work: { after: null } }, { work: { after: "- _Work:_ `after`" }, conflict: null }] } });
  });
});

describe("arc direction check, beside an order that has nothing to say", () => {
  it("says so when no entry names the name", async () => {
    const { store } = await renamed(entryText("a0000001", "First", ["other"]));
    const { stdout, exit } = await run(store, "before");
    expect({ exit, last: stdout.split("\n").slice(-3) }).toEqual({ exit: 0, last: ["", "No entry of the project's order names `before`.", ""] });
    expect(result(await run(store, "before", true))).toMatchObject({ answer: { repair: { putIn: ["after"] } }, order: { kind: "readable", entries: [] } });
  });

  it.each([["is not written", undefined], ["holds no item", "## No outcome\n"]])("answers for the name when the order %s, with one line about the order", async (_, content) => {
    const { store } = await renamed(content);
    const { stdout, exit } = await run(store, "before");
    expect({ exit, lines: stdout.split("\n") }).toEqual({ exit: 0, lines: [expect.stringContaining("former name"), expect.stringContaining("Repair: "), "", expect.stringMatching(/^No direction is written yet\. /u), ""] });
    expect(result(await run(store, "before", true))).toMatchObject({ answer: { kind: "former-name" }, order: { kind: "absent" } });
  });

  it("answers for the name when the order cannot be read, with the order's repair", async () => {
    const { store } = await renamed(entryText("a0000001", "First", ["before"]));
    const broken = damage(store, "project-vector/direction");
    const { stdout, exit } = await run(broken, "before");
    expect({ exit, last: stdout.split("\n").at(-2) }).toEqual({ exit: 0, last: "The project's direction cannot be read. It is damaged. Repair it." });
    expect(result(await run(broken, "before", true))).toMatchObject({ answer: { kind: "former-name" }, order: { kind: "unreadable", condition: "It is damaged.", remedy: { text: "Repair it." } } });
  });
});

describe("arc direction check --personal", () => {
  const SHARED = entryText("a0000001", "Shared", ["before"]), LATER = entryText("b0000002", "Later", ["other"]);

  it("gives the entries of the person's own order in place of the project's, each with its edit and its version", async () => {
    const { store, own } = await renamed(SHARED, LATER + entryText("b0000001", "Mine", ["other", "before"])), shared = await run(store, "before");
    const json = result(await run(store, "before", true, OWN)), { stdout, stderr, exit } = await run(store, "before", false, OWN);
    if (json.state === "refused" || json.order.kind !== "readable") throw new Error("Expected an order");
    expect(json).toMatchObject({ answer: { kind: "former-name", repair: { putIn: ["after"] } }, order: { version: own?.version } });
    expect(json.order.entries).toEqual([{ id: "b0000001", version: expect.stringMatching(/\S/u), place: 2, title: "Mine", conflict: null, work: { before: "- _Work:_ `other`, `before`", after: "- _Work:_ `other`, `after`" } }]);
    expect({ stderr, exit }).toEqual({ stderr: "", exit: 0 });
    expect(stdout).toMatch(new RegExp(`\n\n2\\. Mine · b0000001 ${json.order.entries[0]?.version}\n {3}Change this:\n[^]*\n {3}- _Work:_ \`other\`, \`after\`\n$`, "u"));
    // each order is shown by itself, and the records say the same of the name beside either
    expect(shared.stdout).not.toContain("Mine");
    expect(stdout.split("\n").slice(0, 2)).toEqual(shared.stdout.split("\n").slice(0, 2));
  });

  it.each([["the entry", "b0000001"], ["the whole document", undefined]])("holds the edit back while a conflict is open on %s of that order, and not for one in the project's", async (_, id) => {
    const { store } = await renamed(SHARED, entryText("b0000001", "Mine", ["before"]));
    await fileConflicts(store, directionConflict("one", "a0000001"));
    expect(result(await run(store, "before", true, OWN))).toMatchObject({ order: { entries: [{ work: { after: "- _Work:_ `after`" }, conflict: null }] } });
    await fileConflicts(store, directionConflict("two", id, MINE));
    expect((await run(store, "before", false, OWN)).stdout).toMatch(/\n {3}- _Work:_ `before`\n {3}Settle its conflict before you edit it\. View both versions: arc status --conflicts user-vector\/person\/test-user\/two\.[^\n]*\n$/u);
  });

  it.each([["names it in no entry", LATER, "No entry of your own order names `before`."],
    ["is not written", undefined, "You have written no direction of your own yet. arc route --to personal-direction adds a first entry, and its --template prints the shape."]])("answers for the name when that order %s, with one line about it", async (_, own, line) => {
    const { store } = await renamed(SHARED, own), { stdout, exit } = await run(store, "before", false, OWN);
    expect({ exit, lines: stdout.split("\n") }).toEqual({ exit: 0, lines: [expect.stringContaining("former name"), expect.stringContaining("Repair: "), "", line, ""] });
  });

  it("answers for the name when that order cannot be read, whatever the project's is", async () => {
    const { store } = await renamed(SHARED, entryText("b0000001", "Mine", ["before"])), broken = damage(store, "user-vector/direction");
    const { stdout, exit } = await run(broken, "before", false, OWN);
    expect({ exit, last: stdout.split("\n").at(-2) }).toEqual({ exit: 0, last: "Your direction cannot be read. It is damaged. Repair it." });
    expect(result(await run(damage(store, "project-vector/direction"), "before", true, OWN))).toMatchObject({ order: { kind: "readable", entries: [{ id: "b0000001" }] } });
  });

  it("asks for an identity where the clone has none, and the project's order needs none", async () => {
    const { store } = await renamed(SHARED), nobody = { identity: "" };
    expect(await run(store, "before", false, { ...OWN, ...nobody })).toEqual({ exit: 1, stdout: "", stderr: "Error [identity-missing]: Reading your own direction requires a valid ARC identity. Configure your ARC identity, then retry.\n" });
    expect(result(await run(store, "before", true, { ...OWN, ...nobody }))).toMatchObject({ mode: "direction-check", state: "refused", code: "identity-missing" });
    expect(await run(store, "before", false, nobody)).toEqual(await run(store, "before"));
  });
});

describe("arc direction check, when it cannot answer", () => {
  it("exits 1 with the reason and the repair when the records cannot be read", async () => {
    const { store } = await renamed(), broken = Object.assign(Object.create(store) as Store, { list: async () => ({ status: "refused",
      refusal: { code: "namespace-corrupt", class: "terminal", namespace: "work", condition: "The refs are damaged.", remedy: { text: "Repair them." } } }) });
    expect(await run(broken, "before")).toEqual({ exit: 1, stdout: "", stderr: "Error [namespace-corrupt]: The refs are damaged. Repair them.\n" });
    const json = await run(broken, "before", true);
    expect({ ...json, stdout: "" }).toEqual({ exit: 1, stdout: "", stderr: "" });
    expect(result(json)).toMatchObject({ mode: "direction-check", state: "refused", code: "namespace-corrupt", reason: "The refs are damaged.", remedy: { text: "Repair them." } });
  });

  it("refuses a name that no design unit could have", async () => {
    const { store } = await renamed();
    expect(await run(store, "Not A Name")).toEqual({ exit: 1, stdout: "", stderr: expect.stringMatching(/^Error \[invalid-input\]: `Not A Name` is not a name that a design unit can have\. [^\n]+\n$/u) });
    expect(result(await run(store, "Not A Name", true))).toMatchObject({ state: "refused", code: "invalid-input" });
  });
});
