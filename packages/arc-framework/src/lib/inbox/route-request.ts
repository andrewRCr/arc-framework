/** the request of a set of moves, and what became of each entry it names */
import { z } from "zod";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import { EntryOptionsSchema, pickEntryOptions } from "./entry-options.js";
import { readEntryRequest } from "./entry-request.js";
import { LeftEntryResultSchema, NamedEntrySchema } from "./entry-set-result.js";
import type { MoveRequest } from "./route-place.js";
import { InboxRowSchema, InboxWarningSchema, type InboxOutcome } from "./types.js";

const version = InboxRowSchema.shape.version, list = z.string().min(1);
/** the moves of several entries, each named once. every one names an entry that is listed, so a request adds none. */
export const RouteRequestSchema = z.strictObject({ schemaVersion: z.literal(1), entries: z.array(EntryOptionsSchema.extend({
  id: InboxRowSchema.shape.id, from: list, expectedVersion: version, to: list, section: z.string().min(1).optional(), homeVersion: version.optional() })).min(1) });

/** an entry at its destination, where `entryId` is its ID and `version` what it stands at there */
const MovedEntrySchema = NamedEntrySchema.extend({ outcome: z.enum(["routed", "already-home"]), entryId: InboxRowSchema.shape.id, version,
  destination: RoutingListSchema, carried: z.enum(["replaced", "cited"]).optional() });
/** each entry's outcome in the order the request names them */
export const RouteSetResultSchema = z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("route"), state: z.literal("settled"),
  entries: z.array(z.discriminatedUnion("outcome", [MovedEntrySchema, LeftEntryResultSchema])), warnings: z.array(InboxWarningSchema).optional() });

/** read a set of moves from its JSON
 * @param content - the request's text
 * @returns the moves, or the refusal of a request that is not in the registered shape
 */
export function readMoveRequests(content: string): InboxOutcome<MoveRequest[]> {
  const request = readEntryRequest(content, RouteRequestSchema,
    "schemaVersion: 1 and an entries array, each entry with id, from and expectedVersion as `arc inbox <list> --json` lists them, to, section where the destination has several, homeVersion where a late edit replaces the copy there, and any of kind, area, waitsOn, shapes, opening and decided");
  return request.status === "refused" ? request : { status: "ok", result: request.result.entries.map(({ id, from, expectedVersion, to, section, homeVersion, ...rest }) => ({
    list: from, id, expectedVersion, to, options: pickEntryOptions(rest), ...(section === undefined ? {} : { section }), ...(homeVersion === undefined ? {} : { homeVersion }) })) };
}
