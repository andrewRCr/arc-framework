/** syncing or refreshing finished work never loads what other finished items hold beyond their metadata */
import { describe, expect, it } from "vitest";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { configureEngineCheckout } from "../helpers/store/projection/engine-fixture.js";
import { preparedRefSync, type RefSyncFixture } from "../helpers/store/ref-sync.js";
import { success } from "../helpers/store/suite-tools.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { HistoryRefSchema, RecordReferenceSchema, recordReferences, type RecordReference, type Store } from "../../src/lib/store/index.js";
import { endProjection, startProjection } from "../../src/lib/store/projection/engine.js";

const quarter = ArchiveQuarterSchema.parse("2026-q4"), archive = `refs/arc/archive/${quarter}`;
const provenance = { verb: "archive", lifecycleAction: "archive" };
const furtherItems = 2;
type Client = RefSyncFixture["a"];
type Prepared = Awaited<ReturnType<typeof prepared>>;

async function open(client: Client, name: string): Promise<RecordReference> {
  const reference = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } });
  const made = success(await client.store.write({ action: "put", reference, expected: null, content: makeMetaFixture(name),
    placement: { kind: "active" }, provenance }));
  success(await client.store.write({ action: "put", reference: recordReferences["work-item/notes"](made.reference.owner), expected: null,
    content: `Notes of ${name}.\n`, provenance }));
  // a companion may be named like metadata without being its folder's metadata
  success(await client.store.write({ action: "put", reference: RecordReferenceSchema.parse({ kind: "work-item/companion", key: "metadata-short.json",
    owner: made.reference.owner }), expected: null, content: `A companion of ${name}.\n`, provenance }));
  return made.reference;
}

async function openCohort(client: Client, name: string): Promise<RecordReference> {
  const reference = RecordReferenceSchema.parse({ kind: "cohort/document", owner: { type: "cohort", name } });
  return success(await client.store.write({ action: "put", reference, expected: null, content: `# Cohort: \`${name}\`\n\n**Purpose:** Group its units.\n`,
    provenance })).reference;
}

/** put an item in a finished quarter, whether it is open or finished in another one */
async function close(client: Client, reference: RecordReference, into = quarter): Promise<void> {
  const { version, content } = success(await client.store.read({ reference }));
  success(await client.store.write({ action: "put", reference, expected: version, content, placement: { kind: "completed", quarter: into }, provenance }));
}

async function editNotes(client: Client, item: RecordReference, content: string): Promise<void> {
  const reference = recordReferences["work-item/notes"](item.owner);
  const { version } = success(await client.store.read({ reference }));
  success(await client.store.write({ action: "put", reference, expected: version, content, provenance }));
}

/** two clones that share one finished item, two open ones, and the given number of unrelated finished units and cohorts */
function prepared(unrelated: number) {
  return preparedRefSync(`archive-read-bounds-${String(unrelated)}`, "default", async (h) => {
    for (let at = 0; at < unrelated; at += 1) {
      await close(h.a, await open(h.a, `unrelated-${String(at)}`));
      await close(h.a, await openCohort(h.a, `unrelated-group-${String(at)}`));
    }
    const finished = await open(h.a, "finished");
    await close(h.a, finished);
    const first = await open(h.a, "first"), second = await open(h.a, "second");
    success(await h.a.store.push());
    if (!("uid" in finished.owner)) throw new Error("The finished item needs a UID");
    const history = HistoryRefSchema.parse(`refs/arc/history/work/${String(finished.owner.uid)}`);
    success(await h.b.store.pull({ history: [history] }));
    return { finished, first, second, history };
  });
}

/** run one step on a store whose Git reads are recorded, and name the archived files it loaded */
async function loadedBy(client: Client, step: (store: Store) => Promise<unknown>): Promise<{ metadata: string[]; other: string[] }> {
  const loaded = new Set<string>();
  await step(createRefStore({ ...client.ports, rawExec: async (...args) => {
    const result = await client.ports.rawExec(...args);
    if (args[0].includes("--batch")) for (const oid of batchBlobs(result.stdout)) loaded.add(oid);
    return result;
  } }));
  // every file the quarter ever held, named without its folder's number, which depends on how many items ended first
  const files = (await client.git(["rev-list", "--objects", archive])).stdout.split("\n").flatMap((line) => {
    const [, oid, path] = /^([0-9a-f]+) \d+[a-z]*_(.+)$/u.exec(line) ?? [];
    return oid && path && loaded.has(oid) ? [path] : [];
  }).sort();
  const isMetadata = (path: string) => /\/metadata-[0-9a-f-]{36}\.json$/u.test(path);
  return { metadata: files.filter(isMetadata), other: files.filter((path) => !isMetadata(path)) };
}

