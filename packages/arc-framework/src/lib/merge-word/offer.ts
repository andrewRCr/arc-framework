/** whether a person can approve this Errand's merge ahead of time here and, where they can't, the one reason why */
import type { MergeMethodResolveResult } from "../../scripts/review-gate/merge-method.js";
import { matchesGlob } from "../change-facts.js";
import type { ChangeRangeResult } from "../merge-given-ahead/change-range.js";
import type { GivenAheadSettings } from "../merge-given-ahead/settings.js";
import type { StoreRemoteRoles } from "../store/create.js";
import type { OwnerIdentity, RecordObservation } from "../store/index.js";
import type { LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import { readErrandLog } from "./errand-log-read.js";

/** why no approval is offered. each code belongs to one read, and also stands for that read having failed, where no other does. */
export type WordOfferStop =
  /** the checkout does not hold this Errand on its own branch, or the project leaves no merge here to approve ahead */
  | "claim-not-held"
  /** the base branch's own settings leave the step off */
  | "step-off"
  /** whether the step is on can't be told */
  | "settings-unread"
  /** this clone's state has a source or a publisher beside the clone's own, or a layout that is half moved */
  | "state-not-own"
  /** the log can't be read whole, or another clone has written an approval or an ending in it */
  | "log-not-usable"
  /** the log holds an entry this build doesn't know, which can be the record of a granted run */
  | "log-unknown-entry"
  | "review-not-on"
  /** the change touches an excluded path, is over the line limit or can't be measured */
  | "change-not-allowed"
  /** the base branch requires no check, or the configured merge method is not one it takes */
  | "rules-not-met"
  | "host-unread";

/** the Errand a checkout's claim names, by its stored record */
export interface HeldErrand { readonly slug: string; readonly claimId: string; readonly branch: string; readonly workItem: OwnerIdentity }

/** the base branch's copy of the settings, at the commit this clone last fetched */
export interface BaseCopy { readonly branch: string; readonly commit: string; readonly settings: GivenAheadSettings }

type MethodAnswer<State> = Extract<MergeMethodResolveResult, { state: State }>;

/** the seven reads an offer rests on, in the order they are made. each reads, and judges nothing. */
export interface WordOfferReads {
  /** what the checkout has out and claims, and how the project protects its base branch and keeps its state */
  readonly checkout: () => Promise<{ readonly stateOffBranch: boolean; readonly protection: string; readonly branch: string | null; readonly errand: HeldErrand | null }>;
  readonly baseCopy: () => Promise<BaseCopy>;
  /** the role each remote has for ARC's state, and what the store finds wrong with them */
  readonly remotes: () => Promise<StoreRemoteRoles>;
  /** the Errand's log as an append can name it, and this clone's ID */
  readonly log: (errand: HeldErrand) => Promise<{ readonly clone: string; readonly content: string | null; readonly observed: RecordObservation }>;
  readonly reviewSources: () => Promise<readonly string[]>;
  readonly change: (base: BaseCopy) => Promise<ChangeRangeResult>;
  /** the checks the base branch requires, and the configured merge method against its rules */
  readonly host: (baseBranch: string) => Promise<{
    readonly requiredChecks: readonly string[];
    readonly method: Pick<MethodAnswer<"validated">, "state" | "method" | "policyFingerprint">
      | Pick<MethodAnswer<"blocked">, "state" | "reason" | "detail"> & { readonly remedy: { readonly text: string } };
  }>;
}

type Answer<Read extends keyof WordOfferReads> = Awaited<ReturnType<WordOfferReads[Read]>>;
type Terms = Omit<Extract<GivenAheadSettings, { state: "on" }>, "state">;

/** an approval can be given ahead, with what storing one takes, so that nothing here has to be read again for it */
export interface WordOffered {
  readonly status: "offered";
  readonly errand: HeldErrand;
  readonly base: string;
  readonly method: MethodAnswer<"validated">["method"];
  readonly policy: MethodAnswer<"validated">["policyFingerprint"];
  /** the excluded paths and the line limit, with the digest that names both */
  readonly terms: Terms;
  readonly clone: string;
  /** the log's entries, and the log as they were read from it, in the form an append is bound to */
  readonly log: { readonly entries: readonly LoggedEntry[]; readonly observed: RecordObservation };
  /** how many paths the change touches and how many lines it changes */
  readonly change: { readonly paths: number; readonly lines: number };
}

/** no approval can be given ahead, for one reason, as a code and as a sentence for a person */
export interface WordNotOffered { readonly status: "not-offered"; readonly code: WordOfferStop; readonly reason: string }

type Judged<Passed> = { readonly passed: Passed } | WordNotOffered;

/**
 * read whether the merge of an Errand can be approved ahead of time in this checkout
 *
 * the reads run one after another, and the first that fails ends them, so the host is asked last and only where
 * everything local allows an offer. nothing is decided about a merge, which reads every condition again.
 * @param slug - the Errand asked about
 * @param reads - the seven reads
 * @returns the offer, or the first reason there is none. a read that throws is such a reason too.
 */
export async function readWordOffer(slug: string, reads: WordOfferReads): Promise<WordOffered | WordNotOffered> {
  const errand = await pass("claim-not-held", "What this checkout holds", reads.checkout, held => judgeCheckout(slug, held));
  if (!("passed" in errand)) return errand;
  const base = await pass("settings-unread", "The base branch's settings", reads.baseCopy, judgeSettings);
  if (!("passed" in base)) return base;
  const remotes = await pass("state-not-own", "Where this clone's ARC state comes from", reads.remotes, judgeRemotes);
  if (!("passed" in remotes)) return remotes;
  const log = await pass("log-not-usable", "The Errand's log", () => reads.log(errand.passed), judgeLog);
  if (!("passed" in log)) return log;
  const review = await pass("review-not-on", "Whether review is on", reads.reviewSources, judgeReview);
  if (!("passed" in review)) return review;
  const { copy, terms } = base.passed;
  const change = await pass("change-not-allowed", "The change", () => reads.change(copy), read => judgeChange(read, copy.branch, terms));
  if (!("passed" in change)) return change;
  const host = await pass("host-unread", "The host's rules", () => reads.host(copy.branch), rules => judgeHost(rules, copy.branch));
  if (!("passed" in host)) return host;
  return { status: "offered", errand: errand.passed, base: copy.branch, ...host.passed, terms, ...log.passed, change: change.passed };
}

/** make one read and judge it. a failure of either stops the offer under the read's own code. */
async function pass<Read, Passed>(code: WordOfferStop, subject: string, read: () => Promise<Read>, judge: (answer: Read) => Judged<Passed>): Promise<Judged<Passed>> {
  try { return judge(await read()); }
  catch (error) { return stop(code, `${subject} could not be read. ${error instanceof Error ? error.message : String(error)}`); }
}

function stop(code: WordOfferStop, reason: string): WordNotOffered {
  return { status: "not-offered", code, reason };
}

function judgeCheckout(slug: string, { stateOffBranch, protection, branch, errand }: Answer<"checkout">): Judged<HeldErrand> {
  if (!stateOffBranch) return stop("claim-not-held", "This project keeps ARC's state on its branches, where an approval would move the head it is for.");
  if (protection !== "full") return stop("claim-not-held", `branch.protection is '${protection}', and an Errand has a merge to approve only under 'full'.`);
  if (errand === null) return stop("claim-not-held", `This checkout holds no Errand. Run this in the checkout of ${slug}.`);
  if (errand.slug !== slug) return stop("claim-not-held", `This checkout holds the Errand ${errand.slug}, not ${slug}.`);
  return branch === errand.branch ? { passed: errand }
    : stop("claim-not-held", `This checkout is on ${branch ?? "no branch"}, not on the Errand's own branch ${errand.branch}.`);
}

function judgeSettings(copy: BaseCopy): Judged<{ readonly copy: BaseCopy; readonly terms: Terms }> {
  const { settings } = copy;
  if (settings.state === "unread") return stop("settings-unread", settings.reason);
  if (settings.state === "off") return stop("step-off", `Approving a merge ahead is off on ${copy.branch}: ${settings.reason}.`);
  const { excludedPaths, maxLines, termsDigest } = settings;
  return { passed: { copy, terms: { excludedPaths, maxLines, termsDigest } } };
}

/** take a clone that reads ARC's state from nowhere but its own publisher, where the store finds nothing wrong with its roles */
function judgeRemotes({ remotes, stop: stopped }: Answer<"remotes">): Judged<true> {
  if (stopped !== null) {
    const competing = stopped.status === "designation-ambiguous" ? `${stopped.remotes.join(" and ")} each publish this clone's ARC state. ` : "";
    return stop("state-not-own", `${"condition" in stopped ? `${stopped.condition} ` : competing}${stopped.remedy.text}`);
  }
  const sources = remotes.filter(({ role }) => role === "read").map(({ name }) => name), publisher = remotes.find(({ role }) => role === "push");
  if (sources.length === 0) return { passed: true };
  return stop("state-not-own", `This clone takes ARC's state from ${sources.join(" and ")}${publisher === undefined ? "" : `, beside its own publisher ${publisher.name}`}. `
    + "An approval given ahead needs a clone that takes it from its own publisher alone.");
}

function judgeLog({ clone, content, observed }: Answer<"log">): Judged<Pick<WordOffered, "clone" | "log">> {
  const unusable = (reason: string) => stop("log-not-usable", `The Errand's log ${reason}`);
  if (observed.expected !== null && observed.expected.conflicts.length > 0) return unusable("has an open conflict. Resolve it first.");
  const reading = readErrandLog(content);
  if (reading.status === "unreadable") return unusable(`can't be read. ${reading.reason}`);
  const [malformed] = reading.malformed, [unknown] = reading.unknown;
  if (malformed !== undefined) return unusable(`holds an entry that can't be read. ${malformed.reason}`);
  if (unknown !== undefined) return stop("log-unknown-entry", `The Errand's log holds an entry this version of ARC does not know${unknown.id === null ? "" : ` (${unknown.id})`}.`);
  const foreign = reading.entries.find(entry => entry.type === "merge-word" && entry.clone !== clone);
  if (foreign !== undefined) return unusable(`holds an approval or an ending from another copy of the repository or another identity (${foreign.id}).`);
  return { passed: { clone, log: { entries: reading.entries, observed } } };
}

function judgeReview(sources: readonly string[]): Judged<true> {
  return sources.length > 0 ? { passed: true }
    : stop("review-not-on", "Review is off for this project, since review.standard_sources is empty, so no review would stand in for a look at the merge.");
}

function judgeChange(read: ChangeRangeResult, baseBranch: string, { excludedPaths, maxLines }: Terms): Judged<WordOffered["change"]> {
  const refused = (reason: string) => stop("change-not-allowed", reason);
  if (read.kind === "no-single-merge-base") return refused(read.reason === "unrelated"
    ? `The Errand's branch shares no commit with ${baseBranch}, so its change can't be read.`
    : `The Errand's branch has more than one merge base with ${baseBranch}, so its change can't be read as one. Merge ${baseBranch} in first.`);
  for (const path of read.paths) {
    const pattern = excludedPaths.find(glob => matchesGlob(path, glob));
    if (pattern !== undefined) return refused(`The change touches ${path}, which merge.given_ahead_excluded_paths names with '${pattern}'.`);
  }
  if (read.size.kind === "unknown") return refused(read.size.reason === "uncounted-text"
    ? "The change's size is not known, since Git gives no line count for one of its text files."
    : `The change's size is not known (${read.size.reason}).`);
  const { lines } = read.size.metrics;
  return lines <= maxLines ? { passed: { paths: read.paths.length, lines } }
    : refused(`The change takes ${lines} lines, and merge.given_ahead_max_lines is ${maxLines}.`);
}

function judgeHost({ requiredChecks, method }: Answer<"host">, baseBranch: string): Judged<Pick<WordOffered, "method" | "policy">> {
  // a rule that is not met stays so once the host can be read again, so it is the answer a person gets first
  if (requiredChecks.length === 0) return stop("rules-not-met", `${baseBranch} requires no check, so nothing would have to pass before the merge.`);
  if (method.state === "validated") return { passed: { method: method.method, policy: method.policyFingerprint } };
  return stop(method.reason === "policy-unreadable" ? "host-unread" : "rules-not-met",
    `The merge method can't be settled for ${baseBranch}. ${method.detail ?? method.remedy.text}`);
}
