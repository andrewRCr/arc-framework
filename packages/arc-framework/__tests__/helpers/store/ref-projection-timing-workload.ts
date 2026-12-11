/** Produce the live timing records through versioned store writes. */
import { setMetaBulletFields } from "../../../src/lib/active/meta-reader.js";
import {
  createRefStore, OwnerIdentitySchema, recordReferences, type Mutation, type RecordReference, type RefStorePorts,
} from "../../../src/lib/store/index.js";
import { makeMetaFixture } from "../meta-fixture.js";
import { provenance, readNativeTree, type TreeFile } from "./ref-projection-timing-prototypes.js";
import type { ProjectionTimingOwner } from "./ref-projection-timing.js";
import { success } from "./suite-tools.js";

type Store = ReturnType<typeof createRefStore>;
type Put = Extract<Mutation, { action: "put" }>;

export interface TimingWorkloadCommit {
  ref: string;
  parent: string | undefined;
  files: TreeFile[];
  message: string;
}

const cohort = OwnerIdentitySchema.parse({ type: "cohort", name: "timing-cohort" });

function retiredNamesIn(members: readonly ProjectionTimingOwner[]) {
  const abandoned = members.find(member => member.role === "abandoned" || member.role === "renamed-abandoned");
  const decomposed = members.find(member => member.role === "decomposed" || member.role === "renamed-decomposed");
  if (!abandoned || !decomposed) throw new Error("The live timing workload needs both retirement roles");
  return [abandoned.reference.owner.name, decomposed.reference.owner.name] as const;
}

async function liveWrites(store: Store, members: readonly ProjectionTimingOwner[], slugWords: number,
  retiredNames: ReturnType<typeof retiredNamesIn>, id: (kind: string, coordinate: string) => string): Promise<Put[]> {
  const current = members.find(member => member.role === "active");
  const targets = members.filter(member => member.role === "renamed-backlog");
  const sources = members.filter(member => member.role === "backlog");
  const firstFormer = targets[0]?.formerName;
  const secondFormer = targets[1]?.formerName;
  if (!current || !firstFormer || !secondFormer || sources.length < targets.length) {
    throw new Error("The live timing workload needs an active unit, at least two former names, and one backlog source per former name");
  }

  const writes: Put[] = [];
  for (const [i, target] of targets.entries()) {
    const source = sources[i];
    if (!source || !target.formerName) throw new Error("Missing timing dependency coordinates");
    const retired = i % 2 === 0 ? retiredNames[0] : retiredNames[1];
    writes.push(
      await updateMeta(store, source, { "Depends On": `\`${target.formerName}\`` }),
      // The target stays blocked on a retired unit, so resolving its former name adds a hop.
      await updateMeta(store, target, { "Depends On": `\`${retired}\`` }),
    );
  }

  const { owner } = current.reference;
  const notes = success(await store.read({ reference: recordReferences["work-item/notes"](owner) }));
  const words = Array.from({ length: slugWords }, (_, i) => `timing-term-${String(i).padStart(4, "0")}`);
  const wordsPerLine = 12;
  const wordLines = Array.from({ length: Math.ceil(words.length / wordsPerLine) }, (_, i) => {
    const start = i * wordsPerLine;
    return words.slice(start, start + wordsPerLine).join(" ");
  });
  writes.push(
    await updateMeta(store, current, { Cohort: `\`${cohort.name}\``, "Task List": `\`tasks-${owner.name}.md\`` }),
    { action: "put", expected: null, reference: recordReferences["cohort/document"](cohort),
      content: `# Cohort: \`${cohort.name}\`\n\n**Purpose:** Coordinate fixture work.\n` },
    { action: "put", expected: null, reference: recordReferences["work-item/task-list"](owner),
      content: "# Task List\n\n## Capture intake\n\n### `[ ]` **1.a Check reference intake**\n\nConfirm the capture is ready.\n" },
    { action: "put", expected: notes.version, reference: notes.reference,
      content: `${notes.content}\nSee \`notes-${firstFormer}.md\` for ${firstFormer}, and compare ${secondFormer}. Earlier work includes ${retiredNames.join(" and ")}.\n\n${wordLines.join("\n")}\n` },
  );
  writes.push(...captureWrites(owner, firstFormer, kind => id("entry", kind).slice(0, 8)));
  return writes;
}

