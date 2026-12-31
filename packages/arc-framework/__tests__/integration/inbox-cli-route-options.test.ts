/** the registered route command passes every option on, and reads the marker of the checkout it runs for */
import { rm, writeFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { cliRows, repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { timeLimit } from "../helpers/time-limit.js";

it("writes the labels, opening and decision given on a move and on an insertion", async () => {
  const f = await repairCliFixture(), unit = (await f.h.workUnit("home")).reference.owner.name, [row] = await cliRows(f, "project");
  if (row === undefined) throw new Error("Expected a project entry");
  const labels = ["--kind", "Fix", "--area", "Storage", "--waits-on", "`other-unit`", "--opening", "Settle this first.", "--decided"];
  const name = ["route", row.id, "--from", "project", "--expected-version", row.version];
  expect(await repairCli(f, [...name, "--to", "project", ...labels])).toMatchObject({ exitCode: 0, result: { state: "routed" } });
  expect(await cliRows(f, "project")).toMatchObject([{ fields: { Kind: "Fix", Area: "Storage", "Waits on": "`other-unit`", Reviewed: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/u) }, raw: expect.stringContaining("\n\nSettle this first.\n\nProse") }]);
  expect(await repairCli(f, ["route", "--to", unit, "--shapes", "the retry rule"], { stdin: "### **New**\n\nProse" })).toMatchObject({ exitCode: 0, result: { state: "routed" } });
  expect(await cliRows(f, unit)).toMatchObject([{ title: "New", fields: { Shapes: "the retry rule" } }]);
  expect(await repairCli(f, ["route", "--to", "project", "--template", "--kind", "Fix"])).toMatchObject({ exitCode: 1, result: { state: "refused", code: "invalid-input" } });
}, timeLimit("derived147790ms"));

it("leaves the entry a partial Errand holds in this clone, and warns beside a move when the marker cannot be read", async () => {
  const f = await repairCliFixture(), unit = (await f.h.workUnit("home")).reference.owner.name, [row] = await cliRows(f, "project");
  if (row === undefined) throw new Error("Expected a project entry");
  await writeWorktreeMarker(f.cwd, partialErrandMarker("small-fix", { originEntry: `project:${row.id}`, originEntryVersion: row.version }));
  const move = ["route", row.id, "--from", "project", "--expected-version", row.version, "--to", unit], path = resolveWorktreeMarkerPath(f.cwd);
  expect(await repairCli(f, move)).toMatchObject({ exitCode: 1, result: { state: "refused", code: "entry-in-flight", errand: "small-fix" } });
  await rm(path); await writeFile(path, "{ not JSON");
  expect(await repairCli(f, move)).toMatchObject({ exitCode: 0, result: { state: "routed", warnings: [{ code: "partial-errand-unread", reason: expect.stringContaining("Cannot read the marker") }] } });
}, timeLimit("derived147790ms"));
