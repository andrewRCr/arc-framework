import { resolvePackagedInstall } from "../helpers/init-temp-repo.js";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";

import { load } from "js-yaml";
import { describe, expect, it } from "vitest";
import { assertSchemaAccepts, assertSchemaRefuses } from "../helpers/schema-assertion.js";

import type { BaseMergeResult } from "../../src/scripts/base/merge.js";
import { RespondVerifiedFixSchema } from "../../src/scripts/review-gate/runtime/respond-command.js";
import { indexOfSoftWrappedProse, softWrappedPattern, softWrappedProse } from "../helpers/soft-wrapped-prose.js";

const root = resolve(import.meta.dirname, "../../../..");
/** Read a file with the LF line endings the repository stores; a Windows checkout may convert them to CRLF. */
const readText = async (path: string): Promise<string> => (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
const read = async (name: string): Promise<string> => readText(resolve(root, ".github/workflows", name));
const readRepositoryFile = async (path: string): Promise<string> => readText(resolve(root, path));
/**
 * A file's bytes as Git stores them under the LF attribute, whatever endings the checkout left. Latin-1 maps each byte
 * to one character, so bytes that are not valid UTF-8 still compare as themselves.
 */
const storedBytes = (bytes: Buffer): string => bytes.toString("latin1").replaceAll("\r\n", "\n");

function jobValue(workflow: string, name: string): Record<string, unknown> {
  const parsed = load(workflow) as { jobs?: Record<string, unknown> };
  const job = parsed.jobs?.[name];
  if (typeof job !== "object" || job === null) throw new Error(`missing workflow job: ${name}`);
  return job as Record<string, unknown>;
}

function stepValue(workflow: string, jobName: string, stepId: string): Record<string, unknown> {
  const steps = jobValue(workflow, jobName).steps;
  if (!Array.isArray(steps)) throw new Error(`missing workflow steps: ${jobName}`);
  const step = steps.find((candidate) => typeof candidate === "object"
    && candidate !== null
    && "id" in candidate
    && candidate.id === stepId);
  if (typeof step !== "object" || step === null) throw new Error(`missing workflow step: ${jobName}.${stepId}`);
  return step as Record<string, unknown>;
}

function sectionBetween(content: string, start: string, end?: string): string {
  const startIndex = start.startsWith("#")
    ? content.indexOf(start)
    : indexOfSoftWrappedProse(content, start);
  if (startIndex === -1) throw new Error(`missing section start: ${start}`);
  if (end === undefined) return content.slice(startIndex);
  const endIndex = end.startsWith("#")
    ? content.indexOf(end, startIndex + 1)
    : indexOfSoftWrappedProse(content, end, startIndex + 1);
  if (endIndex === -1) throw new Error(`missing section end after "${start}": ${end}`);
  return content.slice(startIndex, endIndex);
}


describe("trusted review-gate workflows", () => {
  it("publishes CI truth as the single ci-ok roll-up", async () => {
    const workflow = await read("ci.yml");
    expect(workflow).toContain("  ci_ok:\n    name: ci-ok");
    // Shared setup is a required dependency so a failed install cannot roll up green
    // via skipped consumer legs.
    expect(workflow).toContain(
      "needs: [classify, setup, build, lint-typecheck, unit, integration, store, e2e, portability, portability-cross-platform, " +
        "portability-timing]",
    );
    expect(workflow).toContain("scripts/classify-change.sh lane --stdin0");
    expect(workflow).toContain("scripts/classify-change.sh portability --stdin0");
    expect(workflow).toContain("scripts/classify-change.sh integration --stdin0");
    expect(workflow).toContain("git diff --name-only -z");
    expect(workflow).not.toContain("changed_all=");
  });

  it("runs the Linux CI graph on GitHub-hosted runners with no self-hosted routing", async () => {
    const workflow = await read("ci.yml");
    expect(workflow).not.toContain("ARC_CI_LINUX_RUNNER");
    const linuxJobs = [
      "classify",
      "setup",
      "build",
      "lint-typecheck",
      "unit",
      "integration",
      "e2e",
      "portability",
      "ci_ok",
      "record-verified-tree",
    ];
    for (const job of linuxJobs) expect(jobValue(workflow, job)["runs-on"], job).toBe("ubuntu-latest");

    expect(jobValue(workflow, "portability-cross-platform")["runs-on"]).toBe("${{ matrix.os }}");
    for (const name of ["docs.yml", "arc-lane-attestation.yml"]) {
      const hostedWorkflow = await read(name);
      const parsed = load(hostedWorkflow) as { jobs?: Record<string, Record<string, unknown>> };
      for (const [job, value] of Object.entries(parsed.jobs ?? {})) {
        expect(value["runs-on"], `${name}:${job}`).toBe("ubuntu-latest");
      }
    }
  });

  it("sizes Vitest natively on hosted runners unless the repository variable retunes it", async () => {
    const workflow = await read("ci.yml");
    const parsed = load(workflow) as {
      env?: Record<string, unknown>;
      jobs?: Record<string, { env?: Record<string, unknown> }>;
    };
    expect(parsed.env?.VITEST_MAX_WORKERS).toBe("${{ vars.ARC_CI_VITEST_MAX_WORKERS || '' }}");
    for (const job of ["portability-cross-platform", "portability-timing", "measure-full-portability"]) {
      expect(parsed.jobs?.[job]?.env?.VITEST_MAX_WORKERS, job).toBe("");
    }
  });

  it("times each CI test job and reports its advisory budget after the tests", async () => {
    const workflow = await read("ci.yml");
    const jobs = [
      ["unit", "unit", "unit", "unit-${{ matrix.shard }}"],
      ["integration", "integration", "integration", "integration-${{ matrix.shard }}"],
      ["e2e", "e2e", "e2e", "e2e-${{ matrix.shard }}"],
    ] as const;

    for (const [jobName, tier, projectSet, ciJob] of jobs) {
      const steps = jobValue(workflow, jobName).steps;
      expect(Array.isArray(steps)).toBe(true);
      const ordered = steps as Array<Record<string, unknown>>;
      expect(ordered.at(0)?.name, jobName).toBe("Start test budget clock");
      expect(ordered.at(0)?.run, jobName).toContain("$(date +%s)");
      expect(ordered.at(0)?.run, jobName).not.toContain("%N");
      const report = ordered.at(-1);
      expect(report?.name, jobName).toBe("Report test budget");
      expect(report?.run, jobName).toContain(`--tier ${tier}`);
      expect(report?.run, jobName).toContain(`--project-set ${projectSet}`);
      expect(report?.run, jobName).toContain(`--ci-job "${ciJob}"`);
      expect(report?.run, jobName).toContain("--started-at-seconds");
    }
  });

  it("retains unit durations and timeout metadata even when tests fail", async () => {
    const unit = jobValue(await read("ci.yml"), "unit");
    expect(unit.permissions).toMatchObject({ contents: "read", actions: "write" });
    const steps = unit.steps as Array<Record<string, unknown>>;
    const test = steps.find((step) => step.id === "test");
    expect(test?.run).toContain("--reporter=default");
    expect(test?.run).toContain("--reporter=github-actions");
    expect(test?.run).toContain("--reporter=json");
    expect(test?.run).toContain("--outputFile=unit-test-report.json");
    const upload = steps.find((step) => step.name === "Upload unit test report");
    expect(upload?.uses).toMatch(/^actions\/upload-artifact@/u);
    expect(upload?.if).toBe("${{ !cancelled() }}");
    expect(upload?.with).toMatchObject({
      name: "unit-test-report-${{ matrix.node.label }}-${{ matrix.shard }}",
      path: "packages/arc-framework/unit-test-report.json",
      "if-no-files-found": "error",
    });
    expect(steps.at(-1)?.name).toBe("Report test budget");
  });

  it("runs four E2E shards from the declaration forecast", async () => {
    const workflow = await read("ci.yml");
    const e2e = jobValue(workflow, "e2e");
    expect(e2e.name).toBe("E2E Tests (${{ matrix.shard }})");
    expect(e2e.strategy).toEqual({ "fail-fast": false, matrix: { shard: [1, 2, 3, 4] } });
    const steps = e2e.steps as Array<Record<string, unknown>>;
    const runs = steps.map((step) => step.run)
      .filter((run): run is string => typeof run === "string" && run.includes("run-ci-checks.mjs run e2e test"));
    expect(runs).toEqual(["node --import tsx scripts/run-ci-checks.mjs run e2e test --shard ${{ matrix.shard }}"]);
    expect(steps.some((step) => typeof step.run === "string" && step.run.includes("--exclude"))).toBe(false);
  });

  it("runs four integration shards from the declaration forecast", async () => {
    const workflow = await read("ci.yml");
    const integration = jobValue(workflow, "integration");

    expect(integration.name).toBe("Integration Tests (${{ matrix.shard }})");
    expect(integration.strategy).toEqual({ "fail-fast": false, matrix: { shard: [1, 2, 3, 4] } });

    const steps = integration.steps;
    expect(Array.isArray(steps)).toBe(true);
    const runs = (steps as Array<Record<string, unknown>>)
      .map((step) => step.run)
      .filter((run): run is string => typeof run === "string" && run.includes("run-ci-checks.mjs run integration test"));
    expect(runs).toEqual(["node --import tsx scripts/run-ci-checks.mjs run integration test --shard ${{ matrix.shard }}"]);
  });

  it("provisions Node before the classifier hashes the code tree", async () => {
    const workflow = await read("ci.yml");
    const classifySteps = jobValue(workflow, "classify").steps;
    expect(Array.isArray(classifySteps)).toBe(true);

    const steps = classifySteps as Array<Record<string, unknown>>;
    const setupNodeIndex = steps.findIndex(
      (step) => typeof step.uses === "string" && step.uses.startsWith("actions/setup-node@"),
    );
    const classifierIndex = steps.findIndex((step) => step.id === "c");

    expect(setupNodeIndex).toBeGreaterThanOrEqual(0);
    expect(classifierIndex).toBeGreaterThan(setupNodeIndex);
  });

  it("gives recorded integration field runs complete repository history", async () => {
    const workflow = await read("ci.yml");
    const integrationSteps = jobValue(workflow, "integration").steps;
    expect(Array.isArray(integrationSteps)).toBe(true);

    const checkout = (integrationSteps as Array<Record<string, unknown>>).find(
      (step) => typeof step.uses === "string" && step.uses.startsWith("actions/checkout@"),
    );
    expect(checkout).toMatchObject({
      with: {
        "fetch-depth": 0,
        "persist-credentials": false,
      },
    });
  });

  it("keeps the Linux portability check executor-neutral and non-matrix", async () => {
    const workflow = await read("ci.yml");
    const portability = jobValue(workflow, "portability");
    expect(portability.name).toBe("Portability (concurrency guards) (linux)");
    expect(portability).not.toHaveProperty("strategy");

    const crossPlatform = jobValue(workflow, "portability-cross-platform");
    expect(crossPlatform.strategy).toMatchObject({
      matrix: { os: ["windows-latest", "macos-latest"] },
    });
  });

  it("contains Actions spend while retaining explicit and bounded portability coverage", async () => {
    const workflow = await read("ci.yml");
    expect(workflow).toContain("push:\n    branches: [main]");
    // Weekly cross-platform cron — a post-merge backstop now that PR runs never
    // fire the hosted Windows/macOS pair, so the multiplier cost is negligible.
    expect(workflow).toContain("schedule:\n    - cron: '17 8 * * 1'");
    expect(workflow).toContain("os: [windows-latest, macos-latest]");
    // The relevance classifier stays live (fail-safe machinery included) even
    // though pull-request runs no longer fire the hosted Windows/macOS pair.
    expect(workflow).toContain('echo "::error::portability classifier failed"');
    expect(workflow).toContain('echo "::error::invalid portability classifier output: $portability_target"');
    // The pair fires only on the weekly schedule or an explicit dispatch
    // opt-in, so PR synchronizes never bill hosted-runner multipliers.
    expect(jobValue(workflow, "portability-cross-platform").if).toBe(
      "${{ needs.setup.result == 'success' && ((github.event_name == 'workflow_dispatch' && !inputs.portability_timing_only && " +
        "(inputs.run_portability_pair || inputs.portability_files)) || github.event_name == 'schedule') }}",
    );
    expect(jobValue(workflow, "portability-cross-platform").needs).toBe("setup");
    const triggers = (load(workflow) as { on?: Record<string, unknown> }).on;
    expect(triggers?.workflow_dispatch).toMatchObject({
      inputs: { run_portability_pair: { type: "boolean", default: false } },
    });
    const targetedJob = JSON.stringify(jobValue(workflow, "portability-cross-platform"));
    expect(targetedJob).not.toContain("needs.classify.outputs.weight");
    expect(targetedJob).not.toContain("github.event_name == 'pull_request'");
  });

  it("measures the timing suites first on a VM of their own on each platform, after logging its load", async () => {
    const workflow = await read("ci.yml");
    const diagnostic = jobValue(workflow, "portability-timing");
    expect(diagnostic.if).toBe("${{ needs.setup.result == 'success' && ((github.event_name == 'workflow_dispatch' && " +
      "(inputs.run_portability_pair || inputs.run_full_portability_pair || inputs.portability_timing_only)) || " +
      "github.event_name == 'schedule') }}");
    expect(diagnostic.needs).toBe("setup");
    const main = jobValue(await read("full-portability.yml"), "full-portability-timing");
    expect(main).not.toHaveProperty("needs");
    for (const timing of [diagnostic, main]) {
      expect(timing["runs-on"]).toBe("${{ matrix.os }}");
      expect(timing.strategy).toEqual({ "fail-fast": false, matrix: { os: ["windows-latest", "macos-latest"] } });
      const steps = timing.steps as { id?: string; name?: string; if?: string; run?: string; env?: Record<string, string> }[];
      const measure = steps.findIndex((step) => step.id === "measure");
      expect(steps[measure]?.run?.split(" ").slice(0, 7)).toEqual([
        "npm", "run", "test:file", "--",
        "packages/arc-framework/__tests__/integration/store-ref-timing.test.ts",
        "packages/arc-framework/__tests__/integration/store-ref-projection-timing.test.ts",
        "--maxWorkers=1",
      ]);
      expect(steps[measure]?.env).toMatchObject({ ARC_E2E_SKIP_BUILD: "1", ARC_STORE_BURSTS: "1" });
      expect(steps.findIndex((step) => step.run?.startsWith("npm run test:"))).toBe(measure);
      expect(steps.slice(measure - 2, measure)).toMatchObject([
        { name: "Log VM load", if: "${{ runner.os == 'Windows' }}", run: expect.stringContaining("Win32_Processor") },
        { name: "Log VM load", if: "${{ runner.os == 'macOS' }}", run: expect.stringContaining("vm_stat") },
      ]);
    }
    const sharded = JSON.stringify(jobValue(workflow, "portability-cross-platform"));
    expect(sharded).not.toContain("store-ref-timing.test.ts");
    const profile = (diagnostic.steps as { id?: string; env?: Record<string, string> }[])
      .find((step) => step.id === "measure")?.env?.ARC_STORE_PROFILE;
    expect(profile).toBe("${{ github.event_name == 'workflow_dispatch' && (inputs.portability_timing_only || !inputs.run_full_portability_pair) && '1' || '' }}");
  });

  it("admits diagnostic full portability dispatches and runs main's whole suite nightly", async () => {
    const ci = await read("ci.yml");
    const full = await read("full-portability.yml");
    expect(jobValue(ci, "measure-full-portability")).toMatchObject({
      if: "${{ github.event_name == 'workflow_dispatch' && inputs.run_full_portability_pair && !inputs.portability_timing_only }}",
      needs: "setup",
    });
    expect(jobValue(ci, "ci_ok").needs).not.toContain("measure-full-portability");
    expect(load(full)).toMatchObject({
      on: { schedule: [{ cron: "17 9 * * *" }], workflow_dispatch: null },
      concurrency: { group: "full-portability-${{ github.ref }}", "cancel-in-progress": false },
    });
    expect(Object.keys((load(full) as { on: Record<string, unknown> }).on)).toEqual(["schedule", "workflow_dispatch"]);
    expect(ci).toContain("group: ${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}");
  });

  it("selects workflow lint when a local action changes", async () => {
    const checks = load(await readRepositoryFile(".arc/system/arc-checks.yml"));
    expect(checks).toMatchObject({
      checks: { "lint:workflows": { gate: "commit", inputs: expect.arrayContaining([".github/actions/**"]) } },
    });
  });

  it("keeps the public review CLI inside the published graph", async () => {
    const tsup = await readFile(resolve(root, "packages/arc-framework/tsup.config.ts"), "utf8");
    const productionRegistry = await readFile(
      resolve(root, "packages/arc-framework/src/production-schema-registry.ts"),
      "utf8",
    );
    const manifest = JSON.parse(await readFile(resolve(root, "packages/arc-framework/package.json"), "utf8")) as {
      files: string[];
      scripts?: Record<string, string>;
    };
    expect(tsup).toContain('entry: ["src/cli.ts"]');
    expect(productionRegistry).toContain("registerReviewDomainSchemas");
    expect(productionRegistry).toContain("registerDeliveryDomainSchemas");
    expect(productionRegistry).toContain("registerDeliveryAuthoringSchemas");
    expect(productionRegistry).toContain("registerSessionEnvelopeSchemas");
    expect(productionRegistry).toContain("registerDecomposeSchemas");
    const compactRegistry = productionRegistry.replace(/\s+/gu, " ");
    expect(compactRegistry).toContain(
      "registerCheckDeclarationSchemas(registerSchemaCommandSchemas(registerCutMapSchemas(registerDecomposeSchemas(registerSessionEnvelopeSchemas(registerDeliveryAuthoringSchemas( "
      + "registerDeliveryDomainSchemas(registerReviewDomainSchemas(createKernelRegistry())), ))))));",
    );
    expect(tsup).not.toMatch(/entry:[^\n]*review-gate/u);
    expect(manifest.files).not.toContain("src");
    const rootManifest = JSON.parse(await readRepositoryFile("package.json")) as { scripts: Record<string, string> };
    expect(Object.keys(rootManifest.scripts).some((name) => name.startsWith("review-gate:"))).toBe(false);
    expect(manifest.scripts?.["review-gate:await"]).toBeUndefined();
  });

  it("pins the focused ARC contract slice and light-only CI invocation", async () => {
    const packageManifest = JSON.parse(await readRepositoryFile("packages/arc-framework/package.json")) as {
      scripts: Record<string, string>;
    };
    const rootManifest = JSON.parse(await readRepositoryFile("package.json")) as {
      scripts: Record<string, string>;
    };
    expect(packageManifest.scripts["test:arc-contracts"]).toBe(
      "node --import tsx src/scripts/run-local-test-tier.ts arc-contracts",
    );
    expect(rootManifest.scripts["test:arc-contracts"]).toBe(
      "npm run test:arc-contracts -w packages/arc-framework --",
    );

    const workflow = await read("ci.yml");
    const lintSteps = jobValue(workflow, "lint-typecheck").steps;
    expect(Array.isArray(lintSteps)).toBe(true);
    const focused = (lintSteps as Array<Record<string, unknown>>)
      .filter((step) => step.id === "arc-contracts");
    expect(focused).toEqual([{ id: "arc-contracts", if: "${{ needs.classify.outputs.weight == 'light' }}",
      run: "node --import tsx scripts/run-ci-checks.mjs run lint-typecheck arc-contracts" }]);

    const unitCondition = "${{ !inputs.portability_timing_only && !cancelled() && needs.classify.result == 'success' && " +
      "needs.classify.outputs.duplicate_push != 'true' && (needs.classify.outputs.weight != 'light' || " +
      "github.event_name == 'workflow_dispatch' || github.event_name == 'schedule') && needs.setup.result == 'success' }}";
    expect(jobValue(workflow, "unit").if).toBe(unitCondition);
    const broadSuiteCondition = "${{ !cancelled() && needs.setup.result == 'success' && needs.build.result == 'success' && " +
      "((github.event_name == 'pull_request' && needs.classify.outputs.lane == 'reviewed' && " +
      "needs.classify.outputs.weight != 'light') || github.event_name == 'workflow_dispatch' || github.event_name == 'schedule') }}";
    const integrationTarget = "needs.classify.outputs.integration_target == 'true'";
    const contentSuiteCondition = broadSuiteCondition.replace(
      "needs.classify.outputs.weight != 'light')",
      `(needs.classify.outputs.weight != 'light' || ${integrationTarget}))`,
    );
    expect(jobValue(workflow, "e2e").if).toBe(contentSuiteCondition);
    expect(jobValue(workflow, "portability").if).toBe(broadSuiteCondition.replace(" || github.event_name == 'schedule'", ""));
    // Both suites read content outside the verified code tree, and the shared target also requests their build.
    expect(jobValue(workflow, "integration").if).toBe(broadSuiteCondition.replace(
      "needs.classify.outputs.weight != 'light')",
      `(needs.classify.outputs.weight != 'light' || ${integrationTarget}))`,
    ));
    // The store suites run by reach on a pull request and in full on every push to main, which needs the build too.
    expect(jobValue(workflow, "store").if).toBe(broadSuiteCondition.replace(
      "needs.classify.outputs.weight != 'light')",
      `(needs.classify.outputs.weight != 'light' || ${integrationTarget}))`,
    ).replace(" || github.event_name == 'workflow_dispatch'", " || github.event_name == 'push' || github.event_name == 'workflow_dispatch'"));
    expect(jobValue(workflow, "build").if).toBe("${{ !inputs.portability_timing_only && !cancelled() && needs.classify.result == 'success' && " +
      "needs.classify.outputs.duplicate_push != 'true' && (needs.classify.outputs.weight != 'light' || " +
      `${integrationTarget} || github.event_name == 'push' || github.event_name == 'workflow_dispatch' || ` +
      "github.event_name == 'schedule') && needs.setup.result == 'success' }}");
  });

  it("parses every workflow and pins every external action", async () => {
    const names = (await readdir(resolve(root, ".github/workflows"))).filter((name) => /\.ya?ml$/u.test(name));
    for (const name of names) {
      const workflow = await read(name);
      expect(() => load(workflow), name).not.toThrow();
      for (const action of workflow.matchAll(/^\s*-\s+uses:\s+([^\s#]+)/gmu)) {
        if (action[1]?.startsWith("./")) continue;
        expect(action[1], `${name}: ${action[1]}`).toMatch(/@[0-9a-f]{40}$/u);
      }
    }
  });

  it("retains only the lane attestation from the retired review-gate family", async () => {
    const names = (await readdir(resolve(root, ".github/workflows"))).filter((name) => /\.ya?ml$/u.test(name));
    expect(names.filter((name) => name.startsWith("review-gate"))).toEqual([]);
    expect(names).toContain("arc-lane-attestation.yml");
    // The clearance producer and its required status retired together — a surviving
    // producer with no requirement is harmless, but a requirement with no producer
    // blocks every pull request permanently.
    expect(names).not.toContain("arc-clearance.yml");
  });

  it("assembles a provisional candidate only after authoritative review settlement", async () => {
    const [packaged, project, packagedRules, projectRules] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md"),
      readRepositoryFile(".arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md"),
      readRepositoryFile("packages/arc-framework/arc/system/rules/DEV-RULES.ARC.md"),
      readRepositoryFile(".arc/system/rules/DEV-RULES.ARC.md"),
    ]);
    expect(project).toBe(packaged);
    expect(projectRules).toBe(packagedRules);
    expect(packagedRules).toMatch(softWrappedPattern(/sole\s+bounded\s+exception[\s\S]*provisional\s+integration\s+candidate/iu));
    expect(packagedRules).toMatch(softWrappedPattern(/implementation\s+fix\s+still\s+requires\s+its\s+structured\s+approval\s+gate/iu));
    expect(packagedRules).toMatch(softWrappedPattern(/finding-driven\s+fix,\s+the\s+complete-set\s+disposition\s+approval\s+is\s+that\s+gate/iu));
    expect(packagedRules).toMatch(softWrappedPattern(/exact-head\s+integration\s+authorization/iu));

    const candidate = sectionBetween(
      packaged,
      "## Phase 2: Compose, archive, ship",
      "### 10) Behind-base reconcile gate and merge",
    );
    expect(candidate).toContain("`review-settled`");
    expect(candidate).toMatch(softWrappedProse("candidate-entry state"));
    expect(candidate).toMatch(softWrappedProse("never merge readiness"));
    expect(candidate).toMatch(softWrappedPattern(/raw\s+local\s+clean\s+report[\s\S]*unattested/iu));
    expect(candidate).toMatch(softWrappedPattern(/canonical\s+settled\s+WU\s+change\s+set[\s\S]*completed\s+task\s+outcomes/u));
    expect(candidate).toMatch(softWrappedPattern(/spec\s+intent\s+and\s+non-goals[\s\S]*success-criteria\s+disposition/u));
    expect(candidate).toMatch(softWrappedProse("verification evidence"));
    expect(candidate).toMatch(softWrappedPattern(/alignment\s+disagreement|failed\s+quality\s+gate|base\s+conflict|unexpected\s+state/u));
    expect(candidate).toMatch(softWrappedProse("Recompose its exact target"));
    expect(candidate).toMatch(softWrappedPattern(/pre-composition\s+direction[\s\S]*not\s+prospective\s+merge\s+authority/u));
    expect(candidate).not.toMatch(softWrappedProse("Stop before composition begins"));
    expect(candidate).not.toMatch(softWrappedProse("proceed to commit + sweep + push"));
  });

  it("keeps composition public and delegates final evidence rendering to the checkpoint", async () => {
    const packaged = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md",
    );
    const releaseNotes = sectionBetween(
      packaged,
      "### 5) Compose Release Notes Entry",
      "### 6) Compose Completion Notes",
    );
    expect(releaseNotes).toMatch(softWrappedPattern(/shipped\s+reader\/operator-visible\s+outcomes/u));
    expect(releaseNotes).toMatch(softWrappedPattern(/WU\s+names\s+or\s+slugs[\s\S]*task\s+or\s+phase\s+references[\s\S]*branches/u));
    expect(releaseNotes).toMatch(softWrappedPattern(/roadmap\s+pointers[\s\S]*internal\s+review\s+or\s+provider\s+machinery/u));
    expect(releaseNotes).toMatch(softWrappedProse("planned-but-unshipped work"));
    expect(releaseNotes).toMatch(softWrappedPattern(/publicly\s+supported\s+review\s+concepts\s+and\s+configuration[\s\S]*shipped\s+outcome/iu));
    expect(releaseNotes).toContain("`### <Category>`");
    expect(releaseNotes).toMatch(softWrappedPattern(/dash\s+and\s+one\s+space[\s\S]*continuation\s+lines\s+at\s+least\s+two\s+spaces/u));
    expect(releaseNotes).toMatch(softWrappedPattern(/Infrastructure[\s\S]*externally\s+meaningful[\s\S]*operational\s+change/u));
    expect(releaseNotes).toMatch(softWrappedPattern(/`### Breaking Changes`[\s\S]*affected\s+stability\s+contract[\s\S]*migration/u));

    const completionNotes = sectionBetween(
      packaged,
      "### 6) Compose Completion Notes",
      "### 7) Save completion content and remove the review copy",
    );
    expect(completionNotes).toMatch(softWrappedPattern(/delivered\s+scope[\s\S]*material\s+deviations\s+or\s+supersessions/u));
    expect(completionNotes).toMatch(softWrappedProse("verified evidence"));
    expect(completionNotes).toMatch(softWrappedPattern(/never\s+repeat[\s\S]*(?:task\s+list|git\s+history)/iu));

    const finalGate = sectionBetween(
      packaged,
      "### 10) Behind-base reconcile gate and merge",
      "### 11) Post-merge worktree cleanup",
    );
    expect(finalGate).toContain("payload.interlockSurface.machineEvidence.text");
    expect(finalGate).toMatch(softWrappedPattern(/approved\s+responses[\s\S]*already\s+performed[\s\S]*not\s+re-approved/iu));
    expect(finalGate).not.toMatch(softWrappedProse("exact candidate-tail diff"));
  });

  it("discloses the applicability calls, dispositions, and narrowed tail diff at the merge stop", async () => {
    const [packaged, project] = await Promise.all([
      readRepositoryFile(
        "packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md",
      ),
      readRepositoryFile(".arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md"),
    ]);
    expect(project).toBe(packaged);

    const finalGate = sectionBetween(
      packaged,
      "### 10) Behind-base reconcile gate and merge",
      "### 11) Post-merge worktree cleanup",
    );
    const interlock = finalGate.slice(finalGate.lastIndexOf("`integration-interlock`"));
    const tailDiff = indexOfSoftWrappedProse(interlock, "candidate-tail diff");
    const readerNotes = indexOfSoftWrappedProse(interlock, "Release Notes entry and Completion Notes", tailDiff);
    expect(tailDiff).toBeGreaterThan(-1);
    expect(readerNotes).toBeGreaterThan(tailDiff);
    expect(interlock).toMatch(softWrappedProse("named rather than diffed"));
    expect(interlock).toMatch(softWrappedProse("review applicability calls and targeted verification"));
    expect(interlock).toMatch(softWrappedProse("approved responses already performed there and the final dispositions carried by the checkpointed settlement plan"));
    expect(interlock).not.toMatch(softWrappedProse("proposed final dispositions"));
    expect(interlock).not.toMatch(softWrappedProse("applies final dispositions"));
    expect(finalGate).toMatch(softWrappedProse("Re-enter status once over the checkpointed head, in Step 2's status scope, and surface its `hostReview`"));
    expect(interlock).toMatch(softWrappedProse("the Owner direction obtained for any `hostReview` blocker"));

    const reviewCoordination = sectionBetween(
      packaged,
      "### 3) Confirm review coordination",
      "### 4) Spec-presence + alignment checks",
    );
    expect(reviewCoordination).toMatch(softWrappedProse("approved no-action record-only set"));
    expect(reviewCoordination).toMatch(softWrappedProse("cannot remain merely proposed"));
  });

  it("covers Errand merge lanes and already-merged cleanup", async () => {
    const packaged = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md",
    );
    const prResolution = sectionBetween(
      packaged,
      "3. **Resolve the Errand PR**",
      "4. **Enter the open PR.**",
    );
    expect(prResolution).toContain("arc review change-request resolve --head-ref");
    expect(prResolution).toMatch(/`merged-at-head \/ complete`[\s\S]*Complete/u);
    expect(prResolution).toContain("`closed-unmerged / reopen-change-request`");

    const terminal = sectionBetween(packaged, "5. **Settle the final head.**", "7. **Leave");
    expect(terminal.match(/arc errand merge <slug> - --json/gu)).toHaveLength(1);
    expect(terminal).toMatch(/errandMergeRequest[\s\S]*integration-interlock[\s\S]*arc errand merge/iu);
    expect(terminal).toMatch(softWrappedPattern(/approval\s+authorizes[\s\S]*bounded\s+exact-head\s+wait/iu));
    expect(terminal).toMatch(softWrappedPattern(/green\s+\|\s+not-required\s+\/\s+complete[\s\S]*pass\s+`errandMergeRequest`\s+unchanged/iu));
    expect(terminal).toMatch(softWrappedPattern(/pending\s+\/\s+await[\s\S]*exact\s+`errandMergeRequest`/iu));
    expect(terminal).toMatch(softWrappedPattern(/awaiting-checks\s+\/\s+retry[\s\S]*exact\s+continuation/iu));
    expect(terminal).toMatch(/reconcile-base[\s\S]*reconcile-regenerable[\s\S]*supplied\s+remedy/iu);
    expect(terminal).toMatch(softWrappedPattern(/applicability-judgment-required[\s\S]*fresh\s+integration\s+approval/iu));
    expect(terminal).toMatch(softWrappedPattern(/arc merge lock release -[\s\S]*separate\s+operation\s+authorizes\s+no\s+merge/iu));
    expect(terminal).not.toContain("gh pr merge");
    expect(terminal.match(/arc review checks await/gu)).toHaveLength(1);
    expect(terminal).toContain("--repository <approvedTarget.repository>");
    expect(terminal).toContain("--pull-request <approvedTarget.pullRequest>");
    expect(terminal).toContain("--head-sha <approvedTarget.headSha>");
    expect(terminal).not.toContain("--timeout-ms");
    expect(terminal).not.toContain("arc merge lock hold");

    const complete = sectionBetween(packaged, "### Complete");
    expect(complete).toMatch(
      softWrappedPattern(/arc errand close <slug> --json[\s\S]*finalizes\s+the\s+exact\s+v3\s+identity\s+tail[\s\S]*reaps\s+refs[\s\S]*removes\s+nothing\s+from\s+an\s+inbox/iu),
    );
    expect(complete).toMatch(
      softWrappedPattern(/conversation[\s\S]*exact\s+next\s+Errand[\s\S]*takes\s+precedence\s+over\s+`nextOffer`[\s\S]*no\s+additional\s+completion\s+offer/iu),
    );
    expect(complete).toContain("**Post-leave merge.**");
    expect(complete).toMatch(softWrappedProse("identity's owning open or materialize driver"));
    expect(complete).toContain("Exact replay is");

    const leave = sectionBetween(packaged, "7. **Leave", "### Ship — partial protection");
    expect(packaged.match(/arc errand leave <slug>/gu)).toHaveLength(1);
    expect(terminal).not.toContain("arc errand leave <slug>");
    expect(leave).toMatch(softWrappedPattern(/session\s+is\s+ending[\s\S]*moving\s+machines/iu));
    expect(leave).toMatch(
      softWrappedPattern(/Do\s+not\s+leave[\s\S]*change\s+request\s+is\s+open[\s\S]*ordinary\s+next-Errand\s+queue\s+advancement/iu),
    );
    expect(leave).toMatch(
      softWrappedPattern(/another\s+Errand\s+must\s+land\s+before\s+the\s+current\s+one\s+can\s+complete[\s\S]*restoration\s+checkout[\s\S]*Never\s+open\s+a\s+different\s+Errand\s+from\s+an\s+active\s+transient/iu),
    );
  });

  it("arms no auto-merge from the planning classifier", async () => {
    const paths = {
      errand: "system/workflows/arc/supplemental/run-errand.md",
      setup: "system/workflows/arc/supplemental/setup-merge-gate.md",
      readme: "reference/templates/arc/merge-gate/README.md",
      codeowners: "reference/templates/arc/merge-gate/CODEOWNERS",
      initial: "system/workflows/arc/initial-setup/01_verify-and-configure.md",
      strategy: "reference/strategies/arc/strategy-work-organization.md",
      integration: "reference/strategies/arc/strategy-integration.md",
    };
    const entries = await Promise.all(Object.entries(paths).map(async ([name, path]) => {
      const packaged = await readRepositoryFile(`packages/arc-framework/arc/${path}`);
      const project = await readRepositoryFile(`.arc/${path}`);
      expect(project, name).toBe(packaged);
      return [name, packaged] as const;
    }));
    const documents = Object.fromEntries(entries);

    expect(documents.errand).not.toContain("arc review planning-lane");
    expect(documents.errand).toContain("arc errand merge <slug> - --json");
    expect(documents.errand).not.toContain("gh pr merge");
    expect(documents.errand).toMatch(softWrappedPattern(
      /Continue\s+only\s+from\s+a\s+`clean`\s+or\s+`reconcile`\s+verdict[^.]*whose\s+`headOid`\s+equals\s+the\s+exact\s+Errand\s+head;\s+an\s+`unavailable`\s+verdict\s+stops/u,
    ));
    expect(documents.errand).not.toMatch(/healthy\s+reading/u);
    const arming = /before\s+arming|ARC\s+arms|arms\s+auto-merge|never\s+arms|armed\s+by\s+ARC|arming\s+and\s+merge\s+authorities|and\s+is\s+not\s+armed/iu;
    for (const name of ["setup", "readme", "codeowners", "initial"] as const) {
      expect(documents[name], name).not.toMatch(arming);
    }
    expect(documents.setup).not.toContain("arc review planning-lane");
    expect(documents.initial).not.toMatch(/canonical\s+classifier/iu);
    expect(documents.setup).toMatch(softWrappedPattern(/procedural\s+boundary[\s\S]*never\s+infer\s+merge\s+safety/iu));
    expect(documents.readme).toMatch(softWrappedProse("so the integration interlock is the procedural boundary"));
    expect(documents.initial).toMatch(softWrappedPattern(/Draft-state\s+merge\s+lock[\s\S]*merge\.lock:\s*draft/iu));
    expect(documents.initial).toMatch(softWrappedProse("the integration interlock remains the merge authority"));
    expect(documents.integration).toMatch(/merge\.lock:\s*draft/iu);
    expect(documents.integration).toMatch(softWrappedPattern(/never\s+infer\s+merge\s+safety\s+from\s+agent-layer\s+discipline\s+alone/iu));
  });

  it("uses typed procedures for the late authoritative base-reconcile mutation site", async () => {
    const [packageIntegration, instanceIntegration] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md"),
      readRepositoryFile(".arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md"),
    ]);
    expect(packageIntegration).toBe(instanceIntegration);
    expect(packageIntegration).not.toContain("git fetch origin {base-branch}");
    expect(packageIntegration).not.toContain("rev-list --left-right --count");
    expect(packageIntegration).not.toContain("git merge --no-edit origin/{base-branch}");

    const gate = sectionBetween(
      packageIntegration,
      "### 10) Behind-base reconcile gate and merge",
      "### 11) Post-merge worktree cleanup",
    );
    expect(packageIntegration.match(/arc base drift --json/gu)?.length ?? 0)
      .toBeGreaterThan(gate.match(/arc base drift --json/gu)?.length ?? 0);
    const checkpoint = gate.indexOf("arc integrate checkpoint {name}");
    const baseMerge = indexOfSoftWrappedProse(gate, "checkpoint's supplied `remedy.argv` unchanged");
    const reconcile = gate.indexOf("arc wu reconcile {name} --apply --json");
    const merge = gate.indexOf("arc integrate merge {name} --checkpoint {payload.checkpointHandle}");
    expect(reconcile).toBeGreaterThan(-1);
    expect(checkpoint).toBeGreaterThan(reconcile);
    expect(baseMerge).toBeGreaterThan(checkpoint);
    expect(merge).toBeGreaterThan(baseMerge);
    expect(gate).not.toContain("arc review status --target '{targetRef}'");
    expect(gate).toMatch(softWrappedPattern(/checkpoint\s+now\s+owns\s+Candidate\s+applicability,[\s\S]*review\s+status/u));
    expect(gate).toContain("`base-moved / rerun-checkpoint`");
    expect(gate).not.toContain("arc review checks await");
    expect(gate).toMatch(softWrappedProse("keeps the checkpoint and draft lock"));
    expect(gate).toContain("`payload.observationKind`");
    expect(gate).toContain("`payload.diagnosticFailures`");
    expect(gate).toContain("`payload.detail`");
    expect(gate).toContain("`payload.retry.argv`");
    expect(gate).toMatch(softWrappedProse("Do not re-invoke recursively"));
    expect(gate).not.toMatch(softWrappedProse("re-invokes this same command immediately"));
    expect(gate).not.toContain("payload.elapsedMs");
    expect(gate).not.toMatch(softWrappedProse("returned deadline"));
    expect(gate).not.toMatch(softWrappedProse("otherwise render `None`"));
    expect(gate).not.toMatch(softWrappedProse("exact-head mutability action"));
    expect(gate).toMatch(softWrappedPattern(/no\s+applicability\s+or\s+review\s+judgment\s+before\s+the\s+checkpoint\s+classifies/iu));
    expect(gate).not.toContain("git merge --no-edit");
    expect(gate).not.toContain("gh pr merge");
  });

  it("dispatches every exact-base merge result before a later fire point", async () => {
    const packaged = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md",
    );
    const gate = sectionBetween(
      packaged,
      "### 10) Behind-base reconcile gate and merge",
      "### 11) Post-merge worktree cleanup",
    );
    const actions = {
      merged: "run-quality-gates",
      "skipped-clean": "continue-reconcile",
      "base-moved": "rerun-checkpoint",
      "head-moved": "rerun-checkpoint",
      "head-contained-by-base": "rerun-checkpoint",
      conflict: "stop",
      "regenerable-refused": "stop",
      blocked: "stop",
    } satisfies Record<BaseMergeResult["state"], BaseMergeResult["nextAction"]>;

    for (const [state, nextAction] of Object.entries(actions)) {
      expect(gate).toContain(`\`${state} / ${nextAction}\``);
    }
    const stop = gate.search(
      softWrappedPattern(/`blocked \/ stop`,\s+`conflict \/ stop`,\s+and\s+`regenerable-refused \/ stop`\s+stop\s+before\s+every\s+later\s+fire\s+point/u),
    );
    expect(stop).toBeGreaterThan(-1);
    expect(gate.indexOf("`push-interlock`", stop)).toBeGreaterThan(stop);
  });

  it("gates and pushes only a successfully merged Errand reconcile", async () => {
    const packaged = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md",
    );
    const terminal = sectionBetween(packaged, "6. **Run the approved terminal operation.", "7. **Leave");
    const actions = {
      merged: "run-quality-gates",
      "skipped-clean": "continue-reconcile",
      "base-moved": "rerun-checkpoint",
      "head-moved": "rerun-checkpoint",
      "head-contained-by-base": "rerun-checkpoint",
      conflict: "stop",
      "regenerable-refused": "stop",
      blocked: "stop",
    } satisfies Record<BaseMergeResult["state"], BaseMergeResult["nextAction"]>;

    for (const [state, nextAction] of Object.entries(actions)) {
      expect(terminal).toContain(`\`${state} / ${nextAction}\``);
    }
    expect(terminal).toMatch(softWrappedPattern(/merged\s+\/\s+run-quality-gates`[\s\S]*arc check new-head --from <pre-merge head>[\s\S]*pushes[\s\S]*Step 4/iu));
    expect(terminal).toMatch(softWrappedPattern(/skipped-clean\s+\/\s+continue-reconcile[\s\S]*without\s+gates\s+or\s+push/iu));
    expect(terminal).toMatch(softWrappedPattern(/conflict\s+\/\s+stop[\s\S]*blocked\s+\/\s+stop[\s\S]*explanation\s+and\s+stop/iu));
  });

  it("passes the exact approved Errand target to release-only lock transition", async () => {
    const packaged = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md",
    );
    const releaseOnly = sectionBetween(
      packaged,
      "After approval, apply the approved final dispositions and channel settlements.",
      "6. **Run the approved terminal operation.",
    );
    expect(releaseOnly).toContain("`schemaVersion: 1`");
    expect(releaseOnly).toContain("`treeRoot`");
    expect(releaseOnly).toContain("`target: { repository, pullRequest, headSha }`");
    expect(releaseOnly).toContain('`vehicle: { kind: "errand", slug }`');
    expect(releaseOnly).toMatch(softWrappedProse("Pass `releaseRequest` as JSON stdin to `arc merge lock release -`"));
  });

  it("keeps verification applicability vocabulary aligned with the typed input schema", () => {
    for (const applicability of ["targeted", "focused", "full"] as const) {
      assertSchemaAccepts(RespondVerifiedFixSchema, {
        applicability,
        verificationEvidenceRefs: ["verification://evidence"],
      });
    }
    assertSchemaRefuses(RespondVerifiedFixSchema, {
      applicability: "complete",
      verificationEvidenceRefs: ["verification://evidence"],
    });
  });

  it("limits handoff session-notes overrides to discretionary planning and execution phases", async () => {
    for (const name of ["session-handoff"] as const) {
      const [packaged, instance] = await Promise.all([
        readRepositoryFile(
          `packages/arc-framework/arc/system/workflows/arc/session-lifecycle/${name}.template.md`,
        ),
        readRepositoryFile(`.arc/system/workflows/arc/session-lifecycle/${name}.md`),
      ]);
      for (const content of [packaged, instance]) {
        expect(content).toMatch(/planning \| execution/u);
        expect(content).toMatch(
          /prepublication\/integration phases cannot be overridden|prepublication` and `integration` are\s+state-determined/iu,
        );
      }
    }
  });

  it("keeps early drift advisory separate from final authoritative reconciliation", async () => {
    const [packageIntegration, instanceIntegration, packageErrand, instanceErrand] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md"),
      readRepositoryFile(".arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md"),
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/run-errand.md"),
      readRepositoryFile(".arc/system/workflows/arc/supplemental/run-errand.md"),
    ]);
    expect(packageIntegration).toBe(instanceIntegration);
    expect(packageErrand).toBe(instanceErrand);
    const reviewSettlement = sectionBetween(
      packageIntegration,
      "### 3) Confirm review coordination",
      "### 4) Spec-presence + alignment checks",
    );
    expect(reviewSettlement).not.toContain("git merge");
    expect(reviewSettlement).toContain("`review-settled`");
    const advisory = indexOfSoftWrappedProse(packageIntegration, "Before spending a hosted pass");
    const finalGate = packageIntegration.indexOf("### 10) Behind-base reconcile gate and merge");
    expect(advisory).toBeGreaterThan(-1);
    expect(packageIntegration.indexOf("arc base drift --json", advisory)).toBeLessThan(finalGate);
    const advisoryText = packageIntegration.slice(advisory, finalGate);
    expect(advisoryText).toMatch(softWrappedProse("authorizes no merge, commit, push, or target recomposition"));
    expect(advisoryText).not.toContain("use an append-only merge");
    expect(indexOfSoftWrappedProse(packageIntegration, "checkpoint's supplied `remedy.argv` unchanged", finalGate)).toBeGreaterThan(finalGate);
    expect(packageIntegration.indexOf("git merge --no-edit {baseOid}")).toBe(-1);

    const errandAdvisoryText = sectionBetween(
      packageErrand,
      "4. **Enter the open PR.**",
      "5. **Settle the final head.**",
    );
    expect(errandAdvisoryText).toMatch(softWrappedProse("authorizes no merge, commit, push, or target recomposition"));
    expect(errandAdvisoryText).not.toContain("use an append-only merge");
  });

  it("preserves checkpoint readiness through an exact-head merge window", async () => {
    const packaged = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md",
    );
    const gate = sectionBetween(
      packaged,
      "### 10) Behind-base reconcile gate and merge",
      "### 11) Post-merge worktree cleanup",
    );
    expect(gate).toContain("payload.interlockSurface.machineEvidence.text");
    expect(gate).toMatch(softWrappedProse("The integration interlock is the sole merge authority"));
    expect(gate).toMatch(softWrappedProse(
      "not an instruction to invoke merge this turn while those checks are pending",
    ));
    expect(gate).toMatch(
      softWrappedPattern(/surfaced\s+required\s+checks\s+as\s+not\s+green[\s\S]*do\s+not\s+invoke\s+merge\s+this\s+turn/iu),
    );
    expect(gate).toMatch(softWrappedProse("No commit or push may occur after `ready`"));
    expect(gate).not.toMatch(softWrappedProse("head mutation returns to the checkpoint"));

    const lifecycleReady = gate.indexOf("payload.interlockSurface.machineEvidence.text");
    const approval = indexOfSoftWrappedProse(gate, "Approve (or redirect)?");
    const merge = gate.lastIndexOf("arc integrate merge {name} --checkpoint");
    expect(lifecycleReady).toBeLessThan(approval);
    expect(approval).toBeLessThan(merge);
  });

  it("resumes archived candidates and refires after saved or appended corrections", async () => {
    const packaged = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md",
    );
    const resume = sectionBetween(packaged, "### 1) Push the branch and open the PR", "`push-interlock` release");
    expect(resume).toMatch(softWrappedPattern(/`shipped`\s+in\s+`completed`;\s+`open`[\s\S]*Step\s+10/u));
    expect(resume).toMatch(softWrappedPattern(/`merged-at-head`[\s\S]*Verify\s+Phase\s+2\s+products[\s\S]*Step\s+10\s+tail/u));
    expect(resume).toContain("`closed-unmerged`");
    expect(resume).toContain("`merged-stale-head`, `ambiguous`, or `blocked`");
    expect(resume).toMatch(softWrappedPattern(/`ambiguous`[\s\S]*emitted\s+remedy\s+text/iu));
    expect(resume).toMatch(softWrappedProse("first incomplete candidate-tail step"));

    const creation = sectionBetween(
      packaged,
      "Invoke `arc review change-request resolve --head-ref",
      "### 2) Review iteration",
    );
    const resolver = creation.indexOf("arc review change-request resolve --head-ref");
    const remoteReplay = creation.indexOf("--require-remote");
    const create = creation.indexOf("gh pr create --base");
    expect(resolver).toBeGreaterThan(-1);
    expect(remoteReplay).toBeGreaterThan(resolver);
    expect(create).toBeGreaterThan(remoteReplay);
    expect(creation).toMatch(softWrappedProse("`closed-unmerged / reopen-change-request`"));
    expect(creation).toMatch(softWrappedProse("pre-create exact-head validation"));
    expect(creation).toContain("load [pull-request-format][pull-request-format]");
    expect(creation).not.toContain("`Local review` field");

    const gate = sectionBetween(
      packaged,
      "### 10) Behind-base reconcile gate and merge",
      "### 11) Post-merge worktree cleanup",
    );
    expect(gate).toMatch(softWrappedProse("requests a composition correction instead of merge authorization"));
    expect(gate).toMatch(softWrappedPattern(/correction\s+into\s+the\s+meta[\s\S]*save\s+it\s+with\s+`arc save`/u));
    expect(gate).toMatch(softWrappedPattern(/appends\s+a\s+commit[\s\S]*never\s+amend/u));
    expect(gate).toMatch(softWrappedPattern(/reruns\s+affected\s+gates\s+and\s+routing[\s\S]*pushes[\s\S]*Rebuild\s+the\s+checkpoint/u));
    expect(gate).toMatch(softWrappedProse("`invalidated / checkpoint` returns to the checkpoint"));
    expect(gate).not.toMatch(softWrappedProse("Any candidate mutation or review action invalidates the checkpoint"));
    expect(gate).not.toMatch(softWrappedProse("authorizes merge only if"));
    expect(gate).not.toMatch(softWrappedProse("If its `headSha` differs"));
  });

  it("dominates every work-unit lifecycle merge command with products and a final interlock", async () => {
    const directory = resolve(root, "packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle");
    const requiredProduct = new Map([
      ["integrate-work-unit.md", "arc integrate checkpoint {name}"],
    ]);
    let commandCount = 0;
    for (const name of (await readdir(directory)).filter((entry) => entry.endsWith(".md"))) {
      const workflow = await readRepositoryFile(`packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/${name}`);
      for (const command of workflow.matchAll(/^\s*(?:gh pr merge|arc integrate merge)[^\n]*/gmu)) {
        commandCount += 1;
        const prefix = workflow.slice(0, command.index);
        const product = requiredProduct.get(name);
        expect(product, `unclassified merge workflow: ${name}`).toBeDefined();
        expect(prefix.lastIndexOf(product ?? "")).toBeGreaterThanOrEqual(0);
        expect(prefix.lastIndexOf("`integration-interlock`")).toBeGreaterThan(prefix.lastIndexOf(product ?? ""));
      }
    }
    expect(commandCount).toBe(1);
  });

  it("lands a decomposition through its terminal batch with no pull request or merge", async () => {
    const decompose = await readRepositoryFile(
      "packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/decompose-work-unit.md",
    );

    expect(decompose).toMatch(softWrappedProse("The terminal batch is the landing"));
    expect(decompose).not.toMatch(/^\s*gh pr (?:create|merge)[^\n]*/gmu);
    expect(decompose).not.toContain("`integration-interlock`");
    expect(decompose).not.toContain("`push-interlock`");
  });

  it("guards the post-merge tail on completion and archival products", async () => {
    const [packageIntegration, instanceIntegration] = await Promise.all([
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md"),
      readRepositoryFile(".arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md"),
    ]);
    expect(packageIntegration).toBe(instanceIntegration);
    const resumeEntry = sectionBetween(
      packageIntegration,
      "### 1) Push the branch and open the PR",
      "`push-interlock` release",
    );
    expect(resumeEntry).toMatch(softWrappedProse("A merged PR proves only that the merge ran"));
    expect(resumeEntry).toMatch(softWrappedProse("Completion Notes"));
    expect(resumeEntry).toMatch(softWrappedPattern(/under\s+`with-integration`,\s+the\s+resolver\s+reports\s+`shipped`\s+in\s+`completed`/iu));
    expect(resumeEntry).toMatch(softWrappedPattern(/do\s+not\s+invoke\s+`arc teardown`/u));
    expect(resumeEntry).not.toContain("arc user close");
    expect(resumeEntry).toMatch(softWrappedPattern(/missing\s+composition\s+into\s+the\s+meta\s+and\s+save\s+it\s+with\s+`arc save`/u));
    expect(resumeEntry).toMatch(softWrappedPattern(/archive-work-unit\.md[\s\S]*when\s+the\s+archive\s+has\s+not\s+run/u));
    expect(resumeEntry).not.toMatch(softWrappedProse("repair change request"));
  });

  it("attests the lane only from trusted pull-request-target code", async () => {
    const [ci, workflow] = await Promise.all([read("ci.yml"), read("arc-lane-attestation.yml")]);
    const parsed = load(workflow) as { on?: Record<string, unknown>; permissions?: unknown };
    const stamp = jobValue(workflow, "lane-attestation");

    expect(ci).not.toContain("planning-classify:");
    expect(ci).not.toContain("lane-attestation:");
    expect(parsed.on).toEqual({
      pull_request_target: { types: ["opened", "reopened", "synchronize", "edited"] },
    });
    // The dispatch producer retired with the required status; a surviving trigger
    // would be a second entry point into a job that now only observes.
    expect(parsed.on).not.toHaveProperty("repository_dispatch");
    expect(parsed.on).not.toHaveProperty("pull_request");
    expect(parsed.permissions).toEqual({});
    expect(stamp.if).toContain("head.repo.full_name == github.repository");
    // Review projections are stacked draft pull requests that never merge, so they spend no attestation run.
    expect(stamp.if).toContain("!startsWith(github.event.pull_request.head.ref, 'review-projection/')");
    expect(stamp.permissions).toEqual({
      contents: "read",
      "pull-requests": "read",
      statuses: "write",
    });
    expect(stamp["runs-on"]).toBe("ubuntu-latest");

    const trustedCheckout = stepValue(workflow, "lane-attestation", "lane-trusted-checkout");
    expect(trustedCheckout.with).toMatchObject({
      ref: "${{ github.workflow_sha }}",
      "persist-credentials": false,
    });
    expect(trustedCheckout.with).not.toHaveProperty("path");
    const target = stepValue(workflow, "lane-attestation", "lane-target");
    expect(target.run).toContain('pull_request="$(gh api "repos/$GITHUB_REPOSITORY/pulls/$PR_NUMBER")"');
    expect(target.run).toContain('test "$(jq -r .state <<<"$pull_request")" = open');
    expect(target.run).toContain('test "$(jq -r .base.repo.full_name <<<"$pull_request")" = "$GITHUB_REPOSITORY"');
    expect(target.run).toContain('test "$(jq -r .head.repo.full_name <<<"$pull_request")" = "$GITHUB_REPOSITORY"');

    const steps = stamp.steps as Array<Record<string, unknown>>;
    const buildIndex = steps.findIndex((step) => step.run === "npm run build");
    const targetIndex = steps.findIndex((step) => step.id === "lane-target");
    const resetIndex = steps.findIndex((step) => step.id === "lane-reset");
    const dataIndex = steps.findIndex((step) => step.id === "lane-data");
    const publishIndex = steps.findIndex((step) => step.id === "lane-status");
    expect(buildIndex).toBeGreaterThanOrEqual(0);
    expect(publishIndex).toBeGreaterThan(buildIndex);
    expect(resetIndex).toBeGreaterThan(targetIndex);
    expect(dataIndex).toBeGreaterThan(resetIndex);
    const reset = stepValue(workflow, "lane-attestation", "lane-reset");
    expect(reset.env).toMatchObject({
      HEAD_SHA: "${{ steps.lane-target.outputs.head_sha }}",
    });
    expect(reset.run).toContain('gh api "repos/$GITHUB_REPOSITORY/statuses/$HEAD_SHA"');
    expect(reset.run).toContain("-f state=pending -f context=arc-lane");

    const dataCheckout = stepValue(workflow, "lane-attestation", "lane-data");
    expect(dataCheckout.with).toMatchObject({
      repository: "${{ steps.lane-target.outputs.head_repository }}",
      ref: "${{ steps.lane-target.outputs.head_sha }}",
      path: ".cache/arc-lane-change-data",
      "fetch-depth": 0,
      "persist-credentials": false,
    });
    expect(workflow).toContain(
      "# Pull-request content is inert classification data; no command executes from this checkout.",
    );

    const publish = stepValue(workflow, "lane-attestation", "lane-status");
    expect(publish.run).toContain(
      'lane="$(node packages/arc-framework/dist/cli.js review planning-lane "$BASE_SHA" "$HEAD_SHA"',
    );
    expect(publish.run).toContain('--repository "$GITHUB_WORKSPACE/.cache/arc-lane-change-data")"');
    expect(publish.run).not.toContain("npx arc");
    expect(publish.run).toContain('test "$lane" = planning || test "$lane" = reviewed');
    expect(publish.run).toContain('gh api "repos/$GITHUB_REPOSITORY/statuses/$HEAD_SHA"');
    expect(publish.run).toContain("-f context=arc-lane");
    expect(publish.run).toContain(
      'bash .arc/system/.internal/scripts/confirm-live-change-pair.sh "$GITHUB_REPOSITORY"',
    );

    for (const step of steps.filter((candidate) => typeof candidate.run === "string")) {
      expect(step["working-directory"]).not.toBe(".cache/arc-lane-change-data");
      expect(step.run).not.toMatch(/(?:bash|node|npm|npx|tsx)\s+\.cache\/arc-lane-change-data\//u);
    }
  });

  it("records a terminal verdict on both classifier arms without vetoing either", async () => {
    const [ci, attestation, codeowners] = await Promise.all([
      read("ci.yml"),
      read("arc-lane-attestation.yml"),
      readRepositoryFile(".github/CODEOWNERS"),
    ]);
    const writers = [ci, attestation].flatMap((workflow, workflowIndex) =>
      [...workflow.matchAll(/gh api "repos\/\$GITHUB_REPOSITORY\/statuses\/\$([A-Z_]+)"[\s\\]+-f state=(\w+) -f context=([\w-]+)/gu)]
        .map((match) => ({ workflowIndex, sha: match[1], state: match[2], context: match[3] })));
    // One pending reset and one terminal write, both on the same exact head. The
    // attestation never publishes a failing state: it is not a required check, so a
    // red verdict on an ordinary reviewed-lane change would report a problem that
    // does not exist.
    expect(writers).toEqual([
      { workflowIndex: 1, sha: "HEAD_SHA", state: "pending", context: "arc-lane" },
      { workflowIndex: 1, sha: "HEAD_SHA", state: "success", context: "arc-lane" },
    ]);
    expect(ci).not.toContain("statuses/$HEAD_SHA");

    // Both arms reach the single terminal write; only the eligible one confirms the
    // live pair, and the description is where the verdict survives.
    const publish = stepValue(attestation, "lane-attestation", "lane-status");
    expect(publish.run).toContain('if [ "$lane" = planning ]; then');
    expect(publish.run).toMatch(/description='planning lane; live pull-request pair confirmed/u);
    expect(publish.run).toMatch(/else\s+description='reviewed lane;/u);
    expect(publish.run).toContain('-f description="$description"');

    expect(codeowners).toContain("* @andrewRCr");
    expect(jobValue(ci, "ci_ok").name).toBe("ci-ok");
  });

  it("ships the merge-gate host-policy inventory with live-pair support", async () => {
    const [resolution, codeowners, recipeReadme, livePairScript] = await Promise.all([
      resolvePackagedInstall(),
      readRepositoryFile("packages/arc-framework/arc/reference/templates/arc/merge-gate/CODEOWNERS"),
      readRepositoryFile("packages/arc-framework/arc/reference/templates/arc/merge-gate/README.md"),
      readRepositoryFile(
        "packages/arc-framework/arc/system/.internal/scripts/confirm-live-change-pair.sh",
      ),
    ]);
    const templatePaths = resolution.installed.map(({ templatePath }) => templatePath);
    const mergeGateShipped = [
      "reference/templates/arc/merge-gate/README.md",
      "reference/templates/arc/merge-gate/CODEOWNERS",
      "system/workflows/arc/supplemental/setup-merge-gate.md",
      "system/.internal/scripts/confirm-live-change-pair.sh",
    ];

    for (const path of mergeGateShipped) {
      expect(templatePaths).toContain(path);
    }
    expect(livePairScript.length).toBeGreaterThan(0);
    expect(codeowners).toContain("/.arc/backlog/planned/*/*/spec-*.md");
    expect(codeowners).toContain("/.arc/backlog/provisional/*/meta-*.md");
    expect(recipeReadme).toContain('arc review planning-lane "$BASE_SHA" "$HEAD_SHA"');
    expect(recipeReadme).toContain('[ "$HEAD_REPOSITORY" = "$GITHUB_REPOSITORY" ]');
    expect(recipeReadme).toMatch(softWrappedProse("classification checkout must fetch branch refs"));
  });

  it("keeps every shipped host-policy asset byte-identical to its project mirror", async () => {
    const paths = [
      "reference/templates/arc/merge-gate/CODEOWNERS",
      "reference/templates/arc/merge-gate/README.md",
      "system/.internal/scripts/confirm-live-change-pair.sh",
      "system/workflows/arc/supplemental/setup-merge-gate.md",
      "system/workflows/arc/initial-setup/01_verify-and-configure.md",
    ];

    for (const path of paths) {
      const [packaged, project] = await Promise.all([
        readFile(resolve(root, `packages/arc-framework/arc/${path}`)),
        readFile(resolve(root, `.arc/${path}`)),
      ]);
      expect(storedBytes(project), path).toBe(storedBytes(packaged));
    }
  });

  it("keeps authoritative transition history review-owned across merge-gate surfaces", async () => {
    const [repositoryOwners, templateOwners, readme, setup] = await Promise.all([
      readRepositoryFile(".github/CODEOWNERS"),
      readRepositoryFile("packages/arc-framework/arc/reference/templates/arc/merge-gate/CODEOWNERS"),
      readRepositoryFile("packages/arc-framework/arc/reference/templates/arc/merge-gate/README.md"),
      readRepositoryFile("packages/arc-framework/arc/system/workflows/arc/supplemental/setup-merge-gate.md"),
    ]);

    for (const owners of [repositoryOwners, templateOwners]) {
      expect(owners).not.toContain("/.arc/system/.internal/transitions/*.json");
    }
    expect(readme).toMatch(softWrappedPattern(/transition-record\s+namespace\s+remains\s+review-owned/iu));
    expect(setup).toMatch(softWrappedPattern(/transition-record\s+namespace\s+owned/iu));
  });

  it("offers review-source and merge-lock setup as independent default-off choices", async () => {
    const paths = [
      "packages/arc-framework/arc/system/workflows/arc/initial-setup/01_verify-and-configure.md",
      ".arc/system/workflows/arc/initial-setup/01_verify-and-configure.md",
    ];
    const [packaged, project] = await Promise.all(paths.map((path) => readRepositoryFile(path)));
    expect(project).toBe(packaged);
    expect(packaged).toContain("### Optional: Choose Review Sources and Merge Guards");
    expect(packaged).toMatch(softWrappedProse("Frontline sources"));
    expect(packaged).toMatch(softWrappedProse("Standard-review sources"));
    expect(packaged).toMatch(softWrappedProse("Draft-state merge lock"));
    expect(packaged).toMatch(/merge\.lock:\s*draft/iu);
    expect(packaged).toMatch(/independently[\s\S]*default off/iu);
  });
});
