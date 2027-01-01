/** CLI adapter for the commands that write an Errand's log, where a person's approval of its merge given ahead is kept */
import { z } from "zod";
import { declareCliOperandSite, declareCliOptionSite, type CommandInputDeclaration } from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { deserializeTransientIdentityRecord } from "../lib/errand/identity-record.js";
import type { GitExec } from "../lib/git/exec.js";
import { requireUnreplacedGitObjects } from "../lib/git/replacement-refs.js";
import { createGitExec } from "../lib/io-context.js";
import { SlugSchema } from "../lib/kernel/index.js";
import { askAboutErrand, type MergeWordAskPorts, type MergeWordAskResult } from "../lib/merge-word/ask.js";
import type { MergeWordAsk } from "../lib/merge-word/command-lines.js";
import { stopReason, type StopReason } from "../lib/merge-word/ending.js";
import { appendToErrandLog } from "../lib/merge-word/errand-log-append.js";
import type { HeldErrand } from "../lib/merge-word/offer.js";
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

export const errandMergeWordCommandInputRegistrations = [{
  commandPath: "errand merge-word ask", schema: ErrandMergeWordAskInputSchema, schemaFields: { "operand.slug": "slug", "option.at": "at", "option.json": "json" },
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
}] satisfies readonly CommandInputDeclaration[];

/** which of the group's commands a result answers */
type Command = "ask";
/** a command that stopped before or after its answer was known, or that was given what it can't read */
interface CommandStop { readonly state: "failed" | "refused"; readonly code: string; readonly detail: string; readonly remedy: Remedy }
type MergeWordResult = MergeWordAskResult | CommandStop;

export interface ErrandMergeWordAskOptions { readonly at?: string; readonly json?: boolean }

export interface ErrandMergeWordDependencies {
  readonly exec: GitExec;
  readonly resolveRoot: () => string | null;
  readonly hostedRunner?: HostedProcessRunner;
  readonly write: (text: string, stream: "stdout" | "stderr") => void;
  readonly setExitCode: (code: number) => void;
}

function defaultDependencies(interaction: InteractionContext | undefined): ErrandMergeWordDependencies {
  return {
    exec: createGitExec(interaction?.subprocess), resolveRoot: () => resolveArcRoot(),
    write: (text, stream) => { process[stream].write(`${text}\n`); }, setExitCode: code => { process.exitCode = code; },
  };
}

/** what can't be relied on once a command has failed, since it may have failed after it wrote */
const NOT_DONE: Record<Command, string> = { ask: "This ask may not be recorded, and an approval given ahead before it may still stand." };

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
function bindPorts(command: Command, reads: ReviewCheckoutReads, cwd: string, identity: string, hostedRunner?: HostedProcessRunner): MergeWordAskPorts {
  const { store, exec } = reads;
  const offer = createErrandMergeWordReads({ cwd, exec, store, reads, identity, ...(hostedRunner === undefined ? {} : { hostedRunner }) });
  return {
    offer,
    log: async slug => {
      const errand = await findErrand(store, slug);
      return errand === null ? null : offer.log(errand);
    },
    append: (log, entry, title) => appendToErrandLog(store, { log, entry, draw: { at: new Date(), random: Math.random, title },
      provenance: { verb: `errand-merge-word-${command}`, lifecycleAction: "edit" } }),
  };
}

/** run a command over the checkout it is in, and answer any failure as one that may have come after its write */
async function runInCheckout(command: Command, interaction: InteractionContext | undefined, { resolveRoot, exec, hostedRunner }: ErrandMergeWordDependencies,
  act: (ports: MergeWordAskPorts) => Promise<MergeWordResult>): Promise<MergeWordResult> {
  try {
    const root = resolveRoot();
    if (root === null) return failed(command, { code: "no-project", condition: "Not inside an ARC project.", remedy: { text: "Run the command in the Errand's checkout." } });
    const session = interaction?.reviewReads ?? new ReviewCommandReads(exec);
    return await session.run(async () => {
      const reads = session.forCheckout(root), identity = await reads.identity();
      if (identity === null) return failed(command, { code: "no-identity", condition: "No ARC identity is configured.",
        remedy: { text: "Set one with git config arc.identity <identity>, then run the command again." } });
      await requireUnreplacedGitObjects(exec, root, "command");
      return act(bindPorts(command, reads, root, identity, hostedRunner));
    });
  } catch (error) { return failed(command, stopReason(error)); }
}

const ENDS_EARLIER = "This ask is recorded, and it ends every approval given ahead before it.";

/** read one result as text. an approval is never called what its entry is called. */
function readMergeWordResult(result: MergeWordResult): CommandResultReading {
  if (result.state === "offered") return { stream: "stdout", text: [`offered: ${ENDS_EARLIER}`, "Show this with the ask, unchanged:", "", result.offerText, "",
    `After the answer: ${result.give.text}`, `Run: ${commandLine(result.give)}`].join("\n") };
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
