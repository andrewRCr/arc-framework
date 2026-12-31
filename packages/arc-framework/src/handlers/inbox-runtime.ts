/** Production and injected I/O binding shared by store-backed inbox, queue and direction adapters. */
import { readFile } from "node:fs/promises";
import { createStore, createStoreHandle, createDefaultStorePorts, type Store, type StoreHandle } from "../lib/store/index.js";
import { resolveIdentity } from "../lib/git/index.js";
import { SlugSchema, type Slug } from "../lib/kernel/schema/slug.js";
import { createGitExec } from "../lib/io-context.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { InboxContext, InboxRefusal } from "../lib/inbox/types.js";
import { runDormantStoreCommand } from "../commands/store-command-support.js";
import { InboxResultSchema } from "../lib/inbox/types.js";
import { withProvenance } from "../lib/inbox/refusals.js";
import { ProjectReviewResultSchema } from "../lib/inbox/project-review.js";
import { InboxTriageResultSchema } from "../lib/inbox/triage.js";
import { RouteResultSchema } from "../lib/inbox/route.js";
import { ErrandQueueResultSchema } from "../lib/inbox/queue.js";
import { EntryEditResultSchema } from "../lib/inbox/edit.js";
import { EntrySplitResultSchema } from "../lib/inbox/split.js";
import { EntryRemoveResultSchema } from "../lib/inbox/remove.js";
import { EntryRemovalsResultSchema } from "../lib/inbox/past-removals.js";
import { NameCheckResultSchema } from "../lib/direction/name-check.js";
import { ConfirmResultSchema } from "../lib/direction/confirm.js";
import { DirectionResultSchema } from "../lib/direction/result.js";
import { DirectionHistoryResultSchema } from "../lib/direction/history-schema.js";
import { TidyResultSchema } from "../lib/direction/tidy.js";
import { requireArcProjectRoot } from "./shared.js";

type InboxRuntimeCommand = { name: "inbox"; list: string; target?: string; read?: "triage" | "review" } | { name: "route" | "errand queue" | "errand queue set" | "entry edit" | "entry split" | "entry remove" | "entry removals" | "direction" | "direction check" }
  | { name: "direction history" }
  | { name: "direction confirm" | "direction tidy" };

/** Output is injectable without changing the command's runtime result. */
export interface InboxOutput { stdout(text: string): void; stderr(text: string): void; exit(code: number): void }
/** Handler dependencies are grouped so tests and alternate backends bind only the needed seams. */
export interface InboxHandlerPorts {
  store?: Store; cwd?: string; identity?: string; now?: () => Date;
  readFile?: (path: string) => Promise<string>; readStdin?: () => Promise<string>; output?: InboxOutput;
}

interface OpenInboxContext extends InboxContext {
  checkout: NonNullable<InboxContext["checkout"]>;
  close?: StoreHandle["close"];
}
/** Default output preserves the CLI's machine/human streams and exit status.
 * @param ports - Optional sink.
 * @returns Invoking adapter's output.
 */
export function inboxOutput(ports: InboxHandlerPorts = {}): InboxOutput {
  return ports.output ?? { stdout: (text) => { process.stdout.write(text); }, stderr: (text) => { process.stderr.write(text); }, exit: (code) => { process.exitCode = code; } };
}
/** Open a store and stop at its dormant arm before reading identity or request bytes.
 * @param command - Exact command being invoked.
 * @param json - Output mode for an unsupported result.
 * @param interaction - Subprocess interaction policy.
 * @param ports - Optional identity/store/request I/O binding.
 * @returns Off-branch service context, or null after a reported refusal.
 */
