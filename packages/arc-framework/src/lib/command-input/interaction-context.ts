/**
 * Adapter-bound interaction and confirmation policy for one CLI invocation.
 */

import { runWithMachineOutput } from "../machine-output-scope.js";
import { runWithResultOutput } from "../result-output-scope.js";

/** How a command-local `--yes` spelling participates in authority. */
export type YesSignal = "absent" | "compatibility" | "authority";

/** Process and invocation facts used exactly once at the CLI boundary. */
export interface InteractionSignals {
  readonly noInput: boolean;
  readonly machineReadable: boolean;
  readonly ci: boolean;
  readonly promptInputIsTTY: boolean;
  readonly promptOutputIsTTY: boolean;
  readonly yes: YesSignal;
}

/** Per-invocation prompt streams retained by prompt adapters. */
export interface PromptStreams {
  readonly input: NodeJS.ReadStream;
  readonly output: NodeJS.WriteStream;
}

/** Resolved command interaction and affirmative-authority contract. */
export interface InteractionContext {
  readonly reviewReads?: import("../../scripts/review-gate/runtime/command-reads.js").ReviewCommandReads;
  readonly interaction: "allowed" | "forbidden";
  /** Raw CI/stream capability, independent from explicit no-input and machine modes. */
  readonly terminal: "interactive" | "non-interactive";
  readonly confirmation: "ask" | "accept";
  readonly machineReadable: boolean;
  readonly promptInput: NodeJS.ReadStream;
  readonly promptOutput: NodeJS.WriteStream;
  readonly subprocess: {
    readonly terminalPrompts: "allowed" | "forbidden";
    readonly presenters: "allowed" | "forbidden";
    readonly ambientStdin: "inherit" | "closed";
  };
}

function isCiEnvironment(): boolean {
  const value = process.env.CI?.trim().toLowerCase();
  return value === "true" || value === "1";
}

/** Commander surface needed to resolve inherited and command-local options. */
export interface InteractionCommand {
  reviewReads?: InteractionContext["reviewReads"];
  readonly opts: () => Readonly<Record<string, unknown>>;
  readonly optsWithGlobals: () => Readonly<Record<string, unknown>>;
}

/** Command-owned declarations that affect interaction resolution. */
export interface CommandInteractionPolicy {
  readonly machineReadable?: boolean | ((options: Readonly<Record<string, unknown>>) => boolean);
  /** the command's result reads first as text, and its `--json` option prints the JSON result instead */
  readonly readsFirst?: boolean;
  readonly yes?: Exclude<YesSignal, "absent"> | "none";
  readonly environment?: {
    readonly ci: boolean;
    readonly promptInputIsTTY: boolean;
    readonly promptOutputIsTTY: boolean;
  };
  readonly promptInput?: NodeJS.ReadStream;
  readonly promptOutput?: NodeJS.WriteStream;
}

/**
 * Resolve interaction capability independently from affirmative authority.
 *
 * @param signals - Global, environment, stream, machine-mode, and command-local signals.
 * @param streams - Injectable prompt streams, defaulting to the process streams.
 * @returns Immutable per-invocation interaction context.
 */
export function resolveInteractionContext(
  signals: InteractionSignals,
  streams: PromptStreams = { input: process.stdin, output: process.stdout },
): InteractionContext {
  const forbidden = signals.noInput
    || signals.machineReadable
    || signals.ci
    || !signals.promptInputIsTTY
    || !signals.promptOutputIsTTY
    || signals.yes !== "absent";
  const interaction = forbidden ? "forbidden" : "allowed";
  const terminal = signals.ci || !signals.promptInputIsTTY || !signals.promptOutputIsTTY
    ? "non-interactive" as const
    : "interactive" as const;
  const subprocess = Object.freeze({
    terminalPrompts: forbidden ? "forbidden" as const : "allowed" as const,
    presenters: forbidden ? "forbidden" as const : "allowed" as const,
    ambientStdin: forbidden ? "closed" as const : "inherit" as const,
  });
  return Object.freeze({
    interaction,
    terminal,
    confirmation: signals.yes === "authority" ? "accept" : "ask",
    machineReadable: signals.machineReadable,
    promptInput: streams.input,
    promptOutput: streams.output,
    subprocess,
  });
}

