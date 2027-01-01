/** an Errand that two clones share, and the grants a newer build could store for it */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { refSyncFixture, type RefSyncFixture } from "./ref-sync.js";
import { success } from "./suite-tools.js";
import { CALL_LIMIT } from "../call-limit.js";
import { wholeGrant } from "../../fixtures/autonomy-grant.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordSchema } from "../../../src/lib/errand/identity-record.js";
import { createRefStore } from "../../../src/lib/store/create.js";
import { createKindRegistry, RecordReferenceSchema, recordReferences, type RecordReference, type Store, type WritePlacement }
  from "../../../src/lib/store/index.js";
import { writeAutonomyGrant } from "../../../src/lib/store/kinds/autonomy/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../../src/lib/store/kinds/registrations.js";
import { machineIdPath } from "../../../src/lib/store/machine-id.js";

const provenance = { verb: "user", lifecycleAction: "save" };

/** a store whose build gives neither grant a parser, so that it can store what a newer build's would admit */
export const newerBuild = ({ ports }: RefSyncFixture["a"]): Store => createRefStore({ ...ports,
  registry: createKindRegistry(PRODUCTION_REGISTRATIONS.filter(({ kind }) => !kind.endsWith("/autonomy-grant"))) });
/** a grant in the form of a later format version, with a member this build does not know */
export const newerGrant = (passCeiling: number): string =>
  JSON.stringify({ ...JSON.parse(writeAutonomyGrant(wholeGrant({ passCeiling }))) as object, formatVersion: 2, namedStops: [] });

/** an Errand's description with one entry, which holds the text */
export const descriptionOf = (text: string): string => `## Description\n\n### **Tidy imports**\n\n- _Id:_ \`5e6f7a8b\`\n\n${text}\n`;
/** an open Errand's record with the intent given, and any other member as given */
export const errandRecord = (intent: string, changes: Record<string, unknown> = {}): string => serializeTransientIdentityRecord(TransientIdentityRecordSchema.parse({
  version: 3, kind: "errand", purpose: "errand", slug: "tidy-imports", claimId: "ab".repeat(16), createdAt: "2026-12-23T00:00:00Z",
  updatedAt: "2026-12-23T00:00:00Z", intent, branch: "chore/tidy-imports", owner: "andrew", origin: "description", originEntry: null, state: "open",
  savedHead: null, changeRequest: null, ...changes }));

/** the settings of a project where a run can be given */
const SETTINGS = { "branch.base": "main", "branch.protection": "full", "review.standard_sources": "[delegated-agent]", "autonomy.ceiling": "merge-ready" };
/** a remote address that names a repository on a host */
export const ADDRESS = "https://github.com/example/project.git";
/** the ID each of the two clones keeps for itself */
export const CLONE_IDS = ["00000000-0000-4000-8000-00000000000a", "00000000-0000-4000-8000-00000000000b"] as const;

/** the limit of a case that changes two real clones and syncs them, which starts many git processes, and windows starts each one slowly */
export const TWO_CLONES_MS = 2 * CALL_LIMIT;

/** where a checkout keeps the project's settings */
export const configPath = (root: string): string => join(root, ".arc/system/arc-config.yml");
/** write a checkout's settings, each as the project has it or as given */
export async function configure(root: string, changes: Record<string, string> = {}): Promise<void> {
  await mkdir(dirname(configPath(root)), { recursive: true });
  await writeFile(configPath(root), Object.entries({ ...SETTINGS, ...changes }).map(([key, value]) => `${key}: ${value}\n`).join(""));
}
/** the file that holds a clone's ID for an identity */
export const machineIdFile = (root: string, identity = "andrew"): string => machineIdPath(join(root, ".git"), identity);
/** give a clone its ID */
export async function giveId(root: string, id: string, identity?: string): Promise<void> {
  await mkdir(dirname(machineIdFile(root, identity)), { recursive: true });
  await writeFile(machineIdFile(root, identity), id);
}
/** give both clones the project's settings, an ID of their own, and a remote whose address is a host's while Git takes it to the local origin */
export async function configureClones(h: RefSyncFixture): Promise<void> {
  for (const [index, { root, exec }] of [h.a, h.b].entries()) {
    await configure(root);
    await giveId(root, CLONE_IDS[index] ?? "");
    await exec("git", ["config", "remote.origin.url", ADDRESS]);
    await exec("git", ["config", `url.${h.origin}.insteadOf`, ADDRESS]);
  }
}

/** store a record's content over whatever the store holds for it */
export async function put(store: Store, reference: RecordReference, content: string, placement?: WritePlacement): Promise<RecordReference> {
  const before = await store.read({ reference });
  return success(await store.write({ action: "put", reference, content, provenance, expected: before.status === "ok" ? before.result.version : null,
    ...(placement === undefined ? {} : { placement }) })).reference;
}

/** an Errand in the first of two clones, which `share` takes to the second */
export async function sharedErrand() {
  const h = await refSyncFixture("default");
  const primary = await put(h.a.store, RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: "tidy-imports" } }),
    errandRecord("Sort the imports."), { kind: "active" });
  const { owner } = primary, description = recordReferences["work-item/description"](owner), grant = recordReferences["work-item/autonomy-grant"](owner);
  await put(h.a.store, description, descriptionOf("Sort the imports."));
  return { h, owner, primary, description, grant, share: async () => { success(await h.a.store.push()); success(await h.b.store.pull()); } };
}
