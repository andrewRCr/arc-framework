/** how a direction document came to read as it does: each version that changed something, under the person who made it */
import { directionCommand, type DirectionDocument } from "../inbox/direction-name.js";
import { withProvenance } from "../inbox/refusals.js";
import type { InboxRefusal } from "../inbox/types.js";
import { entryIdProblem } from "../store/concurrency/entry-ids.js";
import { mergeEntryText } from "../store/concurrency/index.js";
import { threeWay } from "../store/concurrency/three-way.js";
import type { HistoryEntry, Store, VersionAncestry } from "../store/contract.js";
import { EntryIdSchema } from "../store/identity.js";
import { DIRECTION_CONFIG } from "../store/kinds/entry-configs.js";
import { compareDirections, describeUnreadable } from "./changes.js";
import type { DirectionChange, DirectionHistoryResult, DirectionVersion } from "./history-schema.js";
import { locateDirection, type DirectionChoice } from "./read-direction.js";

/** read what changed in a direction document, newest first
 * @param store - the store that holds it
 * @param request - which document, and the ID of the one item to follow, which may have left. without an ID it covers the
 *   whole document.
 * @returns the versions that changed it, none for a document that nobody has written. an ID that no version ever held is
 *   refused.
 */
export async function readDirectionHistory(store: Pick<Store, "history">, { id, ...choice }: DirectionChoice & { readonly id?: string }): Promise<DirectionHistoryResult> {
  const { document } = choice;
  if (id !== undefined && !EntryIdSchema.safeParse(id).success) return refuseHistory({ code: "invalid-input", condition: `${JSON.stringify(id)} is not an item's ID, which is eight hex digits.`, remedy: seeIds(document) });
  const read = await store.history({ reference: locateDirection(choice), attribution: true, ancestry: true });
  if (read.status === "refused") return refuseHistory(withProvenance(read.refusal));
  const all = traceDirection(read.result), versions = id === undefined ? all : all.flatMap(version => ofItem(version, id));
  if (id !== undefined && versions.every(({ kind }) => kind === "unreadable")) return refuseHistory(neverHeld(id, versions.length, document));
  return { schemaVersion: 1, mode: "direction-history", state: "read", id: id ?? null, versions };
}

function seeIds(document: DirectionDocument): InboxRefusal["remedy"] {
  return { text: `Run ${directionCommand(document)} for the IDs of the items that it holds now, or ${directionCommand(document, "arc direction history")} for those of every item it ever held.` };
}

function neverHeld(id: string, unread: number, document: DirectionDocument): InboxRefusal {
  const maybe = unread === 0 ? "" : ` ${unread === 1 ? "One version" : `${String(unread)} versions`} of it cannot be read and may have.`;
  return { code: "item-unknown", condition: `No version of the document that can be read held an item with the ID ${id}.${maybe}`, remedy: seeIds(document) };
}

/** put a refusal in the command's own result */
export function refuseHistory({ code, condition, remedy, provenance }: InboxRefusal): DirectionHistoryResult {
  return { schemaVersion: 1, mode: "direction-history", state: "refused", code, reason: condition, remedy, ...provenance === undefined ? {} : { provenance } };
}

/** keep what a version changed of one item. a version that cannot be read stays, since it may have changed the item. */
function ofItem(version: DirectionVersion, id: string): DirectionVersion[] {
  if (version.kind === "unreadable") return [version];
  const changes = version.changes.filter(change => change.kind !== "document" && change.item.id === id);
  return changes.length === 0 ? [] : [{ ...version, changes }];
}

/** a version as the store gives it to a read that asks for all that a history needs */
type Version = HistoryEntry & Required<Pick<HistoryEntry, "author" | "date" | "ancestry">>;
type Versions = ReadonlyMap<string, Version>;

/** work out what each version of a direction document changed
 * @param entries - every version, as a history read that asks for `attribution` and `ancestry` gives them
 * @returns those that changed something or that cannot be read, in the order given. a version saved over one other is
 *   compared with that one, and one that a sync made with what the merge gives for its two copies.
 */
export function traceDirection(entries: readonly HistoryEntry[]): DirectionVersion[] {
  const held = new Map(entries.filter(isAttributed).map(entry => [entry.ancestry.commit, entry]));
  if (held.size !== entries.length) throw new Error("The store does not say who made each version, when, and what it was made from");
  return [...held.values()].flatMap(version => describeVersion(version, held));
}

function isAttributed(entry: HistoryEntry): entry is Version {
  return entry.author !== undefined && entry.date !== undefined && entry.ancestry !== undefined;
}

function describeVersion(version: Version, held: Versions): DirectionVersion[] {
  const { ancestry: { commit, madeFrom }, author, date } = version, text = textOf(version), before = textBefore(version, held);
  if (text === before) return [];
  const reason = describeUnreadable(text);
  if (reason !== undefined) return [{ kind: "unreadable", commit, author, date, reason }];
  const isPast = describeUnreadable(before) !== undefined;
  const changes = compareDirections(isPast ? lastReadable(madeFrom, held) : before, text).map(change => withRemoval(change, version));
  return changes.length === 0 ? [] : [{ kind: "changed", commit, author, date, changes, ...isPast ? { pastUnreadable: true } : {} }];
}

/** what a version is compared with: nothing for a first one, the version it was saved over, or what its two copies give */
function textBefore({ ancestry, reference, date }: Version, held: Versions): string {
  const [own, published] = ancestry.madeFrom.map(commit => versionAt(commit, held));
  if (own === undefined || published === undefined) return own === undefined ? "" : textOf(own);
  const parted = ancestry.partedFrom ? versionAt(ancestry.partedFrom, held) : undefined;
  const texts = { base: textOf(parted), current: textOf(published), incoming: textOf(own) }, taken = threeWay(texts.base, texts.current, texts.incoming);
  if (taken !== undefined) return taken;
  // the sync keeps the published copy whole where an item cannot be told by its ID
  if (Object.values(texts).some(text => entryIdProblem(text, DIRECTION_CONFIG) !== undefined)) return texts.current;
  const label = { actor: published.author, time: date };
  return mergeEntryText({ ...texts, record: reference, baseVersion: parted?.version ?? null, currentLabel: label, incomingLabel: label }, DIRECTION_CONFIG).content;
}

/** go back along the published copy to the last version that can be read, or to an empty document when there is none */
function lastReadable(madeFrom: VersionAncestry["madeFrom"], held: Versions): string {
  for (let commit = madeFrom.at(-1); commit !== undefined;) {
    const version = versionAt(commit, held), text = textOf(version);
    if (describeUnreadable(text) === undefined) return text;
    commit = version.ancestry.madeFrom.at(-1);
  }
  return "";
}

function versionAt(commit: string, held: Versions): Version {
  const version = held.get(commit);
  if (version === undefined) throw new Error(`The history names the version ${commit} and does not hold it`);
  return version;
}

function textOf(version: Pick<Version, "content"> | undefined): string { return version?.content ?? ""; }

/** say why an item left when the version that removed it recorded that */
function withRemoval(change: DirectionChange, { provenance, reference }: Version): DirectionChange {
  if (change.kind !== "removed" || !("removals" in provenance)) return change;
  const found = provenance.removals?.find(({ list, id }) => id === change.item.id && list.kind === reference.kind);
  return found === undefined ? change : { ...change, removal: { kind: found.kind, reason: found.reason } };
}
