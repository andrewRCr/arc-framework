/**
 * the text a person answers to give a grant, the terms it shows and the ID their answer names, all from values already
 * read. each term is shown by words of its own, so none is stored that the person did not see
 */
import { REVIEW_SOURCE_CAPABILITIES, runsOnlyOnPullRequest, sourceAwaitingPullRequest } from "../../scripts/review-gate/policy/review-source-eligibility.js";
import { COMMIT_INTERLOCK_GIT_CONFIG_KEY, PUSH_INTERLOCK_GIT_CONFIG_KEY } from "../config/resolved-settings.js";
import { canonicalDigest, type CanonicalDigest } from "../kernel/canonical/canonical-json.js";
import type { Slug } from "../kernel/schema/slug.js";
import type { RecordReference } from "../store/identity.js";
import { GRANT_ACTS, type AutonomyGrant } from "../store/kinds/autonomy/index.js";
import { decideAutonomyRelease, describeAutonomyLevel, type LevelRuleFacts } from "./level-rule.js";
import { quoteBlock, quoteLine } from "./quoted.js";
import { GRANT_TERMS, SUSPENDING_TERMS, type AutonomyCoordinate, type EntryGrantTerms, type ErrandGrantTerms, type GrantTermName } from "./terms.js";

/** an inbox entry as the person is shown it */
export interface ShownEntry { readonly entry: string; readonly version: string; readonly title: string; /** the whole entry as stored */ readonly text: string }

/** an open Errand that a run is asked for */
export interface ErrandToConfirm {
  readonly kind: "errand";
  readonly slug: Slug;
  readonly uid: string;
  readonly claimId: string;
  readonly intent: string;
  /** the entries of its description */
  readonly description: readonly ShownEntry[];
  readonly plan: string | null;
  /** whether its record says that a change request is open. no record gives the number */
  readonly changeRequestOpen: boolean;
  readonly standing: GrantToReplace | null;
}

/** the grant that stands on an Errand, which a yes replaces */
export interface GrantToReplace {
  readonly generation: string;
  /** whether a sync left two versions of it */
  readonly inConflict: boolean;
  /** what it was given for */
  readonly given: Pick<AutonomyGrant, "source" | "coordinates">;
  /** which of those, or of the project's settings, are not as they were */
  readonly changed: readonly AutonomyCoordinate[];
  /** the clone that has the run and the one a yes moves it to, or null where the run stays */
  readonly move: { readonly from: string; readonly to: string } | null;
}

/** queue entries that a run is asked for, each of which starts as an Errand of its own */
export interface EntriesToConfirm { readonly kind: "entries"; readonly entries: readonly [EntryToConfirm, ...EntryToConfirm[]] }

/** a queue entry that a run is asked for, with the approval of it that a yes replaces */
export interface EntryToConfirm extends ShownEntry { readonly standing: EntryGrantToReplace | null }

/** the approval that stands on a queue entry, or what a clash between clones left of it */
export interface EntryGrantToReplace {
  /** null where the clash left no approval beside it */
  readonly version: string | null;
  /** the clashes over it. any one of them means that a sync left two versions */
  readonly conflicts: readonly RecordReference[];
}

/** what every grant of one answer shares, as the project and this machine have it now */
export interface RunToConfirm {
  readonly owner: Slug;
  readonly repository: string;
  readonly baseBranch: string;
  /** the configured sources, in their order. none means that review is switched off */
  readonly reviewSources: readonly string[];
  readonly chosenReviewSource: string | null;
  readonly passCeiling: number;
  /** the ceiling and the two settings, which say what is held */
  readonly settings: Omit<LevelRuleFacts, "level">;
}

/** what a person is asked, and what is stored once they have said yes to it */
export interface Confirmation<Terms> { readonly id: CanonicalDigest; readonly text: string; readonly terms: Terms }

