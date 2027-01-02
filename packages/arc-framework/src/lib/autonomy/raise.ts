/**
 * give an open Errand's grant once a person has answered for its exact text, in the clone that has the run or in one that
 * takes it over: read what the text needs, compare the ID, and write
 */
import { REVIEW_SOURCE_CAPABILITIES } from "../../scripts/review-gate/policy/review-source-eligibility.js";
import { readAutonomyCeiling } from "../config/autonomy-ceiling.js";
import { readGitConfigChoice, type GitConfigChoice } from "../config/resolve-override.js";
import { DEFAULT_COMMIT_INTERLOCK, DEFAULT_PUSH_INTERLOCK, readCommitInterlockChoice, readPushInterlockChoice, RELEASE_OPTED_IN_GIT_CONFIG_KEY,
  type ReleaseOptedIn } from "../config/resolved-settings.js";
import { getArcConfigField, type ConfigSettings } from "../config/schema.js";
import { readConfigSettings } from "../config/status-reader.js";
import type { GitExec } from "../git/exec.js";
import type { Slug } from "../kernel/schema/slug.js";
import { resolveReleaseRouting } from "../release/routing.js";
import type { Store } from "../store/contract.js";
import { AutonomyGrantSchema, replaceAutonomyGrant, type AutonomyGrant } from "../store/kinds/autonomy/index.js";
import { drawEntryId, matchInboxEntryTitle } from "../store/kinds/entry-fields.js";
import { composeConfirmation, type Confirmation, type ErrandToConfirm, type GrantToReplace, type RunToConfirm, type ShownEntry } from "./confirmation.js";
import { readErrandInHand, type HeldErrand } from "./errand-in-hand.js";
import { logEnds, logEntry, ownCloneId, readGrantsBeside } from "./grant-change.js";
import type { AutonomyLogFacts } from "./log-reading.js";
import { composePreflight, type Preflight, type UnusableSetting } from "./preflight.js";
import { readAutonomyStanding, readLiveErrand, type DescribedErrand, type ReadAutonomyStanding } from "./read-standing.js";
import { canResume, resumeErrandGrant, type PersonsWords, type ResumedRun } from "./resume.js";
import { refuse, refuseChanged, refuseElsewhere, refuseForStore, refuseMoveWithoutErrand, refuseUnreadable, refuseWithoutErrand, WHERE_LEVELS_APPLY as WHERE,
  type RunRefusal } from "./run-refusal.js";
import type { ErrandGrantTerms } from "./terms.js";

/** what a run is asked for with, and where */
export interface RaiseInput {
  readonly store: Store;
  readonly checkoutRoot: string;
  readonly exec: GitExec;
  readonly identity: Slug;
  /** the plan a person is to approve with the run, or null */
  readonly plan: string | null;
  /** the review source the person chose for this Errand alone, or null */
  readonly reviewSource: string | null;
  /** whether the run is to come here from the clone that has it, which the person says is finished with it */
  readonly move: boolean;
  /** the ID of the text the person answered, or null to be given the text */
  readonly confirm: string | null;
  readonly now: () => Date;
  readonly random: () => number;
}

/** what came of asking for a run */
export type RaiseResult = RunRefusal | ResumedRun
  | {
    readonly outcome: "confirmation-required";
    /** no answer was given, the one given is for another text, or a record changed between its check and the write */
    readonly because: "not-answered" | "text-changed" | "records-changed";
    readonly errand: HeldErrand;
    /** whether a grant stands already, which a yes replaces and a yes to the plan alone ends */
    readonly stands: boolean;
    readonly confirmation: Pick<Confirmation<unknown>, "id" | "text">;
    readonly preflight: Preflight;
  }
  | {
    readonly outcome: "applied";
    readonly errand: HeldErrand;
    readonly grant: AutonomyGrant;
    /** the ID of the grant this one replaced, or null */
    readonly replaced: string | null;
    /** the clone that had the run where this moved it, or null */
    readonly movedFrom: string | null;
    /** what is still owed an answer, which a new grant settles none of */
    readonly owed: AutonomyLogFacts;
  };

