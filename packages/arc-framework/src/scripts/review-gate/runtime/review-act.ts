/** check a review's launch against the Errand's run before it is made or found, and log it once its launch is stored */
import { checkAutonomyAct, enterAutonomyAct, type ActAdmission } from "../../../lib/autonomy/act-check.js";
import { refuseAct, type ActRefusal, type ReviewAct } from "../../../lib/autonomy/act-decision.js";
import type { Remedy } from "../../../lib/store/refusal.js";
import { SpineRemedySchema, type SpineRemedy } from "../../integration/spine-refusal.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { readReviewRun } from "./review-run.js";

/** the result that names a look: the lane's, or the act's that owes one */
const NAMED_BY = "arc review resolve";

/** a review command stopped by the run it is part of, with the boundary to ask next */
export class ReviewRunRefusalError extends Error {
  readonly code = "invalid-input";
  readonly diagnostics: readonly { code: string; message: string }[];
  readonly remedy: SpineRemedy;

  constructor({ reason, condition, remedy, boundary }: { readonly reason: string; readonly condition: string; readonly remedy: Remedy; readonly boundary: readonly string[] }) {
    super(condition);
    this.name = "ReviewRunRefusalError";
    this.diagnostics = [{ code: `autonomy-${reason}`, message: condition }];
    this.remedy = SpineRemedySchema.parse({ invariant: condition, text: `${remedy.text} Run: \`${boundary.join(" ")}\`.`, argv: [...boundary] });
  }
}

/** refuse a review on the run's account, naming the boundary that an act of its kind asks */
export function refuseReview({ reason, condition, remedy }: { readonly reason: string } & Pick<ActRefusal, "condition" | "remedy">): ReviewRunRefusalError {
  return new ReviewRunRefusalError({ ...refuseAct({ kind: "review", head: "HEAD" }, "entry-refused", condition, remedy), reason });
}

/** the two steps a command takes on the run for each look */
export interface ReviewActPort {
  /**
   * refuse the look unless the grant releases it, or no grant stands and the person's own word does. once a run has ended,
   * that word has to be an approval that covers the head
   * @param generation - what the request gave, or undefined where it gave none
   * @param head - the commit the look reads, left out where that is the checkout's own HEAD
   */
  check(generation: string | undefined, head?: string): Promise<void>;
  /** log the look by its launch, stored or found stored. a command that comes back to the same launch logs it once */
  enter(launch: LaunchFound): Promise<void>;
}
/** the launch's ID, or how to find it, which is looked for only where the look is logged */
export type LaunchFound = string | undefined | (() => Promise<string | undefined>);

/** bind both steps to one command */
export function createReviewAct(input: ReviewInvocationInput): ReviewActPort {
  const entered = new Set<string>();
  let admission: ActAdmission<ReviewAct> | undefined, hasRun: boolean | undefined;
  return {
    check: async (generation, head) => {
      const run = await readReviewRun(input);
      hasRun = run !== null;
      if (run === null) return;
      admission = await checkReview(run.input, generation, head);
    },
    enter: async launch => {
      if (hasRun === undefined) throw new Error("A look is checked before it is logged.");
      if (admission === undefined || admission.released.by === "person") return;
      const launchId = typeof launch === "function" ? await launch() : launch;
      if (launchId === undefined) throw refuseReview({ reason: "entry-refused", condition: "This look has no launch on record, so the run can't log it.",
        remedy: { text: "Cancel it if it is still pending, then launch the look again with its launch." } });
      if (entered.has(launchId)) return;
      const logged = await enterAutonomyAct({ admission, launch: launchId }, entryTarget(input));
      if (logged.outcome === "refused") throw refuseReview({ ...logged, remedy: { ...logged.remedy,
        text: `${logged.remedy.text} The launch ${launchId} is stored, so name it as launchId and leave launch out.` } });
      entered.add(launchId);
    },
  };
}

/** check a review of a head at a generation, with no launch yet, and throw what refuses it */
export async function checkReview(input: Parameters<typeof checkAutonomyAct>[0], generation: string | undefined, head = "HEAD"): Promise<ActAdmission<ReviewAct>> {
  const checked = await checkAutonomyAct<ReviewAct>(input, { act: { kind: "review", head }, namedBy: NAMED_BY, generation: generation ?? null, approval: null });
  if (checked.outcome === "refused") throw new ReviewRunRefusalError(checked);
  return checked;
}

function entryTarget({ store }: ReviewInvocationInput) {
  if (store === undefined) throw new Error("A look is logged in the store it was checked in.");
  return { store, provenance: { verb: "review", lifecycleAction: "edit" }, now: () => new Date(), random: Math.random };
}
