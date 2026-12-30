import { expect, it } from "vitest";
import { ParsedMetaRecordSchema } from "../../src/lib/active/meta-schema.js";
import { compileStateFreshness } from "../../src/commands/agenda/context.js";
import { deriveRestateCandidates } from "../../src/lib/handoff/restate-candidates.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createDefaultRefStorePorts, createRefStore, type Store } from "../../src/lib/store/index.js";
import { createProjectionEnginePorts } from "../../src/lib/store/projection/engine-ports.js";
import { endProjection, startProjection } from "../../src/lib/store/projection/engine.js";
import { readProjectionIndex } from "../../src/lib/store/projection/index-file.js";
import { locateProjection } from "../../src/lib/store/projection/location.js";
import { makeGitExec } from "../helpers/integration.js";
import { copyProjectionTimingRepository, createProjectionTimingTemplates } from "../helpers/store/ref-projection-timing.js";
import { success } from "../helpers/store/suite-tools.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { timeLimit } from "../helpers/time-limit.js";

// a hang guard only: these cases check what the fixture holds, not how fast it builds. Windows builds the templates
// several times slower, up to 77 s a case.
const FIXTURE_TIMEOUT_MS = process.platform === "win32" ? timeLimit("derived332526ms") : timeLimit("derived98527ms");
const WINDOW_WRITES = 6;
const reducedCounts = {
  backlog: 4, active: 3, archived: 2, quarters: 2, archiveExtra: 0,
  lifecycle: {
    renamedBacklog: 2,
    small: { abandoned: 1, decomposed: 1 },
    large: { abandoned: 2, decomposed: 2, renamedAbandoned: 1, renamedDecomposed: 1 },
  },
  workload: { slugWords: 16 },
  linkedCheckouts: 3,
  windowWrites: WINDOW_WRITES,
};

const currentName = SlugSchema.parse("timing-active-0000");
const openStore = (checkoutRoot: string) =>
  createRefStore(createDefaultRefStorePorts({ checkoutRoot, backingRepository: async () => null }));

async function checkouts(root: string): Promise<Map<string, string>> {
  const { stdout } = await makeGitExec(root)("git", ["worktree", "list", "--porcelain", "-z"]);
  return new Map(stdout.split("\0\0").flatMap(record => {
    const fields = record.split("\0");
    const checkout = fields[0]?.slice("worktree ".length);
    const branch = fields.find(field => field.startsWith("branch "))?.slice("branch refs/heads/".length);
    return checkout && branch ? [[branch, checkout]] : [];
  }));
}

async function handoff(store: Store) {
  const unit = success(await store.lookup({ kind: "slug", slug: currentName }));
  const listing = success(await store.list({ family: "work-item", owner: unit.reference.owner, kind: "work-item/meta" }));
  if (listing.status !== "complete") throw new Error(`Expected the current unit's meta, received ${listing.status}`);
  expect(listing.records).toHaveLength(1);
  const fields = ParsedMetaRecordSchema.parse(listing.records[0]?.fields);
  expect(fields.stateAtHandoff).not.toBeNull();
  expect(fields.commitAtHandoff).not.toBeNull();
  if (!fields.stateAtHandoff || !fields.commitAtHandoff) throw new Error("Missing handoff anchors");
  return { reference: unit.reference, from: fields.stateAtHandoff, commit: fields.commitAtHandoff, cohort: fields.cohort };
}

