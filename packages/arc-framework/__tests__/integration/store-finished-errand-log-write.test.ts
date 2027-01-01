/** what one write to an open Errand's autonomy log costs beside finished Errands that keep their own */
import { mkdtemp, rm } from "node:fs/promises";
import { channel } from "node:diagnostics_channel";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { recordReferences } from "../../src/lib/store/index.js";
import type { ObjectReadEvent } from "../../src/lib/store/diagnostics.js";
import { endProjection, startProjection } from "../../src/lib/store/projection/engine.js";
import { createProjectionFanOutDependencies } from "../../src/lib/store/projection/fan-out-binding.js";
import { withFanOut } from "../../src/lib/store/projection/with-fan-out.js";
import { makeGitExec } from "../helpers/integration.js";
import { createFinishedErrandTemplates, errandStore, logEntries, openErrands, withLogEntry, type FinishedErrandFixture, type FinishedErrandSet } from "../helpers/store/finished-errand-fixture.js";
import { expectNamesAlone, finishedSets, measureFinishedSets, stateReads, type StateReads } from "../helpers/store/finished-errand-reads.js";
import { readGitStarts } from "../helpers/store/measure-cli.js";
import { copyProjectionTimingRepository } from "../helpers/store/ref-projection-timing.js";
import { settleTimingCheckouts, TIMING_CURRENT_UNIT, timingLinkedUnits } from "../helpers/store/ref-projection-timing-checkouts.js";
import { success } from "../helpers/store/suite-tools.js";
import { projectionIndexVersion, timingUnitCheckout } from "../helpers/store/timing-evidence-fixture.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

const TEMPLATE_BUILD_TIMEOUT_MS = 180_000;
const CASE_TIMEOUT_MS = 120_000;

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

/** write one log entry from the current unit's checkout, with this many other checkouts that each ran a command first */
async function writeLog(set: FinishedErrandSet, others: number): Promise<StateReads> {
  const template = fixture?.templates.find(each => each.set.count === set.count && each.set.withRecords === set.withRecords)?.template;
  if (!fixture || !template) throw new Error("The finished Errands did not build");
  const root = await copyProjectionTimingRepository(template), checkout = timingUnitCheckout(root, TIMING_CURRENT_UNIT);
  const store = withFanOut(errandStore(checkout), createProjectionFanOutDependencies(checkout));
  try {
    const linked = timingLinkedUnits(fixture.owners, fixture.counts.linkedCheckouts ?? 0).map(({ reference }) => timingUnitCheckout(root, reference.owner.name))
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
    const reads = await counted(root, async () => {
      success(await store.write({ action: "put", reference: log.reference, expected: log.version, content: withLogEntry(owner, log.content, logEntries),
        provenance: { verb: "fixture", lifecycleAction: "save" } }));
    });
    await endProjection(command);

    const after = success(await store.version());
    expect(after).not.toBe(before);
    for (const path of checkouts) expect(await projectionIndexVersion(path), path).toBe(after);
    return reads;
  } finally { await removeGitBackedDir(root); }
}

it("costs more with each checkout it refreshes, and the same beside more finished Errands", async () => {
  const two = await measureFinishedSets(set => writeLog(set, 2), { inTurn: true });
  const four = await measureFinishedSets(set => writeLog(set, 4), { inTurn: true });

  expectNamesAlone(two);
  expectNamesAlone(four);
  expect(four.large.kept.gitStarts).toBeGreaterThan(two.large.kept.gitStarts);
}, CASE_TIMEOUT_MS);
