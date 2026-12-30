/** `arc archive` and `arc rename` select the generation their operand names, through the registered CLI. */
import { expect, it, vi } from "vitest";
import type { Store } from "../../src/lib/store/contract.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { createKindRegistry, RecordReferenceSchema } from "../../src/lib/store/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { writeMetaTitle } from "../../src/lib/store/kinds/meta/writers.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { repairCliFixture, repairCli } from "../helpers/repair-cli.js";
import { seed, success, fixtureRenameProvenance } from "../helpers/store/suite-tools.js";
import { plantRefPrimary } from "../helpers/store/ref-primary-plant.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { runRenameCommand, type RenameCommandContext } from "../../src/commands/rename.js";
import type { OwnerIdentity } from "../../src/lib/store/identity.js";
import { timeLimit } from "../helpers/time-limit.js";

/** The generation this checkout is bound to, when a test pins one; otherwise the checkout resolves as usual. */
const checkout = vi.hoisted(() => ({ owner: undefined as OwnerIdentity | undefined }));
vi.mock("../../src/lib/store/current-work-unit.js", async importOriginal => {
  const actual = await importOriginal<typeof import("../../src/lib/store/current-work-unit.js")>();
  return { ...actual, resolveCurrentWorkUnit: async (input: Parameters<typeof actual.resolveCurrentWorkUnit>[0]) => {
    if (checkout.owner === undefined) return actual.resolveCurrentWorkUnit(input);
    const candidate = { reference: { kind: "work-item/meta", owner: checkout.owner } } as never;
    return { status: "resolved", candidate, candidates: [candidate], warnings: [] };
  } };
});

const production = createKindRegistry(PRODUCTION_REGISTRATIONS);
/** a first archive of a unit with no recorded merge */
const firstArchive = ["--pr-url", "https://github.com/o/r/pull/1", "--yes"];
const cohortDocument = (name: string) => `# Cohort: \`${name}\`\n\n**Purpose:** Coordinate.\n`;

async function fixture() {
  const cli = await repairCliFixture();
  const f = await createRefFixture(production);
  const open = async (): Promise<Store> => {
    const { createRefStore } = await import("../../src/lib/store/create.js");
    const { createDefaultRefStorePorts } = await import("../../src/lib/store/default-ports.js");
    const fresh = createDefaultRefStorePorts({ checkoutRoot: f.root, backingRepository: async () => null });
    return createRefStore({ ...fresh, registry: f.ports.registry, identity: f.ports.identity,
      actor: f.ports.actor, clock: f.ports.clock, random: f.ports.random });
  };
  const invoke = (args: readonly string[], decorate?: (store: Store) => Store) => repairCli(cli, args, { storeFactory: async () => {
    const store = await open();
    return decorate?.(store) ?? store;
  } });
  const unit = (name: string) => seed(f, RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }),
    makeMetaFixture(name, { owner: "test-user" }));
  return { ...f, invoke, unit };
}

async function rename(store: Store, record: StoreRecord, name: string): Promise<StoreRecord> {
  const current = success(await store.read({ reference: record.reference }));
  const reference = RecordReferenceSchema.parse({ ...current.reference, owner: { ...current.reference.owner, name } });
  success(await store.write({ ...recordPut(current, { content: writeMetaTitle(current.content, SlugSchema.parse(name)) }), reference,
    provenance: fixtureRenameProvenance }));
  return success(await store.read({ reference }));
}

function uidOf(record: StoreRecord): string {
  const { owner } = record.reference;
  if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected a stored UID");
  return owner.uid;
}

const output = (result: { stdout: string; stderr: string }) => `${result.stdout}${result.stderr}`;

/** archive `subject` with its publication failing, beside a live unit that was renamed away from the same slug */
async function interruptedArchive() {
  const f = await fixture();
  const subject = await f.unit("subject");
  const arrival = await plantRefPrimary(f, { kind: "work-item/meta", uid: "abcdef12-2345-4678-9abc-def012345678", name: "subject",
    content: makeMetaFixture("subject", { owner: "test-user" }) });
  const holder = await rename(f.store, success(await f.store.read({ reference: arrival })), "subject-arrival");
  const condition = "The archive remote is unreachable.";
  const failed = await f.invoke(["archive", "subject", ...firstArchive], store => {
    const wrapped = Object.create(store) as Store;
    wrapped.push = async () => ({ status: "refused", refusal: { code: "unreachable", class: "recoverable", cause: "network", condition,
      remedy: { text: "Restore the remote connection." } } });
    return wrapped;
  });
  expect(failed.exitCode, output(failed)).toBe(1);
  expect(success(await f.store.read({ reference: subject.reference })).placement).toMatchObject({ kind: "completed" });
  return { f, subject, holder, failed };
}

