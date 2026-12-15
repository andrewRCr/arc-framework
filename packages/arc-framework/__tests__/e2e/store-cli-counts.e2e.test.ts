import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  compareStoreLatencyCounts, storeLatencyBounds, unmeasuredStoreLatencyCountRows, type StoreLatencyRun,
} from "../../src/lib/store/projection/latency-bounds.js";
import type { PreparedRepositoryTemplate } from "../helpers/prepared-repository.js";
import { invocations, type Invocation, type TimingFixture } from "../helpers/store/cli-invocations.js";
import { requireProjectionCatchUp, requireProjectionStart, requireStatePull } from "../helpers/store/cli-run-evidence.js";
import { measureStoreCli, type MeasuredStoreCli } from "../helpers/store/measure-cli.js";
import {
  copyProjectionTimingRepository, createProjectionTimingTemplates, projectionLatencyCounts,
} from "../helpers/store/ref-projection-timing.js";
import { TIMING_CURRENT_UNIT } from "../helpers/store/ref-projection-timing-checkouts.js";
import {
  projectionIndexVersion, publishedTimingRefs, seededProjectionWindow, timingUnitCheckout,
} from "../helpers/store/timing-evidence-fixture.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

const TEMPLATE_BUILD_TIMEOUT_MS = 360_000;
const FIXTURE_COPY_BUDGET_MS = 180_000;
const CLI_RUN_TIMEOUT_MS = 120_000;
const TIMEOUT_SAMPLE_ALLOWANCE = 5;
const CAUGHT_UP_TEST_TIMEOUT_MS = 2 * (FIXTURE_COPY_BUDGET_MS + TIMEOUT_SAMPLE_ALLOWANCE * 2 * CLI_RUN_TIMEOUT_MS);
const LONG_IDLE_TEST_TIMEOUT_MS = 2 * TIMEOUT_SAMPLE_ALLOWANCE * (FIXTURE_COPY_BUDGET_MS + CLI_RUN_TIMEOUT_MS);

type Location = Pick<StoreLatencyRun, "command" | "case" | "size">;

const countCases = invocations.map(invocation => {
  const location = { command: `arc ${invocation.args.join(" ")}`, case: invocation.case };
  const small = { ...location, size: "small" } as const;
  const large = { ...location, size: "large" } as const;
  return { invocation, small, large: invocation.smallOnly && !invocation.sessionStart ? undefined : large };
});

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

async function measureCase(fixture: TimingFixture, invocation: Invocation, location: Location): Promise<StoreLatencyRun> {
  const template = location.size === "small" ? fixture.baseline : fixture.archive;
  const longIdle = invocation.case === "long-idle";
  const current = fixture.owners.find(owner => owner.reference.owner.name === TIMING_CURRENT_UNIT);
  if (!current) throw new Error("Missing fixture current unit");
  const window = longIdle ? await seededProjectionWindow(template, current) : undefined;
  const refs = invocation.sessionStart ? await publishedTimingRefs(template.root) : undefined;
  return await withFixtureCopy(template, longIdle, async (root, cwd) => {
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
      throw new Error(`${location.command} (${location.case}, ${location.size}) — ${detail}`, { cause: error });
    }
  });
}

it.skipIf(process.platform !== "linux")("measures every store CLI count row", () => {
  const locations = countCases.flatMap(({ small, large }) => large ? [small, large] : [small]);
  expect(unmeasuredStoreLatencyCountRows(locations, storeLatencyBounds), "Unmeasured count rows").toEqual([]);
});

describe.skipIf(process.platform !== "linux").sequential("store CLI counts", () => {
  let fixture: TimingFixture | undefined;
  beforeAll(async () => {
    fixture = await createProjectionTimingTemplates(projectionLatencyCounts);
  }, TEMPLATE_BUILD_TIMEOUT_MS);
  afterAll(async () => { await fixture?.cleanup(); });

  for (const { invocation, small: smallLocation, large: largeLocation } of countCases) {
    const { command } = smallLocation;
    it(`${command} (${invocation.case})`, async () => {
      if (!fixture) throw new Error("Projection fixtures did not build");
      const small = await measureCase(fixture, invocation, smallLocation);
      const large = largeLocation ? await measureCase(fixture, invocation, largeLocation) : undefined;

      expect.soft(compareStoreLatencyCounts(small, storeLatencyBounds, large?.gitStarts),
        `${command} (${invocation.case}, small)`).toEqual([]);
      if (large) expect.soft(compareStoreLatencyCounts(large, storeLatencyBounds, small.gitStarts),
        `${command} (${invocation.case}, large)`).toEqual([]);
    }, invocation.case === "long-idle" ? LONG_IDLE_TEST_TIMEOUT_MS : CAUGHT_UP_TEST_TIMEOUT_MS);
  }
});
