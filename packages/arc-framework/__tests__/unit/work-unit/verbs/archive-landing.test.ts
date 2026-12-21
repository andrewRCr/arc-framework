/** which failed reads hold an archive whose merge is unknown */
import { expect, it } from "vitest";
import type { Store } from "../../../../src/lib/store/contract.js";
import type { StoreRefusal } from "../../../../src/lib/store/refusal.js";
import { unlandedArchive } from "../../../../src/lib/work-unit/verbs/archive-landing.js";
import { createLifecycleHarness } from "../../../helpers/store/lifecycle-harness.js";

const refusal: StoreRefusal = { code: "unreachable", class: "recoverable", cause: "network", condition: "The state refs are locked.",
  remedy: { text: "Wait for the other command, then retry." } };

it.each(["read", "list"] as const)("holds the archive with the store's own refusal when its %s fails", async (operation) => {
  const h = createLifecycleHarness();
  await h.seedMeta("example", { state: "Integrating", currentWorkflow: "integrate-work-unit" });
  const store = Object.create(h.store) as Store;
  store[operation] = async () => ({ status: "refused", refusal });

  expect(await unlandedArchive(store, "/project", { name: "example" })).toEqual({ reason: refusal.condition, refusal });
});

it("holds the archive when the inventory cannot be read whole", async () => {
  const h = createLifecycleHarness();
  await h.seedMeta("example", { state: "Integrating", currentWorkflow: "integrate-work-unit" });
  const store = Object.create(h.store) as Store;
  store.list = async () => ({ status: "ok", result: { status: "unreadable", condition: "The inventory is unreadable.",
    remedy: { text: "Repair the inventory." } } });

  expect(await unlandedArchive(store, "/project", { name: "example" })).toEqual({
    reason: "The inventory is unreadable. Repair the inventory." });
});