/** Resolve live process facts for the adapter-bound interaction context. */
export function resolveProcessInteractionContext(input: {
  readonly noInput: boolean;
  readonly machineReadable: boolean;
  readonly yes: YesSignal;
  readonly promptInput?: NodeJS.ReadStream;
  readonly promptOutput?: NodeJS.WriteStream;
}): InteractionContext {
  const promptInput = input.promptInput ?? process.stdin;
  const promptOutput = input.promptOutput ?? process.stdout;
  return resolveInteractionContext({
    noInput: input.noInput,
    machineReadable: input.machineReadable,
    yes: input.yes,
    ci: isCiEnvironment(),
    promptInputIsTTY: promptInput.isTTY,
    promptOutputIsTTY: promptOutput.isTTY,
  }, { input: promptInput, output: promptOutput });
}

/**
 * Resolve an action command's inherited global options and declared local modes.
 *
 * @param command - Commander action command exposing local and inherited option views.
 * @param policy - Command-owned machine-mode and `--yes` semantics.
 * @returns The invocation's interaction context.
 */
export function resolveCommandInteractionContext(
  command: InteractionCommand,
  policy: CommandInteractionPolicy = {},
): InteractionContext {
  const localOptions = command.opts();
  const globalOptions = command.optsWithGlobals();
  const machineReadable = typeof policy.machineReadable === "function"
    ? policy.machineReadable(localOptions)
    : (policy.machineReadable ?? false);
  const declaredYes = policy.yes ?? "none";
  const yes = declaredYes !== "none" && localOptions.yes === true ? declaredYes : "absent";
  const promptInput = policy.promptInput ?? process.stdin;
  const promptOutput = policy.promptOutput ?? process.stdout;
  const environment = policy.environment ?? {
    ci: isCiEnvironment(),
    promptInputIsTTY: promptInput.isTTY,
    promptOutputIsTTY: promptOutput.isTTY,
  };
  return resolveInteractionContext({
    noInput: globalOptions.input === false || globalOptions.noInput === true,
    machineReadable,
    yes,
    ...environment,
  }, { input: promptInput, output: promptOutput });
}

/**
 * Wrap a Commander action so command code receives one pre-resolved interaction context.
 *
 * A machine-readable invocation runs its action in a machine-output scope, so terminal presentation goes to stderr
 * and stdout carries only the command's document. A command whose result reads first runs in a result-output scope
 * that its `--json` option selects.
 *
 * @param policy - Command-owned interaction declarations.
 * @param action - Command adapter invoked with context followed by Commander values.
 * @returns Commander-compatible action callback.
 */
export function withInteractionContext<Args extends readonly unknown[], Result>(
  policy: CommandInteractionPolicy,
  action: (context: InteractionContext, ...args: Args) => Result,
): (...args: [...Args, InteractionCommand]) => Result {
  return (...args) => {
    const command = args.at(-1) as InteractionCommand | undefined;
    if (command === undefined) throw new TypeError("Interaction action requires a Commander action command");
    const context = resolveCommandInteractionContext(command, policy);
    const act = (): Result => action({ ...context, reviewReads: command.reviewReads }, ...args.slice(0, -1) as unknown as Args);
    const run = policy.readsFirst === true
      ? () => runWithResultOutput(command.opts().json === true ? "json" : "reading", act) : act;
    return context.machineReadable ? runWithMachineOutput(run) : run();
  };
}


/** Bind the selected CLI checkout so projection and its action share command-owned Git facts */
export async function bindReviewCommandCheckout(command: InteractionCommand, checkout: string, machineReadable: boolean):
Promise<{ store: import("../store/contract.js").Store; exec: import("../git/exec.js").GitExec }> {
  const [{ ReviewCommandReads }, { createGitExec }] = await Promise.all([
    import("../../scripts/review-gate/runtime/command-reads.js"), import("../io-context.js"),
  ]);
  const policy = resolveCommandInteractionContext(command, { machineReadable });
  const reads = new ReviewCommandReads(createGitExec(policy.subprocess));
  command.reviewReads = reads;
  const binding = reads.forCheckout(checkout);
  return { store: binding.live, exec: binding.exec };
}
