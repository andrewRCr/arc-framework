/** CLI adapter for the commands that write an Errand's log, where a person's approval of its merge given ahead is kept */
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { declareCliOperandSite, declareCliOptionSite, declareInteractionSite, type CommandInputDeclaration } from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { deserializeTransientIdentityRecord } from "../lib/errand/identity-record.js";
import type { GitExec } from "../lib/git/exec.js";
import { localLifecycleTip } from "../lib/git/lifecycle-ref-refresh.js";
import { requireUnreplacedGitObjects } from "../lib/git/replacement-refs.js";
import { createGitExec } from "../lib/io-context.js";
import { SlugSchema } from "../lib/kernel/index.js";
import { askAboutErrand, type MergeWordAskPorts, type MergeWordAskResult } from "../lib/merge-word/ask.js";
import type { MergeWordAsk } from "../lib/merge-word/command-lines.js";
import { stopReason, type StopReason } from "../lib/merge-word/ending.js";
import { appendToErrandLog } from "../lib/merge-word/errand-log-append.js";
import { giveMergeWord, type MergeWordGivePorts, type MergeWordGiveResult } from "../lib/merge-word/give.js";
import { MergeWordGiveInputSchema, type MergeWordGiveInput } from "../lib/merge-word/give-step.js";
import type { HeldErrand } from "../lib/merge-word/offer.js";
import { withdrawMergeWord, type MergeWordWithdrawResult } from "../lib/merge-word/withdraw.js";
import { resolveArcRoot } from "../lib/paths.js";
import type { Remedy, Store } from "../lib/store/index.js";
import { StoreRefusalError } from "../lib/store/refusal-error.js";
import { resolveSubjectOperand } from "../lib/store/subject-operand.js";
import type { HostedProcessRunner } from "../scripts/review-gate/hosted/gh-process.js";
import { ReviewCommandReads, type ReviewCheckoutReads } from "../scripts/review-gate/runtime/command-reads.js";
import { commandLine, readCommandResult, type CommandResultReading } from "./command-result-reading.js";
import { createErrandMergeWordReads } from "./errand-merge-word-reads.js";

const ASKS = ["change-gate", "findings", "author-check", "other"] as const satisfies readonly MergeWordAsk[];
const ErrandMergeWordAskInputSchema = z.strictObject({ slug: SlugSchema, at: z.enum(ASKS), json: z.boolean().optional() });
const ErrandMergeWordGiveInputSchema = z.strictObject({ slug: SlugSchema, input: z.string().trim().min(1), json: z.boolean().optional() });
const ErrandMergeWordWithdrawInputSchema = z.strictObject({ slug: SlugSchema, json: z.boolean().optional() });

export const errandMergeWordCommandInputRegistrations = [{
  commandPath: "errand merge-word ask", schema: ErrandMergeWordAskInputSchema, schemaFields: { "operand.slug": "slug", "option.at": "at", "option.json": "json" },
}, {
  commandPath: "errand merge-word give", schema: ErrandMergeWordGiveInputSchema, schemaFields: { "operand.slug": "slug", "operand.input": "input", "option.json": "json" },
}, {
  commandPath: "errand merge-word withdraw", schema: ErrandMergeWordWithdrawInputSchema, schemaFields: { "operand.slug": "slug", "option.json": "json" },
}] as const satisfies readonly CommandInputRegistration[];

