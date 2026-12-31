/** the promises of a merge of two changed copies of a direction document, each checked from the documents alone. a check says
 * what can be seen from outside, and works out no result of its own. */
import { outcomeBlocks } from "../../../../src/lib/store/concurrency/entries.js";
import type { TextConflictRecord } from "../../../../src/lib/store/conflict.js";
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { CONFIRMATION_CHECKS } from "./confirmation-checks.js";
import { ABOVE, LAST, OUTCOMES, type ReadDocument } from "./reading.js";

/** what went into a merge and what came out */
export interface CheckedMerge {
  /** whether the base is the version both copies were changed from. no other shows which copy moved an item. */
  readonly rightBase: boolean;
  readonly base: ReadDocument;
  readonly current: ReadDocument;
  readonly incoming: ReadDocument;
  readonly result: ReadDocument;
  readonly conflicts: readonly TextConflictRecord[];
}
/** what a check found: each way in which the promise is broken, or undefined when the merge did not put it to the test */
export type Finding = readonly string[] | undefined;
/** one promise, checked */
export type Check = (merge: CheckedMerge) => Finding;

function found(atStake: boolean, faults: readonly string[]): Finding { return atStake || faults.length > 0 ? faults : undefined; }

function nothingLost({ base, current, incoming, result }: CheckedMerge): Finding {
  const seen = new Set<string>(), faults: string[] = [];
  for (const { id } of result.items) {
    if (seen.has(id)) faults.push(`${id} stands there twice`);
    else if (!current.byId.has(id) && !incoming.byId.has(id)) faults.push(`${id} is there and neither copy holds it`);
    seen.add(id);
  }
  for (const id of new Set([...current.byId.keys(), ...incoming.byId.keys()])) {
    if (seen.has(id)) continue;
    if (!base.byId.has(id)) faults.push(`${id} is gone, and the base lacks it`);
    else if (current.byId.has(id) && incoming.byId.has(id)) faults.push(`${id} is gone, and both copies hold it`);
  }
  return found(current.items.length + incoming.items.length > 0, faults);
}

/** the items of the base that one copy removed, with the text the other copy has for each */
function removedOnce({ base, current, incoming }: CheckedMerge): { id: string; list: string; edited: boolean }[] {
  return base.items.flatMap(({ id, text }) => {
    const held = [current.byId.get(id), incoming.byId.get(id)].filter(item => item !== undefined), [holder] = held;
    return held.length === 1 && holder !== undefined ? [{ id, list: holder.list, edited: holder.text !== text }] : [];
  });
}

function removalHolds(merge: CheckedMerge): Finding {
  const { result } = merge, unedited = removedOnce(merge).filter(({ edited }) => !edited);
  return found(unedited.length > 0, unedited.filter(({ id, list }) => result.byId.has(id) && (list !== OUTCOMES || !result.lists.has(id)))
    .map(({ id, list }) => `${id} came back, though nobody edited it${list === OUTCOMES ? " and no entry stands under it" : ""}`));
}

function editSurvives(merge: CheckedMerge): Finding {
  const edited = removedOnce(merge).filter(item => item.edited);
  return found(edited.length > 0, edited.filter(({ id }) => !merge.result.byId.has(id)).map(({ id }) => `${id} is gone, though one copy edited it`));
}

/** the items whose text the two copies changed differently, which are the ones in conflict */
function clashing({ base, current, incoming }: CheckedMerge): string[] {
  return current.items.filter(({ id, text }) => {
    const other = incoming.byId.get(id)?.text, before = base.byId.get(id)?.text;
    return other !== undefined && text !== other && text !== before && other !== before;
  }).map(({ id }) => id);
}

