/** where an item goes in a direction document: what a command asks for, and what that comes to in the document as it stands */
import { z } from "zod";
import { LAST, OUTCOMES } from "../store/concurrency/outcome-document.js";
import { EntryIdSchema } from "../store/identity.js";
import { namesDirection, readingCommand } from "./direction-name.js";
import { groupOf, type DirectionOrder, type ItemPlace } from "./direction-order.js";
import type { EntryVerdict, LeftVerdict } from "./left-entry.js";
import { failure } from "./refusals.js";
import type { InboxOutcome } from "./types.js";

/** the options that name a place: beside an item, or last under an outcome or under `none` */
export const PlaceOptionsSchema = z.strictObject({ before: z.string(), after: z.string(), under: z.string() }).partial();
/** the options given, each left out when it was not */
export type PlaceOptions = z.infer<typeof PlaceOptionsSchema>;
/** the place that a request names. it says nothing about where that is, which only the document at the write can. */
export type AskedPlace = { readonly kind: "beside"; readonly side: "before" | "after"; readonly id: string }
  | { readonly kind: "under"; readonly outcome: string } | { readonly kind: "last-list" };
/** the item to place: its sort, and its ID when the document holds it already */
export interface ItemToPlace { readonly role: "outcome" | "entry"; readonly id?: string }

/** take the options that name a place from a command's own
 * @param given - parsed options, which may hold others
 */
export function pickPlaceOptions({ before, after, under }: PlaceOptions): PlaceOptions {
  return Object.fromEntries(Object.entries({ before, after, under }).filter(([, value]) => value !== undefined));
}

/** read which place a request names, before any document is
 * @param list - the document's name
 * @param given - the options as the caller gave them
 * @returns the place, null when none is named, or `invalid-input` for two at once and for what cannot be an ID
 */
export function readPlace(list: string, given: PlaceOptions): InboxOutcome<AskedPlace | null> {
  const [named, ...others] = Object.entries(pickPlaceOptions(given));
  if (named === undefined) return { status: "ok", result: null };
  const [option, value] = named;
  if (others.length > 0) return failure("invalid-input", `The request names more than one place, with ${[named, ...others].map(([name]) => `--${name}`).join(" and ")}.`,
    "Name one place, then retry.");
  if (option === "under" && value === "none") return { status: "ok", result: { kind: "last-list" } };
  if (!EntryIdSchema.safeParse(value).success) return failure("invalid-input", `--${option} names ${JSON.stringify(value)}, which is not an item's ID.`,
    `Give an ID of eight hex digits as \`${readingCommand(list)}\` shows it${option === "under" ? ", or none for the last list" : ""}, then retry.`);
  return { status: "ok", result: option === "under" ? { kind: "under", outcome: value } : { kind: "beside", side: option === "before" ? "before" : "after", id: value } };
}

/** refuse a place in a list whose entries have no order that a command keeps
 * @param list - the list as the request names it
 * @param given - the options that name a place
 * @returns the refusal, or null when none was given or the list is a direction document
 */
export function refusePlace(list: string, given: PlaceOptions): LeftVerdict | null {
  const options = Object.keys(pickPlaceOptions(given)).map(name => `--${name}`);
  return options.length === 0 || namesDirection(list) ? null : failure("invalid-input", `${list} keeps no order for its entries, so none can be given a place in it.`,
    `Leave out ${options.join(" and ")}, then retry.`);
}

/** work out what a place comes to in an order as it stands, which each attempt asks again
 * @param asked - the place that the request names, or null for the end: of the last list for an entry, of the outcomes for one
 * @param item - the item that goes there
 * @param order - the document's order, with every earlier change of the same request made in it
 * @param list - the document's name
 * @returns the place, `place-gone` when the item it is named by is not there, or `invalid-input` for a place that this sort of
 *   item cannot take
 */
export function workOutPlace(asked: AskedPlace | null, item: ItemToPlace, order: DirectionOrder, list: string): EntryVerdict<ItemPlace> {
  if (item.role === "outcome" && asked !== null && asked.kind !== "beside") return refuseMisfit("An outcome stands under nothing.", "Place it with --before or --after another outcome");
  if (asked === null || asked.kind === "last-list") return placed(item.role === "outcome" ? OUTCOMES : LAST);
  const neighbor = asked.kind === "under" ? asked.outcome : asked.id, group = groupOf(order, neighbor);
  if (neighbor === item.id) return refuseMisfit(`${list}:${neighbor} cannot be its own place.`, "Name another item");
  if (group === undefined) return failure("place-gone", `${list}:${neighbor}, which names the place, is not in the document as it stands.`,
    `Read the order as it stands with \`${readingCommand(list)}\`, then retry with an item that is there.`);
  if (asked.kind === "beside") return placeBeside(asked, item, { group, others: (order.get(group) ?? []).filter(id => id !== item.id) }, list);
  return group === OUTCOMES ? placed(neighbor) : refuseMisfit(`${list}:${neighbor} is an entry, and nothing stands under an entry.`, "Name an outcome, or none for the last list");
}

/** work out the place beside an item that is there, which only an item of its own sort can take */
function placeBeside({ side, id: neighbor }: Extract<AskedPlace, { kind: "beside" }>, item: ItemToPlace, { group, others }: { group: string; others: readonly string[] }, list: string): EntryVerdict<ItemPlace> {
  const isOutcome = group === OUTCOMES;
  if (isOutcome && item.role === "entry") return refuseMisfit(`${list}:${neighbor} is an outcome, and an entry stands beside another entry.`, `Name an entry, or use --under ${neighbor} to put the entry last under that outcome`);
  if (!isOutcome && item.role === "outcome") return refuseMisfit(`${list}:${neighbor} is an entry, and an outcome stands beside another outcome.`, "Name an outcome");
  return placed(group, side === "before" ? neighbor : others[others.indexOf(neighbor) + 1] ?? null);
}

function placed(group: string, before: string | null = null): EntryVerdict<ItemPlace> { return { status: "ok", result: { group, before } }; }

function refuseMisfit(condition: string, instead: string): LeftVerdict { return failure("invalid-input", condition, `${instead}, then retry.`); }
