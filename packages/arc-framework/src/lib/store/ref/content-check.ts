/** Cache the backend's byte-level checks separately from registered kind parsers. */
import { contentParseChannel, type ContentCheck, type ContentParseEvent } from "../diagnostics.js";
import type { BatchObject } from "./batch-read.js";
import { freezeValueLike } from "./freeze-value.js";

/** Read one independent check of an acquired blob, preserving even an undefined answer. */
export function parseContentCheck<T>(blob: BatchObject | undefined, check: ContentCheck,
  memo: Map<string, { value: T }> | undefined, parse: () => T): T {
  if (blob?.type !== "blob") return parse();
  const prior = memo?.get(blob.oid);
  if (prior) return prior.value;
  let kept = false;
  try {
    const value = parse();
    if (memo && freezeValueLike(value)) {
      memo.set(blob.oid, { value });
      kept = true;
    }
    return value;
  } finally {
    if (contentParseChannel.hasSubscribers) {
      contentParseChannel.publish({ blobId: blob.oid, check, kept, session: blob.readSessionId ?? null } satisfies ContentParseEvent);
    }
  }
}