function textAsWritten(merge: CheckedMerge): Finding {
  const { base, current, incoming, result } = merge, faults: string[] = [];
  let changed = false;
  for (const { id, text } of result.items) {
    const ours = current.byId.get(id)?.text, theirs = incoming.byId.get(id)?.text, before = base.byId.get(id)?.text;
    changed ||= ours !== before || theirs !== before;
    const expected = ours === undefined || (theirs !== undefined && ours === before) ? theirs : ours;
    if (expected !== undefined && text !== expected) faults.push(`${id} does not read as the copy that changed it wrote it`);
  }
  return found(changed, faults);
}

function clashKeepsBoth(merge: CheckedMerge): Finding {
  const expected = clashing(merge), records = merge.conflicts.filter(({ location }) => location.kind === "entry"), faults: string[] = [];
  const named = records.map(({ location }) => location.kind === "entry" ? location.id : "");
  for (const id of expected) {
    const own = records.filter((_, index) => named[index] === id), [record] = own;
    if (own.length !== 1 || record === undefined) faults.push(`${id} was changed in both copies and has ${own.length} conflicts`);
    else if (record.current.content !== merge.current.byId.get(id)?.text || record.incoming.content !== merge.incoming.byId.get(id)?.text) faults.push(`the conflict in ${id} does not hold both versions`);
  }
  faults.push(...named.filter(id => !expected.includes(id)).map(id => `${id} is in conflict, though its copies do not clash`));
  return found(expected.length > 0, faults);
}

/** the list an entry belongs in by where each document has it, undefined for a document that lacks it */
function rightList(before: string | undefined, ours: string | undefined, theirs: string | undefined): string | undefined {
  if (ours === undefined || theirs === undefined || ours === theirs) return ours ?? theirs;
  if (ours === before) return theirs;
  if (theirs === before) return ours;
  const served = [ours, theirs].filter(list => list !== ABOVE && list !== LAST).sort();
  return served[0] ?? ABOVE;
}

function underRightOutcome({ base, current, incoming, result }: CheckedMerge): Finding {
  const faults: string[] = [];
  let moved = false;
  for (const { id, list } of result.items) {
    const before = base.byId.get(id)?.list, ours = current.byId.get(id)?.list, theirs = incoming.byId.get(id)?.list;
    moved ||= before !== undefined && ((ours !== undefined && ours !== before) || (theirs !== undefined && theirs !== before));
    const right = rightList(before, ours, theirs);
    if (right !== undefined && list !== right) faults.push(`${id} stands under ${list} and belongs under ${right}`);
  }
  return found(moved, faults);
}

/** one list of the result beside the same list in each document, all of them without the items that the result has elsewhere */
interface ListMerge {
  readonly name: string;
  readonly base: readonly string[];
  readonly current: readonly string[];
  readonly incoming: readonly string[];
  readonly result: readonly string[];
  /** the items that both copies hold in this list, in each copy's order */
  readonly sharedCurrent: readonly string[];
  readonly sharedIncoming: readonly string[];
  /** the items that both copies hold in this list and the base lacks everywhere. one that the base has in another list is
   * left out here, since the design does not say whether such an item has a place in the base's order. */
  readonly newInBoth: readonly string[];
}

function sameOrder(left: readonly string[], right: readonly string[]): boolean { return left.length === right.length && left.every((id, index) => id === right[index]); }

function only(order: readonly string[], held: readonly string[]): string[] { return order.filter(id => held.includes(id)); }

function without(order: readonly string[], held: readonly string[]): string[] { return order.filter(id => !held.includes(id)); }

function listMerges({ base, current, incoming, result }: CheckedMerge): ListMerge[] {
  return [...result.lists].map(([name, order]) => {
    const [before, ours, theirs] = [base, current, incoming].map(document => only(document.lists.get(name) ?? [], order)) as [string[], string[], string[]];
    const shared = only(ours, theirs);
    return { name, base: before, current: ours, incoming: theirs, result: order, sharedCurrent: shared, sharedIncoming: only(theirs, ours), newInBoth: shared.filter(id => !base.byId.has(id)) };
  });
}

