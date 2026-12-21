/** Adapter for compiling a session initialization agenda from invocation intent. */

import * as p from "../../lib/terminal.js";
import { compileSessionInitAgenda } from "./compile.js";
import { createAgendaReadPort } from "./compile-input.js";
import { composeSessionInitStatus } from "../../handlers/status.js";
import { createSessionStatusContext, readUserInboxFromStore } from "../../handlers/status/session-context.js";
import { finishStoreRead, unwrittenPullWarnings } from "../../handlers/status/read-session.js";
import { writeWarningLines } from "../../handlers/status/refusal.js";
import { requireArcProjectRoot } from "../../handlers/shared.js";
import { createGitExec, createRawGitExec } from "../../lib/io-context.js";
import type { RawGitExec } from "../../lib/git/exec.js";
import type { InteractionContext } from "../../lib/command-input/interaction-context.js";
import type { AgendaCliOptions } from "./input.js";
import { parseAgendaInput, type AgendaRefusal } from "./parse.js";
import type { AgendaStep } from "./schema.js";

export type { AgendaCliOptions } from "./input.js";

/** Compile the requested ceremony with the invocation's subprocess policy. */
export async function handleAgenda(
  ceremony: string,
  seed: string | undefined,
  options: AgendaCliOptions,
  interaction?: InteractionContext,
): Promise<void> {
  const parsed = parseAgendaInput({ ceremony, seed, ...options });
  if (!parsed.ok) {
    renderRefusal(parsed.refusal, options.json === true);
    return;
  }
  const cwd = requireArcProjectRoot();
  if (!cwd) return;
  const exec = createGitExec(interaction?.subprocess);
  const transitionExec = createRawGitExec(cwd);
  const localOnlyTransitionExec: RawGitExec = (args, settings) => transitionExec(args, {
    ...settings, objectAccess: "local-only",
  });
  const context = await createSessionStatusContext(cwd, exec, transitionExec, localOnlyTransitionExec, interaction, { readSession: true });
  const outcome = await finishStoreRead(context, async () => {
    const { result } = await composeSessionInitStatus(context);
    const store = context.store;
    const entry = { ...context, readUserInbox: store === undefined ? context.readUserInbox
      : (identity: string) => readUserInboxFromStore(store, identity) };
    return compileSessionInitAgenda({ envelope: result, signals: parsed.signals, answers: parsed.answers,
      read: createAgendaReadPort(cwd, exec), entry });
  });
  if ("moved" in outcome) {
    const { condition, remedy } = outcome.moved;
    writeWarningLines(outcome.warnings);
    renderRefusal({ code: "store-moved", flags: [], row: null, remedy: `${condition} ${remedy.text}` }, options.json === true);
    return;
  }
  const compiled = outcome.result;
  if (!compiled.ok) { renderRefusal(compiled.refusal, options.json === true); return; }
  // the next agenda's pull does not raise these again
  if (!showsStoreSync(compiled.agenda.steps)) writeWarningLines(unwrittenPullWarnings(context));
  if (options.json) { process.stdout.write(`${JSON.stringify(compiled.agenda)}\n`); return; }
  p.intro("arc agenda");
  p.note(JSON.stringify(compiled.agenda, null, 2), "Session Init");
  p.outro("Done.");
}

// a session shows no orientation from an agenda that runs a command or asks a question first
function showsStoreSync(steps: readonly AgendaStep[]): boolean {
  return steps.some(step => step.type === "note" && step.surface === "store-sync")
    && !steps.some(step => step.type === "exec" || (step.type === "offer" && step.ask === "now"));
}

function renderRefusal(refusal: AgendaRefusal, json: boolean): void {
  if (json) process.stdout.write(`${JSON.stringify(refusal)}\n`);
  else process.stderr.write(`${refusal.code}: ${refusal.remedy}\n`);
  process.exitCode = 1;
}
