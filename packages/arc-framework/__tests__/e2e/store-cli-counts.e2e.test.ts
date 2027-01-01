import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  compareStoreLatencyCounts, storeLatencyBounds, unmeasuredStoreLatencyCountRows, type StoreLatencyBounds, type StoreLatencyRun,
} from "../../src/lib/store/projection/latency-bounds.js";
import { ErrandNextResultSchema } from "../../src/commands/errand-next.js";
import { InboxResultSchema, InboxTriageResultSchema, ProjectInboxResultSchema, RouteResultSchema } from "../../src/lib/inbox/index.js";
import { createDefaultRefStorePorts, createRefStore, recordReferences } from "../../src/lib/store/index.js";
import type { PreparedRepositoryTemplate } from "../helpers/prepared-repository.js";
import { grantedErrandCheckout, seedGrantedErrand } from "../helpers/store/granted-errand-checkout.js";
import { invocations, type Invocation, type TimingFixture } from "../helpers/store/cli-invocations.js";
import { measuredJson } from "../helpers/store/cli-output-evidence.js";
import {
  finishedUnitUid, goneId, inboxCountReceiptStates, inboxCountSizes, moveId, namedUnit, readyId, seedInboxCountWorkload, waitingId,
} from "../helpers/store/inbox-count-fixture.js";
import { requireProjectionCatchUp, requireProjectionStart, requireStatePull } from "../helpers/store/cli-run-evidence.js";
import { measureStoreCli, type MeasuredStoreCli } from "../helpers/store/measure-cli.js";
import {
  recordPreparedCopy, resetPreparedCopy, type PreparedCopyRecord,
} from "../helpers/store/projection/timing-copy-reset.js";
import {
  copyProjectionTimingRepository, createProjectionTimingTemplates, projectionLatencyCounts,
} from "../helpers/store/ref-projection-timing.js";
import { TIMING_CURRENT_UNIT } from "../helpers/store/ref-projection-timing-checkouts.js";
import { timingTerms } from "../helpers/store/ref-projection-timing-workload.js";
import { success } from "../helpers/store/suite-tools.js";
import {
  projectionIndexVersion, publishedTimingRefs, seededProjectionWindow, timingUnitCheckout,
} from "../helpers/store/timing-evidence-fixture.js";
import { removeGitBackedDir, removeGitBackedDirs } from "../helpers/temp-repo.js";

const TEMPLATE_BUILD_TIMEOUT_MS = 360_000;
const FIXTURE_COPY_BUDGET_MS = 180_000;
// room for both copies on a slow machine running other test files beside them; the counts do not depend on time
const SETTLED_COPIES_TIMEOUT_MS = 600_000;
const CLI_RUN_TIMEOUT_MS = 120_000;
const TIMEOUT_SAMPLE_ALLOWANCE = 5;
const CAUGHT_UP_TEST_TIMEOUT_MS = 2 * (FIXTURE_COPY_BUDGET_MS + TIMEOUT_SAMPLE_ALLOWANCE * 2 * CLI_RUN_TIMEOUT_MS);
const LONG_IDLE_TEST_TIMEOUT_MS = 2 * TIMEOUT_SAMPLE_ALLOWANCE * (FIXTURE_COPY_BUDGET_MS + CLI_RUN_TIMEOUT_MS);

type Location = Pick<StoreLatencyRun, "command" | "case" | "size">;

const countCases = invocations.map(invocation => {
  const location = { command: `arc ${invocation.args.join(" ")}`, case: invocation.case };
  const small = { ...location, size: "small" } as const;
  const large = { ...location, size: "large" } as const;
  return { invocation, small, large };
});

