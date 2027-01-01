/** what one write to an open Errand's autonomy log costs, and its close, beside finished Errands that keep their own */
import { mkdtemp, rm } from "node:fs/promises";
import { channel } from "node:diagnostics_channel";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { appendToErrandLog, type ErrandLogTarget } from "../../src/lib/merge-word/errand-log-append.js";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import { recordReferences, type StoreRecord } from "../../src/lib/store/index.js";
import type { ObjectReadEvent } from "../../src/lib/store/diagnostics.js";
import { endProjection, startProjection } from "../../src/lib/store/projection/engine.js";
import { createProjectionFanOutDependencies } from "../../src/lib/store/projection/fan-out-binding.js";
import { withFanOut } from "../../src/lib/store/projection/with-fan-out.js";
import { observeRecords } from "../../src/lib/store/record-observations.js";
import { drawingFrom, MERGE_ENTRIES, WRITTEN_AT } from "../fixtures/merge-word-log.js";
import { makeGitExec } from "../helpers/integration.js";
import {
  closeErrands, createFinishedErrandTemplates, errandStore, logEntries, openErrands, type FinishedErrandFixture, type FinishedErrandSet,
} from "../helpers/store/finished-errand-fixture.js";
import { expectNamesAlone, finishedSets, measureFinishedSets, stateReads, type StateReads } from "../helpers/store/finished-errand-reads.js";
import { readGitStarts } from "../helpers/store/measure-cli.js";
import { copyProjectionTimingRepository } from "../helpers/store/ref-projection-timing.js";
import { settleTimingCheckouts, TIMING_CURRENT_UNIT, timingLinkedUnits } from "../helpers/store/ref-projection-timing-checkouts.js";
import { success } from "../helpers/store/suite-tools.js";
import { projectionIndexVersion, timingUnitCheckout } from "../helpers/store/timing-evidence-fixture.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

const TEMPLATE_BUILD_TIMEOUT_MS = 180_000;
const CASE_TIMEOUT_MS = 120_000;
const addedId = "0a1b2c3d";

/** the two ways a caller names the log it adds to: as it read the log, or whatever the log holds by then */
const targets: Record<string, (log: StoreRecord) => ErrandLogTarget | undefined> = {
  "the log its caller read": log => observeRecords([log])[0],
  "a log its caller did not read": ({ reference }) => ({ reference }),
};

let fixture: FinishedErrandFixture | undefined;
beforeAll(async () => { fixture = await createFinishedErrandTemplates(finishedSets); }, TEMPLATE_BUILD_TIMEOUT_MS);
afterAll(async () => { await fixture?.cleanup(); });

/** run one operation in this process and count its Git starts and the objects it reads */
async function counted(root: string, operation: () => Promise<void>): Promise<StateReads> {
  const directory = await mkdtemp(join(tmpdir(), "arc-log-write-")), trace = join(directory, "git.jsonl");
  const reads: ObjectReadEvent[] = [], objectReads = channel("arc:store:object-read");
  const listener = (event: unknown) => { reads.push(event as ObjectReadEvent); };
  objectReads.subscribe(listener);
  vi.stubEnv("GIT_TRACE2_EVENT", trace);
  try { await operation(); } finally { vi.unstubAllEnvs(); objectReads.unsubscribe(listener); }
  try { return await stateReads(root, { gitStarts: (await readGitStarts(trace)).length, reads }); }
  finally { await rm(directory, { recursive: true, force: true }); }
}

async function copyOf(set: FinishedErrandSet): Promise<string> {
  const template = fixture?.templates.find(each => each.set.count === set.count && each.set.withRecords === set.withRecords)?.template;
  if (!template) throw new Error("The finished Errands did not build");
  return copyProjectionTimingRepository(template);
}

/** write one log entry from the current unit's checkout, with this many other checkouts that each ran a command first */
async function writeLog(set: FinishedErrandSet, others: number, target: (log: StoreRecord) => ErrandLogTarget | undefined): Promise<StateReads> {
  const root = await copyOf(set), checkout = timingUnitCheckout(root, TIMING_CURRENT_UNIT);
  const store = withFanOut(errandStore(checkout), createProjectionFanOutDependencies(checkout));
  try {
    const linked = timingLinkedUnits(fixture?.owners ?? [], fixture?.counts.linkedCheckouts ?? 0).map(({ reference }) => timingUnitCheckout(root, reference.owner.name))
      .filter(path => path !== checkout);
    for (const path of linked.splice(others - 1)) await makeGitExec(root)("git", ["worktree", "remove", "--force", path]);
    const checkouts = [checkout, root, ...linked];
    expect(checkouts).toHaveLength(others + 1);
    const [owner] = await openErrands(store, ["in-progress"], true);
    if (!owner) throw new Error("The Errand did not open");
    await settleTimingCheckouts(root);
    const before = success(await store.version());
    for (const path of checkouts) expect(await projectionIndexVersion(path), path).toBe(before);

    const command = { store, checkout };
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    const log = success(await store.read({ reference: recordReferences["work-item/autonomy-log"](owner) }));
    const held = target(log);
    if (!held) throw new Error("The log was not observed");
    const reads = await counted(root, async () => {
      expect(await appendToErrandLog(store, { log: held, entry: MERGE_ENTRIES.ending, draw: { at: WRITTEN_AT, random: drawingFrom(addedId) },
        provenance: { verb: "fixture", lifecycleAction: "save" } })).toMatchObject({ status: "ok", result: { id: addedId } });
    });
    await endProjection(command);

    const after = success(await store.version());
    expect(after).not.toBe(before);
    for (const path of checkouts) expect(await projectionIndexVersion(path), path).toBe(after);
    const stored = readErrandLog(success(await store.read({ reference: log.reference })).content);
    expect(stored.status === "read" && stored.entries.map(({ id }) => id).slice(logEntries)).toEqual([addedId]);
    return reads;
  } finally { await removeGitBackedDir(root); }
}

/** close one Errand as the store takes it, without a command around it */
async function closeOne(set: FinishedErrandSet): Promise<StateReads> {
  const root = await copyOf(set), store = errandStore(root);
  try {
    const owners = await openErrands(store, ["in-progress"], set.withRecords);
    return await counted(root, () => closeErrands(store, owners));
  } finally { await removeGitBackedDir(root); }
}

it.each(Object.entries(targets))("an entry added to %s costs more with each checkout it refreshes, and the same beside more finished Errands", async (_, target) => {
  const largest = finishedSets.filter(({ withRecords }) => withRecords).at(-1);
  if (!largest) throw new Error("No set of finished Errands keeps a log");
  const four = await measureFinishedSets(set => writeLog(set, 4, target), { inTurn: true });
  // one set is enough here: whether finished Errands add anything is settled where there are more checkouts to add it in
  const two = await writeLog(largest, 2, target);

  expectNamesAlone(four);
  expect(four.large.kept.gitStarts).toBeGreaterThan(two.gitStarts);
}, CASE_TIMEOUT_MS);

it("the close of an Errand opens its own log alone", async () => {
  expectNamesAlone(await measureFinishedSets(closeOne, { inTurn: true }), { subjects: ["in-progress"] });
}, CASE_TIMEOUT_MS);