/** run a check over each list of a merge */
function eachList(merge: CheckedMerge, check: (list: ListMerge) => Finding): Finding {
  const findings = listMerges(merge).flatMap(list => {
    const finding = check(list);
    return finding === undefined ? [] : [finding.map(fault => `in ${list.name}, ${fault}`)];
  });
  return found(findings.length > 0, findings.flat());
}

function shown(order: readonly string[]): string { return `[${order.join(" ")}]`; }

function nearestAbove(order: readonly string[], id: string, among: readonly string[]): string | undefined {
  return order.slice(0, order.indexOf(id)).reverse().find(each => among.includes(each));
}

/** the stretches of an order between the items that divide it */
function stretches(order: readonly string[], dividers: readonly string[]): string[][] {
  const parts: string[][] = [[]];
  for (const id of order) {
    if (dividers.includes(id)) parts.push([]);
    else parts.at(-1)?.push(id);
  }
  return parts;
}

function agreedOrder({ sharedCurrent: shared, sharedIncoming, current, incoming, result }: ListMerge): Finding {
  if (!sameOrder(shared, sharedIncoming) || result.length < 2) return undefined;
  const faults = sameOrder(only(result, shared), shared) ? [] : [`both copies have ${shown(shared)} in that order, and the result has ${shown(only(result, shared))}`];
  for (const copy of [current, incoming]) for (const id of without(copy, shared)) {
    const under = nearestAbove(copy, id, shared), now = nearestAbove(result, id, shared);
    if (under !== now) faults.push(`${id} stood below ${under ?? "none"} of the items both copies hold, and stands below ${now ?? "none"}`);
  }
  for (const gap of stretches(result, shared)) {
    const smallest = [...gap].sort()[0] ?? "", first = gap[0] ?? "";
    if (current.includes(smallest) !== current.includes(first)) faults.push(`of ${shown(gap)}, the items from the copy with the smallest ID do not come first`);
  }
  return faults;
}

function oneCopysMoves({ base, sharedCurrent, sharedIncoming, current, incoming, result }: ListMerge): Finding {
  const shared = only(base, sharedCurrent), currentStayed = sameOrder(sharedCurrent, shared), incomingStayed = sameOrder(sharedIncoming, shared);
  if (shared.length !== sharedCurrent.length || currentStayed === incomingStayed) return undefined;
  const mover = currentStayed ? incoming : current, kept = only(result, mover);
  return sameOrder(kept, mover) ? [] : [`only one copy moved anything, to ${shown(mover)}, and the result has ${shown(kept)}`];
}

/** the items of the base that stand on the same side of every item both copies hold, in each document that has the two */
function unmovedItems({ base, sharedCurrent, sharedIncoming }: ListMerge): string[] {
  return only(base, sharedCurrent).filter(id => {
    const before = base.indexOf(id), ours = sharedCurrent.indexOf(id), theirs = sharedIncoming.indexOf(id);
    return sharedCurrent.every((other, index) => {
      const above = index < ours, was = base.indexOf(other);
      return other === id || (above === sharedIncoming.indexOf(other) < theirs && (was < 0 || above === was < before));
    });
  });
}

function bothCopiesMoves(list: ListMerge): Finding {
  const shared = only(list.base, list.sharedCurrent), unmoved = unmovedItems(list);
  if (shared.length !== list.sharedCurrent.length || unmoved.length === 0) return undefined;
  const parts = [shared, list.sharedCurrent, list.sharedIncoming, list.current, list.incoming, list.result].map(order => stretches(order, unmoved));
  const stretch = (which: number, index: number): string[] => parts[which]?.[index] ?? [];
  const moves = stretches(shared, unmoved).map((before, index) => ({ index, current: !sameOrder(before, stretch(1, index)), incoming: !sameOrder(before, stretch(2, index)) }));
  const alone = moves.filter(moved => moved.current !== moved.incoming);
  if (!alone.some(moved => moved.current) || !alone.some(moved => moved.incoming)) return undefined;
  return alone.flatMap(({ index, current }) => {
    const mover = stretch(current ? 3 : 4, index), kept = only(stretch(5, index), mover);
    return sameOrder(kept, mover) ? [] : [`one copy alone moved items between two that neither moved, to ${shown(mover)}, and the result has ${shown(kept)} there`];
  });
}

