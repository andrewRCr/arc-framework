/** Supplied source paths select related configured unit projects without a Git-diff selector. */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { load } from "js-yaml";
import { afterEach, expect, it } from "vitest";
import { CheckDeclarationSchema } from "../../src/lib/checks/declaration.js";
import { EMPTY_RELATED_SELECTION_EXIT_CODE } from "../../src/lib/local-vitest-runner.js";
import { makeFocusedVitestFixture } from "../helpers/focused-vitest-fixture.js";
import { runVitestControllerFixture } from "../helpers/vitest-controller-fixture.js";
import { gitExec } from "../../src/lib/io-context.js";
import { timeLimit } from "../helpers/time-limit.js";

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });

async function fixture(preParse = false) {
  const result = await makeFocusedVitestFixture(preParse);
  roots.push(result.root);
  const configPath = join(result.packageRoot, "vitest.config.ts");
  const config = await readFile(configPath, "utf8");
  expect(config).toContain("__tests__/unit/**/*.test.mjs");
  await writeFile(configPath, config.replace("__tests__/unit/**/*.test.mjs", "__tests__/unit/**/*.test.{mjs,ts}"));
  await writeFile(join(result.packageRoot, "__tests__/unit/isolated-mock-files.guard.test.ts"),
    'import { it } from "vitest"; it("isolation guard", () => { console.log("ISOLATION-GUARD-RAN"); });\n');
  await writeFile(join(result.packageRoot, "__tests__/unit/isolated-mock-files.guard.test.ts-adjacent.test.ts"),
    'import { it } from "vitest"; it("unrelated guard-adjacent file", () => { throw new Error("UNRELATED-UNIT-RAN"); });\n');
  await writeFile(join(result.packageRoot, "src/related-fixture.mjs"), "export const value = 42;\n");
  await writeFile(join(result.packageRoot, "src/unrelated-fixture.mjs"), "export const other = true;\n");
  await writeFile(join(result.packageRoot, "__tests__/unit/named.test.mjs"),
    'import { it, expect } from "vitest"; import { value } from "../../src/related-fixture.mjs";\n'
    + 'it("related unit", () => { expect(value).toBe(42); console.log("RELATED-UNIT-RAN"); });\n');
  await mkdir(join(result.packageRoot, "__tests__/unit/mocks"), { recursive: true });
  await writeFile(join(result.packageRoot, "__tests__/unit/mocks/related.test.mjs"),
    'import { it, expect } from "vitest"; import { value } from "../../../src/related-fixture.mjs";\n'
    + 'it("related mock", () => { expect(value).toBe(42); console.log("RELATED-MOCK-RAN"); });\n');
  await writeFile(join(result.packageRoot, "__tests__/unit/named.test.mjs-adjacent.test.mjs"),
    'import { it } from "vitest"; it("unrelated unit", () => { throw new Error("UNRELATED-UNIT-RAN"); });\n');
  await gitExec("git", ["init", "-b", "main"], { cwd: result.root });
  // Git can follow the Windows node_modules junction into the checkout's dependencies
  await writeFile(join(result.root, ".git/info/exclude"), "node_modules\n");
  for (const args of [["add", "-A"],
    ["-c", "user.email=test@example.com", "-c", "user.name=Test", "commit", "-qm", "fixture"]]) {
    await gitExec("git", args, { cwd: result.root });
  }
  return result;
}

it("runs both related unit projects for a supplied source despite a clean Git diff", async () => {
  const setup = await fixture();
  const result = await runVitestControllerFixture(setup.packageRoot, ["changed", "src/related-fixture.mjs"]);
  expect(result.code, result.stdout + result.stderr).toBe(0);
  expect(result.stdout).toContain("RELATED-UNIT-RAN");
  expect(result.stdout).toContain("RELATED-MOCK-RAN");
  expect(result.stdout + result.stderr).not.toContain("UNRELATED-UNIT-RAN");
  expect(result.stdout).toContain("2 passed");
  expect(result.stdout).not.toContain("ISOLATION-GUARD-RAN");
}, timeLimit("derived147790ms"));

