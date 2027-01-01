/** what an Errand's close says in the Errand's log: the merge that landed, where the log holds an approval given ahead or an ending */
import { prepareErrandLogWrite, readStoredErrandLog } from "../merge-word/errand-log-append.js";
import type { ErrandRuntimeStorageOptions } from "../store/errand-runtime-transactions.js";
import { recordReferences } from "../store/identity.js";
import { parseAutonomyLog, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import type { ChangeRequestLifecycleEvidence } from "./change-request-lifecycle.js";

type LandedClose = Extract<AutonomyEntry, { type: "close" }>;
type PlanCompanions = NonNullable<ErrandRuntimeStorageOptions["planCompanions"]>;

const NOTHING_TO_ADD = { status: "ok", result: { writes: [], observations: [] } } as const;

/**
 * plan the log entry that goes in with the write that retires an Errand's claim. the plan is made as that write is, so it
 * goes by the log that the write's own pull left.
 * @returns the plan for that one write, or no member where the store keeps no logs or nothing landed
 */
export function planLandingEntry({ store, now }: ErrandRuntimeStorageOptions, lifecycle: ChangeRequestLifecycleEvidence | null): { planCompanions?: PlanCompanions } {
  const entry = landedClose(lifecycle);
  if (entry === null || !store?.capabilities.stateOffBranch) return {};
  return { planCompanions: async primary => {
    if (primary === null) return NOTHING_TO_ADD;
    const reference = recordReferences["work-item/autonomy-log"](primary.reference.owner), read = await readStoredErrandLog(store, reference);
    if (read.status === "refused") return read;
    if (read.result === null || !lacksLanding(read.result.content, entry)) return NOTHING_TO_ADD;
    const prepared = prepareErrandLogWrite(reference, read.result, { entry, draw: { at: new Date(now?.() ?? Date.now()), random: Math.random } });
    return prepared.status === "refused" ? prepared : { status: "ok", result: { writes: [prepared.result.write], observations: [] } };
  } };
}

/** the entry for a merge the host confirmed. both commands name the repository as the origin does, so they write the same one. */
function landedClose(lifecycle: ChangeRequestLifecycleEvidence | null): LandedClose | null {
  if (lifecycle?.kind !== "merged" || lifecycle.mergeCommitSha === undefined || lifecycle.pullRequest === undefined) return null;
  const { changeRequest: { repositoryRef: repository, headSha: head }, pullRequest, mergeCommitSha: mergeCommit } = lifecycle;
  return { type: "close", landed: { repository, pullRequest, head, mergeCommit } };
}

/** whether a log holds an approval or an ending and not yet this landing, which its request and its merge commit name */
function lacksLanding(log: string, { landed: { pullRequest, mergeCommit } }: LandedClose): boolean {
  const { entries } = parseAutonomyLog(log);
  return entries.some(({ type }) => type === "merge-word")
    && !entries.some(held => held.type === "close" && held.landed.pullRequest === pullRequest && held.landed.mergeCommit === mergeCommit);
}
