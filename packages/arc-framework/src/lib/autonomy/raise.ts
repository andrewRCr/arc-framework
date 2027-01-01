/** give an open Errand's grant once a person has answered for its exact text: read what the text needs, compare the ID, and write */
import { lstat, readFile, realpath } from "node:fs/promises";
import { REVIEW_SOURCE_CAPABILITIES } from "../../scripts/review-gate/policy/review-source-eligibility.js";
import { readAutonomyCeiling } from "../config/autonomy-ceiling.js";
import { readGitConfigChoice, type GitConfigChoice } from "../config/resolve-override.js";
import { DEFAULT_COMMIT_INTERLOCK, DEFAULT_PUSH_INTERLOCK, readCommitInterlockChoice, readPushInterlockChoice, RELEASE_OPTED_IN_GIT_CONFIG_KEY,
  type ReleaseOptedIn } from "../config/resolved-settings.js";
import { getArcConfigField, type ConfigSettings } from "../config/schema.js";
import { readConfigSettings } from "../config/status-reader.js";
import { readGitDirectories } from "../git/directories.js";
import type { GitExec } from "../git/exec.js";
import type { Slug } from "../kernel/schema/slug.js";
import { resolveReleaseRouting } from "../release/routing.js";
import type { Store } from "../store/contract.js";
import { AutonomyGrantSchema, replaceAutonomyGrant, type AutonomyGrant } from "../store/kinds/autonomy/index.js";
import { addAutonomyEntry, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import { drawEntryId, matchInboxEntryTitle } from "../store/kinds/entry-fields.js";
import { getOrCreateMachineId } from "../store/machine-id.js";
import type { Remedy, StoreRefusal } from "../store/refusal.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";
import { composeConfirmation, type Confirmation, type ErrandToConfirm, type RunToConfirm, type ShownEntry } from "./confirmation.js";
import { readErrandInHand, type ErrandInHand } from "./errand-in-hand.js";
import type { AutonomyLogFacts } from "./log-reading.js";
import { composePreflight, type Preflight, type UnusableSetting } from "./preflight.js";
import { readAutonomyStanding, readLiveErrand, type DescribedErrand, type ReadAutonomyStanding } from "./read-standing.js";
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
  /** the ID of the text the person answered, or null to be given the text */
  readonly confirm: string | null;
  readonly now: () => Date;
  readonly random: () => number;
}

type HeldErrand = Extract<ErrandInHand, { status: "held" }>;
/** why no run can be given here, and how to go on */
export interface RaiseRefusal { readonly outcome: "refused"; readonly reason: string; readonly condition: string; readonly remedy: Remedy; readonly errand: HeldErrand | null }

/** what came of asking for a run */
export type RaiseResult = RaiseRefusal
  | {
    readonly outcome: "confirmation-required";
    /** no answer was given, the one given is for another text, or a record changed between its check and the write */
    readonly because: "not-answered" | "text-changed" | "records-changed";
    readonly errand: HeldErrand;
    readonly confirmation: Pick<Confirmation<unknown>, "id" | "text">;
    readonly preflight: Preflight;
  }
  | {
    readonly outcome: "applied";
    readonly errand: HeldErrand;
    readonly grant: AutonomyGrant;
    /** the ID of the grant this one replaced, or null */
    readonly replaced: string | null;
    /** what is still owed an answer, which a new grant settles none of */
    readonly owed: AutonomyLogFacts;
  };

/** where a level applies, which each refusal to give one says */
const WHERE = "A level applies to an open Errand, in a project with branch.protection: full and autonomy.ceiling: merge-ready.";
/** the command a log entry names as its cause */
const VERB = "arc autonomy set";

/**
 * ask for a run of the Errand this checkout holds, or give it on an answer to the exact text. nothing is written but on
 * an answer that still matches, and then the grant and its log entries land together or not at all
 * @returns the text and its ID, the grant given, or why none can be. a failure of Git or of a file is thrown
 */