it("compares the current unit's saved handoff with its task, notes, cohort and intervening units' changes", async () => {
  const fixture = await createProjectionTimingTemplates(reducedCounts);
  const windowBatches: Array<Set<string | undefined>> = [];
  try {
    for (const { root } of [fixture.baseline, fixture.archive]) {
      const exec = makeGitExec(root);
      const store = openStore(root);
      const { reference, from, commit, cohort } = await handoff(store);
      const to = success(await store.version());
      const changes = success(await store.changes({ from, to }));
      const batches = new Set(changes.map(change => "batchId" in change.provenance ? change.provenance.batchId : undefined));
      expect(batches.size).toBe(WINDOW_WRITES);
      for (const batch of batches) expect(batch).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/u);
      windowBatches.push(batches);
      expect(changes.map(change => [change.reference.owner.name, change.reference.kind])).toEqual(expect.arrayContaining([
        [currentName, "work-item/meta"],
        [currentName, "work-item/task-list"],
        [currentName, "work-item/notes"],
        ["timing-cohort", "cohort/document"],
        ["timing-active-0001", "work-item/notes"],
        ["timing-active-0002", "work-item/notes"],
      ]));
      expect((await exec("git", ["rev-parse", `feat/${currentName}^`])).stdout.trim()).toBe(commit);
      const note = await compileStateFreshness(store, from, reference, cohort);
      expect(note?.text).toContain(`work-item/task-list ${currentName}`);
      expect(note?.text).toContain(`work-item/notes ${currentName}`);
      expect(note?.text).toContain("cohort/document timing-cohort");
      expect(note?.text).not.toMatch(/timing-active-000[12]/u);
      const cwd = (await checkouts(root)).get(`feat/${currentName}`);
      if (!cwd) throw new Error("No linked checkout for the current unit");
      const candidates = await deriveRestateCandidates({
        cwd, store, workUnit: reference, sessionNotes: null, exec: makeGitExec(cwd),
      });
      expect(candidates.baselineSignal).toBeUndefined();
      expect(candidates.commitsSinceHandoff.map(change => change.subject)).toContain("Refine unit implementation");
      expect(candidates.tasksClosedSinceHandoff).toHaveLength(1);
      expect(candidates.noteFileChangesSinceHandoff).toEqual([expect.stringMatching(/notes-timing-active-0000\.md$/u)]);
    }
    expect(windowBatches[0]).toEqual(windowBatches[1]);
  } finally {
    await fixture.cleanup();
  }
}, FIXTURE_TIMEOUT_MS);

async function projectionVersion(checkout: string) {
  const location = await locateProjection(checkout, createProjectionEnginePorts(checkout));
  const disk = await readProjectionIndex(location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error(`No projection index at ${checkout}: ${disk.kind}`);
  return disk.index.state;
}

it("copies one linked projection at a resolvable older state and catches it up by replay", async () => {
  const fixture = await createProjectionTimingTemplates(reducedCounts);
  const roots: string[] = [];
  try {
    for (const template of [fixture.baseline, fixture.archive]) {
      const caughtUp = await copyProjectionTimingRepository(template);
      roots.push(caughtUp);
      const root = await copyProjectionTimingRepository(template, { longIdle: true });
      roots.push(root);
      const store = openStore(root);
      const to = success(await store.version());
      expect(to).toBe(success(await openStore(caughtUp).version()));
      for (const checkout of (await checkouts(caughtUp)).values()) expect(await projectionVersion(checkout)).toBe(to);

      const paths = await checkouts(root);
      expect(paths.size).toBe(reducedCounts.linkedCheckouts + 1);
      const branch = `feat/${currentName}`;
      const checkout = paths.get(branch);
      if (!checkout) throw new Error("No linked checkout for the current unit");
      const { from } = await handoff(store);
      expect(await projectionVersion(checkout)).toBe(from);
      for (const [name, path] of paths) {
        if (name !== branch) expect(await projectionVersion(path)).toBe(to);
      }

      const exec = makeGitExec(root);
      const tips = async (version: string) => (await exec("git", ["ls-tree", "-r", "--format=%(objectname)", version]))
        .stdout.trim().split("\n");
      const { stdout } = await exec("git", ["rev-list", "--count", ...await tips(to), "--not", ...await tips(from)]);
      expect(Number(stdout.trim())).toBe(WINDOW_WRITES);
      expect(success(await store.changes({ from, to }))).toHaveLength(WINDOW_WRITES);

      const input = { checkout, store: openStore(checkout) };
      const started = await startProjection(input);
      await endProjection(input);
      expect(started).toMatchObject({ kind: "ready", applied: "replayed", version: to });
      expect(await projectionVersion(checkout)).toBe(to);
    }
  } finally {
    await removeGitBackedDirs(roots);
    await fixture.cleanup();
  }
}, FIXTURE_TIMEOUT_MS);