/** what two commands cost in a granted Errand's own checkout, where each shows the run. the rows above are a design unit's checkout, which reads none. */
const grantedErrandBounds: StoreLatencyBounds = { notKeptKinds: [], rows: {
  "arc status --json": { "caught-up": {
    small: { counts: { gitStarts: 17, decodes: 155, metadataParses: 153, contentParses: 155 } },
    large: { counts: { gitStarts: 17, decodes: 4655, metadataParses: 1653, contentParses: 155 } },
  } },
  "arc agenda session-init --json": { "caught-up": {
    small: { counts: { gitStarts: 109, decodes: 348, metadataParses: 208, contentParses: 208 } },
    large: { counts: { gitStarts: 109, decodes: 12348, metadataParses: 8008, contentParses: 2008 } },
  } },
} };

function templateFor(fixture: TimingFixture, size: Location["size"]): PreparedRepositoryTemplate {
  return size === "small" ? fixture.baseline : fixture.archive;
}

async function prepareCountCopy(
  template: PreparedRepositoryTemplate, prepare?: (root: string) => Promise<void>,
): Promise<PreparedCopyRecord> {
  const root = await copyProjectionTimingRepository(template);
  try {
    await prepare?.(root);
    // preserve the bytes of Git and projection state that commands may rewrite in place
    return await recordPreparedCopy(root, {
      copied: path => (path.startsWith(".git/") && !path.startsWith(".git/objects/"))
        || `/${path}`.includes("/.arc/system/.local/"),
    });
  } catch (error) {
    await removeGitBackedDir(root);
    throw error;
  }
}

function runInvocation(invocation: Invocation, cwd: string): Promise<MeasuredStoreCli> {
  return measureStoreCli(invocation.args, {
    cwd, warmUp: invocation.case === "caught-up", timeout: CLI_RUN_TIMEOUT_MS,
    channels: ["decode", "metadata-parse", "content-parse", "projection-start", "pull"],
  });
}

function currentUnit(fixture: TimingFixture) {
  const current = fixture.owners.find(owner => owner.reference.owner.name === TIMING_CURRENT_UNIT);
  if (!current) throw new Error("Missing fixture current unit");
  return current;
}

async function measureCase(
  fixture: TimingFixture, invocation: Invocation, location: Location, prepared?: PreparedCopyRecord,
): Promise<StoreLatencyRun> {
  const template = templateFor(fixture, location.size);
  const longIdle = invocation.case === "long-idle";
  const window = longIdle ? await seededProjectionWindow(template, currentUnit(fixture)) : undefined;
  const refs = invocation.sessionStart ? await publishedTimingRefs(template.root) : undefined;
  const root = prepared?.root ?? await copyProjectionTimingRepository(template, { longIdle });
  try {
    if (prepared !== undefined) await resetPreparedCopy(prepared);
    const cwd = timingUnitCheckout(root, TIMING_CURRENT_UNIT);
    const before = window ? await projectionIndexVersion(cwd) : null;
    const run = await runInvocation(invocation, cwd);
    if (window) requireProjectionCatchUp(run, { ...window, before, after: await projectionIndexVersion(cwd) });
    else requireProjectionStart(run);
    if (refs) requireStatePull(run, refs);
    invocation.requireOutput(run, fixture, root);
    return { ...location, gitStarts: run.gitStarts.length, events: run.events.filter(event => event.channel !== "object-read") };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`${location.command} (${location.case}, ${location.size}) — ${detail}`, { cause: error });
  } finally {
    if (prepared === undefined) await removeGitBackedDir(root);
  }
}

it.skipIf(process.platform !== "linux")("measures every store CLI count row", () => {
  const locations = countCases.flatMap(({ small, large }) => [small, large]);
  expect(unmeasuredStoreLatencyCountRows(locations, storeLatencyBounds), "Unmeasured count rows").toEqual([]);
});

