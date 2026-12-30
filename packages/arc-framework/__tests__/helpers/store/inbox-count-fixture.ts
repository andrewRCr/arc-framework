/** the live inbox workload shared by the small and large count fixtures */
import { createDefaultRefStorePorts, createRefStore, OwnerIdentitySchema, recordReferences } from "../../../src/lib/store/index.js";
import type { RecordReference } from "../../../src/lib/store/identity.js";
import { writeRoutingReceipt } from "../../../src/lib/store/kinds/routing-receipt.js";
import { entry } from "../inbox-harness.js";
import { seedQueue } from "../inbox-queue.js";
import { timingId, type ProjectionTimingCounts } from "./ref-projection-timing.js";
import { success, testProvenance } from "./suite-tools.js";

export const inboxCountSizes: ProjectionTimingCounts = {
  // both manifests have an archive directory and both registries a record of each kind of ending, even though the larger
  // store has many more finished units of every kind
  backlog: 2, active: 1, baselineArchived: 1, archived: 1500, quarters: 8, archiveExtra: 0,
  lifecycle: { renamedBacklog: 0, small: { abandoned: 1, decomposed: 1 }, large: { abandoned: 40, decomposed: 25 } },
};

export const namedUnit = "timing-active-0000";
export const waitingId = "11111111";
export const readyId = "22222222";
export const moveId = "33333333";
/** an entry that has left the personal inbox for a design unit that finished since */
export const goneId = "55555555";
export const finishedUnitUid = timingId("owner", "archive-0000");

const person = OwnerIdentitySchema.parse({ type: "person", name: "andrew" });
const project = OwnerIdentitySchema.parse({ type: "project", name: "project" });
const oldReceipts = [
  recordReferences["personal/routing-receipt"](person, "old-move"),
  recordReferences["project-inbox/routing-receipt"](project, "old-move"),
];

function storeAt(root: string): ReturnType<typeof createRefStore> {
  return createRefStore(createDefaultRefStorePorts({ checkoutRoot: root, backingRepository: async () => null }));
}

/** an identical wait, queue order, move candidate and old receipt in each store */
export async function seedInboxCountWorkload(root: string): Promise<void> {
  const store = storeAt(root);
  const put = (reference: RecordReference, content: string) => ({ action: "put" as const, reference, content, expected: null });
  const waiting = entry(waitingId, "Wait for open work").replace("\n\n", `\n- _Waits on:_ \`${namedUnit}\`\n\n`);
  const move = entry(moveId, "Move this entry").replace("\n\n", `\n- _WU_Target:_ \`${namedUnit}\`\n\n`);
  const receipt = writeRoutingReceipt({ entryId: "44444444", source: { list: "personal", section: "Work Unit" },
    destination: { list: "project", section: "Inbox" }, time: "2020-01-01T12:00:00.000Z" });
  success(await store.batch({ provenance: testProvenance, writes: [
    put(recordReferences["personal/inbox"](person), `## Work Unit\n\n${move}\n`),
    put(recordReferences["project-inbox/inbox"](project), `## Inbox\n\n${waiting}\n\n${entry(readyId, "Ready to start")}\n`),
    ...oldReceipts.map(reference => put(reference, receipt)),
    put(recordReferences["personal/routing-receipt"](person, "gone-move"), writeRoutingReceipt({ entryId: goneId,
      source: { list: "personal", identity: person.name, section: "Work Unit" }, destination: { list: finishedUnitUid, section: "Inbound" }, time: new Date().toISOString() })),
  ] }));
  await seedQueue({ store, identity: person.name, now: () => new Date() }, [waitingId, readyId].map(id => ({ inbox: "project", id })));
}

/** read back the two old receipts outside the measured invocation */
export async function inboxCountReceiptStates(root: string): Promise<string[]> {
  const store = storeAt(root);
  return Promise.all(oldReceipts.map(async reference => {
    const read = await store.read({ reference });
    return read.status === "ok" ? read.status : read.refusal.code;
  }));
}
