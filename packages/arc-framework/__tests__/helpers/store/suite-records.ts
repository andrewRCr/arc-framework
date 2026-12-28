/** record identity, mutation, durability and capability assertions. */

import { timeStoreSetup } from "./profile-timing.js";
import { expect } from "vitest";
import {
  KIND_REGISTRY, RecordReferenceSchema, OwnerIdentitySchema, ReadPlacementSchema, StoreRecordSchema, type StoreRecord,
} from "../../../src/lib/store/index.js";
import { ArchiveQuarterSchema } from "../../../src/lib/kernel/index.js";
import { assertion, caseSkip, everyKind, seed, success, testProvenance, update, mutationOf, type SuiteContext } from "./suite-tools.js";
import { registerPrimaryRoleAssertions } from "./suite-primary-role.js";
import { parseCohortDocument } from "../../../src/lib/store/kinds/cohort/parser.js";

/** Register item 1 over every served role and primary metadata behavior.
 * @param context - Item and fresh fixture registration.
 */
export function registerRecordAssertions(context: SuiteContext): void {
  registerPrimaryRoleAssertions(context);
  registerCohortClosePlacement(context);
  for (const key of [".internal/request.json", "work-unit/.internal/checkpoint.json", "scratch/a/.internal/x", "scratch/a/.internal"]) {
    assertion(context, "personal", `reserved-internal-path:${key}`, async (fixture) => {
      const { record, excluded, before } = await timeStoreSetup(async () => {
        const record = await seed(fixture, fixture.reference("personal/document"));
        const excluded = RecordReferenceSchema.parse({ ...record.reference, key });
        const before = await fixture.settle();
        return { record, excluded, before };
      });
      expect(await fixture.store.write({ action: "put", reference: excluded, expected: null,
        content: fixture.content(record.reference), provenance: testProvenance })).toMatchObject({ status: "refused" });
      expect(await fixture.store.read({ reference: excluded })).toMatchObject({ status: "refused" });
      expect(await fixture.store.batch({ writes: [mutationOf(update(fixture, record)),
        { action: "put", reference: excluded, expected: null, content: fixture.content(record.reference) }],
      provenance: testProvenance })).toMatchObject({ status: "refused" });
      expect(await fixture.settle()).toBe(before);
      expect(success(await fixture.store.read({ reference: record.reference }))).toEqual(record);
      success(await fixture.store.write(update(fixture, record)));
      expect(success(await fixture.store.read({ reference: record.reference })).content)
        .toBe(fixture.content(record.reference, "changed"));
    });
  }

  everyKind(context, "round-trip", async (fixture, reference) => {
    const content = fixture.content(reference);
    const record = await seed(fixture, reference);
    expect(StoreRecordSchema.safeParse(record).success).toBe(true);
    expect(record).toMatchObject({ content, formatVersion: KIND_REGISTRY[reference.kind].formatVersion, conflicts: [] });
    expect(record.reference.kind).toBe(reference.kind);
    expect(record.reference.key).toEqual(reference.key);
    const listed = success(await fixture.store.list({ family: KIND_REGISTRY[reference.kind].family, kind: reference.kind, owner: record.reference.owner }));
    expect(listed.status).toBe("complete");
    if (listed.status === "complete") expect(listed.records.map((entry) => entry.reference)).toContainEqual(record.reference);
  });
  for (const [kind, definition] of Object.entries(KIND_REGISTRY)) {
    if (!context.registration.declarations.families.includes(definition.family)) continue;
    const typedKind = definition.id;
    const reason = context.registration.declarations.rejectingContentUnavailable[typedKind];
    const name = `${kind}: rejecting-content-and-repaired-creation`;
    if (reason) { caseSkip(context, `${definition.family}: ${name}`, `${name} — ${reason}`); continue; }
    assertion(context, definition.family, name, async (fixture) => {
      const reference = fixture.reference(typedKind);
      const writer = definition.writerVerbs?.[0] ?? "edit";
      expect(await fixture.store.write({ action: "put", reference, expected: null, content: fixture.content(reference, "invalid"),
        ...(typedKind === "work-item/meta" || typedKind === "work-item/record" ? { placement: { kind: "active" as const } } : {}),
        provenance: { verb: writer, lifecycleAction: writer } })).toMatchObject({ status: "refused", refusal: { code: "record-malformed" } });
      const valid = await seed(fixture, reference);
      expect(success(await fixture.store.read({ reference: valid.reference })).content).toBe(fixture.content(reference));
    });
  }
  everyKind(context, "current-removal", async (fixture, reference) => {
    const record = await timeStoreSetup(() => seed(fixture, reference));
    const removed = success(await fixture.store.write({ action: "remove", reference: record.reference, expected: record.version, provenance: testProvenance }));
    expect(removed.version).toBeUndefined();
    const absent = reference.kind === "project-registry/identity" ? reference : record.reference;
    expect(await fixture.store.read({ reference: absent })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    const recreated = await seed(fixture, reference);
    expect(recreated.content).toBe(record.content);
  }, (kind) => !kind.endsWith("/conflict-record"));
  everyKind(context, "keyed-independence", async (fixture, reference) => {
    const first = await timeStoreSetup(() => seed(fixture, reference));
    const second = await seed(fixture, RecordReferenceSchema.parse({ ...fixture.reference(reference.kind, "two"), owner: first.reference.owner }));
    if (first.reference.owner.type !== "project") {
      const foreign = fixture.reference(reference.kind, "foreign");
      const foreignOwner = OwnerIdentitySchema.parse({ ...foreign.owner, name: "foreign-owner" });
      if (foreignOwner.type === "person") fixture.identity(foreignOwner.name);
      try { await seed(fixture, RecordReferenceSchema.parse({ ...foreign, owner: foreignOwner })); }
      finally { if (first.reference.owner.type === "person") fixture.identity(first.reference.owner.name); }
    }
    expect(first.reference).not.toEqual(second.reference);
    expect(success(await fixture.store.read({ reference: first.reference })).version).toBe(first.version);
    expect(success(await fixture.store.read({ reference: second.reference })).version).toBe(second.version);
    const listed = success(await fixture.store.list({ family: KIND_REGISTRY[reference.kind].family, owner: first.reference.owner, kind: reference.kind }));
    if (listed.status !== "complete") throw new Error("Expected complete owner listing");
    expect(listed.records.map((record) => record.reference)).toEqual([first.reference, second.reference]);
    expect(listed.records.every((record) => JSON.stringify(record.reference.owner) === JSON.stringify(first.reference.owner))).toBe(true);
    if (!["create-only", "write-once"].includes(KIND_REGISTRY[reference.kind].writerRule)) {
      success(await fixture.store.write(update(fixture, second)));
      expect(success(await fixture.store.read({ reference: second.reference })).content).toBe(fixture.content(second.reference, "changed"));
      expect(success(await fixture.store.read({ reference: first.reference }))).toEqual(first);
    }
  }, (kind) => KIND_REGISTRY[kind].key !== null);
  for (const kind of ["work-item/meta", "work-item/record"] as const) {
    assertion(context, "work-item", `primary-active-placement:${kind}`, async (fixture) => {
      const record = await seed(fixture, fixture.reference(kind));
      expect(record.placement).toEqual({ kind: "active" });
      const listed = success(await fixture.store.list({ family: "work-item", kind }));
      if (listed.status !== "complete") throw new Error("Expected active listing");
      expect(listed.records[0]).toMatchObject({ placement: { kind: "active" } });
    });
    assertion(context, "work-item", `primary-links-create-retain-replace-clear:${kind}`, async (fixture) => {
      const branches = [{repository:"repo",ref:"chore/original", linkedAs: "created" as const, excluded: []},{repository:"repo",ref:"feat/promoted", linkedAs: "created" as const, excluded: []}];
      const record = await seed(fixture, fixture.reference(kind), undefined, { kind: "active" }, {branches});
      expect(record.links).toEqual({branches});
      for (const branch of branches) expect(success(await fixture.store.lookup({kind:"ref", repository: branch.repository, ref: branch.ref})).reference).toEqual(record.reference);
      const before = await fixture.settle();
      expect(await fixture.store.write({...update(fixture,record),links:{branches:[branches[0]!,branches[0]!]}}))
        .toMatchObject({status:"refused",refusal:{code:"record-malformed"}});
      expect(await fixture.settle()).toBe(before);
      expect(success(await fixture.store.read({reference:record.reference}))).toEqual(record);
      success(await fixture.store.write(update(fixture, record)));
      const retained = success(await fixture.store.read({ reference: record.reference }));
      expect(retained.links).toEqual(record.links);
      success(await fixture.store.write({ ...update(fixture, retained), links: { changeRequest: { repository: "repo", number: 7 } } }));
      const replaced = success(await fixture.store.read({ reference: record.reference }));
      expect(replaced.links).toEqual({ changeRequest: { repository: "repo", number: 7 } });
      success(await fixture.store.write({ ...update(fixture, replaced), links: {} }));
      const cleared = success(await fixture.store.read({ reference: record.reference }));
      expect(cleared.links).toEqual({});
      const listed = success(await fixture.store.list({ family: "work-item", kind }));
      if (listed.status !== "complete") throw new Error("Expected link listing");
      expect(listed.records[0]).toMatchObject({ links: {} });
    });
    assertion(context, "work-item", `primary-placement-move-to-completed:${kind}`, async (fixture) => {
      const record = await timeStoreSetup(() => seed(fixture, fixture.reference(kind)));
      success(await fixture.store.write({ ...update(fixture, record), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }));
      const completed = success(await fixture.store.read({ reference: record.reference }));
      expect(ReadPlacementSchema.safeParse(completed.placement).success).toBe(true);
      expect(completed.placement).toMatchObject({ kind: "completed", quarter: "2026-q4", ...(kind === "work-item/meta" ? { sequence: "01" } : {}) });
      if (kind === "work-item/record") expect(completed.placement).not.toHaveProperty("sequence");
      const listed = success(await fixture.store.list({ family: "work-item", kind }));
      if (listed.status !== "complete") throw new Error("Expected completed listing");
      expect(listed.records[0]).toMatchObject({ placement: completed.placement });
    });
    assertion(context, "work-item", `primary-create-at-completed:${kind}`, async (fixture) => {
      const completed = await seed(fixture, fixture.reference(kind), undefined, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
      expect(completed.placement).toMatchObject({ kind: "completed", quarter: "2026-q4" });
    });
  }
  for (const rename of [false, true]) assertion(context, "work-item",
    rename ? "companion-path-key-through-rename" : "companion-path-key", async (fixture) => {
      const { primary, companions } = await timeStoreSetup(async () => {
        const primary = await seed(fixture, fixture.reference("work-item/meta"));
        const companions: StoreRecord[] = [];
        for (const key of ["diagram.svg", "sub/notes.md"]) companions.push(await seed(fixture,
          RecordReferenceSchema.parse({ owner: primary.reference.owner, kind: "work-item/companion", key })));
        return { primary, companions };
      });
      let owner = primary.reference.owner;
      if (rename) {
        owner = OwnerIdentitySchema.parse({ ...owner, name: "renamed-companions" });
        success(await fixture.store.write({ ...update(fixture, primary),
          reference: RecordReferenceSchema.parse({ ...primary.reference, owner }) }));
      }
      for (const record of companions) {
        const read = success(await fixture.reopen().read({ reference: RecordReferenceSchema.parse({ ...record.reference, owner }) }));
        expect(read.reference).toEqual({ ...record.reference, owner });
        expect(read.content).toBe(record.content);
        expect(read.version).toBe(record.version);
      }
      const listed = success(await fixture.store.list({ family: "work-item", kind: "work-item/companion", owner }));
      expect(listed.status).toBe("complete");
      if (listed.status !== "complete") throw new Error("Expected a complete companion listing");
      expect(listed.records.map((record) => record.reference.key).sort()).toEqual(["diagram.svg", "sub/notes.md"]);
    });
  assertion(context, "work-item", "rename-and-reopen-onto-live-slug", async (fixture) => {
    const { first, second, renamed, before } = await timeStoreSetup(async () => {
      const first = await seed(fixture, fixture.reference("work-item/meta"));
      const second = await seed(fixture, fixture.reference("work-item/meta", "two"));
      const renamed = RecordReferenceSchema.parse({ ...first.reference,
        owner: { ...first.reference.owner, name: second.reference.owner.name } });
      const before = await fixture.settle();
      return { first, second, renamed, before };
    });
    expect(await fixture.store.write({ ...update(fixture, first), reference: renamed })).toMatchObject({
      status: "refused", refusal: { code: "ambiguous-match", candidates: expect.arrayContaining([renamed, second.reference]) },
    });
    expect(await fixture.settle()).toBe(before);
    success(await fixture.store.write({ ...update(fixture, first),
      placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }));
    const archived = success(await fixture.store.read({ reference: first.reference }));
    const live = await seed(fixture, fixture.reference("work-item/meta"));
    const reopen = { ...update(fixture, archived), placement: { kind: "active" as const } };
    expect(await fixture.store.write(reopen)).toMatchObject({ status: "refused", refusal: {
      code: "ambiguous-match", candidates: expect.arrayContaining([archived.reference, live.reference]),
    } });
    expect(success(await fixture.store.read({ reference: archived.reference }))).toEqual(archived);
    const distinct = RecordReferenceSchema.parse({ ...archived.reference,
      owner: { ...archived.reference.owner, name: "reopened" } });
    success(await fixture.store.write({ ...reopen, reference: distinct }));
    expect(success(await fixture.store.read({ reference: distinct })).placement).toEqual({ kind: "active" });
    expect(success(await fixture.store.read({ reference: live.reference }))).toEqual(live);
  });
  assertion(context, "work-item", "primary-put-without-placement", async (fixture) => {
    const { record, before } = await timeStoreSetup(async () => {
      const record = await seed(fixture, fixture.reference("work-item/meta"));
      const before = await fixture.settle();
      return { record, before };
    });
    expect(await fixture.store.write({ action: "put", reference: record.reference, expected: record.version,
      content: record.content, provenance: testProvenance })).toMatchObject({ status: "refused", refusal: {
      code: "record-malformed", rule: expect.stringMatching(/placement/iu),
    } });
    expect(await fixture.settle()).toBe(before);
    expect(success(await fixture.store.read({ reference: record.reference }))).toEqual(record);
    success(await fixture.store.write(update(fixture, record)));
  });
  assertion(context, "work-item", "created-work-item-UID", async (fixture) => {
    const record = await seed(fixture, fixture.reference("work-item/meta"));
    expect(record.reference.owner.type).toBe("work-item");
    if (record.reference.owner.type === "person") throw new Error("Expected work-item owner");
    expect(record.reference.owner.uid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
  });
  assertion(context, "work-item", "UID-rename-and-generations", async (fixture) => {
    const { record, owner, renamed } = await timeStoreSetup(async () => {
      const record = await seed(fixture, fixture.reference("work-item/meta"));
      const owner = record.reference.owner;
      if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected minted work-item owner");
      const renamed = RecordReferenceSchema.parse({ ...record.reference, owner: OwnerIdentitySchema.parse({ ...owner, name: "renamed-work" }) });
      return { record, owner, renamed };
    });
    success(await fixture.store.write({ ...update(fixture, record), reference: renamed }));
    const current = success(await fixture.store.read({ reference: renamed }));
    expect(current.reference.owner).toEqual(renamed.owner);
    expect(success(await fixture.store.lookup({ kind: "slug", slug: owner.name })).reference).toEqual(current.reference);
    const history = success(await fixture.store.history({ reference: current.reference }));
    expect(history).toHaveLength(2);
    expect(history.every((entry) => entry.reference.owner.type !== "person" && entry.reference.owner.uid === owner.uid)).toBe(true);
  });
}

/** Register stale bases that must refuse on single-writer or immutable kinds.
 * @param context - item 2 context.
 */
export function registerVersionConflictAssertions(context: SuiteContext): void {
  everyKind(context, "duplicate-creation", async (fixture, reference) => {
    const record = await timeStoreSetup(() => seed(fixture, reference));
    expect(await fixture.store.write({ ...update(fixture, record), expected: null })).toMatchObject({
      status: "refused", refusal: { code: "version-conflict", records: [record.reference] },
    });
  });
  everyKind(context, "stale-writer", async (fixture, reference) => {
    const record = await timeStoreSetup(() => seed(fixture, reference));
    const results = await fixture.race(update(fixture, record), { ...update(fixture, record), content: fixture.content(reference, "changed-again") });
    const failed = results.filter((result) => result.status === "refused");
    expect(failed.length).toBeGreaterThan(0);
    expect(failed[0]).toMatchObject({ refusal: { code: "version-conflict", records: [record.reference] } });
  }, (kind) => KIND_REGISTRY[kind].merge === "single-writer" && !["create-only", "write-once"].includes(KIND_REGISTRY[kind].writerRule));
  everyKind(context, "stale-removal", async (fixture, reference) => {
    const record = await timeStoreSetup(async () => {
      const record = await seed(fixture, reference);
      success(await fixture.store.write(update(fixture, record)));
      return record;
    });
    expect(await fixture.store.write({ action: "remove", reference: record.reference, expected: record.version, provenance: testProvenance }))
      .toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [record.reference] } });
  }, (kind) => !["create-only", "write-once"].includes(KIND_REGISTRY[kind].writerRule));
  everyKind(context, "create-only-update", async (fixture, reference) => {
    const record = await timeStoreSetup(() => seed(fixture, reference));
    expect(await fixture.store.write(update(fixture, record))).toMatchObject({ status: "refused", refusal: { code: "version-conflict" } });
  }, (kind) => KIND_REGISTRY[kind].writerRule === "create-only");
}

