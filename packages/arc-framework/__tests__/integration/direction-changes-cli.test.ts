/** the registered commands that change the project's order as a whole say in words and in JSON what they did or why not */
import { expect, it } from "vitest";
import { ConfirmResultSchema } from "../../src/lib/direction/confirm.js";
import { TidyResultSchema } from "../../src/lib/direction/tidy.js";
import { localCalendarDate } from "../../src/lib/local-calendar-date.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { directionNow, directionText, PERSONAL_DIRECTION, seedDirection } from "../helpers/direction-commands.js";
import { entryText, outcomeText } from "../helpers/direction-document.js";
import { saveList } from "../helpers/inbox-route.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";

async function direction(content: string) {
  const f = await repairCliFixture(), document = await seedDirection(f.h, content);
  return { f, document, arc: (...args: readonly string[]) => repairCli(f, ["direction", ...args]) };
}

it("confirms the order at the version given, in text and with --json before or after the command's name", async () => {
  const { f, document, arc } = await direction(directionText("a 1 2")), today = localCalendarDate(new Date());
  const text = await arc("confirm", "--expected-version", document.version), version = / is now at version (\S+)\.\n$/u.exec(text.stdout)?.[1] ?? "";
  expect(text).toMatchObject({ exitCode: 0, stderr: "", stdout: `The project's order is confirmed as of ${today}. The document is now at version ${version}.\n` });
  expect(await directionNow(f.h)).toContain(`\`${today}\``);
  for (const args of [["confirm", "--expected-version", version, "--json"], ["--json", "confirm", "--expected-version", version]]) {
    const json = await arc(...args);
    expect(json).toMatchObject({ exitCode: 0, stderr: "" });
    expect(assertSchemaAccepts(ConfirmResultSchema, json.result)).toEqual({ schemaVersion: 1, mode: "direction-confirm", state: "confirmed", date: today, version });
  }
}, 5 * CALL_LIMIT);

it("confirms the person's own order with --personal on either side of the command's name, and leaves the project's as it was", async () => {
  const { f, document, arc } = await direction(directionText("a 1 2")), own = await seedDirection(f.h, directionText("b 3"), PERSONAL_DIRECTION), today = localCalendarDate(new Date());
  const text = await arc("confirm", "--personal", "--expected-version", own.version), version = / is now at version (\S+)\.\n$/u.exec(text.stdout)?.[1] ?? "";
  expect(text).toMatchObject({ exitCode: 0, stderr: "", stdout: `Your own order is confirmed as of ${today}. The document is now at version ${version}.\n` });
  expect(await arc("--personal", "confirm", "--expected-version", version, "--json")).toMatchObject({ exitCode: 0, result: { state: "confirmed", date: today, version } });
  expect([await directionNow(f.h), await directionNow(f.h, PERSONAL_DIRECTION)]).toEqual([document.content, own.content.replace("`2026-01-15`", `\`${today}\``)]);
  expect(await arc("confirm", "--personal", "--expected-version", own.version)).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(/^Error \[changed-document\]: [^\n]*`arc direction --personal`[^\n]*\n$/u) });
}, 6 * CALL_LIMIT);

it("exits 1 when the document has changed, and says to read the order again", async () => {
  const { document, arc } = await direction(directionText("a 1 2")), old = ["--expected-version", `${document.version}0`];
  const text = await arc("confirm", ...old), json = await arc("confirm", ...old, "--json");
  expect(text).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(/^Error \[changed-document\]: [^\n]*`arc direction`[^\n]*\n$/u) });
  expect(json).toMatchObject({ exitCode: 1, stderr: "" });
  expect(assertSchemaAccepts(ConfirmResultSchema, json.result)).toMatchObject({ state: "refused", code: "changed-document" });
}, 4 * CALL_LIMIT);

