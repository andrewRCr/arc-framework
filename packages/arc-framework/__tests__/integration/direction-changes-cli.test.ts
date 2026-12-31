/** the registered commands that change the project's order as a whole say in words and in JSON what they did or why not */
import { expect, it } from "vitest";
import { ConfirmResultSchema } from "../../src/lib/direction/confirm.js";
import { localCalendarDate } from "../../src/lib/local-calendar-date.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { directionNow, directionText, seedDirection } from "../helpers/direction-commands.js";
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

it("exits 1 when the document has changed, and says to read the order again", async () => {
  const { document, arc } = await direction(directionText("a 1 2")), old = ["--expected-version", `${document.version}0`];
  const text = await arc("confirm", ...old), json = await arc("confirm", ...old, "--json");
  expect(text).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(/^Error \[changed-document\]: [^\n]*`arc direction`[^\n]*\n$/u) });
  expect(json).toMatchObject({ exitCode: 1, stderr: "" });
  expect(assertSchemaAccepts(ConfirmResultSchema, json.result)).toMatchObject({ state: "refused", code: "changed-document" });
}, 4 * CALL_LIMIT);
