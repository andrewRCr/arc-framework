/** the rules for a merge given ahead, over merges this repository has made: each gets the verdict an earlier replay gave it */
import { resolve } from "node:path";

import { beforeAll, expect, it } from "vitest";

import type { RawGitExec } from "../../src/lib/git/exec.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { readChangeRange } from "../../src/lib/merge-given-ahead/change-range.js";
import { parseGivenAheadSettings } from "../../src/lib/merge-given-ahead/settings.js";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import { findStandingWord } from "../../src/lib/merge-word/standing-word.js";
import { checkGivenAheadConditions } from "../../src/scripts/integration/given-ahead-conditions.js";
import { CLONE, MERGE_ENTRIES, withLogged } from "../fixtures/merge-word-log.js";
import { RECORDED_MERGES, type RecordedEvent, type RecordedMerge } from "../fixtures/recorded-merges.js";

/** the paths and the limit that the replay went by */
const SETTINGS = parseGivenAheadSettings([
  "merge.given_ahead: true",
  "merge.given_ahead_excluded_paths: [*src/lib/store/*, *hooks*, *lock*, *migrat*, *schema*, *.github/workflows*, *DEV-RULES*, *release/*, *arc-checks*]",
  "merge.given_ahead_max_lines: 400",
].join("\n"));

/** stands in for what a recorded merge doesn't hold, and decides none of its verdicts */
const DIGEST = canonicalDigest("not recorded");

const checkoutRoot = resolve(import.meta.dirname, "../../../..");
const execHere = createRawGitExec(checkoutRoot);
/** Git in this clone alone: an object it lacks fails the test, where Git could otherwise fetch it from the host */
const git: RawGitExec = (args, options) => execHere(args, { ...options, objectAccess: "local-only" });

/** the commit a merge landed on, and the head it landed */
interface Parents { readonly base: string; readonly head: string }
const parentsOf = new Map<number, Parents>();

beforeAll(async () => {
  const asked = RECORDED_MERGES.flatMap(({ mergeCommit }) => [`${mergeCommit}^1`, `${mergeCommit}^2`]);
  const { stdout } = await git(["cat-file", "--batch-check=%(objectname)"], { input: Buffer.from(`${asked.join("\n")}\n`) });
  const found = Buffer.from(stdout).toString("utf8").split("\n");
  const lacking: string[] = [];
  for (const [index, { pullRequest, mergeCommit }] of RECORDED_MERGES.entries()) {
    const [base = "", head = ""] = found.slice(2 * index, 2 * index + 2);
    // Git answers with what it was asked for and `missing` where the merge or that parent isn't here
    if ([base, head].every(id => /^[0-9a-f]{40}$/u.test(id))) parentsOf.set(pullRequest, { base, head });
    else lacking.push(`#${pullRequest} ${mergeCommit}`);
  }
  if (lacking.length > 0) throw new Error(`This clone does not hold ${lacking.length} of the recorded merges with both parents, `
    + `so no verdict was read. If the clone is shallow, run git fetch --unshallow. Not held: ${lacking.join(", ")}`);
});

/** what the built conditions say stops a change by its paths or its size, the paths first. the host, review and other work are not in the record. */
async function stoppedByTerms({ base, head }: Parents): Promise<"path" | "size" | null> {
  const notRecorded = (): Promise<never> => Promise.reject(new Error("A recorded merge holds no answer to this"));
  const { conditions: { paths, size } } = await checkGivenAheadConditions({
    shown: { termsDigest: DIGEST, baseBranch: "main", method: "merge", policyFingerprint: DIGEST },
    plan: { target: { repository: "example/repository", pullRequest: 1, baseRef: "main", headRef: "not-recorded", headSha: head }, baseOid: base, baseBranch: "main" },
    method: { state: "validated", method: "merge", policyFingerprint: DIGEST }, reviewConfigured: true, closure: undefined, checks: undefined,
  }, {
    readSettings: () => Promise.resolve(SETTINGS), readChange: (baseSha, headSha) => readChangeRange({ exec: git, checkoutRoot, baseSha, headSha }),
    readRequiredChecks: notRecorded, readHostReview: notRecorded, readOverlap: notRecorded,
  });
  // history or content this clone lacks also fails a condition, and would then look like a verdict
  for (const answer of [paths, size]) {
    if (answer.state === "unread" || (answer.state === "failed" && answer.reason !== "path-excluded" && answer.reason !== "too-many-lines")) {
      throw new Error(`This change could not be judged here: ${answer.detail}`);
    }
  }
  return paths.state === "failed" ? "path" : size.state === "failed" ? "size" : null;
}

/**
 * the log a merge's events would have left. every ask writes an ending, which stops the word before it, and an answer
 * that gave the word then writes one listing each ending so far. a commit that no ask accounts for writes nothing.
 */
function logOf(events: readonly RecordedEvent[]): string | null {
  let log: string | null = null;
  const endings: string[] = [];
  for (const { kind, head, gaveWord } of events) {
    if (kind === "commit") continue;
    const ending = `e${endings.length}`.padEnd(8, "0"), word = `f${endings.length}`.padEnd(8, "0");
    endings.push(ending);
    log = withLogged(log, ending, MERGE_ENTRIES.ending);
    if (gaveWord) log = withLogged(log, word, { ...MERGE_ENTRIES.word, head, endings: [...endings] });
  }
  return log;
}

/** whether the word that these events left stands for the head that was merged */
function wordStands(events: readonly RecordedEvent[], head: string): boolean {
  const { branch, base } = MERGE_ENTRIES.word;
  const answer = findStandingWord({ log: readErrandLog(logOf(events)), conflicted: false, clone: CLONE, merge: { head, branch, base } });
  if (answer.status === "no-verdict") throw new Error(`The log built for this merge was not read whole: ${JSON.stringify(answer.causes)}`);
  return answer.status === "stands";
}

/** what the rules give one merge: the first of path, size and word that stops it, or a pass */
async function verdictOf({ pullRequest, events }: RecordedMerge): Promise<RecordedMerge["verdict"]> {
  const parents = parentsOf.get(pullRequest);
  if (parents === undefined) throw new Error(`The parents of #${pullRequest} were not read`);
  return await stoppedByTerms(parents) ?? (wordStands(events, parents.head) ? "pass" : "word");
}

// Vitest runs a few of these at once, so the reads of Git overlap without a process for every merge at the same time
it.concurrent.each(RECORDED_MERGES)("gives #$pullRequest the verdict $verdict", async merge => {
  expect(await verdictOf(merge)).toBe(merge.verdict);
});

it("covers every merge of the replay, by the totals it gave", () => {
  const totals = { pass: 0, path: 0, size: 0, word: 0 };
  for (const { verdict } of RECORDED_MERGES) totals[verdict] += 1;
  expect(totals).toEqual({ pass: 37, path: 24, size: 2, word: 7 });
});
