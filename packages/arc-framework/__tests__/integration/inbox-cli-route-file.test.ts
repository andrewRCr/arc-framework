/** the registered route command moves the entries of a request file or standard input, and says what it left */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { RouteResultSchema } from "../../src/lib/inbox/route.js";
import { entry } from "../helpers/inbox-harness.js";
import { cliRows, repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";
import { timeLimit } from "../helpers/time-limit.js";

const four = "aaaaaaaa", request = (...entries: unknown[]) => JSON.stringify({ schemaVersion: 1, entries });

async function fixture() {
  const f = await repairCliFixture(), unit = (await f.h.workUnit("home", "test-user", "active", entry(four, "Four"))).reference.owner.name;
  const [row] = await cliRows(f, "project"), [held] = await cliRows(f, unit);
  if (row === undefined || held === undefined) throw new Error("Expected an entry in the project inbox and one on the unit's list");
  return { f, unit, move: { id: row.id, from: "project", expectedVersion: row.version, to: unit }, back: { id: four, from: unit, expectedVersion: held.version, to: "personal", section: "Errand" } };
}

it("moves what it can from a file, and exits 1 for what it left", async () => {
  const { f, unit, move, back } = await fixture(), path = join(f.cwd, "moves.json");
  await writeFile(path, request({ ...move, shapes: "the retry rule", opening: "Settle this first.", decided: true }, { ...move, id: "bbbbbbbb" }, { ...back, kind: "Fix", waitsOn: "`other-unit`", area: "Storage" }));
  const mixed = await repairCli(f, ["route", "--file", path]), [there] = await cliRows(f, unit), [mine] = await cliRows(f, "personal");
  expect(mixed).toMatchObject({ exitCode: 1, stderr: "", result: { mode: "route", state: "settled", entries: [
    { id: move.id, list: "project", outcome: "routed", entryId: move.id, version: there?.version, destination: { section: "Inbound" } },
    { id: "bbbbbbbb", list: "project", outcome: "left", code: "entry-gone" }, { id: four, list: unit, outcome: "routed", version: mine?.version }] } });
  assertSchemaAccepts(RouteResultSchema, mixed.result);
  expect(there).toMatchObject({ fields: { Shapes: "the retry rule", Reviewed: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/u) }, raw: expect.stringContaining("Settle this first.\n\nProse") });
  expect(mine).toMatchObject({ section: "Errand", fields: { Kind: "Fix", "Waits on": "`other-unit`", Area: "Storage" } });
}, timeLimit("derived147790ms"));

it("reads standard input, and exits 0 once every entry is where it was to go", async () => {
  const { f, unit, move, back } = await fixture(), stdin = request(move, back);
  expect(await repairCli(f, ["route", "--file", "-"], { stdin })).toMatchObject({ exitCode: 0, result: { entries: [{ outcome: "routed" }, { outcome: "routed" }] } });
  expect(await repairCli(f, ["route", "--file", "-"], { stdin })).toMatchObject({ exitCode: 0, result: { entries: [{ outcome: "already-home" }, { outcome: "already-home" }] } });
  expect([await cliRows(f, "project"), await cliRows(f, unit)]).toMatchObject([[], [{ id: move.id }]]);
}, timeLimit("derived147790ms"));

it("refuses a request that names one entry twice, adds one, goes with another option, or cannot be read", async () => {
  const { f, move } = await fixture(), one = [move.id, "--from", "project", "--expected-version", move.expectedVersion, "--to", "personal"];
  const refuse = async (args: readonly string[], stdin: string, code: string, says: string) => expect(await repairCli(f, ["route", ...args], { stdin }), `${args.join(" ")} ${stdin}`)
    .toMatchObject({ exitCode: 1, result: { mode: "route", state: "refused", code, reason: expect.stringContaining(says) } });
  const before = await cliRows(f, "project");
  const duplicate = await repairCli(f, ["route", "--file", "-"], { stdin: request(move, { ...move, to: "personal", section: "Errand" }) });
  expect(duplicate).toMatchObject({ exitCode: 1, result: { state: "refused", code: "invalid-input",
    reason: expect.stringContaining("twice"), remedy: { text: expect.stringContaining("Name each entry once") } } });
  expect(await cliRows(f, "project")).toEqual(before);
  await refuse(["--file", "-"], request({ to: "project", text: "### **New**" }), "invalid-input", "entries.0.id");
  await refuse(["--file", "-"], "not JSON", "invalid-input", "not JSON");
  await refuse(["--file", join(f.cwd, "missing.json")], "", "input-unavailable", "missing.json");
  for (const args of [[...one, "--file", "-"], ["--file", "-", "--to", "project"], ["--file", "-", "--kind", "Fix"], ["--file", "-", "--template"]]) await refuse(args, request(move), "invalid-input", "no other option");
  expect(await cliRows(f, "project")).toEqual(before);
  const [existing] = await cliRows(f, move.to);
  if (existing === undefined) throw new Error("No unrelated entry in the destination");
  expect(await repairCli(f, ["route", "--file", "-"], { stdin: request(move) }))
    .toMatchObject({ exitCode: 0, result: { entries: [{ outcome: "routed", id: move.id }] } });
  expect(await cliRows(f, "project")).toEqual([]);
  expect(await cliRows(f, move.to)).toMatchObject([{ id: existing.id, raw: existing.raw, version: existing.version }, { id: move.id }]);
}, timeLimit("derived147790ms"));

it("still needs a destination without a request file, as the command line itself says", async () => {
  const { f, move } = await fixture(), error = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  await expect(repairCli(f, ["route", move.id, "--from", "project", "--expected-version", move.expectedVersion])).rejects.toMatchObject({ exitCode: 1, message: "error: required option '--to <destination>' not specified" });
  error.mockRestore();
  expect(await cliRows(f, "project")).toHaveLength(1);
}, timeLimit("derived147790ms"));
