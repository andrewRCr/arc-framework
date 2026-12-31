/** public schemas of the project's order */
import type { KernelRegistry } from "../kernel/index.js";
import { ConfirmResultSchema } from "./confirm.js";
import { DirectionHistoryResultSchema } from "./history-schema.js";
import { NameCheckResultSchema } from "./name-check.js";
import { DirectionResultSchema } from "./result.js";
import { DirectionSchema } from "./schema.js";
import { TidyResultSchema } from "./tidy.js";

/** register the order as the project view's result holds it, and the results of the commands that print it, check a name,
 * print its history, confirm it and tidy it
 * @param registry - caller-owned schema registry
 * @returns the same registry
 */
export function registerDirectionSchemas(registry: KernelRegistry): KernelRegistry {
  registry.register(DirectionSchema, { id: "direction", version: 1, migrationPosture: "strict-current" });
  registry.register(DirectionResultSchema, { id: "direction-result", version: 1, migrationPosture: "strict-current" });
  registry.register(NameCheckResultSchema, { id: "direction-check-result", version: 1, migrationPosture: "strict-current" });
  registry.register(DirectionHistoryResultSchema, { id: "direction-history-result", version: 1, migrationPosture: "strict-current" });
  registry.register(ConfirmResultSchema, { id: "direction-confirm-result", version: 1, migrationPosture: "strict-current" });
  registry.register(TidyResultSchema, { id: "direction-tidy-result", version: 1, migrationPosture: "strict-current" });
  return registry;
}
