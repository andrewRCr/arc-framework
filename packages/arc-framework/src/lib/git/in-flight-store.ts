/** In-flight membership from active placement; Git contributes location hints and residue only. */
import { ownerHolderRequest, type LocusPorts } from "../work-unit/locus-ports.js";
import type { Store } from "../store/contract.js";
import { listLifecycleIndex } from "../store/lifecycle-index.js";
import { createProjectIdentityReader, resolveProjectIdentity } from "../store/project-identity.js";
import { selectWorkBranchLink, workBranchName } from "../store/lifecycle-branch.js";
import type { StoreRecord } from "../store/read.js";
import { acquireStoreErrands, acquireStoreClaims, type StoreIdentityAcquisition } from "../errand/store-discovery.js";
import type { TransientIdentityRecord } from "../errand/identity-record.js";
import { suffixedErrandBranchSlug } from "../errand/branch-type.js";
import type { DerivedCheckoutRow } from "../locus/derived-roster.js";
import type { GitExec } from "./exec.js";
import { readLocalInFlightRefSnapshot } from "./remote-ref-reader.js";
import type { InFlightWorkUnit, InFlightErrand, DeriveInFlightResult, InFlightWarning, InFlightEntryMark } from "./in-flight-derivation.js";

/** Store work units can be planning without a code branch and paused while remaining in flight. */
export type StoreInFlightWorkUnit = Omit<InFlightWorkUnit, "branch" | "scheduling"> & { uid: string; branch?: string; scheduling?: "paused" };
/** Project-scoped Errands retain their explicit owner. */
export type StoreInFlightErrand = Omit<InFlightErrand, "branch"> & { branch?: string; owner?: string };
/** Store-only type keeps the retiring branch classifier's public contract narrow. */
export type StoreInFlightEntry = StoreInFlightWorkUnit | StoreInFlightErrand;
/** The oracle's existing evidence shape with store-derived entries. */
export type StoreInFlightResult = Omit<DeriveInFlightResult, "entries"> & { entries: StoreInFlightEntry[] };
/** Whether the entry lacks a usable, unambiguous location observation. */
export function storeInFlightLocationUnavailable(entry: Pick<StoreInFlightEntry, "marks">): boolean {
  return entry.marks?.some(mark => mark === "indeterminate" || mark === "location-ambiguous") === true;
}
/** Optional lookup binds work-unit location to the locus owner's authoritative marker scan. */
export interface DeriveStoreInFlightOptions {
  store: Store; exec: GitExec; identity: string | null; teamMode: boolean;
  projectId?: () => Promise<string>; remote?: string; cwd?: string;
  roster?: readonly DerivedCheckoutRow[];
  findHoldingCheckout?: LocusPorts["findHoldingCheckout"];
  /** the claim of the Errand that asks, which is left out while its branch still counts as named */
  askingClaim?: string;
}
/** Derive membership without fetching and retain incomplete evidence as warnings.
 * @param options - Operational store, local Git boundary and identity filter.
 * @returns Active work and claims, branch tips and advisory residue.
 */
