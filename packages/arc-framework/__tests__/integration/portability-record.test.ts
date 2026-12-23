import { execFileWithTimeLimit } from "../helpers/exec-file-with-time-limit.js";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { NESTED_CALL_LIMIT, nestedRunLimit } from "../helpers/call-limit.js";
import { makeVitestControllerFixture, runVitestControllerFixture } from "../helpers/vitest-controller-fixture.js";
import { parsePortabilityRecord, PORTABILITY_RECORD_FILE, PORTABILITY_RECORD_ENV } from "../../src/lib/portability-record.js";
import { decidePortability } from "../../src/lib/portability-check/rule.js";
import { readKnownFailures } from "../../src/lib/portability-known-failures.js";
import { shardRecord } from "../helpers/portability-record-fixture.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";
import { timeLimit } from "../helpers/time-limit.js";

type Fixture = Awaited<ReturnType<typeof makeVitestControllerFixture>>;

async function withFixture(check: (fixture: Fixture) => Promise<void>) {
  const fixture = await makeVitestControllerFixture();
  try { await check(fixture); }
  finally { await removeGitBackedDir(fixture.root); }
}

async function run(fixture: Fixture, args: string[] = [], env: NodeJS.ProcessEnv = {}) {
  return await runVitestControllerFixture(fixture.packageRoot, ["full", ...args], {
    CI: "1", FORCE_COLOR: undefined, NO_COLOR: "1", [PORTABILITY_RECORD_ENV]: join(fixture.root, PORTABILITY_RECORD_FILE),
    ...env,
  });
}

// a local run builds the CLI itself, which a CI job's skip-build setting would refuse
const localRun = { CI: "", ARC_TEST_ALLOW_CONCURRENCY: "", ARC_E2E_SKIP_BUILD: undefined };

async function readRecord(root: string) {
  const record = parsePortabilityRecord(JSON.parse(await readFile(join(root, PORTABILITY_RECORD_FILE), "utf8")));
  if (record === null) throw new Error("Invalid portability record");
  return record;
}

