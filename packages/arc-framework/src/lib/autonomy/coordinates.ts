/** which of the things a grant was given for have changed, by what a clone finds for each of them now */
import type { AutonomyCeiling } from "../config/autonomy-ceiling.js";
import { getArcConfigField } from "../config/schema.js";
import { canonicalize } from "../kernel/canonical/canonical-json.js";
import type { AutonomyGrant } from "../store/kinds/autonomy/index.js";
import { SUSPENDING_SETTINGS, SUSPENDING_TERMS, type AutonomyCoordinate, type ErrandGrantTerms, type SuspendingTermName } from "./terms.js";

/** each thing that can suspend a grant, in words that stand in a list */
export const COORDINATE_NAMES: Readonly<Record<AutonomyCoordinate, string>> = {
  owner: "the Errand's owner", concern: "its concern", publication: "where it publishes", "review-sources": "who reviews it",
  ceiling: "the project's autonomy.ceiling", protection: "the project's branch.protection",
};

/** where a change is published. a remote that names no repository publishes to none */
export interface PublicationPlace { readonly repository: string | null; readonly baseBranch: string }

/** an open Errand, and the project around it, as one clone finds them now. none of it is read from the host */
export interface LiveErrand {
  readonly claimId: string;
  /** null where the Errand's record names none */
  readonly owner: string | null;
  readonly intent: string;
  /** each entry of the description with its version, in the order the description has them */
  readonly description: readonly { readonly entry: string | null; readonly version: string }[];
  /** the repository of the clone's remote */
  readonly repository: string | null;
  /** where the change request goes that the Errand's record names, or null where it names none. no record gives its number */
  readonly changeRequest: PublicationPlace | null;
  /** null where the project's configuration can't be read, which the ceiling says */
  readonly settings: { readonly baseBranch: string; /** null where the setting is no list */ readonly reviewSources: readonly string[] | null } | null;
  readonly ceiling: AutonomyCeiling;
  readonly protection: string;
}

/** what is compared of a grant. a start has it before the Errand has the grant itself */
export type ComparedGrant = ErrandGrantTerms & Pick<AutonomyGrant, "level">;

/**
 * what each suspending term would hold if the grant were given now, in the form the grant holds it. a value that nothing
 * in this clone can say is the grant's own, so that it reads as no change
 */
const LIVE_TERMS: { readonly [Name in SuspendingTermName]: (live: LiveErrand, grant: ComparedGrant) => unknown } = {
  owner: ({ owner }) => owner,
  concern: ({ intent, description }, { source, coordinates: { concern } }) => ({
    // a start's grant keeps the text of its entry as approved, which no record holds afterwards: the entry's version stands for it
    text: source === null ? intent : concern.text,
    // a sync can leave the entries in another order
    description: sameEntries(description, concern.description) ? concern.description : description }),
  publication: ({ repository, settings, changeRequest }, { coordinates: { publication } }) => {
    const next = { repository, baseBranch: settings?.baseBranch ?? publication.baseBranch };
    const moved = [next, changeRequest].find(place => place !== null && !samePlace(place, publication));
    return { ...publication, ...moved };
  },
  "review-sources": ({ settings }, { coordinates: { reviewSources } }) => settings === null ? reviewSources : settings.reviewSources,
};

// from the lowest level up
const LEVELS: readonly string[] = getArcConfigField("autonomy.ceiling").policy.values;

/** whether each setting still allows the grant */
const SETTINGS_ALLOW: { readonly [Name in (typeof SUSPENDING_SETTINGS)[number]]: (live: LiveErrand, grant: ComparedGrant) => boolean } = {
  ceiling: ({ ceiling }, { level }) => ceiling.state === "level" && LEVELS.indexOf(ceiling.level) >= LEVELS.indexOf(level),
  protection: ({ protection }) => protection === "full",
};

/**
 * name each thing whose change suspends the grant and that has changed
 * @returns the names, in the order `AUTONOMY_COORDINATES` has them
 */
export function changedCoordinates(grant: ComparedGrant, live: LiveErrand): AutonomyCoordinate[] {
  return [
    ...SUSPENDING_TERMS.filter(({ name, read }) => canonicalize(read(grant)) !== canonicalize(LIVE_TERMS[name](live, grant))).map(({ name }) => name),
    ...SUSPENDING_SETTINGS.filter(name => !SETTINGS_ALLOW[name](live, grant)),
  ];
}

type Entries = LiveErrand["description"];
function sameEntries(now: Entries, given: Entries): boolean {
  return now.length === given.length && given.every(({ entry, version }) => now.some(other => other.entry === entry && other.version === version));
}

/** a repository's name counts in any letter case, as a host takes it */
function samePlace(place: PublicationPlace, given: PublicationPlace): boolean {
  return place.repository?.toLowerCase() === given.repository?.toLowerCase() && place.baseBranch === given.baseBranch;
}
