/** an approved Errand whose merge was given ahead, at the same stand-in host, with a log that the real writer made */
import { parseGivenAheadSettings } from "../../src/lib/merge-given-ahead/settings.js";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import { OwnerIdentitySchema, RecordVersionSchema, recordReferences, type RecordObservation } from "../../src/lib/store/index.js";
import type { ErrandMergeResult } from "../../src/scripts/integration/errand-merge.js";
import type { ErrandWordLog } from "../../src/scripts/integration/errand-merge-word-log.js";
import { GivenAheadMergeRequestSchema, mergeErrandGivenAhead, type GivenAheadMergeDependencies } from "../../src/scripts/integration/errand-merge-word.js";
import type { GivenAheadPorts } from "../../src/scripts/integration/given-ahead-conditions.js";
import type { RequiredChecksObservationResult } from "../../src/scripts/review-gate/checks-await.js";
import type { ReviewClosure } from "../../src/scripts/review-gate/review-closure-schema.js";
import { CLONE, errandLog, MERGE_ENTRIES } from "../fixtures/merge-word-log.js";
import { approvedErrand, identity, type ErrandArranged } from "./approved-errand.js";
import { BASE, digest, HEAD, oid, planned, target, type Host } from "./approved-merge.js";
import { observed } from "./host-merge-answers.js";

export const ENDING = "1a2b3c4d", WORD = "4d5e6f70", LATER = "5e6f7081", ACT = "6f708192";
export const { ending } = MERGE_ENTRIES;

const settings = parseGivenAheadSettings("merge.given_ahead: true\nmerge.given_ahead_excluded_paths: [.github/*]\n");
if (settings.state !== "on") throw new Error("Expected settings that let a merge be given ahead.");
/** the base branch's settings, which the approval was shown with */
export const terms = settings;

/** an approval of exactly the merge the host holds, listing the first ending */
export const word = { ...MERGE_ENTRIES.word, head: HEAD, branch: target.headRef, policy: digest("d"), terms: terms.termsDigest, endings: [ENDING] };
/** a log whose one approval stands */
export const standing = errandLog([ENDING, ending], [WORD, word]);

/** a review that credits a complete pass and holds nothing against the merge */
export const reviewed: ReviewClosure = { blockers: [], retired: [],
  codeBar: { completeProducerId: "pass-2", throughProducerId: "pass-2", critical: 0, major: 0, localFixReads: false } };
/** a required check that ran and succeeded */
export const succeeded: RequiredChecksObservationResult = { ...observed, state: "green", nextAction: "complete",
  checks: [{ name: "CI", state: "green" }], succeeded: ["CI"] };
/** what the conditions read of their own, where nothing stands against the merge */
export const clear: GivenAheadPorts = {
  readSettings: async () => terms,
  readChange: async () => ({ kind: "read", paths: ["src/a.ts", "src/b.ts"], size: { kind: "known", metrics: { lines: 40, files: 2 } } }),
  readRequiredChecks: async () => ["CI"],
  readHostReview: async () => ({ state: "clear" }),
  readOverlap: async () => ({ state: "clean", items: 3, fetch: { status: "done" } }),
};
/** the entry that admits this merge, at the base the plan read */
export const act = { type: "act", kind: "merge", namedBy: "arc review resolve",
  target: { repository: target.repository, pullRequest: target.pullRequest, base: target.baseRef, head: HEAD, method: "merge" }, word: WORD,
  evidence: { settings: BASE, method: digest("d"), paths: 2, size: 40, review: "pass-2", checks: 1, hostReview: 0, overlap: 3 } } as const;

const owner = OwnerIdentitySchema.parse({ type: "work-item", name: identity.slug });
const reference = recordReferences["work-item/autonomy-log"](owner);

/** a log as a clone reads it after its pull, at one version, with as many open conflicts as a case gives it */
export function readLog(text: string | null, { clone = CLONE, conflicts = 0 } = {}): ErrandWordLog {
  const observation: RecordObservation = { reference, expected: text === null ? null : { version: RecordVersionSchema.parse("log-v1"),
    conflicts: Array.from({ length: conflicts }, (_, index) => recordReferences["work-item/conflict-record"](owner, String(index).repeat(64))) } };
  return { status: "read", clone, log: readErrandLog(text), observed: observation };
}

/** an entry that was asked to admit a merge, with the log it was bound to and the host as it was at that moment */
export interface Admitted { readonly log: RecordObservation; readonly entry: object; readonly host: Host }

export type GivenAheadArranged = Omit<ErrandArranged, "overrides"> & {
  overrides?: Partial<GivenAheadMergeDependencies>;
  /** what the conditions read, where a case changes it */
  conditions?: Partial<GivenAheadPorts>;
};

/**
 * an Errand that meets every condition, at a host that merges whatever it is asked to, whose log is the one given.
 * `reads` counts how often the log was read, and `admitted` keeps each entry that was stored.
 */
export function givenAheadErrand(log: ErrandWordLog = readLog(standing), { overrides = {}, conditions = {}, ...arranged }: GivenAheadArranged = {}) {
  const errand = approvedErrand({ checks: () => succeeded, ...arranged }), reads = { log: 0 }, admitted: Admitted[] = [];
  const request = GivenAheadMergeRequestSchema.parse({ schemaVersion: 1, kind: "given-ahead", identity, approvedTarget: target, lane: "reviewed" });
  const dependencies: GivenAheadMergeDependencies = {
    ...errand.dependencies,
    readClosure: async () => reviewed,
    readWordLog: async () => { reads.log += 1; return log; },
    readReviewConfigured: async () => true,
    conditions: { ...clear, ...conditions },
    recordAdmission: async (observation, entry) => {
      admitted.push({ log: observation, entry, host: { ...errand.host } });
      return { status: "ok", result: { id: ACT, written: { reference: observation.reference, version: RecordVersionSchema.parse("log-v2"), conflicts: [] } } };
    },
    ...overrides,
  };
  return { ...errand, request, completed: errand.request, reads, admitted, dependencies,
    merge: (): Promise<ErrandMergeResult> => mergeErrandGivenAhead(request, dependencies) };
}

/** make the base move as the first merge is sent, which the host then refuses, and accept the next one */
export function movingBase({ host, dependencies }: Pick<ReturnType<typeof givenAheadErrand>, "host" | "dependencies">): void {
  let base = BASE;
  const { mergePinned } = dependencies;
  dependencies.readFinalPlan = async asked => {
    const plan = planned(asked), { observation } = plan;
    return { ...plan, baseOid: base, observation: { ...observation, feasibility: { state: "clean", base, head: HEAD }, admission: { ...observation.admission, base } } };
  };
  dependencies.mergePinned = async (asked, method) => {
    if (base !== BASE) return mergePinned(asked, method);
    base = oid("a");
    host.merges += 1;
    return { state: "refused", target: asked, detail: "Base branch was modified." };
  };
}
