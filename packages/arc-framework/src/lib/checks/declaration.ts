/** typed project declarations for executable checks */
import { z } from "zod";
import type { KernelRegistry } from "../kernel/index.js";
import { EnvironmentInputsSchema } from "./environment-declaration.js";

const ArgumentListSchema = z.array(z.string()).min(1);
const SharedFields = {
  command: z.union([ArgumentListSchema, z.string()]),
  inputs: z.array(z.string()).default(["**"]),
  runtime_inputs: z.array(ArgumentListSchema).default([]),
  root: z.string().default("."),
  shards: z.strictObject({ count: z.int().positive(), argument: z.string(), routed: z.boolean().default(false) }).optional(),
  no_evidence_exit: z.int().min(1).max(255).optional(),
  runner: z.boolean().default(false),
  environment_inputs: EnvironmentInputsSchema.default({}),
};
/** whether a check, as one side declares it, can judge a combined result that only a private index holds */
export function canSettleOverlap(check: { reads_index: boolean; gate?: string; mode: string; fixes: boolean; ci_only: boolean;
  environment_inputs: object }): boolean {
  return check.reads_index && check.gate !== undefined && check.mode === "project" && !check.fixes && !check.ci_only
    && Object.keys(check.environment_inputs).length === 0;
}
const OrdinaryCheckSchema = z.strictObject({
  ...SharedFields,
  shell: z.boolean().default(false),
  gate: z.enum(["commit", "push", "merge"]).optional(),
  mode: z.enum(["files", "project"]).optional().default("project")
    .describe("files receives selected tracked paths; project runs once over its declared inputs."),
  pass_paths: z.boolean().default(true),
  select_deletions: z.boolean().default(false)
    .describe("A files check that passes paths is still selected by a change that only deletes its inputs, and then runs once with no paths."),
  widen: z.boolean().default(true),
  fixes: z.boolean().default(false),
  ci_only: z.boolean().default(false),
  increment: z.boolean().default(false)
    .describe("An increment request also runs this check, which has no gate, as feedback."),
  cache: z.boolean().default(true),
  reads_index: z.boolean().default(false),
  settles_overlap: z.array(z.string().min(1)).min(1).optional()
    .describe("Files this check vouches for when a branch and its base both change them: a merge goes ahead once Git combines both sides cleanly and the check passes on the result. The base branch's declaration decides."),
}).refine(check => !check.runner || !(check.fixes || check.reads_index), {
  path: ["runner"],
  message: "runner cannot relocate owning-checkout fixer or index-certifying execution; remove runner: true and retry the check request.",
}).refine(check => check.settles_overlap === undefined || canSettleOverlap(check), {
  path: ["settles_overlap"],
  message: "Only a gated project check that reads the index can settle an overlap, and it can neither fix files, be ci_only nor declare environment_inputs: it runs on a combined result that no checkout holds.",
});
const SelectionFields = {
  ...SharedFields,
  runner: z.literal(false, { error: "runner requires owning-checkout execution for selection; remove runner: true and retry the check request." }).default(false),
  mode: z.literal("selection").describe("selection receives editable projected Markdown paths as feedback with cache and widen false. Increment and segment use changed paths; named runs use the whole selection unless --paths or --changed, --staged, or --range narrows it."),
  gate: z.never({ error: "selection cannot declare gate: no gate reads projected state." }).optional(),
  settles_overlap: z.never({ error: "selection cannot declare settles_overlap: projected files are never indexed." }).optional(),
  cache: z.literal(false, { error: "selection cannot enable cache: nothing keys its content." }).default(false),
  widen: z.literal(false, { error: "selection cannot enable widen: Git changes do not describe state changes." }).default(false),
  pass_paths: z.literal(true, { error: "selection requires pass_paths: only files checks can withhold paths." }).default(true),
};
const SelectionInputSchema = z.strictObject({
  ...SelectionFields,
  shell: z.never({ error: "selection cannot declare shell: shell commands cannot receive path batches." }).optional(),
  ci_only: z.never({ error: "selection cannot declare ci_only: a CI clone projects nothing." }).optional(),
  reads_index: z.never({ error: "selection cannot declare reads_index: projected files are never indexed." }).optional(),
  fixes: z.never({ error: "selection cannot declare fixes: fixer rewrites are detected only through Git." }).optional(),
  select_deletions: z.never({ error: "selection cannot declare select_deletions: projected paths carry no Git deletions." }).optional(),
  increment: z.never({ error: "selection cannot declare increment: an increment already runs every selection check." }).optional(),
});
// validate authored presence before supplying the common execution fields
const SelectionCheckSchema = z.codec(SelectionInputSchema, z.strictObject({
  ...SelectionFields,
  shell: z.literal(false).default(false), ci_only: z.literal(false).default(false),
  reads_index: z.literal(false).default(false), fixes: z.literal(false).default(false),
  select_deletions: z.literal(false).default(false), increment: z.literal(false).default(false),
}), {
  decode: check => ({ ...check, shell: false as const, ci_only: false as const,
    reads_index: false as const, fixes: false as const, select_deletions: false as const, increment: false as const }),
  encode: check => SelectionInputSchema.parse({ ...check, shell: undefined, ci_only: undefined, reads_index: undefined,
    fixes: undefined, select_deletions: undefined, increment: undefined }),
});
/** refuse the fields only a check with no gate may declare */
function refineGatelessFields(check: { gate?: string; increment: boolean; no_evidence_exit?: number }, context: z.RefinementCtx): void {
  if (check.gate === undefined) return;
  if (check.increment) {
    context.addIssue({ code: "custom", path: ["increment"],
      message: "Only a check with no gate can join an increment as feedback; a gated check already runs at its deadline." });
  }
  if (check.no_evidence_exit !== undefined) {
    context.addIssue({ code: "custom", path: ["no_evidence_exit"],
      message: "A no-evidence exit status requires a check with no gate, since CI plays back gated checks and fails every non-zero status." });
  }
}
const CheckSchema = z.discriminatedUnion("mode", [OrdinaryCheckSchema, SelectionCheckSchema]).superRefine((check, context) => {
  if (check.shell && check.mode === "files") {
    context.addIssue({ code: "custom", path: ["mode"], message: "Shell checks require project mode." });
  }
  if (!check.pass_paths && check.mode !== "files") {
    context.addIssue({ code: "custom", path: ["pass_paths"],
      message: "Only a files check can withhold its paths; a project check never receives any." });
  }
  if (check.select_deletions && (check.mode !== "files" || !check.pass_paths)) {
    context.addIssue({ code: "custom", path: ["select_deletions"],
      message: "Only a files check that passes its paths can select deletions; any other check is already selected by them." });
  }
  if (check.shell && typeof check.command !== "string") {
    context.addIssue({ code: "custom", path: ["command"], message: "A shell command must be one string." });
  }
  if (!check.shell && typeof check.command === "string") {
    context.addIssue({ code: "custom", path: ["command"], message: "A string command requires shell: true." });
  }
  if (check.shards !== undefined && !check.shards.argument.includes("{index}")) {
    context.addIssue({ code: "custom", path: ["shards", "argument"], message: "A shard argument must contain {index}." });
  }
  refineGatelessFields(check, context);
});

export const CheckDeclarationSchema = z.strictObject({
  checks: z.record(z.string().regex(/^[a-z][a-z0-9_.:-]*$/u), CheckSchema),
  global_inputs: z.array(z.string()).default([]),
  global_runtime_inputs: z.array(ArgumentListSchema).default([]),
  commit_fixes: z.enum(["restage", "fail"]).default("restage"),
  $schema: z.string().optional(),
});
export type CheckDeclaration = z.infer<typeof CheckDeclarationSchema>;

/**
 * register the declaration's shared runtime and editor-document schema
 * @param registry - registry receiving the project-authored contract
 * @returns the registry with the declaration registered
 */
export function registerCheckDeclarationSchemas(registry: KernelRegistry): KernelRegistry {
  registry.register(CheckDeclarationSchema, {
    id: "check-declaration", version: 1, migrationPosture: "strict-current", authored: "editor-document",
  });
  return registry;
}
