/** what a merge given ahead reads and stores beside an Errand's ordinary merge, bound to one checkout, its store and its host */
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { appendToErrandLog } from "../../lib/merge-word/errand-log-append.js";
import { hostedGhRunner, type HostedProcessRunner } from "../review-gate/hosted/gh-process.js";
import { parseReviewSourceIds } from "../review-gate/policy/lane-policy-config.js";
import type { ReviewCheckoutReads } from "../review-gate/runtime/command-reads.js";
import { readErrandWordLog, type ErrandWordLogInput } from "./errand-merge-word-log.js";
import type { GivenAheadMergeDependencies } from "./errand-merge-word.js";
import type { ErrandMergeDependencies } from "./errand-merge.js";
import { createGivenAheadPorts } from "./given-ahead-reads.js";

/** the checkout a merge given ahead runs in, with the reads and the store its command holds open */
export interface GivenAheadCheckout extends Omit<ErrandWordLogInput, "reads"> {
  readonly reads: Pick<ReviewCheckoutReads, "exec" | "live" | "rawExec" | "store" | "withLiveReads">;
  readonly hostedRunner?: HostedProcessRunner;
}

/** bind them, over the ports the ordinary merge goes by */
export function createGivenAheadMergeDependencies(merging: ErrandMergeDependencies, checkout: GivenAheadCheckout): GivenAheadMergeDependencies {
  const { reads, cwd, identity, hostedRunner = hostedGhRunner } = checkout, { exec, live, store } = reads;
  return {
    ...merging,
    readWordLog: () => readErrandWordLog(checkout),
    readReviewConfigured: async () => parseReviewSourceIds((await readConfigSettings(cwd)).settings["review.standard_sources"]).length > 0,
    conditions: createGivenAheadPorts({ cwd, exec, rawExec: reads.rawExec(), runner: hostedRunner, store, live, identity }),
    // through the command's own store and not the live one, so that what the merge reads next is read after this write
    recordAdmission: (log, entry) => appendToErrandLog(store, { log, entry, draw: { at: new Date(), random: Math.random },
      provenance: { verb: "errand-merge", lifecycleAction: "admit" } }),
  };
}
