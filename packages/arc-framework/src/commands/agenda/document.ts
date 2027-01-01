/** Assemble and assert the shared session agenda envelope. */
import { summarizeLoadSetSize } from "../../lib/load-set/size.js";
import type { AgendaCompileInput } from "./compile-input.js";
import { assertSessionInitAgenda, type AgendaOrientation, type AgendaStep, type SessionInitAgenda } from "./schema.js";

/** preserve residual probes and invocation intent unchanged around compiled steps, with the facts of a run the steps show */
export function createSessionInitAgenda(input: AgendaCompileInput, orientation: AgendaOrientation, steps: AgendaStep[],
  autonomy?: SessionInitAgenda["autonomy"]): SessionInitAgenda {
  const { envelope, signals, answers } = input;
  const reads = steps.filter(step => step.type === "read");
  const agenda: SessionInitAgenda = { schemaVersion: 1, mode: "agenda", ceremony: "session-init", signals, answers, orientation,
    residual: { config: envelope.config, releaseRouting: envelope.releaseRouting, domainRules: envelope.domainRules,
      ...(envelope.inboxState === undefined ? {} : { inboxState: envelope.inboxState }) },
    ...(reads.length === 0 ? {} : { loadSetSize: summarizeLoadSetSize(reads) }),
    ...(autonomy === undefined ? {} : { autonomy }), steps };
  assertSessionInitAgenda(agenda);
  return agenda;
}
