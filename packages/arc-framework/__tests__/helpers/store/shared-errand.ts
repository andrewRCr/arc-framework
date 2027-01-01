/** an Errand that two clones share, and the grants a newer build could store for it */
import { refSyncFixture, type RefSyncFixture } from "./ref-sync.js";
import { success } from "./suite-tools.js";
import { wholeGrant } from "../../fixtures/autonomy-grant.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordSchema } from "../../../src/lib/errand/identity-record.js";
import { createRefStore } from "../../../src/lib/store/create.js";
import { createKindRegistry, RecordReferenceSchema, recordReferences, type RecordReference, type Store, type WritePlacement }
  from "../../../src/lib/store/index.js";
import { writeAutonomyGrant } from "../../../src/lib/store/kinds/autonomy/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../../src/lib/store/kinds/registrations.js";

const provenance = { verb: "user", lifecycleAction: "save" };

/** a store whose build gives neither grant a parser, so that it can store what a newer build's would admit */
export const newerBuild = ({ ports }: RefSyncFixture["a"]): Store => createRefStore({ ...ports,
  registry: createKindRegistry(PRODUCTION_REGISTRATIONS.filter(({ kind }) => !kind.endsWith("/autonomy-grant"))) });
/** a grant in the form of a later format version, with a member this build does not know */
export const newerGrant = (passCeiling: number): string =>
  JSON.stringify({ ...JSON.parse(writeAutonomyGrant(wholeGrant({ passCeiling }))) as object, formatVersion: 2, namedStops: [] });

/** an Errand's description with one entry, which holds the text */
export const descriptionOf = (text: string): string => `## Description\n\n### **Tidy imports**\n\n- _Id:_ \`5e6f7a8b\`\n\n${text}\n`;
/** an open Errand's record with the intent given, and any other member as given */
export const errandRecord = (intent: string, changes: Record<string, unknown> = {}): string => serializeTransientIdentityRecord(TransientIdentityRecordSchema.parse({
  version: 3, kind: "errand", purpose: "errand", slug: "tidy-imports", claimId: "ab".repeat(16), createdAt: "2026-12-23T00:00:00Z",
  updatedAt: "2026-12-23T00:00:00Z", intent, branch: "chore/tidy-imports", owner: "andrew", origin: "description", originEntry: null, state: "open",
  savedHead: null, changeRequest: null, ...changes }));

/** store a record's content over whatever the store holds for it */
export async function put(store: Store, reference: RecordReference, content: string, placement?: WritePlacement): Promise<RecordReference> {
  const before = await store.read({ reference });
  return success(await store.write({ action: "put", reference, content, provenance, expected: before.status === "ok" ? before.result.version : null,
    ...(placement === undefined ? {} : { placement }) })).reference;
}

/** an Errand in the first of two clones, which `share` takes to the second */
export async function sharedErrand() {
  const h = await refSyncFixture("default");
  const primary = await put(h.a.store, RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: "tidy-imports" } }),
    errandRecord("Sort the imports."), { kind: "active" });
  const { owner } = primary, description = recordReferences["work-item/description"](owner), grant = recordReferences["work-item/autonomy-grant"](owner);
  await put(h.a.store, description, descriptionOf("Sort the imports."));
  return { h, owner, primary, description, grant, share: async () => { success(await h.a.store.push()); success(await h.b.store.pull()); } };
}
