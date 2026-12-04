/** In-memory install rendering and link closure across configuration answers. */

import { expect, it } from "vitest";
import { buildConfigKeyOverrides, buildConfigMap, buildTokenMap } from "../../../src/lib/config/index.js";
import {
  auditInstallConfiguration, checkInstallClosure, renderInstallConfiguration,
} from "../../../src/lib/install-check/closure.js";
import { renderTemplate } from "../../../src/lib/manifest/apply.js";
import { literalClaims, makeClaimsTable } from "../../helpers/claims-table.js";

const ANSWERS = { project_name: "Example", pm_mode: "none", team_mode: false, tools: ["claude"] };
const PROMPTS = [
  { id: "pm_mode", type: "select", message: "Project management?", config_key: "pm.mode",
    options: ["none", "external"], default: "none" },
  { id: "team_mode", type: "confirm", message: "Team?", config_key: "team.mode", default: false },
] satisfies Parameters<typeof makeClaimsTable>[1];

it("keys installer-rendered Markdown by its manifest output path", async () => {
  const source = "guide/intro.template.md";
  const content = [
    "# {{PROJECT_NAME}}",
    "<!-- arc:if pm.mode == none -->",
    "Local guide.",
    "<!-- arc:endif -->",
    "<!-- arc:if pm.mode == external -->",
    "External guide.",
    "<!-- arc:endif -->",
    "",
  ].join("\n");
  const expected = await renderTemplate(
    "arc", source, buildTokenMap(ANSWERS), buildConfigMap(ANSWERS), buildConfigKeyOverrides(ANSWERS),
    () => Promise.resolve(content),
  );

  const { outputs } = await renderInstallConfiguration([source], literalClaims([source]), ANSWERS, (path) => {
    if (path !== source) throw new Error(`Unexpected content read for "${path}"`);
    return content;
  });

  expect(outputs, "return the installer render at the manifest output path")
    .toEqual(new Map([["guide/intro.md", expected]]));
});

it("reports an installed broken link with its configuration and remedy", async () => {
  const source = "guide/intro.md";
  const table = makeClaimsTable([{ target: source, class: "Framework" }], PROMPTS);
  const rendered = await renderInstallConfiguration([source], table, ANSWERS, () => "[Missing](missing.md)\n");

  expect(auditInstallConfiguration(rendered, table, ANSWERS), "report the broken link and its configuration")
    .toEqual([{
      code: "broken-link",
      path: source,
      message: "Configuration pm.mode=none, team.mode=false: .arc/guide/intro.md:1:1: broken link -> missing.md",
      remedy: "Fix the link, or claim its target.",
    }]);
});

it("reports a conditional link target only in the installs that omit it", async () => {
  const files = new Map([
    ["guide.md", "[External guide](external.md)\n"],
    ["external.md", "# External guide\n"],
  ]);
  const table = makeClaimsTable([
    { target: "guide.md", class: "Framework" },
    { target: "external.md", class: "Framework", condition: "pm.mode == external" },
  ], PROMPTS);

  const diagnostics = await checkInstallClosure([...files.keys()], table, (path) => readSource(files, path));

  expect(diagnostics.map(({ message }) => message), "report the target only when pm.mode omits it")
    .toEqual(["Configuration pm.mode=none, team.mode=false: .arc/guide.md:1:1: broken link -> external.md"]);
});

it.each([
  ["/.arc/system/", "an installed ancestor directory"],
  ["scripts/run.sh", "an installed non-Markdown file"],
])("accepts %s as %s", async (target, description) => {
  const source = "system/guide.md";
  const listing = [source, "system/scripts/run.template.sh"];
  const table = literalClaims(listing);
  const files = new Map([[source, `[Target](${target})\n`]]);
  const rendered = await renderInstallConfiguration(listing, table, ANSWERS, (path) => readSource(files, path));

  expect(auditInstallConfiguration(rendered, table, ANSWERS), `allow a link to ${description}`).toEqual([]);
});

it("skips auditing installed template-prefixed Markdown", async () => {
  const source = "guide/template-reference.md";
  const table = literalClaims([source]);
  const rendered = await renderInstallConfiguration([source], table, ANSWERS, () => "[Missing](missing.md)\n");

  expect(auditInstallConfiguration(rendered, table, ANSWERS), "skip the reference template's own links").toEqual([]);
});

it("audits a rendered Markdown template under its output name", async () => {
  const source = "guide/intro.template.md";
  const table = literalClaims([source]);
  const content = "# {{PROJECT_NAME}}\n\n[Self](intro.md#example)\n\n[Missing](missing.md)\n";
  const rendered = await renderInstallConfiguration([source], table, ANSWERS, () => content);

  expect(auditInstallConfiguration(rendered, table, ANSWERS), "use the installed name and rendered heading")
    .toEqual([{
      code: "broken-link",
      path: source,
      message: "Configuration default: .arc/guide/intro.md:5:1: broken link -> missing.md",
      remedy: "Fix the link, or claim its target.",
    }]);
});

function readSource(files: ReadonlyMap<string, string>, path: string): string {
  const content = files.get(path);
  if (content === undefined) throw new Error(`Unexpected content read for "${path}"`);
  return content;
}
