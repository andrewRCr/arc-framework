/** every command that a flag, a refusal or a printed line about the project's order can name is one that the CLI accepts */
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { describeNotUpdated } from "../../src/lib/direction/own-change.js";
import { describeFlag, flagConflict, flagDocumentConflict, flagEntry, flagOutcome, flagUnconfirmed, flagUnnamedUnit } from "../../src/lib/direction/flags.js";
import { FlagSchema } from "../../src/lib/direction/schema.js";
import { parseEntryList } from "../../src/lib/store/kinds/entry-list.js";
import { directionConflict, entryText, outcomeText } from "../helpers/direction-document.js";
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
  const flags = [...flagOutcome(outcome, { entries: 0, today: "2026-02-01" }), ...flagEntry(entry, { unsettled: new Map([["one", "unmatched"], ["two", "ambiguous"], ["three", "unreadable"]]), shipped: true }),
    flagConflict(entry, conflicts), flagDocumentConflict(conflicts), flagUnnamedUnit("one"), flagUnconfirmed(),
    ...flagOutcome(outcome, { entries: 0, today: "2026-02-01", document: "personal" }), flagUnconfirmed("personal")];
  expect(new Set(flags.map(({ code }) => code))).toEqual(new Set(FlagSchema.shape.code.options));
  for (const flag of flags) {
    const commands = [...cli.namedIn(`${describeFlag(flag)} ${flag.remedy.text}`), ...flag.remedy.argv === undefined ? [] : [{ argv: flag.remedy.argv.slice(1) }]];
    for (const command of commands) expect(await complaint(command), `${flag.code}: arc ${command.argv.join(" ")}`).toBeNull();
    // a flag that a person answers by editing the item in the file names no command
    expect(commands.length > 0 || ["work-on-outcome", "outcome-field-on-entry"].includes(flag.code), flag.code).toBe(true);
  }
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
