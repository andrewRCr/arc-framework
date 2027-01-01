/** A stored primary establishes only the physical container its placement and cohort identify. */
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { expect, it } from "vitest";
import { resolveBacklogOwnership, resolveEstablishedContainer } from "../../../../src/lib/store/projection/container-ownership.js";
import { identifyArcFileAddress, resolveArcPath } from "../../../../src/lib/layout/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { classifyStoreAddress } from "../../../../src/lib/store/target-classification.js";
import { boundWorkUnitSubject } from "../../../helpers/store/bound-checkout.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { ArcLayoutAddressSchema } from "../../../../src/lib/layout/index.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { createRefusingStore } from "../../../helpers/store/projection/refusing-store.js";
import { StoreRefusalSchema } from "../../../../src/lib/store/refusal.js";
import type { ProjectionIndex } from "../../../../src/lib/store/projection/index-schema.js";
import { ProjectionAdmissionSchema } from "../../../../src/lib/store/projection-admission.js";

it("uses the sole stored outer container for a nested companion without writing state", async () => {
  const h = createLifecycleHarness();
  const primary = await h.seedMeta("alpha", { state: "Planning", priority: "P1", currentWorkflow: "draft-design" },
    { kind: "backlog", commitment: "planned" });
  const before = lifecycleSuccess(await h.store.version()), path = ".arc/backlog/planned/alpha/beta/note.txt";
  const result = await resolveBacklogOwnership({ checkout: "/unused", identity: "test-user", path, store: h.store, index: { entries: {} } });
  expect(result).toMatchObject({ kind: "owned", record: { reference: primary.reference } });
  if (result.kind !== "owned") throw new Error("Expected alpha's established container");
  expect(resolveArcPath(result.container)).toBe(".arc/backlog/planned/alpha");
  const address = identifyArcFileAddress(path, { workItem: result.container });
  expect(address).not.toBeNull();
  expect(address === null ? null : classifyStoreAddress(address)).toMatchObject({
    kind: "work-item/companion", workItem: "alpha", key: "beta/note.txt",
  });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
});

it("uses the sole inner member container instead of treating its cohort as a work item", async () => {
  const h = createLifecycleHarness();
  await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "alpha" })),
    "# Cohort: alpha\n\n**Parent:** [none]\n\n**Purpose:** Coordinate work.\n");
  const primary = await h.seedMeta("beta", { state: "Planning", priority: "P1", currentWorkflow: "draft-design", cohort: "alpha" },
    { kind: "backlog", commitment: "planned" });
  const before = lifecycleSuccess(await h.store.version()), path = ".arc/backlog/planned/alpha/beta/note.txt";
  const result = await resolveBacklogOwnership({ checkout: "/unused", identity: "test-user", path, store: h.store, index: { entries: {} } });
  expect(result).toMatchObject({ kind: "owned", record: { reference: primary.reference } });
  if (result.kind !== "owned") throw new Error("Expected beta's established container");
  expect(resolveArcPath(result.container)).toBe(".arc/backlog/planned/alpha/beta");
  const address = identifyArcFileAddress(path, { workItem: result.container });
  expect(address === null ? null : classifyStoreAddress(address)).toMatchObject({
    kind: "work-item/companion", workItem: "beta", key: "note.txt",
  });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
});

it("uses an accepted pending primary receipt when public-name lookup has no binding", async () => {
  const h = createLifecycleHarness();
  const primary = await h.seedMeta("alpha", { state: "Planning", priority: "P1", currentWorkflow: "draft-design" },
    { kind: "backlog", commitment: "planned" });
  const absent = await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("missing") });
  if (absent.status !== "refused") throw new Error("The missing-name fixture unexpectedly resolves");
  const before = lifecycleSuccess(await h.store.version());
  const pending: ProjectionIndex["entries"][string] = { kind: "ownerless", stat: null,
    refused: { reason: "The accepted stub's basis is not yet bound.", remedy: { text: "Retry its exact receipt read." } },
    minted: { reference: primary.reference, version: primary.version } };
  const result = await resolveBacklogOwnership({ checkout: "/unused", identity: "test-user", path: ".arc/backlog/planned/alpha/note.txt",
    store: { read: input => h.store.read(input), lookup: () => Promise.resolve(absent), list: input => h.store.list(input) }, index: { entries: {
      ".arc/backlog/planned/alpha/meta-alpha.md": pending,
    } } });
  expect(result).toMatchObject({ kind: "owned", record: { reference: primary.reference } });
  if (result.kind !== "owned") throw new Error("Expected the accepted metadata generation's container");
  expect(resolveArcPath(result.container)).toBe(".arc/backlog/planned/alpha");
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
});

it("preserves an archive inventory refusal and resolves the same exact coordinates after repair", async () => {
  const h = createLifecycleHarness();
  const primary = await h.seedMeta("alpha", { state: "Shipped", priority: "P1", currentWorkflow: null },
    { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const container = ArcLayoutAddressSchema.parse({ kind: "work-unit-container", slug: "alpha", placement: primary.placement });
  if (container.kind !== "work-unit-container") throw new Error("Expected completed container");
  const boundary = createRefusingStore(h.store);
  boundary.refuse("list", StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable",
    reference: primary.reference, historyRefs: [], condition: "Archive inventory is unavailable.",
    remedy: { text: "Restore archive objects, then retry." } }));
  const input = { checkout: "/unused", identity: "test-user", path: `${resolveArcPath(container)}/correction.txt`,
    store: boundary.store, index: { entries: {} } };
  expect(await resolveEstablishedContainer(input, container)).toMatchObject({ kind: "refused", mark: {
    reason: expect.stringContaining("Archive inventory is unavailable"), remedy: { text: "Restore archive objects, then retry." },
  } });
  boundary.refuse("list", null);
  expect(await resolveEstablishedContainer(input, container)).toMatchObject({ kind: "owned", record: { reference: primary.reference } });
});

it.each([
  { names: "this design unit", sameUnit: true, established: { own: "owned", another: "absent" } },
  { names: "another design unit with its slug", sameUnit: false, established: { own: "absent", another: "owned" } },
])("places an active design unit when the checkout's marker names $names", async ({ sameUnit, established }) => {
  const h = createLifecycleHarness(), primary = await h.seedMeta("alpha"), slug = SlugSchema.parse("alpha");
  const marker = { kind: "current", provisioning: null, husk: false, subject: { ...boundWorkUnitSubject(primary),
    ...(sameUnit ? {} : { uid: "ffffffff-ffff-4fff-8fff-ffffffffff99" }) } };
  const locations = { own: { kind: "own", claim: slug, layoutActive: "nested" }, another: { kind: "another", item: "design-unit" } } as const;
  for (const name of ["own", "another"] as const) {
    const container = { kind: "work-unit-container", slug, placement: { kind: "active", scope: { kind: "project", location: locations[name] } } } as const;
    const path = `${resolveArcPath(container)}/draft-alpha.md`;
    const local = ProjectionAdmissionSchema.shape.local.parse({ path, source: "file", layoutActive: "nested",
      viewInFlight: { mode: "mine", pins: [] }, claim: slug, marker, indexedMetadata: [], prospectiveMetadata: [] });
    expect(await resolveEstablishedContainer({ checkout: "/unused", identity: "test-user", path, store: h.store, index: { entries: {} }, local },
      container)).toMatchObject({ kind: established[name] });
  }
});
