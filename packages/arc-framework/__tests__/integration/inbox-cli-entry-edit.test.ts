/** the registered commands that change an entry where it is pass every option on, read a file or standard input, and say what they left */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { EntryEditResultSchema } from "../../src/lib/inbox/edit.js";
import { EntrySplitResultSchema } from "../../src/lib/inbox/split.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { runArc } from "../e2e/helpers.js";
import { entry } from "../helpers/inbox-harness.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { cliRows, repairCli, repairCliFixture, type RepairCliFixture } from "../helpers/repair-cli.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { timeLimit } from "../helpers/time-limit.js";

async function projectRow(f: RepairCliFixture) {
  const [row] = await cliRows(f, "project");
  if (row === undefined) throw new Error("Expected a project entry");
  return row;
}

it("writes the options given for one entry, and clears each field named", async () => {
  const f = await repairCliFixture(), row = await projectRow(f), name = ["entry", "edit", row.id, "--in", "project", "--expected-version"];
  const labels = ["--kind", "Fix", "--area", "Storage", "--waits-on", "`other-unit`", "--opening", "Settle this first.", "--decided"];
  const edited = await repairCli(f, [...name, row.version, ...labels, "--json"]), after = await projectRow(f);
  expect(edited).toMatchObject({ exitCode: 0, result: { state: "settled", entries: [{ id: row.id, list: "project", outcome: "edited", version: after.version }],
    warnings: [{ code: "wait-not-open", reason: expect.stringContaining("`other-unit` matches nothing open") }] } });
  assertSchemaAccepts(EntryEditResultSchema, edited.result);
  expect(after).toMatchObject({ fields: { Kind: "Fix", Area: "Storage", "Waits on": "`other-unit`", Reviewed: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/u) }, raw: expect.stringContaining("\n\nSettle this first.\n\nProse") });
  const cleared = await repairCli(f, [...name, after.version, "--clear", "Kind", "--clear", "Waits on"]), last = await projectRow(f);
  expect(cleared).toMatchObject({ exitCode: 0, stdout: `Edited project:${row.id}, at version ${last.version}.\n` });
  expect(Object.keys(last.fields).sort()).toEqual(["Area", "Created", "Id", "Reviewed"]);
  expect(await repairCli(f, [...name, last.version, "--waits-on", "`other-unit`"])).toMatchObject({ exitCode: 0, stderr: expect.stringContaining("Warning [wait-not-open]: Entry project:") });
}, timeLimit("derived147790ms"));

it("names the fields that --clear drops, with Hold as one that a new entry leaves out", async () => {
  const { stdout } = await runArc(["entry", "edit", "--help"], process.cwd());
  expect(stdout.replace(/\s+/gu, " ")).toContain("Drop a field a person sets: Kind, Area, Waits on, Shapes, Remind or WU_Target; or the retired Hold, which a new entry leaves out (repeatable)");
}, CALL_LIMIT);

it("reads a set from a file and from standard input, lands what it can and exits 1 for what it left", async () => {
  const f = await repairCliFixture(), row = await projectRow(f), path = join(f.cwd, "edits.json");
  await f.h.workUnit("home", "test-user", "active", entry("aaaaaaaa", "Four"));
  const missing = { id: "bbbbbbbb", in: "project", expectedVersion: row.version, kind: "Fix" };
  await writeFile(path, JSON.stringify({ schemaVersion: 1, entries: [missing, { id: row.id, in: "project", expectedVersion: row.version, area: "Storage" }] }));
  const mixed = await repairCli(f, ["entry", "edit", "--file", path]), { version } = await projectRow(f);
  expect(mixed).toMatchObject({ exitCode: 1, stdout: `Edited project:${row.id}, at version ${version}.\n` });
  expect(mixed.stderr).toContain("Left project:bbbbbbbb [entry-gone]: Entry project:bbbbbbbb is no longer in that list");
  const stdin = JSON.stringify({ schemaVersion: 1, entries: [{ id: row.id, in: "project", expectedVersion: version, clear: ["Area"] }] });
  expect(await repairCli(f, ["entry", "edit", "--file", "-", "--json"], { stdin })).toMatchObject({ exitCode: 0, result: { entries: [{ outcome: "edited" }] } });
  expect(await projectRow(f)).toMatchObject({ version: row.version });
}, timeLimit("derived147790ms"));

it("replaces an entry's text from a file and from standard input", async () => {
  const f = await repairCliFixture(), row = await projectRow(f), path = join(f.cwd, "text.md");
  await writeFile(path, "From a file.\n");
  const edit = async (args: readonly string[], stdin?: string) => {
    const { version } = await projectRow(f);
    return repairCli(f, ["entry", "edit", row.id, "--in", "project", "--expected-version", version, ...args, "--json"], stdin === undefined ? {} : { stdin });
  };
  expect(await edit(["--text", path])).toMatchObject({ exitCode: 0, result: { entries: [{ outcome: "edited" }] } });
  expect(await projectRow(f)).toMatchObject({ raw: row.raw.replace("Prose", "From a file.") });
  expect(await edit(["--text", "-", "--opening", "Settle this first."], "From standard input.\n")).toMatchObject({ exitCode: 0 });
  expect((await projectRow(f)).raw).toBe(row.raw.replace("Prose", "Settle this first.\n\nFrom standard input."));
}, timeLimit("derived147790ms"));

