import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";
import { runVitestControllerFixture } from "../../helpers/vitest-controller-fixture.js";

vi.mock(import("../../helpers/call-limit.js"), async (importOriginal) => {
  const { unscaledTimeLimit } = await import("../../helpers/time-limit.js");
  // eslint-disable-next-line arc/time-limit-class -- the cases check the controller's expiry at this limit and a held exit's return before it
  return { ...await importOriginal(), NESTED_CALL_LIMIT: unscaledTimeLimit(2_000) };
});

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "arc-controller-limit-"));
  await symlink(join(import.meta.dirname, "../../../../../node_modules"), join(root, "node_modules"), "junction");
  await mkdir(join(root, "src/scripts"), { recursive: true });
  await writeFile(join(root, "src/scripts/run-local-test-tier.ts"), `
    const mode = process.argv[2];
    if (mode === "hang") setInterval(() => {}, 1000);
    else {
      if (mode === "held") {
        // detached, or Windows ends the holder with this program and its output closes at once, and outside the
        // fixture root, which Windows cannot remove while the holder runs in it
        require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 6000)"],
          { stdio: ["ignore", "inherit", "inherit"], detached: true, cwd: require("node:os").tmpdir() }).unref();
      }
      process.stdout.write("partial stdout");
      process.stderr.write("partial stderr");
      process.exitCode = 7;
    }
  `);
});
afterAll(async () => { await rm(root, { recursive: true, force: true }); });

it("rejects with the named error when the controller reaches its limit", async () => {
  const result = runVitestControllerFixture(root, ["hang"], { FORCE_COLOR: undefined });
  await expect(result).rejects.toThrow(TestTimeLimitError);
  await expect(result).rejects.toThrow(/Command failed: .*run-local-test-tier\.ts hang/u);
});

it.each(["exit", "held"])("returns the controller's exit code and output (%s)", async (mode) => {
  const started = performance.now();
  await expect(runVitestControllerFixture(root, [mode], { FORCE_COLOR: undefined })).resolves.toEqual({
    code: 7, stdout: "partial stdout", stderr: "partial stderr",
  });
  expect(performance.now() - started).toBeLessThan(4_000);
});