const slugSite = declareCliOperandSite("slug", {
  acquisition: "parser-required", schemaOwnership: "owned", schemaField: "slug", cancellation: "not-applicable",
  automation: { noInput: "require-explicit", flags: [], acceptedSyntax: ["<slug>"] }, mutationBoundary: "Errand log selection", subprocess: "none",
});
const jsonSite = declareCliOptionSite("json", {
  acquisition: "machine-mode", schemaOwnership: "owned", schemaField: "json", cancellation: "not-applicable",
  automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] }, mutationBoundary: "output selection", subprocess: "none",
});
export const errandMergeWordCommandInputPolicyDeclarations = [{
  commandPath: "errand merge-word ask", aliases: [], sites: [slugSite, declareCliOptionSite("at", {
    acquisition: "handler-required", schemaOwnership: "owned", schemaField: "at", cancellation: "not-applicable",
    automation: { noInput: "require-explicit", flags: ["--at"], acceptedSyntax: ["<ask>"] }, mutationBoundary: "the ask an Errand's log records", subprocess: "none",
  }), jsonSite],
}, {
  commandPath: "errand merge-word give", aliases: [], sites: [slugSite, declareCliOperandSite("input", {
    acquisition: "handler-required", schemaOwnership: "owned", schemaField: "input", cancellation: "not-applicable",
    automation: { noInput: "read-explicit-stdin", flags: [], acceptedSyntax: ["<json-path>", "-"] }, mutationBoundary: "validation of the approval to store", subprocess: "explicit-stdin",
  }), jsonSite, declareInteractionSite({ file: "handlers/errand-merge-word.ts", kind: "explicit-stdin", callee: "process.stdin", occurrence: 1 }, {
    acquisition: "explicit-stdin", schemaOwnership: "none", cancellation: "not-applicable",
    automation: { noInput: "read-explicit-stdin", flags: [], acceptedSyntax: ["-"] }, mutationBoundary: "read of the approval to store", subprocess: "explicit-stdin",
  })],
}, { commandPath: "errand merge-word withdraw", aliases: [], sites: [slugSite, jsonSite] }] satisfies readonly CommandInputDeclaration[];

/** which of the group's commands a result answers */
type Command = "ask" | "give" | "withdraw";
/** a command that stopped before or after its answer was known, or that was given what it can't read */
interface CommandStop { readonly state: "failed" | "refused"; readonly code: string; readonly detail: string; readonly remedy: Remedy }
type MergeWordResult = MergeWordAskResult | MergeWordGiveResult | MergeWordWithdrawResult | CommandStop;
type Ports = MergeWordAskPorts & MergeWordGivePorts;

export interface ErrandMergeWordOptions { readonly json?: boolean }
export interface ErrandMergeWordAskOptions extends ErrandMergeWordOptions { readonly at?: string }

export interface ErrandMergeWordDependencies {
  readonly readText: (source: string) => Promise<string>;
  readonly exec: GitExec;
  readonly resolveRoot: () => string | null;
  readonly hostedRunner?: HostedProcessRunner;
  readonly write: (text: string, stream: "stdout" | "stderr") => void;
  readonly setExitCode: (code: number) => void;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin as AsyncIterable<Buffer | string>) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function defaultDependencies(interaction: InteractionContext | undefined): ErrandMergeWordDependencies {
  return {
    readText: source => source === "-" ? readStdin() : readFile(source, "utf8"), exec: createGitExec(interaction?.subprocess), resolveRoot: () => resolveArcRoot(),
    write: (text, stream) => { process[stream].write(`${text}\n`); }, setExitCode: code => { process.exitCode = code; },
  };
}

/** what can't be relied on once a command has failed, since it may have failed after it wrote */
const NOT_DONE: Record<Command, string> = { ask: "This ask may not be recorded, and an approval given ahead before it may still stand.",
  give: "The approval may not be stored.", withdraw: "The approval may not be taken back, and may still stand." };

const failed = (command: Command, { code, condition, remedy }: StopReason): CommandStop => ({ state: "failed", code, detail: `${condition} ${NOT_DONE[command]}`, remedy });

function refused(command: Command, detail: string): CommandStop {
  return { state: "refused", code: "invalid-input", detail, remedy: { text: "Review the command's usage.", argv: ["arc", "errand", "merge-word", command, "--help"] } };
}

const inputErrors = ({ issues }: z.ZodError): string =>
  issues.map(({ path, message }) => path.length === 0 ? message : `${path.join(".")}: ${message}`).join("; ");

