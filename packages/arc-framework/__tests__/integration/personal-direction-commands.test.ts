/** every command on a person's own order, and every refusal of one, over a store in Git: each works, and leaves no trace of what the
 * order says in anything that others read */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { DirectionResultSchema } from "../../src/lib/direction/result.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { directionConflict, directionReference, entryText, fileConflicts, outcomeText, ownReference } from "../helpers/direction-document.js";
import { saveDirection } from "../helpers/direction-states.js";
import { entry } from "../helpers/inbox-harness.js";
import { makeUnit, unitNamed } from "../helpers/store/direction-acts.js";
import { readSessionCli, readSessionFixture } from "../helpers/store/read-session-cli.js";
import { expectNoTrace } from "../helpers/store/shared-trace.js";
import { seed } from "../helpers/store/suite-tools.js";

const ID = "b0000001", TITLE = "Leave the old vendor", REASON = "Their contract ends in spring", WORDS = [ID, TITLE, REASON], MINE = ownReference("test-user");
const OWN = `${outcomeText("bbbbbbbb", "Mine to reach")}${entryText(ID, TITLE, ["one", "open"], `- _Why here:_ ${REASON}\n`)}${entryText("b0000002", "Then this")}`;
const SHARED = `${outcomeText("aaaaaaaa", "Ready by spring")}${entryText("a0000001", "Shared first", ["one"])}${entryText("a0000002", "Shared second")}`;

