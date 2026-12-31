/**
 * the order one group of items takes after two copies of its list changed, worked out from what each copy moved.
 * no rule here asks which copy is called current, and IDs compare by their characters' codes, so every build and either
 * side of a merge gives one order.
 */

/** one group's items as each document has them, by ID, and the ones that the merge puts in it */
export interface ItemOrderInput {
  readonly base: readonly string[];
  readonly current: readonly string[];
  readonly incoming: readonly string[];
  readonly kept: ReadonlySet<string>;
}

/** an item that both lists hold, with its place in the copy */
interface SharedItem {
  readonly id: string;
  readonly place: number;
}

/** the items that hold still in a merge, in their order, and what each copy left where it was in the base */
interface HeldStill {
  readonly fixed: readonly string[];
  readonly unmovedByCurrent: ReadonlySet<string>;
  readonly unmovedByIncoming: ReadonlySet<string>;
}

/** order one group's items after a merge. fixed items stay in their order, and every other one goes in the gap after the
 * fixed item it followed in the copy that moved, added or kept it.
 * @param input - the group's items in the base and in both copies, none of them twice in one list, and which of them the
 *   merge keeps in this group. an item that is not kept plays no part.
 * @returns each kept item once. it is the same with `current` and `incoming` exchanged.
 * @throws when a kept item stands in neither copy
 */
export function orderItems({ base, current, incoming, kept }: ItemOrderInput): string[] {
  const original = base.filter(id => kept.has(id)), ours = current.filter(id => kept.has(id)), theirs = incoming.filter(id => kept.has(id));
  const held = new Set([...ours, ...theirs]), missing = [...kept].find(id => !held.has(id));
  if (missing !== undefined) throw new Error(`Cannot order item ${missing}: neither copy of the list holds it.`);
  const { fixed, unmovedByCurrent, unmovedByIncoming } = agreedItems(ours, theirs) ?? itemsNeitherMoved(original, ours, theirs);
  const ourGaps = gapsOfPlaced(original, ours, fixed, unmovedByCurrent), theirGaps = gapsOfPlaced(original, theirs, fixed, unmovedByIncoming);
  const ourGroups = groupsByGap(ourGaps, theirGaps), theirGroups = groupsByGap(theirGaps, ourGaps);
  const gap = (number: number): string[] => fillGap(ourGroups.get(number) ?? [], theirGroups.get(number) ?? []);
  return [...gap(0), ...fixed.flatMap((id, at) => [id, ...gap(at + 1)])];
}

/** where the copies agree: when the items both hold stand in one order, all of those hold still and nothing moved */
function agreedItems(current: readonly string[], incoming: readonly string[]): HeldStill | undefined {
  const inCurrent = new Set(current), inIncoming = new Set(incoming);
  const fixed = current.filter(id => inIncoming.has(id)), unmoved = new Set(fixed);
  const agree = incoming.filter(id => inCurrent.has(id)).every((id, at) => id === fixed[at]);
  return agree ? { fixed, unmovedByCurrent: unmoved, unmovedByIncoming: unmoved } : undefined;
}

/** what moved, where the copies do not agree: of the base items both still hold, the ones that neither moved hold still, and
 * so do those that one copy alone holds and did not move */
function itemsNeitherMoved(base: readonly string[], current: readonly string[], incoming: readonly string[]): HeldStill {
  const inCurrent = new Set(current), inIncoming = new Set(incoming);
  const shared = base.filter(id => inCurrent.has(id) && inIncoming.has(id));
  const unmovedByCurrent = new Set(unmovedItems(shared, current, movedAtFirstSight(shared, incoming)));
  const unmovedByIncoming = new Set(unmovedItems(shared, incoming, movedAtFirstSight(shared, current)));
  const neitherMoved = shared.filter(id => unmovedByCurrent.has(id) && unmovedByIncoming.has(id));
  return { fixed: withThoseOneCopyHolds(base, neitherMoved, [current, incoming]), unmovedByCurrent, unmovedByIncoming };
}

/** add to the fixed items each one of the base that one copy removed and the other's edit kept, when the copy that holds it
 * has it on the same side of every item fixed so far as the base does. they are taken in the base's order, and one that is
 * fixed here counts for those after it. */
