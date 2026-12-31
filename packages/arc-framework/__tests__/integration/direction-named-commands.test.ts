/** every command that a flag, a refusal or a printed line about the project's order or a person's own can name is one that the CLI accepts */
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { confirmDirection } from "../../src/lib/direction/confirm.js";
import { changeDirection, describeNotUpdated, type OwnChange } from "../../src/lib/direction/own-change.js";
import { describeFlag, flagConflict, flagDocumentConflict, flagEntry, flagOutcome, flagUnconfirmed, flagUnnamedUnit } from "../../src/lib/direction/flags.js";
import { FlagSchema } from "../../src/lib/direction/schema.js";
import { DIRECTION_NAMES, type DirectionDocument } from "../../src/lib/inbox/direction-name.js";
import { refuseDirectionListing, refuseDirectionMove, refuseDirectionSplit } from "../../src/lib/inbox/direction-refusals.js";
import { editEntries } from "../../src/lib/inbox/edit.js";
import { rowsInList } from "../../src/lib/inbox/listing.js";
import { resolveDirection, resolveEntryList } from "../../src/lib/inbox/lists.js";
import { removeEntries } from "../../src/lib/inbox/remove.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import { fillingListWarnings } from "../../src/lib/store/filling-lists.js";
import { parseEntryList } from "../../src/lib/store/kinds/entry-list.js";
import { directionItem, directionText, idOf, seedDirection } from "../helpers/direction-commands.js";
import { directionConflict, entryText, fileConflicts, outcomeText } from "../helpers/direction-document.js";
import { createInboxHarness, entry } from "../helpers/inbox-harness.js";
import { raceWrites } from "../helpers/inbox-race.js";
import { saveList } from "../helpers/inbox-route.js";
import { success } from "../helpers/store/suite-tools.js";
import { loadCliParser, textsIn, type CliParser } from "../helpers/named-commands.js";

const SOURCE = resolve(import.meta.dirname, "../../src");
/** where the messages about the document come from, folders and single files */
const FOLDERS = ["lib/direction", "lib/inbox"], FILES = ["handlers/direction.ts", "handlers/direction-history.ts", "handlers/entry.ts", "handlers/inbox.ts", "handlers/inbox-review.ts", "handlers/inbox-text.ts", "handlers/inbox-triage.ts", "handlers/route.ts",
  "commands/agenda/direction.ts", "lib/store/filling-lists.ts", "lib/store/kinds/entry-list.ts"];

let cli!: CliParser;
beforeAll(async () => { cli = await loadCliParser(); }, 60_000);

/** say what the CLI has against a command. one that is only mentioned can lack what a run of it would need. */
async function complaint({ argv, isMention = false }: { argv: readonly string[]; isMention?: boolean }): Promise<string | null> {
  const code = await cli.refuse(argv);
  return isMention && (code === "commander.missingArgument" || code === "commander.missingMandatoryOptionValue") ? null : code;
}

async function sources(): Promise<{ file: string; source: string }[]> {
  const found = await Promise.all(FOLDERS.map(async folder => (await readdir(join(SOURCE, folder), { recursive: true })).filter(name => name.endsWith(".ts")).map(name => join(folder, name))));
  return Promise.all([...found.flat(), ...FILES].map(async file => ({ file, source: await readFile(join(SOURCE, file), "utf8") })));
}

it("is so for every one that the source can print", async () => {
  const named = (await sources()).flatMap(({ file, source }) => {
    const { texts, argvs } = textsIn(source);
    return [...texts.flatMap(text => cli.namedIn(text)), ...argvs.map(argv => ({ text: `arc ${argv.join(" ")}`, argv, isMention: false }))].map(command => ({ file, ...command }));
  });
  const refused: string[] = [];
  for (const command of named) {
    // a value can be joined to the option that a text ends with
    const isJoined = command.argv.at(-1)?.startsWith("--") === true, code = await complaint(command);
    if (isJoined && code === "commander.optionMissingArgument" && await complaint({ argv: [...command.argv, "value"] }) === null) continue;
    if (code !== null) refused.push(`${command.file}: ${command.text}: ${code}`);
  }
  expect(refused).toEqual([]);
  // the scan could find nothing and pass, so it has to find these
  const paths = new Set(named.map(({ argv }) => argv.filter(token => !token.startsWith("-") && token !== "value").slice(0, 2).join(" ")));
  expect([...paths]).toEqual(expect.arrayContaining(["direction", "direction confirm", "direction tidy", "direction check", "entry edit", "entry remove", "route project-direction", "status"]));
}, 60_000);