function captureWrites(current: RecordReference["owner"], former: string, entryId: (kind: string) => string): Put[] {
  const person = OwnerIdentitySchema.parse({ type: "person", name: "andrew" });
  const project = OwnerIdentitySchema.parse({ type: "project", name: "project" });
  const capture = (reference: RecordReference, section: string, title: string, prose: string, target?: string): Put => ({
    action: "put", expected: null, reference,
    content: `## ${section}\n\n### **${title}**\n- _Created:_ \`2026-01-01\`\n${target === undefined ? "" : `- _WU_Target:_ \`${target}\`\n`}- _Id:_ \`${entryId(reference.kind)}\`\n\n${prose}\n`,
  });
  const memory = recordReferences["personal/working-memory"](person);
  return [
    capture(recordReferences["personal/inbox"](person), "Work Unit", "Check capture wording", "Review the wording before routing.", current.name),
    capture(recordReferences["work-item/inbound"](current), "Inbound", "Confirm reference intake", "Confirm the intake records are ready."),
    capture(recordReferences["project-inbox/inbox"](project), "Inbox", "Record follow-up", "Keep the follow-up visible to the project."),
    { action: "put", expected: null, reference: memory,
      content: `# Working Memory\n\n## Memories\n\n**Keep the earlier context:**\n_Remove when:_ Intake is complete.\n- _Id:_ \`${entryId(memory.kind)}\`\n\nThe original discussion was in ${former}.\n` },
  ];
}

async function updateMeta(store: Store, member: ProjectionTimingOwner, fields: Parameters<typeof setMetaBulletFields>[1]): Promise<Put> {
  const record = success(await store.read({ reference: member.reference }));
  const placement = record.placement;
  if (!placement || placement.kind === "completed") throw new Error("Expected a live timing unit");
  return { action: "put", reference: record.reference, expected: record.version, placement,
    content: setMetaBulletFields(record.content, fields) };
}

async function stateRefs(ports: RefStorePorts): Promise<Map<string, string>> {
  const output = await ports.rawExec(["for-each-ref", "--format=%(refname) %(objectname)", "refs/arc"]);
  return new Map(new TextDecoder().decode(output.stdout).trim().split("\n").filter(Boolean).map(line => {
    const [ref, oid] = line.split(" ");
    if (!ref || !oid) throw new Error("Invalid timing state ref");
    return [ref, oid];
  }));
}

/** Clone only the commits the producer wrote, keeping the original live parents. */
export async function produceTimingWorkload(ports: RefStorePorts, members: readonly ProjectionTimingOwner[],
  slugWords: number, id: (kind: string, coordinate: string) => string): Promise<TimingWorkloadCommit[]> {
  const store = createRefStore({ ...ports, actor: async identity => `${identity}@projection-fixture`,
    clock: () => new Date("2026-01-01T00:00:00Z") });
  const retiredNames = retiredNamesIn(members);
  // The new-edge check requires a live target. Author these edges before the targets retire.
  success(await store.batch({ provenance, writes: retiredNames.map(name => ({
    action: "put", expected: null, placement: { kind: "backlog", commitment: "planned" },
    reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })),
    content: makeMetaFixture(name, { state: "Planning", owner: "andrew", workClass: "Light", priority: "P1" }),
  })) }));
  const before = await stateRefs(ports);
  const batch = success(await store.batch({ writes: await liveWrites(store, members, slugWords, retiredNames, id), provenance }));
  const cohortOwner = batch.writes.find(write => write.reference.kind === "cohort/document")?.reference.owner;
  if (cohortOwner?.type !== "cohort" || !cohortOwner.uid) throw new Error("The timing cohort was not allocated a generation");
  const cohortUid = cohortOwner.uid;
  const clone = (value: string) => value.replaceAll(cohortUid, id("owner", cohort.name))
    .replaceAll(batch.batchId, id("batch", "live-workload"));
  const commits: TimingWorkloadCommit[] = [];
  for (const [ref, tip] of await stateRefs(ports)) {
    const parent = before.get(ref);
    if (tip === parent) continue;
    const files = await readNativeTree(ports, tip);
    const message = await ports.rawExec(["show", "-s", "--format=%B", tip]);
    commits.push({ ref: clone(ref), parent, files: files.map(file => ({ path: clone(file.path), content: clone(file.content) })),
      message: clone(new TextDecoder().decode(message.stdout).trimEnd()) });
  }
  return commits;
}
