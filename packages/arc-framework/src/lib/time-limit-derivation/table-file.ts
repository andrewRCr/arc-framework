/** validate the time-limit derivation table and its reviewed inputs and record */

import { z } from "zod";
import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { checkFitSetting, type TimeLimitFitSettings } from "./arithmetic.js";
import { SHA256_DIGEST_PATTERN } from "./artifacts.js";
import type { DeclarationReference } from "./references.js";
import type { WrapperEntry } from "./registrations.js";

/** the checked-in table, by package-relative path */
export const TABLE_FILE = "__tests__/helpers/time-limits.json";

const name = z.string().min(1);
const revision = z.string().regex(/^[a-f0-9]{40}$/u, "Use the full 40-hex commit ID.");
const runId = z.string().regex(/^[1-9]\d*$/u, "Use the numeric GitHub run ID as a string.");
const digest = z.string().regex(SHA256_DIGEST_PATTERN, "Use sha256: followed by 64 lowercase hexadecimal digits.");
const factorPlatform = z.enum(["linux", "win32", "darwin"]);
const positive = z.number().positive("Use a positive finite number.");
const positiveInteger = z.number().int("Use a positive integer.").positive("Use a positive integer.");

function fitSetting(key: "percentile" | "classRatio" | "margin"): z.ZodType<number> {
  return z.number().superRefine((value, context) => {
    try {
      checkFitSetting(key, value);
    } catch (error) {
      context.addIssue({ code: "custom", message: (error as Error).message });
    }
  });
}

const fourDecimals = z.number().refine(value => Number(value.toFixed(4)) === value, "Use at most four decimal places.");
const allSettings = z.strictObject({
  linuxFloorMs: positiveInteger,
  percentile: fitSetting("percentile"),
  classRatio: fitSetting("classRatio"),
  margin: fitSetting("margin"),
  ceilingShare: fourDecimals.gt(0, "Use a share above 0.").lte(1, "Use a share at most 1."),
  nights: positiveInteger,
  nearLimitShare: fourDecimals.gt(0, "Use a share above 0.").lt(1, "Use a share below 1."),
  rederivationDays: positiveInteger,
  successNights: positiveInteger,
});

const reference = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("binding"), file: name, name }),
  z.strictObject({ kind: z.literal("call"), file: name, cases: z.array(name).min(1) }),
]) satisfies z.ZodType<DeclarationReference>;
const wrapper = z.strictObject({ wrapper: name, module: name, declaration: name, declarationModule: name }) satisfies z.ZodType<WrapperEntry>;
const floor = z.strictObject({ reference, platform: factorPlatform, effectiveMs: positiveInteger, revision });
const pairPlatforms = z.array(factorPlatform).min(1).refine(platforms => new Set(platforms).size === platforms.length,
  "List each platform once.");
const reviewedInput = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("helper"), reference, revision }),
  z.strictObject({ kind: z.literal("move"), reference, revision }),
  z.strictObject({ kind: z.literal("pair"), outer: reference, inner: reference, platforms: pairPlatforms, revision }),
]);

const archive = z.strictObject({ name, digest });
const run = z.strictObject({
  id: runId, attempt: z.literal(1), headSha: revision, kind: z.enum(["night", "dispatch", "lifted"]),
  platforms: z.array(z.enum(["Windows", "macOS", "Linux"])), archives: z.array(archive),
  liftCapMs: positiveInteger.optional(),
}).refine(({ kind, liftCapMs }) => liftCapMs === undefined || kind === "lifted",
  { path: ["liftCapMs"], message: "Set a lift cap only on a lifted run." });
const record = z.strictObject({
  sourceRevision: revision.nullable(), locatingRunId: runId.nullable(), runs: z.array(run), outputDigest: digest.nullable(),
});
const tableSchema = z.strictObject({
  classes: z.record(name, positive),
  factors: z.strictObject({ linux: positive, win32: positive, darwin: positive }),
  hookClass: z.strictObject({ className: name, revision }).nullable(),
  settings: allSettings.partial(),
  wrappers: z.array(wrapper),
  floors: z.array(floor),
  reviewedInputs: z.array(reviewedInput),
  derivation: record,
}).refine(({ classes, hookClass }) => hookClass === null || Object.hasOwn(classes, hookClass.className),
  { path: ["hookClass", "className"], message: "Use a class defined in classes." });

/** the validated derivation table including its inputs and last applied record */
export type DerivationTableFile = z.infer<typeof tableSchema>;

/** the source revision, locator, input archives and digest of the last applied derivation */
export type DerivationRecord = z.infer<typeof record>;

function fieldPath(path: readonly PropertyKey[]): string {
  return path.map((part, index) => typeof part === "number" ? `[${part}]` : `${index === 0 ? "" : "."}${String(part)}`)
    .join("") || "table";
}

function issueMessages(issue: z.core.$ZodIssue): string[] {
  if (issue.code === "unrecognized_keys") {
    return issue.keys.map(key => `${fieldPath([...issue.path, key])}: Remove this unknown key.`);
  }
  return [`${fieldPath(issue.path)}: ${issue.message}`];
}

/** read and validate a table from JSON text, naming the fields to repair */
export function readTableFile(text: string, file = "time-limits.json"): DerivationTableFile {
  let json: unknown;
  try {
    json = JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`Cannot read ${file}. Repair the JSON and retry. ${String(error)}`, { cause: error });
  }
  const result = tableSchema.safeParse(json);
  if (result.success) return result.data;
  throw new Error(`Cannot read ${file}. ${result.error.issues.flatMap(issueMessages).join(" ")} Repair the table and retry.`);
}

/** encode the table as JSON text */
export function writeTableFile(table: DerivationTableFile): string {
  return JSON.stringify(tableSchema.parse(table), null, 2) + "\n";
}

/** the nine reviewed settings an applied derivation requires */
export type DerivationSettings = z.infer<typeof allSettings>;

/** return the reviewed settings or name every absent setting */
export function requireTableSettings(settings: DerivationTableFile["settings"]): DerivationSettings {
  const required = allSettings.safeParse(settings);
  if (required.success) return required.data;
  const missing = Object.keys(allSettings.shape).filter(key => settings[key as keyof DerivationSettings] === undefined);
  if (missing.length > 0) {
    throw new Error(`Missing time-limit settings: ${missing.join(", ")}. Set them in the table and retry.`);
  }
  throw new Error(`Invalid time-limit settings. ${required.error.issues.flatMap(issueMessages).join(" ")} Repair the settings and retry.`);
}

/** the full-portability shard job's timeout in minutes */
export const NIGHTLY_SHARD_MINUTES = 150;

/** convert a validated ceiling share into whole milliseconds */
export function ceilingMs(share: number): number {
  return Math.round(share * 10_000) * (NIGHTLY_SHARD_MINUTES * 60_000 / 10_000);
}

/** return the classes and factors used to evaluate time limits */
export function toTimeLimitTable(table: DerivationTableFile): TimeLimitTable {
  return { classes: table.classes, factors: table.factors };
}

/** return the fit's settings with its ceiling in whole milliseconds */
export function toTimeLimitFitSettings({ linuxFloorMs, percentile, classRatio, margin, ceilingShare }: DerivationSettings):
  TimeLimitFitSettings {
  return { linuxFloorMs, percentile, classRatio, margin, ceilingMs: ceilingMs(ceilingShare) };
}
