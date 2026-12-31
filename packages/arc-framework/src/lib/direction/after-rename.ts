/** what a rename changes in the project's order and that of the person who renames: every entry that lists the unit's old name takes
 * the new one, unless that name may mean another unit */
import { documentNamed, nameCheckCommand, type DirectionName } from "../inbox/direction-name.js";
import type { RenameReferenceResolution } from "../store/rename-reference-resolution.js";
import type { Remedy } from "../store/refusal.js";
import { followAct, type ActingContext, type FollowedAct } from "./after-act.js";
import { replaceName } from "./names.js";

/** a rename that is stored */
export interface StoredRename {
  readonly from: string;
  readonly to: string;
  /** which unit the old name means, or why that could not be read */
  readonly meaning: RenameReferenceResolution | { readonly unread: string; readonly remedy?: Remedy };
  /** the command that resumes this rename */
  readonly repair: string;
}

/** put a unit's new name in place of its old one in every entry that lists it */
export function followRename({ from, to, meaning, repair }: StoredRename, acting: ActingContext): Promise<FollowedAct> {
  return followAct(document => ({ repair, verb: "rename",
    decide: items => {
      const naming = items.flatMap(({ id, work }) => id !== undefined && work?.includes(from) ? [[id, replaceName(work, from, [to])] as const] : []);
      return { result: naming.length > 0, change: meaning !== "subject" || naming.length === 0 ? null : { kind: "work", names: new Map(naming) } };
    },
    doubt: isNamed => isNamed && meaning !== "subject" ? describeDoubt(document, { from, to, meaning, repair }) : null,
  }), acting);
}

function describeDoubt(document: DirectionName, { from, to, meaning, repair }: StoredRename & { readonly meaning: Exclude<StoredRename["meaning"], "subject"> }): { reason: string; remedy: Remedy } {
  if (typeof meaning !== "string") return { reason: `ARC could not read whether \`${from}\` means another design unit too: ${meaning.unread}`,
    remedy: { text: `${meaning.remedy === undefined ? "Run" : `${meaning.remedy.text} Then run`} \`${repair}\`.` } };
  return { reason: meaning === "ambiguous" ? `\`${from}\` fits more than one design unit, so an entry that lists it may mean another one.`
    : `\`${from}\` means another design unit, so an entry that lists it may mean that one.`,
  remedy: { text: `Run \`${nameCheckCommand(documentNamed(document), from)}\` to see each entry that lists it. Where one means the renamed unit, put \`${to}\` in its place with \`arc entry edit <id> --in ${document} --expected-version <version> --work <names>\`.` } };
}