/** compose what a person answers to give one open Errand a run */
export function composeConfirmation(work: ErrandToConfirm, run: RunToConfirm): Confirmation<ErrandGrantTerms>;
/** compose what a person answers to give each of several queue entries a run. the terms are in the entries' order */
export function composeConfirmation(work: EntriesToConfirm, run: RunToConfirm): Confirmation<readonly EntryGrantTerms[]>;
export function composeConfirmation(work: ErrandToConfirm | EntriesToConfirm, run: RunToConfirm): Confirmation<ErrandGrantTerms | readonly EntryGrantTerms[]> {
  if (work.kind === "errand") {
    const terms = errandTerms(work, run);
    return { ...confirm([terms], { work, run }, work.standing?.generation ?? null), terms };
  }
  const terms = work.entries.map(entry => entryTerms(entry, run));
  return { ...confirm(terms, { work, run }, work.entries.map(({ standing }) => standing)), terms };
}

function errandTerms({ slug, uid, claimId, intent, description, plan }: ErrandToConfirm, run: RunToConfirm): ErrandGrantTerms {
  const concern = { text: intent, description: description.map(({ entry, version }) => ({ entry, version })) };
  return { ...sharedTerms(run), subject: { kind: "errand", slug, uid, claimId }, plan, source: null, coordinates: { ...sharedCoordinates(run), concern } };
}

function entryTerms({ entry, version, text }: ShownEntry, run: RunToConfirm): EntryGrantTerms {
  return { ...sharedTerms(run), plan: null, source: [{ entry, version }], coordinates: { ...sharedCoordinates(run), concern: { text } } };
}

function sharedTerms({ chosenReviewSource, passCeiling }: RunToConfirm) { return { acts: [...GRANT_ACTS], chosenReviewSource, passCeiling }; }
// no record in a clone holds a change request's number, so none is given here
function sharedCoordinates({ owner, repository, baseBranch, reviewSources }: RunToConfirm) {
  return { owner, publication: { repository, baseBranch, changeRequest: null }, reviewSources: [...reviewSources] };
}

type Terms = ErrandGrantTerms | EntryGrantTerms;
/** what the words for a term can use beside the terms: names for a reader, and what is held now */
interface Shown { readonly work: ErrandToConfirm | EntriesToConfirm; readonly run: RunToConfirm }

/**
 * the ID covers the text, each term as `GRANT_TERMS` reads it, and what the answer would replace: an Errand's grant by its
 * generation, and an entry's by its version and the clashes over it
 */
function confirm(grants: readonly Terms[], shown: Shown, replaces: string | null | readonly (EntryGrantToReplace | null)[]): { id: CanonicalDigest; text: string } {
  const text = [
    openingWords(shown),
    ...GRANT_TERMS.map(({ name }) => { const { label, words } = TERM_WORDS[name]; return `**${label}.** ${words(grants, shown)}`; }),
    suspensionWords(), interlockWords(shown), STILL_ASKED, TRADE, ...changeWords(shown), ...moveWords(shown), ...replacementWords(shown), ...questionWords(shown),
  ].join("\n\n");
  const terms = grants.map(grant => Object.fromEntries(GRANT_TERMS.map(({ name, read }) => [name, read(grant)])));
  return { id: canonicalDigest({ text, terms, replaces }), text };
}

function openingWords({ work, run: { settings } }: Shown): string {
  const asked = work.kind === "errand" ? `${isMove(work) ? `moving the run of Errand \`${work.slug}\` to this clone, and on` : `a run of Errand \`${work.slug}\``} to its merge ask`
    : `a run of ${count(work.entries.length, "queued entry", "queued entries")}, each to its merge ask`;
  return `**For you to approve: ${asked}**\n\nLevel: ${describeAutonomyLevel({ ...settings, level: "merge-ready" })}.`;
}

interface TermWords { readonly label: string; readonly words: (grants: readonly Terms[], shown: Shown) => string }

/** the words for each term. one added to `GRANT_TERMS` does not compile until it has words here */
const TERM_WORDS: Readonly<Record<GrantTermName, TermWords>> = {
  work: { label: "The work", words: (_grants, { work }) => workWords(work) },
  owner: { label: "The owner", words: grants => `\`${first(grants).coordinates.owner}\`.` },
  concern: { label: "The concern", words: (_grants, { work }) => concernWords(work) },
  plan: { label: "The plan", words: grants => { const { plan } = first(grants);
    return plan === null ? "None comes with this run, so the run is held to the concern above." : `The run is held to this plan, and what reaches past it stops for you:\n\n${quoteBlock(plan)}`; } },
  acts: { label: "What can't be undone", words: grants => `A run does each of these with no further question, and no later version of ARC adds another:\n\n${
    first(grants).acts.map(act => `- ${ACT_WORDS[act]}`).join("\n")}` },
  publication: { label: "Where it publishes", words: publicationWords },
  "review-sources": { label: "Who reviews it", words: grants => reviewWords(first(grants).coordinates.reviewSources) },
  "chosen-review-source": { label: "A reviewer chosen for this run", words: grants => { const { chosenReviewSource } = first(grants);
    return chosenReviewSource === null ? "None." : `${quoteLine(chosenReviewSource)} reads the change first.`; } },
  "pass-ceiling": { label: "Complete passes", words: passCeilingWords },
};