/** the open Errand a slug names in this clone, or null where the project keeps its state on its branches and so no log */
async function findErrand(store: Store, slug: string): Promise<HeldErrand | null> {
  if (!store.capabilities.stateOffBranch) return null;
  const found = await resolveSubjectOperand(store, { operand: slug, primaryKinds: ["work-item/record"], typeRule: "errand", resolveSlug: true });
  if (found.status === "refused" && found.refusal.code !== "not-found") throw new StoreRefusalError(found.refusal, true);
  const primary = found.status === "selected" && found.primary.placement?.kind === "active" ? found.primary : null;
  const decoded = primary === null ? null : deserializeTransientIdentityRecord(primary.content, slug);
  if (primary === null || decoded?.kind !== "valid" || decoded.record.kind !== "errand") {
    throw new Error(`This clone holds no open Errand named ${slug}. Check the name, or run arc sync if another copy of the repository holds it.`);
  }
  return { slug, claimId: decoded.record.claimId, branch: decoded.record.branch, workItem: primary.reference.owner };
}

/** bind what the commands read and write to one checkout */
function bindPorts(command: Command, reads: ReviewCheckoutReads, cwd: string, identity: string, hostedRunner?: HostedProcessRunner): Ports {
  const { store, exec } = reads;
  const offer = createErrandMergeWordReads({ cwd, exec, store, reads, identity, ...(hostedRunner === undefined ? {} : { hostedRunner }) });
  return {
    offer,
    log: async slug => {
      const errand = await findErrand(store, slug);
      return errand === null ? null : offer.log(errand);
    },
    head: async branch => {
      const tip = await localLifecycleTip(exec, cwd, `refs/heads/${branch}`);
      if (tip === null) throw new Error(`This clone holds no branch ${branch}.`);
      return tip;
    },
    append: (log, entry, title) => appendToErrandLog(store, { log, entry, draw: { at: new Date(), random: Math.random, title },
      provenance: { verb: `errand-merge-word-${command}`, lifecycleAction: "edit" } }),
  };
}

/** run a command over the checkout it is in, and answer any failure as one that may have come after its write */
async function runInCheckout(command: Command, interaction: InteractionContext | undefined, { resolveRoot, exec, hostedRunner }: ErrandMergeWordDependencies,
  act: (ports: Ports) => Promise<MergeWordResult>): Promise<MergeWordResult> {
  try {
    const root = resolveRoot();
    if (root === null) return failed(command, { code: "no-project", condition: "Not inside an ARC project.", remedy: { text: "Run the command in the Errand's checkout." } });
    const session = interaction?.reviewReads ?? new ReviewCommandReads(exec);
    return await session.run(async () => {
      const reads = session.forCheckout(root), identity = await reads.identity();
      if (identity === null) return failed(command, { code: "no-identity", condition: "No ARC identity is configured.",
        remedy: { text: "Set one with git config arc.identity <identity>, then run the command again." } });
      // a withdrawal reads no commit, and nothing but the store may hold it up
      if (command !== "withdraw") await requireUnreplacedGitObjects(exec, root, "command");
      return act(bindPorts(command, reads, root, identity, hostedRunner));
    });
  } catch (error) { return failed(command, stopReason(error)); }
}

const ENDS_EARLIER = "This ask is recorded, and it ends every approval given ahead before it.";

/** read one result as text. an approval is never called what its entry is called. */
function readMergeWordResult(result: MergeWordResult): CommandResultReading {
  if (result.state === "offered") return { stream: "stdout", text: [`offered: ${ENDS_EARLIER}`, "Show this with the ask, unchanged:", "", result.offerText, "",
    `After the answer: ${result.give.text}`, `Run: ${commandLine(result.give)}`].join("\n") };
  if (result.state === "written") return { stream: "stdout", text: `written: The merge is approved ahead at ${result.head}, and at no other commit.` };
  if (result.state === "already-written") return { stream: "stdout", text: `already-written: The merge was approved ahead at ${result.head} before, with the same answer.` };
  if (result.state === "not-written") return readCommandResult({ ...result, detail: result.reason }, () =>
    result.continuation === undefined ? ["Nothing is approved ahead at this commit. Ask for the merge once it is ready."] : []);
  if (result.state !== "not-offered") return readCommandResult(result);
  return readCommandResult({ ...result, detail: result.reason }, () => [result.ending === null ? "Nothing is recorded, since no approval was ever offered for this Errand." : ENDS_EARLIER]);
}

