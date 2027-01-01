/** an Errand's log as this clone holds it once it was brought up to date, or why it can't be gone by */
import { readBackingRepository } from "../../lib/config/status-reader.js";
import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import { readErrandLog, type ErrandLogReading } from "../../lib/merge-word/errand-log-read.js";
import { readStoreGitDirectories } from "../../lib/store/checkout-location.js";
import { readStoreRemoteRoles, type StoreRemoteRoles } from "../../lib/store/create.js";
import { createDefaultRefStorePorts } from "../../lib/store/default-ports.js";
import { OwnerIdentitySchema, recordReferences, type OwnerIdentity, type PullResult, type RecordObservation, type Remedy, type Store,
  type StoreRefusal, type StoreResult } from "../../lib/store/index.js";
import { sameOwner } from "../../lib/store/identity.js";
import { getOrCreateMachineId } from "../../lib/store/machine-id.js";
import { renderExplained, renderPullNotice, uniquePullNotices, writePullNotices } from "../../lib/store/pull-consumption.js";
import type { ReviewCheckoutReads } from "../review-gate/runtime/command-reads.js";
import type { UnreadCondition } from "./given-ahead-answers.js";

/** the log, with the clone that read it, and its version and conflicts as they were read, for a write that has to find it unchanged */
export interface CurrentErrandLog {
  readonly status: "read";
  readonly clone: string;
  readonly log: ErrandLogReading;
  readonly observed: RecordObservation;
}

/** the log, a source this clone also reads state from and never merges, or each reason the log may not be whole */
export type ErrandWordLog = CurrentErrandLog
  | { readonly status: "read-source"; readonly remotes: readonly string[] }
  | { readonly status: "unread"; readonly conditions: readonly UnreadCondition[] };

/** the checkout whose store holds the log, and the Errand it belongs to */
export interface ErrandWordLogInput {
  readonly reads: Pick<ReviewCheckoutReads, "exec" | "live" | "withLiveReads">;
  readonly cwd: string;
  readonly identity: string;
  readonly errand: { readonly slug: string; readonly claimId: string };
  /** where a notice the pull raised about other work is written, since the next pull does not raise it again */
  readonly writeNotice?: (line: string) => void;
}

/** one thing a pull reported about this clone's state as a whole */
type PulledState = PullResult["states"][number];
/** one thing a pull raised about what it fetched */
type PulledNotice = PullResult["pulls"][number]["notices"][number];

/**
 * bring the Errand's log up to date and read it, all of it in one live view of the store. a read source is looked for
 * first, since its state is never merged and no pull would make the log whole. every cause is kept, so one run names
 * each repair.
 */
export async function readErrandWordLog({ reads, cwd, identity, errand, writeNotice }: ErrandWordLogInput): Promise<ErrandWordLog> {
  const ports = createDefaultRefStorePorts({ checkoutRoot: cwd, exec: reads.exec, backingRepository: () => readBackingRepository(cwd) });
  return reads.withLiveReads(async () => {
    const sources = remotesWith(await readStoreRemoteRoles(ports), "read");
    if (sources.length > 0) return { status: "read-source", remotes: sources };
    const pull = await reads.live.pull();
    // a first pull can give a remote its role, so what the pull had to fetch goes by the roles it left
    const roles = await readStoreRemoteRoles(ports), { commonDir } = await readStoreGitDirectories(ports);
    const clone = await getOrCreateMachineId({ commonGitDir: commonDir, identity, fs: ports.fs });
    const found = await findErrandLog(reads.live, errand);
    const judged = judgePull(pull, roles, found.owner);
    writePullNotices(judged.elsewhere.map(renderPullNotice), writeNotice);
    if ("refusal" in found) return { status: "unread", conditions: [...judged.conditions,
      unreadWord("log-unread", `The Errand's log could not be read. ${found.refusal.condition}`, found.refusal.remedy)] };
    if (judged.conditions.length > 0) return { status: "unread", conditions: judged.conditions };
    return { status: "read", clone, log: readErrandLog(found.content), observed: found.observed };
  });
}

function remotesWith({ remotes }: StoreRemoteRoles, wanted: "push" | "read"): string[] {
  return remotes.filter(({ role }) => role === wanted).map(({ name }) => name);
}

type FoundErrandLog = { readonly owner: OwnerIdentity } & (
  | { readonly refusal: StoreRefusal }
  | { readonly content: string | null; readonly observed: RecordObservation });