it.each([
  { path: "__tests__/unit/named.test.mjs", absolute: false, marker: "RELATED-UNIT-RAN" },
  { path: "__tests__/unit/mocks/related.test.mjs", absolute: true, marker: "RELATED-MOCK-RAN" },
])("runs the isolation guard for a unit-test-only change to $path", async ({ path, absolute, marker }) => {
  const setup = await fixture();
  const input = absolute ? resolve(setup.packageRoot, path) : path;
  const result = await runVitestControllerFixture(setup.packageRoot, ["changed", input]);
  expect(result.code, result.stdout + result.stderr).toBe(0);
  expect(result.stdout).toContain(marker);
  expect(result.stdout).toContain("ISOLATION-GUARD-RAN");
  expect(result.stdout + result.stderr).not.toContain("UNRELATED-UNIT-RAN");
  expect(result.stdout).toContain("2 passed");
}, timeLimit("derived147790ms"));

it("propagates a selected isolation guard's failure", async () => {
  const setup = await fixture();
  await writeFile(join(setup.packageRoot, "__tests__/unit/isolated-mock-files.guard.test.ts"),
    'import { it } from "vitest"; it("isolation guard", () => { throw new Error("ISOLATION-GUARD-FAILED"); });\n');
  const result = await runVitestControllerFixture(setup.packageRoot, ["changed", "__tests__/unit/named.test.mjs"]);
  expect(result.code, result.stdout + result.stderr).toBe(1);
  expect(result.stdout + result.stderr).toContain("ISOLATION-GUARD-FAILED");
}, timeLimit("derived221684ms"));

it("reports no evidence for an unimported unit helper after running the guard", async () => {
  const setup = await fixture();
  const path = "__tests__/unit/unimported-helper.mjs";
  await writeFile(join(setup.packageRoot, path), "export const uncovered = true;\n");
  const result = await runVitestControllerFixture(setup.packageRoot, ["changed", path]);
  expect(result.code, result.stdout + result.stderr).toBe(EMPTY_RELATED_SELECTION_EXIT_CODE);
  expect(result.stdout).toContain("ISOLATION-GUARD-RAN");
  expect(result.stderr).toContain("No unit tests reach the changed files");
  expect((await readFile(setup.events, "utf8")).split("\n").filter(line => line === "initialized")).toHaveLength(1);
}, timeLimit("derived147790ms"));

it("retains no evidence when native exclusions remove every original related test", async () => {
  const setup = await fixture();
  const result = await runVitestControllerFixture(setup.packageRoot,
    ["changed", "__tests__/unit/named.test.mjs", "--exclude", "**/named.test.mjs"]);
  expect(result.code, result.stdout + result.stderr).toBe(EMPTY_RELATED_SELECTION_EXIT_CODE);
  expect(result.stdout).toContain("ISOLATION-GUARD-RAN");
  expect(result.stdout).not.toContain("RELATED-UNIT-RAN");
}, timeLimit("derived147790ms"));

it.each([false, true])("rejects all-skipped originals with native pre-parsing=%s", async (preParse) => {
  const setup = await fixture(preParse);
  await writeFile(join(setup.packageRoot, "__tests__/unit/named.test.mjs"),
    'import { it } from "vitest"; it.skip("unexecuted original case", () => {});\n');
  const result = await runVitestControllerFixture(setup.packageRoot, ["changed", "__tests__/unit/named.test.mjs"]);
  expect(result.code, result.stdout + result.stderr).toBe(preParse ? EMPTY_RELATED_SELECTION_EXIT_CODE : 1);
  expect(result.stdout).toContain("ISOLATION-GUARD-RAN");
  expect(result.stderr).toContain(preParse ? "No unit tests reach the changed files" : "No test cases completed");
}, timeLimit("derived221684ms"));

