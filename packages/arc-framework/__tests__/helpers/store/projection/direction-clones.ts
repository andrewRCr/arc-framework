/** real clones that hold a project's direction document, each run by its own commands, and a look at what each one's file,
 * index and record of what it laid say */
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import type { Store } from "../../../../src/lib/store/contract.js";
import { createStore } from "../../../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../../../src/lib/store/default-ports.js";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../../../../src/lib/store/identity.js";
import { projectIdentityRecord } from "../../../../src/lib/store/project-identity.js";
import { endProjection, startProjection, type ProjectionCommandInput } from "../../../../src/lib/store/projection/engine.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { locateProjection } from "../../../../src/lib/store/projection/location.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { bindSpawnMaterialization, materializeSpawnedProjection } from "../../../../src/lib/store/projection/spawn-materialization.js";
import { makeGitExec } from "../../integration.js";
import { refSyncFixture } from "../ref-sync.js";
import { success, testProvenance } from "../suite-tools.js";
import { configureEngineCheckout } from "./engine-fixture.js";

/** the document's ref, its file, and the project inbox's file beside it */
export const REF = "refs/arc/project/direction", FILE = ".arc/backlog/DIRECTION.PROJECT.md", INBOX = ".arc/backlog/INBOX.PROJECT.md";
const project = OwnerIdentitySchema.parse({ type: "project", name: "project" });
/** the two lists that the project owns */
export const direction = recordReferences["project-vector/direction"](project), inbox = recordReferences["project-inbox/inbox"](project);

/** a document with one outcome and one entry, whose title is the word */
export const listing = (word: string): string => `## Ready by spring\n\n- _Id:_ \`aaaaaaaa\`\n\n### ${word}\n\n- _Work:_ \`shared-inbox\`\n- _Id:_ \`bbbbbbbb\`\n`;
/** a project inbox with one entry, whose title is the word */
export const concern = (word: string): string => `## Inbox\n\n### **${word}**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`12345678\`\n\nProse\n`;

/** store a record as it should now read, over whatever version stands */
export async function put(store: Store, reference: RecordReference, content: string): Promise<void> {
  const held = await store.read({ reference });
  success(await store.write({ action: "put", reference: held.status === "ok" ? held.result.reference : reference, content,
    expected: held.status === "ok" ? held.result.version : null, provenance: testProvenance }));
}

/** what a command does between its start and its end */
export type Action = (store: Store, checkout: string) => Promise<void>;

/** run one command in a checkout: its start, what it does, and its end */
export async function command(checkout: string, action?: Action, options: Partial<ProjectionCommandInput> = {}) {
  const input = { store: createStore(createDefaultStorePorts({ checkoutRoot: checkout, exec: makeGitExec(checkout) })), checkout, ...options };
  const started = await startProjection(input);
  expect(started).toMatchObject({ kind: "ready" });
  bindSpawnMaterialization(input);
  await action?.(input.store, checkout);
  await endProjection(input);
  return { started, diagnostics: projectionProcessState().diagnostics.map(({ path, mark }) => ({ path, reason: mark.reason })) };
}

/** two clones of one project and its remote */
export type Clones = Awaited<ReturnType<typeof refSyncFixture>>;

/** create two clones that ARC can lay files in, of a project with an identity */
export async function directionClones(): Promise<Clones> {
  const h = await refSyncFixture();
  for (const clone of [h.cloneA, h.cloneB]) await configureEngineCheckout(clone);
  // without the project's own identity the store refuses every edit of a document the project owns
  const identity = projectIdentityRecord(randomUUID());
  await put(h.a.store, identity.reference, identity.content);
  return h;
}

/** add a further worktree to a clone, created and first laid by a command in the clone as ARC does it */
export async function worktree(clone: string): Promise<string> {
  const checkout = join(clone, "linked");
  await command(clone, async () => {
    await makeGitExec(clone)("git", ["worktree", "add", "--detach", checkout]);
    await configureEngineCheckout(checkout);
    await materializeSpawnedProjection(checkout);
  });
  return checkout;
}

/** the commit that the document's ref names */
export const tip = async (checkout: string): Promise<string> => (await makeGitExec(checkout)("git", ["for-each-ref", "--format=%(objectname)", REF])).stdout.trim();
/** where a checkout keeps what it knows about its files */
export const locate = (checkout: string) => locateProjection(checkout, createDefaultStorePorts({ checkoutRoot: checkout, exec: makeGitExec(checkout) }));
/** the file in which a checkout keeps the documents it laid */
export const recordPath = async (checkout: string): Promise<string> => join((await locate(checkout)).stateDir, "direction");
/** what a checkout's file reads, or null when there is none */
export const text = async (checkout: string, path = FILE): Promise<string | null> => readFile(join(checkout, path), "utf8").catch(() => null);
/** the documents that a checkout says it laid */
export const laid = async (checkout: string) => JSON.parse(await readFile(await recordPath(checkout), "utf8").catch(() => "null")) as { tips: Record<string, string> } | null;
/** change the file by hand */
export const edit = async (checkout: string, change: (text: string) => string): Promise<void> => { await writeFile(join(checkout, FILE), change(await text(checkout) ?? "")); };
/** the document's entry in a checkout's index */
export async function entry(checkout: string) {
  const disk = await readProjectionIndex(await locate(checkout), true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Expected a usable index");
  return disk.index.entries[FILE];
}
