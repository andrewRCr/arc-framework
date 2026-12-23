/** Personal scratch follows logical work-unit names without merging people's files. */
import { describeRecordConflicts } from "./store/conflict-diagnostics.js";
import { chmod, lstat, mkdir, readdir, rename, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { ParsedMetaRecordSchema } from "./active/meta-schema.js";
import { SlugSchema, type Slug } from "./kernel/index.js";
import { materializeArcPath, resolveArcPath } from "./layout/index.js";
import { LineageRecordSchema, parseLineageRecord, type LineageRecord } from "./store/kinds/lineage/index.js";
import type { Store } from "./store/contract.js";
import type { LookupResult } from "./store/lookup.js";
import type { StoreRecord } from "./store/read.js";
import type { StoreResult } from "./store/refusal.js";
import { sameReference, type RecordReference } from "./store/identity.js";

/** Input rooted in the checkout this session enters. */
export interface ScratchReconcileInput { cwd: string; identity: string; store: Store }
/** Read-only scratch changes and findings suitable for the user-reference slot. */
export const ScratchReconcilePlanSchema = z.strictObject({
  moves: z.array(z.strictObject({ from: z.string(), to: z.string() })),
  advisories: z.array(z.strictObject({ path: z.string(), reason: z.enum(["ended", "missing", "occupied", "ambiguous"]),
    text: z.string(), destination: z.string().optional() })),
});
/** A plan never contains deletion or merging of personal content. */
export type ScratchReconcilePlan = z.infer<typeof ScratchReconcilePlanSchema>;

/** Resolve each existing folder through the operational store without writing. */
export async function planScratchReconcile(input: ScratchReconcileInput): Promise<ScratchReconcilePlan> {
  const plan: ScratchReconcilePlan = { moves: [], advisories: [] };
  if (!input.store.capabilities.stateOffBranch) return plan;
  const userRoot = materializeArcPath(input.cwd, resolveArcPath({ kind: "user-root", identity: SlugSchema.parse(input.identity) }));
  const root = join(userRoot, "scratch", "work-unit");
  if (!await directoryExists(root)) return plan;
  const folders = (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory())
    .sort((left, right) => Buffer.compare(Buffer.from(left.name), Buffer.from(right.name)));
  for (const folder of folders) await planFolder(input.store, root, folder.name, plan);
  return plan;
}

/** leave out ended work's folders, which session entry has nothing to ask about and the reconcile command lists */
export function withoutEndedScratch(plan: ScratchReconcilePlan): ScratchReconcilePlan {
  return { ...plan, advisories: plan.advisories.filter(advisory => advisory.reason !== "ended") };
}

/** Re-plan immediately before moving; a destination that holds content refuses, and an empty one is replaced. */
export async function applyScratchReconcile(input: ScratchReconcileInput): Promise<ScratchReconcilePlan> {
  const plan = await planScratchReconcile(input);
  for (const move of plan.moves) {
    let replacedMode: number | undefined;
    if (await directoryExists(move.to)) {
      if ((await readdir(move.to)).length > 0) {
        throw new Error(`Scratch destination ${move.to} now holds content. Combine ${move.from} and ${move.to} manually, then retry.`);
      }
      // Windows refuses to rename onto any existing directory, even an empty one.
      replacedMode = (await lstat(move.to)).mode;
      await rmdir(move.to);
    }
    try { await rename(move.from, move.to); } catch (error) {
      if (replacedMode !== undefined) await restoreEmptyDestination(move.from, move.to, replacedMode, error);
      throw error;
    }
  }
  return plan;
}
/** Put back the empty destination a failed move removed, with its permissions, or report both failures. */
async function restoreEmptyDestination(from: string, to: string, mode: number, moveError: unknown): Promise<void> {
  try {
    await mkdir(to);
    await chmod(to, mode & 0o7777);
  } catch (restoreError) {
    const detail = restoreError instanceof Error ? restoreError.message : String(restoreError);
    throw new AggregateError([moveError, restoreError], `Moving scratch folder ${from} to ${to} failed, and putting back the empty folder it replaced also failed (${detail}). Create ${to} again if it is missing, then retry.`, { cause: restoreError });
  }
}
/** whether nothing holds a name, or only work of another kind does */
function holdsNoDesignUnit(lookup: StoreResult<LookupResult>): boolean {
  return lookup.status === "refused" ? lookup.refusal.code === "not-found" : lookup.result.reference.kind !== "work-item/meta";
}
async function planFolder(store: Store, root: string, name: string, plan: ScratchReconcilePlan): Promise<void> {
  const path = join(root, name);
  const slug = SlugSchema.safeParse(name);
  const lookup = slug.success ? await store.lookup({ kind: "slug", slug: slug.data }) : null;
  if (lookup?.status === "refused" && lookup.refusal.code === "ambiguous-match") {
    plan.advisories.push({ path, reason: "ambiguous",
      text: `More than one piece of work holds the name of scratch folder ${path}, so it stays where it is. ${lookup.refusal.remedy.text}` });
    return;
  }
  if (lookup === null || holdsNoDesignUnit(lookup)) {
    if (slug.success && await hasTerminalLineage(store, slug.data)) plan.advisories.push(endedAdvisory(path, name));
    else plan.advisories.push({ path, reason: "missing",
      text: `No design unit resolves from scratch folder ${path}. Inspect this folder; its contents remain yours.` });
    return;
  }
  if (lookup.status === "refused") throw new Error(`${lookup.refusal.condition} ${lookup.refusal.remedy.text}`);
  const read = await store.read({ reference: lookup.result.reference });
  if (read.status === "refused") throw new Error(`${read.refusal.condition} ${read.refusal.remedy.text}`);
  const record = read.result;
  if (record.conflicts.length > 0) throw new Error(
    `Scratch folder ${path} resolves to an unresolved design-unit record. `
    + `Repair the record, then retry.${describeRecordConflicts(record.conflicts)}`,
  );
  const fields = ParsedMetaRecordSchema.parse(record.fields);
  if (record.placement?.kind === "completed" || fields.state === "Shipped") {
    plan.advisories.push(endedAdvisory(path, record.reference.owner.name));
    return;
  }
  if (record.reference.owner.name !== name) await planMove(store, root, path, SlugSchema.parse(record.reference.owner.name), plan);
}
/** plan a renamed unit's folder move, unless other work shares the new name or the destination holds content */
async function planMove(store: Store, root: string, path: string, name: Slug, plan: ScratchReconcilePlan): Promise<void> {
  const holder = await store.lookup({ kind: "slug", slug: name });
  if (holder.status === "refused") {
    if (holder.refusal.code !== "ambiguous-match") throw new Error(`${holder.refusal.condition} ${holder.refusal.remedy.text}`);
    plan.advisories.push({ path, reason: "ambiguous",
      text: `More than one piece of work holds '${name}', the current name for scratch folder ${path}, so it stays where it is. ${holder.refusal.remedy.text}` });
    return;
  }
  const destination = join(root, name);
  if (await directoryExists(destination) && (await readdir(destination)).length > 0) {
    plan.advisories.push({ path, destination, reason: "occupied", text: `Combine scratch folders ${path} and ${destination} manually; both contain personal content and remain in place.` });
    return;
  }
  plan.moves.push({ from: path, to: destination });
}
async function directoryExists(path: string): Promise<boolean> {
  try {
    const stat = await lstat(path);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Scratch path ${path} is not an ordinary directory. Inspect it before reconciling.`);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

function endedAdvisory(path: string, name: string): ScratchReconcilePlan["advisories"][number] {
  return { path, reason: "ended",
    text: `Design unit '${name}' has ended. Its scratch folder is kept at ${path}.` };
}
async function hasTerminalLineage(store: Store, origin: string): Promise<boolean> {
  const lookup = await store.lookup({ kind: "lineage", origin });
  let holders: readonly RecordReference[];
  if (lookup.status === "ok") holders = [lookup.result.reference];
  else if (lookup.refusal.code === "ambiguous-match") holders = lookup.refusal.candidates;
  else if (lookup.refusal.code === "not-found") return hasEndedAlias(store, origin);
  else throw new Error(`${lookup.refusal.condition} ${lookup.refusal.remedy.text}`);
  let ended = false;
  for (const reference of holders) {
    const read = await store.read({ reference });
    if (read.status === "refused") throw new Error(`${read.refusal.condition} ${read.refusal.remedy.text}`);
    if (checkedLineage(read.result, origin).kind !== "rename") ended = true;
  }
  return ended;
}

/** whether ended work once held this name; several holders need no choice between them, since each one ended */
async function hasEndedAlias(store: Store, origin: string): Promise<boolean> {
  const holders = (await terminalAliasRecords(store, origin)).filter(record => record.aliases?.some(alias => alias === origin));
  for (const { reference } of holders) {
    const { owner } = reference;
    const lookup = await store.lookup({ kind: "lineage", origin: (owner.type === "work-item" ? owner.uid : undefined) ?? owner.name });
    if (lookup.status === "refused") throw new Error(`${lookup.refusal.condition} ${lookup.refusal.remedy.text}`);
    const read = await store.read({ reference: lookup.result.reference });
    if (read.status === "refused") throw new Error(`${read.refusal.condition} ${read.refusal.remedy.text}`);
    if (!sameReference(lookup.result.reference, reference) || !sameReference(read.result.reference, reference)) {
      throw new Error(`Terminal lineage for scratch folder '${origin}' changed. Read its lineage again and retry.`);
    }
    checkedLineage(read.result, origin);
  }
  return holders.length > 0;
}

async function terminalAliasRecords(store: Store, origin: string): Promise<readonly StoreRecord[]> {
  const listed = await store.list({ family: "lineage", kind: "lineage/transition" });
  if (listed.status === "refused") throw new Error(`${listed.refusal.condition} ${listed.refusal.remedy.text}`);
  const listing = listed.result;
  if (listing.status === "absent") return [];
  if (listing.status === "unreadable") throw new Error(`${listing.condition} ${listing.remedy.text}`);
  if (listing.missed || listing.diagnostics.length > 0) throw new Error(`Terminal lineage for scratch folder '${origin}' is incomplete. ${listing.diagnostics.map(item => `${item.condition} ${item.remedy.text}`).join(" ")} Repair the lineage inventory and retry.`);
  return listing.records.filter(record => {
    const parsed = LineageRecordSchema.safeParse(record.fields);
    return checkedLineage(record, origin, parsed.success ? parsed.data : null).kind !== "rename";
  });
}

function checkedLineage(record: StoreRecord, origin: string, lineage = parseLineageRecord(record.content)): LineageRecord {
  if (record.conflicts.length > 0) throw new Error(`Terminal lineage for '${origin}' has unresolved conflicts: ${record.conflicts.map(reference => JSON.stringify(reference)).join(", ")}. Resolve the named conflict records, then retry scratch reconciliation.`);
  if (lineage === null || record.reference.owner.type !== "work-item"
    || lineage.origin.name !== record.reference.owner.name
    || (lineage.origin.uid !== undefined && lineage.origin.uid !== record.reference.owner.uid)) {
    throw new Error(`Terminal lineage for '${origin}' is unresolved. Repair its record, then retry scratch reconciliation.`);
  }
  return lineage;
}