it("is so for each flag as it is shown", async () => {
  const text = outcomeText("aaaaaaaa", "Goal", "- _By:_ `2026-01-01`\n- _Work:_ `one-unit`\n") + entryText("a0000001", "First", ["one", "two", "three"], "- _By:_ `2026-01-01`\n");
  const parsed = parseEntryList(text, "project-vector/direction"), [outcome, entry] = parsed.success ? parsed.data.entries : [], conflicts = [directionConflict("one").reference, directionConflict("two").reference];
  if (outcome === undefined || entry === undefined) throw new Error("The items were not read");
  const names = { unsettled: new Map([["one", "unmatched"], ["two", "ambiguous"], ["three", "unreadable"]] as const), shipped: true };
  const own = [...flagOutcome(outcome, { entries: 0, today: "2026-02-01", document: "personal" }), ...flagEntry(entry, { ...names, document: "personal" }), flagUnconfirmed("personal")];
  const flags = [...flagOutcome(outcome, { entries: 0, today: "2026-02-01" }), ...flagEntry(entry, names), flagConflict(entry, conflicts), flagDocumentConflict(conflicts), flagUnnamedUnit("one"), flagUnconfirmed(), ...own];
  expect(new Set(flags.map(({ code }) => code))).toEqual(new Set(FlagSchema.shape.code.options));
  for (const flag of flags) {
    const commands = [...cli.namedIn(`${describeFlag(flag)} ${flag.remedy.text}`), ...flag.remedy.argv === undefined ? [] : [{ argv: flag.remedy.argv.slice(1) }]];
    for (const command of commands) expect(await complaint(command), `${flag.code}: arc ${command.argv.join(" ")}`).toBeNull();
    // a flag that a person answers by editing the item in the file names no command
    expect(commands.length > 0 || ["work-on-outcome", "outcome-field-on-entry"].includes(flag.code), flag.code).toBe(true);
    // the tidy does both documents, and any other command of the order acts on the one that the flag is about
    for (const { argv } of commands) if (argv[0] === "direction" && argv[1] !== "tidy") expect(argv.includes("--personal"), `${flag.code}: arc ${argv.join(" ")}`).toBe(own.includes(flag));
  }
});

