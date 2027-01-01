/** an Errand that two clones share, and the log each of them holds for it */
import { refSyncFixture, type RefSyncFixture } from "./ref-sync.js";
import { success } from "./suite-tools.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordSchema } from "../../../src/lib/errand/identity-record.js";
import { RecordReferenceSchema, recordReferences, type Store, type StoreRecord } from "../../../src/lib/store/index.js";

/** who the writes below say they come from */
export const provenance = { verb: "user", lifecycleAction: "save" };

const errandRecord = serializeTransientIdentityRecord(TransientIdentityRecordSchema.parse({
  version: 3, kind: "errand", purpose: "errand", slug: "tidy-imports", claimId: "ab".repeat(16), createdAt: "2026-12-23T00:00:00Z",
  updatedAt: "2026-12-23T00:00:00Z", intent: "Sort the imports.", branch: "chore/tidy-imports", owner: "andrew", origin: "description",
  originEntry: null, state: "open", savedHead: null, changeRequest: null }));

/** an Errand without a log, held by both of two clones, with ways to read its log in either and to take each one's changes to the other */
export async function errandInTwoClones() {
  const h = await refSyncFixture("default");
  const { owner } = success(await h.a.store.write({ action: "put", expected: null, content: errandRecord, placement: { kind: "active" }, provenance,
    reference: RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: "tidy-imports" } }) })).reference;
  const log = recordReferences["work-item/autonomy-log"](owner);
  const held = async (store: Store): Promise<StoreRecord | null> => {
    const read = await store.read({ reference: log });
    if (read.status === "refused" && read.refusal.code === "not-found") return null;
    return success(read);
  };
  const share = async (from: RefSyncFixture["a"], to: RefSyncFixture["a"]): Promise<void> => {
    success(await from.store.push());
    expectNoNotice(success(await to.store.pull()).pulls.flatMap(({ notices }) => notices));
  };
  await share(h.a, h.b);
  return { h, log, held, sync: async (): Promise<void> => { await share(h.a, h.b); await share(h.b, h.a); } };
}

function expectNoNotice(notices: readonly unknown[]): void {
  if (notices.length > 0) throw new Error(`A pull left notices: ${JSON.stringify(notices)}`);
}
