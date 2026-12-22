/** Current-WU reconciliation reads dependency truth and companions through the store. */
import { createClashDouble } from "../../helpers/store/clash-double.js";
import { readWorkUnit } from "../../../src/lib/store/lifecycle-write.js";
import { describe, expect, it } from "vitest";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { recordReferences, OwnerIdentitySchema } from "../../../src/lib/store/identity.js";
import { recordPut, batchLifecycleWrites } from "../../../src/lib/store/lifecycle-write.js";
import { writeMetaTitle, writeMetaDesign, writeMetaDependsOn, writeMetaPause } from "../../../src/lib/store/kinds/meta/writers.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../../src/lib/kernel/index.js";
import { writeLineageRecord } from "../../../src/lib/store/kinds/lineage/writer.js";
import { runStoreRename } from "../../../src/lib/work-unit/verbs/rename-store.js";
import { buildStoreCurrentWuReconcile } from "../../../src/lib/work-unit/store-current-wu-reconcile.js";
import { createStoreReconcilePrepareContext } from "../../../src/lib/work-unit/store-reconcile-context.js";
import { prepareCurrentWuReconcile } from "../../../src/lib/work-unit/side-effects/discharge-dep-edges.js";
import { workUnitMetaPath } from "../../../src/lib/store/lifecycle-write.js";
import { seedCompletedErrandTie } from "../../helpers/store/completed-errand-tie.js";

it("leaves a tied word unchanged while preserving other lookup refusals and recovery", async () => {
  const h = createLifecycleHarness();
  await seedCompletedErrandTie(h, "tied");
  const meta = await h.seedMeta("example");
  const notes = await h.seed(recordReferences["work-item/notes"](meta.reference.owner), "# Notes\n\nNarrative tied context.\n");
  const lookup = h.store.lookup.bind(h.store);
  h.store.lookup = input => input.kind === "slug" && input.slug === "tied"
    ? Promise.resolve({ status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "work-item",
      condition: "Word lookup unavailable.", remedy: { text: "Restore lookup and retry." } } }) : lookup(input);
  expect(await createStoreReconcilePrepareContext("/project", h.store, "example")).toMatchObject({ status: "refused",
    refusal: { code: "namespace-corrupt", condition: "Word lookup unavailable." } });
  h.store.lookup = lookup;
  const acquired = lifecycleSuccess(await createStoreReconcilePrepareContext("/project", h.store, "example"));
  expect(acquired.context.additionalReferenceTransitions).toEqual([]);
  expect(await buildStoreCurrentWuReconcile("/project", h.store).prepare({ slug: "example", metaPath: await workUnitMetaPath("/project", meta) }))
    .toMatchObject({ status: "clean", prepared: { edits: [], plan: { advisories: [] } } });
  expect(lifecycleSuccess(await h.store.read({ reference: notes.reference }))).toEqual(notes);
});

