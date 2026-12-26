/** the increment check runs the unit tests that read a changed file, and reports their result */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { load } from "js-yaml";
import { afterEach, expect, it } from "vitest";
import { CheckDeclarationSchema } from "../../src/lib/checks/declaration.js";
import { matchTreeInputs } from "../../src/lib/checks/matching.js";
import { gitExec, gitExecInput } from "../../src/lib/io-context.js";
import { NESTED_CALL_LIMIT, nestedRunLimit } from "../helpers/call-limit.js";
import { copyLiveDependencies } from "../helpers/copy-live-dependencies.js";
import { execaWithTimeLimit } from "../helpers/execa-with-time-limit.js";
import { makeFocusedVitestFixture } from "../helpers/focused-vitest-fixture.js";
import { timeLimit } from "../helpers/time-limit.js";

const SCRIPT = "src/scripts/run-file-reader-tests.ts";
const GUIDE = "packages/arc-framework/arc/reference/GUIDE.md";
const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(async (root) => await rm(root, { recursive: true, force: true }))); });

async function runReaders(guide: string, changed: string): Promise<{ code: number | undefined; output: string }> {
  const fixture = await makeFocusedVitestFixture(); roots.push(fixture.root);
  await copyLiveDependencies(resolve(import.meta.dirname, "../.."), fixture.packageRoot, [SCRIPT]);
  const config = join(fixture.packageRoot, "vitest.config.ts");
  await writeFile(config, (await readFile(config, "utf8")).replace("__tests__/unit/**/*.test.mjs", "__tests__/unit/**/*.test.ts"));
  await mkdir(dirname(join(fixture.root, GUIDE)), { recursive: true });
  await writeFile(join(fixture.root, GUIDE), guide);
  await writeFile(join(fixture.packageRoot, "__tests__/unit/reader.test.ts"), `
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it("reads the guide", () => {
  expect(readFileSync(new URL("../../arc/reference/GUIDE.md", import.meta.url), "utf8")).toContain("expected");
});
`);
  await writeFile(join(fixture.packageRoot, "__tests__/unit/other.test.ts"),
    'import { it } from "vitest"; it("reads nothing", () => { throw new Error("UNRELATED-RAN"); });\n');
  const result = await execaWithTimeLimit(process.execPath, ["--import", "tsx", `packages/arc-framework/${SCRIPT}`, changed],
    { cwd: fixture.root, reject: false, timeout: NESTED_CALL_LIMIT, env: { VITEST_MAX_WORKERS: undefined } });
  return { code: result.exitCode, output: result.stdout + result.stderr };
}

it("runs only the test that reads the changed file", async () => {
  const result = await runReaders("expected\n", GUIDE);
  expect(result, result.output).toMatchObject({ code: 0 });
  expect(result.output).toContain("1 passed");
}, nestedRunLimit(timeLimit("interim60s")));

it("fails when the test that reads the changed file fails", async () => {
  const result = await runReaders("changed\n", GUIDE);
  expect(result, result.output).toMatchObject({ code: 1 });
  expect(result.output).toContain("reads the guide");
}, nestedRunLimit(timeLimit("interim60s")));

it("passes, and says so, when no test names the changed file", async () => {
  const result = await runReaders("changed\n", "packages/arc-framework/arc/reference/OTHER.md");
  expect(result, result.output).toMatchObject({ code: 0 });
  expect(result.output).toContain("No unit test that reads files names a changed file.");
}, nestedRunLimit(timeLimit("interim60s")));

it("declares the check as increment feedback over every file but the tests' TypeScript and ARC's records", async () => {
  const declared = CheckDeclarationSchema.parse(load(await readFile(resolve(import.meta.dirname, "../../../../.arc/system/arc-checks.yml"), "utf8")));
  const check = declared.checks["test:changed:readers"];
  expect(check).toMatchObject({ mode: "files", increment: true, pass_paths: true, root: "." });
  expect(check?.command.at(-1)).toBe(`packages/arc-framework/${SCRIPT}`);
  // an empty selection is an ordinary result here, so it declares no status for missing evidence
  expect(check?.no_evidence_exit).toBeUndefined();
  const matched = await matchTreeInputs({ git: gitExec, gitInput: gitExecInput }, resolve(import.meta.dirname, "../../../.."), "HEAD", check?.inputs ?? []);
  if (matched.status !== "known") throw new Error("Unable to match the check's inputs");
  const paths = matched.paths.map(({ path }) => path);
  expect(paths).toEqual(expect.arrayContaining(["packages/arc-framework/src/cli.ts", "packages/arc-framework/README.md",
    "packages/arc-framework/templates/user/WORKING-MEMORY.md", "packages/arc-framework/init-recipe.json", ".arc/system/rules/DEV-RULES.ARC.md",
    ".arc/system/arc-checks.yml", ".husky/pre-commit", ".github/workflows/ci.yml", "package.json"]));
  expect(paths.some((path) => /^packages\/arc-framework\/__tests__\/fixtures\/.*\.json$/u.test(path))).toBe(true);
  expect(paths.filter((path) => /^packages\/arc-framework\/__tests__\/.*\.ts$|^\.arc\/(?:active|backlog|completed|user)\//u.test(path))).toEqual([]);
});