/**
 * format one result: its reading, or with `json` its JSON
 * @returns with it the exit code: 64 for input that can't be read, 1 where the command's own job may be undone, and 0 for every other answer
 */
export function formatErrandMergeWordResult(command: Command, result: MergeWordResult, json: boolean): CommandResultReading & { readonly exitCode: number } {
  const exitCode = result.state === "refused" ? 64 : result.state === "failed" || result.state === "ending-not-stored" ? 1 : 0;
  if (json) return { stream: "stdout", exitCode, text: JSON.stringify({ schemaVersion: 1, mode: `errand-merge-word-${command}`, ...result }) };
  return { ...readMergeWordResult(result), exitCode };
}

function emit(command: Command, result: MergeWordResult, json: boolean | undefined, { write, setExitCode }: ErrandMergeWordDependencies): void {
  const { text, stream, exitCode } = formatErrandMergeWordResult(command, result, json === true);
  write(text, stream);
  setExitCode(exitCode);
}

/** record that a person is being asked about an Errand, and offer the approval of its merge where that ask can give it */
export async function handleErrandMergeWordAsk(slug: string, options: ErrandMergeWordAskOptions, interaction?: InteractionContext,
  overrides: Partial<ErrandMergeWordDependencies> = {}): Promise<void> {
  const dependencies = { ...defaultDependencies(interaction), ...overrides };
  const input = ErrandMergeWordAskInputSchema.safeParse({ slug, at: options.at, json: options.json });
  emit("ask", input.success ? await runInCheckout("ask", interaction, dependencies, ports => askAboutErrand(input.data.slug, input.data.at, ports))
    : refused("ask", inputErrors(input.error)), options.json, dependencies);
}

/** read a step's input, and refuse it before anything else is read where it is not one or names another Errand */
async function readGiveInput(slug: string, source: string, readText: ErrandMergeWordDependencies["readText"]): Promise<MergeWordGiveInput | CommandStop> {
  let decoded: unknown;
  try { decoded = JSON.parse(await readText(source)); }
  catch (error) { return refused("give", `The input could not be read as JSON: ${error instanceof Error ? error.message : String(error)}`); }
  const given = MergeWordGiveInputSchema.safeParse(decoded);
  if (!given.success) return refused("give", inputErrors(given.error));
  return given.data.claim.slug === slug ? given.data : refused("give", `The input is for the Errand ${given.data.claim.slug}, not ${slug}.`);
}

/** store the approval an ask offered, once the answer that gave it is carried out */
export async function handleErrandMergeWordGive(slug: string, source: string, options: ErrandMergeWordOptions, interaction?: InteractionContext,
  overrides: Partial<ErrandMergeWordDependencies> = {}): Promise<void> {
  const dependencies = { ...defaultDependencies(interaction), ...overrides };
  const command = ErrandMergeWordGiveInputSchema.safeParse({ slug, input: source, json: options.json });
  const input = command.success ? await readGiveInput(command.data.slug, command.data.input, dependencies.readText) : refused("give", inputErrors(command.error));
  emit("give", "state" in input ? input : await runInCheckout("give", interaction, dependencies, ports => giveMergeWord(input, ports)), options.json, dependencies);
}

/** take back every approval of the Errand's merge that this clone has read */
export async function handleErrandMergeWordWithdraw(slug: string, options: ErrandMergeWordOptions, interaction?: InteractionContext,
  overrides: Partial<ErrandMergeWordDependencies> = {}): Promise<void> {
  const dependencies = { ...defaultDependencies(interaction), ...overrides };
  const input = ErrandMergeWordWithdrawInputSchema.safeParse({ slug, json: options.json });
  emit("withdraw", input.success ? await runInCheckout("withdraw", interaction, dependencies, ports => withdrawMergeWord(input.data.slug, ports))
    : refused("withdraw", inputErrors(input.error)), options.json, dependencies);
}
