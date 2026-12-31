/** where a stored cut sends its origin's work, as the design units that hold it once the cut is finished */
import type { SplitWork } from "../direction/after-split.js";
import { sameOwner } from "../store/identity.js";
import type { CutMap } from "./cut-map-schema.js";
import type { DecomposeTerminalRecords } from "./acquire-terminal.js";

/** find the destinations that a map sends work to
 * @returns their IDs in the map
 */
export function destinationsSentWork({ authoring }: CutMap): ReadonlySet<string> {
  return new Set(authoring.sourceAllocations.flatMap(({ disposition }) => disposition.kind === "target" ? [disposition.destinationId] : []));
}

/** say which design units hold the work: each new one, and each existing one that got some, in itself or in a part of its draft
 * @param input - the cut as it was acquired, from which nothing more is read
 * @param isRetired - whether the cut retires its origin
 */
export function readSplitWork({ map, acquired, members, homes }: DecomposeTerminalRecords, isRetired: boolean): SplitWork {
  const { owner } = acquired.primary.reference, sent = destinationsSentWork(map), units = new Set<string>(), others: SplitWork["notAdded"][number][] = [];
  for (const destination of map.authoring.destinations) {
    const { destinationId, kind } = destination;
    if (kind === "cohort-coordination") others.push({ name: destination.cohort, reason: "It is a cohort's document, which is no design unit." });
    else if (kind === "new-member") units.add(members.find(member => member.destinationId === destinationId)?.primary?.reference.owner.name ?? destination.slug);
    else {
      // the map can have a name that the unit gave up
      const home = homes.find(candidate => candidate.destinationId === destinationId)?.primary.reference.owner.name;
      if (home === undefined) continue;
      if (sent.has(destinationId)) units.add(home);
      else others.push({ name: home, reason: "The map sends no work to it." });
    }
  }
  return { origin: owner.name, isRetired, units: [...units], notAdded: others.filter(({ name }) => !units.has(name)),
    isAmbiguous: acquired.lifecycleEntries.some(({ reference, placement }) => reference.owner.name === owner.name
      && !sameOwner(reference.owner, owner) && placement.kind !== "completed") };
}