function withThoseOneCopyHolds(base: readonly string[], neitherMoved: readonly string[], copies: readonly (readonly string[])[]): string[] {
  const before = placesIn(base), held = copies.map(placesIn), fixed = new Set(neitherMoved);
  for (const id of base) {
    const [holder, other] = held.filter(places => places.has(id));
    if (holder !== undefined && other === undefined && standsAsBefore(id, fixed, before, holder)) fixed.add(id);
  }
  return base.filter(id => fixed.has(id));
}

/** tell whether an item has each fixed one on the same side in a copy as in the base. one that the copy lacks is on neither */
function standsAsBefore(id: string, fixed: ReadonlySet<string>, before: ReadonlyMap<string, number>, holder: ReadonlyMap<string, number>): boolean {
  const isAbove = (other: string, places: ReadonlyMap<string, number>): boolean => (places.get(other) ?? 0) < (places.get(id) ?? 0);
  return [...fixed].every(other => !holder.has(other) || isAbove(other, holder) === isAbove(other, before));
}

/** where each item of a list stands in it */
function placesIn(list: readonly string[]): Map<string, number> {
  return new Map(list.map((id, place) => [id, place]));
}

/** what a copy moved, before anything is known of the other one: equal runs are told apart by their place in the base */
function movedAtFirstSight(shared: readonly string[], copy: readonly string[]): Set<string> {
  const unmoved = new Set(unmovedItems(shared, copy));
  return new Set(shared.filter(id => !unmoved.has(id)));
}

/** find what did not move between two lists: the longest run of items that both hold and that stand in one order in both.
 * among equally long runs it takes the one that leaves out the fewest of the items the other copy moved, and then the one
 * whose items stand earliest in the base, compared item by item from the first.
 * @param base - the list before the change
 * @param copy - the changed list. items that only one of the two holds are passed over.
 * @param movedByOther - what the other copy of a merge moved. without it, only the place in the base tells equal runs apart.
 * @returns the run, in the base's order. every other item that both lists hold moved.
 */
export function unmovedItems(base: readonly string[], copy: readonly string[], movedByOther: ReadonlySet<string> = new Set()): string[] {
  const items = sharedItems(base, copy);
  // one more item outweighs all that the other copy moved, so length is compared before what a run leaves out
  const weight = ({ id }: SharedItem): number => items.length + 1 + (movedByOther.has(id) ? 1 : 0);
  const ahead = heaviestRuns(items, weight), run: string[] = [];
  let place = -1, left = greatest(ahead);
  for (const [at, item] of items.entries()) {
    if (item.place <= place || ahead[at] !== left) continue;
    run.push(item.id);
    place = item.place;
    left -= weight(item);
  }
  return run;
}

/** find what surely did not move between two lists: the items that every longest run holds, however many runs are equally
 * long. two neighbors that swapped are both left out, since either of them can be the one that moved.
 * @param base - the list before the change
 * @param copy - the changed list. items that only one of the two holds are passed over.
 * @returns those items, in the base's order
 */
export function surelyUnmovedItems(base: readonly string[], copy: readonly string[]): Set<string> {
  const items = sharedItems(base, copy), ahead = heaviestRuns(items, () => 1), longest = greatest(ahead);
  // every longest run holds one item for each length still ahead, so an item alone at its length is in all of them
  const onLongest = new Map<number, SharedItem[]>();
  for (const [at, item] of items.entries()) {
    const length = ahead[at] ?? 0;
    const follows = length === longest || onLongest.get(length + 1)?.some(({ place }) => place < item.place) === true;
    if (follows) onLongest.set(length, [...onLongest.get(length) ?? [], item]);
  }
  return new Set([...onLongest.values()].flatMap(alike => alike.length === 1 ? alike.map(({ id }) => id) : []));
}

/** the items both lists hold, in the base's order */
function sharedItems(base: readonly string[], copy: readonly string[]): SharedItem[] {
  const places = placesIn(copy);
  return base.flatMap(id => {
    const place = places.get(id);
    return place === undefined ? [] : [{ id, place }];
  });
}

