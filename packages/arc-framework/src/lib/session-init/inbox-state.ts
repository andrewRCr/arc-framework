/**
 * inbox-state probe — a session-init signal that counts the routable entries in
 * a developer's `USER-INBOX` and derives whether housekeeping is due.
 *
 * count readable entries across the inbox's Errand and Work Unit sections so
 * session-init can determine whether housekeeping is due. store-backed inboxes
 * exclude queued entries from that count. checkout files use execute-bound
 * marks in place of queue membership and also exclude held entries.
 *
 * the caller (the session-init probe) owns identity-gating and the file read;
 * this module carries no file or identity coupling of its own.
 *
 * @module
 */

import { z } from "zod";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import { SessionActionsSchema } from "./actions.js";

import { hasExecuteBoundDisposition } from "../user-sync/inbox-writer.js";
import { describeMalformedEntry, readEntryList } from "../store/kinds/entry-list.js";
import { parsePersonalInboxEntries } from "../store/kinds/personal-inbox.js";
import type { EntryParse } from "../user-sync/schema.js";
import { managedFlagIsTrue } from "./managed-field.js";

const InboxSurvivorSchema = z.strictObject({ id: z.string().regex(/^[0-9a-f]{8}$/u), title: z.string(), home: RoutingListSchema });
/** a surviving inbox edit and the home to inspect before carrying it */
export type InboxSurvivor = z.infer<typeof InboxSurvivorSchema>;

/** runtime authority for the inbox-state advisory result */
export const InboxStateResultSchema = z
  .object({
    routableCount: z.number().int().nonnegative().describe(
      "Counts readable personal inbox entries awaiting routing. Checkout files also exclude held entries.",
    ),
    executeBoundCount: z.number().int().nonnegative().describe(
      "Counts queued personal inbox entries identified by disposition or queue membership, excluded from routableCount.",
    ),
    housekeepNeeded: z.boolean(),
    survivors: z.array(InboxSurvivorSchema).optional(),
    actions: SessionActionsSchema.optional(),
  })
  .strict()
  .refine((value) => value.housekeepNeeded === (value.routableCount > 0), {
    message: "housekeepNeeded must reflect whether routableCount is positive",
    path: ["housekeepNeeded"],
  });

/** count and derived housekeeping signal for routable inbox entries */
export type InboxStateResult = z.infer<typeof InboxStateResultSchema>;

export interface RunInboxStateOptions {
  /** the `USER-INBOX` file's full text */
  content: string;
  /** presence selects store counts using queue membership */
  queuedEntryIds?: ReadonlySet<string>;
  /** presence keeps derived survivor evidence visible, including an empty inventory */
  survivors?: readonly InboxSurvivor[];
}

/** whether one inferred parse outcome is a routable entry in a checkout file */
function isRoutableEntry(parse: EntryParse): boolean {
  return parse.ok
    && !managedFlagIsTrue(parse.entry.raw, "Hold")
    && !hasExecuteBoundDisposition(parse.entry.raw);
}

/**
 * count routable `USER-INBOX` entries and derive the housekeep-needed flag
 *
 * @param options - the inbox file content
 * @returns the routable-entry count and the housekeep-needed flag
 */
export function runInboxState(options: RunInboxStateOptions): InboxStateResult {
  if (options.queuedEntryIds !== undefined) return queuedInboxState(options.content, options.queuedEntryIds, options.survivors);
  const entries = parsePersonalInboxEntries(options.content);
  const routableCount = entries.filter(isRoutableEntry).length;
  const executeBoundCount = entries.filter(
    (parse) => parse.ok && hasExecuteBoundDisposition(parse.entry.raw),
  ).length;
  return { routableCount, executeBoundCount, housekeepNeeded: routableCount > 0,
    ...(routableCount > 0 ? { actions: [{ text: "arc-session --housekeep" }] } : {}),
  };
}

function queuedInboxState(content: string, queuedIds: ReadonlySet<string>, survivors?: readonly InboxSurvivor[]): InboxStateResult {
  const parsed = readEntryList(content, "personal/inbox");
  if (!parsed.success) throw new Error(parsed.error);
  const queued = (entry: (typeof parsed.data.entries)[number]): boolean => entry.fields.Id !== undefined && queuedIds.has(entry.fields.Id);
  const routableCount = parsed.data.entries.filter(entry => !queued(entry)).length;
  const executeBoundCount = parsed.data.entries.filter(queued).length;
  const actions = [...(routableCount > 0 ? [{ text: "arc-session --housekeep" }] : []),
    ...parsed.data.malformed.map(entry => ({ text: `Repair the personal inbox: ${describeMalformedEntry(entry)}: ${entry.reason}` })),
    ...((survivors?.length ?? 0) > 0 || parsed.data.malformed.length > 0 ? [{ text: "arc inbox personal" }] : [])];
  return { routableCount, executeBoundCount, housekeepNeeded: routableCount > 0,
    ...(survivors === undefined ? {} : { survivors: [...survivors] }), ...(actions.length > 0 ? { actions } : {}) };
}
