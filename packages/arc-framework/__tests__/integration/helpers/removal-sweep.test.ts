/** the file-closing sweep, as the setup file installs it in a native Vitest run */
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { nestedRunLimit } from "../../helpers/call-limit.js";
import { cleanupTempDir } from "../../helpers/integration.js";
import { makeTempRoot } from "../../helpers/temp-repo.js";
import { runVitestControllerFixture } from "../../helpers/vitest-controller-fixture.js";
import { timeLimit } from "../../helpers/time-limit.js";

it("removes a directory the file's own teardown left held, with the working directory still inside it", async () => {
  const scratch = await makeTempRoot("arc-removal-sweep-");
  try {
    const packageRoot = resolve(import.meta.dirname, "../../..");
    const held = join(scratch, "held");
    await mkdir(join(held, "nested"), { recursive: true });
    const config = join(scratch, "vitest.config.mjs");
    await writeFile(config, `export default ${JSON.stringify({ root: packageRoot, test: {
      include: ["__tests__/integration/helpers/removal-sweep.fixture.ts"], setupFiles: ["__tests__/helpers/removal-sweep.ts"],
    } })}`);

    const result = await runVitestControllerFixture(packageRoot,
      ["run", "--config", config, "--configLoader", "native", "--reporter", "default"], { ARC_TEST_HELD_DIRECTORY: held }, "native");

    expect(result.code, result.stdout + result.stderr).toBe(0);
    expect(await readdir(scratch)).toEqual(["vitest.config.mjs"]);
  } finally {
    await cleanupTempDir(scratch);
  }
}, nestedRunLimit(timeLimit("interim60s")));
