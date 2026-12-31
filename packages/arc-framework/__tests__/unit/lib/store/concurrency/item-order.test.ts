/** the order one group of items takes after two copies of its list changed: what each copy moved, and where the rest goes */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { orderItems, surelyUnmovedItems, unmovedItems } from "../../../../../src/lib/store/concurrency/item-order.js";

const SWEEP_TIMEOUT_MS = 30_000;

const ids = (text: string): string[] => text.split(" ").filter(id => id !== "");

/** merge two copies both ways round, and hold the two results to be one. without `kept`, every item of either copy stays */
function merge(base: readonly string[], current: readonly string[], incoming: readonly string[], kept = new Set([...current, ...incoming])): string[] {
  const result = orderItems({ base, current, incoming, kept }), otherWay = orderItems({ base, current: incoming, incoming: current, kept });
  if (otherWay.join(" ") !== result.join(" ")) expect.fail(`${[base, current, incoming].map(list => list.join(" ")).join(" | ")}: ${result.join(" ")}, the other way round ${otherWay.join(" ")}`);
  return result;
}

/** the same for lists written with spaces between their items */
function merged(base: string, current: string, incoming: string, kept?: string): string {
  return merge(ids(base), ids(current), ids(incoming), kept === undefined ? undefined : new Set(ids(kept))).join(" ");
}

/** every order of some items */
function ordersOf(items: readonly string[]): string[][] {
  return items.length === 0 ? [[]] : items.flatMap(first => ordersOf(items.filter(item => item !== first)).map(rest => [first, ...rest]));
}

/** every choice of some items, each in the order given */
function partsOf(items: readonly string[]): string[][] {
  return items.reduce<string[][]>((parts, item) => parts.flatMap(part => [part, [...part, item]]), [[]]);
}

/** every list that some items can make, with any of them left out */
function listsOf(items: readonly string[]): string[][] {
  return partsOf(items).flatMap(ordersOf);
}

const isBefore = (list: readonly string[], first: string, second: string): boolean => list.indexOf(first) < list.indexOf(second);
const without = (list: readonly string[], left: readonly string[]): string[] => list.filter(id => !left.includes(id));
const sorted = (list: readonly string[]): string[] => [...list].sort();
const withOneAt = (list: readonly string[], at: number, id: string): string[] => [...list.slice(0, at), id, ...list.slice(at)];
const both = (list: readonly string[], other: readonly string[]): string[] => list.filter(id => other.includes(id));

/** the rules again, in their own words and with no thought for speed: write out everything there is, and strike out what a
 * rule forbids
 */
