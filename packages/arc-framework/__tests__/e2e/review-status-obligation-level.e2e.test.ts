/** the level an owed review status states, read from the terms each vehicle's route binds */
import { expect, it } from "vitest";
import { hostedCheckout, maxPasses, testTimeout } from "../helpers/hosted-admission-e2e.js";

it("states the level a published singleton's reservation sets on its owed status", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton");
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ state: "review-required", obligationLevel: "required" });
}, testTimeout);

it("says an Errand's level is unbound until a requested read binds its terms, then states it", async () => {
  const fixture = await hostedCheckout();
  const before = await fixture.status();
  expect(JSON.parse(before.stdout), before.stdout + before.stderr)
    .toMatchObject({ state: "review-required", obligationLevel: "unbound" });
  const requested = await fixture.request({ launch: await fixture.launchInput() });
  expect(requested.exitCode, requested.stdout + requested.stderr).toBe(0);
  const pending = await fixture.status();
  expect(JSON.parse(pending.stdout), pending.stdout + pending.stderr)
    .toMatchObject({ state: "review-required", obligationLevel: "required" });
}, testTimeout);