describe.skipIf(process.platform !== "linux").sequential("store CLI counts", () => {
  let fixture: TimingFixture | undefined;
  beforeAll(async () => {
    fixture = await createProjectionTimingTemplates(projectionLatencyCounts);
  }, TEMPLATE_BUILD_TIMEOUT_MS);
  afterAll(async () => { await fixture?.cleanup(); });

  it.each(["baseline", "archive"] as const)("holds the measured number of distinct terms in the %s fixture's current unit", async size => {
    if (!fixture) throw new Error("Projection fixtures did not build");
    const store = createRefStore(createDefaultRefStorePorts({ checkoutRoot: fixture[size].root, backingRepository: async () => null }));
    const reference = recordReferences["work-item/notes"](currentUnit(fixture).reference.owner);
    const { size: terms } = timingTerms([success(await store.read({ reference }))]);
    expect(terms).toBe(projectionLatencyCounts.workload?.slugWords);
    // the latency bar is stated for a current unit with at least this many, whatever the fixture is set to
    expect(terms).toBeGreaterThanOrEqual(800);
  });

  function registerCases(kind: Invocation["case"], prepared?: ReadonlyMap<Location["size"], PreparedCopyRecord>) {
    for (const { invocation, small: smallLocation, large: largeLocation } of countCases) {
      if (invocation.case !== kind) continue;
      const { command } = smallLocation;
      it(`${command} (${invocation.case})`, async () => {
        if (!fixture) throw new Error("Projection fixtures did not build");
        const smallCopy = prepared?.get("small");
        const largeCopy = prepared?.get("large");
        if (prepared !== undefined && (smallCopy === undefined || largeCopy === undefined)) {
          throw new Error("Caught-up projection copies did not build");
        }
        const small = await measureCase(fixture, invocation, smallLocation, smallCopy);
        const large = await measureCase(fixture, invocation, largeLocation, largeCopy);

        expect.soft(compareStoreLatencyCounts(small, storeLatencyBounds, large.gitStarts),
          `${command} (${invocation.case}, small)`).toEqual([]);
        expect.soft(compareStoreLatencyCounts(large, storeLatencyBounds, small.gitStarts),
          `${command} (${invocation.case}, large)`).toEqual([]);
      }, kind === "long-idle" ? LONG_IDLE_TEST_TIMEOUT_MS : CAUGHT_UP_TEST_TIMEOUT_MS);
    }
  }

  registerCases("long-idle");

  describe("settled copies", () => {
    const copies = new Map<Location["size"], PreparedCopyRecord>();
    beforeAll(async () => {
      if (!fixture) throw new Error("Projection fixtures did not build");
      for (const size of ["small", "large"] as const) {
        copies.set(size, await prepareCountCopy(templateFor(fixture, size)));
      }
    }, SETTLED_COPIES_TIMEOUT_MS);
    afterAll(async () => {
      await removeGitBackedDirs([...copies.values()].flatMap(({ root, snapshot }) => [root, snapshot]));
    }, 2 * FIXTURE_COPY_BUDGET_MS);
    registerCases("caught-up", copies);
  });

  describe("in a granted Errand's own checkout", () => {
    const copies = new Map<Location["size"], PreparedCopyRecord>();
    beforeAll(async () => {
      if (!fixture) throw new Error("Projection fixtures did not build");
      for (const size of ["small", "large"] as const) {
        copies.set(size, await prepareCountCopy(templateFor(fixture, size), root => seedGrantedErrand(root, CLI_RUN_TIMEOUT_MS)));
      }
    }, SETTLED_COPIES_TIMEOUT_MS);
    afterAll(async () => {
      await removeGitBackedDirs([...copies.values()].flatMap(({ root, snapshot }) => [root, snapshot]));
    }, 2 * FIXTURE_COPY_BUDGET_MS);

    async function measure(command: string, size: Location["size"]): Promise<StoreLatencyRun> {
      const copy = copies.get(size);
      if (copy === undefined) throw new Error("The Errand's copies did not build");
      await resetPreparedCopy(copy);
      const run = await runInvocation({ args: command.split(" ").slice(1), case: "caught-up", requireOutput: () => undefined }, grantedErrandCheckout(copy.root));
      requireProjectionStart(run);
      // the run is shown in each, so what it costs is in the counts
      const shown = measuredJson(run, command) as { autonomy?: { state?: string; value?: { state?: string } } };
      expect(shown.autonomy?.value?.state ?? shown.autonomy?.state, `The run that ${command} shows`).toBe("in-force");
      return { command, case: "caught-up", size, gitStarts: run.gitStarts.length, events: run.events.filter(event => event.channel !== "object-read") };
    }

    it.each(Object.keys(grantedErrandBounds.rows))("%s", async command => {
      const small = await measure(command, "small"), large = await measure(command, "large");
      expect.soft(compareStoreLatencyCounts(small, grantedErrandBounds, large.gitStarts), `${command} (small)`).toEqual([]);
      expect.soft(compareStoreLatencyCounts(large, grantedErrandBounds, small.gitStarts), `${command} (large)`).toEqual([]);
    }, CAUGHT_UP_TEST_TIMEOUT_MS);
  });
});