const plain = {
  /** every longest run of the items of both lists that still stand in the base's order */
  longestRuns(base: readonly string[], copy: readonly string[]): string[][] {
    const runs = partsOf(both(base, copy)).filter(run => run.every((id, at) => run.slice(at + 1).every(later => isBefore(copy, id, later))));
    const longest = Math.max(...runs.map(run => run.length));
    return runs.filter(run => run.length === longest);
  },

  /** the run that leaves out the fewest of what the other copy moved, and then the one that stands earliest in the base */
  chosenRun(base: readonly string[], runs: readonly string[][], movedByOther: readonly string[]): string[] {
    const fewest = Math.min(...runs.map(run => without(movedByOther, run).length));
    const [first, ...others] = runs.filter(run => without(movedByOther, run).length === fewest);
    return others.reduce((earliest, run) => {
      const at = run.findIndex((id, index) => id !== earliest[index]);
      return isBefore(base, run[at]!, earliest[at]!) ? run : earliest;
    }, first!);
  },

  /** the one order of the items both copies put in a gap: the next one of either copy at each turn, and of two the smaller */
  sharedInGap(current: readonly string[], incoming: readonly string[]): string[] {
    const orders = ordersOf(both(current, incoming)).filter(order => order.every((id, at) => {
      const next = [current, incoming].map(copy => copy.find(item => order.indexOf(item) >= at)!);
      return id === next.sort()[0];
    }));
    if (orders.length !== 1) expect.fail(`the rules leave ${orders.length} orders of what both hold in ${current.join(" ")} | ${incoming.join(" ")}`);
    return orders[0]!;
  },

  /** the one order of a gap's items that breaks no rule */
  gap(current: readonly string[], incoming: readonly string[]): string[] {
    const shared = plain.sharedInGap(current, incoming), copies = [current, incoming].map(copy => ({ copy, own: without(copy, shared) }));
    const anywhere = copies.flatMap(({ own }) => own).reduce((orders, id) => orders.flatMap(order => [...order, ""].map((_, at) => withOneAt(order, at, id))), [shared]);
    const orders = anywhere.filter(order => {
      // what a copy has before a shared item stays before it, and nothing else of that copy comes ahead of it
      const divided = copies.every(({ copy, own }) => own.every(id => shared.every((item, at) =>
        isBefore(order, id, item) === shared.slice(0, at + 1).some(earlier => isBefore(copy, id, earlier)))));
      if (!divided || copies.some(({ own }) => both(order, own).join() !== own.join())) return false;
      // in each part, one group after the other, the one with the smallest ID first
      return ["", ...shared].every((item, at) => {
        const part = order.slice(order.indexOf(item) + 1, at === shared.length ? undefined : order.indexOf(shared[at]!));
        const groups = copies.map(({ own }) => both(part, own)).filter(group => group.length > 0);
        return part.join() === groups.sort((one, other) => sorted(one)[0]! < sorted(other)[0]! ? -1 : 1).flat().join();
      });
    });
    if (orders.length !== 1) expect.fail(`the rules leave ${orders.length} orders of ${current.join(" ")} | ${incoming.join(" ")}`);
    return orders[0]!;
  },

  /** what holds still where the copies do not agree: what neither moved, and then in the base's order each item that one copy
   * removed, if the copy that holds it has it on the side of all that holds still so far where the base has it */
  holdingStill(base: readonly string[], neitherMoved: readonly string[], copies: readonly (readonly string[])[]): string[] {
    const still = base.reduce((soFar, id) => {
      const holders = copies.filter(copy => copy.includes(id)), [holder = []] = holders;
      const isWhereItWas = both(soFar, holder).every(other => isBefore(holder, other, id) === isBefore(base, other, id));
      return holders.length === 1 && isWhereItWas ? [...soFar, id] : soFar;
    }, neitherMoved);
    return both(base, still);
  },

  /** the gap an item takes by itself, as the number of fixed items before it: after the nearest one before it in its copy, and of
   * those next to that place which the copy lacks, after each that it stood after in the base. an added item stood after none. */
  gapIn(base: readonly string[], copy: readonly string[], fixed: readonly string[], id: string): number {
    const nearest = copy.slice(0, copy.indexOf(id)).reverse().find(item => fixed.includes(item)), next = fixed.slice(fixed.indexOf(nearest ?? "") + 1);
    const end = next.findIndex(item => copy.includes(item)), lacked = end < 0 ? next : next.slice(0, end);
    return fixed.length - next.length + lacked.filter(item => base.includes(id) && isBefore(base, item, id)).length;
  },

  /** the whole order */
  merge(base: readonly string[], current: readonly string[], incoming: readonly string[]): string[] {
    const shared = both(current, incoming), held = both(base, shared), agree = shared.join() === both(incoming, shared).join();
    const runs = { current: plain.longestRuns(held, current), incoming: plain.longestRuns(held, incoming) };
    const moved = { current: without(held, plain.chosenRun(held, runs.current, [])), incoming: without(held, plain.chosenRun(held, runs.incoming, [])) };
    const sides = [
      { copy: current, unmoved: agree ? shared : plain.chosenRun(held, runs.current, moved.incoming) },
      { copy: incoming, unmoved: agree ? shared : plain.chosenRun(held, runs.incoming, moved.current) },
    ] as const;
    const neitherMoved = both(sides[0].unmoved, sides[1].unmoved), fixed = agree ? shared : plain.holdingStill(base, neitherMoved, [current, incoming]);
    const put = sides.map(({ copy, unmoved }) => {
      const gaps = without(copy, [...fixed, ...unmoved]).map(id => ({ id, gap: plain.gapIn(base, copy, fixed, id) }));
      // none goes ahead of an item that stands before it in that copy
      return gaps.map(({ id }, at) => ({ id, gap: Math.max(...gaps.slice(0, at + 1).map(({ gap }) => gap)) }));
    });
    const gapOf = (id: string): number => Math.min(...put.flat().filter(item => item.id === id).map(({ gap }) => gap));
    return ["", ...fixed].flatMap((item, at) => {
      const [ours, theirs] = put.map(items => items.filter(({ id, gap }) => gap === at && gapOf(id) === at).map(({ id }) => id));
      return [...item === "" ? [] : [item], ...plain.gap(ours!, theirs!)];
    });
  },
};

