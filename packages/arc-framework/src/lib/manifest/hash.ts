/**
 * content hashing for manifest integrity tracking.
 *
 * used to compute pristine hashes during init and to detect file
 * modifications during status/update by comparing current vs stored hash.
 */

import { createHash } from "node:crypto";

/**
 * compute the SHA-256 hex digest of a string
 *
 * @param content - the content to hash
 * @returns lowercase hex-encoded SHA-256 digest
 */
export function hashContent(content: string): string {
  return createHash("sha256").update(content, "utf-8").digest("hex");
}
