/** Runtime schemas and descriptor catalog for authorable ARC configuration. */

import { z } from "zod";

/** How a quoted empty string participates in a field's authoring policy. */
export type QuotedEmptyPosture = "default" | "unset" | "invalid";

/** Stable policy family associated with one authorable configuration field. */
export type ArcConfigFieldPolicy =
  | { readonly kind: "enum"; readonly values: readonly string[] }
  | { readonly kind: "boolean-token" }
  | {
    readonly kind: "positive-safe-integer";
    readonly minimum: number;
    readonly maximum?: number;
  }
  | { readonly kind: "unsigned-safe-integer" }
  | { readonly kind: "registry-id-list" }
  | { readonly kind: "text-list" }
  | { readonly kind: "path-list" }
  | {
    readonly kind:
      | "pattern"
      | "branch"
      | "worktree-template"
      | "harness-directories"
      | "shell-command"
      | "repository-url";
  };

/** One catalog entry for a project-level `arc-config.yml` field. */
export interface ArcConfigFieldDescriptor<
  Key extends string = string,
  Schema extends z.ZodType<string> = z.ZodType<string>,
> {
  readonly key: Key;
  readonly schema: Schema;
  readonly defaultValue: string;
  readonly quotedEmpty: QuotedEmptyPosture;
  readonly policy: ArcConfigFieldPolicy;
}

/** Non-empty branch token; lexical Git-ref policy remains at Git-facing adapters. */
export const BranchNameSchema = z.string().min(1);

/** Non-empty worktree template; token and path interpretation remain at its adapter. */
export const WorktreeTemplateSchema = z.string().min(1);

/** Optional shell command source; command interpretation remains at its execution boundary. */
export const ShellCommandSchema = z.string();

/** Optional pattern source; compiling the selected regex belongs to its policy consumer. */
export const PatternSourceSchema = z.string();

/** One normalized top-level harness directory accepted by the worktree adapter. */
export const HarnessDirectorySchema = z.string()
  .min(1)
  .regex(/^(?!(?:\.{1,2}|\.git|\.arc)$)[^/\\]+$/iu);

const HarnessDirectoryListSourceSchema = z.string();
const STRICT_META_REF_PATTERN_DEFAULT = "PRD " + "R[0-9]+|(^|[^._a-zA-Z0-9])[RB][0-9]+\\b|"
  + String.fromCodePoint(0xa7) + " ";

function enumField<const Key extends string, const Values extends readonly [string, ...string[]]>(
  key: Key,
  values: Values,
  defaultValue: Values[number],
) {
  return {
    key,
    schema: z.union([z.enum(values), z.literal("")]),
    defaultValue,
    quotedEmpty: "default",
    policy: { kind: "enum", values },
  } satisfies ArcConfigFieldDescriptor<Key>;
}

function booleanField<const Key extends string>(key: Key, defaultValue: "false" | "true") {
  return {
    key,
    schema: z.union([z.enum(["false", "true"]), z.literal("")]),
    defaultValue,
    quotedEmpty: "default",
    policy: { kind: "boolean-token" },
  } satisfies ArcConfigFieldDescriptor<Key>;
}

type StringFieldPolicyKind = Exclude<
  ArcConfigFieldPolicy["kind"],
  "enum" | "boolean-token" | "positive-safe-integer" | "unsigned-safe-integer" | "registry-id-list" | "text-list"
  | "path-list"
>;

function stringField<const Key extends string, Schema extends z.ZodType<string>>(
  key: Key,
  schema: Schema,
  defaultValue: string,
  quotedEmpty: QuotedEmptyPosture,
  kind: StringFieldPolicyKind,
) {
  return {
    key,
    schema: quotedEmpty === "default" ? z.union([schema, z.literal("")]) : schema,
    defaultValue,
    quotedEmpty,
    policy: { kind },
  } satisfies ArcConfigFieldDescriptor<Key>;
}

const MAX_SAFE_INTEGER_DECIMAL = String(Number.MAX_SAFE_INTEGER);

function decimalDigitRange(minimum: number, maximum: number): string {
  return minimum === maximum ? String(minimum) : `[${minimum}-${maximum}]`;
}

