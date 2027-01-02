/** Errand adoption waits for a complete state pull before returning an actionable plan. */
import { expect, it } from "vitest";
import { prepareErrandEntryOperation, prepareHandlerErrandAdoption } from "../../../src/handlers/errand-entry-storage.js";
import { createStoreSyncPort } from "../../../src/lib/store/operational-sync.js";
import { PullResultSchema } from "../../../src/lib/store/sync.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";

it.each(["unreachable", "incomplete"] as const)("refuses %s adoption and continues after the pull is repaired", async status => {
  const h = createLifecycleHarness();
  let complete = false;
  const sync = createStoreSyncPort({ pull: async () => complete ? { status: "pulled" }
    : { status, condition: "Source state unavailable.", remedy: { text: "Repair source state." } } });
  h.store.pull = async () => ({ status: "ok", result: PullResultSchema.parse({ states: [], pulls: [{ status: complete ? "pulled" : "failed", remote: "origin", role: "state", families: ["personal"], notices: [],
    ...(complete ? {} : { failure: { ...(status === "unreachable" ? { code: "unreachable", class: "recoverable", cause: "network" } : { code: "refused", class: "terminal", message: "Source state unavailable." }),
      condition: "Source state unavailable.", remedy: { text: "Repair source state." } } }) }] }) });
  const context = { store: h.store, sync, identity: "alice", now: () => new Date("2026-10-01T00:00:00.000Z") };
  const request = { slug: "example", intent: "Keep this free-text description." };
  const legacy = async () => { throw new Error("Selected the legacy adoption path"); };
  const before = lifecycleSuccess(await h.store.version());
  await expect(prepareHandlerErrandAdoption(request, context, legacy)).rejects.toThrow("Source state unavailable. Repair source state.");
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  complete = true;
  const plan = await prepareHandlerErrandAdoption(request, context, legacy);
  expect(plan).toMatchObject({ status: "ok", result: { origin: null, writes: expect.arrayContaining([
    expect.objectContaining({ reference: expect.objectContaining({ kind: "work-item/description" }), content: expect.stringContaining(request.intent) }),
  ]) } });
  complete = false;
  const boundContext = { store: h.store, identity: context.identity, now: context.now };
  await expect(prepareHandlerErrandAdoption(request, boundContext, legacy)).rejects.toThrow("Source state unavailable. Repair source state.");
  complete = true;
  await expect(prepareHandlerErrandAdoption(request, boundContext, legacy)).resolves.toMatchObject({
    status: "ok", result: { writes: expect.arrayContaining([expect.objectContaining({ content: expect.stringContaining(request.intent) })]) },
  });
});

it("adopts past a lone failed read source and writes the failure", async () => {
  const h = createLifecycleHarness();
  h.store.pull = async () => ({ status: "ok", result: PullResultSchema.parse({ states: [], pulls: [
    { status: "pulled", remote: "origin", role: "state", families: ["personal"], notices: [] },
    { status: "failed", remote: "upstream", role: "read", families: ["personal"], notices: [], failure: { code: "unreachable",
      class: "recoverable", cause: "network", condition: "Upstream is offline.", remedy: { text: "Reconnect the read source." } } }] }) });
  const written: string[] = [];
  const context = { store: h.store, identity: "alice", now: () => new Date("2026-10-01T00:00:00.000Z"), writeNotice: (line: string) => written.push(line) };
  const plan = await prepareHandlerErrandAdoption({ slug: "example", intent: "Keep this free-text description." }, context,
    async () => { throw new Error("Selected the legacy adoption path"); });
  expect(plan).toMatchObject({ status: "ok", result: { writes: expect.arrayContaining([expect.objectContaining({ content: expect.stringContaining("Keep this free-text description.") })]) } });
  expect(written).toEqual(["Read source upstream was not pulled: Upstream is offline. Reconnect the read source."]);
});

it.each([false, true])("shows the designation question once before adoption: readFailure=%s", async readFailure => {
  const h = createLifecycleHarness(), written: string[] = [];
  h.store.pull = async () => ({ status: "ok", result: PullResultSchema.parse({ states: [{ status: "designation-needed", remote: "backup", choices: ["push", "read", "off"],
    remedy: { text: "Choose the backup role.", argv: ["arc", "store", "remote", "backup", "push"] } }],
    pulls: readFailure ? [{ status: "failed", remote: "upstream", role: "read", families: ["work-item"], notices: [],
      failure: { code: "unreachable", class: "recoverable", cause: "network", condition: "Upstream is offline.",
        remedy: { text: "Reconnect the read source." } } }] : [] }) });
  const plan = await prepareHandlerErrandAdoption({ slug: "example", intent: "Keep this description." },
    { store: h.store, identity: "alice", now: () => new Date("2026-10-01T00:00:00.000Z"), writeNotice: line => written.push(line) },
    async () => { throw new Error("Selected the legacy path"); });
  expect(plan).toMatchObject({ status: "ok", result: { writes: expect.arrayContaining([expect.objectContaining({ content: expect.stringContaining("Keep this description.") })]) } });
  expect(written).toEqual([...readFailure ? ["Read source upstream was not pulled: Upstream is offline. Reconnect the read source."] : [],
    "Remote backup needs a store designation. Choose the backup role. arc store remote backup push"]);
});

it.each([
  ["errand-open", { expectedVersion: "v1:0000000000000000" }, "--expected-version"],
  ["errand-open", { expectedVersion: "v1:0000000000000000", fromOffer: true }, "--from-offer"],
  ["errand-open", { expectedVersion: "v1:0000000000000000", fromOffer: true, onApproval: true }, "--expected-version and --from-offer and --on-approval"],
  ["errand-link", { expectedVersion: "v1:0000000000000000" }, "--expected-version"],
] as const)("refuses %s options that a checkout inbox cannot check (%j), and still takes its title", async (operation, options, named) => {
  const { store } = createLifecycleHarness();
  const checkout = new Proxy(store, { get: (target, key) =>
    key === "capabilities" ? { stateOffBranch: false } : Reflect.get(target, key, target) as unknown });
  const context = { store: checkout, identity: "alice", now: () => new Date("2026-10-01T00:00:00.000Z") };
  const origin = { title: "Concern", sourceDigest: null, executeBound: false };
  let resolved = 0;
  const legacy = async () => { resolved += 1; return origin; };
  const request = { slug: "example", literal: "Concern", protection: "full" as const };
  expect(await prepareErrandEntryOperation(operation, { ...request, ...options }, context, legacy)).toMatchObject({ kind: "finished",
    result: { outcome: "refused", operation, reason: "invalid-input", condition: expect.stringContaining(named),
      remedy: { text: expect.stringContaining("--from-inbox") } } });
  expect(resolved).toBe(0);
  expect(await prepareErrandEntryOperation(operation, request, context, legacy)).toMatchObject({ kind: "ready", adoption: { origin, writes: [] } });
});
