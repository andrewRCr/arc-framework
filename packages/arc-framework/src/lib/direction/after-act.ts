/** how ARC follows an act up in the direction documents once the act is stored: a landing, a rename or a split */
import { PROJECT_DIRECTION } from "../inbox/direction-name.js";
import type { Store } from "../store/contract.js";
import type { Remedy } from "../store/refusal.js";
import type { InboxContext } from "../inbox/types.js";
import { changeDirection, describeNotUpdated, previewDirection, type OwnChange } from "./own-change.js";

/** the store that holds the act, and who acted */
export interface ActingContext {
  readonly store: Store;
  /** each removal records it, so an act that gives none can take no entry out, and says so */
  readonly identity?: string;
}

/** what follows an act, the same for every document that the act can change */
export interface ActChange<Result> extends Omit<OwnChange<Result>, "document"> {
  /** say why the decision asked for no change although an entry may need one, with what to do about it; null when none does */
  readonly doubt?: (result: Result) => Problem | null;
  /** what a person does in a document that was missed, when the command of `repair` does not do it by itself */
  readonly byHand?: string;
}

/** why a document is not updated, or not in full, and what to do about it */
export interface Problem { readonly reason: string; readonly remedy: Remedy }

/** what became of the documents */
export interface FollowedAct {
  /** what the act's own result has to say, a line for each: a document that was not updated, or one that is filling up */
  readonly notices: readonly string[];
  /** whether a document was changed, so that there is something new to publish */
  readonly isChanged: boolean;
}

/** change the project's direction document after an act. it never throws, so the act's result stands whatever became of the
 * document.
 * @param change - what to decide, the command that repairs what is missed, and what the history calls the act
 */
export async function followAct<Result>(change: ActChange<Result>, acting: ActingContext): Promise<FollowedAct> {
  const outcome = await changeDirection(...inProject(change, acting)), { notUpdated } = outcome;
  const missed = notUpdated === null ? [] : [change.byHand === undefined ? notUpdated : `${notUpdated} ${change.byHand}`];
  if (outcome.status === "not-updated") return { notices: missed, isChanged: false };
  const doubt = change.doubt?.(outcome.result) ?? null;
  return { isChanged: outcome.changed.length > 0, notices: [...missed, ...doubt === null ? [] : [describeNotUpdated({ document: PROJECT_DIRECTION, ...doubt })],
    ...outcome.warnings.map(({ reason }) => reason)] };
}

/** work out what `followAct` would change in the document as it stands now, and write nothing. it never throws either.
 * @returns the decision's own account, null when the document could not be read; the IDs of the entries that would stay as they
 *   are although it asked for their change; and everything that would keep the document from being updated in full
 */
export async function previewAct<Result>(change: ActChange<Result>, acting: ActingContext): Promise<{ readonly result: Result | null; readonly unchanged: ReadonlySet<string>; readonly problems: readonly Problem[] }> {
  const outcome = await previewDirection(...inProject(change, acting));
  if (outcome.status === "not-updated") return { result: null, unchanged: new Set(), problems: [{ reason: outcome.reason, remedy: outcome.remedy }] };
  const doubt = change.doubt?.(outcome.result) ?? null;
  return { result: outcome.result, unchanged: new Set(outcome.left.map(({ id }) => id)), problems: [...outcome.left.map(({ reason, remedy }) => ({ reason, remedy })), ...doubt === null ? [] : [doubt]] };
}

function inProject<Result>(change: ActChange<Result>, { store, identity }: ActingContext): [OwnChange<Result>, InboxContext] {
  return [{ ...change, document: PROJECT_DIRECTION, decide: items => {
    const decided = change.decide(items);
    if (decided.change?.kind === "remove" && identity === undefined) throw new Error("ARC does not know who acted, and a removal records that.");
    return decided;
  } }, { store, identity: identity ?? "", now: () => new Date() }];
}