type InboxCountCommand = { label: string; args: readonly string[]; exitCode?: number; check: (run: MeasuredStoreCli, root: string) => void | Promise<void> };

/** where a set of moves is written, below a checkout and out of its status */
const moveRequestFile = ".git/moves.json";

const inboxCountCommands: readonly InboxCountCommand[] = [
  { label: "arc inbox project --json", args: ["inbox", "project", "--json"], check(run: MeasuredStoreCli) {
    const result = ProjectInboxResultSchema.parse(measuredJson(run, "project inbox"));
    expect(result).toMatchObject({ state: "listed", entries: [
      { id: waitingId, status: "waiting", wait: { values: [{ value: namedUnit, state: "open",
        found: [{ type: "work-unit", name: namedUnit }] }] } },
      { id: readyId, status: "ready" },
    ] });
  } },
  { label: "arc errand next --json", args: ["errand", "next", "--json"], check(run: MeasuredStoreCli) {
    const result = ErrandNextResultSchema.parse(measuredJson(run, "queue offer"));
    expect(result).toMatchObject({ state: "available", nextOffer: { key: `project:${readyId}` },
      leftOut: [{ inbox: "project", id: waitingId, reason: expect.stringContaining(namedUnit) }] });
  } },
  { label: "arc route personal to project", args: ["route", moveId, "--from", "personal", "--to", "project"],
    async check(run: MeasuredStoreCli, root: string) {
      const result = RouteResultSchema.parse(measuredJson(run, "move between inboxes"));
      expect(result).toMatchObject({ state: "routed", entryId: moveId, destination: { list: "project" } });
      expect(await inboxCountReceiptStates(root)).toEqual(["not-found", "not-found"]);
    } },
  { label: "arc route --file, with an entry that has left for finished work", args: ["route", "--file", moveRequestFile], exitCode: 1,
    async check(run: MeasuredStoreCli, root: string) {
      expect(RouteResultSchema.parse(measuredJson(run, "set of moves"))).toMatchObject({ state: "settled", entries: [
        { id: moveId, outcome: "routed" }, { id: goneId, outcome: "left", code: "entry-gone", home: { list: finishedUnitUid } }] });
      expect(await inboxCountReceiptStates(root)).toEqual(["not-found", "not-found"]);
    } },
  { label: "arc inbox personal --triage --json", args: ["inbox", "personal", "--triage", "--json"], check(run: MeasuredStoreCli) {
    const result = InboxTriageResultSchema.parse(measuredJson(run, "triage read"));
    expect(result).toMatchObject({ state: "read", undecided: [{ id: moveId }],
      units: [{ name: namedUnit, entries: [moveId], state: "open", items: [{ type: "work-unit", name: namedUnit }] }] });
  } },
];

