/** CLI adapters and command input for work-unit decomposition and extraction. */

import { z } from "zod";
import { canonicalize } from "../lib/kernel/canonical/canonical-json.js";
import { CanonicalDigestSchema } from "../lib/kernel/schema/vocabulary.js";
import { createUserIOContext } from "../lib/io-context.js";
import { resolveArcRoot } from "../lib/paths.js";
import {
  DECOMPOSE_MODE_KEYS,
  decomposeOptionSelected,
  isDecomposeMachineReadableInvocation,
} from "../lib/work-unit/decompose-command-routing.js";
import { SlugSchema } from "../lib/kernel/index.js";
import { type InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { refuse } from "./lifecycle-shared.js";
import type { Remedy } from "../lib/store/refusal.js";
import { createStore } from "../lib/store/create.js";
import { createDefaultStorePorts } from "../lib/store/default-ports.js";
import type { Store } from "../lib/store/contract.js";
import type { LocusPorts } from "../lib/work-unit/locus-ports.js";

export {
  DECOMPOSE_MACHINE_READABLE_KEYS,
  DECOMPOSE_MODE_KEYS,
  isDecomposeMachineReadableInvocation,
} from "../lib/work-unit/decompose-command-routing.js";

/** Decomposition modes consumed by schema exclusivity and machine-readable routing. */
export const DecomposeCommandInputSchema = z.object({
  origin: SlugSchema,
  preflight: z.literal(true).optional(),
  execute: z.string().trim().min(1).optional(),
  extract: z.string().trim().min(1).optional(),
  finish: z.literal(true).optional(),
  revise: z.union([z.literal(true), z.string().trim().min(1)]).optional(),
  discard: z.literal(true).optional(),
  apply: CanonicalDigestSchema.optional(),
}).strict().superRefine((value, refinement) => {
  const modes = DECOMPOSE_MODE_KEYS.filter((key) => decomposeOptionSelected(value, key)).length;
  if (modes !== 1) {
    refinement.addIssue({
      code: "custom",
      message: "Exactly one of --preflight, --execute, --extract, --finish, --revise, or --discard is required.",
    });
  }
  if (value.apply !== undefined && value.finish === undefined && typeof value.revise !== "string" && value.discard !== true) {
    refinement.addIssue({
      code: "custom",
      path: ["apply"],
      message: "--apply is valid only with --finish, --revise <cut-map>, or --discard.",
    });
  }
});
/** Validated decomposition invocation, including optional-value Commander forms. */
export type DecomposeCommandInput = z.infer<typeof DecomposeCommandInputSchema>;

/** Options for `arc decompose`. */
export interface DecomposeOptions {
  /** Emit one exact machine-derived starter map without mutation. */
  preflight?: true;
  /** Stage one exact repository result from a canonical completed cut map. */
  execute?: string;
  /** Stage one additive result while preserving the source origin. */
  extract?: string;
  /** Preview finishing a stored cut. */
  finish?: true;
  /** Emit fresh revision authoring or preview a completed revision map. */
  revise?: string | true;
  /** Preview discarding a stored cut. */
  discard?: true;
  /** Apply the exact finish, revision, or discard preview authority. */
  apply?: string;
}

/** Refusal returned by the decomposition command adapter. */
export type DecomposeDispatchRefusal = {
  status: "refused";
  reason: string;
  class: "recoverable" | "terminal";
  locus?: string | undefined;
  remedy: Remedy;
};

function emitDecomposeOutcome(result: { status: "ok"; result: unknown } | DecomposeDispatchRefusal): void {
  const payload: unknown = result.status === "refused" ? result : typeof result.result === "string" ? JSON.parse(result.result) : result.result;
  process.stdout.write(`${canonicalize(payload)}\n`);
  if (result.status === "refused") {
    process.stderr.write(`${result.reason}\n${result.remedy.text}\n`);
    process.exitCode = 1;
  }
}

/**
 * Dispatch one validated decomposition command mode.
 *
 * @param origin - Planning source slug to authenticate and inspect.
 * @param opts - Closed command mode and its exact cut-map operands.
 * @param context - Optional interaction context supplying subprocess execution.
 * @returns A promise that resolves after emitting one canonical result or refusal.
 */
export async function handleDecompose(
  origin: string | undefined,
  opts: DecomposeOptions,
  context?: InteractionContext,
  overrides: { store?: Store; locusPorts?: LocusPorts } = {},
): Promise<void> {
  const parsed = DecomposeCommandInputSchema.safeParse({ origin: origin?.trim(), ...opts });
  if (!parsed.success) {
    const diagnostic = z.prettifyError(parsed.error);
    if (isDecomposeMachineReadableInvocation(opts)) {
      process.stderr.write(`${diagnostic}\n`);
      process.exitCode = 1;
    } else {
      refuse(diagnostic);
    }
    return;
  }
  const cwd = resolveArcRoot();
  if (cwd === null) {
    process.stderr.write("Not inside an ARC project (no .arc/ directory found walking up from cwd).\n");
    process.exitCode = 1;
    return;
  }
  const io = createUserIOContext(context?.subprocess);
  const store = overrides.store ?? createStore(createDefaultStorePorts({ checkoutRoot: cwd, exec: io.exec }));
  const { runStoreDecomposeCommand } = await import("./decompose-store.js");
  emitDecomposeOutcome(await runStoreDecomposeCommand(parsed.data, { cwd, io, store, locusPorts: overrides.locusPorts }));
}

/** Command-owned decomposition input. */
export const decomposeCommandInputRegistration = {
    commandPath: "decompose",
    schema: DecomposeCommandInputSchema,
    schemaFields: {
      "operand.origin": "origin",
      "option.preflight": "preflight",
      "option.execute": "execute",
      "option.extract": "extract",
      "option.finish": "finish",
      "option.revise": "revise",
      "option.discard": "discard",
      "option.apply": "apply",
    },
  } as const satisfies CommandInputRegistration;
