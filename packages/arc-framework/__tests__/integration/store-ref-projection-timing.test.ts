/** isolated native projection medians and wall-clock timings for the built CLI */
import { timeStoreSetup } from "../helpers/store/profile-timing.js";
import { openArchivedProjectionFile } from "../helpers/store/projection/open-file.js";
import { projectionSaveResult } from "../../src/lib/store/projection/save.js";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createProjectionTimingTemplates, copyProjectionTimingRepository, projectionLatencyCounts } from "../helpers/store/ref-projection-timing.js";
import { invocations, type Invocation, type InvocationFixture } from "../helpers/store/cli-invocations.js";
import { requireProjectionStart, requireStatePull } from "../helpers/store/cli-run-evidence.js";
import { measureStoreCli } from "../helpers/store/measure-cli.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { TIMING_CURRENT_UNIT } from "../helpers/store/ref-projection-timing-checkouts.js";
import { publishedTimingRefs, timingUnitCheckout } from "../helpers/store/timing-evidence-fixture.js";
import { expandSettledTimingArchive } from "../helpers/store/projection/timing-archive.js";
import { measureProjectionRunner, summarizeRunnerWork, type RunnerWorkSample } from "../helpers/store/projection/runner-speed.js";
import { projectionRunnerFactor, projectionTimingFailure } from "../helpers/store/projection/timing-bound.js";
import { ProjectionTimingObserver, medianTiming, type TimingSample } from "../helpers/store/projection/timing-observer.js";
import { configureEngineCheckout } from "../helpers/store/projection/engine-fixture.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { makeGitExec } from "../helpers/integration.js";
import { removeGitBackedDir, removeGitBackedDirs } from "../helpers/temp-repo.js";
import { recordPreparedCopy, resetPreparedCopy, type PreparedCopyRecord } from "../helpers/store/projection/timing-copy-reset.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";
import { createDefaultRefStorePorts, recordReferences, type Mutation } from "../../src/lib/store/index.js";
import { setMetaBulletFields } from "../../src/lib/active/meta-reader.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { startProjection, endProjection } from "../../src/lib/store/projection/engine.js";
import { locateProjection } from "../../src/lib/store/projection/location.js";
import { readProjectionIndex } from "../../src/lib/store/projection/index-file.js";
import { readProjectionConfiguration } from "../../src/lib/store/projection/configuration.js";
import { walkProjectionRoots } from "../../src/lib/store/projection/engine-walk.js";
import { readProjectionStats } from "../../src/lib/store/projection/stat-observations.js";
import { projectedRootPaths } from "../../src/lib/layout/index.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { bindSpawnMaterialization, materializeSpawnedProjection } from "../../src/lib/store/projection/spawn-materialization.js";
import { createProjectionFanOutDependencies } from "../../src/lib/store/projection/fan-out-binding.js";
import { withFanOut } from "../../src/lib/store/projection/with-fan-out.js";
import { projectionProcessState } from "../../src/lib/store/projection/process-state.js";
import { parseStampedFile } from "../../src/lib/store/projection/stamp.js";
import { projectionPerformanceBounds } from "../../src/lib/store/projection/timings.js";
import {
  storeFanOutMedianBound, storeLatencyMedianBound, storeLatencyMedianBoundFails, storeLatencySmallLinuxBar, storeTimingBaselines,
} from "../../src/lib/store/projection/latency-bounds.js";
import { withProjectionLock } from "../../src/lib/store/projection/lock.js";
import { createProjectionEnginePorts } from "../../src/lib/store/projection/engine-ports.js";

const TIMING_TIMEOUT_MS = timeLimit("interim900s");
const SAMPLES = 11;
const CLI_RUN_TIMEOUT_MS = timeLimit("interim120s");
const EVIDENCE_TIMEOUT_MS = timeLimit("interim300s");
const timingBaseline = storeTimingBaselines[process.platform];
const measureRunner = process.platform === "linux" || process.platform === "win32" ? measureProjectionRunner : undefined;
type Templates = Awaited<ReturnType<typeof createProjectionTimingTemplates>>;
type CommandSize = "small" | "large";
interface CommandTiming {
  size: CommandSize;
  medianMs: number;
  samplesMs: number[];
  boundMs?: number | undefined;
}
type Client = ReturnType<ProjectionTimingObserver["client"]>;