it("replaces an entry's text in a set, and refuses a text file it cannot read", async () => {
  const f = await repairCliFixture(), row = await projectRow(f);
  const stdin = JSON.stringify({ schemaVersion: 1, entries: [{ id: row.id, in: "project", expectedVersion: row.version, text: "From a set." }] });
  expect(await repairCli(f, ["entry", "edit", "--file", "-", "--json"], { stdin })).toMatchObject({ exitCode: 0 });
  const { raw, version } = await projectRow(f);
  expect(raw).toBe(row.raw.replace("Prose", "From a set."));
  expect(await repairCli(f, ["entry", "edit", row.id, "--in", "project", "--expected-version", version, "--text", join(f.cwd, "missing.md"), "--json"]))
    .toMatchObject({ exitCode: 1, result: { state: "refused", code: "input-unavailable" } });
  expect(await projectRow(f)).toMatchObject({ version });
}, timeLimit("derived147790ms"));

it("refuses a request that mixes the two forms, names no entry, or cannot be read", async () => {
  const f = await repairCliFixture(), row = await projectRow(f), one = [row.id, "--in", "project", "--expected-version", row.version];
  const refuse = async (args: readonly string[], says: string) => expect(await repairCli(f, ["entry", "edit", ...args, "--json"], { stdin: "{}" }), args.join(" "))
    .toMatchObject({ exitCode: 1, result: { mode: "entry-edit", state: "refused", code: "invalid-input", reason: expect.stringContaining(says) } });
  for (const args of [[row.id, "--in", "project"], [], ["not-an-id", ...one.slice(1), "--kind", "Fix"]]) await refuse(args, "requires an entry ID");
  for (const args of [[...one, "--file", "-"], ["--file", "-", "--kind", "Fix"], ["--file", "-", "--clear", "Kind"], ["--file", "-", "--text", "-"]]) await refuse(args, "goes with no other option");
  expect(await repairCli(f, ["entry", "edit", "--file", join(f.cwd, "missing.json"), "--json"])).toMatchObject({ exitCode: 1, result: { state: "refused", code: "input-unavailable" } });
  const refused = await repairCli(f, ["entry", "edit", "--file", "-"], { stdin: "{}" });
  expect(refused).toMatchObject({ exitCode: 1, stdout: "" });
  expect(refused.stderr).toContain("Error [invalid-input]: schemaVersion: ");
  expect(await projectRow(f)).toMatchObject({ version: row.version });
}, timeLimit("derived147790ms"));

it("splits an entry into the parts of a file or standard input", async () => {
  const f = await repairCliFixture(), row = await projectRow(f), path = join(f.cwd, "parts.md"), parts = "### First\n\nFirst text.\n\n### Second\n\nSecond text.\n";
  await writeFile(path, parts);
  const split = (version: string, ...args: string[]) => ["entry", "split", row.id, "--in", "project", "--expected-version", version, "--file", ...args];
  const printed = await repairCli(f, split(row.version, path)), [first, second] = await cliRows(f, "project");
  expect(printed).toMatchObject({ exitCode: 0, stdout: `Split project:${row.id} into 2 entries:\n  ${row.id} First, at version ${first?.version}\n  ${second?.id} Second, at version ${second?.version}\n` });
  const emitted = await repairCli(f, split(first?.version ?? "", "-", "--json"), { stdin: parts });
  expect(emitted).toMatchObject({ exitCode: 0, result: { mode: "entry-split", state: "split", list: "project", entries: [{ id: row.id, title: "First" }, { title: "Second" }] } });
  assertSchemaAccepts(EntrySplitResultSchema, emitted.result);
  expect(await repairCli(f, split(row.version, "-", "--json"), { stdin: parts })).toMatchObject({ exitCode: 1, result: { state: "refused", code: "changed-entry", foundVersion: (await projectRow(f)).version } });
  expect(await repairCli(f, split("v1:short", "-", "--json"), { stdin: parts })).toMatchObject({ exitCode: 1, result: { state: "refused", code: "invalid-input" } });
  const missing = await repairCli(f, split(row.version, join(f.cwd, "missing.md")));
  expect(missing).toMatchObject({ exitCode: 1, stdout: "" });
  expect(missing.stderr).toContain("Error [input-unavailable]");
}, timeLimit("derived147790ms"));

it("reads the marker of the checkout it runs in", async () => {
  const f = await repairCliFixture(), row = await projectRow(f);
  await writeWorktreeMarker(f.cwd, partialErrandMarker("small-fix", { originEntry: `project:${row.id}`, originEntryVersion: row.version }));
  expect(await repairCli(f, ["entry", "edit", row.id, "--in", "project", "--expected-version", row.version, "--kind", "Fix", "--json"]))
    .toMatchObject({ exitCode: 1, result: { entries: [{ outcome: "left", code: "entry-in-flight", errand: "small-fix" }] } });
}, timeLimit("derived147790ms"));
