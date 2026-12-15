/** An offer distinguishes missing entries and same-entry conflicts while leaving ranks untouched. */
import { expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { success } from "../../../helpers/store/suite-tools.js";
import { setErrandQueue } from "../../../../src/lib/inbox/queue.js";
import { resolveQueueExecutionOffer } from "../../../../src/lib/inbox/offer.js";
import { MALFORMED_ENTRY_REMEDY } from "../../../../src/lib/store/kinds/entry-list.js";
import { testProvenance } from "../../../helpers/store/suite-tools.js";

it("takes the first acceptable member, reporting left-out and skipped members without writing", async () => {
  const h = createInboxHarness();
  const saved = await h.inbox("personal", [entry("22222222", "Two"), entry("33333333", "Three")].join("\n\n"));
  expect((await setErrandQueue({ schemaVersion: 1, members: ["11111111", "22222222", "33333333"].map((id) => ({ inbox: "personal", id })), expectedVersion: null }, h.context)).state).toBe("set");
  for (const title of ["Two current", "Two incoming"]) success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version, content: saved.content.replace("Two", title), provenance: { verb: "edit", lifecycleAction: "edit" } }));
  const before = success(await h.context.store.version());
  expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ status: "ok", result: { nextOffer: { key: "personal:33333333" }, leftOut: [{ id: "11111111", remedy: { text: expect.stringContaining("arc errand queue set") } }], skipped: [{ id: "22222222", remedy: { text: expect.stringContaining("arc errand queue set") } }] } });
  expect(success(await h.context.store.version())).toBe(before);
});

it("leaves a member out naming another entry's defect, and the repair for it, when that entry blocks the move", async () => {
  const h = createInboxHarness();
  const saved = await h.inbox("personal", entry("11111111", "One"));
  expect((await setErrandQueue({ schemaVersion: 1, members: [{ inbox: "personal", id: "11111111" }], expectedVersion: null }, h.context)).state).toBe("set");
  success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version, provenance: testProvenance,
    content: `${saved.content}\n### **Broken**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`22222222\`\n- _Hold:_ \`maybe\`\n\nProse\n` }));
  expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ status: "ok", result: { nextOffer: null,
    leftOut: [{ id: "11111111", reason: expect.stringContaining("Entry 22222222 (Work Unit): Invalid Hold entry value: maybe"),
      remedy: { text: MALFORMED_ENTRY_REMEDY } }] } });
});
