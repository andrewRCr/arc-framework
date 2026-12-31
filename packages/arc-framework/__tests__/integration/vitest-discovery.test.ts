/** Native discovery precedes admission and retains the controller closing boundary. */
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { execaWithTimeLimit } from "../helpers/execa-with-time-limit.js";
import { makeVitestControllerFixture, runVitestControllerFixture } from "../helpers/vitest-controller-fixture.js";
import { timeLimit } from "../helpers/time-limit.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

it("rejects empty discovery before attempting Git-backed admission and closes the controller", async () => {
  const fixture = await makeVitestControllerFixture();
  try {
    const result = await runVitestControllerFixture(fixture.packageRoot, ["full", "absent.test.mjs"],
      { CI: "", ARC_TEST_ALLOW_CONCURRENCY: "" });
    expect(result.stderr).toContain("No configured test specifications match the selection");
    expect(result.stderr).not.toContain("not a git repository");
    expect(result.code).toBe(1);
    expect(await readFile(fixture.events, "utf8")).toContain("closed");
  } finally { await removeGitBackedDir(fixture.root); }
}, timeLimit("derived98527ms"));

it("preserves native parsing errors before setup instead of explaining them as empty selection", async () => {
  const fixture = await makeVitestControllerFixture(true);
  try {
    await writeFile(join(fixture.packageRoot, "tests/unit-broken.test.mjs"),
      'import { it } from "vitest"; it("broken", () => { ;');
    const result = await runVitestControllerFixture(fixture.packageRoot, ["full"]);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("unit-broken.test.mjs");
    expect(result.stderr).not.toContain("No configured test specifications");
    const events = await readFile(fixture.events, "utf8");
    expect(events).not.toContain("unit-setup");
    expect(events).toContain("closed");
  } finally { await removeGitBackedDir(fixture.root); }
}, timeLimit("derived98527ms"));

it("refines mixed native discovery with cross-file only before Git-backed heavy admission", async () => {
  const fixture = await makeVitestControllerFixture(true);
  try {
    await writeFile(join(fixture.packageRoot, "tests/unit-selected.test.mjs"), `
import { it } from "vitest";
import { appendFileSync } from "node:fs";
it.only("chosen unit", () => appendFileSync(${JSON.stringify(fixture.events)}, "unit-worker\\n"));
`);
    await writeFile(join(fixture.packageRoot, "tests/integration-excluded.test.mjs"), `
import { it } from "vitest";
import { appendFileSync } from "node:fs";
appendFileSync(${JSON.stringify(fixture.events)}, "integration-module\\n");
it("excluded integration", () => appendFileSync(${JSON.stringify(fixture.events)}, "integration-worker\\n"));
`);
    const result = await runVitestControllerFixture(fixture.packageRoot, ["full", "--allowOnly"],
      { CI: "", ARC_TEST_ALLOW_CONCURRENCY: "" });
    expect(result.code, result.stderr).toBe(0);
    const events = await readFile(fixture.events, "utf8");
    expect(events).toContain("unit-worker");
    expect(events).not.toContain("integration-");
    expect(events).toContain("closed");
    await writeFile(fixture.events, "");
    const native = await runVitestControllerFixture(fixture.packageRoot, ["run", "--allowOnly"], { CI: "" }, "native");
    expect(native.code, native.stderr).toBe(0);
    const nativeEvents = await readFile(fixture.events, "utf8");
    expect(nativeEvents).toContain("unit-worker");
    expect(nativeEvents).not.toContain("integration-");
  } finally { await removeGitBackedDir(fixture.root); }
}, timeLimit("derived98527ms"));

it("keeps mixed discovery heavy when native pre-parsing is disabled", async () => {
  const fixture = await makeVitestControllerFixture(false);
  try {
    await writeFile(join(fixture.packageRoot, "tests/unit-selected.test.mjs"),
      'import { it } from "vitest"; it.only("chosen unit", () => {});');
    await writeFile(join(fixture.packageRoot, "tests/integration-excluded.test.mjs"),
      'import { it } from "vitest"; it("integration", () => {});');
    const result = await runVitestControllerFixture(fixture.packageRoot, ["full"],
      { CI: "", ARC_TEST_ALLOW_CONCURRENCY: "" });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("not a git repository");
    const events = await readFile(fixture.events, "utf8");
    expect(events).not.toContain("integration-setup");
    expect(events).toContain("closed");
  } finally { await removeGitBackedDir(fixture.root); }
}, timeLimit("derived98527ms"));

it("leaves out of a run only what that run excludes, whatever ran before it in the process", async () => {
  const script = `
import { basename } from "node:path";
import { parseCLI } from "vitest/node";
import { localVitestTierArguments, localVitestTierRunArguments } from "./src/lib/local-vitest-runner.ts";
import { closeVitestController } from "./src/lib/vitest-closing.ts";
import { discoverVitestSelection } from "./src/lib/vitest-discovery.ts";
const whole = localVitestTierArguments("e2e");
const found = [];
for (const selectors of [whole, await localVitestTierRunArguments(process.cwd(), "e2e", {}), whole]) {
  const { filter, options } = parseCLI(["vitest", "run", ...selectors]);
  const { controller, specifications } = await discoverVitestSelection(filter, options);
  found.push(specifications.filter(({ moduleId }) => basename(moduleId).startsWith("landing-review-")).length);
  await closeVitestController(controller);
}
console.log("FOUND:" + JSON.stringify(found));
`;
  const result = await execaWithTimeLimit(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script],
    { cwd: resolve(import.meta.dirname, "../.."), reject: false, timeout: timeLimit("derived65685ms") });
  expect(result.exitCode, result.stderr).toBe(0);
  const [first, excluded, last] = JSON.parse(/^FOUND:(.*)$/mu.exec(result.stdout)?.[1] ?? "[]") as number[];
  expect(first).toBeGreaterThan(0);
  expect(excluded).toBe(0);
  expect(last).toBe(first);
}, timeLimit("derived147790ms"));
