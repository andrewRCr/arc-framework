/**
 * Git-config-backed arc-config override resolution.
 *
 * provides shared precedence handling for settings with personal git-config
 * overrides — either three-tier (`git config → arc-config.yml → default`) when
 * a `yamlKey` is supplied, or two-tier (`git config → default`) when omitted
 * for per-developer-only keys.
 *
 * @module
 */

import { join } from "node:path";
import { z } from "zod";

import { ARC_CONFIG_SUFFIX } from "../constants.js";
import { materializeArcPath, resolveArcPath } from "../layout/index.js";
import { gitConfigGet, type GitExec } from "../git/index.js";
import { parseArcConfig } from "./index.js";
import type { ArcConfigKey } from "./schema.js";

/** runtime authority for the source tier that supplied a resolved value */
export const ConfigOverrideSourceSchema = z.enum(["git-config", "yaml", "default"]);

/** source tier that supplied the resolved value */
export type ConfigOverrideSource = z.infer<typeof ConfigOverrideSourceSchema>;

/**
 * build the provenance-bearing schema for a resolved configuration value
 *
 * @param valueSchema - runtime authority for the setting-specific value
 * @returns a strict `{ value, source }` record schema
 */
export function createResolvedConfigOverrideSchema<T extends z.ZodType<string>>(
  valueSchema: T,
) {
  return z.strictObject({
    value: valueSchema,
    source: ConfigOverrideSourceSchema,
  });
}

/** resolved override value with provenance metadata */
export interface ResolvedConfigOverride<T extends string> {
  value: T;
  source: ConfigOverrideSource;
}

/**
 * the optional yaml tier: a dotted `arc-config.yml` key, which requires the
 * reader for that file. omit the key for per-developer-only keys — resolution
 * then falls through directly from git-config to default.
 */
export type YamlTierOptions =
  | { yamlKey?: undefined; readFile?: (path: string) => Promise<string> }
  | { yamlKey: ArcConfigKey; readFile: (path: string) => Promise<string> };

/** options for resolving a git-config-backed arc-config override */
export type ResolveGitConfigOverrideOptions<T extends string> = YamlTierOptions & {
  exec: GitExec;
  /** repo root - used to locate `arc-config.yml` */
  cwd: string;
  /** Git config key for the per-developer override */
  gitConfigKey: string;
  /** value returned when neither configured source supplies a valid value */
  defaultValue: T;
  /** per-key validator for values read from git config or yaml */
  isValidValue: (value: string) => value is T;
  /** valid values used in warning messages */
  validValues: readonly T[];
  /** invoked once per invalid value encountered. defaults to a no-op. */
  warn?: (message: string) => void;
};

function hasConfiguredValue(value: string | undefined): value is string {
  return value !== undefined && value !== "";
}

function expectedValues(values: readonly string[]): string {
  return values.join(", ");
}

/**
 * resolve a setting from git config, then optionally `arc-config.yml`, then a
 * default.
 *
 * invalid values warn and fall through to the next tier. missing or unreadable
 * `arc-config.yml` falls through silently because the project default remains
 * available. when `yamlKey` is omitted, the yaml tier is skipped entirely.
 *
 * @param opts - resolution inputs, keys, validator, and warning sink
 * @returns the resolved value and its source tier
 */
export async function resolveGitConfigOverride<T extends string>(
  opts: ResolveGitConfigOverrideOptions<T>,
): Promise<ResolvedConfigOverride<T>> {
  const warn = opts.warn ?? (() => undefined);
  const expected = expectedValues(opts.validValues);

  const override = await gitConfigGet(opts.exec, opts.gitConfigKey);
  if (hasConfiguredValue(override)) {
    if (opts.isValidValue(override)) {
      return { value: override, source: "git-config" };
    }
    warn(
      `Ignoring invalid value "${override}" for ${opts.gitConfigKey} - `
      + `expected one of: ${expected}.`,
    );
  }

  if (opts.yamlKey !== undefined) {
    const yamlKey = opts.yamlKey;
    try {
      const configPath = join(
        materializeArcPath(opts.cwd, resolveArcPath({ kind: "arc-root" })),
        ...ARC_CONFIG_SUFFIX,
      );
      const content = await opts.readFile(configPath);
      const yamlValue = parseArcConfig(content)[yamlKey];
      if (hasConfiguredValue(yamlValue)) {
        if (opts.isValidValue(yamlValue)) {
          return { value: yamlValue, source: "yaml" };
        }
        warn(
          `Ignoring invalid value "${yamlValue}" for ${yamlKey} in `
          + `arc-config.yml - expected one of: ${expected}.`,
        );
      }
    } catch {
      // arc-config.yml unreadable - fall through to default silently
    }
  }

  return { value: opts.defaultValue, source: "default" };
}

/** what Git configuration holds for one setting: nothing, a valid choice, or something that can't count as either */
export type GitConfigChoice<T extends string> =
  | { readonly state: "absent" }
  | { readonly state: "chosen"; readonly value: T }
  | {
    readonly state: "withheld";
    readonly cause: "invalid" | "empty" | "unreadable";
    /** names the setting and what is wrong with it, for the person to read */
    readonly reason: string;
  };

/**
 * read what someone chose for one setting in Git configuration, with no default put in its place.
 *
 * {@link resolveGitConfigOverride} answers an absent, an invalid and an empty value alike, and throws where Git can't
 * read the setting. this read keeps them apart, for a caller that goes ahead where nobody chose and holds back where
 * the choice can't be made out.
 *
 * @param exec - Git executor bound to the checkout
 * @param gitConfigKey - Git config key to read
 * @param validValues - every value the setting takes
 * @returns absence, the chosen value, or why what is there can't be used
 */
export async function readGitConfigChoice<T extends string>(
  exec: GitExec,
  gitConfigKey: string,
  validValues: readonly T[],
): Promise<GitConfigChoice<T>> {
  const expected = validValues.join(" | ");
  let configured: string | undefined;
  try {
    configured = await gitConfigGet(exec, gitConfigKey);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { state: "withheld", cause: "unreadable", reason: `Unable to read ${gitConfigKey}: ${detail}` };
  }
  if (configured === undefined) return { state: "absent" };
  if (configured === "") {
    return { state: "withheld", cause: "empty", reason: `${gitConfigKey} is set but empty (expected: ${expected})` };
  }
  const value = validValues.find((candidate) => candidate === configured);
  if (value !== undefined) return { state: "chosen", value };
  return { state: "withheld", cause: "invalid",
    reason: `${gitConfigKey}: '${configured}' is not valid (expected: ${expected})` };
}