function inboxWorkCounts(run: MeasuredStoreCli) {
  return {
    gitStarts: run.gitStarts.length,
    objectsRead: run.events.reduce((total, event) => total + (event.channel === "object-read" ? event.payload.count : 0), 0),
    decodes: run.events.filter(({ channel }) => channel === "decode").length,
    metadataParses: run.events.filter(({ channel }) => channel === "metadata-parse").length,
    contentParses: run.events.filter(({ channel }) => channel === "content-parse").length,
  };
}

const inboxMeasureOptions = { warmUp: false, timeout: CLI_RUN_TIMEOUT_MS,
  channels: ["object-read", "decode", "metadata-parse", "content-parse", "projection-start"] } as const;

async function prepareInboxCountRoot(root: string): Promise<string> {
  await seedInboxCountWorkload(root);
  expect(await inboxCountReceiptStates(root)).toEqual(["ok", "ok"]);
  // settle projection before counting a write, which cannot be its own warm-up
  const run = await measureStoreCli(["inbox", "personal", "--json"], { cwd: root, ...inboxMeasureOptions });
  const listed = InboxResultSchema.parse(measuredJson(run, "personal inbox"));
  const version = listed.state === "listed" ? listed.entries.find(({ id }) => id === moveId)?.version : undefined;
  if (version === undefined) throw new Error("The entry to move was not listed");
  return version;
}

async function measureInboxCount(
  { args, check, exitCode }: InboxCountCommand, template: PreparedRepositoryTemplate, prepared: PreparedCopyRecord,
) {
  // Git refreshes the timestamps on existing objects during a write; discard that copy instead of resetting it
  const move = args[0] === "route";
  const root = move ? await copyProjectionTimingRepository(template) : prepared.root;
  try {
    if (!move) await resetPreparedCopy(prepared);
    const version = move ? await prepareInboxCountRoot(root) : "", set = args.includes("--file");
    if (set) await writeFile(join(root, moveRequestFile), JSON.stringify({ schemaVersion: 1, entries:
      [moveId, goneId].map(id => ({ id, from: "personal", expectedVersion: version, to: "project" })) }));
    const argv = move && !set ? [...args, "--expected-version", version] : args;
    const run = await measureStoreCli(argv, { cwd: root, exitCode, ...inboxMeasureOptions });
    requireProjectionStart(run);
    await check(run, root);
    const counts = inboxWorkCounts(run);
    expect(counts.objectsRead, "Objects acquired from Git").toBeGreaterThan(0);
    return counts;
  } finally {
    if (move) await removeGitBackedDir(root);
  }
}

describe.skipIf(process.platform !== "linux").sequential("inbox CLI counts as finished work grows", () => {
  const copies = new Map<Location["size"], PreparedCopyRecord>();
  let fixture: TimingFixture | undefined;
  beforeAll(async () => {
    fixture = await createProjectionTimingTemplates(inboxCountSizes);
    for (const size of ["small", "large"] as const) {
      copies.set(size, await prepareCountCopy(templateFor(fixture, size), async root => {
        await prepareInboxCountRoot(root);
      }));
    }
  }, TEMPLATE_BUILD_TIMEOUT_MS);

  afterAll(async () => {
    await removeGitBackedDirs([...copies.values()].flatMap(({ root, snapshot }) => [root, snapshot]));
    await fixture?.cleanup();
  }, 2 * FIXTURE_COPY_BUDGET_MS);

  it.each(inboxCountCommands)("$label", async command => {
    const smallCopy = copies.get("small"), largeCopy = copies.get("large");
    if (!fixture || !smallCopy || !largeCopy) throw new Error("Inbox count copies did not build");
    const [small, large] = await Promise.all([
      measureInboxCount(command, fixture.baseline, smallCopy),
      measureInboxCount(command, fixture.archive, largeCopy),
    ]);
    expect(large, command.label).toEqual(small);
  }, CAUGHT_UP_TEST_TIMEOUT_MS);
});
