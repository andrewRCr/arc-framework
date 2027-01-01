/** the one step every acting command takes: check an act against the grant and the log, then log it over the two as they were checked */
import { readAutonomyCeiling } from "../config/autonomy-ceiling.js";
import { readCommitInterlockChoice, readPushInterlockChoice } from "../config/resolved-settings.js";
import type { GitExec } from "../git/exec.js";
import type { Store } from "../store/contract.js";
import type { CallerProvenance } from "../store/links.js";
import { replaceAutonomyGrant, type StandingGrantRecords } from "../store/kinds/autonomy/index.js";
import { addAutonomyEntry, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import type { StoreRefusal } from "../store/refusal.js";
import { refuseAct, refuseByGrant, settleAct, type ActRefusal, type ActRequest, type AutonomyAct, type CommitApproval, type LoggedAct, type ReviewAct,
  type ReviewLaunchId } from "./act-decision.js";
import { RELEASE_COMMANDS_ALWAYS_ON, type LevelRuleFacts } from "./level-rule.js";
import { readAutonomyStanding, type AutonomyStandingInput } from "./read-standing.js";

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
 * an admitted act as it is entered: a review with the launch that its command stored or found, and any other act as it was
 * checked. an admission whose kind is not told apart is neither
 */
export type ActToEnter = { readonly admission: ActAdmission<ReviewAct>; readonly launch: ReviewLaunchId }
  | { readonly admission: ActAdmission<Exclude<AutonomyAct, ReviewAct>>; readonly launch?: never };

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
  if (read.status === "refused") return refuseForStore(request, read.refusal);
  const standing = read.result, { records } = standing, log = records.log?.content ?? null;
  const settled = settleAct(request, { standing, grant: records.grant, log }, alwaysOn);
  if (settled.outcome === "refused") return settled;
  const refusal = settled.outcome === "under-grant" ? refuseByGrant(request, settled, log, await readSettings(input), alwaysOn) : null;
  return refusal ?? { outcome: "admitted", released: settled.outcome === "under-grant" ? { by: "grant", generation: settled.generation } : { by: "person" },
    [checkedAct]: { input, request, alwaysOn, records, log, approval: settled.approval } };
}

async function readSettings({ checkoutRoot, exec }: AutonomyStandingInput): Promise<Omit<LevelRuleFacts, "level">> {
  const here: GitExec = (command, args, options) => exec(command, args, { ...options, cwd: checkoutRoot });
  const [ceiling, commitInterlock, pushInterlock] = await Promise.all([readAutonomyCeiling(checkoutRoot), readCommitInterlockChoice(here), readPushInterlockChoice(here)]);
  return { ceiling, commitInterlock, pushInterlock };
}

/**
 * log an admitted act, where its command makes it or finds it already made. an act under a grant gets an entry at each call,
 * and one on the person's own approval gets none. an approval that came with a commit call is logged either way, in the same
 * write. nothing is written where the grant or the log has changed since the check:
 * both are read again, and the act is refused whatever they now say, so that one check never admits twice
 * @param entering - the admission, with the launch where the act is a review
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
  const written = await replaceAutonomyGrant(store, input.owner, { grant: null, log, standing: records }, provenance);
  if (written.status === "written") return { outcome: "entered", ...entered };
  if (written.status === "refused") return refuseForStore(request, written.refusal);
  const again = await checkAutonomyAct<AutonomyAct>({ ...input, store }, request, alwaysOn);
  return again.outcome === "refused" ? again : refuseAct(act, "records-changed", "The grant or its log changed between the check of this act and its entry, so no entry was written.",
    { text: "Run the same command again, which checks the act against them as they are now." });
}

/** the act as the log holds it. its kind is always the one that was checked */
function targetOf(entering: ActToEnter): LoggedAct {
  if (entering.launch === undefined) return entering.admission[checkedAct].request.act;
  return { ...entering.admission[checkedAct].request.act, target: { launch: entering.launch } };
}

function refuseForStore({ act }: ActRequest, { code, condition, remedy }: StoreRefusal): ActRefusal { return refuseAct(act, code, condition, remedy); }
