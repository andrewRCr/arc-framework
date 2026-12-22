import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { MetaPauseSchema } from "../../src/lib/active/meta-schema.js";
import { markPausedWorkItem } from "../../src/lib/session-init/paused-work.js";
import type { Store } from "../../src/lib/store/contract.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { planScratchReconcile } from "../../src/lib/user-reference-scratch.js";
import { createDecomposeHarness } from "../helpers/store/decompose-harness.js";
import { missingLookup, missingRecord, refused } from "../helpers/store/refusals.js";
import { importRetiredAlias } from "../helpers/store/terminal-alias-harness.js";

const scratch = {
  name: "scratch",
  async read(store: Store, slug: string) {
    const cwd = await mkdtemp(join(tmpdir(), "arc-scratch-former-name-"));
    onTestFinished(() => rm(cwd, { recursive: true, force: true }));
    await mkdir(join(cwd, ".arc", "user", "test-user", "scratch", "work-unit", slug), { recursive: true });
    const plan = await planScratchReconcile({ cwd, identity: "test-user", store });
    return plan.advisories.map(({ reason }) => reason);
  },
  ended: ["ended"],
};
const pausedWork = {
  name: "paused work",
  async read(store: Store, slug: string) {
    const pause = MetaPauseSchema.parse({ pausedBy: "test-user", since: "2026-12-01T00:00:00Z",
      reason: "Waiting for a prerequisite", waitsOn: { kind: "work-unit", slug }, resumeNotes: "Check the prerequisite", open: false });
    return (await markPausedWorkItem({ slug: "paused-unit", pause },
      { store, now: new Date(pause.since), reviewAfterDays: 14 })).marks;
  },
  ended: ["review-due"],
};
const consumers = [scratch, pausedWork];

async function fixture(formerNames = ["former-name"]) {
  const h = createDecomposeHarness();
  await h.seedRetiredWorkUnit(await h.seedRenamedWorkUnit("former-name", "first-terminal"));
  const store = Object.create(h.store) as Store;
  // exercise the listing fallback on a store whose lookup has no former terminal names
  store.lookup = async input => input.kind === "lineage" && formerNames.includes(input.origin)
    ? refused(missingLookup(input)) : h.store.lookup(input);
  store.history = async ({ reference }) => refused(missingRecord(reference, undefined));
  return { h, store };
}

it.each(consumers)("$name resolves a former name from its listing when history is absent", async ({ read, ended }) => {
  const { store } = await fixture();
  expect(await read(store, "former-name")).toEqual(ended);
});

it.each(consumers)("$name refuses an incomplete terminal listing and succeeds once it is complete", async ({ read, ended }) => {
  const { h, store } = await fixture();
  let incomplete = true;
  store.list = async input => {
    const listing = await h.store.list(input);
    return incomplete && input.family === "lineage" && listing.status === "ok" && listing.result.status === "complete"
      ? { status: "ok", result: { ...listing.result, missed: true } } : listing;
  };

  await expect(read(store, "former-name")).rejects.toThrow(/incomplete.*repair the lineage inventory and retry/iu);
  incomplete = false;
  expect(await read(store, "former-name")).toEqual(ended);
});

it.each(consumers)("$name refuses a conflicted transition anywhere in the listing", async ({ read, ended }) => {
  const { h, store } = await fixture();
  const unrelated = await h.seedRetiredWorkUnit("unrelated-terminal");
  const conflict = recordReferences["lineage/conflict-record"](unrelated.reference.owner, "00000000-0000-4000-8000-000000000001");
  let conflicted = true;
  store.list = async input => {
    const listing = await h.store.list(input);
    if (!conflicted || input.family !== "lineage" || listing.status !== "ok" || listing.result.status !== "complete") return listing;
    return { status: "ok", result: { ...listing.result, records: listing.result.records.map(record =>
      record.reference.owner.name === unrelated.reference.owner.name ? { ...record, conflicts: [conflict] } : record) } };
  };

  const refusedRead = read(store, "former-name");
  await expect(refusedRead).rejects.toThrow(/resolve.*retry/iu);
  await expect(refusedRead).rejects.toThrow(JSON.stringify(conflict));
  conflicted = false;
  expect(await read(store, "former-name")).toEqual(ended);
});

async function sharedFormerName() {
  const { h, store } = await fixture(["former-name", "other-former"]);
  await importRetiredAlias(h.store, "former-name", "second-terminal");
  await h.seedRetiredWorkUnit(await h.seedRenamedWorkUnit("other-former", "third-terminal"));
  return store;
}

it("paused work refuses only the requested ambiguous former name", async () => {
  const store = await sharedFormerName(), { read, ended } = pausedWork;
  const refusal = /ambiguous terminal lineage.*former-name.*first-terminal.*second-terminal.*name the intended.*retry/iu;
  await expect(read(store, "former-name")).rejects.toThrow(refusal);
  expect(await read(store, "other-former")).toEqual(ended);
});

it("scratch reports a former name two ended units held as ended", async () => {
  const store = await sharedFormerName(), { read, ended } = scratch;
  expect(await read(store, "former-name")).toEqual(ended);
  expect(await read(store, "other-former")).toEqual(ended);
});
