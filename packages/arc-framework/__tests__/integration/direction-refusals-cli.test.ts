/** the registered commands that do not take the project's order say what to use for it, whatever else they were asked */
import { expect, it } from "vitest";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { DIRECTION, directionItem, directionNow, directionText, idOf, orderIn, seedDirection } from "../helpers/direction-commands.js";
import { entry } from "../helpers/inbox-harness.js";
import { listed, saveList } from "../helpers/inbox-route.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";

/** the order beside a project inbox that holds the entry 12345678 */
async function project() {
  const f = await repairCliFixture(), text = directionText("a 1 2 | last 3");
  await seedDirection(f.h, text);
  return { f, text, version: async (name: string) => (await directionItem(f.h.context, name)).version, now: () => directionNow(f.h),
    arc: (args: readonly string[], stdin?: string) => repairCli(f, args, stdin === undefined ? {} : { stdin }) };
}

it("arc inbox points to arc direction, also when it is asked to narrow, triage or review", async () => {
  const { arc } = await project();
  for (const options of [[], ["--target", "one"], ["--area", "docs"], ["--kind", "Fix"], ["--triage"], ["--review"], ["--review", "--triage"]]) {
    const text = await arc(["inbox", DIRECTION, ...options]), json = await arc(["inbox", DIRECTION, ...options, "--json"]);
    expect(text, options.join(" ")).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(/^Error \[unsupported\]: project-direction [^\n]*`arc direction`[^\n]*\n$/u) as string });
    expect(text.stderr).not.toMatch(/arc inbox (?:personal|project)\b/u);
    expect(json, options.join(" ")).toMatchObject({ exitCode: 1, result: { state: "refused", code: "unsupported", remedy: { text: expect.stringContaining("`arc direction`") as string } } });
  }
}, 15 * CALL_LIMIT);

it("arc entry split says how to put the parts there one by one, and doing so works", async () => {
  const { arc, version, now, text } = await project(), parts = "### One\n\n### Two\n";
  for (const [id, at] of [[idOf("1"), await version("1")], ["no-id", "v1"]] as const) {
    expect(await arc(["entry", "split", id, "--in", DIRECTION, "--expected-version", at, "--file", "-", "--json"], parts)).toMatchObject({ exitCode: 1, result: { mode: "entry-split", state: "refused", code: "unsupported",
      remedy: { text: expect.stringMatching(new RegExp(`\`arc entry edit ${id} --in ${DIRECTION} --expected-version ${at} --text <file>\`.*\`arc route --to ${DIRECTION} --after ${id}\``, "u")) as string } } });
  }
  expect(await now()).toBe(text);
  expect(await arc(["entry", "edit", idOf("1"), "--in", DIRECTION, "--expected-version", await version("1"), "--text", "-"], "The first part.")).toMatchObject({ exitCode: 0 });
  expect(await arc(["route", "--to", DIRECTION, "--after", idOf("1")], "### The second part")).toMatchObject({ exitCode: 0 });
  expect(orderIn(await now())).toBe("a 1 The second part 2 | last 3");
}, 6 * CALL_LIMIT);

it("arc route moves no entry in, no item out and none within, says for each how to do it, and doing so works", async () => {
  const { f, arc, version, now, text } = await project(), [source] = await listed(f.h.context, "project"), at = source?.version ?? "", one = await version("1");
  const into = await arc(["route", "12345678", "--from", "project", "--expected-version", at, "--to", DIRECTION]);
  expect(into).toMatchObject({ exitCode: 1, result: { state: "refused", code: "unsupported", remedy: { text: expect.stringMatching(new RegExp(`\`arc route --to ${DIRECTION}\`.*\`arc entry remove 12345678 --from project --expected-version ${at} --as folded --reason <text>\``, "u")) as string } } });
  const out = await arc(["route", idOf("1"), "--from", DIRECTION, "--expected-version", one, "--to", "project"]);
  expect(out).toMatchObject({ exitCode: 1, result: { state: "refused", code: "unsupported", remedy: { text: expect.stringMatching(new RegExp(`\`arc route --to project\`.*\`arc entry remove ${idOf("1")} --from ${DIRECTION} --expected-version ${one} --as folded --reason <text>\``, "u")) as string } } });
  const within = await arc(["route", idOf("1"), "--from", DIRECTION, "--expected-version", one, "--to", DIRECTION, "--after", idOf("2")]);
  expect(within).toMatchObject({ exitCode: 1, result: { state: "refused", code: "unsupported", remedy: { text: expect.stringMatching(new RegExp(`\`arc entry edit ${idOf("1")} --in ${DIRECTION} --expected-version ${one} --before <id>\``, "u")) as string } } });
  for (const short of [["--from", DIRECTION, "--to", "project"], ["--to", DIRECTION]]) {
    const refused = await arc(["route", idOf("1"), ...short]);
    expect(refused).toMatchObject({ exitCode: 1, result: { code: "unsupported", remedy: { text: expect.stringContaining("--expected-version <version>") as string } } });
    expect(refused.stdout).not.toContain("arc inbox");
  }
  expect([await now(), (await listed(f.h.context, "project")).length]).toEqual([text, 1]);

  expect(await arc(["route", "--to", DIRECTION], "### **Concern**\n\nProse")).toMatchObject({ exitCode: 0 });
  expect(await arc(["entry", "remove", "12345678", "--from", "project", "--expected-version", at, "--as", "folded", "--reason", "The project's order has it"])).toMatchObject({ exitCode: 0 });
  expect(await arc(["entry", "edit", idOf("1"), "--in", DIRECTION, "--expected-version", one, "--after", idOf("2")])).toMatchObject({ exitCode: 0 });
  expect(await arc(["entry", "remove", idOf("1"), "--from", DIRECTION, "--expected-version", await version("1"), "--as", "folded", "--reason", "The project inbox has it"])).toMatchObject({ exitCode: 0 });
  expect(orderIn(await now())).toBe("a 2 | last 3 **Concern**");
}, 12 * CALL_LIMIT);

it("arc route leaves such a move of a request file where it is, and makes the others", async () => {
  const { f, arc, version, now, text } = await project();
  await saveList(f.h.context.store, f.h.fixture.reference("personal/inbox"), () => `## Work Unit\n\n${entry("aaaaaaaa", "Mine")}\n`);
  const [{ version: mine = "" } = {}] = await listed(f.h.context, "personal"), [{ version: ours = "" } = {}] = await listed(f.h.context, "project");
  const entries = [{ id: "12345678", from: "project", expectedVersion: ours, to: DIRECTION }, { id: idOf("1"), from: DIRECTION, expectedVersion: await version("1"), to: "project" }, { id: "aaaaaaaa", from: "personal", expectedVersion: mine, to: "project" }];
  const moved = await arc(["route", "--file", "-"], JSON.stringify({ schemaVersion: 1, entries }));
  expect(moved).toMatchObject({ exitCode: 1, result: { state: "settled", entries: [{ outcome: "left", code: "unsupported", remedy: { text: expect.stringContaining(`\`arc route --to ${DIRECTION}\``) as string } },
    { outcome: "left", code: "unsupported", remedy: { text: expect.stringContaining(`arc entry remove ${idOf("1")} --from ${DIRECTION}`) as string } }, { outcome: "routed" }] } });
  expect([await now(), (await listed(f.h.context, "project")).map(({ id }) => id)]).toEqual([text, ["12345678", "aaaaaaaa"]]);
}, 5 * CALL_LIMIT);
