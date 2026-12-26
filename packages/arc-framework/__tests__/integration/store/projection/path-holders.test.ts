/** two live work items sharing a slug: the checkout shows one of them whole and reports the other */
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createAdoptionFixture, createErrandAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { configureEngineCheckout } from "../../../helpers/store/projection/engine-fixture.js";
import { projectionCommand } from "../../../helpers/store/projection/command.js";
import { seedProjection } from "../../../helpers/store/projection/seeded-projection.js";
import { cohortDoc } from "../../../helpers/store/cohort-rule-input.js";
import { plantRefPrimary } from "../../../helpers/store/ref-primary-plant.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { TransientIdentityRecordSchema } from "../../../../src/lib/errand/identity-record.js";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../../../../src/lib/store/identity.js";
import { prepareStoreRename, readStoreRenameSubject, submitStoreRename } from "../../../../src/lib/store/lifecycle-rename.js";
import { createProjectionFanOutDependencies } from "../../../../src/lib/store/projection/fan-out-binding.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { endProjection, startProjection } from "../../../../src/lib/store/projection/engine.js";
import { withFanOut } from "../../../../src/lib/store/projection/with-fan-out.js";

const LOWEST = "00000000-0000-4000-8000-000000000099", HIGHEST = "ffffffff-ffff-4fff-8fff-ffffffffff99";
const META = ".arc/backlog/planned/alpha/meta-alpha.md", DRAFT = ".arc/backlog/planned/alpha/draft-alpha.md";
const PLANNED = { kind: "backlog", commitment: "planned" } as const;

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

type Fixture = Pick<Awaited<ReturnType<typeof createAdoptionFixture>>, "f" | "projected">;

async function plannedFixture() {
  const h = await createAdoptionFixture({ placement: PLANNED });
  directories.push(h.f.root);
  return h;
}

/** the same slug, created on another machine before either had synced; in flight, by the same person, as the view shows */
function plantSecond(h: Fixture, uid: string, placement: typeof PLANNED | { kind: "active" } = PLANNED): Promise<RecordReference> {
  return plantRefPrimary(h.f, { kind: "work-item/meta", name: "alpha", uid, placement, content: makeMetaFixture("alpha", { owner: placement.kind === "active" ? "andrew" : "bob",
    state: placement.kind === "active" ? "Active" : "Planning", workClass: "Light", priority: "P3",
    currentWorkflow: placement.kind === "active" ? "process-task-loop" : "draft-design" }) });
}

/** run one command and return the slug clashes it reported */
async function command(h: Fixture, options: { rebuildProjection?: boolean } = {}) {
  const input = { checkout: h.f.root, store: h.f.store, ...options };
  expect(await startProjection(input)).toMatchObject({ kind: "ready" });
  await endProjection(input);
  return projectionProcessState().diagnostics.filter(each => each.mark.reason.startsWith("slug-clash:"));
}

/** a path that changes owner is handed over across commands, so let the handover finish */
async function settle(h: Fixture): Promise<void> {
  for (let round = 0; round < 3; round += 1) expect(await command(h)).toEqual([]);
}

async function shownAt(h: Fixture, path: string): Promise<{ uid: string | undefined; pending: boolean } | null> {
  const read = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (read.kind !== "index") throw new Error("The projection index is unreadable");
  const entry = read.index.entries[path];
  return entry?.kind === "record" ? { uid: uidOf(entry.reference), pending: entry.pending } : null;
}

async function indexedState(h: Fixture): Promise<unknown> {
  const read = await readProjectionIndex(h.projected.location, true);
  return read.kind === "index" ? read.index.state : read.kind;
}

function uidOf(reference: RecordReference): string | undefined {
  return reference.owner.type === "person" ? undefined : reference.owner.uid;
}

const file = (h: Fixture, path: string): Promise<string> => readFile(join(h.f.root, path), "utf8");
const folder = async (h: Fixture, path: string): Promise<string[]> => (await readdir(join(h.f.root, path)).catch(() => [])).sort();

/** a checkout that has never laid a file, as a new clone is */
async function forgetProjection(h: Fixture): Promise<void> {
  await rm(join(h.projected.location.stateDir, "index"));
  await rm(join(h.f.root, ".arc/backlog"), { recursive: true });
}

async function renameUnit(h: Fixture, reference: RecordReference, target: string): Promise<void> {
  const primary = success(await h.f.store.read({ reference })), operand = uidOf(reference) ?? "";
  const subject = success(await readStoreRenameSubject(h.f.store, { primary, operand, targetSlug: target }));
  success(await submitStoreRename(h.f.store, success(await prepareStoreRename(h.f.store, subject, target))));
}