/** what a person is shown a term as, so that every surface calls it the same */
export function termLabel(name: GrantTermName): string { return TERM_WORDS[name].label; }

const ACT_WORDS: Readonly<Record<AutonomyGrant["acts"][number], string>> = {
  publish: "Publication: it opens the change request, or puts the change before reviewers again.",
  review: "Review spend: it launches each review that the project's policy owes.",
};

function first(grants: readonly Terms[]): Terms {
  const [grant] = grants;
  if (grant === undefined) throw new Error("A confirmation needs work to confirm");
  return grant;
}

function count(number: number, one: string, many: string): string { return `${number} ${number === 1 ? one : many}`; }
function nameEntry({ entry, version }: ShownEntry): string { return `Entry \`${entry}\` at version \`${version}\``; }

function workWords(work: Shown["work"]): string {
  if (work.kind === "entries") return `Each of these runs as an Errand of its own. Your answer covers each at this version and no other.\n\n${
    work.entries.map(entry => `- ${nameEntry(entry)}, titled ${quoteLine(entry.title)}`).join("\n")}`;
  const { slug, uid, claimId, description } = work;
  const titled = description.length === 0 ? "" : `, titled ${description.map(({ title }) => quoteLine(title)).join(" and ")}`;
  return `Errand \`${slug}\`${titled}. Its UID is \`${uid}\`. Your answer covers its claim \`${claimId}\` and no other.`;
}

function concernWords(work: Shown["work"]): string {
  if (work.kind === "entries") return `Each entry as it stands, whole:\n\n${quoteEntries(work.entries)}`;
  const stated = `The Errand states it as:\n\n${quoteBlock(work.intent)}`;
  return work.description.length === 0 ? `${stated}\n\nIts description holds no inbox entry. Linking one is a change to the concern.`
    : `${stated}\n\nIts description holds ${count(work.description.length, "inbox entry", "inbox entries")}. Linking another is a change to the concern.\n\n${quoteEntries(work.description)}`;
}

function quoteEntries(entries: readonly ShownEntry[]): string { return entries.map(entry => `${nameEntry(entry)}:\n\n${quoteBlock(entry.text)}`).join("\n\n"); }

function publicationWords(grants: readonly Terms[], { work }: Shown): string {
  const { coordinates: { publication: { repository, baseBranch }, reviewSources }, chosenReviewSource } = first(grants);
  const request = work.kind === "errand" && work.changeRequestOpen ? "The Errand's record says that a change request is already open for that branch, and the run goes on in that one."
    : "The run opens a change request there, or goes on in the one already open for that branch.";
  return `To \`${repository}\`, into ${quoteLine(baseBranch)}, from the Errand's own branch. ${request} Your yes approves publication too, ${publicationTime(reviewSources, chosenReviewSource)}.`;
}

/** when the change goes out, by the source that reads it first */
function publicationTime(sources: readonly string[], chosen: string | null): string {
  if (sources.length === 0) return "with review off";
  const reading = chosen === null ? sources : [chosen];
  const hosted = sourceAwaitingPullRequest({ sources: reading, lane: "standard", scope: "whole-target", pullRequest: null });
  if (hosted !== undefined) return `before its review, since ${quoteLine(hosted)} reads the change request`;
  return knownSources(reading).length === 0 ? "once it is reviewed" : "once its local review is clean";
}

function knownSources(sources: readonly string[]): string[] { return sources.filter(source => Object.hasOwn(REVIEW_SOURCE_CAPABILITIES, source)); }

