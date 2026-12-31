/** Duration-balanced jobs share one handed input and restrict persisted results to writer runs. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execa } from "execa";
import { load } from "js-yaml";
import { expect, it } from "vitest";
import { z } from "zod";
import { captureBuildInventory } from "../../src/lib/build-inventory.js";
import { makeBuildFixture } from "../helpers/build-fixture.js";
import { PORTABILITY_RECORD_ENV, PORTABILITY_RECORD_FILE } from "../../src/lib/portability-record.js";

const step = z.object({ id: z.string().optional(), name: z.string().optional(), if: z.string().optional(), shell: z.string().optional(),
  uses: z.string().optional(), run: z.string().optional(), env: z.record(z.string(), z.string()).optional(),
  with: z.record(z.string(), z.unknown()).optional(), "continue-on-error": z.boolean().optional() });
const job = z.object({ name: z.string().optional(), if: z.string().optional(), needs: z.union([z.string(), z.array(z.string())]).optional(),
  "timeout-minutes": z.number().optional(), "continue-on-error": z.union([z.boolean(), z.string()]).optional(),
  strategy: z.object({ matrix: z.record(z.string(), z.unknown()), "fail-fast": z.boolean().optional() }).optional(),
  steps: z.array(step) });
const workflowJobs = z.object({ jobs: z.record(z.string(), job) });
const ciWorkflow = workflowJobs.extend({ on: z.object({ workflow_dispatch: z.object({ inputs: z.record(z.string(), z.unknown()) }) }) });
const readWorkflow = async (name: string): Promise<unknown> => load(await readFile(
  new URL(`../../../../.github/workflows/${name}`, import.meta.url), "utf8"));
const workflow = async () => ciWorkflow.parse(await readWorkflow("ci.yml"));

it("uses only the adopted literal matrices and admits scheduled writer runs", async () => {
  const value = await workflow();
  expect(Object.keys(value.on.workflow_dispatch.inputs))
    .toEqual(["run_portability_pair", "run_full_portability_pair", "portability_store_full", "portability_timing_only",
      "portability_files", "store_per_change", "run_git_floor"]);
  expect(value.on.workflow_dispatch.inputs.run_full_portability_pair).toMatchObject({ type: "boolean", default: false });
  for (const [tier, indices] of [["unit", [1,2]], ["integration", [1,2,3,4]], ["store", [1,2,3,4,5,6]], ["landing", [1,2,3]],
    ["e2e", [1,2,3,4,5,6,7,8]]] as const) {
    const adopted = value.jobs[tier];
    expect(adopted?.strategy?.matrix.shard).toEqual(indices);
    expect(adopted?.if).toContain("outputs.weight");
    expect(adopted?.if).toContain("github.event_name == 'schedule'");
    expect(value.jobs[`trial-${tier}`]).toBeUndefined();
  }
});

it("runs every unit shard on the Node floor and rolling LTS", async () => {
  const unit = (await workflow()).jobs.unit;
  const nodes = z.array(z.object({ label: z.string(), version: z.string() })).parse(unit?.strategy?.matrix.node);
  expect(nodes.map(({ version }) => version).sort()).toEqual(["24", "lts/*"]);
  expect(new Set(nodes.map(({ label }) => label)).size).toBe(nodes.length);
  for (const { label } of nodes) expect(label).toMatch(/^[a-z0-9-]+$/u);
  expect(unit?.name).toContain("${{ matrix.node.label }}");
  expect(unit?.name).toContain("${{ matrix.shard }}");
  const setup = unit?.steps.find(({ uses }) => uses?.startsWith("actions/setup-node@"));
  expect(setup?.with?.["node-version"]).toBe("${{ matrix.node.version }}");
  expect(unit?.steps.find(({ name }) => name === "Run balanced shard")?.if).toBeUndefined();
});

it("keys unit dependencies by the resolved Node runtime before restoring them", async () => {
  const steps = (await workflow()).jobs.unit?.steps ?? [];
  const setup = steps.findIndex(({ uses }) => uses?.startsWith("actions/setup-node@"));
  const cache = steps.findIndex(({ id }) => id === "nm-cache");
  expect(steps[setup]?.id).toBe("node");
  expect(cache).toBeGreaterThan(setup);
  expect(steps[cache]?.with?.key).toContain("${{ steps.node.outputs.node-version }}");
});

it("takes unit timing and budget observations only from the rolling LTS", async () => {
  const steps = (await workflow()).jobs.unit?.steps ?? [];
  const writer = steps.find(({ name }) => name === "Upload native durations");
  expect(writer?.if).toContain("matrix.node.version == 'lts/*'");
  expect(writer?.with?.name).toBe("duration-results-unit-${{ matrix.shard }}");
  expect(steps.find(({ name }) => name === "Report test budget")?.if)
    .toBe("${{ matrix.node.version == 'lts/*' }}");
});

it("hands the same setup artifact to every adopted job and clears native results before execution", async () => {
  const value = await workflow();
  const setup = value.jobs.setup;
  expect(setup?.steps.find((entry) => entry.id === "duration-cache")?.uses).toMatch(/^actions\/cache\/restore@/u);
  expect(setup?.steps.find((entry) => entry.id === "duration-cache")?.with?.["restore-keys"])
    .toBe("arc-test-durations-Linux-");
  expect(setup?.steps.some((entry) => entry.run?.includes("prepare-duration-input.ts"))).toBe(true);
  expect(setup?.steps.find((entry) => entry.name === "Upload duration input")?.with?.name).toBe("test-duration-input");
  for (const tier of ["unit", "integration", "e2e"]) {
    const steps = value.jobs[tier]?.steps ?? [];
    const download = steps.findIndex((entry) => entry.name === "Download duration input");
    const clear = steps.findIndex((entry) => entry.name === "Clear native test results");
    const run = steps.findIndex((entry) => entry.name === "Run balanced shard");
    expect(download).toBeGreaterThanOrEqual(0);
    expect(clear).toBeGreaterThan(download);
    expect(run).toBeGreaterThan(clear);
    expect(steps[download]?.with?.name).toBe("test-duration-input");
    expect(steps[clear]?.run).toBe("rm -rf packages/arc-framework/node_modules/.vite/vitest/");
    expect(steps[run]?.env).toMatchObject({
      ARC_TEST_DURATION_FILE: `\${{ github.workspace }}/packages/arc-framework/.test-cost-runs/duration-input/${tier}.json` });
    expect(steps.find((entry) => entry.name === "Upload native durations")?.if)
      .toContain("github.event_name == 'workflow_dispatch' || github.event_name == 'schedule'");
    expect(steps.find((entry) => entry.name === "Upload native durations")?.with?.name).toBe(`duration-results-${tier}-\${{ matrix.shard }}`);
  }
});

it.each([
  { job: "store", tier: "integration", step: "Run store suites" },
  { job: "landing", tier: "e2e", step: "Run landing review tests" },
])("runs the $job shards on the $tier tier's handed durations and writes theirs beside its shards", async ({ job, tier, step }) => {
  const steps = (await workflow()).jobs[job]?.steps ?? [];
  const download = steps.findIndex((entry) => entry.name === "Download duration input");
  const clear = steps.findIndex((entry) => entry.name === "Clear native test results");
  const run = steps.findIndex((entry) => entry.name === step);
  expect(download).toBeGreaterThanOrEqual(0);
  expect(clear).toBeGreaterThan(download);
  expect(run).toBeGreaterThan(clear);
  expect(steps[run]?.run).toBe(`node --import tsx scripts/run-ci-checks.mjs run ${job} test --shard \${{ matrix.shard }}`);
  expect(steps[run]?.env).toMatchObject({
    ARC_TEST_DURATION_FILE: `\${{ github.workspace }}/packages/arc-framework/.test-cost-runs/duration-input/${tier}.json` });
  const upload = steps.find((entry) => entry.name === "Upload native durations");
  expect(upload?.with?.name).toBe(`duration-results-${tier}-${job}-\${{ matrix.shard }}`);
  expect(upload?.if).toContain("github.event_name == 'push'");
  expect(steps.find((entry) => entry.name === "Report test budget")?.run).toContain(`--ci-job "${job}-\${{ matrix.shard }}"`);
});

it("runs every landing review test off pull requests", async () => {
  const run = (await workflow()).jobs.landing?.steps.find((entry) => entry.name === "Run landing review tests");
  expect(run?.env?.ARC_LANDING_CHECK).toBe("${{ github.event_name != 'pull_request' && 'full' || '' }}");
});

it("runs every store suite in full off pull requests, or in its per-change form when a dispatch asks", async () => {
  const value = await workflow();
  expect(value.on.workflow_dispatch.inputs.store_per_change).toMatchObject({ type: "boolean", default: false });
  const run = value.jobs.store?.steps.find((entry) => entry.name === "Run store suites");
  expect(run?.env?.ARC_STORE_CHECK)
    .toBe("${{ github.event_name != 'pull_request' && (inputs.store_per_change && 'every' || 'full') || '' }}");
  expect(value.jobs["merge-test-durations"]?.if).toContain("!inputs.store_per_change");
});

it("merges and saves after the writer shards succeeded, a push updating the input it was handed", async () => {
  const value = await workflow();
  const merger = value.jobs["merge-test-durations"];
  expect(merger?.needs).toEqual(["unit", "integration", "store", "e2e", "landing"]);
  expect(merger?.if).toContain("needs.store.result == 'success' && needs.landing.result == 'success'");
  expect(merger?.if).toContain("github.event_name == 'workflow_dispatch' || github.event_name == 'schedule'");
  expect(merger?.steps.find((entry) => entry.name === "Save duration cache")?.uses).toMatch(/^actions\/cache\/save@/u);
  const handed = merger?.steps.find((entry) => entry.name === "Download handed duration input");
  expect(handed?.if).toBe("${{ github.event_name == 'push' }}");
  expect(handed?.with).toMatchObject({ name: "test-duration-input", path: "duration-base" });
  expect(merger?.steps.find((entry) => entry.name === "Merge disjoint duration memberships")?.run)
    .toContain("${{ github.event_name == 'push' && 'duration-base' || '' }}");
  expect(merger?.steps.find((entry) => entry.name === "Save duration cache")?.with?.key)
    .toContain("${{ github.run_id }}");
  expect(value.jobs.unit?.steps.find((entry) => entry.name === "Upload unit test report")?.with?.name)
    .toBe("unit-test-report-${{ matrix.node.label }}-${{ matrix.shard }}");
});

it("restores each platform's durations once into the handed input, so every portability shard partitions one file", async () => {
  const value = await workflow();
  const input = "packages/arc-framework/.test-cost-runs/duration-input";
  const setup = value.jobs.setup?.steps ?? [];
  const upload = setup.findIndex((entry) => entry.name === "Upload duration input");
  for (const platform of ["Windows", "macOS"]) {
    const restore = setup.findIndex((entry) => entry.name === `Restore ${platform} duration cache`);
    expect(restore).toBeGreaterThanOrEqual(0);
    expect(restore).toBeLessThan(upload);
    expect(setup[restore]?.uses).toMatch(/^actions\/cache\/restore@/u);
    expect(setup[restore]?.with).toEqual({ path: `${input}/${platform}`,
      key: `arc-test-durations-${platform}-\${{ github.run_id }}`, "restore-keys": `arc-test-durations-${platform}-` });
  }
  const steps = value.jobs["portability-cross-platform"]?.steps ?? [];
  expect(steps.some((entry) => entry.uses?.startsWith("actions/cache"))).toBe(false);
  const download = steps.findIndex((entry) => entry.name === "Download duration input");
  const select = steps.findIndex((entry) => entry.id === "durations");
  const run = steps.findIndex((entry) => entry.id === "test");
  expect(steps[download]?.with?.name).toBe("test-duration-input");
  expect(select).toBeGreaterThan(download);
  expect(run).toBeGreaterThan(select);
  expect(steps[select]?.run).toContain(`[ -s "${input}/$RUNNER_OS/portability.json" ]`);
  expect(steps[select]?.run).toContain("name=integration.json");
  expect(steps[run]?.env?.ARC_TEST_DURATION_FILE)
    .toBe(`\${{ github.workspace }}/${input}/\${{ steps.durations.outputs.name }}`);
});

it("saves each platform's durations once all its shards report from a run that took every store suite", async () => {
  const value = await workflow();
  const input = "packages/arc-framework/.test-cost-runs/duration-input";
  const everyStoreSuite = "(github.event_name == 'schedule' || github.ref == 'refs/heads/main' || inputs.portability_store_full)";
  const run = value.jobs["portability-cross-platform"]?.steps.find((entry) => entry.id === "test");
  expect(run?.env?.ARC_STORE_CHECK).toBe(`\${{ ${everyStoreSuite} && 'full' || '' }}`);
  const merger = value.jobs["merge-portability-durations"];
  expect(merger?.needs).toBe("portability-cross-platform");
  expect(merger?.strategy?.matrix.os).toEqual(["Windows", "macOS"]);
  for (const condition of ["needs.portability-cross-platform.result != 'skipped'", "!inputs.portability_timing_only",
    "!inputs.portability_files", everyStoreSuite]) expect(merger?.if).toContain(condition);
  expect(merger?.steps.find((entry) => entry.name === "Download platform results")?.with?.pattern)
    .toBe("portability-results-${{ matrix.os }}-*");
  const shards = z.array(z.number()).parse(value.jobs["portability-cross-platform"]?.strategy?.matrix.shard);
  expect(merger?.steps.find((entry) => entry.id === "complete")?.run)
    .toContain(`[ "$reported" -eq ${String(shards.length)} ]`);
  const merge = merger?.steps.find((entry) => entry.name === "Merge disjoint duration memberships");
  const save = merger?.steps.find((entry) => entry.name === "Save platform duration cache");
  for (const step of [merge, save]) expect(step?.if).toBe("${{ steps.complete.outputs.complete == 'true' }}");
  expect(merge?.run).toContain(`portability-results ${input}/\${{ matrix.os }}`);
  expect(save?.uses).toMatch(/^actions\/cache\/save@/u);
  expect(save?.with).toEqual({ path: `${input}/\${{ matrix.os }}`, key: "arc-test-durations-${{ matrix.os }}-${{ github.run_id }}" });
});

it("runs full shards with shared durations and uploads each shard's report and record even after failure", async () => {
  const full = workflowJobs.parse(await readWorkflow("full-portability.yml"));
  const { inputs, runs } = z.object({
    inputs: z.record(z.string(), z.object({ required: z.boolean().optional() })),
    runs: z.object({ using: z.literal("composite"), steps: z.array(step) }),
  }).parse(load(
    await readFile(new URL("../../../../.github/actions/full-portability-shard/action.yml", import.meta.url), "utf8")));
  const shard = full.jobs["full-portability"];
  const pair = {
    os: ["windows-latest", "macos-latest"],
    shard: Array.from({ length: 14 }, (_, index) => index + 1),
    include: [{ os: "windows-latest", total: 14 }, { os: "macos-latest", total: 9 }],
    exclude: [10, 11, 12, 13, 14].map((index) => ({ os: "macos-latest", shard: index })),
  };
  // the nightly adds a Linux leg whose jobs never set the run's conclusion; the diagnostic measurement keeps the pair
  expect(shard?.strategy?.matrix).toEqual({
    os: [...pair.os, "ubuntu-latest"],
    shard: pair.shard,
    include: [...pair.include, { os: "ubuntu-latest", total: 6 }],
    exclude: [...pair.exclude, ...[7, 8, 9, 10, 11, 12, 13, 14].map((index) => ({ os: "ubuntu-latest", shard: index }))],
  });
  expect(shard?.["continue-on-error"]).toBe("${{ matrix.os == 'ubuntu-latest' }}");
  expect(shard?.needs).toBe("duration-input");
  const ci = await workflow();
  const measure = ci.jobs["measure-full-portability"];
  expect(shard?.strategy?.["fail-fast"]).toBe(false);
  expect(measure?.strategy).toEqual({ "fail-fast": false, matrix: pair });
  expect(measure).not.toHaveProperty("continue-on-error");
  for (const bounded of [shard, measure, full.jobs["full-portability-timing"], ci.jobs["portability-timing"]]) {
    expect(bounded?.["timeout-minutes"], bounded?.name).toBe(150);
  }
  for (const [job, artifact] of [[shard, "full-portability-duration-input"], [measure, "test-duration-input"]] as const) {
    const passed = job?.steps.find((entry) => entry.uses === "./.github/actions/full-portability-shard")?.with ?? {};
    expect(Object.keys(passed).sort(), job?.name).toEqual(Object.keys(inputs).sort());
    for (const [key, input] of Object.entries(inputs)) {
      if (input.required) expect(passed[key], `${job?.name}: ${key}`).toEqual(expect.any(String));
    }
    expect(passed).toEqual({
      shard: "${{ matrix.shard }}", total: "${{ matrix.total }}", "duration-artifact": artifact,
    });
  }
  const targetedInput = ci.jobs.setup?.steps ?? [];
  const fullInput = full.jobs["duration-input"]?.steps ?? [];
  expect(fullInput.filter((entry) => entry.name?.startsWith("Restore")).map((entry) => entry.name))
    .toEqual(["Restore Linux duration cache"]);
  expect(fullInput.find((entry) => entry.name === "Restore Linux duration cache")?.with)
    .toEqual(targetedInput.find((entry) => entry.name === "Restore duration cache")?.with);
  expect(runs.steps.find((entry) => entry.name === "Run full test shard")).toMatchObject({
    "continue-on-error": true,
    run: "npm run test:full -- --shard=${{ inputs.shard }}/${{ inputs.total }} " +
      "--exclude=__tests__/integration/store-ref-timing.test.ts " +
      "--exclude=__tests__/integration/store-ref-projection-timing.test.ts --includeTaskLocation " +
      "--reporter=default --reporter=json --outputFile=full-portability-report.json",
    env: { ARC_STORE_BURSTS: "1", ARC_STORE_CHECK: "full",
      [PORTABILITY_RECORD_ENV]: `\${{ github.workspace }}/packages/arc-framework/${PORTABILITY_RECORD_FILE}`,
      ARC_TEST_DURATION_FILE: "${{ github.workspace }}/packages/arc-framework/.test-cost-runs/duration-input/whole-suite.json" },
  });
  expect(runs.steps.find((entry) => entry.name === "Upload full portability test report")).toMatchObject({
    if: "${{ always() }}",
    with: {
      name: "full-portability-report-${{ runner.os }}-${{ inputs.shard }}-${{ github.run_attempt }}",
      path: `packages/arc-framework/full-portability-report.json\npackages/arc-framework/${PORTABILITY_RECORD_FILE}`,
      "if-no-files-found": "error",
      "retention-days": 90,
    },
  });
});

it.each([
  ["full-portability.yml", "full-portability-timing"],
  ["ci.yml", "portability-timing"],
])("uploads the per-case timing report even after failure in %s", async (file, jobId) => {
  const timing = workflowJobs.parse(await readWorkflow(file)).jobs[jobId];
  expect(timing?.steps.find((entry) => entry.id === "measure")).toMatchObject({
    run: expect.stringContaining(
      "--reporter=default --reporter=github-actions --reporter=json --outputFile=full-portability-timing-report.json"),
  });
  expect(timing?.steps.find((entry) => entry.name === "Upload full portability timing report")).toMatchObject({
    uses: expect.stringMatching(/^actions\/upload-artifact@/u),
    if: "${{ always() }}",
    with: {
      name: "full-portability-report-${{ runner.os }}-timing-${{ github.run_attempt }}",
      path: "packages/arc-framework/full-portability-timing-report.json",
      "if-no-files-found": "error",
      "retention-days": 90,
    },
  });
});

it("plans a named-file run's shards in setup from each platform's recorded durations and bounds the job", async () => {
  const value = await workflow();
  const plan = value.jobs.setup?.steps.find((entry) => entry.id === "named-shards");
  expect(plan).toMatchObject({
    if: "${{ github.event_name == 'workflow_dispatch' && inputs.portability_files }}",
    run: "node --import tsx packages/arc-framework/__tests__/helpers/portability-file-shards.ts " +
      "packages/arc-framework/.test-cost-runs/duration-input",
    env: { PORTABILITY_FILES: "${{ inputs.portability_files }}", GH_TOKEN: "${{ github.token }}" },
  });
  const job = value.jobs["portability-cross-platform"];
  const select = job?.steps.find((entry) => entry.name === "Select duration input");
  expect(select?.env).toEqual({ NAMED_FILES: "${{ inputs.portability_files != '' && 'true' || '' }}" });
  for (const [named, input] of [["true", "Windows/named-files.json"], ["", "integration.json"]] as const) {
    const { stdout } = await execa("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", select?.run ?? "exit 1"],
      { cwd: tmpdir(), env: { NAMED_FILES: named, RUNNER_OS: "Windows", GITHUB_OUTPUT: "/dev/null" } });
    expect(stdout.trim()).toBe(`Duration input: ${input}`);
  }
  expect(job?.["timeout-minutes"]).toBe(60);
  expect(job?.strategy?.matrix.exclude)
    .toBe("${{ fromJSON(inputs.portability_files && needs.setup.outputs.portability_files_exclude || '[]') }}");
  const upload = job?.steps.find((entry) => entry.name === "Upload named-file test report");
  expect(upload).toMatchObject({
    if: "${{ always() && steps.named.outcome != 'skipped' }}",
    with: { name: "portability-files-report-${{ runner.os }}-${{ matrix.shard }}-${{ github.run_attempt }}",
      path: "packages/arc-framework/.test-cost-runs/portability-files-report.json", "include-hidden-files": true,
      "if-no-files-found": "error" },
  });
});

it("runs a named-file shard in one direct runner call with its per-case report and refuses a list past the Windows process limit", async () => {
  const steps = (await workflow()).jobs["portability-cross-platform"]?.steps;
  const named = steps?.find((entry) => entry.name === "Run named files only");
  expect(named).toMatchObject({
    id: "named",
    if: "${{ github.event_name == 'workflow_dispatch' && inputs.portability_files }}",
    shell: "bash",
    env: { PORTABILITY_FILES: "${{ inputs.portability_files }}",
      ARC_TEST_DURATION_FILE: "${{ github.workspace }}/packages/arc-framework/.test-cost-runs/duration-input/" +
        "${{ steps.durations.outputs.name }}" },
  });
  if (named?.run === undefined) throw new Error("Missing named-file script");

  // A Windows npm script stops at 8,191 characters; 330 paths of 69 characters run as one call.
  const files = Array.from({ length: 330 }, (_, index) => `packages/${String(index).padStart(3, "0")}/${"x".repeat(48)}.test.ts`);
  const stub = 'node() { [ "$1 $2 $3" = "--import tsx packages/arc-framework/src/scripts/run-focused-tests.ts" ] || return 2; ' +
    'shift 3; printf "%s\\n" "$*"; [ "$FAIL" -eq 0 ]; }';
  const run = (list: readonly string[], failure: number, separator = " ") => execa("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c",
    `${stub}\n${named.run}`], { env: { PORTABILITY_FILES: list.join(separator), SHARD: "2/3", FAIL: String(failure) }, reject: false });
  for (const [failure, separator] of [[0, " "], [1, " "], [0, "\n"], [0, "\r\n"]] as const) {
    const result = await run(files, failure, separator);
    expect(result.exitCode, result.stderr).toBe(failure);
    expect(result.stdout.split(/\r?\n/u)).toEqual([`${files.join(" ")} --shard=2/3 --reporter=default ` +
      "--reporter=github-actions --reporter=./src/lib/running-json-reporter.ts --outputFile=.test-cost-runs/portability-files-report.json"]);
  }
  const long = Array.from({ length: 500 }, (_, index) => files[index % files.length] ?? "");
  const refused = await run(long, 0);
  expect(refused.exitCode).toBe(1);
  expect(refused.stdout).toBe("::error::The portability file list exceeds 32,000 characters; dispatch fewer files");
});

it("writes a named-file shard's report where it leaves the handed build qualified, since the tests check that after its first write", async () => {
  const steps = (await workflow()).jobs["portability-cross-platform"]?.steps;
  const output = /--outputFile=(\S+)/u.exec(steps?.find((entry) => entry.name === "Run named files only")?.run ?? "")?.[1] ?? "";
  const uploaded = steps?.find((entry) => entry.name === "Upload named-file test report")?.with?.path;
  expect(uploaded).toBe(`packages/arc-framework/${output}`);
  const { root, packageRoot } = makeBuildFixture();
  try {
    const before = captureBuildInventory(packageRoot);
    await writeFile(join(packageRoot, "report.json"), "{}");
    expect(captureBuildInventory(packageRoot).identity).not.toBe(before.identity);
    await rm(join(packageRoot, "report.json"));
    await mkdir(dirname(join(packageRoot, output)), { recursive: true });
    for (const name of [output, `${output}.partial`]) await writeFile(join(packageRoot, name), "{}");
    expect(captureBuildInventory(packageRoot)).toEqual(before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("balances whole-suite shards on Linux's recorded durations for every tier", async () => {
  const { runs } = z.object({ runs: z.object({ steps: z.array(step) }) }).parse(load(
    await readFile(new URL("../../../../.github/actions/full-portability-shard/action.yml", import.meta.url), "utf8")));
  const combine = runs.steps.find((entry) => entry.name === "Combine Linux duration input");
  if (combine?.run === undefined) throw new Error("Missing duration combination step");
  const directory = await mkdtemp(join(tmpdir(), "whole-suite-durations-"));
  try {
    const record = (key: string, duration: number) => [key, { duration, failed: false }];
    await writeFile(join(directory, "unit.json"), JSON.stringify({ version: "4", results: [record("unit:a.test.ts", 5)] }));
    await writeFile(join(directory, "e2e.json"), "");
    await writeFile(join(directory, "integration.json"),
      JSON.stringify({ results: [record("integration:b.test.ts", 9), record("integration:c.test.ts", 2)] }));
    const run = () => execa("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", combine.run ?? ""],
      { env: { DURATION_DIRECTORY: directory } });
    expect((await run()).stdout).toBe("Whole-suite duration input: 3 recorded files");
    expect(JSON.parse(await readFile(join(directory, "whole-suite.json"), "utf8"))).toEqual({
      results: [record("unit:a.test.ts", 5), record("integration:b.test.ts", 9), record("integration:c.test.ts", 2)],
    });
    for (const tier of ["unit", "integration"]) await writeFile(join(directory, `${tier}.json`), "");
    await run();
    expect(await readFile(join(directory, "whole-suite.json"), "utf8")).toBe("");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