describe.each([["lower", LOWEST], ["higher", HIGHEST]])("a second planned work item with a %s UID", (_order, uid) => {
  it("leaves the shown one's file untouched when it arrives, and names both with the rename", async () => {
    const h = await plannedFixture(), first = uidOf(h.primary.reference);
    await command(h);
    const before = await file(h, META), inode = (await stat(join(h.f.root, META))).ino;
    await plantSecond(h, uid);
    const [clash, ...others] = await command(h);
    expect(others).toEqual([]);
    expect(clash).toMatchObject({ path: h.f.root, copy: null });
    expect(clash?.mark.reason).toContain("`alpha`");
    expect(clash?.mark.reason).toContain(`shows ${first}`);
    expect(clash?.mark.reason).toContain(`leaves out ${uid}`);
    expect(clash?.mark.remedy.text).toContain(`arc rename ${uid} <new-slug>`);
    expect(clash?.mark.remedy.text).toContain(`arc rename ${first} <new-slug>`);
    expect(await file(h, META)).toBe(before);
    expect((await stat(join(h.f.root, META))).ino).toBe(inode);
    expect(await shownAt(h, META)).toEqual({ uid: first, pending: false });
    expect(await indexedState(h)).toBe(success(await h.f.store.version()));
    expect(await command(h)).toEqual([]);
  });

  it("never drops or swaps the shown file across a rebuild", async () => {
    const h = await plannedFixture(), first = uidOf(h.primary.reference);
    await plantSecond(h, uid);
    await command(h);
    const before = await file(h, META);
    for (const options of [{ rebuildProjection: true }, {}]) {
      expect(await command(h, options)).toHaveLength(options.rebuildProjection === true ? 1 : 0);
      expect(await file(h, META)).toBe(before);
      expect(await shownAt(h, META)).toEqual({ uid: first, pending: false });
    }
  });

  it("keeps the second's other records out of the shown one's folder", async () => {
    const h = await plannedFixture(), second = await plantSecond(h, uid);
    await command(h);
    await seed(h.f, recordReferences["work-item/draft"](second.owner), "# The second's draft\n");
    expect(await command(h)).toHaveLength(1);
    expect(await folder(h, ".arc/backlog/planned/alpha")).toEqual(["meta-alpha.md"]);
    expect(await indexedState(h)).toBe(success(await h.f.store.version()));
    await command(h, { rebuildProjection: true });
    expect(await folder(h, ".arc/backlog/planned/alpha")).toEqual(["meta-alpha.md"]);
    await seed(h.f, recordReferences["work-item/draft"](h.primary.reference.owner), "# The first's draft\n");
    expect(await command(h)).toEqual([]);
    expect(await file(h, DRAFT)).toContain("The first's draft");
  });

  it("restores the shown one's deleted file at sync, not the second's", async () => {
    const h = await plannedFixture(), first = uidOf(h.primary.reference);
    await command(h);
    const before = await file(h, META);
    await plantSecond(h, uid);
    await rm(join(h.f.root, META));
    const synced = await projectionCommand({ checkout: h.f.root, store: h.f.store }, ["sync"]);
    expect(synced.diagnostics).toContain("slug-clash:");
    expect(await file(h, META)).toBe(before);
    expect(await shownAt(h, META)).toEqual({ uid: first, pending: false });
  });

  it("reports a clash once in a sync that brings it in, and not again in one that finds nothing new", async () => {
    const h = await plannedFixture();
    await command(h);
    await plantSecond(h, uid);
    const input = { checkout: h.f.root, store: h.f.store };
    expect((await projectionCommand(input, ["sync"])).diagnostics.split("slug-clash:")).toHaveLength(2);
    expect((await projectionCommand(input, ["sync"])).diagnostics).not.toContain("slug-clash:");
  });

  it("shows the lowest UID in a new checkout and keeps showing it", async () => {
    const h = await plannedFixture(), first = uidOf(h.primary.reference) ?? "", second = await plantSecond(h, uid);
    await seed(h.f, recordReferences["work-item/draft"](second.owner), "# The second's draft\n");
    await forgetProjection(h);
    const shown = uid < first ? uid : first;
    expect(await command(h)).toHaveLength(1);
    expect(await folder(h, ".arc/backlog/planned/alpha")).toEqual(shown === uid ? ["draft-alpha.md", "meta-alpha.md"] : ["meta-alpha.md"]);
    const before = await file(h, META);
    for (const options of [{}, { rebuildProjection: true }, {}]) {
      await command(h, options);
      expect(await file(h, META)).toBe(before);
      expect(await shownAt(h, META)).toEqual({ uid: shown, pending: false });
    }
  });

  it("shows both once either is renamed", async () => {
    for (const renamed of ["second", "first"] as const) {
      const h = await plannedFixture(), second = await plantSecond(h, uid);
      expect(await command(h)).toHaveLength(1);
      await renameUnit(h, renamed === "second" ? second : h.primary.reference, "beta");
      expect(await command(h)).toEqual([]);
      const synced = await projectionCommand({ checkout: h.f.root, store: h.f.store }, ["sync"]);
      expect(synced.diagnostics).not.toContain("slug-clash:");
      await settle(h);
      const [stayed, moved] = renamed === "second" ? [h.primary.reference, second] : [second, h.primary.reference];
      expect(await shownAt(h, META)).toEqual({ uid: uidOf(stayed), pending: false });
      expect(await shownAt(h, ".arc/backlog/planned/beta/meta-beta.md")).toEqual({ uid: uidOf(moved), pending: false });
      expect(await file(h, META)).toContain(renamed === "second" ? "`andrew`" : "`bob`");
    }
  });
});