/** the command a log entry names as its cause */
const VERB = "arc autonomy set";

/** the answer a bare call logs. it brings no words of the person's, so this says only what was done */
const GO_ON: PersonsWords = { text: "Resumed with arc autonomy set merge-ready.", changedDirection: false, surprise: null };

/**
 * ask for a run of the Errand this checkout holds, or give it on an answer to the exact text. nothing is written but on
 * an answer that still matches, and then the grant and its log entries land together or not at all. a call that brings
 * nothing of its own lets a suspended run go on instead, where everything is as it was
 * @returns the text and its ID, the grant given or resumed, or why none can be. a failure of Git or of a file is thrown
 */
export async function raiseErrandGrant(input: RaiseInput): Promise<RaiseResult> {
  const bound: RaiseInput = { ...input, exec: (command, args, options) => input.exec(command, args, { ...options, cwd: input.checkoutRoot }) };
  const asked = await readQuestion(bound);
  if (asked.outcome === "refused") return asked;
  if (asked.outcome === "resumable") return resumeErrandGrant(asked, GO_ON, { ...bound, verb: VERB });
  if (input.confirm !== asked.confirmation.id) return ask(asked, input.confirm === null ? "not-answered" : "text-changed");
  const given = await give(asked, bound);
  if (given !== "records-changed") return given;
  // the answer was about what stood before, so what stands now is asked about and never written over
  const now = await readQuestion(bound);
  return now.outcome === "question" ? ask(now, "records-changed") : now.outcome === "refused" ? now : refuseChanged(now.errand);
}

interface Question {
  readonly outcome: "question";
  readonly errand: HeldErrand;
  readonly standing: ReadAutonomyStanding & { readonly owed: { readonly status: "whole" } };
  readonly move: GrantToReplace["move"];
  readonly confirmation: Confirmation<ErrandGrantTerms>;
  readonly preflight: Preflight;
}
type Resumable = { readonly outcome: "resumable" } & Pick<Question, "errand" | "standing">;

function ask({ errand, standing, confirmation: { id, text }, preflight }: Question, because: Extract<RaiseResult, { outcome: "confirmation-required" }>["because"]): RaiseResult {
  return { outcome: "confirmation-required", because, errand, stands: standing.state !== "none", confirmation: { id, text }, preflight };
}

/** the project's settings where they let a run be given */
export interface RunSettings { readonly settings: ConfigSettings; readonly ceiling: RunToConfirm["settings"]["ceiling"] }

/** read the project's settings, refusing where they let no run be given to an open Errand or a queue entry */
export async function readRunSettings(checkoutRoot: string): Promise<RunSettings | RunRefusal> {
  const ceiling = await readAutonomyCeiling(checkoutRoot), { settings } = await readConfigSettings(checkoutRoot);
  if (ceiling.state === "no-grant") return refuse("ceiling-unusable", `${ceiling.reason}.`, `Repair it, then retry. ${WHERE}`);
  if (ceiling.level !== "merge-ready") return refuse("ceiling", `This project's autonomy.ceiling is ${ceiling.level}, so it gives no run.`, `${WHERE} Work here keeps the stops it has.`);
  if (settings["branch.protection"] !== "full") return refuse("full-protection-required", `This project's branch.protection is ${settings["branch.protection"]}, so it gives no run.`,
    `${WHERE} Work here keeps the stops it has.`);
  return { settings, ceiling };
}

