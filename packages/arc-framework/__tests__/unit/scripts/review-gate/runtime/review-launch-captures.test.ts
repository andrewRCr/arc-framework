/** a review's launch asks for the inbound list of its own design unit, whatever list shares the unit's name */
import { expect, it } from "vitest";
import { recordReferences, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { requireRoutedLaunchCaptures } from "../../../../../src/scripts/review-gate/runtime/review-launch-captures.js";
import { directionText, seedDirection } from "../../../../helpers/direction-commands.js";
import { createInboxHarness, entry } from "../../../../helpers/inbox-harness.js";
import { makeMetaFixture } from "../../../../helpers/meta-fixture.js";
import { seed } from "../../../../helpers/store/suite-tools.js";

async function launch(name: string, inbound = "") {
  const h = createInboxHarness();
  await h.inbox("personal", entry("aaaaaaaa", "Mine"));
  await h.inbox("project", entry("bbbbbbbb", "Ours"));
  await seedDirection(h, directionText("a 1"));
  const { reference: { owner } } = await seed(h.fixture, recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })), makeMetaFixture(name, { owner: "test-user", state: "Active" }));
  if (owner.type !== "work-item") throw new Error("Expected a design unit");
  if (inbound !== "") await seed(h.fixture, recordReferences["work-item/inbound"](owner), `## Inbound\n\n${inbound}\n`);
  const input = { store: h.context.store, cwd: "/unused", reads: { identity: async () => "test-user" } }, basis = { kind: "singleton", owner };
  type Launch = Parameters<typeof requireRoutedLaunchCaptures>;
  return { uid: owner.uid ?? "", run: () => requireRoutedLaunchCaptures(input as unknown as Launch[0], basis as unknown as Launch[1]) };
}

it.each(["target", "personal", "project", "project-direction"])("passes a unit named %s that has nothing inbound", async name => {
  await expect((await launch(name)).run()).resolves.toBeUndefined();
});

it.each(["personal", "project", "project-direction"])("stops a unit named %s that has work inbound, and names its list by the UID", async name => {
  const { uid, run } = await launch(name, entry("cccccccc", "Not routed yet"));
  await expect(run()).rejects.toMatchObject({ message: expect.stringContaining(`The inbound list for ${name} has 1 pending entries: Not routed yet.`) as string, remedy: { text: expect.stringContaining(`arc inbox ${uid} --json`) as string } });
});
