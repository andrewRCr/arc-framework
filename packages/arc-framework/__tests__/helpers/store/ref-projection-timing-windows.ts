/** Author repeatable store history behind the timing fixture's handoff. */
import type { GitExec } from "../../../src/lib/git/exec.js";
import { runHandoffWrite } from "../../../src/lib/handoff/write.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { createRefStore, recordReferences, type Mutation, type RecordReference, type RefStorePorts, type Store } from "../../../src/lib/store/index.js";
import { prepareTaskTargets } from "../../../src/lib/work-unit/task-targets.js";
import type { ProjectionTimingOwner } from "./ref-projection-timing.js";
import { success } from "./suite-tools.js";

type Put = Extract<Mutation, { action: "put" }>;
type TimingId = (kind: string, coordinate: string) => string;
const update = { verb: "save", lifecycleAction: "update" };

/** Keep the store-generated tree and receipt, substituting a derived ID in the commit's two batch fields. */
function withTimingBatchId(exec: GitExec, id: TimingId): GitExec {
  const batches = new Map<string, string>();
  return (command, args, options) => {
    if (command !== "git" || args[0] !== "commit-tree") return exec(command, args, options);
    const at = args.indexOf("-m") + 1;
    const message = args[at];
    const source = message?.match(/^Arc-Batch: (\S+)$/mu)?.[1];
    if (!message || !source) throw new Error("Expected a timing write's batch provenance");
    const batch = batches.get(source) ?? id("batch", `handoff-window:${batches.size}`);
    batches.set(source, batch);
    const amended = [...args];
    amended[at] = message.replaceAll(source, batch);
    return exec(command, amended, options);
  };
}

async function change(store: Store, reference: RecordReference, edit: (content: string) => string): Promise<Put> {
  const record = success(await store.read({ reference }));
  return { action: "put", reference: record.reference, expected: record.version, content: edit(record.content) };
}

async function closeTask(store: Store, reference: RecordReference): Promise<void> {
  const task = await change(store, reference, text => {
    const target = prepareTaskTargets(text, [], "close");
    if (target.status === "refused") throw new Error(target.reason);
    return target.content;
  });
  success(await store.write({ ...task, provenance: { verb: "task-close", lifecycleAction: "close" } }));
}

export async function seedTimingHandoffWindow(ports: RefStorePorts, git: GitExec, checkout: string,
  members: readonly ProjectionTimingOwner[], writes: number, id: TimingId): Promise<void> {
  const [current, ...others] = members.filter(member => member.role === "active");
  if (!current || !others.length || !Number.isSafeInteger(writes) || writes < 5) {
    throw new Error("A timing handoff window needs five or more writes and two or more active units");
  }
  const store = createRefStore({ ...ports, exec: withTimingBatchId(git, id),
    actor: async identity => `${identity}@projection-fixture`, clock: () => new Date("2026-01-01T00:00:00Z") });
  const handoff = await runHandoffWrite({ cwd: checkout, store, exec: git,
    request: { schemaVersion: 1, sessionType: "execution", nextAction: "Review the reference intake.",
      sessionContext: "The intake records are ready for review." } });
  if (handoff.status !== "written") throw new Error(handoff.refusal.condition);
  if (handoff.diagnostics.length) throw new Error(handoff.diagnostics.join("\n"));

  const owner = current.reference.owner;
  const cohort = success(await store.lookup({ kind: "slug", slug: SlugSchema.parse("timing-cohort") }));
  const otherNotes = others.map(member => recordReferences["work-item/notes"](member.reference.owner));
  const updateOtherUnit = async (i: number) => {
    const reference = otherNotes[i % otherNotes.length];
    if (!reference) throw new Error("Missing timing unit notes");
    const notes = await change(store, reference, text =>
      `${text.replace(/\nIntake follow-up \d+\.\n$/u, "")}\nIntake follow-up ${i + 1}.\n`);
    success(await store.write({ ...notes, provenance: update }));
  };
  await updateOtherUnit(0);
  await closeTask(store, recordReferences["work-item/task-list"](owner));
  const notes = await change(store, recordReferences["work-item/notes"](owner), text => `${text}\nReference intake is complete.\n`);
  success(await store.write({ ...notes, provenance: update }));
  const document = await change(store, cohort.reference, text => `${text}\nThe cohort reviewed the intake.\n`);
  success(await store.write({ ...document, provenance: update }));
  for (let i = 1; i < writes - 4; i++) await updateOtherUnit(i);
}