function safeIntegerPattern(minimum: 0 | 1 | 10): RegExp {
  const minimumDigits = minimum === 10 ? 2 : 1;
  const maximumDigits = MAX_SAFE_INTEGER_DECIMAL.length;
  const alternatives = minimum === 0 ? ["0"] : [];
  alternatives.push(`[1-9]\\d{${minimumDigits - 1},${maximumDigits - 2}}`);

  let equalPrefix = "";
  for (let index = 0; index < maximumDigits; index += 1) {
    const digitToken = MAX_SAFE_INTEGER_DECIMAL.charAt(index);
    const maximumDigit = Number(digitToken);
    const minimumDigit = index === 0 ? 1 : 0;
    if (maximumDigit > minimumDigit) {
      const suffixLength = maximumDigits - index - 1;
      const suffix = suffixLength === 0 ? "" : `\\d{${suffixLength}}`;
      alternatives.push(
        `${equalPrefix}${decimalDigitRange(minimumDigit, maximumDigit - 1)}${suffix}`,
      );
    }
    equalPrefix += digitToken;
  }
  alternatives.push(MAX_SAFE_INTEGER_DECIMAL);

  return new RegExp(`^0*(?:${alternatives.join("|")})$`, "u");
}

const POSITIVE_SAFE_INTEGER_PATTERN = safeIntegerPattern(1);
const SAFE_INTEGER_AT_LEAST_TEN_PATTERN = safeIntegerPattern(10);
const UNSIGNED_SAFE_INTEGER_PATTERN = safeIntegerPattern(0);

function positiveSafeIntegerField<const Key extends string>(
  key: Key,
  defaultValue: string,
  minimum: 1 | 10,
  maximum?: number,
) {
  const baseSchema = z.string().regex(
    minimum === 1 ? POSITIVE_SAFE_INTEGER_PATTERN : SAFE_INTEGER_AT_LEAST_TEN_PATTERN,
  );
  return {
    key,
    schema: maximum === undefined
      ? baseSchema
      : baseSchema.refine((value) => Number(value) <= maximum),
    defaultValue,
    quotedEmpty: "invalid",
    policy: { kind: "positive-safe-integer", minimum, ...(maximum === undefined ? {} : { maximum }) },
  } satisfies ArcConfigFieldDescriptor<Key>;
}

function unsignedSafeIntegerField<const Key extends string>(key: Key, defaultValue: string) {
  return {
    key,
    schema: z.string().regex(UNSIGNED_SAFE_INTEGER_PATTERN),
    defaultValue,
    quotedEmpty: "invalid",
    policy: { kind: "unsigned-safe-integer" },
  } satisfies ArcConfigFieldDescriptor<Key>;
}

function registryIdListField<const Key extends string, Schema extends z.ZodType<string>>(
  key: Key,
  schema: Schema,
  defaultValue: string,
  quotedEmpty: QuotedEmptyPosture,
) {
  return {
    key,
    schema,
    defaultValue,
    quotedEmpty,
    policy: { kind: "registry-id-list" },
  } satisfies ArcConfigFieldDescriptor<Key>;
}

// a name may hold spaces and an apostrophe, but no character that a list, a quoted value or an entry's field is written with
const TEXT_LIST_SEGMENT = "\\s*(?:[^\\s,`'\"\\[\\]][^,`\\[\\]]*)?";
/** A list of free text: names in brackets, separated by commas. */
export const TextListSchema = z.string().regex(new RegExp(`^\\[${TEXT_LIST_SEGMENT}(?:,${TEXT_LIST_SEGMENT})*\\]$`, "u"));

/** How to write a list of free text, for the message that refuses one. */
export const TEXT_LIST_FORM = "names in brackets with a comma between them and no quotes or backticks around them, such as [Tests and CI, Review], or [] for none";

/**
 * Read the names a free-text list holds.
 *
 * @param value - A value that `TextListSchema` accepts
 * @returns Each name once, without the space around it, in the order written
 */
export function textListNames(value: string): string[] {
  return [...new Set(value.slice(1, -1).split(",").map(name => name.trim()).filter(name => name !== ""))];
}