function reviewWords(sources: readonly string[]): string {
  if (sources.length === 0) return "Nobody will review this change, since this project has review switched off (`review.standard_sources` lists no source). So the run launches no review.";
  return `In the order \`review.standard_sources\` gives them: ${sources.map(quoteLine).join(", ")}. Whether review is required for this change is decided from the finished change. `
    + "Each approved fix gets a fresh read, and so does what a moved base changed, where that read is owed.";
}

function passCeilingWords(grants: readonly Terms[]): string {
  const { passCeiling, coordinates: { reviewSources } } = first(grants), most = `At most ${passCeiling}, as \`review.standard_max_passes\` has it now.`;
  if (reviewSources.length === 0) return `${most} With review off, the run spends none.`;
  return `${most} If the project lowers that, the lower one applies. The read of an approved fix, or of what a moved base changed, is not counted, unless only a hosted source can make it, `
    + `which takes a complete pass.${runsOnlyOnPullRequest(knownSources(reviewSources)) ? " Every source here is hosted, so each of those reads counts." : ""}`;
}

function suspensionWords(): string {
  const labels = SUSPENDING_TERMS.map(({ name }) => TERM_WORDS[name].label.toLowerCase());
  return `**What suspends the run.** A change to any of these stops everything until you answer: ${labels.join(", ")}. So does a project that lowers its \`autonomy.ceiling\` or its \`branch.protection\`.`;
}

const INTERLOCKS = [
  { act: "commit", name: "Commits", setting: COMMIT_INTERLOCK_GIT_CONFIG_KEY, then: "The run stops for your answer at each commit, then goes on." },
  { act: "push", name: "Pushes", setting: PUSH_INTERLOCK_GIT_CONFIG_KEY, then: "The run stops for your answer before it pushes, and publication waits with the push." },
] as const;
const UNUSABLE = { invalid: "is not valid", empty: "is empty", unreadable: "can't be read" } as const;

