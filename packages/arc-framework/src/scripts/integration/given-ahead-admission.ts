/** the last step before a merge given ahead is sent: every condition on it, and the stored record that it was admitted */
import type { ErrandLogAppend } from "../../lib/merge-word/errand-log-append.js";
import type { LoggedWord } from "../../lib/merge-word/standing-word.js";
import type { RecordObservation } from "../../lib/store/index.js";
import { renderExplained } from "../../lib/store/pull-consumption.js";
import type { AutonomyEntry } from "../../lib/store/kinds/autonomy-log/index.js";
import type { ErrandMergeRun } from "./errand-merge-host.js";
import type { ApprovedErrandMerge, ErrandMergeResult } from "./errand-merge.js";
import { checkGivenAheadConditions, type GivenAheadPorts } from "./given-ahead-conditions.js";
import type { UnreadCondition } from "./given-ahead-answers.js";
import { composeGivenAheadInput } from "./given-ahead-reads.js";
import { conditionsUnread, unmetConditions } from "./given-ahead-results.js";

/** the command that prints the merge as the next step, which is what names an admitted merge */
const NAMED_BY = "arc review resolve";

/** the entry that admits a merge on an approval given ahead */
export type MergeAdmission = Extract<AutonomyEntry, { type: "act"; word: string }>;

/** what admitting a merge reads and stores beside what the merge command read */
export interface AdmissionPorts {
  /** whether this checkout's settings name a review source */
  readReviewConfigured(): Promise<boolean>;
  readonly conditions: GivenAheadPorts;
  /** store the entry only if the log is still as it was observed */
  recordAdmission(log: RecordObservation, entry: MergeAdmission): Promise<ErrandLogAppend>;
}

/** the approval a merge goes by, and the log as it was when the approval was found in it */
export interface StandingApproval { readonly word: LoggedWord; readonly observed: RecordObservation }

/** a merge that may be sent, or the answer that holds it */
export type Admission = { readonly status: "admitted" } | { readonly status: "held"; readonly answer: ErrandMergeResult };

/**
 * admit a merge by the approval that stands for it. it is admitted only where every condition passed at its head and the
 * log then took an entry that says so, in a write that finds the log as the approval was found in it.
 * @param run - the request, and the merge it was completed to
 * @param approval - the approval and the log it was found in
 * @param read - the merge exactly as it would be sent
 */
export async function admitGivenAheadMerge(run: ErrandMergeRun, { word, observed }: StandingApproval, read: ApprovedErrandMerge,
  ports: AdmissionPorts): Promise<Admission> {
  const { target, method, final } = read.merge, shown = { termsDigest: word.terms, baseBranch: word.base, method: word.method, policyFingerprint: word.policy };
  const { conditions, evidence } = await checkGivenAheadConditions(composeGivenAheadInput(read, shown, await ports.readReviewConfigured()), ports.conditions);
  const coordinates = { observedTarget: target, observedBaseOid: final.baseOid };
  if (evidence === undefined) return { status: "held", answer: unmetConditions(run, conditions, coordinates) };
  const { repository, pullRequest, baseRef: base, headSha: head } = target;
  const stored = await ports.recordAdmission(observed, { type: "act", kind: "merge", namedBy: NAMED_BY,
    target: { repository, pullRequest, base, head, method }, word: word.id, evidence });
  return stored.status === "ok" ? { status: "admitted" }
    : { status: "held", answer: conditionsUnread(run, [describeUnstored(stored.refusal)], coordinates) };
}

/** say why the entry was not stored. a log that changed needs no repair, since the next run reads it as it is by then. */
function describeUnstored({ code, condition, remedy }: Extract<ErrandLogAppend, { status: "refused" }>["refusal"]): UnreadCondition {
  return code === "version-conflict"
    ? { condition: "word", reason: "log-changed", detail: "The Errand's log changed while this merge was checked, so the merge was not admitted.",
      repair: "Run the same request again, which reads the log as it is now." }
    : { condition: "word", reason: "log-unwritten", detail: `The entry that admits this merge could not be stored. ${condition}`, repair: renderExplained([], remedy) };
}