function textListField<const Key extends string>(key: Key) {
  return {
    key,
    schema: TextListSchema,
    defaultValue: "[]",
    quotedEmpty: "invalid",
    policy: { kind: "text-list" },
  } satisfies ArcConfigFieldDescriptor<Key>;
}

// an entry that opens with a quote or a backtick would name no path, and a note after the list would run into its last one
const PATH_LIST_SEGMENT = "\\s*(?:[^\\s,`'\"][^,]*)?";
const PathListSchema = z.string().regex(
  new RegExp(`^\\[(?!.*\\]\\s+#)${PATH_LIST_SEGMENT}(?:,${PATH_LIST_SEGMENT})*\\]$`, "u"),
);

/** how to write a list of paths, for the message that refuses one */
export const PATH_LIST_FORM = "paths in brackets with a comma between them and no quotes or backticks around any one, "
  + "such as [.github/*, docs/adr/*], or [] for none";

/**
 * read the path patterns a list names.
 *
 * repeats stay, so a digest over the result changes with any change to the list but its spacing and quotes.
 *
 * @param value - the setting as `parseArcConfig` gives it
 * @returns each pattern in the order written, or undefined where the value is not a list in brackets
 */
export function pathListPatterns(value: string): string[] | undefined {
  if (!PathListSchema.safeParse(value).success) return undefined;
  return value.slice(1, -1).split(",").map(pattern => pattern.trim()).filter(pattern => pattern !== "");
}

function pathListField<const Key extends string>(key: Key) {
  return {
    key,
    // the empty string stands for a list nobody named, since `[]` names one that holds no paths
    schema: z.union([PathListSchema, z.literal("")]),
    defaultValue: "",
    quotedEmpty: "unset",
    policy: { kind: "path-list" },
  } satisfies ArcConfigFieldDescriptor<Key>;
}

const STANDARD_SOURCE_ID_SOURCE = "(?:coderabbit-pr|codex-pr|delegated-agent)";
const STANDARD_SOURCE_SEGMENT = `\\s*(?:${STANDARD_SOURCE_ID_SOURCE})?\\s*`;
const StandardSourceListSchema = z.string().regex(new RegExp(
  `^\\[${STANDARD_SOURCE_SEGMENT}(?:,${STANDARD_SOURCE_SEGMENT})*\\]$`,
  "u",
));

