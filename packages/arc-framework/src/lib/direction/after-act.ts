/** how ARC follows an act up in the direction documents once the act is stored: a landing, a rename or a split */
import { PROJECT_DIRECTION } from "../inbox/direction-name.js";
import type { Store } from "../store/contract.js";
import { changeDirection, type OwnChange } from "./own-change.js";

/** the store that holds the act, and who acted */
export interface ActingContext {
  readonly store: Store;
  /** each removal records it, so an act that gives none can take no entry out, and says so */
  readonly identity?: string;
}

/** what follows an act, the same for every document that the act can change */
export type ActChange<Result> = Omit<OwnChange<Result>, "document">;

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
export async function followAct<Result>(change: ActChange<Result>, { store, identity }: ActingContext): Promise<FollowedAct> {
  const outcome = await changeDirection({ ...change, document: PROJECT_DIRECTION, decide: items => {
    const decided = change.decide(items);
    if (decided.change?.kind === "remove" && identity === undefined) throw new Error("ARC does not know who acted, and a removal records that.");
    return decided;
  } }, { store, identity: identity ?? "", now: () => new Date() });
  const { notUpdated } = outcome, filling = outcome.status === "settled" ? outcome.warnings.map(({ reason }) => reason) : [];
  return { notices: [...notUpdated === null ? [] : [notUpdated], ...filling], isChanged: outcome.status === "settled" && outcome.changed.length > 0 };
}