/** read everything the text shows, refusing wherever no answer could give a run, and asking nothing where none is needed */
async function readQuestion(input: RaiseInput): Promise<Question | Resumable | RunRefusal> {
  const project = await readRunSettings(input.checkoutRoot);
  if ("outcome" in project) return project;
  const { settings } = project, errand = await readErrandInHand(input);
  if (errand.status === "none") return (input.move ? refuseMoveWithoutErrand : refuseWithoutErrand)(errand);
  const standing = await readStanding(input, errand, settings["branch.base"]);
  if (standing.outcome === "refused") return standing;
  if (bringsNothing(input) && canResume(standing.read)) return { outcome: "resumable", errand, standing: standing.read };
  const live = await readLiveErrand({ ...input, owner: errand.owner });
  if (live.status === "refused") return refuseForStore(live.refusal, errand);
  if (live.result === null) return refuse("no-errand", `Errand ${errand.record.slug} is not open.`, `${WHERE} Run this from the checkout of an open Errand, which arc errand open gives.`);
  const run = await readRun(input, { ...project, errand, live: live.result });
  if ("outcome" in run) return run;
  const { move } = standing, work = workOf(errand, live.result, input.plan, { standing: standing.read, move });
  return { outcome: "question", errand, standing: standing.read, move, confirmation: composeConfirmation(work, run), preflight: await readPreflight(input.exec, run, settings) };
}

/** whether a call asks only for the run that stands. an ID with it is an answer to some text, and no such request */
function bringsNothing({ plan, reviewSource, move, confirm }: RaiseInput): boolean { return plan === null && reviewSource === null && !move && confirm === null; }

/** read the grant and the log that a new grant would be written over, refusing where either can't be built on here */
async function readStanding(input: RaiseInput, errand: HeldErrand, baseBranch: string): Promise<RunRefusal | { readonly outcome: "read"; readonly read: Question["standing"]; readonly move: Question["move"] }> {
  const read = await readAutonomyStanding({ ...input, owner: errand.owner });
  if (read.status === "refused") return refuseForStore(read.refusal, errand);
  const standing = read.result, { owed, run } = standing, unreadable = refuseUnreadable(standing, errand);
  if (unreadable !== null) return unreadable;
  if (owed.status !== "whole") throw new Error("A log that holds an unknown entry was taken for whole");
  if (!input.move) return run === null || run.here ? { outcome: "read", read: { ...standing, owed }, move: null } : refuseElsewhere(errand, run.clone, { exec: input.exec, baseBranch });
  const { slug } = errand.record;
  if (run === null) return refuse("no-grant", `No grant stands on Errand ${slug}, so there is no run to move.`, "Ask for one here with arc autonomy set merge-ready.", errand);
  if (run.here) return refuse("runs-here", `The run of Errand ${slug} is in this clone already.`, "Ask for a new one with arc autonomy set merge-ready, with no --move.", errand);
  // the text names this clone, so it has to have an ID before anyone answers
  return { outcome: "read", read: { ...standing, owed }, move: { from: run.clone, to: await ownCloneId(input.checkoutRoot, input.identity) } };
}

/** the Errand as the text shows it, with the grant that a yes would replace */
function workOf({ uid, record }: HeldErrand, live: DescribedErrand, plan: string | null, { standing, move }: Pick<Question, "standing" | "move">): ErrandToConfirm {
  const { state, records: { grant } } = standing;
  return { kind: "errand", slug: record.slug, uid, claimId: live.claimId, intent: live.intent, description: live.description.map(showEntry), plan,
    changeRequestOpen: live.changeRequest !== null,
    standing: state === "none" || grant.status !== "whole" ? null : { generation: grant.grant.generation, inConflict: state === "in-conflict", given: grant.grant,
      changed: state === "suspended" ? standing.changed : [], move } };
}