/** Complete field catalog; later consumers derive keys, defaults, and schemas from this tuple. */
export const ARC_CONFIG_FIELDS = [
  stringField("branch.base", BranchNameSchema, "main", "default", "branch"),
  enumField("branch.protection", ["partial", "full"], "partial"),
  stringField(
    "worktree.location_template",
    WorktreeTemplateSchema,
    "../{repo}.{name}",
    "invalid",
    "worktree-template",
  ),
  stringField("worktree.post_create", ShellCommandSchema, "", "unset", "shell-command"),
  stringField(
    "worktree.harness_dirs",
    HarnessDirectoryListSourceSchema,
    ".claude,.codex,.gemini,.opencode",
    "unset",
    "harness-directories",
  ),
  // Catalog validation is lossless so its output agrees with the string-record intersection; pointer I/O trims.
  stringField(
    "storage.backing_repository",
    z.union([z.literal(""), z.string().regex(/\S/u)]),
    "",
    "unset",
    "repository-url",
  ),
  enumField("commit.format", ["conventional", "custom", "any"], "conventional"),
  enumField(
    "commit.context_footer",
    ["required", "recommended", "custom", "disabled"],
    "required",
  ),
  stringField("commit.custom_pattern", PatternSourceSchema, "", "unset", "pattern"),
  stringField("commit.context_pattern", PatternSourceSchema, "", "unset", "pattern"),
  enumField("merge.strategy", ["merge", "rebase", "squash"], "merge"),
  enumField("merge.lock", ["draft", "none"], "none"),
  booleanField("merge.given_ahead", "false"),
  pathListField("merge.given_ahead_excluded_paths"),
  positiveSafeIntegerField("merge.given_ahead_max_lines", "400", 1),
  enumField("hooks.pre_commit", ["enabled", "disabled"], "enabled"),
  enumField("hooks.commit_msg", ["enabled", "disabled"], "enabled"),
  enumField("hooks.pre_push", ["enabled", "disabled"], "enabled"),
  stringField(
    "hooks.skip_extensions",
    PatternSourceSchema,
    "md|yml|yaml|json|toml|txt|csv|lock|conf|cfg|ini|env|license|makefile",
    "unset",
    "pattern",
  ),
  stringField(
    "hooks.test_patterns",
    PatternSourceSchema,
    "__tests__/|\\.test\\.|\\.spec\\.|/test/|/tests/",
    "unset",
    "pattern",
  ),
  stringField(
    "hooks.strict_meta_ref_patterns",
    PatternSourceSchema,
    STRICT_META_REF_PATTERN_DEFAULT,
    "unset",
    "pattern",
  ),
  stringField(
    "hooks.meta_ref_patterns",
    PatternSourceSchema,
    "[Tt]ask [0-9]+\\.[0-9]+|[Pp]hase [0-9]+|\\.arc/|"
      + "(^|[^-._a-zA-Z0-9])(tasks|plan|prd|status|notes|atomic)-[a-z][a-z0-9-]+\\.md",
    "unset",
    "pattern",
  ),
  positiveSafeIntegerField("hooks.subject_max_length", "72", 10),
  positiveSafeIntegerField("hooks.body_max_lines", "100", 1),
  positiveSafeIntegerField("hooks.body_max_line_length", "100", 1),
  enumField(
    "platform.type",
    ["github", "gitlab", "bitbucket", "azure-devops"],
    "github",
  ),
  registryIdListField("review.standard_sources", StandardSourceListSchema, "[delegated-agent]", "invalid"),
  positiveSafeIntegerField("review.standard_max_passes", "2", 1),
  positiveSafeIntegerField("review.hosted_await_timeout_seconds", "120", 1, 30 * 60),
  positiveSafeIntegerField("review.hosted_await_initial_poll_interval_seconds", "15", 1, 60),
  positiveSafeIntegerField("review.hosted_await_attention_after_minutes", "15", 1),
  positiveSafeIntegerField("review.checks_await_timeout_seconds", "300", 1, 30 * 60),
  positiveSafeIntegerField("review.checks_await_initial_poll_interval_seconds", "5", 1, 60),
  unsignedSafeIntegerField("changeset.advisory_threshold_lines", "0"),
  unsignedSafeIntegerField("changeset.advisory_threshold_files", "0"),
  enumField("pm.mode", ["none", "arc-in-git", "external"], "none"),
  booleanField("team.mode", "false"),
  enumField("session.remote_sync", ["enabled", "disabled"], "enabled"),
  enumField("session.init_pull.worktree", ["manual", "prompt"], "prompt"),
  enumField("session.init_pull.base", ["manual", "prompt", "always"], "prompt"),
  booleanField("sync.auto_pull", "false"),
  enumField("archive.cadence", ["with-integration", "manual"], "with-integration"),
  enumField("storage.track_design_docs", ["none", "specs"], "none"),
  enumField("layout.active", ["nested", "flat"], "nested"),
  positiveSafeIntegerField("inbox.remind_after_days", "1", 1),
  positiveSafeIntegerField("inbox.review_after_days", "90", 1),
  textListField("inbox.areas"),
  positiveSafeIntegerField("inbound.retriage_after_entries", "10", 1),
  positiveSafeIntegerField("inbound.retriage_after_days", "30", 1),
  positiveSafeIntegerField("pause.review_after_days", "14", 1),
  positiveSafeIntegerField("integration.stale_after_days", "2", 1),
] as const satisfies readonly ArcConfigFieldDescriptor[];

/** One field from the authoritative project-configuration catalog. */
export type ArcConfigField = (typeof ARC_CONFIG_FIELDS)[number];

/** Every active project-level configuration key. */
export type ArcConfigKey = ArcConfigField["key"];

/** Enum-domain value registered for one enum-backed configuration key. */
export type ArcConfigEnumValue<Key extends ArcConfigKey> = Extract<
  Extract<ArcConfigField, { key: Key }>["policy"],
  { kind: "enum" }
>["values"][number];

