/**
 * the terms a person's answer to a grant covers. one list drives what the person is shown, what is compared later and
 * what a start carries over, so no term is compared without being shown, or shown with the effect of a change left unsaid
 */
import type { AutonomyGrant, EntryGrant } from "../store/kinds/autonomy/index.js";

/**
 * what a change to a term does to a grant already given: `no-grant`, work that differs has none; `suspends`, nothing is
 * released until a person answers; `cap`, the lower of the term and the current setting applies; `fixed`, no later build
 * or setting adds to it; `measures-run`, the run is held to it as it stands; `not-compared`, nothing, since no other
 * record holds what it would be compared with
 */
export type GrantTermChange = "no-grant" | "suspends" | "cap" | "fixed" | "measures-run" | "not-compared";

type TermMember = "source" | "plan" | "acts" | "coordinates" | "chosenReviewSource" | "passCeiling";
/** the members of an Errand's grant that its terms are read from, which are settled before there is a grant */
export type ErrandGrantTerms = Pick<AutonomyGrant, "subject" | TermMember>;
/** the members of a queue entry's grant that its terms are read from */
export type EntryGrantTerms = Pick<EntryGrant, TermMember>;

/** one term: its name, what a change to it does, and its value in a grant, be it an Errand's or a queue entry's */
export interface GrantTerm {
  readonly name: string;
  readonly change: GrantTermChange;
  readonly read: (grant: ErrandGrantTerms | EntryGrantTerms) => unknown;
}

/** every term of a grant, in the order a person is shown them */
export const GRANT_TERMS = [
  // an entry waiting in the queue has no claim yet, so the entry alone names the work
  { name: "work", change: "no-grant", read: grant => "subject" in grant
    ? { uid: grant.subject.uid, claimId: grant.subject.claimId, entries: grant.source } : { entries: grant.source } },
  { name: "owner", change: "suspends", read: ({ coordinates }) => coordinates.owner },
  { name: "concern", change: "suspends", read: ({ coordinates }) => coordinates.concern },
  { name: "plan", change: "measures-run", read: ({ plan }) => plan },
  { name: "acts", change: "fixed", read: ({ acts }) => acts },
  { name: "publication", change: "suspends", read: ({ coordinates }) => coordinates.publication },
  { name: "review-sources", change: "suspends", read: ({ coordinates }) => coordinates.reviewSources },
  { name: "chosen-review-source", change: "not-compared", read: ({ chosenReviewSource }) => chosenReviewSource },
  { name: "pass-ceiling", change: "cap", read: ({ passCeiling }) => passCeiling },
] as const satisfies readonly GrantTerm[];

/** the name of a term, so a surface that words each one can be held to all of them */
export type GrantTermName = (typeof GRANT_TERMS)[number]["name"];

type SuspendingTerm = Extract<(typeof GRANT_TERMS)[number], { readonly change: "suspends" }>;
/** the name of a term whose change suspends a grant */
export type SuspendingTermName = SuspendingTerm["name"];

/** the terms whose change suspends a grant, and no other */
export const SUSPENDING_TERMS: readonly SuspendingTerm[] = GRANT_TERMS.filter((term): term is SuspendingTerm => term.change === "suspends");

/** the two project settings that suspend a grant too. no grant holds either, since each is read as it stands now */
export const SUSPENDING_SETTINGS = ["ceiling", "protection"] as const;

/** the name of everything whose change suspends a grant, as an answer about one and a logged suspension both give it */
export const AUTONOMY_COORDINATES: readonly (SuspendingTermName | (typeof SUSPENDING_SETTINGS)[number])[]
  = [...SUSPENDING_TERMS.map(({ name }) => name), ...SUSPENDING_SETTINGS];
/** one of those names */
export type AutonomyCoordinate = (typeof AUTONOMY_COORDINATES)[number];

type GrantMember = keyof AutonomyGrant | `subject.${keyof AutonomyGrant["subject"]}`;

/** what a grant stores that is no term: a member is named here or read by a term above */
export const GRANT_MEMBERS_NO_TERM = [
  // the record, and the run it is for
  "formatVersion", "id", "spanStart", "clone", "generation",
  // how the answer was given, and the text that showed the terms
  "giver", "confirmation",
  // names for a reader: the UID and the claim bind the work, and the acts are the authority
  "subject.kind", "subject.slug", "level",
] as const satisfies readonly GrantMember[];
