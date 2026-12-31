/** the registered commands that do not take the project's order, nor a person's own, say what to use for it, whatever else they were asked */
import { describe, expect, it } from "vitest";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { BOTH_DOCUMENTS, directionItem, directionNow, directionText, idOf, orderIn, seedDirection } from "../helpers/direction-commands.js";
import { entry } from "../helpers/inbox-harness.js";
import { listed, saveList } from "../helpers/inbox-route.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";

/** one order beside a project inbox that holds the entry 12345678 */
async function project(list: (typeof BOTH_DOCUMENTS)[number][0]) {
  const f = await repairCliFixture(), text = directionText("a 1 2 | last 3");
  await seedDirection(f.h, text, list);
  return { f, text, version: async (name: string) => (await directionItem(f.h.context, name, list)).version, now: () => directionNow(f.h, list),
    arc: (args: readonly string[], stdin?: string) => repairCli(f, args, stdin === undefined ? {} : { stdin }) };
}

describe.each(BOTH_DOCUMENTS)("for %s", (document, shows) => {
  it("arc inbox points to the command that shows it, also when it is asked to narrow, triage or review", async () => {
    const { arc } = await project(document);
    for (const options of [[], ["--target", "one"], ["--area", "docs"], ["--kind", "Fix"], ["--triage"], ["--review"], ["--review", "--triage"]]) {
      const text = await arc(["inbox", document, ...options]), json = await arc(["inbox", document, ...options, "--json"]);
      expect(text, options.join(" ")).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(new RegExp(`^Error \\[unsupported\\]: ${document} [^\\n]*\`${shows}\`[^\\n]*\\n$`, "u")) as string });
      expect(text.stderr).not.toMatch(/arc inbox (?:personal|project)\b/u);
      expect(json, options.join(" ")).toMatchObject({ exitCode: 1, result: { state: "refused", code: "unsupported", remedy: { text: expect.stringContaining(`\`${shows}\``) as string } } });
    }
  }, 15 * CALL_LIMIT);

  it("arc entry split says how to put the parts there one by one, and doing so works", async () => {
    const { arc, version, now, text } = await project(document), parts = "### One\n\n### Two\n";
    for (const [id, at] of [[idOf("1"), await version("1")], ["no-id", "v1"]] as const) {
      expect(await arc(["entry", "split", id, "--in", document, "--expected-version", at, "--file", "-", "--json"], parts)).toMatchObject({ exitCode: 1, result: { mode: "entry-split", state: "refused", code: "unsupported",
        remedy: { text: expect.stringMatching(new RegExp(`\`arc entry edit ${id} --in ${document} --expected-version ${at} --text <file>\`.*\`arc route --to ${document} --after ${id}\``, "u")) as string } } });
    }
    expect(await now()).toBe(text);
    expect(await arc(["entry", "edit", idOf("1"), "--in", document, "--expected-version", await version("1"), "--text", "-"], "The first part.")).toMatchObject({ exitCode: 0 });
    expect(await arc(["route", "--to", document, "--after", idOf("1")], "### The second part")).toMatchObject({ exitCode: 0 });
    expect(orderIn(await now())).toBe("a 1 The second part 2 | last 3");
  }, 6 * CALL_LIMIT);

  it("arc route moves no entry in, no item out and none within, says for each how to do it, and doing so works", async () => {
    const { f, arc, version, now, text } = await project(document), [source] = await listed(f.h.context, "project"), at = source?.version ?? "", one = await version("1");
    const into = await arc(["route", "12345678", "--from", "project", "--expected-version", at, "--to", document]);
    expect(into).toMatchObject({ exitCode: 1, result: { state: "refused", code: "unsupported", remedy: { text: expect.stringMatching(new RegExp(`\`arc route --to ${document}\`.*\`arc entry remove 12345678 --from project --expected-version ${at} --as folded --reason <text>\``, "u")) as string } } });
    const out = await arc(["route", idOf("1"), "--from", document, "--expected-version", one, "--to", "project"]);
    expect(out).toMatchObject({ exitCode: 1, result: { state: "refused", code: "unsupported", remedy: { text: expect.stringMatching(new RegExp(`\`arc route --to project\`.*\`arc entry remove ${idOf("1")} --from ${document} --expected-version ${one} --as folded --reason <text>\``, "u")) as string } } });
    const within = await arc(["route", idOf("1"), "--from", document, "--expected-version", one, "--to", document, "--after", idOf("2")]);
    expect(within).toMatchObject({ exitCode: 1, result: { state: "refused", code: "unsupported", remedy: { text: expect.stringMatching(new RegExp(`\`arc entry edit ${idOf("1")} --in ${document} --expected-version ${one} --before <id>\``, "u")) as string } } });
    for (const short of [["--from", document, "--to", "project"], ["--to", document]]) {
      const refused = await arc(["route", idOf("1"), ...short]);
      expect(refused).toMatchObject({ exitCode: 1, result: { code: "unsupported", remedy: { text: expect.stringContaining("--expected-version <version>") as string } } });
      expect(refused.stdout).not.toContain("arc inbox");
    }
    expect([await now(), (await listed(f.h.context, "project")).length]).toEqual([text, 1]);

    expect(await arc(["route", "--to", document], "### **Concern**\n\nProse")).toMatchObject({ exitCode: 0 });
    expect(await arc(["entry", "remove", "12345678", "--from", "project", "--expected-version", at, "--as", "folded", "--reason", "The project's order has it"])).toMatchObject({ exitCode: 0 });
    expect(await arc(["entry", "edit", idOf("1"), "--in", document, "--expected-version", one, "--after", idOf("2")])).toMatchObject({ exitCode: 0 });
    expect(await arc(["entry", "remove", idOf("1"), "--from", document, "--expected-version", await version("1"), "--as", "folded", "--reason", "The project inbox has it"])).toMatchObject({ exitCode: 0 });
    expect(orderIn(await now())).toBe("a 2 | last 3 **Concern**");
  }, 12 * CALL_LIMIT);

  it("arc route leaves such a move of a request file where it is, and makes the others", async () => {
    const { f, arc, version, now, text } = await project(document);
    await saveList(f.h.context.store, f.h.fixture.reference("personal/inbox"), () => `## Work Unit\n\n${entry("aaaaaaaa", "Mine")}\n`);
    const [{ version: mine = "" } = {}] = await listed(f.h.context, "personal"), [{ version: ours = "" } = {}] = await listed(f.h.context, "project");
    const entries = [{ id: "12345678", from: "project", expectedVersion: ours, to: document }, { id: idOf("1"), from: document, expectedVersion: await version("1"), to: "project" }, { id: "aaaaaaaa", from: "personal", expectedVersion: mine, to: "project" }];
    const moved = await arc(["route", "--file", "-"], JSON.stringify({ schemaVersion: 1, entries }));
    expect(moved).toMatchObject({ exitCode: 1, result: { state: "settled", entries: [{ outcome: "left", code: "unsupported", remedy: { text: expect.stringContaining(`\`arc route --to ${document}\``) as string } },
      { outcome: "left", code: "unsupported", remedy: { text: expect.stringContaining(`arc entry remove ${idOf("1")} --from ${document}`) as string } }, { outcome: "routed" }] } });
    expect([await now(), (await listed(f.h.context, "project")).map(({ id }) => id)]).toEqual([text, ["12345678", "aaaaaaaa"]]);
  }, 5 * CALL_LIMIT);
});