function interlockWords({ run: { settings } }: Shown): string {
  const lines = INTERLOCKS.map(({ act, name, setting, then }) => {
    const decision = decideAutonomyRelease(act, { ...settings, level: "merge-ready" });
    if (decision.state === "released") return `- ${name} go ahead with no further question.`;
    if (decision.state !== "held" || decision.by !== "setting") throw new Error(`A run to the merge ask hands over ${act}`);
    const cause = decision.cause === "unset" ? `\`${setting}\` is not set, and this version of ARC needs it set to release them`
      : `\`${decision.setting}\` ${decision.cause === "chosen" ? `is \`${decision.value}\`` : UNUSABLE[decision.cause]}`;
    return `- ${name} are held: ${cause}. ${then}`;
  });
  return `**Commits and pushes.** Both are part of the run, on the Errand's own branch. On this machine now:\n\n${lines.join("\n")}\n\n`
    + "Each commit and push goes by these settings as they are when it is made. So a change of settings, of machine or of ARC's version can release what is held now, with no further question to you.";
}

const STILL_ASKED = "**What still comes to you.** Review findings, any reply on the host, and the merge. So do a design call, a check the run can't get to pass, and anything that reaches past this text.";
const TRADE = "**What you trade.** You no longer see each step as it lands. Small undecided points are settled for now and shown to you at the next stop. A fact that only you know is caught there, after the commit.";

function isMove({ standing }: ErrandToConfirm): boolean { return standing !== null && standing.move !== null; }

/** what an Errand is for now, as the words for a change compare it */
type ConcernNow = Pick<ErrandToConfirm, "intent"> & { readonly description: readonly Pick<ShownEntry, "entry" | "version">[] };
/** what a grant that no longer fits was given for, by each thing that has changed. the parts above show what each is now */
const CHANGED_WORDS: Readonly<Record<AutonomyCoordinate, (given: GrantToReplace["given"], work: ConcernNow) => readonly string[]>> = {
  owner: ({ coordinates: { owner } }) => [`The owner was \`${owner}\`.`],
  concern: ({ source, coordinates: { concern } }, { intent, description }) => [
    ...concern.description.flatMap(({ entry, version }) => {
      const now = description.find(other => other.entry === entry);
      if (now === undefined) return [`Entry \`${entry}\` has left its description.`];
      return now.version === version ? [] : [`Entry \`${entry}\` has been edited. You approved it at version \`${version}\`.`];
    }),
    ...description.filter(({ entry }) => !concern.description.some(other => other.entry === entry)).map(({ entry }) => `Entry \`${entry}\` has been added to its description.`),
    // a grant that came with an entry keeps that entry's text here, which the Errand never stated
    ...source !== null || concern.text === intent ? [] : [`The Errand states its concern in other words now. You approved these:\n\n${quoteBlock(concern.text)}`],
  ],
  publication: ({ coordinates: { publication: { repository, baseBranch } } }) => [`It was to publish to \`${repository}\`, into ${quoteLine(baseBranch)}.`],
  "review-sources": ({ coordinates: { reviewSources } }) => [reviewSources.length === 0 ? "Nobody was to review it, since review was switched off."
    : `It was to be reviewed by ${reviewSources.map(quoteLine).join(", ")}.`],
  ceiling: () => ["The project has lowered its `autonomy.ceiling`."],
  protection: () => ["The project's `branch.protection` is no longer `full`."],
};

/** list what a grant was given for, of each thing that has changed since */
export function listChanges(given: GrantToReplace["given"], changed: readonly AutonomyCoordinate[], now: ConcernNow): string {
  return changed.flatMap(name => CHANGED_WORDS[name](given, now)).map(line => `- ${line}`).join("\n");
}

function changeWords({ work }: Shown): string[] {
  if (work.kind === "entries" || work.standing === null || work.standing.changed.length === 0) return [];
  const { given, changed } = work.standing;
  return [`**What has changed.** These are not as they were when the run was approved, and it holds until you answer:\n\n${listChanges(given, changed, work)}`];
}

function moveWords({ work }: Shown): string[] {
  const move = work.kind === "errand" ? work.standing?.move ?? null : null;
  return move === null ? [] : [`**The move.** The run goes from the clone \`${move.from}\` to this one, \`${move.to}\`. A yes takes the first to be finished with, so nobody is to go on with the run there. `
    + "What that clone has not synced can't be known here: a commit, a stop or a decision of the run may be missing. Whatever still arrives is kept, and a stop or a decision among it waits for your answer as any other does."];
}

function replacementWords({ work }: Shown): string[] {
  if (work.kind === "entries") return replacedEntryWords(work.entries);
  if (work.standing === null) return [];
  return [`**What this replaces.** ${work.standing.inConflict ? "Two versions of a grant stand on this Errand, since two clones changed it between syncs. A yes settles that, and puts this one in their place."
    : "A grant already stands on this Errand. A yes ends it and puts this one in its place."}`];
}

function replacedEntryWords(entries: EntriesToConfirm["entries"]): string[] {
  const lines = entries.flatMap(({ entry, standing }) => standing === null ? [] : [standing.conflicts.length > 0
    ? `Two versions of an approval stand on entry \`${entry}\`, since two clones changed it between syncs. A yes settles that, and puts this one in their place.`
    : `An approval already stands on entry \`${entry}\`. A yes ends it and puts this one in its place.`]);
  if (lines.length === 0) return [];
  return [`**What this replaces.**${lines.length === 1 ? ` ${lines.join("")}` : `\n\n${lines.map(line => `- ${line}`).join("\n")}`}`];
}

/** the alternative to a yes, and then the one question */
function questionWords({ work }: Shown): string[] {
  if (work.kind === "entries") return [work.entries.some(({ standing }) => standing !== null) ? "A no gives no new grant and leaves what stands as it is, and the entries stay in the queue."
    : "A no gives no grant, and the entries stay in the queue.", `**Do you approve ${work.entries.length === 1 ? "this run" : "these runs"} to the merge ask?**`];
  const stands = work.standing !== null, [run, on, through] = isMove(work) ? [`moving the run of \`${work.slug}\` to this clone,`, "and on to", "to follow it to"]
    : [`a run of \`${work.slug}\``, "to", "on it to"];
  return work.plan === null
    ? [stands ? "A no leaves what stands as it is." : "A no gives no grant, and the Errand keeps the stops it has now.", `**Do you approve ${run} ${on} its merge ask?**`]
    : [`You can also approve the plan alone. ${stands ? "That gives no new grant and ends what stands, and the Errand keeps the stops it has without one." : "That gives no grant, and the Errand keeps the stops it has without one."}`,
      `**Do you approve this plan, and ${run} ${through} the merge ask?**`];
}