/** every sentence that a command can print about one document: what it refuses, what it leaves, and what was not updated */
async function messagesAbout(document: DirectionDocument): Promise<string[]> {
  const list = DIRECTION_NAMES[document], other = DIRECTION_NAMES[document === "personal" ? "project" : "personal"], h = createInboxHarness(), { context } = h, version = "v1:0000000000000000", texts: string[] = [];
  /** keep what an outcome says, which has to be a refusal or an entry that was left */
  const say = (outcome: object | null): void => {
    const found = [...JSON.stringify(outcome).matchAll(/"(?:condition|reason|text|notUpdated)":("(?:[^"\\]|\\.)*")/gu)].map(([, text = ""]) => JSON.parse(text) as string);
    if (found.length === 0) throw new Error(`Nothing is said: ${JSON.stringify(outcome)}`);
    texts.push(...found);
  };
  const edit = async (name: string, change: object) => { say(await editEntries([{ id: idOf(name), in: list, expectedVersion: version, ...change }], context)); };
  const add = async (content: string, more: object = {}) => { say(await routeEntry({ to: list, content, ...more }, context)); };
  const own: OwnChange<null> = { document: list, decide: () => ({ result: null, change: null }), repair: "arc direction tidy", verb: "tidy" };
  say(await confirmDirection({ document, expectedVersion: version }, context));
  const { reference, content } = await seedDirection(h, directionText("a 1 2"), list);
  await seedDirection(h, directionText("b 3"), other);
  await h.inbox("project", entry("12345678"));
  say(await confirmDirection({ document, expectedVersion: version }, context));
  say(refuseDirectionListing(list));
  say(refuseDirectionSplit({ list }));
  for (const move of [{ from: "project", to: list }, { from: list, to: "project" }, { from: list, to: other }, { from: list, to: list }]) say(refuseDirectionMove(move));
  say(await resolveEntryList(list, context));
  await edit("1", { why: "Now." });
  await edit("9", { why: "Now." });
  await edit("1", { kind: "Fix" });
  await edit("1", { before: "no-id" });
  await edit("1", { expectedVersion: (await directionItem(context, "1", list)).version, after: idOf("9") });
  await add("Nothing");
  await add("### One\n\n### Two\n");
  await add("### One\n", { template: true });
  say(await editEntries([{ id: "12345678", in: "project", expectedVersion: version, why: "Now." }], context));
  say(await removeEntries([{ id: "12345678", from: "project", expectedVersion: version, as: "duplicate", reason: "There", kept: `${list}:${idOf("1")}`, keptVersion: version }], context));
  say(await removeEntries([{ id: idOf("1"), from: list, expectedVersion: version, as: "duplicate", reason: "There", kept: `${list}:${idOf("9")}`, keptVersion: version }], context));
  say(fillingListWarnings({ writes: [{ reference, version: "v", bytes: 1_000_000, conflicts: [] }] as never }));
  const resolved = await resolveDirection(list, context);
  for (const broken of [content.replace("22222222", "11111111"), content.replace(/- _Id:_ `11111111`\n/u, ""), content.replace("22222222", "11111111").replace("- _Why here:_ Reason 2", "- _Work:_ Not A Name")]) {
    if (resolved.status === "refused" || resolved.result.saved === null) throw new Error("The document was not read");
    say(rowsInList({ ...resolved.result, saved: { ...resolved.result.saved, content: broken } }));
  }
  const raced = raceWrites(context.store, { on: "every", rival: attempt => saveList(context.store, reference, text => `Change ${String(attempt)}.\n\n${text}`) });
  say(await routeEntry({ to: list, content: "### New\n" }, { ...context, store: raced.store }));
  await fileConflicts(context.store, directionConflict("one", idOf("1"), success(await context.store.read({ reference })).reference));
  await edit("1", { why: "Now." });
  say(await changeDirection(own, context));
  return texts;
}

it.each(["project", "personal"] as const)("is so for each message about the %s document, and each shows or changes that one", async document => {
  const texts = await messagesAbout(document), shown = texts.flatMap(text => cli.namedIn(text)).filter(({ argv }) => argv[0] === "direction" && argv[1] !== "tidy");
  for (const text of texts) for (const command of cli.namedIn(text)) expect(await complaint(command), text).toBeNull();
  expect(shown.length).toBeGreaterThan(10);
  // a request file may name an item of either, so its shape alone gives the command for both
  for (const { argv, text } of shown) expect(argv.includes("--personal"), text).toBe(document === "personal");
});

it("finds a command that the CLI does not know, or an option that it does not take", async () => {
  const known = ["Read it with arc direction.", "Then arc direction prints them all.", "Read it with `arc direction`, then confirm it: arc direction confirm --expected-version <version>.",
    describeNotUpdated({ document: "project-direction", reason: "It is damaged", remedy: { text: "Run `arc direction tidy`." } }), "Use `arc entry split`."];
  const unknown = ["See arc direction lost.", "See arc direction lost <name> for more.", "Run `arc direction lost`.", "Run `arc direction tidy --all`.", "Confirm it: arc direction confirm --version <version>.", "Read arc nothing."];
  for (const text of known) for (const command of cli.namedIn(text)) expect(await complaint(command), text).toBeNull();
  expect(known.map(text => cli.namedIn(text).length)).toEqual([1, 1, 2, 1, 1]);
  for (const text of unknown) expect(await Promise.all(cli.namedIn(text).map(complaint)), text).not.toContain(null);
  expect(unknown.map(text => cli.namedIn(text).length)).toEqual(unknown.map(() => 1));
});
