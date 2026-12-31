/** produce the live timing records through versioned store writes */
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

export const timingCohort = OwnerIdentitySchema.parse({ type: "cohort", name: "timing-cohort" });
export const timingTask = { id: "1.a", title: "Check reference intake" };

/**
 * the distinct generated terms that records hold
 * @returns each term once, so a repeated or truncated term list comes out short
 */
export function timingTerms(records: readonly { content: string }[]): Set<string> {
  return new Set(records.flatMap(record => record.content.match(/\btiming-term-\d{4}\b/gu) ?? []));
}

interface TimingInboxSeed {
  list: string;
  kind: "personal/inbox" | "work-item/inbound" | "project-inbox/inbox";
  section: string;
  title: string;
  prose: string;
  target?: string;
}

export function timingInboxSeeds(current: string, id: (kind: string, coordinate: string) => string): (TimingInboxSeed & { id: string })[] {
  const entries: TimingInboxSeed[] = [
    { list: "personal", kind: "personal/inbox", section: "Work Unit", title: "Check capture wording",
      prose: "Review the wording before routing.", target: current },
    { list: current, kind: "work-item/inbound", section: "Inbound", title: "Confirm reference intake",
      prose: "Confirm the intake records are ready." },
    { list: "project", kind: "project-inbox/inbox", section: "Inbox", title: "Record follow-up",
      prose: "Keep the follow-up visible to the project." },
  ];
  return entries.map(entry => ({ ...entry, id: id("entry", entry.kind).slice(0, 8) }));
}

function retiredNamesIn(members: readonly ProjectionTimingOwner[]) {
  const abandoned = members.find(member => member.role === "abandoned" || member.role === "renamed-abandoned");
  const decomposed = members.find(member => member.role === "decomposed" || member.role === "renamed-decomposed");
  if (!abandoned || !decomposed) throw new Error("The live timing workload needs both retirement roles");
  return [abandoned.reference.owner.name, decomposed.reference.owner.name] as const;
}

export function timingDependencyEdges(members: readonly ProjectionTimingOwner[]) {
  const retired = retiredNamesIn(members);
  const sources = members.filter(member => member.role === "backlog");
  return members.filter(member => member.role === "renamed-backlog").map((target, i) => {
    const source = sources[i];
    if (!source || !target.formerName) throw new Error("Missing timing dependency coordinates");
    return { source, target, former: target.formerName, retired: i % 2 === 0 ? retired[0] : retired[1] };
  });
}

async function liveWrites(store: Store, members: readonly ProjectionTimingOwner[], slugWords: number,
  retiredNames: ReturnType<typeof retiredNamesIn>, id: (kind: string, coordinate: string) => string): Promise<Put[]> {
  const current = members.find(member => member.role === "active");
  const edges = timingDependencyEdges(members);
  const firstFormer = edges[0]?.former;
  const secondFormer = edges[1]?.former;
  if (!current || !firstFormer || !secondFormer) {
    throw new Error("The live timing workload needs an active unit, at least two former names, and one backlog source per former name");
  }

  const writes: Put[] = [];
  for (const { source, target, former, retired } of edges) {
    writes.push(
      await updateMeta(store, source, { "Depends On": `\`${former}\`` }),
      // the target stays blocked on a retired unit, so resolving its former name adds a hop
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
    await updateMeta(store, current, { Cohort: `\`${timingCohort.name}\``, "Task List": `\`tasks-${owner.name}.md\`` }),
    { action: "put", expected: null, reference: recordReferences["cohort/document"](timingCohort),
      content: `# Cohort: \`${timingCohort.name}\`\n\n**Purpose:** Coordinate fixture work.\n` },
    { action: "put", expected: null, reference: recordReferences["work-item/task-list"](owner),
      content: `# Task List\n\n## Capture intake\n\n### \`[ ]\` **${timingTask.id} ${timingTask.title}**\n\nConfirm the capture is ready.\n` },
    { action: "put", expected: notes.version, reference: notes.reference,
      content: `${notes.content}\nSee \`notes-${firstFormer}.md\` for ${firstFormer}, and compare ${secondFormer}. Earlier work includes ${retiredNames.join(" and ")}.\n\n${wordLines.join("\n")}\n` },
  );
  writes.push(...captureWrites(owner, firstFormer, id));
  return writes;
}

function captureWrites(current: RecordReference["owner"], former: string, id: (kind: string, coordinate: string) => string): Put[] {
  const person = OwnerIdentitySchema.parse({ type: "person", name: "andrew" });
  const project = OwnerIdentitySchema.parse({ type: "project", name: "project" });
  const references = { "personal/inbox": recordReferences["personal/inbox"](person),
    "work-item/inbound": recordReferences["work-item/inbound"](current), "project-inbox/inbox": recordReferences["project-inbox/inbox"](project) };
  const captures: Put[] = timingInboxSeeds(current.name, id).map(entry => ({
    action: "put", expected: null, reference: references[entry.kind],
    content: `## ${entry.section}\n\n### **${entry.title}**\n- _Created:_ \`2026-01-01\`\n${entry.target === undefined ? "" : `- _WU_Target:_ \`${entry.target}\`\n`}- _Id:_ \`${entry.id}\`\n\n${entry.prose}\n`,
  }));
  const memory = recordReferences["personal/working-memory"](person);
  const order = recordReferences["project-vector/direction"](project), orderId = (part: string) => id("entry", `${order.kind}/${part}`).slice(0, 8);
  return [
    ...captures,
    { action: "put", expected: null, reference: order,
      content: `# Direction\n\n- _Order confirmed:_ \`2026-01-01\`\n\n## Steady intake\n\n- _Id:_ \`${orderId("outcome")}\`\n\n`
        + `### Check reference intake\n\n- _Id:_ \`${orderId("current")}\`\n- _Why here:_ It is under way.\n- _Work:_ \`${current.name}\`\n\n`
        + `### Follow the earlier context\n\n- _Id:_ \`${orderId("former")}\`\n- _Work:_ \`${former}\`\n` },
    { action: "put", expected: null, reference: memory,
      content: `# Working Memory\n\n## Memories\n\n**Keep the earlier context:**\n_Remove when:_ Intake is complete.\n- _Id:_ \`${id("entry", memory.kind).slice(0, 8)}\`\n\nThe original discussion was in ${former}.\n` },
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

/** clone only the commits the producer wrote, keeping the original live parents */
export async function produceTimingWorkload(ports: RefStorePorts, members: readonly ProjectionTimingOwner[],
  slugWords: number, id: (kind: string, coordinate: string) => string): Promise<TimingWorkloadCommit[]> {
  const store = createRefStore({ ...ports, actor: async identity => `${identity}@projection-fixture`,
    clock: () => new Date("2026-01-01T00:00:00Z") });
  const retiredNames = retiredNamesIn(members);
  // the new-edge check requires a live target. author these edges before the targets retire.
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
  const clone = (value: string) => value.replaceAll(cohortUid, id("owner", timingCohort.name))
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
