/** the text of a direction document and the conflicts open in it, for tests over any store */
import { locateDirection } from "../../src/lib/direction/read-direction.js";
import { ConflictRecordSchema } from "../../src/lib/store/conflict.js";
import type { Store } from "../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../../src/lib/store/identity.js";
import { makeGitExec } from "./integration.js";
import { plantRef } from "./store/ref-plant.js";
import { success } from "./store/suite-tools.js";

const project = OwnerIdentitySchema.parse({ type: "project", name: "project" });
/** where the project's document is stored */
export const directionReference = recordReferences["project-vector/direction"](project);
/** where a person's own document is stored */
export const ownReference = (identity: string): RecordReference => locateDirection({ document: "personal", identity });

/** write an outcome, with any further field lines */
export const outcomeText = (id: string, title: string, fields = ""): string => `## ${title}\n\n- _Id:_ \`${id}\`\n${fields}\n`;
/** write an entry that names units, with any further field lines */
export const entryText = (id: string, title: string, names: readonly string[] = [], fields = ""): string =>
  `### ${title}\n\n- _Id:_ \`${id}\`\n${names.length === 0 ? "" : `- _Work:_ ${names.map(name => `\`${name}\``).join(", ")}\n`}${fields}\n`;

/** the verb that may file a conflict */
export const CONFLICT_VERB = "merge";
/** a conflict to file: over one item of the document, or over the whole of it when no ID is given
 * @param record - the document, the project's unless another is given
 */
export function directionConflict(key: string, id?: string, record: RecordReference = directionReference) {
  const label = { actor: "one", time: "2026-12-29T12:00:00Z" }, other = { actor: "two", time: "2026-12-29T13:00:00Z" };
  const content = id === undefined ? { record, location: { kind: "record" }, base: null, current: { value: null, label }, incoming: { value: null, label: other } }
    : { record, location: { kind: "entry", id }, base: "", baseSection: null,
      current: { content: "### This\n", label, section: "" }, incoming: { content: "### That\n", label: other, section: "" } };
  const kind = record.kind === directionReference.kind ? "project-vector/conflict-record" : "user-vector/conflict-record";
  return { reference: recordReferences[kind](record.owner, key), content: JSON.stringify(ConflictRecordSchema.parse(content)) };
}

/** file conflicts, which are then open in the stored document */
export async function fileConflicts(store: Pick<Store, "write">, ...conflicts: readonly ReturnType<typeof directionConflict>[]): Promise<void> {
  for (const conflict of conflicts) success(await store.write({ action: "put", ...conflict, expected: null, provenance: { verb: CONFLICT_VERB, lifecycleAction: "conflict" } }));
}

/** put a file of the document's ref in place of the stored one, past the checks that every write meets
 * @param root - a repository that keeps its state in its own refs
 */
export async function plantDirectionFile(root: string, path: string, content: string | Uint8Array): Promise<void> {
  const ref = "refs/arc/project/direction", git = makeGitExec(root), { stdout } = await git("git", ["ls-tree", "-r", ref]);
  const held = [...stdout.matchAll(/^100644 blob ([0-9a-f]+)\t(.+)$/gmu)].map(([, oid = "", name = ""]) => ({ path: name, oid, mode: "100644" as const }));
  await plantRef(root, ref, [...held.filter(file => file.path !== path), { path, content }], { parents: [(await git("git", ["rev-parse", ref])).stdout.trim()] });
}
