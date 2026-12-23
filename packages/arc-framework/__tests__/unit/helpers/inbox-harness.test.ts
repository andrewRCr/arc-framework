/** the in-memory inbox harness merges the queue as the shipped store does */
import { expect, it } from "vitest";
import { createInboxHarness, entry } from "../../helpers/inbox-harness.js";
import { success, testProvenance } from "../../helpers/store/suite-tools.js";
import { listErrandQueue, setErrandQueue } from "../../../src/lib/inbox/queue.js";
import { ConflictRecordSchema } from "../../../src/lib/store/conflict.js";

it("keeps two sessions' different ranks for one queue member as a conflict about that member", async () => {
  const h = createInboxHarness();
  await h.inbox("personal", [entry("11111111", "One"), entry("22222222", "Two")].join("\n\n"));
  expect(await setErrandQueue({ schemaVersion: 1, expectedVersion: null,
    members: ["11111111", "22222222"].map(id => ({ inbox: "personal", id })) }, h.context)).toMatchObject({ state: "set" });
  const listed = await listErrandQueue(h.context);
  if (listed.state === "refused") throw new Error(listed.reason);
  const reference = h.fixture.reference("personal/errand-queue");
  const queue = success(await h.context.store.read({ reference }));
  const rank = listed.members[1]?.rank ?? "";
  for (const suffix of ["1", "2"]) success(await h.context.store.write({ action: "put", reference, expected: queue.version,
    content: queue.content.replace(`\`${rank}\``, `\`${rank}${suffix}\``), provenance: testProvenance }));

  const { conflicts, content } = success(await h.context.store.read({ reference }));
  expect(content).toContain(`\`${rank}1\``);
  expect(conflicts).toHaveLength(1);
  const [saved] = await Promise.all(conflicts.map(conflict => h.context.store.read({ reference: conflict })));
  if (saved === undefined) throw new Error("Expected the member's conflict record");
  expect(ConflictRecordSchema.parse(JSON.parse(success(saved).content))).toMatchObject({
    location: { kind: "entry", id: "22222222" }, baseSection: "Queue", current: { section: "Queue" }, incoming: { section: "Queue" } });
});
