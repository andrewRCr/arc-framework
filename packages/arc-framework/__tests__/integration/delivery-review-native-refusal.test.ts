/** A standard response re-observes its exact published member before continuing. */
import { expect, it } from "vitest";
import { createNativePinnedMemberFixture } from "../helpers/store/native-delivery-refusal.js";
import { RepositoryDeliveryStateStore } from "../../src/lib/delivery/local-stores.js";
import { createRespondDependencies } from "../../src/scripts/review-gate/runtime/respond-composition.js";
import { timeLimit } from "../helpers/time-limit.js";

it("withholds a pinned hosted member target until its published binding is restored", async () => {
  const h = await createNativePinnedMemberFixture();
  const states = new RepositoryDeliveryStateStore(h.publisher);
  const dependencies = createRespondDependencies(h.invocation);
  const run = () => dependencies.confirmPinnedDeliveryMemberTarget(h.result);
  expect(await run()).toEqual(h.outcome.target);
  expect(await states.remove(h.plan.planId, h.stateRevision)).toEqual({ status: "ok", value: { removed: true } });
  expect(await run()).toBeNull();
  expect(await states.publish(h.plan.planId, h.state, 0)).toMatchObject({ status: "ok" });
  expect(await run()).toEqual(h.outcome.target);
}, timeLimit("derived65685ms"));
