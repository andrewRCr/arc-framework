/** Update the priority of a design unit through the operational store. */
import type { Priority, Slug } from "../../kernel/index.js";
import type { Store } from "../../store/contract.js";
import { resolveCurrentWorkUnit } from "../../store/current-work-unit.js";
import { batchLifecycleWrites, readWorkUnit, recordPut } from "../../store/lifecycle-write.js";
import type { StoreRefusal } from "../../store/refusal.js";
import { writeMetaPriority } from "../../store/kinds/meta/writers.js";

type SetPriorityResult = { status: "ok"; name: string; priority: Priority }
  | { status: "rejected"; reason: string; refusal?: StoreRefusal };

/** Persist the priority at the existing lifecycle placement in one expected-version batch. */
export async function runSetPriority(
  context: { cwd: string; store: Store },
  params: { name?: Slug; priority: Priority },
): Promise<SetPriorityResult> {
  let name = params.name;
  if (name === undefined) {
    const current = await resolveCurrentWorkUnit(context);
    if (current.status === "unbound") return { status: "rejected", reason: current.unbound.reason };
    if (current.status !== "resolved") {
      const reason = "arc set-priority needs exactly one current design unit; name a stub or another design unit explicitly.";
      return { status: "rejected", reason: [reason, ...current.warnings].join(" ") };
    }
    name = current.candidate.reference.owner.name;
  }

  const read = await readWorkUnit(context.store, name);
  if (read.status === "refused") return { status: "rejected", reason: read.refusal.condition, refusal: read.refusal };
  const update = recordPut(read.result, { content: writeMetaPriority(read.result.content, params.priority) });
  const result = await batchLifecycleWrites(context.store, [update], { verb: "set-priority", lifecycleAction: "reprioritize" });
  if (result.status === "refused") return { status: "rejected", reason: result.refusal.condition, refusal: result.refusal };
  return { status: "ok", name: read.result.reference.owner.name, priority: params.priority };
}
