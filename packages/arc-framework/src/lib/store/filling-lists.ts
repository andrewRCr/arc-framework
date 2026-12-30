/** say which lists of entries a write left close to the most that one record can hold */
import { sameReference, type RecordReference } from "./identity.js";
import { PROJECTED_RECORD_MAX_BYTES } from "./limits.js";
import { projectDocumentPath } from "./target-classification.js";
import type { WriteResult } from "./write.js";

/** a list fuller than this share of its size cap is reported */
const FILLING_PERCENT = 80;

/** a list that is filling up, told beside the result of the write that left it so; an inbox command's warning as it is */
export interface FillingListWarning { code: "list-filling"; reason: string }

/** report each inbox, inbound list and direction document that landed writes left over 80% of its size cap. it goes by the size the store
 * gives for what it saved, so a merge counts and nothing is read.
 * @param landed - a batch as the store returned it, or several writes in the order they landed, of which a list's last
 *   counts; none for a command that wrote nothing
 * @returns one warning for each such list, in the writes' order
 */
export function fillingListWarnings(landed: { readonly writes: readonly WriteResult[] } | null | undefined): FillingListWarning[] {
  const writes = landed?.writes ?? [];
  return writes.flatMap(({ reference, bytes }, index) => {
    const list = describeList(reference);
    if (list === null || bytes === undefined || bytes * 100 <= PROJECTED_RECORD_MAX_BYTES * FILLING_PERCENT) return [];
    if (writes.slice(index + 1).some(later => sameReference(later.reference, reference))) return [];
    return [{ code: "list-filling" as const, reason: describe(list, bytes) }];
  });
}

/** how a warning names a list, and what makes room in it */
interface FillingList { name: string; room: string }

/** say how to name the record's list and make room in it, or null for a record that is no list of these */
function describeList(reference: RecordReference): FillingList | null {
  if (reference.kind === "project-vector/direction") {
    return { name: "The project's direction document", room: `take the items it no longer needs out of \`${projectDocumentPath(reference.kind) ?? ""}\`, then run \`arc save\`.` };
  }
  const name = listName(reference);
  return name === null ? null : { name: `The list ${name}`, room: `\`arc inbox ${name}\` lists its entries, \`arc route\` moves one elsewhere, and \`arc entry remove\` removes one.` };
}

/** the name a person gives a command for an inbox or an inbound list, or null for any other record */
function listName({ kind, owner }: RecordReference): string | null {
  if (kind === "personal/inbox") return "personal";
  if (kind === "project-inbox/inbox") return "project";
  if (kind !== "work-item/inbound" || owner.type !== "work-item") return null;
  // a design unit that shares an inbox's name is reached by its UID alone
  return owner.name === "personal" || owner.name === "project" ? owner.uid ?? owner.name : owner.name;
}

function describe({ name, room }: FillingList, bytes: number): string {
  return `${name} is ${Math.floor(bytes * 100 / PROJECTED_RECORD_MAX_BYTES)}% full: it holds ${bytes} of the ${PROJECTED_RECORD_MAX_BYTES} bytes that one list can hold, and a write that would take it past that is refused. `
    + `Make room before then: ${room}`;
}
