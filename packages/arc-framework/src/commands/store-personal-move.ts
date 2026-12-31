/** terminal confirmation of a copy of published state */

import { declarePromptSite } from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { prompt } from "../lib/command-input/prompter.js";
import { personalVisibility } from "../lib/store/personal-visibility.js";
import type { PersonalMoveQuestion } from "../lib/store/personal-move.js";
import { everyPersonalRecord } from "../lib/store/personal-report.js";
import type { StoreCommandDependencies } from "./store-output.js";

/** permission to copy published state during migration */
export const migratePersonalPromptSite = declarePromptSite("prompt.store.migrate-personal", "confirm",
  { file: "commands/store-personal-move.ts", symbol: "migratePersonalPromptSite" }, {
    acquisition: "protected-confirmation", schemaOwnership: "owned", schemaField: "personal", cancellation: "stop",
    automation: { noInput: "require-authority", flags: ["--personal"], acceptedSyntax: ["--personal publish"] },
    mutationBoundary: "copying published state during a move", subprocess: "none",
  });

/** permission to copy published state when changing the backing remote */
export const backingPersonalPromptSite = declarePromptSite("prompt.store.backing-personal", "confirm",
  { file: "commands/store-personal-move.ts", symbol: "backingPersonalPromptSite" }, {
    acquisition: "protected-confirmation", schemaOwnership: "owned", schemaField: "personal", cancellation: "stop",
    automation: { noInput: "require-authority", flags: ["--personal"], acceptedSyntax: ["--personal publish"] },
    mutationBoundary: "copying published state to a new backing remote", subprocess: "none",
  });

/** provide one command's interactive copy question where the terminal permits it */
export function personalMoveQuestion(site: typeof migratePersonalPromptSite, context: InteractionContext,
  io: StoreCommandDependencies): PersonalMoveQuestion | undefined {
  if (context.interaction !== "allowed") return undefined;
  const visibility = personalVisibility(io.personalVisibilityRequest);
  return async address => {
    const answer = await prompt(site, context, { initialValue: false,
      message: `Copy published state to ${address}? Everything this clone last saw at the old home for everyone, including ${everyPersonalRecord} with earlier versions and deleted entries, goes there. So does state that arrives at the old home during the move or before another clone follows it. ${await visibility(address)}`,
    }, io.promptRenderer);
    return answer.kind === "answered" && answer.value;
  };
}