describe("the items the merge keeps", () => {
  it("refuses one that neither copy holds, and names it", () => {
    expect(() => merged("a b", "a", "a", "a b")).toThrow("item b");
  });

  it("leaves out what is not kept, wherever it stood", () => {
    expect(merged("a b c d", "b c d a x", "a c b d y", "a c d y")).toBe("c d a y");
  });
});

describe("what each copy moved", () => {
  it("gives a copy's order exactly when the other one moved nothing", () => {
    const base = ids("a b c d e");
    for (const order of ordersOf(base)) expect(merge(base, order, base)).toEqual(order);
  });

  it("gives it also when the other one only removed items", () => {
    expect(merged("a b c d e", "d b a e c", "a c d e", "a c d e")).toBe("d a e c");
  });

  it.each([
    ["the second to the end", "a c d e b", "a c d e b"],
    ["the second to the front", "b a c d e", "b a c d e"],
    ["the third to the end", "a b d e c", "a b d e c"],
    ["the third to the front", "c a b d e", "c a b d e"],
  ])("keeps a swap of the second and third item beside a move of one of them: %s", (_, moved, result) => {
    expect(merged("a b c d e", "a c b d e", moved)).toBe(result);
  });

  it("keeps both of two swaps that share an item when their places allow it, and otherwise the one that puts it earlier", () => {
    expect(merged("a b c d", "b a c d", "a c b d")).toBe("b a c d");
    expect(merged("a b c d", "a c b d", "a b d c")).toBe("a c b d");
  });

  it("keeps a swap that both copies made, with nothing else changed and beside a swap of one copy's own", () => {
    expect(merged("a b c d", "a c b d", "a c b d")).toBe("a c b d");
    expect(merged("a b c d e f", "a c b d e f", "a c b d f e")).toBe("a c b d f e");
  });

  it("counts nothing as moved when both copies agree on the order of all they share", () => {
    expect(merged("a b c d", "d x a b c", "d a b y c")).toBe("d x a b y c");
    expect(merged("a b", "b x a", "b a")).toBe("b x a");
  });
});

describe("beside an item that one copy removed and the other's edit kept", () => {
  it.each([
    ["the copy without it moved the one before it", "a b x c d", "b a c d", "a b x d c", "b a x d c"],
    ["the copy without it moved the one after it", "a b x c d", "a b d c", "b a x c d", "b a x d c"],
    ["the one before it comes last by its ID", "z b e x c d", "b e z c d", "z b e x d c", "b e z x d c"],
    ["the one after it comes first by its ID", "z b e x c a", "z b e a c", "b e z x c a", "b e z x a c"],
  ])("keeps both of two moves, one in each copy: %s", (_, base, current, incoming, result) => {
    expect(merged(base, current, incoming)).toBe(result);
  });

  it("lets such an item go where its copy moved it", () => {
    expect(merged("a b x c", "b a c", "x a b c")).toBe("b x a c");
  });

  it("keeps the other copy's order of two such items, and lets the first of them in the base hold still", () => {
    expect(merged("a b x y c d", "b a c d", "a b y x d c")).toBe("b a y x d c");
    expect(merged("z b x y c d", "z b d c", "b z y x c d")).toBe("b z y x d c");
  });

  it("puts an item that the copy without it added at its place before it", () => {
    expect(merged("a b x c d", "b a z c d", "a b x d c")).toBe("b a z x d c");
  });

  it("puts none ahead of an item that stands before it in its copy", () => {
    expect(merged("a b c d", "c B b d", "a b c d")).toBe("a c B b d");
    expect(merged("a b c d e f", "b c f a e", "a b c d e f")).toBe("b c d f a e");
  });
});

describe("the longest run", () => {
  it("is the items of the base that still stand in its order", () => {
    expect(unmovedItems(ids("a b c d e"), ids("e a c d b x"))).toEqual(ids("a c d"));
    expect(unmovedItems(ids("a b c d e"), ids("x e d a"))).toEqual(ids("a"));
    expect(unmovedItems([], ids("x"))).toEqual([]);
  });

  it("is the one whose items stand earliest in the base, when several are equally long", () => {
    expect(unmovedItems(ids("a b c d"), ids("c d a b"))).toEqual(ids("a b"));
    expect(unmovedItems(ids("a b c d"), ids("a c b d"))).toEqual(ids("a b d"));
  });

  it("leaves out as few as it can of what the other copy moved, before it looks at where they stand", () => {
    expect(unmovedItems(ids("a b c d"), ids("a c b d"), new Set(["c"]))).toEqual(ids("a c d"));
    expect(unmovedItems(ids("a b c d"), ids("c d a b"), new Set(["a", "c", "d"]))).toEqual(ids("c d"));
  });

  it("tells the items that every longest run holds from those that only some hold", () => {
    expect(surelyUnmovedItems(ids("a b c d"), ids("a c b d"))).toEqual(new Set(["a", "d"]));
    expect(surelyUnmovedItems(ids("a b c d"), ids("c d a b"))).toEqual(new Set());
    expect(surelyUnmovedItems(ids("a b c d"), ids("b c d a x"))).toEqual(new Set(["b", "c", "d"]));
  });
});

