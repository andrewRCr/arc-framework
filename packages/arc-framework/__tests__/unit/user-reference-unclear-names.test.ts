/** a name that no longer resolves to one design unit affects only the notes and scratch folders that use it */
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { resolveForwardDeliverySubject, StoreDeliveryRenameTransitionSource } from "../../src/lib/delivery/plan-resolution.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { writeMetaCurrentWorkflow, writeMetaState } from "../../src/lib/store/kinds/meta/writers.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import type { Store } from "../../src/lib/store/contract.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { createStoreUserReferencePrepareContext } from "../../src/lib/user-reference-reconcile-store.js";
import { runUserReferenceReconcile } from "../../src/lib/user-reference-reconcile.js";
import { applyScratchReconcile } from "../../src/lib/user-reference-scratch.js";
import { createClashDouble } from "../helpers/store/clash-double.js";
import { createDecomposeHarness } from "../helpers/store/decompose-harness.js";
import { lifecycleSuccess as ok } from "../helpers/store/lifecycle-harness.js";
import { importFromClone } from "../helpers/store/terminal-alias-harness.js";

const identity = "test-user";
const person = OwnerIdentitySchema.parse({ type: "person", name: identity });
type Harness = ReturnType<typeof createDecomposeHarness>;

const inboxNaming = (...targets: string[]) => `# Inbox\n\n## Work Unit\n${targets.map((target, index) =>
  `\n### **Concern ${index}**\n- _WU_Target:_ \`${target}\`\n- _Id:_ \`1234567${index}\`\n`).join("")}`;
const memoryNaming = (name: string) =>
  `# Working Memory\n\n## Memories\n\n**A reminder:**\n_Remove when: it is read._\n_Id:_ \`87654321\`\n\nRead ${name} first.\n`;

function prepare({ store }: { store: Store }, workUnit?: string) {
  return createStoreUserReferencePrepareContext({ cwd: "/project", store, identity, ...(workUnit === undefined ? {} : { workUnit }) });
}
async function reconcile(h: { store: Store }) {
  const prepared = ok(await prepare(h));
  return runUserReferenceReconcile({ preparedStore: prepared.preparedStore, transitions: prepared.authority.transitions, apply: true,
    readSurfaces: async () => prepared.surfaces, acquireLock: async () => null, releaseLock: async () => {} });
}
const inboxContent = async (h: Harness) => ok(await h.store.read({ reference: recordReferences["personal/inbox"](person) })).content;
const seedInbox = (h: Harness, ...targets: string[]) => h.seed(recordReferences["personal/inbox"](person), inboxNaming(...targets));
const seedErrand = (h: Harness, name: string) =>
  h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name })), "{}", { kind: "active" });
const inspect = (subject: string) => expect.objectContaining({ subject, kind: "conflict", disposition: "inspect-history" });

/** two live units, each made and renamed on its own machine, that both once held `shared` */
async function formerNameTie(): Promise<Harness & { first: StoreRecord }> {
  const h = createDecomposeHarness(), first = await h.seedRenamedWorkUnit("shared", "first-current");
  await importFromClone(h.store, clone => clone.seedRenamedWorkUnit("shared", "second-current"));
  expect(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("shared") }))
    .toMatchObject({ status: "refused", refusal: { code: "ambiguous-match", tie: { liveness: "live", name: "former" } } });
  return { ...h, first };
}

it("updates other names while a tied one waits for a person, then updates it once one holder completes", async () => {
  const h = await formerNameTie();
  await h.seedRenamedWorkUnit("plain-former", "plain-current");
  await seedInbox(h, "shared", "plain-former");

  expect(await reconcile(h)).toMatchObject({ status: "applied", plan: { advisories: [inspect("shared")] } });
  expect(await inboxContent(h)).toBe(inboxNaming("shared", "plain-current"));
  expect(await reconcile(h)).toMatchObject({ status: "advisory", plan: { edits: [], advisories: [inspect("shared")] } });

  const first = ok(await h.store.read({ reference: h.first.reference }));
  ok(await h.store.write({ ...recordPut(first, { content: writeMetaCurrentWorkflow(writeMetaState(first.content, "Shipped"), null),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }), provenance: { verb: "archive", lifecycleAction: "archive" } }));
  expect(await reconcile(h)).toMatchObject({ status: "applied", plan: { advisories: [] } });
  expect(await inboxContent(h)).toBe(inboxNaming("second-current", "plain-current"));
});

