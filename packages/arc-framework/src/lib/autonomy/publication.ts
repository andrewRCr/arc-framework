/** the change request a run publishes to: kept as the grant's own once the run has it, and what suspends the grant where the host shows another */
import type { AutonomyGrant } from "../store/kinds/autonomy/index.js";
import { logEntry } from "./grant-change.js";
import { withRunLog, writeRunLog, type OpenRunLog, type RunLogInput } from "./run-log.js";
import { refuseChanged, type RunRefusal } from "./run-refusal.js";

/**
 * the grant with the change request its run opened or found open. that is no change to it, so its ID and its generation stay
 * @returns the grant to store, or null where it names a request already
 */
export function withChangeRequest(grant: AutonomyGrant, changeRequest: number): AutonomyGrant | null {
  const { coordinates } = grant, { publication } = coordinates;
  return publication.changeRequest === null ? { ...grant, coordinates: { ...coordinates, publication: { ...publication, changeRequest } } } : null;
}

/** what came of storing a run's change request. a grant that has ended names nothing any more */
export type ChangeRequestKept = { readonly outcome: "kept" | "ended" } | RunRefusal;

/**
 * store the change request that a run has just opened, for an act that was logged before the request had a number. the log
 * has its entry already, so this adds none
 * @param of.grant - the ID of the grant that released the act
 */
export async function keepChangeRequest(input: RunLogInput, { grant: id, changeRequest }: { readonly grant: string; readonly changeRequest: number }): Promise<ChangeRequestKept> {
  return withRunLog<ChangeRequestKept>(input, async (open, bound) => {
    const { errand, standing, text } = open;
    // a grant written over two versions would settle them, which only a person's answer does
    if (standing.state === "in-conflict") return { outcome: "refused", reason: "in-conflict", condition: standing.condition, remedy: standing.remedy, errand };
    const grant = standingGrant(open, id), next = grant === null ? null : withChangeRequest(grant, changeRequest);
    if (grant === null || text === null) return { outcome: "ended" };
    if (next === null) return { outcome: "kept" };
    const wrote = await writeRunLog(bound, open, { log: text, grant: next }, "publish");
    return wrote === "written" ? { outcome: "kept" } : wrote;
  });
}

/**
 * log that what the host shows suspends the grant. no record in a clone holds the number of the branch's request, or whose
 * branch another one is from, so only a command that has asked the host can find this
 * @param found.verb - the command that found it
 * @param found.reason - what it found, which the next ask shows the person
 */
export async function suspendByPublication(input: RunLogInput, { grant: id, verb, reason }: { readonly grant: string; readonly verb: string; readonly reason: string }):
Promise<{ readonly outcome: "suspended"; readonly entry: string } | RunRefusal> {
  return withRunLog<{ readonly outcome: "suspended"; readonly entry: string } | RunRefusal>(input, async (open, bound) => {
    if (standingGrant(open, id) === null) return refuseChanged(open.errand);
    const { id: entry, log } = logEntry(open.text, { type: "change", kind: "suspended", grant: id, verb, reason, coordinates: ["publication"] }, { at: bound.now(), random: bound.random });
    const wrote = await writeRunLog(bound, open, { log }, "publish");
    return wrote === "written" ? { outcome: "suspended", entry } : wrote;
  });
}

/** the grant by its ID where it is the stored one and nothing has ended it, or null */
function standingGrant({ standing: { records: { grant } }, facts: { endedGrants } }: OpenRunLog, id: string): AutonomyGrant | null {
  return grant.status === "whole" && grant.grant.id === id && !endedGrants.includes(id) ? grant.grant : null;
}
