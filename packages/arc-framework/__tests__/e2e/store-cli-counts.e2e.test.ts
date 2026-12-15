import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  compareStoreLatencyCounts, storeLatencyBounds, type StoreLatencyRun,
} from "../../src/lib/store/projection/latency-bounds.js";
import type { PreparedRepositoryTemplate } from "../helpers/prepared-repository.js";
import { invocations, type Invocation, type TimingFixture } from "../helpers/store/cli-invocations.js";
import { requireProjectionCatchUp, requireProjectionStart, requireStatePull } from "../helpers/store/cli-run-evidence.js";
import {
  measureStoreCli, type MeasuredStoreCli, type StoreDiagnosticEvent,
} from "../helpers/store/measure-cli.js";
import {
  copyProjectionTimingRepository, createProjectionTimingTemplates, projectionLatencyCounts,
} from "../helpers/store/ref-projection-timing.js";
import { TIMING_CURRENT_UNIT } from "../helpers/store/ref-projection-timing-checkouts.js";
import {
  projectionIndexVersion, publishedTimingRefs, seededProjectionWindow, timingUnitCheckout,
} from "../helpers/store/timing-evidence-fixture.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

const UNBOUNDED_SAMPLES = 5;
const TEMPLATE_BUILD_TIMEOUT_MS = 360_000;
const FIXTURE_COPY_BUDGET_MS = 180_000;
const CLI_RUN_TIMEOUT_MS = 120_000;
const CAUGHT_UP_TEST_TIMEOUT_MS = 2 * (FIXTURE_COPY_BUDGET_MS + UNBOUNDED_SAMPLES * 2 * CLI_RUN_TIMEOUT_MS);
const LONG_IDLE_TEST_TIMEOUT_MS = 2 * UNBOUNDED_SAMPLES * (FIXTURE_COPY_BUDGET_MS + CLI_RUN_TIMEOUT_MS);

type Location = Pick<StoreLatencyRun, "command" | "case" | "size">;

async function withFixtureCopy<T>(
  template: PreparedRepositoryTemplate, longIdle: boolean, run: (root: string, cwd: string) => Promise<T>,
): Promise<T> {
  const root = await copyProjectionTimingRepository(template, { longIdle });
  try {
    return await run(root, timingUnitCheckout(root, TIMING_CURRENT_UNIT));
  } finally {
    await removeGitBackedDir(root);
  }
}

function runInvocation(invocation: Invocation, cwd: string): Promise<MeasuredStoreCli> {
  return measureStoreCli(invocation.args, {
    cwd, warmUp: invocation.case === "caught-up", timeout: CLI_RUN_TIMEOUT_MS,
    channels: ["decode", "metadata-parse", "content-parse", "projection-start", "pull"],
  });
}

function repeatKey(event: StoreDiagnosticEvent): string | undefined {
  if (event.payload.session === null) return undefined;
  switch (event.channel) {
    case "decode":
      // A history replay has no session and reports a blob and kind instead of a decode key.
      return "key" in event.payload ? JSON.stringify([event.channel, event.payload.session, event.payload.key]) : undefined;
    case "metadata-parse":
      return JSON.stringify([event.channel, event.payload.session, event.payload.blobId]);
    case "content-parse": {
      const { blobId, session } = event.payload;
      const parse = "kind" in event.payload ? { kind: event.payload.kind } : { check: event.payload.check };
      return JSON.stringify([event.channel, session, blobId, parse]);
    }
  }
}

function summarize(run: StoreLatencyRun) {
  const counts = { gitStarts: run.gitStarts, decodes: 0, metadataParses: 0, contentParses: 0 };
  const occurrences = new Map<string, number>();
  for (const event of run.events) {
    if (event.channel === "decode") counts.decodes++;
    else if (event.channel === "metadata-parse") counts.metadataParses++;
    else if (event.channel === "content-parse") counts.contentParses++;
    else continue;
    const key = repeatKey(event);
    if (key !== undefined) occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
  }
  return { counts, repeats: [...occurrences].filter(([, count]) => count > 1) };
}

