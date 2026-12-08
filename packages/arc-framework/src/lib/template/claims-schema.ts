/** Schema for the prompts and ownership claims that govern a template install. */

import { z } from "zod";
import type { KernelRegistry } from "../kernel/index.js";
import { parsePredicate, type Predicate } from "./predicate.js";

const InstallPromptSchema = z.strictObject({
  id: z.string(),
  type: z.enum(["text", "select", "multiselect", "confirm"]),
  message: z.string(),
  default: z.union([z.string(), z.boolean(), z.array(z.string())]).optional(),
  options: z.array(z.string()).optional(),
  token: z.string().optional(),
  config_key: z.string().optional(),
}).refine(({ type, options }) => (type !== "select" && type !== "multiselect") || options !== undefined, {
  path: ["options"],
  message: "Select and multiselect prompts require an options array.",
});

const InstallPromptsSchema = z.array(InstallPromptSchema).superRefine((prompts, context) => {
  const seenIds = new Set<string>();
  for (const [index, { id }] of prompts.entries()) {
    if (seenIds.has(id)) {
      context.addIssue({ code: "custom", path: [index, "id"], message: `Duplicate prompt id "${id}".` });
    }
    seenIds.add(id);
  }
});

const ClaimConditionSchema = z.codec(z.string(), z.strictObject({
  key: z.string(),
  operator: z.enum(["==", "!="]),
  value: z.string(),
}), {
  decode: (text, context): Predicate => {
    const result = parsePredicate(text);
    if (result.ok) return result.predicate;
    context.issues.push({ code: "custom", input: text, message: result.error });
    return z.NEVER;
  },
  encode: ({ key, operator, value }) => `${key} ${operator} ${value}`,
});

const InstallClaimSchema = z.strictObject({
  target: z.string().min(1, "Claim target must not be empty.").refine(
    (target) => !target.startsWith("/") && !target.includes("\\")
      && !target.split("/").includes("..") && !target.includes("**"),
    "Claim target must be a relative template path or glob without backslashes, parent segments, or double stars.",
  ),
  class: z.enum(["Framework", "Configurable", "Scaffolded"]),
  condition: ClaimConditionSchema.optional(),
});

/** Install prompts and template ownership claims. */
export const InstallClaimsTableSchema = z.strictObject({
  prompts: InstallPromptsSchema,
  claims: z.array(InstallClaimSchema),
});

/** Parsed install prompts and claims with decoded conditions. */
export type InstallClaimsTable = z.output<typeof InstallClaimsTableSchema>;

/** One template ownership claim and its optional predicate. */
export type InstallClaim = InstallClaimsTable["claims"][number];

/** Ownership classes for installed template paths. */
export type InstallClaimClass = InstallClaim["class"];

/** Register the install-claims contract for discovery and projection. */
export function registerInstallClaimsSchemas(registry: KernelRegistry): KernelRegistry {
  registry.register(InstallClaimsTableSchema, {
    id: "install-claims", version: 1, migrationPosture: "strict-current",
  });
  return registry;
}
