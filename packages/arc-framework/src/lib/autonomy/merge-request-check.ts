/** compare the merge that a result asks for with what this checkout says of it, so that nobody is asked about one that a session or an old result made up */
import { errandMergeArgv } from "../../scripts/integration/errand-merge-host.js";
import { ErrandMergeRequestSchema } from "../../scripts/integration/errand-merge.js";
import { mergeMethodResolveArgv } from "../../scripts/review-gate/merge-method.js";
import { readConfigSettings } from "../config/status-reader.js";
import { resolveChangeRequestLifecycleConfiguration } from "../errand/change-request-lifecycle.js";
import { RESOLVE, type ReadyMerge, type ResultRefusal } from "./boundary-act.js";
import type { ReviewAnswer } from "./merge-ask.js";
import { quoteLine } from "./quoted.js";
import type { OpenRunLog, RunLogInput } from "./run-log.js";

/** one thing the result says that this checkout says otherwise */
interface Difference { readonly name: string; readonly there: string; readonly here: string }

/**
 * check a ready merge against the Errand's record, its remote and the project's settings. the change request's number and the
 * host's answer are the host's alone, which the merge command reads for itself
 * @returns why no merge is asked about, or null where the two agree
 */
export async function checkMergeRequest({ request, command }: ReadyMerge, { errand }: Pick<OpenRunLog, "errand">, { exec, checkoutRoot }: RunLogInput): Promise<ResultRefusal | null> {
  const { identity } = ErrandMergeRequestSchema.parse(command.stdin), { slug, branch } = errand.record, { settings } = await readConfigSettings(checkoutRoot);
  const base = settings["branch.base"].trim(), method = settings["merge.strategy"], repository = (await resolveChangeRequestLifecycleConfiguration(exec, base, "origin", true))?.repositoryRef ?? "none";
  const pairs: readonly (readonly [name: string, there: string, here: string])[] = [["the Errand", identity.slug, slug], ["its branch", identity.branch, branch],
    ["the repository", request.repository.toLowerCase(), repository.toLowerCase()], ["the base branch", request.base, base], ["the merge method", request.method, method],
    ["the command", command.argv.join(" "), errandMergeArgv({ identity }).join(" ")]];
  const differ = pairs.flatMap(([name, there, here]): Difference[] => there === here ? [] : [{ name, there, here }]), [first, ...others] = differ;
  if (first === undefined) return null;
  const methodAlone = others.length === 0 && first.name === "the merge method";
  return { outcome: "refused", reason: "result-differs", condition: `The result and this checkout do not ask for the same merge: ${differ.map(({ name, there, here }) => `${name} is ${quoteLine(there)} in the result and ${quoteLine(here)} here`).join("; ")}.`,
    remedy: methodAlone ? { text: "Resolve the method again, and set the result's continuation.stdin.mergeMethod to what it returns.", argv: [...mergeMethodResolveArgv("non-delivery", base)] }
      : { text: 'Send the review request with "errandAct": "merge" to arc review resolve again, and give that whole result here as `result`.', argv: RESOLVE } };
}

/** refuse to ask for a merge that review still holds, and name what it needs. there is no refusal where review has settled, was stopped, or is switched off */
export function refuseOpenReview(answer: ReviewAnswer): ResultRefusal | null {
  if (answer.by !== "open" && answer.by !== "unread") return null;
  const again = "Then ask arc review resolve for the merge again, and give its whole result here.";
  return answer.by === "open" ? { outcome: "refused", reason: "review-open", condition: "Review has not settled at this head, and nobody has stopped it. So nobody is asked for its merge yet.", remedy: { text: `${answer.needs} ${again}`, argv: RESOLVE } }
    : { outcome: "refused", reason: "review-unread", condition: `What review says of this head can't be read, so nobody is asked for its merge: ${answer.detail}`, remedy: { text: `Put that right. ${again}`, argv: RESOLVE } };
}
