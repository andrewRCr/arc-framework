/** an entry removed through the built command leaves the stored list and its projected file, and its reason stays findable */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parseStampedFile } from "../../src/lib/store/projection/stamp.js";
import { capture, ERRAND_TIMEOUT_MS, errandRepository, listCapture, personalInbox, projectInbox, resultJson } from "../helpers/store-errand-fixture.js";
import { runArc, runArcWithStdin } from "./helpers.js";

it("removes an outcome of the project's order only at its own version, keeps its entries at the end, and finds the reason", async () => {
  const { root } = await errandRepository(), arc = (args: string[]) => runArc(args, root), list = "project-direction";
  const outcome = resultJson(await runArcWithStdin(["route", "--to", list], root, "## Ready by spring\n")) as { entryId: string };
  const entry = resultJson(await runArcWithStdin(["route", "--to", list, "--under", outcome.entryId], root, "### A shared inbox\n\nWhat it is.\n")) as { entryId: string };
  const remove = (version: string) => arc(["entry", "remove", outcome.entryId, "--from", list, "--expected-version", version, "--as", "done", "--reason", "It is reached", "--json"]);
  const stale = resultJson(await remove("v1:0000000000000000"), 1) as { entries: [{ foundVersion: string }] };
  expect(stale).toMatchObject({ entries: [{ id: outcome.entryId, outcome: "left", code: "changed-entry" }] });
  expect(resultJson(await remove(stale.entries[0].foundVersion))).toEqual({ schemaVersion: 1, mode: "entry-remove", state: "settled", entries: [{ id: outcome.entryId, list, outcome: "removed", entriesMoved: 1 }] });
  expect(resultJson(await arc(["entry", "removals", outcome.entryId, "--json"]))).toMatchObject({ removals: [{ title: "Ready by spring", from: { list }, kind: "done", reason: "It is reached" }], notFound: [] });
  expect(resultJson(await remove(stale.entries[0].foundVersion), 1)).toMatchObject({ entries: [{ outcome: "left", code: "entry-gone" }] });
  expect(resultJson(await arc(["entry", "edit", entry.entryId, "--in", list, "--expected-version", "v1:0000000000000000", "--under", outcome.entryId, "--json"]), 1)).toMatchObject({ entries: [{ code: "changed-entry" }] });
}, ERRAND_TIMEOUT_MS);

it("leaves a stale entry, removes only its refreshed version, records why, and finds nothing to remove again", async () => {
  const repo = await errandRepository(), projected = join(repo.root, ".arc/user/test-user/INBOX.USER.md");
  const empty = await repo.read(personalInbox), keeper = capture("Keep this", "abcdef12");
  await repo.put(projectInbox, `## Inbox\n\n${capture("Stays instead", "fedcba98")}`);
  await repo.put(personalInbox, `# User Inbox\n\n## Errand\n\n${capture("Remove this")}\n${keeper}`, empty.version);
  const original = await repo.read(personalInbox), listed = await listCapture(repo, "personal"), { version: keptVersion } = await listCapture(repo, "project", "fedcba98");
  await repo.put(personalInbox, original.content.replace("Capture prose for Remove this.", "Changed after listing."), original.version);
  const edited = await repo.read(personalInbox), current = await listCapture(repo, "personal"), editedBytes = await readFile(projected, "utf8");
  expect(current.version).not.toBe(listed.version);
  const remove = (version: string) => runArc(["entry", "remove", listed.id, "--from", "personal", "--expected-version", version, "--as", "duplicate",
    "--reason", "The project inbox has it", "--kept", "project:fedcba98", "--kept-version", keptVersion, "--json"], repo.root);
  expect(resultJson(await remove(listed.version), 1)).toMatchObject({ state: "settled", entries: [{ id: listed.id, outcome: "left", code: "changed-entry", foundVersion: current.version }] });
  expect([await repo.read(personalInbox), await readFile(projected, "utf8")]).toEqual([edited, editedBytes]);

  const project = await repo.read(projectInbox);
  expect(resultJson(await remove(current.version))).toEqual({ schemaVersion: 1, mode: "entry-remove", state: "settled", entries: [{ id: listed.id, list: "personal", outcome: "removed" }] });
  const after = await repo.read(personalInbox), afterBytes = await readFile(projected, "utf8");
  expect(after.content).toContain(keeper.trim());
  expect(after.content).not.toContain(listed.id);
  expect(parseStampedFile(afterBytes).content).toBe(after.content);
  expect(await repo.read(projectInbox)).toEqual(project);
  expect(resultJson(await runArc(["entry", "removals", listed.id, "--json"], repo.root))).toMatchObject({ removals: [{ id: listed.id, title: "Remove this", from: { list: "personal" },
    kind: "duplicate", reason: "The project inbox has it", removedBy: "test-user", kept: { list: "project", id: "fedcba98" } }], notFound: [] });

  expect(resultJson(await remove(current.version), 1)).toMatchObject({ entries: [{ outcome: "left", code: "entry-gone" }] });
  expect([await repo.read(personalInbox), await readFile(projected, "utf8")]).toEqual([after, afterBytes]);
  expect(await repo.git(["rev-parse", "HEAD"])).toBe(repo.base);
}, ERRAND_TIMEOUT_MS);
