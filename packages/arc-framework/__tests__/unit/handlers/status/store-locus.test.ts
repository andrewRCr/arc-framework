import { boundHolderLookup } from "../../../helpers/store/bound-checkout.js";
/** Status composes store facts with invocation-bound checkout and sync evidence. */
import { afterEach, expect, it, vi } from "vitest";
import { handleLifecycleStatus } from "../../../../src/handlers/status/lifecycle.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { createTestStatusContext } from "../../../helpers/status-context.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import type { StoreLifecycleStatusPorts } from "../../../../src/handlers/status/store-locus.js";
import type { StatusCliOptions } from "../../../../src/handlers/status/input.js";
import type { StoreSyncPort } from "../../../../src/lib/store/operational-sync.js";
import { createStoreSyncPort } from "../../../../src/lib/store/operational-sync.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import { writeMetaDesign } from "../../../../src/lib/store/kinds/meta/writers.js";
import { renderMetaFile } from "../../../../src/lib/store/kinds/meta/writers.js";
import { createMemoryRemote } from "../../../helpers/store/sync.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { ReferenceBackend } from "../../../helpers/store/reference-backend.js";
async function runStatus(slug: string, opts: StatusCliOptions, store: Store, ports: StoreLifecycleStatusPorts & { sync?: StoreSyncPort } = {}) {
  const context = await createTestStatusContext({ store, sync: ports.sync });
  return handleLifecycleStatus(context, slug, opts, { readRoster: async () => [], ...ports });
}
afterEach(() => { vi.restoreAllMocks(); process.exitCode = undefined; });
it("refuses a disputed named primary while preserving healthy and missing queries, then resumes after resolution", async () => {
  const h = createLifecycleHarness(), meta = await h.seedMeta("demo", { owner: "starter", state: "Planning", currentWorkflow: "draft-design" });
  await h.seedMeta("healthy");
  const remote = createMemoryRemote(); h.store.context.publication.remote = remote;
  lifecycleSuccess(await h.store.push());
  const other = new ReferenceBackend({ state: remote.state, registry: h.store.context.registry });
  for (const [store, owner] of [[h.store, "alice"], [other, "bob"]] as const) {
    const prior = lifecycleSuccess(await store.read({ reference: meta.reference }));
    lifecycleSuccess(await store.write({ action: "put", reference: prior.reference, expected: prior.version,
      content: renderMetaFile("demo", { owner, state: "Planning", currentWorkflow: "draft-design" }), placement: { kind: "active" },
      provenance: { verb: "test", lifecycleAction: "update" } }));
  }
  lifecycleSuccess(await h.store.push());
  const disputed = lifecycleSuccess(await h.store.read({ reference: meta.reference }));
  expect(disputed.conflicts.length).toBeGreaterThan(0);
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const query = async (slug: string) => {
    output.mockClear();
    await runStatus(slug, { json: true }, h.store,
      { findHoldingCheckout: boundHolderLookup(meta, () => "/holder") });
    return JSON.parse(String(output.mock.calls[0]?.[0])) as Record<string, unknown>;
  };
  expect(await query("healthy")).toMatchObject({ state: "active" });
  expect(await query("missing")).toMatchObject({ state: "nonexistent" });
  const result = await query("demo");
  expect(result).toMatchObject({ status: "refused", refusal: { class: "recoverable", remedy: { text: expect.stringMatching(/resolve.*retry/isu) } } });
  expect(result).not.toHaveProperty("owner"); expect(result).not.toHaveProperty("purpose"); expect(result).not.toHaveProperty("state");
  for (const reference of disputed.conflicts) expect(JSON.stringify(result)).toContain(JSON.stringify(reference).replaceAll('"', '\\"'));
  lifecycleSuccess(await h.store.write({ action: "put", reference: disputed.reference, expected: disputed.version,
    content: disputed.content, placement: { kind: "active" }, links: disputed.links, resolves: disputed.conflicts,
    provenance: { verb: "resolve", lifecycleAction: "resolve" } }));
  expect(await query("demo")).toMatchObject({ state: "planning", occupied: true, worktreePath: "/holder" });
});
it("adds an anchored holder and fetch reachability without changing lifecycle fields", async () => {
  const h = createLifecycleHarness(); const meta = await h.seedMeta("demo", { owner: "alice" });
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  let offline = true;
  const sync = createStoreSyncPort({ pull: async () => offline
    ? { status: "unreachable", condition: "Offline", remedy: { text: "Reconnect" } }
    : { status: "pulled" } });
  const ports = {
    findHoldingCheckout: boundHolderLookup(meta, () => "/anchored-holder"), sync,
  };
  await runStatus("demo", { json: true, fetch: true }, h.store, {
    ...ports,
  });
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ slug: "demo", state: "active", owner: "alice", integrationBoundary: null,
    worktreePath: "/anchored-holder", warnings: ["Offline Reconnect"] });
  offline = false; output.mockClear();
  await runStatus("demo", { json: true, fetch: true }, h.store, ports);
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ owner: "alice", state: "active", worktreePath: "/anchored-holder" });
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).not.toHaveProperty("warnings");
});
it("looks up only the queried holder and does not report an unrelated live Errand", async () => {
  const h = createReviewHarness();
  const meta = await h.seedMeta("demo");
  await h.seedErrand({ version: 3, kind: "errand", purpose: "errand", slug: SlugSchema.parse("other"),
    claimId: "1".repeat(32), intent: "Repair one issue", owner: SlugSchema.parse("alice"), origin: "description", originEntry: null,
    branch: "chore/other", state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-20T18:00:00Z", updatedAt: "2026-10-20T18:00:00Z" });
  const holder = vi.fn(boundHolderLookup(meta, () => "/holder"));
  const listing = vi.spyOn(h.store, "list");
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  await runStatus("demo", { json: true }, h.store, { findHoldingCheckout: holder });
  const result = JSON.parse(String(output.mock.calls[0]?.[0]));
  expect(result).toMatchObject({ slug: "demo", worktreePath: "/holder" });
  expect(result.warnings ?? []).toEqual([]);
  expect(holder).toHaveBeenCalledTimes(1);
  expect(listing).not.toHaveBeenCalledWith(expect.objectContaining({
    kind: "work-item/record", filter: { locations: ["active"] },
  }));
});

it("reports a rejected holder lookup's condition instead of claiming no checkout", async () => {
  const h = createLifecycleHarness(); await h.seedMeta("demo");
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  await runStatus("demo", { json: true }, h.store, {
    findHoldingCheckout: async () => { throw new Error("Marker inventory unreadable; repair /holder marker."); },
  });
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({
    worktreePath: "Marker inventory unreadable; repair /holder marker.",
    warnings: ["Marker inventory unreadable; repair /holder marker."],
  });
});
it("fetches before reading lifecycle, ownership and design facts", async () => {
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("demo", { state: "Planning", currentWorkflow: "generate-tasks", owner: "alice", design: ["spec-demo.md"] });
  const design = await h.seed(recordReferences["work-item/spec"](meta.reference.owner), "# Specification\n\n**Purpose:** Prior purpose.\n");
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  await runStatus("demo", { json: true, fetch: true }, h.store, {
    findHoldingCheckout: async () => ({ kind: "none" as const }),
    sync: createStoreSyncPort({ pull: async () => {
      lifecycleSuccess(await h.store.batch({ writes: [
        { action: "put", reference: meta.reference, expected: meta.version, content: renderMetaFile("demo", { state: "Active", owner: "bob", design: ["spec-demo.md"] }), placement: { kind: "active" } },
        { action: "put", reference: design.reference, expected: design.version, content: "# Specification\n\n**Purpose:** Refreshed purpose.\n" },
      ], provenance: { verb: "pull", lifecycleAction: "pull" } }));
      return { status: "pulled" };
    } }),
  });
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ state: "active", owner: "bob", purpose: "Refreshed purpose." });
});
it("retains local status without invoking the pull port when fetch is absent", async () => {
  const h = createLifecycleHarness(); await h.seedMeta("demo", { owner: "alice" });
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  await runStatus("demo", { json: true }, h.store, {
    findHoldingCheckout: async () => ({ kind: "none" as const }),
    sync: createStoreSyncPort({ pull: async () => { throw new Error("Local status must not pull"); } }),
  });
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ owner: "alice", state: "active" });
});


