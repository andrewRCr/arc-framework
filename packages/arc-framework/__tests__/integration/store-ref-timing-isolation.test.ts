/** The store check's invocation keeps operation measurements and contention workloads outside parallel test execution. */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { expect, it } from "vitest";
import { createVitest } from "vitest/node";
import { copyLiveDependencies } from "../helpers/copy-live-dependencies.js";
import { makeVitestControllerFixture, runVitestControllerFixture } from "../helpers/vitest-controller-fixture.js";
import { nestedRunLimit } from "../helpers/call-limit.js";
import { timeLimit } from "../helpers/time-limit.js";
import { localVitestTierArguments } from "../../src/lib/local-vitest-runner.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

const isolatedSuites = ["store-ref-timing", "store-ref-projection-timing", "store-ref-bursts", "store-ref-projection-bursts-default",
  "store-ref-projection-bursts-separate"];
const selectedSuites = ["store-ref-parallel-a", "store-ref-parallel-b", ...isolatedSuites];

it("loads only the timeout metadata setup in the measurement projects", async () => {
  const packageRoot = resolve(import.meta.dirname, "../..");
  const projects = ["integration-timing", "integration-bursts"];
  const controller = await createVitest("test", {
    config: join(packageRoot, "vitest.config.ts"), project: projects, watch: false,
  });
  try {
    const setupFile = join("__tests__", "helpers", "test-timeout-metadata.ts");
    for (const name of projects) {
      const project = controller.projects.find(project => project.name === name);
      const setupFiles = project?.config.setupFiles.map(file => relative(packageRoot, file));
      expect.soft(setupFiles, name).toEqual([setupFile]);
    }
  } finally {
    await controller.close();
  }
});

it("runs timing and bursts once without overlap while ordinary store suites still overlap", async () => {
  const fixture = await makeVitestControllerFixture();
  try {
    await rm(join(fixture.packageRoot, "vitest.config.mjs"));
    await copyLiveDependencies(resolve(import.meta.dirname, "../.."), fixture.packageRoot, [
      "vitest.config.ts",
      "__tests__/helpers/test-timeout-metadata.ts",
    ]);
    const directory = join(fixture.packageRoot, "__tests__/integration");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "global-setup.ts"), "export function setup() {}\n");
    // the synthetic suites need no index write guard or fixture removal
    for (const name of ["store/projection/index-schema-guard.ts", "removal-sweep.ts"]) {
      const setupFile = join(fixture.packageRoot, "__tests__/helpers", name);
      await mkdir(dirname(setupFile), { recursive: true });
      await writeFile(setupFile, "export {};\n");
    }
    for (const name of selectedSuites) {
      const isolated = isolatedSuites.includes(name);
      await writeFile(join(directory, `${name}.test.ts`), `
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
import { it } from "vitest";
it(${JSON.stringify(name)}, async () => {
  const events = ${JSON.stringify(fixture.events)};
  appendFileSync(events, ${JSON.stringify(`${name}:start\n`)});
  writeFileSync(events + ${JSON.stringify(`.${name}`)}, "ready");
  ${isolated ? "await setTimeout(1_000);" : `
  const deadline = Date.now() + ${timeLimit("interim5s")};
  while (!existsSync(events + ".store-ref-parallel-a") || !existsSync(events + ".store-ref-parallel-b")) {
    if (Date.now() >= deadline) throw new Error("Ordinary files no longer execute concurrently");
    await setTimeout(10);
  }
  await setTimeout(100);`}
  appendFileSync(events, ${JSON.stringify(`${name}:end\n`)});
});
`);
    }
    await writeFile(fixture.events, "");
    const result = await runVitestControllerFixture(fixture.packageRoot,
      ["run", ...localVitestTierArguments("store"), "--maxWorkers", "3"],
      { CI: "1", FORCE_COLOR: "", ARC_TEST_DURATION_FILE: "" }, "native");
    expect(result.code, result.stdout + result.stderr).toBe(0);
    const events = (await readFile(fixture.events, "utf8")).trim().split("\n");
    for (const name of selectedSuites) {
      expect(events.filter(event => event === `${name}:start`)).toHaveLength(1);
      expect(events.filter(event => event === `${name}:end`)).toHaveLength(1);
      const start = events.indexOf(`${name}:start`);
      const end = events.indexOf(`${name}:end`);
      expect(end).toBeGreaterThan(start);
      for (const other of isolatedSuites.filter(other => other !== name)) {
        const otherStart = events.indexOf(`${other}:start`);
        const otherEnd = events.indexOf(`${other}:end`);
        expect(otherEnd < start || otherStart > end, events.join("\n")).toBe(true);
      }
    }
  } finally { await removeGitBackedDir(fixture.root); }
}, nestedRunLimit(timeLimit("interim30s")));