const caughtUpInvocations = invocations.filter(invocation => invocation.case === "caught-up");

interface CommandCopy {
  fixture: InvocationFixture;
  size: CommandSize;
  root: string;
  cwd: string;
  pullRefs: readonly string[];
}

async function withCommandCopy<T>(fixture: Templates, size: CommandSize, run: (copy: CommandCopy) => Promise<T>): Promise<T> {
  const template = size === "small" ? fixture.baseline : fixture.archive;
  const root = await copyProjectionTimingRepository(template);
  try {
    const copy = await timeStoreSetup(async () => {
      const pullRefs = await publishedTimingRefs(template.root);
      return { fixture, size, root, cwd: timingUnitCheckout(root, TIMING_CURRENT_UNIT), pullRefs };
    });
    return await run(copy);
  } finally {
    await removeGitBackedDir(root);
  }
}

interface SharedCommandCopy {
  readonly copy: CommandCopy;
  readonly record: PreparedCopyRecord;
}

// git's state and the projection's local state may be rewritten in place, so a reset restores their bytes and links the rest
function rewrittenInPlace(path: string): boolean {
  return (path.startsWith(".git/") && !path.startsWith(".git/objects/")) || `/${path}`.includes("/.arc/system/.local/");
}

async function prepareSharedCopy(fixture: Templates, size: CommandSize): Promise<SharedCommandCopy> {
  return timeStoreSetup(async () => {
    const template = size === "small" ? fixture.baseline : fixture.archive;
    const root = await copyProjectionTimingRepository(template);
    try {
      const pullRefs = await publishedTimingRefs(template.root);
      const record = await recordPreparedCopy(root, { copied: rewrittenInPlace });
      return { copy: { fixture, size, root, cwd: timingUnitCheckout(root, TIMING_CURRENT_UNIT), pullRefs }, record };
    } catch (error) {
      await removeGitBackedDir(root);
      throw error;
    }
  });
}

async function measureCommandSample(invocation: Invocation, copy: CommandCopy, sample: number): Promise<number> {
  try {
    const run = await measureStoreCli(invocation.args, {
      cwd: copy.cwd, warmUp: sample === 1, traceGit: false, channels: ["projection-start", "pull"], timeout: CLI_RUN_TIMEOUT_MS,
    });
    requireProjectionStart(run);
    if (invocation.sessionStart) requireStatePull(run, copy.pullRefs);
    invocation.requireOutput(run, copy.fixture, copy.root);
    return run.wallMs;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`arc ${invocation.args.join(" ")} (${copy.size}) sample ${sample}: ${detail}`, { cause: error });
  }
}

async function commandTiming(copy: CommandCopy, invocation: Invocation): Promise<CommandTiming> {
  const samplesMs: number[] = [];
  for (let sample = 1; sample <= SAMPLES; sample++) {
    samplesMs.push(await measureCommandSample(invocation, copy, sample));
  }
  const sorted = [...samplesMs].sort((left, right) => left - right);
  return { size: copy.size, medianMs: sorted[Math.floor(SAMPLES / 2)]!, samplesMs };
}

function caughtUpInvocation(args: string): Invocation {
  const invocation = caughtUpInvocations.find(item => item.args.join(" ") === args);
  if (!invocation) throw new Error(`Missing timed command arc ${args}`);
  return invocation;
}

async function command(checkout: string, client: Client) {
  const input = { checkout, store: client.store, ports: () => client.enginePorts };
  expect(await startProjection(input)).toMatchObject({ kind: "ready" });
  await endProjection(input);
  expect(projectionProcessState().diagnostics).toEqual([]);
}

