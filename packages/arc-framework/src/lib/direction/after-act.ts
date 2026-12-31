/** how ARC follows an act up in the direction documents once the act is stored: a landing, a rename or a split. it changes the
 * project's and that of the person who acted, each by itself. */
import { DIRECTION_NAMES, type DirectionName } from "../inbox/direction-name.js";
import type { InboxContext } from "../inbox/types.js";
import { SlugSchema } from "../kernel/index.js";
import type { Store } from "../store/contract.js";
import type { Remedy } from "../store/refusal.js";
import { changeDirection, describeNotUpdated, previewDirection, type OwnChange } from "./own-change.js";

/** the store that holds the act, and who acted */
export interface ActingContext {
  readonly store: Store;
  /** each removal records it, so an act that gives none can take no entry out, and says so. it is also whose own document the
   * act changes, so an act that gives none changes the project's alone. */
  readonly identity?: string;
}

/** what follows an act in one document */
export interface ActChange<Result> extends Omit<OwnChange<Result>, "document"> {
  /** say why the decision asked for no change although an entry may need one, with what to do about it; null when none does */
  readonly doubt?: (result: Result) => Problem | null;
  /** what a person does in a document that was missed, when the command of `repair` does not do it by itself */
  readonly byHand?: string;
}
/** what follows an act in the document of this name, whose own commands each of its sentences has to give */
export type ActChanges<Result> = (document: DirectionName) => ActChange<Result>;

/** why a document is not updated, or not in full, and what to do about it */
export interface Problem { readonly reason: string; readonly remedy: Remedy }

/** what became of the documents. it is for the person who acted and nobody else: it can name what their own order says, so it
 * goes in no record. */
export interface FollowedAct {
  /** what the act's own result has to say, a line for each: a document that was not updated, or one that is filling up */
  readonly notices: readonly string[];
  /** the documents that were changed, so that there is something new to publish */
  readonly changed: readonly DirectionName[];
}

/** what an act would do in one document */
export interface PreviewedAct<Result> {
  readonly document: DirectionName;
  /** the decision's own account, null when the document could not be read */
  readonly result: Result | null;
  /** the IDs of the entries that would stay as they are although the decision asked for their change */
  readonly unchanged: ReadonlySet<string>;
  /** everything that would keep the document from being updated in full */
  readonly problems: readonly Problem[];
}

/** change the direction documents after an act, one after the other, so that one which cannot be changed keeps nothing from the
 * other. it never throws, so the act's result stands whatever became of them.
 * @param changes - what to decide for each, the command that repairs what is missed, and what the history calls the act
 */
export async function followAct<Result>(changes: ActChanges<Result>, acting: ActingContext): Promise<FollowedAct> {
  const notices: string[] = [], changed: DirectionName[] = [];
  for (const document of documentsOf(acting)) {
    const change = changes(document), outcome = await changeDirection(...inDocument(document, change, acting)), { notUpdated } = outcome;
    if (notUpdated !== null) notices.push(change.byHand === undefined ? notUpdated : `${notUpdated} ${change.byHand}`);
    if (outcome.status === "not-updated") continue;
    const doubt = change.doubt?.(outcome.result) ?? null;
    notices.push(...doubt === null ? [] : [describeNotUpdated({ document, ...doubt })], ...outcome.warnings.map(({ reason }) => reason));
    if (outcome.changed.length > 0) changed.push(document);
  }
  return { notices, changed };
}

/** work out what `followAct` would change in each document as it stands now, and write nothing. it never throws either. */
export async function previewAct<Result>(changes: ActChanges<Result>, acting: ActingContext): Promise<readonly PreviewedAct<Result>[]> {
  const previews: PreviewedAct<Result>[] = [];
  for (const document of documentsOf(acting)) {
    const change = changes(document), outcome = await previewDirection(...inDocument(document, change, acting));
    if (outcome.status === "not-updated") { previews.push({ document, result: null, unchanged: new Set(), problems: [{ reason: outcome.reason, remedy: outcome.remedy }] }); continue; }
    const doubt = change.doubt?.(outcome.result) ?? null;
    previews.push({ document, result: outcome.result, unchanged: new Set(outcome.left.map(({ id }) => id)),
      problems: [...outcome.left.map(({ reason, remedy }) => ({ reason, remedy })), ...doubt === null ? [] : [doubt]] });
  }
  return previews;
}

/** the documents that an act changes: the project's, and that of the person who acted. nobody else's is looked for. */
function documentsOf({ identity }: ActingContext): readonly DirectionName[] {
  return SlugSchema.safeParse(identity).success ? [DIRECTION_NAMES.project, DIRECTION_NAMES.personal] : [DIRECTION_NAMES.project];
}

function inDocument<Result>(document: DirectionName, change: ActChange<Result>, { store, identity }: ActingContext): [OwnChange<Result>, InboxContext] {
  return [{ ...change, document, decide: items => {
    const decided = change.decide(items);
    if (decided.change?.kind === "remove" && identity === undefined) throw new Error("ARC does not know who acted, and a removal records that.");
    return decided;
  } }, { store, identity: identity ?? "", now: () => new Date() }];
}
