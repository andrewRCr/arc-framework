/** the documents that no state token covers, and what the store says of them beside the token */
import { KIND_SHAPES, familyOf, type KindId } from "./catalog.js";
import type { Store } from "./contract.js";
import type { StateVersion } from "./identity.js";
import type { StoreResult } from "./refusal.js";
import { FAMILY_REGISTRY } from "./registry.js";

/** the one document of each family that stands outside the token */
export const DOCUMENT_KINDS: readonly KindId[] = (Object.keys(KIND_SHAPES) as KindId[])
  .filter(kind => FAMILY_REGISTRY[familyOf(kind)].outsideToken === true && KIND_SHAPES[kind].key === null);

/** the tip of a ref that holds a document, with the name of its owner, who is the project or one person */
export interface DocumentTip { readonly kind: KindId; readonly owner: string; readonly tip: string }
/** every document that the store holds, each person's among them, so that a listing asks for no identity. one that was never
 * stored has no tip */
export type DocumentTips = readonly DocumentTip[];

/** the state token with the documents it leaves out, all from one listing of the store's refs */
export interface VersionWithDocuments { readonly version: StateVersion; readonly documents: DocumentTips }

/** read the token with the documents beside it, or the token alone from a store that holds no such document */
export async function readVersionWithDocuments(store: Pick<Store, "version" | "versionWithDocuments">):
  Promise<StoreResult<{ readonly version: StateVersion; readonly documents?: DocumentTips }>> {
  if (store.versionWithDocuments) return store.versionWithDocuments();
  const version = await store.version();
  return version.status === "ok" ? { status: "ok", result: { version: version.result } } : version;
}
