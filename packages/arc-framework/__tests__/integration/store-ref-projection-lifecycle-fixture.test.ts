import { expect, it } from "vitest";
import { timeStoreSetup } from "../helpers/store/profile-timing.js";
import { createDefaultRefStorePorts, createRefStore, type ListInput } from "../../src/lib/store/index.js";
import { parseLineageRecord } from "../../src/lib/store/kinds/lineage/index.js";
import { createProjectionTimingTemplates, copyProjectionTimingRepository } from "../helpers/store/ref-projection-timing.js";
import { success } from "../helpers/store/suite-tools.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { timeLimit } from "../helpers/time-limit.js";

// a hang guard only: these cases check what the fixture holds, not how fast it builds. Windows builds the templates
// several times slower, up to 42 s a case.
const FIXTURE_TIMEOUT_MS = process.platform === "win32" ? timeLimit("interim300s") : timeLimit("interim90s");
const reducedCounts = {
  backlog: 3, active: 2, archived: 4, quarters: 2, archiveExtra: 0,
  lifecycle: {
    renamedBacklog: 2,
    small: { abandoned: 1, decomposed: 1 },
    large: { abandoned: 2, decomposed: 3, renamedAbandoned: 1, renamedDecomposed: 1 },
  },
};

async function withFixture(check: (small: ReturnType<typeof createRefStore>, large: ReturnType<typeof createRefStore>) => Promise<void>) {
  const fixture = await createProjectionTimingTemplates(reducedCounts);
  const roots: string[] = [];
  try {
    const copy = (template: typeof fixture.baseline) => timeStoreSetup(async () => {
      const root = await copyProjectionTimingRepository(template);
      roots.push(root);
      return createRefStore(createDefaultRefStorePorts({ checkoutRoot: root, backingRepository: async () => null }));
    });
    await check(await copy(fixture.baseline), await copy(fixture.archive));
  } finally {
    await removeGitBackedDirs(roots);
    await fixture.cleanup();
  }
}

async function records(store: ReturnType<typeof createRefStore>, input: ListInput) {
  const listing = success(await store.list(input));
  if (listing.status === "absent") return [];
  if (listing.status !== "complete") throw new Error(listing.condition);
  expect(listing.diagnostics).toEqual([]);
  expect(listing.missed).toBe(false);
  return listing.records;
}

it("lists each lifecycle role and shares identical live records across both sizes", async () => {
  await withFixture(async (small, large) => {
    const liveListings = [];
    for (const [store, archived, abandoned, decomposed] of [[small, 0, 1, 1], [large, 4, 2, 3]] as const) {
      const units = await records(store, { family: "work-item", kind: "work-item/meta" });
      expect(units.filter(record => record.placement?.kind === "completed")).toHaveLength(archived);
      expect(units.filter(record => record.placement?.kind === "active")).toHaveLength(2);
      const backlog = units.filter(record => record.placement?.kind === "backlog");
      expect(backlog).toHaveLength(3);
      expect(backlog.filter(record => record.aliases?.length)).toHaveLength(2);
      const transitions = (await records(store, { family: "lineage", kind: "lineage/transition" }))
        .map(record => parseLineageRecord(record.content));
      expect(transitions.filter(transition => transition?.kind === "abandon")).toHaveLength(abandoned);
      expect(transitions.filter(transition => transition?.kind === "decompose")).toHaveLength(decomposed);
      liveListings.push((await records(store, { family: "work-item" })).filter(record => record.placement?.kind !== "completed"));
    }
    expect(liveListings[0]).toEqual(liveListings[1]);
  });
}, FIXTURE_TIMEOUT_MS);

it.each([["abandoned", "abandon"], ["decomposed", "decompose"]] as const)(
  "finds a renamed %s unit's transition by either name", async (role, kind) => {
    await withFixture(async (_small, large) => {
      const name = `timing-${role}-0000`;
      const current = success(await large.lookup({ kind: "lineage", origin: name }));
      const former = success(await large.lookup({ kind: "lineage", origin: `timing-former-${role}-0000` }));
      expect(former.reference).toEqual(current.reference);
      expect(current.reference).toMatchObject({ kind: "lineage/transition", owner: { name } });
      const record = success(await large.read({ reference: current.reference }));
      expect(parseLineageRecord(record.content)).toMatchObject({ kind, origin: { name } });
    });
  }, FIXTURE_TIMEOUT_MS,
);

it("rebuilds the same ordered records and store versions", async () => {
  const snapshot = async (store: ReturnType<typeof createRefStore>) => ({
    units: await records(store, { family: "work-item" }),
    transitions: await records(store, { family: "lineage", kind: "lineage/transition" }),
    version: success(await store.version()),
  });
  await withFixture(async (small, large) => {
    const originals = [await snapshot(small), await snapshot(large)];
    await withFixture(async (rebuiltSmall, rebuiltLarge) => {
      const rebuilt = [await snapshot(rebuiltSmall), await snapshot(rebuiltLarge)];
      expect(rebuilt.map(store => store.units)).toEqual(originals.map(store => store.units));
      expect(rebuilt.map(store => store.transitions)).toEqual(originals.map(store => store.transitions));
      expect(rebuilt.map(store => store.version)).toEqual(originals.map(store => store.version));
    });
  });
}, FIXTURE_TIMEOUT_MS);