export async function deriveStoreInFlight(options: DeriveStoreInFlightOptions): Promise<StoreInFlightResult> {
  const remote = options.remote ?? "origin";
  const refs = await readLocalInFlightRefSnapshot(options.exec, remote, options.cwd);
  const context = new InFlightProjection(options, refs);
  const project = await resolveProjectIdentity(options.projectId ?? createProjectIdentityReader(options.store));
  if (project.status === "ready") context.repository = project.id;
  else context.warnUnread(`${project.reason} ${project.remedy.text}`);
  await addWorkUnits(context);
  context.addAcquisition(await acquireStoreErrands(options.store), true);
  if (options.identity !== null) context.addAcquisition(await acquireStoreClaims(options.store, options.identity), false);
  context.addResidue();
  const entries = context.entries.filter((entry) => keepOwner(entry, options));
  return { entries, warnings: context.warnings, residue: context.residue, snapshot: context.snapshot, liveRefs: {}, reachable: false,
    ...(context.degraded ? { marks: refs.ok ? ["degraded"] : ["degraded", "indeterminate"] } : {}) };
}
class InFlightProjection {
  readonly entries: StoreInFlightEntry[] = [];
  readonly warnings: InFlightWarning[] = [];
  readonly residue: StoreInFlightResult["residue"] = [];
  readonly snapshot: StoreInFlightResult["snapshot"] = { refs: {}, worktrees: {} };
  readonly linked = new Set<string>();
  repository?: string;
  degraded: boolean;
  /** whether active work could be missing from `linked`, which leaves an unmatched branch undecided */
  workUnread = false;
  constructor(readonly options: DeriveStoreInFlightOptions, readonly refs: Awaited<ReturnType<typeof readLocalInFlightRefSnapshot>>) {
    this.degraded = !refs.ok;
    if (!refs.ok) this.warn("Local branch refs could not be enumerated. Inspect git for-each-ref refs/heads refs/remotes, repair the reported Git error, then retry arc active in-flight --json.", "ref-enumeration-failed");
  }
  warn(message: string, code: InFlightWarning["code"] = "meta-read-failed"): void {
    this.warnings.push({ code, rendered: message }); this.degraded = true;
  }
  warnUnread(message: string, code?: InFlightWarning["code"]): void {
    this.warn(message, code); this.workUnread = true;
  }
  branchFor(record: Pick<StoreRecord, "links">, currentBranch?: string | null): string | undefined {
    if (this.repository === undefined) return undefined;
    for (const link of record.links?.branches ?? []) {
      if (link.repository === this.repository) this.linked.add(workBranchName(link.ref));
    }
    const selection = selectWorkBranchLink(record, { repository: this.repository,
      ...(currentBranch === undefined ? {} : { currentBranch }) });
    if (selection.kind === "ambiguous") this.warn(selection.reason);
    return selection.kind === "linked" ? selection.link.ref : undefined;
  }
  locate(branch: string | undefined, path: string | null | undefined, marks?: readonly InFlightEntryMark[]) {
    const short = branch === undefined ? undefined : workBranchName(branch);
    if (short !== undefined) this.capture(short, path);
    const locationMarks = [...new Set([...(marks ?? []),
      ...(!this.refs.ok && short !== undefined && path == null ? ["degraded", "indeterminate"] as const : [])])];
    return { ...(short === undefined ? {} : { branch: short }), ...(path == null ? {} : { worktreePath: path }),
      ...(locationMarks.length === 0 ? {} : { marks: locationMarks }),
      remoteOnly: this.refs.ok && short !== undefined && path == null && this.refs.refs.localHeads[short] === undefined };
  }
  private capture(branch: string, path: string | null | undefined): void {
    this.linked.add(branch);
    const local = this.refs.refs.localHeads[branch], tracking = this.refs.refs.remoteTracking[branch];
    if (local !== undefined) this.snapshot.refs[branch] = local;
    if (tracking !== undefined) this.snapshot.refs[`${this.options.remote ?? "origin"}/${branch}`] = tracking;
    if (path != null) this.snapshot.worktrees[branch] = path;
  }
  addAcquisition(acquisition: StoreIdentityAcquisition, errandsOnly: boolean): void {
    if (acquisition.kind === "error") { this.warnUnread(acquisition.message, "errand-record-read-failed"); return; }
    if (acquisition.kind !== "complete") return;
    if (acquisition.missed) this.warnUnread("Transient record inventory is incomplete. Repair its diagnostics, then retry.", "errand-record-read-failed");
    for (const diagnostic of acquisition.diagnostics) this.warnUnread(`${diagnostic.condition} ${diagnostic.remedy.text}`, "errand-record-read-failed");
    for (const [saved, record] of acquisition.decodedByRecord) this.addTransient(saved, record, errandsOnly);
  }
  private addTransient(saved: StoreRecord, record: TransientIdentityRecord, errandsOnly: boolean): void {
    if (record.claimId === this.options.askingClaim) {
      if (record.branch !== null) this.linked.add(workBranchName(record.branch));
      return;
    }
    const slug = record.slug;
    const branch = errandsOnly ? this.branchFor(saved, record.branch) : record.branch ?? undefined;
    const kind = record.kind === "groom" ? "groom" : record.purpose === "housekeep-routing" ? "housekeep" : "errand";
    const { path, marks } = this.transientLocation(kind, slug, record.claimId);
    const owner = record.kind === "errand" && record.purpose === "errand" ? record.owner : this.options.identity;
    this.entries.push({ kind: "errand", slug, ...this.locate(branch, path, marks), ...optionalField("owner", owner) });
    if (branch !== undefined) this.addMissingBranch(workBranchName(branch), slug);
  }
  private transientLocation(kind: "errand" | "groom" | "housekeep", slug: string, claimId: string): { path?: string; marks?: readonly InFlightEntryMark[] } {
    if (this.options.identity === null && this.options.roster === undefined) {
      this.warn(`Location for project Errand '${slug}' is unavailable without personal identity. Set arc.identity or Git user.name, then retry arc active in-flight.`, "worktree-list-failed");
      return { marks: ["degraded", "indeterminate"] };
    }
    const rows = this.options.roster?.filter(candidate => matchesTransient(candidate, kind, slug, claimId)) ?? [];
    const unknown = unknownCheckoutEvidence(this.options.roster);
    if (unknown !== null) {
      this.warn(`Location for transient '${slug}' is unavailable: ${unknown} Inspect arc locus --json, repair its checkout evidence, then retry.`, "worktree-list-failed");
      return { path: rows.length === 1 ? rows[0]?.checkout.path : undefined, marks: ["degraded", "indeterminate"] };
    }
    // A valid transient role may carry advisory record diagnostics without losing its holder.
    if (rows.length > 1 || rows.some(row => row.kind !== "transient")) {
      const details = rows.flatMap(row => row.diagnostics.map(diagnostic => `${diagnostic.code}: ${diagnostic.message}`)).join(" ");
      this.warn(`Transient '${slug}' has unresolved checkout evidence at ${rows.map(row => row.checkout.path).join(", ")}. ${details} Inspect arc locus --json, repair or remove the stray transient marker, then retry.`, "worktree-list-failed");
      return { marks: ["degraded", rows.length > 1 ? "location-ambiguous" : "indeterminate"] };
    }
    return { path: rows[0]?.checkout.path };
  }
  private addMissingBranch(branch: string, slug: string): void {
    if (!this.refs.ok) return;
    if (this.refs.refs.localHeads[branch] !== undefined || this.refs.refs.remoteTracking[branch] !== undefined) return;
    this.residue.push({ branch, slug, reason: "errand-record-without-branch" });
    this.warnings.push({ code: "errand-record-branch-missing", branch, rendered: `Errand record ${slug} names missing branch ${branch}; inspect its branch link and retained history.` });
  }
  addResidue(): void {
    for (const branch of new Set([...Object.keys(this.refs.refs.localHeads), ...Object.keys(this.refs.refs.remoteTracking)])) {
      if (this.linked.has(branch)) continue;
      const errandSlug = suffixedErrandBranchSlug(branch);
      if (errandSlug === null && !/^(?:feat|fix|chore|plan|refactor|docs|test|perf|build|ci)\//u.test(branch)) continue;
      const slug = errandSlug ?? branch.slice(branch.indexOf("/") + 1);
      if (this.workUnread) {
        this.residue.push({ branch, slug, reason: "classification-unavailable", marks: ["degraded"] });
        this.warnings.push({ code: "branch-residue", branch, rendered: `ARC cannot tell yet whether active work uses branch ${branch}, `
          + "because some work could not be read. Repair the reported problem, then retry before deleting the branch." });
        continue;
      }
      this.residue.push({ branch, slug, reason: "no-active-work" });
      // finding the ended work would read every ended record, so the warning only says that it may have ended
      this.warnings.push({ code: "branch-residue", branch, rendered: `Branch ${branch} has no active work item or claim of yours. `
        + "Its work may have ended with commits kept on purpose, so check before deleting it." });
    }
  }
}
async function addWorkUnits(context: InFlightProjection): Promise<void> {
  const lifecycle = await listLifecycleIndex(context.options.store, { locations: ["active"] });
  if (lifecycle.status === "refused") { context.warnUnread(`${lifecycle.refusal.condition} ${lifecycle.refusal.remedy.text}`); return; }
  const result = lifecycle.result;
  if (result.status === "unreadable") { context.warnUnread(`${result.condition} ${result.remedy.text}`); return; }
  if (result.status !== "complete") return;
  if (result.missed)
    context.warnUnread("Active design-unit inventory is incomplete. Repair the reported metadata, then retry.");
  for (const diagnostic of result.diagnostics) context.warnUnread(`${diagnostic.condition} ${diagnostic.remedy.text}`, "meta-malformed");
  for (const item of result.index.entries()) await addWorkUnit(context, item);
}
async function addWorkUnit(context: InFlightProjection, item: import("../store/lifecycle-index.js").LifecycleEntry): Promise<void> {
  const name = item.reference.owner.name, fields = item.fields;
  const request = ownerHolderRequest(item);
  const { path, holder, marks } = await workUnitLocation(context, request);
  context.entries.push({ kind: "work-unit", name, uid: request.uid, state: item.phase, ...context.locate(context.branchFor(item, holder?.checkout.branch), path, marks), dependsOn: fields.dependsOn,
    ...optionalField("owner", fields.owner), ...optionalField("cohort", fields.cohort), ...optionalField("class", fields.workClass),
    ...optionalField("priority", fields.priority), ...(fields.pause === null ? {} : { scheduling: "paused" }),
    ...(fields.design.length === 0 ? {} : { design: fields.design.join(", ") }) });
}
async function workUnitLocation(context: InFlightProjection, request: ReturnType<typeof ownerHolderRequest>): Promise<{
  path?: string; holder?: DerivedCheckoutRow; marks?: readonly InFlightEntryMark[];
}> {
  const name = request.names.current;
  const rows = context.options.roster?.filter(candidate => candidate.subject?.kind === "work-unit" && candidate.subject.uid === request.uid) ?? [];
  if (rows.length > 1 || rows.some(row => row.kind !== "work-unit" || row.diagnostics.length > 0)) {
    const details = rows.flatMap(row => row.diagnostics.map(diagnostic => diagnostic.message)).join(" ");
    const repair = rows.length > 1 ? "Inspect and release the stray checkout's claim, then retry." : "Repair the reported checkout evidence, then retry.";
    context.warn(`Design unit '${name}' has unresolved checkout evidence at`
      + ` ${rows.map(row => row.checkout.path).join(", ")}. ${details} ${repair}`);
    return { marks: ["degraded", rows.length > 1 ? "location-ambiguous" : "indeterminate"] };
  }
  const holder = rows[0];
  if (context.options.findHoldingCheckout === undefined) {
    const unknown = unknownCheckoutEvidence(context.options.roster);
    if (unknown !== null) {
      context.warn(`Location for design unit '${name}' is unavailable: ${unknown}`
        + ` Inspect arc locus --json, repair its checkout evidence, then retry.`,
        "worktree-list-failed");
      return { path: holder?.checkout.path, holder, marks: ["degraded", "indeterminate"] };
    }
    return { path: holder?.checkout.path, holder };
  }
  try {
    const found = await context.options.findHoldingCheckout(request);
    if (found.kind === "unbound") {
      context.warn(found.reason);
      return { path: found.path, marks: ["degraded"] };
    }
    const path = found.kind === "held" ? found.path : undefined;
    return { path, holder: rows.find(row => row.checkout.path === path) };
  } catch (error) {
    context.warn(`Holder lookup failed for design unit '${name}':`
      + ` ${error instanceof Error ? error.message : String(error)}`
      + ` Repair its checkout evidence, then retry.`);
    return { marks: ["degraded", "indeterminate"] };
  }
}
/** say which checkouts could hold work that no record can be matched to, or null where every checkout is accounted for */
export function unknownCheckoutEvidence(roster: readonly DerivedCheckoutRow[] | undefined): string | null {
  if (roster === undefined) return "the checkout roster was not available.";
  const unknown = roster.filter(row => row.kind === "unresolved-checkout" && row.subject === null && row.checkout.folderPresent
    && row.diagnostics.some(diagnostic => diagnostic.source !== "primary-safety" && diagnostic.code !== "primary-safety-unproven"));
  return unknown.length === 0 ? null : `checkout ownership is unresolved at ${unknown.map(row => row.checkout.path).join(", ")}.`;
}
function optionalField<Key extends string>(key: Key, value: string | null | undefined): Partial<Record<Key, string>> {
  return value == null ? {} : { [key]: value } as Record<Key, string>;
}
function matchesTransient(row: DerivedCheckoutRow, kind: "errand" | "groom" | "housekeep", slug: string, claimId: string): boolean {
  const subject = row.subject;
  return subject !== null && subject.kind !== "work-unit" && subject.kind !== "partial-errand"
    && subject.kind === kind && subject.key === slug && subject.claimId === claimId;
}
function keepOwner(entry: StoreInFlightEntry, options: DeriveStoreInFlightOptions): boolean {
  return !options.teamMode || options.identity === null || entry.owner === undefined || entry.owner === options.identity;
}
