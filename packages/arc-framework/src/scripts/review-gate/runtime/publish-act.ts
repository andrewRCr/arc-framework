/** publish an Errand's change under its run: check it before the host is asked anything, hold the change request to the grant's own, and log the act */
import { checkAutonomyAct, enterAutonomyAct, type ActAdmission, type ActToEnter } from "../../../lib/autonomy/act-check.js";
import { refuseAct, type ActRefusal, type PublishAct } from "../../../lib/autonomy/act-decision.js";
import { keepChangeRequest, suspendByPublication } from "../../../lib/autonomy/publication.js";
import type { RunLogInput } from "../../../lib/autonomy/run-log.js";
import { SlugSchema } from "../../../lib/kernel/schema/slug.js";
import type { AutonomyGrant } from "../../../lib/store/kinds/autonomy/index.js";
import type { ChangeRequestCandidate, OwnRequestResolution } from "../change-request.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { ReviewRunRefusalError } from "./review-act.js";
import { readReviewRun, type ReviewRun } from "./review-run.js";

/** the result that names the act: review's answer for the push, whose command a boundary hands on */
const NAMED_BY = "arc review resolve";
const VERB = "arc review change-request open";

/** what opening a change request owes the run it is part of. each step throws the stop that holds it */
export interface RunPublication {
  /** the generation the run is in force with */
  readonly generation: string;
  /** suspend the grant where what the host shows for the branch is not the grant's own request */
  compare(shown: OwnRequestResolution): Promise<void>;
  /** log the act, before the host is asked to open or reopen a request */
  enter(): Promise<void>;
  /** keep an open request as the grant's own. one that was open already is logged in the same write */
  keep(candidate: ChangeRequestCandidate): Promise<void>;
}

/**
 * check the publication of a head against the Errand's run, whether or not its caller was told of one. nothing is written
 * @param target - where the change goes, and its head
 * @param generation - what the request gave, or undefined where it gave none
 * @returns the run's own steps, or null where no grant stands, so that the person's approval decides as it does without one
 */
export async function checkPublication(input: ReviewInvocationInput, target: PublishAct["target"], generation: string | undefined): Promise<RunPublication | null> {
  const run = await readReviewRun(input), act: PublishAct = { kind: "publish", target };
  if (run === null) return null;
  const checked = await checkAutonomyAct(run.input, { act, namedBy: NAMED_BY, generation: generation ?? null, approval: null });
  if (checked.outcome === "refused") throw new ReviewRunRefusalError(checked);
  const { released } = checked, { grant } = run.standing.records;
  if (released.by === "person" || grant.status !== "whole") return null;
  return bindRun({ run, act, admission: checked, grant: grant.grant }, released.generation);
}

interface Admitted {
  readonly run: ReviewRun;
  readonly act: PublishAct;
  readonly admission: ActAdmission<PublishAct>;
  readonly grant: AutonomyGrant;
}

function bindRun({ run, act, admission, grant }: Admitted, generation: string): RunPublication {
  const named = grant.coordinates.publication.changeRequest;
  let entered = false;
  const enterAct = async (entering: ActToEnter): Promise<void> => {
    const logged = await enterAutonomyAct(entering, { store: run.store, provenance: { verb: "review-change-request-open", lifecycleAction: "publish" }, now: () => new Date(), random: Math.random });
    if (logged.outcome === "refused") throw new ReviewRunRefusalError(logged);
    entered = true;
  };
  return {
    generation,
    compare: async shown => {
      const reason = describeOther(shown, named, act.target);
      if (reason === null) return;
      const suspended = await suspendByPublication(logInput(run), { grant: grant.id, verb: VERB, reason });
      throw refusePublication(act, suspended.outcome === "refused" ? { ...suspended, condition: `${reason} ${suspended.condition}` }
        : { reason: "grant-suspended", condition: `${reason} So the grant is suspended.`, remedy: { text: "Ask the boundary, which asks the person." } });
    },
    enter: () => entered ? Promise.resolve() : enterAct({ admission }),
    keep: async ({ number }) => {
      if (!entered) await enterAct({ admission, changeRequest: number });
      else if (named === null) {
        const kept = await keepChangeRequest(logInput(run), { grant: grant.id, changeRequest: number });
        if (kept.outcome === "refused") throw refusePublication(act, { ...kept, condition: `Pull request #${number} is open, and the grant does not name it yet. ${kept.condition}` });
      }
    },
  };
}

/** refuse on the run's account, naming the boundary that a publication asks */
function refusePublication(act: PublishAct, { reason, condition, remedy }: { readonly reason: string } & Pick<ActRefusal, "condition" | "remedy">): ReviewRunRefusalError {
  return new ReviewRunRefusalError({ ...refuseAct(act, "entry-refused", condition, remedy), reason });
}

function logInput({ store, input: { checkoutRoot, exec, identity } }: ReviewRun): RunLogInput {
  return { store, checkoutRoot, exec, identity: SlugSchema.parse(identity), now: () => new Date(), random: Math.random };
}

/**
 * say how what the host shows is not the grant's own request, or null where it is. a grant names none until its run has one,
 * and then any request of the branch is its own. a request of the same branch name elsewhere stops the run once it is
 * finished too, since every later step looks the request up by that name in any state
 */
export function describeOther({ resolution, others: [other] }: OwnRequestResolution, named: number | null, { base }: PublishAct["target"]): string | null {
  if (other !== undefined) return `Pull request #${other.number} (${other.url}) is from a branch of another repository that is called ${other.headRefName} too, and it goes into ${base}. `
    + (other.state === "OPEN" ? "It is not this Errand's, and the run can publish once it goes into another branch."
      : `It is not this Errand's, and it is ${other.state.toLowerCase()}, so it can't be sent into another branch as it is. This change needs a branch of another name.`);
  if (named === null) return null;
  if (resolution.state === "none") return `The grant names pull request #${named}, and the host shows none for ${resolution.targetRef.headRef} into ${base}.`;
  const shown = requestOf(resolution);
  return shown === undefined || shown.number === named ? null : `The grant names pull request #${named}, and the host shows #${shown.number} (${shown.url}) for ${shown.headRefName}.`;
}

/** the one request that a resolution is about, which is ambiguous too while it lags behind the head */
function requestOf(resolution: OwnRequestResolution["resolution"]): ChangeRequestCandidate | undefined {
  if ("candidate" in resolution) return resolution.candidate;
  return resolution.state === "ambiguous" && resolution.candidates.length === 1 ? resolution.candidates[0] : undefined;
}