async function indexAt(checkout: string, client: Client, all = false) {
  const location = await locateProjection(checkout, client.enginePorts);
  const disk = await readProjectionIndex(location, true, { groups: all ? "all" : "walked" });
  if (disk.kind !== "index") throw new Error(`Unusable timed projection: ${disk.kind}`);
  return disk.index;
}

async function startCases(checkout: string, observer: ProjectionTimingObserver, expected: number) {
  return timeStoreSetup(async () => {
    const client = observer.client(checkout);
    await command(checkout, client); await command(checkout, client);
    expect(Object.keys((await indexAt(checkout, client, true)).entries)).toHaveLength(expected);
    const input = { checkout, store: client.store, ports: () => client.enginePorts };
    const configuration = await readProjectionConfiguration(client.enginePorts.exec, checkout);
    if (configuration.identity.status !== "identified") throw new Error("Missing native timing identity");
    const location = await locateProjection(checkout, client.enginePorts);
    const roots = projectedRootPaths(configuration.identity.identity).filter(path => path !== ".arc/completed");
    const namespace = new TextDecoder().decode((await client.ports.rawExec(["for-each-ref", "--format=%(objectname) %(refname)", "refs/arc/"])).stdout);
    return {
      files: expected,
      archiveOpenings: async () => Object.entries((await indexAt(checkout, client)).entries)
        .filter(([path, entry]) => path.startsWith(".arc/completed/") && entry.opened === true).length,
      openArchive: async () => {
        const index = await indexAt(checkout, client, true);
        const path = Object.keys(index.entries).find(path => path.startsWith(".arc/completed/"));
        if (path === undefined) throw new Error("No archived timing record");
        await openArchivedProjectionFile(input, path);
        await command(checkout, client); await command(checkout, client);
      },
      noChangeSave: async () => {
        const measured = await observer.measure(async () => {
          expect(await startProjection({ ...input, mode: "save" })).toMatchObject({ kind: "ready" });
          expect(await projectionSaveResult(client.store)).toMatchObject({ status: "ok" });
          await endProjection(input);
        });
        expect(projectionProcessState().diagnostics).toEqual([]);
        return measured.sample;
      },
      noChange: async () => {
        const measured = await observer.measure(() => startProjection(input));
        expect(measured.value.kind).toBe("ready"); await endProjection(input);
        expect(projectionProcessState().diagnostics).toEqual([]); expect(measured.sample.gitCalls).toBe(2);
        return measured.sample;
      },
      beneathGit: async () => {
        const measured = await observer.measure(async () => {
          const [index, walked] = await Promise.all([readProjectionIndex(location, true, { groups: "walked" }), walkProjectionRoots(checkout, roots)]);
          return { index, walked, stats: await readProjectionStats(checkout, walked.files) };
        });
        const { index, walked, stats } = measured.value;
        expect(index.kind).toBe("index"); expect(stats.size).toBe(walked.files.length); expect(stats.size).toBe(320);
        expect(measured.sample.gitCalls).toBe(0); return measured.sample;
      },
      gitPair: async () => {
        const measured = await observer.measure(() => Promise.all([client.store.version(), readProjectionConfiguration(client.enginePorts.exec, checkout)]));
        success(measured.value[0]); expect(measured.value[1].identity.status).toBe("identified"); return measured.sample;
      },
      gitSingle: async () => {
        const measured = await observer.measure(() => client.ports.rawExec(["for-each-ref", "--format=%(objectname) %(refname)", "refs/arc/"]));
        expect(new TextDecoder().decode(measured.value.stdout)).toBe(namespace); return measured.sample;
      },
    };
  });
}