/** Register immediate durability after a write returns.
 * @param context - item 13 context.
 */
export function registerDurabilityAssertions(context: SuiteContext): void {
  everyKind(context, "reopen-read", async (fixture, reference) => {
    const record = await timeStoreSetup(() => seed(fixture, reference));
    expect(success(await fixture.reopen().read({ reference: record.reference }))).toEqual(record);
  });
}

/** Register the one production capability against the fixture declaration.
 * @param context - item 15 context.
 */
export function registerCapabilityAssertions(context: SuiteContext): void {
  for (const family of context.registration.declarations.families) assertion(context, family, "state-off-branch", async (fixture) => {
    expect(fixture.store.capabilities).toEqual({ stateOffBranch: fixture.declarations.stateOffBranch });
  });
}

function registerCohortClosePlacement(context: SuiteContext): void {
  const parsed = { ...context, registration: { ...context.registration,
    create: () => context.registration.create({ "cohort/document": { parser: parseCohortDocument } }),
  } };
  assertion(parsed, "cohort", "cohort-close-placement", async (fixture) => {
    const { quarter, document, lone } = await timeStoreSetup(async () => {
      const quarter = ArchiveQuarterSchema.parse("2026-q4");
      const document = async (suffix: string, parent?: string) => {
        const reference = fixture.reference("cohort/document", suffix);
        return seed(fixture, reference, `# Cohort: ${reference.owner.name}\n\n**Purpose:** Preserve archive placement.\n`
          + (parent === undefined ? "" : `\n**Parent:** \`${parent}\`\n`));
      };
      const prior = await document("prior");
      success(await fixture.store.write({ ...update(fixture, prior, prior.content), placement: { kind: "completed", quarter } }));
      const lone = await document("lone");
      return { quarter, document, lone };
    });
    success(await fixture.store.write({ ...update(fixture, lone, lone.content), placement: { kind: "completed", quarter } }));
    const closed = StoreRecordSchema.parse(success(await fixture.reopen().read({ reference: lone.reference })));
    expect(closed.placement).toEqual({ kind: "completed", quarter, sequence: "02", closeout: "a" });
    const parent = await document("parent");
    const child = await document("child", parent.reference.owner.name);
    success(await fixture.store.batch({ writes: [child, parent].map((record) => ({ action: "put" as const,
      reference: record.reference, content: record.content, expected: record.version,
      placement: { kind: "completed" as const, quarter } })), provenance: testProvenance }));
    const closedParent = StoreRecordSchema.parse(success(await fixture.reopen().read({ reference: parent.reference })));
    expect(closedParent.placement).toEqual({ kind: "completed", quarter, sequence: "04", closeout: "b" });
  });
}
