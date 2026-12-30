/** the one order that two changed copies of a group of items become */

/** one group's items as each document has them, by ID, and the ones that the merge puts in it */
export interface ItemOrderInput {
  readonly base: readonly string[];
  readonly current: readonly string[];
  readonly incoming: readonly string[];
  readonly kept: ReadonlySet<string>;
}

/** order a group as the copy that changed it does, and put each item that only the other copy holds after the one that stands
 * before it there
 * @param input - the group in each document, and its items after the merge
 * @returns each kept item once, in one order whichever copy is called current
 */
export function orderItems({ base, current, incoming, kept }: ItemOrderInput): string[] {
  const held = (ids: readonly string[]) => ids.filter(id => kept.has(id)), left = held(current), right = held(incoming);
  const isBase = (ids: readonly string[]) => ids.join() === held(base).join();
  const followsLeft = isBase(right) || (!isBase(left) && left.join() < right.join()), order = followsLeft ? [...left] : [...right];
  let before = -1;
  for (const id of followsLeft ? right : left) {
    if (!order.includes(id)) order.splice(before + 1, 0, id);
    before = order.indexOf(id);
  }
  return order;
}