/** the items of the base that one copy removed and that nobody moved or moved anything past: in each copy, the base's items above
 * its place are those that stand above it in the base */
function removedInPlace({ base, current, incoming }: ListMerge): string[] {
  return base.filter((id, at) => current.includes(id) !== incoming.includes(id) && [current, incoming].every(copy => {
    const own = only(copy, base), above = only(base.slice(0, at), own), there = own.slice(0, above.length);
    return above.every(other => there.includes(other)) && (!own.includes(id) || own[above.length] === id);
  }));
}

function movesBesideRemoved(list: ListMerge): Finding {
  const { base, sharedCurrent, sharedIncoming, result } = list, shared = only(base, sharedCurrent);
  if (shared.length !== sharedCurrent.length) return undefined;
  const findings = removedInPlace(list).flatMap(id => {
    const at = only(base.slice(0, base.indexOf(id)), shared).length;
    const moved = [sharedCurrent, sharedIncoming].map(copy => ({ copy, above: !sameOrder(copy.slice(0, at), shared.slice(0, at)), below: !sameOrder(copy.slice(at), shared.slice(at)) }));
    const above = moved.filter(copy => copy.above), below = moved.filter(copy => copy.below), [first] = above, [second] = below;
    if (first === undefined || second === undefined || first === second || above.length + below.length > 2) return [];
    const expected = [...first.copy.slice(0, at), id, ...second.copy.slice(at)], now = only(result, expected);
    return [sameOrder(now, expected) ? [] : [`each copy moved items on its own side of ${id}, which one removed and the other edited, to ${shown(expected)}, and the result has ${shown(now)}`]];
  });
  return found(findings.length > 0, findings.flat());
}

function unmovedItem(list: ListMerge): Finding {
  const { sharedCurrent, sharedIncoming, current, incoming, result } = list, unmoved = unmovedItems(list);
  if (sameOrder(sharedCurrent, sharedIncoming) || unmoved.length === 0) return undefined;
  return unmoved.flatMap(id => result.filter(other => other !== id).flatMap(other => {
    const copy = current.includes(other) ? current : incoming, above = copy.indexOf(other) < copy.indexOf(id);
    return above === result.indexOf(other) < result.indexOf(id) ? [] : [`${other} stood ${above ? "above" : "below"} ${id}, which neither copy moved, and does not now`];
  }));
}

/** the items of the base that one copy removed and the other has on the base's side of every item that neither moved. where the
 * copies differ on the order these hold still too, so what each copy puts beside one stands on its own side of it. */
function removedAndHeld(list: ListMerge): string[] {
  const { base, current, incoming } = list, unmoved = unmovedItems(list);
  if (sameOrder(list.sharedCurrent, list.sharedIncoming)) return [];
  return base.filter((id, at) => {
    const holder = current.includes(id) ? current : incoming;
    return current.includes(id) !== incoming.includes(id) && sameOrder(only(holder.slice(0, holder.indexOf(id)), unmoved), only(base.slice(0, at), unmoved));
  });
}

function oneCopysItems(list: ListMerge): Finding {
  const { sharedCurrent: shared, current, incoming, result } = list;
  const own = [without(current, shared), without(incoming, shared)] as const, faults: string[] = [];
  for (const items of own) if (!sameOrder(only(result, items), items)) faults.push(`one copy alone has ${shown(items)}, and the result has them as ${shown(only(result, items))}`);
  let beside = false;
  for (const gap of stretches(result, [...shared, ...removedAndHeld(list)])) {
    const turns = gap.filter((id, index) => index > 0 && own[0].includes(id) !== own[0].includes(gap[index - 1] ?? "")).length;
    beside ||= turns > 0;
    if (turns > 1) faults.push(`the items of the two copies stand mixed in ${shown(gap)}`);
  }
  return found(beside || own.some(items => items.length > 1), faults);
}