it("keeps the guard for unit helpers reached by an original related test", async () => {
  const setup = await fixture();
  await writeFile(join(setup.packageRoot, "__tests__/unit/covered-helper.mjs"), "export const value = 42;\n");
  await writeFile(join(setup.packageRoot, "__tests__/unit/named.test.mjs"),
    'import { it, expect } from "vitest"; import { value } from "./covered-helper.mjs";\n'
    + 'it("covered helper", () => { expect(value).toBe(42); console.log("HELPER-COVERAGE-RAN"); });\n');
  const result = await runVitestControllerFixture(setup.packageRoot, ["changed", "__tests__/unit/covered-helper.mjs"]);
  expect(result.code, result.stdout + result.stderr).toBe(0);
  expect(result.stdout).toContain("HELPER-COVERAGE-RAN");
  expect(result.stdout).toContain("ISOLATION-GUARD-RAN");
}, timeLimit("derived221684ms"));

it("counts a direct edit to the guard as original related coverage", async () => {
  const setup = await fixture();
  const result = await runVitestControllerFixture(setup.packageRoot,
    ["changed", "__tests__/unit/isolated-mock-files.guard.test.ts"]);
  expect(result.code, result.stdout + result.stderr).toBe(0);
  expect(result.stdout.match(/ISOLATION-GUARD-RAN/g)).toHaveLength(1);
  expect(result.stdout).toContain("1 passed");
}, timeLimit("derived221684ms"));

it("preserves a guard failure when the original related selection is empty", async () => {
  const setup = await fixture();
  await writeFile(join(setup.packageRoot, "__tests__/unit/unimported-helper.mjs"), "export const uncovered = true;\n");
  await writeFile(join(setup.packageRoot, "__tests__/unit/isolated-mock-files.guard.test.ts"),
    'import { it } from "vitest"; it("isolation guard", () => { throw new Error("ISOLATION-GUARD-FAILED"); });\n');
  const result = await runVitestControllerFixture(setup.packageRoot, ["changed", "__tests__/unit/unimported-helper.mjs"]);
  expect(result.code, result.stdout + result.stderr).toBe(1);
  expect(result.stdout + result.stderr).toContain("ISOLATION-GUARD-FAILED");
}, timeLimit("derived221684ms"));

it("reports an empty related selection with its own status before executing either configured unit project", async () => {
  const setup = await fixture();
  const result = await runVitestControllerFixture(setup.packageRoot, ["changed", "src/unrelated-fixture.mjs"]);
  expect(result.code, result.stderr).toBe(EMPTY_RELATED_SELECTION_EXIT_CODE);
  expect(result.stderr).toContain("No unit tests reach the changed files");
  expect(result.stdout).not.toContain("RELATED-UNIT-RAN");
  expect(result.stdout).not.toContain("RELATED-MOCK-RAN");
}, timeLimit("derived221684ms"));

it("keeps a controller-close failure's status when an empty related selection closes the controller", async () => {
  const setup = await fixture();
  await writeFile(join(setup.packageRoot, "tests/reporter.mjs"), "export default class { onInit(vitest) { "
    + 'vitest.onClose(() => { throw new Error("closing failure retained"); }); } }\n');
  const result = await runVitestControllerFixture(setup.packageRoot, ["changed", "src/unrelated-fixture.mjs"]);
  expect(result.stderr).toContain("No unit tests reach the changed files");
  expect(result.stderr).toContain("closing failure retained");
  expect(result.code, result.stderr).toBe(1);
}, timeLimit("derived332526ms"));

it("declares the empty related selection's status as the related-tests check's no-evidence status", async () => {
  const declaration = CheckDeclarationSchema.parse(load(await readFile(
    resolve(import.meta.dirname, "../../../../.arc/system/arc-checks.yml"), "utf8")));
  expect(EMPTY_RELATED_SELECTION_EXIT_CODE).not.toBe(1);
  expect(declaration.checks["test:changed"]?.no_evidence_exit).toBe(EMPTY_RELATED_SELECTION_EXIT_CODE);
});
