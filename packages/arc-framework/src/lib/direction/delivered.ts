/** which entries of a direction document are delivered: every design unit that the entry names has shipped, beyond a doubt */
import type { DirectionDocument } from "../inbox/direction-name.js";
import { sameOwner, type OwnerIdentity } from "../store/identity.js";
import type { ParsedListEntry } from "../store/kinds/entry-list.js";
import type { LifecycleIndexOutcome } from "../store/lifecycle-index.js";
import type { StandingLifecycleSelection } from "../store/lifecycle-standing.js";
import type { Remedy } from "../store/refusal.js";
import { RemovalReasonSchema } from "../store/removal-record.js";
import { describeFlag, flagEntry } from "./flags.js";
import { hasShipped, matchNames, type UnsettledName } from "./names.js";
import type { RequestedChange } from "./own-change.js";

/** the project's design units as one listing gave them, which its reader has already made */
export interface UnitListing { readonly listing: LifecycleIndexOutcome; readonly standing: StandingLifecycleSelection }

/** why an entry that names work is held back: a unit it names has not shipped, one of its names fits no unit or cannot be
 * settled on one, or a unit whose own name is not known cannot be read */
export type HeldCode = "not-shipped" | "name-unsettled" | "units-unread";
/** what an entry's names say about its work, `no-work` for an outcome and for an entry that names none */
export type Delivery = { readonly kind: "no-work" } | { readonly kind: "delivered"; readonly names: readonly string[] }
  | { readonly kind: "held"; readonly code: HeldCode; readonly reason: string; readonly remedy?: Remedy };

/** the entries of one document that name work, in its order: those to take out with their names, and those held back with why */
export interface JudgedEntries {
  readonly delivered: readonly { readonly id: string; readonly title: string; readonly names: readonly string[] }[];
  readonly held: readonly ({ readonly id: string; readonly title: string } & Pick<Extract<Delivery, { kind: "held" }>, "code" | "reason" | "remedy">)[];
}

/** decide which entries leave because their work is delivered, as the change that `changeDirection` makes
 * @param items - the document's items
 * @param judge - what `judgeDelivery` gave for the project's units
 */
export function decideDelivered(items: readonly ParsedListEntry[], judge: (item: ParsedListEntry) => Delivery): { result: JudgedEntries; change: RequestedChange | null } {
  const judged = items.flatMap(item => item.id === undefined ? [] : [{ id: item.id, title: item.title, delivery: judge(item) }]);
  const delivered = judged.flatMap(({ delivery, ...entry }) => delivery.kind === "delivered" ? [{ ...entry, names: delivery.names }] : []);
  const held = judged.flatMap(({ delivery, ...entry }) => delivery.kind !== "held" ? [] : [{ ...entry, code: delivery.code, reason: delivery.reason, ...delivery.remedy === undefined ? {} : { remedy: delivery.remedy } }]);
  return { result: { delivered, held }, change: delivered.length === 0 ? null : { kind: "remove", entries: delivered.map(({ id, names }) => ({ id, reason: shippedReason(names) })) } };
}

/** judge the entries of a document by the project's units. every name must fit a unit that has shipped, and while a unit of
 * unknown name cannot be read no name is certain, because an older unit of the same name can have shipped.
 * @param units - the listing, which is read no further
 * @param document - which document the entries are in, for the command that looks an unsettled name up there
 * @param landed - when judging for a landing, consider only entries that name this unit
 */
export function judgeDelivery(units: UnitListing, document: DirectionDocument, landed?: OwnerIdentity): (item: ParsedListEntry) => Delivery {
  const match = matchNames(units.standing), isUnread = findUnread(units).length > 0;
  return item => {
    const names = [...new Set(item.work ?? [])], unsettled = new Map<string, UnsettledName>(), open: string[] = [];
    if (names.length === 0) return { kind: "no-work" };
    const matched = names.map(name => ({ name, unit: match(name) }));
    if (landed !== undefined && !matched.some(({ unit }) => typeof unit !== "string" && sameOwner(unit.reference.owner, landed))) return { kind: "no-work" };
    for (const { name, unit } of matched) {
      if (typeof unit === "string") unsettled.set(name, unit);
      else if (!hasShipped(unit)) open.push(`\`${name}\` has not shipped.`);
    }
    if (unsettled.size > 0) return heldByNames(item, { unsettled, open, document });
    if (open.length > 0) return { kind: "held", code: "not-shipped", reason: open.join(" ") };
    return isUnread ? { kind: "held", code: "units-unread", reason: "All of its work reads as shipped, but a design unit whose record cannot be read may have one of its names." } : { kind: "delivered", names };
  };
}

function heldByNames(item: ParsedListEntry, { unsettled, open, document }: { readonly unsettled: ReadonlyMap<string, UnsettledName>; readonly open: readonly string[]; readonly document: DirectionDocument }): Delivery {
  const flags = flagEntry(item, { unsettled, shipped: false, document }).filter(({ about }) => about.kind === "name"), [first, ...others] = flags;
  return { kind: "held", code: "name-unsettled", reason: [...flags.map(describeFlag), ...open].join(" "),
    remedy: { text: flags.map(({ remedy }) => remedy.text).join(" "), ...first?.remedy.argv === undefined || others.length > 0 ? {} : { argv: first.remedy.argv } } };
}

/** say what a listing could not read of units whose names it cannot give, each with its repair; empty when every name can be trusted */
export function findUnread({ listing, standing }: UnitListing): string[] {
  if (listing.status !== "complete") return [];
  const named = new Set([...standing.failClosedNames].map(name => `work-item/meta:${name}`));
  const unnamed = listing.diagnostics.filter(({ key }) => !named.has(key)).map(({ condition, remedy }) => `${/[.!?]\s*$/u.test(condition) ? condition : `${condition}.`} ${remedy.text}`);
  return listing.missed && listing.diagnostics.length === 0
    ? ["The listing of design units is incomplete, and it does not say what is missing. Run the command again. If that does not help, run git fsck in the repository that holds ARC's state."] : unnamed;
}

/** give the reason that a delivered entry's removal is recorded with: the names, as many as one reason holds, and how many more
 * there are */
export function shippedReason(names: readonly string[]): string {
  const say = (count: number): string => `Shipped: ${names.slice(0, count).join(", ")}${count === names.length ? "" : ` and ${String(names.length - count)} more`}`;
  let count = names.length;
  while (count > 0 && !RemovalReasonSchema.safeParse(say(count)).success) count -= 1;
  return count > 0 ? say(count) : `Shipped: ${names.length} design ${names.length === 1 ? "unit" : "units"}`;
}