it("retries a failed archive publication by the archived unit's UID once a renamed unit holds its slug", async () => {
  const { f, subject, holder, failed } = await interruptedArchive();
  // Once the archived unit is completed, its slug selects the live unit that formerly held it.
  expect(success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("subject") })).reference.owner).toEqual(holder.reference.owner);
  const retry = /arc archive (\S+)/u.exec(output(failed))?.[1];
  expect(retry).toBe(uidOf(subject));
  const settled = await f.invoke(["archive", retry ?? ""]);
  expect(settled.exitCode ?? 0, output(settled)).toBe(0);
  expect(success(await f.store.read({ reference: subject.reference })).placement).toMatchObject({ kind: "completed" });
  expect(success(await f.store.read({ reference: holder.reference })).placement).toEqual({ kind: "active" });
}, timeLimit("derived65685ms"));

it("resumes an interrupted archive by UID while its slug selects the renamed live unit", async () => {
  const { f, subject } = await interruptedArchive(), uid = uidOf(subject);
  const named = await f.invoke(["status", "subject", "--json"]);
  expect(named.result, output(named)).toMatchObject({ slug: "subject-arrival", state: "active", shipped: false });
  const exact = await f.invoke(["status", uid, "--json"]);
  expect(exact.exitCode ?? 0, output(exact)).toBe(0);
  expect(exact.result, output(exact)).toMatchObject({ slug: "subject", state: "shipped", shipped: true, occupied: false,
    position: { location: "completed" } });
  // the integration workflow reads a shipped unit's pull request from its meta
  const meta = await f.invoke(["view", "meta", "--for", uid]);
  expect(meta.exitCode ?? 0, output(meta)).toBe(0);
  expect(meta.stdout).toContain("https://github.com/o/r/pull/1");
  expect((await f.invoke(["view", "meta", "--for", "subject"])).stdout).not.toContain("https://github.com/o/r/pull/1");
}, timeLimit("derived65685ms"));

it("refuses an archive given a former slug that a cohort takes before admission, and archives by the unit's own slug", async () => {
  const f = await fixture();
  const subject = await rename(f.store, await f.unit("old"), "current");
  let arrival: Awaited<ReturnType<typeof plantRefPrimary>> | undefined;
  const refused = await f.invoke(["archive", "old", ...firstArchive], store => {
    const wrapped = Object.create(store) as Store;
    wrapped.batch = async input => {
      arrival ??= await plantRefPrimary(f, { kind: "cohort/document", uid: "abcdef13-2345-4678-9abc-def012345678", name: "old",
        content: cohortDocument("old") });
      return store.batch(input);
    };
    return wrapped;
  });
  expect(refused.exitCode, output(refused)).toBe(1);
  expect(output(refused)).toMatch(/`old`[^\n]*now selects/u);
  const retry = /retry `arc archive (\S+)`/u.exec(output(refused))?.[1];
  expect(retry).toBe(uidOf(subject));
  expect(success(await f.store.read({ reference: subject.reference })).placement).toEqual({ kind: "active" });
  if (arrival === undefined) throw new Error("The cohort never arrived");
  const archived = await f.invoke(["archive", retry ?? "", ...firstArchive]);
  expect(archived.exitCode ?? 0, output(archived)).toBe(0);
  expect(success(await f.store.read({ reference: subject.reference })).placement).toMatchObject({ kind: "completed" });
  expect(success(await f.store.read({ reference: arrival })).placement?.kind).not.toBe("completed");
}, timeLimit("derived65685ms"));

it("archives by a former slug while it still selects the unit", async () => {
  const f = await fixture();
  const subject = await rename(f.store, await f.unit("old"), "current");
  const archived = await f.invoke(["archive", "old", ...firstArchive]);
  expect(archived.exitCode ?? 0, output(archived)).toBe(0);
  expect(success(await f.store.read({ reference: subject.reference })).placement).toMatchObject({ kind: "completed" });
}, timeLimit("derived65685ms"));

it("settles the unit a former slug named, not a later completed namesake", async () => {
  const f = await fixture();
  const first = await rename(f.store, await f.unit("old"), "shared");
  const archivedFirst = await f.invoke(["archive", "shared", ...firstArchive]);
  expect(archivedFirst.exitCode ?? 0, output(archivedFirst)).toBe(0);
  const second = await f.unit("shared");
  expect(uidOf(second)).not.toBe(uidOf(first));
  const archivedSecond = await f.invoke(["archive", "shared", ...firstArchive]);
  expect(archivedSecond.exitCode ?? 0, output(archivedSecond)).toBe(0);
  const archive = (result: { stdout: string; stderr: string }) => /Archive:\s+(\S+)/u.exec(output(result))?.[1];
  expect(archive(archivedSecond)).not.toBe(archive(archivedFirst));
  const settled = await f.invoke(["archive", "old"]);
  expect(settled.exitCode ?? 0, output(settled)).toBe(0);
  expect(archive(settled)).toBe(archive(archivedFirst));
}, timeLimit("derived65685ms"));

