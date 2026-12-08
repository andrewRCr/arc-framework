/** `arc archive` selects the generation its operand names, through the registered CLI. */
import { expect, it } from "vitest";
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

const production = createKindRegistry(PRODUCTION_REGISTRATIONS);
const prUrl = ["--pr-url", "https://github.com/o/r/pull/1"];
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

it("retries a failed archive publication by the archived unit's UID once a renamed unit holds its slug", async () => {
  const f = await fixture();
  const subject = await f.unit("subject");
  const arrival = await plantRefPrimary(f, { kind: "work-item/meta", uid: "abcdef12-2345-4678-9abc-def012345678", name: "subject",
    content: makeMetaFixture("subject", { owner: "test-user" }) });
  const holder = await rename(f.store, success(await f.store.read({ reference: arrival })), "subject-arrival");
  const condition = "The archive remote is unreachable.";
  const failed = await f.invoke(["archive", "subject", ...prUrl], store => {
    const wrapped = Object.create(store) as Store;
    wrapped.push = async () => ({ status: "refused", refusal: { code: "unreachable", class: "recoverable", cause: "network", condition,
      remedy: { text: "Restore the remote connection." } } });
    return wrapped;
  });
  expect(failed.exitCode, output(failed)).toBe(1);
  expect(success(await f.store.read({ reference: subject.reference })).placement).toMatchObject({ kind: "completed" });
  // Once the archived unit is completed, its slug selects the live unit that formerly held it.
  expect(success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("subject") })).reference.owner).toEqual(holder.reference.owner);
  const retry = /arc archive (\S+)/u.exec(output(failed))?.[1];
  expect(retry).toBe(uidOf(subject));
  const settled = await f.invoke(["archive", retry ?? ""]);
  expect(settled.exitCode ?? 0, output(settled)).toBe(0);
  expect(success(await f.store.read({ reference: subject.reference })).placement).toMatchObject({ kind: "completed" });
  expect(success(await f.store.read({ reference: holder.reference })).placement).toEqual({ kind: "active" });
}, 60_000);

it("refuses an archive given a former slug that a cohort takes before admission, and archives by the unit's own slug", async () => {
  const f = await fixture();
  const subject = await rename(f.store, await f.unit("old"), "current");
  let arrival: Awaited<ReturnType<typeof plantRefPrimary>> | undefined;
  const refused = await f.invoke(["archive", "old", ...prUrl], store => {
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
  expect(output(refused)).toContain("retry `arc archive current`");
  expect(success(await f.store.read({ reference: subject.reference })).placement).toEqual({ kind: "active" });
  if (arrival === undefined) throw new Error("The cohort never arrived");
  const archived = await f.invoke(["archive", "current", ...prUrl]);
  expect(archived.exitCode ?? 0, output(archived)).toBe(0);
  expect(success(await f.store.read({ reference: subject.reference })).placement).toMatchObject({ kind: "completed" });
  expect(success(await f.store.read({ reference: arrival })).placement?.kind).not.toBe("completed");
}, 60_000);

