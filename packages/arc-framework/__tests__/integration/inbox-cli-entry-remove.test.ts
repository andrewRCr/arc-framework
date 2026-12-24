/** the registered removal command passes every option on, reads a file or standard input, and says what it left */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { EntryRemoveResultSchema } from "../../src/lib/inbox/remove.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { keeping, recordedRemovals } from "../helpers/entry-removal.js";
import { entry } from "../helpers/inbox-harness.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { cliRows, repairCli, repairCliFixture, type RepairCliFixture } from "../helpers/repair-cli.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";

const kept = "aaaaaaaa";

async function withUnit() {
  const f = await repairCliFixture(), [row] = await cliRows(f, "project");
  if (row === undefined) throw new Error("Expected a project entry");
  const unit = (await f.h.workUnit("home", "test-user", "active", entry(kept, "Stays"))).reference.owner.name;
  return { f, row, unit, one: ["entry", "remove", row.id, "--from", "project", "--expected-version", row.version] };
}

const remove = (f: RepairCliFixture, args: readonly string[], stdin?: string) => repairCli(f, args, stdin === undefined ? {} : { stdin });

it("removes one entry with each option given, and records them", async () => {
  const { f, row, unit, one } = await withUnit(), stays = await keeping(f.h.context, unit, kept);
  const removed = await remove(f, [...one, "--as", "duplicate", "--reason", "The same concern", "--kept", stays.kept, "--kept-version", stays.keptVersion]);
  expect(removed).toMatchObject({ exitCode: 0, stdout: `Removed project:${row.id}.\n`, stderr: "" });
  expect([await cliRows(f, "project"), await recordedRemovals(f.h.context, row.id)]).toMatchObject([[], [{ kind: "duplicate", reason: "The same concern", kept: { list: unit, id: kept } }]]);
}, 30000);

it("reads a set from a file and from standard input, removes what it can and exits 1 for what it left", async () => {
  const { f, row } = await withUnit(), path = join(f.cwd, "removals.json");
  const asked = { from: "project", expectedVersion: row.version, as: "done", reason: "Fixed already" }, missing = { id: "bbbbbbbb", ...asked };
  await writeFile(path, JSON.stringify({ schemaVersion: 1, entries: [missing] }));
  const left = await remove(f, ["entry", "remove", "--file", path]);
  expect(left).toMatchObject({ exitCode: 1, stdout: "" });
  expect(left.stderr).toContain("Left project:bbbbbbbb [entry-gone]: Entry project:bbbbbbbb is no longer in that list");
  const mixed = await remove(f, ["entry", "remove", "--file", "-", "--json"], JSON.stringify({ schemaVersion: 1, entries: [missing, { id: row.id, ...asked }] }));
  expect(mixed).toMatchObject({ exitCode: 1, result: { mode: "entry-remove", state: "settled", entries: [{ id: "bbbbbbbb", outcome: "left" }, { id: row.id, list: "project", outcome: "removed" }] } });
  assertSchemaAccepts(EntryRemoveResultSchema, mixed.result);
  expect(await cliRows(f, "project")).toEqual([]);
}, 30000);

it("refuses a request that mixes the two forms, says too little or cannot be read, and removes nothing", async () => {
  const { f, row, one } = await withUnit(), why = ["--as", "declined", "--reason", "Not worth it"];
  const refuse = async (args: readonly string[], says: string) => expect(await remove(f, [...args, "--json"], "{}"), args.join(" "))
    .toMatchObject({ exitCode: 1, result: { mode: "entry-remove", state: "refused", code: "invalid-input", reason: expect.stringContaining(says) } });
  for (const args of [["entry", "remove"], ["entry", "remove", row.id, "--from", "project", ...why], ["entry", "remove", "not-an-id", ...one.slice(3), ...why]]) await refuse(args, "requires an entry ID");
  for (const option of [["--from", "project"], ["--as", "done"], ["--reason", "Why"], ["--kept", `project:${kept}`]]) await refuse(["entry", "remove", "--file", "-", ...option], "goes with no other option");
  await refuse([...one, "--file", "-"], "goes with no other option");
  await refuse([...one, "--reason", "Not worth it"], "as: ");
  await refuse([...one, "--as", "declined"], "reason: ");
  await refuse([...one, "--as", "duplicate", "--reason", "The same concern"], "kept: ");
  await refuse([...one, "--as", "declined", "--reason", "x".repeat(301)], "at most 300 characters");
  expect(await remove(f, ["entry", "remove", "--file", join(f.cwd, "missing.json"), "--json"])).toMatchObject({ exitCode: 1, result: { state: "refused", code: "input-unavailable" } });
  const refused = await remove(f, ["entry", "remove", "--file", "-"], "{}");
  expect(refused).toMatchObject({ exitCode: 1, stdout: "" });
  expect(refused.stderr).toContain("Error [invalid-input]: schemaVersion: ");
  expect(await cliRows(f, "project")).toEqual([row]);
}, 30000);

it("reads the marker of the checkout it runs in", async () => {
  const { f, row, one } = await withUnit();
  await writeWorktreeMarker(f.cwd, partialErrandMarker("small-fix", { originEntry: `project:${row.id}`, originEntryVersion: row.version }));
  expect(await remove(f, [...one, "--as", "declined", "--reason", "Not worth it", "--json"]))
    .toMatchObject({ exitCode: 1, result: { entries: [{ outcome: "left", code: "entry-in-flight", errand: "small-fix" }] } });
  expect(await cliRows(f, "project")).toHaveLength(1);
}, 30000);
