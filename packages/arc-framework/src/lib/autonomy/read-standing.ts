/** read the one answer about an Errand's grant, from its stored records and from the clone it is asked in */
import { lstat, readFile, realpath } from "node:fs/promises";
import { parseReviewSourceIds } from "../../scripts/review-gate/policy/lane-policy-config.js";
import { readAutonomyCeiling } from "../config/autonomy-ceiling.js";
import { readConfigSettings } from "../config/status-reader.js";
import { resolveChangeRequestLifecycleConfiguration } from "../errand/change-request-lifecycle.js";
import { deserializeTransientIdentityRecord, type TransientIdentityRecord } from "../errand/identity-record.js";
import { readGitDirectories } from "../git/directories.js";
import type { GitExec } from "../git/exec.js";
import { splitEntryList } from "../store/concurrency/entries.js";
import type { Store } from "../store/contract.js";
import { recordReferences, type OwnerIdentity, type RecordReference } from "../store/identity.js";
import { readAutonomyGrant, type StoredAutonomyGrant } from "../store/kinds/autonomy/index.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { entryVersion } from "../store/kinds/entry-fields.js";
import { machineIdPath, readMachineIdFile } from "../store/machine-id.js";
import type { StoreRecord } from "../store/read.js";
import type { StoreResult } from "../store/refusal.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";
import type { LiveErrand } from "./coordinates.js";
import { readAutonomyLog, type AutonomyLogReading } from "./log-reading.js";
import { rankStanding, settleByRecords, type AutonomyStanding } from "./standing.js";

/** the Errand asked about, and the clone it is asked in */
export interface AutonomyStandingInput {
  readonly store: Pick<Store, "read" | "readMany">;
  /** the Errand in hand, which its caller has found */
  readonly owner: OwnerIdentity;
  /** the root of the checkout whose remote, settings and clone count */
  readonly checkoutRoot: string;
  readonly exec: GitExec;
  /** the configured identity, for which the clone keeps an ID of its own */
  readonly identity: string | null;
}

/** what a write has to name or add to: each record's version and open conflicts, the log's text and the grant in whatever state it is */
export interface AutonomyRecords { readonly grant: StoredAutonomyGrant; readonly log: StoreRecord | null }
/** the answer, and the two records it was read from */
export type ReadAutonomyStanding = AutonomyStanding & { readonly records: AutonomyRecords };

/**
 * answer whether an Errand's grant is in force. nothing is written, and a clone with no ID of its own gets none. an Errand
 * with neither a grant nor a log costs one read of its records, and nothing else is looked at for it
 * @returns the answer, or a refusal where a record it needs can't be read. a failure of Git or of a file is thrown
 */
export async function readAutonomyStanding(input: AutonomyStandingInput): Promise<StoreResult<ReadAutonomyStanding>> {
  const read = await readAutonomyRecords(input.store, input.owner);
  if (read.status === "refused") return read;
  const { records, owed } = read.result, { grant } = records;
  const undecided = settleByRecords(grant, owed).state === "undecided";
  const [live, cloneId] = await Promise.all([undecided ? readLiveErrand(input) : null, grant.status === "whole" ? readCloneId(input) : null]);
  if (live?.status === "refused") return live;
  return { status: "ok", result: { ...rankStanding({ grant, owed, live: live?.result ?? null, cloneId }), records } };
}

/** read an Errand's grant and its log in one call, with what the log says. nothing around the Errand is looked at */
export async function readAutonomyRecords(store: AutonomyStandingInput["store"], owner: OwnerIdentity):
Promise<StoreResult<{ readonly records: AutonomyRecords; readonly owed: AutonomyLogReading }>> {
  const read = await readTwo(store, recordReferences["work-item/autonomy-grant"](owner), recordReferences["work-item/autonomy-log"](owner));
  if (read.status === "refused") return read;
  const [saved, log] = read.result;
  const grant: StoredAutonomyGrant = saved === null ? { status: "none" } : { ...readAutonomyGrant(saved.content), version: saved.version, conflicts: saved.conflicts };
  return { status: "ok", result: { records: { grant, log }, owed: readAutonomyLog(log?.content ?? null) } };
}

/** read two records of one work item in one call, each null where the store has none */
async function readTwo(store: AutonomyStandingInput["store"], ...references: readonly [RecordReference, RecordReference]):
Promise<StoreResult<readonly [StoreRecord | null, StoreRecord | null]>> {
  const read = await store.readMany?.({ references }) ?? await Promise.all(references.map(reference => store.read({ reference })));
  const found: (StoreRecord | null)[] = [];
  for (const each of read) {
    if (each.status === "refused" && each.refusal.code !== "not-found") return each;
    found.push(each.status === "ok" ? each.result : null);
  }
  const [first, second] = found;
  if (first === undefined || second === undefined) throw new Error("The store left out a record it was asked for");
  return { status: "ok", result: [first, second] };
}