describe("store reconcile context", () => {
  it.each(["uid", "former-name", "ambiguous", "namespace-corrupt"] as const)("retains or refuses a renamed dependent's immutable cut disposition: %s", async (scenario) => {
    const h = createLifecycleHarness(), origin = await h.seedMeta("origin"), member = await h.seedMeta("member");
    const dependent = await h.seedMeta("former-dependent", { dependsOn: ["origin"] });
    const owner = dependent.reference.owner;
    const identity = { ...(owner.type === "work-item" && scenario !== "former-name" && scenario !== "namespace-corrupt" ? { uid: owner.uid } : {}) };
    const lineage = recordReferences["lineage/transition"](origin.reference.owner);
    lifecycleSuccess(await batchLifecycleWrites(h.store, [{ action: "remove", reference: origin.reference, expected: origin.version },
      { action: "put", reference: lineage, expected: null, content: writeLineageRecord({ schemaVersion: 2,
        origin: { name: SlugSchema.parse("origin") }, kind: "decompose", successors: [{ name: SlugSchema.parse("member") }],
        incoming: [{ dependent: { name: owner.name, ...identity },
          disposition: { kind: "replace", replacementTargets: [{ name: SlugSchema.parse("member") }] } },
        ...(scenario === "ambiguous" ? [{ dependent: { name: SlugSchema.parse("current-dependent"), ...identity },
          disposition: { kind: "drop" as const, reason: "Another retained disposition." } }] : [])], outgoing: [] }) }],
    { verb: "decompose", lifecycleAction: "decompose" }));
    const immutable = lifecycleSuccess(await h.store.read({ reference: lineage }));
    expect(await runStoreRename({ store: h.store, cwd: "/memory", baseBranch: "main", exec: async () => { throw Error("No Git needed"); },
      locusPorts: { findHoldingCheckout: async () => ({ kind: "none" as const }), checkMarkerExclusivity: async () => ({ kind: "clear" }), writeAnchoredMarker: async () => ({ kind: "unadmitted" }) } },
    { operand: "former-dependent", targetSlug: "current-dependent" })).toMatchObject({ status: "renamed" });
    const current = lifecycleSuccess(await h.store.read({ reference: dependent.reference }));
    const lookup = h.store.lookup.bind(h.store);
    if (scenario === "namespace-corrupt") h.store.lookup = (input) => input.kind === "slug" && input.slug === "former-dependent"
      ? Promise.resolve({ status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "work-item",
        condition: "Former-name namespace unreadable", remedy: { text: "Repair the namespace and retry." } } }) : lookup(input);
    const ceremony = buildStoreCurrentWuReconcile("/project", h.store);
    let prepared = await ceremony.prepare({ slug: "current-dependent", metaPath: await workUnitMetaPath("/project", current) });
    if (scenario === "ambiguous" || scenario === "namespace-corrupt") {
      expect(prepared).toMatchObject({ status: "conflict", prepared: { plan: { dependency: { conflicts: [
        { reason: scenario === "ambiguous" ? "ambiguous-evidence" : "namespace-corrupt" },
      ] } } } });
      expect(await ceremony.apply(prepared.prepared)).toMatchObject({ status: "conflict" });
      expect(lifecycleSuccess(await h.store.read({ reference: current.reference }))).toEqual(current);
      h.store.lookup = lookup;
      if (scenario === "ambiguous") lifecycleSuccess(await h.store.write({ ...recordPut(current,
        { content: writeMetaDependsOn(current.content, ["member"]) }), provenance: { verb: "edit", lifecycleAction: "edit" } }));
      prepared = await ceremony.prepare({ slug: "current-dependent", metaPath: await workUnitMetaPath("/project", current) });
    }
    if (scenario !== "ambiguous") {
    expect(prepared).toMatchObject({ status: "pending", prepared: { plan: { dependency: { after: [member.reference.owner.name], conflicts: [] } } } });
    expect(await ceremony.apply(prepared.prepared)).toMatchObject({ status: "applied" });
    }
    expect(lifecycleSuccess(await h.store.read({ reference: current.reference })).fields).toMatchObject({ dependsOn: ["member"] });
    expect(lifecycleSuccess(await h.store.read({ reference: lineage }))).toEqual(immutable);
    expect(await ceremony.prepare({ slug: "current-dependent", metaPath: await workUnitMetaPath("/project", current) })).toMatchObject({ status: "clean" });
  });
  it.each([false, true])("reconciles a renamed subject through its former slug, stalePath=%s", async (stalePath) => {
    const h = createLifecycleHarness();
    await h.seedMeta("done", { state: "Shipped", currentWorkflow: null },
      { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
    const prior = await h.seedMeta("former", { dependsOn: ["done"] });
    lifecycleSuccess(await h.store.write({ ...recordPut(prior, { content: writeMetaTitle(prior.content, SlugSchema.parse("current")) }),
      reference: { ...prior.reference, owner: OwnerIdentitySchema.parse({ ...prior.reference.owner, name: "current" }) },
      provenance: { verb: "rename", lifecycleAction: "rename" } }));
    const current = lifecycleSuccess(await h.store.read({ reference: prior.reference }));
    const before = lifecycleSuccess(await h.store.version());
    const ceremony = buildStoreCurrentWuReconcile("/project", h.store);
    const op = { slug: "former", metaPath: await workUnitMetaPath("/project", stalePath ? prior : current) };
    const prepared = await ceremony.prepare(op);
    expect(prepared).toMatchObject({ status: "pending", prepared: { slug: "current", plan: { dependency: { after: [], discharged: ["done"] } } } });
    expect(prepared.prepared.edits.map((edit) => edit.path)).toEqual([await workUnitMetaPath("/project", current)]);
    expect(lifecycleSuccess(await h.store.version())).toBe(before);
    expect(await ceremony.apply(prepared.prepared)).toMatchObject({ status: "applied" });
    expect(lifecycleSuccess(await h.store.read({ reference: current.reference })).fields).toMatchObject({ dependsOn: [] });
    expect(await ceremony.prepare(op)).toMatchObject({ status: "clean", prepared: { slug: "current" } });
  });

  it("refuses a clean plan when an acquired companion changes before apply", async () => {
    const h = createLifecycleHarness(), meta = await h.seedMeta("example");
    const notes = await h.seed(recordReferences["work-item/notes"](meta.reference.owner), "# Notes\n\nExisting.\n");
    const ceremony = buildStoreCurrentWuReconcile("/project", h.store);
    const prepared = await ceremony.prepare({ slug: "example", metaPath: await workUnitMetaPath("/project", meta) });
    expect(prepared.prepared.edits).toEqual([]);
    lifecycleSuccess(await h.store.write({ ...recordPut(notes, { content: "# Notes\n\nChanged.\n" }), provenance: { verb: "edit", lifecycleAction: "edit" } }));
    const result = await ceremony.apply(prepared.prepared);
    expect(result).toMatchObject({ status: "conflict", reason: "stale-content", refusal: { code: "version-conflict" } });
    expect(lifecycleSuccess(await h.store.read({ reference: meta.reference }))).toEqual(meta);
    expect(lifecycleSuccess(await h.store.read({ reference: notes.reference })).content).toContain("Changed.");
  });

  it("resolves a former slug through lookup to the renamed primary", async () => {
    const h = createLifecycleHarness(), prior = await h.seedMeta("old");
    lifecycleSuccess(await h.store.write({ ...recordPut(prior, { content: writeMetaTitle(prior.content, SlugSchema.parse("new")) }),
      reference: { ...prior.reference, owner: OwnerIdentitySchema.parse({ ...prior.reference.owner, name: "new" }) },
      provenance: { verb: "rename", lifecycleAction: "rename" } }));
    await h.seedMeta("example", { dependsOn: ["old"] });
    const acquired = lifecycleSuccess(await createStoreReconcilePrepareContext("/project", h.store, "example"));
    expect(await acquired.context.resolveDependency?.("old")).toMatchObject({ kind: "work-unit", reference: { ...prior.reference, owner: { ...prior.reference.owner, name: "new" } }, state: "active" });
  });

  it("reads abandoned and cut dependency dispositions from terminal lineage", async () => {
    const h = createLifecycleHarness();
    await h.seedMeta("example");
    await h.seed(recordReferences["lineage/transition"](OwnerIdentitySchema.parse({ type: "work-item", name: "abandoned" })),
      writeLineageRecord({ schemaVersion: 2, origin: { name: SlugSchema.parse("abandoned") }, kind: "abandon", successors: [], incoming: [] }));
    await h.seed(recordReferences["lineage/transition"](OwnerIdentitySchema.parse({ type: "work-item", name: "cut" })),
      writeLineageRecord({ schemaVersion: 2, origin: { name: SlugSchema.parse("cut") }, kind: "decompose",
        successors: [{ name: SlugSchema.parse("member") }], incoming: [{ dependent: { name: SlugSchema.parse("example") },
          disposition: { kind: "replace", replacementTargets: [{ name: SlugSchema.parse("member") }] } }], outgoing: [] }));
    const acquired = lifecycleSuccess(await createStoreReconcilePrepareContext("/project", h.store, "example"));
    expect(await acquired.context.queryDisposition?.({ origin: "abandoned", dependentSlug: "example" })).toEqual({ status: "unique", disposition: { kind: "abandoned" } });
    expect(await acquired.context.queryDisposition?.({ origin: "cut", dependentSlug: "example" })).toEqual({ status: "unique", disposition: { kind: "replace", replacementTargets: ["member"], references: [{ name: "member" }] } });
  });
  it("discharges a shipped prerequisite while retaining an integrating one and acquiring prose", async () => {
    const h = createLifecycleHarness();
    await h.seedMeta("done", { state: "Shipped", currentWorkflow: null },
      { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
    await h.seedMeta("integrating", { state: "Integrating", currentWorkflow: "integrate-work-unit" });
    const meta = await h.seedMeta("example", { dependsOn: ["done", "integrating"] });
    const notes = await h.seed(recordReferences["work-item/notes"](meta.reference.owner), "# Notes\n\nContext.\n");
    const prepared = lifecycleSuccess(await createStoreReconcilePrepareContext("/project", h.store, "example"));
    expect(prepared.records.map((record) => record.reference)).toContainEqual(notes.reference);
    const result = await prepareCurrentWuReconcile(prepared.context, { slug: "example", metaPath: await workUnitMetaPath("/project", meta) });
    expect(result.status).toBe("pending");
    expect(result.prepared.plan.dependency.after).toEqual(["integrating"]);
    expect(result.prepared.plan.dependency.discharged).toEqual(["done"]);
  });
});

it.each([false, true])("owner reconcile repairs alias-backed artifact references and reports narrative references, dependency=%s", async (dependency) => {
  const h = createLifecycleHarness(); await h.seedMeta("origin");
  const dependent = await h.seedMeta("dependent", { dependsOn: dependency ? ["origin"] : [] });
  const content = "# Notes\n\nRead `spec-origin.md`. Narrative origin context.\n";
  const notes = await h.seed(recordReferences["work-item/notes"](dependent.reference.owner), content);
  expect(await runStoreRename({ store: h.store, cwd: "/memory", baseBranch: "main", exec: async () => { throw Error("No Git needed"); },
    locusPorts: { findHoldingCheckout: async () => ({ kind: "none" as const }), checkMarkerExclusivity: async () => ({ kind: "clear" }), writeAnchoredMarker: async () => ({ kind: "unadmitted" }) } },
  { operand: "origin", targetSlug: "successor" })).toMatchObject({ status: "renamed" });
  expect(lifecycleSuccess(await h.store.read({ reference: notes.reference })).content).toBe(content);
  const ceremony = buildStoreCurrentWuReconcile("/project", h.store);
  const prepared = await ceremony.prepare({ slug: "dependent", metaPath: await workUnitMetaPath("/project", dependent) });
  expect(prepared.status).toBe("pending");
  expect(prepared.prepared.plan.advisories).toContainEqual(expect.objectContaining({ subject: "origin", referenceKind: "narrative" }));
  expect(await ceremony.apply(prepared.prepared)).toMatchObject({ status: "applied" });
  expect(lifecycleSuccess(await h.store.read({ reference: notes.reference })).content).toBe("# Notes\n\nRead `spec-successor.md`. Narrative origin context.\n");
  expect(lifecycleSuccess(await h.store.read({ reference: dependent.reference })).fields).toMatchObject({ dependsOn: dependency ? ["successor"] : [] });
  expect(await h.store.list({ family: "lineage", kind: "lineage/transition" })).toMatchObject({ status: "ok", result: { status: "absent" } });
});

it.each([false, true])("retains authenticated former-name retirement evidence, dependency=%s", async (dependency) => {
  const h = createLifecycleHarness(), origin = await h.seedMeta("origin");
  const dependent = await h.seedMeta("dependent", { dependsOn: dependency ? ["origin"] : [] });
  const content = "# Notes\n\nRead `spec-origin.md`. Narrative origin context.\n";
  const notes = await h.seed(recordReferences["work-item/notes"](dependent.reference.owner), content);
  expect(await runStoreRename({ store: h.store, cwd: "/memory", baseBranch: "main", exec: async () => { throw Error("No Git needed"); },
    locusPorts: { findHoldingCheckout: async () => ({ kind: "none" as const }), checkMarkerExclusivity: async () => ({ kind: "clear" }), writeAnchoredMarker: async () => ({ kind: "unadmitted" }) } },
  { operand: "origin", targetSlug: "successor" })).toMatchObject({ status: "renamed" });
  const renamed = lifecycleSuccess(await h.store.read({ reference: origin.reference }));
  if (renamed.reference.owner.type !== "work-item") throw new Error("Expected a work item");
  lifecycleSuccess(await batchLifecycleWrites(h.store, [{ action: "remove", reference: renamed.reference, expected: renamed.version },
    { action: "put", reference: recordReferences["lineage/transition"](renamed.reference.owner), expected: null,
      content: writeLineageRecord({ schemaVersion: 2, origin: { name: renamed.reference.owner.name, uid: renamed.reference.owner.uid },
        kind: "abandon", successors: [], incoming: [], retiredBranches: [] }) }], { verb: "abandon", lifecycleAction: "abandon" }));
  const ceremony = buildStoreCurrentWuReconcile("/project", h.store);
  const prepared = await ceremony.prepare({ slug: "dependent", metaPath: await workUnitMetaPath("/project", dependent) });
  expect(prepared.status).toBe("pending");
  expect(prepared.prepared.plan.dependency.after).toEqual([]);
  expect(prepared.prepared.plan.advisories).toContainEqual(expect.objectContaining({ subject: "origin", referenceKind: "dangling-artifact", suggestedDisposition: "remove-or-retarget" }));
  expect(prepared.prepared.plan.advisories).toContainEqual(expect.objectContaining({ subject: "origin", referenceKind: "narrative", suggestedDisposition: "remove-or-retarget" }));
  expect(await ceremony.apply(prepared.prepared)).toMatchObject({ status: dependency ? "applied" : "pending" });
  expect(lifecycleSuccess(await h.store.read({ reference: notes.reference })).content).toBe(content);
  expect(lifecycleSuccess(await h.store.read({ reference: dependent.reference })).fields).toMatchObject({ dependsOn: [] });
});

it.each(["prd", "rfc"])("owner reconcile preserves a renamed paired spec's %s suffix", async (half) => {
  const h = createLifecycleHarness(), origin = await h.seedMeta("origin");
  for (const role of ["prd", "rfc"]) await h.seed(recordReferences["work-item/companion"](origin.reference.owner, `spec-${role}`), "# Design\n");
  lifecycleSuccess(await h.store.write({ ...recordPut(origin, { content: writeMetaDesign(origin.content, ["spec-origin-prd.md", "spec-origin-rfc.md"]) }),
    provenance: { verb: "repoint-design", lifecycleAction: "repoint-design" } }));
  const dependent = await h.seedMeta("dependent");
  const notes = await h.seed(recordReferences["work-item/notes"](dependent.reference.owner), `# Notes\n\nRead \`spec-origin-${half}.md\`.\n`);
  expect(await runStoreRename({ store: h.store, cwd: "/memory", baseBranch: "main", exec: async () => { throw Error("No Git needed"); },
    locusPorts: { findHoldingCheckout: async () => ({ kind: "none" as const }), checkMarkerExclusivity: async () => ({ kind: "clear" }), writeAnchoredMarker: async () => ({ kind: "unadmitted" }) } },
  { operand: "origin", targetSlug: "successor" })).toMatchObject({ status: "renamed" });
  const ceremony = buildStoreCurrentWuReconcile("/project", h.store);
  const prepared = await ceremony.prepare({ slug: "dependent", metaPath: await workUnitMetaPath("/project", dependent) });
  expect(prepared.status).toBe("pending");
  expect(await ceremony.apply(prepared.prepared)).toMatchObject({ status: "applied" });
  expect(lifecycleSuccess(await h.store.read({ reference: notes.reference })).content)
    .toBe(`# Notes\n\nRead \`spec-successor-${half}.md\`.\n`);
});

it("refuses ambiguous paired-suffix ownership before rewriting an active owner's artifacts", async () => {
  const h = createLifecycleHarness(); await h.seedMeta("origin"); await h.seedMeta("origin-prd");
  const dependent = await h.seedMeta("dependent");
  const notes = await h.seed(recordReferences["work-item/notes"](dependent.reference.owner), "# Notes\n\nRead `spec-origin-prd.md`.\n");
  expect(await runStoreRename({ store: h.store, cwd: "/memory", baseBranch: "main", exec: async () => { throw Error("No Git needed"); },
    locusPorts: { findHoldingCheckout: async () => ({ kind: "none" as const }), checkMarkerExclusivity: async () => ({ kind: "clear" }), writeAnchoredMarker: async () => ({ kind: "unadmitted" }) } },
  { operand: "origin", targetSlug: "successor" })).toMatchObject({ status: "renamed" });
  const ceremony = buildStoreCurrentWuReconcile("/project", h.store);
  const prepared = await ceremony.prepare({ slug: "dependent", metaPath: await workUnitMetaPath("/project", dependent) });
  expect(prepared.status).toBe("conflict");
  expect(prepared.prepared.edits).toEqual([]);
  expect(lifecycleSuccess(await h.store.read({ reference: notes.reference }))).toEqual(notes);
});

it.each([false, true])("acquires the selected reconcile group after a mid-verb clash, ceremony=%s", async ceremony => {
  const h = createLifecycleHarness();
  const primary = await h.seedMeta("subject"), other = await h.seedMeta("other");
  const notes = await h.seed(recordReferences["work-item/notes"](primary.reference.owner), "# Notes\n\nNarrative.\n");
  const store = createClashDouble(h.store, { slug: "subject", holders: [primary.reference, other.reference], mode: "mid-verb" });
  const selected = lifecycleSuccess(await readWorkUnit(store, "subject"));
  if (ceremony) {
    expect(await buildStoreCurrentWuReconcile("/project", store).prepare({ slug: "subject", metaPath: await workUnitMetaPath("/project", selected), reference: selected.reference }))
      .toMatchObject({ status: "clean", prepared: { storePlan: { records: [primary, notes] } } });
  } else expect(await createStoreReconcilePrepareContext("/project", store, "subject", selected.reference))
    .toMatchObject({ status: "ok", result: { primary, records: [primary, notes] } });
});

it.each([false, true])("applies the prepared primary's pause without reranking its clashed name, paused=%s", async paused => {
  const h = createLifecycleHarness();
  let primary = await h.seedMeta("subject");
  const other = await h.seedMeta("other");
  if (paused) {
    lifecycleSuccess(await h.store.write({ ...recordPut(primary, { content: writeMetaPause(primary.content, {
      pausedBy: SlugSchema.parse("test-user"), since: "2026-10-14T00:00:00Z", reason: "Wait", waitsOn: null, resumeNotes: null, open: false,
    }) }), provenance: { verb: "pause", lifecycleAction: "pause" } }));
    primary = lifecycleSuccess(await h.store.read({ reference: primary.reference }));
  }
  const prepared = await buildStoreCurrentWuReconcile("/project", h.store).prepare({ slug: "subject", metaPath: await workUnitMetaPath("/project", primary), reference: primary.reference });
  const store = createClashDouble(h.store, { slug: "subject", holders: [primary.reference, other.reference] });
  const result = await buildStoreCurrentWuReconcile("/project", store).apply(prepared.prepared);
  expect(result).toMatchObject(paused ? { status: "conflict", reason: "paused", remedy: { argv: ["arc", "resume", "subject"] } } : { status: "clean" });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference }))).toEqual(primary);
});
