/** an approved Errand whose merge was given ahead, at the same stand-in host, with a log that the real writer made */
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import { OwnerIdentitySchema, RecordVersionSchema, recordReferences, type RecordObservation } from "../../src/lib/store/index.js";
import { readApprovedMerge, sendErrandMerge, type ErrandMergeResult } from "../../src/scripts/integration/errand-merge.js";
import type { ErrandWordLog } from "../../src/scripts/integration/errand-merge-word-log.js";
import { GivenAheadMergeRequestSchema, mergeErrandGivenAhead, type GivenAheadMergeDependencies } from "../../src/scripts/integration/errand-merge-word.js";
import { CLONE, errandLog, MERGE_ENTRIES } from "../fixtures/merge-word-log.js";
import { approvedErrand, identity, type ErrandArranged } from "./approved-errand.js";
import { digest, HEAD, target } from "./approved-merge.js";

export const ENDING = "1a2b3c4d", WORD = "4d5e6f70", LATER = "5e6f7081";
export const { ending } = MERGE_ENTRIES;
/** an approval of exactly the merge the host holds, listing the first ending */
export const word = { ...MERGE_ENTRIES.word, head: HEAD, branch: target.headRef, policy: digest("d"), endings: [ENDING] };
/** a log whose one approval stands */
export const standing = errandLog([ENDING, ending], [WORD, word]);

const owner = OwnerIdentitySchema.parse({ type: "work-item", name: identity.slug });
const reference = recordReferences["work-item/autonomy-log"](owner);

/** a log as a clone reads it after its pull, at one version, with as many open conflicts as a case gives it */
export function readLog(text: string | null, { clone = CLONE, conflicts = 0 } = {}): ErrandWordLog {
  const observed: RecordObservation = { reference, expected: text === null ? null : { version: RecordVersionSchema.parse("log-v1"),
    conflicts: Array.from({ length: conflicts }, (_, index) => recordReferences["work-item/conflict-record"](owner, String(index).repeat(64))) } };
  return { status: "read", clone, log: readErrandLog(text), observed };
}

export type GivenAheadArranged = Omit<ErrandArranged, "overrides"> & { overrides?: Partial<GivenAheadMergeDependencies> };

/** an Errand at a host that merges whatever it is asked to, whose log is the one given; `reads` counts how often it was read */
export function givenAheadErrand(log: ErrandWordLog = readLog(standing), { overrides = {}, ...arranged }: GivenAheadArranged = {}) {
  const errand = approvedErrand(arranged), reads = { log: 0 };
  const request = GivenAheadMergeRequestSchema.parse({ schemaVersion: 1, kind: "given-ahead", identity, approvedTarget: target, lane: "reviewed" });
  const dependencies: GivenAheadMergeDependencies = { ...errand.dependencies, readWordLog: async () => { reads.log += 1; return log; }, ...overrides };
  const run = { submitted: request, completed: errand.request };
  /** the merge once its approval is found and nothing holds it, which no build sends yet */
  const send = async (): Promise<ErrandMergeResult> => {
    const { stopped, merge, identity: current } = await readApprovedMerge(run, dependencies);
    if (stopped !== undefined) throw new Error(`Stopped before it was sent: ${stopped.detail}`);
    return sendErrandMerge(merge, current, {}, dependencies);
  };
  return { ...errand, request, completed: errand.request, reads, dependencies, merge: () => mergeErrandGivenAhead(request, dependencies), send };
}