async function pairedStartMedians(baselineRoot: string, archiveRoot: string, observer: ProjectionTimingObserver) {
  const baseline = await startCases(baselineRoot, observer, 800), archive = await startCases(archiveRoot, observer, 60_320);
  const keys = ["noChange", "beneathGit", "gitPair", "gitSingle"] as const;
  const baselineSamples = { noChange: [], beneathGit: [], gitPair: [], gitSingle: [] } as Record<typeof keys[number], TimingSample[]>;
  const archiveSamples = { noChange: [], beneathGit: [], gitPair: [], gitSingle: [] } as Record<typeof keys[number], TimingSample[]>;
  const pairs: { first: "baseline" | "archive"; differencesMs: Record<typeof keys[number], number> }[] = [];
  for (let iteration = 0; iteration < SAMPLES; iteration++) {
    const order = iteration % 2 === 0 ? [baseline, archive] : [archive, baseline];
    for (const key of keys) for (const context of order) {
      (context === baseline ? baselineSamples : archiveSamples)[key].push(await context[key]());
    }
    pairs.push({ first: order[0] === baseline ? "baseline" : "archive", differencesMs: Object.fromEntries(keys.map(key =>
      [key, archiveSamples[key][iteration]!.wallMs - baselineSamples[key][iteration]!.wallMs])) as Record<typeof keys[number], number> });
  }
  const summarize = (files: number, retained: typeof baselineSamples) => ({ files, noChange: medianTiming(retained.noChange),
    beneathGit: medianTiming(retained.beneathGit), gitPair: medianTiming(retained.gitPair), gitSingle: medianTiming(retained.gitSingle) });
  return { baseline: summarize(baseline.files, baselineSamples), archive: summarize(archive.files, archiveSamples), pairs };
}

async function pairedOperationMedians(baseline: () => Promise<TimingSample>, variant: () => Promise<TimingSample>) {
  const baselineSamples: TimingSample[] = [], variantSamples: TimingSample[] = [];
  const pairs: { first: "baseline" | "variant"; differenceMs: number }[] = [];
  for (let iteration = 0; iteration < SAMPLES; iteration++) {
    const order = iteration % 2 === 0 ? [baseline, variant] : [variant, baseline];
    for (const measure of order) (measure === baseline ? baselineSamples : variantSamples).push(await measure());
    pairs.push({ first: order[0] === baseline ? "baseline" : "variant",
      differenceMs: variantSamples[iteration]!.wallMs - baselineSamples[iteration]!.wallMs });
  }
  const differences = pairs.map(pair => pair.differenceMs).sort((left, right) => left - right);
  return { baseline: medianTiming(baselineSamples), variant: medianTiming(variantSamples), pairs,
    medianPairedDifferenceMs: differences[Math.floor(differences.length / 2)]! };
}

async function archiveSaveMedians(baselineRoot: string, archiveRoot: string, observer: ProjectionTimingObserver) {
  const baseline = await startCases(baselineRoot, observer, 800), archive = await startCases(archiveRoot, observer, 60_320);
  return { baselineFiles: baseline.files, variantFiles: archive.files,
    ...await pairedOperationMedians(baseline.noChangeSave, archive.noChangeSave) };
}

async function openedStartMedians(fixture: Templates, observer: ProjectionTimingObserver, directories: string[]) {
  const closedRoot = await copyProjectionTimingRepository(fixture.baseline); directories.push(closedRoot);
  const openedRoot = await copyProjectionTimingRepository(fixture.baseline); directories.push(openedRoot);
  const closed = await startCases(closedRoot, observer, 800), opened = await startCases(openedRoot, observer, 800);
  await opened.openArchive();
  const baselineOpened = await closed.archiveOpenings(), variantOpened = await opened.archiveOpenings();
  expect([baselineOpened, variantOpened]).toEqual([0, 1]);
  const measurements = await pairedOperationMedians(closed.noChange, opened.noChange);
  expect([await closed.archiveOpenings(), await opened.archiveOpenings()]).toEqual([baselineOpened, variantOpened]);
  return { baselineOpened, variantOpened, ...measurements };
}