/** the place, among the items both copies hold, of the one item that alone makes their orders differ, when it cannot be
 * taken for a neighbor's move: the base lacks it, or each copy moved it past two items or more */
function putTwice({ base, sharedCurrent, sharedIncoming, newInBoth }: ListMerge): { current: number; incoming: number } | undefined {
  for (const [current, id] of sharedCurrent.entries()) {
    const others = without(sharedCurrent, [id]), incoming = sharedIncoming.indexOf(id), was = only(base, sharedCurrent).indexOf(id);
    if (incoming === current || !sameOrder(others, without(sharedIncoming, [id])) || !sameOrder(others, only(base, others))) continue;
    if (newInBoth.includes(id) || (was >= 0 && Math.abs(current - was) > 1 && Math.abs(incoming - was) > 1)) return { current, incoming };
  }
  return undefined;
}

function earlierPlace(list: ListMerge): Finding {
  const at = putTwice(list);
  if (at === undefined) return undefined;
  const earlier = at.current < at.incoming ? list.sharedCurrent : list.sharedIncoming, now = only(list.result, earlier);
  return sameOrder(now, earlier) ? [] : [`an item stands in two places in the copies, and the result has ${shown(now)} where the earlier place gives ${shown(earlier)}`];
}

function beforeInEveryCopy({ sharedCurrent: shared, sharedIncoming, newInBoth, current, incoming, result }: ListMerge): Finding {
  if (sameOrder(shared, sharedIncoming) || newInBoth.length < shared.length) return undefined;
  return shared.flatMap(id => result.filter(other => other !== id && [current, incoming].every(copy => !copy.includes(other) || copy.indexOf(other) < copy.indexOf(id)))
    .filter(other => result.indexOf(other) > result.indexOf(id)).map(other => `${other} stood before ${id} wherever a copy has both, and stands after it`));
}

function lastListLast({ result }: CheckedMerge): Finding {
  const kinds = outcomeBlocks(result.content, DIRECTION_CONFIG).map(({ kind }) => kind), first = kinds.indexOf("last-list");
  if (first < 0) return undefined;
  return kinds.slice(first + 1).every(kind => kind === "entry") ? [] : ["an outcome or a second last list stands below the last list's heading"];
}

function lines(text: string): string[] { return text.replaceAll("\r", "").split("\n").filter(line => line.trim() !== ""); }

function otherText({ base, current, incoming, result, conflicts }: CheckedMerge): Finding {
  const [before, ours, theirs, now] = [base, current, incoming, result].map(({ top, last = "" }) => [top, last]) as [[string, string], [string, string], [string, string], [string, string]];
  const hunks = conflicts.filter(({ location }) => location.kind !== "entry"), faults: string[] = [], where = ["above the first item", "of the last list"];
  const changed = [ours, theirs].map(copy => copy.some((text, index) => text !== before[index]));
  if (hunks.length > 0 && !changed.every(Boolean)) faults.push("text of no item is in conflict, though only one copy changed any");
  // a copy without the last list has no text of its own for it, which the other copy may need
  const comparable = [true, [base, current, incoming].every(({ last }) => last !== undefined)];
  if (hunks.length === 0) for (const index of [0, 1] as const) {
    const expected = ours[index] === before[index] ? theirs[index] : theirs[index] === before[index] || ours[index] === theirs[index] ? ours[index] : undefined;
    if (comparable[index] === true && expected !== undefined && !sameOrder(lines(now[index]), lines(expected))) faults.push(`the text ${where[index] ?? ""} is not that of the copy that changed it`);
  }
  // a clash holds the lines of its versions with the carriage return of each, the last one's too
  const kept = [...now, ...hunks.flatMap(({ current: { content }, incoming: { content: other } }) => [content, other])].flatMap(lines), known = before.flatMap(lines);
  faults.push(...new Set([...ours, ...theirs].flatMap(lines).filter(line => !known.includes(line) && !kept.includes(line)).map(line => `the line ${JSON.stringify(line)} is gone`)));
  return found(changed.some(Boolean), faults);
}

