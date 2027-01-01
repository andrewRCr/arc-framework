/** the settings that let a merge be given ahead: a list of paths nobody named is not one that names none, and a value a setting can't hold is reported */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, onTestFinished } from "vitest";
import { validateConfigFile } from "../../../src/commands/config/validate.js";
import { pathListPatterns } from "../../../src/lib/config/schema.js";
import { readConfigSettings } from "../../../src/lib/config/status-reader.js";

const SWITCH = "merge.given_ahead", LIST = "merge.given_ahead_excluded_paths", LIMIT = "merge.given_ahead_max_lines";

const validate = (config: string) => validateConfigFile({ readPath: "/config.yml", displayPath: "config.yml", readFile: async () => config });

async function excludedPaths(config: string): Promise<string[] | undefined> {
  const root = await mkdtemp(join(tmpdir(), "arc-given-ahead-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, ".arc", "system"), { recursive: true });
  await writeFile(join(root, ".arc", "system", "arc-config.yml"), config);
  return pathListPatterns((await readConfigSettings(root)).settings[LIST]);
}

it.each([
  ["an absent list", "merge.given_ahead: true\n", undefined],
  ["a bare empty value", `${LIST}:\n`, undefined],
  ["empty brackets", `${LIST}: []\n`, []],
])("tells a list nobody named from one that names no paths: %s", async (_form, config, named) => {
  expect(await excludedPaths(config)).toEqual(named);
});

it.each([`"`, "'"])("reads a list with %s around the whole value as the same list without them", async (quote) => {
  const list = "[*.env, .github/*, app/[slug]/page.tsx, Andrew's notes?.md, *.env]";
  const named = ["*.env", ".github/*", "app/[slug]/page.tsx", "Andrew's notes?.md", "*.env"];
  expect(await excludedPaths(`${LIST}: ${list}\n`)).toEqual(named);
  expect(await excludedPaths(`${LIST}: ${quote}${list}${quote}\n`)).toEqual(named);
});

it.each([
  ...[".github/*", ".github/*, docs/*", "[.github/*", ".github/*]", `[".github/*", docs/*]`, "['.github/*']", "[`.github/*`]",
    "[.github/*] # ours", "[.github/*] # once [docs/*]", "''"].map(value => [LIST, value]),
  ...["0", "-1", "40.5", "4e2", "many", "9007199254740992", "''"].map(value => [LIMIT, value]),
  ...["yes", "True", "1"].map(value => [SWITCH, value]),
])("reports %s: %s, which it can't hold", async (key, value) => {
  const { lines, errors, exitCode } = await validate(`${key}: ${value}\n`);
  expect({ errors, exitCode }).toEqual({ errors: 1, exitCode: 2 });
  expect(lines).toContainEqual(expect.stringMatching(new RegExp(`^ERROR ${key.replaceAll(".", "\\.")}\\b.*'`, "u")));
});

it("takes each setting in a form it can hold, and says what a list names", async () => {
  const { lines, errors, warnings } = await validate(`${SWITCH}: true\n${LIST}: "[.github/*, app/[slug]/*]"\n${LIMIT}: 250\n`);
  expect({ errors, warnings }).toEqual({ errors: 0, warnings: 0 });
  expect(lines).toEqual(expect.arrayContaining([`PASS  ${SWITCH}: true`, `PASS  ${LIST} lists .github/*, app/[slug]/*`,
    `PASS  ${LIMIT} is a positive integer`]));
  expect((await validate(`${LIST}: []\n`)).lines).toContain(`PASS  ${LIST} lists no paths`);
});

it("ships with the step off and no list named", async () => {
  const shipped = await readFile(fileURLToPath(new URL("../../../arc/system/arc-config.yml", import.meta.url)), "utf8");
  expect(shipped.split(/\r?\n/u).filter(line => line.startsWith("merge.given_ahead")))
    .toEqual([`${SWITCH}: false`, `${LIST}:`, `${LIMIT}: 400`]);
});