async function addLinked(checkout: string, client: Client, owner: Templates["owners"][number], parent: string, name: string) {
  return timeStoreSetup(async () => {
    const target = join(parent, name);
    await client.ports.exec("git", ["worktree", "add", "-b", `feat/${owner.reference.owner.name}`, target], { cwd: checkout });
    await configureEngineCheckout(target);
    const primary = success(await client.store.read({ reference: owner.reference }));
    await writeWorktreeMarker(target, { spawnedByArc: true, spawningIdentity: "andrew", createdAt: new Date(0).toISOString(),
      createdFor: boundWorkUnitSubject(primary) });
    return target;
  });
}

async function materializationMedians(template: Templates["baseline"], owners: Templates["owners"], observer: ProjectionTimingObserver, directories: string[]) {
  const checkout = await copyProjectionTimingRepository(template); directories.push(checkout);
  const parent = await mkdtemp(join(tmpdir(), "arc-projection-timing-materialize-")); directories.push(parent);
  const client = observer.client(checkout), active = owners.filter(owner => owner.role === "active");
  const measurements: TimingSample[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const target = await addLinked(checkout, client, active[i]!, parent, `materialize-${i}`);
    const input = { checkout, store: client.store, ports: () => client.enginePorts };
    expect(await startProjection(input)).toMatchObject({ kind: "ready" });
    bindSpawnMaterialization(input);
    const measured = await observer.measure(() => materializeSpawnedProjection(target)); measurements.push(measured.sample);
    expect(Object.keys((await indexAt(target, client, true)).entries)).toHaveLength(800);
    expect(projectionProcessState().diagnostics).toEqual([]);
    await endProjection(input);
    await client.ports.exec("git", ["worktree", "remove", "--force", target], { cwd: checkout });
  }
  return medianTiming(measurements);
}

async function fanOutMedians(fixture: Templates, observer: ProjectionTimingObserver, directories: string[]) {
  const checkout = await copyProjectionTimingRepository(fixture.baseline); directories.push(checkout);
  const parent = await mkdtemp(join(tmpdir(), "arc-projection-timing-fanout-")); directories.push(parent);
  const client = observer.client(checkout), destinations: string[] = [];
  for (const [i, owner] of fixture.owners.filter(owner => owner.role === "active").entries()) {
    const target = await addLinked(checkout, client, owner, parent, `destination-${i}`); destinations.push(target);
    await command(target, observer.client(target));
  }
  expect(destinations).toHaveLength(20);
  await command(checkout, client);
  const references = fixture.owners.filter(owner => owner.role === "backlog").slice(0, 10)
    .map(owner => recordReferences["work-item/notes"](owner.reference.owner));
  const measure = async (count: number) => {
    const retained: TimingSample[] = [];
    for (let iteration = 0; iteration < SAMPLES; iteration++) {
      const input = { checkout, store: client.store, ports: () => client.enginePorts };
      expect(await startProjection(input)).toMatchObject({ kind: "ready" });
      const mutations: Mutation[] = [];
      const content = `Opening.\nFan-out ${count} ${iteration}.\nClosing.\n`;
      for (const reference of references.slice(0, count)) {
        const record = success(await client.store.read({ reference }));
        mutations.push({ action: "put", reference: record.reference, expected: record.version, content });
      }
      const deps = createProjectionFanOutDependencies(checkout);
      let measured: TimingSample | undefined;
      const decorated = withFanOut(client.store, { ...deps, capture: () => {
        const request = deps.capture();
        return request === null ? null : async references => { measured = (await observer.measure(() => request(references))).sample; };
      } });
      const result = success(await decorated.batch({ writes: mutations, provenance: { verb: "save", lifecycleAction: "edit" } }));
      expect(result.writes).toHaveLength(count);
      if (measured === undefined) throw new Error("Native store write did not invoke its command's fan-out");
      retained.push(measured);
      expect(projectionProcessState().diagnostics).toEqual([]);
      // The timed round itself delivers to every destination; the end may run deferred rounds outside the timer.
      for (const target of destinations) {
        const index = await indexAt(target, client);
        for (const reference of references.slice(0, count)) {
          const entry = Object.values(index.entries).find(entry => entry.kind === "record" && entry.reference.kind === reference.kind && entry.reference.owner.name === reference.owner.name);
          if (entry === undefined) throw new Error("Fan-out destination lost its backlog notes");
          const path = Object.entries(index.entries).find(([, candidate]) => candidate === entry)![0];
          expect(parseStampedFile(await readFile(join(target, path), "utf8")).content).toBe(content);
        }
      }
      await endProjection(input);
    }
    // Six control starts, one changes reader, one commit count, two readers per owner, and two Git calls per sibling's
    // HEAD tree.
    expect(retained.map(sample => sample.gitCalls)).toEqual(retained.map(() => 8 + 2 * count + 2 * destinations.length));
    return medianTiming(retained);
  };
  return { linkedWorktrees: destinations.length, oneFile: await measure(1), tenFiles: await measure(10) };
}

