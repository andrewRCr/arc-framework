/** Registry commits provide an atomic move version without changing registry content. */
import { appendStoreCreationReceipt } from "../commit-creation-receipt.js";
import { randomUUID } from "node:crypto";
import { renderStoreCommitMessage } from "../commit-provenance.js";
import { RecordReferenceSchema } from "../identity.js";
import type { RefBackendContext } from "./context.js";
import { readBatchObjects } from "./batch-read.js";
import { projectIdentityQueries, projectOwnerFromObjects } from "./project-identity.js";
import { MigrationRefusal } from "./migrate-refusal.js";
import type { Remedy } from "../refusal.js";
import { quoteShellArgument } from "../../release/commit-message-retry.js";
import type { MoveTransports } from "./migrate-record.js";
import { listRemoteRefs } from "./remote-listing.js";
import { migrationTransportTarget } from "./migrate-remote-target.js";
import { readRemoteNames } from "./effective-transport.js";

/** Preserve the exact captured tree and attribute the move to its actual project. */
export async function commitMigrationRegistry(code: RefBackendContext, parent: string, action: "move-remote" | "forward"): Promise<string> {
  const refs = new Map([["refs/arc/project/registry", parent]]);
  const owner = projectOwnerFromObjects(refs, await readBatchObjects(code, projectIdentityQueries(refs)));
  if (owner.status === "refused") throw new MigrationRefusal({ code: "store", refusal: owner.refusal });
  const reference = RecordReferenceSchema.parse({ kind: "project-registry/identity", owner: owner.result });
  const { stdout: tree } = await code.exec("git", ["rev-parse", `${parent}^{tree}`], { cwd: code.checkoutRoot });
  const identity = await code.identity(), actor = identity === null ? undefined : await code.actor(identity);
  const batchId = randomUUID();
  const { stdout } = await code.exec("git", ["commit-tree", tree.trim(), "-p", parent, "-m",
    appendStoreCreationReceipt(renderStoreCommitMessage({ verb: "migrate", lifecycleAction: action }, reference, batchId, actor),
      { schemaVersion: 1, batchId, createdOwners: [] })], { cwd: code.checkoutRoot });
  return stdout.trim();
}

/** Require the initialized project whose UUID a move's forwarding record names, before the move writes anything. */
export async function requireMoveProject(code: RefBackendContext, registry: string | undefined, remote: string, emptySourceRemedy?: Remedy): Promise<string> {
  if (registry) {
    const refs = new Map([["refs/arc/project/registry", registry]]);
    const owner = projectOwnerFromObjects(refs, await readBatchObjects(code, projectIdentityQueries(refs)));
    if (owner.status === "refused") throw new MigrationRefusal({ code: "store", refusal: owner.refusal });
    if (owner.result.type === "project" && owner.result.uid) return owner.result.uid;
  }
  throw new MigrationRefusal({ code: "store", refusal: { code: "not-found", class: "recoverable",
    reference: RecordReferenceSchema.parse({ kind: "project-registry/identity", owner: { type: "project", name: "project" } }),
    condition: `Remote ${remote} holds no project identity, which the move's forwarding record must name.`,
    remedy: emptySourceRemedy ?? { text: `Publish the project identity to ${remote} from a clone whose store holds it, then retry the move.` } } });
}

/** offer direct publication from a locally initialized checkout when the source has no state */
export async function directPublicationRemedy(code: RefBackendContext, transports: MoveTransports,
  local: ReadonlyMap<string, string>): Promise<Remedy | undefined> {
  const { source, destination, sourceLayout } = transports;
  if (sourceLayout !== "default" || source.fetchUrl !== source.pushUrl || !local.has("refs/arc/project/registry")) return undefined;
  const pointer = await code.backingRepository();
  if (pointer !== null && pointer !== destination.url) return undefined;
  const owner = projectOwnerFromObjects(local, await readBatchObjects(code, projectIdentityQueries(local)));
  if (owner.status !== "ok" || owner.result.type !== "project" || !owner.result.uid) return undefined;
  const listed = await listRemoteRefs(code, await migrationTransportTarget(code, source.fetchUrl, "fetch"), ["refs/arc/*"]);
  if (listed.status !== "ok" || listed.tips.size !== 0) return undefined;
  // the separate store has none of this repository's remotes, so a name would read as a path there
  if (destination.repository === "backing" && (await readRemoteNames(code)).includes(destination.url)) {
    return { text: `storage.backing_repository holds the name of the remote ${destination.url}. Set it to that remote's address, then retry the move.` };
  }
  const target = quoteShellArgument(destination.name);
  const off = `arc store remote ${quoteShellArgument(source.name)} off`;
  const setPointer = destination.repository === "backing" && pointer === null
    ? "Set storage.backing_repository to the requested destination. " : "";
  const push = `arc store remote ${target} push${pointer !== null && destination.repository === "code" ? " --own-state" : ""}`;
  return { text: `${setPointer}Run ${off}, then ${push}, then arc sync to start publishing state there.` };
}
