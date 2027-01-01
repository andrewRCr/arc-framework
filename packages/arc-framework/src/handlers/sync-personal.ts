/** ask for the personal answer supported by the completed sync pull */

import { createStoreCommandPorts } from "../commands/store-ports.js";
import { declarePromptSite } from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { prompt, type PromptRenderer } from "../lib/command-input/prompter.js";
import { runStorePersonal } from "../lib/store/personal-command.js";
import { personalRecords, type UnansweredPersonalHold } from "../lib/store/personal-report.js";
import type { PersonalVisibilityRequest } from "../lib/store/personal-visibility.js";
import type { SyncOutput } from "../lib/sync-output.js";

/** the personal publication choice for a sync that compared its publisher */
export const syncPersonalPromptSite = declarePromptSite("prompt.sync.personal", "select",
  { file: "handlers/sync-personal.ts", symbol: "syncPersonalPromptSite" }, {
    acquisition: "safe-default", schemaOwnership: "none", defaultSource: "not-now", cancellation: "safe-default",
    automation: { noInput: "use-default", flags: [], acceptedSyntax: ["arc store personal publish --to <address>", "arc store personal keep --to <address>"] },
    mutationBoundary: "the clone's personal publication answer", subprocess: "none",
  });

/** terminal and HTTPS ports for sync's personal question */
export interface SyncPersonalPorts {
  renderer?: PromptRenderer;
  personalVisibilityRequest?: PersonalVisibilityRequest;
}

/** ask for and save the selected answer at the compared address */
export async function offerPersonalPublication(held: UnansweredPersonalHold, input: { cwd: string; context: InteractionContext; output: SyncOutput },
  visibility: (address: string) => Promise<string>, ports: SyncPersonalPorts): Promise<void> {
  const { cwd, context, output } = input;
  const answer = await prompt(syncPersonalPromptSite, context, {
    message: `Publish your records to ${held.address}? This sends ${personalRecords}. ${await visibility(held.address)}`,
    options: [
      { label: "Publish", value: "publish" },
      { label: "Keep in this clone", value: "keep" },
      { label: "Not now", value: "not-now" },
    ] as const,
    initialValue: "not-now",
    runtimeDefault: "not-now",
  }, ports.renderer);
  if (answer.kind !== "answered" || (answer.value !== "publish" && answer.value !== "keep")) return;
  try {
    const result = await runStorePersonal(createStoreCommandPorts(cwd), { choice: answer.value, to: held.address }, held.identity);
    if (result.status === "refused") {
      const refusal = result.refusal.code === "store" ? result.refusal.refusal : result.refusal;
      output.log.warn(`${refusal.condition} ${refusal.remedy.text}`);
    }
  } catch (error) {
    // the records stay held, and the push and the branch still go on and report for themselves
    output.log.warn(`The answer was not saved: ${error instanceof Error ? error.message : String(error)}`);
  }
}
