/** The portability npm route executes build, runner, and repository environment coverage. */
import { execaWithTimeLimit } from "../helpers/execa-with-time-limit.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { makeVitestControllerFixture } from "../helpers/vitest-controller-fixture.js";
import { timeLimit } from "../helpers/time-limit.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

it("executes the required build, runner, and repository environment suites", async () => {
  const fixture = await makeVitestControllerFixture();
  const required = ["unit/paths.test.ts", "check-runner-home.e2e.test.ts", "fs.test.ts", "build-context.test.ts", "build-cancellation.test.ts", "build-generation-lifetime.test.ts",
    "build-coordinator.test.ts", "build-publication.test.ts",
    "build-inventory.test.ts", "build-ownership.test.ts", "ci-build-transfer.test.ts", "ci-build-recovery.test.ts",
    "lib/checks/runner/planning-spelling.test.ts", "lib/checks/runner/source-platform-paths.test.ts",
    "lib/checks/runner/source-cwd.test.ts", "lib/checks/runner/session-outcomes.test.ts",
    "lib/checks/runner/contract-operations.test.ts", "lib/checks/result.test.ts",
    "check-runner-session.test.ts", "check-runner-conformance-wire.test.ts", "check-runner-conformance-groups.test.ts",
    "check-runner-execution-run.test.ts", "check-runner-platform-status.test.ts", "check-runner-platform-spelling.test.ts",
    "check-runner-platform.e2e.test.ts", "check-symlink-cwd.test.ts",
    "lib/checks/batching.test.ts", "lib/checks/forecast.test.ts",
    "lib/checks/key.test.ts", "handlers/check/run-output.test.ts", "handlers/check/run-output-json.test.ts",
    "check-runner-shards.e2e.test.ts", "check-runner-shard-loss.e2e.test.ts", "check-runner-shard-inputs.test.ts",
    "heavy-first-sequencer.test.ts", "duration-artifacts.test.ts",
    "duration-layout-workflow.test.ts", "vitest-discovery.test.ts", "vitest-completion.test.ts",
    "vitest-mixed-shard.test.ts", "vitest-native-writers.test.ts", "vitest-native-closing.test.ts",
    "vitest-runtime-ownership.test.ts", "vitest-shard-observation.test.ts",
    "vitest-shard-captured-inputs.test.ts", "vitest-shard-qualification.test.ts",
    "check-process.test.ts", "check-execution.e2e.test.ts",
    "unit/lib/checks/environment-inputs.test.ts", "unit/git/repository-environment.test.ts",
    "unit/lib/ci-check-runner.test.ts", "integration/ci-check-runner.test.ts"];
  try {
    const config = join(fixture.packageRoot, "vitest.config.mjs");
    await writeFile(config, (await readFile(config, "utf8")).replace('["tests/unit*.test.mjs"]', '["tests/**/*.test.ts"]'));
    // Similarly named suites outside the portability surface must stay unselected.
    for (const file of [...required, "unit/build-publication-paths.test.ts", "lib/store/lifecycle-paths.test.ts"]) {
      await mkdir(dirname(join(fixture.packageRoot, "tests", file)), { recursive: true });
      await writeFile(join(fixture.packageRoot, "tests", file), `
import { it } from "vitest";
import { appendFileSync } from "node:fs";
it("executes the selected portability suite", () => appendFileSync(${JSON.stringify(fixture.events)}, ${JSON.stringify("suite:" + file + "\n")}));
`);
    }
    const result = await execaWithTimeLimit("npm", ["run", "-s", "test:portability"], {
      // An enclosing check's base names a commit the fixture lacks; a run given none takes every store suite.
      cwd: fixture.root, env: { CI: "1", ARC_E2E_SKIP_BUILD: "1", ARC_CHECK_BASE: undefined, ARC_CHECK_TREE: undefined },
      reject: false, timeout: timeLimit("derived43790ms"),
    });
    expect(result.exitCode, result.stderr).toBe(0);
    const selected = (await readFile(fixture.events, "utf8")).split("\n")
      .filter((line) => line.startsWith("suite:")).map((line) => line.slice("suite:".length)).sort();
    expect(selected).toEqual([...required].sort());
    await expect(readFile(join(fixture.packageRoot, ".config-loads"))).rejects.toMatchObject({ code: "ENOENT" });
  } finally { await removeGitBackedDir(fixture.root); }
}, timeLimit("derived65685ms"));
