/**
 * compaction-seed runtime authority and JSON boundary helpers.
 *
 * the strict producer schema and recursively stripping persisted-reader schema
 * derive from one field graph. version posture remains enforced explicitly at
 * the read boundary because registry metadata is declarative.
 *
 * @module
 */

import { StateVersionSchema } from "../store/identity.js";
import { posix } from "node:path";

import { z } from "zod";

import {
  LoadSetManifestReaderSchema,
  LoadSetManifestSchema,
} from "../load-set/types.js";
import {
  TaskListCursorReaderSchema,
  TaskListCursorSchema,
} from "../task-list/cursor.js";
import {
  LocusAbsolutePathSchema,
} from "../locus/schema/index.js";
import type { DerivedLocusFrame } from "../locus/derived-reader.js";

/** current compaction-seed envelope version */
export const COMPACTION_SEED_SCHEMA_VERSION = 2;

const REPOSITORY_RELATIVE_PATH_SCHEMA = z.string().refine(isRepositoryRelativePath, {
  error: "Path must be canonical and repository-relative",
});
const ABSOLUTE_REPOSITORY_ROOT_SCHEMA = z.string().refine((value) =>
  value.length > 0
  && (
    value.startsWith("/")
    || /^[A-Za-z]:[\\/]/u.test(value)
    || value.startsWith("\\\\")
  ), { error: "Repository root must be absolute" });
const SESSION_TYPE_SCHEMA = z.enum(["planning", "execution", "prepublication", "integration"]);

/** checkout-local recovery hint captured from the entering derived frame */
export const CompactionSeedLocusHintSchema = z.strictObject({
  checkoutPath: LocusAbsolutePathSchema,
  parentCheckoutPath: LocusAbsolutePathSchema.nullable(),
});

const COMPACTION_SEED_FIELDS = {
  schemaVersion: z.literal(COMPACTION_SEED_SCHEMA_VERSION),
  emittedAt: z.string(),
  repoRoot: ABSOLUTE_REPOSITORY_ROOT_SCHEMA,
  branch: z.string(),
  head: z.string(),
  stateVersion: StateVersionSchema.nullable(),
  dirty: z.boolean(),
  activeWorkUnit: z.string().nullable(),
  metaPath: REPOSITORY_RELATIVE_PATH_SCHEMA.nullable(),
  sessionType: SESSION_TYPE_SCHEMA.nullable(),
  currentWorkflow: z.string().nullable(),
  taskCursor: TaskListCursorSchema.nullable(),
  loadSet: LoadSetManifestSchema,
  uncommittedFiles: z.array(REPOSITORY_RELATIVE_PATH_SCHEMA),
  locus: CompactionSeedLocusHintSchema,
};

/** strict producer authority for schema-v2 compaction seeds */
export const CompactionSeedSchema = z.strictObject(COMPACTION_SEED_FIELDS);

/** recursively unknown-stripping authority for persisted seed reads */
export const CompactionSeedReaderSchema = z.object({
  ...COMPACTION_SEED_FIELDS,
  taskCursor: TaskListCursorReaderSchema.nullable(),
  loadSet: LoadSetManifestReaderSchema,
  locus: z.object(CompactionSeedLocusHintSchema.shape),
});

/** version literal for schema-v2 compaction-seed envelopes */
export type CompactionSeedSchemaVersion = z.infer<typeof COMPACTION_SEED_FIELDS.schemaVersion>;

/** session lifecycle type captured by the seed when a WU is active */
export type CompactionSeedSessionType = z.infer<typeof SESSION_TYPE_SCHEMA>;

/** schema-v1 compaction seed derived from its strict producer authority */
export type CompactionSeed = z.infer<typeof CompactionSeedSchema>;

/** exact entering-checkout and marker-parent facts retained by schema-v2 seeds */
export type CompactionSeedLocusHint = z.infer<typeof CompactionSeedLocusHintSchema>;

/** complete field set compared when auditing one locus-generation hint */
export const COMPACTION_SEED_LOCUS_HINT_FIELDS = Object.freeze(
  Object.keys(CompactionSeedLocusHintSchema.shape) as (keyof CompactionSeedLocusHint)[],
);

type DerivedLocusProbe =
  | { ok: true; value: DerivedLocusFrame }
  | { ok: false; error: unknown };

