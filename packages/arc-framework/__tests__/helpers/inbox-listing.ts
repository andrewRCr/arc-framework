/** the published shape of each inbox's listing: the project's holds what its view adds to every entry */
import { ProjectInboxResultSchema, type ProjectInboxResult } from "../../src/lib/inbox/project-inbox.js";
import { InboxResultSchema, type InboxResult } from "../../src/lib/inbox/types.js";

/**
 * check what `arc inbox <list> --json` printed against its schema
 * @param list - the list asked for, without a target
 * @param printed - the parsed JSON
 */
export function parseInboxListing(list: string, printed: unknown): InboxResult | ProjectInboxResult {
  return list === "project" ? ProjectInboxResultSchema.parse(printed) : InboxResultSchema.parse(printed);
}