function* batchBlobs(bytes: Uint8Array): Generator<string> {
  for (let at = 0; at < bytes.length;) {
    const end = bytes.indexOf(10, at);
    const [, oid, type, size] = /^([0-9a-f]+) (\w+) (\d+)$/u.exec(new TextDecoder().decode(bytes.subarray(at, end))) ?? [];
    at = end + 1;
    if (!oid) continue;
    if (type === "blob") yield oid;
    at += Number(size) + 1;
  }
}

/** the archived files a checkout's refresh loads once the given change is made */
async function refreshAfter(h: Prepared, change: () => Promise<unknown>): ReturnType<typeof loadedBy> {
  const checkout = h.cloneA;
  const refresh = async (store: Store) => {
    expect(await startProjection({ checkout, store })).toMatchObject({ kind: "ready" });
    await endProjection({ checkout, store });
  };
  await configureEngineCheckout(checkout);
  await refresh(h.a.store);
  await change();
  return loadedBy(h.a, refresh);
}

const steps: Record<string, (h: Prepared) => ReturnType<typeof loadedBy>> = {
  "pulling a finished item's moved history": async (h) => {
    await editNotes(h.a, h.finished, "Edited in one clone.\n");
    success(await h.a.store.push());
    return loadedBy(h.b, async (store) => success(await store.pull({ history: [h.history] })));
  },
  "pulling a finished item's history that both clones moved": async (h) => {
    await editNotes(h.a, h.finished, "Edited in one clone.\n");
    await editNotes(h.b, h.finished, "Edited in the other.\n");
    success(await h.a.store.push());
    return loadedBy(h.b, async (store) => success(await store.pull({ history: [h.history] })));
  },
  "pulling an item that each clone moved to a different quarter": async (h) => {
    await close(h.a, h.finished, ArchiveQuarterSchema.parse("2027-q1"));
    await close(h.b, h.finished, ArchiveQuarterSchema.parse("2027-q2"));
    success(await h.a.store.push());
    return loadedBy(h.b, async (store) => success(await store.pull({ history: [h.history] })));
  },
  "pulling a quarter that both clones moved": async (h) => {
    await close(h.a, h.first);
    await close(h.b, h.second);
    success(await h.a.store.push());
    return loadedBy(h.b, async (store) => success(await store.pull()));
  },
  "comparing the state before and after a close": async (h) => {
    const from = success(await h.a.store.version());
    await close(h.a, h.first);
    const to = success(await h.a.store.version());
    return loadedBy(h.a, async (store) => success(await store.changes({ from, to })));
  },
  "refreshing a checkout after a close": (h) => refreshAfter(h, () => close(h.a, h.first)),
  "refreshing a checkout that shows its cohort's units after a close": async (h) => {
    await h.a.git(["config", "arc.inflightView", "cohort"]);
    return refreshAfter(h, () => close(h.a, h.first));
  },
  "refreshing a checkout that starts to show its cohort's units": (h) =>
    refreshAfter(h, () => h.a.git(["config", "arc.inflightView", "cohort"])),
  "pushing a close": async (h) => {
    await close(h.a, h.first);
    return loadedBy(h.a, async (store) => success(await store.push()));
  },
};

describe("reading an archive that keeps growing", () => {
  it.each(Object.entries(steps))("%s loads only metadata from unrelated finished items", async (_, step) => {
    const few = await step(await prepared(0)), many = await step(await prepared(furtherItems));

    expect(many.other).toEqual(few.other);
    expect(few.metadata.length).toBeGreaterThan(0);
    expect(many.metadata.length - few.metadata.length).toBeLessThanOrEqual(2 * furtherItems);
  }, 60_000);
});