function showEntry({ entry, version, text }: DescribedErrand["description"][number]): ShownEntry {
  if (entry === null) throw new Error("An entry of the Errand's description has no ID");
  const [heading = ""] = text.split("\n");
  return { entry, version, title: matchInboxEntryTitle(heading) ?? heading.replace(/^###\s*/u, ""), text };
}

/** where a run would publish and who would review it, as the project has both now, and the open Errand it is for where there is one */
export interface RunSources extends RunSettings { readonly errand: HeldErrand | null; readonly live: Pick<DescribedErrand, "repository" | "settings"> }

/** read what the project and this machine say of a run. a term the settings give no value for can't be shown, and so can't be given */
export async function readRun({ exec, identity, reviewSource }: Pick<RaiseInput, "exec" | "identity" | "reviewSource">,
  { errand, live, settings, ceiling }: RunSources): Promise<RunToConfirm | RunRefusal> {
  const { publication, reviewSources: sourcesSchema } = AutonomyGrantSchema.shape.coordinates.shape, cannot = (setting: keyof ConfigSettings, what: string): RunRefusal =>
    refuse("setting-unusable", `${describeUnusable(setting, settings[setting])}, so the text can't say ${what}.`, `Set ${setting} in arc-config.yml, then retry.`, errand);
  const baseBranch = live.settings?.baseBranch ?? "";
  if (baseBranch === "") return cannot("branch.base", "where the run publishes");
  const repository = publication.shape.repository.safeParse(live.repository);
  if (!repository.success) return refuse("no-repository", "The remote origin names no repository on a host, so the text can't say where the run publishes.",
    "Point the origin remote at the repository that takes the Errand's change request, then retry.", errand);
  const reviewSources = sourcesSchema.safeParse(live.settings?.reviewSources);
  if (!reviewSources.success) return cannot("review.standard_sources", "who reviews the change");
  const passes = getArcConfigField("review.standard_max_passes").schema.safeParse(settings["review.standard_max_passes"]);
  if (!passes.success) return cannot("review.standard_max_passes", "how many complete passes the run can spend");
  const unchosen = reviewSource === null ? null : refuseSource(reviewSource, reviewSources.data, errand);
  if (unchosen !== null) return unchosen;
  const [commitInterlock, pushInterlock] = await Promise.all([readCommitInterlockChoice(exec), readPushInterlockChoice(exec)]);
  return { owner: identity, repository: repository.data, baseBranch, reviewSources: reviewSources.data, chosenReviewSource: reviewSource, passCeiling: Number(passes.data),
    settings: { ceiling, commitInterlock, pushInterlock } };
}

/** refuse a chosen source that this build does not know, or that review would turn down since the project does not list it */
function refuseSource(source: string, configured: readonly string[], errand: HeldErrand | null): RunRefusal | null {
  const known = Object.keys(REVIEW_SOURCE_CAPABILITIES);
  if (!known.includes(source)) return refuse("unknown-review-source", `This version of ARC knows no review source called ${source}.`, `Choose one of ${known.join(", ")}.`, errand);
  if (configured.includes(source)) return null;
  return refuse("review-source-not-listed", `This project's review.standard_sources does not list ${source}, so review would turn it down.`,
    configured.length === 0 ? "Review is switched off here. Ask for the run with no review source." : `Choose one of ${configured.join(", ")}, or add it to review.standard_sources.`, errand);
}

/** the settings of a project that a run reads, beside those a refusal above has settled */
const RUN_SETTINGS = ["branch.base", "review.standard_sources", "review.standard_max_passes"] as const;

/**
 * read what could halt the run here, from the settings of this machine and the project
 * @param opensErrands - whether the run is of queued entries, which it opens as it comes to them
 */
export async function readPreflight(exec: GitExec, { reviewSources, settings: { commitInterlock, pushInterlock } }: RunToConfirm, settings: ConfigSettings, opensErrands = false): Promise<Preflight> {
  const optedIn = await readGitConfigChoice<ReleaseOptedIn>(exec, RELEASE_OPTED_IN_GIT_CONFIG_KEY, ["true", "false"]);
  const route = resolveReleaseRouting({ releaseOptedIn: chosenOr(optedIn, "false") === "true",
    commitInterlock: chosenOr(commitInterlock, DEFAULT_COMMIT_INTERLOCK), pushInterlock: chosenOr(pushInterlock, DEFAULT_PUSH_INTERLOCK) });
  const personal = [["arc.commitInterlock", commitInterlock], ["arc.pushInterlock", pushInterlock], [RELEASE_OPTED_IN_GIT_CONFIG_KEY, optedIn]] as const;
  const unusable: UnusableSetting[] = [
    ...personal.flatMap(([setting, choice]) => choice.state === "withheld" ? [{ setting, cause: choice.cause, reason: choice.reason }] : []),
    ...RUN_SETTINGS.filter(setting => !getArcConfigField(setting).schema.safeParse(settings[setting]).success)
      .map(setting => ({ setting, cause: settings[setting] === "" ? "empty" as const : "invalid" as const, reason: describeUnusable(setting, settings[setting]) })),
  ];
  return composePreflight({ route, reviewSources, opensErrands, unusable });
}

function chosenOr<Value extends string>(choice: GitConfigChoice<Value>, fallback: Value): Value { return choice.state === "chosen" ? choice.value : fallback; }
function describeUnusable(setting: string, value: string): string { return value.trim() === "" ? `${setting} is set but empty` : `${setting}: '${value}' is not valid`; }

/** write the grant with its entry, and with the end of each one it replaces */
async function give({ errand, standing, move, confirmation: { id, text, terms } }: Question, input: RaiseInput): Promise<RaiseResult | "records-changed"> {
  const { store, checkoutRoot, exec, identity, now, random } = input, at = now(), draw = { at, random }, { owed, records: { grant: stored, log } } = standing;
  const before = stored.status === "whole" ? stored.grant : null, replaced = standing.state === "none" ? null : before;
  const [spanStart, clone, beside] = await Promise.all([findSpanStart(exec, before, errand), ownCloneId(checkoutRoot, identity),
    replaced === null || stored.status !== "whole" ? [] : readGrantsBeside(store, stored, owed)]);
  const grantId = drawEntryId(new Set([...owed.endedGrants, ...beside, ...before === null ? [] : [before.id]]), random);
  // a grant that a sync left in two versions can have its end in the log already
  const ends = [...beside, ...replaced === null || owed.endedGrants.includes(replaced.id) ? [] : [replaced.id]];
  const reason = move === null ? `A new grant replaces it: ${grantId}.` : `The run moved to the clone ${move.to}, under a new grant: ${grantId}.`;
  const given = logEntry(logEnds(log?.content ?? null, ends, { verb: VERB, reason }, draw), { type: "change", kind: "given", grant: grantId, verb: VERB, reason: `A person answered the text ${id}.` }, draw);
  const grant = AutonomyGrantSchema.parse({ ...terms, formatVersion: 1, id: grantId, giver: { identity, at: at.toISOString(), relayed: true }, level: "merge-ready",
    confirmation: { id, text }, spanStart, clone, generation: given.id } satisfies AutonomyGrant);
  const written = await replaceAutonomyGrant(store, errand.owner, { grant, log: given.log, standing: standing.records }, { verb: "autonomy-set", lifecycleAction: "raise" });
  if (written.status === "moved-on") return "records-changed";
  if (written.status === "refused") return refuseForStore(written.refusal, errand);
  return { outcome: "applied", errand, grant, replaced: replaced?.id ?? null, movedFrom: move?.from ?? null, owed };
}

/**
 * find where the next stop's report starts. a grant given before for the same claim keeps its own start, also once it has
 * ended, so that what was committed since is shown whoever made it. an answered stop after that start still comes first
 */
async function findSpanStart(exec: GitExec, before: AutonomyGrant | null, { record: { claimId } }: HeldErrand): Promise<string | null> {
  if (before?.subject.claimId === claimId) return before.spanStart;
  return (await exec("git", ["rev-parse", "--verify", "HEAD^{commit}"])).stdout.trim();
}
