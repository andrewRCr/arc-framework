/** Missing-folder repairs use the linked work item's placement and branch authority. */
import { teardownOperand } from "../work-unit/store-retirement-evidence.js";
import { describeRecordConflicts } from "../store/conflict-diagnostics.js";
import type { Store } from "../store/contract.js";
import { createProjectIdentityReader, resolveProjectIdentity } from "../store/project-identity.js";
import { workBranchName } from "../store/lifecycle-branch.js";
import { missingRegistrationActions } from "./missing-worktree-folders.js";
import type { SessionAction } from "./actions.js";
/** Resolve a branch registration without inferring work ownership from branch spelling. */
export async function readStoreMissingFolderActions(input: { store: Store; projectId?: () => Promise<string>; warnings?: string[] },
  checkout: { path: string; branch: string | null }, lock: string | null | undefined): Promise<SessionAction[] | null> {
  const plain = () => missingRegistrationActions(checkout.path, { lock });
  if (checkout.branch === null) return plain();
  let project;
  try { project = await resolveProjectIdentity(input.projectId ?? createProjectIdentityReader(input.store)); }
  catch (error) { input.warnings?.push(error instanceof Error ? error.message : String(error)); return null; }
  if (project.status !== "ready") { input.warnings?.push(`${project.reason} ${project.remedy.text}`); return null; }
  const branch = workBranchName(checkout.branch);
  const found = await input.store.lookup({ kind: "ref", repository: project.id, ref: branch });
  if (found.status === "refused") {
    if (found.refusal.code === "not-found") return plain();
    input.warnings?.push(`${found.refusal.condition} ${found.refusal.remedy.text}`); return null;
  }
  const read = await input.store.read({ reference: found.result.reference });
  if (read.status === "refused") {
    if (read.refusal.code === "not-found") return plain();
    input.warnings?.push(`${read.refusal.condition} ${read.refusal.remedy.text}`); return null;
  }
  if (read.result.conflicts.length > 0) {
    input.warnings?.push(`Work item ${read.result.reference.owner.name} has conflicting state; repair its record before cleaning up ${branch}.${describeRecordConflicts(read.result.conflicts)}`);
    return null;
  }
  if (read.result.reference.kind !== "work-item/meta" || read.result.placement?.kind !== "completed") return plain();
  const links = read.result.links?.branches?.filter((item) => item.repository === project.id && workBranchName(item.ref) === branch) ?? [];
  if (links.length !== 1 || links[0] === undefined) {
    input.warnings?.push(`Design unit ${read.result.reference.owner.name} has missing or ambiguous linked authority`
      + ` for ${branch}; repair its branch links, then retry.`);
    return null;
  }
  const link = links[0];
  return link.linkedAs === "created" ? missingRegistrationActions(checkout.path, { lock, workUnitName: await teardownOperand(input.store, read.result.reference.owner) }) : plain();
}
