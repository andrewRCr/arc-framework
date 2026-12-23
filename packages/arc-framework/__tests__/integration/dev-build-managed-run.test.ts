/** A managed controller pins CLI children, while a tokenless re-run child still qualifies source and refuses. */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { TEST_CONTROLLER_TOKEN_ENV } from "../../src/lib/build-ownership.js";
import { DEV_BUILD_RERUN_ENV } from "../../src/lib/dev-check.js";
import { makeVitestRuntimeFixture } from "../helpers/vitest-runtime-fixture.js";
import { runVitestControllerFixture } from "../helpers/vitest-controller-fixture.js";
import { nestedRunLimit } from "../helpers/call-limit.js";
import { timeLimit } from "../helpers/time-limit.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

it("pins inherited CLI children, and a tokenless re-run child refuses source drift", async () => {
  const fixture = await makeVitestRuntimeFixture();
  try {
    await writeFile(join(fixture.packageRoot, "src/cli.ts"), `
import { createDevBuildGuardDeps, runDevBuildGuard } from "./lib/dev-check.js";
import { fileURLToPath } from "node:url";
await runDevBuildGuard({ commandPath: "arc marker" }, createDevBuildGuardDeps(fileURLToPath(import.meta.url)));
process.stdout.write("new-native-runtime\\n");
`);
    await writeFile(join(fixture.packageRoot, "tests/integration-runtime.test.mjs"), `
import { it, expect } from "vitest";
import { appendFileSync, writeFileSync } from "node:fs";
import { execFileWithTimeLimit } from ${JSON.stringify(import.meta.resolve("../helpers/exec-file-with-time-limit.ts"))};
import { TestTimeLimitError } from ${JSON.stringify(import.meta.resolve("../helpers/test-time-limit-error.ts"))};
import { join } from "node:path";
const packageRoot = join(import.meta.dirname, "..");
async function invoke(env) {
  try {
    const execution = execFileWithTimeLimit(process.execPath, [join(packageRoot, "dist/cli.js")],
      { cwd: packageRoot, env, timeout: ${timeLimit("interim10s")} });
    execution.child.stdin?.end();
    const { stdout } = await execution;
    return { code: 0, stdout, stderr: "" };
  } catch (error) {
    if (error instanceof TestTimeLimitError) throw error;
    return { code: error.code, stdout: error.stdout, stderr: error.stderr };
  }
}
it("uses the controller lease after source changes", async () => {
  appendFileSync(join(packageRoot, "src/cli.ts"), "\\nexport const sourceChanged = true;\\n");
  const inherited = await invoke(process.env);
  // A tokenless child inside the run would wait on the run's own lease to rebuild, so it takes the re-run's arm,
  // which still qualifies source and refuses.
  const ordinaryEnv = { ...process.env, ${JSON.stringify(DEV_BUILD_RERUN_ENV)}: "1" };
  Reflect.deleteProperty(ordinaryEnv, ${JSON.stringify(TEST_CONTROLLER_TOKEN_ENV)});
  const ordinary = await invoke(ordinaryEnv);
  writeFileSync(join(packageRoot, "child-outcomes.json"), JSON.stringify({ inherited, ordinary }));
  expect(inherited).toEqual({ code: 0, stdout: "new-native-runtime\\n", stderr: "" });
  expect(ordinary.code).toBe(1);
  expect(ordinary.stderr).toContain("arc dev build is stale");
  expect(ordinary.stderr).toContain(${JSON.stringify("run `npm run build:fast`, then retry.")});
});
`);
    const result = await runVitestControllerFixture(fixture.packageRoot, ["integration"],
      { CI: "true", ARC_E2E_SKIP_BUILD: undefined });
    expect(result.code, result.stdout + result.stderr).toBe(0);
    const outcomes: unknown = JSON.parse(await readFile(join(fixture.packageRoot, "child-outcomes.json"), "utf8"));
    expect(outcomes).toMatchObject({ inherited: { code: 0, stdout: "new-native-runtime\n", stderr: "" },
      ordinary: { code: 1, stderr: expect.stringContaining("arc dev build is stale") } });
  } finally { await removeGitBackedDir(fixture.root); }
}, nestedRunLimit(timeLimit("interim60s")));
