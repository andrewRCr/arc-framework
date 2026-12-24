/** a changed file selects the unit tests that read it from disk, by the paths their own source names */
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { selectFileReaderTests } from "../../src/lib/file-reader-tests.js";

const TEST = "packages/arc-framework/__tests__/unit/example.test.ts";
const reads = (named: string): string => `import { readFile } from "node:fs/promises";\nawait readFile(${named});\n`;
const selects = (source: string, changed: string): boolean =>
  selectFileReaderTests([{ path: TEST, source }], [changed]).length === 1;

describe("a test that reads files", () => {
  it.each([
    ["a path from the package", 'join(root, "src/cli.ts")', "packages/arc-framework/src/cli.ts"],
    ["a path in separate parts", 'join(root, "src", "cli.ts")', "packages/arc-framework/src/cli.ts"],
    ["a path relative to the test", 'new URL("../../arc/reference/GUIDE.md", import.meta.url)', "packages/arc-framework/arc/reference/GUIDE.md"],
    ["a path after a template value", "`${root}/src/cli.ts`", "packages/arc-framework/src/cli.ts"],
    ["a path from the repository", 'join(root, ".arc/system/rules/RULES.md")', ".arc/system/rules/RULES.md"],
    ["a folder holding the file", 'join(root, "src/scripts/review-gate")', "packages/arc-framework/src/scripts/review-gate/core/ports.ts"],
    ["a top folder, relative to the test", 'resolve(import.meta.dirname, "../../src")', "packages/arc-framework/src/lib/fs.ts"],
    ["a source file by its built extension", 'sourceOf("./handlers/init.js")', "packages/arc-framework/src/handlers/init.ts"],
    ["a JavaScript file", 'join(root, "bin/arc.js")', "packages/arc-framework/bin/arc.js"],
    ["a file at the repository's root", 'join(root, "package.json")', "package.json"],
  ])("is selected when it names %s", (_form, named, changed) => {
    expect(selects(reads(named), changed)).toBe(true);
  });

  it.each([
    ["another file", 'join(root, "src/cli.ts")', "packages/arc-framework/src/lib/fs.ts"],
    ["a file whose name only ends the same way", 'join(root, "cli.ts")', "packages/arc-framework/src/other-cli.ts"],
    ["a folder whose name only starts the same way", 'join(root, "src/scripts/review")', "packages/arc-framework/src/scripts/review-gate/ports.ts"],
    ["a lone word that is also a folder", 'join(root, "src")', "packages/arc-framework/src/cli.ts"],
    ["only the package folder", 'join(root, "packages/arc-framework")', "packages/arc-framework/src/cli.ts"],
    ["only its own ancestors", 'resolve(import.meta.dirname, "../..")', "packages/arc-framework/src/cli.ts"],
  ])("is left out when it names %s", (_form, named, changed) => {
    expect(selects(reads(named), changed)).toBe(false);
  });
});

it.each([
  ["imports the file system as it runs", "const { readFile } = await import('node:fs/promises');\nawait readFile(join(root, \"src/cli.ts\"));\n"],
  ["hands a folder beside it to a helper", 'import { scan } from "../helpers/scan.js";\nawait scan(resolve(import.meta.dirname, "../../src"));\n'],
])("selects a test that %s", (_form, source) => {
  expect(selects(source, "packages/arc-framework/src/cli.ts")).toBe(true);
});

it("leaves out a test that names a changed file without reading from disk", () => {
  expect(selects('import { run } from "../../src/run.js";\nrun("src/cli.ts");\n', "packages/arc-framework/src/cli.ts")).toBe(false);
});

it("returns each selected test once, in the order given", () => {
  const both = reads('join(root, "src/cli.ts"), join(root, "src/lib")');
  const changed = ["packages/arc-framework/src/cli.ts", "packages/arc-framework/src/lib/fs.ts"];
  expect(selectFileReaderTests([{ path: "b.test.ts", source: both }, { path: "a.test.ts", source: both }], changed))
    .toEqual(["b.test.ts", "a.test.ts"]);
});

it.each([
  ["cli-loading-boundary.test.ts", "packages/arc-framework/src/cli.ts"],
  ["cli-loading-boundary.test.ts", "packages/arc-framework/src/handlers/init.ts"],
  ["command-input/repository-inventory.test.ts", "packages/arc-framework/src/cli.ts"],
  ["lib/store/kinds/entry-reference.test.ts", "packages/arc-framework/templates/user/WORKING-MEMORY.md"],
  ["lib/checks/runner/source-manifest.test.ts", "packages/arc-framework/README.md"],
  ["scripts/review-gate/core/canonical-caller-inventory.test.ts", "packages/arc-framework/src/scripts/review-gate/runtime/added.ts"],
  ["lib/store/command-boundary.test.ts", "packages/arc-framework/src/commands/added.ts"],
  ["decompose-command-mode.test.ts", "packages/arc-framework/arc/reference/QUICK-REFERENCE.template.md"],
  ["work-unit/verbs/stub.test.ts", "packages/arc-framework/arc/system/workflows/arc/draft-design.md"],
  ["e2e-global-setup.test.ts", "package.json"],
  ["status/schema.test.ts", "packages/arc-framework/__tests__/fixtures/session-envelope/session-init-orient.json"],
])("finds that %s reads %s", async (test, changed) => {
  expect(selects(await readFile(join(resolve(import.meta.dirname), test), "utf8"), changed)).toBe(true);
});