/** for each item, the weight of the heaviest run that starts with it */
function heaviestRuns(items: readonly SharedItem[], weight: (item: SharedItem) => number): number[] {
  const ahead: number[] = [];
  for (const [at, item] of [...items.entries()].reverse()) {
    const rest = items.slice(at + 1).reduce((most, { place }, next) => place > item.place ? Math.max(most, ahead[at + 1 + next] ?? 0) : most, 0);
    ahead[at] = weight(item) + rest;
  }
  return ahead;
}

/** the greatest of some numbers, or none */
function greatest(numbers: readonly number[]): number {
  return numbers.reduce((most, number) => Math.max(most, number), 0);
}

/** where the others go: the gap of each item this copy moved, added or kept, as the number of fixed items before it */
function gapsOfPlaced(base: readonly string[], copy: readonly string[], fixed: readonly string[], unmoved: ReadonlySet<string>): Map<string, number> {
  const held = new Set(copy), before = placesIn(base), lacked = new Map(fixed.flatMap(id => held.has(id) ? [] : [[id, before.get(id) ?? 0]]));
  const fixedAt = placesIn(fixed), gaps = new Map<string, number>();
  let gap = 0;
  for (const id of copy) {
    const at = fixedAt.get(id);
    if (at !== undefined) gap = at + 1;
    else if (!unmoved.has(id)) {
      // the next ones start from here, so that none goes ahead of an item that stands before it in this copy
      gap = pastLacked(gap, before.get(id) ?? -1, fixed, lacked);
      gaps.set(id, gap);
    }
  }
  return gaps;
}

/** the gap of an item that lands beside the place of fixed items its copy lacks: past each one that it stood after in the base.
 * an item that the copy added stood after none, so it goes before them. */
function pastLacked(gap: number, before: number, fixed: readonly string[], lacked: ReadonlyMap<string, number>): number {
  const end = fixed.findIndex((next, at) => at >= gap && before < (lacked.get(next) ?? Infinity));
  return end < 0 ? fixed.length : end;
}

/** what one copy puts in each gap, in that copy's order. an item that the other copy puts in an earlier gap is left to it */
function groupsByGap(own: ReadonlyMap<string, number>, other: ReadonlyMap<string, number>): Map<number, string[]> {
  const groups = new Map<number, string[]>();
  for (const [id, gap] of own) {
    if ((other.get(id) ?? gap) < gap) continue;
    const group = groups.get(gap);
    if (group === undefined) groups.set(gap, [id]);
    else group.push(id);
  }
  return groups;
}

/** when both copies put items in one gap: an item that both put there divides it, and what either copy has before that item
 * stays before it. the gap is filled from the front, one such item at a time.
 */
function fillGap(current: readonly string[], incoming: readonly string[]): string[] {
  const inCurrent = new Set(current), shared = new Set(incoming.filter(id => inCurrent.has(id)));
  const filled: string[] = [];
  let ours = current, theirs = incoming;
  while (shared.size > 0) {
    const next = nextShared(ours, theirs, shared);
    // a shared item that stands before this one in one copy alone is not held before it: it is compared again
    const before = (group: readonly string[]): string[] => group.slice(0, group.indexOf(next)).filter(id => !shared.has(id));
    filled.push(...oneAfterTheOther(before(ours), before(theirs)), next);
    shared.delete(next);
    const placed = new Set(filled);
    ours = ours.filter(id => !placed.has(id));
    theirs = theirs.filter(id => !placed.has(id));
  }
  return [...filled, ...oneAfterTheOther(ours, theirs)];
}

/** the shared item that comes next in a gap: when the copies differ on it, the one with the smaller ID */
function nextShared(current: readonly string[], incoming: readonly string[], shared: ReadonlySet<string>): string {
  return smallest([current, incoming].flatMap(group => group.find(id => shared.has(id)) ?? []));
}

/** two groups with no item in common, one after the other, the one that holds the smallest ID first */
function oneAfterTheOther(current: readonly string[], incoming: readonly string[]): string[] {
  const first = smallest([...current, ...incoming]);
  return incoming.includes(first) ? [...incoming, ...current] : [...current, ...incoming];
}

/** the smallest of some IDs by their characters' codes */
function smallest(ids: readonly string[]): string {
  return ids.reduce((least, id) => id < least ? id : least, ids[0] ?? "");
}