/** find the log by the Errand's own claim, since a later Errand can take the same name */
async function findErrandLog(store: Pick<Store, "lookup" | "read">, { slug, claimId }: ErrandWordLogInput["errand"]): Promise<FoundErrandLog> {
  const found = await store.lookup({ kind: "claim", claim: { kind: "errand", slug: SlugSchema.parse(slug), claimId } });
  if (found.status === "refused") return { owner: OwnerIdentitySchema.parse({ type: "work-item", name: slug }), refusal: found.refusal };
  const { owner } = found.result.reference, reference = recordReferences["work-item/autonomy-log"](owner);
  const read = await store.read({ reference });
  if (read.status === "ok") return { owner, content: read.result.content,
    observed: { reference, expected: { version: read.result.version, conflicts: [...read.result.conflicts] } } };
  return read.refusal.code === "not-found" ? { owner, content: null, observed: { reference, expected: null } } : { owner, refusal: read.refusal };
}

/**
 * say what in a pull leaves it open whether the log is whole, and which of its notices are about other work. a clone
 * whose remotes have no role has nothing to fetch, so its own log is whole. one with a publisher needs a pull from it
 * that ended, with nothing reported beside it.
 */
function judgePull(pull: StoreResult<PullResult>, roles: StoreRemoteRoles, errand: OwnerIdentity):
{ conditions: UnreadCondition[]; elsewhere: PulledNotice[] } {
  if (pull.status === "refused") return { elsewhere: [],
    conditions: [unreadWord("pull-refused", `The pull was refused. ${pull.refusal.condition}`, pull.refusal.remedy)] };
  const { states, pulls } = pull.result, publishers = remotesWith(roles, "push"), sources = remotesWith(roles, "read");
  const local = publishers.length + sources.length === 0, notices = uniquePullNotices(pulls.flatMap(each => each.notices));
  const conditions = [
    ...states.flatMap(state => state.status === "no-remote" || local && state.status === "designation-needed" ? []
      : [unreadWord("state-reported", describeState(state), state.remedy)]),
    ...pulls.flatMap(each => each.status !== "failed" || local && each.role === "candidate" ? []
      : [unreadWord("pull-failed", `The pull from ${each.remote} failed. ${each.failure.condition}`, each.failure.remedy)]),
    ...notices.filter(notice => concerns(notice, errand)).map(notice => unreadWord("pull-notice", notice.condition, notice.remedy)),
  ];
  const fetched = pulls.filter(({ role }) => role !== "candidate");
  const settled = local ? fetched.length === 0
    : sources.length === 0 && publishers.length === 1 && states.length === 0 && fetched.length > 0 && fetched.every(({ role }) => role === "state");
  const named = [...publishers.map(name => `${name} (push)`), ...sources.map(name => `${name} (read)`)].join(", ") || "none has one";
  if (!settled && conditions.length === 0) conditions.push(unreadWord("pull-mismatch", `The pull does not match the roles of this clone's remotes: ${named}.`,
    { text: "Read each remote's role with `arc store remote`, and correct one that is wrong." }));
  return { conditions, elsewhere: notices.filter(notice => !concerns(notice, errand)) };
}

/** whether a notice may be about this Errand's records, which it is unless it clearly names something else */
function concerns(notice: PulledNotice, errand: OwnerIdentity): boolean {
  const about = "item" in notice ? notice.item : "record" in notice ? notice.record.owner : "reference" in notice ? notice.reference.owner : null;
  if (about === null || sameOwner(about, errand)) return true;
  if (about.type === "person" || errand.type === "person" || about.type !== errand.type) return false;
  // a name alone can't tell one generation from another
  return about.name === errand.name && (about.uid === undefined || errand.uid === undefined);
}

function describeState(state: Exclude<PulledState, { status: "no-remote" }>): string {
  switch (state.status) {
    case "no-identity": return "No identity is configured, so the pull left out what belongs to one.";
    case "designation-ambiguous": return `More than one remote publishes this clone's state: ${state.remotes.join(", ")}.`;
    case "move-incomplete": case "move-unfinished": return state.condition;
    case "moved": return `The state that ${state.remote} held has moved.`;
    case "designation-needed": return `Remote ${state.remote} has no role for ARC's state yet.`;
  }
}

function unreadWord(reason: Extract<UnreadCondition, { condition: "word" }>["reason"], detail: string, remedy: Remedy): UnreadCondition {
  return { condition: "word", reason, detail, repair: renderExplained([], remedy) };
}