/** an open Errand as a clone finds it, with each entry of its description whole for a person to read */
export interface DescribedErrand extends LiveErrand {
  readonly description: readonly { readonly entry: string | null; readonly version: string; readonly text: string }[];
}

/** read what this clone finds of the open Errand and of the project around it, or null where the work item has no open Errand */
export async function readLiveErrand({ store, owner, checkoutRoot, exec }: Omit<AutonomyStandingInput, "identity">): Promise<StoreResult<DescribedErrand | null>> {
  const read = await readTwo(store, recordReferences["work-item/record"](owner), recordReferences["work-item/description"](owner));
  if (read.status === "refused") return read;
  const [primary, description] = read.result;
  // a finished Errand keeps its record and claim in the archive, and a promoted one is a design unit
  if (primary?.reference.kind !== "work-item/record" || primary.placement?.kind !== "active") return { status: "ok", result: null };
  const decoded = deserializeTransientIdentityRecord(primary.content, primary.reference.owner.name);
  if (decoded.kind !== "valid") return { status: "refused", refusal: { code: "record-malformed", class: "recoverable", reference: primary.reference, rule: "autonomy.errand-record",
    condition: `The record of Errand ${primary.reference.owner.name} can't be read: ${decoded.kind}.`, remedy: { text: unreadRecordRemedy("the Errand's record") } } };
  const { record } = decoded;
  if (record.kind !== "errand" || record.purpose !== "errand") return { status: "ok", result: null };
  return { status: "ok", result: { ...await readLiveProject({ checkoutRoot, exec }), claimId: record.claimId, owner: record.owner ?? null, intent: record.intent,
    description: describedEntries(description?.content ?? ""), changeRequest: recordedRequest(record) } };
}

/** read what a clone finds of the project around an Errand, as one of its checkouts has it */
export async function readLiveProject({ checkoutRoot, exec }: Pick<AutonomyStandingInput, "checkoutRoot" | "exec">): Promise<Pick<LiveErrand, "repository" | "settings" | "ceiling" | "protection">> {
  const [ceiling, { settings }] = await Promise.all([readAutonomyCeiling(checkoutRoot), readConfigSettings(checkoutRoot)]);
  const baseBranch = settings["branch.base"].trim(), unread = ceiling.state === "no-grant" && ceiling.cause === "unreadable";
  // a Git failure is raised: taken for a remote that changed, it would suspend the run
  const remote = await resolveChangeRequestLifecycleConfiguration((command, args, options) => exec(command, args, { ...options, cwd: checkoutRoot }), baseBranch, "origin", true);
  return { repository: remote?.repositoryRef ?? null, settings: unread ? null : { baseBranch, reviewSources: listedSources(settings["review.standard_sources"]) },
    ceiling, protection: settings["branch.protection"] };
}

/** the entries of a description by its text, each at the version that a grant compares */
export function describedEntries(description: string): DescribedErrand["description"] {
  return splitEntryList(description, ENTRY_CONFIGS["work-item/description"]).parts
    .flatMap(part => part.kind === "entry" ? [{ entry: part.id ?? null, version: entryVersion(part), text: part.bytes }] : []);
}

/** an Errand's record names a change request only while it waits for its merge, and then by where it goes */
function recordedRequest({ changeRequest }: Pick<TransientIdentityRecord, "changeRequest">): LiveErrand["changeRequest"] {
  return changeRequest === null ? null : { repository: changeRequest.repositoryRef, baseBranch: changeRequest.baseRef };
}

/** the review sources a project's setting lists, or null where it is not valid */
export function listedSources(setting: string): readonly string[] | null {
  try { return parseReviewSourceIds(setting); } catch { return null; }
}

/** the ID this clone keeps for the identity, which its linked worktrees share. a clone without one is given none here */
export async function readCloneId({ checkoutRoot, identity }: Pick<AutonomyStandingInput, "checkoutRoot" | "identity">): Promise<string | null> {
  if (identity === null) return null;
  const fs = { lstat, realpath, readFile: (path: string) => readFile(path, "utf8") }, { commonDir } = await readGitDirectories(checkoutRoot, fs);
  return readMachineIdFile(fs, machineIdPath(commonDir, identity));
}
