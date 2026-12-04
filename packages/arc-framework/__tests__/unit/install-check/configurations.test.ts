/** Verify the install matrix and refusals derived from package conditions. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { InitCommandInputSchema, ProjectManagementModeSchema } from "../../../src/commands/init-input.js";
import { buildConfigMap } from "../../../src/lib/config/index.js";
import { deriveInstallConfigurations, PROJECT_NAME_SAMPLES } from "../../../src/lib/install-check/configurations.js";
import { InstallClaimsTableSchema, type InstallClaimsTable } from "../../../src/lib/template/claims-schema.js";
import { listPackageFiles } from "../../../src/lib/template/package-listing.js";
import { headingAnchors } from "../../../src/scripts/audit-links.js";
import { makeClaimsTable } from "../../helpers/claims-table.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../helpers/schema-assertion.js";

const PM_PROMPT = {
  id: "pm_mode", type: "select", message: "Project management?", config_key: "pm.mode",
  options: ["none", "external"], default: "none",
} as const;
const TEAM_PROMPT = {
  id: "team_mode", type: "confirm", message: "Team?", config_key: "team.mode", default: false,
} as const;
const PROMPTS = [{ ...PM_PROMPT, options: [...PM_PROMPT.options] }, TEAM_PROMPT];
const FRESH_INIT_FLAGS = { reconfigure: false, dryRun: false, compatibilityYes: false };

function packageTable(): InstallClaimsTable {
  const recipe = readFileSync(new URL("../../../init-recipe.json", import.meta.url), "utf8");
  return assertSchemaAccepts(InstallClaimsTableSchema, JSON.parse(recipe));
}

function unexpectedRead(path: string): never {
  throw new Error(`Unexpected content read for "${path}"`);
}

it("takes the cross product of select and confirm values used by claims", () => {
  const table = makeClaimsTable([
    { target: "guide.md", class: "Framework", condition: "pm.mode == external" },
    { target: "team.md", class: "Framework", condition: "team.mode != false" },
  ], [...PROMPTS, { id: "summary", type: "text", message: "Summary?", default: "Project summary" }]);

  const { configurations, diagnostics } = deriveInstallConfigurations(["guide.md", "team.md"], table, unexpectedRead);

  expect(diagnostics).toEqual([]);
  expect(configurations, "include every select and confirm combination with fixed answers")
    .toEqual(expect.arrayContaining([
      expect.objectContaining({ pm_mode: "none", team_mode: true, tools: ["claude"], summary: "Project summary" }),
      expect.objectContaining({ pm_mode: "none", team_mode: false, tools: ["claude"], summary: "Project summary" }),
      expect.objectContaining({ pm_mode: "external", team_mode: true, tools: ["claude"], summary: "Project summary" }),
      expect.objectContaining({ pm_mode: "external", team_mode: false, tools: ["claude"], summary: "Project summary" }),
    ]));
  expect(configurations).toHaveLength(4);
});

it("uses only directive lines from sources the installer renders", () => {
  const rendered = "guide.template.md";
  const verbatim = "guide.md";
  const content = [
    "Text <!-- arc:if unknown.key == inline -->",
    "<!-- arc:if unknown.key -->",
    "  <!-- arc:if   guide.detail != brief -->",
    "A detailed guide.",
    "<!-- arc:endif -->",
  ].join("\r\n");
  const prompts = [
    ...PROMPTS,
    {
      id: "detail", type: "select" as const, message: "Detail level?", config_key: "guide.detail",
      options: ["brief", "full", "examples"], default: "brief",
    },
  ];

  const check = (path: string) => deriveInstallConfigurations(
    [path], makeClaimsTable([{ target: path, class: "Framework" }], prompts), () => content,
  );
  const renderedResult = check(rendered);
  const verbatimResult = check(verbatim);

  expect(renderedResult.diagnostics).toEqual([]);
  expect(verbatimResult.diagnostics).toEqual([]);
  expect({
    rendered: renderedResult.configurations.map(({ detail }) => detail),
    verbatim: verbatimResult.configurations.map(({ detail }) => detail),
  }, "vary a directive-only key solely in a rendered source")
    .toEqual({ rendered: ["brief", "full", "examples"], verbatim: ["brief"] });
});

it("refuses a condition on the tools multiselect and accepts a select key instead", () => {
  const claim = { target: "guide.md", class: "Framework" } as const;
  const prompts = [
    ...PROMPTS,
    { id: "tools", type: "multiselect" as const, message: "Tools?", options: ["claude", "codex"] },
  ];
  const table = makeClaimsTable([{ ...claim, condition: "tools == claude" }], prompts);

  expect(deriveInstallConfigurations([claim.target], table, unexpectedRead), "refuse a multiselect key with its remedy")
    .toEqual({
      configurations: [],
      diagnostics: [{
        code: "unsupported-condition-key",
        path: claim.target,
        message: 'Condition key "tools" is set by a multiselect prompt.',
        remedy: "Condition on a key set by a select or confirm prompt, or add such a prompt and the matching CLI answer.",
      }],
    });
  const repaired = makeClaimsTable([{ ...claim, condition: "pm.mode == external" }], prompts);
  const result = deriveInstallConfigurations([claim.target], repaired, unexpectedRead);
  expect(result.diagnostics).toEqual([]);
  expect(result.configurations).toHaveLength(2);
});

it.each([
  { key: "guide.missing", message: 'No select or confirm prompt sets condition key "guide.missing".' },
  { key: "guide.name", message: 'No select or confirm prompt sets condition key "guide.name".' },
])("refuses a directive on $key until it uses a select or confirm key", ({ key, message }) => {
  const path = "guide.template.md";
  const table = makeClaimsTable([{ target: path, class: "Framework" }], [
    ...PROMPTS,
    { id: "name", type: "text", message: "Name?", config_key: "guide.name", default: "example" },
  ]);
  const read = (condition: string) => () => `<!-- arc:if ${condition} -->\nGuide\n<!-- arc:endif -->\n`;

  expect(deriveInstallConfigurations([path], table, read(`${key} == example`)), "refuse a key without a finite prompt")
    .toEqual({
      configurations: [],
      diagnostics: [{
        code: "unsupported-condition-key",
        path,
        message,
        remedy: "Condition on a key set by a select or confirm prompt, or add such a prompt and the matching CLI answer.",
      }],
    });
  const result = deriveInstallConfigurations([path], table, read("pm.mode == external"));
  expect(result.diagnostics).toEqual([]);
  expect(result.configurations).toHaveLength(2);
});

it("derives exactly the package's three project management configurations", async () => {
  const root = fileURLToPath(new URL("../../../arc/", import.meta.url));
  const table = packageTable();
  const listing = await listPackageFiles(root);
  const { configurations, diagnostics } = deriveInstallConfigurations(
    listing, table, (path) => readFileSync(join(root, path), "utf8"),
  );
  const teamMode = String(table.prompts.find(({ config_key }) => config_key === "team.mode")?.default);

  expect(diagnostics).toEqual([]);
  expect(configurations.map(buildConfigMap), "cover the package modes and hold team mode at its default")
    .toEqual([
      { "pm.mode": "none", "team.mode": teamMode, tools: "claude" },
      { "pm.mode": "arc-in-git", "team.mode": teamMode, tools: "claude" },
      { "pm.mode": "external", "team.mode": teamMode, tools: "claude" },
    ]);
});

it.each([
  { kind: "claim", operator: "==" },
  { kind: "claim", operator: "!=" },
  { kind: "directive", operator: "==" },
  { kind: "directive", operator: "!=" },
])("refuses an impossible value in a $kind using $operator", ({ kind, operator }) => {
  const target = "guide.md";
  const path = kind === "directive" ? "guide.template.md" : target;
  const check = (value: string) => {
    const condition = `pm.mode ${operator} ${value}`;
    const claim = { target: path, class: "Framework" as const };
    const table = makeClaimsTable([kind === "claim" ? { ...claim, condition } : claim], PROMPTS);
    return deriveInstallConfigurations([path], table, () => `<!-- arc:if ${condition} -->\n<!-- arc:endif -->\n`);
  };

  expect(check("missing"), "refuse a value the prompt cannot produce with its remedy").toEqual({
    configurations: [],
    diagnostics: [{
      code: "unsupported-condition-value",
      path,
      message: `Condition "pm.mode ${operator} missing" uses a value its key never takes.`,
      remedy: "Use one of the key's values, or drop the condition.",
    }],
  });
  const result = check("external");
  expect(result.diagnostics).toEqual([]);
  expect(result.configurations).toHaveLength(2);
});

it.each([0, 1] as const)("accepts project-name sample %i through CLI validation", (index) => {
  const projectName = PROJECT_NAME_SAMPLES[index];
  expect(() => assertSchemaAccepts(InitCommandInputSchema, {
    ...FRESH_INIT_FLAGS, projectName, tools: ["claude"], pmMode: "none", teamMode: false,
  }), `the CLI accepts project-name sample ${String(index + 1)}`).not.toThrow();
});

it("uses a metacharacter in the default sample and obtains two distinct heading slugs", () => {
  const [first, second] = PROJECT_NAME_SAMPLES;
  const slugs = new Set([...headingAnchors(`# ${first}\n`), ...headingAnchors(`# ${second}\n`)]);
  const { configurations } = deriveInstallConfigurations([], makeClaimsTable([], PROMPTS), unexpectedRead);

  expect({
    hasOpeningParen: first.includes("("),
    hasWhitespace: /\s/.test(first),
    slugCount: slugs.size,
    defaultName: configurations[0]?.project_name,
  }, "use the first sample for the matrix and get distinct slugs from both samples").toEqual({
    hasOpeningParen: true,
    hasWhitespace: false,
    slugCount: 2,
    defaultName: first,
  });
});

function cliPromptValues(): Map<string, Set<string>> {
  const valuesByKey = new Map<string, Set<string>>();
  for (const pmMode of ProjectManagementModeSchema.options) {
    for (const teamMode of [true, false]) {
      const config = buildConfigMap({ pm_mode: pmMode, team_mode: teamMode, tools: ["claude"] });
      for (const [key, value] of Object.entries(config)) {
        if (key === "tools") continue;
        const values = valuesByKey.get(key) ?? new Set<string>();
        values.add(value);
        valuesByKey.set(key, values);
      }
    }
  }
  return valuesByKey;
}

function assertPromptParity(table: InstallClaimsTable): void {
  const cliValues = cliPromptValues();
  const prompts = table.prompts.filter(({ type }) => type === "select" || type === "confirm");
  expect(prompts.map(({ config_key }) => config_key).sort(), "select and confirm prompt keys match CLI config keys")
    .toEqual([...cliValues.keys()].sort());

  for (const { type, options, config_key: key = "" } of prompts) {
    const promptValues = new Set(type === "confirm" ? ["true", "false"] : options);
    expect(promptValues, `prompt values for ${key}`).toEqual(cliValues.get(key));
  }
}

it("matches the package's finite prompts to the CLI's config keys and values", () => {
  assertPromptParity(packageTable());
});

it("detects a prompt option the CLI rejects", () => {
  const table = packageTable();
  const extra = "unsupported-mode";
  assertSchemaRefuses(ProjectManagementModeSchema, extra);
  const broken = {
    ...table,
    prompts: table.prompts.map((prompt) => prompt.config_key === "pm.mode"
      ? { ...prompt, options: [...(prompt.options ?? []), extra] }
      : prompt),
  };

  expect(() => assertPromptParity(broken), "parity rejects an extra option")
    .toThrow("prompt values for pm.mode");
});

it("detects a prompt missing a value the CLI accepts", () => {
  const table = packageTable();
  const broken = {
    ...table,
    prompts: table.prompts.map((prompt) => prompt.config_key === "team.mode"
      ? { ...prompt, type: "select" as const, options: ["false"], default: "false" }
      : prompt),
  };

  expect(() => assertPromptParity(broken), "parity rejects a missing option")
    .toThrow("prompt values for team.mode");
});