export async function openInboxRuntime(command: InboxRuntimeCommand, json: boolean, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<OpenInboxContext | null> {
  const cwd = ports.cwd ?? requireArcProjectRoot();
  if (cwd === null) return null;
  const baseExec = createGitExec(interaction?.subprocess);
  const exec: typeof baseExec = (program, args, options) => baseExec(program, args, { cwd, ...options });
  const storePorts = createDefaultStorePorts({ checkoutRoot: cwd, exec });
  let identity: Slug | null = null;
  // only a read session takes the identity resolved here; other commands resolve it at each operation
  const handle = ports.store === undefined && ["inbox", "direction", "direction check", "direction history"].includes(command.name)
    ? createStoreHandle({ ...storePorts, identity: () => Promise.resolve(identity) }) : undefined;
  const store = ports.store ?? handle?.store ?? createStore(storePorts);
  if (!store.capabilities.stateOffBranch) {
    refuseDormant(command, store, json, inboxOutput(ports));
    return null;
  }
  const resolved = ports.identity ?? await resolveIdentity({ exec }) ?? "";
  identity = SlugSchema.safeParse(resolved).data ?? null;
  return { store, identity: resolved, now: ports.now ?? (() => new Date()), checkout: { root: cwd, exec }, close: handle?.close };
}

/** make a read and end its session. a store that moved meanwhile puts a refusal in place of the result.
 * @param context - the opened runtime
 * @param read - the read
 * @param refuse - renders that refusal in the command's own result shape
 * @returns the read's result or that refusal; the read's own error is thrown before one from ending the session
 */
export async function finishInboxRead<Result>(context: OpenInboxContext, read: () => Promise<Result>, refuse: (refusal: InboxRefusal) => Result): Promise<Result> {
  const done = await read().then(result => ({ result }), (error: unknown) => ({ error }));
  const moved = await context.close?.().catch((error: unknown) => { throw "error" in done ? done.error : error; });
  if (moved) return refuse(withProvenance(moved));
  if ("error" in done) throw done.error;
  return done.result;
}

/** print the command's refusal where state is kept in checkout files, in the command's own result shape */
function refuseDormant(command: InboxRuntimeCommand, store: Store, json: boolean, output: InboxOutput): void {
  const { refusal } = runDormantStoreCommand(command.name, store, command.name === "inbox" ? command : undefined);
  output.exit(1);
  if (json) output.stdout(`${JSON.stringify(dormantResult(command, { schemaVersion: 1, state: "refused", code: refusal.code, reason: refusal.condition, remedy: refusal.remedy }))}\n`);
  else output.stderr(`Error [unsupported]: ${refusal.condition} ${refusal.remedy.text}\n`);
}

function dormantResult(command: InboxRuntimeCommand, fields: Record<string, unknown>): unknown {
  switch (command.name) {
    case "inbox": return command.read === "triage" ? InboxTriageResultSchema.parse({ ...fields, mode: "inbox-triage" })
      : command.read === "review" ? ProjectReviewResultSchema.parse({ ...fields, mode: "inbox-review" })
        : InboxResultSchema.parse({ ...fields, mode: "inbox", list: command.list });
    case "route": return RouteResultSchema.parse({ ...fields, mode: "route" });
    case "entry edit": return EntryEditResultSchema.parse({ ...fields, mode: "entry-edit" });
    case "entry split": return EntrySplitResultSchema.parse({ ...fields, mode: "entry-split" });
    case "entry remove": return EntryRemoveResultSchema.parse({ ...fields, mode: "entry-remove" });
    case "entry removals": return EntryRemovalsResultSchema.parse({ ...fields, mode: "entry-removals" });
    case "direction": return DirectionResultSchema.parse({ ...fields, mode: "direction" });
    case "direction check": return NameCheckResultSchema.parse({ ...fields, mode: "direction-check" });
    case "direction history": return DirectionHistoryResultSchema.parse({ ...fields, mode: "direction-history" });
    case "direction confirm": return ConfirmResultSchema.parse({ ...fields, mode: "direction-confirm" });
    case "direction tidy": return TidyResultSchema.parse({ ...fields, mode: "direction-tidy" });
    case "errand queue":
    case "errand queue set": return ErrandQueueResultSchema.parse({ ...fields, mode: "errand-queue" });
  }
}

/** Read a command's explicitly selected file/stdin request.
 * @param file - UTF-8 file or '-' for stdin.
 * @param ports - Injectable input boundary.
 * @returns Request bytes without interpretation.
 */
export function readInboxCommandInput(file: string, ports: InboxHandlerPorts = {}): Promise<string> {
  return file === "-" ? (ports.readStdin ?? readInboxStdin)() : (ports.readFile ?? ((path) => readFile(path, "utf8")))(file);
}

async function readInboxStdin(): Promise<string> {
  process.stdin.setEncoding("utf8");
  let content = "";
  for await (const chunk of process.stdin) content += String(chunk);
  return content;
}