it("shows nothing to a person whose notes use none of the tied names", async () => {
  const h = await formerNameTie();
  await seedInbox(h, "first-current");
  expect(await reconcile(h)).toMatchObject({ status: "clean", plan: { edits: [], advisories: [] } });
});

it.each(["cohort", "Errand"] as const)("asks for a look at a renamed unit's former name that a live %s now holds", async holder => {
  const h = createDecomposeHarness();
  await h.seedRenamedWorkUnit("shared", "current");
  await importFromClone(h.store, clone => holder === "cohort" ? clone.seedCohort("shared") : seedErrand(clone, "shared"));
  await seedInbox(h, "shared");
  await h.seed(recordReferences["personal/working-memory"](person), memoryNaming("shared"));
  expect(await reconcile(h)).toMatchObject({ status: "advisory", plan: { edits: [], advisories: [inspect("shared"), inspect("shared")] } });
});

it("asks for a look at an abandoned unit's name after an Errand takes it", async () => {
  const h = createDecomposeHarness();
  await h.seedRetiredWorkUnit("shared");
  await seedErrand(h, "shared");
  await seedInbox(h, "shared");
  expect(await reconcile(h)).toMatchObject({ status: "advisory", plan: { edits: [], advisories: [inspect("shared")] } });
});

it.each(["an Errand", "a cohort", "two units"] as const)("asks for a look at an ended unit's former name that %s now holds", async holder => {
  const h = createDecomposeHarness();
  await h.seedRetiredWorkUnit(await h.seedRenamedWorkUnit("shared", "ended"));
  if (holder === "an Errand") await importFromClone(h.store, clone => seedErrand(clone, "shared"));
  if (holder === "a cohort") await importFromClone(h.store, clone => clone.seedCohort("shared"));
  const store = holder !== "two units" ? h.store : createClashDouble(h.store, { slug: "shared",
    holders: [(await h.seedMeta("one")).reference, (await h.seedMeta("two")).reference] });
  await seedInbox(h, "shared");
  expect(await reconcile({ store })).toMatchObject({ status: "advisory", plan: { edits: [], advisories: [inspect("shared")] } });
});

it("leaves a former name alone while the unit's current name is tied", async () => {
  const h = createDecomposeHarness();
  const renamed = await h.seedRenamedWorkUnit("former", "shared"), other = await h.seedMeta("other");
  await seedInbox(h, "former");
  const store = createClashDouble(h.store, { slug: "shared", holders: [renamed.reference, other.reference] });
  expect(await reconcile({ store })).toMatchObject({ status: "advisory", plan: { edits: [], advisories: [inspect("former")] } });
  expect(await inboxContent(h)).toBe(inboxNaming("former"));
});

it.each(["tied with another unit's", "held by an Errand"] as const)("reconciles the other notes when the current unit's name is %s", async state => {
  const h = createDecomposeHarness();
  await h.seedRenamedWorkUnit("plain-former", "plain-current");
  await seedInbox(h, "plain-former");
  if (state === "held by an Errand") await seedErrand(h, "shared");
  const store = state === "held by an Errand" ? h.store : createClashDouble(h.store, { slug: "shared",
    holders: [(await h.seedMeta("shared")).reference, (await h.seedMeta("other")).reference] });
  const prepared = ok(await prepare({ store }, "shared"));
  expect(prepared.surfaces.sessionNotes).toBeUndefined();
  expect(prepared.authority.transitions).toEqual([{ subject: "plain-former", outcome: { kind: "rename", targetSlug: "plain-current" } }]);
});

