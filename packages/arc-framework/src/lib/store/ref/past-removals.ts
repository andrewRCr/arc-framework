/** the ref store's search for past removals: one walk of the commit messages of the lists it covers */
import { isCompletedGitFailure, isGitProcessError, type GitProcessError } from "../../git/process-error.js";
import { parseCommitRemovals } from "../commit-provenance.js";
import { selectPastRemovals, type PastRemovals, type PastRemovalsInput, type RemovalBatch, type UnreadRemovals } from "../past-removals.js";
import { personalRefFamily, type PersonalFamily } from "../personal-answer.js";
import type { StoreResult } from "../refusal.js";
import { readBatchObjects, readRefTips } from "./batch-read.js";
import { matchesFamilyRef } from "./codec.js";
import type { RefBackendContext } from "./context.js";
import { restartOnVanishedStore } from "./repository.js";
import { readUnitsWithoutHistory } from "./units-without-history.js";

/** the walk over a period starts this much before it, since a clone with a slow clock dates a later write earlier */
const CLOCK_SLACK_SECONDS = 86_400;

/**
 * find why entries were removed, from the message of each commit that records a removal
 *
 * the walk is given the refs of the lists it covers and no others, so another person's ref is never read. the names of
 * ended units come from the archive and the registry, which only a search of every list reads.
 * @param context - the operation's context, or a session's, whose captured refs it then reads
 * @param input - which lists, and which IDs or period
 * @returns the removals, newest first, beside each part that could not be searched
 */
export async function readRefPastRemovals(context: RefBackendContext, input: PastRemovalsInput): Promise<StoreResult<PastRemovals>> {
  const identity = await context.identity();
  return restartOnVanishedStore(context, async bound => {
    const tips = await readRefTips(bound, { includeHistory: input.lists === "all" });
    const covered = [...tips].filter(([ref]) => coversOwn(input, personalRefFamily(ref, identity)) || matchesFamilyRef(ref, "project-inbox")
      || input.lists === "live" && matchesFamilyRef(ref, "work-item")
      || input.lists === "all" && (matchesFamilyRef(ref, "project-vector") || matchesFamilyRef(ref.replace("refs/arc/history/", "refs/arc/"), "work-item")));
    const walked = await walkRemovalCommits(bound, covered, input.lists === "all" ? undefined : input.since);
    const recorded = readRecordedRemovals(walked.commits, "since" in input ? input.since : undefined);
    const ended = input.lists === "all" ? await readUnitsWithoutHistory(bound, tips) : { units: [], unread: [] };
    return { status: "ok", result: { removals: selectPastRemovals(recorded.batches, input, identity),
      unitsWithoutHistory: ended.units, unread: [...recorded.unread, ...walked.unread, ...ended.unread], personalSearched: identity !== null && input.lists !== "live" } };
  });
}

/** whether a search covers the reader's own list that a ref of theirs holds: their inbox, or their direction document */
function coversOwn({ lists }: PastRemovalsInput, family: PersonalFamily | undefined): boolean {
  return family === "personal" ? lists !== "live" : family === "user-vector" && lists === "all";
}

/** one commit whose message carries a removal trailer */
interface RemovalCommit { readonly oid: string; readonly committedAt: Date; readonly message: string }
interface RemovalWalk { readonly commits: readonly RemovalCommit[]; readonly unread: readonly UnreadRemovals[] }

/** walk the refs together; a ref whose history is damaged is walked alone, which still gives the commits newer than the damage */
async function walkRemovalCommits(context: RefBackendContext, refs: readonly (readonly [ref: string, tip: string])[], since?: Date): Promise<RemovalWalk> {
  const [first] = refs;
  if (!first) return { commits: [], unread: [] };
  const oldest = since && Math.max(0, Math.floor(since.getTime() / 1000) - CLOCK_SLACK_SECONDS);
  try {
    const stdout = await context.execInput(["rev-list", "--stdin", "--no-commit-header", "--encoding=UTF-8", "--basic-regexp",
      "--grep=^Arc-Removals: ", "--format=%H %ct%n%B%x00", ...oldest === undefined ? [] : [`--max-age=${String(oldest)}`]],
    `${refs.map(([, tip]) => tip).join("\n")}\n`, { cwd: context.checkoutRoot, objectAccess: "local-only", diagnosticLocale: "stable" });
    return { commits: parseWalk(stdout), unread: [] };
  } catch (error) {
    if (!isGitProcessError(error) || !await namesUnavailableObject(context, error)) throw error;
    if (refs.length === 1) return { commits: parseWalk(error.stdout), unread: [damagedHistory(first[0])] };
    const middle = Math.ceil(refs.length / 2);
    const halves = [await walkRemovalCommits(context, refs.slice(0, middle), since), await walkRemovalCommits(context, refs.slice(middle), since)];
    return { commits: halves.flatMap(({ commits }) => commits), unread: halves.flatMap(({ unread }) => unread) };
  }
}

/** whether a completed walk failed on an object that is missing or damaged here, however Git words it */
async function namesUnavailableObject(context: RefBackendContext, error: GitProcessError): Promise<boolean> {
  if (!isCompletedGitFailure(error)) return false;
  const named = new Set(error.stderr.match(/\b(?:[0-9a-f]{64}|[0-9a-f]{40})\b/gu));
  const objects = await readBatchObjects({ ...context, writeEvidence: undefined, batchReader: undefined }, [...named]);
  return [...objects.values()].includes(null);
}

/** a walk that failed part way ends in an unfinished commit, which has no terminator and is dropped */
function parseWalk(stdout: string): RemovalCommit[] {
  return stdout.split("\0").slice(0, -1).map(block => {
    const [header = "", ...message] = block.trimStart().split("\n"), [oid = "", seconds] = header.split(" ");
    return { oid, committedAt: new Date(Number(seconds) * 1000), message: message.join("\n") };
  });
}

function readRecordedRemovals(commits: readonly RemovalCommit[], since?: Date): { batches: RemovalBatch[]; unread: UnreadRemovals[] } {
  const batches: RemovalBatch[] = [], unread: UnreadRemovals[] = [], named = new Set<string>();
  for (const { oid, committedAt, message } of commits) {
    const recorded = parseCommitRemovals(message);
    if (recorded) { batches.push({ ...recorded, writtenAt: committedAt }); continue; }
    // one write can make several commits, all with its batch ID, and is named once
    const batch = /^Arc-Batch: .+$/mu.exec(message)?.[0] ?? oid;
    if (named.has(batch) || since && committedAt < since) continue;
    named.add(batch);
    unread.push({ at: oid, condition: `The removals that commit ${oid} records cannot be read by this version of ARC.`,
      remedy: { text: "Search again with the version of ARC that wrote them, or read the commit's message in the store repository." } });
  }
  return { batches, unread };
}

function damagedHistory(ref: string): UnreadRemovals {
  return { at: ref, condition: `Part of the history of ${ref} is missing or damaged, so some removals there may not be shown.`,
    remedy: { text: `Restore or fetch the missing history objects of ${ref} in the store repository, then search again.` } };
}