export async function raiseErrandGrant(input: RaiseInput): Promise<RaiseResult> {
  const bound: RaiseInput = { ...input, exec: (command, args, options) => input.exec(command, args, { ...options, cwd: input.checkoutRoot }) };
  const asked = await readQuestion(bound);
  if (asked.outcome === "refused") return asked;
  if (input.confirm !== asked.confirmation.id) return ask(asked, input.confirm === null ? "not-answered" : "text-changed");
  const given = await give(asked, bound);
  if (given !== "records-changed") return given;
  // the answer was about what stood before, so what stands now is asked about and never written over
  const now = await readQuestion(bound);
  return now.outcome === "refused" ? now : ask(now, "records-changed");
}

interface Question {
  readonly outcome: "question";
  readonly errand: HeldErrand;
  readonly standing: ReadAutonomyStanding & { readonly owed: { readonly status: "whole" } };
  readonly confirmation: Confirmation<ErrandGrantTerms>;
  readonly preflight: Preflight;
}

function ask({ errand, confirmation: { id, text }, preflight }: Question, because: Extract<RaiseResult, { outcome: "confirmation-required" }>["because"]): RaiseResult {
  return { outcome: "confirmation-required", because, errand, confirmation: { id, text }, preflight };
}

/** read everything the text shows, refusing wherever no answer could give a run */
async function readQuestion(input: RaiseInput): Promise<Question | RaiseRefusal> {
  const ceiling = await readAutonomyCeiling(input.checkoutRoot), { settings } = await readConfigSettings(input.checkoutRoot);
  if (ceiling.state === "no-grant") return refuse("ceiling-unusable", `${ceiling.reason}.`, `Repair it, then retry. ${WHERE}`);
  if (ceiling.level !== "merge-ready") return refuse("ceiling", `This project's autonomy.ceiling is ${ceiling.level}, so it gives no run.`, `${WHERE} Work here keeps the stops it has.`);
  if (settings["branch.protection"] !== "full") return refuse("full-protection-required", `This project's branch.protection is ${settings["branch.protection"]}, so it gives no run.`,
    `${WHERE} Work here keeps the stops it has.`);
  const errand = await readErrandInHand(input);
  if (errand.status === "none") return refuse(errand.because, errand.condition, `${WHERE} ${IN_HAND[errand.because]}`);
  const standing = await readStanding(input, errand);
  if (standing.outcome === "refused") return standing;
  const live = await readLiveErrand({ ...input, owner: errand.owner });
  if (live.status === "refused") return refuseForStore(live.refusal, errand);
  if (live.result === null) return refuse("no-errand", `Errand ${errand.record.slug} is not open.`, `${WHERE} ${IN_HAND["no-errand"]}`);
  const run = await readRun(input, { errand, live: live.result, settings, ceiling });
  if ("outcome" in run) return run;
  const work = workOf(errand, live.result, input.plan, standing.read);
  return { outcome: "question", errand, standing: standing.read, confirmation: composeConfirmation(work, run), preflight: await readPreflight(input.exec, run, settings) };
}

const IN_HAND = {
  "design-unit": "A design unit keeps the stops it has.",
  "no-errand": "Run this from the checkout of an open Errand, which arc errand open gives.",
  "other-owner": "Only the Errand's owner can hand over its run.",
  "other-branch": "Check out the Errand's branch, then retry.",
} as const;

function refuse(reason: string, condition: string, remedy: string, errand: HeldErrand | null = null): RaiseRefusal {
  return { outcome: "refused", reason, condition, remedy: { text: remedy }, errand };
}
function refuseForStore({ code, condition, remedy }: StoreRefusal, errand: HeldErrand): RaiseRefusal { return { outcome: "refused", reason: code, condition, remedy, errand }; }