function commandTimingFailures(timings: Readonly<Record<string, CommandTiming>>, runnerFactor: number): string[] {
  return Object.entries(timings).flatMap(([command, { size, medianMs, boundMs }]) => {
    const bar = storeLatencySmallLinuxBar({ command, case: "caught-up", size }, process.platform);
    const failure = projectionTimingFailure(medianMs, boundMs, `times ${command} on the ${size} store`, {
      runnerFactor, requireRawOverBound: bar !== undefined && boundMs === bar,
    });
    return failure === undefined ? [] : [failure];
  });
}

async function writeTimingReport(report: object): Promise<void> {
  const directory = resolve(import.meta.dirname, "../../.test-cost-runs");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "projection-timing.json"), JSON.stringify(report, null, 2) + "\n");
  console.info(JSON.stringify(report));
}

it.skipIf(measureRunner === undefined)("records separate Git and Node runner times for each sample", async () => {
  const samples = await measureProjectionRunner();
  expect(samples).toHaveLength(3);
  for (const sample of samples) {
    expect(Number.isFinite(sample.gitMs)).toBe(true);
    expect(Number.isFinite(sample.nodeMs)).toBe(true);
    expect(sample.gitMs).toBeGreaterThan(0);
    expect(sample.nodeMs).toBeGreaterThan(0);
  }
}, EVIDENCE_TIMEOUT_MS);

