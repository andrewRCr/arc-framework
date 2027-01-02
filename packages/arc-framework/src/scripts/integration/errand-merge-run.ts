/** the run an approved Errand merge is part of: what holds the merge until a person's logged answer releases it, and the entry the run keeps of it */
import { checkReadAct, enterAutonomyAct, type ActAdmission } from "../../lib/autonomy/act-check.js";
import { refuseAct, type LoggedAct } from "../../lib/autonomy/act-decision.js";
import { describeOtherRequest } from "../../lib/autonomy/merge-release.js";
import { suspendByPublication } from "../../lib/autonomy/publication.js";
import { readAutonomyStanding, type AutonomyStandingInput, type ReadAutonomyStanding } from "../../lib/autonomy/read-standing.js";
import type { RunLogInput } from "../../lib/autonomy/run-log.js";
import { readReviewCheckoutErrandSelection } from "../review-gate/hosts/local/review-errand.js";
import { ReviewRunRefusalError } from "../review-gate/runtime/review-act.js";
import type { ErrandMergeDependencies, ErrandMergeRequest } from "./errand-merge.js";

type MergeAct = Extract<LoggedAct, { readonly kind: "merge" }>;
/** the boundary that gives the command of an approved merge */
const NAMED_BY = "arc autonomy boundary merge";
const VERB = "arc errand merge";

/**
 * bind a merge command to the run of the Errand its checkout holds. an Errand that never had a grant merges as it does
 * without one, and nothing is written
 * @param generation - what came with the request, or undefined where nothing did
 */
export function createErrandMergeRun(input: RunLogInput, generation: string | undefined): NonNullable<ErrandMergeDependencies["run"]> {
  /** read the run as it is now and check the merge against it, or give null where no store could hold one */
  const admit = async ({ approvedTarget: { repository, pullRequest, baseRef, headSha }, mergeMethod: { method } }: ErrandMergeRequest) => {
    const { store, checkoutRoot, exec, identity } = input;
    const selected = store.capabilities.stateOffBranch ? await readReviewCheckoutErrandSelection({ cwd: checkoutRoot, store }) : null;
    if (selected === null) return null;
    const act: MergeAct = { kind: "merge", target: { repository, pullRequest, base: baseRef, head: headSha, method } }, run = { store, owner: selected.workItem, checkoutRoot, exec, identity };
    const standing = await readStanding(run, act);
    await suspendOnOther(input, standing, act);
    const checked = await checkReadAct(run, { act, namedBy: NAMED_BY, generation: generation ?? null, approval: null }, { standing });
    if (checked.outcome === "refused") throw new ReviewRunRefusalError(checked);
    return checked;
  };
  return {
    given: generation === undefined ? {} : { autonomyGeneration: generation },
    check: async request => { await admit(request); },
    // the host was asked a good deal since the check, and where no grant stands no write would show that the log has changed
    enter: async request => { await logMerge(input, await admit(request)); },
  };
}

async function readStanding(run: AutonomyStandingInput, act: MergeAct): Promise<ReadAutonomyStanding> {
  const read = await readAutonomyStanding(run);
  if (read.status === "ok") return read.result;
  throw new ReviewRunRefusalError(refuseAct(act, read.refusal.code, read.refusal.condition, read.refusal.remedy));
}

/** suspend the run where its merge is of another change request than the grant names, which no approval of that merge undoes */
async function suspendOnOther(input: RunLogInput, { release, records: { grant } }: ReadAutonomyStanding, act: MergeAct): Promise<void> {
  const reason = release === null || grant.status !== "whole" ? null : describeOtherRequest(grant.grant, act.target);
  if (reason === null || grant.status !== "whole") return;
  const suspended = await suspendByPublication(input, { grant: grant.grant.id, verb: VERB, reason });
  const held = refuseAct(act, "grant-suspended", `${reason} So the grant is suspended.`, { text: "Ask the boundary, which asks the person." });
  throw new ReviewRunRefusalError(suspended.outcome === "refused" ? { ...suspended, condition: `${reason} ${suspended.condition}`, boundary: held.boundary } : held);
}

async function logMerge({ store, now, random }: RunLogInput, admission: ActAdmission<MergeAct> | null): Promise<void> {
  if (admission === null) return;
  const entered = await enterAutonomyAct({ admission }, { store, now, random, provenance: { verb: "errand", lifecycleAction: "merge" } });
  if (entered.outcome === "refused") throw new ReviewRunRefusalError(entered);
}
