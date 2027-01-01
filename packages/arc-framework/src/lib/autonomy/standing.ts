/** whether a grant is in force, by what its record, its run's log and the clone say, ranked in one place */
import type { AutonomyGrant, StoredAutonomyGrant } from "../store/kinds/autonomy/index.js";
import type { Remedy } from "../store/refusal.js";
import { changedCoordinates, type LiveErrand } from "./coordinates.js";
import type { AutonomyLogFacts, AutonomyLogReading, LoggedSuspension } from "./log-reading.js";
import type { AutonomyCoordinate } from "./terms.js";

/**
 * what has become of a work item's grant, which every clone that holds the same records reads alike. only one that is in
 * force releases anything, and each of the last three holds every act until a person answers
 */
export type GrantState =
  | {
    readonly state: "none";
    /** no record holds one, the log ends it, or the claim it was given for is not one of an open Errand now */
    readonly because: "no-record" | "ended" | "claim-not-live";
  }
  | { readonly state: "in-force" }
  | {
    readonly state: "suspended";
    /** what differs now. it is empty where everything is back as it was and only a logged suspension still stands */
    readonly changed: readonly AutonomyCoordinate[];
    /** each suspension of this grant already in the log that no resume has named */
    readonly logged: readonly LoggedSuspension[];
  }
  | { readonly state: "in-conflict" | "unreadable"; readonly condition: string; /** how to go on */ readonly remedy: Remedy };

/** the one answer about a grant that every surface asks for */
export type AutonomyStanding = GrantState & {
  /** the clone the grant names, and whether it is this one. null where no grant stands or none can be read */
  readonly run: { readonly clone: string; readonly here: boolean } | null;
  /** what the log says is owed, whatever has become of the grant */
  readonly owed: AutonomyLogReading;
  /**
   * the generation an act in this clone can run under. it is null wherever the grant releases nothing here: in any state
   * but in force, in another clone, and while the log holds an entry this build does not know. an unanswered stop still
   * holds what this would release
   */
  readonly release: { readonly generation: string } | null;
};

/** what an answer is ranked from, all of it read already */
export interface StandingEvidence {
  readonly grant: StoredAutonomyGrant;
  readonly owed: AutonomyLogReading;
  /** null where the work item has no open Errand, or where the records alone decide */
  readonly live: LiveErrand | null;
  /** the ID this clone keeps for the configured identity, or null where it keeps none */
  readonly cloneId: string | null;
}

/**
 * settle what the two records alone decide, before anything else is read
 * @returns the state, or the grant whose state the open Errand and the project decide
 */
export function settleByRecords(grant: StoredAutonomyGrant, owed: AutonomyLogReading): GrantState | { readonly state: "undecided"; readonly grant: AutonomyGrant } {
  if (grant.status === "none") return { state: "none", because: "no-record" };
  if (grant.status === "unreadable") return { state: "unreadable", condition: grant.condition, remedy: grant.remedy };
  if (grant.conflicts.length > 0) return { state: "in-conflict", condition: "Two versions of the autonomy grant stand, since two clones changed it between syncs.",
    // one clone can take a new approval as it is, and any other has to ask for the run to come to it
    remedy: { text: `To approve the run again, run arc autonomy set merge-ready in the clone ${grant.grant.clone}, or arc autonomy set merge-ready --move in another. `
      + "To end it, run arc autonomy set task in any clone. Each of them settles the conflict." } };
  return knownFacts(owed).endedGrants.includes(grant.grant.id) ? { state: "none", because: "ended" } : { state: "undecided", grant: grant.grant };
}

/** rank what the evidence says into one answer */
export function rankStanding({ grant, owed, live, cloneId }: StandingEvidence): AutonomyStanding {
  const settled = settleByRecords(grant, owed), state = settled.state === "undecided" ? compareLive(settled.grant, owed, live) : settled;
  if (grant.status !== "whole" || state.state === "none") return { ...state, run: null, owed, release: null };
  const { clone, generation } = grant.grant, here = clone === cloneId;
  return { ...state, run: { clone, here }, owed, release: state.state === "in-force" && here && owed.status === "whole" ? { generation } : null };
}

function compareLive(grant: AutonomyGrant, owed: AutonomyLogReading, live: LiveErrand | null): GrantState {
  if (live?.claimId !== grant.subject.claimId) return { state: "none", because: "claim-not-live" };
  const changed = changedCoordinates(grant, live), logged = knownFacts(owed).openSuspensions.filter(suspension => suspension.grant === grant.id);
  return changed.length === 0 && logged.length === 0 ? { state: "in-force" } : { state: "suspended", changed, logged };
}

/**
 * what the entries this build knows say, whatever else the log holds. an entry it does not know could end the grant too, so
 * a caller may only take away by these, or say what is owed
 */
export function knownFacts(owed: AutonomyLogReading): AutonomyLogFacts { return owed.status === "whole" ? owed : owed.known; }