/** derive exact physical checkout-local facts from the shared entering frame */
export function deriveCompactionSeedLocusHint(
  probe: DerivedLocusProbe,
): CompactionSeedLocusHint | null {
  if (!probe.ok || probe.value.entering.kind !== "selected") return null;
  const row = probe.value.entering.row;
  return {
    checkoutPath: row.checkout.path,
    parentCheckoutPath: row.parentCheckoutPath,
  };
}

/** parse/validation failure for a compaction-seed JSON boundary */
export interface CompactionSeedSchemaError {
  /** error category for callers that need to branch without parsing prose */
  kind: "malformed-json" | "schema-version-mismatch" | "invalid-schema";
  /** human-readable failure detail including normalized issue paths */
  message: string;
  /** schema version found on a mismatch, if the payload exposed one */
  actualVersion?: unknown;
  /** underlying JSON parse error */
  cause?: Error;
}

/** result of parsing untrusted JSON into a compaction seed */
export type CompactionSeedParseResult =
  | { ok: true; seed: CompactionSeed }
  | { ok: false; error: CompactionSeedSchemaError };

/**
 * parse and validate a JSON-encoded compaction seed
 *
 * @param content - raw JSON file content
 * @returns the canonical typed seed or a categorized schema error
 */
export function parseCompactionSeedJson(content: string): CompactionSeedParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    return {
      ok: false,
      error: {
        kind: "malformed-json",
        message: "compaction seed contains malformed JSON",
        cause: err instanceof Error ? err : new Error(String(err)),
      },
    };
  }

  if (!isRecord(parsed) || getSchemaVersion(parsed) === undefined) {
    return invalidSchema("compaction seed does not match schema v2");
  }

  if (parsed.schemaVersion !== COMPACTION_SEED_SCHEMA_VERSION) {
    return {
      ok: false,
      error: {
        kind: "schema-version-mismatch",
        message: `compaction seed schemaVersion must be ${COMPACTION_SEED_SCHEMA_VERSION}, `
          + `got ${String(getSchemaVersion(parsed))}`,
        actualVersion: getSchemaVersion(parsed),
      },
    };
  }

  const result = CompactionSeedReaderSchema.safeParse(parsed);
  if (!result.success) {
    return invalidSchema(`compaction seed does not match schema v2: ${formatIssues(result.error.issues)}`);
  }
  return { ok: true, seed: result.data };
}

/**
 * serialize a strict producer seed as stable pretty JSON
 *
 * @param seed - producer value to validate and serialize
 * @returns pretty JSON with a trailing newline for file writes
 */
export function stringifyCompactionSeed(seed: CompactionSeed): string {
  assertCompactionSeed(seed);
  return `${JSON.stringify(seed, null, 2)}\n`;
}

/**
 * test whether a value satisfies the strict producer contract
 *
 * @param value - unverified producer value
 * @returns whether the complete strict schema accepts the value
 */
export function isCompactionSeed(value: unknown): value is CompactionSeed {
  return CompactionSeedSchema.safeParse(value).success;
}

/**
 * assert that a value satisfies the strict schema-v2 producer contract
 *
 * @param value - unverified producer value
 * @throws when the version or record shape is invalid
 */
export function assertCompactionSeed(value: unknown): asserts value is CompactionSeed {
  if (!isRecord(value) || value.schemaVersion !== COMPACTION_SEED_SCHEMA_VERSION) {
    throw new Error(
      `compaction-seed: schemaVersion must be ${COMPACTION_SEED_SCHEMA_VERSION}, `
      + `got ${String(getSchemaVersion(value))}`,
    );
  }
  const result = CompactionSeedSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`compaction-seed: ${formatIssues(result.error.issues)}`);
  }
}

function invalidSchema(message: string): CompactionSeedParseResult {
  return { ok: false, error: { kind: "invalid-schema", message } };
}

function formatIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues.map((issue) => {
    const path = issue.path.length === 0 ? "<root>" : issue.path.map(String).join(".");
    return `${path}: ${issue.message}`;
  }).join("; ");
}

function getSchemaVersion(value: unknown): unknown {
  return isRecord(value) ? value.schemaVersion : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRepositoryRelativePath(value: string): boolean {
  if (
    value.length === 0
    || value.includes("\\")
    || value.startsWith("/")
    || value.startsWith("//")
    || /^[A-Za-z]:/u.test(value)
    || posix.normalize(value) !== value
  ) {
    return false;
  }
  return !value.split("/").some((segment) =>
    segment.length === 0 || segment === "." || segment === "..");
}