/** read the grant and the log that a new grant would be written over, refusing where either can't be built on here */
async function readStanding(input: RaiseInput, errand: HeldErrand): Promise<RaiseRefusal | { readonly outcome: "read"; readonly read: Question["standing"] }> {
  const read = await readAutonomyStanding({ ...input, owner: errand.owner });
  if (read.status === "refused") return refuseForStore(read.refusal, errand);
  const standing = read.result, { owed, run } = standing;
  if (standing.state === "unreadable") return { outcome: "refused", reason: "grant-unreadable", condition: standing.condition, remedy: standing.remedy, errand };
  if (owed.status === "holds-unknown") return refuse("log-unreadable", `The autonomy log of Errand ${errand.record.slug} holds ${owed.unknown.length === 1 ? "an entry" : `${owed.unknown.length} entries`} `
    + `that this version of ARC does not know: ${owed.unknown.map(({ id }) => id ?? "one with no ID").join(", ")}.`, unreadRecordRemedy("the autonomy log"), errand);
  if (run !== null && !run.here) return refuse("other-clone", `A grant stands on Errand ${errand.record.slug}, and it runs in the clone ${run.clone} and not in this one.`,
    "Go on with the run in that clone, or ask for a new one there.", errand);
  return { outcome: "read", read: { ...standing, owed } };
}

/** the Errand as the text shows it, with the grant that a yes would replace */
function workOf({ uid, record }: HeldErrand, live: DescribedErrand, plan: string | null, { state, records: { grant } }: ReadAutonomyStanding): ErrandToConfirm {
  return { kind: "errand", slug: record.slug, uid, claimId: live.claimId, intent: live.intent, description: live.description.map(showEntry), plan,
    changeRequestOpen: live.changeRequest !== null,
    standing: state === "none" || grant.status !== "whole" ? null : { generation: grant.grant.generation, inConflict: state === "in-conflict" } };
}