describe("where the other items go", () => {
  it("puts an item after the nearest fixed item before it in the copy that put it there, not after one that moved", () => {
    expect(merged("a b c d", "a b x c d", "a c d b")).toBe("a x c d b");
    expect(merged("a b c d", "a b c d", "a c x d b")).toBe("a c x d b");
  });

  it("puts an item before every fixed one when none stands before it", () => {
    expect(merged("a b c", "x a b c", "a c b")).toBe("x a c b");
  });

  it("puts an item that one copy lacks where the other one has it", () => {
    expect(merged("a b c d", "a d c", "a b c d")).toBe("a b d c");
  });

  it("puts an item that both copies moved in the earlier of its two gaps", () => {
    expect(merged("a b c d e", "a e b c d", "a b e c d")).toBe("a e b c d");
  });

  it("puts an item that both copies added in the earlier of its two gaps", () => {
    expect(merged("a b c", "a x c b", "a b c x")).toBe("a x c b");
  });

  it("keeps an item with its neighbors of the copy whose gap it takes", () => {
    expect(merged("a b c d e", "a y e z b c d", "a b w e v c d")).toBe("a y e z b w v c d");
  });

  it("puts two groups in one gap one after the other, the one with the smallest ID first", () => {
    expect(merged("a b", "a z c b", "a m n b")).toBe("a z c m n b");
    expect(merged("a b", "a m n b", "a k z b")).toBe("a k z m n b");
  });

  it("orders three items that both copies put in one gap by the smaller of the two that come next", () => {
    expect(merged("a b", "a r p q b", "a q r p b")).toBe("a q r p b");
    expect(merged("a b", "a p r q b", "a q r p b")).toBe("a p q r b");
  });

  it("keeps what each copy has before such an item before it, one part of the gap at a time", () => {
    expect(merged("a b", "a m p z q k b", "a n q s p b")).toBe("a m n s p z q k b");
  });

  it("keeps an item before the one taken also when a shared item that stood before both is left for later", () => {
    expect(merged("a b", "a x q y p b", "a p q b")).toBe("a x y p q b");
  });
});

describe("what the rules promise", () => {
  const bases = ["a b c d", "d c b a", "c a d b"].map(ids);

  it("keeps one copy's order whatever the other one added or removed, when the other one moved nothing", () => {
    for (const base of bases) for (const current of listsOf(base)) for (const left of partsOf(base)) for (const at of [0, 1, left.length]) {
      const incoming = withOneAt(left, at, "bb");
      expect(both(merge(base, current, incoming), current)).toEqual(current);
      const kept = without(current, without(base, left));
      expect(both(merge(base, current, incoming, new Set([...kept, "bb"])), current)).toEqual(kept);
    }
  });

  it("keeps one copy's order also where it removed, moved and added items at once, when the other one moved nothing", () => {
    const base = ids("h c a f d b g e"), changed = fc.shuffledSubarray([...base, "B", "x"]), left = fc.subarray(base);
    fc.assert(fc.property(changed, left, (current, incoming) => {
      expect(both(merge(base, current, incoming), current)).toEqual(current);
    }), { numRuns: 1000 });
  });

  it("holds two moves, one in each copy, whenever an item that neither moved stands between the stretches they crossed", () => {
    const move = (list: readonly string[], from: number, to: number): string[] => withOneAt(list.filter((_, at) => at !== from), to, list[from]!);
    const moves = [0, 1, 2, 3, 4, 5, 6].flatMap((from, _, places) => places.filter(to => to !== from).map(to => ({ from, to })));
    for (const base of ["a b c d e f g", "g f e d c b a", "d a g b f c e"].map(ids)) for (const first of moves) for (const second of moves) {
      if (Math.max(first.from, first.to) + 1 >= Math.min(second.from, second.to)) continue;
      const current = move(base, first.from, first.to), incoming = move(base, second.from, second.to);
      expect(merge(base, current, incoming)).toEqual(move(current, second.from, second.to));
    }
  });

  it("holds each kept item once, and gives what the lists would without the others", () => {
    const list = fc.shuffledSubarray(ids("a b c d e f g h i j k l"));
    fc.assert(fc.property(list, list, list, list, (base, current, incoming, left) => {
      const kept = without([...new Set([...current, ...incoming])], left), result = merge(base, current, incoming, new Set(kept));
      expect(sorted(result)).toEqual(sorted(kept));
      expect(result).toEqual(merge(both(base, kept), both(current, kept), both(incoming, kept)));
    }), { numRuns: 500 });
  });

  it("answers for lists of hundreds of items with more equally long runs than could be compared one by one", () => {
    const base = Array.from({ length: 600 }, (_, at) => `item-${String(at).padStart(3, "0")}`);
    // every two neighbors swapped, from the first item or from the second
    const swapped = (from: number): string[] => base.map((id, at) => at < from ? id : base[from + ((at - from) ^ 1)] ?? id);
    expect(unmovedItems(base, swapped(0))).toEqual(base.filter((_, at) => at % 2 === 0));
    expect(surelyUnmovedItems(base, swapped(0))).toEqual(new Set());
    expect(sorted(merge(base, swapped(0), swapped(1)))).toEqual(base);
    expect(sorted(merge([], swapped(0), [...base].reverse()))).toEqual(base);
    const [some, others] = [3, 5].map((each, from) => swapped(from).filter((_, at) => at % each !== 0)) as [string[], string[]];
    expect(sorted(merge(base, some, others))).toEqual(base.filter(id => some.includes(id) || others.includes(id)));
  });
});

