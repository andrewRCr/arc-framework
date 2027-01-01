/** whether a person's approval given ahead stands for one merge, decided from the Errand's log and nothing else */
import type { AutonomyEntry, LoggedEntry, UnknownAutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import type { MalformedListEntry } from "../store/kinds/entry-list.js";
import type { ErrandLogReading } from "./errand-log-read.js";

type LoggedMergeWord = LoggedEntry<Extract<AutonomyEntry, { type: "merge-word" }>>;
/** a word as the log holds it */
export type LoggedWord = Extract<LoggedMergeWord, { entry: "word" }>;

/** the log as its caller read it, and the merge that a word would have to cover */
export interface StandingWordQuestion {
  readonly log: ErrandLogReading;
  /** whether the store holds an open conflict on the log */
  readonly conflicted: boolean;
  /** the ID of the clone that runs the merge */
  readonly clone: string;
  readonly merge: { readonly head: string; readonly branch: string; readonly base: string };
}

/** one part of the rule that failed: no word at all, an entry of another clone, an ending the word doesn't list, or another head, branch or base branch */
export type WordFailure = "no-word" | "other-clone" | "unlisted-ending" | "other-head" | "other-branch" | "other-base";

/** one reason the log can't be read whole, with what a repair has to find */
export type UnreadLogCause =
  | { readonly cause: "unreadable"; readonly reason: string }
  | { readonly cause: "open-conflict" }
  | { readonly cause: "unknown-entry"; readonly entries: readonly UnknownAutonomyEntry[] }
  | { readonly cause: "malformed-entry"; readonly entries: readonly MalformedListEntry[] }
  | { readonly cause: "missing-ending"; readonly endings: readonly string[] };

/** the word that stands, every part of the rule that failed, or why the log gives no verdict and the word it may still hold */
export type StandingWordAnswer =
  | { readonly status: "stands"; readonly word: LoggedWord }
  | { readonly status: "none"; readonly failed: readonly WordFailure[] }
  | { readonly status: "no-verdict"; readonly causes: readonly UnreadLogCause[]; readonly possible: LoggedWord | null };

/**
 * decide whether a word stands for a merge. a log that can't be read whole gives no verdict, whatever else it shows. a
 * missing ending counts only where a word that nothing readable rules out lists it, since an old word would otherwise
 * hold up its log for good.
 */
export function findStandingWord({ log, conflicted, clone, merge }: StandingWordQuestion): StandingWordAnswer {
  const entries = log.status === "read" ? log.entries.filter(isMergeWord) : [];
  const endings = entries.filter(({ entry }) => entry === "ending").map(({ id }) => id);
  const ofOtherClone: readonly WordFailure[] = entries.some(entry => entry.clone !== clone) ? ["other-clone"] : [];
  const judged = entries.filter(isWord).map(word => ({ word, failed: [...ofOtherClone, ...failuresOf(word, endings, merge)] })).sort(closestFirst);
  const open = judged.filter(({ failed }) => failed.length === 0).map(({ word }) => word), [possible = null] = open;
  const missing = new Set(open.flatMap(word => word.endings.filter(id => !endings.includes(id))));
  const causes = unreadCauses(log, conflicted, [...missing]);
  if (causes.length > 0) return { status: "no-verdict", causes, possible };
  if (possible !== null) return { status: "stands", word: possible };
  return { status: "none", failed: judged[0]?.failed ?? ["no-word", ...ofOtherClone] };
}

/** every part of the rule that a word fails by what it says itself */
function failuresOf(word: LoggedWord, endings: readonly string[], merge: StandingWordQuestion["merge"]): WordFailure[] {
  const parts: readonly (readonly [WordFailure, boolean])[] = [
    ["unlisted-ending", endings.some(id => !word.endings.includes(id))],
    ["other-head", word.head !== merge.head], ["other-branch", word.branch !== merge.branch], ["other-base", word.base !== merge.base],
  ];
  return parts.flatMap(([failure, fails]) => fails ? [failure] : []);
}

/** a word and every part of the rule it fails */
interface JudgedWord { readonly word: LoggedWord; readonly failed: readonly WordFailure[] }

/**
 * put the word that fails least first, and of two that fail as much the one that lists more endings, so that an old word
 * adds no reason of its own. the ID settles what is left, since order in a log means nothing.
 */
function closestFirst(one: JudgedWord, other: JudgedWord): number {
  return one.failed.length - other.failed.length || other.word.endings.length - one.word.endings.length || (one.word.id < other.word.id ? -1 : 1);
}

/** every reason the log can't be read whole, where the missing endings are those the caller found to count */
function unreadCauses(log: ErrandLogReading, conflicted: boolean, missing: readonly string[]): UnreadLogCause[] {
  const causes: UnreadLogCause[] = [];
  if (log.status === "unreadable") causes.push({ cause: "unreadable", reason: log.reason });
  if (conflicted) causes.push({ cause: "open-conflict" });
  if (log.status === "read" && log.unknown.length > 0) causes.push({ cause: "unknown-entry", entries: log.unknown });
  if (log.status === "read" && log.malformed.length > 0) causes.push({ cause: "malformed-entry", entries: log.malformed });
  if (missing.length > 0) causes.push({ cause: "missing-ending", endings: missing });
  return causes;
}

function isMergeWord(entry: LoggedEntry): entry is LoggedMergeWord { return entry.type === "merge-word"; }
function isWord(entry: LoggedMergeWord): entry is LoggedWord { return entry.entry === "word"; }