it("settles the checkout's own unit with no operand, not a live unit that formerly held its slug", async () => {
  const f = await fixture();
  const bound = await f.unit("bound");
  const arrival = await plantRefPrimary(f, { kind: "work-item/meta", uid: "abcdef15-2345-4678-9abc-def012345678", name: "bound",
    content: makeMetaFixture("bound", { owner: "test-user" }) });
  const holder = await rename(f.store, success(await f.store.read({ reference: arrival })), "bound-arrival");
  const archived = await f.invoke(["archive", "bound", ...firstArchive]);
  expect(archived.exitCode ?? 0, output(archived)).toBe(0);
  checkout.owner = bound.reference.owner;
  try {
    const settled = await f.invoke(["archive", ...firstArchive]);
    expect(settled.exitCode ?? 0, output(settled)).toBe(0);
  } finally { checkout.owner = undefined; }
  expect(success(await f.store.read({ reference: bound.reference })).placement).toMatchObject({ kind: "completed" });
  expect(success(await f.store.read({ reference: holder.reference })).placement).toEqual({ kind: "active" });
}, timeLimit("derived65685ms"));

it("refuses --cohort with --settle-move before reading any checkout or marker", async () => {
  const untouched = new Proxy({}, { get: (_, key) => { throw new Error(`Settlement read ${String(key)}`); } }) as RenameCommandContext;
  expect(await runRenameCommand(untouched, { sourceSlug: "shared", targetSlug: "group", settleMove: `sha256:${"0".repeat(64)}`, cohort: true }))
    .toMatchObject({ status: "rejected", reason: expect.stringContaining("pass only one") });
});

it("renames a cohort that shares a work unit's UID with --cohort, so the archive's clash repair completes", async () => {
  const f = await fixture();
  const subject = await f.unit("subject"), uid = uidOf(subject);
  const shared = await plantRefPrimary(f, { kind: "cohort/document", uid, name: "subject", content: cohortDocument("subject") });
  const clashed = await f.invoke(["archive", uid, ...firstArchive]);
  expect(clashed.exitCode, output(clashed)).toBe(1);
  expect(output(clashed)).toContain(`arc rename --cohort ${uid} <new-slug>`);
  const ambiguous = await f.invoke(["rename", uid, "group", "--json"]);
  expect(ambiguous.exitCode, output(ambiguous)).toBe(1);
  expect(output(ambiguous)).toContain("--cohort");
  const renamed = await f.invoke(["rename", "--cohort", uid, "group", "--json"]);
  expect(renamed.exitCode ?? 0, output(renamed)).toBe(0);
  const group = RecordReferenceSchema.parse({ ...shared, owner: { ...shared.owner, name: "group" } });
  expect(success(await f.store.read({ reference: group })).placement?.kind).not.toBe("completed");
  expect(success(await f.store.read({ reference: subject.reference })).reference.owner.name).toBe("subject");
  const archived = await f.invoke(["archive", uid, ...firstArchive]);
  expect(archived.exitCode ?? 0, output(archived)).toBe(0);
  expect(success(await f.store.read({ reference: subject.reference })).placement).toMatchObject({ kind: "completed" });
  expect(success(await f.store.read({ reference: group })).placement?.kind).not.toBe("completed");
}, timeLimit("derived65685ms"));

it("selects the cohort among a slug's holders with --cohort and leaves the work unit sharing it", async () => {
  const f = await fixture();
  const unit = await f.unit("shared");
  const cohort = await plantRefPrimary(f, { kind: "cohort/document", uid: "abcdef14-2345-4678-9abc-def012345678", name: "shared",
    content: cohortDocument("shared") });
  const ambiguous = await f.invoke(["rename", "shared", "group", "--json"]);
  expect(ambiguous.exitCode, output(ambiguous)).toBe(1);
  expect(output(ambiguous)).toContain("--cohort");
  const renamed = await f.invoke(["rename", "--cohort", "shared", "group", "--json"]);
  expect(renamed.exitCode ?? 0, output(renamed)).toBe(0);
  const group = RecordReferenceSchema.parse({ ...cohort, owner: { ...cohort.owner, name: "group" } });
  expect(success(await f.store.read({ reference: group })).placement?.kind).not.toBe("completed");
  expect(success(await f.store.read({ reference: unit.reference })).reference.owner.name).toBe("shared");
}, timeLimit("derived65685ms"));
