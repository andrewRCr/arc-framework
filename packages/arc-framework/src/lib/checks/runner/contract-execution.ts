/** captured bindings and fixed child invocations shared by runner operations */
import { z } from "zod";
import type { CapturedBinding } from "../environment-inputs.js";
import type { CheckContentContext } from "../environment-policy.js";
import { environmentRecord } from "../environment-record.js";
import { EnvironmentInputsSchema } from "../environment-declaration.js";
import { CanonicalDigestSchema } from "../../kernel/schema/vocabulary.js";
import { isWellFormedUnicode } from "../../kernel/canonical/unicode.js";
import { GitObjectIdSchema, SourceRelativePathSchema } from "./contract-source.js";

/** conversation-local opaque identifier, preserved without normalization */
export const OpaqueIdSchema = z.string().min(1);
/** literal child argv without shell expansion or NUL characters */
export const NativeArgvSchema = z.tuple([z.string().min(1).refine(value => !value.includes("\0"))])
  .rest(z.string().refine(value => !value.includes("\0")));
/** captured-root-relative child working directory */
export const InvocationCwdSchema = z.union([z.literal("."), SourceRelativePathSchema]);

/** caller-side handle to a run-owned readable source or input artifact */
export const ArtifactPathSchema = z.string().min(1).refine(value => isWellFormedUnicode(value) && !value.includes("\0"));

const ValueBindingSchema = z.discriminatedUnion("state", [
  z.strictObject({ kind: z.literal("value"), state: z.literal("unset") }),
  z.strictObject({ kind: z.literal("value"), state: z.literal("set"), value: z.string() }),
]);
const FileBindingSchema = z.discriminatedUnion("state", [
  z.strictObject({ kind: z.literal("file"), state: z.enum(["unset", "empty"]) }),
  z.strictObject({ kind: z.literal("file"), state: z.literal("file"), path: ArtifactPathSchema,
    digest: CanonicalDigestSchema, bytes: z.int().nonnegative() }),
]);

/** one captured caller binding, independent of worker ambient values */
export const CapturedBindingSchema: z.ZodType<CapturedBinding> = z.union([ValueBindingSchema, FileBindingSchema]);

/** exact captured bindings keyed by portable environment names */
export const CapturedEnvironmentSchema = environmentRecord(z.record(z.string(), CapturedBindingSchema))
  .superRefine((bindings, context) => {
    const declarations = Object.fromEntries(Object.entries(bindings).map(([name, binding]) => [name, binding.kind]));
    const parsed = EnvironmentInputsSchema.safeParse(declarations);
    if (!parsed.success) for (const issue of parsed.error.issues) {
      context.addIssue({ code: "custom", path: issue.path, message: issue.message });
    }
  });

/** explicit file-check environment channels, independent of source object availability */
export const CommandContentSchema: z.ZodType<CheckContentContext> = z.strictObject({
  tree: GitObjectIdSchema, base: GitObjectIdSchema.optional(), merged: z.array(GitObjectIdSchema).optional(),
});
const invocationFields = { id: OpaqueIdSchema, cwd: InvocationCwdSchema, commandContent: CommandContentSchema.optional() };
/** one fixed native command invocation */
export const InvocationSchema = z.discriminatedUnion("shell", [
  z.strictObject({ ...invocationFields, shell: z.literal(false), argv: NativeArgvSchema }),
  z.strictObject({ ...invocationFields, shell: z.literal(true), argv: z.tuple([z.string().refine(value => !value.includes("\0"))]) }),
]);
/** one execution-environment fingerprint probe */
export const ProbeSchema = z.strictObject({ id: OpaqueIdSchema, argv: NativeArgvSchema, cwd: InvocationCwdSchema });

/** fixed command and its explicit engine-owned environment policy */
export type Invocation = z.infer<typeof InvocationSchema>;
/** fixed execution-runtime fingerprint probe */
export type Probe = z.infer<typeof ProbeSchema>;
/** captured caller inputs with native presence semantics */
export type CapturedEnvironment = z.infer<typeof CapturedEnvironmentSchema>;