function showEntry({ entry, version, text }: DescribedErrand["description"][number]): ShownEntry {
  if (entry === null) throw new Error("An entry of the Errand's description has no ID");
  const [heading = ""] = text.split("\n");
  return { entry, version, title: matchInboxEntryTitle(heading) ?? heading.replace(/^###\s*/u, ""), text };
}

type Ceiling = RunToConfirm["settings"]["ceiling"];
/** read what the project and this machine say of a run. a term the settings give no value for can't be shown, and so can't be given */
async function readRun({ exec, identity, reviewSource }: RaiseInput, { errand, live, settings, ceiling }:
  { errand: HeldErrand; live: DescribedErrand; settings: ConfigSettings; ceiling: Ceiling }): Promise<RunToConfirm | RaiseRefusal> {
  const { publication, reviewSources: sourcesSchema } = AutonomyGrantSchema.shape.coordinates.shape, cannot = (setting: keyof ConfigSettings, what: string): RaiseRefusal =>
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
function refuseSource(source: string, configured: readonly string[], errand: HeldErrand): RaiseRefusal | null {
  const known = Object.keys(REVIEW_SOURCE_CAPABILITIES);
  if (!known.includes(source)) return refuse("unknown-review-source", `This version of ARC knows no review source called ${source}.`, `Choose one of ${known.join(", ")}.`, errand);
  if (configured.includes(source)) return null;
  return refuse("review-source-not-listed", `This project's review.standard_sources does not list ${source}, so review would turn it down.`,
    configured.length === 0 ? "Review is switched off here. Ask for the run with no review source." : `Choose one of ${configured.join(", ")}, or add it to review.standard_sources.`, errand);
}

/** the settings of a project that a run reads, beside those a refusal above has settled */
const RUN_SETTINGS = ["branch.base", "review.standard_sources", "review.standard_max_passes"] as const;

async function readPreflight(exec: GitExec, { reviewSources, settings: { commitInterlock, pushInterlock } }: RunToConfirm, settings: ConfigSettings): Promise<Preflight> {
  const optedIn = await readGitConfigChoice<ReleaseOptedIn>(exec, RELEASE_OPTED_IN_GIT_CONFIG_KEY, ["true", "false"]);
  const route = resolveReleaseRouting({ releaseOptedIn: chosenOr(optedIn, "false") === "true",
    commitInterlock: chosenOr(commitInterlock, DEFAULT_COMMIT_INTERLOCK), pushInterlock: chosenOr(pushInterlock, DEFAULT_PUSH_INTERLOCK) });
  const personal = [["arc.commitInterlock", commitInterlock], ["arc.pushInterlock", pushInterlock], [RELEASE_OPTED_IN_GIT_CONFIG_KEY, optedIn]] as const;
  const unusable: UnusableSetting[] = [
    ...personal.flatMap(([setting, choice]) => choice.state === "withheld" ? [{ setting, cause: choice.cause, reason: choice.reason }] : []),
    ...RUN_SETTINGS.filter(setting => !getArcConfigField(setting).schema.safeParse(settings[setting]).success)
      .map(setting => ({ setting, cause: settings[setting] === "" ? "empty" as const : "invalid" as const, reason: describeUnusable(setting, settings[setting]) })),
  ];
  return composePreflight({ route, reviewSources, unusable });
}

function chosenOr<Value extends string>(choice: GitConfigChoice<Value>, fallback: Value): Value { return choice.state === "chosen" ? choice.value : fallback; }
function describeUnusable(setting: string, value: string): string { return value.trim() === "" ? `${setting} is set but empty` : `${setting}: '${value}' is not valid`; }

/** write the grant with its entry, and with the end of the one it replaces */
async function give({ errand, standing, confirmation: { id, text, terms } }: Question, input: RaiseInput): Promise<RaiseResult | "records-changed"> {
  const { store, checkoutRoot, exec, identity, now, random } = input, at = now(), { grant: stored, log } = standing.records;
  const before = stored.status === "whole" ? stored.grant : null, replaced = standing.state === "none" ? null : before;
  const fs = { lstat, realpath, readFile: (path: string) => readFile(path, "utf8") };
  const [{ stdout: head }, { commonDir }] = await Promise.all([exec("git", ["rev-parse", "--verify", "HEAD^{commit}"]), readGitDirectories(checkoutRoot, fs)]);
  const clone = await getOrCreateMachineId({ commonGitDir: commonDir, identity, fs });
  const taken = new Set([...standing.owed.endedGrants, ...before === null ? [] : [before.id]]), grantId = drawEntryId(taken, random);
  const draw = { at, random }, held = log?.content ?? null;
  // a grant that a sync left in two versions can have its end in the log already
  const ended = replaced === null || standing.owed.endedGrants.includes(replaced.id) ? held
    : addChange(held, { type: "change", kind: "ended", grant: replaced.id, verb: VERB, reason: `A new grant replaces it: ${grantId}.` }, draw).log;
  const given = addChange(ended, { type: "change", kind: "given", grant: grantId, verb: VERB, reason: `A person answered the text ${id}.` }, draw);
  const grant = AutonomyGrantSchema.parse({ ...terms, formatVersion: 1, id: grantId, giver: { identity, at: at.toISOString(), relayed: true }, level: "merge-ready",
    confirmation: { id, text }, spanStart: head.trim(), clone, generation: given.id } satisfies AutonomyGrant);
  const written = await replaceAutonomyGrant(store, errand.owner, { grant, log: given.log, standing: standing.records }, { verb: "autonomy-set", lifecycleAction: "raise" });
  if (written.status === "moved-on") return "records-changed";
  if (written.status === "refused") return refuseForStore(written.refusal, errand);
  return { outcome: "applied", errand, grant, replaced: replaced?.id ?? null, owed: standing.owed };
}

function addChange(log: string | null, entry: AutonomyEntry, draw: { at: Date; random: () => number }): { id: string; log: string } {
  const added = addAutonomyEntry(log, entry, draw);
  if (added.status === "refused") throw new Error(added.condition);
  return added;
}
