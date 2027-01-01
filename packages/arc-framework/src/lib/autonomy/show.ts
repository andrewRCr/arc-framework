/** read the whole record of one work item's run: its level, its grant in whatever state it is, and its log */
import { z } from "zod";
import { readReviewCheckoutErrandSelection } from "../../scripts/review-gate/hosts/local/review-errand.js";
import type { GitExec } from "../git/exec.js";
import { SlugSchema } from "../kernel/index.js";
import type { Store } from "../store/contract.js";
import { recordReferences, type OwnerIdentity } from "../store/identity.js";
import { readClashingGrants, type KeptAutonomyGrant } from "../store/kinds/autonomy/index.js";
import type { StoreRecord } from "../store/read.js";
import type { Remedy } from "../store/refusal.js";
import { readWorkItemByUid } from "../store/work-item-uid.js";
import { readLevelFacts } from "./level-facts.js";
import type { LevelRuleFacts } from "./level-rule.js";
import { listLogEntries, type ShownLogEntry } from "./log-entries.js";
import { readAutonomyStanding, type ReadAutonomyStanding } from "./read-standing.js";

/** whose record to read, and where it is asked for */
export interface ShowInput {
  readonly store: Store;
  readonly checkoutRoot: string;
  readonly exec: GitExec;
  /** the configured identity, by which a clone knows that it is the one a grant names */
  readonly identity: string | null;
  /** the slug or the UID of a work item, or null for the Errand this checkout holds */
  readonly workItem: string | null;
}

/** the work item a record is about */
export interface ShownWorkItem { readonly name: OwnerIdentity["name"]; readonly uid: string; readonly kind: "errand" | "design-unit"; /** whether it is finished, whatever its end was */ readonly finished: boolean }

/** everything that is stored about one work item's run, as it stands now */
export interface RunRecord {
  readonly outcome: "shown";
  readonly workItem: ShownWorkItem;
  /** what the level goes by, or null for a work item that no level applies to now */
  readonly level: LevelRuleFacts | null;
  readonly standing: ReadAutonomyStanding;
  /** the grant's text as it is stored, or null where there is none */
  readonly grantText: string | null;
  /** each version of the grant that a sync kept beside the one that stands */
  readonly otherVersions: readonly KeptAutonomyGrant[];
  readonly log: readonly ShownLogEntry[];
}

/** why there is no record to show */
export interface ShowRefusal { readonly outcome: "refused"; readonly reason: string; readonly condition: string; readonly remedy: Remedy }

/**
 * read one work item's record. it writes nothing, and is the one read of another work item's grant
 * @returns the record, or why there is none to show. a failure of Git or of a file is thrown
 */
export async function readRunRecord(input: ShowInput): Promise<RunRecord | ShowRefusal> {
  const exec: GitExec = (command, args, options) => input.exec(command, args, { ...options, cwd: input.checkoutRoot });
  const primary = await findWorkItem(input);
  if ("outcome" in primary) return primary;
  const { store, checkoutRoot, identity } = input, { owner } = primary.reference;
  if (owner.type === "person" || owner.uid === undefined) throw new Error(`The record of ${owner.name} has no UID`);
  const read = await readAutonomyStanding({ store, owner, checkoutRoot, exec, identity });
  if (read.status === "refused") return refuseFor(read.refusal);
  const standing = read.result, { grant, log } = standing.records, errand = primary.reference.kind === "work-item/record", finished = primary.placement?.kind === "completed";
  const grantText = grant.status === "none" ? null : await readText(store, owner);
  return { outcome: "shown", workItem: { name: owner.name, uid: owner.uid, kind: errand ? "errand" : "design-unit", finished },
    // a level is for work in hand, and no design unit has one in this build
    level: errand && !finished ? await readLevelFacts({ checkoutRoot, exec }, standing.state) : null,
    standing, grantText, otherVersions: (await readClashingGrants(store, grant)).filter(({ text }) => text !== grantText), log: listLogEntries(log?.content ?? null) };
}

/** the grant as it is stored, which is all there is to show where this build can't read it */
async function readText(store: Store, owner: OwnerIdentity): Promise<string | null> {
  const read = await store.read({ reference: recordReferences["work-item/autonomy-grant"](owner) });
  return read.status === "ok" ? read.result.content : null;
}

function refuseFor({ code, condition, remedy }: { readonly code: string; readonly condition: string; readonly remedy: Remedy }): ShowRefusal { return { outcome: "refused", reason: code, condition, remedy }; }

/** find the work item named, or the Errand of this checkout on whatever branch and for whoever owns it */
async function findWorkItem({ store, checkoutRoot, workItem }: ShowInput): Promise<StoreRecord | ShowRefusal> {
  if (workItem === null) {
    const held = await readReviewCheckoutErrandSelection({ cwd: checkoutRoot, store });
    if (held === null) return refuseFor({ code: "no-errand", condition: "This checkout holds no open Errand.", remedy: { text: "Name the work item whose record to show." } });
    return readPrimary(store, recordReferences["work-item/record"](held.workItem));
  }
  const uid = z.uuid().safeParse(workItem);
  if (uid.success) {
    const found = await readWorkItemByUid(store, uid.data);
    if (found.status === "refused") return refuseFor(found.refusal);
    if (found.status === "incomplete") return refuseFor({ code: "lookup-incomplete", ...found });
    return found.result ?? refuseFor({ code: "not-found", condition: `No work item here has the UID ${uid.data}.`, remedy: { text: "Pull the store's state or check the UID, then retry." } });
  }
  const slug = SlugSchema.safeParse(workItem);
  if (!slug.success) return refuseFor({ code: "not-a-name", condition: `${JSON.stringify(workItem)} is no slug and no UID.`, remedy: { text: "Name the work item by its slug or its UID." } });
  const found = await store.lookup({ kind: "slug", slug: slug.data });
  return found.status === "refused" ? refuseFor(found.refusal) : readPrimary(store, found.result.reference);
}

async function readPrimary(store: Store, reference: StoreRecord["reference"]): Promise<StoreRecord | ShowRefusal> {
  const read = await store.read({ reference });
  return read.status === "ok" ? read.result : refuseFor(read.refusal);
}
