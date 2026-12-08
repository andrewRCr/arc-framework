/** In-memory install rendering and link closure across configuration answers. */

import { fromMarkdown } from "mdast-util-from-markdown";
import { beforeEach, expect, it, vi } from "vitest";
import { buildConfigKeyOverrides, buildConfigMap, buildTokenMap } from "../../../src/lib/config/index.js";
import {
  auditInstallConfiguration, checkInstallClosure, renderInstallConfiguration,
} from "../../../src/lib/install-check/closure.js";
import { deriveInstallConfigurations, PROJECT_NAME_SAMPLES } from "../../../src/lib/install-check/configurations.js";
import type { InstallCheckDiagnostic } from "../../../src/lib/install-check/diagnostics.js";
import { renderTemplate } from "../../../src/lib/manifest/apply.js";
import { literalClaims, makeClaimsTable } from "../../helpers/claims-table.js";

vi.mock("mdast-util-from-markdown", { spy: true });
beforeEach(() => vi.resetAllMocks());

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

it("parses each distinct rendered Markdown output once across configurations", async () => {
  const index = "index.template.md";
  const notes = "notes.template.md";
  const files = new Map([
    [index, "# {{PROJECT_NAME}}\n\n[Notes](notes.md#notes)\n"],
    [notes, "# Notes\n\n[Here](#notes)\n\n" + ifExternal("External mode.")],
  ]);
  const listing = [...files.keys()];
  const table = makeClaimsTable(listing.map((target) => ({ target, class: "Framework" })), PROMPTS);
  const readContent = (path: string): string => readSource(files, path);
  const { configurations } = deriveInstallConfigurations(listing, table, readContent);
  expect(configurations).toHaveLength(2);

  const distinctOutputs = new Set<string>();
  for (const answers of configurations) {
    const primary = await renderInstallConfiguration(listing, table, answers, readContent);
    const alternate = await renderInstallConfiguration(
      [index], table, { ...answers, project_name: PROJECT_NAME_SAMPLES[1] }, readContent,
    );
    for (const content of [...primary.outputs.values(), ...alternate.outputs.values()]) distinctOutputs.add(content);
  }
  expect(distinctOutputs.size).toBe(4);

  expect(await checkInstallClosure(listing, table, readContent)).toEqual([]);
  const parsed = vi.mocked(fromMarkdown).mock.calls.map(([content]) => content);
  const counts = [...distinctOutputs].map((content) => parsed.filter((input) => input === content).length);
  expect(counts, "parse the shared, conditional, and alternate Markdown once per distinct output").toEqual([1, 1, 1, 1]);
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

it.each([
  ["HTML comment", "<!-- LINK -->"],
  ["tilde fence", "~~~md\nLINK\n~~~"],
  ["indented code block", "    LINK"],
  ["list-nested fence", "- ```md\n  LINK\n  ```"],
  ["escaped brackets", "\\" + "LINK"],
])("checks the hook's links in a %s", async (_, wrapper) => {
  const check = (target: string): Promise<InstallCheckDiagnostic[]> =>
    checkGuide(wrapper.replace("LINK", `[Guide](${target})`));

  expect(await check("missing.md"), "refuse the link the hook reads").toEqual([
    expect.objectContaining({ code: "broken-link", path: GUIDE, remedy: "Fix the link, or claim its target." }),
  ]);
  expect(await check("guide.md"), "accept a target installed at the hook's resolved path").toEqual([]);
});

const GUIDE = "guide.template.md";

it.each([
  "[**Read more**][guide]",
  "[Read\nmore][guide]",
  "[guide][]",
  "[guide]",
  "![Read\nmore][guide]",
])("finds an undefined reference in %j after rendering", async (usage) => {
  const definition = "[guide]: #";
  const defects = await checkConditionalGuide(`${usage}\n\n${ifExternal(definition)}`);

  expect(defects, "report only the configuration that lost the reference definition").toEqual([
    expect.objectContaining({
      code: "undefined-reference",
      path: GUIDE,
      message: expect.stringMatching(/^Configuration pm.mode=none, team.mode=false: .*\[guide\]/u),
      remedy: "Add the definition, or keep the usage inside the same arc:if block as its definition.",
    }),
  ]);
  expect(await checkConditionalGuide(`${usage}\n\n${definition}`), "accept the kept definition").toEqual([]);
});

function ifExternal(content: string): string {
  return `<!-- arc:if pm.mode == external -->\n${content}\n<!-- arc:endif -->`;
}

it("replays the source spelling when case folding makes a reference identifier longer", async () => {
  const label = "ß".repeat(550);
  const definition = `[${label}]: #`;
  const usage = `[${label}][]`;
  expect(await checkConditionalGuide(`${usage}\n\n${ifExternal(definition)}`),
    "report the missing long label without mistaking it for an open block").toEqual([
    expect.objectContaining({ code: "undefined-reference", message: expect.stringContaining(label) }),
  ]);
  expect(await checkConditionalGuide(`${usage}\n\n${definition}`), "accept the kept long label").toEqual([]);
});

it.each([
  ["a fence", "```", "```"],
  ["a fence after a byte-order mark", "\uFEFF```", "```"],
  ["an HTML comment", "<!-- comment", "-->"],
])("refuses an output ending inside %s", async (_, opening, closing) => {
  const tail = `${closing}\n\n[guide]: #`;
  const defects = await checkConditionalGuide(`${opening}\n\n${ifExternal(tail)}`);

  expect(defects, "refuse an output that swallowed an appended definition").toEqual([
    expect.objectContaining({
      code: "open-rendered-block",
      path: GUIDE,
      remedy: "Keep the block's opening and closing lines on the same side of every arc:if line.",
    }),
  ]);
  expect(await checkConditionalGuide(`${opening}\n${tail}`), "accept a complete block").toEqual([]);
  const bom = opening.startsWith("\uFEFF") ? "\uFEFF" : "";
  expect(await checkConditionalGuide(bom + ifExternal(`${opening.slice(bom.length)}\n${tail}`)),
    "accept a block kept or dropped as a whole").toEqual([]);
});

it("refuses a fence exposed when rendering drops its enclosing HTML tag", async () => {
  const tail = "</pre>\n\n[guide]: #";
  const fence = "```";
  const defects = await checkConditionalGuide(`${ifExternal("<pre>")}\n${fence}\n${ifExternal(tail)}`);

  expect(defects, "refuse the fence that the original HTML hid").toEqual([
    expect.objectContaining({ code: "open-rendered-block", path: GUIDE }),
  ]);
  expect(await checkConditionalGuide(ifExternal(`<pre>\n${fence}\n${tail}`)), "accept the intact HTML block").toEqual([]);
});

it("refuses a reference label containing an extended regular expression metacharacter", async () => {
  const content = (label: string): string => `[Guide][${label}]\n\n[${label}]: #`;
  expect(await checkGuide(content("install(")), "refuse the metacharacter even with a matching definition").toEqual([
    expect.objectContaining({
      code: "reference-label-metacharacter",
      message: expect.stringContaining("[install(]"),
      remedy: "Rename the label and its definition.",
    }),
  ]);
  expect(await checkGuide(content("install")), "accept the renamed usage and definition").toEqual([]);
});

it("refuses code spans that make distinct reference labels look identical to the hook", async () => {
  const content = (usage: string, definition: string): string => `[Guide][${usage}]\n\n[${definition}]: #`;
  expect(await checkGuide(content("`guide`", "`readme`")), "refuse the masked labels").toEqual([
    expect.objectContaining({
      code: "reference-label-code-span",
      remedy: "Write the usage and definition labels as the same plain text.",
    }),
  ]);
  expect(await checkGuide(content("CODESPAN", "CODESPAN")), "accept byte-identical plain labels").toEqual([]);
});

it("requires a full reference label to match the definition byte for byte", async () => {
  const content = (label: string): string => `[Guide][${label}]\n\n[install]: #`;
  expect(await checkGuide(content("Install")), "refuse a match that depends on case folding").toEqual([
    expect.objectContaining({
      code: "reference-label-mismatch",
      message: expect.stringContaining("[Install]"),
      remedy: "Write it as the definition does.",
    }),
  ]);
  expect(await checkGuide(content("install")), "accept the exact label spelling").toEqual([]);
});

it("requires a definition for a full reference found only by the hook", async () => {
  const usage = "<!-- [Guide][install] -->";
  expect(await checkGuide(usage), "refuse the hook reference with no definition in either source").toEqual([
    expect.objectContaining({
      code: "undefined-reference",
      message: expect.stringContaining("[install]"),
      remedy: "Add the definition, or keep the usage inside the same arc:if block as its definition.",
    }),
  ]);
  expect(await checkGuide(`${usage}\n\n[install]: #`), "accept the reference when its definition exists").toEqual([]);
});

it.each([
  ["{{PROJECT_NAME}}", "[Guide](https://example.test/TOKEN)"],
  ["{{TOKEN}}", "[Guide](https://example.test/TOKEN)"],
  ["{{UNKNOWN}}", "![Guide\npreview](https://example.test/TOKEN)"],
  ["{{PROJECT_NAME}}", "[guide]: https://example.test/TOKEN"],
  ["{{PROJECT_NAME}}", "<!-- [Guide](https://example.test/TOKEN) -->"],
])("refuses token %s in a package link target", async (token, wrapper) => {
  expect(await checkGuide(wrapper.replace("TOKEN", token)), "name the token embedded in the target").toContainEqual(
    expect.objectContaining({
      code: "token-in-link-target",
      message: expect.stringContaining(token),
      remedy: "Write the target without the token.",
    }),
  );
  expect(await checkGuide(wrapper.replace("TOKEN", "guide")), "accept a token-free target").toEqual([]);
});

it.each([
  ["{{PROJECT_NAME}}", "guide"],
  ["guide", "{{PROJECT_NAME}}"],
  ["{{PROJECT_NAME}}", "{{PROJECT_NAME}}"],
  ["`{{PROJECT_NAME}}`", "`{{PROJECT_NAME}}`"],
  ["guide", "`{{UNKNOWN}}`"],
])("refuses tokens in reference labels %s and %s", async (usage, definition) => {
  const content = (left: string, right: string): string => `[Read][${left}]\n\n[${right}]: #`;
  const token = (usage + definition).match(/\{\{\w+\}\}/u)?.[0];
  expect(await checkGuide(content(usage, definition)), "name the token in the usage or definition label")
    .toContainEqual(expect.objectContaining({
      code: "token-in-reference-label",
      message: expect.stringContaining(token ?? "{{PROJECT_NAME}}"),
      remedy: "Write the usage and definition labels as the same plain text, without the token.",
    }));
  expect(await checkGuide(content("guide", "guide")), "accept plain labels without a token").toEqual([]);
});

it("finds a token in a full reference label when its text wraps and its definition uses another label", async () => {
  expect(await checkGuide("[Read\nmore][{{UNKNOWN}}]\n\n[guide]: #"), "find the token in the unresolved multiline usage")
    .toContainEqual(expect.objectContaining({
      code: "token-in-reference-label",
      message: expect.stringContaining("{{UNKNOWN}}"),
    }));
  expect(await checkGuide("[Read\nmore][guide]\n\n[guide]: #"), "accept a multiline reference with plain labels")
    .toEqual([]);
});

it("finds a token in a Markdown definition at the reference label length limit", async () => {
  const prefix = "a".repeat(990);
  const content = (label: string): string => `  [${prefix}${label}]: #`;
  expect(await checkGuide(content("{{TOKEN}}")), "recognize the source label without lengthening it").toEqual([
    expect.objectContaining({ code: "token-in-reference-label", message: expect.stringContaining("{{TOKEN}}") }),
  ]);
  expect(await checkGuide(content("token")), "accept the same definition with plain text").toEqual([]);
});

it.each(["closuresample", "%63losure%73ample"])("refuses the project-name heading fragment %s", async (fragment) => {
  const files = new Map([
    [GUIDE, `# {{PROJECT_NAME}}\n\n# Fixed\n\n[Here](#${fragment})`],
    ["index.md", `[Across files](guide.md#${fragment})`],
  ]);
  const table = literalClaims([...files.keys()]);
  const check = (): Promise<InstallCheckDiagnostic[]> =>
    checkInstallClosure([...files.keys()], table, (path) => readSource(files, path));

  expect(await check(), "name the token behind the same-file and cross-file anchors").toEqual([
    expect.objectContaining({
      path: GUIDE,
      code: "name-dependent-anchor",
      message: expect.stringContaining("{{PROJECT_NAME}}"),
      remedy: "Link to a heading or anchor that carries no token.",
    }),
    expect.objectContaining({
      path: "index.md",
      code: "name-dependent-anchor",
      message: expect.stringContaining("{{PROJECT_NAME}}"),
    }),
  ]);
  files.set(GUIDE, "# {{PROJECT_NAME}}\n\n# Fixed\n\n[Here](#fixed)");
  files.set("index.md", "[Across files](guide.md#fixed)");
  expect(await check(), "accept fragments that name a fixed heading").toEqual([]);
});

it("distinguishes a project-name HTML anchor from the fixed anchor beside it", async () => {
  const content = '<a id="{{PROJECT_NAME}}"></a>\n<a id="fixed"></a>\n\n[Fixed](#fixed)';
  const target = "closure%28sample%29";
  expect(await checkGuide(`${content}\n\n[Project](#${target})`), "name the token only for the changing HTML anchor")
    .toEqual([expect.objectContaining({
      code: "name-dependent-anchor",
      message: expect.stringContaining(`{{PROJECT_NAME}} -> #${target}`),
    })]);
  expect(await checkGuide(content), "accept the fixed HTML anchor beside the changing one").toEqual([]);
});

it("accepts a fixed heading that happens to have the first sample's slug", async () => {
  const content = "# closuresample\n\n# {{PROJECT_NAME}}\n\n[Fixed](#closuresample)";
  expect(await checkGuide(content), "keep the fixed slug when it appears under both sample names").toEqual([]);
});

it.each([
  "[Read](#%67uide)",
  "[Read\nmore](#guide)",
  "![Preview\nimage](#guide)",
  "[guide]: #guide",
  "<!-- [Read](#guide) -->",
])("requires the same-file heading referenced in %j", async (link) => {
  const heading = "# Guide";
  const content = (section: string): string => `${section}\n\n${link}\n\n[empty]: #`;
  const defects = await checkConditionalGuide(content(ifExternal(heading)));

  expect(defects, "refuse the same-file fragment only when its heading disappears").toEqual([
    expect.objectContaining({
      path: GUIDE,
      code: "missing-same-file-anchor",
      message: expect.stringMatching(/^Configuration pm.mode=none, team.mode=false: .*#(?:g|%67)uide/u),
      remedy: "Fix the link, or keep it inside the same arc:if block as its heading.",
    }),
  ]);
  expect(await checkConditionalGuide(content(heading)), "accept the kept heading and the bare # definition").toEqual([]);
});

it("accepts an installed directory from both link readers", async () => {
  const content = "[Docs](notes/?mode=read#start)\n\n<!-- [Docs](notes/) -->";
  expect(await checkGuideWithTargets(content, ["notes/guide.txt"]), "accept a directory containing an installed file")
    .toEqual([]);
});

it.each([
  ["system/.internal/pristine.json", "system/.internal/pristine.json"],
  ["system/.internal/worktree-marker.json", "system/.internal/worktree-marker.json"],
  ["user/not-an-identity", "user/not-an-identity/guide.txt"],
  ["backlog", "backlog/guide.txt"],
  ["completed/guide.txt", "completed/guide.txt"],
  ["system/.local/guide.txt", "system/.local/guide.txt"],
  ["system/.internal/schemas", "system/.internal/schemas/guide.txt"],
])("refuses hook targets under managed ignore pattern at %s", async (target, installed) => {
  expect(await checkGuideWithTargets(`<!-- [Guide](${target}) -->`, [installed]), "refuse a managed ignored target even when present")
    .toEqual([expect.objectContaining({
      code: "broken-link",
      message: expect.stringContaining(`link to ignored ARC path -> ${target}`),
      remedy: "Fix the link, or claim its target.",
    })]);
  expect(await checkGuideWithTargets("<!-- [Guide](notes/guide.txt) -->", ["notes/guide.txt"]), "accept a visible target")
    .toEqual([]);
});

it("keeps package-supplied ignore rules outside the closure check", async () => {
  const files = new Map([
    [GUIDE, "[Guide](notes/guide.txt)\n\n<!-- [Guide](notes/guide.txt) -->"],
    [".gitignore", "notes/\n"],
    ["notes/guide.txt", ""],
    ["user/guide.txt", ""],
  ]);
  files.set(GUIDE, `${readSource(files, GUIDE)}\n\n[Personal root](user/guide.txt)`);
  const listing = [...files.keys()];
  expect(await checkInstallClosure(listing, literalClaims(listing), (path) => readSource(files, path)),
    "accept visible tracked targets outside the managed ignore patterns").toEqual([]);
});

it("refuses hook links to movable artifacts before testing ordinary existence", async () => {
  expect(await checkGuideWithTargets("<!-- [Work](active/notes-example.md) -->", ["active/notes-example.md"]),
    "refuse a movable artifact even when installed").toEqual([expect.objectContaining({
    code: "broken-link",
    message: expect.stringContaining("link to movable artifact -> active/notes-example.md"),
  })]);
  expect(await checkGuideWithTargets("<!-- [Work](notes/notes-example.md) -->", ["notes/notes-example.md"]),
    "accept a stable location").toEqual([]);
});

it.each([
  "[Read\nmore](TARGET)",
  "![Image \\[preview\\]](TARGET)",
  "<!-- [Read](TARGET) -->",
  "[read]: TARGET",
])("refuses a relative skill destination in %j", async (wrapper) => {
  const skill = "system/.internal/skills/arc-example/SKILL.md";
  const targetPath = "system/guide.md";
  const listing = [skill, targetPath];
  const check = (target: string): Promise<InstallCheckDiagnostic[]> =>
    checkInstallClosure(listing, literalClaims(listing), (path) =>
      path === skill ? `# Guide\n\n${wrapper.replace("TARGET", target)}` : "# Guide");

  expect(await check("../../../guide.md"), "refuse even a relative destination that exists").toEqual([
    expect.objectContaining({
      code: "relative-skill-target",
      path: skill,
      message: expect.stringContaining("../../../guide.md"),
      remedy: "Name the .arc/ path from the repository root in a code span.",
    }),
  ]);
  expect(await check("#guide"), "accept a same-file fragment inside a skill").toEqual([]);
  expect(await check("https://example.test/guide"), "accept an external URL inside a skill").toEqual([]);
});

function checkGuideWithTargets(content: string, targets: string[]): Promise<InstallCheckDiagnostic[]> {
  const listing = [GUIDE, ...targets];
  return checkInstallClosure(listing, literalClaims(listing), (path) => path === GUIDE ? content : "");
}

function checkConditionalGuide(content: string): Promise<InstallCheckDiagnostic[]> {
  return checkInstallClosure([GUIDE], makeClaimsTable([{ target: GUIDE, class: "Framework" }], PROMPTS), () => content);
}

function checkGuide(content: string): Promise<InstallCheckDiagnostic[]> {
  return checkInstallClosure([GUIDE], literalClaims([GUIDE]), () => content);
}

function readSource(files: ReadonlyMap<string, string>, path: string): string {
  const content = files.get(path);
  if (content === undefined) throw new Error(`Unexpected content read for "${path}"`);
  return content;
}