it("retains remote designation choices and command in fetched status, then refreshes after designation", async () => {
  const h = createLifecycleHarness(); await h.seedMeta("demo");
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  let designated = false;
  const ports = { findHoldingCheckout: async () => ({ kind: "none" as const }),
    sync: createStoreSyncPort({ pull: async () => designated ? { status: "pulled" } : {
      status: "designation-needed", remote: "backup", choices: ["state", "code-and-state"],
      remedy: { text: "Choose the state role.", argv: ["arc", "store", "remote", "backup", "state"] },
    } }) };
  const query = async () => {
    output.mockClear();
    await runStatus("demo", { json: true, fetch: true }, h.store, ports);
    return JSON.parse(String(output.mock.calls[0]?.[0])) as { warnings: string[] };
  };
  expect((await query()).warnings).toEqual(["Remote backup needs a store designation. Choose the state role. arc store remote backup state"]);
  designated = true;
  expect((await query()).warnings ?? []).toEqual([]);
});

it("reports the first sentence of a companion design's parsed purpose", async () => {
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("demo");
  await h.seed(recordReferences["work-item/companion"](meta.reference.owner, "spec-prd"),
    "# Product intent\n\n**Purpose:** Read `file.name` safely. Keep later context separate.\n");
  lifecycleSuccess(await h.store.write({ ...recordPut(meta, { content: writeMetaDesign(meta.content, ["spec-demo-prd.md"]) }),
    provenance: { verb: "repoint-design", lifecycleAction: "spec-finalized" } }));
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  await runStatus("demo", { json: true }, h.store, {
    findHoldingCheckout: async () => ({ kind: "none" as const }),
  });
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ purpose: "Read `file.name` safely." });
});
