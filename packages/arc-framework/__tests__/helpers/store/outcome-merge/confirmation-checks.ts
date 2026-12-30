/** what a merge may say about when the order was last confirmed, checked from the documents alone */
import type { Check, CheckedMerge } from "./checks.js";
import type { ReadDocument } from "./reading.js";

const UNCONFIRMED = "unconfirmed";

function placesOf(document: ReadDocument, among: Pick<ReadDocument, "byId">): string {
  return document.items.filter(({ id }) => among.byId.has(id)).map(({ id, list }) => `${id} in ${list}`).join(", ");
}

/** whether a copy holds every item of the result, in the result's order and under the same outcomes, so that a date given
 * for the copy is good for the result. what the result lacks was removed, which changes no order. */
function holdsOrder(copy: ReadDocument, result: ReadDocument): boolean {
  return result.items.every(({ id }) => copy.byId.has(id)) && placesOf(copy, result) === placesOf(result, copy);
}

/** whether a copy added an item, or has one it shares with the base in another place */
function changedOrder(copy: ReadDocument, base: ReadDocument): boolean {
  return copy.items.some(({ id }) => !base.byId.has(id)) || placesOf(copy, base) !== placesOf(base, copy);
}

/** whether both copies changed the order and did not end with the same one */
function disputed({ base, current, incoming, result }: CheckedMerge): boolean {
  return changedOrder(current, base) && changedOrder(incoming, base) && placesOf(current, result) !== placesOf(incoming, result);
}

/** the items of the base that one copy removed and the result holds */
function cameBack({ base, current, incoming, result }: CheckedMerge): string[] {
  return base.items.map(({ id }) => id).filter(id => result.byId.has(id) && current.byId.has(id) !== incoming.byId.has(id));
}

function turnedUnconfirmed({ base, current, incoming }: CheckedMerge): boolean {
  return base.line !== UNCONFIRMED && (current.line === UNCONFIRMED || incoming.line === UNCONFIRMED);
}

function isDate(line: string | undefined): line is string { return line !== undefined && line !== UNCONFIRMED; }

function readsAs(line: string | undefined): string { return line ?? "never confirmed"; }

/** the promises about the line, by name */
export const CONFIRMATION_CHECKS: Readonly<Record<string, Check>> = {
  "an order unlike both copies' is marked": ({ current, incoming, result }) => {
    if (holdsOrder(current, result) || holdsOrder(incoming, result)) return undefined;
    return result.line === UNCONFIRMED ? [] : [`neither copy holds this order, and it reads ${readsAs(result.line)}`];
  },
  "a date stands only over what its own copy held": ({ current, incoming, result }) => {
    if (!isDate(result.line)) return undefined;
    return [current, incoming].some(copy => copy.line === result.line && holdsOrder(copy, result)) ? [] : [`no copy that reads ${result.line} holds this order and these items`];
  },
  "an item that came back marks the order": merge => {
    const back = cameBack(merge);
    if (back.length === 0) return undefined;
    return merge.result.line === UNCONFIRMED ? [] : [`${back.join(" and ")} came back, and the order reads ${readsAs(merge.result.line)}`];
  },
  "a question raised in one copy stays": merge => {
    if (!turnedUnconfirmed(merge)) return undefined;
    return merge.result.line === UNCONFIRMED ? [] : [`a copy turned the order unconfirmed, and it reads ${readsAs(merge.result.line)}`];
  },
  "an order that needs no person is not marked": merge => {
    const { current, incoming, result } = merge;
    if (current.line === UNCONFIRMED || incoming.line === UNCONFIRMED || cameBack(merge).length > 0 || disputed(merge)) return undefined;
    return result.line === UNCONFIRMED ? ["the order is marked, though one copy at most changed it and nothing came back"] : [];
  },
  "the line is one that a copy has": ({ current, incoming, result: { line } }) =>
    line === UNCONFIRMED || line === current.line || line === incoming.line ? [] : [`it reads ${readsAs(line)}, and the copies read ${readsAs(current.line)} and ${readsAs(incoming.line)}`],
  "a confirmation holds while nobody else changes the order": merge => {
    const { base, current, incoming, result: { line } } = merge;
    if (turnedUnconfirmed(merge) || cameBack(merge).length > 0 || disputed(merge)) return undefined;
    const bothChanged = changedOrder(current, base) && changedOrder(incoming, base);
    const given = [[current, incoming], [incoming, current]].flatMap(([copy, other]) =>
      copy !== undefined && other !== undefined && isDate(copy.line) && copy.line !== base.line && (bothChanged || !changedOrder(other, base)) ? [copy.line] : []);
    if (given.length === 0) return undefined;
    return given.every(date => isDate(line) && line >= date) ? [] : [`a copy confirmed the order on ${given.join(" and ")}, and it reads ${readsAs(line)}`];
  },
};

/** which rules of the confirmation a merge would show missing, told from what goes in alone. each names one sort of
 * document that shows it, not all that do. */
export interface RulesShown {
  /** each copy added an item of its own and nothing was removed: without the rule for two changed orders, no mark */
  readonly bothChanged: boolean;
  /** one copy removed an item that the other edited, and at most one changed the order: without the rule for what comes
   * back, no mark */
  readonly cameBack: boolean;
  /** one copy added an item while the other gave a later date to the order without it: without the rule for one changed
   * order, that date stands over an item its copy did not hold */
  readonly oneChanged: boolean;
}

/** tell which rules a merge would show missing
 * @param merge - the base and the two copies
 */
export function rulesShown({ base, current, incoming }: Pick<CheckedMerge, "base" | "current" | "incoming">): RulesShown {
  if ([base, current, incoming].some(({ line }) => line === UNCONFIRMED)) return { bothChanged: false, cameBack: false, oneChanged: false };
  const nothingRemoved = base.items.every(({ id }) => current.byId.has(id) && incoming.byId.has(id));
  const changed = [changedOrder(current, base), changedOrder(incoming, base)];
  const adds = (copy: ReadDocument, other: ReadDocument): boolean => copy.items.some(({ id }) => !base.byId.has(id) && !other.byId.has(id));
  const edited = (copy: ReadDocument, other: ReadDocument): boolean => copy.items.some(({ id, text }) => !other.byId.has(id) && base.byId.has(id) && base.byId.get(id)?.text !== text);
  const later = (copy: ReadDocument, other: ReadDocument): boolean => isDate(other.line) && other.line !== base.line && (copy.line === base.line || (isDate(copy.line) && copy.line < other.line));
  return {
    bothChanged: nothingRemoved && adds(current, incoming) && adds(incoming, current),
    cameBack: !changed.every(Boolean) && (edited(current, incoming) || edited(incoming, current)),
    oneChanged: nothingRemoved && ((changed[1] === false && adds(current, incoming) && later(current, incoming)) || (changed[0] === false && adds(incoming, current) && later(incoming, current))),
  };
}