/** a project with both orders and an entry in its inbox, one unit that shipped and one that is being built */
async function project() {
  const f = await readSessionFixture();
  await makeUnit(f.store, "one", { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  await makeUnit(f.store, "open", { kind: "backlog", commitment: "planned" });
  await saveDirection(f.store, () => SHARED);
  await saveDirection(f.store, () => OWN, MINE);
  await seed(f, f.reference("project-inbox/inbox"), `## Inbox\n\n${entry("12345678")}\n`);
  /** run a command, which exits as given, and search for a trace of the entry */
  const arc = async (exit: 0 | 1, args: readonly string[], stdin?: string): Promise<string> => {
    const typed = stdin === undefined ? null : vi.spyOn(process.stdin, Symbol.asyncIterator).mockImplementation(async function* (): AsyncGenerator<string, undefined> { yield stdin; return undefined; });
    const { exitCode, stdout, stderr } = await readSessionCli(f.root, args).finally(() => typed?.mockRestore());
    expect(exitCode ?? 0, `arc ${args.join(" ")}\n${stdout}${stderr}`).toBe(exit);
    await expectNoTrace(f.root, "test-user", WORDS, `arc ${args.join(" ")}`);
    return stdout + stderr;
  };
  const shown = async (personal = true) => {
    const { stdout } = await readSessionCli(f.root, ["direction", "--json", ...personal ? ["--personal"] : []]), result = DirectionResultSchema.parse(JSON.parse(stdout));
    if (result.state === "refused" || result.direction.kind !== "readable") throw new Error(stdout);
    return result.direction;
  };
  const versionOf = async (id: string, personal = true): Promise<string> => (await shown(personal)).groups.flatMap(({ outcome, entries }) => [...outcome === null ? [] : [outcome], ...entries]).find(item => item.id === id)?.version ?? expect.fail(`No ${id}`);
  return { ...f, arc, shown, versionOf };
}

it("adds, edits, moves, confirms, tidies and removes", async () => {
  const p = await project(), request = join(p.root, ".git", "request.json");
  await p.arc(0, ["route", "--to", "personal-direction", "--after", ID], "### Another of mine\n");
  await p.arc(0, ["entry", "edit", ID, "--in", "personal-direction", "--expected-version", await p.versionOf(ID), "--under", "none"]);
  await writeFile(request, JSON.stringify({ schemaVersion: 1, entries: [{ id: ID, in: "personal-direction", expectedVersion: await p.versionOf(ID), under: "bbbbbbbb" },
    { id: "a0000001", in: "project-direction", expectedVersion: await p.versionOf("a0000001", false), why: "It is short." }] }));
  // one request can change both orders, and its write to the shared one says nothing of the other
  await p.arc(0, ["entry", "edit", "--file", request]);
  expect(await p.arc(0, ["direction", "check", "one", "--personal"])).toContain(TITLE);
  await p.arc(0, ["direction", "confirm", "--personal", "--expected-version", (await p.shown()).version]);
  expect(await p.arc(0, ["direction", "tidy"])).toMatch(/Removed 1 entry from project-direction[^]*Left 1 entry in place:\n- b0000001/u);
  await p.arc(0, ["entry", "edit", ID, "--in", "personal-direction", "--expected-version", await p.versionOf(ID), "--work", "`one`"]);
  expect(await p.arc(0, ["direction", "tidy"])).toContain("Removed 1 entry from personal-direction");
  await p.arc(0, ["entry", "remove", "b0000002", "--from", "personal-direction", "--expected-version", await p.versionOf("b0000002"), "--as", "duplicate", "--reason", REASON,
    "--kept", "project-direction:a0000002", "--kept-version", await p.versionOf("a0000002", false)]);
  expect(await p.arc(0, ["entry", "removals", ID, "b0000002"])).toMatch(/Then this\n[^]*from personal-direction\n[^]*Kept: project-direction:a0000002\n[^]*Leave the old vendor\n[^]*from personal-direction\n/u);
  await p.arc(0, ["direction", "history", "--personal"]);
}, 20 * CALL_LIMIT);

it("puts a unit's new name into both orders when it is renamed", async () => {
  const p = await project();
  await saveDirection(p.store, content => content.replace("`one`", "`open`"));
  expect(await p.arc(0, ["rename", "open", "opened"])).not.toContain("direction document");
  expect((await unitNamed(p.store, "opened")).reference.owner.name).toBe("opened");
  for (const personal of [true, false]) expect(JSON.stringify(await p.shown(personal))).toMatch(/"opened"/u);
}, 6 * CALL_LIMIT);

it("says why it refuses, and keeps that on the screen", async () => {
  const p = await project(), version = await p.versionOf(ID), kept = ["--kept", `personal-direction:${ID}`, "--kept-version", version], stale = "v1:0000000000000000";
  const own = ["--in", "personal-direction", "--expected-version", version], [listed] = JSON.parse((await readSessionCli(p.root, ["inbox", "project", "--json"])).stdout).entries as { version: string }[];
  const refusals: [says: RegExp, args: string[]][] = [
    [/unsupported/u, ["inbox", "personal-direction"]], [/unsupported/u, ["entry", "split", ID, ...own, "--file", "-"]],
    [/unsupported/u, ["route", ID, "--from", "personal-direction", "--expected-version", version, "--to", "project"]], [/unsupported/u, ["route", ID, "--from", "personal-direction", "--expected-version", version, "--to", "project-direction"]],
    [/unsupported/u, ["route", "12345678", "--from", "project", "--expected-version", listed?.version ?? "", "--to", "personal-direction"]],
    [/changed-entry/u, ["entry", "edit", ID, "--in", "personal-direction", "--expected-version", stale, "--why", "No."]], [/place-gone/u, ["entry", "edit", ID, ...own, "--after", "ffffffff"]],
    [/kept-private/u, ["entry", "remove", "a0000001", "--from", "project-direction", "--expected-version", await p.versionOf("a0000001", false), "--as", "duplicate", "--reason", "Planned elsewhere", ...kept]],
    [/kept-direction/u, ["entry", "remove", "12345678", "--from", "project", "--expected-version", listed?.version ?? "", "--as", "duplicate", "--reason", "Planned elsewhere", ...kept]],
    [/changed-document/u, ["direction", "confirm", "--personal", "--expected-version", stale]],
  ];
  for (const [says, args] of refusals) expect(await p.arc(1, args), args.join(" ")).toMatch(says);
  await fileConflicts(p.store, directionConflict("one", ID, MINE));
  expect(await p.arc(1, ["entry", "edit", ID, ...own, "--why", "No."])).toMatch(/entry-conflicted[^\n]*`arc direction --personal`/u);
  expect(await p.arc(1, ["direction", "tidy"])).toMatch(/Removed 1 entry from project-direction[^]*Your own direction document was not updated/u);
  await saveDirection(p.store, () => entryText("a0000001", "Shared first", ["open"]));
  expect(await p.arc(0, ["rename", "open", "opened"])).toContain("Your own direction document was not updated.");
  expect((await p.store.read({ reference: directionReference })).status).toBe("ok");
}, 25 * CALL_LIMIT);