it("records nested names with spaces and the reported states", async () => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-names.test.mjs"), `
      import { describe, it } from "vitest";
      describe("outer", () => describe("inner", () => {
        it("leaf", () => {});
        it.skip("later", () => {});
      }));
    `);
    const result = await run(fixture, ["--shard=1/1"]);
    expect(result.code, result.stdout + result.stderr).toBe(0);
    expect(await readRecord(fixture.root)).toEqual({
      schemaVersion: 1, platform: process.platform, shard: { index: 1, count: 1 }, runErrors: [],
      tasks: expect.arrayContaining([
        expect.objectContaining({ kind: "file", file: "tests/unit-names.test.mjs", name: "", state: "passed", errors: [] }),
        expect.objectContaining({ kind: "suite", name: "outer inner", state: "passed", errors: [] }),
        expect.objectContaining({ kind: "test", name: "outer inner leaf", state: "passed", errors: [] }),
        expect.objectContaining({ kind: "test", name: "outer inner later", state: "skipped", errors: [] }),
      ]),
    });
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("links same-named tests to their actual suite or file", async () => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-parents.test.mjs"), `
      import { describe, it } from "vitest";
      it("a b", () => {});
      describe("a", () => it("b", () => {}));
    `);
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(0);
    const record = await readRecord(fixture.root);
    const file = record.tasks.find(({ kind }) => kind === "file");
    const suite = record.tasks.find(({ kind }) => kind === "suite");
    expect(record.shard).toBeNull();
    expect(file).toMatchObject({ parentId: null });
    expect(suite).toMatchObject({ parentId: file?.id });
    const tests = record.tasks.filter(({ kind }) => kind === "test");
    expect(tests).toHaveLength(2);
    expect(new Set(tests.map(({ id }) => id)).size).toBe(2);
    expect(tests).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "a b", parentId: file?.id }),
      expect.objectContaining({ name: "a b", parentId: suite?.id }),
    ]));
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("keeps test errors in order with their causes and describe hook errors on their suite", async () => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-hooks.test.mjs"), `
      import { afterEach, beforeAll, describe, it } from "vitest";
      describe("case errors", () => {
        afterEach(() => { throw new Error("cleanup after body"); });
        it("leaf", () => {
          throw new TypeError("outer message", { cause: new RangeError("middle", { cause: new Error("inner") }) });
        });
      });
      describe("hook errors", () => {
        beforeAll(() => { throw new Error("describe setup failed"); });
        it("blocked", () => {});
      });
    `);
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    const record = await readRecord(fixture.root);
    expect(record.runErrors).toEqual([]);
    expect(record.tasks).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "file", state: "failed", errors: [] }),
      expect.objectContaining({ kind: "suite", name: "case errors", state: "failed", errors: [] }),
      expect.objectContaining({ kind: "suite", name: "hook errors", state: "failed",
        errors: [{ name: "Error", message: "describe setup failed", causes: [] }] }),
      expect.objectContaining({ kind: "test", name: "case errors leaf", state: "failed", errors: [
        { name: "TypeError", message: "outer message", causes: [
          { name: "RangeError", message: "middle" }, { name: "Error", message: "inner" },
        ] },
        { name: "Error", message: "cleanup after body", causes: [] },
      ] }),
    ]));
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("records each removal an aggregated teardown failure holds, so text naming one root leaves the other red", async () => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-teardown.test.mjs"), `
      import { afterEach, it } from "vitest";
      afterEach(() => {
        throw new AggregateError([
          new Error("Failed to remove '/tmp/arc-first-root' after 10 attempts (last error: EBUSY)."),
          new Error("Failed to remove '/tmp/arc-prepared-copy-1' after 10 attempts (last error: EBUSY)."),
        ], "2 removals failed");
      });
      it("leaf", () => {});
    `);
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    const record = await readRecord(fixture.root);
    const task = record.tasks.find(candidate => candidate.kind === "test");
    expect(task?.errors.map(({ message }) => message)).toEqual([
      "Failed to remove '/tmp/arc-first-root' after 10 attempts (last error: EBUSY).",
      "Failed to remove '/tmp/arc-prepared-copy-1' after 10 attempts (last error: EBUSY).",
    ]);

    const windows = shardRecord("Windows", 1, 1, { tasks: record.tasks });
    const list = readKnownFailures(JSON.stringify({ entries: [{ platform: "windows", file: task?.file, kind: "test",
      name: task?.name, cause: "per-file", text: "arc-first-root" }] }));
    if (!list.ok) throw new Error(list.problems.join("\n"));
    const coverage = { recorded: 1, counts: [1] };
    const decision = decidePortability({
      id: "1", head: "a".repeat(40), checkoutHead: "a".repeat(40), latestAttempt: 1,
      records: { Windows: new Map([[1, new Map([[1, windows]])]]), macOS: new Map([[1, new Map([[1, shardRecord("macOS")]])]]) },
      lastAttempts: { Windows: new Map([[1, 1]]), macOS: new Map([[1, 1]]) },
      coverage: { Windows: coverage, macOS: coverage }, problems: [], knownFailures: list.entries,
    });
    expect(decision.redItems).toMatchObject([{ error: { message: expect.stringContaining("arc-prepared-copy-1") } }]);
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("keeps file-level afterAll on the file and file-level afterEach on the test", async () => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-file-hooks.test.mjs"), `
      import { afterAll, afterEach, it } from "vitest";
      afterAll(() => { throw new Error("file cleanup failed"); });
      afterEach(() => { throw new Error("case cleanup failed"); });
      it("leaf", () => {});
    `);
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    const record = await readRecord(fixture.root);
    expect(record.runErrors).toEqual([]);
    expect(record.tasks).toMatchObject([
      { kind: "file", errors: [{ message: "file cleanup failed" }] },
      { kind: "test", errors: [{ message: "case cleanup failed" }] },
    ]);
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("keeps an import failure on its file", async () => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/dependency.mjs"), 'throw new Error("dependency refused to load");');
    await writeFile(join(fixture.packageRoot, "tests/unit-import.test.mjs"), 'import "./dependency.mjs";');
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    const record = await readRecord(fixture.root);
    expect(record.runErrors).toEqual([]);
    expect(record.tasks).toMatchObject([
      { kind: "file", state: "failed", errors: [{ name: "Error", message: "dependency refused to load", causes: [] }] },
    ]);
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("keeps an unhandled rejection outside the reported tasks", async () => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-rejection.test.mjs"), `
      import { it } from "vitest";
      import { setImmediate } from "node:timers/promises";
      it("passes", async () => {
        void Promise.reject(new TypeError("unhandled fixture rejection"));
        await setImmediate();
      });
    `);
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    expect(result.stdout + result.stderr).toContain("unhandled fixture rejection");
    const record = await readRecord(fixture.root);
    expect(record.tasks).toMatchObject([
      { kind: "file", errors: [] }, { kind: "test", state: "passed", errors: [] },
    ]);
    expect(record.runErrors).toEqual([
      { source: "unhandled", error: { name: "TypeError", message: "unhandled fixture rejection", causes: [] } },
    ]);
  });
}, nestedRunLimit(timeLimit("interim60s")));

it.each([
  { source: "completion", code: 'it.skip("skipped", () => {});', message: "No test cases completed" },
  { source: "launch-floor", code: `it("idle", ({ task }) => {
    task.meta.arcUnitLaunchAllowlisted = true;
    task.meta.arcUnitLaunchCount = 0;
  });`, message: "Unit launch allowlist idle" },
])("records the $source diagnostic and keeps it in the run output", async ({ source, code, message }) => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-diagnostic.test.mjs"), `import { it } from "vitest"; ${code}`);
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    expect(result.stdout + result.stderr).toContain(message);
    expect((await readRecord(fixture.root)).runErrors).toMatchObject([
      { source, error: { message: expect.stringContaining(message), causes: [] } },
    ]);
  });
}, nestedRunLimit(timeLimit("interim60s")));

it.each([
  { mode: "throw", hook: "()", message: "synchronous close failure" },
  { mode: "log", hook: "async ()", message: "logged close failure" },
])("records a close that can $mode after a passing run", async ({ hook, message }) => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-close.test.mjs"), 'import { it } from "vitest"; it("passes", () => {});');
    await writeFile(join(fixture.packageRoot, "tests/reporter.mjs"), `
      export default class {
        onInit(controller) {
          controller.onClose(${hook} => { throw new TypeError(${JSON.stringify(message)}, { cause: "close detail" }); });
        }
      }
    `);
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    expect(result.stdout + result.stderr).toContain(message);
    const record = await readRecord(fixture.root);
    expect(record.tasks).toMatchObject([{ kind: "file", state: "passed" }, { kind: "test", state: "passed" }]);
    expect(record.runErrors).toEqual([
      { source: "close", error: { name: "TypeError", message, causes: [{ name: "string", message: "close detail" }] } },
    ]);
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("records a failing exit status the run set with nothing else recorded, which turns the check red", async () => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-exit.test.mjs"), 'import { it } from "vitest"; it("passes", () => {});');
    await writeFile(join(fixture.packageRoot, "tests/reporter.mjs"), `
      export default class {
        onInit(controller) { controller.onClose(() => { process.exitCode = 7; }); }
      }
    `);
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(7);
    const record = await readRecord(fixture.root);
    expect(record.tasks).toMatchObject([{ kind: "file", state: "passed" }, { kind: "test", state: "passed" }]);
    expect(record.runErrors).toEqual([
      { source: "exit", error: { name: "Error", message: "The run exited 7 with no recorded failure", causes: [] } },
    ]);
    const windows = shardRecord("Windows", 1, 1, { tasks: record.tasks, runErrors: record.runErrors });
    const coverage = { recorded: 1, counts: [1] };
    const decision = decidePortability({
      id: "1", head: "a".repeat(40), checkoutHead: "a".repeat(40), latestAttempt: 1,
      records: { Windows: new Map([[1, new Map([[1, windows]])]]), macOS: new Map([[1, new Map([[1, shardRecord("macOS")]])]]) },
      lastAttempts: { Windows: new Map([[1, 1]]), macOS: new Map([[1, 1]]) },
      coverage: { Windows: coverage, macOS: coverage }, problems: [], knownFailures: [],
    });
    expect(decision.redItems).toMatchObject([{ error: { message: "The run exited 7 with no recorded failure" } }]);
  });
}, nestedRunLimit(timeLimit("interim60s")));

it.each([false, true])("preserves a thrown run with a close failure set to %s", async (alsoCloseFails) => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-throw.test.mjs"), 'import { it } from "vitest"; it("unused", () => {});');
    await writeFile(join(fixture.packageRoot, "tests/unit-setup.mjs"), `
      export function setup() {
        const error = new Error("setup refused execution", { cause: new TypeError("setup detail") });
        error.cause.cause = error;
        throw error;
      }
    `);
    if (alsoCloseFails) {
      await writeFile(join(fixture.packageRoot, "tests/reporter.mjs"), `
        export default class {
          onInit(controller) {
            controller.onClose(() => { throw new Error("close following setup failure"); });
          }
        }
      `);
    }
    const result = await run(fixture);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    expect(result.stderr).toContain("setup refused execution");
    const errors = [{ source: "thrown", error: { name: "Error", message: "setup refused execution",
      causes: [{ name: "TypeError", message: "setup detail" }] } }];
    if (alsoCloseFails) errors.push({ source: "close", error: { name: "Error", message: "close following setup failure",
      causes: [] } });
    expect((await readRecord(fixture.root)).runErrors).toEqual(errors);
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("writes discovery failures before there is a controller to execute", async () => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "vitest.config.mjs"), 'throw new Error("fixture config failed");');
    const result = await run(fixture, ["--shard=1/1"]);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    expect(result.stderr).toContain("fixture config failed");
    expect(await readRecord(fixture.root)).toEqual({
      schemaVersion: 1, platform: process.platform, shard: { index: 1, count: 1 }, tasks: [],
      runErrors: [{ source: "thrown", error: { name: "Error", message: "fixture config failed", causes: [] } }],
    });
  });
}, nestedRunLimit(timeLimit("interim60s")));

async function writeIntegrationCase(fixture: Fixture) {
  await writeFile(join(fixture.packageRoot, "tests/integration-release.test.mjs"),
    'import { it } from "vitest"; it("passes", () => {});');
}

it.each([false, true])("writes after lease release fails when test execution throws = %s", async (runThrows) => {
  await withFixture(async (fixture) => {
    await writeIntegrationCase(fixture);
    await execFileWithTimeLimit("git", ["init", fixture.root], { timeout: NESTED_CALL_LIMIT });
    if (runThrows) {
      await writeFile(join(fixture.packageRoot, "tests/integration-setup.mjs"),
        'export function setup() { throw new Error("integration setup failure"); }');
    }
    const artifactLock = join(fixture.packageRoot, ".arc-build.lock");
    const admissionLock = join(fixture.root, ".git", "arc", "test-suite", ".local-heavy-tests.lock");
    const damagedLocks = runThrows ? [artifactLock, admissionLock] : [artifactLock];
    await writeFile(join(fixture.packageRoot, "tests/reporter.mjs"), `
      import { existsSync, writeFileSync } from "node:fs";
      export default class {
        onInit(controller) {
          controller.onClose(() => {
            if (existsSync(${JSON.stringify(join(fixture.root, PORTABILITY_RECORD_FILE))})) {
              throw new Error("record was written before releasing the leases");
            }
            for (const path of ${JSON.stringify(damagedLocks)}) writeFileSync(path, "unreadable owner");
          });
        }
      }
    `);
    const result = await run(fixture, [], localRun);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    expect(result.stderr).toContain(runThrows ? admissionLock : artifactLock);
    const record = await readRecord(fixture.root);
    if (runThrows) {
      expect(record.runErrors).toMatchObject([
        { source: "thrown", error: { message: "integration setup failure" } },
        { source: "thrown", error: { message: expect.stringContaining(`Unable to confirm release of lock ${artifactLock}`) } },
        { source: "thrown", error: { message: expect.stringContaining(`Unable to confirm release of lock ${admissionLock}`) } },
      ]);
    } else {
      expect(record.tasks).toMatchObject([{ kind: "file", state: "passed" }, { kind: "test", state: "passed" }]);
      expect(record.runErrors).toMatchObject([
        { source: "thrown", error: { message: expect.stringContaining(`Unable to confirm release of lock ${artifactLock}`) } },
      ]);
    }
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("records admission failure and still closes the controller", async () => {
  await withFixture(async (fixture) => {
    await writeIntegrationCase(fixture);
    const result = await run(fixture, [], { ...localRun, LC_ALL: "C" });
    expect(result.code, result.stdout + result.stderr).toBe(1);
    expect(result.stderr).toContain("not a git repository");
    expect(await readFile(fixture.events, "utf8")).toContain("closed");
    expect(await readRecord(fixture.root)).toMatchObject({ tasks: [], runErrors: [
      { source: "thrown", error: { message: expect.stringContaining("not a git repository") } },
    ] });
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("withholds the destination from discovery, workers and their nested runs", async () => {
  await withFixture(async (fixture) => {
    const config = join(fixture.packageRoot, "vitest.config.mjs");
    await writeFile(config, (await readFile(config, "utf8")) + `
      appendFileSync(events, "record environment: " + String(process.env[${JSON.stringify(PORTABILITY_RECORD_ENV)}]) + "\\n");
    `);
    const recordPath = join(fixture.root, PORTABILITY_RECORD_FILE);
    await writeFile(join(fixture.packageRoot, "tests/unit-nested.test.mjs"),
      'import { it } from "vitest"; it("passes in the nested runner", () => {});');
    await writeFile(join(fixture.packageRoot, "tests/unit-parent.test.mjs"), `
      import { execFileWithTimeLimit } from ${JSON.stringify(import.meta.resolve("../helpers/exec-file-with-time-limit.ts"))};
      import { existsSync } from "node:fs";
      import { expect, it } from "vitest";
      it("executes a nested runner", async () => {
        const execution = execFileWithTimeLimit(process.execPath,
          ["--import", "tsx", "src/scripts/run-local-test-tier.ts", "full", "unit-nested.test.mjs"],
          { cwd: ${JSON.stringify(fixture.packageRoot)}, timeout: ${NESTED_CALL_LIMIT} });
        execution.child.stdin?.end();
        await execution;
        expect(existsSync(${JSON.stringify(recordPath)})).toBe(false);
        expect(process.env[${JSON.stringify(PORTABILITY_RECORD_ENV)}]).toBeUndefined();
      }, ${NESTED_CALL_LIMIT});
    `);
    const result = await run(fixture, ["unit-parent.test.mjs"]);
    expect(result.code, result.stdout + result.stderr).toBe(0);
    expect((await readFile(fixture.events, "utf8")).match(/record environment: undefined/gu)).toHaveLength(2);
    expect((await readRecord(fixture.root)).tasks.map(({ name }) => name)).toEqual(["", "executes a nested runner"]);
  });
}, nestedRunLimit(timeLimit("interim60s")));

it("keeps the requested shard when CLI parsing fails", async () => {
  await withFixture(async (fixture) => {
    const result = await run(fixture, ["--shard=2/3", "--pool=forks", "--pool=threads"]);
    expect(result.code, result.stdout + result.stderr).toBe(1);
    expect(result.stderr).toContain("Expected a single value");
    expect(await readRecord(fixture.root)).toMatchObject({ shard: { index: 2, count: 3 }, tasks: [],
      runErrors: [{ source: "thrown", error: { message: expect.stringContaining("Expected a single value") } }] });
  });
}, nestedRunLimit(timeLimit("interim60s")));

it.each([0, 7, "throw"] as const)("reports a write failure while preserving run outcome %s", async (priorOutcome) => {
  await withFixture(async (fixture) => {
    await writeFile(join(fixture.packageRoot, "tests/unit-write.test.mjs"),
      'import { it } from "vitest"; it("passes", () => {});');
    if (priorOutcome === "throw") {
      await writeFile(join(fixture.packageRoot, "tests/unit-setup.mjs"),
        'export function setup() { throw new Error("original setup error"); }');
    } else if (priorOutcome !== 0) {
      await writeFile(join(fixture.packageRoot, "tests/reporter.mjs"), `
        export default class {
          onInit(controller) { controller.onClose(() => { process.exitCode = ${priorOutcome}; }); }
        }
      `);
    }
    const result = await run(fixture, [], { [PORTABILITY_RECORD_ENV]: fixture.root });
    expect(result.stderr).toContain("Unable to write the portability record");
    if (priorOutcome === "throw") expect(result.stderr).toContain("original setup error");
    expect(result.code).toBe(priorOutcome === 7 ? priorOutcome : 1);
  });
}, nestedRunLimit(timeLimit("interim60s")));