describe.skipIf(process.env.ARC_STORE_BURSTS !== "1").sequential("native projection timing", () => {
  let report: object | undefined;
  let fanOutRunnerSpeed: ReturnType<typeof summarizeRunnerWork>;

  it("reports paired starts, archive saves, opened-start increments, fan-outs, and full materialization", async () => {
    const fixture = await createProjectionTimingTemplates(), directories: string[] = [];
    try {
      const observer = new ProjectionTimingObserver();
      const baselineRoot = await copyProjectionTimingRepository(fixture.baseline); directories.push(baselineRoot);
      const archiveRoot = await copyProjectionTimingRepository(fixture.baseline); directories.push(archiveRoot);
      const archiveClient = observer.client(archiveRoot);
      await command(archiveRoot, archiveClient);
      await expandSettledTimingArchive(archiveRoot, fixture.archive, archiveClient.store, archiveClient.enginePorts);
      const { baseline, archive, pairs: archivePairs } = await pairedStartMedians(baselineRoot, archiveRoot, observer);
      const archiveSave = await archiveSaveMedians(baselineRoot, archiveRoot, observer);
      const openedStart = await openedStartMedians(fixture, observer, directories);
      const before = await measureRunner?.();
      const fanOut = await fanOutMedians(fixture, observer, directories);
      const after = await measureRunner?.();
      fanOutRunnerSpeed = summarizeRunnerWork(before, after);
      const materialization = await materializationMedians(fixture.baseline, fixture.owners, observer, directories);
      const bounds = projectionPerformanceBounds();
      // the notice thresholds above are not what the ten-file case is held to, so the report names its enforced bound too
      const fanOutBound = storeFanOutMedianBound(process.platform);
      const rawMediansMs = Object.fromEntries(Object.entries({ start: baseline.noChange, archiveStart: archive.noChange,
        oneFile: fanOut.oneFile, tenFiles: fanOut.tenFiles, materialization }).map(([key, value]) => [key, value.medianMs]));
      const gitAdjustment = { status: "not-established", creditMs: 0,
        reason: "Process counts and baselines do not establish exposed critical-path delay." };
      const measured = {
        gitSingle: "git for-each-ref --format='%(objectname) %(refname)' refs/arc/, history refs included, which the start's version() excludes",
        archiveSave: "complete start, save result and end, alternating standard and expanded fixtures",
        openedStart: "complete starts, alternating two standard fixtures with zero and one archived file opened",
        materialization: "every sample after the first reuses the process-wide lookup capture the first one built",
      };
      const result = { platform: process.platform, node: process.version, samples: SAMPLES, bounds,
        enforcedBoundsMs: { tenFiles: fanOutBound ?? null }, measured, nativeFixtureBuildMs: fixture.buildMs,
        baseline, archive, archivePairs, archiveSave, openedStart, fanOut, materialization, rawMediansMs,
        gitAdjustment, qualifiedMediansMs: rawMediansMs, runnerSpeed: { fanOut: fanOutRunnerSpeed } };
      report = result;
      await writeTimingReport(result);
      for (const value of Object.values(rawMediansMs)) { expect(Number.isFinite(value)).toBe(true); expect(value).toBeGreaterThanOrEqual(0); }
      if (fanOutBound === undefined) throw new Error(`ten-file fan-out has no time bound on ${process.platform}.`);
      const fanOutAdjustment = timingBaseline === undefined ? undefined : {
        runnerFactor: projectionRunnerFactor(fanOutRunnerSpeed?.medianMs, timingBaseline.fanOut, "fan-out"),
      };
      const fanOutFailure = projectionTimingFailure(fanOut.tenFiles.medianMs, fanOutBound, "ten-file fan-out", fanOutAdjustment);
      if (fanOutFailure !== undefined) throw new Error(fanOutFailure);
    } finally { await removeGitBackedDirs(directories.reverse()); await fixture.cleanup(); }
  }, TIMING_TIMEOUT_MS);

  // the commands run after the native measurements, which keep the settled machine their bounds were set on
  describe("built CLI commands", () => {
    let commandFixture: Templates;
    let commandRunnerBefore: readonly RunnerWorkSample[] | undefined;
    // each command's samples are kept as they finish, so the report records every command that was timed
    const commands: Record<string, CommandTiming> = {};
    const largeCommands: Record<string, CommandTiming> = {};
    beforeAll(async () => {
      commandFixture = await createProjectionTimingTemplates(projectionLatencyCounts);
      commandRunnerBefore = await measureRunner?.();
    }, TIMING_TIMEOUT_MS);
    afterAll(async () => {
      if (!commandFixture) return;
      try {
        const after = await measureRunner?.();
        const commandRunnerSpeed = summarizeRunnerWork(commandRunnerBefore, after);
        await writeTimingReport({ ...report ?? { platform: process.platform, node: process.version, samples: SAMPLES },
          commandFixtureBuildMs: commandFixture.buildMs, commands, largeCommands,
          runnerSpeed: { fanOut: fanOutRunnerSpeed, commands: commandRunnerSpeed } });
        if (timingBaseline !== undefined) {
          const runnerFactor = projectionRunnerFactor(commandRunnerSpeed?.medianMs, timingBaseline.commands, "commands");
          const failures = [...commandTimingFailures(commands, runnerFactor), ...commandTimingFailures(largeCommands, runnerFactor)];
          if (failures.length > 0) throw new Error(failures.join("\n"));
        }
      } finally {
        await commandFixture.cleanup();
      }
    }, TIMING_TIMEOUT_MS);

    it("fails a timed sample whose projection start is skipped", async () => {
      await withCommandCopy(commandFixture, "small", async copy => {
        const invocation = caughtUpInvocation("status --json");
        const location = await locateProjection(copy.cwd, createProjectionEnginePorts(copy.cwd));
        const locked = await withProjectionLock(location, async () => {
          await expect(measureCommandSample(invocation, copy, 2)).rejects.toThrow(/projection start.*skipped/u);
        });
        expect(locked.status).toBe("done");
      });
    }, EVIDENCE_TIMEOUT_MS);

    it("fails a timed session start with remote sync disabled", async () => {
      await withCommandCopy(commandFixture, "small", async copy => {
        await writeFile(join(copy.cwd, ".arc", "system", "arc-config.yml"), "session.remote_sync: disabled\n");
        const invocation = caughtUpInvocation("status --session-init --json");
        await expect(measureCommandSample(invocation, copy, 1)).rejects.toThrow(/state pull.*no event/u);
      });
    }, EVIDENCE_TIMEOUT_MS);

    it("fails a timed agenda sample whose freshness note reports itself unavailable", async () => {
      await withCommandCopy(commandFixture, "small", async copy => {
        const unit = commandFixture.owners.find(owner => owner.reference.owner.name === TIMING_CURRENT_UNIT);
        if (!unit) throw new Error("Missing fixture current unit");
        const git = makeGitExec(copy.root);
        const ports = createDefaultRefStorePorts({ checkoutRoot: copy.root, backingRepository: async () => null });
        const { ref, path } = expandStoredPath(unit.reference);
        const [entries, meta, parent] = await Promise.all([
          capturedEntries({ root: copy.root, ports }, ref),
          git("git", ["show", `${ref}:${path}`]),
          git("git", ["rev-parse", ref]),
        ]);
        // keep the seeded records readable while the handoff's historical state is unavailable
        const content = setMetaBulletFields(meta.stdout, { "State at Handoff": `\`${"f".repeat(40)}\`` });
        await plantRef(copy.root, ref, entries.map(entry => entry.path === path ? { path, content } : entry),
          { parents: [parent.stdout.trim()] });

        const invocation = caughtUpInvocation("agenda session-init --json");
        await expect(measureCommandSample(invocation, copy, 1)).rejects.toThrow(/agenda freshness note.*Freshness cannot be compared/u);
      });
    }, EVIDENCE_TIMEOUT_MS);

    for (const size of ["small", "large"] as const) {
      // the size's timed commands share one prepared copy, which a reset returns to its prepared state before each
      describe(`on the ${size} store`, () => {
        let shared: SharedCommandCopy | undefined;
        beforeAll(async () => {
          shared = await prepareSharedCopy(commandFixture, size);
        }, TIMING_TIMEOUT_MS);
        afterAll(async () => {
          if (shared !== undefined) await removeGitBackedDirs([shared.record.root, shared.record.snapshot]);
        }, TIMING_TIMEOUT_MS);
        const timings = size === "small" ? commands : largeCommands;
        for (const invocation of caughtUpInvocations) {
          const name = `arc ${invocation.args.join(" ")}`;
          const caseName = `times ${name} on the ${size} store`;
          it(caseName, async () => {
            if (shared === undefined) throw new Error(`${caseName} has no prepared copy.`);
            await resetPreparedCopy(shared.record);
            const timing = await commandTiming(shared.copy, invocation);
            const bound = storeLatencyMedianBound({ command: name, case: invocation.case, size }, process.platform);
            timings[name] = { ...timing, boundMs: bound };
            expect(Number.isFinite(timing.medianMs), caseName).toBe(true);
            if (bound === undefined) throw new Error(`${caseName} has no time bound on ${process.platform}.`);
            if (timingBaseline !== undefined) return;
            const failure = projectionTimingFailure(timing.medianMs, bound, caseName);
            if (failure === undefined) return;
            if (storeLatencyMedianBoundFails(process.platform)) throw new Error(failure);
            console.warn(`${failure} ${process.platform} reports it without failing.`);
          }, TIMING_TIMEOUT_MS);
        }
      });
    }
  });
});