it("removes each entry whose work has all shipped and prints it, with what stays and why, in text and with --json before or after the command's name", async () => {
  const { f, arc } = await direction(""), names = [];
  for (const [suffix, placement] of [["done", "completed"], ["open", "active"]] as const) names.push((await f.h.workUnit(suffix, "test-user", placement)).reference.owner.name);
  const [done = "", open = ""] = names, all = outcomeText("aaaaaaaa", "Goal") + entryText("a0000001", "First", [done]) + entryText("a0000002", "Second", [done, open]) + entryText("a0000003", "Third", ["gone"]) + entryText("a0000004", "Fourth");
  const seedAgain = () => saveList(f.h.context.store, f.h.fixture.reference("project-vector/direction"), () => all);
  await seedAgain();
  expect(await arc("tidy")).toMatchObject({ exitCode: 0, stderr: "", stdout: ["Removed 1 entry from project-direction, whose work has all shipped:", `- a0000001 First: \`${done}\``, "Left 2 entries in place:",
    `- a0000002 Second: \`${open}\` has not shipped.`, "- a0000003 Third: `gone` fits no design unit. See what the records show about the name: arc direction check gone.", "Removed nothing from personal-direction.", ""].join("\n") });
  expect(await directionNow(f.h)).toBe(all.replace(entryText("a0000001", "First", [done]), ""));
  for (const args of [["tidy", "--json"], ["--json", "tidy"]]) {
    await seedAgain();
    const json = await arc(...args);
    expect(json).toMatchObject({ exitCode: 0, stderr: "" });
    expect(assertSchemaAccepts(TidyResultSchema, json.result)).toMatchObject({ mode: "direction-tidy", state: "settled", documents: [{ removed: [{ id: "a0000001", names: [done] }], left: [{ id: "a0000002" }, { id: "a0000003" }] }, { document: "personal-direction", removed: [], left: [] }] });
  }
  expect((await arc("tidy")).stdout).toMatch(/^Removed nothing from project-direction\.\nLeft 2 entries in place:\n/u);
}, 6 * CALL_LIMIT);

it("exits 1 when a document was not updated, with the reason and the repair", async () => {
  const { f, arc } = await direction(""), done = (await f.h.workUnit("done", "test-user", "completed")).reference.owner.name, document = f.h.fixture.reference("project-vector/direction");
  for (const text of [entryText("a0000001", "First", [done], "\nText <!-- open\n"), entryText("a0000001", "First", ["Not A Name"])]) {
    await saveList(f.h.context.store, document, () => text);
    const said = await arc("tidy"), json = await arc("tidy", "--json");
    expect(said).toMatchObject({ exitCode: 1, stdout: "Removed nothing from personal-direction.\n", stderr: expect.stringMatching(/^Error \[record-malformed\]: The project's direction document was not updated\. [^\n]*a0000001[^\n]*Then run `arc direction tidy`\.\n$/u) as string });
    expect(json).toMatchObject({ exitCode: 1, stderr: "" });
    expect(assertSchemaAccepts(TidyResultSchema, json.result)).toMatchObject({ documents: [{ document: "project-direction", state: "not-updated", code: "record-malformed" }, { document: "personal-direction", state: "tidied" }] });
  }
}, 6 * CALL_LIMIT);

it("tidies the person's own order too, and exits 1 for that one alone when it was not updated", async () => {
  const { f, arc } = await direction(""), done = (await f.h.workUnit("done", "test-user", "completed")).reference.owner.name, own = f.h.fixture.reference("user-vector/direction");
  await saveList(f.h.context.store, own, () => entryText("b0000001", "Mine", [done]));
  expect(await arc("tidy")).toMatchObject({ exitCode: 0, stderr: "", stdout: `Removed nothing from project-direction.\nRemoved 1 entry from personal-direction, whose work has all shipped:\n- b0000001 Mine: \`${done}\`\n` });
  await saveList(f.h.context.store, own, () => entryText("b0000001", "Mine", ["Not A Name"]));
  expect(await arc("tidy")).toMatchObject({ exitCode: 1, stdout: "Removed nothing from project-direction.\n", stderr: expect.stringMatching(/^Error \[record-malformed\]: Your own direction document was not updated\. [^\n]*b0000001[^\n]*Then run `arc direction tidy`\.\n$/u) as string });
}, 5 * CALL_LIMIT);

it("exits 1 with one refusal when the design units cannot be listed", async () => {
  const { f, arc } = await direction(directionText("a 1")), { store } = f.h.context, list = store.list.bind(store);
  store.list = async input => input.kind === "work-item/meta" ? { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "work", condition: "It is damaged.", remedy: { text: "Repair it." } } } : list(input);
  expect(await arc("tidy")).toMatchObject({ exitCode: 1, stdout: "", stderr: "Error [namespace-corrupt]: It is damaged. Repair it.\n" });
  expect(assertSchemaAccepts(TidyResultSchema, (await arc("tidy", "--json")).result)).toMatchObject({ mode: "direction-tidy", state: "refused", code: "namespace-corrupt" });
}, 4 * CALL_LIMIT);