it.each([["shared", "plain-former"], ["plain-former", "shared"]])("holds a plan under a tied name back from its own holders only, stored as %s then %s", async (...records) => {
  const h = await formerNameTie();
  await h.seedRenamedWorkUnit("plain-former", "plain-current");
  const resolve = (currentWorkUnitId: string) => resolveForwardDeliverySubject({ records, currentWorkUnitId,
    recordWorkUnitId: name => name, authority: { status: "established", ref: "store" },
    transitionSource: new StoreDeliveryRenameTransitionSource(h.store) });
  expect(await resolve("plain-current")).toEqual({ status: "match", record: "plain-former" });
  expect(await resolve("unrelated")).toEqual({ status: "no-match" });
  for (const holder of ["first-current", "second-current"]) {
    expect(await resolve(holder)).toEqual({ status: "indeterminate", reason: "ambiguous-subject" });
  }
});

async function scratchFolders(h: { store: Store }, ...names: string[]) {
  const cwd = await mkdtemp(join(tmpdir(), "arc-scratch-unclear-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  const root = join(cwd, ".arc", "user", identity, "scratch", "work-unit");
  for (const name of names) {
    await mkdir(join(root, name), { recursive: true });
    await writeFile(join(root, name, "idea"), name);
  }
  return { root, apply: () => applyScratchReconcile({ cwd, identity, store: h.store }) };
}

it("keeps a scratch folder with a tied name in place and still moves the others", async () => {
  const h = await formerNameTie();
  await h.seedRenamedWorkUnit("plain-former", "plain-current");
  const { root, apply } = await scratchFolders(h, "shared", "plain-former");
  expect(await apply()).toEqual({ moves: [{ from: join(root, "plain-former"), to: join(root, "plain-current") }],
    advisories: [{ path: join(root, "shared"), reason: "ambiguous", text: expect.stringMatching(/stays where it is.*first-current.*second-current/u) }] });
  expect((await readdir(root)).sort()).toEqual(["plain-current", "shared"]);
});

it.each([["no folder", false], ["an empty folder", true]] as const)("keeps a renamed unit's scratch folder in place while its new name is tied and has %s", async (_, present) => {
  const h = createDecomposeHarness();
  const renamed = await h.seedRenamedWorkUnit("former", "shared"), other = await h.seedMeta("other");
  const store = createClashDouble(h.store, { slug: "shared", holders: [renamed.reference, other.reference] });
  const { root, apply } = await scratchFolders({ store }, "former");
  if (present) await mkdir(join(root, "shared"));
  const plan = await apply();
  expect(plan.moves).toEqual([]);
  expect(plan.advisories).toContainEqual({ path: join(root, "former"), reason: "ambiguous", text: expect.stringMatching(/'shared'.*stays where it is/u) });
  expect(await readdir(join(root, "former"))).toEqual(["idea"]);
});

it.each([["ended", true], ["missing", false]] as const)("reports a scratch folder as %s when only an Errand holds its name", async (reason, retired) => {
  const h = createDecomposeHarness();
  if (retired) await h.seedRetiredWorkUnit("shared");
  await seedErrand(h, "shared");
  const { root, apply } = await scratchFolders(h, "shared");
  expect(await apply()).toEqual({ moves: [], advisories: [expect.objectContaining({ path: join(root, "shared"), reason })] });
  expect(await readdir(root)).toEqual(["shared"]);
});

it("reports a scratch folder as ended after two units ended under its name", async () => {
  const h = createDecomposeHarness();
  await h.seedRetiredWorkUnit("shared");
  await h.seedRetiredWorkUnit("shared");
  const { root, apply } = await scratchFolders(h, "shared");
  expect(await apply()).toEqual({ moves: [], advisories: [expect.objectContaining({ path: join(root, "shared"), reason: "ended" })] });
});
