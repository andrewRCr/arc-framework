/** the ref store's search for a record's older version: one walk along the commits of the record's own ref */
import { StoreCreationReceiptReader } from "../commit-creation-receipt.js";
import type { PastVersion, PastVersionInput, SavedVersion } from "../past-version.js";
import type { StoreResult } from "../refusal.js";
import { readRefTips } from "./batch-read.js";
import type { RefBackendContext } from "./context.js";
import { readHistoricalGraph, unavailableRefHistory } from "./history-graph.js";
import { readHistoryPaths } from "./history-paths.js";
import { readHistorySnapshots } from "./history-snapshots.js";
import { locateRecordHistory } from "./history.js";
import { restartOnVanishedStore } from "./repository.js";

/** a commit that changed the record, dated by the clock of the clone that made it */
interface Save { readonly revision: string; readonly savedAt: Date }

/**
 * find the newest version of a record that was saved by a given time
 *
 * the walk follows the first parent of each commit, so where two clones' histories meet it stays on the line of the
 * clone that merged them, and what came in from the other line counts from the merge. It stops at the first commit
 * that changed the record and is old enough, and reads that one version.
 * @param context - the operation's context, or a session's, whose captured refs it then reads
 * @param input - the record and the time
 * @returns the version, or the record's first one when none is that old
 */
export async function readRefPastVersion(context: RefBackendContext, input: PastVersionInput): Promise<StoreResult<PastVersion>> {
  return restartOnVanishedStore(context, async bound => {
    const tips = await readRefTips(bound, { includeHistory: true }), evidence = new StoreCreationReceiptReader();
    const located = await locateRecordHistory(bound, input.reference, tips, evidence);
    if (located.status === "refused") return located;
    const { reference, home, tip } = located.result;
    if (tip === undefined) return { status: "ok", result: { state: "never-saved" } };
    const paths = await readHistoryPaths(bound, reference, home, tip);
    // other records on the ref share its metadata file, so a change to that alone is no new version of this one
    const own = paths.filter(path => path !== home.metadataPath).map(path => `:(literal)${path}`);
    const walk = async (...limits: string[]): Promise<StoreResult<Save[]>> => {
      const walked = await readHistoricalGraph(bound, ["rev-list", "--first-parent", "--no-commit-header", "--format=%H %ct", ...limits, tip, "--", ...own],
        () => unavailableRefHistory(bound, reference, home.ref, tips));
      return walked.status === "refused" ? walked : { status: "ok", result: parseSaves(walked.result) };
    };
    const readVersion = async ({ revision, savedAt }: Save): Promise<StoreResult<SavedVersion>> => {
      const read = await readHistorySnapshots({ ...bound, replayObjects: true }, reference, home, [revision], paths, evidence, undefined, tip, tips);
      if (read.status === "refused") return read;
      const snapshot = read.result.get(revision);
      if (!snapshot) throw new Error("A historical commit has no captured state");
      return { status: "ok", result: { content: snapshot.state.content, savedAt } };
    };
    const newest = await walk(`--min-age=${String(Math.max(0, Math.floor(input.savedBy.getTime() / 1000)))}`, "--max-count=1");
    if (newest.status === "refused") return newest;
    if (newest.result[0]) {
      const version = await readVersion(newest.result[0]);
      return version.status === "refused" ? version : { status: "ok", result: { state: "saved", version: version.result } };
    }
    const all = await walk();
    if (all.status === "refused") return all;
    const oldest = all.result.at(-1);
    if (!oldest) return { status: "ok", result: { state: "never-saved" } };
    const first = await readVersion(oldest);
    return first.status === "refused" ? first : { status: "ok", result: { state: "younger", first: first.result } };
  });
}

function parseSaves(stdout: string): Save[] {
  return stdout.split("\n").filter(Boolean).map(line => {
    const [revision, seconds] = line.split(" ");
    if (!revision || !/^\d+$/u.test(seconds ?? "")) throw new Error("Malformed Git history response");
    return { revision, savedAt: new Date(Number(seconds) * 1000) };
  });
}