/**
 * Resolve one catalog descriptor while preserving its key-specific type.
 *
 * @param key - Registered project-configuration key
 * @returns The descriptor registered for that key
 */
export function getArcConfigField<Key extends ArcConfigKey>(
  key: Key,
): Extract<ArcConfigField, { key: Key }> {
  const field = ARC_CONFIG_FIELDS.find((candidate) => candidate.key === key);
  if (field === undefined) {
    throw new Error(`Unknown ARC config field: ${key}`);
  }
  return field as Extract<ArcConfigField, { key: Key }>;
}

/** Complete catalog projection consumed by full configuration validation. */
export const CONFIG_VALIDATION_FIELDS = ARC_CONFIG_FIELDS;

/** Project fields consumed by worktree creation and provisioning. */
export const WORKTREE_CONFIG_FIELDS = [
  getArcConfigField("worktree.location_template"),
  getArcConfigField("worktree.post_create"),
  getArcConfigField("worktree.harness_dirs"),
] as const;

/** Ordered project fields consumed by commit-message validation. */
export const COMMIT_CHECK_CONFIG_FIELDS = [
  getArcConfigField("hooks.commit_msg"),
  getArcConfigField("commit.format"),
  getArcConfigField("commit.context_footer"),
  getArcConfigField("commit.custom_pattern"),
  getArcConfigField("commit.context_pattern"),
  getArcConfigField("hooks.subject_max_length"),
  getArcConfigField("hooks.body_max_lines"),
  getArcConfigField("hooks.body_max_line_length"),
] as const;

/** Project-configuration key consumed by commit-message validation. */
export type CommitCheckConfigKey = (typeof COMMIT_CHECK_CONFIG_FIELDS)[number]["key"];

type KnownConfigShape = {
  [Key in ArcConfigKey]: Extract<ArcConfigField, { key: Key }>["schema"];
};

const knownConfigShape = Object.fromEntries(
  ARC_CONFIG_FIELDS.map(({ key, schema }) => [key, schema]),
) as KnownConfigShape;

/** Open tokenizer output before authoring-key and known-domain validation. */
export const RawArcConfigSchema = z.record(z.string(), z.string());

const AuthorableConfigRecordSchema = z.record(
  z.string().regex(/^[a-z][a-z0-9_.]+$/u),
  z.string(),
);

/** Authorable project configuration with strict known domains and forward-compatible matching keys. */
export const ArcConfigSchema = z.intersection(
  AuthorableConfigRecordSchema,
  z.looseObject(knownConfigShape).partial(),
).superRefine((value, context) => {
  // Key constraints remain conjunctive even when another object accepts an unrecognized key.
  const result = AuthorableConfigRecordSchema.safeParse(value);
  if (!result.success) for (const issue of result.error.issues) {
    context.addIssue({ code: "custom", path: issue.path, message: issue.message });
  }
});

/** Project keys surfaced to agents rather than consumed only by hooks. */
export type AgentConsumableConfigKey = Exclude<ArcConfigKey, `hooks.${string}`>;

/** One descriptor from the agent-consumable catalog projection. */
export type AgentConsumableConfigField = Extract<
  ArcConfigField,
  { key: AgentConsumableConfigKey }
>;

/** Ordered catalog projection surfaced by status and lifecycle adapters. */
export const AGENT_CONSUMABLE_CONFIG_FIELDS = ARC_CONFIG_FIELDS.filter(
  ({ key }) => !key.startsWith("hooks."),
) as readonly AgentConsumableConfigField[];

type ConfigSettingsShape = { [Key in AgentConsumableConfigKey]: z.ZodString };

const configSettingsShape = Object.fromEntries(
  AGENT_CONSUMABLE_CONFIG_FIELDS.map(({ key }) => [key, z.string()]),
) as ConfigSettingsShape;

/** Complete, raw-string projection consumed by agent-facing status and lifecycle adapters. */
export const ConfigSettingsSchema = z.strictObject(configSettingsShape);

export type RawArcConfig = z.infer<typeof RawArcConfigSchema>;
export type ArcConfig = z.infer<typeof ArcConfigSchema>;
export type ConfigSettings = z.infer<typeof ConfigSettingsSchema>;
