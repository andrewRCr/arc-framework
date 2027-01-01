/** the reads an offer to approve a merge ahead rests on, each of them passing, for a test that changes one */
import { parseGivenAheadSettings } from "../../src/lib/merge-given-ahead/settings.js";
import type { HeldErrand, WordOfferReads } from "../../src/lib/merge-word/offer.js";
import { RecordVersionSchema } from "../../src/lib/store/identity.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/index.js";
import { resolveMergeMethod } from "../../src/scripts/review-gate/merge-method.js";
import { CLONE, commitOf } from "./merge-word-log.js";

/** the Errand asked about, as its stored record names it */
export const HELD_ERRAND: HeldErrand = { slug: "tidy-imports", claimId: "ab".repeat(16), branch: "chore/tidy-imports",
  workItem: OwnerIdentitySchema.parse({ type: "work-item", name: "tidy-imports", uid: "3f2b8c1e-7a64-4d0b-9c55-1e2f3a4b5c6d" }) };
/** where its log is stored */
export const LOG_REFERENCE = recordReferences["work-item/autonomy-log"](HELD_ERRAND.workItem);

/** the base branch's settings with the step on */
export const STEP_ON = "merge.given_ahead: true\nmerge.given_ahead_excluded_paths: [.github/*, *schema*]\nmerge.given_ahead_max_lines: 400\n";
/** the base branch's copy of the settings given */
export const baseCopyOf = (text: string): WordOfferReads["baseCopy"] => async () => ({ branch: "main", commit: commitOf("c"), settings: parseGivenAheadSettings(text) });

/** a log as the store gives it, or no log */
export const loggedAs = (content: string | null): Awaited<ReturnType<WordOfferReads["log"]>> => ({ clone: CLONE, content,
  observed: { reference: LOG_REFERENCE, expected: content === null ? null : { version: RecordVersionSchema.parse(commitOf("d")), conflicts: [] } } });

/** every read passing, over the log given, but for those replaced */
export function passingReads(content: string | null, replaced: Partial<WordOfferReads> = {}): WordOfferReads {
  return {
    checkout: async () => ({ stateOffBranch: true, protection: "full", branch: HELD_ERRAND.branch, errand: HELD_ERRAND }),
    baseCopy: baseCopyOf(STEP_ON),
    remotes: async () => ({ remotes: [{ name: "origin", role: "push" }], stop: null }),
    log: async () => loggedAs(content),
    reviewSources: async () => ["delegated-agent"],
    change: async () => ({ kind: "read", paths: ["src/a.ts"], size: { kind: "known", metrics: { lines: 40, files: 1 } } }),
    host: async base => ({ requiredChecks: ["test"], method: await resolveMergeMethod("merge", { resolveRepository: async () => "example/project",
      readPolicy: async () => ({ merge: true, rebase: false, squash: true }) }, "example/project", "non-delivery", base) }),
    ...replaced,
  };
}
