/** lossless service refusals composed from store evidence */
import type { StoreRefusal } from "../store/refusal.js";
import type { InboxRefusal } from "./types.js";
/** preserve a backend's refusal as the provenance of a service refusal
 * @param refusal - store refusal
 * @returns lossless condition and remedy with original evidence
 */
export function withProvenance(refusal: StoreRefusal): InboxRefusal { return { ...refusal, provenance: refusal }; }
/** construct a named service refusal
 * @param code - stable failure class
 * @param condition - evidence stopping the operation
 * @param remedy - repair or valid continuation
 * @param provenance - underlying completeness or refusal evidence
 * @returns a refused outcome
 */
export function failure(code: string, condition: string, remedy: string, provenance?: InboxRefusal["provenance"]): { status: "refused"; refusal: InboxRefusal } {
  return { status: "refused", refusal: { code, condition, remedy: { text: remedy }, ...(provenance === undefined ? {} : { provenance }) } };
}