/** every promise by name, in the order that figures list them */
export const CHECKS: Readonly<Record<string, Check>> = {
  "nothing is lost or doubled": nothingLost,
  "a removal wins over a move alone": removalHolds,
  "an edit survives a removal": editSurvives,
  "each item reads as the copy that changed it wrote it": textAsWritten,
  "a clash keeps both versions, and nothing else is one": clashKeepsBoth,
  "an entry stands under the outcome that its copies decide": underRightOutcome,
  "an order the copies agree on is kept": merge => eachList(merge, agreedOrder),
  "one copy's order is kept when only it moved anything": merge => merge.rightBase ? eachList(merge, oneCopysMoves) : undefined,
  "both copies' moves hold with an unmoved item between": merge => merge.rightBase ? eachList(merge, bothCopiesMoves) : undefined,
  "both copies' moves hold beside an item that one removed and the other edited": merge => merge.rightBase ? eachList(merge, movesBesideRemoved) : undefined,
  "an unmoved item keeps what stood on each side of it": merge => eachList(merge, unmovedItem),
  "items of one copy keep their order and stand together": merge => eachList(merge, oneCopysItems),
  "an item put in two places takes the earlier one": merge => eachList(merge, earlierPlace),
  "what every copy has before an item stays before it where no base says what moved": merge => eachList(merge, beforeInEveryCopy),
  "the last list is written last": lastListLast,
  "text of no item is kept": otherText,
  ...CONFIRMATION_CHECKS,
};
/** the name of the promise that a merge does not depend on which copy is current */
export const EITHER_SIDE = "either side gives the same";

/** the document with the items in `hidden` blanked, which hold another version on each side */
function hiding({ content, byId }: ReadDocument, hidden: readonly string[]): string {
  return hidden.reduce((text, id) => { const own = byId.get(id)?.text; return own === undefined ? text : text.replace(own, () => id); }, content);
}

/** compare a merge with the same one made with its copies exchanged
 * @param merge - the merge
 * @param exchanged - what came out with the current copy given as the incoming one and the other way round
 * @returns each difference but for which version of a clash is called current
 */
export function checkEitherSide(merge: CheckedMerge, exchanged: Pick<CheckedMerge, "result" | "conflicts">): readonly string[] {
  const faults: string[] = [], places = ({ items }: ReadDocument): string => items.map(({ id, list }) => `${id} in ${list}`).join(", ");
  if (places(merge.result) !== places(exchanged.result)) faults.push(`the items stand as ${places(merge.result)} on one side and as ${places(exchanged.result)} on the other`);
  if (merge.result.line !== exchanged.result.line) faults.push(`the order reads ${merge.result.line ?? "never"} on one side and ${exchanged.result.line ?? "never"} on the other`);
  const versions = ({ location, base, current, incoming }: TextConflictRecord, turned: boolean): string =>
    JSON.stringify([location, base, ...(turned ? [incoming.content, current.content] : [current.content, incoming.content])]);
  const [ours, theirs] = [merge.conflicts.map(conflict => versions(conflict, false)).sort(), exchanged.conflicts.map(conflict => versions(conflict, true)).sort()];
  if (!sameOrder(ours, theirs)) faults.push("the clashes do not hold the same two versions with their sides exchanged");
  const clashes = clashing(merge), inText = merge.conflicts.some(({ location }) => location.kind !== "entry");
  if (faults.length === 0 && !inText && hiding(merge.result, clashes) !== hiding(exchanged.result, clashes)) faults.push("the text differs beyond which version of a clash is current");
  return faults;
}

/** check every promise of one merge
 * @param merge - what went in and what came out
 * @returns what each check found, by its name
 */
export function checkMerge(merge: CheckedMerge): Map<string, Finding> {
  return new Map(Object.entries(CHECKS).map(([name, check]) => [name, check(merge)]));
}
