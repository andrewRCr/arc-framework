/** Duration-balanced jobs share one handed input and restrict persisted results to writer runs. */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execa } from "execa";
import { load } from "js-yaml";
import { expect, it } from "vitest";
import { z } from "zod";
import { PORTABILITY_RECORD_ENV, PORTABILITY_RECORD_FILE } from "../../src/lib/portability-record.js";
import { derivationArtifact } from "../../src/lib/time-limit-derivation/artifacts.js";
import { plannedArguments } from "../../src/scripts/lifted-run-job.js";

const step = z.object({ id: z.string().optional(), name: z.string().optional(), if: z.string().optional(), shell: z.string().optional(),
  uses: z.string().optional(), run: z.string().optional(), env: z.record(z.string(), z.string()).optional(),
  with: z.record(z.string(), z.unknown()).optional(), "continue-on-error": z.boolean().optional(),
  "working-directory": z.string().optional() });
const job = z.object({ name: z.string().optional(), if: z.string().optional(), needs: z.union([z.string(), z.array(z.string())]).optional(),
  "runs-on": z.string().optional(), outputs: z.record(z.string(), z.string()).optional(),
  "timeout-minutes": z.number().optional(), "continue-on-error": z.union([z.boolean(), z.string()]).optional(),
  strategy: z.object({ matrix: z.record(z.string(), z.unknown()), "fail-fast": z.boolean().optional() }).optional(),
  steps: z.array(step) });
const workflowJobs = z.object({ jobs: z.record(z.string(), job) });
const ciWorkflow = workflowJobs.extend({ on: z.object({ workflow_dispatch: z.object({ inputs: z.record(z.string(), z.unknown()) }) }) });
const readWorkflow = async (name: string): Promise<unknown> => load(await readFile(
  new URL(`../../../../.github/workflows/${name}`, import.meta.url), "utf8"));
const workflow = async () => ciWorkflow.parse(await readWorkflow("ci.yml"));
const shardAction = async () => z.object({
  inputs: z.record(z.string(), z.object({ required: z.boolean().optional() })),
  runs: z.object({ using: z.literal("composite"), steps: z.array(step) }),
}).parse(load(await readFile(new URL("../../../../.github/actions/full-portability-shard/action.yml", import.meta.url), "utf8")));

