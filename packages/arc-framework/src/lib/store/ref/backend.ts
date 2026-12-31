/** Entry point for the ref-backed operational state implementation. */

import { randomUUID } from "node:crypto";
import { RefGitLockError, refGitLockRefusal } from "./git-lock.js";
import type { z } from "zod";
import type { StoreConflictInput, StoreConflictResult, StoreCreationDesignationResult, StoreMigrateInput, StoreMigrateResult,
  StoreRemoteInput, StoreRemoteResult } from "../commands.js";
import type { Store, ReadOnlyStore } from "../contract.js";
import type { CommandReadSession } from "../handle-sessions.js";
import type { RefStorePorts } from "../ports.js";
import type { StoreResult } from "../refusal.js";
import { StoreRefusalError } from "../refusal-error.js";
import { PullInputSchema, PushInputSchema } from "../sync.js";
import { createRefBackendContext, type RefBackendContext } from "./context.js";
import { refStateVersion, refVersionWithDocuments } from "./manifest.js";
import { readSnapshotRecord, listSnapshotRecords } from "./snapshot-read.js";
import { readRefRecord, readManyRefRecords, listRefRecords } from "./read.js";
import { writeRefRecord, batchRefRecords } from "./write.js";
import { historyRefRecord } from "./history.js";
import { changesRefRecords } from "./changes.js";
import { lookupRefRecord, lookupRefSlugs } from "./lookup.js";
import { readRefOpenWork } from "./open-work.js";
import { readRefPastRemovals } from "./past-removals.js";
import { readRefPastVersion } from "./past-version.js";
import { pushRefStore } from "./push.js";
import { pullRefStore } from "./pull.js";
import { readSourceContext } from "./read-source-namespace.js";
import { runRefCreationDesignation, runRefMigrate, runRefRemote } from "./commands.js";
import { runRefConflict } from "./conflict-command.js";
import { RefOperationScope, withRefOperation, wrapRefCommandStore } from "./operation-scope.js";
import { createRefReadCoordinator } from "./read-operation.js";
import { maintainRefStore } from "./maintain.js";
import { withOperationIdentity as scoped } from "./operation-identity.js";
import { readBatchObjects, readRefTips } from "./batch-read.js";
import { readRefRepository } from "./repository.js";
import { checkReadSessionLocation, checkPulledState, checkSameStoreLocation, readSessionMove } from "./session-movement.js";
import { RefReadSessionMemo } from "./read-session-memo.js";
import type { PersonalMoveQuestion } from "../personal-move.js";

/** Construct the backend with no commands, file reads, or resolved policy ports. */
export function createRefBackend(ports: RefStorePorts): Store {
  const context = createRefBackendContext(ports);
  const operations = createRefReadCoordinator(context);
  return {
    ...refReadOperations(context, operations),
    ...refBatchedReadOperations(operations),
    write: (input) => operations.read((reader) => writeRefRecord(scoped(reader), input)),
    batch: (input) => operations.read((reader) => batchRefRecords(scoped(reader), input)),
    pull: (input) => {
      const parsed = PullInputSchema.safeParse(input ?? {});
      return parsed.success ? operations.maintenance(() => withRefOperation(scoped(context), (reader) => pullRefStore(reader, parsed.data))) : syncInputRefusal("pull", parsed.error);
    },
    push: (input) => {
      const parsed = PushInputSchema.safeParse(input ?? {});
      return parsed.success ? operations.maintenance(() => withRefOperation(scoped(context), (reader) => pushRefStore(reader, parsed.data))) : syncInputRefusal("push", parsed.error);
    },
    maintain: () => operations.maintenance(() => withRefOperation(scoped(context), maintainRefStore)),
  };
}

// A history entry becomes a fetch refspec pattern, so a malformed one would widen or add to what the fetch prunes.
function syncInputRefusal(operation: "pull" | "push", error: z.ZodError): Promise<StoreResult<never>> {
  const issue = error.issues[0], operand = issue?.path.length ? issue.path.join(".") : "input";
  return Promise.resolve({ status: "refused", refusal: { code: "record-malformed", class: "recoverable", rule: `store.${operation}-input`,
    condition: `The ${operation} input's ${operand} is invalid: ${issue?.message ?? "it does not match the input shape"}.`,
    remedy: { text: operation === "pull"
      ? "Name each history as refs/arc/history/work/<uid> or refs/arc/history/cohort/<uid>, or omit it, then retry."
      : "Carry a non-empty code ref with an optional full commit lease, or omit the carry, then retry." } } });
}

/** Construct the remote view without exposing any mutation or synchronization operation. */
export function createRefReadSourceBackend(ports: RefStorePorts, remote: string): ReadOnlyStore {
  const context = readSourceContext(createRefBackendContext(ports), remote);
  const operations = createRefReadCoordinator(context);
  return { ...refReadOperations(context, operations), ...refBatchedReadOperations(operations) };
}

/** give a caller one repository-bound view for the duration of its callback */
export async function withRefBackendReadSession<T>(ports: RefStorePorts, read: (store: Store) => Promise<T>): Promise<T> {
  const session = await openRefBackendReadSession(ports);
  let result: T;
  try {
    result = await read(session.store);
    await session.checkLocation();
  }
  catch (error) { await session.close().catch(() => undefined); throw error; }
  await session.close();
  return result;
}

