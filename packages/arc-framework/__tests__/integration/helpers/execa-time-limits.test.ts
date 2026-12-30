import { join } from "node:path";

import type { Options } from "execa";
import { beforeEach, expect, it, vi } from "vitest";

import { commitThroughManager } from "../../fixtures/checks/hook-manager.js";
import { runCiProducer } from "../../helpers/ci-build-fixture.js";
import { runFocusedDiscoveryFixture, runFocusedTestFixture } from "../../helpers/focused-vitest-fixture.js";
import { runNativeTestCostFixture } from "../../helpers/test-cost-native-fixture.js";
import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";
import { timeLimit, unscaledTimeLimit } from "../../helpers/time-limit.js";

const launch = vi.hoisted(() => vi.fn<(_file: string, _args: readonly string[], options: Options) => unknown>());
vi.mock("execa", async (importOriginal) => ({
  ...await importOriginal<typeof import("execa")>(),
  execa: launch,
}));
vi.mock(import("../../helpers/call-limit.js"), async (importOriginal) => {
  const { unscaledTimeLimit } = await import("../../helpers/time-limit.js");
  // eslint-disable-next-line arc/time-limit-class -- the cases check each fixture's expiry at this limit and a held exit's return before it
  const limit = unscaledTimeLimit(2_000);
  return { ...await importOriginal(), NESTED_CALL_LIMIT: limit, CI_PRODUCER_CALL_LIMIT: limit };
});
const { execa } = await vi.importActual<typeof import("execa")>("execa");

const root = join(import.meta.dirname, "../../../../..");
const packageRoot = join(root, "packages/arc-framework");
const measurement = { root, packageRoot, events: "", output: "" };
const sites = [
  ["focused discovery", () => runFocusedDiscoveryFixture(packageRoot, [])],
  ["focused npm command", () => runFocusedTestFixture(root, [])],
  ["CI producer", () => runCiProducer(root)],
  ["test-cost fixture", () => runNativeTestCostFixture(measurement, "unit")],
  ["hook commit", () => commitThroughManager(root, undefined, {}, [], {
    // eslint-disable-next-line arc/time-limit-class -- the cases check the commit's expiry at this limit and its return before it
    timeoutMs: unscaledTimeLimit(2_000),
  })],
] as const;

const launchProgram = (program: string) => {
  launch.mockImplementation((_file, _args, options) => execa(process.execPath, ["-e", program], {
    ...options, env: { ...options.env, FORCE_COLOR: undefined },
  }));
};
beforeEach(() => vi.resetAllMocks());

it.each(sites)("%s rejects with the named process time limit", async (_name, run) => {
  launchProgram('process.stderr.write("fixture diagnostic"); setInterval(() => {}, 1000)');
  const result = run();
  await expect(result).rejects.toThrow(TestTimeLimitError);
  await expect(result).rejects.toMatchObject({ stderr: "fixture diagnostic" });
}, timeLimit("derived12975ms"));

// detached, or Windows ends the holder with its parent and the output closes at once
const holdOutput = `
  require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 6000)"],
    { stdio: ["ignore", "inherit", "inherit"], detached: true }).unref();
`;
for (const held of [false, true]) {
  it.each(sites)(`%s preserves a nonzero exit (output held open: ${held})`, async (name, run) => {
    launchProgram(`${held ? holdOutput : ""} process.stdout.write("out"); process.stderr.write("err"); process.exitCode = 7;`);
    const started = performance.now();
    const expected = name === "hook commit" ? { exitCode: 7, output: "outerr" }
      : { [name === "test-cost fixture" ? "exitCode" : "code"]: 7, stdout: "out", stderr: "err" };
    await expect(run()).resolves.toEqual(expected);
    expect(performance.now() - started).toBeLessThan(4_000);
  }, timeLimit("derived12975ms"));
}

it.each(sites)("%s preserves a launch failure", async (name, run) => {
  // a missing directory, since Windows runs a program it cannot find through cmd.exe, which exits 1
  launch.mockImplementation((_file, _args, options) => execa(process.execPath, ["-e", ""],
    { ...options, cwd: join(root, "missing-fixture-directory") }));
  const result = run();
  if (name === "hook commit") {
    await expect(result).rejects.toMatchObject({ code: "ENOENT", timedOut: false });
  } else {
    await expect(result).resolves.toMatchObject({ [name === "test-cost fixture" ? "exitCode" : "code"]: 1 });
  }
});
