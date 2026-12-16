/** exact legacy or store origin passed through Errand transition schemas */
import { CanonicalDigestSchema, type CanonicalDigest } from "../kernel/index.js";
/** store origins use qualified IDs with a null digest; partial starts additionally bind the observed version */
export interface ErrandInboxOrigin { title: string; sourceDigest: CanonicalDigest | null; executeBound: boolean; version?: string }
/** re-feed a persisted origin without changing either its ID/title or nullable digest
 * @param entry - persisted origin operand, null for description-origin Errands
 * @param digest - persisted legacy source digest or null for a qualified ID
 * @returns runtime adoption operand preserving the original pair
 */
export function restoreErrandInboxOrigin(entry: string | null, digest: string | null): ErrandInboxOrigin | null {
  return entry === null ? null : { title: entry, sourceDigest: digest === null ? null : CanonicalDigestSchema.parse(digest), executeBound: false };
}