function printSamples(location: Location, samples: ReturnType<typeof summarize>[]): void {
  const label = `${location.command} (${location.case}, ${location.size})`;
  const counts = samples.map(sample => JSON.stringify(sample.counts));
  const lines = counts.map((count, index) => `${label} run ${index + 1} ${count}`);
  lines.push(`${label} counts agree: ${new Set(counts).size === 1 ? "yes" : "no"}`);
  const repeats = samples.flatMap((sample, index) => sample.repeats.map(([key, count]) =>
    `${label} run ${index + 1} repeated key ${key} (${count} occurrences)`));
  if (repeats.length === 0) repeats.push(`${label} repeated keys: none`);
  console.log([...lines, ...repeats].join("\n"));
}

async function measureCase(fixture: TimingFixture, invocation: Invocation, location: Location) {
  const template = location.size === "small" ? fixture.baseline : fixture.archive;
  const hasCounts = storeLatencyBounds.rows[location.command]?.[location.case]?.[location.size]?.counts !== undefined;
  const longIdle = invocation.case === "long-idle";
  const current = fixture.owners.find(owner => owner.reference.owner.name === TIMING_CURRENT_UNIT);
  if (!current) throw new Error("Missing fixture current unit");
  const window = longIdle ? await seededProjectionWindow(template, current) : undefined;
  const refs = invocation.sessionStart ? await publishedTimingRefs(template.root) : undefined;
  const measure = async (root: string, cwd: string, sample = 1): Promise<StoreLatencyRun> => {
    try {
      const before = window ? await projectionIndexVersion(cwd) : null;
      const run = await runInvocation(invocation, cwd);
      if (window) requireProjectionCatchUp(run, { ...window, before, after: await projectionIndexVersion(cwd) });
      else requireProjectionStart(run);
      if (refs) requireStatePull(run, refs);
      invocation.requireOutput(run, fixture, root);
      return { ...location, gitStarts: run.gitStarts.length, events: run.events };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`${location.command} (${location.case}, ${location.size}) run ${sample}: ${detail}`, { cause: error });
    }
  };

  if (hasCounts) return await withFixtureCopy(template, longIdle, measure);
  const samples: ReturnType<typeof summarize>[] = [];
  if (longIdle) {
    for (let i = 0; i < UNBOUNDED_SAMPLES; i++) {
      samples.push(summarize(await withFixtureCopy(template, true, (root, cwd) => measure(root, cwd, i + 1))));
    }
  } else {
    await withFixtureCopy(template, false, async (root, cwd) => {
      for (let i = 0; i < UNBOUNDED_SAMPLES; i++) samples.push(summarize(await measure(root, cwd, i + 1)));
    });
  }
  printSamples(location, samples);
  return undefined;
}

describe.skipIf(process.platform !== "linux").sequential("store CLI counts", () => {
  let fixture: TimingFixture | undefined;
  beforeAll(async () => {
    fixture = await createProjectionTimingTemplates(projectionLatencyCounts);
  }, TEMPLATE_BUILD_TIMEOUT_MS);
  afterAll(async () => { await fixture?.cleanup(); });

  for (const invocation of invocations) {
    const command = `arc ${invocation.args.join(" ")}`;
    const location = { command, case: invocation.case };
    it(`${command} (${invocation.case})`, async () => {
      if (!fixture) throw new Error("Projection fixtures did not build");
      const small = await measureCase(fixture, invocation, { ...location, size: "small" });
      const large = invocation.smallOnly && !invocation.sessionStart ? undefined
        : await measureCase(fixture, invocation, { ...location, size: "large" });

      if (small) expect.soft(compareStoreLatencyCounts(small, storeLatencyBounds, large?.gitStarts),
        `${command} (${invocation.case}, small)`).toEqual([]);
      if (large) expect.soft(compareStoreLatencyCounts(large, storeLatencyBounds, small?.gitStarts),
        `${command} (${invocation.case}, large)`).toEqual([]);
    }, invocation.case === "long-idle" ? LONG_IDLE_TEST_TIMEOUT_MS : CAUGHT_UP_TEST_TIMEOUT_MS);
  }
});