describe("the rules in plain words give the same", () => {
  /** the cases where two answers differ, written out */
  const differing = (cases: Iterable<{ of: readonly (readonly string[])[]; result: readonly string[]; plainly: readonly string[] }>): string[] =>
    [...cases].filter(({ result, plainly }) => result.join() !== plainly.join())
      .map(({ of, result, plainly }) => `${of.map(list => list.join(" ")).join(" | ")}: ${result.join(" ")}, plainly ${plainly.join(" ")}`);

  it("run for every order of up to six items and everything the other copy can have moved", () => {
    const chosen = [], surely = [];
    for (const size of [0, 1, 2, 3, 4, 5, 6]) for (const copy of ordersOf(ids("a b c d e f").slice(0, size))) {
      const base = sorted(copy), runs = plain.longestRuns(base, copy);
      surely.push({ of: [base, copy], result: [...surelyUnmovedItems(base, copy)], plainly: base.filter(id => runs.every(run => run.includes(id))) });
      for (const moved of partsOf(base)) chosen.push({ of: [base, copy, moved], result: unmovedItems(base, copy, new Set(moved)), plainly: plain.chosenRun(base, runs, moved) });
    }
    expect(differing(chosen)).toEqual([]);
    expect(differing(surely)).toEqual([]);
  }, SWEEP_TIMEOUT_MS);

  it("order for every two groups of up to five items in one gap", () => {
    const items = ids("a b c d e"), cases = [];
    for (const current of listsOf(items)) for (const incoming of listsOf(items)) {
      if (current.join() > incoming.join()) continue;
      cases.push({ of: [current, incoming], result: merge([], current, incoming), plainly: plain.gap(current, incoming) });
    }
    expect(differing(cases)).toEqual([]);
  }, SWEEP_TIMEOUT_MS);

  it("order for every base and every two copies over up to four items", () => {
    const lists = listsOf(ids("a b c d")), cases = [];
    for (const base of lists) for (const current of lists) for (const incoming of lists) {
      if (current.join() > incoming.join()) continue;
      cases.push({ of: [base, current, incoming], result: merge(base, current, incoming), plainly: plain.merge(base, current, incoming) });
    }
    expect(differing(cases)).toEqual([]);
  }, SWEEP_TIMEOUT_MS);

  it("order for every order of five items beside every order of four of them", () => {
    const cases = [];
    for (const base of ["a b c d e", "d b e a c"].map(ids)) for (const current of ordersOf(base)) for (const gone of base) for (const incoming of ordersOf(without(base, [gone]))) {
      cases.push({ of: [base, current, incoming], result: merge(base, current, incoming), plainly: plain.merge(base, current, incoming) });
    }
    expect(differing(cases)).toEqual([]);
  }, SWEEP_TIMEOUT_MS);
});