/** capture the ref store and let its caller own the reader's lifetime */
export async function openRefBackendReadSession(ports: RefStorePorts, prior?: CommandReadSession): Promise<CommandReadSession> {
  const scope = new RefOperationScope();
  const close = () => scope.close();
  let bound: RefBackendContext | undefined;
  try {
    const context = scope.bind(createRefBackendContext(ports));
    const selected = await readRefRepository(context);
    bound = selected;
    const location = selected.repository;
    if (!location) throw new Error("A read session has no selected repository.");
    if (prior) checkSameStoreLocation(prior.location, location);
    const tipsWithHistory = await readRefTips(selected, { includeHistory: true });
    if (prior) checkPulledState(location, prior.tipsWithHistory, tipsWithHistory);
    const tips = new Map([...tipsWithHistory].filter(([ref]) => !ref.startsWith("refs/arc/history/")));
    const readSession = { id: randomUUID(), tips, tipsWithHistory, memo: new RefReadSessionMemo() };
    const identity = Promise.resolve().then(() => selected.identity());
    // a read that needs identity reports its failure. other reads can still use the capture.
    await identity.catch(() => undefined);
    // a namespace prefix cannot name an object. open the reader even for an empty store.
    await readBatchObjects(selected, ["refs/arc/"]);
    const session = { ...selected, readSession, identity: () => identity };
    const operations = createRefReadCoordinator(session);
    const store: Store = {
      ...refReadOperations(session, operations),
      write: refuseWrite, batch: refuseWrite, push: refuseWrite, pull: refuseWrite, maintain: refuseWrite,
    };
    return { store, close, location, tipsWithHistory, checkLocation: () => checkReadSessionLocation(selected),
      wrapExec: exec => scope.bindExec(exec, run => operations.maintenance(run)) };
  } catch (error) {
    await close().catch(() => undefined);
    const moved = bound ? await readSessionMove(bound, error) : undefined;
    if (moved) throw new StoreRefusalError(moved, true);
    throw error;
  }
}

function refuseWrite(): never {
  throw new Error("The ref store read session is read-only.");
}

function refReadOperations(context: RefBackendContext,
  operations = createRefReadCoordinator(context)): Omit<ReadOnlyStore, "readMany" | "lookupSlugs"> {
  const read = <T>(operation: (reader: RefBackendContext) => Promise<StoreResult<T>>): Promise<StoreResult<T>> =>
    operations.read(async reader => {
      try { return await operation(scoped(reader)); }
      catch (error) {
        const refusal = reader.readSession ? await readSessionMove(reader, error) : undefined;
        if (refusal) return { status: "refused", refusal };
        throw error;
      }
    });
  return {
    capabilities: { stateOffBranch: true },
    read: (input) => read((reader) => input.asOf ? readSnapshotRecord(reader, input) : readRefRecord(reader, input)),
    list: (input) => read((reader) => input.asOf ? listSnapshotRecords(reader, input) : listRefRecords(reader, input)),
    version: () => read(reader => retained(() => refStateVersion(reader))),
    versionWithDocuments: () => read(reader => retained(() => refVersionWithDocuments(reader))),
    history: (input) => read((reader) => historyRefRecord(reader, input)),
    changes: (input) => read((reader) => changesRefRecords(reader, input)),
    lookup: (input) => read((reader) => lookupRefRecord(reader, input)),
    openWork: () => read(readRefOpenWork),
    pastRemovals: (input) => read((reader) => readRefPastRemovals(reader, input)),
    pastVersion: (input) => read((reader) => readRefPastVersion(reader, input)),
  };
}

/** give a token once it is kept in the store, or say which Git lock stopped that */
async function retained<T>(version: () => Promise<T>): Promise<StoreResult<T>> {
  try { return { status: "ok", result: await version() }; }
  catch (error) {
    if (error instanceof RefGitLockError) return { status: "refused", refusal: refGitLockRefusal(error) };
    throw error;
  }
}

function refBatchedReadOperations(operations: ReturnType<typeof createRefReadCoordinator>): Pick<Store, "readMany" | "lookupSlugs"> {
  return {
    readMany: ({ references }) => operations.read((reader) => readManyRefRecords(scoped(reader), references)),
    lookupSlugs: ({ slugs }) => operations.read((reader) => lookupRefSlugs(scoped(reader), slugs)),
  };
}

/** Enter the ref backend's explicit migration command. */
export async function runRefBackendMigrate(ports: RefStorePorts, input: StoreMigrateInput, askPersonal?: PersonalMoveQuestion): Promise<StoreMigrateResult> {
  return withRefOperation(scoped(createRefBackendContext(ports)), (context) => runRefMigrate(context, wrapRefCommandStore(context, createRefBackend(ports)), input, askPersonal));
}

/** Enter the ref backend's explicit designation command. */
export async function runRefBackendRemote(ports: RefStorePorts, input: StoreRemoteInput, askPersonal?: PersonalMoveQuestion): Promise<StoreRemoteResult> {
  return withRefOperation(scoped(createRefBackendContext(ports)), (context) => runRefRemote(context, wrapRefCommandStore(context, createRefBackend(ports)), input, askPersonal));
}

/** Designate a new project's state remote, or report that a remote already carries a role. */
export async function runRefBackendCreationDesignation(ports: RefStorePorts): Promise<StoreCreationDesignationResult> {
  return withRefOperation(scoped(createRefBackendContext(ports)),
    (context) => runRefCreationDesignation(context, wrapRefCommandStore(context, createRefBackend(ports))));
}

/** Inspect an exact conflict without changing operational backend selection. */
export async function runRefBackendConflict(ports: RefStorePorts, input: StoreConflictInput,
  writeNotice?: (line: string) => void): Promise<StoreConflictResult> {
  return runRefConflict(createRefBackend(ports), input, writeNotice);
}
