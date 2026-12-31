/** Project declarations and script admission agree on literal projected path lists. */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { load } from "js-yaml";
import { afterEach, expect, it } from "vitest";
import { CheckDeclarationSchema } from "../../src/lib/checks/declaration.js";
import { checkResultKind, selectRequestChecks } from "../../src/lib/checks/gates.js";
import { matchPathList } from "../../src/lib/checks/path-list.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { isMarkdownPathExcluded, validateMarkdownPath } from "../../src/lib/markdown/authority.js";
import { selectMarkdownlintPaths } from "../../src/lib/markdown/lint-selection.js";
import { isMarkdownStylePathExcluded } from "../../src/lib/markdown/selection.js";
import { selectLinkAuditFiles } from "../../src/scripts/audit-links.js";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";

const repository = resolve(import.meta.dirname, "../../../..");
const roots: string[] = [];
afterEach(async () => removeGitBackedDirs(roots.splice(0)));
const fixtures = [
  [process.platform === "win32" ? ".arc/active/current/deep/[probe].md" : ".arc/active/current/deep/[probe]*.md", "MUL"],
  ["docs/plain.md", "MU"],
  [".arc/backlog/INBOX.PROJECT.md", "L"],
  [".arc/backlog/DIRECTION.PROJECT.md", "L"],
  [".arc/backlog/notes.md", "MUL"],
  [".arc/active/current/node_modules/probe.md", "L"],
  [".arc/active/current/.venv-test/probe.md", "L"],
  [".arc/active/current/.venv-probe.md", "ML"],
  [".arc/active/current/venv/probe.md", "L"],
  [".arc/completed/probe.md", ""],
  [".arc/user/alice/WORKING-MEMORY.md", "L"],
  [".arc/user/alice/USER-INBOX.md", "L"],
  [".arc/user/alice/INBOX.USER.md", "L"],
  [".arc/user/alice/nested/WORKING-MEMORY.md", "UL"],
  [".arc/user/alice/nested/USER-INBOX.md", "UL"],
  [".arc/user/alice/nested/INBOX.USER.md", "UL"],
  [".arc/active/.hidden/temp-probe.md", "L"],
  ["arc/probe.md", ""],
  ["packages/arc-framework/__tests__/fixtures/probe.md", "M"],
  [".arc/active/current/probe.template.md", "MU"],
  [".arc/active/current/template-probe.md", "MU"],
  [".arc/active/current/NODE_MODULES/probe.md", "MUL"],
  [".arc/active/current/.VENV-probe.md", "MUL"],
  [".arc/user/alice/nested/working-memory.md", "MUL"],
  [".arc/Completed/probe.md", "MUL"],
  [".arc/active/current/probe.MD", ""],
] as const;

it.each([
  ["format:tables", "*", false],
  ["lint:md:selection", "**", true],
  ["lint:md:underwrap:selection", "*", true],
  ["lint:md:staged", "*", true],
  ["lint:md:underwrap", "*", true],
  ["lint:md", "*", true],
] as const)("%s excludes both personal inbox spellings", async (id, scope, matchesUserDirectory) => {
  const declaration = CheckDeclarationSchema.parse(load(await readFile(
    resolve(repository, ".arc/system/arc-checks.yml"), "utf8")));
  const inputs = declaration.checks[id]?.inputs ?? [];
  expect(inputs).toEqual(expect.arrayContaining([
    `!.arc/user/${scope}/USER-INBOX.md`,
    `!.arc/user/${scope}/INBOX.USER.md`,
  ]));
  if (matchesUserDirectory) {
    const root = await createTempRepoCore({ prefix: "arc-markdown-inbox-admission-" });
    roots.push(root);
    const notes = ".arc/user/alice/design/SESSION-NOTES.md";
    const candidates = [notes, ".arc/user/alice/USER-INBOX.md", ".arc/user/alice/INBOX.USER.md"];
    expect(await matchPathList({ git: createRawGitExec(root) }, root, candidates, inputs))
      .toEqual({ status: "ok", paths: [notes] });
  }
});

it.each(["USER-INBOX.md", "INBOX.USER.md", "DIRECTION.USER.md"])("excludes %s at the identity root", filename => {
  expect(isMarkdownPathExcluded(validateMarkdownPath(`.arc/user/alice/${filename}`))).toBe(true);
  expect(isMarkdownPathExcluded(validateMarkdownPath(`.arc/user/alice/design/${filename}`))).toBe(false);
});

it("admits exactly each tool's supported operands as ungated feedback", async () => {
  const declaration = CheckDeclarationSchema.parse(load(await readFile(
    resolve(repository, ".arc/system/arc-checks.yml"), "utf8")));
  const root = await createTempRepoCore({ prefix: "arc-markdown-admission-" });
  roots.push(root);
  const git = createRawGitExec(root);
  for (const [id, tool] of [["lint:md:selection", "M"], ["lint:md:underwrap:selection", "U"],
    ["lint:arc:links:selection", "L"]] as const) {
    const check = declaration.checks[id];
    expect(check, id).toBeDefined();
    if (check === undefined) throw new Error(`Missing project feedback declaration: ${id}`);
    expect(check).toMatchObject({ mode: "selection", cache: false, widen: false, pass_paths: true });
    expect(check.gate).toBeUndefined();
    expect(checkResultKind({ kind: "increment" }, check)).toBe("feedback");
    const matched = await matchPathList({ git }, root, fixtures.map(([path]) => path), check.inputs);
    expect(matched.status).toBe("ok");
    if (matched.status !== "ok") throw new Error(matched.reason);
    expect([...matched.paths].sort(), id).toEqual(fixtures.filter(([, tools]) => tools.includes(tool))
      .map(([path]) => path).sort());
    if (tool === "M") {
      expect(await selectMarkdownlintPaths(root, matched.paths, git)).toEqual(matched.paths);
    } else if (tool === "U") {
      expect(matched.paths.filter(path => isMarkdownStylePathExcluded(validateMarkdownPath(path)))).toEqual([]);
    } else {
      expect(selectLinkAuditFiles(matched.paths)).toEqual(matched.paths);
    }
    for (const form of [{ kind: "gate", gate: "merge" }, { kind: "new-head", from: "HEAD" },
      { kind: "pre-commit" }] as const) {
      expect(selectRequestChecks(declaration.checks, form).map(([selected]) => selected)).not.toContain(id);
    }
  }
});