it("reports a clash once when linked checkouts meet it in the same command", async () => {
  const h = await plannedFixture(), parent = await mkdtemp(join(tmpdir(), "arc-path-holders-"));
  directories.push(parent);
  const linked = join(parent, "linked"), { exec } = h.f.ports;
  await exec("git", ["commit", "--allow-empty", "-m", "Seed code"], { cwd: h.f.root });
  await exec("git", ["worktree", "add", "--detach", linked], { cwd: h.f.root });
  await seedProjection({ store: h.f.store, checkout: linked, files: [{ reference: h.primary.reference, path: META }] });
  await configureEngineCheckout(linked);
  await command(h);
  const sibling = { checkout: linked, store: h.f.store };
  await startProjection(sibling);
  await endProjection(sibling);
  const input = { checkout: h.f.root, store: withFanOut(h.f.store, createProjectionFanOutDependencies(h.f.root)) };
  await startProjection(input);
  const second = await plantSecond(h, HIGHEST);
  const planted = success(await input.store.read({ reference: second }));
  success(await input.store.write({ action: "put", reference: second, expected: planted.version, placement: PLANNED,
    content: planted.content.replace("`P3`", "`P2`"), provenance: { verb: "save", lifecycleAction: "save" } }));
  await endProjection(input);
  expect(projectionProcessState().diagnostics.filter(each => each.mark.reason.startsWith("slug-clash:"))).toHaveLength(1);
  for (const root of [h.f.root, linked]) expect(await readFile(join(root, META), "utf8")).toContain("`andrew`");
});

it("gives the path to the second when the shown one leaves in the same window", async () => {
  const h = await plannedFixture();
  await command(h);
  const second = await plantSecond(h, HIGHEST);
  await renameUnit(h, h.primary.reference, "beta");
  await settle(h);
  expect(await shownAt(h, META)).toEqual({ uid: uidOf(second), pending: false });
  expect(await file(h, META)).toContain("`bob`");
});

it.each([["lower", LOWEST], ["higher", HIGHEST]])("keeps the shown in-flight work item beside one with a %s UID", async (_order, uid) => {
  const h = await createAdoptionFixture({ placement: { kind: "active" } }), first = uidOf(h.primary.reference);
  directories.push(h.f.root);
  const path = ".arc/active/in-flight/design-units/alpha/meta-alpha.md";
  await command(h, { rebuildProjection: true });
  const before = await file(h, path);
  await plantSecond(h, uid, { kind: "active" });
  expect(await command(h)).toHaveLength(1);
  for (const options of [{ rebuildProjection: true }, {}]) {
    await command(h, options);
    expect(await file(h, path)).toBe(before);
    expect(await shownAt(h, path)).toEqual({ uid: first, pending: false });
  }
});

it.each([["lower", LOWEST], ["higher", HIGHEST]])("keeps the shown Errand's description beside one with a %s UID", async (_order, uid) => {
  const h = await createErrandAdoptionFixture({ own: false }), first = uidOf(h.primary.reference);
  directories.push(h.f.root);
  await command(h);
  const before = await file(h, h.path);
  const second = await plantRefPrimary(h.f, { kind: "work-item/record", name: "alpha", uid,
    content: JSON.stringify(TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "alpha",
      claimId: "b".repeat(32), createdAt: "2026-11-02T00:00:00Z", updatedAt: "2026-11-02T00:00:00Z", intent: "Another correction",
      branch: "chore/alpha", owner: "andrew", origin: "description", originEntry: null, state: "open", savedHead: null, changeRequest: null })) });
  await seed(h.f, recordReferences["work-item/description"](second.owner), "## Description\n\nThe second Errand.\n");
  const [clash] = await command(h);
  expect(clash?.mark.remedy.text).toContain(`arc errand close ${uid}`);
  for (const options of [{ rebuildProjection: true }, {}]) {
    await command(h, options);
    expect(await file(h, h.path)).toBe(before);
    expect(await shownAt(h, h.path)).toEqual({ uid: first, pending: false });
  }
});

it.each([["lower", LOWEST], ["higher", HIGHEST]])("keeps the shown cohort's document beside one with a %s UID", async (_order, uid) => {
  const h = await plannedFixture(), path = ".arc/backlog/planned/group/cohort-group.md";
  const first = await seed(h.f, recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "group" })), cohortDoc().content);
  await command(h);
  const before = await file(h, path);
  await plantRefPrimary(h.f, { kind: "cohort/document", name: "group", uid,
    content: cohortDoc().content.replace("Coordinate the work.", "A second coordination.") });
  const [clash] = await command(h);
  expect(clash?.mark.remedy.text).toContain(`arc rename ${uid} <new-slug>`);
  for (const options of [{ rebuildProjection: true }, {}]) {
    await command(h, options);
    expect(await file(h, path)).toBe(before);
    expect(await shownAt(h, path)).toEqual({ uid: uidOf(first.reference), pending: false });
  }
});
