/** `arc inbox project` at the command's boundary: its JSON, the text a person chooses from, and the settings it takes */
import { describe, expect, it } from "vitest";
import { handleInbox, type InboxOptions } from "../../../src/handlers/inbox.js";
import { InboxResultSchema, type InboxContext } from "../../../src/lib/inbox/types.js";
import { createInboxHarness, entry } from "../../helpers/inbox-harness.js";
import { parseInboxListing } from "../../helpers/inbox-listing.js";
import { listedEntry, moveRequest, saveLateEdit } from "../../helpers/inbox-route.js";
import { configuredCheckout } from "../../helpers/inbox-settings.js";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";
import { success } from "../../helpers/store/suite-tools.js";
import { MALFORMED_ENTRY_REMEDY } from "../../../src/lib/store/kinds/entry-list.js";
import { routeEntry } from "../../../src/lib/inbox/route.js";

const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc", D = "dddddddd", E = "eeeeeeee", F = "ffffffff";
const AREAS = "inbox.areas: [Tests and CI, Storage]\n";

/** an entry with these labels, created a month before the harness's clock */
function labelled(id: string, title: string, fields: Record<string, string> = {}, prose = "- _Observation:_ a list"): string {
  const lines = Object.entries(fields).map(([name, value]) => `- _${name}:_ ${name === "Waits on" ? value : `\`${value}\``}\n`).join("");
  return entry(id, title, prose).replace("- _Id:_", `${lines}- _Id:_`);
}

async function run(context: InboxContext, options: InboxOptions = {}, config?: string, list = "project") {
  let stdout = "", stderr = "", exit = -1;
  const { root } = await configuredCheckout(config);
  await handleInbox(list, options, undefined, { store: context.store, cwd: root, identity: context.identity, now: context.now,
    output: { stdout: value => { stdout += value; }, stderr: value => { stderr += value; }, exit: code => { exit = code; } } });
  return { stdout, stderr, exit };
}

it.each([["inbox.review_after_days: 31\n", true], ["inbox.review_after_days: 32\n", false], [undefined, false]])("judges what is due by the project's review period, set as %j", async (config, due) => {
  const h = createInboxHarness(); await h.inbox("project", entry(A));
  const { stdout, exit } = await run(h.context, { json: true }, config);
  expect(exit).toBe(0);
  expect(parseInboxListing("project", JSON.parse(stdout))).toMatchObject({ state: "listed", entries: [{ id: A, status: "ready", ageDays: 31, due, opening: "Prose" }] });
});

it("leaves the personal inbox's JSON as it was", async () => {
  const h = createInboxHarness(); await h.inbox("personal", entry(A));
  const result = assertSchemaAccepts(InboxResultSchema, JSON.parse((await run(h.context, { json: true }, undefined, "personal")).stdout));
  expect(result).toMatchObject({ state: "listed", list: "personal" });
  expect(Object.keys(result.state === "refused" ? {} : result.entries[0] ?? {}).sort()).toEqual(["fields", "held", "id", "raw", "section", "sourceVersion", "title", "version"]);
});

it("refuses a target for the project inbox, as before", async () => {
  const h = createInboxHarness(); await h.inbox("project", entry(A));
  const { stdout, exit } = await run(h.context, { json: true, target: "example" });
  expect(exit).toBe(1);
  expect(JSON.parse(stdout)).toMatchObject({ mode: "inbox", list: "project", state: "refused", code: "invalid-input", remedy: { text: "Use arc inbox personal --target <slug>." } });
});

it("refuses an area or a kind for any other list, and says where they go", async () => {
  const h = createInboxHarness(); await h.inbox("personal", entry(A));
  for (const options of [{ area: "Storage" }, { kind: "Fix" }]) expect(await run(h.context, options, undefined, "personal")).toEqual({ exit: 1, stdout: "",
    stderr: "Error [invalid-input]: Only the project inbox is narrowed by area or kind. Use arc inbox project with --area <name>, --kind <kind>, or both.\n" });
});

describe("the printed view", () => {
  it("gives the counts, then what needs a decision, what is due, each status by area, and what is set apart", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [
      labelled(A, "Keep a late edit", { Kind: "Fix", Area: "Storage", Reviewed: "2026-01-31" }, "A close loses the edit. It happens rarely."),
      labelled(B, "Choose a lock", { Kind: "Decide", Area: "Storage", Reviewed: "2026-01-20" }),
      labelled(C, "Shorten the run", { Kind: "Improve", Area: "Tests and CI", "Waits on": "the new runner (`2026-03-01`)", Reviewed: "2026-01-30" }),
      labelled(D, "Name the cause", { "Waits on": "a reply" }),
      labelled(E, "Drop the shim", { Kind: "Fix", Area: "Tests and CI", "Waits on": "`2026-01-01`", Reviewed: "2026-01-31" }),
      labelled(F, "Say who holds it", { Kind: "Fix", Area: "Storage", Reviewed: "2026-01-31" }),
    ].join("\n\n"));
    const saved = success(await h.context.store.read({ reference: h.fixture.reference("project-inbox/inbox") }));
    const unit = (await h.workUnit()).reference.owner.name;
    expect(await routeEntry(await moveRequest(h.context, "project", F, unit), h.context)).toMatchObject({ state: "routed" });
    await saveLateEdit(h.context.store, saved, content => content.replace("Say who holds it", "Say who still holds it"));
    const version = Object.fromEntries(await Promise.all([A, B, C, D, E, F].map(async id => [id, (await listedEntry(h.context, "project", id)).version] as const)));
    const { stdout, stderr, exit } = await run(h.context, {}, `${AREAS}inbox.review_after_days: 30\n`);
    expect({ stderr, exit }).toEqual({ stderr: "", exit: 0 });
    expect(stdout.split("\n")).toEqual([
      "Project inbox: 6 entries. 2 ready, 1 waiting, 1 needs a look, 1 needs a decision, 1 set apart.",
      "1 due for review.",
      "",
      "Entries by area and kind, with the age of the oldest in days",
      "                   Fix  Improve   Decide  No kind      All",
      "  Tests and CI  1 (1d)   1 (2d)        -        -   2 (2d)",
      "  Storage       2 (1d)        -  1 (12d)        -  3 (12d)",
      "  No area            -        -        -  1 (31d)  1 (31d)",
      "  All           3 (1d)   1 (2d)  1 (12d)  1 (31d)  6 (31d)",
      "",
      "Needs a decision: 1",
      `  [ ] ${B} ${version[B] ?? ""}  Decide, Storage, 12 days`,
      "      Choose a lock",
      "",
      "Due for review: 1, oldest first. Each is shown in full under its status.",
      `  [ ] ${D}    31 days  Name the cause`,
      "",
      "Ready: 2",
      "  Ready, Tests and CI: 1",
      `    [ ] ${E} ${version[E] ?? ""}  Fix, Tests and CI, 1 day`,
      "        Drop the shim",
      "        Its wait looks over: `2026-01-01` (`2026-01-01` is past)",
      "  Ready, Storage: 1",
      `    [ ] ${A} ${version[A] ?? ""}  Fix, Storage, 1 day`,
      "        Keep a late edit",
      "        A close loses the edit.",
      "",
      "Waiting: 1",
      "  Waiting, Tests and CI: 1",
      `    [ ] ${C} ${version[C] ?? ""}  Improve, Tests and CI, 2 days`,
      "        Shorten the run",
      "        Waits on: the new runner (`2026-03-01`) (`2026-03-01` is not over yet)",
      "",
      "Needs a look: 1",
      "  Needs a look, No area: 1",
      `    [ ] ${D} ${version[D] ?? ""}  No kind, 31 days, due for review`,
      "        Name the cause",
      "        Waits on: a reply (nothing here is in backticks, so nothing can be checked)",
      "",
      "Set apart: 1. None of these can start until its reason is settled.",
      `  [ ] ${F} ${version[F] ?? ""}  Fix, Storage, 1 day`,
      "      Say who still holds it",
      `      Set apart: edited after it moved to design unit ${unit}`,
      "",
    ]);
  });

  it("puts an area the project does not list under one heading, and names it on the entry", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [labelled(A, "First", { Area: "Docs" }), labelled(B, "Second", { Area: "Storage" }), labelled(C, "Third"), labelled(D, "Fourth", { Area: "Old" })].join("\n\n"));
    const { stdout } = await run(h.context, {}, AREAS);
    expect(stdout.match(/^ {2}Ready, .*$/gmu)).toEqual(["  Ready, Storage: 1", "  Ready, Not on the list: 2", "  Ready, No area: 1"]);
    expect(stdout).toMatch(/^ {2}Not on the list +2 \(31d\) +2 \(31d\)$/mu);
    expect(stdout).toMatch(new RegExp(`${A} v1:\\S+ {2}No kind, Docs, 31 days`, "u"));
  });

  it.each([["lists none", undefined], ["lists them", "inbox.areas: [No area, Not on the list, All]\n"]])("keeps an area apart from the view's own group of that name when the project %s", async (_how, config) => {
    const h = createInboxHarness();
    await h.inbox("project", [labelled(A, "First", { Kind: "Fix", Area: "No area" }), labelled(B, "Second", { Kind: "Fix" }), labelled(C, "Third", { Kind: "Fix", Area: "Not on the list" }),
      labelled(D, "Fourth", { Kind: "Fix", Area: "All" })].join("\n\n"));
    const { stdout } = await run(h.context, {}, config);
    for (const id of [A, B, C, D]) expect(stdout.split(id), id).toHaveLength(2);
    const rows = stdout.split("\n\n")[1]?.split("\n").slice(2).map(line => line.trim().replace(/ {2,}/gu, " | "));
    expect(rows?.sort()).toEqual(["\"All\" | 1 (31d) | 1 (31d)", "\"No area\" | 1 (31d) | 1 (31d)", "\"Not on the list\" | 1 (31d) | 1 (31d)", "All | 4 (31d) | 4 (31d)", "No area | 1 (31d) | 1 (31d)"].sort());
  });

  it("groups by kind and by the areas entries carry when the project lists none", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [labelled(A, "First", { Kind: "Improve", Area: "Storage" }), labelled(B, "Second", { Kind: "Spike" }), labelled(C, "Third"),
      labelled(D, "Fourth", { Kind: "Improve" }), labelled(E, "Fifth", { Kind: "Fix", Area: "Docs" }), labelled(F, "Sixth", { Kind: "Improve", Area: "Docs" })].join("\n\n"));
    const { stdout } = await run(h.context);
    expect(stdout.match(/^ {2}Ready, .*$/gmu)).toEqual(["Fix, Docs", "Improve, Docs", "Improve, Storage", "Improve", "Spike", "No kind"].map(label => `  Ready, ${label}: 1`));
    expect(stdout).toMatch(/^ +Fix +Improve +Other kind +No kind +All$/mu);
    expect(stdout).not.toContain("Not on the list");
  });

  it("is narrowed by an area and by a kind, in every part and in the JSON", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [labelled(A, "First", { Kind: "Fix", Area: "Storage" }), labelled(B, "Second", { Kind: "Decide", Area: "Storage" }), labelled(C, "Third", { Kind: "Fix", Area: "Tests and CI" }),
      labelled(D, "Fourth"), `### **Broken**\n- _Created:_ \`soon\`\n- _Id:_ \`${E}\`\n\nProse`].join("\n\n"));
    const shown = async (options: InboxOptions): Promise<string[]> => {
      const { stdout, stderr } = await run(h.context, options, `${AREAS}inbox.review_after_days: 30\n`);
      const listing = parseInboxListing("project", JSON.parse((await run(h.context, { ...options, json: true })).stdout));
      if (listing.state === "refused") throw new Error(listing.reason);
      const ids = [A, B, C, D].filter(id => stdout.includes(id));
      expect(listing.entries.map(({ id }) => id)).toEqual(ids);
      expect(stdout).toContain(`: ${ids.length} ${ids.length === 1 ? "entry" : "entries"}.`);
      expect(stderr, "a malformed entry is named whatever its labels").toContain(`Entry ${E}`);
      return ids;
    };
    expect([await shown({}), await shown({ area: "Storage" }), await shown({ kind: "Fix" }), await shown({ area: "Storage", kind: "Fix" })]).toEqual([[A, B, C, D], [A, B], [A, C], [A]]);
    expect((await run(h.context, { kind: "Fix", area: "Storage" })).stdout).toMatch(/^Project inbox, kind Fix, area Storage: 1 entry\. 1 ready\.\n/u);
    expect((await run(h.context, { kind: "fix" })).stdout).toBe("No entry in the project inbox has kind fix. Both labels are matched exactly, capitals included.\n");
  });

  it("names malformed entries and an unreadable list of areas on standard error", async () => {
    const h = createInboxHarness();
    await h.inbox("project", `${labelled(A, "First")}\n\n### **Broken**\n- _Created:_ \`soon\`\n- _Id:_ \`${B}\`\n\nProse`);
    const { stdout, stderr, exit } = await run(h.context, {}, "inbox.areas: Storage\n");
    expect(exit).toBe(0);
    expect(stdout).not.toContain("Broken");
    expect(stderr).toMatch(/^Warning \[areas-unreadable\]: .+\nWarning \[record-malformed\]: Entry bbbbbbbb \(Inbox\): .+\n/u);
    expect(stderr.endsWith(`${MALFORMED_ENTRY_REMEDY}\n`)).toBe(true);
  });

  it("says that an empty inbox has no entries, but not when all it has are malformed", async () => {
    const h = createInboxHarness();
    expect(await run(h.context)).toEqual({ stdout: "No inbox entries.\n", stderr: "", exit: 0 });
    await h.inbox("project", `### **Broken**\n- _Created:_ \`soon\`\n- _Id:_ \`${B}\`\n\nProse`);
    expect(await run(h.context)).toMatchObject({ stdout: "", stderr: expect.stringContaining(`Entry ${B}`), exit: 0 });
  });

  it("keeps to 100 columns, whatever the length of a title, an area or a wait", async () => {
    const h = createInboxHarness(), long = "a title that goes on and on ".repeat(8).trim(), area = "An area with a name that nobody would want to type ".repeat(3).trim();
    await h.inbox("project", [labelled(A, long, { Kind: "Fix", Area: area, "Waits on": `${"the other work, which comes first, ".repeat(6)}\`2026-03-01\`` }, `${"One long sentence without an end ".repeat(9).trim()}.`),
      ...["Improve", "Find out", "Decide", "Spike"].map((Kind, index) => labelled(`1111111${index}`, long, { Kind }))].join("\n\n"));
    const { stdout } = await run(h.context, {}, "inbox.review_after_days: 30\n");
    expect(stdout.split("\n").filter(line => line.length > 100)).toEqual([]);
    expect(stdout.replace(/\s+/gu, " ")).toContain(`${long} ${"One long sentence without an end ".repeat(9).trim().slice(0, 100)}`);
  });
});
