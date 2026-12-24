/** Former-name, reserved-name and completed-history protection for work-item creation and rename. */
import { listRecordConflicts } from "../../conflict-diagnostics.js";
import { sameOwner, type RecordReference } from "../../identity.js";
import type { StoreRefusal } from "../../refusal.js";
import type { BrokenRule, WriteCheckInput } from "../../write-check.js";
import { brokenRule } from "../rule-support.js";
import { inFlightItemOfGroup } from "../../../layout/index.js";
import { acquiresSlug } from "./slug-acquisition.js";
import { isCompletedWorkItemTie, readSlugHistory } from "../../slug-history.js";
import { uidFormCondition } from "../../uid-form-name.js";

const rule = "work-item.former-slug";
const remedy = "Choose an unused slug or restore the identity lookup, then retry the write.";

/** Check that a newly acquired name is not another generation's former name, a cohort's name, a folder that groups
 * in-flight work items, the form of a UID, or completed history that still has open conflicts.
 * @param input - Proposed write and both read views.
 * @returns Every former-slug violation, including unavailable identity evidence.
 */
export async function checkFormerSlug(input: WriteCheckInput): Promise<readonly BrokenRule[]> {
  const acquired = await acquiresSlug(input);
  if (acquired.status === "unavailable") return [{ rule, condition: acquired.condition, remedy: acquired.remedy ?? { text: remedy } }];
  if (acquired.status !== "known") return [brokenRule(rule, "Name acquisition is unavailable.", remedy)];
  if (!acquired.value) return [];
  const name = input.reference.owner.name;
  // a work item with a group's name would lay its folder where every checkout reads that group
  if (inFlightItemOfGroup(name) !== null) return [brokenRule(rule, `Slug \`${name}\` names the folder that groups in-flight work items of one kind.`,
    "Choose another slug, then retry the write.")];
  const result = await input.before.lookup({ kind: "slug", slug: name });
  const uidForm = uidFormCondition(name);
  // a promoted Errand's metadata is a new record under the name its owner already holds
  if (uidForm !== undefined && !(result.status === "ok" && sameOwner(result.result.reference.owner, input.reference.owner))) {
    return [brokenRule(rule, uidForm, "Choose another slug, then retry the write.")];
  }
  // Completed work items still holding this as their current name are history, not a name another generation keeps.
  if (result.status === "refused") return result.refusal.code === "not-found" ? []
    : isCompletedWorkItemTie(result.refusal) && result.refusal.tie?.name === "current" ? checkCompletedHistory(input, result.refusal.candidates)
      : [unavailable("Cannot resolve the prior slug", result.refusal)];
  return checkHolder(input, result.result.reference);
}

/** The one generation a lookup selected may keep the name as a former slug or a cohort, or be completed history. */
async function checkHolder(input: WriteCheckInput, holder: RecordReference): Promise<readonly BrokenRule[]> {
  const name = input.reference.owner.name;
  if (sameOwner(holder.owner, input.reference.owner)) return [];
  if (holder.owner.name !== name) return [brokenRule(rule, `Slug \`${name}\` is a former slug of \`${holder.owner.name}\`.`, remedy)];
  // The live namespace refuses a live cohort's name; a completed cohort keeps its name from work items as well.
  if (holder.kind === "cohort/document") return [brokenRule(rule, `Slug \`${name}\` is a cohort's name.`, "Choose another slug, then retry the write.")];
  const read = await input.before.read({ reference: holder });
  if (read.status === "refused") return [unavailable("Cannot read the slug's holder", read.refusal)];
  return read.result.placement?.kind === "completed" ? checkCompletedHistory(input, [holder]) : [];
}

/** Every completed work item under the name is history a new generation may take, while none has open conflicts. A
 * lookup names only the latest completed work unit, so the rest are listed. The history is read as the batch leaves
 * it: it may record a conflict on a completed generation, resolve one, or remove the generation. */
async function checkCompletedHistory(input: WriteCheckInput, named: readonly RecordReference[]): Promise<readonly BrokenRule[]> {
  const name = input.reference.owner.name;
  const kept: RecordReference[] = [];
  for (const reference of named) {
    // The before view held each named generation, so one the after view lacks is one this batch removes.
    const read = await input.after.read({ reference });
    if (read.status === "ok") kept.push(reference);
    else if (read.refusal.code !== "not-found") return [unavailable("Cannot read the slug's completed history", read.refusal)];
  }
  const history = await readSlugHistory(input.after, name, kept);
  if (history.status === "refused") return [unavailable("Cannot read the slug's completed history", history.refusal)];
  return history.result.filter(record => record.conflicts.length > 0).map(({ reference, conflicts }) => brokenRule(rule,
    `Completed ${reference.kind === "work-item/meta" ? "design unit" : "Errand"} \`${name}\` (UID ${"uid" in reference.owner ? reference.owner.uid : "unavailable"}) has unresolved conflicts. ${listRecordConflicts(conflicts)}`,
    "Resolve the named conflict records, then retry the write."));
}

/** A read the rule needs failed: keep the store's condition and its remedy, which names the repair. */
function unavailable(what: string, refusal: StoreRefusal): BrokenRule {
  return { rule, condition: `${what}: ${refusal.condition}`, remedy: refusal.remedy };
}
