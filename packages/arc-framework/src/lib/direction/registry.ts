/** public schemas of the project's order */
import type { KernelRegistry } from "../kernel/index.js";
import { DirectionResultSchema } from "./result.js";
import { DirectionSchema } from "./schema.js";

/** register the order as the project view's result holds it, and the result of the command that prints it whole
 * @param registry - caller-owned schema registry
 * @returns the same registry
 */
export function registerDirectionSchemas(registry: KernelRegistry): KernelRegistry {
  registry.register(DirectionSchema, { id: "direction", version: 1, migrationPosture: "strict-current" });
  registry.register(DirectionResultSchema, { id: "direction-result", version: 1, migrationPosture: "strict-current" });
  return registry;
}
