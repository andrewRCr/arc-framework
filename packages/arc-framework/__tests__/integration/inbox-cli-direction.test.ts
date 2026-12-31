/** the registered entry commands pass every option for a direction document on, and say in words what they did to it */
import { expect, it } from "vitest";
import { EntryEditResultSchema } from "../../src/lib/inbox/edit.js";
import { EntryRemovalsResultSchema } from "../../src/lib/inbox/past-removals.js";
import { EntryRemoveResultSchema } from "../../src/lib/inbox/remove.js";
import { RouteResultSchema } from "../../src/lib/inbox/route.js";
import { DirectionResultSchema } from "../../src/lib/direction/result.js";
import { DIRECTION, directionItem, directionNow, directionText, idOf, orderIn, PERSONAL_DIRECTION, seedDirection } from "../helpers/direction-commands.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";

async function direction(order: string) {
  const f = await repairCliFixture();
  await seedDirection(f.h, directionText(order));
  return { f, order: async () => orderIn(await directionNow(f.h)), arc: (args: readonly string[], stdin?: string) => repairCli(f, args, stdin === undefined ? {} : { stdin }) };
}

it("adds an item from standard input at the place that each option gives", async () => {
  const { order, arc } = await direction("a 1 2 | b"), add = (title: string, ...place: string[]) => arc(["route", "--to", DIRECTION, ...place], title);
  for (const [title, ...place] of [["### Third", "--before", idOf("2")], ["### Fourth", "--after", idOf("2")], ["### Fifth", "--under", idOf("b")], ["### Sixth", "--under", "none"], ["## Seventh"]] as const) {
    const added = await add(title, ...place);
    expect(added).toMatchObject({ exitCode: 0, result: { state: "routed", destination: { list: DIRECTION } } });
    assertSchemaAccepts(RouteResultSchema, added.result);
  }
  expect(await order()).toBe("a 1 Third 2 Fourth | b Fifth | Seventh | last Sixth");
  expect(await add("### Lost", "--before", idOf("9"))).toMatchObject({ exitCode: 1, result: { state: "refused", code: "place-gone" } });
  expect(await arc(["route", "--to", "project", "--under", "none"], "### **Lost**")).toMatchObject({ exitCode: 1, result: { state: "refused", code: "invalid-input" } });
  const printed = await arc(["route", "--to", DIRECTION, "--template"]);
  expect(printed).toMatchObject({ exitCode: 0, result: { state: "template", template: expect.stringMatching(/^### /u), outcome: { template: expect.stringMatching(/^## /u) } } });
  assertSchemaAccepts(RouteResultSchema, printed.result);
}, 6 * CALL_LIMIT);

it("changes and moves an item by options and by a request file, and names what it left", async () => {
  const { f, order, arc } = await direction("a 1 2 | b"), versionOf = async (name: string) => (await directionItem(f.h.context, name)).version;
  const edit = async (name: string, ...changes: string[]) => arc(["entry", "edit", idOf(name), "--in", DIRECTION, "--expected-version", await versionOf(name), ...changes, "--json"]);
  for (const changes of [["--work", "`one-unit`", "--why", "Now."], ["--under", idOf("b")], ["--clear", "Work", "--before", idOf("2")]]) {
    const edited = await edit("1", ...changes);
    expect(edited).toMatchObject({ exitCode: 0, result: { state: "settled", entries: [{ id: idOf("1"), list: DIRECTION, outcome: "edited" }] } });
    assertSchemaAccepts(EntryEditResultSchema, edited.result);
  }
  expect(await edit("b", "--by", "2026-06-30", "--done-when", "it runs", "--before", idOf("a"))).toMatchObject({ exitCode: 0 });
  expect(await order()).toBe("b | a 1 2");
  expect((await directionItem(f.h.context, "1")).fields).toEqual({ Id: idOf("1"), "Why here": "Now." });
  expect((await directionItem(f.h.context, "b")).fields).toMatchObject({ By: "2026-06-30", "Done when": "it runs" });
  const request = { schemaVersion: 1, entries: [{ id: idOf("2"), in: DIRECTION, expectedVersion: await versionOf("2"), before: idOf("1") }, { id: idOf("1"), in: DIRECTION, expectedVersion: await versionOf("1"), after: idOf("9") }] };
  expect(await arc(["entry", "edit", "--file", "-", "--json"], JSON.stringify(request))).toMatchObject({ exitCode: 1, result: { entries: [{ outcome: "edited" }, { outcome: "left", code: "place-gone" }] } });
  expect(await order()).toBe("b | a 2 1");
  expect(await arc(["entry", "edit", idOf("1"), "--in", DIRECTION, "--why", "Now.", "--json"])).toMatchObject({ exitCode: 1, result: { code: "invalid-input", remedy: { text: expect.stringContaining("`arc direction --json`") } } });
}, 8 * CALL_LIMIT);

it("removes an item by options, says what an outcome left behind, and finds the removal under the document's name", async () => {
  const { f, order, arc } = await direction("a 1 2 | b 3 | last 4"), versionOf = async (name: string) => (await directionItem(f.h.context, name)).version;
  const remove = async (name: string, ...rest: string[]) => arc(["entry", "remove", idOf(name), "--from", DIRECTION, "--expected-version", await versionOf(name), "--reason", "It is reached", ...rest]);
  const removed = await remove("a", "--as", "done", "--json");
  expect(removed).toMatchObject({ exitCode: 0, result: { state: "settled", entries: [{ id: idOf("a"), list: DIRECTION, outcome: "removed", entriesMoved: 2 }] } });
  assertSchemaAccepts(EntryRemoveResultSchema, removed.result);
  expect((await remove("b", "--as", "done")).stdout).toBe(`Removed ${DIRECTION}:${idOf("b")}. Its entry is now at the end of the last list.\n`);
  expect(await order()).toBe("last 4 1 2 3");
  expect((await remove("1", "--as", "duplicate", "--kept", `${DIRECTION}:${idOf("2")}`, "--kept-version", await versionOf("2"))).stdout).toBe(`Removed ${DIRECTION}:${idOf("1")}.\n`);
  const found = await arc(["entry", "removals", idOf("1"), "--json"]);
  expect(found).toMatchObject({ exitCode: 0, result: { removals: [{ from: { list: DIRECTION }, kept: { list: DIRECTION, id: idOf("2") } }] } });
  assertSchemaAccepts(EntryRemovalsResultSchema, found.result);
  const { stdout } = await arc(["entry", "removals", idOf("1")]);
  expect(stdout).toContain(`from ${DIRECTION}\n`);
  expect(stdout).toContain(`  Kept: ${DIRECTION}:${idOf("2")}\n`);
}, 6 * CALL_LIMIT);

it("does for a person's own order what each flag in it says, and leaves the project's as it was", async () => {
  const { f, order, arc } = await direction("a 1 2"), mine = directionText("b 3 | c").replace("2026-01-15", "unconfirmed").replace("- _Why here:_ Reason b", "- _By:_ `2026-01-01`");
  await seedDirection(f.h, mine, PERSONAL_DIRECTION);
  const show = async () => {
    const { result } = await arc(["direction", "--personal", "--json"]), shown = assertSchemaAccepts(DirectionResultSchema, result);
    if (shown.state === "refused" || shown.direction.kind !== "readable") throw new Error(JSON.stringify(shown));
    return shown.direction;
  };
  const flagged = async () => { const { flags, groups } = await show(); return [...flags, ...groups.flatMap(({ outcome }) => outcome?.flags ?? [])]; };
  /** the command that a flag's text names, with its values filled in */
  const named = async (code: string, values: Record<string, string>): Promise<string[]> => {
    const text = (await flagged()).find(flag => flag.code === code)?.remedy.text ?? "", command = /(?:: )arc ((?:entry|direction confirm).*)\.$/u.exec(text)?.[1];
    if (command === undefined) throw new Error(`${code} names no command: ${text}`);
    return command.split(" ").map(word => values[word] ?? word);
  };
  expect(await arc(await named("order-unconfirmed", { "<version>": (await show()).version }))).toMatchObject({ exitCode: 0 });
  expect(await arc(await named("by-passed", { "<date>": "2099-01-01" }))).toMatchObject({ exitCode: 0 });
  expect(await arc(await named("outcome-empty", { "<why>": "Reached" }))).toMatchObject({ exitCode: 0 });
  expect(await arc(["route", "--to", PERSONAL_DIRECTION, "--under", idOf("b")], "### Mine")).toMatchObject({ exitCode: 0, result: { state: "routed", destination: { list: PERSONAL_DIRECTION } } });
  expect([await flagged(), orderIn(await directionNow(f.h, PERSONAL_DIRECTION)), await order()]).toEqual([[], "b 3 Mine", "a 1 2"]);
  expect((await arc(["entry", "removals", idOf("c")])).stdout).toContain(`from ${PERSONAL_DIRECTION}\n`);
}, 12 * CALL_LIMIT);

it("asks for an ID and version by the command that shows a person's own order, and for the document's name in a request file", async () => {
  const { arc } = await direction("a 1");
  for (const args of [["entry", "edit", idOf("1"), "--in", PERSONAL_DIRECTION, "--why", "Now."], ["entry", "remove", idOf("1"), "--from", PERSONAL_DIRECTION]]) {
    expect(await arc([...args, "--json"])).toMatchObject({ exitCode: 1, result: { code: "invalid-input", remedy: { text: expect.stringContaining("`arc direction --personal --json`") } } });
  }
  for (const command of ["edit", "remove"]) expect(await arc(["entry", command, "--file", "-", "--json"], "{}")).toMatchObject({ exitCode: 1, result: { remedy: { text: expect.stringContaining("`arc direction --personal --json`") } } });
}, 5 * CALL_LIMIT);