it("uses only the adopted literal matrices and admits scheduled writer runs", async () => {
  const value = await workflow();
  expect(Object.keys(value.on.workflow_dispatch.inputs))
    .toEqual(["run_portability_pair", "run_full_portability_pair", "portability_store_full", "portability_timing_only",
      "portability_files", "store_per_change", "run_git_floor"]);
  expect(value.on.workflow_dispatch.inputs.run_full_portability_pair).toMatchObject({ type: "boolean", default: false });
  for (const [tier, indices] of [["unit", [1,2]], ["integration", [1,2,3,4]], ["store", [1,2,3,4,5,6]],
    ["e2e", [1,2,3,4]]] as const) {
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

it("runs the store shards on the integration tier's handed durations and writes theirs beside its shards", async () => {
  const steps = (await workflow()).jobs.store?.steps ?? [];
  const download = steps.findIndex((entry) => entry.name === "Download duration input");
  const clear = steps.findIndex((entry) => entry.name === "Clear native test results");
  const run = steps.findIndex((entry) => entry.name === "Run store suites");
  expect(download).toBeGreaterThanOrEqual(0);
  expect(clear).toBeGreaterThan(download);
  expect(run).toBeGreaterThan(clear);
  expect(steps[run]?.run).toBe("node --import tsx scripts/run-ci-checks.mjs run store test --shard ${{ matrix.shard }}");
  expect(steps[run]?.env).toMatchObject({
    ARC_TEST_DURATION_FILE: "${{ github.workspace }}/packages/arc-framework/.test-cost-runs/duration-input/integration.json" });
  const upload = steps.find((entry) => entry.name === "Upload native durations");
  expect(upload?.with?.name).toBe("duration-results-integration-store-${{ matrix.shard }}");
  expect(upload?.if).toContain("github.event_name == 'push'");
  expect(steps.find((entry) => entry.name === "Report test budget")?.run).toContain('--ci-job "store-${{ matrix.shard }}"');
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
  expect(merger?.needs).toEqual(["unit", "integration", "store", "e2e"]);
  expect(merger?.if).toContain("needs.store.result == 'success'");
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

it("runs the diagnostic full shards with shared durations and uploads each shard's report and record even after failure", async () => {
  const { inputs, runs } = await shardAction();
  const pair = {
    os: ["windows-latest", "macos-latest"],
    shard: Array.from({ length: 14 }, (_, index) => index + 1),
    include: [{ os: "windows-latest", total: 14 }, { os: "macos-latest", total: 9 }],
    exclude: [10, 11, 12, 13, 14].map((index) => ({ os: "macos-latest", shard: index })),
  };
  const ci = await workflow();
  const measure = ci.jobs["measure-full-portability"];
  expect(measure?.strategy).toEqual({ "fail-fast": false, matrix: pair });
  expect(measure).not.toHaveProperty("continue-on-error");
  for (const bounded of [measure, ci.jobs["portability-timing"]]) {
    expect(bounded?.["timeout-minutes"], bounded?.name).toBe(150);
  }
  const passed = measure?.steps.find((entry) => entry.uses === "./.github/actions/full-portability-shard")?.with ?? {};
  expect(Object.keys(passed).sort()).toEqual(Object.keys(inputs).sort());
  for (const [key, input] of Object.entries(inputs)) {
    if (input.required) expect(passed[key], key).toEqual(expect.any(String));
  }
  expect(passed).toEqual({
    shard: "${{ matrix.shard }}", total: "${{ matrix.total }}", "duration-artifact": "test-duration-input",
  });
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

it("runs each planned lifted-limit job from the plan file and uploads its report and record under its job number", async () => {
  const full = workflowJobs.parse(await readWorkflow("full-portability.yml"));
  const { runs } = await shardAction();
  expect(Object.keys(full.jobs)).toEqual(["lifted-limit-plan", "lifted-limits", "check-full-portability"]);
  expect(full.jobs["lifted-limit-plan"]).toMatchObject({ "runs-on": "ubuntu-latest",
    outputs: { include: "${{ steps.matrix.outputs.include }}" } });
  const lifted = full.jobs["lifted-limits"];
  expect(lifted).toMatchObject({ name: "Lifted limits (${{ matrix.os }}, job ${{ matrix.job }})", needs: "lifted-limit-plan",
    "timeout-minutes": 150, "runs-on": "${{ matrix.os }}",
    strategy: { "fail-fast": false, matrix: { include: "${{ fromJSON(needs.lifted-limit-plan.outputs.include) }}" } } });
  expect(lifted).not.toHaveProperty("continue-on-error");
  const steps = lifted?.steps ?? [];
  const measure = (await workflow()).jobs["measure-full-portability"]?.steps ?? [];
  expect(steps[0]?.uses).toMatch(/^actions\/checkout@/u);
  expect(steps[0]).toEqual(measure.find((entry) => entry.uses?.startsWith("actions/checkout@")));
  // the shard action's setup, in its order and unchanged
  const setup = runs.steps.slice(0, runs.steps.findIndex((entry) => entry.name === "Build and prepare test runtime") + 1);
  expect(setup.map((entry) => entry.run ?? entry.uses))
    .toEqual([expect.stringMatching(/^actions\/setup-node@/u), "npm ci", "npm run setup", "npm run build"]);
  expect(steps.slice(1, 1 + setup.length)).toEqual(setup);
  // --shard=1/1 hands every file to the one shard, and no job downloads a duration input
  const { ARC_TEST_DURATION_FILE: durations, ...shardEnvironment } =
    runs.steps.find((entry) => entry.name === "Run full test shard")?.env ?? {};
  expect(durations).toEqual(expect.any(String));
  expect(steps[1 + setup.length]).toEqual({
    name: "Run planned cases", shell: "bash", "continue-on-error": true, "working-directory": "packages/arc-framework",
    run: "node --import tsx src/scripts/lifted-run-job.ts lifted-run-plan.json ${{ matrix.platform }} ${{ matrix.job }}",
    env: shardEnvironment,
  });
  const upload = steps[2 + setup.length];
  expect(upload).toEqual({
    name: "Upload lifted-limit test report", if: "${{ always() }}", uses: expect.stringMatching(/^actions\/upload-artifact@/u),
    with: {
      name: "full-portability-report-${{ runner.os }}-${{ matrix.job }}-${{ github.run_attempt }}",
      path: `packages/arc-framework/full-portability-report.json\npackages/arc-framework/${PORTABILITY_RECORD_FILE}`,
      "if-no-files-found": "error",
      "retention-days": 90,
    },
  });
  expect(steps).toHaveLength(3 + setup.length);
  // the time-limit derivation's reader takes a job's archive as a shard named for its job
  const archive = z.string().parse(upload?.with?.name).replace("${{ runner.os }}", "Windows")
    .replace("${{ matrix.job }}", "5").replace("${{ github.run_attempt }}", "1");
  expect(derivationArtifact(archive)).toEqual({ name: archive, platform: "Windows", shard: "5", attempt: 1,
    fileName: "full-portability-report.json" });
});

it("lists each planned job's runner, platform and number, and refuses a plan it cannot run", async () => {
  const list = workflowJobs.parse(await readWorkflow("full-portability.yml")).jobs["lifted-limit-plan"]?.steps
    .find((entry) => entry.id === "matrix");
  expect(list?.env).toEqual({ PLAN_FILE: "packages/arc-framework/lifted-run-plan.json" });
  const script = list?.run;
  if (script === undefined) throw new Error("Missing planned-job matrix script");
  const directory = await mkdtemp(join(tmpdir(), "lifted-limit-matrix-"));
  try {
    const output = join(directory, "output");
    const run = async (plan: unknown) => {
      const file = typeof plan === "string" ? plan : join(directory, "plan.json");
      if (typeof plan !== "string") await writeFile(file, JSON.stringify(plan));
      await writeFile(output, "");
      const result = await execa("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script],
        { env: { PLAN_FILE: file, GITHUB_OUTPUT: output }, reject: false });
      return { exitCode: result.exitCode, stderr: result.stderr, output: await readFile(output, "utf8") };
    };
    const planned = await run({ platforms: [{ platform: "Windows", jobs: [{ job: 1 }, { job: 2 }] },
      { platform: "macOS", jobs: [{ job: 1 }] }, { platform: "Linux", jobs: [] }] });
    expect(planned.exitCode, planned.stderr).toBe(0);
    expect(planned.output).toBe(`include=${JSON.stringify([{ os: "windows-latest", platform: "Windows", job: 1 },
      { os: "windows-latest", platform: "Windows", job: 2 }, { os: "macos-latest", platform: "macOS", job: 1 }])}\n`);
    for (const [plan, message] of [
      [{ platforms: [{ platform: "Solaris", jobs: [{ job: 1 }] }] }, "The plan names an unknown platform: Solaris"],
      [{ platforms: [{ platform: "Windows", jobs: [{ job: 0 }] }] }, "The plan names an invalid Windows job: 0"],
      [{ platforms: [{ platform: "macOS", jobs: [] }] }, "The plan has no jobs to run."],
    ] as const) {
      const refused = await run(plan);
      expect(refused.exitCode).not.toBe(0);
      expect(refused.stderr).toContain(message);
      expect(refused.output).toBe("");
    }
    // every job the carried plan lists starts from arguments the launcher accepts, each recording shard 1 of 1
    const carried = fileURLToPath(new URL("../../lifted-run-plan.json", import.meta.url));
    const matrix = await run(carried);
    expect(matrix.exitCode, matrix.stderr).toBe(0);
    const include = z.array(z.object({ platform: z.string(), job: z.number() }))
      .parse(JSON.parse(matrix.output.replace(/^include=/u, "")));
    expect(include.length).toBeGreaterThan(0);
    for (const { platform, job } of include) {
      expect(plannedArguments(carried, platform, String(job)), `${platform} job ${job}`).toContain("--shard=1/1");
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it("uploads the per-case timing report even after failure in ci.yml", async () => {
  const timing = (await workflow()).jobs["portability-timing"];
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
    env: { PORTABILITY_FILES: "${{ inputs.portability_files }}" },
  });
  const job = value.jobs["portability-cross-platform"];
  expect(job?.["timeout-minutes"]).toBe(60);
  expect(job?.strategy?.matrix.exclude)
    .toBe("${{ fromJSON(inputs.portability_files && needs.setup.outputs.portability_files_exclude || '[]') }}");
  const upload = job?.steps.find((entry) => entry.name === "Upload named-file test report");
  expect(upload).toMatchObject({
    if: "${{ always() && steps.named.outcome != 'skipped' }}",
    with: { name: "portability-files-report-${{ runner.os }}-${{ matrix.shard }}-${{ github.run_attempt }}",
      path: "packages/arc-framework/portability-files-report.json", "if-no-files-found": "error" },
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
  const run = (list: readonly string[], failure: number) => execa("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c",
    `${stub}\n${named.run}`], { env: { PORTABILITY_FILES: list.join(" "), SHARD: "2/3", FAIL: String(failure) }, reject: false });
  for (const failure of [0, 1]) {
    const result = await run(files, failure);
    expect(result.exitCode, result.stderr).toBe(failure);
    expect(result.stdout.split(/\r?\n/u)).toEqual([`${files.join(" ")} --shard=2/3 --reporter=default ` +
      "--reporter=github-actions --reporter=json --outputFile=portability-files-report.json"]);
  }
  const long = Array.from({ length: 500 }, (_, index) => files[index % files.length] ?? "");
  const refused = await run(long, 0);
  expect(refused.exitCode).toBe(1);
  expect(refused.stdout).toBe("::error::The portability file list exceeds 32,000 characters; dispatch fewer files");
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
