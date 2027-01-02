/** the one step every acting command takes: check an act against the grant and the log, then log it over the two as they were checked */
import type { Store } from "../store/contract.js";
import type { CallerProvenance } from "../store/links.js";
import { replaceAutonomyGrant, type StandingGrantRecords } from "../store/kinds/autonomy/index.js";
import { addAutonomyEntry, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import type { StoreRefusal } from "../store/refusal.js";
import { refuseAct, refuseByGrant, refuseUnseen, settleAct, type ActRefusal, type ActRequest, type AutonomyAct, type CommitApproval, type LoggedAct, type PublishAct, type ReviewAct,
  type ReviewLaunchId, type SettledAct } from "./act-decision.js";
import { coversChange, coversPublication, readHeadAt } from "./boundary-cover.js";
import { readCommitLine } from "./commit-approval.js";
import { readLevelFacts } from "./level-facts.js";
import { RELEASE_COMMANDS_ALWAYS_ON, type LevelRuleFacts } from "./level-rule.js";
import { withChangeRequest } from "./publication.js";
import { readAutonomyStanding, readLiveErrand, type AutonomyStandingInput, type ReadAutonomyStanding } from "./read-standing.js";
import { everHadGrant } from "./run-log.js";
import { knownFacts } from "./standing.js";

const checkedAct: unique symbol = Symbol("CheckedAct");

/** an act that can go ahead. only the check makes one, and the entry takes nothing else, so no act is logged unchecked */
export interface ActAdmission<Act extends AutonomyAct = AutonomyAct> {
  readonly outcome: "admitted";
  /** what released it: the grant at a generation, or the person's own approval, which the command checks for itself */
  readonly released: { readonly by: "person" } | { readonly by: "grant"; readonly generation: string };
  /** what the entry is written from, which is for this module alone */
  readonly [checkedAct]: {
    readonly input: AutonomyStandingInput; readonly request: ActRequest<Act>; readonly alwaysOn: typeof RELEASE_COMMANDS_ALWAYS_ON;
    /** the two records at the versions the check read, and the log's text */
    readonly records: StandingGrantRecords; readonly log: string | null;
    /** the approval still to be logged */
    readonly approval: CommitApproval | null;
  };
}

/**
 * an admitted act as it is entered: a review with the launch that its command stored or found, a publication with the
 * number of its change request where that is open already, and any other act as it was checked. an admission whose kind is
 * not told apart is none of them
 */
export type ActToEnter = { readonly admission: ActAdmission<ReviewAct>; readonly launch: ReviewLaunchId; readonly changeRequest?: never }
  | { readonly admission: ActAdmission<PublishAct>; readonly changeRequest: number; readonly launch?: never }
  | { readonly admission: ActAdmission<Exclude<AutonomyAct, ReviewAct>>; readonly launch?: never; readonly changeRequest?: never };

/** the act is entered, and can go on. each ID is null where that entry was not owed */
export interface ActEntered { readonly outcome: "entered"; readonly act: string | null; readonly approval: string | null }

/** where an entry is written, and for which command */
export interface ActEntryTarget {
  readonly store: Pick<Store, "read" | "readMany" | "batch">;
  readonly provenance: CallerProvenance;
  readonly now: () => Date;
  readonly random: () => number;
}

/**
 * check whether an act can go ahead, whether or not its caller was told of a grant. it reads the grant, the log and the
 * settings as they stand, and writes nothing. a command calls it before it makes the act or finds it already made
 * @param request - the act with its exact target, or a review with none, and what came with it
 * @param alwaysOn - which release commands are always on, which a caller leaves to the build
 * @returns the admission that the entry takes, or the refusal. a failure of Git or of a file is thrown
 */
export async function checkAutonomyAct<Act extends AutonomyAct>(input: AutonomyStandingInput, request: ActRequest<Act>, alwaysOn = RELEASE_COMMANDS_ALWAYS_ON):
Promise<ActAdmission<Act> | ActRefusal> {
  const read = await readAutonomyStanding(input);
  return read.status === "refused" ? refuseForStore(request, read.refusal) : checkReadAct(input, request, { standing: read.result }, alwaysOn);
}

/**
 * check an act by a standing that its caller has read, for a caller that answers from the same read. the admission is
 * bound to that read's records, so a change since then still keeps its entry out
 * @param read.settings - the ceiling and the two settings, where the caller has read them too
 */
export async function checkReadAct<Act extends AutonomyAct>(input: AutonomyStandingInput, request: ActRequest<Act>,
  { standing, settings }: { readonly standing: ReadAutonomyStanding; readonly settings?: Omit<LevelRuleFacts, "level"> }, alwaysOn = RELEASE_COMMANDS_ALWAYS_ON): Promise<ActAdmission<Act> | ActRefusal> {
  const { records } = standing, log = records.log?.content ?? null;
  const settled = settleAct(request, { standing, grant: records.grant, log }, alwaysOn);
  if (settled.outcome === "refused") return settled;
  const refusal = settled.outcome === "under-grant" ? await refuseUnderGrant(input, request, settled, { log, settings: settings ?? await readLevelFacts(input, standing.state), alwaysOn })
    : await refuseAfterRun(input, request, standing);
  return refusal ?? { outcome: "admitted", released: settled.outcome === "under-grant" ? { by: "grant", generation: settled.generation } : { by: "person" },
    [checkedAct]: { input, request, alwaysOn, records, log, approval: settled.approval } };
}

/** ask the rule, and where it holds a commit, ask again with the commits that an approval given on an earlier head could reach over */
async function refuseUnderGrant(input: AutonomyStandingInput, request: ActRequest, settled: Extract<SettledAct, { outcome: "under-grant" }>,
  { log, settings, alwaysOn }: { readonly log: string | null; readonly settings: Omit<LevelRuleFacts, "level">; readonly alwaysOn: typeof RELEASE_COMMANDS_ALWAYS_ON }): Promise<ActRefusal | null> {
  const { act } = request, refusal = refuseByGrant(request, settled, log, settings, alwaysOn);
  return refusal?.reason === "held" && act.kind === "commit" ? refuseByGrant(request, settled, log, settings, alwaysOn, await readCommitLine(input, log, act.target.parent)) : refusal;
}

/**
 * refuse a review or a publication that no grant releases where the Errand once had one, unless an approval covers it at
 * its head. a commit and a merge each have a rule of their own. an Errand that never had a grant costs nothing more here
 */
async function refuseAfterRun(input: AutonomyStandingInput, request: ActRequest, standing: ReadAutonomyStanding): Promise<ActRefusal | null> {
  const { act } = request, log = standing.records.log?.content ?? null;
  if (act.kind !== "review" && act.kind !== "publish" || !everHadGrant({ facts: knownFacts(standing.owed), standing })) return null;
  const at = await readHeadAt(input, act.kind === "review" ? act.head : act.target.head);
  if (act.kind === "review" ? coversChange(log, at) : coversPublication(log, at)) return null;
  // what was an Errand can be a design unit by now, which keeps the log and has no change gate
  const live = await readLiveErrand(input);
  if (live.status === "refused") return refuseForStore(request, live.refusal);
  return live.result === null ? null : refuseUnseen(act, at.head);
}

/**
 * log an admitted act, where its command makes it or finds it already made. an act under a grant gets an entry at each call,
 * and one on the person's own approval gets none. an approval that came with a commit call is logged either way, in the same
 * write. nothing is written where the grant or the log has changed since the check:
 * both are read again, and the act is refused whatever they now say, so that one check never admits twice. a change request
 * that the act found open goes into the grant in that write too, where the grant names none yet
 * @param entering - the admission, with the launch where the act is a review, or the change request where one is open
 * @returns the entries' IDs, or why the act can't go ahead after all
 */
export async function enterAutonomyAct(entering: ActToEnter, { store, provenance, now, random }: ActEntryTarget): Promise<ActEntered | ActRefusal> {
  const { released, [checkedAct]: { input, request, alwaysOn, records, log: held, approval } } = entering.admission, { act, namedBy } = request;
  const draw = { at: now(), random }, entered = { act: null as string | null, approval: null as string | null };
  let log = held;
  const owed: [name: keyof typeof entered, entry: AutonomyEntry][] = [];
  if (approval !== null) owed.push(["approval", { type: "answer", choice: "approve", ...approval }]);
  if (released.by === "grant") owed.push(["act", { type: "act", ...targetOf(entering), namedBy, generation: released.generation }]);
  for (const [name, entry] of owed) {
    const added = addAutonomyEntry(log, entry, draw);
    if (added.status === "refused") return refuseAct(act, "entry-refused", added.condition, added.remedy);
    entered[name] = added.id;
    ({ log } = added);
  }
  if (log === null || log === held) return { outcome: "entered", ...entered };
  const grant = entering.changeRequest === undefined || records.grant.status !== "whole" ? null : withChangeRequest(records.grant.grant, entering.changeRequest);
  const written = await replaceAutonomyGrant(store, input.owner, { grant, log, standing: records }, provenance);
  if (written.status === "written") return { outcome: "entered", ...entered };
  if (written.status === "refused") return refuseForStore(request, written.refusal);
  const again = await checkAutonomyAct<AutonomyAct>({ ...input, store }, request, alwaysOn);
  return { ...again.outcome === "refused" ? again : refuseAct(act, "records-changed", "The grant or its log changed between the check of this act and its entry, so no entry was written.",
    { text: "Run the same command again, which checks the act against them as they are now." }), changed: true };
}

/** the act as the log holds it. its kind is always the one that was checked */
function targetOf(entering: ActToEnter): LoggedAct {
  return entering.launch === undefined ? entering.admission[checkedAct].request.act : { kind: entering.admission[checkedAct].request.act.kind, target: { launch: entering.launch } };
}

function refuseForStore({ act }: ActRequest, { code, condition, remedy }: StoreRefusal): ActRefusal { return refuseAct(act, code, condition, remedy); }
