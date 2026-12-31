/** what a split changes in the project's order and that of the person who splits: every entry that names the unit it split takes the
 * units that hold the work now.
 * its preview is worked out here too, by the same decision, so that the two cannot disagree over one document. */
import { z } from "zod";
import { DIRECTION_NAMES, documentNamed, nameCheckCommand, type DirectionName } from "../inbox/direction-name.js";
import { RemedySchema, type Remedy } from "../store/refusal.js";
import { followAct, previewAct, type ActChange, type ActingContext, type FollowedAct } from "./after-act.js";
import { replaceName } from "./names.js";

/** where a split sends the work of one unit */
export interface SplitWork {
  readonly origin: string;
  /** whether the split retires the origin, so that the units take its place rather than stand after it */
  readonly isRetired: boolean;
  /** the design units that hold the work now, in the order of the split's map */
  readonly units: readonly string[];
  /** what else the map names, which is not added to any entry, with why */
  readonly notAdded: readonly { readonly name: string; readonly reason: string }[];
  /** whether another open unit has the origin's name, so that an entry may mean that one */
  readonly isAmbiguous: boolean;
}

const document = z.enum(DIRECTION_NAMES);
/** what a split would change in the direction documents, for the person who approves it. an entry of their own order is theirs alone
 * to see, so a preview is shown and kept nowhere. */
export const SplitDirectionPreviewSchema = z.strictObject({
  /** the entries that name the origin, in the order of the document each is in, with the names of its `Work` */
  entries: z.array(z.strictObject({ document, id: z.string(), title: z.string(), before: z.array(z.string()), after: z.array(z.string()) })),
  notAdded: z.array(z.strictObject({ name: z.string(), reason: z.string() })),
  /** why a document would not be updated, or not in full, as it stands now */
  problems: z.array(z.strictObject({ document, reason: z.string(), remedy: RemedySchema })),
});
/** what a split would change in the direction documents */
export type SplitDirectionPreview = z.infer<typeof SplitDirectionPreviewSchema>;
type NamedEntry = Omit<SplitDirectionPreview["entries"][number], "document">;

/** put the units that a stored split sent work to into every entry that names its origin */
export function followSplit(split: SplitWork, acting: ActingContext): Promise<FollowedAct> {
  return followAct(document => changeOf(split, document, nameCheckCommand(documentNamed(document), split.origin)), acting);
}

/** work out what `followSplit` would change in each document as it stands now
 * @returns null when no entry names the origin and nothing keeps a document from being read
 */
export async function previewSplit(split: SplitWork, acting: ActingContext): Promise<SplitDirectionPreview | null> {
  const previews = await previewAct(document => changeOf(split, document, `arc decompose ${split.origin} --finish`), acting);
  const entries = previews.flatMap(({ document, result, unchanged }) => (result ?? []).map(entry => ({ document, ...entry, after: unchanged.has(entry.id) ? entry.before : entry.after })));
  const problems = previews.flatMap(({ document, problems: found }) => found.map(problem => ({ document, ...problem })));
  return entries.length === 0 && problems.length === 0 ? null : { entries, notAdded: [...split.notAdded], problems };
}

function changeOf(split: SplitWork, document: DirectionName, repair: string): ActChange<readonly NamedEntry[]> {
  const { origin, isRetired, units, isAmbiguous } = split, names = units.map(name => `\`${name}\``).join(", ");
  const byHand = `put ${names} ${isRetired ? "in place of" : "after"} \`${origin}\` with \`arc entry edit <id> --in ${document} --expected-version <version> --work <names>\`.`;
  return { repair, verb: "decompose", byHand: `In each entry that names \`${origin}\`, ${byHand}`,
    decide: items => {
      const naming = items.flatMap(({ id, title, work }) => id === undefined || !work?.includes(origin) ? [] : [{ id, title, before: [...work],
        after: isAmbiguous ? [...work] : [...replaceName(work, origin, isRetired ? units : [origin, ...units])] }]);
      const changed = naming.filter(({ before, after }) => after.join() !== before.join());
      return { result: naming, change: changed.length === 0 ? null : { kind: "work", names: new Map(changed.map(({ id, after }) => [id, after])) } };
    },
    doubt: naming => naming.length > 0 && isAmbiguous ? { reason: `Another open design unit is named \`${origin}\` too, so an entry that names it may mean that one.`, remedy: checkByHand(nameCheckCommand(documentNamed(document), origin), byHand) } : null };
}

function checkByHand(shows: string, byHand: string): Remedy {
  return { text: `Run \`${shows}\` to see each entry that names it. Where one means the unit that was split, ${byHand}` };
}
